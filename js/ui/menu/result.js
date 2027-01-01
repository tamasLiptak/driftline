// DRIFTLINE result of a run alone, built up in front of the player's eyes: the track, the time counting up, the record on a
// slab, then a grade for every drift zone and the big one for the run. Any key shows all of it at once. The choice stands below in one line.
import { h, formatCentis, toCentis } from '../dom.js';
import { gradeTone } from '../hud.js';
import { createList } from './list.js';

const time = (s) => formatCentis(toCentis(s));
const letter = (g) => (gradeTone(g) === 'none' ? '–' : gradeTone(g).toUpperCase());
const COUNT = [0.45, 0.95];          // s: when the time begins to count, and for how long
const ROWS = 1.75, ROW = 0.11;       // s: the first drift zone, and from one to the next

/**
 * What the picture says. Stock and tuned cars have records of their own.
 * @param {{ total, bestLap?, laps?, newRecord, record?: { time, carId }, recordClass?: string }} r record: the one before this run
 * @returns {{ title: string, gap: string, line: string, run: string }} gap: to the record before, signed; line: what the gap is to; run: with what
 */
export function resultLines(r, { pass = false, carName = (id) => id } = {}) {
  const cls = r.recordClass ? `${r.recordClass.toLowerCase()} ` : '', cs = r.record ? toCentis(r.total) - toCentis(r.record.time) : 0;
  const run = [r.carName];
  if (!pass && r.laps > 1) run.push(`${r.laps} laps`, `best lap ${time(r.bestLap)}`);
  return {
    title: r.newRecord ? 'New record' : 'Finish',
    gap: r.record ? `${cs < 0 ? '−' : '+'}${(Math.abs(cs) / 100).toFixed(2)} s` : '',
    line: r.record ? `${r.newRecord ? 'Old' : 'Your'} ${cls}record: ${time(r.record.time)}, ${carName(r.record.carId)}` : r.newRecord ? `Your first ${cls}record here` : '',
    run: run.filter(Boolean).join(', '),
  };
}

/** @param {{ again(): void, setup(): void, quit(): void, isPass(trackId): boolean, carName(id): string, sound, focusOn, onRow }} o */
export function createResult(o) {
  let timers = [], counting = 0, total = 0;
  const coming = () => el.classList.contains('is-coming');
  /** All there, at once. */
  function settle() {
    timers.forEach(clearTimeout); timers = []; cancelAnimationFrame(counting);
    big.textContent = time(total); el.classList.remove('is-coming');
  }
  /** While it builds up, the first key only shows the rest: whoever still holds Enter does not miss it. */
  const act = (fn) => () => { if (coming()) settle(); else fn(); };
  const list = createList([
    { label: 'Again', go: true, say: 'The same track with the same car.', enter: act(o.again), hint: 'Start' },
    { label: 'Car and track', say: 'Choose another run.', enter: act(o.setup), hint: 'OK' },
    { label: 'Main menu', say: 'Drive, Online, Garage, Settings.', enter: act(o.quit), hint: 'OK' },
  ], { name: 'Finish', line: true, sound: o.sound, focusOn: o.focusOn, onRow: o.onRow });
  const title = h('h2.page-title'), track = h('b'), run = h('span'), big = h('b.result-time'), gap = h('b'), line = h('span');
  const slab = h('p.result-gap', null, gap, line);
  const overall = h('b'), zones = h('ol'), grades = h('div.grades', { hidden: true }, h('p', null, overall, h('span', null, 'Drift zones')), zones);
  const el = h('section.page.page-result', { 'aria-label': 'Result' }, title,
    h('div.result-run', null, h('p.result-track', null, track, run), big, slab), grades, list.el);
  const tone = (node, g) => { node.textContent = letter(g); node.className = `is-grade-${gradeTone(g)}`; };

  /** The way in: numbers by script, everything else by css/menu.css (.is-coming). */
  function come(n) {
    el.classList.add('is-coming');
    const at = (s, fn) => timers.push(setTimeout(fn, s * 1000)), from = performance.now() + COUNT[0] * 1000;
    big.textContent = time(0);
    const count = (now) => {
      const u = Math.min(1, Math.max(0, (now - from) / 1000 / COUNT[1]));
      big.textContent = time(total * (1 - (1 - u) ** 3));
      if (u < 1) counting = requestAnimationFrame(count);
    };
    counting = requestAnimationFrame(count);
    at(COUNT[0] + COUNT[1], () => o.sound(el.classList.contains('is-record') ? 'lap' : 'bank'));
    for (let i = 0; i < n; i++) at(ROWS + i * ROW, () => o.sound('click'));
    if (n) at(ROWS + n * ROW + 0.25, () => o.sound('bank'));
    at(ROWS + n * ROW + 0.9, settle);
  }

  return {
    el,
    rows: () => [list.items],
    first: (back) => list.first(back),
    back: () => { settle(); o.quit(); },
    /** @param {object} r see showResult() in js/ui/menu.js */
    set(r) {
      settle();
      const text = resultLines(r, { pass: o.isPass(r.trackId), carName: o.carName });
      total = r.total;
      title.textContent = text.title; track.textContent = r.trackName; run.textContent = text.run;
      gap.textContent = text.gap; line.textContent = text.line; gap.hidden = !text.gap; slab.hidden = !text.line;
      el.classList.toggle('is-record', !!r.newRecord);
      const all = Array.isArray(r.zones) && r.zones.some((z) => z.grade) ? r.zones : []; // nothing drifted: nothing to say
      grades.hidden = !all.length;
      el.style.setProperty('--n', all.length);
      tone(overall, r.zoneGrade);
      zones.replaceChildren(...all.map((z, i) => {
        const b = h('b'); tone(b, z.grade);
        return h('li', { 'aria-label': `${z.name}: ${letter(z.grade)}`, style: `--i: ${i}` }, h('em', null, z.newBest ? 'New best' : ''), h('span', null, z.name ?? ''), b);
      }));
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) come(all.length); else big.textContent = time(total);
    },
  };
}
