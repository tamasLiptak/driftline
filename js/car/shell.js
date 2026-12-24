// Smooth car body surfaces. Every surface is an analytic function, normals come from the function itself,
// so reflections stay clean no matter how the mesh is divided.
// Body space: y = 0 on the ground, z = 0 midway between the axles, +x left, +z forward.
//
// How a design (js/car/designs.js) gets its surfaces, besides outline, topY, side, front and rear:
//   stations: [{ z, side }]   flank profiles at several places, sorted by z, blended smoothly. The first and last hold to the ends.
//   creases: [{ on: 'flank'|'top', line: [[z, v], ...], depth, sharp, name?, width?, fade? }]
//     v is the height y on the flank and |x| on the top. The surface swells by `depth` metres (negative: a groove) towards the
//     line and folds there; sharp 1 is pressed steel (radius about 3 mm), 0 a soft roll. `width` (0.08 m) is how far the swell
//     reaches, one number or [below, above] on the flank, [towards the middle, outward] on the top. A side of 4 to 10 mm makes a
//     step, like the edge of a panel. Fold in radians: about 2 depth / width of each side added up. `fade` is the length of the
//     soft ends (at most 0.3 m), one number or [front, rear]. A line that reaches the nose or the tail runs through the centre line.
//   archLip: { width, turn, lift? }   edge of the wheel openings: a flat band `width` wide that stands `lift` (3 mm) proud of
//     the fender and turns `turn` metres inward. `flare` stays the swelling around it.
//   hull: [{ s, side: [[y, inset], ...], rim }], deck: [{ z, top: [[x, y], ...] }]   sections all round the car (s from the nose centre,
//     `rear: true` from the tail centre) and across bonnet, belt and boot, for a body whose nose and tail are formed in depth. They take the
//     place of side, stations, front, rear and flare, and of crown and relief. `rim` is the height at which flank and top meet, best where the
//     skin leans at 45 to 65 degrees; both kinds of section run on a little past it. shoulder[0] is then the way the edge between them is
//     rounded over on each side.
// Without these fields a design gives the plain mesh it always gave. With one of them rows and columns go where the shape bends.
import * as THREE from 'three';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** Monotone cubic curve through [x, y] pairs with ascending x; constant beyond the ends. */
export function profile(pts) {
  const n = pts.length, m = new Array(n).fill(0), d = [];
  for (let i = 0; i < n - 1; i++) d.push((pts[i + 1][1] - pts[i][1]) / (pts[i + 1][0] - pts[i][0]));
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : 2 * d[i - 1] * d[i] / (d[i - 1] + d[i]);
  m[0] = d[0]; m[n - 1] = d[n - 2];
  return (x) => {
    if (x <= pts[0][0]) return pts[0][1];
    if (x >= pts[n - 1][0]) return pts[n - 1][1];
    let i = 0;
    while (x > pts[i + 1][0]) i++;
    const h = pts[i + 1][0] - pts[i][0], t = (x - pts[i][0]) / h, t2 = t * t, t3 = t2 * t;
    return pts[i][1] * (2 * t3 - 3 * t2 + 1) + h * m[i] * (t3 - 2 * t2 + t) + pts[i + 1][1] * (3 * t2 - 2 * t3) + h * m[i + 1] * (t3 - t2);
  };
}

/**
 * The same curve with its bends rounded over about `pitch` metres, so that the curvature has no steps either: paint shows
 * them as kinks in every reflection. Goes straight on beyond the ends for one pitch, then level.
 */
function smoothProfile(pts, pitch) {
  const n = pts.length, f = profile(pts), a = pts[0], b = pts[n - 1], ka = (pts[1][1] - a[1]) / (pts[1][0] - a[0]), kb = (b[1] - pts[n - 2][1]) / (b[0] - pts[n - 2][0]);
  const x0 = a[0] - pitch, N = Math.ceil((b[0] - a[0]) / pitch) + 2, c = new Float64Array(N + 3);
  for (let i = 0; i < N + 3; i++) { const x = x0 + (i - 1) * pitch; c[i] = x < a[0] ? a[1] + ka * (x - a[0]) : x > b[0] ? b[1] + kb * (x - b[0]) : f(x); }
  // Cubic B-spline over evenly spaced points of the curve.
  return (x) => {
    const u = clamp((x - x0) / pitch, 0, N), i = Math.min(N - 1, Math.floor(u)), t = u - i, s = 1 - t, t2 = t * t, s2 = s * s;
    return (c[i] * s2 * s + c[i + 1] * (3 * t2 * t - 6 * t2 + 4) + c[i + 2] * (3 * s2 * s - 6 * s2 + 4) + c[i + 3] * t2 * t) / 6;
  };
}

/**
 * Smooth surface through sections [{ at, f }] across u: a monotone cubic from section to section, laid on an even grid and read as a cubic
 * B-spline, so that paint shows no kinks. Both sides of v0 and of the first and last section mirror when `even`.
 */
function sheet(sections, [u0, u1, du], [v0, v1, dv], even) {
  const nu = Math.round((u1 - u0) / du), nv = Math.ceil((v1 - v0) / dv), W = nv + 3, C = new Float64Array((nu + 3) * W);
  du = (u1 - u0) / nu;
  for (let j = 0; j < W; j++) {
    const v = v0 + (j - 1) * dv, f = profile(sections.map((q) => [q.at, q.f(even ? Math.abs(v) : v)]));
    for (let i = 0; i < nu + 3; i++) { const u = u0 + (i - 1) * du; C[i * W + j] = f(u < u0 ? 2 * u0 - u : u > u1 ? 2 * u1 - u : u); }
  }
  return (u, v) => {
    const a = clamp((u - u0) / du, 0, nu), b = clamp((v - v0) / dv, 0, nv), i = Math.min(nu - 1, Math.floor(a)), j = Math.min(nv - 1, Math.floor(b)), t = a - i, w = b - j;
    const s = 1 - t, t2 = t * t, s2 = s * s, p0 = s2 * s, p1 = 3 * t2 * t - 6 * t2 + 4, p2 = 3 * s2 * s - 6 * s2 + 4, p3 = t2 * t;
    const x = 1 - w, w2 = w * w, x2 = x * x, q0 = x2 * x, q1 = 3 * w2 * w - 6 * w2 + 4, q2 = 3 * x2 * x - 6 * x2 + 4, q3 = w2 * w;
    let o = i * W + j, sum = 0;
    for (const p of [p0, p1, p2, p3]) { sum += p * (C[o] * q0 + C[o + 1] * q1 + C[o + 2] * q2 + C[o + 3] * q3); o += W; }
    return sum / 36;
  };
}

/** 0 to 1 with no step in slope or curvature. */
const ease5 = (t) => { t = clamp(t, 0, 1); return t * t * t * (t * (6 * t - 15) + 10); };

/**
 * Height of a swell of 1 at distance d from its line: it rises over w0 before the line (d < 0) and falls over w1 behind it.
 * Within e of the line the fold is rounded. An endless width is a flat side.
 */
function fold(d, w0, w1, e) {
  if (d <= -w0 || d >= w1) return 0;
  if (d <= -e) { const t = 1 + d / w0; return t * t; }
  if (d >= e) { const t = 1 - d / w1; return t * t; }
  const a = 1 - e / w0, b = 1 - e / w1, m0 = 4 * e * a / w0, m1 = -4 * e * b / w1, t = (d + e) / (2 * e), t2 = t * t, t3 = t2 * t;
  return a * a * (2 * t3 - 3 * t2 + 1) + m0 * (t3 - 2 * t2 + t) + b * b * (3 * t2 - 2 * t3) + m1 * (t3 - t2);
}

/** A line where the skin folds (DESIGNS[id].creases). */
class Crease {
  constructor(c, outline) {
    const line = [...c.line].sort((a, b) => a[0] - b[0]), last = line.length - 1, w = c.width ?? 0.08;
    this.name = c.name ?? `${c.on} at ${line[0]}`;
    if (last < 1 || (c.on !== 'flank' && c.on !== 'top')) throw new Error(`crease ${this.name}: needs on 'flank' or 'top' and at least two points`);
    this.on = c.on; this.depth = c.depth;
    [this.w0, this.w1] = Array.isArray(w) ? w : [w, w];
    /** Half the width of the rounded edge. */
    this.e = Math.min(0.0016 * Math.pow(12, 1 - (c.sharp ?? 1)), 0.45 * Math.min(this.w0, this.w1));
    /** Height (flank) or |x| (top) of the line at z; it goes on level beyond its ends. */
    this.at = profile(line);
    // Way along the car, front to rear: s on the flank, -z on the top.
    const way = (z) => (c.on === 'flank' ? outline.sAtZ(z) : -z), [f0, f1] = Array.isArray(c.fade) ? c.fade : [c.fade, c.fade];
    this.t0 = way(line[last][0]); this.t1 = way(line[0][0]);
    const soft = Math.min(0.3, (this.t1 - this.t0) * 0.35);
    this.f0 = f0 ?? soft; this.f1 = f1 ?? soft;
    if (line[last][0] >= outline.z[0] - 1e-3) this.t0 = -Infinity;
    if (line[0][0] <= outline.z[outline.n] + 1e-3) this.t1 = Infinity;
  }
  /** How much of the depth is there, 0 to 1. `t`: s on the flank, -z on the top. */
  strength(t) { return t <= this.t0 || t >= this.t1 ? 0 : ease5((t - this.t0) / this.f0) * ease5((this.t1 - t) / this.f1); }
  /** Factor from a distance measured along v to one across the slanted line. */
  tilt(z) { const m = (this.at(z + 0.01) - this.at(z - 0.01)) / 0.02; return 1 / Math.sqrt(1 + m * m); }
  /** Place and tilt of the line at z; the last answer is kept, the top asks several times in a row for one z. */
  spot(z) { if (z !== this.z) { this.z = z; this.v = this.at(z); this.q = this.tilt(z); } return this; }
  /** Distances from the line that get a row of the mesh: the edge itself and the bends of a narrow side. */
  rows() {
    const side = (w) => (w < 0.03 ? [w / 2, w].filter((v) => v > 1.5 * this.e) : []);
    return this._rows ??= [...side(this.w0).map((v) => -v).reverse(), -this.e, 0, this.e, ...side(this.w1)];
  }
}

/** Places at which the need for rows and columns is looked at. */
const M = 128;

