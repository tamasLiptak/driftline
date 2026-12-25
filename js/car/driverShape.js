// The driver as seen from outside, through the glass: closed helmet, balaclava, racing jacket, belts, folded arms, two fists. One
// skinned mesh per car and one draw call; geometry and pictures are made once per car model and shared by every car of that kind.
//
// Everything is modelled where it sits in the car, with the hands at 9 and 3 o'clock: the rest pose is somebody at the wheel, so the
// elbows are bent already and the skin has little left to do. Colours, stripes, panel lines and the small folds are painted into two
// small pictures by code (`cover` and `pack`), the big shapes are geometry. The light is that of the cabin (cabinMaterial.js): it
// comes in through the windows of this very car.
import * as THREE from 'three';
import { cabinLight, cabinMaterial } from './cabinMaterial.js';

const UPPER = 0.29, FORE = 0.27;                 // m, as js/car/arm.js
const WRIST = new THREE.Vector3(0, 0.03, 0.105); // hand space: where the forearm ends
const RIM = 0.17, TUBE = 0.0175, TILT = -0.38;   // steering wheel, as js/car/cockpit.js
const GRIP = 0.2;                                // rad above 9 and 3 o'clock, just over the spokes
const SHELL = { top: 0.142, low: 0.135, wide: 0.125 }; // m, helmet around its middle, which is at the height of the eyes
const LAP = 0.2, LEAN = 0.309;                   // m from the cabin floor to the cushion; slope of the seat back
const { lerp, clamp } = THREE.MathUtils;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const bump = (x, at, w) => Math.exp(-(((x - at) / w) ** 2));

/**
 * Per car. Helmet: shell, band, line, dark; jacket: cloth, yoke, seam (cloth as the sleeve in arm.js); glove: suede, leather, accent;
 * belt; harness: two straps over the shoulders, else one from the pillar. The helmet is the lightest thing in the cabin and the
 * band carries the colour of the car.
 */
const LOOK = {
  raijinGt: { helmet: ['#b3b8c0', '#1b3f86', '#e6e9ee', '#15171c'], jacket: ['#2c2d31', '#2a3548', '#6c6e73'], glove: ['#4f4d4a', '#1d1c1d', '#1c3768'], belt: '#5a5d64', dash: ['#2c2f35', '#292b30'] },
  valkor: { helmet: ['#2a2c30', '#0f5a40', '#c9ccd0', '#141517'], jacket: ['#232427', '#a8501c', '#6c6e73'], glove: ['#3a3a3c', '#161617', '#c25a1c'], belt: '#2a2b2e', dash: ['#1f2023', '#2a2b2e'] },
  kaido86: { helmet: ['#c9c4b7', '#a3221b', '#24262b', '#16171a'], jacket: ['#2e3846', '#7d7a70', '#1d242e'], glove: ['#878177', '#232225', '#7c1b17'], belt: '#a8251d', harness: true, dash: ['#24262a', '#33373e'] },
  brawlerV8: { helmet: ['#bdb4a2', '#c25512', '#1b1c20', '#17181b'], jacket: ['#2d2d30', '#55534f', '#1a1a1c'], glove: ['#765638', '#241d19', '#8f3f12'], belt: '#c9641c', harness: true, dash: ['#1d1e21', '#26272b'] },
};

// ---- pictures -------------------------------------------------------------------------------------------------------------------

const WIDE = 256, HIGH = 288; // px
/** Places in both pictures, px: x, y, width, height. */
const AREA = { helmet: [0, 0, 192, 192], sleeve: [192, 0, 64, 128], glove: [192, 128, 56, 64], torso: [0, 192, 128, 96] };
const TONES = [136, 200]; // px, corner of the plain tones
/** One plain tone each: name → place in a grid of 16 px squares, roughness. */
const SWATCH = { visor: [0, 0, 0.07], rubber: [1, 0, 0.7], belt: [2, 0, 0.8], metal: [0, 1, 0.35], leather: [1, 1, 0.6], knit: [2, 1, 0.95], trousers: [0, 2, 0.95], rim: [1, 2, 0.75], dash: [0, 3, 0.8], panel: [1, 3, 0.7], dial: [2, 3, 0.3] };
const area = (name) => { const [x, y, w, h] = AREA[name]; return (u, v) => [(x + 0.5 + clamp(u, 0, 1) * (w - 1)) / WIDE, (y + 0.5 + clamp(v, 0, 1) * (h - 1)) / HIGH]; };
const swatch = (name) => { const [i, j] = SWATCH[name], at = [(TONES[0] + 8 + i * 16) / WIDE, (TONES[1] + 8 + j * 16) / HIGH]; return () => at; };

