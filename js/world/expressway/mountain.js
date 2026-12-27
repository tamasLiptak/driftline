// What stands on the horizon: a great snow-capped volcano in its true shape and size, 21 km away, and the ranges at its foot and
// around the bay. Everything lies at its real distance; the depth alone is held in front of the sky (sea.js FAR_DEPTH).
import * as THREE from 'three';
import { SKY_AT, skyAtUniforms } from './skyAt.js';
import { FAR_SLICE } from './sea.js';
import { alpsUniforms } from './alpsSurfaces.js';
import { SEA } from './shore.js';
import { fbm2, noise2, smooth } from '../noise.js';

/** Middle of the mountain in the world, m; its height and the radius of the crater in km. */
export const PEAK = { x: 21900, z: -5600, high: 3.776, crater: 0.38 };
const FOOT = 17.5;               // km
const FALL = 5.6;                // km over which the flanks fall to a third: 34 degrees at the top, almost flat at the foot

/** Height of the mountain in km, r km from its middle, in the direction a. */
export function flank(r, a) {
  const { high, crater } = PEAK, out = Math.max(0, r - crater);
  let h = high * Math.exp(-out / FALL);
  // The rim is a little uneven, higher on one side; the crater lies behind it.
  const rim = 0.075 * (noise2(Math.cos(a) * 2.2 + 9, Math.sin(a) * 2.2 + 4, 0, 3) - 0.35) + 0.028 * (noise2(Math.cos(a) * 7 + 3, Math.sin(a) * 7, 0, 8) - 0.5);
  h += rim * Math.exp(-(((r - crater) / 0.3) ** 2));
  if (r < crater) h -= 0.2 * smooth(crater, crater * 0.35, r);
  // Gullies run straight down, deepest halfway; ridges of old lava between them.
  const deep = smooth(0.35, 1.5, out) * Math.exp(-out / 5), g = fbm2(Math.cos(a) * 11 + 20, Math.sin(a) * 11 + r * 0.16, 4, 0, 17), fine = fbm2(Math.cos(a) * 34 + 7, Math.sin(a) * 34 + r * 0.3, 2, 0, 27);
  h += deep * ((g - 0.5) * 0.34 + (fine - 0.5) * 0.11);
  // The shoulder of a side crater, low on the right as one sees it from the road.
  const da = Math.atan2(Math.sin(a - 2.2), Math.cos(a - 2.2));
  h += 0.13 * Math.exp(-((da / 0.17) ** 2) - ((r - 3.1) / 0.5) ** 2) - 0.12 * Math.exp(-((da / 0.15) ** 2) - ((r - 2.35) / 0.4) ** 2);
  // The foot ends before the bay: nothing of it may come near the road, or its depth would cover the road.
  return Math.max(0, h * smooth(FOOT, 9.5, r));
}

