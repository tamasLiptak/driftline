// How the driver's body follows the car: signs, limits, frame rate, broken input, a recorded drive.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDriverMotion } from '../js/car/driverMotion.js';
import { recordDrive } from './helpers/recordDrive.mjs';

const DT = 1 / 120, G = 9.81;
const LIMIT = { x: 0.03, z: 0.025, back: 0.01, y: 0.015, elbow: 0.2, hand: 0.003 };

/** A car on a flat road along +z that moves with the given accelerations (body space: forward, left, up). */
function carAt({ v = 25, forward = 0, left = 0, up = 0 } = {}) {
  let yaw = 0, speed = v, vy = 0;
  const car = {
    pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: v }, angVel: { x: 0, y: 0, z: 0 },
    forward: { x: 0, y: 0, z: 1 }, left: { x: 1, y: 0, z: 0 }, up: { x: 0, y: 1, z: 0 },
    speed: v, slipAngle: 0, steerAngle: 0, throttle: 0, brake: 0, handbrake: 0, boosting: 0, groundedCount: 4, gear: 3,
    wheels: [0, 1, 2, 3].map(() => ({ compression: 0.4, slip: 0, surface: 'asphalt', grounded: true })),
  };
  return {
    car,
    step(dt) {
      speed = Math.max(0, speed + forward * dt);
      vy += up * dt;
      if (speed > 0) yaw += left / speed * dt;
      const { pos, vel, forward: f, left: l } = car;
      f.x = Math.sin(yaw); f.z = Math.cos(yaw); l.x = Math.cos(yaw); l.z = -Math.sin(yaw);
      vel.x = f.x * speed; vel.y = vy; vel.z = f.z * speed;
      pos.x += vel.x * dt; pos.y += vy * dt; pos.z += vel.z * dt;
      car.speed = speed;
      if (car.angVel) car.angVel.y = speed > 0 ? left / speed : 0;
      return car;
    },
  };
}

/** Drive for `seconds` and return the driver; `each` sees it after every frame. */
function ride(opts, seconds, { fps = 120, driver = createDriverMotion(), each, edit } = {}) {
  const c = carAt(opts), n = Math.round(seconds * fps);
  driver.update(c.car, 0);
  for (let i = 1; i <= n; i++) { const car = c.step(1 / fps); edit?.(car, i / fps); driver.update(car, 1 / fps); each?.(driver, i / fps); }
  return driver;
}
const values = (d) => [d.sway.x, d.sway.y, d.sway.z, d.elbow.left, d.elbow.right, d.hand.x, d.hand.y, d.hand.z, d.tight, d.calm];
function assertLimits(d) {
  for (const v of values(d)) assert.ok(Number.isFinite(v), `${values(d)}`);
  assert.ok(Math.abs(d.sway.x) <= LIMIT.x && Math.abs(d.sway.y) <= LIMIT.y && d.sway.z <= LIMIT.z && d.sway.z >= -LIMIT.back, `sway ${JSON.stringify(d.sway)}`);
  assert.ok(Math.abs(d.elbow.left) <= LIMIT.elbow && Math.abs(d.elbow.right) <= LIMIT.elbow);
  assert.ok(Math.hypot(d.hand.x, d.hand.y, d.hand.z) <= LIMIT.hand + 1e-9, `hand ${JSON.stringify(d.hand)}`);
  assert.ok(d.calm >= 0 && d.calm <= 1 && d.tight >= 0 && d.tight <= 1);
}

test('braking moves the shoulders forward, accelerating a little back', () => {
  const brake = ride({ v: 40, forward: -1.1 * G }, 1), go = ride({ forward: 0.6 * G }, 1);
  assert.ok(brake.sway.z > 0.013 && brake.sway.z < LIMIT.z, `${brake.sway.z}`);
  assert.ok(go.sway.z < -0.002, `${go.sway.z}`);
  assert.ok(Math.abs(brake.sway.x) < 1e-4);
});

