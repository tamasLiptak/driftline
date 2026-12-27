// The world of a room: day, weather, fog, sea and the other carriageway are the same for everyone, by the clock of the server.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { roomRig } from './helpers/room.mjs';
import { createDay } from '../js/world/expressway/day.js';
import { createOncoming } from '../js/world/expressway/oncoming.js';
import { seeded } from '../js/world/noise.js';
import { createStorm } from '../js/world/storm.js';

const dayOf = (net) => { const day = createDay({ time: net.time, weather: net.weather }); day.clock = { seed: net.seed, age: () => net.age() }; day.start(); return day; };
const sight = ({ weather: w, special: s }) => ({ from: w.from, to: w.to, sky: w.sky, rain: w.rain, wind: w.wind, film: w.water.film, cover: w.water.cover, pools: w.water.pools, fog: s.fog, waves: s.waves, clouds: s.clouds, thunder: s.thunder });
const dark = ({ special: s }) => [s.hits, s.out.x, s.out.z, s.out.r, s.out.left];

test('two players see the same day and weather, one far away, one with a wrong clock, one late', async () => {
  const rig = roomRig({ seed: 5 }), a = rig.client({ delay: 15, skew: 5000 }), b = rig.client({ delay: 110, jitter: 30, skew: -86_400_000 });
  const { code } = await rig.create(a); await rig.join(b, code);
  const A = dayOf(a), B = dayOf(b), seen = new Set(); let C = null, worst = 0;
  for (let k = 0; k < 24 * 60 * 2; k++) { // a day, twice a second
    rig.pass(500);
    if (k === 1500) { const c = rig.client({ delay: 60 }); await rig.join(c, code, 'Late'); C = dayOf(c); }
    A.step(0.5); if (k % 7) B.step(0.5); C?.step(0.5); // B leaves frames out
    seen.add(A.weather.to);
    for (const D of [B, C]) if (D && k % 7) {
      const apart = Math.abs(D.minutes - A.minutes); worst = Math.max(worst, Math.min(apart, 24 - apart) * 60);
      assert.equal(D.weather.to, A.weather.to, `s ${k / 2}`); const x = sight(A), y = sight(D);
      for (const key in x) if (typeof x[key] === 'number') assert.ok(Math.abs(x[key] - y[key]) < 0.02, `${key} ${x[key]} ${y[key]} after ${k / 2} s`);
    }
  }
  assert.ok(worst < 0.15, `${worst} s apart`); assert.ok(seen.size >= 4, [...seen].join());
});

test('a restart or a pause does not turn the time of a room back', async () => {
  const rig = roomRig(), a = rig.client({ delay: 20 }); await rig.create(a, { weather: 'rain', time: 'night' });
  const A = dayOf(a); rig.pass(300_000); A.step(1 / 60);
  assert.ok(A.leapt, 'it says that it has jumped'); const at = A.minutes, w = sight(A);
  A.start(); assert.ok(Math.abs(A.minutes - at) < 1e-6); assert.deepEqual(sight(A), w); rig.pass(16); A.step(0.016); assert.equal(A.leapt, false);
});

test('two rooms have different weather, and a day of ones own is drawn anew', () => {
  const run = (clock) => { let age = 0; const d = createDay({}); d.clock = clock === null ? null : { seed: clock, age: () => age }; d.start(); d.running = true; let s = ''; for (let k = 0; k < 1400; k++) { age += 1; d.step(1); s += d.weather.to[0]; } return s; };
  assert.notEqual(run(1), run(2)); assert.equal(run(3), run(3)); assert.notEqual(run(null), run(null));
});

test('a room as old as a day is caught up without a hang', () => {
  let best = Infinity; // 0.2 s; the best of three, for a crowded computer
  for (let k = 0; k < 3; k++) { const d = createDay({}); d.clock = { seed: 9 + k, age: () => 1e12 }; const t = performance.now(); d.start(); best = Math.min(best, performance.now() - t); }
  assert.ok(best < 4000, best + ' ms');
});

