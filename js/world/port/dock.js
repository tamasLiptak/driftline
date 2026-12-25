// The dry dock hall over the road: one long roof over two bays. The road runs through the first; in the second a submarine stands
// on its keel blocks, open at the side, with scaffold, work lamps, benches and the people who mend it.
// Local axes: x along the road the way it is driven, z from the road toward the dock, middle of the hall at 0. h: plan.hall.
import { Steel } from './build.js';
import { SKIN } from './materials.js';
import { markShape } from './brands.js';
import { person } from './meet.js';
import { dish } from './vehicles.js';

const IRON = [0.1, 0.13, 0.14], SHEET = [0.2, 0.23, 0.24], DARK = [0.03, 0.032, 0.036], YELLOW = [0.62, 0.36, 0.02], GREY = [0.24, 0.25, 0.25], STONE = [0.2, 0.19, 0.17], WOOD = [0.2, 0.13, 0.07], RED = [0.3, 0.03, 0.02], BLUE = [0.03, 0.1, 0.2], BRONZE = [0.5, 0.27, 0.09];
/** Rise of the roof from the eave to the ridge, m, and how far it reaches over the walls. */
export const ROOF = { rise: 3.4, over: 0.8 };
/** The submarine: from, to, height of its axis, radius; the hole in its side: from, to, lowest and highest angle (0 = toward the road). */
export const SUB = { from: -34, to: 35, y: 5.5, r: 4.1, hole: { from: 1, to: 11, low: -0.6, high: 0.58 }, sail: [-17, -7.5, 3.2] };
const HI_VIS = [0.55, 0.17, 0.02], OVERALL = [0.03, 0.06, 0.13], LEATHER = [0.16, 0.1, 0.05];

/** Radius of the hull at x: a blunt bow, a long even middle, a tail that runs out to the screw. */
export function hullRadius(x) {
  const bow = (x - SUB.from) / 9.5, tail = (x - 12) / (SUB.to - 12);
  if (bow < 1) return SUB.r * Math.sqrt(Math.max(0, 1 - (1 - Math.max(0, bow)) ** 2.3));
  return tail > 0 ? SUB.r * (1 - 0.9 * Math.min(1, tail) ** 1.75) : SUB.r;
}

/** Part of the hull between the angles a0 and a1; a: 0 toward the road, up at a quarter turn. inside: seen from within. */
function shell(s, zc, xs, a0, a1, n, color, { dr = 0, inside = false, skip = null, skin = SKIN.paint } = {}) {
  const k = s.pos.length / 3, f = inside ? -1 : 1;
  for (const x of xs) {
    const r = Math.max(0.03, hullRadius(x) + dr), slope = (hullRadius(x + 0.05) - hullRadius(x - 0.05)) / 0.1, l = Math.hypot(1, Math.min(6, Math.max(-6, slope)));
    for (let j = 0; j <= n; j++) { const a = a0 + (a1 - a0) * j / n, c = Math.cos(a), u = Math.sin(a); s.pos.push(x, SUB.y + u * r, zc - c * r); s.nrm.push(-f * Math.min(6, Math.max(-6, slope)) / l, f * u / l, -f * c / l); s.uv.push(x, a * SUB.r); s.col.push(...color); s.skin.push(skin); }
  }
  for (let i = 0; i < xs.length - 1; i++) { if (skip?.(xs[i], xs[i + 1])) continue; for (let j = 0; j < n; j++) { const a = k + i * (n + 1) + j, b = a + n + 1; if (inside) s.idx.push(a, b, a + 1, a + 1, b, b + 1); else s.idx.push(a, a + 1, b, a + 1, b + 1, b); } }
}

/** A fin: its foot from x0 to x1 at p0, its tip from x2 to x3 at p1 ([y, z] of the middle), t thick. */
function fin(s, x0, x1, [y0, z0], x2, x3, [y1, z1], t, color) {
  const l = Math.hypot(y1 - y0, z1 - z0), ny = (z1 - z0) / l * t / 2, nz = -(y1 - y0) / l * t / 2, p = (x, y, z, f) => [x, y + ny * f, z + nz * f];
  for (const f of [1, -1]) { const q = [p(x0, y0, z0, f), p(x1, y0, z0, f), p(x3, y1, z1, f), p(x2, y1, z1, f)]; s.quad(...(f > 0 ? q : [q[1], q[0], q[3], q[2]]), color); }
  s.quad(p(x0, y0, z0, -1), p(x0, y0, z0, 1), p(x2, y1, z1, 1), p(x2, y1, z1, -1), color); s.quad(p(x1, y0, z0, 1), p(x1, y0, z0, -1), p(x3, y1, z1, -1), p(x3, y1, z1, 1), color); s.quad(p(x2, y1, z1, -1), p(x2, y1, z1, 1), p(x3, y1, z1, 1), p(x3, y1, z1, -1), color);
}

/** A ship's screw around (x, y, z) of radius r with n sickle blades; it turns around x, or around z with `flat`. */
export function screw(s, x, y, z, r, n, flat = false) {
  const at = (u, a, q) => (flat ? [x + Math.cos(a) * q, y + Math.sin(a) * q, z + u] : [x + u, y + Math.sin(a) * q, z + Math.cos(a) * q]);
  s.tube([at(-0.24 * r, 0, 0), at(-0.2 * r, 0, 0), at(0.2 * r, 0, 0), at(0.42 * r, 0, 0)], [0.02, 0.2 * r, 0.19 * r, 0.03], BRONZE, 14, SKIN.car);
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2, row = (i, e) => { const v = i / 5, q = r * (0.17 + 0.83 * v), wide = 0.62 * Math.sin(Math.PI * (0.2 + 0.72 * v)) * (0.75 + 0.5 * v), lean = 0.55 * v * v; return at(e * r * (0.17 - 0.1 * v), a + lean + e * wide * 0.5 / (0.5 + v), q); };
    for (const flip of [false, true]) s.sheet(5, 1, (i, j) => row(i, j ? 1 : -1), () => BRONZE, flip, SKIN.car);
  }
}

