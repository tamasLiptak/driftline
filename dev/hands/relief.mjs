// How the glove is made: height of leather, pads, seams, stitches and folds above the plain hand, in metres, and what every place
// is made of. All of it is given at a point of the hand in its rest pose, so mesh and pictures agree.
import { CHAINS } from './skeleton.mjs';
import { WRIST, step } from './shape.mjs';

const hash = (x, y, z) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177); h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967296 * 2 - 1; };
/** Smooth noise, -1..1, one bump per unit. */
export function noise(x, y, z) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), a = x - i, b = y - j, c = z - k;
  const u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b), w = c * c * (3 - 2 * c), mix = (p, q, t) => p + (q - p) * t;
  return mix(mix(mix(hash(i, j, k), hash(i + 1, j, k), u), mix(hash(i, j + 1, k), hash(i + 1, j + 1, k), u), v),
    mix(mix(hash(i, j, k + 1), hash(i + 1, j, k + 1), u), mix(hash(i, j + 1, k + 1), hash(i + 1, j + 1, k + 1), u), v), w);
}
const bell = (x, w) => { const t = x / w; return t * t > 9 ? 0 : Math.exp(-t * t); };
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
/** Soft folds: round backs, narrow valleys, -1..0; `at` runs across them, one fold per unit. */
const folds = (at) => { const t = Math.abs(at - Math.round(at)) * 2; return -((1 - t) ** 3); };

export const STRAP = [0.0755, 0.0945];     // m, z of its edges
const TAB = 0.35, TAB_HALF = 0.62;         // rad around the wrist: middle and half length of the overlapping end; 0 = thumb side, + = back

/** z of the row of knuckles at x. */
const knuckleRow = (x) => 0.0050 + (x - 0.0095) ** 2 * (x > 0.0095 ? 7.5 : 6.6);

/**
 * @param {ReturnType<import('./shape.mjs').hand>} rest  @param {Function} locate locator(rest)
 * @returns {{ coarse(x, y, z): number, detail(x, y, z): { h: number, leather: number, accent: number, thread: number }, where: Function, seamHeight: Function, bends(x, y, z): number }}
 *   coarse: height the mesh shows; detail: the rest, h in metres, the others 0..1; where: finger and place on it; seamHeight: side seam of the hand
 */
