// What stands above, beside and far behind the expressway: ways that cross it, villages, landmarks, the small things of the road.
import './helpers/three.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { ALL_TRACKS } from '../js/track/trackDefs.js';
import { buildTrack } from '../js/track/buildTrack.js';
import { junctions } from '../js/world/expressway/junctions.js';
import { STATION, rimOf } from '../js/track/stations.js';
import { KINDS } from '../js/game/traffic.js';
const { createLand } = await import('../js/world/expressway/shore.js');
const { waysPlan, wayAt } = await import('../js/world/expressway/waysPlan.js');
const { createWays } = await import('../js/world/expressway/ways.js');
const { villagePlan, createVillages, VILLAGES } = await import('../js/world/expressway/village.js');
const { createLandmarks, TURBINES } = await import('../js/world/expressway/landmarks.js');
const { createRoadDetail } = await import('../js/world/expressway/roadDetail.js');
const { cityPlan, TOWER } = await import('../js/world/expressway/cityPlan.js');
const { STREET } = await import('../js/world/expressway/streetLamps.js');

const def = ALL_TRACKS.find((d) => d.dams), track = buildTrack(def), land = createLand(track), ways = waysPlan(track), at = {}, tall = Math.max(...Object.values(KINDS).map((k) => k.height));
const noise = new THREE.DataTexture(new Uint8Array(4), 1, 1), o = { map: null, noise, lit: true, ground: -8 };
const paper = () => new Proxy({}, { get: (t, k) => (k in t ? t[k] : k === 'measureText' ? () => ({ width: 100 }) : k === 'createLinearGradient' ? () => ({ addColorStop() {} }) : () => {}), set: (t, k, v) => { t[k] = v; return true; } });
globalThis.document ??= { createElement: () => ({ width: 0, height: 0, getContext: paper }) };
/** Every corner of what is drawn: fn(world place, over the road, lateral, m along), only near the road. */
function corners(root, fn) {
  const v = new THREE.Vector3(), m = new THREE.Matrix4(); let n = 0; root.updateMatrixWorld(true);
  root.traverse((q) => { if (!q.isMesh) return; const P = q.geometry.attributes.position; for (let k = 0; k < (q.isInstancedMesh ? q.count : 1); k++) { if (q.isInstancedMesh) { q.getMatrixAt(k, m); m.premultiply(q.matrixWorld); } else m.copy(q.matrixWorld); for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(m); if (land.roadNear(v.x, v.z) > 45) continue; const p = track.project(v.x, v.z, undefined, at), d = p.dist, l = p.lateral; n++; fn(v, v.y - track.pointAt(d, {}).y, l, d); } } });
  return n;
}
const inRoad = (l, d = 0) => d > track.length ? Math.abs(l) < track.routeOf(d).half + 0.6 : (l < 9.2 && l > -9.2) || (l < -10.6 && l > -29);

test('ways cross high enough for every lorry and lamp, their piers stand beside the road', () => {
  for (const w of ways) { const over = w.points.filter((p) => p.lateral > -33 && p.lateral < 13); assert.ok(over.length, `${w.d} crosses`); for (const p of over) assert.ok(p.y - track.pointAt(p.dist, {}).y > STREET.high + 3, `${w.d}: ${p.y}`); for (let i = 1; i < w.points.length; i++) assert.ok(Math.abs(w.points[i].y - w.points[i - 1].y) < 0.75, `steep at ${w.d}, ${i}`); }
  const group = new THREE.Group(), r = createWays(group, ways, o);
  assert.ok(corners(r.root, (v, up, l, d) => { if (up > -0.5 && up < tall + 2) assert.ok(!inRoad(l, d), `way in the road at ${d.toFixed(0)}, ${l.toFixed(1)}, ${up.toFixed(1)}`); }) > 500);
  const p = track.pointAt(6500, {}); let trains = 0; for (let i = 0; i < 200; i++) { r.update(0.5, p); trains = Math.max(trains, r.root.children.find((c) => c.isInstancedMesh).count); for (const c of r.cars) assert.ok(Number.isFinite(c.x + c.y + c.z + c.yaw) && KINDS[c.kind]); }
  assert.ok(trains >= 6 && r.cars.length > 3); r.dispose(); assert.equal(group.children.length, 0);
});

