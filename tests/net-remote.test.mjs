// Remote cars (js/net/remote.js): tag placement math, and the car views: no lights, no shadow casters, one shared
// model per look, rebuilt on a look change, hidden without data, freed on leave. Node has no canvas or DOM:
// do-nothing stand-ins.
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
const element = () => ({
  width: 0, height: 0, style: {}, className: '', textContent: '', children: [], removed: false,
  getContext: () => ctx,
  append(...c) { this.children.push(...c); },
  remove() { this.removed = true; },
});
globalThis.document ??= { createElement: element };

const THREE = await import('three');
const { createRemoteCars, lookKey, tagPlacement, tagScale, DETAIL_DISTANCE, DRIVER_BACK, DRIVER_DISTANCE, SHUT_DISTANCE, TAG_MAX_DISTANCE, TAG_MIN_SCALE, TAG_NEAR } = await import('../js/net/remote.js');
const { mirrorsSurroundings, surroundingsUniforms } = await import('../js/car/carCube.js');
const { cabinLight } = await import('../js/car/cabinMaterial.js');
const { packFrame, FRAME_SIZE } = await import('../js/physics/frame.js');
const { createCar } = await import('../js/physics/state.js');
const { CAR_SPECS } = await import('../js/physics/specs.js');
const { BUILD_KEYS, LIGHT_KEYS, PERFORMANCE_KEYS, defaultBuild } = await import('../js/car/build.js');

test('tag scale: 1 near, TAG_MIN_SCALE at the far limit', () => {
  assert.equal(tagScale(3), 1);
  assert.equal(tagScale(TAG_NEAR), 1);
  assert.ok(Math.abs(tagScale(TAG_MAX_DISTANCE) - TAG_MIN_SCALE) < 1e-12);
  assert.ok(tagScale(80) < 1 && tagScale(80) > TAG_MIN_SCALE);
});

test('tag placement: NDC to overlay pixels, hidden behind the camera, far away or off screen', () => {
  const out = { visible: false, x: 0, y: 0, scale: 0 };
  tagPlacement(-20, 0, 0, 20, 1000, 500, out);
  assert.deepEqual({ ...out }, { visible: true, x: 500, y: 250, scale: tagScale(20) });
  tagPlacement(-20, -1, 1, 20, 1000, 500, out);
  assert.equal(out.x, 0);
  assert.equal(out.y, 0);
  assert.equal(tagPlacement(5, 0, 0, 5, 1000, 500, out).visible, false, 'behind');
  assert.equal(tagPlacement(-200, 0, 0, TAG_MAX_DISTANCE + 1, 1000, 500, out).visible, false, 'too far');
  assert.equal(tagPlacement(-20, 3, 0, 20, 1000, 500, out).visible, false, 'off screen');
});

/** Fake net: every listed id has the frame of `car` shifted by its offset. */
function fakeNet(car, offsets) {
  const base = packFrame(car, new Array(FRAME_SIZE));
  return {
    id: 1, players: new Map(),
    frameAt(id, out) {
      const dx = offsets.get(id);
      if (dx === undefined) return false;
      for (let i = 0; i < FRAME_SIZE; i++) out[i] = base[i];
      out[0] += dx;
      return true;
    },
  };
}

const lightsIn = (scene) => { let n = 0; scene.traverse((o) => { if (o.isLight) n++; }); return n; };
const meshesOf = (root) => { const out = []; root.traverse((o) => o.isMesh && out.push(o)); return out; };

