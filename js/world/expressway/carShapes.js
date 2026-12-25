// Shapes of the traffic: smooth shells drawn between an outline seen from above and the heights of its edges, with cut wheel
// arches, and turned wheels. They wear the pictures of carSheet.js. Built looking toward +x with the right side at +z, given out
// looking toward +z. No real makes.
import * as THREE from 'three';
import { CARS, beltAt, sheetUv } from './carSheet.js';

const mix = (a, b, t) => a + (b - a) * t, clamp = (x, a, b) => Math.min(b, Math.max(a, x));

class Shape {
  constructor() { this.p = []; this.n = []; this.t = []; this.w = []; this.i = []; this.wheel = [0, 0, 0]; }
  v([x, y, z], [a, b, c], uv) { this.p.push(-z, y, x); this.n.push(-c, b, a); this.t.push(...uv); this.w.push(...this.wheel); return this.p.length / 3 - 1; }
  /** Four corners against the clock seen from outside; uv of the picture 0..1, or one spot of it. */
  quad(a, b, c, d, name, [u0, v0, u1, v1] = [0, 0, 1, 1]) {
    const e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], f = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
    const n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], l = Math.hypot(...n) || 1; n.forEach((x, i) => { n[i] = x / l; });
    const k = [[a, u0, v0], [b, u1, v0], [c, u1, v1], [d, u0, v1]].map(([q, u, v]) => this.v(q, n, sheetUv(name, u, v))); this.i.push(k[0], k[1], k[2], k[0], k[2], k[3]);
  }
  /** A box; `faces`: pictures of the right and left side and of the rear, the rest `name`. */
  box(x0, y0, z0, x1, y1, z1, name = 'dark', { side = name, back = name } = {}) {
    const m = [0.5, 0.5, 0.5, 0.5], of = (k) => (k === 'white' || k === 'dark' ? m : [0, 0, 1, 1]);
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], side, of(side));
    this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], side, of(side));
    this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], name, m); this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], back, of(back));
    this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], name, m); this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], name, m);
  }
  /**
   * Half a skin, mirrored to the other side. `at(i, j)` gives the point of column i (from the middle of the front around the right
   * side to the middle of the rear) and row j (from below to the middle of the top); `uv(point, i, j, side)` the spot on the sheet.
   */
  skin(cols, rows, at, face, uv) {
    const P = [], N = [];
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) { P.push(at(i, j)); N.push([0, 0, 0]); }
    const id = (i, j) => i * rows + j;
    for (let i = 0; i < cols - 1; i++) for (let j = 0; j < rows - 1; j++) for (const [a, b, c] of [[id(i, j), id(i, j + 1), id(i + 1, j)], [id(i + 1, j), id(i, j + 1), id(i + 1, j + 1)]]) {
      const [p, q, r] = [P[a], P[b], P[c]], e = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], f = [r[0] - p[0], r[1] - p[1], r[2] - p[2]], n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]];
      for (const k of [a, b, c]) for (let x = 0; x < 3; x++) N[k][x] += n[x];
    }
    N.forEach((n, k) => { if (Math.abs(P[k][2]) < 1e-4) n[2] = 0; const l = Math.hypot(...n); if (l < 1e-12) { n[0] = 0; n[1] = 1; n[2] = 0; } else for (let x = 0; x < 3; x++) n[x] /= l; });
    // Which way the rows run decides the side that is out; make it the outer one.
    const m = id(cols >> 1, 1), turn = N[m][2] < 0 ? -1 : 1;
    for (const f of [1, -1]) {
      const seen = new Map(), vert = (i, j, side) => { const key = `${i},${j},${side}`; if (!seen.has(key)) { const p = P[id(i, j)], n = N[id(i, j)], q = [p[0], p[1], p[2] * f]; seen.set(key, this.v(q, [n[0] * turn, n[1] * turn, n[2] * f * turn], uv(q, side))); } return seen.get(key); };
      for (let i = 0; i < cols - 1; i++) for (let j = 0; j < rows - 1; j++) {
        const s = face(i, j), a = vert(i, j, s), b = vert(i, j + 1, s), c = vert(i + 1, j, s), d = vert(i + 1, j + 1, s);
        if (f * turn > 0) this.i.push(a, b, c, c, b, d); else this.i.push(a, c, b, c, d, b);
      }
    }
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    for (const [k, a, n] of [['position', this.p, 3], ['normal', this.n, 3], ['uv', this.t, 2], ['aWheel', this.w, 3]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, n));
    g.setIndex(this.i); g.computeBoundingSphere(); return g;
  }
}

