// What the driver of one car does with his controls, and where they stand: one state for everybody who draws it, the arms seen
// from the seat (js/car/cockpit.js) and the driver seen from outside (js/car/driverFigure.js). So a change of the camera in the
// middle of a movement shows the same movement, and the hands always lie on the steering wheel that is drawn.
import * as THREE from 'three';
import { STICK_DEPTH } from './cockpitParts.js';
import { pullOf } from './driverHands.js';
import { createDriverMotion } from './driverMotion.js';
import { createSteeringHands, createWheelMotion, WHEEL_RATIO } from './steeringHands.js';

/** rad, top of the steering wheel leans toward the driver. */
export const TILT = -0.38;
/** m, hydraulic drift handbrake on the console. */
export const BRAKE_LEN = 0.24;
const BRAKE_REST = 0.25, BRAKE_PULLED = -0.38; // rad about x: + leans the top forward
const STICK_ALONG = 0.028, STICK_ACROSS = 0.017; // m, way of the gear knob from neutral into a gear, and from one gate to the next

/** Gear lever per car: foot from the top of the console and the driver's seat, and knob from the foot, m. The cabins build it there. */
const STICKS = {
  kaido86: { foot: [-0.034, 0.002, 0.6], knob: [0.226, -0.0487], pose: 'knob' },
  brawlerV8: { foot: [-0.028, 0.003, 0.6], knob: [0.17, -0.033], pose: 'tee' },
  raijinGt: { foot: [-0.018, 0.0135, 0.55], knob: [0.1538, -0.0312], pose: 'knob' },
  valkor: { foot: [-0.018, 0.001, 0.55], knob: [0.1258, -0.0256], pose: 'knob' },
};

/** Foot of the handbrake lever: on the console, on the driver's side, beside the seat. The ways of the hand (driverHands.js) fit a foot up to 174 mm behind the wheel; where the seat is further back (Valkor) it stands 164 mm behind it. */
export const brakePivot = (seat) => new THREE.Vector3(0.13, seat.floor + seat.consoleH, seat.wheel.z - seat.seatZ - 0.48 > 0.2 ? seat.wheel.z - 0.164 : seat.seatZ + 0.48);

/** Middle of the grip of the handbrake, space of the lever. */
export const brakeGrip = () => new THREE.Vector3(0, BRAKE_LEN - 0.04, 0);

/** The gear lever of a car without a cabin of its own (other players). `foot` as in stickAt(). */
export function stickOf(carId, seat) {
  const { foot: [x, y, z], knob: [up, back], pose } = STICKS[carId] ?? STICKS.kaido86, foot = new THREE.Vector3(x, seat.floor + seat.consoleH + y, seat.seatZ + z);
  return stickAt({ foot, knob: new THREE.Vector3(x, foot.y + up, foot.z + back), pose });
}

/** @param {{ foot: THREE.Vector3, knob: THREE.Vector3, pose: string }} stick  @returns {{ knob, pivot, pose }} as createDriverHands wants it */
export function stickAt({ foot, knob, pose }) {
  return { knob, pivot: foot.clone().setY(foot.y - STICK_DEPTH), pose };
}

/** How far the gear lever leans, rad about x and z, for `at` of createSteeringHands().stick. */
export function leanStick({ knob, pivot }, at, out) {
  const h = knob.y - pivot.y;
  return out.set(at.y * STICK_ALONG / h, at.x * STICK_ACROSS / h);
}

/**
 * Hands, body and the drawn steering wheel of one driver. All of it runs on pure numbers.
 * @param {{ maxSteer?: number }} spec CarSpec
 * @returns {{ hands: object, motion: object, readonly turn: number, readonly brake: number, update(car, dt: number): void, reset(): void }}
 *   turn: rad of the steering wheel, + = clockwise for the driver; brake: rad about x of the handbrake lever
 */
export function createControls(spec) {
  const hands = createSteeringHands(), motion = createDriverMotion();
  const wheel = createWheelMotion(); // the drawn wheel has mass: assist jumps become quick turns
  const more = { gear: 1, boost: 0, calm: 0 }, maxTurn = (spec.maxSteer ?? 0.9) * WHEEL_RATIO;
  let fresh = true;
  return {
    hands, motion,
    get turn() { return wheel.angle; },
    get brake() { return BRAKE_REST + (BRAKE_PULLED - BRAKE_REST) * pullOf(hands.right.lever); },

    /** One frame; dt = 0 freezes everything. steerAngle is + to the right, clockwise for the driver. */
    update(car, dt) {
      const target = Math.max(-maxTurn, Math.min(maxTurn, (car.steerAngle || 0) * WHEEL_RATIO));
      if (fresh) { fresh = false; wheel.reset(target); motion.reset(); hands.reset(target, car.gear); }
      wheel.update(target, dt);
      motion.update(car, dt);
      more.gear = car.gear; more.boost = car.boosting || 0; more.calm = motion.calm;
      hands.update(wheel.angle, car.handbrake || 0, dt, more);
    },

    /** The car was put somewhere else: with the next update the driver sits there as at the start of a run. */
    reset() { fresh = true; },
  };
}
