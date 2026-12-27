// Walls are the contour line of the drivable area (road corridor + pad + entrance).
// A contour is always a set of closed loops, so there can be no gap in the barrier.

const CELL = 1;          // contour grid, m
const ROUND = 8;         // size of the blend where areas meet, m
const TOLERANCE = 0.04;  // largest deviation when points are merged, m
const MAX_LENGTH = 8;    // longest wall segment, m
const MIN_LENGTH = 0.5;

/** Signed distance to a box with rounded corners, negative inside. */
export function roundedBox({ minX, maxX, minZ, maxZ }, r) {
  const cx = (minX + maxX) / 2, cz = (minZ + maxZ) / 2;
  const hx = (maxX - minX) / 2 - r, hz = (maxZ - minZ) / 2 - r;
  return (x, z) => {
    const dx = Math.abs(x - cx) - hx, dz = Math.abs(z - cz) - hz;
    return Math.hypot(Math.max(dx, 0), Math.max(dz, 0)) + Math.min(Math.max(dx, dz), 0) - r;
  };
}

/** Union of two distance fields with a rounded inner corner. */
function blend(a, b) {
  const h = Math.max(ROUND - Math.abs(a - b), 0) / ROUND;
  return Math.min(a, b) - (h * h * ROUND) / 4;
}

/**
 * Closed contour loops of the union of discs and extra shapes.
 * @param {Array<{ x: number, z: number, r: number }>} discs
 * @param {Array<(x: number, z: number) => number>} shapes signed distance functions
 * @param {{ minX, maxX, minZ, maxZ }} bounds must contain everything
 * @returns {Array<Array<[number, number]>>}
 */
export function contourLoops(discs, shapes, bounds) {
  const { minX, minZ } = bounds;
  const nx = Math.ceil((bounds.maxX - minX) / CELL) + 1;
  const nz = Math.ceil((bounds.maxZ - minZ) / CELL) + 1;
  const field = new Float64Array(nx * nz).fill(1e3);
  for (const d of discs) {
    const R = d.r + ROUND + 2; // exact as far out as the blend needs it
    const i0 = Math.max(0, Math.ceil((d.x - R - minX) / CELL)), i1 = Math.min(nx - 1, Math.floor((d.x + R - minX) / CELL));
    const j0 = Math.max(0, Math.ceil((d.z - R - minZ) / CELL)), j1 = Math.min(nz - 1, Math.floor((d.z + R - minZ) / CELL));
    for (let j = j0; j <= j1; j++) {
      const dz = minZ + j * CELL - d.z;
      for (let i = i0; i <= i1; i++) {
        const dx = minX + i * CELL - d.x;
        const v = Math.sqrt(dx * dx + dz * dz) - d.r;
        if (v < field[j * nx + i]) field[j * nx + i] = v;
      }
    }
  }
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      let v = field[j * nx + i];
      for (const s of shapes) v = blend(v, s(minX + i * CELL, minZ + j * CELL));
      field[j * nx + i] = v === 0 ? 1e-9 : v;
    }
  }

  // Marching squares. Every crossed grid edge becomes one vertex with exactly two neighbors.
  const links = new Map(); // edge id -> neighbor edge ids
  const link = (a, b) => {
    if (!links.has(a)) links.set(a, []);
    if (!links.has(b)) links.set(b, []);
    links.get(a).push(b);
    links.get(b).push(a);
  };
  const edgeX = (i, j) => (j * nx + i) * 2, edgeZ = (i, j) => (j * nx + i) * 2 + 1;
  for (let j = 0; j < nz - 1; j++) {
    for (let i = 0; i < nx - 1; i++) {
      const a = field[j * nx + i] < 0, b = field[j * nx + i + 1] < 0;
      const c = field[(j + 1) * nx + i + 1] < 0, d = field[(j + 1) * nx + i] < 0;
      if (a === b && b === c && c === d) continue;
      const cut = [];
      if (a !== b) cut.push(edgeX(i, j));
      if (b !== c) cut.push(edgeZ(i + 1, j));
      if (c !== d) cut.push(edgeX(i, j + 1));
      if (d !== a) cut.push(edgeZ(i, j));
      if (cut.length === 2) {
        link(cut[0], cut[1]);
      } else if (a) { // saddle: cut off the two corners that are inside
        link(cut[3], cut[0]);
        link(cut[1], cut[2]);
      } else {
        link(cut[0], cut[1]);
        link(cut[2], cut[3]);
      }
    }
  }
  const position = (id) => {
    const node = id >> 1, i = node % nx, j = (node - i) / nx, alongZ = id & 1;
    const v0 = field[node], v1 = field[alongZ ? node + nx : node + 1];
    const t = v0 / (v0 - v1);
    return [minX + (i + (alongZ ? 0 : t)) * CELL, minZ + (j + (alongZ ? t : 0)) * CELL];
  };
  const loops = [];
  const done = new Set();
  for (const first of links.keys()) {
    if (done.has(first)) continue;
    const loop = [];
    let prev = -1, cur = first;
    do {
      done.add(cur);
      loop.push(position(cur));
      const [p, q] = links.get(cur);
      const next = p === prev ? q : p;
      prev = cur;
      cur = next;
    } while (cur !== first);
    const line = simplify(loop);
    if (line.length > 2) loops.push(line); // less is a single grid point that the outline just touches
  }
  return loops;
}

