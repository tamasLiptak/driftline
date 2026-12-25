// The small things of a fuel station: flags, bollards, bins, taps for air and water, drains, bushes, car stops, gutters, a mat of
// signs. Local axes as in station.js: x to the left of the road, y up, z along it.
export const SKIN = { paint: 0, glow: 1, print: 2, lit: 3, floor: 4, slab: 5, ribs: 6, leaf: 7, wood: 8, tile: 9, inside: 10, metal: 11, glass: 12, plaster: 13, post: 14 };
const ALONG = [0, 0, 1], BACK = [0, 0, -1];
const STEEL = [0.3, 0.31, 0.32], DARK = [0.035, 0.037, 0.042], YELLOW = [0.62, 0.42, 0.02], CHROME = [0.42, 0.43, 0.44], RED = [0.5, 0.03, 0.02], TEAL = [0.0, 0.2, 0.19];
const rand = (i) => { const s = Math.sin(i * 127.1 + 11.7) * 43758.5; return s - Math.floor(s); };

/** A clipped or a wild bush: a lumpy ball that stands on the ground. */
export function bush(s, x, z, [a, h, b], seed, square = 0.7) {
  const n = 14, m = 8, bump = (p, q) => 1 + 0.13 * Math.sin(p * 5 + seed) * Math.sin(q * 7 + seed * 2.1) + 0.1 * Math.sin(p * 11 + q * 9 + seed * 3.7), pw = (v) => Math.sign(v) * Math.abs(v) ** square;
  s.sheet(n, m, (i, j) => { const p = i / n * Math.PI * 2, q = j / m * Math.PI * 0.62, k = bump(Math.sin(p) + Math.cos(p), q), r = pw(Math.sin(Math.max(0.02, q))); return [x + pw(Math.cos(p)) * r * a * k, h * (0.36 + 0.64 * Math.max(-0.6, Math.cos(q))) * (0.92 + 0.08 * k), z + pw(Math.sin(p)) * r * b * k]; },
    (i, j) => { const t = 1 - j / m, c = 0.55 + 0.45 * t; return [0.05 * c, 0.092 * c, 0.024 * c]; }, true, SKIN.leaf);
}

/** Tall narrow flag on a bent pole. */
export function flag(s, x, z, picture, i) {
  const lean = 0.05 * (rand(i) - 0.5); s.block(x, 0, z, 0.42, 0.1, 0.42, [0.22, 0.22, 0.22]); s.tube([[x, 0.05, z], [x + lean, 2.95, z]], 0.014, CHROME, 5); s.beam([x + lean, 2.93, z], [x + lean, 2.93, z + 0.62], 0.02, 0.02, CHROME);
  for (const f of [1, -1]) for (let k = 0; k < 4; k++) { // four strips, each a little farther out: the wind is in it
    const w = (j) => 0.05 * Math.sin(j * 1.3 + i * 2.1) * (j / 4), z0 = z + 0.03 + k * 0.145, [u0, v0, u1, , , v1] = s.at(picture), a = u0 + (u1 - u0) * (f > 0 ? 1 - k / 4 : k / 4), b = u0 + (u1 - u0) * (f > 0 ? 1 - (k + 1) / 4 : (k + 1) / 4);
    const p = [x + lean + w(k) + f * 0.004, 1.05, z0], q = [x + lean + w(k + 1) + f * 0.004, 1.05, z0 + 0.145], up = (r) => [r[0], 2.9, r[2]];
    if (f > 0) s.quad(q, p, up(p), up(q), [0.75, 0.75, 0.75], SKIN.print, [b, v0, a, v0, a, v1, b, v1]); else s.quad(p, q, up(q), up(p), [0.75, 0.75, 0.75], SKIN.print, [a, v0, b, v0, b, v1, a, v1]);
  }
}

