// DRIFTLINE exhaust flames: a blue-violet nitro jet with standing shock diamonds, and pops: a torn ball of fire that shoots
// out, rolls backward and turns to soot. Plus sparks, and one light (or nothing) for the glow.
//
// Per tip one mesh, one draw: a box around the flame whose fragment shader walks through a small volume (at most 33 steps).
// So the flame has the same body from every side, and nothing turns toward the camera. The gas glows and also covers
// what is behind it: seen from behind, along the whole flame, its brightness settles instead of adding up to a white
// blob, and in daylight it still stands out from a bright road.
//   jet    sheath blue -> violet -> torn orange end; knots of light at fixed distances from the pipe
//   pops   two balls per tip, so a crackle behind a bang does not cut the bang short
//   soot   what is left of a ball, a small dark puff, gone within half a second
//   air    hot air behind the jet: moving streaks a little brighter and darker than the picture behind them
// Sparks: one Points object per car, a fixed pool of 40, drawn as streaks along their way.
// Light: one PointLight per car, made at once and never removed (three.js recompiles every lit material
// when the light count changes), intensity 0 when idle, no shadows, 4 m range.
//
// Nothing here is built or compiled after compile(): pools are fixed, flares only move numbers. setTips() (a body part
// change in the garage) makes new flame materials of the same shader, which three.js finds in its program cache.
// Importing this module must not touch WebGL: tests build flames in Node.
import * as THREE from 'three';
import { REIGNITE_GAP } from '../fx/nitro.js';

const EMBERS = 40;
const POP_DELAY = 0.025;      // s, largest per-tip delay of a pop
const POP_JITTER = 0.2;       // ± size jitter of a pop per tip
const POP_DUR = [0.06, 0.12]; // s, how long the fire of a pop burns, weak to strong
const SOOT = 3.2;             // the puff lasts this many times as long as the fire
/** The first pop of a lift: bigger, longer, brighter, more sparks. */
const FIRST = { size: 1.5, dur: 1.33, glow: 1.35, embers: 5 };
/** Every pop of a lift, on top of that: a harder shot than at the limiter. */
const LIFT = { size: 1.27, dur: 1.15, glow: 1.25, embers: 2 };
/** Lighting the nitro after a pause: a blue-white ball in front of the jet, which starts longer than it burns. */
const IGNITE = { size: 1.35, dur: 0.12, power: 0.75, embers: 5, stretch: 0.35, time: 0.25 };
const EMBER_LIFE = [0.14, 0.34];
const LIGHT_RANGE = 4;        // m
const LIGHT_NITRO = 0.65;     // cd at full burn: more burns a white pool into the road at night
const LIGHT_POP = 1.7;        // cd at the peak of a full pop
const LIGHT_BACK = 0.55;      // m behind the pipes: closer, it burns a hard white spot into the paint of the bumper
const AIR = 0.75;             // m of hot air behind the jet
const STEP = [0.014, 0.022];  // m between two looks into the volume: up to two pipes, more pipes (they cover each other)

const clamp01 = (v) => (v > 1 ? 1 : v > 0 ? v : 0); // NaN -> 0

/** Brightness of a pop over its life, 0..1: a fast swell to 15 %, then a decay. */
const popGlow = (t) => (t < 0.15 ? t / 0.15 : Math.pow(1 - (t - 0.15) / 0.85, 1.4));

/**
 * The look of a flame, pure. Nitro: t = burn power 0..1. Pop: t = the burst's age 0..1, for a pop of size 1.
 * Colours are linear HDR. `length` reaches from the pipe to the end of the flame, `width` is the half-width, both in m;
 * `out` is where the middle of a pop's ball is; `glow` 0..1 drives the light.
 * @param {'nitro'|'pop'} kind
 * @param {number} t
 * @param {object} [into] filled and returned, so a running flame makes no garbage
 * @returns {{ length: number, width: number, out: number, glow: number, core: number[], edge: number[] }}
 */
