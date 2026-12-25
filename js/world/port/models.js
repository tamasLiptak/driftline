// Shapes of the port, all made in code: container, quay crane with trolley and spreader, cargo ship, lamp posts, quay furniture.
// Lights that glow from afar are collected in `glows` { x, y, z, color, size, blink? } (glow.js draws them).
import { Steel } from './build.js';
import { SKIN, WORD, wordUv } from './materials.js';
import { COMPANIES, markShape } from './brands.js';
import { CRANE, SHIP, SEA_LEVEL } from './plan.js';
import { seeded } from '../noise.js';
import { wallAround, reveal, plate, glazing } from './facade.js';

const C = {
  crane: [0.33, 0.06, 0.022], craneDark: [0.16, 0.035, 0.015], grey: [0.2, 0.21, 0.22], dark: [0.03, 0.032, 0.036], white: [0.6, 0.6, 0.57], cream: [0.55, 0.53, 0.47],
  navy: [0.012, 0.03, 0.065], red: [0.27, 0.03, 0.018], yellow: [0.62, 0.36, 0.02], orange: [0.75, 0.16, 0.015], rope: [0.3, 0.25, 0.17], deck: [0.12, 0.05, 0.035], rubber: [0.012, 0.012, 0.013], teal: [0.02, 0.16, 0.17],
};
/** Paint of containers, linear, and whose it is (index of brands.js COMPANIES, -1: a lessor without a name). */
const firm = (k) => COMPANIES.indexOf(k);
export const BOX_OWNERS = ['hagane', 'kitebay', 'tessaro', 'ostrell', 'sorane', 'miruka', 'norvant', 'brunnvik', 'kitebay', '', 'tessaro', 'norvant'].map(firm);
export const BOX_COLORS = [[0.30, 0.035, 0.02], [0.02, 0.07, 0.2], [0.42, 0.13, 0.02], [0.03, 0.15, 0.09], [0.38, 0.38, 0.36], [0.2, 0.022, 0.03], [0.015, 0.03, 0.07], [0.35, 0.24, 0.05], [0.02, 0.17, 0.2], [0.13, 0.13, 0.135], [0.3, 0.06, 0.02], [0.025, 0.09, 0.16]];

/** The underside of a container that hangs in the air: joists between two rails, the plywood above them. */
export function floorGeometry() {
  const s = new Steel(); s.quad([-6.05, 0.14, -1.18], [6.05, 0.14, -1.18], [6.05, 0.14, 1.18], [-6.05, 0.14, 1.18], [0.12, 0.075, 0.04]);
  for (let x = -5.7; x <= 5.71; x += 0.57) s.box(x - 0.05, 0.02, -1.15, x + 0.05, 0.14, 1.15, C.craneDark); for (const z of [-1.2, 1.08]) s.box(-6.05, 0, z, 6.05, 0.15, z + 0.12, C.craneDark);
  return s.geometry();
}

/** 40-foot container, 12.19 x 2.59 x 2.44 m, long side along x, standing on y = 0; `plain`: only its six faces, for far away. */
export function containerGeometry(plain = false) {
  const s = new Steel(), L = 6.095, H = 2.59, W = 1.22, w = [1, 1, 1], d = [0.55, 0.55, 0.55], i = plain ? 0 : 0.045;
  s.quad([-L, 0, W - i], [L, 0, W - i], [L, H, W - i], [-L, H, W - i], w, SKIN.box);
  s.quad([L, 0, -W + i], [-L, 0, -W + i], [-L, H, -W + i], [L, H, -W + i], w, SKIN.box);
  s.quad([-L, H - i, W], [L, H - i, W], [L, H - i, -W], [-L, H - i, -W], w, SKIN.ribs);
  s.quad([L - i, 0, W], [L - i, 0, -W], [L - i, H, -W], [L - i, H, W], w); // doors
  s.quad([-L + i, 0, -W], [-L + i, 0, W], [-L + i, H, W], [-L + i, H, -W], w, SKIN.ribs);
  if (plain) return s.geometry();
  for (const z of [-W, W]) {
    const a = z < 0 ? z : z - 0.12, b = z < 0 ? z + 0.12 : z;
    s.box(-L, 0, a, L, 0.16, b, d); s.box(-L, H - 0.12, a, L, H, b, w);
    for (const x of [-L, L - 0.17]) s.box(x, 0, a, x + 0.17, H, b, w);
  }
  for (const z of [-0.78, -0.3, 0.3, 0.78]) s.box(L - 0.02, 0.12, z - 0.022, L + 0.025, H - 0.12, z + 0.022, [0.8, 0.8, 0.8]); // lock rods
  for (const z of [-0.54, 0.54]) s.box(L - 0.02, 1.0, z - 0.2, L + 0.03, 1.08, z + 0.2, [0.8, 0.8, 0.8]);
  return s.geometry();
}

