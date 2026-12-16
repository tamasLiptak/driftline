// Exact nearest-sample lookup on the centerline in near constant time.

const CELL = 5;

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
  const first = new Int32Array(nx * nz + 1);
  const ids = [];
  const d = new Float64Array(n);
  for (let c = 0; c < nx * nz; c++) {
    const x = minX + ((c % nx) + 0.5) * CELL, z = minZ + (Math.floor(c / nx) + 0.5) * CELL;
    let min = Infinity;
    for (let k = 0; k < n; k++) {
      const dx = px[k] - x, dz = pz[k] - z;
      d[k] = Math.sqrt(dx * dx + dz * dz);
      if (d[k] < min) min = d[k];
    }
    // Moving by half a diagonal changes both distances by at most that much.
    const limit = min + CELL * Math.SQRT2 + 1e-6;
    for (let k = 0; k < n; k++) if (d[k] <= limit) ids.push(k);
    first[c + 1] = ids.length;
  }
  const near = Int32Array.from(ids);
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
