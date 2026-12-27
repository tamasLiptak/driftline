// Haze: three.js fog with depth in it. The fog of every material in the game glows around the sun (light
// scattered in the air), and mist lies near the ground. Both are extra terms in the shared fog shader chunks,
// so nothing has to be patched per material. Values are plain objects that three.js passes on by reference;
// a scene without haze (the showroom) draws with zeros, which is exactly the plain fog.
// Import this module before any material is compiled (sky.js does).
import * as THREE from 'three';

/** Live values, read by every fogged material. uHazeMist: density (1/m), ground height (m), 1 / layer height. uBank: a bank of fog that lies at one place (density in its middle, top, x, z), uBankWide: 1 / its half widths, phase of its top. */
export const hazeUniforms = {
  uHazeSun: { value: { x: 0, y: 1, z: 0 } },
  uHazeGlow: { value: { r: 0, g: 0, b: 0 } },
  uHazeMist: { value: { x: 0, y: 0, z: 0.2 } },
  uBank: { value: { x: 0, y: 0, z: 0, w: 0 } }, uBankWide: { value: { x: 0.001, y: 0.001, z: 0 } },
  /** A layer of cloud without end: density (1/m), its lower and its upper side in m. */
  uDeck: { value: { x: 0, y: 0, z: 1, w: 0 } },
};

/** GLSL: colour of the haze seen in a direction. The sky dome uses it too, so sky and land meet in one colour. */
export const HAZE_GLSL = /* glsl */`
  uniform vec3 uHazeSun, uHazeGlow, uHazeMist;
  vec3 hazeColor(vec3 base, vec3 dir) {
    float s = max(dot(dir, uHazeSun), 0.0);
    return base + uHazeGlow * (0.35 * s * s + 0.65 * pow(s, 9.0));
  }
  uniform vec4 uBank; uniform vec3 uBankWide;
  // How bright its top is where the eye looks down on it: heaps and hollows (written by bankAlong).
  float bankTone = 1.0;
  // Share of light lost in the bank between two points. Its density falls off to the sides as (1 + r^2)^-1.5, which can be summed exactly;
  // two layers of different height make its top soft, slow waves run over it.
  uniform vec4 uDeck;
  // Share of light lost in the layer of cloud between two points.
  float deckAlong(vec3 from, vec3 way) {
    if (uDeck.x <= 0.0) return 0.0;
    float rise = abs(way.y) < 0.001 ? 0.001 : way.y, a = (uDeck.y - from.y) / rise, b = (uDeck.z - from.y) / rise, t0 = max(0.0, min(a, b)), t1 = min(1.0, max(a, b));
    return t1 > t0 ? 1.0 - exp(-uDeck.x * length(way) * (t1 - t0)) : 0.0;
  }
  float bankAlong(vec3 from, vec3 way) {
    float deck = deckAlong(from, way); if (uBank.x <= 0.0) return deck;
    float over = uBank.y - from.y; vec2 up = from.xz + way.xz * min(1.0, abs(over) / max(abs(way.y), 0.001));
    over += 5.0 * sin(up.x * 0.013 + uBankWide.z) * sin(up.y * 0.017 + 0.7 * uBankWide.z) + 2.5 * sin(up.x * 0.041 - up.y * 0.029 + 1.7 * uBankWide.z);
    if (over < 0.0) {
      float heap = sin(up.x * 0.031 + 1.9 * sin(up.y * 0.011 + uBankWide.z)) * sin(up.y * 0.043 + 1.3 * sin(up.x * 0.017 - uBankWide.z)) + 0.5 * sin(up.x * 0.083 + up.y * 0.061 + 2.0 * uBankWide.z);
      bankTone = 1.0 + 0.13 * heap * smoothstep(0.0, -12.0, over) * (1.0 - smoothstep(500.0, 2200.0, distance(up, from.xz))); over = min(over + 4.0 * heap, -0.01);
    }
    vec2 o = (from.xz - uBank.zw) * uBankWide.xy, d = way.xz * uBankWide.xy; float a = max(dot(d, d), 1e-7), b = dot(o, d), c = dot(o, o) + 1.0, sum = 0.0;
    for (int i = 0; i < 2; i++) {
      float room = over - 15.0 * float(i), t0 = 0.0, t1 = 1.0;
      if (room > 0.0) { if (way.y > room) t1 = room / way.y; } else if (way.y < room) t0 = room / way.y; else continue;
      sum += (a * t1 + b) / sqrt(a * t1 * t1 + 2.0 * b * t1 + c) - (a * t0 + b) / sqrt(a * t0 * t0 + 2.0 * b * t0 + c);
    }
    return 1.0 - (1.0 - deck) * exp(-0.5 * uBank.x * length(way) * sum / (a * c - b * b));
  }
  // Its density at a point.
  float bankAt(vec3 p) { if (uBank.x <= 0.0) return 0.0; vec2 q = (p.xz - uBank.zw) * uBankWide.xy; float c = 1.0 + dot(q, q); return uBank.x * smoothstep(3.0, -17.0, p.y - uBank.y) / (c * sqrt(c)); }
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
  // What mist and bank leave of a light on its way to the eye.
  float clearAlong(vec4 way) {
    float c = uHazeMist.x > 0.0 ? 1.0 - 0.8 * mistAlong(way) : 1.0;
    return uBank.x + uDeck.x > 0.0 ? c * (1.0 - bankAlong(cameraPosition, way.xyz)) : c;
  }
#endif`;
C.fog_fragment = /* glsl */`#ifdef USE_FOG
  #ifdef FOG_EXP2
    float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
  #else
    float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
  #endif
  if ( uHazeMist.x + uBank.x + uDeck.x > 0.0 ) fogFactor = 1.0 - ( 1.0 - fogFactor ) * clearAlong( vHaze );
  gl_FragColor.rgb = mix( gl_FragColor.rgb, hazeColor( fogColor, normalize( vHaze.xyz ) ) * bankTone, fogFactor );
#endif`;

