// The old mountain roads: its edge (passEdge.js), the land beside it, the shape water gave the mountains (relief.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './helpers/three.mjs';
const { TRACK_DEFS } = await import('../js/track/trackDefs.js'), { buildTrack } = await import('../js/track/buildTrack.js'), { createLand } = await import('../js/world/expressway/shore.js');
const { bankAt, edgeAt, wildAt } = await import('../js/world/expressway/passEdge.js'), { RELIEF, reliefAt, signOf } = await import('../js/world/expressway/relief.js'), { SIGN } = await import('../js/world/expressway/reliefData.js');
const { highlandOf } = await import('../js/world/expressway/highland.js'), { growTree } = await import('../js/world/trees.js');
const track = buildTrack(TRACK_DEFS.find((t) => t.id === 'akagane-expressway')), land = createLand(track), roads = ['lookout', 'mountain'].map((id) => track.routes.find((o) => o.id === id)), wild = roads.flatMap((road) => road.def.wild.map(([from, to]) => ({ road, from, to, edge: road.half + road.def.runoff })));

test('relief: worked out for the land as it is now (else: node dev/range.mjs, node dev/play.mjs --script=dev/surfaces.mjs)', () => { assert.equal(signOf(land.rawAt), SIGN); });
test('relief: changes nothing beside the roads and at the rim, much on the slopes', () => {
  let most = 0; for (let z = RELIEF.z + 4; z < RELIEF.z + RELIEF.deep; z += 37) for (let x = RELIEF.x + 4; x < RELIEF.x + RELIEF.wide; x += 41) { const h = reliefAt(x, z); assert.ok(Number.isFinite(h) && Math.abs(h) <= 24.1); if (land.roadNear(x, z) < 20) assert.ok(Math.abs(h) < 0.5, `${x}, ${z}: ${h}`); most = Math.max(most, Math.abs(h)); }
  assert.ok(most > 8); assert.equal(reliefAt(RELIEF.x - 5, 2000), 0); assert.equal(reliefAt(0, 1000), 0);
});
test('edge: something stands on both sides all along, and nothing of it anywhere else', () => {
  const seen = new Set(); for (const { road, from, to } of wild) for (let u = from; u <= to; u += 2) for (const side of [1, -1]) { const e = edgeAt(road, u, side); assert.ok(e, `${road.id} ${u}`); seen.add(e); } assert.deepEqual([...seen].sort(), ['rock', 'steel', 'stone', 'timber']);
  for (const { road, from, to } of wild) { assert.equal(edgeAt(road, from - 5, 1), null); assert.equal(wildAt(road, from), 0); assert.equal(bankAt(road, (from + to) / 2, 1, 0), 0); } assert.equal(edgeAt(track.routes.find((o) => o.id === 'rest'), 200, 1), null);
});
test('land beside the old road: never over the tarmac, in banks and hollows behind the edge', () => {
  let up = 0, down = 0; for (const { road, from, to, edge } of wild) for (let u = from; u <= to; u += 6) for (const side of [1, -1]) {
    const p = track.pointAt(road.base + u), h = (l) => land.heightAt(p.x + p.nx * l * side, p.z + p.nz * l * side) - p.y;
    for (const l of [0, 2, road.half, edge]) assert.ok(h(l) < -0.2, `${road.id} ${u} at ${l * side}: ${h(l).toFixed(2)}`); const far = h(edge + 18); if (far > 2) up++; if (far < -3) down++;
  } assert.ok(up > 60 && down > 40, `${up} up, ${down} down`);
});
test('firs and pines keep their branches out of the roads', () => {
  const reach = { fir: 0, pine: 0 }; for (const s of ['fir', 'pine']) for (const k of [0, 1]) { const P = growTree(s, k, 'near').geometry.attributes.position; for (let i = 0; i < P.count; i++) reach[s] = Math.max(reach[s], Math.hypot(P.getX(i), P.getZ(i))); }
  const at = {}; for (const t of highlandOf(track).trees(land, 1)) { if (!reach[t.species]) continue; const o = track.project(t.x, t.z, undefined, at); assert.ok(land.beyond(o.dist, o.lateral) > reach[t.species] * t.scale - 1.2, `${t.species} at ${o.dist.toFixed(0)}, ${o.lateral.toFixed(1)}`); }
});
