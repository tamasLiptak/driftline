// The secret drift meet in the container yard, outside the hairpin: tuned cars of the game on an old loading ramp, light under their
// sills, people who watch and turn after the player, a sound system. Local axes: +z faces the road, y = 0 the ground.
import * as THREE from 'three';
import { Steel } from './build.js';
import { SKIN } from './materials.js';
import { buildModel } from '../../car/model.js';
import { createWheels } from '../../car/wheels.js';
import { coarsen } from '../../car/coarse.js';
import { stanceOf } from '../../car/stance.js';
import { PAINTS, cleanBuild, bodyParts } from '../../car/build.js';
import { buildSpec } from '../../physics/specs.js';
import { MEET } from './plan.js';

const DARK = [0.03, 0.032, 0.036], GREY = [0.2, 0.21, 0.22], YELLOW = [0.62, 0.36, 0.02], CONCRETE = [0.2, 0.195, 0.18], RUBBER = [0.012, 0.012, 0.013], GLASS = [0.008, 0.011, 0.014], SILVER = [0.5, 0.5, 0.5];
/** How they are built; which stands where is in plan.js MEET.cars. */
const LOOKS = [
  { id: 'kaido86', paint: 9, wheel: 'mesh', bonnet: 'vented' }, { id: 'raijinGt', paint: 10, wheel: 'split', bonnet: 'scoop' }, { id: 'brawlerV8', paint: 7, wheel: 'dish', bonnet: 'vented' },
  { id: 'valkor', paint: 4, wheel: 'six', bonnet: 'scoop' }, { id: 'raijinGt', paint: 0, wheel: 'dish', bonnet: 'scoop' },
];
const STEP = [{ off: 0.014, edge: 0.01, turn: 0.4 }];
function fewer(g, step = STEP) { if (!g.index) return g; const it = coarsen(g, step, { uv: false }); let r; do r = it.next(); while (!r.done); return r.value[0]; }

/** Adds the triangles of a geometry to a Steel builder, seen through a matrix; only the vertices they need. */
function pour(s, g, matrix, color, skin) {
  const P = g.attributes.position, N = g.attributes.normal, I = g.index?.array, n = I ? I.length : P.count, map = new Map(), v = new THREE.Vector3(), turn = new THREE.Matrix3().getNormalMatrix(matrix), flip = matrix.determinant() < 0, at = [];
  for (let i = 0; i < n; i++) {
    const k = I ? I[i] : i; let to = map.get(k);
    if (to === undefined) {
      to = s.pos.length / 3; map.set(k, to); v.fromBufferAttribute(P, k).applyMatrix4(matrix); s.pos.push(v.x, v.y, v.z); v.fromBufferAttribute(N, k).applyMatrix3(turn).normalize(); s.nrm.push(v.x, v.y, v.z);
      s.uv.push(0, 0); s.col.push(...color); s.skin.push(skin);
    }
    at.push(to);
  }
  for (let i = 0; i < n; i += 3) s.idx.push(at[i], flip ? at[i + 2] : at[i + 1], flip ? at[i + 1] : at[i + 2]);
}

