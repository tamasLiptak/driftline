// The player's car (js/car/carView.js) wears its run: heat, dust and water reach it, and a restart gives a fresh car.
import './helpers/three.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';

const ctx = new Proxy(function () {}, {
  get: (o, k) => (k === 'measureText' ? () => ({ width: 10 }) : k === Symbol.toPrimitive ? () => 0 : ctx),
  set: () => true,
  apply: () => ctx,
});
globalThis.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ctx, style: {} }) };

const THREE = await import('three');
const { createCarView } = await import('../js/car/carView.js');
const { CAR_SPECS } = await import('../js/physics/specs.js');
const { createCar } = await import('../js/physics/state.js');

const spec = CAR_SPECS.kaido86;
const view = createCarView(new THREE.Scene(), spec);
/** A car that slides sideways through gravel on the brakes. */
function sliding() {
  const car = createCar(spec, 'arcade', { pos: { x: 0, y: 0.5, z: 0 }, yaw: 0 });
  Object.assign(car, { speed: 30, forwardSpeed: 25, brake: 1, slipAngle: 0.7, groundedCount: 4 });
  for (const w of car.wheels) Object.assign(w, { grounded: true, contact: true, surface: 'gravel', slip: 1, slipAngle: 0.7 });
  return car;
}

test('a run makes the car dirty and its brakes hot; resetFx gives a fresh one', () => {
  const car = sliding();
  for (let i = 0; i < 600; i++) view.update(car, 1 / 60);
  assert.ok(view.wear.brakes[0] > 0.05, `heat ${view.wear.brakes[0]}`);
  assert.ok(view.wear.soil > 0.05, `soil ${view.wear.soil}`);
  view.resetFx();
  assert.deepEqual([...view.wear.brakes, view.wear.dust, view.wear.soil, view.wear.wet], [0, 0, 0, 0, 0, 0, 0]);
});

test('rain on the road (view.road) wets the car', () => {
  view.resetFx();
  const car = sliding();
  for (const w of car.wheels) w.surface = 'asphalt';
  view.road = { wet: 1, rain: 1 };
  for (let i = 0; i < 300; i++) view.update(car, 1 / 60);
  assert.ok(view.wear.wet > 0.3, `wet ${view.wear.wet}`);
  view.road = null;
});
