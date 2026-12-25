// What passes close by on the great bridge: white arches over the whole road with a line of light that runs along with the traffic, a
// thread of light on every cable, and carp of cloth that swim in the wind on poles beside the railing.
import * as THREE from 'three';
import { Steel } from '../port/build.js';
import { builtMaterial, FACE } from './surfaces.js';
import { FAR_DEPTH } from './sea.js';
import { SEA } from './shore.js';
import { OTHER_SIDE } from './oncoming.js';
import { BRIDGE } from './bridge.js';

const LEFT = 11.6, RIGHT = -OTHER_SIDE - 11.6, MID = (LEFT + RIGHT) / 2, HALF = (LEFT - RIGHT) / 2, { plain: PLAIN } = FACE, LINE = 6, FISH = 7;
/** m between two arches, m of an arch beside the edge of the bridge and above the road, m between two poles with carp. */
export const ARCH = { every: 42, out: 1.0, high: 14.6 }, CARP = { every: 28, out: 1.15 };
/** Places of the arches along the road, clear of the towers. */
export const archPlaces = () => { const out = []; for (let d = BRIDGE.from + 24; d < BRIDGE.to - 12; d += ARCH.every) if (BRIDGE.towers.every((t) => Math.abs(t - d) > 20)) out.push(d); return out; };
/** [lateral, height] of an arch at k 0..1 from its left foot to its right one: upright at the sides, flat on top. */
export function archAt(k) { const t = k * Math.PI, c = Math.cos(t), s = Math.max(0, Math.sin(t)); return [MID + (HALF + ARCH.out) * Math.sign(c) * Math.abs(c) ** 0.62, -0.7 + (ARCH.high + 0.7) * s ** 0.72]; }

