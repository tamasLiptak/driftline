// DRIFTLINE online rooms: the wire protocol, shared by the browser client and the room server.
// JSON text over one WebSocket at NET_PATH. Pure JS: no DOM, no Node APIs.
// Spec: docs/superpowers/specs/2026-12-18-online-rooms-design.md (Protocol section).
import { CAR_IDS, cleanBuild } from '../car/build.js';
import { ALL_LAMPS } from '../car/signals.js';
import { FRAME_SIZE } from '../physics/frame.js';
import { TRACK_DEFS } from '../track/trackDefs.js';
import { cleanConditions } from '../world/conditions.js';

export const NET_PATH = '/net';
export const MAX_PLAYERS = 8;
export const NAME_MAX = 16;
export const CODE_LENGTH = 5;
export const STATE_HZ = 20;
/** Largest client → server message, UTF-8 bytes. */
export const MAX_MESSAGE_BYTES = 2048;
/** Largest server → client message (a welcome with 8 players is the big one), UTF-8 bytes. */
export const MAX_SERVER_MESSAGE_BYTES = 16384;
export const MAX_MSGS_PER_SEC = 60;
/** Zone labels (zone id or name) are at most this long. */
export const ZONE_MAX = 40;

/** Room code letters: uppercase, no I, L or O (they look like 1 and 0). */
export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ';
export const GRADES = Object.freeze(['S', 'A', 'B', 'C']);
export const ERROR_CODES = Object.freeze(['full', 'no-room', 'bad-name', 'bad-message']);
/** Tracks a room can be on: the ones in the game. A message that names an archived one is not valid. */
export const TRACK_IDS = Object.freeze(TRACK_DEFS.map((d) => d.id));

/** ms from the host's start to GO: the grid, then 3, 2, 1. */
export const RACE_COUNTDOWN = 6000;
/** ms from the host's new setup until everyone who drives changes to it. */
export const SETUP_COUNTDOWN = 5000;
/** ms after the winner's finish until the race ends for everyone. */
export const RACE_GRACE = 60000;
/** ms after GO at which a race ends in any case. */
export const RACE_MAX = 20 * 60000;

const MAX_ID = 1e9;
const MAX_SCORE = 1e9;
const MAX_POINTS = 1e7;
const MAX_TIME = 1e15;

/** @param {() => number} [random] 0..1 @returns {string} CODE_LENGTH letters */
export function makeCode(random = Math.random) {
  let s = '';
  for (let i = 0; i < CODE_LENGTH; i++) {
    const r = Number(random());
    const k = Math.min(CODE_ALPHABET.length - 1, Math.max(0, Math.floor((Number.isFinite(r) ? r : 0) * CODE_ALPHABET.length)));
    s += CODE_ALPHABET[k];
  }
  return s;
}

/** Exactly CODE_LENGTH letters of CODE_ALPHABET (uppercase). */
export function isCode(s) {
  if (typeof s !== 'string' || s.length !== CODE_LENGTH) return false;
  for (const ch of s) if (!CODE_ALPHABET.includes(ch)) return false;
  return true;
}

// Control characters, zero-width and bidi controls, BOM, specials (incl. U+FFFD).
const INVISIBLE = /[\u0000-\u001f\u007f-\u009f\u00ad\u061c\u180e\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff\ufff0-\uffff]/g;

/** Clean free text: well-formed, NFC, invisible characters removed, spaces collapsed, 1..max code points. */
function cleanText(s, max) {
  if (typeof s !== 'string' || s.length > max * 8) return null;
  let t = typeof s.toWellFormed === 'function' ? s.toWellFormed() : s;
  try { t = t.normalize('NFC'); } catch { return null; }
  t = t.replace(/\s+/g, ' ').replace(INVISIBLE, '').replace(/ {2,}/g, ' ').trim();
  const n = Array.from(t).length;
  return n >= 1 && n <= max ? t : null;
}

/** A nickname: trimmed, control and zero-width characters stripped, spaces collapsed, 1..NAME_MAX. @returns {string|null} */
export function cleanName(s) {
  return cleanText(s, NAME_MAX);
}

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/**
 * A safe copy of a garage build (look and parts, js/car/build.js shape) for car `carId`.
 * Invalid fields are repaired to the car's defaults. Null when carId is unknown or look is not an object.
 * @returns {import('../car/build.js').Build|null}
 */
export function cleanLook(look, carId) {
  if (!CAR_IDS.includes(carId) || !isPlainObject(look)) return null;
  return cleanBuild(carId, look);
}

