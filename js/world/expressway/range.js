// The mountains south of the city, carved the way nature does it: land that rises, and water that cuts valleys into it. Every place
// sends its water to its lowest neighbour; the more water comes together, the deeper it cuts, and no slope gets steeper than its rock can
// stand. That gives crests that branch, gullies and walls. What lies near the roads keeps its height. Pure functions, no three.js.
import { fbm2, noise2, smooth, clamp01 } from '../noise.js';
import { sunAt } from './sunWay.js';

const CELL = 16, X0 = -2700, Z0 = 1700, NX = 401, NZ = 173;   // m, places of the grid: to x 3700, z 4452
/** The main crest: x, z, m of height it strives for. */
const CREST = [[-2700, 3080, 120], [-2100, 3180, 430], [-1500, 3330, 720], [-900, 3480, 930], [-300, 3650, 1130], [150, 3700, 960], [620, 3590, 1180], [1050, 3560, 980], [1550, 3440, 1120], [2100, 3260, 740], [2700, 3060, 440], [3300, 2900, 180], [3700, 2850, 60]];
const STEPS = 30;

/** The crest at x: { z, high }. */
export function crestAt(x) {
  let i = 0; while (i < CREST.length - 2 && x > CREST[i + 1][0]) i++;
  const a = CREST[i], b = CREST[i + 1], t = clamp01((x - a[0]) / (b[0] - a[0])), s = t * t * (3 - 2 * t);
  return { z: a[1] + (b[1] - a[1]) * s + 190 * (noise2(x * 0.0024, 3, 0, 91) - 0.5), high: a[2] + (b[2] - a[2]) * s };
}

/**
 * @param {(x: number, z: number) => number} base height of the land without the mountains cut out, m
 * @param {(x: number, z: number) => number} own 0..1: how free the mountains are here (0: near a road, in the city)
 */
