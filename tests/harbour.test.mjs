// The sounds of the port: what happens where (js/world/port/sounds.js) and how it is heard (js/audio/harbour.js), rendered offline.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { CAR_SPECS } from '../js/physics/car.js';
import { createAudio } from '../js/audio/audio.js';
import { createHarbour, PLACES, SHOTS, VOICES } from '../js/audio/harbour.js';
import { SAMPLES, loadSamples } from '../js/audio/samples.js';
import { buildTrack } from '../js/track/buildTrack.js';
import { ALL_TRACKS } from '../js/track/trackDefs.js';
import { planPort, LIFT, RAIL, FIREWORKS, trainAt } from '../js/world/port/plan.js';
import { createSounds } from '../js/world/port/sounds.js';
import { TestAudioContext, seeded, withRandom, rms, db, nanCount } from './helpers/webaudio.mjs';

const SR = 44100, FRAME = 768 / SR, at = (s) => Math.round(s * SR);
const all = await loadSamples(new TestAudioContext({ sampleRate: SR }), async (url) => readFileSync(new URL(`../${url}`, import.meta.url)));
const OWN = Object.keys(SAMPLES).filter((k) => SAMPLES[k].place === 'harbour');
const EAR = { x: 0, y: 1, z: 0, rx: 1, rz: 0, vx: 0, vz: 0 };
const only = (kind, d = 10) => ({ places: [{ kind, points: [{ x: d, y: 1, z: 0 }], on: 1 }], shots: [] });

/** The voices alone. script(t, what, ear) before every frame. */
function bare(what, seconds, { samples = all, script, ear = { ...EAR } } = {}) {
  const ac = new TestAudioContext({ sampleRate: SR }), noise = ac.createBuffer(1, SR * 3, SR), random = seeded(5);
  noise.getChannelData(0).forEach((_, i, a) => { a[i] = random() * 2 - 1; });
  const h = createHarbour(ac, { noise, loops: ac.destination, calls: ac.destination, sample: (k) => samples[k], random });
  h.set(what);
  for (let k = 0; k * FRAME < seconds; k++) { script?.(k * FRAME, what, ear); h.update(ear); ac.advance(FRAME); }
  return { out: ac.output, debug: h.debug, h };
}
const track = buildTrack(ALL_TRACKS.find((d) => d.id === 'hagane-harbor')), plan = planPort(track);
const CALM = { night: true, rain: 0, wind: 0, heli: { x: 0, y: 100, z: -400 }, welds: [{ x: 0, y: 5, z: -190 }], weldOn: (k, t) => t % 2 < 1 };

test('recordings: mono, under 2.7 MB together, only fetched for the port, loops without a seam', async () => {
  let bytes = 0;
  for (const k of OWN) { assert.equal(all[k]?.numberOfChannels, 1, k); bytes += statSync(new URL(`../${SAMPLES[k].url}`, import.meta.url)).size; }
  assert.ok(OWN.length === 9 && bytes < 2.7 * 1024 * 1024, `${bytes} bytes`);
  const asked = []; await loadSamples({ decodeAudioData: async () => ({}) }, async (url) => { asked.push(url); }, (s) => !s.place);
  assert.ok(asked.length > 40 && !asked.some((u) => u.includes('harbor')));
  for (const k of OWN) {
    const x = all[k].getChannelData(0), sr = all[k].sampleRate, { loop, cuts } = SAMPLES[k];
    if (loop) { const [a, b] = loop.map((s) => Math.round(s * sr)); for (const i of [-300, -1, 0, 1, 300]) assert.ok(Math.abs(x[a + i] - x[b + i]) < 0.03, `${k} at ${i}`); }
    for (const [from, length] of cuts ?? []) assert.ok(from + length <= all[k].duration + 1e-3 && Math.abs(x[Math.round((from + length) * sr) - 2]) < 0.01, `${k} ${from}`);
  }
  for (const P of [...Object.values(PLACES), ...Object.values(SHOTS)]) if (P.sample) assert.ok(SAMPLES[P.sample], P.sample);
});

