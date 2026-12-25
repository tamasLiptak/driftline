// The open sea beside and below the expressway: a disc of water around the camera out to the horizon. Waves are only light
// (the road never comes nearer than 15 m): the mirrored sky, the path of the sun, foam at the shore.
import * as THREE from 'three';
import { SKY_AT, skyAtUniforms } from './skyAt.js';
import { REGION, SEA } from './shore.js';

/** Depth of far things in front of the sky dome (0.99999, js/world/sky.js), as a share of w: the nearer, the smaller. */
export const FAR_DEPTH = { mountain: 0.999987, sea: 0.999975, land: 0.99997 };
const SHORE_RANGE = 80;          // m to both sides of the water's edge that the shore map holds

/** The distance to the water's edge as a picture. @param {(x, z) => number} inland */
export function shoreMap(inland, step = 8) {
  const w = Math.ceil((REGION.maxX - REGION.minX) / step), h = Math.ceil((REGION.maxZ - REGION.minZ) / step), data = new Uint8Array(w * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) data[j * w + i] = Math.max(0, Math.min(255, 127.5 + inland(REGION.minX + (i + 0.5) * step, REGION.minZ + (j + 0.5) * step) / SHORE_RANGE * 127.5));
  const t = new THREE.DataTexture(data, w, h, THREE.RedFormat); t.minFilter = t.magFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true;
  return t;
}

/**
 * @param {object} mood
 * @param {{ time: { value: number }, noise: THREE.Texture, inland: Function, detail: number }} o detail: layers of small waves, 1..3
 */
