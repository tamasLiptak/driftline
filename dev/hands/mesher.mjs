// Surface nets: turns a distance formula (metres, < 0 inside) into one closed mesh of evenly sized triangles.
// One vertex per grid cell the surface passes, pulled onto the surface along the gradient; normals come from the gradient.

/** Gradient of f at p, normalised, by central differences over `h`. */
export function gradient(f, x, y, z, h = 2e-4, out = [0, 0, 0]) {
  const gx = f(x + h, y, z) - f(x - h, y, z), gy = f(x, y + h, z) - f(x, y - h, z), gz = f(x, y, z + h) - f(x, y, z - h);
  const l = Math.hypot(gx, gy, gz) || 1;
  out[0] = gx / l; out[1] = gy / l; out[2] = gz / l;
  return out;
}

/** Smooth union, difference and intersection of two distances; k: width of the blend in metres. */
export const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
export const smax = (a, b, k) => -smin(-a, -b, k);

/**
 * @param {(x: number, y: number, z: number) => number} f distance formula, roughly true to scale near the surface
 * @param {{ min: number[], max: number[], cell: number }} box with room of two cells around the shape; cell: edge of a grid cell, m
 * @returns {{ position: Float32Array, normal: Float32Array, index: Uint32Array }} counter-clockwise seen from outside
 */
export function surfaceNets(f, { min, max, cell }) {
  const n = [0, 1, 2].map((a) => Math.ceil((max[a] - min[a]) / cell) + 1), row = n[0], slab = n[0] * n[1];
  const d = new Float32Array(slab * n[2]);
  for (let k = 0, i = 0; k < n[2]; k++) for (let j = 0; j < n[1]; j++) for (let x = 0; x < n[0]; x++, i++) d[i] = f(min[0] + x * cell, min[1] + j * cell, min[2] + k * cell);
  const at = new Int32Array(d.length).fill(-1), p = [], nr = [], index = [], g = [0, 0, 0];
  for (let k = 0; k < n[2] - 1; k++) for (let j = 0; j < n[1] - 1; j++) for (let i = 0; i < n[0] - 1; i++) {
    const o = i + j * row + k * slab;
    let sx = 0, sy = 0, sz = 0, count = 0;
    for (let axis = 0; axis < 3; axis++) for (let u = 0; u < 2; u++) for (let v = 0; v < 2; v++) { // the twelve edges of the cell
      const c = axis === 0 ? [0, u, v] : axis === 1 ? [u, 0, v] : [u, v, 0], a = o + c[0] + c[1] * row + c[2] * slab;
      const da = d[a], db = d[a + (axis === 0 ? 1 : axis === 1 ? row : slab)];
      if (da < 0 === db < 0) continue;
      c[axis] = da / (da - db);
      sx += c[0]; sy += c[1]; sz += c[2]; count++;
    }
    if (!count) continue;
    let x = min[0] + (i + sx / count) * cell, y = min[1] + (j + sy / count) * cell, z = min[2] + (k + sz / count) * cell;
    for (let s = 0; s < 3; s++) { // onto the surface; short steps, so a crease cannot throw the vertex out of its cell
      gradient(f, x, y, z, cell * 0.1, g);
      const t = Math.max(-cell / 3, Math.min(cell / 3, f(x, y, z)));
      x -= g[0] * t; y -= g[1] * t; z -= g[2] * t;
    }
    gradient(f, x, y, z, cell * 0.25, g);
    at[o] = p.length / 3;
    p.push(x, y, z); nr.push(g[0], g[1], g[2]);
  }
  const steps = [1, row, slab];
  for (let k = 1; k < n[2] - 1; k++) for (let j = 1; j < n[1] - 1; j++) for (let i = 1; i < n[0] - 1; i++) {
    const o = i + j * row + k * slab, inside = d[o] < 0;
    for (let axis = 0; axis < 3; axis++) {
      if (inside === d[o + steps[axis]] < 0) continue;
      const u = steps[(axis + 1) % 3], v = steps[(axis + 2) % 3], a = at[o - u - v], b = at[o - v], c = at[o], e = at[o - u];
      if (inside) index.push(a, b, c, a, c, e); else index.push(a, c, b, a, e, c);
    }
  }
  return { position: new Float32Array(p), normal: new Float32Array(nr), index: new Uint32Array(index) };
}
