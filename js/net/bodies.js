// DRIFTLINE online rooms: where the other cars are right now. One smooth pose per remote player, used by everything that
// needs one: views and name tags (js/net/remote.js, through frameAt), tandem rule, contact, smoke and sound.
// net.predictAt() gives the newest snapshot moved on to the present; it jumps a little with every snapshot (20 a second),
// and the tracker here turns those jumps into small, quick corrections.
// What a car does is worked out here once as well: exhaust pops, nitro moments, blinking lamps. So picture and sound agree.
// Spec: docs/superpowers/specs/2026-12-19-online-contact-design.md. Pure JS: no three.js, no DOM.
import { buildSpec, CAR_SPECS } from '../physics/specs.js';
import { createCar } from '../physics/state.js';
import { FRAME_SIZE, applyFrame } from '../physics/frame.js';
import { cleanBuild } from '../car/build.js';
import { createBackfire } from '../car/backfire.js';
import { createBlinker } from '../car/signals.js';
import { createNitro } from '../fx/nitro.js';

/** 1/s: how fast the drawn position closes in on the predicted one. */
export const FOLLOW = 10;
/** 1/s: the same for the heading (critically damped, so a steady turn has no lag). */
export const TURN_FOLLOW = 10;
/** m: a prediction this far off is a respawn or a long gap; the car is put there at once. */
export const SNAP = 5;
/** s: time in which a predicted push (a hit the other client has not answered yet) fades. */
export const PUSH_TIME = 0.15;
/** ms: a car with an older snapshot is not solid. */
export const SOLID_AGE = 400;

const TAU = Math.PI * 2, WHEELS = 16, DISCRETE = WHEELS + 12;
const MAX_SPEED = 110;                    // m/s; a message may claim more
const wrap = (a) => a - TAU * Math.round(a / TAU);
const yawOf = (q0, q1, q2, q3) => Math.atan2(2 * (q0 * q2 + q3 * q1), 1 - 2 * (q0 * q0 + q1 * q1));

