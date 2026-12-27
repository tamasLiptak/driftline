// Road events of a room: the same roadworks, breakdowns and accidents for everyone, and what is knocked over lies in the same place.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { roomRig } from './helpers/room.mjs';
import { driver, drive } from './helpers/roomDrive.mjs';
import { TRACK_DEFS } from '../js/track/trackDefs.js';
import { buildTrack } from '../js/track/buildTrack.js';
import { APART } from '../js/game/roadEvents.js';
import { EVENTS_ERA, PER_ERA } from '../js/game/eventShare.js';

const track = buildTrack(TRACK_DEFS.find((d) => d.lanes)), L = track.length;
async function room(starts, { delay = 50, jitter = 10, seed = 3 } = {}) {
  const rig = roomRig({ seed }), ps = []; let code;
  for (const s of starts) { const net = rig.client({ delay, jitter, skew: ps.length * 7777 }); if (code) await rig.join(net, code); else ({ code } = await rig.create(net)); rig.pass(300); ps.push(driver(track, net, { events: true, ...s })); }
  for (const p of ps) p.enter();
  return { rig, ps, code };
}
const near = (p, e) => { const d = track.gap(p.s, e.s1); return d > -200 && d < 650; };
const text = (p, e) => JSON.stringify([e.id, e.kind, e.job, e.side, e.lanes, e.s0, e.s2, e.zone, e.things.map((o) => [o.kind, o.model]), e.people, p.works.bodies.filter((o) => o.event === e.id).map((o) => [o.id, o.look, o.paint])]);
/** Events near both that only one has, or that differ. */
function differ(a, b) { let n = 0; for (const [p, q] of [[a, b], [b, a]]) for (const e of p.works.list) if (near(a, e) && near(b, e)) { const f = q.works.list.find((x) => x.id === e.id); if (!f || text(p, e) !== text(q, f)) n++; } return n; }
/** The first event of a kind that a player will meet, with the player put `back` m before it. */
const meet = (p, kind) => p.works.room.planOf(0).filter((e) => e.spot.s < L);
/** Put into the room, for tests: an event of this kind in a seed that has one early on. */
async function at(kind, back, more = [], ok = () => true) {
  for (let seed = 1; seed < 60; seed++) {
    const { rig, ps, code } = await room([{ s: 300, lat: 1.75, v: 0 }, ...more.map(() => ({ s: 330, lat: -1.75, v: 0 }))], { seed });
    for (const { spot } of meet(ps[0])) {
      for (const p of ps) { p.jump(track.over(spot.s - back)); p.works.reset(p.car.pos.x, p.car.pos.z); }
      const e = ps[0].works.list.find((x) => x.s0 === spot.s); if (e && e.kind === kind && ok(e, ps[0])) return { rig, ps, code, e };
    }
  }
  throw new Error('no ' + kind);
}

test('two or three events on the ring and some in the mountains, far apart, never at the start, others in every selection', async () => {
  const { ps } = await room([{ s: 300, v: 0 }]), { planOf } = ps[0].works.room, all = new Set(); let ring = 0;
  for (let era = 0; era < 200; era++) {
    const plan = planOf(era), on = plan.filter((e) => e.spot.s < L).map((e) => e.spot.s).sort((x, y) => x - y); ring += on.length; assert.ok(plan.length < PER_ERA && on.length >= 1 && on.length <= 5, `${on.length}`); assert.ok(plan.some((e) => e.spot.s >= 1e5));
    for (const s of on) { assert.ok(s > 100 && s < L - 500); all.add(s); } on.forEach((s, i) => { if (i) assert.ok(s - on[i - 1] > APART[0] - 400, `${s - on[i - 1]} m`); }); assert.equal(new Set(plan.map((e) => e.id)).size, plan.length);
  }
  assert.ok(ring / 200 > 1.6 && ring / 200 < 3.4, `${ring / 200} a lap`); assert.ok(all.size > 120);
});

