// The day over the expressway. One clock drives the way of sun and moon, the look of the air and every lamp. The looks of moods.js stay
// as fixed points; between them all values are blended, with a red dawn, an afterglow and a deep blue where a plain blend would be grey.
// The look is one object whose colours and numbers change in place, so whoever holds one of its colours sees it change.
// Spec: docs/superpowers/specs/2026-12-25-living-expressway-design.md
import { sunHeight, sunAt, moonAt } from './sunWay.js';
import * as THREE from 'three';
import { MOODS, moodOf, weatherMood } from '../moods.js';
import { WEATHERS } from '../conditions.js';
import { createWeather } from './weather.js';
import { CLOUDS, createSpecial, bankOf, deckOf } from './special.js';
import { seaAir } from './look.js';
import { SEA } from './shore.js';
import { seeded } from '../noise.js';

const c3 = (r, g, b) => new THREE.Color(r, g, b);
const clamp01 = (x) => Math.min(1, Math.max(0, x)), mix = (a, b, k) => a + (b - a) * k;
const smooth = (x, a, b) => { const k = clamp01((x - a) / (b - a)); return k * k * (3 - 2 * k); };

// ---- the clock
/** Hour of the day against minutes of play: a day takes 29 minutes, the evening and the morning more of them than noon. */
const RUN = [[0, 4.4], [6, 9.5], [9.5, 14.5], [15.5, 17], [20.5, 19.5], [29, 28.4]];
/** Minutes of play in a day. */
export const DAY = 29;
/** Hour at which a chosen time of day begins. */
export const HOUR = Object.freeze({ morning: 7.2, noon: 12, afternoon: 15.6, dusk: 17.81, night: 20.5 });
const wrap = (x, n) => ((x % n) + n) % n;
/** @param {number} minutes of play @returns {number} hour 0..24 */
export function hourAt(minutes) {
  const m = wrap(minutes, DAY);
  for (let i = 1; i < RUN.length; i++) if (m <= RUN[i][0]) return wrap(mix(RUN[i - 1][1], RUN[i][1], (m - RUN[i - 1][0]) / (RUN[i][0] - RUN[i - 1][0])), 24);
  return RUN[0][1];
}
/** The other way round. */
export function minutesAt(hour) {
  const h = wrap(hour - RUN[0][1], 24) + RUN[0][1];
  for (let i = 1; i < RUN.length; i++) if (h <= RUN[i][1]) return mix(RUN[i - 1][0], RUN[i][0], (h - RUN[i - 1][1]) / (RUN[i][1] - RUN[i - 1][1]));
  return 0;
}

/** The clock of a room: s of one step of its weather; s it is followed at most (half a day of play without a break; then the world stands still for everyone). */
const TICK = 0.05, OLDEST = 43200;

// ---- sun and moon
/** Between these hours the sun gives the light, else the moon. At both the sky looks the same all around, so nobody sees the change. */
export const SWAP = Object.freeze({ dawn: 4.7, dusk: 19.25 });
export { sunHeight, sunAt, moonAt };

