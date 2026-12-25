// Tire squeal habituation, squeal grain plan and reverb environments (pure helpers of js/audio/audio.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHabituation, createGrainPlan, ENVIRONMENTS, makeImpulse, seededRandom, createAudio } from '../js/audio/audio.js';

const DT = 1 / 60;
const run = (h, seconds, slip, angle) => { for (let t = 0; t < seconds; t += DT) h.step(slip, angle, DT); return h; };

test('habituation: a steady drift settles about 6 dB lower and darker within 3 s', () => {
  const h = createHabituation();
  run(h, 1, 0.8, 0.5);
  assert.ok(h.level > 0.75, `after 1 s still mostly fresh, got ${h.level}`);
  run(h, 2, 0.8, 0.5);
  assert.ok(h.level < 0.56, `after 3 s near -6 dB, got ${h.level}`);
  assert.ok(h.level >= 0.5, 'never below the floor');
  assert.ok(h.bright < 0.62, `darker, got ${h.bright}`);
});

test('habituation: small wobble still counts as steady', () => {
  const h = createHabituation(), random = seededRandom(3);
  for (let t = 0; t < 4; t += DT) h.step(0.8 + (random() - 0.5) * 0.06, 0.5 + (random() - 0.5) * 0.08, DT);
  assert.ok(h.level < 0.6, `got ${h.level}`);
});

test('habituation: a direction change or a slip change brings the squeal back quickly', () => {
  const flip = run(createHabituation(), 4, 0.8, 0.5);
  for (let t = 0; t < 0.3; t += DT) flip.step(0.8, 0.5 - (t / 0.3), DT); // swing to the other side in 0.3 s
  assert.ok(flip.level > 0.85, `direction change, got ${flip.level}`);

  const slip = run(createHabituation(), 4, 0.8, 0.5);
  run(slip, 0.25, 0.4, 0.5);
  assert.ok(slip.level > 0.85, `slip change, got ${slip.level}`);

  const rest = run(createHabituation(), 4, 0.8, 0.5);
  run(rest, 2, 0, 0);
  assert.ok(rest.level > 0.9, `forgotten after grip, got ${rest.level}`);
});

test('habituation: garbage input stays finite', () => {
  const h = createHabituation();
  for (const v of [NaN, Infinity, -Infinity, undefined, 5, -5]) h.step(v, v, v);
  for (const k of ['level', 'bright', 'amount']) assert.ok(Number.isFinite(h[k]), k);
});

test('grain plan: windows stay inside the buffer and crossfade into each other', () => {
  const duration = 3, maxRate = 1.4, edge = 0.02;
  const plan = createGrainPlan({ duration, maxRate, edge }, seededRandom(11));
  let prev = null, offsets = new Set();
  for (let i = 0; i < 500; i++) {
    const gr = plan.next();
    assert.ok(gr.offset >= edge, 'starts inside');
    assert.ok(gr.offset + gr.length * maxRate <= duration - edge + 1e-9, 'ends inside even at the highest rate');
    assert.ok(gr.length >= 0.25 && gr.length <= 0.6, 'length');
    assert.ok(gr.fadeIn + gr.fadeOut < gr.length, 'fades fit');
    if (prev) {
      assert.equal(gr.fadeIn, prev.fadeOut, 'crossfade matches the previous fade-out');
      assert.ok(prev.fadeOut > 0.05, 'real overlap');
    }
    offsets.add(Math.round(gr.offset * 10));
    prev = gr;
  }
  assert.ok(offsets.size > 15, 'offsets spread over the buffer');
  plan.restart();
  assert.ok(plan.next().fadeIn < 0.05, 'after a gap the first grain fades in quickly');
});

test('environments: six kinds with finite values and unit-energy impulses', () => {
  assert.deepEqual(Object.keys(ENVIRONMENTS).sort(), ['forest', 'hall', 'open', 'rock', 'stands', 'tunnel']);
  for (const [kind, e] of Object.entries(ENVIRONMENTS)) {
    for (const k of ['length', 'rt', 'predelay', 'damp', 'wet']) assert.ok(Number.isFinite(e[k]) && e[k] >= 0, `${kind}.${k}`);
    if (kind !== 'tunnel') assert.ok(e.length <= 1.6 && e.wet <= 0.2, `${kind} stays light`); // a tunnel is meant to be loud
    const ir = makeImpulse(kind, 8000);
    assert.equal(ir.length, 2);
    let energy = 0;
    for (const c of ir) {
      assert.equal(c.length, Math.round(e.length * 8000));
      for (const v of c) { assert.ok(Number.isFinite(v)); energy += v * v; }
      assert.ok(Math.abs(c[c.length - 1]) < 1e-5, "fades to zero at the end");
    }
    assert.ok(Math.abs(energy / 2 - 1) < 1e-6, `${kind} energy ${energy / 2}`);
  }
  assert.ok(ENVIRONMENTS.stands.slap, 'stands have a slap echo');
  const early = (k) => ENVIRONMENTS[k].early.reduce((s, [, l]) => s + l, 0);
  assert.ok(early('rock') > early('open') && early('rock') > early('forest'), 'rock has the most early reflection');
});

test('createAudio: everything is a no-op before unlock()', () => {
  const audio = createAudio();
  audio.setEnvironment('rock');
  audio.setEnvironment('nonsense');
  audio.startEngine({ id: 'kaido86' });
  audio.update({ speed: 30, wheels: [] }, DT);
  audio.sfx('wall');
  audio.stopEngine();
  assert.equal(audio.debug.graph, null);
  assert.equal(audio.debug.env, 'open');
  return audio.loaded().then((s) => assert.deepEqual(s, {}));
});
