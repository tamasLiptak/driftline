// The fine shape of the mountains: what water and falling stones made of the slopes, worked out beforehand by dev/range.mjs and kept in
// reliefData.js (m to add, every STEP m) and textures/range-*.webp (normals and traces, every 4 m). Pure functions, no three.js.
import { DATA } from './reliefData.js';

/** The part of the map it covers, m. */
export const RELIEF = Object.freeze({ x: -2700, z: 1700, wide: 6400, deep: 2304, step: 8, unit: 0.2 });
const NX = RELIEF.wide / RELIEF.step, NZ = RELIEF.deep / RELIEF.step;
/** What the land was like when the shape was worked out: dev/range.mjs must run again when this no longer fits reliefData.js SIGN. */
export function signOf(rawAt) { let sum = 0; for (let j = 0; j < 16; j++) for (let i = 0; i < 40; i++) sum = (sum * 31 + Math.round(rawAt(RELIEF.x + 80 + i * 158, RELIEF.z + 70 + j * 142) * 4) + 65536) % 1000000007; return sum; }
let grid = null;
function read() { const raw = atob(DATA), n = raw.length; grid = new Int8Array(NX * NZ); let k = 0; for (let i = 0; i < n && k < grid.length; i++) { const v = (raw.charCodeAt(i) << 24) >> 24; if (v === -128) { k += raw.charCodeAt(++i) + 1; } else grid[k++] = v; } } // -128, n: a run of n + 1 zeros
/** m to add to the land at a place; 0 near the roads and outside. */
export function reliefAt(x, z) {
  const u = (x - RELIEF.x) / RELIEF.step - 0.5, v = (z - RELIEF.z) / RELIEF.step - 0.5; if (u < 0 || v < 0 || u >= NX - 1 || v >= NZ - 1) return 0; if (!grid) read();
  const i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * NX + i; return RELIEF.unit * ((grid[k] * (1 - a) + grid[k + 1] * a) * (1 - b) + (grid[k + NX] * (1 - a) + grid[k + NX + 1] * a) * b);
}
