// Contact, smoke and sound of the other cars in a room. The contact runs through two real net clients with a simulated
// link, so both sides see the other one late, as in the game. Spec: docs/superpowers/specs/2026-12-19-online-contact-design.md.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createNetClient, PREDICT_MAX, STALE_AFTER } from '../js/net/client.js';
import { createBodies, SOLID_AGE } from '../js/net/bodies.js';
import { createContact, overlap } from '../js/game/contact.js';
import { CAR_SPECS, createCar, stepCars, packFrame, DT } from '../js/physics/car.js';
import { FRAME_SIZE } from '../js/physics/frame.js';
import { cleanFrame } from '../js/net/protocol.js';
import { defaultBuild } from '../js/car/build.js';
import { TRACK_DEFS } from '../js/track/trackDefs.js';
import { createFlatTrack, wall } from './helpers/flatTrack.mjs';
import { TestAudioContext } from './helpers/webaudio.mjs';
import { createAudio } from '../js/audio/audio.js';
import { createOthers, otherLevel, otherPan, doppler, OTHER_VOICES, HEAR_RANGE } from '../js/audio/others.js';

const IDLE = { throttle: 0, brake: 0, steer: 0, handbrake: 0, boost: 0, shift: 0, manual: false };
const GAS = { ...IDLE, throttle: 1 };

/**
 * Two players, each with an own simulation, 60 frames and 20 states a second, `delay` ms one way to the server.
 * @param {{ a, b, delay, seconds, track, each }} o a, b: { car, x, z, yaw, speed, input }
 */
async function duel({ a, b, delay = 25, seconds = 1.5, track = createFlatTrack(), each, server = true }) {
  let t = 10000;
  const mail = [];
  const sides = [a, b].map((o, i) => {
    let ws;
    class WS { constructor() { this.readyState = 0; ws = this; } send(s) { mail.push({ at: t + delay, from: i, m: JSON.parse(s) }); } close() { this.readyState = 3; } }
    const net = createNetClient({ url: 'ws://t', WebSocketImpl: WS, now: () => t, setInterval: () => 1, clearInterval() {}, setTimeout: () => 1, clearTimeout() {} });
    const car = createCar(CAR_SPECS[o.car ?? 'kaido86'], 'arcade', { pos: { x: o.x, y: 0, z: o.z }, yaw: o.yaw ?? 0 });
    const v = o.speed ?? 0;
    car.vel.x = Math.sin(o.yaw ?? 0) * v; car.vel.z = Math.cos(o.yaw ?? 0) * v;
    for (const w of car.wheels) w.omega = v / w.r;
    return { net, car, input: o.input ?? IDLE, bodies: createBodies(), contact: createContact(), hits: [], get ws() { return ws; }, acc: 0 };
  });
  const players = [a, b].map((o, i) => ({ id: i + 1, name: `P${i + 1}`, car: o.car ?? 'kaido86', look: defaultBuild(o.car ?? 'kaido86'), score: 0 }));
  for (const [i, s] of sides.entries()) {
    const p = s.net.connect();
    s.ws.readyState = 1; s.ws.onopen(); await p;
    s.ws.onmessage({ data: JSON.stringify({ t: 'welcome', id: i + 1, code: 'ABCDE', track: TRACK_DEFS[0].id, host: 1, players }) });
  }
  const later = [];
  const frame = new Array(FRAME_SIZE);
  for (let n = 0; n < seconds * 60; n++) {
    t += 1000 / 60;
    for (const list = mail.splice(0); list.length;) {
      const e = list.shift();
      if (e.at > t) { mail.push(e); continue; }
      if (e.m.t === 'ping') later.push({ at: e.at + delay, to: e.from, m: { t: 'pong', c: e.m.c, ts: e.at } });
      if (e.m.t === 'state') later.push({ at: e.at + delay, to: 1 - e.from, m: { t: 'state', id: e.from + 1, ts: e.at, f: cleanFrame(e.m.f), d: 0, s: 0 } });
    }
    for (const list = later.splice(0); list.length;) {
      const e = list.shift();
      if (e.at > t) later.push(e); else if (server) sides[e.to].ws.onmessage({ data: JSON.stringify(e.m) });
    }
    for (const s of sides) {
      s.bodies.update(s.net, 1 / 60);
      for (let k = 0; k < 2; k++) {
        stepCars([s.car], [s.input], track, DT);
        const h = s.contact.step(s.car, s.bodies.list, (1 - k) * DT);
        if (h) s.hits.push(h.impact);
      }
      s.net.sendState(packFrame(s.car, frame), 0, 0);
    }
    each?.(n / 60, sides);
  }
  return sides;
}

