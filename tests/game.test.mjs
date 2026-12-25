import test from 'node:test';
import assert from 'node:assert/strict';
import { createDrift } from '../js/game/drift.js';
import { createRace } from '../js/game/race.js';
import { ALL_TRACKS } from '../js/track/trackDefs.js';
import { buildTrack } from '../js/track/buildTrack.js';

const DT = 1 / 120;

/** Fake CarState: body slip in degrees, speed in km/h, surface per wheel (null = wheel in the air). */
function fakeCar(slipDeg = 0, kmh = 0, surfaces = 'asphalt') {
  const s = Array.isArray(surfaces) ? surfaces : [surfaces, surfaces, surfaces, surfaces];
  const speed = kmh / 3.6, slipAngle = (slipDeg * Math.PI) / 180;
  return {
    pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: speed }, yaw: -slipAngle, flippedTime: 0, groundedCount: 4,
    speed, slipAngle, forwardSpeed: speed * Math.cos(slipAngle),
    wheels: s.map((surface) => ({ surface: surface || 'asphalt', grounded: !!surface })),
  };
}
/** Run `seconds` of updates (at least one step), collect drift events. */
function run(drift, car, seconds, { held = false, events = [] } = {}) {
  const out = [];
  const n = Math.max(1, Math.round(seconds / DT));
  for (let i = 0; i < n; i++) {
    const e = drift.update(car, i === 0 ? events : [], held, DT);
    if (e) out.push({ ...e });
  }
  return out;
}
const wall = (car, impact) => ({ type: 'wall', car, impact, pos: { x: 0, y: 0, z: 0 }, nx: 1, nz: 0 });
/** Fill the bar through drifts, straight and without a running drift at the end. */
function fill(drift, min) {
  while (drift.boost < min) {
    run(drift, fakeCar(45, 100), 1);
    run(drift, fakeCar(0, 100), 0.7);
  }
  return drift;
}

test('initial drift state', () => {
  const d = createDrift();
  assert.deepEqual(
    [d.boostInput, d.active, d.angleDeg, d.side, d.time, d.score, d.multiplier, d.boost, d.bestScore, d.totalScore, d.dry],
    [0, false, 0, 0, 0, 0, 1, 0, 0, 0, false]);
});

test('a drift starts at 12 degrees', () => {
  const d = createDrift();
  assert.deepEqual(run(d, fakeCar(11.9, 80), 1), []);
  assert.equal(d.active, false);
  assert.deepEqual(run(d, fakeCar(12, 80), DT), [{ type: 'start' }]);
  assert.equal(d.active, true);
  assert.equal(d.side, 1);
  const l = createDrift();
  assert.deepEqual(run(l, fakeCar(-12.1, 80), DT), [{ type: 'start' }]);
  assert.equal(l.side, -1);
  assert.ok(Math.abs(l.angleDeg - 12.1) < 1e-6);
});

test('a drift needs more than 35 km/h', () => {
  assert.deepEqual(run(createDrift(), fakeCar(30, 35), 1), []);
  assert.deepEqual(run(createDrift(), fakeCar(30, 34.9), 1), []);
  assert.deepEqual(run(createDrift(), fakeCar(30, 35.1), DT), [{ type: 'start' }]);
});

test('a drift needs two grounded wheels on asphalt, wet or curb', () => {
  const starts = (s) => run(createDrift(), fakeCar(30, 80, s), DT).length === 1;
  assert.ok(starts(['asphalt', 'wet', 'grass', 'gravel']));
  assert.ok(starts(['grass', 'curb', 'curb', 'grass']));
  assert.ok(!starts(['asphalt', 'grass', 'grass', 'gravel']));
  assert.ok(!starts(['asphalt', null, null, null]));
  assert.ok(!starts('grass'));
});

test('a drift ends clean after 0.6 s without the condition and keeps the boost', () => {
  for (const [slip, kmh, surf] of [[5, 80, 'asphalt'], [30, 30, 'asphalt'], [30, 80, 'grass']]) {
    const d = createDrift();
    run(d, fakeCar(30, 80), 1);
    const bar = d.boost;
    assert.ok(bar > 0);
    assert.deepEqual(run(d, fakeCar(slip, kmh, surf), 0.59), []);
    assert.equal(d.active, true);
    assert.equal(d.boost, bar, 'no growth while the condition is missing');
    const [e, ...rest] = run(d, fakeCar(slip, kmh, surf), 0.04);
    assert.equal(rest.length, 0);
    assert.equal(e.type, 'end');
    assert.equal(e.reason, 'clean');
    assert.equal(d.boost, bar);
    assert.equal(d.active, false);
    assert.ok(e.score > 0);
    assert.equal(d.totalScore, e.score);
    assert.equal(d.bestScore, e.score);
  }
});

