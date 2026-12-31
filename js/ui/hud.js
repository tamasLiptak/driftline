// DRIFTLINE HUD (docs/superpowers/specs/2026-12-17-ui-redesign-design.md): white type on the picture,
// thin lines, big numbers, colour only as an accent.
// Top left: lap (a pass: distance to the finish) and lap times. Top right: progress and total time.
// Top centre: a band for messages, the drift points beneath. Bottom left: the map. Bottom right: an
// open rpm arc with speed and gear, the boost bar beside it.
// Reads car, drift and race state; writes to the DOM only when a shown value changes, at most once
// per element and frame, and never reads layout in the frame loop.
import { h, onChange, textSetter, classSetter, formatCentis, toCentis, formatInt } from './dom.js';
import { createMinimap } from './minimap.js';
import { createRaceHud } from './raceHud.js';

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

// Gauge geometry in SVG units (viewBox 0 0 232 200). Angles in degrees, clockwise from +x (y points down).
const C = 100, R = 86;
const FROM = 150, SWEEP = 240;                  // open at the bottom
const BAR_X = 213, BAR_TOP = 40, BAR_BOTTOM = 160; // boost bar

const SVG_NS = 'http://www.w3.org/2000/svg';
function s(tag, attrs = {}, ...children) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, String(value));
  el.append(...children);
  return el;
}
const xy = (deg, r) => {
  const a = deg * Math.PI / 180;
  return [C + r * Math.cos(a), C + r * Math.sin(a)];
};
const point = (deg, r) => xy(deg, r).map((v) => v.toFixed(2)).join(' ');
/** Arc path from one angle to another, clockwise. */
function arc(from, to, r = R) {
  return `M ${point(from, r)} A ${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${point(to, r)}`;
}
/** A path that shows 0..100 % of its length through stroke-dashoffset. */
function fillPath(cls, d) {
  return s('path', { class: cls, d, pathLength: 100, 'stroke-dasharray': '100 200', 'stroke-dashoffset': 100 });
}
/** Setter for a fill path, in visible steps of half a percent. */
function fillSetter(el) {
  const set = onChange((v) => { el.setAttribute('stroke-dashoffset', v); });
  return (pct) => set((100 - Math.round(percent(pct) * 2) / 2).toFixed(1));
}

/** What kind of race a track runs: open pass with one run, or a circuit with laps. */
function raceShape(track) {
  const pass = track?.closed === false || track?.def?.kind === 'pass';
  const laps = track?.laps ?? track?.def?.laps ?? (pass ? 1 : 3);
  return { pass, laps: Math.max(1, laps) };
}

/**
 * Gauge: a thin open rpm arc with ticks and numbers in thousands, red from the shift point, and a
 * slim boost bar. The scale is drawn once per redline into a static SVG; the moving fills sit in a
 * second SVG, so a frame repaints only them. Speed and gear are HTML for a real text shadow.
 */
