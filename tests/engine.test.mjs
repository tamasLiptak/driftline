// Engine voice: the pure parts of js/audio/engine.js (rendered loops, pops, the seamless loop of
// the recording, and the blend between recording and synth). The Web Audio graph is checked in
// the browser with an OfflineAudioContext.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  engineProfile, renderEngineLoop, renderPop, cycleLength, seamlessLoop,
  renderValveLoop, engineLayers, engineMix, LAYER_FADES
} from '../js/audio/engine.js';

const SR = 44100;
const FOUR = engineProfile({ id: 'kaido86' });
const V8 = engineProfile({ id: 'brawlerV8' });
const SIX = engineProfile({ id: 'raijinGt' });

const stats = (a) => {
  let mean = 0, peak = 0, finite = true;
  for (const v of a) { if (!Number.isFinite(v)) finite = false; mean += v / a.length; peak = Math.max(peak, Math.abs(v)); }
  return { mean, peak, finite };
};
const rms = (a, from = 0, to = a.length) => {
  let s = 0;
  for (let i = from; i < to; i++) s += a[i] * a[i];
  return Math.sqrt(s / (to - from));
};

test('profiles: four for the light car, V8 for the heavy one and unknown strong cars', () => {
  assert.equal(engineProfile({ id: 'kaido86' }).name, 'four');
  assert.equal(engineProfile({ id: 'brawlerV8' }).name, 'v8');
  assert.equal(engineProfile({ id: 'raijinGt' }).name, 'six');
  assert.equal(engineProfile({ id: 'x', powerKw: 300 }).name, 'v8');
  assert.equal(engineProfile({}).name, 'four');
});

for (const p of [FOUR, V8, SIX]) {
  for (const load of [true, false]) {
    test(`${p.name} ${load ? 'load' : 'overrun'} loop: finite, zero mean, peak 1, whole cycles, long`, () => {
      const a = renderEngineLoop(p, SR, load);
      const s = stats(a);
      assert.ok(s.finite);
      assert.ok(Math.abs(s.mean) < 1e-6, `mean ${s.mean}`);
      assert.ok(s.peak <= 1 + 1e-6 && s.peak > 0.999, `peak ${s.peak}`);
      assert.equal(a.length % cycleLength(p, SR), 0);
      assert.ok(a.length / SR > 1.4, `loop ${a.length / SR} s`);
    });

    test(`${p.name} ${load ? 'load' : 'overrun'} loop: consecutive cycles differ`, () => {
      const a = renderEngineLoop(p, SR, load);
      const n = cycleLength(p, SR);
      let diffs = 0;
      for (let c = 0; c + 2 <= a.length / n; c++) {
        let d = 0;
        for (let i = 0; i < n; i++) d += (a[c * n + i] - a[(c + 1) * n + i]) ** 2;
        const rel = Math.sqrt(d / n) / rms(a, c * n, (c + 1) * n);
        assert.ok(rel > 0.05, `cycle ${c} vs ${c + 1}: ${rel}`);
        diffs += rel;
      }
      assert.ok(diffs > 0);
    });
  }

  test(`${p.name}: overrun is more uneven than load`, () => {
    const spread = (a) => { // spread of per-cycle RMS
      const n = cycleLength(p, SR), r = [];
      for (let c = 0; c < a.length / n; c++) r.push(rms(a, c * n, (c + 1) * n));
      const m = r.reduce((x, y) => x + y) / r.length;
      return Math.sqrt(r.reduce((x, y) => x + (y - m) ** 2, 0) / r.length) / m;
    };
    assert.ok(spread(renderEngineLoop(p, SR, false)) > spread(renderEngineLoop(p, SR, true)));
  });

  test(`${p.name} pops: finite, peak <= 1, silent at both ends, all different`, () => {
    const pops = [1, 2, 3].map((seed) => renderPop(p, SR, seed));
    for (const a of pops) {
      const s = stats(a);
      assert.ok(s.finite && s.peak <= 1 + 1e-6 && s.peak > 0.5);
      assert.ok(Math.abs(a[0]) < 0.05 && Math.abs(a[a.length - 1]) < 0.01);
      assert.ok(a.length > SR * 0.03 && a.length < SR * 0.25);
    }
    assert.notDeepEqual(pops[0], pops[1]);
  });
}

