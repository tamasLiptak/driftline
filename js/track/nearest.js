// Exact nearest-sample lookup on the centerline in near constant time.
import { atOnce } from './steps.js';

const CELL = 5;
const BLOCK = 16; // cells per side of a block
const PART = 4;   // cells per side of a part of it

/**
 * Every grid cell stores all samples that can be the nearest one for some point inside it.
 * @param {Float64Array} px
 * @param {Float64Array} pz
 * @param {{ minX, maxX, minZ, maxZ }} bounds
 * @returns {(x: number, z: number) => number} index of the nearest sample
 */
export const createNearest = (px, pz, bounds) => atOnce(nearestSteps(px, pz, bounds));
/** The same in steps (steps.js). */
export function* nearestSteps(px, pz, bounds) {
  const n = px.length;
  const { minX, minZ } = bounds;
  const nx = Math.ceil((bounds.maxX - minX) / CELL), nz = Math.ceil((bounds.maxZ - minZ) / CELL);
  // Cells are worked through in blocks and parts of blocks. Only samples that can matter somewhere in one are looked at for its cells,
  // in their old order, so the lists are the same as with all samples for every cell, and a long road loads fast.
  const lists = new Array(nx * nz), d = new Float64Array(n), wide = new Int32Array(n), some = new Int32Array(n);
  // Those of the first `count` samples in `from` (null: all) that can matter within `side` cells from cell (i, j) on go to `to`; returns how many.
  const pick = (from, count, to, i, j, side) => {
    const mx = minX + (i + side / 2) * CELL, mz = minZ + (j + side / 2) * CELL;
    let min = Infinity, m = 0;
    for (let q = 0; q < count; q++) {
      const k = from ? from[q] : q, dx = px[k] - mx, dz = pz[k] - mz;
      d[q] = Math.sqrt(dx * dx + dz * dz);
      if (d[q] < min) min = d[q];
    }
    // From the middle to a cell's middle and back, plus the reach of the cell itself.
    const reach = min + side * CELL * Math.SQRT2 + CELL * Math.SQRT2 + 1e-3;
    for (let q = 0; q < count; q++) if (d[q] <= reach) to[m++] = from ? from[q] : q;
    return m;
  };
  let total = 0;
  for (let bj = 0; bj < nz; bj += BLOCK) for (let bi = 0; bi < nx; bi += BLOCK) {
    if (!bi) yield;
    const inBlock = pick(null, n, wide, bi, bj, BLOCK);
    for (let pj = bj; pj < Math.min(nz, bj + BLOCK); pj += PART) for (let pi = bi; pi < Math.min(nx, bi + BLOCK); pi += PART) {
      const m = pick(wide, inBlock, some, pi, pj, PART);
      for (let j = pj; j < Math.min(nz, pj + PART); j++) for (let i = pi; i < Math.min(nx, pi + PART); i++) {
        const x = minX + (i + 0.5) * CELL, z = minZ + (j + 0.5) * CELL;
        let best = Infinity;
        for (let q = 0; q < m; q++) {
          const dx = px[some[q]] - x, dz = pz[some[q]] - z;
          d[q] = Math.sqrt(dx * dx + dz * dz);
          if (d[q] < best) best = d[q];
        }
        // Moving by half a diagonal changes both distances by at most that much.
        const limit = best + CELL * Math.SQRT2 + 1e-6, list = [];
        for (let q = 0; q < m; q++) if (d[q] <= limit) list.push(some[q]);
        lists[j * nx + i] = list;
        total += list.length;
      }
    }
  }
  const first = new Int32Array(nx * nz + 1), near = new Int32Array(total);
  for (let c = 0, at = 0; c < nx * nz; c++) {
    near.set(lists[c], at);
    first[c + 1] = at += lists[c].length;
  }
  // Outside the grid all samples are looked at, but for the runs of them whose box is farther away than one that is known.
  const RUN = 64, runs = Math.ceil(n / RUN), box = new Float64Array(runs * 4), away = new Float64Array(runs);
  for (let r = 0; r < runs; r++) { let a = Infinity, b = -Infinity, c = Infinity, e = -Infinity; for (let k = r * RUN; k < Math.min(n, r * RUN + RUN); k++) { a = Math.min(a, px[k]); b = Math.max(b, px[k]); c = Math.min(c, pz[k]); e = Math.max(e, pz[k]); } box.set([a, b, c, e], r * 4); }
  const outside = (x, z) => {
    let start = 0; for (let r = 0; r < runs; r++) { const dx = Math.max(box[r * 4] - x, 0, x - box[r * 4 + 1]), dz = Math.max(box[r * 4 + 2] - z, 0, z - box[r * 4 + 3]); away[r] = dx * dx + dz * dz; if (away[r] < away[start]) start = r; }
    const least = (from, bound) => { for (let k = from; k < Math.min(n, from + RUN); k++) { const dx = px[k] - x, dz = pz[k] - z, dd = dx * dx + dz * dz; if (dd < bound) bound = dd; } return bound; };
    const bound = least(start * RUN, Infinity); let best = 0, bd = Infinity;
    for (let r = 0; r < runs; r++) { if (away[r] > bound) continue; for (let k = r * RUN; k < Math.min(n, r * RUN + RUN); k++) { const dx = px[k] - x, dz = pz[k] - z, dd = dx * dx + dz * dz; if (dd < bd) { bd = dd; best = k; } } }
    return best;
  };

  return function nearest(x, z) {
    const i = Math.floor((x - minX) / CELL), j = Math.floor((z - minZ) / CELL);
    if (!(i >= 0 && j >= 0 && i < nx && j < nz)) return outside(x, z);
    const from = first[j * nx + i], to = first[j * nx + i + 1];
    let best = 0, bd = Infinity;
    for (let k = from; k < to; k++) {
      const id = near[k], dx = px[id] - x, dz = pz[id] - z, dd = dx * dx + dz * dz;
      if (dd < bd) {
        bd = dd;
        best = id;
      }
    }
    return best;
  };
}
