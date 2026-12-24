// Shade of the cabin, worked into the vertices when a cockpit is built. The cabin is filled into a coarse grid, light from
// the windows is pushed through it from 21 directions, and every vertex reads how much arrives in front of its surface.
// So the foot well, the gap beside the seats and the back of the dash are dark because something stands in the way there.
import * as THREE from 'three';

const CELL = 0.045;          // m
/** Directions toward the light, [x, y, z, brightness]: the sky above, the land level with the car, a little from the road. */
const RAYS = [];
for (const y of [1, 0, -1]) {
  for (const x of [-1, 0, 1]) {
    for (const z of [-1, 0, 1]) {
      if ((!x && !y && !z) || (y < 0 && (!!x === !!z))) continue;
      const l = Math.hypot(x, y, z);
      RAYS.push([x, y, z, (y > 0 ? 1 : y < 0 ? 0.35 : 0.7) / l]);
    }
  }
}

/**
 * @param {object} seat measurements of buildModel
 * @param {THREE.BufferGeometry[]} geometries of the cabin in body space; each gets the attribute aCabin [shade, glow]
 * @param {{ solids?: number[][], lamps?: number[][] }} [o] solids: boxes [x0, x1, y0, y1, z0, z1] that also stand in the light
 *   (seats); lamps: [x, y, z, strength], places that glow on what is around them (dials, displays)
 */
