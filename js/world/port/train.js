// The freight train (locomotive toward -x, four kinds of wagons) and the railcar of the bridge. Rails: y = 0.17, 1.44 m apart.
import { Steel } from './build.js';
import { SKIN } from './materials.js';
import { BRIDGE } from './plan.js';
import { plate } from './facade.js';

const DARK = [0.03, 0.032, 0.036], GREY = [0.2, 0.21, 0.22], IRON = [0.06, 0.05, 0.045], YELLOW = [0.62, 0.36, 0.02], CREAM = [0.55, 0.52, 0.43], GLASS = [0.012, 0.016, 0.02], RUST = [0.16, 0.07, 0.04];
/** Two or three axles in their frame, springs between the wheels. */
function bogie(s, x, axles = 2, r = 0.46) {
  const half = axles === 3 ? 1.75 : 1; for (let k = 0; k < axles; k++) { const u = x - half + k * (2 * half) / (axles - 1); for (const f of [1, -1]) { s.tube([[u, r + 0.16, f * 0.66], [u, r + 0.16, f * 0.67], [u, r + 0.16, f * 0.79], [u, r + 0.16, f * 0.8]], [0.02, r, r, 0.02], [0.13, 0.11, 0.1], 14); s.block(u, r + 0.02, f * 0.99, 0.3, 0.28, 0.2, IRON); } }
  for (const f of [1, -1]) { s.beam([x - half - 0.45, r + 0.42, f * 0.98], [x + half + 0.45, r + 0.42, f * 0.98], 0.14, 0.2, IRON); for (let k = 0; k < axles - 1; k++) { const u = x - half + (k + 0.5) * (2 * half) / (axles - 1); for (const o of [-0.16, 0.16]) s.tube([[u + o, r - 0.02, f * 0.98], [u + o, r + 0.32, f * 0.98]], 0.09, GREY, 7); s.block(u, r - 0.1, f * 0.98, 0.62, 0.08, 0.16, IRON); } } s.block(x, 0.75, 0, 0.9, 0.22, 1.8, IRON);
}
function under(s, L, color = IRON) { // frame, couplers, buffers, brake gear
  s.box(-L, 0.98, -1.3, L, 1.2, 1.3, color); s.box(-L + 0.2, 0.7, -0.28, L - 0.2, 0.98, 0.28, IRON); bogie(s, -L + 2.1); bogie(s, L - 2.1);
  for (const e of [-1, 1]) { s.box(Math.min(e * L, e * (L + 0.42)), 0.88, -0.14, Math.max(e * L, e * (L + 0.42)), 1.1, 0.14, DARK); for (const z of [-0.88, 0.88]) s.tube([[e * L, 1.08, z], [e * (L + 0.3), 1.08, z], [e * (L + 0.31), 1.08, z], [e * (L + 0.36), 1.08, z], [e * (L + 0.361), 1.08, z]].sort((a, b) => a[0] - b[0]), e > 0 ? [0.08, 0.08, 0.22, 0.22, 0.01] : [0.01, 0.22, 0.22, 0.08, 0.08], GREY, 10); }
  s.tube([[-1.2, 0.72, 0.6], [0.6, 0.72, 0.6]], 0.2, GREY, 8); s.block(1.5, 0.55, -0.7, 0.9, 0.4, 0.5, GREY);
}
const ladder = (s, x, z, y0, y1, along = [1, 0]) => { for (const o of [-0.19, 0.19]) s.beam([x + along[0] * o, y0, z + along[1] * o], [x + along[0] * o, y1, z + along[1] * o], 0.035, 0.035, YELLOW); for (let y = y0 + 0.25; y < y1; y += 0.32) s.beam([x - along[0] * 0.19, y, z - along[1] * 0.19], [x + along[0] * 0.19, y, z + along[1] * 0.19], 0.025, 0.025, YELLOW); };
const WAGON = {
  flat(s) { under(s, 6.7, [0.13, 0.05, 0.03]); for (const x of [-6.1, 6.1]) for (const f of [1, -1]) s.block(x, 1.2, f * 1.1, 0.24, 0.12, 0.2, YELLOW); for (let x = -6; x <= 6; x += 1.5) for (const f of [1, -1]) s.box(x - 0.05, 0.99, f > 0 ? 1.3 : -1.36, x + 0.05, 1.2, f > 0 ? 1.36 : -1.3, IRON); },
  tank(s) {
    under(s, 6.6); const y = 2.72, R = 1.36, c = [0.3, 0.3, 0.285]; s.tube([-6.15, -6.05, -5.75, 5.75, 6.05, 6.15].map((x) => [x, y, 0]), [0.05, 0.9, R, R, 0.9, 0.05], c, 24, SKIN.car); for (const x of [-4.4, 0, 4.4]) { s.tube([[x - 0.07, y, 0], [x + 0.07, y, 0]], R + 0.025, GREY, 24); s.block(x, 1.2, 0, 0.5, 0.55, 2.1, IRON); }
    for (const f of [1, -1]) s.band('ostrell', 1, (u, v) => { const a = -0.36 + v * 0.8; return [f * (-3.3 + u * 6.4), y + Math.sin(a) * (R + 0.03), f * Math.cos(a) * (R + 0.03)]; }, [0.05, 0.22, 0.11], 6, SKIN.decal);
    s.tube([[0, y + R - 0.05, 0], [0, y + R + 0.3, 0], [0, y + R + 0.31, 0]], [0.42, 0.42, 0.02], GREY, 14); s.box(-1.7, y + R + 0.02, -0.75, 1.7, y + R + 0.07, 0.75, GREY, SKIN.mesh); for (const f of [1, -1]) { ladder(s, 1.4, f * (R + 0.16), 1.2, y + R + 0.1); for (const x of [-1.7, 1.7]) s.beam([x, y + R, f * 0.75], [x, y + R + 0.7, f * 0.75], 0.04, 0.04, YELLOW); s.beam([-1.7, y + R + 0.7, f * 0.75], [1.7, y + R + 0.7, f * 0.75], 0.04, 0.04, YELLOW); }
  },
  hopper(s) {
    under(s, 6.6); const c = [0.17, 0.2, 0.2], b = 1.42, t = 4.05; for (const f of [1, -1]) { const q = [[-6.3, 2.05, f * b], [6.3, 2.05, f * b], [6.3, t, f * b], [-6.3, t, f * b]]; s.quad(...(f > 0 ? q : [q[1], q[0], q[3], q[2]]), c); const p = [[-5.2, 1.25, f * 0.55], [5.2, 1.25, f * 0.55], [6.3, 2.05, f * b], [-6.3, 2.05, f * b]]; s.quad(...(f > 0 ? p : [p[1], p[0], p[3], p[2]]), c); for (let x = -6.2; x <= 6.21; x += 1.24) { s.box(x - 0.05, 2.05, f > 0 ? b : -b - 0.12, x + 0.05, t, f > 0 ? b + 0.12 : -b, c); } s.box(-6.35, t - 0.1, f > 0 ? b - 0.05 : -b - 0.15, 6.35, t + 0.08, f > 0 ? b + 0.15 : -b + 0.05, c); s.mark('norvant', 0, 3.15, f * (b + 0.135), [f, 0, 0], 5.8); }
    for (const e of [1, -1]) { const q = [[e * 6.3, 1.9, e * b], [e * 6.3, 1.9, -e * b], [e * 6.3, t, -e * b], [e * 6.3, t, e * b]]; s.quad(...q, c); ladder(s, e * 6.38, e * 0.9, 1.2, t, [0, 1]); }
    s.sheet(18, 6, (i, j) => { const u = i / 18, v = j / 6, h = Math.sin(v * Math.PI); return [-6.25 + 12.5 * u, t - 0.32 + h * (0.42 + 0.2 * Math.sin(u * 19) * Math.sin(u * 7 + 1)), b * (1 - 2 * v)]; }, (i, j) => { const k = 0.8 + 0.3 * ((i * 7 + j * 5) % 3) / 2; return [0.035 * k, 0.033 * k, 0.034 * k]; }, false, SKIN.stone);
  },
  box(s) {
    under(s, 6.7); const c = RUST, b = 1.38, t = 3.95; s.box(-6.6, 1.2, -b, 6.6, t, b, c, SKIN.ribs); s.sheet(1, 8, (i, j) => { const a = j / 8 * Math.PI; return [i ? 6.7 : -6.7, t + Math.sin(a) * 0.32, Math.cos(a) * (b + 0.08)]; }, () => [0.12, 0.12, 0.12]);
    for (const e of [1, -1]) { for (let j = 0; j < 8; j++) { const p = (k) => { const a = k / 8 * Math.PI; return [e * 6.6, t + Math.sin(a) * 0.32, Math.cos(a) * (b + 0.05)]; }, m = [e * 6.6, t, 0]; s.quad(...(e > 0 ? [m, p(j), p(j + 1), m] : [m, p(j + 1), p(j), m]), c); } ladder(s, e * 6.64, e * 0.9, 1.2, t, [0, 1]); }
    for (const [f, art] of [[1, 'graf0'], [-1, 'graf2']]) { for (const x of [-1.6, 1.6]) s.box(x - 1.55, 1.3, f > 0 ? b : -b - 0.09, x + 1.55, t - 0.12, f > 0 ? b + 0.09 : -b, [0.2, 0.09, 0.05]); for (const y of [1.24, t - 0.1]) s.box(-5.2, y, f > 0 ? b : -b - 0.14, 5.2, y + 0.08, f > 0 ? b + 0.14 : -b, IRON); s.mark(art, -f * 0.4, 2.45, f * (b + 0.11), [f, 0, 0], 5.2); s.mark('miruka', f * 4.6, 3.3, f * (b + 0.04), [f, 0, 0], 3); }
  },
};
export const WAGONS = Object.keys(WAGON);
/** What runs behind the locomotive, wagon by wagon; the flat ones carry a container. */
export const wagonKind = (i) => ['flat', 'flat', 'flat', 'tank', 'tank', 'tank', 'hopper', 'hopper', 'hopper', 'box', 'box', 'flat', 'flat'][i % 13];
export function wagonGeometry(kind = 'flat') { const s = new Steel(); WAGON[kind](s); return s.geometry(); }

