// DRIFTLINE: driving aids. Every aid is one function, its strength comes from the mode table in specs.js.
// They turn the front wheels, trim the engine, damp the yaw or save some speed. The player still drives.
import { approach, clamp, lerp, smoothstep } from './vec.js';

const DEG = Math.PI / 180;
/** m/s^2, the lateral acceleration the steering range is sized for in a drift. */
const DRIFT_ACCEL = 11;

/** Share of the mode's strength an aid has at this speed: nothing while parking. */
const bySpeed = (car) => smoothstep(2.5, 7, car.forwardSpeed);

/** How fast the slip angle changes: direction of travel turns, minus the nose turns. */
const slipRate = (car) => car.internal.courseRate - car.internal.yawRate;

/** 0 while gripping, 1 in a drift. */
const sliding = (car) => smoothstep(3 * DEG, 11 * DEG, Math.abs(car.slipAngle));

/**
 * Steering angle the aid adds: turns the front wheels toward the direction of travel.
 * Only acts once the car slides, so normal cornering feels direct.
 */
export function autoCounterSteer(car, mode) {
  const v = car.forwardSpeed;
  if (v < 2) return 0;
  const { spec } = car;
  const sideways = car.internal.vLeft + car.internal.yawRate * spec.axleFront;
  const travel = Math.atan2(sideways, v); // + = front axle moves to the left of the nose
  return -travel * mode.counterSteer * sliding(car) * bySpeed(car);
}

/**
 * Largest angle the player's own steering input asks for: full lock when slow, tire-sized at speed.
 * While gripping, full input lands just past the front tires' grip peak, so a keyboard player who holds the key
 * gets the tightest line instead of front tires that plough. In a drift the wider drift values take over.
 */
export function steerRange(car, steer, mode) {
  const { spec } = car;
  const v = Math.max(car.speed, 1);
  const slide = sliding(car);
  // Geometry of the tightest curve the tires can hold. In a drift the counter-steer aid already covers it.
  const accel = lerp(mode.gripAccel, DRIFT_ACCEL, slide);
  const cornering = spec.wheelbase * accel / (v * v) * (1 - mode.counterSteer * slide * bySpeed(car));
  const base = Math.min(spec.maxSteer, lerp(mode.gripSteer, mode.steerSlip, slide) + cornering);
  const against = smoothstep(4 * DEG, 25 * DEG, -Math.sign(steer) * car.slipAngle) * bySpeed(car);
  return lerp(base, Math.max(base, spec.maxSteer * mode.counterRange), against);
}

/** Player input plus counter-steer, limited by the steering rack. Sets car.steerAngle. */
export function updateSteering(car, steer, mode, dt) {
  const target = steer * steerRange(car, steer, mode) + autoCounterSteer(car, mode);
  const max = car.spec.maxSteer;
  car.steerAngle = approach(car.steerAngle, clamp(target, -max, max), mode.steerRate * dt);
}

/**
 * Yaw acceleration (rad/s^2, + = to the left) that keeps a drift from becoming a spin.
 * Large angles resist growing further, and a soft spring pulls back beyond an angle that the player widens
 * by steering into the turn. Beyond about 110 degrees it gives up: gross mistakes still spin.
 */
export function antiSpin(car, steer, mode) {
  if (!mode.yawDamping) return 0;
  const slip = car.slipAngle, abs = Math.abs(slip), side = slip < 0 ? -1 : 1;
  const growing = Math.max(0, slipRate(car) * side);
  const near = smoothstep(12 * DEG, 45 * DEG, abs);
  const alive = 1 - smoothstep(95 * DEG, 120 * DEG, abs);
  const limit = lerp(mode.neutralAngle, mode.intoAngle, clamp(steer * side, 0, 1));
  const push = mode.yawDamping * near * growing + mode.angleSpring * Math.max(0, abs - limit);
  return push * side * alive * smoothstep(3, 8, car.speed);
}

/**
 * Yaw acceleration that slows down the return to grip: a drift on the throttle hangs in its angle instead of
 * snapping back when the steering key is released, and the last degrees fade out softly.
 * Counter-steering by hand switches it off, lifting the throttle weakens it.
 */
export function catchReturn(car, steer, mode) {
  if (!mode.returnDamping) return 0;
  const slip = car.slipAngle, side = slip < 0 ? -1 : 1;
  const relative = slipRate(car);
  if (relative * side >= 0) return 0;
  const settling = 1 - smoothstep(8 * DEG, 22 * DEG, Math.abs(slip));
  const amount = Math.max(mode.returnDamping * settling, mode.angleHold * car.throttle);
  const counter = clamp(-steer * side, 0, 1);
  return amount * relative * (1 - counter) * bySpeed(car);
}

/**
 * Acceleration (m/s^2) along the direction of travel that makes up for part of the speed a drift scrubs off.
 * Needs throttle and a real drift angle, and never helps a spinning or nearly stopped car.
 */
export function driftCarry(car, mode) {
  if (!mode.driftCarry || car.gear < 0) return 0;
  const abs = Math.abs(car.slipAngle);
  const inDrift = smoothstep(12 * DEG, 25 * DEG, abs) * (1 - smoothstep(50 * DEG, 65 * DEG, abs));
  return mode.driftCarry * car.spec.driftEase * car.throttle * inDrift * smoothstep(8, 15, car.speed);
}

/** Torque cut 0..1 for wheelspin while the car drives straight. Any steering or slip switches it off. */
export function tractionCut(car, steer, wheelExcess, mode) {
  if (!mode.tractionControl) return 0;
  const straight = (1 - smoothstep(3 * DEG, 8 * DEG, Math.abs(car.slipAngle))) * (1 - smoothstep(0.1, 0.35, Math.abs(steer)));
  return mode.tractionControl * straight * clamp(wheelExcess / 2, 0, 1);
}
