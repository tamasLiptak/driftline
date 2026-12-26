// Light, sky, fog and colour grade per time of day (js/world/conditions.js), with a weather layer on top
// (conditionsMood). Light, sky, haze (js/world/haze.js) and grade of a mood belong together: the fog colour
// is the far land, haze.glow and sky.horizon the air toward the sun, sky.away the other side.
import * as THREE from 'three';
import { moodOfTime } from './conditions.js';

const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
const c3 = (r, g, b) => new THREE.Color(r, g, b);   // linear values, no colour-space conversion

/**
 * @typedef {object} Mood
 * @property {THREE.Vector3} sunDir unit, toward the sun
 * @property {string} sunColor
 * @property {number} sunIntensity
 * @property {[string, string, number]} hemi sky colour, ground colour, intensity
 * @property {{ color: string, near: number, far: number }} fog
 * @property {{ glow: THREE.Color, mist: number, height: number }} haze light in the air toward the sun, ground mist density (1/m) and layer height (m), see haze.js
 * @property {number} air density of the air itself (1/m) on top of the ground mist, for light seen in it (js/fx/air.js); 0 = clear air
 * @property {number} env environment map intensity
 * @property {THREE.Color} skyLight constant sky light of matte materials and dry asphalt
 * @property {THREE.Color} skyRadiance constant reflected sky of dry asphalt
 * @property {{ sun: THREE.Color, sky: THREE.Color }} tone hand-lit effects (smoke)
 * @property {object} sky colours of the sky shader: horizon toward the sun, `away` on the other side; cirrus, stars, moon,
 *   gap, veil, bow and meet (how far up the haze reaches) are optional
 * @property {boolean} headlights cars drive with their lights on
 * @property {number} lamps real point lights near the car (lamp heads glow in any case)
 * @property {Grade} grade colour grade and bloom of the post effects (js/fx/post.js)
 * @property {number} [wet] 0..1 road wetness (conditionsMood)
 * @property {number} [rain] 0..1 rain strength (conditionsMood)
 * @property {number} [wind] 0..1 storm wind (conditionsMood)
 * @property {boolean} [lightning] storm strikes (conditionsMood)
 */

/**
 * Applied to the linear HDR image before tone mapping.
 * @typedef {object} Grade
 * @property {number} exposure multiplier before tone mapping
 * @property {number} contrast around middle grey (1 = none)
 * @property {number} saturation 1 = none, 0 = grey
 * @property {[number, number, number]} lift added to the shadows (small linear values)
 * @property {[number, number, number]} gain multiplier per channel (white balance)
 * @property {number} vignette 0..1, darkening toward the corners
 * @property {{ strength: number, radius: number, threshold: number }} bloom UnrealBloomPass values; threshold in linear luminance; `round` (port): halos without corners
 */

