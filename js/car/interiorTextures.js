// Surfaces of the cabin: photo leather, suede, cloth and carpet (js/world/photos.js, each with a drawn stand-in), and drawn
// brushed metal, stitches and carbon. Every picture is made once per page and shared by all cars; they are small, so they
// live as long as the page and a car's dispose() leaves them alone.
import * as THREE from 'three';
import { PHOTOS, flatStandIn, photo } from '../world/photos.js';
import { armMaterial, cabinMaterial } from './cabinMaterial.js';

const SIZE = 256;
const MEAN = 0.578;          // linear mean of the grey photos (200 of 255)
export const UV = 10;        // uv units per metre that metricUv is called with where nothing else is said
/** Stitches: length of one in m, how many lie on one tile of the picture, and the rows of v for one row of thread and for a double seam. */
export const STITCH = { length: 0.0058, tile: 4, single: [0.03, 0.47], double: [0.53, 0.97] };

const cache = {};
const once = (key, make) => (cache[key] ??= make());

/** Small deterministic generator, so the patterns look the same on every load. */
function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

function canvas(w = SIZE, h = SIZE) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}

function repeating(t, color) {
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}
/** Picture from at(x, y) -> [r, g, b, a] in 0..1. */
function drawn(w, h, color, at) {
  const data = new Uint8Array(w * h * 4);
  for (let y = 0, k = 0; y < h; y++) for (let x = 0; x < w; x++) for (const v of at(x, y)) data[k++] = Math.round(255 * Math.min(1, Math.max(0, v)));
  return repeating(new THREE.DataTexture(data, w, h), color);
}

/** Pebbled grain: light base with soft darker cells, tileable. */
function grain(seed, cells, base, depth) {
  const [c, g] = canvas();
  const r = rng(seed);
  g.fillStyle = `rgb(${base},${base},${base})`;
  g.fillRect(0, 0, SIZE, SIZE);
  for (let i = 0; i < cells; i++) {
    const x = r() * SIZE, y = r() * SIZE, rad = 0.8 + r() * 1.8, v = Math.round(base - depth * (0.4 + r() * 0.6));
    g.fillStyle = `rgba(${v},${v},${v},0.45)`;
    // Draw wrapped copies so the tile has no seams.
    for (const dx of [-SIZE, 0, SIZE]) for (const dy of [-SIZE, 0, SIZE]) {
      if (x + dx < -8 || x + dx > SIZE + 8 || y + dy < -8 || y + dy > SIZE + 8) continue;
      g.beginPath();
      g.ellipse(x + dx, y + dy, rad, rad * (0.7 + r() * 0.3), r() * Math.PI, 0, Math.PI * 2);
      g.fill();
    }
  }
  return c;
}

/** Woven grid around the mean of the photos, for cloth and carpet. */
function weave(cell) {
  const [c, g] = canvas();
  const r = rng(11);
  for (let y = 0; y < SIZE; y += cell) {
    for (let x = 0; x < SIZE; x += cell) {
      const v = Math.round((((x + y) / cell) % 2 ? 175 : 235) - r() * 25);
      g.fillStyle = `rgb(${v},${v},${v})`;
      g.fillRect(x, y, cell, cell);
    }
  }
  return c;
}

/** Woven check of the eighties, 64 threads wide and high: light and dark bands that cross, a thin red line in the dark ones. */
function check() {
  const N = 128, thread = (k) => (k < 30 ? [0.55, 0.57, 0.59] : k > 45 && k < 49 ? [0.6, 0.13, 0.1] : [0.13, 0.135, 0.15]);
  return drawn(N, N, true, (x, y) => {
    const a = x >> 1, b = y >> 1, over = ((a + b) & 3) < 2, side = over ? x & 1 : y & 1, wire = thread(over ? a : b);
    const shade = (side ? 0.86 : 1.06) * (0.94 + 0.12 * (((a * 7 + b * 13) % 5) / 4)); // every thread is round
    return [...wire.map((v) => v * shade), 1];
  });
}

/** 2x2 twill carbon: tows that alternate direction, each with a soft sheen across it. */
function carbon() {
  const [c, g] = canvas();
  const n = 16, s = SIZE / n;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const across = Math.floor((i + j) / 2) % 2 === 0;
      const grd = across ? g.createLinearGradient(i * s, 0, i * s + s, 0) : g.createLinearGradient(0, j * s, 0, j * s + s);
      grd.addColorStop(0, '#16181b');
      grd.addColorStop(0.5, across ? '#3a3f46' : '#2a2e33');
      grd.addColorStop(1, '#121315');
      g.fillStyle = grd;
      g.fillRect(i * s, j * s, s, s);
    }
  }
  return repeating(new THREE.CanvasTexture(c), true);
}

