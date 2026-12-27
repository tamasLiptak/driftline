// What grows and falls beside the road over the mountains (js/world/expressway/passNature.js), and the great bridge (passBridge.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { ALL_TRACKS } from '../js/track/trackDefs.js';
import { buildTrack } from '../js/track/buildTrack.js';
import { createLand } from '../js/world/expressway/shore.js';
import { cityPlan } from '../js/world/expressway/cityPlan.js';
import { FALLS, STRETCHES, POLES, clearFalls, planNature, poleRuns, stretchAt } from '../js/world/expressway/passNature.js';
import { GREAT } from '../js/world/expressway/passBridge.js';

const track = buildTrack(ALL_TRACKS.find((d) => d.routes)), land = createLand(track), road = track.routes.find((o) => o.id === 'mountain'), plan = planNature(track, land, { trees: 1, under: 0.5 }), at = {};

test('every stretch has its own trees, none on a road, none in the view of the pass', () => {
  for (const s of STRETCHES) assert.ok(s.from < s.to && Math.abs(Object.values(s.mix).reduce((a, b) => a + b, 0) - 1) < 1e-9, s.id);
  for (const [a, b] of road.def.bridges) for (let u = a; u <= b; u += 5) assert.equal(stretchAt(u), null, `${u} is on a bridge`);
  const seen = new Map(); for (const t of plan.trees) { const o = track.project(t.x, t.z, undefined, at); assert.ok([t.x, t.y, t.z, t.scale, t.yaw, ...t.tone].every(Number.isFinite)); assert.ok(land.beyond(o.dist, o.lateral) > 0.4); if (track.routeOf(o.dist) === road) { const u = o.dist - road.base, id = stretchAt(u)?.id; if (id) { if (!seen.has(id)) seen.set(id, {}); seen.get(id)[t.species] = (seen.get(id)[t.species] ?? 0) + 1; } if (u > road.def.view[0] && u < road.def.view[1]) assert.ok(o.lateral > 0, `${u} stands in the view`); } }
  assert.equal(seen.size, STRETCHES.length); assert.ok(seen.get('bamboo').bamboo > 400); assert.ok(seen.get('maple').maple > 300); assert.ok(seen.get('moss').cedar > 200);
});

test('undergrowth lies on the ground, only leaves lie on the shoulder; the lower tiers get less, the same plan every time', () => {
  for (const [kind, list] of Object.entries(plan.under)) { assert.ok(list.length > 100, kind); for (let i = 0; i < list.length; i += 7) { const o = list[i]; assert.ok([o.x, o.y, o.z, o.k, ...o.c].every(Number.isFinite)); if (kind !== 'leaf') assert.ok(Math.abs(land.heightAt(o.x, o.z) - o.y) < 0.35, `${kind} hangs in the air`); const p = track.project(o.x, o.z, undefined, at); assert.ok(land.beyond(p.dist, p.lateral) > (kind === 'leaf' ? -2.3 : 0.2), kind); } }
  const small = planNature(track, land, { trees: 0.3, under: 0.2 }); assert.ok(small.trees.length < plan.trees.length * 0.6 && small.under.grass.length < plan.under.grass.length * 0.6); assert.deepEqual(planNature(track, land, { trees: 0.3, under: 0.2 }), small);
});

test('the falls: the land carries the lip, the pool lies below it, water runs downhill, no house and no road in the way', () => {
  for (const f of FALLS) {
    assert.ok(Math.abs(Math.hypot(...f.way) - 1) < 0.01); const h = (a) => land.heightAt(f.x + f.way[0] * a, f.z + f.way[1] * a);
    assert.ok(h(0) < f.pool); assert.ok(h(f.r + 40) > f.lip - 12, `${f.id}: ${h(f.r + 40)}`); for (const line of [f.brook, f.stream]) for (let i = 1; i < line.length; i++) assert.ok(line[i][2] < line[i - 1][2]);
    for (const o of cityPlan(track, land, 700).houses) assert.ok(!clearFalls([f], o.x, o.z, 14)); assert.ok(land.roadNear(f.x, f.z) > 60);
  }
});