/** Fractions 0 to 1 (both included) that crowd where density(u, k), in rows per unit, is high; asked for at M places. */
function spread(density, most) {
  const sum = [0];
  for (let k = 0; k < M; k++) sum.push(sum[k] + density((k + 0.5) / M, k) / M);
  const n = Math.min(most, Math.ceil(sum[M])), out = [0];
  for (let i = 1, k = 0; i < n; i++) {
    const v = sum[M] * i / n;
    while (sum[k + 1] < v) k++;
    out.push((k + (v - sum[k]) / (sum[k + 1] - sum[k])) / M);
  }
  return [...out, 1];
}

/**
 * Rows of one column between lo and hi. `lines`: { pos: ascending places, active } per crease, in order. A crease that is
 * not there in this column gives way to its neighbours. `plain`: shares of the gaps between the creases (see gapShares).
 */
function placeRows(lines, plain, lo, hi, gap) {
  const out = [lo];
  let from = lo;
  for (let k = 0; k <= lines.length; k++) {
    const c = lines[k];
    let shift = 0;
    if (c && !c.active) {
      let top = hi, n = 1;
      for (let m = k + 1; m < lines.length; m++) { if (lines[m].active) { top = lines[m].pos[0]; break; } n++; }
      shift = Math.max(from + gap, Math.min(c.pos[0], top - n * gap)) - c.pos[0];
    }
    const next = c ? clamp(c.pos[0] + shift, from, hi) : hi;
    for (const u of plain[k]) out.push(from + (next - from) * u);
    if (!c) break;
    for (const v of c.pos) { from = clamp(v + shift, from, hi); out.push(from); }
  }
  out.push(hi);
  return out;
}

/** The plain rows 0..1 as shares of the gaps between creases that lie at [first, last] on average; the ones too close go. */
function gapShares(plain, spans, keep) {
  return Array.from({ length: spans.length + 1 }, (_, k) => {
    const a = k ? spans[k - 1][1] : 0, b = k < spans.length ? spans[k][0] : 1;
    return b - a < 2 * keep ? [] : plain.filter((u) => u > a + keep && u < b - keep).map((u) => (u - a) / (b - a));
  });
}

/**
 * Rows per unit of a 0..1 axis that curves need, each { at(u), size }: `size` metres long, a row for every 7 degrees of bend.
 * Each curve is read at M + 2 places once.
 */
function bends(curves, few, sharpest) {
  const need = new Float64Array(M).fill(few);
  for (const { at, size } of curves) {
    const h = size / M;
    let a = at(-0.5 / M), b = at(0.5 / M);
    for (let k = 0; k < M; k++) { const c = at((k + 1.5) / M); need[k] = Math.max(need[k], size * Math.min(sharpest, Math.abs(a + c - 2 * b) / (h * h * 0.125))); a = b; b = c; }
  }
  return (_, k) => need[k];
}

/** Creases in the order in which they lie above each other. */
function inOrder(creases, spots) {
  const above = (a, b) => {
    const both = spots.filter((p) => a.strength(p.t) > 0.05 && b.strength(p.t) > 0.05), at = both.length ? both : spots;
    const d = at.map((p) => a.at(p.z) - b.at(p.z));
    if (both.length && Math.min(...d) < -1e-3 && Math.max(...d) > 1e-3) throw new Error(`creases ${a.name} and ${b.name} cross`);
    return d.reduce((x, y) => x + y, 0) > 0;
  };
  const out = [];
  for (const c of creases) { let i = 0; while (i < out.length && above(c, out[i])) i++; out.splice(i, 0, c); for (const o of out) if (o !== c) above(c, o); }
  return out;
}

/** Plan outline of the left half, from the front centre to the rear centre, addressed by arc length. */
class Outline {
  /** `fine`: normals and sAtZ without steps between the samples, for bodies with creases. */
  constructor(pts, fine = false) {
    const loop = pts.map(([x, z]) => new THREE.Vector3(x, 0, z));
    for (let i = pts.length - 2; i > 0; i--) loop.push(new THREE.Vector3(-pts[i][0], 0, pts[i][1]));
    const c = new THREE.CatmullRomCurve3(loop, true, 'centripetal');
    const N = this.n = 1600;
    this.x = new Float64Array(N + 1); this.z = new Float64Array(N + 1); this.s = new Float64Array(N + 1);
    const v = new THREE.Vector3();
    for (let i = 0; i <= N; i++) {
      c.getPoint(i / N * 0.5, v);
      this.x[i] = v.x; this.z[i] = v.z;
      if (i) this.s[i] = this.s[i - 1] + Math.hypot(v.x - this.x[i - 1], v.z - this.z[i - 1]);
    }
    this.length = this.s[N];
    if (!fine) return;
    this.nx = new Float64Array(N + 1); this.nz = new Float64Array(N + 1);
    const X = (i) => (i < 0 ? -this.x[-i] : i > N ? -this.x[2 * N - i] : this.x[i]), Z = (i) => this.z[i < 0 ? -i : i > N ? 2 * N - i : i];
    /** Last sample at or before each N-th part of the length, so that at() need not search. */
    this.near = new Uint16Array(N + 1);
    for (let i = 0, a = 0; i <= N; i++) { while (a < N - 1 && this.s[a + 1] <= i / N * this.length) a++; this.near[i] = a; }
    for (let i = 0; i <= N; i++) { const tx = X(i + 6) - X(i - 6), tz = Z(i + 6) - Z(i - 6), l = Math.hypot(tx, tz); this.nx[i] = -tz / l; this.nz[i] = tx / l; }
  }
  /** Position and outward normal at arc length s; mirrored outside 0..length. */
  at(s, o) {
    const L = this.length;
    let flip = 1;
    if (s < 0) { s = -s; flip = -1; }
    if (s > L) { s = 2 * L - s; flip = -flip; }
    let a = 0, b = this.n;
    if (this.near) { a = this.near[Math.floor(s / L * this.n)]; while (a < b - 1 && this.s[a + 1] <= s) a++; b = a + 1; }
    while (b - a > 1) { const m = (a + b) >> 1; if (this.s[m] <= s) a = m; else b = m; }
    const t = (s - this.s[a]) / (this.s[b] - this.s[a] || 1);
    o.x = (this.x[a] + (this.x[b] - this.x[a]) * t) * flip;
    o.z = this.z[a] + (this.z[b] - this.z[a]) * t;
    o.s = s;
    if (this.nx) {
      const nx = this.nx[a] + (this.nx[b] - this.nx[a]) * t, nz = this.nz[a] + (this.nz[b] - this.nz[a]) * t, l = Math.hypot(nx, nz);
      o.nx = nx / l * flip; o.nz = nz / l;
      return o;
    }
    // Tangent over a few samples, so the normal has no facets.
    const i0 = Math.max(0, a - 6), i1 = Math.min(this.n, b + 6);
    let tx = this.x[i1] - this.x[i0], tz = this.z[i1] - this.z[i0];
    if (a < 6 || b > this.n - 6) tz *= Math.min(1, Math.min(a, this.n - b) / 6);
    const l = Math.hypot(tx, tz) || 1;
    tx /= l; tz /= l;
    o.nx = -tz * flip; o.nz = tx;
    return o;
  }
  /** Arc length where the flank passes z. */
  sAtZ(z) {
    let a = 0, b = this.n;
    while (b - a > 1) { const m = (a + b) >> 1; if (this.z[m] > z) a = m; else b = m; }
    if (this.nx) return this.s[a] + (this.s[b] - this.s[a]) * clamp((this.z[a] - z) / (this.z[a] - this.z[b] || 1), 0, 1);
    return this.s[a];
  }
}

/**
 * Gives every vertex a normal, also where the ones of its faces cancelled out or the faces have no size. A normal without a
 * length turns into NaN in the shader, and the bloom spreads one such pixel over the whole picture.
 */
export function mendNormals(pos, nrm, ix) {
  for (let j = 0; j < nrm.length; j += 3) if (Math.abs(nrm[j]) + Math.abs(nrm[j + 1]) + Math.abs(nrm[j + 2]) < 1e-3) mendNormal(pos, nrm, ix, j / 3);
}
/** The normal of any face with a size at vertex v, else straight up. */
function mendNormal(pos, nrm, ix, v) {
  const n = ix ? ix.length : pos.length / 3, P = (k) => new THREE.Vector3().fromArray(pos, k * 3);
  for (let i = 0; i < n; i += 3) {
    const [a, b, c] = ix ? [ix[i], ix[i + 1], ix[i + 2]] : [i, i + 1, i + 2];
    if (a !== v && b !== v && c !== v) continue;
    const o = P(a), q = P(b).sub(o).cross(P(c).sub(o));
    if (q.lengthSq() > 1e-16) { q.normalize().toArray(nrm, v * 3); return; }
  }
  nrm[v * 3] = 0; nrm[v * 3 + 1] = 1; nrm[v * 3 + 2] = 0;
}

/** Collects triangles for one material. */
export class Bucket {
  constructor() { this.p = []; this.n = []; this.uv = []; this.i = []; this.twins = []; }
  get size() { return this.p.length / 3; }
  vert(x, y, z, nx, ny, nz, u, v) { this.p.push(x, y, z); this.n.push(nx, ny, nz); this.uv.push(u, v); return this.size - 1; }
  quad(a, b, c, d) { this.i.push(a, b, c, a, c, d); }
  /** Append a finished geometry, optionally also mirrored to the right side. */
  add(g, mirror = false) {
    // Straight from the arrays: a car sends some 200000 vertices through here.
    const pos = g.attributes.position.array, nrm = g.attributes.normal.array, uv = g.attributes.uv?.array, ix = g.index?.array, n = ix ? ix.length : pos.length / 3, { p, n: N, uv: U, i: I } = this;
    mendNormals(pos, nrm, ix);
    if (mirror) this.twins.push(p.length / 3, pos.length / 3);
    for (const k of mirror ? [1, -1] : [1]) {
      const base = p.length / 3, one = k > 0 ? 1 : 2, two = 3 - one;
      for (let j = 0, q = p.length; j < pos.length; j += 3) { p[q++] = pos[j] * k; p[q++] = pos[j + 1]; p[q++] = pos[j + 2]; }
      for (let j = 0, q = N.length; j < pos.length; j += 3) { N[q++] = nrm[j] * k; N[q++] = nrm[j + 1]; N[q++] = nrm[j + 2]; }
      for (let j = 0, q = U.length, m = pos.length / 3 * 2; j < m; j++) U[q++] = uv ? uv[j] : 0;
      for (let i = 0, q = I.length; i < n; i += 3) {
        I[q++] = base + (ix ? ix[i] : i); I[q++] = base + (ix ? ix[i + one] : i + one); I[q++] = base + (ix ? ix[i + two] : i + two);
      }
    }
    g.dispose();
    return this;
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.i);
    g.userData.twins = this.twins; // [first vertex, vertices] of every left half; its right one follows (js/car/coarse.js)
    return g;
  }
}