/** Ranges: distance in km from the bridge, height in km, from and to in degrees (0 = +x, 90 = +z), share of the air before them. */
const RANGES = [
  { d: 16.5, low: 0.35, high: 1.05, from: -36, to: 34, haze: 0.74, seed: 3 }, { d: 11.5, low: 0.16, high: 0.62, from: -31, to: 112, haze: 0.6, seed: 11 },
  { d: 7.4, low: 0.05, high: 0.34, from: -24, to: 96, haze: 0.42, seed: 23 }, { d: 14.5, low: 1.1, high: 2.6, from: 70, to: 226, haze: 0.72, seed: 61 }, { d: 9, low: 0.6, high: 1.75, from: 80, to: 230, haze: 0.56, seed: 31 }, { d: 5.8, low: 0.25, high: 0.8, from: 78, to: 222, haze: 0.4, seed: 47 },
  { d: 9.5, low: 0.0, high: 0.24, from: -104, to: -93, haze: 0.62, seed: 5 }, { d: 14, low: 0.0, high: 0.3, from: -141, to: -122, haze: 0.74, seed: 8 },
];
/** Broken up like real hills: spurs and valleys that branch, 0..1; km. */
function ridged(x, z, seed) {
  let sum = 0, amp = 0.55, f = 0.62, keep = 1, all = 0;
  // The valleys bend: the place that is asked for is pushed aside a little.
  const bx = x + 0.5 * (noise2(x * 0.7, z * 0.7, 0, seed + 1) - 0.5), bz = z + 0.5 * (noise2(x * 0.7 + 5, z * 0.7, 0, seed + 2) - 0.5);
  for (let o = 0; o < 6; o++) { const v = (1 - Math.abs(2 * noise2(bx * f + o * 7.3, bz * f - o * 3.1, 0, seed + o * 13) - 1)) ** 1.6 * keep; sum += v * amp; all += amp; keep = Math.min(1, 0.35 + v * 1.1); amp *= 0.52; f *= 2.03; }
  return sum / all;
}
/** Height in km of a range at the direction a (degrees) and t = 0 (its near foot) .. 1 (behind the crest). */
export function rangeAt(o, a, t) {
  const k = (a - o.from) / (o.to - o.from), ends = smooth(0, 0.14, k) * smooth(1, 0.86, k), r = a * Math.PI / 180, deep = Math.max(1.5, o.high * 3.4), d = o.d + (t - 0.8) * deep, x = Math.cos(r) * d, z = Math.sin(r) * d;
  const big = o.low + (o.high - o.low) * smooth(0.25, 0.75, noise2(a * 0.09 + o.seed, o.seed * 1.7, 0, o.seed)), rise = smooth(-0.05, 0.82, t) ** 1.25 * smooth(1.35, 0.8, t);
  return ends * big * rise * (0.3 + 1.25 * ridged(x, z, o.seed));
}
const MIDDLE = { x: 1200, z: 200 };

