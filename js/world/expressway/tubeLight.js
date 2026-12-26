// Light inside the tunnels of the expressway. Two rows of lamps hang under the ceiling at even distances, so what they give to any
// point follows from its place in the tube: metres to the left of the centre line, above the road and along the road. The road, the
// walls and the traffic work it out in their shaders (inTubes); only the player's own car gets real lights (createTubeLights).
import { power, powerAt, POWER_GLSL } from './power.js';
import * as THREE from 'three';
import { lightsWithoutLamps } from '../port/light.js';

/** m between two lamps of a row, from the centre line to a row, above the road, half a lamp's length. */
export const LAMP = { every: 12, side: 4.6, high: 6.05, half: 0.75 };
/** Colour of the lamps: old sodium light, or white. */
const COLORS = { sodium: [1, 0.54, 0.21], white: [0.86, 0.95, 1] };
const POWER = { sodium: 74, white: 62 };
const SOFT = 9;                  // m over which daylight fades behind a mouth
const NONE = -1e5;
const f = (v) => v.toFixed(4);

/** m from the nearest mouth of a tunnel: more than 0 inside, less outside. @param {object[]} tunnels TrackDef.tunnels */
export function depthIn(tunnels, dist) {
  let most = -Infinity;
  for (const t of tunnels) most = Math.max(most, Math.min(dist - t.from, t.to - dist));
  return most;
}

/** What every material of the tunnels reads; the owner frees uTubeWay.value. uTubeEye: how deep the camera is inside, 0..1. */
export function tubeUniforms(tunnels, track) {
  // Way ahead of the road and its place by its length. Taken from the pixels beside, as shaders usually do, it would shiver this far from the origin.
  const N = 2048, way = new Uint16Array(N * 4), at = {};
  for (let i = 0; i < N; i++) { const p = track.pointAt((i + 0.5) / N * track.length, at); way[i * 4] = THREE.DataUtils.toHalfFloat(p.tx); way[i * 4 + 1] = THREE.DataUtils.toHalfFloat(p.tz); way[i * 4 + 2] = THREE.DataUtils.toHalfFloat(p.x); way[i * 4 + 3] = THREE.DataUtils.toHalfFloat(p.z); }
  const ways = new THREE.DataTexture(way, N, 1, THREE.RGBAFormat, THREE.HalfFloatType);
  ways.wrapS = THREE.RepeatWrapping; ways.minFilter = ways.magFilter = THREE.LinearFilter; ways.needsUpdate = true;
  const [a, b] = [tunnels[0], tunnels[1] ?? { from: NONE, to: NONE, light: 'white' }];
  const color = (t) => new THREE.Vector3(...COLORS[t.light]).multiplyScalar(POWER[t.light]);
  return { uOut: power, uTubeWay: { value: ways }, uTubeLong: { value: track.length }, uTubes: { value: new THREE.Vector4(a.from, a.to, b.from, b.to) }, uTubeA: { value: color(a) }, uTubeB: { value: color(b) }, uTubeEye: { value: 0 }, uStreet: { value: new THREE.Vector4(40, 0, 2, 10) }, uStreetLight: { value: new THREE.Vector3() }, uFlash: { value: new THREE.Vector3() }, uFlashColor: { value: new THREE.Vector3() } };
}

