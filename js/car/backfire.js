// DRIFTLINE: exhaust pops. One source for the pop sound (audio) and the pop flame (car view), so both always agree and
// the flames still fire with the sound off. Reads a CarState, never changes it.
//
// Three causes:
// - 'lift': letting go of the throttle at high revs after real load opens an overrun window of 0.5 + 1.1·rev seconds. A first,
//   strong bang comes at once (92 %), then pops at a rate that decays over the window. Near the limit a crackle follows the bang.
// - 'limiter': the rev limiter cuts the ignition while the throttle stays open, fuel burns in the pipe. An uneven beat.
// - 'shift': one crack on an upshift at full throttle from high revs.
// Everything grows with the revs. Any pop may start a short train of weaker ones. The V8 pops less often but harder; the four
// crackles; the six sits between.
//
// Pops are heard all the time while drifting, so they hold back by themselves: unburnt fuel has to collect under load before a lift
// can bang (feathering the throttle gives nothing), there is a limit per second, and a long row gets quieter and rarer.

/**
 * Character per car: pops per second at the start of a lift and at the limiter, chance of a train, loudness, most pops in one second.
 * `shift`, if given: the crack of an upshift always comes and is this much harder.
 */
const CHARACTER = {
  brawlerV8: { rate: 7.5, limiter: 2.8, train: 0.25, level: 1, most: 7 },
  raijinGt: { rate: 11, limiter: 4, train: 0.42, level: 0.9, most: 10 },
  valkor: { rate: 16, limiter: 5.5, train: 0.65, level: 1.1, most: 15, shift: 1.3 }, // tuned twin turbo: hard, loud, in long trains, a shot at every upshift
  default: { rate: 14, limiter: 5.4, train: 0.55, level: 0.8, most: 12 },
};

/** Pops of a lift are this much harder than those of the limiter and a shift. */
const LIFT_BOOST = 1.3;
/** The strongest a pop behind the first bang gets: the bang stays the biggest. */
const LIFT_MOST = 0.9;
/** The first bang right at the lift is the one the player notices: this much stronger. */
const FIRST_BOOST = 1.3;
/** Chance that a lift opens with that bang. */
const FIRST_CHANCE = 0.92;
/** s between two of those bangs; a lift before that only crackles. */
const FIRST_GAP = 1;
/** s of full load until enough fuel for a full bang is in the pipe, share of it lost per s off the throttle, share a lift needs to pop. */
const FUEL_TIME = 0.42, FUEL_LEAK = 2.5, FUEL_NEED = 0.4;
/** Engine speed (share of redline) where the limiter cuts, as in js/audio/engine.js. */
const LIMIT = 0.985;
/** Upshift: throttle and revs it needs, chance of the crack. */
const SHIFT = { throttle: 0.8, rev: 0.6, chance: 0.9 };
/** A long row: `share` of the most pops per second within about `fade` s bring the level down to `level` and the rate to `rate`. */
const ROW = { share: 0.7, fade: 2, level: 0.45, rate: 0.45 };

const clamp01 = (v) => (v > 1 ? 1 : v > 0 ? v : 0); // NaN -> 0

/** Small fast seeded PRNG (mulberry32), 0..1. */
function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * @param {{ id: string, idle: number }} spec car spec (idle as a share of redline)
 * @param {number} [seed]
 * @returns {{ update(car: object, dt: number): Array<{ kind: 'pop', intensity: number, first: boolean, cause: 'lift'|'limiter'|'shift' }>,
 *   reset(): void }}
 */
