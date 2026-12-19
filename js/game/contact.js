// Contact between the own car and the other cars of an online room: two flat boxes and one impulse per fixed step.
// Each client moves only its own car. The other car's share goes into a short predicted push (js/net/bodies.js), until its
// own client answers. Same model as the walls (js/physics/walls.js): flat, no roll or pitch.
// Spec: docs/superpowers/specs/2026-12-19-online-contact-design.md. Pure JS, no allocation per step.
import { derive } from '../physics/state.js';

export const RESTITUTION = 0.15;
export const FRICTION = 0.12;
/** Share of the lever arm that turns a car: below 1 a touch moves more than it spins. */
export const YAW_SHARE = 0.5;
/** rad/s: a hit never spins the own car faster than this (a faster car keeps its spin). */
export const MAX_YAW = 2.5;
/** m of overlap removed per step and car at most, so nobody is thrown out of a deep overlap. */
export const PUSH_OUT = 0.03;
const SLOP = 0.01, REST_SPEED = 1, MAX_HEIGHT = 1.1;

const boxA = { x: 0, z: 0, fx: 0, fz: 1, hl: 0, hw: 0 }, boxB = { ...boxA };

function setBox(o, x, z, fx, fz, spec) {
  const l = Math.hypot(fx, fz) || 1;
  o.x = x; o.z = z; o.fx = fx / l; o.fz = fz / l; o.hl = spec.length / 2; o.hw = spec.width / 2;
}

const result = { depth: 0, nx: 0, nz: 0, x: 0, z: 0 };
const sum = { x: 0, z: 0, n: 0 };

/** Corners of box a that lie inside box b, added to `sum`. */
function corners(a, b) {
  for (let i = 0; i < 4; i++) {
    const u = i & 1 ? a.hl : -a.hl, v = i & 2 ? a.hw : -a.hw;
    const x = a.x + a.fx * u + a.fz * v, z = a.z + a.fz * u - a.fx * v;
    const dx = x - b.x, dz = z - b.z;
    if (Math.abs(dx * b.fx + dz * b.fz) > b.hl + 1e-6 || Math.abs(dx * b.fz - dz * b.fx) > b.hw + 1e-6) continue;
    sum.x += x; sum.z += z; sum.n++;
  }
}

/** Overlap of two boxes by separating axes: least depth, its normal from b to a, and the contact point. @returns {object|null} reused */
export function overlap(a, b) {
  const dx = a.x - b.x, dz = a.z - b.z;
  let depth = Infinity;
  for (let i = 0; i < 4; i++) {
    const o = i < 2 ? a : b;
    const ax = i & 1 ? o.fz : o.fx, az = i & 1 ? -o.fx : o.fz;
    const d = dx * ax + dz * az;
    const reach = a.hl * Math.abs(a.fx * ax + a.fz * az) + a.hw * Math.abs(a.fz * ax - a.fx * az)
      + b.hl * Math.abs(b.fx * ax + b.fz * az) + b.hw * Math.abs(b.fz * ax - b.fx * az);
    const over = reach - Math.abs(d);
    if (over <= 0) return null;
    if (over < depth - 1e-9) { depth = over; const s = d < 0 ? -1 : 1; result.nx = ax * s; result.nz = az * s; }
  }
  sum.x = sum.z = sum.n = 0;
  corners(a, b); corners(b, a);
  result.depth = depth;
  result.x = sum.n ? sum.x / sum.n : (a.x + b.x) / 2;
  result.z = sum.n ? sum.z / sum.n : (a.z + b.z) / 2;
  return result;
}

export function createContact() {
  const hit = { id: null, impact: 0, pos: { x: 0, y: 0, z: 0 }, nx: 0, nz: 0 };

  function collide(car, b, back) {
    const o = b.car;
    if (b.ghost) { b.clear = false; return; } // a racer and a free driver pass through each other
    // Where the other car is at the moment of this step: its pose is the one of the frame, `back` s later.
    const ox = b.frame[0] - (b.vel.x + b.push.x) * back, oz = b.frame[2] - (b.vel.z + b.push.z) * back;
    const reach = (car.spec.length + o.spec.length) / 2 + 1;
    if (Math.abs(car.pos.x - ox) > reach || Math.abs(car.pos.z - oz) > reach || Math.abs(car.pos.y - o.pos.y) > MAX_HEIGHT) { b.clear = true; return; }
    setBox(boxA, car.pos.x, car.pos.z, car.forward.x, car.forward.z, car.spec);
    setBox(boxB, ox, oz, o.forward.x, o.forward.z, o.spec);
    const c = overlap(boxA, boxB);
    if (!c) { b.clear = true; return; }
    if (!b.clear) return;

    const { nx, nz } = c, { vel, angVel } = car;
    const ax = c.x - car.pos.x, az = c.z - car.pos.z, bx = c.x - ox, bz = c.z - oz;
    const ma = 1 / car.spec.mass, mb = 1 / o.spec.mass;
    const ia = YAW_SHARE / car.spec.inertia.y, ib = YAW_SHARE / o.spec.inertia.y;
    const vx = vel.x + angVel.y * az - (b.vel.x + b.push.x + b.yawRate * bz);
    const vz = vel.z - angVel.y * ax - (b.vel.z + b.push.z - b.yawRate * bx);
    const vn = vx * nx + vz * nz;
    if (vn < 0) {
      const ra = az * nx - ax * nz, rb = bz * nx - bx * nz;
      const jn = -(1 + (-vn > REST_SPEED ? RESTITUTION : 0)) * vn / (ma + mb + ra * ra * ia + rb * rb * ib);
      const gx = -nz, gz = nx, vt = vx * gx + vz * gz;
      const ta = az * gx - ax * gz, tb = bz * gx - bx * gz;
      const jt = Math.max(-FRICTION * jn, Math.min(FRICTION * jn, -vt / (ma + mb + ta * ta * ia + tb * tb * ib)));
      const jx = nx * jn + gx * jt, jz = nz * jn + gz * jt;
      vel.x += jx * ma; vel.z += jz * ma;
      const most = Math.max(MAX_YAW, Math.abs(angVel.y));
      angVel.y = Math.max(-most, Math.min(most, angVel.y + (az * jx - ax * jz) * ia));
      b.push.x -= jx * mb; b.push.z -= jz * mb;
      if (-vn > hit.impact) {
        hit.id = b.id; hit.impact = -vn; hit.nx = nx; hit.nz = nz;
        hit.pos.x = c.x; hit.pos.y = car.pos.y; hit.pos.z = c.z;
      }
    }
    const push = Math.min(PUSH_OUT, Math.max(0, c.depth - SLOP) / 2);
    car.pos.x += nx * push; car.pos.z += nz * push;
    b.frame[0] -= nx * push; b.frame[2] -= nz * push;
    derive(car);
  }

  return {
    /**
     * After stepCars: the own car against every solid car.
     * @param {object} car own CarState, changed
     * @param {object[]} bodies createBodies().list
     * @param {number} back s between the moment of this step and the frame the bodies belong to
     * @returns {{ id, impact, pos, nx, nz }|null} the strongest hit of this step (reused); the normal points at the own car
     */
    step(car, bodies, back = 0) {
      hit.impact = 0;
      for (let i = 0; i < bodies.length; i++) if (bodies[i].solid) collide(car, bodies[i], back);
      return hit.impact > 0 ? hit : null;
    },
  };
}