/** @type {Record<string, Mood>} */
export const MOODS = {
  morning: {
    // Low golden sun, cool shadows, mist on the ground.
    sunDir: v3(0.75, 0.2, -0.45).normalize(),
    sunColor: '#ffbf80', sunIntensity: 3.3,
    hemi: ['#8fabdc', '#5f574c', 0.85],
    fog: { color: '#a9b6c9', near: 60, far: 950 },
    haze: { glow: c3(0.75, 0.42, 0.2), mist: 0.0075, height: 3.5 }, air: 0.006,
    env: 0.8,
    skyLight: c3(0.8, 0.95, 1.26), skyRadiance: c3(0.23, 0.27, 0.35),
    tone: { sun: new THREE.Color('#ffcf9e').multiplyScalar(0.75), sky: c3(0.25, 0.29, 0.37) },
    sky: {
      horizon: c3(1.1, 0.68, 0.42), away: c3(0.5, 0.5, 0.66), zenith: c3(0.09, 0.21, 0.5), glow: c3(1.0, 0.6, 0.32), glowAmount: [0.55, 0.9],
      cloudDark: c3(0.34, 0.35, 0.46), cloudLit: c3(1.35, 0.98, 0.76), cloudSun: c3(1.3, 0.7, 0.35), cover: [0.5, 0.68], cirrus: 0.8,
      disc: c3(16, 11.5, 7.5), envSun: c3(24, 16.5, 10), envLine: c3(0.045, 0.055, 0.04),
      envGround: [c3(0.10, 0.10, 0.10), c3(0.15, 0.145, 0.135)],
    },
    grade: {
      exposure: 1.05, contrast: 1.06, saturation: 1.12,
      lift: [0.002, 0.003, 0.008], gain: [1.04, 1.0, 0.96], vignette: 0.24,
      bloom: { strength: 0.3, radius: 0.6, threshold: 1.3 },
    },
    headlights: false, lamps: 0,
  },
  day: {
    // High white sun, deep blue sky, heaps of fair-weather cloud.
    sunDir: v3(-0.62, 0.5, 0.48).normalize(),
    sunColor: '#ffe8cc', sunIntensity: 3.9,
    hemi: ['#9cc0f0', '#6b6455', 1.05],
    fog: { color: '#a3bad0', near: 110, far: 1250 },
    haze: { glow: c3(0.3, 0.24, 0.16), mist: 0, height: 5 }, air: 0,
    env: 1.15,
    skyLight: c3(1.36, 1.64, 2.02), skyRadiance: c3(0.28, 0.35, 0.44),
    tone: { sun: new THREE.Color('#ffe6c8').multiplyScalar(0.8), sky: c3(0.30, 0.34, 0.40) },
    sky: {
      horizon: c3(0.58, 0.72, 0.88), away: c3(0.42, 0.58, 0.8), zenith: c3(0.045, 0.16, 0.5), glow: c3(1.0, 0.8, 0.55), glowAmount: [0.22, 0.5],
      cloudDark: c3(0.4, 0.47, 0.6), cloudLit: c3(1.55, 1.48, 1.38), cloudSun: c3(0.9, 0.7, 0.45), cover: [0.5, 0.63], cirrus: 0.45,
      disc: c3(16, 14.6, 11.5), envSun: c3(26, 22.3, 16.5), envLine: c3(0.055, 0.07, 0.04),
      envGround: [c3(0.11, 0.11, 0.105), c3(0.16, 0.155, 0.14)],
    },
    grade: {
      exposure: 1.14, contrast: 1.05, saturation: 1.14,
      lift: [0.002, 0.003, 0.006], gain: [1.02, 1.0, 0.98], vignette: 0.2,
      bloom: { strength: 0.22, radius: 0.5, threshold: 1.5 },
    },
    headlights: false, lamps: 0,
  },
  afternoon: {
    // Warm low light, amber haze toward the sun, blue behind.
    sunDir: v3(-0.52, 0.27, 0.78).normalize(),
    sunColor: '#ffbd78', sunIntensity: 3.9,
    hemi: ['#a4bbe4', '#7d6748', 0.95],
    fog: { color: '#b9b4ab', near: 90, far: 1150 },
    haze: { glow: c3(0.7, 0.36, 0.12), mist: 0.0012, height: 6 }, air: 0.0015,
    env: 1.05,
    skyLight: c3(1.16, 1.24, 1.48), skyRadiance: c3(0.32, 0.32, 0.36),
    tone: { sun: new THREE.Color('#ffc98f').multiplyScalar(0.85), sky: c3(0.32, 0.33, 0.37) },
    sky: {
      horizon: c3(1.15, 0.76, 0.44), away: c3(0.55, 0.56, 0.64), zenith: c3(0.085, 0.2, 0.47), glow: c3(1.0, 0.56, 0.24), glowAmount: [0.55, 0.8],
      cloudDark: c3(0.4, 0.37, 0.42), cloudLit: c3(1.5, 1.08, 0.7), cloudSun: c3(1.4, 0.7, 0.26), cover: [0.51, 0.66], cirrus: 0.75,
      disc: c3(16, 11.6, 7), envSun: c3(28, 18.5, 9.5), envLine: c3(0.06, 0.065, 0.04),
      envGround: [c3(0.12, 0.11, 0.10), c3(0.18, 0.16, 0.13)],
    },
    grade: {
      exposure: 1.1, contrast: 1.07, saturation: 1.12,
      lift: [0.004, 0.003, 0.004], gain: [1.05, 1.0, 0.93], vignette: 0.26,
      bloom: { strength: 0.3, radius: 0.6, threshold: 1.3 },
    },
    headlights: false, lamps: 0,
  },
  dusk: {
    // The sun touches the hills: fire on one side, violet and blue on the other.
    sunDir: v3(0.35, 0.085, -0.93).normalize(),
    sunColor: '#ff8238', sunIntensity: 1.5,
    hemi: ['#8088b4', '#5a4638', 1.15],
    fog: { color: '#57506f', near: 45, far: 800 },
    haze: { glow: c3(0.5, 0.2, 0.05), mist: 0.002, height: 5 }, air: 0.006,
    env: 0.75,
    skyLight: c3(0.31, 0.32, 0.45), skyRadiance: c3(0.075, 0.075, 0.11),
    tone: { sun: new THREE.Color('#ff9a60').multiplyScalar(0.45), sky: c3(0.14, 0.14, 0.22) },
    sky: {
      horizon: c3(1.4, 0.55, 0.18), away: c3(0.4, 0.25, 0.4), zenith: c3(0.045, 0.07, 0.24), glow: c3(1.0, 0.42, 0.13), glowAmount: [0.5, 0.8],
      cloudDark: c3(0.13, 0.1, 0.2), cloudLit: c3(1.4, 0.56, 0.3), cloudSun: c3(1.3, 0.48, 0.15), cover: [0.48, 0.66], cirrus: 1,
      disc: c3(11, 5.2, 1.9), envSun: c3(13, 5.8, 2.1), envLine: c3(0.02, 0.022, 0.025),
      envGround: [c3(0.03, 0.03, 0.035), c3(0.05, 0.045, 0.05)],
    },
    grade: {
      exposure: 1.12, contrast: 1.08, saturation: 1.14,
      lift: [0.003, 0.003, 0.011], gain: [1.05, 0.98, 0.96], vignette: 0.3,
      bloom: { strength: 0.42, radius: 0.62, threshold: 1.0 },
    },
    headlights: true, lamps: 8,
  },
  night: {
    // The "sun" is the moon: weak and cool. Headlights and lamps do the work.
    sunDir: v3(-0.52, 0.36, 0.72).normalize(),
    sunColor: '#a8bcff', sunIntensity: 0.75,
    hemi: ['#5a6ca6', '#22201c', 0.32],
    fog: { color: '#18233a', near: 35, far: 620 },
    haze: { glow: c3(0.03, 0.036, 0.055), mist: 0.0035, height: 3.5 }, air: 0.0015,
    env: 0.24,
    skyLight: c3(0.05, 0.06, 0.097), skyRadiance: c3(0.032, 0.038, 0.06),
    tone: { sun: new THREE.Color('#9fb4ff').multiplyScalar(0.08), sky: c3(0.03, 0.035, 0.055) },
    sky: {
      horizon: c3(0.045, 0.058, 0.105), away: c3(0.04, 0.04, 0.06), zenith: c3(0.004, 0.007, 0.022), glow: c3(0.4, 0.48, 0.7), glowAmount: [0.03, 0.05],
      cloudDark: c3(0.008, 0.01, 0.018), cloudLit: c3(0.085, 0.1, 0.15), cloudSun: c3(0.2, 0.23, 0.32), cover: [0.53, 0.72], cirrus: 0.25,
      disc: c3(2.6, 2.7, 2.9), envSun: c3(1.8, 2, 2.6), envLine: c3(0.004, 0.005, 0.004),
      envGround: [c3(0.006, 0.006, 0.007), c3(0.01, 0.01, 0.012)],
      stars: 1, moon: 1,
    },
    edgeMarkers: true,
    grade: {
      exposure: 1.45, contrast: 1.08, saturation: 1.06,
      lift: [0.003, 0.004, 0.011], gain: [0.97, 1.0, 1.06], vignette: 0.32,
      bloom: { strength: 0.6, radius: 0.62, threshold: 0.85 },
    },
    headlights: true, lamps: 8,
  },
};