for (const lib of [THREE.UniformsLib.fog, ...Object.values(THREE.ShaderLib).map((s) => s.uniforms)]) {
  if (lib.fogColor) Object.assign(lib, { uHazeSun: { ...hazeUniforms.uHazeSun }, uHazeGlow: { ...hazeUniforms.uHazeGlow }, uHazeMist: { ...hazeUniforms.uHazeMist }, uBank: { ...hazeUniforms.uBank }, uBankWide: { ...hazeUniforms.uBankWide }, uDeck: { ...hazeUniforms.uDeck } });
}

const set = (sun, glow, mist, base, height, bank, deck) => {
  const d = hazeUniforms.uDeck.value; if (deck?.density > 0) { d.x = deck.density; d.y = deck.low; d.z = deck.top; } else d.x = 0;
  Object.assign(hazeUniforms.uHazeSun.value, { x: sun.x, y: sun.y, z: sun.z });
  Object.assign(hazeUniforms.uHazeGlow.value, { r: glow.r, g: glow.g, b: glow.b });
  Object.assign(hazeUniforms.uHazeMist.value, { x: mist, y: base, z: 1 / height });
  if (bank?.density > 0) { Object.assign(hazeUniforms.uBank.value, { x: bank.density, y: bank.top, z: bank.x, w: bank.z }); Object.assign(hazeUniforms.uBankWide.value, { x: 1 / bank.rx, y: 1 / bank.rz, z: bank.phase ?? 0 }); } else hazeUniforms.uBank.value.x = 0;
};
const UP = { x: 0, y: 1, z: 0 }, NONE = { r: 0, g: 0, b: 0 };

/**
 * Give a scene haze: its values are set while this scene renders and neutral otherwise.
 * @param {THREE.Scene} scene
 * @param {{sunDir: {x,y,z}, glow: {r,g,b}, mist: number, mistHeight: number, bank?: {x, z, rx, rz, density, top, phase}|null, deck?: {density, low, top}|null}} look
 * @param {{enter(): void, leave(): void}} [live] called with it, before and after the scene renders (js/world/sunShadow.js)
 * @returns {{setBase(y: number): void, dispose(): void}} setBase: ground height the mist lies on
 */
export function attachHaze(scene, look, live) {
  let base = 0;
  const before = () => { set(look.sunDir, look.glow, look.mist, base, look.mistHeight, look.bank, look.deck); live?.enter(); };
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