// Per-slot limits of a packed frame (js/physics/frame.js layout). [min, max, integer?]
const FRAME_LIMITS = (() => {
  const lim = new Array(FRAME_SIZE);
  const W = 16, D = W + 12;
  for (let i = 0; i < 3; i++) lim[i] = [-20000, 20000];           // position, m
  for (let i = 3; i < 7; i++) lim[i] = [-1.5, 1.5];               // quaternion
  for (let i = 7; i < 10; i++) lim[i] = [-1000, 1000];            // velocity, m/s
  lim[10] = [-4, 4];                                              // steer angle, rad
  lim[11] = [-1000, 30000];                                       // rpm
  for (let i = 12; i < 16; i++) lim[i] = [-2, 2];                 // throttle, brake, handbrake, boosting
  for (let i = 0; i < 4; i++) {
    lim[W + i * 3] = [-10, 10];                                   // compression
    lim[W + i * 3 + 1] = [-0.01, 6.3];                            // spin 0..2PI
    lim[W + i * 3 + 2] = [-10, 10];                               // slip
  }
  lim[D] = [-2, 12, true];                                        // gear
  for (let i = D + 1; i < FRAME_SIZE; i++) lim[i] = [0, 31, true]; // wheel flags
  return lim;
})();

const round3 = (v) => Math.round(v * 1000) / 1000 + 0; // + 0 turns -0 into 0

/** A packed car frame: FRAME_SIZE finite numbers within sane limits, rounded to 3 decimals. @returns {number[]|null} */
export function cleanFrame(f) {
  if (!Array.isArray(f) || f.length !== FRAME_SIZE) return null;
  const out = new Array(FRAME_SIZE);
  for (let i = 0; i < FRAME_SIZE; i++) {
    const v = f[i], [lo, hi, int] = FRAME_LIMITS[i];
    if (typeof v !== 'number' || !Number.isFinite(v) || v < lo || v > hi) return null;
    if (int && !Number.isInteger(v)) return null;
    out[i] = round3(v);
  }
  return out;
}

/** UTF-8 byte length of a string, without allocating for short strings. */
function utf8Bytes(s) {
  if (s.length * 3 <= MAX_MESSAGE_BYTES) return s.length; // lower bound is enough below the limit
  let n = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c < 0x80) n += 1;
    else if (c < 0x800) n += 2;
    else if (c >= 0xd800 && c <= 0xdbff && i + 1 < s.length) { const d = s.charCodeAt(i + 1); if (d >= 0xdc00 && d <= 0xdfff) { n += 4; i++; } else n += 3; }
    else n += 3;
  }
  return n;
}

function parseJson(text, maxBytes) {
  if (typeof text !== 'string' || text.length === 0 || text.length > maxBytes) return null;
  if (utf8Bytes(text) > maxBytes) return null;
  let o;
  try { o = JSON.parse(text); } catch { return null; }
  return isPlainObject(o) && typeof o.t === 'string' ? o : null;
}

const num = (v, lo, hi) => (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : null);
const id = (v) => (Number.isInteger(v) && v >= 1 && v <= MAX_ID ? v : null);
const carId = (v) => (CAR_IDS.includes(v) ? v : null);
const trackId = (v) => (TRACK_IDS.includes(v) ? v : null);
const grade = (v) => (GRADES.includes(v) ? v : null);
const drift = (v) => (v === 0 || v === 1 ? v : null);
const time = (v) => num(v, -MAX_TIME, MAX_TIME);
const score = (v) => { const n = num(v, -MAX_SCORE, MAX_SCORE); return n === null ? null : round3(n); };
const points = (v) => { const n = num(v, 0, MAX_POINTS); return n === null ? null : round3(n); };
/** Metres raced; 0 when the sender leaves it out (a page loaded before races existed). */
const raced = (v) => { const n = v === undefined ? 0 : num(v, -1e4, 1e6); return n === null ? null : Math.round(n * 10) / 10 + 0; };
/** Race time in s. */
const raceTime = (v) => { const n = num(v, 0, RACE_MAX / 1000 + 60); return n === null ? null : round3(n); };
/** Codes are typed by people: lowercase is accepted and uppercased. */
const code = (v) => { if (typeof v !== 'string') return null; const c = v.toUpperCase(); return isCode(c) ? c : null; };

/** Build a message from fields; null when any field is null. */
function msg(t, fields) {
  for (const k in fields) if (fields[k] === null || fields[k] === undefined) return null;
  return { t, ...fields };
}

/** Time and weather of a room, repaired against its track; a page or server from before them sends neither. */
const conditionsFor = (o) => cleanConditions({ time: o.time, weather: o.weather }, TRACK_DEFS.find((d) => d.id === o.track));