test('a short gap does not end the drift', () => {
  const d = createDrift();
  run(d, fakeCar(30, 80), 1);
  for (let i = 0; i < 5; i++) {
    assert.deepEqual(run(d, fakeCar(3, 80), 0.5), []);
    assert.deepEqual(run(d, fakeCar(30, 80), 0.1), []);
  }
  assert.equal(d.active, true);
  assert.equal(d.multiplier, 1);
});

test('above 100 degrees ends as a spin: the score is lost, the boost stays', () => {
  const d = createDrift();
  run(d, fakeCar(40, 80), 1);
  assert.deepEqual(run(d, fakeCar(99.9, 80), 0.2), []);
  assert.equal(d.active, true);
  const bar = d.boost;
  assert.ok(bar > 0);
  const ev = run(d, fakeCar(-100.1, 80), DT);
  assert.equal(ev.length, 1);
  assert.equal(ev[0].reason, 'spin');
  assert.equal(d.boost, bar);
  assert.equal(d.score, 0);
  assert.equal(d.totalScore, 0);
  // The rest of the same spin is not a new drift, a real new drift is.
  assert.deepEqual(run(d, fakeCar(170, 70), 0.2), []);
  assert.deepEqual(run(d, fakeCar(60, 60), 0.2), []);
  run(d, fakeCar(2, 60), 0.1);
  assert.deepEqual(run(d, fakeCar(30, 60), DT), [{ type: 'start' }]);
});

test('rolling backwards ends as a spin', () => {
  const d = createDrift();
  run(d, fakeCar(40, 80), 1);
  const bar = d.boost;
  const car = fakeCar(0, 5); // slipAngle reads 0 at low speed
  car.forwardSpeed = -1.4;
  const ev = run(d, car, DT);
  assert.equal(ev.length, 1);
  assert.equal(ev[0].reason, 'spin');
  assert.equal(d.boost, bar);
  // Reversing without a drift gives no event at all.
  assert.deepEqual(run(createDrift(), car, 1), []);
});

test('the bar rises during a drift, faster with angle up to 45 degrees and with speed', () => {
  const p = (deg, kmh) => {
    const d = createDrift();
    run(d, fakeCar(deg, kmh), 1);
    return d.boost;
  };
  assert.ok(p(20, 80) < p(30, 80) && p(30, 80) < p(44, 80) && p(44, 80) < p(45, 80));
  assert.equal(p(45, 80), p(60, 80));
  assert.equal(p(45, 80), p(90, 80));
  assert.ok(p(30, 50) < p(30, 80) && p(30, 80) < p(30, 110));
});

test('40 degrees at 80 km/h for 3 s charges 25 to 35', () => {
  const d = createDrift();
  run(d, fakeCar(40, 80), 3);
  assert.equal(d.active, true, 'no need to finish the drift');
  assert.ok(d.boost >= 25 && d.boost <= 35, `${d.boost}`);
});

test('the bar is capped at 100', () => {
  const d = createDrift();
  run(d, fakeCar(60, 140), 30);
  assert.equal(d.boost, 100);
});

test('boost fires in the same drift that charges it, and the drift goes on', () => {
  const d = createDrift(), car = fakeCar(45, 80);
  run(d, car, 2);
  const bar = d.boost, score = d.score;
  assert.deepEqual(run(d, car, 0.3, { held: true }), []);
  assert.equal(d.boostInput, 1);
  assert.equal(d.active, true);
  assert.ok(d.boost < bar && d.score > score);
});

test('even the best drift burns the bar empty, then stays off until the button is pressed again', () => {
  const d = createDrift(), car = fakeCar(60, 200); // highest charge there is
  run(d, car, 10);
  assert.equal(d.boost, 100);
  let t = 0, flips = 0, last = 1;
  for (; t < 20; t += DT) {
    run(d, car, DT, { held: true });
    if (d.boostInput !== last) { flips++; last = d.boostInput; if (flips === 1) assert.ok(t > 5 && t < 8, `empty after ${t} s`); }
  }
  assert.equal(flips, 1, 'one clean end, no flicker');
  assert.equal(d.dry, true);
  assert.ok(d.boost > 10, 'the drift keeps charging');
  // Lifting the throttle is not a release of the button.
  run(d, { ...car, throttle: 0 }, 0.1, { held: true });
  run(d, car, 0.1, { held: true });
  assert.equal(d.boostInput, 0);
  run(d, car, DT);
  assert.equal(d.dry, false);
  run(d, car, DT, { held: true });
  assert.equal(d.boostInput, 1);
});

