// Ground height baked into a grid and read back through a uniform cubic B-spline.
// The spline is C2, so the road has no facets or steps for the suspension to find.
import { atOnce } from './steps.js';

const CELL = 2.5;       // grid spacing, m
const CORE = 5;         // blur of the road profile along the road, m
const BANK_REACH = 9;   // banking acts up to this distance from the centerline, then levels out
const FLAT_FROM = 10;   // fully flat up to this distance from a flat area
const FLAT_TO = 40;     // free terrain from here on
const END_REACH = 40;   // samples (m) at each end of an open line that see the ground beyond the end

const LONG = 6000;       // samples from which on a circuit is baked in blocks, each from the road near it
const BLOCK = 8;        // grid points per side of such a block
const REGION = 8;       // blocks per side of a region: its blocks look only at the road that matters for the region
const AWAY = 110;       // m from the road from which on nobody drives: there only the corners of a block are worked out

const smoothstep = (a, b, v) => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const rectDist = (r, x, z) => Math.hypot(
  Math.max(r.minX - x, 0, x - r.maxX), Math.max(r.minZ - z, 0, z - r.maxZ));

/**
 * @param {{ x, z, nx, nz, y, bank: Float64Array, n: number }} line centerline samples;
 *   `bank` is the rise per meter toward the left side; `share` 0..1 (long rings only) how much a sample counts
 * @param {{ minX, maxX, minZ, maxZ }} bounds
 * @param {Array<{ minX, maxX, minZ, maxZ }>} flats areas forced to `flatHeight`
 * @param {number} flatHeight
 * @param {{ a: number, b: number, from: number, ramp: number }|null} [tilt] mountain plane: beyond
 *   `line.edge[k] + from` the ground leaves the road level and follows height = a x + b z + const
 * @returns {{ heightAt(x: number, z: number): number,
 *   normalAt(x: number, z: number, out?: object): {x: number, y: number, z: number} }}
 */
