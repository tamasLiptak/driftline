// Geometry of the named places (places.js): red gates, stone steps, shrine halls, stone and paper lanterns, a bell tower,
// a tea house, village houses, a rope bridge, the waterfall's rock and the rice terraces. Everything is drawn with four
// materials (timber, roof, stone, rock) plus plants, so one place is a handful of draw calls. Local axes of every item:
// +z looks to the road, y is up, the item's origin is the ground or floor it stands on.
import * as THREE from 'three';
import { seeded, fbm2, noise2, smooth } from './noise.js';
import { extrudeProfile } from './instances.js';
import { foliageCell } from './photos.js';

// ---- timber atlas: bands that repeat along u. [first row, rows (px), metres per repeat along u, metres over the band]
const BANDS = {
  wood: [0, 96, 2.4, 0.5], plaster: [96, 128, 6, 0], boards: [224, 128, 2.4, 0], shoji: [352, 128, 1.82, 0], lattice: [480, 128, 1.82, 0],
  dark: [608, 128, 1.82, 0], rafters: [736, 64, 2.4, 0], tiles: [800, 32, 2, 0], granite: [832, 96, 2, 2], paper: [928, 64, 1, 0], rope: [992, 32, 0.25, 0.3],
};
const PX = 1024;

let atlas = null;
/** The drawn atlas and its glow mask, two canvases; drawn once per page. */
export function timberAtlas() {
  if (atlas) return atlas;
  const make = () => { const c = document.createElement('canvas'); c.width = c.height = PX; return [c, c.getContext('2d')]; };
  const [map, g] = make(), [glow, e] = make(), rnd = seeded(6101);
  const grey = (v, a = 1) => `rgba(${v},${v},${v},${a})`;
  e.fillStyle = '#000'; e.fillRect(0, 0, PX, PX);
  const band = (name, fill) => { const [y, h] = BANDS[name]; g.save(); g.beginPath(); g.rect(0, y, PX, h); g.clip(); g.fillStyle = fill; g.fillRect(0, y, PX, h); return [y, h]; };
  /** Streaks along u: grain, rain marks. */
  const streaks = (y, h, n, lo, hi, a, long) => { for (let i = 0; i < n; i++) { g.fillStyle = grey(Math.round(lo + rnd() * (hi - lo)), a * (0.4 + rnd())); const w = long * (0.3 + rnd()), x = rnd() * PX; g.fillRect(x, y + rnd() * h, w, 1 + rnd() * 1.6); g.fillRect(x - PX, y + rnd() * h, w, 1); } };
  {
    const [y, h] = band('wood', grey(205)); streaks(y, h, 420, 90, 250, 0.3, 420);
    for (let i = 0; i < 9; i++) { g.fillStyle = grey(70, 0.5); g.beginPath(); g.ellipse(rnd() * PX, y + rnd() * h, 7, 3, 0, 0, 7); g.fill(); }
    g.restore();
  }
  {
    const [y, h] = band('plaster', grey(232));
    for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(${120 + rnd() * 40},${105 + rnd() * 30},${80 + rnd() * 30},${0.02 + rnd() * 0.05})`; g.beginPath(); g.ellipse(rnd() * PX, y + rnd() * h, 20 + rnd() * 70, 5 + rnd() * 16, 0, 0, 7); g.fill(); }
    const s = g.createLinearGradient(0, y + h * 0.6, 0, y + h); s.addColorStop(0, 'rgba(70,64,50,0)'); s.addColorStop(1, 'rgba(70,64,50,0.45)'); // splash dirt at the foot
    g.fillStyle = s; g.fillRect(0, y, PX, h); g.restore();
  }
  {
    const [y, h] = band('boards', grey(185));
    for (let i = 0; i < 16; i++) {
      const x = i * 64; g.fillStyle = grey(Math.round(140 + rnd() * 90)); g.fillRect(x, y, 64, h);
      for (let k = 0; k < 16; k++) { g.fillStyle = grey(Math.round(80 + rnd() * 150), 0.22); g.fillRect(x + rnd() * 64, y, 1 + rnd() * 2, h); }
      g.fillStyle = grey(25); g.fillRect(x, y, 3, h); g.fillStyle = grey(240, 0.35); g.fillRect(x + 3, y, 2, h);
    }
    g.restore();
  }
  // Paper windows: two sliding panels per bay; `dark` is the same window with nobody at home.
  for (const name of ['shoji', 'dark']) {
    const lit = name === 'shoji', [y, h] = band(name, lit ? '#e9e2cf' : '#30343a');
    if (lit) { const s = e.createLinearGradient(0, y, 0, y + h); s.addColorStop(0, '#5c4a34'); s.addColorStop(0.45, '#a88e66'); s.addColorStop(1, '#6a5438'); e.fillStyle = s; e.fillRect(0, y, PX, h); }
    for (const c of lit ? [g, e] : [g]) {
      c.fillStyle = lit ? '#2a2018' : '#15130f';
      for (let x = 0; x <= PX; x += 512) c.fillRect(x - 14, y, 28, h);
      for (let x = 0; x < PX; x += 128) c.fillRect(x - 3, y, 6, h);
      for (let k = 0; k <= 4; k++) c.fillRect(0, y + (k * h) / 4 - 2, PX, 4);
      c.fillRect(0, y, PX, 6); c.fillRect(0, y + h - 26, PX, 26);
    }
    if (!lit) { g.fillStyle = 'rgba(170,195,220,0.16)'; for (let x = 30; x < PX; x += 256) { g.beginPath(); g.moveTo(x, y + h); g.lineTo(x + 90, y); g.lineTo(x + 140, y); g.lineTo(x + 50, y + h); g.fill(); } }
    g.restore();
  }
  {
    const [y, h] = band('lattice', '#b9ab8c');
    e.fillStyle = '#8c6f48'; e.fillRect(0, y, PX, h);
    for (const c of [g, e]) { c.fillStyle = '#231a13'; for (let x = 0; x < PX; x += 32) c.fillRect(x, y, 19, h); for (const k of [0, 0.33, 0.66, 0.93]) c.fillRect(0, y + k * h, PX, 9); }
    g.restore();
  }
  {
    const [y, h] = band('rafters', grey(95));
    for (let x = 0; x < PX; x += 102.4) { g.fillStyle = grey(200); g.fillRect(x, y, 40, h); g.fillStyle = grey(30, 0.6); g.fillRect(x + 40, y, 12, h); }
    g.restore();
  }
  {
    const [y, h] = band('tiles', '#23262a');
    for (let x = 0; x < PX; x += 128) { g.fillStyle = '#7b8086'; g.beginPath(); g.arc(x + 64, y + 15, 14, 0, 7); g.fill(); g.fillStyle = '#4a4e54'; g.beginPath(); g.arc(x + 64, y + 15, 9, 0, 7); g.fill(); g.fillStyle = '#5b6066'; g.fillRect(x - 40, y + 4, 80, 9); }
    g.restore();
  }
  {
    const [y, h] = band('granite', grey(190));
    for (let i = 0; i < 9000; i++) { g.fillStyle = grey(Math.round(70 + rnd() * 185), 0.45); g.fillRect(rnd() * PX, y + rnd() * h, 1.6, 1.6); }
    for (let i = 0; i < 90; i++) { g.fillStyle = `rgba(${70 + rnd() * 30},${86 + rnd() * 30},${40 + rnd() * 20},${rnd() * 0.3})`; g.beginPath(); g.ellipse(rnd() * PX, y + rnd() * h, 8 + rnd() * 26, 3 + rnd() * 8, 0, 0, 7); g.fill(); }
    g.restore();
  }
  {
    const [y, h] = band('paper', '#f4ead6');
    const s = e.createLinearGradient(0, y, 0, y + h); s.addColorStop(0, '#7a6a50'); s.addColorStop(0.55, '#fff4dc'); s.addColorStop(1, '#a08c68');
    e.fillStyle = s; e.fillRect(0, y, PX, h);
    for (const c of [g, e]) { c.fillStyle = 'rgba(60,40,24,0.4)'; for (let k = 1; k < 9; k++) c.fillRect(0, y + (k * h) / 9 - 1, PX, 2); }
    g.restore();
  }
  { const [y, h] = band('rope', '#c9b487'); for (let x = -32; x < PX; x += 16) { g.strokeStyle = 'rgba(70,52,28,0.75)'; g.lineWidth = 3; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 24, y + h); g.stroke(); } g.restore(); }
  atlas = { map, glow };
  return atlas;
}

const lin = (r, g, b) => new THREE.Color(r, g, b);
export const PAINT = {
  red: lin(0.66, 0.085, 0.025), black: lin(0.022, 0.022, 0.026), dark: lin(0.13, 0.085, 0.058), grey: lin(0.25, 0.21, 0.175), white: lin(1, 1, 1), plaster: lin(0.86, 0.82, 0.73),
  ochre: lin(0.55, 0.44, 0.3), stone: lin(0.4, 0.4, 0.37), mossy: lin(0.29, 0.33, 0.21), bronze: lin(0.17, 0.24, 0.19), gold: lin(0.8, 0.52, 0.16), roof: lin(0.16, 0.17, 0.19), bamboo: lin(0.42, 0.44, 0.16),
};
const PHOTO = { roof: 1.5, stone: 1.9, rock: 3 };

const V = (x, y, z) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0);

/** uv of a box or a set of quads: every 4 vertices are one face of the given size, corners (0,1) (1,1) (0,0) (1,0). */
function faceUv(uv, i, a, b, skin, shift) {
  const band = BANDS[skin], at = (k, u, v) => uv.setXY(i + k, u, v), corners = [[0, 1], [1, 1], [0, 0], [1, 0]];
  corners.forEach(([p, q], k) => {
    if (!band) { at(k, (p * a) / PHOTO[skin] + shift, (q * b) / PHOTO[skin]); return; }
    const [y, h, mu, mv] = band, turn = mv > 0 && b > a; // grain runs along the longer edge
    const u = turn ? q * b : p * a, across = turn ? p * a : q * b, v = mv > 0 ? Math.min(1, across / mv) : q;
    at(k, u / mu + shift, 1 - (y + h - 2 - v * (h - 4)) / PX);
  });
}

/** Collects the pieces of one place per material; bakeCells (instances.js) turns them into one mesh each. */
export class Kit {
  constructor(heightAt, seed = 1) {
    this.heightAt = heightAt;
    this.rnd = seeded(seed);
    this.sets = { timber: [], roof: [], stone: [], rock: [], plant: [] };
    /** Lamps: { x, y, z, r, power } in world space; they light the surfaces around them (places.js). */
    this.lamps = [];
    /** Flat tops of masonry blocks; a light pool on one ends at its edge. */
    this.decks = [];
    this.m = new THREE.Matrix4(); this.inv = new THREE.Matrix4();
  }
  /** Following pieces are placed in the axes of this item. */
  frame({ x, y, z, yaw = 0, scale = 1 }) {
    this.m.compose(V(x, y, z), new THREE.Quaternion().setFromAxisAngle(UP, yaw), V(scale, scale, scale));
    this.inv.copy(this.m).invert();
    return this;
  }
  world(x, y, z) { return V(x, y, z).applyMatrix4(this.m); }
  /** Ground height under a local point, in local metres. */
  ground(x, z) { const w = this.world(x, 0, z); return V(w.x, this.heightAt(w.x, w.z), w.z).applyMatrix4(this.inv).y; }
  add(set, geometry, color = PAINT.white, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    const m = new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), V(1, 1, 1)).premultiply(this.m);
    this.sets[set].push({ geometry, m, color });
  }
  /** Box w x h x d, bottom centre at (x, y, z). skin: a band of the atlas, or 'stone' / 'roof' / 'rock' for a photo. */
  box(skin, w, h, d, x, y, z, color, { rx = 0, ry = 0, rz = 0 } = {}) {
    const g = new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0), uv = g.attributes.uv, shift = this.rnd();
    [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]].forEach(([a, b], f) => faceUv(uv, f * 4, a, b, skin, shift));
    this.add(BANDS[skin] ? 'timber' : skin, g, color, x, y, z, rx, ry, rz);
  }
  /** Round post, bottom centre at (x, y, z); r1 below, r2 above. */
  post(skin, r1, r2, h, x, y, z, color, { seg = 8, rx = 0, ry = 0, rz = 0, open = false, whole = false } = {}) {
    const g = new THREE.CylinderGeometry(r2, r1, h, seg, 1, open).translate(0, h / 2, 0), uv = g.attributes.uv, [by, bh, mu] = BANDS[skin], shift = this.rnd();
    // The grain runs up the post; `whole` wraps the band around it instead (paper lanterns).
    for (let i = 0; i < uv.count; i++) {
      const a = uv.getX(i), b = uv.getY(i), v = whole ? b : a;
      uv.setXY(i, whole ? a * 3 : (b * h) / mu + shift, 1 - (by + bh - 2 - v * (bh - 4)) / PX);
    }
    this.add('timber', g, color, x, y, z, rx, ry, rz);
  }
  /** Rectangular section w x h along a line of points [x, y, z] (its centre line), `skin` as in box. */
  sweep(skin, points, w, h, color, { caps = true } = {}) {
    const pos = [], nrm = [], idx = [], sizes = [], n = points.length, dir = V(0, 0, 0), side = V(0, 0, 0), up = V(0, 0, 0), ring = [];
    for (let i = 0; i < n; i++) {
      const a = points[Math.max(0, i - 1)], b = points[Math.min(n - 1, i + 1)], p = V(...points[i]);
      dir.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
      side.crossVectors(UP, dir); if (side.lengthSq() < 1e-6) side.set(1, 0, 0); side.normalize(); up.crossVectors(dir, side);
      ring.push([[-1, 1], [1, 1], [1, -1], [-1, -1]].map(([s, u]) => p.clone().addScaledVector(side, (s * w) / 2).addScaledVector(up, (u * h) / 2)));
    }
    const quad = (a, b, c, d, len, wide) => {
      const k = pos.length / 3, nn = V(0, 0, 0).crossVectors(b.clone().sub(a), c.clone().sub(a)).normalize();
      for (const p of [a, b, c, d]) { pos.push(p.x, p.y, p.z); nrm.push(nn.x, nn.y, nn.z); }
      idx.push(k, k + 1, k + 2, k + 2, k + 1, k + 3); sizes.push([len, wide]);
    };
    for (let i = 0; i < n - 1; i++) {
      const len = V(...points[i]).distanceTo(V(...points[i + 1]));
      for (let k = 0; k < 4; k++) { const j = (k + 1) % 4; quad(ring[i][k], ring[i + 1][k], ring[i][j], ring[i + 1][j], len, k % 2 ? h : w); }
    }
    if (caps) { const a = ring[0], b = ring[n - 1]; quad(a[0], a[1], a[3], a[2], w, h); quad(b[1], b[0], b[2], b[3], w, h); }
    const g = new THREE.BufferGeometry(), uv = new THREE.BufferAttribute(new Float32Array(pos.length / 3 * 2), 2);
    let run = this.rnd();
    sizes.forEach(([a, b], f) => { faceUv(uv, f * 4, a, b, skin, run); if (f % 4 === 3 && BANDS[skin]) run += a / BANDS[skin][2]; else if (f % 4 === 3) run += a / PHOTO[skin]; });
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3)); g.setAttribute('uv', uv); g.setIndex(idx);
    this.add(BANDS[skin] ? 'timber' : skin, g, color);
  }
  /** Straight bar from a to b. */
  bar(skin, a, b, w, h, color) { this.sweep(skin, [a, b], w, h, color); }
  /** Surface of nu x nv cells; at(u, v) -> [x, y, z, s, t] with u, v in 0..1 and s, t the uv in metres (or band shares). */
  sheet(skin, nu, nv, at, color, { flat = false, flip = false } = {}) {
    const pos = [], uv = [], idx = [], band = BANDS[skin];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const [x, y, z, s, t] = at(i / nu, j / nv);
      pos.push(x, y, z);
      if (band) uv.push(s / band[2], 1 - (band[0] + band[1] - 2 - Math.min(1, Math.max(0, t)) * (band[1] - 4)) / PX); else uv.push(s / PHOTO[skin], t / PHOTO[skin]);
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1;
      if (flip) idx.push(a, c, b, b, c, d); else idx.push(a, b, c, c, b, d);
    }
    let g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
    if (flat) g = g.toNonIndexed();
    g.computeVertexNormals();
    this.add(band ? 'timber' : skin, g, color);
  }
  /** Clump of leaf cards from the foliage atlas (aTree as in foliage.js). */
  plant(cell, x, y, z, w, h, color, cards = 3, spin = this.rnd() * 3) {
    const [u, v] = foliageCell(cell), pos = [], nrm = [], uv = [], tree = [], idx = [];
    for (let k = 0; k < cards; k++) {
      const a = spin + (k / cards) * Math.PI, dx = (Math.cos(a) * w) / 2, dz = (Math.sin(a) * w) / 2, o = pos.length / 3;
      for (const [i, j] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) {
        pos.push(dx * i, h * j, dz * i); nrm.push(dx * 0.3 * i, 1, dz * 0.3 * i);
        uv.push(u + (i > 0 ? 0.97 : 0.03) / 4, v + (j ? 0.97 : 0.012) / 2); tree.push(j * 0.09 * h, j ? 1 : 0.5, 1);
      }
      idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('aTree', new THREE.Float32BufferAttribute(tree, 3)); g.setIndex(idx);
    this.add('plant', g, color, x, y, z);
  }
  /** Lamp at a local point: r = reach in m; floor: height of the surface its light pool lies on (none: no pool). */
  lamp(x, y, z, r, power, floor = null) {
    const w = this.world(x, y, z), deck = this.decks.find((d) => { const p = w.clone().applyMatrix4(d.inv); return p.x > d.x0 && p.x < d.x1 && p.z > d.z0 && p.z < d.z1 && p.y > d.y && p.y < d.y + 5; });
    this.lamps.push({ x: w.x, y: w.y, z: w.z, r, power, floor: floor === null ? null : this.world(x, floor, z).y, deck });
  }
  dispose() { for (const set of Object.values(this.sets)) for (const p of set) p.geometry.dispose(); }
}

/**
 * Curved tiled roof, centred on (0, y, 0): y is the height of the eaves. The slopes sag a little and the corners turn up.
 * hip: share of the height the side slopes reach (0 = plain gable, 1 = no gable); ridge: half length of the ridge.
 */
export function roof(k, { w, d, y, rise, ridge, hip = 0, lift = 0.3, gable = 'plaster', gableColor = PAINT.plaster, trim = PAINT.dark, tint = lin(0.66, 0.68, 0.72), thick = 0.16, crown = 1 }) {
  const hw = w / 2, hd = d / 2, top = (t) => y + rise * (0.6 * t + 0.4 * t * t), half = (t) => (hip > 0 ? (t < hip ? hw + ((ridge - hw) * t) / hip : ridge) : hw);
  const turn = (s, t) => lift * Math.abs(s) ** 3 * (1 - t) ** 2, NT = 5, NS = 10;
  const slope = Math.hypot(hd, rise);
  for (const f of [1, -1]) { // front and back; f turns the slope around the middle
    const at = (dy) => (u, v) => { const s = u * 2 - 1, x = half(v) * s; return [f * x, top(v) + turn(s, v) + dy, f * hd * (1 - v), x + 9, dy ? v : v * slope]; };
    k.sheet('roof', NS, NT, at(0), tint);
    k.sheet('rafters', NS, 2, at(-thick), trim, { flip: true });
    k.sheet('tiles', NS, 1, (u, v) => { const s = u * 2 - 1; return [f * hw * s, top(0) + turn(s, 0) - thick * (1 - v), f * (hd + 0.005), hw * s + 9, v]; }, tint);
  }
  if (hip > 0) for (const f of [1, -1]) {
    const at = (dy) => (u, v) => { const t = v * hip, s = 1 - u * 2, z = hd * (1 - t) * s; return [f * half(t), top(t) + turn(s, t) + dy, f * z, z + 9, dy ? v : (v * hip * slope)]; };
    k.sheet('roof', NS, 3, at(0), tint);
    k.sheet('rafters', NS, 2, at(-thick), trim, { flip: true });
    k.sheet('tiles', NS, 1, (u, v) => { const s = 1 - u * 2; return [f * (hw + 0.005), top(0) + turn(s, 0) - thick * (1 - v), f * hd * s, hd * s + 9, v]; }, tint);
  }
  const line = (n, from, to, at) => Array.from({ length: n + 1 }, (_, i) => at(from + ((to - from) * i) / n));
  // Hip ridges, then the verge of the gable (barge boards), then the gable wall itself.
  for (const sx of [1, -1]) for (const sz of [1, -1]) {
    if (hip > 0) k.sweep('granite', line(5, 0, Math.min(1, hip), (t) => [sx * half(t), top(t) + turn(1, t) + 0.06, sz * hd * (1 - t)]), 0.2, 0.2, PAINT.roof);
    if (hip < 1) {
      const e = hip > 0 ? ridge : hw;
      k.sweep('wood', line(5, hip, 1, (t) => [sx * (e - 0.03), top(t) + (hip > 0 ? 0 : turn(1, t)) - 0.12, sz * hd * (1 - t)]), 0.07, 0.26, trim);
      k.sweep('granite', line(5, hip, 1, (t) => [sx * (e - 0.12), top(t) + (hip > 0 ? 0 : turn(1, t)) + 0.05, sz * hd * (1 - t)]), 0.26, 0.12, PAINT.roof);
    }
  }
  if (hip > 0 && hip < 1) for (const f of [1, -1]) {
    const zb = hd * (1 - hip);
    k.sheet(gable, 6, 1, (u, v) => { const z = zb * (1 - 2 * u); return [f * (ridge - 0.28), v ? top(1 - Math.abs(z) / hd) - 0.1 : top(hip) - 0.05, f * z, z + 5, v]; }, gableColor);
    k.box('wood', 0.09, rise * (1 - hip) * 0.8, 0.12, f * (ridge - 0.22), top(hip), 0, trim);
  }
  if (ridge > 0.1 || hip === 0) {
    const r = hip === 0 ? hw : ridge, curve = (x) => 0.16 * crown * (Math.abs(x) / r) ** 3;
    k.sweep('granite', line(8, -r - 0.05, r + 0.05, (x) => [x, y + rise + 0.14 + curve(x), 0]), 0.34, 0.34, PAINT.roof);
    k.sweep('tiles', line(8, -r - 0.12, r + 0.12, (x) => [x, y + rise + 0.36 + curve(x), 0]), 0.24, 0.12, PAINT.white);
    for (const f of [1, -1]) k.box('granite', 0.14, 0.62, 0.46, f * (r + 0.1), y + rise - 0.05 + curve(r), 0, PAINT.roof);
  } else {
    k.post('granite', 0.3, 0.16, 0.3, 0, y + rise - 0.06, 0, PAINT.roof, { seg: 8 });
    k.post('granite', 0.14, 0.02, 0.42, 0, y + rise + 0.22, 0, PAINT.roof, { seg: 8 });
  }
}

/** Lean-to roof along x over a front: from the wall (z0, y) down to the eave (z1, y - drop). */
function lean(k, w, y, drop, z0, z1, trim) {
  const at = (dy) => (u, v) => { const x = (u - 0.5) * w; return [x, y - drop + drop * (0.75 * v + 0.25 * v * v) + dy, z1 + (z0 - z1) * v, x + 9, dy ? v : v * Math.hypot(z1 - z0, drop)]; };
  k.sheet('roof', 6, 3, at(0), PAINT.white);
  k.sheet('rafters', 6, 1, at(-0.12), trim, { flip: true });
  k.sheet('tiles', 6, 1, (u, v) => [(u - 0.5) * w, y - drop - 0.12 * (1 - v), z1 + 0.005, (u - 0.5) * w + 9, v], PAINT.white);
  for (const s of [1, -1]) k.bar('wood', [(s * w) / 2, y - drop - 0.05, z1], [(s * w) / 2, y - 0.05, z0], 0.06, 0.16, trim);
}

/**
 * Masonry block with a flat top at y = 0 and leaning walls down into the ground: x0..x1, z0..z1 in local metres.
 * The top is gravel or paving; `cap` is a rim of dressed stones.
 */
export function masonry(k, x0, x1, z0, z1, { cap = true, lean: slant = 0.1, tint = PAINT.white, top = 'granite', topColor = PAINT.stone, depth = 0.5, y = 0 } = {}) {
  k.decks.push({ x0, x1, z0, z1, y, m: k.m.clone(), inv: k.inv.clone() });
  const edges = [[x0, z1, x1, z1, 0, 1], [x1, z1, x1, z0, 1, 0], [x1, z0, x0, z0, 0, -1], [x0, z0, x0, z1, -1, 0]];
  let run = k.rnd() * 9;
  for (const [ax, az, bx, bz, nx, nz] of edges) {
    const len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(len / 1.4)), foot = [];
    for (let i = 0; i <= n; i++) { const x = ax + ((bx - ax) * i) / n, z = az + ((bz - az) * i) / n; foot.push(Math.min(y - 0.15, k.ground(x + nx * 0.4, z + nz * 0.4) - depth)); }
    const low = Math.min(...foot), rows = Math.max(1, Math.round((y - low) / 1.3)), start = run;
    // The lean opens the corners as well, so neighbouring walls meet.
    k.sheet('stone', n, rows, (u, v) => {
      const f = foot[Math.round(u * n)], h = f + (y - f) * v, out = (y - h) * slant, c = (u * 2 - 1) * out;
      const ex = (bx - ax) / len, ez = (bz - az) / len;
      return [ax + (bx - ax) * u + nx * out + ex * c, h, az + (bz - az) * u + nz * out + ez * c, start + u * len, h + 40];
    }, tint);
    run += len;
  }
  k.sheet(top, Math.max(1, Math.round((x1 - x0) / 2)), Math.max(1, Math.round((z1 - z0) / 2)), (u, v) => [x0 + (x1 - x0) * u, y - 0.01, z1 + (z0 - z1) * v, (x1 - x0) * u, (v * (z1 - z0)) % 1.0001], topColor);
  if (cap) for (const [ax, az, bx, bz] of edges) k.bar('granite', [ax, y + 0.02, az], [bx, y + 0.02, bz], 0.4, 0.2, PAINT.stone);
}

/** Red gate: two posts leaning in, tie beam, double lintel with turned-up ends, black feet and cap. */
export function gate(k, { span = 3.2, h = 4 }, x = 0, y = 0, z = 0) {
  const r = 0.045 * h, tip = span / 2 + h * 0.2, lineOf = (dy, e) => [-1, -0.72, -0.4, 0, 0.4, 0.72, 1].map((s) => [x + s * e, y + h + dy + 0.055 * h * Math.abs(s) ** 2.4, z]);
  for (const s of [1, -1]) {
    const px = x + (s * span) / 2;
    k.post('granite', r * 2, r * 1.7, 0.22, px, y - 0.12, z, PAINT.stone, { seg: 10 });
    k.post('wood', r * 1.22, r * 1.18, h * 0.13, px, y + 0.08, z, PAINT.black, { seg: 12, rz: s * 0.02 });
    k.post('wood', r, r * 0.88, h * 0.9, px, y + 0.08, z, PAINT.red, { seg: 12, rz: s * 0.02 });
    for (const q of [1, -1]) k.box('wood', 0.1, 0.09, r * 1.6, px + q * (r + 0.06) - s * 0.05, y + h * 0.745 + 0.02, z, PAINT.black); // wedges
  }
  k.box('wood', span + h * 0.24, h * 0.065, r * 1.1, x, y + h * 0.68, z, PAINT.red);
  k.box('wood', r * 1.3, h * 0.16, r * 0.8, x, y + h * 0.74, z, PAINT.red);
  k.box('wood', h * 0.1, h * 0.135, 0.07, x, y + h * 0.75, z + r * 0.7, PAINT.black);
  k.box('wood', h * 0.075, h * 0.11, 0.08, x, y + h * 0.762, z + r * 0.72, PAINT.gold);
  k.sweep('wood', lineOf(-0.045 * h, tip * 0.95), r * 1.7, h * 0.05, PAINT.red);
  k.sweep('wood', lineOf(0.012 * h, tip), r * 2.1, h * 0.062, PAINT.red);
  k.sweep('wood', lineOf(0.055 * h, tip * 1.02), r * 2.7, h * 0.026, PAINT.black);
}

/** Stone lantern about 2.1 m tall; plinth: extra block below, reaching into the ground. */
export function lantern(k, { plinth = 0 } = {}, x = 0, y = 0, z = 0) {
  const c = PAINT.stone.clone().multiplyScalar(0.72 + k.rnd() * 0.25), moss = PAINT.mossy, six = (r1, r2, h, yy, col = c) => k.post('granite', r1, r2, h, x, y + yy, z, col, { seg: 6 });
  if (plinth > 0) k.box('stone', 0.95, plinth + 0.5, 0.95, x, y - plinth - 0.5, z, PAINT.white);
  six(0.45, 0.42, 0.42, -0.24, moss); six(0.34, 0.24, 0.12, 0.18);
  k.post('granite', 0.155, 0.14, 0.95, x, y + 0.3, z, c, { seg: 10 });
  k.post('granite', 0.18, 0.18, 0.08, x, y + 0.72, z, c, { seg: 10 });
  six(0.16, 0.34, 0.15, 1.22); six(0.35, 0.35, 0.07, 1.37);
  // Fire box: six corner posts around glowing paper.
  k.post('paper', 0.185, 0.185, 0.34, x, y + 1.44, z, lin(1, 0.86, 0.62), { seg: 6, open: true, whole: true });
  for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; k.box('granite', 0.1, 0.34, 0.07, x + Math.sin(a) * 0.205, y + 1.44, z + Math.cos(a) * 0.205, c, { ry: a }); }
  six(0.5, 0.5, 0.06, 1.77, moss); six(0.5, 0.1, 0.24, 1.83, moss);
  for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; k.box('granite', 0.1, 0.1, 0.12, x + Math.sin(a) * 0.47, y + 1.81, z + Math.cos(a) * 0.47, c, { ry: a, rx: -0.5 }); }
  k.post('granite', 0.12, 0.12, 0.07, x, y + 2.06, z, c, { seg: 8 }); k.post('granite', 0.1, 0.02, 0.2, x, y + 2.12, z, c, { seg: 8 });
  k.lamp(x, y + 1.6, z, 6, 0.6, plinth > 0 ? null : 0);
}

/** Paper lantern hanging from (x, y, z): about 0.6 m tall, red or white. */
export function paperLantern(k, x, y, z, red, s = 1) {
  const c = red ? lin(0.8, 0.075, 0.03) : lin(1, 0.86, 0.62);
  for (const e of [0, 0.62]) k.post('wood', 0.1 * s, 0.1 * s, 0.05 * s, x, y - (0.12 + e) * s, z, PAINT.black, { seg: 8 });
  const g = new THREE.LatheGeometry([[0.1, 0], [0.18, 0.07], [0.225, 0.19], [0.235, 0.29], [0.225, 0.39], [0.18, 0.51], [0.1, 0.58]].map(([r, h]) => new THREE.Vector2(r * s, h * s)), 10), uv = g.attributes.uv, [by, bh] = BANDS.paper;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i), 1 - (by + bh - 2 - uv.getY(i) * (bh - 4)) / PX);
  k.add('timber', g, c, x, y - 0.7 * s, z);
  k.bar('rope', [x, y - 0.08 * s, z], [x, y, z], 0.015, 0.015, PAINT.dark);
}

/** Lanterns on a rope over the road between two posts. foot: ground height at both posts; y0: rope height there; floor: the road. */
export function lanternString(k, { span, y0, sag, foot, floor }) {
  const hang = (x) => y0 - sag * (1 - (2 * x / span) ** 2), n = Math.max(4, Math.round(span / 1.9));
  [-1, 1].forEach((s, i) => {
    const x = (s * span) / 2;
    k.post('wood', 0.1, 0.07, y0 - foot[i] + 0.75, x, foot[i] - 0.5, 0, PAINT.dark);
    k.box('wood', 0.5, 0.05, 0.4, x, y0 + 0.24, 0, PAINT.dark);
  });
  k.sweep('rope', Array.from({ length: 13 }, (_, i) => { const x = (i / 12 - 0.5) * span; return [x, hang(x), 0]; }), 0.03, 0.03, PAINT.dark, { caps: false });
  for (let i = 0; i < n; i++) { const x = ((i + 0.5) / n - 0.5) * span; paperLantern(k, x, hang(x), 0, i % 2 === 0); }
  k.lamp(0, y0 - sag - 0.6, 0, 8, 0.9, floor);
}

/** Stone stairs from (y = 0, z = 0) up and away from the road (-z), with side walls down to the ground and stone curbs. */
export function steps(k, { width, length, rise }) {
  const n = Math.round(rise / 0.18), r = rise / n, t = length / n, hw = width / 2, pts = [];
  for (let i = 0; i < n; i++) pts.push([i * t, i * r], [i * t, (i + 1) * r]);
  pts.push([length, rise], [length, rise - 0.6], [0, -0.6]);
  const g = extrudeProfile(pts.map(([z, y]) => [z, y]).reverse(), false).rotateY(Math.PI / 2).scale(width, 1, 1).translate(-hw, 0, 0), uv = g.attributes.uv, pos = g.attributes.position, nrm = g.attributes.normal, [by, bh, mu] = BANDS.granite;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i) / mu + Math.floor(i / 4) * 0.37, 1 - (by + 2 + (nrm.getY(i) > 0.5 ? 0.05 : 0.55) * bh + (i % 2) * bh * 0.35) / PX);
  g.computeVertexNormals();
  k.add('timber', g, PAINT.stone);
  for (const s of [1, -1]) {
    const N = Math.max(2, Math.round(length / 1.5));
    k.sheet('stone', N, 2, (u, v) => { const z = -length * (s > 0 ? u : 1 - u), y = (-z / length) * rise, lo = Math.min(y - 0.3, k.ground(s * (hw + 0.4), z) - 0.4); return [s * (hw + 0.36 + (1 - v) * 0.1), lo + (y + 0.12 - lo) * v, z, z + 30, lo + (y - lo) * v + 40]; }, PAINT.white);
    k.sweep('granite', [[s * (hw + 0.16), 0.16, 0.1], [s * (hw + 0.16), rise + 0.16, -length]], 0.42, 0.3, PAINT.stone);
  }
}

/** Walls between posts: a wall core, dark posts per bay and one panel per bay. bays: strings of band letters per side. */
const PANEL = { s: ['shoji', 1.95], d: ['dark', 1.95], l: ['lattice', 1.95], b: ['boards', 2.2] };
function walls(k, { w, d, h, y = 0, z = 0, bays, wall = PAINT.plaster, trim = PAINT.dark, skirt = 0.75 }) {
  k.box('plaster', w, h, d, 0, y, z, wall);
  if (skirt) k.box('boards', w + 0.05, skirt, d + 0.05, 0, y, z, trim);
  const sides = [[bays[0], w, 0, 0, d / 2], [bays[1], d, Math.PI / 2, w / 2, 0], [bays[2], w, Math.PI, 0, -d / 2], [bays[3], d, -Math.PI / 2, -w / 2, 0]];
  for (const [row, len, ry, cx, cz] of sides) {
    const c = Math.cos(ry), s = Math.sin(ry), n = row.length, bw = len / n, put = (u, out) => [cx + c * u + s * out, cz - s * u + c * out + z];
    [...row].forEach((ch, i) => {
      const p = PANEL[ch], u = (i + 0.5) * bw - len / 2;
      if (p) { const [x, zz] = put(u, 0.02), up = ch === 'd' || ch === 's' ? 0.06 : 0; k.box(p[0], bw - 0.14, p[1], 0.07, x, y + up, zz, ch === 'b' ? trim : PAINT.white, { ry }); }
    });
    for (let i = 0; i <= n; i++) { const [x, zz] = put(i * bw - len / 2, 0.02); k.box('wood', 0.14, h, 0.14, x, y, zz, trim, { ry }); }
    for (const yy of [2.03, h - 0.16]) { const [x, zz] = put(0, 0.04); k.box('wood', len + 0.16, 0.13, 0.12, x, y + yy, zz, trim, { ry }); }
  }
}

/** Village house on its stone base (y = 0 is the floor of the yard). */
export function house(k, { w = 7.3, d = 5.5, floors = 1, front = 'sdls', wall = 'plaster', hip = 0, awning = true }) {
  const trim = k.rnd() < 0.5 ? PAINT.dark : PAINT.grey, color = PAINT[wall], n = Math.max(2, Math.round(d / 1.82)), sideBays = 'bs.d'.slice(0, n).padEnd(n, '.');
  const h = 2.75, y = 0.35;
  k.box('stone', w + 0.3, y + 0.1, d + 0.3, 0, -0.1, 0, PAINT.stone);
  walls(k, { w, d, h, y, bays: [front, sideBays, 'bdbdbd'.slice(0, front.length), sideBays], wall: color, trim });
  if (awning) lean(k, w + 0.7, y + h + 0.05, 0.62, d / 2, d / 2 + 1.35, trim);
  k.box('wood', w * 0.55, 0.12, 0.75, -w * 0.18, y - 0.02, d / 2 + 0.45, trim); // bench along the front
  let top = y + h;
  if (floors > 1) {
    const f2 = 2.35, up = { w: w - 0.6, d: d - 0.5 };
    k.box('plaster', up.w, f2, up.d, 0, top, 0, color);
    const m = front.length;
    for (const s of [1, -1]) for (let i = 0; i < m; i++) if (i % 3 !== 1 || s > 0) { const bw = up.w / m; k.box(s > 0 && (i + floors) % 4 !== 0 ? 'shoji' : 'dark', bw - 0.2, 1.15, 0.07, (i + 0.5) * bw - up.w / 2, top + 0.75, s * (up.d / 2 + 0.02), PAINT.white, { ry: s > 0 ? 0 : Math.PI }); }
    for (const s of [1, -1]) for (let i = 0; i <= m; i++) k.box('wood', 0.13, f2, 0.13, (i / m - 0.5) * up.w, top, (s * up.d) / 2, trim);
    for (const s of [1, -1]) k.box('dark', 0.07, 1, 1.5, s * (up.w / 2 + 0.02), top + 0.85, 0, PAINT.white);
    k.box('wood', up.w + 0.12, 0.13, up.d + 0.12, 0, top + 0.6, 0, trim);
    k.box('wood', up.w + 0.12, 0.13, up.d + 0.12, 0, top + f2 - 0.13, 0, trim);
    top += f2;
  }
  const W = w + 1.5, D = d + 1.7, rise = D * 0.29;
  if (hip === 0) for (const s of [1, -1]) k.sheet('plaster', 6, 1, (u, v) => { const zz = (0.5 - u) * d * s, t = 1 - Math.abs(zz) / (D / 2); return [s * (w / 2 - 0.3), v ? top - 0.12 + rise * (0.6 * t + 0.4 * t * t) : top - 0.3, zz, zz + 5, 0.3 + 0.7 * v]; }, color);
  roof(k, { w: W, d: D, y: top - 0.1, rise, ridge: w / 2 - 0.4, hip, trim, gableColor: color, lift: 0.14 });
  // Door lamp, firewood under the eave, a water barrel.
  const lx = w * 0.32;
  paperLantern(k, lx, y + 2.1, d / 2 + 0.9, k.rnd() < 0.5, 0.9);
  k.lamp(lx, y + 1.7, d / 2 + 0.95, 6.5, 1, 0);
  for (let i = 0; i < 12; i++) k.post('wood', 0.09, 0.09, 0.5, -w / 2 - 0.62, 0.1 + Math.floor(i / 4) * 0.17, -d * 0.2 + (i % 4) * 0.19, PAINT.grey, { seg: 6, rz: -Math.PI / 2 });
  k.post('wood', 0.3, 0.33, 0.75, w / 2 + 0.55, 0, d * 0.3, PAINT.grey, { seg: 10 });
}

/** Tea house: hipped gable roof, paper walls all around, veranda with rail, blue door cloth. Floor yard at y = 0. */
export function teaHouse(k, { w = 8.6, d = 5.2 }) {
  const y = 0.55, h = 2.7, trim = PAINT.dark, deck = 1.35;
  for (let i = 0; i <= 6; i++) for (const zz of [d / 2 + deck - 0.15, -d / 2]) k.box('granite', 0.32, 0.3, 0.32, (i / 6 - 0.5) * (w + 2), -0.08, zz, PAINT.stone);
  for (let i = 0; i <= 6; i++) k.box('wood', 0.14, y, 0.14, (i / 6 - 0.5) * (w + 2), 0, d / 2 + deck - 0.15, trim);
  k.box('boards', w + 2.3, 0.12, d + deck * 2, 0, y - 0.12, 0, PAINT.grey);
  k.box('wood', w + 2.34, 0.16, 0.08, 0, y - 0.15, d / 2 + deck, trim);
  walls(k, { w, d, h, y, bays: ['sslss', 'sls', 'bbdbb', 'sls'], wall: PAINT.ochre, trim, skirt: 0.3 });
  // Veranda posts and rail, open in the middle.
  const zf = d / 2 + deck - 0.12, W = w + 2.1;
  for (const u of [-0.5, -0.27, -0.12, 0.12, 0.27, 0.5]) k.box('wood', 0.13, h, 0.13, u * W, y, zf, trim);
  k.box('wood', W + 0.4, 0.16, 0.14, 0, y + h - 0.12, zf, trim);
  for (const [a, b] of [[-0.5, -0.12], [0.12, 0.5]]) for (const yy of [0.42, 0.72]) k.bar('wood', [a * W, y + yy, zf], [b * W, y + yy, zf], 0.07, 0.07, trim);
  for (const s of [1, -1]) for (const yy of [0.42, 0.72]) k.bar('wood', [s * W / 2, y + yy, zf], [s * W / 2, y + yy, -d / 2], 0.07, 0.07, trim);
  for (let i = 0; i < 3; i++) k.box('granite', 1.9, 0.2, 0.42, 0, i * 0.18 - 0.02, zf + 1.1 - i * 0.36, PAINT.stone);
  for (let i = 0; i < 4; i++) k.box('wood', 0.42, 0.75, 0.02, (i - 1.5) * 0.46, y + 1.65, zf - 0.02, lin(0.05, 0.09, 0.24)); // door cloth
  roof(k, { w: w + 4.3, d: d + deck * 2 + 1.5, y: y + h, rise: 2.7, ridge: w * 0.34, hip: 0.5, lift: 0.4, trim });
  for (const u of [-0.42, -0.34, 0.34, 0.42]) paperLantern(k, u * W, y + h - 0.12, zf + 0.2, u % 0.42 === 0, 1.05);
  for (const s of [1, -1]) k.lamp(s * 0.38 * W, y + 1.9, zf + 0.5, 8, 1.2, 0);
}

/** Red paper umbrella with a bench under a red cloth. */
export function umbrella(k, x, y, z, ry = 0) {
  k.post('wood', 0.035, 0.03, 2.75, x, y, z, PAINT.dark, { seg: 6 });
  const n = 16, R = 1.45;
  k.sheet('wood', n, 2, (u, v) => { const a = u * Math.PI * 2, r = R * (1 - v); return [x + Math.sin(a) * r, y + 2.12 + 0.52 * v ** 0.85, z + Math.cos(a) * r, u * 8, v]; }, PAINT.red);
  k.sheet('rafters', n, 1, (u, v) => { const a = u * Math.PI * 2, r = R * (1 - v); return [x + Math.sin(a) * r, y + 2.1 + 0.5 * v, z + Math.cos(a) * r, u * 6, v]; }, lin(0.8, 0.3, 0.14), { flip: true });
  const c = Math.cos(ry), s = Math.sin(ry), bx = x + c * 0.2 + s * 0.75, bz = z - s * 0.2 + c * 0.75;
  k.box('wood', 1.7, 0.05, 0.62, bx, y + 0.42, bz, lin(0.62, 0.045, 0.03), { ry });
  k.box('wood', 1.72, 0.2, 0.64, bx, y + 0.24, bz, lin(0.5, 0.035, 0.025), { ry });
  for (const e of [1, -1]) k.box('wood', 0.08, 0.26, 0.5, bx + e * c * 0.7, y, bz - e * s * 0.7, PAINT.dark, { ry });
}

/** Low fence of split bamboo from a to b [x, z]. */
export function bambooFence(k, a, b, y = 0, h = 0.85) {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.round(len / 0.2);
  for (let i = 0; i <= n; i++) { const t = i / n, post = i % 9 === 0; k.post('wood', post ? 0.05 : 0.028, post ? 0.05 : 0.028, h + (post ? 0.15 : 0), a[0] + (b[0] - a[0]) * t, y, a[1] + (b[1] - a[1]) * t, post ? PAINT.dark : PAINT.bamboo, { seg: 5 }); }
  for (const f of [0.3, 0.8]) k.bar('wood', [a[0], y + h * f, a[1]], [b[0], y + h * f, b[1]], 0.05, 0.05, PAINT.bamboo);
}

/** Shrine hall on a podium: red posts, white walls, lattice doors, straw rope, big hipped gable roof with crossed finials. */
export function shrine(k, { w = 5.5, d = 4.4 }) {
  const y = 0.85, h = 2.85, deck = 1.1;
  k.box('stone', w + 1.4, 0.6, d + 1.4, 0, -0.25, 0, PAINT.white);
  for (let i = 0; i <= 4; i++) for (const s of [1, -1]) k.box('wood', 0.2, y - 0.35, 0.2, (i / 4 - 0.5) * (w + 1.7), 0.32, s * (d / 2 + deck - 0.25), PAINT.red);
  k.box('boards', w + deck * 2, 0.14, d + deck * 2, 0, y - 0.14, 0, PAINT.grey);
  walls(k, { w, d, h, y, bays: ['lll', '.b.', 'bbb', '.b.'], trim: PAINT.red, skirt: 0 });
  const zf = d / 2 + deck - 0.14, xw = w / 2 + deck - 0.14;
  for (const s of [1, -1]) {
    for (const yy of [0.36, 0.72]) { k.bar('wood', [s * xw, y + yy, zf], [s * 0.95, y + yy, zf], 0.08, 0.08, PAINT.red); k.bar('wood', [s * xw, y + yy, zf], [s * xw, y + yy, -zf], 0.08, 0.08, PAINT.red); }
    for (const x of [xw, 0.95]) { k.box('wood', 0.12, 0.9, 0.12, s * x, y, zf, PAINT.red); k.box('wood', 0.14, 0.06, 0.14, s * x, y + 0.9, zf, PAINT.black); }
    k.post('wood', 0.13, 0.13, y + h - 0.1, s * (w / 2 - 0.1), 0.3, zf + 0.95, PAINT.red, { seg: 10 }); // porch posts
  }
  k.box('wood', w + 0.9, 0.26, 0.2, 0, y + h - 0.22, zf + 0.95, PAINT.red);
  for (let i = 0; i < 5; i++) k.box('wood', 1.8, 0.17, 0.32, 0, i * 0.17, zf + 1.5 - i * 0.3, PAINT.grey);
  k.box('wood', 1.3, 0.62, 0.5, 0, y, d / 2 + 0.42, PAINT.dark); // offering box
  // Straw rope with folded paper, thicker in the middle.
  for (let i = 0; i < 6; i++) { const at = (q) => [(q / 6 - 0.5) * (w - 0.5), y + h - 0.45 - 0.22 * (1 - (q / 3 - 1) ** 2), zf + 0.98], t = 0.26 - 0.055 * Math.abs(i - 2.5); k.bar('rope', at(i), at(i + 1), t, t, PAINT.white); }
  for (const u of [-0.3, -0.1, 0.1, 0.3]) for (let j = 0; j < 3; j++) k.box('plaster', 0.15, 0.2, 0.015, u * w + (j % 2) * 0.07, y + h - 1.0 - j * 0.17, zf + 1, PAINT.white, { rz: 0.15 });
  const top = y + h + 0.12, rise = 3, ridge = w * 0.36, D = d + deck * 2 + 2.9;
  k.box('wood', w + 0.8, 0.2, d + 0.8, 0, top - 0.2, 0, PAINT.red);
  roof(k, { w: w + 3.9, d: D, y: top - 0.1, rise, ridge, hip: 0.45, lift: 0.55, trim: PAINT.red, tint: lin(0.52, 0.62, 0.6), gable: 'lattice', gableColor: PAINT.gold });
  for (const s of [1, -1]) for (const q of [1, -1]) k.box('wood', 0.1, 2, 0.17, s * (ridge - 0.12), top + rise - 0.25, 0, PAINT.dark, { rx: q * 0.62 });
  for (let i = 0; i < 5; i++) k.post('wood', 0.13, 0.13, 1.1, (i / 4 - 0.5) * ridge * 1.4, top + rise + 0.5, -0.55, PAINT.dark, { rx: Math.PI / 2 });
  for (const s of [1, -1]) paperLantern(k, s * (w / 2 - 0.7), y + h - 0.3, zf + 0.9, true, 1.5);
  k.lamp(0, y + 1.9, zf + 1.2, 9, 1.5, 0.05);
}

/** Bell tower: four posts leaning in, tie beams, a bronze bell and its hanging striker, heavy curved roof. */
export function bellTower(k) {
  const s0 = 1.75, h = 3.7, trim = PAINT.dark;
  for (const x of [1, -1]) for (const z of [1, -1]) {
    k.box('granite', 0.62, 0.3, 0.62, x * s0, -0.06, z * s0, PAINT.stone);
    k.post('wood', 0.17, 0.15, h + 0.1, x * s0, 0.2, z * s0, trim, { seg: 10, rz: x * 0.06, rx: -z * 0.06 });
  }
  for (const [y, inset, t] of [[0.75, 0.05, 0.2], [2.75, 0.17, 0.22], [h, 0.22, 0.3]]) for (const s of [1, -1]) {
    k.box('wood', 2 * s0 + 0.55, t, 0.14, 0, y, s * (s0 - inset), trim);
    k.box('wood', 0.14, t, 2 * s0 + 0.55, s * (s0 - inset), y + 0.03, 0, trim);
  }
  k.box('wood', 0.26, 0.3, 2 * s0 + 0.2, 0, h - 0.05, 0, trim);
  const bell = new THREE.LatheGeometry([[0.0, 1.32], [0.2, 1.3], [0.36, 1.18], [0.41, 1.0], [0.43, 0.72], [0.45, 0.7], [0.45, 0.66], [0.44, 0.64], [0.47, 0.34], [0.5, 0.32], [0.5, 0.27], [0.49, 0.25], [0.54, 0.04], [0.54, 0], [0.45, 0], [0.38, 0.6], [0, 1.1]].map(([r, y]) => new THREE.Vector2(r * 1.05, y * 1.05)), 18);
  const uv = bell.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 1.5, 1 - (840 + uv.getY(i) * 80) / PX);
  k.add('timber', bell, PAINT.bronze, 0, 2.0, 0);
  k.post('wood', 0.05, 0.05, 0.36, 0, 3.36, 0, PAINT.bronze);
  k.post('wood', 0.11, 0.11, 1.9, 0.75, 2.42, 0, PAINT.grey, { rz: -Math.PI / 2 }); // striker
  for (const x of [1.1, 2.3]) k.bar('rope', [x, 2.45, 0], [x * 0.85, h, 0], 0.03, 0.03, PAINT.white);
  roof(k, { w: 6, d: 6, y: h + 0.32, rise: 2.35, ridge: 1.35, hip: 0.55, lift: 0.5, trim });
  k.lamp(0, 1.7, 0, 7, 0.9, 0.02);
}

/** Stone fence: short posts with two rails from a to b [x, z]. */
export function stoneFence(k, a, b, y = 0) {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(len / 0.55));
  for (let i = 0; i <= n; i++) k.box('granite', 0.17, 0.95, 0.17, a[0] + ((b[0] - a[0]) * i) / n, y, a[1] + ((b[1] - a[1]) * i) / n, PAINT.stone);
  for (const h of [0.35, 0.72]) k.bar('granite', [a[0], y + h, a[1]], [b[0], y + h, b[1]], 0.1, 0.13, PAINT.stone);
}

/** Rope bridge from (0, 0, 0) to (0, rise, -length): sagging planks, hand ropes, posts and anchors at both ends. */
export function ropeBridge(k, { length, rise }) {
  const sag = length * 0.045, at = (t) => [rise * t - 4 * sag * t * (1 - t), -length * t], wide = 0.72, wood = PAINT.grey, n = Math.round(length / 0.3), hand = (t) => 1.15 + 1.1 * (2 * t - 1) ** 4;
  for (let i = 0; i < n; i++) {
    if (k.rnd() < 0.04) continue; // a plank is missing here and there
    const t = (i + 0.5) / n, [y, z] = at(t), slope = Math.atan2(at(t + 0.01)[0] - at(t - 0.01)[0], 0.02 * length);
    k.box('wood', wide * 2 + (k.rnd() - 0.5) * 0.16, 0.05, 0.23, (k.rnd() - 0.5) * 0.05, y, z, wood.clone().multiplyScalar(0.7 + k.rnd() * 0.6), { rx: slope, ry: (k.rnd() - 0.5) * 0.05 });
  }
  const curve = (x, lift) => Array.from({ length: 17 }, (_, i) => { const t = i / 16, [y, z] = at(t); return [x, y + (typeof lift === 'number' ? lift : lift(t)), z]; });
  for (const s of [1, -1]) {
    k.sweep('rope', curve(s * wide, -0.03), 0.075, 0.075, PAINT.ochre);
    k.sweep('rope', curve(s * (wide + 0.08), hand), 0.07, 0.07, PAINT.ochre);
    k.sweep('rope', curve(s * (wide + 0.05), (t) => hand(t) * 0.52), 0.035, 0.035, PAINT.ochre);
    const m = Math.round(length / 0.95);
    for (let i = 0; i < m; i++) { // hangers in a zigzag
      const t = (i + 0.5) / m, u = t + 0.5 / m, [y, z] = at(t), [y2, z2] = at(u);
      k.bar('rope', [s * wide, y, z], [s * (wide + 0.08), y + hand(t), z], 0.028, 0.028, PAINT.ochre);
      k.bar('rope', [s * (wide + 0.08), y + hand(t), z], [s * wide, y2, z2], 0.02, 0.02, PAINT.ochre);
    }
    for (const [t, dir] of [[0, 1], [1, -1]]) {
      const [y, z] = at(t);
      k.post('wood', 0.15, 0.12, 3.3, s * (wide + 0.16), y - 0.6, z + dir * 0.1, PAINT.dark, { seg: 9 });
      k.post('rope', 0.17, 0.17, 0.3, s * (wide + 0.16), y + 2.1, z + dir * 0.1, PAINT.ochre, { seg: 9 });
      k.bar('rope', [s * (wide + 0.16), y + 2.25, z + dir * 0.1], [s * (wide + 0.3), y + 0.05, z + dir * 1.9], 0.06, 0.06, PAINT.ochre);
    }
  }
  for (const [t, dir] of [[0, 1], [1, -1]]) { const [y, z] = at(t); k.box('wood', wide * 2 + 0.95, 0.15, 0.15, 0, y + 2.38, z + dir * 0.1, PAINT.dark); }
}

/** Open shelter with a pyramid roof, 2.8 m square. */
export function shelter(k) {
  for (const x of [1, -1]) for (const z of [1, -1]) k.box('wood', 0.16, 2.45, 0.16, x * 1.25, 0, z * 1.25, PAINT.dark);
  for (const s of [1, -1]) { k.box('wood', 2.9, 0.16, 0.12, 0, 2.3, s * 1.25, PAINT.dark); k.box('wood', 0.12, 0.16, 2.9, s * 1.25, 2.3, 0, PAINT.dark); }
  k.box('wood', 2.5, 0.07, 0.4, 0, 0.42, -1.05, PAINT.grey);
  roof(k, { w: 4.3, d: 4.3, y: 2.45, rise: 1.5, ridge: 0.02, hip: 1, lift: 0.3 });
  paperLantern(k, 0, 2.4, 1.3, true, 1.1);
  k.lamp(0, 1.9, 1, 7, 1, 0);
}

/** Boulder of about radius r with broken faces. */
export function boulder(k, x, y, z, r, color, squash = 0.8) {
  const seed = Math.floor(k.rnd() * 900), g0 = new THREE.IcosahedronGeometry(1, r > 1 ? 2 : 1), p = g0.attributes.position, v = V(0, 0, 0);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    // Cut by a few random planes: flat broken faces instead of a ball.
    let q = 1; for (let c = 0; c < 7; c++) { const a = seed + c * 2.4, n = V(Math.sin(a * 1.7), Math.cos(a * 2.3) * 0.8, Math.cos(a * 1.1)).normalize(), dd = v.dot(n); if (dd > 0.62) q = Math.min(q, 0.62 / dd); }
    v.multiplyScalar(r * q * (0.92 + 0.3 * fbm2(v.x * 1.7 + seed, v.z * 1.7 + v.y, 3, 0, 5)));
    p.setXYZ(i, v.x, v.y * squash, v.z);
  }
  rockSkin(g0); k.add('rock', g0, color, x, y, z, 0, k.rnd() * 6.28, 0);
}
/** Normals per face and photo uv from the side the face looks to (needs a geometry without index). */
function rockSkin(g) {
  g.computeVertexNormals();
  const p = g.attributes.position, n = g.attributes.normal, uv = new THREE.BufferAttribute(new Float32Array(p.count * 2), 2);
  for (let i = 0; i < p.count; i++) {
    const f = i - (i % 3), ax = Math.abs(n.getX(f)), ay = Math.abs(n.getY(f)), az = Math.abs(n.getZ(f));
    const [a, b] = ay > ax && ay > az ? [p.getX(i), p.getZ(i)] : ax > az ? [p.getZ(i), p.getY(i)] : [p.getX(i), p.getY(i)];
    uv.setXY(i, a / PHOTO.rock, b / PHOTO.rock);
  }
  g.setAttribute('uv', uv);
}

/**
 * Rock of the waterfall, local z towards the road and x towards the arriving driver: a front face from the wall line, a shelf
 * with the pool, the main face and a rounded back that sinks into the slope. The far side stands forward and high, the near
 * side falls back and low, so the fall opens to the driver. s: { half, bend (how far the ends step back), front, pool, face,
 * lip, back } in local metres.
 * @returns {(x: number, v: number) => number[]} point [x, y, z] of the surface, v from the foot (0) over the top (1)
 */
export function cliff(k, s, quality) {
  const NX = quality === 'low' ? 30 : 56, NV = quality === 'low' ? 24 : 44, bump = (x, w) => Math.exp(-((x / w) ** 4));
  const at = (x0, v) => {
    const e = Math.abs(x0) / s.half, front = s.front - s.bend * e * e, fade = 1 - e ** 3.4, notch = bump(x0, 2.2), n = noise2(x0 * 0.4 + 7, 1, 0, 3);
    const crest = s.lip + (1 - notch) * (x0 < 0 ? 2.6 + 1.8 * n - 2.5 * e : 1.1 - 7.4 * smooth(3, 9.5, x0) + n), shelf = s.pool + (1 - bump(x0, 4.4)) * (0.7 + 1.6 * noise2(x0 * 0.4, 5, 0, 9)), face = s.face + faceSkew(x0);
    // Way over the rock: [share of v, z, y]
    const P = [[0, front - 0.05, -1.2], [0.2, front - 0.5, shelf * 0.96], [0.29, front - 1.2, shelf - notch * 0.35], [0.35, Math.min(front - 1.5, face + 0.25), shelf - notch * 0.45], [0.7, face - 0.55, Math.max(shelf, crest * 0.95)], [0.77, face - 1.5, crest], [0.88, (face + s.back) / 2 - 1, crest * 0.94], [1, s.back, 0]];
    let i = 1; while (i < P.length - 1 && v > P[i][0]) i++;
    const [v0, z0, y0] = P[i - 1], [v1, z1, y1] = P[i], t = (v - v0) / (v1 - v0), g = k.ground(x0, z0 + (z1 - z0) * t) - 0.7;
    let z = z0 + (z1 - z0) * t, y = v === 1 ? g : Math.max(g, g + (y0 + (y1 - y0) * t - g) * fade); // the ends sink into the slope
    if (v < 0.04 || v > 0.98) return [x0, y, z];
    // Broken rock: big lumps, tilted beds that step back one above the other, and deep upright cracks.
    const calm = 1 - 0.88 * notch, bed = y * 0.62 + x0 * 0.1 + 0.9 * noise2(x0 * 0.3, 2, 0, 41), step = bed - Math.floor(bed), crack = Math.max(0, 1 - Math.abs(noise2(x0 * 0.55 + y * 0.07, y * 0.12, 0, 57) - 0.5) * 11);
    const rough = ((fbm2(x0 * 0.45 + 3, y * 0.4 + z * 0.25, 3, 0, 71) - 0.5) * 2.4 + 0.75 * (0.5 - step) + 0.5 * (noise2(Math.floor(bed) * 3.7, x0 * 0.45, 0, 5) - 0.5) - 1.1 * crack) * calm;
    z = Math.min(front - 0.05, z + rough * (v < 0.35 ? 0.4 : 1));
    y += (rough * 0.35 + (fbm2(x0 * 0.9, z * 0.9, 2, 0, 19) - 0.5) * 1.1 * calm) * fade * (v > 0.18 ? 1 : 0);
    return [x0 + (noise2(y * 0.8, x0 + 4, 0, 13) - 0.5) * 0.6 * calm, y, z];
  };
  // Wet and dark beside the water, dry and pale further out: one piece per tone, the colour is per piece.
  const tones = [[lin(0.42, 0.46, 0.45), []], [lin(0.72, 0.76, 0.7), []], [lin(1, 1.02, 0.92), []]], grid = [];
  const tri = (a, b, c) => { const x = Math.abs((a[0] + b[0] + c[0]) / 3) + (noise2(a[1] * 1.3, a[0] * 1.3, 0, 23) - 0.5) * 2.4; tones[x < 2.6 ? 0 : x < 4.4 ? 1 : 2][1].push(...a, ...b, ...c); };
  for (let j = 0; j <= NV; j++) grid.push(Array.from({ length: NX + 1 }, (_, i) => at((i / NX * 2 - 1) * s.half, j / NV)));
  for (let j = 0; j < NV; j++) for (let i = 0; i < NX; i++) { const a = grid[j][i], b = grid[j][i + 1], c = grid[j + 1][i], d = grid[j + 1][i + 1]; if ((i + j) % 2) { tri(a, b, c); tri(c, b, d); } else { tri(a, b, d); tri(a, d, c); } }
  for (const [color, pos] of tones) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    rockSkin(g); k.add('rock', g, color);
  }
  return at;
}
/** How far the main face of the waterfall steps forward at x: it looks half towards the arriving driver. */
export const faceSkew = (x) => -0.55 * Math.max(-6, Math.min(4, x));