test('after running empty in a drift a new press still needs 10 percent', () => {
  const d = createDrift(), car = fakeCar(45, 80);
  run(d, car, 1.5);
  while (!d.dry) run(d, car, DT, { held: true });
  run(d, car, DT);
  run(d, car, 0.3, { held: true });
  assert.ok(d.boost > 0 && d.boost < 10);
  assert.equal(d.boostInput, 0);
  run(d, car, 0.8, { held: true });
  assert.equal(d.boostInput, 1, 'ignites as soon as the bar reaches 10');
});

test('a wall hit of 1.5 m/s ends the drift and keeps the boost it earned', () => {
  const d = createDrift();
  const car = fakeCar(40, 80);
  run(d, car, 1);
  assert.deepEqual(run(d, car, DT, { events: [wall(car, 1.49)] }), []);
  assert.equal(d.active, true);
  const bar = d.boost;
  assert.ok(bar > 5);
  const ev = run(d, car, DT, { events: [{ type: 'shift', car, gear: 3 }, wall(car, 1.5)] });
  assert.equal(ev.length, 1);
  assert.equal(ev[0].reason, 'wall');
  assert.equal(d.score, 0);
  assert.equal(d.totalScore, 0);
  assert.equal(d.multiplier, 1);
  assert.equal(d.boost, bar);
});

test('a wall hit inside the 0.6 s window still costs the score, not the boost', () => {
  const d = createDrift();
  run(d, fakeCar(40, 80), 1);
  const bar = d.boost;
  run(d, fakeCar(0, 80), 0.4);
  const car = fakeCar(0, 80);
  const ev = run(d, car, 0.5, { events: [wall(car, 5)] });
  assert.equal(ev.length, 1);
  assert.equal(ev[0].reason, 'wall');
  assert.equal(d.totalScore, 0);
  assert.equal(d.boost, bar);
});

test("another car's wall hit is ignored, a hit without a drift gives no event", () => {
  const d = createDrift();
  const car = fakeCar(40, 80);
  run(d, car, 1);
  assert.deepEqual(run(d, car, DT, { events: [wall(fakeCar(0, 80), 9)] }), []);
  assert.equal(d.active, true);
  const idle = fakeCar(0, 80);
  assert.deepEqual(run(createDrift(), idle, DT, { events: [wall(idle, 9)] }), []);
});

test('scraping along a wall does not flood events', () => {
  const d = createDrift();
  const car = fakeCar(30, 80);
  run(d, car, 1);
  const out = [];
  for (let i = 0; i < 120; i++) {
    const e = d.update(car, [wall(car, 3)], false, DT);
    if (e) out.push({ ...e });
  }
  assert.equal(out.length, 1);
  assert.equal(d.score, 0);
});

test('a side change inside 0.6 s keeps the drift and raises the multiplier, max 5', () => {
  const d = createDrift();
  run(d, fakeCar(30, 80), 1);
  assert.equal(d.multiplier, 1);
  for (let i = 0; i < 6; i++) {
    const side = i % 2 ? 1 : -1;
    assert.deepEqual(run(d, fakeCar(0, 80), 0.5), []);
    assert.deepEqual(run(d, fakeCar(30 * side, 80), 0.5), []);
    assert.equal(d.side, side);
    assert.equal(d.multiplier, Math.min(5, i + 2));
  }
  const [e] = run(d, fakeCar(0, 80), 0.7);
  assert.equal(e.reason, 'clean');
  assert.equal(d.multiplier, 1);
});

test('a side change after the drift ended starts over', () => {
  const d = createDrift();
  run(d, fakeCar(30, 80), 1);
  run(d, fakeCar(0, 80), 0.7);
  run(d, fakeCar(-30, 80), 0.5);
  assert.equal(d.multiplier, 1);
});

