// Life of the pass: bird flocks and a soaring kite by day, fireflies on dry nights. Two draw calls at most.
// Birds fly on the CPU (a few dozen matrices), their wings beat in the vertex shader; fireflies drift and blink
// in the shader alone. Everything runs on the dt of update(): a paused game stands still.
import * as THREE from 'three';
import { seeded } from './noise.js';
import { matteMaterial } from './matte.js';
import { SECTIONS } from './passSections.js';

const DRY = { clear: 1, cloudy: 0.8 };
const TIER = { low: 0.5, medium: 1, high: 1.4, ultra: 1.6 };
const FLOCK = [7, 14];          // birds in one flock
const CLEAR = 24;               // m above the highest ground a flock can reach: over the trees, and over every road
const LOST = 330;               // m from the car: a flock left behind joins again further along the road
const GLOW_REACH = 150;         // m: firefly clouds farther away are not drawn

/**
 * How much lives outside, before the graphics tier thins it out.
 * @param {{ time: string, weather: string }} conditions js/world/conditions.js
 * @returns {{ birds: number, fireflies: number }}
 */
export function lifeFor({ time, weather } = {}) {
  const dry = DRY[weather] ?? 0;
  if (time === 'night') return { birds: 0, fireflies: Math.round(2200 * dry) };
  return { birds: weather === 'drizzle' ? 8 : Math.round((time === 'dusk' ? 18 : 22) * dry), fireflies: 0 };
}

/**
 * @param {THREE.Scene} scene
 * @param {object} track contract Track (a pass)
 * @param {'low'|'medium'|'high'} quality
 * @param {{ time: string, weather: string }} conditions
 * @returns {{ update(dt: number, focus: {x,y,z}): void, dispose(): void }}
 */
export function createLife(scene, track, quality, conditions) {
  const { birds, fireflies } = lifeFor(conditions), k = TIER[quality] ?? 1;
  const parts = [];
  let flying = null;
  if (birds) parts.push(flying = createBirds(track, Math.max(FLOCK[0], Math.round(birds * k)), conditions.weather !== 'drizzle'));
  if (fireflies) parts.push(createFireflies(track, Math.round(fireflies * k)));
  for (const p of parts) scene.add(p.mesh);
  return {
    /** The soaring kite { x, y, z } while it is in the sky, else null. */
    get kite() { return flying?.kite ?? null; },
    update(dt, focus) { if (dt > 0) for (let i = 0; i < parts.length; i++) parts[i].update(dt, focus); },
    dispose() {
      for (const { mesh } of parts) {
        scene.remove(mesh);
        mesh.geometry.dispose(); mesh.material.dispose();
        if (mesh.isInstancedMesh) mesh.dispose();
      }
    },
  };
}

// ---- birds

/** One bird, wingspan 1 m, nose toward +z: a slim body, a tail fan and two swept wings with a joint at the wrist. */
export function birdGeometry() {
  const pos = [
    0, 0, 0.27, 0.045, 0, 0.1, 0, 0.045, 0.06, -0.045, 0, 0.1, 0, -0.04, 0.05, 0, 0.005, -0.2,   // body 0-5
    0.075, 0, -0.34, 0, 0, -0.31, -0.075, 0, -0.34,                                             // tail 6-8
  ];
  const idx = [0, 1, 2, 0, 2, 3, 0, 4, 1, 0, 3, 4, 5, 2, 1, 5, 3, 2, 5, 1, 4, 5, 4, 3, 5, 6, 7, 5, 7, 8];
  for (const s of [1, -1]) {
    const v = pos.length / 3;
    // Leading and trailing edge at root, wrist and hand, then the tip behind the wrist.
    pos.push(0.02 * s, 0.015, 0.12, 0.02 * s, 0.015, -0.06, 0.23 * s, 0.015, 0.16, 0.22 * s, 0.015, -0.03, 0.38 * s, 0.015, 0.09, 0.36 * s, 0.015, -0.03, 0.5 * s, 0.015, -0.05);
    idx.push(v, v + 1, v + 2, v + 2, v + 1, v + 3, v + 2, v + 3, v + 4, v + 4, v + 3, v + 5, v + 4, v + 5, v + 6);
  }
  const g = new THREE.BufferGeometry(), n = new Float32Array(pos.length);
  for (let i = 1; i < n.length; i += 3) n[i] = 1;
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(n, 3));
  g.setIndex(idx);
  return g;
}