export function flameLook(kind, t, into = {}) {
  t = clamp01(t);
  if (kind === 'pop') {
    into.width = 0.04 + 0.08 * (1 - Math.exp(-4 * t));
    into.out = 0.05 + 0.27 * (1 - Math.exp(-2.6 * t));
    into.length = into.out + into.width;
    into.glow = popGlow(t);
    into.core = POP_CORE;
    into.edge = POP_EDGE;
    return into;
  }
  into.length = 0.3 + 0.55 * t;
  into.width = 0.046 + 0.01 * t;
  into.out = 0;
  into.glow = t;
  into.core = JET_CORE;
  into.edge = JET_EDGE;
  return into;
}
const POP_CORE = [5.2, 3.3, 1.15];    // yellow-white
const POP_EDGE = [3.0, 0.8, 0.1];     // orange
const JET_CORE = [0.16, 0.62, 3.4];   // hot blue (little red: tone mapping turns bright blue violet)
const JET_EDGE = [0.26, 0.09, 1.9];   // violet
const JET_TIP = [1.7, 0.5, 0.09];     // orange at the torn end

const VERT = /* glsl */`
  uniform vec3 uBox;
  varying vec3 vAt;
  varying vec3 vEye;
  void main() {
    // The unit box around the flame: uBox = half width, start in front of the pipe mouth, end behind it.
    vAt = vec3(position.xy * uBox.x, mix(uBox.y, -uBox.z, position.z));
    vEye = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(vAt, 1.0);
  }
`;

