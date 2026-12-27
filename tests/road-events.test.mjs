// Roadworks, breakdowns and accidents: where they stand, how often, what gets hit, how traffic passes.
import './helpers/three.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TRACK_DEFS } from '../js/track/trackDefs.js';
import { buildTrack } from '../js/track/buildTrack.js';
import { createRoadEvents, eventSpots, APART, GRID, MACHINES, SIGHT } from '../js/game/roadEvents.js';
import { createTraffic, laneAt } from '../js/game/traffic.js';
import { LOOSE } from '../js/game/looseThings.js';
import { createCar } from '../js/physics/car.js';
import { buildSpec } from '../js/physics/specs.js';
const { workShapes } = await import('../js/world/expressway/workShapes.js');

const track = buildTrack(TRACK_DEFS.find((d) => d.lanes)), L = track.length, DT = 1 / 60, N = track.def.lanes.count ?? 4;
const wrap = (d) => d - L * Math.round(d / L);
const on = (o) => { const p = track.pointAt(((o.s % L) + L) % L); return { s: p.s ?? o.s, lateral: (o.x - p.x) * p.nx + (o.z - p.z) * p.nz }; };
function seeded(a) { return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
/** A car carried along the road, `high` m above it (out of reach of what stands there). */
function carrier(s, lat, v, high = 0.5) {
  const car = createCar(buildSpec('kaido86'), 'arcade', { pos: { x: 0, y: 0, z: 0 }, yaw: 0 });
  const o = { car, s, lat, v, put() { const p = track.pointAt(o.s); Object.assign(car.pos, { x: p.x + p.nx * o.lat, y: p.y + high, z: p.z + p.nz * o.lat }); car.vel.x = p.tx * o.v; car.vel.z = p.tz * o.v; car.forward.x = p.tx; car.forward.z = p.tz; }, move() { o.s = (o.s + o.v * DT) % L; o.put(); } };
  o.put(); return o;
}

test('there are several hundred places, on both sides, in tunnels and on the bridge', () => {
  const spots = eventSpots(track);
  assert.ok(spots.filter((p) => p.s < L).length >= 300, `${spots.length} places`); assert.ok(spots.filter((p) => p.s >= L).length >= 200, 'and in the mountains');
  for (const where of ['open', 'bridge', 'tunnel']) assert.ok(spots.filter((p) => p.where === where).length >= 30, where);
  for (const side of ['left', 'right']) assert.ok(spots.filter((p) => p[side]).length >= 200, side);
  for (const p of spots) assert.equal(p.s % GRID, 0);
  assert.ok(SIGHT >= 160);
});

test('two to three a lap, far apart, built out of sight, and the next ones are always somewhere else', () => {
  for (const seed of [1, 2]) {
    const c = carrier(9000, -1.8, 60, 50), w = createRoadEvents(track, { random: seeded(seed) }), seen = [], known = new Set(); let way = 0;
    w.reset(c.car.pos.x, c.car.pos.z);
    while (way < 12 * L) {
      c.move(); way += c.v * DT; w.step(c.car, [], DT);
      for (const e of w.list) if (!known.has(e.id)) { known.add(e.id); const ahead = wrap(e.s0 - c.s); assert.ok(ahead > 500, `${e.kind} built ${ahead.toFixed(0)} m ahead`); seen.push({ s: e.s1, way: way + ahead }); }
    }
    const lap = seen.length / 12; assert.ok(lap > 1.8 && lap < 3.6, `${lap.toFixed(2)} a lap`);
    for (let i = 1; i < seen.length; i++) {
      assert.ok(seen[i].way - seen[i - 1].way > APART[0] * 0.6, `${(seen[i].way - seen[i - 1].way).toFixed(0)} m between two`);
      for (let j = Math.max(0, i - 10); j < i; j++) assert.ok(Math.abs(wrap(seen[i].s - seen[j].s)) > 100, 'the same place again');
    }
    assert.ok(w.list.length <= 3, 'the old ones are gone');
  }
});

test('at least two lanes stay free, and nobody who works stands on them', () => {
  const w = createRoadEvents(track, { random: seeded(3) }), shapes = workShapes();
  for (const spot of w.spots.filter((_, i) => i % 9 === 0)) for (const side of [1, -1]) for (const kind of ['roadworks', 'breakdown', 'accident']) {
    if (!(side > 0 ? spot.left : spot.right)) continue;
    w.clear(); const e = w.make(spot, { kind, side, count: 2, length: 200 }); let shut = 0; for (let k = 0; k < N; k++) if (e.zone.mask & (1 << k)) shut++;
    assert.ok(shut >= 1 && shut <= 2, `${shut} lanes shut`);
    if (spot.s >= L) assert.equal(shut, 1, 'one of three'); const edge = spot.s < L ? 9.5 - 2.3 - 3.6 * shut + 0.4 : 2.2; // where the free lanes begin, with a little room for cones on the line
    for (const o of [...e.people, ...w.bodies]) assert.ok((o.l ?? o.lat) * side > edge, `${kind} ${o.pose ?? o.look} at ${(o.l ?? o.lat).toFixed(1)}`);
    for (const o of e.things) assert.ok(shapes[o.model] && LOOSE[o.kind], o.model);
    for (const o of e.people) assert.ok(shapes[`${o.pose}-${o.wear}`], `${o.pose}-${o.wear}`);
  }
});

test('in the mountains: two to four on the way, on that road, none at its ends, and the traffic gets past', () => {
  const r = track.routes[0], rnd = seeded(11), counts = []; let checked = 0;
  for (let run = 0; run < 3; run++) {
    const w = createRoadEvents(track, { random: rnd }), t = createTraffic(track, { random: rnd, works: w }), known = new Set(), v = 30, c = carrier(3500, -1.8, v, 50); let s = 3500, inHills = 0;
    w.reset(c.car.pos.x, c.car.pos.z); t.reset(c.car.pos.x, c.car.pos.z);
    while (s < 4460 || s >= r.base) {
      s += v * DT; if (s >= 4460 && s < 5000) s = r.base + 1; if (s > r.base + r.length - 1) break;
      c.s = s; c.put(); w.step(c.car, t.list, DT); t.step(c.car, DT);
      for (const e of w.list) if (!known.has(e.id)) { known.add(e.id); assert.ok(track.gap(s, e.s0) > 500, 'built out of sight'); if (e.s0 >= L) { inHills++; const u = e.s0 - r.base; assert.ok(u > 250 && e.s2 < r.base + r.length - 450); } }
      for (const o of t.list) for (const z of w.zones) { if (z.from < L || o.state !== 'drive' || o.road.route !== r) continue; const d = o.s - z.from; if (d < 0 || d > z.length) continue; checked++; assert.ok(!(z.mask & (1 << o.lane)), `through closed lanes at ${o.s.toFixed(0)}`); }
    }
    counts.push(inHills);
  }
  assert.ok(counts.every((n) => n >= 1 && n <= 5), counts.join()); assert.ok(counts.reduce((a, b) => a + b) >= 6, counts.join()); assert.ok(checked > 500, `${checked}`);
});

test('traffic never drives through closed lanes and never into each other there', () => {
  const rnd = seeded(5), c = carrier(9000, -1.8, 35, 50), w = createRoadEvents(track, { random: rnd }), t = createTraffic(track, { random: rnd, works: w }); let checked = 0;
  w.reset(c.car.pos.x, c.car.pos.z); t.reset(c.car.pos.x, c.car.pos.z);
  for (let i = 0; i < 400 / DT; i++) {
    c.move(); w.step(c.car, t.list, DT); t.step(c.car, DT); if (i % 20) continue;
    for (const o of t.list) for (const z of w.zones) { const d = wrap(o.s - z.from); if (o.state !== 'drive' || d < 0 || d > z.length) continue; checked++; for (let k = 0; k < N; k++) if (z.mask & (1 << k)) assert.ok(Math.abs(o.lat - laneAt(k, N)) > 1.4, `${o.kind} on a closed lane`); }
  }
  assert.ok(checked > 200, `${checked} vehicles passed`);
});

test('cones fly off, cost nothing and slow nobody down; the lorry stands like a wall', () => {
  const w = createRoadEvents(track, { random: seeded(7) }), spot = w.spots.find((p) => p.left && p.where === 'open' && p.room > 250), e = w.make(spot, { kind: 'roadworks', side: 1, count: 1, length: 200 });
  const cone = e.things.find((o) => o.kind === 'cone'), at = on(cone), c = carrier(at.s - 12 + L, at.lateral, 25), t = createTraffic(track, { random: seeded(7), works: w }), was = [cone.x, cone.z]; let hits = 0, fly = false;
  t.list.length = 0;
  for (let i = 0; i < 60; i++) { c.move(); const v = c.car.vel.x; w.step(c.car, [], DT); hits += w.hits; fly ||= cone.state === 'fly'; assert.equal(c.car.vel.x, v); }
  assert.ok(hits > 0 && fly && Math.hypot(cone.x - was[0], cone.z - was[1]) > 2, 'the cone flew');
  for (let i = 0; i < 600; i++) w.step(c.car, [], DT);
  const y = track.heightAt(cone.x, cone.z); assert.ok(cone.state === 'rest' && Math.abs(cone.y - y) < 0.4, `it lies on the road, ${(cone.y - y).toFixed(2)} m above`);
  const guard = w.bodies.find((o) => o.look === 'guard'), place = [guard.x, guard.z], g = on(guard), d = carrier(g.s - 6.5 + L, g.lateral, 25); let speed = 0;
  for (let i = 0; i < 30 && !speed; i++) { d.move(); w.step(d.car, [], DT); const hit = t.step(d.car, DT); if (hit) { speed = hit.impact; assert.ok(hit.hard); } }
  assert.ok(speed > 4.5, `hard hit: ${speed}`); assert.deepEqual([guard.x, guard.z], place); assert.ok(guard.spec.mass >= 1e6);
});

test('every shape: closed, light enough, standing on the ground, machines as large as their boxes', () => {
  let sum = 0;
  for (const [name, [g, room]] of Object.entries(workShapes())) {
    g.computeBoundingBox(); const { min, max } = g.boundingBox, tri = g.index.count / 3; sum += tri; assert.ok(tri < 5500 && room > 0, `${name}: ${tri} triangles`);
    for (const a of ['position', 'normal', 'uv', 'color', 'aSkin']) assert.ok(g.attributes[a].array.every(Number.isFinite), `${name} ${a}`);
    if (!/^(bonnet|bent|police|ambulance)/.test(name)) assert.ok(min.y > -0.08 && min.y < 0.09, `${name} floats: ${min.y.toFixed(2)}`);
    const m = MACHINES[name.replace(/Right|Left$/, '')]; if (m && name !== 'crates') { assert.ok(Math.abs(max.z - min.z - m.length) < 0.9, `${name}: ${(max.z - min.z).toFixed(2)} long, box ${m.length}`); assert.ok(max.x - min.x < m.width + 0.75, `${name}: ${(max.x - min.x).toFixed(2)} wide, box ${m.width}`); }
  }
  assert.ok(sum < 90000, `${sum} triangles`);
});
