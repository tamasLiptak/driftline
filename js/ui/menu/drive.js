// DRIFTLINE setup of a run: Drive, then car, track, time, weather, traffic and mode, each seen in the picture as soon as it
// changes. The car row opens the garage, the track row the list of all tracks; both come back here.
import { h } from '../dom.js';
import { createList, choiceRow, wrapStep } from './list.js';
import { createSign } from './sign.js';
import { createPortrait } from './portrait.js';
import { MODES } from './settings.js';
import { TIMES, WEATHERS, TIME_NAMES, WEATHER_NAMES, cleanConditions } from '../../world/conditions.js';

/** What a track is, its shape in a word, and its sentence. */
const TRACKS = {
  'kurogane-pass': ['Mountain pass', ' downhill', 'Drive down once, as fast and sideways as you can.'],
  'hagane-harbor': ['Harbor circuit', '', 'Wide and flat. The best place to learn drifting.'],
  'akagane-expressway': ['City expressway', ' ring', 'Drift through traffic for as long as you like.'],
};
const TIME_SAY = { morning: 'Low sun, long shadows.', noon: 'Bright, you see everything.', afternoon: 'Warm light.', dusk: 'Sunset, headlights on.', night: 'Dark, only lamps and headlights.' };
const WEATHER_SAY = { clear: 'Dry road, full grip.', cloudy: 'Dry road, full grip.', drizzle: 'Damp road, a little less grip.', rain: 'Wet road, much less grip.', storm: 'Wet road, lightning and thunder.' };
const TRAFFIC = [['none', 'None', 'Empty road, only you.'], ['low', 'Low', 'A few cars, long free stretches.'], ['medium', 'Medium', 'Cars all around. Close passes and drifts make a chain.'],
  ['high', 'High', 'Packed road. Squeeze through the gaps.']];

/** "3 laps", "1 run" or "Endless". */
export const roundsOf = (t) => (t.endless ? 'Endless' : t.kind === 'pass' ? '1 run' : `${t.laps ?? 3} laps`);
/** "Mountain pass, 4.9 km downhill". */
export const kindOf = (t) => { const [what, shape] = TRACKS[t.id] ?? [t.kind === 'pass' ? 'Mountain pass' : 'Circuit', '']; return `${what}, ${(t.lengthKm ?? 0).toFixed(1)} km${shape}`; };
const sayOf = (t) => TRACKS[t.id]?.[2] ?? t.blurb ?? '';

/**
 * The rows of a setup, the same for a run alone and for a room.
 * @param {{ picked: { carId, mode }, trackId(): string, held?(): a sentence why track, time, weather and traffic only show what is chosen (''  when they can
 *   change), shared?(): a sentence for whom and when they count, '' for a run alone, tracks: object[], carName(): string, conditions: { get(id), set(id, c) }, changeCar(dir): void, setTrack(id): void,
 *   savePicked(): void, traffic?: { get(): string, set(mode: string): void } of TRAFFICS, go(name): void, has: { garage: boolean }, changed(): void }} o
 */
