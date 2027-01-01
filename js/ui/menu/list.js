// DRIFTLINE menu list: big words one under the other, a white slab slides to the chosen one. Every row is
// one focusable element that js/ui/menu.js drives: _lr(dir) left and right, _confirm() Enter, _onFocus().
import { h } from '../dom.js';
import { createPicks } from './picks.js';
import { drawMotif } from './motif.js';

/** The index `dir` steps on in a list of `n`, wrapping. */
export const wrapStep = (i, dir, n) => (((i + dir) % n) + n) % n;

/**
 * Row with a value out of a list, e.g. Gearbox ‹ Manual ›.
 * @param {{ label: string, values: Array<[any, string, string?]>, get(): any, set(v): void, say?: string }} o values:
 *   [value, name, sentence]; the sentence of the chosen one wins over `say`
 */
export function choiceRow({ label, values, get, set, say = '', ...rest }) {
  const at = () => Math.max(0, values.findIndex(([v]) => v === get()));
  return {
    label, ...rest,
    text: () => values[at()][1],
    say: () => values[at()][2] ?? say,
    step(dir) { set(values[wrapStep(at(), dir, values.length)][0]); return true; },
    enter() { this.step(1); }, hint: 'Next',
  };
}

/**
 * Row with a number and a bar, e.g. Volume. Stops at both ends; the bar can be dragged.
 * @param {{ label: string, min: number, max: number, by: number, get(): number, set(v: number): void, text?(v): string, say?: string }} o
 */
export function rangeRow({ label, min, max, by, get, set, text = (v) => `${v} %`, say = '', ...rest }) {
  const now = () => Math.min(max, Math.max(min, Math.round(get() / by) * by));
  const put = (v) => { const next = Math.min(max, Math.max(min, Math.round(v / by) * by)); if (next === now()) return false; set(next); return true; };
  return {
    label, ...rest,
    text: () => text(now()), say: () => say,
    step: (dir) => put(now() + dir * by),
    part: () => (now() - min) / (max - min), drag: (part) => put(min + part * (max - min)),
    range: { min, max, now },
  };
}

/**
 * @param {Array<object>} rows { label, say?: string|(() => string), enter?(), step?(dir) -> changed, text?(), hint?: string, go?: boolean, hidden?(): boolean,
 *   motif?(): a small picture before the word (drawMotif), cells?(), at(), pick(i), extra?: all choices as pictures (picks.js),
 *   more?: string, open?(): a button beside the value, which Enter presses }
 *   input?: a text field: { max?, hold, code?: bool, clean?(v), get(), set(v), enter?() }, plain?: a line to click among rows with values,
 *   fixed?(): the value is only shown for now
 *   plus what choiceRow and rangeRow add
 * @param {{ name: string, wide?: boolean, sound?(name): void, focusOn(el): void, onRow?(row, el): void }} o wide: rows with values; line: beside each other
 */