const FRAG = /* glsl */`
  uniform vec3 uBox;
  uniform float uTime, uSeed, uFlick, uStep;
  uniform vec4 uJet;       // power, length, width, stretch of the diamonds
  uniform vec4 uPop[2];    // distance of the ball, radius, age (1 = burnt out, then soot), power
  uniform vec2 uPopKind[2]; // blue 0..1, seed
  uniform vec3 uJetCore, uJetEdge, uJetTip, uPopCore, uPopEdge;
  uniform sampler3D uNoise;
  varying vec3 vAt;
  varying vec3 vEye;

  float noise(vec3 p) { return texture(uNoise, p * 0.0625).r; }

  // Both add to e (light given off, weighted) and s (density per metre).
  void jet(vec3 p, inout vec3 e, inout float s) {
    float d = -p.z, u = d / uJet.y;
    if (d < 0.0 || u > 1.3) return;
    vec3 q = vec3(p.xy * 26.0, d * 9.0 - uTime * 62.0) + uSeed;
    float n = noise(q) * 0.62 + noise(q * 2.2 + 5.0) * 0.38 - 0.5;
    float w = uJet.z * (0.72 + 1.15 * sqrt(u) - 0.75 * u);
    float r = length(p.xy);
    float x = r / w + n * (0.35 + 2.1 * u);
    float body = (1.0 - smoothstep(0.45, 1.05, x)) * (1.0 - smoothstep(0.5, 1.08, u + n * 0.9));
    vec3 c = mix(uJetCore, uJetEdge, smoothstep(0.08, 0.62, u + n * 0.5 + 0.25 * r / w));
    c = mix(c, uJetTip, smoothstep(0.55, 0.92, u + n * 0.8));
    float dens = body * (0.8 - 0.55 * u) / w;
    e += c * dens; s += dens;
    // The hot core, and in it the shock diamonds: they stand still while the gas runs through them.
    // Each one is closer to the last and weaker.
    float k = 7.5 * (1.0 - exp(-d / (0.8 * uJet.w))) + 0.12, i = floor(k), f = abs(fract(k) - 0.5) * 2.0;
    float fade = exp(-0.75 * i) * (1.0 - smoothstep(0.45, 0.75, u));
    float thin = uJet.z * 0.66 * (1.0 - 0.5 * u);
    float knot = (1.0 - smoothstep(0.15, 1.0, r / (thin * (1.08 - f)))) * fade;
    float line = (1.0 - smoothstep(0.2, 1.0, r / thin)) * (0.25 + 0.75 * fade) * (1.0 - smoothstep(0.4, 0.75, u)) * 0.5;
    e += (vec3(2.6, 4.0, 6.8) * knot * 2.6 + uJetCore * 1.7 * line) / w;
    s += (knot * 2.6 + line) / w;
  }

  void ball(vec4 b, vec2 kind, vec3 p, inout vec3 e, inout float s) {
    float t = b.z, old = max(0.0, t - 1.0);
    vec3 q = p - vec3(0.0, old * 0.05, -b.x);
    // Shot out as a tongue, it swells to a ball; a tail stays behind toward the pipe.
    float fresh = exp(-2.2 * t);
    q.z *= 0.86 - 0.42 * fresh;
    q.xy *= 1.0 + 0.5 * smoothstep(0.0, 1.6 * b.y, q.z);
    float l = length(q) / b.y;
    float neck = 0.0;
    if (t < 0.6 && p.z < 0.0 && -p.z < b.x) {
      // Fire still coming out of the pipe behind the ball.
      neck = (1.0 - smoothstep(0.35, 1.0, length(p.xy) / (0.032 + 0.3 * b.y * (-p.z / b.x)))) * (1.0 - smoothstep(0.15, 0.6, t));
    }
    if (l > 1.75 && neck <= 0.0) return;
    // The ball rolls: gas turns around a ring, out at the front and back in behind.
    // The noise bends the gas first, else the turning draws a neat spiral.
    vec3 bend = vec3(noise(q / b.y * 2.7 + kind.y), noise(q.yzx / b.y * 2.7 + kind.y + 4.0), noise(q.zxy / b.y * 2.7 + kind.y + 8.0)) - 0.5;
    q += bend * b.y * 0.8;
    float r = max(1e-4, length(q.xy));
    vec2 ring = vec2(r - 0.55 * b.y, q.z);
    float turn = 1.5 * sqrt(t) * exp(-dot(ring, ring) / (0.3 * b.y * b.y));
    ring = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * ring;
    vec3 g = vec3(q.xy / r * (ring.x + 0.55 * b.y), ring.y) / b.y * 2.6 + kind.y;
    float n = noise(g) * 0.6 + noise(g * 2.4 + 9.0) * 0.4;
    float torn = abs(noise(g * 3.6 + uTime * 9.0) * 2.0 - 1.0);
    float x = l + (n - 0.5) * (2.1 + 0.9 * min(t, 1.5)) + torn * 0.34;
    float body = max(1.0 - smoothstep(0.62, 1.02, x), neck * (0.55 + 0.9 * n));
    if (body <= 0.0) return;
    // Hot inside and early, cold outside and late; cold gas is only soot.
    float heat = 1.3 - 0.85 * min(x, 1.3) - 0.95 * t - 3.0 * max(0.0, t - 0.75) - (n - 0.5) * 1.5 - torn * 0.2 + neck * 0.3;
    vec3 c = mix(uPopEdge * vec3(0.32, 0.14, 0.1), uPopEdge, smoothstep(0.08, 0.42, heat));
    c = mix(c, uPopCore, smoothstep(0.42, 0.98, heat)) * smoothstep(0.0, 0.2, heat);
    vec3 blue = mix(uJetEdge, uJetCore * vec3(2.2, 2.0, 1.4), smoothstep(0.2, 0.8, heat)) * smoothstep(0.0, 0.25, heat);
    c = mix(c, blue, kind.x) * b.w;
    float left = 1.0 - smoothstep(0.9, ${SOOT.toFixed(1)}, t);
    float dens = body * mix(2.6, 2.2 * left, smoothstep(0.25, 0.0, heat)) * (1.0 - 0.75 * kind.x * smoothstep(0.2, 0.9, t)) / b.y;
    e += (c + vec3(0.006)) * dens; s += dens;
  }

  void main() {
    vec3 dir = normalize(vAt - vEye);
    // From the front face to where the ray leaves the box.
    vec3 inv = 1.0 / (dir + step(abs(dir), vec3(1e-5)) * 1e-5);
    vec3 far = max((vec3(-uBox.x, -uBox.x, -uBox.z) - vAt) * inv, (vec3(uBox.x, uBox.x, uBox.y) - vAt) * inv);
    float len = min(far.x, min(far.y, far.z));
    if (len <= 0.0) discard;
    float count = clamp(ceil(len / uStep), 7.0, 0.46 / uStep), h = len / count;
    // A different start per pixel hides the steps.
    float at = h * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    vec3 col = vec3(0.0);
    float T = 1.0;
    for (float i = 0.0; i < count; i++) {
      vec3 p = vAt + dir * (at + h * i), e = vec3(0.0);
      float s = 0.0;
      if (uJet.x > 0.0) jet(p, e, s);
      if (uPop[0].w > 0.0) ball(uPop[0], uPopKind[0], p, e, s);
      if (uPop[1].w > 0.0) ball(uPop[1], uPopKind[1], p, e, s);
      if (s <= 0.0) continue;
      float a = 1.0 - exp(-s * h);
      col += T * a * e / s;
      T *= 1.0 - a;
      if (T < 0.03) break;
    }
    col *= uFlick;
    float cover = (1.0 - T) * 0.72;
    if (uJet.x > 0.0) {
      // Hot air: looked up once, where the ray passes closest to the middle line.
      float near = clamp(-dot(vAt.xy, dir.xy) / max(1e-4, dot(dir.xy, dir.xy)), 0.0, len);
      vec3 p = vAt + dir * near;
      float d = -p.z, w = 0.05 + 0.16 * d;
      float mask = smoothstep(0.1, 0.45, d) * (1.0 - smoothstep(0.55, 1.0, d / uBox.z)) * (1.0 - smoothstep(0.3, 1.0, length(p.xy) / w));
      float wave = noise(vec3(p.xy * 60.0, d * 16.0 - uTime * 70.0) + uSeed) - 0.5;
      cover += wave * 0.55 * mask * uJet.x * T; // below zero it brightens what is behind
    }
    gl_FragColor = vec4(col, cover);
  }
`;