/**
 * Left-half grid from sample(i, j) → {p, n, u, v}; returns an indexed geometry facing outward. `skip`: cells left out,
 * `thin(i, j)`: column i has no height between rows j and j + 1, so that half of the cell is left out.
 */
function grid(cols, rows, sample, flip = false, skip = null, thin = null) {
  const b = new Bucket(), o = { x: 0, y: 0, z: 0, nx: 0, ny: 0, nz: 0, u: 0, v: 0 };
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) { sample(i, j, o); b.vert(o.x, o.y, o.z, o.nx, o.ny, o.nz, o.u, o.v); }
  for (let i = 0; i < cols - 1; i++) {
    for (let j = 0; j < rows - 1; j++) {
      if (skip?.(i, j)) continue;
      const a = i * rows + j, c = a + rows;
      if (thin) { if (!thin(i + 1, j)) b.i.push(a, c, c + 1); if (!thin(i, j)) b.i.push(a, c + 1, a + 1); }
      else if (flip) b.quad(a, a + 1, c + 1, c); else b.quad(a, c, c + 1, a + 1);
    }
  }
  return b.build();
}

/**
 * Opening in the skin as a closed loop of [s, y] points, counter-clockwise seen from outside at the nose.
 * `cut`: { c: [s, y], r } for a circle or { pts: [[s, y], …], round } for a rounded polygon; `rear` counts s from
 * the middle of the tail. The centre must see the whole edge. With `centre` the opening runs across the centre line:
 * pts then start at [0, low], go round the left half and end at [0, high], and the result is an open line.
 */
function cutLoop(cut, L) {
  const out = [];
  if (cut.r) {
    for (let k = 0; k < 40; k++) { const a = k / 40 * Math.PI * 2; out.push([cut.c[0] + Math.cos(a) * cut.r, cut.c[1] + Math.sin(a) * cut.r]); }
  } else {
    const P = cut.pts, n = P.length, toward = (a, b, d) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]), t = Math.min(0.48, d / l); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; };
    for (let i = 0; i < n; i++) {
      const end = cut.centre && (i === 0 || i === n - 1), last = cut.centre && i + 1 === n - 1;
      if (cut.centre && i === n - 1) { out.push(P[i]); break; }
      const p = P[i], a = toward(p, P[(i + n - 1) % n], cut.round), b = end ? p : toward(p, P[(i + 1) % n], cut.round), next = last ? P[i + 1] : toward(P[(i + 1) % n], p, cut.round);
      if (end) out.push(p);
      else for (let k = 0; k <= 6; k++) { const t = k / 6, u = 1 - t; out.push([u * u * a[0] + 2 * u * t * p[0] + t * t * b[0], u * u * a[1] + 2 * u * t * p[1] + t * t * b[1]]); }
      const m = Math.ceil(Math.hypot(next[0] - b[0], next[1] - b[1]) / 0.03);
      for (let k = 1; k < m; k++) out.push([b[0] + (next[0] - b[0]) * k / m, b[1] + (next[1] - b[1]) * k / m]);
    }
  }
  return cut.rear ? out.map(([s, y]) => [L - s, y]).reverse() : out;
}
const middle = (loop, centre = false) => { const a = loop.map((p) => p[0]), b = loop.map((p) => p[1]); return [centre ? (a[0] + a[a.length - 1]) / 2 : (Math.min(...a) + Math.max(...a)) / 2, (Math.min(...b) + Math.max(...b)) / 2]; };

/** Wheel arch lip (design.archLip), metres: width of the step around the band, half its edge, radius where it turns inward. */
const LIP = { step: 0.006, edge: 0.0008, radius: 0.0035 };
/** Steps of the lines around a wheel opening: on each upright side and over the wheel. */
const SIDE = 7, ARC = 44;

/** Atlas layout shared by the body UVs and the paint canvas: flank on top, plan view below. */
export const ATLAS = { w: 2048, h: 1024, split: 560, yMin: 0.1, yMax: 1.12, xMax: 1.0 };

/**
 * Analytic car body.
 * @param {object} d design from designs.js
 */
export class Body {
  constructor(d) {
    this.d = d;
    /** Built with the fields for creased bodies (see the top of the file). */
    this.shaped = !!(d.stations || d.creases || d.archLip || d.hull);
    this.outline = new Outline(d.outline, this.shaped);
    if (d.hull) {
      const L = this.outline.length, at = (h) => (h.rear ? L - h.s : h.s), wall = d.hull.map((h) => ({ at: at(h), f: profile(h.side) }));
      this.hull = sheet(wall, [0, L, 0.035], [d.sill - 0.02, 1.14, 0.02], false);
      this.rimAt = smoothProfile(d.hull.map((h) => [at(h), h.rim]), 0.05);
      const deck = [...d.deck].sort((a, b) => a.z - b.z), z0 = deck[0].z, z1 = deck.at(-1).z;
      this.deck = sheet(deck.map((q) => ({ at: q.z, f: profile(q.top) })), [z0, z1, 0.04], [0, 0.96, 0.02], true);
    }
    this.topY = profile(d.topY ?? [[0, 0], [1, 0]]);
    this.side = profile(d.side ?? d.stations?.[0].side ?? [[0, 0], [1, 0]]);
    this.front = profile(d.front ?? [[0, 0], [1, 0]]);
    this.rear = profile(d.rear ?? [[0, 0], [1, 0]]);
    this.zMin = d.outline[d.outline.length - 1][1] - 0.05;
    this.zMax = d.outline[0][1] + 0.05;
    this._o = { x: 0, z: 0, nx: 0, nz: 0 };
    if (this.shaped) {
      this.topY = this.hull ? (z) => this.deck(z, 0) : smoothProfile(d.topY, 0.06);
      if (d.stations?.some((q, i, all) => i && q.z <= all[i - 1].z)) throw new Error('stations must be sorted by z');
      this.stations = (d.stations ?? [{ z: 0, side: d.side ?? [[0, 0], [1, 0]] }]).map((q) => ({ z: q.z, side: smoothProfile(q.side, 0.02) }));
      this.lift = d.archLip ? d.archLip.lift ?? 0.003 : 0;
      this._frames = new Array(1024);
    }
    const creases = (d.creases ?? []).map((c) => new Crease(c, this.outline)), spots = Array.from({ length: 81 }, (_, k) => this.outline.at(this.outline.length * k / 80, {}));
    /** Creases as built: flank upwards, then top outwards. Each has name, at(z), strength(s or -z) and e, half the width of its edge. */
    this.flankCreases = inOrder(creases.filter((c) => c.on === 'flank'), spots.map((o) => ({ t: o.s, z: o.z })));
    this.topCreases = inOrder(creases.filter((c) => c.on === 'top'), spots.map((o) => ({ t: -o.z, z: o.z })));
    this.creases = [...this.flankCreases, ...this.topCreases];
    this._shoulders = new Map();
    /** Openings for lamps: skin() leaves them out, loft() builds what sits in them. */
    this.cuts = (d.cuts ?? []).map((cut) => Object.assign(this.cutLine(cut), { centre: !!cut.centre, name: cut.name }));
    this._a = new THREE.Vector3(); this._b = new THREE.Vector3(); this._c = new THREE.Vector3(); this._e = new THREE.Vector3();
  }

  /** Height of hood, belt and deck above the ground; `plain` leaves the creases out. */
  topAt(x, z, plain = false) {
    const d = this.d, r = x / d.halfWidth;
    let y = this.hull ? this.deck(z, Math.abs(x)) : this.topY(z) - d.crown * r * r * (1 + r * r * 0.6) + (d.relief ? d.relief(Math.abs(x), z) : 0);
    if (plain) return y;
    for (const c of this.topCreases) {
      const k = c.strength(-z);
      if (!k) continue;
      // Towards the middle the swell ends at the centre line at the latest; on the centre line itself both sides are alike.
      const { v, q } = c.spot(z);
      y += c.depth * k * fold((Math.abs(x) - v) * q, v > c.e ? Math.max(c.e, Math.min(c.w0, v * q)) : c.w1, c.w1, c.e);
    }
    return y;
  }

  /** Upward normal of hood, belt and deck at (x, z). */
  topNormal(x, z, out) {
    if (this.shaped) { const h = 0.0001, y = this.topAt(x, z); return out.set(y - this.topAt(x + h, z), h, y - this.topAt(x, z + h)).normalize(); }
    const h = 0.006;
    return out.set(this.topAt(x - h, z) - this.topAt(x + h, z), 2 * h, this.topAt(x, z - h) - this.topAt(x, z + h)).normalize();
  }

  /** What insetAt() needs to know about one place on the outline, o as Outline.at() fills it. */
  frameOf(o) {
    const d = this.d, S = this.stations, f = o.nz * o.nz, F = { s: 0, o, f, i: 0, t: 0, arches: [], folds: [], edge: 0, y: NaN, v: 0 };
    while (F.i < S.length - 2 && o.z > S[F.i + 1].z) F.i++;
    if (S.length > 1) F.t = clamp((o.z - S[F.i].z) / (S[F.i + 1].z - S[F.i].z), 0, 1);
    for (const z of [d.axle, -d.axle]) if (Math.abs(o.z - z) < d.arch + 0.45 && f < 1) F.arches.push({ dz: o.z - z, flare: this.hull ? 0 : z > 0 ? d.flare[0] : d.flare[1] });
    for (const c of this.flankCreases) {
      let k = c.strength(o.s);
      if (!k) continue;
      const y = c.at(o.z);
      // Close to the lip of a wheel arch the fender has no other edge.
      if (d.archLip) for (const a of F.arches) k *= 1 - (1 - f) * (1 - ease5((this.archGap(a.dz, y) - this.lipZone) / 0.04));
      if (k > 0) F.folds.push({ c, y, k: k * c.depth, q: c.tilt(o.z) });
    }
    return F;
  }
  /** Frame at arc length s, kept because every place is asked for many times. */
  frame(s) {
    const i = Math.floor(s * 1e5) & 1023;
    let F = this._frames[i];
    if (F === undefined || F.s !== s) {
      F = this._frames[i] = this.frameOf(this.outline.at(s, { x: 0, z: 0, nx: 0, nz: 0, s: 0 }));
      F.s = s;
    }
    return F;
  }

