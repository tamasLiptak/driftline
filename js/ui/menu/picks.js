// DRIFTLINE menu row of pictures: every choice of a garage row side by side, the one in use framed. Left and right step
// through them, a click takes one. js/ui/menu/list.js puts it between its other rows.
import { h } from '../dom.js';
import { drawMotif } from './motif.js';

/**
 * @param {{ label: string, cells(): Array<{ name: string, motif?: object, hex?: string, off?: boolean }>, at(): number, pick(i: number): void,
 *   extra?: { name: string, on(): boolean, flip(): void } }} row cells: motif as for drawMotif, or hex for a plain swatch; off: nothing fitted
 *   extra: a switch behind the pictures, which Enter flips
 * @param {(act: () => void) => void} run does what the player asked for on this row (focus, sound, refresh)
 */
export function createPicks(row, run) {
  const name = h('em'), strip = h('div.picks');
  const tile = (title, act, more = '') => {
    const b = h(`button.pick${more}`, { type: 'button', tabindex: '-1', title, 'aria-label': `${row.label}: ${title}`, on: { click: () => run(act) } });
    b.addEventListener('mousedown', (e) => e.preventDefault()); // the row keeps the focus
    return b;
  };
  const extra = row.extra && tile(row.extra.name, row.extra.flip, '.is-extra');
  extra?.append(h('span.pick-face', null, row.extra.name));
  const el = h('div.row.is-picks', { tabindex: '0', role: 'spinbutton', 'aria-label': row.label }, h('p', null, h('b', null, row.label), name), strip);
  let tiles = [], shown = '';
  return {
    el,
    refresh() {
      const cells = row.cells(), at = row.at(), names = cells.map((c) => c.name).join('|');
      if (names !== shown) {
        shown = names;
        tiles = cells.map((c, i) => { const b = tile(c.name, () => row.pick(i)); b.append(c.hex ? h('i.pick-face') : h('canvas.pick-face', { width: 1, height: 1 })); return b; });
        strip.replaceChildren(...tiles, ...(extra ? [extra] : []));
        strip.classList.toggle('is-swatches', !!cells[0]?.hex);
      }
      for (const [i, c] of cells.entries()) {
        const b = tiles[i];
        b.classList.toggle('is-on', i === at); b.classList.toggle('is-off', !!c.off);
        if (c.hex) b.firstChild.style.setProperty('--c', c.hex); else drawMotif(b.firstChild, c.motif);
      }
      extra?.classList.toggle('is-on', row.extra.on()); extra?.setAttribute('aria-pressed', String(row.extra.on()));
      name.textContent = cells[at].name + (row.extra?.on() ? `, ${row.extra.name.toLowerCase()}` : '');
      el.setAttribute('aria-valuetext', name.textContent);
    },
  };
}
