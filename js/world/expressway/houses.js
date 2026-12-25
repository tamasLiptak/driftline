// The houses of the city: every kind of cityPlan.js FRONT has its own shape, its own things on the front and its own roof. Local
// axes: x along the front, y up from the sea, z away from the road (`road`: where the road lies, -1 or 1). `big` is seen from
// anywhere, `small` only near (city.js).
import { FRONT } from './cityPlan.js';
import { FACE, SIDE } from './fronts.js';
import { BLADE_COUNT, BOARD_COUNT, MURAL_COUNT, STRIP_COUNT, signUv } from './citySigns.js';

const PALE = [0.36, 0.36, 0.35], DARK = [0.05, 0.053, 0.058], METAL = [0.28, 0.29, 0.3], RUST = [0.2, 0.09, 0.05], WHITE = [0.55, 0.55, 0.53];
const WALLS = {
  glass: [[0.1, 0.13, 0.16], [0.07, 0.13, 0.15], [0.06, 0.12, 0.1], [0.15, 0.11, 0.07], [0.13, 0.14, 0.15], [0.05, 0.08, 0.14]],
  office: [[0.42, 0.41, 0.38], [0.28, 0.28, 0.29], [0.36, 0.29, 0.22], [0.5, 0.5, 0.48], [0.34, 0.2, 0.14], [0.2, 0.25, 0.29], [0.44, 0.36, 0.25]],
  flats: [[0.48, 0.45, 0.39], [0.42, 0.33, 0.25], [0.52, 0.52, 0.5], [0.3, 0.33, 0.37], [0.5, 0.36, 0.28], [0.34, 0.38, 0.32], [0.24, 0.19, 0.16]],
  tile: [[0.26, 0.11, 0.07], [0.4, 0.29, 0.18], [0.1, 0.13, 0.19], [0.46, 0.44, 0.39], [0.16, 0.22, 0.18], [0.36, 0.2, 0.14], [0.52, 0.48, 0.38]],
  band: [[0.52, 0.51, 0.48], [0.46, 0.38, 0.27], [0.24, 0.29, 0.33], [0.4, 0.22, 0.15], [0.16, 0.17, 0.18], [0.36, 0.42, 0.42]],
  brick: [[0.25, 0.1, 0.065], [0.2, 0.085, 0.062], [0.29, 0.155, 0.095], [0.17, 0.115, 0.09], [0.38, 0.32, 0.25]],
  shops: [[0.46, 0.44, 0.4], [0.2, 0.2, 0.21], [0.38, 0.27, 0.18], [0.5, 0.42, 0.3], [0.18, 0.24, 0.29], [0.4, 0.15, 0.11], [0.3, 0.36, 0.33]],
  hotel: [[0.5, 0.47, 0.41], [0.17, 0.15, 0.14], [0.42, 0.26, 0.17], [0.3, 0.31, 0.34], [0.53, 0.53, 0.52]],
  parking: [[0.4, 0.4, 0.39], [0.5, 0.5, 0.48], [0.3, 0.31, 0.32]],
  site: [[0.05, 0.17, 0.12], [0.4, 0.42, 0.43], [0.07, 0.15, 0.27], [0.16, 0.17, 0.18]],
};
const CROWNS = [[2.2, 1.3, 0.55], [0.5, 1.5, 1.9], [2.0, 1.75, 1.3], [1.9, 0.35, 0.7]];
const CLOTH = [[0.5, 0.5, 0.48], [0.12, 0.2, 0.36], [0.42, 0.1, 0.09], [0.45, 0.36, 0.14], [0.2, 0.32, 0.26], [0.36, 0.2, 0.3]];
const NEON = [[2.4, 0.35, 0.7], [0.4, 1.5, 2.3], [2.3, 1.2, 0.35], [0.5, 2.0, 1.0]];
const shade = (c, k) => c.map((v) => v * k);

// ---- outlines, seen from above: corners in the order in which their walls read from left to right
const rect = (a, b, z = 0) => [[-a, z + b], [a, z + b], [a, z - b], [-a, z - b]];
/** The two corners at the road cut off (n = 1) or round (n > 1), r m deep. */
function soft(a, b, r, n, road) {
  const p = rect(a, b), arc = (x, z, from) => Array.from({ length: n + 1 }, (_, i) => { const t = from - i / n * Math.PI / 2; return [x + Math.cos(t) * r, z + Math.sin(t) * r]; });
  return road > 0 ? [...arc(-a + r, b - r, Math.PI), ...arc(a - r, b - r, Math.PI / 2), p[2], p[3]] : [p[0], p[1], ...arc(a - r, -b + r, 0), ...arc(-a + r, -b + r, -Math.PI / 2)];
}
/** The walls of an outline: length, middle, turn (a place there has x along the wall and z out of it), how much it looks at the road. */
const edgesOf = (pts, road) => pts.map((p, i) => { const q = pts[(i + 1) % pts.length], dx = q[0] - p[0], dz = q[1] - p[1], len = Math.hypot(dx, dz) || 1, nx = -dz / len, nz = dx / len; return { i, p, q, len, x: (p[0] + q[0]) / 2, z: (p[1] + q[1]) / 2, yaw: Math.atan2(nx, nz), road: nz * road }; });

