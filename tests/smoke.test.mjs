// Tire smoke (js/fx/smoke.js), its pass (js/fx/smokePass.js), and its amounts and lamps (js/fx/fx.js): what Node can see of it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './helpers/three.mjs';

globalThis.document ??= { createElement: () => ({ getContext: () => ({ fillRect() {}, putImageData() {}, createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }) }) }) };

const THREE = await import('three');
const { createSmoke, coverOf, laneShare, MAX_PARTICLES, MAX_LAMPS, SMOKE, SPRAY, DUST } = await import('../js/fx/smoke.js');
const { createFx, smokeLamps } = await import('../js/fx/fx.js');
const { SmokePass } = await import('../js/fx/smokePass.js');

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const wheelAt = (x, z) => ({ pos: V(x, 0.33, z), r: 0.33, spin: 0, slip: 1, load: 3300, grounded: true, surface: 'asphalt', locked: false, steer: 0 });
const fakeCar = () => ({
  spec: { id: 'raijinGt', mass: 1350, restHeight: 0.5 }, pos: V(0, 0.5, 0), vel: V(0, 0, 0), speed: 0, yaw: 0, throttle: 1, brake: 0,
  forward: V(0, 0, 1), left: V(1, 0, 0), up: V(0, 1, 0), wheels: [wheelAt(0.7, 1.3), wheelAt(-0.7, 1.3), wheelAt(0.7, -1.3), wheelAt(-0.7, -1.3)],
});

/** Put the car on a drift circle: it moves along the circle and points 35 degrees into it. */
function onCircle(car, t, radius, speed) {
  const a = speed * t / radius, yaw = a + 0.6;
  car.yaw = yaw; car.speed = speed;
  car.pos.set(-Math.cos(a) * radius, 0.5, Math.sin(a) * radius);
  car.vel.set(Math.sin(a) * speed, 0, Math.cos(a) * speed);
  car.forward.set(Math.sin(yaw), 0, Math.cos(yaw)); car.left.set(Math.cos(yaw), 0, -Math.sin(yaw));
  car.wheels.forEach((w, i) => {
    const side = i % 2 ? -0.7 : 0.7, long = i < 2 ? 1.3 : -1.3;
    w.pos.set(car.pos.x + car.left.x * side + car.forward.x * long, 0.33, car.pos.z + car.left.z * side + car.forward.z * long);
    w.slip = i < 2 ? 0.3 : 1; w.spin += 0.4;
  });
  return a;
}

/** Chase camera behind the way of the car. */
function chase(camera, car) {
  const s = Math.hypot(car.vel.x, car.vel.z);
  camera.position.set(car.pos.x - car.vel.x / s * 5.2, 2.2, car.pos.z - car.vel.z / s * 5.2);
  camera.lookAt(car.pos.x, 0.9, car.pos.z);
  camera.updateMatrixWorld();
}

const _d = V(0, 0, 0), _p = V(0, 0, 0);
/** Share of the light that comes from `to` to the camera through the puffs that are drawn. */
function clear(mesh, camera, to) {
  if (!mesh.visible) return 1;
  const P = mesh.geometry.getAttribute('iPos').array, L = mesh.geometry.getAttribute('iLook').array;
  const far = _d.copy(to).sub(camera.position).length();
  _d.divideScalar(far);
  let left = 1;
  for (let i = 0; i < mesh.geometry.instanceCount; i++) {
    _p.set(P[i * 4], P[i * 4 + 1], P[i * 4 + 2]).sub(camera.position);
    const along = _p.dot(_d);
    if (along < 0.3 || along > far) continue;
    const r = Math.sqrt(Math.max(0, _p.lengthSq() - along * along)) / (0.45 * P[i * 4 + 3]);
    left *= 1 - L[i * 4 + 1] * Math.max(0, 1 - r * r);
  }
  return left;
}

/** Long drift in a circle: the mean clearness of the car and of the road ahead, the largest number of puffs. */
function longDrift(make, radius, speed, surface = 'asphalt') {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 1500), car = fakeCar();
  const fx = make(scene), mesh = scene.children.find((o) => o.geometry?.attributes?.iLook), to = V(0, 0, 0);
  let body = 0, road = 0, n = 0, most = 0;
  for (const w of car.wheels) w.surface = surface;
  for (let k = 0; k < 720; k++) {
    const t = k / 60;
    onCircle(car, t, radius, speed);
    chase(camera, car);
    fx.update(car, 1 / 60, camera);
    most = Math.max(most, fx.stats().particles);
    if (t < 6 || k % 6) continue;
    for (const [long, up] of [[0, 0.2], [1.6, 0], [-1.6, 0], [0, 0.6]]) body += clear(mesh, camera, to.copy(car.pos).addScaledVector(car.forward, long).add(_p.set(0, up, 0))) / 4;
    for (const m of [10, 20, 30, 40]) road += clear(mesh, camera, to.copy(car.pos).addScaledVector(car.vel, m / speed).setY(0.1)) / 4;
    n++;
  }
  return { body: body / n, road: road / n, most };
}