test('a left-hand bend pushes the shoulders to the right and the right elbow out; the right-hand bend mirrors it', () => {
  const l = ride({ left: G }, 1), r = ride({ left: -G }, 1);
  assert.ok(l.sway.x < -0.015 && l.sway.x > -LIMIT.x, `${l.sway.x}`);
  assert.ok(l.elbow.right > 0.03 && l.elbow.right > l.elbow.left + 0.03, `${JSON.stringify(l.elbow)}`);
  assert.ok(Math.abs(l.sway.x + r.sway.x) < 1e-6 && Math.abs(l.elbow.right - r.elbow.left) < 1e-6);
});

test('a bump from below presses the driver down', () => {
  let low = 0;
  ride({ up: 0 }, 0.6, { edit: (car, t) => { if (t > 0.3) car.vel.y = Math.min(1.5, (t - 0.3) * 15); }, each: (d) => { low = Math.min(low, d.sway.y); } });
  assert.ok(low < -0.002, `${low}`);
});

test('the drive on a straight is calm, input ends it at once', () => {
  const calm = ride({}, 2);
  assert.equal(calm.calm, 1);
  assert.ok(calm.tight < 0.35 && Math.abs(calm.sway.x) < 1e-4 && Math.abs(calm.sway.z) < 1e-4);
  assert.equal(ride({ v: 0 }, 2).calm, 1, 'standing');
  for (const edit of [(c) => { c.steerAngle = 0.15; }, (c) => { c.handbrake = 1; }, (c) => { c.brake = 1; }, (c) => { c.boosting = 1; }]) {
    const d = ride({}, 2.1, { edit: (c, t) => { if (t > 2) edit(c); } });
    assert.ok(d.calm < 0.5, `${edit}: ${d.calm}`);
  }
  assert.ok(ride({ left: 0.8 * G }, 2).calm < 0.1, 'a bend');
});

test('the grip tightens when it gets wild and loosens slowly', () => {
  const d = createDriverMotion();
  ride({ left: 0.9 * G }, 1, { driver: d, edit: (c) => { c.slipAngle = 0.6; c.handbrake = 1; } });
  assert.ok(d.tight > 0.8, `${d.tight}`);
  ride({}, 0.2, { driver: d });
  assert.ok(d.tight > 0.4, `${d.tight}`);
  ride({}, 5, { driver: d });
  assert.ok(d.tight < 0.35);
});

test('rough ground shakes the hands more than asphalt, standing not at all', () => {
  const most = (opts, surface) => {
    let m = 0;
    ride(opts, 2, { edit: (c) => { for (const w of c.wheels) w.surface = surface; }, each: (d) => { m = Math.max(m, Math.hypot(d.hand.x, d.hand.y, d.hand.z)); assertLimits(d); } });
    return m;
  };
  const road = most({}, 'asphalt'), gravel = most({}, 'gravel');
  assert.ok(road > 0 && road < 0.0008, `${road}`);
  assert.ok(gravel > 2 * road, `${gravel} against ${road}`);
  assert.equal(most({ v: 0 }, 'asphalt'), 0);
});

test('nothing gets past its limits, whatever the car does', () => {
  const d = createDriverMotion(), c = carAt({ v: 60 });
  for (let i = 0; i < 2000; i++) {
    const car = c.step(DT);
    car.vel.x += 9 * Math.sin(i * 1.7); car.vel.y += 9 * Math.cos(i * 0.9); car.vel.z += 9 * Math.sin(i * 0.31); // a hit in every step
    car.wheels[i % 4].compression = i % 2;
    d.update(car, DT);
    assertLimits(d);
  }
});