test('who drives together meets the same events, over several selections, and the traffic gets past for both', async () => {
  let met = 0; const seen = new Set();
  for (const seed of [3, 4]) {
    const { rig, ps } = await room([{ s: 300, lat: 1.75, v: 48 }, { s: 240, lat: -1.75, v: 48 }], { seed }); let bad = 0, n = 0; for (const p of ps) p.net.on('works', () => {});
    for (const p of ps) p.car.pos.y += 0; // carried: they pass through what stands there
    drive(rig, ps, EVENTS_ERA * 1.4, (t, k) => { if (k % 30) return; n++; const d = differ(ps[0], ps[1]); if (d) bad++; for (const e of ps[0].works.list) if (near(ps[0], e)) seen.add(seed + ':' + e.id); });
    met += seen.size; assert.ok(bad <= n * 0.01, `${bad} of ${n} looks`);
  }
  assert.ok(seen.size >= 5, `${seen.size} events`); assert.ok(met);
});

test('nothing comes or goes before the eyes of anybody when the selection changes', async () => {
  let kept = 0, waited = 0;
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const { rig, ps } = await room([{ s: 300, lat: 1.75, v: 0 }, { s: 330, lat: -1.75, v: 0 }], { seed }), [a, b] = ps;
    const old = a.works.room.planOf(0).find((e) => e.spot.s < L), fresh = a.works.room.planOf(1).find((e) => e.spot.s < L && Math.abs(track.gap(e.spot.s, old.spot.s)) > 1700);
    rig.pass((EVENTS_ERA - 8) * 1000 - (a.net.age() * 1000)); a.jump(track.over(old.spot.s - 200)); a.works.reset(a.car.pos.x, a.car.pos.z); b.jump(track.over((fresh ?? old).spot.s - 300)); b.works.reset(b.car.pos.x, b.car.pos.z);
    drive(rig, ps, 3); const had = a.works.list.map((e) => e.id).filter((id) => near(a, a.works.list.find((e) => e.id === id))); assert.ok(had.includes(old.id));
    drive(rig, ps, 12); for (const id of had) assert.ok(a.works.list.some((e) => e.id === id), 'it still stands'); kept++;
    if (fresh) { assert.ok(!b.works.list.some((e) => e.id === fresh.id), 'it did not come up in front of the car'); waited++; }
    // Now each drives to the other: the old one stands there for the second too, the new one is missing for the first as well.
    b.jump(track.over(old.spot.s - 1400)); b.works.reset(b.car.pos.x, b.car.pos.z); b.v = 40; drive(rig, ps, 22); assert.ok(b.works.list.some((e) => e.id === old.id), 'the second sees the old one'); assert.equal(differ(a, b), 0);
  }
  assert.ok(kept === 6 && waited >= 3, `${waited}`);
});

test('cones that one knocks over fly for the other too and end in the same places; who comes later finds them there', async () => {
  const { rig, ps, code, e } = await at('roadworks', 60, [1]), [a, b] = ps, other = () => b.works.list.find((x) => x.id === e.id); let first = 0, seen = 0;
  a.lat = e.side * 7; b.lat = -e.side * 5; b.v = 0; a.v = 22;
  drive(rig, ps, 6, (t) => { if (!first && e.things.some((o) => o.state === 'fly')) first = t; if (first && !seen && other().things.some((o) => o.state === 'fly')) seen = t; if (a.s > e.s1) a.v = 0; });
  assert.ok(a.knocks > 3, `${a.knocks}`); assert.ok(seen - first < 0.25, `${seen - first} s`); drive(rig, ps, 8);
  const down = e.things.filter((o) => o.turns > 0); assert.ok(down.length >= 3); let far = 0;
  const check = (p) => e.things.forEach((o, i) => { const q = p.works.list.find((x) => x.id === e.id).things[i]; far = Math.max(far, Math.hypot(o.x - q.x, o.z - q.z)); assert.ok(Math.abs(o.uy - q.uy) < 0.05); });
  // A car that slides may hit another one later: what still flies is not compared, but everything has to come to rest.
  const calm = () => { for (let k = 0; k < 40; k++) { drive(rig, ps, 0.5); if (ps.every((p) => p.works.list.find((x) => x.id === e.id).things.every((o) => o.state === 'rest'))) { drive(rig, ps, 0.5); if (e.things.every((o) => o.state === 'rest')) return; } } assert.fail('it never lies still'); };
  calm(); check(b); assert.ok(far < 0.05, `${far} m`);
  const net = rig.client({ delay: 60 }); await rig.join(net, code, 'Late'); const c = driver(track, net, { events: true, s: track.over(e.s0 - 900), lat: -e.side * 5, v: 0 }); c.enter(); ps.push(c); drive(rig, ps, 5); calm(); check(c); assert.ok(far < 0.05, `${far} m for who came late`);
});

