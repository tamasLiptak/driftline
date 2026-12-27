// The mountain village on screen (passVillage.js says what stands where): farmhouses under steep thatch, a bath house with steaming
// pools between rocks, paper lanterns, and across the road the terraces of rice whose water mirrors the sky.
import * as THREE from 'three';
import '../haze.js';
import { Steel } from '../port/build.js';
import { foliageMaterial } from '../foliage.js';
import { plantGeometry } from '../roadside.js';
import { rockMaterial } from '../ground.js';
import { scatter } from '../instances.js';
import { noise2, seeded } from '../noise.js';
import { wetMarks } from '../road.js';
import { HAZE_GLSL } from '../haze.js';
import { SKY_AT, skyAtUniforms } from './skyAt.js';
import { builtMaterial, FACE, OVER } from './surfaces.js';
import { lampLit } from './streetLamps.js';
import { boulder, rockGeometry } from './highlandBuild.js';
import { home, HOUSE_SKINS } from './village.js';
import { hamletPlan, RICE } from './passVillage.js';
import { reach } from './shore.js';

const PAPER = 6, THATCH = 8, BANK = 9, { stone: STONE, plain: PLAIN, glow: GLOW } = FACE;
const WOOD = [0.105, 0.066, 0.04], PALE = [0.44, 0.41, 0.35], STRAW = [0.215, 0.17, 0.11], ROCK = [0.24, 0.235, 0.215], GRASS = [0.075, 0.115, 0.03], EARTH = [0.1, 0.075, 0.045], CLOTH = [0.05, 0.075, 0.16];

