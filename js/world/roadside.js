// Roadside of a pass, drawn from planRoadside (roadsidePlan.js): rock outcrops and retaining walls on the
// mountain side, a concrete gutter, ferns and bushes, guide posts with reflectors, chevrons in the hairpins,
// warning signs, distance posts, power poles with sagging wires and a near tree row. All instanced per kind
// and variant, split into cells that are hidden beyond a per-kind distance.
import * as THREE from 'three';
import { scatter, merge, bakeCells } from './instances.js';
import { matteMaterial } from './matte.js';
import { seeded, fbm2, noise2 } from './noise.js';
import { rockTexture, leafTexture } from './textures.js';
import { treeParts, leafMaterial } from './scenery.js';
import { planRoadside } from './roadsidePlan.js';


function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}
function tex(c, { repeat = false, srgb = true, aniso = 4 } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.anisotropy = aniso;
  return t;
}

// The atlases never change: drawn on the first track load, reused by later ones (new textures each time,
// the world disposes them as before).
let retainingPixels = null, plantPixels = null;

/** Retaining walls, three looks in one atlas (rows): concrete blocks, shotcrete with drains, stone masonry. */
function retainingTexture() {
  retainingPixels ??= drawRetaining();
  return tex(retainingPixels);
}

function drawRetaining() {
  const [c, g] = canvas(256, 768);
  const rnd = seeded(303);
  const img = g.createImageData(256, 768);
  for (let y = 0; y < 768; y++) {
    for (let x = 0; x < 256; x++) {
      const row = Math.floor(y / 256), u = x / 256, v = (y % 256) / 256;
      const n = fbm2(u * 8, v * 8 + row * 9, 4, 8, 61), f = rnd();
      let r, gg, b;
      if (row === 0) { // blocks: 4 x 3 grid, each block a slightly different tone, dark joints
        const bx = Math.floor(u * 4), by = Math.floor(v * 3), tone = noise2(bx * 3.1, by * 5.7 + 2, 0, 5);
        const joint = Math.min(Math.abs(u * 4 - Math.round(u * 4)), Math.abs(v * 3 - Math.round(v * 3))) < 0.018;
        const k = joint ? 70 : 132 + (tone - 0.5) * 30 + (n - 0.5) * 34 + (f - 0.5) * 10;
        r = k; gg = k - 1; b = k - 5;
      } else if (row === 1) { // shotcrete: lumpy, damp streaks, drain holes in a grid
        const streak = fbm2(u * 22, v * 1.5, 3, 22, 9);
        let k = 118 + (n - 0.5) * 50 + (f - 0.5) * 16 - Math.max(0, streak - 0.55) * 90;
        const hx = (u * 3) % 1 - 0.5, hy = (v * 2) % 1 - 0.5;
        if (hx * hx + hy * hy < 0.0035) k = 30;
        r = k * 0.96; gg = k; b = k * 0.93;
      } else { // stone masonry: irregular cells
        const cx = u * 6 + noise2(v * 5, u * 5, 0, 3) * 0.7, cy = v * 5 + noise2(u * 5, v * 5, 0, 4) * 0.7;
        const fx = cx % 1, fy = cy % 1;
        const edge = Math.min(fx, 1 - fx, fy, 1 - fy);
        const tone = noise2(Math.floor(cx) * 1.7, Math.floor(cy) * 2.3, 0, 8);
        const k = edge < 0.06 ? 52 : 96 + (tone - 0.5) * 50 + (n - 0.5) * 40;
        r = k * 1.02; gg = k; b = k * 0.9;
      }
      const moss = Math.max(0, fbm2(u * 3, v * 3 + row, 3, 3, 71) - 0.6) * 3 * (1 - v * 0.6);
      const i = (y * 256 + x) * 4;
      img.data[i] = r * (1 - moss * 0.5); img.data[i + 1] = gg * (1 - moss * 0.12); img.data[i + 2] = b * (1 - moss * 0.6); img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  return c;
}

/** Plants atlas, 2 x 2: fern, grass tuft, bush leaves, bamboo leaves. Transparent ground. */
function plantTexture() {
  const S = 512;
  plantPixels ??= drawPlants(S);
  const t = new THREE.DataTexture(plantPixels, S, S);
  t.colorSpace = THREE.SRGBColorSpace;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

function drawPlants(S) {
  const H = S / 2;
  const [c, g] = canvas(S, S);
  const rnd = seeded(404);
  const leaf = (x, y, a, len, w, hue, light) => {
    g.save(); g.translate(x, y); g.rotate(a);
    g.fillStyle = `hsl(${hue},${35 + rnd() * 20}%,${light}%)`;
    g.beginPath(); g.ellipse(len / 2, 0, len / 2, w, 0, 0, 7); g.fill(); g.restore();
  };
  // Fern: fronds arching from the bottom centre.
  for (let f = 0; f < 9; f++) {
    const a = -Math.PI / 2 + (f - 4) * 0.28 + (rnd() - 0.5) * 0.2, len = 150 + rnd() * 80;
    for (let k = 0; k < 26; k++) {
      const t = k / 26, bend = t * t * 0.9 * Math.sign(a + Math.PI / 2 || 1);
      const x = H / 2 + Math.cos(a + bend) * len * t, y = H - 4 + Math.sin(a + bend) * len * t;
      const l = (1 - t) * 26 + 6;
      for (const s of [1, -1]) leaf(x, y, a + bend + s * 1.2, l, 3.2, 95 + rnd() * 25, 18 + rnd() * 16);
    }
  }
  // Grass tuft.
  for (let k = 0; k < 140; k++) {
    const x0 = H + H / 2 + (rnd() - 0.5) * 70, a = -Math.PI / 2 + (rnd() - 0.5) * 1.1, len = 90 + rnd() * 140;
    g.strokeStyle = `hsl(${70 + rnd() * 30},${30 + rnd() * 20}%,${20 + rnd() * 22}%)`;
    g.lineWidth = 2 + rnd() * 2;
    g.beginPath(); g.moveTo(x0, H - 2);
    g.quadraticCurveTo(x0 + Math.cos(a) * len * 0.5, H - 2 + Math.sin(a) * len * 0.5, x0 + Math.cos(a + (rnd() - 0.5) * 0.6) * len, H - 2 + Math.sin(a) * len);
    g.stroke();
  }
  // Bush: dense round leaf mass.
  for (let k = 0; k < 700; k++) {
    const a = rnd() * 7, d = Math.pow(rnd(), 0.6) * H * 0.44;
    leaf(H / 2 + Math.cos(a) * d, H + H / 2 + Math.sin(a) * d * 0.85, rnd() * 7, 14 + rnd() * 8, 5 + rnd() * 2, 80 + rnd() * 30, 14 + rnd() * 20);
  }
  // Bamboo leaves: long narrow blades in sprays.
  for (let k = 0; k < 220; k++) {
    const x = H + 30 + rnd() * (H - 60), y = H + 20 + rnd() * (H - 60);
    leaf(x, y, Math.PI * 0.15 + rnd() * 0.9, 34 + rnd() * 22, 3.2, 78 + rnd() * 20, 22 + rnd() * 20);
  }
  const img = g.getImageData(0, 0, S, S);
  for (let i = 0; i < img.data.length; i += 4) {
    if (img.data[i + 3] < 8) { img.data[i] = 50; img.data[i + 1] = 66; img.data[i + 2] = 34; }
  }
  return new Uint8Array(img.data.buffer);
}

/** Sign atlas, 4 x 2 cells of 128 px: chevron, 4 warning signs, 3 distance plates (+ spare). */
function signTexture() {
  const [c, g] = canvas(512, 256);
  const cell = (i) => [(i % 4) * 128, Math.floor(i / 4) * 128];
  // 0: chevron, yellow arrows on black
  {
    const [x, y] = cell(0);
    g.fillStyle = '#111'; g.fillRect(x, y, 128, 128);
    g.fillStyle = '#f2c21b';
    for (const off of [18, 62]) {
      g.beginPath(); g.moveTo(x + off, y + 14); g.lineTo(x + off + 34, y + 64); g.lineTo(x + off, y + 114);
      g.lineTo(x + off + 18, y + 114); g.lineTo(x + off + 52, y + 64); g.lineTo(x + off + 18, y + 14); g.closePath(); g.fill();
    }
  }
  // 1-4: yellow diamond warnings: hairpin left/right, curve left/right
  for (let k = 0; k < 4; k++) {
    const [x, y] = cell(1 + k);
    g.clearRect(x, y, 128, 128);
    g.fillStyle = '#16130c';
    g.beginPath(); g.moveTo(x + 64, y + 2); g.lineTo(x + 126, y + 64); g.lineTo(x + 64, y + 126); g.lineTo(x + 2, y + 64); g.closePath(); g.fill();
    g.fillStyle = '#f0b81c';
    g.beginPath(); g.moveTo(x + 64, y + 9); g.lineTo(x + 119, y + 64); g.lineTo(x + 64, y + 119); g.lineTo(x + 9, y + 64); g.closePath(); g.fill();
    const flip = k % 2 ? -1 : 1, hairpin = k < 2;
    g.save(); g.translate(x + 64, y + 66); g.scale(flip, 1);
    g.strokeStyle = '#16130c'; g.lineWidth = 9; g.lineCap = 'round';
    g.beginPath();
    if (hairpin) { g.moveTo(10, 32); g.lineTo(10, -6); g.arc(-4, -6, 14, 0, Math.PI, true); g.lineTo(-18, 14); }
    else { g.moveTo(8, 32); g.quadraticCurveTo(10, -8, -16, -16); }
    g.stroke();
    g.fillStyle = '#16130c'; g.beginPath();
    if (hairpin) { g.moveTo(-30, 8); g.lineTo(-6, 8); g.lineTo(-18, 30); } else { g.moveTo(-10, -30); g.lineTo(-30, -14); g.lineTo(-6, -4); }
    g.closePath(); g.fill();
    g.restore();
  }
  // 5-6: distance plates, white numbers on green
  for (let k = 0; k < 2; k++) {
    const [x, y] = cell(5 + k);
    g.fillStyle = '#f4f2ea'; g.fillRect(x, y, 128, 128);
    g.fillStyle = '#1f6b45'; g.fillRect(x + 8, y + 8, 112, 64);
    g.fillStyle = '#f4f2ea'; g.font = 'bold 46px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(['3.1', '7.4'][k], x + 64, y + 42);
    g.fillStyle = '#333'; g.font = 'bold 26px Arial, sans-serif'; g.fillText('km', x + 64, y + 100);
  }
  // 7: solid patches for posts and reflectors (see PATCH)
  {
    const [x, y] = cell(7);
    g.fillStyle = '#8f9296'; g.fillRect(x, y, 64, 64);
    g.fillStyle = '#e9e7df'; g.fillRect(x + 64, y, 64, 64);
    g.fillStyle = '#1b1b1b'; g.fillRect(x, y + 64, 64, 64);
    g.fillStyle = '#ff9a2a'; g.fillRect(x + 64, y + 64, 32, 64);
    g.fillStyle = '#f2f2ea'; g.fillRect(x + 96, y + 64, 32, 64);
  }
  // Emissive mask: only the reflector patches glow.
  const [ec, eg] = canvas(512, 256);
  eg.fillStyle = '#000'; eg.fillRect(0, 0, 512, 256);
  eg.fillStyle = '#ff7a10'; eg.fillRect(448 + 2, 192 + 2, 28, 60);
  eg.fillStyle = '#e8e8e0'; eg.fillRect(480 + 2, 192 + 2, 28, 60);
  return { map: tex(c, { aniso: 8 }), emissive: tex(ec) };
}
/** uv of the solid patches in the sign atlas */
const PATCH = { grey: [0.8125, 0.375], white: [0.9375, 0.375], black: [0.8125, 0.125], orange: [0.906, 0.125], clear: [0.969, 0.125] };

/** Box with uv mapped to one atlas cell (index of a 4 x 2 grid) on its +z face, grey elsewhere. */
function plate(w, h, d, cellIndex, mirror = false) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv, u0 = (cellIndex % 4) / 4, v0 = 1 - (Math.floor(cellIndex / 4) + 1) / 2;
  for (let i = 0; i < uv.count; i++) {
    const front = i >= 16 && i < 20; // +z face
    if (front) uv.setXY(i, u0 + (mirror ? 1 - uv.getX(i) : uv.getX(i)) / 4, v0 + uv.getY(i) / 2);
    else uv.setXY(i, ...PATCH.grey);
  }
  return g;
}
/** All uvs on one texel, for parts that only need one colour. */
function flatUv(g, u = 0.999, v = 0.001) {
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, u, v);
  return g;
}

/** Lumpy rock: an icosphere pushed by noise, flattened at the bottom. */
function rockGeometry(seed) {
  const g = new THREE.IcosahedronGeometry(1, 1);
  const p = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const k = 0.7 + 0.55 * fbm2(v.x * 1.3 + seed * 3.1, v.z * 1.3 + v.y * 0.7, 3, 0, seed + 5);
    v.multiplyScalar(k);
    v.x *= 1.35; v.y *= seed % 2 ? 1.1 : 0.8; v.z *= 1.05;
    if (v.y < -0.2) v.y = -0.2 + (v.y + 0.2) * 0.2;
    p.setXYZ(i, v.x, v.y + 0.2, v.z);
  }
  const out = g.toNonIndexed(); // crisp facets read as broken rock
  g.dispose();
  out.computeVertexNormals();
  const uv = out.attributes.uv, q = out.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, q.getX(i) * 0.45 + q.getZ(i) * 0.2, q.getY(i) * 0.45);
  return out;
}

