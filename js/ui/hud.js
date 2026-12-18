// DRIFTLINE HUD (docs/superpowers/specs/2026-12-17-ui-redesign-design.md): white type on the picture,
// thin lines, big numbers, colour only as an accent.
// Top left: lap (a pass: distance to the finish) and lap times. Top right: progress and total time.
// Top centre: a band for messages, the drift points beneath. Bottom left: the map. Bottom right: an
// open rpm arc with speed and gear, the boost bar beside it.
// Reads car, drift and race state; writes to the DOM only when a shown value changes, at most once
// per element and frame, and never reads layout in the frame loop.
import { h, onChange, textSetter, classSetter, formatCentis, toCentis, formatInt } from './dom.js';
import { createMinimap } from './minimap.js';

const SHIFT_ZONE = 0.9;      // share of redline where the red zone starts
const MIN_BOOST = 10;        // % needed to fire
const TOAST_MS = 2200;
const POP_MS = 220;
const FINISH_CALLS = [500, 100]; // m before the end of a pass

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
  const pendingFill = fillPath('g-pending', bar);
  const boostFill = fillPath('g-boost', bar);
  const readyY = BAR_BOTTOM - (BAR_BOTTOM - BAR_TOP) * MIN_BOOST / 100;
  const boostValue = s('text', { class: 'g-boost-value', x: BAR_X, y: BAR_BOTTOM + 16, 'text-anchor': 'middle' });
  const live = s('svg', { class: 'g-svg g-live', viewBox: '0 0 232 200', 'aria-hidden': 'true' },
    rpmFill, zoneFill, pendingFill, boostFill,
    s('path', { class: 'g-ready', d: `M ${BAR_X - 6} ${readyY} L ${BAR_X + 6} ${readyY}` }),
    boostValue);

  const speed = h('span.g-speed'), gear = h('span.g-gear'), modeLine = h('span.g-mode');
  const el = h('div.hud-gauge', { role: 'img', 'aria-label': 'Speed, gear, rpm and boost' },
    fixed, live,
    h('div.g-read', null, speed, h('span.g-unit', null, 'km/h')),
    h('div.g-gearbox', null, gear, modeLine));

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

  return { el, rpmFill, zoneFill, boostFill, pendingFill, boostValue, speed, gear, modeLine, setRedline };
}

/**
 * @param {HTMLElement} root
 * @param {object} track
 */