const rgb = (hex) => { const n = parseInt(hex.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
/** Lay `c` over `to`; a: 0..1. */
const over = (to, c, a) => { if (a > 0) { to[0] += (c[0] - to[0]) * a; to[1] += (c[1] - to[1]) * a; to[2] += (c[2] - to[2]) * a; } };
const line = (x, half, soft) => 1 - smooth(half - soft, half + soft, Math.abs(x));
const PIXEL = 0.0019; // m on the helmet: an edge fades over two of them, or it shows steps

/** Height in the picture of the helmet to height on the helmet and back: evenly spread over the dome. */
const shellY = (v) => (v > 0.5 ? SHELL.top * Math.sin((v - 0.5) * Math.PI) : (v - 0.5) * 2 * SHELL.low);
const shellV = (y) => (y > 0 ? 0.5 + Math.asin(Math.min(1, y / SHELL.top)) / Math.PI : 0.5 + y / SHELL.low / 2);

/** Paint of the helmet at a place on it (m, x from the middle outward), over the shell tone in `c`; h: the four tones. Both sides are alike. */
const HELMET_PAINT = {
  // Silver, a blue crown that sweeps down to the nape behind the visor, white lines along the edge and over the middle.
  raijinGt(c, h, x, y, z) {
    const edge = y - 0.054 - 0.4 * Math.min(0, z - 0.03);
    if (edge > -0.012) { over(c, h[1], smooth(-PIXEL, PIXEL, edge)); over(c, h[2], line(edge - 0.008, 0.0035, PIXEL)); over(c, h[3], line(edge + 0.0055, 0.0026, PIXEL)); }
    if (y > 0.05) over(c, h[2], line(x - 0.03, 0.006, PIXEL) * smooth(0.057, 0.064, y));
    if (z > 0 && y < -0.1) over(c, h[3], smooth(-0.104, -0.108, y) * smooth(0, 0.03, z));
  },
  // Dark grey, one broad green stripe off the middle line on each side between thin light ones, dark below the visor.
  valkor(c, h, x, y, z) {
    if (y > 0.02) { const top = smooth(0.02, 0.035, y), at = Math.abs(x) - 0.045 - 0.25 * Math.max(0, -z); over(c, h[1], line(at, 0.016, PIXEL) * top); over(c, h[2], line(at - 0.021, 0.0026, PIXEL) * top); }
    const low = y + 0.07 - 0.1 * Math.min(0, z);
    if (low < 0) over(c, h[3], smooth(PIXEL, -PIXEL, low));
  },
  // Eighties: warm white, a red band over the middle between two dark lines and one round the chin.
  kaido86(c, h, x, y, z) {
    if (y > 0.04) { const top = smooth(0.04, 0.05, y); over(c, h[1], line(x, 0.027, PIXEL) * top); over(c, h[2], line(x - 0.035, 0.0034, PIXEL) * top); }
    const low = y + 0.064 - 0.12 * Math.min(0, z);
    if (Math.abs(low) < 0.025) { over(c, h[1], line(low, 0.011, PIXEL)); over(c, h[2], line(low - 0.0175, 0.003, PIXEL)); }
  },
  // Bone, an orange band between dark lines over the middle; dark below a line that climbs to the back, an orange edge above it.
  brawlerV8(c, h, x, y, z) {
    if (y > 0.04) { const top = smooth(0.04, 0.05, y); over(c, h[1], line(x, 0.03, PIXEL) * top); over(c, h[2], line(x - 0.04, 0.005, PIXEL) * top); }
    const low = y + 0.062 + 0.3 * Math.min(0, z + 0.01);
    if (low < 0.02) { over(c, h[2], smooth(PIXEL, -PIXEL, low)); over(c, h[1], line(low - 0.0085, 0.0055, PIXEL)); }
  },
};

const FOLD = 0.0048; // m, height of a small fold
/**
 * How far the cloth stands out in its small folds, in units of FOLD: over chest and back (u from the middle of the front to that of the
 * back) and along the sleeve (u from inside to outside), with the size of the picture on the body (m).
 */
const FOLDS = {
  torso: { size: [0.42, 0.34], at: (u, v) => Math.sin((v - 0.62 + 0.9 * (u - 0.42)) * 34) * bump(u, 0.45, 0.2) * smooth(0.02, 0.2, v) * smooth(0.95, 0.75, v) // from the armpit down to the belt
    + Math.sin((v * 5 + 0.35 * Math.sin(u * 9)) * 2 * Math.PI) * smooth(0.5, 0.15, v) },
  sleeve: { size: [0.17, 0.6], at: (u, v) => (1 - 0.75 * smooth(0.25, 0.9, u)) * Math.sin((v - 0.05 * Math.sin(u * 5)) * 95) * bump(v, 0.55, 0.12)
    + 0.6 * Math.sin((v * 9 + u * 1.7) * 2 * Math.PI) * (bump(v, 0.93, 0.09) + bump(v, 0.2, 0.12)) },
};

/** Walk over the pixels of an area: f(number of the pixel, u, v). */
function each(name, f) {
  const [x0, y0, w, h] = AREA[name];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) f((y0 + y) * WIDE + x0 + x, x / (w - 1), y / (h - 1));
}
/** Walk over the squares of plain tones: f(number of the pixel, name). */
function eachSwatch(f) {
  for (const [name, [col, row]] of Object.entries(SWATCH)) for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) f((TONES[1] + row * 16 + y) * WIDE + TONES[0] + col * 16 + x, name);
}
function picture(data, srgb) {
  const t = new THREE.DataTexture(data, WIDE, HIGH);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

/** Colour of everything on the driver of one car. `folds`: height of the cloth at every pixel, from paintPack(). */
function paintCover(id, folds) {
  const { helmet, jacket, glove, belt, dash } = LOOK[id], data = new Uint8Array(WIDE * HIGH * 4).fill(255), c = [0, 0, 0];
  const put = (i) => { data[i * 4] = c[0]; data[i * 4 + 1] = c[1]; data[i * 4 + 2] = c[2]; };
  const set = (from) => { c[0] = from[0]; c[1] = from[1]; c[2] = from[2]; };
  const h = helmet.map(rgb), [cloth, yoke, seam] = jacket.map(rgb), [suede, leather, accent] = glove.map(rgb), dark = h[3], paint = HELMET_PAINT[id];
  const [, , wide, high] = AREA.helmet, ways = Array.from({ length: wide }, (_, i) => around(i / (wide - 1) * Math.PI));
  for (let j = 0; j < high; j++) {
    const y = shellY(j / (high - 1)), ring = shellRing(y);
    for (let k = 0; k < wide; k++) {
      const [s, w] = ways[k], x = ring[0] * s, z = (w > 0 ? ring[1] : ring[2]) * w;
      set(h[0]);
      paint(c, h, x, y, z);
      if (Math.abs(z - 0.012) < 0.016 && Math.abs(y) < 0.02) { const r = Math.sqrt((z - 0.012) ** 2 + (y - 0.002) ** 2); over(c, dark, line(r, 0.0135, PIXEL)); over(c, h[2], line(r - 0.008, 0.0016, PIXEL)); } // pivot of the visor
      if (z > 0.05 && y < -0.08) over(c, dark, line(y + 0.09, 0.0045, PIXEL) * line(x - 0.036, 0.018, PIXEL)); // slots in the chin bar
      put(j * WIDE + k);
    }
  }
  each('torso', (i, u, v) => {
    const edge = v - 0.79 + 0.06 * Math.cos(u * 2 * Math.PI);
    set(cloth);
    over(c, yoke, smooth(-0.008, 0.008, edge)); over(c, seam, 0.7 * line(edge + 0.016, 0.006, 0.006)); // shoulders in the colour of the car
    over(c, dark, 0.9 * line(u, 0.008, 0.004)); over(c, dark, 0.8 * smooth(0.958, 0.966, v)); // zip and collar
    over(c, dark, 0.3 * smooth(0.1, -0.9, folds[i]));
    put(i);
  });
  each('sleeve', (i, u, v) => {
    set(cloth);
    over(c, yoke, smooth(0.23, 0.22, v)); over(c, seam, 0.7 * line(v - 0.236, 0.005, 0.005));
    over(c, dark, 0.35 * smooth(0.1, -0.9, folds[i]));
    over(c, dark, smooth(0.9, 0.905, v) * 0.7); // cuff
    put(i);
  });
  // v from the end at the wrist (0) over the back of the hand and the knuckles (0.5) to the finger tips (1), u from one side to the other.
  each('glove', (i, u, v) => {
    set(suede);
    over(c, leather, smooth(0.5, 0.53, v)); // fingers
    const pad = Math.max(Math.abs(v - 0.31) - 0.1, 0.45 * (Math.abs(u - 0.5) - 0.2 - 0.25 * v)); // leather on the back of the hand, piped
    over(c, accent, smooth(0.034, 0.024, pad)); over(c, leather, smooth(0.008, -0.002, pad));
    over(c, leather, line(v - 0.09, 0.05, 0.01)); // strap
    if (v > 0.44) for (const g of [0.25, 0.5, 0.75]) over(c, dark, 0.85 * line(u - g, 0.022, 0.02));
    put(i);
  });
  const tones = { visor: '#0a0c11', rubber: '#0d0e10', belt, metal: '#9a9ea4', leather: glove[1], knit: '#17181b', trousers: jacket[0], rim: '#1b1c20', dash: dash[0], panel: dash[1], dial: '#08090b' };
  eachSwatch((i, name) => { set(rgb(tones[name])); put(i); });
  return picture(data, true);
}

/** Slope of the small folds (x, y) and roughness: the same picture for all drivers. */
let pack = null;
function paintPack() {
  const data = new Uint8Array(WIDE * HIGH * 4).fill(255), folds = new Float32Array(WIDE * HIGH);
  const put = (i, sx, sy, r) => { data[i * 4] = 127.5 + 127 * clamp(sx, -1, 1); data[i * 4 + 1] = 127.5 + 127 * clamp(sy, -1, 1); data[i * 4 + 2] = r * 255; };
  each('helmet', (i) => put(i, 0, 0, 0.2));
  for (const [name, { size, at }] of Object.entries(FOLDS)) {
    const [, , w, h] = AREA[name], kx = FOLD * (w - 1) / size[0], ky = FOLD * (h - 1) / size[1];
    each(name, (i, u, v) => { folds[i] = at(u, v); });
    each(name, (i, u, v) => put(i, u < 1 ? (folds[i] - folds[i + 1]) * kx : 0, v < 1 ? (folds[i] - folds[i + WIDE]) * ky : 0, 0.9));
  }
  each('glove', (i, u, v) => put(i, 0, 0, v > 0.5 ? 0.6 : 0.8));
  eachSwatch((i, name) => put(i, 0, 0, SWATCH[name][2]));
  return { picture: picture(data, false), folds };
}

// ---- solids ---------------------------------------------------------------------------------------------------------------------

/** Collects closed solids: places, pictures, shade and up to two bones per vertex. Normals are smooth within a solid; a doubled vertex keeps an edge. */
class Solids {
  constructor() { this.p = []; this.n = []; this.uv = []; this.shade = []; this.si = []; this.sw = []; this.i = []; this.v0 = 0; this.i0 = 0; }
  get next() { return this.p.length / 3; }
  /** b: [bone, second bone, its share]; shade: 0 = in the open, 1 = no sky. */
  vert([x, y, z], [u, v], b, shade = 0) {
    this.p.push(x, y, z); this.uv.push(u, v); this.shade.push(Math.round(clamp(shade, 0, 1) * 255), 0);
    const w = Math.round((b[2] ?? 0) * 255);
    this.si.push(b[0], b[1] ?? 0, 0, 0); this.sw.push(255 - w, w, 0, 0);
    return this.next - 1;
  }
  /** Ends a solid: its faces are turned outwards by the volume they enclose, its normals are weighted by area. */
  close() {
    const { p, i } = this, o = this.v0 * 3, n = new Float64Array(p.length - o);
    let volume = 0;
    for (const adding of [false, true]) {
      for (let t = this.i0; t < i.length; t += 3) {
        const a = i[t] * 3, b = i[t + 1] * 3, c = i[t + 2] * 3;
        const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
        const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
        if (!adding) { volume += (p[a] - p[o]) * x + (p[a + 1] - p[o + 1]) * y + (p[a + 2] - p[o + 2]) * z; continue; }
        for (const k of [a, b, c]) { n[k - o] += x; n[k - o + 1] += y; n[k - o + 2] += z; }
      }
      if (!adding && volume < 0) for (let t = this.i0; t < i.length; t += 3) [i[t + 1], i[t + 2]] = [i[t + 2], i[t + 1]];
    }
    for (let k = 0; k < n.length; k += 3) { const l = Math.hypot(n[k], n[k + 1], n[k + 2]) || 1; this.n.push(127 * n[k] / l, 127 * n[k + 1] / l, 127 * n[k + 2] / l, 0); }
    this.v0 = this.next; this.i0 = i.length;
  }
  quad(a, b, c, d) { this.i.push(a, b, c, a, c, d); }
  /** Closed tube through n rings of m corners, capped at both ends. at(i, j) → place, uv(i, j), bone(i), shade(i, j). */
  loft(n, m, at, uv, bone, shade = () => 0) {
    const s = this.next;
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) this.vert(at(i, j), uv(i, j), bone(i), shade(i, j));
    for (let i = 0; i < n - 1; i++) for (let j = 0; j < m; j++) { const a = s + i * m + j, b = s + i * m + (j + 1) % m; this.quad(a, b, b + m, a + m); }
    for (const i of [0, n - 1]) {
      const mid = [0, 0, 0];
      for (let j = 0; j < m; j++) for (let k = 0; k < 3; k++) mid[k] += this.p[(s + i * m + j) * 3 + k] / m;
      const c = this.vert(mid, uv(i, m >> 1), bone(i), shade(i, 0));
      for (let j = 0; j < m; j++) { const a = s + i * m + j, b = s + i * m + (j + 1) % m; if (i) this.i.push(c, a, b); else this.i.push(c, b, a); }
    }
    this.close();
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(Int8Array.from(this.n, Math.round), 4, true));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('aCabin', new THREE.BufferAttribute(Uint8Array.from(this.shade), 2, true));
    g.setAttribute('skinIndex', new THREE.Uint8BufferAttribute(this.si, 4));
    g.setAttribute('skinWeight', new THREE.Uint8BufferAttribute(this.sw, 4, true));
    g.setIndex(new THREE.Uint16BufferAttribute(this.i, 1));
    return g;
  }
}

