// DRIFTLINE pause: the run stands still behind a short list. In a room it also leads back to the room page, and the host starts a race here.
import { h } from '../dom.js';
import { createList } from './list.js';
import { createSign } from './sign.js';

/** Small line of the sign: the room one is in, so that a friend can be told. */
export const roomLine = (room) => (room ? `Room ${room.code}, ${room.players.length} of ${room.max} drivers` : '');

/**
 * @param {{ resume(): void, restart(): void, setup(): void, settings(): void, quit(): void, room(): object|null, race(): 'start'|'end'|null, toggleRace(): void,
 *   park(): void, leave(): void, sound, focusOn, onRow }} o room: as o.online.room() in the run of a room, else null; setup: end the run and choose another one
 */
export function createPause(o) {
  let info = {};
  const alone = () => !!o.room(), together = () => !o.room();
  const list = createList([
    { label: 'Resume', go: true, say: () => `Back to ${info.trackName ?? 'the road'}.`, enter: o.resume, hint: 'Resume' },
    { label: 'Start race', say: 'Everyone who drives goes on the grid.', enter: o.toggleRace, hint: 'Start', hidden: () => o.race() !== 'start' },
    { label: 'End race', say: 'The race is over for everyone.', enter: o.toggleRace, hint: 'End', hidden: () => o.race() !== 'end' },
    { label: 'Restart', say: 'Back to the start of the track.', enter: o.restart, hint: 'Restart' },
    { label: 'Car and track', say: 'End this run and choose another one.', enter: o.setup, hint: 'OK', hidden: alone },
    { label: 'Back to room', say: 'Change car or track. The others go on.', enter: o.park, hint: 'OK', hidden: together },
    { label: 'Settings', say: 'Driving, picture, sound, controls.', enter: o.settings, hint: 'OK' },
    { label: 'Leave room', say: 'To the main menu. The others stay.', enter: o.leave, hint: 'Leave', hidden: together },
    { label: 'Main menu', say: 'End this run.', enter: o.quit, hint: 'OK', hidden: alone },
  ], { name: 'Paused', sound: o.sound, focusOn: o.focusOn, onRow: o.onRow });
  const sign = createSign();
  function refresh() {
    list.refresh();
    sign.set(info.trackName ?? '', [info.carName, info.mode && (info.mode === 'sim' ? 'sim' : 'arcade')].filter(Boolean).join(', '), roomLine(o.room()));
  }
  return {
    el: h('section.page.page-pause', { 'aria-label': 'Paused' }, h('h2.page-title', null, 'Paused'), list.el, sign.el),
    rows: () => list.items.map((i) => [i]),
    first: (back) => list.first(back),
    back: o.resume,
    enter: refresh, refresh,
    /** @param {{ trackName, mode, carName }} i the run that stands still */
    set(i) { info = i ?? {}; },
  };
}
