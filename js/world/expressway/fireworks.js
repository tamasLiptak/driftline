// Fireworks over the bay: they start when the car drives onto the great bridge on a clear evening or night, burst ahead of it on both
// sides, and end with a finale. Every spark is a point whose way is worked out on the graphics card from the time of its burst.
import * as THREE from 'three';
import { SEA } from './shore.js';
import { BRIDGE } from './bridge.js';
import { seeded } from '../noise.js';

/** Bursts that can burn at once; s a shell climbs; s a burst lasts at most. */
const SHELLS = 8, RISE = 1.5, LIFE = 4.2, ECHO = 9;
/** m along the road between which shells go up. */
export const SHOW = { from: 1290, to: 2420 };
/** In a room the shells belong to its clock: every SLOT s one may go up somewhere over the bridge (chance, and toward the end of it), if somebody drives where it is seen well: m ahead of that car, m deep. */
const SLOT = 0.12, SHARE = [0.6, 0.9], LATE = BRIDGE.to - 300, VIEW = [230, 260], EAR = 700;
const TINTS = [[1.0, 0.24, 0.14], [0.2, 0.55, 1.0], [1.0, 0.72, 0.3], [0.25, 1.0, 0.5], [1.0, 0.35, 0.75], [0.7, 0.4, 1.0], [1.0, 0.95, 0.85]];

/**
 * @param {{ sparks: number }} o sparks of one burst
 * @returns {{ points, fire: { at: THREE.Vector4, color: THREE.Color }, update(dt, dist, on, dark), bangs: { power, delay, crackle }[], dispose() }} fire: the burst that shines on the sea now (w its strength)
 */
