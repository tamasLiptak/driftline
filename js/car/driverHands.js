// Where the driver's two hands are drawn: around the rim, on the gear knob, on the handbrake, the thumb on the nitro button.
// js/car/steeringHands.js says what each hand does (all its values run without a step), js/car/driverMotion.js how the body
// follows the car; this file turns both into places for js/car/arm.js. Everything in cockpit space: +x left, +y up, +z forward.
//
// A closed hand cannot leave a rim: the fingers open first (steeringHands.js), and half open they only let it go straight off the
// back of the hand, that is outward. So every way starts and ends like that and only then turns to where it leads; clear of the
// rim the fingers straighten, but not in a regrip: straight they would reach into the dash. In the air the wrist leads: the hand trails behind its own speed and has caught up when it arrives.
import * as THREE from 'three';
import { createArm } from './arm.js';
import { LEVER_AT } from './steeringHands.js';

const RIM = 0.17;            // m, rim radius (to the tube centre)
/** A regrip: m off the rim outward, then toward the driver, and rad the hand tips up. tight: beside the handbrake it slides along the rim. */
const HAND = { off: { out: 0.033, back: 0, tip: 0 }, tight: { out: 0.004, back: 0, tip: 0.26 } };
const FIST = { off: { out: 0.028, back: 0.02, tip: 0 }, tight: { out: 0.005, back: 0.0065, tip: 0.22 } }; // one that never opens, as seen from outside
/** m a hand that steers comes toward the driver while its fingers open: half open they reach 1 cm farther forward, and the dash is that close. */
const BACK = { left: 0.0115, right: 0.007 }, BACK_FROM = 0.3; // `open` from which on it does: a hand that is still closed has no room for it
const YIELD_RATE = 60;       // 1/s, how fast a hand that sets out for a lever gives that up
const GRIP_SHIFT = 0.2;      // rad, hands sit this much above their grip angle: just over the spokes at 9 and 3
/** rad a hand is at least tipped toward the driver. With less, the heel of a low hand lies in the rim; the right wrist has to pass the handbrake, too. */
const LEAST_TIP = { left: 0.13, right: 0.5 };
const WING = 0.8;            // rad the right elbow swings out halfway to a lever: the hand passes close to the body there, and the elbow would sink into the seat
const KEEP = 0.6;            // rad less of that for a hand from the top of the rim or from across it: the sleeve would sweep over the handbrake
const TUCK = -0.85;          // rad the right elbow is held to the body while that hand steers: the sleeve would go through the handbrake
const TIP = 0.0074;          // m, from the middle of the round tip of the thumb to its skin
const PRESS = 0.002;         // m, way of a nitro button
const TOUCH = 0.7;           // share of the thumb's way after which it touches the button
const TRAIL = 0.11, TRAIL_MOST = 0.35; // rad per m/s that a hand in the air trails behind the wrist, and at most
const TRAIL_RATE = 26;       // 1/s, how fast it answers; faster, the hand turns quicker than a wrist can
const HALF_OPEN = 0.6;       // `open` of a hand on its way, steeringHands.js: the fingers just let the rim through; wider at the rim, their roots hit it
const CLEAR = [0.014, 0.03]; // m from the bar between which they straighten
const LOOSE = 0.12;          // how far the fingers open when nothing happens
const WRIST = new THREE.Vector3(0, 0.03, 0.105); // hand space, as in arm.js

/**
 * The ways from the rim to the levers. The handbrake stands between wheel and gear lever, close to the right hand: the hand comes
 * back toward the driver and passes behind it. A cubic curve; `leave`: its first point from the middle of the wheel, `arrive`: its last one from
 * the grip (m); over the first `span` of the way the hand tips up by `tip` (rad), over the last `near` it comes down on the grip from `to` (m) above.
 * The numbers are the result of a search for the least depth in rim and handbrake and the softest turn, over all cars and grips.
 * yaw and pitch: how the wrist lies on the gear lever (rad).
 */