// ---- the looks between the looks
const { morning, dusk, night } = MOODS;
/** The sun is just gone: a red rim where it went, blue above. */
const AFTERGLOW = {
  ...dusk, sunIntensity: 0, hemi: ['#6a78b0', '#3d3642', 0.85], fog: { color: '#414566', near: 42, far: 780 }, haze: { glow: c3(0.26, 0.1, 0.045), mist: 0.0024, height: 4.5 }, air: 0.004, env: 0.52,
  skyLight: c3(0.165, 0.185, 0.3), skyRadiance: c3(0.05, 0.055, 0.09), tone: { sun: c3(0.05, 0.03, 0.03), sky: c3(0.08, 0.085, 0.14) },
  sky: { ...dusk.sky, horizon: c3(0.86, 0.34, 0.19), away: c3(0.12, 0.125, 0.25), zenith: c3(0.017, 0.036, 0.145), glow: c3(0.75, 0.27, 0.12), glowAmount: [0.34, 0.3], cloudDark: c3(0.05, 0.048, 0.1), cloudLit: c3(0.46, 0.21, 0.2), cloudSun: c3(0.6, 0.2, 0.1),
    disc: c3(4, 1.6, 0.6), envSun: c3(1.5, 0.6, 0.25), envLine: c3(0.012, 0.014, 0.018), envGround: [c3(0.018, 0.018, 0.022), c3(0.03, 0.028, 0.034)], stars: 0.25, moon: 0.75 },
  grade: { ...dusk.grade, exposure: 1.24, gain: [1.02, 0.985, 1.0], bloom: { strength: 0.48, radius: 0.62, threshold: 0.95 } },
};
/** Neither sun nor moon counts: the same blue on every side. */
const DEEP = {
  ...night, sunIntensity: 0, hemi: ['#5a6cac', '#2a2830', 0.52], fog: { color: '#28324f', near: 38, far: 690 }, haze: { glow: c3(0, 0, 0), mist: 0.003, height: 4 }, air: 0.002, env: 0.34,
  skyLight: c3(0.088, 0.104, 0.175), skyRadiance: c3(0.042, 0.049, 0.08), tone: { sun: c3(0, 0, 0), sky: c3(0.042, 0.047, 0.08) },
  sky: { ...night.sky, horizon: c3(0.085, 0.1, 0.19), away: c3(0.085, 0.1, 0.19), zenith: c3(0.009, 0.017, 0.062), glow: c3(0, 0, 0), glowAmount: [0, 0], cloudDark: c3(0.022, 0.026, 0.048), cloudLit: c3(0.05, 0.056, 0.098), cloudSun: c3(0, 0, 0), cover: [0.51, 0.69], cirrus: 0.4,
    disc: c3(0, 0, 0), envSun: c3(0, 0, 0), envLine: c3(0.006, 0.007, 0.008), envGround: [c3(0.008, 0.008, 0.01), c3(0.013, 0.013, 0.016)], stars: 0.8, moon: 1 },
  grade: { ...night.grade, exposure: 1.38, gain: [0.985, 0.995, 1.04], bloom: { strength: 0.55, radius: 0.62, threshold: 0.88 } },
};
/** First light: rose over cold blue, mist on the water. */
const DAWN = {
  ...morning, sunIntensity: 0, hemi: ['#7f8fc4', '#4a4548', 0.85], fog: { color: '#66708f', near: 44, far: 820 }, haze: { glow: c3(0.34, 0.16, 0.09), mist: 0.0055, height: 3.5 }, air: 0.0045, env: 0.55,
  skyLight: c3(0.34, 0.4, 0.6), skyRadiance: c3(0.095, 0.11, 0.165), tone: { sun: c3(0.06, 0.04, 0.04), sky: c3(0.13, 0.145, 0.21) },
  sky: { ...morning.sky, horizon: c3(0.8, 0.42, 0.33), away: c3(0.2, 0.215, 0.36), zenith: c3(0.03, 0.075, 0.25), glow: c3(0.85, 0.42, 0.27), glowAmount: [0.34, 0.35], cloudDark: c3(0.1, 0.105, 0.17), cloudLit: c3(0.62, 0.36, 0.36), cloudSun: c3(0.55, 0.24, 0.16),
    disc: c3(5, 2.6, 1.5), envSun: c3(2, 1, 0.6), envLine: c3(0.02, 0.024, 0.024), envGround: [c3(0.035, 0.035, 0.04), c3(0.055, 0.052, 0.055)], stars: 0.12, moon: 0.7 },
  grade: { ...morning.grade, exposure: 1.18, gain: [1.02, 0.99, 1.0], bloom: { strength: 0.42, radius: 0.6, threshold: 1.05 } },
  headlights: true, lamps: 8,
};
/** The looks around the clock; eye: exposure of an eye used to the dark, deep inside a tunnel. */
const KEYS = [
  { h: 3.4, look: night, eye: 1 }, { h: SWAP.dawn, look: DEEP, eye: 1 }, { h: 5.45, look: DAWN, eye: 1.18 }, { h: HOUR.morning, look: morning, eye: 1.35 }, { h: 10.2, look: moodOf('day'), eye: 1.7 }, { h: 13.6, look: moodOf('day'), eye: 1.7 },
  { h: HOUR.afternoon, look: MOODS.afternoon, eye: 1.5 }, { h: HOUR.dusk, look: dusk, eye: 1.2 }, { h: 18.55, look: AFTERGLOW, eye: 1.1 }, { h: SWAP.dusk, look: DEEP, eye: 1 }, { h: HOUR.night, look: night, eye: 1 },
];