test('the multiplier raises the score, best and total are kept', () => {
  const a = createDrift(), b = createDrift();
  run(a, fakeCar(30, 80), 2);
  run(b, fakeCar(30, 80), 1);
  run(b, fakeCar(-30, 80), 1);
  assert.ok(b.score > a.score * 1.3);
  const [e1] = run(b, fakeCar(0, 80), 0.7);
  run(b, fakeCar(20, 80), 0.5);
  const [e2] = run(b, fakeCar(0, 80), 0.7);
  assert.equal(b.bestScore, e1.score);
  assert.equal(b.totalScore, e1.score + e2.score);
});

test('firing needs 10 percent to start', () => {
  const d = createDrift();
  run(d, fakeCar(45, 80), 0.5);
  run(d, fakeCar(0, 80), 0.7);
  assert.ok(d.boost > 2 && d.boost < 10);
  const bar = d.boost;
  run(d, fakeCar(0, 80), 1, { held: true });
  assert.equal(d.boostInput, 0);
  assert.equal(d.boost, bar);
  fill(d, 10);
  run(d, fakeCar(0, 80), DT, { held: true });
  assert.equal(d.boostInput, 1);
});

test('firing lasts while held, below 10 percent too, and stops on release', () => {
  const d = fill(createDrift(), 12);
  while (d.boost > 5) {
    run(d, fakeCar(0, 80), DT, { held: true });
    assert.equal(d.boostInput, 1);
  }
  run(d, fakeCar(0, 80), DT);
  assert.equal(d.boostInput, 0);
  const bar = d.boost;
  run(d, fakeCar(0, 80), 0.5, { held: true });
  assert.equal(d.boostInput, 0, 'cannot restart below 10');
  assert.equal(d.boost, bar);
});

test('a full bar drains in 3 s', () => {
  const d = fill(createDrift(), 100);
  assert.equal(d.boost, 100);
  let t = 0;
  do {
    run(d, fakeCar(0, 80), DT, { held: true });
    t += DT;
  } while (d.boostInput && t < 10);
  assert.ok(Math.abs(t - 3) < 0.02, `${t}`);
  assert.equal(d.boost, 0);
  run(d, fakeCar(0, 80), 1, { held: true });
  assert.equal(d.boostInput, 0);
});

test('reset in mid-drift leaves nothing behind', () => {
  for (const keep of [false, true]) {
    const d = fill(createDrift(), 60);
    run(d, fakeCar(30, 80), 0.5, { held: true });
    run(d, fakeCar(-30, 80), 0.5, { held: true });
    const bar = d.boost;
    assert.ok(d.active && d.score > 0 && d.multiplier === 2 && d.boostInput === 1 && bar > 0);
    d.reset(keep);
    assert.deepEqual([d.active, d.angleDeg, d.side, d.time, d.score, d.multiplier, d.boostInput, d.dry],
      [false, 0, 0, 0, 0, 1, 0, false]);
    assert.equal(d.boost, keep ? bar : 0);
    assert.deepEqual(run(d, fakeCar(0, 0), 2), [], 'no late end event');
    assert.equal(d.boost, keep ? bar : 0);
    // A drift to the other side right after the reset is a fresh one.
    assert.deepEqual(run(d, fakeCar(30, 80), DT), [{ type: 'start' }]);
    assert.equal(d.multiplier, 1);
  }
  // A reset also forgets a spin and a wall hit.
  const s = createDrift();
  run(s, fakeCar(30, 80), 0.5);
  run(s, fakeCar(150, 80), 0.1);
  s.reset();
  assert.deepEqual(run(s, fakeCar(30, 80), DT), [{ type: 'start' }]);
  const car = fakeCar(30, 80);
  run(s, car, DT, { events: [wall(car, 5)] });
  s.reset();
  assert.deepEqual(run(s, car, DT), [{ type: 'start' }]);
});

// ---------------------------------------------------------------- race

const track = buildTrack(ALL_TRACKS.find((d) => d.id === 'proving-ground'));
const L = track.length;
const CP = track.checkpoints;

