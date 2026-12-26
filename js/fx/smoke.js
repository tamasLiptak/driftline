// Soft lit particles: tire smoke, wet spray and dust. One instanced draw call, depth sorted.
// The puffs are drawn by js/fx/smokePass.js in a small picture of their own (Medium and up), which knows the depth of the
// scene, or with the scene itself (Low). Both ways use the same program.
//
// Light on a puff: the sun through what the other puffs left of it (shade, on the CPU) and through the still shadow of the
// mountain; the sky; and up to MAX_LAMPS lamps. It is worked out at the corners of the puff, the pixels only add the shape.
import * as THREE from 'three';
import { fbm2, noise2, smooth, clamp01, seeded } from '../world/noise.js';
import { sunShadowUniforms, SUN_SHADOW_GLSL } from '../world/sunShadow.js';
import { wind } from '../world/foliage.js';

export const MAX_PARTICLES = 1300;
/** Lamps that can light the smoke at the same time. */
export const MAX_LAMPS = 6;
const BUCKETS = 1024;       // depth buckets for the back-to-front order
const SORT_RANGE = 140;     // m; everything farther shares the last bucket
/** Share of the opacity kept right in front of the car: thick smoke, thin spray, dust. */
const COVER = [0.05, 0.35, 0.4];
/** Share kept over the road ahead of the car, and how far (m) that lane reaches. */
const LANE = [0.4, 1, 0.8], LANE_LENGTH = 42;
/** Depth in m at which a puff in front of the lens is fully visible. */
const LENS = [3.8, 2.2, 2.4];
const HIDDEN = 65535;       // bucket of puffs that are not drawn
const TILES = 2;            // 2 × 2 puff shapes in the atlas
/** m/s the breeze carries a puff, in light air and more at full wind. */
const BREEZE = 0.35, GALE = 3;
/** Shadow the puffs throw on each other: cells across (a power of two) and their size in m, layers toward the light and their depth in m. */
const GRID = 64, CELL = 1.8, LAYERS = 128, LAYER = 0.6;
/** The shadow is worked out anew every so many updates; in between it only eases on. */
const SHADE_EVERY = 3;

const WHITE = new THREE.Color();
const bright = (c) => 0.21 * c.r + 0.72 * c.g + 0.07 * c.b;

/** Billows 0..1: round lumps with creases between them. */
function billow(x, y, seed) {
  let sum = 0, amp = 0.6, f = 1;
  for (let o = 0; o < 4; o++) { sum += amp * Math.abs(noise2(x * f, y * f, 0, seed + o * 13) * 2 - 1); amp *= 0.48; f *= 2.1; }
  return clamp01(sum * 1.75);
}

/** Puff atlas: RG = normal of the billows, B = light that reaches into the creases, A = density. */
function puffTexture(size = 512) {
  const cell = size / TILES, data = new Uint8Array(size * size * 4), high = new Float32Array(cell * cell), lump = new Float32Array(cell * cell);
  const at = (a, b) => high[Math.min(cell - 1, Math.max(0, b)) * cell + Math.min(cell - 1, Math.max(0, a))];
  for (let ty = 0; ty < TILES; ty++) {
    for (let tx = 0; tx < TILES; tx++) {
      const seed = 100 + ty * 10 + tx, dens = new Float32Array(cell * cell);
      for (let y = 0; y < cell; y++) {
        for (let x = 0; x < cell; x++) {
          const u = (x + 0.5) / cell * 2 - 1, v = (y + 0.5) / cell * 2 - 1, i = y * cell + x;
          const r = Math.hypot(u, v) * (1 + (fbm2(u * 1.7 + 9, v * 1.7 + 9, 3, 0, seed) - 0.5) * 1.1);
          const b = lump[i] = billow(u * 2.3 + 20, v * 2.3 + 20, seed + 3);
          high[i] = Math.sqrt(Math.max(0, 1 - r * r)) * 0.9 + b * 0.3;
          dens[i] = clamp01((1 - smooth(0.15, 0.92, r)) * 1.35 - (1 - b) * 0.3) * (1 - smooth(0.7, 0.88, Math.hypot(u, v)));
        }
      }
      for (let y = 0; y < cell; y++) {
        for (let x = 0; x < cell; x++) {
          const s = 3, k = cell / (4 * s) * 0.55, i = y * cell + x;
          const nx = (at(x - s, y) - at(x + s, y)) * k, ny = (at(x, y - s) - at(x, y + s)) * k, l = Math.hypot(nx, ny, 1);
          const o = ((ty * cell + y) * size + tx * cell + x) * 4;
          data[o] = (nx / l * 0.5 + 0.5) * 255;
          data[o + 1] = (ny / l * 0.5 + 0.5) * 255;
          data[o + 2] = smooth(0, 0.7, lump[i]) * 255;
          data[o + 3] = dens[i] * 255;
        }
      }
    }
  }
  return texture(data, size, THREE.ClampToEdgeWrapping);
}