test('straight six: evenly spaced firings, sings on its firing order where the V8 rumbles below it', () => {
  assert.equal(SIX.firing.length, 6);
  SIX.firing.forEach(([pos, , delay], k) => { assert.ok(Math.abs(pos - k / 6) < 1e-9, `firing ${k} at ${pos}`); assert.equal(delay, 0); });
  // Share of the energy on multiples of the firing order, under load.
  const share = (p) => {
    const a = renderEngineLoop(p, SR, true), n = cycleLength(p, SR), len = Math.floor(a.length / n) * n;
    let on = 0, off = 0;
    for (let k = 1; k <= 24; k++) {
      let c = 0, s = 0;
      for (let i = 0; i < len; i++) { const w = 2 * Math.PI * k * i / n; c += a[i] * Math.cos(w); s += a[i] * Math.sin(w); }
      if (k % p.cylinders) off += c * c + s * s; else on += c * c + s * s;
    }
    return on / (on + off);
  };
  const six = share(SIX), v8 = share(V8);
  assert.ok(six > 0.95 && v8 < 0.6, `six ${six}, V8 ${v8}`);
});

test('V8 pops carry more low end than the four', () => {
  const low = (a) => { // energy share below ~200 Hz by a one-pole lowpass
    let y = 0, lo = 0, all = 0;
    const k = 1 - Math.exp(-2 * Math.PI * 200 / SR);
    for (const v of a) { y += (v - y) * k; lo += y * y; all += v * v; }
    return lo / all;
  };
  assert.ok(low(renderPop(V8, SR, 5)) > 2 * low(renderPop(FOUR, SR, 5)));
});

test('seamlessLoop: the wrap is as smooth as the inside, a fade-in at the start is skipped', () => {
  const n = SR * 2, f = 87;
  const data = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    data[i] = Math.sin(2 * Math.PI * f * t) * 0.6 + Math.sin(2 * Math.PI * f * 3.01 * t) * 0.2;
    data[i] *= Math.min(1, i / (SR * 0.004)); // 4 ms fade-in
  }
  const raw = Math.abs(data[n - 1] - data[0]);
  const out = seamlessLoop(data, SR);
  let maxStep = 0;
  for (let i = 1; i < out.length; i++) maxStep = Math.max(maxStep, Math.abs(out[i] - out[i - 1]));
  const wrap = Math.abs(out[0] - out[out.length - 1]);
  assert.ok(raw > 2 * maxStep, 'test signal must click when looped raw');
  assert.ok(wrap <= maxStep * 1.01, `wrap ${wrap} vs max step ${maxStep}`);
  assert.ok(out.length > n * 0.9 && out.length < n);
  assert.ok(stats(out).peak < 0.85);
  // Level stays even through the crossfade.
  const w = 441, body = rms(out, 0, SR);
  for (let i = out.length - SR * 0.05; i + w <= out.length; i += w) {
    const r = rms(out, i, i + w);
    assert.ok(r > body * 0.85 && r < body * 1.15, `crossfade rms ${r} vs ${body}`);
  }
});

test('valve gear: finite, zero mean, whole cycles, ticks that differ', () => {
  for (const p of [FOUR, V8, SIX]) {
    const a = renderValveLoop(p, SR), s = stats(a);
    assert.ok(s.finite && Math.abs(s.mean) < 1e-6 && s.peak <= 1 + 1e-6, p.name);
    assert.equal(a.length % cycleLength(p, SR), 0);
  }
});

// ---- Offline renders of the voice (tests/helpers/webaudio.mjs stands in for OfflineAudioContext) ----
import { createEngineVoice } from '../js/audio/engine.js';
import { TestAudioContext, seeded, withRandom, diff, peak, db, nanCount, onsets, peakFrequency, bandPower, levels } from './helpers/webaudio.mjs';

const FRAME = 768 / SR; // six render blocks, about one 60 Hz frame
const FOUR_SPEC = { id: 'kaido86', redline: 7600, powerKw: 125 };
const V8_SPEC = { id: 'brawlerV8', redline: 6500, powerKw: 338 };

/**
 * Render one engine voice straight into the destination.
 * script(t, car, voice) runs before every frame; random replaces Math.random for the whole run.
 */
function renderVoice({ spec = FOUR_SPEC, seconds = 2, random = () => 0.9999, script, samples = {}, setup } = {}) {
  return withRandom(random, () => {
    const ac = new TestAudioContext({ sampleRate: SR });
    const noise = ac.createBuffer(1, SR * 3, SR);
    const r = seeded(9), d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = r() * 2 - 1;
    const voice = createEngineVoice(ac, ac.destination, noise, spec, samples);
    setup?.(voice);
    const car = { rpm: 0.3, throttle: 0, gear: 3, boosting: 0 };
    for (let k = 0; k < Math.round(seconds / FRAME); k++) {
      script?.(k * FRAME, car, voice);
      voice.update(car, FRAME);
      ac.advance(FRAME);
    }
    return ac.output;
  });
}