/** Fine lines along u: brightness, and a slope across them with the roughness. */
function brushed() {
  const r = rng(5), H = 256, W = 32, line = Array.from({ length: H }, () => r());
  const at = (x, y) => line[y] * 0.7 + 0.3 * line[(y + (x >> 4) + 1) % H];
  return [drawn(W, H, true, (x, y) => { const v = 0.86 + 0.14 * at(x, y); return [v, v, v, 1]; }),
    drawn(W, H, false, (x, y) => [0.5, 0.5 + 0.1 * (at(x, y) - 0.5), 0.5 + 0.3 * (at(x, y) - 0.5), 1])];
}

/**
 * Stitched leather, STITCH.tile stitches long. Lower half of v: one row of thread. Upper half: two panels that meet in a
 * groove, sewn down on both sides. Alpha 0 marks the thread; the second picture holds the relief and the roughness.
 */
function stitches() {
  const W = 128, H = 128, L = W / STITCH.tile, bump = (d, w) => Math.max(0, 1 - (d / w) ** 2);
  /** [height, thread 0..1, shade] at a pixel; the rows repeat along x. */
  const point = (x, y) => {
    const twin = y >= H / 2, v = (y % (H / 2)) / (H / 2) - 0.5, rows = twin ? [-0.25, 0.25] : [0];
    const wide = twin ? 0.075 : 0.2;
    let h = twin ? -1.6 * bump(v, 0.09) ** 0.5 + 0.7 * bump(Math.abs(v) - 0.13, 0.13) : 0, thread = 0, shade = twin ? 1 - 0.75 * bump(v, 0.08) : 1;
    for (const c of rows) {
      const s = ((x % L) + L) % L / L - 0.5, lean = c + s * wide * 0.5; // each stitch lies a little across
      const d = Math.abs(v - lean) / wide, along = Math.max(0, Math.abs(s) - 0.26) / 0.12, e = Math.hypot(d, along);
      h -= 0.7 * bump(v - c, wide * 2.4);
      shade *= 1 - 0.55 * Math.max(0, bump(e, 1.7) - 0.1);
      if (e < 1) { thread = Math.min(1, (1 - e) * 4); h += 1.9 * Math.sqrt(1 - e * e) + 0.16 * Math.sin((s * 3 + v / wide) * 9); }
    }
    return [h, thread, shade];
  };
  const all = Array.from({ length: H * L }, (_, i) => point(i % L, Math.floor(i / L))), get = (x, y) => all[y * L + (x + L) % L]; // one stitch is enough, the others are the same
  return [drawn(W, H, true, (x, y) => { const [, t, s] = get(x, y); return [s, s, s, 1 - t]; }),
    drawn(W, H, false, (x, y) => {
      const k = 0.17, half = y >= H / 2 ? H / 2 : 0, up = half + ((y - half + 1) % (H / 2)), down = half + ((y - half - 1 + H / 2) % (H / 2));
      return [0.5 - k * (get(x + 1, y)[0] - get(x - 1, y)[0]), 0.5 - k * (get(x, up)[0] - get(x, down)[0]), 0.6, 1];
    })];
}

const plain = () => once('plain', () => [drawn(1, 1, true, () => [1, 1, 1, 1]), drawn(1, 1, false, () => [0.5, 0.5, 0.5, 1])]);
/** Pictures of a photo surface; `b`: mean roughness (0..255) in its relief picture. */
const photoPair = (key, b, standIn) => ({
  pictures: () => once(key, () => [photo(key, { standIn }), photo(key, { normal: true, standIn: flatStandIn(`#8080${b.toString(16)}`) })]),
  size: PHOTOS[key].size, mean: MEAN, packMean: b / 255,
});
const clothPhoto = photoPair('cloth', 142, () => weave(4)), leatherPhoto = photoPair('leather', 157, () => grain(7, 5200, 206, 26));

/**
 * Kinds of surface: pictures, metres per repeat (`size`; none = the uv of the geometry count) and the numbers of
 * cabinMaterial(). Plastic is moulded with a leather grain, as in real cars, only finer and flatter.
 */
