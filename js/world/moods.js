// Light, sky, fog and colour grade per time of day (js/world/conditions.js), with a weather layer on top
// (conditionsMood). The post effects (js/fx/post.js) change the look
// of every mood on purpose; the light values below are still the phase-1 ones.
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
 * @property {number} env environment map intensity
 * @property {THREE.Color} skyLight constant sky light of matte materials and dry asphalt
 * @property {THREE.Color} skyRadiance constant reflected sky of dry asphalt
 * @property {{ sun: THREE.Color, sky: THREE.Color }} tone hand-lit effects (smoke)
 * @property {object} sky colours of the sky shader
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
 * @property {{ strength: number, radius: number, threshold: number }} bloom UnrealBloomPass values; threshold in linear luminance
 */

/** @type {Record<string, Mood>} */
export const MOODS = {
  morning: {
    sunDir: v3(0.75, 0.22, -0.45).normalize(),
    sunColor: '#ffcf9e', sunIntensity: 2.6,
    hemi: ['#9fb4d8', '#5d5a52', 0.6],
    fog: { color: '#c4c6cc', near: 70, far: 900 },
    env: 0.75,
    skyLight: c3(0.8, 0.9, 1.1), skyRadiance: c3(0.25, 0.28, 0.34),
    tone: { sun: new THREE.Color('#ffd6b0').multiplyScalar(0.7), sky: c3(0.26, 0.29, 0.35) },
    sky: {
      horizon: c3(0.85, 0.72, 0.62), zenith: c3(0.16, 0.30, 0.6), glow: c3(1.0, 0.66, 0.42), glowAmount: [0.5, 0.7],
      cloudDark: c3(0.5, 0.5, 0.56), cloudLit: c3(1.25, 1.05, 0.95), cloudSun: c3(1.0, 0.6, 0.4), cover: [0.58, 0.86],
      disc: c3(13, 10.5, 8), envSun: c3(22, 17, 12), envLine: c3(0.05, 0.06, 0.04),
      envGround: [c3(0.10, 0.10, 0.10), c3(0.15, 0.145, 0.135)],
    },
    grade: {
      exposure: 1.0, contrast: 1.04, saturation: 1.04,
      lift: [0.003, 0.003, 0.006], gain: [1.03, 1.0, 0.97], vignette: 0.22,
      bloom: { strength: 0.24, radius: 0.55, threshold: 1.4 },
    },
    headlights: false, lamps: 0,
  },
  day: {
    sunDir: v3(-0.62, 0.5, 0.48).normalize(),
    sunColor: '#ffe2bd', sunIntensity: 3.6,
    hemi: ['#a9c4e6', '#6b6455', 0.55],
    fog: { color: '#b9c3c9', near: 90, far: 1050 },
    env: 0.85,
    skyLight: c3(0.95, 1.1, 1.3), skyRadiance: c3(0.30, 0.35, 0.41),
    tone: { sun: new THREE.Color('#ffe6c8').multiplyScalar(0.8), sky: c3(0.30, 0.34, 0.40) },
    sky: {
      horizon: c3(0.62, 0.70, 0.76), zenith: c3(0.11, 0.25, 0.56), glow: c3(1.0, 0.72, 0.42), glowAmount: [0.30, 0.45],
      cloudDark: c3(0.46, 0.50, 0.57), cloudLit: c3(1.25, 1.14, 1.0), cloudSun: c3(0.9, 0.6, 0.3), cover: [0.50, 0.80],
      disc: c3(14, 12.32, 9.24), envSun: c3(26, 21.32, 15.08), envLine: c3(0.055, 0.07, 0.04),
      envGround: [c3(0.11, 0.11, 0.105), c3(0.16, 0.155, 0.14)],
    },
    grade: {
      exposure: 1.0, contrast: 1.05, saturation: 1.06,
      lift: [0.002, 0.003, 0.006], gain: [1.02, 1.0, 0.97], vignette: 0.2,
      bloom: { strength: 0.2, radius: 0.5, threshold: 1.5 },
    },
    headlights: false, lamps: 0,
  },
  afternoon: {
    sunDir: v3(-0.52, 0.36, 0.78).normalize(),
    sunColor: '#ffd2a0', sunIntensity: 3.4,
    hemi: ['#b3c3dc', '#7a6a50', 0.6],
    fog: { color: '#c8c2b4', near: 100, far: 1100 },
    env: 0.85,
    skyLight: c3(1.0, 1.04, 1.12), skyRadiance: c3(0.33, 0.33, 0.35),
    tone: { sun: new THREE.Color('#ffd7ad').multiplyScalar(0.8), sky: c3(0.32, 0.33, 0.36) },
    sky: {
      horizon: c3(0.78, 0.74, 0.66), zenith: c3(0.14, 0.28, 0.56), glow: c3(1.0, 0.64, 0.34), glowAmount: [0.45, 0.6],
      cloudDark: c3(0.52, 0.50, 0.52), cloudLit: c3(1.3, 1.1, 0.88), cloudSun: c3(1.0, 0.55, 0.25), cover: [0.56, 0.84],
      disc: c3(14, 11.2, 7.6), envSun: c3(26, 19, 11), envLine: c3(0.06, 0.07, 0.04),
      envGround: [c3(0.12, 0.11, 0.10), c3(0.18, 0.16, 0.13)],
    },
    grade: {
      exposure: 1.0, contrast: 1.07, saturation: 1.08,
      lift: [0.004, 0.003, 0.002], gain: [1.05, 1.0, 0.92], vignette: 0.24,
      bloom: { strength: 0.24, radius: 0.55, threshold: 1.4 },
    },
    headlights: false, lamps: 0,
  },
  dusk: {
    sunDir: v3(0.35, 0.075, -0.93).normalize(),
    sunColor: '#ff9450', sunIntensity: 0.6,
    hemi: ['#6a77a8', '#40342e', 0.95],
    fog: { color: '#4d4c66', near: 45, far: 700 },
    env: 0.5,
    skyLight: c3(0.20, 0.22, 0.34), skyRadiance: c3(0.05, 0.055, 0.08),
    tone: { sun: new THREE.Color('#ff9a60').multiplyScalar(0.35), sky: c3(0.11, 0.12, 0.19) },
    sky: {
      horizon: c3(0.92, 0.50, 0.30), zenith: c3(0.05, 0.07, 0.19), glow: c3(1.0, 0.45, 0.16), glowAmount: [0.9, 1.1],
      cloudDark: c3(0.16, 0.13, 0.20), cloudLit: c3(1.15, 0.58, 0.36), cloudSun: c3(1.0, 0.4, 0.15), cover: [0.52, 0.80],
      disc: c3(9, 5, 2.2), envSun: c3(10, 5, 2), envLine: c3(0.02, 0.025, 0.02),
      envGround: [c3(0.03, 0.03, 0.035), c3(0.05, 0.045, 0.05)],
    },
    grade: {
      exposure: 1.04, contrast: 1.1, saturation: 1.08,
      lift: [0.002, 0.003, 0.009], gain: [1.05, 0.99, 0.93], vignette: 0.3,
      bloom: { strength: 0.55, radius: 0.62, threshold: 0.9 },
    },
    headlights: true, lamps: 8,
  },
  night: {
    // The "sun" is the moon: weak, cool, high. Headlights and lamps do the work.
    sunDir: v3(-0.3, 0.62, -0.4).normalize(),
    sunColor: '#a8bcff', sunIntensity: 0.5,
    hemi: ['#5a6ca6', '#22201c', 0.95],
    fog: { color: '#121a2b', near: 35, far: 560 },
    env: 0.38,
    skyLight: c3(0.15, 0.17, 0.26), skyRadiance: c3(0.03, 0.034, 0.05),
    tone: { sun: new THREE.Color('#9fb4ff').multiplyScalar(0.08), sky: c3(0.03, 0.035, 0.055) },
    sky: {
      horizon: c3(0.025, 0.03, 0.055), zenith: c3(0.004, 0.006, 0.016), glow: c3(0.4, 0.45, 0.6), glowAmount: [0.05, 0.3],
      cloudDark: c3(0.012, 0.014, 0.022), cloudLit: c3(0.07, 0.08, 0.11), cloudSun: c3(0.1, 0.11, 0.15), cover: [0.6, 0.9],
      disc: c3(4, 4.3, 5), envSun: c3(1.5, 1.6, 2), envLine: c3(0.004, 0.005, 0.004),
      envGround: [c3(0.006, 0.006, 0.007), c3(0.01, 0.01, 0.012)],
      stars: 1,
    },
    edgeMarkers: true,
    grade: {
      exposure: 1.3, contrast: 1.08, saturation: 1.0,
      lift: [0.003, 0.004, 0.01], gain: [0.97, 1.0, 1.06], vignette: 0.32,
      bloom: { strength: 0.6, radius: 0.62, threshold: 0.85 },
    },
    headlights: true, lamps: 8,
  },
};