/** Put a fake car on a track. `dist` may run past the lap length or below 0; open tracks extend straight. */
function place(car, dist, speed, lateral = 0, on = track) {
  let p = on.pointAt(dist), extra = 0;
  if (!on.closed) {
    extra = dist < 0 ? dist : dist > on.length ? dist - on.length : 0;
    p = on.pointAt(Math.max(0, Math.min(on.length, dist)));
  }
  car.dist = dist;
  car.pos = { x: p.x + p.nx * lateral + p.tx * extra, y: p.y, z: p.z + p.nz * lateral + p.tz * extra };
  car.vel = { x: p.tx * speed, y: 0, z: p.tz * speed };
  car.yaw = on.yawAt(dist);
  car.speed = Math.abs(speed);
  car.forwardSpeed = speed;
  return car;
}
const trackCar = (dist, on = track) => place(fakeCar(), dist, 0, 0, on);
/** Drive to `to` (unwrapped distance) at `speed` m/s, returns the race events. */
function drive(race, car, to, speed = 40, lateral = 0, on = track) {
  const out = [];
  const dir = Math.sign(to - car.dist);
  while ((to - car.dist) * dir > 1e-9) {
    const step = Math.min(speed * DT, Math.abs(to - car.dist));
    place(car, car.dist + dir * step, dir * speed, lateral, on);
    const e = race.update(car, DT);
    if (e) out.push({ ...e });
  }
  return out;
}

test('the clock starts at the first crossing of the line', () => {
  const race = createRace(track);
  const car = trackCar(-8);
  for (let i = 0; i < 240; i++) race.update(car, DT);
  assert.equal(race.running, false);
  assert.equal(race.lapTime, 0);
  assert.equal(race.lap, 1);
  drive(race, car, -0.5);
  assert.equal(race.running, false);
  drive(race, car, 4);
  assert.equal(race.running, true);
  assert.equal(race.nextCheckpoint, 0);
  assert.ok(Math.abs(race.lapTime - 0.1) < 0.005, `${race.lapTime}`);
  assert.ok(Math.abs(race.progress - 4) < 0.1);
});

test('checkpoints in order, last and best lap are correct', () => {
  const race = createRace({ ...track, laps: 5 });
  const car = trackCar(-8);
  const e1 = drive(race, car, L + 1, 40);
  assert.deepEqual(e1.slice(0, -1), CP.slice(0, -1).map((_, index) => ({ type: 'checkpoint', index })));
  const lap1 = e1.at(-1);
  assert.equal(lap1.type, 'lap');
  assert.equal(lap1.best, true);
  assert.ok(Math.abs(lap1.time - L / 40) < 0.02, `${lap1.time} vs ${L / 40}`);
  assert.equal(race.lap, 2);
  assert.equal(race.lastLap, lap1.time);
  const lap2 = drive(race, car, 2 * L + 1, 50).at(-1);
  assert.equal(lap2.best, true);
  assert.ok(Math.abs(lap2.time - L / 50) < 0.02);
  const lap3 = drive(race, car, 3 * L + 1, 30).at(-1);
  assert.equal(lap3.best, false);
  assert.equal(race.lastLap, lap3.time);
  assert.equal(race.bestLap, lap2.time);
  assert.equal(race.lap, 4);
});

test('a skipped checkpoint blocks the lap until it is passed', () => {
  const race = createRace(track);
  const car = trackCar(-8);
  drive(race, car, CP[2].dist + 5);
  assert.equal(race.nextCheckpoint, 3);
  race.update(place(car, CP[3].dist + 5, 40), DT); // jumped past checkpoint 3
  assert.deepEqual(drive(race, car, L + 5), []);
  assert.equal(race.missed, true);
  assert.equal(race.lap, 1);
  assert.equal(race.nextCheckpoint, 3);
  // Back to the missed one, then the rest of the lap.
  race.update(place(car, CP[3].dist - 10, 0), DT);
  assert.equal(drive(race, car, CP[3].dist + 5)[0].index, 3);
  assert.equal(race.missed, false);
  assert.equal(drive(race, car, L + 5).at(-1).type, 'lap');
  assert.equal(race.lap, 2);
});

test('driving backwards over the line does not count', () => {
  const race = createRace(track);
  const car = trackCar(8);
  race.update(car, DT);
  assert.deepEqual(drive(race, car, -8, 10), []);
  assert.equal(race.running, false);
  drive(race, car, 8);
  assert.equal(race.running, true);
  // Back and forth over the line: no lap, no miss, the clock keeps running.
  const t = race.lapTime;
  assert.deepEqual(drive(race, car, -8, 10), []);
  assert.deepEqual(drive(race, car, 8, 10), []);
  assert.equal(race.lap, 1);
  assert.equal(race.missed, false);
  assert.ok(race.lapTime > t + 3);
  // A whole lap in reverse does not count either.
  assert.deepEqual(drive(race, car, -L - 8, 40), []);
  assert.equal(race.lastLap, null);
});

