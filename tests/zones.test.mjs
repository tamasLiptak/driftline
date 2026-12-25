// Drift zones: finding them on every track, judging passes, grades, results.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ALL_TRACKS } from '../js/track/trackDefs.js';
import { buildTrack } from '../js/track/buildTrack.js';
import { GRADES, GRADE_LIMITS, NO_GRADE, trackZones, createZoneJudge, gradeOf, zonePar } from '../js/game/zones.js';
import { DT, createCar, stepCars } from '../js/physics/car.js';
import { buildSpec } from '../js/physics/specs.js';
import { createDrift } from '../js/game/drift.js';
import { createRace } from '../js/game/race.js';
import { createAutopilot } from '../js/game/autopilot.js';

const tracks = ALL_TRACKS.filter((def) => !def.lanes).map((def) => buildTrack(def));

test('an expressway has no graded corners', () => {
  assert.equal(trackZones({ def: { id: 'x', lanes: 4 }, length: 100 }).length, 0);
});

test('GRADES best to worst', () => {
  assert.deepEqual(GRADES, ['S', 'A', 'B', 'C']);
});

test('trackZones: 3-6 sorted zones inside the track, never across the finish or before the start line', () => {
  for (const track of tracks) {
    const zones = trackZones(track);
    const id = track.def.id;
    assert.ok(zones.length >= 3 && zones.length <= 6, `${id}: ${zones.length} zones`);
    let prevEnd = -Infinity;
    for (const z of zones) {
      assert.ok(z.start < z.end, `${z.id} start < end`);
      assert.ok(Math.abs(z.length - (z.end - z.start)) < 1e-9, `${z.id} length`);
      assert.ok(z.start > prevEnd, `${z.id} does not overlap the zone before`);
      prevEnd = z.end;
      if (track.closed) assert.ok(z.start > 0 && z.end < track.length, `${z.id} off the finish line`);
      else assert.ok(z.start >= track.startDist && z.end <= track.length, `${z.id} between start line and finish`);
      // A zone holds a real tight corner.
      let k = 0;
      for (let d = z.start; d <= z.end; d += 1) k = Math.max(k, Math.abs(track.pointAt(d).curvature));
      assert.ok(k > 1 / 60, `${z.id} max curvature ${k}`);
    }
  }
});

test('trackZones: ids from the def corner index, names from def.corners, unique and stable', () => {
  for (const track of tracks) {
    const zones = trackZones(track);
    const ids = new Set();
    for (const z of zones) {
      const m = /^(.+):(\d+)$/.exec(z.id);
      assert.ok(m && m[1] === track.def.id, z.id);
      assert.equal(z.name, track.def.corners[Number(m[2])].name);
      assert.ok(!ids.has(z.id), `duplicate ${z.id}`);
      ids.add(z.id);
    }
    // Cached per track object, and the same for a fresh build of the same def.
    assert.equal(trackZones(track), zones);
    assert.deepEqual(trackZones(buildTrack(track.def)).map((z) => ({ ...z })), zones.map((z) => ({ ...z })));
  }
});

test('trackZones: the hairpins are zones', () => {
  const names = (id) => trackZones(tracks.find((t) => t.def.id === id)).map((z) => z.name);
  assert.ok(names('redline-circuit').includes('Hairpin'));
  assert.ok(names('proving-ground').includes('Hairpin'));
  assert.ok(names('kurogane-pass').every((n) => /^Hairpin \d$/.test(n)), names('kurogane-pass').join());
});

test('gradeOf: limits are inclusive, both limits needed, wall caps at C, nothing gives null', () => {
  const { S, A, B } = GRADE_LIMITS;
  assert.equal(gradeOf(S.normalized, S.coverage, false), 'S');
  assert.equal(gradeOf(S.normalized - 1e-6, S.coverage, false), 'A');
  assert.equal(gradeOf(S.normalized, S.coverage - 1e-6, false), 'A');
  assert.equal(gradeOf(A.normalized, A.coverage, false), 'A');
  assert.equal(gradeOf(A.normalized - 1e-6, 1, false), 'B');
  assert.equal(gradeOf(10, A.coverage - 1e-6, false), 'B');
  assert.equal(gradeOf(B.normalized, B.coverage, false), 'B');
  assert.equal(gradeOf(B.normalized - 1e-6, 1, false), 'C');
  assert.equal(gradeOf(NO_GRADE.normalized, 0, false), 'C');
  assert.equal(gradeOf(0, NO_GRADE.coverage, false), 'C');
  assert.equal(gradeOf(0, 0, false), null);
  assert.equal(gradeOf(NO_GRADE.normalized / 2, NO_GRADE.coverage / 2, false), null);
  assert.equal(gradeOf(5, 1, true), 'C');
  assert.equal(gradeOf(0, 0, true), null);
  assert.ok(S.normalized > A.normalized && A.normalized > B.normalized);
  assert.ok(S.coverage > A.coverage && A.coverage > B.coverage);
});