/** Outline of the shell at a height from the middle of the helmet: half width, reach to the front and to the back. */
function shellRing(y) {
  const round = y > 0 ? Math.max(0, 1 - (y / SHELL.top) ** 2.35) ** (1 / 2.2) : 1, low = y > 0 ? 0 : -y / SHELL.low;
  // Below the middle: the sides draw in a little, the chin bar stands forward, the nape goes in toward the neck.
  return [SHELL.wide * round * (1 - 0.13 * low * low), (0.141 + 0.012 * smooth(0, 0.6, low) - 0.01 * smooth(0.75, 1, low)) * round, (0.163 - 0.034 * low * low) * round];
}
/** Direction around the shell at an angle from the front (+ = left): shares of the half width and of the reach. */
const around = (angle) => { const s = Math.sin(angle), c = Math.cos(angle); return [Math.sign(s) * Math.abs(s) ** 0.93, Math.sign(c) * Math.abs(c) ** 0.93]; };
function shellAt(angle, y, out) {
  const [wide, front, back] = shellRing(y), [s, c] = around(angle);
  out[0] = wide * s; out[1] = y; out[2] = (c > 0 ? front : back) * c;
  return out;
}

const PORT = 1.36; // rad from the front, where the eye opening ends at the side
/** Edge of the eye opening at an angle from the front: [upper, lower] height. */
function port(angle) {
  const t = Math.min(1, Math.abs(angle) / PORT), round = 0.5 + 0.5 * Math.sqrt(Math.max(0, 1 - Math.max(0, (t - 0.72) / 0.28) ** 2.2));
  return [0.002 + (0.047 - 0.006 * t) * round, 0.002 - (0.041 - 0.008 * t) * round];
}

