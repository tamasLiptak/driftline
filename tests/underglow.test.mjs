// Light under the cars: js/car/underglow.js, its place in a build (js/car/build.js), on the way to other players and on their cars.
// Node has no canvas or DOM: do-nothing stand-ins.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

const VENDOR = new URL('../vendor/', import.meta.url);
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'three') return { url: new URL('three.module.js', VENDOR).href, shortCircuit: true };
    if (specifier.startsWith('three/addons/')) return { url: new URL(`addons/${specifier.slice('three/addons/'.length)}`, VENDOR).href, shortCircuit: true };
    return next(specifier, context);
  },
});
const ctx = new Proxy(function () {}, {
  get: (t, k) => (k === 'measureText' ? () => ({ width: 10 }) : k === Symbol.toPrimitive ? () => 0 : ctx),
  set: () => true,
  apply: () => ctx,
});
const element = () => ({ width: 0, height: 0, style: {}, className: '', textContent: '', children: [], getContext: () => ctx, append(...c) { this.children.push(...c); }, remove() {} });
globalThis.document ??= { createElement: element };

const THREE = await import('three');
const { createUnderglow, tubesOf, underglowLight, UNDERGLOW } = await import('../js/car/underglow.js');
const { createCarGlow } = await import('../js/car/carGlow.js');
const { createRemoteCars } = await import('../js/net/remote.js');
const { CAR_IDS, UNDERGLOWS, cleanBuild, defaultBuild, recordClass } = await import('../js/car/build.js');
const { CAR_SPECS, createCar, packFrame } = await import('../js/physics/car.js');
const { FRAME_SIZE } = await import('../js/physics/frame.js');
const { cleanLook } = await import('../js/net/protocol.js');

const placeOf = (id, under = 3) => { const s = CAR_SPECS[id]; return { under, tubes: tubesOf(s), rest: s.restHeight, low: s.restHeight, back: s.axleFront - s.wheelbase / 2 }; };
/** A car at y m above its place on a road that rises by `slope` toward +z, leaning to its left by `lean`. */
function carAt(id, { y = 0, slope = 0, lean = 0, z = 0 } = {}) {
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.atan(slope), 0, -lean)), axis = (a, b, c) => new THREE.Vector3(a, b, c).applyQuaternion(q);
  const up = axis(0, 1, 0), rest = CAR_SPECS[id].restHeight;
  return { pos: new THREE.Vector3(0, slope * z + y, z).addScaledVector(up, rest), left: axis(1, 0, 0), up, forward: axis(0, 0, 1) };
}
function lay(id, car, ground, eye = null) {
  const u = createUnderglow(new THREE.Scene()), a = u.mesh.geometry.attributes;
  u.begin(eye, ground); u.put(car, placeOf(id)); u.end();
  const row = (h) => [h.getX(0), h.getY(0), h.getZ(0), h.getW(0)], heights = [a.aH0, a.aH1, a.aH2, a.aH3].flatMap(row).slice(0, 15);
  return { u, heights, tubes: row(a.aTube) };
}

test('a build keeps the light under the car; it is off as the car comes and never changes the record class', () => {
  for (const id of CAR_IDS) {
    assert.equal(defaultBuild(id).underglow, 0);
    UNDERGLOWS.forEach((c, i) => assert.equal(cleanBuild(id, { underglow: i }).underglow, i));
    for (const bad of [-1, UNDERGLOWS.length, 1.5, '3', null, true]) assert.equal(cleanBuild(id, { underglow: bad }).underglow, 0);
    assert.equal(recordClass(cleanBuild(id, { underglow: 4 })), 'stock');
    assert.equal(cleanLook({ paint: 2, underglow: 5 }, id).underglow, 5, 'the room server lets it through');
    assert.equal(cleanLook({ paint: 2 }, id).underglow, 0, 'a page of before has none');
  }
});

test('no colour shines much stronger than another, off is dark', () => {
  const of = (i) => { const c = underglowLight(i); return Math.max(c.r, c.g, c.b); }, on = UNDERGLOWS.slice(1).map((_, i) => of(i + 1));
  assert.equal(of(0), 0);
  assert.ok(Math.max(...on) / Math.min(...on) < 2.2, on.map((v) => v.toFixed(2)).join(' '));
});

