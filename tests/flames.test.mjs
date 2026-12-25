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
  assert.equal(pools.embers, 40);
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

test('flames: with other pipes the light sits behind the new tips', () => {
  const f = createFlames(tips(), new THREE.Group(), { light: true }), before = f.light.position.clone();
  f.setTips([new THREE.Vector3(0.6, 0.4, -2.4), new THREE.Vector3(0.5, 0.4, -2.4)]);
  assert.ok(Math.abs(f.light.position.x - 0.55) < 1e-9, `x ${f.light.position.x}`);
  assert.ok(Math.abs(f.light.position.y - before.y - 0.1) < 1e-9 && Math.abs(f.light.position.z - before.z + 0.3) < 1e-9);
  f.dispose?.();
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

/** Uniforms of the first flame mesh. */
const uniforms = (parent) => drawn(parent).find((o) => o.isMesh).material.uniforms;

test('flames: a pop is a ball that shoots out, grows, and is burnt out within 60-160 ms; soot follows', () => {
  for (const [power, first] of [[0.2, false], [0.6, false], [1, false], [1, true]]) {
    const parent = new THREE.Group(), f = createFlames(tips(), parent), u = uniforms(parent);
    f.flare(power, first);
    let lit = 0, before = null, soot = false;
    for (let i = 0; i < 240; i++) {
      f.update(0.004, 0);
      const pop = u.uPop.value[0];
      if (pop.w > 0) {
        if (before && pop.z > 0) assert.ok(pop.x >= before.x && pop.y >= before.y, 'moves away and grows');
        before = pop.clone();
        if (pop.z >= 1) soot = true;
      }
      if (f.light.intensity > 0.004) lit += 4;
    }
    assert.ok(lit >= 56 && lit <= 190, `${power} ${first}: lit for ${lit} ms`); // up to 25 ms between the pipes on top
    assert.ok(soot, 'a puff of soot is left');
    assert.ok(drawn(parent).every((o) => !o.visible), 'gone after a second');
    f.dispose();
  }
});

test('flames: the first shot is the biggest and lights the most', () => {
  const peak = (first) => {
    let size = 0, light = 0;
    for (let k = 0; k < 8; k++) { // the size varies from pop to pop
      const parent = new THREE.Group(), f = createFlames(tips(), parent), u = uniforms(parent);
      for (let i = 0; i < k; i++) f.flare(1);
      f.reset();
      f.flare(0.8, first);
      for (let i = 0; i < 30; i++) { f.update(0.005, 0); size += u.uPop.value[0].z < 1 ? u.uPop.value[0].y : 0; light = Math.max(light, f.light.intensity); }
      f.dispose();
    }
    return { size, light };
  };
  const a = peak(false), b = peak(true);
  assert.ok(b.size > 1.4 * a.size, `${b.size} over ${a.size}`);
  assert.ok(b.light > 1.2 * a.light);
});

test('flames: a crackle behind a bang does not restart its ball', () => {
  const parent = new THREE.Group(), f = createFlames(tips(), parent), u = uniforms(parent);
  f.flare(1, true);
  for (let i = 0; i < 8; i++) f.update(0.005, 0);
  const slot = u.uPop.value.findIndex((p) => p.w > 0), was = u.uPop.value[slot].clone();
  f.flare(0.3);
  for (let i = 0; i < 6; i++) f.update(0.005, 0);
  assert.ok(u.uPop.value[slot].x > was.x, 'the first ball flies on');
  assert.ok(u.uPop.value.every((p) => p.w > 0), 'the second has its own ball');
  f.dispose();
});

test('flames: nitro lights with a burst, a quick re-light does not', () => {
  const parent = new THREE.Group(), f = createFlames(tips(), parent), u = uniforms(parent);
  const run = (s, n) => { for (let i = 0; i < Math.round(s * 100); i++) f.update(0.01, n); };
  run(0.03, 1);
  assert.ok(u.uPop.value.some((p) => p.w > 0), 'ignition burst');
  run(1, 1);
  assert.ok(u.uPop.value.every((p) => !(p.w > 0)), 'then only the jet');
  assert.ok(u.uJet.value.x > 0.9);
  run(0.3, 0); run(0.03, 1);
  assert.ok(u.uPop.value.every((p) => !(p.w > 0)), 'no burst within the re-light gap');
  f.dispose();
});

test('flames: no new objects while they burn, broken engine speed is harmless', () => {
  const parent = new THREE.Group(), f = createFlames(tips(), parent), u = uniforms(parent);
  const keep = Object.values(u).map((x) => x.value).filter((v) => v && typeof v === 'object');
  for (let i = 0; i < 100; i++) { f.flare(0.7, i % 40 === 0); f.update(1 / 60, i % 2, [0.8, NaN, undefined][i % 3]); }
  Object.values(u).map((x) => x.value).filter((v) => v && typeof v === 'object').forEach((v, i) => assert.equal(v, keep[i]));
  for (const v of [u.uJet.value, u.uBox.value, ...u.uPop.value]) for (const n of v.toArray()) assert.ok(Number.isFinite(n));
  f.dispose();
});

test('flames: a lift shoots a bigger ball, and its light is known while the flames are hidden', () => {
  const run = (lift, hidden = false) => {
    const parent = new THREE.Group(), f = createFlames(tips(), parent), u = uniforms(parent);
    let size = 0, shine = 0;
    f.setHidden(hidden);
    for (let k = 0; k < 8; k++) { f.reset(); f.flare(0.8, true, lift); for (let i = 0; i < 40; i++) { f.update(0.005, 0); size += u.uPop.value[0].z < 1 ? u.uPop.value[0].y : 0; shine = Math.max(shine, f.shine); if (hidden) assert.equal(f.light.intensity, 0); } }
    f.reset();
    assert.equal(f.shine, 0);
    f.dispose();
    return { size, shine };
  };
  const plain = run(false), lift = run(true);
  assert.ok(lift.size > 1.15 * plain.size && lift.shine > plain.shine);
  assert.ok(run(true, true).shine > 1);
});