/** Helmet around `mid`: shell, rubber edge, dark visor, spoiler at the back, open below for the neck. */
function helmet(S, mid, bone) {
  const half = [0, 0.24, 0.48, 0.72, 0.94, 1.14, 1.255, PORT - 0.045, PORT, 1.62, 1.9, 2.2, 2.5, 2.8], angles = [...half, Math.PI, ...half.slice(1).reverse().map((a) => -a)];
  // Rows from the crown down. Level, of rows and of columns: 1 edge of the shell, 2 crest of the rubber, 3 visor.
  const level = [0, 0, 0, 0, 0, 1, 2, 3, 3, 3, 3, 2, 1, 0, 0, 0, 0, 0], n = level.length, m = angles.length, at = [0, 0, 0];
  const side = angles.map((a) => { const t = Math.abs(a); return t < PORT - 0.06 ? 3 : t < PORT - 0.02 ? 2 : t < PORT + 0.01 ? 1 : 0; });
  const place = (r, j) => {
    const a = angles[j], [hi, lo] = port(a), nape = smooth(1.5, 2.3, Math.abs(a)), e = 0.0065;
    const front = [0.138, 0.127, 0.108, 0.083, hi + 0.012, hi, hi - e * 0.6, hi - e, lerp(hi, lo, 0.36), lerp(hi, lo, 0.68), lo + e, lo + e * 0.6, lo, lo - 0.018, -0.082, -0.112, -0.133, -0.126];
    const back = [0.138, 0.127, 0.11, 0.09, 0.07, 0.054, 0.045, 0.036, 0.02, 0.004, -0.012, -0.026, -0.04, -0.056, -0.076, -0.094, -0.108, -0.1];
    const y = lerp(front[r], back[r], nape), l = Math.min(level[r], side[j]);
    shellAt(a, y, at);
    let off = l === 2 ? 0.003 : l === 3 ? -0.0035 : 0;
    off += 0.017 * smooth(1.75, 2.5, Math.abs(a)) * smooth(0.12, 0.062, y) * smooth(0.043, 0.053, y); // spoiler: rises, then breaks off
    off += 0.004 * smooth(0.9, 0.3, Math.abs(a)) * bump(y, -0.09, 0.025);                              // the chin bar has a ridge
    if (r === n - 2) off -= 0.007; if (r === n - 1) off -= 0.03;                                       // rolled under
    const k = 1 + off / (Math.hypot(at[0], at[2]) || 1);
    return [mid[0] + at[0] * k, mid[1] + y, mid[2] + at[2] * k];
  };
  const rows = level.map((_, r) => angles.map((__, j) => place(r, j)));
  // Each kind of surface gets vertices of its own, so its edges stay sharp.
  const made = { shell: [], visor: [], rubber: [], knit: [] }, paint = area('helmet'), plain = { visor: swatch('visor'), rubber: swatch('rubber'), knit: swatch('knit') };
  const corner = (kind, r, j) => {
    const key = r * m + j;
    if (made[kind][key] === undefined) {
      const p = rows[r][j], under = r >= n - 2 ? 0.75 : 0.35 * smooth(-0.07, -0.13, p[1] - mid[1]);
      made[kind][key] = S.vert(p, kind === 'shell' ? paint(Math.abs(angles[j]) / Math.PI, shellV(p[1] - mid[1])) : plain[kind](), [bone], under);
    }
    return made[kind][key];
  };
  for (let r = 0; r < n - 1; r++) {
    for (let j = 0; j < m; j++) {
      const k = (j + 1) % m, l = Math.min(level[r], level[r + 1], side[j], side[k]);
      const kind = r === n - 2 ? 'knit' : l === 3 ? 'visor' : l >= 1 ? 'rubber' : 'shell';
      S.quad(corner(kind, r, j), corner(kind, r, k), corner(kind, r + 1, k), corner(kind, r + 1, j));
    }
  }
  const crown = S.vert([mid[0], mid[1] + SHELL.top, mid[2]], paint(0.5, 1), [bone]), below = S.vert([mid[0], mid[1] - 0.05, mid[2]], plain.knit(), [bone], 1);
  for (let j = 0; j < m; j++) { const k = (j + 1) % m; S.i.push(crown, corner('shell', 0, k), corner('shell', 0, j), below, corner('knit', n - 1, j), corner('knit', n - 1, k)); }
  S.close();
  // Two scoops on the brow, open to the front.
  for (const s of [1, -1]) {
    S.loft(3, 4, (i, j) => {
      const [y, high] = [[0.083, 0.008], [0.092, 0.011], [0.12, 0.001]][i], a = s * (0.36 + [0.1, 0.1, -0.1, -0.1][j] * [1, 1, 1.25][i]);
      shellAt(a, y, at);
      const k = 1 + [-0.004, high, high, -0.004][j] / Math.hypot(at[0], at[2]);
      return [mid[0] + at[0] * k, mid[1] + y + (j === 1 || j === 2 ? high * 0.6 : 0), mid[2] + at[2] * k];
    }, (i, j) => (i ? paint(0.115 + 0.032 * [1, 1, -1, -1][j], shellV([0, 0.092, 0.12][i])) : plain.rubber()), () => [bone]);
  }
}

const REACH = 0.57; // m, shoulders at most this far behind the wheel: beyond it he would have to turn his chest too far at full lock
/** Where everything on the driver is, m in body space, from the measurements of the car. */
function measure({ eye, floor, seatZ, wheel }) {
  const x = eye.x, shoulderY = eye.y - 0.225;
  const seatBack = seatZ + 0.04 - LEAN * (shoulderY - floor - 0.12), shoulderZ = Math.max(seatBack + 0.118, wheel.z - REACH);
  const back = (y) => shoulderZ - 0.118 - LEAN * (y - shoulderY); // the jacket leans into the padding of the seat back
  return { x, shoulderY, shoulderZ, back, lap: floor + LAP, head: [x, eye.y + 0.012, seatBack + 0.174] }; // the headrest keeps the helmet in front of the shoulders
}

/** Jacket: level sections from the cushion up to the collar; height, half width, back and front (m from the seat back), exponent of the outline. */
function torsoRings({ shoulderY: s, lap, back }) {
  const ring = (y, half, b, f, n) => ({ y, half, mid: back(Math.min(y, s)) + (b + f) / 2, deep: (f - b) / 2, n });
  return [
    ring(lap, 0.125, 0.02, 0.18, 2.4), ring(lap + 0.03, 0.166, 0, 0.215, 2.6), ring(lerp(lap, s, 0.5), 0.172, 0, 0.24, 2.6), ring(s - 0.055, 0.183, 0, 0.25, 2.6),
    ring(s - 0.012, 0.196, 0.003, 0.24, 2.5), ring(s + 0.018, 0.194, 0.014, 0.228, 2.4), ring(s + 0.037, 0.178, 0.029, 0.218, 2.35), ring(s + 0.053, 0.15, 0.044, 0.211, 2.3), ring(s + 0.068, 0.118, 0.06, 0.207, 2.2),
    ring(s + 0.084, 0.084, 0.078, 0.21, 2), ring(s + 0.094, 0.074, 0.08, 0.212, 2), ring(s + 0.118, 0.077, 0.076, 0.216, 2), ring(s + 0.119, 0.064, 0.088, 0.204, 2), ring(s + 0.1, 0.06, 0.092, 0.2, 2),
  ];
}
const COLLAR = 10; // ring at the foot of the collar

/** Whether a place (x from the middle) lies inside the jacket, below the collar. */
function insideTorso(rings, x, y, z) {
  if (y <= rings[0].y || y >= rings[COLLAR].y) return false;
  let i = 0;
  while (rings[i + 1].y < y) i++;
  const a = rings[i], b = rings[i + 1], t = (y - a.y) / (b.y - a.y), n = lerp(a.n, b.n, t);
  return (Math.abs(x) / lerp(a.half, b.half, t)) ** n + (Math.abs(z - lerp(a.mid, b.mid, t)) / lerp(a.deep, b.deep, t)) ** n < 1;
}

/** Jacket with its collar, neck and thighs. */
function torso(S, M, rings, bones) {
  const m = 22, uv = area('torso'), { lap, shoulderY: s } = M, inside = COLLAR + 2; // rings that line the collar
  S.loft(rings.length, m, (i, j) => {
    const { y, half, mid, deep, n } = rings[i], a = (j + 0.5) / m * 2 * Math.PI, sn = Math.sin(a), cs = Math.cos(a), k = (Math.abs(sn) ** n + Math.abs(cs) ** n) ** (-1 / n);
    // A few big folds: the belly is pushed up in rolls, the flanks are pleated.
    const roll = 1 + (i === 2 ? -0.05 : i === 1 ? 0.05 : 0) * Math.max(0, cs) + (i > 1 && i < 6 ? 0.018 * (j % 2 ? 1 : -1) * Math.abs(sn) : 0);
    return [M.x + half * k * sn * roll, y, mid + deep * k * cs * roll];
  }, (i, j) => uv(1 - Math.abs(1 - (j + 0.5) / m * 2), i < COLLAR ? (rings[i].y - lap) / (s + 0.1 - lap) : 1),
  (i) => [bones.seat, bones.chest, smooth(lap + 0.01, s - 0.07, rings[i].y)], (i) => (i >= inside ? 0.9 : 0.6 * smooth(s - 0.05, lap, rings[i].y)));

  // Neck in a balaclava, from the collar up into the helmet; the head takes it along.
  const [hx, hy, hz] = M.head, from = [M.x, s + 0.05, M.shoulderZ + 0.012], to = [hx, hy - 0.045, hz - 0.012];
  S.loft(5, 10, (i, j) => { const t = i / 4, a = j / 10 * 2 * Math.PI; return [lerp(from[0], to[0], t) + 0.054 * Math.sin(a), lerp(from[1], to[1], t), lerp(from[2], to[2], t) + 0.058 * Math.cos(a)]; },
    swatch('knit'), (i) => [bones.chest, bones.head, smooth(0.1, 0.9, i / 4)], (i) => 0.3 + 0.15 * i);

  // Thighs on the cushion, bent down in front of it into the dark of the foot well.
  const z = M.back(lap), tilt = [0, 0, 0.35, 0.9, 1.3];
  const path = [[0.07, lap + 0.055, z + 0.1, 0.075], [0.085, lap + 0.055, z + 0.26, 0.074], [0.105, lap + 0.045, z + 0.4, 0.066], [0.115, lap - 0.02, z + 0.5, 0.058], [0.12, lap - 0.13, z + 0.55, 0.05]];
  for (const side of [1, -1]) {
    S.loft(path.length, 8, (i, j) => { const [x, y, zz, r] = path[i], a = j / 8 * 2 * Math.PI, up = Math.cos(a) * r; return [M.x + side * (x + Math.sin(a) * r), y + up * Math.cos(tilt[i]), zz + up * Math.sin(tilt[i])]; },
      swatch('trousers'), () => [bones.seat], (i) => 0.5 + 0.1 * i);
  }
}