const GLSL = /* glsl */`
  ${POWER_GLSL}
  uniform vec4 uTubes;
  uniform sampler2D uTubeWay;
  uniform float uTubeLong;
  uniform vec3 uTubeA, uTubeB;
  uniform float uTubeEye;
  uniform vec3 uFlash, uFlashColor;  // the flames of the car: place (left, up, along) and light
  // Metres behind the nearest mouth (negative outside), and the lamps of that tube.
  float tubeDepth(float d, out vec3 lamp) {
    float a = min(d - uTubes.x, uTubes.y - d), b = min(d - uTubes.z, uTubes.w - d);
    lamp = a > b ? uTubeA : uTubeB;
    return max(a, b);
  }
  // Light of the lamps on a surface. p, n: left, up, along the road.
  uniform vec4 uStreet;       // lamps of the open road: m between two, middle and half width of their two rows, height
  uniform vec3 uStreetLight;  // black while they are out
  float streetLamps(vec3 p, vec3 n) {
    float e = 0.0, k = floor(p.z / uStreet.x) * uStreet.x - p.z;
    for (int i = 0; i < 4; i++) {
      vec3 l = vec3(uStreet.y + (i < 2 ? uStreet.z : -uStreet.z) - p.x, uStreet.w - p.y, k + ((i & 1) == 1 ? uStreet.x : 0.0));
      float w = 1.0 - abs(l.z) / uStreet.x, q = dot(l, l), r = sqrt(q);
      w = min(1.0, 1.6 * w * w * (3.0 - 2.0 * w));
      e += w * max(dot(n, l) / r, 0.0) * max(l.y / r - 0.1, 0.0) / (q + 2.0);
    }
    return e + 0.00045;
  }
  float streetShine(vec3 p, vec3 n, vec3 v, float rough) {
    vec3 r = reflect(-v, n);
    if (r.y < 0.02) return 0.0;
    float t = (uStreet.w - p.y) / r.y; if (t > 260.0) return 0.0;
    vec3 h = p + r * t;
    float s = 0.2 + t * rough * 0.3, x = (abs(h.x - uStreet.y) - uStreet.z) / s;
    float z = abs(fract(h.z / uStreet.x + 0.5) - 0.5) * uStreet.x, sz = 0.4 + t * rough * 1.1;
    return exp(-x * x - z * z / (sz * sz)) * 0.5 / (0.5 + s) * (1.0 - t / 260.0);
  }
  float tubeLamps(vec3 p, vec3 n) {
    float e = 0.0, k = floor(p.z / ${f(LAMP.every)}) * ${f(LAMP.every)} - p.z;
    for (int i = 0; i < 4; i++) {
      vec3 l = vec3((i < 2 ? ${f(LAMP.side)} : ${f(-LAMP.side)}) - p.x, ${f(LAMP.high)} - p.y, k + ((i & 1) == 1 ? ${f(LAMP.every)} : 0.0));
      float w = 1.0 - abs(l.z) / ${f(LAMP.every)}, q = dot(l, l), r = sqrt(q);
      w = w * w * (3.0 - 2.0 * w);
      e += w * max(dot(n, l) / r, 0.0) * max(l.y / r + 0.12, 0.0) / (q + 1.5);
    }
    // What the road and the walls throw back.
    return e + 0.0042 - 0.0016 * n.y;
  }
  // Mirror picture of the lamps: where the ray from the eye meets the height of the lamps, and how wide a rough surface smears it.
  float tubeShine(vec3 p, vec3 n, vec3 v, float rough) {
    vec3 r = reflect(-v, n);
    if (r.y < 0.02) return 0.0;
    float t = min((${f(LAMP.high)} - p.y) / r.y, 160.0);
    vec3 h = p + r * t;
    float s = 0.16 + t * rough * 0.32, x = (abs(h.x) - ${f(LAMP.side)}) / s;
    float z = abs(fract(h.z / ${f(LAMP.every)} + 0.5) - 0.5) * ${f(LAMP.every)}, sz = ${f(LAMP.half)} + t * rough * 0.9;
    float dots = exp(-z * z / (sz * sz)), mean = min(1.0, sz * 1.772 / ${f(LAMP.every)});
    return exp(-x * x) * mix(dots, mean, smoothstep(0.22, 0.45, sz / ${f(LAMP.every)})) * 0.5 / (0.5 + s) * step(0.0, ${f(LAMP.high)} - p.y);
  }
`;