/** A car of the game parked beside the road, front toward +x; its paint is the instance colour. */
export function parkedCar(s, id) { s.place(0, 0, 0, Math.PI / 2, () => showCar(s, { id }, null)); }
/** One car of the game as a still thing of the port: its paint and lamps become colours. Front toward +z. glow: tuned, with light under its sills. */
function showCar(s, look, glow) {
  const key = JSON.stringify([look, glow]), first = s.pos.length / 3; let shape = shapes.get(key);
  if (!shape) { const own = new Steel(); drawCar(own, look, glow); shapes.set(key, shape = { pos: new Float32Array(own.pos), nrm: new Float32Array(own.nrm), uv: new Float32Array(own.uv), col: new Float32Array(own.col), skin: new Uint8Array(own.skin), idx: new Uint32Array(own.idx) }); }
  for (const k of ['pos', 'nrm', 'uv', 'col', 'skin']) { const to = s[k]; for (const v of shape[k]) to.push(v); } for (const i of shape.idx) s.idx.push(first + i);
}
/** Cars once drawn, kept for the next time the port is loaded (about 1 MB each, a dozen at most): building them takes 0.2 s each. */
const shapes = new Map();
function drawCar(s, look, glow) {
  const build = cleanBuild(look.id, !glow ? {} : { ...look, livery: false, wing: 'race', front: bodyParts('front', look.id).at(-1), exhaust: bodyParts('exhaust', look.id).at(-1), wheelColor: 1, suspension: 'coilover' });
  const spec = buildSpec(look.id, build), model = buildModel(spec, PAINTS[build.paint].hex, false, build), paint = new THREE.Color(PAINTS[build.paint].hex), wheels = createWheels(model.design, look.id, build), d = model.design;
  const drop = stanceOf(look.id).drop + (glow ? 0.03 : 0), put = new THREE.Matrix4(), seen = new Set(), within = (o) => { for (let p = o; p; p = p.parent) if (p === model.inner) return true; return false; };
  model.group.updateMatrixWorld(true);
  model.group.traverse((o) => {
    if (!o.isMesh || seen.has(o.geometry) || !o.geometry.attributes.position || !o.geometry.attributes.normal || !o.visible || within(o) || o.name === 'interior') return; seen.add(o.geometry);
    const m = o.material, c = m.color, own = m === model.paint || m.name === 'carPaint'; let color = [c.r, c.g, c.b], skin = SKIN.car;
    if (own) color = glow ? [paint.r * 0.9, paint.g * 0.9, paint.b * 0.9] : [1, 1, 1];
    else if (m.name === 'head') { color = glow ? [1.5, 1.45, 1.3] : [0.42, 0.43, 0.45]; skin = glow ? SKIN.glow : SKIN.car; } else if (m.name === 'tail') { color = glow ? [0.5, 0.015, 0.01] : [0.24, 0.01, 0.008]; skin = glow ? SKIN.glow : SKIN.car; }
    else if (m.transparent || m.opacity < 1) { if (m.opacity < 0.4) return; color = GLASS; } else if (m.map && c.r > 0.9) color = [0.05, 0.05, 0.055]; else if (c.r > 0.9) color = SILVER;
    put.makeTranslation(0, -drop, 0).multiply(o.matrixWorld); pour(s, fewer(o.geometry), put, color, skin);
  });
  const [tire, rim] = wheels.geometries, thinT = fewer(tire, [{ off: 0.02, edge: 0.02, turn: 0.7 }]), thinR = fewer(rim, [{ off: 0.012, edge: 0.012, turn: 0.8 }]), half = d.size.trackWidth / 2;
  for (const x of [half, -half]) for (const z of [d.axle, -d.axle]) for (const [g, c] of [[thinT, RUBBER], [thinR, [0.27, 0.265, 0.25]]]) pour(s, g, put.makeRotationY(x < 0 ? Math.PI : z > 0 ? 0.3 : 0).setPosition(x, d.wheelY, z), c, SKIN.car);
  // Light under the sills.
  if (glow) { const w = d.size.width / 2 - 0.12, l = d.axle - 0.45; for (const x of [w, -w]) s.beam([x, 0.13, -l], [x, 0.13, l], 0.05, 0.03, glow, SKIN.glow); for (const z of [d.axle + 0.45, -d.axle - 0.45]) s.beam([-w * 0.8, 0.15, z], [w * 0.8, 0.15, z], 0.05, 0.03, glow, SKIN.glow); }
  wheels.dispose(); model.dispose();
}