export function createFireworks(track, { sparks = 150 } = {}) {
  const n = SHELLS * sparks * ECHO, dir = new Float32Array(n * 3), own = new Float32Array(n * 3), rnd = seeded(2025);
  for (let b = 0, i = 0; b < SHELLS; b++) for (let k = 0; k < sparks; k++) {
    // Evenly over a ball, a little uneven in speed.
    const y = 1 - 2 * (k + 0.5) / sparks, r = Math.sqrt(1 - y * y), t = k * 2.39996, f = 0.9 + 0.16 * rnd(), seed = rnd();
    for (let e = 0; e < ECHO; e++, i++) { dir.set([Math.cos(t) * r * f, y * f, Math.sin(t) * r * f], i * 3); own.set([b, e, k === 0 && e === 0 ? 2 : seed], i * 3); } // the first point of a shell is its flash
  }
  const geometry = new THREE.BufferGeometry(); geometry.setAttribute('position', new THREE.BufferAttribute(dir, 3)); geometry.setAttribute('aOwn', new THREE.BufferAttribute(own, 3));
  const shells = Array.from({ length: SHELLS }, () => new THREE.Vector4(0, 0, 0, -99)), tints = Array.from({ length: SHELLS }, () => new THREE.Vector4()), size = Array.from({ length: SHELLS }, () => new THREE.Vector2(60, 0)), now = { value: 0 };
  const material = new THREE.ShaderMaterial({
    name: 'fireworks', transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    uniforms: { uNow: now, uShell: { value: shells }, uTint: { value: tints }, uSize: { value: size }, uHigh: { value: 1080 }, uGain: { value: 4.6 } },
    vertexShader: /* glsl */`
      uniform float uNow, uHigh, uGain; uniform vec4 uShell[${SHELLS}], uTint[${SHELLS}]; uniform vec2 uSize[${SHELLS}];
      attribute vec3 aOwn; varying vec3 vC; varying float vK;
      void main() {
        int b = int(aOwn.x + 0.5); vec4 shell = uShell[b], tint = uTint[b]; float kind = uSize[b].y, age = uNow - shell.w - aOwn.y * (0.022 + 0.02 * min(1.0, max(0.0, uNow - shell.w))), echo = 1.0 - aOwn.y / ${ECHO.toFixed(1)}, bright = 0.0; vec3 p = shell.xyz;
        if (age < 0.0 && age > -${RISE.toFixed(2)}) { // the shell climbs, a few sparks fall behind it
          float t = 1.0 + age / ${RISE.toFixed(2)}, lag = aOwn.z * 0.16; t = max(0.0, t - lag); p.y = mix(${SEA.toFixed(1)}, shell.y, 1.0 - (1.0 - t) * (1.0 - t)); p.xz += position.xz * lag * 9.0; bright = 0.16 * (1.0 - lag * 5.5) * echo;
        } else if (age >= 0.0) {
          float slow = kind > 1.5 ? 1.25 : 2.1, life = kind > 1.5 ? ${LIFE.toFixed(1)} : 2.3 + 0.7 * aOwn.z, reach = uSize[b].x * (1.0 - exp(-slow * age));
          vec3 way = position; if (kind > 0.5 && kind < 1.5) way = vec3(normalize(position.xz + 1e-4).x, position.y * 0.16, normalize(position.xz + 1e-4).y); // a ring
          if (kind > 2.5) way *= 0.55 + 0.45 * step(0.5, fract(aOwn.z * 7.0)); // two shells in one
          p += way * reach; p.y -= (kind > 1.5 && kind < 2.5 ? 5.2 : 3.0) * age * age;
          float f = clamp(1.0 - age / life, 0.0, 1.0); bright = f * f * echo * echo * (1.0 + 2.5 * exp(-age * 9.0)); bright *= age > life * 0.55 ? 0.45 + 0.9 * step(0.45, fract(sin(aOwn.z * 91.7 + floor(uNow * 14.0)) * 437.5)) : 1.0;
        }
        bool flash = aOwn.z > 1.5; if (flash) { p = shell.xyz; bright = age > 0.0 ? 0.05 * exp(-age * 6.0) : 0.0; }
        vK = flash ? 7.0 : 3.0; vec3 hot = mix(tint.rgb * tint.rgb, vec3(1.0, 0.92, 0.75), 0.6 * exp(-max(age, 0.0) * 5.0)); vC = hot * bright * uGain;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); if (bright < 0.004 || p.y < ${SEA.toFixed(1)}) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        float px = (flash ? 95.0 : 1.5 * (0.55 + 0.45 * echo)) * uHigh / max(gl_Position.w, 1.0) * projectionMatrix[1][1] * 0.5; gl_PointSize = flash ? min(px, 700.0) : clamp(px, 2.4, 14.0); vC *= flash ? 1.0 : min(1.0, px / 2.0);
      }`,
    fragmentShader: 'varying vec3 vC; varying float vK; void main() { float r = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vC * exp(-r * r * vK) * smoothstep(1.0, 0.7, r), 1.0); }',
  });
  const points = new THREE.Points(geometry, material); points.name = 'fireworks'; points.frustumCulled = false; points.renderOrder = 9; points.visible = false;
  points.onBeforeRender = (renderer) => { material.uniforms.uHigh.value = renderer.getDrawingBufferSize(half).y; };
  const half = new THREE.Vector2(), fire = { at: new THREE.Vector4(0, 0, 0, 0), color: new THREE.Color() }, bangs = [], at = {}, heard = new Array(SHELLS).fill(true);
  let next = 0, wait = 0.4, left = 0, was = -1;

  /** What is heard of a shell. The sound comes later than the light, but only half as late as in reality, so that both belong together. */
  function sound(b, dist) { const p = track.pointAt(dist, at), far = Math.hypot(shells[b].x - p.x, shells[b].y - p.y, shells[b].z - p.z); return { power: Math.min(1, Math.max(0.55, 330 / far)), delay: far / 686, crackle: size[b].y === 2 }; }

  function launch(dist, rnd = Math.random, place = null) {
    const b = next; next = (next + 1) % SHELLS;
    const late = place === null ? dist > 2080 : place > LATE, ahead = place ?? Math.min(BRIDGE.to - 40, dist + 230 + rnd() * 260), p = track.pointAt(ahead, at), side = rnd() < 0.64 ? 1 : -1, l = side > 0 ? 95 + rnd() * 230 : -(125 + rnd() * 190), pick = rnd();
    shells[b].set(p.x + p.nx * l, 86 + rnd() * 78, p.z + p.nz * l, now.value + RISE);
    const kind = pick < 0.5 ? 0 : pick < 0.62 ? 1 : pick < 0.8 ? 2 : 3, c = kind === 2 ? TINTS[2] : TINTS[Math.floor(rnd() * TINTS.length)]; tints[b].set(...c, 1); size[b].set((kind === 2 ? 62 : 46) + rnd() * (late ? 34 : 20), kind); heard[b] = false;
  }

  /** The shells of a room since the last frame. clock: { seed, age(), others(): where on the ring the others are } */
  function shared(clock, dist) {
    const n = Math.floor((clock.age() ?? 0) / SLOT), from = slot === null || n - slot > 10 || n < slot ? n : slot; slot = n; if (from === n) return;
    const seen = [dist, ...(clock.others?.() ?? [])].filter((d) => d > SHOW.from && d < SHOW.to); if (!seen.length) return;
    for (let k = from + 1; k <= n; k++) {
      const rnd = seeded(clock.seed ^ Math.imul(k + 1, 0x27d4eb2f)), first = SHOW.from + VIEW[0], place = first + rnd() * (BRIDGE.to - 40 - first); if (rnd() > SHARE[place > LATE ? 1 : 0]) continue;
      if (now.value - shells[next].w < LIFE / 2 || !seen.some((d) => { const lo = Math.min(d + VIEW[0], BRIDGE.to - 40 - VIEW[1]); return place >= lo && place <= lo + VIEW[1]; })) continue;
      launch(dist, rnd, place);
    }
  }
  let slot = null;

  return {
    points, fire, bangs,
    /** @param {boolean} on shells go up: it is dark enough and the sky lets them be seen @param {number} dark 0 at dusk, 1 at night @param {object|null} clock of a room: everyone there sees the same shells */
    update(dt, dist, on = true, dark = 0, clock = null) {
      material.uniforms.uGain.value = 4.6 - 0.4 * dark; now.value += dt; const inside = on && dist > SHOW.from && dist < SHOW.to; bangs.length = 0;
      // Twice as fast toward the end; salvos of two or three now and then.
      if (clock) { if (on && dt > 0) shared(clock, dist); } else if (inside && dt > 0) { if (was < SHOW.from || was > SHOW.to) wait = 0.2; wait -= dt; if (left > 0 && wait < 0) { left--; launch(dist); wait = 0.16; } else if (wait < 0) { launch(dist); left = Math.random() < 0.4 ? 1 + Math.floor(Math.random() * 2) : 0; wait = left ? 0.16 : (dist > 2080 ? 0.45 : 0.9) + Math.random() * 0.7; } }
      was = dist; let best = -1, strong = 0, any = false;
      for (let b = 0; b < SHELLS; b++) {
        const age = now.value - shells[b].w; if (age < LIFE) any = true;
        if (age >= 0 && !heard[b]) { heard[b] = true; if (dist > SHOW.from - EAR && dist < SHOW.to + EAR) bangs.push(sound(b, dist)); }
        const s = age >= 0 ? Math.exp(-age * 1.7) : 0; if (s > strong) { strong = s; best = b; }
      }
      points.visible = any;
      if (best >= 0) { const t = tints[best]; fire.at.set(shells[best].x, shells[best].y, shells[best].z, strong); fire.color.setRGB(t.x, t.y, t.z); } else fire.at.w = 0;
    },
    dispose() { points.removeFromParent(); geometry.dispose(); material.dispose(); },
  };
}
