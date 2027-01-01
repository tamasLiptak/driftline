// DRIFTLINE main menu: Drive, Online, Garage, Settings over the chosen car. Left and right take another car.
import { h } from '../dom.js';
import { createList } from './list.js';
import { createSign } from './sign.js';

/**
 * @param {{ go: Record<string, Function>, has: Record<string, boolean>, sentence(): string, room(): { code, players, max }|null, plate(): { name: string, line: string },
 *   changeCar(dir): void, notice?: { get(), close() }, onShot?(name): void, sound, focusOn, onRow }} o
 *   sentence: what Drive would start; onShot: the picture behind the menu that belongs to the row
 */
export function createHome(o) {
  const change = (dir) => { o.changeCar(dir); refreshPlate(); return true; };
  const row = (key, label, shot, say) => ({ label, shot, say, enter: o.go[key], step: change, hint: 'OK' });
  const rows = [
    row('drive', 'Drive', 'drive', o.sentence),
    o.has.online && row('online', 'Online', 'online', () => { const r = o.room(); return r ? `Back to your room ${r.code}` : 'Drive with up to 7 friends'; }),
    o.has.garage && row('garage', 'Garage', 'garage', 'Choose a car, change paint and parts'),
    row('settings', 'Settings', 'settings', 'Driving, picture, sound, controls'),
  ].filter(Boolean);
  const list = createList(rows, { name: 'Main menu', sound: o.sound, focusOn: o.focusOn, onRow(r, el) { o.onShot?.(r.shot); o.onRow(r, el); } });

  const sign = createSign({ change(dir) { change(dir); o.onRow(); }, previous: 'Previous car', next: 'Next car' });
  function refreshPlate() { const p = o.plate(); sign.set(p.name, p.line); }

  const crew = h('p.crew', { hidden: true });
  function refreshRoom() { const r = o.room(); crew.hidden = !r; if (r) crew.replaceChildren(h('b', null, r.code), ` Room with ${r.players.length} of ${r.max} drivers`); }

  // A note (o.notice), gone once it is closed.
  const noticeTitle = h('strong'), noticeText = h('p');
  const noticeClose = h('button.notice-close', { type: 'button', on: { click: () => { o.notice?.close(); o.sound('click'); refreshNotice(); o.focusOn(list.first()); } } }, 'Got it');
  noticeClose._onFocus = () => o.onRow({ enter() {}, hint: 'OK' });
  const notice = h('aside.notice', { hidden: true, role: 'note' }, noticeTitle, noticeText, noticeClose);
  function refreshNotice() {
    const n = o.notice?.get() ?? null;
    notice.hidden = !n;
    if (n) { noticeTitle.textContent = n.title; noticeText.textContent = n.text; }
  }

  return {
    el: h('section.page.page-home', { 'aria-label': 'Main menu' }, h('h2.page-title', null, 'DRIFTLINE'), list.el, sign.el, crew, notice),
    rows: () => [[noticeClose], ...list.items.map((i) => [i])],
    first: (back) => list.first(back),
    /** The sign of the car: { name, line }. */
    plate: o.plate,
    enter() { list.refresh(); refreshPlate(); refreshNotice(); refreshRoom(); },
  };
}
