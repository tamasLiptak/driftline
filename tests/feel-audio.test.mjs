// Nitro, cockpit, curb, gear whine, handbrake, impacts and the new recordings (js/audio/audio.js),
// rendered offline with tests/helpers/webaudio.mjs (Node has no OfflineAudioContext).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { CAR_SPECS } from '../js/physics/car.js';
import { createAudio, whinePitch, CURB_STRIPE, squealSources, rainMix, ENVIRONMENTS, ECHOES, PREVIEW } from '../js/audio/audio.js';
import { createOthers } from '../js/audio/others.js';
import { createBackfire } from '../js/car/backfire.js';
import { SAMPLES, loadSamples } from '../js/audio/samples.js';
import { TestAudioContext, seeded, withRandom, diff, rms, peak, db, nanCount, onsets, levels, bandPower, peakFrequency } from './helpers/webaudio.mjs';

const SR = 44100;
const FRAME = 768 / SR; // six render blocks, about one 60 Hz frame
const SPEC = CAR_SPECS.kaido86;
const at = (s) => Math.round(s * SR);

/** CarState with the fields audio.js reads. */
function makeCar(o = {}) {
  const speed = o.speed ?? 0;
  const car = {
    spec: SPEC, rpm: 0.3, throttle: 0, brake: 0, gear: 3, boosting: 0, handbrake: 0,
    speed, forwardSpeed: speed, slipAngle: 0, groundedCount: 4,
    wheels: [0, 1, 2, 3].map(() => ({
      grounded: true, surface: 'asphalt', slip: 0, slide: 0, compression: 0.45,
      load: SPEC.mass * 9.81 / 4, omega: speed / SPEC.wheelRadius,
    })),
    internal: { shiftTimer: 0 },
    ...o,
  };
  return car;
}

let recordings = null;
/** The real recordings in audio/, decoded by the test context. */
async function realSamples() {
  if (!recordings) {
    const ac = new TestAudioContext({ sampleRate: SR });
    recordings = await loadSamples(ac, async (url) => readFileSync(new URL(`../${url}`, import.meta.url)));
  }
  return recordings;
}

/**
 * Build the audio, run `frames` and return the output. Math.random is seeded for the whole run, so two
 * runs with the same seed differ only where the script differs.
 * @param {object} o { samples, engine: spec|null, view, seconds, script(t, car, audio), car, volume }
 */
function render({ samples = {}, engine = SPEC, view, seconds = 2, script, car = makeCar(), seed = 5, parts, volume } = {}) {
  return withRandom(seeded(seed), () => {
    const ac = new TestAudioContext({ sampleRate: SR });
    const audio = createAudio({ context: ac, samples });
    if (volume !== undefined) audio.setVolume(volume);
    if (view) audio.setView(view);
    audio.unlock();
    if (parts) audio.setParts(parts);
    if (engine) audio.startEngine(engine);
    const frames = Math.round(seconds / FRAME);
    for (let k = 0; k < frames; k++) {
      script?.(k * FRAME, car, audio);
      if (engine) audio.update(car, FRAME);
      ac.advance(FRAME);
    }
    return { out: ac.output, audio, ac };
  });
}

test('feel audio: pop, nitro, setView and setParts are no-ops before unlock()', () => {
  const audio = createAudio();
  audio.pop(1);
  audio.nitro('start');
  audio.nitro('nonsense');
  audio.setView('cockpit');
  audio.setParts({ turbo: true, intake: 'cold-air' });
  audio.setView('outside');
  assert.equal(audio.debug.graph, null);
});

test('nitro: start, resume, end and empty each play once, finite, no clipping', () => {
  const loudest = {};
  for (const moment of ['start', 'resume', 'end', 'empty']) {
    const once = render({ engine: null, seconds: 2.6, script: (t, car, a) => { if (t === 0) a.nitro(moment); } }).out;
    const twice = render({ engine: null, seconds: 2.6, script: (t, car, a) => { if (t === 0 || Math.abs(t - 3 * FRAME) < 1e-9) a.nitro(moment); } }).out;
    assert.equal(nanCount(once), 0, moment);
    assert.ok(peak(once) <= 0.95, `${moment} peak ${peak(once)}`);
    assert.ok(once.every((v, i) => v === twice[i]), `${moment}: a second call 50 ms later plays again`);
    loudest[moment] = Math.max(...levels(once, SR, 0.05, 0, at(0.8)));
    assert.ok(loudest[moment] > -45, `${moment} level ${loudest[moment].toFixed(1)} dB`);
    assert.ok(db(rms(once, at(2.1), at(2.6))) < -70, `${moment} still sounds after 2 s`);
  }
  assert.ok(loudest.start - loudest.resume >= 9, `resume only ${(loudest.start - loudest.resume).toFixed(1)} dB quieter`);
});

test('nitro ignition with recordings: gas first, then the blast, different every time, never clipping', async () => {
  const samples = await realSamples();
  const gap = 2.4, count = 5;
  const { out } = render({ samples, engine: null, seconds: gap * count, script: (t, c, a) => { if (Math.round(t / FRAME) % Math.round(gap / FRAME) === 0) a.nitro('start'); } });
  assert.equal(nanCount(out), 0);
  const step = Math.round(gap / FRAME) * FRAME, takes = Array.from({ length: count }, (_, k) => out.slice(at(k * step), at(k * step + 2)));
  for (const [k, take] of takes.entries()) {
    assert.ok(peak(take) > 0.6 && peak(take) <= 0.95, `ignition ${k}: peak ${peak(take)}`);
    assert.ok(db(rms(take, 0, at(0.02))) > -40, `ignition ${k} answers the key at once: ${db(rms(take, 0, at(0.02)))} dB`);
    // The blast is the low part: below 400 Hz it must rise after the gas has started.
    const low = (t) => 10 * Math.log10(bandPower(take, SR, [[30, 400]], at(t), 1024)[0]);
    assert.ok(Math.max(low(0.04), low(0.08)) > low(0.01) + 2, `ignition ${k}: the blast follows the gas`);
    assert.ok(db(rms(take, at(1.8), at(2))) < -60, `ignition ${k} is over`);
    if (k) assert.ok(peak(diff(take, takes[k - 1])) > 0.1, `ignition ${k} sounds like the one before`);
  }
});

test('nitro ignition: with one recording missing the valve hiss plays as before', async () => {
  const { nitroGas, nitroFlame, nitroBang, ...old } = await realSamples();
  const start = (samples) => render({ samples, engine: null, seconds: 1, script: (t, c, a) => { if (t === 0) a.nitro('start'); } }).out;
  const before = start(old);
  assert.ok(peak(before) > 0.2);
  for (const set of [{ ...old, nitroGas, nitroFlame }, { ...old, nitroBang }]) assert.equal(peak(diff(start(set), before)), 0);
});

