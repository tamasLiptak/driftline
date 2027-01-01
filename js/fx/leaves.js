// Falling and whirling leaves of the pass: petals, green, maple, bamboo and dry leaves along the road around the camera.
// Every leaf belongs to a place on the road (metres along it). The camera pulls a stretch of road with it; a leaf that drops
// out at one end starts anew at the other, with the kind and density of the section there. So nothing is looked up
// per leaf and frame. Part of them lies at the road's edges until the wake of a car lifts it. Most of those are
// small patches of leaves, drawn on one card that whirls up as a loose swarm: a few hundred make a carpet.
// One instanced draw call, a fixed pool per tier, silhouettes drawn in the shader.
import * as THREE from 'three';
import { sectionMix } from '../world/passSections.js';
import { seeded, noise2, smooth } from '../world/noise.js';

/** Leaves per graphics tier, where they are densest. */
export const LEAF_COUNTS = Object.freeze({ low: 400, medium: 1150, high: 1900, ultra: 2600 });
/** Meaning of state.kind. */
export const LEAF_KINDS = Object.freeze(['petal', 'green', 'maple', 'bamboo', 'dry']);

const KINDS = LEAF_KINDS.length;
/** Share of the leaves drawn per section, and shares of the kinds in it (order of LEAF_KINDS). */
const DENSITY = { cedar: 0.25, blossom: 0.6, bamboo: 0.5, cherry: 1, village: 0.4 };
const MIX = {
  cedar: [0, 0.64, 0.05, 0, 0.31],
  blossom: [0.52, 0.36, 0.08, 0, 0.04],
  bamboo: [0, 0.08, 0, 0.86, 0.06],
  cherry: [0.93, 0.04, 0.03, 0, 0],
  village: [0.4, 0.3, 0.2, 0, 0.1],
};
/** Per kind: length (m), fall speed (m/s), sway (m/s), tumbling (rad/s). */
const SIZE = [0.06, 0.075, 0.085, 0.13, 0.066], FALL = [0.8, 1.35, 1.5, 1.4, 1.6];
const SWAY = [0.55, 0.45, 0.5, 0.35, 0.4], TUMBLE = [2.4, 3, 2.2, 4.2, 3.4];

/** Stretch of road with leaves, its middle ahead of the camera, m along the road; how far beside the road they fall. */
const SPAN = 38, AHEAD = 13, BESIDE = 8.5;
/** Highest leaf over the road (m), and how far below it one still falls on the valley side. */
const TOP = 8, BELOW = 4;
/** Share that starts on the ground; the ones that land there stay for a few seconds. */
const LYING = 0.3;
/** Lying height over the ground (m): clear of road paint and coarse terrain. */
const LIFT = 0.016;
/** Added to the kind of a patch on the ground and of a flying swarm, and the width of their cards in leaf lengths. */
const PATCH = 8, SWARM = 16, PATCH_SIZE = 11, SWARM_SIZE = 7.5;
/** Wind in the leaves (m/s): the breeze of clear weather, and what a storm adds. Same direction as the trees (foliage.js). */
const BREEZE = 0.4, STORM = 5, WIND_X = 0.86, WIND_Z = 0.51;
/** Wake: slowest car that lifts leaves (m/s), and seconds in which its push fades. */
const LIFT_SPEED = 30 / 3.6, WAKE_TIME = 0.75;
/** No leaf is ever faster (m/s). A camera that moves farther in one frame was cut (m). */
const MAX_SPEED = 13, CUT = 20;
const TABLE_STEP = 10;     // m between entries of the section table

