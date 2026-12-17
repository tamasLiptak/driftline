// DRIFTLINE menu: title, track choice, car choice, garage, settings, controls, pause and result.
// One overlay over the live 3D background. While visible it takes every key press before the
// game sees it and polls the gamepad itself. Arrow keys / D-pad / left stick move the focus,
// Enter / A confirms, Esc / B goes one screen back. The mouse hovers and clicks.
import { h, formatCentis, toCentis } from './dom.js';
import { PAINTS, WHEELS, WHEEL_NAMES, WHEEL_COLORS, INTAKES, SUSPENSIONS, TIRES, PART_NAMES, defaultBuild } from '../car/build.js';

const PS_PER_KW = 1.35962; // metric horsepower

const CAR_INFO = {
  kaido86: { tag: 'Lightweight coupe', line: 'Light and forgiving. Easy to catch, happy at high revs.' },
  brawlerV8: { tag: 'Big-block muscle', line: 'Heavy with huge torque. Big, slow angles and lots of smoke.' },
};
// Bars are drawn against fixed scales, so both cars compare at a glance.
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
  ['low', 'Low', 'Colour grade only. Lightest on the graphics card; less roadside detail on the pass.'],
  ['medium', 'Medium', 'Adds bloom on lights and sky and a speed blur at the screen edges.'],
  ['high', 'High', 'Adds soft contact shadows (ambient occlusion) and the densest roadside on the pass.'],
];
const MOODS = { day: 'Day', afternoon: 'Afternoon', dusk: 'Dusk' };
const CONTROLS = [
  ['Throttle', ['W', '↑'], 'RT'],
  ['Brake, reverse', ['S', '↓'], 'LT'],
  ['Steer', ['A D', '← →'], 'Left stick'],
  ['Handbrake', ['Space'], 'A'],
  ['Boost', ['Shift', 'F'], 'X'],
  ['Shift up, down', ['E', 'Q'], 'RB, LB'],
  ['Camera', ['C'], 'D-pad up'],
  ['Field of view', ['V'], 'D-pad down'],
  ['Reset car', ['Backspace'], 'B'],
  ['Restart', ['T'], 'Y'],
  ['Pause', ['Esc', 'P'], 'Start'],
  ['Menus: back', ['Esc'], 'B'],
];

const PAD = { confirm: 0, back: 1, y: 3, lb: 4, rb: 5, start: 9, up: 12, down: 13, left: 14, right: 15 };

