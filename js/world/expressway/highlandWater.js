// The lake under the crest: calm water that mirrors the sky and the walls of rock around it. What it mirrors of the land is worked
// out once: for every direction from its middle how steep the land rises there, what grows on it and which way it faces. The light on
// it is that of the hour.
import * as THREE from 'three';
import '../haze.js';
import { SKY_AT, skyAtUniforms } from './skyAt.js';
import { HAZE_GLSL } from '../haze.js';
import { wetMarks } from '../road.js';
import { LAKE, lakeAt } from './highland.js';

const AROUND = 180, UP = 40, TOP = 1.7, ROUND = 215; // columns, rows, steepest view up (tan), m to the land as the mirror has it

/** @param {(x, z) => number} heightAt */
function landAround(heightAt) {
  const data = new Uint8Array(AROUND * UP * 4), far = []; for (let r = 46; r < 1100; r *= 1.13) far.push(r);
  for (let i = 0; i < AROUND; i++) {
    const a = (i + 0.5) / AROUND * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), line = far.map((r) => { const h = heightAt(LAKE.x + c * r, LAKE.z + s * r) - LAKE.y; return { r, h, tan: (h + (h > 70 ? 8 : 0)) / r }; });
    for (let j = 0; j < UP; j++) {
      const want = (j + 0.5) / UP * TOP, k = line.findIndex((o) => o.tan >= want), n = (j * AROUND + i) * 4; if (k < 0) continue;
      const p = line[k], q = line[Math.max(0, k - 1)], slope = (p.h - q.h) / Math.max(1, p.r - q.r), l = Math.hypot(slope, 1);
      data[n] = 127.5 - 127.5 * c * slope / l; data[n + 1] = 127.5 - 127.5 * s * slope / l; data[n + 2] = 255 * Math.min(1, Math.max(0, (slope - 0.75) * 1.6)); data[n + 3] = 255;
    }
  }
  const t = new THREE.DataTexture(data, AROUND, UP); t.wrapS = THREE.RepeatWrapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}

