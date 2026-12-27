// Shapes of what stands at roadworks, breakdowns and accidents: cones, boards, lorries, machines, people. Local axes: x to the left, y up,
// z the way of the road, the middle of the thing at 0 on the ground. Geometry of port/build.js Steel with skins of its own (works.js).
import { Steel } from '../port/build.js';
import { uvAt } from './workSheet.js';
import { CARS, beltAt } from './carSheet.js';

/** steel: worn paint; plain; lamp: burns in the dark; print: picture; blink: amber lamp; arrow: dots of the arrow board; blue, red: beacons; cloth; rubber; shine: reflecting strip;
 *  balloon; coat: paint of the vehicle it belongs to; glass; tail: red lamp; ember: burns always. */
export const SKIN = { steel: 0, plain: 1, lamp: 2, print: 3, blink: 4, arrow: 5, blue: 6, red: 7, cloth: 8, rubber: 9, shine: 10, balloon: 11, coat: 12, glass: 13, tail: 14, ember: 15 };
const K = SKIN, ORANGE = [0.85, 0.13, 0.015], WHITE = [0.6, 0.6, 0.57], DARK = [0.035, 0.037, 0.04], RUBBER = [0.018, 0.018, 0.019], STEEL = [0.32, 0.33, 0.34], YELLOW = [0.72, 0.42, 0.015], LIME = [0.5, 0.72, 0.03], NAVY = [0.02, 0.035, 0.09], GREY = [0.18, 0.185, 0.19], ONE = [1, 1, 1];
const FORTH = [0, 0, 1], TURN = Math.PI * 2;

export class Work extends Steel {
  /** Like Steel's, but the light follows the shape at closed seams and poles too: normals from the faces, one per place. */
  sheet(nu, nv, at, colorOf, flip, skin) {
    const k = this.pos.length / 3, first = this.idx.length, sum = new Map(), { pos, nrm, idx } = this; super.sheet(nu, nv, at, colorOf, flip, skin);
    const key = (i) => `${Math.round(pos[i * 3] * 2000)},${Math.round(pos[i * 3 + 1] * 2000)},${Math.round(pos[i * 3 + 2] * 2000)}`;
    for (let t = first; t < idx.length; t += 3) { const [a, b, c] = [idx[t] * 3, idx[t + 1] * 3, idx[t + 2] * 3], u = [0, 1, 2].map((o) => pos[b + o] - pos[a + o]), v = [0, 1, 2].map((o) => pos[c + o] - pos[a + o]), n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      for (const i of [idx[t], idx[t + 1], idx[t + 2]]) { const q = key(i), s = sum.get(q) ?? [0, 0, 0]; for (let o = 0; o < 3; o++) s[o] += n[o]; sum.set(q, s); } }
    for (let i = k; i < pos.length / 3; i++) { const s = sum.get(key(i)), l = s ? Math.hypot(...s) : 0; if (l > 1e-12) for (let o = 0; o < 3; o++) nrm[i * 3 + o] = s[o] / l; }
    return this;
  }
  /** Turned part along a line: lids and shoulders catch the light as what they are, soft where the outline bends little. */
  tube(points, r, color, seg = 10, skin = K.steel) {
    const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], unit = (v) => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], R = (i) => (Array.isArray(r) ? r[i] : r), last = points.length - 1;
    let way = unit(sub(points[1], points[0])), side = unit(cross(Math.abs(way[1]) > 0.95 ? [0, 0, 1] : [0, 1, 0], way)); const D = [], slope = [];
    for (let i = 0; i < last; i++) { const d = sub(points[i + 1], points[i]), l = Math.hypot(...d); if (l > 1e-6) way = unit(d); D.push(way); const dr = R(i + 1) - R(i), h = Math.hypot(l, dr) || 1; slope.push([l / h, -dr / h]); }
    // One axis through the whole part, also where its outline turns back on itself (the dish of a wheel).
    for (let i = 1; i < last; i++) if (dot(D[i], D[i - 1]) < 0) { D[i] = D[i].map((v) => -v); slope[i][0] *= -1; }
    const frame = points.map((p, i) => { const a = D[Math.max(0, i - 1)], b = D[Math.min(last - 1, i)], d = unit([a[0] + b[0], a[1] + b[1], a[2] + b[2]]); const q = dot(side, d); side = unit([side[0] - d[0] * q, side[1] - d[1] * q, side[2] - d[2] * q]); return [d, side, cross(d, side)]; });
    for (let i = 0; i < last; i++) {
      const k = this.pos.length / 3;
      for (const e of [0, 1]) {
        const [d, s, u] = frame[i + e], o = slope[i + (e ? 1 : -1)], me = slope[i], n = o && o[0] * me[0] + o[1] * me[1] > 0.72 ? unit([o[0] + me[0], o[1] + me[1], 0]) : me, p = points[i + e], rr = R(i + e);
        for (let j = 0; j <= seg; j++) { const t = j / seg * TURN, c = Math.cos(t), v = Math.sin(t), w = [s[0] * c + u[0] * v, s[1] * c + u[1] * v, s[2] * c + u[2] * v]; this.pos.push(p[0] + w[0] * rr, p[1] + w[1] * rr, p[2] + w[2] * rr); this.nrm.push(w[0] * n[0] + d[0] * n[1], w[1] * n[0] + d[1] * n[1], w[2] * n[0] + d[2] * n[1]); this.uv.push(j / seg * 6.28 * rr, i + e); this.col.push(...color); this.skin.push(skin); }
      }
      for (let j = 0; j < seg; j++) { const a = k + j, b = k + seg + 1 + j; this.idx.push(a, a + 1, b, a + 1, b + 1, b); }
    }
    return this;
  }
  /** Plate seen from both sides. */
  leaf(a, b, c, d, color, back = color, skin = K.steel) { this.quad(a, b, c, d, color, skin); return this.quad(d, c, b, a, back, skin); }
  /** Picture that is read by someone who looks along the road (its face toward -z), or along x. */
  print(name, x, y, z, w, h, right = [-1, 0, 0], skin = K.print, tint = ONE) { const p = (i, j) => [x + right[0] * i * w / 2, y + j * h / 2, z + right[2] * i * w / 2]; return this.quad(p(-1, -1), p(1, -1), p(1, 1), p(-1, 1), tint, skin, uvAt(name)); }
  /** Rings of ellipses one over the other: [x, y, z, half width, half depth]. */
  loft(rows, color, skin = K.cloth, n = 14, square = 1) {
    const pw = (v) => Math.sign(v) * Math.abs(v) ** square, m = rows.length - 1;
    this.sheet(n, m, (i, j) => { const [x, y, z, a, b] = rows[j], t = i / n * TURN; return [x + pw(Math.cos(t)) * a, y, z + pw(Math.sin(t)) * b]; }, () => color, true, skin);
    return this;
  }
  ball(x, y, z, a, b, c, color, skin = K.cloth, n = 12) { const m = n >> 1; return this.sheet(n, m, (i, j) => { const u = i / n * TURN, v = Math.PI * (1 - j / m); return [x + Math.cos(u) * Math.sin(v) * a, y + Math.cos(v) * b, z + Math.sin(u) * Math.sin(v) * c]; }, () => color, true, skin); }
  /** Flat convex face, corners against the clock seen from outside. */
  face(points, color, skin = K.steel) { for (let i = 1; i < points.length - 1; i += 2) { const d = points[Math.min(i + 2, points.length - 1)]; this.quad(points[0], points[i], points[i + 1], i + 2 < points.length ? d : points[0], color, skin); if (i + 2 >= points.length) break; } return this; }
  /** A body from its outline seen from the side [z, y][], convex, either way round; w wide, its long edges cut by c. */
  block3(outline, w, color, skin = K.steel, c = 0.04, x = 0) {
    if (outline.reduce((s, [z, y], i) => { const q = outline[(i + 1) % outline.length]; return s + z * q[1] - q[0] * y; }, 0) > 0) outline = [...outline].reverse();
    const n = outline.length, my = outline.reduce((s, p) => s + p[1], 0) / n, mz = outline.reduce((s, p) => s + p[0], 0) / n, a = w / 2, inner = outline.map(([z, y]) => { const dz = z - mz, dy = y - my, l = Math.hypot(dz, dy) || 1; return [z - dz / l * c, y - dy / l * c]; });
    for (let i = 0; i < n; i++) { const j = (i + 1) % n, [z0, y0] = outline[i], [z1, y1] = outline[j], [iz0, iy0] = inner[i], [iz1, iy1] = inner[j];
      this.quad([x + a - c, y0, z0], [x - a + c, y0, z0], [x - a + c, y1, z1], [x + a - c, y1, z1], color, skin);
      this.quad([x + a, iy0, iz0], [x + a - c, y0, z0], [x + a - c, y1, z1], [x + a, iy1, iz1], color, skin); this.quad([x - a + c, y0, z0], [x - a, iy0, iz0], [x - a, iy1, iz1], [x - a + c, y1, z1], color, skin); }
    this.fan(inner.map(([z, y]) => [x + a, y, z]), color, skin); this.fan(inner.map(([z, y]) => [x - a, y, z]).reverse(), color, skin); return this;
  }
  fan(p, color, skin) { for (let i = 1; i < p.length - 1; i++) this.quad(p[0], p[i], p[i + 1], p[i + 1], color, skin, [0, 0, 0, 0, 0, 0, 0, 0]); return this; }
  /** Wheel with its axle along x. */
  wheel(x, y, z, r, wide, n = 20) {
    const f = Math.sign(x) || 1, o = x + f * wide / 2; this.tube([[x - f * wide / 2, y, z], [o - f * 0.03, y, z], [o, y, z]], [r, r, r * 0.93], RUBBER, n, K.rubber); this.tube([[o, y, z], [o + f * 0.001, y, z]], [r * 0.93, r * 0.62], RUBBER, n, K.rubber);
    this.tube([[o, y, z], [o - f * 0.06, y, z], [o - f * 0.05, y, z]], [r * 0.62, r * 0.52, r * 0.2], WHITE, n, K.steel); this.tube([[o - f * 0.05, y, z], [o + f * 0.02, y, z], [o + f * 0.021, y, z]], [r * 0.2, r * 0.17, 0.001], GREY, 10, K.steel);
    this.tube([[x - f * wide / 2, y, z], [x - f * wide / 2 + f * 0.001, y, z]], [0.01, r], RUBBER, n, K.rubber); return this;
  }
  lamp(x, y, z, r, color, skin) { this.tube([[x, y, z], [x, y + 0.05, z]], r * 0.8, DARK, 12, K.plain); return this.loft([[x, y + 0.05, z, r, r], [x, y + 0.05 + r * 1.1, z, r * 0.95, r * 0.95], [x, y + 0.05 + r * 1.7, z, r * 0.6, r * 0.6], [x, y + 0.05 + r * 1.85, z, 0.002, 0.002]], color, skin, 12); }
  /** Bar with flashing halves on a roof. */
  bar(y, z, w, left, right) { this.box(-w / 2, y, z - 0.13, w / 2, y + 0.05, z + 0.13, DARK, K.plain); for (const [f, s] of [[-1, right], [1, left]]) this.block3([[z - 0.13, y + 0.05], [z - 0.1, y + 0.17], [z + 0.1, y + 0.17], [z + 0.13, y + 0.05]].map(([a, b]) => [a, b]).reverse(), w / 2 - 0.12, s === K.blue ? [0.02, 0.08, 0.8] : s === K.red ? [0.8, 0.02, 0.02] : [0.9, 0.4, 0.02], s, 0.015, f * (w / 4 + 0.05)); return this.box(-0.1, y + 0.05, z - 0.1, 0.1, y + 0.13, z + 0.1, WHITE, K.steel); }
}
const make = (fn) => { const s = new Work(); fn(s); return s.geometry(); };

