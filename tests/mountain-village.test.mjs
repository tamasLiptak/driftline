// The village, the terraces of rice and the railway beside the road over the mountains (js/world/expressway/passVillage.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { TRACK_DEFS } from '../js/track/trackDefs.js';
import { buildTrack } from '../js/track/buildTrack.js';
import { createLand } from '../js/world/expressway/shore.js';
import { clearHamlet, hamletLamps, hamletPlan, railAt } from '../js/world/expressway/passVillage.js';
import { createTimetable, TRAIN, VIADUCT } from '../js/world/expressway/passRailway.js';

const track = buildTrack(TRACK_DEFS.find((t) => t.id === 'akagane-expressway')), land = createLand(track), v = land.hamlet, plan = hamletPlan(track, land);

test('houses, pools and beds stand clear of every road and of each other', () => {
  const all = [...plan.homes.map((h) => ({ ...h, r: 6.5 * h.size, away: 14 })), ...plan.tiled.map((h) => ({ ...h, r: h.w / 2, away: 14 })), ...plan.pools.map((h) => ({ ...h, r: h.b, away: 14 })), ...plan.beds.map((h) => ({ ...h, r: h.b, away: 14 }))];
  assert.equal(all.length, 25);
  for (const h of all) { assert.ok(Number.isFinite(h.x + h.y + h.z)); assert.ok(land.roadNear(h.x, h.z) > h.away, `${land.roadNear(h.x, h.z)} m from the road`); assert.ok(clearHamlet(v, h.x, h.z), 'no forest there'); }
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) { const a = all[i], b = all[j], d = Math.hypot(a.x - b.x, a.z - b.z); assert.ok(d > (a.r + b.r) * 0.9, `${i} and ${j}: ${d.toFixed(1)} m`); }
});

test('the land never shows through the terraces, which step down from below the road', () => {
  assert.ok(plan.strips.length > 20); const kinds = new Set(); let last = Infinity;
  for (const { level, cells } of plan.strips) { assert.ok(level < last); last = level; for (const c of cells) { kinds.add(c.field.kind); const s = (c.s0 + c.s1) / 2, r = (c.a[0] + c.a[1] + c.b[0] + c.b[1]) / 4, [x, z] = v.spot(s, -r); assert.ok(land.heightAt(x, z) < level, `${s} ${r}`); assert.ok(level < v.roadY(s) - 0.2, 'not above the road'); } }
  assert.equal(kinds.size, 3);
});

test('the railway goes over the road with room to spare and ends inside the hills', () => {
  const { rail } = v, over = railAt(rail, rail.over), p = track.project(over.x, over.z), low = VIADUCT.deck + 0.6;
  assert.ok(over.y - low - track.pointAt(p.dist).y > 6.5);
  for (let s = 0; s < rail.length; s += 4) { const q = railAt(rail, s), near = land.roadNear(q.x, q.z), inside = s > VIADUCT.girder[0] + 3 && s < VIADUCT.girder[1] - 3; if (!inside) assert.ok(near > 13, `a pier ${near.toFixed(1)} m from the middle of a road at ${s}`); assert.ok(Math.abs(Math.hypot(q.tx, q.tz) - 1) < 0.02); }
  for (const s of [VIADUCT.ends[0] - 14, VIADUCT.ends[1] + 14]) { const q = railAt(rail, s); assert.ok(land.heightAt(q.x, q.z) > q.y + 3.5, `portal ${s}: ${(land.heightAt(q.x, q.z) - q.y).toFixed(1)}`); }
});

test('the train runs only while somebody is near, and back the next time', () => {
  const t = createTimetable(788); for (let i = 0; i < 100; i++) assert.equal(t.step(0.1, false), null);
  assert.notEqual(t.step(0.1, true), null); const first = t.dir; let k = 0; while (t.step(0.1, false) !== null) assert.ok(++k < 2000); assert.ok(k * 0.1 > 700 / TRAIN.speed);
  assert.equal(t.step(0.1, true), null, 'a rest first'); for (let i = 0; i < TRAIN.rest * 10 + 2; i++) t.step(0.1, true); assert.equal(t.dir, -first);
});

test('lamps stand on the ground', () => { const lamps = hamletLamps(track, land); assert.ok(lamps.length > 25); for (const o of lamps) assert.ok(Number.isFinite(o.x + o.y + o.z) && o.ground < o.y && o.y - o.ground < 5); });

test('in a room the train goes by the clock: the same place for everyone, both ways, with a rest between', () => {
  const a = createTimetable(788), b = createTimetable(788), ways = new Set(); let rests = 0, was = null;
  for (let t = 0; t < 400; t += 0.5) { const s = a.at(t); if (s === null) rests++; else { ways.add(a.dir); if (was !== null) assert.ok(Math.abs(Math.abs(s - was) - TRAIN.speed * 0.5) < 1e-6); } was = s; if (t % 7 === 0) assert.equal(b.at(t), s); }
  assert.equal(ways.size, 2); assert.ok(rests * 0.5 >= TRAIN.rest);
});
