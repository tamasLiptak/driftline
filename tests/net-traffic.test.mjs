// The shared traffic of a room: real clients and the real room logic with a delay (helpers/room.mjs), players who drive (helpers/roomDrive.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { roomRig } from './helpers/room.mjs';
import { driver, drive, compare, share, overlaps, weave } from './helpers/roomDrive.mjs';
import { TRACK_DEFS } from '../js/track/trackDefs.js';
import { buildTrack } from '../js/track/buildTrack.js';
import { PER_MESSAGE } from '../js/game/trafficShare.js';
import { gridSpot, GRID_FREE } from '../js/game/grid.js';
import { createRace } from '../js/game/race.js';

const track = buildTrack(TRACK_DEFS.find((d) => d.lanes)), at = (s, lat, v, o = {}) => ({ s, lat, v, drive: weave(v), ...o });
async function room(starts, { delay = 50, jitter = 10, seed = 3, create = {} } = {}) {
  const rig = roomRig({ seed }), ps = []; let code;
  for (const s of starts) { const net = rig.client({ delay, jitter, skew: ps.length * 7777 }); if (code) await rig.join(net, code); else ({ code } = await rig.create(net, create)); rig.pass(300); ps.push(driver(track, net, s)); }
  for (const p of ps) p.enter();
  return { rig, ps, code };
}
/** Drive and compare the first two twice a second, from the third second on. */
function watch(rig, ps, seconds, each = () => {}) {
  const sum = { apart: [], sliding: [], only: 0, both: 0, overlaps: 0 };
  drive(rig, ps, seconds, (t, k) => { each(t, k); if (k < 120 || k % 30) return; const c = compare(track, ps[0], ps[1]); sum.apart.push(...c.apart); sum.sliding.push(...c.sliding); sum.only += c.only; sum.both += c.both; sum.overlaps += overlaps(track, ps[0]) + overlaps(track, ps[1]); });
  return sum;
}

test('two friends side by side see the same vehicles in the same places, at 100 ms there and back and at 200', async () => {
  for (const delay of [50, 100]) for (const seed of [3, 4, 5]) {
    const { rig, ps } = await room([at(300, 1.75, 42), at(292, -1.75, 42)], { delay, seed }), r = watch(rig, ps, 30);
    assert.ok(r.both > 300, `${r.both} seen by both`); assert.ok(r.only <= r.both * 0.02, `${r.only} of ${r.both} seen by one`);
    assert.ok(share(r.apart, 0.95) < (delay > 60 ? 0.6 : 0.4), `95 % within ${share(r.apart, 0.95)} m`); assert.ok(share(r.apart, 0.995) < 1, `${share(r.apart, 0.995)} m`); assert.equal(r.overlaps, 0);
  }
});

test('who comes from behind drives into the traffic of the other, without doubles or gaps', async () => {
  const { rig, ps } = await room([at(2300, 5.25, 25), at(1100, -5.25, 50)]), r = watch(rig, ps, 60);
  assert.ok(track.gap(ps[0].s, ps[1].s) > -200, 'it has come near'); assert.ok(r.both > 200); assert.ok(r.only <= r.both * 0.02); assert.equal(r.overlaps, 0); assert.ok(ps[1].sim.list.length > 8);
});

test('players far apart send each other nothing about their traffic, and never more messages than before', async () => {
  const { rig, ps } = await room([at(300, 1.75, 35), at(6000, 1.75, 35)]); let rows = 0; for (const p of ps) p.net.on('traffic', (m) => { rows += m.rows.length; });
  const before = ps[0].net.stats.sent, t = rig.t; drive(rig, ps, 10); assert.equal(rows, 0); assert.ok((ps[0].net.stats.sent - before) / ((rig.t - t) / 1000) < 21);
  for (const p of ps) assert.ok(p.sim.list.length > 8, 'each has traffic of its own');
});