export function bakeShade(seat, geometries, { solids = [], lamps = [] } = {}) {
  const { side, floor, belt, dashTop, dashRear, header, seatZ } = seat;
  const X0 = -side - 0.05 - CELL, Y0 = floor - 0.04 - CELL, Z0 = seatZ - 0.62 - CELL; // one row of cells around the cabin holds the light outside
  const nx = Math.ceil(-2 * X0 / CELL), ny = Math.ceil((header.y + 0.09 - Y0) / CELL) + 1, nz = Math.ceil((dashRear + 0.4 - Z0) / CELL) + 1, n = nx * ny * nz;
  const at = (i, j, k) => (k * ny + j) * nx + i;
  const full = new Uint8Array(n);
  const mark = (x, y, z) => {
    const i = ((x - X0) / CELL) | 0, j = ((y - Y0) / CELL) | 0, k = ((z - Z0) / CELL) | 0;
    if (i > 0 && j > 0 && k > 0 && i < nx - 1 && j < ny - 1 && k < nz - 1) full[(k * ny + j) * nx + i] = 1;
  };
  for (const g of geometries) {
    const p = g.attributes.position.array, idx = g.index.array;
    for (let t = 0; t < idx.length; t += 3) {
      const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
      const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
      const long = Math.max(Math.abs(ux), Math.abs(uy), Math.abs(uz), Math.abs(vx), Math.abs(vy), Math.abs(vz));
      if (long < CELL) { mark(p[a] + (ux + vx) / 3, p[a + 1] + (uy + vy) / 3, p[a + 2] + (uz + vz) / 3); continue; }
      const m = Math.min(60, Math.ceil(long / CELL * 1.5));
      for (let i = 0; i <= m; i++) for (let j = 0; j <= m - i; j++) { const u = i / m, v = j / m; mark(p[a] + ux * u + vx * v, p[a + 1] + uy * u + vy * v, p[a + 2] + uz * u + vz * v); }
    }
  }
  for (const [x0, x1, y0, y1, z0, z1] of solids) for (let x = x0; x < x1; x += CELL) for (let y = y0; y < y1; y += CELL) for (let z = z0; z < z1; z += CELL) mark(x, y, z);

  // Light that arrives in a cell, sorted by the side it comes from: +x, -x, +y, -y, +z, -z.
  const cube = new Float32Array(n * 6), here = new Float32Array(n), total = [0, 0, 0, 0, 0, 0];
  const sill = (belt + 0.01 - Y0) / CELL, cowl = (dashTop - 0.02 - Y0) / CELL, roof0 = (seatZ - 0.55 - Z0) / CELL, roof1 = (header.z - Z0) / CELL;
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    if (j === ny - 1) here[at(i, j, k)] = k > roof1 || k < roof0 ? 1 : 0;                    // the glass before and behind the roof
    else if (j > 0 && (i === 0 || i === nx - 1 || k === 0)) here[at(i, j, k)] = j > sill ? 1 : 0;
    else if (j > 0 && k === nz - 1) here[at(i, j, k)] = j > cowl ? 1 : 0;
  }
  for (const [dx, dy, dz, power] of RAYS) {
    // A level ray stands for all directions around it, so part of its light also falls on what faces up.
    const step = at(dx, dy, dz), sx = dx > 0 ? 0 : 1, sy = dy < 0 ? 3 : 2, sz = dz > 0 ? 4 : 5, px = dx ? power : 0, py = dy ? power : power * 0.6, pz = dz ? power : 0;
    total[sx] += px; total[sy] += py; total[sz] += pz;
    const is = dx > 0 ? -1 : 1, js = dy > 0 ? -1 : 1, ks = dz > 0 ? -1 : 1;
    for (let c = 2, k = dz > 0 ? nz - 2 : 1; c < nz; c++, k += ks) {
      for (let b = 2, j = dy > 0 ? ny - 2 : 1; b < ny; b++, j += js) {
        for (let a = 2, me = at(dx > 0 ? nx - 2 : 1, j, k); a < nx; a++, me += is) {
          const light = here[me] = full[me + step] ? 0 : here[me + step];
          if (light > 0) { cube[me * 6 + sx] += light * px; cube[me * 6 + sy] += light * py; cube[me * 6 + sz] += light * pz; }
        }
      }
    }
  }
  for (let q = 0; q < cube.length; q++) cube[q] /= total[q % 6];

  const read = (x, y, z, s) => { // between the cells
    const fx = Math.min(nx - 1.001, Math.max(0, x)), fy = Math.min(ny - 1.001, Math.max(0, y)), fz = Math.min(nz - 1.001, Math.max(0, z));
    const i = fx | 0, j = fy | 0, k = fz | 0, u = fx - i, v = fy - j, w = fz - k, o = at(i, j, k) * 6 + s, X = 6, Y = nx * 6, Z = nx * ny * 6;
    const low = (cube[o] * (1 - u) + cube[o + X] * u) * (1 - v) + (cube[o + Y] * (1 - u) + cube[o + X + Y] * u) * v;
    const high = (cube[o + Z] * (1 - u) + cube[o + X + Z] * u) * (1 - v) + (cube[o + Y + Z] * (1 - u) + cube[o + X + Y + Z] * u) * v;
    return low * (1 - w) + high * w;
  };
  for (const g of geometries) {
    const p = g.attributes.position.array, q = g.attributes.normal.array, out = new Uint8Array(p.length / 3 * 4);
    for (let v = 0, o = 0; v < p.length; v += 3, o += 4) {
      const ax = q[v], ay = q[v + 1], az = q[v + 2];
      const x = (p[v] - X0) / CELL - 0.5 + ax * 1.1, y = (p[v + 1] - Y0) / CELL - 0.5 + ay * 1.1, z = (p[v + 2] - Z0) / CELL - 0.5 + az * 1.1;
      // Most faces look along one axis: the sides that hardly count are left out.
      let light = 0;
      if (ax * ax > 0.03) light += ax * ax * read(x, y, z, ax > 0 ? 0 : 1);
      if (ay * ay > 0.03) light += ay * ay * read(x, y, z, ay > 0 ? 2 : 3);
      if (az * az > 0.03) light += az * az * read(x, y, z, az > 0 ? 4 : 5);
      let glow = 0;
      for (const [lx, ly, lz, strength] of lamps) {
        const dx = lx - p[v], dy = ly - p[v + 1], dz = lz - p[v + 2], d2 = dx * dx + dy * dy + dz * dz + 1e-4, c = (dx * ax + dy * ay + dz * az) / Math.sqrt(d2);
        if (c > 0) glow += strength * c / (1 + d2 * 160);
      }
      out[o] = 255 * (1 - Math.min(1, Math.sqrt(light) * 1.15));
      out[o + 1] = 255 * Math.min(1, glow);
    }
    g.setAttribute('aCabin', new THREE.BufferAttribute(out, 4, true));
  }
}