/** Full throttle at high rpm for 0.5 s, then a lift with falling rpm. */
const liftScript = (t, car) => {
  if (t < 0.5) { car.throttle = 1; car.rpm = 0.85; } else { car.throttle = 0; car.rpm = Math.max(0.45, 0.85 - (t - 0.5) * 0.25); }
};

test('engine: lift-off pops come only from voice.pop', () => {
  // With Math.random at 0 every chance-based pop would fire; at 0.9999 none would.
  const always = renderVoice({ script: liftScript, random: () => 0 });
  const never = renderVoice({ script: liftScript, random: () => 0.9999 });
  assert.equal(nanCount(always), 0);
  assert.ok(peak(diff(always, never)) < 1e-6, `the engine popped by itself: ${peak(diff(always, never))}`);

  const popped = renderVoice({ script: (t, car, v) => { liftScript(t, car); if (Math.abs(t - 1.0) < FRAME / 2) v.pop(1); } });
  const d = diff(popped, never);
  const on = onsets(d, SR, 0.045, { gap: 0.15, decay: 0.01 }); // above the engine coming back after it stepped aside
  assert.equal(on.length, 1, `onsets ${on}`);
  const callAt = Math.round(1.0 / FRAME) * FRAME;
  assert.ok(on[0] >= callAt - 1e-6 && on[0] - callAt <= 0.02, `onset ${on[0]} vs call ${callAt}`);
});

for (const spec of [FOUR_SPEC, V8_SPEC]) {
  test(`engine: shift and limiter give only a quiet tick (${spec.id})`, () => {
    const script = (t, car) => {
      car.throttle = 1;
      if (t < 1.2) { car.gear = 2; car.rpm = Math.min(0.995, 0.6 + t * 0.6); } // into the limiter
      else { car.gear = 3; car.rpm = 0.62; }                                       // upshift
    };
    const ticks = renderVoice({ spec, script, random: () => 0 });
    const none = renderVoice({ spec, script, random: () => 0.9999 });
    const p = peak(diff(ticks, none));
    assert.ok(p > 0.001, `no tick at all: ${p}`);
    assert.ok(p <= 0.08, `tick too loud: ${p}`);
  });

  test(`engine: boosting raises level 2-3 dB, no NaN, peak at or below 0.95 (${spec.id})`, () => {
    const steady = (boosting) => (t, car) => { car.throttle = 1; car.rpm = 0.7; car.gear = 3; car.boosting = boosting; };
    const off = renderVoice({ spec, script: steady(0) });
    const on = renderVoice({ spec, script: steady(1) });
    const gain = db(rms(on, SR, 2 * SR - 1)) - db(rms(off, SR, 2 * SR - 1));
    assert.equal(nanCount(on), 0);
    assert.ok(gain >= 2 && gain <= 3, `boost gain ${gain.toFixed(2)} dB`);
    assert.ok(peak(on) <= 0.95, `peak ${peak(on)}`);
  });
}

test('engine: turbo off is bit-identical to no parts; turbo on adds a whine whose pitch rises with spool', () => {
  const pull = (t, car) => { car.throttle = 1; car.rpm = 0.8; car.gear = 3; };
  const plain = renderVoice({ script: pull });
  const off = renderVoice({ spec: { ...FOUR_SPEC, parts: { turbo: false, intake: 'stock' } }, script: pull });
  const offLater = renderVoice({ script: pull, setup: (v) => v.setParts({ turbo: false, intake: 'stock' }) });
  assert.ok(plain.every((v, i) => v === off[i]), 'spec.parts off changes the sound');
  assert.ok(plain.every((v, i) => v === offLater[i]), 'setParts off changes the sound');

  const on = renderVoice({ script: pull, setup: (v) => v.setParts({ turbo: true }) });
  const whine = diff(on, plain);
  assert.equal(nanCount(whine), 0);
  const early = peakFrequency(whine, SR, 800, 14000, Math.round(0.05 * SR), 8192);
  const late = peakFrequency(whine, SR, 800, 14000, Math.round(1.6 * SR), 8192);
  assert.ok(late > early * 1.25, `whine pitch ${early.toFixed(0)} -> ${late.toFixed(0)} Hz`);
  assert.ok(rms(whine, Math.round(1.6 * SR), Math.round(1.8 * SR)) > rms(whine, Math.round(0.05 * SR), Math.round(0.25 * SR)), 'whine grows with spool');
  assert.ok(peak(whine) <= 0.1, `whine peak ${peak(whine)}`);
});