/** Walls and roof of one part of a house. skin(edge) -> front */
function shell(s, pts, road, y0, y1, f, tint, seed, plain = null) {
  for (const e of edgesOf(pts, road)) {
    const bare = plain && e.road < 0.3 && e.len > 6, F = bare ? SIDE : f, w = Math.max(1, Math.round(e.len / F.bay)) * F.bay, u = e.i * 40 * F.bay, h = (y1 - y0) * (bare ? SIDE.floor / f.floor : 1);
    s.quad([e.p[0], y0, e.p[1]], [e.q[0], y0, e.q[1]], [e.q[0], y1, e.q[1]], [e.p[0], y1, e.p[1]], bare ? plain : tint, (bare ? FACE.side : f.id) + seed, [u, 0, u + w, 0, u + w, h, u, h]);
  }
  for (let i = 1; i < pts.length - 1; i++) s.quad([pts[0][0], y1, pts[0][1]], [pts[i][0], y1, pts[i][1]], [pts[i + 1][0], y1, pts[i + 1][1]], [pts[i + 1][0], y1, pts[i + 1][1]], PALE, FACE.roof);
}
/** Something at a wall: fn draws with x along it from -len / 2 to len / 2 and z out of it. */
const on = (s, e, fn) => s.place(e.x, 0, e.z, e.yaw, fn);
/** A ledge around an outline. */
const ledge = (s, pts, road, y, h, out, c, skin = FACE.paint) => { for (const e of edgesOf(pts, road)) on(s, e, (t) => t.box(-e.len / 2 - out * 0.7, y, -0.12, e.len / 2 + out * 0.7, y + h, out, c, skin)); };
const block = (s, x, y, z, w, h, d, c, skin = FACE.paint) => s.box(x - w / 2, y, z - d / 2, x + w / 2, y + h, z + d / 2, c, skin);
const picture = (s, name, x, y, z, r, wide, tall, skin = FACE.sign, light = [0.95, 0.95, 0.95]) => { const p = (i, j) => [x + r[0] * i * wide / 2, y + j * tall / 2, z + r[2] * i * wide / 2]; s.quad(p(-1, -1), p(1, -1), p(1, 1), p(-1, 1), light, skin, signUv(name)); };

// ---- small things of a front; all of them at a wall: x along it, z out of it
function cooler(s, x, y, z) { block(s, x, y, z + 0.2, 0.86, 0.62, 0.34, WHITE); s.tube([[x - 0.12, y + 0.31, z + 0.37], [x - 0.12, y + 0.31, z + 0.4]], 0.24, DARK, 10, FACE.paint); block(s, x - 0.12, y + 0.29, z + 0.41, 0.4, 0.04, 0.02, METAL); s.box(x - 0.45, y - 0.06, z, x - 0.39, y, z + 0.42, METAL, FACE.paint); s.box(x + 0.39, y - 0.06, z, x + 0.45, y, z + 0.42, METAL, FACE.paint); }
const LEAVES = [[0.06, 0.13, 0.035], [0.09, 0.15, 0.05], [0.05, 0.1, 0.045]];
/** A lump of leaves. */
function green(s, x, y, z, r, h, k, fine = true) { const n = fine ? 13 : 8, m = fine ? 7 : 4; s.sheet(n, m, (i, j) => { const p = i / n * 6.283, q = Math.max(0.03, j / m * Math.PI * 0.72), b = 1 + 0.2 * Math.sin(p * 3 + k * 5) * Math.sin(q * 4 + k) + 0.12 * Math.sin(p * 5 + q * 7 + k * 11); return [x + Math.cos(p) * Math.sin(q) * r * b, y + h * (0.42 + 0.58 * Math.cos(q)) * b, z + Math.sin(p) * Math.sin(q) * r * b]; }, (i, j) => shade(LEAVES[Math.abs(Math.floor(k * 7)) % 3], 1.15 - 0.5 * j / m), true, FACE.leaf); }
function pot(s, x, y, z, k) { block(s, x, y, z, 0.34, 0.3, 0.34, k % 1 < 0.5 ? [0.32, 0.13, 0.07] : WHITE); green(s, x, y + 0.26, z, 0.32, 0.5 + (k * 3 % 1) * 0.7, k); }
/** Outside stairs of steel from floor to floor: landings, stringers, steps, rails, posts. */
function stairs(s, x, z, y0, floors, h, c) {
  const L = 3.6, D = 0.95; for (const px of [x, x + L]) for (const pz of [z, z + D * 2]) block(s, px, y0, pz, 0.12, floors * h + 1.1, 0.12, c);
  for (let k = 0; k < floors; k++) {
    const y = y0 + k * h, mid = y + h / 2; s.box(x, y - 0.08, z, x + 0.95, y, z + D * 2, c, FACE.paint); s.box(x + L - 0.95, mid - 0.08, z, x + L, mid, z + D * 2, c, FACE.paint);
    for (const [a, b, ya, zz] of [[x + 0.95, x + L - 0.95, y, z + D], [x + L - 0.95, x + 0.95, mid, z]]) {
      for (const q of [0.06, D - 0.06]) { s.beam([a, ya, zz + q], [b, ya + h / 2, zz + q], 0.05, 0.24, c, FACE.paint); s.beam([a, ya + 1.0, zz + q], [b, ya + h / 2 + 1.0, zz + q], 0.045, 0.045, c, FACE.paint); }
      for (let i = 0; i < 8; i++) { const t = (i + 0.5) / 8, sx = a + (b - a) * t, sy = ya + h / 2 * (i + 1) / 8; s.quad([sx - 0.13, sy, zz + D], [sx + 0.13, sy, zz + D], [sx + 0.13, sy, zz], [sx - 0.13, sy, zz], c, FACE.paint); if (i % 2) block(s, sx, sy, zz + D - 0.06, 0.03, 0.95, 0.03, c); }
    }
    for (const yy of [y, mid]) for (const q of [0.5, 1.0]) { s.beam([x, yy + q, z + D * 2], [x + L, yy + q, z + D * 2], 0.04, 0.04, c, FACE.paint); s.beam([yy === y ? x : x + L, yy + q, z], [yy === y ? x : x + L, yy + q, z + D * 2], 0.04, 0.04, c, FACE.paint); }
    block(s, x + 0.5, y + h - 0.32, z + 0.06, 0.6, 0.1, 0.12, [2.4, 2.3, 1.9], FACE.glow);
  }
}
/** Blade sign: hangs out from the wall, read from both directions. */
function blade(s, x, y, tall, n, out = 0.35) {
  const wide = tall / 560 * 124, z = out + wide / 2; block(s, x, y - tall / 2 - 0.08, z, 0.34, tall + 0.16, wide + 0.16, DARK);
  picture(s, `blade${n}`, x + 0.18, y, z, [0, 0, -1], wide, tall); picture(s, `blade${n}`, x - 0.18, y, z, [0, 0, 1], wide, tall); for (const q of [-0.32, 0.32]) s.box(x - 0.05, y + q * tall - 0.05, 0, x + 0.05, y + q * tall + 0.05, z, METAL, FACE.paint);
}
/** Strip with a name over the windows of one floor. */
function strip(s, x, y, wide, n, tall = wide / 338 * 55) { block(s, x, y - 0.05, 0.16, wide + 0.12, tall + 0.1, 0.3, DARK); picture(s, `strip${n}`, x, y + tall / 2, 0.32, [1, 0, 0], wide, tall); }

