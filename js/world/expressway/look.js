// The air of the expressway. It lives from what stands far away, so in dry weather it is clearer than on the other tracks. At night
// the lamps carry the picture and the sky steps back, as in the port.
import * as THREE from 'three';

const dim = (c, k) => new THREE.Color().copy(c).multiplyScalar(k);
/** @param {object} mood of moods.js @returns {object} the mood, seen through sea air; `clear`: how much of the far country shows, 0..1 */
export function seaAir(mood) {
  const { near, far } = mood.fog, dry = Math.min(1, Math.max(0, (far - 430) / 190)), k = 1 + 1.1 * dry, bloom = mood.grade.bloom, night = (mood.sky.moon ?? 0) > 0;
  const out = { ...mood, sky: Object.freeze({ ...mood.sky, roundStars: true }), fog: Object.freeze({ ...mood.fog, near: near * (1 + dry), far: far * k }), clear: dry, grade: { ...mood.grade, bloom: { ...bloom, strength: bloom.strength * (mood.lamps ? 0.72 : 1), round: true } } };
  if (!night) return out;
  const sky = { ...out.sky };
  for (const key of ['horizon', 'away', 'zenith', 'cloudDark', 'cloudLit', 'cloudSun', 'gap']) if (sky[key]?.isColor) sky[key] = dim(sky[key], 0.62);
  return { ...out, sky: Object.freeze(sky), sunIntensity: mood.sunIntensity * 0.6, skyLight: dim(mood.skyLight, 0.62), skyRadiance: dim(mood.skyRadiance, 0.62), env: mood.env * 0.8, fog: Object.freeze({ ...out.fog, color: '#' + dim(new THREE.Color(mood.fog.color), 0.6).getHexString() }) };
}