// ---- the judge on synthetic input
const ZONES = [
  { id: 't:0', name: 'One', start: 100, end: 200, length: 100 },
  { id: 't:1', name: 'Two', start: 400, end: 500, length: 100 },
];
const STEP = 0.25; // m per fixed step

/**
 * Drive from `from` to `to` in STEP steps. `norm(d)` is the drift strength at d (points per step so that a
 * whole zone at strength x gives normalized x), 0 = no drift. Returns the events.
 */
function drive(judge, state, from, to, { norm = () => 0, events = () => null, length = 1000 } = {}) {
  const out = [];
  const dir = to >= from ? 1 : -1;
  const steps = Math.round(Math.abs(to - from) / STEP);
  const perStep = zonePar(ZONES[0]) / (100 / STEP);
  for (let i = 1; i <= steps; i++) {
    let d = from + dir * i * STEP;
    d = ((d % length) + length) % length;
    const x = norm(d);
    state.drift.active = x > 0;
    if (x > 0) state.drift.score += x * perStep;
    else state.drift.score = 0;
    const e = judge.update(state.car, state.drift, events(d), d, DT);
    if (e) out.push({ ...e });
  }
  return out;
}
const fresh = (track = { closed: true, length: 1000 }) => ({
  judge: createZoneJudge(track, ZONES), state: { car: {}, drift: { active: false, score: 0 } },
});

test('judge: enter and exit events, drift through the whole zone', () => {
  const { judge, state } = fresh();
  const ev = drive(judge, state, 50, 260, { norm: (d) => (d >= 95 && d <= 205 ? 0.6 : 0) });
  assert.deepEqual(ev.map((e) => e.type), ['zone-enter', 'zone-exit']);
  assert.equal(ev[0].zone, ZONES[0]);
  const x = ev[1];
  assert.equal(x.zone, ZONES[0]);
  assert.equal(x.grade, 'A');
  assert.equal(x.wall, false);
  assert.ok(x.coverage > 0.99 && x.coverage <= 1, `coverage ${x.coverage}`);
  assert.ok(Math.abs(x.points - 0.6 * zonePar(ZONES[0])) < 0.01 * zonePar(ZONES[0]), `points ${x.points}`);
  assert.equal(x.points, Math.round(x.points));
});

test('judge: half the zone drifted gives half the coverage; a big angle with a multiplier through all of it gives S', () => {
  let { judge, state } = fresh();
  let ev = drive(judge, state, 50, 260, { norm: (d) => (d >= 150 ? 0.6 : 0) });
  assert.ok(Math.abs(ev[1].coverage - 0.5) < 0.02, `coverage ${ev[1].coverage}`);
  assert.equal(ev[1].grade, 'C');
  ({ judge, state } = fresh());
  ev = drive(judge, state, 50, 260, { norm: () => 1.8 });
  assert.equal(ev[1].grade, 'S');
});

test('judge: no drift gives a pass with grade null', () => {
  const { judge, state } = fresh();
  const ev = drive(judge, state, 50, 260);
  assert.equal(ev[1].type, 'zone-exit');
  assert.equal(ev[1].grade, null);
  assert.equal(ev[1].points, 0);
  assert.equal(ev[1].coverage, 0);
  assert.deepEqual(judge.results()[0], { id: 't:0', name: 'One', grade: null, points: 0, coverage: 0, wall: false, passes: 1 });
  assert.equal(judge.overall(), null);
});

test('judge: points of a drift that started before the zone only count from the zone start', () => {
  const { judge, state } = fresh();
  state.drift.active = true;
  const ev = drive(judge, state, 20, 260, { norm: () => 0.6 });
  assert.ok(Math.abs(ev[1].points - 0.6 * zonePar(ZONES[0])) < 0.01 * zonePar(ZONES[0]), `points ${ev[1].points}`);
});

test('judge: a drift that ends inside the zone keeps its points, the next drift adds to them', () => {
  const { judge, state } = fresh();
  // drift - gap (score falls to 0) - drift again
  const ev = drive(judge, state, 50, 260, { norm: (d) => (d > 140 && d < 150 ? 0 : 0.6) });
  assert.ok(Math.abs(ev[1].coverage - 0.9) < 0.02, `coverage ${ev[1].coverage}`);
  assert.ok(Math.abs(ev[1].points - 0.54 * zonePar(ZONES[0])) < 0.02 * zonePar(ZONES[0]), `points ${ev[1].points}`);
});