/** Quay crane around x = 0; z as in plan.js. up: boom folded up. */
export function craneGeometry(glows, no, up = false) {
  const s = new Steel(), { land, sea, half, portal, girder, back, reach } = CRANE, c = C.crane, g = C.grey, hinge = sea + 4;
  for (const z of [land, sea]) {
    for (const x of [-half, half]) {
      s.beam([x, 1.5, z], [x, girder + 4, z], 1.5, 1.7, c);
      // Travelling gear: two trucks of four wheels, striped.
      s.block(x, 0.35, z, 6.4, 0.9, 1.0, C.dark); s.block(x, 1.2, z, 3.2, 0.8, 1.2, c);
      for (const dx of [-2.6, -1.1, 1.1, 2.6]) s.tube([[x + dx, 0.36, z - 0.35], [x + dx, 0.36, z + 0.35]], 0.36, C.dark, 10);
      for (const dx of [-3.45, 3.45]) for (let k = 0; k < 4; k++) s.block(x + dx, 0.2 + k * 0.28, z, 0.5, 0.28, 1.1, k % 2 ? C.dark : C.yellow);
    }
    s.beam([-half, 3.1, z], [half, 3.1, z], 1.3, 1.9, c); // sill beam
    s.beam([-half, girder + 3.4, z], [half, girder + 3.4, z], 1.2, 1.6, c); // above the girder: the load passes between the legs
    s.beam([-half, 4, z], [half, portal, z], 0.55, 0.55, c); // bracing in the plane of the quay
  }
  // Plates where the legs meet the beams, bracing between the legs above the road, the lift in one of the legs on land.
  for (const x of [-half, half]) for (const z of [land, sea]) { for (const [y, h] of [[2, 2.6], [portal - 0.6, 3.2], [girder + 1.6, 3.4]]) s.block(x, y, z, 1.72, h, 1.94, c); for (let y = 6; y < girder; y += 6.2) s.block(x, y, z, 1.6, 0.14, 1.82, C.craneDark); s.block(x, 0.9, z + Math.sign(z) * 0.62, 1.4, 0.34, 0.1, [2.6, 0.9, 0.05], SKIN.glow); }
  for (const x of [-half, half]) { const m = (portal + girder) / 2 + 1; s.beam([x, m, land], [x, m, sea], 0.6, 0.9, c); s.beam([x, portal + 2, sea], [x, m, (land + sea) / 2], 0.5, 0.5, c); s.beam([x, girder - 1, land], [x, m, (land + sea) / 2], 0.5, 0.5, c); }
  for (const [y0, y1] of [[portal + 2, 27], [27.6, girder - 1]]) for (const f of [1, -1]) s.beam([-half * f, y0, land], [half * f, y1, land], 0.42, 0.42, c); s.beam([-half, 27.3, land], [half, 27.3, land], 0.6, 0.8, c);
  s.box(-half - 2.5, 1.2, land - 1, -half - 0.9, girder + 6, land + 1, C.grey, SKIN.mesh); for (let y = 5; y < girder + 6; y += 5.4) s.box(-half - 2.56, y, land - 1.06, -half - 0.85, y + 0.16, land + 1.06, C.yellow); s.box(-half - 2.4, 16.5, land - 0.9, -half - 1, 18.8, land + 0.9, C.cream); s.box(-half - 2.42, 17.4, land - 0.6, -half - 0.98, 18.4, land + 0.6, [1.7, 1.2, 0.6], SKIN.glow);
  // Reel with the power cable, switch house, both on the sill on land.
  s.tube([[half - 2.6, 5.4, land + 1.0], [half - 2.6, 5.4, land + 1.02], [half - 2.6, 5.4, land + 1.4], [half - 2.6, 5.4, land + 1.42]], [0.3, 1.5, 1.5, 0.3], C.yellow, 20); s.tube([[half - 2.6, 5.4, land + 0.9], [half - 2.6, 5.4, land + 1.5]], 1.15, C.dark, 18); s.box(-half + 1.2, 4.05, land - 0.9, -half + 5.4, 6.5, land + 0.9, C.cream, SKIN.ribs); s.box(-half + 2, 4.1, land + 0.88, -half + 2.9, 6.1, land + 0.95, C.navy);
  for (const x of [-half, half]) {
    s.beam([x, portal + 1, land], [x, portal + 1, sea], 1.2, 2, c); // portal beam above the road
    s.beam([x, portal + 2, land], [x, girder - 2, sea], 0.8, 0.8, c);
    s.beam([x, girder + 4, sea], [x * 0.35, girder + 25, sea + 1], 0.9, 0.9, c); // mast
    s.beam([x, girder + 4, land], [x * 0.35, girder + 25, sea + 1], 0.6, 0.6, c);
  }
  s.beam([-half * 0.35 - 0.6, girder + 25, sea + 1], [half * 0.35 + 0.6, girder + 25, sea + 1], 1, 1, c);
  // Girder over the yard and, hinged to it, the boom over the ship.
  for (const x of [-3.2, 3.2]) { s.box(x - 0.55, girder, back, x + 0.55, girder + 2.4, hinge, c); s.box(x * 1.34 - 0.5, girder + 0.2, back + 2, x * 1.34 + 0.5, girder + 0.28, hinge, g); }
  for (let z = back + 2; z < hinge; z += 7.5) s.beam([-3.2, girder + 2, z], [3.2, girder + 2, z], 0.5, 0.6, c);
  s.box(-5, girder + 2.4, back + 1, 5, girder + 7.6, back + 14, C.cream, SKIN.ribs); // machinery house
  s.box(-5.06, girder + 3.4, back + 5, 5.06, girder + 4.6, back + 10, C.dark);
  for (const f of [1, -1]) { s.sign(WORD.cranes, f * 5.09, girder + 6.1, back + 3.6, [0, 0, -f], 3, C.dark, 2, (no - 1) / 4, no / 4); s.box(Math.min(f * 5.02, f * 5.1), girder + 5, back + 5.4, Math.max(f * 5.02, f * 5.1), girder + 7.2, back + 13.6, C.navy); s.mark('port', f * 5.13, girder + 6.1, back + 9.5, [0, 0, -f], 7.6, [1.3, 1.25, 1.15]); }
  const boom = (z, x) => (up ? [x, girder + 1.2 + (z - hinge) * 0.985, hinge + (z - hinge) * 0.17] : [x, girder + 1.2, z]);
  for (const x of [-3.2, 3.2]) {
    s.beam(boom(hinge, x), boom(reach, x), up ? 1.1 : 1.1, 2.2, c);
    if (!up) for (const z of [36, reach - 3]) s.beam([x * 0.9, girder + 24.6, sea + 1], [x, girder + 2.3, z], 0.32, 0.32, c); // forestays
    s.beam([x * 0.9, girder + 24.6, sea + 1], [x, girder + 2.3, back + 3], 0.3, 0.3, c);
  }
  for (let z = hinge + 4, k = 0; z < reach; z += 7, k++) { s.beam(boom(z, -3.2), boom(z, 3.2), 0.45, 0.45, c); if (z + 7 < reach) s.beam(boom(z, k % 2 ? -3.2 : 3.2), boom(z + 7, k % 2 ? 3.2 : -3.2), 0.24, 0.24, c); }
  // Walkways along girder and boom with their railings, the cable of the trolley in loops below one of them.
  const above = (p, y) => (up ? [p[0], p[1] + y * 0.17, p[2] - y] : [p[0], p[1] + y, p[2]]), walk = (at, z0, z1, f) => { const X = f * 4.45, n = Math.round((z1 - z0) / 3), p = (z, x = X) => at(z, x); s.beam(p(z0, f * 4.1), p(z1, f * 4.1), 0.9, 0.08, g, SKIN.mesh); for (const y of [0.55, 1.1]) s.beam(above(p(z0), y), above(p(z1), y), 0.05, 0.05, C.yellow); for (let k = 0; k <= n; k++) { const z = z0 + (z1 - z0) * k / n; s.beam(p(z), above(p(z), 1.1), 0.05, 0.05, C.yellow); } };
  const straight = (z, x) => [x, girder + 0.5, z]; for (const f of [1, -1]) { walk(straight, back + 2, hinge, f); walk(boom, hinge + 0.5, reach - 1, f); }
  for (let z = back + 3; z < hinge - 2; z += 2.6) { const y = girder + 0.2; s.tube([[4.6, y, z], [4.6, y - 0.9, z + 0.5], [4.6, y - 1.25, z + 1.3], [4.6, y - 0.9, z + 2.1], [4.6, y, z + 2.6]], 0.05, C.dark, 4); }
  // Top of the mast: platform, sheaves, ropes to the winches and to the boom. Two pairs of stays, thin ones beside the thick.
  s.box(-half * 0.35 - 1.2, girder + 25.5, sea - 0.4, half * 0.35 + 1.2, girder + 25.6, sea + 2.4, g, SKIN.mesh); for (const z of [sea - 0.4, sea + 2.4]) { for (const y of [26.1, 26.6]) s.beam([-half * 0.35 - 1.2, girder + y, z], [half * 0.35 + 1.2, girder + y, z], 0.05, 0.05, C.yellow); for (let x = -4; x <= 4; x += 2) s.beam([x, girder + 25.6, z], [x, girder + 26.6, z], 0.05, 0.05, C.yellow); }
  for (const x of [-1.6, -0.6, 0.6, 1.6]) { s.tube([[x - 0.07, girder + 26.1, sea + 1], [x + 0.07, girder + 26.1, sea + 1]], 0.62, C.dark, 14); s.beam([x, girder + 26.6, sea + 0.8], [x, girder + 7.4, back + 12], 0.045, 0.045, C.dark); s.beam([x, girder + 26.6, sea + 1.3], above(boom(up ? reach - 8 : 44, x), 0.9), 0.045, 0.045, C.dark); }
  for (const f of [1, -1]) { s.beam([f * half * 0.7, girder + 14, sea + 0.5], [-f * half * 0.36, girder + 24.6, sea + 1], 0.4, 0.4, c); s.beam([f * half * 0.68, girder + 14.5, sea + 0.5], [-f * half * 0.68, girder + 14.5, sea + 0.5], 0.5, 0.5, c); for (let y = girder + 5; y < girder + 25; y += 0.9) { const k = 1 - 0.65 * (y - girder - 4) / 21; s.beam([f * half * k - 0.25, y, sea - 0.55], [f * half * k + 0.25, y, sea - 0.55], 0.05, 0.05, C.yellow); } }
  // The house of the winches: roof with vents and a hoist, lit windows, a door, a gallery around it.
  s.box(-5.2, girder + 7.6, back + 0.8, 5.2, girder + 7.8, back + 14.2, g); for (const z of [back + 3, back + 6.5, back + 10]) { s.tube([[-2, girder + 7.8, z], [-2, girder + 8.6, z], [-2, girder + 8.61, z]], [0.6, 0.7, 0.1], g, 10); s.block(2, girder + 7.8, z, 2, 0.8, 1.6, g, SKIN.ribs); }
  s.box(-3.4, girder + 5, back + 13.96, -2.4, girder + 7.1, back + 14.06, C.navy); for (const x of [-0.9, 1, 2.9]) { s.box(x - 0.7, girder + 5.5, back + 13.98, x + 0.7, girder + 6.8, back + 14.05, C.dark); s.quad([x - 0.6, girder + 5.6, back + 14.07], [x + 0.6, girder + 5.6, back + 14.07], [x + 0.6, girder + 6.7, back + 14.07], [x - 0.6, girder + 6.7, back + 14.07], [1.9, 1.35, 0.7], SKIN.glow); }
  for (const f of [1, -1]) { s.box(f > 0 ? 5.05 : -6.1, girder + 2.4, back + 0.6, f > 0 ? 6.1 : -5.05, girder + 2.5, back + 15, g, SKIN.mesh); for (const y of [3, 3.55]) s.beam([f * 6.05, girder + y, back + 0.6], [f * 6.05, girder + y, back + 15], 0.05, 0.05, C.yellow); for (let k = 0; k < 7; k++) s.beam([f * 6.05, girder + 2.5, back + 0.6 + k * 2.4], [f * 6.05, girder + 3.55, back + 0.6 + k * 2.4], 0.05, 0.05, C.yellow); }
  // Stairs up the land-side leg, with landings.
  for (let k = 0; k < 9; k++) {
    const y = 2.4 + k * 4.5, a = k % 2 ? 2.6 : -2.6, x = half + 1.6;
    s.beam([x, y, land + a], [x, y + 4.5, land - a], 0.9, 0.16, g);
    for (const o of [0.45, -0.45]) for (const u of [0.55, 1.05]) s.beam([x + o, y + u, land + a], [x + o, y + 4.5 + u, land - a], 0.05, 0.05, C.yellow); for (let n = 1; n < 5; n++) { const t = n / 5; s.beam([x + 0.45, y + 4.5 * t, land + a - 2 * a * t], [x + 0.45, y + 4.5 * t + 1.05, land + a - 2 * a * t], 0.045, 0.045, C.yellow); }
    const e = land - a - Math.sign(a) * 0.7; s.block(x, y + 4.45, land - a, 1.3, 0.1, 1.5, g); for (const u of [0.55, 1.05]) s.beam([x - 0.6, y + 4.5 + u, e], [x + 0.6, y + 4.5 + u, e], 0.05, 0.05, C.yellow); for (const o of [-0.6, 0.6]) s.beam([x + o, y + 4.5, e], [x + o, y + 5.55, e], 0.05, 0.05, C.yellow); s.beam([x - 0.6, y + 4.4, land - a], [half, y + 4.2, land], 0.12, 0.12, c);
  }
  // Signs on the portal beams, read from the road in both directions.
  for (const [x, r] of [[-half - 0.63, 1], [half + 0.63, -1]]) {
    if (no % 2) { // the name of the quay: letters full of bulbs on a frame before the beam
      const u = x - r * 0.5; for (const y of [portal + 0.1, portal + 2.3]) s.beam([u + r * 0.1, y, -8], [u + r * 0.1, y, 10], 0.12, 0.12, C.dark); for (let z = -7; z < 10; z += 4) s.beam([x + r * 0.3, portal + 1, z], [u + r * 0.1, portal + 1, z], 0.1, 0.1, C.dark);
      s.mark('quay', u, portal + 1.3, 1, [0, 0, r], 18.6, [2.7, 2.5, 2.2]); s.mark('quay', u + r * 0.05, portal + 1.3, 1, [0, 0, -r], 18.6, [0.05, 0.05, 0.05]);
    } else s.mark('port', x, portal + 1, 1, [0, 0, r], 10.6, [1.35, 1.3, 1.2]);
  }
  // Floodlights under the portal and along the girder.
  for (const e of [-1, 1]) {
    s.block(e * 7.5, portal - 0.55, -4 + e * 5, 1.1, 0.3, 0.8, C.dark); s.quad([e * 7.5 - 0.5, portal - 0.57, -4.35 + e * 5], [e * 7.5 + 0.5, portal - 0.57, -4.35 + e * 5], [e * 7.5 + 0.5, portal - 0.57, -3.65 + e * 5], [e * 7.5 - 0.5, portal - 0.57, -3.65 + e * 5], [9, 10, 11], SKIN.glow);
    s.beam([e * 7.5, portal - 0.3, -4 + e * 5], [e * half, portal + 0.4, -4 + e * 5], 0.14, 0.14, C.dark);
    glows.push({ x: e * 7.5, y: portal - 0.7, z: -4 + e * 5, color: [0.62, 0.7, 0.78], size: 1 });
  }
  if (!up) for (const z of [-20, 0, 27, 40, 54]) { s.block(0, girder - 0.35, z, 1.4, 0.3, 0.6, C.dark); s.quad([-0.6, girder - 0.37, z - 0.25], [0.6, girder - 0.37, z - 0.25], [0.6, girder - 0.37, z + 0.25], [-0.6, girder - 0.37, z + 0.25], [9, 10, 11], SKIN.glow); glows.push({ x: 0, y: girder - 0.6, z, color: [0.6, 0.68, 0.78], size: 1.3 }); }
  const tip = boom(reach, 0);
  glows.push({ x: 0, y: girder + 26, z: sea + 1, color: [1.6, 0.05, 0.02], size: 1.6, blink: 1 }, { x: 0, y: tip[1] + 1.6, z: tip[2], color: [1.6, 0.05, 0.02], size: 1.4, blink: 1 });
  for (let k = 0; k < 9; k += 2) glows.push({ x: half + 1.8, y: 7.6 + k * 4.5, z: land - (k % 2 ? 2.6 : -2.6), color: [1, 0.7, 0.35], size: 0.6 });
  return s.geometry();
}