/** Belts: flat straps that lie on the jacket. Harness over both shoulders, or one strap from the pillar across the chest; always one over the lap. */
function belts(S, M, rings, seat, harness, bones) {
  const c = new THREE.Vector3(), n = new THREE.Vector3(), tan = new THREE.Vector3(), wide = new THREE.Vector3(), belt = swatch('belt');
  const midZ = M.shoulderZ - 0.012, midY = M.shoulderY - 0.05, LOW = -0.62; // rad, how far below straight ahead the buckle lies
  /** Place on the jacket seen from inside it at x, `up` rad above straight ahead; `off`: m the strap lies off it. */
  const onTorso = (x, up, off = 0.004) => {
    let lo = 0, hi = 0.4;
    for (let k = 0; k < 14; k++) { const t = (lo + hi) / 2; if (insideTorso(rings, x, midY + Math.sin(up) * t, midZ + Math.cos(up) * t)) lo = t; else hi = t; }
    return new THREE.Vector3(M.x + x, midY + Math.sin(up) * (lo + off), midZ + Math.cos(up) * (lo + off));
  };
  const strap = (pts, share, free = Infinity, half = 0.0235) => { // from place `free` on nothing lies under it: there it keeps its side up without a twist
    const last = pts.length - 1, frames = pts.map((p, i) => {
      tan.subVectors(pts[Math.min(last, i + 1)], pts[Math.max(0, i - 1)]).normalize();
      if (i < free) n.subVectors(p, c.set(clamp(p.x, M.x - 0.06, M.x + 0.06), midY, midZ));
      n.addScaledVector(tan, -n.dot(tan)).normalize();
      return [n.clone(), wide.crossVectors(tan, n).normalize().clone()];
    });
    S.loft(pts.length, 4, (i, j) => {
      const [out, across] = frames[i], p = pts[i], w = [half, half, -half, -half][j], h = [-0.006, 0.0015, 0.0015, -0.006][j];
      return [p.x + across.x * w + out.x * h, p.y + across.y * w + out.y * h, p.z + across.z * w + out.z * h];
    }, belt, (i) => [bones.chest, bones.seat, share(i, pts[i])], () => 0.05);
  };
  const low = (p) => 1 - smooth(M.lap + 0.01, M.shoulderY - 0.07, p.y); // the lower end stays with the car, as the jacket does there
  /**
   * From the buckle up over the shoulder and in a soft curve on to `end`, where it arrives from `bend`: along the belt of the seat, or from the pillar.
   * across: t (0 at the buckle, 1 on the shoulder) → x
   */
  const draped = (across, bend, end) => {
    const pts = Array.from({ length: 13 }, (_, i) => onTorso(across(i / 12), lerp(LOW, 1.72, i / 12), 0.0085)), crest = pts[12];
    for (let i = 1; i <= 6; i++) { const t = i / 6; pts.push(new THREE.Vector3().addScaledVector(crest, (1 - t) ** 2).addScaledVector(bend, 2 * t * (1 - t)).addScaledVector(end, t * t)); }
    // Webbing has no corners: every place moves toward the middle of its neighbours.
    for (let k = 0; k < 2; k++) for (let i = 1; i < pts.length - 1; i++) pts[i].multiplyScalar(0.5).addScaledVector(pts[i - 1], 0.25).addScaledVector(pts[i + 1], 0.25);
    // Behind the shoulder the seat has it more and more.
    strap(pts, (i, p) => (i > 12 ? smooth(12, 18, i) : low(p)), 12);
  };
  if (harness) {
    const run = (s, y, off) => new THREE.Vector3(0.35 + s * 0.079, y, seat.seatZ + 0.034 - LEAN * (y - seat.floor - 0.125) + off); // the belt on the seat, seats.js
    for (const s of [1, -1]) draped((t) => s * lerp(0.022, 0.077, smooth(0, 0.8, t)), run(s, M.shoulderY + 0.082, 0.004), run(s, M.shoulderY + 0.15, -0.013));
  } else {
    const loop = new THREE.Vector3(seat.side - 0.13, 1.13, seat.seatZ - 0.155); // on the pillar, as in seats.js
    draped((t) => lerp(-0.135, 0.105, t), new THREE.Vector3(M.x + 0.14, M.shoulderY + 0.105, M.shoulderZ - 0.06), loop);
  }
  const { y, half, mid, deep, n: e } = rings[1];
  strap(Array.from({ length: 9 }, (_, i) => {
    const a = lerp(-1.75, 1.75, i / 8), sn = Math.sin(a), cs = Math.cos(a), k = (Math.abs(sn) ** e + Math.abs(cs) ** e) ** (-1 / e);
    return new THREE.Vector3(M.x + half * 1.06 * k * sn, y + 0.012 - 0.02 * Math.abs(sn), mid + (deep * 1.08 + 0.006) * k * cs);
  }), () => 1);
  const b = onTorso(harness ? 0 : -0.135, LOW, 0.012), r = harness ? 0.03 : 0.022; // buckle
  S.loft(2, 8, (i, j) => { const a = (j + 0.5) / 8 * 2 * Math.PI, k = r * (1 - 0.15 * i); return [b.x + Math.cos(a) * k, b.y + Math.sin(a) * k - 0.004 * i, b.z + (i - 0.6) * 0.014]; }, swatch('metal'), () => [bones.seat]);
}