  /** Distance from the edge of a wheel opening: round above the hub, upright below it. */
  archGap(dz, y) { const dy = y - this.d.wheelY; return (dy < 0 ? Math.abs(dz) : Math.hypot(dz, dy)) - this.d.arch; }
  /** Distance from the opening at which the lip ends and the fender begins. */
  get lipZone() { return this.d.archLip ? this.d.archLip.width + LIP.step : 0; }

  /** Flank profile between the stations: a cubic through all of them at height y, level at the first and the last. */
  sideAt({ i, t }, y) {
    const S = this.stations, b = S[i].side(y);
    if (t === 0) return b;
    const c = S[i + 1].side(y);
    if (t === 1) return c;
    const h = S[i + 1].z - S[i].z, d = (c - b) / h, mean = (u) => (u * d <= 0 ? 0 : 2 * u * d / (u + d)), t2 = t * t, t3 = t2 * t;
    const m0 = i ? mean((b - S[i - 1].side(y)) / (S[i].z - S[i - 1].z)) : 0, m1 = i + 2 < S.length ? mean((S[i + 2].side(y) - c) / (S[i + 2].z - S[i + 1].z)) : 0;
    return b * (2 * t3 - 3 * t2 + 1) + h * m0 * (t3 - 2 * t2 + t) + c * (3 * t2 - 2 * t3) + h * m1 * (t3 - t2);
  }

  /** How far the skin sits inside the outline at height y of a frame; `plain` leaves the creases out. */
  insetAt(F, y, plain = false) {
    if (!plain && y === F.y) return F.v; // wall() and wallNormal() ask for the same point
    const d = this.d, f = F.f;
    let v = 0;
    if (this.hull) v = this.hull(F.o.s, y);
    else {
      if (f < 1) v += (1 - f) * this.sideAt(F, y);
      if (f > 0) v += f * (F.o.nz > 0 ? this.front(y) : this.rear(y));
    }
    for (const { dz, flare } of F.arches) {
      const r = this.archGap(dz, y), g = Math.max(0, r) / d.flareWidth;
      if (!this.hull) v -= (1 - f) * flare * Math.exp(-g * g);
      if (this.lift && r < this.lipZone) v -= (1 - f) * this.lift * fold(r - d.archLip.width, Infinity, LIP.step, LIP.edge);
    }
    if (plain) return v;
    for (const { c, y: at, k, q } of F.folds) v -= k * fold((y - at) * q, c.w0, c.w1, c.e);
    F.y = y; F.v = v;
    return v;
  }

  /** How far the skin sits inside the outline at arc length s and height y. */
  inset(o, y) {
    if (this.shaped) return this.insetAt(this.frameOf(o), y);
    const d = this.d, f = o.nz * o.nz;
    let v = (1 - f) * this.side(y) + f * (o.nz > 0 ? this.front(y) : this.rear(y));
    for (const z of [d.axle, -d.axle]) {
      const r = Math.hypot(o.z - z, y - d.wheelY) - d.arch;
      if (r < 0.45) v -= (1 - f) * (z > 0 ? d.flare[0] : d.flare[1]) * Math.exp(-Math.pow(Math.max(0, r) / d.flareWidth, 2));
    }
    return v;
  }

  /** Skin point at (s, y), pushed outward by `off`. */
  wall(s, y, off, out) {
    const F = this.shaped ? this.frame(s) : null, o = F ? F.o : this.outline.at(s, this._o), k = (F ? this.insetAt(F, y) : this.inset(o, y)) - off;
    return out.set(o.x - o.nx * k, y, o.z - o.nz * k);
  }

  /** Skin point of the flank at (z, y), pushed outward by `off`: wall() for those who think in z. */
  flank(z, y, off, out) { return this.wall(this.outline.sAtZ(z), y, off, out); }

  /** Outward normal at (s, y). */
  wallNormal(s, y, out) {
    if (this.shaped) {
      // From the slopes of the inset, so a fold is as sharp as its edge and the outline has no facets.
      const h = 0.0002, g = 0.00004, A = this.frame(s + h), F = this.frame(s), { nx, nz } = F.o, inset = this.insetAt(F, y);
      const ky = (this.insetAt(F, y + g) - inset) / g, ks = (this.insetAt(A, y) - inset) / h;
      // Inside a bend of the outline the skin is shorter than the outline.
      const bend = ((A.o.nx - nx) * nz - (A.o.nz - nz) * nx) / h, k = ks / Math.max(0.2, 1 - bend * inset);
      out.set(nx + nz * k, ky, nz - nx * k);
      if (s <= 1e-6 || s >= this.outline.length - 1e-6) out.x = 0;
      return out.normalize();
    }
    const h = 0.004;
    this.wall(s + h, y, 0, this._a); this.wall(s - h, y, 0, this._b);
    this._a.sub(this._b);
    this.wall(s, y + h, 0, this._c); this.wall(s, y - h, 0, this._b);
    this._c.sub(this._b);
    out.crossVectors(this._a, this._c).normalize();
    if (s <= 1e-6 || s >= this.outline.length - 1e-6) { out.x = 0; out.normalize(); }
    return out;
  }

  /** Upper end of the flank, where the shoulder radius begins. */
  shoulder(s) {
    const kept = this._shoulders.get(s);
    if (kept !== undefined) return kept;
    if (this.hull) { const y = this.rimAt(s) - this.d.shoulder[0]; if (this._shoulders.size > 3000) this._shoulders.clear(); this._shoulders.set(s, y); return y; }
    let y = this.topY((this.shaped ? this.frame(s).o : this.outline.at(s, this._o)).z) - this.radius(s);
    for (let k = 0; k < 3; k++) { this.wall(s, y, 0, this._e); y = this.topAt(this._e.x, this._e.z) - this.radius(s); }
    if (this._shoulders.size > 3000) this._shoulders.clear();
    this._shoulders.set(s, y);
    return y;
  }

  radius(s) {
    const o = this.shaped ? this.frame(s).o : this.outline.at(s, this._o), f = o.nz * o.nz;
    return this.d.shoulder[0] * (1 - f) + this.d.shoulder[o.nz > 0 ? 1 : 2] * f;
  }

  /** Lower edge of the skin: sill, or the wheel arch. */
  bottom(s) {
    const d = this.d, o = this.outline.at(s, this._o);
    if (Math.abs(o.x) > d.halfWidth * 0.75) {
      for (const z of [d.axle, -d.axle]) {
        const dz = o.z - z;
        if (Math.abs(dz) < d.arch) return Math.max(d.sill, d.wheelY + Math.sqrt(d.arch * d.arch - dz * dz));
      }
    }
    return d.sill;
  }

  /** Point on the rounded shoulder, a = 0 at the flank, π/2 on top. */
  round(s, a, out) {
    if (this.hull) {
      // From the flank just below the rim to the top just inside it, bent towards the place where both meet.
      const r = this.d.shoulder[0], y = this.shoulder(s), F = this.frame(s), { x, z, nx, nz } = F.o, k0 = F.edge ||= this.insetAt(F, y), k1 = this.insetAt(F, y + r), k2 = k1 + r;
      const t = a / (Math.PI / 2), u = 1 - t, yc = Math.min(y + r, this.topAt(x - nx * k1, z - nz * k1)), k = u * u * k0 + 2 * u * t * k1 + t * t * k2;
      return out.set(x - nx * k, u * u * y + 2 * u * t * yc + t * t * this.topAt(x - nx * k2, z - nz * k2), z - nz * k);
    }
    const r = this.radius(s), y = this.shoulder(s), F = this.shaped ? this.frame(s) : null;
    const o = F ? F.o : this.outline.at(s, this._o), k = (F ? F.edge ||= this.insetAt(F, y) : this.inset(o, y)) + r * (1 - Math.cos(a));
    out.set(o.x - o.nx * k, 0, o.z - o.nz * k);
    out.y = this.topAt(out.x, out.z) - r + r * Math.sin(a);
    return out;
  }

  /** Edge of an opening with a point wherever a crease meets it, for the skin as well as for what sits in the opening. */
  cutLine(cut) {
    const loop = cutLoop(cut, this.outline.length), lines = this.flankCreases, o = {};
    // Distance of an edge point from each crease, NaN where the crease is not there.
    const seen = (p) => { this.outline.at(p[0], o); return lines.map((c) => (c.strength(o.s) < 0.02 ? NaN : (p[1] - c.at(o.z)) * c.tilt(o.z))); };
    if (!lines.length) return loop;
    const out = [], n = loop.length, far = loop.map(seen);
    for (let i = 0; i < n; i++) {
      const p = loop[i], q = loop[(i + 1) % n], met = [];
      out.push(p);
      if (cut.centre && i === n - 1) break;
      for (let m = 0; m < lines.length; m++) for (const e of [-lines[m].e, 0, lines[m].e]) {
        const c = lines[m], u = far[i][m] - e;
        if (!(u * (far[(i + 1) % n][m] - e) < 0)) continue;
        let a = 0, b = 1;
        for (let k = 0; k < 24; k++) { const t = (a + b) / 2; if ((seen([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t])[m] - e) * u > 0) a = t; else b = t; }
        const t = (a + b) / 2;
        if (t > 1e-3 && t < 1 - 1e-3) met.push([t, Object.assign([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t], { tag: `${c.name} ${e} ${q[1] > p[1]}` })]);
      }
      met.sort((a, b) => a[0] - b[0]);
      out.push(...met.map((m) => m[1]));
    }
    return out;
  }

  uvWall(s, y) { return [Math.abs(s) / this.outline.length, 1 - ((ATLAS.yMax - y) / (ATLAS.yMax - ATLAS.yMin) * ATLAS.split) / ATLAS.h]; }
  uvTop(x, z) {
    return [(this.zMax - z) / (this.zMax - this.zMin), 1 - (ATLAS.split + 2 + Math.min(1, Math.abs(x) / ATLAS.xMax) * (ATLAS.h - ATLAS.split - 4)) / ATLAS.h];
  }

