// What happens up at the summit at its hour or in its weather: the sea of clouds and the belly of a storm (cloudSea.js), balloons (balloons.js), the
// observatory that opens its dome on a clear night, shooting stars, and lightning that strikes the peaks around.
import * as THREE from 'three';
import { Steel } from '../port/build.js';
import { builtMaterial, FACE } from './surfaces.js';
import { smooth } from '../noise.js';
import { rubble } from './mountainHouses.js';
import { createClouds } from './cloudSea.js';
import { createBalloons } from './balloons.js';
import { THUNDER } from './special.js';
import { reach } from './shore.js';

/** The observatory: place, level of its terrace, way it looks. */
export const DOME = Object.freeze({ x: 672, z: 2768, y: 440.5, yaw: Math.PI + 0.35 });
const WHITE = [0.62, 0.625, 0.61], GREY = [0.33, 0.33, 0.32], DARK = [0.035, 0.037, 0.045], IRON = [0.2, 0.21, 0.23], WARM = [2.4, 1.45, 0.62], RED = [2.2, 0.16, 0.05], R = 8.2, SLIT = 0.2;

/** Half a ball over y 0 with a gap from the zenith down to the front (+z); outside pale, inside dark. */
function domeShell(s, r, slit) {
  const at = (a, b, k) => [Math.sin(b) * k, Math.cos(b) * Math.sin(a) * k, Math.cos(b) * Math.cos(a) * k], N = 22, M = 9; // a: from the front over the top to the back, b: to the side
  for (const e of [-1, 1]) for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) {
    const b0 = e * (slit + (Math.PI / 2 - slit) * j / M), b1 = e * (slit + (Math.PI / 2 - slit) * (j + 1) / M), a0 = i / N * Math.PI, a1 = (i + 1) / N * Math.PI, q = [at(a0, b0, r), at(a0, b1, r), at(a1, b1, r), at(a1, b0, r)], c = WHITE.map((v) => v * ((i + j) % 2 ? 1 : 0.955)); if (e < 0) q.reverse(); s.quad(...q, c, FACE.steel);
    const p = [at(a0, b0, r - 0.2), at(a0, b1, r - 0.2), at(a1, b1, r - 0.2), at(a1, b0, r - 0.2)]; if (e > 0) p.reverse(); s.quad(...p, DARK, FACE.plain);
  }
  for (let i = Math.round(N * 0.62); i < N; i++) { const a0 = i / N * Math.PI, a1 = (i + 1) / N * Math.PI; s.quad(at(a0, -slit, r), at(a0, slit, r), at(a1, slit, r), at(a1, -slit, r), WHITE, FACE.steel); }
  for (const e of [-1, 1]) for (let i = 0; i < Math.round(N * 0.62); i++) s.beam(at(i / N * Math.PI, e * slit, r + 0.06), at((i + 1) / N * Math.PI, e * slit, r + 0.06), 0.3, 0.3, IRON, FACE.steel);
}
/** One half of the shutter. */
function shutter(s, r, slit, e) { const N = 14, at = (a, x) => [x, Math.sin(a) * r, Math.cos(a) * r], w = Math.sin(slit) * r + 0.15; for (let i = 0; i < N; i++) { const a0 = i / N * 1.98, a1 = (i + 1) / N * 1.98, x0 = e > 0 ? 0 : -w, x1 = e > 0 ? w : 0; s.quad(at(a0, x0), at(a0, x1), at(a1, x1), at(a1, x0), WHITE.map((v) => v * 0.92), FACE.steel); s.quad(at(a0, x1), at(a0, x0), at(a1, x0), at(a1, x1), DARK, FACE.plain); } }
function telescope(s) { s.tube([[0, -5, 0], [0, 0.4, 0]], [1.1, 0.7], GREY, 14, FACE.steel); for (const e of [-1, 1]) s.beam([e * 1.35, -0.4, 0], [e * 1.35, 1.9, 0], 0.35, 0.9, IRON, FACE.steel); const d = [0, 0.77, 0.64], p = (t) => [0, 1.5 + d[1] * t, d[2] * t]; s.tube([p(-1.8), p(-1.2), p(0.6)], [1.1, 1.15, 1.05], WHITE, 18, FACE.steel); for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3, o = [Math.cos(a) * 0.98, Math.sin(a) * 0.63, -Math.sin(a) * 0.76]; s.tube([p(0.6).map((v, i) => v + o[i]), p(4.3).map((v, i) => v + o[i] * 0.95)], 0.05, IRON, 6, FACE.steel); } s.tube([p(4.2), p(4.5)], [1.0, 1.0], IRON, 18, FACE.steel); s.box(-2.4, -0.3, -1.6, -2.1, -0.1, -1.3, RED, FACE.glow); s.box(2.1, -0.3, 1.3, 2.4, -0.1, 1.6, RED, FACE.glow); }
function building(s) {
  const drum = (x, z, r, h, y0 = 0) => { s.tube([[x, y0 - 0.0, z], [x, h, z]], r, WHITE, 40, FACE.plain); s.tube([[x, h, z], [x, h + 0.35, z]], r + 0.35, IRON, 40, FACE.steel); s.tube([[x, h + 0.35, z], [x, h + 0.36, z]], [r + 0.35, r - 0.6], IRON, 40, FACE.steel); s.tube([[x, y0 - 12, z], [x, y0 + 0.9, z]], r + 0.45, GREY, 40, FACE.stone); s.tube([[x, y0 + 0.9, z], [x, y0 + 0.91, z]], [r + 0.45, r - 0.1], GREY, 40, FACE.stone); };
  drum(0, 0, R + 0.1, 8.2); drum(-19, -1, 4.1, 5.6); s.box(-15.6, -12, -4.2, -7.2, 4.4, 4.2, WHITE, FACE.plain); s.box(-15.9, 4.4, -4.6, -6.9, 4.75, 4.6, GREY, FACE.stone); s.box(-26, -14, -9, 12, -0.02, 13, GREY.map((v) => v * 0.7), FACE.plain); s.box(-26.35, -0.3, -9.35, 12.35, -0.01, 13.35, GREY, FACE.plain);
  // The terrace stands on walls of field stone.
  rubble(s, 'x', 13, 1, -26, 12, -9, -0.3, 211); rubble(s, 'x', -9, -1, -26, 12, -7, -0.3, 212); rubble(s, 'z', -26, -1, -9, 13, -9, -0.3, 213); rubble(s, 'z', 12, 1, -9, 13, -9, -0.3, 214);
  for (let k = 0; k < 4; k++) { const x = -14.2 + k * 1.75; s.box(x - 0.08, 1.0, 4.18, x + 1.38, 3.5, 4.24, IRON, FACE.steel); s.quad([x, 1.1, 4.26], [x + 1.3, 1.1, 4.26], [x + 1.3, 3.4, 4.26], [x, 3.4, 4.26], WARM, FACE.glow); }
  for (let k = 0; k < 9; k++) { const a = -1.1 + k * 0.28, c = Math.sin(a), d = Math.cos(a), y = 5.6, r = R + 0.14, t = 0.075; s.quad([Math.sin(a - t) * r, y, Math.cos(a - t) * r], [Math.sin(a + t) * r, y, Math.cos(a + t) * r], [Math.sin(a + t) * r, y + 1.5, Math.cos(a + t) * r], [Math.sin(a - t) * r, y + 1.5, Math.cos(a - t) * r], k % 3 ? WARM : [0.1, 0.12, 0.15], k % 3 ? FACE.glow : FACE.plain); }
  s.box(-1.1, 0, R - 0.2, 1.1, 2.9, R + 0.9, GREY, FACE.stone); s.quad([-0.8, 0.05, R + 0.92], [0.8, 0.05, R + 0.92], [0.8, 2.5, R + 0.92], [-0.8, 2.5, R + 0.92], WARM, FACE.glow); for (let k = 0; k < 6; k++) s.box(-1.6, -0.25 - k * 0.2, 13 + k * 0.32, 1.6, -0.02 - k * 0.2, 13.4 + k * 0.32, GREY, FACE.stone);
  for (let x = -25.6; x < 12; x += 2.35) for (const z of [12.7]) if (Math.abs(x) > 1.9) { s.tube([[x, 0, z], [x, 1.05, z]], 0.05, IRON, 6, FACE.steel); s.beam([x, 1.02, z], [Math.min(11.7, x + 2.35), 1.02, z], 0.07, 0.05, IRON, FACE.steel); }
  // A dish that listens to the sky, and a mast with instruments.
  s.tube([[8.6, 0, 8.4], [8.6, 3.2, 8.4]], [0.35, 0.2], IRON, 10, FACE.steel); for (let i = 0; i < 20; i++) for (let j = 0; j < 4; j++) { const p = (u, r) => { const a = u / 20 * 6.283, x = Math.cos(a) * r, z = Math.sin(a) * r, y = r * r * 0.17; return [8.6 + x, 3.6 + y * 0.8 - z * 0.6, 8.4 + z * 0.8 + y * 0.6]; }, q = [p(i, j * 0.62), p(i, (j + 1) * 0.62), p(i + 1, (j + 1) * 0.62), p(i + 1, j * 0.62)]; s.quad(...q, WHITE, FACE.plain); s.quad(...q.reverse(), GREY, FACE.plain); } s.tube([[8.6, 3.6, 8.4], [8.6, 4.9, 9.4]], 0.04, IRON, 5, FACE.steel);
  s.tube([[-24.6, 0, 8], [-24.6, 11, 8]], [0.12, 0.06], IRON, 8, FACE.steel); s.box(-25.5, 9.4, 7.96, -23.7, 9.46, 8.04, IRON, FACE.steel);
}

