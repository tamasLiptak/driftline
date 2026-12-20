// DRIFTLINE exhaust flames: a long blue nitro jet and short orange lift-off pops on every exhaust tip,
// embers, and one light (or nothing) for the glow. Layered shader flames, not a particle cloud.
//
// Per tip one mesh, one draw: four layers in one geometry share the shader.
//   0, 3  outer tongues: axial billboards (stretched backward along the pipe, turned toward the camera),
//         noise-torn edges scrolling back with the gas, two seeds so the edge never repeats
//   1     core: narrow, white-hot near the pipe; on nitro it carries fixed shock diamonds
//   2     mouth: a round glow facing the camera at the pipe, so the flame has a body seen end-on
// Embers: one Points object per car, a fixed pool of 24, blown back in car space, gone within 0.3 s.
// Light: one PointLight per car, made at once and never removed (three.js recompiles every lit material
// when the light count changes), intensity 0 when idle, no shadows, 4 m range. Measured 2026-12-17 on an
// RTX 4060, 1920x1080, nitro and pops: the light costs 0.10 ms on Medium and 0.09 ms on High (mean of
// 500 frames, light in vs out of the light count), under the 0.3 ms that would call for a fake glow.
//
// Nothing here is built or compiled after compile(): pools are fixed, flares only move numbers. setTips() (a body part
// change in the garage) makes new flame materials of the same shader, which three.js finds in its program cache.
// Importing this module must not touch WebGL: tests build flames in Node.
import * as THREE from 'three';
import { REIGNITE_GAP } from '../fx/nitro.js';

const EMBERS = 24;
const POP_DELAY = 0.025;     // s, largest per-tip delay of a pop
const POP_JITTER = 0.2;      // ± size jitter of a pop per tip
const POP_DUR = [0.06, 0.12]; // s, burst length from weak to strong
/** The first pop of a lift: bigger, longer, brighter, more embers. */
const FIRST = { size: 1.35, dur: 1.4, glow: 1.35, embers: 3 };
const EMBER_LIFE = [0.16, 0.3];
const LIGHT_RANGE = 4;       // m
const LIGHT_NITRO = 1.2;     // cd at full burn
const LIGHT_POP = 2.4;       // cd at the peak of a full pop
const LIGHT_BACK = 0.35;     // m behind the pipes
const IGNITE_FLASH = 0.25;   // s, length of the extra burst when nitro lights after a pause
const NITRO_TIP = [1.0, 0.42, 0.12];   // orange at the end of the blue jet

const clamp01 = (v) => (v > 1 ? 1 : v > 0 ? v : 0); // NaN -> 0
const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** Brightness of a pop over its life, 0..1: a fast swell to 20 %, then a decay. */
const popGlow = (t) => (t < 0.2 ? t / 0.2 : Math.pow(1 - (t - 0.2) / 0.8, 1.6));

/**
 * The look of a flame, pure. Nitro: t = burn power 0..1. Pop: t = the burst's age 0..1.
 * Colours are linear HDR, before the brightness `glow` (0..1) is applied. `width` is the half-width in m.
 * @param {'nitro'|'pop'} kind
 * @param {number} t
 * @returns {{ length: number, width: number, glow: number, core: number[], edge: number[] }}
 */
export function flameLook(kind, t) {
  t = clamp01(t);
  if (kind === 'pop') {
    const g = popGlow(t);
    return {
      length: 0.2 + 0.25 * g,
      width: 0.06 + 0.04 * g,
      glow: g,
      core: [3.2, 2.2, 0.9],                 // yellow-white
      edge: mix3([2.6, 0.75, 0.12], [1.4, 0.28, 0.05], t), // orange, darker as it dies
    };
  }
  return {
    length: 0.3 + 0.55 * t,
    width: 0.05 + 0.025 * t,
    glow: t,
    core: [0.18, 0.75, 3.6],                 // hot blue (little red: tone mapping turns bright blue violet)
    edge: [0.32, 0.1, 1.6],                  // violet
  };
}

