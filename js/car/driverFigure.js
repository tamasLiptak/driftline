// The driver seen from outside: helmet, body and coarse arms in one skinned mesh (js/car/driverShape.js), for the own car in the
// outside cameras and for the cars of other players nearby. His hands go the same ways as the arms seen from the seat
// (js/car/driverHands.js), his head looks where the car goes (js/car/driverLook.js), and his chest follows his shoulders.
// Everything in body space (+x left, +y up, +z forward); the bones are children of the mesh and stand beside each other.
import * as THREE from 'three';
import { cabinLight } from './cabinMaterial.js';
import { NITRO_AT } from './cockpitParts.js';
import { brakeGrip, brakePivot, createControls, leanStick, stickOf, TILT } from './controls.js';
import { createDriverHands } from './driverHands.js';
import { createDriverLook } from './driverLook.js';
import { createDriverMesh } from './driverShape.js';

const WRIST = new THREE.Vector3(0, 0.03, 0.105); // hand space, as in arm.js: where the forearm ends
const HIP = 0.42;            // m below the shoulders: the body leans about it
const LONG = 0.96, EASE = 0.03; // share of the length of the arm at which it is straight, and m of play: then the shoulder follows the hand
const SWING = 0.5;           // share of the swing of the elbow from the seat: it keeps the sleeve out of seat and handbrake, which nobody sees from here
const BENT = 0.9, STIFF = 0.25; // rad a wrist bends freely, and how softly it stops then: a fist that lies on a lever turns on it
const YIELD = 1 / 40;        // s in which the fist gives way. A hand folded far back has no clear way back to the forearm: it would whirl about it
const DOOR = 0.065, SOFT = 0.02; // m between the lining of the door and the middle of the left elbow, and how softly it stops there

/**
 * @param {string} carId
 * @param {object} seat measurements of buildModel; the light in the cabin of a car belongs to this object, so every car needs its own
 * @param {object} spec CarSpec
 * @param {{ wheel?: boolean, controls?: object }} [o] wheel: with a steering wheel, for a car without a cockpit;
 *   controls: what the driver does, if somebody else already runs it (cockpit.controls)
 * @returns {{ mesh: THREE.SkinnedMesh, bones: object, update(car: object, dt: number): void, setVisible(on: boolean): void, reset(): void, dispose(): void }}
 *   While mesh.visible is false update() does nothing; the first frame after that shows the driver as he sits then.
 */
export function createDriverFigure(carId, seat, spec, { wheel = false, controls: shared } = {}) {
  const { mesh, bones, rest, dispose } = createDriverMesh(carId, seat, { wheel });
  cabinLight(seat).bind(mesh);
  const controls = shared ?? createControls(spec), look = createDriverLook(), stick = stickOf(carId, seat);
  // Where wheel, handbrake and gear lever stand. The hands are placed on these, not on the ones that are drawn.
  const mount = new THREE.Object3D(), brake = new THREE.Object3D();
  mount.rotation.x = TILT;
  brake.position.copy(brakePivot(seat));
  const light = { uniforms: { uStick: { value: new THREE.Vector2() }, uPress: { value: new THREE.Vector2() }, uHands: { value: [new THREE.Vector4(), new THREE.Vector4()] } } };
  const shoulders = [rest.left.shoulder, rest.right.shoulder], now = { dt: 0, fresh: true }; // of this frame, for the limbs
  let asleep = true;
  const driver = createDriverHands({
    seat, carId, light, mount, brake, brakeGrip: brakeGrip(), button: NITRO_AT, stick, shoulders, opens: false,
    makeArm: (side) => createLimbs(side, side > 0 ? bones.left : bones.right, rest, seat.side - DOOR, now),
  });
  const [left, right] = driver.arms, middle = shoulders[0].clone().add(shoulders[1]).multiplyScalar(0.5);
  const across = new THREE.Vector3(), up = new THREE.Vector3(), ahead = new THREE.Vector3(), v = new THREE.Vector3(), m = new THREE.Matrix4();
  const spin = new THREE.Quaternion(), turn = new THREE.Euler(0, 0, 0, 'ZYX'), Z = new THREE.Vector3(0, 0, 1);

  /** The chest carries both shoulders and tips about the hips; the neck goes with it, the head looks for itself. */
  function trunk() {
    across.subVectors(left.shoulder, right.shoulder).normalize();
    v.addVectors(left.shoulder, right.shoulder).multiplyScalar(0.5);
    up.subVectors(v, middle); up.y += HIP;
    up.addScaledVector(across, -up.dot(across)).normalize();
    bones.chest.quaternion.setFromRotationMatrix(m.makeBasis(across, up, ahead.crossVectors(across, up)));
    bones.chest.position.copy(rest.chest).sub(middle).applyQuaternion(bones.chest.quaternion).add(v);
    bones.head.position.copy(rest.neck).sub(rest.chest).applyQuaternion(bones.chest.quaternion).add(bones.chest.position);
    bones.head.quaternion.setFromEuler(turn.set(look.pitch, look.yaw, look.roll));
  }

  return {
    mesh,
    /** Bones by name, as createDriverMesh() gives them (checks and debugging). */
    bones,

    /** @param {object} car CarState or a drawn copy (js/physics/frame.js)  @param {number} dt s, 0 freezes  */
    update(car, dt) {
      if (!mesh.visible) { asleep = true; return; }
      if (asleep) {
        asleep = false;
        if (!shared) controls.reset();
        look.reset();
        driver.reset();
        now.fresh = true;
      }
      if (!shared) controls.update(car, dt);
      look.update(car, dt);
      const { hands, motion } = controls;
      leanStick(stick, hands.stick, light.uniforms.uStick.value);
      brake.rotation.x = controls.brake;
      brake.updateMatrix();
      mount.position.copy(seat.wheel).add(motion.hand);
      mount.updateMatrix();
      now.dt = dt;
      driver.update(hands, motion, controls.turn, dt);
      now.fresh = false;
      trunk();
      if (bones.wheel) {
        bones.wheel.position.copy(mount.position);
        bones.wheel.quaternion.copy(mount.quaternion).multiply(spin.setFromAxisAngle(Z, controls.turn));
      }
    },

    /** A driver nobody sees costs nothing. */
    setVisible(on) { mesh.visible = !!on; },

    /** The car was put somewhere else: with the next update the driver sits there as at the start of a run. */
    reset() { asleep = true; },

    dispose() { mesh.removeFromParent(); dispose(); },
  };
}

