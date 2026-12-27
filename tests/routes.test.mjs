// Roads that leave the ring of the expressway, or one another, and come back (js/track/routes.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { ALL_TRACKS } from '../js/track/trackDefs.js';
import { buildTrack } from '../js/track/buildTrack.js';
import { ROUTE } from '../js/track/routes.js';
import { createRace } from '../js/game/race.js';
import { createLand } from '../js/world/expressway/shore.js';
import { waysPlan } from '../js/world/expressway/waysPlan.js';
import { summitGantries, summitLamps } from '../js/world/expressway/summitGate.js';
import { REST, stationAt } from '../js/track/stations.js';
import { driveLaps } from './helpers/lapDriver.mjs';

const def = ALL_TRACKS.find((d) => d.routes), track = buildTrack(def), L = track.length, [pass, summit, rest] = track.routes;
const at = (d) => track.pointAt(d, {});
const fromLine = buildTrack({ ...def, spawn: undefined }); // the same roads, driven from the start line: a counted lap begins there

test('only the expressway has routes: one over the mountains and back, one from it over the summit, one for the rest area', () => {
  assert.deepEqual(ALL_TRACKS.filter((d) => d.routes).map((d) => d.id), ['akagane-expressway']);
  assert.ok(pass.length > 7500 && pass.length < 8500, `long ${pass.length}`);
  assert.ok(summit.length > 6000 && summit.length < 7000, `summit ${summit.length}`); const top = at(summit.base + summit.place.u); assert.ok(top.y > 430 && Math.hypot(top.x - summit.place.x, top.z - summit.place.z) < 1.5 && Math.abs(top.y - summit.place.y) < 0.5, 'over the place on the summit');
  const yard = track.stations.find((s) => s.at > ROUTE); assert.equal(track.routeOf(yard.at), rest); assert.ok(rest.side < 0, 'on the right'); assert.ok(at(yard.at).y > 290, 'the rest area lies high above the city');
  assert.ok(pass.def.width < def.width && pass.def.lanes < def.lanes, 'narrower than the ring');
});

test('a distance and a place say the same, on every road', () => {
  for (const o of track.routes) for (let u = o === pass ? 160 : o === rest ? 95 : 130; u < o.length - (o === pass ? 200 : o === rest ? 110 : 130); u += 37) for (const l of [-2, 0, 2]) {
    const p = at(o.base + u), q = track.project(p.x + p.nx * l, p.z + p.nz * l);
    assert.ok(Math.abs(q.dist - o.base - u) < 0.3 && Math.abs(q.lateral - l) < 0.05, `${o.id} ${u}: ${q.dist - o.base} ${q.lateral}`);
    assert.equal(q.offRoad, false);
  }
  for (let d = 0; d < L; d += 41) { const p = at(d), q = track.project(p.x, p.z); assert.ok(Math.abs(q.dist - d) < 0.3, `ring ${d}: ${q.dist}`); }
  assert.equal(track.apart(ROUTE + 5, 5), Infinity); assert.ok(Math.abs(track.apart(3, L - 4) - 7) < 1e-9);
});

test('curvier than the ring, never steep, no kink', () => {
  for (const o of track.routes) {
    const [steep, tight] = o === pass ? [0.1, 50] : [0.115, 20];
    for (let i = 8; i < o.n - 8; i++) {
      assert.ok(Math.abs(o.points[i + 5].y - o.points[i - 5].y) / 10 < steep, `${o.id} ${i}: steep`);
      assert.ok(Math.abs(o.curvature[i]) < 1 / tight, `${o.id} ${i}: tight`);
      const a = o.points[i], b = o.points[i + 1]; assert.ok(a.tx * b.tx + a.tz * b.tz > 0.997, `${o.id} ${i}: kink`);
    }
  }
});

test('fork and joint: one level surface, no wall across it', () => {
  for (const [from, to, way, side = 1] of [[4355, 4620, 1], [8850, 8540, -1], [103830, 103970, 1, -1], [104682, 104516, -1, -1], [104820, 105020, 1], [106242, 106068, -1]]) for (let k = 0; k < Math.abs(to - from); k += 1) {
    const d = from + k * way, p = at(d); let last = null;
    for (let l = 0; l < 9; l += 0.25) { const y = track.heightAt(p.x + p.nx * l * side, p.z + p.nz * l * side); if (last !== null) assert.ok(Math.abs(y - last) < 0.05, `step at ${d} l ${l}`); last = y; }
  }
  const cuts = (a, b, w) => { const s = (p, q, r) => Math.sign((q.x - p.x) * (r.z - p.z) - (q.z - p.z) * (r.x - p.x)), c = { x: w.x1, z: w.z1 }, d = { x: w.x2, z: w.z2 }; return s(a, b, c) !== s(a, b, d) && s(c, d, a) !== s(c, d, b); };
  for (const o of track.routes) for (const l of [-o.half + 0.6, 0, o.half - 0.6]) for (let u = o === pass ? 0 : 0; u < o.length - 4; u += 4) {
    const p = at(o.base + u), q = at(o.base + u + 4), a = { x: p.x + p.nx * l, z: p.z + p.nz * l }, b = { x: q.x + q.nx * l, z: q.z + q.nz * l };
    for (const w of track.walls) if (Math.abs(w.x1 - a.x) < 12 && Math.abs(w.z1 - a.z) < 12) assert.ok(!cuts(a, b, w), `${o.id}: a wall at u ${u} l ${l}`);
  }
});

