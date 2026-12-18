// Ghost car: recording, compact encoding, decoding of broken text and playback as physics frames.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GHOST_HZ, createRecorder, encodeGhost, decodeGhost, createGhostPlayer } from '../js/game/ghost.js';
import { FRAME_SIZE } from '../js/physics/frame.js';

const DT = 1 / 120;
const RUN = 180;

/** Synthetic drive: a big arc with a slow wobble, speed rising, a hill, steering that changes. */
function pathAt(t) {
  const R = 900;
  const s = 10 * t + 0.1 * t * t;                 // distance along the arc
  const a = s / R + 0.05 * Math.sin(t * 0.7);     // angle on the arc, with a wobble
  const yaw = a + Math.PI / 2;
  return {
    pos: { x: R * Math.cos(a) - R + 1500, y: 20 * Math.sin(t / 30), z: R * Math.sin(a) - 2000 },
    yaw, steer: 0.4 * Math.sin(t * 1.3),
  };
}

function carAt(car, t) {
  const p = pathAt(t);
  car.pos.x = p.pos.x; car.pos.y = p.pos.y; car.pos.z = p.pos.z;
  car.quat.x = 0; car.quat.y = Math.sin(p.yaw / 2); car.quat.z = 0; car.quat.w = Math.cos(p.yaw / 2);
  car.steerAngle = p.steer;
  return car;
}

const EVENTS = [31.25, 62.5, 95.0083, 120, 151.3, RUN];

function record(run = RUN) {
  const rec = createRecorder();
  const car = { pos: { x: 0, y: 0, z: 0 }, quat: { x: 0, y: 0, z: 0, w: 1 }, steerAngle: 0 };
  const steps = Math.round(run / DT);
  let e = 0;
  for (let k = 0; k <= steps; k++) {
    const t = k * DT;
    rec.sample(carAt(car, t), t);
    while (e < EVENTS.length && EVENTS[e] <= t + 1e-9 && EVENTS[e] <= run) rec.event(EVENTS[e++]);
  }
  return rec.finish(run, { carId: 'kaido86', build: { paint: 3 } });
}

const dist = (f, p) => Math.hypot(f[0] - p.x, f[1] - p.y, f[2] - p.z);

test('ghost: record, encode, decode and play back a 180 s run', () => {
  const ghost = record();
  assert.equal(ghost.v, 1);
  assert.equal(ghost.hz, GHOST_HZ);
  assert.equal(ghost.time, RUN);
  assert.equal(ghost.carId, 'kaido86');
  assert.deepEqual(ghost.build, { paint: 3 });
  assert.deepEqual(ghost.splits, EVENTS);

  const text = encodeGhost(ghost);
  assert.equal(typeof text, 'string');
  assert.ok(text.length < 100_000, `encoded ${text.length} chars`);
  const back = decodeGhost(text);
  assert.ok(back, 'decodes');
  assert.equal(back.time, RUN);
  assert.equal(back.hz, GHOST_HZ);
  assert.equal(back.carId, 'kaido86');
  assert.deepEqual(back.build, { paint: 3 });
  assert.deepEqual(back.splits, EVENTS, 'splits exact');

  for (const g of [ghost, back]) {
    const player = createGhostPlayer(g, { wheelRadius: 0.31 });
    assert.equal(player.time, RUN);
    assert.deepEqual(player.splits, EVENTS);
    const out = new Array(FRAME_SIZE);
    let worstAt = 0, worstBetween = 0;
    for (let i = 0; i <= RUN * GHOST_HZ; i++) {
      const t = i / GHOST_HZ;
      assert.equal(player.frame(t, out), out);
      worstAt = Math.max(worstAt, dist(out, pathAt(t).pos));
      const q = Math.hypot(out[3], out[4], out[5], out[6]);
      assert.ok(Math.abs(q - 1) < 1e-6, `unit quaternion at ${t}`);
      if (i < RUN * GHOST_HZ) {
        const tm = t + 0.5 / GHOST_HZ;
        player.frame(tm, out);
        worstBetween = Math.max(worstBetween, dist(out, pathAt(tm).pos));
        assert.ok(Math.abs(Math.hypot(out[3], out[4], out[5], out[6]) - 1) < 1e-6);
      }
    }
    assert.ok(worstAt < 0.02, `at samples ${worstAt} m`);
    assert.ok(worstBetween < 0.05, `between samples ${worstBetween} m`);
    // Heading and steering follow the path.
    player.frame(100.025, out);
    const p = pathAt(100.025);
    const yaw = 2 * Math.atan2(out[4], out[6]);
    assert.ok(Math.abs(Math.atan2(Math.sin(yaw - p.yaw), Math.cos(yaw - p.yaw))) < 0.002, 'yaw');
    assert.ok(Math.abs(out[10] - p.steer) < 0.01, 'steer');
    // Velocity from neighbouring samples: about the path velocity (central difference of the path).
    const pa = pathAt(100.025 - 1e-3).pos, pb = pathAt(100.025 + 1e-3).pos;
    const want = [(pb.x - pa.x) / 2e-3, (pb.y - pa.y) / 2e-3, (pb.z - pa.z) / 2e-3];
    const err = Math.hypot(out[7] - want[0], out[8] - want[1], out[9] - want[2]);
    assert.ok(err < 0.3, `velocity off by ${err} m/s`);
  }
});