test('remote cars: shared model per look, no lights, rebuilt on a look change, freed on leave', () => {
  const scene = new THREE.Scene();
  const overlay = { clientWidth: 1280, clientHeight: 720, ...element() };
  const remote = createRemoteCars(scene, overlay);
  const look = defaultBuild('kaido86');
  const players = new Map([
    [1, { id: 1, name: 'Me', car: 'kaido86', look }],
    [2, { id: 2, name: 'Two', car: 'kaido86', look }],
    [3, { id: 3, name: 'Three', car: 'kaido86', look: { ...look } }],
  ]);
  remote.sync(players, 1);
  assert.equal(remote.count, 2, 'no car for the own id');
  assert.equal(remote.templates.size, 1, 'one model for one look');
  assert.equal(overlay.children.length, 2, 'a tag per remote player');
  assert.equal(lightsIn(scene), 0);
  const a = remote.cars.get(2), b = remote.cars.get(3);
  for (const m of meshesOf(a.group)) if (mirrorsSurroundings(m.material)) assert.ok(m.material.customProgramCacheKey().endsWith('|surroundings'), 'same programs as the own car: nothing compiles when a player joins');
  for (const m of meshesOf(a.group)) assert.equal(m.castShadow, m.material === a.tpl.model.paint, 'the body shell alone throws a shadow');
  const matsA = new Set(meshesOf(a.group).map((m) => m.material)), matsB = new Set(meshesOf(b.group).map((m) => m.material));
  const own = [...matsA].filter((m) => !matsB.has(m));
  const named = (list) => [...new Set(list)].map((m) => m.uuid).sort();
  assert.deepEqual(named(own), named([a.head, a.tail, a.turn.left.material, a.turn.right.material, a.figure.mesh.material, ...meshesOf(a.group).filter((m) => m.material.name === 'flame').map((m) => m.material)]), 'only the lamps, the flames and the driver, who sits in the light of his own cabin, are per car');

  const car = createCar(CAR_SPECS.kaido86, 'arcade', { pos: { x: 0, y: 0, z: 0 }, yaw: 0 });
  const net = fakeNet(car, new Map([[2, 3]]));
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 1000);
  camera.position.set(0, 3, -10);
  camera.lookAt(0, 0.5, 0);
  remote.update(net, camera, 1 / 60);
  assert.equal(a.group.visible, true);
  assert.ok(Math.abs(a.group.position.x - 3) < 1e-9);
  assert.deepEqual([a.shown, b.shown], [true, false], 'main.js asks this for the streaks on a wet road');
  const day = a.head.emissiveIntensity;
  remote.setHeadlights(true); remote.update(net, camera, 1 / 60);
  assert.ok(a.head.emissiveIntensity > day * 2, 'the head lamps of the others glow at night');
  remote.setHeadlights(false); remote.update(net, camera, 1 / 60);
  assert.equal(a.head.emissiveIntensity, day);
  assert.equal(b.group.visible, false, 'no data: hidden');
  assert.equal(a.el.style.visibility, 'visible');
  assert.equal(b.el.style.visibility, 'hidden');
  assert.match(a.el.style.transform, /^translate3d\(/);

  // Small parts (seats, accent, cage, 4 calipers) are hidden at a distance and back up close.
  assert.equal(a.detail.length, 7);
  const lining = a.body.getObjectsByProperty('isMesh', true).filter((o) => o.material.side === THREE.BackSide);
  assert.equal(lining.length, 1, 'the lining stands in for the door cards');
  assert.ok(lining[0].parent.visible && !a.detail.includes(lining[0]));
  assert.ok(a.detail.every((o) => o.visible));
  // The skin under the glass is open, and what is behind it closes the view for as long as anybody could tell.
  assert.deepEqual(a.shut.map((o) => (o === lining[0] ? 'lining' : o.name)).sort(), ['interior', 'lining', 'underbody']);
  const light = {}, { open } = a.tpl.model.seat;
  a.tpl.model.paint.onBeforeCompile({ uniforms: light, vertexShader: '', fragmentShader: '' }, null);
  assert.deepEqual([light.uOpenHi.value.toArray(), light.uOpenLo.value.toArray().slice(1), light.uOpenSlant.value.toArray()], [[open.x, open.y1, open.z1], [open.y0, open.z0], open.slant]);
  const drawn = () => meshesOf(a.group).filter((m) => { for (let o = m; o; o = o.parent) if (!o.visible) return false; return true; }).length;
  const all = drawn();
  camera.position.set(0, 3, -40);
  remote.update(net, camera, 1 / 60);
  assert.ok(a.detail.every((o) => !o.visible));
  assert.ok(a.far.every((o) => o.visible));
  camera.position.set(0, 3, -80);
  remote.update(net, camera, 1 / 60);
  assert.ok(a.far.length >= 5 && a.far.every((o) => !o.visible));
  assert.ok(a.shut.every((o) => o.visible) && SHUT_DISTANCE >= DRIVER_DISTANCE);
  camera.position.set(0, 3, -SHUT_DISTANCE - 5);
  remote.update(net, camera, 1 / 60);
  assert.ok(a.shut.every((o) => !o.visible));
  assert.ok(drawn() <= 17, `far car draws ${drawn()} meshes`);
  const kept = new Set(meshesOf(a.group).filter((m) => m.visible).map((m) => m.material));
  assert.ok(kept.has(a.tpl.model.paint) && kept.has(a.tail), 'paint and tail lamps stay');
  camera.position.set(0, 3, -10);
  remote.update(net, camera, 1 / 60);
  assert.ok(a.detail.every((o) => o.visible) && a.far.every((o) => o.visible) && a.shut.every((o) => o.visible));
  assert.equal(drawn(), all);

  // Grade on the tag after a zone, gone after TAG_GRADE_TIME.
  net.players.set(2, { lastGrade: 'S', zoneAt: 123 });
  remote.update(net, camera, 1 / 60);
  assert.match(a.gradeEl.className, /is-on/);
  assert.equal(a.gradeEl.textContent, 'S');
  for (let k = 0; k < 130; k++) remote.update(net, camera, 1 / 60);
  assert.doesNotMatch(a.gradeEl.className, /is-on/);

  // A new look builds a second model; leaving frees it.
  const oldGroup = b.group;
  players.set(3, { id: 3, name: 'Three', car: 'brawlerV8', look: defaultBuild('brawlerV8') });
  remote.sync(players, 1);
  assert.equal(remote.templates.size, 2);
  assert.notEqual(remote.cars.get(3).group, oldGroup);
  assert.equal(oldGroup.parent, null, 'old view removed from the scene');
  players.delete(3);
  remote.sync(players, 1);
  assert.equal(remote.count, 1);
  assert.equal(remote.templates.size, 1);
  assert.equal(b.el.removed, true);
  // Same look content in a new object: no rebuild.
  const g = remote.cars.get(2).group;
  players.set(2, { id: 2, name: 'Two!', car: 'kaido86', look: { ...look } });
  remote.sync(players, 1);
  assert.equal(remote.cars.get(2).group, g);
  assert.equal(remote.cars.get(2).nameEl.textContent, 'Two!');

  remote.dispose();
  assert.equal(remote.count, 0);
  assert.equal(remote.templates.size, 0);
  assert.equal(scene.children.length, 0);
});

