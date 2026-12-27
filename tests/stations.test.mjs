// The fuel stations of the expressway: where they lie, that a car gets in and out, that nothing stands in the way.
import './helpers/three.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPumpStop } from '../js/game/pumpStop.js';
import { ALL_TRACKS } from '../js/track/trackDefs.js';
import { buildTrack } from '../js/track/buildTrack.js';
import { REST, STATION, YARD, PARKED, restAt, spanOf, wayOf, rimOf, pumpAt, PUMP, bayAt, carAt, stationAt, stationSolids, placeCars } from '../js/track/stations.js';

const def = ALL_TRACKS.find((d) => d.stations), track = buildTrack(def), L = track.length;

test('three to five stations on the ring, some in the mountains, only on the expressway, none in a tunnel', () => {
  assert.deepEqual(ALL_TRACKS.filter((d) => d.stations).map((d) => d.id), ['akagane-expressway']);
  assert.equal(new Set(track.stations.map((s) => s.name)).size, track.stations.length);
  for (const s of track.stations) for (const t of def.tunnels) assert.ok(s.at + STATION.long < t.from || s.at - STATION.long > t.to, `${s.name} reaches into a tunnel`);
  const at = track.stations.map((s) => s.at).filter((d) => d < L).sort((a, b) => a - b); assert.ok(at.length >= 3 && at.length <= 5); assert.equal(track.stations.length - at.length, 3); // one at the pass, two on the road over the summit
  at.forEach((d, i) => { const gap = (at[(i + 1) % at.length] - d + L) % L; assert.ok(gap > 1500 && gap < 4000, `gap ${gap}`); });
});

test('a track with a station marked `start` begins under its roof, between the pumps; the expressway itself at the foot of its mountain route', () => {
  const o = track.routeOf(track.project(track.spawn.pos.x, track.spawn.pos.z).dist); assert.ok(['mountain', 'lookout'].includes(o?.id)); assert.equal(track.surfaceAt(track.spawn.pos.x, track.spawn.pos.z), 'asphalt');
  const other = buildTrack({ ...def, spawn: undefined, stations: def.stations.map((v, i) => (i ? v : { ...v, start: true })) }), s = other.stations.find((v) => v.start), { pos } = other.spawn, p = track.project(pos.x, pos.z), near = track.stationNear(p.dist, p.lateral);
  assert.equal(near, track.stations.find((v) => v.name === s.name));
  assert.ok(Math.abs(near.u - YARD.start.u) < 0.1);
  assert.ok(Math.abs(p.lateral - YARD.canopy.l) < 1);
  assert.equal(track.surfaceAt(pos.x, pos.z), 'asphalt');
  assert.equal(track.stationNear(p.dist, 0), null, 'the road itself is no station');
});

test('the way through a station is free for a car, level enough, and walled on the outside', () => {
  const solids = track.walls.filter((w) => w.solid);
  assert.equal(solids.length, track.stations.reduce((n, s) => n + stationSolids(s).length * 4, 0) + placeCars(track).length * 4);
  for (const s of track.stations) {
    let last = null;
    for (let [u, end] = spanOf(s); u <= end - 4; u += 2) {
      const l = wayOf(u, s), p = stationAt(track, s, u, l, {}), y = track.heightAt(p.x, p.z);
      assert.equal(track.surfaceAt(p.x, p.z), 'asphalt', `${s.name} u ${u}`);
      if (last !== null) assert.ok(Math.abs(y - last) < 0.16, `${s.name}: step of ${y - last} m at u ${u}`);
      last = y;
      for (const o of stationSolids(s)) assert.ok(Math.abs(u - o.u) > o.hu + 0.2 || Math.abs(l - o.l) > o.hl + 1.05, `${s.name}: something stands at u ${u}`);
      assert.ok(rimOf(u, 1, s) - l > 1.2, `${s.name}: no room at u ${u}`);
    }
  }
});

test('parked cars stand in the bays, off the way', () => {
  assert.ok(PARKED.length > 0);
  for (const [bay, kind] of PARKED) {
    const u = bayAt(bay), l = carAt(kind);
    assert.ok(u > YARD.bays.from && u < YARD.bays.to && l < YARD.bays.far && l > YARD.bays.near);
    assert.ok(Math.abs(l - wayOf(u)) > 4, `bay ${bay} on the way`);
  }
});

test('the things of a station do not stand in each other', () => {
  for (const one of track.stations) { const s = stationSolids(one);
    s.forEach((a, i) => s.slice(i + 1).forEach((b) => assert.ok(Math.abs(a.u - b.u) >= a.hu + b.hu - 1e-6 || Math.abs(a.l - b.l) >= a.hl + b.hl - 1e-6, JSON.stringify([a, b])))); }
  for (const c of REST.parked) { const { u, l } = restAt(c); assert.ok(l > 1.5 && Math.abs(l - wayOf(u, { rest: {} })) > 4, `bay ${c[0]}`); }
});