test('ghost: a full frame with the fixed values, no allocation when out is passed', () => {
  const player = createGhostPlayer(record(20), { wheelRadius: 0.3 });
  const out = new Array(FRAME_SIZE).fill(-1);
  player.frame(7.3, out);
  assert.equal(out.length, FRAME_SIZE);
  for (let i = 0; i < FRAME_SIZE; i++) assert.ok(Number.isFinite(out[i]), `slot ${i}`);
  for (let i = 11; i <= 15; i++) assert.equal(out[i], 0, `rpm/pedals ${i}`);
  for (let w = 0; w < 4; w++) {
    assert.ok(out[16 + w * 3] >= 0 && out[16 + w * 3] <= 1, 'compression');
    assert.ok(out[17 + w * 3] >= 0 && out[17 + w * 3] < Math.PI * 2, 'spin wrapped');
    assert.equal(out[18 + w * 3], 0, 'slip');
    assert.equal(out[29 + w], 8, 'grounded asphalt');
  }
  assert.equal(out[28], 3, 'gear');
  const fresh = player.frame(7.3);
  assert.deepEqual(fresh, out);
  const custom = createGhostPlayer(record(5), { wheelRadius: 0.3, compression: [0.1, 0.2, 0.3, 0.4] }).frame(1);
  assert.deepEqual([custom[16], custom[19], custom[22], custom[25]], [0.1, 0.2, 0.3, 0.4]);
});

test('ghost: time clamps before the start and after the finish, velocity is 0 there', () => {
  const ghost = record(30);
  const player = createGhostPlayer(ghost, { wheelRadius: 0.3 });
  const start = player.frame(0), before = player.frame(-5), end = player.frame(30), after = player.frame(99);
  assert.deepEqual(before, start);
  assert.deepEqual(after, end);
  assert.ok(dist(start, pathAt(0).pos) < 0.02);
  assert.ok(dist(end, pathAt(30).pos) < 0.02);
  for (const f of [before, after]) assert.deepEqual([f[7], f[8], f[9]], [0, 0, 0]);
  assert.deepEqual(player.frame(NaN), start);
});

test('ghost: wheel spin advances with the distance driven', () => {
  const r = 0.3;
  const player = createGhostPlayer(record(10), { wheelRadius: r });
  const out = new Array(FRAME_SIZE);
  // Over a short time the spin grows by distance / r (mod 2 PI).
  const t0 = 4, t1 = 4.02;
  const s0 = player.frame(t0, out)[17];
  const s1 = player.frame(t1, out)[17];
  const a = pathAt(t0).pos, b = pathAt(t1).pos;
  const want = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) / r;
  let got = s1 - s0;
  if (got < 0) got += Math.PI * 2;
  assert.ok(Math.abs(got - want) < 0.01, `spin ${got} vs ${want}`);
  // Standing still before the start: no spin change.
  assert.equal(player.frame(-1, out)[17], player.frame(0, out)[17]);
});

test('ghost: a last sample off the 1/20 s grid, a late first call and a finish called twice', () => {
  const rec = createRecorder();
  const car = { pos: { x: 0, y: 0, z: 0 }, quat: { x: 0, y: 0, z: 0, w: 1 }, steerAngle: 0 };
  // First call at t = 0.5 (the start was missed): the boundaries before hold that first pose.
  for (let k = 60; k <= Math.round(12.337 / DT) + 1; k++) rec.sample(carAt(car, k * DT), k * DT);
  rec.event(5);
  const g = rec.finish(12.337, { carId: 'brawlerV8' });
  assert.equal(g.samples.length / 8, Math.ceil(12.337 * GHOST_HZ) + 1);
  assert.equal(g.build, null);
  const back = decodeGhost(encodeGhost(g));
  assert.ok(back);
  const p = createGhostPlayer(back, { wheelRadius: 0.3 });
  assert.ok(dist(p.frame(0), pathAt(0.5).pos) < 0.02, 'waits at the first pose');
  assert.ok(dist(p.frame(3), pathAt(3).pos) < 0.02);
  assert.ok(dist(p.frame(12.337), pathAt(12.337 + DT).pos) < 0.05, 'finish at the latest pose');
  const again = rec.finish(12.337, { carId: 'brawlerV8' });
  assert.deepEqual(again.samples, g.samples);
  // reset clears everything.
  rec.reset();
  assert.equal(rec.finish(10, {}), null, 'nothing recorded');
});