// ---- small things
function cone(s, n = 18) {
  s.loft([[0, 0, 0, 0.2, 0.2], [0, 0.035, 0, 0.2, 0.2], [0, 0.045, 0, 0.185, 0.185], [0, 0.047, 0, 0.135, 0.135]], RUBBER, K.rubber, n > 10 ? 20 : 8, n > 10 ? 0.35 : 0.6);
  const r = (y) => 0.135 - 0.105 * (y / 0.72), ring = (a, b, c, k, up = 0) => s.loft([[0, a, 0, r(a) + up, r(a) + up], [0, b, 0, r(b) + up, r(b) + up]], c, k, n);
  ring(0.045, 0.25, ORANGE, K.plain); ring(0.25, 0.38, [0.75, 0.75, 0.72], K.shine, 0.002); ring(0.38, 0.47, ORANGE, K.plain); ring(0.47, 0.58, [0.75, 0.75, 0.72], K.shine, 0.002); ring(0.58, 0.7, ORANGE, K.plain); s.loft([[0, 0.7, 0, 0.033, 0.033], [0, 0.72, 0, 0.028, 0.028], [0, 0.715, 0, 0.016, 0.016], [0, 0.66, 0, 0.012, 0.012]], ORANGE, K.plain, n);
}
function post(s) {
  s.loft([[0, 0, 0, 0.19, 0.19], [0, 0.05, 0, 0.18, 0.18], [0, 0.075, 0, 0.06, 0.06]], RUBBER, K.rubber, 18); for (let i = 0; i < 6; i++) s.tube([[0, 0.07 + i * 0.13, 0], [0, 0.2 + i * 0.13, 0]], 0.042 + (i % 2) * 0.001, i % 2 ? [0.75, 0.75, 0.72] : ORANGE, 14, i % 2 ? K.shine : K.plain);
  s.tube([[0, 0.85, 0], [0, 0.9, 0]], 0.05, DARK, 14, K.plain); s.loft([[0, 0.9, 0, 0.062, 0.062], [0, 0.97, 0, 0.066, 0.066], [0, 1.02, 0, 0.045, 0.045], [0, 1.035, 0, 0.002, 0.002]], [0.9, 0.36, 0.02], K.blink, 14);
}
/** Barrier of two animals that hold a tube, as they stand beside many a road there. */
function animals(s, frog) {
  for (const f of [-1, 1]) { const x = f * 0.52, skin = frog ? [0.1, 0.42, 0.06] : [0.78, 0.42, 0.5];
    s.loft([[x, 0, 0, 0.17, 0.12], [x, 0.03, 0, 0.18, 0.13], [x, 0.3, 0, 0.13, 0.1], [x, 0.44, 0, 0.1, 0.085], [x, 0.47, 0, 0.12, 0.09]], skin, K.plain, 22); s.ball(x, 0.6, 0, 0.16, 0.145, 0.12, skin, K.plain, 22); s.loft([[x, 0.12, -0.035, 0.09, 0.09], [x, 0.3, -0.03, 0.075, 0.08], [x, 0.38, -0.02, 0.03, 0.06]], WHITE, K.plain, 12);
    if (frog) for (const e of [-1, 1]) { s.ball(x + e * 0.075, 0.73, -0.02, 0.055, 0.055, 0.055, skin, K.plain); s.ball(x + e * 0.078, 0.74, -0.06, 0.026, 0.03, 0.02, DARK, K.plain, 8); }
    else for (const e of [-1, 1]) { s.loft([[x + e * 0.06, 0.68, 0, 0.04, 0.03], [x + e * 0.075, 0.82, 0, 0.05, 0.03], [x + e * 0.085, 0.95, 0, 0.035, 0.022], [x + e * 0.088, 1, 0, 0.003, 0.003]], skin, K.plain, 10); s.ball(x + e * 0.06, 0.63, -0.108, 0.018, 0.024, 0.014, DARK, K.plain, 8); }
    s.ball(x, 0.585, -0.115, 0.022, 0.014, 0.012, frog ? [0.4, 0.04, 0.03] : [0.4, 0.05, 0.08], K.plain, 8); for (const e of [-1, 1]) s.ball(x + e * 0.14, 0.36, -0.07, 0.045, 0.035, 0.05, skin, K.plain, 8); }
  for (const y of [0.36, 0.18]) for (let i = 0; i < 8; i++) s.tube([[-0.86 + i * 0.215, y, -0.1], [-0.86 + (i + 1) * 0.215, y, -0.1]], 0.024, i % 2 ? YELLOW : DARK, 10, i % 2 ? K.shine : K.plain);
}
function sign(s, name) {
  for (const x of [-0.42, 0.42]) { s.beam([x, 0, 0.42], [x, 1.02, 0.02], 0.035, 0.035, STEEL, K.steel); s.beam([x, 0.02, -0.34], [x, 0.5, 0.02], 0.03, 0.03, STEEL, K.steel); s.box(x - 0.035, 0.18, -0.04, x + 0.035, 1.72, 0.0, STEEL, K.steel); s.box(x - 0.16, 0, 0.1, x + 0.16, 0.13, 0.44, [0.32, 0.29, 0.22], K.cloth); s.ball(x, 0.13, 0.27, 0.17, 0.05, 0.16, [0.32, 0.29, 0.22], K.cloth); }
  s.box(-0.56, 0.32, -0.062, 0.56, 1.98, -0.04, GREY, K.steel); s.print(name, 0, 1.15, -0.066, 1.1, 1.64); for (const x of [-0.46, 0.46]) s.lamp(x, 1.98, -0.05, 0.05, [0.9, 0.36, 0.02], K.blink);
}
function triangle(s) {
  const r = 0.27, p = (k, q, z = -0.02) => { const a = Math.PI / 2 + k * TURN / 3; return [Math.cos(a) * q, 0.18 + Math.sin(a) * q, z]; };
  for (let k = 0; k < 3; k++) { s.quad(p(k + 1, r), p(k, r), p(k, r * 0.62), p(k + 1, r * 0.62), [0.8, 0.02, 0.015], K.shine); s.quad(p(k, r, 0), p(k + 1, r, 0), p(k + 1, r * 0.62, 0), p(k, r * 0.62, 0), DARK, K.plain); }
  s.beam([-0.2, 0.02, -0.12], [0.2, 0.02, 0.14], 0.025, 0.015, STEEL); s.beam([0.2, 0.02, -0.12], [-0.2, 0.02, 0.14], 0.025, 0.015, STEEL);
}
function flare(s) { s.tube([[0, 0, 0], [0, 0.03, 0]], [0.075, 0.07], RUBBER, 14, K.rubber); s.tube([[-0.0, 0.05, -0.13], [0, 0.05, 0.07]], 0.017, [0.6, 0.03, 0.02], 10, K.plain); s.ball(0, 0.055, 0.085, 0.022, 0.022, 0.032, [1, 0.12, 0.05], K.ember, 10); }
function part(s, i) {
  if (i === 0) { const at = (t, y, o) => [(t - 0.5) * 1.5, y, 0.24 * Math.sin(t * Math.PI) + o]; s.sheet(10, 3, (a, b) => at(a / 10, 0.02 + b * 0.085, -b * 0.03), () => GREY, false, K.plain); s.sheet(10, 3, (a, b) => at(a / 10, 0.02 + b * 0.085, -b * 0.03 - 0.02), () => DARK, true, K.plain); }
  else if (i === 1) { s.quad([-0.3, 0.05, -0.2], [-0.24, 0.02, 0.26], [0.2, 0.09, 0.3], [0.3, 0.03, -0.16], GREY, K.plain); s.quad([0.3, 0.028, -0.16], [0.2, 0.088, 0.3], [-0.24, 0.018, 0.26], [-0.3, 0.048, -0.2], DARK, K.plain); }
  else { s.ball(0, 0.06, 0, 0.11, 0.05, 0.08, [0.2, 0.2, 0.21], K.glass, 10); for (const [x, z] of [[0.3, 0.1], [-0.26, 0.24], [0.12, -0.3]]) s.quad([x, 0.015, z], [x + 0.02, 0.015, z + 0.13], [x + 0.14, 0.03, z + 0.09], [x + 0.1, 0.018, z], [0.4, 0.01, 0.01], K.plain); }
}
function tyre(s) { const p = []; for (let i = 0; i <= 22; i++) p.push([Math.cos(i / 22 * TURN) * 0.235, 0.1, Math.sin(i / 22 * TURN) * 0.235]); s.tube(p, 0.093, RUBBER, 10, K.rubber); s.tube([[0, 0.06, 0], [0, 0.14, 0], [0, 0.13, 0]], [0.17, 0.16, 0.03], GREY, 16, K.steel); }