/** Largest seed of a room. */
export const MAX_SEED = 0x7fffffff;
/** Seed and birth (server time) of a room, and whether it has traffic: what happens in its world by chance is the same for everyone. Left out by a server from before them. */
/** Which setup of the room this is, counted up with every change, and the server time from which on it is driven. */
const turnOf = (o) => { const n = Number.isInteger(o.turn) && o.turn >= 0 && o.turn <= MAX_ID ? o.turn : null, at = time(o.at); return n === null || at === null ? {} : { turn: n, at }; };
const birthOf = (o) => { const seed = Number.isInteger(o.seed) && o.seed >= 0 && o.seed <= MAX_SEED ? o.seed : null, born = time(o.born); return seed === null || born === null ? {} : { seed, born, traffic: o.traffic === 1 ? 1 : 0, ...(o.traffic === 1 && levelOf(o)) }; };

/** Vehicles of the traffic in one state message at most (js/game/trafficShare.js sends fewer). */
export const MAX_VEHICLES = 16;
// A vehicle in its lane, or one that slides or stands after a hit: whole numbers [min, max]; what they mean: entry() of js/game/trafficShare.js.
const HEAD = [[1, MAX_ID], [1, MAX_ID], [0, MAX_ID], [0, 0x7fffffff], [0, 1e8]];
const ROWS = { 8: [...HEAD, [-1e4, 1e4], [0, 1e4], [-1e4, 1e4]], 11: [...HEAD, [-1e7, 1e7], [-1e7, 1e7], [-3200, 3200], [-12000, 12000], [-12000, 12000], [-20000, 20000]] };
const isRow = (r, rows = ROWS) => { const lim = Array.isArray(r) ? rows[r.length] : null; return !!lim && lim.every(([lo, hi], i) => Number.isInteger(r[i]) && r[i] >= lo && r[i] <= hi); };
/** The traffic in a state message: { v: rows }, without the ones that make no sense; {} when the sender knows of none (an old page). */
const vehicles = (o) => (Array.isArray(o.v) ? { v: o.v.slice(0, MAX_VEHICLES).filter((r) => isRow(r)) } : {});
/** Rows about the road events in one state message at most (js/game/eventShare.js sends fewer). */
export const MAX_WORKS = 12;
// A notice about an event; a thing at rest or in the air; a vehicle that belongs to an event. What they mean: thingRow() and bodyRow() of js/game/eventShare.js.
const EVENT = [1, 1e6], THING = [EVENT, [0, 199], [1, MAX_ID], [1, MAX_ID], [-1e7, 1e7], [-1e6, 1e6], [-1e7, 1e7], [-3200, 3200], [-1100, 1100], [-1100, 1100], [-1100, 1100]];
const WORKS = { 2: [EVENT, [0, 1]], 11: THING, 17: [...THING, [-12000, 12000], [-12000, 12000], [-12000, 12000], [-3200, 3200], [-60000, 60000], [-60000, 60000]],
  12: [EVENT, [200, 299], [1, MAX_ID], [1, MAX_ID], [0, 1], [0, 1e8], [-1e7, 1e7], [-1e7, 1e7], [-3200, 3200], [-12000, 12000], [-12000, 12000], [-20000, 20000]] };
/** The road events in a state message: { w: rows }, without the ones that make no sense; {} when there is nothing to say. */
const works = (o) => (Array.isArray(o.w) ? { w: o.w.slice(0, MAX_WORKS).filter((r) => isRow(r, WORKS)) } : {});
/** Turn signals and headlight flash in a state message: { l: bits of js/car/signals.js }; {} when all is off, from an old page, or for nonsense. */
const lamps = (o) => (Number.isInteger(o.l) && o.l > 0 && o.l <= ALL_LAMPS ? { l: o.l } : {});
/** The traffic of a room: { traffic: 1 unless its host said no, level: 'low' or 'high' when it is not the usual }. An old page or server knows only the first: medium. */
const LEVELS = ['low', 'high'];
const levelOf = (o) => (o.traffic !== 0 && LEVELS.includes(o.level) ? { level: o.level } : {});
const trafficOf = (o) => ({ traffic: o.traffic === 0 ? 0 : 1, ...levelOf(o) });
/** A traffic mode (TRAFFICS) as these fields, and back. */
export const packTraffic = (mode) => trafficOf({ traffic: mode === 'none' ? 0 : 1, level: mode });
export const readTraffic = (o) => (o.traffic !== 1 ? 'none' : o.level ?? 'medium');

const carAndLook = (o) => { const car = carId(o.car); return { car, look: car === null ? null : cleanLook(o.look, car) }; };

const setupOf = (o) => ({ track: trackId(o.track), ...conditionsFor(o), ...trafficOf(o) });