/** Everything that stands still: ramp, cars, sound system, lights on their ropes, neon, graffiti. night: whether anything shines. */
export function meetGeometry(night, glows) {
  const s = new Steel(), { deck, cars, show, high } = MEET, [x0, x1, z0, z1] = deck, on = (c) => c.map((v) => v * (night ? 1 : 0.25));
  // Old loading ramp: concrete, a steel edge striped yellow, tyres hung before it, steps.
  s.box(x0, 0, z0, x1, high, z1, CONCRETE, SKIN.stone); for (let k = 0, n = Math.round((x1 - x0) / 0.7); k < n; k++) { const a = x0 + (x1 - x0) * k / n; s.box(a, high - 0.16, z1, a + (x1 - x0) / n, high + 0.01, z1 + 0.04, k % 2 ? YELLOW : DARK); }
  for (let x = x0 + 1.4; x < x1 - 1; x += 2.8) s.tube([[x, 0.42, z1 + 0.05], [x, 0.42, z1 + 0.06], [x, 0.42, z1 + 0.24], [x, 0.42, z1 + 0.25]], [0.16, 0.32, 0.32, 0.16], RUBBER, 14); for (let k = 0; k < 4; k++) s.box(x1, 0, -3 - 0, x1 + 1.2 - k * 0.3, high * (k + 1) / 5, -1.6, CONCRETE, SKIN.stone);
  cars.forEach(([x, z, yaw, glow], i) => s.place(x, high, z, yaw, () => showCar(s, LOOKS[i], on(glow.map((v) => v * 4)))));
  s.place(show[0], 2.6, show[1], show[2], () => showCar(s, LOOKS[4], on(show[3].map((v) => v * 4))));
  // Two towers of loudspeakers and the desk between them.
  for (const f of [-1, 1]) { const x = -16.6 + f * 2; for (let k = 0; k < 3; k++) { const y = k * 1.02; s.block(x, y, 5.2, 1.25, 1, 0.95, DARK, SKIN.car); for (const [dy, r] of k < 2 ? [[0.5, 0.41]] : [[0.3, 0.22], [0.72, 0.13]]) { s.tube([[x, y + dy, 5.68], [x, y + dy, 5.71], [x, y + dy, 5.7]], [r, r * 0.92, r * 0.86], GREY, 16); s.tube([[x, y + dy, 5.69], [x, y + dy, 5.66], [x, y + dy, 5.7]], [r * 0.86, r * 0.35, 0.02], [0.05, 0.05, 0.055], 16); } } }
  s.box(-17.7, 0, 4.7, -15.5, 0.95, 5.4, [0.05, 0.05, 0.055], SKIN.ribs); s.box(-17.6, 0.95, 4.75, -15.6, 1.05, 5.35, DARK); for (const x of [-17.1, -16.1]) s.tube([[x, 1.05, 5.05], [x, 1.08, 5.05], [x, 1.081, 5.05]], [0.19, 0.19, 0.01], GREY, 14); s.box(-16.75, 1.06, 4.9, -16.45, 1.3, 4.94, on([0.4, 0.7, 1.2]), SKIN.glow);
  // Fire in two drums.
  for (const [x, z] of MEET.fires) { s.tube([[x, 0, z], [x, 0.3, z], [x, 0.31, z], [x, 0.6, z], [x, 0.61, z], [x, 0.88, z], [x, 0.8, z]], [0.29, 0.29, 0.31, 0.31, 0.29, 0.29, 0.25], [0.12, 0.05, 0.025], 12); s.tube([[x, 0.8, z], [x, 0.81, z]], [0.25, 0.01], on([4, 1.3, 0.2]), 10, SKIN.glow); for (let k = 0; k < 7; k++) { const a = k * 0.9, r = 0.15; s.tube([[x + Math.cos(a) * r, 0.78, z + Math.sin(a) * r], [x + Math.cos(a) * r * 0.9, 1 + 0.07 * (k % 3), z + Math.sin(a) * r * 0.9], [x + Math.cos(a + 0.6) * 0.03, 1.22 + 0.14 * (k % 3), z + Math.sin(a + 0.6) * 0.03]], [0.08, 0.075, 0.005], on([5, 1.9 - 0.2 * (k % 3), 0.3]), 5, SKIN.glow); } glows.push({ x, y: 1.15, z, color: [1.1, 0.42, 0.1], size: 1.8 }); }
  // Bulbs on ropes between posts, paint on the containers behind, the name of the meet in glass tubes above them.
  const posts = [[-19, 7.6], [-6.5, 6.2], [6.5, 6.2], [14, 7.6]], hang = (a, b, y0, y1) => { const at = (t) => [a[0] + (b[0] - a[0]) * t, y0 + (y1 - y0) * t - 3.2 * t * (1 - t) * 0.9, a[1] + (b[1] - a[1]) * t]; s.tube(Array.from({ length: 13 }, (_, i) => at(i / 12)), 0.018, DARK, 4); const n = Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.95); for (let k = 1; k < n; k++) { const p = at(k / n); s.tube([[p[0], p[1], p[2]], [p[0], p[1] - 0.08, p[2]], [p[0], p[1] - 0.17, p[2]], [p[0], p[1] - 0.22, p[2]]], [0.03, 0.05, 0.06, 0.01], on([4.4, 2.5, 0.9]), 6, SKIN.glow); if (k % 2) glows.push({ x: p[0], y: p[1] - 0.12, z: p[2], color: [0.5, 0.28, 0.1], size: 0.45 }); } };
  for (const [x, z] of posts) { s.tube([[x, 0, z], [x, 5, z]], 0.06, GREY, 7); s.block(x, 0, z, 0.9, 0.35, 0.9, CONCRETE, SKIN.stone); } for (let i = 0; i < 3; i++) hang(posts[i], posts[i + 1], 4.9, 4.9); for (const [i, x] of [[1, -9], [2, 9]]) hang(posts[i], [x, MEET.back + 1.4], 4.9, 6.4);
  const wall = MEET.back + 1.29; s.mark('graf0', -6.6, 3.85, wall, [1, 0, 0], 11.4); s.mark('graf1', 7.4, 3.75, wall, [1, 0, 0], 10.6); s.mark('graf2', show[0] - 1.27, 1.3, 1.5, [0, 0, 1], 5.4);
  const top = MEET.rows * 2.6; for (const x of [-4.6, 0, 4.6]) { s.beam([x, top, MEET.back], [x, top + 2.6, MEET.back + 0.5], 0.08, 0.08, GREY); s.beam([x, top, MEET.back + 0.7], [x, top + 2.6, MEET.back + 0.5], 0.08, 0.08, GREY); } for (const y of [0.35, 2.45]) s.beam([-5.6, top + y, MEET.back + 0.52], [5.6, top + y, MEET.back + 0.52], 0.07, 0.07, GREY);
  s.mark('neon', 0, top + 1.4, MEET.back + 0.6, [1, 0, 0], 10.4, night ? [4.4, 4.2, 4.6] : [0.7, 0.7, 0.7]); if (night) for (const x of [-3.4, 0, 3.4]) glows.push({ x, y: top + 1.4, z: MEET.back + 1, color: x > 0 ? [0.1, 0.5, 0.75] : [0.75, 0.1, 0.42], size: 3 });
  return s.geometry();
}

