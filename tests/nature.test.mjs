// Waterfall, creek and birds of the pass (js/audio/nature.js), rendered offline with tests/helpers/webaudio.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { CAR_SPECS } from '../js/physics/car.js';
import { createAudio } from '../js/audio/audio.js';
import { createNature, WATER, BIRDS, natureLevel, pickBird } from '../js/audio/nature.js';
import { SAMPLES, loadSamples } from '../js/audio/samples.js';
import { TestAudioContext, seeded, withRandom, rms, db, nanCount, bandPower } from './helpers/webaudio.mjs';

const SR = 44100, FRAME = 768 / SR, SPEC = CAR_SPECS.kaido86;
const at = (s) => Math.round(s * SR);
const KEYS = [...Object.values(WATER), ...Object.values(BIRDS)].map((x) => x.sample);
const all = await loadSamples(new TestAudioContext({ sampleRate: SR }), async (url) => readFileSync(new URL(`../${url}`, import.meta.url)));
const natureOnly = (kind, x = 12) => ({ water: [{ kind, points: [{ x, y: 0, z: 0 }] }], birds: 0, time: 'noon' });
const FOREST = { water: [], birds: 1, time: 'morning' };

/** Only nature sounds: the engine is on (nature needs it) but never updated, so its bus stays closed. script(t, ear, audio) once per frame. */
function render({ samples = all, nature, seconds = 2, view, script, kite = null, seed = 3 } = {}) {
  return withRandom(seeded(seed), () => {
    const ac = new TestAudioContext({ sampleRate: SR }), audio = createAudio({ context: ac, samples });
    const ear = { x: 0, y: 0, z: 0, rx: 1, rz: 0, vx: 0, vz: 0 };
    if (view) audio.setView(view);
    audio.setNature(nature); // before unlock(): remembered
    audio.unlock();
    audio.startEngine(SPEC);
    for (let k = 0; k * FRAME < seconds; k++) {
      if (script?.(k * FRAME, ear, audio) !== false) audio.updateNature(ear, kite);
      ac.advance(FRAME);
    }
    return { ac, audio, out: ac.output };
  });
}
/** The voices alone, without the car's graph: a tenth of the work, for long stretches. */
function bare({ samples = all, nature, seconds, script, seed = 3 }) {
  const ac = new TestAudioContext({ sampleRate: SR }), noise = ac.createBuffer(1, SR, SR), random = seeded(seed);
  noise.getChannelData(0).forEach((_, i, a) => { a[i] = random() * 2 - 1; });
  const voices = createNature(ac, { noise, water: ac.destination, birds: ac.destination, samples: () => samples, random });
  const ear = { x: 0, y: 0, z: 0, rx: 1, rz: 0, vx: 0, vz: 0 };
  voices.set(nature);
  for (let k = 0; k * FRAME < seconds; k++) { script?.(k * FRAME, ear); voices.update(ear); ac.advance(FRAME); }
  return { out: ac.output, nature: voices.debug };
}
const loud = (r, from, to) => db(rms(r.out, at(from), at(to)));

test('recordings: small, mono, water loops without a seam, takes start and end in silence', () => {
  let bytes = 0;
  for (const k of KEYS) {
    assert.equal(all[k]?.numberOfChannels, 1, k);
    if (!SAMPLES[k].place) bytes += statSync(new URL(`../${SAMPLES[k].url}`, import.meta.url)).size; // what belongs to one track is fetched there only
  }
  assert.ok(bytes < 1.5 * 1024 * 1024, `${bytes} bytes`);
  for (const { sample } of Object.values(WATER)) {
    const x = all[sample].getChannelData(0), sr = all[sample].sampleRate, [a, b] = SAMPLES[sample].loop.map((s) => Math.round(s * sr));
    // What follows the end is what follows the start: the loop runs through.
    for (const i of [-400, -1, 0, 1, 400]) assert.ok(Math.abs(x[a + i] - x[b + i]) < 0.001, `${sample} at ${i}`);
    const parts = Array.from({ length: 10 }, (_, i) => db(rms(x, a + Math.floor((b - a) * i / 10), a + Math.floor((b - a) * (i + 1) / 10))));
    assert.ok(Math.max(...parts) - Math.min(...parts) < 3, `${sample} swells: ${parts.map((v) => v.toFixed(1))}`);
  }
  for (const { sample } of Object.values(BIRDS)) {
    const x = all[sample].getChannelData(0), sr = all[sample].sampleRate;
    for (const [s, l] of SAMPLES[sample].cuts) {
      const a = Math.round(s * sr), b = Math.round((s + l) * sr);
      assert.ok(b <= x.length, `${sample} ${s}`);
      assert.ok(Math.abs(x[a]) < 0.01 && Math.abs(x[b - 1]) < 0.01, `${sample} ${s} clicks`);
    }
  }
});

test('level falls with distance and ends in silence', () => {
  for (const W of Object.values(WATER)) {
    assert.equal(natureLevel(0, W), 1);
    assert.equal(natureLevel(W.range, W), 0);
    for (let d = 0, last = 1; d < W.range; d += 1) { const l = natureLevel(d, W); assert.ok(l <= last && last - l < 0.12, `${d} m`); last = l; }
  }
});