/** Cross of upright cards sampling one cell of the plant atlas. */
function plantGeometry(cellIndex, w, h, cards = 3) {
  const list = [];
  const u0 = (cellIndex % 2) / 2, v0 = 1 - (Math.floor(cellIndex / 2) + 1) / 2;
  for (let k = 0; k < cards; k++) {
    const g = new THREE.PlaneGeometry(w, h).translate(0, h / 2, 0).rotateY((k * Math.PI) / cards);
    const uv = g.attributes.uv, n = g.attributes.normal;
    for (let i = 0; i < uv.count; i++) { uv.setXY(i, u0 + uv.getX(i) / 2, v0 + uv.getY(i) / 2); n.setXYZ(i, 0, 1, 0); }
    list.push(g);
  }
  return merge(list);
}

function bambooGeometry() {
  const parts = [];
  const rnd = seeded(77);
  for (let k = 0; k < 7; k++) {
    const x = (rnd() - 0.5) * 1.2, z = (rnd() - 0.5) * 1.2, h = 4 + rnd() * 3;
    // Stems sample the dense middle of the bush cell: opaque, green.
    parts.push(flatUv(new THREE.CylinderGeometry(0.025, 0.035, h, 5, 1, true).translate(x, h / 2, z).rotateZ((rnd() - 0.5) * 0.15), 0.25, 0.25));
    for (let j = 0; j < 3; j++) {
      const g = new THREE.PlaneGeometry(1.6, 1.4).rotateY(rnd() * 3).translate(x, h * (0.55 + j * 0.16), z);
      const uv = g.attributes.uv, n = g.attributes.normal;
      for (let i = 0; i < uv.count; i++) { uv.setXY(i, 0.5 + uv.getX(i) / 2, uv.getY(i) / 2); n.setXYZ(i, 0, 1, 0); }
      parts.push(g);
    }
  }
  return merge(parts);
}