function createGauge() {
  const scale = s('g');
  const fixed = s('svg', { class: 'g-svg', viewBox: '0 0 232 200', 'aria-hidden': 'true' }, scale,
    s('path', { class: 'g-bar-track', d: `M ${BAR_X} ${BAR_BOTTOM} L ${BAR_X} ${BAR_TOP}` }),
    s('text', { class: 'g-bar-label', x: BAR_X + 12, y: (BAR_TOP + BAR_BOTTOM) / 2, transform: `rotate(-90 ${BAR_X + 12} ${(BAR_TOP + BAR_BOTTOM) / 2})`, 'text-anchor': 'middle' }, 'Boost'));

  const rpmFill = fillPath('g-rpm', '');
  const zoneFill = fillPath('g-zone', '');
  const bar = `M ${BAR_X} ${BAR_BOTTOM} L ${BAR_X} ${BAR_TOP}`;
  const boostFill = fillPath('g-boost', bar);
  const readyY = BAR_BOTTOM - (BAR_BOTTOM - BAR_TOP) * MIN_BOOST / 100;
  const boostValue = s('text', { class: 'g-boost-value', x: BAR_X, y: BAR_BOTTOM + 16, 'text-anchor': 'middle' });
  const live = s('svg', { class: 'g-svg g-live', viewBox: '0 0 232 200', 'aria-hidden': 'true' },
    rpmFill, zoneFill, boostFill,
    s('path', { class: 'g-ready', d: `M ${BAR_X - 6} ${readyY} L ${BAR_X + 6} ${readyY}` }),
    boostValue);

  const speed = h('span.g-speed'), gear = h('span.g-gear'), modeLine = h('span.g-mode');
  const turnLeft = h('span.g-turn.is-left', { 'aria-hidden': 'true' }), turnRight = h('span.g-turn.is-right', { 'aria-hidden': 'true' }); // turn signals
  const el = h('div.hud-gauge', { role: 'img', 'aria-label': 'Speed, gear, rpm and boost' },
    fixed, live,
    h('div.g-read', null, speed, h('span.g-unit', null, 'km/h')),
    h('div.g-gearbox', null, gear, modeLine), turnLeft, turnRight);

  /** Redraw the scale for another engine: ticks every 500 rpm, numbers every 1000. */
  function setRedline(redline) {
    const top = Math.max(1, Math.ceil(redline / 1000));
    const zone = SHIFT_ZONE * redline / 1000;
    const at = (krpm) => FROM + SWEEP * krpm / top;
    const minor = [], major = [];
    const labels = [];
    for (let j = 0; j <= top * 2; j++) {
      const deg = at(j / 2);
      (j % 2 ? minor : major).push(`M ${point(deg, R - 1)} L ${point(deg, j % 2 ? R - 5 : R - 9)}`);
      if (j % 2 === 0) {
        const [x, y] = xy(deg, R - 18);
        labels.push(s('text', { class: j / 2 >= zone ? 'g-num is-red' : 'g-num', x: x.toFixed(1), y: (y + 4).toFixed(1), 'text-anchor': 'middle' }, String(j / 2)));
      }
    }
    scale.replaceChildren(
      s('path', { class: 'g-case', d: arc(FROM, FROM + SWEEP, R - 2) }),
      s('path', { class: 'g-line', d: arc(FROM, at(zone)) }),
      s('path', { class: 'g-redline', d: arc(at(zone), FROM + SWEEP, R - 3) }),
      s('path', { class: 'g-ticks', d: major.join(' ') }),
      s('path', { class: 'g-ticks g-minor', d: minor.join(' ') }),
      ...labels);
    rpmFill.setAttribute('d', arc(FROM, at(zone)));
    zoneFill.setAttribute('d', arc(at(zone), FROM + SWEEP));
    return { zone: zone / top, scale: redline / 1000 / top };
  }

  return { el, rpmFill, zoneFill, boostFill, boostValue, speed, gear, modeLine, turnLeft, turnRight, setRedline };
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
  let map = createMinimap(track, { zones });
  let shape = raceShape(track);
  let record = null;   // best total time on this track and mode, shown on a pass
  let runTrack = track;
  let liveRace = null; // the race object last seen in update(), for event texts
  const span = (cls, text) => h(`span.${cls}`, null, text);

  // Top left: lap or distance to the finish, lap times.
  const lapLabel = span('hud-label'), lapNow = span('lap-now'), lapOf = span('lap-of');
  const lastLabel = h('dt'), last = h('dd'), bestLabel = h('dt'), best = h('dd.is-best');
  const lastRow = [lastLabel, last];
  const laps = h('div.hud-laps', null,
    lapLabel,
    h('div.lap-big', null, lapNow, lapOf),
    h('dl', null, lastLabel, last, bestLabel, best));

  // Top right: progress and total time.
  const pct = span('race-pct'), time = span('race-time');
  const pctLabel = span('hud-label', 'Progress'), pctUnit = span('race-unit', '%');
  const raceBox = h('div.hud-race', null,
    pctLabel,
    h('div.race-big', null, pct, pctUnit),
    h('div.race-row', null, span('hud-label', 'Time'), time));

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
  const el = h('div.hud', null, laps, raceBox, bandBox, driftBox, map.el, g.el, online.list, online.board, raceHud.table, raceHud.count);
  root.append(el);
  let place = null;    // online race: { place, of }, shown instead of the progress
  let session = false; // online session: endless laps, lap progress, no finish calls (setSession)
  let chain = null;     // the chain of the traffic mode (setChain): shown instead of drift points, laps and progress
  let bestChain = 0;    // the saved best one
  let noteAnimation = null;
  let road = 'dry';     // road state of the run: the record shown is the one of this road (setTrack)

  function labelRows() {
    lapLabel.textContent = chain ? 'Best chain' : shape.pass ? 'To finish' : 'Lap';
    lastLabel.textContent = chain ? 'This run' : 'Last';
    bestLabel.textContent = recordLabel(shape.pass, road);
    for (const node of lastRow) node.hidden = shape.pass;
    bestLabel.hidden = best.hidden = !!chain;
    el.classList.toggle('is-chain', !!chain);
  }
  labelRows();

  let dial = { zone: SHIFT_ZONE, scale: 1 }; // red zone start and redline as shares of the scale
  const set = {
    lapNow: textSetter(lapNow), lapOf: textSetter(lapOf), last: textSetter(last), best: textSetter(best),
    pct: textSetter(pct), pctLabel: textSetter(pctLabel), pctUnit: textSetter(pctUnit),
    time: onChange((cs) => { time.textContent = formatCentis(cs); }),
    angle: textSetter(angle), mult: textSetter(mult),
    score: onChange((n) => { score.textContent = formatInt(n); }),
    drifting: classSetter(driftBox, 'is-on'), chainLow: classSetter(driftBox, 'is-low'),
    chainLeft: onChange((v) => { chainLeft.style.transform = `scaleX(${v})`; }),
    gear: textSetter(g.gear), speed: textSetter(g.speed), modeLine: textSetter(g.modeLine),
    turnLeft: classSetter(g.turnLeft, 'is-lit'), turnRight: classSetter(g.turnRight, 'is-lit'),
    redline: onChange((r) => { dial = g.setRedline(r); }),
    // One class string for the gauge, so its states cost one write per frame at most.
    state: onChange((cls) => { g.el.className = cls; }),
    rpm: fillSetter(g.rpmFill), zone: fillSetter(g.zoneFill),
    boost: fillSetter(g.boostFill), boostValue: textSetter(g.boostValue),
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
    toastAnimation = toast.animate([
      { opacity: 0 }, { opacity: 1, offset: 0.06 }, { opacity: 1, offset: 0.84 }, { opacity: 0 }
    ], { duration: TOAST_MS });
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

  /** Share of the whole race done, 0..1. */
  function raceDone(race) {
    if (race.finished) return 1;
    const length = runTrack.length ?? 0;
    if (!race.running || !(length > 0)) return 0;
    const dist = race.progress ?? 0;
    if (shape.pass) {
      const start = runTrack.startDist ?? 0;
      return Math.min(1, Math.max(0, (dist - start) / Math.max(1, length - start)));
    }
    // Just over the line the projection can still sit at the end of the last lap.
    const lapDist = race.nextCheckpoint === 0 && dist > length / 2 ? 0 : dist;
    if (session) return Math.min(1, Math.max(0, lapDist / length)); // endless laps: this lap only
    const lap = Math.min(race.lap, shape.laps) - 1;
    return Math.min(1, Math.max(0, (lap * length + lapDist) / (shape.laps * length)));
  }

  return {
    /** Short neutral message, e.g. after changing the camera. */
    notice(title, detail = '') { post(PRIO.lap, title, detail, 'info'); }, // asked for: never dropped

    /** Refresh all values. Call once per frame. */
    update({ car, drift, race, manual, mode: driveMode, signals = null }) {
      liveRace = race;
      set.redline(car.spec?.redline ?? 7000);
      set.speed(Math.round(Math.abs(car.speed) * 3.6));
      set.gear(car.gear < 0 ? 'R' : car.gear === 0 ? 'N' : car.gear);
      const rpm = percent(car.rpm * 100) / 100;
      set.rpm(Math.min(rpm, SHIFT_ZONE) / SHIFT_ZONE * 100);
      set.zone((rpm * dial.scale - dial.zone) / (1 - dial.zone) * 100);
      set.modeLine(`${driveMode === 'sim' ? 'Sim' : 'Arcade'} · ${manual ? 'Manual' : 'Auto'}`);

      set.turnLeft((signals?.left ?? 0) > 0.5);
      set.turnRight((signals?.right ?? 0) > 0.5);

      const boost = percent(drift.boost);
      set.boost(boost);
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

      const done = raceDone(race);
      set.pctLabel(place ? 'Position' : chain ? 'Distance' : 'Progress');
      set.pct(place ? String(place.place) : chain ? ((race.run?.dist ?? 0) / 1000).toFixed(1) : String(Math.floor(done * 100)));
      set.pctUnit(place ? `/${place.of}` : chain ? 'km' : '%');
      set.time(toCentis(chain ? race.run?.time ?? 0 : race.totalTime ?? race.lapTime));
      if (chain) {
        set.lapNow(formatInt(bestChain));
        set.lapOf('');
        set.last(formatInt(chain.best));
      } else if (shape.pass) {
        const left = race.finished ? 0 : Math.max(0, (runTrack.length ?? 0) - Math.max(race.progress ?? 0, runTrack.startDist ?? 0));
        if (left >= 1000) { set.lapNow((left / 1000).toFixed(1)); set.lapOf('km'); }
        else { set.lapNow(String(Math.ceil(left / 10) * 10)); set.lapOf('m'); }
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
        set.lapNow(String(session ? race.lap : Math.min(race.lap, shape.laps)));
        set.lapOf(session ? '' : `/${shape.laps}`);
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
      toastAnimation?.cancel();
      popAnimation?.cancel();
      chainNote.textContent = '';
      dropQueue();
      calls = new Set();
    },

    setVisible(v) { el.hidden = !v; },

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
      dropQueue();
      map.dispose();
      el.remove();
    }
  };
}
