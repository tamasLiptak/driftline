// DRIFTLINE: small allocation-free vector and quaternion helpers.
// Vectors are {x,y,z}, quaternions {x,y,z,w}. Functions write into `o`.

export const v3 = (x = 0, y = 0, z = 0) => ({ x, y, z });
export const q4 = (x = 0, y = 0, z = 0, w = 1) => ({ x, y, z, w });

export function vset(o, x, y, z) { o.x = x; o.y = y; o.z = z; return o; }
export const vdot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;

/** Unit quaternion for a rotation of `yaw` about +Y. */
export function qfromYaw(o, yaw) {
  o.x = 0; o.y = Math.sin(yaw / 2); o.z = 0; o.w = Math.cos(yaw / 2);
  return o;
}

export function qnorm(o) {
  const l = Math.sqrt(o.x * o.x + o.y * o.y + o.z * o.z + o.w * o.w) || 1;
  o.x /= l; o.y /= l; o.z /= l; o.w /= l;
  return o;
}

/** Turn q by the world angular velocity w over dt. */
export function qintegrate(q, w, dt) {
  const hx = w.x * dt * 0.5, hy = w.y * dt * 0.5, hz = w.z * dt * 0.5;
  const x = q.x + (hx * q.w + hy * q.z - hz * q.y);
  const y = q.y + (hy * q.w + hz * q.x - hx * q.z);
  const z = q.z + (hz * q.w + hx * q.y - hy * q.x);
  const ww = q.w - (hx * q.x + hy * q.y + hz * q.z);
  q.x = x; q.y = y; q.z = z; q.w = ww;
  return qnorm(q);
}

/** World axes of a car with orientation q: left = +X, up = +Y, forward = +Z of the local frame. */
export function qbasis(q, left, up, forward) {
  const { x, y, z, w } = q;
  vset(left, 1 - 2 * (y * y + z * z), 2 * (x * y + w * z), 2 * (x * z - w * y));
  vset(up, 2 * (x * y - w * z), 1 - 2 * (x * x + z * z), 2 * (y * z + w * x));
  vset(forward, 2 * (x * z + w * y), 2 * (y * z - w * x), 1 - 2 * (x * x + y * y));
}

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
/** Move v toward target by at most `step`. */
export const approach = (v, target, step) => (v < target ? Math.min(target, v + step) : Math.max(target, v - step));
/** 0 below a, 1 above b, smooth in between. */
export function smoothstep(a, b, v) {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}