export function relief(rest, locate) {
  const spot = {}, joints = CHAINS.map((c) => [c.len[0], c.len[0] + c.len[1], c.len[0] + c.len[1] + c.len[2] + c.cap]);
  /** Height of the side seam in the frame of the bone: above it the back of the finger. */
  const sideOf = (f, s = -1) => ((f === 4 ? -0.0010 : -0.0022) - 0.0019 * (bell(s - joints[f][0], 0.0062) + bell(s - joints[f][1], 0.0050))) * CHAINS[f].size; // it goes round the bent joints in a bow
  const rootOf = (f, back) => (f === 4 ? 0.0315 : (back ? 0.0165 : 0.0185) * (f === 3 ? 0.9 : 1));
  /** Side seam of the hand: from the root of the index into the root of the thumb, and from the little finger to the strap. */
  // Beside index and little finger it runs on in the line of the finger's own seam.
  const ends = [0, 3].map((f) => {
    const side = 0.0104 * CHAINS[f].size * (f ? -1 : 1), a = rest.at(1 + f * 3, side, sideOf(f), -rootOf(f, true)), b = rest.at(1 + f * 3, side, sideOf(f), -rootOf(f, true) + 0.01);
    return { y: a[1], z: a[2], k: (b[1] - a[1]) / (b[2] - a[2]) };
  });
  const seamHeight = (x, z) => {
    if (Math.abs(x) < 0.022 && z < 0.02) return 0.0285; // between the fingers: high, so that the skin of the webs is the soft one
    const e = ends[x > 0 ? 0 : 1], t = step(e.z + 0.003, e.z + 0.024, z);
    const hand = x > 0 ? 0.0225 - 0.0035 * step(0.02, 0.05, z) + 0.008 * step(0.055, 0.078, z) : 0.0235 + 0.0045 * step(0.03, 0.08, z);
    return hand * t + (e.y + e.k * (z - e.z)) * (1 - t);
  };

  let lx = NaN, ly = NaN, lz = NaN;
  const site = { f: -1, s: 0, across: 0, y: 0, d: 0 };
  /** The finger or thumb a point belongs to (-1: the hand) and where on it. */
  function where(x, y, z) {
    if (x === lx && y === ly && z === lz) return site;
    lx = x; ly = y; lz = z;
    let f = -1, least = 0.004; // the ball of the thumb is thicker than the bones in it
    for (let i = 0; i < 5; i++) { const d = rest.finger(i, x, y, z) - (i === 4 ? 0.0028 : 0); if (d < least) { least = d; f = i; } }
    site.f = -1;
    if (f < 0) return site;
    locate(f, x, y, z, spot);
    site.near = f; site.s = spot.s; site.y = spot.y; site.x = spot.x; site.d = least;
    site.back = spot.y > sideOf(f, spot.s);
    site.off = spot.y - sideOf(f, spot.s);                 // from the side seam, + = back
    site.root = spot.s - rootOf(f, site.back);     // from the seam around the root, + = finger
    if (site.root > 0 && (f < 4 || y < seamHeight(x, z))) site.f = f; // the thumb is sewn in below the side seam
    return site;
  }

  // Padded guard over the knuckles: distance to its edge along the back, + = inside.
  const guard = (x, y, z) => {
    if (y < 0.026 || z > 0.05) return -1;
    const u = Math.abs(x - 0.0005) - 0.0275, v = Math.abs(z - knuckleRow(x) - 0.0055) - 0.0055, r = 0.0068;
    return r - Math.hypot(Math.max(u, 0), Math.max(v, 0)) - Math.min(Math.max(u, v), 0);
  };
  const around = (x, y) => Math.atan2((y - WRIST.y) / WRIST.h, x / WRIST.x); // around the wrist, 0 = thumb side
  /** Second layer of the strap: its overlapping end with the pull tab. + = inside. */
  const overlap = (x, y, z) => {
    const u = Math.abs(around(x, y) - TAB) * 0.026 - TAB_HALF * 0.026, v = Math.abs(z - (STRAP[0] + STRAP[1]) / 2) - 0.0075;
    const r = 0.003;
    return -(Math.hypot(Math.max(u + r, 0), Math.max(v + r, 0)) - r + Math.min(Math.max(u, v) + r, 0));
  };
  /** Second layer of leather where thumb and index hold the rim, + = inside; it ends in the seams. */
  const patch = (x, y, z) => {
    const a = [0.0275, 0.018, 0.018], b = [0.036, 0.002, 0.046], dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
    const t = clamp(((x - a[0]) * dx + (y - a[1]) * dy + (z - a[2]) * dz) / (dx * dx + dy * dy + dz * dz));
    return 0.0172 - Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t, z - a[2] - dz * t);
  };

  /** What the mesh shows. */
  function coarse(x, y, z) {
    let h = 0.0004 * noise(x * 75 + 3, y * 75, z * 75) * step(0.10, 0.08, z);
    const g = guard(x, y, z);
    if (g > -0.002) {
      const valley = Math.min(...[0.0190, -0.0022, -0.0222].map((v) => Math.abs(x - v)));
      h = h * step(0.002, -0.002, g) + (0.0004 * step(-0.0010, 0.0014, g) + 0.0005 * step(0.0008, 0.0080, g)) * (1 - 0.55 * bell(valley, 0.0024) * step(0.001, 0.004, g));
    }
    if (z > STRAP[0] - 0.003 && z < STRAP[1] + 0.003) {
      const e = Math.min(z - STRAP[0], STRAP[1] - z);
      h = h * step(0.001, -0.002, e) + 0.0016 * step(-0.0006, 0.0008, e) + 0.0011 * step(-0.0005, 0.0007, overlap(x, y, z)) * step(-0.0003, 0.0006, e);
    }
    return h;
  }

  /** A row of stitches: across: distance from the line, along: metres along it. @returns [height, thread 0..1] */
  const row = (across, along, out) => {
    // Sewn by a machine, worn by a hand: no two stitches are quite alike, and they sit in a furrow of their own.
    const t = along / 0.0027, i = Math.floor(t), u = (t - i - 0.5) * 0.0027 - 0.00012 * hash(i, 5, 1), q = across - 0.12 * hash(i, 1, 9) * u - 0.00008 * hash(i, 7, 3);
    const k = step(0.00042, 0.00014, Math.hypot(Math.max(0, Math.abs(u) - 0.00066 - 0.00014 * hash(i, 3, 2)), q)) * (0.8 + 0.2 * hash(i, 2, 4));
    out.h += 0.00013 * k - 0.00034 * bell(across, 0.00075) - 0.00012 * bell(across, 0.0011) * bell(Math.abs(u) - 0.00135, 0.0004);
    out.thread = Math.max(out.thread, k);
  };
  /** Two edges of leather sewn together: a raised, rounded lip with a furrow on both sides. */
  const lip = (e, out, high = 0.00062) => { out.h += high * bell(e, 0.00085) - high * 0.5 * (bell(e - 0.0021, 0.0009) + bell(e + 0.0021, 0.0009)); };

  /** Creases that worn leather gets, across the pull: `at` counts across them, a and b along; short, of uneven depth. */
  const crease = (at, a, b) => {
    const bend = noise(at * 70, a * 70, b * 70 + 3), deep = clamp(0.25 + 1.3 * noise(at * 95 + 7, a * 55, b * 55));
    const one = 1 - Math.abs(noise(at * 230 + bend * 0.9, a * 48 + 1, b * 48)), two = 1 - Math.abs(noise(at * 420 - bend, a * 110, b * 110 + 9));
    return deep * (one ** 10 + 0.45 * two ** 8);
  };

  const out = { h: 0, thread: 0, leather: 0, accent: 0 };
  /** Everything too small for the mesh. */
  function detail(x, y, z) {
    const o = out, at = where(x, y, z);
    o.h = o.thread = o.accent = 0; o.leather = 0;
    const n1 = noise(x * 140, y * 140, z * 140), n2 = noise(x * 320 + 9, y * 320, z * 320), g = guard(x, y, z);
    o.h += 0.00009 * n1 + 0.00005 * n2;
    if (at.f >= 0) {
      const f = at.f, [j1, j2, end] = joints[f], thumb = f === 4, wave = 0.0012 * n1 + 0.0005 * n2;
      o.leather = step(-0.0004, 0.0004, at.off);
      lip(at.off, o);
      if (f === 0 && at.x > 0) o.accent = step(0.0010, 0.0006, Math.abs(at.off)); // the piping goes on along the index finger
      row(at.off - 0.0027, at.s + (at.x > 0 ? 0 : 0.0013), o);
      const inner = step(0.0005, 0.004, at.off), under = step(0.0005, -0.004, at.off);
      // Back: sewn pleats over the joints, they open when the finger bends. Inside: creases.
      for (const [j, wide, deep] of thumb ? [[j1, 0.0070, 0.00030], [j2, 0.0062, 0.00028]] : [[j1, 0.0070, 0.00030], [j2, 0.0048, 0.00024]]) {
        const u = at.s - j + 14 * at.x * at.x; // the pleats hang back at the sides
        if (Math.abs(u) > 0.02) continue;
        const fade = step(wide, wide - 0.004, Math.abs(u)) * step(0.0098, 0.0060, Math.abs(at.x));
        o.h += inner * deep * fade * (0.75 + 0.4 * noise(u * 300, f * 5, 1.5)) * folds((u + wave * 0.6) / 0.0029);
        o.h -= under * (0.0007 * bell(u + wave, 0.0010) + 0.00045 * bell(u - 0.0042 + wave * 1.4, 0.0009) + 0.0003 * bell(u + 0.0045 - wave, 0.0009));
      }
      o.h -= crease(at.s + f * 0.1, at.x, at.y) * 0.00026 * step(end, end - 0.012, at.s);
      // Soft pull lines between the joints.
      o.h += 0.00022 * noise(at.s * 260, at.x * 90 + f * 7, at.y * 90) * (1 - 0.6 * inner);
      if (at.root < 0.004 && (thumb || !at.back)) lip(at.root, o, 0.0005);
      if (at.root < 0.0065 && thumb) row(at.root - 0.0027, Math.atan2(at.x, at.y) * 0.0098, o);
      if (at.s > end - 0.004) o.h *= 0.8;
    } else {
      const h = seamHeight(x, z), side = y - h, nearSide = Math.abs(x) > 0.02 || z > 0.06;
      o.leather = step(-0.0004, 0.0004, side);
      if (at.near !== undefined && at.d < 0.004 && at.root > -0.004 && site.f < 0 && (at.near === 4 ? side < 0 : !at.back)) lip(at.root, o, 0.0005);
      if (z < STRAP[0] - 0.001 && nearSide) {
        lip(side, o, 0.0007);
        if (x > 0) o.accent = Math.max(o.accent, step(0.0010, 0.0006, Math.abs(side)));
        row(side - 0.0029, z * 1.05 + y * 0.3, o);
      }
      if (side < 0) {
        // Inside: the second layer between thumb and index, creases of the palm, folds in front of the strap.
        const p = patch(x, y, z);
        o.h += 0.00055 * step(-0.0003, 0.0004, p);
        if (Math.abs(p - 0.003) < 0.004) { row(p - 0.0019, (x + z - y * 0.6) * 0.95, o); row(p - 0.0040, (x + z - y * 0.6) * 0.95 + 0.0017, o); }
        o.leather = Math.max(o.leather, 0.55 * step(-0.0002, 0.0002, p));
        o.h -= 0.0007 * bell(z - 0.030 - 6 * (x + 0.01) ** 2 + 0.002 * n1, 0.0016) + 0.0006 * bell(x - 0.011 - 0.25 * (z - 0.03) + 0.002 * n1, 0.0016) * step(0.02, 0.03, z) * step(0.07, 0.06, z);
      }
      o.h -= crease(z - 0.25 * x, x, y) * 0.0003;
      // The glove is pushed together in front of the strap, most at the ball of the thumb.
      const push = step(0.052, 0.068, z) * step(0.0758, 0.0745, z);
      o.h += push * 0.0008 * folds(z / 0.0052 + 0.55 * noise(x * 60, y * 60, 4.5) + 0.2 * n1) * (0.55 + 0.45 * noise(x * 45, y * 45, z * 30));
    }
    if (g > -0.004) {
      // Edge of the guard: turned under, then a row of stitches on the pad.
      const free = step(0.0012, -0.0004, g);
      o.leather = Math.max(o.leather, step(-0.0008, 0, g));
      o.h = o.h * free + 0.00005 * n1 + 0.00025 * bell(g + 0.0002, 0.0008) - 0.00025 * bell(g + 0.0019, 0.0010);
      if (g > 0) { o.thread = 0; row(g - 0.0024, Math.abs(x - 0.0005) < 0.0275 ? x : z, o); }
    }
    if (z > STRAP[0] - 0.002) {
      const e = Math.min(z - STRAP[0], STRAP[1] - z), v = overlap(x, y, z), a = around(x, y);
      if (e > -0.0005) {
        o.h = 0.00006 * n2; o.thread = o.accent = 0; o.leather = 1;
        if (Math.abs(a - TAB) > TAB_HALF + 0.03) row(e - 0.0019, a * 0.027, o); // under the overlapping end its own seam is enough
        if (v > -0.002) {
          o.h -= 0.0004 * bell(v + 0.0010, 0.0009);
          if (v > 0) { o.h = 0.00005 * n2; o.thread = 0; row(v - 0.0016, z + a * 0.026, o); }
          // Pull tab at the lower end: a small coloured piece with ribs.
          const tab = a - (TAB - TAB_HALF) - 0.02;
          if (v > 0 && tab < 0.15) { o.accent = step(0.15, 0.135, tab); o.thread *= 1 - o.accent; o.h += o.accent * 0.00025 * Math.sin(a * 0.026 / 0.0017 * Math.PI * 2); }
        }
      } else if (z > STRAP[1]) {
        // Knitted cuff behind the strap: ribs along the arm.
        o.leather = o.accent = o.thread = 0;
        o.h = 0.00035 * Math.cos(a * 46) - 0.0006 * bell(e, 0.0012);
      }
    }
    return o;
  }

  /** How the folds of a place follow the hand: + = deeper the more it closes (inside of the joints, palm), - = pulled flat (back of the joints). */
  function bends(x, y, z) {
    const at = where(x, y, z);
    if (at.f < 0) return y < seamHeight(x, z) && z < STRAP[0] ? 0.6 * step(0.004, 0.016, z) : 0;
    const [j1, j2] = joints[at.f], k = Math.max(step(0.013, 0.007, Math.abs(at.s - j1)), step(0.011, 0.006, Math.abs(at.s - j2)));
    return k * (at.back ? -1 : 1);
  }

  return { coarse, detail, where, seamHeight, bends };
}
