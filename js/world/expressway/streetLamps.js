// The lamps along the open expressway: poles between the two carriageways with an arm over each. The road and the traffic work their
// light out from their place (tubeLight.js); everything else near the road reads it from a map of the whole ring (lampMap).
import { power, POWER_GLSL } from './power.js';
import * as THREE from 'three';
import { Steel } from '../port/build.js';
import { matteMaterial } from '../matte.js';
import { scatter } from '../instances.js';
import { lightsWithoutLamps } from '../port/light.js';
import { depthIn } from './tubeLight.js';
import { OTHER_SIDE } from './oncoming.js';

/** About so many m between two poles; the lamps: m from the centre line to the poles, from the pole to a lamp, above the road. */
export const STREET = { every: 42, mid: -OTHER_SIDE / 2, arm: 2.7, high: 10.6 };
/** Light of a lamp: old sodium light with a little white. */
export const STREET_COLOR = [1, 0.67, 0.36], STREET_POWER = 420;
const CELL = 4;                  // m per texel of the map
/** m between two poles so that they fit evenly into a ring of this length. */
export const streetEvery = (length) => length / Math.round(length / STREET.every);

/** Places of the poles: { d, x, y, z, yaw }. None in a tunnel or right at its mouth. */
export function lampPosts(track) {
  const every = streetEvery(track.length), out = [];
  for (let k = 0; k * every < track.length - 1; k++) {
    const d = k * every; if (depthIn(track.def.tunnels ?? [], d) > -9) continue;
    const p = track.pointAt(d, {});
    out.push({ d, x: p.x + p.nx * STREET.mid, y: p.y, z: p.z + p.nz * STREET.mid, yaw: Math.atan2(p.tx, p.tz) });
  }
  return out;
}

function postGeometry() {
  const s = new Steel(), GREY = [0.3, 0.31, 0.32], { arm, high } = STREET;
  s.tube([[0, -0.2, 0], [0, 0.5, 0], [0, 0.52, 0], [0, high * 0.55, 0], [0, high - 0.9, 0]], [0.17, 0.17, 0.125, 0.1, 0.075], GREY, 10);
  s.box(-0.24, 0.02, -0.24, 0.24, 0.08, 0.24, GREY); s.box(-0.07, 0.7, 0.115, 0.07, 1.15, 0.135, [0.2, 0.21, 0.22]);
  for (const f of [-1, 1]) {
    const bow = Array.from({ length: 8 }, (_, i) => { const t = i / 7; return [f * (arm - 0.45) * (1 - (1 - t) ** 1.7), high - 0.95 + 1.12 * Math.sin(t * Math.PI / 2), 0]; });
    s.tube(bow, 0.05, GREY, 7);
    // The head: a flat shell, thicker at its root, with the glass below.
    const x0 = f * (arm - 0.5), x1 = f * (arm + 0.42), lo = Math.min(x0, x1), hi = Math.max(x0, x1);
    s.box(lo, high + 0.03, -0.15, hi, high + 0.13, 0.15, GREY); s.box(f > 0 ? lo : hi - 0.3, high + 0.12, -0.1, f > 0 ? lo + 0.3 : hi, high + 0.2, 0.1, GREY);
    s.quad([lo + 0.1, high + 0.022, -0.11], [hi - 0.06, high + 0.022, -0.11], [hi - 0.06, high + 0.022, 0.11], [lo + 0.1, high + 0.022, 0.11], [9, 6.4, 3.6], 2);
  }
  return s.geometry();
}

/** Paint in the colour of each corner; aSkin 2: a lamp, its colour is its light while the lamps burn. */
export function lampMaterial(on, map) {
  return lampLit(matteMaterial({ vertexColors: true }, (s) => {
    s.uniforms.uOn = on;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aSkin; varying float vSkin;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSkin = aSkin;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uOn; varying float vSkin;')
      .replace('#include <color_fragment>', '#include <color_fragment>\nvec3 shine = vec3(0.0); if (vSkin > 1.5) { shine = vColor * uOn * powerAt(vLampAt.xz); diffuseColor.rgb = vec3(0.3); }')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += shine;');
  }, 'street-post'), map);
}

/**
 * @param {object[]} lamps { x, y, z, color: [r, g, b], power, reach }
 * @param {object} track contract Track; the map covers it and what stands near it
 * @param {{ on?: boolean, level?: { value: number }, margin?: number }} [o] on: false leaves the map empty; level: how bright the lamps are, 0..1
 * @returns {{ uniforms: object, dispose() }}
 */
