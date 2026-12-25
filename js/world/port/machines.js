// Machines, vehicles and small things of the port: container crane on wheels, the great gantry crane, stackers, vans, boats, drums.
// Each stands on y = 0 with its length along x.
import { Steel } from './build.js';
import { SKIN } from './materials.js';
import { COMPANIES, markShape } from './brands.js';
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
  s.box(-3.8, H + 1.5, 2, 3.8, H + 2, 6.4, c); for (const x of [-3.4, 3.4]) for (const z of [2.6, 5.8]) s.tube([[x - 0.1, H + 1.85, z], [x + 0.1, H + 1.85, z]], 0.35, DARK, 12); s.tube([[-2.6, H + 2.8, 3.4], [2.6, H + 2.8, 3.4]], 0.62, DARK, 14); s.box(-3, H + 2, 4.5, 3, H + 3.5, 6.2, WHITE, SKIN.ribs);
  // Cabin with a floor of glass, hung from the trolley.
  s.box(-1.1, H - 0.6, 6.6, 1.1, H - 0.2, 8.8, WHITE); s.box(-1.1, H - 2.6, 7.9, 1.1, H - 0.6, 8.8, WHITE); s.box(-1.05, H - 2.55, 6.7, 1.05, H - 0.6, 7.9, [0.34, 0.42, 0.46], SKIN.glow); for (const x of [-1.08, 1.08]) for (const z of [6.65, 7.85]) s.beam([x, H - 2.6, z], [x, H - 0.5, z], 0.1, 0.1, WHITE); s.block(0, H - 2.4, 7.4, 0.5, 1.2, 0.45, DARK);
  // Diesel house and stairs at one leg, tank at the other, number plates, cable loops, bracing between the legs.
  s.box(-2.6, 2, -12.3, 2.6, 4.3, -10.75, WHITE, SKIN.ribs); s.tube([[2, 4.3, -11.5], [2, 6.2, -11.5]], 0.12, SILVER, 8); s.tube([[-1.8, 2.7, 11.4], [-1.79, 2.7, 11.4], [1.79, 2.7, 11.4], [1.8, 2.7, 11.4]], [0.05, 0.6, 0.6, 0.05], GREY, 12);
  for (const z of [-11.4, 11.4]) { s.beam([3.4, 3, z], [-3.4, H - 1, z], 0.25, 0.25, c); s.beam([-3.4, 9.6, z], [3.4, 9.6, z], 0.4, 0.4, c); for (const x of [-5.5, 5.5]) { for (let k = 0; k < 5; k++) s.box(x - 0.06, 1.1 + k * 0.18, z - 0.7, x + 0.06, 1.28 + k * 0.18, z + 0.7, k % 2 ? DARK : YELLOW); s.block(x, 2, z, 0.25, 0.3, 0.25, [4.6, 1.5, 0.08], SKIN.glow); } }
  for (let y = 2.2, k = 0; y < H - 3; y += 3.4, k++) { const a = k % 2 ? 1.6 : -1.6, z = 12.5; s.beam([a, y, z], [-a, y + 3.4, z], 0.14, 0.7, GREY); for (const u of [0.55, 1]) s.beam([a, y + u, z + 0.35], [-a, y + 3.4 + u, z + 0.35], 0.045, 0.045, YELLOW); s.block(-a, y + 3.36, z - 0.2, 1, 0.08, 1.1, GREY); }
  for (const f of [1, -1]) { s.mark('hagane', f * 3.88, H + 0.75, -5.4, [0, 0, -f], 6.6, [1.2, 1.15, 1.05]); for (const u of [-1, 1]) s.box(f > 0 ? 3.86 : -3.87, H + 0.1, u * 12 - 0.8, f > 0 ? 3.87 : -3.86, H + 1.4, u * 12 + 0.8, u > 0 ? DARK : YELLOW); }
  for (let z = -11; z < 1; z += 2) s.tube([[-4.3, H + 1.3, z], [-4.3, H + 0.5, z + 0.5], [-4.3, H + 0.3, z + 1], [-4.3, H + 0.5, z + 1.5], [-4.3, H + 1.3, z + 2]], 0.05, DARK, 4);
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
    const X = (y, f) => x + f * half * (1 - 0.45 * (y - 2) / (high - 2)); for (const [y0, y1] of [[6, 19], [20, 33], [35.5, 47], [48, 60]]) for (const f of [1, -1]) s.beam([X(y0, f), y0, z], [X(y1, -f), y1, z], 0.55, 0.55, c); for (const y of [19.5, 47.5]) s.beam([X(y, 1), y, z], [X(y, -1), y, z], 0.7, 0.7, c);
    for (const u of [a, b]) for (const o of [-2.9, -1, 1, 2.9]) s.tube([[u + o, 0.55, z - 0.6], [u + o, 0.55, z - 0.59], [u + o, 0.55, z + 0.59], [u + o, 0.55, z + 0.6]], [0.1, 0.55, 0.55, 0.1], GREY, 12);
    if (thick > 2) { s.box(b + 1, 2, z - 1, b + 2.8, high + 2, z + 0.8, GREY, SKIN.mesh); for (let y = 6; y < high; y += 5) s.box(b + 0.9, y, z - 1.1, b + 2.9, y + 0.2, z + 0.9, YELLOW); for (let y = 6; y < high - 4; y += 9) s.beam([b + 1, y, z], [X(y, 1), y, z], 0.3, 0.3, c); }
  }
  for (const u of [x - 4.6, x + 4.6]) s.box(u - 1.2, high, z0 - 12, u + 1.2, high + 7, z1 + 9, c);
  for (let z = z0 - 11; z < z1 + 9; z += 8) for (const y of [high + 0.4, high + 6.4]) s.beam([x - 4, y, z], [x + 4, y, z], 0.7, 0.7, c);
  for (const f of [1, -1]) { const u = x + f * 5.95; for (const y of [0.55, 1.1]) s.beam([u, high + 7 + y, z0 - 12], [u, high + 7 + y, z1 + 9], 0.07, 0.07, YELLOW); for (let z = z0 - 12; z <= z1 + 9; z += 3.3) s.beam([u, high + 7, z], [u, high + 8.1, z], 0.06, 0.06, YELLOW); for (let z = z0 - 8; z < z1 + 6; z += 6) s.box(x + f * 4.6 - 1.28, high + 0.3, z - 0.12, x + f * 4.6 + 1.28, high + 6.7, z + 0.12, c); }
  s.box(x - 3, high - 4.4, z1 - 26, x + 0.4, high - 0.6, z1 - 22, WHITE); s.box(x - 3.05, high - 3.6, z1 - 26.05, x + 0.45, high - 1.6, z1 - 21.95, [1.3, 1.1, 0.7], SKIN.glow);
  for (const [z, w] of [[zm - 12, 7], [zm + 24, 5]]) { s.box(x - 6.4, high + 7, z - w, x + 6.4, high + 11, z + w, WHITE, SKIN.ribs); for (const u of [-2, 2]) s.beam([x + u, 26, z], [x + u, high, z], 0.12, 0.12, DARK); s.block(x, 23, z, 6, 3, 2, YELLOW); }
  // Its name over the whole length, on both sides, in light.
  for (const f of [-1, 1]) { s.mark('port', x + f * 5.86, high + 3.5, zm, [0, 0, -f], 36, [2.5, 2.6, 2.8]); for (let z = z0 - 11; z < z1 + 9; z += 4) glows.push({ x: x + f * 5.9, y: high + 7.4, z, color: [0.5, 0.75, 1], size: 1 }); }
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
  crates(s) { for (const [x, z, y, w, h] of [[-1, -0.5, 0, 1.2, 1], [0.4, -0.4, 0, 1.2, 1.2], [-0.4, -0.45, 1.2, 1.1, 0.8], [1.3, 0.6, 0, 0.9, 0.7], [-1.1, 0.7, 0, 1, 0.6]]) { s.block(x, y + 0.12, z, w, h, w * 0.85, WOOD); s.block(x, y, z, w, 0.1, w * 0.85, [0.16, 0.1, 0.05]); for (const u of [-0.42, 0.42]) s.block(x + u * w, y + 0.12, z, 0.1, h, w * 0.88, [0.2, 0.12, 0.06]); } },
  cones(s) { for (const x of [-1.2, 0, 1.2]) { s.block(x, 0, 0, 0.42, 0.04, 0.42, RUBBER); s.tube([[x, 0.04, 0], [x, 0.3, 0], [x, 0.31, 0], [x, 0.48, 0], [x, 0.49, 0], [x, 0.72, 0]], [0.16, 0.11, 0.11, 0.075, 0.075, 0.025], ORANGE, 8); } },
  drums(s) { for (const [x, z, y, c] of [[-0.9, -0.3, 0, BLUE], [-0.25, -0.35, 0, BLUE], [0.4, -0.3, 0, RED], [-0.55, 0.3, 0, GREEN], [0.12, 0.3, 0, BLUE], [-0.6, -0.1, 0.88, RED], [1.05, 0.2, 0, YELLOW]]) s.tube([[x, y, z], [x, y + 0.29, z], [x, y + 0.3, z], [x, y + 0.58, z], [x, y + 0.59, z], [x, y + 0.87, z], [x, y + 0.86, z]], [0.29, 0.29, 0.31, 0.31, 0.29, 0.29, 0.02], c, 10); },
  plates(s) { for (let k = 0; k < 6; k++) s.block(0.15 * (k % 3), 0.2 + k * 0.16, 0.1 * (k % 2), 6.4 - 0.3 * (k % 4), 0.06, 2.4, [0.2, 0.1, 0.06]); for (const x of [-2, 2]) s.block(x, 0, 0, 0.3, 0.2, 2.6, WOOD); },
  nets(s) { for (const [x, z, r] of [[-1, 0, 0.9], [0.5, 0.2, 1.1], [1.5, -0.4, 0.7]]) s.tube([[x, 0, z], [x, r * 0.45, z], [x, r * 0.8, z], [x, r * 0.95, z]], [r, r * 0.92, r * 0.55, 0.05], [0.03, 0.14, 0.13], 9); for (let k = 0; k < 6; k++) s.block(-1.4 + k * 0.5, 0.55 + 0.1 * (k % 2), 0.5, 0.26, 0.26, 0.26, ORANGE); },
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
export function propGeometry(kind) { const s = new Steel(); MAKE[kind](s); return s.geometry(); }