test('the sheet lies on the real road of every car: flat, on a slope, and when the car jumps', () => {
  for (const id of CAR_IDS) {
    const level = lay(id, carAt(id), () => 0);
    assert.ok(level.heights.every((h) => h === 0));
    for (const t of level.tubes) assert.ok(Math.abs(t - UNDERGLOW.high) < 1e-6);
    const hill = lay(id, carAt(id, { slope: 0.12, z: 50 }), (x, z) => 0.12 * z);
    assert.ok(Math.max(...hill.heights) - Math.min(...hill.heights) > 0.6);
    for (const t of hill.tubes) assert.ok(Math.abs(t - UNDERGLOW.high) < 0.02, `${t}`);
    const jump = lay(id, carAt(id, { y: 0.7 }), () => 0);
    assert.ok(jump.heights.every((h) => h === 0), 'the light stays on the ground');
    for (const t of jump.tubes) assert.ok(Math.abs(t - UNDERGLOW.high - 0.7) < 1e-6);
  }
});

test('a lean brings one side nearer to the road; a deck above and a valley below are not lit', () => {
  const id = CAR_IDS[0], [left, right] = lay(id, carAt(id, { lean: 0.05 }), () => 0).tubes;
  assert.ok(Math.abs(left - right) > 0.05);
  assert.ok(lay(id, carAt(id), (x) => (x > 1 ? 6 : 0)).heights.every((h) => Math.abs(h) < 1e-6));
  assert.ok(Math.min(...lay(id, carAt(id), (x) => (x > 1 ? -80 : 0)).heights) >= -2.6);
});

test('by day it is faint, at night and in a tunnel at full strength', () => {
  const u = createUnderglow(new THREE.Scene()), at = (sky) => { u.sky = sky; return u.mesh.material.uniforms.uPower.value / UNDERGLOW.power; };
  assert.equal(at(0), 1); assert.equal(at(0.06), 1);
  assert.ok(at(0.32) > 0.6 && at(1.64) < 0.25);
});

test('off, far away or on its roof a car takes no place', () => {
  const id = CAR_IDS[0], u = createUnderglow(new THREE.Scene(), { most: 2 }), car = carAt(id), roof = { ...car, up: new THREE.Vector3(0, -1, 0) };
  u.begin({ x: 0, y: 1, z: 5 }, () => 0);
  u.put(car, placeOf(id, 0)); u.put(roof, placeOf(id)); u.put({ ...car, pos: new THREE.Vector3(0, 0.5, 900) }, placeOf(id)); u.end();
  assert.equal(u.count, 0); assert.equal(u.mesh.visible, false);
  u.begin(null, () => 0); for (let i = 0; i < 5; i++) u.put(car, placeOf(id)); u.end();
  assert.equal(u.count, 2); assert.equal(u.mesh.geometry.instanceCount, 2); assert.ok(u.mesh.visible);
});

test('another player: the light is there, and a new colour does not build the car again', () => {
  const scene = new THREE.Scene(), glow = createCarGlow(scene), remote = createRemoteCars(scene, null, { glow }), camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 1000), id = CAR_IDS[0];
  const car = createCar(CAR_SPECS[id], 'arcade', { pos: { x: 0, y: 0.5, z: 6 }, yaw: 0 }), frame = packFrame(car, new Array(FRAME_SIZE).fill(0));
  const look = (underglow) => new Map([[2, { id: 2, name: 'P2', car: id, look: { ...defaultBuild(id), underglow } }]]);
  const net = (players) => ({ id: 1, players, of: () => null, frameAt: (_, out) => { for (let i = 0; i < FRAME_SIZE; i++) out[i] = frame[i]; return true; } });
  const draw = (players) => { remote.sync(players, 1); glow.begin(camera, true, () => 0); remote.update(net(players), camera, 1 / 60, null); glow.end(); return glow.under.count; };
  assert.equal(draw(look(0)), 0);
  const { group } = remote.cars.get(2);
  assert.equal(draw(look(3)), 1);
  assert.equal(draw(look(6)), 1);
  assert.equal(remote.cars.get(2).group, group);
  assert.equal(draw(look(0)), 0);
});