export function lampMap(lamps, track, { on = true, level = { value: on ? 1 : 0 }, margin = 130 } = {}) {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const p of track.points) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); }
  for (const l of lamps) { const r = l.reach - margin; x0 = Math.min(x0, l.x - r); x1 = Math.max(x1, l.x + r); z0 = Math.min(z0, l.z - r); z1 = Math.max(z1, l.z + r); }
  x0 -= margin; z0 -= margin;
  const nx = on ? Math.ceil((x1 + margin - x0) / CELL) : 1, nz = on ? Math.ceil((z1 + margin - z0) / CELL) : 1, flux = new Float32Array(nx * nz * 4), color = new Float32Array(nx * nz * 4), half = THREE.DataUtils.toHalfFloat;
  if (on) for (const l of lamps) {
    const i0 = Math.max(0, Math.floor((l.x - l.reach - x0) / CELL)), i1 = Math.min(nx - 1, Math.ceil((l.x + l.reach - x0) / CELL)), j0 = Math.max(0, Math.floor((l.z - l.reach - z0) / CELL)), j1 = Math.min(nz - 1, Math.ceil((l.z + l.reach - z0) / CELL));
    const ground = l.ground ?? l.y - 9;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const dx = l.x - (x0 + (i + 0.5) * CELL), dz = l.z - (z0 + (j + 0.5) * CELL), dy = l.y - ground - 1, q = dx * dx + dy * dy + dz * dz, d = Math.sqrt(q), fade = Math.max(0, 1 - (d / l.reach) ** 2), e = l.power * fade * fade / (q + 2);
      if (e < 1e-4) continue;
      const k = (j * nx + i) * 4;
      flux[k] += e * dx / d; flux[k + 1] += e * dy / d; flux[k + 2] += e * dz / d; flux[k + 3] += e * ground;
      for (let c = 0; c < 3; c++) color[k + c] += e * l.color[c]; color[k + 3] += e;
    }
  }
  const make = (data, w, h) => { const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.HalfFloatType); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t; };
  const a = new Uint16Array(nx * nz * 4), b = new Uint16Array(nx * nz * 4);
  // Where no lamp reaches the level of the nearest lit place stands, so that the border does not bend it.
  for (let k = 0; k < a.length; k += 4) { const e = color[k + 3]; a[k] = half(flux[k]); a[k + 1] = half(flux[k + 1]); a[k + 2] = half(flux[k + 2]); a[k + 3] = half(e); for (let c = 0; c < 3; c++) b[k + c] = half(e ? color[k + c] / e : 1); b[k + 3] = half(e ? flux[k + 3] / e : 0); }
  const A = make(a, nx, nz), B = make(b, nx, nz);
  return { uniforms: { uOut: power, uLampFlux: { value: A }, uLampColor: { value: B }, uLampAt: { value: new THREE.Vector4(x0, z0, 1 / (nx * CELL), 1 / (nz * CELL)) }, uLampOn: level }, dispose() { A.dispose(); B.dispose(); } };
}

export const LAMP_MAP_GLSL = /* glsl */`
  ${POWER_GLSL}
  uniform sampler2D uLampFlux, uLampColor; uniform vec4 uLampAt; uniform float uLampOn;
  /** Light of the lamps on a surface at world point p with the world normal n. */
  vec3 lampsAt(vec3 p, vec3 n) {
    if (uLampOn <= 0.0) return vec3(0.0);
    vec2 uv = (p.xz - uLampAt.xy) * uLampAt.zw, rim = min(uv, 1.0 - uv);
    if (min(rim.x, rim.y) <= 0.0) return vec3(0.0);
    vec4 f = texture2D(uLampFlux, uv), c = texture2D(uLampColor, uv);
    float up = p.y - c.a;
    return uLampOn * powerAt(p.xz) * c.rgb * max(0.0, 0.88 * dot(n, f.xyz) + 0.12 * f.w) * exp(-max(0.0, up - 7.0) * 0.16) * exp(min(0.0, up + 1.5) * 0.13);
  }`;

/** Let a matte material (matte.js) take the light of the map. gloss: GLSL factor on it, e.g. for leaves. */
export function lampLit(m, map) {
  if (!map) return m;
  const before = m.onBeforeCompile, name = m.customProgramCacheKey;
  m.onBeforeCompile = function (s, r) {
    before.call(this, s, r);
    Object.assign(s.uniforms, map.uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vLampAt;').replace('#include <project_vertex>', `#include <project_vertex>
      { vec4 lampAt = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        lampAt = instanceMatrix * lampAt;
      #endif
      vLampAt = (modelMatrix * lampAt).xyz; }`);
    if (!s.fragmentShader.includes('irradiance += uSkyLight')) throw new Error('streetLamps.js: this material has no sky light to stand beside');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vLampAt;\n${LAMP_MAP_GLSL}`)
      .replace('irradiance += uSkyLight', 'irradiance += lampsAt(vLampAt, inverseTransformDirection(normal, viewMatrix));\nirradiance += uSkyLight')
      .replace('#include <lights_fragment_begin>', lightsWithoutLamps());
  };
  m.customProgramCacheKey = function () { return `${name.call(this)}|lamps`; };
  return m;
}

/** The poles on screen. @returns {{ glows: object[], lamps: object[], update(focus), dispose() }} glows: for js/world/port/glow.js */
export function createPosts(group, track, map, on) {
  const posts = lampPosts(track), m = new THREE.Matrix4(), q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  const geometry = postGeometry(), material = lampMaterial(on, map);
  const set = scatter(group, [{ geometry, material }], posts.map((p) => ({ m: m.compose(v.set(p.x, p.y, p.z), q.setFromAxisAngle(Y, p.yaw), one).clone() })), { cell: 260, hideAt: 1000 });
  return { update: set.update, dispose() { set.dispose(); geometry.dispose(); material.dispose(); } };
}
/** Every lamp of the poles: for the map, for the glow far away and for the light in the air. */
export function postLamps(track) {
  return lampPosts(track).flatMap((p) => [-1, 1].map((f) => ({ x: p.x + Math.cos(p.yaw) * STREET.arm * f, y: p.y + STREET.high, z: p.z - Math.sin(p.yaw) * STREET.arm * f, ground: p.y, color: STREET_COLOR, power: STREET_POWER, reach: 46 })));
}