export function createList(rows, { name, wide = false, line = false, sound, focusOn, onRow }) {
  const slab = h('i.slab');
  let last = null;
  const items = rows.map((row, i) => {
    const label = h('b', null, row.label);
    let el, refresh = () => {}, target = null; // target: what takes the focus, if not the row itself
    if (row.input) {
      const { max, hold, code, clean = (v) => v, get, set, enter } = row.input;
      target = h('input.row-input', { type: 'text', maxlength: max, spellcheck: 'false', autocomplete: 'off', autocapitalize: code ? 'characters' : 'off', placeholder: hold, 'aria-label': row.label,
        on: { input() { const v = clean(target.value); if (v !== target.value) target.value = v; set(v); }, change() { target.value = get(); } } });
      el = h(`label.row.is-typed${code ? '.is-code' : ''}`, null, label, target);
      refresh = () => { if (document.activeElement !== target) target.value = get(); };
      // Enter: on to the next row, or what the field is for.
      row.enter = target._submit = target._confirm = () => { target.value = get(); if (enter) enter(); else focusOn(items.slice(i + 1).concat(items).find((x) => !x.el.hidden).target); };
    } else if (row.cells) {
      const act = (change) => { change(); sound?.('click'); refresh(); onRow?.(row, el); };
      ({ el, refresh } = createPicks(row, (change) => { focusOn(el); act(change); }));
      el._lr = (dir) => act(() => row.pick(wrapStep(row.at(), dir, row.cells().length)));
      row.step = el._lr; // the foot says: change
      el._confirm = row.enter = row.extra ? () => act(row.extra.flip) : () => el._lr(1);
      row.hint = row.extra?.name ?? 'Next';
    } else if (row.step && row.text) {
      const value = h('em'), bar = row.drag && h('span.row-bar', null, h('i'));
      const more = row.more && h('button.row-more', { type: 'button', tabindex: '-1', on: { click: () => { focusOn(el); row.open(); } } }, row.more);
      more?.addEventListener('mousedown', (e) => e.preventDefault());
      const arrow = (text, dir) => {
        const b = h('button.row-arrow', { type: 'button', tabindex: '-1', 'aria-label': `${dir < 0 ? 'Previous' : 'Next'} ${row.label.toLowerCase()}`, on: { click: () => { focusOn(el); step(dir); } } }, text);
        b.addEventListener('mousedown', (e) => e.preventDefault()); // the row keeps the focus
        return b;
      };
      el = h('div.row', { tabindex: '0', role: row.range ? 'slider' : 'spinbutton', 'aria-label': row.label, 'aria-valuemin': row.range?.min, 'aria-valuemax': row.range?.max },
        label, h('span.row-value', null, arrow('‹', -1), bar, value, arrow('›', 1)), more);
      refresh = () => {
        el.classList.toggle('is-fixed', !!row.fixed?.());
        value.textContent = row.text();
        el.setAttribute('aria-valuetext', row.text());
        if (row.range) el.setAttribute('aria-valuenow', String(row.range.now()));
        bar?.style.setProperty('--part', row.part().toFixed(3));
      };
      const step = (dir) => { if (!row.fixed?.() && row.step(dir)) { sound?.('click'); refresh(); onRow?.(row, el); } };
      el._lr = step;
      if (more) { row.hint = row.more; row.enter = row.open; el._confirm = () => { if (!row.fixed?.()) row.open(); }; } else if (row.enter) el._confirm = () => step(1);
      if (bar) {
        const pull = (e) => { const box = bar.getBoundingClientRect(); if (row.drag((e.clientX - box.left) / box.width)) { refresh(); onRow?.(row, el); } };
        bar.addEventListener('pointerdown', (e) => { if (e.button) return; focusOn(el); bar.setPointerCapture(e.pointerId); pull(e); });
        bar.addEventListener('pointermove', (e) => { if (bar.hasPointerCapture(e.pointerId)) pull(e); });
      }
    } else {
      const picture = row.motif && h('canvas.row-motif', { width: 1, height: 1, 'aria-hidden': 'true' });
      el = h('button.row', { type: 'button', on: { click: () => row.enter?.() } }, picture, label);
      if (picture) refresh = () => drawMotif(picture, row.motif());
      if (row.step) el._lr = (dir) => row.step(dir);
    }
    if (row.go) el.classList.add('is-go');
    if (row.small) el.classList.add('is-small');
    if (row.plain) el.classList.add('is-plain');
    target ??= el;
    el.style.setProperty('--i', i);
    target._row = row;
    target._onFocus = () => {
      last = target;
      if (row.input) target.select(); // typing replaces what is there
      // In the list's own em, so the slab stays right when the window changes.
      const em = parseFloat(getComputedStyle(slab).fontSize) || 1;
      slab.style.transform = `translate(${el.offsetLeft / em}em, ${el.offsetTop / em}em)`;
      slab.style.height = `${el.offsetHeight / em}em`;
      slab.style.width = `${(el.offsetWidth + (wide || line ? 0 : label.offsetWidth * 0.12 + 3 * em)) / em}em`;
      slab.classList.toggle('is-go', !!row.go);
      onRow?.(row, target);
    };
    return { el, target, row, refresh };
  });
  return {
    el: h(`nav.menu-rows${wide ? '.is-wide' : ''}${line ? '.is-line' : ''}${rows.some((r) => r.cells) ? '.has-picks' : ''}${rows.some((r) => r.motif) ? '.has-motifs' : ''}`, { 'aria-label': name, style: `--n: ${rows.length}` }, slab, items.map((i) => i.el)),
    items: items.map((i) => i.target),
    /** Values and hidden rows as they are now. */
    refresh() { for (const i of items) { i.el.hidden = !!i.row.hidden?.(); i.refresh(); } },
    /** The first row, or with `back` the one it was left from. */
    first(back) { return back && last && !last.closest('[hidden]') ? last : items.find((i) => !i.el.hidden)?.target; },
  };
}
