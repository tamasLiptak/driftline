// Nitro, cockpit, curb, gear whine, handbrake, impacts and the new recordings (js/audio/audio.js),
// rendered offline with tests/helpers/webaudio.mjs (Node has no OfflineAudioContext).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { CAR_SPECS } from '../js/physics/car.js';
import { createAudio, whinePitch, CURB_STRIPE, squealSources } from '../js/audio/audio.js';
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

test('recordings: all new files load, mono 44.1 kHz, under 1 MB together, and are used', async () => {
  const keys = ['nitroIgnite', 'nitroEnd', 'handbrake', 'shifter', 'tireSqueal2', 'thud', 'fireRoar'];
  let bytes = 0;
  for (const k of keys) {
    assert.ok(SAMPLES[k]?.url, k);
    bytes += statSync(new URL(`../${SAMPLES[k].url}`, import.meta.url)).size;
  }
  assert.ok(bytes < 1024 * 1024, `${bytes} bytes`);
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
  assert.ok(grains.tireSqueal > 0 && grains.tireSqueal2 > 0, `grains ${JSON.stringify(grains)}`);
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