// ---- people
const SKINS = [[0.42, 0.24, 0.16], [0.2, 0.105, 0.062], [0.5, 0.31, 0.22], [0.11, 0.058, 0.035]], HAIR = [[0.012, 0.01, 0.009], [0.06, 0.03, 0.014], [0.22, 0.13, 0.05], [0.02, 0.018, 0.02]];
/** A grown person, 1.76 m, looking toward +z. pose: 'pockets', 'folded', 'phone', 'cheer', 'umbrella', 'sit'. */
/** pose: how they stand; o.helmet: its colour, for those at work; o.mask: a welder behind the shield, torch in hand. */
export function person(s, pose, k, jacket, trousers, night, { helmet = null, mask = false } = {}) {
  const P = SKIN.stone, skin = SKINS[k % 4], sit = pose === 'sit', hip = sit ? 0.12 : 0.92, limb = (p, r, c, n = 7) => s.tube(p, r, c, n, P), y = (v) => v - 0.92 + hip;
  for (const f of [1, -1]) {
    const x = f * 0.1, foot = sit ? [f * 0.13, -0.38, 0.5] : [f * 0.14, 0.05, f > 0 ? 0.06 : -0.02], knee = sit ? [f * 0.13, 0.1, 0.46] : [f * 0.125, 0.5, 0.05]; limb([[x, hip + 0.02, 0], knee, [foot[0], foot[1] + 0.05, foot[2]]], [0.098, 0.072, 0.056], trousers);
    limb([[foot[0], foot[1] - 0.005, foot[2] - 0.075], [foot[0], foot[1], foot[2] - 0.06], [foot[0], foot[1], foot[2] + 0.06], [foot[0] + f * 0.012, foot[1] - 0.012, foot[2] + 0.15], [foot[0] + f * 0.014, foot[1] - 0.02, foot[2] + 0.18]], [0.02, 0.05, 0.05, 0.038, 0.008], k % 3 ? [0.13, 0.13, 0.125] : DARK, 7);
    const shoulder = [f * 0.2, y(1.42), 0]; let elbow = [f * 0.29, y(1.14), -0.03], hand = [f * 0.2, y(0.95), 0.08];
    if (pose === 'folded') { elbow = [f * 0.27, y(1.17), 0.1]; hand = [-f * 0.12, y(1.2 + 0.03 * f), 0.22]; } else if (pose === 'phone' && f > 0) { elbow = [0.26, y(1.24), 0.2]; hand = [0.1, y(1.52), 0.36]; } else if (pose === 'cheer') { elbow = [f * 0.36, y(1.62), 0.03]; hand = [f * (0.3 + 0.05 * f), y(1.92 + 0.06 * f), 0.06]; } else if (pose === 'umbrella' && f > 0) { elbow = [0.27, y(1.16), 0.13]; hand = [0.16, y(1.32), 0.26]; } else if (sit) { elbow = [f * 0.28, y(1.14), 0.08]; hand = [f * 0.14, y(1.06), 0.34]; } else if (pose === 'weld') { elbow = [f * 0.3, y(1.16), 0.16]; hand = [f * 0.09 - 0.03, y(1.09), 0.44]; }
    limb([shoulder, elbow, hand], [0.072, 0.056, 0.04], jacket); limb([hand, [hand[0] + (hand[0] - elbow[0]) * 0.25, hand[1] + (hand[1] - elbow[1]) * 0.25, hand[2] + (hand[2] - elbow[2]) * 0.25]], [0.036, 0.032], skin, 6);
  }
  const from = s.pos.length; limb([[0, y(0.86), 0], [0, y(0.95), 0], [0, y(1.15), 0], [0, y(1.36), 0], [0, y(1.45), 0], [0, y(1.5), 0]], [0.15, 0.175, 0.17, 0.205, 0.17, 0.07], jacket, 10); for (let i = from + 2; i < s.pos.length; i += 3) s.pos[i] *= 0.66;
  limb([[0, y(1.46), 0], [0, y(1.56), 0.01]], 0.052, skin); limb([[0, y(1.52), 0.02], [0, y(1.55), 0.025], [0, y(1.63), 0.015], [0, y(1.7), 0.01], [0, y(1.755), 0], [0, y(1.765), 0]], [0.03, 0.066, 0.088, 0.09, 0.058, 0.005], skin, 9);
  if (mask || helmet) {
    const c = mask ? [0.02, 0.022, 0.026] : helmet; limb([[0, y(1.67), 0], [0, y(1.675), 0], [0, y(1.76), -0.005], [0, y(1.82), -0.008], [0, y(1.835), -0.008]], [0.145, 0.112, 0.108, 0.066, 0.005], c, 12);
    if (mask) { s.sheet(4, 1, (i, j) => { const a = (i / 4 - 0.5) * 2.4; return [Math.sin(a) * 0.125, y(j ? 1.75 : 1.5), 0.02 + Math.cos(a) * 0.115]; }, () => c, false, SKIN.car); s.quad([-0.05, y(1.63), 0.14], [0.05, y(1.63), 0.14], [0.05, y(1.69), 0.14], [-0.05, y(1.69), 0.14], [0.02, 0.12, 0.05], SKIN.car); limb([[-0.03, y(1.09), 0.44], [0, y(1.13), 0.62], [0, y(1.09), 0.8]], [0.018, 0.016, 0.009], GREY, 6); limb([[-0.03, y(1.05), 0.42], [-0.22, 0.5, 0.3], [-0.4, 0.03, 0.1], [-1.2, 0.03, -0.3]], 0.016, DARK, 5); }
    else { s.quad([-0.16, y(1.0), 0.131], [0.16, y(1.0), 0.131], [0.16, y(1.06), 0.131], [-0.16, y(1.06), 0.131], [0.5, 0.52, 0.46], P); s.quad([0.16, y(1.0), -0.131], [-0.16, y(1.0), -0.131], [-0.16, y(1.06), -0.131], [0.16, y(1.06), -0.131], [0.5, 0.52, 0.46], P); }
  } else if (k % 3 === 0) { limb([[0, y(1.68), 0], [0, y(1.74), -0.005], [0, y(1.79), -0.01], [0, y(1.8), -0.01]], [0.1, 0.1, 0.07, 0.005], jacket.map((v) => v * 0.6 + 0.01), 9); s.box(-0.07, y(1.685), 0.07, 0.07, y(1.7), 0.18, DARK, P); } else limb([[0, y(1.6), -0.035], [0, y(1.68), -0.02], [0, y(1.76), -0.012], [0, y(1.79), -0.01]], [0.086, 0.1, 0.082, 0.005], HAIR[(k + 1) % 4], 9);
  if (pose === 'phone') { s.box(0.06, y(1.56), 0.38, 0.14, y(1.72), 0.39, DARK, P); s.quad([0.135, y(1.57), 0.378], [0.065, y(1.57), 0.378], [0.065, y(1.71), 0.378], [0.135, y(1.71), 0.378], night ? [1.5, 1.8, 2.2] : [0.3, 0.35, 0.4], SKIN.glow); }
  if (pose === 'umbrella') { limb([[0.16, y(1.3), 0.27], [0.12, y(2.12), 0.16]], 0.012, GREY, 5); limb([[0.12, y(1.92), 0.16], [0.12, y(2.02), 0.16], [0.12, y(2.1), 0.16], [0.12, y(2.13), 0.16]], [0.58, 0.42, 0.18, 0.01], jacket.map((v) => v * 0.7), 10); limb([[0.12, y(1.93), 0.16], [0.12, y(2.01), 0.16]].reverse(), [0.4, 0.57], DARK, 10); }
}
const CLOTHES = [[0.22, 0.02, 0.02], [0.02, 0.03, 0.06], [0.3, 0.29, 0.26], [0.025, 0.025, 0.028], [0.34, 0.2, 0.03], [0.03, 0.1, 0.07], [0.12, 0.12, 0.13], [0.05, 0.02, 0.09]], TROUSERS = [[0.02, 0.03, 0.055], [0.02, 0.02, 0.022], [0.12, 0.1, 0.07]];

