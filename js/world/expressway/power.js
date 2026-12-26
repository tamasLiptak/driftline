// Which lamps of the city have power (special.js: a strike of lightning takes it from a whole quarter). One value for every shader that
// draws a lamp there, and the same sum in JavaScript for the real lights and the light in the air.
import * as THREE from 'three';

/** x, z: middle of the dark quarter; m around it that are dark, 0: nobody is; what is left of the power there. */
export const power = { value: new THREE.Vector4(0, 0, 0, 1) };
export function setPower({ x, z, r, left }) { power.value.set(x, z, r, left); }

const EDGE = 14, LOT = 84, SPREAD = 150; // m: soft edge between street lamps; a block of houses, how unevenly the blocks come back

/** float powerAt(vec2 xz): along the road, lamp after lamp. float powerOf(vec2 xz): a whole block of houses at once. */
export const POWER_GLSL = /* glsl */`
  #ifndef POWER_AT
  #define POWER_AT
  uniform vec4 uOut;
  float powerAt(vec2 p) { return uOut.z == 0.0 ? 1.0 : mix(uOut.w, 1.0, smoothstep(uOut.z - ${EDGE.toFixed(1)}, uOut.z + ${EDGE.toFixed(1)}, distance(p, uOut.xy))); }
  float powerOf(vec2 p) {
    if (uOut.z == 0.0) return 1.0;
    vec2 b = floor(p / ${LOT.toFixed(1)}); float h = fract(sin(dot(b, vec2(12.9898, 78.233))) * 43758.5453);
    return mix(uOut.w, 1.0, step(uOut.z, distance((b + 0.5) * ${LOT.toFixed(1)}, uOut.xy) + (h - 0.5) * ${SPREAD.toFixed(1)}));
  }
  #endif
`;
/** powerAt() for lights that are no part of a shader. */
export function powerAt(x, z) {
  const u = power.value;
  if (u.z === 0) return 1;
  const k = Math.min(1, Math.max(0, (Math.hypot(x - u.x, z - u.y) - u.z + EDGE) / (2 * EDGE)));
  return u.w + (1 - u.w) * k * k * (3 - 2 * k);
}
