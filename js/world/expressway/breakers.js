// The heavy sea at the great bridge in a storm (special.js `waves`): it breaks at the piers on the windward side and shoots up in jets that tear
// into drops; now and then a gust carries them over the road, where the water lands and runs off. It breaks when a crest of the real waves
// reaches the pier (sea.js, ocean.js). Off the crests around the car the wind tears spindrift.
import * as THREE from 'three';
import '../haze.js';
import { OVER } from './surfaces.js';
import { BRIDGE } from './bridge.js';
import { OTHER_SIDE } from './oncoming.js';
import { SEA } from './shore.js';
import { seeded } from '../noise.js';
import { seasAt } from './sea.js';
import { OCEAN_GLSL, TILES, WIND, SHARP } from './ocean.js';

/** The piers that stand in the water (the others are on land), m along the road, how wide the sea breaks there, and how far the pier stands out from the deck. */
const PIERS = [[1590, 28, 1], [BRIDGE.towers[0], 30, 17], [BRIDGE.towers[1], 30, 17], [2468, 28, 1]];
const EDGES = [11.6, -OTHER_SIDE - 11.6];
const LIFE = 7.5;                  // s from the blow until the last mist is gone
const REST = 6.2;                  // s after a blow before the next crest can break at the same pier
const BREAKS = 1.1;                // m over the still water from which on a crest breaks at a pier
const JETS = 26;                   // jets of one sea
const LANDS = 2.9, RUNS = 7;       // s after the blow at which its water reaches the road, and until that has run off

/** Where the sea breaks, and the clock of every place: go = (start, power, height of the road over the sea, m from the blow to the edge of the deck). @param {object} track contract Track */
export function piersOf(track) {
  const spots = PIERS.map(([d, wide, out], i) => {
    const p = track.pointAt(d, {}), [a, b] = EDGES.map((l) => l + Math.sign(l) * out).map((l) => [p.x + p.nx * l, p.z + p.nz * l]), windward = a[0] * WIND[0] + a[1] * WIND[1] < b[0] * WIND[0] + b[1] * WIND[1] ? a : b;
    // The sea comes to the pier from outside; along it runs the way of the road. fx, fz: middle of the foam.
    const x = windward[0] - WIND[0] * 2, z = windward[1] - WIND[1] * 2, back = 9 + 0.4 * out;
    return { d, wide, out, i, x, z, fx: x + WIND[0] * back, fz: z + WIND[1] * back, tx: p.tx, tz: p.tz, high: p.y - SEA, at: -99, h0: 0, h1: 0, power: 0, passed: false };
  });
  return { spots, go: spots.map((s) => new THREE.Vector4(-99, 0, s.high, s.out + 1)) };
}

const NOISE = /* glsl */`
  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }`;

/** Sixteen pictures of flying water in one: 0..7 torn water with threads and beads, 8..11 clouds of drops, 12..15 mist. Drawn once, drop by drop. */
function sprayPictures() {
  const N = 256, cv = document.createElement('canvas'); cv.width = cv.height = N * 4; const c = cv.getContext('2d'), rnd = seeded(90210), bell = () => (rnd() + rnd() + rnd() - 1.5) / 1.5;
  c.fillStyle = '#000'; c.fillRect(0, 0, N * 4, N * 4); c.globalCompositeOperation = 'lighter';
  const dot = (x, y, r, a, long = 1) => { c.fillStyle = `rgba(255,255,255,${a})`; c.beginPath(); c.ellipse(x, y, r, r * long, 0, 0, 6.2832); c.fill(); };
  const soft = (x, y, r, a) => { const g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, `rgba(255,255,255,${a})`); g.addColorStop(0.5, `rgba(255,255,255,${a * 0.42})`); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(x - r, y - r, 2 * r, 2 * r); };
  for (let i = 0; i < 16; i++) {
    const X = (i % 4) * N, Y = Math.floor(i / 4) * N, mx = X + N / 2, my = Y + N / 2; c.save(); c.beginPath(); c.rect(X + 1, Y + 1, N - 2, N - 2); c.clip();
    if (i < 8) {
      for (let k = 0; k < 34; k++) soft(mx + bell() * 66, my + bell() * 76, 9 + rnd() * 30, 0.045 + 0.05 * rnd());
      // Shreds: short bent chains of small drops, thick at one end; between them clusters of beads.
      for (let k = 0; k < 60; k++) { let x = mx + bell() * 74, y = my + bell() * 76, a = bell() * 1.3 + (rnd() < 0.5 ? 0 : Math.PI), r = 0.7 + 1.5 * rnd() ** 2; const bend = bell() * 0.12, n = 5 + rnd() * 16; for (let j = 0; j < n && r > 0.3; j++) { dot(x, y, r, 0.1 + 0.3 * rnd(), 1.2); x += Math.sin(a) * (r + 1.4) + bell(); y += Math.cos(a) * (r + 1.4) + bell(); a += bend; r *= 0.94; } }
      for (let k = 0; k < 46; k++) { const x = mx + bell() * 84, y = my + bell() * 84, w = 3 + rnd() * 13; for (let j = 0; j < 26; j++) dot(x + bell() * w, y + bell() * w * 1.4, 0.3 + 0.8 * rnd() ** 3, 0.25 + 0.4 * rnd()); }
    }
    if (i < 12) for (let k = 0, n = i < 8 ? 700 : 420; k < n; k++) { const wide = i < 8 ? 74 : 92; dot(mx + bell() * wide * 1.25, my + bell() * wide * 1.25, 0.3 + 1.1 * rnd() ** 5, 0.3 + 0.5 * rnd(), 1 + rnd() * 0.8); }
    else { for (let k = 0; k < 60; k++) soft(mx + bell() * 66, my + bell() * 66, 10 + rnd() * 34, 0.05 + 0.05 * rnd()); for (let k = 0; k < 900; k++) dot(mx + bell() * 92, my + bell() * 92, 0.4 + rnd() * 0.5, 0.10); }
    c.restore();
  }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.NoColorSpace; t.anisotropy = 4; return t;
}