/**
 * The people: they look at the player, breathe, and jump when a car slides past.
 * @returns {{ group: THREE.Group, update(time, x, z): void, dispose() }} x, z: the player in local axes
 */
export function createCrowd(material, night, rain) {
  const group = new THREE.Group(), kinds = new Map(), made = [], m = new THREE.Matrix4(), e = new THREE.Euler(), q = new THREE.Quaternion(), p = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  MEET.people.forEach(([x, y, z, sit], i) => { const pose = sit ? 'sit' : rain > 0 && i % 3 === 1 ? 'umbrella' : ['cheer', 'phone', 'folded', 'pockets', 'phone', 'cheer', 'pockets'][i % 7], look = i % 12, key = pose + look; if (!kinds.has(key)) kinds.set(key, { pose, look, list: [] }); kinds.get(key).list.push({ x, y, z, i, yaw: 0, still: sit, tall: 0.93 + 0.13 * ((i * 0.37) % 1) }); });
  for (const o of kinds.values()) {
    const s = new Steel(); person(s, o.pose, o.look, CLOTHES[(o.look * 5) % 8], TROUSERS[o.look % 3], night); const mesh = new THREE.InstancedMesh(s.geometry(), material, o.list.length); mesh.castShadow = mesh.receiveShadow = true; mesh.renderOrder = -2; mesh.frustumCulled = false; group.add(mesh); made.push(mesh); o.mesh = mesh;
  }
  let first = true;
  return {
    group,
    update(time, x, z) {
      const far = Math.hypot(x, z), here = far < 170; group.visible = far < 260; if (!here && !first) return; first = false;
      const wild = Math.max(0, 1 - far / 55);
      for (const o of kinds.values()) {
        o.list.forEach((a, k) => {
          const to = Math.atan2(x - a.x, z - a.z), want = a.still ? Math.max(-0.7, Math.min(0.7, to)) : to; let turn = want - a.yaw; turn = Math.atan2(Math.sin(turn), Math.cos(turn)); a.yaw += turn * 0.08;
          const jump = o.pose === 'cheer' ? wild * 0.16 * Math.abs(Math.sin(time * 6.2 + a.i)) : 0, nod = Math.sin(time * 6.7) * 0.02 + Math.sin(time * 1.3 + a.i * 2) * 0.02;
          m.compose(p.set(a.x, a.y + jump, a.z), q.setFromEuler(e.set(nod, a.yaw, Math.sin(time * 0.9 + a.i) * 0.025, 'YXZ')), one.setScalar(a.tall)); o.mesh.setMatrixAt(k, m);
        });
        o.mesh.instanceMatrix.needsUpdate = true;
      }
    },
    dispose() { for (const o of made) { o.geometry.dispose(); o.dispose(); } group.removeFromParent(); },
  };
}