/** Tiling noise that bends the puffs and eats into them: RG = push, B = holes. */
function flowTexture(size = 128) {
  const data = new Uint8Array(size * size * 4), stretch = (n) => clamp01((n - 0.5) * 1.7 + 0.5) * 255;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size * 4, v = y / size * 4, o = (y * size + x) * 4;
      data[o] = stretch(fbm2(u, v, 3, 4, 31));
      data[o + 1] = stretch(fbm2(u, v, 3, 4, 57));
      data[o + 2] = stretch(fbm2(u, v, 4, 4, 83, 0.6));
      data[o + 3] = 255;
    }
  }
  return texture(data, size, THREE.RepeatWrapping);
}

function texture(data, size, wrap) {
  const t = new THREE.DataTexture(data, size, size);
  t.wrapS = t.wrapT = wrap;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

const VERT = /* glsl */`
  attribute vec4 iPos;    // centre, size
  attribute vec4 iLook;   // rotation, alpha, tile, ground height
  attribute vec4 iLife;   // time of the flow, erosion 0..1, sunlight left 0..1, seed
  attribute vec3 iColor;
  uniform vec3 uSunDir, uSun, uSky;
  uniform float uCover;            // share of the shade the other puffs take from the sky light
  uniform int uLamps;
  uniform vec4 uLampPos[ ${MAX_LAMPS} ];   // xyz, 1 / range²
  uniform vec4 uLampDir[ ${MAX_LAMPS} ];   // direction, cosine of the cone (-1: all around)
  uniform vec3 uLampColor[ ${MAX_LAMPS} ];
  varying vec2 vUv, vCorner;
  varying vec4 vFlow;
  varying vec3 vSunLight, vRim, vSkyLight, vLampLight;
  varying vec3 vLight;             // sun direction in the frame of the turned puff
  varying vec2 vUp;                // the same for "up"
  varying vec4 vPuff;              // alpha, erosion, size, depth in m
  varying float vHeight;           // m above the ground
  varying vec2 vTile;
  #include <fog_pars_vertex>
  ${SUN_SHADOW_GLSL}
  vec3 lampsAt(vec3 p, vec3 ray, float size) {
    vec3 sum = vec3(0.0);
    for (int i = 0; i < ${MAX_LAMPS}; i++) {
      if (i >= uLamps) break;
      vec3 to = uLampPos[i].xyz - p;
      float d2 = dot(to, to), left = max(0.0, 1.0 - d2 * uLampPos[i].w);
      if (left <= 0.0) continue;
      float d = sqrt(d2 + 0.01);
      vec3 dir = to / d;
      float light = left * left / (d2 + 0.6 + 0.1 * size * size);
      if (uLampDir[i].w > -0.99) {
        // The puff is wider than the edge of the beam: soften the edge by its size.
        float soft = 0.05 + 0.22 * size / (d + size);
        light *= smoothstep(uLampDir[i].w - soft, uLampDir[i].w + soft * 0.6, dot(-dir, uLampDir[i].xyz));
      }
      // Smoke throws light on rather than back: a lamp behind it shines through.
      float ahead = max(dot(ray, dir), 0.0);
      sum += uLampColor[i] * light * (0.7 + 1.3 * ahead * ahead * ahead);
    }
    // White smoke right at a lamp would burn out.
    return sum / (1.0 + 1.1 * max(sum.r, max(sum.g, sum.b)));
  }
  void main() {
    float c = cos(iLook.x), s = sin(iLook.x);
    vec2 q = position.xy;
    vec2 r = vec2(c * q.x - s * q.y, s * q.x + c * q.y);
    vec4 mvPosition = viewMatrix * vec4(iPos.xyz, 1.0);
    vPuff = vec4(iLook.y, iLife.y, iPos.w, -mvPosition.z);
    mvPosition.xy += r * iPos.w;
    gl_Position = projectionMatrix * mvPosition;
    vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
    vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    vec3 at = iPos.xyz + (right * r.x + up * r.y) * iPos.w * 0.8;
    vHeight = iPos.y + (right.y * r.x + up.y * r.y) * iPos.w - iLook.w;
    vec3 l = (viewMatrix * vec4(uSunDir, 0.0)).xyz;
    vLight = vec3(c * l.x + s * l.y, -s * l.x + c * l.y, l.z);
    vec2 u = vec2(viewMatrix[1][0], viewMatrix[1][1]);
    vUp = vec2(c * u.x + s * u.y, -s * u.x + c * u.y);
    vTile = vec2(mod(iLook.z, 2.0), floor(iLook.z * 0.5)) * 0.5;
    vCorner = q * 2.0;
    vUv = (q + 0.5) * 0.5;
    // Two layers of noise that slide over each other: the inside of the puff turns and flows.
    vec2 seed = vec2(iLife.w, iLife.w * 1.7 + 0.31);
    vFlow = vec4(q * 0.55 + seed + iLife.x * vec2(0.055, 0.031), q * 0.9 - seed - iLife.x * vec2(0.038, -0.062));

    vec3 ray = normalize(at - cameraPosition);
    float toward = max(dot(ray, uSunDir), 0.0);
    vec3 sun = iColor * uSun * sunShadowAt(at);
    vSunLight = sun * iLife.z;
    vRim = sun * (0.25 + 0.75 * iLife.z) * (0.25 + 3.2 * pow(toward, 5.0));
    vSkyLight = iColor * uSky * mix(1.0, iLife.z, uCover);
    vLampLight = uLamps > 0 ? iColor * lampsAt(at, ray, iPos.w) : vec3(0.0);
    #include <fog_vertex>
  }
`;

const FRAG = /* glsl */`
  uniform sampler2D uTex, uNoise;
  uniform highp sampler2D uDepth;  // metres to the scene, same size as the picture drawn into
  uniform float uSoft;             // 1: uDepth is there
  varying vec2 vUv, vCorner;
  varying vec4 vFlow;
  varying vec3 vSunLight, vRim, vSkyLight, vLampLight;
  varying vec3 vLight;
  varying vec2 vUp;
  varying vec4 vPuff;
  varying float vHeight;
  varying vec2 vTile;
  #include <common>
  #include <fog_pars_fragment>
  void main() {
    // A puff is a ball: count the part of it between the lens and the surface behind, so it never cuts through anything.
    float shown = 1.0, size = vPuff.z;
    if (uSoft > 0.5) {
      float half_ = size * (0.08 + 0.3 * sqrt(max(0.0, 1.0 - dot(vCorner, vCorner))));
      float back = min(texelFetch(uDepth, ivec2(gl_FragCoord.xy), 0).r, vPuff.w + half_);
      shown = clamp((back - max(vPuff.w - half_, 0.4)) / (2.0 * half_), 0.0, 1.0);
      if (shown <= 0.0) discard;
    } else shown = smoothstep(-0.02, 0.10 + size * 0.14, vHeight); // soft contact with the ground, which is all that is known
    vec3 a = texture2D(uNoise, vFlow.xy).rgb, b = texture2D(uNoise, vFlow.zw).rgb;
    vec2 bend = a.rg + b.rg - 1.0;
    vec4 t = texture2D(uTex, vTile + clamp(vUv + bend * 0.035, 0.004, 0.496));
    // Holes open and the edge frays as the puff gets old.
    float holes = (a.b + b.b) * 0.5;
    float dens = smoothstep(vPuff.y * 0.5, vPuff.y * 0.5 + 0.75, t.a * (0.72 + 0.56 * holes) + 0.12 * t.a);
    float alpha = 1.0 - pow(1.0 - min(vPuff.x * dens, 0.99), shown);
    if (alpha < 0.004) discard;
    vec2 tilt = t.rg * 2.0 - 1.0 + bend * 0.35;
    vec3 n = vec3(tilt, sqrt(max(0.08, 1.0 - dot(tilt, tilt))));
    float face = clamp(dot(n, vLight) * 0.6 + 0.42, 0.0, 1.0), crease = 0.6 + 0.4 * t.b;
    // Light bounces on inside white smoke, so its far side is grey, never black; where it is thin the sun shines through.
    vec3 c = vSunLight * (0.22 + 1.05 * face * face * (3.0 - 2.0 * face)) * crease
      + vRim * (1.0 - dens) * (1.0 - dens) * 0.6
      + vSkyLight * (0.95 + 0.45 * dot(n.xy, vUp)) * crease
      + vLampLight * (0.6 + 0.4 * t.b);
    gl_FragColor = vec4(c * 0.94, alpha);
    #include <fog_fragment>
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    gl_FragColor.rgb *= gl_FragColor.a;
  }
`;

/** Octagon around the round puff, a sixth less area to shade than a quad; a ring inside carries the light in finer steps. */
function puffGeometry() {
  const pos = [0, 0, 0], index = [];
  for (const r of [0.25, 0.46 / Math.cos(Math.PI / 8)]) {
    for (let i = 0; i < 8; i++) pos.push(Math.cos((i + 0.5) * Math.PI / 4) * r, Math.sin((i + 0.5) * Math.PI / 4) * r, 0);
  }
  for (let i = 0; i < 8; i++) {
    const a = 1 + i, b = 1 + (i + 1) % 8;
    index.push(0, a, b, a, a + 8, b + 8, a, b + 8, b);
  }
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(index);
  return geo;
}

export const SMOKE = 0, SPRAY = 1, DUST = 2;
/**
 * Per kind: start and end size (m), life range (s) and how much rarer long lives are, rise speed, drag, growth rate,
 * fade-in (s), fall acceleration, share of the wind, how far it sits above its lowest point, erosion at the end of its life,
 * share of its life after which it begins to fade.
 */
const KINDS = [
  { s0: 0.5, s1: 6.0, life0: 1.8, life1: 7, rare: 1.25, rise: 0.32, drag: 1.7, grow: 0.5, fadeIn: 0.3, gravity: 0, blow: 1, lift: 0.26, fray: 0.85, hold: 0.25 },
  { s0: 0.35, s1: 2.0, life0: 0.55, life1: 1.05, rare: 1, rise: 0.2, drag: 2.4, grow: 2.4, fadeIn: 0.05, gravity: 2.6, blow: 1, lift: 0.22, fray: 0.6, hold: 0 },
  { s0: 0.5, s1: 3.6, life0: 1.2, life1: 3.2, rare: 1.2, rise: 0.3, drag: 2.2, grow: 1.1, fadeIn: 0.08, gravity: 0.2, blow: 1, lift: 0.24, fray: 0.7, hold: 0.1 },
];

/**
 * Share of its opacity a puff keeps, so that the own car and the road ahead of it stay visible.
 * @param {number} kind SMOKE, SPRAY or DUST
 * @param {number} depth m from the camera along its view
 * @param {number} carDepth the same for the car
 * @param {number} off m from the line of sight to the car
 * @param {number} size m
 * @param {number} [lane] 0..1: 1 on the road ahead of the moving car (laneShare)
 */
export function coverOf(kind, depth, carDepth, off, size, lane = 0) {
  let keep = 1 - lane * (1 - LANE[kind]);
  const front = 1 - smooth(carDepth - 1.2, carDepth + 2.6, depth);
  if (front > 0) {
    // Distance from the line of sight, compared with the car's size at that depth.
    const q = depth / carDepth, beside = smooth(1.2 * q + size * 0.12, 3.2 * q + size * 0.45, off);
    keep *= 1 - front * (1 - COVER[kind]) * (1 - 0.65 * beside);
  }
  return keep;
}

/** 1 for a point on the road ahead of the car, 0 beside, behind or far off. along, across: m from the car in its direction of travel. */
export function laneShare(along, across, size) {
  if (along < -2 || along > LANE_LENGTH + 10) return 0;
  return smooth(-2, 2, along) * (1 - smooth(LANE_LENGTH - 6, LANE_LENGTH + 10, along)) * (1 - smooth(1.5 + size * 0.2, 4 + size * 0.5, Math.abs(across)));
}

/**
 * Create the particle system and add it to the scene. `scene.userData.smoke` names its mesh for js/fx/smokePass.js.
 */
export function createSmoke(scene) {
  const N = MAX_PARTICLES;
  const f = () => new Float32Array(N);
  const px = f(), py = f(), pz = f(), vx = f(), vy = f(), vz = f();
  const age = f(), life = f(), scale = f(), rot = f(), spin = f(), alpha = f(), ground = f(), seed = f(), lit = f(), goal = f();
  const cr = f(), cg = f(), cb = f();
  const kind = new Uint8Array(N), tile = new Uint8Array(N);
  const moved = [px, py, pz, vx, vy, vz, age, life, scale, rot, spin, alpha, ground, seed, lit, goal, cr, cg, cb, kind, tile];
  let count = 0, clock = 0, turn = 0;
  const rnd = seeded(77);

  const geo = puffGeometry();
  const inst = (n) => new THREE.InstancedBufferAttribute(new Float32Array(N * n), n).setUsage(THREE.DynamicDrawUsage);
  const iPos = inst(4), iLook = inst(4), iLife = inst(4), iColor = inst(3);
  const dynamic = [iPos, iLook, iLife, iColor];
  geo.setAttribute('iPos', iPos);
  geo.setAttribute('iLook', iLook);
  geo.setAttribute('iLife', iLife);
  geo.setAttribute('iColor', iColor);
  geo.instanceCount = 1;      // never 0: the warm-up frame draws one empty puff, so the driver builds the program

  const tex = puffTexture(), flow = flowTexture();
  const none = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  none.needsUpdate = true;
  const vec4s = () => Array.from({ length: MAX_LAMPS }, () => new THREE.Vector4());
  const mat = new THREE.ShaderMaterial({
    name: 'smoke', vertexShader: VERT, fragmentShader: FRAG,
    uniforms: {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...sunShadowUniforms,
      uTex: { value: tex }, uNoise: { value: flow }, uDepth: { value: none }, uSoft: { value: 0 },
      uSunDir: { value: new THREE.Vector3(0.4, 0.8, 0.4).normalize() },
      uSun: { value: new THREE.Color(0.9, 0.86, 0.8) },
      uSky: { value: new THREE.Color(0.5, 0.54, 0.6) },
      uCover: { value: 0.3 },
      uLamps: { value: 0 }, uLampPos: { value: vec4s() }, uLampDir: { value: vec4s() },
      uLampColor: { value: Array.from({ length: MAX_LAMPS }, () => new THREE.Vector3()) },
    },
    transparent: true, depthWrite: false, fog: true,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  });
  const U = mat.uniforms;

  /** Axes of the shadow the puffs throw on each other: `to` points to the light, a and b lie across it. */
  const to = new THREE.Vector3(0, 1, 0), axisA = new THREE.Vector3(1, 0, 0), axisB = new THREE.Vector3(0, 0, 1);
  /** Take light and sky colour from the current world; the world can change after the smoke is built. */
  let skyShare = 1;          // share of the sky's light that reaches the smoke: little in a tunnel
  function retone() {
    const tone = scene.userData.tone;
    if (!tone) return;
    U.uSunDir.value.copy(tone.sunDir);
    U.uSun.value.copy(tone.sun).multiplyScalar(1.25);
    U.uSky.value.copy(tone.sky).lerp(WHITE.setScalar(bright(tone.sky)), 0.25).multiplyScalar(1.65 * skyShare); // white smoke gathers the sky from all sides
    // Under a closed sky the light comes from above.
    const sunny = bright(tone.sun) > 0.5 * bright(tone.sky);
    to.copy(sunny ? tone.sunDir : THREE.Object3D.DEFAULT_UP);
    U.uCover.value = sunny ? 0.35 : 0.6;
    axisA.set(to.z, 0, -to.x);
    if (axisA.lengthSq() < 1e-4) axisA.set(1, 0, 0);
    axisA.normalize();
    axisB.crossVectors(to, axisA);
  }
  retone();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'smoke';
  mesh.frustumCulled = false;
  mesh.renderOrder = 20;
  mesh.visible = false;
  scene.add(mesh);
  /** Distance picture (m) to compare with, the size of the target drawn into; null: none, as in the draw of the scene itself. */
  mesh.userData.setDepth = (picture) => { U.uDepth.value = picture ?? none; U.uSoft.value = picture ? 1 : 0; };
  mesh.userData.retone = retone;
  mesh.userData.setShade = (k) => { if (Math.abs(k - skyShare) > 0.004) { skyShare = k; retone(); } };
  scene.userData.smoke = mesh;

  const size = f(), shownAlpha = f();
  const bucket = new Uint16Array(N), start = new Uint32Array(BUCKETS + 1), order = new Uint16Array(N);
  const layer = new Uint8Array(N), layerStart = new Uint32Array(LAYERS + 1), byLight = new Uint16Array(N);
  const dark = new Float32Array(GRID * GRID);

  function copy(into, from) { for (const a of moved) a[into] = a[from]; }
  /** The grid repeats: smoke that is 115 m apart does not meet in the picture. */
  const cell = (x, y) => (y & (GRID - 1)) * GRID + (x & (GRID - 1));

  /** Sunlight that is left for each puff: go through them from the light on, each one darkens the cells behind it. */
  function shade(focus) {
    const half = LAYERS / 2, mid = focus.x * to.x + focus.y * to.y + focus.z * to.z;
    layerStart.fill(0);
    dark.fill(0);
    for (let i = 0; i < count; i++) {
      const l = half - (px[i] * to.x + py[i] * to.y + pz[i] * to.z - mid) / LAYER;
      layer[i] = l < 0 ? 0 : l > LAYERS - 1 ? LAYERS - 1 : l;
      layerStart[layer[i] + 1]++;
    }
    for (let b = 0; b < LAYERS; b++) layerStart[b + 1] += layerStart[b];
    for (let i = 0; i < count; i++) byLight[layerStart[layer[i]]++] = i;
    for (let o = 0; o < count; o++) {
      const i = byLight[o], s = size[i];
      const a = (px[i] * axisA.x + py[i] * axisA.y + pz[i] * axisA.z) / CELL, b = (px[i] * axisB.x + py[i] * axisB.y + pz[i] * axisB.z) / CELL;
      const a0 = Math.floor(a), b0 = Math.floor(b), ka = a - a0, kb = b - b0;
      const before = (dark[cell(a0, b0)] * (1 - ka) + dark[cell(a0 + 1, b0)] * ka) * (1 - kb) + (dark[cell(a0, b0 + 1)] * (1 - ka) + dark[cell(a0 + 1, b0 + 1)] * ka) * kb;
      goal[i] = Math.exp(-0.55 * before);
      if (lit[i] < 0) lit[i] = goal[i];
      const reach = 0.36 * s / CELL + 0.5, thick = shownThick(i);
      for (let y = Math.ceil(b - reach); y <= b + reach; y++) {
        for (let x = Math.ceil(a - reach); x <= a + reach; x++) {
          const w = 1 - ((x - a) * (x - a) + (y - b) * (y - b)) / (reach * reach);
          if (w > 0) dark[cell(x, y)] += thick * w;
        }
      }
    }
  }
  /** Put the first `shown` puffs of `order` into the instance attributes [iPos, iLook, iLife, iColor]. */
  function write(attrs, shown) {
    const P = attrs[0].array, L = attrs[1].array, A = attrs[2].array, C = attrs[3].array;
    for (let o = 0; o < shown; o++) {
      const i = order[o], a = o * 4, c = o * 3, k = KINDS[kind[i]];
      P[a] = px[i]; P[a + 1] = py[i] + size[i] * k.lift; P[a + 2] = pz[i]; P[a + 3] = size[i];
      L[a] = rot[i]; L[a + 1] = shownAlpha[i]; L[a + 2] = tile[i]; L[a + 3] = ground[i];
      A[a] = age[i]; A[a + 1] = k.fray * age[i] / life[i]; A[a + 2] = Math.max(0, lit[i]); A[a + 3] = seed[i];
      C[c] = cr[i]; C[c + 1] = cg[i]; C[c + 2] = cb[i];
    }
    for (const at of attrs) {
      at.clearUpdateRanges();
      at.addUpdateRange(0, shown * at.itemSize);
      at.needsUpdate = true;
    }
  }
  /** Opacity of a puff by its age alone, before anything is taken away for the player's view. */
  function shownThick(i) {
    const k = KINDS[kind[i]], t = age[i] / life[i];
    return alpha[i] * (1 - smooth(k.hold, 1, t)) * (0.55 + 0.45 * Math.min(1, age[i] / k.fadeIn));
  }

  // The same puffs for a camera that looks back (js/car/mirrors.js): a mesh of its own with the same material, so the same program.
  const backGeo = puffGeometry(), backAttrs = dynamic.map((a) => inst(a.itemSize)), backMesh = new THREE.Mesh(backGeo, mat);
  ['iPos', 'iLook', 'iLife', 'iColor'].forEach((name, i) => backGeo.setAttribute(name, backAttrs[i]));
  backMesh.frustumCulled = backMesh.matrixAutoUpdate = false;
  backMesh.renderOrder = mesh.renderOrder;
  /** Fill the second mesh for `camera`, far to near. Call it after update(). @returns {THREE.Mesh|null} null: no smoke there */
  mesh.userData.seenFrom = (camera) => {
    const e = camera.matrixWorld.elements;
    let shown = 0;
    start.fill(0);
    for (let i = 0; i < count; i++) {
      const x = px[i] - e[12], y = py[i] - e[13], z = pz[i] - e[14], depth = -x * e[8] - y * e[9] - z * e[10], s = size[i];
      const a = shownAlpha[i] = (shownThick(i) * smooth(0.5, 3, depth - s * 0.2) - 0.02) * 1.06;
      if (a < 0.004 || depth > SORT_RANGE || Math.abs(x * e[0] + y * e[1] + z * e[2]) > depth + s) { bucket[i] = HIDDEN; continue; }
      shown++;
      start[(bucket[i] = BUCKETS - 1 - ((depth / SORT_RANGE * (BUCKETS - 1)) | 0)) + 1]++;
    }
    if (!shown) return null;
    for (let b = 0; b < BUCKETS; b++) start[b + 1] += start[b];
    for (let i = 0; i < count; i++) if (bucket[i] !== HIDDEN) order[start[bucket[i]]++] = i;
    write(backAttrs, shown);
    backGeo.instanceCount = shown;
    return backMesh;
  };

  return {
    mesh,
    get count() { return count; },
    /** 0..1 share of the pool in use; emitters slow down when it fills up instead of popping old puffs. */
    get fill() { return count / N; },

    /** Add one particle. Silently skipped when the pool is full. */
    emit(type, x, y, z, ux, uy, uz, big, opacity, r, g, b, groundY) {
      if (count >= N) return;
      const k = KINDS[type], i = count++;
      px[i] = x; py[i] = y; pz[i] = z;
      vx[i] = ux; vy[i] = uy; vz[i] = uz;
      age[i] = 0;
      life[i] = k.life0 + (k.life1 - k.life0) * Math.pow(rnd(), k.rare);
      scale[i] = big * (0.65 + 0.7 * rnd() * rnd() + 0.2 * rnd());
      rot[i] = rnd() * 6.283;
      spin[i] = (rnd() - 0.5) * 1.1;
      alpha[i] = opacity;
      ground[i] = groundY;
      seed[i] = rnd();
      lit[i] = -1; goal[i] = 1;   // not known yet
      cr[i] = r; cg[i] = g; cb[i] = b;
      kind[i] = type;
      tile[i] = (rnd() * 4) | 0;
    },

    /**
     * Lamps that light the smoke: position, colour, power (candela, like the lights of three.js), range in m; with a
     * direction and `cone` (half angle in rad) a beam, without them light all around. The first MAX_LAMPS count.
     * @param {{ x, y, z, r, g, b, power, range, dx?, dy?, dz?, cone? }[]} list
     */
    setLamps(list) {
      let n = 0;
      for (const l of list) {
        if (n >= MAX_LAMPS) break;
        if (!(l.power > 0) || !(l.range > 0)) continue;
        U.uLampPos.value[n].set(l.x, l.y, l.z, 1 / (l.range * l.range));
        U.uLampDir.value[n].set(l.dx ?? 0, l.dy ?? 0, l.dz ?? 0, l.cone > 0 ? Math.cos(l.cone) : -1);
        const k = l.power / Math.PI;
        U.uLampColor.value[n].set(l.r * k, l.g * k, l.b * k);
        n++;
      }
      U.uLamps.value = n;
    },

    /**
     * Move all particles and write the visible ones back to front for `camera`.
     * `focus` is the car position: puffs that would cover the car, or the road ahead of it when it moves (`way`, its
     * velocity), are faded and skipped (coverOf), which keeps both readable and saves the most expensive pixels.
     */
    update(dt, camera, focus, way = null) {
      clock += dt;
      const force = wind.strength.value, gust = 0.75 + 0.35 * Math.sin(clock * 0.7) + 0.2 * Math.sin(clock * 1.9);
      const wx = 0.86 * (BREEZE + GALE * force * force) * gust, wz = 0.5 * (BREEZE + GALE * force * force) * gust;
      for (let i = 0; i < count; i++) {
        age[i] += dt;
        if (age[i] >= life[i]) { count--; if (i < count) copy(i, count); i--; continue; }
        const k = KINDS[kind[i]], d = Math.exp(-k.drag * dt), s = scale[i];
        // Slow eddies, a few metres wide, roll the cloud over instead of letting it stand.
        const ex = Math.sin(pz[i] * 0.55 + clock * 0.9 + seed[i] * 3) * 0.65, ez = Math.sin(px[i] * 0.6 - clock * 0.8 + seed[i] * 3) * 0.65;
        vx[i] = wx + ex + (vx[i] - wx - ex) * d;
        vz[i] = wz + ez + (vz[i] - wz - ez) * d;
        vy[i] = k.rise + (vy[i] - k.rise) * d - k.gravity * dt;
        px[i] += vx[i] * dt; py[i] += vy[i] * dt; pz[i] += vz[i] * dt;
        size[i] = s * (k.s0 + (k.s1 - k.s0) * (1 - Math.exp(-k.grow * age[i])));
        // A puff rests on the ground with its lower side: it rolls over the road and grows upward.
        const floor = ground[i] + 0.08 + size[i] * k.lift * 0.5;
        if (py[i] < floor) { py[i] = floor; if (vy[i] < 0) vy[i] = 0; }
        rot[i] += spin[i] * dt * (0.12 + 0.88 * Math.exp(-age[i]));
      }
      if (!count) { mesh.visible = false; return; }
      if (turn++ % SHADE_EVERY === 0) shade(focus);
      const ease = 1 - Math.exp(-7 * dt);

      // Counting sort by view depth, far to near.
      const e = camera.matrixWorld.elements, cx = e[12], cy = e[13], cz = e[14], fx = -e[8], fy = -e[9], fz = -e[10];
      const carX = focus.x - cx, carY = focus.y - cy, carZ = focus.z - cz;
      const carDepth = Math.max(0.5, carX * fx + carY * fy + carZ * fz);
      const pace = way ? Math.hypot(way.x, way.z) : 0, going = smooth(3, 9, pace), wayX = pace > 0 ? way.x / pace : 0, wayZ = pace > 0 ? way.z / pace : 0;
      let shown = 0;
      start.fill(0);
      for (let i = 0; i < count; i++) {
        const x = px[i] - cx, y = py[i] - cy, z = pz[i] - cz;
        const depth = x * fx + y * fy + z * fz, s = size[i];
        lit[i] = lit[i] < 0 ? 1 : lit[i] + (goal[i] - lit[i]) * ease;
        let a = 0;
        if (depth > 0.3) {
          a = shownThick(i) * smooth(0.5, LENS[kind[i]], depth - s * 0.2);
          let lane = 0;
          if (going > 0) {
            const dx = px[i] - focus.x, dz = pz[i] - focus.z;
            lane = going * laneShare(dx * wayX + dz * wayZ, dx * wayZ - dz * wayX, s);
          }
          const q = depth / carDepth;
          a *= coverOf(kind[i], depth, carDepth, Math.hypot(x - carX * q, (y - carY * q) * 1.5, z - carZ * q), s, lane);
        }
        // Nearly transparent puffs cost as much as dense ones: let the tail run out early, without a step.
        a = (a - 0.02) * 1.06;
        shownAlpha[i] = a;
        if (a < 0.004) { bucket[i] = HIDDEN; continue; }
        shown++;
        const b = BUCKETS - 1 - Math.max(0, Math.min(BUCKETS - 1, (depth / SORT_RANGE * BUCKETS) | 0));
        bucket[i] = b;
        start[b + 1]++;
      }
      for (let b = 0; b < BUCKETS; b++) start[b + 1] += start[b];
      for (let i = 0; i < count; i++) if (bucket[i] !== HIDDEN) order[start[bucket[i]]++] = i;
      geo.instanceCount = Math.max(1, shown);
      mesh.visible = shown > 0;

      write(dynamic, shown);
    },

    /** Drop all puffs and pick up the current world's light (call after a track switch). */
    clear() { count = 0; mesh.visible = false; retone(); },
    dispose() {
      mesh.removeFromParent();
      if (scene.userData.smoke === mesh) delete scene.userData.smoke;
      for (const t of [geo, backGeo, mat, tex, flow, none]) t.dispose();
    },
  };
}