/** The submarine on its blocks. zc: middle of the dock. */
export function submarineGeometry(zc, night) {
  const s = new Steel(), H = SUB.hole, BLACK = [0.045, 0.05, 0.056], RUDDY = [0.2, 0.03, 0.022], WHITE = [0.4, 0.4, 0.38], PRIMER = [0.36, 0.1, 0.025], Q = Math.PI / 2, top = SUB.y + SUB.r;
  const xs = [-34, -33.8, -33.3, -32.4, -31, -29, -26.8, -24.5, -18, -12, -6, H.from, H.to, 14, 17, 20, 23, 26, 29, 32, SUB.to], skip = (a, b) => a >= H.from && b <= H.to;
  for (const [a, b, n, c, open] of [[-Q, H.low, 4, RUDDY], [H.low, -0.24, 3, RUDDY, 1], [-0.24, -0.19, 1, WHITE, 1], [-0.19, H.high, 4, BLACK, 1], [H.high, Q, 5, BLACK], [Q, Math.PI + 0.19, 8, BLACK], [Math.PI + 0.19, Math.PI + 0.24, 1, WHITE], [Math.PI + 0.24, Math.PI + Q, 6, RUDDY]]) shell(s, zc, xs, a, b, n, c, { skip: open ? skip : null });
  // Seams of the plates, and flood slots under the deck.
  for (const x of [-24, -18, -12, -6, 14, 19, 24]) shell(s, zc, [x - 0.035, x + 0.035], -Q, Q, 14, x > 12 ? PRIMER : [0.085, 0.09, 0.095], { dr: 0.012 });
  for (let x = -23; x < 20; x += 1.5) if (x < H.from - 1 || x > H.to) shell(s, zc, [x, x + 0.85], 1.08, 1.14, 1, [0.004, 0.004, 0.005], { dr: 0.015 });
  for (const [x, a0, a1, w] of [[-15, -0.52, -0.3, 5], [13.4, 0.02, 0.5, 3.2], [18, -0.1, 0.3, 2.6]]) shell(s, zc, [x, x + w], a0, a1, 3, PRIMER, { dr: 0.014 }); // patches of fresh primer

  // ---- the open side: thick plate all around, ribs, two decks, a passage full of pipes, boards and lamps
  const inner = [0.17, 0.21, 0.18], r = SUB.r, rim = (x, a, q) => [x, SUB.y + Math.sin(a) * q, zc - Math.cos(a) * q], lip = [0.42, 0.12, 0.03];
  shell(s, zc, [H.from, 3.5, 6, 8.5, H.to], -Q, 3 * Q, 24, inner, { dr: -0.32, inside: true, skip: null });
  for (const [a, f] of [[H.low, 1], [H.high, -1]]) { const q = [rim(H.from, a, r), rim(H.to, a, r), rim(H.to, a, r - 0.34), rim(H.from, a, r - 0.34)]; s.quad(...(f > 0 ? q : q.reverse()), lip); }
  for (const [x, f] of [[H.from, 1], [H.to, -1]]) for (let j = 0; j < 8; j++) { const a = H.low + (H.high - H.low) * j / 8, b = H.low + (H.high - H.low) * (j + 1) / 8, q = [rim(x, a, r - 0.34), rim(x, a, r), rim(x, b, r), rim(x, b, r - 0.34)]; s.quad(...(f > 0 ? q.reverse() : q), lip); }
  // The inner shell would close the hole again: what lies behind it stands in front of a wall across the hull instead.
  const back = zc + 0.4, low = SUB.y - 2.25, mid = SUB.y + 0.1;
  for (const y of [low, mid]) { s.box(H.from, y - 0.12, zc - 3.2, H.to, y, back, [0.12, 0.13, 0.13]); s.beam([H.from, y + 0.95, zc - 2.9], [H.to, y + 0.95, zc - 2.9], 0.05, 0.05, YELLOW); }
  s.quad([H.to, low, back], [H.from, low, back], [H.from, SUB.y + 3, back], [H.to, SUB.y + 3, back], inner);
  for (const x of [H.from + 0.02, H.to - 0.02]) { const f = x < 6 ? 1 : -1, q = [[x, low, back], [x, low, zc - 3.1], [x, SUB.y + 2.4, zc - 3.1], [x, SUB.y + 3, back]]; s.quad(...(f > 0 ? q.reverse() : q), inner); }
  for (let x = H.from + 1.6; x < H.to - 0.5; x += 1.7) for (let j = 0; j < 6; j++) { const a = H.high + (Q + 0.1 - H.high) * j / 6, b = H.high + (Q + 0.1 - H.high) * (j + 1) / 6; s.beam(rim(x, a, r - 0.45), rim(x, b, r - 0.45), 0.12, 0.26, [0.3, 0.33, 0.3]); }
  for (let i = 0, x = H.from + 0.4; x < H.to - 1; i++, x += 1.3) for (const [y, k] of [[low, i], [mid, i + 3]]) { // cabinets with little lamps
    const c = [[0.23, 0.27, 0.24], [0.3, 0.29, 0.25], [0.12, 0.17, 0.2], [0.26, 0.1, 0.04]][(k * 7) % 4], tall = 1.35 + 0.4 * ((k * 0.37) % 1); s.box(x, y, back - 0.75, x + 1.16, y + tall, back, c);
    for (let j = 0; j < 5; j++) s.quad([x + 1.02 - (j % 3) * 0.3, y + 0.7 + 0.3 * Math.floor(j / 3), back - 0.76], [x + 0.86 - (j % 3) * 0.3, y + 0.7 + 0.3 * Math.floor(j / 3), back - 0.76], [x + 0.86 - (j % 3) * 0.3, y + 0.82 + 0.3 * Math.floor(j / 3), back - 0.76], [x + 1.02 - (j % 3) * 0.3, y + 0.82 + 0.3 * Math.floor(j / 3), back - 0.76], [[0.2, 1.6, 0.5], [1.8, 0.9, 0.1], [0.2, 0.9, 1.8], [1.7, 0.12, 0.05], [1.4, 1.5, 1.3]][(j + k * 3) % 5], SKIN.glow);
  }
  for (const [y, z, q, c] of [[mid - 0.35, zc - 1.2, 0.13, [0.36, 0.33, 0.26]], [mid - 0.3, zc - 2, 0.09, RED], [mid - 0.4, zc - 0.5, 0.17, [0.3, 0.31, 0.32]], [SUB.y + 2.6, zc - 1.4, 0.14, [0.36, 0.33, 0.26]], [SUB.y + 2.7, zc - 0.7, 0.1, BLUE]]) s.tube([[H.from, y, z], [H.to, y, z]], q, c, 7);
  for (const [x, y] of [[3, mid - 0.16], [6, mid - 0.16], [9, mid - 0.16], [3.6, SUB.y + 2.45], [8, SUB.y + 2.45]]) s.block(x, y, zc - 1.7, 1.1, 0.06, 0.16, [4.4, 2.7, 1.2], SKIN.glow);

  // ---- deck, sail, masts
  const deck = (x0, x1, w) => { s.box(x0, top - 0.5, zc - w, x1, top + 0.16, zc + w, BLACK); };
  deck(-25, 20, 1.15); deck(-27.5, -25, 0.8); deck(20, 23, 0.75);
  for (let x = -24; x <= 20; x += 2.2) for (const f of [-1, 1]) if (x < SUB.sail[0] - 1 || x > SUB.sail[1] + 1) s.beam([x, top + 0.1, zc + f * 1.1], [x, top + 1.15, zc + f * 1.1], 0.035, 0.035, GREY);
  for (const [a, b] of [[-24, -19], [-5.8, 20]]) for (const f of [-1, 1]) for (const y of [0.65, 1.12]) s.beam([a, top + y, zc + f * 1.1], [b, top + y, zc + f * 1.1], 0.02, 0.02, GREY);
  const [s0, s1, up] = SUB.sail, base = top - 0.3, plan = [[0, 0.02], [0.04, 0.42], [0.13, 0.76], [0.3, 0.96], [0.5, 0.92], [0.75, 0.6], [1, 0.04]], P = (i, y, f) => [s0 + plan[i][0] * (s1 - s0) + (y > base ? 0.35 : 0), y, zc + f * plan[i][1] * (y > base ? 0.86 : 1)];
  for (const f of [-1, 1]) { s.sheet(plan.length - 1, 1, (i, j) => P(i, j ? base + up + 0.3 : base, f), () => BLACK, f < 0); for (let i = 0; i < plan.length - 1; i++) { const q = [P(i, base + up + 0.3, 0), P(i, base + up + 0.3, f), P(i + 1, base + up + 0.3, f), P(i + 1, base + up + 0.3, 0)]; s.quad(...(f > 0 ? q : q.reverse()), BLACK); } }
  for (const f of [-1, 1]) fin(s, s0 + 2.2, s0 + 4.7, [base + 1.9, zc + f * 0.85], s0 + 2.8, s0 + 4.4, [base + 1.9, zc + f * 3.5], 0.16, BLACK);
  for (const [x, h, q] of [[-12.6, 1.5, 0.11], [-11.7, 1.1, 0.16], [-10.8, 1.7, 0.08], [-10, 0.8, 0.2]]) { s.tube([[x, base + up, zc], [x, base + up + 0.3 + h, zc]], q, [0.3, 0.31, 0.32], 8); s.block(x - 0.1, base + up + 0.3 + h, zc, 0.3, 0.26, 0.24, DARK); }
  s.mark('sub', -12.1, base + 1.75, zc - 0.97, [-1, 0, 0], 3.6, [0.7, 0.7, 0.68]); s.mark('sub', -12.1, base + 1.75, zc + 0.97, [1, 0, 0], 3.6, [0.7, 0.7, 0.68]);

  // ---- tail: a cross of fins, the screw
  const e = 27, q0 = 1.1; fin(s, e, e + 5, [SUB.y + q0, zc], e + 1.8, e + 4.6, [SUB.y + 4.9, zc], 0.3, BLACK); fin(s, e, e + 5, [SUB.y - q0, zc], e + 1.8, e + 4.6, [1.3, zc], 0.3, RUDDY);
  for (const f of [-1, 1]) fin(s, e, e + 5, [SUB.y, zc + f * q0], e + 1.8, e + 4.6, [SUB.y, zc + f * 4.8], 0.3, BLACK);
  screw(s, SUB.to + 0.35, SUB.y, zc, 2.1, 7);

  // ---- what it stands on
  for (let x = -26; x <= 25; x += 3) { const y = SUB.y - hullRadius(x); s.block(x, 0, zc, 1.3, y - 0.3, 1.5, STONE, SKIN.stone); s.block(x, y - 0.3, zc, 1.4, 0.36, 1.6, WOOD); }
  for (let x = -24.5; x <= 24; x += 6) { const q = hullRadius(x); for (const f of [-1, 1]) { const y = SUB.y - Math.sin(0.62) * q, z = zc + f * Math.cos(0.62) * q; s.beam([x, 0, zc + f * 5], [x, y - 0.1, z + f * 0.12], 0.34, 0.34, YELLOW); s.beam([x, 0.2, zc + f * 5], [x, 0.2, zc + f * 1], 0.24, 0.24, IRON); s.block(x, y - 0.35, z + f * 0.1, 0.9, 0.5, 0.35, WOOD); } }

  // ---- scaffold along the tail, and a stage before the open side
  const z0 = zc - 6.2, z1 = zc - 4.7;
  for (let x = 13; x <= 31.1; x += 3) {
    for (const z of [z0, z1]) s.tube([[x, 0, z], [x, 10.6, z]], 0.045, GREY, 5);
    if (x < 31) for (const y of [2.1, 4.3, 6.5, 8.7]) { s.box(x, y, z0, x + 3, y + 0.06, z1, WOOD); for (const v of [0.55, 1.05]) s.tube([[x, y + v, z0], [x + 3, y + v, z0]], 0.03, YELLOW, 4); if ((x / 3 + y | 0) % 3 === 0) s.tube([[x, y, z0], [x + 3, y - 2.15, z0]], 0.03, GREY, 4); }
  }
  for (let y = 0; y < 8.7; y += 2.17) { const x = y % 4 < 2 ? 16.4 : 18; for (const o of [0, 0.42]) s.beam([x + o, y, z0 + 0.4], [x + o + 0.5, y + 2.7, z0 + 0.4], 0.04, 0.04, GREY); for (let k = 1; k < 8; k++) s.beam([x + k * 0.06, y + k * 0.32, z0 + 0.4], [x + 0.42 + k * 0.06, y + k * 0.32, z0 + 0.4], 0.03, 0.03, GREY); }
  s.quad([19, 4.4, z0 - 0.05], [13, 4.4, z0 - 0.05], [13, 6.5, z0 - 0.05], [19, 6.5, z0 - 0.05], [0.03, 0.14, 0.06], SKIN.mesh); s.quad([31, 6.6, z0 - 0.05], [22, 6.6, z0 - 0.05], [22, 8.7, z0 - 0.05], [31, 8.7, z0 - 0.05], [0.03, 0.14, 0.06], SKIN.mesh);
  s.box(-1.6, SUB.y - 2.4, z0 + 0.1, 1.2, SUB.y - 2.3, z1 + 0.35, WOOD); for (const [x, z] of [[-1.5, z0 + 0.15], [1.1, z0 + 0.15], [-1.5, z1 + 0.3], [1.1, z1 + 0.3]]) s.tube([[x, 0, z], [x, SUB.y - 1.3, z]], 0.045, GREY, 5); s.tube([[-1.5, SUB.y - 1.35, z0 + 0.15], [1.1, SUB.y - 1.35, z0 + 0.15]], 0.03, YELLOW, 4);
  if (night) for (let x = -23; x < 20; x += 3.2) if (x < s0 - 1 || x > s1 + 1) s.block(x, top + 1.2, zc - 1.1, 0.09, 0.12, 0.09, [3.4, 2.2, 1], SKIN.glow);
  return s.geometry();
}

