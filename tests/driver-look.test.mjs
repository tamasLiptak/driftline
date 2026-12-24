// Where the driver's head looks: signs, limits, drift, reversing, standstill, teleports, frame rate, broken input, a recorded drive.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDriverLook } from '../js/car/driverLook.js';
import { applyFrame, packFrame } from '../js/physics/frame.js';
import { CAR_SPECS } from '../js/physics/specs.js';
import { createCar } from '../js/physics/state.js';
import { recordDrive } from './helpers/recordDrive.mjs';

const DT = 1 / 120, DEG = Math.PI / 180;
const MOST = { yaw: 70 * DEG, pitch: 0.16, roll: 0.17 }, FASTEST = 9; // rad, rad/s

/** A car whose nose points `slip` rad to the left of its way; the way turns left at `turn` rad/s. */
function carAt({ v = 25, slip = 0, turn = 0, gear = 3 } = {}) {
  let way = 0, t = 0;
  const car = { pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: v }, forward: { x: 0, y: 0, z: 1 }, left: { x: 1, y: 0, z: 0 }, up: { x: 0, y: 1, z: 0 }, gear };
  const step = (dt) => {
    t += dt;
    way += turn * dt;
    const nose = way + (typeof slip === 'function' ? slip(t) : slip), { pos, vel, forward: f, left: l } = car;
    f.x = Math.sin(nose); f.z = Math.cos(nose); l.x = Math.cos(nose); l.z = -Math.sin(nose);
    vel.x = Math.sin(way) * v; vel.z = Math.cos(way) * v;
    pos.x += vel.x * dt; pos.z += vel.z * dt;
    return car;
  };
  step(0);
  return { car, step };
}

function assertLimits(d, note = '') {
  for (const [k, most] of Object.entries(MOST)) assert.ok(Number.isFinite(d[k]) && Math.abs(d[k]) <= most, `${k} ${d[k]} ${note}`);
}

function ride(opts, seconds, { fps = 120, look = createDriverLook(), each } = {}) {
  const c = carAt(opts);
  for (let i = 1; i <= Math.round(seconds * fps); i++) { look.update(c.step(1 / fps), 1 / fps); assertLimits(look); each?.(look, i / fps); }
  return look;
}

test('straight on, and at a standstill, the driver looks ahead', () => {
  for (const o of [{ v: 40 }, { v: 0 }, { v: 0, slip: 1 }, { v: 0.5, slip: -1 }]) {
    const d = ride(o, 2);
    assert.ok(Math.abs(d.yaw) < 0.02 && Math.abs(d.roll) < 0.01 && Math.abs(d.pitch) < 0.05, JSON.stringify(o));
  }
});

test('in a drift the head turns to where the car goes, through the side window, up to 70 degrees', () => {
  const at = (deg) => ride({ slip: deg * DEG }, 2).yaw / DEG;
  // The nose points to the left of the way: the way lies to the right of the nose.
  assert.ok(at(20) < -14 && at(20) > -24, `${at(20)}`);
  assert.ok(at(45) < -36 && at(45) > -48, `${at(45)}`);
  assert.ok(Math.abs(at(-45) + at(45)) < 1e-6, 'mirror image');
  assert.ok(at(80) < -52 && at(80) > -70, `${at(80)}`);
});

test('in a bend the head looks into it and leans against the force', () => {
  const l = ride({ turn: 0.4 }, 2), r = ride({ turn: -0.4 }, 2);
  assert.ok(l.yaw > 0.08 && l.yaw < 0.45, `${l.yaw}`);
  assert.ok(l.roll < -0.04, `top of the head to the left: ${l.roll}`);
  assert.ok(Math.abs(l.yaw + r.yaw) < 1e-6 && Math.abs(l.roll + r.roll) < 1e-6);
});

