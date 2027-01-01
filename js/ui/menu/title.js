// DRIFTLINE title screen: the name over a live drift, any key goes on to the main menu.
import { h, svg } from '../dom.js';

/** @param {{ leave(): void }} o */
export function createTitle({ leave }) {
  const line = (d) => svg('path', { d, pathLength: 1 });
  const press = h('button.title-press', { type: 'button', on: { click: leave } }, h('span', null, 'Press Enter'));
  const el = h('section.title', { 'aria-label': 'Title' },
    h('h1', null, 'DRIFTLINE'),
    svg('svg', { viewBox: '0 0 1600 80', preserveAspectRatio: 'none', class: 'title-skid', 'aria-hidden': 'true' },
      line('M0 16C420 16 760 18 1040 26S1420 60 1600 118'), line('M0 38C420 38 740 40 1010 48S1380 82 1540 134')),
    press);
  return { el, press };
}

/** A pink sweep across the screen; `halfway` runs while it covers everything. */
export function createWipe() {
  const el = h('div.menu-wipe', { 'aria-hidden': 'true' });
  let timer = 0;
  const stop = () => { clearTimeout(timer); timer = 0; el.classList.remove('is-in', 'is-out'); };
  return {
    el,
    get running() { return !!timer; },
    run(halfway) {
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) { halfway(); return; }
      el.classList.add('is-in');
      timer = setTimeout(() => {
        halfway();
        // It opens only after the new picture has been drawn, however long that took.
        const mine = timer;
        requestAnimationFrame(() => requestAnimationFrame(() => {
          if (timer !== mine) return;
          el.classList.replace('is-in', 'is-out');
          timer = setTimeout(stop, 300);
        }));
      }, 290);
    },
    stop,
  };
}
