// DRIFTLINE: car footprint (oriented box, seen from above) against vertical wall segments.
// Walls count as endlessly high. The car never passes one, even at 300 km/h.

const RESTITUTION = 0.22;       // bounce for real hits
const REST_SPEED = 1.5;         // m/s, slower contacts do not bounce
const FRICTION = { rail: 0.14, concrete: 0.22, tires: 0.4 };
const YAW_SHARE = 0.7;          // how much of the lever arm turns the car, below 1 = less pinball
const PUSH_OUT = 0.5;           // share of the overlap removed per substep
const SLOP = 0.004;             // m of overlap that is left alone, keeps wedged cars quiet
const FACE_DEPTH = 0.2;         // m, shallower overlaps always push along the wall normal

/** Strongest wall contact of the running step. */
export const wallHit = { impact: 0, x: 0, y: 0, z: 0, nx: 0, nz: 0 };

/**
 * Resolve all walls for one substep. Changes pos, vel and angVel of the car, updates wallHit.
 * @param {object} car
 * @param {object[]} walls segments near the car
 * @param {number} px center of mass before this substep
 * @param {number} pz
 */
export function collideWalls(car, walls, px, pz) {
  for (let i = 0; i < walls.length; i++) collideWall(car, walls[i]);
  // Safety net: pushing out of one wall must never push the center through another.
  for (let i = 0; i < walls.length; i++) {
    const w = walls[i];
    if (!crosses(px, pz, car.pos.x, car.pos.z, w)) continue;
    car.pos.x = px; car.pos.z = pz;
    const l = Math.hypot(w.x2 - w.x1, w.z2 - w.z1) || 1;
    const nx = -(w.z2 - w.z1) / l, nz = (w.x2 - w.x1) / l;
    const vn = car.vel.x * nx + car.vel.z * nz;
    car.vel.x -= nx * vn; car.vel.z -= nz * vn;
    return; // back where it was, which is free of crossings
  }
}

function crosses(ax, az, bx, bz, w) {
  const dx = w.x2 - w.x1, dz = w.z2 - w.z1;
  const sa = dx * (az - w.z1) - dz * (ax - w.x1);
  const sb = dx * (bz - w.z1) - dz * (bx - w.x1);
  if (sa * sb >= 0) return false;
  const mx = bx - ax, mz = bz - az;
  const s1 = mx * (w.z1 - az) - mz * (w.x1 - ax);
  const s2 = mx * (w.z2 - az) - mz * (w.x2 - ax);
  return s1 * s2 <= 0;
}

function collideWall(car, w) {
  const { spec, pos, vel, angVel, internal: s } = car;
  const dx = w.x2 - w.x1, dz = w.z2 - w.z1;
  const len = Math.sqrt(dx * dx + dz * dz);
  if (len < 1e-6) return;
  const tx = dx / len, tz = dz / len;

  // Box axes on the ground plane, f = forward, l = left.
  const fl = Math.sqrt(car.forward.x * car.forward.x + car.forward.z * car.forward.z) || 1;
  const fx = car.forward.x / fl, fz = car.forward.z / fl;
  const lx = fz, lz = -fx;
  const hl = spec.length / 2, hw = spec.width / 2;

  // Overlap along the wall normal, pointing at the side the car is on.
  let nx = -tz, nz = tx;
  let dist = (pos.x - w.x1) * nx + (pos.z - w.z1) * nz;
  if (dist < 0) { nx = -nx; nz = -nz; dist = -dist; }
  const reach = hl * Math.abs(fx * nx + fz * nz) + hw * Math.abs(lx * nx + lz * nz);
  let depth = reach - dist;
  if (depth <= 0) return;

  // Overlap along the box axes: rules out segments beside the box and finds hits on a wall's end.
  const x1 = w.x1 - pos.x, z1 = w.z1 - pos.z, x2 = w.x2 - pos.x, z2 = w.z2 - pos.z;
  const f1 = x1 * fx + z1 * fz, f2 = x2 * fx + z2 * fz;
  const l1 = x1 * lx + z1 * lz, l2 = x2 * lx + z2 * lz;
  const overFront = hl - Math.min(f1, f2), overRear = hl + Math.max(f1, f2);
  const overLeft = hw - Math.min(l1, l2), overRight = hw + Math.max(l1, l2);
  if (overFront <= 0 || overRear <= 0 || overLeft <= 0 || overRight <= 0) return;
  let onEnd = false;
  if (depth > FACE_DEPTH) {
    if (overFront < depth) { depth = overFront; nx = -fx; nz = -fz; onEnd = true; }
    if (overRear < depth) { depth = overRear; nx = fx; nz = fz; onEnd = true; }
    if (overLeft < depth) { depth = overLeft; nx = -lx; nz = -lz; onEnd = true; }
    if (overRight < depth) { depth = overRight; nx = lx; nz = lz; onEnd = true; }
  }

  // Contact point: the overlapping corners weighted by depth, or the wall's end.
  let cx = 0, cz = 0;
  if (onEnd) {
    const first = Math.abs(f1) / hl + Math.abs(l1) / hw < Math.abs(f2) / hl + Math.abs(l2) / hw;
    cx = first ? x1 : x2; cz = first ? z1 : z2;
  } else {
    let sum = 0;
    for (let i = 0; i < 4; i++) {
      const a = i & 1 ? hl : -hl, b = i & 2 ? hw : -hw;
      const x = fx * a + lx * b, z = fz * a + lz * b;
      const d = -(dist + x * nx + z * nz);
      if (d > 0) { cx += x * d; cz += z * d; sum += d; }
    }
    if (sum > 0) { cx /= sum; cz /= sum; }
    // Keep it on the segment.
    const along = (cx - x1) * tx + (cz - z1) * tz;
    const fix = along < 0 ? -along : along > len ? len - along : 0;
    cx += tx * fix; cz += tz * fix;
  }

  // Impulse, flat: no roll or pitch from walls.
  const im = 1 / spec.mass, ii = YAW_SHARE / spec.inertia.y;
  const vx = vel.x + angVel.y * cz, vz = vel.z - angVel.y * cx;
  const vn = vx * nx + vz * nz;
  if (vn < 0) {
    const rn = cz * nx - cx * nz;
    const bounce = -vn > REST_SPEED ? RESTITUTION : 0;
    const jn = -(1 + bounce) * vn / (im + rn * rn * ii);
    const gx = -nz, gz = nx;
    const vt = vx * gx + vz * gz;
    const rt = cz * gx - cx * gz;
    const maxT = (FRICTION[w.kind] ?? FRICTION.concrete) * jn;
    let jt = -vt / (im + rt * rt * ii);
    jt = jt > maxT ? maxT : jt < -maxT ? -maxT : jt;
    const jx = nx * jn + gx * jt, jz = nz * jn + gz * jt;
    vel.x += jx * im; vel.z += jz * im;
    angVel.y += (cz * jx - cx * jz) * ii;
    if (-vn > wallHit.impact) {
      wallHit.impact = -vn;
      wallHit.x = pos.x + cx; wallHit.z = pos.z + cz;
      wallHit.y = pos.y;
      wallHit.nx = nx; wallHit.nz = nz;
    }
  }
  const push = Math.max(0, depth - SLOP) * (depth > 0.1 ? 1 : PUSH_OUT);
  pos.x += nx * push; pos.z += nz * push;
}
