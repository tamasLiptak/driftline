// The two fuel stations on the road over the summit. Below the top a lodge (house 4): field stone, dark boards, three steep gables with
// shingles over the pumps. Before the lake a farmhouse (house 5): deep roofs of thatch, ridges held down by crossed timber, paper windows.
// Called by stationHouses.js; the same axes.
import { YARD } from '../../track/stations.js';
import { SKIN, bush } from './stationParts.js';
import { downlight, lantern } from './stationHouses.js';

const ALONG = [0, 0, 1], IN = [-1, 0, 0], DARK = [0.035, 0.037, 0.042];
const { glow: GLOW, lit: LIT, wood: WOOD, post: POST, tile: TILE, metal: METAL, plaster: PLASTER, floor: FLOOR } = SKIN;
const SHINGLE = [0.115, 0.098, 0.085], BOARD = [0.2, 0.115, 0.06], STRAW = [0.25, 0.195, 0.115], MOSS = [0.12, 0.14, 0.055], PAPER = [1.7, 1.12, 0.6];
/** The same row of numbers for every wall that starts with this seed. */
export const dice = (seed) => { let k = seed * 7919 + 17; return () => (k = (k * 16807) % 2147483647) / 2147483647; };
const mix = (p, q, t) => p.map((v, i) => v + (q[i] - v) * t);

/** A wall of field stones on one side of a building: along z at x = at (out -1 or 1), or along x at z = at. */
export function rubble(s, along, at, out, a, b, y0, y1, seed) {
  const rnd = dice(seed); for (let y = y0; y < y1 - 0.05;) {
    const h = Math.min(y1 - y, 0.2 + rnd() * 0.16); for (let q = a; q < b - 0.02;) {
      const w = Math.min(b - q, 0.3 + rnd() * 0.5), d = at + out * (0.04 + rnd() * 0.07), v = 0.2 + rnd() * 0.17, c = [v * (1 + rnd() * 0.08), v, v * (0.88 + rnd() * 0.1)], lo = Math.min(at, d), hi = Math.max(at, d);
      if (along === 'z') s.box(lo, y + 0.012, q + 0.012, hi, y + h, q + w, c, FLOOR); else s.box(q + 0.012, y + 0.012, lo, q + w, y + h, hi, c, FLOOR); q += w;
    } y += h;
  }
}
/** A stone chimney with a slab on short feet. */
export function chimney(s, x, z, y0, y1) { s.box(x - 0.42, y0, z - 0.42, x + 0.42, y1, z + 0.42, [0.2, 0.195, 0.18], FLOOR); for (const e of [-1, 1]) { rubble(s, 'z', x + e * 0.42, e, z - 0.46, z + 0.46, y0, y1, 5 + e); rubble(s, 'x', z + e * 0.42, e, x - 0.46, x + 0.46, y0, y1, 9 + e); } for (const a of [-1, 1]) for (const b of [-1, 1]) s.box(x + a * 0.36 - 0.07, y1, z + b * 0.36 - 0.07, x + a * 0.36 + 0.07, y1 + 0.22, z + b * 0.36 + 0.07, DARK, FLOOR); s.box(x - 0.6, y1 + 0.22, z - 0.6, x + 0.6, y1 + 0.31, z + 0.6, [0.25, 0.245, 0.23], FLOOR); }

