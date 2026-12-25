// The named places of the pass (js/world/places.js): what stands where, that it is clear of the road, and that the water
// only moves with the clock.
import './helpers/three.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { TRACK_DEFS } from '../js/track/trackDefs.js';
import { buildTrack } from '../js/track/buildTrack.js';

// A 2D canvas that accepts every drawing call.
const ctx = new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : ctx), set: () => true, apply: () => ctx });
globalThis.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) };

const THREE = await import('three');
const { planPlaces, createPlaces, footprint, keepFree } = await import('../js/world/places.js');
const { planForest } = await import('../js/world/forest.js');
const { conditionsMood } = await import('../js/world/moods.js');

const track = buildTrack(TRACK_DEFS.find((d) => d.id === 'kurogane-pass'));
const plan = planPlaces(track, track.heightAt), of = (kind) => plan.filter((it) => it.kind === kind);

test('places: every kind stands at its corner', () => {
  const where = { lantern: [334], gate: [561, 4537], steps: [561, 4537], shrine: [561, 4537], bellTower: [880], waterfall: [1659], creek: [1659], ropeBridge: [3578], teaHouse: [4001], paperLantern: [4428], house: [4428, 4757], terrace: [4634] };
  for (const [kind, corners] of Object.entries(where)) for (const d of corners) {
    const p = track.pointAt(d), gap = Math.min(...of(kind).map((it) => Math.hypot(it.x - p.x, it.z - p.z)));
    assert.ok(gap < 60, `${kind} is ${gap.toFixed(0)} m from ${d}`);
  }
  assert.ok(of('lantern').filter((it) => it.dist >= 295 && it.dist <= 765 && it.group === 'lanterns').length >= 14, 'pairs of lanterns along the cedar road');
  assert.ok(of('house').length >= 10 && of('terrace').length >= 12 && of('paperLantern').length >= 10, `${of('house').length} houses, ${of('terrace').length} fields, ${of('paperLantern').length} strings`);
  for (const it of plan) for (const key of ['x', 'y', 'z', 'yaw', 'scale', 'r']) assert.ok(Number.isFinite(it[key]), `${it.kind} ${key}`);
});

/** Does the line a-b cross the wall? */
const crosses = (ax, az, bx, bz, w) => {
  const side = (px, pz, qx, qz, x, z) => (qx - px) * (z - pz) - (qz - pz) * (x - px);
  return side(ax, az, bx, bz, w.x1, w.z1) * side(ax, az, bx, bz, w.x2, w.z2) <= 0 && side(w.x1, w.z1, w.x2, w.z2, ax, az) * side(w.x1, w.z1, w.x2, w.z2, bx, bz) <= 0;
};

test('places: every footprint lies behind the walls and off every road part', () => {
  const bad = new Set();
  for (const it of plan) for (const c of footprint(it)) for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI * 2, x = c.x + Math.sin(a) * c.r, z = c.z + Math.cos(a) * c.r;
    // Every road part near the point, not only the nearest one.
    for (const p of track.points) {
      const d = Math.hypot(x - p.x, z - p.z);
      if (d > 14) continue;
      if (d < p.width / 2 + 0.5) bad.add(`${it.kind} at ${it.dist.toFixed(0)} on the road (${d.toFixed(1)} m)`);
      else if (d < p.width / 2 + 5 && !track.wallsNear(x, z, 16, []).some((w) => crosses(x, z, p.x, p.z, w))) bad.add(`${it.kind} at ${it.dist.toFixed(0)} in front of the wall (${d.toFixed(1)} m)`);
    }
  }
  assert.deepEqual([...bad], []);
});

test('places: the run-out after the finish stays clear', () => {
  const e = track.entrance;
  for (const it of plan) for (const c of footprint(it)) {
    const gap = Math.hypot(Math.max(e.minX - c.x, 0, c.x - e.maxX), Math.max(e.minZ - c.z, 0, c.z - e.maxZ)) - c.r;
    assert.ok(gap > 13.9, `${it.kind} ${gap.toFixed(1)} m from the run-out`);
  }
});