test('from the bays at the edge of the rest area one looks over the wall down to the city', () => {
  const s = track.stations.find((q) => q.rest), land = createLand(track), out = {};
  for (let u = REST.view.from + 6; u < REST.view.to - 6; u += 12) {
    const e = stationAt(track, s, u, 5, {}), eye = track.heightAt(e.x, e.z) + 1.15; let worst = -9;
    for (let l = 1.3; l > -400; l -= 4) { const p = stationAt(track, s, u, l, out), y = l > 0 ? track.heightAt(p.x, p.z) + 0.1 : Math.max(land.heightAt(p.x, p.z), 0); worst = Math.max(worst, (y - eye) / (5 - l)); }
    assert.ok(worst < Math.tan(-9 / 57.3), `u ${u}: one sees no deeper than ${(Math.atan(worst) * 57.3).toFixed(1)} degrees`);
  }
});

test('the way up to the summit leaves the road over the pass, behind the rest area', () => {
  assert.equal(track.routeOf(summit.def.from.at), pass); assert.ok(summit.def.from.at > rest.def.to.at + rest.def.to.taper);
  assert.equal(track.routeOf(summit.def.to.at), pass); assert.ok(summit.def.to.at > summit.def.from.at + 500);
  assert.equal(track.through(summit.base + 900), summit.base + 900, 'traffic of its own'); assert.ok(Math.abs(track.gap(summit.def.from.at - 60, summit.base + 200) - 260) < 1e-6 && Math.abs(track.gap(summit.base + summit.length - 50, summit.def.to.at + 30) - 80) < 1e-6);
});

test('the land stays below every road and close under those without a bridge', () => {
  const land = createLand(track);
  for (const o of track.routes) for (let u = 12; u < o.length; u += 23) {
    const p = at(o.base + u), bridge = (o.def.bridges ?? []).some(([a, b]) => u > a - 1 && u < b + 1), near = (pass.lat[Math.round(u)] < 45 && o === pass) || (o === rest && track.stations.some((s) => s.rest && Math.abs(track.apart(o.base + u, s.at)) < 165)); // under its yard the land lies deep, for the deck
    for (const l of [-o.half, 0, o.half]) {
      const x = p.x + p.nx * l, z = p.z + p.nz * l, h = land.heightAt(x, z), y = track.heightAt(x, z);
      assert.ok(h < y - 0.3, `${o.id} ${u}: land over the road by ${h - y}`);
      if (!bridge && !near && !(u > o.length - 220)) assert.ok(h > y - 4, `${o.id} ${u}: road ${y - h} m over the land`);
    }
  }
  for (const [a, b] of pass.def.bridges.slice(1)) { const p = at(pass.base + (a + b) / 2); assert.ok(p.y - land.heightAt(p.x, p.z) > 35, `the great bridge is only ${p.y - land.heightAt(p.x, p.z)} m high`); }
});

test('what crosses above the ring leaves the route free', () => {
  for (const w of waysPlan(track)) for (const q of w.points) { const p = track.project(q.x, q.z); if (track.routeOf(p.dist)) assert.ok(Math.abs(p.lateral) > 12 || q.y - at(p.dist).y > 7 || at(p.dist).y - q.y > 4, `way at ${p.dist}, ${p.lateral} m beside, ${q.y - at(p.dist).y} m above`); }
});

for (const carId of ['kaido86', 'valkor']) test(`${carId}: over the mountains and back to the ring, laps still count`, () => {
  let least = Infinity, most = 0, places = new Set();
  const r = driveLaps(fromLine, { carId, laps: 1, maxTime: 560, drift: false, boost: false, lateral: 8, braking: 6, route: 'mountain', trace: (t, car, p) => { if (track.routeOf(p.dist) === pass) { least = Math.min(least, p.dist - pass.base); most = Math.max(most, p.dist - pass.base); places.add(Math.floor((p.dist - pass.base) / 200)); } } });
  assert.ok(least < pass.open[0] && most > pass.length - 220, `route from ${least} to ${most}`); assert.ok(places.size >= 38);
  assert.ok(r.finished || r.laps.length === 1, `laps ${r.laps}`); assert.equal(r.walls, 0); assert.equal(r.spins, 0);
});

