// How the driver's body follows the car: shoulders, elbows, the shake in the hands and how firmly they grip.
// Pure: no three.js, no clock, no allocation per frame.
//
// The only inputs with force in them are the velocity and the axes of the car, so the own car and the cars of other
// players (js/physics/frame.js) move their driver alike. The change of speed between two frames is what pushes; it is
// smoothed before it is limited, so neither the frame rate nor a frame without a physics step shows. Everything lies in
// body space: +x left, +y up, +z forward.

const PAUSE = 0.25;          // s, a longer frame starts afresh
const JUMP = 1;              // m beyond what the speed explains: the car was put somewhere else
const JUMP_SPEED = 15;       // m/s, a car this fast that stands in the next frame was put there: the hardest wall throws it back faster than STANDING
const STANDING = 0.5;        // m/s
const TAU_PUSH = 0.045;      // s, how soft the seat and the belts pass a push on
const TAU_HIT = 0.012;       // s, how soft the wheel does
const SWAY_X = 0.0032, SWAY_Y = 0.0016, SWAY_Z = 0.0026; // m per m/s²
const MAX_X = 0.03, MAX_Y = 0.015, MAX_Z = 0.025, MAX_BACK = 0.01; // m, never reached; the seat is behind the driver
const OMEGA_SWAY = 9, OMEGA_BOB = 15, OMEGA_ELBOW = 11, OMEGA_HAND = 40; // 1/s, critically damped
const ELBOW_OUT = 0.012, ELBOW_IN = 0.007; // rad per m/s², away from the body and against it
const ELBOW_BRAKE = 0.004, ELBOW_TIGHT = 0.05, MAX_ELBOW = 0.2; // rad per m/s², rad, rad
const SHAKE_HIT = 4e-5;      // m per m/s² of a sudden push
const MAX_SHAKE = 0.003;     // m
/** Shake by the ground under a wheel, m at full speed; any other ground is a road. */
const ROUGH = { asphalt: 0.0002, wet: 0.0002, damp: 0.0002, puddle: 0.0004, curb: 0.0011, grass: 0.0009, gravel: 0.0012 };
const TAU_ROUGH = 0.08;      // s
const TIGHTEN = 0.12, LOOSEN = 0.9; // s
const CALM_RISE = 1.5, CALM_FALL = 12; // 1/s
const TAU = Math.PI * 2;
const AXES = ['x', 'y', 'z'];

const num = (x) => (Number.isFinite(x) ? x : 0);
const dot = (a, b) => num(num(a?.x) * num(b?.x) + num(a?.y) * num(b?.y) + num(a?.z) * num(b?.z));
const soft = (x, limit) => x / Math.sqrt(1 + (x / limit) ** 2); // stays below the limit without an edge
const ramp = (x, a, b) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const outward = (a) => (a > 0 ? ELBOW_OUT : ELBOW_IN) * a;
const ease = (tau, dt) => 1 - Math.exp(-dt / tau);

const length = (x, y, z) => Math.sqrt(x * x + y * y + z * z); // Math.hypot would leave numbers on the heap

const spring = () => ({ x: 0, v: 0 });
/** Critically damped spring toward `to`, solved exactly: the same path at every frame rate. */
function pull(s, to, omega, dt) {
  const d = s.x - to, c = s.v + omega * d, e = Math.exp(-omega * dt);
  s.x = to + (d + c * dt) * e;
  s.v = (s.v - omega * c * dt) * e;
  return s.x;
}

/**
 * @returns {{ update(car: object, dt: number): void, reset(): void, calm: number, tight: number,
 *   sway: {x: number, y: number, z: number}, elbow: {left: number, right: number}, hand: {x: number, y: number, z: number}, force: {x: number, y: number, z: number} }}
 *   sway: m, the shoulders; elbow: rad, + = away from the body; hand: m, shake at the rim, at most 3 mm; force: m/s², how the car speeds up in body space, smoothed (js/ui/hudMotion.js);
 *   tight 0..1: how firmly the hands grip; calm: 1 = straight or standing with nothing to do.
 */