/** A gable roof along z from -w to w: eaves at x e0 and e1 and height y0, ridge above `mid`. */
export function shingled(s, { e0, e1, mid, y0, ridge, w, beam }) {
  const up = 0.15; for (const e of [e0, e1]) {
    const k = e < mid ? -1 : 1, a = [e, y0 + up, k * w], b = [e, y0 + up, -k * w], c = [mid, ridge + up, -k * w], d = [mid, ridge + up, k * w]; s.quad(a, b, c, d, SHINGLE, TILE); s.quad([b[0], y0, b[2]], [a[0], y0, a[2]], [mid, ridge, a[2]], [mid, ridge, b[2]], BOARD.map((v) => v * 1.3), WOOD); s.box(e - 0.03, y0 - 0.12, -w, e + 0.03, y0 + up, w, beam, WOOD);
    for (const z of [-w, w]) s.beam([e, y0 + 0.0, z], [mid, ridge + 0.0, z], 0.09, 0.36, beam, WOOD); // boards along the verge
    for (const t of [0.14, 0.2]) { const p = mix(a, d, t), q = mix(b, c, t); s.tube([[p[0], p[1] + 0.17, p[2] * 0.96], [q[0], q[1] + 0.17, q[2] * 0.96]], 0.028, DARK, 6, METAL); } const n = Math.max(2, Math.round(w / 1.2)); for (let i = 0; i <= n; i++) { const p = mix(mix(a, d, 0.12), mix(b, c, 0.12), 0.02 + 0.96 * i / n), q = mix(mix(a, d, 0.22), mix(b, c, 0.22), 0.02 + 0.96 * i / n); s.beam([p[0], p[1] + 0.05, p[2]], [q[0], q[1] + 0.22, q[2]], 0.03, 0.05, DARK, METAL); } // keeps the snow up there
    s.tube([[e + k * 0.08, y0 + 0.02, -w], [e + k * 0.08, y0 + 0.02, w]], 0.075, [0.24, 0.13, 0.07], 8, METAL);
  }
  s.beam([mid, ridge + up + 0.05, -w - 0.05], [mid, ridge + up + 0.05, w + 0.05], 0.5, 0.09, SHINGLE.map((v) => v * 1.25), WOOD);
}
/** The same as a roof of thatch, 0.55 m thick, a little hollow; bundles and crossed timber along the ridge. */
export function thatched(s, { e0, e1, mid, y0, ridge, w, beam }) {
  const T = 0.55, N = 6, M = Math.max(3, Math.round(w / 1.6)), rnd = dice(Math.round(w * 10)); for (const e of [e0, e1]) {
    const k = e < mid ? -1 : 1, at = (t, z) => [e + (mid - e) * t, y0 + T + (ridge - y0) * (t - 0.16 * Math.sin(t * Math.PI) * (1 - t)), z];
    for (let i = 0; i < M; i++) for (let j = 0; j < N; j++) { const z0 = k * (w - 2 * w * i / M), z1 = k * (w - 2 * w * (i + 1) / M), t0 = j / N, t1 = (j + 1) / N, m = rnd(), c = mix(STRAW, MOSS, 0.75 * m * m * (1 - t0 * 0.6)).map((v) => v * (0.88 + 0.24 * rnd())), l = Math.hypot(mid - e, ridge - y0); s.quad(at(t0, z0), at(t0, z1), at(t1, z1), at(t1, z0), c, POST, [z0, l * t0, z1, l * t0, z1, l * t1, z0, l * t1]); }
    for (let i = 0; i < 4; i++) { const h = T / 4, o = -k * i * 0.045; s.quad([e - o, y0 + h * i, k * w], [e - o, y0 + h * i, -k * w], [e - o, y0 + h * (i + 1), -k * w], [e - o, y0 + h * (i + 1), k * w], STRAW.map((v) => v * (i % 2 ? 0.62 : 0.86)), WOOD); } // the cut edge in layers
    s.quad([e, y0, -k * w], [e, y0, k * w], [mid, ridge, k * w], [mid, ridge, -k * w], STRAW.map((v) => v * 0.5), POST);
    for (const z of [-1, 1]) for (let j = 0; j < N; j++) { const p = at(j / N, z * w), q = at((j + 1) / N, z * w), P = [p[0], y0 + (ridge - y0) * j / N, z * w], Q = [q[0], y0 + (ridge - y0) * (j + 1) / N, z * w], c = STRAW.map((v) => v * 0.7); if (z * k > 0) s.quad(Q, P, p, q, c, WOOD); else s.quad(P, Q, q, p, c, WOOD); }
  }
  const y = ridge + T; for (const [x, h, r] of [[-0.3, -0.12, 0.22], [0.3, -0.12, 0.22], [0, 0.08, 0.27]]) s.tube([[mid + x, y + h, -w - 0.12], [mid + x, y + h, w + 0.12]], r, STRAW.map((v) => v * 0.9), 9, POST);
  const n = Math.max(2, Math.round(w / 0.9)); for (let i = 0; i <= n; i++) { const z = -w + 0.4 + (2 * w - 0.8) * i / n, d = (e) => Math.min(1.05, Math.abs(e - mid) * 0.3), f = (ridge - y0) / Math.abs(e0 - mid); for (const k of [-1, 1]) s.beam([mid + k * d(e0), y - d(e0) * f * 0.93 + 0.12, z], [mid - k * 0.34, y + 0.85, z + k * 0.07], 0.12, 0.12, beam, WOOD); } s.beam([mid, y + 0.42, -w - 0.3], [mid, y + 0.42, w + 0.3], 0.16, 0.16, beam, WOOD);
}
/** A triangle of boards in a gable at z, seen from +z (out 1) or -z. */
const gable = (s, x0, x1, y0, mid, y1, z, out, c, skin = WOOD) => { const [a, b] = out > 0 ? [x0, x1] : [x1, x0]; s.quad([a, y0, z], [b, y0, z], [mid, y1, z], [mid, y1, z], c, skin); };
/** A window with a lit pane, bars and shutters; on a wall that looks along -x, or turned by the caller. */
export function windowOf(s, x, y, z, w, h, frame, shutter = null, light = PAPER) {
  s.box(x - 0.05, y - h / 2 - 0.08, z - w / 2 - 0.08, x + 0.02, y + h / 2 + 0.08, z + w / 2 + 0.08, frame, WOOD); s.quad([x - 0.055, y - h / 2, z - w / 2], [x - 0.055, y - h / 2, z + w / 2], [x - 0.055, y + h / 2, z + w / 2], [x - 0.055, y + h / 2, z - w / 2], light, GLOW);
  const n = Math.max(2, Math.round(w / 0.42)), m = Math.max(2, Math.round(h / 0.46)); for (let i = 1; i < n; i++) s.box(x - 0.08, y - h / 2, z - w / 2 + w * i / n - 0.016, x - 0.05, y + h / 2, z - w / 2 + w * i / n + 0.016, frame, WOOD); for (let i = 1; i < m; i++) s.box(x - 0.08, y - h / 2 + h * i / m - 0.016, z - w / 2, x - 0.05, y - h / 2 + h * i / m + 0.016, z + w / 2, frame, WOOD);
  if (shutter) for (const e of [-1, 1]) { const q = z + e * (w / 2 + 0.08 + w * 0.24); s.box(x - 0.06, y - h / 2 - 0.05, q - w * 0.23, x, y + h / 2 + 0.05, q + w * 0.23, shutter, WOOD); for (const t of [-0.3, 0.3]) s.box(x - 0.085, y + h * t - 0.05, q - w * 0.22, x - 0.06, y + h * t + 0.05, q + w * 0.22, shutter.map((v) => v * 0.7), WOOD); }
}
/** A box with flowers under a window. */
export function flowers(s, x, y, z, w, seed) { const rnd = dice(seed); s.box(x - 0.3, y, z - w / 2, x - 0.02, y + 0.2, z + w / 2, BOARD, WOOD); for (let i = 0; i < w * 9; i++) { const q = z - w / 2 + 0.06 + rnd() * (w - 0.12), p = x - 0.16 + (rnd() - 0.5) * 0.26, h = y + 0.2 + rnd() * 0.2, r = 0.05 + rnd() * 0.05; s.box(p - r, h - 0.1, q - r, p + r, h, q + r, [0.05, 0.12, 0.035]); if (i % 3) s.box(p - r * 0.7, h - 0.01, q - r * 0.7, p + r * 0.7, h + 0.05, q + r * 0.7, [[0.62, 0.05, 0.05], [0.66, 0.2, 0.3], [0.7, 0.62, 0.5]][i % 3 + (i % 5 === 0 ? 0 : -1)]); } }
/** Split logs under a small roof, along x at a wall that looks along z. */
export function logs(s, x0, x1, z, out, seed) { const rnd = dice(seed); for (let y = 0.14; y < 1.5; y += 0.17) for (let x = x0; x < x1; x += 0.18) { const v = 0.7 + rnd() * 0.5, c = [0.36 * v, 0.23 * v, 0.12 * v], a = z + out * 0.06, b = z + out * (0.5 + rnd() * 0.07); s.tube([[x, y, Math.min(a, b)], [x, y, Math.max(a, b)]], [0.078, 0.078], [0.16, 0.1, 0.06], 6, WOOD); const f = b + out * 0.004, k = 0.075; if (out > 0) s.quad([x - k, y - k * 0.6, f], [x + k, y - k * 0.6, f], [x + k * 0.6, y + k, f], [x - k * 0.6, y + k, f], c, POST); else s.quad([x + k, y - k * 0.6, f], [x - k, y - k * 0.6, f], [x - k * 0.6, y + k, f], [x + k * 0.6, y + k, f], c, POST); } for (const x of [x0 - 0.16, x1 + 0.06]) s.box(x, 0, z + (out > 0 ? 0.05 : -0.6), x + 0.1, 1.72, z + (out > 0 ? 0.6 : -0.05), BOARD, WOOD); s.beam([x0 - 0.3, 1.78, z + out * 0.36], [x1 + 0.3, 1.78, z + out * 0.36], 0.8, 0.06, SHINGLE, WOOD); }
/** The plate with the brand (`edge`) or the shop (`fascia`): half length, half height. */
function plate(s, name, x, y, hw, hh, from, to, light, beam) { s.box(x, y - hh - 0.1, -hw - 0.12, x + 0.14, y + hh + 0.1, hw + 0.12, beam, WOOD); const [u0, v0, u1, , , v1] = s.at(name), a = u0 + (u1 - u0) * from, b = u0 + (u1 - u0) * to; s.quad([x - 0.012, y - hh, -hw], [x - 0.012, y - hh, hw], [x - 0.012, y + hh, hw], [x - 0.012, y + hh, -hw], light, LIT, [a, v0, b, v0, b, v1, a, v1]); }
/** A lamp of iron on a chain. */
const hanging = (s, x, y, z, top, c) => { s.tube([[x, y, z], [x, top, z]], 0.014, DARK, 4); s.tube([[x, y - 0.3, z], [x, y - 0.12, z], [x, y, z]], [0.34, 0.2, 0.05], DARK, 12, METAL); s.tube([[x, y - 0.37, z], [x, y - 0.35, z], [x, y - 0.27, z]], [0.05, 0.13, 0.1], c, 10, GLOW); };

