// What goes on far away: towers near the motorway, a big wheel, an airship, airliners on their way in, a helicopter with its
// searchlight, beams over the city, fireworks. Few triangles, few draw calls, and nothing here is in reach of the road.
import * as THREE from 'three';
import '../haze.js';
import { seeded } from '../noise.js';
import { Steel } from './build.js';
import { SKIN } from './materials.js';
import { SEA_LEVEL, FIREWORKS } from './plan.js';
import { createGlows } from './glow.js';

/** The big wheel, straight ahead at the end of the quay: place, radius, height of the hub. */
export const WHEEL = { x: 640, z: -26, r: 46, y: 54, spokes: 20 };
/** Towers: x, z, width, depth, height. In clumps beside the motorway, so that they slide past each other. */
export const TOWERS = [];
{
  const rnd = seeded(77);
  for (const [cx, cz, n, tall] of [[-470, -590, 8, 92], [-600, -420, 5, 58], [-190, -690, 9, 120], [70, -720, 8, 100], [330, -760, 7, 74], [500, -640, 5, 52], [-730, -190, 5, 46]]) {
    for (let i = 0; i < n; i++) {
      const a = i * 2.4 + rnd(), r = 16 + 21 * Math.sqrt(i) + rnd() * 8, h = tall * (0.35 + 0.65 * rnd()) * (1 - 0.05 * i);
      TOWERS.push([cx + Math.cos(a) * r * 1.6, cz + Math.sin(a) * r * 0.7, 13 + rnd() * 15, 12 + rnd() * 10, Math.max(16, h)]);
    }
  }
}
/** A tower of one of five makes, each with parts that stand out and parts that lie back, so that light and shade move over it. */
function towerBlock(s, x, z, w, d, h, i) {
  const make = i % 5, W = SKIN.windows, tone = [[0.3, 0.28, 0.25], [0.14, 0.18, 0.21], [0.33, 0.25, 0.19], [0.22, 0.24, 0.26], [0.36, 0.35, 0.33], [0.2, 0.15, 0.13]][(i * 7) % 6], pale = tone.map((v) => Math.min(0.5, v * 1.5)), deep = tone.map((v) => v * 0.45), F = 2.9, block = (u, y, v, a, b, c, col, skin) => s.block(x + u, y, z + v, a, b, c, col, skin), top = [0.14, 0.14, 0.15];
  const crown = (y, a, c) => { block(0, y, 0, a, 1.1, c, pale); block(a * 0.14, y + 1.1, -c * 0.1, a * 0.4, 3.4, c * 0.46, top); block(-a * 0.27, y + 1.1, c * 0.16, a * 0.2, 1.9, c * 0.24, [0.24, 0.25, 0.26], SKIN.ribs); };
  block(0, 0, 0, w + 6, Math.min(9, h * 0.2), d + 6, pale, W); block(0, Math.min(9, h * 0.2), 0, w + 6.6, 0.7, d + 6.6, deep);
  if (make === 0) { // flats: a balcony round every floor, walls between neighbours, a core that rises above
    block(0, 0, 0, w, h, d, deep, W); for (let y = 9 + F; y < h - 1; y += F) { block(0, y, 0, w + 3, 0.34, d + 3, pale); for (const f of [1, -1]) { block(0, y + 0.34, f * (d / 2 + 1.42), w + 3, 0.85, 0.12, tone); block(f * (w / 2 + 1.42), y + 0.34, 0, 0.12, 0.85, d + 3, tone); } }
    const n = Math.max(2, Math.round(w / 6.5)); for (let k = 0; k <= n; k++) for (const f of [1, -1]) block((k / n - 0.5) * (w + 2.4), 9, f * (d / 2 + 0.7), 0.4, h - 9, 1.5, pale); block(0, 0, 0, w * 0.34, h + 3, d + 2.2, pale); crown(h, w * 0.8, d * 0.8);
  } else if (make === 1) { // offices: two slabs of glass, one higher, with a dark joint between them
    const l = h * 0.84; block(-w * 0.27, 0, d * 0.1, w * 0.46, h, d, tone, W); block(w * 0.27, 0, -d * 0.1, w * 0.46, l, d, tone, W); block(0, 0, 0, w * 0.1, h * 0.9, d * 0.7, [0.03, 0.035, 0.04]);
    for (const [u, v, t] of [[-w * 0.27, d * 0.1, h], [w * 0.27, -d * 0.1, l]]) { for (let k = 0; k <= 5; k++) for (const f of [1, -1]) block(u + (k / 5 - 0.5) * w * 0.46, 9, v + f * (d / 2 + 0.4), 0.5, t - 7.4, 0.9, pale); for (let y = 24; y < t - 6; y += F * 8) block(u, y, v, w * 0.46 + 1, F * 0.9, d + 1.2, deep); block(u, t, v, w * 0.46 + 1.4, 1, d + 1.4, pale); } block(-w * 0.27, h + 1, d * 0.1, w * 0.24, 3.4, d * 0.5, top);
  } else if (make === 2) { // steps: every third the building draws back and leaves a terrace
    let y = 0; for (const [k, e] of [[1, 0.36], [0.8, 0.66], [0.58, 0.88], [0.34, 1]]) { block(0, y, 0, w * k, h * e - y, d * k, tone, W); for (const f of [1, -1]) for (const g of [1, -1]) block(f * w * k * 0.5, y, g * d * k * 0.5, 1.5, h * e - y + 1.4, 1.5, pale); for (let t = y + F * 3; t < h * e - 2; t += F * 3) block(0, t, 0, w * k + 0.8, 0.5, d * k + 0.8, pale); block(0, h * e, 0, w * k + 1.2, 0.8, d * k + 1.2, pale); y = h * e; } block(0, h, 0, w * 0.18, 4, d * 0.18, top);
  } else if (make === 3) { // bays: glazed oriels stand before a wall, in the middle and at the corners
    block(0, 0, 0, w, h, d, tone, W); for (const u of [-0.36, 0, 0.36]) for (const f of [1, -1]) { block(u * w, 12, f * (d / 2 + 0.9), w * 0.17, h - 17, 1.9, pale, W); block(u * w, h - 5, f * (d / 2 + 0.9), w * 0.17 + 0.5, 0.6, 2.3, deep); } for (const f of [1, -1]) block(f * (w / 2 + 0.9), 12, 0, 1.9, h - 17, d * 0.36, pale, W);
    for (let y = 9 + F * 4; y < h; y += F * 4) block(0, y, 0, w + 0.9, 0.4, d + 0.9, deep); crown(h, w * 0.86, d * 0.86);
  } else { // a round tower, eight faces, with bands of shade at every other floor
    const n = 10, R = Math.min(w, d) * 0.56, p = (k, q, y) => [x + Math.cos(k / n * 6.2832 + 0.3) * q, y, z + Math.sin(k / n * 6.2832 + 0.3) * q], long = 2 * R * Math.sin(Math.PI / n);
    for (let k = 0; k < n; k++) { s.quad(p(k + 1, R, 0), p(k, R, 0), p(k, R, h), p(k + 1, R, h), tone, W, [k * long, 0, (k + 1) * long, 0, (k + 1) * long, h, k * long, h]); s.beam(p(k, R + 0.2, 9), p(k, R + 0.2, h + 2), 0.7, 0.7, pale); }
    for (let y = 9 + F * 2; y <= h + 0.1; y += F * 2) for (let k = 0; k < n; k++) { const a = [R, y], b = [R + 1.1, y]; s.quad(p(k + 1, b[0], y), p(k, b[0], y), p(k, b[0], y + 0.5), p(k + 1, b[0], y + 0.5), pale); s.quad(p(k + 1, a[0], y + 0.5), p(k + 1, b[0], y + 0.5), p(k, b[0], y + 0.5), p(k, a[0], y + 0.5), pale); s.quad(p(k + 1, b[0], y), p(k + 1, a[0], y), p(k, a[0], y), p(k, b[0], y), deep); } for (let k = 0; k < n; k++) s.quad(p(k, R, h), p(k + 1, R, h), p(k + 1, 0.01, h + 1.5), p(k, 0.01, h + 1.5), top); block(0, h, 0, R * 0.7, 4, R * 0.7, top);
  }
}
const ADD = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor };
const SHOW = FIREWORKS.every, ROCKETS = FIREWORKS.rockets, SPARKS = 84; // sparks of a rocket