test('the head is ahead of the car: it turns while the slide still builds up, and to where the front wheels point', () => {
  const slide = (t) => -0.6 * Math.min(1, Math.max(0, (t - 0.5) / 0.4)), seen = [];
  ride({ slip: slide }, 1.5, { each: (d, t) => seen.push([t, d.yaw]) });
  const half = (of) => seen.find(([t]) => of(t) > 0.3)[0], reached = seen.find(([, yaw]) => yaw > 0.3)[0];
  assert.ok(reached < half((t) => -slide(t)) + 0.1, `${reached} s`);
  const d = createDriverLook(), c = carAt({ v: 25 }).car;
  c.steerAngle = -0.4;
  for (let i = 0; i < 120; i++) { c.pos.z += 25 * DT; d.update(c, DT); }
  assert.ok(d.yaw > 0.06 && d.yaw < 0.2, `${d.yaw}`);
});

test('braking tips the head forward, pulling away tips it back', () => {
  const run = (a) => { const look = createDriverLook(), c = carAt({ v: 0 }).car; let v = 30; for (let i = 0; i < 120; i++) { v += a * DT; c.vel.z = v; c.pos.z += v * DT; look.update(c, DT); } return look.pitch; };
  assert.ok(run(-10) > run(0) + 0.02);
  assert.ok(run(6) < run(0) - 0.01);
});

test('reversing: over the right shoulder; sliding backwards after a spin the head comes back to the front without a jump', () => {
  assert.ok(ride({ v: 5, slip: Math.PI, gear: -1 }, 2).yaw < -0.7);
  // A full turn in 2 s with 20 m/s.
  let last = 0, worst = 0;
  const d = ride({ v: 20, slip: (t) => Math.min(t, 1) * Math.PI }, 4, { each: (look) => { worst = Math.max(worst, Math.abs(look.yaw - last) / DT); last = look.yaw; } });
  assert.ok(Math.abs(d.yaw) < 0.05, `${d.yaw}`);
  assert.ok(worst < FASTEST, `${worst} rad/s`);
});

test('30, 60, 144 and 240 frames per second give nearly the same', () => {
  const run = (fps) => { const out = []; ride({ v: 30, turn: 0.4, slip: (t) => 0.7 * Math.sin(2 * t) }, 4, { fps, each: (d, t) => { if (Math.abs(t * 6 - Math.round(t * 6)) < 1e-6) out.push([d.yaw, d.pitch, d.roll]); } }); return out; };
  const base = run(240);
  for (const fps of [30, 60, 144]) run(fps).forEach((v, i) => v.forEach((x, k) => assert.ok(Math.abs(x - base[i][k]) < 0.05, `${fps} fps, value ${k} at ${(i + 1) / 6} s: ${x} against ${base[i][k]}`)));
});

test('a teleport or a long pause turns the head softly, reset() at once', () => {
  for (const how of ['away', 'stand', 'pause', 'reset']) {
    const d = ride({ v: 30, slip: 0.6 }, 1), before = d.yaw, { car } = carAt({ v: how === 'stand' ? 0 : 30 });
    car.pos.x = 400;
    if (how === 'reset') d.reset();
    d.update(car, how === 'pause' ? 3 : DT);
    if (how === 'reset') assert.ok(Math.abs(d.yaw) < 1e-6 && Math.abs(d.roll) < 1e-6);
    else if (how !== 'pause') assert.ok(Math.abs(d.yaw - before) < 0.05, `${how}: ${before} to ${d.yaw}`);
    let last = d.yaw;
    for (let i = 0; i < 240; i++) {
      car.pos.x += car.vel.x * DT; car.pos.z += car.vel.z * DT;
      d.update(car, DT);
      assert.ok(Math.abs(d.yaw - last) < FASTEST * DT && Math.abs(d.roll) < 0.05, `${how} at ${i}`);
      last = d.yaw;
    }
    assert.ok(Math.abs(d.yaw) < 0.02, how);
  }
});

test('after reset() the first frame already looks the right way: nothing turns after a cut of the camera', () => {
  const d = createDriverLook(), c = carAt({ slip: 0.7 });
  d.update(c.car, DT);
  assert.ok(d.yaw < -0.5);
});

