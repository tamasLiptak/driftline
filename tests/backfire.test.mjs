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

// --- causes: limiter and upshift, revs, limit per second, long rows -------------------------------------------------
const SPECS = Object.values(CAR_SPECS);
const mean = (a) => a.reduce((s, v) => s + v, 0) / Math.max(1, a.length);
/** Most events in any window of one second. */
const busiest = (ev) => Math.max(0, ...ev.map((e, i) => ev.filter((o, k) => k >= i && o.t < e.t + 1 - 1e-6).length));

test('backfire: every event names its cause', () => {
  for (const spec of SPECS) {
    for (const e of run(createBackfire(spec, 4), LIFT(0.9))) assert.equal(e.cause, 'lift');
    const lim = run(createBackfire(spec, 4), [[3, 1, 1]]);
    assert.ok(lim.length >= 3, `${spec.id}: ${lim.length} pops in 3 s at the limiter`);
    for (const e of lim) { assert.equal(e.cause, 'limiter'); assert.equal(e.first, false); }
  }
});

test('backfire: the limiter needs throttle and the limit', () => {
  for (const spec of SPECS) {
    assert.equal(run(createBackfire(spec, 2), [[3, 0.3, 1]]).length, 0, 'light throttle');
    assert.equal(run(createBackfire(spec, 2), [[3, 1, 0.95]]).length, 0, 'below the limit');
  }
});

/** Pops of an upshift from `rpm` at `throttle`. */
function shiftPops(spec, seed, rpm, throttle = 1) {
  const bf = createBackfire(spec, seed), out = [];
  for (let i = 0; i < 120; i++) out.push(...bf.update({ throttle, gear: i < 60 ? 2 : 3, rpm: i < 60 ? rpm : rpm * 0.7 }, DT).map((e) => ({ ...e, i })));
  return out;
}

test('backfire: a full-throttle upshift from high revs cracks once at the shift, low revs and light throttle do not', () => {
  for (const spec of SPECS) {
    let hits = 0;
    for (let s = 1; s <= 40; s++) {
      const ev = shiftPops(spec, s, 0.95);
      if (ev.length) { hits++; assert.equal(ev[0].i, 60, 'at the shift'); }
      assert.ok(ev.filter((e) => e.i === 60).length <= 1, 'one crack');
      for (const e of ev) { assert.equal(e.cause, 'shift'); assert.ok(e.intensity <= ev[0].intensity); }
      assert.equal(shiftPops(spec, s, 0.45).length, 0);
      assert.equal(shiftPops(spec, s, 0.95, 0.5).length, 0);
    }
    assert.ok(hits >= 30, `${spec.id}: ${hits} of 40 shifts cracked`);
  }
  const bf = createBackfire(CAR_SPECS.raijinGt, 1), down = [];
  for (let i = 0; i < 60; i++) down.push(...bf.update({ throttle: 1, gear: i < 30 ? 3 : 2, rpm: 0.9 }, DT));
  assert.equal(down.length, 0, 'a downshift does not crack');
});

test('backfire: more and harder with the revs', () => {
  for (const spec of SPECS) {
    const at = (rpm) => {
      let n = 0; const first = [];
      for (let s = 1; s <= 30; s++) { const ev = run(createBackfire(spec, s), LIFT(rpm)); n += ev.length / 30; if (ev[0]) first.push(ev[0].intensity); }
      return { n, first: mean(first) };
    };
    const mid = at(0.5), high = at(0.75), top = at(0.98);
    assert.ok(mid.n >= 1 && mid.n <= 4, `${spec.id}: a few cracks at middle revs, ${mid.n}`);
    assert.ok(mid.n < high.n && high.n < top.n, `${spec.id}: ${mid.n} ${high.n} ${top.n}`);
    assert.ok(mid.first < high.first && high.first < top.first, `${spec.id} first ${mid.first} ${high.first} ${top.first}`);
  }
});

test('backfire: near the limit a crackle follows the bang', () => {
  for (const spec of SPECS) {
    for (let s = 1; s <= 20; s++) {
      const ev = run(createBackfire(spec, s), LIFT(0.98));
      if (!ev[0]?.first) continue;
      const behind = ev.filter((e) => e.t > ev[0].t && e.t < ev[0].t + 0.16);
      assert.ok(behind.length >= 1, `${spec.id} seed ${s}: nothing behind the bang`);
      for (const e of behind) assert.ok(e.intensity < ev[0].intensity);
    }
  }
});

test('backfire: a limit per second, also at the limiter and when the throttle is feathered', () => {
  const most = { kaido86: 12, raijinGt: 10, brawlerV8: 7, valkor: 15 };
  for (const spec of SPECS) {
    const scripts = { limiter: [[12, 1, 1]], lifts: Array.from({ length: 8 }, () => LIFT(1)).flat() };
    for (const hz of [1.5, 2.5, 4, 8]) scripts[`${hz} Hz`] = Array.from({ length: Math.round(10 * hz) }, () => [[0.5 / hz, 1, 0.9], [0.5 / hz, 0, 0.9]]).flat();
    for (const [name, script] of Object.entries(scripts)) {
      for (let s = 1; s <= 4; s++) {
        const ev = run(createBackfire(spec, s), script);
        assert.ok(busiest(ev) <= most[spec.id], `${spec.id} ${name}: ${busiest(ev)} in a second`);
        const firsts = ev.filter((e) => e.first);
        for (let k = 1; k < firsts.length; k++) assert.ok(firsts[k].t - firsts[k - 1].t >= 0.9, `${name}: big bangs ${firsts[k].t - firsts[k - 1].t} s apart`);
        // Quick feathering: no machine gun.
        if (/^[48] Hz/.test(name)) assert.ok(ev.length <= 40, `${spec.id} ${name}: ${ev.length} pops in 10 s`);
      }
    }
  }
});

test('backfire: a long row gets quieter and rarer, a pause brings it back', () => {
  for (const spec of SPECS) {
    const early = [], late = [], back = [];
    let n0 = 0, n1 = 0;
    for (let s = 1; s <= 12; s++) {
      const ev = run(createBackfire(spec, s), [[12, 1, 1], [6, 0.2, 0.3], [2, 1, 1]]);
      for (const e of ev) (e.t < 1.2 ? early : e.t > 7 && e.t < 12 ? late : e.t > 18 && e.t < 19.2 ? back : []).push(e.intensity);
      n0 += ev.filter((e) => e.t < 3).length / 3; n1 += ev.filter((e) => e.t > 7 && e.t < 12).length / 5;
    }
    assert.ok(mean(late) < 0.75 * mean(early), `${spec.id}: level ${mean(early)} -> ${mean(late)}`);
    assert.ok(n1 < 0.8 * n0, `${spec.id}: rate ${n0} -> ${n1}`);
    assert.ok(mean(back) > 0.85 * mean(early), `${spec.id}: back to ${mean(back)}`);
  }
});

test('backfire: same seed, same pops for every cause; other seeds differ', () => {
  const script = [[1, 1, 0.9], [2, 1, 1], [1.5, 0, 0.9], [0.5, 1, 0.8], [1, 0, 0.8]];
  for (const spec of SPECS) {
    const a = JSON.stringify(run(createBackfire(spec, 21), script));
    assert.equal(a, JSON.stringify(run(createBackfire(spec, 21), script)));
    assert.notEqual(a, JSON.stringify(run(createBackfire(spec, 22), script)));
  }
});
