// DRIFTLINE saved data: last setup, camera, field of view, graphics tier, best times per track, mode and
// record class and road state (dry, damp, wet), each car's garage build, the best drift-zone grades and the
// chosen time and weather per track. Ghosts of record runs live in their own keys (ghost/setGhost).
// Pure JS (no DOM): the storage is anything with getItem/setItem. Never throws: a broken or
// blocked storage just means nothing survives a reload.
import { CAR_IDS, cleanBuild } from './car/build.js';
import { GRADES } from './game/zones.js';
import { ROADS, TRAFFICS, cleanConditions, cleanTraffic } from './world/conditions.js';
import { TIERS } from './world/quality.js';
import { TRACK_DEFS, ALL_TRACKS } from './track/trackDefs.js';

const KEY = 'driftline.save';
const OLD_VIEW_KEY = 'driftline.view'; // phase 1: { mode: camera, fov }

/** Tracks a setup may name: the ones in the game. An archived one falls back to the default. */
export const SAVE_TRACKS = TRACK_DEFS.map((d) => d.id);
/** Tracks whose zone grades and conditions are kept, archived ones too, so nothing is lost when one comes back. */
const KEPT_TRACKS = ALL_TRACKS.map((d) => d.id);
export const SAVE_CARS = CAR_IDS;
const MODES = ['arcade', 'sim'];
const CAMERAS = ['chase', 'drift', 'far', 'hood', 'cockpit'];
const FOV_MIN = 80, FOV_MAX = 120;
/** Graphics tiers a save accepts. */
export const SAVE_GRAPHICS = TIERS;
/** Tier on a fresh save. */
export const DEFAULT_GRAPHICS = 'medium'; // High (GTAO) goes over the 7 ms budget on the pass, measured 2026-12-16
/**
 * Layout number per track. Raise it when a track is rebuilt so old best times no longer count;
 * a track that is missing here has layout 1.
 */
export const TRACK_LAYOUTS = Object.freeze({ 'kurogane-pass': 2 });
const layoutOf = (trackId) => TRACK_LAYOUTS[trackId] ?? 1;
/** Record classes (js/car/build.js recordClass): a tuned time never replaces a stock one. */
export const RECORD_CLASSES = Object.freeze(['stock', 'tuned']);

const DEFAULTS = Object.freeze({ trackId: TRACK_DEFS[0].id, carId: 'kaido86', mode: 'arcade', manual: false, camera: 'chase', fov: 90, lookSpeed: 1, graphics: DEFAULT_GRAPHICS, volume: 0.8, music: 0.7, radio: false, gpuHint: true, hudMap: 1, hudGauge: 1, hudMotion: true, ghost: true, motionBlur: true, traffic: 'medium', dayRuns: true, nick: '' });

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isTime = (t) => typeof t === 'number' && Number.isFinite(t) && t > 0;

/** Per field: is this value acceptable? */
/** Size of the HUD map and gauge, 0.8..1.5 (Settings). */
export const HUD_SCALE = Object.freeze({ min: 0.8, max: 1.5 });
/** Sensitivity of looking around, 1 = normal (Settings). */
export const LOOK_SPEED = Object.freeze({ min: 0.2, max: 3 });
const hudScale = (v) => typeof v === 'number' && Number.isFinite(v) && v >= HUD_SCALE.min && v <= HUD_SCALE.max;

