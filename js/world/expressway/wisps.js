// Mist in the mountains, in soft cards that each have their place: it lies in the valleys on calm mornings, tears off the walls and
// climbs them after rain, and hangs between the trees while the forest is still wet. One mesh, one material. Every card knows the slope
// it lies on, so it fades out toward the ground instead of being cut by it. When there is how much: airOf() (pure).
import * as THREE from 'three';
import { fbm2, seeded, smooth } from '../noise.js';
import { SKY_AT, skyAtUniforms } from './skyAt.js';
import { OVER } from './surfaces.js';
import { sunHour } from './alps.js';
import { FOREST, LAKE } from './highland.js';

const clamp01 = (x) => Math.min(1, Math.max(0, x));
/** Cards of each kind on the High tier: in the valleys, on the walls, between the trees. */
const COUNT = [250, 210, 300];

/**
 * How much mist there is, 0..1: valley, walls, forest.
 * @param {{ hour: number, rain: number, wind: number, wet: number, clouds: number, thunder: number }} now wet: 0..1, water that lies on the land
 */
export function airOf({ hour, rain, wind, wet, clouds = 0, thunder = 0 }, out = [0, 0, 0]) {
  const early = smooth(3.6, 5.2, hour) * (1 - smooth(8.4, 10.4, hour)), late = 0.4 * smooth(18.6, 20.5, hour), calm = 1 - smooth(0.3, 0.75, wind), dry = 1 - smooth(0.08, 0.45, rain), damp = clamp01(wet * 1.6) * (1 - smooth(0.4, 0.85, rain));
  out[0] = clamp01(Math.max(early, late) * dry * calm + 0.7 * damp * calm) * (1 - clouds);
  out[1] = clamp01(1.05 * damp + 0.45 * smooth(0.05, 0.4, rain) + 0.22 * early * calm) * (1 - 0.7 * thunder) * (1 - 0.6 * clouds);
  out[2] = clamp01((0.9 * damp + 0.75 * early * dry) * calm) * (1 - 0.5 * clouds);
  return out;
}

/** 0..1: how hard it still drips from the old cedars once the rain has stopped. @param {number} u m along the road over the summit @param {{ rain: number, wet: number }} now */
export const dripOf = (u, { rain, wet }) => (u > FOREST[0] && u < FOREST[1] ? smooth(0, 30, Math.min(u - FOREST[0], FOREST[1] - u)) * smooth(0.12, 0.5, wet) * (1 - smooth(0, 0.12, rain)) : 0);

/** Where the cards lie: { kind, x, y, z, size, flat, gx, gz, bend, h, from, till }: the ground around is h + gx dx + gz dz + bend d². Pure. */
export function wispPlan(track, land, share = 1) {
  const rnd = seeded(613), list = [[], [], []], [pass, summit] = track.routes, at = {};
  const card = (kind, x, z, lift, size, flat) => {
    const h = land.heightAt(x, z), e = size * 0.6, E = land.heightAt(x + e, z), W = land.heightAt(x - e, z), N = land.heightAt(x, z + e), S = land.heightAt(x, z - e), gx = (E - W) / (2 * e), gz = (N - S) / (2 * e), bend = ((E + W + N + S) / 4 - h) / (e * e), k = land.alp(x, z), [a, b] = k > 0.3 ? land.range.sun(x, z) : [0, 24];
    list[kind].push({ kind, x, y: h + lift, z, size, flat, gx, gz, bend, h, from: a, till: b });
  };
  // Heights in steps of 70 m: hollows for the valley mist, steep places for the shreds.
  const D = 70, X0 = -1700, Z0 = 1780, NX = 66, NZ = 28, H = new Float32Array(NX * NZ); for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) H[j * NX + i] = land.heightAt(X0 + i * D, Z0 + j * D);
  const low = [], wall = []; for (let j = 2; j < NZ - 2; j++) for (let i = 2; i < NX - 2; i++) {
    const k = j * NX + i, h = H[k], x = X0 + i * D, z = Z0 + j * D, round = (H[k - 2] + H[k + 2] + H[k - 2 * NX] + H[k + 2 * NX] + H[k - 1 - NX] + H[k + 1 + NX] + H[k + 1 - NX] + H[k - 1 + NX]) / 8 - h;
    if (h > 25 && h < 470 && round > 9) low.push([x, z, round]);
    const s = Math.hypot(H[k + 1] - H[k - 1], H[k + NX] - H[k - NX]) / (2 * D); if (h > 300 && h < 860 && s > 0.62 && land.alp(x, z) > 0.4) wall.push([x, z, s]);
  }
  const some = (from, n, fn) => { for (let k = 0; k < n && from.length; k++) fn(from[Math.floor(rnd() * from.length)]); };
  some(low, Math.round(COUNT[0] * share), ([x, z, deep]) => { const size = 55 + rnd() * 75, flat = 0.2 + rnd() * 0.12; card(0, x + (rnd() - 0.5) * D, z + (rnd() - 0.5) * D, size * flat * (0.25 + 0.4 * rnd()) + Math.min(10, deep * 0.12), size, flat); });
  for (let k = 0; k < Math.round(22 * share); k++) { const a = rnd() * 6.283, r = Math.sqrt(rnd()) * 0.85, c = Math.cos(LAKE.turn), s = Math.sin(LAKE.turn), u = Math.cos(a) * r * LAKE.rx, v = Math.sin(a) * r * LAKE.rz; card(0, LAKE.x + u * c - v * s, LAKE.z + u * s + v * c, 8.5, 34 + rnd() * 26, 0.14); const o = list[0].at(-1); o.h = LAKE.y; o.y = LAKE.y + 2.6; o.gx = o.gz = o.bend = 0; }
  some(wall, Math.round(COUNT[1] * share), ([x, z]) => card(1, x + (rnd() - 0.5) * D, z + (rnd() - 0.5) * D, 14 + rnd() * 34, 38 + rnd() * 62, 0.3 + rnd() * 0.25));
  // Between the trees: beside the road under the old cedars, and in the woods on the way down to the sea.
  for (let k = 0; k < Math.round(COUNT[2] * share); k++) {
    const old = k % 5 < 3, u = old ? FOREST[0] - 40 + rnd() * (FOREST[1] - FOREST[0] + 60) : 4900 + rnd() * 2600, road = old ? summit : pass, side = rnd() < 0.5 ? -1 : 1, l = side * (rnd() < 0.12 ? rnd() * 5 : road.half + 3 + rnd() ** 1.4 * (old ? 34 : 60)), p = track.pointAt(road.base + u, at), x = p.x + p.nx * l, z = p.z + p.nz * l;
    if (!old && fbm2(u * 0.004, 3, 2, 0, 617) < 0.45) continue; if (land.bare(x, z)) continue;
    const size = 9 + rnd() * 13; card(2, x, z, 1 + rnd() * 1.6, size, 0.22 + rnd() * 0.12); const o = list[2].at(-1); if (Math.abs(l) < road.half + 1) { o.h = p.y; o.y = p.y + 1.2; o.gx = o.gz = o.bend = 0; }
  }
  return list.flat();
}