export function carve(base, own) {
  const n = NX * NZ, h = new Float32Array(n), free = new Float32Array(n), up = new Float32Array(n), hard = new Float32Array(n), to = new Int32Array(n), way = new Float32Array(n), area = new Float32Array(n), order = new Int32Array(n), first = new Int32Array(n), next = new Int32Array(n), low = new Float32Array(n), wear = new Float32Array(n);
  const OFF = Int32Array.of(-NX - 1, -NX, -NX + 1, -1, 1, NX - 1, NX, NX + 1), DIAG = CELL * Math.SQRT2, WAY = Float32Array.of(DIAG, CELL, DIAG, CELL, CELL, DIAG, CELL, DIAG), odd = new Float32Array(n); let wild = 5; for (let k = 0; k < n; k++) { wild = (wild * 16807) % 2147483647; odd[k] = 0.72 + 0.56 * wild / 2147483647; }
  for (let i = 0; i < NX; i++) {
    const x = X0 + i * CELL, c = crestAt(x);
    for (let j = 0; j < NZ; j++) {
      const z = Z0 + j * CELL, k = j * NX + i, rim = i === 0 || j === 0 || i === NX - 1 || j === NZ - 1; free[k] = rim ? 0 : own(x, z);
      const d = z < c.z ? (c.z - z) / 1500 : (z - c.z) / 800, body = Math.max(0, 1 - d), rough = fbm2(x * 0.0035, z * 0.0035, 3, 0, 95);
      // How fast it rises, how easily water cuts it: hard ribs stay as walls between soft gullies.
      up[k] = 1.75 * c.high * (0.1 + 0.9 * body ** 1.7) * (0.62 + 0.76 * rough) * (d < 1 ? 1 : 0.4); hard[k] = noise2(x * 0.0061, z * 0.0061, 0, 97); wear[k] = 1 - 0.78 * smooth(c.z - 60, c.z + 160, z); low[k] = j === NZ - 1 ? Math.min(560, 0.6 * c.high) : free[k] < 1 ? base(x, z) : 0; // behind the crest, where nobody looks, the land stays high: that keeps the crest back
      h[k] = low[k] * (1 - free[k]) + free[k] * (0.55 * up[k] * body + 3 * noise2(x * 0.031, z * 0.031, 0, 99));
    }
  }
  const K = 0.021;
  for (let step = 0; step < STEPS; step++) {
    // Where the water of a place goes.
    first.fill(-1); let fill = 0;
    for (let k = 0; k < n; k++) {
      to[k] = k; way[k] = 1; if (free[k] <= 0) continue; let best = 0;
      const y = h[k]; for (let q = 0; q < 8; q++) { const o = k + OFF[q], s = (y - h[o]) / WAY[q] * odd[o]; if (s > best) { best = s; to[k] = o; way[k] = WAY[q]; } } // `odd`: no two places alike, so water does not run in straight rows
    }
    for (let k = 0; k < n; k++) if (to[k] !== k) { next[k] = first[to[k]]; first[to[k]] = k; }
    // From the outlets upstream.
    for (let k = 0; k < n; k++) if (to[k] === k) { let a = fill; order[fill++] = k; while (a < fill) { for (let q = first[order[a++]]; q >= 0; q = next[q]) order[fill++] = q; } }
    area.fill(CELL * CELL); for (let a = n - 1; a >= 0; a--) { const k = order[a]; if (to[k] !== k) area[to[k]] += area[k]; }
    const dt = 1 / STEPS * 3;
    for (let a = 0; a < n; a++) {
      const k = order[a]; if (free[k] <= 0) continue; const r = to[k], raised = h[k] + up[k] * dt * Math.min(1, free[k] * 1.5);
      if (r === k) { h[k] = raised * 0.5 + h[k] * 0.5; continue; }
      const F = K * wear[k] * (1.5 - hard[k]) * dt * Math.sqrt(area[k]) / way[k] * 100, cut = (raised + F * h[r]) / (1 + F), steep = (0.72 + 1.5 * smooth(0.45, 0.74, hard[k]) * smooth(220, 520, h[k])) * odd[k];
      h[k] = Math.min(cut, h[r] + steep * way[k]);
    }
  }
  // What the ground looks like needs: how much water runs here, how deep a place lies among its neighbours.
  const flow = new Float32Array(n), hollow = new Float32Array(n);
  for (let k = 0; k < n; k++) { flow[k] = smooth(7.2, 11, Math.log(area[k])); const i = k % NX, j = (k - i) / NX; if (i > 2 && j > 2 && i < NX - 3 && j < NZ - 3) hollow[k] = ((h[k - 3] + h[k + 3] + h[k - 3 * NX] + h[k + 3 * NX]) / 4 - h[k]) / (3 * CELL); }
  return { h, free, flow, hollow, ...hours(h) };
}

/** From when to when (hours) the sun reaches a place over the crests around: each hour the rays are followed over every second place. */
function hours(h) {
  const W = (NX + 1) >> 1, H = (NZ + 1) >> 1, from = new Float32Array(W * H).fill(24), till = new Float32Array(W * H).fill(0), d = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } }, STEP = 0.5;
  for (let hour = 5.75; hour < 18.3; hour += STEP) {
    sunAt(hour, d); const l = Math.max(Math.abs(d.x), Math.abs(d.z)), ax = d.x / l, az = d.z / l, rise = d.y / l * CELL * 2;
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      let y = h[2 * j * NX + 2 * i] + 5, u = i, v = j, lit = true; while (y < 1250) { u += ax; v += az; y += rise; const a = Math.round(u), b = Math.round(v); if (a < 0 || b < 0 || a >= W || b >= H) break; if (h[2 * b * NX + 2 * a] > y) { lit = false; break; } }
      if (lit) { const k = j * W + i; if (hour - STEP / 2 < from[k]) from[k] = hour - STEP / 2; till[k] = hour + STEP / 2; }
    }
  }
  for (let k = 0; k < W * H; k++) { if (till[k] === 0) { from[k] = 12; till[k] = 12; } if (from[k] < 5.7) from[k] = 4; if (till[k] > 18.2) till[k] = 20; } return { from, till };
}