test('every station has its own house: signs of its own, room for a van under the roof, nothing stands out into the yard', async () => {
  const { AT, HOUSES } = await import('../js/world/expressway/stationSigns.js'), { LOOKS, canopy, shop, garage, mast, island } = await import('../js/world/expressway/stationHouses.js'), { Steel } = await import('../js/world/port/build.js');
  assert.equal(HOUSES.length, 6); assert.equal(LOOKS.length, 6); assert.deepEqual(new Set(track.stations.map((s, i) => s.house ?? i)).size, 6); assert.ok(track.stations.every((s) => s.at < L || HOUSES[s.house]));
  assert.equal(new Set(HOUSES.map((o) => o.brand)).size, HOUSES.length); assert.equal(new Set(HOUSES.map((o) => o.shop)).size, HOUSES.length);
  const all = Object.entries(AT); for (const [n, [x, y, w, h]] of all) { assert.ok(x >= 0 && y >= 0 && x + w <= 2048 && y + h <= 2944, n); for (const [m, [a, b, c, d]] of all) if (m > n) assert.ok(x + w <= a || a + c <= x || y + h <= b || b + d <= y, n + ' over ' + m); }
  for (const s of track.stations) for (const k of ['far', 'exit']) assert.ok(s.name + '/' + k in AT);
  class Parts extends Steel { constructor(i) { super(); this.i = i; } at(n) { const k = this.i + '/' + n; assert.ok(k in AT || n in AT, n); return [0, 0, 1, 0, 1, 1, 0, 1]; } print(n, x, y, z, r, w, h) { this.at(n); const p = (i, j) => [x + r[0] * i * w / 2, y + j * h / 2, z + r[2] * i * w / 2]; return this.quad(p(-1, -1), p(1, -1), p(1, 1), p(-1, 1), [1, 1, 1]); } }
  const box = (fn) => { const s = new Parts(0); fn(s); const g = s.geometry(); g.computeBoundingBox(); for (const v of g.attributes.position.array) if (!Number.isFinite(v)) assert.fail('not a number'); return g.boundingBox; };
  LOOKS.forEach((_, i) => {
    const roof = box((s) => { s.i = i; canopy(s, i); }), hall = box((s) => { s.i = i; shop(s, new Parts(i), i); }), wash = box((s) => { s.i = i; garage(s, i); }), sign = box((s) => { s.i = i; mast(s, i); }), pump = box((s) => { s.i = i; island(s, i, 0); });
    assert.ok(roof.min.y > 4.3, i + ': roof at ' + roof.min.y); assert.ok(hall.min.x > -YARD.shop.hl - 1.95, i + ': shop at ' + hall.min.x); assert.ok(wash.min.x > -YARD.garage.hl - 1.1, i + ': garage at ' + wash.min.x);
    assert.ok(sign.max.y > 12 && sign.max.y < 18); assert.ok(Math.max(-pump.min.x, pump.max.x) < 1.2);
  });
});

test('a car can stop on both sides of every pump, clear of everything, and not in the lane between them', () => {
  for (const [i, o] of YARD.islands.entries()) for (const side of [-1, 1]) {
    const p = pumpAt(o.u + 1, o.l + side * (PUMP.side + 0.5));
    assert.deepEqual([p.number, p.u, p.l], [i + 1, o.u, o.l + side * PUMP.side]);
    for (const s of stationSolids()) assert.ok(Math.abs(p.u - s.u) > s.hu + 2.4 || Math.abs(p.l - s.l) > s.hl + 1.0, 'no room at pump ' + p.number);
  }
  assert.equal(pumpAt(YARD.start.u, YARD.start.l), null); assert.equal(pumpAt(YARD.islands[0].u, 32), null); assert.equal(pumpAt(20, 30), null);
});

test('the cars can be switched once a car stands along a pump, not while it rolls or stands across', () => {
  const s = track.stations[1], stop = createPumpStop(['a', 'b', 'c']), o = YARD.islands[1], p = stationAt(track, s, o.u, o.l + PUMP.side, {});
  const car = (speed, turn = 0) => ({ pos: { x: p.x, y: 0, z: p.z }, speed, forward: { x: Math.sin(p.yaw + turn), y: 0, z: Math.cos(p.yaw + turn) } });
  for (let i = 0; i < 60; i++) stop.update(track, car(5), 1 / 60);
  assert.equal(stop.spot.number, 2); assert.equal(stop.ready, false); assert.equal(stop.show('a'), false);
  for (let i = 0; i < 60; i++) stop.update(track, car(0), 1 / 60);
  assert.ok(stop.ready && stop.show('c')); assert.equal(stop.chosen, 'a'); stop.move(-1); assert.equal(stop.chosen, 'c'); stop.move(1); stop.move(1); assert.equal(stop.chosen, 'b');
  stop.update(track, car(0, Math.PI), 1 / 60); assert.ok(stop.open && stop.spot.back);
  stop.update(track, car(0, 1.4), 1 / 60); assert.equal(stop.spot, null); assert.equal(stop.open, false);
});
