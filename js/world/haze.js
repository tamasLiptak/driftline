// Haze: three.js fog with depth in it. The fog of every material in the game glows around the sun (light
// scattered in the air), and mist lies near the ground. Both are extra terms in the shared fog shader chunks,
// so nothing has to be patched per material. Values are plain objects that three.js passes on by reference;
// a scene without haze (the showroom) draws with zeros, which is exactly the plain fog.
// Import this module before any material is compiled (sky.js does).
import * as THREE from 'three';

/** Live values, read by every fogged material. uHazeMist: density (1/m), ground height (m), 1 / layer height. */
export const hazeUniforms = {
  uHazeSun: { value: { x: 0, y: 1, z: 0 } },
  uHazeGlow: { value: { r: 0, g: 0, b: 0 } },
  uHazeMist: { value: { x: 0, y: 0, z: 0.2 } },
};

/** GLSL: colour of the haze seen in a direction. The sky dome uses it too, so sky and land meet in one colour. */
export const HAZE_GLSL = /* glsl */`
  uniform vec3 uHazeSun, uHazeGlow, uHazeMist;
  vec3 hazeColor(vec3 base, vec3 dir) {
    float s = max(dot(dir, uHazeSun), 0.0);
    return base + uHazeGlow * (0.35 * s * s + 0.65 * pow(s, 9.0));
  }
`;

const C = THREE.ShaderChunk;
C.fog_pars_vertex = '#ifdef USE_FOG\n\tvarying float vFogDepth;\n\tvarying vec4 vHaze;\n#endif';
// vHaze: world vector from the camera to the point, and the height of the camera.
C.fog_vertex = /* glsl */`#ifdef USE_FOG
  vFogDepth = - mvPosition.z;
  vHaze = vec4( mvPosition.xyz * mat3( viewMatrix ), - ( viewMatrix[ 3 ].xyz * mat3( viewMatrix ) ).y );
#endif`;
C.fog_pars_fragment = `${C.fog_pars_fragment}\n#ifdef USE_FOG\n  varying vec4 vHaze;\n${HAZE_GLSL}
  // Share of light lost in a layer that thins out with height, along the whole way to the point.
  float mistAlong(vec4 way) {
    float k = uHazeMist.z, rise = clamp(k * way.y, -12.0, 12.0);
    float mean = abs(rise) < 0.001 ? 1.0 : (1.0 - exp(-rise)) / rise;
    return 1.0 - exp(-uHazeMist.x * length(way.xyz) * mean * exp(-max(k * (way.w - uHazeMist.y), -1.0)));
  }
#endif`;
C.fog_fragment = /* glsl */`#ifdef USE_FOG
  #ifdef FOG_EXP2
    float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
  #else
    float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
  #endif
  if ( uHazeMist.x > 0.0 ) fogFactor = 1.0 - ( 1.0 - fogFactor ) * ( 1.0 - 0.8 * mistAlong( vHaze ) );
  gl_FragColor.rgb = mix( gl_FragColor.rgb, hazeColor( fogColor, normalize( vHaze.xyz ) ), fogFactor );
#endif`;

for (const lib of [THREE.UniformsLib.fog, ...Object.values(THREE.ShaderLib).map((s) => s.uniforms)]) {
  if (lib.fogColor) Object.assign(lib, { uHazeSun: { ...hazeUniforms.uHazeSun }, uHazeGlow: { ...hazeUniforms.uHazeGlow }, uHazeMist: { ...hazeUniforms.uHazeMist } });
}

const set = (sun, glow, mist, base, height) => {
  Object.assign(hazeUniforms.uHazeSun.value, { x: sun.x, y: sun.y, z: sun.z });
  Object.assign(hazeUniforms.uHazeGlow.value, { r: glow.r, g: glow.g, b: glow.b });
  Object.assign(hazeUniforms.uHazeMist.value, { x: mist, y: base, z: 1 / height });
};
const UP = { x: 0, y: 1, z: 0 }, NONE = { r: 0, g: 0, b: 0 };

/**
 * Give a scene haze: its values are set while this scene renders and neutral otherwise.
 * @param {THREE.Scene} scene
 * @param {{sunDir: {x,y,z}, glow: {r,g,b}, mist: number, mistHeight: number}} look
 * @param {{enter(): void, leave(): void}} [live] called with it, before and after the scene renders (js/world/sunShadow.js)
 * @returns {{setBase(y: number): void, dispose(): void}} setBase: ground height the mist lies on
 */
export function attachHaze(scene, look, live) {
  let base = 0;
  const before = () => { set(look.sunDir, look.glow, look.mist, base, look.mistHeight); live?.enter(); };
  const after = () => { set(UP, NONE, 0, 0, 5); live?.leave(); };
  scene.onBeforeRender = before;
  scene.onAfterRender = after;
  return {
    setBase(y) { base = y; },
    dispose() {
      if (scene.onBeforeRender === before) { scene.onBeforeRender = () => {}; scene.onAfterRender = () => {}; }
      after();
    },
  };
}