test('30, 60, 144 and 240 frames per second give nearly the same', () => {
  const run = (fps) => {
    const out = [];
    ride({ v: 35, forward: -4, left: 6 }, 3, {
      fps,
      edit(car, t) { if (t > 1.5) car.vel.x -= 2; car.slipAngle = 0.3 * Math.sin(3 * t); },
      each(d, t) { if (Math.abs(t * 6 - Math.round(t * 6)) < 1e-6) out.push(values(d)); },
    });
    return out;
  };
  const base = run(240), near = [0.003, 0.003, 0.003, 0.03, 0.03, 0.001, 0.001, 0.001, 0.05, 0.2];
  for (const fps of [30, 60, 144]) run(fps).forEach((v, i) => v.forEach((x, k) => assert.ok(Math.abs(x - base[i][k]) < near[k], `${fps} fps, value ${k} at ${(i + 1) / 6} s: ${x} against ${base[i][k]}`)));
});

test('a teleport, a long pause and reset() do not kick', () => {
  // 40 m along the road after a second at 40 m/s: 'here' is a car put back on the spot, standing, 'near' 2 m behind it.
  for (const how of ['far', 'here', 'near', 'pause', 'reset']) {
    const d = ride({ v: 40 }, 1), before = values(d), c = carAt({ v: 0 });
    c.car.pos.z = how === 'far' || how === 'pause' ? -500 : how === 'near' ? 38 : 40;
    if (how === 'reset') d.reset();
    d.update(c.car, how === 'pause' ? 1 : DT);
    for (let i = 0; i < 60; i++) {
      d.update(c.car, DT);
      assert.ok(Math.abs(d.sway.z) < 0.001 && Math.abs(d.sway.x) < 0.001 && Math.abs(d.elbow.left - before[3]) < 0.02, `${how}: ${JSON.stringify(d.sway)}`);
    }
  }
});

test('missing fields, NaN and dt 0 are harmless', () => {
  const d = createDriverMotion();
  for (const car of [undefined, null, {}, { vel: { x: NaN, y: 1, z: 2 } }, { speed: NaN, wheels: [] }, { vel: { x: 0, y: 0, z: 9 }, wheels: [null, {}] }]) {
    for (const dt of [DT, 0, NaN, -1, undefined, Infinity]) { d.update(car, dt); assertLimits(d); }
  }
  const e = ride({ v: 40, forward: -10 }, 0.3), before = JSON.stringify(values(e)), c = carAt({ v: 10 });
  for (let i = 0; i < 10; i++) e.update(c.car, 0);
  assert.equal(JSON.stringify(values(e)), before);
});

test('without angular speed and with a state like those of other players it works the same', () => {
  const full = ride({ left: 7 }, 1), bare = ride({ left: 7 }, 1, { edit: (c) => { delete c.angVel; delete c.boosting; } });
  assert.deepEqual(values(bare), values(full));
});

test('a recorded drive: within the limits, no jump, something to see', () => {
  const drive = recordDrive({ carId: 'raijinGt' }), d = createDriverMotion();
  let prev = null;
  const most = { x: 0, z: 0, elbow: 0, tight: 0, vx: 0, vz: 0 };
  for (const car of drive) {
    d.update(car, DT);
    assertLimits(d);
    const now = values(d);
    if (prev) {
      assert.ok(Math.abs(now[0] - prev[0]) <= 0.35 * DT && Math.abs(now[2] - prev[2]) <= 0.35 * DT, `shoulders jump at ${car.t}`);
      assert.ok(Math.abs(now[3] - prev[3]) <= 2.5 * DT && Math.abs(now[4] - prev[4]) <= 2.5 * DT, `elbow jumps at ${car.t}`);
    }
    prev = now;
    most.x = Math.max(most.x, Math.abs(d.sway.x)); most.z = Math.max(most.z, Math.abs(d.sway.z)); most.elbow = Math.max(most.elbow, Math.abs(d.elbow.left)); most.tight = Math.max(most.tight, d.tight);
  }
  assert.ok(most.x > 0.012 && most.z > 0.008 && most.elbow > 0.04 && most.tight > 0.8, JSON.stringify(most));
});