// ---- lorries
/** Cab of a lorry with its front at z1: w wide, from the frame up to top. */
function cab(s, z1, w, top, coat = ONE, skin = K.coat) {
  const z0 = z1 - 1.62, a = w / 2; s.block3([[z0, 0.62], [z1 - 0.02, 0.62], [z1, 1.0], [z1 - 0.03, 1.42], [z1 - 0.34, top - 0.16], [z1 - 0.56, top], [z0 + 0.08, top], [z0, top - 0.1]], w, coat, skin, 0.07);
  const y0 = 1.45, y1 = top - 0.2, slope = (y) => z1 - 0.03 - 0.31 * (y - 1.42) / (top - 1.58) + 0.012; s.quad([-a + 0.14, y0, slope(y0)], [a - 0.14, y0, slope(y0)], [a - 0.19, y1, slope(y1)], [-a + 0.19, y1, slope(y1)], ONE, K.glass, uvAt('windows'));
  for (const f of [-1, 1]) {
    const x = f * (a + 0.006), q = [[x, 1.42, z0 + 0.42], [x, 1.42, z1 - 0.2], [x, top - 0.24, z1 - 0.46], [x, top - 0.24, z0 + 0.42]]; s.quad(...(f < 0 ? q : [q[1], q[0], q[3], q[2]]), ONE, K.glass, uvAt('windows'));
    for (const z of [z0 + 0.36, z1 - 0.14]) s.box(x - 0.004, 0.72, z - 0.008, x + 0.004, 1.4, z + 0.008, DARK, K.plain); s.box(x - 0.012, 1.18, z0 + 0.42, x + 0.012, 1.22, z0 + 0.6, DARK, K.plain); // door, handle
    s.beam([f * (a - 0.02), top - 0.3, z1 - 0.32], [f * (a + 0.2), top - 0.38, z1 - 0.02], 0.025, 0.025, DARK, K.plain); s.box(f * (a + 0.2) - 0.09, top - 0.86, z1 - 0.06, f * (a + 0.2) + 0.09, top - 0.42, z1 + 0.0, DARK, K.plain);
    s.box(f * (a - 0.2) - 0.16, 0.74, z1 - 0.03, f * (a - 0.2) + 0.16, 0.94, z1 + 0.022, [0.95, 0.93, 0.85], K.lamp); s.box(f * (a - 0.06) - 0.05, 0.98, z1 - 0.06, f * (a - 0.06) + 0.05, 1.1, z1 + 0.012, [0.9, 0.36, 0.02], K.blink); s.box(f * (a - 0.1) - 0.09, 0.36, z0 + 0.5, f * (a - 0.1) + 0.09, 0.42, z0 + 0.95, DARK, K.plain);
  }
  s.box(-a + 0.02, 0.4, z1 - 0.12, a - 0.02, 0.68, z1 + 0.05, GREY, K.steel); s.quad([-0.42, 0.76, z1 + 0.012], [0.42, 0.76, z1 + 0.012], [0.42, 1.12, z1 + 0.012], [-0.42, 1.12, z1 + 0.012], ONE, K.print, uvAt('grille')); s.quad([-0.2, 0.44, z1 + 0.055], [0.2, 0.44, z1 + 0.055], [0.2, 0.62, z1 + 0.055], [-0.2, 0.62, z1 + 0.055], ONE, K.print, uvAt('plate'));
}
/** Frame, wheels and rear lamps of a lorry between z0 and z1. */
function chassis(s, z0, z1, w, axles) {
  for (const f of [-1, 1]) { s.box(f * 0.42 - 0.05, 0.62, z0, f * 0.42 + 0.05, 0.84, z1 - 0.3, DARK, K.steel); for (const [z, r, wide] of axles) { s.wheel(f * (w / 2 - wide / 2 - 0.03), r, z, r, wide); s.box(f * (w / 2 - wide / 2 - 0.03) - wide / 2 - 0.02, r * 2 + 0.05, z - r - 0.08, f * (w / 2 - wide / 2 - 0.03) + wide / 2 + 0.02, r * 2 + 0.08, z + r + 0.08, DARK, K.plain); }
    s.box(f * (w / 2 - 0.26) - 0.2, 0.6, z0 - 0.02, f * (w / 2 - 0.26) + 0.2, 0.74, z0 + 0.04, [0.7, 0.02, 0.01], K.tail); s.box(f * (w / 2 - 0.55) - 0.07, 0.6, z0 - 0.022, f * (w / 2 - 0.55) + 0.07, 0.74, z0 + 0.04, [0.9, 0.36, 0.02], K.blink); }
  s.box(-0.45, 0.45, (z0 + z1) / 2 - 0.5, 0.45, 0.62, (z0 + z1) / 2 + 0.6, DARK, K.steel); s.block3([[z1 - 2.7, 0.45], [z1 - 1.9, 0.45], [z1 - 1.9, 0.92], [z1 - 2.7, 0.92]], 0.5, STEEL, K.steel, 0.05, w / 2 - 0.3); s.box(-w / 2 + 0.05, 0.42, z0 - 0.03, w / 2 - 0.05, 0.5, z0 + 0.05, GREY, K.steel);
}
/** Flat bed with drop sides. */
function bed(s, z0, z1, w, high, color, name) {
  s.box(-w / 2, 0.98, z0, w / 2, 1.1, z1, GREY, K.steel); for (const f of [-1, 1]) { const x = f * w / 2; s.box(x - 0.035, 1.1, z0, x + 0.035, 1.1 + high, z1, color, K.steel); const n = Math.round((z1 - z0) / 0.9); for (let i = 0; i <= n; i++) s.box(x + f * 0.035 - 0.012, 0.98, z0 + (z1 - z0) * i / n - 0.03, x + f * 0.035 + 0.012, 1.1 + high, z0 + (z1 - z0) * i / n + 0.03, GREY, K.steel); if (name) s.print(name, x + f * 0.055, 1.1 + high * 0.52, (z0 + z1) / 2, 2.1, 0.42, [0, 0, f > 0 ? -1 : 1]); }
  s.box(-w / 2, 1.1, z0 - 0.03, w / 2, 1.1 + high, z0 + 0.03, color, K.steel); s.box(-w / 2, 1.1, z1 - 0.04, w / 2, 1.1 + Math.max(high, 0.95), z1 + 0.02, GREY, K.steel);
}
function guard(s, dir) {
  chassis(s, -2.35, 4.05, 2.3, [[2.95, 0.46, 0.3], [-1.1, 0.46, 0.52]]); cab(s, 4.05, 2.25, 2.5, YELLOW, K.steel); bed(s, -2.35, 2.25, 2.35, 0.38, YELLOW, 'roads');
  // Cushion of honeycomb behind, folded down.
  for (let i = 0; i < 4; i++) s.block3([[-4.05 + i * 0.42, 0.34], [-3.66 + i * 0.42, 0.34], [-3.66 + i * 0.42, 1.02], [-4.05 + i * 0.42, 1.02]], 2.34, i % 2 ? DARK : YELLOW, K.steel, 0.025); s.print('stripes', 0, 0.68, -4.054, 2.28, 0.62); for (const f of [-1, 1]) { s.beam([f * 0.8, 0.7, -2.5], [f * 0.8, 1.15, -1.9], 0.1, 0.1, STEEL, K.steel); s.box(f * 1.0 - 0.09, 0.82, -4.07, f * 1.0 + 0.09, 0.96, -4.05, [0.7, 0.02, 0.01], K.tail); }
  // The board of lamps with its arrow, a picture that tells what happens below it.
  for (const f of [-1, 1]) s.box(f * 0.7 - 0.05, 1.1, -1.75, f * 0.7 + 0.05, 3.1, -1.65, STEEL, K.steel); s.box(-1.12, 1.92, -1.86, 1.12, 3.14, -1.76, DARK, K.plain); s.quad([1.06, 1.98, -1.866], [-1.06, 1.98, -1.866], [-1.06, 3.08, -1.866], [1.06, 3.08, -1.866], [dir > 0 ? 1 : 0, 1, 1], K.arrow, [0, 0, 19, 0, 19, 10, 0, 10]);
  s.print('keep', 0, 1.7, -1.8, 1.2, 0.36); for (const f of [-1, 1]) s.lamp(f * 0.95, 3.14, -1.8, 0.09, [0.9, 0.36, 0.02], K.blink); s.bar(2.5, 3.3, 1.5, K.blink, K.blink);
  s.box(-0.9, 1.1, 0.7, 0.9, 1.5, 1.9, [0.1, 0.2, 0.32], K.steel); for (let i = 0; i < 3; i++) s.place(-0.6 + i * 0.55, 1.1, -0.4, 0, (t) => { for (let k = 0; k < 4; k++) t.loft([[0, k * 0.09, 0, 0.19, 0.19], [0, k * 0.09 + 0.04, 0, 0.17, 0.17], [0, k * 0.09 + 0.09, 0, 0.13, 0.13]], ORANGE, K.plain, 12); cone(t); });
}
function tipper(s) {
  chassis(s, -3.75, 3.75, 2.4, [[2.65, 0.5, 0.32], [-1.35, 0.5, 0.56], [-2.5, 0.5, 0.56]]); cab(s, 3.75, 2.35, 2.72); const T = ONE;
  // Tub: leaning walls with ribs, full of asphalt or stones.
  s.block3([[-3.7, 1.05], [1.85, 1.05], [2.05, 1.5], [2.0, 2.15], [-3.8, 2.05]], 2.42, T, K.coat, 0.04); for (const f of [-1, 1]) for (let z = -3.4; z < 1.9; z += 0.75) s.box(f * 1.21 - 0.05, 1.06, z - 0.05, f * 1.21 + 0.05, 2.06, z + 0.05, T, K.coat); for (const f of [-1, 1]) s.print('roads', f * 1.275, 1.62, -0.75, 2.5, 0.5, [0, 0, f > 0 ? -1 : 1]);
  s.sheet(10, 14, (i, j) => { const u = i / 10 * 2 - 1, v = j / 14; return [u * 1.15, 2.02 + 0.3 * (1 - u * u) * Math.sin(v * Math.PI) + 0.05 * Math.sin(i * 7.3 + j * 5.1), -3.68 + v * 5.6]; }, () => [0.03, 0.03, 0.031], true, K.cloth); s.box(-1.2, 2.15, 1.98, 1.2, 2.24, 2.75, T, K.coat); s.bar(2.72, 3.0, 1.1, K.blink, K.blink); s.print('stripes', 0, 0.86, -3.8, 1.6, 0.2);
}
function tow(s) {
  chassis(s, -4.1, 4.15, 2.35, [[3.05, 0.46, 0.3], [-1.6, 0.46, 0.52]]); cab(s, 4.15, 2.28, 2.5); s.box(-1.18, 0.98, -4.15, 1.18, 1.1, 2.4, GREY, K.steel); for (const f of [-1, 1]) { s.box(f * 1.18 - 0.05, 1.06, -4.1, f * 1.18 + 0.05, 1.2, 2.4, ONE, K.coat); s.print('tow', f * 1.19, 0.8, 0.5, 1.9, 0.36, [0, 0, f > 0 ? -1 : 1]); s.beam([f * 0.95, 1.1, -4.1], [f * 0.95, 0.1, -5.0 + 0.8], 0.4, 0.05, STEEL, K.steel); }
  s.box(-1.15, 1.1, 2.2, 1.15, 2.2, 2.3, GREY, K.steel); s.tube([[-0.35, 1.32, 1.9], [0.35, 1.32, 1.9]], 0.16, STEEL, 14, K.steel); s.beam([0, 1.3, 1.8], [0, 1.12, -3.9], 0.02, 0.02, DARK, K.plain); for (const f of [-1, 1]) { s.lamp(f * 0.95, 2.2, 2.25, 0.08, [0.9, 0.36, 0.02], K.blink); s.box(f * 0.7 - 0.12, 1.95, 2.17, f * 0.7 + 0.12, 2.12, 2.2, [0.95, 0.93, 0.85], K.lamp); } s.bar(2.5, 3.4, 1.4, K.blink, K.blink);
}
function lift(s) {
  chassis(s, -3.65, 3.65, 2.35, [[2.55, 0.46, 0.3], [-1.9, 0.46, 0.52]]); cab(s, 3.65, 2.28, 2.5); s.box(-1.17, 0.96, -3.65, 1.17, 1.12, 1.95, GREY, K.steel); for (const f of [-1, 1]) { s.box(f * 0.95 - 0.2, 1.12, -3.3, f * 0.95 + 0.2, 1.62, -1.0, ONE, K.coat); for (const z of [-3.2, 1.5]) { s.box(f * 1.12 - 0.09, 0.12, z - 0.09, f * 1.12 + 0.09, 0.96, z + 0.09, YELLOW, K.steel); s.box(f * 1.12 - 0.2, 0, z - 0.2, f * 1.12 + 0.2, 0.12, z + 0.2, DARK, K.rubber); } s.print('roads', f * 1.155, 1.36, -2.15, 1.9, 0.38, [0, 0, f > 0 ? -1 : 1]); }
  // Turntable, three arms, a basket high up with somebody in it.
  s.tube([[0, 1.12, 0.6], [0, 1.45, 0.6], [0, 1.46, 0.6]], [0.52, 0.48, 0.02], YELLOW, 20, K.steel); s.box(-0.32, 1.45, 0.2, 0.32, 2.1, 1.0, YELLOW, K.steel); s.beam([0, 1.95, 0.6], [0, 4.7, -2.6], 0.34, 0.42, YELLOW, K.steel); s.beam([0, 2.4, 0.12], [0, 3.6, -1.1], 0.11, 0.11, [0.5, 0.5, 0.5], K.steel); s.beam([0, 4.6, -2.6], [0, 6.35, 0.5], 0.26, 0.32, YELLOW, K.steel); s.tube([[-0.24, 4.68, -2.6], [0.24, 4.68, -2.6]], 0.17, DARK, 14, K.steel);
  const y = 6.1, z = 1.15; s.box(-0.7, y, z - 0.45, 0.7, y + 0.06, z + 0.45, GREY, K.steel); for (const h of [0.12, 0.6, 1.08]) for (const [a, b] of [[[-0.7, -0.45], [0.7, -0.45]], [[-0.7, 0.45], [0.7, 0.45]], [[-0.7, -0.45], [-0.7, 0.45]], [[0.7, -0.45], [0.7, 0.45]]]) s.beam([a[0], y + h, z + a[1]], [b[0], y + h, z + b[1]], 0.04, 0.04, YELLOW, K.steel); for (const a of [-0.7, 0, 0.7]) for (const b of [-0.45, 0.45]) s.beam([a, y, z + b], [a, y + 1.08, z + b], 0.035, 0.035, YELLOW, K.steel);
  s.place(0.1, y + 0.06, z, 1.4, (t) => figure(t, 'point', 'work')); s.box(-0.55, y + 0.5, z - 0.62, -0.25, y + 0.75, z - 0.47, [0.95, 0.93, 0.85], K.lamp); s.bar(2.5, 2.9, 1.3, K.blink, K.blink);
}
function painter(s) {
  chassis(s, -3.1, 3.1, 2.1, [[2.05, 0.4, 0.26], [-1.7, 0.4, 0.42]]); cab(s, 3.1, 2.05, 2.3); bed(s, -3.15, 1.4, 2.1, 0.32, WHITE, 'roads'); for (const [x, z] of [[-0.45, 0.7], [0.45, 0.7], [-0.45, -0.3]]) { s.tube([[x, 1.1, z], [x, 2.0, z], [x, 2.12, z], [x, 2.14, z]], [0.36, 0.36, 0.22, 0.01], WHITE, 18, K.steel); s.tube([[x, 2.12, z], [x, 2.3, z]], 0.05, STEEL, 8, K.steel); }
  s.block3([[-2.9, 1.1], [-1.6, 1.1], [-1.6, 1.85], [-2.9, 1.8]], 1.3, [0.1, 0.22, 0.36], K.steel, 0.05); s.tube([[0.5, 1.6, -1.9], [1.0, 1.7, -2.4], [1.12, 0.9, -2.7], [1.12, 0.2, -2.8]], 0.035, DARK, 8, K.rubber); s.box(0.98, 0.1, -3.0, 1.2, 0.4, -2.6, STEEL, K.steel); for (const f of [-1, 1]) s.lamp(f * 0.8, 1.42, -3.1, 0.09, [0.9, 0.36, 0.02], K.blink); s.bar(2.3, 2.4, 1.2, K.blink, K.blink); s.print('stripes', 0, 1.27, -3.2, 1.9, 0.26);
}
function washer(s) {
  chassis(s, -3.95, 3.95, 2.35, [[2.85, 0.48, 0.3], [-1.3, 0.48, 0.54], [-2.45, 0.48, 0.54]]); cab(s, 3.95, 2.28, 2.6); s.tube([[0, 1.95, -3.7], [0, 1.95, -3.55], [0, 1.95, 1.7], [0, 1.95, 1.85]], [0.6, 0.98, 0.98, 0.6], WHITE, 26, K.steel); for (const [z, f] of [[-3.7, -1], [1.85, 1]]) s.tube([[0, 1.95, z], [0, 1.95, z + f * 0.02]], f < 0 ? [0.6, 0.002] : [0.6, 0.002], WHITE, 26, K.steel);
  for (const f of [-1, 1]) { s.print('wash', f * 0.995, 1.95, -0.7, 2.3, 0.6, [0, 0, f > 0 ? -1 : 1]); s.box(f * 0.7 - 0.12, 0.85, -3.6, f * 0.7 + 0.12, 1.25, 1.7, GREY, K.steel); }
  // A tall brush on an arm toward the wall, one low in front.
  for (const f of [-1, 1]) { s.beam([f * 0.8, 1.6, 2.02], [f * 1.15, 1.8, 2.05], 0.12, 0.12, YELLOW, K.steel); s.tube([[f * 1.19, 0.5, 2.05], [f * 1.19, 0.56, 2.05], [f * 1.19, 3.0, 2.05], [f * 1.19, 3.06, 2.05]], [0.05, 0.2, 0.2, 0.05], [0.04, 0.16, 0.42], 18, K.cloth); s.tube([[f * 1.19, 3.05, 2.05], [f * 1.19, 3.3, 2.05]], 0.06, STEEL, 8, K.steel); } s.bar(2.6, 3.2, 1.3, K.blink, K.blink); s.print('stripes', 0, 0.9, -4.0, 1.7, 0.24);
}
// ---- machines
function roller(s) {
  for (const z of [-1.45, 1.45]) { s.tube([[-0.86, 0.6, z], [-0.85, 0.6, z], [0.85, 0.6, z], [0.86, 0.6, z]], [0.55, 0.6, 0.6, 0.55], [0.3, 0.3, 0.3], 30, K.steel); for (const f of [-1, 1]) { s.tube([[f * 0.86, 0.6, z], [f * 0.861, 0.6, z]], [0.55, 0.05], DARK, 30, K.steel); s.beam([f * 0.94, 0.6, z], [f * 0.94, 1.16, z * 0.62], 0.09, 0.2, YELLOW, K.steel); } }
  s.block3([[-2.0, 1.18], [2.0, 1.18], [2.08, 1.36], [1.9, 1.62], [0.62, 1.66], [0.5, 1.3], [-0.6, 1.3], [-0.75, 1.72], [-1.85, 1.66], [-2.08, 1.36]].slice(0, 5).concat([[-1.85, 1.66], [-2.08, 1.36]]), 1.6, YELLOW, K.steel, 0.07); s.box(-0.72, 0.72, -0.7, 0.72, 1.2, 0.7, DARK, K.steel);
  s.box(-0.28, 1.64, -0.55, 0.28, 1.8, -0.05, DARK, K.cloth); s.box(-0.28, 1.8, -0.62, 0.28, 2.2, -0.52, DARK, K.cloth); s.box(-0.35, 1.64, 0.42, 0.35, 2.05, 0.62, DARK, K.plain); s.quad([0.3, 2.06, 0.4], [-0.3, 2.06, 0.4], [-0.3, 2.12, 0.62], [0.3, 2.12, 0.62], ONE, K.print, uvAt('dials')); s.tube([[0, 2.05, 0.38], [0, 2.17, 0.26]], 0.02, DARK, 6, K.plain); ring(s, 0, 2.18, 0.25, 0.17);
  for (const x of [-0.72, 0.72]) for (const z of [-0.85, 0.85]) s.tube([[x, 1.6, z], [x, 2.75, z * 0.9]], 0.03, DARK, 8, K.steel); s.block3([[-1.05, 2.74], [1.05, 2.74], [1.0, 2.86], [-1.0, 2.86]], 1.65, YELLOW, K.steel, 0.04); s.lamp(0.55, 2.86, -0.6, 0.08, [0.9, 0.36, 0.02], K.blink); for (const f of [-1, 1]) { s.print('roads', f * 0.805, 1.45, 1.2, 1.1, 0.24, [0, 0, f > 0 ? -1 : 1]); for (const z of [-2.06, 2.06]) s.box(f * 0.6 - 0.09, 1.38, z - 0.04, f * 0.6 + 0.09, 1.5, z + 0.04, [0.95, 0.93, 0.85], K.lamp); }
  s.place(0, 1.36, -0.22, 0, (t) => figure(t, 'sit', 'work'));
}
function ring(s, x, y, z, r) { const p = []; for (let i = 0; i <= 16; i++) p.push([x + Math.cos(i / 16 * TURN) * r, y + Math.sin(i / 16 * TURN) * r * 0.75, z + Math.sin(i / 16 * TURN) * r * 0.66]); s.tube(p, 0.014, DARK, 6, K.plain); }
function tracks(s, x, z0, z1, high, wide) {
  const r = high / 2, line = []; for (let i = 0; i <= 8; i++) line.push([z1 - r + Math.sin(i / 8 * Math.PI) * r, r - Math.cos(i / 8 * Math.PI) * r]); for (let i = 0; i <= 8; i++) line.push([z0 + r - Math.sin(i / 8 * Math.PI) * r, r + Math.cos(i / 8 * Math.PI) * r]);
  s.block3(line, wide, RUBBER, K.rubber, 0.02, x); for (let z = z0 + r; z <= z1 - r; z += 0.16) s.box(x - wide / 2 - 0.01, high - 0.005, z - 0.03, x + wide / 2 + 0.01, high + 0.025, z + 0.03, DARK, K.rubber); const n = 4; for (let i = 0; i <= n; i++) for (const f of [-1, 1]) s.tube([[x + f * wide * 0.5, r * 0.9, z0 + r + (z1 - z0 - 2 * r) * i / n], [x + f * (wide * 0.5 + 0.02), r * 0.9, z0 + r + (z1 - z0 - 2 * r) * i / n]], [r * 0.68, r * 0.3], GREY, 14, K.steel);
}
function paver(s) {
  for (const f of [-1, 1]) tracks(s, f * 0.85, -1.4, 1.5, 0.72, 0.34); s.block3([[-1.7, 0.72], [1.35, 0.72], [1.35, 1.5], [-0.2, 1.72], [-1.7, 1.72]], 2.0, [0.72, 0.2, 0.02], K.steel, 0.06);
  // Hopper in front, open and full; the screed behind it on two arms.
  for (const f of [-1, 1]) { const q = [[f * 0.62, 0.6, 1.36], [f * 0.62, 0.6, 2.8], [f * 1.3, 1.42, 2.88], [f * 1.3, 1.42, 1.36]]; s.leaf(...q, [0.72, 0.2, 0.02]); s.beam(q[2], q[3], 0.05, 0.07, DARK, K.steel); s.beam(q[1], q[2], 0.05, 0.05, DARK, K.steel); s.beam([f * 0.75, 0.6, 1.5], [f * 1.15, 1.2, 2.1], 0.07, 0.07, STEEL, K.steel); }
  s.box(-1.0, 0.5, 2.6, 1.0, 0.72, 2.85, GREY, K.steel); s.sheet(8, 8, (i, j) => { const u = i / 4 - 1, v = j / 8; return [u * 0.8, 0.95 + 0.32 * (1 - Math.abs(u)) * Math.sin(0.4 + v * 2.4) + 0.04 * Math.sin(i * 5 + j * 9), 1.4 + v * 1.4]; }, () => [0.022, 0.022, 0.023], true, K.cloth);
  s.block3([[-2.85, 0.06], [-2.2, 0.06], [-2.2, 0.52], [-2.75, 0.6]], 2.58, [0.72, 0.2, 0.02], K.steel, 0.03); for (const f of [-1, 1]) { s.beam([f * 1.12, 0.5, -2.4], [f * 1.12, 0.62, 0.9], 0.08, 0.16, DARK, K.steel); s.box(f * 0.45 - 0.2, 1.72, -1.5, f * 0.45 + 0.2, 1.9, -1.05, DARK, K.cloth); s.box(f * 0.45 - 0.2, 1.9, -1.56, f * 0.45 + 0.2, 2.25, -1.48, DARK, K.cloth); for (const z of [-1.6, 0.9]) s.tube([[f * 0.92, 1.6, z], [f * 0.92, 2.86, z * 0.95]], 0.032, DARK, 8, K.steel); s.box(f * 0.8 - 0.09, 2.7, 0.96, f * 0.8 + 0.09, 2.82, 1.04, [0.95, 0.93, 0.85], K.lamp); }
  s.box(-2.58 / 2, 0.6, -2.95, 2.58 / 2, 0.64, -2.55, GREY, K.steel); s.quad([0.5, 1.95, -0.35], [-0.5, 1.95, -0.35], [-0.5, 2.1, -0.05], [0.5, 2.1, -0.05], ONE, K.print, uvAt('dials')); s.box(-0.5, 1.7, -0.35, 0.5, 1.95, -0.05, DARK, K.plain); s.block3([[-1.95, 2.85], [1.25, 2.85], [1.2, 2.96], [-1.9, 2.96]], 2.1, WHITE, K.steel, 0.04); s.tube([[0.75, 1.6, 1.0], [0.75, 3.05, 1.0]], 0.06, STEEL, 10, K.steel); s.lamp(-0.7, 2.96, -1.4, 0.08, [0.9, 0.36, 0.02], K.blink); s.print('stripes', 0, 0.34, -2.86, 2.4, 0.3);
  s.place(0.45, 1.44, -1.2, 0, (t) => figure(t, 'sit', 'work'));
}
function digger(s) {
  const C = [0.1, 0.32, 0.42]; for (const f of [-1, 1]) tracks(s, f * 0.7, -1.1, 1.1, 0.52, 0.36); s.box(-0.5, 0.3, -0.7, 0.5, 0.55, 0.7, DARK, K.steel); s.tube([[0, 0.5, 0], [0, 0.66, 0]], 0.45, DARK, 18, K.steel);
  s.block3([[-1.15, 0.68], [0.55, 0.68], [0.55, 1.05], [-0.35, 1.3], [-1.05, 1.32], [-1.2, 1.1]], 1.7, C, K.steel, 0.09); // house
  s.block3([[-0.35, 1.05], [0.62, 1.05], [0.66, 1.5], [0.4, 2.42], [-0.3, 2.42]], 0.82, C, K.steel, 0.05, 0.42); for (const f of [0, 1]) { const x = f ? 0.836 : 0.004, q = [[x, 1.35, -0.24], [x, 1.35, 0.56], [x, 2.3, 0.36], [x, 2.3, -0.2]]; s.quad(...(f ? [q[1], q[0], q[3], q[2]] : q), ONE, K.glass, uvAt('windows')); } s.quad([0.08, 1.5, 0.67], [0.76, 1.5, 0.67], [0.76, 2.32, 0.44], [0.08, 2.32, 0.44], ONE, K.glass, uvAt('windows')); s.box(0.1, 2.42, -0.3, 0.74, 2.47, 0.42, C, K.steel);
  s.beam([-0.3, 0.95, 0.5], [-0.3, 2.35, 1.35], 0.2, 0.26, C, K.steel); s.beam([-0.3, 2.35, 1.3], [-0.3, 2.1, 2.1], 0.19, 0.24, C, K.steel); s.beam([-0.3, 2.3, 2.02], [-0.3, 0.75, 2.42], 0.16, 0.2, C, K.steel); s.beam([-0.3, 1.15, 0.85], [-0.3, 2.05, 1.52], 0.08, 0.08, [0.5, 0.5, 0.5], K.steel); s.beam([-0.3, 2.62, 1.45], [-0.3, 2.55, 2.0], 0.08, 0.08, [0.5, 0.5, 0.5], K.steel);
  s.block3([[2.1, 0.3], [2.45, 0.12], [2.78, 0.35], [2.7, 0.78], [2.3, 0.85]], 0.62, GREY, K.steel, 0.02, -0.3); for (let i = 0; i < 4; i++) s.box(-0.56 + i * 0.16, 0.08, 2.02, -0.5 + i * 0.16, 0.2, 2.2, STEEL, K.steel); s.box(-0.95, 0.18, 1.15, 0.95, 0.5, 1.24, C, K.steel); s.lamp(0.25, 2.47, -0.1, 0.07, [0.9, 0.36, 0.02], K.blink); for (const f of [-1, 1]) s.print('safety', f * 0.856, 0.95, -0.72, 0.6, 0.22, [0, 0, f > 0 ? -1 : 1]);
}
/** Generator on a trailer with the mast of a light balloon. */
function generator(s) {
  s.block3([[-0.8, 0.32], [0.72, 0.32], [0.8, 0.5], [0.76, 1.12], [-0.76, 1.12], [-0.84, 0.5]], 0.86, [0.12, 0.3, 0.46], K.steel, 0.06); for (const f of [-1, 1]) { s.wheel(f * 0.45, 0.24, 0.05, 0.24, 0.13, 16); for (let i = 0; i < 5; i++) s.box(f * 0.432 - 0.006, 0.55 + i * 0.08, 0.2, f * 0.432 + 0.006, 0.58 + i * 0.08, 0.66, DARK, K.plain); } s.beam([0, 0.4, 0.75], [0, 0.36, 1.1], 0.06, 0.06, STEEL, K.steel); s.quad([0.24, 0.62, -0.83], [-0.24, 0.62, -0.83], [-0.24, 0.94, -0.82], [0.24, 0.94, -0.82], ONE, K.print, uvAt('dials'));
  s.tube([[0, 1.1, 0], [0, 2.6, 0]], 0.045, STEEL, 10, K.steel); s.tube([[0, 2.6, 0], [0, 4.15, 0]], 0.03, STEEL, 10, K.steel); for (let i = 0; i < 3; i++) { const a = i / 3 * TURN; s.tube([[0, 1.7, 0], [Math.cos(a) * 0.35, 1.12, Math.sin(a) * 0.35]], 0.018, STEEL, 6, K.steel); }
  s.tube([[0.05, 1.1, 0.05], [0.12, 2.4, 0.06], [0.03, 4.1, 0.02]], 0.012, DARK, 5, K.rubber); s.loft([[0, 4.15, 0, 0.12, 0.12], [0, 4.22, 0, 0.42, 0.42], [0, 4.4, 0, 0.66, 0.66], [0, 4.6, 0, 0.72, 0.72], [0, 4.8, 0, 0.64, 0.64], [0, 4.97, 0, 0.4, 0.4], [0, 5.03, 0, 0.004, 0.004]], [0.8, 0.8, 0.76], K.balloon, 26);
}
function crates(s) {
  s.box(-0.6, 0, -0.95, 0.6, 0.12, 0.35, [0.3, 0.2, 0.1], K.cloth); for (let i = 0; i < 3; i++) for (let j = 0; j < 3 - i; j++) for (const x of [-0.29, 0.29]) s.place(x, 0.12 + i * 0.17, -0.72 + j * 0.42 + i * 0.2, 0, (t) => t.loft([[0, 0, 0, 0.2, 0.15], [0, 0.05, 0, 0.27, 0.2], [0, 0.13, 0, 0.26, 0.19], [0, 0.18, 0, 0.16, 0.1], [0, 0.182, 0, 0.002, 0.002]], [0.42, 0.39, 0.3], K.cloth, 12, 0.8));
  s.tube([[-0.3, 0, 0.75], [-0.3, 0.02, 0.75], [-0.3, 0.86, 0.75], [-0.3, 0.88, 0.75], [-0.3, 0.86, 0.75]], [0.28, 0.29, 0.29, 0.27, 0.01], [0.1, 0.22, 0.4], 20, K.steel); s.box(0.08, 0, 0.5, 0.56, 0.42, 1.05, YELLOW, K.steel); s.box(0.12, 0.42, 0.55, 0.52, 0.5, 1.0, DARK, K.plain); for (let i = 0; i < 3; i++) s.beam([0.62, 0.02, -0.9 + i * 0.03], [0.5 - i * 0.06, 1.35, -0.7 + i * 0.05], 0.03, 0.03, [0.34, 0.22, 0.1], K.cloth); s.print('safety', -0.62, 0.42, -0.4, 0.9, 0.34, [0, 0, 1]);
}

