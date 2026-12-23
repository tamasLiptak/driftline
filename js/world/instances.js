// Instanced scenery split into spatial cells so off-screen parts are culled.
import * as THREE from 'three';

const CELL = 110;

/**
 * @param {THREE.Group} parent
 * @param {{geometry, material, far?: BufferGeometry, farAt?: number}[]} parts drawn with the same transforms; `far` replaces
 *   the geometry of distant cells once update(focus) is called
 * @param {{m: THREE.Matrix4, color?: THREE.Color}[]} items
 * @param {{cast?: boolean, receive?: boolean, cell?: number, hideAt?: number}} [opts] hideAt: cells farther
 *   away than this (m, beyond the fog) are not drawn at all
 */
export function scatter(parent, parts, items, { cast = true, receive = true, cell = CELL, hideAt = Infinity } = {}) {
  const cells = new Map();
  for (const it of items) {
    const key = `${Math.floor(it.m.elements[12] / cell)},${Math.floor(it.m.elements[14] / cell)}`;
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push(it);
  }
  const meshes = [], lod = [], hide = [];
  for (const list of cells.values()) {
    for (const part of parts) {
      const mesh = new THREE.InstancedMesh(part.geometry, part.material, list.length);
      list.forEach((it, i) => {
        mesh.setMatrixAt(i, it.m);
        if (it.color && part.tint !== false) mesh.setColorAt(i, it.color);
      });
      mesh.castShadow = cast && part.cast !== false;
      mesh.receiveShadow = receive;
      mesh.renderOrder = part.order ?? -2;
      mesh.computeBoundingSphere();
      parent.add(mesh);
      meshes.push(mesh);
      if (hideAt < Infinity) hide.push({ mesh, c: mesh.boundingSphere.center, r: mesh.boundingSphere.radius });
      if (part.far) lod.push({ mesh, at: part.farAt ?? 45, near: part.geometry, far: part.far, c: mesh.boundingSphere.center, r: mesh.boundingSphere.radius });
    }
  }
  return {
    // Runs every frame for every cell: plain loops and Math.sqrt (Math.hypot boxes its result on the heap).
    update(focus) {
      const fx = focus.x, fz = focus.z;
      for (let i = 0; i < lod.length; i++) {
        const l = lod[i], dx = l.c.x - fx, dz = l.c.z - fz;
        const d = Math.sqrt(dx * dx + dz * dz) - l.r;
        // A little hysteresis, so cells do not flicker at the border.
        if (d < l.at) l.mesh.geometry = l.near; else if (d > l.at + 7) l.mesh.geometry = l.far;
      }
      for (let i = 0; i < hide.length; i++) {
        const h = hide[i], dx = h.c.x - fx, dz = h.c.z - fz;
        h.mesh.visible = Math.sqrt(dx * dx + dz * dz) - h.r < hideAt;
      }
    },
    dispose() { for (const m of meshes) { m.removeFromParent(); m.dispose(); } },
  };
}

/** Merge geometries that all have position, normal and uv. Inputs are disposed. */
export function merge(list) {
  let nv = 0, ni = 0;
  for (const g of list) { nv += g.attributes.position.count; ni += g.index ? g.index.count : g.attributes.position.count; }
  const pos = new Float32Array(nv * 3), nrm = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), idx = new Uint32Array(ni);
  let v = 0, k = 0;
  for (const g of list) {
    const c = g.attributes.position.count;
    pos.set(g.attributes.position.array, v * 3);
    nrm.set(g.attributes.normal.array, v * 3);
    if (g.attributes.uv) uv.set(g.attributes.uv.array, v * 2);
    if (g.index) for (let i = 0; i < g.index.count; i++) idx[k++] = g.index.getX(i) + v;
    else for (let i = 0; i < c; i++) idx[k++] = v + i;
    v += c;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  return out;
}