const VERT = /* glsl */`
  attribute vec4 iPlace;    // centre, length
  attribute vec4 iTurn;     // yaw, tumble, lean, kind + tone 0..1; a patch on the ground has its slope instead of tumble and lean
  uniform vec3 uSunDir, uSun, uSky, uBeamPos, uBeamDir;
  uniform float uBeam, uLamps;
  varying vec2 vUv;
  varying vec3 vColor;
  varying float vAlpha;
  flat varying float vKind, vWide, vPatch, vSpin;   // exact: the hash of a patch must not differ from pixel to pixel
  #include <fog_pars_vertex>
  void main() {
    float kind = floor(iTurn.w), tone = fract(iTurn.w), wide = 0.8;
    vPatch = 0.0;
    if (kind > 15.5) { kind -= 16.0; vPatch = 3.0 + tone; }
    else if (kind > 7.5) { kind -= 8.0; vPatch = 1.0 + tone; }
    vSpin = iTurn.y;
    vec3 base = mix(vec3(1.0, 0.82, 0.87), vec3(0.92, 0.52, 0.63), tone * tone);
    if (kind > 3.5) { wide = 0.6; base = mix(vec3(0.30, 0.15, 0.06), vec3(0.42, 0.27, 0.10), tone); }
    else if (kind > 2.5) { wide = 0.17; base = mix(vec3(0.33, 0.40, 0.10), vec3(0.58, 0.47, 0.19), tone); }
    else if (kind > 1.5) { wide = 1.0; base = mix(vec3(0.52, 0.06, 0.03), vec3(0.66, 0.20, 0.04), tone); }
    else if (kind > 0.5) { wide = 0.54; base = mix(vec3(0.12, 0.24, 0.05), vec3(0.30, 0.36, 0.08), tone); }

    float dist = distance(cameraPosition, iPlace.xyz), screen = 2.0 * dist / projectionMatrix[1][1];
    // At least two pixels: a far leaf gets fainter instead of flickering. At most 3 % of the screen height.
    float size = vPatch > 0.0 ? iPlace.w : min(max(iPlace.w, screen * 0.0024), screen * 0.03);
    vAlpha = min(1.0, iPlace.w / size) * smoothstep(2.5, 4.2, dist - (vPatch > 0.0 ? 0.5 * size : 0.0));

    // Folded along the middle. Lying flat its normal is up: lean, then tumble, then heading.
    vec3 p = vec3(position.x * wide, abs(position.x) * wide * 0.3, position.y) * 0.5 * size;
    vec3 n = normalize(vec3(-position.x * 0.3, 1.0, 0.0));
    vec3 s = sin(iTurn.zyx), c = cos(iTurn.zyx);
    mat3 turn = mat3(c.z, 0.0, -s.z, 0.0, 1.0, 0.0, s.z, 0.0, c.z) * mat3(1.0, 0.0, 0.0, 0.0, c.y, s.y, 0.0, -s.y, c.y)
      * mat3(c.x, s.x, 0.0, -s.x, c.x, 0.0, 0.0, 0.0, 1.0);
    vec3 world = iPlace.xyz + turn * p;
    n = turn * n;
    if (vPatch > 2.5) {
      vec2 q = 0.5 * size * position.xy;
      world = iPlace.xyz + vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]) * q.x + vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]) * q.y;
      n = uSunDir;
    } else if (vPatch > 0.0) {
      vec2 q = 0.5 * size * vec2(c.z * position.x + s.z * position.y, c.z * position.y - s.z * position.x);
      world = iPlace.xyz + vec3(q.x, dot(q, iTurn.yz), q.y);
      n = normalize(vec3(-iTurn.y, 1.0, -iTurn.z));
      vAlpha *= 1.0 - smoothstep(20.0, 30.0, dist);
    }
    vec3 view = cameraPosition - world;
    // Thin: seen from the dark side the sun shines through. Slow spots of light and shade as under branches.
    float sun = vPatch > 2.5 ? 0.4 : dot(n, uSunDir) * sign(dot(n, view) + 1e-5);
    float shade = 0.7 + 0.3 * sin(iPlace.x * 0.9 + 1.7 * sin(iPlace.z * 0.6)) * sin(iPlace.z * 0.8 + iPlace.y * 0.7);
    vec3 beam = iPlace.xyz - uBeamPos;
    float far = max(length(beam), 0.01);
    float lit = uBeam * smoothstep(0.80, 0.97, dot(beam / far, uBeamDir)) * exp(-far * 0.06);
    vColor = base * (uSky * (1.1 + 0.3 * abs(n.y)) + uSun * shade * (sun > 0.0 ? 0.35 + 0.75 * sun : 0.35 - 0.45 * sun)
      + vec3(1.0, 0.92, 0.78) * lit * 0.8 + vec3(0.15, 0.115, 0.09) * uLamps);
    vUv = position.xy;
    vKind = kind;
    vWide = wide;
    vec4 mvPosition = viewMatrix * vec4(world, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;

const FRAG = /* glsl */`
  varying vec2 vUv;
  varying vec3 vColor;
  varying float vAlpha;
  flat varying float vKind, vWide, vPatch, vSpin;
  #include <fog_pars_fragment>
  /** One pointed lobe of a maple leaf. */
  float lobe(vec2 p, float turn, float reach) {
    vec2 u = vec2(sin(turn), cos(turn));
    float a = dot(p, u) / reach;
    return 0.95 * reach * max(a, 0.0) * (1.0 - a) - abs(p.x * u.y - p.y * u.x);
  }
  /** Inside the leaf > 0; p from -1 to 1, the stem at y = -1. */
  float leaf(vec2 p, out float rib) {
    float x = abs(p.x), y = p.y, t = clamp(y * 0.5 + 0.5, 0.0, 1.0);
    rib = 0.0;
    if (vKind < 0.5) {                      // petal: broad toward the tip, with a notch
      rib = 0.35 * (1.0 - t);               // deeper pink at the foot
      return min(1.4 * pow(t, 0.6) * sqrt(max(0.0, 1.0 - t * t * t)) - x, 0.72 - y + x * 1.2);
    }
    if (vKind > 1.5 && vKind < 2.5) {
      vec2 q = vec2(x, y + 0.35);
      float d = max(max(lobe(q, 0.0, 1.35), lobe(q, 0.85, 1.2)), max(lobe(q, 1.75, 0.8), 0.16 - length(q)));
      return max(d, 0.045 - max(x, y + 0.35));
    }
    if (vKind > 2.5 && vKind < 3.5) return 1.75 * pow(t, 0.4) * (1.0 - t) - x * 1.02;
    rib = 0.25 * (1.0 - smoothstep(0.03, 0.12, x));
    return 1.0 - y * y - x;
  }
  void main() {
    float rib, a = vAlpha;
    if (vPatch > 0.0) {
      // One leaf per cell, turned and shifted: 8 x 8 on the ground, fewer toward the rim, 3 x 3 tumbling ones in a swarm.
      float fly = step(2.5, vPatch), cells = mix(8.0, 3.0, fly), part = mix(0.62, 0.4, fly);
      vec2 g = (vUv * 0.5 + 0.5) * cells, cell = floor(min(g, cells - 0.01)), px = fwidth(g);
      vec3 h = fract(sin(vec3(dot(cell, vec2(12.99, 78.23)), dot(cell, vec2(39.35, 11.14)), dot(cell, vec2(73.16, 52.24))) + vPatch * 91.7) * 4375.5);
      float spin = h.y * 6.283 + vSpin * (0.6 + 0.6 * h.z), turn = h.x * 6.283 + fly * spin * 0.4, c = cos(turn), s = sin(turn);
      float there = mix(1.05 - 0.193 * length(cell - 3.5), 0.65, fly), slim = mix(1.0, max(0.2, abs(cos(spin))), fly);
      vec2 p = (g - cell - 0.5 - (h.yz - 0.5) * 0.36 - fly * 0.11 * vec2(sin(spin), cos(spin * 0.7))) * 2.0 / part;
      p = vec2(c * p.x - s * p.y, (s * p.x + c * p.y) / slim);
      float d = min(leaf(vec2(p.x / vWide, p.y), rib), 1.0 - abs(p.y)), blur = 1.4 * max(px.x, px.y) / part;
      // Leaves smaller than a pixel melt into an even tint.
      a *= mix(step(fract(h.x * 7.0 + h.y), there) * smoothstep(-blur, blur, d), mix(0.34, 0.09, fly) * vWide * clamp(1.2 - 1.2 * length(vUv), 0.0, 1.0),
        smoothstep(0.6, 1.8, blur));
      rib += 0.3 * h.z - 0.1 + 0.3 * (1.0 - slim);
    } else {
      float d = leaf(vUv, rib), edge = max(fwidth(d), 1e-4);
      a *= smoothstep(-0.5 * edge, 0.5 * edge, d);
    }
    if (a < 0.01) discard;
    gl_FragColor = vec4(vColor * (1.0 - rib), a);
    #include <fog_fragment>
  }
