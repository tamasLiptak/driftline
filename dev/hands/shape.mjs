// Distance formula of the hand in a thin glove, for any pose of the skeleton: fingers of tapered, slightly flattened bones
// with pads and wider joints, metacarpals under the back, balls of thumb and little finger, webs, an oval wrist.
import { smin, smax } from './mesher.mjs';
import { CHAINS, FINGERS, THUMB, forward } from './skeleton.mjs';

/** Per bone: half width, height above the axis (nail side), depth below it (palm side); each at root, middle and tip. */
const FINGER = [
  { w: [0.0112, 0.0105, 0.0105], up: [0.0110, 0.0101, 0.0099], down: [0.0114, 0.0107, 0.0095] },
  { w: [0.0105, 0.0100, 0.0098], up: [0.0099, 0.0092, 0.0087], down: [0.0095, 0.0095, 0.0086] },
  { w: [0.0098, 0.0094, 0.0079], up: [0.0087, 0.0079, 0.0063], down: [0.0086, 0.0088, 0.0074] },
];
const THUMBS = [
  { w: [0.0125, 0.0124, 0.0116], up: [0.0120, 0.0114, 0.0106], down: [0.0140, 0.0142, 0.0112] },
  { w: [0.0116, 0.0106, 0.0103], up: [0.0106, 0.0095, 0.0090], down: [0.0110, 0.0102, 0.0088] },
  { w: [0.0103, 0.0098, 0.0076], up: [0.0090, 0.0076, 0.0057], down: [0.0086, 0.0084, 0.0066] },
];
/** Parabola through three values at t = 0, 0.5, 1. */
const curve = (v, t) => v[0] + t * (4 * v[1] - 3 * v[0] - v[2] + t * 2 * (v[0] + v[2] - 2 * v[1]));

export const parts = CHAINS.map((f) => (f === THUMB ? THUMBS : FINGER).map((b) => ({ w: b.w.map((x) => x * f.size), up: b.up.map((x) => x * f.size), down: b.down.map((x) => x * f.size) })));
/** From the axis of a finger bone to its palm side. */
export const padding = (f, k, t) => curve(parts[f][k].down, t);

/** Distance to an ellipsoid-like thing from p / radii. */
function ell(x, y, z, a, b, c) {
  const X = x / a, Y = y / b, Z = z / c, k = Math.sqrt(X * X + Y * Y + Z * Z);
  if (k < 1e-6) return -Math.min(a, b, c);
  const gx = X / a, gy = Y / b, gz = Z / c;
  return (k - 1) * k / Math.sqrt(gx * gx + gy * gy + gz * gz);
}
/** Round cone from a to b. */
function cone(x, y, z, a, b, ra, rb) {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
  let t = ((x - a[0]) * dx + (y - a[1]) * dy + (z - a[2]) * dz) / (dx * dx + dy * dy + dz * dz);
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t, z - a[2] - dz * t) - ra - (rb - ra) * t;
}
/** Box with half sizes h, edges rounded by r. */
function box(x, y, z, hx, hy, hz, r) {
  const X = Math.abs(x) - hx + r, Y = Math.abs(y) - hy + r, Z = Math.abs(z) - hz + r;
  return Math.hypot(Math.max(X, 0), Math.max(Y, 0), Math.max(Z, 0)) + Math.min(Math.max(X, Y, Z), 0) - r;
}
export const step = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

const CARPUS = [[0.0165, 0.0325, 0.088], [0.0065, 0.0340, 0.088], [-0.0045, 0.0330, 0.089], [-0.0145, 0.0300, 0.090]]; // where the metacarpals start
export const WRIST = { y: 0.030, x: 0.0290, h: 0.0220 }; // height of the centre, half width, half height
const FAR = 0.03;

/**
 * @param {import('three').Quaternion[]} q local rotation of every bone
 * @returns {{ body(x, y, z, only?): number, finger(f, x, y, z): number, bone: Float64Array[], inverse: Float64Array[], flex: number[][], at: Function }}
 *   body: distance in metres; `only`: 0..4 leaves out the other fingers (their neighbours may lie against them in a fist)
 */
