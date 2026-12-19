// Canvas textures for the cabin: leather grain, seat cloth, carbon weave and a stitched steering wheel rim.
// Each one is drawn once per page and shared by every car; they are small, so they live as long as the page
// and a car's dispose() leaves them alone.
import * as THREE from 'three';

const SIZE = 256;
let cache = null;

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

function texture(c, { color = true, repeat = true } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

/** Pebbled grain: light base with soft darker cells, tileable. Used as map (a tint) and as bump map. */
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

function leather() {
  return texture(grain(7, 5200, 238, 26));
}

/** Seat cloth: a fine woven grid with slight thread noise. */
function cloth() {
  const [c, g] = canvas();
  const r = rng(11);
  g.fillStyle = '#d8d8d8';
  g.fillRect(0, 0, SIZE, SIZE);
  for (let y = 0; y < SIZE; y += 4) {
    for (let x = 0; x < SIZE; x += 4) {
      const over = ((x >> 2) + (y >> 2)) % 2 === 0;
      const v = Math.round((over ? 250 : 185) - r() * 25);
      g.fillStyle = `rgb(${v},${v},${v})`;
      g.fillRect(x, y, over ? 4 : 3, over ? 3 : 4);
    }
  }
  return texture(c);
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
  g.strokeStyle = 'rgba(0,0,0,0.35)';
  g.lineWidth = 1;
  for (let k = 0; k <= SIZE; k += s) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k, SIZE); g.moveTo(0, k); g.lineTo(SIZE, k); g.stroke(); }
  return texture(c);
}

/**
 * Steering wheel rim: leather along the ring (u), around the tube (v). A double row of stitches runs on the
 * inner side of the rim (v = 0.5 on a three.js torus). `thread` is the stitch colour.
 */
function rim(thread) {
  const [c, g] = canvas(256, 128);
  g.drawImage(grain(23, 5200, 238, 30), 0, 0, 256, 256, 0, 0, 256, 128);
  // Seam groove.
  g.fillStyle = 'rgba(0,0,0,0.55)';
  g.fillRect(0, 62, 256, 4);
  g.strokeStyle = thread;
  g.lineWidth = 2.2;
  g.lineCap = 'round';
  for (let x = 0; x < 256; x += 8) {
    for (const [y0, y1] of [[52, 60], [76, 68]]) {
      g.beginPath(); g.moveTo(x + 1, y0); g.lineTo(x + 5, y1); g.stroke();
    }
  }
  const t = texture(c);
  t.repeat.set(6, 1); // about 6 mm per stitch around a 34 cm wheel
  return t;
}

/** Stitch line for trim seams: transparent with a dashed thread row across the middle (used on thin strips). */
function seam(thread) {
  const [c, g] = canvas(128, 16);
  g.fillStyle = '#1a1b1e';
  g.fillRect(0, 0, 128, 16);
  g.strokeStyle = thread;
  g.lineWidth = 3;
  for (let x = 2; x < 128; x += 10) { g.beginPath(); g.moveTo(x, 8); g.lineTo(x + 6, 8); g.stroke(); }
  const t = texture(c);
  t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

/**
 * The shared cabin textures, built on first use.
 * @returns {{leather: THREE.Texture, cloth: THREE.Texture, carbon: THREE.Texture,
 *   rim: Record<string, THREE.Texture>, seam: Record<string, THREE.Texture>, bump: THREE.Texture}}
 */
export function interiorTextures() {
  if (cache) return cache;
  const bump = texture(grain(7, 5200, 238, 60), { color: false });
  cache = {
    leather: leather(),
    bump,
    cloth: cloth(),
    carbon: carbon(),
    rim: { grey: rim('#8d9096'), red: rim('#c0322a'), orange: rim('#e2701c'), blue: rim('#3f74c4') },
    seam: { grey: seam('#8d9096'), red: seam('#c0322a'), orange: seam('#e2701c'), blue: seam('#3f74c4') },
  };
  return cache;
}

/**
 * Planar UVs in metres from the dominant normal axis, so a texture keeps its scale on every face.
 * @param {THREE.BufferGeometry} g
 * @param {number} perMetre texture repeats per metre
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