// ---- a look as a row of numbers
const COLORS = ['sunColor', 'hemi.0', 'hemi.1', 'fog.color', 'haze.glow', 'skyLight', 'skyRadiance', 'tone.sun', 'tone.sky', ...['horizon', 'away', 'zenith', 'glow', 'cloudDark', 'cloudLit', 'cloudSun', 'disc', 'envSun', 'envLine', 'envGround.0', 'envGround.1', 'gap'].map((k) => `sky.${k}`)];
const NUMBERS = ['sunIntensity', 'hemi.2', 'fog.near', 'fog.far', 'haze.mist', 'haze.height', 'air', 'env', 'clear', 'wet', 'rain', 'wind', 'eye', ...['glowAmount.0', 'glowAmount.1', 'cover.0', 'cover.1', 'stars', 'moon', 'cirrus', 'veil', 'bow', 'meet'].map((k) => `sky.${k}`),
  ...['exposure', 'contrast', 'saturation', 'lift.0', 'lift.1', 'lift.2', 'gain.0', 'gain.1', 'gain.2', 'vignette', 'bloom.strength', 'bloom.radius', 'bloom.threshold'].map((k) => `grade.${k}`)];
const path = (p) => { const way = p.split('.'), last = way.pop(); return { way, last }; };
const COLOR_AT = COLORS.map(path), NUMBER_AT = NUMBERS.map(path), SIZE = COLORS.length * 3 + NUMBERS.length;
/** m: the mist lies on the low land, not on the mountain. */
const MIST_TOP = 45;
const COVER = COLORS.length * 3 + NUMBERS.indexOf('sky.cover.0');
const holder = (o, way) => { for (const k of way) o = o?.[k]; return o; };
const tmp = new THREE.Color();
function pack(look) {
  const row = new Float32Array(SIZE);
  COLOR_AT.forEach(({ way, last }, i) => { const c = holder(look, way)?.[last]; if (c == null) return; (c.isColor ? tmp.copy(c) : tmp.set(c)).toArray(row, i * 3); });
  NUMBER_AT.forEach(({ way, last }, i) => { row[COLORS.length * 3 + i] = holder(look, way)?.[last] ?? (last === 'meet' ? 0.1 : 0); });
  return row;
}
/** A look through the sea air (look.js). Only the full night steps back behind the lamps there, not the twilight with a moon in it. */
function seen(look) {
  if (look.sunIntensity > 0) return seaAir(look);
  const { moon } = look.sky, o = seaAir({ ...look, sky: { ...look.sky, moon: 0 } });
  return { ...o, sky: { ...o.sky, moon } };
}
/** An empty look of the same shape; its colours are written in place. */
function blank() {
  const o = { hemi: [], fog: {}, haze: {}, tone: {}, sky: { glowAmount: [0, 0], cover: [0, 0], envGround: [], roundStars: true }, grade: { lift: [0, 0, 0], gain: [0, 0, 0], bloom: { round: true } } };
  for (const { way, last } of COLOR_AT) holder(o, way)[last] = new THREE.Color();
  return o;
}

/**
 * The lamps of the expressway, 0..1, as uniforms. They come on one after another while the sun goes down, and go out in the morning.
 * windows: share of the lit windows that are lit already; city: windows, signs, screens; street: lamps along the road; built: everything
 * else that shines; show: the bridge; station, yard: fuel stations; dark: 1 in the depth of night, 0 at dusk and by day.
 * gloom 0..1: under black clouds they come on earlier.
 */
const lamps = () => Object.fromEntries(['windows', 'city', 'street', 'built', 'show', 'station', 'yard', 'dark'].map((k) => [k, { value: 0 }]));
export function lampsAt(hour, out = lamps(), gloom = 0) {
  const e = sunHeight(hour) - 5 * gloom, on = (a, b) => 1 - smooth(e, b, a), dark = 1 - smooth(e, -9, 1), h = wrap(hour, 24), late = h < 12 ? smooth(h, 0, 1.6) * (1 - smooth(h, 3.6, 5)) : 0;
  out.windows.value = on(15, 6) * (1 - 0.45 * late); out.city.value = on(13, 6) * mix(0.7, 0.9, dark); out.street.value = on(7.6, 6); out.built.value = on(10, 6);
  out.show.value = on(8.6, 6.2) * mix(1, 0.8, dark); out.station.value = mix(mix(0.36, 0.46, out.built.value), 0.3, dark); out.yard.value = on(8.2, 6) * mix(1, 0.7, dark); out.dark.value = dark;
  return out;
}
/** Below this height of the sun (degrees) cars drive with their lights on. */
const HEADLIGHTS = 9;