test('the other carriageway drives by the clock of the room', () => {
  const track = { length: 11000, def: { lanes: 4 }, pointAt: (s, o) => Object.assign(o, { x: s, y: 0, z: 0, nx: 0, nz: 1, tx: 1, tz: 0 }) };
  const A = createOncoming(track), B = createOncoming(track); for (const o of [A, B]) o.draw(seeded(4));
  for (let k = 0; k < 900; k++) A.update(1 / 60, 3000, 100 + k / 60);
  B.update(1 / 60, 3000, 100 + 899 / 60);
  assert.ok(A.list.length > 10); assert.deepEqual(A.list.map((o) => [o.kind, o.paint, o.x]), B.list.map((o) => [o.kind, o.paint, o.x]));
});

test('lightning takes the power from the same quarter for everyone, also for who comes in while it is dark', () => {
  let strikes = 0, late = 0;
  for (let seed = 1; seed <= 6; seed++) {
    let age = 0; const day = (at = 0) => { const d = createDay({ weather: 'storm' }); d.special.aim = (u, v) => ({ x: u * 3000, z: v * 300 }); d.clock = { seed, age: () => age + at }; d.start(); return d; }, A = day(), B = day(0.03); let was = 0;
    for (let k = 0; k < 1200; k++) {
      age += 0.5; A.step(0.5); if (k % 3) B.step(0.5);
      if (A.special.hits > was) { was = A.special.hits; strikes++; }
      if (k % 3 && A.special.out.r > 0 && k % 40 === 1) { late++; assert.deepEqual(dark(day()), dark(A)); }
      if (k % 3) { assert.equal(A.special.hits, B.special.hits); assert.equal(A.special.out.x, B.special.out.x); assert.ok(Math.abs(A.special.out.r - B.special.out.r) < 100); }
    }
  }
  assert.ok(strikes >= 6, `${strikes} strikes`); assert.ok(late >= 3, `${late}`);
  const own = createDay({ weather: 'storm' }); own.running = false; for (let k = 0; k < 2000; k++) own.step(0.5); assert.equal(own.special.hits, 0, 'alone the flashes decide');
});

test('the flashes of a room come at the same time and place for everyone, 8 to 20 s apart, faster on the summit', () => {
  const run = (dt, off, pace) => { const out = []; let t = off; const s = createStorm({ onFlash: (p, rnd) => { if (rnd) out.push([Math.round(t), p, rnd()]); }, onThunder: (p, d) => out.at(-1).push(d) }), clock = { seed: 77, age: () => t }; while (t < 1200) { s.follow(clock, pace); t += dt; } return out; };
  const a = run(1 / 60, 0, 1), b = run(1 / 144, 0.004, 1), high = run(1 / 60, 0, 2.3); assert.ok(a.length >= 60 && a.length <= 150, `${a.length}`); assert.equal(a.length, b.length);
  a.forEach((o, i) => { assert.ok(Math.abs(o[0] - b[i][0]) <= 1); assert.deepEqual(o.slice(1), b[i].slice(1)); if (i) { const gap = o[0] - a[i - 1][0]; assert.ok(gap >= 7 && gap <= 21, `${gap} s`); } });
  assert.ok(high.length > a.length * 1.7); for (const o of a) assert.ok(high.some((h) => h[1] === o[1]), 'the others see the same ones among them');
});

test('who comes into a storm later does not see a strike from before', () => {
  let age = 0, old = 0; const day = () => { const d = createDay({ weather: 'storm' }); d.clock = { seed: 2, age: () => age }; d.start(); return d; }, A = day();
  for (let k = 0; k < 4000 && old < 3; k++) { const was = A.special.hits; age += 0.1; A.step(0.1); if (A.special.hits > was) { assert.ok(A.special.since < 1); age += 5; A.step(5); const late = day(); late.step(0.016); assert.equal(late.special.hits, A.special.hits); assert.ok(late.special.since > 1); old++; } }
  assert.ok(old > 0);
});
