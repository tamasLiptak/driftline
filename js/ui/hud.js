// DRIFTLINE HUD in the look of the menu (css/hud.css): big slanted words on the picture, white slabs with a pink edge.
// Top left: the time over a pink line, the times to beat under it. Top right: the way to go (lap, distance or place) over a
// line that fills with the run. Top centre: one message at a time, the drift points beneath. Bottom left: the map, out of the
// edge of the screen. Bottom right: gear and speed over the rpm bar, the boost under it.
// Reads car, drift and race state; writes to the DOM only when a shown value changes, at most once
// per element and frame, and never reads layout in the frame loop.
import { h, onChange, textSetter, classSetter, formatCentis, toCentis, formatInt } from './dom.js';
import { createMinimap } from './minimap.js';
import { createRaceHud } from './raceHud.js';
import { createBoostBar } from './boostBar.js';
import { createHudMotion } from './hudMotion.js';

const SHIFT_ZONE = 0.9;      // share of redline where the red zone starts
const MIN_BOOST = 10;        // % needed to fire
const MIN_POINTS = 20;       // a shorter clean drift gets no message
const TOAST_MS = 2200;
const POP_MS = 220;
const FINISH_CALLS = [500, 100]; // m before the end of a pass

// Message priority in the band. A message is held for HOLD_MS[prio]; a weaker one arriving meanwhile is
// dropped (a zone grade is queued instead), a stronger one replaces it (a replaced grade comes back after).
const PRIO = { drift: 0, info: 1, zoneEnter: 1, zoneExit: 2, lap: 3 };
const HOLD_MS = [0, 900, 1700, 1700];

/**
 * CSS tone of a drift zone grade: 's' (violet, best), 'a' (white), 'b' (dim white), 'c' (dim), 'none'.
 * @param {string|null|undefined} grade 'S'|'A'|'B'|'C' or null
 */
/** Label of the best time row: 'Best' on a circuit, 'Record' on a pass, with the road when it is not dry. */
export function recordLabel(pass, road = 'dry') {
  const base = pass ? 'Record' : 'Best';
  return road === 'damp' ? `${base} · Damp` : road === 'wet' ? `${base} · Wet` : base;
}

export function gradeTone(grade) {
  const g = typeof grade === 'string' ? grade.toUpperCase() : '';
  return g === 'S' || g === 'A' || g === 'B' || g === 'C' ? g.toLowerCase() : 'none';
}

/**
 * Band text for a ZoneEvent, or null for anything else.
 * @param {{type: string, zone?: {name?: string}, grade?: string|null, points?: number, wall?: boolean}|null} e
 * @returns {{title: string, detail: string, kind: string, prio: number}|null}
 */
export function zoneBand(e) {
  const name = e?.zone?.name ?? '';
  if (e?.type === 'zone-enter') return { title: name || 'Drift zone', detail: name ? 'Drift zone' : '', kind: 'zone', prio: PRIO.zoneEnter };
  if (e?.type !== 'zone-exit') return null;
  const tone = gradeTone(e.grade);
  const score = tone === 'none' ? 'No drift' : formatInt(Math.max(0, Math.round(e.points ?? 0)));
  return {
    title: tone === 'none' ? '–' : tone.toUpperCase(),
    detail: [name, score, e.wall ? 'Wall' : ''].filter(Boolean).join('  '),
    kind: `grade is-grade-${tone}`,
    prio: PRIO.zoneExit,
  };
}

/**
 * What one row of the online player list shows.
 * @param {{name?: string, score?: number, grade?: string|null, me?: boolean, tandem?: boolean, info?: string}} p info replaces
 *   the score (online race: gap or finish time)
 * @param {number} i place in the list as sorted by the caller (0 = first)
 * @returns {{rank: string, name: string, score: string, grade: string, tone: string, me: boolean, tandem: boolean}}
 */