// ---- on ordinary cars: what makes them a patrol car, an ambulance, a broken or a crashed one
function patrol(s, kind) {
  const c = CARS[kind], roof = c.H - 0.01; s.bar(roof, -0.4, 1.12, K.red, K.red); s.bar(roof + 0.001, -0.62, 1.02, K.blue, K.blue);
  for (const f of [-1, 1]) { const x = f * (c.W + 0.012), y1 = beltAt(c, 0) - 0.16; s.print('patrol', x, y1 - 0.14, -0.1, 1.55, 0.3, [0, 0, f > 0 ? -1 : 1], K.print); }
}
function ambulance(s) {
  const c = CARS.van; s.bar(c.H - 0.02, 1.0, 1.35, K.red, K.red); s.bar(c.H - 0.02, -2.2, 1.35, K.red, K.blue); for (const f of [-1, 1]) { const x = f * (c.W + 0.014); const q = [[x, 1.12, 0.45], [x, 1.12, -2.25], [x, 1.98, -2.25], [x, 1.98, 0.45]]; s.quad(...(f > 0 ? q : [q[1], q[0], q[3], q[2]]), [0.78, 0.78, 0.76], K.plain); s.print('rescue', x + f * 0.004, 1.5, -0.9, 2.5, 0.42, [0, 0, f > 0 ? -1 : 1]); s.print('checker', x + f * 0.004, 1.2, -0.9, 2.6, 0.12, [0, 0, f > 0 ? -1 : 1]); }
}
/** Hood up: its underside to the front, the engine below it. */
function bonnet(s, kind) {
  const c = CARS[kind], z0 = c.house[1] + 0.16, z1 = c.L - 0.2, w = c.W * 0.84, y0 = beltAt(c, z0) + 0.035, long = z1 - z0, up = 1.02, at = (x, t, o = 0) => [x * w * (1 - 0.1 * t), y0 + Math.sin(up) * long * t + 0.05 * Math.sin(t * 3.1) * Math.cos(x * 1.4) + o * Math.cos(up), z0 + Math.cos(up) * long * t - o * Math.sin(up)];
  s.sheet(8, 6, (i, j) => at(i / 4 - 1, j / 6, 0.02), () => ONE, true, K.coat); s.sheet(8, 6, (i, j) => at(i / 4 - 1, j / 6, -0.015), () => DARK, false, K.steel); s.beam([w * 0.7, y0 - 0.05, z1 - 0.15], at(0.7, 0.72, -0.02), 0.014, 0.014, STEEL, K.steel);
  s.sheet(6, 6, (i, j) => { const z = z0 + 0.03 + (long - 0.08) * j / 6; return [(i / 3 - 1) * w * 0.94, beltAt(c, z) + 0.052, z]; }, () => [0.012, 0.012, 0.013], true, K.plain); s.block3([[z0 + 0.12, y0 - 0.06], [z0 + 0.5, y0 - 0.1], [z0 + 0.48, y0 + 0.05], [z0 + 0.14, y0 + 0.08]], w, GREY, K.steel, 0.04); s.box(w * 0.4, y0 - 0.05, z0 + 0.12, w * 0.75, y0 + 0.07, z0 + 0.34, DARK, K.plain); s.tube([[-w * 0.6, y0, z0 + 0.2], [-w * 0.2, y0 + 0.06, z0 + 0.42], [w * 0.3, y0, z0 + 0.5]], 0.035, DARK, 8, K.rubber);
}
/** Front pushed in: hood folded like a roof, no grille left, the bumper askew. */
function bent(s, kind) {
  const c = CARS[kind], z0 = c.house[1] + 0.1, z1 = c.L - 0.06, w = c.W * 0.9, zm = mix(z0, z1, 0.52), top = beltAt(c, zm) + 0.3, wave = (x, k) => 0.05 * Math.sin(x * 5 + k * 3);
  const rows = [[z0, beltAt(c, z0) + 0.03], [mix(z0, zm, 0.6), top - 0.11], [zm, top], [mix(zm, z1, 0.45), top - 0.12], [z1, beltAt(c, z1) + 0.05]]; s.sheet(8, 4, (i, j) => { const x = i / 4 - 1; return [x * w, rows[j][1] - 0.09 * x * x + wave(x, j) * (j && j < 4 ? 1 : 0.3), rows[j][0] + wave(x, j + 2)]; }, () => ONE, true, K.coat);
  s.sheet(8, 3, (i, j) => { const x = i / 4 - 1; return [x * w * 0.98, 0.32 + j * (beltAt(c, z1) - 0.26) / 3, c.L + 0.05 - 0.2 * Math.max(0, x) + wave(x, j) * 0.8]; }, (i, j) => (j < 2 ? [0.02, 0.02, 0.022] : GREY), false, K.plain); s.sheet(8, 2, (i, j) => { const x = i / 4 - 1; return [x * w * 1.05, 0.2 + j * 0.13 + x * 0.12, c.L + 0.12 - 0.15 * x * x]; }, () => ONE, false, K.coat);
}
const mix = (a, b, t) => a + (b - a) * t;