/** The building, and all that stands and hangs in it besides the submarine. */
export function hallGeometry(h, night) {
  const s = new Steel(), { long, wide, high, row, gate } = h, a = long / 2, b = wide / 2, bays = Math.round(long / 9), D = (row + b) / 2, top = (z) => high + ROOF.rise * (1 - Math.abs(z) / (b + ROOF.over));
  const wall = (z, f, x0, x1, y0, y1, o, c, skin) => { // both faces, apart by the thickness of the wall: the sun must not leak through
    const u = z + (f > 0 ? o + 0.3 : -o), v = z + (f > 0 ? o : -o - 0.3); s.quad([x0, y0, u], [x1, y0, u], [x1, y1, u], [x0, y1, u], c, skin); s.quad([x1, y0, v], [x0, y0, v], [x0, y1, v], [x1, y1, v], c, skin); };
  for (const f of [1, -1]) {
    const z = f * b; wall(z, f, -a, a, 0, 1.4, 0.3, STONE, SKIN.stone); wall(z, f, -a, a, 1.4, high, 0.3, SHEET, SKIN.ribs); wall(z, f, -a, a, high - 2, high - 0.9, 0.24, IRON, SKIN.paint);
    // A band of old glass, lit from within, in iron frames.
    for (let k = 0; k < bays; k++) { const x0 = -a + (long * k) / bays + 0.9, x1 = -a + (long * (k + 1)) / bays - 0.9; for (const [o, r] of [[0.64, f], [0.26, -f]]) { const zz = z + f * o, l = r > 0 ? [x0, x1] : [x1, x0], c = (k * 5 + (f > 0 ? 2 : 0)) % 7 === 3 ? 0.3 : 1; s.quad([l[0], 9.4, zz], [l[1], 9.4, zz], [l[1], 12.6, zz], [l[0], 12.6, zz], [0.34 * c, 0.42 * c, 0.4 * c], SKIN.glow); for (let i = 0; i <= 6; i++) s.block(x0 + (x1 - x0) * i / 6, 9.4, zz + r * 0.03, 0.09, 3.2, 0.09, DARK); for (const y of [9.4, 10.4, 11.5, 12.55]) s.box(x0, y, zz - 0.03, x1, y + 0.09, zz + r * 0.07, DARK); } }
    for (const [o, r] of [[0, 1], [0.14, -1]]) { const q = [[-a - 0.6, high - o, z + f * ROOF.over], [a + 0.6, high - o, z + f * ROOF.over], [a + 0.6, high + ROOF.rise - o, 0], [-a - 0.6, high + ROOF.rise - o, 0]]; s.quad(...(f * r > 0 ? q : [q[1], q[0], q[3], q[2]]), SHEET, SKIN.ribs); }
  }
  for (let k = 0; k <= bays; k++) { // frames, trusses under the roof, and every second one a post between the bays
    const x = -a + (long * k) / bays, y = high - 0.5, n = 10;
    for (const f of [1, -1]) { s.beam([x, 0, f * b], [x, high, f * b], 0.4, 0.55, IRON); s.beam([x, high - 0.2, f * b], [x, top(0) - 0.3, 0], 0.3, 0.4, IRON); s.box(x - 0.3, 0, f * b - 0.4, x + 0.3, 1.6, f * b + 0.4, YELLOW); }
    s.beam([x, y, -b], [x, y, b], 0.26, 0.26, IRON);
    for (let i = 1; i < n; i++) { const z = (i / n * 2 - 1) * b, w = ((i + 1) / n * 2 - 1) * b; s.beam([x, y, z], [x, top(z) - 0.3, z], 0.12, 0.12, IRON); if (i < n - 1) s.beam([x, i % 2 ? y : top(z) - 0.3, z], [x, i % 2 ? top(w) - 0.3 : y, w], 0.1, 0.1, IRON); }
    if (k % 2 === 0) { for (const o of [-0.35, 0.35]) s.beam([x + o, 0, row], [x + o, y, row], 0.16, 0.42, IRON); for (let v = 1.8; v < y; v += 1.4) s.beam([x - 0.35, v, row], [x + 0.35, v + 0.7, row], 0.08, 0.08, IRON); s.box(x - 0.55, 0, row - 0.4, x + 0.55, 1.7, row + 0.4, YELLOW); for (let v = 0; v < 3; v++) s.box(x - 0.56, 0.25 + v * 0.5, row - 0.41, x + 0.56, 0.45 + v * 0.5, row + 0.41, DARK); }
  }
  for (const [z, y] of [[row, 13.1], [b - 0.7, 13.1]]) { s.beam([-a, y - 0.3, z], [a, y - 0.3, z], 0.4, 0.7, YELLOW); s.beam([-a, y + 0.1, z], [a, y + 0.1, z], 0.14, 0.14, GREY); } // the way of the crane
  for (const z of [-17, -5, D - 6, D + 6]) for (let k = 0; k < bays; k++) { // tubes of light, some of them dead
    const x = -a + (long * (k + 0.5)) / bays, y = high - 1.3, dead = (k * 7 + Math.round(z + 20)) % 9 === 4; s.box(x - 1.5, y, z - 0.18, x + 1.5, y + 0.12, z + 0.18, DARK); for (const o of [-1.2, 1.2]) s.beam([x + o, y + 0.1, z], [x + o, high - 0.4, z], 0.03, 0.03, DARK);
    s.quad([x - 1.4, y - 0.02, z - 0.12], [x + 1.4, y - 0.02, z - 0.12], [x + 1.4, y - 0.02, z + 0.12], [x - 1.4, y - 0.02, z + 0.12], dead ? [0.08, 0.08, 0.08] : [3, 3.4, 3.2], SKIN.glow);
  }

  // ---- the ends: an opening for the road, a gate for the dock, the word above
  for (const [x, r] of [[-a - 0.62, 1], [a + 0.62, -1]]) {
    const face = (z0, z1, y0, y1, c, skin, o = 0) => { const u = x - r * o; s.quad(...(r > 0 ? [[u, y0, z0], [u, y0, z1], [u, y1, z1], [u, y1, z0]] : [[u, y0, z1], [u, y0, z0], [u, y1, z0], [u, y1, z1]]), c, skin); const v = x + r * (0.2 - o); s.quad(...(r > 0 ? [[v, y0, z1], [v, y0, z0], [v, y1, z0], [v, y1, z1]] : [[v, y0, z0], [v, y0, z1], [v, y1, z1], [v, y1, z0]]), c, skin); };
    face(-b - 0.3, row, gate, high, SHEET, SKIN.ribs); face(row, b + 0.3, 11, high, SHEET, SKIN.ribs); s.box(x - 0.16, gate - 0.5, -b, x + 0.36, gate, row, YELLOW); for (let z = -b; z < row - 1; z += 2) s.quad(...(r > 0 ? [[x - 0.18, gate - 0.5, z], [x - 0.18, gate - 0.5, z + 1], [x - 0.18, gate, z + 1.5], [x - 0.18, gate, z + 0.5]] : [[x + 0.38, gate - 0.5, z + 1], [x + 0.38, gate - 0.5, z], [x + 0.38, gate, z + 0.5], [x + 0.38, gate, z + 1.5]]), DARK);
    s.box(x - 0.2, 0, row - 0.5, x + 0.4, high, row + 0.5, IRON); // post between road and gate
    for (let k = 0; k < 4; k++) { const z0 = row + 0.6 + k * (b - row - 0.6) / 4, z1 = row + 0.6 + (k + 1) * (b - row - 0.6) / 4, o = k % 2 ? 0.1 : -0.12; if (r < 0 && k === 1) continue; face(z0, z1 + 0.15, 0, 11, k % 2 ? [0.07, 0.17, 0.19] : [0.08, 0.19, 0.21], SKIN.ribs, o); for (const y of [0.1, 5.4, 10.6]) s.box(x - r * (o + 0.05) - 0.06, y, z0, x - r * (o + 0.05) + 0.06, y + 0.3, z1, IRON); }
    if (r > 0) for (const z of [-17, -5, D - 5, D + 5]) { s.beam([x, high - 0.8, z], [x - 3.4, high - 0.3, z], 0.1, 0.12, IRON); s.block(x - 3.5, high - 0.62, z, 0.5, 0.3, 1.1, DARK); if (night) s.quad([x - 3.24, high - 0.6, z - 0.5], [x - 3.24, high - 0.6, z + 0.5], [x - 3.24, high - 0.34, z + 0.5], [x - 3.24, high - 0.34, z - 0.5], [3, 2.5, 1.8], SKIN.glow); } // lamps on arms, turned to the wall
    if (r > 0) { s.mark('dock3', x - 0.3, 6.9, D, [0, 0, 1], 12, [1.5, 1.5, 1.45]); s.box(x - 1.6, 11, row + 0.4, x, 11.16, b, IRON); }
    const ends = [[x, high - 0.05, -b - ROOF.over], [x, high - 0.05, b + ROOF.over], [x, top(0), 0], [x, top(0), 0]]; s.quad(...ends, SHEET, SKIN.ribs); s.quad(ends[1], ends[0], ends[2], ends[3], SHEET, SKIN.ribs);
    // Its name: letters taller than a man on a frame above the eave.
    const w = 27, t = w / markShape('dock'), y = high + 0.5 + t / 2, u = x - r * 0.75; s.mark('dock', u, y, 0, [0, 0, r], w, [1.3, 1.35, 1.35]); s.mark('dock', u + r * 0.16, y, 0, [0, 0, -r], w, [0.06, 0.07, 0.07]);
    for (const e of [-0.36, 0.36]) s.beam([u + r * 0.08, y + e * t, -w / 2], [u + r * 0.08, y + e * t, w / 2], 0.1, 0.1, IRON); for (let z = -w / 2 + 1; z < w / 2; z += 3.6) s.beam([u + r * 0.12, high - 0.3, z], [u + r * 0.12, y + t * 0.4, z], 0.12, 0.12, IRON);
  }

  // ---- along the wall beside the road: pipes, boxes, a board of tools, hoses, the rules of the house
  const wz = -b + 0.1;
  for (const [y, q, c] of [[3.2, 0.16, [0.3, 0.31, 0.3]], [3.65, 0.1, RED], [4, 0.13, YELLOW], [7.6, 0.3, [0.28, 0.29, 0.29]], [8.3, 0.12, BLUE]]) { s.tube([[-a + 0.6, y, wz + 0.5], [a - 0.6, y, wz + 0.5]], q, c, 8); for (let x = -a + 4.5; x < a; x += 9) s.box(x - 0.08, y - q - 0.1, wz + 0.1, x + 0.08, y - q, wz + 0.8, IRON); }
  for (let i = 0; i < 9; i++) { // between the frames
    const x = -a + (long * (i + 0.5)) / bays, k = i % 5;
    if (k === 0) { for (let j = 0; j < 3; j++) { s.box(x - 2 + j * 1.3, 0.1, wz + 0.3, x - 0.8 + j * 1.3, 2.3, wz + 0.9, [0.19, 0.22, 0.21]); s.block(x - 1.4 + j * 1.3, 1.9, wz + 0.92, 0.12, 0.08, 0.05, j % 2 ? [0.2, 1.8, 0.5] : [2, 0.9, 0.1], SKIN.glow); } s.tube([[x - 0.7, 2.3, wz + 0.5], [x - 0.7, 7.4, wz + 0.5]], 0.07, GREY, 6); }
    if (k === 1) { s.mark('safety', x, 5.6, wz + 0.5, [1, 0, 0], 5.6, [1, 1, 1]); s.box(x - 1.8, 0.1, wz + 0.3, x + 1.8, 0.95, wz + 1.1, WOOD); for (let j = 0; j < 5; j++) s.block(x - 1.4 + j * 0.7, 0.95, wz + 0.7, 0.3 + 0.1 * (j % 2), 0.25 + 0.12 * (j % 3), 0.3, [RED, BLUE, GREY, YELLOW, DARK][j]); }
    if (k === 2) { s.box(x - 1.6, 1.2, wz + 0.32, x + 1.6, 2.7, wz + 0.4, [0.12, 0.16, 0.18]); for (let j = 0; j < 9; j++) s.box(x - 1.45 + j * 0.34, 1.5 + 0.1 * (j % 3), wz + 0.4, x - 1.37 + j * 0.34, 2.45, wz + 0.45, j % 3 ? [0.4, 0.4, 0.4] : RED); s.box(x - 1.3, 0, wz + 0.4, x - 0.1, 1, wz + 1, RED); s.box(x + 0.2, 0, wz + 0.4, x + 1.4, 0.9, wz + 1, BLUE); }
    if (k === 3) { s.tube([[x, 1.6, wz + 0.4], [x, 1.6, wz + 0.75]], 0.5, RED, 14); dish(s, x, 1.6, 0.001, wz + 0.75, 0.5, wz + 0.75, 1, RED, 14, SKIN.car); dish(s, x, 1.6, 0.14, wz + 0.77, 0.36, wz + 0.77, 1, DARK, 14, SKIN.car); for (let j = 0; j < 5; j++) s.tube([[x + 1.2 + j * 0.3, 0, wz + 0.6], [x + 1.2 + j * 0.3, 1.35, wz + 0.6], [x + 1.2 + j * 0.3, 1.5, wz + 0.6]], [0.12, 0.12, 0.05], [[0.04, 0.1, 0.24], [0.3, 0.05, 0.03], [0.1, 0.2, 0.1]][j % 3], 8); }
    if (k === 4) { s.mark('hagane', x, 5.7, wz + 0.5, [1, 0, 0], 6.6, [0.9, 0.9, 0.88]); for (let j = 0; j < 4; j++) s.block(x - 1.8 + j * 1.2, 0, wz + 0.75, 0.95, 0.7 + 0.35 * ((j * 3) % 3), 0.8, [WOOD, GREY, WOOD, BLUE][j]); }
  }

  // ---- before the submarine: a spare screw, plates, bottles, benches, drums; behind it a gallery with lit offices
  const y0 = 0, fz = row + 2.9;
  screw(s, -27, 2.75, fz + 0.5, 2.25, 5, true); s.box(-28.6, 0, fz - 0.3, -25.4, 0.5, fz + 1.3, WOOD); for (const o of [-1.2, 1.2]) s.beam([-27 + o, 0.4, fz + 0.9], [-27, 2.7, fz + 0.9], 0.2, 0.2, YELLOW);
  for (let i = 0; i < 5; i++) s.box(-20.5 + (i % 2) * 0.3, 0.12 + i * 0.13, fz - 1, -16.6 + (i % 3) * 0.2, 0.2 + i * 0.13, fz + 1, i % 2 ? [0.18, 0.12, 0.09] : [0.22, 0.22, 0.22]);
  for (let i = 0; i < 6; i++) s.tube([[-13.6 + (i % 3) * 0.32, 0.1, fz + Math.floor(i / 3) * 0.34], [-13.6 + (i % 3) * 0.32, 1.5, fz + Math.floor(i / 3) * 0.34], [-13.6 + (i % 3) * 0.32, 1.68, fz + Math.floor(i / 3) * 0.34]], [0.13, 0.13, 0.05], i % 2 ? RED : [0.05, 0.12, 0.3], 8); s.box(-14, 0, fz - 0.3, -12.6, 0.1, fz + 0.7, YELLOW);
  for (const [x, c] of [[-9.5, WOOD], [-5.5, [0.2, 0.22, 0.22]]]) { s.box(x - 1.3, 0.86, fz - 0.5, x + 1.3, 0.96, fz + 0.5, c); for (const u of [-1.2, 1.2]) for (const v of [-0.4, 0.4]) s.beam([x + u, 0, fz + v], [x + u, 0.88, fz + v], 0.08, 0.08, IRON); s.block(x + 0.8, 0.96, fz, 0.3, 0.26, 0.24, BLUE); s.block(x - 0.5, 0.96, fz + 0.2, 0.7, 0.3, 0.3, RED); }
  for (const x of [15.4, 18.2]) { for (const o of [-0.55, 0.55]) { s.tube([[x, 1.05, fz + o - 0.04], [x, 1.05, fz + o + 0.04]], 1.05, WOOD, 16); for (const f of [-1, 1]) { dish(s, x, 1.05, 0.18, fz + o + f * 0.04, 1.05, fz + o + f * 0.04, f, WOOD, 16, SKIN.stone); dish(s, x, 1.05, 0.001, fz + o + f * 0.042, 0.18, fz + o + f * 0.042, f, DARK, 10, SKIN.car); } } s.tube([[x, 1.05, fz - 0.5], [x, 1.05, fz + 0.5]], 0.66, x > 16 ? [0.012, 0.012, 0.014] : [0.4, 0.13, 0.02], 14); }
  for (const [x, z, w, t, c] of [[23, fz, 1.4, 1.2, WOOD], [24.6, fz + 0.3, 1.2, 0.8, GREY], [26.3, fz - 0.1, 1.5, 1.5, [0.05, 0.13, 0.1]], [33, fz, 2.6, 2.1, [0.28, 0.1, 0.02]], [-34, fz + 0.4, 2.4, 1.9, BLUE], [-37, fz, 1.5, 1.1, WOOD]]) s.block(x, y0, z, w, t, 1.3, c);
  for (const [x, dir] of [[-22.8, 1], [-3, 1], [13.4, 1]]) { // work lamps on tripods, turned to the hull
    for (const [u, v] of [[-0.5, -0.4], [0.5, -0.4], [0, 0.6]]) s.beam([x + u, 0, fz - 0.6 + v], [x, 1.6, fz - 0.6], 0.05, 0.05, DARK); s.beam([x, 1.5, fz - 0.6], [x, 2.6, fz - 0.6], 0.06, 0.06, GREY); s.box(x - 0.8, 2.5, fz - 0.7, x + 0.8, 2.62, fz - 0.55, YELLOW);
    for (const o of [-0.5, 0.5]) { s.block(x + o, 2.62, fz - 0.6, 0.55, 0.42, 0.22, DARK); s.quad([x + o - 0.24, 2.66, fz - 0.48 * dir], [x + o + 0.24, 2.66, fz - 0.48], [x + o + 0.24, 3, fz - 0.48], [x + o - 0.24, 3, fz - 0.48], [6, 5.2, 3.8], SKIN.glow); }
  }
  const gz = b - 3.4; s.box(-a + 1, 5, gz, a - 1, 5.2, b, GREY); for (let x = -a + 1; x <= a - 1; x += 3) { s.beam([x, 5.2, gz], [x, 6.25, gz], 0.05, 0.05, YELLOW); if (Math.round(x) % 2) s.beam([x, 0, gz + 0.1], [x, 5, gz + 0.1], 0.2, 0.2, IRON); } for (const y of [5.75, 6.25]) s.beam([-a + 1, y, gz], [a - 1, y, gz], 0.05, 0.05, YELLOW);
  for (const [x0, x1] of [[-36, -20], [14, 38]]) { s.box(x0, 5.2, gz + 1.3, x1, 8.2, b, [0.24, 0.25, 0.23], SKIN.windows); s.box(x0 - 0.2, 8.2, gz + 1.1, x1 + 0.2, 8.4, b, IRON); }
  for (let x = -38; x < 38; x += 4.1) for (const y of [0.15, 1.6, 3.1]) { s.box(x, y, b - 1.5, x + 3.6, y + 0.08, b - 0.2, [0.3, 0.12, 0.02]); for (let j = 0; j < 3; j++) if ((x * 3 + y * 7 + j * 5 | 0) % 4) s.block(x + 0.6 + j * 1.15, y + 0.08, b - 0.85, 0.9, 0.55 + 0.4 * ((j * 7 + x | 0) & 1), 0.9, [WOOD, GREY, BLUE, WOOD, RED][Math.abs(j * 2 + x | 0) % 5]); }
  // Yellow line on the floor, and the rail of a barrier along the dock.
  for (let x = -a + 2; x < a - 2; x += 3) { s.beam([x, 0, row + 0.9], [x, 1.1, row + 0.9], 0.06, 0.06, YELLOW); for (const y of [0.55, 1.08]) if (x + 3 < a - 2) s.beam([x, y, row + 0.9], [x + 3, y, row + 0.9], 0.05, 0.05, YELLOW); }

  crew(s, h, night);
  return s.geometry();
}