test('overlap: separate boxes, side contact, corner contact', () => {
  const box = (x, z, yaw = 0) => ({ x, z, fx: Math.sin(yaw), fz: Math.cos(yaw), hl: 2.1, hw: 0.83 });
  assert.equal(overlap(box(0, 0), box(1.7, 0)), null);
  assert.equal(overlap(box(0, 0), box(0, 4.3)), null);
  const side = overlap(box(1.5, 0.5), box(0, 0));
  assert.ok(Math.abs(side.nx - 1) < 1e-9 && Math.abs(side.depth - 0.16) < 1e-9);
  assert.ok(side.x > 0.6 && side.x < 0.9, `contact between the doors: ${side.x}`);
  assert.equal(overlap(box(0, 0), box(2.8, 3.2, Math.PI / 4)), null, 'bounding circles touch, boxes do not');
  const corner = overlap(box(0, 0), box(1.4, 2.6, Math.PI / 4));
  assert.ok(corner && corner.z > 0.5);
});

for (const delay of [5, 25, 60]) {
  test(`rear-end hit at ${delay} ms: both cars feel it, speeds meet, nobody passes through`, async () => {
    let least = Infinity, first = null, after = null, before = null; // speeds in the frame before the first hit and 0.4 s later
    const [a, b] = await duel({ a: { x: 0, z: 0, speed: 22 }, b: { x: 0.2, z: 14, speed: 12 }, delay, seconds: 3,
      each: (time, s) => {
        least = Math.min(least, s[1].car.pos.z - s[0].car.pos.z);
        const v = s.map((o) => o.car.vel.z);
        if (first === null && s.some((o) => o.hits.length)) first = time;
        if (first === null) before = v; else if (!after && time > first + 0.4) after = v;
      } });
    assert.ok(a.hits.length && b.hits.length, `hits ${a.hits.length} / ${b.hits.length}`);
    assert.ok(least > 2.6, `closest ${least.toFixed(2)} m between the centers`);
    const what = `before ${before.map((v) => v.toFixed(1))}, after ${after.map((v) => v.toFixed(1))}`;
    assert.ok(after[0] < before[0] - 2.5 && after[1] > before[1], what);
    assert.ok(after[1] < before[0], `the hit car is not shot away: ${what}`);
    assert.ok(after[0] > before[1] - 3, `the hitting car is not stopped dead: ${what}`);
  });
}

test('side by side at 30 m/s: a lean on the other car does not throw anybody', async () => {
  let spin = 0, up = 0;
  const [a, b] = await duel({ a: { x: 0, z: 0, speed: 30, yaw: 0.05, input: GAS }, b: { x: 2.2, z: 0, speed: 30, input: GAS }, delay: 30, seconds: 2,
    each: (_, s) => { for (const o of s) { spin = Math.max(spin, Math.abs(o.car.angVel.y)); up = Math.max(up, o.car.pos.y); } } });
  assert.ok(a.hits.length > 0 && b.hits.length > 0);
  assert.ok(spin < 2.6, `spin ${spin}`);
  assert.ok(up < 1, 'stays on the ground');
  for (const s of [a, b]) assert.ok(s.car.speed > 22, `speed ${s.car.speed}`);
});

test('a heavy car moves a light one more than the other way round', async () => {
  const hit = async (car, other) => (await duel({ a: { car, x: 0, z: 0, speed: 20 }, b: { car: other, x: 0, z: 12 }, seconds: 1.2 }))[1].car.vel.z;
  const light = await hit('brawlerV8', 'kaido86'), heavy = await hit('kaido86', 'brawlerV8');
  assert.ok(light > heavy + 1, `${light} vs ${heavy}`);
});