test('wrong way shows only while really driving against the track', () => {
  const race = createRace(track);
  const car = trackCar(-8);
  drive(race, car, 100);
  assert.equal(race.wrongWay, false);
  drive(race, car, 60, 20);
  assert.equal(race.wrongWay, true);
  drive(race, car, 70, 20);
  assert.equal(race.wrongWay, false);
});

test('respawn gives the last passed checkpoint, else the spawn', () => {
  const race = createRace(track);
  const car = trackCar(-8);
  assert.deepEqual(race.respawn(), track.spawn);
  drive(race, car, 20);
  const line = race.respawn().pos;
  assert.ok(Math.hypot(line.x - CP.at(-1).x, line.z - CP.at(-1).z) < 1e-9);
  drive(race, car, CP[1].dist + 30);
  const r = race.respawn();
  assert.deepEqual(r, { pos: { x: CP[1].x, y: CP[1].y, z: CP[1].z }, yaw: CP[1].yaw });
  r.pos.x = 1e9;
  assert.equal(race.respawn().pos.x, CP[1].x, 'a copy, not track data');
  // Respawning 30 m back changes neither order nor clock.
  const t = race.lapTime;
  race.update(place(car, CP[1].dist, 0), DT);
  assert.equal(race.nextCheckpoint, 2);
  assert.ok(race.lapTime > t);
  assert.deepEqual(drive(race, car, CP[2].dist + 1), [{ type: 'checkpoint', index: 2 }]);
});

test('a checkpoint does not count from far beside the road', () => {
  const race = createRace(track);
  const car = trackCar(-8);
  drive(race, car, 5);
  assert.deepEqual(drive(race, car, CP[0].dist + 10, 40, -60), []);
  assert.equal(race.nextCheckpoint, 0);
});

test('reset returns the race to its initial state', () => {
  const race = createRace(track);
  const car = trackCar(-8);
  drive(race, car, L + 300);
  race.reset();
  assert.deepEqual([race.running, race.lap, race.lapTime, race.lastLap, race.bestLap, race.missed, race.wrongWay],
    [false, 1, 0, null, null, false, false]);
  assert.deepEqual(race.respawn(), track.spawn);
  assert.equal(race.update(place(car, -8, 0), DT), null);
  assert.equal(race.running, false);
  assert.equal(drive(race, car, L + 1).at(-1).best, true);
});

test('boost does not burn without throttle or in reverse', () => {
  const d = fill(createDrift(), 60);
  const car = fakeCar(0, 0);
  for (const [throttle, gear] of [[0, 1], [1, -1]]) {
    Object.assign(car, { throttle, gear });
    run(d, car, 1, { held: true });
    assert.equal(d.boostInput, 0);
    assert.ok(d.boost >= 60, `bar kept at ${d.boost}`);
  }
  Object.assign(car, { throttle: 1, gear: 2 });
  run(d, car, 0.5, { held: true });
  assert.equal(d.boostInput, 1);
  assert.ok(d.boost < 60);
});

test('restart keeps the best lap when asked to', () => {
  const race = createRace(track);
  const car = trackCar(-8);
  drive(race, car, L + 300);
  const best = race.bestLap;
  assert.ok(best > 0);
  race.reset(true);
  assert.deepEqual([race.running, race.lap, race.lastLap, race.bestLap], [false, 1, null, best]);
});

test('reversing out of a wall is no wrong way', () => {
  const race = createRace(track);
  const car = trackCar(-8);
  drive(race, car, 100);
  car.gear = -1;
  drive(race, car, 60, 5);
  assert.equal(race.wrongWay, false);
});

// ---------------------------------------------------------------- race end and open tracks

test('circuit: the last lap emits finish instead of lap', () => {
  const race = createRace(track);
  assert.equal(race.laps, 3);
  assert.equal(race.finished, false);
  assert.equal(race.totalTime, 0);
  const car = trackCar(-8);
  const ev = [...drive(race, car, L + 1, 40), ...drive(race, car, 2 * L + 1, 50), ...drive(race, car, 3 * L + 1, 30)]
    .filter((e) => e.type !== 'checkpoint');
  assert.deepEqual(ev.map((e) => e.type), ['lap', 'lap', 'finish']);
  assert.equal(race.finished, true);
  assert.equal(race.running, false);
  assert.equal(race.lap, 3);
  const laps = [ev[0].time, ev[1].time, race.lastLap];
  assert.ok(Math.abs(laps[2] - L / 30) < 0.02, `last lap ${laps[2]}`);
  assert.ok(Math.abs(race.totalTime - (laps[0] + laps[1] + laps[2])) < 1e-9, `${race.totalTime} vs ${laps}`);
  assert.equal(ev[2].time, race.totalTime);
  assert.equal(race.bestLap, Math.min(...laps));
  assert.equal(ev[2].bestLap, race.bestLap);
});