/** Sleeve: m along the arm, radius. The first rings close the ball of the shoulder, the last ones go into the glove. */
const SLEEVE = [[-0.057, 0.022], [-0.046, 0.041], [-0.026, 0.056], [0.002, 0.0625], [0.035, 0.0625], [0.075, 0.0595], [0.13, 0.0555], [0.19, 0.0535], [0.238, 0.0555], [0.272, 0.0545], [0.306, 0.0545], [0.342, 0.0535], [0.4, 0.049], [0.455, 0.0415], [0.496, 0.037], [0.53, 0.0315], [0.56, 0.027]];
const TURN = 0.055; // m before and after the elbow over which the sleeve turns
/** How far a ring goes with the hand. The end lies in the glove and stays there: on the forearm it would come out at the side as soon as the wrist bends. */
const withHand = (d) => (d > 0.52 ? 1 : d > 0.48 ? 0.85 : d > 0.45 ? 0.4 : 0);
/** One sleeve, its elbow bent by `bend` in the rest pose; `rest`, `hand`: places of the upper arm and the hand. */
function sleeve(S, side, bend, rest, hand, bones) {
  const m = 12, uv = area('sleeve'), q = new THREE.Vector3(), fx = Math.sin(bend), fy = Math.cos(bend);
  const wrist = WRIST.clone().applyMatrix4(hand), straight = new THREE.Vector3(), tip = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(side * fx, fy, 0).transformDirection(rest), new THREE.Vector3(0, 0, -1).transformDirection(hand));
  S.loft(SLEEVE.length, m, (i, j) => {
    const [d, r] = SLEEVE[i], t = clamp((d - UPPER + TURN) / (2 * TURN), 0, 1), a = j / m * 2 * Math.PI;
    let x = 0, y = d;
    if (t >= 1) { x = fx * (d - UPPER); y = UPPER + fy * (d - UPPER); } else if (t > 0) { x = t * t * TURN * fx; y = UPPER - TURN * (1 - t) ** 2 + t * t * TURN * fy; } // round corner
    const turn = bend * smooth(0, 1, t), nx = Math.cos(turn), ny = -Math.sin(turn), inner = Math.cos(a), out = Math.sin(a);
    // The elbow is pointed outside; on its inner side the cloth is pushed into rolls.
    const near = bump(d, UPPER, 0.045), fold = i % 2 ? 0.08 : -0.06, k = r * (1 + near * (inner > 0 ? fold * inner : -0.12 * inner) + (d > 0.1 ? 0.02 * (i % 2 ? 1 : -1) : 0));
    q.set(side * (x + nx * inner * k), y + ny * inner * k, out * k * 0.97).applyMatrix4(rest);
    q.lerp(straight.copy(q).sub(wrist).applyQuaternion(tip).add(wrist), withHand(d));
    return [q.x, q.y, q.z];
  }, (i, j) => uv(1 - Math.abs(1 - j / m * 2), (SLEEVE[i][0] + 0.057) / 0.623),
  (i) => { const d = SLEEVE[i][0]; return withHand(d) ? [bones.fore, bones.hand, withHand(d)] : [bones.upper, bones.fore, smooth(UPPER - 0.075, UPPER + 0.075, d)]; },
  (i) => (i < 3 ? 0.4 : 0.12 * bump(SLEEVE[i][0], UPPER, 0.06)));
}

/**
 * Closed fist around the bar, in hand space: one skin from the gauntlet over the back of the hand and the knuckles, then around the
 * bar to the finger tips. [y, z, turn of the section (rad), half height, half width, how deep the gaps between the fingers are]
 */
const FIST = [
  [0.03, 0.148, 0, 0.034, 0.037, 0], [0.03, 0.142, 0, 0.042, 0.0455, 0], [0.03, 0.112, 0, 0.036, 0.0405, 0], [0.0305, 0.09, 0, 0.0225, 0.032, 0], [0.032, 0.062, 0, 0.0205, 0.0405, 0],
  [0.0345, 0.032, 0, 0.018, 0.0445, 0.05], [0.0362, 0.012, 0.1, 0.0185, 0.0458, 0.3],
  ...[[0.5, 0.0125, 0.0452], [1.15, 0.0115, 0.0448], [1.85, 0.011, 0.044], [2.55, 0.0105, 0.043], [3.2, 0.01, 0.0415], [3.7, 0.006, 0.036]].map(([a, h, w]) => [Math.cos(a) * 0.0285, -Math.sin(a) * 0.0285, a, h, w, 0.36]),
];
/** Section of the hand: across (-1..1), height; on the upper side fingers and gaps in turn. */
const KNUCKLES = [[-1, 0.1], [-0.76, 0.95], [-0.5, 1], [-0.25, 1.04], [0, 1], [0.25, 1.08], [0.5, 1], [0.76, 1], [1, 0.1], [0.72, -0.9], [0, -1], [-0.72, -0.9]];
const THUMB = [[0.024, 0.018, 0.066, 0.012], [0.036, 0.004, 0.047, 0.0135], [0.049, -0.014, 0.031, 0.0118], [0.064, -0.025, 0.019, 0.011], [0.078, -0.028, 0.009, 0.0092], [0.083, -0.029, 0.006, 0.005]]; // x, y, z, radius
function fist(S, side, rest, bone) {
  const uv = area('glove'), q = new THREE.Vector3();
  /** The bar is a part of the rim: beside the middle finger it runs away from the back of the hand, and the hand with it. */
  const put = (x, y, z) => { q.set(side * x, y - x * x / (2 * RIM) * smooth(0.09, 0.04, z), z).applyMatrix4(rest); return [q.x, q.y, q.z]; };
  S.loft(FIST.length, KNUCKLES.length, (i, j) => {
    const [y, z, turn, h, w, gap] = FIST[i], [a, b] = KNUCKLES[j], up = h * b * (j === 2 || j === 4 || j === 6 ? 1 - gap : 1);
    return put(a * w, y + up * Math.cos(turn), z - up * Math.sin(turn));
  }, (i, j) => uv((KNUCKLES[j][0] + 1) / 2, i / (FIST.length - 1)), () => [bone], (i, j) => (j > 8 ? 0.6 : i < 1 ? 0.4 : 0));
  const p = THUMB.map(([x, y, z]) => new THREE.Vector3(x, y, z)), t = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3();
  S.loft(p.length, 6, (i, j) => {
    t.subVectors(p[Math.min(p.length - 1, i + 1)], p[Math.max(0, i - 1)]).normalize();
    a.set(0, 1, 0).addScaledVector(t, -t.y).normalize(); b.crossVectors(t, a);
    const r = THUMB[i][3], c = Math.cos(j / 6 * 2 * Math.PI) * r, s = Math.sin(j / 6 * 2 * Math.PI) * r;
    return put(p[i].x + a.x * c + b.x * s, p[i].y + a.y * c + b.y * s, p[i].z + a.z * c + b.z * s);
  }, swatch('leather'), () => [bone], () => 0.15);
}

/** A plain wheel for cars without a cockpit: rim, three spokes, boss. The rim lies in the plane z = 0, the boss in front of it. */
function steeringWheel(S, rest, bone) {
  const q = new THREE.Vector3(), put = (x, y, z) => { q.set(x, y, z).applyMatrix4(rest); return [q.x, q.y, q.z]; }, rim = swatch('rim'), s = S.next, N = 36, m = 8, TAU = 2 * Math.PI;
  for (let i = 0; i < N; i++) for (let j = 0; j < m; j++) { const a = i / N * TAU, b = j / m * TAU, r = RIM + TUBE * Math.cos(b); S.vert(put(Math.cos(a) * r, Math.sin(a) * r, TUBE * Math.sin(b)), rim(), [bone], 0.1); }
  for (let i = 0; i < N; i++) for (let j = 0; j < m; j++) { const a = s + i * m, b = s + (i + 1) % N * m, k = (j + 1) % m; S.quad(a + j, a + k, b + k, b + j); }
  S.close();
  for (const a of [0, Math.PI, -Math.PI / 2]) {
    S.loft(3, 4, (i, j) => { const r = [0.03, 0.09, RIM - 0.006][i], w = [0.02, 0.014, 0.011][i] * [1, 1, -1, -1][j], z = [0.05, 0.04, 0.002][i] + [0.003, -0.003, -0.003, 0.003][j]; return put(Math.cos(a) * r - Math.sin(a) * w, Math.sin(a) * r + Math.cos(a) * w, z); },
      swatch('metal'), () => [bone], () => 0.1);
  }
  S.loft(3, 12, (i, j) => { const a = j / 12 * TAU, r = [0.048, 0.05, 0.036][i]; return put(Math.cos(a) * r, Math.sin(a) * r, [0.075, 0.045, 0.034][i]); }, rim, () => [bone], () => 0.1);
}

// ---- dash of a car without a cockpit --------------------------------------------------------------------------------------------

/**
 * Edge of the dash, m [z from its rear edge, y from its top], from the top down into the dark; and the hood over the gauges, in their plane
 * (x to the left, y up, both from the middle of the dials): outline, z of its brow, height of the dials under the dash top (js/car/cockpit*.js);
 * dials: [x, y, radius]; flow: [z, m lower], where the hood runs out into the dash; lean: rad about x of that plane; rim: how far the brow reaches inward.
 */
