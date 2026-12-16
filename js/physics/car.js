// DRIFTLINE: car simulation step and public API of the physics.
// Rigid body, four ray-cast wheels, tires, drivetrain, aids and walls, all in plain numbers.
import { v3, vset, vdot, clamp, qintegrate, qbasis } from './vec.js';
import { GRAVITY, MODES, SURFACES } from './specs.js';
import { derive, cleanZeros } from './state.js';
import { tireForce, tireOut } from './tire.js';
import { updateGearbox, spinFreeWheel, driveRearAxle, boostThrust } from './drivetrain.js';
import { updateSteering, antiSpin, catchReturn, driftCarry, tractionCut } from './assists.js';
import { collideWalls, wallHit } from './walls.js';

export { CAR_SPECS, MODES, SURFACES } from './specs.js';
export { createCar, resetCar, setMode, snapshotCar, restoreCar } from './state.js';
export { FRAME_SIZE, packFrame, lerpFrame, applyFrame } from './frame.js';

export const DT = 1 / 120;
const SUBSTEPS = 4;
const MAX_SPEED = 115;          // m/s, safety limits
const MAX_SPIN = 14;            // rad/s
const HANDBRAKE_TORQUE = 2.2;   // times the torque that just locks a parked rear wheel
const HOLD_SPEED = 0.5;         // m/s, below this a car without input holds itself
const WALL_EVENT = 0.4;         // m/s, softer contacts are silent
const LAND_AIRTIME = 0.12;      // s

const NO_INPUT = { throttle: 0, brake: 0, steer: 0, handbrake: 0, boost: 0, shift: 0, manual: false };

// Scratch, valid inside one car step only.
const inp = { ...NO_INPUT };
const events = [];
const nearWalls = [];
const force = v3(), torque = v3(), point = v3(), normal = v3(), tl = v3(), ts = v3();
const ground = [0, 1, 2, 3].map(() => ({ x: 0, y: 0, z: 0, n: v3(0, 1, 0), grip: 1, drag: 0, dragPerSpeed: 0 }));
const susp = [0, 1, 2, 3].map(() => ({ comp: 0, load: 0, x: 0, y: 0, z: 0 }));
const longForce = [0, 0, 0, 0];
const excess = [0, 0, 0, 0];

const num = (v, a, b) => (Number.isFinite(v) ? clamp(v, a, b) : 0);

/**
 * Advance all cars by one fixed step. inputs[i] belongs to cars[i].
 * @returns {object[]} events of this step, the array is reused
 */
export function stepCars(cars, inputs, track, dt = DT) {
  events.length = 0;
  for (let i = 0; i < cars.length; i++) stepCar(cars[i], inputs[i] || NO_INPUT, track, dt);
  return events;
}

function stepCar(car, raw, track, dt) {
  const { spec, internal: s, vel } = car;
  const mode = MODES[car.mode];

  inp.throttle = num(raw.throttle, 0, 1);
  inp.brake = num(raw.brake, 0, 1);
  inp.steer = num(raw.steer, -1, 1);
  inp.handbrake = num(raw.handbrake, 0, 1);
  inp.shift = Math.sign(num(raw.shift, -1, 1));
  inp.manual = !!raw.manual;
  car.handbrake = inp.handbrake;
  car.boosting = num(raw.boost, 0, 1);
  updateGearbox(car, inp, dt, events);
  updateSteering(car, inp.steer, mode, dt);

  if (s.fresh) settle(car, track);
  probeGround(car, track, mode);
  const reach = Math.hypot(spec.length, spec.width) / 2 + car.speed * dt + 0.5;
  const walls = track.wallsNear(car.pos.x, car.pos.z, reach, nearWalls) || nearWalls;
  wallHit.impact = 0;

  const hold = inp.throttle < 0.02 && inp.brake < 0.02 && car.speed < HOLD_SPEED;
  const tcCut = tractionCut(car, inp.steer, Math.max(wheelspin(car, 2), wheelspin(car, 3)), mode);
  const yawAid = car.groundedCount >= 2 ? antiSpin(car, inp.steer, mode) + catchReturn(car, inp.steer, mode) : 0;
  if (car.groundedCount >= 3) {
    const carry = (driftCarry(car, mode) + boostThrust(car)) * dt / Math.max(car.speed, 1);
    vel.x += vel.x * carry; vel.z += vel.z * carry;
  }
  const course = Math.atan2(vel.x, vel.z);
  const fallBefore = vel.y;
  let drive = 0;
  const h = dt / SUBSTEPS;
  for (let i = 0; i < SUBSTEPS; i++) drive += substep(car, track, walls, mode, hold, tcCut, yawAid, h);
  car.driveForce = drive / SUBSTEPS / spec.wheelRadius;

  finish(car, dt, course, fallBefore);
}