test('remote cars: body parts are part of the look, a part change builds the car with that part', () => {
  const scene = new THREE.Scene();
  const remote = createRemoteCars(scene, { clientWidth: 1280, clientHeight: 720, ...element() });
  const look = defaultBuild('brawlerV8');
  const players = new Map([[2, { id: 2, name: 'Two', car: 'brawlerV8', look }]]);
  remote.sync(players, 1);
  const before = [...remote.templates.keys()];
  players.set(2, { id: 2, name: 'Two', car: 'brawlerV8', look: { ...look, wing: 'race', exhaust: 'quad' } });
  remote.sync(players, 1);
  const after = [...remote.templates.keys()];
  assert.equal(after.length, 1, 'the old shared model is freed');
  assert.notDeepEqual(after, before);
  assert.deepEqual(remote.templates.get(after[0]).model.parts, { wing: 'race', front: 'stock', bonnet: 'stock', exhaust: 'quad' });
  assert.equal(lightsIn(scene), 0);
  remote.dispose?.();
});

test('remote drivers: after a gap in the data he sits as in a car that has just come', () => {
  const remote = createRemoteCars(new THREE.Scene(), { clientWidth: 1280, clientHeight: 720, ...element() }), look = defaultBuild('kaido86');
  remote.sync(new Map([2, 3].map((id) => [id, { id, name: `P${id}`, car: 'kaido86', look }])), 1);
  const cars = new Map(), net = { id: 1, players: new Map(), frameAt(id, out) { const c = cars.get(id); if (!c) return false; packFrame(c, out); return true; } };
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 1000), car = () => createCar(CAR_SPECS.kaido86, 'arcade', { pos: { x: 0, y: 0.5, z: 0 }, yaw: 0 }), before = car();
  camera.position.set(0, 2, -6);
  cars.set(2, before);
  for (let i = 0; i < 60; i++) { before.steerAngle = Math.min(0.5, i / 60); before.handbrake = 1; remote.update(net, camera, 1 / 60); }
  const bones = [2, 3].map((id) => remote.cars.get(id).figure.bones), apart = () => ['left', 'right'].map((side) => bones[0][side].hand.position.distanceTo(bones[1][side].hand.position));
  cars.clear();
  remote.update(net, camera, 1 / 60);
  cars.set(2, car()); cars.set(3, car()); // he waits at the same spot, the other one has never been seen
  remote.update(net, camera, 1 / 60);
  assert.deepEqual(apart().map((x) => x < 1e-6), [true, true], apart().join());
  remote.dispose();
});