/** A farmhouse with its gable toward +z: 10 x 14 m at size 1, three floors under the roof. y 0: its floor, base m down to the ground. */
function farmhouse(s, { size: k, seed, y, low }) {
  const rnd = seeded(seed), w = 4.5 * k, d = 6.2 * k, eave = 2.55 * k, ridge = 10.6 * k, W = w + 1.15 * k, D = d + 1.0 * k, t = 0.62 * k, base = low - y, tone = STRAW.map((v) => v * (0.85 + rnd() * 0.35)), wall = rnd() < 0.5 ? PALE : [0.2, 0.135, 0.085];
  s.box(-w - 0.5, base, -d - 0.5, w + 0.5, 0, d + 1.7, ROCK, STONE); s.box(-w, 0, -d, w, eave + 0.5, d, wall, STONE, { open: true }); s.box(-w - 0.1, 0.32, d, w + 0.1, 0.44, d + 1.35, WOOD, PLAIN);
  // The roof: thick, a little hollow, its edges cut straight.
  const N = 6, at = (i, out) => { const f = i / N, x = W * (1 - f) + 0.02, h = eave - 0.65 * k + (ridge - eave + 0.65 * k) * f - 0.45 * k * Math.sin(f * Math.PI); return out ? [x + t * 0.72, h + t * 0.5] : [x, h]; };
  for (const e of [-1, 1]) for (let i = 0; i < N; i++) {
    const [a, b] = at(i, true), [c, g] = at(i + 1, true), [p, q] = at(i, false), [u, v] = at(i + 1, false), over = Math.hypot(c - a, g - b), P = (x, h, z) => [e * x, h, z], face = (A, B, C, E, uv, skin = THATCH, col = tone) => (e > 0 ? s.quad(A, B, C, E, col, skin, uv) : s.quad(B, A, E, C, col, skin, uv && [uv[2], uv[3], uv[0], uv[1], uv[6], uv[7], uv[4], uv[5]]));
    face(P(a, b, D), P(a, b, -D), P(c, g, -D), P(c, g, D), [-D, i * over, D, i * over, D, (i + 1) * over, -D, (i + 1) * over]);
    face(P(p, q, -D), P(p, q, D), P(u, v, D), P(u, v, -D), null, PLAIN, tone.map((o) => o * 0.45));
    for (const f of [-1, 1]) { const Q = [P(p, q, f * D), P(a, b, f * D), P(c, g, f * D), P(u, v, f * D)]; if (e * f < 0) Q.reverse(); s.quad(...Q, tone.map((o) => o * 1.25), THATCH, [0, 50, t, 50, t, 50 + over, 0, 50 + over]); }
    if (!i) face(P(p, q, D), P(p, q, -D), P(a, b, -D), P(a, b, D), [0, 50, 2 * D, 50, 2 * D, 50 + t, 0, 50 + t], THATCH, tone.map((o) => o * 0.8));
  }
  s.tube([[0, ridge + t * 0.55, -D - 0.1], [0, ridge + t * 0.7, 0], [0, ridge + t * 0.55, D + 0.1]], 0.42 * k, tone.map((v) => v * 0.75), 9, THATCH);
  for (let z = -D + 0.9; z < D; z += 1.55 * k) for (const e of [-1, 1]) s.beam([e * 0.75 * k, ridge - 0.45 * k, z], [-e * 0.42 * k, ridge + 1.2 * k, z], 0.12, 0.12, WOOD, PLAIN);
  // Gables: boards and plaster between timbers, a row of paper windows on each floor.
  const half = (h) => { const f = (h - eave + 0.65 * k) / (ridge - eave + 0.65 * k); return W * (1 - f) - 0.1; };
  for (const f of [1, -1]) {
    const z = f * (d + 0.02), quad = (x0, y0, x1, y1, x2, y2, x3, y3, c, skin, uv, out = 0) => { const q = [[x0, y0, z + f * out], [x1, y1, z + f * out], [x2, y2, z + f * out], [x3, y3, z + f * out]]; if (f < 0) q.reverse(); s.quad(...q, c, skin, uv); };
    const L = [eave + 0.3, 4.9 * k, 7.3 * k, ridge - 0.35]; for (let i = 0; i < 3; i++) { const a = half(L[i]), b = half(L[i + 1]); quad(-a, L[i], a, L[i], b, L[i + 1], -b, L[i + 1], i % 2 ? wall.map((v) => v * 0.85) : [0.16, 0.105, 0.065], STONE); s.box(-a - 0.1, L[i] - 0.13, Math.min(z, z + f * 0.2), a + 0.1, L[i] + 0.13, Math.max(z, z + f * 0.2), WOOD, PLAIN); for (let x = -a + 0.6; x < a - 0.3; x += 1.25 * k) if (Math.abs(x) < b + 0.2) s.box(x - 0.06, L[i], Math.min(z, z + f * 0.12), x + 0.06, L[i + 1], Math.max(z, z + f * 0.12), WOOD, PLAIN); }
    const pane = (x, y0, wide, high, chance) => { const on = rnd() < chance ? 0.7 + rnd() * 0.8 : 0; quad(x - wide / 2, y0, x + wide / 2, y0, x + wide / 2, y0 + high, x - wide / 2, y0 + high, [on, on * 0.66, on * 0.32], PAPER, [0, 0, wide, 0, wide, high, 0, high], 0.14); for (const e of [-1, 1]) s.box(x + e * wide / 2 - 0.05, y0 - 0.08, Math.min(z, z + f * 0.2), x + e * wide / 2 + 0.05, y0 + high + 0.08, Math.max(z, z + f * 0.2), WOOD, PLAIN); };
    for (let x = -w + 1.15 * k; x < w; x += 2.25 * k) pane(x, 0.5, 1.85 * k, 1.85 * k, f > 0 ? 0.85 : 0.4); for (const x of [-1.9, 0, 1.9]) pane(x * k, 3.35 * k, 1.35 * k, 1.05 * k, f > 0 ? 0.8 : 0.4); for (const x of [-0.8, 0.8]) pane(x * k, 5.5 * k, 1.1 * k, 1.0 * k, f > 0 ? 0.7 : 0.4); pane(0, 7.8 * k, 0.7 * k, 0.8 * k, 0.5);
    for (const e of [-1, 1]) s.box(e * w - 0.14, 0, Math.min(z, z + f * 0.14), e * w + 0.14, eave + 0.4, Math.max(z, z + f * 0.14), WOOD, PLAIN);
  }
  // A small roof over the veranda, wood stacked along the wall, tubs, washing or persimmons on a pole.
  s.quad([-w - 0.3, 2.35 * k, d + 1.65], [w + 0.3, 2.35 * k, d + 1.65], [w + 0.3, 2.95 * k, d], [-w - 0.3, 2.95 * k, d], [0.14, 0.115, 0.085], THATCH, [0, 50, 2 * w, 50, 2 * w, 51.6, 0, 51.6]); for (const x of [-w, -w / 3, w / 3, w]) s.box(x - 0.08, 0, d + 1.35, x + 0.08, 2.4 * k, d + 1.5, WOOD, PLAIN);
  for (let i = 0; i < 26; i++) { const c = 0.13 + rnd() * 0.16; s.tube([[w + 0.02, 0.18 + Math.floor(i / 9) * 0.25, -d + 0.8 + (i % 9) * 0.27], [w + 0.7, 0.18 + Math.floor(i / 9) * 0.25, -d + 0.8 + (i % 9) * 0.27]], 0.125, [c * 1.3, c, c * 0.66], 6, PLAIN); s.block(w + 0.71, 0.1 + Math.floor(i / 9) * 0.25, -d + 0.8 + (i % 9) * 0.27, 0.02, 0.16, 0.16, [0.4, 0.29, 0.17], PLAIN); }
  s.beam([-w + 0.3, 2.05 * k, d + 1.2], [w - 0.3, 2.05 * k, d + 1.2], 0.05, 0.05, [0.3, 0.32, 0.16], PLAIN); for (let x = -w + 0.7; x < w - 0.4; x += 0.42) if (rnd() < 0.7) for (let j = 0; j < 4; j++) s.block(x, 1.86 * k - j * 0.17, d + 1.2, 0.12, 0.12, 0.12, [0.62, 0.17, 0.025], PLAIN);
  if (rnd() < 0.8) s.tube([[-w - 1, base * 0.4, d * 0.4], [-w - 1, 0.55, d * 0.4]], [0.45, 0.5], [0.2, 0.135, 0.08], 10, PLAIN);
}

