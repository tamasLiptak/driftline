// What is seen from far away: the lattice tower of the city, six turning legs of pale steel in gold and turquoise light, the great wheel by the bay, wind turbines at sea.
import * as THREE from 'three';
import { Steel } from '../port/build.js';
import { builtMaterial, FACE } from './surfaces.js';
import { FAR_DEPTH } from './sea.js';
import { SEA } from './shore.js';
import { TOWER } from './cityPlan.js';

export const HEIGHT = 292;
/** The wheel: by road coordinates, m along and to the left. */
export const WHEEL = { d: 2960, l: -128, r: 46, cabins: 36 };
export const TURBINES = [[250, -1500], [640, -1720], [1030, -1940], [60, -1980], [450, -2200], [840, -2420], [-420, -1700], [-800, -1480]];
const COPPER = [0.3, 0.33, 0.34], PALE = [0.42, 0.42, 0.41], DARK = [0.07, 0.075, 0.08];

/** m from the middle of the tower to a leg at the height y. */
const waist = (y) => 3.2 + 22 * Math.exp(-y / 62) + 1.6 * Math.exp(-(((y - 150) / 40) ** 2));

function tower() {
  const s = new Steel(), N = 6, p = (i, y, r = waist(y)) => { const a = i / N * 2 * Math.PI + y * 0.0032; return [Math.cos(a) * r, y, Math.sin(a) * r]; };
  let y = 0; const levels = [0]; while (y < 222) { y += Math.max(6.5, waist(y) * 1.02); levels.push(y); }
  for (let k = 0; k < levels.length - 1; k++) for (let i = 0; i < N; i++) {
    const a = levels[k], b = levels[k + 1], w = 0.25 + waist(a) * 0.035;
    s.beam(p(i, a), p(i, b), w * 1.5, w * 1.5, COPPER, FACE.steel); s.beam(p(i, b), p(i + 1, b), w * 0.8, w * 0.8, COPPER, FACE.steel); s.beam(p(i, a), p(i + 1, b), w * 0.6, w * 0.6, COPPER, FACE.steel); s.beam(p(i + 1, a), p(i, b), w * 0.6, w * 0.6, COPPER, FACE.steel);
  }
  // Two decks with bands of light, the shaft of the lifts, the mast.
  const ring = (y0, r, h) => { s.tube([[0, y0 - 2.4, 0], [0, y0, 0], [0, y0, 0], [0, y0 + 0.9, 0]], [r * 0.6, r, r, r], PALE, 24, FACE.plain); s.tube([[0, y0 + 0.9, 0], [0, y0 + h, 0]], r - 0.15, [1.5, 1.15, 0.72], 24, FACE.glow); s.tube([[0, y0 + h, 0], [0, y0 + h + 0.8, 0], [0, y0 + h + 1.4, 0]], [r + 0.3, r + 0.3, 0.5], PALE, 24, FACE.plain); };
  ring(118, 11, 3.4); ring(123.5, 9.6, 3); ring(208, 7.4, 3.2);
  s.tube([[0, 0, 0], [0, 208, 0]], 1.5, DARK, 8, FACE.steel);
  s.tube([[0, 212, 0], [0, 236, 0], [0, 236, 0], [0, 262, 0], [0, 262, 0], [0, HEIGHT, 0]], [1.7, 1.5, 0.9, 0.8, 0.35, 0.2], PALE, 8, FACE.plain);
  for (const h of [228, 246, 262]) s.tube([[0, h, 0], [0, h + 0.7, 0]], 2.1, DARK, 10, FACE.steel);
  s.box(-14, -1, -14, 14, 9, 14, [0.32, 0.31, 0.3], FACE.stone); s.box(-14.2, 5.4, -14.2, 14.2, 7.6, 14.2, [1.2, 0.95, 0.6], FACE.glow);
  return s;
}
function wheelParts(o) {
  const turn = new Steel(), foot = new Steel(), n = o.cabins, at = (i, r, x) => { const a = i / n * 2 * Math.PI; return [x, Math.sin(a) * r, Math.cos(a) * r]; };
  for (let i = 0; i < n; i++) {
    for (const x of [-1.6, 1.6]) { turn.beam(at(i, o.r, x), at(i + 1, o.r, x), 0.34, 0.34, PALE, FACE.plain); turn.beam(at(i, o.r - 3.4, x), at(i + 1, o.r - 3.4, x), 0.24, 0.24, PALE, FACE.plain); turn.beam(at(i, o.r - 3.4, x), at(i + 1, o.r, x), 0.14, 0.14, PALE, FACE.plain); if (i % 2 === 0) turn.beam([x * 0.7, 0, 0], at(i, o.r - 3.4, x), 0.16, 0.16, PALE, FACE.plain); }
    turn.beam(at(i, o.r, -1.6), at(i, o.r, 1.6), 0.16, 0.16, PALE, FACE.plain);
    for (let k = 0; k < 4; k++) if (i % 2 === 0) turn.beam(at(i, 6 + k * 10, 0.05), at(i, 12.5 + k * 10, 0.05), 0.34, 0.34, [1, 1, 1], 6);
    turn.beam(at(i, o.r - 1.7, 0), at(i + 0.8, o.r - 1.7, 0), 0.4, 0.4, [1, 1, 1], 6);
  }
  turn.tube([[-3, 0, 0], [3, 0, 0]], 1.5, PALE, 12, FACE.plain);
  const h = o.r + 6; for (const x of [-4.4, 4.4]) for (const z of [-1, 1]) foot.beam([x * 1.9, -h, z * 23], [x * 0.7, 0, 0], 1.3, 1.3, PALE, FACE.plain);
  foot.box(-13, -h - 1, -26, 13, -h + 3.6, 26, [0.3, 0.3, 0.3], FACE.stone); foot.box(-13.2, -h + 1.4, -26.2, 13.2, -h + 2.7, 26.2, [1.3, 1.05, 0.7], FACE.glow);
  const cabin = new Steel(); cabin.tube([[0, -2.7, 0], [0, -2.4, 0], [0, -0.7, 0], [0, -0.35, 0]], [0.7, 1.15, 1.15, 0.5], [0.16, 0.2, 0.24], 10, FACE.plain); cabin.tube([[0, -1.9, 0], [0, -1.1, 0]], 1.17, [0.8, 0.66, 0.42], 10, FACE.glow); cabin.box(-0.06, -0.4, -0.06, 0.06, 0.1, 0.06, PALE, FACE.plain);
  return { turn, foot, cabin };
}
function mill() {
  const post = new Steel(), blades = new Steel(); post.tube([[0, -14, 0], [0, 6, 0], [0, 6, 0], [0, 92, 0]], [3.4, 3.4, 2.4, 1.4], PALE, 12, FACE.plain); post.tube([[0, 2, 0], [0, 6, 0]], 3.5, [0.5, 0.33, 0.04], 12, FACE.plain); post.box(-1.7, 91.5, -3, 1.7, 95.2, 7, PALE, FACE.plain);
  for (let k = 0; k < 3; k++) { const a = k / 3 * 2 * Math.PI, c = Math.cos(a), s = Math.sin(a), q = (r, w, z) => [c * r - s * w, s * r + c * w, z]; const R = [[1.5, 0.9, 0.9], [8, 1.9, -0.5], [28, 1.2, -0.6], [52, 0.25, -0.3]]; for (let i = 0; i < 3; i++) { const [r0, u0, v0] = R[i], [r1, u1, v1] = R[i + 1]; blades.quad(q(r0, v0 - 0.5, 0), q(r1, v1 - 0.2, 0), q(r1, u1, 0.1), q(r0, u0, 0.3), PALE, FACE.plain); blades.quad(q(r0, u0, 0.3), q(r1, u1, 0.1), q(r1, v1 - 0.2, 0), q(r0, v0 - 0.5, 0), PALE, FACE.plain); } }
  blades.tube([[0, 0, -1.2], [0, 0, 1.4], [0, 0, 2.6]], [1.6, 1.6, 0.2], PALE, 12, FACE.plain); return { post, blades };
}