/** @param {THREE.Group} root @param {object} track @param {object} land createLand() @param {object} o mood, noise, time, day, share (of the tier) */
export function createWisps(root, track, land, { mood, noise, time, day, share = 1 }) {
  if (!land.high) return { mesh: null, update() {}, dispose() {} };
  const plan = wispPlan(track, land, Math.min(1.15, share)), n = plan.length, corner = new Float32Array(n * 12), place = new Float32Array(n * 16), form = new Float32Array(n * 16), lie = new Float32Array(n * 16), idx = [], rnd = seeded(619);
  plan.forEach((o, i) => { const seed = rnd(); [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, b], k) => { const v = i * 4 + k; corner.set([a, b, o.kind], v * 3); place.set([o.x, o.y, o.z, seed], v * 4); form.set([o.size, o.flat, o.gx, o.gz], v * 4); lie.set([o.h, o.from, o.till, o.bend], v * 4); }); const v = i * 4; idx.push(v, v + 1, v + 2, v, v + 2, v + 3); });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(corner, 3)); g.setAttribute('aPlace', new THREE.BufferAttribute(place, 4)); g.setAttribute('aForm', new THREE.BufferAttribute(form, 4)); g.setAttribute('aLie', new THREE.BufferAttribute(lie, 4)); g.setIndex(idx);
  const show = new THREE.Vector3(), m = new THREE.ShaderMaterial({
    name: 'mist in the mountains', ...OVER, side: THREE.DoubleSide, uniforms: { ...skyAtUniforms(mood), uNoise: { value: noise }, uTime: time, uShow: { value: show }, uSunHour: sunHour },
    vertexShader: /* glsl */`attribute vec4 aPlace, aForm; attribute vec4 aLie; uniform float uTime; uniform vec3 uShow; uniform vec2 uSunHour; varying vec4 vC; varying vec3 vAt; varying float vA, vSoft, vSun; varying vec4 vLie; varying vec2 vFrom;
      void main() {
        float kind = position.z, s = aPlace.w, size = aForm.x, much; vec3 c = aPlace.xyz;
        if (kind < 0.5) { much = uShow.x * 0.8; c.xz += 14.0 * vec2(sin(uTime * 0.021 + s * 40.0), cos(uTime * 0.017 + s * 71.0)); }
        else if (kind < 1.5) {
          // Climbs the wall, grows and is gone; then the next one tears off below.
          float t = fract(uTime / 3600.0 * floor(26.0 + 18.0 * s) + s * 7.0); much = uShow.y * 0.85 * smoothstep(0.0, 0.2, t) * smoothstep(1.0, 0.6, t); size *= 0.6 + 0.6 * t; vec2 up = aForm.zw / max(length(aForm.zw), 0.01);
          c += vec3(up.x * 26.0, 26.0 * min(length(aForm.zw), 1.6), up.y * 26.0) * (t - 0.4) * 1.8;
        } else { much = uShow.z * 0.5; c.xz += 2.2 * vec2(sin(uTime * 0.09 + s * 40.0), cos(uTime * 0.07 + s * 71.0)); }
        // Not all come at once.
        much *= smoothstep(s * 0.55, s * 0.55 + 0.45, kind < 0.5 ? uShow.x : kind < 1.5 ? uShow.y : uShow.z);
        float d = distance(c, cameraPosition), near = kind < 1.5 ? size * 0.45 : 4.0, full = kind < 1.5 ? size * 1.5 : 26.0; vA = much * smoothstep(near, full, d) * (kind < 1.5 ? smoothstep(5200.0, 3000.0, d) : smoothstep(420.0, 220.0, d));
        vec3 right = vec3(viewMatrix[0].x, viewMatrix[1].x, viewMatrix[2].x), top = normalize(vec3(viewMatrix[0].y, viewMatrix[1].y, viewMatrix[2].y) + vec3(0.0, 1.2, 0.0));
        vAt = c + right * position.x * size + top * position.y * size * aForm.y * (kind < 0.5 ? 1.0 : 1.25); vC = vec4(position.xy, s * 17.0, kind); vLie = vec4(aForm.zw, aLie.w, aLie.x); vFrom = vAt.xz - aPlace.xz; vSoft = max(1.2, size * aForm.y * 0.55);
        vSun = mix(1.0, smoothstep(aLie.y - 0.15, aLie.y + 0.15, uSunHour.x) * smoothstep(aLie.z + 0.15, aLie.z - 0.15, uSunHour.x), uSunHour.y);
        gl_Position = vA > 0.004 ? projectionMatrix * viewMatrix * vec4(vAt, 1.0) : vec4(0.0, 0.0, 2.0, 1.0);
      }`,
    fragmentShader: `#include <common>
      ${SKY_AT}
      uniform sampler2D uNoise; uniform float uTime; varying vec4 vC; varying vec3 vAt; varying float vA, vSoft, vSun; varying vec4 vLie; varying vec2 vFrom;
      void main() {
        vec2 q = vC.xy; float r = dot(q, q); if (r > 1.0) discard; float drift = uTime * (vC.w < 1.5 ? 0.0016 : 0.004);
        float n = texture2D(uNoise, q * vec2(0.17, 0.07) + vC.z + drift).r * 0.62 + texture2D(uNoise, q * vec2(0.47, 0.2) + vC.z * 1.7 - drift * 1.6).g * 0.38;
        float a = smoothstep(1.0, 0.05, r) * smoothstep(0.32, 0.7, n + 0.16 * (1.0 - r)) * smoothstep(-0.15, 1.0, (vAt.y - vLie.w - dot(vLie.xy, vFrom) - vLie.z * dot(vFrom, vFrom)) / vSoft);
        vec3 to = vAt - cameraPosition; float far = length(to); to /= far; float s = max(dot(to, uSunDir), 0.0);
        vec3 col = uSkyLight * (0.2 + 0.07 * q.y) + uSunLight * vSun * (0.26 + 0.1 * q.y + 0.75 * pow(s, 5.0)) * (0.8 + 0.4 * n);
        col = mix(col, hazeColor(uFog, to), 1.0 - exp(-pow(far / 5200.0, 1.5))); gl_FragColor = vec4(col, a * vA);
      }` });
  const mesh = new THREE.Mesh(g, m); mesh.name = m.name; mesh.frustumCulled = false; mesh.renderOrder = 8; mesh.visible = false; root.add(mesh);
  const want = [0, 0, 0], now = { hour: 0, rain: 0, wind: 0, wet: 0, clouds: 0, thunder: 0 }; let hour = -9;
  return {
    mesh, /** 0..1: valley, walls, forest. */ show,
    update(dt) {
      const { water } = day.weather; now.hour = day.hour; now.rain = mood.rain ?? 0; now.wind = mood.wind ?? 0; now.wet = water.film * water.cover; now.clouds = mood.clouds ?? 0; now.thunder = mood.thunder ?? 0; airOf(now, want);
      // It comes and goes slowly; a new start or another hour shows it at once.
      const k = Math.abs(day.hour - hour) > 0.3 ? 1 : 1 - Math.exp(-dt / 14); hour = day.hour; show.x += (want[0] - show.x) * k; show.y += (want[1] - show.y) * k; show.z += (want[2] - show.z) * k;
      mesh.visible = show.x + show.y + show.z > 0.02;
    },
    dispose() { mesh.removeFromParent(); g.dispose(); m.dispose(); },
  };
}