export function setupRows(o) {
  const { picked, tracks } = o, track = () => tracks.find((t) => t.id === o.trackId()) ?? tracks[0], held = o.held ?? (() => '');
  /** A row about the place: in a room it belongs to everyone. */
  const place = (row) => { const { say } = row; return { ...row, about: 'track', fixed: () => !!held(), say: () => held() || [say.call(row), o.shared?.()].filter(Boolean).join(' ') }; };
  const now = () => cleanConditions(o.conditions?.get?.(track().id), track());
  const put = (patch) => { o.conditions?.set?.(track().id, cleanConditions({ ...now(), ...patch }, track())); o.changed(); };
  return [
    { label: 'Car', about: 'car', text: o.carName, say: () => (o.has.garage ? 'The car you drive. Paint, wheels and parts are in the garage.' : 'The car you drive.'), step(dir) { return o.changeCar(dir); },
      ...(o.has.garage ? { more: 'Garage', open: () => o.go('garage-car') } : {}) },
    place({ label: 'Track', text: () => track().name, say: () => sayOf(track()),
      step(dir) { if (tracks.length < 2) return false; o.setTrack(tracks[wrapStep(tracks.indexOf(track()), dir, tracks.length)].id); return true; },
      ...(tracks.length > 1 ? { more: 'See all', open: () => o.go('track') } : {}) }),
    place(choiceRow({ label: 'Time', values: TIMES.map((v) => [v, TIME_NAMES[v], TIME_SAY[v]]), get: () => now().time, set: (time) => put({ time }) })),
    place(choiceRow({ label: 'Weather', values: WEATHERS.map((v) => [v, WEATHER_NAMES[v], WEATHER_SAY[v]]), get: () => now().weather, set: (weather) => put({ weather }) })),
    o.traffic && place(choiceRow({ label: 'Traffic', values: TRAFFIC, get: o.traffic.get, set: o.traffic.set, hidden: () => !track().endless })),
    choiceRow({ label: 'Mode', about: 'car', values: MODES, get: () => picked.mode, set(v) { picked.mode = v; o.savePicked(); } }),
  ].filter(Boolean);
}

/**
 * The screens 'drive' (setup of a run alone) and 'track' (all tracks).
 * @param {object} o as setupRows, and { start(): void, back(): void, carSign(): { name, line }, car(): { id, build }, photo?: see portrait.js, best(track): string, sound, focusOn, onRow }
 */
export function createDrive(o) {
  const { tracks } = o, track = () => tracks.find((t) => t.id === o.trackId()) ?? tracks[0];
  const base = { sound: o.sound, focusOn: o.focusOn };
  let about = 'car';
  const sign = createSign(), portrait = createPortrait(o.photo);
  const refresh = () => {
    list.refresh();
    const t = track(), c = o.carSign();
    if (about === 'track') sign.set(t.name, `${kindOf(t)}, ${roundsOf(t).toLowerCase()}`, o.best(t)); else sign.set(c.name, c.line);
    const mine = o.car(); portrait.set(mine.id, mine.build);
    page.classList.toggle('is-place', about === 'track'); // the car alone, or the place with the car in it
  };
  const list = createList([
    { label: 'Drive', go: true, about: 'car', say: () => `Start now, alone, on ${track().name}.`, enter: o.start, hint: 'Start' },
    ...setupRows({ ...o, changed() { o.changed(); refresh(); } }),
  ], { ...base, name: 'Drive', wide: true, onRow(row, el) { about = row.about ?? 'car'; refresh(); o.onRow(row, el); } });

  const page = h('section.page.page-drive', { 'aria-label': 'Drive' }, h('h2.page-title', null, 'Drive'), list.el, h('div.people.is-1', null, h('figure', null, portrait.el)), sign.el);

  const place = createSign();
  const choose = (t) => { if (o.trackId() !== t.id) o.setTrack(t.id); place.set(roundsOf(t), kindOf(t), o.best(t)); };
  const all = createList(tracks.map((t) => ({ label: t.name, say: sayOf(t), track: t, enter: o.back, hint: 'OK' })),
    { ...base, name: 'Tracks', onRow(row, el) { choose(row.track); o.onRow(row, el); } });

  return {
    drive: {
      el: page,
      rows: () => list.items.map((i) => [i]),
      first: (back) => list.first(back),
      enter() { refresh(); o.changed(); },
      refresh,
    },
    track: {
      el: h('section.page', { 'aria-label': 'Track' }, h('h2.page-title', null, 'Track'), all.el, place.el),
      rows: () => all.items.map((i) => [i]),
      first: () => all.items.find((i) => i._row.track.id === o.trackId()) ?? all.items[0],
      enter() { o.changed(); },
    },
  };
}
