// The open sea beside and below the expressway: a disc of water around the camera out to the horizon. Waves are only light
// (the road never comes nearer than 15 m): the mirrored sky, the path of the sun, foam at the shore.
import * as THREE from 'three';
import { SKY_AT, skyAtUniforms } from './skyAt.js';
import { REGION, SEA } from './shore.js';
import { createOcean, height, groupsAt, OCEAN_GLSL, TILES, WIND, SHARP } from './ocean.js';

/** Depth of far things in front of the sky dome (0.99999, js/world/sky.js), as a share of w: the nearer, the smaller. */
/** Beyond about 4.8 km sea and mountains share a thin slice of the depth in which the nearer still covers the farther: GLSL for gl_Position.z. */
export const FAR_SLICE = 'min(gl_Position.z, gl_Position.w * 0.9999895 - 0.0696)';
export const FAR_DEPTH = { mountain: 0.999987, sea: 0.999975, land: 0.99997 };
/** Water with real waves in a storm: around the great bridge. Its edges in m, and over how many m the waves rise from them. */
const PATCH = { x0: 1150, x1: 2790, z0: -960, z1: 190, rise: 170 };
const n4 = (v) => v.toFixed(4), W2 = `vec2(${n4(WIND[0])}, ${n4(WIND[1])})`, A2 = `vec2(${n4(WIND[1])}, ${n4(-WIND[0])})`;
/** The same sea for things that float: height over the still water and slope along x and z, at a time of the clock the water runs on; no waves at the edge of PATCH and at the shore (inland: m, negative at sea). */
export function seasAt(x, z, t, inland = -99, out = {}) {
  const up = (v, a, b) => { const k = Math.min(1, Math.max(0, (v - a) / (b - a))); return k * k * (3 - 2 * k); };
  const w = groupsAt(x, z, t) * up(Math.min(x - PATCH.x0, PATCH.x1 - x, z - PATCH.z0, PATCH.z1 - z), 0, PATCH.rise) * up(-inland, 4, 70);
  if (w > 0) { height(x, z, t, out); out.y *= w; out.sx *= w; out.sz *= w; } else out.y = out.sx = out.sz = 0;
  return out;
}
const NOISED = /* glsl */`
  float hash(vec2 p) { p = fract(mod(p, 289.0) * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  vec3 noised(vec2 p) { // value and slope
    vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f), du = 6.0 * f * (1.0 - f);
    float a = hash(i), b = hash(i + vec2(1, 0)), c = hash(i + vec2(0, 1)), d = hash(i + vec2(1, 1));
    return vec3(a + (b - a) * u.x + (c - a) * u.y + (a - b - c + d) * u.x * u.y, du * (vec2(b - a, c - a) + (a - b - c + d) * u.yx));
  }`;
/** Foam at the piers of the bridge: it churns there, a ring runs out from every blow, the wind draws it away. */
const froth = (n) => /* glsl */`for (int i = 0; i < ${n}; i++) {
            vec2 d = p - uPier[i].xy; if (dot(d, d) > 10000.0) continue;
            float w = dot(d, ${W2}), a = dot(d, ${A2}), r = length(vec2(a / (0.55 * uPier[i].z), w / 17.0)), t = uTime - uGo[i].x;
            float churn = 1.0 - smoothstep(0.5, 2.3, r + 1.3 * (n1.x - 0.5)), wake = smoothstep(-6.0, 14.0, w) * exp(-max(w, 0.0) / 36.0) * (1.0 - smoothstep(0.3, 1.35, abs(a) / (0.6 * uPier[i].z) + 0.7 * (n1.x - 0.5)));
            float ring = t > 0.0 && t < 7.0 ? uGo[i].y * exp(-t * 0.4) * exp(-pow((r - 0.8 - 0.7 * t + 0.7 * (n1.x - 0.5)) / 0.5, 2.0)) : 0.0;
            froth = max(froth, max(churn * (0.55 + 0.45 * exp(-max(t, 0.0) * 0.3)), 0.62 * wake) + 0.7 * ring);
          }`;
