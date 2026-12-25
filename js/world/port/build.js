// Builder for steel things: boxes, beams, tubes, panels in one geometry with colour and skin per vertex (materials.js SKIN).
import * as THREE from 'three';
import { SKIN, wordUv } from './materials.js';
import { markUv, markShape } from './brands.js';

const A = new THREE.Vector3(), B = new THREE.Vector3(), D = new THREE.Vector3(), S = new THREE.Vector3(), U = new THREE.Vector3(), N = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);

export class Steel {
  constructor() { this.pos = []; this.nrm = []; this.uv = []; this.col = []; this.skin = []; this.idx = []; }
  /** Four corners in order (counter-clockwise from outside), size in m for the uv, or uv given. */
  quad(a, b, c, d, color, skin = SKIN.paint, uv = null) {
    A.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]); B.set(d[0] - a[0], d[1] - a[1], d[2] - a[2]);
    const w = A.length(), h = B.length(), k = this.pos.length / 3;
    N.crossVectors(A, B).normalize();
    const t = uv ?? [0, 0, w, 0, w, h, 0, h];
    [a, b, c, d].forEach((p, i) => { this.pos.push(p[0], p[1], p[2]); this.nrm.push(N.x, N.y, N.z); this.uv.push(t[i * 2], t[i * 2 + 1]); this.col.push(color[0], color[1], color[2]); this.skin.push(skin); });
    this.idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
    return this;
  }
  /** Box from corner to corner. skins: one skin, or { side, top } . open: leave out the underside. */
  box(x0, y0, z0, x1, y1, z1, color, skin = SKIN.paint, { top = skin === SKIN.windows || skin === SKIN.ribs ? SKIN.paint : skin, open = false } = {}) {
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], color, skin);
    this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], color, skin);
    this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], color, skin);
    this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], color, skin);
    this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], color, top);
    if (!open) this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], color, top);
    return this;
  }
  /** Box around a middle point: w along x, h up from y, d along z. */
  block(x, y, z, w, h, d, color, skin, o) { return this.box(x - w / 2, y, z - d / 2, x + w / 2, y + h, z + d / 2, color, skin, o); }
  /** Beam of section w x h between two points. */
  beam(a, b, w, h, color, skin = SKIN.paint) {
    D.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
    S.crossVectors(Math.abs(D.y) > 0.95 ? Z : UP, D).normalize(); U.crossVectors(D, S);
    const ring = (p) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([s, u]) => [p[0] + (S.x * s * w + U.x * u * h) / 2, p[1] + (S.y * s * w + U.y * u * h) / 2, p[2] + (S.z * s * w + U.z * u * h) / 2]);
    const r = ring(a), q = ring(b);
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; this.quad(r[i], r[j], q[j], q[i], color, skin); }
    this.quad(r[1], r[0], r[3], r[2], color, skin); this.quad(q[0], q[1], q[2], q[3], color, skin);
    return this;
  }
  /** Tube along a line of points. */
  tube(points, r, color, seg = 5, skin = SKIN.paint) {
    const rings = points.map((p, i) => {
      const a = points[Math.max(0, i - 1)], b = points[Math.min(points.length - 1, i + 1)];
      D.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
      S.crossVectors(Math.abs(D.y) > 0.95 ? Z : UP, D).normalize(); U.crossVectors(D, S);
      const k = this.pos.length / 3, rr = Array.isArray(r) ? r[i] : r;
      for (let j = 0; j <= seg; j++) {
        const t = (j / seg) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t), n = [S.x * c + U.x * s, S.y * c + U.y * s, S.z * c + U.z * s];
        this.pos.push(p[0] + n[0] * rr, p[1] + n[1] * rr, p[2] + n[2] * rr); this.nrm.push(...n); this.uv.push(j / seg * 6.28 * rr, i); this.col.push(...color); this.skin.push(skin);
      }
      return k;
    });
    for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < seg; j++) { const a = rings[i] + j, b = rings[i + 1] + j; this.idx.push(a, a + 1, b, a + 1, b + 1, b); }
    return this;
  }
  /** Lattice girder: two chords per side and zigzags, from a to b along z at x; h high. */
  lattice(x, y, z0, z1, h, w, color, step = 4) {
    for (const yy of [y, y + h]) this.beam([x, yy, z0], [x, yy, z1], w, w, color);
    const n = Math.max(1, Math.round(Math.abs(z1 - z0) / step));
    for (let i = 0; i < n; i++) {
      const a = z0 + (z1 - z0) * i / n, b = z0 + (z1 - z0) * (i + 1) / n;
      this.beam([x, i % 2 ? y + h : y, a], [x, i % 2 ? y : y + h, b], w * 0.5, w * 0.5, color);
      this.beam([x, y, b], [x, y + h, b], w * 0.4, w * 0.4, color);
    }
    return this;
  }
  /** Sign with a word of the lettering sheet: middle point, direction of reading, width; height from the word's row. */
  sign(word, x, y, z, right, w, color, h = w * 0.094 * 1.6, from = 0, to = 1) {
    const [u0, v0, u1, v1] = wordUv(word, from, to), [rx, ry, rz] = right, a = w / 2, b = h / 2;
    return this.quad([x - rx * a, y - b - ry * a, z - rz * a], [x + rx * a, y - b + ry * a, z + rz * a], [x + rx * a, y + b + ry * a, z + rz * a], [x - rx * a, y + b - ry * a, z - rz * a], color, SKIN.text, [u0, v0, u1, v0, u1, v1, u0, v1]);
  }
  /** Picture of brands.js: its middle, direction of reading, width; `up` leans it (default straight up). */
  mark(name, x, y, z, right, w, color = [1, 1, 1], { skin = SKIN.mark, up = [0, 1, 0], h = w / markShape(name) } = {}) {
    const [u0, v0, u1, v1] = markUv(name), p = (i, j) => [x + right[0] * i * w / 2 + up[0] * j * h / 2, y + right[1] * i * w / 2 + up[1] * j * h / 2, z + right[2] * i * w / 2 + up[2] * j * h / 2];
    return this.quad(p(-1, -1), p(1, -1), p(1, 1), p(-1, 1), color, skin, [u0, v0, u1, v0, u1, v1, u0, v1]);
  }
  /** Picture of brands.js laid over a curve in n strips and `rows` rows; at(u, v) with u, v 0..1 from its lower left corner. */
  band(name, n, at, color = [1, 1, 1], rows = 1, skin = SKIN.mark) {
    const [u0, v0, u1, v1] = markUv(name);
    for (let k = 0; k < n; k++) { const a = k / n, b = (k + 1) / n, l = u0 + (u1 - u0) * a, r = u0 + (u1 - u0) * b; for (let j = 0; j < rows; j++) { const c = j / rows, d = (j + 1) / rows, lo = v0 + (v1 - v0) * c, hi = v0 + (v1 - v0) * d; this.quad(at(a, c), at(b, c), at(b, d), at(a, d), color, skin, [l, lo, r, lo, r, hi, l, hi]); } }
    return this;
  }
  /** Surface over a grid of points at(i, j) -> [x, y, z], colour per row; smooth normals. */
  sheet(nu, nv, at, colorOf, flip = false, skin = SKIN.paint) {
    const k = this.pos.length / 3, P = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) P.push(at(i, j));
    const g = (i, j) => P[Math.min(nv, Math.max(0, j)) * (nu + 1) + Math.min(nu, Math.max(0, i))];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const l = g(i - 1, j), r = g(i + 1, j), d = g(i, j - 1), t = g(i, j + 1), p = g(i, j), s = flip ? -1 : 1;
      A.set(r[0] - l[0], r[1] - l[1], r[2] - l[2]); B.set(t[0] - d[0], t[1] - d[1], t[2] - d[2]); N.crossVectors(A, B).normalize().multiplyScalar(s);
      this.pos.push(...p); this.nrm.push(N.x, N.y, N.z); this.uv.push(p[0], p[1]); this.col.push(...colorOf(i, j)); this.skin.push(skin);
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = k + j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1; if (flip) this.idx.push(a, c, b, b, c, d); else this.idx.push(a, b, c, b, d, c); }
    return this;
  }
  /** Everything fn adds stands at x, y, z, turned by yaw around y. */
  place(x, y, z, yaw, fn) {
    const k = this.pos.length, c = Math.cos(yaw), n = Math.sin(yaw), { pos, nrm } = this;
    fn(this);
    for (let i = k; i < pos.length; i += 3) {
      const px = pos[i], pz = pos[i + 2], nx = nrm[i], nz = nrm[i + 2];
      pos[i] = x + px * c + pz * n; pos[i + 1] += y; pos[i + 2] = z - px * n + pz * c; nrm[i] = nx * c + nz * n; nrm[i + 2] = -nx * n + nz * c;
    }
    return this;
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    for (const [name, list, n] of [['position', this.pos, 3], ['normal', this.nrm, 3], ['uv', this.uv, 2], ['color', this.col, 3], ['aSkin', this.skin, 1]]) g.setAttribute(name, new THREE.Float32BufferAttribute(list, n));
    g.setIndex(this.idx); g.computeBoundingSphere();
    return g;
  }
}