/**
 * Weather layer per weather (clear has none). sun/hemi/disc/glow: factors; grey: share toward grey; tint: colour of
 * the weather itself, on what is left; dark: factor on sky and fog colours; belly: factor on the dark side of the
 * clouds; fogK: factor on the fog distances, fogCap: largest fog far (m); cover: cloud cover thresholds (lower =
 * more sky covered); stars: share of the stars and the moon left; gap: light under the cloud deck at the horizon,
 * in units of the horizon colour; veil: rain shafts in the distance; bow: rainbow by day; mist: added ground mist (1/m); air: added density of the air (1/m).
 */
const WEATHER = {
  cloudy: { sun: 0.4, hemi: 1.1, grey: 0.4, tint: [0.97, 1, 1.05], dark: 0.74, belly: 0.62, fogK: 0.85, fogCap: Infinity, sat: 0.98, con: 1.02, cover: [0.29, 0.52], glow: 0.6, disc: 0.4, stars: 0.35, gap: 0.12, veil: 0, bow: 0, mist: 0, air: 0.0005, wet: 0, rain: 0, wind: 0.2 },
  drizzle: { sun: 0.42, hemi: 1.12, grey: 0.35, tint: [0.96, 1, 1.05], dark: 0.8, belly: 0.62, fogK: 0.6, fogCap: Infinity, sat: 0.97, con: 1.02, cover: [0.32, 0.52], glow: 0.65, disc: 0.3, stars: 0.15, gap: 0.22, veil: 0.3, bow: 1, mist: 0.002, air: 0.002, wet: 0.6, rain: 0.35, wind: 0.3 },
  rain: { sun: 0.01, hemi: 1.35, grey: 0.6, tint: [0.88, 1, 1.13], dark: 0.6, belly: 0.5, fogK: 0.45, fogCap: 450, sat: 0.95, con: 1.05, cover: [0.12, 0.44], glow: 0.2, disc: 0, stars: 0, gap: 0.3, veil: 0.65, bow: 0, mist: 0.004, air: 0.003, wet: 1, rain: 0.8, wind: 0.5 },
  storm: { sun: 0.006, hemi: 1.15, grey: 0.6, tint: [0.82, 1, 1.12], dark: 0.36, belly: 0.34, fogK: 0.35, fogCap: 320, sat: 0.95, con: 1.1, cover: [0.08, 0.46], glow: 0.1, disc: 0, stars: 0, gap: 0.42, veil: 0.9, bow: 0, mist: 0.006, air: 0.004, wet: 1, rain: 1, wind: 1, lightning: true },
};

