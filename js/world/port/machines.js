// Machines, vehicles and small things of the port: container crane on wheels, the great gantry crane, stackers, vans, boats, drums.
// Each stands on y = 0 with its length along x.
import { Steel } from './build.js';
import { SKIN } from './materials.js';
import { GOLIATH } from './plan.js';

const DARK = [0.03, 0.032, 0.036], GREY = [0.2, 0.21, 0.22], YELLOW = [0.62, 0.36, 0.02], ORANGE = [0.6, 0.13, 0.015], RED = [0.34, 0.03, 0.02], BLUE = [0.02, 0.09, 0.3], GREEN = [0.03, 0.2, 0.12], WHITE = [0.55, 0.55, 0.52], WOOD = [0.27, 0.17, 0.09], GLASS = [0.02, 0.03, 0.035], RUBBER = [0.012, 0.012, 0.013], SILVER = [0.45, 0.46, 0.46];
const wheel = (s, x, z, r = 0.5, w = 0.35) => s.tube([[x, r, z - w / 2], [x, r, z - w / 2 + 0.01], [x, r, z + w / 2 - 0.01], [x, r, z + w / 2]], [0.02, r, r, 0.02], RUBBER, 12);

/** Crane on wheels over a container block; its legs stand 11.4 m to both sides (plan.js rtgs). */
export function rtgGeometry(glows) {
  const s = new Steel(), c = [0.55, 0.3, 0.02], H = 19;
  for (const z of [-11.4, 11.4]) {
    s.box(-5.4, 1.1, z - 0.7, 5.4, 2, z + 0.7, c); for (const x of [-4.6, -3.1, 3.1, 4.6]) wheel(s, x, z, 0.75, 0.6);
    for (const x of [-3.4, 3.4]) s.beam([x, 2, z], [x, H, z], 0.7, 0.7, c); s.beam([-3.4, H - 0.4, z], [3.4, H - 0.4, z], 0.6, 0.8, c); s.beam([-3.4, 3, z], [3.4, H - 1, z], 0.25, 0.25, c);
  }
  for (const x of [-3.4, 3.4]) { s.box(x - 0.45, H, -13, x + 0.45, H + 1.5, 13, c); for (let z = -12; z <= 12; z += 3) s.beam([x + Math.sign(x) * 0.9, H + 1.5, z], [x + Math.sign(x) * 0.9, H + 2.6, z], 0.06, 0.06, YELLOW); s.beam([x + Math.sign(x) * 0.9, H + 2.6, -13], [x + Math.sign(x) * 0.9, H + 2.6, 13], 0.07, 0.07, YELLOW); }
  s.box(-3.8, H + 1.5, 2, 3.8, H + 3.6, 6.4, WHITE); s.box(-1.1, H - 2.6, 6.6, 1.1, H - 0.2, 8.8, WHITE); s.box(-1.12, H - 2, 6.7, 1.12, H - 0.9, 8.85, [0.7, 0.85, 0.95], SKIN.glow);
  s.box(-6.1, 11.6, 3.2, 6.1, 11.9, 5.6, YELLOW); for (const x of [-2.6, 2.6]) for (const z of [3.5, 5.3]) s.beam([x, 11.9, z], [x, H + 1.5, z], 0.05, 0.05, DARK);
  for (const z of [-9, 0, 9.6]) for (const x of [-3.4, 3.4]) { s.block(x, H - 0.25, z, 0.8, 0.2, 0.6, [4.4, 4.9, 5.2], SKIN.glow); glows?.push({ x, y: H - 0.3, z, color: [0.9, 1, 1.1], size: 1.4 }); }
  for (const x of [-3.8, 3.8]) glows?.push({ x, y: H + 4, z: 4, color: [1.8, 0.7, 0.05], size: 1, blink: 1 });
  return s.geometry();
}