const PRELUDE = /* glsl */`
  vec3 tLamp, tLit = vec3(0.0), tShine = vec3(0.0);
  float tIn = tubeDepth(tAt.z, tLamp), tDay = exp(-max(tIn, 0.0) / ${f(SOFT)});
  bool tFlash = uFlashColor.x + uFlashColor.z > 0.0;
  float tOpen = uStreetLight.x > 0.0 ? 1.0 - smoothstep(-14.0, -1.0, tIn) : 0.0;
  if (tOpen > 0.0 && uOut.z != 0.0) tOpen *= powerAt(texture2D(uTubeWay, vec2(tAt.z / uTubeLong, 0.5)).zw);
  if (tIn > -8.0 || tFlash || tOpen > 0.0) {
    vec3 tAlong = normalize(vec3(tWay.x, 0.0, tWay.y)), tLeft = vec3(tAlong.z, 0.0, -tAlong.x);
    vec3 tN = inverseTransformDirection(normal, viewMatrix), tV = inverseTransformDirection(normalize(vViewPosition), viewMatrix);
    tN = vec3(dot(tN, tLeft), tN.y, dot(tN, tAlong)); tV = vec3(dot(tV, tLeft), tV.y, dot(tV, tAlong));
    tLamp *= smoothstep(-8.0, 5.0, tIn);
    if (tIn > -8.0) { tLit = tLamp * tubeLamps(tAt, tN); tShine = tLamp * 0.022 * tubeShine(tAt, TUBE_FACE, tV, TUBE_ROUGH); }
    if (tOpen > 0.0) { tLit += uStreetLight * tOpen * streetLamps(tAt, tN); tShine += uStreetLight * tOpen * 0.006 * streetShine(tAt, TUBE_FACE, tV, TUBE_ROUGH); }
    if (tFlash) {
      vec3 l = uFlash - tAt;
      l.z -= uTubeLong * floor(l.z / uTubeLong + 0.5);
      float q = dot(l, l), fade = max(0.0, 1.0 - q / 400.0);
      tLit += uFlashColor * fade * fade * (0.15 + 0.85 * max(dot(tN, l) / sqrt(q + 1e-4), 0.0)) / (q + 2.5);
    }
  }
`;

/**
 * Let a material live in the tunnels: the sky fades behind the mouth, the lamps light it, no haze from outside lies over it.
 * @param {THREE.Material} m Lambert (matte.js), or Standard (road.js, the traffic)
 * @param {object} uniforms tubeUniforms()
 * @param {object} o
 * @param {string} o.key
 * @param {string} o.at GLSL in the fragment shader: vec3 tAt (left, up, along) and vec2 tWay (world x, z of the way ahead)
 * @param {string} o.rough GLSL: how rough its shine is, 0..1
 * @param {string} [o.face] GLSL: normal (left, up, along) its shine is seen on
 * @param {string} [o.vertexHead] @param {string} [o.vertex] GLSL that writes the varyings `at` reads, after the position is known
 * @param {string} [o.head] GLSL declarations of the fragment shader
 * @param {(shader: object) => void} [o.more]
 */
export function inTubes(m, uniforms, { key, at, rough, face = 'tN', vertexHead = '', vertex = '', head = '', more }) {
  const before = m.onBeforeCompile, name = m.customProgramCacheKey;
  m.onBeforeCompile = function (s, renderer) {
    before.call(this, s, renderer);
    Object.assign(s.uniforms, uniforms);
    const swap = (from, to, must = true) => {
      if (must && !s.fragmentShader.includes(from)) throw new Error(`tubeLight.js: "${from}" is gone from the shader`);
      s.fragmentShader = s.fragmentShader.replace(from, () => to);
    };
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${vertexHead}`).replace('#include <project_vertex>', `#include <project_vertex>\n${vertex}`);
    swap('#include <common>', `#include <common>\n#define TUBE_ROUGH ${rough}\n#define TUBE_FACE ${face}\n${GLSL}\n${head}`);
    swap('#include <lights_fragment_begin>', `${at}\n${PRELUDE}\n${lightsWithoutLamps()}`);
    if (m.isMeshStandardMaterial) {
      swap('iblIrradiance += uSkyLight;', 'iblIrradiance += uSkyLight * tDay;', false);
      swap('#include <lights_fragment_end>', 'iblIrradiance = iblIrradiance * tDay + tLit; radiance = radiance * tDay + tShine * 26.0;\n#include <lights_fragment_end>');
    } else {
      swap('irradiance += uSkyLight;', 'irradiance += uSkyLight * tDay + tLit;');
      swap('#include <opaque_fragment>', 'outgoingLight += tShine * tGloss;\n#include <opaque_fragment>');
    }
    swap('#include <fog_fragment>', 'vec3 tClear = gl_FragColor.rgb;\n#include <fog_fragment>\ngl_FragColor.rgb = mix(gl_FragColor.rgb, tClear, uTubeEye * smoothstep(0.0, 12.0, tIn));');
    more?.(s);
  };
  m.customProgramCacheKey = function () { return `${name.call(this)}|tube-${key}`; };
  return m;
}

