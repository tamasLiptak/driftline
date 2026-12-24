// DRIFTLINE: does the browser run on the slow graphics chip of a laptop? Windows gives some browsers the power-saving chip even
// when the page asks for the fast one, and only the player can change that. Pure logic, the menu shows the text.

export const GPU_HINT = Object.freeze({
  title: 'Runs slowly?',
  text: 'Your browser may be using the power-saving graphics chip. In Windows, open Settings, System, Display, Graphics, choose this browser, set it to High performance and restart it.',
});

const FAST = /nvidia|geforce|quadro|radeon (rx|pro)|\barc\b/i;
/** Firefox names every newer AMD chip "Radeon R9 200 Series, or similar", so that name may be a slow one too. */
const SLOW = /intel|uhd|iris|radeon/i;

/** @param {string} renderer name from WebGL  @param {string} agent navigator.userAgent */
export const maybeSlowChip = (renderer, agent) => /windows/i.test(agent ?? '') && !FAST.test(renderer ?? '') && SLOW.test(renderer ?? '');

const SLOW_FRAME = 1 / 45, WINDOW = 1.5, WINDOWS = 3; // three slow windows of driving, about five seconds

/** @param {{ chip: boolean, seen: boolean }} o chip: maybeSlowChip(); seen: closed by the player before */
export function createGpuHint({ chip, seen }) {
  let open = chip && !seen, time = 0, frames = 0, slow = 0;
  return {
    /** One frame of driving, in seconds. */
    frame(dt) {
      if (!open || slow >= WINDOWS || dt > 0.1) return; // a hitch or a background tab says nothing about the chip
      time += dt; frames++;
      if (time < WINDOW) return;
      if (time / frames > SLOW_FRAME) slow++;
      time = frames = 0;
    },
    get due() { return open && slow >= WINDOWS; },
    close() { open = false; },
  };
}