test('water: loud beside it, faint far away, duller in the cockpit, also without the recordings', () => {
  for (const samples of [all, {}]) for (const kind of ['waterfall', 'creek']) {
    const near = render({ samples, nature: natureOnly(kind) }), far = bare({ samples, nature: natureOnly(kind, 45), seconds: 2 }), beside = bare({ samples, nature: natureOnly(kind), seconds: 2 }), gone = bare({ samples, nature: natureOnly(kind, 400), seconds: 2 });
    assert.equal(nanCount(near.out), 0);
    assert.ok(loud(near, 1, 2) > -32 && loud(near, 1, 2) < -15, `${kind} ${loud(near, 1, 2)}`);
    assert.ok(loud(beside, 1, 2) - loud(far, 1, 2) > 8, `${kind} fades`);
    assert.ok(loud(gone, 0, 2) < -100);
    assert.deepEqual(gone.nature.water, []);
    const inside = render({ samples, nature: natureOnly(kind), view: 'cockpit' });
    assert.ok(loud(near, 1, 2) - loud(inside, 1, 2) > 2, `${kind} quieter inside`);
    const tone = (r) => { const [low, high] = bandPower(r.out, SR, [[200, 900], [3000, 9000]], at(1)); return high / low; };
    assert.ok(tone(inside) < tone(near) * 0.3, `${kind} duller inside`);
  }
});

test('driving past: one voice comes and goes, no click and no hole', () => {
  const r = bare({ nature: natureOnly('waterfall', 0), seconds: 12, script: (t, ear) => { ear.z = 12; ear.x = -180 + 30 * t; ear.vx = 30; } });
  assert.deepEqual(r.nature.water, [], 'gone behind the car');
  const steps = [];
  for (let t = 1.5; t < 10.5; t += 0.1) steps.push(loud(r, t, t + 0.1));
  const top = steps.indexOf(Math.max(...steps));
  assert.ok(Math.abs(1.5 + top * 0.1 - 6) < 0.8, 'loudest beside it');
  for (let i = 1; i < steps.length; i++) if (steps[i] > -55) assert.ok(Math.abs(steps[i] - steps[i - 1]) < 6, `jump at ${(1.5 + i * 0.1).toFixed(1)} s`);
  assert.ok(loud(r, 11.5, 12) < -100);
});

test('recordings that arrive late take over from the stand-in', async () => {
  const ac = new TestAudioContext({ sampleRate: SR }), ear = { x: 0, y: 0, z: 0, rx: 1, rz: 0, vx: 0, vz: 0 };
  let arrive;
  const audio = createAudio({ context: ac, samples: new Promise((r) => { arrive = r; }) });
  audio.setNature(natureOnly('waterfall'));
  audio.unlock(); audio.startEngine(SPEC);
  const go = (s) => { for (let k = 0; k * FRAME < s; k++) { audio.updateNature(ear); ac.advance(FRAME); } };
  go(1.5);
  assert.equal(audio.debug.nature.recorded, false);
  arrive(all); await audio.loaded();
  go(1.5);
  assert.equal(audio.debug.nature.recorded, true);
  for (let t = 1; t < 2.9; t += 0.1) assert.ok(db(rms(ac.output, at(t), at(t + 0.1))) > -30, `hole at ${t.toFixed(1)}`);
});

test('nothing hangs: no more calls, pause, engine off and another track all end in silence', () => {
  const nature = { ...natureOnly('waterfall'), birds: 1 };
  const ends = {
    'calls stop': () => false,
    pause: (a) => { a.suspend(); return false; },
    menu: (a) => { a.stopEngine(); },
    'track without nature': (a) => { a.setNature(null); },
  };
  for (const [name, end] of Object.entries(ends)) {
    let on = true;
    const r = render({ nature, seconds: 4.5, script: (t, ear, a) => { if (t < 2) return true; if (!on) return name === 'calls stop' || name === 'pause' ? false : true; on = false; return end(a); } });
    assert.ok(loud(r, 1.2, 2) > -30, `${name}: plays before`);
    assert.ok(loud(r, 3.9, 4.5) < -80, `${name}: ${loud(r, 3.9, 4.5).toFixed(0)} dB`);
    if (name === 'menu' || name.startsWith('track')) { assert.deepEqual(r.audio.debug.nature.water, []); assert.deepEqual(r.audio.debug.nature.birds, []); }
  }
});

test('birds: now and then, different ones, with silence between; none where none live', () => {
  for (const samples of [all, {}]) {
    const r = bare({ samples, nature: FOREST, seconds: 45 }), { counts } = r.nature, kinds = Object.keys(counts).filter((k) => counts[k]);
    assert.ok(kinds.length >= 3, JSON.stringify(counts));
    assert.equal(counts.kite, 0, 'no kite in the sky');
    let quiet = 0;
    for (let t = 0; t < 45; t += 0.5) if (loud(r, t, t + 0.5) < -65) quiet++;
    assert.ok(quiet > 27 && quiet < 80, `${quiet} of 90 half seconds are quiet`);
    assert.equal(nanCount(r.out), 0);
  }
  const none = bare({ nature: { ...FOREST, birds: 0 }, seconds: 12 });
  assert.ok(loud(none, 0, 12) < -100);
  const sum = (r) => Object.values(r.nature.counts).reduce((a, b) => a + b, 0);
  const few = bare({ nature: { ...FOREST, birds: 0.3 }, seconds: 45 }), many = bare({ nature: FOREST, seconds: 45 });
  assert.ok(sum(few) < sum(many), `${sum(few)} in drizzle, ${sum(many)} on a dry day`);
});

test('next bird: never the same twice, the kite only while it flies, crows at dusk', () => {
  const random = seeded(4), seen = {};
  let last = null;
  for (let i = 0; i < 600; i++) { const k = pickBird('dusk', last, false, random); assert.notEqual(k, last); assert.notEqual(k, 'kite'); seen[k] = (seen[k] ?? 0) + 1; last = k; }
  assert.equal(Math.max(...Object.values(seen)), seen.crow);
  assert.ok(Array.from({ length: 200 }, () => pickBird('noon', null, true, random)).includes('kite'));
});
