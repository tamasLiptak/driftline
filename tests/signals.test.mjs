// Turn signals, headlight flash and the lamps of the other cars: js/car/signals.js, the way over the network, js/net/bodies.js,
// js/net/remote.js and js/car/carGlow.js. Node has no canvas or DOM: do-nothing stand-ins.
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
const { createSignals, createBlinker, LEFT, RIGHT, FLASH, BLINK_TIME, FLASH_MIN } = await import('../js/car/signals.js');
const { parseClient, parseServer } = await import('../js/net/protocol.js');
const { createRooms } = await import('../server/rooms.mjs');
const { createBodies } = await import('../js/net/bodies.js');
const { createRemoteCars } = await import('../js/net/remote.js');
const { createCarGlow } = await import('../js/car/carGlow.js');
const { glowPlace, LAMPS } = await import('../js/car/carView.js');
const { buildModel } = await import('../js/car/model.js');
const { createCar, packFrame, CAR_SPECS } = await import('../js/physics/car.js');
const { FRAME_SIZE } = await import('../js/physics/frame.js');
const { defaultBuild } = await import('../js/car/build.js');

const CARS = Object.keys(LAMPS), J = JSON.stringify, dt = 1 / 60;
const frame = () => { const f = new Array(FRAME_SIZE).fill(0); f[6] = 1; return f; };

test('blinker: lit at once, about 88 a minute, the relay clicks twice per blink, hazard has both sides in step', () => {
  const b = createBlinker(), at = [];
  let clicks = 0;
  for (let i = 0; i < 600; i++) { b.update(LEFT, dt); if (b.tick > 0) at.push(i * dt); if (b.tick) clicks++; assert.equal(b.right, 0); }
  assert.equal(at[0], 0, 'no wait for the first blink');
  assert.ok(Math.abs((at.at(-1) - at[0]) / (at.length - 1) - BLINK_TIME) < 0.02);
  assert.ok(Math.abs(clicks - 2 * at.length) <= 1);
  b.reset();
  for (let i = 0; i < 90; i++) { b.update(LEFT | RIGHT, dt); assert.equal(b.left, b.right); }
  for (let i = 0; i < 60; i++) b.update(0, dt);
  assert.ok(b.left < 0.01 && b.tick === 0);
  const was = b.left; b.update(LEFT, 0); assert.equal(b.left, was, 'nothing moves in a pause');
});

test('signals: the same key again is off, another one takes over, a tap of the flash lasts', () => {
  const s = createSignals(), on = (side) => { s.press(side); return s.bits; };
  assert.deepEqual([on('left'), on('right'), on('right'), on('hazard'), on('left'), on('hazard'), on('hazard')], [LEFT, RIGHT, 0, LEFT | RIGHT, LEFT, LEFT | RIGHT, 0]);
  let lit = 0;
  for (let i = 0; i < 60; i++) { s.update(0, i === 5, dt); if (s.bits & FLASH) lit += dt; }
  assert.ok(lit >= FLASH_MIN - dt && lit < FLASH_MIN + 0.05, `${lit} s`);
  for (let i = 0; i < 60; i++) { s.update(0, true, dt); assert.ok(s.bits & FLASH); }
});

test('signals: off by itself after the bend, not in a lane change, a long curve or a bend to the other side; hazard stays', () => {
  const after = (side, rate, time) => {
    const s = createSignals(); let yaw = 3; // over the jump from pi to -pi
    s.press(side);
    const go = (r, t) => { for (let i = 0; i < t * 60; i++) { yaw += r * dt; s.update(yaw > Math.PI ? yaw - 2 * Math.PI : yaw, false, dt); } };
    go(0, 1); go(rate, time); const during = s.bits; go(0, 1);
    return [during, s.bits];
  };
  assert.deepEqual(after('left', 0.6, 2), [LEFT, 0]);
  assert.deepEqual(after('right', -0.6, 2), [RIGHT, 0]);
  assert.deepEqual(after('left', 0.25, 1), [LEFT, LEFT], 'lane change');
  assert.deepEqual(after('left', 0.05, 40), [LEFT, LEFT], 'curve of the expressway');
  assert.deepEqual(after('left', -0.6, 2), [LEFT, LEFT], 'the other way');
  assert.deepEqual(after('hazard', 0.6, 2), [3, 3]);
});