/** Smooth curve through four places (Catmull-Rom). */
const curve = (a, b, c, d, t) => b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));

/** @returns {{ share(x, z): number, height(x, z): number, flow(x, z): number, hollow(x, z): number }} read from the grid */
export function createRange(base, own) {
  const grid = carve(base, own);
  const linear = (A, x, z) => { const u = (x - X0) / CELL, v = (z - Z0) / CELL; if (u < 0 || v < 0 || u >= NX - 1 || v >= NZ - 1) return 0; const i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * NX + i; return (A[k] * (1 - a) + A[k + 1] * a) * (1 - b) + (A[k + NX] * (1 - a) + A[k + NX + 1] * a) * b; };
  const round = (A, x, z) => {
    const u = Math.min(NX - 2.01, Math.max(1, (x - X0) / CELL)), v = Math.min(NZ - 2.01, Math.max(1, (z - Z0) / CELL)), i = u | 0, j = v | 0, a = u - i, b = v - j, r = [0, 0, 0, 0];
    for (let q = 0; q < 4; q++) { const k = (j + q - 1) * NX + i; r[q] = curve(A[k - 1], A[k], A[k + 1], A[k + 2], a); } return curve(r[0], r[1], r[2], r[3], b);
  };
  // Read a little beside the place: bends every line that still runs along the grid.
  const aside = (x, z, k) => [x + k * (56 * (noise2(x * 0.0062, z * 0.0062, 0, 101) - 0.5) + 22 * (noise2(x * 0.021, z * 0.021, 0, 103) - 0.5)), z + k * (56 * (noise2(x * 0.0062, z * 0.0062, 0, 105) - 0.5) + 22 * (noise2(x * 0.021, z * 0.021, 0, 107) - 0.5))];
  const half = (A, x, z) => { const W = (NX + 1) >> 1, H = (NZ + 1) >> 1, u = Math.min(W - 1.01, Math.max(0, (x - X0) / CELL / 2)), v = Math.min(H - 1.01, Math.max(0, (z - Z0) / CELL / 2)), i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * W + i; return (A[k] * (1 - a) + A[k + 1] * a) * (1 - b) + (A[k + W] * (1 - a) + A[k + W + 1] * a) * b; };
  /** Hard layers stand out as walls, soft ones lie back as ledges. */
  const ledges = (x, z, y, k) => { const hard = k * smooth(430, 580, y) * smooth(0.36, 0.6, noise2(x * 0.0037, z * 0.0037, 0, 109)); if (hard <= 0) return y; const t = (y * 0.95 + x * 0.17 - z * 0.25) / 47 + 0.3 * noise2(x * 0.007, z * 0.007, 0, 111), s = t + 0.8 * noise2(t * 0.45, 5, 0, 115), n = Math.floor(s), f = s - n; return y + (8 + 48 * noise2(n * 1.7 + 0.5, x * 0.0016, 0, 117)) * hard * (smooth(0.2, 0.85, f) - f); };
  return { grid, sun: (x, z) => [half(grid.from, x, z), half(grid.till, x, z)], share: (x, z) => linear(grid.free, x, z), height: (x, z) => { const k = linear(grid.free, x, z), [a, b] = aside(x, z, k); return ledges(x, z, round(grid.h, a, b), k) + 7 * k * (fbm2(x * 0.034, z * 0.034, 2, 0, 113) - 0.5); }, flow: (x, z) => { const [a, b] = aside(x, z, linear(grid.free, x, z)); return linear(grid.flow, a, b); }, hollow: (x, z) => { const [a, b] = aside(x, z, linear(grid.free, x, z)); return linear(grid.hollow, a, b); } };
}
