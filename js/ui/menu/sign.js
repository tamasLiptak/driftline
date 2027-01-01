// DRIFTLINE menu sign: what the picture shows, in big words at the lower right: a name, a line, sometimes a smaller one.
import { h } from '../dom.js';

/**
 * @param {{ change(dir): void, previous: string, next: string }|null} [turn] arrows beside the line
 * @returns {{ el: HTMLElement, set(name: string, line?: string, more?: string): void, bars(list: Array<{ name: string, part: number, stock?: number }>): void }}
 *   bars: how much of something there is, 0..1, beside what the car came with
 */
export function createSign(turn = null) {
  const name = h('b'), line = h('span'), more = h('p.plate-more');
  const arrow = (text, dir, label) => {
    const b = h('button', { type: 'button', tabindex: '-1', 'aria-label': label, on: { click: () => turn.change(dir) } }, text);
    b.addEventListener('mousedown', (e) => e.preventDefault()); // the list keeps the focus
    return b;
  };
  const bars = h('div.plate-bars', { hidden: true });
  return {
    bars(list) {
      if (bars.childElementCount !== list.length) bars.replaceChildren(...list.map(() => h('div', { role: 'img' }, h('span'), h('i'))));
      bars.hidden = !list.length;
      for (const [i, { name: what, part, stock = part }] of list.entries()) {
        const el = bars.children[i], low = Math.min(part, stock), high = Math.max(part, stock);
        el.firstChild.textContent = what; el.setAttribute('aria-label', `${what}: ${Math.round(part * 10)} of 10`);
        el.lastChild.style.setProperty('--low', low.toFixed(3)); el.lastChild.style.setProperty('--high', high.toFixed(3));
        el.classList.toggle('is-more', part > stock + 0.004); el.classList.toggle('is-less', part < stock - 0.004);
      }
    },
    el: h('div.plate', { 'aria-live': 'polite' }, name, h('p', null, turn && arrow('‹', -1, turn.previous), line, turn && arrow('›', 1, turn.next)), bars, more),
    set(title, text = '', small = '') {
      if (name.textContent !== title) { name.textContent = title; name.classList.remove('is-new'); void name.offsetWidth; name.classList.add('is-new'); }
      name.classList.toggle('is-long', title.length > 11);
      line.textContent = text;
      more.textContent = small; more.hidden = !small;
    },
  };
}