test('finish fires once and restart clears it', () => {
  const race = createRace(track);
  const car = trackCar(-8);
  const all = drive(race, car, 3 * L + 1, 45);
  assert.equal(all.filter((e) => e.type === 'finish').length, 1);
  const total = race.totalTime, lapTime = race.lapTime, best = race.bestLap;
  // Keep driving and cross the line again: nothing happens, the clocks stay frozen.
  assert.deepEqual(drive(race, car, 4 * L + 1, 45), []);
  assert.equal(race.totalTime, total);
  assert.equal(race.lapTime, lapTime);
  assert.equal(race.finished, true);
  // A reset of the car does not restart the race either.
  race.respawn();
  assert.equal(race.finished, true);
  race.update(place(car, 4 * L - 8, 0), DT);
  assert.deepEqual(drive(race, car, 4 * L + 10), []);
  assert.equal(race.totalTime, total);
  // Restart: a fresh race, the best lap stays.
  race.reset(true);
  assert.deepEqual([race.finished, race.running, race.totalTime, race.lap, race.bestLap], [false, false, 0, 1, best]);
  race.update(place(car, -8, 0), DT);
  car.dist = -8;
  const again = drive(race, car, L + 1, 40).filter((e) => e.type !== 'checkpoint');
  assert.deepEqual(again.map((e) => e.type), ['lap']);
  race.reset();
  assert.equal(race.bestLap, null);
});

const pass = buildTrack(ALL_TRACKS.find((d) => d.id === 'kurogane-pass'));
const S = pass.startDist, PL = pass.length, PCP = pass.checkpoints;

test('pass: clock starts at startDist, finish at the end, missed checkpoint blocks it', () => {
  const race = createRace(pass);
  assert.equal(race.laps, 1);
  const car = trackCar(S - 8, pass);
  for (let i = 0; i < 240; i++) race.update(car, DT);
  assert.equal(race.running, false);
  drive(race, car, S - 0.5, 40, 0, pass);
  assert.equal(race.running, false);
  drive(race, car, S + 4, 40, 0, pass);
  assert.equal(race.running, true);
  assert.ok(Math.abs(race.lapTime - 0.1) < 0.005, `${race.lapTime}`);
  assert.equal(race.totalTime, race.lapTime);
  assert.equal(race.nextCheckpoint, 0);
  // Pass gates 0 and 1, then jump over gate 2.
  assert.deepEqual(drive(race, car, PCP[1].dist + 5, 40, 0, pass), [{ type: 'checkpoint', index: 0 }, { type: 'checkpoint', index: 1 }]);
  race.update(place(car, PCP[2].dist + 5, 40, 0, pass), DT);
  assert.deepEqual(drive(race, car, PL + 5, 40, 0, pass), []);
  assert.equal(race.missed, true);
  assert.equal(race.finished, false);
  assert.equal(race.running, true);
  // Back to the missed gate, then on to the finish.
  race.update(place(car, PCP[2].dist - 10, 0, 0, pass), DT);
  const rest = drive(race, car, PL + 5, 40, 0, pass);
  assert.deepEqual(rest.slice(0, -1), PCP.slice(2, -1).map((_, i) => ({ type: 'checkpoint', index: i + 2 })));
  const fin = rest.at(-1);
  assert.equal(fin.type, 'finish');
  assert.equal(fin.time, race.totalTime);
  assert.equal(race.finished, true);
  assert.equal(race.lastLap, fin.time);
  assert.equal(fin.bestLap, fin.time);
  // A clean run: the time is the distance from the start line to the end of the road.
  const clean = createRace(pass);
  const c = trackCar(S - 8, pass);
  const ev = drive(clean, c, PL + 3, 40, 0, pass);
  assert.equal(ev.at(-1).type, 'finish');
  assert.ok(Math.abs(ev.at(-1).time - (PL - S) / 40) < 0.02, `${ev.at(-1).time} vs ${(PL - S) / 40}`);
  assert.equal(clean.progress, PL);
});