test('ghost: a teleport (respawn far away) survives encoding', () => {
  const rec = createRecorder();
  const car = { pos: { x: 0, y: 0, z: 0 }, quat: { x: 0, y: 0, z: 0, w: 1 }, steerAngle: 0 };
  for (let k = 0; k <= 600; k++) {
    const t = k * DT;
    car.pos.x = t < 2 ? t * 10 : 2900 - t; car.pos.z = t < 2 ? 0 : -2500;
    rec.sample(car, t);
  }
  const back = decodeGhost(encodeGhost(rec.finish(5, { carId: 'kaido86' })));
  assert.ok(back);
  const p = createGhostPlayer(back, { wheelRadius: 0.3 });
  const f = p.frame(4);
  assert.ok(Math.hypot(f[0] - 2896, f[2] + 2500) < 0.02);
  assert.ok(Math.hypot(p.frame(1)[0] - 10) < 0.02);
});

test('ghost: decodeGhost returns null for broken text and never throws', () => {
  const text = encodeGhost(record(20));
  assert.ok(decodeGhost(text));
  const [head, body] = text.split('\n');
  const h = JSON.parse(head);
  const withHead = (patch) => `${JSON.stringify({ ...h, ...patch })}\n${body}`;
  const broken = [
    '', 'garbage', '\n', 'null\nAAAA', '{}\n', '[1]\n' + body, null, undefined, 42, {},
    text.slice(0, text.length - 8), text.slice(0, text.length / 2), text + 'AAAA', text.replace('\n', '\n!!'),
    head + '\n', withHead({ v: 2 }), withHead({ v: '1' }), withHead({ hz: 0 }), withHead({ hz: 2.5 }),
    withHead({ time: -1 }), withHead({ time: 0 }), withHead({ time: 1e9 }), withHead({ n: h.n + 1 }),
    withHead({ time: h.time + 1 }), withHead({ o: [0, 0] }), withHead({ carId: 5 }), withHead({ build: 'x' }),
    withHead({ splits: [1, 'a'] }), withHead({ splits: [5, 2] }), withHead({ splits: 'x' }), withHead({ splits: [h.time + 5] }),
    head.replace(`"time":${h.time}`, '"time":NaN') + '\n' + body,
    withHead({ o: [0, null, 0] }), withHead({ splits: [null] }),
  ];
  for (const t of broken) assert.equal(decodeGhost(t), null, String(t).slice(0, 60));
  // A zero quaternion in the stream: not a rotation.
  const bytes = Uint8Array.from(atob(body), (c) => c.charCodeAt(0));
  bytes.fill(0, 6, 14);
  const zeroQ = `${head}\n${btoa(String.fromCharCode(...bytes))}`;
  assert.equal(decodeGhost(zeroQ), null);
  // encodeGhost refuses broken ghosts.
  const g = record(5);
  assert.equal(encodeGhost(null), null);
  assert.equal(encodeGhost({ ...g, time: NaN }), null);
  assert.equal(encodeGhost({ ...g, v: 2 }), null);
  const nan = g.samples.slice(); nan[17] = NaN;
  assert.equal(encodeGhost({ ...g, samples: nan }), null);
  assert.equal(encodeGhost({ ...g, samples: g.samples.slice(8) }), null);
});

test('ghost: the recorder holds the last good pose when the car pose is broken', () => {
  const rec = createRecorder();
  const car = { pos: { x: 0, y: 0, z: 0 }, quat: { x: 0, y: 0, z: 0, w: 1 }, steerAngle: 0 };
  for (let k = 0; k <= 240; k++) {
    car.pos.x = k < 120 ? k * DT * 10 : NaN;
    rec.sample(car, k * DT);
  }
  const g = rec.finish(2, { carId: 'kaido86' });
  assert.ok(encodeGhost(g));
  assert.ok(Math.abs(createGhostPlayer(g, { wheelRadius: 0.3 }).frame(2)[0] - 119 * DT * 10) < 1e-3);
});