test('kaido86: up through the gate, over the summit and down the other side, without touching anything', () => {
  let least = Infinity, most = 0, y = 0;
  const r = driveLaps(fromLine, { carId: 'kaido86', laps: 1, maxTime: 900, drift: false, boost: false, lateral: 8, braking: 6, route: 'lookout', trace: (t, car, p) => { if (track.routeOf(p.dist) === summit) { least = Math.min(least, p.dist - summit.base); most = Math.max(most, p.dist - summit.base); y = Math.max(y, car.pos.y); } } });
  assert.ok(least < summit.open[0] + 5 && most > summit.length - summit.open[1] - 5, `summit road from ${least} to ${most}`); assert.ok(y > 440);
  assert.ok(r.finished || r.laps.length === 1, `laps ${r.laps}`); assert.equal(r.walls, 0); assert.equal(r.spins, 0);
});

test('boards, lamps and the gate of the summit road stand beside the roads, before it leaves', () => {
  for (const [d] of summitGantries(track)) assert.ok(track.routeOf(d) === pass && d < summit.def.from.at && d > summit.def.from.at - 700);
  const lamps = summitLamps(track); assert.ok(lamps.length > 8);
  for (const l of lamps) { const p = track.project(l.x, l.z); assert.ok(l.y - at(p.dist).y > 4.6, `lamp ${l.y - at(p.dist).y} m over the road`); }
});

test('kaido86: out to the rest area on the right, through it and back, without touching anything', () => {
  let least = Infinity, most = 0, y = 0;
  const r = driveLaps(fromLine, { carId: 'kaido86', laps: 1, maxTime: 620, drift: false, boost: false, lateral: 8, braking: 6, route: 'rest', trace: (t, car, p) => { if (track.routeOf(p.dist) === rest) { least = Math.min(least, p.dist - rest.base); most = Math.max(most, p.dist - rest.base); y = car.pos.y; } } });
  assert.ok(least < rest.open[0] + 5 && most > rest.length - rest.open[1] - 5, `rest road from ${least} to ${most}`); assert.ok(y > 280);
  assert.ok(r.finished || r.laps.length === 1, `laps ${r.laps}`); assert.equal(r.walls, 0); assert.equal(r.spins, 0);
});

test('a run begins at the foot of the mountain route: distance and clock count from there, the way over the line gives no short lap', () => {
  // Its own track: where the game itself starts may move (trackDefs.js).
  const home = buildTrack({ ...track.def, spawn: { d: pass.base + 190, l: -3.6 } }), race = createRace(home), { pos, yaw } = home.spawn, car = { pos: { ...pos }, vel: { x: 0, y: 0, z: 0 }, gear: 1 }, p0 = track.project(pos.x, pos.z).dist;
  for (let i = 0; i < 120; i++) race.update(car, 1 / 120); assert.deepEqual(race.run, { dist: 0, time: 0 }, 'waits for the car');
  let lap = 0; const drive = (from, to, base = 0) => { for (let d = from; d < to; d += 0.5) { const p = at(base + (base ? d : d % L)); car.pos = { x: p.x, y: p.y, z: p.z }; car.vel = { x: p.tx * 30, y: 0, z: p.tz * 30 }; if (race.update(car, 1 / 60)?.type === 'finish') lap++; } };
  drive(p0 - pass.base, pass.length - 20, pass.base); const up = pass.length - 20 - (p0 - pass.base); assert.ok(Math.abs(race.run.dist - up) < 5, `${race.run.dist} of ${up}`); assert.ok(Math.abs(race.run.time - up / 30) < 0.5);
  drive(pass.def.to.at + 20, L + 200); assert.equal(lap, 0); assert.ok(race.run.dist > up + 1900, 'no jump back at the line'); race.reset(); assert.equal(race.run.dist, 0); assert.ok(Number.isFinite(yaw));
});

test('put back on the road: on the route where the car was, not at the last gate of the ring', () => {
  const race = createRace(track), p = at(pass.base + 2000), car = { pos: { x: p.x, y: p.y, z: p.z }, vel: { x: p.tx * 20, y: 0, z: p.tz * 20 }, gear: 3 };
  race.update(car, 1 / 120); const back = race.respawn(), q = track.project(back.pos.x, back.pos.z);
  assert.ok(Math.abs(q.dist - pass.base - 1992) < 2 && Math.abs(q.lateral) < 0.1); assert.ok(Math.cos(back.yaw - Math.atan2(p.tx, p.tz)) > 0.98);
  assert.ok(race.progress > pass.def.from.at && race.progress < pass.def.to.at); assert.equal(race.missed, false);
  race.reset(); assert.ok(Math.hypot(race.respawn().pos.x - track.spawn.pos.x, race.respawn().pos.z - track.spawn.pos.z) < 0.01);
});