test('engine: turbo blows off on a lift at high spool; cold-air intake is louder under load', () => {
  const pullLift = (t, car) => { car.gear = 3; if (t < 1.8) { car.throttle = 1; car.rpm = 0.85; } else { car.throttle = 0; car.rpm = 0.7; } };
  const plain = renderVoice({ script: pullLift, seconds: 2.4 });
  const turbo = renderVoice({ script: pullLift, seconds: 2.4, setup: (v) => v.setParts({ turbo: true }) });
  const d = diff(turbo, plain);
  const before = rms(d, Math.round(1.5 * SR), Math.round(1.8 * SR)), after = rms(d, Math.round(1.85 * SR), Math.round(2.15 * SR));
  assert.ok(after > before * 1.5, `blow-off ${db(after).toFixed(1)} vs whine ${db(before).toFixed(1)} dB`);
  assert.equal(nanCount(turbo), 0);

  const pull = (t, car) => { car.throttle = 1; car.rpm = 0.7; car.gear = 3; };
  const stock = renderVoice({ script: pull });
  const cold = renderVoice({ script: pull, setup: (v) => v.setParts({ intake: 'cold-air' }) });
  assert.ok(rms(diff(cold, stock), SR, 2 * SR - 1) > 0.005, 'cold-air intake sounds different');
  assert.ok(peak(cold) <= 0.95 && nanCount(cold) === 0);
});

// ---- Four recordings per engine over the whole range ----
import { readFileSync } from 'node:fs';
import { CAR_SPECS } from '../js/physics/specs.js';
import { SAMPLES, loadSamples } from '../js/audio/samples.js';

const SIX_SPEC = { id: 'raijinGt', redline: 7400, powerKw: 180 };
const TWIN_SPEC = CAR_SPECS.valkor;
const keysOf = (name) => (name === 'twin' ? ['sixIdle', 'sixLow', 'twinMid', 'twinHigh'] : ['Idle', 'Low', 'Mid', 'High'].map((k) => name + k));
const SIX_KEYS = keysOf('six');
/** Engine by name: its spec, cylinders and the range it runs in. */
const ENGINES = { four: [FOUR_SPEC, 4, 912, 7600], six: [SIX_SPEC, 6, 850, 7400], v8: [V8_SPEC, 8, 780, 6500], twin: [TWIN_SPEC, 6, 850, TWIN_SPEC.redline] };
let allSamples = null;
const recordings = () => (allSamples ??= loadSamples(new TestAudioContext({ sampleRate: SR }), async (url) => {
  const b = readFileSync(new URL(`../${url}`, import.meta.url));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
}));
/** Strength of one frequency in a signal, against its RMS. */
const toneShare = (x, f) => {
  let c = 0, s = 0, e = 0;
  x.forEach((v, i) => { const a = 2 * Math.PI * f * i / SR; c += v * Math.cos(a); s += v * Math.sin(a); e += v * v; });
  return Math.sqrt(2 * (c * c + s * s) / (x.length * e));
};

for (const [name, [, , idle, top]] of Object.entries(ENGINES)) {
  test(`engineLayers ${name}: equal power, at most two recordings at once, in order of speed`, () => {
    let last = -1;
    for (let rpm = 600; rpm <= 8000; rpm += 50) {
      const g = engineLayers(name, rpm);
      assert.ok(Math.abs(g.reduce((s, v) => s + v * v, 0) - 1) < 1e-9, `power at ${rpm}`);
      assert.ok(g.filter((v) => v > 1e-6).length <= 2, `layers at ${rpm}: ${g}`);
      const centre = g.reduce((s, v, i) => s + v * v * i, 0);
      assert.ok(centre >= last - 1e-9, `order at ${rpm}`);
      last = centre;
      // No recording is pitched by more than 1.8 times while it is heard.
      g.forEach((v, i) => { if (v > 0.3 && rpm >= idle && rpm <= top) { const key = keysOf(name)[i], r = rpm / SAMPLES[key].rpm; assert.ok(r < 1.8 && r > 1 / 1.8, `${key} x${r} at ${rpm}`); } });
    }
    assert.equal(LAYER_FADES[name].length, 3);
  });

  test(`engineMix ${name}: recordings lead at idle and under load, equal power, the synth never goes`, () => {
    assert.ok(engineMix(name, 850, 0).sample > 0.75);
    for (const rpm of [1500, 4000, 7000]) for (const load of [0, 0.5, 1]) {
      const m = engineMix(name, rpm, load);
      if (load === 1) assert.ok(m.sample > 0.85);
      assert.ok(m.synth > 0.3 && Math.abs(m.sample ** 2 + m.synth ** 2 - 1) < 1e-9);
      assert.ok(m.sample >= engineMix(name, rpm, 0).sample - 1e-9);
    }
  });
}

