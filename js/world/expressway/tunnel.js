// The tunnels of the expressway: two tubes side by side with tiled walls, lamps, fans and signs, the portals, and the hill above.
// Everything is written in the frame of the road (left, up, along), the same one tubeLight.js lights it in.
import * as THREE from 'three';
import { matteMaterial } from '../matte.js';
import { barrierMaterial } from './surfaces.js';
import { noise2 } from '../noise.js';
import { OTHER_SIDE } from './oncoming.js';
import { inTubes, LAMP, lampColor } from './tubeLight.js';

const WALL = 9.95;               // m from the centre line of a tube to its wall
const ROW = 4, PIECE = 100;      // m between two rows of corners, and per drawn piece
const TILE = 3.05;               // m up to which the walls are tiled
/** What a corner looks like: colour and a number. Below 10: 0 concrete, 1 tiles, 2 ceiling; from 10 on it glows, by what is above 10. */
const CONCRETE = [0.3, 0.29, 0.27, 0], PANEL = [0.5, 0.49, 0.45, 1], CEILING = [0.15, 0.147, 0.14, 2], METAL = [0.24, 0.25, 0.26, 0], DARK = [0.05, 0.05, 0.055, 0];

/**
 * Cross-section of a tube from the foot of the left wall over the ceiling to the foot of the right one.
 * @param {'arch'|'box'} shape
 * @param {number} left m from the centre line to the barrier on the left @param {number} right
 * @returns {{ x, y, nx, ny, x2, y2, nx2, ny2, look }[]} pieces, normals point into the tube
 */
export function section(shape, left, right) {
  const out = [], flat = (x, y, x2, y2, look) => {
    const l = Math.hypot(x2 - x, y2 - y), nx = (y - y2) / l, ny = (x2 - x) / l, s = nx * -x + ny * (2.5 - y) < 0 ? -1 : 1;
    out.push({ x, y, x2, y2, nx: nx * s, ny: ny * s, nx2: nx * s, ny2: ny * s, look });
  };
  const side = (s, edge) => { // barrier, walkway, wall: from below
    const at = (d) => s * Math.min(edge + d, WALL - 0.02);
    return [[at(-0.31), -0.35], [at(-0.31), 0.1], [at(-0.17), 0.38], [at(-0.12), 1.0], [s * WALL, 1.02], [s * WALL, TILE], [s * WALL, shape === 'arch' ? 3.3 : 5.1]];
  };
  const LOOKS = [CONCRETE, CONCRETE, CONCRETE, CONCRETE, PANEL, CEILING];
  const l = side(1, left), r = side(-1, right);
  for (let i = 0; i < 6; i++) flat(...l[i], ...l[i + 1], LOOKS[i]);
  if (shape === 'arch') {
    const N = 14, H = 3.5, p = (k) => { const a = Math.PI * k / N, x = Math.cos(a) * WALL, y = 3.3 + Math.sin(a) * H, nx = -Math.cos(a) / WALL, ny = -Math.sin(a) / H, n = Math.hypot(nx, ny); return [x, y, nx / n, ny / n]; };
    for (let k = 0; k < N; k++) { const [x, y, nx, ny] = p(k), [x2, y2, nx2, ny2] = p(k + 1); out.push({ x, y, nx, ny, x2, y2, nx2, ny2, look: CEILING }); }
  } else {
    flat(WALL, 5.1, WALL - 1, 6.3, CEILING); flat(WALL - 1, 6.3, 1 - WALL, 6.3, CEILING); flat(1 - WALL, 6.3, -WALL, 5.1, CEILING);
  }
  for (let i = 5; i >= 0; i--) flat(...r[i + 1], ...r[i], LOOKS[i]);
  return out;
}