/** Closed 2D profile (x, y) extruded along z from 0 to 1, with crisp edges between profile segments. */
export function extrudeProfile(profile, caps = true) {
  const pos = [], nrm = [], uv = [], idx = [];
  const n = profile.length;
  let run = 0;
  for (let i = 0; i < n; i++) {
    const [x1, y1] = profile[i], [x2, y2] = profile[(i + 1) % n];
    const l = Math.hypot(x2 - x1, y2 - y1), nx = (y2 - y1) / l, ny = -(x2 - x1) / l;
    const v = pos.length / 3;
    pos.push(x1, y1, 0, x2, y2, 0, x1, y1, 1, x2, y2, 1);
    for (let k = 0; k < 4; k++) nrm.push(nx, ny, 0);
    uv.push(0, run, 0, run + l, 1, run, 1, run + l);
    run += l;
    idx.push(v, v + 1, v + 2, v + 2, v + 1, v + 3);
  }
  if (caps) {
    const tri = THREE.ShapeUtils.triangulateShape(profile.map(([x, y]) => new THREE.Vector2(x, y)), []);
    for (const z of [0, 1]) {
      const v = pos.length / 3;
      for (const [x, y] of profile) { pos.push(x, y, z); nrm.push(0, 0, z ? 1 : -1); uv.push(x, y); }
      for (const [a, b, c] of tri) { if (z) idx.push(v + a, v + b, v + c); else idx.push(v + a, v + c, v + b); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

/**
 * Bake many small static pieces into one mesh per spatial cell: one draw call per cell instead of one per
 * piece type. Pieces keep their own colour as a vertex colour (the material needs `vertexColors`).
 * @param {THREE.Group} parent
 * @param {THREE.Material} material
 * @param {{geometry: THREE.BufferGeometry, m: THREE.Matrix4, color?: THREE.Color}[]} pieces geometries need
 *   position, normal and uv (`aTree` is copied as well if they have it); they are not disposed here (they are usually shared)
 * @param {{cell?: number, hideAt?: number, order?: number}} [opts]
 */
export function bakeCells(parent, material, pieces, { cell = CELL, hideAt = Infinity, order = -2 } = {}) {
  const cells = new Map();
  for (const p of pieces) {
    const key = `${Math.floor(p.m.elements[12] / cell)},${Math.floor(p.m.elements[14] / cell)}`;
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push(p);
  }
  const meshes = [], nm = new THREE.Matrix3(), v = new THREE.Vector3();
  for (const list of cells.values()) {
    let nv = 0, ni = 0;
    for (const p of list) { const c = p.geometry.attributes.position.count; nv += c; ni += p.geometry.index ? p.geometry.index.count : c; }
    const pos = new Float32Array(nv * 3), nrm = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), col = new Float32Array(nv * 3);
    const tree = list[0].geometry.attributes.aTree ? new Float32Array(nv * 3) : null;
    const idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
    let o = 0, k = 0;
    for (const p of list) {
      const g = p.geometry, P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, c = P.count;
      nm.getNormalMatrix(p.m);
      const r = p.color?.r ?? 1, gg = p.color?.g ?? 1, b = p.color?.b ?? 1;
      for (let i = 0; i < c; i++) {
        v.fromBufferAttribute(P, i).applyMatrix4(p.m);
        pos[(o + i) * 3] = v.x; pos[(o + i) * 3 + 1] = v.y; pos[(o + i) * 3 + 2] = v.z;
        v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize();
        nrm[(o + i) * 3] = v.x; nrm[(o + i) * 3 + 1] = v.y; nrm[(o + i) * 3 + 2] = v.z;
        if (U) { uv[(o + i) * 2] = U.getX(i); uv[(o + i) * 2 + 1] = U.getY(i); }
        col[(o + i) * 3] = r; col[(o + i) * 3 + 1] = gg; col[(o + i) * 3 + 2] = b;
      }
      if (tree) tree.set(g.attributes.aTree.array, o * 3);
      if (g.index) for (let i = 0; i < g.index.count; i++) idx[k++] = g.index.getX(i) + o;
      else for (let i = 0; i < c; i++) idx[k++] = o + i;
      o += c;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    if (tree) geo.setAttribute('aTree', new THREE.BufferAttribute(tree, 3));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, material);
    mesh.renderOrder = order;
    mesh.matrixAutoUpdate = false;
    parent.add(mesh);
    meshes.push(mesh);
  }
  return {
    meshes,
    update(focus) {
      if (hideAt === Infinity) return;
      for (const m of meshes) {
        const s = m.geometry.boundingSphere;
        m.visible = Math.hypot(s.center.x - focus.x, s.center.z - focus.z) - s.radius < hideAt;
      }
    },
    dispose() { for (const m of meshes) { m.removeFromParent(); m.geometry.dispose(); } },
  };
}