const ROAD_AT = /* glsl */`
  vec3 tAt = vec3(vRoad.x, 0.0, vRoad.y);
  vec2 tWay = texture2D(uTubeWay, vec2(vRoad.y / uTubeLong, 0.5)).xy;
`;
/** The road (road.js): lamps on it, streaks of their shine, and dry in any weather. */
export const roadInTubes = (m, uniforms) => inTubes(m, uniforms, {
  key: 'road', at: ROAD_AT, rough: '(0.05 + 0.2 * roughnessFactor)',
  face: 'normalize(vec3(tN.x * 0.06, 1.0, tN.z * 0.06))', // single grains would only glitter
  more(s) {
    const film = 'film = clamp(uWet *', patch = 'float wetHere = ', dry = '(1.0 - smoothstep(2.0, 26.0, tubeDepth(vRoad.y, tL))) *';
    if (s.fragmentShader.includes(patch)) { s.fragmentShader = s.fragmentShader.replace(patch, `vec3 tL; ${patch}${dry} `); return; } // dryingRoad() (road.js): film and dark patches together
    if (!s.fragmentShader.includes(film)) throw new Error('tubeLight.js: the wet film of the road is gone');
    s.fragmentShader = s.fragmentShader.replace(film, 'vec3 tL; film = clamp((1.0 - smoothstep(2.0, 26.0, tubeDepth(vRoad.y, tL))) * uWet *');
  },
});

/**
 * Real lights for the player's car: the lamps before and behind it, fading so that none ever jumps. Always four, so no shader is
 * compiled twice. All that inTubes() lights leaves them out.
 */
export function createTubeLights(group, track, tunnels, street = null) {
  const list = Array.from({ length: 4 }, () => { const l = new THREE.PointLight('#ffffff', 0, 26, 2); l.userData.streak = [1, 1, 1, 0]; group.add(l); return l; }), at = {};
  // The streak of a lamp on the wet road (js/main.js wetSpots) goes by its power; these are far stronger than those of the other tracks.
  const streak = (l, color, k) => { const s = l.userData.streak; s[0] = color[0]; s[1] = color[1]; s[2] = color[2]; s[3] = k; };
  return {
    list,
    update(dist) {
      const t = tunnels.find((o) => dist > o.from - 6 && dist < o.to + 6);
      if (!t && street) {
        const { every, mid, arm, high, color } = street, strength = street.power * (street.level?.value ?? 1), k = Math.floor(dist / every) * every;
        for (let i = 0; i < 4; i++) {
          const l = list[i], d = k + (i & 1 ? every : 0), p = track.pointAt(d % track.length, at), side = mid + (i < 2 ? arm : -arm);
          let w = 1 - Math.abs(d - dist) / every;
          w = w * w * (3 - 2 * w);
          l.position.set(p.x + p.nx * side, p.y + high, p.z + p.nz * side); l.color.setRGB(...color); l.distance = 60; streak(l, color, 0.7 / (street.power * 1.2));
          l.intensity = depthIn(tunnels, d) < -9 ? w * strength * 1.2 * powerAt(l.position.x, l.position.z) : 0;
        }
        return;
      }
      if (!t) { for (const l of list) l.intensity = 0; return; }
      const k = Math.floor(dist / LAMP.every) * LAMP.every, [r, g, b] = COLORS[t.light];
      for (let i = 0; i < 4; i++) {
        const l = list[i], d = k + (i & 1 ? LAMP.every : 0), p = track.pointAt(d, at), side = i < 2 ? LAMP.side : -LAMP.side;
        let w = 1 - Math.abs(d - dist) / LAMP.every;
        w = w * w * (3 - 2 * w);
        l.position.set(p.x + p.nx * side, p.y + LAMP.high, p.z + p.nz * side);
        l.color.setRGB(r, g, b); l.distance = 26; streak(l, COLORS[t.light], 0); // dry in there
        l.intensity = d > t.from + 3 && d < t.to - 3 ? w * POWER[t.light] * 1.6 : 0; // a little more than the walls get, or a dark paint drowns
      }
    },
  };
}
export const lampColor = (t) => COLORS[t.light];
