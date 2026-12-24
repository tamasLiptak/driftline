// Ghost car view (js/car/ghostView.js): fade by distance, see-through materials of few variants, no lights or
// shadows, a dispose that frees only its own things. Node has no canvas: a do-nothing 2D context stands in.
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
globalThis.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ctx, style: {} }) };

const THREE = await import('three');
const { createGhostView, ghostOpacity, GHOST_OPACITY, GHOST_NEAR, GHOST_FAR } = await import('../js/car/ghostView.js');
const { createCarView } = await import('../js/car/carView.js');
const { CAR_SPECS, buildSpec } = await import('../js/physics/specs.js');
const { createCar } = await import('../js/physics/car.js');
const { revealAll } = await import('../js/fx/warmup.js');

const IDS = ['kaido86', 'brawlerV8', 'raijinGt', 'valkor'];
const meshesOf = (root) => { const out = []; root.traverse((o) => o.isMesh && out.push(o)); return out; };
const spawn = { pos: { x: 0, y: 0, z: 0 }, yaw: 0 };

test('ghostOpacity: 0 up to the near distance, full beyond the far one, rising in between', () => {
  assert.equal(ghostOpacity(0), 0);
  assert.equal(ghostOpacity(GHOST_NEAR), 0);
  assert.equal(ghostOpacity(GHOST_FAR), GHOST_OPACITY);
  assert.equal(ghostOpacity(500), GHOST_OPACITY);
  assert.equal(ghostOpacity(NaN), 0);
  let last = 0;
  for (let d = GHOST_NEAR + 0.25; d < GHOST_FAR; d += 0.25) {
    const a = ghostOpacity(d);
    assert.ok(a > last && a < GHOST_OPACITY, `rises at ${d}`);
    last = a;
  }
  assert.ok(GHOST_OPACITY > 0.25 && GHOST_OPACITY < 0.45);
});

test('every ghost mesh is see-through, writes no depth, casts and receives no shadow; no lights inside', () => {
  for (const id of IDS) {
    const scene = new THREE.Scene();
    const g = createGhostView(scene, CAR_SPECS[id], null);
    assert.equal(g.group.parent, scene);
    let lights = 0;
    g.group.traverse((o) => { if (o.isLight) lights++; });
    assert.equal(lights, 0, `${id}: a light would change the light count and recompile everything`);
    const meshes = meshesOf(g.group);
    assert.ok(meshes.length >= 16 && meshes.length <= 40, `${id}: ${meshes.length} meshes`);
    const own = new Set(g.materials);
    for (const m of meshes) {
      assert.ok(own.has(m.material), `${id}: mesh wears a ghost material`);
      assert.equal(m.material.transparent, true);
      assert.equal(m.material.depthWrite, false);
      assert.equal(m.material.side, THREE.FrontSide);
      assert.equal(m.castShadow, false);
      assert.equal(m.receiveShadow, false);
    }
    // Nothing more opaque than the ghost opacity, from the start (glass and rims are fainter).
    for (const m of g.materials) assert.ok(m.opacity > 0 && m.opacity <= GHOST_OPACITY + 1e-9, `${id}: ${m.opacity}`);
    assert.ok(g.materials.some((m) => m.opacity < GHOST_OPACITY - 0.01), `${id}: glass or rims fainter`);
    // Shader variants: only "with map" and "without map", nothing else that changes the program.
    const variants = new Set(g.materials.map((m) => `${m.type}|${!!m.map}|${m.vertexColors}|${!!m.emissiveMap}|${m.side}|${m.transparent}`));
    assert.ok(variants.size <= 2, `${id}: ${[...variants].join(', ')}`);
    g.dispose();
    assert.equal(g.group.parent, null);
  }
});

test('ghost materials never are the player car\'s materials, and disposing the ghost leaves the player car alone', () => {
  const scene = new THREE.Scene();
  const player = createCarView(scene, CAR_SPECS.kaido86, { build: null });
  const g = createGhostView(scene, CAR_SPECS.kaido86, null);
  const playerMats = new Set(meshesOf(player.group).map((m) => m.material));
  const playerGeos = new Set(meshesOf(player.group).map((m) => m.geometry));
  for (const m of meshesOf(g.group)) {
    assert.ok(!playerMats.has(m.material));
    assert.ok(!playerGeos.has(m.geometry));
  }
  let hit = 0;
  for (const x of [...playerMats, ...playerGeos]) x.addEventListener('dispose', () => { hit++; });
  g.dispose();
  assert.equal(hit, 0);
  player.dispose();
});

test('update follows the car, fades near the camera and hides when close; setVisible(false) keeps it hidden', () => {
  const scene = new THREE.Scene();
  const spec = CAR_SPECS.brawlerV8;
  const g = createGhostView(scene, spec, null);
  const car = createCar(spec, 'grip', spawn);
  car.pos.x = 30;
  const cam = new THREE.Vector3(0, 0, 0);
  g.update(car, 1 / 60, cam);
  assert.equal(g.group.position.x, 30);
  assert.equal(g.group.visible, true);
  assert.ok(Math.abs(g.opacity - GHOST_OPACITY) < 1e-9);
  const body = g.materials.find((m) => m.map);
  assert.ok(Math.abs(body.opacity - GHOST_OPACITY) < 1e-9);
  cam.set(30 - 8, car.pos.y, 0);
  g.update(car, 1 / 60, cam);
  assert.ok(g.opacity > 0 && g.opacity < GHOST_OPACITY);
  assert.ok(Math.abs(body.opacity - g.opacity) < 1e-9);
  cam.set(30 - 3, car.pos.y, 0);
  g.update(car, 1 / 60, cam);
  assert.equal(g.opacity, 0);
  assert.equal(g.group.visible, false);
  cam.set(0, 0, 0);
  g.setVisible(false);
  g.update(car, 1 / 60, cam);
  assert.equal(g.group.visible, false);
  g.setVisible(true);
  g.update(car, 1 / 60, cam);
  assert.equal(g.group.visible, true);
  g.dispose();
});

test('a hidden ghost is still revealed by the shader warm-up', () => {
  const scene = new THREE.Scene();
  const g = createGhostView(scene, CAR_SPECS.kaido86, null);
  g.setVisible(false);
  const undo = revealAll([scene]);
  const drawn = [];
  scene.traverseVisible((o) => { if (o.isMesh) drawn.push(o); });
  assert.equal(drawn.length, meshesOf(g.group).length);
  undo();
  assert.equal(g.group.visible, false);
  g.dispose();
});

test('setLook changes paint, rims and ride height in place; materials stay', () => {
  const scene = new THREE.Scene();
  const g = createGhostView(scene, CAR_SPECS.kaido86, null);
  const before = g.materials.slice();
  const build = { paint: 3, livery: false, wheel: 'mesh', wheelColor: 1, suspension: 'coilover' };
  assert.equal(g.setLook(build, buildSpec('kaido86', build)), true);
  assert.equal(g.look.wheel, 'mesh');
  assert.deepEqual(g.materials, before);
  for (const m of meshesOf(g.group)) assert.ok(before.includes(m.material));
  assert.equal(g.setLook(build), false);
  g.dispose();
});