test('nitro end on stopEngine: the burn loop is at 0 within 100 ms', () => {
  const car = makeCar({ rpm: 0.7, throttle: 1, speed: 25, boosting: 1 });
  const { audio, ac } = render({ car, seconds: 1, script: (t, c, a) => { if (t === 0) a.nitro('start'); } });
  const g = audio.debug.graph;
  const hiss = g.nitroHiss.level.value, roar = g.nitroRoar.gain.value;
  assert.ok(hiss > 0.02 && roar > 0.02, `burning: hiss ${hiss}, roar ${roar}`);
  const before = rms(ac.output, ac.output.length - at(0.05));
  audio.stopEngine();
  ac.advance(0.1);
  assert.ok(g.nitroHiss.level.value < hiss * 0.01, `hiss ${g.nitroHiss.level.value}`);
  assert.ok(g.nitroRoar.gain.value < roar * 0.01, `roar ${g.nitroRoar.gain.value}`);
  const o = ac.output;
  assert.ok(db(rms(o, o.length - at(0.01))) < db(before) - 15, 'the ignition one-shot is cut too');
});

test('setView: crossfades without a jump above 1 dB per 10 ms', () => {
  const car = makeCar({ rpm: 0.6, throttle: 0.7, speed: 20 });
  const outside = render({ car, seconds: 2.2 }).out;
  const switched = render({
    car: makeCar({ rpm: 0.6, throttle: 0.7, speed: 20 }), seconds: 2.2,
    script: (t, c, a) => {
      if (Math.abs(t - 1.0) < FRAME / 2) a.setView('cockpit');
      if (Math.abs(t - 1.4) < FRAME / 2) a.setView('outside');
      if (Math.abs(t - 1.45) < FRAME / 2) a.setView('cockpit'); // toggled quickly
    },
  }).out;
  // Level ratio of the two runs, 40 ms windows every 10 ms.
  const ratio = [];
  for (let i = at(0.9); i + at(0.04) <= at(2.2); i += at(0.01)) ratio.push(db(rms(switched, i, i + at(0.04))) - db(rms(outside, i, i + at(0.04))));
  let worst = 0;
  for (let k = 1; k < ratio.length; k++) worst = Math.max(worst, Math.abs(ratio[k] - ratio[k - 1]));
  assert.ok(Math.abs(ratio[0]) < 1e-3, 'identical before the switch');
  const [hiOut] = bandPower(outside, SR, [[3000, 16000]], at(1.7), 16384);
  const [hiIn] = bandPower(switched, SR, [[3000, 16000]], at(1.7), 16384);
  assert.ok(10 * Math.log10(hiOut / hiIn) > 6, 'ends in the cockpit, which is duller');
  assert.ok(worst <= 1, `jump of ${worst.toFixed(2)} dB in 10 ms`);
  assert.equal(nanCount(switched), 0);
});

test('setView cockpit: engine energy above 3 kHz drops at least 8 dB; 90-130 Hz rises', () => {
  const car = () => makeCar({ rpm: 0.55, throttle: 0.6, gear: 0 });
  const outside = render({ car: car(), seconds: 1.9 }).out;
  const cockpit = render({ car: car(), seconds: 1.9, view: 'cockpit' }).out;
  const bands = [[3000, 16000], [90, 130]];
  const [hiO, lowO] = bandPower(outside, SR, bands, at(1.1));
  const [hiC, lowC] = bandPower(cockpit, SR, bands, at(1.1));
  const hiDrop = 10 * Math.log10(hiO / hiC), lowRise = 10 * Math.log10(lowC / lowO);
  assert.ok(hiDrop >= 8, `above 3 kHz only ${hiDrop.toFixed(1)} dB down`);
  assert.ok(lowRise > 0, `90-130 Hz ${lowRise.toFixed(1)} dB`);
  assert.ok(peak(cockpit) <= 0.95 && nanCount(cockpit) === 0);
});

test('handbrake: rate-limited, one pull sound per press', () => {
  const spam = render({ seconds: 2, script: (t, car) => { car.handbrake = Math.floor(t / 0.05) % 2; } }).audio;
  assert.ok(spam.debug.counts.handbrake <= 5, `${spam.debug.counts.handbrake} pulls`);
  assert.ok(spam.debug.counts.handbrake >= 2, `${spam.debug.counts.handbrake} pulls`);
  const hold = render({ seconds: 2.4, script: (t, car) => { car.handbrake = t > 0.2 && t < 2 ? 1 : 0; } });
  assert.equal(hold.audio.debug.counts.handbrake, 1);
  assert.equal(hold.audio.debug.counts.release, 1);
  const quiet = render({ seconds: 2.4 }).out;
  const d = diff(hold.out, quiet);
  assert.ok(db(rms(d, at(0.2), at(0.6))) > -50, 'the pull is audible');
  assert.ok(db(rms(d, at(2.0), at(2.3))) > -60, 'the release is audible');
});

test('curb rumble: knock rate follows speed / stripe length', () => {
  assert.ok(CURB_STRIPE > 0.5 && CURB_STRIPE < 3);
  const onCurb = (speed) => {
    const c = makeCar({ rpm: 0.5, throttle: 0.4, speed });
    c.wheels[0].surface = c.wheels[2].surface = 'curb';
    return c;
  };
  for (const speed of [12, 24]) {
    const curb = render({ car: onCurb(speed), seconds: 2.6 }).out;
    const road = render({ car: makeCar({ rpm: 0.5, throttle: 0.4, speed }), seconds: 2.6 }).out;
    const d = diff(curb, road);
    const want = speed / CURB_STRIPE;
    const hits = onsets(d.subarray(at(0.5), at(2.5)), SR, peak(d) * 0.3, { gap: 0.5 / want, decay: 0.006 });
    const rate = hits.length / 2;
    assert.ok(Math.abs(rate - want) / want <= 0.1, `${speed} m/s: ${rate} knocks/s, want ${want.toFixed(1)}`);
    assert.ok(peak(curb) <= 0.95 && nanCount(curb) === 0);
  }
  const slow = render({ car: onCurb(4), seconds: 1 }).out;
  const slowRoad = render({ car: makeCar({ rpm: 0.5, throttle: 0.4, speed: 4 }), seconds: 1 }).out;
  assert.ok(peak(diff(slow, slowRoad)) < 1e-6, 'no knocks below 5 m/s');
});

test('gear whine: silent in neutral and during a shift cut; pitch follows wheel speed times the gear ratio', () => {
  const car = makeCar({ gear: 2, speed: 15 });
  for (const w of car.wheels) w.omega = 50;
  const want = 50 * SPEC.gears[1] * SPEC.finalDrive / (2 * Math.PI);
  const p = whinePitch(car);
  assert.ok(p > 1000 && p < 12000, `pitch ${p}`);
  assert.ok(Math.abs(p / want - Math.round(p / want)) < 1e-9, 'a whole number of teeth times the shaft speed');
  assert.equal(whinePitch(makeCar({ gear: 0 })), 0);
  const faster = makeCar({ gear: 2 });
  for (const w of faster.wheels) w.omega = 100;
  assert.ok(Math.abs(whinePitch(faster) / p - 2) < 1e-9);

  // The whine is the difference between spinning and still rear wheels (the engine reads rpm only).
  const run = (omega, gearAt) => {
    const c = makeCar({ rpm: 0.5, throttle: 0, gear: 2, speed: 15 });
    for (const w of c.wheels) w.omega = omega;
    return render({ car: c, seconds: 1.6, script: (t, cc) => { cc.gear = gearAt(t); } }).out;
  };
  const steadyGear = () => 2;
  const whine = diff(run(50, steadyGear), run(0, steadyGear));
  const f = peakFrequency(whine, SR, 500, 15000, at(0.5), 16384);
  assert.ok(Math.abs(f - p) / p < 0.03, `whine at ${f.toFixed(0)} Hz, want ${p.toFixed(0)}`);
  assert.ok(db(rms(whine, at(0.5), at(1.5))) > -70, 'audible');

  const neutral = () => 0;
  assert.ok(peak(diff(run(50, neutral), run(0, neutral))) < 1e-5, 'silent in neutral');

  const shift = (t) => (t < 1.0 ? 2 : 3);
  const cut = diff(run(50, shift), run(0, shift));
  const steady = rms(cut, at(0.6), at(0.95)), during = rms(cut, at(1.04), at(1.12));
  assert.ok(db(during) < db(steady) - 20, `during the shift ${db(during).toFixed(1)} dB vs ${db(steady).toFixed(1)} dB`);
});