const EMBER_VERT = /* glsl */`
  attribute float aLife;
  attribute float aSize;
  attribute vec3 aVel;
  uniform float uScale;
  varying float vLife;
  varying vec3 vLine; // direction on the screen, half thickness as a share of the point
  void main() {
    vLife = aLife;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    float px = uScale / max(0.1, -mv.z);
    // A streak: the way of the last 12 ms, as a line inside the point.
    vec2 way = (mat3(modelViewMatrix) * aVel).xy * 0.012;
    float len = length(way), size = max(1.5, (len + aSize) * px);
    vLine = vec3(len > 1e-5 ? way / len : vec2(1.0, 0.0), clamp(max(aSize * px, 1.2) / size, 0.0, 1.0));
    gl_PointSize = aLife > 0.0 ? size : 0.0;
    gl_Position = projectionMatrix * mv;
  }
`;
const EMBER_FRAG = /* glsl */`
  varying float vLife;
  varying vec3 vLine;
  void main() {
    if (vLife <= 0.0) discard;
    vec2 c = (gl_PointCoord - 0.5) * vec2(2.0, -2.0);
    float along = dot(c, vLine.xy), across = abs(dot(c, vec2(-vLine.y, vLine.x)));
    float a = (1.0 - smoothstep(0.0, vLine.z, across)) * (1.0 - smoothstep(1.0 - 0.7 * (1.0 - vLine.z), 1.0, abs(along))) * smoothstep(1.0, 0.8, length(c));
    vec3 col = mix(vec3(1.8, 0.32, 0.04), vec3(6.0, 3.6, 1.4), vLife * vLife);
    gl_FragColor = vec4(col * a * min(1.0, vLife * 2.0), 1.0);
  }
`;

/** Small seeded generator so a run of flares looks the same in tests and in the browser. */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let noiseTexture = null;
/** Tiling 16³ noise for all flames, smoothed by the texture filter: one lookup instead of eight hashes. */
function flameNoise() {
  if (noiseTexture) return noiseTexture;
  const N = 16, data = new Uint8Array(N ** 3), random = rng(77);
  for (let i = 0; i < data.length; i++) data[i] = random() * 256;
  noiseTexture = new THREE.Data3DTexture(data, N, N, N);
  noiseTexture.format = THREE.RedFormat;
  noiseTexture.minFilter = noiseTexture.magFilter = THREE.LinearFilter;
  noiseTexture.wrapS = noiseTexture.wrapT = noiseTexture.wrapR = THREE.RepeatWrapping;
  noiseTexture.unpackAlignment = 1;
  noiseTexture.needsUpdate = true;
  return noiseTexture;
}

/** Box from -1..1 across and 0..1 back along the flame; the vertex shader fits it to the flame. */
function flameGeometry() {
  const g = new THREE.BoxGeometry(2, 2, 1);
  g.translate(0, 0, 0.5);
  // z grows backward here while the flame runs along -Z: turn the faces so the outside stays the front.
  const index = g.index.array;
  for (let i = 0; i < index.length; i += 3) [index[i], index[i + 1]] = [index[i + 1], index[i]];
  return g;
}