export function hand(q) {
  const m = forward(q), inverse = m.map((x) => Float64Array.from(x.clone().invert().elements)), bone = m.map((x) => Float64Array.from(x.elements));
  const at = (b, x, y, z) => { const e = bone[b]; return [e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]]; };
  const flex = CHAINS.map((_, f) => [0, 1, 2].map((k) => 2 * Math.acos(Math.min(1, Math.abs(q[1 + f * 3 + k].w)))));
  const mid = CHAINS.map((c, f) => at(2 + f * 3, 0, 0, 0)); // middle of the finger: centre of a sphere around all of it
  const reach = CHAINS.map((c, f) => Math.max(c.len[0], c.len[1] + c.len[2] + c.cap) + 0.014);

  function bonePart(f, k, x, y, z) {
    const e = inverse[1 + f * 3 + k], c = CHAINS[f], L = c.len[k], p = parts[f][k];
    const lx = e[0] * x + e[4] * y + e[8] * z + e[12], ly = e[1] * x + e[5] * y + e[9] * z + e[13], s = -(e[2] * x + e[6] * y + e[10] * z + e[14]);
    const t = s < 0 ? 0 : s > L ? 1 : s / L, w = curve(p.w, t), h = curve(ly > 0 ? p.up : p.down, t);
    return ell(lx, ly, s < 0 ? s : s > L ? s - L : 0, w, h, s > L && k === 2 ? c.cap : h);
  }
  /** One finger or the thumb, from its knuckle to its tip. */
  function finger(f, x, y, z) {
    const far = Math.hypot(x - mid[f][0], y - mid[f][1], z - mid[f][2]) - reach[f];
    if (far > FAR) return far;
    const a = bonePart(f, 0, x, y, z), b = bonePart(f, 1, x, y, z), c = bonePart(f, 2, x, y, z);
    // Little rounding: it would also swell the outside of the joint, and fingers with rings look like sausages.
    return smin(smin(a, b, 0.0022), c, 0.0020);
  }
  // The skin between two fingers, a little in front of the knuckles.
  const webs = [0, 1, 2].map((i) => [at(1 + i * 3, 0, -0.002, -0.0135), at(4 + i * 3, 0, -0.002, -0.0135)]);
  const knuckle = FINGERS.map((f, i) => at(1 + i * 3, 0, 0.0008 + 0.0012 * Math.sin(flex[i][0]), 0));
  const thumbRoot = [0.0150, 0.0200, 0.0780], thumbKnuckle = at(14, 0, 0, 0), thumbBall = at(13, 0, -0.0045, -0.021);
  const webThumb = at(13, 0, 0.001, -0.040), webThumb2 = at(14, 0, -0.001, -0.006);

  function palm(x, y, z) {
    // Slab of the palm, wider at the knuckles than at the wrist, hollow in the middle of the inner side.
    const side = 0.0375 - 0.0085 * step(0.02, 0.085, z), bend = 0.0025 * (1 - (x / 0.04) ** 2);
    let d = box(x + 0.0012, y - 0.0268 - bend, z - 0.0505, side, 0.0118, 0.0440, 0.0112);
    for (let i = 0; i < 4; i++) {
      d = smin(d, cone(x, y, z, CARPUS[i], knuckle[i], 0.0105, 0.0112 * FINGERS[i].size), 0.010);
    }
    d = smin(d, ell(x + 0.0245, y - 0.0205, z - 0.0610, 0.0125, 0.0120, 0.0300), 0.010);                       // ball of the little finger
    d = smin(d, ell(x + 0.004, y - 0.0205, z - 0.0195, 0.0330, 0.0082, 0.0105), 0.007);                       // pads under the knuckles
    d = smin(d, cone(x, y, z, thumbRoot, thumbBall, 0.0150, 0.0158), 0.012);                                  // ball of the thumb
    d = smin(d, cone(x, y, z, thumbBall, thumbKnuckle, 0.0152, 0.0112), 0.008);
    return d;
  }
  /** Oval of the forearm; toward the hand it gets thinner and ends inside the palm. */
  function wrist(d, x, y, z) {
    if (z < 0.034) return d;
    const k = 0.30 + 0.70 * step(0.034, 0.088, z);
    return smin(d, ell(x, y - WRIST.y + 0.003 * (1 - k), 0, WRIST.x * k, WRIST.h * k, 1), 0.001 + 0.013 * step(0.034, 0.062, z));
  }
  function body(x, y, z, only = -1) {
    let d = wrist(palm(x, y, z), x, y, z);
    let near = 1;
    for (let f = 0; f < 4; f++) {
      if (only >= 0 && only !== f) continue;
      near = Math.min(near, finger(f, x, y, z));
    }
    d = smin(d, near, 0.0085);
    if (only < 4) for (let i = 0; i < 3; i++) if (only < 0 || only === i || only === i + 1) d = smin(d, cone(x, y, z, webs[i][0], webs[i][1], 0.0062, 0.0062), 0.006);
    if (only < 0 || only === 4) {
      d = smin(d, finger(4, x, y, z), 0.0085);
      d = smin(d, cone(x, y, z, [0.0250, 0.0235, 0.0210], webThumb, 0.0072, 0.0066), 0.018);                    // skin between thumb and index
      d = smin(d, cone(x, y, z, webThumb, webThumb2, 0.0074, 0.0062), 0.010);
    }
    return d;
  }
  return { body, finger, bone, inverse, flex, at };
}

export const CUFF = 0.125;   // m, z of the open end
/** Cuts the cuff open: the wall stays `wall` thick, the hollow is `deep`. */
export function cuff(d, x, y, z, wall = 0.0034, deep = 0.013) {
  if (z < CUFF - deep - 0.02) return d;
  d = smax(d, z - CUFF, 0.0016);
  return smax(d, -Math.max(ell(x, y - WRIST.y, 0, WRIST.x - wall, WRIST.h - wall, 1), CUFF - deep - z), 0.0014);
}

/**
 * Where on a finger a point lies, from the skeleton in the rest pose.
 * @returns {{ s: number, x: number, y: number }} s: metres along the bones from the knuckle (grows evenly through the joints),
 *   x, y: beside the bone, + = index side, + = back of the finger
 */
export function locator(h) {
  const e = h.inverse, half = CHAINS.map((_, f) => [0, 1, 2].map((k) => h.flex[f][k] / 2));
  return (f, x, y, z, out) => {
    const c = CHAINS[f];
    let base = 0;
    for (let k = 0; k < 3; k++) {
      const m = e[1 + f * 3 + k], lx = m[0] * x + m[4] * y + m[8] * z + m[12], ly = m[1] * x + m[5] * y + m[9] * z + m[13], s = -(m[2] * x + m[6] * y + m[10] * z + m[14]);
      // Signed distance to the planes that halve the joints at both ends of the bone.
      const b0 = k ? half[f][k] : 0, b1 = k < 2 ? half[f][k + 1] : 0, L = c.len[k] + (k === 2 ? c.cap : 0);
      const from = s * Math.cos(b0) + ly * Math.sin(b0), to = (L - s) * Math.cos(b1) + ly * Math.sin(b1);
      if (k === 2 || to > 0) {
        const span = from + to, t = span > 1e-5 ? from / span : 0;
        out.s = base + (k === 0 && from < 0 ? s : t * L); out.x = lx; out.y = ly;
        return out;
      }
      base += L;
    }
    return out;
  };
}