test('every place is heard near, less far away, not beyond its range; with recordings and without', () => {
  for (const samples of [all, {}]) for (const [kind, P] of Object.entries(PLACES)) {
    const near = bare(only(kind, P.near * 0.5), 1.5, { samples }), far = bare(only(kind, P.near + (P.range - P.near) * 0.6), 1.5, { samples }), gone = bare(only(kind, P.range + 5), 0.3, { samples });
    const a = db(rms(near.out, at(0.5), at(1.5))), b = db(rms(far.out, at(0.5), at(1.5)));
    assert.equal(nanCount(near.out), 0, kind);
    assert.ok(a > -42 && a < -8, `${kind} ${samples === all ? 'recorded' : 'synth'}: ${a.toFixed(1)} dB`);
    assert.ok(b < a - 5, `${kind}: far ${b.toFixed(1)}, near ${a.toFixed(1)}`);
    assert.deepEqual(gone.debug.loops, []);
  }
});

test('a single sound arrives as late as sound does, rings out and is dropped; never too many', () => {
  for (const samples of [all, {}]) for (const [kind, S] of Object.entries(SHOTS)) {
    const d = Math.min(S.range * 0.5, 343), what = { places: [], shots: [] };
    const r = bare(what, d / 343 + 1.2, { samples, script: (t, w) => { w.shots.length = 0; if (t === 0) w.shots.push({ kind, x: d, y: 1, z: 0, power: 1 }); } });
    assert.equal(r.debug.counts[kind], 1);
    assert.ok(rms(r.out, 0, at(d / 343)) < 1e-5, `${kind} too early`);
    assert.ok(rms(r.out, at(d / 343), r.out.length) > 1e-3, `${kind} silent`);
  }
  const many = bare({ places: [], shots: [] }, 0.5, { script: (t, w) => { w.shots.length = 0; for (let i = 0; i < 3; i++) w.shots.push({ kind: 'clang', x: 5, y: 1, z: 0 }); } });
  assert.equal(many.debug.shots.length, VOICES);
  const over = bare({ places: [], shots: [] }, 3, { script: (t, w) => { w.shots.length = 0; if (t === 0) w.shots.push({ kind: 'clang', x: 5, y: 1, z: 0 }); } });
  assert.deepEqual(over.debug.shots, []);
});

test('the sounds keep time with what is drawn', () => {
  const s = createSounds(plan, track.bounds, CALM), focus = { x: 34, y: 0, z: 0 }, seen = [], of = (k) => s.places.find((p) => p.kind === k);
  let moved = 0, still = 0;
  for (let t = 0; t < 260; t += 1 / 60) {
    s.update(t, focus);
    for (const p of s.shots) { assert.ok(SHOTS[p.kind] && Number.isFinite(p.x + p.y + p.z + p.power), p.kind); seen.push([p.kind, t]); }
    if (of('crane').on > 0.5) moved++; else if (of('crane').on === 0) still++;
    const x = trainAt(t + 6), rolls = of('freight'); assert.equal(rolls.on > 0, x < RAIL.shed - 5 && x + RAIL.wagons * RAIL.pitch > RAIL.end + 5);
    if (rolls.on) for (const p of rolls.points) assert.ok(p.x >= RAIL.end - 1e-6 && p.x <= RAIL.shed + 1e-6);
  }
  for (const p of s.places) assert.ok(PLACES[p.kind] && p.points.every((q) => Number.isFinite(q.x + q.y + q.z)) && p.on >= 0 && p.on <= 1, p.kind);
  const times = (k) => seen.filter((q) => q[0] === k).map((q) => q[1]);
  assert.ok(moved > 60 * 60 && still > 60 * 5, `${moved} ${still}`);
  assert.equal(times('land').length, 4);
  for (const t of times('land')) assert.ok(Math.abs(((t + 6) % LIFT.round) - 35.5) < 0.05);
  assert.ok(times('trainhorn').length >= 2 && times('horn').length === 3 && times('foghorn').length === 0);
  assert.ok(Math.abs(times('burst').length - 4 * FIREWORKS.rockets) <= 1, `${times('burst').length}`);
  assert.ok(times('clang').length > 12 && times('gull').length > 3);
});