`;

/**
 * Create the world first, so the leaves pick up its light (scene.userData.tone).
 * @param {THREE.Scene} scene
 * @param {{tier?: 'low'|'medium'|'high', track: object, groundAt: (x: number, z: number) => number}} opts
 * @returns {{update(dt: number, camera: THREE.Camera, car: object, others: object[]|null, look: object): void,
 *   reset(): void, dispose(): void, state: Record<string, ArrayLike<number>>}}
 */
export function createLeaves(scene, { tier = 'medium', track, groundAt }) {
  const N = LEAF_COUNTS[tier] ?? LEAF_COUNTS.medium, homes = Math.round(N * LYING);
  const rnd = seeded(31);
  const f = () => new Float32Array(N);
  const x = f(), y = f(), z = f(), vx = f(), vy = f(), vz = f();
  const bx = f(), by = f(), bz = f();              // push of a wake, fading
  const along = f(), roadY = f(), fromX = f(), fromZ = f();  // place on the road, its height, where the leaf started
  const ground = f(), atX = f(), atZ = f();        // cached ground height and where it was read
  const yaw = f(), tilt = f(), lean = f(), phase = f(), size = f(), age = f(), rest = f();
  const kind = new Uint8Array(N), lie = new Uint8Array(N), live = new Uint8Array(N), patch = new Uint8Array(N);
  // Fixed per leaf: when it is drawn (against the density), how firmly it lies, and its own character.
  const rank = f().map(rnd), grip = f().map(() => 0.06 + 0.42 * rnd()), own = f().map(rnd);

  // Section table: density, then the summed shares of the kinds.
  const ROW = KINDS + 1, rows = Math.ceil(track.length / TABLE_STEP) + 1, table = new Float32Array(rows * ROW);
  for (let r = 0; r < rows; r++) {
    const mix = sectionMix(r * TABLE_STEP), sum = new Array(KINDS).fill(0);
    let density = 0;
    for (const id in mix) {
      density += mix[id] * DENSITY[id];
      for (let k = 0; k < KINDS; k++) sum[k] += mix[id] * DENSITY[id] * MIX[id][k];
    }
    table[r * ROW] = density;
    for (let k = 0, s = 0; k < KINDS; k++) table[r * ROW + 1 + k] = s += sum[k] / density;
  }

  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 0, -1, 0, 1, -1, 0, -1, 1, 0, 0, 1, 0, 1, 1, 0], 3));
  geometry.setIndex([0, 1, 4, 0, 4, 3, 1, 2, 5, 1, 5, 4]);
  const inst = () => new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4).setUsage(THREE.DynamicDrawUsage);
  const iPlace = inst(), iTurn = inst(), P = iPlace.array, T = iTurn.array;
  geometry.setAttribute('iPlace', iPlace);
  geometry.setAttribute('iTurn', iTurn);
  geometry.instanceCount = 0;
  const tone = scene.userData.tone;
  const material = new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG, fog: true, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,   // over the road, as the zone marks
    uniforms: {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      uSunDir: { value: new THREE.Vector3(0.4, 0.8, 0.4).normalize() },
      uSun: { value: new THREE.Color(0.8, 0.76, 0.7) }, uSky: { value: new THREE.Color(0.3, 0.34, 0.4) },
      uBeamPos: { value: new THREE.Vector3() }, uBeamDir: { value: new THREE.Vector3(0, 0, 1) }, uBeam: { value: 0 },
      uLamps: { value: 0 },        // a little warm light of the street lamps and cars when it is dark
    },
  });
  const U = material.uniforms;
  if (tone) { U.uSunDir.value.copy(tone.sunDir); U.uSun.value.copy(tone.sun); U.uSky.value.copy(tone.sky); }
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;      // the leaves always surround the camera
  mesh.renderOrder = 18;           // after the world, before rain and smoke
  mesh.visible = false;
  mesh.name = 'leaves';
  scene.add(mesh);

  const road = {}, slope = { x: 0, y: 1, z: 0 }, near = { dist: 0, lateral: 0, index: 0, offRoad: false };   // reused results of the track
  const last = new THREE.Vector3();
  let fresh = true, time = 0, falling = 1;

  /** Start leaf i at `dist` metres along the road; `high`: at the top, as if it had just left a branch. */
  function place(i, dist, high) {
    const s = Math.min(track.length, Math.max(0, dist)), over = dist - s, home = i < homes;
    along[i] = dist;
    const row = Math.min(rows - 1, Math.round(s / TABLE_STEP)) * ROW;
    live[i] = rank[i] < table[row] * (home ? 1 : falling) ? 1 : 0;
    if (!live[i]) return;
    const pick = rnd();
    let k = 0;
    while (k < KINDS - 1 && pick >= table[row + 1 + k]) k++;
    kind[i] = k;
    size[i] = SIZE[k] * (0.75 + 0.5 * own[i]);

    track.pointAt(s, road);
    const side = rnd() < 0.5 ? 1 : -1, r = rnd();
    let lateral, shift = over;
    patch[i] = 0;
    if (home) {
      // Swept to the edge by passing cars, in drifts of uneven width; a few on the lane.
      const edge = road.width / 2 + 0.85, spread = 0.7 + 2.4 * noise2(dist * 0.21, side * 7, 0, 5);
      const lane = rnd() < 0.12;
      lateral = lane ? r * edge : edge - spread * r * r;
      // Only the common kind of a place lies in patches, the others singly between them.
      patch[i] = !lane && table[row + 1 + k] - (k ? table[row + k] : 0) > 0.3 ? 1 : 0;
      shift += 0.45 * Math.sin(dist * 1.7 + side) + 0.8 * Math.sin(dist * 0.61 + side * 2);
    } else lateral = BESIDE * Math.pow(r, 0.8);
    lateral *= side;
    x[i] = fromX[i] = atX[i] = road.x + road.tx * shift + road.nx * lateral;
    z[i] = fromZ[i] = atZ[i] = road.z + road.tz * shift + road.nz * lateral;
    roadY[i] = road.y;
    const g = ground[i] = groundAt(x[i], z[i]);
    lie[i] = home ? 1 : 0;
    rest[i] = Infinity;
    y[i] = g + LIFT;
    if (!home) {
      const low = Math.max(y[i], road.y - BELOW), top = Math.max(road.y + TOP, low + 2);
      y[i] = low + (top - low) * (high ? 0.7 + 0.3 * rnd() : rnd());
    }
    vx[i] = vz[i] = bx[i] = by[i] = bz[i] = 0;
    vy[i] = home ? 0 : -FALL[k];
    yaw[i] = rnd() * 6.283;
    tilt[i] = rnd() * 6.283;
    lean[i] = (rnd() - 0.5) * 0.7;
    if (patch[i]) flatten(i);
    phase[i] = rnd() * 6.283;
    age[i] = 0;
  }

  /** Lay a patch along the ground. */
  function flatten(i) {
    track.normalAt(x[i], z[i], slope);
    tilt[i] = -slope.x / slope.y;
    lean[i] = -slope.z / slope.y;
  }

  /** The wake of one car: lifts lying leaves behind and beside it and pushes the flying ones. */
  function blow(car, dt, calm) {
    const v = Math.hypot(car.vel.x, car.vel.z);
    if (v <= LIFT_SPEED) return;
    const slide = Math.min(1, Math.abs(car.slipAngle) / 0.7);
    const power = calm * (0.4 * Math.min(1, (v - LIFT_SPEED) / 5) + 0.6 * Math.min(1, (v - LIFT_SPEED) / 30) + 0.35 * slide);
    const tx = car.vel.x / v, tz = car.vel.z / v, px = car.pos.x, py = car.pos.y, pz = car.pos.z;
    const half = 0.9 + 1.2 * slide, reach = 3.8 + 2 * power, back = 4 + 0.22 * v, ease = Math.min(1, 10 * dt);
    const pull = Math.min(9, 0.3 * v);
    for (let i = 0; i < N; i++) {
      if (!live[i]) continue;
      const dx = x[i] - px, dz = z[i] - pz, a = dx * tx + dz * tz;
      if (a > 2.6 || a < -back) continue;
      const c = dx * tz - dz * tx, off = Math.abs(c) - half, h = y[i] - py;
      if (off > reach || h > 3.5 || h < -2) continue;
      const fade = a > 0 ? 1 - a / 2.6 : 1 - (a * a) / (back * back);
      const w = power * fade * (off > 0 ? 1 - (off * off) / (reach * reach) : 1);
      const lift = lie[i] === 1;
      if (lift && w < grip[i]) continue;
      // What comes loose is really thrown, also at the rim of the wake.
      const o = own[i], g = Math.sqrt(w), out = (c < 0 ? -1 : 1) * (0.8 + 2.2 * o) * g;
      const fwd = pull * (0.6 + 0.8 * grip[i]) * g, up = (1.6 + 3 * (1 - o)) * g * (h > 1.5 ? 0.35 : 1);
      const q = lift ? 1 : ease;
      bx[i] += (tx * fwd + tz * out - bx[i]) * q;
      by[i] += (up - by[i]) * q;
      bz[i] += (tz * fwd - tx * out - bz[i]) * q;
      if (lift) { lie[i] = 0; vy[i] = 0.5 * up; }
    }
  }

  /** One step of every flying leaf, and the ground under it. */
  function move(dt, look) {
    const gust = 1 + 0.35 * Math.sin(time * 0.9) + 0.2 * Math.sin(time * 2.3 + 1);
    const wind = (BREEZE + STORM * look.wind) * gust, wx = WIND_X * wind, wz = WIND_Z * wind;
    const heavy = 1 + 1.6 * look.rain, follow = 1 - Math.exp(-6 * dt), fade = Math.exp(-dt / WAKE_TIME), flat = Math.min(1, 12 * dt);
    for (let i = 0; i < N; i++) {
      if (!live[i]) continue;
      age[i] += dt;
      if (lie[i]) {
        if (!patch[i]) tilt[i] += (Math.round(tilt[i] / Math.PI) * Math.PI + 0.5 * (own[i] - 0.5) - tilt[i]) * flat;
        if (rest[i] !== Infinity && (rest[i] -= dt) <= 0) place(i, along[i], true);
        continue;
      }
      const k = kind[i], o = own[i];
      bx[i] *= fade; by[i] *= fade; bz[i] *= fade;
      // Swaying to and fro as it falls; in a wake it is thrown around as well.
      const push = Math.abs(bx[i]) + Math.abs(by[i]) + Math.abs(bz[i]);
      phase[i] += dt * (1.3 + o + 0.9 * push);
      const sn = Math.sin(phase[i]), cs = Math.cos(phase[i]), sway = SWAY[k] + 0.4 * push;
      vx[i] += (wx + bx[i] + sway * sn - vx[i]) * follow;
      vy[i] += (by[i] - FALL[k] * (0.8 + 0.4 * o) * heavy * (1 + 0.35 * sn * cs) + 0.25 * push * cs - vy[i]) * follow;
      vz[i] += (wz + bz[i] + sway * cs * (o - 0.5) * 2 - vz[i]) * follow;
      const speed = Math.sqrt(vx[i] * vx[i] + vy[i] * vy[i] + vz[i] * vz[i]);
      if (speed > MAX_SPEED) { const q = MAX_SPEED / speed; vx[i] *= q; vy[i] *= q; vz[i] *= q; }
      x[i] += vx[i] * dt; y[i] += vy[i] * dt; z[i] += vz[i] * dt;
      const turn = TUMBLE[k] * (0.6 + 0.8 * o) * dt * (1 + 0.5 * push);
      tilt[i] += turn;
      yaw[i] += turn * (o - 0.5);

      // Near the ground its height is read every frame, higher up only after some way.
      const mx = x[i] - atX[i], mz = z[i] - atZ[i], way = mx * mx + mz * mz;
      if (way > 0.09 || (way > 0 && y[i] - ground[i] < 0.7)) { ground[i] = groundAt(x[i], z[i]); atX[i] = x[i]; atZ[i] = z[i]; }
      if (y[i] <= ground[i] + LIFT) {
        y[i] = ground[i] + LIFT;
        if (vy[i] <= 0 && by[i] < 0.4) {
          lie[i] = 1;
          vx[i] = vy[i] = vz[i] = bx[i] = by[i] = bz[i] = 0;
          rest[i] = i < homes ? Infinity : 1 + 3 * o;
          if (patch[i]) flatten(i);
        }
      }
      const gx = x[i] - fromX[i], gz = z[i] - fromZ[i];
      if (y[i] < roadY[i] - BELOW - 1 || gx * gx + gz * gz > 900) place(i, along[i], true);
    }
  }

  /** Hand the drawn leaves to the GPU; none inside the car. */
  function write(car) {
    const { x: fx, y: fy, z: fz } = car.forward, long = car.spec.length / 2 + 0.2, wide = car.spec.width / 2 + 0.2;
    const px = car.pos.x, py = car.pos.y, pz = car.pos.z, high = car.spec.height;
    let n = 0;
    for (let i = 0; i < N; i++) {
      if (!live[i]) continue;
      const dx = x[i] - px, dy = y[i] - py, dz = z[i] - pz;
      if (dy < high && dy > -high && Math.abs(dx * fx + dy * fy + dz * fz) < long && Math.abs(dx * fz - dz * fx) < wide) continue;
      const o = n++ * 4;
      P[o] = x[i]; P[o + 1] = y[i]; P[o + 2] = z[i]; P[o + 3] = size[i] * (patch[i] ? (lie[i] ? PATCH_SIZE : SWARM_SIZE) : 1) * Math.min(1, age[i] * 3);
      T[o] = yaw[i]; T[o + 1] = tilt[i]; T[o + 2] = lean[i]; T[o + 3] = kind[i] + (patch[i] ? (lie[i] ? PATCH : SWARM) : 0) + own[i] * 0.99;
    }
    geometry.instanceCount = n;
    mesh.visible = n > 0;
    iPlace.clearUpdateRanges(); iPlace.addUpdateRange(0, n * 4); iPlace.needsUpdate = true;
    iTurn.clearUpdateRanges(); iTurn.addUpdateRange(0, n * 4); iTurn.needsUpdate = true;
  }

  return {
    /** Live values of every leaf, for tests and debugging. Only leaves with live = 1 are drawn. */
    state: { x, y, z, vx, vy, vz, yaw, tilt, size, age, kind, lie, live },

    /**
     * @param {number} dt s; 0 changes nothing (only after reset() the leaves are still placed)
     * @param {THREE.Camera} camera world matrix up to date
     * @param {object} car CarState of the own car
     * @param {object[]|null} others cars of an online room (js/net/bodies.js list)
     * @param {object} look mood with weather (js/world/moods.js): wind, rain, wet, headlights
     */
    update(dt, camera, car, others, look) {
      if (!(dt > 0) && !fresh) return;
      const e = camera.matrixWorld.elements, cx = e[12], cy = e[13], cz = e[14];
      track.project(cx, cz, 0, near);
      track.pointAt(near.dist, road);
      // More road where the camera looks; seen from the side the stretch moves over smoothly.
      const flat = Math.hypot(e[8], e[10]) || 1, mid = near.dist - AHEAD * (e[8] * road.tx + e[10] * road.tz) / flat;
      falling = 1 - 0.75 * look.rain;
      if (fresh || Math.hypot(cx - last.x, cy - last.y, cz - last.z) > CUT) {
        for (let i = 0; i < N; i++) { place(i, mid + (rnd() - 0.5) * SPAN, false); age[i] = 1; }
        fresh = false;
      } else {
        for (let i = 0; i < N; i++) {
          const d = along[i] - mid;
          if (d > SPAN / 2 || d < -SPAN / 2) place(i, along[i] - SPAN * Math.round(d / SPAN) + rnd() - 0.5, false);
        }
      }
      last.set(cx, cy, cz);
      if (dt > 0) {
        const step = Math.min(dt, 0.05);
        time += step;
        // Soaked leaves stick to the road.
        const calm = look.rain > 0.6 || look.wet >= 1 ? 0 : 1 - smooth(0.2, 0.7, look.rain);
        if (calm > 0) {
          blow(car, step, calm);
          if (others) for (let k = 0; k < others.length; k++) if (others[k].solid && !others[k].ghost) blow(others[k].car, step, calm);
        }
        move(step, look);
      }
      U.uBeam.value = look.headlights ? 1 : 0;
      U.uLamps.value = look.lamps > 0 ? 1 : 0;
      U.uBeamPos.value.set(car.pos.x, car.pos.y + 0.1, car.pos.z);
      U.uBeamDir.value.set(car.forward.x, car.forward.y, car.forward.z);
      write(car);
    },

    /** After a respawn, a start or a camera cut: place every leaf anew with the next update. */
    reset() { fresh = true; },

    dispose() { mesh.removeFromParent(); geometry.dispose(); material.dispose(); },
  };
}