test('engine recordings: loop points hold whole cycles, join without a click and carry the stated speed', async () => {
  const samples = await recordings();
  let bytes = 0;
  for (const key of new Set([...Object.keys(ENGINES).flatMap(keysOf), 'fourCoast'])) {
    const cylinders = ENGINES[key.match(/^(four|six|v8|twin)/)[0]][1];
    const { url, rpm, loop } = SAMPLES[key], x = samples[key].getChannelData(0);
    bytes += readFileSync(new URL(`../${url}`, import.meta.url)).length;
    const [a, b] = loop.map((t) => Math.round(t * SR)), cycles = (b - a) / SR * rpm / 120;
    assert.ok(Math.abs(cycles - Math.round(cycles)) < 0.002, `${key}: ${cycles} cycles`);
    assert.ok(b < x.length, `${key} ends inside the file`);
    // What follows the loop end is what follows the loop start.
    for (let i = 0; i < 400; i++) assert.ok(Math.abs(x[a + i] - x[b + i]) < 1e-3, `${key} joins at ${i}`);
    const firing = rpm / 120 * cylinders, body = x.slice(a, b);
    assert.ok(toneShare(body, firing) > 0.15, `${key}: firing tone ${toneShare(body, firing)}`);
    assert.ok(toneShare(body, firing) > 5 * toneShare(body, firing * 1.13), `${key} is tuned`);
  }
  assert.ok(bytes < 2.2 * 1024 * 1024, `${bytes} bytes`);
});

for (const [name, [spec]] of Object.entries(ENGINES)) {
  test(`${name} voice: recordings carry it over the whole range; with one missing it stays fully synthesized`, async () => {
    const samples = await recordings();
    for (const [rpm, load] of [[950, 0], [1500, 1], [3500, 1], [6300, 1], [5000, 0]]) {
      const script = (t, car) => { car.rpm = rpm / spec.redline; car.throttle = load; };
      const synth = renderVoice({ spec, seconds: 1.2, script });
      const out = renderVoice({ spec, seconds: 1.2, script, samples });
      assert.equal(nanCount(out), 0);
      const from = Math.round(SR * 0.4), level = db(rms(out, from, out.length)) - db(rms(synth, from, synth.length));
      assert.ok(Math.abs(level) < 5, `${rpm} rpm, load ${load}: ${level} dB against the synth`);
      assert.ok(peak(diff(out, synth)) > 0.05, `recordings are heard at ${rpm}`);
    }
    const script = (t, car) => { car.rpm = 0.2 + t * 0.5; car.throttle = 1; };
    const without = { ...samples, [keysOf(name)[2]]: undefined };
    assert.ok(peak(diff(renderVoice({ spec, seconds: 0.8, script, samples: without }), renderVoice({ spec, seconds: 0.8, script, samples: { ...samples, ...Object.fromEntries(keysOf(name).map((k) => [k, undefined])) } }))) < 1e-9);
  });

  test(`${name} voice: the throttle is clearly heard, a shift leaves a gap, the limiter stutters`, async () => {
    const samples = await recordings();
    const pedal = renderVoice({ spec, seconds: 2, samples, script: (t, car) => { car.rpm = 0.65; car.throttle = t < 1 ? 1 : 0; } });
    const on = rms(pedal, SR / 2, SR), off = rms(pedal, Math.round(SR * 1.4), Math.round(SR * 1.9));
    assert.ok(db(on) - db(off) > 4.5 && db(on) - db(off) < 14, `throttle ${db(on) - db(off)} dB`);

    const at = 0.8, cut = engineProfile(spec).shift.cut;
    const shift = renderVoice({ spec, seconds: 1.6, samples, script: (t, car) => { car.throttle = 1; car.gear = t < at ? 2 : 3; car.rpm = t < at ? 0.9 : 0.68; } });
    const gap = rms(shift, Math.round(SR * (at + cut * 0.55)), Math.round(SR * (at + cut * 0.95))), pull = rms(shift, Math.round(SR * 0.4), Math.round(SR * at));
    assert.ok(db(pull) - db(gap) > 5, `gap ${db(pull) - db(gap)} dB`);

    const limit = renderVoice({ spec, seconds: 1.5, samples, script: (t, car) => { car.throttle = 1; car.rpm = 0.995; } });
    const steps = levels(limit, SR, 0.02, SR * 0.5);
    assert.ok(Math.max(...steps) - Math.min(...steps) > 4, 'the limiter is heard');
  });
}

