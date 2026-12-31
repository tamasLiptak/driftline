// DRIFTLINE menu: title, track choice, car choice, garage, settings, controls, pause and result.
// One overlay over the live 3D background. While visible it takes every key press before the
// game sees it and polls the gamepad itself. Arrow keys / D-pad / left stick move the focus,
// Enter / A confirms, Esc / B goes one screen back. The mouse hovers and clicks.
// Look (docs/superpowers/specs/2026-12-17-ui-redesign-design.md): a dark panel on the left with
// names and values, big square tiles at the bottom, one line of key hints at the bottom edge.
import { h, formatCentis, toCentis, formatInt } from './dom.js';
import { gradeTone } from './hud.js';
import { TIMES, WEATHERS, TIME_NAMES, WEATHER_NAMES, roadOf, cleanConditions } from '../world/conditions.js';
import { PAINTS, FINISHES, FINISH_NAMES, WHEELS, WHEEL_NAMES, WHEEL_COLORS, INTAKES, SUSPENSIONS, TIRES, PART_NAMES, BODY_NAMES, bodyParts, defaultBuild } from '../car/build.js';

const PS_PER_KW = 1.35962; // metric horsepower

const CAR_INFO = {
  kaido86: { tag: 'Lightweight coupe', line: 'Light and forgiving. Easy to catch, happy at high revs.' },
  brawlerV8: { tag: 'Big-block muscle', line: 'Heavy with huge torque. Big, slow angles and lots of smoke.' },
  raijinGt: { tag: 'Straight-six coupe', line: 'Planted and quick. Turns in sharp and holds long, steady drifts.' },
  valkor: { tag: 'Twin-turbo coupe', line: 'Wide, fast and full of grip. Push it hard, then it slides with authority.' },
};
// Bars are drawn against fixed scales, so the cars compare at a glance.
const STATS = [
  ['Power', (s) => s.powerKw / 360, (s) => `${Math.round(s.powerKw * PS_PER_KW)} hp`],
  ['Weight', (s) => s.mass / 1900, (s) => `${s.mass.toLocaleString('en-US')} kg`],
  ['Drift ease', (s) => s.driftEase ?? 0.5, (s) => `${Math.round((s.driftEase ?? 0.5) * 10)}/10`],
];
const MODES = [
  ['arcade', 'Arcade', 'Helps you counter-steer and catches most spins.'],
  ['sim', 'Sim', 'Less help and less grip in the wet. Spins are on you.'],
];
const GEARBOXES = [
  ['auto', 'Automatic', 'Shifts for you.'],
  ['manual', 'Manual', 'You shift with E and Q, or RB and LB.'],
];
const GRAPHICS = [
  ['low', 'Low', 'Lightest on the graphics card. Plain picture, less roadside detail.'],
  ['medium', 'Medium', 'Adds glowing lights, soft smoke, motion blur and surroundings in the paint.'],
  ['high', 'High', 'Adds light in the air, headlight shadows, contact shadows and mirrors on wet roads.'],
  ['ultra', 'Ultra', 'Finest light, reflections and forest. For strong graphics cards.'],
];
const ROAD_NAMES = { dry: 'Dry', damp: 'Damp', wet: 'Wet' };

/** "Dusk · Storm": time and weather in words; an unknown part is left out. */
export function conditionsLabel(c) {
  return [TIME_NAMES[c?.time], WEATHER_NAMES[c?.weather]].filter(Boolean).join(' · ');
}

/** The next (dir 1) or previous (dir -1) entry of a list, wrapping; an unknown value starts at the first. */
export function stepChoice(list, value, dir) {
  const i = list.indexOf(value);
  if (i < 0) return list[0];
  return list[(i + dir + list.length) % list.length];
}
const CONTROLS = [
  ['Throttle', ['W', '↑'], 'RT'],
  ['Brake, reverse', ['S', '↓'], 'LT'],
  ['Steer', ['A D', '← →'], 'Left stick'],
  ['Handbrake', ['Space'], 'A'],
  ['Boost', ['Shift', 'F'], 'X'],
  ['Shift up, down', ['E', 'Q'], 'RB, LB'],
  ['Camera', ['V'], 'D-pad up'],
  ['Look around', ['Mouse'], 'Right stick'],
  ['Look back (hold)', ['C'], 'Right stick press'],
  ['Flash the headlights (hold)', ['H'], 'D-pad down'],
  ['Turn signals left, right', ['J', 'L'], 'LB, RB (automatic only)'],
  ['Hazard lights', ['K'], 'LB + RB (automatic only)'],
  ['Radio on, off', ['R'], 'D-pad left'],
  ['Radio: next song', ['N'], 'D-pad right'],
  ['Reset car', ['Backspace'], 'B'],
  ['Restart', ['T'], 'Y'],
  ['Switch car at a pump', ['Enter'], 'D-pad down'],
  ['Pause', ['Esc', 'P'], 'Start'],
  ['Menus: back', ['Esc'], 'B'],
];

const PAD = { confirm: 0, back: 1, y: 3, lb: 4, rb: 5, start: 9, up: 12, down: 13, left: 14, right: 15 };

// Garage: three tabs, each a short list of rows. Left and right change a row's value at once.
// `part` is where the turntable camera looks while the row has the focus (o.garage.focus).
// `values` is a list, or a function of the car id for choices that differ per car (body parts).
const onOff = (v) => (v ? 'On' : 'Off');
const indexes = (n) => Array.from({ length: n }, (_, i) => i);
const GARAGE_TABS = [
  { id: 'paint', name: 'Paint', icon: 'paint', rows: [
    { key: 'paint', label: 'Colour', part: 'paint', values: indexes(PAINTS.length), name: (v) => PAINTS[v]?.name ?? '', hex: (v) => PAINTS[v]?.hex },
    { key: 'finish', label: 'Finish', part: 'paint', values: [...FINISHES], name: (v) => FINISH_NAMES[v] ?? v },
    { key: 'livery', label: 'Livery', part: 'paint', values: [false, true], name: onOff },
  ] },
  { id: 'wheels', name: 'Wheels', icon: 'wheel', rows: [
    { key: 'wheel', label: 'Design', part: 'wheel', values: [...WHEELS], name: (v) => WHEEL_NAMES[v] ?? String(v) },
    { key: 'wheelColor', label: 'Finish', part: 'wheel', values: indexes(WHEEL_COLORS.length), name: (v) => WHEEL_COLORS[v]?.name ?? '',
      hex: (v) => WHEEL_COLORS[v]?.hex, hide: (b) => b.wheel === 'stock' },
  ] },
  { id: 'body', name: 'Body', icon: 'body', rows: [
    { key: 'wing', label: 'Wing', part: 'rear', values: (id) => bodyParts('wing', id), name: (v) => BODY_NAMES.wing[v] ?? v },
    { key: 'front', label: 'Front', part: 'front', values: (id) => bodyParts('front', id), name: (v) => BODY_NAMES.front[v] ?? v },
    { key: 'bonnet', label: 'Bonnet', part: 'bonnet', values: (id) => bodyParts('bonnet', id), name: (v) => BODY_NAMES.bonnet[v] ?? v },
    { key: 'exhaust', label: 'Exhaust', part: 'exhaust', values: (id) => bodyParts('exhaust', id), name: (v) => BODY_NAMES.exhaust[v] ?? v },
    { key: 'carbonWing', label: 'Carbon wing', part: 'rear', values: [false, true], name: onOff },
    { key: 'carbonFront', label: 'Carbon front', part: 'front', values: [false, true], name: onOff },
    { key: 'carbonBonnet', label: 'Carbon bonnet', part: 'bonnet', values: [false, true], name: onOff },
  ] },
  { id: 'parts', name: 'Parts', icon: 'parts', rows: [
    { key: 'turbo', label: 'Turbo', part: 'engine', values: [false, true], name: (v) => PART_NAMES.turbo[String(v)] },
    { key: 'intake', label: 'Intake', part: 'engine', values: [...INTAKES], name: (v) => PART_NAMES.intake[v] ?? v },
    { key: 'suspension', label: 'Suspension', part: 'suspension', values: [...SUSPENSIONS], name: (v) => PART_NAMES.suspension[v] ?? v },
    { key: 'tires', label: 'Tires', part: 'wheel', values: [...TIRES], name: (v) => PART_NAMES.tires[v] ?? v },
  ] },
];
const STICK = 0.55;                 // stick deflection that counts as a direction
const REPEAT_FIRST = 0.38, REPEAT_NEXT = 0.11; // s, held direction on the pad

const SVG = 'http://www.w3.org/2000/svg';
function svg(tag, attrs, ...children) {
  const el = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  el.append(...children);
  return el;
}