// ---- people
const WEAR = { work: { top: NAVY, legs: [0.035, 0.05, 0.1], vest: LIME, hat: [0.75, 0.75, 0.72], helmet: true }, medic: { top: [0.42, 0.45, 0.5], legs: [0.07, 0.1, 0.18], vest: null, hat: [0.7, 0.7, 0.7], helmet: true }, plain: { top: [0.16, 0.05, 0.04], legs: [0.05, 0.06, 0.08], vest: null, hat: [0.02, 0.016, 0.014], helmet: false } };
/** Somebody 1.75 m tall who looks along z. */
export function figure(s, pose, wear) {
  const o = WEAR[wear], SKINC = [0.5, 0.3, 0.2], sit = pose === 'sit', kneel = pose === 'kneel', hip = sit ? 0.5 : kneel ? 0.52 : 0.92, lean = pose === 'shovel' ? 0.24 : kneel ? 0.22 : sit ? 0.04 : 0.02;
  // Legs: hip, knee, ankle.
  for (const f of [-1, 1]) {
    const x = f * 0.095, knee = sit ? [x * 1.25, 0.5, 0.42] : kneel ? (f > 0 ? [x, 0.5, 0.38] : [x, 0.09, 0.08]) : pose === 'shovel' ? [x * 1.5, 0.48, f * 0.14 + 0.04] : [x * 1.15, 0.48, 0.03 * f], foot = sit ? [x * 1.25, 0.08, 0.46] : kneel ? (f > 0 ? [x, 0.08, 0.36] : [x, 0.08, -0.34]) : pose === 'shovel' ? [x * 1.7, 0.08, f * 0.22] : [x * 1.35, 0.08, 0.04 * f - 0.02];
    s.tube([[x, hip, 0], [mix(x, knee[0], 0.5), mix(hip, knee[1], 0.5), mix(0, knee[2], 0.5)], knee], [0.088, 0.079, 0.06], o.legs, 10, K.cloth); s.tube([knee, [mix(knee[0], foot[0], 0.4), mix(knee[1], foot[1], 0.4), mix(knee[2], foot[2], 0.4) - 0.012], foot], [0.062, 0.062, 0.05], o.legs, 10, K.cloth); s.ball(...knee, 0.063, 0.063, 0.063, o.legs, K.cloth, 10);
    if (wear === 'work') s.tube([[mix(knee[0], foot[0], 0.45), mix(knee[1], foot[1], 0.45), mix(knee[2], foot[2], 0.45) - 0.01], [mix(knee[0], foot[0], 0.58), mix(knee[1], foot[1], 0.58), mix(knee[2], foot[2], 0.58) - 0.01]], 0.066, [0.7, 0.7, 0.68], 10, K.shine); s.ball(foot[0], 0.055, foot[2] + 0.055, 0.052, 0.058, 0.135, DARK, K.rubber, 10);
  }
  const z = (y) => (y - hip) * lean / 0.5, b = hip - 0.04, trunk = (list, c, k, grow = 0) => s.loft(list.map(([h, w, d]) => [0, b + h, z(b + h), w + grow, d + grow]), c, k, 16, 0.86);
  trunk([[-0.03, 0.12, 0.09], [0, 0.155, 0.112], [0.14, 0.152, 0.108], [0.3, 0.172, 0.118], [0.44, 0.188, 0.118], [0.53, 0.165, 0.1], [0.58, 0.085, 0.07], [0.62, 0.052, 0.052]], o.top, K.cloth);
  if (o.vest) { trunk([[0.06, 0.156, 0.112], [0.14, 0.154, 0.11], [0.3, 0.174, 0.12], [0.44, 0.19, 0.12], [0.535, 0.16, 0.098]], o.vest, K.cloth, 0.012); trunk([[0.13, 0.154, 0.11], [0.18, 0.157, 0.112]], [0.75, 0.75, 0.72], K.shine, 0.016); trunk([[0.28, 0.172, 0.118], [0.33, 0.176, 0.12]], [0.75, 0.75, 0.72], K.shine, 0.016); }
  // Arms: shoulder, elbow, hand, from the front.
  const y = b + 0.5, zs = z(y), arms = { stand: [[0.27, 0.86, 0.02], [0.2, 0.92 + 0.0, 0.2]], point: [[0.32, 1.32, 0.18], [0.28, 1.42, 0.46]], phone: [[0.27, 1.15, 0.12], [0.13, 1.5, 0.07]], shovel: [[0.27, 1.06, 0.3], [0.1, 0.98, 0.5]], kneel: [[0.25, 0.7, 0.28], [0.12, 0.42, 0.42]], sit: [[0.24, 0.78, 0.16], [0.14, 0.84, 0.44]] }, rest = [[0.255, y - 0.28, zs - 0.02], [0.235, y - 0.52, zs + 0.07]];
  for (const f of [-1, 1]) {
    const mirrored = pose === 'shovel' || pose === 'kneel' || pose === 'sit' || (pose === 'stand' && f > 0), use = f > 0 && !mirrored ? arms[pose] ?? rest : mirrored ? arms[pose] : rest, [e, h] = use.map(([a, c, d]) => [f * a, c, d]), sh = [f * 0.19, y, zs], hand = pose === 'shovel' && f < 0 ? [-0.02, 0.78, 0.62] : h;
    s.ball(...sh, 0.07, 0.07, 0.07, o.top, K.cloth, 10); s.tube([sh, [mix(sh[0], e[0], 0.5), mix(sh[1], e[1], 0.5), mix(sh[2], e[2], 0.5)], e], [0.062, 0.056, 0.046], o.top, 9, K.cloth); s.ball(...e, 0.047, 0.047, 0.047, o.top, K.cloth, 8); s.tube([e, [mix(e[0], hand[0], 0.9), mix(e[1], hand[1], 0.9), mix(e[2], hand[2], 0.9)]], [0.047, 0.036], o.top, 9, K.cloth); s.ball(...hand, 0.04, 0.045, 0.045, wear === 'work' ? [0.5, 0.5, 0.48] : SKINC, K.cloth, 8);
  }
  if (pose === 'shovel') { s.tube([[0.12, 1.1, 0.38], [-0.1, 0.18, 0.86]], 0.016, [0.4, 0.27, 0.14], 8, K.cloth); s.leaf([-0.2, 0.03, 0.98], [0.0, 0.03, 0.98], [0.0, 0.24, 0.8], [-0.2, 0.24, 0.8], STEEL); }
  if (pose === 'phone') s.box(0.105, 1.47, 0.04, 0.12, 1.6, 0.11, DARK, K.plain); if (pose === 'point' && wear === 'work') s.tube([[0.28, 1.42, 0.48], [0.27, 1.6, 0.92]], 0.022, [1, 0.06, 0.03], 8, K.ember); if (pose === 'stand') s.box(-0.02, 0.92, 0.2, 0.2, 0.93, 0.36, [0.7, 0.7, 0.66], K.plain);
  const hy = b + 0.75, hz = z(hy) + 0.02; s.tube([[0, b + 0.58, z(b + 0.58)], [0, hy - 0.06, hz - 0.01]], 0.05, SKINC, 9, K.cloth); s.loft([[0, hy - 0.125, hz + 0.03, 0.03, 0.035], [0, hy - 0.1, hz + 0.015, 0.055, 0.065], [0, hy - 0.03, hz, 0.072, 0.088], [0, hy + 0.05, hz - 0.004, 0.077, 0.095], [0, hy + 0.1, hz - 0.008, 0.066, 0.082], [0, hy + 0.13, hz - 0.01, 0.002, 0.002]], SKINC, K.cloth, 14); s.ball(0, hy - 0.02, hz + 0.09, 0.011, 0.019, 0.014, SKINC, K.cloth, 8); for (const f of [-1, 1]) { s.ball(f * 0.029, hy + 0.008, hz + 0.081, 0.009, 0.007, 0.006, [0.03, 0.025, 0.02], K.plain, 6); s.ball(f * 0.075, hy - 0.012, hz - 0.004, 0.01, 0.028, 0.018, SKINC, K.cloth, 8); }
  if (o.helmet) { s.loft([[0, hy + 0.03, hz + 0.012, 0.1, 0.135], [0, hy + 0.045, hz + 0.004, 0.096, 0.122], [0, hy + 0.1, hz - 0.004, 0.09, 0.112], [0, hy + 0.15, hz - 0.006, 0.064, 0.08], [0, hy + 0.17, hz - 0.006, 0.002, 0.002]], o.hat, K.plain, 18); s.tube([[0, hy + 0.055, hz], [0, hy + 0.075, hz]], 0.0005, o.hat, 4, K.plain); }
  else s.loft([[0, hy - 0.05, hz - 0.03, 0.074, 0.075], [0, hy + 0.04, hz - 0.018, 0.085, 0.092], [0, hy + 0.11, hz - 0.012, 0.074, 0.09], [0, hy + 0.145, hz - 0.012, 0.002, 0.002]], o.hat, K.cloth, 14);
}