/**
 * @param {THREE.Vector3[]} tips exhaust tip positions in `parent` space; flames point along -Z
 * @param {THREE.Object3D} parent usually the car model group (may be scaled)
 * @param {{ light?: boolean }} [opts]
 */
export function createFlames(tips, parent, { light = true } = {}) {
  const rand = rng(0x5eed + tips.length);
  // Work in metres even if the parent is scaled.
  parent.updateWorldMatrix(true, false);
  const ws = parent.getWorldScale(new THREE.Vector3());
  const inv = new THREE.Vector3(1 / (ws.x || 1), 1 / (ws.y || 1), 1 / (ws.z || 1));

  const root = new THREE.Group();
  root.name = 'flames';
  parent.add(root);

  const geometry = flameGeometry();
  const color = (c) => ({ value: new THREE.Vector3().fromArray(c) });
  const shared = {
    uTime: { value: 0 }, uFlick: { value: 1 }, uStep: { value: 0 }, uNoise: { value: flameNoise() },
    uJetCore: color(JET_CORE), uJetEdge: color(JET_EDGE), uJetTip: color(JET_TIP), uPopCore: color(POP_CORE), uPopEdge: color(POP_EDGE),
  };
  const makeFlame = (tip, i) => {
    const material = new THREE.ShaderMaterial({
      name: 'flame',
      vertexShader: VERT, fragmentShader: FRAG,
      uniforms: {
        ...shared,
        uSeed: { value: i * 7.31 + 1.7 }, uBox: { value: new THREE.Vector3(0.1, 0.01, 0.3) }, uJet: { value: new THREE.Vector4() },
        uPop: { value: [new THREE.Vector4(), new THREE.Vector4()] }, uPopKind: { value: [new THREE.Vector2(), new THREE.Vector2()] },
      },
      // Light of the flame on top of a background it partly covers.
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.copy(tip);
    mesh.scale.copy(inv);
    mesh.frustumCulled = false;
    mesh.visible = false;
    mesh.renderOrder = 22;
    root.add(mesh);
    return {
      mesh, u: material.uniforms,
      // Meters, model origin = car-model origin.
      at: new THREE.Vector3(tip.x * ws.x, tip.y * ws.y, tip.z * ws.z),
      pops: [0, 1].map(() => ({ wait: -1, age: 0, dur: 0.1, size: 1, power: 0, blue: 0 })),
    };
  };
  let flames = tips.map(makeFlame);
  shared.uStep.value = STEP[tips.length > 2 ? 1 : 0];

  // Sparks in metres of car space; the Points object undoes the parent's scale.
  const ePos = new Float32Array(EMBERS * 3), eLife = new Float32Array(EMBERS), eSize = new Float32Array(EMBERS);
  const eVel = new Float32Array(EMBERS * 3), eAge = new Float32Array(EMBERS), eMax = new Float32Array(EMBERS).fill(1);
  const eGeo = new THREE.BufferGeometry();
  eGeo.setAttribute('position', new THREE.BufferAttribute(ePos, 3).setUsage(THREE.DynamicDrawUsage));
  eGeo.setAttribute('aVel', new THREE.BufferAttribute(eVel, 3).setUsage(THREE.DynamicDrawUsage));
  eGeo.setAttribute('aLife', new THREE.BufferAttribute(eLife, 1).setUsage(THREE.DynamicDrawUsage));
  eGeo.setAttribute('aSize', new THREE.BufferAttribute(eSize, 1).setUsage(THREE.DynamicDrawUsage));
  const eMat = new THREE.ShaderMaterial({
    name: 'flame.embers',
    vertexShader: EMBER_VERT, fragmentShader: EMBER_FRAG,
    uniforms: { uScale: { value: 540 } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const embers = new THREE.Points(eGeo, eMat);
  embers.scale.copy(inv);
  embers.frustumCulled = false;
  embers.visible = false;
  embers.renderOrder = 22;
  const vp = new THREE.Vector4();
  // Point size in pixels follows the target height (pixel ratio and resolution scale included).
  embers.onBeforeRender = (renderer, scene, camera) => {
    renderer.getCurrentViewport(vp);
    eMat.uniforms.uScale.value = vp.w * 0.5 * (camera.projectionMatrix.elements[5] || 1);
  };
  root.add(embers);
  let nextEmber = 0, embersAlive = 0;

  let lamp = null;
  const center = new THREE.Vector3();
  const placeLamp = (list) => {
    center.set(0, 0, 0);
    for (const t of list) center.add(t);
    if (list.length) center.multiplyScalar(1 / list.length);
    lamp?.position.set(center.x, center.y + 0.02 * inv.y, center.z - LIGHT_BACK * inv.z);
  };
  if (light) {
    lamp = new THREE.PointLight(0xffffff, 0, LIGHT_RANGE, 2);
    lamp.name = 'flames.light';
    lamp.castShadow = false;
    placeLamp(tips);
    // Outside the flame group: hiding the flames must never take the light out of the light count.
    parent.add(lamp);
  }
  const nitroLamp = new THREE.Color(0.45, 0.6, 1), popLamp = new THREE.Color(1, 0.5, 0.15);

  let lampBlue = 0; // how much of the light of the balls is the blue one of an ignition
  let shine = 0;    // of all flames, also while they are hidden
  let blueness = 0; // share of nitro in it
  let time = 0, burn = 0, offTime = Infinity, flash = 0, hidden = false, flickAt = 0;
  const jetLook = {}, popLook = {};

  function spawnEmber(at, power, nitro) {
    const i = nextEmber;
    nextEmber = (nextEmber + 1) % EMBERS;
    if (eLife[i] <= 0) embersAlive++;
    ePos[i * 3] = at.x + (rand() - 0.5) * 0.05;
    ePos[i * 3 + 1] = at.y + (rand() - 0.5) * 0.05;
    ePos[i * 3 + 2] = at.z - 0.04;
    eVel[i * 3] = (rand() - 0.5) * 3;
    eVel[i * 3 + 1] = (rand() - 0.35) * 2.6;
    eVel[i * 3 + 2] = -((nitro ? 6 : 3.5) + rand() * 6 * (0.4 + power));
    eAge[i] = 0;
    eMax[i] = EMBER_LIFE[0] + rand() * (EMBER_LIFE[1] - EMBER_LIFE[0]);
    eLife[i] = 1;
    eSize[i] = 0.005 + rand() * 0.006;
  }

  function stepEmbers(dt) {
    if (embersAlive === 0) return;
    const drag = Math.exp(-4.5 * dt);
    embersAlive = 0;
    for (let i = 0; i < EMBERS; i++) {
      if (eLife[i] <= 0) continue;
      eAge[i] += dt;
      const left = 1 - eAge[i] / eMax[i];
      if (left <= 0) { eLife[i] = 0; continue; }
      embersAlive++;
      eVel[i * 3] *= drag; eVel[i * 3 + 2] *= drag;
      eVel[i * 3 + 1] = eVel[i * 3 + 1] * drag - 6 * dt;
      ePos[i * 3] += eVel[i * 3] * dt;
      ePos[i * 3 + 1] += eVel[i * 3 + 1] * dt;
      ePos[i * 3 + 2] += eVel[i * 3 + 2] * dt;
      eLife[i] = Math.pow(left, 1.4);
    }
    eGeo.attributes.position.needsUpdate = true;
    eGeo.attributes.aVel.needsUpdate = true;
    eGeo.attributes.aLife.needsUpdate = true;
    eGeo.attributes.aSize.needsUpdate = true;
  }

  /** Light a ball: in the free slot of the tip, else in the older one. */
  function lightBall(f, dur, size, power, blue) {
    const [a, b] = f.pops, done = (p) => (p.wait < 0 ? 99 : p.wait > 0 ? 0 : p.age / p.dur);
    const p = done(b) > done(a) ? b : a;
    p.wait = rand() * POP_DELAY;
    p.age = 0; p.dur = dur; p.size = size; p.power = power; p.blue = blue;
    f.u.uPopKind.value[p === a ? 0 : 1].set(blue, rand() * 16);
  }

  /** Age one ball and hand it to the shader. @returns {number} its brightness for the light */
  function stepBall(p, out, h) {
    out.w = 0;
    if (p.wait < 0) return 0;
    // Time left over from the delay already ages the ball.
    const used = Math.min(p.wait, h);
    p.wait -= used;
    if (p.wait > 0) return 0;
    p.age += h - used;
    const t = p.age / p.dur;
    if (t >= SOOT) { p.wait = -1; return 0; }
    const look = flameLook('pop', t, popLook), old = Math.max(0, t - 1);
    // Burnt out, the puff drifts on and spreads slowly.
    out.set((look.out + 0.05 * old) * p.size, (look.width + 0.022 * old) * p.size, t, p.power);
    const glow = t < 1 ? look.glow * p.power : 0;
    lampBlue = Math.max(lampBlue, glow * p.blue);
    return glow;
  }

  function clearAll() {
    burn = 0; flash = 0; offTime = Infinity; shine = 0;
    for (const f of flames) {
      for (const p of f.pops) p.wait = -1;
      for (const v of f.u.uPop.value) v.w = 0;
      f.u.uJet.value.x = 0;
      f.mesh.visible = false;
    }
    eLife.fill(0);
    embersAlive = 0;
    eGeo.attributes.aLife.needsUpdate = true;
    embers.visible = false;
    if (lamp) lamp.intensity = 0;
  }

  return {
    /** The glow light, or null with { light: false }. Always in the scene; intensity 0 when idle. */
    light: lamp,
    /** How bright the flames are, about 0..2, also from the cockpit: for walls that work out this light themselves (world.tunnels.flash). */
    get shine() { return shine; },
    /** Colour of that light: 0 the orange of the pops, 1 the blue of the nitro. */
    get blueness() { return blueness; },

    /**
     * Other exhaust tips (a body part change): one flame per tip, the light moves to their middle and stays the only one.
     * Running flames and sparks go out.
     */
    setTips(next) {
      clearAll();
      const old = flames;
      flames = next.map(makeFlame);
      shared.uStep.value = STEP[next.length > 2 ? 1 : 0];
      // The old ones go last: the shader program is never without a user, so three.js keeps it.
      for (const f of old) { root.remove(f.mesh); f.mesh.material.dispose(); }
      placeLamp(next);
    },

    /** Pool sizes, constant until setTips() (for tests and debugging). */
    get pools() { return { bursts: flames.length, embers: EMBERS }; },

    /**
     * Advance the flames. dt = 0 freezes them (pause) but keeps them drawn.
     * @param {number} dt s
     * @param {number} nitroPower 0..1, the car's boosting; smoothed here
     * @param {number} [rpm] engine speed 0..1: the jet flickers with it
     */
    update(dt, nitroPower, rpm = 0.75) {
      const h = dt > 0 && Number.isFinite(dt) ? Math.min(dt, 0.1) : 0;
      const want = clamp01(nitroPower);
      if (h > 0) {
        time += h;
        shared.uTime.value = time % 64; // the noise repeats every 16 units; high numbers would lose precision
        flickAt += h * (30 + 75 * clamp01(rpm));
        if (want > 0.02 && burn <= 0.02 && offTime >= REIGNITE_GAP) {
          flash = 1;
          for (const f of flames) {
            lightBall(f, IGNITE.dur, IGNITE.size * (0.9 + 0.2 * rand()), IGNITE.power, 1);
            for (let k = 0; k < IGNITE.embers; k++) spawnEmber(f.at, 1, true);
          }
        }
        // Nitro lights fast and dies a little slower.
        burn += (want - burn) * (1 - Math.exp(-(want > burn ? 22 : 12) * h));
        offTime = want > 0.02 ? 0 : offTime + h;
        flash = Math.max(0, flash - h / IGNITE.time);
        stepEmbers(h);
      }

      const shake = Math.sin(flickAt) * Math.sin(flickAt * 0.39 + 1.3);
      const flick = 0.9 + 0.1 * shake;
      shared.uFlick.value = flick;
      const jet = burn > 0.005 ? flameLook('nitro', burn, jetLook) : null;
      const jetLen = jet ? jet.length * (1 + IGNITE.stretch * flash) * (1 + 0.06 * shake) : 0;
      let lampPop = 0;
      lampBlue = 0;
      for (const f of flames) {
        const u = f.u, a = u.uPop.value[0], b = u.uPop.value[1];
        lampPop = Math.max(lampPop, stepBall(f.pops[0], a, h), stepBall(f.pops[1], b, h));
        const on = !hidden && (jet !== null || a.w > 0 || b.w > 0);
        f.mesh.visible = on;
        if (!on) continue;
        if (jet) u.uJet.value.set(burn, jetLen, jet.width, 0.75 + 0.25 * burn);
        else u.uJet.value.x = 0;
        // The box just holds everything: torn edges reach about 1.6 radii out.
        let wide = jet ? 0.12 : 0, back = jet ? jetLen + AIR * burn : 0;
        for (const p of u.uPop.value) if (p.w > 0) { wide = Math.max(wide, p.y * 1.65); back = Math.max(back, p.x + p.y * 2.3); }
        u.uBox.value.set(wide, 0.01, back);
      }
      embers.visible = !hidden && embersAlive > 0;
      shine = (0.35 * burn * (1 + 0.5 * flash) + lampPop) * flick;
      blueness = burn + lampPop > 0 ? Math.min(1, (burn + lampBlue) / (burn + lampPop)) : 0;

      if (lamp) {
        const sum = burn + lampPop;
        if (sum < 0.004) lamp.intensity = 0;
        else {
          lamp.color.copy(popLamp).lerp(nitroLamp, blueness);
          lamp.intensity = hidden ? 0 : (LIGHT_NITRO * burn * (1 + 0.5 * flash) + LIGHT_POP * lampPop) * flick;
        }
      }
    },

    /**
     * Fire one pop on every tip: small per-tip delay, ±20 % size jitter, a few sparks.
     * @param {number} intensity 0..1
     * @param {boolean} [first] the bang that opens a lift: the biggest
     * @param {boolean} [lift] any pop of a lift
     */
    flare(intensity, first = false, lift = false) {
      const power = clamp01(intensity);
      if (power <= 0) return;
      for (const f of flames) {
        const dur = (POP_DUR[0] + (POP_DUR[1] - POP_DUR[0]) * clamp01(0.1 + 0.75 * power + 0.15 * rand())) * (first ? FIRST.dur : 1) * (lift ? LIFT.dur : 1);
        const size = (1 + (rand() * 2 - 1) * POP_JITTER) * (0.55 + 0.6 * power) * (first ? FIRST.size : 1) * (lift ? LIFT.size : 1);
        lightBall(f, dur, size, (0.6 + 0.4 * power) * (first ? FIRST.glow : 1) * (lift ? LIFT.glow : 1), 0);
        const n = Math.round(power * 3 + rand()) + (first ? FIRST.embers : 0) + (lift ? LIFT.embers : 0);
        for (let k = 0; k < n; k++) spawnEmber(f.at, power, false);
      }
    },

    /** Put everything out at once: no burst pending, no spark, light at 0 (restart, respawn, car change). */
    reset() { clearAll(); },

    /** Hide the flames (cockpit view). The light stays in the scene at intensity 0. */
    setHidden(on) {
      hidden = !!on;
      if (hidden) {
        for (const f of flames) f.mesh.visible = false;
        embers.visible = false;
        if (lamp) lamp.intensity = 0;
      }
    },

    /**
     * Compile the flame and spark shaders and upload the noise now, so the first nitro or pop never stalls a run.
     * Uses a float target like the scene pass of js/fx/post.js, so the program matches what is drawn.
     */
    compile(renderer, camera) {
      let top = parent;
      while (top.parent) top = top.parent;
      const was = [root.visible, embers.visible, ...flames.map((f) => f.mesh.visible)];
      root.visible = true; embers.visible = true;
      for (const f of flames) f.mesh.visible = true;
      const prev = renderer.getRenderTarget();
      const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
      try {
        renderer.initTexture(shared.uNoise.value);
        renderer.setRenderTarget(target);
        renderer.compile(root, camera, top);
      } finally {
        renderer.setRenderTarget(prev);
        target.dispose();
        root.visible = was[0]; embers.visible = was[1];
        flames.forEach((f, i) => { f.mesh.visible = was[i + 2]; });
      }
    },

    dispose() {
      parent.remove(root);
      if (lamp) { parent.remove(lamp); lamp.dispose(); }
      geometry.dispose();
      for (const f of flames) f.mesh.material.dispose();
      eGeo.dispose();
      eMat.dispose();
    },
  };
}
