// Traffic of the expressway: lanes, a free gap, following, hits.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TRACK_DEFS } from '../js/track/trackDefs.js';
import { buildTrack } from '../js/track/buildTrack.js';
import { createTraffic, laneAt, AHEAD, BEHIND, CLEAR_AHEAD, CLEAR_BACK, GAP, HARD, MOST } from '../js/game/traffic.js';
import { createWayThrough } from '../js/game/wayThrough.js';
import { overlap } from '../js/game/contact.js';
import { createRoadEvents } from '../js/game/roadEvents.js';
import { createCar } from '../js/physics/car.js';
import { buildSpec } from '../js/physics/specs.js';

const track = buildTrack(TRACK_DEFS.find((d) => d.lanes)), DT = 1 / 120, L = track.length, lanes = track.def.lanes;
const wrap = (d) => d - L * Math.round(d / L);
function seeded(a) { return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** A car carried along the road at speed v on lateral lat, without physics. */
function carrier(s, lat, v) {
  const car = createCar(buildSpec('kaido86'), 'arcade', { pos: { x: 0, y: 0, z: 0 }, yaw: 0 });
  const o = { car, s, lat, v, put() {
    const p = track.pointAt(o.s);
    car.pos.x = p.x + p.nx * o.lat; car.pos.z = p.z + p.nz * o.lat; car.pos.y = p.y + 0.5;
    car.vel.x = p.tx * o.v; car.vel.z = p.tz * o.v; car.forward.x = p.tx; car.forward.z = p.tz;
  }, move() { o.s = (o.s + o.v * DT) % L; o.put(); } };
  o.put();
  return o;
}

test('a run starts with room around the car and vehicles in their lanes', () => {
  for (let k = 1; k <= 12; k++) {
    const c = carrier(L - 8, 0, 0), t = createTraffic(track, { random: seeded(k) });
    t.reset(c.car.pos.x, c.car.pos.z);
    assert.ok(t.list.length >= 8 && t.list.length <= MOST, `${t.list.length} vehicles`);
    for (const o of t.list) {
      const rel = wrap(o.s - c.s);
      assert.ok(rel < -CLEAR_BACK + 0.1 || rel > CLEAR_AHEAD - 0.1, `one at ${rel}`);
      assert.ok(rel > -BEHIND - 70 && rel < AHEAD + 70);
      assert.equal(o.lat, laneAt(o.lane, lanes));
    }
  }
});

test('other random numbers, other traffic', () => {
  const place = (seed) => { const c = carrier(0, 0, 0), t = createTraffic(track, { random: seeded(seed) }); t.reset(c.car.pos.x, c.car.pos.z); return t.list.map((o) => Math.round(o.s)).join(); };
  assert.equal(place(5), place(5));
  assert.notEqual(place(5), place(6));
});

test('two minutes at 160 km/h: always a free lane, no two in one place, dense and open stretches', () => {
  const c = carrier(0, 30, 44), t = createTraffic(track, { random: seeded(3) }), counts = [];
  t.reset(c.car.pos.x, c.car.pos.z);
  for (let i = 0; i < 120 * 120; i++) {
    c.move();
    t.step(c.car, DT);
    if (i % 40) continue;
    counts.push(t.list.filter((o) => o.rel > 0 && o.rel < 200).length);
    assert.ok(t.list.length <= MOST);
    for (const o of t.list) {
      assert.equal(o.state, 'drive');
      const fork = track.routes.some((r) => [r.def.from.at, r.def.to?.at].some((at) => at < L && Math.abs(wrap(o.s - at)) < 900));
      if (fork || o.road.route) continue; // there they change over: next test
      assert.ok(Math.abs(o.lat - laneAt(o.lane, lanes)) < 0.01);
      assert.ok(o.v > 8 && o.v < 34, `speed ${o.v}`);
      let used = 0;
      for (const p of t.list) {
        const d = track.gap(o.s, p.s);
        if (p !== o && p.road === o.road && p.lane === o.lane) assert.ok(Math.abs(d) > (p.spec.length + o.spec.length) / 2, 'two in one place');
        if (p.road === o.road && d >= 0 && d < 9) used |= 1 << p.lane;
      }
      assert.notEqual(used, 15, `four abreast at ${i * DT} s`);
    }
  }
  counts.sort((a, b) => a - b);
  assert.ok(counts[Math.floor(counts.length * 0.1)] <= 8, `open road: ${counts[Math.floor(counts.length * 0.1)]}`);
  assert.ok(counts[Math.floor(counts.length * 0.9)] >= 12, `dense: ${counts[Math.floor(counts.length * 0.9)]}`);
});

test('from the ring on to the route in the mountains and back: some turn off, all merge, nobody jumps, touches another or drives too fast for the bends', () => {
  const r = track.routes[0], step = 1 / 60;
  let off = 0, back = 0;
  for (const [seed, v] of [[1, 35], [2, 24], [3, 45]]) {
    const c = carrier(3400, 0, 0), t = createTraffic(track, { random: seeded(seed) }), was = new Map();
    let s = 3400, crowd = 0, n = 0;
    const put = () => { c.s = s; c.v = v; c.put(); c.car.pos.y += 40; };
    put(); t.reset(c.car.pos.x, c.car.pos.z);
    for (let i = 0; s < 9400 || s > L; i++) {
      s += v * step;
      if (s > r.def.from.at + 10 && s < 5000) s = r.base + 10;
      if (s > r.base + r.length - 10) s = r.def.to.at;
      put(); t.step(c.car, step);
      if (s > r.base) { n++; crowd += t.list.filter((o) => o.road.route && o.rel > 0 && o.rel < 250).length; }
      const box = (o) => ({ x: o.x, z: o.z, fx: Math.sin(o.yaw), fz: Math.cos(o.yaw), hl: o.spec.length / 2, hw: o.spec.width / 2 });
      for (const o of t.list) {
        const w = was.get(o.id);
        if (w) {
          assert.ok(Math.hypot(o.x - w.x, o.z - w.z) < o.v * step * 1.35 + 0.05, `a jump at ${o.s.toFixed(0)}`);
          if (!w.route && o.road.route) off++;
          if (w.route && !o.road.route) back++;
        }
        was.set(o.id, { x: o.x, z: o.z, route: o.road.route });
        if (o.road.route) assert.ok(Math.abs(track.pointAt(o.s).curvature) * o.v * o.v < 6, `too fast at ${o.s.toFixed(0)}`);
        if (i % 30 === 0) for (const p of t.list) if (p.id < o.id && Math.hypot(p.x - o.x, p.z - o.z) < 20) assert.ok(!overlap(box(o), box(p)), `two in one place at ${o.s.toFixed(0)}`);
      }
    }
    assert.ok(crowd / n > 1.5 && crowd / n < 12, `${(crowd / n).toFixed(1)} ahead in the mountains`);
  }
  assert.ok(off >= 3, `${off} turned off`); assert.ok(back >= 6, `${back} merged`);
});

test('on the road over the summit: now and then a single car, no lorry, none that jumps', () => {
  const r = track.routes[1], step = 1 / 60; let met = 0;
  for (const [seed, v] of [[1, 25], [4, 22]]) {
    const c = carrier(r.def.from.at - 700, 0, 0), t = createTraffic(track, { random: seeded(seed) }), was = new Map(), ids = new Set(); let s = r.def.from.at - 700, crowd = 0, n = 0;
    const put = () => { c.s = s; c.v = v; c.put(); c.car.pos.y += 40; }; put(); t.reset(c.car.pos.x, c.car.pos.z);
    while (s < r.base || s < r.base + r.length - 10) {
      s += v * step; if (s < r.base && s > r.def.from.at + 5) s = r.base + 5; put(); t.step(c.car, step);
      const there = t.list.filter((o) => o.road.route === r); if (s > r.base) { n++; crowd += there.length; }
      for (const o of there) { ids.add(o.id); assert.ok(!o.spec.slow, 'a lorry on the summit road'); assert.ok(Math.abs(track.pointAt(o.s).curvature) * o.v * o.v < 6, `too fast at ${o.s.toFixed(0)}`); }
      for (const o of t.list) { const w = was.get(o.id); if (w) assert.ok(Math.hypot(o.x - w[0], o.z - w[1]) < o.v * step * 1.35 + 0.05, `a jump at ${o.s.toFixed(0)}`); was.set(o.id, [o.x, o.z]); }
    }
    met += ids.size; assert.ok(crowd / n < 3.5, `${(crowd / n).toFixed(1)} around`);
  }
  assert.ok(met >= 2 && met < 20, `${met} met`);
});

test('a car that stands in a lane: the others brake behind it or pass', () => {
  const c = carrier(300, laneAt(1, lanes), 0), t = createTraffic(track, { random: seeded(9) });
  t.reset(c.car.pos.x, c.car.pos.z);
  let hits = 0, passed = 0;
  const seen = new Map();
  for (let i = 0; i < 40 * 120; i++) {
    c.put();
    if (t.step(c.car, DT)) hits++;
    for (const o of t.list) { if ((seen.get(o.id) ?? 1) < 0 && o.rel > 0) passed++; seen.set(o.id, o.rel); }
  }
  assert.equal(hits, 0, 'nobody rams the player');
  assert.ok(passed >= 5, `${passed} passed`);
  assert.ok(t.list.some((o) => o.lane === 1 && o.rel < 0 && o.rel > -25 && o.v < 0.5), 'one waits behind');
});

test('a light touch is a nudge, the vehicle drives on in its lane', () => {
  const c = carrier(1000, 0, 27), t = createTraffic(track, { random: seeded(4) });
  t.reset(c.car.pos.x, c.car.pos.z);
  const o = t.list.find((v) => v.kind === 'saloon' && v.rel > 0);
  // Beside it, moving across at 1.5 m/s.
  const p = track.pointAt(o.s);
  c.car.pos.x = o.x + p.nx * 1.7; c.car.pos.z = o.z + p.nz * 1.7; c.car.pos.y = track.heightAt(o.x, o.z) + 0.5;
  c.car.forward.x = p.tx; c.car.forward.z = p.tz;
  c.car.vel.x = o.vel.x - p.nx * 1.5; c.car.vel.z = o.vel.z - p.nz * 1.5;
  const hit = t.step(c.car, DT);
  assert.ok(hit && !hit.hard, 'a soft hit');
  assert.equal(o.state, 'drive');
  assert.ok(Math.abs(o.latV) > 0.1);
  c.car.pos.x += p.nx * 40; c.car.pos.z += p.nz * 40;
  for (let i = 0; i < 600; i++) t.step(c.car, DT);
  assert.ok(Math.abs(o.lat - laneAt(o.lane, lanes)) < 0.1, 'back in its lane');
});

test('a hard hit throws a car off its line: it slides, stays on the road, stops with hazard lights and is taken away', () => {
  let thrown = 0;
  for (let k = 1; k <= 20; k++) {
    const c = carrier(5000 + k * 90, 0, 20), t = createTraffic(track, { random: seeded(k) });
    t.reset(c.car.pos.x, c.car.pos.z);
    const o = t.list.find((v) => v.rel > 90 && v.kind !== 'truck' && v.kind !== 'bus');
    if (!o) continue;
    c.s = (o.s - o.spec.length / 2 - 2.05 + L) % L; c.lat = o.lat + 0.6; c.v = o.v + 18;
    let hit = null;
    const before = c.v;
    for (let i = 0; i < 60 && !hit; i++) { c.move(); hit = t.step(c.car, DT); }
    assert.ok(hit?.hard && hit.impact >= HARD && hit.vehicle === o, 'a hard hit');
    assert.ok(Math.hypot(c.car.vel.x, c.car.vel.z) < before, 'it costs the player speed');
    assert.equal(o.state, 'loose');
    thrown++;
    const id = o.id;
    c.v = 0; c.lat = 30; c.put(); // the player is out of the way
    for (let i = 0; i < 12 * 120; i++) {
      t.step(c.car, DT);
      for (const v of t.list) {
        assert.ok(Number.isFinite(v.x + v.z + v.yaw + v.v));
        assert.ok(Math.abs(track.project(v.x, v.z).lateral) < track.def.width / 2 + 1, 'inside the walls');
      }
    }
    assert.equal(o.state, 'wreck');
    assert.ok(o.hazard && o.id === id);
    c.s = (c.s + 400) % L; c.put(); t.step(c.car, DT);
    assert.ok(!t.list.some((v) => v.id === id), 'gone once the player is far off');
  }
  assert.ok(thrown >= 12, `${thrown} thrown`);
});

test('a hard hit in the mountains: it slides, stays between the rails and stops', () => {
  const r = track.routes[0]; let thrown = 0;
  for (let k = 1; k <= 14; k++) {
    const c = carrier(r.base + 900 + k * 380, 0, 14), t = createTraffic(track, { random: seeded(k) });
    t.reset(c.car.pos.x, c.car.pos.z);
    const o = t.list.find((v) => v.rel > 90 && v.kind !== 'truck' && v.kind !== 'bus');
    if (!o) continue;
    c.s = o.s - o.spec.length / 2 - 2.05; c.lat = o.lat + 0.6; c.v = o.v + 18;
    let hit = null;
    for (let i = 0; i < 60 && !hit; i++) { c.s += c.v * DT; c.put(); hit = t.step(c.car, DT); }
    assert.ok(hit?.hard && hit.vehicle === o, 'a hard hit'); assert.equal(o.state, 'loose'); thrown++; const { id } = o;
    c.v = 0; c.lat = 40; c.put(); c.car.pos.y += 30;
    for (let i = 0; i < 12 * 120; i++) {
      t.step(c.car, DT);
      for (const v of t.list) if (v.state !== 'drive') { const p = track.pointAt(v.s); assert.ok(Math.abs((v.x - p.x) * p.nx + (v.z - p.z) * p.nz) < 6.5, `outside at ${v.s.toFixed(0)}`); }
    }
    assert.ok(o.id !== id || o.state === 'wreck', o.state); // or it was taken away
  }
  assert.ok(thrown >= 8, `${thrown} thrown`);
});

test('a truck hardly moves, but stops', () => {
  for (let k = 1; k < 60; k++) {
    const c = carrier(700, 0, 20), t = createTraffic(track, { random: seeded(k) });
    t.reset(c.car.pos.x, c.car.pos.z);
    const o = t.list.find((v) => v.kind === 'truck' && v.rel > 90);
    if (!o) continue;
    c.s = o.s - o.spec.length / 2 - 2.05; c.lat = o.lat; c.v = o.v + 14;
    let hit = null;
    for (let i = 0; i < 60 && !hit; i++) { c.move(); hit = t.step(c.car, DT); }
    assert.ok(hit?.hard);
    assert.equal(o.state, 'drive');
    assert.ok(o.hazard);
    c.lat = 30; c.v = 0; c.put();
    for (let i = 0; i < 1500; i++) t.step(c.car, DT);
    assert.equal(o.v, 0);
    return;
  }
  assert.fail('no truck in 60 runs');
});

test('after a respawn there is room, and the rest of the traffic stays', () => {
  const c = carrier(2000, 0, 0), t = createTraffic(track, { random: seeded(8) });
  t.reset(c.car.pos.x, c.car.pos.z);
  c.v = 40;
  for (let i = 0; i < 600; i++) { c.move(); t.step(c.car, DT); }
  const far = new Set(t.list.filter((o) => o.rel > CLEAR_AHEAD + 5).map((o) => o.id));
  t.makeRoom(c.car.pos.x, c.car.pos.z);
  for (const o of t.list) assert.ok(!(wrap(o.s - c.s) > -CLEAR_BACK && wrap(o.s - c.s) < CLEAR_AHEAD));
  for (const id of far) assert.ok(t.list.some((o) => o.id === id));
  assert.ok(GAP > 20);
});

test('alone the traffic drives as it always did, to the centimetre (the rooms share this simulation)', () => {
  let sum = 0; const add = (v) => { sum = (Math.imul(sum, 31) + Math.round(v * 100)) | 0; };
  for (const [seed, s0, lat, v] of [[1, 300, 0, 30], [2, 3400, 3.5, 24], [3, 9000, -3.5, 40]]) {
    const c = carrier(s0, lat, v), t = createTraffic(track, { random: seeded(seed) }); t.reset(c.car.pos.x, c.car.pos.z);
    for (let k = 0; k < 20 / DT; k++) { c.move(); t.step(c.car, DT); if (k % 240 === 0) for (const o of t.list) { add(o.s); add(o.lat); add(o.v); add(o.yaw); } }
  }
  assert.equal(sum, 206849700);
});

test('high traffic in front of closed lanes: a queue, but it never stands for good', () => {
  for (const [seed, kind, count] of [[1, 'breakdown', 1], [2, 'roadworks', 1], [3, 'roadworks', 2], [4, 'accident', 2]]) {
    const random = seeded(seed), w = createRoadEvents(track, { random }), t = createTraffic(track, { random, works: w }), spot = w.spots.filter((p) => p.right && p.where === 'open' && p.room > 200 && p.s > 5200 && p.s < 8500)[seed * 5], c = carrier(spot.s - 60, 30, 0); let passed = 0;
    t.setLevel('high'); w.reset(c.car.pos.x, c.car.pos.z); w.make(spot, { kind, side: -1, count }); t.reset(c.car.pos.x, c.car.pos.z); const was = new Map(), still = new Map();
    for (let i = 0; i < 150 * 120; i++) {
      t.step(c.car, DT); if (i % 60) continue;
      for (const o of t.list) { if (i > 90 * 120 && was.get(o.id) < 0 && wrap(o.s - spot.s) >= 0) passed++; was.set(o.id, wrap(o.s - spot.s)); const s = o.v < 0.3 ? (still.get(o.id) ?? 0) + 0.5 : 0; still.set(o.id, s); assert.ok(s < 20, `${kind}, ${count} closed: one stands for ${s} s`); }
    }
    assert.ok(passed > 7, `${kind}, ${count} closed: ${passed} got past in the last minute`);
  }
});

test('none, low, medium, high: fewer or more vehicles; up to medium a lane is always free, at high many drive staggered and there is a way through', () => {
  const mean = {};
  for (const level of ['none', 'low', 'medium', 'high']) {
    let n = 0, sum = 0, passed = 0, looks = 0, open = 0, bare = 0, road = 0, cars = 0, pairs = 0, tight = 0; const way = createWayThrough(lanes, 160);
    for (const seed of [1, 2]) {
      const random = seeded(seed), w = createRoadEvents(track, { random }), t = createTraffic(track, { random, works: w }), c = carrier(5200, 30, 38);
      t.setLevel(level); w.reset(c.car.pos.x, c.car.pos.z); t.reset(c.car.pos.x, c.car.pos.z);
      for (let i = 0; i < 90 * 120; i++) {
        c.move(); w.step(c.car, t.list, DT); t.step(c.car, DT); if (i % 40) continue;
        n++; sum += t.list.length; assert.ok(t.list.length <= (level === 'high' ? 98 : MOST));
        if (level === 'high' && !t.ownRoad.route && i > 1200) { // no stretch without anybody, also past closed lanes
          let from = 0; for (const o of t.list.filter((v) => v.road === t.ownRoad && v.rel > 0 && v.rel < 450).sort((a, b) => a.rel - b.rel)) { if (o.rel - from > 65) bare += o.rel - from; from = o.rel; } if (450 - from > 65) bare += 450 - from; road += 450;
        }
        if (!w.zones.length && t.ownRoad.lanes === lanes) { looks++; way.clear(); for (const o of t.list) if (o.road === t.ownRoad) way.block(o.rel - 20, o.lat, o.spec, lanes, laneAt); open += way.reach(lanes, 1) === 160; }
        for (const o of t.list) {
          if (o.road.route || o.lane < 0) continue;
          const z = w.zones.find((q) => { const d = wrap(o.s - q.from); return d >= 0 && d <= q.length; }); if (z) { passed++; assert.ok(!(z.mask & (1 << o.lane)) || o.state !== 'drive', 'through closed lanes'); }
          const beside = new Set([o.lane]); for (const p of t.list) if (p.road === o.road && p.lane >= 0 && Math.abs(wrap(p.s - o.s)) < 8) beside.add(p.lane);
          assert.ok(level === 'high' || beside.size < lanes, `${level}: no gap at ${o.s}`);
          if (level === 'high' && i > 1200) { cars++; let g = 99; for (const p of t.list) if (p.road === o.road && p.lane >= 0 && Math.abs(p.lane - o.lane) === 1 && wrap(p.s - o.s) >= 0) g = Math.min(g, wrap(p.s - o.s) - (p.spec.length + o.spec.length) / 2); if (g < 0) pairs++; else if (g > 3 && g < 9) tight++; }
          for (const p of t.list) assert.ok(p === o || p.road !== o.road || p.lane !== o.lane || Math.abs(wrap(p.s - o.s)) > (p.spec.length + o.spec.length) / 2, `${level}: two in one place`);
        }
      }
    }
    mean[level] = sum / n; assert.ok(!road || bare / road < 0.03, `${level}: ${bare} m of ${road} without traffic`); assert.ok(!looks || open / looks > 0.9, `${level}: a way through in ${open} of ${looks}`); if (level === 'high') assert.ok(pairs && pairs / cars < 0.2 && tight / cars > 0.12, `of ${cars}: ${pairs} side by side, ${tight} staggered with a narrow gap`); if (level === 'high') assert.ok(passed > 20 && looks > 100, `${passed} passed an event, ${looks} looks`);
  }
  assert.equal(mean.none, 0); assert.ok(mean.low < mean.medium * 0.75 && mean.high > mean.medium * 1.7, JSON.stringify(mean));
});

test('the way through: between two rows, but not where the gap is too short', () => {
  const way = createWayThrough(lanes, 100), car = { length: 4.5, width: 1.8 }, put = (rows) => { way.clear(); for (const [d, free] of rows) for (let k = 0; k < lanes; k++) if (k !== free) way.block(d, laneAt(k, lanes), car, lanes, laneAt); return way.reach(lanes, 6); };
  assert.equal(put([[30, 1], [60, 1]]), 100); assert.equal(put([[30, 1], [52, 2]]), 100); assert.ok(put([[30, 1], [42, 2]]) < 50); assert.ok(put([[30, -1]]) < 30);
});