test('impacts: land thud scales with impact; bottoming rate-limited to at most 4 per second per wheel', () => {
  // At a low volume, so the master limiter does not even the two out.
  const land = (i) => render({ engine: null, seconds: 1, volume: 0.15, script: (t, c, a) => { if (t === 0) a.sfx('land', i); } }).out;
  const soft = land(0.2), hard = land(1);
  assert.ok(db(rms(hard, 0, at(0.4))) > db(rms(soft, 0, at(0.4))) + 6, 'hard landing louder');
  const loud = render({ engine: null, seconds: 1, script: (t, c, a) => { if (t === 0) a.sfx('land', 1); } }).out;
  assert.ok(peak(loud) <= 0.95 && nanCount(loud) === 0, `peak ${peak(loud)}`);
  const [thump] = bandPower(hard, SR, [[40, 80]], 0, 16384);
  const [all] = bandPower(hard, SR, [[20, 20000]], 0, 16384);
  assert.ok(thump / all > 0.05, `40-80 Hz share ${(thump / all).toFixed(3)}`);

  const r = render({ seconds: 2, script: (t, car) => { car.wheels[0].compression = Math.round(t / FRAME) % 2 ? 1 : 0.5; } });
  const n = r.audio.debug.counts.bottom;
  assert.ok(n[0] >= 4 && n[0] <= 8, `wheel 0 bottomed ${n[0]} times in 2 s`);
  assert.deepEqual(n.slice(1), [0, 0, 0]);
  assert.ok(nanCount(r.out) === 0 && peak(r.out) <= 0.95);
});

test('samples missing: every new sound still plays through its synth fallback', () => {
  const play = (fn) => render({ engine: null, seconds: 0.8, script: (t, c, a) => { if (t === 0) fn(a); } }).out;
  for (const [name, fn] of Object.entries({
    'nitro start': (a) => a.nitro('start'), 'nitro resume': (a) => a.nitro('resume'),
    'nitro end': (a) => a.nitro('end'), 'nitro empty': (a) => a.nitro('empty'),
    shift: (a) => a.sfx('shift'), land: (a) => a.sfx('land', 0.6),
  })) {
    const o = play(fn);
    assert.equal(nanCount(o), 0, name);
    assert.ok(db(rms(o, 0, at(0.4))) > -50, `${name}: ${db(rms(o, 0, at(0.4))).toFixed(1)} dB`);
  }
  // In the running game: handbrake, a pop and the burn loop.
  const base = render({ seconds: 1.2, car: makeCar({ rpm: 0.6, throttle: 0.5 }) }).out;
  const busy = render({
    seconds: 1.2, car: makeCar({ rpm: 0.6, throttle: 0.5 }),
    script: (t, car, a) => { car.handbrake = t > 0.2 ? 1 : 0; car.boosting = t > 0.5 ? 1 : 0; if (Math.abs(t - 0.3) < FRAME / 2) a.pop(1); },
  }).out;
  const d = diff(busy, base);
  assert.ok(db(rms(d, at(0.2), at(0.5))) > -50, 'handbrake and pop');
  assert.ok(db(rms(d, at(0.7), at(1.2))) > -50, 'burn loop');
  assert.equal(nanCount(busy), 0);
});

test('recordings: all new files load, mono 44.1 kHz, under 1.5 MB together, and are used', async () => {
  const keys = ['nitroIgnite', 'nitroGas', 'nitroFlame', 'nitroBang', 'nitroEnd', 'handbrake', 'shifter', 'tireSqueal2', 'thud', 'fireRoar',
    'exhaustBang', 'exhaustCrack', 'exhaustCrackle', 'turboBeat', 'turboBeatBig', 'turboBeatSmall', 'turboPhew', 'turboDump', 'tireSqueal3', 'tireChirp'];
  let bytes = 0;
  for (const k of keys) {
    assert.ok(SAMPLES[k]?.url, k);
    bytes += statSync(new URL(`../${SAMPLES[k].url}`, import.meta.url)).size;
  }
  assert.ok(bytes < 1.5 * 1024 * 1024, `${bytes} bytes`);
  const samples = await realSamples();
  for (const k of keys) {
    assert.ok(samples[k], `${k} decoded`);
    assert.equal(samples[k].numberOfChannels, 1, k);
    assert.equal(samples[k].sampleRate, 44100, k);
  }
  const synth = render({ engine: null, seconds: 1, script: (t, c, a) => { if (t === 0) a.nitro('start'); } }).out;
  const real = render({ samples, engine: null, seconds: 1, script: (t, c, a) => { if (t === 0) a.nitro('start'); } }).out;
  assert.ok(peak(diff(real, synth)) > 0.01, 'the ignition recording is played');
  assert.ok(peak(real) <= 0.95 && nanCount(real) === 0);

  // A full run with every recording: drift, nitro, handbrake, shift, landing, cockpit.
  const car = makeCar({ rpm: 0.7, throttle: 1, speed: 22, slipAngle: 0.5 });
  for (const w of car.wheels.slice(2)) { w.slip = 0.8; w.slide = 6; }
  const r = render({
    samples, car, seconds: 3, script: (t, c, a) => {
      c.boosting = t > 0.5 && t < 1.5 ? 1 : 0;
      c.handbrake = t > 1.6 && t < 1.9 ? 1 : 0;
      if (Math.abs(t - 0.5) < FRAME / 2) a.nitro('start');
      if (Math.abs(t - 1.5) < FRAME / 2) a.nitro('end');
      if (Math.abs(t - 2.0) < FRAME / 2) { a.sfx('shift'); c.gear = 4; }
      if (Math.abs(t - 2.2) < FRAME / 2) { a.sfx('land', 1); a.setView('cockpit'); }
    },
  });
  assert.equal(nanCount(r.out), 0);
  assert.ok(peak(r.out) <= 0.98, `peak ${peak(r.out)}`);
  const grains = r.audio.debug.counts.grains;
  assert.ok(grains.tireSqueal > 0 && grains.tireSqueal2 > 0 && grains.tireSqueal3 > 0, `grains ${JSON.stringify(grains)}`);
});

test('tire grains: both squeal recordings are pitched to the same target', () => {
  const fake = (duration) => ({ duration, length: duration * SR, sampleRate: SR, numberOfChannels: 1, getChannelData: () => new Float32Array(1) });
  const both = squealSources({ tireSqueal: fake(3), tireSqueal2: fake(1) });
  assert.deepEqual(both.map((s) => s.key), ['tireSqueal', 'tireSqueal2']);
  for (const s of both) {
    assert.ok(Math.abs(s.ratio * SAMPLES[s.key].pitch - SAMPLES.tireSqueal.pitch) < 1e-9, `${s.key} pitched to the same target`);
    assert.ok(s.plan && s.gain > 0);
  }
  assert.deepEqual(squealSources({ tireSqueal2: fake(1) }).map((s) => s.key), ['tireSqueal2']);
  assert.deepEqual(squealSources({}), []);
});