const SURFACES = {
  leather: { ...leatherPhoto, relief: 1, rough: 0.56, grain: 0.9, edge: 0.3 },
  suede: { ...photoPair('suede', 181, () => grain(23, 5200, 206, 30)), relief: 0.9, rough: 0.95, grain: 0.3, edge: 2.2 },
  cloth: { ...clothPhoto, size: [0.11, 0.11], relief: 0.6, rough: 0.92, grain: 0.3, edge: 1.1 },
  check: { ...clothPhoto, pictures: () => [once('check', check), clothPhoto.pictures()[1]], size: [0.06, 0.06], mean: 1, relief: 0.45, rough: 0.92, grain: 0.3, edge: 0.8 },
  carpet: { ...photoPair('carpet', 207, () => weave(8)), relief: 1.3, rough: 1, edge: 1.2 },
  plastic: { ...leatherPhoto, size: [0.11, 0.11], relief: 0.7, rough: 0.64, grain: 0.6 },
  gloss: { ...leatherPhoto, size: [0.07, 0.07], relief: 0.5, rough: 0.34, grain: 0.4 },
  metal: { pictures: () => once('metal', brushed), relief: 1, packMean: 0.5, rough: 0.36, grain: 0.8, metal: 0.92 },
  chrome: { pictures: plain, rough: 0.14, metal: 1 },
  paint: { pictures: plain, rough: 0.42 },
  stitch: { pictures: () => once('stitch', stitches), relief: 1, packMean: 0.6, rough: 0.55 },
  carbon: { pictures: () => once('carbon', () => [carbon(), plain()[1]]), rough: 0.24 },
};

/**
 * Material of one kind for the car whose light is `light` (cabinLight).
 * @param {string} kind of SURFACES
 * @param {object} [o] numbers of cabinMaterial() that differ, and `per`: uv units per metre (metricUv), default UV
 */
export function cabinSurface(light, kind, { per = UV, ...o } = {}) {
  const { pictures, size, ...look } = SURFACES[kind], [map, pack] = pictures();
  return cabinMaterial(light, { map, pack, tile: size ? [1 / (per * size[0]), 1 / (per * size[1])] : [1, 1], ...look, ...o });
}

/** A kind of SURFACES as armMaterial() wants it. */
const armKind = (kind, o) => { const { pictures, ...look } = SURFACES[kind], [map, pack] = pictures(); return { map, pack, ...look, ...o }; };
/** Glove: suede, and leather where its mask says so. Sleeve: cloth, and a knitted cuff. */
const ARMS = {
  glove: () => ({ main: armKind('suede', { size: [0.16, 0.16], relief: 1.1, rough: 0.9, edge: 0.4 }), second: armKind('leather', { size: [0.16, 0.16], relief: 0.8, rough: 0.46 }), worn: 0.8 }),
  sleeve: () => ({ main: armKind('cloth', { size: [0.14, 0.14], edge: 0.5 }), second: armKind('cloth', { size: [0.05, 0.05], relief: 0.25, rough: 0.96, edge: 1.1 }), print: 0.35 }),
};
/** Material of the driver's 'glove' or 'sleeve'; o: colors and shade of armMaterial(). */
export function armSurface(light, part, o) {
  const picture = (css, normal) => photo(part, { normal, standIn: flatStandIn(css) });
  return armMaterial(light, { ...ARMS[part](), folds: picture('#8080ff', true), mask: picture('#000000', false), ...o });
}

/** Plate with its own picture: `map` in colour, `lit` what glows in it. */
export const cabinPicture = (light, map, lit, { glow = 0.9, rough = 0.42 } = {}) => cabinMaterial(light, { map, pack: lit, lit: glow, rough });

/**
 * Planar UVs in metres from the dominant normal axis, so a texture keeps its scale on every face.
 * @param {THREE.BufferGeometry} g
 * @param {number} perMetre uv units per metre
 */
export function metricUv(g, perMetre) {
  const p = g.attributes.position, n = g.attributes.normal;
  let uv = g.attributes.uv;
  if (!uv) { uv = new THREE.Float32BufferAttribute(new Float32Array(p.count * 2), 2); g.setAttribute('uv', uv); }
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    if (ax >= ay && ax >= az) uv.setXY(i, z * perMetre, y * perMetre);
    else if (ay >= az) uv.setXY(i, x * perMetre, z * perMetre);
    else uv.setXY(i, x * perMetre, y * perMetre);
  }
  return g;
}
