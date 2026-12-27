// The way down from the summit on screen (highland.js says what lies where): huts, fences and flowers on the meadows, the lake with its
// jetty, the shrine under the old cedars with ferns and light between the trunks, the gorge with its fall and the red bridge; deer,
// cows, birds that fly up and fireflies.
import * as THREE from 'three';
import { Steel } from '../port/build.js';
import { matteMaterial } from '../matte.js';
import { foliageMaterial, wind } from '../foliage.js';
import { plantGeometry } from '../roadside.js';
import { rockMaterial } from '../ground.js';
import { scatter } from '../instances.js';
import { WaterSheets, createWater, ribbon, sprayGeometry } from '../water.js';
import { cascadeMaterial, curtain, mistMaterial, rockBowl } from './cascade.js';
import { FLY_FRAG, FLY_VERT, birdGeometry } from '../life.js';
import { noise2, seeded, smooth } from '../noise.js';
import { builtMaterial, FACE } from './surfaces.js';
import { SKIN } from './stationParts.js';
import { person } from './stationHouses.js';
import { boat } from './mountainHouses.js';
import { BROOK, FALL, FOREST, GORGE, LAKE, MEADOW, highlandOf, lakeAt } from './highland.js';
import { createLake } from './highlandWater.js';
import { archBridge, barn, bench, cairn, cow, deer, fence, guide, hayRack, hut, redGate, rope, shrineHall, statue, stoneLamp } from './highlandShapes.js';
import { reach } from './shore.js';
import { createSummitLife } from './summitLife.js';

const SHOW = 900;                // m from which the things are drawn
/** A skin of stationParts.js as this material has it. */
const FACES = { [SKIN.paint]: FACE.plain, [SKIN.glow]: FACE.glow, [SKIN.floor]: FACE.stone, [SKIN.slab]: FACE.stone, [SKIN.ribs]: FACE.ribs, [SKIN.metal]: FACE.steel, [SKIN.wood]: 8, [SKIN.tile]: 9, [SKIN.post]: 14, [SKIN.plaster]: FACE.plain, [SKIN.inside]: FACE.plain };
const geometryOf = (s) => { s.skin = s.skin.map((k) => FACES[k] ?? FACE.plain); return s.geometry(); };
const WARM = [1, 0.66, 0.36], stones = [[-1.9, 9.8], [1.9, 9.8], [-1.9, 14.2], [1.9, 14.2]];

/** Lamps along this road for the map of lamps (streetLamps.js): the shrine, the ends of the red bridge, the hut. */
export function highlandLamps(track) {
  const high = highlandOf(track); if (!high) return [];
  const out = [], add = (u, l, y, power, reach = 20) => { const p = track.pointAt(high.road.base + u, {}); out.push({ x: p.x + p.nx * l, y: p.y + y, z: p.z + p.nz * l, ground: p.y, color: WARM, power, reach }); };
  for (const [z, x] of [[-1.9, 10], [1.9, 10], [-1.9, 14.5], [1.9, 14.5]]) add(4949 + z, x, 1.7, 26); add(4949, 23, 3, 60); for (const u of GORGE) for (const e of [-1, 1]) add(u, e * 5.2, 2.2, 46, 22); add(3139, -28, 2.6, 40);
  return out;
}