test('voices: no click when revving through all recordings, and no engine uses those of another', async () => {
  const samples = await recordings();
  const sweep = (t, car) => { car.throttle = 1; car.rpm = 0.12 + t * 0.35; };
  for (const [spec] of Object.values(ENGINES)) {
  const out = renderVoice({ spec, seconds: 2.4, script: sweep, samples });
  // A click is one step far above the steps around it.
  let worst = 0;
  for (let w = SR >> 2; w + 1024 < out.length; w += 512) {
    const steps = Array.from({ length: 1024 }, (_, i) => Math.abs(out[w + i + 1] - out[w + i])).sort((a, b) => b - a);
    worst = Math.max(worst, steps[0] / steps[10]);
  }
  assert.ok(worst < 4, `${spec.id}: largest step ${worst} times its neighbours`);
  }
  const only = Object.fromEntries(SIX_KEYS.map((k) => [k, samples[k]]));
  for (const spec of [FOUR_SPEC, V8_SPEC]) {
    assert.ok(peak(diff(renderVoice({ spec, seconds: 1, script: sweep, samples: only }), renderVoice({ spec, seconds: 1, script: sweep }))) < 1e-9, spec.id);
  }
});

// ---- Pops from recordings, echo, turbo flutter ----
import { flutterPlan, createTakes } from '../js/audio/engine.js';

test('pops: a take never plays twice in a row, every take gets its turn', () => {
  const next = createTakes(6, seeded(3)), seen = new Set();
  let last = -1;
  for (let i = 0; i < 200; i++) { const k = next(); assert.notEqual(k, last); assert.ok(k >= 0 && k < 6); seen.add(last = k); }
  assert.equal(seen.size, 6);
  assert.equal(createTakes(1, seeded(3))(), 0);
});

test('flutter plan: 8-14 beats from about 30 down to 14 per second, falling; more and faster with boost; a shift gives 3-5', () => {
  assert.deepEqual(flutterPlan(0.3), [], 'below 0.35 only a hiss');
  assert.deepEqual(flutterPlan(NaN), []);
  const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;
  const many = (boost, shift) => Array.from({ length: 30 }, (_, k) => flutterPlan(boost, { shift, random: seeded(k + 1) }));
  for (const boost of [0.36, 0.6, 1]) {
    for (const plan of many(boost, false)) {
      assert.ok(plan.length >= 8 && plan.length <= 14, `${plan.length} beats at ${boost}`);
      const gaps = plan.slice(1).map((b, i) => b.at - plan[i].at);
      assert.ok(1 / gaps[0] >= 20 && 1 / gaps[0] <= 34, `starts at ${1 / gaps[0]} per second`);
      assert.ok(1 / gaps.at(-1) >= 12 && 1 / gaps.at(-1) <= 17, `ends at ${1 / gaps.at(-1)} per second`);
      assert.ok(gaps.at(-1) > 1.3 * gaps[0]);
      assert.ok(plan.at(-1).level < 0.35 * plan[0].level);
      for (const b of plan) assert.ok(b.level > 0 && b.level <= 1.2 && b.freq > 200 && b.freq < 2000 && b.length > 0.02);
    }
    for (const plan of many(boost, true)) assert.ok(plan.length >= 3 && plan.length <= 5, `${plan.length} beats at a shift`);
  }
  const count = (boost) => mean(many(boost, false).map((p) => p.length)), rate = (boost) => mean(many(boost, false).map((p) => 1 / (p[1].at - p[0].at)));
  assert.ok(count(1) > count(0.4) + 3 && rate(1) > rate(0.4) + 3);
  assert.notDeepEqual(many(1, false)[0], many(1, false)[1], 'never the same twice');
});