/** @param {object} o map, noise, level (day.lamps), mood, day, time, share */
export function createHeights(group, track, land, { map, noise, level, mood, day, time, share = 1 }) {
  const root = new THREE.Group(), none = { root, glows: [], follow() {}, update() {}, strike: () => 0, pace: () => 1, dispose() {} }; root.name = 'heights'; group.add(root); if (!(track.routes ?? []).some((o) => o.place)) return none;
  const trash = [], keep = (x) => { trash.push(x); return x; }, mat = keep(builtMaterial({ map, noise, on: level.built })), Y = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), m4 = new THREE.Matrix4();
  const still = (fn) => { const s = new Steel(); fn(s); const mesh = new THREE.Mesh(keep(s.geometry()), mat); mesh.receiveShadow = true; mesh.renderOrder = -2; mesh.matrixAutoUpdate = false; mesh.userData.moves = true; /* keeps it out of the bundles (bundle.js) */ root.add(mesh); return mesh; };
  const moveTo = (mesh, dx, dy, dz, yaw) => { const c = Math.cos(DOME.yaw), s = Math.sin(DOME.yaw); mesh.matrix.compose(v.set(DOME.x + dx * c + dz * s, DOME.y + dy, DOME.z - dx * s + dz * c), q.setFromAxisAngle(Y, DOME.yaw + yaw), one); mesh.matrixWorld.copy(mesh.matrix); };
  const base = still(building), shell = still((s) => domeShell(s, R, SLIT)), wings = [-1, 1].map((e) => still((s) => shutter(s, R + 0.22, SLIT, e))), tube = still(telescope), small = still((s) => { domeShell(s, 4, 0.02); }); moveTo(base, 0, 0, 0, 0); moveTo(small, -19, 5.95, -1, 0.6);
  // Its guide star: a thin beam of orange light into the sky. And shooting stars. Both are lines without a width of their own.
  const line = (name, n, frag) => { const pos = [], idx = []; for (let k = 0; k < n; k++) { pos.push(-1, k / (n - 1), 0, 1, k / (n - 1), 0); if (k) { const o = k * 2; idx.push(o - 2, o - 1, o, o, o - 1, o + 1); } } const g = keep(new THREE.BufferGeometry()), u = { uFrom: { value: new THREE.Vector3() }, uTo: { value: new THREE.Vector3() }, uShow: { value: 0 }, uWide: { value: 0.4 } }; g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
    const m = keep(new THREE.ShaderMaterial({ name, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, uniforms: u, vertexShader: 'uniform vec3 uFrom, uTo; uniform float uWide; varying vec2 vP; void main() { vec3 at = mix(uFrom, uTo, position.y), side = normalize(cross(uTo - uFrom, cameraPosition - at)); at += side * position.x * max(uWide, distance(at, cameraPosition) * 0.0011); vP = position.xy; gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0); }', fragmentShader: `uniform float uShow; varying vec2 vP; void main() { float a = 1.0 - abs(vP.x); a *= a; ${frag} }` })), mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.visible = false; mesh.renderOrder = 11; root.add(mesh); return { mesh, u }; };
  const beam = line('guide star', 8, 'gl_FragColor = vec4(vec3(1.0, 0.5, 0.09) * a * (0.55 - 0.45 * vP.y) * smoothstep(1.0, 0.8, vP.y) * uShow, 1.0);'), star = line('shooting star', 12, 'gl_FragColor = vec4(mix(vec3(0.5, 0.8, 1.0), vec3(1.6, 1.5, 1.3), vP.y) * a * vP.y * vP.y * uShow * 1.6, 1.0);');
  const clouds = createClouds(root, { mood, noise, time, heightAt: land.heightAt, city: level.city, share }), balloons = createBalloons(root, { mat, heightAt: land.heightAt, day, mood });

  // Rocks for lightning: right under the storm clouds (the peaks themselves are hidden in them) and in sight of the place on the summit.
  const peaks = [], EYE = { x: 566, y: 448, z: 2691 }; for (let x = -1300; x < 2300; x += 60) for (let z = 2150; z < 3700; z += 60) {
    const h = land.heightAt(x, z), dx = x - EYE.x, dz = z - EYE.z, d = Math.sqrt(dx * dx + dz * dz); if (h < 462 || h > 503 || d < 260 || d > 1900) continue;
    let seen = true; for (let k = 1; k < 24 && seen; k++) { const t = k / 24; seen = land.heightAt(EYE.x + dx * t, EYE.z + dz * t) < EYE.y + (h + 3 - EYE.y) * t; } if (seen) peaks.push({ x, y: h, z });
  }
  let open = -1, turn = 0, aim = 0.5, wait = 20, fly = 4, t = -1; const at = { x: 500, z: 2700 }, from = new THREE.Vector3(), way = new THREE.Vector3();
  const night = () => (day.hour > 20.2 || day.hour < 4.2) && !(mood.rain > 0.02) && mood.clear > 0.5;
  function dome(dt) {
    const want = night() ? 1 : 0, was = open; open = open < 0 ? want : want > open ? Math.min(1, open + dt / 14) : Math.max(0, open - dt / 14); let moved = open !== was;
    // Now and then it looks at another star.
    if (open === 1) { if ((wait -= dt) < 0) { wait = 35 + 45 * Math.random(); aim = turn + (Math.random() - 0.5) * 2.4; } if (Math.abs(aim - turn) > 0.002) { turn += Math.sign(aim - turn) * Math.min(Math.abs(aim - turn), dt * 0.09); moved = true; } }
    if (moved || was < 0) { moveTo(shell, 0, 8.55, 0, turn); moveTo(tube, 0, 8.55, 0, turn); const c = Math.cos(turn), s = Math.sin(turn); wings.forEach((w, i) => { const x = (i ? 1 : -1) * open * (Math.sin(SLIT) * R + 0.15); moveTo(w, x * c, 8.55, -x * s, turn); }); const yaw = DOME.yaw + turn; beam.u.uFrom.value.set(DOME.x, DOME.y + 12, DOME.z); beam.u.uTo.value.set(DOME.x + Math.sin(yaw) * 0.64 * 2600, DOME.y + 0.77 * 2600, DOME.z + Math.cos(yaw) * 0.64 * 2600); }
    beam.u.uShow.value = smooth(0.85, 1, open) * level.dark.value * 0.5; beam.mesh.visible = beam.u.uShow.value > 0.01;
  }
  function meteor(dt, f) {
    if (t >= 0) { t += dt; const long = 0.95, k = t / long; if (k > 1) { t = -1; star.mesh.visible = false; return; } star.u.uTo.value.copy(from).addScaledVector(way, k); star.u.uFrom.value.copy(from).addScaledVector(way, Math.max(0, k - 0.35)); star.u.uShow.value = Math.sin(k * Math.PI) ** 0.6; return; }
    if ((fly -= dt) > 0 || !night() || !(level.dark.value > 0.6)) return; const up = f.y > 200; fly = up ? 3 + 9 * Math.random() : 12 + 25 * Math.random();
    const a = Math.random() * 6.283, h = 0.3 + 0.55 * Math.random(), c = Math.sqrt(1 - h * h), D = 8200; from.set(f.x + Math.cos(a) * c * D, f.y + h * D, f.z + Math.sin(a) * c * D); way.set((Math.random() - 0.5) * 2, -0.45 - 0.5 * Math.random(), (Math.random() - 0.5) * 2).setLength(1400 + 1900 * Math.random()); t = 0; star.mesh.visible = true;
  }
  return {
    root, glows: [{ x: DOME.x - 24.6 * Math.cos(DOME.yaw) + 8 * Math.sin(DOME.yaw), y: DOME.y + 11.1, z: DOME.z + 24.6 * Math.sin(DOME.yaw) + 8 * Math.cos(DOME.yaw), color: [2, 0.12, 0.05], size: 0.8, blink: 1 }],
    follow() { clouds.follow(); },
    /** Lightning follows faster up there. */
    pace: () => 1 + 1.3 * (mood.thunder ?? 0),
    /** Lightning while the car is up there: into a peak, down to the sea or from cloud to cloud. @returns {number} brightness of the flash, 0: not here */
    strike(bolt, strength, f) {
      if (!(mood.thunder > 0.5) || f.y < 370) return 0; const dice = Math.random(), near = peaks.filter((p) => { const d = Math.hypot(p.x - f.x, p.z - f.z); return d > 260 && d < 1900; });
      if (dice < 0.5 && near.length) { const p = near[Math.floor(Math.random() * near.length)]; bolt.strike(p.x, p.y, p.z, Math.max(THUNDER.low + 40, p.y + 230)); at.x = p.x; at.z = p.z; return strength + (Math.hypot(p.x - f.x, p.z - f.z) < 1000 ? 0.25 : 0); }
      const a = Math.random() * 6.283, d = 500 + 900 * Math.random(), x = f.x + Math.cos(a) * d, z = f.z + Math.sin(a) * d - 350; at.x = x; at.z = z;
      if (dice < 0.75) { const b = a + 1.2 + Math.random(), y = f.y + 25 + 45 * Math.random(); bolt.cross([x, y, z], [f.x + Math.cos(b) * d, y + 50 * (Math.random() - 0.5), f.z + Math.sin(b) * d - 350]); return strength + 0.25; }
      bolt.strike(x, Math.max(-6, land.heightAt(x, z)), z - 500, THUNDER.low + 30); return strength;
    },
    update(dt, focus, lit) {
      clouds.update(dt, focus, lit, at); balloons.update(dt, focus); meteor(dt, focus); const dx = DOME.x - focus.x, dz = DOME.z - focus.z, seen = dx * dx + dz * dz < reach(1500, focus.y) ** 2; for (const o of [base, shell, ...wings, tube, small]) o.visible = seen; dome(dt);
    },
    dispose() { root.removeFromParent(); clouds.dispose(); balloons.dispose(); for (const o of trash) o.dispose(); },
  };
}