/** The great gantry crane over the ship on land, seen from most of the lap. */
export function goliathGeometry(glows) {
  const s = new Steel(), { x, half, z0, z1, high } = GOLIATH, c = [0.05, 0.2, 0.36], a = x - half, b = x + half, zm = (z0 + z1) / 2;
  for (const [z, thick] of [[z0, 3.4], [z1, 1.6]]) {
    for (const u of [a, b]) { s.block(u, 0.4, z, 8, 1.8, 2, DARK); s.beam([u, 2, z], [x + (u - x) * 0.55, high, z], thick, thick, c); }
    s.beam([a, 5, z], [b, 5, z], 1.4, 1.4, c); s.beam([a + 2, high * 0.55, z], [b - 2, high * 0.55, z], 1.2, 1.2, c);
  }
  for (const u of [x - 4.6, x + 4.6]) s.box(u - 1.2, high, z0 - 12, u + 1.2, high + 7, z1 + 9, c);
  for (let z = z0 - 11; z < z1 + 9; z += 8) for (const y of [high + 0.4, high + 6.4]) s.beam([x - 4, y, z], [x + 4, y, z], 0.7, 0.7, c);
  for (const [z, w] of [[zm - 12, 7], [zm + 24, 5]]) { s.box(x - 6.4, high + 7, z - w, x + 6.4, high + 11, z + w, WHITE, SKIN.ribs); for (const u of [-2, 2]) s.beam([x + u, 26, z], [x + u, high, z], 0.12, 0.12, DARK); s.block(x, 23, z, 6, 3, 2, YELLOW); }
  // Its name over the whole length, on both sides, in light.
  for (const f of [-1, 1]) { s.sign(6, x + f * 5.86, high + 3.5, zm, [0, 0, -f], 64, [2.3, 2.5, 2.7], 5.6); for (let z = z0 - 11; z < z1 + 9; z += 4) glows.push({ x: x + f * 5.9, y: high + 7.4, z, color: [0.5, 0.75, 1], size: 1 }); }
  for (const z of [z0 - 11, z1 + 8]) glows.push({ x, y: high + 12, z, color: [1.9, 0.07, 0.03], size: 3, blink: 1 });
  for (const z of [z0 + 10, zm, z1 - 10]) glows.push({ x, y: high - 0.6, z, color: [1.5, 1.7, 1.9], size: 3.6 });
  return s.geometry();
}