// ---- roofs
function tank(s, x, y, z, k) {
  if (k < 0.5) { for (const i of [-1, 1]) for (const j of [-1, 1]) block(s, x + i, y, z + j, 0.14, 2.2, 0.14, METAL); s.tube([[x, y + 2.2, z], [x, y + 4.7, z], [x, y + 5.2, z]], [1.45, 1.45, 0.2], PALE, 14, FACE.paint); }
  else { for (const i of [-1.1, 1.1]) block(s, x + i, y, z, 0.3, 0.6, 2.4, PALE); for (const [a, h] of [[0, 1], [1, 1]]) s.box(x - 1.5, y + 0.6 + a, z - 1.2, x + 1.5, y + 0.6 + a + h - 0.05, z + 1.2, [0.44, 0.42, 0.33], FACE.paint); }
}
function machines(s, a, b, y, rnd, n, keep) {
  for (let i = 0; i < n; i++) {
    const x = (rnd() * 2 - 1) * (a - 1.8), z = (rnd() * 2 - 1) * (b - 1.8), k = 0.8 + rnd() * 0.9; if (keep(x, z, k)) continue; const r = rnd();
    if (r < 0.6) { s.box(x - k, y + 0.2, z - k * 0.7, x + k, y + 1.5 + k * 0.5, z + k * 0.7, METAL, FACE.paint); for (const e of k > 1.2 ? [-0.45, 0.45] : [0]) s.tube([[x + e * k, y + 1.5 + k * 0.5, z], [x + e * k, y + 1.66 + k * 0.5, z]], k * 0.36, DARK, 10, FACE.paint); }
    else if (r < 0.8) { const l = 2 + rnd() * 5; s.box(x - 0.35, y + 0.4, z - l / 2, x + 0.35, y + 1.05, z + l / 2, PALE, FACE.paint); for (const e of [-1, 0, 1]) block(s, x, y, z + e * l * 0.4, 0.8, 0.4, 0.12, METAL); }
    else { s.tube([[x, y, z], [x, y + 0.9, z], [x + 0.3, y + 1.2, z], [x + 0.7, y + 1.15, z]], 0.28, METAL, 9, FACE.paint); }
  }
}
function mast(s, x, y, z, h) { s.tube([[x, y, z], [x, y + h, z]], 0.05, METAL, 4, FACE.paint); for (let q = 0; q < 3; q++) s.beam([x - 0.7 + q * 0.12, y + h - 2 + q * 0.5, z], [x + 0.7 - q * 0.12, y + h - 2 + q * 0.5, z], 0.03, 0.03, METAL, FACE.paint); }
/** Lattice tower for radio with a red lamp. */
function radio(s, x, y, z, h, glows, place) {
  const c = [[0.42, 0.06, 0.03], WHITE], n = Math.round(h / 3), r = (i) => 1.1 * (1 - i / n) + 0.16;
  for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) { const p = (j, q) => { const t = q * Math.PI / 2 + Math.PI / 4; return [x + Math.cos(t) * r(j), y + j * h / n, z + Math.sin(t) * r(j)]; }; s.beam(p(i, k), p(i + 1, k), 0.1, 0.1, c[i % 2], FACE.paint); s.beam(p(i, k), p(i + 1, k + 1), 0.06, 0.06, c[i % 2], FACE.paint); s.beam(p(i + 1, k), p(i + 1, k + 1), 0.06, 0.06, c[i % 2], FACE.paint); }
  s.tube([[x, y + h, z], [x, y + h + 3, z]], 0.05, METAL, 4, FACE.paint); glows.push({ ...place(x, y + h + 3, z), color: [2.4, 0.1, 0.05], size: 1.6, blink: 1 });
}
/** Billboard on a frame of steel at the edge of the roof. */
function billboard(s, a, y, z, road, wide, n, screen) {
  const tall = wide / 506 * 224, m = y + 2.4 + tall / 2; s.box(-wide / 2 - 0.2, m - tall / 2 - 0.2, z - 0.2, wide / 2 + 0.2, m + tall / 2 + 0.2, z + 0.2, DARK, FACE.paint);
  for (const e of [1, -1]) picture(s, `board${n}`, 0, m, z + e * 0.22, [e, 0, 0], wide, tall, screen ? FACE.screen : FACE.sign, [0.8, 0.8, 0.8]);
  for (let x = -wide / 2 + 0.6; x < wide / 2; x += 2.6) { s.beam([x, y, z], [x, m - tall / 2, z], 0.16, 0.16, METAL, FACE.paint); s.beam([x, y, z - road * 3], [x, m, z], 0.12, 0.12, METAL, FACE.paint); s.beam([x, y + 2.2, z - road * 0.75], [x + 2.6, y + 2.2, z - road * 0.75], 0.07, 0.07, METAL, FACE.paint); }
  s.box(-wide / 2, m - tall / 2 - 0.45, z + road * 0.3, wide / 2, m - tall / 2 - 0.4, z + road * 1.1, METAL, FACE.paint); for (let x = -wide / 2 + 1; x < wide / 2; x += 3) { block(s, x, m - tall / 2 - 0.4, z + road * 1.05, 0.4, 0.18, 0.2, DARK); }
}
/** Tower crane on a site. */
function crane(s, x, y, z, h, turn, glows, place) {
  const c = [0.5, 0.3, 0.02], r = 0.9; for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) block(s, x + i * r, y, z + j * r, 0.2, h, 0.2, c); for (let k = 0; k < h / 2; k++) { const e = k % 2 ? 1 : -1, y0 = y + k * 2; for (const q of [-r, r]) { s.beam([x - e * r, y0, z + q], [x + e * r, y0 + 2, z + q], 0.09, 0.09, c, FACE.paint); s.beam([x + q, y0, z - e * r], [x + q, y0 + 2, z + e * r], 0.09, 0.09, c, FACE.paint); } }
  s.place(x, y + h, z, turn, (t) => { block(t, 1.3, 0, 0, 1.5, 2.1, 1.5, WHITE); block(t, 2.07, 0.8, 0, 0.05, 1, 1.3, DARK); t.beam([0, 0, 0], [0, 7, 0], 0.5, 0.5, c, FACE.paint); for (const q of [-0.6, 0.6]) t.beam([-11, 0.4, q], [34, 0.4, q], 0.14, 0.14, c, FACE.paint); t.beam([0, 1.7, 0], [34, 1.2, 0], 0.14, 0.14, c, FACE.paint); for (let k = 0; k < 17; k++) for (const q of [-0.6, 0.6]) { t.beam([k * 2, 0.4, q], [k * 2 + 1, 1.6, 0], 0.07, 0.07, c, FACE.paint); t.beam([k * 2 + 1, 1.6, 0], [k * 2 + 2, 0.4, q], 0.07, 0.07, c, FACE.paint); }
    for (const [a, b] of [[7, 26], [7, -10]]) t.beam([0, a, 0], [b, 1.5, 0], 0.07, 0.07, DARK, FACE.paint); t.box(-11, -1.4, -0.9, -8, 0.4, 0.9, [0.3, 0.3, 0.29], FACE.paint); t.beam([20, 0.4, 0], [20, -9, 0], 0.05, 0.05, DARK, FACE.paint); block(t, 20, -9.8, 0, 0.5, 0.8, 0.5, c); });
  glows.push({ ...place(x, y + h + 7.3, z), color: [2.4, 0.1, 0.05], size: 1.6, blink: 1 });
}
/** Roof with four slopes and a flat top. */
function hip(s, a, b, y, h, k, c, skin) { const p = (x, z, t) => [x * (t ? k : 1), y + t * h, z * (t ? k : 1)], q = [[-a, b], [a, b], [a, -b], [-a, -b]]; for (let i = 0; i < 4; i++) { const [m, n] = [q[i], q[(i + 1) % 4]]; s.quad(p(...m, 0), p(...n, 0), p(...n, 1), p(...m, 1), c, skin); } s.quad(...q.map((v) => p(...v, 1)), c, skin); }

