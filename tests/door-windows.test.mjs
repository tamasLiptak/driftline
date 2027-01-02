// The front side windows (js/car/doorWindows.js): where the glass goes, how the switch works, and what they let in (js/audio/audio.js).
import './helpers/three.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DESIGNS } from '../js/car/designs.js';
import { CAR_SPECS } from '../js/physics/car.js';
import { createAudio } from '../js/audio/audio.js';
import { TestAudioContext, rms, peak, db, bandPower, nanCount, seeded, withRandom } from './helpers/webaudio.mjs';
const { doorPlan, createWindowMotor, TRAVEL } = await import('../js/car/doorWindows.js'); // after the helper, which finds three.js

/** doorGlass() of DOOR_GLSL in JavaScript, with the glass `drop` m down. */
function glassAt({ slide, post, edges }, z, y, drop) {
  if (drop <= 0 || z < post[0] + (y - post[1]) * post[2]) return 1;
  let shut = 1, now = 1;
  for (const [nz, ny, c] of edges) { const e = c - nz * z - ny * y; shut = Math.min(shut, e); const f = e - drop * (nz * slide[0] + ny * slide[1]), h = Math.max(0.03 - Math.abs(now - f), 0) / 0.03; now = Math.min(now, f) - h * h * 0.0075; }
  return shut < -0.015 ? 1 : now;
}
const inside = (side, z, y) => side.reduce((hit, [z0, y0], k) => { const [z1, y1] = side[(k + 1) % side.length]; return (y0 > y) !== (y1 > y) && z < (z1 - z0) * (y - y0) / (y1 - y0) + z0 ? !hit : hit; }, false);

for (const id of Object.keys(CAR_SPECS)) test(`${id}: the door glass goes down evenly and wholly, quarter window and windscreen stay`, () => {
  const c = DESIGNS[id].cabin, plan = doorPlan(c), side = c.openings.side;
  assert.ok(plan.edges.length >= 2 && plan.edges.length <= 5, `${plan.edges.length} edges`);
  assert.ok(plan.full > 0.2 && plan.full < 0.45, `${plan.full} m`);
  const door = [], quarter = [];
  for (let z = -1.5; z < 0.6; z += 0.02) for (let y = 0.9; y < 1.32; y += 0.01) {
    if (inside(side, z, y)) (z > plan.post[0] + (y - plan.post[1]) * plan.post[2] ? door : quarter).push([z, y]);
  }
  const left = (list, k) => list.filter(([z, y]) => glassAt(plan, z, y, k * plan.full) >= 0).length / list.length;
  assert.equal(left(door, 0), 1);
  assert.ok(left(door, 0.01) > 0.9, 'hardly open');
  const half = left(door, 0.5);
  assert.ok(half > 0.2 && half < 0.6, `half way ${half}`);
  assert.equal(left(door, 1), 0);
  assert.equal(left(quarter, 1), 1);
  const { front, a } = c.base;
  for (const [z, y] of [[front, side[0][1]], [(front + a[1]) / 2 + 0.02, side[0][1]], [c.top.front, side.at(-1)[1]]]) assert.ok(glassAt(plan, z, y, plan.full) >= 0, `windscreen at ${z}`);
});

test('the switch: all the way, a stop on the way, back from there, closed for a new run', () => {
  const m = createWindowMotor(), run = (s) => { for (let t = 0; t < s; t += 1 / 60) m.update(1 / 60); };
  m.press(); run(TRAVEL * 0.5);
  assert.ok(m.open > 0.4 && m.open < 0.5 && m.moving === 1);
  m.press(); const at = m.open; run(1);
  assert.deepEqual([m.open, m.moving], [at, 0]);
  m.press(); run(0.5);
  assert.ok(m.open < at && m.moving === -1);
  run(TRAVEL); assert.deepEqual([m.open, m.moving], [0, 0]);
  m.press(); run(TRAVEL + 0.3); assert.deepEqual([m.open, m.moving], [1, 0]);
  m.press(); m.update(0); assert.equal(m.open, 1);
  m.close(); assert.deepEqual([m.open, m.moving], [0, 0]);
  m.press(); assert.equal(m.moving, 1);
});