test('judge: a wall hit in the zone caps the grade at C', () => {
  const { judge, state } = fresh();
  const ev = drive(judge, state, 50, 260, { norm: () => 1.8, events: (d) => (Math.abs(d - 150) < 0.1 ? [{ type: 'wall', impact: 4 }] : null) });
  assert.equal(ev[1].grade, 'C');
  assert.equal(ev[1].wall, true);
  // A light touch does not count, nor a hit outside the zone.
  const b = fresh();
  const ev2 = drive(b.judge, b.state, 50, 260, { norm: () => 1.8, events: (d) => (Math.abs(d - 150) < 0.1 ? [{ type: 'wall', impact: 0.5 }] : Math.abs(d - 80) < 0.1 ? [{ type: 'wall', impact: 9 }] : null) });
  assert.equal(ev2[1].grade, 'S');
});

test('judge: leaving backwards across the start cancels the pass, entering again starts a new one', () => {
  const { judge, state } = fresh();
  let ev = drive(judge, state, 50, 150, { norm: () => 0.6 });
  assert.deepEqual(ev.map((e) => e.type), ['zone-enter']);
  ev = drive(judge, state, 150, 80);
  assert.deepEqual(ev, []);
  ev = drive(judge, state, 80, 260);
  assert.deepEqual(ev.map((e) => e.type), ['zone-enter', 'zone-exit']);
  assert.equal(ev[1].grade, null); // the drift points of the cancelled pass are gone
  assert.equal(judge.results()[0].passes, 1);
});

test('judge: a jump in distance (respawn) cancels the pass without an event', () => {
  const { judge, state } = fresh();
  drive(judge, state, 50, 150, { norm: () => 0.6 });
  state.drift.score = 0;
  assert.equal(judge.update(state.car, state.drift, null, 250, DT), null); // teleport past the end
  const ev = drive(judge, state, 250, 300);
  assert.deepEqual(ev, []);
  assert.equal(judge.results()[0].passes, 0);
});

test('judge: circuit wrap at the finish line, laps give several passes, the best one is kept', () => {
  const zones = [{ id: 'c:0', name: 'After line', start: 3, end: 40, length: 37 }, { id: 'c:1', name: 'Before line', start: 900, end: 990, length: 90 }];
  const judge = createZoneJudge({ closed: true, length: 1000 }, zones);
  const state = { car: {}, drift: { active: false, score: 0 } };
  const run = (from, to, norm) => {
    const out = [];
    for (let d = from; d <= to + 1e-9; d += STEP) {
      const at = d % 1000;
      state.drift.active = norm > 0;
      state.drift.score = norm > 0 ? state.drift.score + norm * zonePar(zones[0]) / (37 / STEP) : 0;
      const e = judge.update(state.car, state.drift, null, at, DT);
      if (e) out.push({ ...e });
    }
    return out;
  };
  // Lap 1 from 850 over the line into the zone after it: no drift.
  let ev = run(850, 1060, 0);
  assert.deepEqual(ev.map((e) => `${e.type} ${e.zone.id}`), ['zone-enter c:1', 'zone-exit c:1', 'zone-enter c:0', 'zone-exit c:0']);
  assert.equal(ev[3].grade, null);
  // Lap 2 through the same zones, drifting hard.
  ev = run(1850, 2060, 1.8);
  assert.equal(ev.length, 4);
  assert.equal(ev[3].grade, 'S');
  // Lap 3: worse again.
  ev = run(2850, 3060, 0.35);
  const r = judge.results();
  assert.equal(r[0].passes, 3);
  assert.equal(r[0].grade, 'S');
  assert.equal(r[1].passes, 3);
  assert.equal(judge.overall(), 'S');
});

test('judge: a pass (open road) never wraps', () => {
  const { judge, state } = fresh({ closed: false, length: 1000 });
  const ev = drive(judge, state, 380, 520, { norm: () => 0.6, length: 1e9 });
  assert.deepEqual(ev.map((e) => `${e.type} ${e.zone.id}`), ['zone-enter t:1', 'zone-exit t:1']);
  assert.equal(judge.update(state.car, state.drift, null, 999.9, DT), null);
  assert.equal(judge.update(state.car, state.drift, null, 0.1, DT), null); // a 999.8 m jump is a teleport
});

