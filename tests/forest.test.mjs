// The planted forest of the pass (js/world/forest.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers/three.mjs';
import { TRACK_DEFS } from '../js/track/trackDefs.js';
import { buildTrack } from '../js/track/buildTrack.js';
const { planForest, plantTrees } = await import('../js/world/forest.js');
const { SHAPES, growTree } = await import('../js/world/trees.js');
const { planRoadside } = await import('../js/world/roadsidePlan.js');
const { inView } = await import('../js/world/passSections.js');

const track = buildTrack(TRACK_DEFS.find((d) => d.id === 'kurogane-pass'));
const trees = planForest(track, 'medium', track.heightAt);

test('forest: deterministic, more on higher tiers, only known shapes', () => {
  assert.deepEqual(planForest(track, 'medium', track.heightAt).slice(0, 50), trees.slice(0, 50));
  const low = planForest(track, 'low', track.heightAt).length, high = planForest(track, 'high', track.heightAt).length;
  assert.ok(low < trees.length && trees.length < high, `${low} ${trees.length} ${high}`);
  for (const t of trees) {
    assert.ok(SHAPES[t.species][t.shape], `${t.species} ${t.shape}`);
    for (const k of ['x', 'y', 'z', 'yaw', 'scale']) assert.ok(Number.isFinite(t[k]), k);
  }
});

test('forest: well clear of every road and of the run-out; trunks do not touch; the views stay open', () => {
  const e = track.entrance, grid = new Map();
  for (const t of trees) {
    const p = track.project(t.x, t.z);
    assert.ok(Math.abs(p.lateral) > track.points[p.index].width / 2 + 4.5, `tree ${p.lateral.toFixed(1)} m beside the road at ${p.dist.toFixed(0)}`);
    if (e) assert.ok(t.x < e.minX || t.x > e.maxX || t.z < e.minZ || t.z > e.maxZ, 'tree in the run-out');
    if (Math.abs(p.lateral) < 40) assert.ok(!inView(p.dist, Math.sign(p.lateral)), `tree in the view at ${p.dist.toFixed(0)}`);
    const key = `${Math.floor(t.x / 2)},${Math.floor(t.z / 2)}`;
    for (const o of grid.get(key) ?? []) assert.ok(Math.hypot(o.x - t.x, o.z - t.z) > 1.4, 'two trees in one place');
    grid.set(key, [...(grid.get(key) ?? []), t]);
  }
});

test('forest: a place that is kept free stays free', () => {
  const c = trees[100], free = planForest(track, 'medium', track.heightAt, (x, z) => Math.hypot(x - c.x, z - c.z) < 20);
  assert.ok(free.length > 1000 && free.every((t) => Math.hypot(t.x - c.x, t.z - c.z) >= 20));
});

test('planted trees: no leaf or twig hangs lower than 4.5 m over the asphalt, near row and forest, every tier', () => {
  const at = {};
  for (const tier of ['low', 'medium', 'high']) {
    const near = planRoadside(track, tier, track.heightAt).filter((i) => i.kind === 'treeNear');
    const all = plantTrees(track, near, tier, track.heightAt);
    assert.ok(all.length > near.length * 0.9 + 1500, `${tier}: ${all.length} trees`);
    let overRoad = 0;
    for (const t of all) {
      track.project(t.x, t.z, undefined, at);
      if (Math.abs(at.lateral) > 18) continue;
      const P = growTree(t.species, t.shape, 'near').geometry.attributes.position, c = Math.cos(t.yaw), s = Math.sin(t.yaw);
      for (let i = 0; i < P.count; i += 3) {
        const X = P.getX(i) * t.scale, Z = P.getZ(i) * t.scale, x = t.x + c * X + s * Z, z = t.z - s * X + c * Z, y = t.y + P.getY(i) * t.scale * t.tall;
        track.project(x, z, undefined, at);
        if (Math.abs(at.lateral) > track.points[at.index].width / 2) continue;
        overRoad++;
        const h = y - track.heightAt(x, z);
        assert.ok(h >= 4.5, `${tier} ${t.species} ${t.shape} at ${at.dist.toFixed(0)} m: ${h.toFixed(2)} m over the road`);
      }
    }
    assert.ok(overRoad > 500, `${tier}: the crowns still make a tunnel (${overRoad})`);
  }
});