const CLIENT = {
  create: (o) => msg('create', { name: cleanName(o.name), ...carAndLook(o), track: trackId(o.track), ...conditionsFor(o), ...trafficOf(o) }),
  join: (o) => msg('join', { code: code(o.code), name: cleanName(o.name), ...carAndLook(o) }),
  state: (o) => msg('state', { f: cleanFrame(o.f), d: drift(o.d), s: score(o.s), p: raced(o.p), ...lamps(o), ...vehicles(o), ...works(o) }),
  race: (o) => msg('race', { on: drift(o.on) }),
  finish: (o) => msg('finish', { time: raceTime(o.time), score: points(o.score) }),
  zone: (o) => msg('zone', { zone: cleanText(o.zone, ZONE_MAX), grade: grade(o.grade), points: points(o.points) }),
  car: (o) => msg('car', carAndLook(o)),
  // On the way into the run (0: the track loads), in it (1) or back from it in the room (2). A page from before this word says it by its first state.
  drive: (o) => msg('drive', { on: o.on === 2 ? 2 : drift(o.on) }),
  // The host, while no race is on: another track, time, weather or traffic for the room. Who drives changes SETUP_COUNTDOWN later.
  setup: (o) => msg('setup', setupOf(o)),
  ping: (o) => msg('ping', { c: time(o.c) }),
};

function player(o) {
  if (!isPlainObject(o)) return null;
  const p = { id: id(o.id), name: cleanName(o.name), ...carAndLook(o), score: score(o.score) };
  for (const k in p) if (p[k] === null) return null;
  if (o.drives === 1) p.drives = 1; // left out by a server from before it
  return p;
}

function players(list) {
  if (!Array.isArray(list) || list.length > MAX_PLAYERS) return null;
  const out = [];
  for (const o of list) { const p = player(o); if (!p) return null; out.push(p); }
  return out;
}

function slots(list) {
  return Array.isArray(list) && list.length >= 1 && list.length <= MAX_PLAYERS && list.every((v) => id(v) !== null)
    && new Set(list).size === list.length ? [...list] : null;
}

function results(list) {
  if (!Array.isArray(list) || list.length > MAX_PLAYERS) return null;
  const out = [];
  for (const o of list) {
    if (!isPlainObject(o)) return null;
    const r = { id: id(o.id), name: cleanName(o.name), score: points(o.score) };
    for (const k in r) if (r[k] === null) return null;
    r.time = o.time === null ? null : raceTime(o.time);
    if (o.time !== null && r.time === null) return null;
    out.push(r);
  }
  return out;
}

const SERVER = {
  welcome: (o) => msg('welcome', { id: id(o.id), code: code(o.code), track: trackId(o.track), ...conditionsFor(o), ...birthOf(o), ...turnOf(o), host: id(o.host), players: players(o.players) }),
  joined: (o) => msg('joined', { player: player(o.player) }),
  left: (o) => msg('left', { id: id(o.id) }),
  host: (o) => msg('host', { id: id(o.id) }),
  state: (o) => msg('state', { id: id(o.id), f: cleanFrame(o.f), d: drift(o.d), s: score(o.s), p: raced(o.p), ts: time(o.ts), ...lamps(o), ...vehicles(o), ...works(o) }),
  grid: (o) => msg('grid', { go: time(o.go), slots: slots(o.slots) }),
  result: (o) => msg('result', { id: id(o.id), time: raceTime(o.time), score: points(o.score) }),
  over: (o) => msg('over', { results: results(o.results) }),
  zone: (o) => msg('zone', { id: id(o.id), zone: cleanText(o.zone, ZONE_MAX), grade: grade(o.grade), points: points(o.points) }),
  car: (o) => msg('car', { id: id(o.id), ...carAndLook(o) }),
  drive: (o) => msg('drive', { id: id(o.id), on: o.on === 0 ? 0 : 1 }), // 0: back in the room
  setup: (o) => msg('setup', { ...setupOf(o), ...birthOf(o), ...turnOf(o) }),
  pong: (o) => msg('pong', { c: time(o.c), ts: time(o.ts) }),
  error: (o) => msg('error', { code: ERROR_CODES.includes(o.code) ? o.code : null }),
};

const own = (table, t) => Object.prototype.hasOwnProperty.call(table, t);

/**
 * A client → server message, validated and cleaned (unknown fields dropped), or null.
 * @param {string} text
 */
export function parseClient(text) {
  const o = parseJson(text, MAX_MESSAGE_BYTES);
  return o && own(CLIENT, o.t) ? CLIENT[o.t](o) : null;
}

/**
 * A server → client message, validated and cleaned (unknown fields dropped), or null.
 * @param {string} text
 */
export function parseServer(text) {
  const o = parseJson(text, MAX_SERVER_MESSAGE_BYTES);
  return o && own(SERVER, o.t) ? SERVER[o.t](o) : null;
}