/** Water that wells up at a pier when a sea hits it, before it shoots into the air. */
const welling = (n) => /* glsl */`for (int i = 0; i < ${n}; i++) { vec2 d = vAt.xz - uPier[i].xy + 9.0 * ${W2}; float t = uTime - uGo[i].x; if (t > -0.1 && t < 4.0) vAt.y += 3.4 * uGo[i].y * uBig * exp(-dot(d, d) / 150.0) * smoothstep(-0.1, 0.35, t) * exp(-t * 1.3); }`;
/** Tileable picture of foam, drawn once by the graphics card: r a net of bubbles, g fine bubbles, b clouds. */
function foamPicture(renderer) {
  const t = new THREE.WebGLRenderTarget(1024, 1024, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: 8 });
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)), m = new THREE.RawShaderMaterial({
    name: 'foam picture', glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, vertexShader: 'in vec3 position; out vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position, 1.0); }',
    fragmentShader: /* glsl */`precision highp float; in vec2 vUv; out vec4 o;
      vec2 h2(vec2 p, float n) { p = mod(p, n); vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973) + n * 0.017); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
      float vn(vec2 p, float n) { p *= n; vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i, n).x, h2(i + vec2(1, 0), n).x, f.x), mix(h2(i + vec2(0, 1), n).x, h2(i + vec2(1, 1), n).x, f.x), f.y); }
      // Walls between bubbles: how much nearer the nearest centre is than the next one.
      float wall(vec2 p, float n) { p *= n; vec2 c = floor(p); float a = 9.0, b = 9.0; for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 g = c + vec2(i, j), d = g + h2(g, n) - p; float e = dot(d, d); if (e < a) { b = a; a = e; } else if (e < b) b = e; } return sqrt(b) - sqrt(a); }
      void main() {
        vec2 u = vUv + 0.018 * vec2(vn(vUv, 9.0) - 0.5, vn(vUv + 0.37, 9.0) - 0.5) + 0.006 * vec2(vn(vUv + 0.11, 31.0) - 0.5, vn(vUv + 0.71, 31.0) - 0.5);
        float cloud = 0.5 * vn(vUv, 5.0) + 0.28 * vn(vUv, 13.0) + 0.14 * vn(vUv, 29.0) + 0.08 * vn(vUv, 67.0);
        float w1 = 1.0 - smoothstep(0.0, 0.34, wall(u, 13.0)), w2 = 1.0 - smoothstep(0.0, 0.42, wall(u + 0.31, 31.0)), w3 = 1.0 - smoothstep(0.0, 0.55, wall(u + 0.63, 83.0)), w4 = 1.0 - smoothstep(0.0, 0.7, wall(vUv, 190.0));
        o = vec4(clamp(0.42 * w1 + 0.36 * w2 * (0.4 + 0.9 * cloud) + 0.22 * w3 + 0.35 * (cloud - 0.5), 0.0, 1.0), clamp(0.5 * w3 + 0.5 * w4, 0.0, 1.0), cloud, 1.0);
      }` }), s = new THREE.Scene(), q = new THREE.Mesh(g, m); q.frustumCulled = false; s.add(q);
  if (renderer) { const b = renderer.getRenderTarget(); renderer.setRenderTarget(t); renderer.render(s, new THREE.Camera()); renderer.setRenderTarget(b); }
  g.dispose(); m.dispose(); return t;
}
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
 * @param {{ time: { value: number }, noise: THREE.Texture, inland: Function, detail: number, piers?: object }} o detail: layers of small waves, 1..3; piers: piersOf() (breakers.js)
 */
/** How far the sea can be seen: to the horizon in clear air, in rain not much farther than the land. */
const seen = (far) => { const k = Math.min(1, Math.max(0, (far - 560) / 200)); return far * 2.4 + (9800 - far * 2.4) * k * k * (3 - 2 * k); };
const SEA_LOOK = (mood) => ({ uRough: 0.75 + 1.3 * (mood.wind ?? 0) + 0.4 * (mood.rain ?? 0), uAir: seen(mood.fog.far) * (1 - 0.45 * (mood.waves ?? 0)), uDull: Math.min(1, mood.rain ?? 0), uBig: mood.waves ?? 0 });

