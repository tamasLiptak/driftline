// Works of the refinery: open steel frames full of vessels, a control house with lit rooms, furnaces, cooling cells; and the tanks.
// Local axes: front toward +z (the road), middle of the foot at 0. lamp(x, y, z, color, size) puts up a point of light.
import { Steel } from './build.js';
import { SKIN } from './materials.js';
import { glazing, plate, reveal, wallAround } from './facade.js';

const DARK = [0.03, 0.032, 0.036], GREY = [0.24, 0.25, 0.25], SILVER = [0.42, 0.43, 0.42], GREEN = [0.05, 0.17, 0.11], YELLOW = [0.62, 0.36, 0.02], RUST = [0.26, 0.12, 0.06], RED = [0.34, 0.035, 0.02], STONE = [0.24, 0.235, 0.215], CREAM = [0.42, 0.38, 0.29], BLUE = [0.05, 0.12, 0.2];
const COOL = [1.7, 2.3, 2.1], WARM = [2.7, 1.9, 0.9];

/** Lying vessel along x with round ends, on two saddles. */
function drum(s, x, y, z, r, long, c) {
  const e = r * 0.55; s.tube([[x - long / 2 - e, y, z], [x - long / 2 - e * 0.75, y, z], [x - long / 2, y, z], [x + long / 2, y, z], [x + long / 2 + e * 0.75, y, z], [x + long / 2 + e, y, z]], [0.03, r * 0.7, r, r, r * 0.7, 0.03], c, 16);
  for (const f of [-0.3, 0.3]) { s.block(x + f * long, y - r - 0.5, z, 0.35, r * 0.8, r * 1.5, DARK); s.tube([[x + f * long - 0.04, y, z], [x + f * long + 0.04, y, z]], r + 0.03, GREY, 16); } s.tube([[x + long * 0.12, y + r * 0.9, z], [x + long * 0.12, y + r + 0.5, z]], r * 0.22, c, 8);
}
/** Standing vessel with domed ends and rings. */
function tower(s, x, z, r, y0, y1, c) {
  s.tube([[x, y0, z], [x, y0 + r * 0.35, z], [x, y1 - r * 0.45, z], [x, y1 - r * 0.12, z], [x, y1, z]], [r * 0.8, r, r, r * 0.65, 0.03], c, 16); for (let y = y0 + 2.4; y < y1 - 1; y += 2.9) s.tube([[x, y, z], [x, y + 0.12, z]], r + 0.05, GREY, 16);
}
/** Rail of two bars with posts from a to b [x, y, z]. */
function rail(s, a, b, c = YELLOW) {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), n = Math.max(1, Math.round(l / 2.4)), at = (t, h) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t + h, a[2] + (b[2] - a[2]) * t];
  for (const h of [0.55, 1.08]) s.beam(at(0, h), at(1, h), 0.05, 0.05, c); for (let k = 0; k <= n; k++) s.beam(at(k / n, 0), at(k / n, 1.08), 0.05, 0.05, c);
}
/** Flight of stairs from a up to b, w wide in z. */
function stairs(s, a, b, w, c = GREY) {
  const n = Math.max(3, Math.round((b[1] - a[1]) / 0.24)), at = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; for (const z of [a[2] - w / 2, a[2] + w / 2]) { s.beam([a[0], a[1], z], [b[0], b[1], z], 0.08, 0.26, c); rail(s, [a[0], a[1], z], [b[0], b[1], z]); }
  for (let k = 1; k < n; k++) { const [x, y] = at(k / n); s.box(x - 0.14, y - 0.03, a[2] - w / 2, x + 0.14, y, a[2] + w / 2, c); }
}