test('a broken-down car that one pushes away stands in the same new place for the other', async () => {
  const { rig, ps, e } = await at('breakdown', 60, [1], (e) => e.job === 'alone'), [a, b] = ps, find = (p) => p.works.bodies.find((o) => o.event === e.id && !o.fixed), mine = find(a), theirs = find(b), was = { x: mine.x, z: mine.z };
  a.lat = mine.lat; a.v = 25; b.v = 0; b.lat = -e.side * 5; drive(rig, ps, 1.2); a.drive = (p) => { if (p.hits.length) { p.v = Math.max(0, p.v - 1); p.lat += (-e.side * 1 - p.lat) * 0.03; } }; drive(rig, ps, 9);
  assert.ok(a.hits.length > 0); assert.ok(Math.hypot(mine.x - was.x, mine.z - was.z) > 1, 'it was pushed'); assert.equal(theirs.owner, a.net.id);
  assert.ok(Math.hypot(mine.x - theirs.x, mine.z - theirs.z) < 0.3, `${Math.hypot(mine.x - theirs.x, mine.z - theirs.z)} m`); assert.equal(theirs.state, 'wreck');
});

test('small messages, and rows that make no sense on the track break nothing', async () => {
  const { rig, ps, e } = await at('roadworks', 60, [1]), [a] = ps; let most = 0, bytes = 0; for (const p of ps) { const send = p.net.stats; p.net.on('works', (m) => { most = Math.max(most, m.rows.length); bytes = Math.max(bytes, JSON.stringify(m.rows).length); }); assert.ok(send); }
  a.lat = e.side * 7; a.v = 30; drive(rig, ps, 5); assert.ok(most > 0 && most <= 9 && bytes < 900, `${most} rows, ${bytes} bytes`);
  let r = 7; const rnd = () => (r = (r * 48271) % 2147483647) / 2147483647, n = (x, y) => Math.floor(x + rnd() * (y - x + 1));
  for (let k = 0; k < 4000; k++) {
    const id = rnd() < 0.7 ? e.id : n(1, 1e6), big = () => n(-1e7, 1e7), near_ = (v) => Math.round(v * 100) + n(-3000, 3000), o = e.things[n(0, e.things.length - 1)], kind = n(0, 3);
    const thing = [id, n(0, 199), n(1, 1e6), n(1, 9), rnd() < 0.5 ? near_(o.x) : big(), near_(o.y), rnd() < 0.5 ? near_(o.z) : big(), n(-3200, 3200), n(-1100, 1100), n(-1100, 1100), n(-1100, 1100)];
    const row = kind === 0 ? [id, n(0, 1)] : kind === 1 ? thing : kind === 2 ? [...thing, ...Array.from({ length: 3 }, () => n(-12000, 12000)), n(-3200, 3200), n(-60000, 60000), n(-60000, 60000)] : [id, n(200, 299), n(1, 1e6), n(1, 9), n(0, 1), n(0, 1e8), near_(o.x), near_(o.z), n(-3200, 3200), n(-12000, 12000), n(-12000, 12000), n(-20000, 20000)];
    a.works.room.take([row], rnd(), 2); if (k % 20 === 0) drive(rig, ps, 1 / 60);
  }
  drive(rig, ps, 3); assert.ok(a.works.list.length < 12); for (const x of a.works.list) for (const o of x.things) for (const v of [o.x, o.y, o.z, o.yaw, o.ux, o.uy, o.uz]) assert.ok(Number.isFinite(v)); for (const o of a.works.bodies) for (const v of [o.x, o.z, o.yaw, o.s]) assert.ok(Number.isFinite(v));
});

test('a page that makes up old events cannot fill the road with them', async () => {
  const { rig, ps } = await room([{ s: 300, v: 0 }]), [a] = ps; rig.pass(EVENTS_ERA * 40 * 1000); drive(rig, ps, 1);
  const all = Array.from({ length: 40 * PER_ERA }, (_, i) => [i + 1, 1]); for (let k = 0; k < 20; k++) { a.works.room.take(all, 0, 2); drive(rig, ps, 0.5); }
  assert.ok(a.works.list.length <= 6, `${a.works.list.length} events`); for (const e of a.works.list) for (const f of a.works.list) if (e !== f) assert.ok(Math.abs(track.gap(e.s0, f.s0)) > 500);
});