/** Half an outline from above, front middle to rear middle: [x, z, nx, nz]. xs: places along the side. */
function outline(x0, x1, W, [cx, cz], bow, xs, fine) {
  const out = [], across = fine ? 5 : 2, turn = fine ? 6 : 2, in1 = x1 - bow, in0 = x0 + bow * 0.6;
  for (let i = 0; i < across; i++) { const t = i / across; out.push([x1 - bow * t * t, (W - cz) * t]); }
  for (let i = 0; i <= turn; i++) { const a = i / turn * Math.PI / 2; out.push([in1 - cx * (1 - Math.cos(a) ** 0.85), W - cz * (1 - Math.sin(a) ** 0.85)]); }
  for (const x of xs) if (x < in1 - cx - 0.02 && x > in0 + cx + 0.02) out.push([x, W]);
  for (let i = turn; i >= 0; i--) { const a = i / turn * Math.PI / 2; out.push([in0 + cx * (1 - Math.cos(a) ** 0.85), W - cz * (1 - Math.sin(a) ** 0.85)]); }
  for (let i = across - 1; i >= 0; i--) { const t = i / across; out.push([x0 + bow * 0.6 * t * t, (W - cz) * t]); }
  return out.map((p, i) => { const a = out[Math.max(0, i - 1)], b = out[Math.min(out.length - 1, i + 1)], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1; return [p[0], p[1], i === 0 ? 1 : i === out.length - 1 ? -1 : dz / l, i === 0 || i === out.length - 1 ? 0 : -dx / l]; });
}

