// The city between the two tunnels: high-rises close beside the road on both sides, streets with lamps and cars below it, the town
// behind them. Where they stand: cityPlan.js; their shapes: houses.js; their fronts: fronts.js; the pictures: citySigns.js.
import * as THREE from 'three';
import { Steel } from '../port/build.js';
import { seeded } from '../noise.js';
import { cityPlan } from './cityPlan.js';
import { citySheet } from './citySigns.js';
import { FACE, cityMaterial } from './fronts.js';
import { buildHouse } from './houses.js';

const CELL = 260, NEAR = 620;    // m: pieces of the city, how far away their small parts show
const METAL = [0.28, 0.29, 0.3];

/**
 * @param {THREE.Group} group @param {object} track contract Track @param {object} land createLand()
 * @param {{ map, noise: THREE.Texture, mood: object, time: { value: number }, detail: { city: number, cast: boolean } }} o
 */
export function createCity(group, track, land, { map, noise, mood, time, detail }) {
  const plan = cityPlan(track, land, detail.city), root = new THREE.Group(), rnd = seeded(77), glows = [], pieces = [], cells = new Map(), geometries = [], lit = !!mood.lamps, night = (mood.sky.moon ?? 0) > 0;
  const sheet = citySheet(), on = { value: night ? 0.9 : lit ? 0.7 : 0 }, mat = cityMaterial({ map, noise, sheet, on, time, mood }), ground = plan.ground - 0.8;
  root.name = 'city'; group.add(root);
  const cell = (x, z) => { const k = `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`; if (!cells.has(k)) cells.set(k, { big: new Steel(), small: new Steel(), x: (Math.floor(x / CELL) + 0.5) * CELL, z: (Math.floor(z / CELL) + 0.5) * CELL }); return cells.get(k); };
  for (const o of plan.houses) {
    const c = cell(o.x, o.z), level = o.d === undefined ? 14 : track.pointAt(o.d, {}).y, n = Math.cos(o.yaw), s = Math.sin(o.yaw), at = (x, y, z) => ({ x: o.x + x * n + z * s, y, z: o.z - x * s + z * n });
    // Along a row x runs with the road, so z looks to its side: the road lies at -side.
    c.big.place(o.x, 0, o.z, o.yaw, () => c.small.place(o.x, 0, o.z, o.yaw, () => buildHouse(c.big, c.small, o, { ground, level, rnd, glows, place: at, fit: detail.fittings ?? 1 })));
  }
  for (const o of plan.streets) {
    const c = cell(o.x, o.z), y = plan.ground + 0.75, n = Math.cos(o.yaw), s = Math.sin(o.yaw), at = (x, z, up) => ({ x: o.x + x * n + z * s, y: y + up, z: o.z - x * s + z * n }), a = o.w / 2, b = o.deep / 2;
    c.big.place(o.x, y, o.z, o.yaw, (t) => t.quad([-a, 0, b], [a, 0, b], [a, 0, -b], [-a, 0, -b], [1, 1, 1], FACE.street, [b, 0, b, o.w, -b, o.w, -b, 0]));
    for (let x = -a + 8; x < a; x += 26) for (const e of [-1, 1]) { c.small.place(o.x, y, o.z, o.yaw, (t) => { t.tube([[x, 0, e * 6], [x, 6.6, e * 6], [x, 7, e * 4.6]], [0.09, 0.07, 0.05], METAL, 6, FACE.paint); t.box(x - 0.16, 6.95, e * 4.6 - 0.4, x + 0.16, 7.06, e * 4.6 + 0.4, [3.2, 2.5, 1.6], FACE.glow); }); if (lit) glows.push({ ...at(x, e * 4.6, 6.9), color: [1.0, 0.72, 0.42], size: 1.1 }); }
    if (lit) for (let x = -a + 5; x < a; x += 9 + rnd() * 16) { const e = rnd() < 0.5 ? 1 : -1, away = o.side * e > 0; for (const k of [-0.65, 0.65]) glows.push({ ...at(x, e * 2.4 + k, 0.7), color: away ? [0.9, 0.05, 0.03] : [1.1, 1.0, 0.85], size: away ? 0.4 : 0.6 }); }
  }
  for (const c of cells.values()) for (const [k, s] of [['big', c.big], ['small', c.small]]) {
    if (!s.idx.length) continue; const g = s.geometry(); geometries.push(g);
    const mesh = new THREE.Mesh(g, mat); mesh.name = `city ${k}`; mesh.renderOrder = -2; mesh.receiveShadow = true; mesh.castShadow = k === 'big' && detail.cast; root.add(mesh); if (k === 'small') pieces.push({ mesh, x: c.x, z: c.z });
  }
  return {
    root, glows, plan,
    update(focus) { for (const o of pieces) { const dx = o.x - focus.x, dz = o.z - focus.z; o.mesh.visible = dx * dx + dz * dz < NEAR * NEAR; } },
    dispose() { root.removeFromParent(); for (const g of geometries) g.dispose(); mat.dispose(); sheet.dispose(); },
  };
}
