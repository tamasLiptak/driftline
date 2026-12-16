// DRIFTLINE: engine, clutch, gearbox and limited-slip differential driving the rear wheels.
// Engine and wheels have their own spin. Clutch and differential are friction couplings solved as
// clamped impulses, which is stable for any ratio and gives launches, shift gaps and clutch kicks for free.
import { approach, clamp, smoothstep } from './vec.js';
import { sampleCurve } from './specs.js';

const SHIFT_TIME = 0.16;        // s without drive
const EFFICIENCY = 0.88;        // engine power that reaches the wheels
const AUTO_COOLDOWN = 0.45;     // s between automatic shifts
const CLUTCH_GRIP = 2.2;        // clutch capacity relative to the peak engine torque
const LSD_PRELOAD = 160;        // Nm
const LSD_LOCK = 0.7;           // Nm of locking per Nm of drive torque
const BOOST_TORQUE = 0.4;
const BOOST_THRUST = 2.5;  // m/s^2, see boostThrust()
const THROTTLE_RATE = 9;        // 1/s, how fast the engine follows the pedal

/** Total ratio engine to wheel for a gear, negative in reverse. */
export const ratioOf = (spec, gear) => (gear < 0 ? -spec.reverseRatio : spec.gears[gear - 1]) * spec.finalDrive;

/** Engine speed as a share of redline if the rear wheels rolled at ground speed v in this gear. */
export const groundRpm = (spec, gear, v) => Math.abs(v / spec.wheelRadius * ratioOf(spec, gear)) / spec.redlineRad;

function shiftTo(car, gear, events) {
  car.gear = gear;
  car.internal.shiftTimer = SHIFT_TIME;
  car.internal.shiftCooldown = AUTO_COOLDOWN;
  events.push({ type: 'shift', car, gear });
}

/**
 * Turn the pedals into drive, brake and gear. Once per step.
 * Sets car.throttle, car.brake and car.gear. The brake pedal doubles as reverse.
 */
export function updateGearbox(car, input, dt, events) {
  const { spec, internal: s } = car;
  s.shiftTimer = Math.max(0, s.shiftTimer - dt);
  s.shiftCooldown = Math.max(0, s.shiftCooldown - dt);
  const v = car.forwardSpeed;

  if (car.gear > 0 && input.brake > 0.1 && input.throttle < 0.05 && input.handbrake < 0.5 && Math.abs(v) < 0.6 && car.speed < 1.5) {
    shiftTo(car, -1, events);
  } else if (car.gear < 0 && v > -1 && (input.throttle > 0.05 || v > 1.5)) {
    shiftTo(car, 1, events);
  }
  if (car.gear < 0) { // pedals swap roles
    car.throttle = input.throttle > 0.05 ? 0 : input.brake;
    car.brake = input.throttle;
    return;
  }
  car.throttle = input.throttle;
  car.brake = input.brake;

  // Automatic: at a crawl go straight to first, also when the handbrake stopped the car in a high gear.
  if (!input.manual && car.gear > 1 && Math.hypot(car.vel.x, car.vel.y, car.vel.z) < 3) {
    shiftTo(car, 1, events);
    return;
  }
  if (input.manual) {
    const next = clamp(car.gear + input.shift, 1, spec.gears.length);
    if (next !== car.gear && groundRpm(spec, next, v) < 1.08) shiftTo(car, next, events);
    return;
  }
  if (s.shiftCooldown > 0 || car.handbrake > 0.3) return;
  // Turning fast counts too, so there is no shift in the middle of a transition.
  const drifting = Math.abs(car.slipAngle) > 0.2 || Math.abs(s.yawRate) > 1.2;
  if (car.gear < spec.gears.length && s.engine > 0.97 * spec.redlineRad
    // Wheelspin alone must not shift up: sit on the limiter instead and keep the drift in its gear.
    && groundRpm(spec, car.gear + 1, v) > (drifting ? 0.62 : 0.5)) {
    shiftTo(car, car.gear + 1, events);
  } else if (car.gear > 1 && groundRpm(spec, car.gear - 1, car.speed) < (drifting ? 0.5 : car.throttle > 0.5 ? 0.78 : 0.6)) {
    shiftTo(car, car.gear - 1, events);
  }
}