test('places: buildings stand on the ground and do not run into each other', () => {
  const big = plan.filter((it) => ['shrine', 'bellTower', 'teaHouse', 'house', 'terrace', 'waterfall', 'paperLantern'].includes(it.kind));
  for (const a of big) for (const b of big) if (a !== b && !(a.kind === 'terrace' && b.kind === 'terrace')) {
    for (const p of footprint(a)) for (const q of footprint(b)) assert.ok(Math.hypot(p.x - q.x, p.z - q.z) > (p.r + q.r) * 0.72, `${a.kind} ${a.dist.toFixed(0)} touches ${b.kind} ${b.dist.toFixed(0)}`);
  }
  for (const it of plan) if (['shrine', 'bellTower', 'teaHouse', 'house'].includes(it.kind)) {
    const h = footprint(it).map((c) => track.heightAt(c.x, c.z));
    assert.ok(it.y > Math.min(...h) - 0.1, `${it.kind} ${it.dist} is sunk`);
    assert.ok(track.heightAt(it.x, it.z) < it.y + 0.5, `${it.kind} ${it.dist}: the ground rises ${(track.heightAt(it.x, it.z) - it.y).toFixed(1)} m into it`);
  }
});

test('places: the plan is the same on every run', () => assert.deepEqual(planPlaces(track, track.heightAt), plan));

test('places: the forest leaves them free', () => {
  const trees = planForest(track, 'medium', track.heightAt, keepFree(track, plan)), all = plan.flatMap(footprint);
  assert.ok(trees.length > 3500, `${trees.length} trees`);
  for (const t of trees) for (const c of all) assert.ok(Math.hypot(t.x - c.x, t.z - c.z) > c.r, `tree in a footprint at ${t.x.toFixed(0)}, ${t.z.toFixed(0)}`);
});

test('places: paper lanterns hang well above the road', () => {
  for (const it of of('paperLantern')) assert.ok(it.y - track.heightAt(it.x, it.z) >= 5.5, `${(it.y - track.heightAt(it.x, it.z)).toFixed(2)} m`);
});

for (const [time, weather, quality] of [['noon', 'clear', 'medium'], ['night', 'clear', 'low']]) test(`places: built at ${time}, ${quality}: solid shapes, nothing low over the road, water stops with the clock`, () => {
  const scene = new THREE.Scene(), places = createPlaces(scene, track, { heightAt: track.heightAt }, quality, conditionsMood(time, weather));
  const low = new Map(), proj = {};
  scene.traverse((o) => {
    if (!o.isMesh) return;
    const p = o.geometry.attributes.position.array;
    for (let i = 0; i < p.length; i++) if (!Number.isFinite(p[i])) assert.fail(`${o.parent.name}: a vertex is not a number`);
    if (o.material.transparent || o.material.name) return;
    for (let i = 0; i < p.length; i += 3) {
      track.project(p[i], p[i + 2], undefined, proj); const r = track.points[proj.index];
      const gap = Math.hypot(p[i] - r.x, p[i + 2] - r.z) - r.width / 2;
      if (gap < 1.05 && p[i + 1] - track.heightAt(p[i], p[i + 2]) < 4.5) low.set(o.parent.name, Math.min(gap, low.get(o.parent.name) ?? 9));
    }
  });
  assert.deepEqual([...low], [], 'solid parts in front of the wall line');
  // The sound sits where the water is: a fall on one side of the road, a creek that starts beside it and runs away downhill.
  assert.deepEqual(places.water.map((w) => w.kind).sort(), ['creek', 'waterfall']);
  const side = {};
  for (const { kind, points } of places.water) {
    track.project(points[0].x, points[0].z, undefined, proj);
    side[kind] = Math.sign(proj.lateral);
    assert.ok(Math.abs(proj.dist - 1664) < 6 && Math.abs(proj.lateral) < 14, `${kind} at ${proj.dist.toFixed(0)} m, ${proj.lateral.toFixed(1)} m beside`);
    for (const p of points) assert.ok(Number.isFinite(p.x + p.y + p.z));
  }
  assert.equal(side.creek, -side.waterfall);
  const creek = places.water.find((w) => w.kind === 'creek').points;
  assert.ok(creek.length > 5 && creek[creek.length - 1].y < creek[0].y);
  places.update(0.5, { x: 0, y: 0, z: 0 });
  const t = places.waterTime;
  assert.ok(t > 0);
  places.update(0, { x: 0, y: 0, z: 0 });
  assert.equal(places.waterTime, t);
  places.dispose();
  assert.equal(scene.children.length, 0);
});
