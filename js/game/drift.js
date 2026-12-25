// Drift detection, score and boost. Reads a CarState, never changes it.
// A drift fills the boost bar while it runs, ready to fire at once. A wall hit or a spin costs only the score.

const START_ANGLE = 12;       // deg
const SPIN_ANGLE = 100;       // deg
const MIN_SPEED = 35 / 3.6;   // m/s
const PAVED = new Set(['asphalt', 'wet', 'curb', 'damp', 'puddle']); // surfaces where a drift counts
const MIN_WHEELS = 2;         // wheels on a paved surface
const GRACE = 0.6;            // s without the condition until the drift ends
const WALL_IMPACT = 1.5;      // m/s
const WALL_LOCK = 0.5;        // s after a wall hit before a new drift can start
const MAX_MULTIPLIER = 5;

const FULL_ANGLE = 45;        // deg, from here on the angle factor is at its maximum
const MIN_ANGLE_FACTOR = 0.35; // angle factor right at START_ANGLE
const REF_SPEED = 80 / 3.6;   // m/s, speed factor 1
const MAX_SPEED_FACTOR = 1.75; // reached at 140 km/h
const CHARGE_RATE = 11;       // % boost per second at full angle and reference speed; at most 19, below what firing burns
const SCORE_RATE = 450;       // points per second at full angle and reference speed

const MAX_BOOST = 100;
const FIRE_MIN = 10;          // % needed to start firing
const FIRE_TIME = 3;          // s for a full bar

const EPS = 1e-9;             // absorbs rounding of summed time steps and of rad to deg
const DEG = 180 / Math.PI;

/** Enough wheels on a surface where a drift counts? */
function onPavement(car) {
  let count = 0;
  for (let i = 0; i < car.wheels.length; i++) {
    const w = car.wheels[i];
    if (w.grounded && PAVED.has(w.surface)) count++;
  }
  return count >= MIN_WHEELS;
}

/** Did this car hit a wall hard enough in this step? */
function hitWall(car, events) {
  for (let i = 0; events && i < events.length; i++) {
    const e = events[i];
    // `car` may be the state object or an index. An index cannot be checked here, so it counts.
    if (e.type === 'wall' && e.impact >= WALL_IMPACT && (typeof e.car !== 'object' || e.car === car)) return true;
  }
  return false;
}

/**
 * Drift and boost rules for one car, see CONTRACT.md "Game rules".
 * @returns {object} Drift
 */
export function createDrift() {
  let missing = 0;       // s since the drift condition was last met
  let lock = 0;          // s until a new drift may start
  let spinning = false;  // after a spin: wait until the car has straightened out
  let firing = false;

  const drift = {
    boostInput: 0, active: false, angleDeg: 0, side: 0, time: 0,
    score: 0, multiplier: 1, boost: 0, bestScore: 0, totalScore: 0,
    dry: false, // the bar ran empty with the button held: no new ignition until it is released

    /**
     * Once per fixed step, after stepCars.
     * @param {object} car CarState
     * @param {object[]} events this step's CarEvents
     * @param {boolean} boostHeld
     * @param {number} dt
     * @returns {{type:'start'}|{type:'end', reason:'clean'|'wall'|'spin', score:number}|null}
     */
    update(car, events, boostHeld, dt) {
      drift.angleDeg = Math.abs(car.slipAngle) * DEG;
      const event = updateDrift(car, events, dt);
      // Boost needs the throttle in a forward gear, else the bar would burn for nothing.
      if (!boostHeld) drift.dry = false;
      updateBoost(boostHeld && !drift.dry && !(car.throttle <= 0.05) && !(car.gear < 1), dt);
      return event;
    },

    /** Back to the initial state. `keepBoost` keeps the bar, best and total score (respawn on track). */
    reset(keepBoost = false) {
      clearDrift();
      drift.angleDeg = 0;
      drift.boostInput = 0;
      drift.dry = false;
      firing = false;
      lock = 0;
      spinning = false;
      if (!keepBoost) {
        drift.boost = 0;
        drift.bestScore = 0;
        drift.totalScore = 0;
      }
    },
  };

  function clearDrift() {
    drift.active = false;
    drift.side = 0;
    drift.time = 0;
    drift.score = 0;
    drift.multiplier = 1;
    missing = 0;
  }

  function end(reason) {
    const score = Math.round(drift.score);
    if (reason === 'clean') {
      drift.totalScore += score;
      drift.bestScore = Math.max(drift.bestScore, score);
    }
    clearDrift();
    return { type: 'end', reason, score };
  }

  function updateDrift(car, events, dt) {
    const angle = drift.angleDeg;
    lock = Math.max(0, lock - dt);
    if (hitWall(car, events)) {
      lock = WALL_LOCK;
      if (drift.active) return end('wall');
    }
    // slipAngle reads 0 below 2 m/s, so slow rolling backwards only shows in forwardSpeed.
    // Between 90 and 100 degrees the car also moves slightly backwards; that is still a drift.
    const backwards = car.forwardSpeed < -0.1 && angle < 90;
    if (angle > SPIN_ANGLE || backwards || car.flippedTime > 0) {
      spinning = true;
      return drift.active ? end('spin') : null;
    }
    if (angle < START_ANGLE - EPS) spinning = false;

    const drifting = angle >= START_ANGLE - EPS && car.speed > MIN_SPEED + EPS && onPavement(car);
    let event = null;
    if (!drift.active) {
      if (!drifting || spinning || lock > 0) return null;
      drift.active = true;
      event = { type: 'start' };
    }
    drift.time += dt;
    if (!drifting) {
      missing += dt;
      return missing > GRACE + EPS ? end('clean') : event;
    }
    missing = 0;

    const side = car.slipAngle > 0 ? 1 : -1;
    if (drift.side === -side) drift.multiplier = Math.min(MAX_MULTIPLIER, drift.multiplier + 1);
    drift.side = side;

    const t = Math.min(1, (angle - START_ANGLE) / (FULL_ANGLE - START_ANGLE));
    const quality = (MIN_ANGLE_FACTOR + (1 - MIN_ANGLE_FACTOR) * t) * Math.min(MAX_SPEED_FACTOR, car.speed / REF_SPEED);
    drift.boost = Math.min(MAX_BOOST, drift.boost + CHARGE_RATE * quality * dt);
    drift.score += SCORE_RATE * quality * drift.multiplier * dt;
    return event;
  }

  function updateBoost(held, dt) {
    firing = held && drift.boost > 0 && (firing || drift.boost >= FIRE_MIN);
    if (firing) {
      drift.boost -= (MAX_BOOST / FIRE_TIME) * dt;
      if (drift.boost <= EPS) {
        drift.boost = 0;
        drift.dry = true;
        firing = false;
      }
    }
    drift.boostInput = firing ? 1 : 0;
  }

  return drift;
}