/** First step after a reset: lean a car that stands on a slope the way the slope does, so it does not rock. */
function settle(car, track) {
  const { pos, spec } = car;
  car.internal.fresh = 0;
  const gap = pos.y - spec.restHeight - track.heightAt(pos.x, pos.z);
  if (Math.abs(gap) > 0.3 || car.up.y < 0.999 || car.speed > 0.1) return;
  const n = track.normalAt(pos.x, pos.z, normal);
  // Shortest rotation from straight up to the ground normal, on top of the spawn yaw.
  const { y, w } = car.quat;
  const k = Math.sqrt((1 + n.y) * 2);
  const ax = n.z / k, az = -n.x / k, aw = k / 2;
  car.quat.x = ax * w - az * y;
  car.quat.y = aw * y;
  car.quat.z = az * w + ax * y;
  car.quat.w = aw * w;
  pos.y += spec.restHeight * (1 / n.y - 1) - gap;
  derive(car);
}

/** Wheelspin of a driven wheel in peak slips beyond the peak, from the last step. */
const wheelspin = (car, i) => {
  const w = car.wheels[i];
  const roll = w.omega * w.r;
  return w.grounded ? Math.max(0, (roll - car.forwardSpeed) / ((Math.abs(roll) + 1) * car.spec.peakSlip[1]) - 0.8) : 0;
};

/** Local ground plane, grip and drag under each wheel. Once per step, the substeps reuse it. */
function probeGround(car, track, mode) {
  const { pos, left: l, up: u, forward: f, spec } = car;
  for (let i = 0; i < 4; i++) {
    const g = ground[i], w = car.wheels[i];
    const x = i & 1 ? -spec.trackWidth / 2 : spec.trackWidth / 2;
    const y = spec.mountY[i] - spec.travel;
    const z = i < 2 ? spec.axleFront : -spec.axleRear;
    g.x = pos.x + l.x * x + u.x * y + f.x * z;
    g.z = pos.z + l.z * x + u.z * y + f.z * z;
    g.y = track.heightAt(g.x, g.z);
    track.normalAt(g.x, g.z, g.n);
    const surface = track.surfaceAt(g.x, g.z);
    const data = SURFACES[surface] || SURFACES.asphalt;
    w.surface = surface;
    g.grip = data[mode.surface] * mode.grip;
    g.drag = data.drag;
    g.dragPerSpeed = data.dragPerSpeed;
  }
}

/** Add a world force at point p. */
function push(car, p, x, y, z) {
  const rx = p.x - car.pos.x, ry = p.y - car.pos.y, rz = p.z - car.pos.z;
  force.x += x; force.y += y; force.z += z;
  torque.x += ry * z - rz * y;
  torque.y += rz * x - rx * z;
  torque.z += rx * y - ry * x;
}

/** Velocity of the body at point p, into `point`. */
function velocityAt(car, p) {
  const { vel: v, angVel: a, pos } = car;
  const rx = p.x - pos.x, ry = p.y - pos.y, rz = p.z - pos.z;
  return vset(point, v.x + a.y * rz - a.z * ry, v.y + a.z * rx - a.x * rz, v.z + a.x * ry - a.y * rx);
}