export const bakeTerrain = (line, bounds, flats, flatHeight, tilt = null) => atOnce(terrainSteps(line, bounds, flats, flatHeight, tilt));
/** The same in steps (steps.js). */
export function* terrainSteps(line, bounds, flats, flatHeight, tilt = null) {
  const x0 = bounds.minX - 2 * CELL, z0 = bounds.minZ - 2 * CELL;
  const nx = Math.ceil((bounds.maxX - x0) / CELL) + 4;
  const nz = Math.ceil((bounds.maxZ - z0) / CELL) + 4;
  const grid = new Float64Array(nx * nz);

  // Every second sample is plenty: the kernel is several meters wide.
  const m = line.n >> 1;
  const pick = (arr) => Float64Array.from({ length: m }, (_, k) => arr[k * 2]);
  const sx = pick(line.x), sz = pick(line.z), sy = pick(line.y);
  const lx = pick(line.nx), lz = pick(line.nz), sb = pick(line.bank);
  const se = tilt ? pick(line.edge) : null, share = line.share ? pick(line.share) : null;
  // Ends of an open line: beyond them the distance along the road counts as lateral distance too.
  const n1 = line.n - 1;
  const t0x = line.x[1] - line.x[0], t0z = line.z[1] - line.z[0], t0 = Math.hypot(t0x, t0z);
  const t1x = line.x[n1] - line.x[n1 - 1], t1z = line.z[n1] - line.z[n1 - 1], t1 = Math.hypot(t1x, t1z);

  // The tilt ramp of each sample, worked out once: smoothstep(se + from, se + from + ramp, v) with the same
  // operations in the same order as before, so the baked grid stays bit-identical.
  const rampFrom = tilt ? new Float64Array(m) : null, rampSpan = tilt ? new Float64Array(m) : null;
  if (tilt) {
    for (let k = 0; k < m; k++) {
      const a = se[k] + tilt.from, b = se[k] + tilt.from + tilt.ramp;
      rampFrom[k] = a;
      rampSpan[k] = b - a;
    }
  }
  const tiltA = tilt ? tilt.a : 0, tiltB = tilt ? tilt.b : 0;
  const CORE2 = CORE * CORE;

  // A long ring: the weight falls with the sixth power of the distance, so road more than three times as far away as the
  // nearest does not count. The shorter tracks keep the full sum: their records and ghosts belong to exactly that ground.
  const long = !tilt && line.n > LONG;
  if (long) {
    const d = new Float64Array(m), wide = new Int32Array(m), some = new Int32Array(m), SIDE = BLOCK * REGION;
    // Those of the first `count` samples in `from` that matter within `half` m of a place go to `to`; returns how many, `min` is the nearest.
    let min = 0;
    const pickNear = (from, count, to, bi, bj, side) => {
      const mx = x0 + (bi + side / 2) * CELL, mz = z0 + (bj + side / 2) * CELL, half = side * CELL * Math.SQRT1_2;
      let c = 0; min = Infinity;
      for (let q = 0; q < count; q++) { const k = from[q]; d[q] = Math.sqrt((sx[k] - mx) ** 2 + (sz[k] - mz) ** 2); if (d[q] < min) min = d[q]; }
      const reach = 3 * min + 4 * half + 40;
      for (let q = 0; q < count; q++) if (d[q] <= reach) to[c++] = from[q];
      return c;
    };
    const height = (i, j, count, skip) => {
      const x = x0 + i * CELL, z = z0 + j * CELL;
      let sum = 0, wsum = 0;
      for (let q = 0; q < count; q += skip) {
        const k = some[q], dx = x - sx[k], dz = z - sz[k];
        const near = 1 / (dx * dx + dz * dz + CORE2), w = near * near * near * (share ? share[k] : 1);
        const lat = dx * lx[k] + dz * lz[k];
        sum += w * (sy[k] + sb[k] * Math.max(-BANK_REACH, Math.min(BANK_REACH, lat)));
        wsum += w;
      }
      let flat = Infinity;
      for (const r of flats) flat = Math.min(flat, rectDist(r, x, z));
      return flatHeight + (sum / wsum - flatHeight) * smoothstep(FLAT_FROM, FLAT_TO, flat);
    };
    const every = Int32Array.from({ length: m }, (_, k) => k);
    for (let rj = 0; rj < nz; rj += SIDE) for (let ri = 0; ri < nx; ri += SIDE) {
      yield; const inRegion = pickNear(every, m, wide, ri, rj, SIDE);
      for (let bj = rj; bj < Math.min(nz, rj + SIDE); bj += BLOCK) for (let bi = ri; bi < Math.min(nx, ri + SIDE); bi += BLOCK) {
        const count = pickNear(wide, inRegion, some, bi, bj, BLOCK), J = Math.min(nz, bj + BLOCK), I = Math.min(nx, bi + BLOCK);
        if (min > AWAY) {
          const a = height(bi, bj, count, 4), b = height(bi + BLOCK, bj, count, 4), c = height(bi, bj + BLOCK, count, 4), e = height(bi + BLOCK, bj + BLOCK, count, 4);
          for (let j = bj; j < J; j++) for (let i = bi; i < I; i++) { const u = (i - bi) / BLOCK, v = (j - bj) / BLOCK; grid[j * nx + i] = (a + (b - a) * u) * (1 - v) + (c + (e - c) * u) * v; }
        } else for (let j = bj; j < J; j++) for (let i = bi; i < I; i++) grid[j * nx + i] = height(i, j, count, 1);
      }
    }
  } else for (let j = 0; j < nz; j++) {
    if (!(j & 7)) yield;
    for (let i = 0; i < nx; i++) {
      const x = x0 + i * CELL, z = z0 + j * CELL;
      let flat = Infinity;
      for (const r of flats) flat = Math.min(flat, rectDist(r, x, z));
      const free = smoothstep(FLAT_FROM, FLAT_TO, flat);
      let h = flatHeight;
      if (free > 0) {
        // Distance-weighted mean of the road profile; the nearest road dominates.
        let sum = 0, wsum = 0;
        if (tilt) {
          const before = Math.max(0, -((x - line.x[0]) * t0x + (z - line.z[0]) * t0z) / t0);
          const after = Math.max(0, ((x - line.x[n1]) * t1x + (z - line.z[n1]) * t1z) / t1);
          const ends = END_REACH >> 1;
          for (let k = 0; k < m; k++) {
            const beyond = k < ends ? before : k >= m - ends ? after : 0;
            const dx = x - sx[k], dz = z - sz[k];
            const q = 1 / (dx * dx + dz * dz + CORE2);
            const w = q * q * q;
            const lat = dx * lx[k] + dz * lz[k];
            // smoothstep, inlined (this loop runs a few hundred million times on a long pass)
            const t = Math.max(0, Math.min(1, (Math.sqrt(lat * lat + beyond * beyond) - rampFrom[k]) / rampSpan[k]));
            const out = t * t * (3 - 2 * t);
            sum += w * (sy[k] + sb[k] * Math.max(-BANK_REACH, Math.min(BANK_REACH, lat)) + out * (tiltA * dx + tiltB * dz));
            wsum += w;
          }
        } else for (let k = 0; k < m; k++) {
          const dx = x - sx[k], dz = z - sz[k];
          const q = 1 / (dx * dx + dz * dz + CORE * CORE);
          const w = q * q * q;
          const lat = dx * lx[k] + dz * lz[k];
          sum += w * (sy[k] + sb[k] * Math.max(-BANK_REACH, Math.min(BANK_REACH, lat)));
          wsum += w;
        }
        h = sum / wsum;
      }
      grid[j * nx + i] = flatHeight + (h - flatHeight) * free;
    }
  }

  const maxU = nx - 3 - 1e-6, maxV = nz - 3 - 1e-6;

  function heightAt(x, z) {
    const u = Math.max(1, Math.min(maxU, (x - x0) / CELL));
    const v = Math.max(1, Math.min(maxV, (z - z0) / CELL));
    const i = Math.floor(u), j = Math.floor(v);
    const f = u - i, g = v - j, f1 = 1 - f, g1 = 1 - g;
    // Cubic B-spline weights, times 6.
    const a0 = f1 * f1 * f1, a1 = 3 * f * f * f - 6 * f * f + 4, a3 = f * f * f, a2 = 6 - a0 - a1 - a3;
    const b0 = g1 * g1 * g1, b1 = 3 * g * g * g - 6 * g * g + 4, b3 = g * g * g, b2 = 6 - b0 - b1 - b3;
    let o = (j - 1) * nx + i - 1;
    const r0 = a0 * grid[o] + a1 * grid[o + 1] + a2 * grid[o + 2] + a3 * grid[o + 3];
    o += nx;
    const r1 = a0 * grid[o] + a1 * grid[o + 1] + a2 * grid[o + 2] + a3 * grid[o + 3];
    o += nx;
    const r2 = a0 * grid[o] + a1 * grid[o + 1] + a2 * grid[o + 2] + a3 * grid[o + 3];
    o += nx;
    const r3 = a0 * grid[o] + a1 * grid[o + 1] + a2 * grid[o + 2] + a3 * grid[o + 3];
    return (b0 * r0 + b1 * r1 + b2 * r2 + b3 * r3) / 36;
  }

  function normalAt(x, z, out = { x: 0, y: 1, z: 0 }) {
    const u = (x - x0) / CELL, v = (z - z0) / CELL;
    const uc = Math.max(1, Math.min(maxU, u)), vc = Math.max(1, Math.min(maxV, v));
    const i = Math.floor(uc), j = Math.floor(vc);
    const f = uc - i, g = vc - j, f1 = 1 - f, g1 = 1 - g;
    const a0 = f1 * f1 * f1, a1 = 3 * f * f * f - 6 * f * f + 4, a3 = f * f * f, a2 = 6 - a0 - a1 - a3;
    const b0 = g1 * g1 * g1, b1 = 3 * g * g * g - 6 * g * g + 4, b3 = g * g * g, b2 = 6 - b0 - b1 - b3;
    // Derivatives of the same weights.
    const c0 = -3 * f1 * f1, c1 = 9 * f * f - 12 * f, c3 = 3 * f * f, c2 = -c0 - c1 - c3;
    const d0 = -3 * g1 * g1, d1 = 9 * g * g - 12 * g, d3 = 3 * g * g, d2 = -d0 - d1 - d3;
    let gx = 0, gz = 0;
    for (let r = 0; r < 4; r++) {
      const o = (j - 1 + r) * nx + i - 1;
      const p0 = grid[o], p1 = grid[o + 1], p2 = grid[o + 2], p3 = grid[o + 3];
      const b = r === 0 ? b0 : r === 1 ? b1 : r === 2 ? b2 : b3;
      const d = r === 0 ? d0 : r === 1 ? d1 : r === 2 ? d2 : d3;
      gx += b * (c0 * p0 + c1 * p1 + c2 * p2 + c3 * p3);
      gz += d * (a0 * p0 + a1 * p1 + a2 * p2 + a3 * p3);
    }
    // Beyond the grid the height stays constant along the clamped axis.
    gx = u === uc ? gx / (36 * CELL) : 0;
    gz = v === vc ? gz / (36 * CELL) : 0;
    const l = 1 / Math.sqrt(gx * gx + gz * gz + 1);
    out.x = -gx * l;
    out.y = l;
    out.z = -gz * l;
    return out;
  }

  return { heightAt, normalAt };
}
