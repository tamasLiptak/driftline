// DRIFTLINE saved data: last setup, camera, field of view and best times per track and mode.
// Pure JS (no DOM): the storage is anything with getItem/setItem. Never throws: a broken or
// blocked storage just means nothing survives a reload.

const KEY = 'driftline.save';
const OLD_VIEW_KEY = 'driftline.view'; // phase 1: { mode: camera, fov }

/** Ids the save accepts. A track that is not built yet is still a valid choice to remember. */
export const SAVE_TRACKS = ['redline-circuit', 'kurogane-pass', 'proving-ground'];
export const SAVE_CARS = ['kaido86', 'brawlerV8'];
const MODES = ['arcade', 'sim'];
const CAMERAS = ['chase', 'drift', 'far', 'hood', 'cockpit'];
const FOV_MIN = 80, FOV_MAX = 120;

const DEFAULTS = Object.freeze({ trackId: 'redline-circuit', carId: 'kaido86', mode: 'arcade', manual: false, camera: 'chase', fov: 90 });

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isTime = (t) => typeof t === 'number' && Number.isFinite(t) && t > 0;

/** Per field: is this value acceptable? */
const VALID = {
  trackId: (v) => SAVE_TRACKS.includes(v),
  carId: (v) => SAVE_CARS.includes(v),
  mode: (v) => MODES.includes(v),
  manual: (v) => typeof v === 'boolean',
  camera: (v) => CAMERAS.includes(v),
  fov: (v) => typeof v === 'number' && Number.isFinite(v) && v >= FOV_MIN && v <= FOV_MAX,
};

/** Copy the valid fields of `patch` onto `into`. */
function merge(into, patch) {
  if (!isObject(patch)) return into;
  for (const key of Object.keys(VALID)) {
    if (key in patch && VALID[key](patch[key])) into[key] = key === 'fov' ? Math.round(patch[key]) : patch[key];
  }
  return into;
}

/** Only well-formed records survive loading. */
function cleanBest(raw) {
  const out = {};
  if (!isObject(raw)) return out;
  for (const [key, r] of Object.entries(raw)) {
    if (isObject(r) && isTime(r.time) && typeof r.carId === 'string') out[key] = { time: r.time, carId: r.carId };
  }
  return out;
}

/** Reading window.localStorage itself throws when the browser blocks site data. */
function defaultStorage() {
  try { return globalThis.localStorage ?? null; } catch { return null; }
}

/**
 * @param {{getItem(key: string): string|null, setItem(key: string, value: string): void}} [storage]
 */
export function createSave(storage = defaultStorage()) {
  const read = (key) => {
    try {
      const text = storage?.getItem(key);
      return text == null ? undefined : JSON.parse(text);
    } catch { return undefined; } // blocked storage or broken JSON
  };

  const settings = { ...DEFAULTS };
  let best = {};
  const saved = read(KEY);
  if (isObject(saved)) {
    merge(settings, saved);
    best = cleanBest(saved.best);
  } else if (saved === undefined) {
    // No save yet: take over camera and field of view from phase 1. Its fov once was a level 0..3.
    const old = read(OLD_VIEW_KEY);
    if (isObject(old)) merge(settings, { camera: old.mode, fov: old.fov });
  }

  function write() {
    try { storage?.setItem(KEY, JSON.stringify({ ...settings, best })); } catch { /* private mode or full */ }
  }

  const keyOf = (trackId, mode) => `${trackId}|${mode}`;

  return {
    /** Current settings, a fresh copy. */
    get() { return { ...settings }; },

    /** Change some settings. Invalid values are ignored. */
    set(patch) {
      merge(settings, patch);
      write();
    },

    /** Best total time on a track in a mode, with the car it was set with. */
    best(trackId, mode) {
      const r = best[keyOf(trackId, mode)];
      return r ? { ...r } : null;
    },

    /**
     * Offer a finished run. Stores it and returns true if it beats the best time so far.
     * @returns {boolean}
     */
    record(trackId, mode, time, carId) {
      if (!isTime(time)) return false;
      const key = keyOf(trackId, mode);
      if (best[key] && best[key].time <= time) return false;
      best[key] = { time, carId: String(carId) };
      write();
      return true;
    },
  };
}
