import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createNitro, SUSTAIN } from '../js/fx/nitro.js';

const DT = 1 / 120;

/** Script of [seconds, firing, held, bar]; returns per-step { t, amount, moment }. */
function run(n, script) {
  const steps = [];
  let t = 0;
  for (const [sec, firing, held, bar] of script) {
    for (let i = 0; i < Math.round(sec / DT); i++, t += DT) {
      const r = n.update(firing, held, bar, DT);
      steps.push({ t, amount: r.amount, moment: r.moment });
    }
  }
  return steps;
}
const at = (steps, t) => steps.find((s) => s.t >= t - 1e-9);
const moments = (steps) => steps.filter((s) => s.moment).map((s) => s.moment);

test('nitro: start kicks to 1 then settles at SUSTAIN', () => {
  const s = run(createNitro(), [[1, true, true, 80]]);
  assert.ok(Math.max(...s.filter((x) => x.t <= 0.1).map((x) => x.amount)) >= 0.95);
  assert.ok(Math.abs(at(s, 0.6).amount - SUSTAIN) <= 0.05, `at 0.6 s: ${at(s, 0.6).amount}`);
  assert.deepEqual(moments(s), ['start']);
});

test('nitro: a gap under 0.6 s resumes without a kick', () => {
  const s = run(createNitro(), [[1, true, true, 80], [0.3, false, true, 60], [1, true, true, 60]]);
  assert.deepEqual(moments(s), ['start', 'end', 'resume']);
  const after = s.filter((x) => x.t >= 1.3);
  assert.ok(Math.max(...after.map((x) => x.amount)) <= 0.4);
});

test('nitro: a gap of 0.6 s or more replays start', () => {
  const s = run(createNitro(), [[1, true, true, 80], [0.65, false, false, 60], [0.5, true, true, 60]]);
  assert.deepEqual(moments(s), ['start', 'end', 'start']);
});

test("nitro: end releases to 0 within 0.3 s, moment 'end'", () => {
  const s = run(createNitro(), [[1, true, true, 80], [0.5, false, false, 40]]);
  assert.deepEqual(moments(s), ['start', 'end']);
  assert.equal(at(s, 1.3).amount, 0);
});

test('nitro: empty only when the bar runs dry while held', () => {
  assert.deepEqual(moments(run(createNitro(), [[1, true, true, 10], [0.2, false, true, 0]])), ['start', 'empty']);
  assert.deepEqual(moments(run(createNitro(), [[1, true, true, 10], [0.2, false, false, 0]])), ['start', 'end']);
  assert.deepEqual(moments(run(createNitro(), [[1, false, true, 5]])), []);
});

test('nitro: never NaN', () => {
  const n = createNitro();
  for (let i = 0; i < 10000; i++) {
    const r = n.update(Math.random() < 0.5, Math.random() < 0.5, [NaN, 0, 50][i % 3], [DT, NaN, -1, 0, 1][i % 5]);
    assert.ok(Number.isFinite(r.amount) && r.amount >= 0 && r.amount <= 1);
  }
});

test('nitro: reset returns to idle', () => {
  const n = createNitro();
  run(n, [[0.05, true, true, 80]]);
  n.reset();
  const s = run(n, [[0.1, false, false, 80]]);
  assert.ok(s.every((x) => x.amount === 0 && x.moment === null));
});