  /** Column positions along the outline: even spacing plus exact wheel arch edges. */
  columns() {
    if (this.shaped) return this.bendColumns();
    const d = this.d, L = this.outline.length, list = [];
    for (let k = 0; k <= Math.round(L / 0.06); k++) list.push(k / Math.round(L / 0.06) * L);
    const inside = (s) => {
      const o = this.outline.at(s, this._o);
      return Math.abs(o.x) > d.halfWidth * 0.75 && (Math.abs(o.z - d.axle) < d.arch + 0.01 || Math.abs(o.z + d.axle) < d.arch + 0.01);
    };
    const keep = list.filter((s) => !inside(s));
    for (const z of [d.axle, -d.axle]) {
      keep.push(this.outline.sAtZ(z + d.arch + 0.002), this.outline.sAtZ(z - d.arch - 0.002));
      for (let k = 0; k <= 30; k++) keep.push(this.outline.sAtZ(z + (d.arch - 0.001) * Math.cos(k / 30 * Math.PI)));
    }
    // Twice as many lines around the corners, where the paint mirrors the horizon.
    if (d.fineCorners) {
      const n = keep.length;
      for (let i = 0; i < n - 1; i++) { const s = (keep[i] + keep[i + 1]) / 2, o = this.outline.at(s, this._o); if (keep[i + 1] - keep[i] > 0.03 && Math.abs(o.x) > 0.5 && Math.abs(o.z) > d.axle + d.arch) keep.push(s); }
    }
    // A line just outside each end of an opening, so neighbouring openings never share a cell.
    for (const loop of this.cuts) { const s = loop.map((p) => p[0]); keep.push(...[Math.min(...s) - 0.008, Math.max(...s) + 0.008].filter((v) => v > 0 && v < L)); }
    return keep.sort((a, b) => a - b);
  }

  /**
   * Columns of a body with creases: one about every 3.5 degrees of a corner, every 30 mm around a wheel, 60 mm where the
   * outline is nearly straight, and one on each side of an opening and where a crease of the top runs over the edge.
   */
  bendColumns() {
    const d = this.d, L = this.outline.length, o = {}, a = {}, b = {}, h = 0.02;
    const plain = spread((u) => {
      const s = u * L;
      this.outline.at(s, o); this.outline.at(s + h, a); this.outline.at(s - h, b);
      const wheel = Math.abs(o.nx) > 0.8 && Math.min(Math.abs(o.z - d.axle), Math.abs(o.z + d.axle)) < d.arch + 0.08;
      return L * Math.max(17, wheel ? 32 : 0, Math.acos(Math.min(1, a.nx * b.nx + a.nz * b.nz)) / (2 * h) / 0.06);
    }, 220).map((u) => u * L);
    const must = [0, L];
    this.archRooms().forEach((room, w) => { const z = w ? -d.axle : d.axle, s = this.archLine(z, (k) => room[k]).map((p) => p[0]); must.push(Math.min(...s) - 0.012, Math.max(...s) + 0.012); });
    for (const loop of this.cuts) { const s = loop.map((p) => p[0]); must.push(...[Math.min(...s) - 0.008, Math.max(...s) + 0.008].filter((v) => v > 0 && v < L)); }
    for (const c of this.topCreases) {
      const out = (s) => { this.round(s, Math.PI / 2, this._b); return c.strength(-this._b.z) > 1e-3 ? this._b.x - c.at(this._b.z) : NaN; };
      for (let i = 1, u = out(0); i < plain.length; i++) {
        const v = out(plain[i]);
        if (u * v < 0) { let p = plain[i - 1], q = plain[i]; for (let k = 0; k < 20; k++) { const m = (p + q) / 2; if (out(m) * u > 0) p = m; else q = m; } must.push((p + q) / 2); }
        u = v;
      }
    }
    return [...must, ...plain.filter((s) => must.every((m) => Math.abs(m - s) > 0.012))].sort((p, q) => p - q);
  }

  /** Rows of the flank between lo and hi, per column, and the crease a row belongs to. */
  flankRows(cols, lo, hi) {
    if (!this.shaped) {
      const WALL = 30, sill = this.d.sill;
      // Rows keep their height over the wheel arches and end at the edge: slanted rows would give jagged reflections there.
      return { rows: cols.map((_, i) => Array.from({ length: WALL }, (_, j) => Math.max(lo[i], sill + (hi[i] - sill) * (j / (WALL - 1))))), tag: () => null };
    }
    // Plain rows crowd where the profiles bend, looked at in some places along the car.
    const L = this.outline.length, probes = [0, 0.12, 0.3, 0.42, 0.5, 0.58, 0.72, 0.88, 1].map((u) => {
      const F = this.frame(u * L), size = this.shoulder(u * L) - lo[0];
      return { size, at: (v) => this.insetAt(F, lo[0] + v * size, true) };
    });
    const plain = spread(bends(probes, 16, 140), 32), lines = this.flankCreases;
    const spans = lines.map((c) => {
      const at = cols.map((s, i) => ({ s, i })).filter(({ s }) => c.strength(s) > 0), mid = at.reduce((n, { s, i }) => n + (c.at(this.frame(s).o.z) - lo[i]) / (hi[i] - lo[i]), 0) / (at.length || 1);
      return [mid + c.rows()[0] / 0.6, mid + c.rows().at(-1) / 0.6];
    });
    const shares = gapShares(plain, spans, 0.012);
    const rows = cols.map((s, i) => {
      const z = this.frame(s).o.z;
      return placeRows(lines.map((c) => ({ active: c.strength(s) > 1e-4, pos: c.rows().map((e) => c.at(z) + e / c.tilt(z)) })), shares, lo[i], hi[i], 0.012);
    });
    const names = [null];
    for (let k = 0; k < shares.length; k++) { names.push(...shares[k].map(() => null)); if (lines[k]) names.push(...lines[k].rows().map((e) => `${lines[k].name} ${e}`)); }
    return { rows, tag: (j) => names[j] };
  }

  /** Way from the edge of the top (0) to the centre line (1) for each row of a column that starts at q and ends at z = end. */
  topRows(cols, edges) {
    if (!this.shaped) { const CAP = 12; return cols.map(() => Array.from({ length: CAP }, (_, j) => j / (CAP - 1))); }
    const W = this.d.halfWidth, lines = [...this.topCreases].reverse(), places = [2.0, 1.7, 1.4, 1.1, 0.8, -1.7, -2.0].filter((z) => z < this.zMax - 0.1 && z > this.zMin + 0.1);
    const plain = spread(bends(places.map((z) => ({ size: W, at: (u) => this.topAt(W * (1 - u), z, true) })), 15, 60), 20);
    const spans = lines.map((c) => { const x = 1 - c.at((clamp(-c.t0, this.zMin, this.zMax) + clamp(-c.t1, this.zMin, this.zMax)) / 2) / W; return [x - c.rows().at(-1) / W, x - c.rows()[0] / W]; });
    const shares = gapShares(plain, spans, 0.012);
    return edges.map(({ x, z, end }) => {
      const pos = (c, e) => {
        // Where the way to the centre line has the distance e from the crease.
        const miss = (t) => (x * (1 - t) - c.at(z + (end - z) * t)) * c.tilt(z + (end - z) * t) - e;
        if (miss(0) <= 0) return 0;
        if (miss(1) >= 0) return 1;
        let a = 0, b = 1, u = miss(0), v = miss(1), t = 0;
        for (let k = 0; k < 24 && b - a > 1e-9; k++) { t = k % 3 === 2 ? (a + b) / 2 : a + (b - a) * u / (u - v); const w = miss(t); if (Math.abs(w) < 1e-9) break; if (w > 0) { a = t; u = w; } else { b = t; v = w; } }
        return t;
      };
      return placeRows(lines.map((c) => { const at = [...c.rows()].reverse().map((e) => pos(c, e)); return { pos: at, active: at[0] > 0 && c.strength(-(z + (end - z) * at[0])) > 1e-4 }; }), shares, 0, 1, 0.015);
    });
  }