export function playerRow(p, i) {
  const tone = gradeTone(p?.grade);
  const score = Number(p?.score);
  return {
    rank: String(i + 1),
    name: String(p?.name ?? '').slice(0, 16) || '?',
    score: p?.info ?? formatInt(Number.isFinite(score) ? Math.max(0, Math.round(score)) : 0),
    grade: tone === 'none' ? '' : tone.toUpperCase(),
    tone,
    me: !!p?.me,
    tandem: !!p?.tandem,
  };
}

/** Room label over the player list, e.g. "ROOM ABCDE · 3/8"; '' for no room. */
export function roomLabel(room) {
  if (!room?.code) return '';
  const n = Number.isFinite(room.players) ? room.players : 0;
  return Number.isFinite(room.max) ? `ROOM ${room.code} · ${n}/${room.max}` : `ROOM ${room.code} · ${n}`;
}

/** Session time as m:ss, or h:mm:ss from an hour on. */
export function formatClock(seconds) {
  const s = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const two = (n) => String(n).padStart(2, '0');
  const hours = Math.floor(s / 3600), minutes = Math.floor((s % 3600) / 60);
  return hours ? `${hours}:${two(minutes)}:${two(s % 60)}` : `${minutes}:${two(s % 60)}`;
}

/** Zone grade counts for the scoreboard, S A B C; null when the entry has none. */
export function gradeCounts(grades) {
  if (!grades || typeof grades !== 'object') return null;
  return ['S', 'A', 'B', 'C'].map((g) => {
    const n = Number(grades[g] ?? grades[g.toLowerCase()]);
    return Number.isFinite(n) && n > 0 ? String(Math.floor(n)) : '0';
  });
}

/**
 * Band title after a lap. An online session (endless laps) only counts: "Lap N".
 * @param {number} lap the lap now being driven
 * @param {number} laps laps of the race
 * @param {boolean} [session]
 */
export function lapTitle(lap, laps, session = false) {
  if (session) return lap > 0 ? `Lap ${lap}` : 'Lap';
  return lap >= laps ? 'Final lap' : lap > 0 ? `Lap ${lap}/${laps}` : 'Lap';
}

const percent = (v) => Math.min(100, Math.max(0, Number.isFinite(v) ? v : 0));
const reducedMotion = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;

/** Setter for a bar: how much of it shows, 0..100 %, in visible steps of half a percent. */
function barSetter(el) {
  const set = onChange((v) => { el.style.clipPath = `inset(0 ${v}% 0 0)`; });
  return (pct) => set(100 - Math.round(percent(pct) * 2) / 2);
}

/** What kind of race a track runs: open pass with one run, or a circuit with laps. */
function raceShape(track) {
  const pass = track?.closed === false || track?.def?.kind === 'pass';
  const laps = track?.laps ?? track?.def?.laps ?? (pass ? 1 : 3);
  return { pass, laps: Math.max(1, laps) };
}

/** Gauge: the gear on a white slab, the speed, a bar of rpm up to the redline (pink where it is time to shift) and the boost. */
function createGauge() {
  const rpm = h('i'), boostValue = h('span');
  const boost = createBoostBar();
  const speed = h('b.g-speed'), gear = h('b.g-gear'), modeLine = h('span.g-mode');
  const turnLeft = h('i.g-turn.is-left'), turnRight = h('i.g-turn.is-right'); // turn signals
  const read = h('div.g-read', null, turnLeft, gear, turnRight, speed, h('span.g-unit', null, 'km/h'));
  const el = h('div.hud-gauge', { role: 'img', 'aria-label': 'Speed, gear, rpm and boost' },
    read,
    h('div.g-rpm', null, rpm),
    h('div.g-boost', null, boost.el),
    h('div.g-foot', null, modeLine, h('span.g-charge', null, 'Boost ', boostValue)));
  return { el, read, rpm, boost, boostValue, speed, gear, modeLine, turnLeft, turnRight };
}

/**
 * Online parts of the HUD: the small player list at the right edge with the room label above it, and
 * the full scoreboard in the centre. Rows are pooled; every cell writes only when its text changes.
 */