test('handbrake: quick repeated pulls get quieter and no two pulls sound the same', async () => {
  const samples = await realSamples();
  const period = 0.6, pulls = 7;
  const press = (t, car) => { car.handbrake = t % period < 0.3 && t < period * pulls ? 1 : 0; };
  const spam = render({ samples, view: 'cockpit', seconds: period * pulls + 0.4, script: press });
  const quiet = render({ samples, view: 'cockpit', seconds: period * pulls + 0.4 }).out;
  assert.equal(spam.audio.debug.counts.handbrake, pulls);
  const d = diff(spam.out, quiet);
  const loud = [];
  for (let k = 0; k < pulls; k++) loud.push(db(rms(d, at(k * period), at(k * period + 0.3))));
  const late = (loud[4] + loud[5] + loud[6]) / 3;
  assert.ok(loud[0] - late >= 2.5, `first ${loud[0].toFixed(1)} dB, later ${late.toFixed(1)} dB`);
  assert.equal(new Set(loud.map((v) => v.toFixed(2))).size, pulls, 'every pull differs');
  assert.equal(nanCount(spam.out), 0);
});

test('pops: the first bang of a lift is clearly stronger than a normal pop', () => {
  const car = makeCar({ rpm: 0.7, throttle: 0 });
  const base = render({ seconds: 0.6, car: makeCar({ rpm: 0.7, throttle: 0 }) }).out;
  const hit = (first) => {
    const out = render({ seconds: 0.6, car: makeCar({ rpm: 0.7, throttle: 0 }), script: (t, c, a) => { if (t === 0) a.pop(0.7, 0, first); } }).out;
    return rms(diff(out, base), 0, at(0.25));
  };
  const normal = hit(false), first = hit(true);
  assert.ok(db(first) - db(normal) >= 2, `normal ${db(normal).toFixed(1)} dB, first ${db(first).toFixed(1)} dB`);
  assert.ok(car);
});

// --- garage: engine parts at start and the sound preview ------------------------------------------------

const STOCK = { turbo: false, intake: 'stock' };
const TURBO = { turbo: true, intake: 'stock' };
/** A preview run: no race engine, `fn(a)` once at `when` s. Quiet volume keeps the master limiter out of comparisons. */
const previewRun = (seconds, calls, o = {}) => render({
  engine: null, seconds, volume: 0.3, ...o,
  script: (t, c, a) => { for (const [when, fn] of calls) if (Math.abs(t - when) < FRAME / 2) fn(a); },
});

test('startEngine(spec, parts) fits the parts like setParts; without parts it keeps them as they were', () => {
  const run = (start) => withRandom(seeded(5), () => {
    const ac = new TestAudioContext({ sampleRate: SR });
    const audio = createAudio({ context: ac, samples: {} });
    audio.unlock();
    start(audio);
    const car = makeCar({ rpm: 0.3, throttle: 0 });
    for (let k = 0; k < Math.round(1.6 / FRAME); k++) {
      car.throttle = k * FRAME > 0.4 ? 1 : 0;
      car.rpm = Math.min(0.9, 0.3 + Math.max(0, k * FRAME - 0.4));
      audio.update(car, FRAME);
      ac.advance(FRAME);
    }
    return { out: ac.output, audio };
  });
  const viaStart = run((a) => a.startEngine(SPEC, { turbo: true, intake: 'cold-air' }));
  const viaSet = run((a) => { a.setParts({ turbo: true, intake: 'cold-air' }); a.startEngine(SPEC); });
  const stock = run((a) => a.startEngine(SPEC));
  assert.deepEqual(viaStart.audio.debug.parts, { turbo: true, intake: 'cold-air' });
  assert.ok(viaStart.out.every((v, i) => v === viaSet.out[i]), 'same sound as setParts() before startEngine()');
  assert.ok(peak(diff(viaStart.out, stock.out)) > 0.01, 'the parts are heard');
  // Without parts the earlier ones stay; a later start with stock parts takes them off.
  const a = createAudio({ context: new TestAudioContext({ sampleRate: SR }), samples: {} });
  a.unlock();
  a.startEngine(SPEC, TURBO);
  a.startEngine(SPEC);
  assert.equal(a.debug.parts.turbo, true);
  a.startEngine(SPEC, STOCK);
  assert.deepEqual(a.debug.parts, STOCK);
});

test('preview: one rev blip, audible, finite, louder at the top, over within 1.6 s', () => {
  for (const spec of Object.values(CAR_SPECS)) {
    const { out } = previewRun(2.2, [[0, (a) => a.preview(spec, STOCK)]], { volume: undefined });
    const name = spec.id;
    assert.equal(nanCount(out), 0, name);
    assert.ok(peak(out) <= 0.9, `${name} peak ${peak(out)}`);
    const idle = db(rms(out, at(0.0), at(0.06))), top = db(rms(out, at(0.35), at(0.6)));
    assert.ok(top > -35, `${name} top ${top.toFixed(1)} dB`);
    assert.ok(top > idle + 3, `${name} idle ${idle.toFixed(1)} dB, top ${top.toFixed(1)} dB`);
    assert.ok(db(rms(out, at(1.6), at(2.2))) < -80, `${name} still sounds after 1.6 s: ${db(rms(out, at(1.6), at(2.2))).toFixed(1)} dB`);
  }
});

test('preview: at a menu level, under the race engine at full throttle', () => {
  const preview = previewRun(1.2, [[0, (a) => a.preview(SPEC, STOCK)]], { volume: undefined }).out;
  const race = render({ car: makeCar({ rpm: 0.7, throttle: 1, gear: 0 }), seconds: 1.2 }).out;
  const p = Math.max(...levels(preview, SR, 0.1, 0, at(1.2))), r = Math.max(...levels(race, SR, 0.1, at(0.3), at(1.2)));
  assert.ok(p < r - 2 && p > r - 18, `preview ${p.toFixed(1)} dB, race ${r.toFixed(1)} dB`);
});

test('preview: a second preview replaces the first, only one voice plays', () => {
  const single = previewRun(2.4, [[0.3, (a) => a.preview(SPEC, STOCK)]]);
  const seen = [];
  const double = previewRun(2.4, [[0, (a) => a.preview(SPEC, STOCK)], [0.3, (a) => a.preview(SPEC, STOCK)],
    [0.35, (a) => seen.push(a.debug.previewVoices, a.debug.previewing)]]);
  assert.deepEqual(seen, [1, true], 'one preview voice');
  const level = db(rms(single.out, at(0.35), at(1.3)));
  const rest = db(rms(diff(double.out, single.out), at(0.36), at(1.6)));
  assert.ok(rest < level - 40, `the first preview still sounds: ${rest.toFixed(1)} dB under a level of ${level.toFixed(1)} dB`);
  assert.ok(db(rms(double.out, at(1.9), at(2.4))) < -80, 'over within 1.6 s of the second start');
  assert.equal(nanCount(double.out), 0);
});