// Garage: three tabs, each a short list of rows. Left and right change a row's value at once.
const onOff = (v) => (v ? 'On' : 'Off');
const indexes = (n) => Array.from({ length: n }, (_, i) => i);
const GARAGE_TABS = [
  { id: 'paint', name: 'Paint', rows: [
    { key: 'paint', label: 'Colour', values: indexes(PAINTS.length), name: (v) => PAINTS[v]?.name ?? '', hex: (v) => PAINTS[v]?.hex },
    { key: 'livery', label: 'Livery', values: [false, true], name: onOff },
  ] },
  { id: 'wheels', name: 'Wheels', rows: [
    { key: 'wheel', label: 'Design', values: [...WHEELS], name: (v) => WHEEL_NAMES[v] ?? String(v) },
    { key: 'wheelColor', label: 'Finish', values: indexes(WHEEL_COLORS.length), name: (v) => WHEEL_COLORS[v]?.name ?? '',
      hex: (v) => WHEEL_COLORS[v]?.hex, hide: (b) => b.wheel === 'stock' },
  ] },
  { id: 'parts', name: 'Parts', rows: [
    { key: 'turbo', label: 'Turbo', values: [false, true], name: (v) => PART_NAMES.turbo[String(v)] },
    { key: 'intake', label: 'Intake', values: [...INTAKES], name: (v) => PART_NAMES.intake[v] ?? v },
    { key: 'suspension', label: 'Suspension', values: [...SUSPENSIONS], name: (v) => PART_NAMES.suspension[v] ?? v },
    { key: 'tires', label: 'Tires', values: [...TIRES], name: (v) => PART_NAMES.tires[v] ?? v },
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
    svg('path', { d, class: 'track-under' }),
    svg('path', { d, class: 'track-line' }),
    svg('circle', { cx: sx, cy: sz, r: 3.6, class: 'track-start' }),
  );
  if (!closed) box.append(svg('rect', { x: fx - 3.4, y: fz - 3.4, width: 6.8, height: 6.8, class: 'track-finish' }));
  return box;
}

/**
 * @param {HTMLElement} root
 * @param {object} o see CONTRACT.md "Menu". Extra, optional: onCar(carId) while the car screen
 *   shows a car, onSound(name) for menu clicks, garage = { get(carId), set(carId, build, changed),
 *   stats(carId, build), recordClass(build) } for the garage screen (no garage without it).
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

  let visible = false;
  let current = null;     // screen name
  let stack = [];         // screens to go back through
  let result = null;

  // --- building blocks ------------------------------------------------------------------------
  const button = (cls, text, click, attrs = {}) => h(`button.${cls}`, { type: 'button', ...attrs, on: { click } }, text);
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

  // --- title ------------------------------------------------------------------------------------
  const titleButtons = [
    button('menu-item', 'Play', () => go('tracks')),
    button('menu-item', 'Settings', () => go('settings')),
    button('menu-item', 'Controls', () => go('controls')),
  ];
  const titleEl = h('section.screen.screen-title', { 'aria-label': 'Title' },
    h('div.logo', { role: 'heading', 'aria-level': '1' },
      h('span.logo-word', null, 'DRIFT', h('span.logo-accent', null, 'LINE')),
      h('span.logo-bar')),
    h('p.tagline', null, 'Hold clean drifts. Charge your boost. Beat the clock.'),
    h('nav.menu-list', null, titleButtons));

  // --- tracks -----------------------------------------------------------------------------------
  const modeToggle = segmented('Driving mode', MODES, () => picked.mode, (v) => { picked.mode = v; refreshCards(); });
  const cards = tracks.map((t) => {
    const best = h('span.card-best-time');
    const bestCar = h('span.card-best-car');
    const kindText = t.kind === 'pass' ? `Pass · ${t.laps ?? 1} run` : `Circuit · ${t.laps ?? 3} laps`;
    const card = h('button.track-card', { type: 'button', 'data-radio': '', 'data-id': t.id, on: {
      click: () => { picked.trackId = t.id; sound('click'); go('cars'); },
    } },
    h('span.card-map', null, outlineSvg(t)),
    h('span.card-body', null,
      h('span.card-kind', null, kindText),
      h('span.card-name', null, t.name),
      h('span.card-facts', null,
        h('span', null, `${(t.lengthKm ?? 0).toFixed(1)} km`),
        h('span', null, MOODS[t.mood] ?? 'Day')),
      h('span.card-blurb', null, t.blurb ?? ''),
      h('span.card-best', null, h('span.card-best-label', null, 'Best'), best, bestCar)));
    card._onFocus = () => { picked.trackId = t.id; markCards(); };
    card._best = best;
    card._bestCar = bestCar;
    return card;
  });
  function markCards() {
    for (const c of cards) c.setAttribute('aria-pressed', String(c.dataset.id === picked.trackId));
  }
  function refreshCards() {
    for (const c of cards) {
      const b = o.save?.best?.(c.dataset.id, picked.mode) ?? null;
      c._best.textContent = b ? formatTime(b.time) : 'No time yet';
      c._bestCar.textContent = b ? carOf(b.carId)?.name ?? '' : '';
    }
    markCards();
  }
  const tracksEl = h('section.screen.screen-tracks', { 'aria-label': 'Choose track' },
    h('div.tracks-top', null, heading('Step 1 of 2', 'Choose track'), modeToggle.el),
    h('div.track-cards', null, cards));

  // --- cars -------------------------------------------------------------------------------------
  const carName = h('h2.car-name'), carTag = h('span.car-tag'), carLine = h('p.car-line'), carCount = h('span.car-count');
  const statRows = STATS.map(([label]) => {
    const fill = h('span.stat-fill'), value = h('span.stat-value');
    return { el: h('div.stat', null, h('span.stat-label', null, label), h('span.stat-bar', null, fill), value), fill, value };
  });
  const summary = h('p.car-summary');
  const gearToggle = segmented('Gearbox', GEARBOXES, () => (picked.manual ? 'manual' : 'auto'), (v) => { picked.manual = v === 'manual'; });
  const raceButton = button('menu-item.menu-main', 'Race', startRace);
  const garage = o.garage ?? null;
  const garageButton = button('menu-item.cars-garage', 'Garage', () => openGarage(), { hidden: !garage });
  let carsFirst = null; // one-shot focus target, e.g. the Garage button when coming back from it
  const carPicker = h('div.car-picker', { tabindex: '0', role: 'group', 'aria-label': 'Car, left and right to change' },
    carTag, carName, carCount);
  const prevCar = button('car-arrow.car-prev', '‹', () => changeCar(-1), { tabindex: '-1', 'aria-label': 'Previous car' });
  const nextCar = button('car-arrow.car-next', '›', () => changeCar(1), { tabindex: '-1', 'aria-label': 'Next car' });
  const carsEl = h('section.screen.screen-cars', { 'aria-label': 'Choose car' },
    h('div.cars-panel', null,
      heading('Step 2 of 2', 'Choose car'),
      summary,
      carPicker,
      carLine,
      h('div.stats', null, statRows.map((r) => r.el)),
      h('div.cars-gearbox', null, h('span.field-label', null, 'Gearbox'), gearToggle.el),
      garageButton,
      raceButton),
    prevCar, nextCar);
  carPicker._lr = (dir) => changeCar(dir);
  raceButton._lr = (dir) => changeCar(dir);
  garageButton._lr = (dir) => changeCar(dir);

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
    const t = trackOf(picked.trackId);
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
  // visible in the middle: rows on the left, stats on the right.
  let garageCar = null;   // car id the garage edits
  let build = null;       // its build, a copy of o.garage.get()
  let tabIndex = 0;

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
    const step = (dir) => {
      const n = def.values.length;
      const i = Math.max(0, def.values.indexOf(build?.[def.key]));
      setValue(def.key, def.values[(i + dir + n) % n]);
    };
    const arrow = (text, dir, label) => {
      const b = button('gar-arrow', text, () => { step(dir); focusOn(row); }, { tabindex: '-1', 'aria-label': label });
      b.addEventListener('mousedown', (e) => e.preventDefault()); // the row keeps the focus
      return b;
    };
    const swatches = def.hex ? def.values.map((v) => {
      const s = h('span.gar-swatch', { title: def.name(v), on: { click: () => { setValue(def.key, v); focusOn(row); } } });
      s.style.background = def.hex(v);
      return s;
    }) : [];
    const row = h('div.gar-row', { tabindex: '0', role: 'slider', 'aria-label': def.label, 'aria-valuemin': 0, 'aria-valuemax': def.values.length - 1 },
      h('span.gar-label', null, def.label),
      h('span.gar-pick', null, arrow('‹', -1, `Previous ${def.label.toLowerCase()}`), value, arrow('›', 1, `Next ${def.label.toLowerCase()}`)),
      swatches.length ? h('span.gar-swatches', { 'aria-hidden': 'true' }, swatches) : null);
    row._lr = step;
    row._confirm = () => step(1); // Enter / A steps forward too
    row._refresh = () => {
      const v = build[def.key];
      const i = def.values.indexOf(v);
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
    const pane = h('div.gar-rows', { role: 'tabpanel', 'aria-label': tab.name }, rows, reset);
    const tabButton = button('seg.gar-tab', tab.name, () => selectTab(i, false), { role: 'tab', 'data-radio': '' });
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

  /** @param {boolean} focusRows move the focus to the tab's first row (Q/E, bumpers) */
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

  const garageCarName = h('span.screen-step');
  const statsList = h('div.gar-stats');
  const classValue = h('span.gar-class');
  let statEls = [];
  const garageEl = h('section.screen.screen-garage', { 'aria-label': 'Garage' },
    h('div.garage-panel', null,
      h('header.screen-head', null, garageCarName, h('h2', null, 'Garage')),
      h('div.gar-tabs', { role: 'tablist' }, tabButtons),
      h('div.gar-panes', null, garageTabs.map((t) => t.pane)),
      h('p.gar-note', null, 'Changes apply at once. Parts change how the car drives.')),
    h('aside.garage-stats', { 'aria-label': 'Stats' },
      h('div.gar-stats-head', null, h('span.field-label', null, 'Stats'), h('span.gar-legend', null, h('i.gar-legend-mark'), 'Stock')),
      statsList,
      h('div.gar-class-row', null, h('span.field-label', null, 'Record class'), classValue)));

  function refreshStats() {
    const list = garage?.stats?.(garageCar, { ...build }) ?? [];
    if (statEls.length !== list.length) {
      statEls = list.map(() => {
        const label = h('span.stat-label'), value = h('span.stat-value'), delta = h('span.gar-delta');
        const fill = h('span.stat-fill'), mark = h('span.gar-mark');
        return { el: h('div.gar-stat', null, label, value, delta, h('span.stat-bar.gar-bar', null, fill, mark)), label, value, delta, fill, mark };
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

  function enterGarage() {
    garageCar = picked.carId;
    build = { ...defaultBuild(garageCar), ...(garage?.get?.(garageCar) ?? {}) };
    garageCarName.textContent = carOf(garageCar)?.name ?? '';
    selectTab(tabIndex, false);
    refreshGarage();
  }

  function openGarage() {
    if (!garage || !visible || current !== 'cars' || !carOf(picked.carId)) return;
    go('garage');
  }

  function leaveGarage() {
    if (stack[stack.length - 1] === 'cars') stack.pop();
    carsFirst = garageButton;
    sound('click');
    show('cars');
  }

  // --- settings and controls -------------------------------------------------------------------
  const fovNow = () => view.fov?.() ?? 90;
  const fovValue = h('output.fov-value', null, `${fovNow()}°`);
  const fovInput = h('input.fov-range', {
    type: 'range', min: view.min ?? 80, max: view.max ?? 120, step: 5, value: fovNow(),
    'aria-label': 'Field of view in degrees', on: { input: () => changeFov() },
  });
  function changeFov() {
    fovValue.textContent = `${fovInput.value}°`;
    view.onFov?.(Number(fovInput.value));
  }
  fovInput._lr = (dir) => { fovInput.stepUp(dir); changeFov(); }; // stepUp(-1) steps down, both stay in range
  // Left and right on the focused tier pick the next one, like the other toggles.
  const graphicsToggle = segmented('Graphics', GRAPHICS, () => view.graphics?.() ?? 'medium', (v) => view.onGraphics?.(v));
  const settingsEl = h('section.screen.screen-panel.screen-settings', { 'aria-label': 'Settings' },
    h('div.panel', null,
      heading(null, 'Settings'),
      h('div.setting', null,
        h('div.setting-head', null, h('span.field-label', null, 'Field of view'), fovValue),
        fovInput,
        h('p.setting-note', null, 'Horizontal degrees, for every camera. Wide values show more of the cockpit. V or D-pad down changes it while driving.')),
      h('div.setting.setting-graphics', null,
        h('div.setting-head', null, h('span.field-label', null, 'Graphics')),
        graphicsToggle.el,
        h('p.setting-note', null, 'Effects change at once. Roadside detail on the pass changes at the next start.')),
      h('p.setting-later', null, 'Sound settings come later.')));

  const controlsEl = h('section.screen.screen-panel.screen-controls', { 'aria-label': 'Controls' },
    h('div.panel.panel-wide', null,
      heading(null, 'Controls'),
      h('table.controls', null,
        h('thead', null, h('tr', null, h('th', { scope: 'col' }, 'Action'), h('th', { scope: 'col' }, 'Keyboard'), h('th', { scope: 'col' }, 'Gamepad'))),
        h('tbody', null, CONTROLS.map(([action, keys, pad]) => h('tr', null,
          h('th', { scope: 'row' }, action),
          h('td', null, keys.map((k) => h('kbd', null, k))),
          h('td', null, pad)))))));

  // --- pause ------------------------------------------------------------------------------------
  const pauseInfo = h('p.pause-info');
  const pauseButtons = [
    button('menu-item.menu-main', 'Resume', resume),
    button('menu-item', 'Restart', () => { close(); o.onRestart?.(); }),
    button('menu-item', 'Settings', () => go('settings')),
    button('menu-item', 'Main menu', quit),
  ];
  const pauseEl = h('section.screen.screen-panel.screen-pause', { 'aria-label': 'Paused' },
    h('div.panel.panel-narrow', null, heading(null, 'Paused'), pauseInfo, h('nav.menu-list', null, pauseButtons)));

  // --- result -----------------------------------------------------------------------------------
  const resTitle = h('h2'), resBadge = h('span.result-badge', null, 'New record'), resTotal = h('div.result-total');
  const resRows = h('dl.result-rows');
  const resultButtons = [
    button('menu-item.menu-main', 'Again', () => { close(); o.onRestart?.(); }),
    button('menu-item', 'Choose track', () => { stack = ['title']; current = null; go('tracks'); }), // back from tracks leads to the title, never to the old result
    button('menu-item', 'Main menu', quit),
  ];
  const resultEl = h('section.screen.screen-panel.screen-result', { 'aria-label': 'Result' },
    h('div.panel.panel-narrow', null,
      h('header.screen-head', null, h('span.screen-step.result-track'), resTitle, resBadge),
      resTotal, resRows,
      h('nav.menu-list', null, resultButtons)));

  // --- frame: hints, back button, loading -------------------------------------------------------
  const backButton = button('hint-back', '', () => back(), { 'aria-label': 'Back' });
  backButton.append(h('kbd', null, 'Esc'), h('span.hint-pad', null, 'B'), ' Back');
  const hintSelect = h('span.hint', null, h('kbd', null, 'Enter'), h('span.hint-pad', null, 'A'), ' Select');
  const hintMove = h('span.hint', null, h('kbd', null, '↑↓←→'), ' Move');
  const hintCar = h('span.hint', null, h('kbd', null, '← →'), h('span.hint-pad', null, 'LB RB'), ' Change car');
  const hintGarage = h('span.hint', null, h('kbd', null, 'G'), h('span.hint-pad', null, 'Y'), ' Garage');
  const hintTabs = h('span.hint', null, h('kbd', null, 'Q E'), h('span.hint-pad', null, 'LB RB'), ' Tab');
  const hintChange = h('span.hint', null, h('kbd', null, '← →'), ' Change');
  const hints = h('footer.menu-hints', null, hintMove, hintCar, hintTabs, hintChange, hintGarage, hintSelect, backButton);
  const loadingText = h('span');
  const loadingEl = h('div.menu-loading', { hidden: true, role: 'status' }, h('span.loading-spin'), loadingText);

  const screens = {
    title: { el: titleEl, rows: () => titleButtons.map((b) => [b]), first: () => titleButtons[0], back: () => {} },
    tracks: { el: tracksEl, rows: () => [modeToggle.buttons, cards], first: () => cards.find((c) => c.dataset.id === picked.trackId) ?? cards[0], enter: refreshCards },
    cars: {
      el: carsEl,
      rows: () => [[carPicker], gearToggle.buttons, [garageButton], [raceButton]],
      first: () => { const f = carsFirst ?? raceButton; carsFirst = null; return f; },
      enter: () => { gearToggle.refresh(); showCar(); },
    },
    garage: {
      el: garageEl,
      rows: () => [tabButtons, ...garageTabs[tabIndex].rowEls.map((r) => [r]), [garageTabs[tabIndex].reset]],
      first: garageFirst,
      enter: enterGarage,
      back: leaveGarage,
    },
    settings: { el: settingsEl, rows: () => [[fovInput], graphicsToggle.buttons], first: () => fovInput, enter: () => { fovInput.value = fovNow(); fovValue.textContent = `${fovInput.value}°`; graphicsToggle.refresh(); } },
    controls: { el: controlsEl, rows: () => [[backButton]], first: () => backButton },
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
    hintTabs.hidden = name !== 'garage';
    hintChange.hidden = name !== 'garage';
    hintMove.hidden = name === 'controls';
    hintSelect.hidden = name === 'controls';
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

  const rowsOf = () => screens[current]?.rows().map((r) => r.filter((e) => !e.hidden && e.isConnected)).filter((r) => r.length) ?? [];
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

  /** Shoulder buttons (and Q/E in the garage): car on the car screen, tab in the garage, mode on the track screen. */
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
  function onKeyDown(e) {
    e.stopImmediatePropagation(); // runs first (window, capture): the game never hears this key
    if (e.ctrlKey || e.metaKey || e.altKey) return;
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
    } else if ((e.code === 'KeyQ' || e.code === 'KeyE') && current === 'garage' && !e.repeat) {
      e.preventDefault();
      shoulder(e.code === 'KeyE' ? 1 : -1);
    } else if (e.code === 'Space' && (e.repeat || document.activeElement === carPicker)) {
      e.preventDefault(); // the handbrake may still be held when the menu opens
    }
  }

  // Mouse: the hovered control takes the focus, so there is always exactly one highlight.
  el.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    const target = e.target.closest?.('button:not([tabindex="-1"]), input, [tabindex="0"]');
    if (target && el.contains(target) && target !== document.activeElement && !target.hidden) focusOn(target);
  });
  // A click on empty space must not drop the focus.
  el.addEventListener('mousedown', (e) => {
    if (!e.target.closest?.('button, input, [tabindex]')) e.preventDefault();
  });
  el.addEventListener('focusout', (e) => {
    if (visible && !el.contains(e.relatedTarget)) {
      // Focus left the menu (e.g. a click on the canvas): bring it back on the next frame.
      requestAnimationFrame(() => {
        if (visible && !el.contains(document.activeElement)) focusOn(screens[current]?.first() ?? backButton);
      });
    }
  });

  // --- gamepad ----------------------------------------------------------------------------------
  let padHeld = null;  // buttons down at the last poll; null = take the first poll as the baseline
  let padTimer = 0;
  let padRepeat = { dir: null, time: 0 };
  let lastPoll = 0;
  function pollPad() {
    if (!visible) return;
    padTimer = requestAnimationFrame(pollPad);
    const now = performance.now(), dt = Math.min(0.1, (now - lastPoll) / 1000);
    lastPoll = now;
    let pads = [];
    try { pads = navigator.getGamepads?.() ?? []; } catch { /* blocked by a permissions policy */ }
    const down = new Set();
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
    const fresh = baseline ? [] : [...down].filter((i) => !padHeld.has(i));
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
    showTitle() { stack = []; show('title'); },
    showPause(info) {
      stack = [];
      pauseInfo.textContent = info ? [info.trackName, info.mode === 'sim' ? 'Sim' : info.mode ? 'Arcade' : '', info.carName].filter(Boolean).join(' · ') : '';
      show('pause');
    },
    /**
     * @param {{trackId, trackName, mode, carId, carName, total, bestLap, laps, newRecord, record?,
     *   recordClass?: 'Stock'|'Tuned'}} r recordClass, if given, shows beside the record line
     */
    showResult(r) {
      result = r;
      stack = [];
      const pass = trackOf(r.trackId)?.kind === 'pass';
      const cls = r.recordClass ? String(r.recordClass) : '';
      const clsName = cls && cls[0].toUpperCase() + cls.slice(1).toLowerCase();
      const classTag = () => clsName && h(clsName === 'Tuned' ? 'span.result-class.is-tuned' : 'span.result-class', null, clsName);
      resultEl.querySelector('.result-track').textContent = `${r.trackName ?? ''} · ${r.mode === 'sim' ? 'Sim' : 'Arcade'}`;
      resTitle.textContent = 'Finish';
      resBadge.hidden = !r.newRecord;
      resBadge.textContent = clsName ? `New ${clsName.toLowerCase()} record` : 'New record';
      resTotal.textContent = formatTime(r.total);
      const rows = [
        [pass ? 'Run' : 'Laps', pass ? '1' : String(r.laps ?? '')],
        !pass && ['Best lap', formatTime(r.bestLap)],
        ['Car', r.carName ?? ''],
        !r.newRecord && r.record && ['Record', `${formatTime(r.record.time)} · ${carOf(r.record.carId)?.name ?? ''}`, classTag()],
      ].filter(Boolean);
      resRows.replaceChildren(...rows.flatMap(([k, v, tag]) => [h('dt', null, k), h('dd', null, v, tag)]));
      show('result');
    },
    /** Open a screen directly, e.g. 'tracks'. */
    show(name) { if (screens[name]) { stack = name === 'title' ? [] : ['title']; show(name); } },
    hide: close,
    /** Full-screen note while a track builds; null hides it. */
    loading(text) {
      loadingEl.hidden = !text;
      loadingText.textContent = text ?? '';
    },
    get visible() { return visible; },
    get screen() { return current; },
    get picked() { return { ...picked }; },
    get result() { return result; },
  };
}