/** Merge nearly straight runs of a closed loop into segments of at most MAX_LENGTH. */
function simplify(loop) {
  const n = loop.length;
  const out = [];
  for (let a = 0, b; a < n; a = b) {
    out.push(loop[a]);
    b = a + 1;
    for (let c = a + 2; c <= n; c++) {
      const A = loop[a], C = loop[c % n];
      const dx = C[0] - A[0], dz = C[1] - A[1], l = Math.hypot(dx, dz);
      if (l > MAX_LENGTH) break;
      let ok = true;
      for (let k = a + 1; k < c && ok; k++) {
        ok = l < MIN_LENGTH || Math.abs((loop[k][0] - A[0]) * dz - (loop[k][1] - A[1]) * dx) <= TOLERANCE * l;
      }
      if (!ok) break;
      b = c;
    }
  }
  // The last segment can be a tiny leftover.
  const p = out[out.length - 1];
  if (out.length > 4 && Math.hypot(p[0] - out[0][0], p[1] - out[0][1]) < MIN_LENGTH) out.pop();
  // A contour right through a grid point has that point twice, and the sharp nose between two roads has some almost on each other.
  return out.filter((q, i) => i === 0 || Math.hypot(q[0] - out[i - 1][0], q[1] - out[i - 1][1]) > 0.2);
}

/**
 * Spatial lookup for wall segments.
 * @param {Array<{ x1, z1, x2, z2 }>} walls
 * @param {{ minX, maxX, minZ, maxZ }} bounds
 * @param {number} [cell] bucket size, m
 * @returns {(x: number, z: number, radius: number, out?: object[]) => object[]}
 *   walls whose distance to (x, z) is at most `radius`; clears and refills `out`
 */
export function createWallIndex(walls, bounds, cell = 8) {
  const nx = Math.ceil((bounds.maxX - bounds.minX) / cell), nz = Math.ceil((bounds.maxZ - bounds.minZ) / cell);
  const cells = Array.from({ length: nx * nz }, () => []);
  const col = (v) => Math.max(0, Math.min(nx - 1, Math.floor((v - bounds.minX) / cell)));
  const row = (v) => Math.max(0, Math.min(nz - 1, Math.floor((v - bounds.minZ) / cell)));
  walls.forEach((w, id) => {
    for (let j = row(Math.min(w.z1, w.z2)); j <= row(Math.max(w.z1, w.z2)); j++) {
      for (let i = col(Math.min(w.x1, w.x2)); i <= col(Math.max(w.x1, w.x2)); i++) cells[j * nx + i].push(id);
    }
  });
  const stamp = new Float64Array(walls.length); // last query that looked at a wall
  let query = 0;

  return function wallsNear(x, z, radius, out = []) {
    out.length = 0;
    query++;
    const i0 = col(x - radius), i1 = col(x + radius), j0 = row(z - radius), j1 = row(z + radius);
    const r2 = radius * radius;
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const list = cells[j * nx + i];
        for (let k = 0; k < list.length; k++) {
          const id = list[k];
          if (stamp[id] === query) continue;
          stamp[id] = query;
          const w = walls[id];
          const dx = w.x2 - w.x1, dz = w.z2 - w.z1;
          const t = Math.max(0, Math.min(1, ((x - w.x1) * dx + (z - w.z1) * dz) / (dx * dx + dz * dz)));
          const ex = w.x1 + dx * t - x, ez = w.z1 + dz * t - z;
          if (ex * ex + ez * ez <= r2) out.push(w);
        }
      }
    }
    return out;
  };
}
