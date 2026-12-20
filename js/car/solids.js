// Two ways to make a solid from a formula, shared by the body parts and the cabin.
import * as THREE from 'three';
import { Bucket } from './shell.js';

/** Grid of cols × rows vertices from f(u, v) → [x, y, z, nx, ny, nz]; faces turned toward the given normal in the middle. */
export function proGrid(cols, rows, f) {
  const b = new Bucket();
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) { const u = i / (cols - 1), v = j / (rows - 1); b.vert(...f(u, v), u, v); }
  const p = (k) => new THREE.Vector3(b.p[k * 3], b.p[k * 3 + 1], b.p[k * 3 + 2]), m = ((cols - 1) >> 1) * rows + ((rows - 1) >> 1), o = p(m);
  const out = p(m + rows).sub(o).cross(p(m + rows + 1).sub(o)).dot(new THREE.Vector3(b.n[m * 3], b.n[m * 3 + 1], b.n[m * 3 + 2])) > 0;
  for (let i = 0; i < cols - 1; i++) {
    for (let j = 0; j < rows - 1; j++) { const a = i * rows + j, c = a + rows; if (out) b.quad(a, c, c + 1, a + 1); else b.quad(a, a + 1, c + 1, c); }
  }
  return b.build();
}

/**
 * Closed convex section swept along a path and capped: at(i, j) → [x, y, z] for step i < n and corner j < m.
 * Normals are smooth; repeat a corner to keep that edge sharp.
 */
export function proSweep(n, m, at) {
  const P = [], I = [], V = (k) => new THREE.Vector3(P[k * 3], P[k * 3 + 1], P[k * 3 + 2]);
  const ring = (i) => { const c = new THREE.Vector3(); for (let j = 0; j < m; j++) c.add(new THREE.Vector3(...at(i, j))); return c.divideScalar(m); };
  const tri = (a, b, c, ref) => { const o = V(a), q = V(b).sub(o).cross(V(c).sub(o)); I.push(...(q.dot(ref) >= 0 ? [a, b, c] : [a, c, b])); };
  for (let i = 0; i < n; i++) for (let j = 0; j <= m; j++) P.push(...at(i, j % m));
  for (let i = 0; i < n - 1; i++) {
    const c = ring(i);
    for (let j = 0; j < m; j++) {
      const a = i * (m + 1) + j, b = a + m + 1, ref = V(a).sub(c);
      tri(a, b, b + 1, ref); tri(a, b + 1, a + 1, ref);
    }
  }
  for (const i of [0, n - 1]) {
    const c = ring(i), ref = c.clone().sub(ring(i ? n - 2 : 1)), base = P.length / 3;
    P.push(c.x, c.y, c.z);
    for (let j = 0; j < m; j++) P.push(...at(i, j));
    for (let j = 0; j < m; j++) tri(base, base + 1 + j, base + 1 + (j + 1) % m, ref);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setIndex(I);
  g.computeVertexNormals();
  return g;
}

/**
 * Closed tube through any rings, hollow ones too: at(i, j) → [x, y, z] for step i < n and corner j < m, capped at both
 * ends. Triangles follow the rings and are turned outwards by the volume they enclose.
 */
export function loftRings(n, m, at) {
  const P = [], I = [];
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) P.push(...at(i, j));
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < m; j++) { const a = i * m + j, b = i * m + (j + 1) % m; I.push(a, b, b + m, a, b + m, a + m); }
  for (const i of [0, n - 1]) {
    const c = P.length / 3, sum = [0, 0, 0];
    for (let j = 0; j < m; j++) for (let k = 0; k < 3; k++) sum[k] += P[(i * m + j) * 3 + k] / m;
    P.push(...sum);
    for (let j = 0; j < m; j++) { const a = i * m + j, b = i * m + (j + 1) % m; I.push(...(i ? [c, a, b] : [c, b, a])); }
  }
  let volume = 0;
  const v = (k) => new THREE.Vector3(P[k * 3] - P[0], P[k * 3 + 1] - P[1], P[k * 3 + 2] - P[2]);
  for (let t = 0; t < I.length; t += 3) volume += v(I[t]).dot(v(I[t + 1]).cross(v(I[t + 2])));
  if (volume < 0) for (let t = 0; t < I.length; t += 3) [I[t + 1], I[t + 2]] = [I[t + 2], I[t + 1]];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setIndex(I);
  g.computeVertexNormals();
  return g;
}