  /** Flank, shoulder and top surface of the left half. */
  skin() {
    const cols = this.columns(), ROUND = 6, L = this.outline.length, shaped = this.shaped;
    const p = new THREE.Vector3(), n = new THREE.Vector3(), q = new THREE.Vector3();
    const put = (o, uv) => { o.x = p.x; o.y = p.y; o.z = p.z; o.nx = n.x; o.ny = n.y; o.nz = n.z; [o.u, o.v] = uv; };
    const ta = new THREE.Vector3(), tb = new THREE.Vector3(), tc = new THREE.Vector3();
    const roundNormal = (s, a, out) => {
      const h = 0.004;
      this.round(s + h, a, ta); this.round(s - h, a, tb); ta.sub(tb);
      this.round(s, a + 0.02, tc); this.round(s, a - 0.02, tb); tc.sub(tb);
      out.crossVectors(ta, tc).normalize();
      if (s <= 1e-6 || s >= L - 1e-6) { out.x = 0; out.normalize(); }
      return out;
    };
    // A body with creases has its wheel openings cut out below, the others end their rows at the edge.
    const lo = cols.map((s) => (shaped ? this.d.sill : this.bottom(s))), hi = cols.map((s) => this.shoulder(s));
    const { rows, tag } = this.flankRows(cols, lo, hi), WALL = rows[0].length, rowY = (i, j) => rows[i][j], point = (i, j, side) => Object.assign([cols[i], rowY(i, j)], { tag: tag(j) && `${tag(j)} ${side}` });
    // Cells left out per opening: columns i0..i1, rows j0..j1.
    const gone = this.cuts.map((loop) => {
      const s = loop.map((p) => p[0]), y = loop.map((p) => p[1]), s0 = Math.min(...s), s1 = Math.max(...s), y0 = Math.min(...y), y1 = Math.max(...y);
      const front = loop.centre && s0 < 1e-6, rear = loop.centre && !front;
      const i0 = front ? 0 : cols.findLastIndex((v) => v < s0), i1 = rear ? cols.length - 1 : cols.findIndex((v) => v > s1);
      let j0 = WALL - 1, j1 = 0;
      for (let i = i0; i <= i1; i++) {
        let a = 0, b = WALL - 1;
        while (a < WALL - 1 && rowY(i, a + 1) < y0 - 0.003) a++;
        while (b > 0 && rowY(i, b - 1) > y1 + 0.003) b--;
        j0 = Math.min(j0, a); j1 = Math.max(j1, b);
        if (rowY(i, b) <= y1) throw new Error(`opening ${loop.name ?? ''} at s ${s0.toFixed(2)} reaches into the shoulder`);
      }
      return { loop, i0, i1, j0, j1, front, rear };
    });
    const wheels = shaped ? this.wheelHoles(cols, rows) : [];
    for (const g of gone) if (wheels.some((w) => g.i0 < w.i1 && g.i1 > w.i0)) throw new Error(`opening ${g.loop.name ?? ''} is too close to a wheel arch`);
    const flank = grid(cols.length, WALL + ROUND, (i, j, o) => {
      const s = cols[i];
      if (j < WALL) {
        const y = rowY(i, j);
        this.wall(s, y, 0, p); this.wallNormal(s, y, n);
        put(o, this.uvWall(s, y));
      } else {
        const a = (j - WALL + 1) / ROUND * Math.PI / 2;
        this.round(s, a, p); roundNormal(s, a, n);
        put(o, this.uvWall(s, p.y));
      }
    }, false, (i, j) => gone.some((g) => i >= g.i0 && i < g.i1 && j >= g.j0 && j < g.j1) || wheels.some((w) => i >= w.i0 && i < w.i1 && j < w.top[i - w.i0]),
    shaped ? (i, j) => j < WALL - 1 && rowY(i, j + 1) - rowY(i, j) < 1e-7 : null);
    const rims = gone.map(({ loop, i0, i1, j0, j1, front, rear }) => {
      // Four sides, counter-clockwise: low, far, high, near. The side on the centre line is open.
      const low = [], far = [], high = [], near = [];
      for (let i = i0; i < i1; i++) low.push([cols[i], rowY(i, j0)]);
      for (let j = j0; j < j1; j++) far.push(point(i1, j, true));
      for (let i = i1; i > i0; i--) high.push([cols[i], rowY(i, j1)]);
      for (let j = j1; j > j0; j--) near.push(point(i0, j, false));
      if (front) return this.rim([...low, ...far, ...high, [cols[i0], rowY(i0, j1)]], loop);
      if (rear) return this.rim([...high, ...near, ...low, [cols[i1], rowY(i1, j0)]], loop);
      return this.rim([...low, ...far, ...high, ...near], loop);
    });
    for (const w of wheels) rims.push(this.rim(w.edge(point), w.ring));
    const zHi = this.zMax - 0.55, zLo = this.zMin + 0.55, edges = cols.map((s) => { this.round(s, Math.PI / 2, q); return { x: q.x, z: q.z, end: clamp(q.z, zLo, zHi) }; });
    if (shaped) {
      // At nose and tail the columns meet the centre line one after the other: a common end would show as a star in the paint.
      for (const [i, far] of [[0, edges.findIndex((e) => e.z <= zHi)], [cols.length - 1, edges.findLastIndex((e) => e.z >= zLo)]]) {
        const len = Math.abs(cols[far] - cols[i]), a = edges[i].z, b = edges[far].z, dir = Math.sign(b - a), step = Math.sign(far - i);
        for (let k = i; k !== far; k += step) { const t = Math.abs(cols[k] - cols[i]) / len, t2 = t * t, t3 = t2 * t; edges[k].end = a + (b - a) * (3 * t2 - 2 * t3) + dir * len * (0.2 * (t3 - 2 * t2 + t) + (t3 - t2)); }
      }
    }
    const ways = this.topRows(cols, edges);
    const top = grid(cols.length, ways[0].length, (i, j, o) => {
      const q = edges[i], t = ways[i][j];
      p.set(q.x * (1 - t), 0, q.z + (q.end - q.z) * t);
      p.y = this.topAt(p.x, p.z);
      this.topNormal(p.x, p.z, n);
      if (t === 1) { n.x = 0; n.normalize(); }
      put(o, this.uvTop(p.x, p.z));
    }, false, null, shaped ? (i, j) => i === 0 || i === cols.length - 1 || ways[i][j + 1] - ways[i][j] < 1e-7 : null);
    return [flank, top, ...rims, ...(shaped ? this.archRings() : [])];
  }

  /**
   * Line around a wheel opening, rear end first: up, over the wheel and down, as [s, y] with the angle `a` at the hub.
   * `gap(k)`: metres from the edge of the opening at step k of the arc, 0 at the rear to ARC at the front.
   */
  archLine(z, gap) {
    const d = this.d, out = [], put = (dz, y, a) => out.push(Object.assign([this.outline.sAtZ(z + dz), y], { a }));
    for (let k = 0; k < SIDE; k++) put(-d.arch - gap(0), d.sill + (d.wheelY - d.sill) * k / SIDE, Math.PI);
    for (let k = 0; k <= ARC; k++) { const a = Math.PI * (1 - k / ARC), r = d.arch + gap(k); put(r * Math.cos(a), d.wheelY + r * Math.sin(a), a); }
    for (let k = SIDE - 1; k >= 0; k--) put(d.arch + gap(ARC), d.sill + (d.wheelY - d.sill) * k / SIDE, 0);
    return out;
  }

  /**
   * How far around each wheel opening the mesh runs in rings, per step of the arc: 7 cm of the fender where it swells
   * most, less where a crease, the shoulder or an opening is closer.
   */
  archRooms() {
    if (this._rooms) return this._rooms;
    const d = this.d, least = this.lipZone + (d.archLip ? 0.004 : 0.002);
    return (this._rooms = [d.axle, -d.axle].map((z) => {
      const side = (sign) => {
        const edge = this.outline.sAtZ(z + sign * d.arch);
        return this.cuts.reduce((m, loop) => { const s = loop.map((p) => p[0]); return Math.min(m, Math.max(edge - Math.max(...s), Math.min(...s) - edge) - 0.035); }, 0.07);
      };
      const rear = side(-1), front = side(1);
      return Array.from({ length: ARC + 1 }, (_, k) => {
        const a = Math.PI * (1 - k / ARC), up = Math.sin(a), along = Math.cos(a), s = this.outline.sAtZ(z + along * (d.arch + 0.03));
        let room = Math.min(0.07, (d.arch + (along < 0 ? rear : front)) / Math.max(1e-6, Math.abs(along)) - d.arch);
        const below = (y) => Math.max(least, (y - d.wheelY) / Math.max(1e-6, up) - d.arch);
        room = Math.min(room, below(this.shoulder(s) - 0.012));
        for (const { c, y, k: depth, q } of this.frame(s).folds) room += (Math.min(room, y < d.wheelY ? least : below(y - (c.e + 0.007) / q)) - room) * Math.min(1, depth / c.depth * 8);
        return Math.max(least, room);
      });
    }));
  }

  /** Cells the wheel openings take out of the flank: columns i0..i1 up to row top[i - i0], and the line the skin runs to. */
  wheelHoles(cols, rows) {
    const d = this.d;
    return [d.axle, -d.axle].map((z, w) => {
      const room = this.archRooms()[w], ring = Object.assign(this.archLine(z, (k) => room[k]), { centre: true }), s = ring.map((p) => p[0]), s0 = Math.min(...s), s1 = Math.max(...s);
      const i0 = cols.findLastIndex((v) => v < s0 - 1e-4), i1 = cols.findIndex((v) => v > s1 + 1e-4), dz = cols.map((v) => this.outline.at(v, this._o).z - z), top = [];
      for (let i = i0; i < i1; i++) {
        // Lowest row whose edge stays clear of the rings.
        const clear = (j) => [0, 0.25, 0.5, 0.75, 1].every((t) => {
          const u = dz[i] + (dz[i + 1] - dz[i]) * t, v = rows[i][j] + (rows[i + 1][j] - rows[i][j]) * t - d.wheelY, k = (1 - Math.atan2(v, u) / Math.PI) * ARC, m = Math.min(ARC - 1, Math.floor(k));
          return v > 0 && Math.hypot(u, v) > d.arch + room[m] + (room[m + 1] - room[m]) * (k - m) + 0.005;
        });
        let j = rows[i].length - 1;
        if (!clear(j)) throw new Error(`wheel arch at z ${z}: its edge at ${(d.wheelY + d.arch).toFixed(3)} m with lip reaches into the shoulder, which begins at ${rows[i][j].toFixed(3)} m`);
        while (j > 1 && clear(j - 1)) j--;
        top.push(j);
      }
      /** Edge of the hole in the grid, in the direction of the ring. */
      const edge = (point) => {
        const out = [point(i1, 0, true)];
        for (let i = i1 - 1, j = 0; i >= i0; i--) {
          const to = top[i - i0], up = to > j;
          while (j !== to) { j += up ? 1 : -1; out.push(point(i + 1, j, up)); }
          out.push(point(i, j, false));
          if (i === i0) while (j > 0) out.push(point(i, --j, false));
        }
        return out;
      };
      return { i0, i1, top, ring, edge };
    });
  }

  /** Rings of the skin around the wheel openings of the left half, with design.archLip up to the part that is turned inward. */
  archRings() {
    const d = this.d, lip = d.archLip, zone = this.lipZone;
    // [distance from the opening, offset from the skin, turn of the normal from outward (0) to the wheel (1)], back (2) at the end.
    const rings = [];
    if (lip) {
      const r = Math.min(LIP.radius, lip.width / 3);
      rings.push([zone, 0, 0], [zone - LIP.step / 2, 0, 0], [lip.width + LIP.edge, 0, 0], [lip.width - LIP.edge, 0, 0]);
      for (const k of [0, 0.5, 1]) { const a = k * Math.PI / 2; rings.push([r * (1 - Math.sin(a)), -r * (1 - Math.cos(a)), k]); }
      rings.push([0, -lip.turn, 1], [0, -lip.turn, 2], [0.005, -lip.turn, 2]);
    } else rings.push([0, 0, 0]);
    const FENDER = 5, p = new THREE.Vector3(), n = new THREE.Vector3();
    return [d.axle, -d.axle].map((z, w) => {
      const room = this.archRooms()[w], lines = [];
      for (let k = 0; k < FENDER; k++) lines.push(this.archLine(z, (m) => room[m] + (zone - room[m]) * k / FENDER));
      for (const [gap] of rings) lines.push(this.archLine(z, () => gap));
      return grid(lines.length, lines[0].length, (i, j, o) => {
        const [, off, k] = rings[Math.max(0, i - FENDER)], q = lines[i][j], [s, y] = q, a = k * Math.PI / 2;
        this.wall(s, y, off, p); this.wallNormal(s, y, n);
        if (k === 2) n.set(-1, 0, 0);
        else if (k) n.multiplyScalar(Math.cos(a)).add(this._e.set(0, -Math.sin(q.a), -Math.cos(q.a)).multiplyScalar(Math.sin(a))).normalize();
        o.x = p.x; o.y = p.y; o.z = p.z; o.nx = n.x; o.ny = n.y; o.nz = n.z; [o.u, o.v] = this.uvWall(s, y);
      }, true);
    });
  }