const BUILD = {
  /** Floors of grating in a green frame, nothing but vessels, pipes, pumps and lamps between them. */
  frame(s, i, lamp) {
    const X = [-12, -6, 0, 6, 12], Z = [-6, 0, 6], levels = [5.2, 10.4, 15.6, 20.8], tone = [SILVER, CREAM, [0.36, 0.4, 0.42]][i % 3];
    s.box(-12.6, 0, -6.5, 12.6, 0.3, 6.5, STONE, SKIN.stone);
    for (const x of X) for (const z of Z) s.beam([x, 0.3, z], [x, x > 7 && i % 2 ? 15.6 : 20.8, z], 0.34, 0.34, GREEN);
    levels.forEach((y, k) => {
      const x1 = k === 3 && i % 2 ? 6 : 12; for (const z of Z) s.beam([-12, y - 0.2, z], [x1, y - 0.2, z], 0.26, 0.42, GREEN); for (const x of X) if (x <= x1) s.beam([x, y - 0.2, -6], [x, y - 0.2, 6], 0.24, 0.38, GREEN);
      s.box(-12.3, y, -6.3, x1 + 0.3, y + 0.07, k % 2 ? 6.3 : 3.2, GREY); const front = k % 2 ? 6.25 : 3.15; rail(s, [-12.2, y, front], [x1 + 0.2, y, front]); rail(s, [-12.2, y, -6.25], [x1 + 0.2, y, -6.25]); for (const x of [-12.2, x1 + 0.2]) rail(s, [x, y, -6.2], [x, y, front]);
      const y0 = k ? levels[k - 1] : 0.3; for (const z of [-6, 6]) { const x = [-12, 6, -6, 0][(k + i) % 4]; if (x + 6 <= x1) { s.beam([x, y0, z], [x + 6, y - 0.3, z], 0.16, 0.16, GREEN); s.beam([x + 6, y0, z], [x, y - 0.3, z], 0.16, 0.16, GREEN); } }
      for (const x of [-9, -3, 3, 9]) if (x < x1) { const lit = (k + x + i) % 5 !== 0; s.box(x - 0.7, y - 0.52, 3, x + 0.7, y - 0.44, 3.2, DARK); s.quad([x - 0.65, y - 0.53, 3], [x + 0.65, y - 0.53, 3], [x + 0.65, y - 0.53, 3.2], [x - 0.65, y - 0.53, 3.2], lit ? COOL : DARK, SKIN.glow); if (lit && (k + (x + 9) / 6) % 2 === 0) lamp(x, y - 0.6, 3.1, [0.5, 0.68, 0.52], 0.8); }
    });
    tower(s, -9, -2.6, 1.7, 0.9, 27, tone); tower(s, 3, -3, 1.35, 5.4, 24.5, CREAM); if (i % 2 === 0) tower(s, 9.4, -3, 1.1, 5.4, 26, SILVER);
    drum(s, 2.2, 7.4, 0.6, 1.35, 6, tone); drum(s, -3.4, 12.8, 0.9, 1.5, 7, SILVER); drum(s, 6.6, 12.4, 1, 1.1, 6, RUST); drum(s, -2, 17.7, 0.3, 1.25, 8, CREAM); drum(s, 8.8, 7, 1.2, 0.8, 4.2, GREEN);
    if (i % 2) { for (const x of [-9, -3, 3]) { s.box(x - 2.5, 21, -4.5, x + 2.5, 22.6, 4.5, [0.3, 0.32, 0.32], SKIN.ribs); s.tube([[x, 22.6, 0], [x, 23.3, 0]], 1.9, GREY, 16); } } else s.box(5.6, 15.7, -5, 11.4, 18.6, -0.4, CREAM, SKIN.windows);
    for (let k = 0; k < 5; k++) { const x = -10.5 + k * 4.9; s.block(x, 0.3, 3.6, 1.8, 0.35, 0.8, STONE, SKIN.stone); s.tube([[x - 0.8, 1.05, 3.6], [x + 0.05, 1.05, 3.6]], 0.32, k % 2 ? BLUE : GREEN, 9); s.tube([[x + 0.1, 1.05, 3.6], [x + 0.5, 1.05, 3.6]], 0.42, RED, 10); s.tube([[x + 0.3, 1.3, 3.6], [x + 0.3, 3.6, 3.6], [x + 0.3, 4.2, 3.1], [x + 0.3, 4.2, -4.8]], 0.13, k % 2 ? SILVER : YELLOW, 6); }
    for (const [x, z, r, y, c] of [[-5.4, 5.5, 0.26, 20, SILVER], [-4.6, 5.5, 0.17, 15, YELLOW], [-3.9, 5.5, 0.22, 20, RUST], [7.4, 5.5, 0.3, 15, SILVER], [8.4, 5.5, 0.18, 10, RED]]) s.tube([[x, 0.6, z + 1.6], [x, 1.1, z + 0.3], [x, 1.8, z], [x, y - 0.8, z], [x, y, z - 0.8], [x, y, -2]], r, c, 8);
    for (let k = 0; k < 4; k++) { const f = k % 2 ? -1 : 1, z = 7.2 + (k % 2) * 0.95; stairs(s, [-f * 2.9 + 9.2, k ? levels[k - 1] : 0.1, z], [f * 2.9 + 9.2, levels[k] - (k === 3 && i % 2 ? 5.2 : 0), z], 0.8); if (k === 2 && i % 2) break; s.box(f > 0 ? 12.1 : 4.9, levels[k], 6.3, f > 0 ? 13.5 : 6.3, levels[k] + 0.06, 8.6, GREY); }
    s.mark('ostrell', -6, 9.35, 6.5, [1, 0, 0], 8.4, [0.9, 0.9, 0.88]); lamp(-9, 27.4, -2.6, [1.5, 0.06, 0.02], 1.2, 1);
  },
  /** Two floors: stores and a gate below, the control room behind a long slanted band of glass above. */
  control(s, i, lamp) {
    const a = 13.2, b = 5.2, wall = [0.34, 0.33, 0.3], iron = [0.1, 0.13, 0.13], holes = [];
    for (let k = 0; k < 7; k++) { const x = -a + 1.9 + k * 3.75, gate = k === 2, door = k === 5, h = gate ? [x - 1.6, 0, x + 1.6, 3.1] : door ? [x - 0.6, 0, x + 0.6, 2.4] : [x - 1.2, 1.2, x + 1.2, 2.7]; holes.push(h); reveal(s, h, b, 0.45, wall, SKIN.stone); if (gate || door) s.quad([h[0], 0, b - 0.45], [h[2], 0, b - 0.45], [h[2], h[3], b - 0.45], [h[0], h[3], b - 0.45], gate ? [0.3, 0.12, 0.03] : GREEN, SKIN.ribs); else glazing(s, h, b - 0.4, (0.61 + k * 0.23) % 1, iron, [3, 1], 0.06); }
    wallAround(s, -a, a, 0, 3.9, b, holes, wall, SKIN.stone); s.box(-a, 0, -b, a, 3.9, b - 0.5, wall, SKIN.stone);
    // Upper floor: it stands out over the lower one; the glass leans forward.
    const z0 = b + 1.5, z1 = b + 2.3; s.box(-a - 0.4, 3.9, -b, a + 0.4, 4.3, z0, iron); s.box(-a - 0.4, 4.3, -b, a + 0.4, 7.6, b + 0.2, CREAM, SKIN.ribs); plate(s, -a - 0.4, 4.3, a + 0.4, 5.1, b, z0, CREAM, SKIN.ribs);
    for (let k = 0; k < 11; k++) { const x0 = -a - 0.3 + k * 2.4, x1 = x0 + 2.4, id = k % 4 === 3 ? 0.3 : 0.6 + ((k * 0.37) % 0.24); s.quad([x0, 5.1, z0], [x1, 5.1, z0], [x1, 7.3, z1], [x0, 7.3, z1], [id, 0, 0], SKIN.pane, [-1.2, -1.1, 1.2, -1.1, 1.2, 1.1, -1.2, 1.1]); s.beam([x0, 5.1, z0 + 0.05], [x0, 7.3, z1 + 0.05], 0.12, 0.16, iron); }
    for (const x of [-a - 0.4, a + 0.4]) { const q = [[x, 5.1, b], [x, 5.1, z0], [x, 7.3, z1], [x, 7.3, b]]; s.quad(...(x > 0 ? [q[1], q[0], q[3], q[2]] : q), CREAM, SKIN.ribs); }
    s.box(-a - 1, 7.3, -b - 0.4, a + 1, 7.7, z1 + 0.7, iron); s.box(-a - 0.8, 7.7, -b - 0.2, a + 0.8, 7.8, z1 + 0.5, STONE, SKIN.stone); rail(s, [-a, 7.8, z1], [a, 7.8, z1], GREY);
    s.mark('refinery', -7.4, 8.9, z1 + 0.3, [1, 0, 0], 8, [1.4, 1.4, 1.35]); s.mark('ostrell', 7, 4.72, z0 + 0.02, [1, 0, 0], 4.4, [0.9, 0.9, 0.9]);
    for (const [x, w, h] of [[1, 2.4, 1.5], [4.4, 1.7, 1.2], [9.4, 3, 1.9]]) { s.block(x, 7.8, -1.4, w, h, 2, [0.34, 0.35, 0.35], SKIN.ribs); s.tube([[x, 7.8 + h, -1.4], [x, 8 + h, -1.4]], 0.6, DARK, 12); }
    s.beam([11.6, 7.8, 0], [11.6, 16, 0], 0.14, 0.14, RED); for (const y of [11, 13.6, 15.4]) s.beam([10.8, y, 0], [12.4, y, 0], 0.06, 0.06, GREY); lamp(11.6, 16.2, 0, [1.5, 0.06, 0.02], 1, 1);
    stairs(s, [-a - 6.2, 0, 3], [-a - 0.8, 4.3, 3], 1.1); for (const x of [-8, 1, 10]) { s.block(x, 3.72, b + 0.9, 1.2, 0.1, 0.3, WARM, SKIN.glow); lamp(x, 3.7, b + 0.9, [0.9, 0.6, 0.28], 0.9); } for (const x of [-10.5, 0.8, 4.6]) s.block(x, 0, b + 1.1, 1.1, 0.9, 0.8, [GREEN, RUST, BLUE][Math.abs(x | 0) % 3]);
    for (const x of [-5.3, -1.1]) s.tube([[x, 0, b + 1.6], [x, 1.1, b + 1.6]], 0.13, YELLOW, 8);
  },
  /** A furnace on legs, its burners glowing below, two stacks above. */
  heater(s, i, lamp) {
    for (const x of [-5, 0, 5]) for (const z of [-3.6, 3.6]) s.beam([x, 0, z], [x, 3.2, z], 0.4, 0.4, DARK); s.box(-6, 3.2, -4.2, 6, 11.5, 4.2, [0.33, 0.34, 0.33], SKIN.paint);
    for (const z of [-4.3, 4.3]) for (let k = 0; k <= 6; k++) s.beam([-6 + k * 2, 3.2, z], [-6 + k * 2, 11.5, z], 0.2, 0.24, GREEN); for (const y of [5.9, 8.7]) for (const z of [-4.35, 4.35]) s.beam([-6, y, z], [6, y, z], 0.18, 0.22, GREEN);
    for (const [y0, y1, w0, w1] of [[11.5, 13.4, 4.2, 2.2]]) for (const f of [1, -1]) { const q = [[-6, y0, f * w0], [6, y0, f * w0], [6, y1, f * w1], [-6, y1, f * w1]]; s.quad(...(f > 0 ? q : [q[1], q[0], q[3], q[2]]), SILVER); for (const x of [-6, 6]) { const p = [[x, y0, -w0], [x, y0, w0], [x, y1, w1], [x, y1, -w1]]; s.quad(...(x > 0 ? [p[1], p[0], p[3], p[2]] : p), SILVER); } }
    s.box(-6, 13.4, -2.2, 6, 17.5, 2.2, SILVER, SKIN.ribs); for (const x of [-3, 3]) { s.tube([[x, 17.5, 0], [x, 19, 0], [x, 34, 0]], [1.7, 1.1, 0.95], i % 2 ? CREAM : SILVER, 16); for (const y of [24, 31]) s.tube([[x, y, 0], [x, y + 1.2, 0]], 1.13, RED, 16); lamp(x, 34.5, 0, [1.5, 0.06, 0.02], 1.2, 1); }
    s.box(-7.2, 3.1, -5.4, 7.2, 3.2, 5.4, GREY); rail(s, [-7.2, 3.2, 5.4], [7.2, 3.2, 5.4]); s.box(-7, 11.4, 4.2, 7, 11.5, 5.5, GREY); rail(s, [-7, 11.5, 5.4], [7, 11.5, 5.4]); stairs(s, [-6.8, 0.1, 6.1], [-2, 3.2, 6.1], 0.9); s.beam([6.9, 3.2, 4.8], [6.9, 12.4, 4.8], 0.5, 0.08, GREY);
    for (let k = 0; k < 5; k++) { const x = -4.4 + k * 2.2; s.tube([[x, 1.5, 1.8], [x, 3.1, 1.8]], [0.32, 0.5], DARK, 10); s.block(x, 2.95, 2.8, 0.7, 0.12, 0.7, [5, 1.7, 0.3], SKIN.glow); s.quad([x - 0.22, 5, 4.23], [x + 0.22, 5, 4.23], [x + 0.22, 5.4, 4.23], [x - 0.22, 5.4, 4.23], [4.5, 1.6, 0.3], SKIN.glow); } lamp(0, 2.6, 3, [1.5, 0.55, 0.12], 2.2);
    for (const [y, r, c] of [[1, 0.24, YELLOW], [1.7, 0.16, RED], [9.8, 0.3, SILVER]]) s.tube([[-7.4, y, -4.9], [-7.4, y, 4.9], [-6, y, 4.9], [6.6, y, 4.9], [7.2, y, 4.2], [7.2, y, -4.9]], r, c, 7); for (const x of [-4, 4]) { s.block(x, 11.1, 5.2, 0.9, 0.1, 0.24, COOL, SKIN.glow); lamp(x, 11, 5.2, [0.5, 0.68, 0.52], 0.9); }
  },
  /** Cooling cells: slats, a gallery, great fans in short stacks; vapour rises from them (port.js). */
  cooler(s, i, lamp) {
    s.box(-15.2, 0, -4.8, 15.2, 1.2, 4.8, STONE, SKIN.stone); s.box(-14.8, 1.2, -4, 14.8, 10, 4, DARK);
    for (let k = 0; k <= 9; k++) for (const z of [-4.5, 4.5]) s.beam([-14.8 + k * 3.29, 1.2, z], [-14.8 + k * 3.29, 10, z], 0.24, 0.3, GREEN);
    for (let y = 1.6; y < 7.6; y += 0.62) for (const f of [1, -1]) { const q = [[-14.8, y, f * 4.75], [14.8, y, f * 4.75], [14.8, y + 0.5, f * 4.2], [-14.8, y + 0.5, f * 4.2]]; s.quad(...(f > 0 ? q : [q[1], q[0], q[3], q[2]]), [0.3, 0.33, 0.3], SKIN.stone); }
    for (const z of [4.62, -4.62]) s.box(-15, 7.7, Math.min(z, z * 0.9), 15, 10, Math.max(z, z * 0.9), [0.33, 0.37, 0.34], SKIN.ribs); s.box(-15.3, 10, -5, 15.3, 10.2, 5, GREY); rail(s, [-15.2, 10.2, 4.9], [15.2, 10.2, 4.9]); rail(s, [-15.2, 10.2, -4.9], [15.2, 10.2, -4.9]); for (const x of [-15.2, 15.2]) { rail(s, [x, 10.2, -4.9], [x, 10.2, 4.9]); s.box(Math.min(x, x * 0.985), 1.2, -4.6, Math.max(x, x * 0.985), 10, 4.6, [0.3, 0.33, 0.3], SKIN.ribs); }
    for (const x of [-9.8, 0, 9.8]) { s.tube([[x, 10.2, 0], [x, 11, 0], [x, 13.2, 0]], [3.8, 3.35, 3.7], [0.4, 0.42, 0.4], 24); s.tube([[x, 13.2, 0], [x, 10.6, 0]], [3.6, 3.25], DARK, 24); s.block(x + 4.6, 10.2, 3.6, 0.7, 0.8, 0.7, BLUE); }
    s.tube([[-15.8, 0.6, 5.6], [15.8, 0.6, 5.6]], 0.42, BLUE, 10); for (const x of [-9.8, 0, 9.8]) s.tube([[x - 2, 0.6, 5.6], [x - 2, 8.2, 5.4], [x - 2, 8.8, 4.7]], 0.3, BLUE, 8); stairs(s, [9.6, 0.1, 6.6], [15.2, 5.2, 6.6], 0.9); stairs(s, [15.2, 5.2, 7.6], [9.6, 10.2, 7.6], 0.9);
    for (const x of [-10, 0, 10]) { s.block(x, 9.7, 5, 1, 0.1, 0.24, COOL, SKIN.glow); lamp(x, 9.6, 5.1, [0.5, 0.68, 0.52], 0.9); } s.mark('ostrell', -6, 8.85, 4.7, [1, 0, 0], 9, [0.9, 0.9, 0.88]);
  },
};
/** Works of a kind, built into s around its present place. */
export function unit(s, kind, i, lamp) { BUILD[kind](s, i, lamp); }

