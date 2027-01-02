// DRIFTLINE menu: what moves between all screens. The screens live in js/ui/menu/ (docs/superpowers/plans/2026-12-31-menu-scene.md).
// One overlay over the live 3D background. While visible it takes every key press before the
// game sees it and polls the gamepad itself. Arrow keys / D-pad / left stick move the focus,
// Enter / A confirms, Esc / B goes one screen back. The mouse hovers and clicks.
// Look: one picture, one short list, one sentence.
import { h, formatCentis, toCentis, formatInt } from './dom.js';
import { createTitle, createWipe } from './menu/title.js';
import { createHome } from './menu/home.js';
import { createDrive, setupRows } from './menu/drive.js';
import { createOnline, cleanRoomCode, setupHeld, setupFor, roomNews } from './menu/online.js';
import { createGarage } from './menu/garage.js';
import { wrapStep } from './menu/list.js';
import { createSettings } from './menu/settings.js';
import { createPause } from './menu/pause.js';
import { createResult } from './menu/result.js';
import { TIME_NAMES, WEATHER_NAMES, roadOf, cleanConditions } from '../world/conditions.js';
import { defaultBuild } from '../car/build.js';

export { cleanNickname, cleanRoomCode, isRoomCode, defaultNickname } from './menu/online.js';

const PS_PER_KW = 1.35962; // metric horsepower

const CAR_INFO = {
  kaido86: { tag: 'Lightweight coupe', line: 'Light and forgiving. Easy to catch, happy at high revs.' },
  brawlerV8: { tag: 'Big-block muscle', line: 'Heavy with huge torque. Big, slow angles and lots of smoke.' },
  raijinGt: { tag: 'Straight-six coupe', line: 'Planted and quick. Turns in sharp and holds long, steady drifts.' },
  valkor: { tag: 'Twin-turbo coupe', line: 'Wide, fast and full of grip. Push it hard, then it slides with authority.' },
};
/** Where Esc leads, if that is not simply one screen back. */
const BACK_NAMES = { home: 'Title', pause: 'Resume', result: 'Main menu' };
const ROAD_NAMES = { dry: '', damp: ' in the damp', wet: ' in the wet' };

const PAD = { confirm: 0, back: 1, lb: 4, rb: 5, start: 9, up: 12, down: 13, left: 14, right: 15 };

const STICK = 0.55;                 // stick deflection that counts as a direction
const REPEAT_FIRST = 0.38, REPEAT_NEXT = 0.11; // s, held direction on the pad


const formatTime = (s) => formatCentis(toCentis(s));