test('smoke: the pool never exceeds its limit', () => {
  const smoke = createSmoke(new THREE.Scene());
  for (let i = 0; i < MAX_PARTICLES * 2; i++) smoke.emit(SMOKE, 0, 0, 0, 0, 1, 0, 1, 0.5, 1, 1, 1, 0);
  assert.equal(smoke.count, MAX_PARTICLES);
  assert.ok(MAX_PARTICLES <= 1500, 'no larger than before');
  assert.equal(smoke.fill, 1);
});

test('smoke: car and road ahead stay at least as clear in a long drift as with the thinner smoke of before', () => {
  // [ground, radius m, speed m/s, clearness of the car, of the road ahead]: measured this way with the smoke, spray and dust
  // of before 2026-12-23, on a wide circle and on two tight ones where the car meets its own smoke again.
  for (const [ground, radius, speed, body, road] of [['asphalt', 26, 15, 0.985, 0.99], ['asphalt', 9, 9, 0.83, 0.99], ['asphalt', 7, 6, 0.742, 0.989],
    ['wet', 26, 15, 0.482, 0.984], ['gravel', 26, 15, 0.32, 0.92]]) {
    const now = longDrift(createFx, radius, speed, ground);
    assert.ok(now.body >= body, `radius ${radius}: car ${now.body}`);
    assert.ok(now.road >= road, `radius ${radius}: road ahead ${now.road}`);
    assert.ok(now.most > 400 && now.most <= MAX_PARTICLES, `radius ${radius}: ${now.most} puffs`);
  }
});

test('smoke: in the rain car and road stay in sight in a fast drift, and a damp road smokes less than a dry one', () => {
  const wet = longDrift(createFx, 60, 24, 'wet');
  assert.ok(wet.body > 0.8, `car ${wet.body}`);
  assert.ok(wet.road > 0.98, `road ahead ${wet.road}`);
  const dry = longDrift(createFx, 9, 9), damp = longDrift(createFx, 9, 9, 'damp');
  assert.ok(damp.most < 0.8 * dry.most && damp.body > dry.body, `${damp.most} puffs against ${dry.most}`);
});

test('smoke: a puff right before the car keeps next to nothing, one behind it everything', () => {
  assert.ok(coverOf(SMOKE, 2, 5.5, 0, 3) <= 0.05 + 1e-9);
  assert.ok(coverOf(SPRAY, 2, 5.5, 0, 2) <= 0.8 + 1e-9);
  assert.ok(coverOf(DUST, 2, 5.5, 0, 2) <= 0.7);
  assert.equal(coverOf(SMOKE, 12, 5.5, 0, 3), 1);
  assert.ok(coverOf(SMOKE, 2, 5.5, 9, 3) > coverOf(SMOKE, 2, 5.5, 0, 3), 'beside the car more stays');
  assert.ok(coverOf(SMOKE, 25, 5.5, 0, 5, 1) < 0.5, 'thin over the road ahead');
});

test('smoke: the lane is 40 m of road before the car, not beside and not behind it', () => {
  assert.equal(laneShare(20, 0, 4), 1);
  assert.equal(laneShare(-5, 0, 4), 0);
  assert.equal(laneShare(20, 12, 4), 0);
  assert.equal(laneShare(80, 0, 4), 0);
});

test('smoke: at most MAX_LAMPS lamps, dark ones do not count', () => {
  const smoke = createSmoke(new THREE.Scene()), u = smoke.mesh.material.uniforms;
  const lamp = { x: 1, y: 2, z: 3, r: 1, g: 1, b: 1, power: 10, range: 20 };
  smoke.setLamps(Array.from({ length: 9 }, () => lamp));
  assert.equal(MAX_LAMPS, 6);
  assert.equal(u.uLamps.value, MAX_LAMPS);
  smoke.setLamps([{ ...lamp, power: 0 }, { ...lamp, cone: 0.5, dz: 1 }, { ...lamp, range: 0 }]);
  assert.equal(u.uLamps.value, 1);
  assert.ok(Math.abs(u.uLampDir.value[0].w - Math.cos(0.5)) < 1e-9);
  smoke.setLamps([lamp]);
  assert.equal(u.uLampDir.value[0].w, -1, 'without a cone it shines all around');
  smoke.setLamps([]);
  assert.equal(u.uLamps.value, 0);
  // Beyond its range a lamp adds nothing: the shader leaves the loop step before any light is added.
  assert.match(smoke.mesh.material.vertexShader, /left = max\(0\.0, 1\.0 - d2 \* uLampPos\[i\]\.w\);\s*if \(left <= 0\.0\) continue;/);
});

