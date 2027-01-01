import test from 'node:test';
import assert from 'node:assert/strict';
import { plateWay, clearDirection } from '../js/menu/stage.js';
import { rollIn, flashAt, placeAt, laneOf, PLACES, WAY, ownPlace, COMPANY_ROOM } from '../js/menu/company.js';
import { createBonnet } from '../js/menu/showroom.js';

/** A straight road along +z. */
const road = (o = {}) => ({ closed: false, project: (x, z) => ({ dist: z, lateral: x }), heightAt: () => 0,
  pointAt: (d, out) => Object.assign(out, { x: 0, y: 0, z: d, tx: 0, tz: 1, nx: 1, nz: 0, width: 9 }), ...o });

test('every plate of the turntable starts down and ends up', () => {
  for (const delay of [0, 0.4, 1]) { assert.equal(plateWay(0, delay), 0); assert.equal(plateWay(1, delay), 1); }
  assert.ok(plateWay(0.5, 0) > plateWay(0.5, 0.6));
});

test('the camera of the garage looks along the road, and past a wall', () => {
  const pos = { x: 0, y: 0, z: 40 }, along = clearDirection(road(), pos, -0.5, 10, true);
  assert.ok(Math.abs(Math.sin(along) * 10) < 4.5, 'over the road');
  const wall = { x1: -3, z1: 45, x2: 1.5, z2: 45 }, a = clearDirection(road({ wallsNear: () => [wall] }), pos, -0.1, 10, true);
  const x = Math.sin(a) * 5 / Math.cos(a);
  assert.ok(x > 1.5 || x < -3, 'not through the wall');
});

test('the other cars drive up without a jump and stop', () => {
  let last = rollIn(0, 40);
  assert.equal(last.left, 40);
  for (let t = 0.02; t < 6; t += 0.02) {
    const now = rollIn(t, 40);
    assert.ok(now.left <= last.left && Math.abs(last.left - now.left - (now.speed + last.speed) * 0.01) < 0.01 && now.speed <= last.speed);
    last = now;
  }
  assert.equal(last.left, 0); assert.equal(last.speed, 0);
});

test('drifting in, no car touches another one or leaves the road', () => {
  const track = road(), start = { pos: { x: 0, y: 0, z: 80 }, yaw: 0 }, lane = laneOf(track, start, true);
  const box = (i, t) => { const { left } = i ? rollIn(t, WAY[i - 1]) : { left: 0 }, o = placeAt(track, lane, PLACES[i], left, {}); return { x: o.x, z: o.z, s: Math.sin(o.yaw), c: Math.cos(o.yaw) }; };
  const dots = (b) => [-2.15, -1.1, 0, 1.1, 2.15].flatMap((a) => [-0.93, 0.93].map((w) => [b.x + b.s * a + b.c * w, b.z + b.c * a - b.s * w]));
  for (let t = 0; t < 6; t += 0.05) for (let i = 0; i < 4; i++) for (const [x, z] of dots(box(i, t))) {
    assert.ok(Math.abs(x) < 4.8, `car ${i} at ${t.toFixed(2)} s is ${x.toFixed(2)} m from the middle`);
    for (let j = 0; j < 4; j++) if (j !== i) {
      const o = box(j, t), dx = x - o.x, dz = z - o.z;
      assert.ok(Math.abs(dx * o.s + dz * o.c) > 2.15 || Math.abs(dx * o.c - dz * o.s) > 0.93, `car ${i} in car ${j} at ${t.toFixed(2)} s`);
    }
  }
});

test('once all stand, now and then one car flashes its headlights, never two at once', () => {
  assert.equal(flashAt(-1), 0); assert.equal(flashAt(0.5), 0);
  assert.deepEqual([1.05, 8.05, 15.05, 22.05].map(flashAt), [1, 2, 3, 1]);
  let lit = 0; for (let t = 0; t < 21; t += 0.01) lit += flashAt(t) ? 0.01 : 0;
  assert.ok(lit < 0.7);
});

test('where a pass begins the cars stand further on, on the road', () => {
  const p = ownPlace(road(), { pos: { x: 0, y: 0, z: 12 }, yaw: 0 }, true);
  assert.ok(p.pos.z >= COMPANY_ROOM && Math.abs(p.pos.x) < 4.5 - 1);
});

test('a bonnet built in advance stays shut, opens later at once and is kept', async () => {
  let open = 0, gone = 0;
  const bay = { available: true, step: () => true, setOpen: (t) => { open = t; }, setParts() {}, dispose() { gone++; } };
  const lid = createBonnet({ create: () => bay, prepare: () => Promise.resolve() }), car = { build: {} };
  for (let i = 0; i < 5; i++) { lid.update(0.1, car, false, true); await null; await null; }
  assert.ok(lid.ready); assert.equal(Math.abs(open), 0);
  for (let i = 0; i < 20; i++) lid.update(0.1, car);
  assert.equal(open, 1);
  for (let i = 0; i < 20; i++) lid.update(0.1, car, false, true);
  assert.equal(Math.abs(open), 0); assert.equal(gone, 0);
  lid.update(0.1, car, true); assert.equal(open, 1);
  lid.shut(); assert.equal(Math.abs(open), 0); assert.equal(gone, 0);
  lid.drop(); assert.equal(gone, 1);
});