function createOnline() {
  const label = h('span.hud-label.players-room');
  const rows = h('ol.players-rows');
  const list = h('div.hud-players', { hidden: true, 'aria-label': 'Players' }, label, rows);
  const pool = [];
  function listRow() {
    const rank = h('span.pl-rank'), name = h('span.pl-name'), tag = h('span.pl-tag', null, 'Tandem');
    const grade = h('span.pl-grade'), score = h('span.pl-score');
    const li = h('li.pl-row', null, rank, h('span.pl-who', null, name, tag), grade, score);
    return {
      li,
      rank: textSetter(rank), name: textSetter(name), score: textSetter(score), grade: textSetter(grade),
      tone: onChange((t) => { grade.className = `pl-grade is-grade-${t}`; }),
      me: classSetter(li, 'is-me'), tandem: classSetter(li, 'is-tandem'), hidden: onChange((v) => { li.hidden = v; }),
    };
  }

  const boardTime = h('span.board-time'), boardRoom = h('span.board-room');
  const boardRows = h('tbody');
  const board = h('div.hud-board', { hidden: true, role: 'dialog', 'aria-label': 'Scoreboard' },
    h('div.board-head', null, h('div.board-title', null, h('span.hud-label', null, 'Session'), boardRoom),
      h('div.board-clock', null, h('span.hud-label', null, 'Time'), boardTime)),
    h('table.board-table', null,
      h('thead', null, h('tr', null, h('th.b-rank', { scope: 'col' }, '#'), h('th.b-name', { scope: 'col' }, 'Driver'),
        ...['S', 'A', 'B', 'C'].map((g) => h(`th.b-g.is-grade-${g.toLowerCase()}`, { scope: 'col' }, g)),
        h('th.b-score', { scope: 'col' }, 'Score'))),
      boardRows));
  const boardPool = [];
  function boardRow() {
    const cells = [h('td.b-rank'), h('td.b-name'), h('td.b-g'), h('td.b-g'), h('td.b-g'), h('td.b-g'), h('td.b-score')];
    const name = cells[1];
    const tag = h('span.pl-tag', null, 'Tandem');
    const nameText = h('span');
    name.append(nameText, tag);
    const tr = h('tr', null, cells);
    return {
      tr,
      cells: [textSetter(cells[0]), textSetter(nameText), ...cells.slice(2).map(textSetter)],
      me: classSetter(tr, 'is-me'), tandem: classSetter(tr, 'is-tandem'), hidden: onChange((v) => { tr.hidden = v; }),
    };
  }

  let players = [];
  let room = null;
  let started = 0;        // performance.now() when the room was set
  let boardOn = false;
  let clockTimer = 0;
  const roomText = textSetter(label), boardRoomText = textSetter(boardRoom);
  const clockText = textSetter(boardTime);

  function renderList() {
    while (pool.length < players.length) { const r = listRow(); pool.push(r); rows.append(r.li); }
    pool.forEach((r, i) => {
      const p = players[i];
      r.hidden(!p);
      if (!p) return;
      const v = playerRow(p, i);
      r.rank(v.rank); r.name(v.name); r.score(v.score); r.grade(v.grade); r.tone(v.tone);
      r.me(v.me); r.tandem(v.tandem);
    });
  }
  function renderClock() { clockText(formatClock((performance.now() - started) / 1000)); }
  function renderBoard() {
    if (!boardOn) return;
    while (boardPool.length < players.length) { const r = boardRow(); boardPool.push(r); boardRows.append(r.tr); }
    boardPool.forEach((r, i) => {
      const p = players[i];
      r.hidden(!p);
      if (!p) return;
      const v = playerRow(p, i);
      const counts = gradeCounts(p.grades) ?? ['–', '–', '–', '–'];
      [v.rank, v.name, ...counts, v.score].forEach((text, j) => r.cells[j](text));
      r.me(v.me); r.tandem(v.tandem);
    });
    renderClock();
  }
  function setBoard(on) {
    boardOn = !!on && !!room;
    board.hidden = !boardOn;
    clearInterval(clockTimer);
    clockTimer = 0;
    if (boardOn) { renderBoard(); clockTimer = setInterval(renderClock, 500); }
  }

  return {
    list, board,
    setPlayers(next) {
      players = Array.isArray(next) ? next : [];
      renderList();
      renderBoard();
    },
    setRoom(r) {
      if (!r?.code) {
        room = null;
        list.hidden = true;
        setBoard(false);
        return;
      }
      if (!room) started = Number.isFinite(r.started) ? r.started : performance.now();
      room = r;
      list.hidden = false;
      roomText(roomLabel(r));
      boardRoomText(`Room ${r.code} · ${Number.isFinite(r.players) ? r.players : players.length}${Number.isFinite(r.max) ? `/${r.max}` : ''}`);
    },
    setBoard,
    dispose() { clearInterval(clockTimer); },
  };
}