/** Collects quads in the frame of the road and turns them into one geometry. */
class Tube {
  constructor(track, side = 0) { this.track = track; this.side = side; this.pos = []; this.nor = []; this.at = []; this.way = []; this.look = []; this.idx = []; this.memo = new Map(); }
  frame(d) {
    let p = this.memo.get(d);
    if (!p) this.memo.set(d, p = this.track.pointAt(d, {}));
    return p;
  }
  corner([x, y, d], [nx, ny, nd], look) {
    const p = this.frame(d), lat = x + this.side;
    this.pos.push(p.x + p.nx * lat, p.y + y, p.z + p.nz * lat);
    this.nor.push(p.nx * nx + p.tx * nd, ny, p.nz * nx + p.tz * nd);
    this.at.push(x, y, d); this.way.push(p.tx, p.tz); this.look.push(...look);
    return this.pos.length / 3 - 1;
  }
  /** Four corners in turn; the side they are seen from is that of the first normal. */
  quad(a, b, c, e, look, na, nb = na, nc = nb, ne = na) {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [e[0] - a[0], e[1] - a[1], e[2] - a[2]];
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    if (!na) { const l = Math.hypot(...n) || 1; na = nb = nc = ne = n.map((v) => v / l); }
    const i = [this.corner(a, na, look), this.corner(b, nb, look), this.corner(c, nc, look), this.corner(e, ne, look)];
    if (n[0] * na[0] + n[1] * na[1] + n[2] * na[2] >= 0) this.idx.push(i[0], i[1], i[2], i[0], i[2], i[3]);
    else this.idx.push(i[0], i[2], i[1], i[0], i[3], i[2]);
  }
  box(x0, y0, d0, x1, y1, d1, look, under = look) {
    this.quad([x0, y0, d0], [x1, y0, d0], [x1, y0, d1], [x0, y0, d1], under, [0, -1, 0]);
    this.quad([x0, y1, d0], [x1, y1, d0], [x1, y1, d1], [x0, y1, d1], look, [0, 1, 0]);
    this.quad([x0, y0, d0], [x0, y1, d0], [x0, y1, d1], [x0, y0, d1], look, [-1, 0, 0]);
    this.quad([x1, y0, d0], [x1, y1, d0], [x1, y1, d1], [x1, y0, d1], look, [1, 0, 0]);
    this.quad([x0, y0, d0], [x1, y0, d0], [x1, y1, d0], [x0, y1, d0], look, [0, 0, -1]);
    this.quad([x0, y0, d1], [x1, y0, d1], [x1, y1, d1], [x0, y1, d1], look, [0, 0, 1]);
  }
  /** Fan under the ceiling: a pipe along the road. */
  pipe(x, y, r, d0, d1, look) {
    const N = 12;
    for (let k = 0; k < N; k++) {
      const a = k / N * 6.2832, b = (k + 1) / N * 6.2832, p = [Math.cos(a), Math.sin(a)], q = [Math.cos(b), Math.sin(b)];
      this.quad([x + p[0] * r, y + p[1] * r, d0], [x + q[0] * r, y + q[1] * r, d0], [x + q[0] * r, y + q[1] * r, d1], [x + p[0] * r, y + p[1] * r, d1], look, [...p, 0], [...q, 0], [...q, 0], [...p, 0]);
      for (const [d, s] of [[d0, -1], [d1, 1]]) this.quad([x, y, d - s * 0.25], [x + p[0] * r, y + p[1] * r, d], [x + q[0] * r, y + q[1] * r, d], [x, y, d - s * 0.25], DARK, [0, 0, s]);
    }
  }
  geometry() {
    const g = new THREE.BufferGeometry(), set = (name, list, n) => g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(list), n));
    set('position', this.pos, 3); set('normal', this.nor, 3); set('aAt', this.at, 3); set('aWay', this.way, 2); set('aLook', this.look, 4);
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}