/** Tower of a wind turbine; its rotor of three blades turns apart from it, around x at y = high. */
export function turbineGeometry(high) { const s = new Steel(); s.tube([[0, 0, 0], [0, high, 0]], [2, 1.1], WHITE, 14); s.box(-3.6, high - 1.4, -1.5, 3, high + 1.4, 1.5, WHITE); return s.geometry(); }
export function rotorGeometry(r) {
  const s = new Steel(); s.tube([[0, 0, 0], [1.2, 0, 0], [2, 0, 0]], [1.3, 1.2, 0.05], WHITE, 10);
  for (let k = 0; k < 3; k++) { const a = (k / 3) * 6.2832, d = (t, w) => [0.6, Math.sin(a) * t + Math.cos(a) * w, Math.cos(a) * t - Math.sin(a) * w], p = [d(0.8, -0.5), d(r * 0.25, -1.4), d(r, -0.15), d(r, 0.15)], q = [d(0.8, -0.5), d(r, 0.15), d(r * 0.3, 0.7), d(0.8, 0.5)]; for (const f of [p, q]) { s.quad(...f, WHITE); s.quad(...[...f].reverse(), WHITE); } }
  return s.geometry();
}

/** Sign of the station on an arm over the road, with its clock. gate { a, b, tx, tz }: b stays free. */
export function stationSignGeometry({ a, b, tx, tz }, glows) {
  const s = new Steel(), l = Math.hypot(b[0] - a[0], b[1] - a[1]), yaw = Math.atan2(tx, tz) + Math.PI, c = [0.05, 0.12, 0.1], f = Math.sign((b[0] - a[0]) * Math.cos(yaw) - (b[1] - a[1]) * Math.sin(yaw)), end = l * 0.66;
  s.place(a[0], 0, a[1], yaw, () => { // the road runs toward -z, the arm toward f * x
    s.block(0, 0, 0, 1.2, 0.7, 1.2, [0.22, 0.21, 0.19], SKIN.stone); for (const [x, z] of [[-0.3, -0.3], [0.3, -0.3], [0.3, 0.3], [-0.3, 0.3]]) s.beam([x, 0.6, z], [x, 9.6, z], 0.13, 0.13, c);
    for (let y = 1; y < 9; y += 1.1) for (const z of [-0.3, 0.3]) s.beam([-0.3, y, z], [0.3, y + 1.1, z], 0.06, 0.06, c);
    for (const z of [-0.3, 0.3]) { s.beam([0, 8.2, z], [f * end, 8.2, z], 0.14, 0.14, c); s.beam([0, 9.4, z], [f * end, 8.7, z], 0.14, 0.14, c); const n = 11; for (let k = 0; k < n; k++) { const p = (u, up) => [f * end * u, up ? 9.4 - 0.7 * u : 8.2, z]; s.beam(p(k / n, k % 2), p((k + 1) / n, !(k % 2)), 0.06, 0.06, c); } }
    const x = f * (end - 5.1), y = 7.05; for (const o of [-3.6, 3.6]) s.beam([x + o, 8.2, 0], [x + o, y + 0.8, 0], 0.07, 0.07, DARK);
    s.box(x - 4.7, y - 0.97, -0.09, x + 4.7, y + 0.97, 0.09, DARK); s.mark('rail', x, y, 0.11, [1, 0, 0], 9.3, [1.42, 1.42, 1.36]); s.mark('rail', x, y, -0.11, [-1, 0, 0], 9.3, [1.42, 1.42, 1.36]);
    const u = f * 2.5; s.beam([u, 8.2, 0], [u, 7.95, 0], 0.09, 0.09, DARK); s.tube([[u, 6.95, -0.17], [u, 6.95, 0.17]], 1.02, DARK, 24); for (const e of [1, -1]) s.mark('clock', u, 6.95, e * 0.18, [e, 0, 0], 1.96, [1.75, 1.7, 1.55]);
  });
  const at = (v, y) => ({ x: a[0] + f * v * Math.cos(yaw), y, z: a[1] - f * v * Math.sin(yaw) }); glows.push({ ...at(2.5, 6.95), color: [0.5, 0.47, 0.38], size: 1.6 }, { ...at(end, 9), color: [1.6, 0.08, 0.03], size: 1, blink: 1 });
  return s.geometry();
}