// ---- roofs over the pumps
export function lodgeCanopy(s, L) {
  const { hu, hl, high } = YARD.canopy, w = hu / 3 + 0.12, y0 = high + 0.22, ridge = high + 3.75, x1 = hl + 0.55;
  for (const [i, zc] of [[0, -hu * 2 / 3], [1, 0], [2, hu * 2 / 3]]) {
    s.place(0, 0, zc, Math.PI / 2, (t) => shingled(t, { e0: -w, e1: w, mid: 0, y0, ridge, w: x1, beam: L.beam }));
    for (const x of [-hl + 0.1, -3.6, 0, 3.6, hl - 0.1]) { // trusses: tie, king post, struts
      const f = Math.abs(x) > hl - 1; s.box(x - 0.12, high - 0.14, zc - w + 0.15, x + 0.12, high + 0.2, zc + w - 0.15, L.beam, WOOD); s.box(x - 0.1, high + 0.2, zc - 0.12, x + 0.1, ridge - 0.1, zc + 0.12, L.beam, WOOD); for (const e of [-1, 1]) { s.beam([x, high + 0.3, zc + e * 0.1], [x, y0 + (ridge - y0) * 0.5, zc + e * w * 0.48], 0.16, 0.18, L.beam, WOOD); s.beam([x, y0 - 0.02, zc + e * (w - 0.1)], [x, ridge - 0.16, zc], 0.16, 0.24, L.beam, WOOD); }
      if (f) s.place(x, 0, zc, Math.PI / 2, (t) => { for (const o of [-1, 1]) gable(t, -w * 0.52, w * 0.52, y0 + (ridge - y0) * 0.48, 0, ridge - 0.05, o * 0.03, o, BOARD); });
    }
    for (const x of [-5.6, 0.01, 5.6]) for (const z of [-2.9, 2.9]) hanging(s, x, high + 0.06, zc + z, high + 1.6, L.lamp); for (const x of [-6, -1.9, 1.9, 6]) downlight(s, x, high - 0.13, zc, L.lamp, 0.6);
  }
  for (const x of [-hl + 0.1, hl - 0.1, -3.6, 3.6]) s.box(x - 0.17, high - 0.36, -hu + 0.1, x + 0.17, high - 0.1, hu - 0.1, L.beam, WOOD); s.box(-hl + 0.1, high + 0.0, -hu, hl - 0.1, high + 0.1, -hu + 0.12, L.beam, WOOD);
  plate(s, 'edge', -x1 - 0.2, high + 0.62, 4.1, 0.46, 0.06, 0.26, [0.72, 0.7, 0.64], L.beam);
}
export function farmCanopy(s, L) {
  const { hu, hl, high } = YARD.canopy, e = hl + 0.4, y0 = high + 0.1, ridge = high + 5.1, w = hu + 0.35, up = (x) => y0 + (ridge - y0) * (1 - Math.abs(x) / e); thatched(s, { e0: -e, e1: e, mid: 0, y0, ridge, w, beam: L.beam });
  for (const x of [-3.6, 3.6]) s.box(x - 0.18, high - 0.32, -hu + 0.2, x + 0.18, high + 0.06, hu - 0.2, L.beam, WOOD); for (const x of [-hl + 0.3, hl - 0.3]) s.box(x - 0.14, high - 0.18, -hu + 0.2, x + 0.14, high + 0.1, hu - 0.2, L.beam, WOOD);
  for (let i = 0; i <= 6; i++) { const z = -hu + 0.4 + (2 * hu - 0.8) * i / 6; s.box(-hl + 0.1, high - 0.12, z - 0.14, hl - 0.1, high + 0.18, z + 0.14, L.beam, WOOD); s.box(-4.4, high + 2.0, z - 0.1, 4.4, high + 2.22, z + 0.1, L.beam, WOOD); for (const k of [-1, 1]) s.beam([k * (hl - 0.1), up(hl) + 0.0, z], [0, ridge - 0.18, z], 0.2, 0.24, L.beam, WOOD); } // poles bound to a steep A
  for (const k of [-1, 1]) for (const t of [0.25, 0.5, 0.75]) s.tube([[k * e * (1 - t), y0 + (ridge - y0) * t - 0.1, -hu], [k * e * (1 - t), y0 + (ridge - y0) * t - 0.1, hu]], 0.09, L.beam, 6, WOOD);
  for (const o of [-1, 1]) { gable(s, -4.6, 4.6, high + 2.2, 0, ridge - 0.25, o * (hu - 0.1), o, L.wall, PLASTER); s.place(0, 0, o * (hu - 0.1), o > 0 ? Math.PI / 2 : -Math.PI / 2, (t) => windowOf(t, -0.04, high + 3.0, 0, 1.7, 0.95, L.beam)); }
  for (const x of [-6, -1.9, 1.9, 6]) for (let z = -15.4; z < 16; z += 6.17) lantern(s, x, high - 0.42, z, 0.26, 0.5, [3.4, 1.9, 0.85]); for (let z = -17; z <= 17.1; z += 3.4) if (Math.abs(z) > 5) lantern(s, -e + 0.25, high - 0.68, z, 0.18, 0.42, [2.7, 1.05, 0.42]);
  plate(s, 'edge', -e - 0.16, high + 0.36, 4.1, 0.46, 0.06, 0.26, [0.72, 0.68, 0.58], L.beam);
}

