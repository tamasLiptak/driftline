// Lightning timing for the storm: strikes 8 to 20 s apart, each a bright flash with a weaker flicker or two
// after it, and thunder 0.5 to 3 s later (light travels faster than sound). Pure JS: no three.js.

import { seeded } from './noise.js';

const GAP_MIN = 8, GAP_MAX = 20, DELAY_MIN = 0.5, DELAY_MAX = 3;
/** s: in a room the time is cut into slots; from one second slot to the next it is GAP_MIN to GAP_MAX. */
const SLOT = 7;

/**
 * @param {{random?: () => number, onFlash?: (power: number, rnd?: () => number) => void, onThunder?: (power: number, delay: number) => void}} [hooks]
 *   onFlash(power, rnd) at the strike (power 0.6..1.2; rnd: draws its place, in a room the same for everyone) and at each flicker (weaker, under 0.6);
 *   onThunder(power, delay) once per strike, at the strike, with the delay after which it should sound.
 * @returns {{update(dt: number): void, follow(clock: {seed: number, age: () => number|null}, pace: number): void, reset(): void}} follow: the strikes of a room, instead of update
 */
export function createStorm({ random = Math.random, onFlash = () => {}, onThunder = () => {} } = {}) {
  const between = (a, b) => a + (b - a) * random();
  let next = between(GAP_MIN, GAP_MAX);
  /** Flickers after a strike: [time left, power]. */
  const flickers = [];
  let last = null; // s of the room's clock
  function flicker(dt) {
    for (let i = flickers.length - 1; i >= 0; i--) {
      if ((flickers[i][0] -= dt) <= 0) { onFlash(flickers[i][1]); flickers.splice(i, 1); }
    }
  }
  function strike(random) {
    const between = (a, b) => a + (b - a) * random(), power = between(0.6, 1.2);
    onFlash(power, random);
    onThunder(Math.min(1.2, power), between(DELAY_MIN, DELAY_MAX));
    const n = Math.floor(random() * 3);
    for (let i = 0; i < n; i++) flickers.push([0.07 + i * 0.11 + random() * 0.05, power * between(0.25, 0.45)]);
  }
  return {
    update(dt) {
      if (!(dt > 0)) return;
      flicker(dt);
      if ((next -= dt) > 0) return;
      strike(random);
      next += between(GAP_MIN, GAP_MAX);
    },
    follow({ seed, age }, pace = 1) {
      const t = age(), from = last; last = t;
      if (t === null || from === null || !(t > from)) return;
      flicker(t - from);
      if (t - from > 1) return; // back from a pause
      // Every second slot has a strike, the ones between only where they follow faster.
      for (let k = Math.floor(from / SLOT); k <= Math.floor(t / SLOT); k++) {
        const rnd = seeded(seed ^ Math.imul(k + 1, 0x165667b1)), at = k * SLOT + rnd() * (SLOT - 1), odd = rnd();
        if (at > from && at <= t && (k % 2 === 0 || odd < (pace - 1) / 1.3)) strike(rnd);
      }
    },
    reset() { next = between(GAP_MIN, GAP_MAX); flickers.length = 0; last = null; },
  };
}