/** What the turbo adds to the engine: spool up at `throttle`, then `script`. The six has the long flutter. */
const turboOnly = (script, seconds, samples = {}, spec = SIX_SPEC) => {
  const run = (turbo) => renderVoice({ spec, script, seconds, samples, random: seeded(5), setup: (v) => v.setParts({ turbo }) });
  return diff(run(true), run(false));
};
/** Swing of the level, 14-34 Hz, against its mean: high for a flutter, low for a steady hiss. */
function chop(x, from, to) {
  const W = Math.round(0.004 * SR), env = [];
  for (let i = Math.round(from * SR); i + W <= to * SR; i += W) env.push(Math.log(rms(x, i, i + W) + 1e-5));
  const m = env.map((_, i) => { const a = env.slice(Math.max(0, i - 8), i + 9); return a.reduce((s, v) => s + v, 0) / a.length; });
  return Math.sqrt(env.reduce((s, v, i) => s + (v - m[i]) ** 2, 0) / env.length);
}
const spoolThen = (top, after) => (t, car) => { car.gear = 3; car.rpm = 0.85; if (t < 1.5) car.throttle = top; else after(t, car); };

test('turbo: a lift under boost flutters, a light one only hisses, a second lift right after does not add to it', () => {
  const lift = turboOnly(spoolThen(1, (t, c) => { c.throttle = 0; }), 2.4);
  const light = turboOnly((t, c) => { c.gear = 3; c.rpm = 0.85; c.throttle = t < 1.2 ? 0 : t < 1.5 ? 1 : 0; }, 2.4); // spool about 0.3
  assert.equal(nanCount(lift), 0);
  const a = chop(lift, 1.54, 1.95), b = chop(light, 1.54, 1.7);
  assert.ok(a > 0.3, `chopped: ${a}`);
  assert.ok(b < 0.7 * a, `light lift ${b} against ${a}`);
  const loud = rms(lift, Math.round(1.52 * SR), Math.round(1.8 * SR));
  assert.ok(rms(light, Math.round(1.52 * SR), Math.round(1.8 * SR)) < 0.5 * loud);
  const twice = turboOnly(spoolThen(1, (t, c) => { c.throttle = t > 1.55 && t < 1.6 ? 0.25 : 0; }), 2.4);
  assert.ok(peak(twice) <= 1.15 * peak(lift), `${peak(twice)} over ${peak(lift)}`);
});

test('turbo: a gear change under boost gives a short flutter; opening the throttle ends a long one', () => {
  const stay = turboOnly(spoolThen(1, () => {}), 2.2), shift = turboOnly(spoolThen(1, (t, c) => { c.gear = 4; }), 2.2);
  const d = diff(shift, stay), part = (x, a, b) => rms(x, Math.round(a * SR), Math.round(b * SR));
  assert.ok(part(d, 1.51, 1.65) > 0.01, `shift ${part(d, 1.51, 1.65)}`);
  assert.ok(part(d, 1.9, 2.1) < 0.35 * part(d, 1.51, 1.65), 'over soon');
  const lift = turboOnly(spoolThen(1, (t, c) => { c.throttle = 0; }), 2.4), back = turboOnly(spoolThen(1, (t, c) => { c.throttle = t < 1.65 ? 0 : 1; }), 2.4);
  assert.ok(part(back, 1.75, 1.9) < 0.5 * part(lift, 1.75, 1.9));
});

test('turbo: every car lets go in its own way: short bright beats, long ones, a short breath, a long deep one', async () => {
  const samples = await loadSamples(new TestAudioContext({ sampleRate: SR }), async (url) => readFileSync(new URL(`../${url}`, import.meta.url)));
  const lift = Object.fromEntries(['kaido86', 'raijinGt', 'valkor', 'brawlerV8'].map((id) => [id, turboOnly(spoolThen(1, (t, c) => { c.throttle = 0; }), 4, samples, CAR_SPECS[id])]));
  const part = (x, a, b) => rms(x, Math.round(a * SR), Math.round(b * SR));
  /** Seconds after the lift until it stays 20 dB under its loudest 50 ms. */
  const lasts = (x) => { const e = []; for (let t = 1.5; t < 3.9; t += 0.05) e.push(part(x, t, t + 0.05)); const top = Math.max(...e); return 0.05 * (e.findLastIndex((v) => v > top / 10) + 1); };
  /** Share of the sound above 2.5 kHz in the first 0.2 s. */
  const bright = (x) => { const [all, high] = bandPower(x, SR, [[100, 16000], [2500, 16000]], Math.round(1.505 * SR), 8192); return high / all; };
  const seen = Object.fromEntries(Object.entries(lift).map(([id, x]) => [id, { lasts: lasts(x), bright: bright(x), chop: chop(x, 1.54, 1.7) }]));
  const { kaido86: k, raijinGt: r, valkor: v, brawlerV8: b } = seen, what = JSON.stringify(seen);
  assert.ok(k.chop > 2 * Math.max(v.chop, b.chop) && r.chop > 2 * Math.max(v.chop, b.chop), `beats against one breath: ${what}`);
  assert.ok(r.lasts > 1.5 * k.lasts && b.lasts > 1.5 * v.lasts, `long against short: ${what}`);
  assert.ok(k.bright > 1.5 * r.bright && v.bright > 1.5 * b.bright, `bright against deep: ${what}`);
  for (const [id, x] of Object.entries(lift)) {
    assert.equal(nanCount(x), 0, id);
    assert.ok(db(part(x, 3.7, 3.95)) < -65, `${id}: something hangs, ${db(part(x, 3.7, 3.95)).toFixed(0)} dB`);
  }
});