/** One wheel on its own (front axle). */
export function spinFreeWheel(w, groundForce, brakeTorque, spec, h) {
  w.omega -= groundForce * spec.wheelRadius / spec.wheelInertia * h;
  w.omega = approach(w.omega, 0, brakeTorque / spec.wheelInertia * h);
}

/**
 * Engine, clutch, differential and rear brakes for one substep.
 * @param {object} car
 * @param {object} rl rear left wheel state, `rr` rear right
 * @param {number} fl ground force along the left wheel, `fr` right
 * @param {number} brakeTorque per wheel
 * @param {number} tcCut 0..1, torque removed by traction control
 * @returns {number} torque at both wheels together, Nm
 */
export function driveRearAxle(car, rl, rr, fl, fr, brakeTorque, tcCut, h) {
  const { spec, internal: s } = car;
  const iw = spec.wheelInertia, red = spec.redlineRad;
  rl.omega -= fl * spec.wheelRadius / iw * h;
  rr.omega -= fr * spec.wheelRadius / iw * h;

  // Engine
  const ratio = ratioOf(spec, car.gear);
  const x = s.engine / red;
  s.pedal = approach(s.pedal, car.throttle, THROTTLE_RATE * h);
  const open = s.pedal * (1 - smoothstep(0.985, 1.02, x)) * (1 - tcCut);
  let torque = EFFICIENCY * spec.peakTorque * (open * sampleCurve(spec.torqueCurve, x) * (1 + BOOST_TORQUE * car.boosting)
    - (1 - open) * spec.engineFriction * x);
  if (x < spec.idle) torque += spec.peakTorque * (spec.idle - x) * 6;
  s.engine = Math.max(0, s.engine + torque / spec.engineInertia * h);

  // Clutch: open for the handbrake and while shifting, slips at low revs so the engine never stalls.
  const gearSpeed = (rl.omega + rr.omega) / 2 * ratio;
  let drive = 0;
  if (car.handbrake < 0.3 && s.shiftTimer <= 0) {
    const bite = Math.max(
      smoothstep(spec.idle * 1.1, spec.launchRpm, s.engine / red) * (car.throttle > 0.02 ? 1 : 0),
      smoothstep(spec.idle, spec.idle * 2, gearSpeed / red),
    );
    const cap = bite * CLUTCH_GRIP * spec.peakTorque * h;
    const impulse = clamp((s.engine - gearSpeed) / (1 / spec.engineInertia + ratio * ratio / (2 * iw)), -cap, cap);
    s.engine = Math.max(0, s.engine - impulse / spec.engineInertia);
    rl.omega += impulse * ratio / (2 * iw);
    rr.omega += impulse * ratio / (2 * iw);
    drive = impulse * ratio / h;
  }

  // Differential
  const lock = (LSD_PRELOAD + LSD_LOCK * Math.abs(drive)) * h / iw;
  const equalize = clamp((rl.omega - rr.omega) / 2, -lock, lock);
  rl.omega -= equalize;
  rr.omega += equalize;

  rl.omega = approach(rl.omega, 0, brakeTorque / iw * h);
  rr.omega = approach(rr.omega, 0, brakeTorque / iw * h);
  return drive;
}

/**
 * Boost beyond the extra engine torque: acceleration (m/s^2) along the direction of travel. Tires at their limit
 * cannot turn more torque into speed, so strong cars would gain nothing without it. Fades out near top speed.
 */
export function boostThrust(car) {
  if (!car.boosting || car.gear < 0) return 0;
  const [from, to] = car.spec.boostFade;
  return BOOST_THRUST * car.boosting * car.throttle * (1 - smoothstep(from, to, car.speed));
}