/**
 * @param {HTMLElement} root
 * @param {object} o see CONTRACT.md "Menu". Extra, optional: conditions = { get(trackId) -> {time, weather},
 *   set(trackId, c) } for the Time and Weather rows, onHomeCar(carId, dir) when another car is taken, onPlace() when track, time or
 *   weather of the setup changed, onShot('drive'|'online'|'garage'|'settings')
 *   the picture that belongs to the chosen row of the main menu, onSound(name) for menu clicks, garage = { get(carId), set(carId, build, changed),
 *   numbers(carId, build) -> { hp, kg, ease, grip }, recordClass(build), focus?(part) } for the garage screen (no garage without it),
 *   view.lookSpeed() -> 0.2..3 and view.onLookSpeed(v) for the Look around sensitivity row (hidden without onLookSpeed);
 *   view.volume() -> 0..1 and view.onVolume(v) for the Volume row (hidden without onVolume);
 *   view.music() -> 0..1 and view.onMusic(v) for the Music row (0 = off, hidden without onMusic);
 *   view.ghost() -> boolean and view.onGhost(on) for the Ghost toggle (hidden without onGhost);
 *   view.hud() -> { map, gauge } (0.8..1.5) and view.onHud({ map?, gauge? }) for the HUD size rows (hidden without onHud);
 *   photo?({ car, look }, canvas) -> drawn already?: the car cut out, later if it must be taken first,
 *   online = { name() -> string, setName(n), create({ name }) -> Promise, join({ name, code }) -> Promise (both reject with Error(message), which
 *   is shown), room() -> null | { code, link, track, time, weather, traffic, max, race, draft (chosen, but not told yet), changing (on the way), players: [{ id, name, car, look, me, host, drives }] },
 *   setup({ track?, time?, weather?, traffic? }) the host's change, drive(), park() back from the run to the room page, cancel() leaves the room
 *   without navigating, active() -> in the run of a room, leave() out of the run to the main menu, race?() -> 'start'|'end'|null and
 *   toggleRace?() for the pause item "Start race" / "End race" } for the Online screens (none without it).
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
  // --- title and main menu ----------------------------------------------------------------------
  const online = o.online ?? null;
  const wipe = createWipe();
  const title = createTitle({ leave: leaveTitle });
  function leaveTitle() {
    if (current !== 'title' || wipe.running) return;
    sound('click');
    wipe.run(() => { if (current === 'title') show('home'); });
  }
  const savePicked = () => o.save?.set?.({ mode: picked.mode, manual: picked.manual });
  const base = { sound, focusOn: (t) => focusOn(t), onRow: (row) => showRow(row) };
  const home = createHome({
    ...base, notice: o.notice, onShot: o.onShot,
    room: () => online?.room?.() ?? null,
    go: { drive: () => go(inRoom() ? 'room' : 'drive'), online: () => go(inRoom() ? 'room' : 'online'), garage: () => go('garage'), settings: () => go('settings') },
    has: { online: !!online, garage: !!garage },
    sentence() { const t = trackOf(trackId()), c = conditionsOfTrack(t); return `${carOf(picked.carId)?.name} on ${t?.name}, ${TIME_NAMES[c.time].toLowerCase()}, ${WEATHER_NAMES[c.weather].toLowerCase()}`; },
    plate: () => { const spec = carOf(picked.carId); return { name: spec?.name ?? '', line: `${CAR_INFO[spec?.id]?.tag ?? ''}, ${numbersOf(spec.id).hp} hp` }; },
    changeCar,
  });

  // --- drive and garage -------------------------------------------------------------------------
  // What a run is for: in a room the room knows it, and every change goes there.
  const inRoom = () => !!online?.room?.();
  const trackId = () => online?.room?.()?.track ?? picked.trackId;
  const conditionsOfTrack = (t) => { const r = online?.room?.(); return cleanConditions(r?.track === t.id ? r : o.conditions?.get?.(t.id), t); };
  const held = () => setupHeld(online?.room?.() ?? null);
  const buildOf = (id) => ({ ...defaultBuild(id), ...(garage?.get?.(id) ?? {}) });
  /** hp, kg, drift ease of 10 and grip of a car with its parts. */
  function numbersOf(id, build = buildOf(id)) {
    const s = carOf(id);
    return garage?.numbers?.(id, build) ?? { hp: Math.round(s.powerKw * PS_PER_KW), kg: s.mass, ease: Math.round((s.driftEase ?? 0.5) * 10), grip: 100 };
  }
  function chooseCar(id, dir = 1) { picked.carId = id; sound('click'); o.onHomeCar?.(id, dir); }
  function changeCar(dir) {
    if (cars.length < 2) return false;
    chooseCar(cars[wrapStep(cars.findIndex((c) => c.id === picked.carId), dir, cars.length)].id, dir);
    return true;
  }
  /** How much traffic the room or the next run alone has. */
  const trafficNow = () => online?.room?.()?.traffic ?? view.traffic?.() ?? 'medium';
  /** The best the player has done there: on this kind of road, with this mode and class of car, among as much traffic. */
  function bestText(t) {
    const cls = garage?.recordClass?.(buildOf(picked.carId)) === 'Tuned' ? 'tuned' : 'stock', road = roadOf(conditionsOfTrack(t).weather);
    const b = (t.endless ? o.save?.bestChain?.(t.id, picked.mode, cls, road, trafficNow()) : o.save?.best?.(t.id, picked.mode, cls, road)) ?? null;
    if (t.endless && trafficNow() === 'none') return 'No chains on an empty road';
    if (!b) return `No best ${t.endless ? 'chain' : 'time'}${ROAD_NAMES[road]} yet`;
    return `Best${t.endless ? ' chain' : ''}${ROAD_NAMES[road]}: ${t.endless ? formatInt(b.total) : formatTime(b.time)}, ${carOf(b.carId)?.name ?? ''}`;
  }
  const setup = {
    picked, tracks, savePicked, trackId, held, shared: () => setupFor(online?.room?.()), go: (name) => go(name), has: { garage: !!garage },
    conditions: { get: (id) => conditionsOfTrack(trackOf(id)), set(id, c) { o.conditions?.set?.(id, c); if (inRoom()) online.setup(c); } },
    traffic: view.onTraffic && { get: trafficNow, set(traffic) { view.onTraffic(traffic); if (inRoom()) online.setup({ traffic }); } },
    carName: () => carOf(picked.carId)?.name ?? '', changeCar,
    setTrack(id) { picked.trackId = id; o.save?.set?.({ trackId: id }); if (inRoom()) online.setup({ track: id, ...cleanConditions(o.conditions?.get?.(id), trackOf(id)) }); o.onPlace?.(); },
    changed() { o.onPlace?.(); },
  };
  const driveScreens = createDrive({ ...base, ...setup, back: () => back(), start: startRace, carSign: () => home.plate(), car: () => ({ id: picked.carId, build: buildOf(picked.carId) }), photo: o.photo, best: bestText });
  const garageScreens = garage ? createGarage({
    ...base, garage, picked, cars, info: (id) => CAR_INFO[id] ?? {}, go: (name) => go(name), numbers: numbersOf, chooseCar, changeCar,
    from: () => ['room', 'drive'].find((name) => stack.includes(name)) ?? null,
    take() {
      // Back to the setup it was opened from, or on to it.
      const to = inRoom() ? 'room' : 'drive', at = stack.indexOf(to);
      stack = at < 0 ? ['home'] : stack.slice(0, at);
      sound('click');
      show(to, at >= 0);
    },
  }) : {};

  // --- online -----------------------------------------------------------------------------------
  const note = h('p.menu-note', { role: 'status', 'aria-live': 'polite', hidden: true });
  let noteTimer = 0;
  /** A short word above the foot: what just happened. An error stays until something else is done. */
  function tell(text, error = false) {
    clearTimeout(noteTimer);
    note.textContent = text; note.hidden = !text; note.classList.toggle('is-error', error);
    if (text && !error) noteTimer = setTimeout(() => { note.hidden = true; }, 4000);
  }
  let refreshRoom = () => {};
  const rooms = online ? createOnline({
    ...base, online, photo: o.photo, note: tell, go: (name) => go(name), close: () => close(),
    carName: (id = picked.carId) => carOf(id)?.name ?? '', trackOf,
    open(name) { if (!visible) return; stack = ['home']; show(name); },
    rows: setupRows({ ...setup, changed() { o.onPlace?.(); refreshRoom(); } }), onSetup(fn) { refreshRoom = fn; },
  }) : null;

  // --- pause and result -------------------------------------------------------------------------
  /** From the pause or a result to the setup of the next run. */
  const toSetup = () => { o.onQuit?.(); stack = ['home']; sound('click'); show('drive'); };
  const again = () => { sound('click'); close(); o.onRestart?.(); };
  const pauseScreen = createPause({
    ...base, resume, restart: again, setup: toSetup, settings: () => go('settings'), quit,
    room: () => (online?.active?.() ? online.room() : null), race: () => online?.race?.() ?? null,
    toggleRace() { online.toggleRace?.(); resume(); },
    park() { sound('click'); online.park?.(); }, leave() { sound('click'); online.leave?.(); },
  });
  const resultScreen = createResult({ ...base, again, setup: toSetup, quit, isPass: (id) => trackOf(id)?.kind === 'pass', carName: (id) => carOf(id)?.name ?? '' });

  // --- frame: hints, back button, loading -------------------------------------------------------
  const backButton = button('hint-back', '', () => back(), { 'aria-label': 'Back' });
  backButton.append(h('kbd', null, 'Esc'), h('span.hint-pad', null, 'B'), h('span.hint-text', null, 'Back'));
  const hint = (keys, pad, text) => h('span.hint', null, h('kbd', null, keys), pad && h('span.hint-pad', null, pad), h('span.hint-text', null, text));
  const hintSelect = hint('Enter', 'A', 'Select');
  const hintChange = hint('← →', null, 'Change');
  const say = h('p.menu-say', { 'aria-live': 'polite' }); // one sentence about the chosen row
  const hints = h('footer.menu-hints', null, say, hintChange, hintSelect, backButton);
  const loadingText = h('span.loading-text');
  const loadingPart = h('span.loading-part');
  const loadingPicture = h('canvas', { hidden: true, width: 1, height: 1, 'aria-hidden': 'true' });
  const loadingEl = h('div.menu-loading', { hidden: true, role: 'status' }, loadingPicture, loadingText, h('span.loading-spin'), loadingPart);

  const screens = {
    title: { el: title.el, rows: () => [[title.press]], first: () => title.press, back: leaveTitle },
    home: { ...home, back: () => { if (!wipe.running) { sound('click'); wipe.run(() => { if (current === 'home') show('title'); }); } } },
    ...driveScreens,
    ...garageScreens,
    ...createSettings({ ...base, view, picked, savePicked, inRun: () => stack.includes('pause'), go: (name) => go(name), backButton }),
    ...rooms?.screens,
    pause: pauseScreen,
    result: resultScreen,
  };
  for (const s of Object.values(screens)) s.el.hidden = true;

  const el = h('div.menu', { hidden: true }, h('div.menu-shade'), Object.values(screens).map((s) => s.el), hints, note, wipe.el);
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

  /** The foot: the row's sentence and what Enter does there. Without a row: the shown one again. */
  let shownRow = null;
  function showRow(row = shownRow) {
    shownRow = row;
    say.textContent = (typeof row?.say === 'function' ? row.say() : row?.say) ?? '';
    const fixed = !!row?.fixed?.();
    hintChange.hidden = !row?.step || fixed;
    hintSelect.hidden = !row?.enter || (fixed && !!row.step);
    hintSelect.lastChild.textContent = row?.hint ?? 'Select';
  }

  /** @param {boolean} [back] coming back to it: the row it was left from has the focus again */
  function show(name, back = false) {
    const s = screens[name];
    for (const [n, other] of Object.entries(screens)) other.el.hidden = n !== name;
    el.dataset.screen = name;
    current = name;
    s.enter?.();
    backButton.lastChild.textContent = BACK_NAMES[name] ?? 'Back';
    hints.hidden = name === 'title';
    showRow(null);
    open();
    focusOn(s.first(back) ?? backButton);
    o.onScreen?.(name);
  }

  function go(name) {
    if (stack.at(-1) === name) stack.pop(); // where one came from: no second step on the way back
    else if (current && current !== name) stack.push(current);
    sound('click');
    show(name);
  }

  function back() {
    const s = screens[current];
    if (!s) return;
    if (s.back) { s.back(); return; }
    s.leave?.();
    tell('');
    const to = stack.pop() ?? 'home';
    sound('click');
    show(to, true);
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
    show('home');
  }

  /** Hide without telling anyone but onScreen. */
  function close() {
    if (!visible) return;
    visible = false;
    current = null;
    wipe.stop();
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
    if ('radio' in next.dataset) next.click();
    else sound('click');
  }

  function confirm() {
    const active = focused();
    if (el.contains(active) && active._confirm) active._confirm();
    else if (el.contains(active) && active.tagName === 'BUTTON') active.click();
    else focusOn(screens[current]?.first() ?? backButton);
  }

  /** Shoulder buttons and Q, E: as left and right. */
  const shoulder = (step) => focused()?._lr?.(step);

  const KEY_DIRS = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };
  /** A text field of the menu (nickname, room code, room link): it gets the letters, not the menu. */
  const textField = (t) => !!t && t.tagName === 'INPUT' && t.type === 'text' && el.contains(t);
  function onKeyDown(e) {
    e.stopImmediatePropagation(); // runs first (window, capture): the game never hears this key
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (current === 'title') { // any key, but not the browser's own
      if (e.repeat || /^(F\d+|Shift|Control|Alt|Meta|OS)/.test(e.code)) return;
      e.preventDefault();
      leaveTitle();
      return;
    }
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
    } else if ((e.code === 'KeyQ' || e.code === 'KeyE') && !e.repeat) {
      e.preventDefault();
      shoulder(e.code === 'KeyE' ? 1 : -1);
    } else if (e.code === 'Space' && (e.repeat || document.activeElement?.getAttribute('role') === 'spinbutton')) {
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
      if (current === 'title') { leaveTitle(); break; }
      if (i === PAD.confirm) confirm();
      else if (i === PAD.back) back();
      else if (i === PAD.start) { if (current === 'pause') resume(); else confirm(); }
      else if (i === PAD.lb) shoulder(-1);
      else if (i === PAD.rb) shoulder(1);
    }
  }

  return {
    /** The car was switched outside the menu (at a pump): the car screen starts with it. */
    setCar(id) { if (cars.some((c) => c.id === id)) picked.carId = id; },
    showTitle() { stack = []; show('title'); },
    /** The main menu, e.g. after a run or a room. */
    showHome() { stack = []; show('home'); },
    showPause(info) { stack = []; pauseScreen.set(info); show('pause'); },
    /**
     * @param {{trackId, trackName, mode, carId, carName, total, bestLap, laps, newRecord, record?,
     *   recordClass?: 'Stock'|'Tuned', zones?: Array<{name: string, grade: string|null, best: string|null,
     *   newBest: boolean}>, zoneGrade?: string|null}} r zones, if given and not empty: a grade for each, with
     *   zoneGrade as the overall one
     */
    showResult(r) { result = r; stack = []; resultScreen.set(r); show('result'); },
    /**
     * Open the Online screen (no-op without o.online), or with a code (a ?room=CODE link) Join with the code filled in.
     * An error (e.g. "Connection to the room was lost") shows above the foot.
     * @param {{code?: string, error?: string}} [opts]
     */
    showOnline({ code, error } = {}) {
      if (!online) return;
      const c = cleanRoomCode(code ?? '');
      stack = ['home'];
      if (c) { rooms.setCode(c); stack.push('online'); show('join'); } else show('online');
      if (error) tell(String(error), true);
    },
    /** Something happened in the room while the menu is open: { type: 'joined'|'left'|'host'|'car'|'drive'|'park'|'setup'|'grid'|'over', name? }. */
    roomNews(e) {
      const room = online?.room?.();
      if (!visible || !room) return;
      const text = roomNews(e, room, (id) => trackOf(id)?.name ?? '');
      if (text) tell(text);
      if (e.type === 'setup' || e.type === 'host') o.onPlace?.();
      if (current === 'track' && held()) { back(); return; } // it is not theirs to choose any more
      if (current === 'room') refreshRoom(); else if (current === 'home') home.enter(); else if (current === 'pause') pauseScreen.refresh();
      if (marked?.closest('[hidden]')) focusOn(screens[current].first()); // e.g. Start race, once the race is on
      if (['room', 'home', 'pause'].includes(current)) showRow();
    },
    /** Open a screen directly, e.g. 'drive'. */
    show(name) { if (screens[name]) { stack = name === 'title' || name === 'home' ? [] : ['home']; show(name); } },
    hide: close,
    /** Keep what is on the game's canvas now behind the next loading note (call it right after drawing). */
    keepPicture(canvas) {
      loadingPicture.width = Math.min(1920, canvas.width); loadingPicture.height = Math.round(loadingPicture.width * canvas.height / canvas.width);
      loadingPicture.getContext('2d').drawImage(canvas, 0, 0, loadingPicture.width, loadingPicture.height);
      loadingPicture.hidden = false;
    },
    /** Full-screen note while a track builds: its name, and what it is at; null hides it. */
    loading(text, part = '') {
      if (!text) { loadingPicture.hidden = true; loadingPicture.width = loadingPicture.height = 1; }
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
