// Exhaust flames: the pure look table and the fixed pools of js/car/flames.js. Node has no import map,
// so 'three' is pointed at the vendored file here. Building flames needs no WebGL.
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

const THREE = await import('three');
const { createFlames, flameLook } = await import('../js/car/flames.js');

const tips = () => [new THREE.Vector3(0.4, 0.3, -2.1), new THREE.Vector3(-0.4, 0.3, -2.1)];
const drawn = (parent) => {
  const out = [];
  parent.traverse((o) => { if (o.isMesh || o.isPoints) out.push(o); });
  return out;
};
const lights = (parent) => {
  const out = [];
  parent.traverse((o) => { if (o.isPointLight) out.push(o); });
  return out;
};

test('flames: nitro look is long and blue, pop look short and orange', () => {
  const n = flameLook('nitro', 1);
  assert.ok(n.length >= 0.6 && n.length <= 1.0, `nitro length ${n.length}`);
  assert.ok(n.core[2] > n.core[0], 'nitro core: blue above red');
  const p = flameLook('pop', 0.5);
  assert.ok(p.length >= 0.2 && p.length <= 0.45, `pop length ${p.length}`);
  assert.ok(p.core[0] > p.core[2], 'pop core: red above blue');
  for (const kind of ['nitro', 'pop']) {
    for (const t of [-1, 0, 0.1, 0.5, 0.9, 1, 2, NaN]) {
      const l = flameLook(kind, t);
      assert.ok(Number.isFinite(l.length) && l.length > 0, `${kind} ${t} length`);
      for (const c of [...l.core, ...l.edge]) assert.ok(Number.isFinite(c) && c >= 0, `${kind} ${t} colour`);
    }
  }
  // Pop bursts swell and decay; the nitro flame grows with power.
  assert.ok(flameLook('nitro', 1).length > flameLook('nitro', 0.2).length);
});

test('flames: pools stay fixed', () => {
  const parent = new THREE.Group();
  const f = createFlames(tips(), parent);
  const children = parent.children.length;
  const pools = { ...f.pools };
  assert.equal(pools.embers, 24);
  assert.equal(pools.bursts, 2);
  const points = drawn(parent).filter((o) => o.isPoints);
  assert.equal(points.length, 1, 'one Points object per car');
  const count = points[0].geometry.getAttribute('position').count;
  for (let i = 0; i < 1000; i++) {
    f.flare(1);
    f.update(1 / 60, 1);
  }
  assert.deepEqual({ ...f.pools }, pools);
  assert.equal(parent.children.length, children);
  assert.equal(points[0].geometry.getAttribute('position').count, count);
  for (const a of Object.values(points[0].geometry.attributes)) {
    for (const v of a.array) assert.ok(Number.isFinite(v), 'ember attributes stay finite');
  }
  f.dispose();
});

test('flames: a flare shows within 25 ms, nitro shows, both fade out', () => {
  const parent = new THREE.Group();
  const f = createFlames(tips(), parent);
  assert.ok(drawn(parent).every((o) => !o.visible), 'nothing drawn at rest');
  f.flare(1);
  f.update(0.03, 0);
  assert.ok(drawn(parent).some((o) => o.isMesh && o.visible), 'a pop flame shows');
  assert.ok(f.light.intensity > 0, 'the pop lights the light');
  for (let i = 0; i < 60; i++) f.update(1 / 60, 0);
  assert.ok(drawn(parent).every((o) => !o.visible), 'a pop is over within a second');
  assert.equal(f.light.intensity, 0);
  for (let i = 0; i < 30; i++) f.update(1 / 60, 1);
  assert.ok(drawn(parent).some((o) => o.isMesh && o.visible), 'nitro burns');
  for (let i = 0; i < 60; i++) f.update(1 / 60, 0);
  assert.ok(drawn(parent).every((o) => !o.visible), 'nitro goes out');
  // NaN input never breaks it.
  f.update(NaN, NaN);
  f.flare(NaN);
  f.update(1 / 60, 1);
  f.dispose();
});

test('flames: reset clears bursts and embers', () => {
  const parent = new THREE.Group();
  const f = createFlames(tips(), parent);
  f.flare(1);
  f.update(0.03, 1);
  f.reset();
  assert.ok(drawn(parent).every((o) => !o.visible), 'every flame and ember is invisible');
  assert.equal(f.light.intensity, 0);
  // Nothing left to come back after the reset (no delayed burst still pending).
  f.flare(1);
  f.reset();
  f.update(1 / 60, 0);
  assert.ok(drawn(parent).every((o) => !o.visible));
  assert.equal(f.light.intensity, 0);
  f.dispose();
});

test('flames: light count never changes', () => {
  const parent = new THREE.Group();
  const f = createFlames(tips(), parent, { light: true });
  assert.equal(lights(parent).length, 1);
  assert.equal(f.light, lights(parent)[0]);
  assert.equal(f.light.castShadow, false);
  assert.ok(f.light.distance > 2 && f.light.distance <= 6, `range ${f.light.distance}`);
  assert.equal(f.light.intensity, 0);
  for (let i = 0; i < 50; i++) { f.flare(1); f.update(1 / 60, i % 2); }
  assert.equal(lights(parent).length, 1);
  assert.ok(f.light.visible, 'the light is never hidden, only dimmed');
  f.setHidden(true);
  f.update(1 / 60, 1);
  assert.equal(lights(parent).length, 1);
  assert.ok(f.light.visible);
  assert.equal(f.light.intensity, 0, 'hidden flames do not light anything');
  f.dispose();
  assert.equal(parent.children.length, 0, 'dispose removes everything');

  const bare = new THREE.Group();
  const g = createFlames(tips(), bare, { light: false });
  assert.equal(lights(bare).length, 0);
  assert.equal(g.light, null);
  g.flare(1); g.update(0.03, 1);
  g.dispose();
});

test('flames: hidden in the cockpit view', () => {
  const parent = new THREE.Group();
  const f = createFlames(tips(), parent);
  f.setHidden(true);
  f.flare(1);
  f.update(0.03, 1);
  assert.ok(drawn(parent).every((o) => !o.visible || !visibleChain(o, parent)));
  f.setHidden(false);
  f.update(1 / 60, 1);
  assert.ok(drawn(parent).some((o) => o.isMesh && o.visible && visibleChain(o, parent)));
  f.dispose();
});

function visibleChain(o, top) {
  for (let p = o; p && p !== top; p = p.parent) if (!p.visible) return false;
  return true;
}

test('flames: setTips makes one flame per new tip and keeps the one light', () => {
  const parent = new THREE.Group();
  const f = createFlames(tips(), parent);
  const light = f.light;
  f.update(1 / 60, 1);
  f.setTips([new THREE.Vector3(0.4, 0.3, -2.4), new THREE.Vector3(-0.4, 0.3, -2.4), new THREE.Vector3(0.6, 0.3, -2.4), new THREE.Vector3(-0.6, 0.3, -2.4)]);
  assert.equal(f.pools.bursts, 4);
  assert.equal(f.light, light, 'the same light');
  assert.ok(Math.abs(light.position.x) < 1e-9, 'light between the pipes');
  let lights = 0;
  parent.traverse((o) => { if (o.isLight) lights++; });
  assert.equal(lights, 1);
  f.update(1 / 60, 1);
  assert.equal(drawn(parent).filter((o) => o.isMesh).length, 4, 'four flames burn');
  f.setTips([new THREE.Vector3(0.5, 0.25, -2.2)]);
  assert.equal(f.pools.bursts, 1);
  f.dispose();
});