/**
 * Build the roadside of a pass.
 * @param {THREE.Scene} scene
 * @param {object} track contract Track (a pass)
 * @param {{ heightAt(x, z): number }} terrain
 * @param {'low'|'medium'|'high'} quality
 * @param {object} mood Mood (fog.far decides how far the cells are drawn)
 * @returns {{ items: number, update(focus): void, dispose(): void }}
 */
export function createRoadside(scene, track, terrain, quality, mood = {}) {
  const group = new THREE.Group();
  group.name = 'roadside';
  const trash = [], sets = [];
  const keep = (x) => { trash.push(x); return x; };
  const plan = planRoadside(track, quality, terrain.heightAt);
  const far = (mood.fog?.far ?? 900) * 0.85;
  const q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3();
  const rnd = seeded(808);
  const by = (kind, variant) => plan.filter((it) => it.kind === kind && (variant === undefined || it.variant === variant));
  const mat4 = (it, sx = 1, sy = 1, sz = 1, tilt = 0) => {
    e.set(tilt, it.yaw, 0, 'YXZ');
    return new THREE.Matrix4().compose(p.set(it.x, it.y, it.z), q.setFromEuler(e), s.set(it.scale * sx, it.scale * sy, it.scale * sz));
  };
  const tint = (lo, hi, r = 1, g = 1, b = 1) => { const k = lo + rnd() * (hi - lo); return new THREE.Color(k * r, k * g, k * b); };
  const CELL = 220;
  // One baked mesh per material and cell: pieces from every kind that share a material go together.
  const bake = (material, pieces, hideAt, order = -2) => {
    if (pieces.length) sets.push(bakeCells(group, material, pieces, { cell: CELL, hideAt: Math.min(far, hideAt), order }));
  };
  const lit = (params, patch, key) => { const m = keep(matteMaterial(params, patch, key)); m.vertexColors = true; return m; };

  // ---- rock outcrops: four lumpy shapes, rock texture, tone per piece
  {
    const mat = lit({ map: keep(rockTexture()) });
    const geos = [1, 2, 3, 4].map((v) => keep(rockGeometry(v)));
    bake(mat, by('rock').map((it) => ({ geometry: geos[it.variant], m: mat4(it, 1, 0.9 + (it.variant % 2) * 0.4, 0.9), color: tint(0.65, 1.05, 1, 1.02, 0.95) })), 280);
  }

  // ---- retaining walls: 4.1 m panels leaning back, the atlas row picks the look
  {
    const mat = lit({ map: keep(retainingTexture()) });
    const geos = [0, 1, 2].map((v) => {
      const g = new THREE.BoxGeometry(4.1, 4.2, 0.45).translate(0, 1.9, 0.22);
      const pos = g.attributes.position, uv = g.attributes.uv;
      for (let i = 0; i < pos.count; i++) {
        pos.setZ(i, pos.getZ(i) + Math.max(0, pos.getY(i)) * 0.12); // lean back, away from the road
        uv.setXY(i, uv.getX(i), (2 - v) / 3 + uv.getY(i) / 3);
      }
      g.computeVertexNormals();
      const cap = flatUv(new THREE.BoxGeometry(4.1, 0.25, 0.6).translate(0, 4.05, 0.72), 0.5, (2 - v) / 3 + 0.17);
      return keep(merge([g, cap]));
    });
    bake(mat, by('retaining').map((it) => ({ geometry: geos[it.variant], m: mat4(it), color: tint(0.82, 1.02) })), 380);
  }

  // ---- gutter: flat concrete strip with a dark channel, lying in the runoff
  {
    const [c, g] = canvas(16, 64);
    const grad = g.createLinearGradient(0, 0, 0, 64);
    grad.addColorStop(0, '#a9a69c'); grad.addColorStop(0.18, '#8b887f'); grad.addColorStop(0.32, '#3c3b36');
    grad.addColorStop(0.68, '#34332f'); grad.addColorStop(0.82, '#7e7b72'); grad.addColorStop(1, '#a3a096');
    g.fillStyle = grad; g.fillRect(0, 0, 16, 64);
    const mat = lit({ map: keep(tex(c)), polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
    const geo = keep(new THREE.BoxGeometry(2.04, 0.06, 0.52).translate(0, 0.02, 0));
    const uv = geo.attributes.uv, pos = geo.attributes.position;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.5, 1 - (pos.getZ(i) + 0.26) / 0.52);
    bake(mat, by('gutter').map((it) => ({ geometry: geo, m: mat4(it), color: tint(0.75, 1) })), 150, -1);
  }

  // ---- undergrowth: fern, grass, bush, bamboo
  {
    const mat = keep(leafMaterial(keep(plantTexture())));
    mat.vertexColors = true;
    const geos = [plantGeometry(0, 1.5, 1.1), plantGeometry(1, 1.2, 0.9, 2), plantGeometry(2, 2.0, 1.6), bambooGeometry()].map(keep);
    const hide = quality === 'low' ? 100 : quality === 'high' ? 170 : 140;
    bake(mat, by('undergrowth').map((it) => ({
      geometry: geos[it.variant], m: mat4(it, 1, it.variant === 3 ? 0.8 + rnd() * 0.4 : 1), color: tint(0.7, 1.15, 1.02, 1, 0.9),
    })), hide, 2);
  }

  // ---- signs and posts: one atlas, one material; reflectors glow through the emissive mask
  const pieces = [], poles = [];
  {
    const atlas = signTexture();
    keep(atlas.map); keep(atlas.emissive);
    const mat = lit({ map: atlas.map, emissiveMap: atlas.emissive, emissive: new THREE.Color(1.8, 1.8, 1.8), alphaTest: 0.5 });
    const white = new THREE.Color(1, 1, 1);
    // Delineator: white post, black band, reflector facing the driver (orange or clear).
    const post = keep(flatUv(new THREE.BoxGeometry(0.09, 1.05, 0.09).translate(0, 0.52, 0), ...PATCH.white));
    const band = keep(flatUv(new THREE.BoxGeometry(0.1, 0.12, 0.1).translate(0, 0.86, 0), ...PATCH.black));
    const glass = [PATCH.orange, PATCH.clear].map((uv) => keep(flatUv(new THREE.CylinderGeometry(0.05, 0.05, 0.03, 8).rotateX(Math.PI / 2).translate(0, 1.0, 0.05), ...uv)));
    for (const it of by('delineator')) {
      const m = mat4(it), c = tint(0.9, 1.05);
      pieces.push({ geometry: post, m, color: c }, { geometry: band, m, color: white }, { geometry: glass[it.variant], m, color: white });
    }
    // Chevron: board on two short posts; mirrored for the right side so the arrows point the way.
    const posts2 = keep(flatUv(merge([new THREE.BoxGeometry(0.07, 1.2, 0.07).translate(-0.2, 0.6, -0.04), new THREE.BoxGeometry(0.07, 1.2, 0.07).translate(0.2, 0.6, -0.04)]), ...PATCH.grey));
    const boards = [keep(plate(0.62, 0.78, 0.04, 0).translate(0, 1.55, 0)), keep(plate(0.62, 0.78, 0.04, 0, true).translate(0, 1.55, 0))];
    for (const it of by('chevron')) {
      const m = mat4(it, 1, it.scale, 1);
      pieces.push({ geometry: boards[it.side > 0 ? 0 : 1], m, color: white }, { geometry: posts2, m, color: white });
    }
    // Warning sign: diamond on a pole.
    const pole = keep(flatUv(new THREE.CylinderGeometry(0.04, 0.04, 2.3, 8).translate(0, 1.15, -0.04), ...PATCH.grey));
    const warn = [0, 1, 2, 3].map((v) => keep(plate(0.85, 0.85, 0.03, 1 + v).translate(0, 2.3, 0)));
    for (const it of by('warning')) {
      const m = mat4(it);
      pieces.push({ geometry: warn[it.variant], m, color: white }, { geometry: pole, m, color: white });
    }
    // Distance post: short white post, green plate.
    const kp = keep(flatUv(new THREE.BoxGeometry(0.14, 0.75, 0.14).translate(0, 0.37, 0), ...PATCH.white));
    const plates = [0, 1].map((v) => keep(plate(0.3, 0.3, 0.02, 5 + v).translate(0, 0.92, 0.0)));
    for (const it of by('kmpost')) {
      const m = mat4(it);
      pieces.push({ geometry: plates[it.variant % 2], m, color: white }, { geometry: kp, m, color: white });
    }
    // Power poles: wood or concrete, cross arm with insulators, a transformer can on some.
    const shaft = [
      keep(flatUv(new THREE.CylinderGeometry(0.11, 0.15, 9.6, 8).translate(0, 4.8, 0), ...PATCH.white)),
      keep(flatUv(new THREE.CylinderGeometry(0.12, 0.17, 10.2, 8).translate(0, 5.1, 0), ...PATCH.white)),
    ];
    const arm = keep(flatUv(merge([
      new THREE.BoxGeometry(0.1, 0.1, 1.9).translate(0, 8.9, 0),
      ...[-0.8, 0, 0.8].map((z) => new THREE.CylinderGeometry(0.035, 0.05, 0.22, 6).translate(0, 9.06, z)),
    ]), ...PATCH.black));
    const can = keep(flatUv(new THREE.CylinderGeometry(0.22, 0.22, 0.6, 8).translate(0.3, 7.3, 0), ...PATCH.grey));
    const wood = new THREE.Color('#5b4836'), concrete = new THREE.Color('#a5a399');
    for (const it of by('pole')) {
      const m = mat4(it);
      pieces.push({ geometry: shaft[it.variant], m, color: (it.variant ? concrete : wood).clone().multiplyScalar(0.85 + rnd() * 0.3) }, { geometry: arm, m, color: white });
      if (rnd() < 0.3) pieces.push({ geometry: can, m, color: white });
      poles.push(it);
    }
    bake(mat, pieces, 300);
  }

  // ---- wires: consecutive poles closer than 60 m, three conductors hanging in a catenary
  {
    poles.sort((a, b) => a.dist - b.dist);
    const pos = [];
    const top = (it, z, out) => {
      // The arm runs along local z (away from the road); insulator tops at y 9.17.
      out.set(it.x + Math.sin(it.yaw) * z * it.scale, it.y + 9.17 * it.scale, it.z + Math.cos(it.yaw) * z * it.scale);
      return out;
    };
    const a = new THREE.Vector3(), b = new THREE.Vector3();
    for (let i = 1; i < poles.length; i++) {
      const A = poles[i - 1], B = poles[i];
      const span = Math.hypot(B.x - A.x, B.z - A.z);
      if (span > 60 || B.dist - A.dist > 60) continue;
      const sag = 0.0012 * span * span + 0.4;
      for (const z of [-0.8, 0, 0.8]) {
        top(A, z, a); top(B, z, b);
        const SEG = 10;
        for (let k = 0; k < SEG; k++) {
          for (const t of [k / SEG, (k + 1) / SEG]) pos.push(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t - 4 * sag * t * (1 - t), a.z + (b.z - a.z) * t);
        }
      }
    }
    if (pos.length) {
      const g = keep(new THREE.BufferGeometry());
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.computeBoundingSphere();
      group.add(new THREE.LineSegments(g, keep(new THREE.LineBasicMaterial({ color: '#15171a' }))));
    }
  }

  // ---- near tree row: cedar, broadleaf, broadleaf leaning over the road. Instanced, with a far LOD.
  {
    const parts = {};
    for (const [v, conifer] of [[0, true], [1, false], [2, false]]) {
      const key = conifer ? 'c' : 'b';
      parts[key] ??= { near: keep(treeParts(conifer)), far: keep(treeParts(conifer, true)), mat: keep(leafMaterial(keep(leafTexture(conifer)))) };
      const P = parts[key];
      const items = by('treeNear', v).map((it) => ({
        m: mat4(it, 0.9 + rnd() * 0.2, conifer ? 1.05 + rnd() * 0.25 : 1, 0.9 + rnd() * 0.2, v === 2 ? -0.16 - rnd() * 0.12 : (rnd() - 0.5) * 0.06),
        color: tint(0.6, 0.95, 1.05, 1, 0.88),
      }));
      if (items.length) sets.push(scatter(group, [{ geometry: P.near, far: P.far, farAt: 28, material: P.mat, order: 2 }], items, { cast: false, receive: false, cell: 200, hideAt: Math.min(far, 380) }));
    }
  }

  scene.add(group);
  return {
    items: plan.length,
    update(focus) { for (const x of sets) x.update(focus); },
    dispose() {
      scene.remove(group);
      for (const x of sets) x.dispose();
      for (const t of trash) t.dispose();
    },
  };
}
