// GLSL: colour of the sky in a direction, as the dome shows it without its clouds (js/world/sky.js). Whatever lies far away
// fades into exactly this colour, and the sea mirrors it.
import * as THREE from 'three';
import { HAZE_GLSL, hazeUniforms } from '../haze.js';
import { skyLight } from '../matte.js';

export const SKY_AT = /* glsl */`
  ${HAZE_GLSL}
  uniform vec3 uFog, uHorizon, uAway, uZenith, uGlow, uSunDir, uSunLight, uSkyLight, uGap;
  uniform vec2 uGlowAmount;
  uniform float uMeet, uCloudy;
  uniform vec3 uCloud;
  vec3 skyAt(vec3 d) {
    float up = max(d.y, 0.0), sd = max(dot(d, uSunDir), 0.0), toward = dot(normalize(d.xz + 1e-5), normalize(uSunDir.xz + 1e-5)) * 0.5 + 0.5;
    vec3 c = mix(mix(uAway, uHorizon, smoothstep(0.1, 0.95, toward)), uZenith, 1.0 - exp(-up * 3.4));
    c += uGlow * (uGlowAmount.x * pow(sd, 6.0) + uGlowAmount.y * pow(sd, 60.0));
    // Clouds in the mean.
    c = mix(c, uCloud, uCloudy * smoothstep(0.03, 0.3, d.y));
    c += uGap * exp(-up * 9.0) * (0.45 + 0.55 * toward);
    return mix(hazeColor(uFog, d), c, smoothstep(0.0, uMeet, d.y));
  }
`;

const shared = new WeakMap();
/** Uniforms of SKY_AT for a mood; always the same ones for the same mood, so followSkyAt() reaches every material that has them. */
export function skyAtUniforms(mood) {
  if (!shared.has(mood)) shared.set(mood, uniformsOf(mood));
  return { ...shared.get(mood) };
}
/** The mood has changed in place (day.js). */
export function followSkyAt(mood) {
  const u = shared.get(mood), next = u && uniformsOf(mood);
  if (u) for (const key of Object.keys(next)) if (!(key in hazeUniforms) && next[key] !== skyLight) { const v = next[key].value; if (typeof v === 'number') u[key].value = v; else u[key].value.copy(v); }
}
function uniformsOf(mood) {
  const k = mood.sky, v = (c, s = 1) => ({ value: new THREE.Color().copy(c).multiplyScalar(s) });
  const cover = 1 - Math.min(1, Math.max(0, (k.cover[0] - 0.12) / 0.42));
  return {
    ...hazeUniforms, uFog: { value: new THREE.Color(mood.fog.color) }, uHorizon: v(k.horizon), uAway: v(k.away), uZenith: v(k.zenith), uGlow: v(k.glow), uGap: v(k.gap ?? new THREE.Color(0, 0, 0)),
    uGlowAmount: { value: new THREE.Vector2(...k.glowAmount) }, uSunDir: { value: mood.sunDir.clone() }, uMeet: { value: k.meet ?? 0.1 },
    uSunLight: { value: new THREE.Color(mood.sunColor).multiplyScalar(mood.sunIntensity / Math.PI) }, uSkyLight: skyLight,
    uCloud: { value: new THREE.Color().copy(k.cloudDark).lerp(k.cloudLit, 0.45) }, uCloudy: { value: 0.25 + 0.6 * cover },
  };
}