/** Heavy diesel, 16 m, cab near the front (-x). */
export function locoGeometry() {
  const s = new Steel(), red = [0.2, 0.02, 0.012], skin = SKIN.car, b = 0.92;
  s.box(-8, 1.08, -1.48, 8, 1.42, 1.48, DARK); bogie(s, -5, 3, 0.5); bogie(s, 5, 3, 0.5); s.tube([[-2.2, 0.82, 0], [-2.1, 0.82, 0], [2.1, 0.82, 0], [2.2, 0.82, 0]], [0.3, 0.62, 0.62, 0.3], GREY, 12);
  for (const f of [1, -1]) { const z = f * 1.49; for (let k = 0; k < 20; k++) { const q = [[-8 + k * 0.8, 1.12, z], [-7.6 + k * 0.8, 1.12, z], [-7.3 + k * 0.8, 1.38, z], [-7.7 + k * 0.8, 1.38, z]]; s.quad(...(f > 0 ? q : [q[1], q[0], q[3], q[2]]), YELLOW); } }
  // The long hood: doors, louvres, radiator with its fans, exhaust.
  s.box(-3.1, 1.42, -b, 7.5, 3.75, b, red, skin); for (const f of [1, -1]) { const q = [[-3.1, 3.75, f * b], [7.5, 3.75, f * b], [7.5, 4.05, f * 0.55], [-3.1, 4.05, f * 0.55]]; s.quad(...(f > 0 ? q : [q[1], q[0], q[3], q[2]]), red, skin); } s.quad([-3.1, 4.05, 0.55], [7.5, 4.05, 0.55], [7.5, 4.05, -0.55], [-3.1, 4.05, -0.55], GREY);
  for (const f of [0, Math.PI]) s.place(0, 0, 0, f, () => { const m = f ? -1 : 1, X = (x0, x1) => (m > 0 ? [x0, x1] : [-x1, -x0]); for (let k = 0; k < 9; k++) { const [u, v] = X(-2.7 + k * 0.82, -1.98 + k * 0.82); plate(s, u, 1.6, v, 2.6, b, b + 0.03, red, skin); if (k % 3 === 1) plate(s, u + 0.08, 1.9, v - 0.08, 2.5, b + 0.03, b + 0.05, DARK, SKIN.ribs); } const [u, v] = X(5, 7.3); plate(s, u, 1.9, v, 3.6, b, b + 0.05, DARK, SKIN.ribs); const [p, q] = X(-3, 4.8); plate(s, p, 2.72, q, 2.8, b, b + 0.02, CREAM, skin); s.mark('hagane', (p + q) / 2, 3.28, b + 0.03, [1, 0, 0], 4.9, [0.8, 0.8, 0.8], { skin: SKIN.decal }); });
  for (const x of [3.7, 5.2, 6.7]) { s.tube([[x, 4.05, 0], [x, 4.2, 0], [x, 4.21, 0]], [0.56, 0.56, 0.5], GREY, 16); s.tube([[x, 4.16, 0], [x, 4.17, 0]], [0.5, 0.01], DARK, 16); } s.box(0.4, 4.05, -0.3, 1.4, 4.35, 0.3, DARK); s.box(-2.6, 4.05, -0.25, -1.2, 4.2, 0.25, GREY);
  // Cab with real windows, then the short nose.
  s.box(-6, 1.42, -1.45, -3.1, 3.95, 1.45, red, skin); s.quad([-6.12, 3.95, 1.5], [-3, 3.95, 1.5], [-3.1, 4.25, 0.9], [-6, 4.25, 0.9], GREY, skin); s.quad([-3, 3.95, -1.5], [-6.12, 3.95, -1.5], [-6, 4.25, -0.9], [-3.1, 4.25, -0.9], GREY, skin); s.quad([-6, 4.25, 0.9], [-3.1, 4.25, 0.9], [-3.1, 4.25, -0.9], [-6, 4.25, -0.9], GREY, skin); s.box(-6.14, 3.88, -1.52, -2.98, 3.97, 1.52, GREY);
  for (const f of [1, -1]) { for (const [x0, x1] of [[-5.6, -4.75], [-4.5, -3.65]]) { const z = f * 1.462, q = [[x0, 2.75, z], [x1, 2.75, z], [x1, 3.6, z], [x0, 3.6, z]]; s.quad(...(f > 0 ? q : [q[1], q[0], q[3], q[2]]), [0.5, 0.33, 0.14], SKIN.glow); s.beam([x0 - 0.04, 2.7, z], [x1 + 0.04, 2.7, z], 0.06, 0.06, DARK); s.beam([x0 - 0.04, 3.65, z], [x1 + 0.04, 3.65, z], 0.06, 0.06, DARK); } s.quad([-6.01, 2.75, f * 0.75 - 0.5], [-6.01, 2.75, f * 0.75 + 0.5], [-6.01, 3.65, f * 0.75 + 0.5], [-6.01, 3.65, f * 0.75 - 0.5], GLASS, skin); }
  s.box(-7.6, 1.42, -0.95, -6, 2.6, 0.95, red, skin); s.quad([-7.6, 2.6, -0.95], [-7.6, 2.6, 0.95], [-6, 2.75, 0.95], [-6, 2.75, -0.95], red, skin); for (let k = 0; k < 6; k++) s.quad([-7.62, 1.45, -0.95 + k * 0.32], [-7.62, 1.45, -0.79 + k * 0.32], [-7.62, 2.5, -0.55 + k * 0.32 > 0.95 ? 0.95 : -0.55 + k * 0.32], [-7.62, 2.5, Math.min(0.95, -0.71 + k * 0.32)], CREAM, skin);
  const lamp = (y, z, r, c) => { s.tube([[-7.72, y, z], [-7.62, y, z]], r + 0.05, DARK, 10); s.quad([-7.73, y - r, z - r], [-7.73, y - r, z + r], [-7.73, y + r, z + r], [-7.73, y + r, z - r], c, SKIN.glow); }; for (const z of [-0.8, 0.8]) lamp(1.65, z, 0.15, [9, 8, 6]); for (const z of [-0.17, 0.17]) { s.block(-6.1, 3.98, z, 0.25, 0.28, 0.3, DARK); s.quad([-6.24, 4.02, z - 0.1], [-6.24, 4.02, z + 0.1], [-6.24, 4.22, z + 0.1], [-6.24, 4.22, z - 0.1], [9, 8, 6], SKIN.glow); }
  // Walkways with their rails, steps, snow plough.
  for (const f of [1, -1]) { for (const [x0, x1] of [[-3, 7.9], [-7.9, -6.1]]) { const n = Math.max(1, Math.round((x1 - x0) / 1.5)); for (let k = 0; k <= n; k++) s.beam([x0 + (x1 - x0) * k / n, 1.42, f * 1.42], [x0 + (x1 - x0) * k / n, 2.45, f * 1.42], 0.04, 0.04, YELLOW); for (const y of [1.95, 2.45]) s.beam([x0, y, f * 1.42], [x1, y, f * 1.42], 0.04, 0.04, YELLOW); } for (const x of [-7.7, 7.7]) for (const y of [0.45, 0.78]) s.box(x - 0.3, y, f > 0 ? 1.1 : -1.5, x + 0.3, y + 0.05, f > 0 ? 1.5 : -1.1, YELLOW); }
  s.quad([-8.45, 0.25, 0], [-8, 0.25, 1.4], [-8, 1.05, 1.4], [-8.3, 1.05, 0], DARK); s.quad([-8, 0.25, -1.4], [-8.45, 0.25, 0], [-8.3, 1.05, 0], [-8, 1.05, -1.4], DARK); s.beam([-5.2, 4.25, 0.5], [-5.2, 5, 0.5], 0.03, 0.03, DARK); s.block(-4.2, 4.25, -0.3, 0.6, 0.16, 0.5, [0.4, 0.4, 0.38]);
  return s.geometry();
}