const VERT = /* glsl */`
  attribute float aLayer;
  uniform float uLen, uWidth, uTime, uSeed;
  varying vec2 vQ;
  varying float vLayer;
  void main() {
    vQ = uv;
    vLayer = aLayer;
    vec4 a = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
    if (aLayer > 1.5 && aLayer < 2.5) {
      // Mouth: a disc facing the camera, slightly toward it so the pipe does not cut it.
      vec3 toCam = normalize(-a.xyz);
      a.xyz += toCam * 0.06;
      a.xy += (uv - 0.5) * 2.0 * uWidth * 2.1;
      gl_Position = projectionMatrix * a;
      return;
    }
    float len = uLen * (aLayer < 0.5 ? 1.0 : aLayer < 1.5 ? 0.78 : 0.9);
    vec4 b = modelViewMatrix * vec4(0.0, 0.0, -len, 1.0);
    vec2 d = b.xy - a.xy;
    float l = length(d);
    d = l > 1e-4 ? d / l : vec2(0.0, 1.0);
    float t = uv.x;
    // Width profile: opens out of the pipe, widest at a third, tapers to a point.
    float w = uWidth * (aLayer < 0.5 ? 1.35 : aLayer < 1.5 ? 0.7 : 1.15);
    w *= (0.55 + 1.6 * t) * (1.0 - t * t * 0.85) / (0.55 + 1.6 * 0.4);
    vec4 p = mix(a, b, t);
    p.xy += vec2(-d.y, d.x) * (uv.y - 0.5) * 2.0 * w;
    // Seen end-on the projected flame is short: grow it along its screen direction so it keeps a body.
    float shortBy = max(0.0, uWidth * 3.0 - l);
    p.xy += d * (t - 0.25) * shortBy;
    gl_Position = projectionMatrix * p;
  }
`;

const FRAG = /* glsl */`
  uniform float uTime, uSeed, uGlow, uNitro, uFlick;
  uniform vec3 uCore, uEdge, uTip;
  varying vec2 vQ;
  varying float vLayer;
  float h(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
  float n(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(h(i), h(i + vec2(1.0, 0.0)), f.x), mix(h(i + vec2(0.0, 1.0)), h(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  float fbm(vec2 p) { return 0.55 * n(p) + 0.3 * n(p * 2.13 + 7.1) + 0.15 * n(p * 4.37 + 3.3); }
  void main() {
    float t = vQ.x, y = (vQ.y - 0.5) * 2.0;
    // Gas runs backward: nitro fast and fine, pops slower and lumpier.
    float speed = mix(9.0, 22.0, uNitro);
    vec3 col;
    if (vLayer > 1.5 && vLayer < 2.5) {
      float r = length((vQ - 0.5) * 2.0);
      float g = exp(-r * r * 6.0) * (1.0 - smoothstep(0.7, 1.0, r));
      col = mix(uEdge, uCore * 1.3, exp(-r * r * 18.0)) * g * 0.75;
    } else if (vLayer > 0.5 && vLayer < 1.5) {
      float w = fbm(vec2(t * 6.0 - uTime * speed, uSeed));
      float body = 1.0 - smoothstep(0.15, 0.75 + 0.2 * w, abs(y));
      float along = smoothstep(0.0, 0.04, t) * (1.0 - smoothstep(0.35 + 0.25 * w, 0.95, t));
      // Shock diamonds: fixed bright knots along the nitro core, pinched in the middle, fading backward.
      float k = pow(0.5 + 0.5 * cos(6.2832 * (t * 5.2 - 0.18)), 5.0) * (1.0 - smoothstep(0.15, 0.8, t));
      float pinch = 1.0 - smoothstep(0.0, 0.5 - 0.25 * k, abs(y));
      float diamonds = k * pinch * uNitro * 3.5;
      // White-hot at the pipe, the look's core colour further back.
      vec3 hot = mix(vec3(dot(uCore, vec3(0.33))) * 1.5, uCore, smoothstep(0.0, 0.35, t));
      col = hot * body * along * mix(1.0, 0.4 + diamonds, uNitro) * 0.9;
    } else {
      float s = uSeed + vLayer * 13.7;
      float w = fbm(vec2(t * 3.2 - uTime * speed, y * 1.7 + s));
      float w2 = n(vec2(t * 9.0 - uTime * speed * 1.6, y * 3.0 - s));
      float edge = abs(y) + (w - 0.5) * 1.1 * (0.3 + t) + (w2 - 0.5) * 0.3;
      float body = 1.0 - smoothstep(0.2, 0.9, edge);
      float along = smoothstep(0.0, 0.08, t) * (1.0 - smoothstep(0.35 + 0.5 * w, 1.0, t));
      // Lumps of burning gas travelling back: brightness breaks up along the flame.
      float lumps = 0.45 + 0.9 * fbm(vec2(t * 5.0 - uTime * speed * 1.2, y * 0.8 + s * 2.0));
      // Core colour near the pipe and the axis, edge colour outside, tip colour at the end.
      vec3 c = mix(uCore * 0.7, uEdge, smoothstep(0.15, 0.85, abs(y) + t * 0.6));
      c = mix(c, uTip, smoothstep(0.55, 0.95, t + (w - 0.5) * 0.35) * 0.85);
      col = c * body * along * lumps * (vLayer > 2.5 ? 0.4 : 0.6);
    }
    gl_FragColor = vec4(col * uGlow * uFlick, 1.0);
  }
`;