test('preview: stopPreview(), startEngine(), stopEngine() and suspend() silence it within 50 ms', () => {
  for (const [name, fn] of [
    ['stopPreview', (a) => a.stopPreview()],
    ['startEngine', (a) => a.startEngine(SPEC)],
    ['stopEngine', (a) => a.stopEngine()],
    ['suspend', (a) => a.suspend()],
  ]) {
    const { out, audio } = previewRun(1, [[0, (a) => a.preview(SPEC, TURBO)], [0.4, fn]]);
    const before = db(rms(out, at(0.3), at(0.4)));
    const after = db(rms(out, at(0.45), at(1)));
    assert.ok(before > -45, `${name}: playing before, ${before.toFixed(1)} dB`);
    assert.ok(after < -80 && after < before - 45, `${name}: ${after.toFixed(1)} dB 50 ms after, ${before.toFixed(1)} dB before`);
    assert.equal(audio.debug.previewing, false, name);
  }
});

test('preview: never touches the race engine', () => {
  const car = () => makeCar({ rpm: 0.5, throttle: 0.5, gear: 0 });
  const race = render({ car: car(), seconds: 3.7 }).out;
  const both = render({ car: car(), seconds: 3.7, script: (t, c, a) => { if (Math.abs(t - 0.2) < FRAME / 2) a.preview(CAR_SPECS.brawlerV8, TURBO); } });
  assert.ok(both.audio.debug.graph.engineIn, 'graph is there');
  const d = diff(both.out, race);
  assert.ok(db(rms(d, at(0.3), at(1))) > -50, 'the preview plays over a running engine');
  assert.ok(db(rms(d, at(2.9), at(3.7))) < db(rms(race, at(2.9), at(3.7))) - 40, 'afterwards the race engine is as before');
  // The race engine keeps following update() after the preview.
  const louder = render({ car: car(), seconds: 3, script: (t, c, a) => {
    if (Math.abs(t - 0.2) < FRAME / 2) a.preview(SPEC, STOCK);
    if (t > 2.2) { c.throttle = 1; c.rpm = 0.8; }
  } }).out;
  assert.ok(db(rms(louder, at(2.6), at(3))) > db(rms(race, at(2.6), at(3))) + 1, 'engine still driven by update()');
});

test('preview: turbo parts are heard (whistle, flutter) over a longer rev; cold air differs too', () => {
  const play = (parts) => previewRun(2.7, [[0, (a) => a.preview(SPEC, parts)]]).out;
  const stock = play(STOCK), turbo = play(TURBO), cold = play({ turbo: false, intake: 'cold-air' });
  const level = db(rms(stock, 0, at(1.2))), { lift } = PREVIEW.turbo;
  // While it pulls a tone stands out high above the engine's own; the lift comes with a burst.
  const [tone, below] = bandPower(turbo, SR, [[7000, 11000], [11500, 15500]], at(lift - 0.25), 8192), [stockTone, stockBelow] = bandPower(stock, SR, [[7000, 11000], [11500, 15500]], at(0.35), 8192);
  assert.ok(tone / below > 4 * stockTone / stockBelow, `whistle ${(tone / below).toFixed(1)} against ${(stockTone / stockBelow).toFixed(1)}`);
  const blow = db(rms(turbo, at(lift + 0.01), at(lift + 0.2)));
  assert.ok(blow > level - 6, `flutter ${blow.toFixed(1)} dB against ${level.toFixed(1)} dB`);
  assert.ok(db(rms(diff(cold, stock), 0, at(1.2))) > level - 30, 'cold-air intake is heard');
  for (const [o, end] of [[turbo, PREVIEW.turbo.length + 0.4], [cold, 1.6]]) {
    assert.equal(nanCount(o), 0);
    assert.ok(db(rms(o, at(end), at(end + 0.2))) < -80, `over within ${end} s`);
  }
});

test('turbo: the whistle stays clear in the cockpit, where the exhaust is dull', () => {
  const pull = (view, turbo) => render({ engine: CAR_SPECS.raijinGt, view, seconds: 2, parts: { turbo, intake: 'stock' }, volume: 0.3, car: makeCar({ rpm: 0.7, throttle: 1 }) }).out;
  const d = diff(pull('cockpit', true), pull('cockpit', false)), f = peakFrequency(d, SR, 2500, 12000, at(1.6), 8192);
  const inBand = (x) => bandPower(x, SR, [[f * 0.94, f * 1.06]], at(1.6), 8192)[0];
  assert.ok(inBand(d) > 2 * inBand(pull('cockpit', false)), `whistle at ${f.toFixed(0)} Hz`);
  assert.ok(inBand(d) > 0.3 * inBand(diff(pull('outside', true), pull('outside', false))), 'nearly as loud as outside');
});

test('preview: does nothing before unlock()', () => {
  const plain = createAudio();
  plain.preview(SPEC, TURBO);
  plain.stopPreview();
  assert.equal(plain.debug.graph, null);
  assert.equal(plain.debug.previewing, false);
  const ac = new TestAudioContext({ sampleRate: SR });
  const audio = createAudio({ context: ac, samples: {} });
  audio.preview(SPEC, TURBO);
  audio.unlock();
  ac.advance(1.5);
  assert.equal(audio.debug.previewing, false);
  assert.ok(peak(ac.output) < 1e-6, `peak ${peak(ac.output)}`);
});

// --- weather: rain bed, thunder, puddle splash (synthesized; recordings optional) ---------------------

test('weather audio: no-ops before unlock()', () => {
  const audio = createAudio();
  audio.setWeather({ rain: 1, wet: true });
  audio.thunder(1, 0.5);
  audio.splash(1);
  assert.equal(audio.debug.graph, null);
  assert.equal(audio.debug.weather.rain, 1, 'remembered for unlock()');
});

test('weather audio: rain plays without the engine and stops fully at rain 0', () => {
  const { out, audio } = render({ engine: null, seconds: 3, script: (t, car, a) => {
    if (t === 0) a.setWeather({ rain: 0.8, wet: true });
    if (Math.abs(t - 1.5) < FRAME / 2) a.setWeather({ rain: 0, wet: false });
  } });
  assert.equal(nanCount(out), 0);
  assert.ok(db(rms(out, at(0.8), at(1.4))) > -40, `rain audible: ${db(rms(out, at(0.8), at(1.4))).toFixed(1)} dB`);
  assert.ok(db(rms(out, at(2.6), at(3))) < -80, `rain gone after rain 0: ${db(rms(out, at(2.6), at(3))).toFixed(1)} dB`);
  assert.equal(audio.debug.weather.voices, 0, 'no rain voice left running');
});

test('weather audio: heavier rain is louder, the cockpit dulls it', () => {
  const level = (rain, view) => {
    const { out } = render({ engine: null, view, seconds: 1.5, script: (t, car, a) => { if (t === 0) a.setWeather({ rain, wet: true }); } });
    return db(rms(out, at(1), at(1.5)));
  };
  const drizzle = level(0.3), storm = level(1);
  assert.ok(storm > drizzle + 4, `storm ${storm.toFixed(1)} vs drizzle ${drizzle.toFixed(1)} dB`);
  const { out: inside } = render({ engine: null, view: 'cockpit', seconds: 1.5, script: (t, car, a) => { if (t === 0) a.setWeather({ rain: 1, wet: true }); } });
  const { out: outside } = render({ engine: null, seconds: 1.5, script: (t, car, a) => { if (t === 0) a.setWeather({ rain: 1, wet: true }); } });
  const hi = (o) => bandPower(o, SR, [[3000, 9000]], at(0.8))[0];
  assert.ok(hi(inside) < hi(outside) * 0.5, 'cockpit takes the highs off the rain');
});