const KNOB = { span: 0.06, tip: 0.52, to: 0.025, near: 0.093, yaw: 0.05, pitch: -0.48, leave: new THREE.Vector3(0.035, -0.16, -0.285), arrive: new THREE.Vector3(0.077, 0.058, -0.258) };
/** The handbrake is taken from behind, thumb on the driver's side. */
const BRAKE = { span: 0.06, tip: 0.55, to: 0.0328, near: 0.087, leave: new THREE.Vector3(0.045, -0.133, -0.295), arrive: new THREE.Vector3(-0.068, 0.12, -0.19) };

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Way of the hand to the handbrake (0..1) and turn of the lever (0..1) for `lever` of steeringHands.js: first the one, then the other. */
export const reachOf = (lever) => Math.min(1, lever / LEVER_AT);
export const pullOf = (lever) => Math.max(0, (lever - LEVER_AT) / (1 - LEVER_AT));

/**
 * @param {object} o { seat, carId, light, shade, mount, brake, brakeGrip, stick, button, makeArm, shoulders }: measurements of buildModel, cabinLight,
 *   the groups of steering wheel and handbrake lever, the middle of its grip (its space), the gear lever { knob, pivot, pose }
 *   (js/car/cockpitGt.js) and the face of the left nitro button in the space of the turning wheel. For another figure than the arms seen
 *   from the seat (js/car/driverFigure.js): makeArm, who draws them, with the pose() of js/car/arm.js; shoulders: [left, right] at rest;
 *   opens: false for fists that never open
 * @returns {{ arms: object[], update(hands: object, motion: object, turn: number, dt: number): void, reset(): void }}
 */
