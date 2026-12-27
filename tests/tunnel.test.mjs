// The tunnels of the expressway: where they are, how much room they leave, what light and sound do at their mouths.
import './helpers/three.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ALL_TRACKS } from '../js/track/trackDefs.js';
import { buildTrack } from '../js/track/buildTrack.js';
import { KINDS } from '../js/game/traffic.js';
import { CAR_SPECS } from '../js/physics/car.js';
import { createAudio, ENVIRONMENTS, TUNNEL } from '../js/audio/audio.js';
import { readFileSync } from 'node:fs';
import { loadSamples } from '../js/audio/samples.js';
import { TestAudioContext, rms, peak, db, bandPower, nanCount, seeded, withRandom } from './helpers/webaudio.mjs';
const { depthIn, LAMP } = await import('../js/world/expressway/tubeLight.js');
const { section } = await import('../js/world/expressway/tunnel.js');
const { barrierEdges } = await import('../js/world/expressway/expressway.js');
const def = ALL_TRACKS.find((d) => d.tunnels), track = buildTrack(def);

test('two tunnels, dry inside, none on the older tracks', () => {
  assert.deepEqual(ALL_TRACKS.filter((d) => d.tunnels).map((d) => d.id), ['akagane-expressway']);
  // The gallery beside the road over the mountains keeps the rain off as well.
  const roofs = track.routes.flatMap((o) => (o.def.cuts ?? []).filter((c) => c.roof).map((c) => c.roof.map((u) => o.base + u)));
  assert.equal(roofs.length, 1); assert.deepEqual(def.roofed, [...def.tunnels.map((t) => [t.from, t.to]), ...roofs]);
  const [a, b] = def.tunnels;
  assert.ok(a.to - a.from > 800 && b.to - b.from > 300 && a.to < b.from && b.to < track.length);
  assert.equal(depthIn(def.tunnels, a.from), 0);
  assert.equal(depthIn(def.tunnels, a.from + 40), 40);
  assert.equal(depthIn(def.tunnels, b.to + 15), -15);
});

test('the walls stand behind the barrier the car hits, close to it, and a truck fits under lamps and ceiling', () => {
  const edges = barrierEdges(track), n = track.points.length, tall = Math.max(...Object.values(KINDS).map((k) => k.height));
  assert.ok(LAMP.high > tall + 1);
  for (const t of def.tunnels) for (let d = t.from; d < t.to; d += 20) {
    const [left, right] = edges.map((e) => e[Math.round(d / track.length * n)]);
    for (const v of [left, right]) assert.ok(v > 9 && v < 10.2, `${d}: ${v}`);
    const s = section(t.shape ?? 'arch', left, right);
    for (let i = 1; i < s.length; i++) assert.ok(Math.hypot(s[i].x - s[i - 1].x2, s[i].y - s[i - 1].y2) < 0.02, `gap at ${d}, piece ${i}`);
    for (const p of s) {
      assert.ok(p.nx * -p.x + p.ny * (2.5 - p.y) > -0.5, 'faces inward');
      if (p.y > 0.2) assert.ok(Math.abs(p.x) > 8.5 || p.y > tall + 0.5, `${p.x} ${p.y}`);
    }
  }
});