/** Tiles, joints, dirt and lamps. */
function tubeMaterial(uniforms, noise) {
  const m = matteMaterial({}, (s) => {
    s.uniforms.uDirt = { value: noise };
    s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      vec2 wallAt = vec2(vTubeAt.z, vTubeAt.y);
      vec4 dirt = texture2D(uDirt, vec2(vTubeAt.z * 0.021, vTubeAt.y * 0.05 + vTubeAt.x * 0.013)), fine = texture2D(uDirt, vec2(vTubeAt.z * 0.17, vTubeAt.y * 0.21 + vTubeAt.x * 0.09));
      diffuseColor.rgb = vLook.rgb;
      tGloss = 0.05;
      if (vLook.a > 0.5 && vLook.a < 1.5) {
        // Enamelled panels with joints; traffic has thrown dirt on them from below.
        float shade = texture2D(uDirt, floor(vec2(vTubeAt.z / 1.6, vTubeAt.y / 1.02)) * 0.137).r;
        diffuseColor.rgb *= 0.9 + 0.16 * shade;
        float grime = smoothstep(2.6, 0.9, vTubeAt.y) * (0.25 + 0.75 * dirt.g) + 0.3 * smoothstep(0.55, 0.8, dirt.r);
        diffuseColor.rgb *= mix(vec3(1.0), vec3(0.42, 0.39, 0.35), clamp(grime, 0.0, 1.0));
        float joint = max(line(fract(vTubeAt.z / 1.6) * 1.6, 0.012, 1.6), line(fract((vTubeAt.y - 1.0) / 1.02) * 1.02, 0.01, 1.02));
        diffuseColor.rgb *= 1.0 - 0.6 * joint;
        tGloss = 1.5 * (1.0 - 0.75 * clamp(grime, 0.0, 1.0)) * (1.0 - joint);
      } else if (vLook.a < 10.0) {
        diffuseColor.rgb *= 0.62 + 0.45 * dirt.r + 0.22 * (fine.g - 0.5);
        if (vLook.a > 1.5) diffuseColor.rgb *= (1.0 - 0.55 * line(fract(vTubeAt.z / 12.0) * 12.0, 0.03, 12.0)) * (0.8 + 0.35 * smoothstep(0.35, 0.7, fine.r));
      } else diffuseColor.rgb = vec3(0.02);`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nif (vLook.a > 10.0) totalEmissiveRadiance += vLook.rgb * (vLook.a - 10.0);');
  }, 'tube');
  return inTubes(m, uniforms, {
    key: 'wall', rough: '0.1', at: 'vec3 tAt = vTubeAt; vec2 tWay = vTubeWay;',
    vertexHead: 'attribute vec3 aAt; attribute vec2 aWay; attribute vec4 aLook; varying vec3 vTubeAt; varying vec2 vTubeWay; varying vec4 vLook;',
    vertex: 'vTubeAt = aAt; vTubeWay = aWay; vLook = aLook;',
    head: /* glsl */`uniform sampler2D uDirt; varying vec3 vTubeAt; varying vec2 vTubeWay; varying vec4 vLook; float tGloss = 0.0;
      // Joint of half width w at the seam of a repeat of length l, gone before it is thinner than a pixel.
      float line(float x, float w, float l) { float d = min(x, l - x), aa = max(fwidth(d), 1e-4); return (1.0 - smoothstep(w, w + aa, d)) * min(1.0, 1.6 * w / aa) * step(aa, l * 0.4); }`,
  });
}

/** Signs that glow by themselves: the way out, drawn once into one picture. */
function signs() {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#04a35a'; g.fillRect(0, 0, 512, 256);
  g.strokeStyle = g.fillStyle = '#f2fff6'; g.lineWidth = 8; g.strokeRect(12, 12, 488, 232);
  // A walker through a door, and an arrow both ways.
  g.fillRect(212, 48, 88, 150); g.fillStyle = '#04a35a'; g.beginPath(); g.arc(262, 78, 13, 0, 7); g.fill();
  g.strokeStyle = '#04a35a'; g.lineWidth = 15; g.lineCap = g.lineJoin = 'round';
  g.beginPath(); g.moveTo(258, 100); g.lineTo(250, 140); g.lineTo(274, 160); g.lineTo(268, 190); g.moveTo(250, 140); g.lineTo(228, 176); g.moveTo(232, 124); g.lineTo(256, 108); g.lineTo(284, 126); g.stroke();
  g.strokeStyle = '#f2fff6'; g.lineWidth = 16;
  for (const s of [-1, 1]) { g.beginPath(); g.moveTo(256 + s * 76, 128); g.lineTo(256 + s * 200, 128); g.moveTo(256 + s * 160, 88); g.lineTo(256 + s * 200, 128); g.lineTo(256 + s * 160, 168); g.stroke(); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

/** Name of the tunnel over its mouth. */
function plate(text, small) {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#d9d3c4'; g.fillRect(0, 0, 1024, 128); g.strokeStyle = '#3a3834'; g.lineWidth = 6; g.strokeRect(8, 8, 1008, 112);
  g.fillStyle = '#24221f'; g.textBaseline = 'middle'; g.font = '700 68px "Barlow Condensed", "Arial Narrow", sans-serif';
  g.fillText(text.toUpperCase(), 44, 68); g.textAlign = 'right'; g.font = '600 48px "Barlow Condensed", "Arial Narrow", sans-serif'; g.fillText(small, 980, 69);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

/** Profile of the hill over a tunnel, m to the left of the centre line and above the road; `foot`: height of the ground below the road. */
function hill(foot, lift = 0) {
  const top = 9.2 + lift, l = 14, r = -OTHER_SIDE - 14, run = 1.7 * (top + foot);
  return [[l + run, -foot], [l + run * 0.62, top - (top + foot) * 0.68], [l + run * 0.25, top - (top + foot) * 0.24], [l, top - 0.5], [l - 8, top + 0.5], [-OTHER_SIDE / 2, top + 1],
    [r + 8, top + 0.5], [r, top - 0.5], [r - run * 0.25, top - (top + foot) * 0.24], [r - run * 0.62, top - (top + foot) * 0.68], [r - run, -foot]];
}

/**
 * @param {THREE.Group} group
 * @param {object} track contract Track with def.tunnels
 * @param {object} uniforms tubeUniforms()
 * @param {{ map: object, noise: THREE.Texture, ground: number, edges: Float32Array[], land: THREE.Material }} o ground: height of the land; map: lamps; land: material of the ground (coast.js) for the hill; edges: m from the centre line to the barrier per sample, left and right
 */
export function createTunnels(group, track, uniforms, { map, noise, ground, edges, land }) {
  const trash = [], keep = (x) => { trash.push(x); return x; }, far = [];
  const inside = keep(tubeMaterial(uniforms, noise)), concrete = keep(barrierMaterial(map, noise, 'portal')), grass = land;
  const exitMap = keep(signs()), exitSign = keep(new THREE.MeshBasicMaterial({ map: exitMap, color: new THREE.Color(1.7, 1.7, 1.7), fog: false }));
  const add = (g, m, shadow = true) => { const mesh = new THREE.Mesh(keep(g), m); mesh.castShadow = shadow; mesh.receiveShadow = true; group.add(mesh); return mesh; };
  const edgeAt = (side, d) => edges[side][Math.min(edges[side].length - 1, Math.round(d / track.length * track.points.length))] ;
  const world = (d, x, y, o = []) => { const p = track.pointAt(d, {}); o.push(p.x + p.nx * x, p.y + y, p.z + p.nz * x); return o; };

  for (const t of track.def.tunnels) {
    const shape = t.shape ?? 'arch', lamp = lampColor(t), long = t.to - t.from;
    for (const side of [0, -OTHER_SIDE]) {
      for (let a = t.from; a < t.to - 1; a += PIECE) {
        const tube = new Tube(track, side), end = Math.min(t.to, a + PIECE), rows = Math.max(1, Math.round((end - a) / ROW));
        const cut = (d) => section(shape, side ? 9.45 : edgeAt(0, d), side ? 9.45 : edgeAt(1, d));
        let near = cut(a);
        for (let i = 0; i < rows; i++) {
          const d0 = a + (end - a) * i / rows, d1 = a + (end - a) * (i + 1) / rows, next = cut(d1);
          for (let k = 0; k < near.length; k++) {
            const p = near[k], q = next[k];
            tube.quad([p.x, p.y, d0], [p.x2, p.y2, d0], [q.x2, q.y2, d1], [q.x, q.y, d1], p.look, [p.nx, p.ny, 0], [p.nx2, p.ny2, 0], [q.nx2, q.ny2, 0], [q.nx, q.ny, 0]);
          }
          near = next;
        }
        // Lamps: a flat box on two stays, its underside glows.
        const roof = (x) => (shape === 'arch' ? 3.3 + 3.5 * Math.sqrt(1 - (x / WALL) ** 2) : 6.3);
        for (let d = Math.ceil((a + 3) / LAMP.every) * LAMP.every; d < end + 3 && d < t.to - 3; d += LAMP.every) if (d >= a + 3 || a === t.from) for (const s of [LAMP.side, -LAMP.side]) {
          tube.box(s - 0.2, LAMP.high, d - LAMP.half, s + 0.2, LAMP.high + 0.13, d + LAMP.half, METAL, [...lamp, 10 + 9]);
          for (const u of [-0.5, 0.5]) tube.box(s - 0.03, LAMP.high + 0.13, d + u - 0.03, s + 0.03, roof(s) + 0.02, d + u + 0.03, METAL);
        }
        // Cable tray on both sides, and a rail of small lamps for the way out along the walkway.
        for (const s of [1, -1]) {
          tube.box(s * WALL - (s > 0 ? 0.34 : 0), 3.42, a, s * WALL + (s > 0 ? 0 : 0.34), 3.5, end, METAL);
          for (let d = Math.ceil(a / 24) * 24; d < end; d += 24) tube.box(s * WALL - (s > 0 ? 0.05 : 0), 1.16, d - 0.07, s * WALL + (s > 0 ? 0 : 0.05), 1.24, d + 0.07, [0.4, 1, 0.55, 12.2]);
        }
        if (!side) for (let d = Math.ceil((a - 60) / 130) * 130 + 60; d < end; d += 130) {
          if (d < t.from + 50 || d > t.to - 50 || d < a) continue;
          if (shape === 'arch') for (const x of [-0.85, 0.85]) { tube.pipe(x, 5.95, 0.52, d - 2, d + 2, METAL); tube.box(x - 0.05, 6.4, d - 1, x + 0.05, 6.8, d - 0.9, METAL); tube.box(x - 0.05, 6.4, d + 0.9, x + 0.05, 6.8, d + 1, METAL); }
          // Fire point: a red box in the wall with a lamp above.
          tube.box(WALL - 0.14, 1.25, d + 30, WALL, 2.15, d + 31.1, [0.36, 0.018, 0.014, 0]);
          tube.box(WALL - 0.24, 2.4, d + 30.45, WALL, 2.58, d + 30.65, [1, 0.02, 0.01, 11.8]);
        }
        const mesh = add(tube.geometry(), inside);
        if (side) far.push(mesh);
      }
    }
    // Signs to the emergency exits, on the left wall and square to it.
    const pos = [], uv = [], idx = [];
    for (let d = t.from + 45; d < t.to - 20; d += 90) {
      const i = pos.length / 3;
      world(d, WALL - 0.03, 2.05, pos); world(d + 1.3, WALL - 0.03, 2.05, pos); world(d + 1.3, WALL - 0.03, 2.7, pos); world(d, WALL - 0.03, 2.7, pos);
      world(d + 1.3, WALL - 0.02, 3.62, pos); world(d + 1.3, WALL - 1.12, 3.62, pos); world(d + 1.3, WALL - 1.12, 4.17, pos); world(d + 1.3, WALL - 0.02, 4.17, pos);
      uv.push(0, 0, 1, 0, 1, 1, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1);
      idx.push(i, i + 1, i + 2, i, i + 2, i + 3, i + 4, i + 5, i + 6, i + 4, i + 6, i + 7);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uv), 2)); g.setIndex(idx);
    exitSign.side = THREE.DoubleSide;
    add(g, exitSign, false);

    // ---- hill
    const N = Math.ceil(long / 8), cols = hill(0).length, hp = [], hi = [];
    for (let i = 0; i <= N; i++) {
      const d = t.from + long * i / N, p = track.pointAt(d, {}), line = hill(Math.max(1, p.y - ground), 1.4 * noise2(d * 0.02, 1.7, 0, 5) * Math.min(1, Math.min(i, N - i) / 4));
      line.forEach(([x, y], j) => {
        hp.push(p.x + p.nx * x, p.y + y, p.z + p.nz * x);
        if (i && j) { const b = i * cols + j; hi.push(b - cols - 1, b - cols, b - 1, b - 1, b - cols, b); }
      });
    }
    const hg = new THREE.BufferGeometry();
    hg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(hp), 3)); hg.setIndex(hi);
    hg.computeVertexNormals();
    if (hg.attributes.normal.getY(5) < 0) { for (let i = 0; i < hi.length; i += 3) [hi[i + 1], hi[i + 2]] = [hi[i + 2], hi[i + 1]]; hg.setIndex(hi); hg.computeVertexNormals(); }
    { const n = hp.length / 3, all = (name, v) => { const a = new Float32Array(n * v.length); for (let i = 0; i < n; i++) a.set(v, i * v.length); hg.setAttribute(name, new THREE.BufferAttribute(a, v.length)); }; all('aGround', [0, 0, 0, 0]); all('aCover', [0.3, 0, 0, 0.4]); all('aAlp', [1, 0.2, 0, 0]); all('aDay', [0, 24]); }
    add(hg, grass);

    // ---- portals
    for (const [d, out] of [[t.from, -1], [t.to, 1]]) {
      const p = track.pointAt(d, {}), foot = Math.max(1, p.y - ground), face = hill(foot, 1.1), form = new THREE.Shape(face.map(([x, y]) => new THREE.Vector2(x, y)));
      form.closePath();
      const mouth = section(shape, 9.6, 9.6), line = [...mouth.map((o) => [o.x, o.y]), [mouth.at(-1).x2, mouth.at(-1).y2]];
      for (const side of [0, -OTHER_SIDE]) {
        const hole = new THREE.Path(line.map(([x, y], i) => new THREE.Vector2(side + Math.sign(x) * Math.min(Math.abs(x), WALL - 0.06) || side, i === 0 || i === line.length - 1 ? -0.35 : y)));
        hole.closePath(); form.holes.push(hole);
      }
      const place = (g3) => { // shape in (left, up), depth outward
        const v = g3.attributes.position;
        for (let i = 0; i < v.count; i++) { const x = v.getX(i), y = v.getY(i), z = v.getZ(i) * out; v.setXYZ(i, p.x + p.nx * x + p.tx * z, p.y + y, p.z + p.nz * x + p.tz * z); }
        g3.computeVertexNormals(); g3.computeBoundingSphere();
        return g3;
      };
      add(place(new THREE.ShapeGeometry(form)), concrete);
      // A collar around each mouth stands out of the wall.
      for (const side of [0, -OTHER_SIDE]) {
        // Toward the other tube there is no room: the two collars meet in the middle.
        const wide = (x) => (side ? Math.min(x * 1.055, 9.88) : Math.max(x * 1.055, -9.88));
        const top = line.filter(([, y]) => y > 0.9), ring = new THREE.Shape([...top.map(([x, y]) => new THREE.Vector2(side + wide(x), y > 3 ? y + 0.6 : y - 1.6)), ...top.slice().reverse().map(([x, y]) => new THREE.Vector2(side + x * 0.98, y > 3 ? y : y - 1.6))]);
        add(place(new THREE.ExtrudeGeometry(ring, { depth: 1.6, bevelEnabled: false, curveSegments: 1 })), concrete);
      }
      const board = keep(new THREE.MeshLambertMaterial({ map: keep(plate(t.name, `${Math.round(long / 10) * 10} m`)) }));
      // Read from outside, by who drives in there.
      const sign = new THREE.PlaneGeometry(13, 1.63), v = sign.attributes.position, over = out < 0 ? 0 : -OTHER_SIDE;
      for (let i = 0; i < v.count; i++) { v.setX(i, v.getX(i) * out + over); v.setY(i, v.getY(i) + 8.9); v.setZ(i, 0.12); }
      place(sign);
      board.side = THREE.DoubleSide;
      add(sign, board, false);
    }
  }
  return {
    /** Hide what nobody can see from deep inside: the tube of the other carriageway. */
    setClosed(closed) { for (const m of far) m.visible = !closed; },
    dispose() { for (const x of trash) x.dispose(); },
  };
}
