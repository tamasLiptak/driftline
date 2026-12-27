// Hot-air balloons: on fine mornings, and once more before sunset, they are filled on the meadow behind the summit, rise and drift around it,
// and come down again. js/world/expressway/heights.js moves them.
import * as THREE from 'three';
import { Steel } from '../port/build.js';
import { FACE } from './surfaces.js';
import { who } from './summitLife.js';
import { seeded, smooth } from '../noise.js';

const PADS = [[470, 2860], [512, 2846], [553, 2863], [596, 2845], [640, 2860], [684, 2846], [442, 2838], [532, 2822], [620, 2824]], TURN = 9;
const CLOTH = [[[0.62, 0.07, 0.035], [0.78, 0.47, 0.05], [0.72, 0.7, 0.64]], [[0.035, 0.17, 0.42], [0.7, 0.7, 0.68], [0.06, 0.4, 0.5]], [[0.4, 0.06, 0.24], [0.8, 0.3, 0.05], [0.09, 0.25, 0.14]]];
const HIGH = 21.5, FOOT = 3.4; // m of the cloth, m from the ground to its mouth
const radius = (t) => 8.4 * (t < 0.62 ? 0.16 + 0.84 * Math.sin(t / 0.62 * Math.PI / 2) ** 1.15 : Math.cos((t - 0.62) / 0.38 * Math.PI / 2) ** 0.62);

/** The cloth hangs from y 0 (its mouth) up. */
function cloth(kind) {
  const s = new Steel(), G = 28, R = 20, c = CLOTH[kind], hue = (i, j) => (kind === 0 ? c[Math.floor(i / 2) % 3 === 0 ? 1 : j > 15 ? 2 : 0] : kind === 1 ? c[(Math.floor(i / 2) + Math.floor(j / 3)) % 2 ? 0 : j > 6 && j < 13 ? 2 : 1] : c[(j + Math.abs((i % 14) - 7)) % 12 < 4 ? 1 : (j + Math.abs((i % 14) - 7)) % 12 < 6 ? 2 : 0]);
  const p = (i, j) => { const t = j / R, a = i / G * Math.PI * 2, r = radius(t); return [Math.cos(a) * r, t * HIGH, Math.sin(a) * r]; };
  for (let j = 0; j < R; j++) for (let i = 0; i < G; i++) { const q = [p(i + 1, j), p(i, j), p(i, j + 1), p(i + 1, j + 1)]; s.quad(...q, hue(i, j), FACE.plain); if (j < 9) s.quad(...q.reverse(), hue(i, j).map((v) => v * 0.6), FACE.plain); }
  return s;
}
function basket() {
  const s = new Steel(), W = [0.27, 0.15, 0.07], K = [0.05, 0.05, 0.055]; for (const [x0, z0, x1, z1] of [[-0.85, -0.65, 0.85, -0.57], [-0.85, 0.57, 0.85, 0.65], [-0.85, -0.65, -0.77, 0.65], [0.77, -0.65, 0.85, 0.65]]) { for (let k = 0; k < 7; k++) s.box(x0, 0.02 + k * 0.16, z0, x1, 0.15 + k * 0.16, z1, W.map((v) => v * (k % 2 ? 1 : 0.75)), FACE.plain); s.box(x0 - 0.03, 1.13, z0 - 0.03, x1 + 0.03, 1.21, z1 + 0.03, [0.12, 0.05, 0.03], FACE.plain); } s.box(-0.8, 0.02, -0.6, 0.8, 0.08, 0.6, W, FACE.plain);
  for (const a of [-1, 1]) for (const b of [-1, 1]) { s.tube([[a * 0.78, 1.15, b * 0.58], [a * 0.42, 2.35, b * 0.34]], 0.03, K, 6, FACE.steel); for (const e of [0.55, 1]) s.tube([[a * 0.42, 2.35, b * 0.34], [a * 1.3 * e, FOOT + 0.1, b * 1.3 * (1.5 - e * 0.5)]], 0.012, K, 3, FACE.steel); } s.box(-0.46, 2.3, -0.38, 0.46, 2.36, 0.38, K, FACE.steel); for (const x of [-0.2, 0.2]) s.tube([[x, 2.36, 0], [x, 2.62, 0]], [0.11, 0.08], [0.4, 0.4, 0.42], 10, FACE.steel);
  who(s, -0.35, 0.1, 0.4, 0, 0.9, 0.08); who(s, 0.38, -0.15, 2.6, 3, 0.3, 0.08); return s;
}

