// DRIFTLINE HUD: lap times top left, drift readout top center, map bottom left, instruments
// bottom right. Reads car, drift and race state; writes to the DOM only when a shown value changes.
// A circuit shows "Lap 2/3" with lap times; a pass shows the run time, progress and the record.
import { h, onChange, textSetter, classSetter, formatCentis, toCentis, formatInt } from './dom.js';
import { createMinimap } from './minimap.js';

const SHIFT_ZONE = 0.9;      // share of redline where the rpm bar turns red
const MIN_BOOST = 10;        // % needed to fire
const TOAST_MS = 2000;

const percent = (v) => Math.min(100, Math.max(0, Number.isFinite(v) ? v : 0));

/** Show the part of a full-width fill between two percentages. Clipping causes no layout. */
function rangeSetter(el) {
  const set = onChange((v) => { el.style.clipPath = v; });
  return (from, to) => set(`inset(0 ${(100 - to).toFixed(1)}% 0 ${from.toFixed(1)}%)`);
}

/** What kind of race a track runs: open pass with one run, or a circuit with laps. */
function raceShape(track) {
  const pass = track?.closed === false || track?.def?.kind === 'pass';
  const laps = track?.laps ?? track?.def?.laps ?? (pass ? 1 : 3);
  return { pass, laps: Math.max(1, laps) };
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
  const span = (cls) => h(`span.${cls}`);

  // Lap times.
  const lap = span('lap-count'), time = h('div.lap-time');
  const last = h('dd'), best = h('dd'), lastLabel = h('dt', null, 'Last'), bestLabel = h('dt', null, 'Best');
  const laps = h('div.hud-laps', null,
    lap, time,
    h('dl', null, lastLabel, last, bestLabel, best));

  // Drift readout.
  const angle = span('drift-angle'), score = span('drift-score'), mult = span('drift-mult'), gain = h('div.drift-gain');
  const driftBox = h('div.hud-drift', null, angle, h('div.drift-side', null, h('div.drift-line', null, score, mult), gain));

  // Messages.
  const toastTitle = h('strong'), toastDetail = span('toast-detail');
  const toast = h('div.hud-toast', { role: 'status' }, toastTitle, toastDetail);
  const hintTitle = h('strong'), hintDetail = h('span');
  const hint = h('div.hud-hint', { role: 'status' }, hintTitle, hintDetail);

  // Instruments.
  const gear = span('dash-gear'), speed = span('dash-speed');
  const gearbox = h('span'), mode = h('span');
  const rpmFill = h('div.bar-fill'), boostFill = h('div.bar-fill'), boostPending = h('div.bar-pending');
  const boostValue = span('boost-value');
  const rpmBar = h('div.bar.bar-rpm', { style: `--zone: ${SHIFT_ZONE * 100}%` }, rpmFill);
  const boostRow = h('div.dash-boost', null,
    h('span', null, 'Boost'),
    h('div.bar.bar-boost', { style: `--min: ${MIN_BOOST}%` }, boostPending, boostFill),
    boostValue);
  const dash = h('div.hud-dash', null,
    h('div.dash-main', null,
      gear,
      h('div.dash-read', null, speed, h('span.dash-unit', null, 'km/h'))),
    rpmBar, boostRow,
    h('div.dash-foot', null, mode, gearbox));

  const el = h('div.hud', null, laps, driftBox, toast, hint, map.el, dash);
  root.append(el);
  const labelRows = () => {
    lastLabel.textContent = shape.pass ? 'Progress' : 'Last';
    bestLabel.textContent = shape.pass ? 'Record' : 'Best';
  };
  labelRows();

  const set = {
    lap: textSetter(lap), last: textSetter(last), best: textSetter(best),
    time: onChange((cs) => { time.textContent = formatCentis(cs); }),
    angle: textSetter(angle), mult: textSetter(mult), gain: textSetter(gain),
    score: onChange((n) => { score.textContent = formatInt(n); }),
    drifting: classSetter(driftBox, 'is-on'),
    gear: textSetter(gear), speed: textSetter(speed), gearbox: textSetter(gearbox), mode: textSetter(mode),
    shiftNow: classSetter(dash, 'is-shift'),
    rpm: rangeSetter(rpmFill), boost: rangeSetter(boostFill), pending: rangeSetter(boostPending),
    boostValue: textSetter(boostValue),
    boostReady: classSetter(boostRow, 'is-ready'), boosting: classSetter(boostRow, 'is-firing'),
    hint: onChange((key) => {
      hint.classList.toggle('is-on', key !== '');
      hint.classList.toggle('is-alert', key === 'wrongWay');
      if (key === 'wrongWay') { hintTitle.textContent = 'Wrong way'; hintDetail.textContent = 'Turn around'; }
      if (key === 'missed') { hintTitle.textContent = 'Checkpoint missed'; hintDetail.textContent = 'Drive back to the red marker or reset the car'; }
    })
  };

  let toastAnimation = null;
  let lastPending = 0;   // what a wall or spin takes away is already gone when its event arrives
  let lastBest = null;

  function showToast(title, detail, kind) {
    toastTitle.textContent = title;
    toastDetail.textContent = detail;
    toast.className = `hud-toast is-${kind}`;
    toastAnimation?.cancel();
    toastAnimation = toast.animate([
      { opacity: 0 }, { opacity: 1, offset: 0.06 }, { opacity: 1, offset: 0.82 }, { opacity: 0 }
    ], { duration: TOAST_MS });
  }

  return {
    /** Short neutral message, e.g. after changing the camera. */
    notice(title, detail = '') { showToast(title, detail, 'info'); },

    /** Refresh all values. Call once per frame. */
    update({ car, drift, race, manual, mode: driveMode }) {
      set.speed(Math.round(Math.abs(car.speed) * 3.6));
      set.gear(car.gear < 0 ? 'R' : car.gear === 0 ? 'N' : car.gear);
      set.rpm(0, percent(car.rpm * 100));
      set.shiftNow(manual && car.rpm >= SHIFT_ZONE && car.gear > 0);
      set.gearbox(manual ? 'Manual' : 'Automatic');
      set.mode(driveMode === 'sim' ? 'Sim' : 'Arcade');

      const boost = percent(drift.boost);
      const withPending = drift.active ? percent(boost + drift.pending) : boost;
      set.boost(0, boost);
      set.pending(boost, withPending);
      set.boostValue(`${Math.round(boost)}%`);
      set.boosting(car.boosting > 0.05);
      set.boostReady(boost >= MIN_BOOST);

      set.drifting(drift.active);
      if (drift.active) {
        lastPending = drift.pending;
        set.angle(`${Math.round(drift.angleDeg)}°`);
        set.score(Math.round(drift.score));
        set.mult(`×${Math.round(drift.multiplier * 10) / 10}`);
        set.gain(`+${Math.round(drift.pending)}% boost`);
      }

      if (shape.pass) {
        // Share of the road between the start line and the finish.
        const start = runTrack.startDist ?? 0, length = runTrack.length ?? 1;
        const done = race.finished ? 1 : percent(((race.progress ?? 0) - start) / Math.max(1, length - start) * 100) / 100;
        set.lap('Run');
        set.time(toCentis(race.totalTime ?? race.lapTime));
        set.last(`${Math.floor(done * 100)}%`);
        set.best(formatCentis(toCentis(record)));
      } else {
        set.lap(`Lap ${Math.min(race.lap, shape.laps)}/${shape.laps}`);
        set.time(toCentis(race.lapTime));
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
      if (e.type === 'start') { lastPending = 0; return; }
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
        showToast(formatCentis(toCentis(e.time)), fast ? 'Finish, new record' : 'Finish', fast ? 'best' : 'lap');
        return;
      }
      if (e?.type !== 'lap') return;
      const delta = lastBest == null ? null : e.time - lastBest;
      const detail = [
        e.best ? 'Best lap' : 'Lap time',
        delta == null ? '' : `${delta < 0 ? '−' : '+'}${Math.abs(delta).toFixed(2)} s`
      ].filter(Boolean).join(', ');
      showToast(formatCentis(toCentis(e.time)), detail, e.best ? 'best' : 'lap');
    },

    /** Drop the running message, e.g. after a restart. */
    clear() {
      toastAnimation?.cancel();
      lastPending = 0;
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
    },

    /** Best total time to show on a pass, e.g. after the mode changed. */
    setRecord(time) { record = time ?? null; },

    dispose() {
      map.dispose();
      el.remove();
    }
  };
}
