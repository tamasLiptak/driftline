// Still meshes drawn as one (js/world/bundle.js): the same pieces in the same places, near to far, hidden ones left out.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { bundleStill } from '../js/world/bundle.js';

const paint = new THREE.MeshLambertMaterial(), other = new THREE.MeshLambertMaterial();
const box = (z, material = paint, x = 0) => new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2).translate(x, 0, z), material);

function scene() {
  const root = new THREE.Group(), near = box(-10), mid = box(-20), far = box(-40), behind = box(30), alone = box(-15, other), moved = box(-5), glass = box(-8, new THREE.MeshLambertMaterial({ transparent: true })), own = box(-9);
  moved.position.x = 1; own.onBeforeRender = () => {};
  const loose = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2).toNonIndexed().translate(0, 0, -30), paint);
  root.add(far, near, behind, loose, mid, alone, moved, glass, own); root.updateMatrixWorld(true);
  return { root, near, mid, far, behind, loose, alone, moved, glass, own };
}
const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 1000); camera.updateMatrixWorld();

/** What one frame would draw: middles (z) of the ranges in their order. */
let list = []; // a bundle keeps the extension it got first
function drawn(mesh, ext = true, cam = camera) {
  const g = mesh.geometry, P = g.attributes.position, ix = g.index.array; list = [];
  const range = (start, count) => { if (count > 0) { let z = 0; for (let i = start; i < start + count; i++) z += P.getZ(ix[i]); list.push(Math.round(z / count)); } };
  const gl = { TRIANGLES: 4, UNSIGNED_INT: 5125, drawElements: (mode, count, type, at) => range(at / 4, count) }, multi = { multiDrawElementsWEBGL: (mode, counts, a, type, starts, b, n) => { for (let i = 0; i < n; i++) range(starts[i] / 4, counts[i]); } };
  const renderer = { getContext: () => gl, extensions: { get: () => (ext ? multi : null) }, info: { update() {} } };
  mesh.onBeforeRender(renderer, null, cam); range(g.drawRange.start, g.drawRange.count); mesh.onAfterRender(renderer);
  assert.deepEqual([g.drawRange.start, g.drawRange.count], [0, Infinity], 'the whole shape is there for whoever draws it next (sunShadow.js)');
  return list;
}

test('pieces of one material become one mesh, the rest stays as it is', () => {
  const s = scene(), corners = s.near.geometry.index.count, { bundles } = bundleStill([s.root]);
  assert.equal(bundles.length, 1); const { mesh, list } = bundles[0];
  assert.deepEqual(new Set(list), new Set([s.near, s.mid, s.far, s.behind, s.loose]));
  assert.equal(mesh.geometry.index.count, corners * 5); assert.equal(mesh.parent, s.root);
  for (const o of [s.alone, s.moved, s.glass, s.own]) assert.equal(o.parent, s.root);
});

for (const ext of [true, false]) test(`draws what is in view and shown, from near to far (${ext ? 'in one call' : 'one by one'})`, () => {
  const s = scene(), { mesh } = bundleStill([s.root]).bundles[0];
  assert.deepEqual(drawn(mesh, ext), [-10, -20, -30, -40]);
  s.near.visible = s.far.visible = false; assert.deepEqual(drawn(mesh, ext), [-20, -30]);
  s.mid.visible = s.loose.visible = false; assert.deepEqual(drawn(mesh, ext), []);
  s.behind.visible = s.near.visible = true; assert.deepEqual(drawn(mesh, ext), [-10]);
});

test('dispose frees the shape and takes it out of the scene', () => {
  const s = scene(), b = bundleStill([s.root]), { mesh } = b.bundles[0]; let freed = 0; mesh.geometry.addEventListener('dispose', () => freed++);
  b.dispose(); assert.equal(freed, 1); assert.equal(mesh.parent, null);
});