test('a car hit by one is thrown off for both and ends in the same place', async () => {
  let hard = 0;
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const { rig, ps } = await room([at(1000, 1.75, 30), at(960, -5.25, 30)], { seed }), [a, b] = ps; drive(rig, ps, 3);
    const aim = a.sim.list.filter((o) => o.state === 'drive' && o.rel > 15 && o.rel < 300 && o.lane >= 0 && o.kind !== 'bus' && o.kind !== 'truck').sort((x, y) => x.rel - y.rel)[0]; if (!aim) continue;
    const id = aim.id; let hit = 0, seen = 0; a.drive = (p) => { const o = p.sim.list.find((x) => x.id === id); if (hit) { p.v = Math.max(0, p.v - 0.3); p.lat += (5.2 - p.lat) * 0.02; } else if (o) { p.lat = o.lat; p.v = o.v + 14; } };
    drive(rig, ps, 14, (t) => { if (!hit && a.hits.some((h) => h.id === id)) hit = t; const o = b.sim.list.find((x) => x.id === id); if (hit && !seen && o && o.state !== 'drive') seen = t; });
    if (!hit) continue; hard++;
    assert.ok(seen && seen - hit < 0.25, `seen ${((seen - hit) * 1000).toFixed()} ms later`);
    const x = a.sim.list.find((o) => o.id === id), y = b.sim.list.find((o) => o.id === id); if (!x || !y) continue;
    assert.ok(Math.hypot(x.x - y.x, x.z - y.z) < 0.3, `${Math.hypot(x.x - y.x, x.z - y.z)} m apart at rest`); assert.equal(x.state, y.state);
  }
  assert.ok(hard >= 4, `${hard} hits`);
});

test('a player leaves: the traffic stays where it is and somebody else drives it', async () => {
  const { rig, ps } = await room([at(300, 1.75, 38), at(420, -1.75, 38)]), [a, b] = ps; drive(rig, ps, 12);
  const theirs = a.sim.list.filter((o) => o.owner === b.net.id && Math.abs(o.rel) < 120).map((o) => ({ id: o.id, s: o.s, v: o.v })), all = a.sim.list.length; assert.ok(a.sim.list.some((o) => o.owner === b.net.id));
  b.net.leave(); b.off = true; drive(rig, [a], 1.5);
  assert.ok(a.sim.list.every((o) => o.owner === a.net.id)); assert.ok(a.sim.list.length > all * 0.75, `${a.sim.list.length} of ${all}`);
  for (const w of theirs) { const o = a.sim.list.find((x) => x.id === w.id); assert.ok(o, 'it is still there'); assert.ok(Math.abs(track.gap(w.s, o.s) - w.v * 1.5) < 12); }
});

test('a pause: the others go on with the traffic, and coming back brings no doubles', async () => {
  const { rig, ps } = await room([at(300, 1.75, 30), at(420, -1.75, 30)]), [a, b] = ps; drive(rig, ps, 8); b.paused = true; drive(rig, ps, 5);
  assert.ok(a.sim.list.every((o) => o.owner === a.net.id), 'nobody stands still because its driver is away'); b.paused = false; drive(rig, ps, 1);
  const r = watch(rig, ps, 12); assert.ok(r.only <= Math.max(3, r.both * 0.03), `${r.only} of ${r.both}`); assert.equal(r.overlaps, 0); assert.ok(share(r.apart, 0.95) < 0.5);
});

test('who comes late sees the traffic of the others within a second', async () => {
  const { rig, ps, code } = await room([at(300, 1.75, 34), at(330, -1.75, 34)]); drive(rig, ps, 10);
  const net = rig.client({ delay: 60 }); await rig.join(net, code, 'Late'); drive(rig, ps, 0.5); const c = driver(track, net, at(ps[0].s - 60, 5.25, 34)); c.enter(); ps.push(c); drive(rig, ps, 1);
  const r = compare(track, ps[0], c); assert.ok(r.both > 3); assert.ok(r.only <= 1, `${r.only} of ${r.both}`); assert.equal(overlaps(track, c), 0);
});

