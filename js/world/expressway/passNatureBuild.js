// The growth beside the road over the mountains and its two waterfalls on screen (passNature.js says what lies where): ferns, grass,
// flowers and fallen leaves behind the rail, boulders, the cliffs of the falls with their water and spray.
import * as THREE from 'three';
import { foliageMaterial } from '../foliage.js';
import { plantGeometry } from '../roadside.js';
import { rockMaterial } from '../ground.js';
import { scatter } from '../instances.js';
import { WaterSheets, createWater, ribbon, sprayGeometry } from '../water.js';
import { cascadeMaterial, curtain, mistMaterial, rockBowl } from './cascade.js';
import { foliageCell } from '../photos.js';
import { noise2, seeded, smooth } from '../noise.js';
import { boulder, flowerGeometry, flowerMaterial, rockGeometry } from './highlandBuild.js';
import { reach } from './shore.js';

const LEAN = 13;                 // m a cliff leans back from its pool to its lip
const PART = 260;                // m of road whose boulders are one mesh

/**
 * @param {THREE.Group} group @param {object} track contract Track @param {object} land createLand()
 * @param {{ under: Record<string, object[]>, stones: number[][] }} plan planNature()
 * @param {{ noise: THREE.Texture, mood: object, ground: THREE.Material, share?: number, cast?: boolean }} o ground: the material of the land (coast.js), so that the cliffs are of the same rock
 */