const lampPair = (s, x, y, z, color, f = 1) => { for (const k of [-z, z]) s.quad([x, y, k + f * 0.14], [x, y, k - f * 0.14], [x, y + 0.2, k - f * 0.14], [x, y + 0.2, k + f * 0.14], color, SKIN.glow); };
const MAKE = {
  reach(s) { // container stacker with its boom
    const c = [0.5, 0.27, 0.02];
    s.box(-4.2, 0.85, -1.15, 3.2, 1.5, 1.15, DARK); s.box(-3.2, 1.5, -1.45, 1.2, 2.05, 1.45, c); // frame, deck
    s.quad([-5, 1, 1.55], [-3.3, 0.8, 1.55], [-3.3, 2.5, 1.55], [-4.7, 2.3, 1.55], c); s.quad([-3.3, 0.8, -1.55], [-5, 1, -1.55], [-4.7, 2.3, -1.55], [-3.3, 2.5, -1.55], c); s.quad([-5, 1, -1.55], [-5, 1, 1.55], [-4.7, 2.3, 1.55], [-4.7, 2.3, -1.55], DARK); s.quad([-4.7, 2.3, 1.55], [-3.3, 2.5, 1.55], [-3.3, 2.5, -1.55], [-4.7, 2.3, -1.55], c); // counterweight
    for (const z of [-1.1, -0.35, 0.4, 1.15]) s.box(-5.03, 1.15, z - 0.18, -4.9, 1.45, z + 0.18, YELLOW);
    for (const f of [-1, 1]) { s.box(1.2, 1.95, f * 1.62 - 0.42, 3.7, 2.05, f * 1.62 + 0.42, c); s.box(-4.4, 1.62, f * 1.62 - 0.32, -2.7, 1.72, f * 1.62 + 0.32, c); wheel(s, 2.45, f * 1.62, 0.88, 0.8); wheel(s, -3.55, f * 1.62, 0.72, 0.6); s.tube([[2.45, 0.88, f * 2.03], [2.45, 0.88, f * 2.05]], [0.42, 0.36], c, 10); }
    for (const [x, z] of [[-1.5, -1.35], [-1.5, -0.1], [0.4, -1.35], [0.4, -0.1]]) s.beam([x, 2.05, z], [x * 0.8, 3.75, z], 0.09, 0.09, DARK); s.box(-1.35, 3.75, -1.42, 0.5, 3.85, -0.02, c); s.box(-1.4, 2.05, -1.33, 0.36, 2.65, -0.12, c); s.box(-1.32, 2.65, -1.3, 0.34, 3.72, -0.14, GLASS); // cab
    s.beam([-3.9, 3, 0.75], [2.2, 5.5, 0.75], 0.7, 0.8, c); s.beam([2, 5.42, 0.75], [5.2, 6.73, 0.75], 0.5, 0.58, GREY); s.beam([-3.8, 2.3, 0.75], [-3.8, 3.2, 0.75], 0.9, 0.5, DARK); for (const z of [0.42, 1.08]) { s.beam([0.6, 1.9, z], [1.1, 3.6, z], 0.24, 0.24, DARK); s.beam([1.1, 3.6, z], [1.6, 5.1, z], 0.14, 0.14, SILVER); }
    s.beam([5.2, 6.7, 0.75], [5.2, 5.5, 0.75], 0.42, 0.42, DARK); s.box(4.7, 5.2, -3, 5.7, 5.5, 3, c); for (const f of [-1, 1]) { s.box(4.9, 5.24, f * 4.4 - 1.4, 5.5, 5.44, f * 4.4 + 1.4, GREY); s.box(4.2, 5.15, f * 5.8 - 0.12, 6.2, 5.4, f * 5.8 + 0.12, c); }
    lampPair(s, 3.72, 1.6, 1.62, [6, 5.6, 4.6]); s.block(-0.4, 3.85, -0.7, 0.2, 0.22, 0.2, [5, 1.8, 0.1], SKIN.glow);
  },
  forklift(s) {
    s.box(-1.3, 0.4, -0.6, 0.9, 1.25, 0.6, ORANGE); s.box(-1.5, 0.4, -0.55, -0.9, 1.5, 0.55, DARK); for (const x of [-0.8, 0.7]) for (const z of [-0.55, 0.55]) wheel(s, x, z, 0.36, 0.28);
    for (const [x, z] of [[-0.8, -0.5], [-0.8, 0.5], [0.6, -0.5], [0.6, 0.5]]) s.beam([x, 1.2, z], [x, 2.25, z], 0.07, 0.07, DARK); s.box(-0.95, 2.2, -0.6, 0.7, 2.3, 0.6, DARK);
    for (const z of [-0.3, 0.3]) { s.beam([1, 0.1, z], [1, 3, z], 0.12, 0.1, DARK); s.box(1, 0.1, z - 0.07, 2.1, 0.16, z + 0.07, GREY); }
  },
  van(s) {
    s.box(-2.5, 0.4, -0.95, 1.4, 2.35, 0.95, WHITE); s.box(1.4, 0.4, -0.95, 2.5, 1.25, 0.95, WHITE); s.quad([2.2, 1.25, 0.9], [2.2, 1.25, -0.9], [1.4, 2.3, -0.9], [1.4, 2.3, 0.9], GLASS); for (const z of [-1, 1]) { const q = [[0.3, 1.35, z * 0.96], [1.35, 1.35, z * 0.96], [1.35, 2.1, z * 0.96], [0.3, 2.1, z * 0.96]]; s.quad(...(z > 0 ? q : [q[1], q[0], q[3], q[2]]), GLASS); s.quad(...(z > 0 ? [[1.4, 1.25, 0.9], [2.2, 1.25, 0.9], [1.4, 2.3, 0.9], [1.4, 2.3, 0.9]] : [[2.2, 1.25, -0.9], [1.4, 1.25, -0.9], [1.4, 2.3, -0.9], [1.4, 2.3, -0.9]]), GLASS); }
    for (const x of [-1.6, 1.6]) for (const z of [-0.85, 0.85]) wheel(s, x, z, 0.36, 0.24); lampPair(s, -2.52, 0.9, 0.75, [0.8, 0.02, 0.01], -1);
  },
  crates(s) { for (const [x, z, y, w, h] of [[-1, -0.5, 0, 1.2, 1], [0.4, -0.4, 0, 1.2, 1.2], [-0.4, -0.45, 1.2, 1.1, 0.8], [1.3, 0.6, 0, 0.9, 0.7], [-1.1, 0.7, 0, 1, 0.6]]) { s.block(x, y + 0.12, z, w, h, w * 0.85, WOOD); s.block(x, y, z, w, 0.1, w * 0.85, [0.16, 0.1, 0.05]); for (const u of [-0.42, 0.42]) s.block(x + u * w, y + 0.12, z, 0.1, h, w * 0.88, [0.2, 0.12, 0.06]); } },
  cones(s) { for (const x of [-1.2, 0, 1.2]) { s.block(x, 0, 0, 0.42, 0.04, 0.42, RUBBER); s.tube([[x, 0.04, 0], [x, 0.3, 0], [x, 0.31, 0], [x, 0.48, 0], [x, 0.49, 0], [x, 0.72, 0]], [0.16, 0.11, 0.11, 0.075, 0.075, 0.025], ORANGE, 8); } },
  drums(s) { for (const [x, z, y, c] of [[-0.9, -0.3, 0, BLUE], [-0.25, -0.35, 0, BLUE], [0.4, -0.3, 0, RED], [-0.55, 0.3, 0, GREEN], [0.12, 0.3, 0, BLUE], [-0.6, -0.1, 0.88, RED], [1.05, 0.2, 0, YELLOW]]) s.tube([[x, y, z], [x, y + 0.29, z], [x, y + 0.3, z], [x, y + 0.58, z], [x, y + 0.59, z], [x, y + 0.87, z], [x, y + 0.86, z]], [0.29, 0.29, 0.31, 0.31, 0.29, 0.29, 0.02], c, 10); },
  plates(s) { for (let k = 0; k < 6; k++) s.block(0.15 * (k % 3), 0.2 + k * 0.16, 0.1 * (k % 2), 6.4 - 0.3 * (k % 4), 0.06, 2.4, [0.2, 0.1, 0.06]); for (const x of [-2, 2]) s.block(x, 0, 0, 0.3, 0.2, 2.6, WOOD); },
  nets(s) { for (const [x, z, r] of [[-1, 0, 0.9], [0.5, 0.2, 1.1], [1.5, -0.4, 0.7]]) s.tube([[x, 0, z], [x, r * 0.45, z], [x, r * 0.8, z], [x, r * 0.95, z]], [r, r * 0.92, r * 0.55, 0.05], [0.03, 0.14, 0.13], 9); for (let k = 0; k < 6; k++) s.block(-1.4 + k * 0.5, 0.55 + 0.1 * (k % 2), 0.5, 0.26, 0.26, 0.26, ORANGE); },
  car(s, far) { // painted by the instance colour: vertex colours stay near white
    const w = [1, 1, 1], g = [0.03, 0.04, 0.05];
    s.box(-2.15, 0.35, -0.86, 2.15, 0.85, 0.86, w); s.quad([-2.15, 0.85, 0.86], [2.15, 0.85, 0.86], [1.9, 0.95, 0.8], [-2, 0.98, 0.8], w);
    const a = [[-1.9, 0.86], [1.05, 0.86], [0.35, 1.42], [-1.35, 1.42]];
    for (const f of [1, -1]) { const p = a.map(([x, y], i) => [x, y, f * (i < 2 ? 0.8 : 0.62)]); s.quad(...(f > 0 ? p : [p[1], p[0], p[3], p[2]]), g); }
    s.quad([1.05, 0.86, 0.8], [1.05, 0.86, -0.8], [0.35, 1.42, -0.62], [0.35, 1.42, 0.62], g); s.quad([-1.9, 0.86, -0.8], [-1.9, 0.86, 0.8], [-1.35, 1.42, 0.62], [-1.35, 1.42, -0.62], g); s.quad([-1.35, 1.42, 0.62], [0.35, 1.42, 0.62], [0.35, 1.42, -0.62], [-1.35, 1.42, -0.62], w);
    if (!far) for (const x of [-1.35, 1.35]) for (const z of [-0.78, 0.78]) wheel(s, x, z, 0.33, 0.22);
  },
  boat(s) { // fishing boat in the water, 14 m
    const y = -2.1, hull = [0.03, 0.12, 0.26], P = (t) => 2 * Math.sqrt(Math.max(0, 1 - Math.max(0, (t - 0.45) / 0.55) ** 2)) * (t < 0.1 ? 0.86 : 1);
    for (const f of [1, -1]) s.sheet(14, 2, (i, j) => { const t = i / 14; return [-7 + 14 * t + j * 0.5 * t, y - 0.7 + j * 0.95 + t * t * j * 0.55, f * P(t) * (0.72 + 0.14 * j)]; }, (i, j) => (j < 1 ? RED : hull), f < 0);
    s.box(-6.9, y + 0.8, -1.6, 4, y + 0.9, 1.6, WOOD); s.box(-4.6, y + 0.9, -1.15, -1.4, y + 3.3, 1.15, WHITE); s.box(-4.62, y + 2.2, -1.17, -1.38, y + 2.95, 1.17, [1.5, 1.1, 0.6], SKIN.glow); s.box(-4.9, y + 3.3, -1.4, -1.1, y + 3.42, 1.4, hull);
    s.beam([-0.6, y + 0.9, 0], [-0.6, y + 7.4, 0], 0.14, 0.14, WHITE); s.beam([-0.6, y + 2, 0], [4.6, y + 5.6, 0], 0.1, 0.1, WHITE); s.beam([-0.6, y + 7.2, 0], [6.8, y + 2, 0], 0.03, 0.03, DARK);
    for (let k = 0; k < 7; k++) s.block(1 + k * 0.8, y + 3.3 + k * 0.25, 0, 0.18, 0.2, 0.18, [4, 4, 3.4], SKIN.glow);
  },
  section(s) { // a slice of a ship's hull on blocks
    const c = [0.3, 0.09, 0.045];
    for (const x of [-4, 4]) for (const z of [-4, 0, 4]) s.block(x, 0, z, 1.2, 1.3, 1.6, WOOD);
    s.box(-6, 1.3, -5.4, 6, 1.6, 5.4, c); for (const z of [-5.4, 5.1]) s.box(-6, 1.6, z, 6, 10, z + 0.3, c, SKIN.paint); s.box(-6, 5.6, -5.4, 6, 5.8, 5.4, c); s.box(-6, 9.8, -5.4, 6, 10, 5.4, c);
    for (let x = -6; x <= 6; x += 2) for (const z of [-5, 4.7]) s.box(x - 0.1, 1.6, z, x + 0.1, 9.8, z + 0.3, [0.36, 0.13, 0.06]);
    for (const x of [-6.6, 6.6]) for (const y of [3.6, 7.4]) s.beam([x, y, -5.4], [x, y, 5.4], 0.5, 0.06, YELLOW);
  },
};
export const PROPS = Object.keys(MAKE);
export function propGeometry(kind, far = false) { const s = new Steel(); MAKE[kind](s, far); return s.geometry(); }