/**
 * One house.
 * @param {Steel} big @param {Steel} small @param {object} o a house of cityPlan()
 * @param {{ ground: number, level: number, rnd: () => number, glows: object[], place: (x: number, y: number, z: number) => object, fit: number }} c level: the road beside it; fit: share of the small things
 */
export function buildHouse(big, small, o, { ground, level, rnd, glows, place, fit }) {
  const f = FRONT[o.front], kind = o.front, tint = WALLS[kind][Math.floor(o.seed * 97) % WALLS[kind].length], seed = o.seed, { high } = o, road = o.side >= 0 ? -1 : 1, a = o.w / 2, b = o.deep / 2, top = ground + high, own = (k) => seed * k % 1, front = o.row < 3, near = o.row === 1;
  const trim = own(43) < 0.5 ? shade(tint, 1.25) : shade(tint, 0.6), y = (k) => ground + k * f.floor, snap = (m, least = 3) => Math.max(least, Math.round(m / f.bay)) * f.bay, plain = ['tile', 'shops', 'brick', 'hotel'].includes(kind) || (kind === 'flats' && own(71) < 0.6) ? (kind === 'brick' || kind === 'tile' ? shade(tint, 0.9) : own(13) < 0.5 ? shade(tint, 0.85) : [0.4, 0.38, 0.34]) : null;

  // ---- shape: parts from the ground up, { pts, y0, y1 }
  const parts = [], add = (pts, from, to) => { parts.push({ pts, y0: y(from), y1: y(to) }); }, n = o.floors; let crown = null;
  if (kind === 'glass') {
    const r = own(19); if (r < 0.28) add(soft(a, b, f.bay * 3, 3, road), 0, n); else if (r < 0.5) { const k = Math.round(n * 0.62); add(rect(a, b), 0, k); add(rect(snap(a * 1.5) / 2, snap(b * 1.5) / 2), k, n); }
    else if (r < 0.72) { const k = Math.round(n * 0.8), w = snap(a) / 2; add(rect(a, b), 0, k); add(rect(w, b).map(([x, z]) => [x + (own(5) < 0.5 ? 1 : -1) * (a - w), z]), k, n); } else { add(soft(a, b, 3.2, 1, road), 0, n); crown = 'fin'; }
  } else if (kind === 'flats' && n > 9 && own(29) < 0.6) { const k = n - 2 - Math.floor(own(7) * 3); add(rect(a, b), 0, k); for (let i = k; i < n; i++) { const back = (i - k + 1) * 2.1; add(rect(a, b - back / 2, -road * back / 2), i, i + 1); } }
  else if (kind === 'band' && own(23) < 0.6) add(soft(a, b, 4.2, 4, road), 0, n);
  else if ((kind === 'office' || kind === 'hotel') && n > 13 && own(17) < 0.6) { const k = Math.round(n * (0.55 + 0.25 * own(3))); add(rect(a, b), 0, k); add(rect(snap(a * 1.45) / 2, snap(b * 1.5) / 2), k, n); }
  else add(rect(a, b), 0, n);
  const last = parts[parts.length - 1], net = kind === 'site' ? Math.max(4, n - 2) : n; if (kind === 'site') last.y1 = y(net);
  for (const p of parts) shell(big, p.pts, road, p.y0, p.y1, f, tint, seed, plain);
  const bx = Math.max(...last.pts.map((p) => p[0])), bx0 = Math.min(...last.pts.map((p) => p[0])), bz = Math.max(...last.pts.map((p) => p[1])), bz0 = Math.min(...last.pts.map((p) => p[1])), a2 = (bx - bx0) / 2, b2 = (bz - bz0) / 2, cx = (bx + bx0) / 2, cz = (bz + bz0) / 2;

  // ---- what shows from far away: house of the lifts, crowns, masts
  const h = 2.6 + 2.4 * seed, x0 = cx + (own(7) - 0.5) * a2, hw = Math.min(a2 * 0.45, 5);
  if (kind === 'site') { for (let x = -a; x <= a + 0.1; x += f.bay * 2) for (const z of [-b + 0.4, 0, b - 0.4]) block(big, Math.min(a - 0.3, Math.max(-a + 0.3, x)), y(net), z, 0.6, 2 * f.floor + 1, 0.6, [0.35, 0.34, 0.32]); big.box(-a, y(net + 1) - 0.3, -b, a, y(net + 1), b, [0.35, 0.34, 0.32], FACE.paint); }
  else if (kind === 'tile' && own(37) < 0.45) hip(big, a, b, top, 3.6, 0.72, [[0.09, 0.2, 0.17], [0.2, 0.07, 0.045], [0.08, 0.085, 0.1]][Math.floor(own(11) * 3)], FACE.paint);
  else if (kind !== 'parking') big.box(x0 - hw, top, cz - b2 * 0.4, x0 + hw, top + h, cz + b2 * 0.4, kind === 'brick' ? shade(tint, 0.9) : shade(tint, 0.95), kind === 'brick' ? FACE.brick : FACE.paint, { open: true });
  if (crown === 'fin') { const t = 5 + 6 * own(9); for (const e of [-1, 1]) big.quad([e * a2, top, e * b2 * 0.55], [e * a2, top, -e * b2 * 0.55], [e * a2, top + t * (road * e > 0 ? 1 : 0.35), -e * b2 * 0.55], [e * a2, top + t * (road * e > 0 ? 0.35 : 1), e * b2 * 0.55], shade(tint, 1.6), FACE.paint); big.box(-a2, top, -road * b2 * 0.5 - 0.25, a2, top + t * 0.8, -road * b2 * 0.5 + 0.25, METAL, FACE.paint); }
  if (kind === 'hotel') { big.box(cx - a2 * 0.8, top, cz + road * (b2 - 1.2) - 0.3, cx + a2 * 0.8, top + 4.4, cz + road * (b2 - 1.2) + 0.3, shade(tint, 0.7), FACE.paint); }
  if (high > 92) { big.tube([[x0, top + h, cz], [x0, top + h + 13, cz]], [0.28, 0.08], METAL, 5, FACE.paint); glows.push({ ...place(x0, top + h + 13, cz), color: [2.4, 0.1, 0.05], size: 2.2, blink: 1 }); }
  if (high > 44 && kind !== 'site' && own(31) < 0.36) ledge(big, last.pts, road, top - 1.1, 0.35, 0.2, CROWNS[Math.floor(seed * 53) % CROWNS.length], FACE.glow);
  if ((kind === 'glass' || kind === 'hotel') && high > 40 && own(47) < 0.4) for (const p of parts) { // a line of light up both ends of the front, on the wall of each part: an upper part may stand back
    const e = edgesOf(p.pts, road).reduce((x, q) => (q.road > x.road + 0.01 ? q : x)), from = Math.max(p.y0 + (p.y0 > ground ? 1.2 : 0), level - 4), tall = p.y1 - 1.5 - from; if (tall > 2) on(big, e, (t) => { for (const x of [-1, 1]) block(t, x * (e.len / 2 - 0.25), from, 0.065, 0.13, tall, 0.13, shade(NEON[Math.floor(own(59) * 4)], 0.62), FACE.glow); });
  }
  if (!front) return;

  // ---- rims of the roofs and what stands on them
  for (const p of parts) { if (kind === 'site') break; ledge(small, p.pts, road, p.y1 - 0.3, 1.25, 0.16, kind === 'brick' ? [0.36, 0.33, 0.28] : trim); }
  if (kind === 'brick') { ledge(small, last.pts, road, top - 1.15, 0.5, 0.42, [0.36, 0.33, 0.28]); for (const e of edgesOf(last.pts, road)) on(small, e, (t) => { for (let x = -e.len / 2 + 0.3; x < e.len / 2; x += 0.9) block(t, x, top - 1.55, 0.18, 0.3, 0.4, 0.36, [0.36, 0.33, 0.28]); }); }
  const keep = (x, z, k) => (Math.abs(x + cx - x0) < hw + k && Math.abs(z) < b2 * 0.4 + k) || kind === 'site' || (kind === 'tile' && own(37) < 0.45);
  small.place(cx, 0, cz, 0, (t) => machines(t, a2, b2, top, rnd, 3 + Math.floor(rnd() * 6 * fit), keep));
  if (kind !== 'site' && kind !== 'parking' && rnd() < 0.55 * fit) tank(small, cx - Math.sign(x0 - cx || 1) * a2 * 0.58, top, cz - road * b2 * 0.5, rnd());
  if (kind !== 'site') for (let i = 0, m = Math.round(4 * fit * rnd()); i < m; i++) mast(small, x0 + (rnd() * 2 - 1) * hw * 0.8, top + h - 0.1, cz + (rnd() * 2 - 1) * b2 * 0.35, 4 + rnd() * 4);
  if (high > 40 && high < 92 && kind !== 'site' && rnd() < 0.2) radio(small, x0, top + h, cz, 9 + rnd() * 9, glows, place);
  if (kind === 'flats' || (kind === 'office' && own(83) < 0.4)) for (const p of parts) for (const e of edgesOf(p.pts, road)) if (e.road > 0.5 && p.y1 < level + 60 && p.y1 > level - 3) on(small, e, (t) => { for (let x = -e.len / 2 + 0.8; x < e.len / 2 - 0.5; x += 1.1 + rnd() * 1.6 / fit) { const k = rnd(); green(t, x, p.y1 + 0.2, -0.75, 0.5 + 0.35 * k, 0.9 + 1.5 * k * k, k, near); } });
  if (kind === 'site') crane(small, a * 0.45, y(net), 0, 24, seed * 6.28, glows, place);

  // ---- the walls: full height, then the floors one sees from the road
  const floorsOf = (p, lo, hi) => { const out = []; for (let k = Math.round((p.y0 - ground) / f.floor); k < Math.round((p.y1 - ground) / f.floor); k++) if (y(k) > lo && y(k) < hi) out.push(y(k)); return out; };
  for (const p of parts) for (const e of edgesOf(p.pts, road)) {
    const faces = e.road > 0.3, bare = plain && !faces; if (!faces && !near) continue; const from = Math.max(p.y0, level - 7), to = p.y1, bays = Math.max(1, Math.round(e.len / f.bay)), w = e.len / bays, L = e.len / 2; if (to < from + 1) continue;
    on(small, e, (s) => {
      if (bare) { // a side wall: pipes, a vent, a painting
        s.tube([[-L + 0.5, from, 0.12], [-L + 0.5, to, 0.12]], 0.08, METAL, 6, FACE.paint); if (rnd() < 0.5 * fit) { s.box(L - 1.5, from, 0, L - 0.9, to + 1.4, 0.5, METAL, FACE.paint); for (let q = from + 1; q < Math.min(to, level + 40); q += 2.4) s.box(L - 1.54, q, 0, L - 0.86, q + 0.07, 0.54, PALE, FACE.paint); }
        const tall = Math.min(e.len - 2, to - level - 3, 15); if (near && tall > 6 && rnd() < 0.4) picture(s, `mural${Math.floor(rnd() * MURAL_COUNT)}`, 0, to - 1.2 - tall / 2, 0.03, [1, 0, 0], tall * 506 / 450, tall, FACE.mural); else if (near) for (const q of floorsOf(p, level - 2, level + 24)) if (rnd() < 0.35 * fit) cooler(s, (rnd() - 0.5) * (e.len - 4), q + 0.4, 0);
        return;
      }
      const all = floorsOf(p, from - 0.1, 1e9), seen = floorsOf(p, level - 5, level + 30), each = (list, fn) => { for (const q of list) for (let i = 0; i < bays; i++) fn(q, -L + (i + 0.5) * w, rnd()); };
      if (kind === 'office') {
        for (let i = 0; i <= bays; i++) s.box(-L + i * w - 0.19, from, 0, -L + i * w + 0.19, to + (own(83) >= 0.4 ? 0.9 : 0), 0.3, tint, FACE.paint); for (const q of all) s.box(-L, q - 0.42, 0, L, q + 0.06, 0.16, shade(tint, 0.94), FACE.paint);
        if (near) each(seen, (q, x, r) => { s.box(x - w / 2 + 0.2, q + 0.86, 0, x + w / 2 - 0.2, q + 0.95, 0.16, trim, FACE.paint); if (r < 0.06 * fit) cooler(s, x, q + 0.12, 0); });
      } else if (kind === 'glass') { for (const q of all) s.box(-L, q + 0.02, 0, L, q + 0.13, 0.07, METAL, FACE.paint); if (faces && near) { const step = own(67) < 0.5 ? 1 : 2; for (let i = 0; i <= bays; i += step) s.box(-L + i * w - 0.035, from, 0, -L + i * w + 0.035, to, 0.3, shade(METAL, 0.9), FACE.paint); } }
      else if (kind === 'band') {
        for (const q of all) s.box(-L - 0.1, q - 0.16, 0, L + 0.1, q + 0.08, faces ? 0.5 : 0.2, trim, FACE.paint);
        if (near && faces && e.len > 3) for (const q of seen) { for (const k of [2.62, 2.88]) s.box(-L, q + k, 0.14, L, q + k + 0.04, 0.46, WHITE, FACE.paint); for (let x = -L + 0.7; x < L; x += 2.8) s.box(x - 0.03, q + 2.55, 0, x + 0.03, q + 3, 0.46, METAL, FACE.paint); }
      } else if (kind === 'flats') balconies(s, { L, w, bays, all, seen, faces, near, tint, trim, own, rnd, fit, floor: f.floor });
      else if (kind === 'tile') {
        for (const q of [to - 0.9, y(Math.round(n * 0.4))]) if (q > from && q < to) s.box(-L - 0.25, q, 0, L + 0.25, q + 0.4, 0.3, trim, FACE.paint);
        each(near ? seen : [], (q, x, r) => { s.box(x - 0.86, q + 0.78, 0, x + 0.86, q + 0.9, 0.22, trim, FACE.paint); s.box(x - 0.8, q + 2.65, 0, x + 0.8, q + 2.76, 0.14, trim, FACE.paint);
          if (r < 0.2 * fit) cooler(s, x, q + 0.06, 0); else if (r < 0.36 * fit) { const c = CLOTH[Math.floor(own(90) * 6)]; s.quad([x - 0.85, q + 2.15, 0.85], [x + 0.85, q + 2.15, 0.85], [x + 0.85, q + 2.75, 0.02], [x - 0.85, q + 2.75, 0.02], c, FACE.paint); s.quad([x + 0.85, q + 2.15, 0.85], [x - 0.85, q + 2.15, 0.85], [x - 0.85, q + 1.95, 0.85], [x + 0.85, q + 1.95, 0.85], c, FACE.paint); s.quad([x - 0.85, q + 1.95, 0.86], [x + 0.85, q + 1.95, 0.86], [x + 0.85, q + 2.15, 0.86], [x - 0.85, q + 2.15, 0.86], shade(c, 0.8), FACE.paint); }
          else if (r < 0.55 * fit) { for (const k of [0.95, 1.45, 1.75]) s.box(x - 0.85, q + k, 0.36, x + 0.85, q + k + 0.04, 0.4, DARK, FACE.paint); for (let k = -0.85; k < 0.9; k += 0.17) s.box(x + k - 0.012, q + 0.9, 0.36, x + k + 0.012, q + 1.78, 0.39, DARK, FACE.paint); s.box(x - 0.88, q + 0.86, 0, x + 0.88, q + 0.92, 0.42, trim, FACE.paint); if (r < 0.46 * fit) { pot(s, x - 0.45, q + 0.92, 0.2, r * 40); pot(s, x + 0.4, q + 0.92, 0.2, r * 70); } } });
      } else if (kind === 'brick') {
        const stone = [0.36, 0.33, 0.28]; for (let i = 0; i <= bays; i += 2) s.box(-L + i * w - 0.34, from, 0, -L + i * w + 0.34, to - 1.2, 0.34, tint, FACE.brick); for (const q of all) s.box(-L, q - 0.12, 0, L, q + 0.18, 0.24, stone, FACE.paint);
        each(near ? seen : [], (q, x, r) => { s.box(x - w * 0.36, q + 0.66, 0, x + w * 0.36, q + 0.8, 0.26, stone, FACE.paint); block(s, x, q + 3.4, 0.1, 0.3, 0.42, 0.24, stone); if (r < 0.14 * fit) cooler(s, x + 0.4, q + 0.84, 0.05); });
      } else if (kind === 'shops') {
        for (const q of all) s.box(-L, q - 0.1, 0, L, q + 0.1, 0.12, trim, FACE.paint); if (faces) for (const q of floorsOf(p, level - 5, level + 44)) { if (rnd() < 0.8) strip(s, 0, q + 2.86, e.len - 1.1, Math.floor(rnd() * STRIP_COUNT), 0.62); if (rnd() < 0.5) for (const x of [-L + 0.7, L - 0.7]) if (rnd() < 0.5) cooler(s, x, q + 0.1, 0.1); }
      } else if (kind === 'hotel') {
        for (let i = 0; i <= bays; i++) s.box(-L + i * w - 0.12, from, 0, -L + i * w + 0.12, to, faces ? 0.42 : 0.16, trim, FACE.paint); if (near) each(seen, (q, x) => { s.box(x - 0.55, q + 0.12, 0, x + 0.55, q + 0.22, 0.2, trim, FACE.paint); for (let k = 0; k < 4; k++) s.box(x - 0.5, q + 0.34 + k * 0.16, 0.12, x + 0.5, q + 0.37 + k * 0.16, 0.15, DARK, FACE.paint); });
      } else if (kind === 'parking') { for (const q of all) { s.box(-L - 0.1, q - 0.2, 0, L + 0.1, q + 0.2, 0.3, tint, FACE.paint); for (const k of [0.45, 0.75, 1.0]) s.box(-L, q + k, 0.18, L, q + k + 0.07, 0.24, METAL, FACE.paint); } for (let i = 0; i <= bays; i++) s.box(-L + i * w - 0.25, from, -0.1, -L + i * w + 0.25, to, 0.2, tint, FACE.paint); }
      else if (kind === 'site') { for (const q of all) for (let i = 0; i <= bays * 2; i++) block(s, -L + i * w / 2, q - 0.1, 0.12, 0.09, f.floor, 0.09, METAL); if (faces && near) { const wide = Math.min(e.len - 3, 14); picture(s, `board${Math.floor(own(61) * BOARD_COUNT)}`, 0, Math.min(to - 5, level + 14), 0.25, [1, 0, 0], wide, wide * 224 / 506, FACE.sign, [0.12, 0.12, 0.12]); } }
    });
  }
  if (!near) return;

  // ---- signs, stairs, what makes one house differ from the next
  const wall = edgesOf(parts[0].pts, road).reduce((x, e) => (e.road > x.road + 0.01 || (e.road > 0.99 && e.len > x.len) ? e : x)), W = wall.len / 2, tall0 = parts[0].y1, up = tall0 - level;
  on(small, wall, (s) => {
    const sign = kind === 'shops' ? 0.95 : kind === 'tile' || kind === 'band' || kind === 'brick' ? 0.6 : kind === 'site' || kind === 'parking' ? 0 : 0.35, out = kind === 'flats' ? 1.75 : kind === 'band' ? 0.6 : 0.4;
    if (up > 12) for (const e of [-1, 1]) if (rnd() < sign) { const tall = 6.5 + rnd() * 5; blade(s, e * (W - 0.7), Math.min(tall0 - tall / 2 - 1, level + 5 + tall / 2 + rnd() * 10), tall, Math.floor(rnd() * BLADE_COUNT), out); }
    if (kind === 'hotel' && up > 24) { const t = Math.min(up - 6, 20); blade(s, 0, tall0 - t / 2 - 1.5, t, 2, 0.5); }
    if (kind === 'glass' && up > 26 && rnd() < 0.5) { const t = Math.min(13, high * 0.2), wide = Math.min(wall.len - 1, t * 1.7), q = Math.min(tall0 - t, level + 13 + t / 2); s.box(-wide / 2 - 0.25, q - t / 2 - 0.25, 0, wide / 2 + 0.25, q + t / 2 + 0.25, 0.35, DARK, FACE.paint); picture(s, `board${Math.floor(own(61) * BOARD_COUNT)}`, 0, q, 0.36, [1, 0, 0], wide, t, FACE.screen); }
    if (['tile', 'brick', 'shops', 'office'].includes(kind) && rnd() < (kind === 'office' ? 0.25 : 0.55) * fit && wall.len > 10) { const k = Math.max(0, Math.floor((level - 4 - ground) / f.floor)), m = Math.min(Math.round((tall0 - ground) / f.floor), k + 9); stairs(s, rnd() < 0.5 ? -W + 0.8 : W - 4.5, 0.4, y(k), m - k, f.floor, own(77) < 0.35 ? RUST : own(77) < 0.7 ? [0.15, 0.19, 0.18] : METAL); }
    if (kind === 'parking') { const q = Math.min(tall0 - 3, level + 9); s.tube([[-W + 3, q, 0.3], [-W + 3, q, 0.7]], 2.3, [0.02, 0.1, 0.4], 28, FACE.paint); s.tube([[-W + 3, q, 0.7], [-W + 3, q, 0.72]], [2.3, 0], [0.05, 0.25, 1.1], 28, FACE.glow); for (const [x, yy, ww, hh] of [[-0.55, -1.3, 0.5, 2.6], [0.1, 0.9, 1, 0.42], [0.1, -0.2, 1, 0.42], [0.6, 0.05, 0.45, 1.1]]) block(s, -W + 3 + x, q + yy, 0.78, ww, hh, 0.08, [2, 2, 2], FACE.glow); }
  });
  if (parts.length === 1 && !['site', 'hotel', 'glass'].includes(kind) && !(kind === 'tile' && own(37) < 0.45) && top < level + 58 && rnd() < (kind === 'shops' ? 0.7 : 0.36)) billboard(small, a, top, road * (b - 0.9), road, Math.min(o.w - 1.2, 16), Math.floor(rnd() * BOARD_COUNT), rnd() < 0.3);
}

