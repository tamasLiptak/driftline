// Smooth car body surfaces. Every surface is an analytic function, normals come from the function itself,
// so reflections stay clean no matter how the mesh is divided.
// Body space: y = 0 on the ground, z = 0 midway between the axles, +x left, +z forward.
import * as THREE from 'three';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const step01 = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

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

/** Plan outline of the left half, from the front centre to the rear centre, addressed by arc length. */
class Outline {
  constructor(pts) {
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
  }
  /** Position and outward normal at arc length s; mirrored outside 0..length. */
  at(s, o) {
    const L = this.length;
    let flip = 1;
    if (s < 0) { s = -s; flip = -1; }
    if (s > L) { s = 2 * L - s; flip = -flip; }
    let a = 0, b = this.n;
    while (b - a > 1) { const m = (a + b) >> 1; if (this.s[m] <= s) a = m; else b = m; }
    const t = (s - this.s[a]) / (this.s[b] - this.s[a] || 1);
    o.x = (this.x[a] + (this.x[b] - this.x[a]) * t) * flip;
    o.z = this.z[a] + (this.z[b] - this.z[a]) * t;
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
    return this.s[a];
  }
}

/** Collects triangles for one material. */
export class Bucket {
  constructor() { this.p = []; this.n = []; this.uv = []; this.i = []; }
  get size() { return this.p.length / 3; }
  vert(x, y, z, nx, ny, nz, u, v) { this.p.push(x, y, z); this.n.push(nx, ny, nz); this.uv.push(u, v); return this.size - 1; }
  quad(a, b, c, d) { this.i.push(a, b, c, a, c, d); }
  /** Append a finished geometry, optionally also mirrored to the right side. */
  add(g, mirror = false) {
    const pos = g.attributes.position, nrm = g.attributes.normal, uv = g.attributes.uv;
    for (const k of mirror ? [1, -1] : [1]) {
      const base = this.size;
      for (let i = 0; i < pos.count; i++) {
        this.vert(pos.getX(i) * k, pos.getY(i), pos.getZ(i), nrm.getX(i) * k, nrm.getY(i), nrm.getZ(i), uv ? uv.getX(i) : 0, uv ? uv.getY(i) : 0);
      }
      const n = g.index ? g.index.count : pos.count, at = (i) => base + (g.index ? g.index.getX(i) : i);
      for (let i = 0; i < n; i += 3) {
        if (k > 0) this.i.push(at(i), at(i + 1), at(i + 2)); else this.i.push(at(i), at(i + 2), at(i + 1));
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
    return g;
  }
}

/** Left-half grid from sample(i, j) → {p, n, u, v}; returns an indexed geometry facing outward. */
function grid(cols, rows, sample, flip = false, skip = null) {
  const b = new Bucket(), o = { x: 0, y: 0, z: 0, nx: 0, ny: 0, nz: 0, u: 0, v: 0 };
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) { sample(i, j, o); b.vert(o.x, o.y, o.z, o.nx, o.ny, o.nz, o.u, o.v); }
  for (let i = 0; i < cols - 1; i++) {
    for (let j = 0; j < rows - 1; j++) {
      if (skip?.(i, j)) continue;
      const a = i * rows + j, c = a + rows;
      if (flip) b.quad(a, a + 1, c + 1, c); else b.quad(a, c, c + 1, a + 1);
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

/** Atlas layout shared by the body UVs and the paint canvas: flank on top, plan view below. */
export const ATLAS = { w: 2048, h: 1024, split: 560, yMin: 0.1, yMax: 1.12, xMax: 1.0 };

/**
 * Analytic car body.
 * @param {object} d design from designs.js
 */
export class Body {
  constructor(d) {
    this.d = d;
    this.outline = new Outline(d.outline);
    this.topY = profile(d.topY);
    this.side = profile(d.side);
    this.front = profile(d.front);
    this.rear = profile(d.rear);
    this.zMin = d.outline[d.outline.length - 1][1] - 0.05;
    this.zMax = d.outline[0][1] + 0.05;
    this._o = { x: 0, z: 0, nx: 0, nz: 0 };
    /** Openings for lamps: skin() leaves them out, loft() builds what sits in them. */
    this.cuts = (d.cuts ?? []).map((cut) => Object.assign(cutLoop(cut, this.outline.length), { centre: !!cut.centre, name: cut.name }));
    this._a = new THREE.Vector3(); this._b = new THREE.Vector3(); this._c = new THREE.Vector3(); this._e = new THREE.Vector3();
  }

  /** Height of hood, belt and deck above the ground. */
  topAt(x, z) {
    const d = this.d, r = x / d.halfWidth;
    return this.topY(z) - d.crown * r * r * (1 + r * r * 0.6) + (d.relief ? d.relief(Math.abs(x), z) : 0);
  }

  /** How far the skin sits inside the outline at arc length s and height y. */
  inset(o, y) {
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
    const o = this.outline.at(s, this._o), k = this.inset(o, y) - off;
    return out.set(o.x - o.nx * k, y, o.z - o.nz * k);
  }

  /** Outward normal at (s, y). */
  wallNormal(s, y, out) {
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
    let y = this.topY(this.outline.at(s, this._o).z) - this.radius(s);
    for (let k = 0; k < 3; k++) { this.wall(s, y, 0, this._e); y = this.topAt(this._e.x, this._e.z) - this.radius(s); }
    return y;
  }

  radius(s) {
    const o = this.outline.at(s, this._o), f = o.nz * o.nz;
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

  uvWall(s, y) { return [Math.abs(s) / this.outline.length, 1 - ((ATLAS.yMax - y) / (ATLAS.yMax - ATLAS.yMin) * ATLAS.split) / ATLAS.h]; }
  uvTop(x, z) {
    return [(this.zMax - z) / (this.zMax - this.zMin), 1 - (ATLAS.split + 2 + Math.min(1, Math.abs(x) / ATLAS.xMax) * (ATLAS.h - ATLAS.split - 4)) / ATLAS.h];
  }

  /** Column positions along the outline: even spacing plus exact wheel arch edges. */
  columns() {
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

  /** Flank, shoulder and top surface of the left half. */
  skin() {
    const cols = this.columns(), WALL = 30, ROUND = 6, CAP = 12, L = this.outline.length;
    const p = new THREE.Vector3(), n = new THREE.Vector3(), q = new THREE.Vector3(), o2 = { x: 0, z: 0, nx: 0, nz: 0 };
    const put = (o, uv) => { o.x = p.x; o.y = p.y; o.z = p.z; o.nx = n.x; o.ny = n.y; o.nz = n.z; [o.u, o.v] = uv; };
    /** Point on the rounded shoulder, a = 0 at the flank, π/2 on top. */
    const round = (s, a, out) => {
      const r = this.radius(s), y = this.shoulder(s);
      const o = this.outline.at(s, o2), k = this.inset(o, y) + r * (1 - Math.cos(a));
      out.set(o.x - o.nx * k, 0, o.z - o.nz * k);
      out.y = this.topAt(out.x, out.z) - r + r * Math.sin(a);
      return out;
    };
    const ta = new THREE.Vector3(), tb = new THREE.Vector3(), tc = new THREE.Vector3();
    const roundNormal = (s, a, out) => {
      const h = 0.004;
      round(s + h, a, ta); round(s - h, a, tb); ta.sub(tb);
      round(s, a + 0.02, tc); round(s, a - 0.02, tb); tc.sub(tb);
      out.crossVectors(ta, tc).normalize();
      if (s <= 1e-6 || s >= L - 1e-6) { out.x = 0; out.normalize(); }
      return out;
    };
    const lo = cols.map((s) => this.bottom(s)), hi = cols.map((s) => this.shoulder(s));

    // Rows keep their height over the wheel arches and end at the edge: slanted rows would give jagged reflections there.
    const rowY = (i, j) => Math.max(lo[i], this.d.sill + (hi[i] - this.d.sill) * (j / (WALL - 1)));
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
    const flank = grid(cols.length, WALL + ROUND, (i, j, o) => {
      const s = cols[i];
      if (j < WALL) {
        const y = rowY(i, j);
        this.wall(s, y, 0, p); this.wallNormal(s, y, n);
        put(o, this.uvWall(s, y));
      } else {
        const a = (j - WALL + 1) / ROUND * Math.PI / 2;
        round(s, a, p); roundNormal(s, a, n);
        put(o, this.uvWall(s, p.y));
      }
    }, false, (i, j) => gone.some((g) => i >= g.i0 && i < g.i1 && j >= g.j0 && j < g.j1));
    const rims = gone.map(({ loop, i0, i1, j0, j1, front, rear }) => {
      // Four sides, counter-clockwise: low, far, high, near. The side on the centre line is open.
      const low = [], far = [], high = [], near = [];
      for (let i = i0; i < i1; i++) low.push([cols[i], rowY(i, j0)]);
      for (let j = j0; j < j1; j++) far.push([cols[i1], rowY(i1, j)]);
      for (let i = i1; i > i0; i--) high.push([cols[i], rowY(i, j1)]);
      for (let j = j1; j > j0; j--) near.push([cols[i0], rowY(i0, j)]);
      if (front) return this.rim([...low, ...far, ...high, [cols[i0], rowY(i0, j1)]], loop);
      if (rear) return this.rim([...high, ...near, ...low, [cols[i1], rowY(i1, j0)]], loop);
      return this.rim([...low, ...far, ...high, ...near], loop);
    });
    const zHi = this.zMax - 0.55, zLo = this.zMin + 0.55;
    const top = grid(cols.length, CAP, (i, j, o) => {
      const s = cols[i];
      round(s, Math.PI / 2, q);
      const t = j / (CAP - 1);
      p.set(q.x * (1 - t), 0, q.z + (clamp(q.z, zLo, zHi) - q.z) * t);
      p.y = this.topAt(p.x, p.z);
      const h = 0.006;
      n.set(this.topAt(p.x - h, p.z) - this.topAt(p.x + h, p.z), 2 * h, this.topAt(p.x, p.z - h) - this.topAt(p.x, p.z + h)).normalize();
      if (t === 1) { n.x = 0; n.normalize(); }
      put(o, this.uvTop(p.x, p.z));
    });
    return [flank, top, ...rims];
  }

  /** Skin between a loop of grid points and the opening inside it, sharing the points of both; open lines on the centre line. */
  rim(edge, loop) {
    const open = loop.centre, b = new Bucket(), c = middle(loop, open), p = new THREE.Vector3(), n = new THREE.Vector3();
    const kS = 1 / Math.max(...loop.map((q) => Math.abs(q[0] - c[0]))), kY = 1 / (Math.max(...loop.map((q) => q[1])) - c[1]);
    const ring = (pts) => {
      const list = pts.map(([s, y]) => ({ s, y, a: Math.atan2((y - c[1]) * kY, (s - c[0]) * kS) }));
      if (!open) list.sort((u, v) => u.a - v.a);
      for (const q of list) { this.wall(q.s, q.y, 0, p); this.wallNormal(q.s, q.y, n); q.i = b.vert(p.x, p.y, p.z, n.x, n.y, n.z, ...this.uvWall(q.s, q.y)); }
      return list;
    };
    const A = ring(edge), B = ring(loop);
    /** Smallest height-to-side ratio of a triangle in (s, y): negative when it is turned over, small for a sliver. */
    const shape = (u, v, w) => ((v.s - u.s) * (w.y - u.y) - (v.y - u.y) * (w.s - u.s)) / Math.max((v.s - u.s) ** 2 + (v.y - u.y) ** 2, (w.s - v.s) ** 2 + (w.y - v.y) ** 2, (u.s - w.s) ** 2 + (u.y - w.y) ** 2);
    // Walk both rings at once. Of all ways to do so take the one whose worst triangle is best.
    const nA = A.length - (open ? 1 : 0), nB = B.length - (open ? 1 : 0), at = (R, i) => R[i % R.length], best = new Float64Array((nA + 1) * (nB + 1)).fill(-Infinity), viaA = new Uint8Array(best.length), id = (i, j) => i * (nB + 1) + j;
    best[0] = Infinity;
    for (let i = 0; i <= nA; i++) {
      for (let j = 0; j <= nB; j++) {
        if (i) { const q = Math.min(best[id(i - 1, j)], shape(A[i - 1], at(A, i), at(B, j))); if (q > best[id(i, j)]) { best[id(i, j)] = q; viaA[id(i, j)] = 1; } }
        if (j) { const q = Math.min(best[id(i, j - 1)], shape(at(A, i), at(B, j), B[j - 1])); if (q > best[id(i, j)]) { best[id(i, j)] = q; viaA[id(i, j)] = 0; } }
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
    const open = cut.centre, loop = cutLoop(cut, this.outline.length), c = middle(loop, open), N = loop.length - (open ? 1 : 0), M = rows.length, b = new Bucket();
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
    const d = this.d, out = [];
    const p = new THREE.Vector3();
    for (const z of [d.axle, -d.axle]) {
      const pts = [[d.arch, d.sill - d.wheelY]];
      for (let k = 0; k <= 28; k++) pts.push([Math.cos(k / 28 * Math.PI) * d.arch, Math.sin(k / 28 * Math.PI) * d.arch]);
      pts.push([-d.arch, d.sill - d.wheelY]);
      out.push(grid(pts.length, 2, (i, j, o) => {
        const [dz, dy] = pts[i], a = Math.atan2(Math.max(0, dy), dz);
        this.wall(this.outline.sAtZ(z + dz * 0.998), d.wheelY + dy, -0.002, p);
        o.x = j ? inner : p.x; o.y = p.y; o.z = z + dz;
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
    const base = { x: 0, z: 0, nx: 0, nz: 0 };
    const at = (i, j) => {
      const s = s0 + (s1 - s0) * i / (n - 1), [off, y] = section[j % m];
      const t = taper ? Math.min(1, Math.min(i, n - 1 - i) * div / taper) : 1;
      this.outline.at(s, base);
      const k = (follow ? this.inset(base, y) : 0) - off * (off > 0 ? t : 1);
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