  /** Skin between a loop of grid points and the opening inside it, sharing the points of both; open lines on the centre line. */
  rim(edge, loop) {
    const open = loop.centre, b = new Bucket(), c = middle(loop, open), p = new THREE.Vector3(), n = new THREE.Vector3();
    const kS = 1 / Math.max(...loop.map((q) => Math.abs(q[0] - c[0]))), kY = 1 / (Math.max(...loop.map((q) => q[1])) - c[1]);
    const ring = (pts) => {
      const list = pts.map(({ 0: s, 1: y, tag }) => ({ s, y, tag, a: Math.atan2((y - c[1]) * kY, (s - c[0]) * kS) }));
      if (!open) list.sort((u, v) => u.a - v.a);
      for (const q of list) { this.wall(q.s, q.y, 0, p); this.wallNormal(q.s, q.y, n); q.i = b.vert(p.x, p.y, p.z, n.x, n.y, n.z, ...this.uvWall(q.s, q.y)); }
      return list;
    };
    const A = ring(edge), B = ring(loop);
    /** Smallest height-to-side ratio of a triangle in (s, y): negative when it is turned over, small for a sliver. */
    const shape = (u, v, w) => ((v.s - u.s) * (w.y - u.y) - (v.y - u.y) * (w.s - u.s)) / Math.max((v.s - u.s) ** 2 + (v.y - u.y) ** 2, (w.s - v.s) ** 2 + (w.y - v.y) ** 2, (u.s - w.s) ** 2 + (u.y - w.y) ** 2);
    // Walk both rings at once. Of all ways to do so take the one whose worst triangle is best. With creases there are thin
    // triangles along the lines anyway: then all count, and points on the same crease are joined.
    const nA = A.length - (open ? 1 : 0), nB = B.length - (open ? 1 : 0), at = (R, i) => R[i % R.length], best = new Float64Array((nA + 1) * (nB + 1)).fill(-Infinity), viaA = new Uint8Array(best.length), id = (i, j) => i * (nB + 1) + j;
    const sum = this.shaped, join = (v, q) => (sum ? v - (q > 1e-4 ? 1 / q : 1e6) : Math.min(v, q)), pairs = [];
    if (sum) A.forEach((a, i) => { const j = a.tag ? B.findIndex((v) => v.tag === a.tag) : -1; if (j >= 0) pairs.push([i, j]); });
    best[0] = sum ? 0 : Infinity;
    for (let i = 0; i <= nA; i++) {
      let from = 0, to = nB;
      for (const [a, b] of pairs) { if (i < a) to = Math.min(to, b); else if (i > a) from = Math.max(from, b); }
      for (let j = from; j <= to; j++) {
        if (i) { const q = join(best[id(i - 1, j)], shape(A[i - 1], at(A, i), at(B, j))); if (q > best[id(i, j)]) { best[id(i, j)] = q; viaA[id(i, j)] = 1; } }
        if (j) { const q = join(best[id(i, j - 1)], shape(at(A, i), at(B, j), B[j - 1])); if (q > best[id(i, j)]) { best[id(i, j)] = q; viaA[id(i, j)] = 0; } }
      }
    }
    for (let i = nA, j = nB; i || j;) {
      if (viaA[id(i, j)]) { b.i.push(A[i - 1].i, at(A, i).i, at(B, j).i); i--; } else { b.i.push(at(A, i).i, at(B, j).i, B[j - 1].i); j--; }
    }
    return b.build();
  }

  /**
   * Surface between copies of an opening's edge. Rows are [scale about the centre, offset from the skin, extra margin];
   * with `smooth` the normals are those of the skin (covers), otherwise those of the surface itself (housings).
   * `flat`: UVs are (s, y) in metres, for meshes and coolers that lie in an opening.
   */
  loft(cut, rows, { smooth = false, flat = false } = {}) {
    const open = cut.centre, loop = this.cutLine(cut), c = middle(loop, open), N = loop.length - (open ? 1 : 0), M = rows.length, b = new Bucket();
    const p = new THREE.Vector3(), n = new THREE.Vector3(), P = rows.map(([k, off, margin = 0]) => loop.map(([s, y]) => {
      const l = Math.hypot(s - c[0], y - c[1]) || 1, g = k + margin / l, q = [c[0] + (s - c[0]) * g, c[1] + (y - c[1]) * g];
      this.wall(q[0], q[1], off, p);
      if (smooth) this.wallNormal(q[0], q[1], n);
      return { v: p.clone(), n: smooth ? n.clone() : null, uv: q };
    }));
    const e = new THREE.Vector3(), f = new THREE.Vector3();
    for (let j = 0; j < M; j++) {
      for (let i = 0; i <= N; i++) {
        const q = P[j][i % loop.length], prev = open ? Math.max(0, i - 1) : (i + N - 1) % N, next = open ? Math.min(N, i + 1) : (i + 1) % N;
        if (smooth) n.copy(q.n);
        else {
          e.subVectors(P[j][next].v, P[j][prev].v);
          f.subVectors(P[Math.min(M - 1, j + 1)][i % loop.length].v, P[Math.max(0, j - 1)][i % loop.length].v);
          n.crossVectors(e, f).normalize();
        }
        b.vert(q.v.x, q.v.y, q.v.z, n.x, n.y, n.z, ...(flat ? q.uv : [i / N, j / (M - 1)]));
      }
    }
    for (let j = 0; j < M - 1; j++) for (let i = 0; i < N; i++) { const a = j * (N + 1) + i; b.quad(a, a + 1, a + N + 2, a + N + 1); }
    return b.build();
  }

  /** Wheel arch liners of the left half, from the skin inward to x = inner. */
  liners(inner) {
    const d = this.d, out = [], p = new THREE.Vector3();
    // Behind a lip: 3 mm around it and overlapping its inner edge.
    const wide = d.archLip ? 1 + 0.003 / d.arch : 1, off = d.archLip ? 0.005 - d.archLip.turn : -0.002;
    for (const z of [d.axle, -d.axle]) {
      const pts = [[d.arch, d.sill - d.wheelY]];
      for (let k = 0; k <= 28; k++) pts.push([Math.cos(k / 28 * Math.PI) * d.arch, Math.sin(k / 28 * Math.PI) * d.arch]);
      pts.push([-d.arch, d.sill - d.wheelY]);
      out.push(grid(pts.length, 2, (i, j, o) => {
        const [dz, dy] = pts[i], a = Math.atan2(Math.max(0, dy), dz);
        this.wall(this.outline.sAtZ(z + dz * 0.998), d.wheelY + (dy > 0 ? dy * wide : dy), off, p);
        o.x = j ? inner : p.x; o.y = p.y; o.z = z + dz * wide;
        o.nx = 0; o.ny = -Math.sin(a); o.nz = -Math.cos(a);
        o.u = 0; o.v = 0;
      }));
    }
    return out;
  }

  /**
   * Patch lying on the skin. Corners in (s, y): bottom-left, bottom-right, top-right, top-left with s growing
   * from the front (or from the rear centre when `rear`). UV runs 0..1, u along s.
   */
  patch(c, off, { rear = false, nu = 14, nv = 6 } = {}) {
    const L = this.outline.length, p = new THREE.Vector3(), n = new THREE.Vector3();
    return grid(nu, nv, (i, j, o) => {
      const u = i / (nu - 1), v = j / (nv - 1);
      let s = (c[0][0] * (1 - u) + c[1][0] * u) * (1 - v) + (c[3][0] * (1 - u) + c[2][0] * u) * v;
      const y = (c[0][1] * (1 - u) + c[1][1] * u) * (1 - v) + (c[3][1] * (1 - u) + c[2][1] * u) * v;
      if (rear) s = L - s;
      this.wall(s, y, off, p); this.wallNormal(s, y, n);
      o.x = p.x; o.y = p.y; o.z = p.z; o.nx = n.x; o.ny = n.y; o.nz = n.z; o.u = u; o.v = v;
    }, rear);
  }

  /** Sweep a closed convex section [[outward, y], ...] along the skin from s0 to s1, with end caps. */
  sweep(s0, s1, section, { taper = 0, follow = true, div = 0.05 } = {}) {
    const b = new Bucket(), n = Math.max(2, Math.ceil((s1 - s0) / div) + 1), m = section.length;
    // Faces point outward when the section runs clockwise in (outward, y).
    const area = section.reduce((sum, [x, y], i) => { const [u, v] = section[(i + 1) % m]; return sum + x * v - u * y; }, 0);
    if (area > 0) section = [...section].reverse();
    let base = { x: 0, z: 0, nx: 0, nz: 0 };
    const at = (i, j) => {
      const s = s0 + (s1 - s0) * i / (n - 1), [off, y] = section[j % m];
      const t = taper ? Math.min(1, Math.min(i, n - 1 - i) * div / taper) : 1;
      const F = this.shaped ? this.frame(s) : null;
      if (F) base = F.o; else this.outline.at(s, base);
      const k = (follow ? (F ? this.insetAt(F, y) : this.inset(base, y)) : 0) - off * (off > 0 ? t : 1);
      return [base.x - base.nx * k, y, base.z - base.nz * k];
    };
    const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), nn = new THREE.Vector3();
    for (let j = 0; j < m; j++) {
      const first = b.size;
      for (let i = 0; i < n; i++) {
        const a = at(i, j), c = at(i, j + 1), i0 = Math.max(0, i - 1), i1 = Math.min(n - 1, i + 1), f = at(i0, j), g = at(i1, j);
        e1.set(g[0] - f[0], g[1] - f[1], g[2] - f[2]); e2.set(c[0] - a[0], c[1] - a[1], c[2] - a[2]);
        nn.crossVectors(e2, e1).normalize();
        b.vert(...a, nn.x, nn.y, nn.z, i / (n - 1), 0); b.vert(...c, nn.x, nn.y, nn.z, i / (n - 1), 1);
      }
      for (let i = 0; i < n - 1; i++) { const a = first + i * 2; b.quad(a, a + 1, a + 3, a + 2); }
    }
    // End caps as fans, facing away from the strip.
    for (const i of [0, n - 1]) {
      const pts = section.map((_, j) => new THREE.Vector3(...at(i, j)));
      e1.set(...at(i ? n - 1 : 0, 0)).sub(e2.set(...at(i ? n - 2 : 1, 0))).normalize();
      const f = b.size;
      for (const q of pts) b.vert(q.x, q.y, q.z, e1.x, e1.y, e1.z, 0, 0);
      for (let j = 1; j < m - 1; j++) {
        nn.subVectors(pts[j], pts[0]).cross(e2.subVectors(pts[j + 1], pts[0]));
        if (nn.dot(e1) > 0) b.i.push(f, f + j, f + j + 1); else b.i.push(f, f + j + 1, f + j);
      }
    }
    return b.build();
  }
}