test('wayAt runs along the whole way', () => { for (const w of ways) { const a = wayAt(w, 0, {}), b = wayAt(w, w.length, {}); assert.ok(Math.hypot(a.x - w.points[0].x, a.z - w.points[0].z) < 0.1 && Math.hypot(b.x - w.points.at(-1).x, b.z - w.points.at(-1).z) < 0.1); } });

test('no house of the city stands in a way or in the tower', () => {
  const plan = cityPlan(track, land, 300); assert.ok(plan.houses.length > 400);
  for (const h of plan.houses) { const c = Math.cos(h.yaw), s = Math.sin(h.yaw), inside = (x, z, room) => { const dx = x - h.x, dz = z - h.z; return Math.abs(dx * c - dz * s) < h.w / 2 + room && Math.abs(dx * s + dz * c) < h.deep / 2 + room; }; assert.ok(!inside(TOWER.x, TOWER.z, 25)); for (const w of ways) for (const p of w.points) assert.ok(!inside(p.x, p.z, w.wide / 2 - 0.5), `house in way ${w.d}`); }
});

test('the villages lie on the land beside the road, apart from each other', () => {
  const plan = villagePlan(track, land); for (let i = 0; i < VILLAGES.length; i++) assert.ok(plan.houses.filter((h) => h.site === i).length > 25, `village ${i}`);
  for (const h of plan.houses) { assert.ok(track.project(h.x, h.z, undefined, at).lateral < -38); assert.ok(land.inland(h.x, h.z) > 20 && Math.abs(h.y - land.heightAt(h.x, h.z)) < 4); assert.ok(plan.clear(h.x, h.z)); }
  const group = new THREE.Group(), v = createVillages(group, plan, o); corners(v.root, (p, up, l, d) => assert.ok(!inRoad(l, d), `village in the road at ${d}`)); v.update({ x: 0, z: 0 }); v.dispose(); assert.equal(group.children.length, 0);
});

test('wind turbines stand in the water, the wheel and the tower on land away from the road', () => {
  for (const [x, z] of TURBINES) assert.ok(land.inland(x, z) < -60, `${x}, ${z}`);
  const group = new THREE.Group(), m = createLandmarks(group, track, land, o); for (let i = 0; i < 40; i++) { m.update(1); } corners(m.root, (p, up, l, d) => assert.ok(!inRoad(l, d), `landmark in the road at ${d}`));
  assert.ok(land.roadNear(TOWER.x, TOWER.z) > 150); m.dispose(); assert.equal(group.children.length, 0);
});

test('the small things leave the road free and paint lies on it', () => {
  // Rubber posts may stand between the lines where two roads part, nowhere else.
  const gores = junctions(track), soft = (l, d) => (d > track.length && Math.abs(l) > track.routeOf(d).def.lanes * 1.75 + 0.25 && Math.min(d - track.routeOf(d).base, track.routeOf(d).base + track.routeOf(d).length - d) < 260) || gores.some((j) => { const m = (d - j.at) * j.way; return m > 6 && m < j.tip + 1 && l * j.side > j.road + 0.25 && l * j.side < j.ramp(d) - 0.25; });
  const group = new THREE.Group(), r = createRoadDetail(group, track, o); let paint = 0;
  corners(r.root, (v, up, l, d) => { if (up > 0.04 && up < 1.1 && soft(l, d)) return; if (inRoad(l, d) && up < tall + 1.5) { paint++; assert.ok(Math.abs(v.y - track.heightAt(v.x, v.z)) < 0.05, `at ${d.toFixed(0)}, ${l.toFixed(1)}: ${up.toFixed(2)}`); } else if (l > 0 && up > 0.3) for (const s of track.stations) assert.ok(Math.abs(d - s.at) > STATION.long - 1 || l < 9.7 || l + s.shift < rimOf(d - s.at, -1) + 0.1, `thing in the yard of ${s.name} at ${(d - s.at).toFixed(1)}, ${l.toFixed(1)}, ${up.toFixed(1)} up`); });
  assert.ok(paint > 3000); r.update({ x: 0, z: 0 }); r.dispose(); assert.equal(group.children.length, 0);
});