/** @param {number} [columns] of the ranges in 100 degrees (quality.js) @param {object} mood @param {THREE.Texture} noise @param {number} clear 0..1: how much of the far country the weather shows */
export function createMountain(mood, noise, clear, columns = 450) {
  const pos = [], nrm = [], info = [], idx = [], hollow = [];
  // ---- the volcano: the half that looks at the road
  {
    const toward = Math.atan2(MIDDLE.z - PEAK.z, MIDDLE.x - PEAK.x), A = 210, span = 1.95, rows = [];
    for (let i = 0; i <= 62; i++) rows.push(i < 5 ? PEAK.crater * (0.3 + 0.14 * i) : PEAK.crater + (FOOT - PEAK.crater) * ((i - 5) / 57) ** 1.9);
    const H = rows.map((r) => Array.from({ length: A + 1 }, (_, k) => flank(r, toward + (k / A * 2 - 1) * span)));
    rows.forEach((r, i) => { for (let k = 0; k <= A; k++) {
      const a = toward + (k / A * 2 - 1) * span, h = H[i][k], up = Math.max(0, i - 1), dn = Math.min(rows.length - 1, i + 1), l = Math.max(0, k - 1), q = Math.min(A, k + 1);
      const dr = (H[dn][k] - H[up][k]) / (rows[dn] - rows[up]), da = (H[i][q] - H[i][l]) / ((q - l) / A * 2 * span * Math.max(r, 0.1)), c = Math.cos(a), s = Math.sin(a), n = 1 / Math.hypot(dr, da, 1);
      pos.push(PEAK.x + c * r * 1000, SEA + h * 1000 - 24 * smooth(0.04, 0, h), PEAK.z + s * r * 1000); nrm.push((-dr * c + da * s) * n, n, (-dr * s - da * c) * n); info.push(h, -1, a * 6, r); hollow.push(1);
    } });
    for (let i = 0; i < rows.length - 1; i++) for (let k = 0; k < A; k++) { const a = i * (A + 1) + k, b = a + A + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
  }
  // ---- the ranges
  for (const o of RANGES) {
    const n = Math.ceil((o.to - o.from) / 100 * columns), base = pos.length / 3, R = Math.max(10, Math.round(columns / 24)), w = R + 1, H = new Float32Array((n + 1) * w), deep = Math.max(1.5, o.high * 3.4);
    for (let k = 0; k <= n; k++) for (let j = 0; j <= R; j++) H[k * w + j] = rangeAt(o, o.from + (k / n) * (o.to - o.from), j / R);
    for (let k = 0; k <= n; k++) {
      const a = (o.from + (k / n) * (o.to - o.from)) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), arc = (o.to - o.from) / n * Math.PI / 180 * o.d;
      for (let j = 0; j <= R; j++) {
        const h = H[k * w + j], d = (o.d + (j / R - 0.8) * deep) * 1000, l = Math.max(0, k - 1), r = Math.min(n, k + 1), u = Math.max(0, j - 1), v = Math.min(R, j + 1);
        const along = (H[r * w + j] - H[l * w + j]) / ((r - l) * arc), out = (H[k * w + v] - H[k * w + u]) / ((v - u) / R * deep), nx = -out * c + along * s, nz = -out * s - along * c, q = 1 / Math.hypot(nx, 1, nz);
        // Valleys lie lower than what surrounds them: they get less of the sky.
        const around = (H[l * w + j] + H[r * w + j]) / 2 - h;
        pos.push(MIDDLE.x + c * d, SEA + h * 1000 - (j ? 24 * smooth(0.03, 0, h) : 30), MIDDLE.z + s * d); nrm.push(nx * q, q, nz * q); info.push(h, o.haze, a * 9, o.d); hollow.push(Math.min(1, Math.max(0, 1 - around * 26)));
      }
    }
    for (let k = 0; k < n; k++) for (let j = 0; j < R; j++) { const a = base + k * w + j; idx.push(a, a + 1, a + w, a + 1, a + w + 1, a + w); }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geometry.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3)); geometry.setAttribute('aInfo', new THREE.Float32BufferAttribute(info, 4)); geometry.setAttribute('aHollow', new THREE.Float32BufferAttribute(hollow, 1)); geometry.setIndex(idx);
  /** How much air lies before the foot and the summit; at night a little more. */
  const air = (k, dark) => [1 - k * (0.26 + 0.04 * dark), 1 - k * (0.84 - 0.12 * dark)], [low, up] = air(clear, (mood.sky.moon ?? 0) > 0 ? 1 : 0);
  const material = new THREE.ShaderMaterial({
    name: 'far mountain', side: THREE.DoubleSide,
    uniforms: { ...skyAtUniforms(mood), uAlpC: alpsUniforms().uAlpC, uAlpN: alpsUniforms().uAlpN, uRangeOn: alpsUniforms().uRangeOn, uNoise: { value: noise }, uAirLow: { value: low }, uAirHigh: { value: up }, uClear: { value: clear } },
    vertexShader: /* glsl */`
      attribute vec4 aInfo; attribute float aHollow; varying float vHollow; varying vec4 vInfo; varying vec3 vN, vTo, vAt;
      void main() {
        vInfo = aInfo; vHollow = aHollow; vAt = position * 0.001; vN = normal; vTo = position - cameraPosition;
        gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * vTo, 1.0);
        gl_Position.z = ${FAR_SLICE};
      }`,
    fragmentShader: /* glsl */`
      ${SKY_AT}
      precision highp sampler2DArray; uniform sampler2DArray uAlpC, uAlpN; uniform float uRangeOn;
      uniform sampler2D uNoise; uniform float uAirLow, uAirHigh, uClear;
      varying float vHollow; varying vec4 vInfo; varying vec3 vN, vTo, vAt;
      void main() {
        vec3 d = normalize(vTo), n = normalize(vN), c; float air, high = vInfo.x;
        float a = texture2D(uNoise, vec2(vInfo.z * 0.35, vInfo.w * 0.02)).r, b = texture2D(uNoise, vec2(vInfo.z * 1.3, vInfo.w * 0.05 + 0.4)).g;
        if (vInfo.y < 0.0) {
          // Snow down to 2.3 km, in tongues along the gullies far below that; dark cinder, then forest.
          float streak = (a - 0.5) * 1.5 + (b - 0.5) * 0.8, snow = smoothstep(-0.16, 0.2, high - 2.3 + streak - 1.1 * (0.78 - n.y));
          c = mix(vec3(0.03, 0.042, 0.034), vec3(0.115, 0.088, 0.082) * (0.75 + 0.5 * b), smoothstep(1.0, 1.75, high + 0.5 * (a - 0.5)));
          c = mix(c, vec3(0.82, 0.86, 0.93), snow);
          air = mix(uAirLow, uAirHigh, smoothstep(0.0, 2.3, high));
        } else {
          // Forest: stands of cedar and of broad trees, single crowns as grain, bare rock where it is steep and high.
          float stand = texture2D(uNoise, vAt.xz * 1.1).r, grain = texture2D(uNoise, vAt.xz * vec2(7.0) + vAt.y * 9.0).g, crowns = texture2D(uNoise, vAt.zx * 23.0 + vAt.y * 31.0).b, steep = 1.0 - n.y;
          // Walls and gullies of a photographed cliff, laid along the range in two sizes.
          vec2 on = vec2(vInfo.z / 9.0 * vInfo.w, -vAt.y); vec3 r1 = texture(uAlpN, vec3(on * 1.15 + stand * 0.12, 0.0)).rgb, r2 = texture(uAlpN, vec3(on.x * 3.7 + 0.3, on.y * 3.1, 0.0)).rgb, photo = texture(uAlpC, vec3(on * 2.1, 0.0)).rgb; vec2 e = ((r1.xy * 2.0 - 1.0) * 1.5 + (r2.xy * 2.0 - 1.0) * 0.9) * uRangeOn; vec3 way = normalize(vec3(-vTo.z, 0.0, vTo.x)); float gully = mix(0.8, (0.35 + 0.8 * r1.b) * (0.55 + 0.75 * r2.b), uRangeOn);
          n = normalize(n + way * e.x * 1.1 + vec3(0.0, e.y * 0.7, 0.0));
          vec2 rough = vec2(grain, crowns) - 0.5; n = normalize(n + vec3(rough.x, 0.0, rough.y) * 0.75);
          c = mix(vec3(0.017, 0.03, 0.018), vec3(0.045, 0.062, 0.024), smoothstep(0.35, 0.65, stand)) * (0.45 + 0.75 * grain + 0.45 * crowns);
          c = mix(c, vec3(0.1, 0.095, 0.085) * (0.6 + 0.8 * grain), smoothstep(0.3, 0.5, steep + 0.25 * (high - 0.55) + 0.3 * (grain - 0.5)) * 0.75);
          // The high ranges behind the city: pale walls above the forest, snow in their gullies and on their tops.
          if (vInfo.w > 5.6 && high > 0.55 && vAt.z > 2.0) {
            float layer = texture2D(uNoise, vec2(dot(vAt, vec3(0.17, 0.95, -0.25)) * 5.5 + stand * 0.3, 0.37)).r, wall = smoothstep(0.62, 0.95, high + 0.5 * steep + 0.35 * (grain - 0.5)); c = mix(c, mix(vec3(0.17, 0.165, 0.155), vec3(0.4, 0.385, 0.36), layer) * (0.6 + 0.8 * grain) * mix(1.0, 3.1 * photo.g, uRangeOn), wall);
            c = mix(c, vec3(0.78, 0.82, 0.9), smoothstep(-0.1, 0.16, high - 1.42 + 0.9 * (0.75 - vHollow) + 0.7 * (grain - 0.5) + 0.35 * (crowns - 0.5) - 0.5 * (steep - 0.4)));
          }
          c *= (0.4 + 0.6 * vHollow) * gully * 1.35;
          air = 1.0 - (1.0 - vInfo.y) * uClear * (0.62 + 0.5 * smoothstep(0.0, 0.35, high) + 0.12 * vHollow);
        }
        air = min(1.0, air + 0.16 * smoothstep(0.09, 0.0, high)); // the shore lies in the haze of the water
        // Up there the light of a low sun is stronger than down on the road.
        float sun = max(dot(n, uSunDir) + 0.04, 0.0) * 1.35;
        c *= uSunLight * sun + uSkyLight * 0.3183 * (0.55 + 0.45 * n.y);
        c = mix(c, skyAt(d), clamp(air, 0.0, 1.0)); if (uBank.x + uDeck.x > 0.0) { float gone = bankAlong(cameraPosition, vTo); c = mix(c, hazeColor(uFog, d) * bankTone, gone); }
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'mountain'; mesh.frustumCulled = false; mesh.renderOrder = 9; mesh.visible = clear > 0.02;
  return { mesh, /** @param {number} k how clear it is @param {number} dark 0..1 */ follow(k, dark) { const u = material.uniforms; [u.uAirLow.value, u.uAirHigh.value] = air(k, dark); u.uClear.value = k; }, dispose() { mesh.removeFromParent(); geometry.dispose(); material.dispose(); } };
}
