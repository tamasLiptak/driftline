// Motion blur (js/fx/motionBlur.js): how far a point moved on the screen since the last picture. Pure parts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './helpers/three.mjs';
const THREE = await import('three');
const { buildSpec } = await import('../js/physics/specs.js');
const { blurScale, isCut, reprojection, carBox, carMatrix, nearestFirst, MotionBlurPass, EXPOSURE, MOVERS } = await import('../js/fx/motionBlur.js');

const camera = (x, y, z, yaw = 0) => {
  const c = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 1500);
  c.position.set(x, y, z); c.rotation.set(0, yaw, 0); c.updateMatrixWorld(); c.updateProjectionMatrix();
  return c;
};
const viewProj = (c) => new THREE.Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse);
/** Screen shift (uv) of a world point between two cameras, the way the shader does it. */
function shift(p, was, now, mover) {
  const here = p.clone().applyMatrix4(viewProj(now)), m = reprojection(new THREE.Matrix4(), viewProj(was), viewProj(now), mover?.was, mover?.now);
  const before = here.clone().applyMatrix4(m);
  return Math.hypot(here.x - before.x, here.y - before.y) / 2;
}

test('nothing moves while the camera stands still', () => {
  const c = camera(3, 2, 5, 0.4);
  assert.ok(shift(new THREE.Vector3(1, 1, -20), c, c) < 1e-9);
});

test('the world streams past a moving camera, near things more than far ones', () => {
  const was = camera(0, 1, 0), now = camera(0, 1, -0.4);
  const near = shift(new THREE.Vector3(3, 1, -6), was, now), far = shift(new THREE.Vector3(30, 1, -60), was, now);
  assert.ok(near > far * 5 && far > 0, `${near} ${far}`);
});

test('a car that moves with the camera stays sharp, also in a turn', () => {
  const was = camera(700, 40, -300, 0.2), now = camera(700.4, 40, -300.5, 0.24);
  const carWas = was.matrixWorld.clone(), carNow = now.matrixWorld.clone(), seat = new THREE.Vector3(0.6, -0.8, -5);
  assert.ok(shift(seat.clone().applyMatrix4(carNow), was, now, { was: carWas, now: carNow }) < 1e-7);
  assert.ok(shift(seat.clone().applyMatrix4(carNow), was, now) > 0.01, 'the same place would blur if it belonged to the road');
});

test('the streak is as long at 60 as at 165 pictures a second, and gone when time stands still', () => {
  const speed = 30; // m/s
  assert.ok(Math.abs(speed / 60 * blurScale(1 / 60) - speed / 165 * blurScale(1 / 165)) < 1e-9);
  assert.ok(Math.abs(blurScale(1 / 60) * (1 / 60) - EXPOSURE) < 1e-9);
  for (const dt of [0, -1, NaN, undefined, 0.5]) assert.equal(blurScale(dt), 0);
  assert.ok(blurScale(1 / 60, 1) > blurScale(1 / 60, 0), 'boost stretches it a little');
});

test('the box of a car holds its body and leaves the road out', () => {
  for (const id of ['kaido86', 'brawlerV8', 'raijinGt', 'valkor']) {
    const s = buildSpec(id), { center, half } = carBox(s), ground = -s.restHeight;
    assert.ok(center.y - half.y > ground && center.y - half.y < ground + s.clearance, id);
    assert.ok(center.y + half.y > ground + s.height && half.x > s.width / 2, id);
    assert.ok(half.z - Math.abs(center.z) > s.length / 2 - s.wheelbase / 2, id);
  }
});

test('a frame knows which points ride with the car', () => {
  const pass = new MotionBlurPass({ target: { depthTexture: null } }), spec = buildSpec('raijinGt'), c = camera(500, 32, 194);
  pass.taps = 10;
  const car = { pos: { x: 500, y: 30, z: 200 }, quat: { x: 0, y: 0, z: 0, w: 1 } }; // plain objects, as in the physics
  const mover = { key: car, matrix: new THREE.Matrix4(), ...carBox(spec) };
  c.lookAt(500, 31, 200);
  carMatrix(mover.matrix, car);
  assert.equal(pass.frame(c, 0.01, [mover]), false, 'no picture before the first one');
  c.position.z += 0.3; car.pos.z += 0.3; carMatrix(mover.matrix, car);
  assert.equal(pass.frame(c, 0.01, [mover]), true);
  const u = pass.blurMaterial.uniforms, inside = (x, y, z) => {
    const p = new THREE.Vector4(x, y, z, 1).applyMatrix4(pass.viewProj); p.divideScalar(p.w);
    const q = p.clone().applyMatrix4(u.uCarBox.value[0]), was = p.clone().applyMatrix4(u.uCarBack.value[0]);
    return { hit: Math.max(Math.abs(q.x), Math.abs(q.y), Math.abs(q.z)) < Math.abs(q.w), move: Math.hypot(p.x - was.x / was.w, p.y - was.y / was.w) };
  };
  const door = inside(500.6, 30.2, 200.2), tree = inside(504, 31, 215);
  assert.ok(door.hit && door.move < 1e-6, JSON.stringify(door));
  assert.ok(!tree.hit);
});

test('the own car stays first, the others follow by distance', () => {
  const at = (key, x) => ({ key, matrix: new THREE.Matrix4().setPosition(x, 0, 0) });
  const list = [at('own', 100), at('far', 300), at('near', 104), at('mid', 80), at('beside', 98)];
  nearestFirst(list);
  assert.deepEqual(list.map((m) => m.key), ['own', 'beside', 'near', 'mid', 'far']);
});

test('a car that was too far down the list has no old place when it comes near', () => {
  const pass = new MotionBlurPass({ target: { depthTexture: null } }), spec = buildSpec('raijinGt'), c = camera(0, 3, 0);
  pass.taps = 10;
  const cars = Array.from({ length: MOVERS + 1 }, (_, i) => ({ key: i, matrix: new THREE.Matrix4().setPosition(i * 3, 0, -20), ...carBox(spec) }));
  const last = cars[MOVERS];
  pass.frame(c, 0.01, cars);
  for (let i = 0; i < 50; i++) { last.matrix.setPosition(12, 0, -20 - i); pass.frame(c, 0.01, cars); }
  last.matrix.setPosition(12, 0, -69.5);
  pass.frame(c, 0.01, [cars[0], last]);
  assert.ok(Math.abs(pass.known.get(MOVERS).elements[14] + 69.5) < 1e-6);
  const p = new THREE.Vector4(12, 0, -69.5, 1).applyMatrix4(pass.viewProj); p.divideScalar(p.w);
  const was = p.clone().applyMatrix4(pass.blurMaterial.uniforms.uCarBack.value[1]);
  assert.ok(Math.hypot(p.x - was.x / was.w, p.y - was.y / was.w) < 0.01, 'half a metre of way, not fifty');
});

test('a jump of the camera is a cut, fast driving and quick looks are not', () => {
  const at = (x, yaw) => camera(x, 0, 0, yaw).matrixWorld;
  assert.equal(isCut(at(0, 0), at(6, 0), 1 / 60), true);
  assert.equal(isCut(at(0, 0), at(0, 0.6), 1 / 60), true);
  assert.equal(isCut(at(0, 0), at(80 / 60, 0.1), 1 / 60), false);
  assert.equal(isCut(at(0, 0), at(90 * 0.066, 0.1), 0.066), false, 'one slow frame at top speed');
});