test('fireworks: the burst is heard after its delay, not before', () => {
  const { out } = render({ engine: null, seconds: 2, script: (t, car, a) => { if (t === 0) a.firework(1, 1); } });
  assert.equal(nanCount(out), 0);
  assert.ok(db(rms(out, 0, at(0.9))) < -80, `silent before the delay: ${db(rms(out, 0, at(0.9))).toFixed(1)} dB`);
  assert.ok(db(rms(out, at(1.05), at(1.4))) > -40, `the burst: ${db(rms(out, at(1.05), at(1.4))).toFixed(1)} dB`);
});

test('fireworks: heard with the engine at full throttle, but not louder than it', async () => {
  const samples = await realSamples();
  const run = (fire, view) => render({ samples, view, seconds: 2.6, car: makeCar({ rpm: 0.9, throttle: 1, speed: 55 }), script: (t, car, a) => { if (fire && t === 0) a.firework(0.7, 1); } }).out;
  for (const view of ['outside', 'cockpit']) {
    const quiet = run(false, view), loud = run(true, view), over = (lo, hi, from, size) => { const p = (o) => bandPower(o, SR, [[lo, hi]], at(from), size)[0]; return 10 * Math.log10(p(loud) / p(quiet)); };
    const blow = over(40, 200, 1.0, 8192), all = db(rms(loud, at(1.0), at(1.4))) - db(rms(quiet, at(1.0), at(1.4))), peak = loud.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
    if (process.env.SHOW) console.log(view, 'blow', blow.toFixed(1), 'mid', over(300, 1500, 1.0, 8192).toFixed(1), 'high', over(2500, 6000, 1.0, 8192).toFixed(1), 'all', all.toFixed(1), peak.toFixed(2));
    assert.ok(blow > 1.5, `${view}: the blow stands only ${blow.toFixed(1)} dB over the engine`);
    assert.ok(all < 3, `${view}: too loud, ${all.toFixed(1)} dB more than the engine alone`);
    assert.ok(peak <= 1, `peak ${peak}`);
  }
});

test('fireworks: the recording has its shells where samples.js says, and a salvo never plays the same one twice in a row', async () => {
  const samples = await realSamples(), { cuts, crackle } = SAMPLES.firework, x = samples.firework.getChannelData(0), rate = samples.firework.sampleRate;
  assert.ok(crackle > 1 && crackle < cuts.length);
  for (const [from, len] of cuts) {
    assert.ok(from + len <= samples.firework.duration + 1e-3);
    const part = (a, b) => rms(x, Math.round((from + a) * rate), Math.round((from + b) * rate));
    assert.ok(part(0, 0.3) > 0.05 && part(len - 0.03, len) < 0.002, `shell at ${from}: starts at once and ends in silence`);
  }
  const { out, audio } = render({ samples, engine: null, seconds: 3, script: (t, c, a) => { if (t === 0) for (let i = 0; i < 5; i++) a.firework(1, 0.2 * i, i % 2 === 0); } });
  assert.equal(nanCount(out), 0); assert.equal(audio.debug.counts.firework, 5);
  assert.ok(peak(out) < 0.8, `five at once: peak ${peak(out)}`);
});

test('weather audio: thunder waits for its delay, then rumbles low', () => {
  const { out, audio } = render({ engine: null, seconds: 4, script: (t, car, a) => { if (t === 0) a.thunder(1, 1.2); } });
  assert.equal(nanCount(out), 0);
  assert.ok(db(rms(out, 0, at(1.1))) < -80, `silent before the delay: ${db(rms(out, 0, at(1.1))).toFixed(1)} dB`);
  assert.ok(db(rms(out, at(1.3), at(2.5))) > -30, `thunder after the delay: ${db(rms(out, at(1.3), at(2.5))).toFixed(1)} dB`);
  const [low, high] = bandPower(out, SR, [[20, 250], [2000, 8000]], at(1.6));
  assert.ok(low > high * 4, 'mostly low rumble');
  assert.equal(audio.debug.counts.thunder, 1);
});

test('weather audio: a near strike cracks, a far one only rolls', () => {
  const crack = (delay) => {
    const { out } = render({ engine: null, seconds: delay + 0.6, script: (t, car, a) => { if (t === 0) a.thunder(1, delay); } });
    return bandPower(out, SR, [[2000, 8000]], at(delay), 8192)[0];
  };
  assert.ok(crack(0.4) > crack(2.8) * 3, 'near thunder has more highs at its start');
});

test('weather audio: driving into a puddle splashes once, the call works too', () => {
  const car = makeCar({ speed: 25 });
  const { out, audio } = render({ seconds: 1.2, car, script: (t, c) => {
    const inPuddle = t > 0.5 && t < 0.8;
    for (const w of c.wheels.slice(0, 2)) w.surface = inPuddle ? 'puddle' : 'damp';
  } });
  assert.equal(nanCount(out), 0);
  assert.equal(audio.debug.counts.splash, 1, 'one splash for both front wheels entering together');
  const slow = makeCar({ speed: 2 });
  const { audio: a2 } = render({ seconds: 1.2, car: slow, script: (t, c) => { for (const w of c.wheels) w.surface = t > 0.5 ? 'puddle' : 'damp'; } });
  assert.equal(a2.debug.counts.splash, 0, 'no splash at walking pace');
  const { out: o3, audio: a3 } = render({ engine: null, seconds: 0.6, script: (t, c, a) => { if (t === 0) a.splash(1); } });
  assert.equal(a3.debug.counts.splash, 1);
  assert.ok(db(rms(o3, 0, at(0.3))) > -40, 'splash() is heard');
});

// --- weather recordings and wipers ---------------------------------------------------------------------

const WEATHER_KEYS = ['rainLight', 'rainHeavy', 'thunder', 'splash1', 'splash2', 'splash3'];
const rainOf = (samples, rain, seconds = 2, view) => render({ samples, view, engine: null, seconds, script: (t, c, a) => { if (t === 0) a.setWeather({ rain, wet: true }); } });

test('weather recordings: they load, mono 44.1 kHz, under 1.6 MB together, the rain loops without a click', async () => {
  let bytes = 0;
  for (const k of WEATHER_KEYS) {
    assert.ok(SAMPLES[k]?.url, k);
    bytes += statSync(new URL(`../${SAMPLES[k].url}`, import.meta.url)).size;
  }
  assert.ok(bytes < 1.6 * 1024 * 1024, `${bytes} bytes`);
  const samples = await realSamples();
  for (const k of WEATHER_KEYS) {
    assert.equal(samples[k]?.numberOfChannels, 1, k);
    assert.equal(samples[k].sampleRate, 44100, k);
  }
  for (const k of ['rainLight', 'rainHeavy']) {
    const x = samples[k].getChannelData(0), n = x.length;
    let step = 0;
    for (let i = 1; i < n; i++) step = Math.max(step, Math.abs(x[i] - x[i - 1]));
    assert.ok(Math.abs(x[0] - x[n - 1]) < step * 0.8, `${k} jumps at the loop point`);
  }
});