function createBirds(track, count, withKite) {
  const rnd = seeded(77), time = { value: 0 };
  const n = count + (withKite ? 1 : 0), geometry = birdGeometry();
  // aFly: phase, beats per second (rad/s), how much it glides between beats 0..1, stroke
  const fly = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) fly.set(i < count ? [rnd() * 6.3, 15 + rnd() * 4, 0.35, 0.85] : [0, 5, 0.9, 0.35], i * 4);
  geometry.setAttribute('aFly', new THREE.InstancedBufferAttribute(fly, 4));
  const material = matteMaterial({ color: '#ffffff', side: THREE.DoubleSide }, (s) => {
    s.uniforms.uLifeTime = time;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aFly; uniform float uLifeTime;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        {
          float ph = aFly.x + uLifeTime * aFly.y, span = abs(position.x), hand = max(span - 0.22, 0.0);
          // Some strokes, then a glide with the wings held a little up.
          float beat = mix(1.0, smoothstep(-0.2, 0.35, sin(uLifeTime * 0.9 + aFly.x * 5.0)), aFly.z) * aFly.w;
          transformed.y += span * (0.16 + beat * sin(ph)) + hand * (beat * 0.9 * sin(ph - 1.1) - 0.12);
          transformed.x *= 1.0 - 0.22 * beat * abs(sin(ph));
          transformed.y -= 0.07 * beat * sin(ph);
        }`);
  }, 'bird');
  material.userData.uniforms = { uLifeTime: time };
  const mesh = new THREE.InstancedMesh(geometry, material, n);
  mesh.name = 'birds';
  mesh.visible = false; // until the first update() has placed them
  mesh.frustumCulled = false; // it goes with the car, and it is one small call
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const tone = new THREE.Color();
  for (let i = 0; i < n; i++) mesh.setColorAt(i, i < count ? tone.setRGB(0.035, 0.036, 0.042).multiplyScalar(0.7 + rnd() * 0.6) : tone.setRGB(0.075, 0.045, 0.025));

  // Two flocks as soon as one would be too big.
  const flocks = [], first = count > FLOCK[1] ? Math.ceil(count * 0.58) : count;
  for (const [from, size, ahead] of [[0, first, 95], [first, count - first, 210]]) if (size > 0) flocks.push(makeFlock(rnd, from, size, ahead, 62, 11.5));
  if (withKite) flocks.push(makeFlock(rnd, count, 1, 170, 30, 8.5));
  const kite = withKite ? flocks[flocks.length - 1] : null;
  if (kite) kite.up = 9;
  const members = Array.from({ length: n }, (_, i) => (i === count
    ? { lag: 0, side: 0, up: 0, a: 0, b: 0, size: 2.6 }
    // Loose and uneven: some fly close together, a few trail behind.
    : { lag: rnd() ** 1.6 * 2.6, side: (rnd() - 0.5) * 15, up: (rnd() - 0.5) * 6, a: rnd() * 6.3, b: rnd() * 6.3, size: 1.15 + rnd() * 0.4 }));

  const { a: ta, b: tb } = track.tilt ?? { a: 0, b: 0 }, SLOPE = 0.6; // flocks follow the mountainside part of the way
  const b = track.bounds, proj = { dist: 0, lateral: 0, index: 0, offRoad: false }, road = {};
  const ground = (x, z) => track.heightAt(Math.min(b.maxX, Math.max(b.minX, x)), Math.min(b.maxZ, Math.max(b.minZ, z)));
  let seen = -1, way = 1; // last road distance of the car and its direction of travel

  /** A new round over the falling side of the road, `ahead` m further along; height from everything below it. */
  function settle(f, dist) {
    track.pointAt(Math.min(track.length - 40, Math.max(40, dist)), road);
    const out = falling(track, road);
    f.x = road.x + road.nx * out * f.radius * 0.75; f.z = road.z + road.nz * out * f.radius * 0.75;
    f.base = -Infinity;
    const reach = f.radius * 1.35 + 14;
    for (let r = 0; r <= reach; r += 6) {
      for (let s = 0; s < 40; s++) {
        const dx = Math.cos(s * Math.PI / 20) * r, dz = Math.sin(s * Math.PI / 20) * r;
        f.base = Math.max(f.base, ground(f.x + dx, f.z + dz) - SLOPE * (ta * dx + tb * dz));
      }
    }
    f.base += CLEAR + f.up;
    f.born = time.value;
  }

  // Where a bird of flock f is at time t. Written into `at`: no allocations per frame.
  const at = new THREE.Vector3(), was = new THREE.Vector3(), front = new THREE.Vector3(), left = new THREE.Vector3(), up = new THREE.Vector3(), m4 = new THREE.Matrix4();
  function place(f, m, t, to) {
    const u = t - m.lag - 0.5 * Math.sin(t * 0.21 + m.a), turn = f.turn * u * f.speed / f.radius + f.seed;
    // A round that never repeats: its size and its tilt wander.
    const r = f.radius * (1 + 0.2 * Math.sin(turn * 0.37 + f.seed) + 0.13 * Math.sin(turn * 1.7)) + m.side + 2.5 * Math.sin(t * 0.47 + m.b);
    const dx = Math.cos(turn) * r, dz = Math.sin(turn) * r;
    return to.set(f.x + dx, f.base + SLOPE * (ta * dx + tb * dz) + 4 + m.up + 1.8 * Math.sin(t * 0.39 + m.a) + 2 * Math.sin(u * 0.17), f.z + dz);
  }

  const soaring = { x: 0, y: 0, z: 0, seen: false };
  return {
    mesh,
    get kite() { return soaring.seen ? soaring : null; },
    update(dt, focus) {
      const t = time.value += dt;
      track.project(focus.x, focus.z, undefined, proj);
      if (seen >= 0 && Math.abs(proj.dist - seen) > 0.05) way = proj.dist > seen ? 1 : -1;
      seen = proj.dist;
      for (let j = 0; j < flocks.length; j++) {
        const f = flocks[j], gx = f.x - focus.x, gz = f.z - focus.z;
        if (Math.sqrt(gx * gx + gz * gz) > LOST) settle(f, proj.dist + way * f.ahead);
        // The kite rises in its thermal for a while, leaves, and comes back somewhere else.
        let grow = Math.min(1, (t - f.born) / 2.5);
        if (f === kite) {
          if (t - f.born > 100) { settle(f, proj.dist + way * f.ahead); grow = 0; }
          grow *= Math.min(1, Math.max(0, (62 - (t - f.born)) / 4));
        }
        const rise = f === kite ? Math.min(62, t - f.born) * 0.3 : 0;
        for (let i = f.from; i < f.from + f.size; i++) {
          const m = members[i];
          place(f, m, t, at); place(f, m, t - 0.12, was);
          front.subVectors(at, was).normalize();
          // Leaning into the turn, a little restless.
          left.set(front.z, 0, -front.x).normalize();
          const lean = f.turn * (f === kite ? 0.42 : 0.24) + 0.1 * Math.sin(t * 0.8 + m.b);
          up.crossVectors(front, left);
          left.multiplyScalar(Math.cos(lean)).addScaledVector(up, Math.sin(lean));
          up.crossVectors(front, left);
          const s = m.size * grow;
          at.y += rise;
          if (f === kite) { soaring.x = at.x; soaring.y = at.y; soaring.z = at.z; soaring.seen = grow > 0.5; }
          m4.makeBasis(left.multiplyScalar(s), up.multiplyScalar(s), front.multiplyScalar(s)).setPosition(at).toArray(mesh.instanceMatrix.array, i * 16);
        }
      }
      mesh.visible = true;
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}

function makeFlock(rnd, from, size, ahead, radius, speed) {
  return { from, size, ahead, radius, speed, up: 0, turn: rnd() < 0.5 ? 1 : -1, seed: rnd() * 6.3, x: Infinity, z: Infinity, base: 0, born: 0 };
}

// ---- fireflies

export const FLY_VERT = /* glsl */`
  attribute vec2 aCorner; attribute vec4 aSeed;
  uniform float uLifeTime;
  varying vec2 vCorner; varying float vGlow;
  void main() {
    float t = uLifeTime, p = aSeed.x * 6.283;
    vec3 at = position + vec3(
      sin(t * (0.23 + 0.2 * aSeed.y) + p) + 0.4 * sin(t * 0.71 + p * 3.0),
      0.32 * sin(t * (0.31 + 0.25 * aSeed.z) + p * 2.0),
      cos(t * (0.19 + 0.22 * aSeed.z) + p * 1.7) + 0.4 * sin(t * 0.63 + p * 5.0)) * 0.6;
    vec4 mv = viewMatrix * vec4(at, 1.0);
    float far = length(mv.xyz);
    // Neighbours nearly share a rhythm: the light runs through the cloud in slow waves.
    float wave = sin(t * (1.45 + 0.25 * aSeed.y) + aSeed.w + aSeed.x * 1.3);
    vGlow = (0.04 + pow(max(wave, 0.0), 1.6)) * (0.6 + 0.9 * aSeed.z) * (1.0 - smoothstep(90.0, ${GLOW_REACH.toFixed(1)}, far)) * smoothstep(0.6, 2.5, far);
    vCorner = aCorner;
    // Never thinner than about two pixels, so a far one does not flicker.
    mv.xy += aCorner * max(0.12, far * 0.004);
    gl_Position = projectionMatrix * mv;
  }`;
export const FLY_FRAG = /* glsl */`
  varying vec2 vCorner; varying float vGlow;
  void main() {
    float r = dot(vCorner, vCorner);
    if (r > 1.0) discard;
    float halo = (1.0 - r) * (1.0 - r), core = 1.0 - smoothstep(0.0, 0.09, r);
    gl_FragColor = vec4((vec3(0.42, 0.62, 0.07) * halo + vec3(1.7, 2.0, 0.6) * core) * vGlow, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

/** Side of the road (+1 left) where the mountain falls away. */
const falling = (track, p) => (track.heightAt(p.x + p.nx * 25, p.z + p.nz * 25) < track.heightAt(p.x - p.nx * 25, p.z - p.nz * 25) ? 1 : -1);

/** Clouds in order of road distance: [distance, half length, side (0 both), share of all]. */
function fireflySpots() {
  const { from, to } = SECTIONS.find((s) => s.id === 'bamboo'), spots = [[1659, 34, 1, 2.2]];
  for (let d = from + 50; d < to; d += 105) spots.push([d, 52, 0, 2.6]);
  spots.push([4590, 45, -1, 1.6], [4680, 45, -1, 1.6]);
  return spots;
}

function createFireflies(track, count) {
  const rnd = seeded(509), time = { value: 0 }, spots = fireflySpots(), all = spots.reduce((s, c) => s + c[3], 0);
  const pos = [], seed = [], corner = [], idx = [], clouds = [], road = {}, proj = {};
  for (const [dist, half, side, share] of spots) {
    const start = idx.length, mid = track.pointAt(dist, {});
    for (let n = Math.round(count * share / all), tries = n * 8; n > 0 && tries > 0; tries--) {
      const d = dist + (rnd() + rnd() - 1) * half;
      track.pointAt(d, road);
      // In the bamboo they are on both sides, but most where no rock face hides them.
      const s = side || (rnd() < 0.8 ? 1 : -1) * falling(track, road);
      const off = s * (road.width / 2 + 5.2 + rnd() ** 2 * 15), x = road.x + road.nx * off, z = road.z + road.nz * off;
      track.project(x, z, undefined, proj); // the road winds: stay behind the wall line of every part of it
      if (Math.abs(proj.lateral) < track.points[proj.index].width / 2 + 5) continue;
      // On the falling side they rise toward the road, or the guard rail would hide them all.
      const ground = track.heightAt(x, z), y = ground + Math.min(1.8, Math.max(0, road.y - 0.8 - ground)) + 0.5 + rnd() * 2.4, v = pos.length / 3;
      const own = [rnd(), rnd(), rnd(), d * 0.09 + rnd() * 0.8];
      for (const c of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { pos.push(x, y, z); seed.push(...own); corner.push(...c); }
      idx.push(v, v + 1, v + 2, v, v + 2, v + 3);
      n--;
    }
    clouds.push({ x: mid.x, z: mid.z, reach: GLOW_REACH + half, start, end: idx.length });
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('aSeed', new THREE.Float32BufferAttribute(seed, 4));
  geometry.setAttribute('aCorner', new THREE.Float32BufferAttribute(corner, 2));
  geometry.setIndex(idx);
  const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
    vertexShader: FLY_VERT, fragmentShader: FLY_FRAG, uniforms: { uLifeTime: time },
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
  }));
  mesh.name = 'fireflies';
  mesh.frustumCulled = false;
  mesh.visible = false;
  return {
    mesh,
    update(dt, focus) {
      time.value += dt;
      // The clouds near the car are neighbours in the index list: one range covers them.
      let from = Infinity, to = 0;
      for (let i = 0; i < clouds.length; i++) {
        const c = clouds[i], dx = c.x - focus.x, dz = c.z - focus.z;
        if (dx * dx + dz * dz > c.reach * c.reach) continue;
        from = Math.min(from, c.start); to = Math.max(to, c.end);
      }
      mesh.visible = to > from;
      if (mesh.visible) geometry.setDrawRange(from, to - from);
    },
  };
}
