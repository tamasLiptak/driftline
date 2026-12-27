// Clouds one stands above, under or in: the sea of clouds around the mountains, the belly of a thunderstorm over the summit, and torn
// shreds that drift by. The body of a cloud is the layer in js/world/haze.js (uDeck); here is its skin. Where the land comes near the
// skin it thins out, for that a small map of the land's heights is made once.
import * as THREE from 'three';
import { HAZE_GLSL } from '../haze.js';
import { seeded } from '../noise.js';
import { SKY_AT, skyAtUniforms } from './skyAt.js';
import { CLOUDS, THUNDER } from './special.js';
import { TOWER } from './cityPlan.js';

const MAP = { x: -3000, z: -3400, size: 9000, n: 180 }, FAR = 13500;

export function landMap(heightAt) {
  const { x, z, size, n } = MAP, data = new Uint16Array(n * n), half = THREE.DataUtils.toHalfFloat; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) data[j * n + i] = half(heightAt(x + (i + 0.5) / n * size, z + (j + 0.5) / n * size));
  const t = new THREE.DataTexture(data, n, n, THREE.RedFormat, THREE.HalfFloatType); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}
const LAND = `uniform sampler2D uLand; float landAt(vec2 p) { vec2 q = (p - vec2(${MAP.x.toFixed(1)}, ${MAP.z.toFixed(1)})) / ${MAP.size.toFixed(1)}; return q.x < 0.0 || q.y < 0.0 || q.x > 1.0 || q.y > 1.0 ? -10.0 : textureLod(uLand, q, 0.0).r; }`;

