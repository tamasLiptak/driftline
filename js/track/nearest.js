// Exact nearest-sample lookup on the centerline in near constant time.

const CELL = 5;
const BLOCK = 16; // cells per side of a block

/**
 * Every grid cell stores all samples that can be the nearest one for some point inside it.
 * @param {Float64Array} px
 * @param {Float64Array} pz
 * @param {{ minX, maxX, minZ, maxZ }} bounds
 * @returns {(x: number, z: number) => number} index of the nearest sample
 */
export function createNearest(px, pz, bounds) {
  const n = px.length;
  const { minX, minZ } = bounds;
  const nx = Math.ceil((bounds.maxX - minX) / CELL), nz = Math.ceil((bounds.maxZ - minZ) / CELL);
  // Cells are worked through in blocks. Only samples that can matter somewhere in a block are looked at for its cells,
  // in their old order, so the lists are the same as with all samples for every cell, and a long road loads fast.
  const lists = new Array(nx * nz), d = new Float64Array(n), some = new Int32Array(n);
  let total = 0;
  for (let bj = 0; bj < nz; bj += BLOCK) for (let bi = 0; bi < nx; bi += BLOCK) {
    const mx = minX + (bi + BLOCK / 2) * CELL, mz = minZ + (bj + BLOCK / 2) * CELL;
    let min = Infinity;
    for (let k = 0; k < n; k++) {
      const dx = px[k] - mx, dz = pz[k] - mz;
      d[k] = Math.sqrt(dx * dx + dz * dz);
      if (d[k] < min) min = d[k];
    }
    // From the middle of the block to a cell's middle and back, plus the reach of the cell itself.
    const reach = min + BLOCK * CELL * Math.SQRT2 + CELL * Math.SQRT2 + 1e-3;
    let m = 0;
    for (let k = 0; k < n; k++) if (d[k] <= reach) some[m++] = k;
    for (let j = bj; j < Math.min(nz, bj + BLOCK); j++) for (let i = bi; i < Math.min(nx, bi + BLOCK); i++) {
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
  const first = new Int32Array(nx * nz + 1), near = new Int32Array(total);
  for (let c = 0, at = 0; c < nx * nz; c++) {
    near.set(lists[c], at);
    first[c + 1] = at += lists[c].length;
  }
  const all = Int32Array.from({ length: n }, (_, k) => k);

  return function nearest(x, z) {
    const i = Math.floor((x - minX) / CELL), j = Math.floor((z - minZ) / CELL);
    const known = i >= 0 && j >= 0 && i < nx && j < nz;
    const list = known ? near : all;
    const from = known ? first[j * nx + i] : 0, to = known ? first[j * nx + i + 1] : n;
    let best = 0, bd = Infinity;
    for (let k = from; k < to; k++) {
      const id = list[k], dx = px[id] - x, dz = pz[id] - z, dd = dx * dx + dz * dz;
      if (dd < bd) {
        bd = dd;
        best = id;
      }
    }
    return best;
  };
}
