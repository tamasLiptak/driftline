// DRIFTLINE: compact view snapshots for ghosts and the network. Fixed length, plain numbers.
// Layout: 0-2 position, 3-6 quaternion, 7-9 velocity, 10 steerAngle, 11 rpm, 12 throttle, 13 brake,
// 14 handbrake, 15 boosting, then per wheel compression, spin (wrapped to 0..2PI) and slip,
// then not interpolated: gear, and per wheel flags (surface index + 8 grounded + 16 locked).
import { derive } from './state.js';

const TAU = Math.PI * 2;
const WHEELS = 16;
const DISCRETE = WHEELS + 12;
const SURFACE_IDS = ['asphalt', 'wet', 'curb', 'grass', 'gravel', 'damp', 'puddle']; // new names at the end: old ids keep their meaning

export const FRAME_SIZE = DISCRETE + 5;

const wrap = (a) => { a %= TAU; return a < 0 ? a + TAU : a; };

/** @returns {number[]} FRAME_SIZE numbers */
export function packFrame(car, out = new Array(FRAME_SIZE)) {
  const { pos: p, quat: q, vel: v } = car;
  out[0] = p.x; out[1] = p.y; out[2] = p.z;
  out[3] = q.x; out[4] = q.y; out[5] = q.z; out[6] = q.w;
  out[7] = v.x; out[8] = v.y; out[9] = v.z;
  out[10] = car.steerAngle; out[11] = car.rpm; out[12] = car.throttle; out[13] = car.brake;
  out[14] = car.handbrake; out[15] = car.boosting;
  out[DISCRETE] = car.gear;
  for (let i = 0; i < 4; i++) {
    const w = car.wheels[i];
    out[WHEELS + i * 3] = w.compression;
    out[WHEELS + i * 3 + 1] = wrap(w.spin);
    out[WHEELS + i * 3 + 2] = w.slip;
    out[DISCRETE + 1 + i] = Math.max(0, SURFACE_IDS.indexOf(w.surface)) + (w.grounded ? 8 : 0) + (w.locked ? 16 : 0);
  }
  return out;
}

/** Blend two frames, t = 0..1. Discrete values come from the nearer frame. `out` may be a or b. */
export function lerpFrame(a, b, t, out = new Array(FRAME_SIZE)) {
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const sign = a[3] * b[3] + a[4] * b[4] + a[5] * b[5] + a[6] * b[6] < 0 ? -1 : 1;
  for (let i = 0; i < DISCRETE; i++) {
    if (i >= 3 && i <= 6) out[i] = a[i] + (b[i] * sign - a[i]) * t;
    else if (i >= WHEELS && (i - WHEELS) % 3 === 1) {
      const d = wrap(b[i] - a[i] + Math.PI) - Math.PI; // shorter way around
      out[i] = wrap(a[i] + d * t);
    } else out[i] = a[i] + (b[i] - a[i]) * t;
  }
  const l = Math.sqrt(out[3] * out[3] + out[4] * out[4] + out[5] * out[5] + out[6] * out[6]) || 1;
  for (let i = 3; i <= 6; i++) out[i] /= l;
  for (let i = DISCRETE; i < FRAME_SIZE; i++) out[i] = t < 0.5 ? a[i] : b[i];
  return out;
}

/** Write a frame into a car object so that views can draw it like a real one. Not for simulating on. */
export function applyFrame(car, f) {
  const { pos: p, quat: q, vel: v } = car;
  p.x = f[0]; p.y = f[1]; p.z = f[2];
  q.x = f[3]; q.y = f[4]; q.z = f[5]; q.w = f[6];
  v.x = f[7]; v.y = f[8]; v.z = f[9];
  car.steerAngle = f[10]; car.rpm = f[11]; car.throttle = f[12]; car.brake = f[13];
  car.handbrake = f[14]; car.boosting = f[15];
  car.gear = f[DISCRETE];
  car.groundedCount = 0;
  for (let i = 0; i < 4; i++) {
    const w = car.wheels[i], flags = f[DISCRETE + 1 + i];
    w.compression = f[WHEELS + i * 3];
    w.spin = f[WHEELS + i * 3 + 1];
    w.slip = f[WHEELS + i * 3 + 2];
    w.surface = SURFACE_IDS[flags & 7];
    w.grounded = (flags & 8) !== 0;
    w.locked = (flags & 16) !== 0;
    w.steer = i < 2 ? car.steerAngle : 0;
    if (w.grounded) car.groundedCount++;
  }
  derive(car);
}