/** @param {THREE.Group} group @param {object} track @param {object} land createLand() @param {object} o map, noise (tex.noise), on (level.built), mood, day, share (of the tier), cast */
export function createHighland(group, track, land, { map, noise, on, mood, day, ground, share = 1, cast = false }) {
  const { high } = land, root = new THREE.Group(), none = { root, mat: null, geometryOf, glows: [], near: () => false, parked: [], update() {}, follow() {}, dispose() {} }; root.name = 'highland'; if (!high) return none; group.add(root);
  const trash = [], keep = (x) => { trash.push(x); return x; }, pieces = [], glows = [], time = { value: 0 }, base = high.road.base, top = high.road.place, at = {}, q = {};
  const mat = keep(builtMaterial({ map, noise, on, key: '-highland', light: 'irradiance += uOn * vec3(1.0, 0.62, 0.3) * 0.05;', more: `
    if (skin == 8 || skin == 14) { vec2 g = skin == 8 ? vM : vM.yx; vec4 a = texture2D(uNoise, vec2(g.y * 0.11 + floor(g.x / 0.17) * 0.37, g.x * 1.1)), b = texture2D(uNoise, vec2(g.y * 0.45, g.x * 5.0)); diffuseColor.rgb *= (0.62 + 0.5 * a.g + 0.4 * (b.r - 0.4)) * (0.82 + 0.3 * cloud.r) * (1.0 - 0.3 * uWet); }
    else if (skin == 9) { vec2 s = vec2(vM.x / 0.22, vM.y / 0.26); s.x += 0.5 * mod(floor(s.y), 2.0); float one = fract(sin(dot(floor(s), vec2(12.99, 78.23))) * 4375.85), fine = 1.0 - smoothstep(0.3, 0.9, max(fwidth(s.x), fwidth(s.y))); diffuseColor.rgb *= mix(1.0, (0.62 + 0.7 * one) * (0.55 + 0.6 * smoothstep(0.0, 0.35, fract(s.y))) * smoothstep(0.0, 0.08, fract(s.x)), fine) * (0.7 + 0.6 * cloud.r); }` }));
  /** World place of m along the road and m to its left; on the ground, or over the road. */
  const spot = (u, l) => { const p = track.pointAt(base + u, at), x = p.x + p.nx * l, z = p.z + p.nz * l; return { x, z, y: land.heightAt(x, z), road: p.y, yaw: Math.atan2(p.tx, p.tz) }; };
  const piece = (fn, x, z, far = SHOW, shadow = cast) => { const s = new Steel(); fn(s); const mesh = new THREE.Mesh(keep(geometryOf(s)), mat); mesh.receiveShadow = true; mesh.castShadow = shadow; mesh.renderOrder = -2; root.add(mesh); pieces.push({ mesh, x, z, far }); return mesh; };
  /** Turned to the road (a thing looks along +z): from its left side to the right and the other way round. */
  const face = (p, l) => p.yaw + (l > 0 ? -Math.PI / 2 : Math.PI / 2), put = (s, u, l, fn, turn = 0, lift = 0) => { const p = spot(u, l); s.place(p.x, p.y + lift, p.z, face(p, l) + turn, fn); return p; };
  const lamp = (x, y, z, size = 0.8) => glows.push({ x, y, z, color: [1.1, 0.72, 0.38], size, lamp: true });

  // ---- the meadows
  const mid = spot(3575, 0);
  piece((s) => {
    for (const [u, l, turn, k] of [[2830, -26, 0.3, 1], [2872, -40, -0.2, 2], [3050, 24, 0.2, 3], [3231, -30, 0.5, 4], [3811, -27, -0.4, 5], [3860, -44, 0.1, 6], [4420, -28, 0.2, 7], [4450, 34, -0.3, 8]]) put(s, u, l, (t) => barn(t, k, 2.1 + (k % 3) * 0.3, 2.6 + (k % 2) * 0.6), turn);
    const h = put(s, 3139, -30, hut, 0.05, 0.4), n = Math.cos(face(h, -30) + 0.05), m = Math.sin(face(h, -30) + 0.05); lamp(h.x + m * 3.7 - n * 0.5, h.y + 2.8, h.z + n * 3.7 + m * 0.5);
    for (const [u, l, k] of [[2905, 17, 1], [2918, 21, 2], [3272, -18, 3], [3288, -23, 4], [3690, 18, 5], [3706, 22, 6], [4385, -17, 7], [4400, -21, 8]]) put(s, u, l, (t) => hayRack(t, k), 0.4 * Math.sin(k * 2));
    for (const [a, b, l] of [[2800, 3013, -11], [3070, 3311, 10.5], [3174, 3334, -11], [3736, 3857, -10.5], [4287, 4494, 10.5], [4035, 4356, -10.5]]) { const line = []; for (let u = a; u <= b; u += 3) { const p = spot(u, l + 0.8 * Math.sin(u * 0.05)); line.push([p.x, p.y, p.z]); } fence(s, line); }
    for (const [u, l, k] of [[2752, 8.5, 1], [2990, 8, 2], [3888, -8, 3], [4528, 8.4, 4]]) put(s, u, l, (t) => cairn(t, k, 1 + (k % 3) * 0.3)); for (const [u, l] of [[2744, -7.6], [3111, -8], [4190, 7.6], [4551, -7.6]]) put(s, u, l, guide);
    for (const [u, l, turn, k] of [[2946, -24, 0.6, 0], [2954, -30, 2.1, 1], [2962, -22, -1.2, 0], [2975, -34, 0.2, 2], [2984, -26, 3, 0], [3194, 20, 1.2, 1], [3206, 27, -0.5, 0], [3220, 19, 2.6, 2], [3236, 25, 0.3, 0], [4310, 22, 1.7, 0], [4324, 30, -0.8, 1], [4340, 19, 2.8, 0], [4351, 27, 0.4, 2]]) put(s, u, l, (t) => cow(t, (u + k) % 3 !== 0, k), turn);
    put(s, 3125, -20, (t) => person(t, 0, 0, 0.4, [[0.1, 0.16, 0.34], [0.16, 0.12, 0.08], [0.1, 0.08, 0.05]], SKIN.plaster, 0.6, 0)); put(s, 3199, 13.5, (t) => person(t, 0, 0, 2.6, [[0.42, 0.1, 0.06], [0.1, 0.12, 0.2], [0.04, 0.03, 0.02]], SKIN.plaster, 0.4, 0));
  }, mid.x, mid.z, 1150);

  // ---- the lake: a jetty, boats, someone who fishes, benches
  const lake = createLake({ heightAt: land.heightAt, mood, noise, time }); root.add(lake.mesh); pieces.push({ mesh: lake.mesh, x: LAKE.x, z: LAKE.z, far: 1200 });
  {
    const p = spot(4120, 0), shore = spot(4120, 30); let l = 30; while (l < 90 && lakeAt(p.x + p.road * 0 + at.nx * l, p.z + at.nz * l) < 0.5) l += 0.5; const a = spot(4120, l), yaw = a.yaw + Math.PI / 2; // +z runs out onto the water
    piece((s) => {
      s.place(a.x, LAKE.y + 0.55, a.z, yaw, (t) => { for (let k = 0; k < 40; k++) t.box(-0.95, -0.04, -2.5 + k * 0.36, 0.95, 0.02, -2.2 + k * 0.36, [0.24, 0.17, 0.11].map((v) => v * (0.75 + ((k * 0.37) % 0.5))), SKIN.wood); for (let z = -1.5; z < 12; z += 3) for (const e of [-0.85, 0.85]) t.tube([[e, -4, z], [e, z > 11 || z < 0 ? 0.9 : 0.35, z]], 0.085, [0.17, 0.12, 0.08], 7, SKIN.wood);
        person(t, 0.45, 10.7, 0.3, [[0.18, 0.22, 0.12], [0.1, 0.1, 0.12], [0.3, 0.24, 0.1]], SKIN.plaster, 0.9, 0.02); t.tube([[0.5, 1.15, 11.0], [0.8, 2.3, 13.2], [1.1, 2.7, 15.0]], [0.018, 0.012, 0.005], [0.12, 0.07, 0.04], 5, SKIN.paint); t.tube([[1.1, 2.7, 15.0], [1.15, -0.5, 15.6]], 0.004, [0.5, 0.5, 0.5], 3, SKIN.paint); t.tube([[-0.5, 0.02, 10.4], [-0.5, 0.32, 10.4]], [0.13, 0.16], [0.1, 0.2, 0.32], 10, SKIN.paint); });
      for (const [e, z, turn, c] of [[-2.2, 6.5, 0.06, [0.36, 0.06, 0.03]], [2.3, 8.2, -0.09, [0.05, 0.2, 0.2]], [2.5, 3.6, 0.1, [0.46, 0.4, 0.28]]]) { const n = Math.cos(yaw), m = Math.sin(yaw); s.place(a.x + e * n + z * m, LAKE.y - 0.14, a.z - e * m + z * n, yaw + turn, (t) => boat(t, 0, c)); }
      for (const [u, k] of [[4108, 26], [4139, 25], [4161, 22]]) put(s, u, k, (t) => bench(t, 0, 0, Math.PI)); const rnd = seeded(61);
      for (let k = 0; k < 90; k++) { const t = rnd() * 6.283, c = Math.cos(LAKE.turn), n = Math.sin(LAKE.turn); let e = 0.8; const A = Math.cos(t) * LAKE.rx, B = Math.sin(t) * LAKE.rz, X = (v) => LAKE.x + (A * c - B * n) * v, Z = (v) => LAKE.z + (A * n + B * c) * v; while (e < 1.5 && lakeAt(X(e), Z(e)) > -0.3) e += 0.01; const x = X(e), z = Z(e); if (Math.hypot(x - a.x, z - a.z) < 6) continue; const r = 0.3 + rnd() ** 2 * 1.3, g = 0.17 + rnd() * 0.1; s.place(x, LAKE.y - r * 0.35, z, rnd() * 6, (v) => v.tube([[0, 0, 0], [0.05, r * 0.35, 0], [-0.04, r * 0.8, 0.05], [0, r * 1.05, 0]], [r * 1.05, r * 1.15, r * 0.75, r * 0.08], [g, g, g * 0.93], 7, SKIN.floor)); }
    }, shore.x, shore.z, 700);
  }

  // ---- the old forest: shrine in the outer bend, statues on the way
  const S = spot(4949, 9);
  piece((s) => {
    const p = track.pointAt(base + 4949, {}), yaw = Math.atan2(p.tx, p.tz) - Math.PI / 2, flat = (l) => land.heightAt(p.x + p.nx * l, p.z + p.nz * l), on3 = (l, fn, z = 0) => s.place(p.x + p.nx * l + p.tx * z, flat(l) + 0.05, p.z + p.nz * l + p.tz * z, yaw, fn);
    on3(8.4, (t) => { redGate(t, 1.05); rope(t, [-1.6, 3.15, 0.14], [1.6, 3.15, 0.14], 0.32, 0.12); }); on3(13.0, (t) => redGate(t, 0.86)); on3(17.2, (t) => redGate(t, 0.78));
    for (let l = 7.4; l < 23; l += 1.15) on3(l, (t) => t.box(-0.95 - 0.12 * Math.sin(l * 5), -0.3, -0.5, 0.95 + 0.12 * Math.sin(l * 7), 0.06, 0.5, [0.25, 0.25, 0.23], SKIN.floor)); on3(26.5, shrineHall);
    for (const [z, l] of stones) on3(l, (t) => stoneLamp(t, 0, 0, 1.05), z * 1.25); for (const z of [-2.6, 2.6]) on3(21.5, (t) => stoneLamp(t, 0, 0, 1.25), z);
    on3(20, (t) => person(t, 0.4, 0, Math.PI, [[0.46, 0.44, 0.4], [0.4, 0.05, 0.03], [0.03, 0.02, 0.02]], SKIN.plaster, 0.9, 0.05)); on3(10.8, (t) => { person(t, 0.3, 0.3, 2.8, [[0.06, 0.16, 0.3], [0.08, 0.08, 0.09], [0.05, 0.03, 0.02]], SKIN.plaster, 0.5, 0.05); person(t, -0.5, 0.1, 3.3, [[0.5, 0.36, 0.12], [0.12, 0.1, 0.09], [0.12, 0.07, 0.04]], SKIN.plaster, 0.4, 0.05); });
    for (let k = 0; k < 7; k++) put(s, 4792 + k * 1.15, 6.6, (t) => statue(t, 0, 0, 0.85 + 0.25 * ((k * 0.61) % 1))); for (let k = 0; k < 5; k++) put(s, 5424 + k * 1.2, -6.7, (t) => statue(t, 0, 0, 0.85 + 0.25 * ((k * 0.47) % 1))); for (const u of [4783, 4806, 5418, 5434]) put(s, u, u < 5244 ? 6.8 : -6.8, (t) => stoneLamp(t, 0, 0, 0.95)); put(s, 4609, -7, guide);
  }, S.x, S.z, 620);
  for (const [u, l, y] of [[4946.6, 9.8, 1.6], [4951.4, 9.8, 1.6], [4946.6, 14.2, 1.6], [4951.4, 14.2, 1.6], [4946.4, 21.5, 1.9], [4951.6, 21.5, 1.9], [4949, 25.8, 1.9], [4783, 6.8, 1.5], [4806, 6.8, 1.5], [5418, -6.8, 1.5], [5434, -6.8, 1.5]]) { const p = spot(u, l); lamp(p.x, p.y + y, p.z, 0.55); }

  // ---- the gorge: bridge, rocks around the pool, water
  const B = spot((GORGE[0] + GORGE[1]) / 2, 0), long = GORGE[1] - GORGE[0], half = high.road.half + high.road.def.runoff;
  piece((s) => archBridge(s, (t, l, y) => { const p = track.pointAt(base + GORGE[0] + t * long, at); return [p.x + p.nx * l, p.y + y, p.z + p.nz * l]; }, long, half), B.x, B.z, 1700);
  for (const u of GORGE) for (const e of [-1, 1]) { const p = track.pointAt(base + u, at); lamp(p.x + p.nx * e * (half + 0.95), p.y + 1.95, p.z + p.nz * e * (half + 0.95), 0.8); }
  const rock = keep(rockMaterial(noise));
  {
    const pos = [], col = [], idx = [];
    { const g = keep(rockBowl({ at: (a, b) => [FALL.x + a, FALL.z + b], r: FALL.r, lean: 5.5, bottom: FALL.pool - 5, lip: FALL.lip, open: 1.95, stretch: 1.35, water: 5.6, wings: { ...FALL.wings, ground: (x, z) => land.heightAt(x, z), under: () => Infinity } })), mesh = new THREE.Mesh(g, ground); mesh.receiveShadow = true; mesh.castShadow = cast; mesh.renderOrder = -2; root.add(mesh); pieces.push({ mesh, x: FALL.x, z: FALL.z, far: 1700 }); }
    const rnd = seeded(87), stone = (x, y, z, r) => boulder(pos, col, idx, x, y, z, r, 0.62 + rnd() * 0.25);
    for (let k = 0; k < 34; k++) { const a = (rnd() * 2 - 1) * 2.7, r = FALL.r * (0.72 + rnd() * 0.4); stone(FALL.x + Math.cos(a) * r, FALL.pool - 0.4 + rnd() * 0.5, FALL.z + Math.sin(a) * r * 1.2, 0.6 + rnd() ** 2 * 2.4); } for (let k = 0; k < 60; k++) { const x = -974 - rnd() * 118, z = 2344 - (-974 - x) * 0.13, e = (rnd() < 0.5 ? -1 : 1) * (3 + rnd() * 7), y = land.heightAt(x, z + e); stone(x, y + 0.1, z + e, 0.5 + rnd() ** 2 * 1.9); } for (const e of [-1, 1]) for (let k = 0; k < 5; k++) stone(-944 + k * 4.4, FALL.lip + 0.4 + k * 0.3, 2352 + k * 3.2 + e * (3.4 + rnd() * 1.4), 0.9 + rnd() * 0.9);
    const g = keep(rockGeometry(pos, col, idx));
    const mesh = new THREE.Mesh(g, rock); mesh.receiveShadow = true; mesh.castShadow = cast; mesh.renderOrder = -2; root.add(mesh); pieces.push({ mesh, x: FALL.x, z: FALL.z, far: 1100 });
  }
  const flow = createWater(mood), falls = new THREE.Group(); let much = 0; trash.push(flow);
  {
    const mist = keep(mistMaterial(flow)), w = new WaterSheets(), a = 0.1, X = (r) => FALL.x + Math.cos(a) * r, Z = (r) => FALL.z + Math.sin(a) * r * 1.35 - FALL.z, H = FALL.lip - FALL.pool;
    ribbon(w, [...BROOK.map(([x, z, y]) => ({ x, y: y - 0.12, z, w: 3.2, white: 0.35, speed: 1.6 })), { x: X(20.5), y: FALL.lip - 0.25, z: FALL.z + Z(20.5), w: 3.4, white: 0.6, speed: 3 }], 4);
    const fallen = curtain((b, k, out) => [FALL.x + FALL.r + 1.2 + 5.5 * (1 - k) - out, FALL.lip - 0.3 - H * k, b], { high: H, wide: 5, arms: [[4.9, 0.22, 1.5]] });
    const path = [[-954, 2347, 0], [-962, 2346, 0], [-974, 2345, 0], [-990, 2342, -1.6], [-1006, 2340, -2.4], [-1030, 2334, -4.8], [-1060, 2326, -7.8], [-1090, 2319, -11]]; ribbon(w, path.map(([x, z, y], i) => ({ x, y: FALL.pool + y - 0.35, z, w: i < 3 ? [19, 24, 17][i] : 8.5, white: [0.55, 0.3, 0.25, 0.75, 0.6, 0.7, 0.6, 0.7][i], speed: i < 3 ? 0.8 : 2.6 })), 6);
    const add = (g, m, parent, order) => { const mesh = new THREE.Mesh(keep(g), m); mesh.renderOrder = order; parent.add(mesh); return mesh; };
    add(w.geometry(), flow.water, falls, 6); const curtainMesh = add(fallen, cascadeMaterial(flow), falls, 7); trash.push(curtainMesh.material); curtainMesh.position.z = FALL.z; falls.userData.curtain = curtainMesh;
    add(sprayGeometry([{ x: X(8), y: FALL.pool, z: FALL.z + Z(12.5), spread: 9, ax: 0.7, az: 1.4, rise: 9, size: 4.2 }, { x: X(5), y: FALL.pool + 5, z: FALL.z + Z(11), spread: 12, ax: 0.8, az: 1.6, rise: 16, size: 6 }], Math.round(20 + 24 * Math.min(1, share)), seeded(5)), mist, falls, 8); root.add(falls); pieces.push({ mesh: falls, x: FALL.x, z: FALL.z, far: 900 });
  }

  // ---- grass and flowers, ferns
  const green = keep(foliageMaterial({ leaf: [0.92, 1.0, 0.8], through: 0.6 }));
  const m4 = new THREE.Matrix4(), turn = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), v3 = new THREE.Vector3(), size = new THREE.Vector3(), rnd = seeded(733), fields = [], free = (x, z, room) => { const o = track.project(x, z, undefined, q); return land.beyond(o.dist, o.lateral) > room && lakeAt(x, z) < -0.6 && (!top || Math.hypot(x - top.x, z - top.z) > top.r + 1.4); };
  const sow = (range, tries, wide, room, make) => { for (let k = 0; k < tries; k++) { const u = range[0] + rnd() * (range[1] - range[0]), l = (rnd() < 0.5 ? -1 : 1) * (4.9 + rnd() ** 1.5 * wide), p = track.pointAt(base + u, at), x = p.x + p.nx * l, z = p.z + p.nz * l; if (free(x, z, room)) make(x, z, u, l); } };
  const stand = (x, z, k, tall = 1, sink = 0.04) => m4.compose(v3.set(x, land.heightAt(x, z) - sink, z), turn.setFromAxisAngle(Y, rnd() * 6.283), size.set(k, k * tall, k)).clone();
  {
    const grass = [[], []], blossoms = [], ferns = [[], []], TONE = [[0.9, 0.36, 0.02], [0.86, 0.84, 0.76], [0.2, 0.14, 0.6], [0.88, 0.66, 0.05], [0.72, 0.2, 0.38]];
    sow(MEADOW, Math.round(15000 * share), 40, 0.25, (x, z) => { const k = 0.4 + rnd() * 0.5, g = 1.5 + rnd() * 0.7; grass[rnd() < 0.5 ? 0 : 1].push({ m: stand(x, z, k), color: new THREE.Color(g * 1.05, g * (0.88 + rnd() * 0.12), g * 0.55) }); });
    sow(MEADOW, Math.round(26000 * share), 40, 0.3, (x, z) => { const here = noise2(x * 0.024, z * 0.024, 0, 331); if (rnd() > 0.2 + 1.3 * smooth(0.4, 0.6, here)) return; const kind = Math.min(4, Math.floor(5.2 * noise2(x * 0.017 + 9, z * 0.017, 0, 341) + (rnd() - 0.5) * 1.5)), c = TONE[Math.max(0, kind)], g = 0.8 + rnd() * 0.35; blossoms.push({ m: stand(x, z, 0.75 + rnd() * 0.6), color: new THREE.Color(c[0] * g, c[1] * g, c[2] * g) }); });
    sow([FOREST[0] - 40, FOREST[1]], Math.round(4600 * share), 34, 0.35, (x, z) => { if (rnd() > 0.25 + noise2(x * 0.06, z * 0.06, 0, 61)) return; const g = 0.75 + rnd() * 0.45; ferns[rnd() < 0.5 ? 0 : 1].push({ m: stand(x, z, 0.7 + rnd() * 0.75), color: new THREE.Color(g * 0.95, g, g * 0.85) }); });
    const leaf = green, petal = keep(flowerMaterial()), geo = (cell, list) => list.map((o) => keep(plantGeometry(cell, o)));
    geo('grass', [{ w: 1.25, h: 0.75, cards: 5, lean: 0.35, seed: 21 }, { w: 1.1, h: 0.5, cards: 6, out: 0.45, seed: 22 }]).forEach((g, i) => fields.push(scatter(root, [{ geometry: g, material: leaf }], grass[i], { cell: 84, cast: false, hideAt: 95 })));
    fields.push(scatter(root, [{ geometry: keep(flowerGeometry()), material: petal }], blossoms, { cell: 84, cast: false, hideAt: 125 })); geo('fern', [{ w: 1.5, h: 1.05, lean: 0.7, seed: 11 }, { w: 1.2, h: 0.8, cards: 4, lean: 0.9, seed: 12 }]).forEach((g, i) => fields.push(scatter(root, [{ geometry: g, material: leaf }], ferns[i], { cell: 84, cast: false, hideAt: 105 })));
  }

  // ---- the way up and the place on the summit (summitLife.js)
  const stonesAt = (list, x, z, far) => { const pos = [], col = [], idx = []; for (const [a, b, c, r] of list) boulder(pos, col, idx, a, b, c, r, 0.62 + 0.3 * ((Math.abs(a * 7.3) % 1))); const g = keep(rockGeometry(pos, col, idx)), mesh = new THREE.Mesh(g, rock); mesh.receiveShadow = true; mesh.castShadow = cast; mesh.renderOrder = -2; root.add(mesh); pieces.push({ mesh, x, z, far }); };
  const life = createSummitLife({ track, land, base, root, piece, put, spot, lamp, geometryOf, mat, rock, stones: stonesAt, leaf: green, sow, stand, keep, mood, day, share, cast });

  // ---- light between the trunks
  const beams = (() => {
    const pos = [], one = [], idx = [], n = Math.round(90 * Math.min(1.2, share)); for (let k = 0; k < n; k++) { const u = FOREST[0] + 20 + rnd() * (FOREST[1] - FOREST[0] - 40), l = (rnd() < 0.5 ? -1 : 1) * (2 + rnd() * 15), p = spot(u, l), y = Math.min(p.y, p.road + 1) - 1, o = pos.length / 3; for (const [a, b] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) { pos.push(p.x, y, p.z); one.push(a, b, 0.7 + ((k * 0.618) % 1) * 1.5, k * 1.7); } idx.push(o, o + 1, o + 2, o, o + 2, o + 3); }
    const g = keep(new THREE.BufferGeometry()); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aOne', new THREE.Float32BufferAttribute(one, 4)); g.setIndex(idx);
    const m = keep(new THREE.ShaderMaterial({ name: 'light in the forest', transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, uniforms: { uSun: { value: new THREE.Vector3(0, 1, 0) }, uLight: { value: new THREE.Color(0, 0, 0) }, uTime: time },
      vertexShader: `attribute vec4 aOne; uniform vec3 uSun; varying vec3 vP; varying float vFar; void main() { vec3 s = normalize(uSun + vec3(0.0, 0.35, 0.0)), at = position + s * aOne.y * 24.0, to = normalize(cameraPosition - at), side = normalize(cross(s, to)); at += side * aOne.x * aOne.z * (0.55 + 0.45 * aOne.y); vP = vec3(aOne.x, aOne.y, aOne.w); vFar = distance(cameraPosition, at); gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0); }`,
      fragmentShader: `uniform vec3 uLight; uniform float uTime; varying vec3 vP; varying float vFar; void main() { float a = 1.0 - vP.x * vP.x, y = smoothstep(0.0, 0.2, vP.y) * smoothstep(1.0, 0.55, vP.y), fine = 0.75 + 0.25 * sin(vP.x * 9.0 + vP.z * 3.0 + uTime * 0.2) , slow = 0.7 + 0.3 * sin(uTime * 0.31 + vP.z); gl_FragColor = vec4(uLight * a * a * y * fine * slow * smoothstep(2.0, 12.0, vFar) * smoothstep(190.0, 90.0, vFar), 1.0); }` }));
    const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 9; root.add(mesh); return { mesh, m, mid: spot((FOREST[0] + FOREST[1]) / 2, 0) };
  })();

  // ---- fireflies where the water is, and under the trees at the foot of the forest
  const flies = (() => {
    const pos = [], seed = [], corner = [], idx = [], put1 = (x, y, z) => { const o = pos.length / 3, own = [rnd(), rnd(), rnd(), x * 0.09 + rnd() * 0.8]; for (const c of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { pos.push(x, y, z); seed.push(...own); corner.push(...c); } idx.push(o, o + 1, o + 2, o, o + 2, o + 3); };
    for (let k = 0, n = Math.round(1300 * Math.min(1.2, share)); k < n; k++) { const kind = k % 4; let u, l; if (kind === 0) { const p = spot(3897 + rnd() * 330, 14 + rnd() * 22); if (lakeAt(p.x, p.z) < 3) put1(p.x, p.y + 0.4 + rnd() * 1.8, p.z); continue; } u = kind === 1 ? 4884 + rnd() * 130 : 5434 + rnd() * 270; l = (rnd() < 0.5 ? -1 : 1) * (6 + rnd() ** 1.5 * 20); const p = spot(u, l); put1(p.x, Math.max(p.y, p.road - 3) + 0.4 + rnd() * 2.6, p.z); }
    const g = keep(new THREE.BufferGeometry()); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aSeed', new THREE.Float32BufferAttribute(seed, 4)); g.setAttribute('aCorner', new THREE.Float32BufferAttribute(corner, 2)); g.setIndex(idx);
    const mesh = new THREE.Mesh(g, keep(new THREE.ShaderMaterial({ name: 'fireflies', vertexShader: FLY_VERT, fragmentShader: FLY_FRAG, uniforms: { uLifeTime: time }, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor }))); mesh.frustumCulled = false; mesh.renderOrder = 10; root.add(mesh); return mesh;
  })();

  // ---- deer in the early morning and at dusk; they lift their heads and run when a car comes
  const herd = [], shapes = [(s) => deer(s, true), (s) => deer(s, false), (s) => deer(s, false, true)], deerMesh = shapes.map((fn) => { const s = new Steel(); fn(s); const mesh = new THREE.InstancedMesh(keep(geometryOf(s)), mat, 14); mesh.frustumCulled = false; mesh.castShadow = cast; mesh.receiveShadow = true; mesh.renderOrder = -2; mesh.count = 0; mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); root.add(mesh); return mesh; });
  for (const [u, l] of [[2780, 24], [2786, 29], [2795, 25], [3346, -22], [3355, -27], [4207, 17], [4216, 14], [4519, 13], [4528, 17], [4537, 12], [4547, -14], [5589, 9.5], [5596, 12.5]]) { const p = spot(u, l); herd.push({ x: p.x, z: p.z, y: p.y, x0: p.x, z0: p.z, yaw: rnd() * 6.28, stag: herd.length % 4 === 1, wait: rnd() * 6, up: false, run: 0, size: 0.92 + rnd() * 0.2, way: [Math.sin(p.yaw + (l > 0 ? Math.PI / 2 : -Math.PI / 2)), Math.cos(p.yaw + (l > 0 ? Math.PI / 2 : -Math.PI / 2))] }); }
  const early = () => (day.hour > 4.4 && day.hour < 9.2) || (day.hour > 17.4 && day.hour < 20.4);
  function deerStep(dt, f) {
    const n = [0, 0, 0]; for (const o of herd) {
      const dx = o.x - f.x, dz = o.z - f.z, d = Math.sqrt(dx * dx + dz * dz); if (d > 260) { o.x = o.x0; o.z = o.z0; o.run = 0; o.here = early() && !(mood.rain > 0.5); continue; } if (!o.here) continue;
      o.wait -= dt; if (d < 55) { o.up = true; o.wait = 3; } else if (o.wait < 0) { o.up = !o.up; o.wait = 2 + 7 * Math.random(); } if (d < 27 && !o.run) o.run = 0.01;
      let hop = 0; if (o.run) { o.run += dt; const v = o.run < 7 ? 9.5 : 0; o.x += o.way[0] * v * dt; o.z += o.way[1] * v * dt; if (v) { const y = land.heightAt(o.x, o.z); if (Math.abs(y - o.y) > 9 || lakeAt(o.x, o.z) > -2) o.run = 9; else o.y += (y - o.y) * Math.min(1, dt * 9); hop = Math.abs(Math.sin(o.run * 5.2)) * 0.62; o.yaw = Math.atan2(o.way[0], o.way[1]); o.up = true; } }
      const k = o.up ? (o.stag ? 2 : 1) : 0; m4.compose(v3.set(o.x, o.y + hop, o.z), turn.setFromAxisAngle(Y, o.yaw), size.setScalar(o.size)).toArray(deerMesh[k].instanceMatrix.array, n[k]++ * 16);
    }
    deerMesh.forEach((m, k) => { m.count = n[k]; m.visible = n[k] > 0; if (n[k]) m.instanceMatrix.needsUpdate = true; });
  }

  // ---- small birds sit in the grass and fly up before the car
  const BIRDS = 16, flap = { value: 0 }, birdMat = keep(matteMaterial({ color: '#ffffff', side: THREE.DoubleSide }, (s) => { s.uniforms.uLifeTime = time; s.uniforms.uFlap = flap; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uLifeTime, uFlap;').replace('#include <begin_vertex>', `#include <begin_vertex>
    { float ph = uLifeTime * 26.0 + instanceMatrix[3].x * 2.1, span = abs(position.x), hand = max(span - 0.22, 0.0); transformed.y += uFlap * (span * (0.16 + 0.85 * sin(ph)) + hand * 0.8 * sin(ph - 1.1)); transformed.x *= mix(0.3, 1.0 - 0.18 * abs(sin(ph)), uFlap); }`); }, 'meadow-bird'));
  const birds = new THREE.InstancedMesh(keep(birdGeometry()), birdMat, BIRDS), roosts = [[2850, 11], [2985, -9], [3294, 9], [3794, 9], [3989, -9], [4264, 9], [4494, -9]].map(([u, l]) => spot(u, l)), wing = Array.from({ length: BIRDS }, () => ({ a: rnd() * 6.283, r: rnd() ** 0.6 * 4.5, late: rnd() * 0.5, up: 0.45 + rnd() * 0.5, side: (rnd() - 0.5) * 1.3 })), flock = { spot: null, t: 0, x: 0, z: 0 };
  birds.frustumCulled = false; birds.instanceMatrix.setUsage(THREE.DynamicDrawUsage); for (let i = 0; i < BIRDS; i++) birds.setColorAt(i, new THREE.Color(0.07, 0.06, 0.05).multiplyScalar(0.7 + rnd())); birds.visible = false; root.add(birds);
  function birdStep(dt, f) {
    if (!flock.t) { let best = null, b = 190 ** 2; for (const r of roosts) { const d = (r.x - f.x) ** 2 + (r.z - f.z) ** 2; if (d < b && r !== flock.last) { b = d; best = r; } } if (best !== flock.spot) { flock.spot = best; flock.fresh = true; } if (best && b < 30 ** 2) { flock.t = 0.001; const d = Math.sqrt(b) || 1; flock.x = (best.x - f.x) / d; flock.z = (best.z - f.z) / d; } }
    birds.visible = !!flock.spot && day.hour > 4.8 && day.hour < 19.5 && !(mood.rain > 0.4); if (!birds.visible) { if (flock.t > 0) flock.t = 0; return; } if (flock.t) flock.t += dt; else if (!flock.fresh) return; flock.fresh = false;
    const o = flock.spot, t = flock.t; flap.value = t ? 1 : 0; for (let i = 0; i < BIRDS; i++) { const w = wing[i], s = Math.max(0, t - w.late), go = 9 * s + 0.8 * s * s, dx = flock.x + flock.z * w.side * 0.7, dz = flock.z - flock.x * w.side * 0.7; m4.compose(v3.set(o.x + Math.cos(w.a) * w.r + dx * go * 0.75, o.y + 0.1 + go * w.up * 0.62 + 0.5 * Math.sin(s * 3 + w.a) * Math.min(1, s), o.z + Math.sin(w.a) * w.r + dz * go * 0.75), turn.setFromAxisAngle(Y, t ? Math.atan2(dx, dz) : w.a * 3), size.setScalar(0.42)).toArray(birds.instanceMatrix.array, i * 16); }
    birds.instanceMatrix.needsUpdate = true; if (t > 7) { flock.t = 0; flock.last = o; flock.spot = null; birds.visible = false; }
  }

  const centre = spot(4149, 0); let close = true;
  return {
    root, mat, geometryOf, glows, parked: life.parked, /** Whether any of it may be seen from here. */ near: () => close,
    /** The light has changed (day.js). */
    follow() {
      lake.follow(); flow.follow(mood); const sun = beams.m.uniforms, k = smooth(0.12, 0.32, mood.sunDir.y) * (1 - Math.min(1, (mood.rain ?? 0) * 2)) * (day.hour > 5 && day.hour < 18.6 ? 1 : 0); sun.uSun.value.copy(mood.sunDir); sun.uLight.value.set(mood.sunColor).multiplyScalar(mood.sunIntensity * 0.026 * k); beams.on = k > 0.01;
    },
    update(dt, focus) {
      const dx = centre.x - focus.x, dz = centre.z - focus.z, d = Math.sqrt(dx * dx + dz * dz); close = d < reach(2100, focus.y) * 0.8 + 900; if (!close) return;
      if (dt > 0) { time.value = (time.value + dt) % 3600; flow.update(dt); }
      for (let i = 0; i < pieces.length; i++) { const o = pieces[i], x = o.x - focus.x, z = o.z - focus.z, far = reach(o.far, focus.y); o.mesh.visible = x * x + z * z < far * far; } for (let i = 0; i < fields.length; i++) fields[i].update(focus);
      const wet = Math.min(1, mood.rain ?? 0); if (Math.abs(wet - much) > 0.02) { much += Math.sign(wet - much) * Math.min(Math.abs(wet - much), dt * 0.05); const c = falls.userData.curtain; c.scale.z = 1 + 0.75 * much; c.updateMatrix(); c.matrixWorld.copy(c.matrix); }
      const b = beams.mid, bx = b.x - focus.x, bz = b.z - focus.z; beams.mesh.visible = beams.on && bx * bx + bz * bz < 520 ** 2; flies.visible = d < 1500 && (day.hour > 19.3 || day.hour < 3.6) && !(mood.rain > 0.05);
      life.update(dt, focus); if (d < 1700) { deerStep(dt, focus); birdStep(dt, focus); } else birds.visible = false;
    },
    dispose() { root.removeFromParent(); lake.dispose(); life.dispose(); for (const o of fields) o.dispose(); for (const m of deerMesh) m.dispose(); birds.dispose(); for (const t of trash) t.dispose(); },
  };
}

export function boulder(pos, col, idx, x, y, z, r, g) {
  const o = pos.length / 3, R = 6, Q = 9; for (let j = 0; j <= R; j++) for (let i = 0; i < Q; i++) { const t = j / R * Math.PI, a = i / Q * 6.283, k = r * (0.8 + 0.45 * noise2(x + Math.cos(a) * 1.7 + j * 0.6, z + Math.sin(a) * 1.7, 0, 411)); pos.push(x + Math.sin(t) * Math.cos(a) * k, y - Math.cos(t) * k * 0.72, z + Math.sin(t) * Math.sin(a) * k); col.push(g, g, g * 0.95); }
  for (let j = 0; j < R; j++) for (let i = 0; i < Q; i++) { const a = o + j * Q + i, b = o + j * Q + (i + 1) % Q; idx.push(a, a + Q, b, b, a + Q, b + Q); }
}
export function rockGeometry(pos, col, idx) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals(); g.computeBoundingSphere(); return g; }
/** Stems with one blossom each, about 0.4 m high. aPart: 0 green, 1 petal, 2 heart. */
export function flowerGeometry() {
  const rnd = seeded(19), pos = [], nrm = [], part = [], idx = []; for (let k = 0; k < 8; k++) {
    const a = rnd() * 6.283, r = 0.08 + rnd() * 0.42, x = Math.cos(a) * r, z = Math.sin(a) * r, h = 0.24 + rnd() * 0.26, tx = x + (rnd() - 0.5) * 0.14, tz = z + (rnd() - 0.5) * 0.14, w = 0.011, c = Math.cos(a), s = Math.sin(a); let o = pos.length / 3;
    for (const [px, py, pz] of [[x - w * s, -0.04, z + w * c], [x + w * s, -0.04, z - w * c], [tx + w * s, h, tz - w * c], [tx - w * s, h, tz + w * c]]) { pos.push(px, py, pz); nrm.push(0, 1, 0); part.push(0); } idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
    o = pos.length / 3; const R = 0.07 + rnd() * 0.045, lx = (rnd() - 0.5) * 0.9, lz = (rnd() - 0.5) * 0.9; pos.push(tx, h - 0.012, tz); nrm.push(0, 1, 0); part.push(2); for (let i = 0; i < 10; i++) { const t = i / 10 * 6.283, q = i % 2 ? R : R * 0.45, dx = Math.cos(t) * q, dz = Math.sin(t) * q; pos.push(tx + dx, h + 0.018 + dx * lx + dz * lz, tz + dz); nrm.push(dx * 3, 1, dz * 3); part.push(1); } for (let i = 0; i < 10; i++) idx.push(o, o + 1 + (i + 1) % 10, o + 1 + i);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3)); g.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 1)); g.setIndex(idx); return g;
}
export function flowerMaterial() {
  return matteMaterial({ side: THREE.DoubleSide }, (s) => {
    s.uniforms.uWindTime = wind.time; s.uniforms.uWind = wind.strength; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aPart; varying float vPart; uniform float uWindTime, uWind;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPart = aPart; transformed.xz += position.y * (0.06 + 0.3 * uWind) * vec2(sin(uWindTime * 1.9 + instanceMatrix[3].x * 0.6), cos(uWindTime * 1.6 + instanceMatrix[3].z * 0.7));');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vPart;').replace('#include <color_fragment>', 'diffuseColor.rgb = vPart < 0.5 ? vec3(0.05, 0.095, 0.025) : mix(vColor, vec3(0.6, 0.36, 0.03), smoothstep(1.45, 1.6, vPart));').replace('#include <normal_fragment_begin>', 'vec3 normal = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz), nonPerturbedNormal = normal;');
  }, 'meadow-flower');
}