test('one of them jumps back to the start: the other keeps the traffic', async () => {
  const { rig, ps } = await room([at(5000, 1.75, 30), at(5100, -1.75, 30)]), [a, b] = ps; drive(rig, ps, 6); const was = b.sim.list.filter((o) => Math.abs(o.rel) < 140).map((o) => o.id);
  a.jump(300); drive(rig, ps, 1.2); for (const id of was) assert.ok(b.sim.list.some((o) => o.id === id)); assert.ok(b.sim.list.every((o) => o.owner === b.net.id)); assert.ok(a.sim.list.length > 8);
});

test('eight in one place: small messages, everybody sees the same', async () => {
  const { rig, ps } = await room(Array.from({ length: 8 }, (_, i) => at(300 + i * 45, i % 2 ? 1.75 : -1.75, 36))); let most = 0; for (const p of ps) p.net.on('traffic', (m) => { most = Math.max(most, m.rows.length); });
  const down = ps[0].net.stats.down, t = rig.t, r = watch(rig, ps, 12); assert.ok(most <= PER_MESSAGE); assert.ok(r.only <= r.both * 0.02); assert.ok(share(r.apart, 0.95) < 0.6);
  assert.ok((ps[0].net.stats.down - down) / (rig.t - t) < 120, 'KB/s'); assert.equal(rig.rooms.stats().players, 8);
});

test('an old page in the room disturbs nobody; a room without traffic passes none on', async () => {
  const { rig, ps } = await room([at(300, 1.75, 30), { s: 360, lat: -1.75, v: 30, old: true }]); drive(rig, ps, 15); assert.ok(ps[0].sim.list.length > 8, 'the old page is not waited for'); assert.ok(ps[0].sim.list.every((o) => o.owner === ps[0].net.id));
  const none = await room([at(300, 1.75, 30), at(330, 0, 30)], { create: { traffic: 'none' } }); let heard = 0; assert.equal(none.ps[1].net.traffic, 'none'); none.ps[1].net.on('traffic', () => { heard++; }); drive(none.rig, none.ps, 2); assert.equal(heard, 0);
});

test('rows that pass the protocol but make no sense on the track change nothing and break nothing', async () => {
  const { rig, ps } = await room([at(300, 1.75, 30)]), { sim } = ps[0]; drive(rig, ps, 2); let r = 1; const rnd = () => (r = (r * 48271) % 2147483647) / 2147483647, n = (a, b) => Math.floor(a + rnd() * (b - a + 1));
  for (let k = 0; k < 4000; k++) {
    const long = rnd() < 0.5, head = [n(1, 60), n(1, 9), n(0, 40), n(0, 0x7fffffff), n(0, rnd() < 0.5 ? 1.2e6 : 1e8)];
    sim.room.take([long ? [...head, n(-1e7, 1e7), n(-1e7, 1e7), n(-3200, 3200), n(-12000, 12000), n(-12000, 12000), n(-20000, 20000)] : [...head, n(-1e4, 1e4), n(0, 1e4), n(-1e4, 1e4)]], rnd());
    if (k % 10 === 0) drive(rig, ps, 1 / 60);
  }
  for (const o of sim.list) for (const v of [o.x, o.y, o.z, o.s, o.v, o.yaw]) assert.ok(Number.isFinite(v)); assert.ok(sim.list.length <= 110); drive(rig, ps, 6); assert.ok(sim.list.every((o) => o.owner === ps[0].net.id), 'what nobody speaks of is gone or driven again');
});