test('weather: storm brings surf and fog horn and no fireworks or gulls; rain drums on the hall', () => {
  const calm = createSounds(plan, track.bounds, CALM), storm = createSounds(plan, track.bounds, { ...CALM, rain: 1, wind: 1, inside: () => 1 }), kinds = new Set();
  for (let t = 0; t < 130; t += 1 / 30) { storm.update(t, { x: 34, y: 0, z: 0 }); for (const s of storm.shots) kinds.add(s.kind); }
  const on = (s, k) => s.places.find((p) => p.kind === k)?.on ?? 0;
  assert.ok(on(storm, 'surf') > 3 * on(calm, 'surf') && on(storm, 'lap') < on(calm, 'lap') && on(storm, 'roof') === 1 && on(calm, 'roof') === 0);
  assert.ok(kinds.has('foghorn') && !kinds.has('burst') && !kinds.has('gull'));
});

test('in the game: heard while driving, silent after stopEngine, a pause and on another track; the hall takes the rain and rings', () => {
  const run = (script, seconds = 2) => withRandom(seeded(3), () => {
    const ac = new TestAudioContext({ sampleRate: SR }), audio = createAudio({ context: ac, samples: all }), ear = { ...EAR };
    audio.setNature(only('surf')); audio.unlock(); audio.startEngine(CAR_SPECS.kaido86);
    for (let k = 0; k * FRAME < seconds; k++) { if (script(k * FRAME, audio) !== false) audio.updateNature(ear, null, 0); ac.advance(FRAME); }
    return { out: ac.output, audio };
  });
  const on = run(() => true);
  assert.deepEqual(on.audio.debug.harbour.loops, ['surf']);
  assert.ok(db(rms(on.out, at(1), at(2))) > -45, `${db(rms(on.out, at(1), at(2)))}`);
  for (const end of [(a) => a.stopEngine(), (a) => a.setNature(null), () => {}]) {
    let done = false;
    const r = run((t, a) => { if (t < 1) return true; if (!done) { done = true; end(a); } return false; });
    assert.ok(rms(r.out, at(1.8), at(2)) < 2e-4, `${rms(r.out, at(1.8), at(2))}`);
  }
  const ac = new TestAudioContext({ sampleRate: SR }), audio = createAudio({ context: ac, samples: all });
  audio.setNature(only('surf')); audio.unlock(); audio.startEngine(CAR_SPECS.kaido86);
  const go = (inside) => { for (let k = 0; k < 40; k++) { audio.updateNature(EAR, null, inside); ac.advance(FRAME); } };
  go(0); assert.equal(audio.debug.env, 'open');
  go(1); assert.equal(audio.debug.env, 'hall'); assert.ok(audio.debug.graph.rain.gain.value < 0.3);
  go(0); assert.equal(audio.debug.env, 'open'); assert.ok(audio.debug.graph.rain.gain.value > 0.9);
  go(1); audio.stopEngine(); ac.advance(1); assert.equal(audio.debug.env, 'open'); assert.ok(audio.debug.graph.rain.gain.value > 0.9);
});

test('a sea at the bridge: the blow at once, its water on the road later than at the wall, and quiet after that', () => {
  const level = (falls) => { const what = { places: [], shots: [] }, { out, debug } = bare(what, 7.5, { script: (t, w) => { w.shots.length = 0; if (t === 0) w.shots.push({ kind: 'breaker', x: 12, y: 1, z: 0, power: 1, falls }); } }); assert.equal(nanCount(out), 0); assert.deepEqual(debug.shots, []); return (a, b) => rms(out, at(a), at(b)); };
  const wall = level(undefined), bridge = level(2.7);
  assert.ok(db(bridge(0.05, 0.4)) > -30); assert.ok(bridge(3.1, 3.9) > 1.5 * wall(3.1, 3.9)); assert.ok(db(bridge(6.9, 7.4)) < -70);
});
