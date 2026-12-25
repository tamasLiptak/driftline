// The port at night is darker than the pass: the lamps carry it, the sky stays black. By day the moods are used as they are.
import * as THREE from 'three';

const DARK = 0.5;
const dim = (c, k) => new THREE.Color().copy(c).multiplyScalar(k);
/** @param {object} mood frozen Mood (moods.js) @returns {object} the mood for the port */
export function portLook(mood) {
  if (!mood.lamps) return mood;
  const s = mood.sky, sky = { ...s };
  for (const k of ['horizon', 'away', 'zenith', 'cloudDark', 'cloudLit', 'cloudSun', 'gap']) if (s[k]?.isColor) sky[k] = dim(s[k], DARK);
  // The city's glow under the clouds.
  sky.horizon = sky.horizon.clone().add(new THREE.Color(0.012, 0.008, 0.004));
  return Object.freeze({
    ...mood, sky: Object.freeze(sky), sunIntensity: mood.sunIntensity * 0.45, hemi: [mood.hemi[0], mood.hemi[1], mood.hemi[2] * 0.5],
    skyLight: dim(mood.skyLight, 0.5), skyRadiance: dim(mood.skyRadiance, 0.5), env: mood.env * 0.7,
    grade: { ...mood.grade, bloom: { ...mood.grade.bloom, strength: mood.grade.bloom.strength * 0.7, round: true } },
    fog: Object.freeze({ ...mood.fog, color: '#' + dim(new THREE.Color(mood.fog.color), 0.4).getHexString() }),
  });
}