const PAINT = [[0.44, 0.43, 0.39], [0.34, 0.37, 0.32], [0.42, 0.33, 0.2], [0.27, 0.33, 0.36]];
/** Storage tank of radius r and height h at its true size. look: colour of its paint; -1: the drum with the name of the part, left plain. */
export function tankGeometry(r, h, look) {
  const s = new Steel(), c = PAINT[Math.max(0, look) % 4], n = r > 10 ? 40 : 30, at = (a, q, y) => [Math.cos(a) * q, y, Math.sin(a) * q], ring = (y0, y1, q, k) => s.tube([[0, y0, 0], [0, y1, 0]], q, k, n);
  const rows = Math.round(h / 2.1); for (let k = 0; k < rows; k++) { const y = h * k / rows; s.tube([[0, y, 0], [0, y + h / rows, 0]], r, look === 2 && k === 0 ? c.map((v) => v * 0.6) : c, n); ring(y - 0.04, y + 0.05, r + 0.025, c.map((v) => v * 0.7)); } // courses of plates with their seams
  s.tube([[0, 0, 0], [0, 0.28, 0], [0, 0.3, 0]], [r + 0.7, r + 0.7, r], [0.2, 0.19, 0.17], n, SKIN.stone);
  for (const y of r > 10 ? [h * 0.62, h - 0.9] : [h - 0.8]) { ring(y, y + 0.12, r + 0.42, GREY); for (let k = 0; k < n; k += 2) s.beam(at(k / n * 6.2832, r, y - 0.35), at(k / n * 6.2832, r + 0.4, y), 0.05, 0.05, GREY); } // girders against the wind
  if (look % 2) s.tube([[0, h, 0], [0, h + r * 0.1, 0], [0, h + r * 0.17, 0]], [r, r * 0.6, 0.05], c, n); else { s.tube([[0, h, 0], [0, h - 1.2, 0]], r - 0.06, [0.14, 0.14, 0.13], n); s.tube([[0, h - 1.2, 0], [0, h - 1.19, 0]], [r - 0.06, 0.02], [0.27, 0.27, 0.25], n); s.beam(at(0.6, r, h), at(3.4, r * 0.5, h - 1.1), 0.7, 0.1, GREY); } // fixed roof, or one that floats on the oil
  for (let k = 0; k < n; k++) { const a = k / n * 6.2832, b = (k + 1) / n * 6.2832; for (const y of [0.55, 1.05]) s.beam(at(a, r, h + y), at(b, r, h + y), 0.05, 0.05, GREY); s.beam(at(a, r, h), at(a, r, h + 1.05), 0.05, 0.05, GREY); }
  const steps = Math.round(h / 0.5), turn = (h * 1.35) / r; // stairs along the wall
  for (let k = 0; k < steps; k++) { const a = 0.4 + turn * k / steps, b = 0.4 + turn * (k + 1) / steps, y = h * k / steps, y1 = h * (k + 1) / steps; s.beam(at(a, r + 0.55, y + 0.2), at(b, r + 0.55, y1 + 0.2), 0.95, 0.07, GREY); for (const v of [0.75, 1.3]) s.beam(at(a, r + 1, y + v), at(b, r + 1, y1 + v), 0.05, 0.05, YELLOW); if (k % 3 === 0) { s.beam(at(a, r + 1, y + 0.2), at(a, r + 1, y + 1.3), 0.05, 0.05, YELLOW); s.beam(at(a, r, y - 0.7), at(a, r + 1, y + 0.15), 0.06, 0.06, GREY); } }
  for (const [a, q, k] of [[2.9, 0.34, SILVER], [3.05, 0.2, RED], [3.3, 0.26, GREEN]]) { s.tube([at(a, r - 0.1, 0.9), at(a, r + 1.4, 0.9), at(a, r + 1.8, 0.6), at(a, r + 1.9, 0.1)], q, k, 8); const p = at(a, r + 0.8, 0.9); s.tube([[p[0], 0.9, p[2]], [p[0], 1.7, p[2]]], 0.05, DARK, 5); s.tube([[p[0], 1.68, p[2]], [p[0], 1.74, p[2]]], 0.3, RED, 10); }
  for (const a of [1.9, 5.6]) { s.tube([at(a, r + 0.1, 0.6), at(a, r + 0.1, h - 0.4)], 0.09, RED, 6); s.tube([at(a + 0.5, r - 0.05, 1.3), at(a + 0.5, r + 0.25, 1.3)], 0.5, c.map((v) => v * 0.8), 12); }
  if (look >= 0) for (const a0 of [0, Math.PI]) { const name = 'ostrell', w = r * 1.35, t = w * 0.17; s.band(name, 14, (u, v) => at(a0 - (u - 0.5) * w / r, r + 0.045, h * 0.56 + (v - 0.5) * t), [0.85, 0.85, 0.83], 1, SKIN.mark); } // both ways read from outside
  return s.geometry();
}
