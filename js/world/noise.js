// Deterministic value noise shared by all generated textures and scenery.

/** Small seeded random generator. Returns a function giving 0..1. */
export function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash(ix, iy, seed) {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ Math.imul(seed, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Value noise 0..1. With `period` > 0 it tiles after that many cells. */
export function noise2(x, y, period = 0, seed = 1) {
  const fx = Math.floor(x), fy = Math.floor(y);
  let ax = fx, ay = fy, bx = fx + 1, by = fy + 1;
  if (period) {
    ax = ((ax % period) + period) % period; bx = ((bx % period) + period) % period;
    ay = ((ay % period) + period) % period; by = ((by % period) + period) % period;
  }
  let u = x - fx, v = y - fy;
  u = u * u * u * (u * (u * 6 - 15) + 10);
  v = v * v * v * (v * (v * 6 - 15) + 10);
  const a = hash(ax, ay, seed), b = hash(bx, ay, seed), c = hash(ax, by, seed), d = hash(bx, by, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

/** Fractal noise 0..1, tiling when `period` is an integer number of base cells. */
export function fbm2(x, y, octaves = 4, period = 0, seed = 1, gain = 0.5) {
  let sum = 0, amp = 1, total = 0, f = 1;
  for (let o = 0; o < octaves; o++) {
    sum += amp * noise2(x * f, y * f, period * f, seed + o * 17);
    total += amp;
    amp *= gain;
    f *= 2;
  }
  return sum / total;
}

export const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const smooth = (a, b, v) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