// Tile icons: own simple line drawings on a 48 x 48 grid, drawn in currentColor.
const spokes = Array.from({ length: 5 }, (_, i) => {
  const a = (i / 5) * Math.PI * 2 - Math.PI / 2, c = Math.cos(a), s = Math.sin(a);
  return `M${(24 + 5 * c).toFixed(2)} ${(24 + 5 * s).toFixed(2)}L${(24 + 14 * c).toFixed(2)} ${(24 + 14 * s).toFixed(2)}`;
}).join('');
const ICONS = {
  // Two lanes and a car between them.
  traffic: [['path', { d: 'M12 41 19 7M36 41 29 7' }], ['path', { d: 'M24 7v5M24 17v5' }], ['path', { d: 'M18.5 39v-7l2-5h7l2 5v7z' }], ['path', { d: 'M18.5 32.5h11' }]],
  race: [['path', { d: 'M13 42V7' }], ['path', { d: 'M13 9h24l-5 7 5 7H13' }]],
  garage: [
    ['path', { d: 'M9.5 31H5v-5.4c0-1.2.8-2.2 2-2.4l7.6-1.4 6-6.3h11l7.1 6.5 4.3 1c1.2.3 2 1.3 2 2.5V31h-3.5M19.5 31h11' }],
    ['circle', { cx: 14.5, cy: 31, r: 4.5 }], ['circle', { cx: 35, cy: 31, r: 4.5 }]],
  settings: [
    ['path', { d: 'M8 14h32M8 24h32M8 34h32' }],
    ['circle', { cx: 18, cy: 14, r: 3.6, class: 'icon-fill' }], ['circle', { cx: 31, cy: 24, r: 3.6, class: 'icon-fill' }],
    ['circle', { cx: 14, cy: 34, r: 3.6, class: 'icon-fill' }]],
  controls: [
    ['path', { d: 'M16 15h16c5.5 0 8.5 3.5 9.7 8.5l2.1 9c.9 4-3.2 6.4-6.1 3.6L33 31.5H15l-4.7 4.6c-2.9 2.8-7-.4-6.1-3.6l2.1-9C7.5 18.5 10.5 15 16 15z' }],
    ['path', { d: 'M14 20.5v7M10.5 24h7' }],
    ['circle', { cx: 32, cy: 21.5, r: 1.7, class: 'icon-fill' }], ['circle', { cx: 35.8, cy: 25.5, r: 1.7, class: 'icon-fill' }]],
  paint: [['path', { d: 'M24 6c6.5 9.5 12.5 15.5 12.5 23a12.5 12.5 0 0 1-25 0C11.5 21.5 17.5 15.5 24 6z' }], ['path', { d: 'M18.5 30.5a5.5 5.5 0 0 0 5.5 5.5' }]],
  wheel: [['circle', { cx: 24, cy: 24, r: 16 }], ['circle', { cx: 24, cy: 24, r: 5 }], ['path', { d: spokes }]],
  body: [['path', { d: 'M9.5 33H5v-5c0-1.2.8-2.1 2-2.3l7.4-1.5 5.6-6.2h10.4l6.6 6.4 4 1c1.2.3 2 1.3 2 2.5V33h-3.5M19.5 33h11' }],
    ['circle', { cx: 14.5, cy: 33, r: 4.2 }], ['circle', { cx: 35, cy: 33, r: 4.2 }], ['path', { d: 'M33 11h11M38 11v7' }]],
  parts: [['path', { d: 'M14 8h20v15H14z' }], ['path', { d: 'M14 13h20M14 17h20' }], ['path', { d: 'M24 23v7' }], ['circle', { cx: 24, cy: 35, r: 5 }]],
  // A signal: a dot with two arcs on each side.
  online: [['circle', { cx: 24, cy: 24, r: 3.4, class: 'icon-fill' }],
    ['path', { d: 'M17 17a10 10 0 0 0 0 14M31 17a10 10 0 0 1 0 14M11.5 11.5a17.5 17.5 0 0 0 0 25M36.5 11.5a17.5 17.5 0 0 1 0 25' }]],
  create: [['path', { d: 'M24 11v26M11 24h26' }], ['path', { d: 'M8 8h32v32H8z' }]],
  join: [['path', { d: 'M24 8h14v32H24' }], ['path', { d: 'M7 24h22M22 17l7 7-7 7' }]],
};

// --- online helpers (pure, tested in tests/online-ui.test.mjs) -----------------------------------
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
/**
 * Back from the Online screen: drop the room? Yes while a create/join is still running, and for a room that
 * was made but is not being driven (no active session). A running session is never dropped from here.
 */
export const dropRoomOnBack = ({ busy, room, active }) => !!busy || (!!room && !active);
const icon = (name) => svg('svg', { viewBox: '0 0 48 48', class: `icon icon-${name}`, 'aria-hidden': 'true' },
  ...(ICONS[name] ?? []).map(([tag, attrs]) => svg(tag, attrs)));

const formatTime = (s) => formatCentis(toCentis(s));

