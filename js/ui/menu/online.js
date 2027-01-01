// DRIFTLINE online: New room or Join, then the room itself. The room page is the setup of a run (js/ui/menu/drive.js) with the cars
// of everyone in the room beside it. Going back to the main menu, the garage or the tracks does not leave the room.
import { h } from '../dom.js';
import { createList } from './list.js';
import { createSign } from './sign.js';
import { kindOf } from './drive.js';
import { createPortrait } from './portrait.js';
import { TIME_NAMES, WEATHER_NAMES } from '../../world/conditions.js';

// --- pure helpers, tested in tests/online-ui.test.mjs --------------------------------------------
const NAME_MAX = 16;
/** Nickname as the server takes it: control characters out, spaces collapsed, trimmed, 16 characters at most. */
export function cleanNickname(s) {
  return String(s ?? '').replace(/\s+/g, ' ').replace(/[\u0000-\u001f\u007f-\u009f]/g, '').trim().slice(0, NAME_MAX).trim();
}
/** Room code while typing: letters only, upper case, 5 at most. */
export function cleanRoomCode(s) {
  return String(s ?? '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 5);
}
/** A complete room code: exactly 5 letters A-Z. */
export const isRoomCode = (s) => typeof s === 'string' && /^[A-Z]{5}$/.test(s);
/** Default nickname for a player who never typed one (a gamepad without keyboard), e.g. "Driver 42". */
export const defaultNickname = (random = Math.random) => `Driver ${10 + Math.floor(Math.min(0.999999, Math.max(0, random())) * 90)}`;

/** Why the setup of a room cannot be changed now, as a sentence; '' when it can. room: as o.online.room(). */
export function setupHeld(room) {
  if (!room) return '';
  const host = room.players.find((p) => p.host);
  if (!host?.me) return `${host?.name ?? 'The host'} chooses this for the room.`;
  return room.race ? 'A race is on. You can change this after it.' : room.changing ? 'Everyone is changing right now.' : '';
}
const driving = (room) => room?.players.filter((p) => !p.me && p.drives) ?? [];
/** For whom a change of track, time, weather or traffic counts, and when; '' outside a room. */
export const setupFor = (room) => (!room ? '' : driving(room).length ? 'Everyone changes when you press Drive.' : 'For everyone in the room.');
/** What Drive does in the room as it is now. */
export function driveSay(room, trackName) {
  const others = driving(room).map((p) => p.name), n = others.length;
  if (!n) return 'Start any time. Friends can come later.';
  if (!room.draft) return 'You start next to the others.';
  return `${n === 1 ? others[0] : n === 2 ? others.join(' and ') : `${others[0]} and ${n - 1} others`} will change with you to ${trackName(room.track)}, ${TIME_NAMES[room.time].toLowerCase()}, ${WEATHER_NAMES[room.weather].toLowerCase()}.`;
}
/** "Room code, 6 places free". */
export function placesText({ players, max }) {
  const free = max - players.length;
  return free <= 0 ? 'Room is full' : `Room code, ${free} ${free === 1 ? 'place' : 'places'} free`;
}
/** What to tell about something that happened in the room, '' for nothing. */
export function roomNews({ type, name }, room, trackName) {
  if (type === 'joined') return `${name} is here`;
  if (type === 'left') return `${name} left`;
  if (type === 'drive') return `${name} starts driving`;
  if (type === 'park') return `${name} is back in the room`;
  const host = room?.players.find((p) => p.host);
  if (type === 'host') return host?.me ? 'You are the host now' : `${host?.name ?? '?'} is the host now`;
  if (type === 'setup' && host && !host.me) return `${host.name} chose ${trackName(room.track)}, ${TIME_NAMES[room.time].toLowerCase()}, ${WEATHER_NAMES[room.weather].toLowerCase()}`;
  return '';
}

/**
 * The screens 'online', 'join' and 'room'.
 * @param {object} o online: see js/ui/menu.js; carName(id), trackOf(id), rows: the setup (setupRows), onSetup(fn): fn runs when a value of it
 *   changes, open(name): the screen `name` with only the main menu behind it, shown(name): is this screen open?, close(), note(text, error), sound, focusOn, onRow
 */
export function createOnline(o) {
  const { online } = o, base = { sound: o.sound, focusOn: o.focusOn, onRow: o.onRow };
  let name = '', code = '', busy = '', asked = 0, linked = false; // busy: what is going on; asked: an answer to an older question belongs to no one
  const readName = () => { name ||= cleanNickname(online.name?.()) || defaultNickname(); return name; };

  async function ask(text, what) {
    if (busy || online.room()) return;
    const mine = ++asked;
    online.setName?.(readName());
    busy = text; o.sound('click'); o.note(''); o.onRow();
    try {
      await what();
      if (mine !== asked) { online.cancel?.(); return; } // backed out meanwhile
      busy = ''; o.open('room');
    } catch (e) {
      if (mine !== asked) return;
      busy = ''; o.note(e?.message || 'Server not reachable', true);
    }
    o.onRow();
  }
  /** Back: whatever is still being asked for is not wanted any more. */
  function giveUp() { if (!busy) return; asked++; busy = ''; online.cancel?.(); }
  const create = () => ask('Opening your room', () => online.create({ name }));
  function join() {
    if (!isRoomCode(code)) { o.note('The code has 5 letters', true); o.focusOn(codes.items[0]); return; }
    ask(`Looking for room ${code}`, () => online.join({ name, code }));
  }
  const say = (text) => () => busy || text;
  const nameRow = (more) => ({ label: 'Name', say: 'Your friends see this name.', hint: 'OK', input: { max: NAME_MAX, hold: 'Your name', get: readName, set(v) { name = cleanNickname(v); if (name) online.setName?.(name); } }, ...more });

  const start = createList([
    { label: 'New room', say: say('Opens at once. Car, track, time and weather you choose inside.'), enter: create, hint: 'Open' },
    { label: 'Join', say: say('Type in the code from a friend.'), enter: () => o.go('join'), hint: 'OK' },
    nameRow(),
  ], { ...base, name: 'Online' });
  const codes = createList([
    { label: 'Code', say: 'Your friend sees the code in their room.', hint: 'Join', input: { hold: 'ABCDE', code: true, clean: cleanRoomCode, get: () => code, set(v) { code = v; o.note(''); }, enter: join } },
    nameRow({ hidden: () => !linked }), // who comes by a link has never seen the page before
    { label: 'Join', go: true, say: () => busy || `You bring your ${o.carName()}.`, enter: join, hint: 'Join' },
  ], { ...base, name: 'Join' });

  // The room.
  const title = h('h2.page-title'), big = h('b'), places = h('span'), people = h('div.people'), sign = createSign();
  function copy() {
    const { link } = online.room() ?? {};
    if (!link) return;
    o.sound('click');
    const old = () => { // without the right to the clipboard: the old way, else the link to read
      const field = h('textarea', { readonly: '' }); field.value = link; list.el.append(field); field.select();
      let ok = false;
      try { ok = document.execCommand('copy'); } catch { /* not allowed either */ }
      field.remove(); o.focusOn(list.items[copyAt]);
      o.note(ok ? 'Link copied' : link);
    };
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(link).then(() => o.note('Link copied'), old); else old();
  }
  const rows = [
    { label: 'Drive', go: true, say: () => driveSay(online.room(), (id) => o.trackOf(id)?.name ?? ''), enter() { o.close(); online.drive(); }, hint: 'Start' },
    ...o.rows,
    { label: 'Copy link', plain: true, say: 'Your friends click it and are in your room.', enter: copy, hint: 'Copy' },
    { label: 'Leave', plain: true, say: 'Leave the room and drive alone again.', enter() { o.sound('click'); online.cancel(); o.open('online'); }, hint: 'Leave' },
  ], copyAt = rows.length - 2;
  // On a row about the place the cars make way for its picture. Another track brings its own time and weather.
  const list = createList(rows, { ...base, name: 'Room', wide: true, onRow(row, el) { room.classList.toggle('is-place', row.about === 'track'); list.refresh(); place(); o.onRow(row, el); } });
  const room = h('section.page.page-drive.page-room', { 'aria-label': 'Room' }, title, list.el, h('div.room-sign', null, big, places), people, sign.el);
  function place() { const t = o.trackOf(online.room()?.track); if (t) sign.set(t.name, kindOf(t)); }
  const cards = new Map();
  function card(p) {
    if (!cards.has(p.id)) { const photo = createPortrait(o.photo), who = h('strong'), car = h('span'); cards.set(p.id, { el: h('figure', null, photo.el, h('figcaption', null, who, car)), photo, who, car }); }
    const c = cards.get(p.id);
    c.who.textContent = p.me ? 'You' : p.name;
    c.car.textContent = `${o.carName(p.car)}${p.host ? ', host' : ''}${p.drives ? ', driving' : ''}`;
    c.el.classList.toggle('is-driving', p.drives);
    c.photo.set(p.car, p.look);
    return c.el;
  }
  function refresh() {
    const now = online.room();
    if (!now) return;
    const host = now.players.find((p) => p.host);
    title.textContent = host?.me === false ? `${host.name}'s room` : 'Your room';
    big.textContent = now.code; places.textContent = placesText(now);
    for (const id of cards.keys()) if (!now.players.some((p) => p.id === id)) cards.delete(id);
    const n = now.players.length;
    people.className = `people is-${n < 2 ? 1 : n < 5 ? 2 : 3}`;
    const els = [...now.players].sort((a, b) => b.me - a.me).map(card);
    if (els.length !== people.children.length || els.some((e, i) => e !== people.children[i])) people.replaceChildren(...els);
    list.refresh(); place();
  }
  o.onSetup(refresh);

  const page = (label, l, more) => ({ rows: () => l.items.map((i) => [i]), first: (back) => l.first(back), enter: () => l.refresh(), el: h('section.page', { 'aria-label': label }, h('h2.page-title', null, label), l.el), ...more });
  return {
    /** Something happened in the room. */
    refresh,
    /** From a link: the code is there already. */
    setCode(c) { code = c; linked = true; },
    screens: {
      online: page('Online', start, { leave: giveUp }),
      join: page('Join', codes, { leave: giveUp, first: (back) => (isRoomCode(code) && !back ? codes.items.at(-1) : codes.first(back)) }),
      room: { rows: () => list.items.map((i) => [i]), first: (back) => list.first(back), enter: refresh, el: room },
    },
  };
}