export function createSea(mood, { time, noise, inland, detail, fire = null }) {
  const R = [0, 30, 110, 360, 900, 1500, 3200, 8000, 24000, 90000], SEG = 40, pos = new Float32Array(R.length * SEG * 3), idx = [];
  R.forEach((r, i) => { for (let k = 0; k < SEG; k++) pos.set([Math.cos(k / SEG * 2 * Math.PI) * r, 0, Math.sin(k / SEG * 2 * Math.PI) * r], (i * SEG + k) * 3); });
  for (let i = 0; i < R.length - 1; i++) for (let k = 0; k < SEG; k++) { const a = i * SEG + k, b = i * SEG + (k + 1) % SEG; idx.push(a, b, a + SEG, b, b + SEG, a + SEG); }
  const geometry = new THREE.BufferGeometry(); geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geometry.setIndex(idx);
  const shore = shoreMap(inland), wind = mood.wind ?? 0, rain = mood.rain ?? 0;
  const material = new THREE.ShaderMaterial({
    name: 'expressway sea',
    uniforms: { ...skyAtUniforms(mood), uTime: time, uNoise: { value: noise }, uShore: { value: shore }, uRough: { value: 0.75 + 1.3 * wind + 0.4 * rain }, uAir: { value: mood.fog.far > 700 ? 5200 : mood.fog.far * 2.4 }, uDull: { value: Math.min(1, rain) }, ...(fire && { uFire: { value: fire.at }, uFireColor: { value: fire.color } }),
      uRegion: { value: new THREE.Vector4(REGION.minX, REGION.minZ, 1 / (REGION.maxX - REGION.minX), 1 / (REGION.maxZ - REGION.minZ)) } },
    vertexShader: /* glsl */`
      varying vec3 vAt;
      void main() {
        vAt = vec3(position.x + cameraPosition.x, ${SEA.toFixed(2)}, position.z + cameraPosition.z);
        gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * (vAt - cameraPosition), 1.0);
        gl_Position.z = min(gl_Position.z, gl_Position.w * ${FAR_DEPTH.sea});
      }`,
    fragmentShader: /* glsl */`
      ${SKY_AT}
      uniform float uTime, uRough, uAir, uDull;
      uniform sampler2D uNoise, uShore;
      uniform vec4 uRegion;
      ${fire ? 'uniform vec4 uFire; uniform vec3 uFireColor;' : ''}
      varying vec3 vAt;
      // Slope of a long wave with a sharp crest.
      vec2 wave(vec2 p, vec2 dir, float len, float steep, float speed) { float a = dot(p, dir) * 6.2832 / len - uTime * speed; float s = sin(a); return dir * steep * cos(a) * (0.6 + 0.8 * max(s, 0.0)); }
      // Slope of the small waves out of the noise picture: the difference between two places close together.
      vec2 ripple(vec2 q, float bias) { vec4 a = texture2D(uNoise, q, bias), b = texture2D(uNoise, q + vec2(0.006, 0.0), bias), c = texture2D(uNoise, q + vec2(0.0, 0.006), bias); return vec2(a.r - b.r, a.r - c.r) * 7.0; }
      void main() {
        vec3 to = vAt - cameraPosition; float dist = length(to); vec3 v = to / dist;
        vec2 p = vAt.xz; float px = dist * 0.0011 / max(-v.y, 0.02); // m along the view that one pixel covers
        float shore = (texture2D(uShore, (p - uRegion.xy) * uRegion.zw).r - 0.5) * ${(2 * SHORE_RANGE).toFixed(1)}, swell = smoothstep(4.0, -60.0, shore);
        vec2 s = vec2(0.0);
        float far1 = 1.0 - smoothstep(9.0, 40.0, px), far2 = 1.0 - smoothstep(2.0, 11.0, px), far3 = 1.0 - smoothstep(0.5, 3.0, px);
        s += (wave(p, vec2(0.62, 0.785), 61.0, 0.045, 1.0) + wave(p, vec2(-0.31, 0.951), 38.0, 0.05, 1.25) + wave(p, vec2(0.93, 0.367), 23.0, 0.05, 1.6)) * far1 * (0.35 + 0.65 * swell);
        s += (ripple(p * 0.012 + uTime * vec2(0.0021, 0.0034), 0.0) * 0.11) * far1;
        ${detail > 1 ? 's += (ripple(p.yx * 0.043 + uTime * vec2(-0.006, 0.009), 0.0) * 0.12) * far2;' : ''}
        ${detail > 2 ? 's += (ripple(p * 0.17 + uTime * vec2(0.021, 0.013), 0.0) * 0.1) * far3;' : ''}
        s *= uRough;
        vec3 n = normalize(vec3(-s.x, 1.0, -s.y));
        // What the pixel no longer shows of the waves still spreads the light.
        float lost = 0.012 + 0.05 * (1.0 - far1) + 0.02 * (1.0 - far2) + 0.012 * (1.0 - far3);
        float c = clamp(dot(n, -v), 0.0, 1.0), fres = 0.02 + 0.98 * pow(1.0 - max(c, 0.045 + 1.1 * lost), 5.0);
        vec3 r = reflect(v, n); r.y = abs(r.y) + 0.05 + 1.6 * lost; r = normalize(r);
        vec3 mirrored = skyAt(r);
        vec3 light = uSunLight * max(uSunDir.y, 0.0) + uSkyLight * 0.32;
        float shallow = smoothstep(-34.0, 2.0, shore);
        vec3 body = light * mix(vec3(0.004, 0.022, 0.031), vec3(0.03, 0.105, 0.1), shallow * shallow);
        vec3 col = mix(body, mirrored, fres);
        // The path of the sun or the moon.
        vec3 h = normalize(uSunDir - v); float rough = lost * 0.8 + 0.004, nh = max(dot(n, h), 0.0), t = (1.0 - nh * nh) / (nh * nh);
        float glint = exp(-t / rough) / (rough * 3.14159);
        vec3 path = uSunLight * 3.14159 * glint * (0.02 + 0.98 * pow(1.0 - max(dot(h, -v), 0.0), 5.0)) * 0.28 / max(0.12, c + uSunDir.y);
        col += min(path, uSunLight * 9.0) * (1.0 - uDull);
        ${fire ? `if (uFire.w > 0.01) { // the burst that burns now, drawn out toward the eye
          vec3 f = uFire.xyz - vAt; float fd = length(f); vec3 fh = normalize(f / fd - v); float fn = max(dot(n, fh), 0.0), ft = (1.0 - fn * fn) / (fn * fn), fr = 0.03 + lost;
          col += uFireColor * uFire.w * (exp(-ft / fr) / fr * 0.05 * (0.05 + 0.95 * pow(1.0 - max(dot(fh, -v), 0.0), 4.0)) + 0.035 * exp(-fd * fd / 60000.0)); }` : ''}
        // Foam: lines that run up the shore, and a white edge.
        float grain = texture2D(uNoise, p * 0.045 + uTime * 0.004).g * 0.6 + texture2D(uNoise, p * 0.21 - uTime * 0.007).b * 0.4;
        float run = sin(shore * 0.42 - uTime * 0.62 + 5.0 * texture2D(uNoise, p * 0.006).r);
        float foam = smoothstep(-26.0, -3.0, shore) * smoothstep(0.62, 0.98, run * 0.5 + 0.5) * smoothstep(0.42, 0.62, grain) + smoothstep(-5.5, -0.5, shore + 7.0 * (grain - 0.5) + 1.2 * run);
        foam = max(foam, uRough > 1.2 ? smoothstep(0.7, 0.8, grain + 0.6 * length(s)) * far1 * 0.6 : 0.0);
        col = mix(col, light * 0.62, clamp(foam, 0.0, 1.0) * 0.85 * (1.0 - smoothstep(6.0, 40.0, px) * 0.6));
        vec3 flat3 = normalize(vec3(v.x, 0.0, v.z));
        col = mix(col, skyAt(flat3), 1.0 - exp(-dist / uAir));
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'sea'; mesh.frustumCulled = false; mesh.renderOrder = 8;
  return { mesh, dispose() { mesh.removeFromParent(); geometry.dispose(); material.dispose(); shore.dispose(); } };
}