/** A lantern of paper on a post, `high` m over the ground. */
function lantern(s, glows, { x, y, z, high }) {
  s.box(x - 0.07, y - 0.4, z - 0.07, x + 0.07, y + high - 0.3, z + 0.07, WOOD, PLAIN); s.box(x - 0.2, y + high - 0.32, z - 0.2, x + 0.2, y + high - 0.27, z + 0.2, WOOD, PLAIN); s.box(x - 0.15, y + high - 0.27, z - 0.15, x + 0.15, y + high + 0.16, z + 0.15, [2.3, 1.35, 0.58], GLOW);
  for (const a of [-1, 1]) for (const b of [-1, 1]) s.box(x + a * 0.16 - 0.02, y + high - 0.27, z + b * 0.16 - 0.02, x + a * 0.16 + 0.02, y + high + 0.18, z + b * 0.16 + 0.02, WOOD, PLAIN);
  const t = y + high + 0.17, e = 0.36; for (const [p, q, r, u] of [[-1, 1, 1, 1], [1, 1, 1, -1], [1, -1, -1, -1], [-1, -1, -1, 1]]) s.quad([x + p * e, t, z + q * e], [x + r * e, t, z + u * e], [x, t + 0.3, z], [x, t + 0.3, z], WOOD, PLAIN); s.quad([x - e, t, z - e], [x + e, t, z - e], [x + e, t, z + e], [x - e, t, z + e], WOOD, PLAIN);
  glows.push({ x, y: y + high, z, color: [1.0, 0.58, 0.25], size: 0.75, lamp: true });
}