// ---- shops; f the front behind the porch, g the height of the hall
/** Boards or plaster on stone around the three closed sides. */
function shell(s, L, f, g, skin, wall) { const { hu, hl } = YARD.shop, h = g + 0.5; s.box(hl - 0.2, -0.3, -hu, hl, h, hu, wall, skin); for (const z of [-hu, hu - 0.2]) s.box(f, -0.3, z, hl, h, z + 0.2, wall, skin); s.box(f, g + 0.12, -hu, hl, h, hu, wall, skin); for (const o of [-1, 1]) rubble(s, 'x', o * hu, o, f, hl, 0, 1.0, 31 + o); rubble(s, 'z', hl, 1, -hu, hu, 0, 0.8, 37); for (const o of [-1, 1]) for (const x of [f + 0.12, hl - 0.12]) s.box(x - 0.13, 0, o * hu - 0.13, x + 0.13, g + 0.5, o * hu + 0.13, L.beam, WOOD); }
/** The row of posts that carries the eave, on stones. */
function porch(s, L, x, y, hu, every) { for (let z = -hu; z <= hu + 0.01; z += every) { s.box(x - 0.1, 0.24, z - 0.1, x + 0.1, y, z + 0.1, L.beam, WOOD); s.box(x - 0.2, 0, z - 0.2, x + 0.2, 0.26, z + 0.2, [0.27, 0.265, 0.25], FLOOR); for (const e of [-1, 1]) if (Math.abs(z + e * 0.7) < hu) s.beam([x, y - 0.75, z], [x, y - 0.08, z + e * 0.7], 0.09, 0.1, L.beam, WOOD); } s.box(x - 0.1, y - 0.14, -hu - 0.2, x + 0.1, y + 0.08, hu + 0.2, L.beam, WOOD); }

