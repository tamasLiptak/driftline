import test from 'node:test';
import assert from 'node:assert/strict';
import { createPane, createPush } from '../js/ui/hudMotion.js';

const force = (x = 0, y = 0, z = 0, hand = { x: 0, y: 0, z: 0 }) => ({ force: { x, y, z }, hand });
/** Runs the push and one pane for a while; rate: rad/s the car turns. Returns the way of out[axis]. */
function ride(motion, seconds, { rate = 0, dt = 1 / 60, spring, axis = 'x', push = createPush(), pane = createPane(spring) } = {}) {
  const way = [];
  let yaw = 0;
  for (let t = 0; t < seconds - 1e-9; t += dt) { yaw += rate * dt; push.update(motion, yaw, dt); pane.update(push.to, dt); way.push(pane.out[axis]); }
  return { way, push, pane, last: way.at(-1), most: Math.max(...way), least: Math.min(...way) };
}

test('the display stays behind the car', () => {
  assert.ok(ride(force(9), 0.4).most > 0.4, 'a left turn: to the right');
  assert.ok(ride(force(), 0.6, { rate: 1.5 }).most > 0.3, 'the car swings round to the left: to the right, too');
  assert.ok(ride(force(0, 0, 8), 0.4, { axis: 'z' }).most > 0.5, 'the car pulls: toward the eye');
  assert.ok(ride(force(0, 0, -11), 0.4, { axis: 'z' }).least < -0.5, 'braking: away from it');
});

test('what lasts fades, and the display swings back when it ends', () => {
  const a = ride(force(9), 4);
  assert.ok(a.last < a.most * 0.6 && a.last > 0.1);
  const b = ride(force(), 0.5, a);
  assert.ok(b.least < -0.1, 'past its place to the other side');
  assert.ok(Math.abs(ride(force(), 6, a).last) < 0.01);
});

test('a heavy pane comes later than a light one', () => {
  const at = (omega) => ride(force(9), 0.1, { spring: { omega, damping: 0.5 } }).last;
  assert.ok(at(18) > 1.5 * at(11));
});

test('limits, pause, switched off, missing values, turning over the end of the circle', () => {
  const a = ride(force(300, -300, 300, { x: 0.003, y: 0.003, z: 0 }), 1);
  for (const v of Object.values(a.pane.out)) assert.ok(Math.abs(v) < 1.3);
  const was = { ...a.pane.out };
  a.push.update(force(), 1, 0); a.pane.update(a.push.to, 0);
  assert.deepEqual(a.pane.out, was);
  assert.ok(Math.abs(ride(null, 6, { ...a, rate: 1 }).last) < 0.01, 'off: back to its place, also in a turn');
  a.pane.reset(); a.push.reset();
  assert.ok(Object.values(a.pane.out).every((v) => v === 0));
  ride({ force: { x: NaN } }, 0.1, a);
  assert.ok(Object.values(a.pane.out).every((v) => Number.isFinite(v)));
  const p = createPush(); p.update(force(), 3.14, 1 / 60); p.update(force(), -3.14, 1 / 60);
  assert.ok(Math.abs(p.to.x) < 0.1);
});

test('the frame rate does not change the way much', () => {
  const at = (dt) => ride(force(8), 0.2, { dt }).last;
  assert.ok(Math.abs(at(1 / 30) - at(1 / 120)) < 0.05);
});
