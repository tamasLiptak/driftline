// Draws thousands of trees: each tree picks its own detail by distance. One instanced mesh per shape and detail, refilled
// when the car has moved a few metres; nothing is allocated while driving.
import * as THREE from 'three';
import { SPECIES, SHAPES, DETAILS, growTree } from './trees.js';
import { foliageMaterial } from './foliage.js';
import { castPart } from './sunShadow.js';

const KEEP = 5; // m a tree stays in its detail beyond the limit, so nothing flickers at the border
const MOVE = 3; // m the focus moves before the trees are sorted again

/**
 * Detail index for a distance; at.length means not drawn.
 * @param {number} d metres
 * @param {number[]} at outer limit of every detail
 * @param {number} was the detail it had, -1 for none
 */
export function detailAt(d, at, was) {
  if (was >= 0 && was < at.length && d < at[was] + KEEP && (was === 0 || d > at[was - 1])) return was;
  for (let i = 0; i < at.length; i++) if (d < at[i]) return i;
  return at.length;
}

const LOOK = {
  cedar: { bark: 'cedarBark', leaf: [1.2, 1.2, 1.05], through: 0.4 },
  broadleaf: { bark: 'bark', leaf: [0.8, 0.86, 0.72], through: 0.5 },
  maple: { bark: 'bark', leaf: [0.85, 1.0, 0.95], through: 0.6 },
  cherry: { bark: 'bark', wood: [0.5, 0.42, 0.4], leaf: [1, 0.96, 0.97], through: 0.55 },
  bamboo: { bark: 'bamboo', leaf: [0.98, 1.0, 0.85], through: 0.8 },
  fir: { bark: 'bark', wood: [0.62, 0.52, 0.45], leaf: [0.92, 1.0, 0.86], through: 0.3, atlas: 'conifers' },
  pine: { bark: 'cedarBark', leaf: [0.95, 1.0, 0.85], through: 0.35, atlas: 'conifers' },
};

/**
 * @param {THREE.Object3D} parent
 * @param {{ species: string, shape: number, x: number, y: number, z: number, yaw: number, scale: number, tall?: number,
 *   tone?: [number, number, number] }[]} trees
 * @param {{ at: number[], cast?: boolean, beam?: boolean }} o at: outer limit in m of near, mid, far and dot;
 *   dress: last change to the material of a species;
 *   cast: near trees throw a shadow in the sun; beam: near and mid ones do in the headlights
 */
export function createTreeField(parent, trees, { at, cast = false, beam = false, dress = (m) => m }) {
  const n = trees.length, group = new THREE.Group();
  group.name = 'trees';
  const x = new Float32Array(n), z = new Float32Array(n), detail = new Int8Array(n).fill(-1), shapeOf = new Uint8Array(n);
  const matrices = new Float32Array(n * 16), colors = new Float32Array(n * 3);
  const shapes = SPECIES.flatMap((species) => SHAPES[species].map((_, shape) => ({ species, shape, count: 0 })));
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(), s = new THREE.Vector3();
  trees.forEach((t, i) => {
    x[i] = t.x; z[i] = t.z;
    const k = shapes.findIndex((o) => o.species === t.species && o.shape === t.shape);
    if (k < 0) throw new Error(`no tree ${t.species} ${t.shape}`);
    shapeOf[i] = k; shapes[k].count++;
    m.compose(p.set(t.x, t.y, t.z), q.setFromAxisAngle(up, t.yaw), s.set(t.scale, t.scale * (t.tall ?? 1), t.scale)).toArray(matrices, i * 16);
    colors.set(t.tone ?? [1, 1, 1], i * 3);
  });
  const materials = new Map(), meshes = [], slots = [];
  for (const o of shapes) {
    if (!o.count) { slots.push(null); continue; }
    if (!materials.has(o.species)) materials.set(o.species, dress(foliageMaterial(LOOK[o.species])));
    slots.push(DETAILS.map((name, k) => {
      const mesh = new THREE.InstancedMesh(growTree(o.species, o.shape, name).geometry, materials.get(o.species), o.count);
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(o.count * 3), 3);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      if ((cast && k === 0) || (beam && k < 2)) castPart(mesh, { sun: cast && k === 0, count: mesh.geometry.userData.shadowCount });
      mesh.renderOrder = k; // near ones first: they hide the rest
      mesh.count = 0; mesh.visible = false;
      group.add(mesh); meshes.push(mesh);
      return mesh;
    }));
  }
  parent.add(group);
  let lastX = Infinity, lastZ = Infinity;
  const fill = (attr, from, size, i, k) => { const a = attr.array; for (let c = 0; c < size; c++) a[k * size + c] = from[i * size + c]; };
  return {
    count: n,
    meshes,
    /** m around the focus within which trees throw a shadow into the moving map (0: none do). */
    shadowReach: cast ? at[0] : 0,
    /** Every tree at once in a coarse detail, for a drawing that does not follow the car (sunShadow.js). The caller disposes the meshes. */
    casters(name = 'mid') {
      const out = [], next = shapes.map((o) => (o.count ? new THREE.InstancedMesh(growTree(o.species, o.shape, name).geometry, materials.get(o.species), o.count) : null));

      const used = new Uint32Array(shapes.length);
      for (let i = 0; i < n; i++) fill(next[shapeOf[i]].instanceMatrix, matrices, 16, i, used[shapeOf[i]]++);
      for (const mesh of next) if (mesh) out.push(mesh);
      return out;
    },
    update(focus) {
      const mx = focus.x - lastX, mz = focus.z - lastZ;
      if (mx * mx + mz * mz < MOVE * MOVE) return;
      lastX = focus.x; lastZ = focus.z;
      for (let i = 0; i < meshes.length; i++) meshes[i].count = 0;
      for (let i = 0; i < n; i++) {
        const dx = x[i] - lastX, dz = z[i] - lastZ, d = detailAt(Math.sqrt(dx * dx + dz * dz), at, detail[i]);
        detail[i] = d;
        if (d >= at.length) continue;
        const mesh = slots[shapeOf[i]][d], k = mesh.count++;
        fill(mesh.instanceMatrix, matrices, 16, i, k);
        fill(mesh.instanceColor, colors, 3, i, k);
      }
      for (let i = 0; i < meshes.length; i++) {
        const mesh = meshes[i], c = mesh.count;
        mesh.visible = c > 0;
        if (!c) continue;
        mesh.instanceMatrix.clearUpdateRanges(); mesh.instanceMatrix.addUpdateRange(0, c * 16); mesh.instanceMatrix.needsUpdate = true;
        mesh.instanceColor.clearUpdateRanges(); mesh.instanceColor.addUpdateRange(0, c * 3); mesh.instanceColor.needsUpdate = true;
      }
    },
    /** The shapes stay cached (trees.js); this frees their GPU copies, buffers and materials. */
    dispose() {
      group.removeFromParent();
      for (const mesh of meshes) { mesh.geometry.dispose(); mesh.dispose(); }
      for (const mat of materials.values()) mat.dispose();
    },
  };
}