/** Water that lies still: of the terraces and of the hot spring. aField: x, y m along and across, kind (0 water, 1 green rice, 2 ripe, 3 hot spring), seed. */
function waterMaterial(mood, noise, time, on) {
  return new THREE.ShaderMaterial({
    name: 'rice water', fog: true, uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...skyAtUniforms(mood), uTime: time, uNoise: { value: noise }, uRain: { value: 0 }, uWetMarks: wetMarks, uOn: on },
    vertexShader: /* glsl */`
      #include <fog_pars_vertex>
      attribute vec4 aField; varying vec4 vField; varying vec3 vAt;
      void main() { vField = aField; vAt = position; vec4 mvPosition = viewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */`
      #include <common>
      #include <fog_pars_fragment>
      ${SKY_AT.replace(HAZE_GLSL, '')}
      uniform sampler2D uNoise; uniform float uTime, uRain, uWetMarks, uOn; varying vec4 vField; varying vec3 vAt;
      void main() {
        vec3 to = vAt - cameraPosition; float far = length(to), calm = 1.0 / (1.0 + far * 0.02); to /= far; float hot = step(2.5, vField.z), kind = vField.z;
        vec2 p = vAt.xz, a = texture2D(uNoise, p * 0.043 + uTime * vec2(0.0026, 0.0017)).rg, b = texture2D(uNoise, p.yx * 0.31 - uTime * vec2(0.012, 0.008)).rg;
        vec2 tilt = (a - 0.5) * 0.022 + (b - 0.5) * calm * (0.03 + 0.26 * uRain + 0.12 * hot);
        vec3 N = normalize(vec3(tilt.x, 1.0, tilt.y)), R = reflect(to, N); R.y = abs(R.y) + 1e-4; float F = clamp((0.04 + 0.96 * pow(1.0 - max(dot(-to, N), 0.0), 5.0)) * 1.3, 0.0, 0.95);
        vec3 light = uSkyLight * 0.5 + uSunLight * max(uSunDir.y, 0.0), mud = mix(vec3(0.05, 0.04, 0.024), vec3(0.085, 0.066, 0.038), a.r), body = mix(mud, vec3(0.09, 0.3, 0.29), hot) * light + hot * uOn * vec3(0.10, 0.085, 0.045);
        vec3 col = mix(body, skyAt(R), F * (1.0 - 0.45 * hot)) + uSunLight * pow(max(dot(R, uSunDir), 0.0), 900.0) * 7.0 * (1.0 - uRain);
        if (uRain > 0.0) { vec2 cell = floor(p * 1.7), f = fract(p * 1.7) - 0.5; float h = fract(sin(dot(cell, vec2(12.99, 78.23))) * 43758.5), age = fract(uTime * 1.3 + h); col += smoothstep(0.05, 0.0, abs(length(f) - age * 0.45)) * (1.0 - age) * step(h, uRain) * calm * 0.15 * uSkyLight; }
        // Rice in rows: looked at flat one sees ever more of it. Young shoots in the water, thick and green, or ripe and yellow.
        if (hot < 0.5) {
          vec2 m = vField.xy, w = fwidth(m) + 1e-4; float seed = vField.w, grow = kind < 0.5 ? 0.16 + 0.12 * seed : 16.0, wild = texture2D(uNoise, p * 0.11).r, fine = texture2D(uNoise, p * vec2(1.7, 1.3)).g;
          vec2 q = abs(fract(m / vec2(0.3, 0.3) + (fine - 0.5) * 0.35) - 0.5); float dots = smoothstep(0.24, 0.1, length(q)), near = 1.0 - smoothstep(0.35, 0.9, max(w.x, w.y) / 0.3), rows = 0.75 + 0.5 * smoothstep(0.1, 0.4, abs(fract(m.y / 0.3) - 0.5));
          float cover = 1.0 - exp(-grow * (0.6 + 0.8 * wild) * (0.12 + 0.05 / max(-to.y, 0.03))); cover = mix(cover, clamp(cover * dots * 3.2, 0.0, 1.0), near * step(kind, 0.5));
          vec3 leaf = kind < 0.5 ? vec3(0.075, 0.155, 0.024) : kind < 1.5 ? mix(vec3(0.05, 0.125, 0.018), vec3(0.1, 0.17, 0.03), wild) : mix(vec3(0.155, 0.115, 0.035), vec3(0.23, 0.165, 0.055), wild); leaf *= (0.62 + 0.75 * fine) * mix(1.0, rows, near * 0.6);
          float back = pow(max(dot(to, uSunDir), 0.0), 3.0); col = mix(col, leaf * (uSkyLight * 0.62 + uSunLight * (0.3 + 0.7 * max(uSunDir.y, 0.0) + 0.9 * back)), cover); F *= 1.0 - cover;
        }
        gl_FragColor = vec4(col, 1.0 + uWetMarks * F);
        #include <fog_fragment>
      }` });
}
/** Steam: soft puffs that rise, spread and are gone. */
function steamOf(places, mood, noise, time, on) {
  const corner = [], from = [], idx = []; places.forEach(([x, y, z, size, high], i) => { const seed = (i * 0.618) % 1; [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, b]) => { corner.push(a, b, high); from.push(x, y, z, size + seed * 0.999); }); const v = i * 4; idx.push(v, v + 1, v + 2, v, v + 2, v + 3); });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(corner, 3)); g.setAttribute('aFrom', new THREE.Float32BufferAttribute(from, 4)); g.setIndex(idx);
  const m = new THREE.ShaderMaterial({ name: 'steam', ...OVER, side: THREE.DoubleSide, uniforms: { ...skyAtUniforms(mood), uNoise: { value: noise }, uTime: time, uOn: on, uMuch: { value: 1 }, uWind: { value: 0.1 } },
    vertexShader: /* glsl */`attribute vec4 aFrom; uniform float uTime, uMuch, uWind; varying vec3 vC; varying float vA; varying vec3 vAt;
      void main() { float s = fract(aFrom.w), size = floor(aFrom.w), t = fract(uTime / 3600.0 * floor(420.0 + 260.0 * s) + s * 7.0), high = position.z; vec3 c = aFrom.xyz; c.y += high * t; c.xz += vec2(sin(s * 40.0 + t * 3.0), cos(s * 71.0 + t * 2.4)) * (0.5 + t) + vec2(0.86, 0.5) * uWind * 9.0 * t * t; size *= 0.55 + 0.95 * t;
        vec3 right = vec3(viewMatrix[0].x, viewMatrix[1].x, viewMatrix[2].x), top = vec3(viewMatrix[0].y, viewMatrix[1].y, viewMatrix[2].y); vAt = c + (right * position.x + top * position.y) * size; vC = vec3(position.xy, s * 17.0 + t * 0.4);
        vA = uMuch * smoothstep(0.0, 0.15, t) * smoothstep(1.0, 0.35, t) * smoothstep(2.0, 9.0, distance(c, cameraPosition)) * smoothstep(560.0, 380.0, distance(c, cameraPosition)); gl_Position = vA > 0.004 ? projectionMatrix * viewMatrix * vec4(vAt, 1.0) : vec4(0.0, 0.0, 2.0, 1.0); }`,
    fragmentShader: `#include <common>
      ${SKY_AT}
      uniform sampler2D uNoise; uniform float uOn; varying vec3 vC; varying float vA; varying vec3 vAt;
      void main() { vec2 q = vC.xy; float r = dot(q, q); if (r > 1.0) discard; float n = texture2D(uNoise, q * 0.16 + vC.z).r * 0.6 + texture2D(uNoise, q * 0.42 - vC.z).g * 0.4, a = smoothstep(1.0, 0.0, r) * smoothstep(0.3, 0.72, n + 0.2 * (1.0 - r));
        vec3 to = normalize(vAt - cameraPosition); vec3 col = uSkyLight * 0.3 + uSunLight * (0.3 + 0.8 * pow(max(dot(to, uSunDir), 0.0), 5.0)) + uOn * vec3(0.075, 0.052, 0.032); gl_FragColor = vec4(col, a * vA * 0.42); }` });
  const mesh = new THREE.Mesh(g, m); mesh.name = 'steam'; mesh.frustumCulled = false; mesh.renderOrder = 8; return mesh;
}

/**
 * @param {THREE.Group} group @param {object} track contract Track @param {object} land createLand()
 * @param {{ map: object, noise: THREE.Texture, on: { value: number }, mood: object, time: { value: number }, share?: number, cast?: boolean }} look
 * @returns {{ root, glows: object[], follow(), update(focus), dispose() }}
 */
export function createPassVillage(group, track, land, { map, noise, on, mood, time, share = 1, cast = false }) {
  const root = new THREE.Group(), trash = [], keep = (x) => { trash.push(x); return x; }, glows = [], plan = hamletPlan(track, land), fields = [], pieces = []; root.name = 'pass village'; group.add(root);
  if (!plan) return { root, glows, follow() {}, update() {}, dispose() { root.removeFromParent(); } };
  const { v } = plan, rnd = seeded(751), at = {};
  const mat = keep(builtMaterial({ map, noise, on, key: '-hamlet', light: 'irradiance += uOn * vec3(1.0, 0.6, 0.28) * 0.03;', more: `${HOUSE_SKINS}
      else if (skin == 8) {
        // Thatch: layers of straw, combed downward, moss where water stays. v from 50 on: the cut edges, stalk beside stalk.
        float cut = step(49.0, vM.y); vec2 px = max(fwidth(vM), vec2(1e-3)); float comb = texture2D(uNoise, vec2(vM.x * 2.9, vM.y * 0.21)).r * 0.6 + texture2D(uNoise, vec2(vM.x * 0.9, vM.y * 0.09)).a * 0.4, broad = texture2D(uNoise, vM * vec2(0.07, 0.11) + 0.3).g, layer = fract(vM.y / 0.85 + (comb - 0.5) * 0.7 + broad * 0.5), soft = 1.0 - smoothstep(0.2, 0.7, px.y / 0.62);
        diffuseColor.rgb *= (0.55 + 0.9 * comb) * mix(1.0, 0.86 + 0.2 * smoothstep(0.0, 0.5, layer), soft * (1.0 - cut)) * (0.8 + 0.4 * broad);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.05, 0.068, 0.02) * (0.6 + 0.8 * comb), (1.0 - cut) * smoothstep(0.42, 0.95, broad * 0.75 + 0.35 * comb + 0.18 * texture2D(uNoise, vM * 0.37).b) * 0.75); diffuseColor.rgb *= 1.0 - 0.35 * uWet;
      } else if (skin == 9) {
        // A bank of grass: tufts, bare earth where it is steep.
        vec4 g1 = texture2D(uNoise, vec2(vAt.x + vAt.z, vAt.y * 0.7) * 0.31), g2 = texture2D(uNoise, vAt.xz * 1.9 + vAt.y); diffuseColor.rgb *= (0.5 + 0.9 * g2.g) * (0.7 + 0.6 * g1.r); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.085, 0.062, 0.036), 0.6 * smoothstep(0.55, 0.72, g1.b) * (1.0 - bA.y)); diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.7, 1.25, 0.7), smoothstep(0.45, 0.65, g1.a) * 0.6);
      }` }));
  const mid = track.pointAt(v.road.base + 5880, {}), show = (g, m, far, order = -2, shadow = cast) => { const mesh = new THREE.Mesh(keep(g), m); mesh.castShadow = shadow; mesh.receiveShadow = true; mesh.renderOrder = order; root.add(mesh); pieces.push({ mesh, far }); return mesh; };

  // ---- houses, lanterns, the bath
  {
    const s = new Steel(); for (const h of plan.homes) s.place(h.x, h.y, h.z, h.yaw, (t) => farmhouse(t, h)); for (const h of plan.tiled) s.place(h.x, h.y, h.z, h.yaw, (t) => home(t, h));
    const bath = plan.tiled[0]; s.place(bath.x, bath.y, bath.z, bath.yaw, (t) => {
      // Cloth in the door, a row of red lanterns under the eaves, a stair down to the pools.
      const d = bath.deep / 2; for (let i = 0; i < 5; i++) t.box(-1.75 + i * 0.7, 1.35, d + 1.62, -1.1 + i * 0.7, 2.35, d + 1.65, CLOTH, PLAIN); for (let x = -7; x <= 7; x += 1.75) { t.tube([[x, 2.0, d + 1.75], [x, 2.08, d + 1.75], [x, 2.25, d + 1.75], [x, 2.42, d + 1.75], [x, 2.5, d + 1.75]], [0.08, 0.17, 0.21, 0.17, 0.08], [2.4, 0.5, 0.14], 9, GLOW); }
      for (let i = 0; i < 5; i++) t.box(-2.2, -0.34 * (i + 1) - 0.4, d + 1.6 + i * 0.42, 2.2, -0.34 * i, d + 2.05 + i * 0.42, ROCK, STONE);
    });
    { const p = Math.sin(bath.yaw), q = Math.cos(bath.yaw); for (const x of [-5, 0, 5]) glows.push({ x: bath.x + q * x + p * 6.6, y: bath.y + 2.2, z: bath.z - p * x + q * 6.6, color: [1.0, 0.3, 0.1], size: 0.7, lamp: true }); }
    for (const o of plan.lanterns) lantern(s, glows, o);
    // Fences of bamboo behind the pools and a roof on four posts over the largest one.
    const tall = plan.pools[2]; s.place(tall.x, tall.y, tall.z, tall.yaw, (t) => { const a = 4.3, b = 3.6, h = 2.7; for (const x of [-a + 0.4, a - 0.4]) for (const z of [-b + 0.4, b - 0.4]) t.box(x - 0.1, -2.2, z - 0.1, x + 0.1, h, z + 0.1, WOOD, PLAIN); const A = [-a, h, b], B = [a, h, b], C = [a, h, -b], D = [-a, h, -b], L = [-1.2, h + 2.1, 0], R = [1.2, h + 2.1, 0], c = [0.17, 0.135, 0.09]; t.quad(A, B, R, L, c, THATCH, [-a, 0, a, 0, 1.2, 4, -1.2, 4]); t.quad(C, D, L, R, c, THATCH, [-a, 0, a, 0, 1.2, 4, -1.2, 4]); t.quad(B, C, R, R, c, THATCH, [-b, 0, b, 0, 0, 4, 0, 4]); t.quad(D, A, L, L, c, THATCH, [-b, 0, b, 0, 0, 4, 0, 4]); t.quad(D, C, B, A, WOOD, PLAIN); });
    for (const [a, b] of [[[-43.5, 31], [-38, 42]], [[-8, 40], [-3.5, 30]], [[-44, 20], [-43.5, 31]]]) { const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.13); for (let i = 0; i < n; i++) { const [x, z] = v.spot(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n), y = land.heightAt(x, z), c = 0.85 + rnd() * 0.35; s.box(x - 0.055, y - 0.3, z - 0.055, x + 0.055, y + 1.75, z + 0.055, [0.24 * c, 0.2 * c, 0.095 * c], PLAIN); } }
    // Beds of vegetables: rows of dark earth, a frame of boards.
    for (const o of plan.beds) s.place(o.x, o.y, o.z, o.yaw, (t) => { const h = (x, z) => { const c = Math.cos(o.yaw), n = Math.sin(o.yaw); return land.heightAt(o.x + x * c + z * n, o.z - x * n + z * c) - o.y; }; for (let z = -o.b + 0.4; z < o.b; z += 0.85) for (let x = -o.a; x < o.a - 0.1; x += o.a / 2) { const e = x + o.a / 2, a = h(x, z), b = h(e, z); t.quad([x, a - 0.1, z + 0.36], [e, b - 0.1, z + 0.36], [e, b + 0.24, z + 0.1], [x, a + 0.24, z + 0.1], EARTH, BANK); t.quad([e, b - 0.1, z - 0.36], [x, a - 0.1, z - 0.36], [x, a + 0.24, z - 0.1], [e, b + 0.24, z - 0.1], EARTH, BANK); t.quad([x, a + 0.24, z + 0.1], [e, b + 0.24, z + 0.1], [e, b + 0.24, z - 0.1], [x, a + 0.24, z - 0.1], EARTH, BANK); } });
    // The lane of flat stones between the houses.
    let last = null; for (let q = -112; q <= 40; q += 2) { const l = 38 + 1.5 * Math.sin(q), a = v.spot(q, l - 1.2), b = v.spot(q, l + 1.2), row = [[a[0], land.heightAt(...a) + 0.12, a[1]], [b[0], land.heightAt(...b) + 0.12, b[1]]]; if (last) s.quad(last[0], row[0], row[1], last[1], [0.19, 0.185, 0.17], STONE); last = row; }
    // Smoke of the hearths comes with the steam below.
    show(s.geometry(), mat, 1700);
  }
  const rocks = { pos: [], col: [], idx: [] }, water = { pos: [], field: [], idx: [] }, puffs = [];
  for (const o of plan.pools) {
    const c = Math.cos(o.yaw), n = Math.sin(o.yaw), P = (x, z) => [o.x + x * c + z * n, o.z - x * n + z * c], k = water.pos.length / 3, N = 26; water.pos.push(o.x, o.y, o.z); water.field.push(0, 0, 3, 0);
    for (let i = 0; i < N; i++) { const a = i / N * 6.283, w = 1 + 0.12 * Math.sin(a * 3 + o.a), [x, z] = P(Math.cos(a) * o.a * w, Math.sin(a) * o.b * w); water.pos.push(x, o.y, z); water.field.push(0, 0, 3, 0); water.idx.push(k, k + 1 + (i + 1) % N, k + 1 + i); }
    for (let i = 0; i < 24; i++) { const a = (i + rnd() * 0.5) / 24 * 6.283, w = 1.04 + 0.12 * Math.sin(a * 3 + o.a), r = 0.5 + rnd() * 0.55, [x, z] = P(Math.cos(a) * (o.a * w + 0.2), Math.sin(a) * (o.b * w + 0.2)); boulder(rocks.pos, rocks.col, rocks.idx, x, o.y - 0.12 + rnd() * 0.2, z, r, 0.55 + rnd() * 0.35); const [x2, z2] = P(Math.cos(a) * (o.a * w + 0.9), Math.sin(a) * (o.b * w + 0.9)); boulder(rocks.pos, rocks.col, rocks.idx, x2, o.y - 0.95, z2, 0.75 + rnd() * 0.5, 0.5 + rnd() * 0.3); }
    for (let i = 0; i < Math.round(o.a * 2.6 * Math.min(1.2, share + 0.3)); i++) { const a = rnd() * 6.283, r = Math.sqrt(rnd()) * 0.85, [x, z] = P(Math.cos(a) * o.a * r, Math.sin(a) * o.b * r); puffs.push([x, o.y + 0.4, z, 2 + Math.floor(rnd() * 2), 6 + rnd() * 5]); }
  }
  for (const h of [plan.homes[1], plan.homes[4], plan.homes[8], plan.homes[5]]) for (let i = 0; i < 4; i++) puffs.push([h.x, h.y + 10.7 * h.size, h.z, 1, 6 + i]);
  for (let i = 0; i < 70; i++) { const [x, z] = v.spot(-112 + rnd() * 150, 12 + rnd() * 76), r = 0.25 + rnd() ** 3 * 0.9; if (plan.homes.every((h) => Math.hypot(h.x - x, h.z - z) > 11) && plan.tiled.every((h) => Math.hypot(h.x - x, h.z - z) > 10)) boulder(rocks.pos, rocks.col, rocks.idx, x, land.heightAt(x, z) + r * 0.15, z, r, 0.55 + rnd() * 0.3); }
  show(rockGeometry(rocks.pos, rocks.col, rocks.idx), keep(lampLit(rockMaterial(noise), map)), 700);

  // ---- terraces
  const tufts = [], stalks = [], racks = [];
  {
    const s = new Steel(), P = (q, r, y) => { const [x, z] = v.spot(q, -r); return [x, y, z]; };
    for (const { level: y, cells, stone } of plan.strips) cells.forEach((c, i) => {
      const { s0, s1, a: [a0, a1], b: [b0, b1], field } = c, RIM = 0.62, up = y + 0.26, wall = y - RICE.step - 1.1, next = cells[i + 1], first = !cells[i - 1] || cells[i - 1].s1 !== s0, last = !next || next.s0 !== s1;
      // Outer wall, the bund on it, the bank down to the water; at the inner side a strip of grass under the wall above.
      const skin = stone ? STONE : BANK, col = stone ? [0.25, 0.245, 0.215] : GRASS; s.quad(P(s0, a1 + 0.22, wall), P(s1, b1 + 0.22, wall), P(s1, b1, up - 0.05), P(s0, a1, up - 0.05), col, skin); s.quad(P(s0, a1, up - 0.05), P(s1, b1, up - 0.05), P(s1, b1 - RIM * 0.7, up), P(s0, a1 - RIM * 0.7, up), GRASS, BANK); s.quad(P(s0, a1 - RIM * 0.7, up), P(s1, b1 - RIM * 0.7, up), P(s1, b1 - RIM - 0.2, y - 0.05), P(s0, a1 - RIM - 0.2, y - 0.05), EARTH, BANK);
      const in0 = Math.min(a0 + 0.6, a1 - 0.3), in1 = Math.min(b0 + 0.6, b1 - 0.3); s.quad(P(s0, in0, y - 0.04), P(s1, in1, y - 0.04), P(s1, Math.max(0, b0 - 0.3), y + 0.3), P(s0, Math.max(0, a0 - 0.3), y + 0.3), GRASS, BANK);
      for (const [end, q, r0, r1] of [[first, s0, a0, a1], [last, s1, b0, b1]]) if (end) { const Q = [P(q, r0, wall), P(q, r1 + 0.2, wall), P(q, r1, up), P(q, r0, up)]; if (q === s1) Q.reverse(); s.quad(...Q, GRASS, BANK); }
      // Between two fields a low bund.
      if (first || last || next.field !== field) { const q = first ? s0 : s1, r0 = first ? a0 : b0, r1 = first ? a1 : b1, h = up - 0.04; if (r1 - r0 > 0.7) { s.quad(P(q - 0.45, r0, y - 0.05), P(q - 0.45, r1, y - 0.05), P(q - 0.2, r1, h), P(q - 0.2, r0, h), GRASS, BANK); s.quad(P(q - 0.2, r0, h), P(q - 0.2, r1, h), P(q + 0.2, r1, h), P(q + 0.2, r0, h), GRASS, BANK); s.quad(P(q + 0.2, r0, h), P(q + 0.2, r1, h), P(q + 0.45, r1, y - 0.05), P(q + 0.45, r0, y - 0.05), GRASS, BANK); } }
      const o0 = a1 - RIM, o1 = b1 - RIM; if (o0 - in0 > 0.1 || o1 - in1 > 0.1) { const k = water.pos.length / 3, h = y + 0.02 + field.y; for (const [q, r] of [[s0, in0], [s1, in1], [s1, Math.max(in1, o1)], [s0, Math.max(in0, o0)]]) { water.pos.push(...P(q, r, h)); water.field.push(q, r, field.kind, field.seed); } water.idx.push(k, k + 2, k + 1, k, k + 3, k + 2); }
      const steps = (s1 - s0) * 1.15 * share; for (let j = 0; j < steps; j++) { const f = rnd(), q = s0 + (s1 - s0) * f, r = a1 + (b1 - a1) * f - RIM * rnd() * 0.8, p = P(q, r, up - 0.08), g = 0.7 + rnd() * 0.5; if (p[1] > land.heightAt(p[0], p[2]) - 0.1) tufts.push({ x: p[0], y: p[1], z: p[2], k: 0.35 + rnd() * 0.45, c: [1.1 * g, 1.3 * g, 0.55 * g] }); }
      // Small lights along the bunds, lit when it gets dark.
      if (i % 2 === 0) { const p = P(s0 + 1, a1 - 0.2, up); s.box(p[0] - 0.08, p[1] - 0.1, p[2] - 0.08, p[0] + 0.08, p[1] + 0.24, p[2] + 0.08, [1.9, 1.05, 0.4], GLOW); glows.push({ x: p[0], y: p[1] + 0.3, z: p[2], color: [1.0, 0.56, 0.22], size: 0.42, lamp: true }); }
      if (field.kind) { const wide = Math.max(o0 - in0, o1 - in1), n = (s1 - s0) * wide * 1.25 * share; for (let j = 0; j < n; j++) { const f = rnd(), e = rnd(), q = s0 + (s1 - s0) * f, i0 = in0 + (in1 - in0) * f, o = o0 + (o1 - o0) * f; if (o - i0 < 0.8) continue; const p = P(q, Math.min(o - 0.15, i0 + 0.3 + Math.floor((o - i0 - 0.4) * e / 0.5) * 0.5), y), g = 0.8 + rnd() * 0.4; stalks.push({ x: p[0], y: p[1], z: p[2], k: 0.44 + rnd() * 0.16, c: field.kind === 1 ? [0.95 * g, 1.6 * g, 0.45 * g] : [1.5 * g, 1.1 * g, 0.5 * g] }); } if (field.kind === 2 && i % 3 === 1 && wide > 3.4) racks.push([(s0 + s1) / 2, (in0 + o0) / 2, y]); }
    });
    // Sheaves of rice hung over poles to dry.
    for (const [q, r, y] of racks) { const [x, z] = v.spot(q, -r); s.place(x, y, z, Math.atan2(v.tx, v.tz) + (rnd() - 0.5) * 0.3, (t) => { for (const e of [-1.6, 0, 1.6]) for (const f of [-1, 1]) t.beam([f * 0.45, -0.2, e], [-f * 0.08, 1.55, e], 0.06, 0.06, WOOD, PLAIN); t.beam([0, 1.4, -2], [0, 1.4, 2], 0.07, 0.07, WOOD, PLAIN); for (let e = -1.85; e < 1.9; e += 0.24) for (const f of [-1, 1]) { const c = 0.85 + rnd() * 0.3; t.quad([f * 0.42, 0.5, e + f * 0.13], [f * 0.42, 0.5, e - f * 0.13], [0, 1.5, e - f * 0.09], [0, 1.5, e + f * 0.09], [0.3 * c, 0.205 * c, 0.08 * c], THATCH, [e, 50, e + 0.26, 50, e + 0.24, 51, e, 51]); } }); }
    show(s.geometry(), mat, 1700);
  }
  {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(water.pos, 3)); g.setAttribute('aField', new THREE.Float32BufferAttribute(water.field, 4)); g.setIndex(water.idx); g.computeBoundingSphere();
    const mesh = show(g, keep(waterMaterial(mood, noise, time, on)), 1900, 5, false); mesh.receiveShadow = false; mesh.name = 'rice water';
  }
  // ---- grass on the bunds, rice, grass and flowers between the houses
  {
    const leaf = keep(foliageMaterial({ leaf: [0.92, 1.0, 0.8], through: 0.6 })), m = new THREE.Matrix4(), q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(), z = new THREE.Vector3();
    for (let i = 0; i < 2600 * share; i++) { const a = -120 + rnd() * 164, l = 9.2 + rnd() * 84, [x, w] = v.spot(a, l); if (plan.homes.some((h) => Math.hypot(h.x - x, h.z - w) < 7.4) || plan.tiled.some((h) => Math.hypot(h.x - x, h.z - w) < h.w * 0.62) || plan.pools.some((h) => Math.hypot(h.x - x, h.z - w) < h.a + 1.6) || Math.abs(l - 38) < 2.6 || land.roadNear(x, w) < 9 || noise2(x * 0.09, w * 0.09, 0, 757) < 0.4) continue; const g = 0.7 + rnd() * 0.5; tufts.push({ x, y: land.heightAt(x, w) - 0.04, z: w, k: 0.45 + rnd() * 0.6, c: [1.1 * g, 1.25 * g, 0.6 * g] }); }
    for (let i = 0; i < 1500 * share; i++) { const [x, w] = v.spot(-112 + rnd() * 224, -(8.6 + rnd() * 9)); if (land.roadNear(x, w) < 8.4) continue; const g = 0.7 + rnd() * 0.5, y = land.heightAt(x, w), [s, l] = v.local(x, w); if (-l > RICE.near && s > RICE.from && s < RICE.to) continue; tufts.push({ x, y: y - 0.04, z: w, k: 0.4 + rnd() * 0.5, c: rnd() < 0.3 ? [1.6 * g, 1.3 * g, 0.6 * g] : [1.1 * g, 1.3 * g, 0.55 * g] }); }
    for (const o of plan.beds) { const c = Math.cos(o.yaw), n = Math.sin(o.yaw); let row = 0; for (let z = -o.b + 0.4; z < o.b; z += 0.85, row++) for (let x = -o.a + 0.2; x < o.a; x += 0.42) { const X = o.x + x * c + z * n, Z = o.z - x * n + z * c, g = 0.8 + rnd() * 0.4; stalks.push({ x: X, y: land.heightAt(X, Z) + 0.2, z: Z, k: 0.38 + (row % 3) * 0.12, c: [[0.7 * g, 1.5 * g, 0.5 * g], [1.0 * g, 1.6 * g, 0.9 * g], [1.2 * g, 1.0 * g, 0.5 * g]][row % 3] }); } }
    const put = (list, shapes, hideAt) => { const all = list.map((o) => ({ m: m.compose(p.set(o.x, o.y, o.z), q.setFromAxisAngle(Y, rnd() * 6.283), z.set(o.k, o.k, o.k)).clone(), color: new THREE.Color(...o.c) })); shapes.forEach((g, i) => { const own = all.filter((_, j) => j % shapes.length === i); if (own.length) fields.push(scatter(root, [{ geometry: keep(g), material: leaf }], own, { cell: 60, cast: false, hideAt })); }); };
    put(tufts, [plantGeometry('grass', { w: 1.25, h: 0.75, cards: 5, lean: 0.35, seed: 51 }), plantGeometry('grass', { w: 1.0, h: 0.6, cards: 4, out: 0.4, seed: 52 })], 125); put(stalks, [plantGeometry('grass', { w: 1.15, h: 0.95, cards: 4, lean: 0.14, out: 0.3, seed: 53 })], 95);
  }
  const steam = steamOf(puffs, mood, noise, time, on); trash.push(steam.geometry, steam.material); root.add(steam); pieces.push({ mesh: steam, far: 620 });

  const wet = pieces.find((o) => o.mesh.name === 'rice water').mesh.material.uniforms.uRain;
  return {
    root, glows,
    follow() { wet.value = Math.min(1, mood.rain ?? 0); const u = steam.material.uniforms; u.uWind.value = mood.wind ?? 0; u.uMuch.value = 1 - 0.5 * Math.min(1, mood.wind ?? 0); },
    update(focus) { const dx = mid.x - focus.x, dz = mid.z - focus.z, d = dx * dx + dz * dz; for (let i = 0; i < pieces.length; i++) { const o = pieces[i], far = o.far > 1000 ? reach(o.far, focus.y) : o.far; o.mesh.visible = d < far * far; } for (let i = 0; i < fields.length; i++) fields[i].update(focus); },
    dispose() { root.removeFromParent(); for (const o of fields) o.dispose(); for (const t of trash) t.dispose(); },
  };
}
