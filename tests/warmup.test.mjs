// The warm-up frame behind the loading screen (js/fx/warmup.js): everything that can show up later is drawn once, so nothing compiles
// during a run, and the scene is as before afterwards.
import './helpers/three.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';

const THREE = await import('three');
const { revealAll, lightCount } = await import('../js/fx/warmup.js');

test('hidden objects, groups and materials are shown and unculled for the warm-up, then put back', () => {
  const scene = new THREE.Scene(), group = new THREE.Group();
  const mesh = (material) => new THREE.Mesh(new THREE.BufferGeometry(), material);
  const off = mesh(new THREE.MeshBasicMaterial()), inside = mesh(new THREE.MeshBasicMaterial()), clear = mesh([new THREE.MeshBasicMaterial(), new THREE.MeshBasicMaterial()]);
  off.visible = group.visible = clear.material[1].visible = false;
  group.add(inside);
  scene.add(off, group, clear);
  const undo = revealAll([scene]);
  for (const o of [off, group, inside, clear.material[1]]) assert.equal(o.visible, true);
  for (const o of [off, inside, clear]) assert.equal(o.frustumCulled, false);
  undo();
  for (const o of [off, group, clear.material[1]]) assert.equal(o.visible, false);
  for (const o of [off, inside, clear]) assert.equal(o.frustumCulled, true);
  assert.equal(inside.visible, true);
});

test('the light count stays the same: a hidden group with a lamp stays hidden, and so does what is skipped', () => {
  const scene = new THREE.Scene(), car = new THREE.Group(), other = new THREE.Group();
  car.add(new THREE.PointLight(), new THREE.Mesh()); other.add(new THREE.Mesh());
  car.visible = other.visible = false;
  scene.add(car, other, new THREE.DirectionalLight());
  const undo = revealAll([scene], (o) => o === other);
  assert.equal(lightCount(scene), 1);
  assert.deepEqual([car.visible, other.visible], [false, false]);
  undo();
});