const lampOf = { kaido86: [0.6, 0.62, 1.98], raijinGt: [0.66, 0.655, 2.11], valkor: [0.7, 0.66, 2.12] };
const lit = (list) => list.filter((l) => l.power > 0);
const street = (x, intensity = 70) => ({ intensity, position: V(x, 6.7, 0) });

test('smoke lamps: no glow without a lamp', () => {
  const car = fakeCar();
  assert.equal(lit(smokeLamps([], car, null, { headlights: false, lampOf })).length, 0);
  car.brake = 1;
  const [red, ...rest] = lit(smokeLamps([], car, null, { headlights: false, lampOf }));
  assert.equal(rest.length, 0);
  assert.ok(red.r > 5 * red.g && red.z < 0, 'brake lamps: red, at the back');
  assert.equal(lit(smokeLamps([], fakeCar(), null, { headlights: false, lampOf, streetLights: [street(5, 0), street(300)] })).length, 0, 'dark and far street lamps');
});

test('smoke lamps: own lamps, the two nearest cars, then the nearest street lamps, never more than the shader takes', () => {
  const at = (x) => { const c = fakeCar(); c.pos.set(x, 0.5, 0); return { car: c, carId: 'kaido86' }; };
  const out = [], lights = { headlights: true, lampOf, streetLights: [60, 5, 40, 20, 30, 10].map((x) => street(x)) };
  const list = lit(smokeLamps(out, fakeCar(), [at(30), at(8), at(200), at(12)], lights));
  assert.equal(list.length, MAX_LAMPS);
  const beams = list.filter((l) => l.cone > 0);
  assert.deepEqual(beams.map((l) => l.x), [0, 8, 12]);
  assert.ok(beams.every((l) => l.dz === 1));
  assert.deepEqual(list.filter((l) => l.y > 6).map((l) => l.x).sort((a, b) => a - b), [5, 10]);
  // The objects are used again, and lamps that went out are not left on.
  const kept = [...out];
  assert.equal(lit(smokeLamps(out, fakeCar(), null, { headlights: false, lampOf })).length, 0);
  assert.ok(out.every((l, i) => l === kept[i]));
  const own = lit(smokeLamps([], fakeCar(), null, { headlights: true, lampOf, beam: { power: 1, position: V(0, 0.6, 2), direction: V(0, 0, 1), color: { r: 1, g: 0.8, b: 0.5 } } }))[0];
  assert.deepEqual([own.r, own.g, own.b], [1, 0.8, 0.5], 'the light of the car itself');
});

test('smoke pass: draws the smoke itself where the tier has it, and leaves it in the scene on Low', () => {
  const scene = new THREE.Scene(), smoke = createSmoke(scene), u = smoke.mesh.material.uniforms;
  const pass = new SmokePass({ target: { depthTexture: null }, scene, camera: null }, { scale: 0.5 });
  pass.setSize(1000, 600);
  assert.deepEqual([pass.target.width, pass.target.height, pass.near.width, pass.near.height], [500, 300, 500, 300]);
  assert.equal(smoke.mesh.parent, scene);
  assert.equal(u.uSoft.value, 0);
  smoke.mesh.visible = true;
  const program = smoke.mesh.material.version;
  assert.equal(pass.take(scene, true), true);
  assert.equal(smoke.mesh.parent, pass.stage);
  assert.equal(u.uSoft.value, 1);
  assert.equal(u.uDepth.value, pass.near.texture);
  assert.equal(pass.take(scene, false), false, 'Low');
  assert.equal(smoke.mesh.parent, scene);
  assert.equal(u.uSoft.value, 0);
  assert.notEqual(u.uDepth.value, pass.near.texture, 'never reads a picture that is not drawn');
  assert.equal(smoke.mesh.material.version, program, 'switching compiles nothing');
  smoke.mesh.visible = false;
  assert.equal(pass.take(scene, true), false, 'no puff, no cost');
  assert.equal(pass.take(new THREE.Scene(), true), false, 'the garage has no smoke');
  pass.dispose();
  smoke.dispose();
  assert.equal(scene.userData.smoke, undefined);
});