/** name: [geometry, how many at most]. */
export function workShapes() {
  const out = { cone: [make((s) => cone(s)), 90], coneFar: [make((s) => cone(s, 7)), 200], post: [make(post), 40], postFar: [make((s) => { s.tube([[0, 0, 0], [0, 0.05, 0]], 0.18, RUBBER, 7, K.rubber); for (let i = 0; i < 6; i++) s.tube([[0, 0.07 + i * 0.13, 0], [0, 0.2 + i * 0.13, 0]], 0.043, i % 2 ? [0.75, 0.75, 0.72] : ORANGE, 6, i % 2 ? K.shine : K.plain); s.block(0, 0.88, 0, 0.11, 0.14, 0.11, [0.9, 0.36, 0.02], K.blink); }), 90], barA: [make((s) => animals(s, false)), 24], barB: [make((s) => animals(s, true)), 24], triangle: [make(triangle), 6], flare: [make(flare), 16], tyre: [make(tyre), 4] };
  for (let i = 0; i < 3; i++) out[`part${i}`] = [make((s) => part(s, i)), 12];
  for (const n of ['work500', 'work300', 'accident', 'limit', 'flagman', 'closedRight1', 'closedLeft1', 'closedRight2', 'closedLeft2', 'closedRightN', 'closedLeftN', 'limit40']) out[n] = [make((s) => sign(s, n)).scale(1.65, 1.65, 1.65), 6]; // large enough to be read at 200 km/h
  Object.assign(out, { guardRight: [make((s) => guard(s, 1)), 4], guardLeft: [make((s) => guard(s, -1)), 4], roller: [make(roller), 3], paver: [make(paver), 3], tipper: [make(tipper), 4], lift: [make(lift), 3], painter: [make(painter), 3], washer: [make(washer), 3], digger: [make(digger), 3], generator: [make(generator), 10], tow: [make(tow), 3], crates: [make(crates), 6] });
  Object.assign(out, { 'police-saloon': [make((s) => patrol(s, 'saloon')), 4], 'police-tall': [make((s) => patrol(s, 'tall')), 4], ambulance: [make(ambulance), 3] });
  for (const k of ['saloon', 'hatch', 'tall']) { out[`bonnet-${k}`] = [make((s) => bonnet(s, k)), 3]; out[`bent-${k}`] = [make((s) => bent(s, k)), 4]; }
  for (const [p, w] of [['shovel', 'work'], ['stand', 'work'], ['point', 'work'], ['kneel', 'work'], ['phone', 'work'], ['phone', 'plain'], ['point', 'plain'], ['stand', 'medic']]) out[`${p}-${w}`] = [make((s) => figure(s, p, w)), 8];
  return out;
}