/** One skin. @param {boolean} under seen from below: the belly of the storm */
function skin(root, { mood, noise, time, land, under }) {
  const step = 75, half = under ? 2700 : 4200, mid = under ? [500, 2700] : [900, 1100], pos = [], idx = [], n = Math.round(half * 2 / step);
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) pos.push(mid[0] - half + i * step, 0, mid[1] - half + j * step); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i; idx.push(a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2); }
  if (!under) { // flat country of cloud out to the horizon
    const N = 32, o = pos.length / 3, rim = (k) => { const s = Math.floor(k / (N / 4)) % 4, t = (k % (N / 4)) / (N / 4) * 2 - 1; return [[t, -1], [1, t], [-t, 1], [-1, -t]][s]; }; for (let k = 0; k < N; k++) { const [x, z] = rim(k), l = Math.hypot(x, z); pos.push(mid[0] + x * half, 0, mid[1] + z * half, mid[0] + x / l * FAR, 0, mid[1] + z / l * FAR); } for (let k = 0; k < N; k++) { const a = o + k * 2, b = o + (k + 1) % N * 2; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  const u = { uShow: { value: 0 }, uFlash: { value: 0 }, uFlashAt: { value: new THREE.Vector2() }, uCity: { value: 0 }, uDark: { value: new THREE.Color() }, uPale: { value: new THREE.Color() } };
  const m = new THREE.ShaderMaterial({
    name: under ? 'storm belly' : 'sea of clouds', transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    defines: under ? { UNDER: 1 } : {}, uniforms: { ...skyAtUniforms(mood), ...u, uTime: time, uNoise: { value: noise }, uLand: land },
    vertexShader: `uniform sampler2D uNoise; uniform float uTime; varying vec3 vAt;
      ${heap(under)}
      void main() { vec3 p = position; p.y = ${(under ? THUNDER.low : CLOUDS.top).toFixed(1)} + heap(p.xz) * smoothstep(9000.0, 3500.0, distance(p.xz, cameraPosition.xz)); vAt = p; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`,
    fragmentShader: `#include <common>
      ${SKY_AT}
      uniform sampler2D uNoise; uniform float uTime, uShow, uFlash, uCity; uniform vec2 uFlashAt; uniform vec3 uDark, uPale; varying vec3 vAt; ${LAND}
      ${heap(under)}
      void main() {
        vec3 to = vAt - cameraPosition; float far = length(to), near = 1.0 / (1.0 + far * 0.0011); to /= far;
        float e = 9.0 + far * 0.012, h = heap(vAt.xz), hx = heap(vAt.xz + vec2(e, 0.0)), hz = heap(vAt.xz + vec2(0.0, e));
        vec4 curl = texture2D(uNoise, vAt.xz * 0.0062 + uTime * 0.0009), fine = texture2D(uNoise, vAt.xz * 0.021 - uTime * 0.0013); float puff = (curl.r - 0.5) + 0.5 * (fine.g - 0.5) * near;
        vec3 N = normalize(vec3((h - hx) / e * 1.5 + (curl.g - 0.5) * 0.9, 1.0, (h - hz) / e * 1.5 + (curl.b - 0.5) * 0.9));
        float body = clamp(0.5 + h / 46.0 + puff * 0.55, 0.0, 1.0); vec3 col; float a;
        #ifdef UNDER
          // The belly hangs down in dark sacks; a flash lights it from within.
          col = mix(uDark * 0.42, uPale * 0.4, smoothstep(0.15, 0.95, body)); float d = distance(vAt.xz, uFlashAt); col += vec3(0.5, 0.55, 0.85) * uFlash * (0.03 + 1.3 * exp(-d * d / 420000.0)) * (0.35 + body);
          a = smoothstep(2650.0, 1300.0, distance(vAt.xz, vec2(500.0, 2700.0))) * smoothstep(4.0, 74.0, vAt.y + puff * 26.0 - landAt(vAt.xz)) * smoothstep(0.0, 0.12, to.y);
          col = mix(col, hazeColor(uFog, to), 1.0 - exp(-far * 0.00035));
        #else
          float sun = max(dot(N, uSunDir), 0.0), wrap = 0.35 + 0.65 * sun, through = pow(max(dot(to, uSunDir), 0.0), 5.0);
          col = uSunLight * (wrap * (0.22 + 0.6 * body) + 0.5 * through * (0.4 + body)) + uSkyLight * (0.16 + 0.2 * body);
          // The lamps of the city shine up through it.
          vec2 c = (vAt.xz - vec2(${(TOWER.x + 650).toFixed(1)}, ${(TOWER.z - 60).toFixed(1)})) / vec2(1500.0, 620.0); col += vec3(0.42, 0.22, 0.085) * uCity * exp(-dot(c, c)) * (0.35 + 0.9 * (1.0 - body));
          col = mix(col, hazeColor(uFog, to), 1.0 - exp(-pow(far / 7800.0, 1.6)));
          a = smoothstep(-3.0, 17.0, vAt.y + puff * 16.0 - landAt(vAt.xz)) * smoothstep(${(CLOUDS.top + 6).toFixed(1)}, ${(CLOUDS.top + 42).toFixed(1)}, cameraPosition.y) * mix(smoothstep(0.02, 0.24, dot(normalize(vec3((h - hx) / e, 1.0, (h - hz) / e)), -to)), 1.0, smoothstep(700.0, 2600.0, far)) * mix(smoothstep(30.0, 420.0, far), 1.0, smoothstep(0.1, 0.5, -to.y) * smoothstep(20.0, 120.0, far));
        #endif
        gl_FragColor = vec4(col, a * uShow);
      }` });
  const mesh = new THREE.Mesh(g, m); mesh.name = m.name; mesh.frustumCulled = false; mesh.renderOrder = under ? 11 : 12; mesh.visible = false; root.add(mesh); return { mesh, u, dispose() { g.dispose(); m.dispose(); } };
}
/** GLSL: height of the skin over its level, m: long swells with heaps on them, drifting. */
const heap = (under) => `float heap(vec2 p) { vec2 w = uTime * vec2(${under ? '0.0021, 0.0012' : '0.00045, 0.0003'}); float a = textureLod(uNoise, p * 0.00023 + w, 0.0).r, b = textureLod(uNoise, p.yx * 0.00071 - w * 1.7, 0.0).g, c = textureLod(uNoise, p * 0.0019 + w * 2.6, 0.0).b; return ${under ? '-(' : '('}(a - 0.5) * 52.0 + (b - 0.5) * 40.0 + (c - 0.5) * 17.0); }`;

/** @param {object} o mood, noise, time, heightAt, city: { value } how bright the city is, share */
export function createClouds(root, { mood, noise, time, heightAt, city, share }) {
  const map = landMap(heightAt), land = { value: map }, sea = skin(root, { mood, noise, time, land, under: false }), belly = skin(root, { mood, noise, time, land, under: true });
  // Shreds: soft cards in a box that goes with the car, blown through it.
  const N = Math.round(34 * Math.min(1.2, share)), pos = [], seed = [], idx = [], rnd = seeded(83); for (let k = 0; k < N; k++) { const s = [rnd(), rnd(), rnd(), rnd()]; for (const c of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { pos.push(c[0], c[1], k * 0.37); seed.push(...s); } idx.push(k * 4, k * 4 + 1, k * 4 + 2, k * 4, k * 4 + 2, k * 4 + 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aSeed', new THREE.Float32BufferAttribute(seed, 4)); g.setIndex(idx);
  const u = { uShow: { value: 0 }, uLevel: { value: 0 }, uWind: { value: 0 }, uBand: { value: new THREE.Vector2(CLOUDS.top, 30) }, uFlash: { value: 0 } }, m = new THREE.ShaderMaterial({
    name: 'cloud shreds', transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, uniforms: { ...skyAtUniforms(mood), ...u, uNoise: { value: noise }, uLand: land },
    vertexShader: `attribute vec4 aSeed; uniform float uWind; uniform vec2 uBand; varying vec3 vC, vAt; varying float vA; ${LAND}
      void main() { const vec3 BOX = vec3(520.0, 0.0, 520.0); vec3 c = aSeed.xyz * BOX + vec3(uWind, 0.0, uWind * 0.45); c.xz = mod(c.xz - cameraPosition.xz, BOX.xz) + cameraPosition.xz - BOX.xz * 0.5; float size = 16.0 + 34.0 * aSeed.w; c.y = max(uBand.x + (aSeed.y - 0.5) * uBand.y * 2.0, landAt(c.xz) + size * 0.3);
        float d = distance(c, cameraPosition); vA = smoothstep(18.0, 75.0, d) * smoothstep(255.0, 170.0, d); vec4 q = viewMatrix * vec4(c, 1.0); q.xy += position.xy * vec2(size * 1.9, size * 0.62); vC = vec3(position.xy, position.z); vAt = c; gl_Position = projectionMatrix * q; }`,
    fragmentShader: `#include <common>
      ${SKY_AT}
      uniform sampler2D uNoise; uniform float uShow, uFlash; varying vec3 vC, vAt; varying float vA;
      void main() { float r = dot(vC.xy, vC.xy), n = texture2D(uNoise, vC.xy * vec2(0.21, 0.09) + vC.z).r * 0.65 + texture2D(uNoise, vC.xy * vec2(0.6, 0.27) + vC.z * 1.7).g * 0.35; vec3 to = normalize(vAt - cameraPosition);
        float a = smoothstep(1.0, 0.1, r) * smoothstep(0.36, 0.72, n + 0.12 * (1.0 - r)); vec3 col = uSkyLight * 0.22 + uSunLight * (0.3 + 0.7 * pow(max(dot(to, uSunDir), 0.0), 4.0)) + vec3(0.4, 0.45, 0.7) * uFlash * 0.5; gl_FragColor = vec4(mix(col, hazeColor(uFog, to), 0.35), a * vA * uShow * 0.55); }` });
  const shreds = new THREE.Mesh(g, m); shreds.name = 'cloud shreds'; shreds.frustumCulled = false; shreds.renderOrder = 13; shreds.visible = false; root.add(shreds);
  return {
    follow() { const { cloudDark, cloudLit } = mood.sky; belly.u.uDark.value.copy(cloudDark); belly.u.uPale.value.copy(cloudLit); },
    update(dt, focus, lit, at) {
      const c = mood.clouds ?? 0, t = mood.thunder ?? 0; sea.mesh.visible = c > 0.01 && focus.y > CLOUDS.top - 4; sea.u.uShow.value = Math.min(1, c * 1.4); sea.u.uCity.value = city.value;
      belly.mesh.visible = t > 0.01; belly.u.uShow.value = t; belly.u.uFlash.value = lit; belly.u.uFlashAt.value.set(at.x, at.z);
      // At the rim of the sea of clouds, and in a storm right over the place on the summit.
      const rim = c * Math.max(0, 1 - Math.abs(focus.y - CLOUDS.top) / 55), show = Math.max(rim, t); shreds.visible = show > 0.01; u.uShow.value = show; u.uFlash.value = lit; u.uWind.value = (u.uWind.value + dt * (2.5 + 15 * t)) % 52000; if (t > rim) u.uBand.value.set(focus.y + 10, 16); else u.uBand.value.set(CLOUDS.top + 8, 26);
    },
    dispose() { sea.dispose(); belly.dispose(); g.dispose(); m.dispose(); map.dispose(); },
  };
}