export function createBodies() {
  const bodies = new Map();
  const list = [];
  const target = new Array(FRAME_SIZE).fill(0);
  const QUIET = [];
  let gen = 0;

  function create(p) {
    return { id: p.id, carId: '', look: null, spec: null, car: null, frame: new Array(FRAME_SIZE).fill(0), shown: false,
      solid: false, clear: false, ghost: false, gen: 0, yaw: 0, yawRate: 0, vel: { x: 0, z: 0 }, push: { x: 0, z: 0 },
      engine: { rpm: 0, throttle: 0, gear: 1, boosting: 0 }, pops: QUIET, backfire: null, nitro: createNitro(), moment: null, lamps: createBlinker() };
  }

  /** Follow the player's car and garage parts. */
  function dress(b, p) {
    if (b.spec && b.carId === p.car && b.look === p.look) return;
    b.carId = p.car; b.look = p.look;
    const id = CAR_SPECS[p.car] ? p.car : 'kaido86', spec = buildSpec(id, cleanBuild(id, p.look));
    if (spec === b.spec) return;
    b.spec = spec;
    // Another seed per car, so two of the same kind do not pop in step.
    b.backfire = createBackfire(spec, 1 + Math.floor(Math.random() * 1e6));
    b.car = createCar(spec, 'arcade', { pos: { x: 0, y: 0, z: 0 }, yaw: 0 });
  }

  function track(b, age, dt) {
    const f = b.frame, T = target;
    const speed = Math.hypot(T[7], T[8], T[9]);
    if (speed > MAX_SPEED) { const k = MAX_SPEED / speed; T[7] *= k; T[8] *= k; T[9] *= k; }
    const yaw = yawOf(T[3], T[4], T[5], T[6]);
    b.vel.x = T[7]; b.vel.z = T[9];
    const far = Math.hypot(T[0] - f[0], T[1] - f[1], T[2] - f[2]) > SNAP + speed * dt;
    if (!b.shown || far) {
      for (let i = 0; i < FRAME_SIZE; i++) f[i] = T[i];
      b.yaw = yaw; b.yawRate = 0; b.push.x = b.push.z = 0;
      b.shown = true; b.clear = false;
    } else if (dt > 0) {
      const k = 1 - Math.exp(-FOLLOW * dt), moving = age < SOLID_AGE ? 1 : 0; // a frozen car must not drift off
      f[0] += (T[7] * moving + b.push.x) * dt; f[1] += T[8] * moving * dt; f[2] += (T[9] * moving + b.push.z) * dt;
      for (let i = 0; i < 3; i++) f[i] += (T[i] - f[i]) * k;
      const fade = Math.exp(-dt / PUSH_TIME);
      b.push.x *= fade; b.push.z *= fade;
      // Heading: rate and angle follow the prediction together.
      const step = Math.min(dt, 0.05);
      const e = wrap(yaw - b.yaw);
      b.yaw = wrap(b.yaw + b.yawRate * step + e * (1 - Math.exp(-2 * TURN_FOLLOW * step)));
      b.yawRate += TURN_FOLLOW * TURN_FOLLOW * e * step;
      if (Math.abs(wrap(yaw - b.yaw)) > 1.2) { b.yaw = yaw; b.yawRate = 0; }
      // Pitch and roll as sent, turned to the tracked heading.
      const h = wrap(b.yaw - yaw) / 2, s = Math.sin(h), c = Math.cos(h);
      f[3] = c * T[3] + s * T[5]; f[4] = c * T[4] + s * T[6]; f[5] = c * T[5] - s * T[3]; f[6] = c * T[6] - s * T[4];
      for (let i = 7; i < DISCRETE; i++) if (i < WHEELS || (i - WHEELS) % 3 !== 1) f[i] += (T[i] - f[i]) * (1 - Math.exp(-18 * dt));
      for (let i = DISCRETE; i < FRAME_SIZE; i++) f[i] = T[i];
    }
    // 20 spin angles a second say nothing about a wheel that turns faster than that: roll them from the speed.
    const r = b.spec.wheelRadius, roll = (f[7] * Math.sin(b.yaw) + f[9] * Math.cos(b.yaw)) / r;
    for (let i = 0; i < 4; i++) {
      const at = WHEELS + i * 3 + 1, locked = (f[DISCRETE + 1 + i] & 16) !== 0;
      const spun = i > 1 ? f[WHEELS + i * 3 + 2] * f[12] * 40 : 0; // driven wheels that slide under power
      if (!locked) f[at] = (f[at] + (roll + spun) * dt) % TAU;
    }
    applyFrame(b.car, f);
    b.car.angVel.y = b.yawRate;
    b.solid = age < SOLID_AGE;
  }

  /**
   * Engine, pops, nitro and lamps of this frame. The throttle is the one that was sent, not the smoothed one of the picture: a lift that
   * is stretched over a tenth of a second is no lift, and never pops.
   */
  function live(b, lamps, dt) {
    const e = b.engine, f = b.frame;
    e.rpm = f[11]; e.throttle = target[12]; e.boosting = f[15]; e.gear = f[DISCRETE];
    b.pops = b.backfire.update(e, dt);
    b.moment = b.nitro.update(target[15] > 0.05, false, 1, dt).moment;
    b.lamps.update(lamps, dt);
  }

  /** Out of sight: what comes back starts fresh. */
  function rest(b) {
    b.shown = b.solid = false;
    b.pops = QUIET; b.moment = null;
    b.backfire.reset(); b.nitro.reset(); b.lamps.reset();
  }

  return {
    /** The cars that are there now: { id, spec, car, vel, push, yawRate, solid, clear, ghost, engine: { rpm, throttle, gear, boosting } as sent,
     * pops: events of js/car/backfire.js in this frame, moment: of js/fx/nitro.js, lamps: js/car/signals.js }. Reused array; ghost is
     * the caller's: true = never solid for the own car. */
    list,

    /**
     * Once per frame, before the fixed steps: every remote car to the present.
     * @param {{ id: any, players: Map, predictAt(id, out): number }} net
     * @param {number} dt s since the last call
     */
    update(net, dt) {
      gen++;
      list.length = 0;
      for (const p of net.players.values()) {
        if (p.id === net.id) continue;
        let b = bodies.get(p.id);
        if (!b) { b = create(p); bodies.set(p.id, b); }
        b.gen = gen;
        dress(b, p);
        const age = net.predictAt(p.id, target);
        if (age < 0) { if (b.shown) rest(b); continue; }
        track(b, age, dt);
        live(b, p.lamps ?? 0, dt);
        list.push(b);
      }
      for (const [id, b] of bodies) if (b.gen !== gen) bodies.delete(id);
    },

    /** Frame of a player's car as tracked, for js/net/remote.js. @returns {boolean} false when it is not there */
    frameAt(id, out) {
      const b = bodies.get(id);
      if (!b?.shown) return false;
      for (let i = 0; i < FRAME_SIZE; i++) out[i] = b.frame[i];
      return true;
    },

    /** The entry of `list` for a player, or null when the car is not there. */
    of(id) { const b = bodies.get(id); return b?.shown ? b : null; },

    /** No car is solid until it has been clear of the own car once (start, respawn). */
    release() { for (const b of bodies.values()) b.clear = false; },

    clear() { bodies.clear(); list.length = 0; },
  };
}
