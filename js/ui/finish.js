// DRIFTLINE finish: the moment over the line, before the result. "FINISH" slams into the picture letter by letter, a tyre mark
// runs under it, and a slab says the time. It lies in the HUD and takes no input; css/menu.css has the look.
import { h, svg } from './dom.js';

/** Real seconds from the line to the result, and the part of them in which time runs slowly. */
export const FINISH_TIME = 2.3;
const SLOW = 0.28, SLOW_FOR = 1.25;
/** How fast the world runs `t` s after the finish: nearly still at first, then back up. */
export const finishPace = (t) => (t < SLOW_FOR ? SLOW : Math.min(1, SLOW + (t - SLOW_FOR) * 1.2));

/** @returns {{ el: HTMLElement, show(text: string, record?: boolean): void, clear(): void }} */
export function createFinish() {
  const line = (d) => svg('path', { d, pathLength: 1 }), word = h('span');
  const el = h('div.finish', { hidden: true, role: 'status', 'aria-label': 'Finish' }, h('i.finish-flash'),
    h('b', { 'aria-hidden': 'true' }, [...'FINISH'].map((c, i) => h('span', { style: `--i: ${i}` }, c))),
    svg('svg', { viewBox: '0 0 1600 80', preserveAspectRatio: 'none', class: 'title-skid', 'aria-hidden': 'true' }, line('M0 16C520 16 1000 20 1600 44'), line('M0 40C520 40 1000 44 1600 68')),
    h('p', null, word));
  return {
    el,
    show(text, record = false) { word.textContent = text; el.classList.toggle('is-record', record); el.hidden = false; }, // the animations start with it
    clear() { el.hidden = true; },
  };
}
