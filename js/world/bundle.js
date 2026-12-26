// Many still meshes with the same material drawn as one: three.js sets up the material once and the pieces in view go to the graphics
// card in one call (WEBGL_multi_draw), instead of one full set-up per piece. The picture stays the same: pieces are still left out one by
// one when they are out of view or hidden (`visible` of the mesh they came from), and drawn from near to far. Used by world.js.
import * as THREE from 'three';

const IDENTITY = new THREE.Matrix4(), frustum = new THREE.Frustum(), view = new THREE.Matrix4(), eye = new THREE.Vector3();
const own = (o, name) => Object.hasOwn(o, name);

/** Can this mesh go into a bundle? It must stand still in world space and need nothing of its own while it is drawn. */
function still(o) {
  const g = o.geometry, m = o.material;
  return o.isMesh && !o.isInstancedMesh && !o.isSkinnedMesh && !o.isBatchedMesh && !o.children.length && !Array.isArray(m) && !m.transparent && !m.wireframe && !o.customDepthMaterial && o.frustumCulled
    && !own(o, 'onBeforeRender') && !own(o, 'onAfterRender') && !own(o, 'onBeforeShadow') && !Object.keys(o.userData).length && !Object.keys(g.userData).length && !Object.keys(g.morphAttributes).length
    && g.drawRange.start === 0 && g.drawRange.count === Infinity && o.matrixWorld.equals(IDENTITY) && Object.values(g.attributes).every((a) => !a.isInterleavedBufferAttribute && !a.isInstancedBufferAttribute);
}

const keyOf = (o) => [o.parent.id, o.material.id, o.castShadow, o.receiveShadow, o.renderOrder, o.layers.mask,
  ...Object.entries(o.geometry.attributes).map(([n, a]) => `${n}:${a.itemSize}:${a.normalized}:${a.array.constructor.name}`).sort()].join('|');

/** The geometries one behind the other, all with an index. Frees the data of the parts, their bounds stay. */
function join(list) {
  const first = list[0].geometry, out = new THREE.BufferGeometry(), size = (g) => g.attributes.position.count, points = list.reduce((s, o) => s + size(o.geometry), 0);
  const starts = [], counts = []; let indices = 0;
  for (const { geometry: g } of list) { starts.push(indices); counts.push(g.index?.count ?? size(g)); indices += counts.at(-1); }
  for (const [name, a] of Object.entries(first.attributes)) {
    const array = new a.array.constructor(points * a.itemSize); let at = 0;
    for (const { geometry: g } of list) { const b = g.attributes[name]; array.set(b.array.subarray(0, b.count * b.itemSize), at); at += size(g) * a.itemSize; }
    out.setAttribute(name, new THREE.BufferAttribute(array, a.itemSize, a.normalized));
  }
  const index = new Uint32Array(indices); let base = 0, at = 0;
  for (const { geometry: g } of list) {
    const ix = g.index?.array, n = g.index?.count ?? size(g);
    for (let i = 0; i < n; i++) index[at + i] = base + (ix ? ix[i] : i);
    at += n; base += size(g);
  }
  out.setIndex(new THREE.BufferAttribute(index, 1));
  for (const { geometry: g } of list) { if (!g.boundingSphere) g.computeBoundingSphere(); g.dispose(); g.index = null; for (const name of Object.keys(g.attributes)) g.deleteAttribute(name); }
  return { geometry: out, starts, counts };
}

function bundle(list) {
  const { parent, material, castShadow, receiveShadow, renderOrder, layers } = list[0], { geometry, starts, counts } = join(list), n = list.length;
  const mesh = new THREE.Mesh(geometry, material), balls = list.map((o) => o.geometry.boundingSphere), far = new Float32Array(n), order = [], first = new Int32Array(n), many = new Int32Array(n);
  Object.assign(mesh, { name: `${n} pieces`, castShadow, receiveShadow, renderOrder, frustumCulled: false, matrixAutoUpdate: false }); mesh.layers.mask = layers.mask; // culls by itself
  let ext;
  const near = (a, b) => far[a] - far[b];
  /** The first piece in view goes the way of three.js, which also sets up everything; the others follow in after(). */
  const before = (camera) => {
    frustum.setFromProjectionMatrix(view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)); eye.setFromMatrixPosition(camera.matrixWorld); order.length = 0;
    for (let i = 0; i < n; i++) if (list[i].visible && frustum.intersectsSphere(balls[i])) { far[i] = eye.distanceTo(balls[i].center) - balls[i].radius; order.push(i); }
    order.sort(near);
    if (order.length) geometry.setDrawRange(starts[order[0]], counts[order[0]]); else geometry.setDrawRange(1, -1); // three.js leaves out a draw of less than nothing
  };
  const after = (renderer) => {
    const more = order.length - 1;
    if (more > 0) {
      const gl = renderer.getContext(); let sum = 0;
      for (let k = 0; k < more; k++) { const i = order[k + 1]; first[k] = starts[i] * 4; many[k] = counts[i]; sum += counts[i]; }
      ext ??= renderer.extensions.get('WEBGL_multi_draw') ?? false;
      if (ext) ext.multiDrawElementsWEBGL(gl.TRIANGLES, many, 0, gl.UNSIGNED_INT, first, 0, more); else for (let k = 0; k < more; k++) gl.drawElements(gl.TRIANGLES, many[k], gl.UNSIGNED_INT, first[k]);
      renderer.info.update(sum, gl.TRIANGLES, 1);
    }
    geometry.setDrawRange(0, Infinity);
  };
  mesh.onBeforeRender = (r, scene, camera) => before(camera); mesh.onAfterRender = after;
  mesh.onBeforeShadow = (r, o, camera, shadowCamera) => before(shadowCamera); mesh.onAfterShadow = after;
  for (const o of list) o.removeFromParent();
  parent.add(mesh);
  return { mesh, list };
}

/**
 * Bundle the still meshes under `roots`, per parent and material. The meshes leave the scene, but whoever holds one still shows and hides
 * its piece with `visible`. Their world matrices must be up to date, and what is going to move must already stand in its place.
 * @param {THREE.Object3D[]} roots
 * @returns {{ bundles: { mesh: THREE.Mesh, list: THREE.Mesh[] }[], dispose(): void }}
 */
export function bundleStill(roots) {
  const sets = new Map();
  for (const root of roots) root.traverse((o) => { if (o.isMesh && o.parent && still(o)) { const k = keyOf(o); if (sets.has(k)) sets.get(k).push(o); else sets.set(k, [o]); } });
  const bundles = [...sets.values()].filter((l) => l.length > 2).map(bundle);
  return { bundles, dispose() { for (const { mesh } of bundles) { mesh.removeFromParent(); mesh.geometry.dispose(); } } };
}