test('judge: results and overall, best pass per zone, reset clears everything', () => {
  const { judge, state } = fresh();
  drive(judge, state, 50, 520, { norm: (d) => (d < 300 ? 0.6 : 0.35) }); // One: A, Two: B
  let r = judge.results();
  assert.deepEqual(r.map((x) => x.grade), ['A', 'B']);
  assert.deepEqual(r.map((x) => x.id), ['t:0', 't:1']);
  assert.equal(judge.overall(), 'B'); // mean rank 1.5 rounds to 2
  // Second lap: zone One worse (C), zone Two better (A).
  drive(judge, state, 520, 1520, { norm: (d) => (d < 300 ? (d > 150 ? 0.6 : 0) : 0.6) });
  r = judge.results();
  assert.deepEqual(r.map((x) => [x.grade, x.passes]), [['A', 2], ['A', 2]]);
  assert.equal(judge.overall(), 'A');
  judge.reset();
  assert.deepEqual(judge.results().map((x) => [x.grade, x.passes]), [[null, 0], [null, 0]]);
  assert.equal(judge.overall(), null);
});

test('judge: overall counts a pass without a grade below C', () => {
  const { judge, state } = fresh();
  drive(judge, state, 50, 520, { norm: (d) => (d < 300 ? 0.6 : 0) }); // A and –
  assert.equal(judge.overall(), 'C'); // (1 + 4) / 2 = 2.5 rounds to 3
});

test('judge: update returns reused event objects (no allocation per step)', () => {
  const { judge, state } = fresh();
  const seen = [];
  for (let lap = 0; lap < 2; lap++) {
    for (let d = 50; d <= 260; d += STEP) {
      const e = judge.update(state.car, state.drift, null, d, DT);
      if (e) seen.push(e);
    }
    judge.update(state.car, state.drift, null, 50, DT); // teleport back
  }
  assert.equal(seen.length, 4);
  assert.equal(seen[0], seen[2]);
  assert.equal(seen[1], seen[3]);
});

// ---- a real race with the autopilot
function race(track, drifting) {
  const car = createCar(buildSpec('kaido86'), 'arcade', track.spawn);
  const drift = createDrift(), r = createRace({ ...track, laps: 1 });
  const pilot = createAutopilot(track, drifting ? { drift: true, boost: true, angle: 30, lateral: 11, braking: 6 } : { drift: false, boost: false, lateral: 11, braking: 6 });
  const judge = createZoneJudge(track, trackZones(track));
  const input = { throttle: 0, brake: 0, steer: 0, handbrake: 0, boost: 0, shift: 0, manual: false };
  const grades = [];
  for (let t = 0; t < 200 && !r.finished; t += DT) {
    pilot.control(car, drift, r, input);
    const events = stepCars([car], [input], track, DT);
    drift.update(car, events, pilot.wantBoost, DT);
    r.update(car, DT);
    const e = judge.update(car, drift, events, r.progress, DT);
    if (e?.type === 'zone-exit') grades.push(e.grade);
  }
  return { grades, finished: r.finished };
}

test('autopilot on the Proving Ground: drifting earns A grades, grip driving none better than C', () => {
  const track = tracks.find((t) => t.def.id === 'proving-ground');
  const n = trackZones(track).length;
  const d = race(track, true), g = race(track, false);
  assert.ok(d.finished && g.finished);
  assert.equal(d.grades.length, n);
  assert.equal(g.grades.length, n);
  assert.ok(d.grades.includes('A'), d.grades.join());
  assert.ok(g.grades.every((x) => x === null || x === 'C'), g.grades.join());
});

test('judge: circling inside a zone (donuts) earns neither points nor coverage for ground already covered', () => {
  const { judge, state } = fresh();
  const strong = { norm: (d) => (d >= 95 && d <= 205 ? 2 : 0) };
  drive(judge, state, 50, 120, strong);                    // 20 m into the zone, drifting hard
  for (let k = 0; k < 40; k++) {                            // forty small loops between 110 and 120 m
    drive(judge, state, 120, 110, strong);
    drive(judge, state, 110, 120, strong);
  }
  const ev = drive(judge, state, 120, 260, { norm: () => 0 }); // then straight out without drifting
  const exit = ev.find((e) => e.type === 'zone-exit');
  assert.ok(exit, 'the pass ends with an exit');
  assert.ok(exit.coverage <= 0.21, `coverage ${exit.coverage}`);
  assert.ok(exit.points <= 2 * zonePar(ZONES[0]) * 0.21, `points ${exit.points}`);
  assert.notEqual(exit.grade, 'S');
  assert.notEqual(exit.grade, 'A');
});

test('judge: cancel() drops the pass in progress without an event', () => {
  const { judge, state } = fresh();
  drive(judge, state, 50, 150, { norm: () => 0.6 });
  judge.cancel();
  const ev = drive(judge, state, 150, 260, { norm: () => 0.6 });
  assert.deepEqual(ev.map((e) => e.type), []);
  assert.equal(judge.results()[0].passes, 0);
});