/** The railcar of the bridge, its middle at 0, on rails at y = 0: seated people behind lit windows, doors, bellows between the cars. */
export function railcarGeometry() {
  const s = new Steel(), { cars, pitch } = BRIDGE, green = [0.02, 0.13, 0.1], L = 8.1, W = 1.42, skin = SKIN.car, total = (cars * pitch) / 2;
  for (let c = 0; c < cars; c++) {
    const m = (c - (cars - 1) / 2) * pitch, a = c === 0 ? -1 : c === cars - 1 ? 1 : 0; s.box(m - L, 0.5, -W + 0.06, m + L, 0.72, W - 0.06, DARK);
    for (const f of [1, -1]) {
      const z = f * W, q = (x0, x1, y0, y1, o, col, k = skin) => (f > 0 ? s.quad([x0, y0, z + o], [x1, y0, z + o], [x1, y1, z + o], [x0, y1, z + o], col, k) : s.quad([x1, y0, z - o], [x0, y0, z - o], [x0, y1, z - o], [x1, y1, z - o], col, k));
      q(m - L, m + L, 0.7, 1.5, 0, green); q(m - L, m + L, 1.5, 1.6, 0.004, [0.6, 0.36, 0.05]); q(m - L, m + L, 1.6, 2.95, 0, CREAM); const e = [[m - L, 2.95, z], [m + L, 2.95, z], [m + L, 3.4, f * 1.05], [m - L, 3.4, f * 1.05]]; s.quad(...(f > 0 ? e : [e[1], e[0], e[3], e[2]]), CREAM, skin);
      for (let k = 0; k < 9; k++) {
        const x = m - L + 1.3 + k * 1.7, door = k % 4 === 1; if (door) { for (const o of [-0.37, 0.37]) { q(x + o - 0.35, x + o + 0.35, 0.72, 2.72, 0.008, green); q(x + o - 0.24, x + o + 0.24, 1.2, 2.55, 0.014, [0.85, 0.55, 0.27], SKIN.glow); } q(x - 0.01, x + 0.01, 0.72, 2.72, 0.02, DARK); q(x - 0.8, x + 0.8, 2.74, 2.8, 0.014, [1.8, 0.5, 0.08], SKIN.glow); continue; }
        q(x - 0.68, x + 0.68, 1.62, 2.7, 0.006, DARK); q(x - 0.62, x + 0.62, 1.68, 2.64, 0.012, [0.95, 0.62, 0.3], SKIN.glow); q(x - 0.62, x + 0.62, 2.32, 2.36, 0.02, DARK);
        for (const o of [-0.3, 0.32]) if ((k * 5 + c * 3 + (o > 0 ? 1 : 0) + (f > 0 ? 0 : 2)) % 3) { q(x + o - 0.2, x + o + 0.2, 1.68, 1.9, 0.018, [0.05, 0.04, 0.05], SKIN.paint); q(x + o - 0.09, x + o + 0.09, 1.9, 2.13, 0.018, [0.06, 0.04, 0.03], SKIN.paint); }
      }
      s.box(m - L + 2.5, 0.12, f > 0 ? 0.9 : -W + 0.05, m + L - 2.5, 0.5, f > 0 ? W - 0.05 : -0.9, GREY, SKIN.ribs);
    }
    s.quad([m - L, 3.4, 1.05], [m + L, 3.4, 1.05], [m + L, 3.4, -1.05], [m - L, 3.4, -1.05], GREY); for (const o of [-3.6, 2.6]) { s.box(m + o - 1.2, 3.4, -0.75, m + o + 1.2, 3.72, 0.75, [0.32, 0.33, 0.33]); for (const u of [-0.55, 0.55]) s.tube([[m + o + u, 3.72, 0], [m + o + u, 3.76, 0]], 0.36, DARK, 12); }
    for (const x of [-5.4, 5.4]) { for (const o of [-1, 1]) for (const z of [-0.72, 0.72]) s.tube([[m + x + o, 0.42, z - 0.07], [m + x + o, 0.42, z - 0.065], [m + x + o, 0.42, z + 0.065], [m + x + o, 0.42, z + 0.07]], [0.02, 0.42, 0.42, 0.02], [0.13, 0.11, 0.1], 12); for (const z of [-1, 1]) s.beam([m + x - 1.4, 0.45, z], [m + x + 1.4, 0.45, z], 0.12, 0.2, IRON); }
    if (a >= 0 && c < cars - 1) s.box(m + L, 0.75, -1.05, m + L + pitch - 2 * L, 3.1, 1.05, [0.02, 0.02, 0.022], SKIN.ribs);
    if (a) { // the driver's end: slanting screen, lamps, number
      const x = a * (total - 0.42), X = a * L + m, p = (u, y, z) => [u, y, a * z]; s.quad(p(x, 0.7, 1.3), p(x, 0.7, -1.3), p(x, 1.62, -1.3), p(x, 1.62, 1.3), green, skin); s.quad(p(x, 1.62, 1.25), p(x, 1.62, -1.25), p(x - a * 0.36, 2.85, -1.1), p(x - a * 0.36, 2.85, 1.1), GLASS, skin); s.quad(p(x - a * 0.36, 2.85, 1.1), p(x - a * 0.36, 2.85, -1.1), p(X, 3.4, -1.05), p(X, 3.4, 1.05), CREAM, skin); s.quad(p(x - a * 0.3, 2.62, 0.5), p(x - a * 0.3, 2.62, -0.5), p(x - a * 0.36, 2.83, -0.5), p(x - a * 0.36, 2.83, 0.5), [2.6, 1.2, 0.2], SKIN.glow);
      for (const f of [1, -1]) { const q = [p(X, 0.7, f * W), p(x, 0.7, f * 1.3), p(x - a * 0.36, 2.85, f * 1.1), p(X, 2.95, f * W)]; s.quad(...(f > 0 ? q : [...q].reverse()), CREAM, skin); s.quad(p(x + a * 0.012, 0.95, f * 0.95 + 0.17), p(x + a * 0.012, 0.95, f * 0.95 - 0.17), p(x + a * 0.012, 1.2, f * 0.95 - 0.17), p(x + a * 0.012, 1.2, f * 0.95 + 0.17), [5, 4.6, 3.6], SKIN.glow); } s.beam([x + a * 0.02, 1.64, 0], [x - a * 0.2, 2.35, 0.4], 0.025, 0.025, DARK);
    }
  }
  // Pantograph on the middle car.
  s.beam([-0.7, 3.45, 0], [0.5, 4.2, 0], 0.06, 0.06, GREY); s.beam([0.5, 4.2, 0], [-0.4, 4.85, 0], 0.05, 0.05, GREY); s.beam([-0.4, 4.87, -0.9], [-0.4, 4.87, 0.9], 0.08, 0.04, DARK); s.box(-1, 3.4, -0.6, 0.9, 3.5, 0.6, GREY);
  return s.geometry();
}