/** A linear colour moved toward its own grey by `grey`, tinted, then scaled by `dark`. */
function dull(c, grey, dark, tint = [1, 1, 1]) {
  const l = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  return new THREE.Color((c.r + (l - c.r) * grey) * tint[0], (c.g + (l - c.g) * grey) * tint[1], (c.b + (l - c.b) * grey) * tint[2]).multiplyScalar(dark);
}
/** Same for an sRGB colour string; returns '#rrggbb'. */
function dullHex(hex, grey, dark, tint) {
  return '#' + dull(new THREE.Color(hex), grey, dark, tint).getHexString();
}

const conditionsCache = new Map();

/**
 * The look of a time of day in a weather: the time's mood, with the weather layer on top. Frozen, memoized.
 * Clear weather keeps every field of the time's mood, so a track's default look does not change.
 * @param {string} time js/world/conditions.js TIMES
 * @param {string} weather js/world/conditions.js WEATHERS
 * @returns {Mood}
 */
export function conditionsMood(time, weather) {
  const key = `${time}|${weather}`;
  const hit = conditionsCache.get(key);
  if (hit) return hit;
  const m = weatherMood(moodOf(moodOfTime(time)), weather);
  Object.freeze(m);
  conditionsCache.set(key, m);
  return m;
}

/** The weather layer on top of any look. @param {Mood} base @param {string} weather @returns {Mood} */
export function weatherMood(base, weather) {
  const w = WEATHER[weather];
  let m;
  if (!w) {
    m = { ...base, wet: 0, rain: 0, wind: 0, lightning: false };
  } else {
    // A dusk or night sky is dark already: the weather takes less away, so the road stays readable.
    const late = base.headlights, k = base.sky, g = w.grey, d = late ? 1 - (1 - w.dark) * 0.5 : w.dark, t = w.tint;
    const far = Math.min(base.fog.far * w.fogK, w.fogCap);
    m = {
      ...base,
      sunColor: dullHex(base.sunColor, g, 1), sunIntensity: base.sunIntensity * w.sun,
      hemi: [dullHex(base.hemi[0], g, 1, t), base.hemi[1], base.hemi[2] * w.hemi * (late ? 1.35 : 1)],
      fog: Object.freeze({ color: dullHex(base.fog.color, g, d, t), near: Math.min(base.fog.near * w.fogK, far * 0.3), far }),
      haze: Object.freeze({ glow: dull(base.haze.glow, g * 0.5, w.glow), mist: base.haze.mist * 0.5 + w.mist, height: base.haze.height + 2 }), air: base.air + w.air,
      env: base.env * (0.5 + 0.5 * d),
      skyLight: dull(base.skyLight, g * 0.5, (0.5 + 0.5 * d) * (late ? 1.35 : 1)), skyRadiance: dull(base.skyRadiance, g * 0.6, d, t),
      tone: { sun: base.tone.sun.clone().multiplyScalar(w.sun), sky: dull(base.tone.sky, g, d) },
      sky: Object.freeze({
        ...k,
        horizon: dull(k.horizon, g, d, t), away: dull(k.away, g, d, t), zenith: dull(k.zenith, g, d, t), glow: k.glow.clone().multiplyScalar(w.glow),
        cloudDark: dull(k.cloudDark, g, w.belly, t), cloudLit: dull(k.cloudLit, g, d, t), cloudSun: k.cloudSun.clone().multiplyScalar(w.glow),
        cover: w.cover, disc: k.disc.clone().multiplyScalar(w.disc), envSun: k.envSun.clone().multiplyScalar(Math.max(w.disc, 0.02)),
        stars: (k.stars ?? 0) * w.stars, moon: (k.moon ?? 0) * w.stars, cirrus: 0,
        gap: dull(k.horizon, g * 0.5, w.gap), veil: w.veil, bow: late ? 0 : w.bow, meet: 0.1 + 0.1 * w.wet,
      }),
      grade: Object.freeze({ ...base.grade, saturation: base.grade.saturation * w.sat, contrast: base.grade.contrast * w.con }),
      headlights: base.headlights || w.wet === 1,
      wet: w.wet, rain: w.rain, wind: w.wind, lightning: !!w.lightning,
    };
  }
  return m;
}

/** @param {string} name @returns {Mood} */
export const moodOf = (name) => MOODS[name] ?? MOODS.day;