/** Trolley with the driver's cabin: hangs under the girder, origin on the rail height at z = 0. */
export function trolleyGeometry() {
  const s = new Steel();
  s.box(-3.8, 0.1, -3, 3.8, 1, 3, C.craneDark);
  s.box(-2.6, -0.7, -2.2, 2.6, 0.1, 2.2, C.dark);
  for (const x of [-3.2, 3.2]) for (const z of [-2.3, 2.3]) s.tube([[x - 0.12, 0.45, z], [x + 0.12, 0.45, z]], 0.45, C.dark, 12); for (const z of [-1.2, 1.2]) s.tube([[-2, 1.3, z], [2, 1.3, z]], 0.42, C.grey, 12); s.box(-0.8, 0.9, -0.7, 0.8, 1.8, 0.7, C.yellow);
  // The driver sits over a floor of glass; the screen leans out toward the ship.
  s.box(3.9, -0.95, -1.5, 6, -0.6, 1.4, C.cream); s.box(3.9, -3.4, -1.5, 6, -0.95, -0.5, C.cream); s.quad([3.9, -3.4, 0.9], [6, -3.4, 0.9], [6, -0.95, 1.4], [3.9, -0.95, 1.4], [0.03, 0.045, 0.05], SKIN.car); s.quad([3.9, -3.4, -0.5], [6, -3.4, -0.5], [6, -3.4, 0.9], [3.9, -3.4, 0.9], [0.3, 0.26, 0.18], SKIN.glow);
  for (const x of [3.9, 6]) { const q = [[x, -3.4, 0.9], [x, -3.4, -0.5], [x, -0.95, -0.5], [x, -0.95, 1.4]]; s.quad(...(x > 5 ? q : [q[1], q[0], q[3], q[2]]), [0.04, 0.05, 0.055], SKIN.car); s.beam([x, -3.4, 0.9], [x, -0.95, 1.4], 0.1, 0.1, C.cream); s.beam([x, -3.4, -0.5], [x, -3.4, 0.9], 0.1, 0.1, C.cream); } s.block(4.95, -2.9, -0.2, 0.6, 1.3, 0.5, [0.05, 0.045, 0.05]);
  s.quad([4.2, -1.2, 1.46], [5.7, -1.2, 1.46], [5.7, -0.95, 1.46], [4.2, -0.95, 1.46], [2.4, 1.9, 1.1], SKIN.glow);
  return s.geometry();
}
/** Spreader: the frame that grips a container; its underside is y = 0. */
export function spreaderGeometry() {
  const s = new Steel();
  s.box(-5.9, 0.12, -0.35, 5.9, 0.55, 0.35, C.yellow);
  for (const x of [-5.9, 5.55]) s.box(x, 0.05, -1.2, x + 0.35, 0.5, 1.2, C.yellow);
  s.box(-1.7, 0.5, -0.9, 1.7, 1.15, 0.9, C.dark);
  for (const x of [-1.4, 1.4]) s.tube([[x, 1.35, -0.6], [x, 1.35, 0.6]], 0.4, C.grey, 10); for (const x of [-5.72, 5.72]) for (const z of [-1.2, 1.2]) { s.block(x, 0.02, z * 1.02, 0.5, 0.5, 0.12, C.dark); s.beam([x, 0.3, z * 1.06], [x, -0.3, z * 1.18], 0.4, 0.05, C.yellow); } for (const x of [-3.6, 3.6]) { s.block(x, 0.55, 0, 1.6, 0.3, 0.5, C.dark); s.block(x, 0.85, 0, 0.18, 0.16, 0.18, [0.2, 3.2, 0.7], SKIN.glow); } s.box(-0.9, 1.15, -0.5, 0.9, 1.5, 0.5, C.yellow);
  return s.geometry();
}