export function lodgeShop(s, glass, L, f, g) {
  const { hu, hl } = YARD.shop, e0 = -hl - 1.5, e1 = hl + 0.7, mid = 0.2, y0 = g + 0.42, ridge = g + 4.3, w = hu + 0.9, slope = (x) => y0 + (ridge - y0) * (x < mid ? (x - e0) / (mid - e0) : (e1 - x) / (e1 - mid)); shell(s, L, f, g, WOOD, BOARD); shingled(s, { e0, e1, mid, y0, ridge, w, beam: L.beam });
  for (const o of [-1, 1]) { gable(s, f, hl, g + 0.45, mid, ridge - 0.2, o * hu, o, BOARD); s.place(mid, 0, o * hu, o > 0 ? Math.PI / 2 : -Math.PI / 2, (t) => { windowOf(t, -0.04, g + 1.5, 0, 1.3, 1.1, L.beam, L.second); flowers(t, -0.04, g + 0.68, 0, 1.5, 3 + o); for (const z of [-2.7, 2.7]) windowOf(t, -0.04, 1.85, z, 1.1, 1.0, L.beam, L.second); }); }
  porch(s, L, e0 + 0.44, y0 + 0.04, hu, 2.6); for (let z = -w + 0.4; z < w; z += 0.8) s.beam([e0 + 0.1, y0 - 0.1, z], [f + 0.2, slope(f) - 0.14, z], 0.09, 0.14, L.beam, WOOD);
  // The gable over the door, with a balcony and the name of the shop.
  const b = 3.9, top = g + 4.0, face = -hl - 0.35; s.place(0, 0, 2.4, 0, (t) => {
    t.place(-2.2, 0, 0, Math.PI / 2, (q) => shingled(q, { e0: -b - 0.5, e1: b + 0.5, mid: 0, y0: g + 1.15, ridge: top + 0.5, w: 3.9, beam: L.beam }));
    t.box(face, g + 0.7, -b, face + 3.4, g + 1.6, b, BOARD, WOOD); t.place(face, 0, 0, -Math.PI / 2, (q) => gable(q, -b, b, g + 1.58, 0, top + 0.35, -0.001, -1, BOARD)); t.place(face, 0, 0, -Math.PI / 2, (q) => gable(q, -b, b, g + 1.58, 0, top + 0.35, 0.001, 1, BOARD));
    windowOf(t, face, g + 2.35, 0, 1.6, 1.25, L.beam, L.second); for (const z of [-2.4, 2.4]) windowOf(t, face, g + 2.0, z, 0.7, 0.7, L.beam); flowers(t, face - 0.06, g + 1.42, 0, 2.4, 11);
  });
  s.place(0, 0, 2.4, 0, (t) => plate(t, 'fascia', face - 0.2, g + 1.0, 3.7, 0.34, 0.341, 0.659, [0.92, 0.88, 0.78], L.beam));
  chimney(s, 2.4, -8.2, slope(2.4) - 0.6, ridge + 0.9); logs(s, 0.6, 4.4, -hu, -1, 21); for (let z = -hu + 1.3; z < hu; z += 5.2) hanging(s, e0 + 0.9, g - 0.06, z, y0 + 0.2, L.lamp);
  for (const [z, c] of [[-10.6, [0.5, 0.06, 0.04]], [-10.1, [0.05, 0.14, 0.4]], [-9.6, [0.55, 0.4, 0.05]]]) for (const k of [0, 0.13]) { s.beam([f - 0.42, 0.05, z + k], [f - 0.16, 1.75, z + k], 0.075, 0.025, c); s.beam([f - 0.16, 1.75, z + k], [f - 0.2, 1.9, z + k], 0.07, 0.02, c); } // skis by the wall
}
export function farmShop(s, glass, L, f, g) {
  const { hu, hl } = YARD.shop, e0 = -hl - 1.4, e1 = hl + 0.9, mid = 0.1, y0 = g + 0.28, ridge = g + 6.4, w = hu + 0.9; shell(s, L, f, g, PLASTER, L.wall); thatched(s, { e0, e1, mid, y0, ridge, w, beam: L.beam });
  for (const o of [-1, 1]) { const z = o * (hu + 0.01); gable(s, f, hl, g + 0.45, mid, ridge - 0.3, z, o, L.wall, PLASTER); s.place(mid, 0, z, o > 0 ? Math.PI / 2 : -Math.PI / 2, (t) => { for (const [y, n, h] of [[g + 1.35, 3, 1.0], [g + 3.3, 1, 1.0]]) for (let i = 0; i < n; i++) windowOf(t, -0.05, y, (i - (n - 1) / 2) * 1.75, 1.4, h, L.beam); for (const [y, r] of [[g + 0.5, 4.9], [g + 2.4, 3.4], [g + 4.2, 1.9]]) t.box(-0.12, y - 0.11, -r, 0.03, y + 0.11, r, L.beam, WOOD); for (const e of [-1, 1]) windowOf(t, -0.05, 1.9, e * 2.6, 1.5, 0.9, L.beam); }); }
  porch(s, L, e0 + 0.5, y0 + 0.02, hu, 3.25); plate(s, 'fascia', f - 0.62, g + 0.02, 4.4, 0.4, 0.341, 0.659, [0.85, 0.8, 0.7], L.beam); for (let z = -hu + 1.6; z < hu; z += 3.25) lantern(s, e0 + 0.5, g - 0.75, z, 0.2, 0.46, [2.8, 1.2, 0.5]);
  for (let k = 0; k < 6; k++) { const z = 1.0 + k * 0.62; s.quad([f - 0.3, 1.62, z + 0.03], [f - 0.3 + 0.04 * (k % 2), 1.62, z + 0.58], [f - 0.3, 2.3, z + 0.58], [f - 0.3, 2.3, z + 0.03], [0.02, 0.09, 0.1], PLASTER); } s.beam([f - 0.3, 2.32, 0.8], [f - 0.3, 2.32, 4.9], 0.04, 0.04, [0.3, 0.2, 0.09], WOOD);
  // Maize and radish dry under the eave; a rowing boat rests on trestles beside the house; reed in bundles.
  const rnd = dice(4); for (let z = -hu + 0.6; z < -1.4; z += 0.26) { const c = Math.floor(z * 2) % 3 ? [0.62, 0.34, 0.04] : [0.6, 0.57, 0.47], h = 0.3 + rnd() * 0.16; s.tube([[f - 0.5, 2.62 - h, z], [f - 0.5, 2.62 - h * 0.6, z], [f - 0.5, 2.62, z]], [0.02, 0.055, 0.035], c, 6); } s.beam([f - 0.5, 2.64, -hu + 0.4], [f - 0.5, 2.64, -1.3], 0.05, 0.05, L.beam, WOOD);
  s.place(2.0, 0, -hu - 1.05, Math.PI / 2, (t) => boat(t, 0.62)); logs(s, 1.0, 4.4, hu, 1, 8); for (const x of [-3.9, -3.3]) s.tube([[x, 0, hu + 0.4], [x, 0.9, hu + 0.36], [x, 1.7, hu + 0.3], [x, 2.1, hu + 0.28]], [0.24, 0.15, 0.2, 0.3], STRAW.map((v) => v * 1.2), 9, POST);
}
/** A small rowing boat along z, its keel at y. */
export function boat(s, y = 0, colour = [0.05, 0.2, 0.2]) {
  const N = 12, half = 1.9, at = (i) => { const t = i / N * 2 - 1; return [t * half, 0.62 * Math.sqrt(Math.max(0, 1 - Math.abs(t) ** 2.6)), y + 0.05 + 0.12 * t * t, y + 0.46 + 0.16 * t * t]; };
  for (let i = 0; i < N; i++) { const [z0, w0, k0, r0] = at(i), [z1, w1, k1, r1] = at(i + 1); for (const e of [-1, 1]) { const q = (a, b, c, d, col) => (e < 0 ? s.quad(a, b, c, d, col, WOOD) : s.quad(b, a, d, c, col, WOOD)); q([e * w0 * 0.55, k0, z0], [e * w1 * 0.55, k1, z1], [e * w1, r1, z1], [e * w0, r0, z0], colour); q([e * w1 * 0.96, r1, z1], [e * w0 * 0.96, r0, z0], [e * w0 * 0.5, k0 + 0.05, z0], [e * w1 * 0.5, k1 + 0.05, z1], [0.3, 0.19, 0.1]); s.beam([e * w0, r0, z0], [e * w1, r1, z1], 0.06, 0.05, [0.34, 0.22, 0.12], WOOD); } s.quad([-w0 * 0.55, k0 + 0.05, z0], [-w1 * 0.55, k1 + 0.05, z1], [w1 * 0.55, k1 + 0.05, z1], [w0 * 0.55, k0 + 0.05, z0], [0.26, 0.17, 0.09], WOOD); }
  for (const z of [-0.8, 0.45]) s.box(-0.56, y + 0.34, z - 0.12, 0.56, y + 0.38, z + 0.12, [0.32, 0.21, 0.11], WOOD); if (y > 0.3) for (const z of [-0.9, 0.9]) { s.box(-0.6, y - 0.02, z - 0.05, 0.6, y + 0.08, z + 0.05, BOARD, WOOD); for (const e of [-1, 1]) s.beam([e * 0.5, y, z], [e * 0.68, 0, z], 0.07, 0.07, BOARD, WOOD); }
}