/** Stages that hang from the deck of the ship on the slipway, each with a welder. list: { x, y, z, yaw } of the arcs, top: height of the deck. */
export function stagesGeometry(list, top, night) {
  const s = new Steel();
  for (const w of list) s.place(w.x - Math.sin(w.yaw) * 0.86, w.y - 1.08, w.z - Math.cos(w.yaw) * 0.86, w.yaw, () => {
    person(s, 'weld', 1, LEATHER, OVERALL, night, { mask: true }); s.box(-1.4, -0.1, -0.5, 1.4, 0, 0.42, WOOD); for (const y of [0.55, 1.05]) s.beam([-1.4, y, -0.48], [1.4, y, -0.48], 0.04, 0.04, YELLOW);
    for (const x of [-1.35, 1.35]) { s.box(x - 0.05, -0.16, -0.52, x + 0.05, -0.1, 0.44, IRON); for (const z of [-0.48, 0.38]) s.beam([x, -0.1, z], [x, z < 0 ? 1.1 : 0.2, z], 0.05, 0.05, YELLOW); for (const z of [-0.48, 0.38]) s.beam([x, z < 0 ? 1.1 : 0.2, z], [x, top - w.y + 1.08, 0], 0.025, 0.025, DARK); }
    s.tube([[0.9, 0, -0.2], [0.9, 0.62, -0.2], [0.9, 0.72, -0.2]], [0.12, 0.12, 0.05], RED, 8); s.box(-1.1, 0, -0.35, -0.6, 0.42, 0, BLUE);
  });
  return s.geometry();
}