export function bollard(s, x, z, high = 0.85) { s.tube([[x, 0, z], [x, high, z]], 0.065, YELLOW, 10); s.tube([[x, high * 0.62, z], [x, high * 0.78, z]], 0.068, DARK, 10); s.tube([[x, high, z], [x, high + 0.02, z]], [0.065, 0.02], YELLOW, 10); s.block(x, 0, z, 0.22, 0.02, 0.22, STEEL); }
/** Concrete stop at the head of a parking bay. */
export function carStop(s, x, z) { for (const f of [-1, 1]) { s.box(x - 0.09, 0.02, z + f * 0.55 - 0.3, x + 0.09, 0.13, z + f * 0.55 + 0.3, [0.42, 0.42, 0.4], SKIN.floor); for (const k of [-0.22, 0.16]) s.box(x - 0.092, 0.08, z + f * 0.55 + k, x + 0.092, 0.11, z + f * 0.55 + k + 0.06, YELLOW); } }
/** Channel with a grating. */
export function drain(s, x, z0, z1) { s.box(x - 0.16, 0.02, z0, x + 0.16, 0.036, z1, [0.2, 0.2, 0.2], SKIN.floor); for (let z = z0 + 0.03; z < z1; z += 0.11) s.quad([x - 0.12, 0.038, z + 0.055], [x + 0.12, 0.038, z + 0.055], [x + 0.12, 0.038, z], [x - 0.12, 0.038, z], [0.02, 0.02, 0.02]); }
/** Air and water for tyres and windows. */
export function airPost(s, x, z) {
  s.box(x - 0.28, 0, z - 0.7, x + 0.28, 0.14, z + 0.7, [0.36, 0.36, 0.35], SKIN.floor); s.box(x - 0.2, 0.14, z - 0.52, x + 0.2, 1.42, z - 0.06, RED); s.box(x - 0.2, 0.14, z + 0.06, x + 0.2, 1.42, z + 0.52, [0.03, 0.12, 0.34]);
  for (const f of [-0.29, 0.29]) { s.box(x - 0.215, 1.0, z + f - 0.15, x + 0.215, 1.3, z + f + 0.15, [0.6, 0.62, 0.62]); for (const e of [-1, 1]) for (let k = 0; k < 3; k++) { const r = 0.15 + k * 0.022, p = []; for (let i = 0; i <= 14; i++) p.push([x + e * (0.22 + k * 0.01), 0.62 + Math.sin(i / 14 * 6.283) * r * 1.2, z + f + Math.cos(i / 14 * 6.283) * r]); s.tube(p, 0.011, DARK, 4); } }
}
/** A red locker with two extinguishers, a bucket, a stand with cloths. */
export function islandKit(s, z) {
  s.box(-0.19, 0.18, z - 0.24, 0.19, 0.95, z + 0.24, RED); for (const f of [-1, 1]) { s.box(f * 0.196 - 0.004, 0.28, z - 0.18, f * 0.196 + 0.004, 0.86, z + 0.18, [0.6, 0.6, 0.58]); s.box(f * 0.202 - 0.003, 0.5, z - 0.11, f * 0.202 + 0.003, 0.64, z + 0.11, RED); }
  s.tube([[0.02, 0.18, z + 0.55], [0.02, 0.5, z + 0.55]], [0.11, 0.14], [0.02, 0.09, 0.3], 12); s.tube([[-0.05, 0.3, z + 0.5], [-0.14, 1.12, z + 0.62]], 0.012, CHROME, 5); s.box(-0.26, 1.1, z + 0.58, -0.04, 1.14, z + 0.66, DARK);
}
/** Bent guard of steel tube around the end of an island. */
export function guard(s, z, f) { s.tube([[-0.46, 0.15, z], [-0.46, 0.78, z], [-0.38, 0.9, z + f * 0.02], [0.38, 0.9, z + f * 0.02], [0.46, 0.78, z], [0.46, 0.15, z]], 0.045, YELLOW, 9); }
/** Outdoor unit of an air conditioner; its fan looks along `r`. */
export function cooler(s, x, y, z, f = -1) {
  s.box(x - 0.17, y + 0.08, z - 0.46, x + 0.17, y + 0.86, z + 0.46, [0.5, 0.5, 0.48]); s.box(x - 0.2, y, z - 0.4, x + 0.2, y + 0.08, z - 0.32, STEEL); s.box(x - 0.2, y, z + 0.32, x + 0.2, y + 0.08, z + 0.4, STEEL);
  const face = x + f * 0.175; for (let k = 0; k < 3; k++) { const r = 0.1 + k * 0.1, p = []; for (let i = 0; i <= 16; i++) p.push([face, y + 0.47 + Math.sin(i / 16 * 6.283) * r, z - 0.1 + Math.cos(i / 16 * 6.283) * r]); s.tube(p, 0.008, DARK, 4); }
}
/** A board on two feet that stands before the shop. */
export function stand(s, x, z, picture) { s.box(x - 0.02, 0.12, z - 0.42, x + 0.02, 1.42, z + 0.42, DARK); s.box(x - 0.25, 0, z - 0.4, x + 0.25, 0.05, z - 0.34, DARK); s.box(x - 0.25, 0, z + 0.34, x + 0.25, 0.05, z + 0.4, DARK); for (const [f, r] of [[-1, ALONG], [1, BACK]]) s.print(picture, x + f * 0.026, 0.8, z, r, 0.74, 1.12, SKIN.print, [0.7, 0.7, 0.7]); }
