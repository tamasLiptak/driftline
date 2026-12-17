// Engine voice: the pure parts of js/audio/engine.js (rendered loops, pops, the seamless loop of
// the recording, and the blend between recording and synth). The Web Audio graph is checked in
// the browser with an OfflineAudioContext.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  engineProfile, renderEngineLoop, renderPop, cycleLength, seamlessLoop,
  sampleBlend, samplePlaybackRate, layerMix, SAMPLE_FADE, SAMPLE_RPM
} from '../js/audio/engine.js';

const SR = 44100;
const FOUR = engineProfile({ id: 'kaido86' });
const V8 = engineProfile({ id: 'brawlerV8' });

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
  assert.equal(engineProfile({ id: 'x', powerKw: 300 }).name, 'v8');
  assert.equal(engineProfile({}).name, 'four');
});

for (const p of [FOUR, V8]) {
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

test('sampleBlend: 0 below 3500 rpm, 1 above 4800, monotonic in between', () => {
  assert.deepEqual(SAMPLE_FADE, [3500, 4800]);
  for (const rpm of [0, 900, 2000, 3000, 3500]) assert.equal(sampleBlend(rpm), 0);
  for (const rpm of [4800, 5220, 6500, 7600]) assert.ok(sampleBlend(rpm) > 0.999);
  let last = -1;
  for (let rpm = 3000; rpm <= 5500; rpm += 25) {
    const b = sampleBlend(rpm);
    assert.ok(b >= last && b >= 0 && b <= 1);
    last = b;
  }
  assert.ok(Math.abs(sampleBlend(4150) - 0.5) < 0.01);
  assert.equal(sampleBlend(NaN), 0);
});

test('samplePlaybackRate follows rpm / 5220', () => {
  assert.equal(SAMPLE_RPM, 5220);
  assert.equal(samplePlaybackRate(5220), 1);
  assert.ok(Math.abs(samplePlaybackRate(7600) - 7600 / 5220) < 1e-12);
  assert.ok(Math.abs(samplePlaybackRate(3500) - 3500 / 5220) < 1e-12);
});

test('layerMix: recording dominates at high rpm under load, ducked on the overrun, absent low', () => {
  const low = layerMix(2500, 1);
  assert.equal(low.sample, 0);
  assert.equal(low.synth, 1);
  const pull = layerMix(6500, 1);
  assert.ok(pull.sample > 0.99 && pull.synth < 0.5 && pull.synth > 0.3);
  const coast = layerMix(6500, 0);
  assert.ok(coast.sample < 0.4 && coast.synth > 0.7);
  // Power of the two layers stays within about 2 dB through the crossfade.
  for (let rpm = 3000; rpm <= 6000; rpm += 100) {
    const m = layerMix(rpm, 1), pow = m.sample ** 2 + m.synth ** 2;
    assert.ok(pow > 0.63 && pow < 1.6, `${rpm}: ${pow}`);
  }
});