export function createSea(mood, { time, noise, inland, detail, fire = null, piers = null, renderer = null }) {
  const R = [0, 30, 110, 360, 900, 1500, 3200, 8000, 24000, 90000], SEG = 40, pos = new Float32Array(R.length * SEG * 3), idx = [];
  R.forEach((r, i) => { for (let k = 0; k < SEG; k++) pos.set([Math.cos(k / SEG * 2 * Math.PI) * r, 0, Math.sin(k / SEG * 2 * Math.PI) * r], (i * SEG + k) * 3); });
  for (let i = 0; i < R.length - 1; i++) for (let k = 0; k < SEG; k++) { const a = i * SEG + k, b = i * SEG + (k + 1) % SEG; idx.push(a, b, a + SEG, b, b + SEG, a + SEG); }
  const geometry = new THREE.BufferGeometry(); geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geometry.setIndex(idx);
  const ocean = createOcean(renderer, { time, size: detail > 1 ? 256 : 128 }), foamMap = foamPicture(renderer), shore = shoreMap(inland), values = SEA_LOOK(mood);
  const shared = { ...skyAtUniforms(mood), ...ocean.uniforms, uFoam: { value: foamMap.texture }, uTime: time, uNoise: { value: noise }, uShore: { value: shore }, uRough: { value: values.uRough }, uAir: { value: values.uAir }, uDull: { value: values.uDull }, uBig: { value: values.uBig }, ...(fire && { uFire: { value: fire.at }, uFireColor: { value: fire.color } }),
      uRegion: { value: new THREE.Vector4(REGION.minX, REGION.minZ, 1 / (REGION.maxX - REGION.minX), 1 / (REGION.maxZ - REGION.minZ)) }, ...(piers && { uPier: { value: piers.spots.map((s) => new THREE.Vector4(s.fx, s.fz, s.wide, 0)) }, uGo: { value: piers.go } }) };
  const follow = (look) => { for (const [key, value] of Object.entries(SEA_LOOK(look))) shared[key].value = value; patch.visible = shared.uBig.value > 0; };
  /** fine: the water around the bridge, whose waves are shapes; else the disc out to the horizon, which leaves that part open in a storm. */
  const water = (fine) => new THREE.ShaderMaterial({
    name: fine ? 'expressway storm sea' : 'expressway sea',
    uniforms: shared,
    vertexShader: /* glsl */`
      varying vec3 vAt; varying vec4 vFrom;
      ${fine ? `uniform float uTime, uBig; uniform sampler2D uShore; uniform vec4 uRegion;\n${OCEAN_GLSL}\n${piers ? `uniform vec4 uPier[${piers.go.length}], uGo[${piers.go.length}];` : ''}` : ''}
      void main() {
        ${fine ? `vAt = position; vec2 rim = min(position.xz - vec2(${n4(PATCH.x0)}, ${n4(PATCH.z0)}), vec2(${n4(PATCH.x1)}, ${n4(PATCH.z1)}) - position.xz);
        float shore = (texture2D(uShore, (position.xz - uRegion.xy) * uRegion.zw).r - 0.5) * ${(2 * SHORE_RANGE).toFixed(1)}, full = groups(position.xz) * smoothstep(0.0, ${n4(PATCH.rise)}, min(rim.x, rim.y)) * smoothstep(-4.0, -70.0, shore);
        // Where this point of the water comes from (vFrom.xy), how high it is lifted, and how high the sea goes here.
        vec3 move = texture2D(uTile0, position.xz / ${n4(TILES[0].size)}).xyz + texture2D(uTile1, position.xz / ${n4(TILES[1].size)}).xyz * (1.0 - smoothstep(60.0, 160.0, distance(position.xz, cameraPosition.xz)));
        vAt += uBig * full * vec3(${n4(SHARP)}, 1.0, ${n4(SHARP)}) * move; vFrom = vec4(position.xz, uBig * full * move.y, uBig * full);
        ${piers ? welling(piers.go.length) : ''}` : `vAt = vec3(position.x + cameraPosition.x, ${SEA.toFixed(2)}, position.z + cameraPosition.z); vFrom = vec4(vAt.xz, 0.0, 0.0);`}
        gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * (vAt - cameraPosition), 1.0);
        gl_Position.z = ${FAR_SLICE};
      }`,
    fragmentShader: /* glsl */`
      ${SKY_AT}
      uniform float uTime, uRough, uAir, uDull, uBig;
      uniform sampler2D uNoise, uShore, uFoam;
      uniform vec4 uRegion;
      ${fire ? 'uniform vec4 uFire; uniform vec3 uFireColor;' : ''}
      varying vec3 vAt; varying vec4 vFrom;
      // Slope of a long wave with a sharp crest.
      vec2 wave(vec2 p, vec2 dir, float len, float steep, float speed) { float a = dot(p, dir) * 6.2832 / len - uTime * speed; float s = sin(a); return dir * steep * cos(a) * (0.6 + 0.8 * max(s, 0.0)); }
      // Slope of the small waves out of the noise picture: the difference between two places close together.
      vec2 ripple(vec2 q, float bias) { vec4 a = texture2D(uNoise, q, bias), b = texture2D(uNoise, q + vec2(0.006, 0.0), bias), c = texture2D(uNoise, q + vec2(0.0, 0.006), bias); return vec2(a.r - b.r, a.r - c.r) * 7.0; }
      ${NOISED}
      ${fine ? OCEAN_GLSL : ''}
      ${fine && piers ? `uniform vec4 uPier[${piers.go.length}], uGo[${piers.go.length}];` : ''}
      void main() {
        ${fine ? '' : `if (uBig > 0.0 && vAt.x > ${n4(PATCH.x0)} && vAt.x < ${n4(PATCH.x1)} && vAt.z > ${n4(PATCH.z0)} && vAt.z < ${n4(PATCH.z1)}) discard;`}
        vec3 to = vAt - cameraPosition; float dist = length(to); vec3 v = to / dist;
        vec2 p = vAt.xz; float px = dist * 0.0011 / max(-v.y, 0.02); // m along the view that one pixel covers
        float shore = (texture2D(uShore, (p - uRegion.xy) * uRegion.zw).r - 0.5) * ${(2 * SHORE_RANGE).toFixed(1)}, swell = smoothstep(4.0, -60.0, shore);
        vec2 s = vec2(0.0);
        float far1 = 1.0 - smoothstep(9.0, 40.0, px), far2 = 1.0 - smoothstep(2.0, 11.0, px), far3 = 1.0 - smoothstep(0.5, 3.0, px);
        // In groups, and each wave only while a pixel is finer than it is: else they beat with the picture.
        s += (wave(p, vec2(0.62, 0.785), 61.0, 0.045, 1.0) * (1.0 - smoothstep(6.0, 20.0, px)) + wave(p, vec2(-0.31, 0.951), 38.0, 0.05, 1.25) * (1.0 - smoothstep(4.0, 12.0, px)) + wave(p, vec2(0.93, 0.367), 23.0, 0.05, 1.6) * (1.0 - smoothstep(2.0, 7.0, px))) * (0.35 + 0.65 * swell) * smoothstep(0.25, 0.7, texture2D(uNoise, p * 0.0021 + uTime * 0.0004).r) * 1.3;
        s += (ripple(p * 0.012 + uTime * vec2(0.0021, 0.0034), 0.0) * 0.11) * far1;
        ${detail > 1 ? 's += (ripple(p.yx * 0.043 + uTime * vec2(-0.006, 0.009), 0.0) * 0.12) * far2;' : ''}
        ${detail > 2 ? 's += (ripple(p * 0.17 + uTime * vec2(0.021, 0.013), 0.0) * 0.1) * far3;' : ''}
        s *= uRough;
        // A storm: the three tiles of ocean.js; what is left of foam lies where the water has gone since.
        float wild = uBig * swell, stirred = 0.0, tip = 0.0; vec3 n1 = vec3(0.5);
        ${fine ? `vec2 o0 = vFrom.xy / ${n4(TILES[0].size)}, o1 = vFrom.xy / ${n4(TILES[1].size)}, o2 = vFrom.xy / ${n4(TILES[2].size)}; float full = vFrom.w;
        if (full > 0.0) {
          vec4 s0 = texture2D(uSlope0, o0), s1 = texture2D(uSlope1, o1), s2 = texture2D(uSlope2, o2), all = s0 + (s1 + s2) * (0.55 + 0.45 * min(1.0, 0.75 + 0.2 * vFrom.z));
          float f0 = texture2D(uTile0, o0).a, f1 = texture2D(uTile1, o1).a; n1 = noised(p * 0.115 + vec2(-0.05, -0.17) * uTime);
          s = s * (1.0 - full) * (1.0 - 0.6 * wild) + full * all.xy / max(vec2(0.35), 1.0 + full * all.zw);
          tip = smoothstep(0.4, 4.0, vFrom.z); stirred = full * (max(f0, 0.0) + 0.55 * max(f1, 0.0) * (0.25 + tip + 0.6 * clamp(f0 + 0.4, 0.0, 1.0)));
        }` : ''}
        vec3 n = normalize(vec3(-s.x, 1.0, -s.y));
        // What the pixel no longer shows of the waves still spreads the light.
        float lost = 0.012 + 0.05 * (1.0 - far1) + 0.02 * (1.0 - far2) + 0.012 * (1.0 - far3);
        float c = clamp(dot(n, -v), 0.0, 1.0), fres = 0.02 + 0.98 * pow(1.0 - max(c, 0.045 + 1.1 * lost), 5.0);
        vec3 r = reflect(v, n); r.y = abs(r.y) + 0.05 + 1.6 * lost; r = normalize(r);
        vec3 mirrored = skyAt(r);
        vec3 light = uSunLight * max(uSunDir.y, 0.0) + uSkyLight * 0.32;
        float shallow = smoothstep(-34.0, 2.0, shore);
        vec3 body = light * mix(vec3(0.004, 0.022, 0.031), vec3(0.03, 0.105, 0.1), shallow * shallow);
        // Far out the wind draws dull and bright lanes over the water, and currents run through them.
        vec2 lane = vec2(dot(p, vec2(0.86, 0.51)), dot(p, vec2(-0.51, 0.86))); float still = texture2D(uNoise, lane * vec2(0.00011, 0.00052) + 0.0006 * uTime * vec2(0.3, 1.0)).r * 0.6 + texture2D(uNoise, lane.yx * vec2(0.0019, 0.00047) + 0.37).g * 0.4; float calm = smoothstep(0.4, 0.6, still) - 0.5; lost *= 1.0 - 0.55 * calm * (1.0 - uBig);
        vec3 col = mix(body, mirrored, fres * (1.0 + 0.3 * calm)) * (1.0 + 0.16 * calm);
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
        foam = max(foam, (1.0 - uBig) * smoothstep(1.04, 1.26, uRough) * smoothstep(0.7, 0.8, grain + 0.6 * length(s)) * far1 * 0.6);
        ${fine ? `if (wild > 0.0) {
          // Foam: thick and white where a crest breaks, then a net of bubbles that opens more and more; the wind draws the last of it into long lines.
          vec2 q = vec2(dot(vFrom.xy, ${W2}), dot(vFrom.xy, ${A2})), w = vFrom.xy + 1.6 * (n1.x - 0.5);
          vec4 a = texture2D(uFoam, w / 31.0), b = texture2D(uFoam, w.yx / 9.7 + 0.3), l = texture2D(uFoam, vec2(q.x / 210.0 - uTime * 0.004, q.y / 27.0));
          float froth = 0.0; ${piers ? froth(piers.go.length) : ''}
          float lines = smoothstep(0.52, 0.8, l.b + 0.25 * (a.b - 0.5)) * 0.42, much = clamp(max(stirred, froth) + lines * wild, 0.0, 1.35);
          float net = 0.55 * a.r + 0.3 * b.r + 0.15 * b.g + 0.35 * (a.b - 0.5), need = 1.0 - much * 0.82, cover = smoothstep(need - 0.1, need + 0.22, net) * smoothstep(0.03, 0.2, much);
          cover = mix(cover, much * much * 0.62, smoothstep(0.5, 3.0, px)); // far off the net melts into an even tone
          float thick = smoothstep(0.55, 1.2, much);
          // Air under the surface makes the water milky green, light falls through the thin tops of the seas.
          col = mix(col, light * vec3(0.10, 0.235, 0.225), 0.55 * smoothstep(0.1, 1.0, much) * (1.0 - fres));
          col += light * vec3(0.016, 0.07, 0.06) * tip * (1.0 - fres) * (0.5 + 0.5 * clamp(1.0 - dot(n, -v), 0.0, 1.0)) * 1.6;
          vec3 white = light * (0.36 + 0.2 * b.g + 0.26 * thick + 0.18 * a.b) * (0.72 + 0.28 * clamp(n.y * 2.0 - 1.0, 0.0, 1.0));
          col = mix(col, white, clamp(cover * (0.62 + 0.33 * thick), 0.0, 0.95));
          foam *= 0.6;
        }` : ''}
        col = mix(col, light * 0.62, clamp(foam, 0.0, 1.0) * 0.85 * (1.0 - smoothstep(6.0, 40.0, px) * 0.6));
        vec3 flat3 = normalize(vec3(v.x, 0.0, v.z));
        col = mix(col, skyAt(flat3), 1.0 - exp(-dist / uAir));
        if (uBank.x + uDeck.x > 0.0) { float gone = bankAlong(cameraPosition, to); col = mix(col, hazeColor(uFog, v) * bankTone, gone); }
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  // The grid of the storm: fine along the bridge, coarse far out.
  const material = water(false), rough = water(true), cell = [0, 6, 3.6, 2.6][detail], xs = [], zs = [];
  for (let x = PATCH.x0; x < PATCH.x1; x += cell * 1.15) xs.push(x); xs.push(PATCH.x1);
  for (let z = PATCH.z0; z < PATCH.z1; z += cell * (1 + 2.6 * Math.min(1, Math.max(0, -470 - z, z + 60) / 260))) zs.push(z); zs.push(PATCH.z1);
  const grid = new THREE.BufferGeometry(), at = new Float32Array(xs.length * zs.length * 3), tri = [];
  zs.forEach((z, j) => xs.forEach((x, i) => { const k = j * xs.length + i; at.set([x, SEA, z], k * 3); if (i + 1 < xs.length && j + 1 < zs.length) tri.push(k, k + xs.length, k + 1, k + 1, k + xs.length, k + xs.length + 1); }));
  grid.setAttribute('position', new THREE.BufferAttribute(at, 3)); grid.setIndex(tri);
  const patch = new THREE.Mesh(grid, rough); patch.name = 'storm sea'; patch.frustumCulled = false; patch.renderOrder = 8; patch.visible = false;
  const mesh = new THREE.Mesh(geometry, material); mesh.add(patch);
  mesh.name = 'sea'; mesh.frustumCulled = false; mesh.renderOrder = 8;
  const mid = [(PATCH.x0 + PATCH.x1) / 2, (PATCH.z0 + PATCH.z1) / 2];
  return { mesh, follow, foam: foamMap.texture, ocean: ocean.uniforms, shore: shared.uShore, region: shared.uRegion,
    /** The storm sea moves on, unless it is far away. */
    update(dt, focus) { if (patch.visible && Math.abs(focus.x - mid[0]) < 1500 && Math.abs(focus.z - mid[1]) < 1300) ocean.step(dt); },
    dispose() { ocean.dispose(); foamMap.dispose(); mesh.removeFromParent(); geometry.dispose(); material.dispose(); grid.dispose(); rough.dispose(); shore.dispose(); } };
}