/** Half width of the hull (0..1 of its half beam) at t = 0 (bow) .. 1 (stern) and h = 0 (waterline) .. 1 (deck). */
function hullWidth(t, h) {
  const flare = 0.55 + 0.45 * h, bow = Math.min(1, t / (0.24 - 0.1 * h)), run = Math.max(0, (t - 0.86) / 0.14);
  return Math.pow(Math.sin((Math.min(1, bow) * Math.PI) / 2), 0.72 / flare) * (1 - run * run * (0.42 - 0.3 * h));
}
/**
 * Cargo ship of plan.js SHIP, in world coordinates: hull, deck, lashing bridges, tower, funnel. The containers on it are instanced:
 * `boxes` receives { x, y, z }.
 */
/** z of the ship's side at x and height y, in her own axes; side: 1 or -1. */
export function shipSide(x, y, side) {
  const { x0, x1, z0, z1, deck } = SHIP, h = Math.min(1, Math.max(0, (y - SEA_LEVEL) / (deck - SEA_LEVEL))); let t = 0;
  for (let i = 0; i < 8; i++) { const rake = (1 - h) * 9 * Math.max(0, 1 - t / 0.12); t = Math.max(0, (x - x0 - rake) / (x1 - x0 - rake)); }
  return (z0 + z1) / 2 + side * (z1 - z0) / 2 * hullWidth(t, h);
}
export function shipGeometry(glows, boxes) {
  const s = new Steel(), { x0, x1, z0, z1, deck } = SHIP, L = x1 - x0, mid = (z0 + z1) / 2, beam = (z1 - z0) / 2, rnd = seeded(404);
  const low = SEA_LEVEL - 2, rows = [low, SEA_LEVEL + 1.4, SEA_LEVEL + 1.45, 4, 9, deck, deck + 0.05, deck + 1.3], cols = 64;
  const sheer = (t) => 4.5 * Math.max(0, 1 - t / 0.16) ** 1.5; // the bow rises
  const point = (side) => (i, j) => {
    const t = (i / cols) ** 1.25, h = Math.min(1, Math.max(0, (rows[j] - SEA_LEVEL) / (deck - SEA_LEVEL)));
    const rake = (1 - h) * 9 * Math.max(0, 1 - t / 0.12), y = rows[j] + (h > 0.2 ? sheer(t) * h : 0);
    return [x0 + rake + t * (L - rake), y, mid + side * beam * hullWidth(t, h)];
  };
  const paint = (i, j) => (j <= 1 ? C.red : j >= 6 ? C.white : C.navy);
  s.sheet(cols, rows.length - 1, point(-1), paint, true); s.sheet(cols, rows.length - 1, point(1), paint, false);
  const top = rows.length - 1; // transom, deck
  for (let j = 0; j < top; j++) { const a = point(-1)(cols, j), b = point(1)(cols, j), c = point(1)(cols, j + 1), d = point(-1)(cols, j + 1); s.quad(b, a, d, c, paint(cols, j)); }
  s.sheet(cols, 1, (i, j) => { const p = point(j ? 1 : -1)(i, 5); return [p[0], p[1] - 0.05, p[2]]; }, () => C.deck, true);
  // Names on bow, side and stern.
  for (const side of [-1, 1]) for (let k = 0; k < 16; k++) { // the bow name follows the curve of the hull
    const at = (u, y) => { const x = x0 + 27 + (side < 0 ? 1 - u : u) * 24, h = (y - SEA_LEVEL) / (deck - SEA_LEVEL); let t = 0.1; for (let n = 0; n < 12; n++) { const rake = (1 - h) * 9 * Math.max(0, 1 - t / 0.12); t = (x - x0 - rake) / (L - rake); } return [x, y, mid + side * (beam * hullWidth(t, h) + 0.12)]; };
    const a = k / 16, b = (k + 1) / 16, [u0, v0, u1, v1] = wordUv(WORD.ship, a, b);
    s.quad(at(a, deck - 4), at(b, deck - 4), at(b, deck - 1.4), at(a, deck - 1.4), C.white, SKIN.text, [u0, v0, u1, v0, u1, v1, u0, v1]);
  }
  s.mark('hagane', x0 + L * 0.52, deck - 6.4, z0 - 0.08, [-1, 0, 0], 48);
  s.sign(WORD.ship, x1 + 0.12, deck - 3, mid, [0, 0, -1], 16, C.white, 1.8);
  // Tower near the stern: windows in rows, the bridge with its wings on top.
  const tx = x0 + L * 0.735, tw = 13;
  s.box(tx, deck, mid - 15, tx + tw, deck + 29, mid + 15, C.white, SKIN.windows);
  s.box(tx - 1, deck + 29, z0 + 0.6, tx + tw - 3, deck + 32.6, z1 - 0.6, C.white, SKIN.paint);
  s.box(tx - 1.06, deck + 30.4, z0 + 1, tx + tw - 2.94, deck + 31.7, z1 - 1, [0.02, 0.03, 0.035]);
  s.box(tx - 1.5, deck + 32.6, mid - 9, tx + tw - 2, deck + 33.1, mid + 9, C.grey);
  s.beam([tx + 5, deck + 33, mid], [tx + 5, deck + 43, mid], 0.7, 0.7, C.white); s.beam([tx + 5, deck + 39, mid - 4], [tx + 5, deck + 39, mid + 4], 0.4, 0.4, C.white); s.box(tx + 2.8, deck + 41, mid - 0.3, tx + 7.2, deck + 41.5, mid + 0.3, C.white);
  s.box(tx + tw + 5, deck, mid - 7, tx + tw + 15, deck + 24, mid + 7, C.white, SKIN.paint); // engine casing and funnel
  s.box(tx + tw + 6, deck + 24, mid - 5, tx + tw + 14, deck + 33, mid + 5, C.navy); s.box(tx + tw + 5.95, deck + 27, mid - 5.05, tx + tw + 14.05, deck + 30, mid + 5.05, C.orange);
  for (const z of [-2.5, 0, 2.5]) s.tube([[tx + tw + 10, deck + 33, mid + z], [tx + tw + 10.4, deck + 35.5, mid + z]], 0.6, C.dark, 8);
  s.tube([[tx + 1, deck + 9, z0 + 2.2], [tx + 2, deck + 9, z0 + 2.2], [tx + 8, deck + 9, z0 + 2.2], [tx + 9, deck + 9, z0 + 2.2]], [0.5, 1.5, 1.5, 0.5], C.orange, 9); // lifeboat
  s.beam([tx + 1.6, deck, z0 + 3.6], [tx + 1.6, deck + 12, z0 + 2.2], 0.4, 0.4, C.white); s.beam([tx + 7.6, deck, z0 + 3.6], [tx + 7.6, deck + 12, z0 + 2.2], 0.4, 0.4, C.white);
  // Bow: mast, winches. Railing around the deck.
  s.beam([x0 + 13, deck + 3, mid], [x0 + 13, deck + 20, mid], 0.6, 0.6, C.white);
  for (const z of [-4, 4]) s.block(x0 + 20, deck + 2.6, mid + z, 3, 1.6, 2.4, C.grey);
  for (let i = 2; i < cols; i++) { const a = point(-1)(i, 7), b = point(-1)(i + 1, 7); s.beam([a[0], a[1] + 1, a[2] + 0.2], [b[0], b[1] + 1, b[2] + 0.2], 0.06, 0.06, C.white); s.beam([a[0], a[1], a[2] + 0.2], [a[0], a[1] + 1, a[2] + 0.2], 0.06, 0.06, C.white); }
  // Bays of containers with lashing bridges between them. Only boxes that can be seen.
  const PITCH = 14.6, ROW = 2.5, n = 15;
  for (let x = x0 + 33, bay = 0; x < x1 - 9; x += PITCH, bay++) {
    if (x + 7 > tx - 3 && x - 7 < tx + tw + 17) continue;
    const t = (x - x0) / L, wide = Math.min(n, Math.floor((hullWidth(t, 1) * beam * 2 - 1.5) / ROW)), full = 3 + Math.floor(rnd() * 4), open = Math.abs(x - 34) < 8;
    const high = Array.from({ length: wide }, () => Math.max(1, (open ? 2 : full) - (rnd() < 0.25 ? 1 : 0)));
    for (let r = 0; r < wide; r++) for (let k = 0; k < high[r]; k++) {
      const z = mid + (r - (wide - 1) / 2) * ROW, hidden = r > 0 && r < wide - 1 && k < high[r] - 1 && high[r - 1] > k && high[r + 1] > k;
      if (!hidden) boxes.push({ x, y: deck + 1.6 + k * 2.6, z });
    }
    const hw = (wide * ROW) / 2 + 0.4, bx = x + PITCH / 2;
    for (const y of [deck + 1.5, deck + 6.6, deck + 11.6]) s.box(bx - 0.55, y, mid - hw, bx + 0.55, y + 0.25, mid + hw, C.grey);
    for (let z = -hw; z <= hw + 0.1; z += hw / 3) s.beam([bx, deck, mid + z], [bx, deck + 12.6, mid + z], 0.35, 0.35, C.grey);
    glows.push({ x: bx, y: deck + 13, z: z0 + 1.6, color: [1, 0.72, 0.36], size: 0.9 });
  }
  for (let k = 0; k < 5; k++) glows.push({ x: tx - 1.6, y: deck + 28.5, z: mid - 12 + k * 6, color: [1, 0.95, 0.85], size: 1.4 });
  glows.push({ x: x0 + 13, y: deck + 20.5, z: mid, color: [1.1, 1.05, 0.95], size: 1.5 }, { x: tx + 5, y: deck + 43.5, z: mid, color: [1.5, 0.08, 0.03], size: 1.3, blink: 1 });
  // Gangway with a string of lamps down to the quay.
  s.beam([tx - 14, deck, z0 - 0.7], [tx - 30, 0.7, z0 - 2.6], 1.1, 0.14, C.grey); s.beam([tx - 14, deck + 1.1, z0 - 1.2], [tx - 30, 1.8, z0 - 3.1], 0.06, 0.06, C.white);
  for (let k = 0; k < 6; k++) glows.push({ x: tx - 15 - k * 2.9, y: deck + 0.6 - k * 2.1, z: z0 - 0.9 - k * 0.32, color: [1, 0.75, 0.4], size: 0.45 });
  return s.geometry();
}

