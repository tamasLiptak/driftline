// DRIFTLINE: CarState creation, reset, derived values, snapshot and restore.
import { v3, q4, vset, qfromYaw, qbasis } from './vec.js';

const makeWheel = (r) => ({
  pos: v3(), r, spin: 0, steer: 0, grounded: true, compression: 0, load: 0,
  surface: 'asphalt', slip: 0, locked: false,
  omega: 0, ux: 0, uy: 0, slide: 0, // internal: spin speed, tire deflection, sliding speed
});

/**
 * Create a car standing at `spawn` (a point on the ground).
 * @param {object} spec entry of CAR_SPECS
 * @param {'arcade'|'sim'} mode
 * @param {{pos:{x:number,y:number,z:number}, yaw:number}} spawn
 */
export function createCar(spec, mode, spawn) {
  const r = spec.wheelRadius;
  const car = {
    spec, mode: 'arcade',
    pos: v3(), quat: q4(), vel: v3(), angVel: v3(),
    forward: v3(0, 0, 1), up: v3(0, 1, 0), left: v3(1, 0, 0),
    yaw: 0, speed: 0, forwardSpeed: 0, slipAngle: 0, steerAngle: 0,
    wheels: [makeWheel(r), makeWheel(r), makeWheel(r), makeWheel(r)],
    rpm: 0, gear: 1, throttle: 0, brake: 0, handbrake: 0, boosting: 0,
    groundedCount: 4, flippedTime: 0,
    driveForce: 0, // N, push of the engine at the rear wheels
    internal: {
      engine: 0, pedal: 0, shiftTimer: 0, shiftCooldown: 0,
      vLeft: 0, yawRate: 0, courseRate: 0, airTime: 0, fallSpeed: 0, fresh: 1,
    },
  };
  setMode(car, mode);
  resetCar(car, spawn);
  return car;
}

/** Switch the driving mode, also while driving. */
export function setMode(car, mode) {
  car.mode = mode === 'sim' ? 'sim' : 'arcade';
}

/** Stand the car still at `spawn`, with every internal state cleared. */
export function resetCar(car, spawn) {
  const { spec, internal: s } = car;
  vset(car.pos, spawn.pos.x, spawn.pos.y + spec.restHeight, spawn.pos.z);
  qfromYaw(car.quat, spawn.yaw);
  vset(car.vel, 0, 0, 0);
  vset(car.angVel, 0, 0, 0);
  for (const key of Object.keys(s)) s[key] = 0;
  s.fresh = 1;
  s.engine = spec.idle * spec.redlineRad;
  car.steerAngle = 0;
  car.rpm = spec.idle;
  car.gear = 1;
  car.throttle = car.brake = car.handbrake = car.boosting = car.driveForce = 0;
  car.groundedCount = 4;
  car.flippedTime = 0;
  for (let i = 0; i < 4; i++) {
    const w = car.wheels[i];
    w.spin = w.steer = w.slip = w.omega = w.ux = w.uy = w.slide = 0;
    w.grounded = true; w.locked = false; w.surface = 'asphalt';
    w.load = spec.staticLoad[i];
    w.compression = w.load / spec.springK[i] / spec.travel;
  }
  derive(car);
}

/** Recompute axes, speeds, slip angle and wheel centers from the rigid body state. */
export function derive(car) {
  const { pos, vel, forward: f, left: l, up: u, spec } = car;
  qbasis(car.quat, l, u, f);
  car.yaw = Math.atan2(f.x, f.z);
  car.speed = Math.sqrt(vel.x * vel.x + vel.y * vel.y + vel.z * vel.z);
  car.forwardSpeed = vel.x * f.x + vel.y * f.y + vel.z * f.z;
  car.internal.vLeft = vel.x * l.x + vel.y * l.y + vel.z * l.z;
  car.internal.yawRate = car.angVel.x * u.x + car.angVel.y * u.y + car.angVel.z * u.z;
  car.slipAngle = car.speed < 2 ? 0 : Math.atan2(car.internal.vLeft, car.forwardSpeed);
  placeWheels(car);
}

/** Wheel centers from body pose and suspension compression. */
export function placeWheels(car) {
  const { pos, forward: f, left: l, up: u, spec } = car;
  for (let i = 0; i < 4; i++) {
    const w = car.wheels[i];
    const x = i & 1 ? -spec.trackWidth / 2 : spec.trackWidth / 2;
    const y = spec.mountY[i] - spec.travel * (1 - w.compression);
    const z = i < 2 ? spec.axleFront : -spec.axleRear;
    w.pos.x = pos.x + l.x * x + u.x * y + f.x * z;
    w.pos.y = pos.y + l.y * x + u.y * y + f.y * z;
    w.pos.z = pos.z + l.z * x + u.z * y + f.z * z;
  }
}

/** -0 does not survive JSON, so it must not exist in the state. */
export function cleanZeros(o) {
  for (const key in o) {
    const v = o[key];
    // v + 0 only changes -0 (to 0); writing every other number back would only put garbage on the heap.
    if (typeof v === 'number') { if (v === 0) o[key] = 0; }
    else if (key !== 'spec' && v !== null && typeof v === 'object') cleanZeros(v);
  }
}

const clone = (v) => {
  if (v === null || typeof v !== 'object') return v;
  if (Array.isArray(v)) return v.map(clone);
  const o = {};
  for (const key of Object.keys(v)) o[key] = clone(v[key]);
  return o;
};

const assign = (target, source) => {
  for (const key of Object.keys(source)) {
    if (source[key] !== null && typeof source[key] === 'object') assign(target[key], source[key]);
    else target[key] = source[key];
  }
};

/** Complete state as plain JSON data. The spec is stored by id only. */
export function snapshotCar(car) {
  const snap = { specId: car.spec.id };
  for (const key of Object.keys(car)) if (key !== 'spec') snap[key] = clone(car[key]);
  return snap;
}

/** Put a snapshot back into a car with the same spec. Continuing afterwards is bit-identical. */
export function restoreCar(car, snap) {
  const { specId, ...state } = snap;
  if (specId !== car.spec.id) throw new Error(`Snapshot of ${specId} cannot be restored into ${car.spec.id}`);
  assign(car, state);
}
