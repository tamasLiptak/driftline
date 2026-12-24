// Road state of a track: dry answers as before, damp and wet road, fixed puddles; and every reader of
// surface names knows the two new ones.
import './helpers/three.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ALL_TRACKS } from '../js/track/trackDefs.js';
import { buildTrack } from '../js/track/buildTrack.js';
import { SURFACES } from '../js/physics/specs.js';
import { packFrame, applyFrame, FRAME_SIZE } from '../js/physics/frame.js';
import { createCar } from '../js/physics/state.js';
import { CAR_SPECS } from '../js/physics/specs.js';

const { isPaved } = await import('../js/world/road.js');

const tracks = new Map(ALL_TRACKS.map((d) => [d.id, buildTrack(d)]));

/** Samples across and along the road and its verges. */
function samples(t) {
  const out = [];
  for (let s = 0; s < t.length; s += t.length / 400) {
    const p = t.pointAt(s);
    for (let k = -5; k <= 5; k++) {
      const off = (k / 5) * (p.width / 2 + 6);
      out.push([p.x + p.nx * off, p.z + p.nz * off]);
    }
  }
  return out;
}

test('track road: a dry road answers exactly as a fresh build, also after a wet run', () => {
  for (const def of ALL_TRACKS) {
    const t = tracks.get(def.id), fresh = buildTrack(def), pts = samples(t);
    const before = pts.map(([x, z]) => fresh.surfaceAt(x, z));
    assert.equal(t.road, 'dry');
    t.setRoad('wet', true);
    t.setRoad('dry', false);
    assert.deepEqual(pts.map(([x, z]) => t.surfaceAt(x, z)), before, def.id);
    assert.ok(!before.includes('damp') && !before.includes('puddle'));
  }
});

test('track road: damp and wet road, the wet bend stays wet, curbs get wet', () => {
  for (const def of ALL_TRACKS) {
    const t = tracks.get(def.id);
    const i = t.points.findIndex((p) => p.surface === 'asphalt' && !p.curbLeft);
    const p = t.points[i];
    t.setRoad('damp', false);
    assert.equal(t.surfaceAt(p.x, p.z), 'damp', def.id);
    t.setRoad('wet', false);
    assert.equal(t.surfaceAt(p.x, p.z), 'wet', def.id);
    const c = t.points.find((q) => q.curbLeft);
    if (c) {
      const off = c.width / 2 + t.curbWidth / 2;
      const x = c.x + c.nx * off, z = c.z + c.nz * off;
      t.setRoad('damp', false);
      assert.equal(t.surfaceAt(x, z), 'curb', `${def.id} damp curb`);
      t.setRoad('wet', false);
      assert.equal(t.surfaceAt(x, z), 'wet', `${def.id} wet curb`);
    }
    const bend = t.points.find((q) => q.surface === 'wet');
    if (bend) for (const road of ['dry', 'damp', 'wet']) {
      t.setRoad(road, false);
      assert.equal(t.surfaceAt(bend.x, bend.z), 'wet', `${def.id} bend ${road}`);
    }
    t.setRoad('dry', false);
  }
});

test('track road: puddles are fixed, on the road, apart, away from start, finish and pad', () => {
  for (const def of ALL_TRACKS) {
    const t = tracks.get(def.id), again = buildTrack(def);
    assert.deepEqual(again.puddles, t.puddles, def.id);
    assert.ok(t.puddles.length >= 4 && t.puddles.length <= 8, `${def.id}: ${t.puddles.length}`);
    const along = (a, b) => { const d = Math.abs(a - b); return t.closed ? Math.min(d, t.length - d) : d; };
    for (const [k, q] of t.puddles.entries()) {
      assert.ok(q.r >= 1.5 && q.r <= 4, `${def.id} radius ${q.r}`);
      const p = t.pointAt(q.dist);
      const lateral = Math.abs((q.x - p.x) * p.nx + (q.z - p.z) * p.nz);
      assert.ok(lateral + q.r <= p.width / 2, `${def.id} puddle ${k} leaves the road`);
      assert.ok(along(q.dist, t.startDist) >= 25, `${def.id} puddle ${k} near the start`);
      if (!t.closed) assert.ok(q.dist >= t.startDist + 25 && t.length - q.dist >= 25, `${def.id} puddle ${k} near an end`);
      for (const r of [t.pad, t.entrance]) if (r) {
        const dx = Math.max(r.minX - q.x, 0, q.x - r.maxX), dz = Math.max(r.minZ - q.z, 0, q.z - r.maxZ);
        assert.ok(Math.hypot(dx, dz) >= 25, `${def.id} puddle ${k} near the pad`);
      }
      for (const o of t.puddles.slice(k + 1)) assert.ok(along(q.dist, o.dist) >= 40, `${def.id} puddles too close`);
      t.setRoad('wet', true);
      assert.equal(t.surfaceAt(q.x, q.z), 'puddle');
      t.setRoad('wet', false);
      assert.equal(t.surfaceAt(q.x, q.z), 'wet');
      t.setRoad('damp', true); // puddles only on a wet road
      assert.equal(t.surfaceAt(q.x, q.z), 'damp');
    }
    t.setRoad('dry', false);
  }
});

test('surfaces: damp between dry and wet, puddle below wet; all readers know them', async () => {
  assert.ok(SURFACES.damp.arcade < 1 && SURFACES.damp.arcade > SURFACES.wet.arcade);
  assert.ok(SURFACES.damp.sim < 1 && SURFACES.damp.sim > SURFACES.wet.sim);
  assert.ok(SURFACES.puddle.arcade < SURFACES.wet.arcade && SURFACES.puddle.sim < SURFACES.wet.sim);
  assert.ok(isPaved('damp') && isPaved('puddle'));
  const car = createCar(CAR_SPECS.kaido86, 'arcade', tracks.get('redline-circuit').spawn);
  car.wheels.forEach((w, i) => { w.surface = ['damp', 'puddle', 'wet', 'asphalt'][i]; w.grounded = true; });
  const f = packFrame(car, new Array(FRAME_SIZE)), back = createCar(CAR_SPECS.kaido86, 'arcade', tracks.get('redline-circuit').spawn);
  applyFrame(back, f);
  assert.deepEqual(back.wheels.map((w) => w.surface), ['damp', 'puddle', 'wet', 'asphalt']);
});