/** Lower body and cabin of one of CARS, its middle at x = 0. */
function shell(s, name, fine) {
  const c = CARS[name], { L, W, H, sill, r, axles, nose, tail, bow, house: [b0, b1, t0, t1, top, w0, w1] } = c, big = name === 'bus' || name === 'cab', arch = r + (big ? 0.09 : 0.06);
  const uv = ([x, y, z], side) => (side === 0 ? sheetUv(`${name}-front`, (W - z) / (2 * W), y / H) : side === 1 ? sheetUv(`${name}-side`, (x + L) / (2 * L), y / H) : side === 2 ? sheetUv(`${name}-rear`, (z + W) / (2 * W), y / H) : sheetUv(`${name}-top`, (x + L) / (2 * L), Math.abs(z) / W));
  const xs = new Set();
  if (fine) { for (const a of axles) for (let i = 0; i <= 10; i++) xs.add(a + arch * (i === 0 ? -1.002 : i === 10 ? 1.002 : -Math.cos(i / 10 * Math.PI) * 0.999)); for (let x = -L; x < L; x += big ? 0.9 : 0.34) if (axles.every((a) => Math.abs(a - x) > arch + 0.06)) xs.add(x); } else for (let x = -L; x < L; x += L * 0.4) xs.add(x);
  const out = outline(-L, L, W, c.corner, bow, [...xs].sort((a, b) => b - a), fine), foot = (x) => { if (!fine) return sill; let y = sill; for (const a of axles) { const d = Math.abs(x - a); if (d < arch) y = Math.max(y, r + Math.sqrt(arch * arch - d * d)); } return y; };
  const side = (i) => { const a = out[i], b = out[i + 1], nx = a[2] + b[2], nz = a[3] + b[3]; return nx > nz ? 0 : -nx > nz ? 2 : 1; };
  const walls = fine ? [0, 0.14, 0.3, 0.48, 0.66, 0.82, 0.93, 0.985] : [0, 0.4, 0.8, 0.97], tops = fine ? [1, 0.97, 0.78, 0.45, 0] : [1, 0.6, 0];
  s.skin(out.length, walls.length + tops.length, (i, j) => {
    const [x, z, nx, nz] = out[i], edge = beltAt(c, x), lo = foot(x), high = j < walls.length, y = high ? mix(lo, edge - 0.012, walls[j]) : edge, h = clamp((y - sill) / (edge - sill), 0, 1), ends = nx * nx;
    // The flanks lean in above and below their widest line, the ends more than the sides.
    const inS = 0.035 * Math.max(0, 1 - h / 0.3) ** 2 + (big ? 0.004 : 0.05) * Math.max(0, (h - 0.6) / 0.4) ** 2, inE = 0.07 * Math.max(0, 1 - h / 0.35) ** 2 + (nx > 0 ? nose : tail) * Math.max(0, (h - 0.42) / 0.58) ** 1.7;
    const round = high ? (walls[j] > 0.98 ? 0.012 : 0) : 0.035, d = mix(inS, inE, ends) + round, px = x - nx * d, pz = Math.max(0, z - nz * d), k = high ? 1 : tops[j - walls.length];
    return [px, high ? y : edge + 0.012 + (big ? 0 : 0.035) * (1 - k * k), pz * k];
  }, (i, j) => (j < walls.length ? side(i) : 3), uv);

  const nX = fine ? 12 : 4, xh = []; for (let i = 1; i < nX; i++) xh.push(i / nX);
  const low = outline(b0, b1, w0, [0.3, 0.22], big ? 0.06 : 0.14, xh.map((t) => mix(b1 - 0.46, b0 + 0.4, t)), fine), up = outline(t0, t1, w1, [0.16, 0.16], big ? 0.05 : 0.09, xh.map((t) => mix(t1 - 0.28, t0 + 0.24, t)), fine);
  if (low.length !== up.length) throw new Error(`carShapes.js: ${name}: ${low.length} columns below, ${up.length} above`);
  const hw = fine ? [0, 0.25, 0.5, 0.75, 1] : [0, 1], ht = fine ? [1, 0.93, 0.7, 0.35, 0] : [1, 0.6, 0], rim = top - (big ? 0.09 : 0.06);
  s.skin(low.length, hw.length + ht.length, (i, j) => {
    const a = low[i], b = up[i], wall = j < hw.length, t = wall ? hw[j] : 1, belly = Math.sin(t * Math.PI) * 0.018, nx = mix(a[2], b[2], t), nz = mix(a[3], b[3], t), x = mix(a[0], b[0], t) + nx * belly, z = mix(a[1], b[1], t) + nz * belly;
    if (wall) return [x, mix(beltAt(c, clamp(a[0], -L, L)) - 0.03, rim, t), Math.max(0, z)];
    const k = ht[j - hw.length], e = k === 1 ? 0.022 : 0.05; return [x - nx * e, k === 1 ? top - 0.025 : top + (H - top) * (1 - k * k), Math.max(0, z - nz * e) * k];
  }, (i, j) => { if (j >= hw.length) return 3; const a = low[i], b = low[i + 1], nx = a[2] + b[2], nz = a[3] + b[3]; return nx > nz ? 0 : -nx > nz ? 2 : 1; }, uv);
  s.box(-L + 0.2, 0.17, -W + (big ? 0.42 : 0.27), L - 0.2, 0.62, W - (big ? 0.42 : 0.27));
  if (name !== 'cab') s.box(-L + 0.12, sill + 0.015, -W + 0.1, axles.at(-1) - arch, sill + 0.03, W - 0.1);
}

