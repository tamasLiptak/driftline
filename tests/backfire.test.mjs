import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBackfire } from '../js/car/backfire.js';
import { CAR_SPECS } from '../js/physics/specs.js';

const DT = 1 / 60;

/** Run a throttle script: [seconds, throttle, rpm01]; returns all events with their time. */
function run(bf, script) {
  const events = [];
  let t = 0;
  for (const [sec, throttle, rpm] of script) {
    for (let i = 0; i < Math.round(sec / DT); i++, t += DT) {
      for (const e of bf.update({ throttle, rpm, gear: 3 }, DT)) events.push({ t, ...e });
    }
  }
  return events;
}

const LIFT = (rpm) => [[1, 1, rpm], [2, 0, rpm]];

test('backfire: deterministic for the same seed', () => {
  const a = run(createBackfire(CAR_SPECS.kaido86, 7), LIFT(0.8));
  const b = run(createBackfire(CAR_SPECS.kaido86, 7), LIFT(0.8));
  assert.equal(JSON.stringify(a), JSON.stringify(b));
});

test('backfire: no pops while on throttle', () => {
  const bf = createBackfire(CAR_SPECS.kaido86, 3);
  const script = [];
  for (let k = 0; k < 50; k++) script.push([0.1, 1, 0.2 + 0.016 * k]);
  assert.equal(run(bf, script).length, 0);
});

test('backfire: pops after a lift from high rpm', () => {
  const ev = run(createBackfire(CAR_SPECS.kaido86, 11), LIFT(0.8));
  const inWindow = ev.filter((e) => e.t >= 1 && e.t <= 2.6);
  assert.ok(inWindow.length >= 3, `only ${inWindow.length} pops`);
  for (const e of ev) {
    assert.equal(e.kind, 'pop');
    assert.ok(e.intensity > 0 && e.intensity <= 1, `intensity ${e.intensity}`);
  }
});

test('backfire: V8 fewer and stronger than the four', () => {
  const stats = (spec) => {
    let n = 0, sum = 0;
    for (let s = 1; s <= 20; s++) for (const e of run(createBackfire(spec, s), LIFT(0.8))) { n++; sum += e.intensity; }
    return { count: n / 20, mean: sum / n };
  };
  const four = stats(CAR_SPECS.kaido86), v8 = stats(CAR_SPECS.brawlerV8), six = stats(CAR_SPECS.raijinGt);
  assert.ok(six.count < four.count && six.count > v8.count, `six ${six.count} between V8 ${v8.count} and four ${four.count}`);
  assert.ok(v8.count < four.count, `V8 ${v8.count} vs four ${four.count}`);
  assert.ok(v8.mean > four.mean, `V8 ${v8.mean} vs four ${four.mean}`);
});

test('backfire: no pops at low rpm lift', () => {
  for (let s = 1; s <= 10; s++) assert.equal(run(createBackfire(CAR_SPECS.brawlerV8, s), LIFT(0.3)).length, 0);
});

test('backfire: reset clears pending trains and replays the same sequence', () => {
  const bf = createBackfire(CAR_SPECS.kaido86, 5);
  const first = run(bf, LIFT(0.85));
  bf.reset();
  assert.equal(JSON.stringify(run(bf, LIFT(0.85))), JSON.stringify(first));
});

test('backfire: broken input never throws or emits NaN', () => {
  const bf = createBackfire(CAR_SPECS.kaido86, 9);
  for (let i = 0; i < 5000; i++) {
    const car = { throttle: [NaN, -1, 2, Math.random()][i % 4], rpm: [Infinity, NaN, Math.random()][i % 3], gear: i % 5 - 1 };
    for (const e of bf.update(car, [DT, 0, NaN, -1][i % 4])) assert.ok(Number.isFinite(e.intensity));
  }
});

test('backfire: the first bang of a lift is marked and the strongest of its window', () => {
  let marked = 0;
  for (let s = 1; s <= 20; s++) {
    for (const spec of Object.values(CAR_SPECS)) {
      const ev = run(createBackfire(spec, s), LIFT(0.85));
      const firsts = ev.filter((e) => e.first);
      assert.ok(firsts.length <= 1, 'at most one first bang per lift');
      if (!firsts.length) continue;
      marked++;
      assert.equal(ev[0], firsts[0], 'it opens the window');
      for (const e of ev) assert.ok(e.intensity <= firsts[0].intensity + 1e-9);
    }
  }
  assert.ok(marked >= 48, `only ${marked} of 60 lifts opened with a bang`);
});