test('network: the switches go through, nonsense and old pages count as all off', () => {
  const state = (l) => parseClient(J({ t: 'state', f: frame(), d: 0, s: 0, l }));
  for (let l = 1; l <= 7; l++) assert.equal(state(l).l, l);
  for (const l of [undefined, 0, -1, 8, 1.5, '1', null, true, [1], {}, 1e9]) { const m = state(l); assert.ok(m && !('l' in m), String(l)); }
  const server = (l) => parseServer(J({ t: 'state', id: 2, f: frame(), d: 0, s: 0, p: 0, ts: 1, l }));
  assert.equal(server(5).l, 5);
  assert.ok(!('l' in server(99)));

  const rooms = createRooms({ now: () => 1000 }), seat = () => { const c = { inbox: [] }; c.handle = rooms.connect((t) => c.inbox.push(JSON.parse(t)), () => {}); c.send = (o) => c.handle.receive(J(o)); return c; };
  const a = seat(), b = seat(), look = defaultBuild('kaido86');
  a.send({ t: 'create', name: 'A', car: 'kaido86', look, track: 'kurogane-pass' });
  b.send({ t: 'join', code: a.inbox[0].code, name: 'B', car: 'kaido86', look });
  for (const l of [6, undefined, 44]) b.send({ t: 'state', f: frame(), d: 0, s: 0, l });
  assert.deepEqual(a.inbox.filter((m) => m.t === 'state').map((m) => m.l), [6, undefined, undefined]);
});

/** A net with one other player whose state the test sets: { car, throttle, lamps }. 20 states a second, held in between. */
function other(id) {
  const spec = CAR_SPECS[id], car = createCar(spec, 'arcade', { pos: { x: 0, y: spec.restHeight ?? 0.5, z: 0 }, yaw: 0 });
  const p = { id: 2, name: 'Two', car: id, look: defaultBuild(id), lamps: 0 }, net = { id: 1, players: new Map([[2, p]]), here: true, predictAt(i, out) { if (!net.here) return -1; for (let k = 0; k < FRAME_SIZE; k++) out[k] = sent[k]; return 30; } };
  const sent = new Array(FRAME_SIZE); let n = 0;
  car.rpm = 0.95; car.throttle = 1;
  return { net, car, p, step() { if (n++ % 3 === 0) packFrame(car, sent); } };
}

test('bodies: a lift of another driver pops, and a new nitro push is a start', () => {
  for (const id of CARS) {
    const o = other(id), bodies = createBodies(); let pops = 0, start = 0;
    const run = (s) => { for (let i = 0; i < s * 60; i++) { o.step(); bodies.update(o.net, dt); pops += bodies.of(2).pops.length; if (bodies.of(2).moment === 'start') start++; } };
    run(1.5); const before = pops;
    o.car.throttle = 0; run(1);
    assert.ok(pops > before, `${id}: ${pops} pops after ${before}`);
    o.car.boosting = 1; run(0.5);
    assert.equal(start, 1, id);
    o.net.here = false; bodies.update(o.net, dt);
    assert.equal(bodies.of(2), null);
    assert.equal(bodies.of(9), null);
  }
});

const drawn = (o) => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };

test('model: every car has a turn signal in front and at the back of its left and right side', () => {
  for (const id of CARS) {
    const { turn } = buildModel(CAR_SPECS[id], '#ffffff', true, defaultBuild(id));
    assert.ok(turn.front[0] > 0.4 && turn.front[2] > 1.4 && turn.rear[0] > 0.3 && turn.rear[2] < -1.4, `${id} ${J(turn.front)} ${J(turn.rear)}`);
    for (const [mesh, side] of [[turn.left, 1], [turn.right, -1]]) {
      assert.equal(mesh.visible, false, 'dark, and not drawn');
      const b = new THREE.Box3().setFromBufferAttribute(mesh.geometry.attributes.position);
      assert.ok(side > 0 ? b.min.x > 0 : b.max.x < 0, `${id}: only its own side`);
      assert.ok(b.max.z > 1.2 && b.min.z < -1.2, `${id}: front and rear`);
    }
  }
});