/** 1 s at a steady speed with the windows at `open`. */
function drive(open, { view = 'cockpit', speed = 30, tunnel = 0, rain = 0, car = 'kaido86', each } = {}) {
  return withRandom(seeded(3), () => {
    const ac = new TestAudioContext({ sampleRate: 44100 }), audio = createAudio({ context: ac, samples: {} });
    audio.setEnvironment('open', !!tunnel); audio.unlock(); audio.setView(view); audio.setWeather({ rain }); audio.startEngine(CAR_SPECS[car]);
    const state = { speed, rpm: 0.7, throttle: 0.8, gear: 4, slip: 0, input: { throttle: 0.8, brake: 0 }, surface: 'asphalt', wheels: [] };
    for (let k = 0; k < 60; k++) { if (each) each(audio, k); else audio.setWindow(open, 0); if (tunnel) audio.setTunnel(tunnel); audio.update(state, 1 / 60); ac.advance(1 / 60); }
    assert.equal(nanCount(ac.output), 0);
    return { out: ac.output, audio };
  });
}
const from = 44100 * 0.6 | 0, level = (r) => db(rms(r.out, from)), band = (r, lo, hi) => 10 * Math.log10(bandPower(r.out, 44100, [[lo, hi]], from, 16384)[0]);

/** Loudness as the ear weighs it (A curve), dB: the plain level is mostly the boom of the cabin. */
const THIRDS = Array.from({ length: 27 }, (_, k) => [40 * 2 ** (k / 3), 40 * 2 ** ((k + 1) / 3)]);
const curve = (f) => { const q = f * f; return 12194 ** 2 * q * q / ((q + 20.6 ** 2) * Math.sqrt((q + 107.7 ** 2) * (q + 737.9 ** 2)) * (q + 12194 ** 2)); };
const heard = (r) => 10 * Math.log10(bandPower(r.out, 44100, THIRDS, from, 16384).reduce((s, v, k) => s + v * curve(Math.sqrt(THIRDS[k][0] * THIRDS[k][1])) ** 2, 0));

for (const [name, o] of [['town', { speed: 14 }], ['fast', { speed: 30 }], ['flat out', { speed: 65, car: 'valkor' }], ['tunnel', { speed: 30, tunnel: 1 }], ['rain', { speed: 14, rain: 1 }]]) {
  test(`open windows, ${name}: clearer and louder than closed, not harsh`, () => {
    const shut = drive(0, o), half = drive(0.5, o), open = drive(1, o), out = drive(0, { ...o, view: 'outside' });
    const all = level(open) - level(shut), more = heard(open) - heard(shut), less = heard(half) - heard(shut), clear = band(open, 2000, 6000) - band(shut, 2000, 6000), harsh = band(open, 2000, 6000) - band(out, 2000, 6000);
    const say = `level +${all.toFixed(1)} dB, heard +${more.toFixed(1)} dB, 2 to 6 kHz +${clear.toFixed(1)} dB, against outside ${harsh.toFixed(1)} dB, half +${less.toFixed(1)} dB, peak ${peak(open.out).toFixed(2)}`;
    if (process.env.SAY) console.log(name, say);
    assert.ok(all > 0 && all < 5, say);
    assert.ok(more > 1.2 && more < 7, say);
    assert.ok(clear > 5, say);
    assert.ok(harsh < 2, say);
    assert.ok(less > 0.8 && less < more + 0.3 && peak(open.out) < 0.98, say);
  });
}

test('the windows change nothing outside the car, nothing when closed, and the radio stays in the car', () => {
  const a = drive(0, { view: 'outside' }), b = drive(1, { view: 'outside' });
  assert.ok(Math.abs(level(a) - level(b)) < 0.01);
  const g = drive(0, { each: (audio, k) => audio.setWindow(k < 12 ? 1 : 0, 0) }).audio.debug.graph;
  assert.ok(Math.abs(g.view.engineLp.frequency.value - 1700) < 20 && g.gusts.every((x) => x.level.value < 0.002) && g.rumble.level.value < 0.002);
  assert.ok(drive(1).audio.radio.inside);
});

test('the motor is heard only while the glass moves, and goes down without a click', () => {
  const quiet = drive(0, { speed: 0 }), moving = drive(0, { speed: 0, each: (audio, k) => audio.setWindow(Math.min(1, k / 180), 1) });
  assert.equal(moving.audio.debug.counts?.window ?? 1, 1);
  assert.ok(level(moving) > level(quiet));
  let jump = 0; for (let i = from; i < moving.out.length; i++) jump = Math.max(jump, Math.abs(moving.out[i] - moving.out[i - 1]));
  assert.ok(jump < 0.25, `${jump}`);
});