test('cars that start in one place do not touch until they have been apart', async () => {
  const [a, b] = await duel({ a: { x: 0, z: 0 }, b: { x: 0, z: 0, input: GAS }, seconds: 2.5 });
  assert.equal(a.hits.length + b.hits.length, 0);
  assert.ok(Math.hypot(a.car.vel.x, a.car.vel.z) < 0.5);
  assert.ok(a.bodies.list[0].clear, 'apart now: solid from here on');
  a.bodies.release();
  assert.equal(a.bodies.list[0].clear, false);
});

test('pressed against a wall by another car, a car never leaves the track', async () => {
  const track = createFlatTrack({ walls: [wall(3, -200, 3, 400)] });
  let most = 0;
  await duel({ a: { x: 0, z: 0, speed: 25, yaw: 0.12, input: GAS, car: 'brawlerV8' }, b: { x: 1.9, z: 1, speed: 25, input: GAS }, track, seconds: 3,
    each: (_, s) => { for (const o of s) most = Math.max(most, o.car.pos.x); } });
  assert.ok(most < 2.6, `x ${most}`);
});

test('predicted pose: close to the real car, smooth, and back on it after a hit', async () => {
  let worst = 0, jerk = 0, last = null;
  await duel({ a: { x: 40, z: 0 }, b: { x: 0, z: 0, speed: 20, input: { ...GAS, steer: 0.25 } }, delay: 30, seconds: 4,
    each: (time, [a, b]) => {
      const o = a.bodies.list[0];
      if (!o || time < 0.5) return;
      worst = Math.max(worst, Math.hypot(o.frame[0] - b.car.pos.x, o.frame[2] - b.car.pos.z));
      const d = last && Math.hypot(o.frame[0] - last[0], o.frame[2] - last[1]);
      if (last?.[2]) jerk = Math.max(jerk, Math.abs(d - last[2]));
      last = [o.frame[0], o.frame[2], d];
    } });
  assert.ok(worst < 1.6, `off by ${worst.toFixed(2)} m`);
  assert.ok(jerk < 0.06, `step changes by ${jerk.toFixed(3)} m from frame to frame`);
});

/** A net stand-in for one other player with hand-set frames. */
function fakeNet(look = defaultBuild('kaido86')) {
  const n = { id: 1, age: 20, players: new Map([[1, { id: 1 }], [2, { id: 2, car: 'kaido86', look }]]), frame: new Array(FRAME_SIZE).fill(0) };
  n.frame[6] = 1;
  for (let i = 29; i < FRAME_SIZE; i++) n.frame[i] = 8;
  n.predictAt = (id, out) => { for (let i = 0; i < FRAME_SIZE; i++) out[i] = n.frame[i]; return n.age; };
  return n;
}

test('bodies: respawn jumps at once, old data is not solid, a leaver is gone, wild messages stay harmless', () => {
  const n = fakeNet(), b = createBodies(), out = new Array(FRAME_SIZE);
  b.update(n, 1 / 60);
  assert.equal(b.frameAt(2, out), true);
  n.frame[0] = 60;
  b.list[0].clear = true;
  b.update(n, 1 / 60);
  assert.equal(b.list[0].frame[0], 60);
  assert.equal(b.list[0].clear, false, 'it may have landed inside the own car');
  n.age = SOLID_AGE + 1; n.frame[7] = 30;
  for (let i = 0; i < 60; i++) b.update(n, 1 / 60);
  assert.equal(b.list[0].solid, false);
  assert.ok(Math.abs(b.list[0].frame[0] - 60) < 0.01, 'a frozen car stays where it is');
  n.age = 10; n.frame[7] = 1000; n.frame[6] = 0;
  b.update(n, 1 / 60);
  assert.ok(Math.hypot(b.list[0].vel.x, b.list[0].vel.z) <= 110.001);
  assert.ok(b.list[0].frame.every(Number.isFinite));
  n.age = -1;
  b.update(n, 1 / 60);
  assert.equal(b.frameAt(2, out), false);
  n.players.delete(2);
  b.update(n, 1 / 60);
  assert.equal(b.list.length, 0);
});