test('turbo: the whistle has its own height per car, and the Valkor keeps a quiet turbo without the part', () => {
  const height = (id) => peakFrequency(turboOnly((t, c) => { c.gear = 3; c.rpm = 0.85; c.throttle = 1; }, 2.4, {}, CAR_SPECS[id]), SR, 300, 14000, Math.round(1.9 * SR), 16384);
  const hz = Object.fromEntries(['kaido86', 'valkor', 'raijinGt', 'brawlerV8'].map((id) => [id, height(id)])), what = JSON.stringify(hz);
  assert.ok(new Set(Object.values(hz).map((f) => Math.round(Math.log2(f) * 6))).size === 4, `apart by a tone or more: ${what}`);
  const valkor = (turbo) => renderVoice({ spec: TWIN_SPEC, random: seeded(5), seconds: 2.2, script: spoolThen(1, (t, c) => { c.throttle = 0; }), setup: turbo === null ? undefined : (v) => v.setParts({ turbo }) });
  const stock = valkor(null), off = valkor(false), on = valkor(true);
  assert.ok(stock.every((x, i) => x === off[i]), 'the stock turbo is there from the start');
  assert.ok(db(rms(diff(on, stock), Math.round(1.51 * SR), Math.round(1.7 * SR))) > -40, 'the part is heard');
});

test('pops: recordings vary from pop to pop, a big one gets a thump and an echo, the engine makes room and comes back', async () => {
  const samples = await recordings();
  assert.ok(samples.exhaustBang && samples.exhaustCrack && samples.exhaustCrackle && samples.turboBeat, 'the recordings load');
  for (const key of ['exhaustBang', 'exhaustCrack', 'exhaustCrackle', 'turboBeat', 'twinBang', 'twinCrackle']) {
    for (const [at, len] of SAMPLES[key].cuts) assert.ok(at >= 0 && at + len <= samples[key].duration + 1e-3, `${key} ${at}`);
  }
  for (const spec of [FOUR_SPEC, SIX_SPEC, V8_SPEC, TWIN_SPEC]) {
    const run = (echo, times, level = 1) => renderVoice({ spec, samples, seconds: 1.6, random: seeded(4), setup: (v) => { if (echo) v.setEcho(echo); },
      script: (t, car, v) => { car.rpm = 0.7; for (const at of times) if (Math.abs(t - at) < FRAME / 2) v.pop(level); } });
    const none = run(null, []), one = run(null, [0.5]), two = run(null, [0.5, 1]);
    assert.equal(nanCount(two), 0);
    const d = diff(two, none), at = (t) => Math.round(Math.round(t / FRAME) * FRAME * SR);
    const a = d.slice(at(0.5), at(0.5) + 2000), b = d.slice(at(1), at(1) + 2000);
    let ab = 0, aa = 0, bb = 0;
    for (let i = 0; i < a.length; i++) { ab += a[i] * b[i]; aa += a[i] ** 2; bb += b[i] ** 2; }
    assert.ok(Math.abs(ab) < 0.8 * Math.sqrt(aa * bb), 'the second pop is another one');
    const echo = run([[0.2, 0.5, 2500]], [0.5]);
    assert.ok(rms(diff(echo, one), at(0.7), at(0.7) + 2000) > 0.005, 'echo');
    assert.ok(peak(diff(echo, one).slice(0, at(0.685))) < 1e-6, 'not before its time'); // 0.2 s, up to 6 % earlier
    assert.ok(rms(d, at(1.45), at(1.6)) < 0.05 * rms(d, at(0.5), at(0.5) + 2000), 'the engine is back');
  }
});