test('a tunnel makes the exhaust louder and harder, smoothly, and leaves nothing behind', () => {
  const render = (inside, view) => withRandom(seeded(3), () => {
    const ac = new TestAudioContext({ sampleRate: 44100 }), audio = createAudio({ context: ac, samples: {} });
    audio.setEnvironment('open', true); audio.unlock(); audio.setView(view); audio.startEngine(CAR_SPECS.kaido86);
    const car = { speed: 30, rpm: 0.75, throttle: 1, gear: 3, slip: 0, input: { throttle: 1, brake: 0 }, surface: 'asphalt', wheels: [] };
    for (let k = 0; k < 90; k++) { audio.setTunnel(inside(k / 60)); audio.update(car, 1 / 60); ac.advance(1 / 60); }
    return { ac, audio };
  });
  for (const view of ['outside', 'cockpit']) {
    const dry = render(() => 0, view), wet = render(() => 1, view);
    const g = wet.audio.debug.graph, from = 44100, to = 44100 * 1.45 | 0;
    assert.equal(nanCount(wet.ac.output), 0);
    assert.ok(Math.abs(g.engineLoud.gain.value - TUNNEL.engine) < 0.02 && Math.abs(g.tunnel.send.gain.value - 1) < 0.02);
    const more = db(rms(wet.ac.output, from, to)) - db(rms(dry.ac.output, from, to));
    assert.ok(more > 1 && more < 6, `${view}: ${more} dB`);
    const rasp = (r) => 10 * Math.log10(bandPower(r.ac.output, 44100, [[1200, 3000]], from, 16384)[0]);
    assert.ok(rasp(wet) - rasp(dry) > 3.5, `${view}: rasp ${rasp(wet) - rasp(dry)} dB`);
  }
  const past = render((t) => (t < 0.5 ? 1 : 0), 'outside').audio.debug.graph;
  assert.ok(past.engineRasp.gain.value < 0.05 && past.tunnel.send.gain.value < 0.02 && past.verbDuck.gain.value > 0.98 && past.rain.gain.value > 0.98);
  const plain = createAudio({ context: new TestAudioContext({ sampleRate: 44100 }), samples: {} });
  plain.setEnvironment('rock'); plain.unlock();
  assert.equal(plain.debug.graph.tunnel, undefined, 'other tracks pay for no second reverb');
  assert.ok(ENVIRONMENTS.tunnel.rt > ENVIRONMENTS.rock.rt);
});

test('the pops of a lift stand out from the engine, also in a tunnel', async () => {
  const samples = await loadSamples(new TestAudioContext({ sampleRate: 44100 }), async (url) => readFileSync(new URL(`../${url}`, import.meta.url)));
  const bang = (inside, lift, pop = true) => withRandom(seeded(5), () => {
    const ac = new TestAudioContext({ sampleRate: 44100 }), audio = createAudio({ context: ac, samples });
    audio.setEnvironment('open', true); audio.unlock(); audio.startEngine(CAR_SPECS.raijinGt);
    const car = { speed: 30, rpm: 0.8, throttle: 0, gear: 3, slip: 0, input: { throttle: 0, brake: 0 }, surface: 'asphalt', wheels: [] };
    for (let k = 0; k < 42; k++) { audio.setTunnel(inside); if (k === 30 && pop) audio.pop(0.8, 0, true, lift); audio.update(car, 1 / 60); ac.advance(1 / 60); }
    assert.equal(nanCount(ac.output), 0);
    assert.ok(peak(ac.output) < 0.98);
    return db(rms(ac.output, 22050, 22050 + 3500));
  });
  for (const inside of [0, 1]) {
    const shot = bang(inside, true), plain = bang(inside, false), none = bang(inside, false, false);
    assert.ok(shot > plain + 0.8 && shot > none + 4, `inside ${inside}: ${shot} dB, others ${plain}, engine ${none}`);
  }
});

test('the streak of a street lamp on the wet road never blinds, and there is none in a dry tunnel', async () => {
  const { createTubeLights } = await import('../js/world/expressway/tubeLight.js');
  const { STREET, STREET_COLOR, STREET_POWER, streetEvery } = await import('../js/world/expressway/streetLamps.js');
  const track = buildTrack(ALL_TRACKS.find((t) => t.id === 'akagane-expressway')), tunnels = track.def.tunnels.map((t) => ({ ...t }));
  const every = streetEvery(track.length), lights = createTubeLights({ add() {} }, track, tunnels, { ...STREET, every, power: STREET_POWER, color: STREET_COLOR });
  const power = () => lights.list.map((l) => l.intensity * l.userData.streak[3]);
  let most = 0;
  for (let d = 6500; d < 6500 + every; d += 3) { lights.update(d); most = Math.max(most, ...power()); }
  assert.ok(most > 0.3 && most <= 1.1, `power of the streak ${most.toFixed(2)}`); // a head lamp has 1.1
  lights.update((tunnels[0].from + tunnels[0].to) / 2);
  assert.ok(lights.list.some((l) => l.intensity > 0) && power().every((p) => p === 0));
});