const circle = (n, from, to, at) => Array.from({ length: n }, (_, i) => at(from + (to - from) * i / (n - 1)));
const hump = (s) => circle(6, s > 0 ? -0.1 : 1.95, s > 0 ? 1.95 : Math.PI + 0.1, (a) => [s * 0.073 + Math.cos(a) * 0.094, Math.sin(a) * 0.094]);
const DASH = {
  // Leather that rolls over its edge; a deep arch over three dials.
  raijinGt: { edge: [[-0.009, -0.01], [-0.013, -0.036], [0.008, -0.052], [0.004, -0.09], [0.02, -0.14], [0.07, -0.27]], sink: 0.03, brow: -0.056, flow: [0.21, 0.066],
    hood: circle(11, -0.06, Math.PI + 0.06, (a) => [Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** 0.8 * 0.164, Math.sin(a) * 0.1 - 0.004]), dials: [[0, 0, 0.056], [0.095, -0.006, 0.034], [-0.095, -0.006, 0.034]] },
  // Low and wide: a soft roll over a slim band, one flat curved screen that stands on it.
  valkor: { edge: [[0.052, -0.012], [0.046, -0.034], [0.034, -0.066], [0.011, -0.108], [-0.011, -0.14], [0.07, -0.25]], sink: 0.038, brow: -0.018, lean: 0.1, flow: [0.014, 0], rim: [0.985, 0.975],
    hood: [[0.17, -0.066], [0.17, 0.06], [0.164, 0.066], [-0.499, 0.066], [-0.505, 0.06], [-0.505, -0.066]], dials: [[0.075, -0.022, 0.042], [-0.075, -0.022, 0.042], [-0.4, 0, 0.05]] },
  // Flat and boxy: a thick square edge with a tray under it, a wide box over the instruments.
  kaido86: { edge: [[-0.014, -0.006], [-0.016, -0.07], [0.034, -0.086], [0.03, -0.12], [0.02, -0.13], [0.07, -0.25]], sink: 0.03, brow: -0.058,
    hood: [[0.238, -0.03], [0.238, 0.088], [0.226, 0.1], [-0.226, 0.1], [-0.238, 0.088], [-0.238, -0.03]], dials: [[0, 0, 0.056], [0.095, 0, 0.034], [-0.095, 0, 0.034]] },
  // A thick padded roll over a hollow band; one hump per dial.
  brawlerV8: { edge: [[-0.008, -0.008], [-0.018, -0.028], [0.006, -0.06], [0.012, -0.12], [0.018, -0.15], [0.07, -0.262]], sink: 0.043, brow: -0.056,
    bulge: 0.004, // m, the raised middle of the bonnet is lower again where the windscreen comes down
    hood: [...hump(1), ...hump(-1)], dials: [[0.073, 0, 0.062], [-0.073, 0, 0.062]] },
};
const SKIN = 0.012;  // m, the skin of the body lies this far above the foot of the glasshouse (point() at height 0)
const ABOVE = 0.007; // m, the dash above the skin where the windscreen comes down to it
const UNDER = 0.01; // m, the dash under the outside of windscreen and pillars: glass and rubber lie in between

/** Dash, hood, dials and steering column, for cars without a cockpit: seen through the glass only, so in few triangles. */
function dashboard(S, id, seat, hub, bone) {
  const { dashTop, dashRear: R, cabin, wheel } = seat, { edge, sink, brow, hood, dials, bulge = 0, flow = [0.11, 0.02], lean = -0.24, rim = [0.94, 0.93] } = DASH[id], TOP = dashTop - 0.016;
  const q = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), n = new THREE.Vector3();
  /** Place under the glasshouse at column i and height y: [x, z]. */
  const under = (i, y) => {
    let lo = 0, hi = 0.6;
    for (let k = 0; k < 16; k++) {
      const t = (lo + hi) / 2;
      cabin.point(i + 1, t, a).sub(cabin.point(i - 1, t, b)); cabin.point(i, t + 0.01, n).sub(cabin.point(i, t, q));
      n.cross(a).normalize(); // toward the inside or the outside
      if (n.y > 0) n.negate();
      if (q.addScaledVector(n, UNDER).y < y) lo = t; else hi = t;
    }
    return [q.x, q.z];
  };
  // Where the dash ends: along the foot of the windscreen, round the foot of the pillar and back beside the door. Of many places the
  // few that bend the line least.
  const line = [];
  for (let i = 0; i < cabin.columns; i++) {
    const y = cabin.point(i, 0, q).y + SKIN + ABOVE - bulge * smooth(0.35, 0.2, q.x), [x, z] = under(i, y);
    if (line.length && z < R + 0.03) break;
    line.push({ i, x: i ? x : 0, z, y });
  }
  const pick = [0, line.length - 1];
  while (pick.length < 9) {
    let most = 0, best = 1;
    for (let k = 1; k < pick.length; k++) {
      const s = line[pick[k - 1]], e = line[pick[k]], l = Math.hypot(e.x - s.x, e.z - s.z);
      for (let j = pick[k - 1] + 1; j < pick[k]; j++) { const off = Math.abs((line[j].x - s.x) * (e.z - s.z) - (line[j].z - s.z) * (e.x - s.x)) / l; if (off > most) { most = off; best = j; } }
    }
    pick.push(best); pick.sort((u, v) => u - v);
  }
  // The side leans in: the farther out, the lower the top must stay.
  const last = line.at(-1).i, high = (x) => { let lo = line.at(-1).y, hi = TOP; for (let k = 0; k < 12; k++) { const y = (lo + hi) / 2; if (Math.min(under(last, y)[0], under(last - 8, y)[0]) > x + 0.004) lo = y; else hi = y; } return lo; };
  const ends = pick.map((j) => ({ ...line[j], top: high(line[j].x) })), V = [1, 0.85, 0.6, 0.3, 0], cols = [...ends.slice(1).reverse().map((e) => ({ ...e, x: -e.x })), ...ends];
  const section = cols.map(({ x, z, y, top }) => {
    const z0 = Math.min(R + 0.02, z - 0.008), deep = z - z0;
    return [
      ...V.map((v) => [x, Math.min(y + (top - y) * (1 - v * v) + 0.008 * Math.sin(Math.PI * v), y + 0.4 * deep * (1 - v)), z0 + deep * v]),
      ...edge.map(([dz, dy]) => [x, Math.min(top, y + 0.4 * deep) + dy, R + dz]),
      [x, y - 0.03, z],
    ];
  });
  const M = V.length + edge.length + 1, leather = swatch('dash'), panel = swatch('panel'), dial = swatch('dial'), still = () => [bone];
  S.loft(cols.length, M, (i, j) => section[i][j], (i, j) => (j > V.length + 2 && j < M - 1 ? panel() : leather()), still, (i, j) => (j < V.length ? 0.04 : j === M - 1 ? 1 : 0.2 + 0.75 * (j - V.length) / (edge.length - 1)));
  // Hood: over the dash and back to its brow, then inside to a dark plate with the dials.
  const gauge = new THREE.Matrix4().makeRotationX(lean).setPosition(wheel.x, dashTop - sink, R - 0.02), on = (x, y, z) => { q.set(x, y, z).applyMatrix4(gauge); return [q.x, q.y, q.z]; };
  const tall = Math.max(...hood.map(([, y]) => y)), PLATE = -0.014;
  S.loft(4, hood.length, (i, j) => {
    const [x, y] = hood[j], out = lerp(PLATE - 0.004, brow, smooth(-0.02, 0.5 * tall, y)), k = [1, 1, ...rim][i];
    return on(x * k, y * k - (i ? 0 : flow[1]), [flow[0], out, out - 0.001, PLATE][i]);
  }, leather, still, (i) => [0.05, 0.1, 0.5, 1][i]);
  for (const [x, y, r] of dials) S.loft(2, 9, (i, j) => { const w = j / 9 * 2 * Math.PI; return on(x + Math.cos(w) * r, y + Math.sin(w) * r, PLATE + [0.004, -0.003][i]); }, dial, still, () => 0.45);
  // Steering column, from under the boss of the wheel into the dash.
  S.loft(2, 8, (i, j) => { const w = (j + 0.5) / 8 * 2 * Math.PI, r = [0.04, 0.047][i]; q.set(Math.cos(w) * r, Math.sin(w) * r * 0.85 - 0.01 * i, [0.07, 0.17][i]).applyMatrix4(hub); return [q.x, q.y, q.z]; }, panel, still, () => 0.5);
}