const VALID = {
  trackId: (v) => SAVE_TRACKS.includes(v),
  carId: (v) => SAVE_CARS.includes(v),
  mode: (v) => MODES.includes(v),
  manual: (v) => typeof v === 'boolean',
  camera: (v) => CAMERAS.includes(v),
  fov: (v) => typeof v === 'number' && Number.isFinite(v) && v >= FOV_MIN && v <= FOV_MAX,
  lookSpeed: (v) => typeof v === 'number' && Number.isFinite(v) && v >= LOOK_SPEED.min && v <= LOOK_SPEED.max,
  graphics: (v) => SAVE_GRAPHICS.includes(v),
  volume: (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1,
  music: (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1, // 0 = off
  radio: (v) => typeof v === 'boolean', // car radio on
  hudMap: (v) => hudScale(v),
  hudGauge: (v) => hudScale(v),
  hudMotion: (v) => typeof v === 'boolean',
  ghost: (v) => typeof v === 'boolean',
  motionBlur: (v) => typeof v === 'boolean',
  traffic: (v) => TRAFFICS.includes(v), // traffic in a run alone, on a track that has it (expressway)
  dayRuns: (v) => typeof v === 'boolean', // the time of day goes on while driving, on a track that has a day (expressway)
  gpuHint: (v) => typeof v === 'boolean', // false: the hint about the slow graphics chip was closed (js/ui/gpuHint.js)
  // Online nickname (js/net/protocol.js cleans it before sending); '' = none chosen yet.
  nick: (v) => typeof v === 'string' && v.length <= 16 && !/[\u0000-\u001f\u007f]/.test(v),
};

/** Copy the valid fields of `patch` onto `into`. */
function merge(into, patch) {
  if (!isObject(patch)) return into;
  for (const key of Object.keys(VALID)) {
    if (key in patch && VALID[key](patch[key])) into[key] = key === 'fov' ? Math.round(patch[key]) : key === 'volume' || key === 'music' || key === 'lookSpeed' || key === 'hudMap' || key === 'hudGauge' ? Math.round(patch[key] * 100) / 100 : patch[key];
  }
  return into;
}

/** Dry keeps the key from before road states, so old records and ghosts stay the dry ones. */
const keyOf = (trackId, mode, cls, road = 'dry') => `${trackId}|${mode}|${cls}${road === 'dry' ? '' : `|${road}`}`;
const trackDef = (id) => ALL_TRACKS.find((d) => d.id === id);
/** Each ghost (js/game/ghost.js encodeGhost text) has its own key, apart from the main save. */
const GHOST_KEY = 'driftline.ghost.';

/**
 * Only well-formed records of the current track layout survive loading. Records from before layouts
 * existed count as layout 1. Keys from before record classes (`track|mode`) become `track|mode|stock`;
 * if both forms are there, the faster time wins. Unknown classes are dropped.
 */
function cleanBest(raw) {
  const out = {};
  if (!isObject(raw)) return out;
  for (const [key, r] of Object.entries(raw)) {
    if (!isObject(r) || !isTime(r.time) || typeof r.carId !== 'string') continue;
    const [trackId, mode, cls = 'stock', road = 'dry', ...rest] = key.split('|');
    if (mode === undefined || rest.length || !RECORD_CLASSES.includes(cls) || !ROADS.includes(road)) continue;
    const layout = r.layout ?? 1;
    if (layout !== layoutOf(trackId)) continue;
    const k = keyOf(trackId, mode, cls, road);
    if (out[k] && out[k].time <= r.time) continue;
    out[k] = { time: r.time, carId: r.carId, layout };
  }
  return out;
}

/** A best chain counts for how much traffic there was; medium has the key from before there were other modes. */
const chainKey = (trackId, mode, cls, road, traffic) => (traffic === 'medium' ? keyOf(trackId, mode, cls, road) : `${trackId}|${mode}|${cls}|${road}|${traffic}`);
const hasChains = (traffic) => TRAFFICS.includes(traffic) && traffic !== 'none';

/** Best chains of the traffic mode, keyed by chainKey: { total, carId, layout }. Anything broken is dropped. */
function cleanChains(raw) {
  const out = {};
  if (!isObject(raw)) return out;
  for (const [key, r] of Object.entries(raw)) {
    const [trackId, mode, cls, road = 'dry', traffic = 'medium', ...rest] = key.split('|');
    if (rest.length || !zoneKeyValid(trackId, mode, cls) || !ROADS.includes(road) || !hasChains(traffic) || !isObject(r) || !isTotal(r.total) || typeof r.carId !== 'string') continue;
    if ((r.layout ?? 1) !== layoutOf(trackId)) continue;
    out[chainKey(trackId, mode, cls, road, traffic)] = { total: r.total, carId: r.carId, layout: layoutOf(trackId) };
  }
  return out;
}
const isTotal = (v) => Number.isSafeInteger(v) && v > 0;

/** Zone ids are `${trackId}:${corner index}` (js/game/zones.js trackZones). */
const isZoneId = (trackId, id) => typeof id === 'string' && id.startsWith(`${trackId}:`) && /^\d{1,3}$/.test(id.slice(trackId.length + 1));
const zoneKeyValid = (trackId, mode, cls) => KEPT_TRACKS.includes(trackId) && MODES.includes(mode) && RECORD_CLASSES.includes(cls);

/**
 * Best zone grades per `track|mode|cls`: { layout, grades: { zoneId: grade } }. Only known tracks, modes,
 * classes and grades, well-formed zone ids and the current track layout survive; empty entries are dropped.
 */
function cleanZones(raw) {
  const out = {};
  if (!isObject(raw)) return out;
  for (const [key, r] of Object.entries(raw)) {
    const [trackId, mode, cls, road = 'dry', ...rest] = key.split('|');
    if (rest.length || !zoneKeyValid(trackId, mode, cls) || !ROADS.includes(road) || !isObject(r) || !isObject(r.grades)) continue;
    if ((r.layout ?? 1) !== layoutOf(trackId)) continue;
    const grades = {};
    for (const [id, g] of Object.entries(r.grades)) if (isZoneId(trackId, id) && GRADES.includes(g)) grades[id] = g;
    if (Object.keys(grades).length) out[keyOf(trackId, mode, cls, road)] = { layout: layoutOf(trackId), grades };
  }
  return out;
}

/** Time and weather per known track; unknown tracks are dropped, fields repaired (js/world/conditions.js). */
function cleanAllConditions(raw) {
  const out = {};
  if (!isObject(raw)) return out;
  for (const id of KEPT_TRACKS) if (id in raw) out[id] = cleanConditions(raw[id], trackDef(id));
  return out;
}

/** One cleaned build per car; a missing or broken entry gives the car's default, field by field. */
function cleanGarage(raw) {
  const out = {};
  for (const id of CAR_IDS) out[id] = cleanBuild(id, isObject(raw) ? raw[id] : undefined);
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
  let garage = cleanGarage(undefined);
  let zones = {};
  let chains = {};
  let conditions = {};
  const saved = read(KEY);
  if (isObject(saved)) {
    merge(settings, { ...saved, traffic: cleanTraffic(saved.traffic) });
    best = cleanBest(saved.best);
    garage = cleanGarage(saved.garage);
    zones = cleanZones(saved.zones);
    chains = cleanChains(saved.chains);
    conditions = cleanAllConditions(saved.conditions);
  } else if (saved === undefined) {
    // No save yet: take over camera and field of view from phase 1. Its fov once was a level 0..3.
    const old = read(OLD_VIEW_KEY);
    if (isObject(old)) merge(settings, { camera: old.mode, fov: old.fov });
  }

  function write() {
    try { storage?.setItem(KEY, JSON.stringify({ ...settings, best, garage, zones, chains, conditions })); } catch { /* private mode or full */ }
  }

  return {
    /** Current settings, a fresh copy. */
    get() { return { ...settings }; },

    /** Change some settings. Invalid values are ignored. */
    set(patch) {
      merge(settings, patch);
      write();
    },

    /**
     * Best total time on a track in a mode, record class ('stock' | 'tuned') and road state ('dry' | 'damp' |
     * 'wet'), with the car it was set with. An unknown class or road has no record.
     * @returns {{ time: number, carId: string } | null}
     */
    best(trackId, mode, cls = 'stock', road = 'dry') {
      if (!RECORD_CLASSES.includes(cls) || !ROADS.includes(road)) return null;
      const r = best[keyOf(trackId, mode, cls, road)];
      return r ? { time: r.time, carId: r.carId } : null;
    },

    /**
     * Offer a finished run in a record class. Stores it and returns true if it beats the best time of that
     * class so far. An unknown class is never stored.
     * @returns {boolean}
     */
    record(trackId, mode, time, carId, cls = 'stock', road = 'dry') {
      if (!isTime(time) || !RECORD_CLASSES.includes(cls) || !ROADS.includes(road)) return false;
      const key = keyOf(trackId, mode, cls, road);
      if (best[key] && best[key].time <= time) return false;
      best[key] = { time, carId: String(carId), layout: layoutOf(trackId) };
      write();
      return true;
    },

    /** A car's garage build, a cleaned copy (the default when missing or broken). @returns {Build} */
    garage(carId) {
      return cleanBuild(carId, garage[carId]);
    },

    /** Keep a car's build, cleaned field by field, and write it at once. Unknown cars are ignored. */
    setGarage(carId, build) {
      if (!CAR_IDS.includes(carId)) return;
      garage[carId] = cleanBuild(carId, build);
      write();
    },

    /**
     * Best drift-zone grades of a track, mode and record class, a fresh copy. Never throws.
     * @returns {{ [zoneId: string]: 'S'|'A'|'B'|'C' }}
     */
    zoneBest(trackId, mode, cls = 'stock', road = 'dry') {
      const r = zones[keyOf(trackId, mode, cls, road)];
      return r ? { ...r.grades } : {};
    },

    /**
     * Offer a zone grade. Stores it and returns true only if it beats the saved one (S is best).
     * Unknown tracks, modes, classes, grades or malformed zone ids are never stored.
     * @returns {boolean}
     */
    setZoneBest(trackId, mode, cls, zoneId, grade, road = 'dry') {
      if (!zoneKeyValid(trackId, mode, cls) || !ROADS.includes(road) || !isZoneId(trackId, zoneId) || !GRADES.includes(grade)) return false;
      const key = keyOf(trackId, mode, cls, road);
      const r = zones[key] ?? (zones[key] = { layout: layoutOf(trackId), grades: {} });
      const old = r.grades[zoneId];
      if (old !== undefined && GRADES.indexOf(old) <= GRADES.indexOf(grade)) return false;
      r.grades[zoneId] = grade;
      write();
      return true;
    },

    /** Best chain of the traffic mode on a track, keyed like best() and by how much traffic there is. @returns {{ total: number, carId: string } | null} */
    bestChain(trackId, mode, cls = 'stock', road = 'dry', traffic = 'medium') {
      const r = chains[chainKey(trackId, mode, cls, road, traffic)];
      return r ? { total: r.total, carId: r.carId } : null;
    },

    /** Offer a banked chain. Stores it and returns true if it beats the best one. @returns {boolean} */
    recordChain(trackId, mode, total, carId, cls = 'stock', road = 'dry', traffic = 'medium') {
      if (!zoneKeyValid(trackId, mode, cls) || !ROADS.includes(road) || !hasChains(traffic) || !isTotal(total)) return false;
      const key = chainKey(trackId, mode, cls, road, traffic);
      if (chains[key]?.total >= total) return false;
      chains[key] = { total, carId: String(carId), layout: layoutOf(trackId) };
      write();
      return true;
    },

    /** The stored ghost text of a track, mode and record class, or null. Never throws. @returns {string|null} */
    ghost(trackId, mode, cls, road = 'dry') {
      if (!ROADS.includes(road)) return null;
      try {
        const text = storage?.getItem(GHOST_KEY + keyOf(trackId, mode, cls, road));
        return typeof text === 'string' && text !== '' ? text : null;
      } catch { return null; }
    },

    /** Store a ghost text. False when it is not a non-empty string or the storage fails (full, blocked). */
    setGhost(trackId, mode, cls, text, road = 'dry') {
      if (typeof text !== 'string' || text === '' || !ROADS.includes(road)) return false;
      try {
        storage.setItem(GHOST_KEY + keyOf(trackId, mode, cls, road), text);
        return true;
      } catch { return false; } // no storage, private mode or quota
    },

    /** Chosen time and weather of a track, repaired; the track's own look when none was chosen. */
    conditions(trackId) {
      return cleanConditions(conditions[trackId], trackDef(trackId));
    },

    /** Keep the time and weather of a known track, repaired field by field. */
    setConditions(trackId, c) {
      if (!KEPT_TRACKS.includes(trackId)) return;
      conditions[trackId] = cleanConditions(c, trackDef(trackId));
      write();
    },
  };
}