/** Names of parts of the lap on what stands beside the road: around a tank, along an old wooden hull on trestles (plan.js titles). */
export function titleGeometry({ refinery, sea }, glows) {
  const s = new Steel();
  if (refinery) s.place(refinery.x, 0, refinery.z, refinery.yaw, () => {
    const r = 7.47, w = 14, high = w / markShape('refinery'); s.band('refinery', 24, (u, v) => { const a = (u - 0.5) * w / r; return [Math.sin(a) * r, 5.4 + v * high, Math.cos(a) * r]; }, [1.5, 1.5, 1.45]);
    for (const a of [-0.8, 0, 0.8]) { const p = (r2, y) => [Math.sin(a) * r2, y, Math.cos(a) * r2]; s.beam(p(7.3, 12.2), p(9.6, 12.7), 0.09, 0.09, GREY); s.block(...p(9.6, 12.4), 0.8, 0.25, 0.5, [5, 4.8, 4.2], SKIN.glow); }
  });
  if (sea) s.place(sea.x, 0, sea.z, sea.yaw, () => {
    const L = 7.6, hull = [0.03, 0.1, 0.19], low = [0.2, 0.035, 0.02], bow = (t) => Math.max(0, (t - 0.55) / 0.45), beam = (t) => 2.3 * Math.sqrt(Math.max(0.0004, 1 - bow(t) ** 2.4)) * (t < 0.12 ? 0.82 + t * 1.5 : 1);
    const at = (t, h, f) => [-L + t * 2 * L + bow(t) * h * 0.9, 1.05 + 0.5 * bow(t) ** 2 + h * (3.5 + 1.7 * bow(t) ** 2 + 0.35 * (1 - t) ** 3), f * beam(t) * (0.16 + 0.84 * Math.sin(Math.min(1, h * 1.25) * 1.5708) ** 0.7)];
    for (const f of [1, -1]) { s.sheet(26, 8, (i, j) => at(i / 26, j / 8, f), (i, j) => (j < 3 ? low : j < 8 ? hull : [0.45, 0.42, 0.34]), f < 0); for (const h of [0.36, 0.98]) { const p = []; for (let i = 0; i <= 26; i++) { const q = at(i / 26, h, f); p.push([q[0], q[1], q[2] + f * 0.03]); } s.tube(p, h > 0.9 ? 0.09 : 0.045, h > 0.9 ? [0.3, 0.2, 0.1] : [0.4, 0.37, 0.3], 5); } }
    for (let j = 0; j < 8; j++) s.quad(at(0, j / 8, -1), at(0, j / 8, 1), at(0, (j + 1) / 8, 1), at(0, (j + 1) / 8, -1), j < 3 ? low : hull); s.sheet(26, 1, (i, j) => { const p = at(i / 26, 0.9, j ? 1 : -1); return p; }, () => WOOD, true);
    const name = (u, v, f) => { const t = 0.1 + (f > 0 ? u : 1 - u) * 0.76, p = at(t, 0.42 + v * 0.5, f); return [p[0], p[1], p[2] + f * 0.05]; }; for (const f of [1, -1]) s.band('sea', 22, (u, v) => name(u, v, f), [1.3, 1.26, 1.15], 5);
    s.box(-5.6, 4.1, -1.2, -2.4, 6.5, 1.2, [0.46, 0.43, 0.36]); s.box(-5.8, 6.5, -1.4, -2.1, 6.66, 1.4, hull); for (const f of [1, -1]) for (const x of [-4.9, -3.5]) { const q = [[x - 0.45, 5.3, f * 1.22], [x + 0.45, 5.3, f * 1.22], [x + 0.45, 6.1, f * 1.22], [x - 0.45, 6.1, f * 1.22]]; s.quad(...(f > 0 ? q : [q[1], q[0], q[3], q[2]]), [1.3, 0.75, 0.32], SKIN.glow); }
    s.beam([0.6, 4, 0], [0.6, 11, 0], 0.17, 0.17, WOOD); s.beam([0.6, 5, 0], [4.8, 8.6, 0], 0.11, 0.11, WOOD); for (const [p, q] of [[[0.6, 10.8, 0], [7.8, 7.1, 0]], [[0.6, 10.8, 0], [-7.4, 5, 0]], [[0.6, 10.8, 0], [0.2, 4.8, 2.2]], [[0.6, 10.8, 0], [0.2, 4.8, -2.2]]]) s.beam(p, q, 0.03, 0.03, DARK);
    for (const x of [-5, -1.6, 1.8, 4.6]) { s.box(x - 0.2, 0, -1.1, x + 0.2, 1.15, 1.1, WOOD); for (const f of [1, -1]) s.beam([x, 0, f * 2.9], [x, 2.9, f * 1.95], 0.17, 0.17, WOOD); }
    for (const x of [-3.6, 0, 3.6]) { s.block(x, 0, 3.6, 0.4, 0.25, 0.3, DARK); s.quad([x - 0.16, 0.27, 3.7], [x + 0.16, 0.27, 3.7], [x + 0.16, 0.3, 3.45], [x - 0.16, 0.3, 3.45], [6, 4.4, 2.4], SKIN.glow); }
  });
  if (sea) glows.push({ x: sea.x, y: 11.1, z: sea.z, color: [1.3, 0.8, 0.35], size: 1.2 });
  return s.geometry();
}
/** Signs of the companies on the edge of the roofs of their sheds. */
const GROUND = { hagane: [0.3, 0.03, 0.018], kitebay: [0.018, 0.06, 0.19], tessaro: [0.45, 0.15, 0.02], ostrell: [0.02, 0.11, 0.065], sorane: [0.5, 0.5, 0.46], miruka: [0.2, 0.02, 0.03], norvant: [0.012, 0.028, 0.065], brunnvik: [0.02, 0.017, 0.013] };
export function boardGeometry(list) {
  const s = new Steel();
  for (const { x, z, yaw, v, y, firm } of list) s.place(x, 0, z, yaw, () => {
    const k = COMPANIES[firm], w = 9, h = w / markShape(k) + 0.36, m = y + 0.55 + h / 2, o = v + 0.95; s.box(-w / 2 - 0.25, m - h / 2, o - 0.12, w / 2 + 0.25, m + h / 2, o, GROUND[k]); s.mark(k, 0, m, o + 0.025, [1, 0, 0], w, [1.16, 1.14, 1.08]);
    for (const e of [-3.6, 0, 3.6]) { s.beam([e, y - 0.2, o - 0.2], [e, m + h / 2, o - 0.2], 0.1, 0.1, GREY); s.beam([e, m + h * 0.3, o - 0.2], [e, y + 0.3, v - 1.2], 0.07, 0.07, GREY); s.beam([e, m + h / 2, o - 0.1], [e, m + h / 2 + 0.3, o + 0.8], 0.04, 0.04, DARK); s.block(e, m + h / 2 + 0.22, o + 0.8, 0.5, 0.12, 0.22, [3.6, 2.9, 1.9], SKIN.glow); }
  });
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