export function createBridgeShow(group, track, { map, noise, lit, dark, wind = 0, share = 1 }) {
  const root = new THREE.Group(), trash = [], keep = (x) => { trash.push(x); return x; }, clock = { value: 0 }, at = {}, WHITE = [0.5, 0.51, 0.5]; root.name = 'bridge show'; group.add(root);
  const spot = (d, l, y) => { const p = track.pointAt(d, at); return [p.x + p.nx * l, p.y + y, p.z + p.nz * l]; };
  // uv of a line of light: m along the road, share of its own length.
  const steel = keep(builtMaterial({ map, noise, on: { value: lit ? (dark ? 0.8 : 1) : 0 }, key: '-show', far: FAR_DEPTH.land, uniforms: { uClock: clock }, head: 'uniform float uClock;',
    more: `if (skin == 6) {
        float run = pow(0.5 + 0.5 * sin(vM.x * 0.0262 - uClock * 1.35), 5.0), slow = 0.5 + 0.5 * sin(vM.x * 0.0052 + uClock * 0.11);
        vec3 hue = mix(vec3(0.1, 0.85, 0.95), vec3(1.0, 0.42, 0.3), smoothstep(0.25, 0.75, slow)); hue = mix(hue, vec3(1.0, 0.93, 0.8), run * 0.8);
        shine = hue * uOn * (0.4 + 1.7 * run) * vColor.r; diffuseColor.rgb = vec3(0.36); }
      else if (skin == 7) { // scales in rows, a white belly, an eye
        float u = vM.x, v = vM.y; vec2 q = vec2(u * 15.0, v * 9.0); q.y += 0.5 * mod(floor(q.x), 2.0); vec2 f = fract(q) - vec2(0.0, 0.5);
        float fine = 1.0 - smoothstep(0.3, 0.9, max(fwidth(q.x), fwidth(q.y))), rim = smoothstep(0.34, 0.46, length(f)) * fine, belly = smoothstep(0.2, 0.1, abs(v - 0.5)), body = step(0.24, u) * step(u, 0.86);
        vec3 c = mix(vColor, vec3(0.62, 0.6, 0.56), max(belly, 0.7 * rim * body)); if (u > 0.86) c = mix(c, vec3(0.62, 0.6, 0.56), step(0.5, fract(v * 8.0)) * 0.8);
        float eye = min(length(vec2((u - 0.12) * 3.1, (v - 0.2) * 2.4)), length(vec2((u - 0.12) * 3.1, (v - 0.8) * 2.4))); c = mix(vec3(0.02), mix(vec3(0.62), c, smoothstep(0.16, 0.18, eye)), smoothstep(0.07, 0.09, eye)); if (u < 0.035) c = vec3(0.6);
        diffuseColor.rgb = c; shine = c * 0.1 * uOn; }` }));
  const mesh = (s, m = steel) => { const o = new THREE.Mesh(keep(s.geometry()), m); o.renderOrder = -2; root.add(o); return o; };

  // ---- arches: in parts, so that those out of sight are not drawn
  const places = archPlaces(), N = 26;
  for (let part = 0; part < places.length; part += 7) {
    const s = new Steel();
    for (const d of places.slice(part, part + 7)) {
      const p = Array.from({ length: N + 1 }, (_, i) => archAt(i / N)), side = (z, dy, k) => { const [l, y] = p[k], [a, b] = [p[Math.max(0, k - 1)], p[Math.min(N, k + 1)]], tx = b[0] - a[0], ty = b[1] - a[1], q = Math.hypot(tx, ty); return spot(d + z, l + (ty / q) * dy, y - (tx / q) * dy); };
      // Box of 0.55 x 0.7 m whose section narrows to the top; the lines lie on both faces and on the inside.
      const W = (k) => 0.52 - 0.2 * Math.sin(k / N * Math.PI);
      for (let k = 0; k < N; k++) {
        const c = (i, z, r) => side(z * 0.34, r * W(i), i), j = k + 1, A = [[-1, -1], [1, -1], [1, 1], [-1, 1]]; for (let i = 0; i < 4; i++) { const [a, b] = [A[i], A[(i + 1) % 4]]; s.quad(c(k, ...a), c(j, ...a), c(j, ...b), c(k, ...b), WHITE, PLAIN); s.quad(c(j, ...a), c(k, ...a), c(k, ...b), c(j, ...b), WHITE, PLAIN); }
        for (const z of [-0.36, 0.36]) { const e = (i, r) => side(z, r, i), uv = [d, k / N, d, j / N, d, j / N, d, k / N], quad = [e(k, -0.09), e(j, -0.09), e(j, 0.09), e(k, 0.09)]; s.quad(...(z < 0 ? quad : [quad[1], quad[0], quad[3], quad[2]]), [1, 1, 1], LINE, uv); s.quad(...(z < 0 ? [quad[1], quad[0], quad[3], quad[2]] : quad), [1, 1, 1], LINE, uv); }
      }
      for (const k of [0, N]) { const [l] = p[k]; s.box(...((q) => [q[0] - 0.7, q[1] - 0.5, q[2] - 0.7, q[0] + 0.7, q[1] + 0.35, q[2] + 0.7])(spot(d, l, 0)), [0.27, 0.28, 0.285], PLAIN); }
    }
    mesh(s);
  }

  // ---- a thread of light on every cable, on both sides of it
  if (lit) {
    const s = new Steel(), top = BRIDGE.top + SEA;
    for (const d of BRIDGE.towers) { const p = track.pointAt(d, {}), y = p.y; for (const f of [-1, 1]) for (const way of [-1, 1]) for (let i = 1; i <= BRIDGE.cables; i++) {
      const e = d + way * (22 + i * BRIDGE.every), h = y + 50 + (top - y - 56) * (i / BRIDGE.cables), X = MID + f * (HALF + 3.4 - (h - y) / (top - y) * 11.4), a = spot(e, f > 0 ? LEFT : RIGHT, 0.9), b = [p.x + p.nx * X, h, p.z + p.nz * X], PARTS = 6;
      for (let k = 0; k < PARTS; k++) { const q = (t, o) => a.map((v, n) => v + (b[n] - v) * t + (n === 1 ? o : 0)), t0 = Math.max(0.047, k / PARTS), t1 = (k + 1) / PARTS, uv = [e, t0, e - way * 40 * t1, t1, e - way * 40 * t1, t1, e, t0], r = 0.065, z = [q(t0, -r), q(t1, -r), q(t1, r), q(t0, r)].map((v) => [v[0] + p.nx * f * 0.122, v[1], v[2] + p.nz * f * 0.122]), n = z.map((v) => [v[0] - p.nx * f * 0.244, v[1], v[2] - p.nz * f * 0.244]), tone = [0.42, 0.42, 0.42]; for (const w of [z, n]) { s.quad(...w, tone, LINE, uv); s.quad(w[1], w[0], w[3], w[2], tone, LINE, [uv[2], uv[3], uv[0], uv[1], uv[0], uv[1], uv[2], uv[3]]); } }
    } }
    mesh(s);
  }

  // ---- carp on poles, three to a pole
  const s = new Steel(), GREY = [0.3, 0.31, 0.32]; s.tube([[0, -0.6, 0], [0, 8.6, 0]], [0.07, 0.045], GREY, 7, PLAIN); s.tube([[0, 8.6, 0], [0, 8.72, 0], [0, 8.95, 0], [0, 9.07, 0]], [0.05, 0.16, 0.16, 0.03], [0.55, 0.38, 0.06], 8, PLAIN);
  [[7.7, 3.9, 0.46, [0.05, 0.055, 0.07]], [6.35, 3.3, 0.4, [0.5, 0.045, 0.03]], [5.15, 2.7, 0.33, [0.04, 0.17, 0.46]]].forEach(([y, L, R, c]) => {
    const M = 12, K = 10, r = (u) => R * (u < 0.12 ? 0.78 + 1.8 * u : u < 0.8 ? 1 - 0.62 * ((u - 0.12) / 0.68) ** 1.4 : 0.38 + 0.9 * (u - 0.8) / 0.2), flat = (u) => (u > 0.8 ? 1 - 0.75 * (u - 0.8) / 0.2 : 1);
    const p = (i, k) => { const u = i / M, t = k / K * 2 * Math.PI; return [Math.sin(t) * r(u) * flat(u), y + Math.cos(t) * r(u), 0.2 + u * L]; };
    for (let i = 0; i < M; i++) for (let k = 0; k < K; k++) { const w = [p(i, k), p(i + 1, k), p(i + 1, k + 1), p(i, k + 1)], uv = [i / M, k / K, (i + 1) / M, k / K, (i + 1) / M, (k + 1) / K, i / M, (k + 1) / K]; s.quad(w[3], w[2], w[1], w[0], c, FISH, [uv[6], uv[7], uv[4], uv[5], uv[2], uv[3], uv[0], uv[1]]); if (i === 0 || i === M - 1) s.quad(...w, c, FISH, uv); }
    s.beam([0, y + R * 0.7, 0], [0, y + R * 0.7, 0.25], 0.03, 0.03, GREY, PLAIN);
  });
  const cloth = keep(builtMaterial({ map, noise, on: { value: lit ? 1 : 0 }, key: '-show', far: FAR_DEPTH.land, uniforms: { uClock: clock }, head: 'uniform float uClock;', more: '' })), swim = steel.onBeforeCompile;
  cloth.onBeforeCompile = (sh, r) => { swim(sh, r); sh.uniforms.uWind = { value: 0.6 + 0.8 * wind };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uClock, uWind;').replace('vSkin = aSkin;', `vSkin = aSkin;
      if (aSkin > 6.5) { float own = instanceMatrix[3].x * 0.37 + position.y * 1.9, t = uClock * (2.6 + 1.6 * uWind); transformed.x += uv.x * uv.x * 0.62 * sin(uv.x * 5.2 - t + own); transformed.y += uv.x * (0.22 * sin(uv.x * 3.4 - t * 0.8 + own * 1.7) - 0.75 * (1.0 - min(1.0, uWind + 0.15 * sin(t * 0.13 + own)))); }`); };
  cloth.customProgramCacheKey = () => 'expressway-carp';
  const poles = []; for (let d = BRIDGE.from + 38; d < BRIDGE.to - 10; d += CARP.every / Math.max(0.5, share)) for (const l of [LEFT + CARP.out, RIGHT - CARP.out]) poles.push([d, l]);
  const fish = new THREE.InstancedMesh(keep(s.geometry()), cloth, poles.length), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), Y = new THREE.Vector3(0, 1, 0);
  // They stream away from the road and back, never over a lane.
  poles.forEach(([d, l], i) => { const p = track.pointAt(d, at), f = l > 0 ? 1 : -1, a = Math.atan2(-p.tx + p.nx * f * 0.75, -p.tz + p.nz * f * 0.75); fish.setMatrixAt(i, m4.compose(v.set(p.x + p.nx * l, p.y, p.z + p.nz * l), q.setFromAxisAngle(Y, a), one)); });
  fish.computeBoundingSphere(); fish.renderOrder = -2; root.add(fish); trash.push(fish);

  return { root, poles, update(dt) { clock.value = (clock.value + dt) % 7200; }, dispose() { root.removeFromParent(); for (const o of trash) o.dispose(); } };
}