export function createHud(root, track) {
  let map = createMinimap(track);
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
  const raceBox = h('div.hud-race', null,
    span('hud-label', 'Progress'),
    h('div.race-big', null, pct, span('race-unit', '%')),
    h('div.race-row', null, span('hud-label', 'Time'), time));

  // Top centre: the message band, drift points beneath.
  const toastTitle = h('strong'), toastDetail = span('band-detail');
  const toastGap = span('band-gap'); // gap to the ghost: green ahead, red behind
  const toast = h('div.band.band-toast', { role: 'status' }, toastTitle, toastDetail, toastGap);
  const hintTitle = h('strong'), hintDetail = span('band-detail');
  const hint = h('div.band.band-hint', { role: 'status' }, hintTitle, hintDetail);
  const bandBox = h('div.hud-band', null, toast, hint);

  const score = span('drift-score'), mult = span('drift-mult'), angle = span('drift-angle'), gain = span('drift-gain');
  const driftPop = h('div.drift-pop', null,
    h('div.drift-line', null, score, mult),
    h('div.drift-sub', null, angle, gain));
  const driftBox = h('div.hud-drift', null, driftPop);

  const g = createGauge();
  const el = h('div.hud', null, laps, raceBox, bandBox, driftBox, map.el, g.el);
  root.append(el);

  function labelRows() {
    lapLabel.textContent = shape.pass ? 'To finish' : 'Lap';
    lastLabel.textContent = 'Last';
    bestLabel.textContent = shape.pass ? 'Record' : 'Best';
    for (const node of lastRow) node.hidden = shape.pass;
  }
  labelRows();

  let dial = { zone: SHIFT_ZONE, scale: 1 }; // red zone start and redline as shares of the scale
  const set = {
    lapNow: textSetter(lapNow), lapOf: textSetter(lapOf), last: textSetter(last), best: textSetter(best),
    pct: textSetter(pct),
    time: onChange((cs) => { time.textContent = formatCentis(cs); }),
    angle: textSetter(angle), mult: textSetter(mult), gain: textSetter(gain),
    score: onChange((n) => { score.textContent = formatInt(n); }),
    drifting: classSetter(driftBox, 'is-on'),
    gear: textSetter(g.gear), speed: textSetter(g.speed), modeLine: textSetter(g.modeLine),
    redline: onChange((r) => { dial = g.setRedline(r); }),
    // One class string for the gauge, so its states cost one write per frame at most.
    state: onChange((cls) => { g.el.className = cls; }),
    rpm: fillSetter(g.rpmFill), zone: fillSetter(g.zoneFill),
    boost: fillSetter(g.boostFill), pending: fillSetter(g.pendingFill),
    boostValue: textSetter(g.boostValue),
    hint: onChange((key) => {
      bandBox.classList.toggle('has-hint', key !== '');
      if (key === 'wrongWay') { hintTitle.textContent = 'Wrong way'; hintDetail.textContent = 'Turn around'; }
      if (key === 'missed') { hintTitle.textContent = 'Checkpoint missed'; hintDetail.textContent = 'Drive back to the marked checkpoint or reset the car'; }
    })
  };

  let toastAnimation = null;
  let popAnimation = null;
  let lastPending = 0;   // what a wall or spin takes away is already gone when its event arrives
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
    const lap = Math.min(race.lap, shape.laps) - 1;
    return Math.min(1, Math.max(0, (lap * length + lapDist) / (shape.laps * length)));
  }

  return {
    /** Short neutral message, e.g. after changing the camera. */
    notice(title, detail = '') { showToast(title, detail, 'info'); },

    /** Refresh all values. Call once per frame. */
    update({ car, drift, race, manual, mode: driveMode }) {
      liveRace = race;
      set.redline(car.spec?.redline ?? 7000);
      set.speed(Math.round(Math.abs(car.speed) * 3.6));
      set.gear(car.gear < 0 ? 'R' : car.gear === 0 ? 'N' : car.gear);
      const rpm = percent(car.rpm * 100) / 100;
      set.rpm(Math.min(rpm, SHIFT_ZONE) / SHIFT_ZONE * 100);
      set.zone((rpm * dial.scale - dial.zone) / (1 - dial.zone) * 100);
      set.modeLine(`${driveMode === 'sim' ? 'Sim' : 'Arcade'} · ${manual ? 'Manual' : 'Auto'}`);

      const boost = percent(drift.boost);
      const withPending = drift.active ? percent(boost + drift.pending) : boost;
      set.boost(boost);
      set.pending(withPending);
      set.boostValue(String(Math.round(boost)));
      const hot = rpm >= SHIFT_ZONE;
      set.state('hud-gauge'
        + (hot ? ' is-hot' : '')
        + (manual && hot && car.gear > 0 ? ' is-shift' : '')
        + (boost >= MIN_BOOST ? ' is-ready' : '')
        + (car.boosting > 0.05 ? ' is-firing' : ''));

      set.drifting(drift.active);
      if (drift.active) {
        lastPending = drift.pending;
        set.angle(`${Math.round(drift.angleDeg)}°`);
        set.score(Math.round(drift.score));
        set.mult(`×${Math.round(drift.multiplier * 10) / 10}`);
        set.gain(`+${Math.round(drift.pending)}% boost`);
      }

      const done = raceDone(race);
      set.pct(String(Math.floor(done * 100)));
      set.time(toCentis(race.totalTime ?? race.lapTime));
      if (shape.pass) {
        const left = race.finished ? 0 : Math.max(0, (runTrack.length ?? 0) - Math.max(race.progress ?? 0, runTrack.startDist ?? 0));
        if (left >= 1000) { set.lapNow((left / 1000).toFixed(1)); set.lapOf('km'); }
        else { set.lapNow(String(Math.ceil(left / 10) * 10)); set.lapOf('m'); }
        set.best(formatCentis(toCentis(record)));
        if (race.running && !race.finished) {
          for (const m of FINISH_CALLS) {
            if (left <= m && !calls.has(m)) {
              for (const other of FINISH_CALLS) if (other >= m) calls.add(other);
              showToast(`${m} m to finish`, '', 'info');
            }
          }
          if (left > FINISH_CALLS[0] + 100) calls.clear(); // a restart or a long reset
        }
      } else {
        set.lapNow(String(Math.min(race.lap, shape.laps)));
        set.lapOf(`/${shape.laps}`);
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
      if (e.type === 'start') { lastPending = 0; popDrift(); return; }
      if (e.type !== 'end') return;
      const lost = Math.round(lastPending);
      lastPending = 0;
      if (e.reason === 'clean') {
        const points = `${formatInt(e.score)} points`;
        if (e.gained >= 0.5) showToast(`+${Math.round(e.gained)}% boost`, points, 'bank');
        else if (lost >= 1) showToast('Boost full', points, 'bank');
      } else {
        showToast(e.reason === 'wall' ? 'Wall hit' : 'Spun out', lost >= 1 ? `${lost}% boost charge lost` : 'Drift lost', 'lost');
      }
    },

    /** @param {object|null} e RaceEvent */
    onRaceEvent(e) {
      if (e?.type === 'finish') {
        const fast = record == null || e.time < record; // the first finish is a record too
        showToast('Finish', `${formatCentis(toCentis(e.time))}${fast ? '  New record' : ''}`, fast ? 'best' : 'info', e.ghostGap ?? null);
        return;
      }
      // A checkpoint shows only the gap to the ghost, when there is one.
      if (e?.type === 'checkpoint' && e.ghostGap != null) { showToast('Ghost', '', 'info', e.ghostGap); return; }
      if (e?.type !== 'lap') return;
      const lap = Math.min(liveRace?.lap ?? 0, shape.laps);
      const title = lap >= shape.laps ? 'Final lap' : lap > 0 ? `Lap ${lap}/${shape.laps}` : 'Lap';
      const delta = lastBest == null || e.best ? null : e.time - lastBest;
      const detail = [
        formatCentis(toCentis(e.time)),
        e.best ? 'Best lap' : delta == null ? '' : `+${Math.abs(delta).toFixed(2)} s`
      ].filter(Boolean).join('  ');
      showToast(title, detail, e.best ? 'best' : 'info', e.ghostGap ?? null);
    },

    /** Drop the running message, e.g. after a restart. */
    clear() {
      toastAnimation?.cancel();
      popAnimation?.cancel();
      lastPending = 0;
      calls = new Set();
    },

    setVisible(v) { el.hidden = !v; },

    /**
     * Switch to another track: new map, lap count or run progress.
     * @param {object} track
     * @param {{record?: number|null}} [o] best total time so far, shown on a pass
     */
    setTrack(track, o = {}) {
      runTrack = track;
      shape = raceShape(track);
      record = o.record ?? null;
      const old = map;
      map = createMinimap(track);
      old.el.replaceWith(map.el);
      old.dispose();
      labelRows();
      toastAnimation?.cancel();
      calls = new Set();
    },

    /** Best total time to show on a pass, e.g. after the mode changed. */
    setRecord(time) { record = time ?? null; },

    dispose() {
      map.dispose();
      el.remove();
    }
  };
}