const EMBER_VERT = /* glsl */`
  attribute float aLife;
  attribute float aSize;
  uniform float uScale;
  varying float vLife;
  void main() {
    vLife = aLife;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aLife > 0.0 ? max(1.0, aSize * uScale / max(0.1, -mv.z)) : 0.0;
    gl_Position = projectionMatrix * mv;
  }
`;
const EMBER_FRAG = /* glsl */`
  varying float vLife;
  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float a = smoothstep(0.5, 0.0, length(c));
    if (vLife <= 0.0 || a <= 0.0) discard;
    vec3 col = mix(vec3(1.6, 0.35, 0.05), vec3(3.0, 2.0, 0.9), vLife);
    gl_FragColor = vec4(col * a * vLife, 1.0);
  }
`;

/** One geometry of all four layers: uv.x runs back along the flame, uv.y across, aLayer picks the layer. */
function flameGeometry() {
  const SEG = 10;
  const pos = [], uv = [], layer = [], index = [];
  const strip = (id) => {
    const base = pos.length / 3;
    for (let i = 0; i <= SEG; i++) {
      for (let j = 0; j < 2; j++) { pos.push(0, 0, 0); uv.push(i / SEG, j); layer.push(id); }
    }
    for (let i = 0; i < SEG; i++) {
      const a = base + i * 2;
      index.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  };
  strip(0); strip(1); strip(3);
  const base = pos.length / 3;
  for (const [u, v] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { pos.push(0, 0, 0); uv.push(u, v); layer.push(2); }
  index.push(base, base + 1, base + 2, base + 2, base + 1, base + 3);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aLayer', new THREE.Float32BufferAttribute(layer, 1));
  g.setIndex(index);
  return g;
}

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
  const shared = { uTime: { value: 0 }, uTip: { value: new THREE.Color().fromArray(NITRO_TIP) } };
  const makeFlame = (tip, i) => {
    const material = new THREE.ShaderMaterial({
      name: 'flame',
      vertexShader: VERT, fragmentShader: FRAG,
      uniforms: {
        uTime: shared.uTime, uTip: shared.uTip,
        uSeed: { value: i * 7.31 + 1.7 }, uLen: { value: 0.3 }, uWidth: { value: 0.05 },
        uGlow: { value: 0 }, uNitro: { value: 0 }, uFlick: { value: 1 },
        uCore: { value: new THREE.Color() }, uEdge: { value: new THREE.Color() },
      },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide, forceSinglePass: true, toneMapped: true,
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
      pop: { wait: -1, age: 0, dur: 0.1, size: 1, power: 0 },
    };
  };
  let flames = tips.map(makeFlame);

  // Embers in metres of car space; the Points object undoes the parent's scale.
  const ePos = new Float32Array(EMBERS * 3), eLife = new Float32Array(EMBERS), eSize = new Float32Array(EMBERS);
  const eVel = new Float32Array(EMBERS * 3), eAge = new Float32Array(EMBERS), eMax = new Float32Array(EMBERS).fill(1);
  const eGeo = new THREE.BufferGeometry();
  eGeo.setAttribute('position', new THREE.BufferAttribute(ePos, 3).setUsage(THREE.DynamicDrawUsage));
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
    lamp?.position.set(center.x, center.y + 0.08 * inv.y, center.z - LIGHT_BACK * inv.z);
  };
  if (light) {
    lamp = new THREE.PointLight(0xffffff, 0, LIGHT_RANGE, 2);
    lamp.name = 'flames.light';
    lamp.castShadow = false;
    placeLamp(tips);
    // Outside the flame group: hiding the flames must never take the light out of the light count.
    parent.add(lamp);
  }
  const lampColor = new THREE.Color(), nitroLamp = new THREE.Color(0.45, 0.6, 1), popLamp = new THREE.Color(1, 0.5, 0.15);

  let time = 0, burn = 0, offTime = Infinity, flash = 0, hidden = false;

  function spawnEmber(at, power, nitro) {
    const i = nextEmber;
    nextEmber = (nextEmber + 1) % EMBERS;
    if (eLife[i] <= 0) embersAlive++;
    ePos[i * 3] = at.x + (rand() - 0.5) * 0.06;
    ePos[i * 3 + 1] = at.y + (rand() - 0.5) * 0.04;
    ePos[i * 3 + 2] = at.z - 0.05;
    const back = (nitro ? 5 : 2.5) + rand() * 3.5 * (0.5 + power);
    eVel[i * 3] = (rand() - 0.5) * 2.4;
    eVel[i * 3 + 1] = 0.2 + rand() * 1.4;
    eVel[i * 3 + 2] = -back;
    eAge[i] = 0;
    eMax[i] = EMBER_LIFE[0] + rand() * (EMBER_LIFE[1] - EMBER_LIFE[0]);
    eLife[i] = 1;
    eSize[i] = 0.012 + rand() * 0.018;
  }

  function stepEmbers(dt) {
    if (embersAlive === 0) return;
    const drag = Math.exp(-3.5 * dt);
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
    eGeo.attributes.aLife.needsUpdate = true;
    eGeo.attributes.aSize.needsUpdate = true;
  }

  function clearAll() {
    burn = 0; flash = 0; offTime = Infinity;
    for (const f of flames) {
      f.pop.wait = -1; f.pop.power = 0;
      f.u.uGlow.value = 0;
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

    /**
     * Other exhaust tips (a body part change): one flame per tip, the light moves to their middle and stays the only one.
     * Running flames and embers go out.
     */
    setTips(next) {
      clearAll();
      for (const f of flames) { root.remove(f.mesh); f.mesh.material.dispose(); }
      flames = next.map(makeFlame);
      placeLamp(next);
    },

    /** Pool sizes, constant until setTips() (for tests and debugging). */
    get pools() { return { bursts: flames.length, embers: EMBERS }; },

    /**
     * Advance the flames. dt = 0 freezes them (pause) but keeps them drawn.
     * @param {number} dt s
     * @param {number} nitroPower 0..1, the car's boosting; smoothed here
     */
    update(dt, nitroPower) {
      const h = dt > 0 && Number.isFinite(dt) ? Math.min(dt, 0.1) : 0;
      const want = clamp01(nitroPower);
      if (h > 0) {
        time += h;
        shared.uTime.value = time % 1000;
        // Nitro lights fast and dies a little slower. A lighting after a pause gets a flash and embers.
        if (want > 0.02 && burn <= 0.02 && offTime >= REIGNITE_GAP) {
          flash = 1;
          for (const f of flames) for (let k = 0; k < 4; k++) spawnEmber(f.at, 1, true);
        }
        burn += (want - burn) * (1 - Math.exp(-(want > burn ? 22 : 12) * h));
        offTime = want > 0.02 ? 0 : offTime + h;
        flash = Math.max(0, flash - h / IGNITE_FLASH);
        stepEmbers(h);
      }

      const flick = 0.88 + 0.12 * Math.sin(time * 61.0) * Math.sin(time * 23.7 + 1.3);
      const nitro = burn > 0.005 ? flameLook('nitro', burn) : null;
      const nGlow = nitro ? nitro.glow * (1 + 0.5 * flash) : 0;
      let lampNitro = nGlow, lampPop = 0;
      for (const f of flames) {
        const p = f.pop;
        let pGlow = 0, pop = null;
        if (p.wait >= 0) {
          // Time left over from the delay already ages the burst.
          let step = h;
          if (p.wait > 0) {
            const used = Math.min(p.wait, step);
            p.wait -= used;
            step -= used;
          }
          if (p.wait <= 0) {
            p.wait = 0;
            p.age += step;
            const t = p.age / p.dur;
            if (t >= 1) { p.wait = -1; p.power = 0; }
            else {
              pop = flameLook('pop', t);
              pGlow = pop.glow * p.power;
            }
          }
        }
        lampPop = Math.max(lampPop, pGlow);
        const on = !hidden && (nGlow > 0.004 || pGlow > 0.004);
        f.mesh.visible = on;
        if (!on) { f.u.uGlow.value = 0; continue; }
        const u = f.u;
        const wN = nGlow, wP = pGlow, sum = wN + wP;
        const nLen = nitro ? nitro.length * (1 + 0.2 * flash) : 0, pLen = pop ? pop.length * p.size : 0;
        u.uLen.value = Math.max(nLen * Math.min(1, wN * 6), pLen);
        u.uWidth.value = (nitro && pop) ? Math.max(nitro.width, pop.width * p.size) : nitro ? nitro.width : pop.width * p.size;
        u.uNitro.value = wN / sum;
        u.uGlow.value = Math.min(1.6, sum);
        u.uFlick.value = flick;
        const a = wN / sum;
        const core = nitro && pop ? mix3(pop.core, nitro.core, a) : (nitro ?? pop).core;
        const edge = nitro && pop ? mix3(pop.edge, nitro.edge, a) : (nitro ?? pop).edge;
        u.uCore.value.fromArray(core);
        u.uEdge.value.fromArray(edge);
      }
      embers.visible = !hidden && embersAlive > 0;

      if (lamp) {
        const sum = lampNitro + lampPop;
        if (hidden || sum < 0.004) lamp.intensity = 0;
        else {
          lampColor.copy(popLamp).lerp(nitroLamp, lampNitro / sum);
          lamp.color.copy(lampColor);
          lamp.intensity = (LIGHT_NITRO * lampNitro + LIGHT_POP * lampPop) * flick;
        }
      }
    },

    /**
     * Fire one lift-off pop on every tip: small per-tip delay, ±20 % size jitter, a few embers.
     * @param {number} intensity 0..1
     */
    flare(intensity, first = false) {
      const power = clamp01(intensity);
      if (power <= 0) return;
      for (const f of flames) {
        const p = f.pop;
        // A new pop replaces a weaker or fading one; a strong one still swelling keeps going.
        if (!first && p.wait === 0 && p.age / p.dur < 0.3 && p.power >= 0.55 + 0.45 * power) continue;
        p.wait = rand() * POP_DELAY;
        p.age = 0;
        p.dur = (POP_DUR[0] + (POP_DUR[1] - POP_DUR[0]) * clamp01(0.25 + 0.6 * power + 0.15 * rand())) * (first ? FIRST.dur : 1);
        p.size = (1 + (rand() * 2 - 1) * POP_JITTER) * (0.8 + 0.2 * power) * (first ? FIRST.size : 1);
        p.power = (0.55 + 0.45 * power) * (first ? FIRST.glow : 1);
        const n = 1 + Math.round(power * 2 + rand()) + (first ? FIRST.embers : 0);
        for (let k = 0; k < n; k++) spawnEmber(f.at, power, false);
      }
    },

    /** Put everything out at once: no burst pending, no ember, light at 0 (restart, respawn, car change). */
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
     * Compile the flame and ember shaders now, so the first nitro or pop never compiles mid-race.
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