/** Those who weld here: x, y, z of the arc; yaw: the way they look; floor: where the sparks land. */
export function dockWelds(h) {
  const D = (h.row + h.wide / 2) / 2; return [{ x: 1.05, y: SUB.y - 1.22, z: D - 3.95, yaw: 0, floor: 0.03 }, { x: 23.5, y: 5.45, z: D - 3.35, yaw: 0, floor: 0.03 }, { x: -9.4, y: 1.08, z: h.row + 3.05, yaw: 0, floor: 0.03 }, { x: -18.6, y: 1.05, z: h.row + 2.2, yaw: Math.PI / 2, floor: 0.03 }];
}
function crew(s, h, night) {
  const D = (h.row + h.wide / 2) / 2, fz = h.row + 2.9, mid = SUB.y + 0.1, at = (x, y, z, yaw, pose, k, c, o) => s.place(x, y, z, yaw, () => person(s, pose, k, c, k % 2 ? OVERALL : [0.05, 0.05, 0.055], night, o));
  for (const w of dockWelds(h)) at(w.x - Math.sin(w.yaw) * 0.86, w.y - 1.08, w.z - Math.cos(w.yaw) * 0.86, w.yaw, 'weld', 1, LEATHER, { mask: true });
  const HAT = { helmet: [0.6, 0.42, 0.03] }, WHITE = { helmet: [0.55, 0.55, 0.53] };
  at(-4.4, 0, h.row + 1.7, 2.9, 'folded', 2, HI_VIS, HAT); at(-3.5, 0, h.row + 1.9, -2.2, 'phone', 5, [0.2, 0.21, 0.22], WHITE); at(-24.4, 0, fz - 0.4, -1.9, 'pockets', 1, HI_VIS, HAT); at(6.6, SUB.y - 2.25, D - 2.2, 2.8, 'folded', 4, OVERALL, HAT); at(3.4, mid, D - 1.6, 0.4, 'phone', 7, HI_VIS, HAT);
  at(17.2, 8.76, D - 5.4, 2.6, 'cheer', 3, HI_VIS, HAT); at(28, 6.56, D - 5.3, 0.3, 'pockets', 8, OVERALL, HAT); at(12, 0, fz + 0.4, 3.3, 'pockets', 9, HI_VIS, HAT); at(8, 5.2, h.wide / 2 - 2.8, Math.PI, 'folded', 10, [0.2, 0.21, 0.22], WHITE); at(-20, SUB.y + SUB.r + 0.16, D + 0.2, 2.7, 'folded', 5, HI_VIS, HAT);
  at(-30, 0, -h.wide / 2 + 1.6, 0.3, 'pockets', 2, HI_VIS, HAT); at(21, 0, -h.wide / 2 + 1.7, -0.5, 'phone', 7, OVERALL, HAT);
}

