// DRIFTLINE: exhaust pops after a throttle lift. One source for the pop sound (audio) and the pop flame (car view),
// so both always agree and the flames still fire with the sound off. Reads a CarState, never changes it.
//
// Rules (moved here from js/audio/engine.js): lifting at high revs after real load opens an overrun window of
// 0.5 + 1.1·rev seconds. A first, stronger bang comes at once (92 %), then pops at a rate that decays over the window.
// Any pop may start a short train of weaker ones. The V8 pops less often but harder; the four crackles; the six sits between.

/** Character per car: pops per second at the start of the window, chance of a train, loudness. */
const CHARACTER = {
  brawlerV8: { rate: 10, train: 0.3, level: 1 },
  raijinGt: { rate: 14, train: 0.45, level: 0.9 },
  default: { rate: 17, train: 0.55, level: 0.8 },
};

/** The first bang right at the lift is the one the player notices: this much stronger. */
const FIRST_BOOST = 1.3;
/** Chance that a lift opens with that bang (it used to be 0.8; the first shot should nearly always come). */
const FIRST_CHANCE = 0.92;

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
 * @returns {{ update(car: object, dt: number): Array<{ kind: 'pop', intensity: number, first: boolean }>, reset(): void }}
 */
export function createBackfire(spec, seed = 1) {
  const c = CHARACTER[spec.id] ?? CHARACTER.default;
  const idle = Number.isFinite(spec.idle) ? spec.idle : 0.12;
  const out = [];
  /** Train members waiting for their time: [seconds left, intensity]. */
  const queue = [];
  let random = seeded(seed);
  let load = 0, overrun = 0, overrunLen = 1;

  function push(intensity, first = false) {
    out.push({ kind: 'pop', intensity: Math.min(1, Math.max(0.05, intensity * c.level * (first ? FIRST_BOOST : 1))), first });
  }

  function burst(strength, first = false) {
    push(strength, first);
    if (random() < c.train) {
      let when = 0;
      const n = 1 + Math.floor(random() * 3);
      for (let k = 0; k < n; k++) {
        when += 0.012 + random() * 0.035;
        queue.push([when, strength * (0.3 + random() * 0.45)]);
      }
    }
  }

  return {
    update(car, dt) {
      out.length = 0;
      if (!(dt > 0)) return out;
      for (let i = queue.length - 1; i >= 0; i--) {
        if ((queue[i][0] -= dt) <= 0) { push(queue[i][1]); queue.splice(i, 1); }
      }
      const rev = clamp01((clamp01(car.rpm) - idle) / (1 - idle));
      const throttle = car.gear < 0 ? 0 : clamp01(car.throttle);
      if (throttle < 0.15 && load > 0.55 && rev > 0.35) {
        const len = 0.5 + 1.1 * rev;
        if (overrun < 0.2) { overrunLen = len; if (random() < FIRST_CHANCE) burst(0.55 + 0.35 * rev, true); }
        overrun = Math.max(overrun, len);
      } else if (throttle > 0.3) overrun = 0;
      load += (throttle - load) * (1 - Math.exp(-dt / (throttle > load ? 0.05 : 0.035)));

      if (overrun > 0) {
        const left = Math.min(1, overrun / overrunLen);
        overrun = Math.max(0, overrun - dt);
        if (rev > 0.2 && random() < c.rate * dt * left ** 0.7 * (0.25 + rev)) {
          burst((0.35 + random() * 0.65) * (0.45 + 0.55 * rev) * (0.4 + 0.6 * left));
        }
      }
      return out;
    },

    reset() {
      out.length = 0; queue.length = 0;
      load = 0; overrun = 0; overrunLen = 1;
      random = seeded(seed);
    },
  };
}