/** @returns {{ root, glows: object[], update(dt), dispose() }} */
export function createLandmarks(group, track, land, { map, noise, lit, ground }) {
  const root = new THREE.Group(), trash = [], keep = (x) => { trash.push(x); return x; }, glows = [], on = { value: lit ? 1 : 0 }, clock = { value: 0 };
  root.name = 'landmarks'; group.add(root);
  const steel = keep(builtMaterial({ map, noise, on, key: '-tower', far: FAR_DEPTH.land, light: 'float hi = vAt.y; irradiance += uOn * mix(vec3(1.0, 0.62, 0.26), vec3(0.16, 0.8, 0.85), smoothstep(40.0, 150.0, hi)) * (1.1 + 5.0 * exp(-hi / 34.0) + 3.4 * exp(-pow((hi - 104.0) / 22.0, 2.0)) + 3.0 * exp(-pow((hi - 196.0) / 20.0, 2.0)));' }));
  // Spokes of light: waves of colour run outward.
  const show = keep(builtMaterial({ map: null, noise, on, key: '-wheel', far: FAR_DEPTH.land, uniforms: { uClock: clock }, head: 'uniform float uClock;', light: 'irradiance += uOn * vec3(0.5, 0.75, 1.0) * 0.7;',
    more: 'if (skin == 6) { float r = length(vAt.yz) / 46.0, turn = atan(vAt.y, vAt.z) / 6.2832; vec3 a = mix(vec3(0.15, 0.75, 1.6), vec3(1.7, 0.5, 0.25), smoothstep(-0.3, 0.3, sin(uClock * 0.35 + r * 2.5))); shine = a * uOn * (0.3 + 1.0 * pow(0.5 + 0.5 * sin(r * 12.0 - uClock * 2.2 + floor(turn * 6.0) * 1.05), 2.0)); diffuseColor.rgb = vec3(0.3); }' }));
  const mesh = (s, m, parent = root) => { const o = new THREE.Mesh(keep(s.geometry()), m); o.renderOrder = -2; parent.add(o); return o; };

  const t = mesh(tower(), steel); t.position.set(TOWER.x, ground, TOWER.z);
  for (const y of [HEIGHT, 262, 214, 129]) glows.push({ x: TOWER.x, y: ground + y, z: TOWER.z, color: [2.6, 0.12, 0.06], size: 4.5, blink: 1 });

  const p = track.pointAt(WHEEL.d, {}), wx = p.x + p.nx * WHEEL.l, wz = p.z + p.nz * WHEEL.l, wy = Math.max(SEA, land.heightAt(wx, wz)) + WHEEL.r + 6, parts = wheelParts(WHEEL), frame = new THREE.Group(), stage = new THREE.Group();
  // Its flat side looks at the bridge.
  const from = track.pointAt(2150, {}); stage.position.set(wx, wy, wz); stage.rotation.y = Math.atan2(-(from.z - wz), from.x - wx); root.add(stage); stage.add(frame); mesh(parts.turn, show, frame); mesh(parts.foot, show, stage);
  const cabins = new THREE.InstancedMesh(keep(parts.cabin.geometry()), show, WHEEL.cabins), m4 = new THREE.Matrix4(); cabins.frustumCulled = false; cabins.renderOrder = -2; stage.add(cabins); trash.push(cabins);

  const { post, blades } = mill(), postG = keep(post.geometry()), bladeG = keep(blades.geometry()), posts = new THREE.InstancedMesh(postG, steel, TURBINES.length), props = new THREE.InstancedMesh(bladeG, show, TURBINES.length); trash.push(posts, props);
  for (const o of [posts, props]) { o.frustumCulled = false; o.renderOrder = 8; root.add(o); }
  const face = new THREE.Matrix4().makeRotationY(0.5), spin = new THREE.Matrix4(), hub = new THREE.Matrix4();
  // Nothing lights the masts at sea but the sky: they take the wheel's material.
  posts.material = show; TURBINES.forEach(([x, z], i) => { m4.copy(face).setPosition(x, SEA, z); posts.setMatrixAt(i, m4); glows.push({ x, y: SEA + 97, z, color: [2.4, 0.1, 0.06], size: 4, blink: 1 }); });

  let angle = 0, turned = 0;
  const pose = () => {
    frame.rotation.x = -turned; for (let i = 0; i < WHEEL.cabins; i++) { const a = i / WHEEL.cabins * 2 * Math.PI + turned; m4.makeTranslation(0, Math.sin(a) * WHEEL.r, Math.cos(a) * WHEEL.r); cabins.setMatrixAt(i, m4); } cabins.instanceMatrix.needsUpdate = true;
    TURBINES.forEach(([x, z], i) => { hub.makeTranslation(0, 93.4, 7.6); spin.makeRotationZ(-angle * (0.9 + 0.03 * i) - i); m4.copy(face).setPosition(x, SEA, z).multiply(hub).multiply(spin); props.setMatrixAt(i, m4); }); props.instanceMatrix.needsUpdate = true;
  };
  pose();
  return {
    root, glows,
    update(dt) { clock.value = (clock.value + dt) % 3600; angle += dt * 1.15; turned += dt * 0.03; if (root.visible) pose(); },
    dispose() { root.removeFromParent(); for (const o of trash) o.dispose(); },
  };
}
