// Minimal Track for physics tests: one infinite plane with a single surface and optional walls.

/**
 * @param {{ surface?: string | ((x: number, z: number) => string), slope?: number, walls?: object[] }} [opts]
 *   slope is the grade dy/dz (0.08 = 8 % uphill towards +Z)
 */
export function createFlatTrack({ surface = 'asphalt', slope = 0, walls = [] } = {}) {
  const len = Math.hypot(1, slope);
  const ny = 1 / len;
  const nz = -slope / len;
  return {
    walls,
    heightAt: (x, z) => slope * z,
    normalAt(x, z, out = { x: 0, y: 0, z: 0 }) {
      out.x = 0; out.y = ny; out.z = nz;
      return out;
    },
    surfaceAt: typeof surface === 'function' ? surface : () => surface,
    wallsNear(x, z, radius, out = []) {
      out.length = 0;
      for (const w of walls) {
        const dx = w.x2 - w.x1, dz = w.z2 - w.z1;
        let t = ((x - w.x1) * dx + (z - w.z1) * dz) / (dx * dx + dz * dz || 1);
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        if (Math.hypot(x - w.x1 - dx * t, z - w.z1 - dz * t) <= radius) out.push(w);
      }
      return out;
    },
  };
}

/** Wall segment shorthand. */
export const wall = (x1, z1, x2, z2, kind = 'concrete', h = 1) => ({ x1, z1, x2, z2, h, kind });