/** The smaller of two, rounded off over `soft`. */
const least = (a, b, soft) => (a + b - Math.sqrt((a - b) ** 2 + soft * soft)) / 2;

/**
 * One arm of the figure for createDriverHands(): the reach of js/car/arm.js with two stiff limbs and a fist that never opens.
 * It moves `shoulder` along when the hand is too far away, and keeps the elbow out of the door: `most` is its largest |x|.
 * now: { dt, fresh } of the frame; a fresh one takes its pose at once.
 */
function createLimbs(side, { upper, fore, hand }, { upper: UPPER, fore: FORE }, most, now) {
  const wrist = new THREE.Vector3(), u = new THREE.Vector3(), p = new THREE.Vector3(), out = new THREE.Vector3(), elbow = new THREE.Vector3(), d = new THREE.Vector3();
  const bx = new THREE.Vector3(), bz = new THREE.Vector3(), m = new THREE.Matrix4(), turn = new THREE.Quaternion(), given = new THREE.Quaternion();
  const pole = new THREE.Vector3(side * 0.75, -1, 0.15), last = pole.clone().normalize();

  /** Bone from a to b: +Y along it, X toward the inner side of the elbow on the left, away from it on the right. */
  function limb(bone, a, b) {
    d.subVectors(b, a).normalize();
    bx.copy(p).addScaledVector(d, -p.dot(d)).normalize().multiplyScalar(-side);
    bone.position.copy(a);
    bone.quaternion.setFromRotationMatrix(m.makeBasis(bx, d, bz.crossVectors(bx, d)));
  }

  /** Turn p about the line from shoulder to wrist until the elbow, r away from that line, clears the door. */
  function inside(r) {
    if (side < 0 || r < 1e-3) return; // the car is wide on the other side
    out.crossVectors(p, u); // p turned by a quarter, downward for a hand in front
    const wide = Math.hypot(p.x, out.x), x = least(p.x, (most - elbow.x) / r, SOFT / r);
    // On the circle x = wide * cos(angle - top) the elbow stands at angle 0, below the outermost place.
    const angle = Math.atan2(out.x, p.x) + Math.acos(Math.max(-1, Math.min(1, x / (wide || 1))));
    p.multiplyScalar(Math.cos(angle)).addScaledVector(out, Math.sin(angle));
  }

  /** Both limbs from the shoulder to the wrist of the hand where it is now. */
  function reach(shoulder, swing) {
    wrist.copy(WRIST).applyQuaternion(hand.quaternion).add(hand.position);
    u.subVectors(wrist, shoulder);
    const way = u.length(), full = LONG * (UPPER + FORE);
    u.multiplyScalar(1 / (way || 1));
    const dist = least(way, full, EASE);
    shoulder.addScaledVector(u, way - dist);
    // The elbow hangs down and outward. Its side is remembered: it never turns over.
    p.copy(pole).addScaledVector(u, -pole.dot(u));
    if (p.lengthSq() < 1e-6) p.copy(last);
    p.normalize();
    if (p.dot(last) < 0) p.negate();
    last.copy(p);
    if (swing) { out.crossVectors(u, p).multiplyScalar(side * Math.sin(swing)); p.multiplyScalar(Math.cos(swing)).add(out); }
    const a = (UPPER * UPPER - FORE * FORE + dist * dist) / (2 * dist), r = Math.sqrt(Math.max(0, UPPER * UPPER - a * a));
    elbow.copy(shoulder).addScaledVector(u, a);
    inside(r);
    elbow.addScaledVector(p, r);
    limb(upper, shoulder, elbow);
    limb(fore, elbow, wrist);
  }

  return {
    /** As in js/car/arm.js; `open` and the poses of the fingers do not show from outside. */
    pose(shoulder, frame, open, grasp) {
      const swing = SWING * (grasp?.swing || 0);
      hand.position.copy(frame.position);
      hand.quaternion.copy(frame.quaternion);
      reach(shoulder, swing);
      out.set(0, 0, -1).applyQuaternion(hand.quaternion);
      const more = Math.max(0, out.angleTo(d) - BENT);
      turn.setFromAxisAngle(out.cross(d).normalize(), more * more / (more + STIFF));
      given.slerp(turn, now.fresh ? 1 : 1 - Math.exp(-now.dt / YIELD));
      if (given.w > 1 - 1e-9) return;
      hand.quaternion.premultiply(given);
      reach(shoulder, swing);
    },
    dispose() {},
  };
}