/** Balconies of a block of flats: slabs, one of four kinds of rail, walls between the neighbours, what people keep there. */
function balconies(s, { L, w, bays, all, seen, faces, near, tint, trim, own, rnd, fit, floor }) {
  if (!faces) { for (const q of all) s.box(-L, q - 0.09, 0, L, q + 0.09, 0.08, trim, FACE.paint); return; }
  const out = 1.45, kind = Math.floor(own(27) * 4), gaps = own(33) < 0.4, c = kind === 1 ? [0.16, 0.24, 0.26] : kind === 3 ? CLOTH[Math.floor(own(15) * 6)] : trim;
  for (const q of all) {
    for (let i = 0; i < bays; i++) {
      if (gaps && (i + Math.round(q / floor)) % 3 === 0) { if (near) s.box(-L + i * w + 0.4, q + 0.02, 0, -L + (i + 1) * w - 0.4, q + 0.1, 0.16, trim, FACE.paint); continue; }
      const x0 = -L + i * w + (gaps ? 0.12 : 0), x1 = -L + (i + 1) * w - (gaps ? 0.12 : 0); s.box(x0, q - 0.1, 0, x1, q + 0.1, out, tint, FACE.paint);
      if (kind === 2 && near && q > -1e9 && seen.includes(q)) { s.box(x0, q + 1.12, out - 0.07, x1, q + 1.18, out, DARK, FACE.paint); for (let x = x0 + 0.06; x < x1; x += 0.24) s.box(x - 0.016, q + 0.1, out - 0.05, x + 0.016, q + 1.12, out - 0.02, [0.09, 0.09, 0.095], FACE.paint); }
      else { s.box(x0, q + (kind === 1 ? 0.18 : 0.1), out - 0.08, x1, q + (kind === 0 ? 0.95 : 1.1), out, kind === 2 ? DARK : c, FACE.paint); if (kind !== 2) s.box(x0, q + 1.14, out - 0.1, x1, q + 1.19, out + 0.02, METAL, FACE.paint); }
      if (gaps) for (const x of [x0, x1]) s.box(x - 0.04, q + 0.1, 0, x + 0.04, q + 1.1, out, c, FACE.paint);
      if (near) s.box(x1 - 0.05, q + 0.1, 0, x1 + 0.05, q + floor - 0.1, out - 0.1, tint, FACE.paint);
    }
  }
  if (near) for (const q of seen) for (let i = 0; i < bays; i++) {
    if (gaps && (i + Math.round(q / floor)) % 3 === 0) continue; const x = -L + (i + 0.5) * w, r = rnd() / fit; if (r < 0.5) cooler(s, x + 1.7, q + 0.12, 0.05);
    if (r > 0.2 && r < 0.45) for (let k = 0; k < 3; k++) pot(s, x - 2 + k * 0.6 + rnd() * 0.3, q + 0.1, 1.05, rnd() * 9);
    if (r > 0.42 && r < 0.72) { s.tube([[x - 1.7, q + 2.15, 1.0], [x + 1.4, q + 2.15, 1.0]], 0.018, METAL, 4, FACE.paint); for (let k = x - 1.5; k < x + 1.2; k += 0.42 + rnd() * 0.3) { const l = 0.5 + rnd() * 0.6; block(s, k, q + 2.14 - l, 1.0, 0.36, l, 0.03, CLOTH[Math.floor(rnd() * 6)]); } }
    if (r > 0.72 && r < 0.84) { s.tube([[x - 1.9, q + 1.2, out], [x - 1.9, q + 1.5, out + 0.3]], 0.03, METAL, 4, FACE.paint); s.tube([[x - 1.9, q + 1.5, out + 0.3], [x - 1.9, q + 1.56, out + 0.42]], [0.06, 0.36], WHITE, 12, FACE.paint); }
  }
}