/**
 * Weather layer per weather (clear has none). sun/hemi/disc/glow: factors; grey: share toward grey;
 * dark: factor on sky and fog colours; fogK: factor on the fog distances, fogCap: largest fog far (m);
 * cover: cloud cover thresholds (lower = more sky covered); stars: share of the stars left.
 */
const WEATHER = {
  cloudy: { sun: 0.45, hemi: 1.1, grey: 0.35, dark: 0.9, fogK: 0.85, fogCap: Infinity, sat: 0.93, cover: [0.28, 0.62], glow: 0.5, disc: 0.25, stars: 0.3, wet: 0, rain: 0, wind: 0.2 },
  drizzle: { sun: 0.22, hemi: 1.15, grey: 0.6, dark: 0.82, fogK: 0.6, fogCap: Infinity, sat: 0.85, cover: [0.08, 0.42], glow: 0.25, disc: 0.05, stars: 0.1, wet: 0.6, rain: 0.35, wind: 0.3 },
  rain: { sun: 0.1, hemi: 1.2, grey: 0.8, dark: 0.75, fogK: 0.45, fogCap: 450, sat: 0.78, cover: [-0.1, 0.25], glow: 0.1, disc: 0, stars: 0, wet: 1, rain: 0.8, wind: 0.5 },
  storm: { sun: 0.05, hemi: 1.05, grey: 0.85, dark: 0.6, fogK: 0.35, fogCap: 320, sat: 0.72, cover: [-0.2, 0.15], glow: 0.05, disc: 0, stars: 0, wet: 1, rain: 1, wind: 1, lightning: true },
};

