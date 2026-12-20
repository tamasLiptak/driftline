// Lightning timing for the storm: strikes 8 to 20 s apart, each a bright flash with a weaker flicker or two
// after it, and thunder 0.5 to 3 s later (light travels faster than sound). Pure JS: no three.js.

const GAP_MIN = 8, GAP_MAX = 20, DELAY_MIN = 0.5, DELAY_MAX = 3;

/**
 * @param {{random?: () => number, onFlash?: (power: number) => void, onThunder?: (power: number, delay: number) => void}} [hooks]
 *   onFlash(power) at the strike (power 0.6..1.2) and at each flicker (weaker, under 0.6);
 *   onThunder(power, delay) once per strike, at the strike, with the delay after which it should sound.
 * @returns {{update(dt: number): void, reset(): void}}
 */
export function createStorm({ random = Math.random, onFlash = () => {}, onThunder = () => {} } = {}) {
  const between = (a, b) => a + (b - a) * random();
  let next = between(GAP_MIN, GAP_MAX);
  /** Flickers after a strike: [time left, power]. */
  const flickers = [];
  return {
    update(dt) {
      if (!(dt > 0)) return;
      for (let i = flickers.length - 1; i >= 0; i--) {
        if ((flickers[i][0] -= dt) <= 0) { onFlash(flickers[i][1]); flickers.splice(i, 1); }
      }
      if ((next -= dt) > 0) return;
      const power = between(0.6, 1.2);
      onFlash(power);
      onThunder(Math.min(1.2, power), between(DELAY_MIN, DELAY_MAX));
      const n = Math.floor(random() * 3);
      for (let i = 0; i < n; i++) flickers.push([0.07 + i * 0.11 + random() * 0.05, power * between(0.25, 0.45)]);
      next += between(GAP_MIN, GAP_MAX);
    },
    reset() { next = between(GAP_MIN, GAP_MAX); flickers.length = 0; },
  };
}