/**
 * @param {THREE.Group} group @param {object} track contract Track
 * @param {{ piers: object, time: { value: number }, mood: object, street: { value: number }, sea: object, count: number, random?: () => number }} o piers: piersOf(); sea: createSea(); count: pieces of spray per pier
 * @returns {{ sounds: { places: object[], shots: object[] }, update(dt: number, waves: number, dist: number, flash: number), sprayOver(x: number, z: number): number, burst(power?: number), dispose() }}
 */
export function createBreakers(group, track, { piers, time, mood, street, sea, count, random = Math.random }) {
  const { spots, go } = piers, rnd = seeded(4711), trash = [], keep = (x) => { trash.push(x); return x; }, n = spots.length, light = { value: new THREE.Color() }, lamp = { value: new THREE.Color() }, pictures = { value: keep(sprayPictures()) }, big = { value: 0 };
  const put = (g, name, o, order) => { const m = new THREE.Mesh(g, keep(new THREE.ShaderMaterial({ name, fog: true, ...OVER, side: THREE.DoubleSide, ...o, uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uTime: time, uGo: { value: go }, uLight: light, uLamp: lamp, uSpray: pictures, uBig: big, ...o.uniforms } }))); m.name = name; m.frustumCulled = false; m.renderOrder = order; m.visible = false; group.add(m); return m; };

  // ---- jets: every drop of a jet flies the same way, only not as fast, so they stand as a bent thread that tears; around them fine drops and thin mist
  const corners = keep(new THREE.PlaneGeometry(2, 2)), g = keep(new THREE.InstancedBufferGeometry()), A = [], B = [], C = [], D = [];
  g.index = corners.index; g.setAttribute('position', corners.attributes.position);
  for (const s of spots) {
    const jets = Array.from({ length: JETS }, () => { const u = (rnd() + rnd() - 1) * 0.95, mid = 1 - Math.abs(u) ** 1.6; return { u, high: (0.22 + 0.78 * mid) * (0.45 + 0.6 * rnd() ** 1.4), lean: u * 5 + (rnd() - 0.5) * 3.5, late: Math.abs(u) * 0.4 + rnd() * 0.45, wind: 0.75 + 0.5 * rnd() }; });
    for (let i = 0; i < count; i++) {
      const k = i % 20, kind = k < 11 ? 0 : k < 16 ? 1 : 2, j = jets[Math.floor(rnd() * JETS)], f = kind === 2 ? 0.3 + 0.7 * rnd() : 0.3 + 0.7 * Math.sqrt(rnd()), wide = kind === 1 ? 2 : 1;
      A.push(s.x, s.z, s.tx, s.tz); B.push(j.u * s.wide * 0.5, j.high * s.high * f * f, j.late + 0.12 * rnd(), s.i); C.push(kind, kind === 0 ? 1.9 + 2.3 * rnd() : kind === 1 ? 1.3 + 1.6 * rnd() : 3 + 3 * rnd(), rnd() * 60, j.wind * (kind === 2 ? 1.1 : kind === 1 ? 1.15 : 1));
      D.push(j.lean, (rnd() + rnd() - 1) * wide, (rnd() + rnd() - 1) * wide, (rnd() + rnd() - 1) * wide);
    }
  }
  g.setAttribute('aAt', new THREE.InstancedBufferAttribute(new Float32Array(A), 4)); g.setAttribute('aFly', new THREE.InstancedBufferAttribute(new Float32Array(B), 4)); g.setAttribute('aDrop', new THREE.InstancedBufferAttribute(new Float32Array(C), 4)); g.setAttribute('aWay', new THREE.InstancedBufferAttribute(new Float32Array(D), 4)); g.instanceCount = n * count;
  const spray = put(g, 'bridge spray', {
    vertexShader: /* glsl */`
      #include <common>
      #include <fog_pars_vertex>
      uniform float uTime; uniform vec4 uGo[${n}]; attribute vec4 aAt, aFly, aDrop, aWay; varying vec2 vC, vUv; varying vec4 vK; varying vec2 vHigh;
      void main() {
        vec4 sea = uGo[int(aFly.w + 0.5)]; float t = uTime - sea.x - aFly.z, clump = step(aDrop.x, 0.5), mist = step(1.5, aDrop.x), high = aFly.y * sea.y * 1.75;
        // Thrown up, slowed by the air and taken along by the wind; mist is held by the air and hardly falls.
        float drag = clump > 0.5 ? 0.26 : mist > 0.5 ? 1.5 : 0.4 + 0.35 * fract(aDrop.z * 3.7), g = mist > 0.5 ? 1.3 : 9.8, up = mist > 0.5 ? high * 1.45 : sqrt(19.6 * high) * (1.0 + 0.09 * sqrt(high) * drag), fade = exp(-drag * max(t, 0.0));
        float y = (up + g / drag) / drag * (1.0 - fade) - g / drag * t, vy = (up + g / drag) * fade - g / drag, life = mist > 0.5 ? 5.6 : up / 4.9 + 0.5, s = clamp(t / life, 0.0, 1.0);
        float blow = 15.0 * aDrop.w * sea.y, far = -1.2 + blow * (t - (1.0 - fade) / drag), run = blow * (1.0 - fade), open = 0.25 + 0.8 * t * (1.0 - 0.09 * t); vec3 wind = vec3(${WIND[0].toFixed(2)}, 0.0, ${WIND[1].toFixed(2)}), way = vec3(aAt.z, 0.0, aAt.w);
        vec3 at = vec3(aAt.x, ${SEA.toFixed(2)} + y, aAt.y) + way * (aFly.x + aWay.x * t) + wind * far + aWay.yzw * open;
        vec4 mvPosition = viewMatrix * vec4(at, 1.0); vec2 w = (viewMatrix * vec4(wind * run + way * aWay.x + vec3(0.0, vy, 0.0), 0.0)).xy; float l = length(w); w = l > 0.01 ? w / l : vec2(0.0, 1.0);
        float turn = (fract(aDrop.z * 1.7) - 0.5) * (mist > 0.5 ? 6.0 : 2.2); w = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * w;
        float size = aDrop.y * (clump > 0.5 ? 0.5 + 0.42 * t : mist > 0.5 ? 0.5 + 0.6 * t : 0.55 + 0.5 * t), draw = mist > 0.5 ? 1.0 : 1.05 + min(0.75, 0.03 * l);
        mvPosition.xy += (vec2(w.y, -w.x) * position.x + w * position.y * draw) * size;
        // Over the deck it falls onto the road, not through it. Thin near the eye: the road stays in sight.
        float deck = vy < 0.0 && far > sea.w ? smoothstep(-0.1, mist > 0.5 ? 3.0 : 1.6, y - sea.z) : 1.0;
        float seen = t > 0.0 && t < life && y > -2.0 ? deck * smoothstep(0.0, 0.04, s) * smoothstep(-2.0, 0.5, y) * (1.0 - smoothstep(0.6, 1.0, s)) * smoothstep(mix(2.0, 5.0, mist), mix(14.0, 28.0, mist), -mvPosition.z) : 0.0;
        float cell = (clump > 0.5 ? 0.0 : mist > 0.5 ? 12.0 : 8.0) + floor(fract(aDrop.z * 5.3) * (clump > 0.5 ? 7.99 : 3.99));
        vUv = (vec2(mod(cell, 4.0), 3.0 - floor(cell / 4.0)) + 0.5 + vec2(position.x * (fract(aDrop.z * 2.3) < 0.5 ? -1.0 : 1.0), position.y) * 0.495) * 0.25;
        vC = position.xy; vK = vec4(seen, aDrop.xz, s); vHigh = vec2(y - sea.z, y / max(high, 1.0)); gl_Position = seen > 0.004 ? projectionMatrix * mvPosition : vec4(2.0, 2.0, 2.0, 1.0);
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */`
      #include <common>
      #include <fog_pars_fragment>
      uniform sampler2D uSpray; uniform vec3 uLight, uLamp; varying vec2 vC, vUv; varying vec4 vK; varying vec2 vHigh;
      void main() {
        float water = texture2D(uSpray, vUv).r, a, tone;
        // Dense at first; then only its thick places are left, threads, beads and drops.
        if (vK.y < 0.5) { float gone = 0.24 * vK.w; a = clamp((water - gone) * (2.5 - 1.3 * vK.w), 0.0, 0.93); tone = 0.66 + 0.5 * water; }
        else if (vK.y < 1.5) { a = min(0.85, water * 1.5); tone = 1.05; }
        else { a = water * 0.34; tone = 0.72 + 0.25 * water; }
        a *= vK.x; if (a < 0.004) discard;
        tone *= 0.86 + 0.28 * fract(vK.z * 7.3) + 0.1 * vC.y;
        vec3 light = uLight * tone * mix(vec3(0.66, 0.78, 0.8), vec3(1.0), smoothstep(0.0, 0.6, vHigh.y)) + uLamp * tone * exp(-pow((vHigh.x - 4.0) / 8.0, 2.0));
        gl_FragColor = vec4(light, a);
        #include <fog_fragment>
      }`,
  }, 6);

  // ---- what lands on the road splashes, runs across it and drains away
  const pos = [], run = [], idx = [], NU = 8, NV = 18, half = track.def.width / 2, at = {};
  for (const s of spots) {
    const k = pos.length / 3;
    for (let j = 0; j <= NV; j++) for (let i = 0; i <= NU; i++) { const d = s.d + (j / NV - 0.5) * 46, lat = half * (1 - 2 * i / NU), p = track.pointAt(d, at), x = p.x + p.nx * lat, z = p.z + p.nz * lat; pos.push(x, track.heightAt(x, z) + 0.02, z); run.push((j / NV - 0.5) * 46, i / NU * 2 * half, s.i); }
    for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) { const a = k + j * (NU + 1) + i; idx.push(a, a + 1, a + NU + 1, a + NU + 1, a + 1, a + NU + 2); }
  }
  const ground = keep(new THREE.BufferGeometry()); ground.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); ground.setAttribute('aRun', new THREE.Float32BufferAttribute(run, 3)); ground.setIndex(idx);
  const wash = put(ground, 'bridge wash', {
    polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
    vertexShader: /* glsl */`
      #include <common>
      #include <fog_pars_vertex>
      uniform float uTime; uniform vec4 uGo[${n}]; attribute vec3 aRun; varying vec4 vR;
      void main() { vec4 sea = uGo[int(aRun.z + 0.5)]; vR = vec4(aRun.xy, uTime - sea.x - ${LANDS.toFixed(1)}, smoothstep(0.7, 0.9, sea.y)); vec4 mvPosition = viewMatrix * vec4(position, 1.0); gl_Position = vR.z < 0.0 || vR.z > ${RUNS.toFixed(1)} || vR.w <= 0.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */`
      #include <common>
      #include <fog_pars_fragment>
      ${NOISE} uniform vec3 uLight, uLamp; varying vec4 vR;
      void main() {
        float t = vR.z, wide = 1.0 - smoothstep(0.45, 1.0, abs(vR.x) / 23.0 + 0.5 * (vn(vR.xy * vec2(0.22, 0.12)) - 0.5)); vec2 q = vR.xy - vec2(0.0, 5.0 * (1.0 - exp(-0.8 * t)));
        // Single splashes at first, then a net of foam that thins out.
        float hit = vn(vR.xy * 2.6 + 7.0) * 0.5 + vn(vR.xy * 9.0) * 0.5, drops = smoothstep(0.62, 0.78, hit) * exp(-1.3 * t) * smoothstep(0.0, 0.15, t);
        q.y *= 0.62; q += 0.5 * vec2(vn(q * 1.3 + 3.0), vn(q * 1.3 + 17.0)); // drawn out down the slope of the road
        float a1 = vn(q * 0.55), a2 = vn(q * 3.4 + 5.0), a3 = vn(q * 8.5), a4 = vn(q * 21.0), web = max(0.0, 1.0 - 7.0 * abs(a2 * 0.6 + a3 * 0.4 - 0.5)) * smoothstep(0.25, 0.7, a4 * 0.6 + a3 * 0.4) * smoothstep(0.38, 0.72, a1 + 0.2 * a3), left = smoothstep(0.1, 0.6, t) * (1.0 - smoothstep(1.2, ${RUNS.toFixed(1)}, t + 2.5 * a1));
        float a = wide * vR.w * clamp(drops * 0.8 + web * left * 0.6, 0.0, 0.8); if (a < 0.01) discard;
        gl_FragColor = vec4(uLight * 0.8 + uLamp * 0.5, a);
        #include <fog_fragment>
      }`,
  }, 4);

  // ---- spindrift: foam the wind tears off the breaking crests around the eye
  const torn = keep(new THREE.InstancedBufferGeometry()), many = count, T = []; torn.index = corners.index; torn.setAttribute('position', corners.attributes.position);
  for (let i = 0; i < many; i++) T.push(rnd() * 420, rnd() * 420, rnd(), rnd());
  torn.setAttribute('aAt', new THREE.InstancedBufferAttribute(new Float32Array(T), 4)); torn.instanceCount = many;
  const drift = put(torn, 'spindrift', {
    uniforms: { ...sea.ocean, uShore: sea.shore, uRegion: sea.region },
    vertexShader: /* glsl */`
      #include <common>
      #include <fog_pars_vertex>
      uniform float uTime, uBig; uniform sampler2D uShore; uniform vec4 uRegion; attribute vec4 aAt; varying vec2 vUv; varying float vSeen; ${OCEAN_GLSL}
      void main() {
        float beat = uTime * (0.42 + 0.2 * aAt.w) + aAt.z, t = fract(beat), n = floor(beat), age = t / (0.42 + 0.2 * aAt.w);
        vec2 p = aAt.xy + 37.0 * vec2(fract(n * 0.618), fract(n * 0.383)); p += 420.0 * floor((cameraPosition.xz - p) / 420.0 + 0.5);
        float shore = (texture2D(uShore, (p - uRegion.xy) * uRegion.zw).r - 0.5) * 160.0, full = uBig * groups(p) * smoothstep(-20.0, -70.0, shore) * step(${(1150 + 120).toFixed(1)}, p.x) * step(p.x, 2670.0) * step(-840.0, p.y) * step(p.y, 70.0);
        vec4 m = textureLod(uTile0, p / ${TILES[0].size.toFixed(1)}, 0.0); vec3 at = vec3(p.x, ${SEA.toFixed(2)}, p.y) + full * vec3(${SHARP.toFixed(2)}, 1.0, ${SHARP.toFixed(2)}) * m.xyz;
        at += vec3(${WIND[0].toFixed(2)}, 0.0, ${WIND[1].toFixed(2)}) * age * 11.0 + vec3(0.0, 0.3 + 1.7 * age - 0.75 * age * age, 0.0);
        vec4 mvPosition = viewMatrix * vec4(at, 1.0); vec2 w = normalize((viewMatrix * vec4(${WIND[0].toFixed(2)}, 0.12, ${WIND[1].toFixed(2)}, 0.0)).xy + vec2(0.0001, 0.0)); float size = (0.9 + 1.5 * aAt.w) * (0.6 + 1.1 * age);
        mvPosition.xy += (vec2(w.y, -w.x) * position.x * 0.7 + w * position.y * 1.7) * size;
        vSeen = full * smoothstep(0.35, 0.9, m.w) * smoothstep(0.3, 1.8, m.y) * smoothstep(0.0, 0.12, t) * (1.0 - t) * smoothstep(210.0, 150.0, distance(p, cameraPosition.xz)) * smoothstep(3.0, 14.0, -mvPosition.z);
        float cell = 8.0 + floor(aAt.w * 7.99); vUv = (vec2(mod(cell, 4.0), 3.0 - floor(cell / 4.0)) + 0.5 + position.xy * 0.495) * 0.25; gl_Position = vSeen > 0.01 ? projectionMatrix * mvPosition : vec4(2.0, 2.0, 2.0, 1.0);
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */`
      #include <common>
      #include <fog_pars_fragment>
      uniform sampler2D uSpray; uniform vec3 uLight; varying vec2 vUv; varying float vSeen;
      void main() { float a = texture2D(uSpray, vUv).r * vSeen * 0.8; if (a < 0.004) discard; gl_FragColor = vec4(uLight * 0.9, a);
        #include <fog_fragment>
      }`,
  }, 9);

  // What is heard of it (js/audio/harbour.js): every blow, and the roar of the sea under the bridge.
  const surf = { kind: 'surf', on: 0, points: [] }, sounds = { places: [surf], shots: [] };
  for (let d = PIERS[0][0] - 40; d <= PIERS.at(-1)[0] + 20; d += 30) for (const l of EDGES) { const p = track.pointAt(d, {}); surf.points.push({ x: p.x + p.nx * l, y: SEA + 6, z: p.z + p.nz * l }); }
  const over = {};
  function strike(s, power) {
    sounds.shots.push({ kind: 'breaker', x: s.x, y: SEA + 0.6 * s.high, z: s.z, power: 0.35 + 0.9 * power * power, falls: 2 + 0.7 * power }); s.at = time.value; s.power = power; go[s.i].set(s.at, power, s.high, s.out + 1); }
  return {
    sounds,
    /** A sea at every pier now (to look at them). */
    burst(power = 1) { for (const s of spots) strike(s, power); },
    update(dt, k, dist, flash = 0) {
      sounds.shots.length = 0; surf.on = k;
      const age = (s) => time.value - s.at; spray.visible = spots.some((s) => age(s) >= 0 && age(s) < LIFE); wash.visible = spots.some((s) => age(s) > LANDS && age(s) < LANDS + RUNS);
      drift.visible = k > 0.01; big.value = k;
      if (!spray.visible && !wash.visible && !drift.visible) return;
      const { sun, sky } = mood.tone, L = light.value; L.setRGB(sky.r * 3.3 + sun.r * 0.45 + flash * 0.5, sky.g * 3.3 + sun.g * 0.45 + flash * 0.55, sky.b * 3.3 + sun.b * 0.45 + flash * 0.68);
      lamp.value.setRGB(0.19, 0.145, 0.1).multiplyScalar(street.value * Math.max(0, 1 - 1.6 * L.g)); // by day the lamps do not show on it
      if (k < 0.2 || !(dt > 0)) return;
      for (const s of spots) {
        const ahead = s.d - dist, h = seasAt(s.x - WIND[0] * 3, s.z - WIND[1] * 3, time.value, -99, over).y * k, crest = s.h1 > s.h0 && s.h1 >= h ? s.h1 : 0;
        s.h0 = s.h1; s.h1 = h;
        if (ahead < -30 || ahead > 400) s.passed = false;
        if (crest < BREAKS || (age(s) >= 0 && age(s) < REST)) continue;
        let power = Math.min(1.02, 0.5 + 0.26 * (crest - BREAKS) + 0.14 * random());
        // Once for the car: it hangs over the road when the car gets there.
        if (!s.passed && ahead > 45 && ahead < 150) { s.passed = true; if (random() < 0.75) power = 0.88 + 0.14 * random(); }
        strike(s, power);
      }
    },
    /** 0..1: water in the air over the road at a place. */
    sprayOver(x, z) {
      let most = 0;
      for (const s of spots) {
        const t = time.value - s.at; if (!(t > 1 && t < 6) || s.power < 0.75) continue;
        const dx = x - s.x, dz = z - s.z, along = Math.abs(dx * s.tx + dz * s.tz), far = dx * WIND[0] + dz * WIND[1], front = s.power * 15 * (t - (1 - Math.exp(-0.26 * t)) / 0.26) * 1.25;
        if (far < -4 || far > front) continue;
        most = Math.max(most, Math.max(0, 1 - along / (s.wide * 0.8)) * Math.min(1, (6 - t) / 1.6));
      }
      return Math.min(1, most * 1.4);
    },
    dispose() { spray.removeFromParent(); drift.removeFromParent(); wash.removeFromParent(); for (const t of trash) t.dispose(); },
  };
}