/** A linear colour moved toward its own grey by `grey`, then scaled by `dark`. */
function dull(c, grey, dark) {
  const l = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  return new THREE.Color(c.r + (l - c.r) * grey, c.g + (l - c.g) * grey, c.b + (l - c.b) * grey).multiplyScalar(dark);
}
/** Same for an sRGB colour string; returns '#rrggbb'. */
function dullHex(hex, grey, dark) {
  return '#' + dull(new THREE.Color(hex), grey, dark).getHexString();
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
  const base = moodOf(moodOfTime(time));
  const w = WEATHER[weather];
  let m;
  if (!w) {
    m = { ...base, wet: 0, rain: 0, wind: 0, lightning: false };
  } else {
    const k = base.sky, g = w.grey, d = w.dark;
    const far = Math.min(base.fog.far * w.fogK, w.fogCap);
    m = {
      ...base,
      sunColor: dullHex(base.sunColor, g, 1), sunIntensity: base.sunIntensity * w.sun,
      hemi: [dullHex(base.hemi[0], g, 1), base.hemi[1], base.hemi[2] * w.hemi],
      fog: Object.freeze({ color: dullHex(base.fog.color, g, d), near: Math.min(base.fog.near * w.fogK, far * 0.3), far }),
      env: base.env * (0.5 + 0.5 * d),
      skyLight: base.skyLight.clone().multiplyScalar(0.55 + 0.45 * d), skyRadiance: dull(base.skyRadiance, g, d),
      tone: { sun: base.tone.sun.clone().multiplyScalar(w.sun), sky: dull(base.tone.sky, g, d) },
      sky: Object.freeze({
        ...k,
        horizon: dull(k.horizon, g, d), zenith: dull(k.zenith, g, d), glow: k.glow.clone().multiplyScalar(w.glow),
        cloudDark: dull(k.cloudDark, g, d * 0.9), cloudLit: dull(k.cloudLit, g, d), cloudSun: k.cloudSun.clone().multiplyScalar(w.glow),
        cover: w.cover, disc: k.disc.clone().multiplyScalar(w.disc), envSun: k.envSun.clone().multiplyScalar(Math.max(w.disc, 0.02)),
        stars: (k.stars ?? 0) * w.stars,
      }),
      grade: Object.freeze({ ...base.grade, saturation: base.grade.saturation * w.sat, contrast: base.grade.contrast * 0.97 }),
      headlights: base.headlights || w.wet === 1,
      wet: w.wet, rain: w.rain, wind: w.wind, lightning: !!w.lightning,
    };
  }
  Object.freeze(m);
  conditionsCache.set(key, m);
  return m;
}

/** @param {string} name @returns {Mood} */
export const moodOf = (name) => MOODS[name] ?? MOODS.day;