/** Lamp post, arm toward +z. head: colour of the light. */
export function mastGeometry(h, arm, head) {
  const s = new Steel();
  s.tube([[0, 0, 0], [0, h * 0.5, 0], [0, h, 0]], [0.16, 0.12, 0.08], C.grey, 8);
  s.beam([0, h - 0.1, 0], [0, h + 0.15, arm], 0.1, 0.1, C.grey); s.block(0, 0, 0, 0.6, 0.5, 0.6, C.yellow);
  s.box(-0.17, h + 0.03, arm - 0.4, 0.17, h + 0.2, arm + 0.4, C.dark);
  s.quad([-0.14, h + 0.02, arm - 0.34], [0.14, h + 0.02, arm - 0.34], [0.14, h + 0.02, arm + 0.34], [-0.14, h + 0.02, arm + 0.34], head.map((v) => v * 5), SKIN.glow);
  return s.geometry();
}
/** High mast with a ring of floodlights. */
export function highMastGeometry(h, head) {
  const s = new Steel();
  s.tube([[0, 0, 0], [0, h * 0.4, 0], [0, h, 0]], [0.42, 0.3, 0.16], C.grey, 10); s.block(0, 0, 0, 2.2, 1.1, 2.2, [0.3, 0.29, 0.27]);
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2, x = Math.cos(a) * 1.5, z = Math.sin(a) * 1.5;
    s.beam([0, h - 0.4, 0], [x, h - 0.4, z], 0.1, 0.1, C.grey); s.block(x, h - 0.75, z, 0.6, 0.3, 0.6, C.dark);
    s.quad([x - 0.26, h - 0.77, z - 0.26], [x + 0.26, h - 0.77, z - 0.26], [x + 0.26, h - 0.77, z + 0.26], [x - 0.26, h - 0.77, z + 0.26], head.map((v) => v * 6), SKIN.glow);
  }
  return s.geometry();
}