test('remote drivers: one shape, moving apart, resting while hidden, nothing left behind', () => {
  const scene = new THREE.Scene(), remote = createRemoteCars(scene, { clientWidth: 1280, clientHeight: 720, ...element() });
  const look = defaultBuild('raijinGt'), player = (id) => [id, { id, name: `P${id}`, car: 'raijinGt', look }], players = new Map([player(2), player(3)]);
  remote.sync(players, 1);
  const a = remote.cars.get(2), b = remote.cars.get(3), ma = a.figure.mesh, mb = b.figure.mesh;
  assert.equal(ma.geometry, mb.geometry, 'the shape is shared');
  assert.notEqual(ma.skeleton, mb.skeleton);
  assert.equal(ma.material.customProgramCacheKey(), mb.material.customProgramCacheKey(), 'one program');
  assert.deepEqual([ma.castShadow, ma.receiveShadow, ma.material.onBeforeCompile.toString()], [mb.castShadow, mb.receiveShadow, mb.material.onBeforeCompile.toString()]);
  assert.ok(ma.skeleton.bones.some((o) => o.name === 'wheel'), 'a car without a cockpit has a steering wheel for him');

  // Two cars side by side: one turns left, one right and pulls the handbrake.
  const cars = new Map([2, 3].map((id) => [id, createCar(CAR_SPECS.raijinGt, 'arcade', { pos: { x: id * 3 - 7.5, y: 0.5, z: 0 }, yaw: 0 })]));
  const net = { id: 1, players: new Map(), frameAt(id, out) { const c = cars.get(id); if (!c) return false; packFrame(c, out); return true; } };
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 1000);
  camera.position.set(0, 2, -6);
  const drive = (n) => { for (let i = 0; i < n; i++) { cars.get(2).steerAngle = Math.max(-0.2, cars.get(2).steerAngle - 0.01); const c = cars.get(3); if (c) { c.steerAngle = Math.min(0.2, c.steerAngle + 0.01); c.handbrake = 1; } remote.update(net, camera, 1 / 60); } };
  drive(60);
  assert.ok(ma.visible && mb.visible);
  const hand = (r, side) => r.figure.bones[side].hand.position;
  assert.ok(hand(a, 'left').y < hand(b, 'left').y - 0.1, 'left hands on different places of their wheels');
  assert.ok(hand(a, 'right').distanceTo(hand(b, 'right')) > 0.15, 'one right hand on the handbrake');
  scene.updateMatrixWorld(true);
  assert.ok(Math.abs(ma.matrixWorld.elements[12] - mb.matrixWorld.elements[12]) > 2, 'each sits in his own car');

  // Each driver is lit through the windows of his own car.
  for (const m of [ma, mb]) {
    const s = { uniforms: {}, vertexShader: '', fragmentShader: '' };
    m.material.onBeforeCompile(s, null);
    assert.equal(s.uniforms.uBody.value, m.matrixWorld);
  }

  // The seats are lit through the windows of the nearest car of this look, each driver through his own.
  const seats = cabinLight(a.tpl.model.seat).uniforms.uBody;
  assert.equal(a.tpl, b.tpl);
  const lit = (x) => { camera.position.x = x; drive(1); return seats.value; };
  const [onA, onB] = a.group.position.x < b.group.position.x ? [-8, 8] : [8, -8];
  assert.equal(lit(onA), a.body.matrixWorld);
  assert.equal(lit(onB), b.body.matrixWorld);
  camera.position.x = 0;

  // Without the seats he is still there; hidden far away, without flicker at the border, and then he rests.
  const away = (z) => { camera.position.set(0, 2, -z); drive(1); return ma.visible; };
  assert.deepEqual([DETAIL_DISTANCE + 5, 80, DRIVER_BACK + 2, DRIVER_DISTANCE + 2, DRIVER_BACK + 2, DRIVER_BACK - 2, DRIVER_BACK + 2, DRIVER_DISTANCE + 2].map(away), [true, true, true, false, false, true, true, false]);
  assert.ok(!a.detail[0].visible);
  const frozen = hand(a, 'left').clone();
  cars.get(2).steerAngle = 0.3;
  drive(20);
  assert.ok(hand(a, 'left').equals(frozen), 'no work while hidden');
  camera.position.set(0, 2, -6);
  drive(1);
  assert.ok(ma.visible && !hand(a, 'left').equals(frozen), 'awake again in the first frame');

  // Leaving and joining: skeletons and materials go, the shape stays for the next one.
  const freed = [];
  for (const o of [mb.material, mb.geometry]) o.addEventListener('dispose', () => freed.push(o));
  let bones = 0;
  const free = mb.skeleton.dispose;
  mb.skeleton.dispose = function () { bones++; free.call(this); };
  players.delete(3); cars.delete(3);
  remote.sync(players, 1);
  assert.deepEqual(freed, [mb.material]);
  assert.equal(bones, 1);
  assert.equal(mb.parent, null);
  players.set(...player(3));
  remote.sync(players, 1);
  assert.equal(remote.cars.get(3).figure.mesh.geometry, ma.geometry);
  let drivers = 0;
  scene.traverse((o) => { if (o.name === 'driver') drivers++; });
  assert.equal(drivers, 2);
  remote.dispose();
  assert.equal(scene.children.length, 0);
});