/** Track outline as an SVG, north up like the minimap. */
function outlineSvg(track) {
  const pts = track.outline ?? [];
  const box = svg('svg', { viewBox: '0 0 160 100', class: 'track-shape', 'aria-hidden': 'true' });
  if (pts.length < 2) return box;
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const [x, z] of pts) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z); }
  const pad = 10, k = Math.min((160 - 2 * pad) / (maxX - minX || 1), (100 - 2 * pad) / (maxZ - minZ || 1));
  const ox = (160 - (maxX - minX) * k) / 2, oz = (100 - (maxZ - minZ) * k) / 2;
  const at = ([x, z]) => [ox + (x - minX) * k, oz + (z - minZ) * k];
  const closed = track.kind !== 'pass';
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${at(p).map((v) => v.toFixed(1)).join(' ')}`).join('') + (closed ? 'Z' : '');
  const [sx, sz] = at(pts[0]);
  const [fx, fz] = at(pts[pts.length - 1]);
  box.append(
    svg('path', { d, class: 'track-line' }),
    svg('circle', { cx: sx, cy: sz, r: 3.6, class: 'track-start' }),
  );
  if (!closed) box.append(svg('rect', { x: fx - 3.4, y: fz - 3.4, width: 6.8, height: 6.8, class: 'track-finish' }));
  return box;
}

/**
 * @param {HTMLElement} root
 * @param {object} o see CONTRACT.md "Menu". Extra, optional: conditions = { get(trackId) -> {time, weather},
 *   set(trackId, c) } for the Time and Weather rows of the tracks screen, onCar(carId) while the car or garage screen
 *   shows a car, onSound(name) for menu clicks, garage = { get(carId), set(carId, build, changed),
 *   stats(carId, build), recordClass(build), focus?(part) } for the garage screen (no garage without it),
 *   view.lookSpeed() -> 0.2..3 and view.onLookSpeed(v) for the Look around sensitivity row (hidden without onLookSpeed);
 *   view.volume() -> 0..1 and view.onVolume(v) for the Volume row (hidden without onVolume);
 *   view.music() -> 0..1 and view.onMusic(v) for the Music row (0 = off, hidden without onMusic);
 *   view.ghost() -> boolean and view.onGhost(on) for the Ghost toggle (hidden without onGhost);
 *   view.hud() -> { map, gauge } (0.8..1.5) and view.onHud({ map?, gauge? }) for the HUD size rows (hidden without onHud);
 *   online = { name() -> string, setName(n), create({ name, trackId, traffic }) -> Promise<{ code, link }>,
 *   join({ name, code }) -> Promise<{ code, trackId }>, drive(), active() -> boolean, leave(), cancel?(),
 *   race?() -> 'start'|'end'|null, toggleRace?() } (pause item "Start race" / "End race", null hides it) for the
 *   Online tile and screen and the pause item "Leave room" (no Online tile without it). create and join
 *   reject with Error(message); the message shows in the panel. leave() leaves the room and shows the title
 *   (pause → Leave room); cancel() leaves the room without any navigation (Back on the Online screen with a
 *   room not being driven or a create/join running, and a create/join answered after Back).
 */
export function createMenu(root, o) {
  const tracks = o.tracks ?? [];
  const cars = Object.values(o.cars ?? {});
  const view = o.view ?? {};
  const saved = o.save?.get?.() ?? {};
  const picked = {
    trackId: tracks.some((t) => t.id === saved.trackId) ? saved.trackId : tracks[0]?.id,
    carId: cars.some((c) => c.id === saved.carId) ? saved.carId : cars[0]?.id,
    mode: saved.mode === 'sim' ? 'sim' : 'arcade',
    manual: !!saved.manual,
  };
  const trackOf = (id) => tracks.find((t) => t.id === id) ?? tracks[0];
  const carOf = (id) => cars.find((c) => c.id === id) ?? cars[0];
  const sound = (name) => o.onSound?.(name);
  const garage = o.garage ?? null;

  let visible = false;
  let current = null;     // screen name
  let stack = [];         // screens to go back through
  let result = null;

  // --- building blocks ------------------------------------------------------------------------
  const button = (cls, text, click, attrs = {}) => h(`button.${cls}`, { type: 'button', ...attrs, on: { click } }, text);
  /** A big square tile: icon (or any picture) on top, label at the bottom. */
  const tile = (cls, picture, label, click, attrs) =>
    button(`tile.${cls}`, [h('span.tile-icon', null, picture), h('span.tile-label', null, label)], click, attrs);
  /** Two or more buttons that behave like radio buttons. */
  function segmented(name, entries, get, set) {
    const buttons = entries.map(([value, title]) => {
      const b = button('seg', title, () => { set(value); refresh(); sound('click'); }, { 'data-value': value, 'data-radio': '' });
      return b;
    });
    const note = h('p.seg-note');
    const refresh = () => {
      for (const b of buttons) b.setAttribute('aria-pressed', String(b.dataset.value === get()));
      note.textContent = entries.find(([v]) => v === get())?.[2] ?? '';
    };
    refresh();
    return { el: h('div.seg-group', { role: 'group', 'aria-label': name }, h('div.segs', null, buttons), note), buttons, refresh };
  }
  const heading = (step, title) => h('header.screen-head', null, step && h('span.screen-step', null, step), h('h2', null, title));
  /** Label and value on one line, e.g. in the track panel. */
  const fact = (label, value) => h('div.fact', null, h('span.fact-label', null, label), value);
  /** ‹ › buttons beside a value: the row keeps the focus when they are clicked. */
  const arrowButton = (cls, text, label, click) => {
    const b = button(`arrow.${cls}`, text, click, { tabindex: '-1', 'aria-label': label });
    b.addEventListener('mousedown', (e) => e.preventDefault());
    return b;
  };

  // --- title ------------------------------------------------------------------------------------
  let titleFirst = null; // one-shot focus target, e.g. the Garage tile when coming back from it
  const titleCaption = h('p.tile-caption');
  const titleTile = (iconName, label, caption, click, attrs) => {
    const t = tile('title-tile', icon(iconName), label, click, attrs);
    t._onFocus = () => { titleCaption.textContent = caption; };
    return t;
  };
  const titleGarage = titleTile('garage', 'Garage', 'Paint, wheels and parts for your car.', () => openGarage(), { hidden: !garage });
  const online = o.online ?? null;
  const titleOnline = titleTile('online', 'Online', 'Drift with friends in a room: create one or join with a code.', () => go('online'), { hidden: !online });
  const titleTraffic = titleTile('traffic', 'Traffic', 'Drift through the traffic of an endless expressway. Pass close, keep the chain alive.', () => openTracks(true),
    { hidden: !tracks.some((t) => t.endless) });
  /** Race and Traffic share the track screen; each shows its own tracks. */
  function openTracks(endless) {
    if (!!trackOf(picked.trackId).endless !== endless) picked.trackId = tracks.find((t) => !!t.endless === endless).id;
    go('tracks');
  }
  const titleButtons = [
    titleTile('race', 'Race', 'Pick a track and a car, then drive.', () => openTracks(false)),
    titleTraffic,
    titleOnline,
    titleGarage,
    titleTile('settings', 'Settings', 'Field of view, graphics, volume, ghost and HUD size.', () => go('settings')),
    titleTile('controls', 'Controls', 'Keyboard and gamepad layout.', () => go('controls')),
  ];
  // A note on the title screen (o.notice: { get(): { title, text } | null, close() }), gone once it is closed.
  const noticeTitle = h('strong'), noticeText = h('p');
  const noticeClose = button('notice-close', 'Got it', () => { o.notice?.close(); sound('click'); refreshNotice(); focusOn(titleButtons[0]); });
  const noticeEl = h('aside.notice', { hidden: true, role: 'note' }, noticeTitle, noticeText, noticeClose);
  function refreshNotice() {
    const n = o.notice?.get() ?? null;
    noticeEl.hidden = !n;
    if (n) { noticeTitle.textContent = n.title; noticeText.textContent = n.text; }
  }
  const titleEl = h('section.screen.screen-title', { 'aria-label': 'Title' },
    h('div.logo', { role: 'heading', 'aria-level': '1' },
      h('span.logo-word', null, 'DRIFT', h('span.logo-accent', null, 'LINE')),
      h('span.logo-bar')),
    h('p.tagline', null, 'Drift to charge. Boost mid-slide. Beat the clock.'),
    noticeEl,
    h('div.dock', null, titleCaption, h('nav.tile-row', null, titleButtons)));

  // --- tracks -----------------------------------------------------------------------------------
  const modeToggle = segmented('Driving mode', MODES, () => picked.mode, (v) => { picked.mode = v; refreshCards(); });
  const cardLooks = new Map(); // track id -> the card's "Dusk · Storm" line
  const cards = tracks.map((t) => {
    const kindText = t.kind === 'pass' ? 'Pass' : t.endless ? 'Expressway' : `Circuit · ${t.laps ?? 3} laps`;
    const look = h('span.card-look');
    cardLooks.set(t.id, look);
    const card = tile('track-card', outlineSvg(t), [h('span.card-name', null, t.name), h('span.card-kind', null, kindText), look],
      () => { picked.trackId = t.id; sound('click'); go('cars'); }, { 'data-radio': '', 'data-id': t.id });
    card._onFocus = () => { picked.trackId = t.id; markCards(); };
    return card;
  });
  const trackKind = h('span.panel-eyebrow'), trackName = h('h3.panel-title'), trackBlurb = h('p.panel-line');
  const trackLength = h('span.fact-value'), trackLaps = h('span.fact-value');
  // Time and weather of the picked track, kept per track (o.conditions, js/save.js conditions).
  const conditionsOfTrack = (t) => cleanConditions(o.conditions?.get?.(t.id), t);
  function conditionRow(label, key, list, names) {
    const value = h('span.gar-value');
    const step = (dir) => {
      const t = trackOf(picked.trackId), c = conditionsOfTrack(t);
      o.conditions?.set?.(t.id, cleanConditions({ ...c, [key]: stepChoice(list, c[key], dir) }, t));
      sound('click');
      refreshTrackPanel();
    };
    const arrow = (text, dir, aria) => arrowButton('gar-arrow', text, aria, () => { step(dir); focusOn(row); });
    const row = h('div.gar-row.cond-row', { tabindex: '0', role: 'slider', 'aria-label': label, 'aria-valuemin': 0, 'aria-valuemax': list.length - 1 },
      h('span.gar-label', null, label),
      h('span.gar-pick', null, arrow('‹', -1, `Previous ${label.toLowerCase()}`), value, arrow('›', 1, `Next ${label.toLowerCase()}`)));
    row._lr = step;
    row._confirm = () => step(1);
    row._refresh = (c) => {
      value.textContent = names[c[key]] ?? '';
      row.setAttribute('aria-valuenow', String(Math.max(0, list.indexOf(c[key]))));
      row.setAttribute('aria-valuetext', names[c[key]] ?? '');
    };
    return row;
  }
  const timeRow = conditionRow('Time', 'time', TIMES, TIME_NAMES);
  const weatherRow = conditionRow('Weather', 'weather', WEATHERS, WEATHER_NAMES);
  // Only where a day goes by (the expressway): does it go on from the chosen time?
  const flowValue = h('span.gar-value'), flowStep = () => { view.onDayRuns?.(view.dayRuns?.() === false); sound('click'); refreshTrackPanel(); };
  const flowArrow = (text, aria) => arrowButton('gar-arrow', text, aria, () => { flowStep(); focusOn(flowRow); });
  const flowRow = h('div.gar-row.cond-row', { tabindex: '0', role: 'switch', 'aria-label': 'Time goes on' }, h('span.gar-label', null, 'Clock'),
    h('span.gar-pick', null, flowArrow('‹', 'Previous clock'), flowValue, flowArrow('›', 'Next clock')));
  flowRow._lr = flowRow._confirm = flowStep;
  const bestLabel = h('span.section-label', null, 'Best times');
  const bestRows = ['stock', 'tuned'].map((cls) => {
    const time = h('span.best-time'), car = h('span.best-car');
    return { cls, el: h('div.best', null, h(cls === 'tuned' ? 'span.class-badge.is-tuned' : 'span.class-badge', null, cls === 'tuned' ? 'Tuned' : 'Stock'), time, car), time, car };
  });
  const lapsLabel = h('span.fact-label', null, 'Laps');
  function refreshTrackPanel() {
    const t = trackOf(picked.trackId);
    if (!t) return;
    const pass = t.kind === 'pass';
    trackKind.textContent = pass ? 'Mountain pass' : t.endless ? 'City expressway' : 'Circuit';
    trackName.textContent = t.name;
    trackBlurb.textContent = t.blurb ?? '';
    trackLength.textContent = `${(t.lengthKm ?? 0).toFixed(1)} km`;
    lapsLabel.textContent = pass ? 'Run' : 'Laps';
    trackLaps.textContent = t.endless ? 'Endless' : String(pass ? t.laps ?? 1 : t.laps ?? 3);
    const c = conditionsOfTrack(t), road = roadOf(c.weather);
    timeRow._refresh(c);
    weatherRow._refresh(c);
    const flows = view.dayRuns?.() !== false;
    flowRow.hidden = !t.endless; flowValue.textContent = flows ? 'Runs on' : 'Stands still'; flowRow.setAttribute('aria-checked', String(flows));
    for (const [id, el] of cardLooks) el.textContent = conditionsLabel(conditionsOfTrack(trackOf(id)));
    const what = t.endless ? 'Best chains' : 'Best times';
    bestLabel.textContent = road === 'dry' ? what : `${what} · ${ROAD_NAMES[road]}`;
    for (const r of bestRows) {
      const b = (t.endless ? o.save?.bestChain?.(t.id, picked.mode, r.cls, road) : o.save?.best?.(t.id, picked.mode, r.cls, road)) ?? null;
      r.time.textContent = t.endless ? (b ? formatInt(b.total) : '–') : b ? formatTime(b.time) : '-:--.--';
      r.car.textContent = b ? carOf(b.carId)?.name ?? '' : t.endless ? 'No chain yet' : 'No time yet';
      r.el.classList.toggle('is-empty', !b);
    }
  }
  function markCards() {
    const endless = !!trackOf(picked.trackId)?.endless;
    for (const c of cards) {
      c.setAttribute('aria-pressed', String(c.dataset.id === picked.trackId));
      c.hidden = !!trackOf(c.dataset.id).endless !== endless;
    }
    tracksStep.textContent = `${endless ? 'Traffic' : 'Race'} · Step 1 of 2`;
    refreshTrackPanel();
  }
  function refreshCards() { markCards(); }
  const tracksStep = h('span.screen-step');
  const tracksEl = h('section.screen.screen-tracks', { 'aria-label': 'Choose track' },
    h('header.screen-head', null, tracksStep, h('h2', null, 'Choose track')),
    h('div.top-tabs', null, modeToggle.el),
    h('div.side-panel.track-panel', null,
      trackKind, trackName, trackBlurb,
      h('div.facts', null,
        fact('Length', trackLength),
        h('div.fact', null, lapsLabel, trackLaps)),
      h('div.panel-section.cond-rows', null, timeRow, weatherRow, flowRow),
      h('div.panel-section', null, bestLabel, bestRows.map((r) => r.el))),
    h('div.dock', null, h('div.tile-row.track-cards', null, cards)));

  // --- cars -------------------------------------------------------------------------------------
  const carsStep = h('span.screen-step');
  const carName = h('h3.car-name'), carTag = h('span.car-tag'), carLine = h('p.car-line'), carCount = h('span.car-count');
  const carClass = h('span.class-badge');
  const statRows = STATS.map(([label]) => {
    const fill = h('span.stat-fill'), value = h('span.stat-value');
    return { el: h('div.stat', null, h('span.stat-label', null, label), value, h('span.stat-bar', null, fill)), fill, value };
  });
  const summary = h('p.car-summary');
  const gearToggle = segmented('Gearbox', GEARBOXES, () => (picked.manual ? 'manual' : 'auto'), (v) => { picked.manual = v === 'manual'; });
  const raceButton = tile('menu-main.cars-race', icon('race'), 'Race', startRace);
  const garageButton = tile('cars-garage', icon('garage'), 'Garage', () => openGarage(), { hidden: !garage });
  let carsFirst = null; // one-shot focus target, e.g. the Garage tile when coming back from it
  const prevCar = arrowButton('car-arrow.car-prev', '‹', 'Previous car', () => { changeCar(-1); focusOn(carPicker); });
  const nextCar = arrowButton('car-arrow.car-next', '›', 'Next car', () => { changeCar(1); focusOn(carPicker); });
  const carPicker = h('div.car-picker', { tabindex: '0', role: 'group', 'aria-label': 'Car, left and right to change' },
    h('span.picker-top', null, carTag, carCount),
    h('span.picker-main', null, prevCar, carName, nextCar));
  const carsEl = h('section.screen.screen-cars', { 'aria-label': 'Choose car' },
    h('div.screen-top', null, h('header.screen-head', null, carsStep, h('h2', null, 'Choose car')), summary),
    h('div.side-panel.cars-panel', null,
      carPicker,
      carLine,
      h('div.facts', null, h('div.fact', null, h('span.fact-label', null, 'Record class'), carClass)),
      h('div.stats', null, statRows.map((r) => r.el)),
      h('div.cars-gearbox', null, h('span.section-label', null, 'Gearbox'), gearToggle.el)),
    h('div.dock', null, h('nav.tile-row', null, garageButton, raceButton)));
  carPicker._lr = (dir) => changeCar(dir);

  function showCar() {
    const spec = carOf(picked.carId);
    if (!spec) return;
    const info = CAR_INFO[spec.id] ?? {};
    carName.textContent = spec.name;
    carTag.textContent = info.tag ?? '';
    carLine.textContent = info.line ?? '';
    carCount.textContent = `${cars.indexOf(spec) + 1} / ${cars.length}`;
    STATS.forEach(([, frac, text], i) => {
      statRows[i].fill.style.transform = `scaleX(${Math.min(1, Math.max(0.03, frac(spec))).toFixed(3)})`;
      statRows[i].value.textContent = text(spec);
    });
    const cls = garage?.recordClass?.(garage?.get?.(spec.id) ?? defaultBuild(spec.id)) ?? 'Stock';
    carClass.textContent = cls;
    carClass.classList.toggle('is-tuned', cls === 'Tuned');
    const t = trackOf(picked.trackId);
    carsStep.textContent = `${t?.endless ? 'Traffic' : 'Race'} · Step 2 of 2`;
    summary.textContent = `${t?.name ?? ''} · ${picked.mode === 'sim' ? 'Sim' : 'Arcade'}`;
    o.onCar?.(spec.id);
  }
  function changeCar(dir) {
    if (cars.length < 2) return;
    const i = cars.findIndex((c) => c.id === picked.carId);
    picked.carId = cars[(i + dir + cars.length) % cars.length].id;
    sound('click');
    showCar();
  }

  // --- garage -----------------------------------------------------------------------------------
  // Every change goes to o.garage.set() at once; there is no confirm step. The turntable stays
  // visible in the middle; the panel on the left holds the rows of the chosen tile and the stats.
  let garageCar = null;   // car id the garage edits
  let build = null;       // its build, a copy of o.garage.get()
  let tabIndex = 0;
  let lastPart = null;    // last part sent to o.garage.focus, so a repeat does not restart the camera

  /** Point the turntable camera at a part ('overview' spins again). */
  function garageFocus(part) {
    if (part === lastPart) return;
    lastPart = part;
    garage?.focus?.(part);
  }

  function setValue(key, value) {
    if (!build || build[key] === value) return;
    build = { ...build, [key]: value };
    garage?.set?.(garageCar, { ...build }, key);
    sound('click');
    refreshGarage();
  }

  /** One row: label, ‹ value ›, and for colours a strip of swatches. */
  function optionRow(def) {
    const value = h('span.gar-value');
    const values = () => (typeof def.values === 'function' ? def.values(garageCar) : def.values);
    const step = (dir) => {
      const list = values(), n = list.length;
      const i = Math.max(0, list.indexOf(build?.[def.key]));
      setValue(def.key, list[(i + dir + n) % n]);
    };
    const arrow = (text, dir, label) => arrowButton('gar-arrow', text, label, () => { step(dir); focusOn(row); });
    const swatches = def.hex ? values().map((v) => {
      const s = h('span.gar-swatch', { title: def.name(v), on: { click: () => { setValue(def.key, v); focusOn(row); } } });
      s.style.background = def.hex(v);
      return s;
    }) : [];
    const row = h('div.gar-row', { tabindex: '0', role: 'slider', 'aria-label': def.label, 'aria-valuemin': 0, 'aria-valuemax': values().length - 1 },
      h('span.gar-label', null, def.label),
      h('span.gar-pick', null, arrow('‹', -1, `Previous ${def.label.toLowerCase()}`), value, arrow('›', 1, `Next ${def.label.toLowerCase()}`)),
      swatches.length ? h('span.gar-swatches', { 'aria-hidden': 'true' }, swatches) : null);
    row._lr = step;
    row._confirm = () => step(1); // Enter / A steps forward too
    row._onFocus = () => garageFocus(def.part);
    row._refresh = () => {
      const v = build[def.key], list = values();
      const i = list.indexOf(v);
      row.setAttribute('aria-valuemax', String(list.length - 1));
      value.textContent = def.name(v);
      row.setAttribute('aria-valuenow', String(Math.max(0, i)));
      row.setAttribute('aria-valuetext', def.name(v));
      swatches.forEach((s, j) => s.classList.toggle('is-on', j === i));
      row.hidden = !!def.hide?.(build);
    };
    return row;
  }

  const garageTabs = GARAGE_TABS.map((tab, i) => {
    const rows = tab.rows.map(optionRow);
    const reset = button('menu-item.gar-reset', 'Reset to stock', () => resetTab(tab));
    reset._onFocus = () => garageFocus('overview');
    const pane = h('div.gar-rows', { role: 'tabpanel', 'aria-label': tab.name }, h('span.section-label', null, tab.name), rows, reset);
    const tabButton = tile('gar-tab', icon(tab.icon), tab.name, () => selectTab(i, false), { role: 'tab', 'data-radio': '' });
    tabButton._confirm = () => selectTab(i, true); // Enter / A on a tile goes into its rows
    tabButton._onFocus = () => garageFocus('overview');
    return { ...tab, rowEls: rows, reset, pane, tabButton };
  });
  const tabButtons = garageTabs.map((t) => t.tabButton);

  function resetTab(tab) {
    if (!build) return;
    const stock = defaultBuild(garageCar);
    const next = { ...build };
    for (const r of tab.rows) next[r.key] = stock[r.key];
    sound('click');
    if (tab.rows.every((r) => next[r.key] === build[r.key])) return;
    build = next;
    garage?.set?.(garageCar, { ...build }, 'reset');
    refreshGarage();
  }

  /** @param {boolean} focusRows move the focus to the tab's first row (Q/E, bumpers, Enter on a tile) */
  function selectTab(i, focusRows) {
    const n = garageTabs.length;
    tabIndex = ((i % n) + n) % n;
    garageTabs.forEach((t, j) => {
      t.pane.classList.toggle('is-off', j !== tabIndex); // all panes share one cell: the layout never jumps
      t.pane.toggleAttribute('inert', j !== tabIndex);
      t.tabButton.setAttribute('aria-pressed', String(j === tabIndex));
      t.tabButton.setAttribute('aria-selected', String(j === tabIndex));
    });
    sound('click');
    if (current !== 'garage') return;
    if (focusRows) focusOn(garageFirst());
  }
  const garageFirst = () => garageTabs[tabIndex].rowEls.find((r) => !r.hidden) ?? garageTabs[tabIndex].reset;

  // The Car row at the top: left and right switch the car, so the garage works from the title too.
  const garageCarName = h('span.gar-car-name'), garageCarCount = h('span.car-count');
  const garPrev = arrowButton('gar-arrow', '‹', 'Previous car', () => { changeGarageCar(-1); focusOn(garageCarRow); });
  const garNext = arrowButton('gar-arrow', '›', 'Next car', () => { changeGarageCar(1); focusOn(garageCarRow); });
  const garageCarRow = h('div.gar-car', { tabindex: '0', role: 'group', 'aria-label': 'Car, left and right to change' },
    h('span.picker-top', null, h('span.car-tag', null, 'Car'), garageCarCount),
    h('span.picker-main', null, garPrev, garageCarName, garNext));
  garageCarRow._lr = (dir) => changeGarageCar(dir);
  garageCarRow._confirm = () => focusOn(garageFirst());
  garageCarRow._onFocus = () => garageFocus('overview');

  const statsList = h('div.gar-stats');
  const classValue = h('span.class-badge.gar-class');
  let statEls = [];
  const garageEl = h('section.screen.screen-garage', { 'aria-label': 'Garage' },
    h('div.screen-top', null, heading(null, 'Garage'), garageCarRow),
    h('div.side-panel.garage-panel', null,
      h('div.gar-panes', null, garageTabs.map((t) => t.pane)),
      h('div.panel-section.garage-stats', { 'aria-label': 'Stats' },
        h('div.gar-stats-head', null, h('span.section-label', null, 'Performance'), h('span.gar-legend', null, h('i.gar-legend-mark'), 'Stock')),
        statsList,
        h('div.fact.gar-class-row', null, h('span.fact-label', null, 'Record class'), classValue))),
    h('div.dock', null, h('div.tile-row.gar-tabs', { role: 'tablist' }, tabButtons)));

  function refreshStats() {
    const list = garage?.stats?.(garageCar, { ...build }) ?? [];
    if (statEls.length !== list.length) {
      statEls = list.map(() => {
        const label = h('span.stat-label'), value = h('span.stat-value'), delta = h('span.gar-delta');
        const fill = h('span.stat-fill'), mark = h('span.gar-mark');
        return { el: h('div.stat.gar-stat', null, label, h('span.stat-nums', null, delta, value), h('span.stat-bar.gar-bar', null, fill, mark)), label, value, delta, fill, mark };
      });
      statsList.replaceChildren(...statEls.map((s) => s.el));
    }
    const clamp = (v) => Math.min(1, Math.max(0, Number(v) || 0));
    list.forEach((s, i) => {
      const e = statEls[i];
      e.label.textContent = s.label ?? '';
      e.value.textContent = s.value ?? '';
      e.delta.textContent = s.delta ?? '';
      e.fill.style.transform = `scaleX(${Math.max(0.03, clamp(s.bar)).toFixed(3)})`;
      e.mark.style.left = `${(clamp(s.stockBar) * 100).toFixed(1)}%`;
    });
    const cls = garage?.recordClass?.({ ...build }) ?? '';
    classValue.textContent = cls;
    classValue.classList.toggle('is-tuned', cls === 'Tuned');
  }

  function refreshGarage() {
    if (!build) return;
    for (const t of garageTabs) for (const r of t.rowEls) r._refresh();
    refreshStats();
    // A row that just hid (Finish, when the design goes back to Stock) must not keep the focus.
    if (current === 'garage' && focused()?.hidden) focusOn(garageFirst());
  }

  /** Load the build of picked.carId and show that car on the turntable. */
  function loadGarageCar() {
    garageCar = picked.carId;
    build = { ...defaultBuild(garageCar), ...(garage?.get?.(garageCar) ?? {}) };
    const spec = carOf(garageCar);
    garageCarName.textContent = spec?.name ?? '';
    garageCarCount.textContent = `${cars.indexOf(spec) + 1} / ${cars.length}`;
    o.onCar?.(garageCar);
    refreshGarage();
  }

  function changeGarageCar(dir) {
    if (cars.length < 2 || !build) return;
    const i = cars.findIndex((c) => c.id === garageCar);
    picked.carId = cars[(i + dir + cars.length) % cars.length].id;
    sound('click');
    loadGarageCar();
  }

  function enterGarage() {
    lastPart = null; // main.js may have reset the camera behind our back
    selectTab(tabIndex, false);
    loadGarageCar();
  }

  /** From the title or the car screen; back returns there. */
  function openGarage() {
    if (!garage || !visible || (current !== 'cars' && current !== 'title') || !carOf(picked.carId)) return;
    go('garage');
  }

  function leaveGarage() {
    garageFocus('overview');
    const to = stack.pop() ?? 'title';
    if (to === 'cars') carsFirst = garageButton;
    if (to === 'title') titleFirst = titleGarage;
    sound('click');
    show(to);
  }

  // --- settings and controls -------------------------------------------------------------------
  /** A range input with its fill drawn by css/menu.css (--fill). */
  const fillRange = (input) => {
    const span = Number(input.max) - Number(input.min) || 1;
    input.style.setProperty('--fill', `${((Number(input.value) - Number(input.min)) / span * 100).toFixed(1)}%`);
  };
  const fovNow = () => view.fov?.() ?? 90;
  const fovValue = h('output.fov-value', null, `${fovNow()}°`);
  const fovInput = h('input.range.fov-range', {
    type: 'range', min: view.min ?? 80, max: view.max ?? 120, step: 5, value: fovNow(),
    'aria-label': 'Field of view in degrees', on: { input: () => changeFov() },
  });
  function changeFov() {
    fovValue.textContent = `${fovInput.value}°`;
    fillRange(fovInput);
    view.onFov?.(Number(fovInput.value));
  }
  fovInput._lr = (dir) => { fovInput.stepUp(dir); changeFov(); }; // stepUp(-1) steps down, both stay in range
  // Volume: master, 0..100 % in steps of 5, heard at once through view.onVolume(0..1).
  const volumeNow = () => Math.round(Math.min(1, Math.max(0, Number(view.volume?.() ?? 0.8))) * 20) * 5;
  const volumeValue = h('output.volume-value', null, `${volumeNow()} %`);
  const volumeInput = h('input.range.volume-range', {
    type: 'range', min: 0, max: 100, step: 5, value: volumeNow(),
    'aria-label': 'Master volume in percent', on: { input: () => changeVolume() },
  });
  function changeVolume() {
    volumeValue.textContent = `${volumeInput.value} %`;
    fillRange(volumeInput);
    view.onVolume?.(Number(volumeInput.value) / 100);
  }
  volumeInput._lr = (dir) => { const was = volumeInput.value; volumeInput.stepUp(dir); if (volumeInput.value !== was) changeVolume(); };
  // Music, 0..100 % in steps of 5 (view.music() / view.onMusic(v)); 0 is off. Hidden without onMusic.
  const musicNow = () => Math.round(Math.min(1, Math.max(0, Number(view.music?.() ?? 0.7))) * 20) * 5;
  const musicText = () => (Number(musicInput.value) === 0 ? 'Off' : `${musicInput.value} %`);
  const musicInput = h('input.range.music-range', {
    type: 'range', min: 0, max: 100, step: 5, value: musicNow(),
    'aria-label': 'Music volume in percent', on: { input: () => changeMusic() },
  });
  const musicValue = h('output.volume-value', null, musicText());
  function changeMusic() {
    musicValue.textContent = musicText();
    fillRange(musicInput);
    view.onMusic?.(Number(musicInput.value) / 100);
  }
  musicInput._lr = (dir) => { const was = musicInput.value; musicInput.stepUp(dir); if (musicInput.value !== was) changeMusic(); };
  const musicSetting = h('div.setting.setting-music', { hidden: !view.onMusic },
    h('div.setting-head', null, h('span.setting-label', null, 'Music'), musicValue),
    musicInput);
  // Sensitivity of looking around, 20..300 % in steps of 10 (view.lookSpeed() / view.onLookSpeed(v)); hidden without onLookSpeed.
  const lookNow = () => Math.round(Math.min(3, Math.max(0.2, Number(view.lookSpeed?.() ?? 1))) * 10) * 10;
  const lookValue = h('output.volume-value', null, `${lookNow()} %`);
  const lookInput = h('input.range.look-range', {
    type: 'range', min: 20, max: 300, step: 10, value: lookNow(),
    'aria-label': 'Look around sensitivity in percent', on: { input: () => changeLook() },
  });
  function changeLook() {
    lookValue.textContent = `${lookInput.value} %`;
    fillRange(lookInput);
    view.onLookSpeed?.(Number(lookInput.value) / 100);
  }
  lookInput._lr = (dir) => { const was = lookInput.value; lookInput.stepUp(dir); if (lookInput.value !== was) changeLook(); };
  const lookSetting = h('div.setting.setting-look', { hidden: !view.onLookSpeed },
    h('div.setting-head', null, h('span.setting-label', null, 'Look around sensitivity'), lookValue),
    lookInput,
    h('p.setting-note', null, 'How fast the view follows the mouse and the right stick.'));
  // HUD map and gauge size, 80..150 % in steps of 5, applied at once through view.onHud({ map | gauge }).
  const hudNow = (key) => Math.round(Math.min(1.5, Math.max(0.8, Number(view.hud?.()?.[key] ?? 1))) * 20) * 5;
  function hudSlider(key, label) {
    const value = h('output.volume-value', null, `${hudNow(key)} %`);
    const input = h('input.range.hud-range', {
      type: 'range', min: 80, max: 150, step: 5, value: hudNow(key),
      'aria-label': `${label} in percent`, on: { input: () => change() },
    });
    function change() {
      value.textContent = `${input.value} %`;
      fillRange(input);
      view.onHud?.({ [key]: Number(input.value) / 100 });
    }
    input._lr = (dir) => { const was = input.value; input.stepUp(dir); if (input.value !== was) change(); };
    const refresh = () => { input.value = hudNow(key); value.textContent = `${input.value} %`; fillRange(input); };
    const el = h('div.setting.setting-hud', { hidden: !view.onHud },
      h('div.setting-head', null, h('span.setting-label', null, label), value), input);
    return { el, input, refresh };
  }
  const mapSize = hudSlider('map', 'Map size');
  const gaugeSize = hudSlider('gauge', 'Gauge size');
  // Left and right on the focused tier pick the next one, like the other toggles.
  // Ghost of the best run, on or off (view.ghost() / view.onGhost(on)); hidden without onGhost.
  const ghostToggle = segmented('Ghost', [['on', 'On', 'Your best run of this track, mode and class drives along.'], ['off', 'Off', 'No ghost.']],
    () => (view.ghost?.() === false ? 'off' : 'on'), (v) => view.onGhost?.(v === 'on'));
  const ghostSetting = h('div.setting.setting-ghost', { hidden: !view.onGhost },
    h('div.setting-head', null, h('span.setting-label', null, 'Ghost')), ghostToggle.el);
  const blurToggle = segmented('Motion blur', [['on', 'On', 'Fast movement blurs, your car stays sharp. Needs Medium or higher.'], ['off', 'Off', 'Every frame stays sharp.']],
    () => (view.motionBlur?.() === false ? 'off' : 'on'), (v) => view.onMotionBlur?.(v === 'on'));
  const blurSetting = h('div.setting.setting-blur', { hidden: !view.onMotionBlur },
    h('div.setting-head', null, h('span.setting-label', null, 'Motion blur')), blurToggle.el);
  const graphicsToggle = segmented('Graphics', GRAPHICS, () => view.graphics?.() ?? 'medium', (v) => view.onGraphics?.(v));
  const volumeSetting = h('div.setting.setting-volume', { hidden: !view.onVolume },
    h('div.setting-head', null, h('span.setting-label', null, 'Volume'), volumeValue),
    volumeInput,
    h('p.setting-note', null, 'Master volume for engine, effects, menus and music.'));
  const settingsEl = h('section.screen.screen-panel.screen-settings', { 'aria-label': 'Settings' },
    heading(null, 'Settings'),
    h('div.side-panel.panel', null,
      h('div.setting', null,
        h('div.setting-head', null, h('span.setting-label', null, 'Field of view'), fovValue),
        fovInput,
        h('p.setting-note', null, 'Horizontal degrees, for every camera. Wide values show more of the cockpit.')),
      lookSetting,
      h('div.setting.setting-graphics', null,
        h('div.setting-head', null, h('span.setting-label', null, 'Graphics')),
        graphicsToggle.el,
        h('p.setting-note', null, 'Effects change at once. Shadows, reflections and roadside detail change at the next start.')),
      blurSetting,
      volumeSetting,
      musicSetting,
      ghostSetting,
      mapSize.el,
      gaugeSize.el));

  const controlsEl = h('section.screen.screen-panel.screen-controls', { 'aria-label': 'Controls' },
    heading(null, 'Controls'),
    h('div.side-panel.panel.panel-wide', null,
      h('table.controls', null,
        h('thead', null, h('tr', null, h('th', { scope: 'col' }, 'Action'), h('th', { scope: 'col' }, 'Keyboard'), h('th', { scope: 'col' }, 'Gamepad'))),
        h('tbody', null, CONTROLS.map(([action, keys, pad]) => h('tr', null,
          h('th', { scope: 'row' }, action),
          h('td', null, keys.map((k) => h('kbd', null, k))),
          h('td', null, pad)))))));

  // --- online -----------------------------------------------------------------------------------
  // Nickname, a track for a new room, Create; or a 5-letter code and Join. After Create the panel shows
  // the room (code, link, Copy link) and the Drive tile. Text fields take every letter while focused
  // (onKeyDown): only Up/Down, Enter and Esc stay menu keys there.
  const roomTracks = tracks;
  let olTrackId = (roomTracks.find((t) => t.id === picked.trackId) ?? roomTracks[0] ?? tracks[0])?.id;
  let olTraffic = true;   // for a new room on a track with traffic
  let olBusy = false;
  let olRoom = null;      // { code, link } after a successful create
  let olFirst = null;     // one-shot focus target, e.g. the Join tile when opened with a code
  let olGen = 0;          // bumped on Back: a create/join answered after that belongs to no one and is cancelled
  let olError = '';       // one-shot error for the status line, from showOnline({ error })
  const nameInput = h('input.text-field.ol-name', {
    type: 'text', maxlength: NAME_MAX, spellcheck: 'false', autocomplete: 'off', autocapitalize: 'off', enterkeyhint: 'next',
    'aria-label': 'Nickname', placeholder: 'Nickname', on: { change: () => saveName(), input: () => setStatus('') },
  });
  const codeInput = h('input.text-field.ol-code', {
    // No maxlength: a pasted "kq-xwz" is cleaned to 5 letters first.
    type: 'text', spellcheck: 'false', autocomplete: 'off', autocapitalize: 'characters', enterkeyhint: 'go',
    'aria-label': 'Room code, 5 letters', placeholder: 'ABCDE',
    on: { input: () => { const c = cleanRoomCode(codeInput.value); if (c !== codeInput.value) codeInput.value = c; setStatus(''); } },
  });
  nameInput._submit = () => { saveName(); move('down'); };   // Enter / A: name done, on to the track
  codeInput._submit = () => joinRoom();                      // Enter / A: join with this code
  nameInput._confirm = nameInput._submit;
  codeInput._confirm = codeInput._submit;
  const olCards = roomTracks.map((t) => {
    const card = tile('ol-card', outlineSvg(t), h('span.card-name', null, t.name),
      () => { olTrackId = t.id; markOnline(); sound('click'); }, { 'data-radio': '', 'data-id': t.id, 'aria-label': `Track ${t.name}` });
    return card;
  });
  const olStatus = h('p.ol-status', { role: 'status', 'aria-live': 'polite' });
  const roomCode = h('span.room-code');
  const roomLink = h('input.room-link', { type: 'text', readonly: '', tabindex: '-1', 'aria-label': 'Room link' });
  const copyButton = button('menu-item.ol-copy', 'Copy link', () => copyLink());
  const roomBox = h('div.panel-section.room-box', { hidden: true },
    h('span.section-label', null, 'Your room'), roomCode, roomLink, copyButton,
    h('p.panel-line', null, 'Friends open the link, or join with the code.'));
  const olTrafficValue = h('span.gar-value'), olTrafficStep = () => { olTraffic = !olTraffic; sound('click'); markOnline(); };
  const olTrafficArrow = (text, aria) => arrowButton('gar-arrow', text, aria, () => { olTrafficStep(); focusOn(olTrafficRow); });
  const olTrafficRow = h('div.gar-row.cond-row', { tabindex: '0', role: 'switch', 'aria-label': 'Traffic in the room' }, h('span.gar-label', null, 'Traffic'),
    h('span.gar-pick', null, olTrafficArrow('‹', 'Previous traffic'), olTrafficValue, olTrafficArrow('›', 'Next traffic')));
  olTrafficRow._lr = olTrafficRow._confirm = olTrafficStep;
  const olCreate = h('div.panel-section.ol-create', null, h('span.section-label', null, 'Track for a new room'), h('div.ol-cards', null, olCards), olTrafficRow);
  const olJoin = h('label.panel-section.ol-join', null, h('span.section-label', null, 'Join with code'), codeInput);
  const createTile = tile('ol-create-tile', icon('create'), 'Create room', () => createRoom());
  const joinTile = tile('ol-join-tile', icon('join'), 'Join', () => joinRoom());
  const driveTile = tile('menu-main.ol-drive', icon('race'), 'Drive', () => driveRoom(), { hidden: true });
  const onlineEl = h('section.screen.screen-online', { 'aria-label': 'Online' },
    heading(null, 'Online'),
    h('div.side-panel.online-panel', null,
      h('label.panel-section.ol-field', null, h('span.section-label', null, 'Nickname'), nameInput),
      olCreate, olJoin, roomBox, olStatus),
    h('div.dock', null, h('nav.tile-row', null, createTile, joinTile, driveTile)));

  function setStatus(text, error = false) {
    olStatus.textContent = text;
    olStatus.classList.toggle('is-error', !!error && !!text);
  }
  /** Clean and keep the nickname; returns it ('' when empty). */
  function saveName() {
    const n = cleanNickname(nameInput.value);
    if (n !== nameInput.value) nameInput.value = n;
    if (n) online?.setName?.(n);
    return n;
  }
  function setBusy(on) {
    olBusy = on;
    for (const t of [createTile, joinTile, driveTile]) t.toggleAttribute('aria-busy', on);
    onlineEl.classList.toggle('is-busy', on);
  }
  function markOnline() {
    for (const c of olCards) c.setAttribute('aria-pressed', String(c.dataset.id === olTrackId));
    const inRoom = !!olRoom;
    olTrafficRow.hidden = !trackOf(olTrackId)?.endless; olTrafficValue.textContent = olTraffic ? 'On' : 'Off'; olTrafficRow.setAttribute('aria-checked', String(olTraffic));
    olCreate.hidden = inRoom;
    olJoin.hidden = inRoom;
    createTile.hidden = inRoom;
    joinTile.hidden = inRoom;
    roomBox.hidden = !inRoom;
    driveTile.hidden = !inRoom;
    roomCode.textContent = olRoom?.code ?? '';
    roomLink.value = olRoom?.link ?? '';
  }
  const errorText = (err, fallback) => (err && typeof err.message === 'string' && err.message) || fallback;
  /** The name to send, or null after showing why not. */
  function nameToSend() {
    const n = saveName();
    if (n) return n;
    setStatus('Pick a nickname', true);
    focusOn(nameInput);
    return null;
  }
  async function createRoom() {
    if (!online || olBusy || olRoom) return;
    const name = nameToSend();
    if (!name) return;
    sound('click');
    setBusy(true);
    setStatus('Creating room…');
    const gen = olGen;
    try {
      const r = await online.create({ name, trackId: olTrackId, traffic: olTraffic });
      if (gen !== olGen) { online.cancel?.(); return; } // backed out meanwhile: do not stay in the room
      olRoom = { code: String(r?.code ?? ''), link: String(r?.link ?? '') };
      markOnline();
      setStatus('Room ready. Share the code or the link, then drive.');
      if (visible && current === 'online') focusOn(driveTile);
    } catch (err) {
      if (gen === olGen) setStatus(errorText(err, 'Server not reachable'), true);
    } finally {
      setBusy(false);
    }
  }
  async function joinRoom() {
    if (!online || olBusy || olRoom) return;
    const name = nameToSend();
    if (!name) return;
    const code = cleanRoomCode(codeInput.value);
    codeInput.value = code;
    if (!isRoomCode(code)) {
      setStatus('Enter the 5-letter room code', true);
      focusOn(codeInput);
      return;
    }
    sound('click');
    setBusy(true);
    setStatus('Joining…');
    const gen = olGen;
    try {
      await online.join({ name, code });
      setStatus('');
      // Still on this screen (not backed out meanwhile): straight into the room. Otherwise leave it again.
      if (gen === olGen && visible && current === 'online') { close(); online.drive?.(); }
      else online.cancel?.();
    } catch (err) {
      if (gen === olGen) setStatus(errorText(err, 'Server not reachable'), true);
    } finally {
      setBusy(false);
    }
  }
  function driveRoom() {
    if (!online || !olRoom || olBusy) return;
    sound('click');
    close();
    online.drive?.();
  }
  function copyLink() {
    const link = roomLink.value;
    if (!link) return;
    sound('click');
    const fallback = () => {
      // Select the text so Ctrl+C works; execCommand is the old way and may still copy.
      roomLink.focus({ preventScroll: true });
      roomLink.select();
      let ok = false;
      try { ok = document.execCommand?.('copy') === true; } catch { ok = false; }
      setStatus(ok ? 'Link copied' : 'Press Ctrl+C to copy the link');
    };
    try {
      if (navigator.clipboard?.writeText) navigator.clipboard.writeText(link).then(() => setStatus('Link copied'), fallback);
      else fallback();
    } catch { fallback(); }
  }
  function enterOnline() {
    // A room left meanwhile (pause → Leave room) is gone.
    if (olRoom && online?.active?.() === false) olRoom = null;
    if (!roomTracks.some((t) => t.id === olTrackId)) olTrackId = roomTracks[0]?.id;
    if (document.activeElement !== nameInput) nameInput.value = cleanNickname(online?.name?.() ?? '') || nameInput.value || defaultNickname();
    if (olError) setStatus(olError, true);
    else if (!olBusy) setStatus('');
    olError = '';
    markOnline();
  }

  // --- pause ------------------------------------------------------------------------------------
  const pauseInfo = h('p.pause-info');
  const pauseButtons = [
    button('menu-item.menu-main', 'Resume', resume),
    button('menu-item.pause-race', 'Start race', () => { online?.toggleRace?.(); resume(); }, { hidden: true }),
    button('menu-item', 'Restart', () => { close(); o.onRestart?.(); }),
    button('menu-item', 'Settings', () => go('settings')),
    // Online session only (showPause checks o.online.active()); the coordinator shows the title after it.
    button('menu-item.pause-leave', 'Leave room', () => { sound('click'); online?.leave?.(); }, { hidden: true }),
    button('menu-item', 'Main menu', quit),
  ];
  const pauseRace = pauseButtons[1], pauseLeave = pauseButtons[4];
  const pauseEl = h('section.screen.screen-panel.screen-pause', { 'aria-label': 'Paused' },
    h('div.screen-top', null, heading(null, 'Paused'), pauseInfo),
    h('div.side-panel.panel.panel-narrow', null, h('nav.menu-list', null, pauseButtons)));

  // --- result -----------------------------------------------------------------------------------
  const resTitle = h('h2'), resBadge = h('span.result-badge', null, 'New record'), resTotal = h('div.result-total');
  const resClass = h('span.class-badge.result-class'); // the run's record class, a badge beside the time
  const resRows = h('dl.result-rows');
  const resultButtons = [
    button('menu-item.menu-main', 'Again', () => { close(); o.onRestart?.(); }),
    button('menu-item', 'Choose track', () => { stack = ['title']; current = null; go('tracks'); }), // back from tracks leads to the title, never to the old result
    button('menu-item', 'Main menu', quit),
  ];
  // Drift zones of the run (showResult r.zones): overall grade big, one row per zone.
  const resZoneGrade = h('span.zones-grade'), resZoneList = h('ol.zones-list');
  const resZones = h('section.result-zones', { 'aria-label': 'Drift zones' },
    h('div.zones-head', null, h('span.section-label', null, 'Drift zones'), resZoneGrade), resZoneList);
  // Time and rows on the left, zones beside them when there is room (css/menu.css .result-body).
  const resPanel = h('div.side-panel.panel.panel-narrow.result-panel', null,
    h('div.result-body', null,
      h('div.result-main', null,
        h('div.result-time', null, h('span.section-label', null, 'Total time'), resTotal, h('div.result-tags', null, resClass, resBadge)),
        resRows),
      resZones),
    h('nav.menu-list', null, resultButtons));
  const resultEl = h('section.screen.screen-panel.screen-result', { 'aria-label': 'Result' },
    h('header.screen-head', null, h('span.screen-step.result-track'), resTitle), resPanel);

  // --- frame: hints, back button, loading -------------------------------------------------------
  const backButton = button('hint-back', '', () => back(), { 'aria-label': 'Back' });
  backButton.append(h('kbd', null, 'Esc'), h('span.hint-pad', null, 'B'), h('span.hint-text', null, 'Back'));
  const hint = (keys, pad, text) => h('span.hint', null, h('kbd', null, keys), pad && h('span.hint-pad', null, pad), h('span.hint-text', null, text));
  const hintSelect = hint('Enter', 'A', 'Select');
  const hintMove = hint('↑↓←→', null, 'Move');
  const hintCar = hint('← →', 'LB RB', 'Change car');
  const hintGarage = hint('G', 'Y', 'Garage');
  const hintTabs = hint('Q E', 'LB RB', 'Tab');
  const hintMode = hint('Q E', 'LB RB', 'Mode');
  const hintChange = hint('← →', null, 'Change');
  const hints = h('footer.menu-hints', null, hintMove, hintCar, hintMode, hintTabs, hintChange, hintGarage, hintSelect, backButton);
  const loadingText = h('span.loading-text');
  const loadingPart = h('span.loading-part');
  const loadingEl = h('div.menu-loading', { hidden: true, role: 'status' }, loadingText, h('span.loading-spin'), loadingPart);

  const screens = {
    title: {
      el: titleEl,
      rows: () => [[noticeClose], titleButtons],
      enter: refreshNotice,
      first: () => { const f = titleFirst && !titleFirst.hidden ? titleFirst : titleButtons[0]; titleFirst = null; return f; },
      back: () => {},
    },
    tracks: { el: tracksEl, rows: () => [modeToggle.buttons, [timeRow], [weatherRow], ...(flowRow.hidden ? [] : [[flowRow]]), cards], first: () => cards.find((c) => c.dataset.id === picked.trackId) ?? cards[0], enter: refreshCards },
    cars: {
      el: carsEl,
      rows: () => [[carPicker], gearToggle.buttons, [garageButton, raceButton]],
      first: () => { const f = carsFirst ?? raceButton; carsFirst = null; return f; },
      enter: () => { gearToggle.refresh(); showCar(); },
    },
    garage: {
      el: garageEl,
      rows: () => [[garageCarRow], ...garageTabs[tabIndex].rowEls.map((r) => [r]), [garageTabs[tabIndex].reset], tabButtons],
      first: () => garageCarRow,
      enter: enterGarage,
      back: leaveGarage,
    },
    settings: {
      el: settingsEl,
      rows: () => [[fovInput], ...(view.onLookSpeed ? [[lookInput]] : []), graphicsToggle.buttons, ...(view.onMotionBlur ? [blurToggle.buttons] : []), [volumeInput], ...(view.onMusic ? [[musicInput]] : []), ...(view.onGhost ? [ghostToggle.buttons] : []), [mapSize.input], [gaugeSize.input]],
      first: () => fovInput,
      enter: () => {
        fovInput.value = fovNow(); fovValue.textContent = `${fovInput.value}°`; fillRange(fovInput);
        lookInput.value = lookNow(); lookValue.textContent = `${lookInput.value} %`; fillRange(lookInput);
        volumeInput.value = volumeNow(); volumeValue.textContent = `${volumeInput.value} %`; fillRange(volumeInput);
        musicInput.value = musicNow(); musicValue.textContent = musicText(); fillRange(musicInput);
        mapSize.refresh(); gaugeSize.refresh();
        graphicsToggle.refresh();
        ghostToggle.refresh();
        blurToggle.refresh();
      },
    },
    controls: { el: controlsEl, rows: () => [[backButton]], first: () => backButton },
    online: {
      el: onlineEl,
      rows: () => [[nameInput], olCards, [olTrafficRow], [codeInput], [copyButton], [createTile, joinTile, driveTile]],
      first: () => {
        const f = olFirst && !olFirst.hidden ? olFirst : olRoom ? driveTile : createTile;
        olFirst = null;
        return f;
      },
      enter: enterOnline,
      back: () => {
        // Backing out drops a room made but not driven, and a create/join still running. o.online.cancel()
        // leaves without navigating; o.online.leave() would show the title itself and navigate twice.
        olGen++;
        if (dropRoomOnBack({ busy: olBusy, room: olRoom, active: online?.active?.() })) {
          olRoom = null;
          online?.cancel?.();
        }
        const to = stack.pop() ?? 'title';
        if (to === 'title') titleFirst = titleOnline;
        sound('click');
        show(to);
      },
    },
    pause: { el: pauseEl, rows: () => pauseButtons.map((b) => [b]), first: () => pauseButtons[0], back: resume },
    result: { el: resultEl, rows: () => resultButtons.map((b) => [b]), first: () => resultButtons[0], back: quit },
  };
  for (const s of Object.values(screens)) s.el.hidden = true;

  const el = h('div.menu', { hidden: true }, h('div.menu-shade'), Object.values(screens).map((s) => s.el), hints);
  root.append(el, loadingEl); // loading shows while the menu is already closed

  // --- navigation -------------------------------------------------------------------------------
  // The focused control also carries .is-focus, so it stays marked while the page itself has no
  // focus (another window in front, dev tools).
  let marked = null;
  function mark(t) {
    if (marked === t) return;
    marked?.classList.remove('is-focus');
    marked = t && el.contains(t) ? t : null;
    marked?.classList.add('is-focus');
    marked?._onFocus?.();
  }
  function focusOn(t) {
    if (!t) return;
    t.focus({ preventScroll: true });
    mark(t);
  }
  const focused = () => (el.contains(document.activeElement) ? document.activeElement : marked);
  el.addEventListener('focusin', (e) => mark(e.target));

  function show(name) {
    const s = screens[name];
    for (const [n, other] of Object.entries(screens)) other.el.hidden = n !== name;
    el.dataset.screen = name;
    current = name;
    s.enter?.();
    const top = name === 'title' || name === 'pause' || name === 'result';
    backButton.hidden = top;
    hintCar.hidden = name !== 'cars';
    hintGarage.hidden = name !== 'cars' || !garage;
    hintMode.hidden = name !== 'tracks';
    hintTabs.hidden = name !== 'garage';
    hintChange.hidden = name !== 'garage' && name !== 'settings';
    hintMove.hidden = name === 'controls';
    hintSelect.hidden = name === 'controls' || name === 'settings';
    open();
    focusOn(s.first() ?? backButton);
    o.onScreen?.(name);
  }

  function go(name) {
    if (current && current !== name) stack.push(current);
    sound('click');
    show(name);
  }

  function back() {
    const s = screens[current];
    if (!s) return;
    if (s.back) { s.back(); return; }
    const to = stack.pop() ?? 'title';
    sound('click');
    show(to);
  }

  function startRace() {
    const config = { trackId: picked.trackId, carId: picked.carId, mode: picked.mode, manual: picked.manual };
    sound('click');
    close();
    o.onStart?.(config);
  }

  function resume() {
    if (current !== 'pause') return;
    close();
    o.onResume?.();
  }

  function quit() {
    o.onQuit?.();
    stack = [];
    show('title');
  }

  /** Hide without telling anyone but onScreen. */
  function close() {
    if (!visible) return;
    if (current === 'garage') garageFocus('overview');
    visible = false;
    current = null;
    stack = [];
    cancelAnimationFrame(padTimer);
    window.removeEventListener('keydown', onKeyDown, true);
    if (el.contains(document.activeElement)) document.activeElement.blur();
    mark(null);
    el.hidden = true;
    o.onScreen?.(null);
  }

  function open() {
    el.hidden = false;
    if (visible) return;
    visible = true;
    window.addEventListener('keydown', onKeyDown, true);
    padHeld = null;
    padRepeat = { dir: null, time: 0 };
    lastPoll = performance.now();
    pollPad();
  }

  const rowsOf = () => screens[current]?.rows().map((r) => r.filter((e) => !e.hidden && e.isConnected && !e.closest('[hidden]'))).filter((r) => r.length) ?? [];
  const chosen = (row) => row.find((e) => e.getAttribute('aria-pressed') === 'true');

  /** Arrows: up and down between rows, left and right within one or on the focused control. */
  function move(dir) {
    const rows = rowsOf();
    if (!rows.length) return;
    const active = focused();
    let r = rows.findIndex((row) => row.includes(active));
    if (r === -1) { focusOn(screens[current].first() ?? rows[0][0]); return; }
    if (dir === 'up' || dir === 'down') {
      const next = rows[Math.min(rows.length - 1, Math.max(0, r + (dir === 'down' ? 1 : -1)))];
      if (next === rows[r]) return;
      const col = rows[r].indexOf(active);
      focusOn(chosen(next) ?? next[Math.min(col, next.length - 1)]);
      sound('click');
      return;
    }
    const step = dir === 'right' ? 1 : -1;
    if (active._lr) { active._lr(step); return; }
    const row = rows[r], next = row[row.indexOf(active) + step];
    if (!next) return;
    focusOn(next);
    if ('radio' in next.dataset && !next.classList.contains('track-card')) next.click();
    else sound('click');
  }

  function confirm() {
    const active = focused();
    if (el.contains(active) && active._confirm) active._confirm();
    else if (el.contains(active) && active.tagName === 'BUTTON') active.click();
    else if (el.contains(active) && active === carPicker) raceButton.click();
    else focusOn(screens[current]?.first() ?? backButton);
  }

  /** Shoulder buttons (and Q/E in the garage and on the track screen): car on the car screen, tab in the garage, mode on the track screen. */
  function shoulder(step) {
    if (current === 'cars') changeCar(step);
    else if (current === 'garage') {
      const onTabs = tabButtons.includes(focused());
      selectTab(tabIndex + step, !onTabs);
      if (onTabs) focusOn(tabButtons[tabIndex]);
    } else if (current === 'tracks') {
      picked.mode = step > 0 ? 'sim' : 'arcade';
      modeToggle.refresh();
      refreshCards();
      sound('click');
    }
  }

  const KEY_DIRS = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };
  /** A text field of the menu (nickname, room code, room link): it gets the letters, not the menu. */
  const textField = (t) => !!t && t.tagName === 'INPUT' && t.type === 'text' && el.contains(t);
  function onKeyDown(e) {
    e.stopImmediatePropagation(); // runs first (window, capture): the game never hears this key
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const field = textField(document.activeElement) ? document.activeElement : null;
    if (field) {
      // Letters (Q, E, G, W, A, S, D …), Space, Backspace, Left/Right, Home/End edit the text.
      if (e.code === 'ArrowUp' || e.code === 'ArrowDown') {
        e.preventDefault();
        move(KEY_DIRS[e.code]);
      } else if (e.code === 'Enter' || e.code === 'NumpadEnter') {
        e.preventDefault();
        if (!e.repeat) (field._submit ?? confirm)();
      } else if (e.code === 'Escape') {
        e.preventDefault();
        if (!e.repeat) back();
      }
      return;
    }
    if (KEY_DIRS[e.code]) {
      e.preventDefault();
      move(KEY_DIRS[e.code]);
    } else if (e.code === 'Enter' || e.code === 'NumpadEnter') {
      e.preventDefault();
      if (!e.repeat) confirm();
    } else if (e.code === 'Escape' || e.code === 'Backspace') {
      e.preventDefault();
      if (!e.repeat) back();
    } else if (e.code === 'KeyP' && current === 'pause' && !e.repeat) {
      e.preventDefault();
      resume();
    } else if (e.code === 'KeyG' && current === 'cars' && !e.repeat) {
      e.preventDefault();
      openGarage();
    } else if ((e.code === 'KeyQ' || e.code === 'KeyE') && (current === 'garage' || current === 'tracks') && !e.repeat) {
      e.preventDefault();
      shoulder(e.code === 'KeyE' ? 1 : -1);
    } else if (e.code === 'Space' && (e.repeat || document.activeElement === carPicker || document.activeElement === garageCarRow)) {
      e.preventDefault(); // the handbrake may still be held when the menu opens
    }
  }

  // Mouse: the hovered control takes the focus, so there is always exactly one highlight.
  el.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    const target = e.target.closest?.('button:not([tabindex="-1"]), input:not([tabindex="-1"]), [tabindex="0"]');
    // A text field takes the focus by a click only, so a passing mouse never moves the caret.
    if (target && el.contains(target) && target !== document.activeElement && !target.hidden && !textField(target)) focusOn(target);
  });
  // A click on empty space must not drop the focus.
  el.addEventListener('mousedown', (e) => {
    if (!e.target.closest?.('button, input, [tabindex]')) e.preventDefault();
  });
  el.addEventListener('focusout', (e) => {
    if (visible && !el.contains(e.relatedTarget)) {
      // Focus left the menu (e.g. a click on the canvas): bring it back on the next frame.
      requestAnimationFrame(() => {
        if (visible && !el.contains(document.activeElement)) focusOn(marked?.isConnected && !marked.closest('[hidden]') ? marked : screens[current]?.first() ?? backButton);
      });
    }
  });

  // --- gamepad ----------------------------------------------------------------------------------
  let padHeld = null;  // buttons down at the last poll; null = take the first poll as the baseline
  let padTimer = 0;
  let padRepeat = { dir: null, time: 0 };
  let lastPoll = 0;
  const NO_PADS = [], padSets = [new Set(), new Set()], padFresh = [];
  let padFlip = 0;
  function pollPad() {
    if (!visible) return;
    padTimer = requestAnimationFrame(pollPad);
    const now = performance.now(), dt = Math.min(0.1, (now - lastPoll) / 1000);
    lastPoll = now;
    let pads = NO_PADS;
    try { pads = navigator.getGamepads?.() ?? NO_PADS; } catch { /* blocked by a permissions policy */ }
    // Two sets take turns (this poll and the last), so polling every frame makes no garbage.
    const down = padSets[padFlip];
    padFlip ^= 1;
    down.clear();
    let dir = null;
    for (const pad of pads) {
      if (!pad?.connected) continue;
      pad.buttons.forEach((b, i) => { if (b.pressed) down.add(i); });
      const x = pad.axes[0] ?? 0, y = pad.axes[1] ?? 0;
      if (Math.abs(x) > STICK || Math.abs(y) > STICK) dir = Math.abs(x) > Math.abs(y) ? (x > 0 ? 'right' : 'left') : (y > 0 ? 'down' : 'up');
    }
    if (down.has(PAD.up)) dir = 'up';
    else if (down.has(PAD.down)) dir = 'down';
    else if (down.has(PAD.left)) dir = 'left';
    else if (down.has(PAD.right)) dir = 'right';
    const baseline = !padHeld;
    const fresh = padFresh;
    fresh.length = 0;
    if (!baseline) for (const i of down) if (!padHeld.has(i)) fresh.push(i);
    padHeld = down;
    if (baseline) { padRepeat = { dir, time: Infinity }; return; } // a direction held on open waits for release
    // Direction with repeat.
    if (dir !== padRepeat.dir) {
      padRepeat = { dir, time: REPEAT_FIRST };
      if (dir) move(dir);
    } else if (dir && Number.isFinite(padRepeat.time)) {
      padRepeat.time -= dt;
      if (padRepeat.time <= 0) { padRepeat.time = REPEAT_NEXT; move(dir); }
    }
    for (const i of fresh) {
      if (!visible) return;
      if (i === PAD.confirm) confirm();
      else if (i === PAD.back) back();
      else if (i === PAD.start) { if (current === 'pause') resume(); else confirm(); }
      else if (i === PAD.lb) shoulder(-1);
      else if (i === PAD.rb) shoulder(1);
      else if (i === PAD.y && current === 'cars') openGarage();
    }
  }

  return {
    /** The car was switched outside the menu (at a pump): the car screen starts with it. */
    setCar(id) { if (carOf(id)) picked.carId = id; },
    showTitle() { stack = []; show('title'); },
    showPause(info) {
      stack = [];
      pauseLeave.hidden = !online?.active?.();
      const race = online?.race?.() ?? null;
      pauseRace.hidden = !race;
      pauseRace.textContent = race === 'end' ? 'End race' : 'Start race';
      pauseInfo.textContent = info ? [info.trackName, info.mode === 'sim' ? 'Sim' : info.mode ? 'Arcade' : '', info.carName].filter(Boolean).join(' · ') : '';
      show('pause');
    },
    /**
     * @param {{trackId, trackName, mode, carId, carName, total, bestLap, laps, newRecord, record?,
     *   recordClass?: 'Stock'|'Tuned', zones?: Array<{name: string, grade: string|null, best: string|null,
     *   newBest: boolean}>, zoneGrade?: string|null}} r recordClass, if given, shows as a badge beside the
     *   time; zones, if given and not empty, adds a "Drift zones" block with zoneGrade as the overall grade
     */
    showResult(r) {
      result = r;
      stack = [];
      const pass = trackOf(r.trackId)?.kind === 'pass';
      const cls = r.recordClass ? String(r.recordClass) : '';
      const clsName = cls && cls[0].toUpperCase() + cls.slice(1).toLowerCase();
      const classTag = () => clsName && h(clsName === 'Tuned' ? 'span.class-badge.result-class.is-tuned' : 'span.class-badge.result-class', null, clsName);
      resultEl.querySelector('.result-track').textContent = `${r.trackName ?? ''} · ${r.mode === 'sim' ? 'Sim' : 'Arcade'}`;
      resTitle.textContent = 'Finish';
      resBadge.hidden = !r.newRecord;
      resBadge.textContent = clsName ? `New ${clsName.toLowerCase()} record` : 'New record';
      resTotal.textContent = formatTime(r.total);
      resClass.textContent = clsName;
      resClass.hidden = !clsName;
      resClass.classList.toggle('is-tuned', clsName === 'Tuned');
      // One short highlight on a new record (css/menu.css); re-adding the class restarts it.
      resPanel.classList.remove('is-record');
      if (r.newRecord) { void resPanel.offsetWidth; resPanel.classList.add('is-record'); }
      const rows = [
        [pass ? 'Run' : 'Laps', pass ? '1' : String(r.laps ?? '')],
        !pass && ['Best lap', formatTime(r.bestLap)],
        ['Car', r.carName ?? ''],
        !r.newRecord && r.record && ['Record', `${formatTime(r.record.time)} · ${carOf(r.record.carId)?.name ?? ''}`, classTag()],
      ].filter(Boolean);
      resRows.replaceChildren(...rows.flatMap(([k, v, tag]) => [h('dt', null, k), h('dd', null, v, tag)]));
      // Drift zones: absent on an old caller, then the block stays hidden.
      const zones = Array.isArray(r.zones) ? r.zones : null;
      resZones.hidden = !zones?.length;
      resPanel.classList.toggle('has-zones', !!zones?.length);
      if (zones?.length) {
        const letter = (g) => (gradeTone(g) === 'none' ? '–' : gradeTone(g).toUpperCase());
        resZoneGrade.textContent = letter(r.zoneGrade);
        resZoneGrade.className = `zones-grade is-grade-${gradeTone(r.zoneGrade)}`;
        resZoneGrade.setAttribute('aria-label', r.zoneGrade ? `Overall grade ${letter(r.zoneGrade)}` : 'No overall grade');
        resZoneList.replaceChildren(...zones.map((z) => h('li.zone-row', null,
          h('span.zone-name', null, z.name ?? ''),
          z.newBest ? h('span.zone-new', null, 'New best')
            : z.best ? h('span.zone-best', null, `Best ${letter(z.best)}`) : h('span.zone-best'),
          h(`span.zone-grade.is-grade-${gradeTone(z.grade)}`, null, letter(z.grade)))));
      }
      show('result');
    },
    /**
     * Open the Online screen (no-op without o.online). With a code (a ?room=CODE link) the code field is
     * filled and the Join tile takes the focus. With an error (e.g. "Connection to the room was lost") that
     * text shows in the status line as an error.
     * @param {{code?: string, error?: string}} [opts]
     */
    showOnline({ code, error } = {}) {
      if (!online) return;
      const c = cleanRoomCode(code ?? '');
      if (c) { codeInput.value = c; olFirst = joinTile; }
      olError = typeof error === 'string' ? error.trim() : '';
      stack = ['title'];
      show('online');
    },
    /** Open a screen directly, e.g. 'tracks'. */
    show(name) { if (screens[name]) { stack = name === 'title' ? [] : ['title']; show(name); } },
    hide: close,
    /** Full-screen note while a track builds, part: what it is at; null hides it. */
    loading(text, part = '') {
      loadingEl.hidden = !text;
      loadingText.textContent = text ?? '';
      loadingPart.textContent = part;
    },
    get visible() { return visible; },
    get screen() { return current; },
    get picked() { return { ...picked }; },
    get result() { return result; },
  };
}