export function createPassNature(group, track, land, plan, { noise, mood, ground, share = 1, cast = false }) {
  const root = new THREE.Group(), trash = [], keep = (x) => { trash.push(x); return x; }, pieces = [], fields = []; root.name = 'pass nature'; group.add(root);
  if (!land.falls.length) return { root, follow() {}, update() {}, dispose() { root.removeFromParent(); } };
  const rock = keep(rockMaterial(noise)), leaf = keep(foliageMaterial({ leaf: [0.92, 1.0, 0.8], through: 0.6 })), petal = keep(flowerMaterial());
  const solid = (g, x, z, far, mat = rock) => { const mesh = new THREE.Mesh(keep(g), mat); mesh.receiveShadow = true; mesh.castShadow = cast; mesh.renderOrder = -2; root.add(mesh); pieces.push({ mesh, x, z, far }); };

  // ---- undergrowth
  {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), lie = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), n = new THREE.Vector3(), v = new THREE.Vector3(), s = new THREE.Vector3();
    const items = (list, tall, flat) => list.map((o) => {
      q.setFromAxisAngle(Y, o.yaw); if (flat && o.y !== undefined) { const h = land.heightAt(o.x, o.z); if (Math.abs(h - o.y) < 0.01) { lie.setFromUnitVectors(Y, n.set(h - land.heightAt(o.x + 1, o.z), 1, h - land.heightAt(o.x, o.z + 1)).normalize()); q.premultiply(lie); } }
      return { m: m.compose(v.set(o.x, o.y - (flat ? -0.03 : 0.04), o.z), q, s.set(o.k, o.k * tall, o.k)).clone(), color: new THREE.Color(...o.c) };
    });
    const put = (list, shapes, mat, hideAt, tall = 1, flat = false, cell = 105) => { const all = items(list, tall, flat); shapes.forEach((g, i) => { const mine = all.filter((_, k) => k % shapes.length === i); if (mine.length) fields.push(scatter(root, [{ geometry: keep(g), material: mat }], mine, { cell, cast: false, hideAt })); }); };
    const u = plan.under, clump = (cell, o) => plantGeometry(cell, o);
    put(u.grass, [clump('grass', { w: 1.25, h: 0.75, cards: 5, lean: 0.35, seed: 31 }), clump('grass', { w: 1.1, h: 0.55, cards: 6, out: 0.45, seed: 32 })], leaf, 90);
    put(u.fern, [clump('fern', { w: 1.5, h: 1.05, lean: 0.7, seed: 33 }), clump('fern', { w: 1.2, h: 0.8, cards: 4, lean: 0.9, seed: 34 })], leaf, 105);
    put(u.bush, [clump('bush', { w: 2.1, h: 1.5, cards: 6, lean: 0.25, out: 0.4, seed: 35 }), clump('bush', { w: 1.7, h: 1.2, cards: 6, lean: 0.35, out: 0.35, seed: 36 })], leaf, 150);
    put(u.plume, [clump('grass', { w: 1.1, h: 1.55, cards: 6, lean: 0.28, out: 0.2, seed: 37 })], leaf, 130);
    put(u.bloom, [flowerGeometry()], petal, 120); put(u.lily, [flowerGeometry()], petal, 120, 1.35);
    put(u.tuft, [clump('grass', { w: 1.9, h: 1.05, cards: 5, lean: 0.4, out: 0.5, seed: 40 })], leaf, 210, 1, false, 130); put(u.pine, [clump('bush', { w: 2.3, h: 1.25, cards: 6, lean: 0.5, out: 0.5, seed: 41 }), clump('bush', { w: 1.9, h: 1.0, cards: 5, lean: 0.6, out: 0.6, seed: 42 })], leaf, 300, 1, false, 170);
    put(u.leaf, [strewn(38), strewn(39)], leaf, 85, 1, true); put(u.straw, [strewn(43, 'bamboo'), strewn(44, 'bamboo')], leaf, 70, 1, true);
  }

  // ---- boulders
  {
    const parts = new Map(); for (const o of plan.stones) { const key = `${Math.floor(o[0] / PART)},${Math.floor(o[2] / PART)}`; if (!parts.has(key)) parts.set(key, []); parts.get(key).push(o); }
    for (const list of parts.values()) { const pos = [], col = [], idx = []; let x = 0, z = 0; for (const [a, b, c, r] of list) { boulder(pos, col, idx, a, b, c, r, 0.6 + 0.3 * Math.abs((a * 7.3) % 1)); x += a / list.length; z += c / list.length; } solid(rockGeometry(pos, col, idx), x, z, 420); }
  }

  // ---- the falls
  const flow = keep(createWater(mood)), sheet = keep(cascadeMaterial(flow)), mist = keep(mistMaterial(flow)), curtains = []; let much = 0;
  for (const f of land.falls) {
    const [wx, wz] = f.way, at = (a, b) => [f.x + wx * a - wz * b, f.z + wz * a + wx * b], H = f.lip - f.pool, big = H / 100, rnd = seeded(91);
    // Half a bowl of rock around the pool: steps, clefts, a notch where the water comes over.
    {
      const pos = [], col = [], idx = [];
      solid(rockBowl({ at, r: f.r, lean: LEAN, bottom: f.pool - 6, lip: f.lip, open: 2.0, water: 7.6 * big + 2, wings: { ...f.wings, ground: (x, z) => land.heightAt(x, z), under: (x, z) => (land.routeNear(x, z) < 17 ? track.pointAt(track.project(x, z).dist).y - 5 : Infinity) } }), f.x, f.z, 3200, ground);
      for (let k = 0; k < 40; k++) { const a = (rnd() * 2 - 1) * 2.9, r = f.r * (0.8 + rnd() * 0.45), [x, z] = at(Math.cos(a) * r, Math.sin(a) * r); boulder(pos, col, idx, x, f.pool - 0.5 + rnd() * 0.6, z, 0.8 + rnd() ** 2 * 3.6, 0.6 + rnd() * 0.25); }
      // Boulders along the stream.
      const line = dense(f.stream, 7); for (let i = 3; i < line.length - 2; i++) for (const e of [-1, 1]) if (rnd() < 0.8) { const [x, z] = line[i], [nx, nz] = line[i + 1], l = Math.hypot(nx - x, nz - z) || 1, o = e * (3.6 + rnd() * 5), px = x + (nz - z) / l * o, pz = z - (nx - x) / l * o; boulder(pos, col, idx, px, land.heightAt(px, pz) + 0.1, pz, 0.6 + rnd() ** 2 * 2.4, 0.6 + rnd() * 0.25); }
      solid(rockGeometry(pos, col, idx), f.x, f.z, 1100);
    }
    const w = new WaterSheets();
    const P = (a, b, y, o) => { const [x, z] = at(a, b); return { x, y, z, ...o }; };
    ribbon(w, [...dense(f.brook, 8).map(([x, z, y]) => ({ x, y: y - 0.12, z, w: 4.2, white: 0.4, speed: 2 })), P(f.r + LEAN + 3, 0, f.lip - 0.5, { w: 4.6, white: 0.7, speed: 4 })], 4);
    const fallen = curtain((b, k, out) => { const [x, z] = at(f.r + 1.2 + LEAN * (1 - k) - out, b); return [x, f.lip - 0.5 - H * k, z]; }, { high: H, wide: 7.6 * big, arms: [[5.6 * big + 1, 0.16, 2.0], [-6.4 * big - 1, 0.3, 1.7]] });
    const run = dense(f.stream, 6); ribbon(w, run.map(([x, z, y], i) => { const s = i * 6; return { x, y: y - 0.3, z, w: s < f.r * 1.2 ? 2 * Math.sqrt(Math.max(30, f.r * f.r - (s * 0.7) ** 2)) : 7.5, white: s < 14 ? 0.5 - 0.02 * s : 0.62 + 0.25 * noise2(i * 0.7, 1, 0, 573), speed: s < f.r ? 0.9 : 5 }; }), 6);
    const add = (g, m, order, range) => { const mesh = new THREE.Mesh(keep(g), m); mesh.renderOrder = order; root.add(mesh); pieces.push({ mesh, x: f.x, z: f.z, far: range }); return mesh; };
    add(w.geometry(), flow.water, 6, 1500); curtains.push(add(fallen, sheet, 7, 3200));
    const puff = (a, y, spread, rise, size) => { const [x, z] = at(a, 0); return { x, y: f.pool + y, z, spread, ax: 0.8, az: 1.5, rise, size }; };
    add(sprayGeometry([puff(f.r - 6, 0, 17, 10 * big, 8), puff(f.r - 9, 7, 22, 22 * big, 13), puff(f.r - 13, 3, 30, 16 * big, 17), puff(f.r - 6, H * 0.3, 12, 12, 9)], Math.round(20 + 26 * Math.min(1.2, share)), seeded(7)), mist, 8, 1400);
  }

  return {
    root,
    /** The light has changed (day.js). */
    follow() { flow.follow(mood); },
    update(dt, focus) {
      if (dt > 0) flow.update(dt);
      for (let i = 0; i < pieces.length; i++) { const o = pieces[i], x = o.x - focus.x, z = o.z - focus.z, far = o.far > 1000 ? reach(o.far, focus.y) : o.far; o.mesh.visible = x * x + z * z < far * far; }
      for (let i = 0; i < fields.length; i++) fields[i].update(focus);
    },
    dispose() { root.removeFromParent(); for (const o of fields) o.dispose(); for (const t of trash) t.dispose(); },
  };
}