test('rain mix: light to heavy at equal power', () => {
  for (const r of [0, 0.35, 0.7, 1]) { const m = rainMix(r); assert.ok(Math.abs(m.light ** 2 + m.heavy ** 2 - 1) < 1e-9, `power at ${r}`); }
  assert.ok(rainMix(0.35).light > rainMix(0.35).heavy, 'drizzle is mostly the light recording');
  assert.ok(rainMix(1).heavy > 0.99, 'a storm is the heavy one');
  assert.ok(rainMix(0.8).heavy > rainMix(0.5).heavy);
});

test('rain with recordings: about as loud as the synthesized bed, steady, and gone at rain 0', async () => {
  const samples = await realSamples();
  for (const rain of [0.35, 0.8, 1]) {
    const real = rainOf(samples, rain).out, synth = rainOf({}, rain).out;
    assert.ok(peak(diff(real, synth)) > 0.005, 'the recording plays');
    const a = db(rms(real, at(1), at(2))), b = db(rms(synth, at(1), at(2)));
    assert.ok(Math.abs(a - b) < 3, `rain ${rain}: ${a.toFixed(1)} vs ${b.toFixed(1)} dB`);
    assert.equal(nanCount(real), 0);
  }
  const { audio, ac } = rainOf(samples, 1, 1);
  assert.ok(audio.debug.weather.voices > 0);
  audio.setWeather({ rain: 0 });
  ac.advance(1.5);
  assert.equal(audio.debug.weather.voices, 0);
  assert.ok(db(rms(ac.output, ac.output.length - at(0.3))) < -80);
});

test('rain: recordings that arrive while it rains take over; one missing keeps the synthesized bed', async () => {
  const all = await realSamples();
  const ac = new TestAudioContext({ sampleRate: SR });
  let arrive;
  const audio = createAudio({ context: ac, samples: new Promise((r) => { arrive = r; }) });
  audio.unlock();
  audio.setWeather({ rain: 1, wet: true });
  ac.advance(1);
  assert.equal(audio.debug.weather.recorded, false);
  arrive(all);
  await audio.loaded();
  assert.equal(audio.debug.weather.recorded, true);
  ac.advance(2);
  const o = ac.output, levelAt = (t) => db(rms(o, at(t), at(t + 0.2)));
  for (let t = 0.8; t < 2.8; t += 0.2) assert.ok(Math.abs(levelAt(t) - levelAt(0.7)) < 4, `no hole or jump at ${t.toFixed(1)} s: ${levelAt(t).toFixed(1)} dB`);
  const { rainHeavy, ...rest } = all;
  assert.equal(rainOf(rest, 1, 0.2).audio.debug.weather.recorded, false);
});

test('thunder recording: waits, never clips, two strikes differ, near ones crack', async () => {
  const samples = await realSamples();
  const strike = (delay, seconds, seed) => render({ samples, seed, engine: null, seconds, script: (t, c, a) => { if (t === 0) a.thunder(1.2, delay); } }).out;
  const far = strike(1.2, 4);
  assert.equal(nanCount(far), 0);
  assert.ok(db(rms(far, 0, at(1.1))) < -80, 'silent before the delay');
  assert.ok(db(rms(far, at(1.3), at(2.5))) > -30, `${db(rms(far, at(1.3), at(2.5)))}`);
  assert.ok(peak(far) <= 0.95 && peak(strike(0, 1)) <= 0.95);
  const synth = render({ engine: null, seconds: 4, script: (t, c, a) => { if (t === 0) a.thunder(1.2, 1.2); } }).out;
  assert.ok(peak(diff(far, synth)) > 0.05, 'the recording plays');
  const crack = (d) => bandPower(strike(d, d + 0.6), SR, [[2000, 8000]], at(d), 8192)[0];
  assert.ok(crack(0.2) > crack(2.8) * 3);
  const two = render({ samples, engine: null, seconds: 12, script: (t, c, a) => { if (t === 0 || Math.abs(t - 6) < FRAME / 2) a.thunder(1, 0.6); } }).out;
  const k = Math.round(Math.round(6 / FRAME) * FRAME * SR);
  assert.ok(peak(diff(two.slice(0, at(5)), two.slice(k, k + at(5)))) > 0.05, 'the second one sounds different');
});

test('puddle recordings: harder is louder, no two splashes in a row alike', async () => {
  const samples = await realSamples();
  const gap = Math.round(1.2 / FRAME);
  const { out, audio } = render({ samples, engine: null, seconds: 6, script: (t, c, a) => { if (Math.round(t / FRAME) % gap === 0) a.splash(1); } });
  assert.equal(nanCount(out), 0);
  assert.ok(peak(out) <= 0.95 && peak(out) > 0.05, `peak ${peak(out)}`);
  const picks = audio.debug.weather.splashes;
  assert.ok(picks.length === 5 && new Set(picks).size > 1, `${picks}`);
  for (let i = 1; i < picks.length; i++) assert.notEqual(picks[i], picks[i - 1]);
  const hit = (p) => render({ samples, engine: null, seconds: 0.7, script: (t, c, a) => { if (t === 0) a.splash(p); } }).out;
  assert.ok(db(rms(hit(1), 0, at(0.5))) > db(rms(hit(0.3), 0, at(0.5))) + 5);
});

test('wipers: a quiet swish up and back, only in the cockpit', async () => {
  const wipe = (view, o = {}) => render({ engine: null, view, seconds: 1.6, script: (t, c, a) => { if (t === 0) a.wipe(1.2); }, ...o });
  const { out, audio } = wipe('cockpit');
  assert.equal(audio.debug.counts.wipe, 1);
  assert.equal(nanCount(out), 0);
  const l = (a, b) => db(rms(out, at(a), at(b)));
  assert.ok(l(0.2, 0.45) > -65 && l(0.8, 1.05) > -65, `both strokes: ${l(0.2, 0.45).toFixed(1)}, ${l(0.8, 1.05).toFixed(1)} dB`);
  assert.ok(l(1.45, 1.6) < -75, `over after the sweep: ${l(1.45, 1.6).toFixed(1)} dB`);
  const rain = rainOf(await realSamples(), 1, 1.6, 'cockpit').out;
  assert.ok(l(0.2, 0.45) < db(rms(rain, at(1), at(1.6))) - 3, 'under the storm rain');
  assert.equal(peak(wipe('outside').out), 0);
  assert.equal(wipe('outside').audio.debug.counts.wipe, 0);
  const none = createAudio();
  none.wipe(1);
  assert.equal(none.debug.counts.wipe, 0);
});

// --- exhaust pops: surroundings, view, other cars ----------------------------------------------------------

