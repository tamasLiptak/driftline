// DRIFTLINE HUD, online race: the start count in the centre and the result table. Both lie over the picture and take no input,
// so driving goes on behind them. Spec: docs/superpowers/specs/2026-12-19-online-race-design.md.
import { h, onChange, formatCentis, toCentis, formatInt } from './dom.js';

/**
 * Cells of one result row.
 * @param {{ name, time: number|null, score?: number, left?: boolean }} r time in s, null without a finish
 * @param {number} i place, 0 = first
 * @param {boolean} over the race has ended: no time means "did not finish", before that "still driving"
 */
export function resultCells(r, i, over) {
  const done = r.time !== null;
  return [done ? String(i + 1) : '–', r.name, done ? formatCentis(toCentis(r.time)) : over ? 'Not finished' : 'Driving', done ? formatInt(Math.round(r.score ?? 0)) : ''];
}

export function createRaceHud() {
  const count = h('div.race-count', { 'aria-live': 'assertive' });
  const title = h('div.board-title'), note = h('p.race-note');
  const body = h('tbody');
  const table = h('div.hud-board.race-result', { hidden: true, 'aria-label': 'Race result' },
    h('div.board-head', null, title),
    h('table.board-table', null,
      h('thead', null, h('tr', null, h('th.b-rank', { scope: 'col' }, '#'), h('th.b-name', { scope: 'col' }, 'Driver'),
        h('th.r-time', { scope: 'col' }, 'Time'), h('th.b-score', { scope: 'col' }, 'Drift'))),
      body),
    note);
  const setCount = onChange((text) => {
    count.textContent = text;
    count.className = `race-count${text.length > 3 ? ' is-ready' : text === 'GO' ? ' is-go' : ''}`;
    if (text && text.length <= 3) count.animate?.([{ opacity: 0, scale: '1.35' }, { opacity: 1, scale: '1', offset: 0.18 }, { opacity: 1, scale: '1' }], { duration: 700 });
  });

  return {
    count, table,
    setCount,
    /**
     * @param {Array<{ name, time: number|null, score?, me?: boolean }>|null} rows in order; null hides the table
     * @param {{ over?: boolean, note?: string }} [o]
     */
    setResult(rows, { over = false, note: text = '' } = {}) {
      table.hidden = !rows;
      if (!rows) return;
      title.textContent = over ? 'Race result' : 'Finished';
      note.textContent = text;
      body.replaceChildren(...rows.map((r, i) => {
        const [rank, name, time, score] = resultCells(r, i, over);
        return h(r.me ? 'tr.is-me' : 'tr', null, h('td.b-rank', null, rank), h('td.b-name', null, name), h('td.r-time', null, time), h('td.b-score', null, score));
      }));
    },
  };
}