/**
 * @param {object} mood
 * @param {{ time: { value: number }, glows: object[], steel: THREE.Material }} o
 * @returns {{ group: THREE.Group, shapes: THREE.BufferGeometry, update(dt: number), dispose() }} group moves, shapes stand still
 */
export function createHorizon(mood, { time, glows, steel }) {
  const group = new THREE.Group(), trash = [], keep = (x) => { trash.push(x); return x; }, rnd = seeded(2027);
  const night = !!mood.lamps, wet = Math.min(1, (mood.rain ?? 0) + (mood.wind ?? 0)), calm = 1 - wet, s = new Steel();
  const part = (g, parent = group) => { const m = new THREE.Mesh(keep(g), steel); m.renderOrder = -2; m.frustumCulled = false; parent.add(m); return m; };
  const lights = (list, parent, o) => { const g = keep(createGlows(list, time, { haze: 0.4, ...o })); g.points.frustumCulled = false; parent.add(g.points); return g; };

  // ---- towers
  TOWERS.forEach(([x, z, w, d, h], i) => {
    towerBlock(s, x, z, w, d, h, i);
    if (h > 50) { s.block(x, h + 4, z, 0.6, 13, 0.6, [0.3, 0.05, 0.03]); if (night) glows.push({ x, y: h + 18, z, color: [1.9, 0.07, 0.03], size: 3, blink: i % 2 }); }
    if (night && i % 3 === 0) { const t = [[0.25, 1.3, 1.9], [1.8, 0.5, 1.2], [1.8, 1.1, 0.35]][(i / 3) % 3]; for (let k = 0; k <= 5; k++) glows.push({ x: x + (k / 5 - 0.5) * w * 0.7, y: h + 0.6, z: z + d * 0.36 + 0.4, color: t.map((v) => v * 0.7), size: 2.6 }); }
  });


  // ---- the big wheel: it turns, its lights run around it
  const { r: R, spokes } = WHEEL, white = [0.42, 0.42, 0.42];
  for (const f of [1, -1]) for (const o of [1, -1]) s.beam([WHEEL.x + f * 5, WHEEL.y, WHEEL.z], [WHEEL.x + f * 13, 0, WHEEL.z + o * 24], 1.3, 1.3, white);
  s.box(WHEEL.x - 36, SEA_LEVEL - 3, WHEEL.z - 52, WHEEL.x + 36, 0, WHEEL.z + 52, [0.2, 0.19, 0.17], SKIN.stone); // it stands on a pier of its own
  s.box(WHEEL.x - 16, 0, WHEEL.z - 26, WHEEL.x + 16, 4, WHEEL.z + 26, [0.3, 0.28, 0.25], SKIN.windows);
  const wheel = new THREE.Group(), w = new Steel(), rim = [], turn = (a, r, x) => [x, Math.sin(a) * r, Math.cos(a) * r];
  for (let i = 0; i < 40; i++) for (const x of [-2.6, 2.6]) w.beam(turn(i * Math.PI / 20, R, x), turn((i + 1) * Math.PI / 20, R, x), 0.5, 0.5, white);
  for (let i = 0; i < spokes; i++) {
    const a = (i / spokes) * Math.PI * 2;
    for (const x of [-2.6, 2.6]) w.beam([x * 1.5, 0, 0], turn(a, R, x), 0.26, 0.26, white);
    for (let k = 1; k <= 7; k++) rim.push({ x: -2.8, y: Math.sin(a) * R * k / 7, z: Math.cos(a) * R * k / 7, color: [1, 1, 1], size: 1.7, a: i / spokes, k: k / 7 });
  }
  w.tube([[-5, 0, 0], [5, 0, 0]], 2.2, white, 12);
  for (let i = 0; i < 72; i++) { const a = (i / 72) * Math.PI * 2; rim.push({ x: -2.8, y: Math.sin(a) * R, z: Math.cos(a) * R, color: [1, 1, 1], size: 2, a: i / 72, k: 1.2 }); }
  wheel.position.set(WHEEL.x, WHEEL.y, WHEEL.z); part(w.geometry(), wheel); group.add(wheel);
  const cab = new Steel(); cab.block(0, -3.2, 0, 2.6, 2.6, 2.6, [0.5, 0.5, 0.48], SKIN.windows); cab.beam([0, -0.6, 0], [0, 0.2, 0], 0.2, 0.2, white);
  const cabins = new THREE.InstancedMesh(keep(cab.geometry()), steel, spokes), cabAt = new THREE.Matrix4(); cabins.frustumCulled = false; cabins.renderOrder = -2; trash.push(cabins); group.add(cabins);
  for (let i = 0; i < spokes; i++) cabins.setColorAt(i, new THREE.Color().setHSL((i * 0.27) % 1, 0.45, 0.35));
  const leds = night ? lights(rim, wheel) : null;

  // ---- the airship: a slow round over the bay
  const ship = new THREE.Group(), b = new Steel(), skin = [0.44, 0.45, 0.47], hull = [[-27, 0.2], [-24, 3.4], [-17, 6], [-6, 7.6], [6, 7.6], [17, 6.2], [24, 3.8], [28, 0.3]];
  b.tube(hull.map(([x]) => [x, 0, 0]), hull.map(([, r]) => r), skin, 20);
  for (const [y, z] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const a = [-26, y * 1.4, z * 1.4], c = [-17, y * 5, z * 5], d = [-20, y * 10, z * 10], e = [-27, y * 9, z * 9]; b.quad(a, c, d, e, [0.3, 0.04, 0.025]).quad(e, d, c, a, [0.3, 0.04, 0.025]); }
  b.block(2, -9.4, 0, 9, 2.4, 3, [0.2, 0.2, 0.21], SKIN.windows);
  for (const f of [1, -1]) b.mark('hagane', 0, 0.6, f * 7.9, [f, 0, 0], 26, night ? [4, 4, 4] : [1, 1, 1]);
  part(b.geometry(), ship); group.add(ship);
  if (night) lights([{ x: 2, y: -10, z: 0, color: [1.6, 0.08, 0.04], size: 1.6, blink: 1 }, { x: 28, y: 0, z: 0, color: [1.4, 1.4, 1.3], size: 1.4 }, { x: 0, y: 7.8, z: 0, color: [1.4, 1.4, 1.5], size: 1.8, blink: 1 }], ship);

  // ---- airliners on their way in, low over the bay
  const body = new Steel(), pale = [0.55, 0.56, 0.58];
  body.tube([[-20, 1.2, 0], [-16, 0.4, 0], [-8, 0, 0], [14, 0, 0], [18, -0.2, 0], [20.5, -0.6, 0]], [0.3, 1.3, 2.1, 2.1, 1.5, 0.1], pale, 12);
  for (const f of [1, -1]) { const wing = [[4, -0.8, f * 1.6], [-2, -0.8, f * 1.6], [-9, 0.6, f * 19], [-7, 0.6, f * 19]], tail = [[-15, 0.8, f * 0.6], [-18.5, 0.8, f * 0.6], [-20.5, 1.2, f * 7], [-19, 1.2, f * 7]]; for (const q of [wing, tail]) body.quad(...q, pale).quad(q[3], q[2], q[1], q[0], pale); body.tube([[3, -2.2, f * 6.4], [-1.5, -2.2, f * 6.4]], 1.05, [0.35, 0.36, 0.38], 10); }
  body.quad([-14, 1.8, 0], [-19, 1.4, 0], [-22, 8, 0], [-19.5, 8, 0], [0.03, 0.09, 0.2]).quad([-19.5, 8, 0], [-22, 8, 0], [-19, 1.4, 0], [-14, 1.8, 0], [0.03, 0.09, 0.2]);
  const planeShape = keep(body.geometry()), planes = [0, 1].map((i) => {
    const g = new THREE.Group(), m = new THREE.Mesh(planeShape, steel); m.frustumCulled = false; m.renderOrder = -2; g.add(m); group.add(g);
    if (night) lights([{ x: 5, y: -1.5, z: 0, color: [5, 4.8, 4.2], size: 7 }, { x: -8, y: 0.6, z: 19, color: [0.1, 1.9, 0.5], size: 2.4 }, { x: -8, y: 0.6, z: -19, color: [2, 0.08, 0.05], size: 2.4 }, { x: -2, y: 2.4, z: 0, color: [2.4, 0.1, 0.05], size: 3.4, blink: 1 }, { x: -21, y: 8, z: 0, color: [2.6, 2.6, 2.8], size: 3, blink: 1 }], g);
    return { g, off: i * 47, side: i };
  });

  // ---- the helicopter and the beams over the city: cones of light, soft at the edges and thin at the end
  const cone = keep(new THREE.ConeGeometry(1, 1, 28, 1, true).translate(0, -0.5, 0)); // tip at 0, opens toward -y
  const beamMaterial = (color, power) => keep(new THREE.ShaderMaterial({
    name: 'far beam', side: THREE.DoubleSide, ...ADD, uniforms: { uC: { value: new THREE.Color(...color).multiplyScalar(power * (0.35 + 0.65 * calm)) } },
    vertexShader: 'varying float vY; varying vec3 vN, vE; void main() { vY = -position.y; vec4 p = modelViewMatrix * vec4(position, 1.0); vN = normalMatrix * normalize(vec3(normal.x, 0.0, normal.z)); vE = p.xyz; gl_Position = projectionMatrix * p; }',
    fragmentShader: 'uniform vec3 uC; varying float vY; varying vec3 vN, vE; void main() { float e = abs(dot(normalize(vN), normalize(vE))), a = e * e * smoothstep(1.0, 0.25, vY) / (0.12 + 2.2 * vY); gl_FragColor = vec4(uC * a, 1.0); }',
  }));
  const heli = new THREE.Group(), h = new Steel(), dark = [0.03, 0.06, 0.11];
  h.tube([[5, 0, 0], [3.6, 0, 0], [0, 0.2, 0], [-2.6, 0.5, 0], [-9.5, 1, 0]], [0.2, 1.3, 1.6, 1, 0.22], dark, 10); h.block(-9.6, 0.6, 0, 1, 2.6, 0.15, dark); h.beam([0, 1.7, 0], [0, 2.4, 0], 0.3, 0.3, dark);
  const blades = new Steel(); for (const a of [0, Math.PI / 2]) { const c = Math.cos(a) * 6.4, n = Math.sin(a) * 6.4; blades.beam([-c, 2.4, -n], [c, 2.4, n], 0.35, 0.05, dark); }
  part(h.geometry(), heli); const rotor = part(blades.geometry(), heli); group.add(heli);
  let search = null; const swing = [];
  if (night) {
    lights([{ x: 0, y: 2.9, z: 0, color: [2, 0.08, 0.04], size: 2, blink: 1 }, { x: -10, y: 1.4, z: 0, color: [1.8, 1.8, 2], size: 1.7, blink: 1 }, { x: 4.6, y: -1.3, z: 0, color: [3.6, 3.9, 4.4], size: 3 }], heli);
    search = new THREE.Mesh(cone, beamMaterial([0.75, 0.86, 1], 0.17)); search.scale.set(11, 100, 11); search.position.set(4.6, -1.3, 0); search.frustumCulled = false; search.renderOrder = 5; heli.add(search);
    const ray = beamMaterial([0.6, 0.72, 1], 0.1);
    for (const [x, z] of [[-240, -735], [-205, -735], [110, -770], [145, -770]]) { const m = new THREE.Mesh(cone, ray); m.position.set(x, 12, z); m.scale.set(26, 520, 26); m.frustumCulled = false; m.renderOrder = -3; group.add(m); swing.push(m); }
  }

  // ---- fireworks over the city, and over the bay the next time
  if (night && calm > 0.5) {
    const n = ROCKETS * SPARKS, dir = new Float32Array(n * 4), of = new Float32Array(n);
    for (let i = 0; i < n; i++) { const y = rnd() * 2 - 1, a = rnd() * 6.2832, q = Math.sqrt(1 - y * y); dir.set([q * Math.cos(a), y, q * Math.sin(a), rnd()], i * 4); of[i] = Math.floor(i / SPARKS); }
    const g = keep(new THREE.BufferGeometry()); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('aDir', new THREE.BufferAttribute(dir, 4)); g.setAttribute('aOf', new THREE.BufferAttribute(of, 1));
    const points = new THREE.Points(g, keep(new THREE.ShaderMaterial({
      name: 'fireworks', ...ADD, uniforms: { uTime: time },
      vertexShader: /* glsl */`
        attribute vec4 aDir; attribute float aOf; uniform float uTime; varying vec3 vC;
        float h1(float n) { return fract(sin(n * 91.345 + 3.1) * 47453.5453); }
        void main() {
          float clock = uTime - ${FIREWORKS.first.toFixed(2)} - aOf * ${FIREWORKS.gap.toFixed(2)} - 0.8 * h1(aOf), show = floor(clock / ${SHOW}.0), t = clock - show * ${SHOW}.0, id = aOf + show * 17.0;
          bool bay = mod(show, 2.0) > 0.5;
          vec3 top = (bay ? vec3(-120.0, 150.0, 560.0) : vec3(-60.0, 175.0, -780.0)) + vec3(h1(id) - 0.5, 0.42 * (h1(id + 5.0) - 0.4), 0.2 * h1(id + 9.0)) * 260.0;
          float up = ${FIREWORKS.rise.toFixed(2)}, b = t - up, size = 62.0 + 50.0 * h1(id + 2.0), kind = h1(id + 7.0);
          vec3 at = vec3(top.x, mix(4.0, top.y, 1.0 - pow(1.0 - clamp(t / up, 0.0, 1.0), 2.0)), top.z);
          vec3 hue = 0.5 + 0.5 * cos(6.2832 * (h1(id + 3.0) + vec3(0.0, 0.33, 0.67))); hue = mix(vec3(1.0, 0.62, 0.25), hue * hue * 1.5, step(0.3, kind));
          vC = vec3(0.0);
          if (clock > 0.0 && t < 6.0) {
            if (b < 0.0) { at.y -= aDir.w * 9.0; vC = vec3(1.0, 0.6, 0.25) * 0.09 * (1.0 - aDir.w); }
            else {
              vec3 d = kind > 0.78 ? normalize(vec3(aDir.x, aDir.y * 0.08, aDir.z)) : aDir.xyz; // some burst into a ring
              at += d * size * (0.82 + 0.18 * aDir.w) * (1.0 - exp(-2.6 * b)) - vec3(0.0, 1.9 * b * b, 0.0);
              float life = kind < 0.3 ? 3.8 : 2.5, fade = clamp(1.0 - b / life, 0.0, 1.0);
              vC = mix(hue, vec3(2.0), exp(-b * 9.0)) * 3.2 * fade * fade * (b > life * 0.5 ? 0.4 + 1.2 * step(0.5, fract(aDir.w * 37.0 + b * 7.0)) : 1.0);
            }
          }
          vec4 p = modelViewMatrix * vec4(at, 1.0); gl_Position = dot(vC, vC) > 0.0 ? projectionMatrix * p : vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = clamp(3400.0 / max(1.0, -p.z), 2.0, 9.0);
        }`,
      fragmentShader: 'varying vec3 vC; void main() { float r = length(gl_PointCoord * 2.0 - 1.0); if (r > 1.0) discard; gl_FragColor = vec4(vC * (1.0 - r) * 1.4, 1.0); }',
    }))); points.frustumCulled = false; points.renderOrder = -3; points.name = 'fireworks'; group.add(points);
  }

  let beat = 0;
  const update = (dt) => {
    const t = time.value, a = t * 0.035;
    wheel.rotation.x = -a;
    for (let i = 0; i < spokes; i++) { const c = (i / spokes) * Math.PI * 2 + a; cabins.setMatrixAt(i, cabAt.makeTranslation(WHEEL.x, WHEEL.y + Math.sin(c) * R, WHEEL.z + Math.cos(c) * R)); }
    cabins.instanceMatrix.needsUpdate = true;
    if (leds && (beat -= dt) <= 0) { // the pattern of its lights, twelve times a second
      beat = 1 / 12;
      const at = leds.points.geometry.attributes.color, col = at.array, mode = Math.floor(t / 11) % 3;
      for (let i = 0; i < rim.length; i++) {
        const q = rim[i], v = mode === 0 ? q.a * 3 + t * 0.25 : mode === 1 ? q.k * 1.3 - t * 0.5 : t * 0.12 + (q.k > 1 ? 0.45 : 0), on = mode === 0 ? 0.35 + 0.65 * Math.max(0, Math.sin((q.a * 5 - t * 0.35) * 6.2832)) : mode === 1 ? 0.3 + 0.7 * Math.max(0, Math.sin((q.k * 1.5 - t * 0.6) * 6.2832)) : 0.8;
        for (let c = 0; c < 3; c++) { const x = 0.5 + 0.5 * Math.cos(6.2832 * (v + c / 3)); col[i * 3 + c] = 4.2 * on * x * x; }
      }
      at.needsUpdate = true;
    }
    const b1 = t * 0.011 + 0.9; ship.position.set(60 + Math.cos(b1) * 330, 118 + 5 * Math.sin(t * 0.13), 300 + Math.sin(b1) * 150); ship.rotation.y = -Math.atan2(Math.cos(b1) * 150, -Math.sin(b1) * 330);
    for (const p of planes) { // 95 s for a flight, a pause behind the haze in between
      const u = ((t + p.off + 16) % 95) / 36 - 0.5, seen = u < 0.5; p.g.visible = seen;
      if (seen) { const f = p.side ? -1 : 1; p.g.position.set(-f * u * 2300, 150 - 95 * u, 480 + 130 * p.side); p.g.rotation.set(0, f > 0 ? Math.PI : 0, 0.035); }
    }
    const c = t * 0.1; heli.position.set(-10 + Math.cos(c) * 210, 104 + 5 * Math.sin(t * 0.4), -430 + Math.sin(c) * 120); heli.rotation.set(0, -Math.atan2(Math.cos(c) * 120, -Math.sin(c) * 210), 0); rotor.rotation.y = t * 31;
    if (search) search.rotation.set(0.45 * Math.sin(t * 0.55), 0, 0.3 + 0.3 * Math.sin(t * 0.37));
    swing.forEach((m, i) => m.rotation.set(Math.PI + 0.22 * Math.sin(t * 0.21 + i * 1.7), 0, (i % 2 ? 1 : -1) * (0.2 + 0.36 * Math.sin(t * 0.17 + i))));
  };
  update(0);
  return { group, shapes: keep(s.geometry()), /** Where the helicopter is, live. */ heli: heli.position, update, dispose() { group.removeFromParent(); for (const x of trash) x.dispose(); } };
}