/** @param {object} o mat (builtMaterial), heightAt, day, mood, wind */
export function createBalloons(root, { mat, heightAt, day, mood }) {
  const rnd = seeded(271), trash = [], keep = (x) => { trash.push(x); return x; }, set = (g, m, n) => { const o = new THREE.InstancedMesh(keep(g), m, n); o.frustumCulled = false; o.receiveShadow = false; o.renderOrder = -2; o.instanceMatrix.setUsage(THREE.DynamicDrawUsage); o.visible = false; root.add(o); return o; };
  const cloths = [0, 1, 2].map((k) => set(cloth(k).geometry(), mat, 3)), baskets = set(basket().geometry(), mat, TURN);
  // The flame, and the cloth that glows with it: the same rows and gores as cloth(), a little wider.
  const flameG = new THREE.ConeGeometry(0.28, 2.1, 10, 1, true).translate(0, 1.05, 0), glowG = new THREE.LatheGeometry(Array.from({ length: 21 }, (_, i) => new THREE.Vector2(radius(i / 20) * 1.006 + 0.02, i / 20 * HIGH)), 28), fire = new Float32Array(TURN), glow = (g, name, frag) => { g.setAttribute('aFire', new THREE.InstancedBufferAttribute(fire, 1).setUsage(THREE.DynamicDrawUsage)); return set(g, keep(new THREE.ShaderMaterial({ name, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, uniforms: { uDark: dark }, vertexShader: 'attribute float aFire; varying float vF, vY; void main() { vF = aFire; vY = position.y; gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position, 1.0); }', fragmentShader: `uniform float uDark; varying float vF, vY; void main() { ${frag} }` })), TURN); }, dark = { value: 0 };
  const flames = glow(flameG, 'balloon flame', 'gl_FragColor = vec4(mix(vec3(0.5, 0.75, 3.0), vec3(5.0, 2.2, 0.5), smoothstep(0.0, 0.7, vY)) * smoothstep(2.1, 0.5, vY) * vF, 1.0);'), shine = glow(glowG, 'balloon glow', `gl_FragColor = vec4(vec3(1.0, 0.42, 0.13) * (0.16 + 0.5 * exp(-vY * 0.16)) * vF * uDark, 1.0);`);
  const list = PADS.map(([x, z], i) => { const a = rnd() * 6.283; return { x, z, y: heightAt(x, z) + 0.1, a, r: 130 + rnd() * 260, wide: 1.1 + rnd() * 0.4, high: 480 + ((i * 0.618) % 1) * 135, T: (760 + rnd() * 500) * (i % 2 ? 1 : 1), late: 0.18 * rnd(), yaw: rnd() * 6, burn: rnd() * 9, on: 0 }; });
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3(), s = new THREE.Vector3(); let clock = 0, fair = -1;
  const plan = (h) => Math.max(smooth(5.0, 6.7, h) * (1 - smooth(9.6, 11.2, h)), smooth(15.6, 16.8, h) * (1 - smooth(18.2, 19.2, h)));
  return {
    flames: list,
    update(dt, focus) {
      const good = !(mood.rain > 0.02) && mood.wind < 0.4 ? 1 : 0; fair = fair < 0 || dt === 0 ? good : good > fair ? Math.min(1, fair + dt / 60) : Math.max(0, fair - dt / 45); const k0 = Math.min(plan(day.hour), fair), dx = 540 - focus.x, dz = 2700 - focus.z, seen = k0 > 0 && dx * dx + dz * dz < 5200 ** 2; for (const o of [...cloths, baskets, flames, shine]) o.visible = seen; if (!seen) return;
      clock += dt; dark.value = 1 - smooth(6, 16, Math.asin(Math.min(1, mood.sunDir.y)) * 57.3 * (mood.sunIntensity > 0 ? 1 : 0));
      list.forEach((o, i) => {
        const k = Math.min(1, Math.max(0, (k0 - o.late) / (1 - 0.18))), full = smooth(0, 0.16, k), rise = smooth(0.17, 0.95, k), a = o.a + clock / o.T * 6.283, X = 470 + Math.cos(a) * o.r * o.wide, Z = 2560 + Math.sin(a) * o.r * 0.8, go = rise * rise, x = o.x + (X - o.x) * go, z = o.z + (Z - o.z) * go, y = o.y + (o.high - o.y + 7 * Math.sin(clock * 0.045 + i * 2)) * rise;
        if ((o.burn -= dt) < 0) { o.burn = o.on > 0 ? 5 + 9 * rnd() : 1.4 + 1.8 * rnd(); o.on = o.on > 0 ? 0 : 1; } fire[i] = o.on * full * (0.8 + 0.2 * Math.sin(clock * 31 + i)); q.setFromAxisAngle(Y, o.yaw + clock * 0.02 * (i % 2 ? 1 : -1));
        // Filled, it stands up; empty, it lies flat on the meadow.
        m4.compose(v.set(x, y, z), q, s.setScalar(k > 0 ? 1 : 0)).toArray(baskets.instanceMatrix.array, i * 16); m4.compose(v.set(x, y + 2.7, z), q, s.set(1, fire[i], 1)).toArray(flames.instanceMatrix.array, i * 16); const w = k > 0 ? 0.35 + 0.65 * full : 0; m4.compose(v.set(x, y + FOOT * full + 0.05, z), q, s.set(w, Math.max(0.001, full), w)); m4.toArray(cloths[i % 3].instanceMatrix.array, Math.floor(i / 3) * 16); m4.toArray(shine.instanceMatrix.array, i * 16);
      });
      for (const o of [...cloths, baskets, flames, shine]) o.instanceMatrix.needsUpdate = true; flames.geometry.attributes.aFire.needsUpdate = shine.geometry.attributes.aFire.needsUpdate = true;
    },
    dispose() { for (const o of [...cloths, baskets, flames, shine]) o.dispose(); for (const t of trash) t.dispose(); },
  };
}