/**
 * Glasshouse: windscreen, side windows, rear screen, pillars and roof of the left half.
 * @returns {{paint: BufferGeometry, trim: BufferGeometry, glass: BufferGeometry, base: number[][]}}
 */
export function buildCabin(body, c) {
  const COUNT = [90, 150, 80], N = COUNT[0] + COUNT[1] + COUNT[2];
  /** Plan polyline through windscreen, side and rear screen; corners rounded by averaging over `soft` metres. */
  const plan = (k, soft) => {
    const raw = [];
    for (let i = 0; i < COUNT[0]; i++) { const t = i / COUNT[0]; raw.push([k.a[0] * t, k.front + (k.a[1] - k.front) * t * t]); }
    for (let i = 0; i < COUNT[1]; i++) { const t = i / COUNT[1]; raw.push([k.a[0] + (k.c[0] - k.a[0]) * t + k.bow * 4 * t * (1 - t), k.a[1] + (k.c[1] - k.a[1]) * t]); }
    for (let i = 0; i <= COUNT[2]; i++) { const t = 1 - i / COUNT[2]; raw.push([k.c[0] * t, k.rear + (k.c[1] - k.rear) * t * t]); }
    const get = (i) => (i < 0 ? [-raw[-i][0], raw[-i][1]] : i > N ? [-raw[2 * N - i][0], raw[2 * N - i][1]] : raw[i]);
    return raw.map((_, i) => {
      let x = 0, z = 0, w = 0;
      const here = get(i);
      for (let j = i - 30; j <= i + 30; j++) {
        const q = get(j), d = Math.hypot(q[0] - here[0], q[1] - here[1]);
        const g = Math.max(0, 1 - d / soft);
        x += q[0] * g; z += q[1] * g; w += g;
      }
      return [x / w, z / w];
    });
  };
  const base = plan(c.base, c.round), top = plan(c.top, c.round * 0.9);
  const roofY = profile(c.roof), r = c.fillet;
  const roofAt = (x, z) => roofY(z) - c.roofCrown * Math.pow(x / c.top.a[0], 2);
  const lookup = (arr, i) => { const a = clamp(Math.floor(i), 0, N - 1), t = i - a; return [arr[a][0] + (arr[a + 1][0] - arr[a][0]) * t, arr[a][1] + (arr[a + 1][1] - arr[a][1]) * t]; };
  const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3();
  const planNormal = (i) => {
    const a = lookup(top, Math.max(0, i - 3)), b = lookup(top, Math.min(N, i + 3));
    let tx = b[0] - a[0], tz = b[1] - a[1];
    if (i <= 3) tz *= i / 3;
    if (i >= N - 3) tz *= (N - i) / 3;
    const l = Math.hypot(tx, tz) || 1;
    return [-tz / l, tx / l];
  };
  const point = (i, t, out) => {
    const flip = i < 0 || i > N ? -1 : 1;
    const k = i < 0 ? -i : i > N ? 2 * N - i : i;
    const b = lookup(base, k), e = lookup(top, k), y0 = body.topAt(b[0], b[1]) - 0.012, y1 = roofAt(e[0], e[1]) - r;
    const bulge = c.bulge * 4 * t * (1 - t), n = planNormal(k);
    out.set((b[0] + (e[0] - b[0]) * t + n[0] * bulge) * flip, y0 + (y1 - y0) * t + bulge * 0.35, b[1] + (e[1] - b[1]) * t + n[1] * bulge);
    return out;
  };
  const normal = (i, t, out) => {
    point(i + 0.7, t, v1); point(i - 0.7, t, v2); v1.sub(v2);
    point(i, t + 0.012, v3); point(i, t - 0.012, v2); v3.sub(v2);
    out.crossVectors(v1, v3).normalize();
    if (i === 0 || i === N) { out.x = 0; out.normalize(); }
    return out;
  };

  // Column and row bands with their material.
  const A = COUNT[0], C = COUNT[0] + COUNT[1], f = (k) => k * COUNT[0], s = (k) => A + k * COUNT[1], e = (k) => C + k * COUNT[2];
  const bands = [[0, f(c.cut.front), 'glass'], [f(c.cut.front), f(c.cut.front + 0.022), 'trim'], [f(c.cut.front + 0.022), s(c.cut.a), 'paint'], [s(c.cut.a), s(c.cut.a + 0.012), 'trim'],
    [s(c.cut.a + 0.012), s(c.cut.b[0]), 'glass'], [s(c.cut.b[0]), s(c.cut.b[1]), c.cut.bMaterial], [s(c.cut.b[1]), s(c.cut.c - 0.012), 'glass'], [s(c.cut.c - 0.012), s(c.cut.c), 'trim'],
    [s(c.cut.c), e(c.cut.rear - 0.03), 'paint'], [e(c.cut.rear - 0.03), e(c.cut.rear), 'trim'], [e(c.cut.rear), N, 'glass']].filter(([a, b]) => b - a > 1e-6);
  const rowsDef = [[0, 0.055, 'trim', 1], [0.055, 0.5, 'glass', 5], [0.5, 0.925, 'glass', 5], [0.925, 0.955, 'trim', 1], [0.955, 1, 'paint', 1]];
  const out = { paint: new Bucket(), trim: new Bucket(), glass: new Bucket() };
  const maps = { paint: new Map(), trim: new Map(), glass: new Map() };
  const p = new THREE.Vector3(), n = new THREE.Vector3();
  const vert = (m, i, t) => {
    const key = `${i.toFixed(3)}|${t.toFixed(4)}`;
    let id = maps[m].get(key);
    if (id === undefined) {
      point(i, t, p); normal(i, t, n);
      id = out[m].vert(p.x, p.y, p.z, n.x, n.y, n.z, ...body.uvTop(p.x, p.z));
      maps[m].set(key, id);
    }
    return id;
  };
  const allCols = [0];
  for (const [a, b, mat] of bands) {
    const k = Math.max(1, Math.round((b - a) / 5));
    for (let q = 0; q < k; q++) {
      const i0 = a + (b - a) * q / k, i1 = a + (b - a) * (q + 1) / k;
      allCols.push(i1);
      for (const [t0, t1, rm, rk] of rowsDef) {
        const m = rm === 'paint' ? 'paint' : mat === 'glass' ? rm : mat === 'trim' && rm === 'glass' ? 'trim' : mat === 'trim' ? rm : mat;
        for (let j = 0; j < rk; j++) {
          const y0 = t0 + (t1 - t0) * j / rk, y1 = t0 + (t1 - t0) * (j + 1) / rk;
          out[m].quad(vert(m, i0, y0), vert(m, i1, y0), vert(m, i1, y1), vert(m, i0, y1));
        }
      }
    }
  }
  // Roof edge and roof skin.
  const ROUND = 5, CAP = 12;
  const roofPoint = (i, a, o) => {
    const q = lookup(top, i), m = planNormal(i), k = r * (1 - Math.cos(a));
    o.set(q[0] - m[0] * k, 0, q[1] - m[1] * k);
    o.y = roofAt(o.x, o.z) - r + r * Math.sin(a);
    return o;
  };
  const roofNormal = (x, z, o) => { const h = 0.01; return o.set(roofAt(x - h, z) - roofAt(x + h, z), 2 * h, roofAt(x, z - h) - roofAt(x, z + h)).normalize(); };
  const side = new THREE.Vector3(), up = new THREE.Vector3(), q = new THREE.Vector3();
  const zFront = c.top.front - 0.22, zRear = c.top.rear + 0.22;
  out.paint.add(grid(allCols.length, ROUND + 1 + CAP, (ci, j, o) => {
    const i = allCols[ci];
    if (j <= ROUND) {
      const a = j / ROUND * Math.PI / 2;
      roofPoint(i, a, p);
      normal(i, 1, side); roofNormal(p.x, p.z, up);
      n.copy(side).multiplyScalar(Math.cos(a)).addScaledVector(up, Math.sin(a)).normalize();
    } else {
      roofPoint(i, Math.PI / 2, q);
      const t = (j - ROUND) / CAP;
      p.set(q.x * (1 - t), 0, q.z + (clamp(q.z, zRear, zFront) - q.z) * t);
      p.y = roofAt(p.x, p.z);
      roofNormal(p.x, p.z, n);
      if (t === 1) { n.x = 0; n.normalize(); }
    }
    o.x = p.x; o.y = p.y; o.z = p.z; o.nx = n.x; o.ny = n.y; o.nz = n.z;
    [o.u, o.v] = body.uvTop(p.x, p.z);
  }));
  // columns: last column index (rear centre); sideColumn: middle of the side windows; pillarA: columns of the
  // painted A-pillar between windscreen and side window.
  return { paint: out.paint.build(), trim: out.trim.build(), glass: out.glass.build(), base, roofAt, point, columns: N, sideColumn: A + COUNT[1] * 0.3,
    pillarA: [f(c.cut.front), s(c.cut.a + 0.012)],
    // Side windows of the left half as column ranges, front to rear.
    windows: [[s(c.cut.a + 0.012), s(c.cut.b[0])], [s(c.cut.b[1]), s(c.cut.c - 0.012)]].filter(([a, b]) => b - a > 1) };
}

/** Box with rounded edges, centred at the origin. */
export function roundBox(w, h, d, r, seg = 4) {
  const g = new THREE.BoxGeometry(1, 1, 1, seg * 2, seg * 2, seg * 2);
  const p = g.attributes.position, n = g.attributes.normal, v = new THREE.Vector3(), c = new THREE.Vector3();
  r = Math.min(r, w / 2, h / 2, d / 2);
  const half = [w / 2, h / 2, d / 2];
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    // Spend the subdivisions on the corners: the outer segments cover only the radius.
    ['x', 'y', 'z'].forEach((k, a) => {
      const t = Math.abs(v[k]) * 2, flat = half[a] - r, sign = Math.sign(v[k]);
      const ang = clamp((t - 1 / seg) / (1 - 1 / seg), 0, 1);
      v[k] = sign * (t <= 1 / seg ? flat * t * seg : flat + r * Math.tan(ang * Math.PI / 4));
    });
    c.set(clamp(v.x, -(half[0] - r), half[0] - r), clamp(v.y, -(half[1] - r), half[1] - r), clamp(v.z, -(half[2] - r), half[2] - r));
    v.sub(c);
    if (v.lengthSq() > 1e-12) { v.normalize(); n.setXYZ(i, v.x, v.y, v.z); v.multiplyScalar(r); }
    p.setXYZ(i, c.x + v.x, c.y + v.y, c.z + v.z);
  }
  return g;
}