/** A ball pressed into shape: mirrors, tank ends. */
function ball(s, [x, y, z], [a, b, c], name, n = 8, square = 1) {
  const m = n >> 1, at = (i, j) => { const u = i / n * Math.PI * 2, v = j / m * Math.PI, q = [Math.sin(v) * Math.cos(u), Math.cos(v), Math.sin(v) * Math.sin(u)].map((k) => Math.sign(k) * Math.abs(k) ** square), w = q.map((k, l) => k / [a, b, c][l]), l = Math.hypot(...w) || 1; return s.v([x + q[0] * a, y + q[1] * b, z + q[2] * c], w.map((k) => k / l), sheetUv(name, 0.5, 0.5)); };
  const id = []; for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) id.push(at(i, j));
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const p = id[i * (m + 1) + j], q = id[i * (m + 1) + j + 1], r = id[(i + 1) * (m + 1) + j], t = id[(i + 1) * (m + 1) + j + 1]; s.i.push(p, r, q, r, t, q); }
}

/** A wheel at x on the side f, its outer face at z. */
function wheel(s, x, z, f, r, wide, kind, fine) {
  s.wheel = [x, r, 0];
  const n = fine ? 20 : 10, k = kind === 'C' ? 0.6 : 0.7, at = (i, rad, zz, nr, nz, uv, face) => { const a = i / n * Math.PI * 2, c = Math.cos(a), t = Math.sin(a); s.wheel[2] = face; return s.v([x + c * rad, r + t * rad, f * zz], [c * nr, t * nr, f * nz], uv ?? sheetUv(`rim${kind}`, 0.5 + c * face * 0.5, 0.5 + t * face * 0.5)); };
  const dark = sheetUv('dark', 0.5, 0.5), rows = fine ? [[r, z - wide, 1, 0], [r, z - 0.03, 0.9, 0.4], [r * 0.93, z, 0.3, 0.95], [r * k, z - 0.008, 0, 1]] : [[r, z - wide, 1, 0], [r, z, 0.7, 0.7], [r * k, z, 0, 1]];
  const strip = (A, B) => { for (let i = 0; i < n; i++) if (f > 0) s.i.push(A[i], A[i + 1], B[i], B[i], A[i + 1], B[i + 1]); else s.i.push(A[i], B[i], A[i + 1], B[i], B[i + 1], A[i + 1]); };
  let last = null; for (const [rad, zz, nr, nz] of rows) { const ring = []; for (let i = 0; i <= n; i++) ring.push(at(i, rad, zz, nr, nz, dark, 0)); if (last) strip(last, ring); last = ring; }
  // The rim: a lip, then a dish that falls back toward the hub.
  const deep = kind === 'C' ? 0.1 : 0.022, disc = fine ? [[1, z - 0.006, 0, 1], [0.92, z - 0.012, -0.7, 0.7], [0.88, z - 0.012 - deep, -0.1, 1], [0.24, z - 0.004 - deep * 0.6, 0.1, 1], [0, z - 0.002 - deep * 0.5, 0, 1]] : [[1, z + 0.001, 0, 1], [0, z + 0.001, 0, 1]];
  last = null; for (const [q, zz, nr, nz] of disc) { const ring = []; for (let i = 0; i <= n; i++) ring.push(at(i, r * k * q, zz, nr, nz, null, Math.max(q, 1e-4))); if (last) strip(last, ring); last = ring; }
  s.wheel = [0, 0, 0];
}

