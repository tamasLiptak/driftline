// The drawn trees of a pass (js/world/treeField.js): every tree once, in the detail of its distance.
import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers/three.mjs';
const THREE = await import('three');
const ctx = new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : ctx), set: () => true, apply: () => ctx });
globalThis.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) };
const { createTreeField } = await import('../js/world/treeField.js');
const { growTree } = await import('../js/world/trees.js');

const trees = Array.from({ length: 60 }, (_, i) => ({ species: i % 2 ? 'cherry' : 'cedar', shape: 0, x: i * 10, y: 0, z: 0, yaw: 0, scale: 1 }));
const at = [40, 120, 280, 400];
const drawn = (field) => field.meshes.reduce((n, m) => n + (m.visible ? m.count : 0), 0);

test('every tree within reach is drawn once, again after a drive', () => {
  const parent = new THREE.Group(), field = createTreeField(parent, trees, { at, cast: true });
  for (const x of [0, 200, 590, 0]) {
    field.update({ x, z: 0 });
    const seen = trees.filter((t) => Math.abs(t.x - x) < at.at(-1)).length;
    assert.ok(Math.abs(drawn(field) - seen) <= 4, `${drawn(field)} of ${seen} at ${x}`);
  }
  field.update({ x: 5000, z: 0 });
  assert.equal(drawn(field), 0);
  field.dispose();
  assert.equal(parent.children.length, 0);
});

test('the shadow pass draws a part of the near tree and leaves the shared shape whole; the next world can use it', () => {
  const parent = new THREE.Group(), field = createTreeField(parent, trees, { at, cast: true });
  const g = growTree('cherry', 0, 'near').geometry, mesh = field.meshes.find((m) => m.geometry === g && m.castShadow);
  mesh.onBeforeShadow(null, mesh, null, null, g);
  assert.equal(g.drawRange.count, g.userData.shadowCount);
  mesh.onAfterShadow(null, mesh, null, null, g);
  assert.equal(g.drawRange.count, Infinity);
  field.dispose();
  const next = createTreeField(parent, trees, { at });
  next.update({ x: 0, z: 0 });
  assert.ok(next.meshes.some((m) => m.geometry === g && m.count > 0) && next.meshes.every((m) => !m.castShadow));
  next.dispose();
});