/** @param {object} o heightAt, mood, noise (tex.noise), time: { value } */
export function createLake({ heightAt, mood, noise, time }) {
  const N = 72, RINGS = 14, pos = [], deep = [], idx = [], c = Math.cos(LAKE.turn), s = Math.sin(LAKE.turn);
  for (let j = 0; j <= RINGS; j++) for (let i = 0; i < N; i++) { const a = i / N * Math.PI * 2, e = (j / RINGS) ** 0.8 * 1.3, u = Math.cos(a) * LAKE.rx * e, v = Math.sin(a) * LAKE.rz * e, x = LAKE.x + u * c - v * s, z = LAKE.z + u * s + v * c; pos.push(x, LAKE.y, z); deep.push(lakeAt(x, z)); }
  for (let j = 0; j < RINGS; j++) for (let i = 0; i < N; i++) { const a = j * N + i, b = j * N + (i + 1) % N; if (Math.max(deep[a], deep[b], deep[a + N], deep[b + N]) > -4) idx.push(a, b, a + N, b, b + N, a + N); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aDeep', new THREE.Float32BufferAttribute(deep, 1)); g.setIndex(idx); g.computeBoundingSphere();
  const land = landAround(heightAt), rain = { value: 0 }, m = new THREE.ShaderMaterial({
    name: 'mountain lake', fog: true, side: THREE.DoubleSide, uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...skyAtUniforms(mood), uTime: time, uNoise: { value: noise }, uLand: { value: land }, uRain: rain, uWetMarks: wetMarks, uMid: { value: new THREE.Vector2(LAKE.x, LAKE.z) } },
    vertexShader: /* glsl */`
      #include <fog_pars_vertex>
      attribute float aDeep; varying float vDeep; varying vec3 vAt;
      void main() { vDeep = aDeep; vAt = position; vec4 mvPosition = viewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */`
      #include <common>
      #include <fog_pars_fragment>
      ${SKY_AT.replace(HAZE_GLSL, '')}
      uniform sampler2D uNoise, uLand; uniform float uTime, uRain, uWetMarks; uniform vec2 uMid; varying float vDeep; varying vec3 vAt;
      void main() {
        vec3 to = vAt - cameraPosition; float far = length(to), calm = 1.0 / (1.0 + far * 0.011); to /= far;
        // Hardly a breeze: long soft waves, and here and there a patch of fine ones.
        vec2 p = vAt.xz, a = texture2D(uNoise, p * 0.031 + uTime * vec2(0.0021, 0.0013)).rg, b = texture2D(uNoise, p.yx * 0.083 - uTime * vec2(0.0034, 0.0019)).rg, c = texture2D(uNoise, p * 0.29 + uTime * vec2(-0.011, 0.007)).rg;
        float breeze = smoothstep(0.5, 0.68, texture2D(uNoise, p * 0.0061 + uTime * 0.0006).b);
        vec2 tilt = (a - 0.5) * 0.028 + (b - 0.5) * 0.03 * calm + (c - 0.5) * calm * (0.035 + 0.11 * breeze + 0.3 * uRain);
        vec3 N = normalize(vec3(tilt.x, 1.0, tilt.y)), R = reflect(to, N); R.y = abs(R.y) + 1e-4;
        vec3 sky = skyAt(R);
        // The land around, as if it stood on a wall ${ROUND} m from the middle.
        vec2 o = p - uMid, d = normalize(R.xz); float q = dot(o, d), t = -q + sqrt(max(q * q - dot(o, o) + ${(ROUND * ROUND).toFixed(1)}, 0.0)), up = t * R.y / length(R.xz) / ${ROUND.toFixed(1)}; vec2 w = (o + d * t) / ${ROUND.toFixed(1)};
        vec4 l = textureLod(uLand, vec2(atan(w.y, w.x) / 6.28318 + 1.0, up / ${TOP.toFixed(2)}), 0.0); vec2 nn = l.rg * 2.0 - 1.0; vec3 n = vec3(nn.x, sqrt(max(0.05, 1.0 - dot(nn, nn))), nn.y);
        float rough = texture2D(uNoise, vec2(atan(w.y, w.x) * 3.0, up * 2.1)).r; vec3 grows = mix(vec3(0.034, 0.052, 0.018), vec3(0.15, 0.115, 0.075), l.b) * (0.55 + 0.9 * rough);
        vec3 lit = grows * (uSkyLight * 0.42 + uSunLight * max(dot(n, uSunDir), 0.0)); lit = mix(lit, hazeColor(uFog, R), 1.0 - exp(-t * 0.0011));
        vec3 mirrored = mix(sky, lit, smoothstep(0.35, 0.65, l.a));
        float F = 0.035 + 0.965 * pow(1.0 - max(dot(-to, N), 0.0), 5.0); F = clamp(F * 1.25, 0.0, 0.94);
        float shallow = exp(-max(vDeep, 0.0) * 0.16); vec3 body = mix(vec3(0.006, 0.042, 0.046), vec3(0.085, 0.125, 0.075), shallow) * (uSkyLight * 0.5 + uSunLight * max(uSunDir.y, 0.0));
        vec3 col = mix(body, mirrored, F) + uSunLight * pow(max(dot(R, uSunDir), 0.0), 1400.0) * 9.0 * (1.0 - uRain);
        // Rings of raindrops.
        if (uRain > 0.0) { vec2 cell = floor(p * 1.4), f = fract(p * 1.4) - 0.5; float h = fract(sin(dot(cell, vec2(12.99, 78.23))) * 43758.5), age = fract(uTime * 1.3 + h), ring = smoothstep(0.05, 0.0, abs(length(f) - age * 0.45)) * (1.0 - age) * step(h, uRain); col += ring * calm * 0.5 * uSkyLight * 0.3; }
        gl_FragColor = vec4(col, 1.0 + uWetMarks * F);
        #include <fog_fragment>
      }` });
  const mesh = new THREE.Mesh(g, m); mesh.name = 'mountain lake'; mesh.renderOrder = 5; mesh.receiveShadow = false;
  return { mesh, follow() { rain.value = Math.min(1, mood.rain ?? 0); }, dispose() { g.dispose(); m.dispose(); land.dispose(); } };
}