test('others: turn signal, flash, brake light, pops and nitro flame are seen, per car; nothing is left when they go', () => {
  for (const id of CARS) {
    const o = other(id), bodies = createBodies(), scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 1000);
    const glow = createCarGlow(scene), remote = createRemoteCars(scene, { clientWidth: 1280, clientHeight: 720, ...element() }, { glow });
    const net = { id: 1, players: o.net.players, frameAt: (i, out) => bodies.frameAt(i, out), of: (i) => bodies.of(i) };
    let lights = false;
    const run = (s, seen = () => {}) => { for (let i = 0; i < s * 60; i++) { o.step(); bodies.update(o.net, dt); glow.begin(camera, lights, () => 0); remote.update(net, camera, dt); glow.end(); seen(); } };
    const look = (z) => { camera.position.set(0, 1.5, z); camera.lookAt(0, 0.5, 0); camera.updateMatrixWorld(); };
    remote.sync(o.net.players, 1);
    const rec = remote.cars.get(2);
    o.car.rpm = 0.3; o.car.throttle = 0;
    look(12); run(1);
    assert.deepEqual(glow.count, { points: 0, pools: 0 }, `${id}: by day, nothing on`);
    lights = true; remote.setHeadlights(true); run(0.2);
    assert.deepEqual(glow.count, { points: 2, pools: 1 }, `${id}: two head lamps and their light on the road`);
    const base = rec.head.emissiveIntensity;
    o.p.lamps = FLASH; run(0.3);
    assert.ok(rec.head.emissiveIntensity > 1.8 * base, `${id}: flash`);
    o.p.lamps = LEFT; let left = 0, n = 0;
    run(BLINK_TIME * 3, () => { n++; if (drawn(rec.turn.left)) left++; assert.ok(!drawn(rec.turn.right)); });
    assert.ok(left / n > 0.4 && left / n < 0.9, `${id}: blinks, lit ${left / n}`);
    o.p.lamps = 0; run(1);
    look(-12); const dark = rec.tail.emissiveIntensity;
    o.car.brake = 1; run(0.4);
    assert.ok(rec.tail.emissiveIntensity > 1.5 * dark, `${id}: brake light`);
    o.car.brake = 0; o.car.rpm = 0.95; o.car.throttle = 1; run(1.5);
    let pop = 0, burn = 0, blue = 0;
    o.car.throttle = 0; run(0.8, () => { pop = Math.max(pop, rec.flames.shine); });
    assert.ok(pop > 0.3, `${id}: flame of a pop ${pop}`);
    o.car.boosting = 1; run(0.6, () => { burn = Math.max(burn, rec.flames.shine); blue = Math.max(blue, rec.flames.blueness); });
    assert.ok(burn > 0.3 && blue > 0.8 && glow.count.points === 2 + rec.at.tips.length, `${id}: nitro flame ${burn}`);
    o.net.here = false; run(0.1);
    assert.deepEqual([rec.shown, glow.count.points, glow.count.pools], [false, 0, 0]);
    remote.dispose(); glow.dispose();
    assert.equal(scene.children.length, 0);
  }
});

test('glow of the lamps: where the lamps are, both ways, and no light on a road that is not there', () => {
  for (const id of CARS) {
    const spec = CAR_SPECS[id], scene = new THREE.Scene(), glow = createCarGlow(scene), camera = new THREE.PerspectiveCamera(), place = glowPlace(buildModel(spec, '#ffffff', true, defaultBuild(id)), spec, 0);
    const car = createCar(spec, 'arcade', { pos: { x: 100, y: spec.restHeight ?? 0.5, z: 50 }, yaw: Math.PI / 2 }), points = scene.getObjectByName('car glow').geometry.attributes.aAt;
    const lamps = { left: 1, right: 0, flash: 0 };
    const at = (x) => { camera.position.set(x, 1, 50); camera.updateMatrixWorld(); };
    at(130); glow.begin(camera, false, () => 0); glow.put(car, place, lamps); glow.end();
    assert.equal(glow.count.points, 1, 'the own car: its turn signal alone');
    assert.ok(points.getX(0) > 101 && points.getX(0) < 103.5 && points.getZ(0) < 50 && points.getY(0) > 0.2 && points.getY(0) < 1.2, `${id}: front left at ${points.getX(0)} ${points.getY(0)} ${points.getZ(0)}`);
    at(70); glow.begin(camera, true, () => -20); glow.put(car, place, lamps, {}); glow.end();
    assert.deepEqual(glow.count, { points: 3, pools: 0 }, 'no road ahead: no light on it');
    assert.ok(points.getX(0) < 99 && points.getZ(0) < 50, `${id}: rear left`);
    glow.dispose();
  }
});