test('the great bridge: pylons and piers on the bridge, cables end on it and stay over the cars; poles stand beside the road', () => {
  const [a, b] = road.def.bridges.find((v) => v[2] === 'own'), p = {}, q = {};
  for (const u of GREAT.piers) assert.ok(u > a && u < b); for (const { at: u, cables: [many, first, step] } of GREAT.pylons) {
    const reach = first + (many - 1) * step; assert.ok(u - reach > a - 6 && u + reach < b + 6); track.pointAt(road.base + u, p); const w = road.half + road.def.runoff + 0.85;
    for (const f of [-1, 1]) for (const way of [-1, 1]) for (let i = 0; i < many; i++) { track.pointAt(road.base + u + way * (first + i * step), q); const top = p.y + GREAT.fork + 7 + (GREAT.top - GREAT.fork - 9) * ((i + 0.5) / many), x0 = q.x + q.nx * f * w, z0 = q.z + q.nz * f * w; for (let t = 0; t < 1; t += 0.02) { const x = x0 + (p.x - x0) * t, z = z0 + (p.z - z0) * t, y = q.y + 0.35 + (top - q.y - 0.35) * t, o = track.project(x, z, undefined, at); if (Math.abs(o.lateral) < road.half - 0.6) assert.ok(y - track.heightAt(x, z) > 4.3, `cable ${u} ${f} ${way} ${i}: ${y - track.heightAt(x, z)} m`); } }
  }
  const out = road.half + road.def.runoff + 0.6 + POLES.out;
  for (const run of poleRuns()) for (const u of run) { track.pointAt(road.base + u, p); const o = track.project(p.x + p.nx * out, p.z + p.nz * out, undefined, q); assert.ok(land.beyond(o.dist, o.lateral) > 1.2, `pole at ${u} in the road`); assert.ok(stretchAt(u), `pole at ${u}`); for (const c of road.def.cuts) assert.ok(c.side < 0 || u < c.from || u > c.to || u === run.at(-1), `pole at ${u} in a wall`); }
});

test('the walls of the falls run on into the hillside: no end of them is seen, nothing grows in them', async () => {
  const { rockBowl } = await import('../js/world/expressway/cascade.js'), { onWing } = await import('../js/world/expressway/passNature.js');
  for (const f of FALLS) {
    const at = (a, b) => [f.x + f.way[0] * a - f.way[1] * b, f.z + f.way[1] * a + f.way[0] * b], ground = (x, z) => land.heightAt(x, z);
    const g = rockBowl({ at, r: f.r, lean: 13, bottom: f.pool - 6, lip: f.lip, open: 2, water: 8, wings: { ...f.wings, ground, under: () => Infinity } }), p = g.attributes.position, wide = p.count / 85;
    assert.ok(wide > 200); for (const v of p.array) assert.ok(Number.isFinite(v));
    // The last columns lie under the ground, from the foot to the crest.
    for (const c of [0, wide - 1]) for (let j = 0; j <= 72; j++) { const k = j * wide + c; assert.ok(p.getY(k) < ground(p.getX(k), p.getZ(k)) + 1, `${f.id} ${c} ${j}`); }
    // No tear from one column to the next (the ground behind the crest fans out at the corners).
    for (let j = 0; j <= 72; j += 6) for (let c = 1; c < wide; c++) { const k = j * wide + c; assert.ok(Math.hypot(p.getX(k) - p.getX(k - 1), p.getZ(k) - p.getZ(k - 1)) < 9, `${f.id} ${c} ${j}`); }
    for (const e of [-1, 1]) for (const [a, b] of f.wings[e]) assert.ok(onWing([f], ...at(a, b))); assert.ok(!onWing([f], ...at(-60, 0)));
  }
});