test('missing fields, NaN and dt 0 are harmless', () => {
  const d = createDriverLook();
  for (const car of [undefined, null, {}, { vel: { x: NaN, y: 1, z: 2 } }, { vel: { x: 9, y: 0, z: 9 } }, { vel: { x: 1e300, y: 0, z: 9 }, forward: { x: 0, y: 0, z: 1 }, left: { x: 1, y: 0, z: 0 } }, { gear: NaN, pos: {} }]) {
    for (const dt of [DT, 0, NaN, -1, undefined, Infinity]) { d.update(car, dt); assertLimits(d); }
  }
  const e = ride({ slip: 0.5 }, 0.3), before = [e.yaw, e.pitch, e.roll];
  e.update(carAt({ slip: -0.5 }).car, 0);
  assert.deepEqual([e.yaw, e.pitch, e.roll], before, 'dt 0 freezes');
});

test('a recorded drive: within the limits, calm on the straight, no shaking; a car made from frames looks the same way', () => {
  const rec = recordDrive({ carId: 'raijinGt', maxTime: 50 }), own = createDriverLook(), other = createDriverLook();
  const copy = createCar(CAR_SPECS.raijinGt, 'arcade', { pos: { x: 0, y: 0, z: 0 }, yaw: 0 }), full = createCar(CAR_SPECS.raijinGt, 'arcade', { pos: { x: 0, y: 0, z: 0 }, yaw: 0 });
  let turns = 0, dir = 0, last = 0, most = 0, apart = 0, fastest = 0, from = 0;
  for (let i = 0; i < rec.length; i += 2) {
    const s = rec[i];
    own.update(s, 2 * DT);
    assertLimits(own, `at ${s.t}`);
    fastest = Math.max(fastest, Math.abs(own.yaw - last) / (2 * DT));
    // A turn of the head that goes back by more than 6 degrees counts as one change of mind.
    if (dir >= 0 && own.yaw < from - 0.1) { turns++; dir = -1; from = own.yaw; } else if (dir <= 0 && own.yaw > from + 0.1) { turns++; dir = 1; from = own.yaw; }
    from = dir > 0 ? Math.max(from, own.yaw) : dir < 0 ? Math.min(from, own.yaw) : from;
    last = own.yaw;
    most = Math.max(most, Math.abs(own.yaw));
    Object.assign(full.pos, s.pos); Object.assign(full.vel, s.vel); full.gear = s.gear; full.steerAngle = s.steerAngle;
    const m = quatOf(s.left, s.up, s.forward);
    Object.assign(full.quat, m);
    applyFrame(copy, packFrame(full));
    other.update(copy, 2 * DT);
    apart = Math.max(apart, Math.abs(own.yaw - other.yaw), Math.abs(own.roll - other.roll));
  }
  const time = rec.at(-1).t;
  assert.ok(most > 20 * DEG, `the head turns in a drift: ${most / DEG}`);
  assert.ok(fastest < FASTEST, `${fastest} rad/s`);
  assert.ok(turns / time < 1.2, `${turns} turns in ${time} s`);
  assert.ok(apart < 1e-3, `${apart}`);
});

/** Quaternion of a body with these axes. */
function quatOf(l, u, f) {
  const t = l.x + u.y + f.z;
  if (t > 0) { const s = Math.sqrt(t + 1) * 2; return { w: s / 4, x: (u.z - f.y) / s, y: (f.x - l.z) / s, z: (l.y - u.x) / s }; }
  if (l.x > u.y && l.x > f.z) { const s = Math.sqrt(1 + l.x - u.y - f.z) * 2; return { w: (u.z - f.y) / s, x: s / 4, y: (u.x + l.y) / s, z: (f.x + l.z) / s }; }
  if (u.y > f.z) { const s = Math.sqrt(1 + u.y - l.x - f.z) * 2; return { w: (f.x - l.z) / s, x: (u.x + l.y) / s, y: s / 4, z: (f.y + u.z) / s }; }
  const s = Math.sqrt(1 + f.z - l.x - u.y) * 2; return { w: (l.y - u.x) / s, x: (f.x + l.z) / s, y: (f.y + u.z) / s, z: s / 4 };
}