/** The quay wall along plan.js QUAY: face, coping, fenders, bollards, and the ship's ropes. */
export function quayGeometry(line) {
  const s = new Steel(), wall = [0.2, 0.19, 0.17], cap = [0.25, 0.243, 0.225];
  for (let i = 0; i < line.length - 1; i++) {
    const [ax, az] = line[i], [bx, bz] = line[i + 1], l = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / l, dz = (bz - az) / l, nx = -dz, nz = dx; // toward the sea
    const at = (d, o, y) => [ax + dx * d + nx * o, y, az + dz * d + nz * o], n = Math.ceil(l / 40);
    for (let k = 0; k < n; k++) { const a = (l * k) / n, b = (l * (k + 1)) / n; s.quad(at(a, 0, SEA_LEVEL - 3), at(b, 0, SEA_LEVEL - 3), at(b, 0, 0.1), at(a, 0, 0.1), wall, SKIN.stone); }
    s.quad(at(0, 0, 0.22), at(l, 0, 0.22), at(l, -4, 0.02), at(0, -4, 0.02), cap, SKIN.stone); s.quad(at(0, 0, -0.5), at(l, 0, -0.5), at(l, 0, 0.22), at(0, 0, 0.22), C.yellow);
    if (ax < -1000 || bz < -1000) continue; // no details far out
    for (let d = 7; d < l - 3; d += 14) {
      const p = at(d, 0.55, 0); s.block(p[0], SEA_LEVEL - 0.3, p[2], Math.abs(dx) * 1.6 + Math.abs(dz) * 1.1 + 0.2, 2.7, Math.abs(dz) * 1.6 + Math.abs(dx) * 1.1 + 0.2, C.rubber);
      const q = at(d + 5, -1.1, 0); s.tube([[q[0], 0.1, q[2]], [q[0], 0.62, q[2]], [q[0], 0.7, q[2]], [q[0], 0.86, q[2]]], [0.24, 0.2, 0.36, 0.3], C.dark, 9);
    }
  }
  const rope = (a, b, sag) => { const p = []; for (let i = 0; i <= 10; i++) { const t = i / 10; p.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t]); } s.tube(p, 0.07, C.rope, 5); };
  const { x0, x1, deck, z0 } = SHIP;
  for (const [sx, qx] of [[x0 + 8, x0 - 22], [x0 + 9, x0 - 14], [x0 + 15, x0 + 34], [x1 - 4, x1 + 22], [x1 - 5, x1 + 15], [x1 - 9, x1 - 30]]) rope([sx, deck + 2, z0 + (sx < 0 ? 12 : 3)], [qx, 0.7, 18.9], 1.6);
  return s.geometry();
}