/** The roof of the garage, and stone and timber before its walls. */
export function garageRoof(s, L, i, f, g, high) {
  const { hu, hl } = YARD.garage, o = { e0: f - 0.85, e1: hl + 0.6, mid: 0, y0: high - 0.1, ridge: high + (i === 4 ? 3.1 : 4.4), w: hu + 0.6, beam: L.beam }; (i === 4 ? shingled : thatched)(s, o);
  for (const k of [-1, 1]) { gable(s, f, hl, high - 0.02, 0, o.ridge - 0.25, k * hu, k, i === 4 ? BOARD : L.wall, i === 4 ? WOOD : PLASTER); rubble(s, 'x', k * hu, k, f, hl, 0, 1.0, 51 + k); s.place(0, 0, k * hu, k > 0 ? Math.PI / 2 : -Math.PI / 2, (t) => windowOf(t, -0.04, high + 1.0, 0, 1.3, 1.0, L.beam, i === 4 ? L.second : null)); }
  for (const z of [-hu + 0.1, -3.1, 3.1, hu - 0.1]) { s.box(f - 0.09, 0.5, z - 0.15, f + 0.1, g + 0.7, z + 0.15, L.beam, WOOD); s.box(f - 0.16, 0, z - 0.24, f + 0.1, 0.55, z + 0.24, [0.27, 0.265, 0.25], FLOOR); } s.box(f - 0.1, g - 0.1, -hu, f + 0.1, g + 0.2, hu, L.beam, WOOD); if (i === 4) s.box(f - 0.03, g + 0.2, -hu, f, high, hu, BOARD, WOOD);
}
/** What the tall sign wears: a small roof, a foot of stone, plants. */
export function mastRoof(s, L, i) {
  s.box(-2.3, 14.45, -0.16, 2.3, 14.7, 0.16, L.beam, WOOD); s.place(0, 0, 0, Math.PI / 2, (t) => (i === 4 ? shingled : thatched)(t, { e0: -0.85, e1: 0.85, mid: 0, y0: 14.7, ridge: 15.6, w: 2.5, beam: L.beam })); for (const x of [-0.95, 0.95]) for (const e of [-1, 1]) s.beam([x, 13.9, 0], [x + e * 0.0, 14.5, e * 0.7], 0.1, 0.1, L.beam, WOOD);
  s.box(-1.25, -0.2, -0.55, 1.25, 1.0, 0.55, [0.2, 0.195, 0.18], FLOOR); for (const e of [-1, 1]) { rubble(s, 'x', e * 0.55, e, -1.3, 1.3, 0, 1.0, 61 + e); rubble(s, 'z', e * 1.25, e, -0.58, 0.58, 0, 1.0, 65 + e); bush(s, e * 0.7, 0, [0.4, 1.35, 0.4], 3 + e); }
  if (i === 5) for (const x of [-2.1, 2.1]) for (const y of [13.2, 9.7]) lantern(s, x, y, 0, 0.24, 0.6, [2.8, 1.2, 0.5]);
}