/**
 * @param {{ time?: string, weather?: string, random?: () => number }} [o] js/world/conditions.js: where the day begins; time and weather go on from there together
 * @returns {{ look: object, lamps: object, weather: object (weather.js), special: object (special.js), hour: number, minutes: number, running: boolean, rate: number, start(time?: string): void, set(hour: number): void, step(dt: number): boolean, turn(weather: string, seconds?: number): void }}
 *   clock: { seed, age() s | null } of an online room, or null. With it everything drawn by chance comes from the seed and moves in fixed steps, so whoever has the same clock
 *   sees the same day and weather, also after joining late or a pause. Set it before start(). leapt: the last step() made up for a longer time.
 *   look: a Mood (moods.js) that lives; besides `moonDir`, `eye` and `clear`. running: whether step() moves the clock; rate: how fast, 1 = a day in DAY minutes
 */
export function createDay({ time = 'dusk', weather = 'clear', random = Math.random } = {}) {
  const draw = { sky: random, special: random, chance: random };
  const look = blank(), out = lamps(), base = Object.fromEntries(WEATHERS.map((w) => [w, weatherMood(MOODS.day, w)]));
  const all = Object.fromEntries(WEATHERS.map((w) => [w, KEYS.map((k) => pack({ ...seen(weatherMood(k.look, w)), eye: k.eye }))])), row = new Float32Array(SIZE);
  const sky = createWeather({ weather, rainOf: (w) => base[w].rain, windOf: (w) => base[w].wind, random: () => draw.sky() }), special = createSpecial({ random: () => draw.special(), chance: () => draw.chance() }), now = { hour: 0, weather: sky, running: true }, bank = { phase: 0 }, deck = {};
  Object.assign(look, { sunDir: new THREE.Vector3(), moonDir: new THREE.Vector3(), lightning: false, headlights: false, lamps: 0 });
  // The moon keeps its own colour while the disc of the sun changes.
  Object.assign(look.sky, { coverOld: [0, 0], coverNew: [0, 0], front: 0, side: 1, moonColor: new THREE.Color().copy(night.sky.disc), moonGlow: new THREE.Color().copy(night.sky.glow) });
  const day = {
    look, lamps: out, weather: sky, special, /** 0..1: how high above the city the car is; its height in m. */ up: 0, y: 0, hour: 0, minutes: 0, running: false, rate: 1, clock: null, leapt: false,
    start(at = time) {
      const { clock } = day;
      if (clock && clock === kept) { catchUp(); show(); return; } // the time of a room does not begin again
      kept = clock; ticks = 0; draw.sky = clock ? seeded(clock.seed) : random; draw.special = clock ? seeded(clock.seed ^ 0x5bd1e995) : random; draw.chance = clock ? seeded(clock.seed ^ 0x1b873593) : random; special.shared = !!clock;
      sky.start(); day.minutes = minutesAt(HOUR[at] ?? HOUR.dusk); began = day.minutes; if (clock) day.running = true;
      now.hour = hourAt(day.minutes); now.running = day.running; special.start(now); if (clock) catchUp(); show();
    },
    set(hour) { day.minutes = minutesAt(hour); show(); },
    /** @returns {boolean} whether the look has changed */
    step(dt) {
      if (!(dt > 0)) return false;
      if (day.clock && day.clock === kept) { catchUp(); show(); return true; }
      day.leapt = false;
      const risen = Math.abs(day.up - shown) > 0.004 || Math.abs(day.y - seenAt) > 3;
      if (day.running) { day.minutes = wrap(day.minutes + dt * day.rate / 60, DAY); sky.step(dt * day.rate, day.hour); }
      // What happens in a storm happens in one that stands still too.
      now.hour = day.hour; now.running = day.running; bank.phase = (bank.phase + dt * 0.11) % 251.32;
      const moved = special.step(dt * Math.max(1, day.rate), now);
      if (day.running || moved || risen) show();
      return day.running || moved || risen;
    },
    /** Another weather, in so many seconds of play. */
    turn(to, seconds) { sky.turn(to, seconds); show(); },
  };
  let shown = 0, seenAt = 0, kept = null, ticks = 0, began = 0;
  /** On to the present of the room. The weather goes by the hour of its own steps, not by that of the picture. */
  function catchUp() {
    const age = Math.min(OLDEST, day.clock.age() ?? 0), was = ticks, to = Math.floor(age / TICK);
    now.running = true;
    while (ticks < to) { ticks++; now.hour = hourAt(began + ticks * TICK / 60); sky.step(TICK, now.hour); special.step(TICK, now); }
    bank.phase = (age * 0.11) % 251.32; day.leapt = ticks - was > 2 / TICK;
    day.minutes = wrap(began + Math.max(age, ticks * TICK) / 60, DAY);
  }
  function show() {
    const hour = day.hour = hourAt(day.minutes), n = KEYS.length;
    let i = n - 1;
    for (let k = 0; k < n; k++) if (hour >= KEYS[k].h) i = k;
    if (hour < KEYS[0].h) i = n - 1;
    const a = KEYS[i], b = KEYS[(i + 1) % n], k = wrap(hour - a.h, 24) / wrap(b.h - a.h, 24), from = all[sky.from], to = all[sky.to], j2 = (i + 1) % n, s = sky.sky, A = from[i], B = from[j2], C = to[i], D = to[j2];
    for (let q = 0; q < SIZE; q++) { const x = mix(A[q], B[q], k); row[q] = s > 0 ? mix(x, mix(C[q], D[q], k), s) : x; }
    for (let j = 0; j < COLOR_AT.length; j++) { const { way, last } = COLOR_AT[j], c = holder(look, way)[last], q = j * 3; c.r = row[q]; c.g = row[q + 1]; c.b = row[q + 2]; }
    for (let j = 0, q = COLOR_AT.length * 3; j < NUMBER_AT.length; j++, q++) { const { way, last } = NUMBER_AT[j]; holder(look, way)[last] = row[q]; }
    // High above the city the air is clearer, the more so the drier it is: one looks down on the haze.
    shown = day.up; seenAt = day.y; const thin = shown * (0.3 + 2.5 * look.clear); look.fog.near *= 1 + 2 * thin; look.fog.far *= 1 + thin;
    // The new clouds come over as a front (sky.js), else the whole sky would close within seconds.
    const { coverOld, coverNew } = look.sky; for (let q = 0; q < 2; q++) { coverOld[q] = mix(A[COVER + q], B[COVER + q], k); coverNew[q] = mix(C[COVER + q], D[COVER + q], k); }
    look.sky.front = s;
    // Where sun and moon take turns the clouds are lit from no side, so nobody sees it.
    look.sky.side = smooth(Math.min(Math.abs(hour - SWAP.dawn), Math.abs(hour - SWAP.dusk)), 0.02, 0.8);
    // Rain, wind and the wet road keep their own time in a change.
    const top = smooth(day.y, 330, 420), under = special.clouds * (1 - smooth(day.y, CLOUDS.low - 10, CLOUDS.top + 8)); look.haze.deck = deckOf(special.clouds, special.thunder * top, deck); /* from below only a veil */ deck.density *= 1 - 0.65 * under; look.up = top; look.clouds = special.clouds; look.thunder = special.thunder * top;
    look.sky.milky = smooth(day.y, 120, 330) * look.clear * (1 - clamp01(sky.rain * 4));
    look.haze.bank = bankOf(special.fog, bank); look.haze.low = SEA; look.haze.top = MIST_TOP; look.waves = special.waves; sky.water.spray = special.spray;
    look.rain = sky.rain; look.wind = sky.wind; look.wet = sky.water.film; look.lightning = sky.storm > 0.55;
    const sunny = hour >= SWAP.dawn && hour < SWAP.dusk, up = sunHeight(hour);
    moonAt(hour, look.moonDir);
    if (sunny) { sunAt(hour, look.sunDir); look.sunIntensity *= smooth(up, -0.4, 3.6); } else look.sunDir.copy(look.moonDir);
    look.sunIntensity *= 1 - 0.5 * under;
    if (look.thunder > 0) { const k = 1 - 0.42 * look.thunder; look.fog.color.multiplyScalar(k); look.skyLight.multiplyScalar(k); look.hemi[2] *= k; look.sky.horizon.multiplyScalar(k); look.sky.away.multiplyScalar(k); }
    lampsAt(hour, out, Math.max(clamp01(sky.rain * 1.25), 1.5 * special.fog, 0.8 * under));
    look.lamps = out.street.value > 0 ? 8 : 0; look.headlights = up < HEADLIGHTS || sky.rain > 0.6 || special.fog > 0.3;
  }
  day.start();
  return day;
}