/** Lighthouse on its mole, origin at the water line. */
export function lighthouseGeometry(h) {
  const s = new Steel();
  s.tube([[0, -3, 0], [0, 1.5, 0], [0, 3, 0], [0, 3.01, 0]], [13, 10, 9, 0.1], [0.12, 0.115, 0.1], 14);
  for (let k = 0; k < 5; k++) s.tube([[0, 3 + (h * k) / 5, 0], [0, 3 + (h * (k + 1)) / 5, 0]], [3 - k * 0.24, 2.76 - k * 0.24], k % 2 ? C.red : C.white, 16);
  s.tube([[0, h + 3, 0], [0, h + 3.3, 0]], [2.9, 2.9], C.grey, 16); s.tube([[0, h + 3.3, 0], [0, h + 5.6, 0]], [1.3, 1.3], [5, 4.6, 3.6], 12, SKIN.glow); s.tube([[0, h + 5.6, 0], [0, h + 7.2, 0]], [1.7, 0.1], C.red, 14);
  return s.geometry();
}

/** Shed for goods, long along x, its gates at +z. size: plan.js SHEDS. Lamps over the gates glow by themselves. */
export function shedGeometry([w, d], high) {
  const s = new Steel(), wall = [0.8, 0.8, 0.8], iron = [0.3, 0.32, 0.33], base = [0.22, 0.21, 0.19], ridge = high + d * 0.14, big = high > 9;
  // One long side: gates set back between steel posts, a row of windows under the eave, gutter and pipes.
  const side = (long, z, eave, gates, id) => {
    const a = long / 2, n = Math.max(2, Math.round(long / 5.6)), step = long / n, holes = [], g = big ? 5 : 4.2, deep = 0.55;
    for (let k = 0; k < gates; k++) {
      const x = ((k + 0.5) / gates - 0.5) * long, h = [x - 2.2, 0, x + 2.2, g], b = z - deep; holes.push(h); reveal(s, h, z, deep, [0.3, 0.31, 0.32], SKIN.paint);
      s.quad([h[0], 0, b], [h[2], 0, b], [h[2], g, b], [h[0], g, b], k % 3 === 1 ? [0.5, 0.4, 0.26] : [0.3, 0.32, 0.34], SKIN.ribs); plate(s, h[0], g - 0.5, h[2], g, b, b + 0.3, [0.16, 0.17, 0.17]);
      for (const u of [h[0] - 0.24, h[2]]) plate(s, u, 0, u + 0.24, g + 0.24, z, z + 0.16, iron); plate(s, h[0] - 0.24, g, h[2] + 0.24, g + 0.26, z, z + 0.16, iron);
      s.quad([h[0] - 0.5, g + 0.62, z + 1.7], [h[2] + 0.5, g + 0.62, z + 1.7], [h[2] + 0.5, g + 1, z], [h[0] - 0.5, g + 1, z], [0.36, 0.37, 0.38], SKIN.ribs); s.quad([h[2] + 0.5, g + 0.56, z + 1.7], [h[0] - 0.5, g + 0.56, z + 1.7], [h[0] - 0.5, g + 0.94, z], [h[2] + 0.5, g + 0.94, z], [0.12, 0.12, 0.12]); plate(s, h[0] - 0.5, g + 0.48, h[2] + 0.5, g + 0.64, z + 1.6, z + 1.72, iron);
      for (const u of [h[0] - 0.4, h[2] + 0.4]) s.beam([u, g + 0.55, z + 1.6], [u, g + 1.7, z], 0.06, 0.06, C.dark);
      s.quad([x - 0.4, g + 0.54, z + 0.6], [x + 0.4, g + 0.54, z + 0.6], [x + 0.4, g + 0.54, z + 1], [x - 0.4, g + 0.54, z + 1], [6, 4, 2], SKIN.glow);
      for (const e of [-2.7, 2.7]) { s.tube([[x + e, 0, z + 0.6], [x + e, 1.05, z + 0.6], [x + e, 1.12, z + 0.6]], [0.13, 0.13, 0.02], C.yellow, 8); }
    }
    const top = eave - 0.75, low = top - (big ? 1.5 : 1.05);
    for (let k = 0; k < n; k++) { const x = -a + (k + 0.5) * step, h = [x - step * 0.36, low, x + step * 0.36, top]; if (holes.some((o) => o[3] + 1.8 > low && h[0] < o[2] + 0.6 && h[2] > o[0] - 0.6)) continue; holes.push(h); reveal(s, h, z, 0.22, iron, SKIN.paint); glazing(s, h, z - 0.22, ((k * 37 + id * 13) % 50) / 50 * 0.62, iron, [4, big ? 2 : 1], 0.06); plate(s, h[0] - 0.08, low - 0.1, h[2] + 0.08, low, z, z + 0.14, iron); }
    wallAround(s, -a, a, 0, eave, z, holes, wall, SKIN.ribs);
    let x = -a; for (const h of holes.filter((o) => o[1] === 0).sort((p, q) => p[0] - q[0])) { plate(s, x, 0, h[0] - 0.24, 1.1, z, z + 0.12, base, SKIN.stone); x = h[2] + 0.24; } plate(s, x, 0, a, 1.1, z, z + 0.12, base, SKIN.stone);
    for (let k = 0; k <= n; k++) { const u = -a + k * step; if (!holes.some((o) => o[1] === 0 && u > o[0] - 0.5 && u < o[2] + 0.5)) { const v = Math.min(a - 0.16, Math.max(-a + 0.16, u)); plate(s, v - 0.16, 0, v + 0.16, eave, z, z + 0.3, iron); if (k % 2) s.tube([[v + 0.34, 0.2, z + 0.2], [v + 0.34, eave - 0.3, z + 0.2], [v + 0.34, eave - 0.08, z + 0.5]], 0.09, [0.22, 0.23, 0.23], 6); } }
  };
  const a = w / 2, b = d / 2;
  for (const f of [0, Math.PI]) s.place(0, 0, 0, f, () => { side(w, b, high, Math.max(2, Math.round(w / 11)), f ? 3 : 1); s.box(-a - 0.4, high - 0.24, b + 0.5, a + 0.4, high - 0.02, b + 0.76, [0.26, 0.27, 0.27]); });
  for (const f of [0, Math.PI]) s.place(0, 0, 0, f, () => { // the slopes: sheet, dark underside, ridge with vents, panes of light
    s.quad([-a - 0.5, high - 0.1, b + 0.6], [a + 0.5, high - 0.1, b + 0.6], [a + 0.5, ridge, 0], [-a - 0.5, ridge, 0], [0.42, 0.42, 0.42], SKIN.ribs); s.quad([a + 0.5, high - 0.32, b + 0.6], [-a - 0.5, high - 0.32, b + 0.6], [-a - 0.5, ridge - 0.22, 0], [a + 0.5, ridge - 0.22, 0], [0.12, 0.12, 0.12]);
    const on = (z, o) => ridge - (ridge - high + 0.1) * z / (b + 0.6) + o; for (let k = 0; k < Math.round(w / 8); k++) { const x = -a + 4 + k * 8, z0 = b * 0.72, z1 = b * 0.3; s.quad([x - 0.7, on(z0, 0.12), z0], [x + 0.7, on(z0, 0.12), z0], [x + 0.7, on(z1, 0.12), z1], [x - 0.7, on(z1, 0.12), z1], [0.24, 0.27, 0.28]); for (const u of [x - 0.75, x + 0.75]) s.beam([u, on(z0, 0.08), z0], [u, on(z1, 0.08), z1], 0.1, 0.16, iron); }
  });
  s.box(-a * 0.86, ridge - 0.2, -0.75, a * 0.86, ridge + 0.62, 0.75, [0.34, 0.35, 0.36], SKIN.ribs); s.box(-a * 0.88, ridge + 0.62, -1.05, a * 0.88, ridge + 0.74, 1.05, iron);
  for (const f of [Math.PI / 2, -Math.PI / 2]) s.place(0, 0, 0, f, () => { // the ends: a gate, posts, the gable with its louvres and a lamp
    side(d, a, high, d > 24 ? 2 : 1, 5); s.quad([-b, high, a], [b, high, a], [0, ridge - 0.1, a], [0, ridge - 0.1, a], wall, SKIN.ribs); plate(s, -b, high - 0.12, b, high + 0.14, a, a + 0.24, iron);
    for (const e of [1, -1]) s.beam([e * (b + 0.6), high - 0.2, a + 0.5], [0, ridge - 0.08, a + 0.5], 0.12, 0.34, iron);
    const y = high + (ridge - high) * 0.22, v = (ridge - high) * 0.4; for (let j = 0; j < 5; j++) plate(s, -1.1, y + j * v / 5, 1.1, y + (j + 0.6) * v / 5, a, a + 0.12, [0.2, 0.21, 0.21]);
  });
  return s.geometry();
}