test('a race among the traffic: nobody drives into the grid before GO, then all meet the same vehicles up to the finish', async () => {
  for (const seed of [3, 8]) {
    const { rig, ps, code } = await room([at(900, 1.75, 30), at(860, -1.75, 30), at(9800, 1.75, 30), at(10300, -1.75, 30)], { seed }); drive(rig, ps, 5);
    ps[0].net.sendRace(true); rig.pass(200); const { slots, go } = ps[0].net.race, times = new Map(), races = new Map(); assert.equal(slots.length, 4);
    const grid = (p, n) => { const s = gridSpot(track, n, slots.length).pos, q = track.project(s.x, s.z), front = gridSpot(track, 0, slots.length).pos; p.sim.room.hold({ at: track.project(front.x, front.z).dist, ...GRID_FREE, until: (go - p.net.born) / 1000 + GRID_FREE.after }); p.lat = q.lateral; p.v = 0; p.drive = null; p.jump(q.dist); };
    for (const p of ps) { grid(p, slots.indexOf(p.net.id)); p.hits.length = 0; const race = createRace(track); race.laps = 1; races.set(p, race); }
    const watcher = rig.client({ delay: 50 }); await rig.join(watcher, code, 'Watcher'); let least = Infinity, launched = false, bad = 0, both = 0, looks = 0, over = 0, again = 0;
    for (let k = 0; k < 400 * 60 && times.size < 4; k++) {
      drive(rig, ps, 1 / 60); const toGo = go - ps[0].net.serverNow();
      if (toGo > 0) { for (const p of ps) for (const o of p.sim.list) if (Math.abs(o.rel) < 200) least = Math.min(least, Math.abs(o.rel)); continue; }
      if (!launched) { launched = true; for (const p of ps) { assert.equal(p.hits.length, 0, 'nothing has touched the grid'); races.get(p).launch(); p.drive = weave(46 - slots.indexOf(p.net.id)); } }
      for (const p of ps) { const e = races.get(p).update(p.car, 1 / 60); if (e?.type === 'finish' && !times.has(p)) times.set(p, e.time);
        p.stuck = p.v < 1 ? (p.stuck ?? 0) + 1 : 0; if (p.stuck > 240) { const b = races.get(p).respawn(gridSpot(track, 0, 4)).pos, q = track.project(b.x, b.z); p.stuck = 0; p.lat = q.lateral; p.jump(q.dist); again++; } } // key R
      if (k % 60 === 0 && toGo < -20000) { looks++; const r = compare(track, ps[0], ps[1]); bad += r.only; both += r.both; over += overlaps(track, ps[0]); if (looks === 10) assert.ok(ps[0].sim.list.length > 8, 'the traffic is back'); }
    }
    assert.equal(least, Infinity, `${least} m`); assert.equal(times.size, 4, 'all come in'); assert.ok(again <= 6, `${again} times back on the road`); for (const s of times.values()) assert.ok(s > 200 && s < 390, `${s} s`); assert.ok(looks > 100 && both > 300 && bad <= both * 0.02, `${bad} of ${both}`); assert.equal(over, 0); watcher.leave();
  }
});

test('a turn beyond all reason is refused, so a vehicle can always be taken over', async () => {
  const { rig, ps } = await room([at(300, 1.75, 30), at(330, -1.75, 30)]); drive(rig, ps, 4); const [a] = ps, o = a.sim.list.find((x) => x.state === 'drive'), had = [o.owner, o.turn, a.sim.list.length];
  const row = (id) => [id, 9, 1e9, 128, Math.round(o.s * 100), 0, 2000, 0]; a.sim.room.take([row(o.id), row(987654321)], 0);
  assert.deepEqual([o.owner, o.turn, a.sim.list.length], had);
});

test('low and high traffic belong to the room: both friends see the same, more or less of it', async () => {
  const mean = {};
  for (const traffic of ['low', 'medium', 'high']) {
    const { rig, ps } = await room([at(300, 1.75, 42), at(292, -1.75, 42)], { create: { traffic } }); let n = 0, sum = 0; assert.equal(ps[1].net.traffic, traffic);
    const r = watch(rig, ps, 30, (t, k) => { if (k % 30 === 0) { n++; sum += ps[1].sim.list.length; } }); mean[traffic] = sum / n;
    assert.ok(r.only <= r.both * 0.02, `${traffic}: ${r.only} of ${r.both} seen by one`); assert.ok(share(r.apart, 0.95) < 0.6, `${traffic}: ${share(r.apart, 0.95)} m`); assert.equal(r.overlaps, 0);
  }
  assert.ok(mean.low < mean.medium * 0.8 && mean.high > mean.medium * 1.5, JSON.stringify(mean));
});