// ---- the driver -----------------------------------------------------------------------------------------------------------------

const NAMES = ['seat', 'chest', 'head', 'upperL', 'foreL', 'handL', 'upperR', 'foreR', 'handR', 'wheel'];

/** Rest pose: matrices of all bones, hands at 9 and 3 o'clock, elbows down, clear of the door; and how far each elbow is bent. */
function restPose(seat, M) {
  const place = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z), wheel = new THREE.Matrix4().makeRotationX(TILT).setPosition(seat.wheel);
  const pose = { seat: new THREE.Matrix4(), chest: place(M.x, M.shoulderY - 0.18, M.shoulderZ - 0.03), head: place(M.head[0], M.head[1] - 0.1, M.head[2] - 0.012), wheel }, bend = {};
  const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), u = new THREE.Vector3(), p = new THREE.Vector3();
  for (const side of [1, -1]) {
    const k = side > 0 ? 'L' : 'R', shoulder = new THREE.Vector3(M.x + side * 0.19, M.shoulderY, M.shoulderZ), g = side * (GRIP - Math.PI / 2);
    const bar = new THREE.Vector3(-Math.sin(g) * RIM, Math.cos(g) * RIM, 0).applyMatrix4(wheel);
    X.set(-Math.cos(g), -Math.sin(g), 0).transformDirection(wheel);
    // The wrist lies toward the shoulder and hangs a little, as in driverHands.js.
    Z.subVectors(shoulder, bar).addScaledVector(X, -Z.dot(X)).normalize().multiplyScalar(0.7).addScaledVector(u.set(0, 0, -1).transformDirection(wheel), 0.1); Z.y -= 0.45;
    Z.addScaledVector(X, -Z.dot(X)).normalize();
    pose[`hand${k}`] = new THREE.Matrix4().makeBasis(X, Y.crossVectors(Z, X), Z).setPosition(bar);
    const wrist = WRIST.clone().applyMatrix4(pose[`hand${k}`]), far = Math.min(UPPER + FORE - 1e-3, shoulder.distanceTo(wrist)), a = (UPPER ** 2 - FORE ** 2 + far ** 2) / (2 * far);
    u.subVectors(wrist, shoulder).normalize();
    p.set(side * 0.35, -1, 0.15); p.addScaledVector(u, -p.dot(u)).normalize();
    const elbow = shoulder.clone().addScaledVector(u, a).addScaledVector(p, Math.sqrt(UPPER ** 2 - a * a));
    for (const [name, from, to] of [['upper', shoulder, elbow], ['fore', elbow, wrist]]) {
      Y.subVectors(to, from).normalize();
      X.copy(p).negate().addScaledVector(Y, p.dot(Y)).normalize().multiplyScalar(side);
      pose[name + k] = new THREE.Matrix4().makeBasis(X, Y, Z.crossVectors(X, Y)).setPosition(from);
    }
    bend[k] = Math.PI - Math.acos((UPPER ** 2 + FORE ** 2 - far ** 2) / (2 * UPPER * FORE));
  }
  return { pose, bend };
}

/** What all drivers of one kind of car share, made on first use and kept: a room full of them draws the same geometry. */
const models = new Map(), covers = new Map();
function modelOf(id, seat, wheel) {
  const key = id + (wheel ? '+wheel' : '');
  if (models.has(key)) return models.get(key);
  const M = measure(seat), rings = torsoRings(M), { pose, bend } = restPose(seat, M), names = NAMES.slice(0, wheel ? 10 : 9), bone = Object.fromEntries(names.map((n, i) => [n, i])), S = new Solids();
  helmet(S, M.head, bone.head);
  torso(S, M, rings, bone);
  belts(S, M, rings, seat, LOOK[id].harness, bone);
  for (const [k, side] of [['L', 1], ['R', -1]]) {
    sleeve(S, side, bend[k], pose[`upper${k}`], pose[`hand${k}`], { upper: bone[`upper${k}`], fore: bone[`fore${k}`], hand: bone[`hand${k}`] });
    fist(S, side, pose[`hand${k}`], bone[`hand${k}`]);
  }
  if (wheel) { steeringWheel(S, pose.wheel, bone.wheel); dashboard(S, id, seat, pose.wheel, bone.seat); }
  pack ??= paintPack();
  if (!covers.has(id)) covers.set(id, paintCover(id, pack.folds));
  const made = { geometry: S.build(), cover: covers.get(id), names, rest: names.map((n) => pose[n]), inverse: names.map((n) => pose[n].clone().invert()) };
  models.set(key, made);
  return made;
}

/**
 * The driver of one car. All bones are children of the mesh, in body space; until someone moves them the hands lie at 9 and 3 o'clock.
 * @param {string} carId
 * @param {object} seat measurements of buildModel; the light comes through the windows of the car this object belongs to (cabinLight)
 * @param {{ wheel?: boolean }} [o] wheel: with a plain steering wheel and a dash, for cars without a cockpit
 * @returns {{ mesh: THREE.SkinnedMesh, bones: object, rest: object, dispose(): void }} upper and fore: +Y along the limb, X * side toward the inner
 *   side of the elbow; hand: hand space of arm.js; head: about the middle of the neck. The bone `seat` (skeleton only) stays where it is:
 *   lap, ends of the belts and the dash hang on it. dispose() leaves geometry and pictures, other cars draw them
 */
export function createDriverMesh(carId, seat, { wheel = false } = {}) {
  const id = LOOK[carId] ? carId : 'kaido86', model = modelOf(id, seat, wheel);
  const material = cabinMaterial(cabinLight(seat), { map: model.cover, pack: pack.picture, relief: 1, rough: 0, grain: 1, edge: 0.6 });
  material.customProgramCacheKey = () => 'driver'; // the cabin shader with bones: one program for all drivers
  const mesh = new THREE.SkinnedMesh(model.geometry, material);
  mesh.name = 'driver';
  mesh.frustumCulled = false;
  const list = model.names.map((name, i) => { const b = new THREE.Bone(); b.name = name; model.rest[i].decompose(b.position, b.quaternion, b.scale); mesh.add(b); return b; });
  mesh.bind(new THREE.Skeleton(list, model.inverse), new THREE.Matrix4());
  const bone = Object.fromEntries(list.map((b) => [b.name, b])), limb = (k) => ({ upper: bone[`upper${k}`], fore: bone[`fore${k}`], hand: bone[`hand${k}`] });
  const at = (name) => bone[name].position.clone();
  return {
    mesh,
    bones: { chest: bone.chest, head: bone.head, left: limb('L'), right: limb('R'), wheel: bone.wheel },
    rest: { chest: at('chest'), neck: at('head'), left: { shoulder: at('upperL') }, right: { shoulder: at('upperR') }, upper: UPPER, fore: FORE },
    dispose() { mesh.skeleton.dispose(); material.dispose(); },
  };
}