export function createDriverHands({ seat, carId, light, shade, mount, brake, brakeGrip, stick, button, makeArm = createArm, shoulders, opens = true }) {
  const P = new THREE.Vector3(), Q = new THREE.Vector3(), N = new THREE.Vector3(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3();
  const V = new THREE.Vector3(), W = new THREE.Vector3(), basis = new THREE.Matrix4(), turnTo = new THREE.Quaternion(), swung = new THREE.Quaternion();
  const goal = { position: new THREE.Vector3(), quaternion: new THREE.Quaternion() };
  const arms = [1, -1].map((side, i) => {
    const arm = makeArm(side, carId, light, shade), base = shoulders?.[i] ?? new THREE.Vector3(seat.eye.x + side * 0.2, seat.eye.y - 0.34, seat.eye.z - 0.02);
    return {
      side, arm, base, shoulder: base.clone(), frame: { position: new THREE.Vector3(), quaternion: new THREE.Quaternion() },
      toKnob: { t: 0, roll: 0 }, // share of that way, and the turn it takes, rad
      steers: 1, // 1: at the wheel, 0: on its way to a lever or there
      rim: new THREE.Vector3(), last: new THREE.Vector3(), pace: new THREE.Vector3(), trail: new THREE.Vector3(), fresh: true,
      grasp: { pose: 'lever', amount: 0, under: { pose: stick.pose, amount: 0 }, turn: 0, swing: 0, play: new Float32Array(5), press: 0, at: new THREE.Vector3() },
    };
  });

  const regrip = opens ? HAND : FIST;

  /** Hand on a bar at P with axis X; the wrist lies toward Z, as far as the bar lets it. */
  function onBar(out) {
    Z.addScaledVector(X, -Z.dot(X)).normalize();
    basis.makeBasis(X, Y.crossVectors(Z, X), Z);
    out.quaternion.setFromRotationMatrix(basis);
    out.position.copy(P);
  }
  /** Wrist toward the shoulder and a bit toward `n`, hanging a little: that keeps the back of a hand at the top of the rim low. */
  function towardShoulder(a, n) {
    Z.subVectors(a.base, P);
    Z.addScaledVector(X, -Z.dot(X)).normalize().multiplyScalar(0.7).addScaledVector(n, 0.1);
    Z.y -= 0.45;
  }

  /** On the rim at rim angle g (0 = top, + = clockwise), or `lift` (0..1) of the way off it: outward, off the back of the hand; `back`: m toward the driver. */
  function onRim(a, g, lift, back) {
    // near: 1 where the handbrake stands beside the rim. There the hand keeps close to the rim.
    const s = Math.sin(g), c = Math.cos(g), { lerp, euclideanModulo } = THREE.MathUtils, round = euclideanModulo(g, 2 * Math.PI), near = smooth(0.35, 1.05, round) * (1 - smooth(1.9, 2.9, round));
    P.set(-s * RIM, c * RIM, 0).applyMatrix4(mount.matrix);
    X.set(-c, -s, 0).applyQuaternion(mount.quaternion);
    N.set(0, 0, -1).applyQuaternion(mount.quaternion);
    towardShoulder(a, N);
    onBar(a.frame);
    // Tip against the plane of the wheel, + = the middle of the wheel comes toward the wrist.
    const tip = Math.atan2(N.dot(Y), N.dot(Z)), over = tip - (a.side > 0 ? LEAST_TIP.left : LEAST_TIP.right), more = (Math.sqrt(over * over + 0.004) - over) / 2; // a soft limit
    const { off, tight } = regrip, late = smooth(0.25, 1, lift), swing = lerp(off.tip, tight.tip, near) * late;
    a.rim.copy(P).addScaledVector(N, back); // the fingers open by the way from here: coming back does not count
    a.frame.quaternion.multiply(turnTo.setFromAxisAngle(V.set(1, 0, 0), more));
    a.grasp.turn = tip + more;
    a.frame.position.addScaledVector(V.set(0, 1, 0).applyQuaternion(a.frame.quaternion), lerp(off.out, tight.out, near) * lift * (2 - lift)).addScaledVector(N, back + lerp(off.back, tight.back, near) * late);
    a.frame.quaternion.multiply(turnTo.setFromAxisAngle(V.set(1, 0, 0), swing));
  }

  /** The hand on the gear knob, wherever the lever stands. */
  function onKnob() {
    const lean = light.uniforms.uStick.value;
    P.subVectors(stick.knob, stick.pivot).applyAxisAngle(V.set(1, 0, 0), lean.x).applyAxisAngle(V.set(0, 0, 1), lean.y).add(stick.pivot);
    const yaw = stick.pose === 'tee' ? 0 : KNOB.yaw, pitch = KNOB.pitch + lean.x * 0.5;
    X.set(-Math.cos(yaw), 0, -Math.sin(yaw));
    Z.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
    onBar(goal);
  }

  function onBrake(a) {
    P.copy(brakeGrip).applyMatrix4(brake.matrix);
    X.set(0, -1, 0).applyQuaternion(brake.quaternion);
    towardShoulder(a, N.set(0, 0, -1));
    onBar(goal);
  }

  /**
   * Turn `q` by the share t toward `goal`: the hand rolls about the forearm (Z) and the wrist swings over the short way. Both ends have
   * the wrist toward the shoulder; one turn about a common axis would fold the hand back between them. A hand under the rim has half
   * a turn to roll: both ways round are equally long, and with the wheel turning on, the shorter one would change from one frame to the
   * next. So a hand keeps the way round it has set out on.
   */
  function turnAlong(q, way, t) {
    Z.set(0, 0, 1).applyQuaternion(q);
    swung.setFromUnitVectors(Z, W.set(0, 0, 1).applyQuaternion(goal.quaternion)); // world: wrist direction to wrist direction
    turnTo.copy(swung).multiply(q).conjugate().multiply(goal.quaternion);          // what is left is a turn about Z
    let roll = 2 * Math.atan2(turnTo.z, turnTo.w);
    roll -= 2 * Math.PI * Math.round((roll - (way.t > 0 && way.t < 1 ? way.roll : 0)) / (2 * Math.PI));
    way.roll = roll; way.t = t;
    q.premultiply(turnTo.identity().slerp(swung, t)).multiply(turnTo.setFromAxisAngle(W.set(0, 0, 1), roll * t));
  }

  /** Move the frame of a hand along the curve to `goal`; t: 0..1 of the way; round: how much of the detour behind the handbrake it needs; way: see turnAlong(), null: the plain turn, never near half a circle. */
  function along(frame, way, { leave, arrive, span, tip, to, near }, t, round = 1) {
    const u = 1 - t, p = frame.position;
    goal.position.addScaledVector(V.set(0, 1, 0).applyQuaternion(goal.quaternion), to * (1 - smooth(1 - near, 1, t)));
    frame.quaternion.multiply(turnTo.setFromAxisAngle(V.set(1, 0, 0), tip * smooth(0, span, t)));
    P.copy(seat.wheel).add(leave).lerp(p, 1 - round); Q.copy(goal.position).add(arrive);
    p.multiplyScalar(u * u * u).addScaledVector(P, 3 * u * u * t).addScaledVector(Q, 3 * u * t * t).addScaledVector(goal.position, t * t * t);
    if (way) turnAlong(frame.quaternion, way, t); else frame.quaternion.slerp(goal.quaternion, t);
  }

  /** In the air (free: 0..1) the hand turns about its wrist, away from where it is going. */
  function trailBehind(a, free, dt) {
    const p = a.frame.position;
    if (a.fresh) { a.pace.set(0, 0, 0); a.trail.set(0, 0, 0); }
    else if (dt > 0) {
      V.subVectors(p, a.last).multiplyScalar(1 / dt);
      const k = 1 - Math.exp(-TRAIL_RATE * dt);
      a.pace.lerp(V, k); a.trail.lerp(a.pace, k);
    }
    a.last.copy(p);
    a.fresh = false;
    if (free < 1e-3) return;
    W.copy(WRIST).multiply(V.set(a.side, 1, 1)).applyQuaternion(a.frame.quaternion);
    N.set(0, 0, -1).applyQuaternion(a.frame.quaternion);
    Y.set(0, 1, 0).applyQuaternion(a.frame.quaternion);
    X.copy(a.trail).addScaledVector(Y, -Math.max(0, Y.dot(a.trail))); // never toward the palm: there is the rim it has just left
    V.crossVectors(X, N); // turns the fingers against the way
    const pace = V.length(), angle = free * TRAIL_MOST * Math.tanh(TRAIL * pace / TRAIL_MOST);
    if (pace < 1e-4) return;
    turnTo.setFromAxisAngle(V.multiplyScalar(1 / pace), angle);
    a.frame.quaternion.premultiply(turnTo);
    p.add(W).sub(W.applyQuaternion(turnTo));
  }

  return {
    arms,
    /** The hands start anew in the next update: nothing trails behind them; until then they press and shade nothing. */
    reset() {
      for (const a of arms) a.fresh = true;
      light.uniforms.uPress.value.set(0, 0);
      for (const h of light.uniforms.uHands.value) h.w = 0;
    },

    /**
     * Pose both arms. Wheel, gear lever and handbrake already stand where they belong in this frame.
     * @param {object} hands createSteeringHands()  @param {object} motion createDriverMotion()
     * @param {number} turn angle of the steering wheel, rad  @param {number} dt s, 0 keeps everything still
     */
    update(hands, motion, turn, dt) {
      const { sway, tight, elbow } = motion;
      for (const a of arms) {
        const left = a.side > 0, h = left ? hands.left : hands.right, { grasp } = a;
        const knob = h.knob, there = reachOf(h.lever), away = 1 - (1 - knob) * (1 - there), { frame } = a;
        const steers = h.mode === 'shift' || h.mode === 'lever' ? 0 : 1;
        a.steers = a.fresh ? steers : a.steers + (steers - a.steers) * (1 - Math.exp(-YIELD_RATE * dt));
        onRim(a, h.grip + a.side * GRIP_SHIFT, h.lift, (opens ? (left ? BACK.left : BACK.right) : 0) * a.steers * smooth(BACK_FROM, HALF_OPEN, h.open));
        if (a.fresh) a.toKnob.t = 0;
        if (knob > 0) { onKnob(); along(frame, a.toKnob, KNOB, knob); } else a.toKnob.t = 0;
        if (there > 0) { onBrake(a); along(frame, null, BRAKE, there, 1 - knob); }
        // The fingers follow the way: clear of both bars they straighten; and whatever `open` says, near the rim they are half open.
        const way = frame.position.distanceTo(a.rim), free = away > 0 ? Math.min(way, frame.position.distanceTo(goal.position)) : way;
        const open = Math.max(h.open * (1 + HALF_OPEN * smooth(CLEAR[0], CLEAR[1], free) * (1 - a.steers * smooth(0, 0.3, h.lift))), HALF_OPEN * smooth(0, 0.006, way) * (1 - smooth(0.05, 0.08, way)));
        const closed = Math.max(0, 1 - h.open / HALF_OPEN);
        grasp.under.amount = smooth(0.45, 1, knob) * closed;
        grasp.amount = smooth(0.85, 1, there) * closed;
        trailBehind(a, smooth(0.02, 0.06, way) * (1 - (1 - h.lift) * (1 - (4 * knob * (1 - knob)) ** 2) * (1 - (4 * there * (1 - there)) ** 2)), dt);

        // The shoulder goes first: forward with a reach, back with a pull.
        const lean = smooth(LEVER_AT * 0.6, 0.95, h.lever);
        const beside = left ? 0 : 1 - smooth(0.1, 0.6, away); // the right arm that steers lies close to the handbrake: nothing pushes it over there
        const crossed = left ? 0 : smooth(0.8, 1.4, Math.abs(h.grip - 2.2)); // 0 from 3 to 6 o'clock on its own side
        a.shoulder.set(a.base.x + sway.x * (sway.x < 0 ? 1 - 0.6 * beside : 1) - 0.03 * knob, a.base.y + sway.y - 0.015 * away - 0.012 * lean, a.base.z + sway.z + 0.04 * knob + 0.02 * there - 0.055 * lean);
        grasp.swing = (left ? elbow.left : elbow.right * (elbow.right > 0 ? 1 - beside : 1) + TUCK * beside + (WING - KEEP * crossed) * 4 * away * (1 - away)) + 0.12 * lean;

        for (let i = 0; i < 5; i++) grasp.play[i] = playOf(i, h.rest) * (1 - away);
        grasp.press = smooth(0, TOUCH, h.button);
        const deep = PRESS * smooth(TOUCH, 1, h.button);
        if (left) light.uniforms.uPress.value.x = deep; else light.uniforms.uPress.value.y = deep;
        if (h.button > 0) {
          grasp.at.set(a.side * button.x, button.y, button.z + deep - TIP).applyAxisAngle(V.set(0, 0, 1), turn).applyMatrix4(mount.matrix);
        }
        a.arm.pose(a.shoulder, a.frame, Math.max(open, LOOSE * (1 - tight) * (1 - away)), grasp);
      }
    },
  };
}

/** Idle play over its phase 0..1: little finger to index lift one after another, then the thumb taps twice. */
export function playOf(finger, phase) {
  if (phase <= 0 || phase >= 1) return 0;
  const bump = (from, to) => { const t = (phase - from) / (to - from); return t > 0 && t < 1 ? Math.sin(Math.PI * t) ** 2 : 0; };
  if (finger === 4) return 0.4 * (bump(0.5, 0.72) + bump(0.72, 0.94));
  const from = 0.06 + 0.11 * (3 - finger);
  return 0.55 * bump(from, from + 0.34);
}