/** Tower of a wind turbine; its rotor of three blades turns apart from it, around x at y = high. */
export function turbineGeometry(high) { const s = new Steel(); s.tube([[0, 0, 0], [0, high, 0]], [2, 1.1], WHITE, 14); s.box(-3.6, high - 1.4, -1.5, 3, high + 1.4, 1.5, WHITE); return s.geometry(); }
export function rotorGeometry(r) {
  const s = new Steel(); s.tube([[0, 0, 0], [1.2, 0, 0], [2, 0, 0]], [1.3, 1.2, 0.05], WHITE, 10);
  for (let k = 0; k < 3; k++) { const a = (k / 3) * 6.2832, d = (t, w) => [0.6, Math.sin(a) * t + Math.cos(a) * w, Math.cos(a) * t - Math.sin(a) * w], p = [d(0.8, -0.5), d(r * 0.25, -1.4), d(r, -0.15), d(r, 0.15)], q = [d(0.8, -0.5), d(r, 0.15), d(r * 0.3, 0.7), d(0.8, 0.5)]; for (const f of [p, q]) { s.quad(...f, WHITE); s.quad(...[...f].reverse(), WHITE); } }
  return s.geometry();
}

/** Signs over the road where a part of the lap begins: its number, its name, its colour. */
export function gateGeometry(gates, zones, glows) {
  const s = new Steel();
  for (const { a, b, zone, tx, tz } of gates) {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]), z = zones[zone], c = z.color, r = [-tz, 0, tx], m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], at = (u, y, o = 0) => [m[0] + r[0] * u - tx * o, y, m[1] + r[2] * u - tz * o], w = Math.min(16, l - 4), y0 = 7, y1 = 10.4;
    for (const p of [a, b]) { s.beam([p[0], 0, p[1]], [p[0], y1 + 0.4, p[1]], 0.5, 0.5, GREY); s.block(p[0], 0, p[1], 1.1, 0.8, 1.1, YELLOW); }
    for (const y of [y0 + 0.5, y1 + 0.1]) s.beam([a[0], y, a[1]], [b[0], y, b[1]], 0.35, 0.35, GREY);
    const panel = (u0, u1, o, color, skin) => s.quad(at(u0, y0, o), at(u1, y0, o), at(u1, y1, o), at(u0, y1, o), color, skin);
    s.quad(at(w / 2, y0, 0.2), at(-w / 2, y0, 0.2), at(-w / 2, y1, 0.2), at(w / 2, y1, 0.2), DARK);
    panel(-w / 2, w / 2, 0.3, [0.17, 0.17, 0.155], SKIN.glow); s.quad(at(-w / 2 + 3.6, y0 + 0.14, 0.33), at(w / 2 - 0.14, y0 + 0.14, 0.33), at(w / 2 - 0.14, y1 - 0.14, 0.33), at(-w / 2 + 3.6, y1 - 0.14, 0.33), c.map((v) => v * 0.42), SKIN.glow);
    const n = at(-w / 2 + 1.8, (y0 + y1) / 2, 0.36), t = at(1.75, (y0 + y1) / 2, 0.36);
    s.sign(26, ...n, r, 2.9, [0.02, 0.02, 0.02], 2.9, zone / 7, (zone + 1) / 7); s.sign(z.word, ...t, r, w - 4.2, [1.6, 1.6, 1.55], 1.7);
    for (const u of [-w / 2, w / 2]) { const p = at(u, y1 + 0.6); glows.push({ x: p[0], y: p[1], z: p[2], color: c.map((v) => v * 2.2 + 0.05), size: 1.2 }); }
  }
  return s.geometry();
}

/** Wire fence along lines of points [x, z]: posts, a rail, three wires on top. */
export function fenceGeometry(lines) {
  const s = new Steel();
  for (const line of lines) for (let i = 0; i < line.length; i++) {
    const a = line[i], b = line[i + 1];
    s.beam([a[0], 0, a[1]], [a[0], 2.5, a[1]], 0.07, 0.07, GREY);
    if (!b) continue;
    s.beam([a[0], 2.2, a[1]], [b[0], 2.2, b[1]], 0.05, 0.05, GREY); s.beam([a[0], 2.46, a[1]], [b[0], 2.46, b[1]], 0.02, 0.02, GREY);
    const q = [[a[0], 0.1, a[1]], [b[0], 0.1, b[1]], [b[0], 2.2, b[1]], [a[0], 2.2, a[1]]]; s.quad(...q, GREY, SKIN.mesh); s.quad(q[1], q[0], q[3], q[2], GREY, SKIN.mesh);
  }
  return s.geometry();
}
