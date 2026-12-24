// Looking around while driving: direction, limits and distance of the chase and cockpit cameras (js/fx/camera.js).
import './helpers/three.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const THREE = await import('three');
const { createChaseCamera } = await import('../js/fx/camera.js');
const { CAR_SPECS } = await import('../js/physics/specs.js');
const { createCar, derive } = await import('../js/physics/state.js');

const flat = { heightAt: () => 0 };
const DEG = Math.PI / 180;

/** Camera of a standing car that looks along +z; +x is its left. Returns the view for a look input. */
function rig(mode, track = flat) {
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 1500), chase = createChaseCamera(camera);
  const car = createCar(CAR_SPECS.kaido86, 'arcade', { pos: { x: 0, y: 0, z: 0 }, yaw: 0 });
  derive(car);
  chase.mode = mode;
  chase.snap(car, track);
  return (x, y, back) => {
    chase.look(x, y, back);
    chase.update(car, 1 / 60, track);
    const d = camera.getWorldDirection(new THREE.Vector3());
    return { right: Math.atan2(-d.x, d.z) / DEG, up: Math.asin(d.y) / DEG, pos: camera.position.clone(), car };
  };
}

for (const mode of ['chase', 'drift', 'far', 'cockpit']) test(`${mode}: looks right, left, up and down within its limits and back to the middle`, () => {
  const look = rig(mode), rest = look(0, 0);
  assert.ok(Math.abs(rest.right) < 1);
  const right = look(1, 0), left = look(-1, 0);
  assert.ok(right.right > 70 && right.right < 150, `right ${right.right}`);
  assert.ok(Math.abs(right.right + left.right) < 1, 'both sides alike');
  assert.ok(look(0, 1).up > rest.up + 8 && look(0, 1).up < rest.up + 25, `up ${look(0, 1).up} from ${rest.up}`);
  assert.ok(look(0, -1).up < rest.up - 8 && look(0, -1).up > rest.up - 25, `down ${look(0, -1).up} from ${rest.up}`);
  assert.deepEqual(look(5, 5).pos, look(1, 1).pos, 'limited');
  assert.ok(Math.abs(look(0, 0).right) < 1, 'back in the middle');
});

test('the outside camera never comes closer to the car, the head never leaves its place', () => {
  const chase = rig('chase'), cockpit = rig('cockpit'), eye = cockpit(0, 0).pos;
  for (let x = -1; x <= 1; x += 0.25) for (const y of [-1, 0, 1]) {
    const { pos, car } = chase(x, y);
    assert.ok(Math.hypot(pos.x - car.pos.x, pos.z - car.pos.z) > car.spec.length / 2 + 1.5, `${x}, ${y}`);
    assert.ok(pos.y > 0.7, 'above the ground');
    assert.ok(cockpit(x, y).pos.distanceTo(eye) < 1e-6);
  }
});

test('a rock face beside the road never hides the view: the camera stays in front of it, above the car, without a jump', () => {
  const wall = (rock) => ({ heightAt: () => 0, wallsNear: () => [{ x1: 2, z1: -50, x2: 2, z2: 50, h: 1, kind: 'concrete', rock }] });
  const look = rig('chase', wall(true)), free = rig('chase');
  assert.deepEqual(look(0, 0).pos, free(0, 0).pos, 'no change without looking around');
  let last = look(0, 0).pos;
  for (let k = 1; k <= 270; k++) { // a second to the side, a while there, back again
    const { pos, car } = look(k < 60 ? k / 60 : k < 180 ? 1 : Math.max(0, 1 - (k - 180) / 60), 0);
    assert.ok(pos.x < 2, `frame ${k}: ${pos.x}`);
    assert.ok(Math.hypot(pos.x, pos.z) > car.spec.length / 2 + 0.5 || pos.y > 2.2, `frame ${k}: above the car`);
    assert.ok(pos.distanceTo(last) < 0.7, `frame ${k}: ${pos.distanceTo(last)}`);
    last = pos;
  }
  const low = rig('chase', wall(false));
  for (let k = 0; k < 60; k++) low(1, 0);
  assert.ok(low(1, 0).pos.x > 2, 'a low wall does not matter');
});

test('the bonnet camera does not look around', () => {
  const look = rig('hood');
  assert.ok(Math.abs(look(1, 1).right) < 1);
});

for (const mode of ['chase', 'drift', 'far', 'hood', 'cockpit']) test(`${mode}: looking back is there at once, level, and gone at once`, () => {
  const look = rig(mode), rest = look(0, 0), back = look(0.4, 0.4, true);
  assert.ok(Math.abs(back.right) > 179, `${back.right}`);
  assert.ok(Math.abs(back.up) < 12, `${back.up}`);
  if (mode === 'cockpit') assert.ok(Math.abs(back.pos.x) < 1e-6 && back.pos.distanceTo(rest.pos) < 0.45, 'leans to the middle of the car');
  else if (mode === 'hood') assert.ok(back.pos.z < rest.pos.z, 'over the boot');
  else assert.ok(back.pos.z > back.car.spec.length / 2 + 1.5, 'in front of the car');
  assert.ok(look(0, 0).pos.distanceTo(rest.pos) < 1e-6);
});
