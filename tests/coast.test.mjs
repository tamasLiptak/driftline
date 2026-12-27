// The country around the expressway: land that never lies over the road, sea, mountain, bridge, trees.
import './helpers/three.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { ALL_TRACKS } from '../js/track/trackDefs.js';
import { buildTrack } from '../js/track/buildTrack.js';
import { STATION, rimOf } from '../js/track/stations.js';
import { KINDS } from '../js/game/traffic.js';
import { conditionsMood } from '../js/world/moods.js';
import { TIERS, tierSettings } from '../js/world/quality.js';
const { SEA, createLand } = await import('../js/world/expressway/shore.js');
const { flank, PEAK } = await import('../js/world/expressway/mountain.js');
const { BRIDGE, createBridge } = await import('../js/world/expressway/bridge.js');
const { FAR_DEPTH, shoreMap } = await import('../js/world/expressway/sea.js');
const { seaAir } = await import('../js/world/expressway/look.js');

const def = ALL_TRACKS.find((d) => d.dams), track = buildTrack(def), land = createLand(track), L = track.length;

test('the land stays below both carriageways and the fuel stations', () => {
  for (let d = 0; d < L; d += 16) {
    const p = track.pointAt(d, {});
    for (const l of [-29, -20, -11, -4, 4, 9.3]) assert.ok(land.heightAt(p.x + p.nx * l, p.z + p.nz * l) < p.y - 0.5, `land over the road at ${d}, ${l}`);
  }
  for (const s of track.stations) for (let u = -STATION.long + 5; u < STATION.long - 5; u += 9) for (const k of [0.2, 0.6, 0.98]) {
    const p = track.pointAt((s.at + u + L) % L, {}), l = 10 + (rimOf(u, 1) - 10) * k, x = p.x + p.nx * l, z = p.z + p.nz * l;
    assert.ok(land.heightAt(x, z) < track.heightAt(x, z) - 0.3, `${s.name}: land over the yard at ${u}, ${l}`);
  }
});

test('the coast road lies on its dam with the sea in view, the bridge stands over water', () => {
  for (let d = 0; d < 1300; d += 50) { const p = track.pointAt(d, {}); assert.ok(land.onDam(d) && p.y - land.heightAt(p.x, p.z) < 1.4, `gap under the road at ${d}`); }
  let seen = 0; for (let d = 0; d < 1300; d += 50) { const p = track.pointAt(d, {}); if (land.inland(p.x + p.nx * 170, p.z + p.nz * 170) < 0) seen++; }
  assert.ok(seen > 20, `sea beside the road at ${seen} of 26 places`);
  for (const d of [1700, 1900, 2100, 2300]) { const p = track.pointAt(d, {}); assert.ok(!land.onDam(d) && land.heightAt(p.x, p.z) < SEA, `no water under the bridge at ${d}`); }
});

test('the mountain is as steep and as wide as the real thing, and ends before the bay', () => {
  const mean = (r) => { let s = 0; for (let i = 0; i < 48; i++) s += flank(r, (i / 48) * 2 * Math.PI); return s / 48; };
  assert.ok(Math.abs(mean(PEAK.crater) - PEAK.high) < 0.25);
  const slope = (a, b) => Math.atan((mean(a) - mean(b)) / (b - a)) * 180 / Math.PI;
  assert.ok(slope(0.6, 1.8) > 24 && slope(0.6, 1.8) < 38, `top ${slope(0.6, 1.8)} deg`);
  assert.ok(slope(6, 9) > 2 && slope(6, 9) < 13, `foot ${slope(6, 9)} deg`);
  for (let r = 1; r < 18; r += 0.5) assert.ok(mean(r + 0.5) <= mean(r) + 1e-6);
  assert.equal(mean(18), 0);
  assert.ok(track.points.every((p) => Math.hypot(p.x - PEAK.x, p.z - PEAK.z) > 18500), 'its depth is held at the far end: no part of it may come near the road');
});

test('far things are held in order: sky, mountain, sea, land', () => {
  assert.ok(0.99999 > FAR_DEPTH.mountain && FAR_DEPTH.mountain - 18 * 6e-7 > FAR_DEPTH.sea && FAR_DEPTH.sea > FAR_DEPTH.land);
});

test('the shore map tells land from sea', () => {
  const m = shoreMap(land.inland, 40);
  assert.ok(m, 'made'); (m.texture ?? m).dispose?.();
});

test('the bridge: nothing hangs into either carriageway, towers and lamps are there, all is freed', () => {
  const group = new THREE.Group(), b = createBridge(group, track, { value: 1 }, { value: 0 }), v = new THREE.Vector3(), at = {}, tall = Math.max(...Object.values(KINDS).map((k) => k.height));
  let top = 0;
  for (const m of b.root.children) if (m.isMesh) {
    const P = m.geometry.attributes.position;
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i); top = Math.max(top, v.y);
      const p = track.project(v.x, v.z, undefined, at); if (p.dist < BRIDGE.from - 5 || p.dist > BRIDGE.to + 5) continue;
      const over = v.y - track.pointAt(p.dist, {}).y;
      if (over > -0.6 && over < tall + 0.9) assert.ok(p.lateral > 9.4 || p.lateral < -29.2, `steel in the road at ${p.dist}, ${p.lateral}, ${over}`);
    }
  }
  assert.ok(top > 130 && b.glows.length > 45);
  b.update(); b.dispose();
  assert.equal(group.children.length, 0);
});

test('the air is clearer than elsewhere in dry weather, and rain still closes it', () => {
  const dry = conditionsMood('dusk', 'clear'), wet = conditionsMood('dusk', 'storm');
  assert.ok(seaAir(dry).fog.far > dry.fog.far * 1.8);
  assert.ok(seaAir(wet).fog.far <= wet.fog.far * 1.05 && seaAir(wet).clear < 0.05);
  assert.equal(conditionsMood('dusk', 'clear').fog.far, dry.fog.far, 'the mood itself stays');
});

test('every graphics tier has its coast, richer from tier to tier', () => {
  const list = TIERS.map((t) => tierSettings(t).expressway);
  for (let i = 1; i < list.length; i++) assert.ok(list[i].trees > list[i - 1].trees && list[i].ground > list[i - 1].ground && list[i].blocks > list[i - 1].blocks);
});

test('the mountains stay away from the roads, stand high behind the summit, and no place of them lies in a hole', () => {
  const at = {}; for (const r of track.routes) for (let u = 0; u < r.length; u += 40) { track.pointAt(r.base + u, at); for (const l of [-9, 0, 9]) assert.equal(land.alp(at.x + at.nx * l, at.z + at.nz * l), 0); }
  let top = 0; for (let x = -1500; x < 2000; x += 40) for (let z = 3000; z < 4000; z += 40) { const h = land.heightAt(x, z); assert.ok(Number.isFinite(h) && h > -20 && h < 1400); top = Math.max(top, h); } assert.ok(top > 950, `${top}`);
  const { grid } = land.range; for (let k = 0; k < grid.h.length; k++) assert.ok(Number.isFinite(grid.h[k]));
  // The sun comes late to a gully and early to a crest; every place has its hours in order.
  for (let x = -1500; x < 2000; x += 130) for (let z = 3000; z < 3900; z += 90) { const [a, b] = land.range.sun(x, z); assert.ok(a <= b && a >= 4 && b <= 20, `${a} ${b}`); }
});
