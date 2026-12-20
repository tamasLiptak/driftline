// Rain streaks, storm strikes and windscreen drops.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

const VENDOR = new URL('../vendor/', import.meta.url);
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'three') return { url: new URL('three.module.js', VENDOR).href, shortCircuit: true };
    return next(specifier, context);
  },
});
const THREE = await import('three');
const { createRain, RAIN_COUNTS } = await import('../js/fx/rain.js');
const { createStorm } = await import('../js/world/storm.js');
const { createGlassDrops } = await import('../js/car/glassDrops.js');

/** Seeded random 0..1 (mulberry32). */
function seeded(a) {
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

test('rain: one draw call, a fixed pool per tier, intensity sets the drawn count', () => {
  assert.deepEqual(RAIN_COUNTS, { low: 2500, medium: 5000, high: 8000 });
  for (const tier of ['low', 'medium', 'high']) {
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera();
    const rain = createRain(scene, { tier });
    assert.equal(scene.children.length, 1);
    const mesh = scene.children[0];
    assert.ok(mesh.isInstancedMesh);
    const pool = mesh.instanceMatrix.count;
    assert.equal(pool, RAIN_COUNTS[tier]);
    rain.update(0.016, camera, 1, 0);
    assert.equal(mesh.count, pool);
    rain.update(0.016, camera, 0.35, 1);
    assert.equal(mesh.count, Math.round(pool * 0.35));
    rain.update(0.016, camera, 0, 0);
    assert.equal(mesh.visible, false, 'no rain draws nothing');
    assert.equal(mesh.instanceMatrix.count, pool, 'the pool never grows');
    rain.dispose();
    assert.equal(scene.children.length, 0);
  }
});

test('storm: strikes 8 to 20 s apart, thunder 0.5 to 3 s after the flash', () => {
  const strikes = [], thunders = [];
  let t = 0;
  const storm = createStorm({ random: seeded(7), onFlash: (p) => strikes.push([t, p]), onThunder: (p, delay) => thunders.push([t, p, delay]) });
  for (let i = 0; i < 600 * 60; i++) { t += 1 / 60; storm.update(1 / 60); }
  const main = strikes.filter(([, p]) => p >= 0.6); // the strike itself; flickers after it are weaker
  assert.ok(main.length >= 600 / 20 - 1 && main.length <= 600 / 8 + 1, `${main.length} strikes`);
  for (let i = 1; i < main.length; i++) {
    const gap = main[i][0] - main[i - 1][0];
    assert.ok(gap >= 8 - 0.02 && gap <= 20 + 0.02, `gap ${gap}`);
  }
  assert.equal(thunders.length, main.length);
  for (const [, p, delay] of thunders) { assert.ok(delay >= 0.5 && delay <= 3); assert.ok(p > 0 && p <= 1.2); }
  for (const [, p] of strikes) assert.ok(p > 0 && p <= 1.2);
  storm.reset();
  const before = strikes.length;
  storm.update(7.9);
  assert.equal(strikes.length, before, 'no strike sooner than 8 s after reset');
});

test('glass drops: one quad on the windscreen, hidden when dry, frees its GPU objects', () => {
  const seat = { header: new THREE.Vector3(0, 1.15, 0.2), dashTop: 0.9, outline: [[0, 0.75], [0.5, 0.7], [0.62, 0.55]] };
  const parent = new THREE.Group();
  const drops = createGlassDrops(parent, seat);
  assert.equal(parent.children.length, 1);
  const mesh = parent.children[0];
  drops.update(0.016, 0, 10);
  assert.equal(mesh.visible, false);
  drops.update(0.016, 1, 10);
  assert.equal(mesh.visible, true);
  let freed = 0;
  mesh.geometry.addEventListener('dispose', () => freed++);
  mesh.material.addEventListener('dispose', () => freed++);
  drops.dispose();
  assert.equal(freed, 2);
  assert.equal(parent.children.length, 0);
});