/** Two rails on their bed, and the shed the train comes out of. */
export function railGeometry({ z, shed, end }) {
  const s = new Steel();
  s.box(end - 200, -0.1, z - 2, shed + 100, 0.05, z + 2, [0.05, 0.047, 0.043], SKIN.stone);
  for (const o of [-0.72, 0.72]) s.box(end - 200, 0.05, z + o - 0.04, shed + 100, 0.17, z + o + 0.04, [0.3, 0.26, 0.23]);
  s.box(shed + 4, 0, z - 9, shed + 106, 10, z - 3, [0.24, 0.2, 0.17], SKIN.ribs); s.box(shed + 4, 0, z + 3, shed + 106, 10, z + 9, [0.24, 0.2, 0.17], SKIN.ribs); s.box(shed + 4, 6, z - 9, shed + 106, 10.5, z + 9, [0.24, 0.2, 0.17], SKIN.ribs); s.box(shed + 60, 0, z - 4, shed + 61, 7, z + 4, C.dark);
  return s.geometry();
}
/** Keel blocks and scaffold around the hull on the slipway (local to its middle line, bow at -x). */
export function slipwayGeometry(x0, x1, half, high) {
  const s = new Steel(), wood = [0.16, 0.11, 0.06];
  for (let x = x0 + 14; x < x1 - 4; x += 5) { s.box(x, 0, -1.4, x + 1.6, 1.25, 1.4, wood); for (const f of [-1, 1]) s.beam([x + 0.8, 0, f * half * 0.95], [x + 0.8, high * 0.34, f * half * 0.55], 0.4, 0.4, wood); }
  for (const f of [-1, 1]) for (let x = x0 + 6; x < x1; x += 6) {
    const z = f * (half + 1.6);
    for (const o of [0, f * 1.4]) s.beam([x, 0, z + o], [x, high + 2, z + o], 0.09, 0.09, C.grey);
    for (let y = 2.4; y < high + 2; y += 2.4) { s.box(x, y, Math.min(z, z + f * 1.4), x + 6, y + 0.07, Math.max(z, z + f * 1.4), wood); s.beam([x, y + 1, z + f * 1.4], [x + 6, y + 1, z + f * 1.4], 0.06, 0.06, C.grey); }
    s.beam([x, 0, z + f * 1.4], [x + 6, 4.8, z + f * 1.4], 0.06, 0.06, C.grey);
  }
  return s.geometry();
}