test('bodies: wheels roll with the speed, a locked wheel stands', () => {
  const n = fakeNet(), b = createBodies();
  n.frame[9] = 10; n.frame[31] = 8 + 16; // third wheel locked
  b.update(n, 1 / 60);
  const before = [...b.list[0].frame];
  b.update(n, 1 / 60);
  const r = CAR_SPECS.kaido86.wheelRadius, f = b.list[0].frame;
  assert.ok(Math.abs(f[17] - before[17] - 10 / r / 60) < 1e-6);
  assert.equal(f[23], before[23]);
});

test('predictAt: age, cap and stale data', async () => {
  let net;
  await duel({ a: { x: 0, z: 0 }, b: { x: 30, z: 0 }, seconds: 0.5, each: (_, s) => { net = s[0].net; } });
  const out = new Array(FRAME_SIZE);
  const age = net.predictAt(2, out);
  assert.ok(age >= 0 && age < 120, `age ${age}`);
  assert.equal(net.predictAt(9, out), -1);
  assert.ok(PREDICT_MAX < SOLID_AGE && SOLID_AGE < STALE_AFTER);
});

// --- sound --------------------------------------------------------------------------------------------------------------
const ear = { x: 0, y: 1, z: 0, rx: -1, rz: 0, vx: 0, vz: 0 };
const other = (id, x, z) => {
  const spec = CAR_SPECS.kaido86, car = createCar(spec, 'arcade', { pos: { x, y: 0, z }, yaw: 0 });
  car.rpm = 0.6; car.throttle = 1;
  return { id, spec, car };
};

test('others: level falls with distance, pan follows the side, closing cars sound higher', () => {
  assert.equal(otherLevel(3), 1);
  assert.ok(otherLevel(10) > otherLevel(30) && otherLevel(30) > otherLevel(80) && otherLevel(HEAR_RANGE) === 0);
  assert.ok(otherPan(10, 0, 1, 0) > 0.7 && otherPan(-10, 0, 1, 0) < -0.7 && Math.abs(otherPan(0, 10, 1, 0)) < 1e-9);
  assert.ok(doppler(30) > 1.05 && doppler(-30) < 0.95 && doppler(0) === 1);
});

test('others: only the nearest cars get a voice, and voices end with the distance', () => {
  const ac = new TestAudioContext({ sampleRate: 22050 });
  const o = createOthers(ac, { noise: ac.createBuffer(1, 22050, 22050), out: ac.createGain(), samples: () => ({}), squeal: () => [] });
  const cars = [10, 20, 30, 40, 50].map((d, i) => other(i, d, 0));
  o.update(cars, ear, 1 / 60);
  assert.equal(o.count, OTHER_VOICES);
  for (const c of cars) c.car.pos.x += 200;
  o.update(cars, ear, 1 / 60);
  assert.equal(o.count, 0);
});

test('audio: another car is heard near and not far, stops with the room, and contact makes a sound', () => {
  const level = (d) => {
    const ac = new TestAudioContext({ sampleRate: 22050 });
    const audio = createAudio({ context: ac, samples: {} });
    audio.unlock();
    audio.startEngine(CAR_SPECS.kaido86);
    const cars = d === null ? [] : [other(2, d, 0)];
    for (let i = 0; i < 40; i++) { audio.updateOthers(cars, ear, 1 / 60); ac.advance(1 / 60); }
    const s = ac.output.slice(-6000);
    return Math.sqrt(s.reduce((sum, v) => sum + v * v, 0) / s.length);
  };
  const near = level(6), mid = level(30), far = level(120);
  assert.ok(near > 0.01, `near ${near}`);
  assert.ok(near > 2 * mid && mid > far * 1.5, `${near} ${mid} ${far}`);
  const ac = new TestAudioContext({ sampleRate: 22050 });
  const audio = createAudio({ context: ac, samples: {} });
  audio.updateOthers([other(2, 5, 0)], ear, 1 / 60); // before unlock(): nothing
  audio.unlock();
  audio.startEngine(CAR_SPECS.kaido86);
  audio.updateOthers([other(2, 5, 0)], ear, 1 / 60);
  assert.equal(audio.debug.others, 1);
  audio.stopOthers();
  assert.equal(audio.debug.others, 0);
  audio.stopEngine();
  ac.advance(0.5);
  const from = ac.output.length;
  audio.sfx('contact', 0.8);
  ac.advance(0.3);
  assert.ok(Math.max(...ac.output.slice(from).map(Math.abs)) > 0.02);
});