test('pass: reversing over a line does nothing', () => {
  const race = createRace(pass);
  const car = trackCar(S + 8, pass);
  race.update(car, DT);
  // Backwards over the start line: the clock does not start.
  assert.deepEqual(drive(race, car, S - 8, 10, 0, pass), []);
  assert.equal(race.running, false);
  drive(race, car, S + 8, 10, 0, pass);
  assert.equal(race.running, true);
  // Back and forth over it once running: nothing changes, the clock runs on.
  const t = race.totalTime;
  assert.deepEqual(drive(race, car, S - 8, 10, 0, pass), []);
  assert.deepEqual(drive(race, car, S + 8, 10, 0, pass), []);
  assert.ok(race.totalTime > t + 3);
  assert.equal(race.missed, false);
  // A reset before the first gate goes back to the spawn.
  assert.deepEqual(race.respawn(), pass.spawn);
  // All gates but the finish, then appear beyond the finish and reverse over it: no finish.
  drive(race, car, PL - 30, 45, 0, pass);
  assert.equal(race.nextCheckpoint, PCP.length - 1);
  race.update(place(car, PL + 12, 0, 0, pass), DT);
  assert.deepEqual(drive(race, car, PL - 20, 10, 0, pass), []);
  assert.equal(race.finished, false);
  // Forward again: now it counts.
  assert.equal(drive(race, car, PL + 3, 20, 0, pass).at(-1).type, 'finish');
  assert.equal(race.finished, true);
});

test('kurogane-pass: the autopilot finishes the run', async () => {
  const { DT: STEP, CAR_SPECS, createCar, stepCars } = await import('../js/physics/car.js');
  const { createAutopilot } = await import('../js/game/autopilot.js');
  // The spawn stands just before the start line (startDist): the clock starts when the car crosses it.
  const car = createCar(CAR_SPECS.kaido86, 'arcade', pass.spawn);
  const drift = createDrift(), race = createRace(pass), pilot = createAutopilot(pass);
  const input = { throttle: 0, brake: 0, steer: 0, handbrake: 0, boost: 0, shift: 0, manual: false };
  let contact = 0;
  for (let t = 0; t < 300 && !race.finished; t += STEP) {
    pilot.control(car, drift, race, input);
    const events = stepCars([car], [input], pass, STEP);
    if (events.some((e) => e.type === 'wall')) contact += STEP;
    drift.update(car, events, pilot.wantBoost, STEP);
    race.update(car, STEP);
  }
  assert.ok(race.finished, `stuck at ${pilot.dist.toFixed(0)} m`);
  assert.ok(contact < 3, `wall contact ${contact.toFixed(2)} s`);
});

test('a pass finishes even when the road end projects a hair short of the finish gate', () => {
  // The last centreline sample can sit 1 ulp below track.length, so project() never reaches the gate exactly.
  const length = 100, end = length * (1 - Number.EPSILON);
  let x = 0;
  const point = { width: 9, tx: 1, tz: 0 };
  const track = {
    closed: false, laps: 1, length, startDist: 10,
    checkpoints: [{ dist: 50, x: 50, y: 0, z: 0, yaw: 0 }, { dist: length, x: length, y: 0, z: 0, yaw: 0 }],
    points: [point],
    spawn: { pos: { x: 0, y: 0, z: 0 }, yaw: 0 },
    project(px, pz, _hint, out) { out.dist = Math.min(px, end); out.lateral = 0; out.index = 0; out.offRoad = false; return out; },
  };
  const race = createRace(track);
  const car = { pos: { x: 0, y: 0, z: 0 }, vel: { x: 20, y: 0, z: 0 }, gear: 3 };
  let finish = null;
  for (let i = 0; i < 2000 && !finish; i++) {
    x += 20 / 120;
    car.pos.x = x;
    const e = race.update(car, 1 / 120);
    if (e?.type === 'finish') finish = e;
  }
  assert.ok(finish, 'finish event');
  assert.equal(race.finished, true);
});

test('a drift counts on a damp road and through a puddle', () => {
  for (const s of ['damp', 'puddle']) {
    const d = createDrift();
    assert.deepEqual(run(d, fakeCar(20, 80, s), DT), [{ type: 'start' }], s);
  }
});