function substep(car, track, walls, mode, hold, tcCut, yawAid, h) {
  const { spec, pos, vel, angVel, forward: f, left: l, up: u, wheels } = car;
  const mass = spec.mass;
  vset(force, 0, -mass * GRAVITY, 0);
  vset(torque, 0, 0, 0);

  // --- suspension ---
  for (let i = 0; i < 4; i++) {
    const g = ground[i], c = susp[i], n = g.n;
    const x = i & 1 ? -spec.trackWidth / 2 : spec.trackWidth / 2;
    const y = spec.mountY[i], z = i < 2 ? spec.axleFront : -spec.axleRear;
    const mx = pos.x + l.x * x + u.x * y + f.x * z;
    const my = pos.y + l.y * x + u.y * y + f.y * z;
    const mz = pos.z + l.z * x + u.z * y + f.z * z;
    const facing = vdot(u, n);
    c.comp = 0; c.load = 0;
    if (facing < 0.3) continue;
    const above = (mx - g.x) * n.x + (my - g.y) * n.y + (mz - g.z) * n.z; // mount over the ground plane
    const reach = (above - spec.wheelRadius) / facing;                     // spring length
    const comp = spec.travel - reach;
    if (comp <= 0) continue;
    // Contact point, on the ground under the wheel center.
    c.x = mx - u.x * reach - n.x * spec.wheelRadius;
    c.y = my - u.y * reach - n.y * spec.wheelRadius;
    c.z = mz - u.z * reach - n.z * spec.wheelRadius;
    c.comp = comp;
    const closing = -vdot(velocityAt(car, c), n);
    let load = spec.springK[i] * comp + spec.damper[i] * closing;
    const stop = comp - spec.travel * 0.85;
    if (stop > 0) load += spec.springK[i] * 8 * stop + spec.damper[i] * 1.5 * Math.max(0, closing);
    c.load = Math.max(0, load);
  }
  for (let a = 0; a < 4; a += 2) { // anti-roll bars
    if (!susp[a].comp || !susp[a + 1].comp) continue;
    const t = spec.antiRoll[a / 2] * (susp[a].comp - susp[a + 1].comp);
    susp[a].load = Math.max(0, susp[a].load + t);
    susp[a + 1].load = Math.max(0, susp[a + 1].load - t);
  }

  // --- tires ---
  let grounded = 0;
  for (let i = 0; i < 4; i++) {
    const c = susp[i], g = ground[i], w = wheels[i], n = g.n;
    w.compression = clamp(c.comp / spec.travel, 0, 1);
    w.load = c.load;
    w.grounded = c.comp > 0;
    longForce[i] = 0; excess[i] = 0;
    w.slide = 0;
    if (!w.grounded) { w.ux = 0; w.uy = 0; continue; }
    grounded++;

    // Wheel heading on the ground plane (tl) and left of it (ts).
    const steer = i < 2 ? car.steerAngle : 0;
    const cs = Math.cos(steer), sn = Math.sin(steer);
    vset(tl, f.x * cs - l.x * sn, f.y * cs - l.y * sn, f.z * cs - l.z * sn);
    const d = vdot(tl, n);
    tl.x -= n.x * d; tl.y -= n.y * d; tl.z -= n.z * d;
    const len = Math.sqrt(vdot(tl, tl)) || 1;
    tl.x /= len; tl.y /= len; tl.z /= len;
    vset(ts, n.y * tl.z - n.z * tl.y, n.z * tl.x - n.x * tl.z, n.x * tl.y - n.y * tl.x);

    const v = velocityAt(car, c);
    const vx = vdot(v, tl), vy = vdot(v, ts);
    tireForce(w, vx, vy, w.omega * w.r, c.load, spec.staticLoad[i],
      g.grip * spec.grip[i >> 1], spec.peakSlip[i >> 1], mode.slideGrip, mode.slideSoftness, h);
    longForce[i] = tireOut.fx;
    excess[i] = tireOut.excess;
    w.slide = tireOut.slideSpeed;

    // Rolling drag works against the movement over the ground.
    const speed = Math.sqrt(vx * vx + vy * vy);
    const drag = -c.load * (g.drag + g.dragPerSpeed * speed) / (speed + 0.5);
    const fx = tireOut.fx + drag * vx, fy = tireOut.fy + drag * vy;
    // Suspension geometry carries part of the side load directly: apply it a bit above the ground.
    c.x += u.x * spec.rollCenter; c.y += u.y * spec.rollCenter; c.z += u.z * spec.rollCenter;
    push(car, c, tl.x * fx + ts.x * fy + n.x * c.load, tl.y * fx + ts.y * fy + n.y * c.load, tl.z * fx + ts.z * fy + n.z * c.load);
  }
  car.groundedCount = grounded;

  // --- wheels, brakes, engine ---
  const brakeForce = car.brake * spec.brakeG * mass * GRAVITY * spec.wheelRadius / 2;
  const holdTorque = hold ? mass * GRAVITY * 0.15 * spec.wheelRadius : 0;
  for (let i = 0; i < 2; i++) {
    const ease = mode.abs && brakeSlip(car, i) ? 0.2 : 1;
    spinFreeWheel(wheels[i], longForce[i], brakeForce * spec.brakeBias * ease + holdTorque, spec, h);
  }
  const rearEase = mode.abs && (brakeSlip(car, 2) || brakeSlip(car, 3)) ? 0.2 : 1;
  const rearBrake = brakeForce * (1 - spec.brakeBias) * rearEase + holdTorque
    + car.handbrake * HANDBRAKE_TORQUE * spec.staticLoad[2] * spec.wheelRadius;
  const drive = driveRearAxle(car, wheels[2], wheels[3], longForce[2], longForce[3], rearBrake, tcCut, h);
  for (let i = 0; i < 4; i++) wheels[i].spin += wheels[i].omega * h;

  // --- air ---
  const drag = -spec.dragCoef * Math.sqrt(vdot(vel, vel));
  force.x += drag * vel.x; force.y += drag * vel.y; force.z += drag * vel.z;

  if (grounded < 3 || u.y < 0.8) hullContact(car, track, h);

  // --- integrate ---
  const px = pos.x, pz = pos.z;
  vel.x += force.x / mass * h; vel.y += force.y / mass * h; vel.z += force.z / mass * h;
  const ax = vdot(torque, l) / spec.inertia.x;
  const ay = vdot(torque, u) / spec.inertia.y + yawAid;
  const az = vdot(torque, f) / spec.inertia.z;
  angVel.x += (l.x * ax + u.x * ay + f.x * az) * h;
  angVel.y += (l.y * ax + u.y * ay + f.y * az) * h;
  angVel.z += (l.z * ax + u.z * ay + f.z * az) * h;
  limit(vel, MAX_SPEED);
  limit(angVel, MAX_SPIN);
  pos.x += vel.x * h; pos.y += vel.y * h; pos.z += vel.z * h;
  qintegrate(car.quat, angVel, h);
  qbasis(car.quat, l, u, f);
  if (walls.length) collideWalls(car, walls, px, pz);
  return drive;
}