/** The crane over the dock: its bridge, and below it a plate for the open side on chains. It rides along x. */
export function dockCraneGeometry(h) {
  const s = new Steel(), z0 = h.row, z1 = h.wide / 2 - 0.7, y = 13.35, z = h.row + 3.4, hang = 9.4;
  for (const x of [-1.1, 1.1]) s.beam([x, y + 0.4, z0], [x, y + 0.4, z1], 0.4, 0.8, YELLOW); for (const e of [z0, z1]) s.box(-1.9, y - 0.15, e - 0.3, 1.9, y + 0.5, e + 0.3, YELLOW);
  s.box(-1.4, y + 0.8, z - 0.9, 1.4, y + 1.5, z + 0.9, [0.2, 0.21, 0.22]); s.box(-1.2, y - 2.1, z0 + 0.7, 1.2, y - 0.1, z0 + 2.2, [0.5, 0.3, 0.02], SKIN.windows); s.mark('hagane', -1.33, y + 0.42, (z0 + z1) / 2, [0, 0, 1], 4.2, [1, 1, 1]);
  for (const o of [-0.2, 0.2]) s.beam([o, y + 0.6, z], [o, hang + 1.9, z], 0.03, 0.03, DARK); s.block(0, hang + 1.4, z, 0.6, 0.6, 0.3, YELLOW); for (const f of [-1, 1]) s.beam([0, hang + 1.45, z], [f * 1.4, hang, z], 0.05, 0.05, DARK);
  s.box(-1.8, hang - 2.1, z - 0.06, 1.8, hang, z + 0.06, [0.36, 0.1, 0.025]); return s.geometry();
}
/** Where that crane is along the hall. */
export const dockCraneAt = (t) => { const u = (t / 46) % 1, k = u < 0.5 ? Math.min(1, u * 3) : 1 - Math.min(1, (u - 0.5) * 3); return -5.5 + 15 * (k * k * (3 - 2 * k)); };