/** One other player's car 6 m from the camera; go(dt, road) draws it once. */
function single(id = 'kaido86') {
  const remote = createRemoteCars(new THREE.Scene(), null), camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 1000), player = (n) => [n, { id: n, name: `P${n}`, car: id, look: defaultBuild(id) }];
  const car = createCar(CAR_SPECS[id], 'arcade', { pos: { x: 0, y: 0.5, z: 6 }, yaw: 0 });
  remote.sync(new Map([player(2)]), 1);
  return { remote, player, car, rec: remote.cars.get(2), go: (dt, road) => remote.update(fakeNet(car, new Map([[2, 0]])), camera, dt, road) };
}
const uniformsOf = (m) => { const s = { uniforms: {}, vertexShader: '', fragmentShader: '' }; m.onBeforeCompile(s, null); return s.uniforms; };

test('lookKey: two cars share a model only if every key of the build that is seen is the same', () => {
  const look = defaultBuild('kaido86'), other = (v) => (typeof v === 'boolean' ? !v : typeof v === 'number' ? v + 1 : `${v}2`);
  assert.deepEqual(Object.keys(look).sort(), [...BUILD_KEYS].sort());
  for (const key of BUILD_KEYS) {
    const same = lookKey('kaido86', { ...look, [key]: other(look[key]) }) === lookKey('kaido86', look);
    // Parts that change how a car drives are not seen on its model; how low it sits and the light under it are set per car.
    assert.equal(same, PERFORMANCE_KEYS.includes(key) || LIGHT_KEYS.includes(key), `${key}: a new key of a build belongs into lookKey, LIGHT_KEYS or PERFORMANCE_KEYS`);
  }
  assert.notEqual(lookKey('raijinGt', look), lookKey('kaido86', look));
});

test('remote cars: the state of the road reaches the wear, the wear reaches paint, rims and tires', () => {
  const { remote, rec, car, go } = single();
  car.speed = car.vel.z = 30;
  for (let i = 0; i < 60; i++) go(1 / 60, { wet: 0, rain: 0 });
  const dry = rec.wear.wet;
  for (let i = 0; i < 60; i++) go(1 / 60, { wet: 1, rain: 1 });
  assert.ok(rec.wear.wet > dry + 0.1, `${dry} dry, ${rec.wear.wet} in the rain`);
  Object.assign(rec.wear, { dust: 0.25, soil: 0.5, wet: 0.125 });
  go(0, null); // no time passes: the numbers stay as they are
  assert.deepEqual(uniformsOf(rec.tpl.model.paint).uDirt.value.toArray(), [0.25, 0.5, 0.125]);
  const [tire, rim] = rec.wheels[0].spin.children;
  assert.equal(uniformsOf(tire.material).uTireDirt.value, 0.75);
  const { uWheel } = uniformsOf(rim.material), renderer = { properties: { get: () => ({}) }, getContext: () => ({ getParameter: () => null }) };
  rim.onBeforeRender(renderer, null, null, null, rim.material);
  assert.equal(uWheel.value.y, 0.75);
  remote.dispose();
});

test('remote cars keep the still sky: the mirror cube of the own car is not for them', () => {
  const { remote, rec } = single('raijinGt');
  let seen = 0;
  for (const { material } of meshesOf(rec.group)) {
    if (!mirrorsSurroundings(material)) continue;
    const { uCubeSet } = uniformsOf(material);
    assert.ok(uCubeSet && uCubeSet !== surroundingsUniforms.uCubeSet && uCubeSet.value.x === 0, material.name || material.type);
    seen++;
  }
  assert.ok(seen > 8);
  remote.dispose();
});

test('remote cars: who leaves gives his wheels back, though others of his look stay', () => {
  const { remote, rec, player } = single();
  remote.sync(new Map([player(2), player(3)]), 1);
  const rimOf = (r) => r.wheels.map((w) => w.spin.children[1].geometry), gone = remote.cars.get(3), old = rimOf(gone);
  assert.equal(gone.tpl, rec.tpl);
  remote.sync(new Map([player(2)]), 1);
  // The set swaps the rims of every wheel it knows: those of the car that left are not among them any more.
  rec.tpl.wheelSet.setLook({ wheel: 'mesh', wheelColor: 1 });
  assert.deepEqual(rimOf(gone).map((g, i) => g === old[i]), [true, true, true, true]);
  assert.ok(rimOf(rec).every((g) => g === rec.tpl.wheelSet.geometries[1]));
  remote.dispose();
});