/** True while a braked wheel turns clearly slower than the car moves. */
function brakeSlip(car, i) {
  const v = Math.abs(car.forwardSpeed);
  return v > 2 && Math.abs(car.wheels[i].omega) * car.wheels[i].r < v * (1 - car.spec.peakSlip[i >> 1] * 1.1);
}

function limit(v, max) {
  const l = Math.sqrt(vdot(v, v));
  if (l > max) { const k = max / l; v.x *= k; v.y *= k; v.z *= k; }
}

/** Body corners against the ground, for cars on their side, roof or nose. */
function hullContact(car, track, h) {
  const { spec, pos, left: l, up: u, forward: f } = car;
  const bottom = spec.clearance - spec.cgHeight, top = spec.height - spec.cgHeight;
  for (let i = 0; i < 8; i++) {
    const roof = i >= 4;
    const x = (i & 1 ? 0.5 : -0.5) * spec.width * (roof ? 0.7 : 1);
    const z = (i & 2 ? 0.5 : -0.5) * spec.length * (roof ? 0.45 : 1);
    const y = roof ? top : bottom;
    normal.x = pos.x + l.x * x + u.x * y + f.x * z;
    normal.y = pos.y + l.y * x + u.y * y + f.y * z;
    normal.z = pos.z + l.z * x + u.z * y + f.z * z;
    const depth = track.heightAt(normal.x, normal.z) - normal.y;
    if (depth <= 0) continue;
    const v = velocityAt(car, normal);
    const fy = clamp(spec.mass * (700 * depth - 14 * v.y), 0, spec.mass * 150);
    const speed = Math.sqrt(v.x * v.x + v.z * v.z);
    const k = -Math.min(0.5 * fy, spec.mass * 6 * speed) / (speed + 1e-3);
    push(car, normal, v.x * k, fy, v.z * k);
  }
}

/** Derived values, flags and events at the end of a step. */
function finish(car, dt, course, fallBefore) {
  const { internal: s, vel, wheels, spec } = car;
  derive(car);

  let turn = Math.atan2(vel.x, vel.z) - course;
  if (turn > Math.PI) turn -= 2 * Math.PI; else if (turn < -Math.PI) turn += 2 * Math.PI;
  s.courseRate = car.speed > 2 ? turn / dt : 0;

  for (let i = 0; i < 4; i++) {
    const w = wheels[i];
    w.steer = i < 2 ? car.steerAngle : 0;
    w.slip = w.grounded ? clamp(excess[i] / 2.5, 0, 1) * clamp(w.slide / 6, 0, 1) : 0;
    w.locked = Math.abs(w.omega) * w.r < 0.3 && w.grounded && car.speed > 1;
  }
  car.rpm = clamp(s.engine / spec.redlineRad, 0, 1);

  if (wallHit.impact > WALL_EVENT) {
    events.push({ type: 'wall', car, impact: wallHit.impact, pos: v3(wallHit.x, wallHit.y, wallHit.z), nx: wallHit.nx, nz: wallHit.nz });
  }
  if (car.groundedCount === 0) {
    s.airTime += dt;
    s.fallSpeed = Math.max(0, -fallBefore);
  } else {
    if (s.airTime > LAND_AIRTIME) events.push({ type: 'land', car, impact: s.fallSpeed });
    s.airTime = 0;
  }
  car.flippedTime = car.up.y < 0.35 ? car.flippedTime + dt : 0;
  cleanZeros(car);
}