test('pops: rock answers with a louder echo than open land, the cockpit hears less of it', async () => {
  const samples = await realSamples();
  assert.deepEqual(Object.keys(ECHOES).sort(), Object.keys(ENVIRONMENTS).sort());
  /** The first echo alone, 75-130 ms after a bang: the run with echoes minus the one without. */
  const echo = (kind, view) => {
    const run = () => render({ samples, view, seconds: 0.8, car: makeCar({ rpm: 0.6 }), script: (t, c, a) => { if (t === 0) a.setEnvironment(kind); if (Math.abs(t - 0.3) < FRAME / 2) a.pop(1); } }).out;
    const taps = ECHOES[kind], withEcho = run();
    ECHOES[kind] = [];
    const without = run();
    ECHOES[kind] = taps;
    return rms(diff(withEcho, without), at(0.375), at(0.43));
  };
  const rock = echo('rock'), open = echo('open'), inside = echo('rock', 'cockpit');
  assert.ok(rock > 0.005 && rock > 5 * open, `rock ${db(rock)} open ${db(open)}`);
  assert.ok(inside < 0.6 * rock, `inside ${db(inside)}`);
});

test('pops: a hard row at full throttle never reaches full scale, with every recording', async () => {
  const samples = await realSamples();
  for (const id of ['kaido86', 'raijinGt', 'brawlerV8', 'valkor']) {
    const { out } = render({ samples, engine: CAR_SPECS[id], seconds: 1.2, car: makeCar({ rpm: 1, throttle: 1 }), script: (t, c, a) => { if (Math.round(t / FRAME) % 6 === 0) a.pop(1, 0, t < 0.1); } });
    assert.equal(nanCount(out), 0);
    assert.ok(peak(out) < 0.98, `${id} ${peak(out)}`);
  }
});

test('others: their pops are heard near, less far away, and not without a lift', () => {
  const run = (d, lift) => withRandom(seeded(8), () => {
    const ac = new TestAudioContext({ sampleRate: 22050 }), noise = ac.createBuffer(1, 22050, 22050);
    const o = createOthers(ac, { noise, out: ac.destination, samples: () => ({}), squeal: () => [] });
    const car = { ...makeCar({ rpm: 0.95, throttle: 1 }), pos: { x: 0, y: 0, z: d }, vel: { x: 0, y: 0, z: 0 } };
    const backfire = createBackfire(SPEC, 3), o7 = { id: 7, car, spec: SPEC, pops: [] }; // as js/net/bodies.js hands them over
    const list = [o7], ear = { x: 0, y: 0, z: 0, rx: 1, rz: 0, vx: 0, vz: 0 };
    let pops = 0;
    const start = ac.createBufferSource.bind(ac);
    for (let i = 0; i < 90; i++) {
      if (i === 60) ac.createBufferSource = () => { pops++; return start(); };
      if (lift && i > 60) car.throttle = 0;
      o7.pops = backfire.update(car, 1 / 60);
      o.update(list, ear, 1 / 60);
      ac.advance(1 / 60);
    }
    return { pops, level: rms(ac.output, 22050) };
  });
  assert.equal(run(10, false).pops, 0);
  assert.ok(run(10, true).pops >= 3);
  assert.ok(run(115, true).pops < run(10, true).pops, 'small ones are lost with the distance');
});

test('others: nitro is heard as a start and a burn, far cars less, and a crowd is not louder than its limit', () => {
  const run = (at, boosting) => withRandom(seeded(8), () => {
    const ac = new TestAudioContext({ sampleRate: 22050 }), noise = ac.createBuffer(1, 22050, 22050), moments = [];
    noise.getChannelData(0).forEach((_, i, a) => { a[i] = Math.random() * 2 - 1; });
    const o = createOthers(ac, { noise, out: ac.destination, samples: () => ({}), squeal: () => [], nitro: (m, bus) => { assert.ok(bus); moments.push(m); } });
    const list = at.map((d, i) => ({ id: i + 2, spec: SPEC, pops: [], moment: null, car: { ...makeCar({ rpm: 0.5, throttle: 1 }), pos: { x: i, y: 0, z: d }, vel: { x: 0, y: 0, z: 0 } }, engine: { rpm: 0.5 + 0.07 * i, throttle: 1, gear: 3, boosting } })); // other revs: engines in step would add up
    for (let i = 0; i < 60; i++) { for (const c of list) c.moment = boosting && i === 5 ? 'start' : null; o.update(list, { x: 0, y: 0, z: 0, rx: 1, rz: 0, vx: 0, vz: 0 }, 1 / 60); ac.advance(1 / 60); }
    return { moments, level: rms(ac.output, 22050) };
  });
  const quiet = run([12], 0), burn = run([12], 1), far = run([90], 1), crowd = run([8, 8, 8], 0), one = run([8], 0);
  assert.deepEqual([quiet.moments, burn.moments], [[], ['start']]);
  assert.ok(burn.level > 1.1 * quiet.level, `burn ${burn.level} against ${quiet.level}`);
  assert.ok(far.level < 0.4 * burn.level, `far ${far.level}`);
  assert.ok(crowd.level < 1.5 * one.level, `crowd ${crowd.level} against ${one.level}`);
});

// ---- Tires by surface, the chirp, the cars side by side (2026-12-24) ----
const surfaceRun = (surface, slip, front = 0.4) => {
  const car = makeCar({ rpm: 0.12, speed: 20, slipAngle: 0.5 * slip });
  car.wheels.forEach((w, i) => { w.surface = surface; w.slip = i > 1 ? slip : slip * front; });
  return render({ engine: SPEC, car, seconds: 1 }).out;
};

test('tires: dry squeals, damp a little, wet hisses, standing water washes deep', () => {
  const [dry, damp, wet] = ['asphalt', 'damp', 'wet'].map((s) => bandPower(surfaceRun(s, 0.9), SR, [[700, 1300], [3000, 9000]], at(0.4)));
  assert.ok(dry[0] > 4 * damp[0] && damp[0] > 1.3 * wet[0], `squeal ${dry[0]} ${damp[0]} ${wet[0]}`);
  assert.ok(wet[1] > 2 * damp[1] && damp[1] > dry[1], `hiss ${wet[1]} ${damp[1]} ${dry[1]}`);
  const [w, p] = ['wet', 'puddle'].map((s) => bandPower(surfaceRun(s, 0), SR, [[250, 700]], at(0.4))[0]);
  assert.ok(p > 1.5 * w, `wash ${p} against ${w}`);
});

test('tires: letting go chirps once, again only after gripping, and only on dry tarmac', async () => {
  const samples = await realSamples();
  const run = (surface) => {
    const car = makeCar({ rpm: 0.5, speed: 18 });
    for (const w of car.wheels) w.surface = surface;
    return render({ samples, car, seconds: 2.2, script: (t, c) => { const s = (t > 0.3 && t < 1) || t > 1.4 ? 0.8 : 0; c.wheels[2].slip = c.wheels[3].slip = s; } });
  };
  const dry = run('asphalt');
  assert.equal(dry.audio.debug.counts.chirp, 2);
  assert.ok(peak(dry.out) <= 0.98 && nanCount(dry.out) === 0);
  assert.equal(run('wet').audio.debug.counts.chirp, 0);
});

test('cockpit: the intake steps forward against the exhaust', async () => {
  const samples = await realSamples();
  for (const engine of Object.values(CAR_SPECS)) {
    const pull = (view) => render({ samples, engine, view, car: makeCar({ spec: engine, rpm: 0.7, throttle: 1, gear: 0 }), seconds: 1 }).audio.debug.graph.view;
    const out = pull('outside'), inside = pull('cockpit');
    assert.ok(inside.intake.gain.value / inside.engine.gain.value > 2 * out.intake.gain.value / out.engine.gain.value, engine.id);
  }
});