/**
 * @param {HTMLElement} root
 * @param {object} track
 * @param {{zones?: Array<{start: number, end: number}>}} [o] drift zones shown on the map
 */
export function createHud(root, track, { zones = [] } = {}) {
  let arriving = 0;         // timer while the display fades in
  let map = createMinimap(track, { zones });
  let shape = raceShape(track);
  let record = null;   // best total time on this track and mode, shown on a pass
  let runTrack = track;
  let liveRace = null; // the race object last seen in update(), for event texts
  const span = (cls, text) => h(`span.${cls}`, null, text);

  // Top left: the time, and the times to beat.
  const time = h('b.hud-big'), lastLabel = h('dt'), last = h('dd'), bestLabel = h('dt'), best = h('dd');
  const timeRows = h('dl', null, lastLabel, last, bestLabel, best);
  const timeBox = h('div.hud-time', null, time, timeRows);

  // Top right: the way to go.
  const way = h('b.hud-big'), wayUnit = span('hud-unit'), wayLabel = span('way-label');
  const wayBox = h('div.hud-way', null, h('p', null, wayLabel, way, wayUnit));

  // Top centre: the message band, drift points beneath.
  const toastTitle = h('strong'), toastDetail = span('band-detail');
  const toastGap = span('band-gap'); // gap to the ghost: green ahead, red behind
  const toast = h('div.band.band-toast', { role: 'status' }, toastTitle, toastDetail, toastGap);
  const hintTitle = h('strong'), hintDetail = span('band-detail');
  const hint = h('div.band.band-hint', { role: 'status' }, hintTitle, hintDetail);
  const bandBox = h('div.hud-band', null, toast, hint);

  // In the traffic mode the same place shows the chain: total, factor, the last close pass and the time until it is banked.
  const chainNote = span('chain-note'), chainLeft = span('chain-left');
  const score = span('drift-score'), mult = span('drift-mult'), angle = span('drift-angle');
  const driftPop = h('div.drift-pop', null,
    h('div.drift-line', null, score, mult),
    h('div.drift-sub', null, angle, chainNote),
    h('div.chain-time', null, chainLeft));
  const driftBox = h('div.hud-drift', null, driftPop);

  const g = createGauge();
  const online = createOnline();
  const raceHud = createRaceHud();
  const el = h('div.hud', null, h('div.hud-shade'), timeBox, wayBox, bandBox, driftBox, map.el, g.el, online.list, online.board, raceHud.table, raceHud.count);
  root.append(el);
  const ride = createHudMotion(el, [
    { of: () => timeBox, on: () => timeRows, x: -1, y: -1, depth: 0.75, omega: 17, damping: 0.75 }, { of: () => wayBox, x: 1, y: -1, depth: 0.8, omega: 15, damping: 0.7 },
    { of: () => map.el, on: () => map.el.lastElementChild, x: -1, y: 1, depth: 0.8, omega: 11, damping: 0.7 }, { of: () => g.el, on: () => g.read, x: 1, y: 1, depth: 0.9, omega: 12.5, damping: 0.65 },
    { of: () => online.list, x: 1, y: 0, depth: 0.7, omega: 10, damping: 0.75 },
    { of: () => bandBox, x: 0, y: -1, depth: 0.5, omega: 20, damping: 0.8 }, { of: () => driftBox, x: 0, y: -1, depth: 0.6, omega: 18, damping: 0.75 },
  ]);
  let place = null;    // online race: { place, of }, shown instead of the progress
  let session = false; // online session: endless laps, lap progress, no finish calls (setSession)
  let chain = null;     // the chain of the traffic mode (setChain): shown instead of drift points, laps and progress
  let bestChain = 0;    // the saved best one
  let noteAnimation = null;
  let road = 'dry';     // road state of the run: the record shown is the one of this road (setTrack)

  function labelRows() {
    lastLabel.textContent = chain ? 'This run' : 'Last';
    bestLabel.textContent = chain ? 'Best chain' : recordLabel(shape.pass, road);
    lastLabel.hidden = last.hidden = shape.pass && !chain;
    el.classList.toggle('is-chain', !!chain);
  }
  labelRows();

  const set = {
    last: textSetter(last), best: textSetter(best),
    way: textSetter(way), wayUnit: textSetter(wayUnit), wayLabel: textSetter(wayLabel),
    time: onChange((cs) => { time.textContent = formatCentis(cs); }),
    angle: textSetter(angle), mult: textSetter(mult),
    score: onChange((n) => { score.textContent = formatInt(n); }),
    drifting: classSetter(driftBox, 'is-on'), chainLow: classSetter(driftBox, 'is-low'),
    chainLeft: onChange((v) => { chainLeft.style.transform = `scaleX(${v})`; }),
    gear: textSetter(g.gear), speed: textSetter(g.speed), modeLine: textSetter(g.modeLine),
    turnLeft: classSetter(g.turnLeft, 'is-lit'), turnRight: classSetter(g.turnRight, 'is-lit'),
    // One class string for the gauge, so its states cost one write per frame at most.
    state: onChange((cls) => { g.el.className = cls; }),
    rpm: barSetter(g.rpm), boostValue: textSetter(g.boostValue),
    hint: onChange((key) => {
      bandBox.classList.toggle('has-hint', key !== '');
      if (key === 'wrongWay') { hintTitle.textContent = 'Wrong way'; hintDetail.textContent = 'Turn around'; }
      if (key === 'missed') { hintTitle.textContent = 'Checkpoint missed'; hintDetail.textContent = 'Drive back to the marked checkpoint or reset the car'; }
    })
  };

  let toastAnimation = null;
  let popAnimation = null;
  let lastBest = null;
  let calls = new Set(); // finish calls already made on this run

  /** gap: seconds to the ghost at this event (negative = ahead), or null for none. */
  function showToast(title, detail, kind, gap = null) {
    toastTitle.textContent = title;
    toastDetail.textContent = detail;
    toastGap.textContent = gap == null ? '' : `${gap < 0 ? '\u2212' : '+'}${Math.abs(gap).toFixed(2)} s`;
    toastGap.className = gap == null ? 'band-gap' : `band-gap ${gap < 0 ? 'is-ahead' : 'is-behind'}`;
    toast.className = `band band-toast is-${kind}`;
    toastAnimation?.cancel();
    const off = reducedMotion?.matches ? 'none' : 'translateX(-3em)';
    toastAnimation = toast.animate([
      { opacity: 0, transform: off }, { opacity: 1, transform: 'none', offset: 0.07, easing: 'linear' }, { opacity: 1, transform: 'none', offset: 0.86 }, { opacity: 0, transform: 'none' }
    ], { duration: TOAST_MS, easing: 'cubic-bezier(0.1, 0.8, 0.2, 1)' });
  }

  // Priorities (PRIO, HOLD_MS): event-driven only, nothing here runs per frame.
  let held = { until: 0, prio: -1, args: null };
  // Messages that had to wait for a stronger one (a few at most, stale ones dropped), shown one after another.
  const QUEUE_MAX = 3, QUEUE_STALE_MS = 4000;
  const queue = [];
  let queueTimer = 0;
  function later(prio, args, delay) {
    if (queue.length >= QUEUE_MAX) queue.shift();
    queue.push({ prio, args, at: performance.now() });
    if (!queueTimer) queueTimer = setTimeout(drain, Math.max(0, delay) + 20);
  }
  function drain() {
    queueTimer = 0;
    const now = performance.now();
    while (queue.length && now - queue[0].at > QUEUE_STALE_MS) queue.shift();
    const next = queue.shift();
    if (next) post(next.prio, ...next.args);
    if (queue.length && !queueTimer) queueTimer = setTimeout(drain, Math.max(0, held.until - performance.now()) + 20);
  }
  function dropQueue() {
    clearTimeout(queueTimer);
    queueTimer = 0;
    queue.length = 0;
    held = { until: 0, prio: -1, args: null };
  }
  /** Show a message unless a stronger one is still held; a zone grade waits for its turn instead. */
  function post(prio, title, detail, kind, gap = null) {
    const now = performance.now();
    const busy = now < held.until;
    if (busy && prio < held.prio) {
      // Drift bank/lost messages are moment feedback (they only repeat the drift points); everything else waits.
      if (prio >= PRIO.info) later(prio, [title, detail, kind, gap], held.until - now);
      return;
    }
    if (busy && held.prio === PRIO.zoneExit && prio > PRIO.zoneExit) later(PRIO.zoneExit, held.args, HOLD_MS[prio]);
    showToast(title, detail, kind, gap);
    held = { until: now + HOLD_MS[prio], prio, args: [title, detail, kind, gap] };
  }

  /** Short, small pop of the drift points when a new drift starts. Off with reduced motion. */
  function popDrift() {
    if (reducedMotion?.matches || typeof driftPop.animate !== 'function') return;
    popAnimation?.cancel();
    popAnimation = driftPop.animate([
      { transform: 'scale(1.07)' }, { transform: 'scale(1)' }
    ], { duration: POP_MS, easing: 'cubic-bezier(0.2, 0.8, 0.3, 1)' });
  }

  return {
    /** Short neutral message, e.g. after changing the camera. */
    notice(title, detail = '') { post(PRIO.lap, title, detail, 'info'); }, // asked for: never dropped

    /** Refresh all values. Call once per frame. motion: what pushes the driver (js/car/driverMotion.js), yaw: of the drawn car, dt s: the display rides along. */
    update({ car, drift, race, manual, mode: driveMode, signals = null, motion = null, yaw = car.yaw, dt = 0 }) {
      ride.update(motion, yaw, dt);
      liveRace = race;
      set.speed(Math.round(Math.abs(car.speed) * 3.6));
      set.gear(car.gear < 0 ? 'R' : car.gear === 0 ? 'N' : car.gear);
      const rpm = percent(car.rpm * 100) / 100;
      set.rpm(rpm * 100);
      set.modeLine(`${driveMode === 'sim' ? 'Sim' : 'Arcade'} · ${manual ? 'Manual' : 'Auto'}`);

      set.turnLeft((signals?.left ?? 0) > 0.5);
      set.turnRight((signals?.right ?? 0) > 0.5);

      const boost = percent(drift.boost);
      g.boost.update(boost / 100, car.boosting > 0.05);
      set.boostValue(String(Math.round(boost)));
      const hot = rpm >= SHIFT_ZONE;
      set.state('hud-gauge'
        + (hot ? ' is-hot' : '')
        + (manual && hot && car.gear > 0 ? ' is-shift' : '')
        + (boost >= MIN_BOOST ? ' is-ready' : '')
        + (car.boosting > 0.05 ? ' is-firing' : ''));

      if (chain) {
        set.drifting(chain.active);
        if (chain.active) {
          set.score(chain.total);
          set.mult(`×${chain.factor}`);
          set.angle(drift.active ? `${Math.round(drift.angleDeg)}°` : '');
          set.chainLeft(Math.round(chain.left * 100) / 100);
          set.chainLow(chain.left < 0.35);
        }
      } else set.drifting(drift.active);
      if (drift.active && !chain) {
        set.angle(`${Math.round(drift.angleDeg)}°`);
        set.score(Math.round(drift.score));
        set.mult(`×${Math.round(drift.multiplier * 10) / 10}`);
      }

      const showWay = (label, value, unit) => { set.wayLabel(label); set.way(value); set.wayUnit(unit); };
      if (place) showWay('Position', String(place.place), `/${place.of}`);
      set.time(toCentis(chain ? race.run?.time ?? 0 : race.totalTime ?? race.lapTime));
      if (chain) {
        if (!place) showWay('Distance', ((race.run?.dist ?? 0) / 1000).toFixed(1), 'km');
        set.best(formatInt(bestChain));
        set.last(formatInt(chain.best));
      } else if (shape.pass) {
        const left = race.finished ? 0 : Math.max(0, (runTrack.length ?? 0) - Math.max(race.progress ?? 0, runTrack.startDist ?? 0));
        if (!place) showWay('To finish', left >= 1000 ? (left / 1000).toFixed(1) : String(Math.ceil(left / 10) * 10), left >= 1000 ? 'km' : 'm');
        set.best(formatCentis(toCentis(record)));
        if (race.running && !race.finished && !session) {
          for (const m of FINISH_CALLS) {
            if (left <= m && !calls.has(m)) {
              for (const other of FINISH_CALLS) if (other >= m) calls.add(other);
              post(PRIO.info, `${m} m to finish`, '', 'info');
            }
          }
          if (left > FINISH_CALLS[0] + 100) calls.clear(); // a restart or a long reset
        }
      } else {
        if (!place) showWay('Lap', String(session ? race.lap : Math.min(race.lap, shape.laps)), session ? '' : `/${shape.laps}`);
        set.last(formatCentis(toCentis(race.lastLap)));
        set.best(formatCentis(toCentis(race.bestLap)));
      }
      lastBest = race.bestLap;
      set.hint(race.wrongWay ? 'wrongWay' : race.missed ? 'missed' : '');
      map.update(car, race);
    },

    /** @param {object|null} e DriftEvent */
    onDriftEvent(e) {
      if (!e) return;
      if (e.type === 'start') { popDrift(); return; }
      if (e.type !== 'end') return;
      if (e.reason !== 'clean') post(PRIO.drift, e.reason === 'wall' ? 'Wall hit' : 'Spun out', 'Drift points lost', 'lost');
      else if (!chain && e.score >= MIN_POINTS) post(PRIO.drift, `${formatInt(e.score)} points`, 'Clean drift', 'bank');
    },

    /** Events of the chain (js/game/chain.js); a bank with `record` beat the saved best chain. */
    onChainEvent(e) {
      if (!e) return;
      if (e.type === 'pass') {
        chainNote.textContent = `${e.drift ? 'Drift pass' : 'Close pass'} +${e.points}`;
        noteAnimation?.cancel();
        noteAnimation = chainNote.animate?.([{ opacity: 1 }, { opacity: 1, offset: 0.7 }, { opacity: 0 }], { duration: 1300, fill: 'forwards' }) ?? null;
        popDrift();
      } else if (e.type === 'bank') post(PRIO.zoneExit, `${formatInt(e.total)} points`, e.record ? 'New best chain' : 'Chain banked', e.record ? 'best' : 'bank');
      else if (e.type === 'lost') post(PRIO.zoneExit, 'Chain lost', `${formatInt(e.total)} points`, 'lost');
    },

    /** The traffic mode: show this chain instead of laps, progress and drift points; null: a normal run. best: the saved best chain. */
    setChain(c, best = 0) {
      chain = c;
      bestChain = best;
      chainNote.textContent = '';
      labelRows();
    },

    /** @param {object|null} e RaceEvent */
    onRaceEvent(e) {
      if (e?.type === 'finish') {
        const fast = !place && (record == null || e.time < record); // the first finish is a record too
        post(PRIO.lap, 'Finish', `${formatCentis(toCentis(e.time))}${fast ? '  New record' : ''}`, fast ? 'best' : 'info', e.ghostGap ?? null);
        return;
      }
      // A checkpoint shows only the gap to the ghost, when there is one.
      if (e?.type === 'checkpoint' && e.ghostGap != null) { post(PRIO.info, 'Ghost', '', 'info', e.ghostGap); return; }
      if (e?.type !== 'lap') return;
      const lap = session ? liveRace?.lap ?? 0 : Math.min(liveRace?.lap ?? 0, shape.laps);
      const title = lapTitle(lap, shape.laps, session);
      const delta = lastBest == null || e.best ? null : e.time - lastBest;
      const detail = [
        formatCentis(toCentis(e.time)),
        e.best ? 'Best lap' : delta == null ? '' : `+${Math.abs(delta).toFixed(2)} s`
      ].filter(Boolean).join('  ');
      post(PRIO.lap, title, detail, e.best ? 'best' : 'info', e.ghostGap ?? null);
    },

    /**
     * Drift zone messages: the zone name on entry, the grade big with points on exit. A grade wins over
     * a drift or checkpoint message at the same moment and waits behind a lap or finish message.
     * @param {object|null} e ZoneEvent
     */
    onZoneEvent(e) {
      const band = zoneBand(e);
      if (band) post(band.prio, band.title, band.detail, band.kind);
    },

    /** Drop the running message, e.g. after a restart. */
    clear() {
      ride.reset();
      toastAnimation?.cancel();
      popAnimation?.cancel();
      chainNote.textContent = '';
      dropQueue();
      calls = new Set();
    },

    /** @param {boolean} [softly] it fades in (after the intro); css/hud.css has the time */
    setVisible(v, softly = false) {
      el.hidden = !v;
      clearTimeout(arriving); el.classList.toggle('is-arriving', v && softly);
      if (v && softly) arriving = setTimeout(() => el.classList.remove('is-arriving'), 1200); // what appears later has its own way in
    },

    /** Put more elements into the HUD: they hide with it. */
    add(...nodes) { el.append(...nodes); },

    /** Drop waiting messages (pause: they would show behind the menu). */
    dropMessages() { dropQueue(); },

    /**
     * Switch to another track: new map, lap count or run progress.
     * @param {object} track
     * @param {{record?: number|null, zones?: Array<{start: number, end: number}>}} [o] best total time so far,
     *   shown on a pass; drift zones shown on the map
     */
    setTrack(track, o = {}) {
      runTrack = track;
      shape = raceShape(track);
      record = o.record ?? null;
      road = o.road ?? 'dry';
      const old = map;
      map = createMinimap(track, { zones: o.zones ?? [] });
      old.el.replaceWith(map.el);
      old.dispose();
      labelRows();
      toastAnimation?.cancel();
      dropQueue();
      calls = new Set();
    },

    /** Best total time to show on a pass, e.g. after the mode changed. */
    setRecord(time) { record = time ?? null; },

    /**
     * Online session on or off. On: the lap box shows only the lap number, progress is this lap's own,
     * lap messages say "Lap N", and a pass makes no "500 m to finish" calls. setTrack() keeps it.
     * @param {boolean} on
     */
    setSession(on) {
      session = !!on;
      calls = new Set();
    },

    /** Online race: own place and number of cars, or null for the normal progress. */
    setPlace(p) { place = p; },

    /** Start count in the centre, '' for none. */
    setCount(text) { raceHud.setCount(text); },

    /** Result table of an online race, see js/ui/raceHud.js; null hides it. */
    setResult(rows, o) { raceHud.setResult(rows, o); },

    /**
     * Online player list at the right edge, sorted by the caller. Call at most a few times a second.
     * @param {Array<{id: any, name: string, score: number, grade: string|null, me: boolean, tandem: boolean,
     *   grades?: {S?: number, A?: number, B?: number, C?: number}}>} list
     */
    setPlayers(list) { online.setPlayers(list); },

    /** Full scoreboard in the centre (Tab / View), only while a room is set. */
    showScoreboard(on) { online.setBoard(on); },

    /**
     * Room label over the player list ("ROOM ABCDE · 3/8"); null hides list, label and scoreboard.
     * @param {{code: string, players: number, max: number, started?: number}|null} room started:
     *   performance.now() of the session start for the scoreboard clock (default: the first call)
     */
    setRoom(room) { online.setRoom(room); },

    dispose() {
      online.dispose();
      g.boost.dispose();
      ride.dispose();
      dropQueue();
      map.dispose();
      el.remove();
    }
  };
}