const RIM = { saloon: 'A', hatch: 'B', kei: 'B', tall: 'A', van: 'C', bus: 'C', cab: 'C' };
function car(name, fine) {
  const s = new Shape(), c = CARS[name], { W, L, r, axles, house: [, b1] } = c; shell(s, name, fine);
  for (const x of axles) for (const f of [1, -1]) wheel(s, x, W - 0.012, f, r, name === 'bus' ? 0.32 : 0.21, RIM[name], fine);
  if (name === 'bus') { for (const f of [1, -1]) { s.box(L - 0.02, 2.2, f * (W + 0.02) - 0.09, L + 0.12, 2.62, f * (W + 0.02) + 0.09); s.box(L - 0.3, 2.7, f * W - 0.03, L + 0.06, 2.74, f * W + 0.03); } s.box(-3.4, 3.1, -0.8, -1.4, 3.27, 0.8, 'white'); s.box(1.4, 3.1, -0.7, 3.2, 3.24, 0.7, 'white'); }
  else for (const f of [1, -1]) { const x = b1 - (name === 'van' ? 0.16 : 0.42), y = beltAt(c, x) + 0.11; ball(s, [x, y, f * (W + 0.025)], [0.06, name === 'van' ? 0.15 : 0.065, 0.095], name === 'van' ? 'dark' : 'white', fine ? 12 : 6, 0.55); s.box(x - 0.03, y - 0.1, f * (W - 0.05) - 0.06, x + 0.03, y - 0.03, f * (W - 0.05) + 0.06); }
  const logo = { van: [-2.3, 1.36, 1.6, 0.62], bus: [-1.7, 2.75, 2.6, 0.27] }[name];
  if (logo) { const [x, y, w, h] = logo, [, , , , top, w0, w1] = c.house, z = (q) => mix(w0, w1, (q - 1.15) / (top - 1.15)) + 0.026; s.quad([x, y, z(y)], [x + w, y, z(y)], [x + w, y + h, z(y + h)], [x, y + h, z(y + h)], name === 'van' ? 'logo-van' : 'logo-bus'); s.quad([x + w, y, -z(y)], [x, y, -z(y)], [x, y + h, -z(y + h)], [x + w, y + h, -z(y + h)], name === 'van' ? 'logo-van' : 'logo-bus'); }
  return s.geometry();
}