export function createBackfire(spec, seed = 1) {
  const c = CHARACTER[spec.id] ?? CHARACTER.default;
  const idle = Number.isFinite(spec.idle) ? spec.idle : 0.12;
  const out = [];
  /** Train members waiting for their time: [seconds left, strength, cause]. */
  const queue = [];
  /** Times of the last `most` pops, a ring: the oldest one tells whether another pop fits into this second. */
  const recent = new Float64Array(c.most);
  let random, time, slot, load, fuel, overrun, overrunLen, strength, row, lastFirst, lastRev, gear, wait;

  function clear() {
    random = seeded(seed);
    out.length = 0; queue.length = 0;
    recent.fill(-9);
    time = 0; slot = 0; load = 0; fuel = 0;
    overrun = 0; overrunLen = 1; strength = 1; // of the running window
    row = 0; lastFirst = -9; lastRev = 0; gear = null;
    wait = 0.1;                                // s until the next pop at the limiter
  }
  clear();

  const tired = () => clamp01(row / (c.most * ROW.share));

  /** @returns {boolean} whether it fired */
  function push(power, cause, first = false) {
    if (time - recent[slot] < 1) return false; // the limit per second
    recent[slot] = time;
    slot = (slot + 1) % c.most;
    const quiet = 1 - (1 - ROW.level) * tired() * (first ? 0.4 : 1); // the bang of a lift stays a bang
    row += 1;
    out.push({ kind: 'pop', intensity: Math.min(first || cause !== 'lift' ? 1 : LIFT_MOST, Math.max(0.05, power * c.level * quiet * (first ? FIRST_BOOST : 1) * (cause === 'lift' ? LIFT_BOOST : 1))), first, cause });
    return true;
  }

  /** A pop and, by chance (more with the revs), a train of weaker ones; `crackle` forces a train right behind the bang. */
  function burst(power, rev, cause, first = false, crackle = false) {
    if (!push(power, cause, first) || (random() >= c.train * rev * rev * 1.3 && !crackle)) return;
    let when = crackle ? 0.03 : 0;
    const n = crackle ? 2 + Math.floor(random() * 2) : 1 + Math.floor(random() * 3);
    for (let k = 0; k < n; k++) {
      when += 0.012 + random() * 0.035;
      queue.push([when, power * (0.3 + random() * 0.4), cause]);
    }
  }

  return {
    update(car, dt) {
      out.length = 0;
      if (!(dt > 0)) return out;
      time += dt;
      row *= Math.exp(-dt / ROW.fade);
      for (let i = queue.length - 1; i >= 0; i--) {
        if ((queue[i][0] -= dt) <= 0) { push(queue[i][1], queue[i][2]); queue.splice(i, 1); }
      }
      const rpm = clamp01(car.rpm), rev = clamp01((rpm - idle) / (1 - idle));
      const throttle = car.gear < 0 ? 0 : clamp01(car.throttle);

      // Lift: the unburnt fuel of the load before goes off in the hot pipe.
      if (throttle < 0.15 && load > 0.55 && rev > 0.35 && overrun < 0.2) {
        if (fuel > FUEL_NEED) {
          strength = 0.55 + 0.45 * fuel;
          overrun = overrunLen = (0.5 + 1.1 * rev) * strength;
          if (time - lastFirst >= FIRST_GAP && random() < FIRST_CHANCE) {
            lastFirst = time;
            burst((0.32 + 0.6 * rev * rev) * strength, rev, 'lift', true, rev > 0.75);
          }
          fuel *= 0.25;
        }
      } else if (throttle > 0.3) overrun = 0;
      load += (throttle - load) * (1 - Math.exp(-dt / (throttle > load ? 0.05 : 0.035)));
      fuel = throttle > 0.5 ? Math.min(1, fuel + throttle * dt / FUEL_TIME) : Math.max(0, fuel - FUEL_LEAK * dt);

      if (overrun > 0) {
        const left = Math.min(1, overrun / overrunLen);
        overrun = Math.max(0, overrun - dt);
        if (rev > 0.2 && random() < c.rate * dt * left ** 0.7 * (0.05 + 1.2 * rev ** 3)) {
          burst((0.35 + random() * 0.65) * (0.25 + 0.75 * rev) * (0.4 + 0.6 * left) * strength, rev, 'lift');
        }
      }

      // Limiter: every few cuts one goes off.
      if (throttle > 0.5 && rpm >= LIMIT) {
        if ((wait -= dt * (1 - (1 - ROW.rate) * tired())) <= 0) {
          wait = (0.5 + random()) / c.limiter;
          burst(0.45 + 0.5 * random(), rev, 'limiter');
        }
      } else wait = Math.max(wait, 0.06);

      // Upshift: the ignition cut between two gears. The revs of the step before count, this step may already have the new gear's.
      const up = gear !== null && gear > 0 && car.gear > gear;
      if (up && throttle > SHIFT.throttle && lastRev > SHIFT.rev && (random() < SHIFT.chance || c.shift)) {
        burst((0.45 + 0.5 * lastRev * lastRev) * (c.shift ?? 1), lastRev, 'shift');
      }
      gear = Number.isFinite(car.gear) ? car.gear : gear;
      lastRev = rev;
      return out;
    },

    reset: clear,
  };
}