/** A line of [x, z, y] with a place about every `step` m. */
function dense(line, step) {
  const out = []; for (let i = 0; i < line.length - 1; i++) { const a = line[i], b = line[i + 1], n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / step)); for (let k = 0; k < n; k++) out.push(a.map((v, j) => v + (b[j] - v) * k / n)); }
  out.push(line.at(-1)); return out;
}
/** Leaves that lie on the ground: small cards of maple leaves, almost flat. */
function strewn(seed, cell = 'maple') {
  const [u, v] = foliageCell(cell), rnd = seeded(seed), pos = [], nrm = [], uv = [], tree = [], idx = [];
  for (let k = 0; k < 24; k++) { const a = rnd() * 6.283, d = 0.1 + rnd() * 1.35, x = Math.cos(a) * d, z = Math.sin(a) * d, t = rnd() * 6.283, w = 0.05 + rnd() * 0.045, o = pos.length / 3, s = 0.2 + rnd() * 0.55, h = 0.2 + rnd() * 0.45; for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { pos.push(x + (Math.cos(t) * i - Math.sin(t) * j) * w, 0.008 + 0.012 * (j > 0) * rnd(), z + (Math.sin(t) * i + Math.cos(t) * j) * w); nrm.push(0, 1, 0); uv.push(u + (s + i * 0.055) / 4, v + (h + j * 0.055) / 2); tree.push(0, 1, 1); } idx.push(o, o + 2, o + 1, o, o + 3, o + 2); }
  const g = new THREE.BufferGeometry(); for (const [name, list, n] of [['position', pos, 3], ['normal', nrm, 3], ['uv', uv, 2], ['aTree', tree, 3]]) g.setAttribute(name, new THREE.Float32BufferAttribute(list, n)); g.setIndex(idx); return g;
}
