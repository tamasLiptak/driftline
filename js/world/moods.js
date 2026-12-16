// Light, sky, fog and colour grade per track mood. The post effects (js/fx/post.js) change the look
// of every mood on purpose; the light values below are still the phase-1 ones.
import * as THREE from 'three';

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
};

/** @param {string} name @returns {Mood} */
export const moodOf = (name) => MOODS[name] ?? MOODS.day;