/** Tractor with a box or a tank behind it, 15.9 m, its middle at 0. */
function truck(tank, fine) {
  const s = new Shape(), at = 6.8; shell(s, 'cab', fine);
  // The cab was built around 0: move it to the front.
  for (let i = 2; i < s.p.length; i += 3) s.p[i] += at;
  for (const f of [1, -1]) {
    wheel(s, at + 0.05, 1.215, f, 0.5, 0.3, 'C', fine); wheel(s, 3.7, 1.215, f, 0.5, 0.56, 'C', fine); for (const x of tank ? [-4.7, -5.95, -7.2] : [-4.9, -6.15]) wheel(s, x, 1.215, f, 0.5, 0.56, 'C', fine);
    s.box(at + 0.86, 2.0, f * 1.36 - 0.1, at + 1.0, 2.55, f * 1.36 + 0.1); s.box(4.45, 0.55, f * 0.98 - 0.22, 5.55, 1.02, f * 0.98 + 0.22, 'white'); // mirror, fuel tank
    for (const y of [0.55, 0.85]) s.box(-3.9, y, f * 1.18 - 0.02, 2.7, y + 0.1, f * 1.18 + 0.02, 'white'); // guard rails
    if (fine) { for (const x of [-3.8, -1.6, 0.6, 2.6]) s.box(x, 0.55, f * 1.15 - 0.02, x + 0.06, 1.15, f * 1.15 + 0.02); s.box(1.9, 0.12, f * 0.8 - 0.06, 2.02, 1.1, f * 0.8 + 0.06); s.box(-7.72, 0.25, f * 0.95 - 0.27, -7.7, 1.0, f * 0.95 + 0.27); }
    const z = f * 0.95; s.quad([-7.96, 0.68, z - 0.24], [-7.96, 0.68, z + 0.24], [-7.96, 0.86, z + 0.24], [-7.96, 0.86, z - 0.24], 'lamps');
  }
  s.box(-7.7, 0.95, -0.45, 5.6, 1.16, 0.45); s.box(-7.95, 0.64, -1.2, -7.8, 0.9, 1.2); s.box(4.7, 1.16, -0.7, 5.6, 1.7, 0.7);
  if (tank) {
    const n = fine ? 28 : 12, x0 = -7.6, x1 = 4.0, y = 2.42, a = 1.2, b = 1.15;
    for (const f of [1, -1]) { // each half has its own direction of the lettering
      const cols = n / 2, half = (x) => { const k = []; for (let i = 0; i <= cols; i++) { const t = -Math.PI / 2 + i / cols * Math.PI, z = Math.cos(t) * f, h = Math.sin(t), l = Math.hypot(z / a, h / b), u = (x - x0) / (x1 - x0); k.push(s.v([x, y + h * b, z * a], [0, h / b / l, z / a / l], sheetUv('tank-side', f > 0 ? u : 1 - u, h * 0.5 + 0.5))); } return k; };
      const A = half(x0), B = half(x1); for (let i = 0; i < cols; i++) if (f > 0) s.i.push(A[i], B[i], A[i + 1], A[i + 1], B[i], B[i + 1]); else s.i.push(A[i], A[i + 1], B[i], B[i], A[i + 1], B[i + 1]);
    }
    for (const [x, f] of [[x1, 1], [x0, -1]]) ball(s, [x - f * 0.02, y, 0], [0.32, b * 0.995, a * 0.995], 'white', fine ? 20 : 10);
    s.box(-6.9, 3.55, -0.32, 3.4, 3.62, 0.32); for (let x = -5.8; x < 3; x += 2.9) s.box(x, 3.6, -0.28, x + 0.56, 3.8, 0.28, 'white'); s.box(-7.2, 1.1, -0.9, 3.6, 1.4, 0.9);
  } else {
    s.box(-7.8, 1.2, -1.25, 4.6, 3.95, 1.25, 'white', { side: 'box-side', back: 'box-rear' }); s.box(4.6, 2.5, -0.85, 5.0, 3.6, 0.85, 'white');
  }
  // Wind shield on the roof of the cab.
  const top = tank ? 3.35 : 3.8, q = (x, y, z) => [at + x, y, z], m = [0.5, 0.5, 0.5, 0.5];
  s.quad(q(0.62, 2.98, 0.92), q(0.62, 2.98, -0.92), q(-0.75, top, -1.05), q(-0.75, top, 1.05), 'white', m); s.quad(q(-1.05, 2.9, 1.08), q(0.62, 2.98, 0.92), q(-0.75, top, 1.05), q(-1.05, top, 1.08), 'white', m);
  s.quad(q(0.62, 2.98, -0.92), q(-1.05, 2.9, -1.08), q(-1.05, top, -1.08), q(-0.75, top, -1.05), 'white', m); s.quad(q(-0.75, top, 1.05), q(-0.75, top, -1.05), q(-1.05, top, -1.08), q(-1.05, top, 1.08), 'white', m);
  return s.geometry();
}

/** Shapes per kind: [near, far][]; a kind with several takes one by the vehicle's paint number. */
export const trafficShapes = () => {
  const pair = (fn, ...a) => [fn(...a, true), fn(...a, false)];
  return { saloon: [pair(car, 'saloon')], hatch: [pair(car, 'hatch'), pair(car, 'kei')], tall: [pair(car, 'tall')], van: [pair(car, 'van')], bus: [pair(car, 'bus')], truck: [pair(truck, false), pair(truck, true)] };
};

/** Lamps as seen from outside, m: height, half the distance between them, to the front and to the rear of the middle. */
export const LAMPS_AT = { saloon: [0.62, 0.68, 2.2, 2.27, 0.84], hatch: [0.6, 0.65, 1.9, 1.98, 0.85], tall: [0.8, 0.73, 2.24, 2.3, 1.25], van: [0.83, 0.74, 2.48, 2.56, 1.35], bus: [0.68, 0.8, 5.6, 5.62, 1.05], truck: [0.68, 0.8, 7.96, 7.98, 0.78] };
