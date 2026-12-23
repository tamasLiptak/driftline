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
const { createRemoteCars, tagPlacement, tagScale, TAG_MAX_DISTANCE, TAG_MIN_SCALE, TAG_NEAR } = await import('../js/net/remote.js');
const { mirrorsSurroundings } = await import('../js/car/carCube.js');
const { packFrame, FRAME_SIZE } = await import('../js/physics/frame.js');
const { createCar } = await import('../js/physics/state.js');
const { CAR_SPECS } = await import('../js/physics/specs.js');
const { defaultBuild } = await import('../js/car/build.js');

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
  const lens = a.tpl.model.head, day = lens.emissiveIntensity;
  remote.setHeadlights(true);
  assert.ok(lens.emissiveIntensity > day * 2, 'the head lamps of the others glow at night');
  remote.setHeadlights(false);
  assert.equal(lens.emissiveIntensity, day);
  const matsA = new Set(meshesOf(a.group).map((m) => m.material)), matsB = new Set(meshesOf(b.group).map((m) => m.material));
  const own = [...matsA].filter((m) => !matsB.has(m));
  assert.deepEqual(own, [a.tail], 'only the tail lamp material is per car');

  const car = createCar(CAR_SPECS.kaido86, 'arcade', { pos: { x: 0, y: 0, z: 0 }, yaw: 0 });
  const net = fakeNet(car, new Map([[2, 3]]));
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 1000);
  camera.position.set(0, 3, -10);
  camera.lookAt(0, 0.5, 0);
  remote.update(net, camera, 1 / 60);
  assert.equal(a.group.visible, true);
  assert.ok(Math.abs(a.group.position.x - 3) < 1e-9);
  assert.equal(b.group.visible, false, 'no data: hidden');
  assert.equal(a.el.style.visibility, 'visible');
  assert.equal(b.el.style.visibility, 'hidden');
  assert.match(a.el.style.transform, /^translate3d\(/);

  // Small parts (seats, accent, cage, 4 calipers) are hidden at a distance and back up close.
  assert.equal(a.detail.length, 7);
  assert.ok(a.detail.every((o) => o.visible));
  const drawn = () => meshesOf(a.group).filter((m) => { for (let o = m; o; o = o.parent) if (!o.visible) return false; return true; }).length;
  const all = drawn();
  camera.position.set(0, 3, -40);
  remote.update(net, camera, 1 / 60);
  assert.ok(a.detail.every((o) => !o.visible));
  assert.ok(a.far.every((o) => o.visible));
  camera.position.set(0, 3, -80);
  remote.update(net, camera, 1 / 60);
  assert.ok(a.far.length >= 8 && a.far.every((o) => !o.visible));
  assert.ok(drawn() <= 17, `far car draws ${drawn()} meshes`);
  const kept = new Set(meshesOf(a.group).filter((m) => m.visible).map((m) => m.material));
  assert.ok(kept.has(a.tpl.model.paint) && kept.has(a.tail), 'paint and tail lamps stay');
  camera.position.set(0, 3, -10);
  remote.update(net, camera, 1 / 60);
  assert.ok(a.detail.every((o) => o.visible) && a.far.every((o) => o.visible));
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
  players.set(2, { id: 2, name: 'Two', car: 'brawlerV8', look: { ...look, wing: 'duck', exhaust: 'quad' } });
  remote.sync(players, 1);
  const after = [...remote.templates.keys()];
  assert.equal(after.length, 1, 'the old shared model is freed');
  assert.notDeepEqual(after, before);
  assert.deepEqual(remote.templates.get(after[0]).model.parts, { wing: 'duck', front: 'stock', bonnet: 'stock', exhaust: 'quad' });
  assert.equal(lightsIn(scene), 0);
  remote.dispose?.();
});