export function createDriverMotion() {
  const vel = { x: 0, y: 0, z: 0 }, pos = { x: 0, y: 0, z: 0 }, push = { x: 0, y: 0, z: 0 };
  const seat = { x: 0, y: 0, z: 0 }, rim = { x: 0, y: 0, z: 0 }; // m/s², smoothed: what reaches the body and the hands
  const sway = { x: spring(), y: spring(), z: spring() }, arm = { left: spring(), right: spring() }, hit = { x: spring(), y: spring(), z: spring() };
  const now = { rough: 0, phase: 0 }; // shake of the ground, m, and its time; in an object, or each write would leave a number on the heap
  let primed = false;

  const still = () => { for (const k of AXES) seat[k] = rim[k] = 0; };

  const out = {
    calm: 0, tight: 0, force: seat,
    sway: { x: 0, y: 0, z: 0 }, elbow: { left: 0, right: 0 }, hand: { x: 0, y: 0, z: 0 },

    /** The driver sits still again (a new run). */
    reset() {
      primed = false;
      still();
      for (const k of AXES) sway[k].x = sway[k].v = hit[k].x = hit[k].v = out.sway[k] = out.hand[k] = 0;
      arm.left.x = arm.left.v = arm.right.x = arm.right.v = out.elbow.left = out.elbow.right = 0;
      now.rough = now.phase = out.calm = out.tight = 0;
    },

    /** @param {object} car CarState of js/physics or a drawn copy of one; missing fields count as 0  @param {number} dt s, 0 freezes */
    update(car, dt) {
      if (!(dt > 0) || !car) return;
      const v = car.vel, p = car.pos;
      const vx = num(v?.x), vy = num(v?.y), vz = num(v?.z), speed = length(vx, vy, vz), was = length(vel.x, vel.y, vel.z);
      const dv = length(vx - vel.x, vy - vel.y, vz - vel.z);
      const way = p ? length(num(p.x) - pos.x, num(p.y) - pos.y, num(p.z) - pos.z) : 0;
      const standing = speed < STANDING;
      const jumped = (standing && was > JUMP_SPEED) || way > JUMP + 2 * dt * (speed + dv);
      const fresh = !primed || dt > PAUSE || jumped;
      push.x = (vx - vel.x) / dt; push.y = (vy - vel.y) / dt; push.z = (vz - vel.z) / dt;
      vel.x = vx; vel.y = vy; vel.z = vz;
      if (p) { pos.x = num(p.x); pos.y = num(p.y); pos.z = num(p.z); }
      primed = true;
      if (dt > PAUSE) dt = PAUSE;
      if (fresh) { still(); push.x = push.y = push.z = 0; } // nothing pushes; what has moved eases back
      const left = dot(push, car.left), up = dot(push, car.up), ahead = dot(push, car.forward);
      const ks = ease(TAU_PUSH, dt), kr = ease(TAU_HIT, dt);
      seat.x += (left - seat.x) * ks; seat.y += (up - seat.y) * ks; seat.z += (ahead - seat.z) * ks;
      rim.x += (left - rim.x) * kr; rim.y += (up - rim.y) * kr; rim.z += (ahead - rim.z) * kr;

      // Grip and calm.
      const slip = Math.abs(num(car.slipAngle)), handbrake = num(car.handbrake), brake = num(car.brake), side = Math.abs(seat.x);
      const wild = Math.min(1, 0.22 * Math.min(1, speed / 40) + 0.55 * ramp(slip, 0.1, 0.5) + 0.25 * ramp(side, 4, 11)
        + 0.2 * ramp(-seat.z, 5, 12) + 0.25 * Math.min(1, handbrake));
      out.tight += (wild - out.tight) * ease(wild > out.tight ? TIGHTEN : LOOSEN, dt);
      const quiet = Math.abs(num(car.steerAngle)) < 0.04 && handbrake < 0.05 && num(car.boosting) < 0.05
        && (standing || (brake < 0.05 && slip < 0.06 && side < 2.5 && seat.z > -2 && seat.z < 4.5));
      out.calm = Math.min(1, Math.max(0, out.calm + (quiet ? CALM_RISE : -CALM_FALL) * dt));

      // The body goes on the way it was going: against the push.
      const forward = -SWAY_Z * seat.z;
      out.sway.x = pull(sway.x, soft(-SWAY_X * seat.x, MAX_X), OMEGA_SWAY, dt);
      out.sway.y = pull(sway.y, soft(-SWAY_Y * seat.y, MAX_Y), OMEGA_BOB, dt);
      out.sway.z = pull(sway.z, soft(forward, forward > 0 ? MAX_Z : MAX_BACK), OMEGA_SWAY, dt);
      const both = ELBOW_TIGHT * out.tight + ELBOW_BRAKE * Math.max(0, -seat.z);
      out.elbow.left = pull(arm.left, soft(both + outward(-seat.x), MAX_ELBOW), OMEGA_ELBOW, dt);
      out.elbow.right = pull(arm.right, soft(both + outward(seat.x), MAX_ELBOW), OMEGA_ELBOW, dt);

      // Shake: the ground under the wheels as a mix of slow tones, and every hit.
      let ground = 0;
      for (let i = 0; i < 4; i++) { const w = car.wheels?.[i]; if (w && w.grounded !== false) ground += (ROUGH[w.surface] ?? ROUGH.asphalt) / 4; }
      now.rough += (ground * Math.min(1, speed / 30) - now.rough) * ease(TAU_ROUGH, dt);
      now.phase = (now.phase + dt) % 100;
      const t = TAU * now.phase, rough = now.rough;
      const x = 0.4 * rough * (Math.sin(9.31 * t) + Math.sin(12.47 * t)) + pull(hit.x, -SHAKE_HIT * (rim.x - seat.x), OMEGA_HAND, dt);
      const y = 0.7 * rough * (Math.sin(10.73 * t) + Math.sin(13.91 * t)) + pull(hit.y, -SHAKE_HIT * (rim.y - seat.y), OMEGA_HAND, dt);
      const z = 0.4 * rough * (Math.sin(8.57 * t) + Math.sin(11.83 * t)) + pull(hit.z, -SHAKE_HIT * (rim.z - seat.z), OMEGA_HAND, dt);
      const k = 1 / Math.sqrt(1 + (x * x + y * y + z * z) / (MAX_SHAKE * MAX_SHAKE));
      out.hand.x = x * k; out.hand.y = y * k; out.hand.z = z * k;
    },
  };
  return out;
}
