// Developer tool, runs in the browser (dev/textures.html): shrinks the photo originals and draws the foliage atlas,
// 4 x 2 cells of 512 px: broadleaf, maple, cedar, cherry / bamboo, fern, grass, bush (js/world/photos.js FOLIAGE).
// Colour and coverage are separate pictures: colour bleeds into the empty parts, so far mip levels get no dark rims.
import { seeded } from '../js/world/noise.js';

const FROM = './photos/reference/textures/', C = 512, TAU = Math.PI * 2;
/** file: [original, colour size [w, h], normal size, roughness: 'pack' (into the blue of the normal map) or its size] */
const SURFACES = {
  'cedar-bark': ['japanese_cedar_bark', [512, 1024], [512, 1024]],
  bark: ['japanese_zelkova_bark', [512, 512], [512, 512]],
  'moss-rock': ['mossy_rock', [1024, 1024], [512, 512]],
  rock: ['lichen_rock', [1024, 1024], [512, 512]],
  'stone-wall': ['japanese_stone_wall', [1024, 1024], [512, 512]],
  litter: ['forest_leaves_02', [1024, 1024], null],
  grass: ['forrest_ground_01', [1024, 1024], null],
  roof: ['grey_roof_tiles_02', [512, 512], [512, 512]],
  asphalt: ['asphalt_04', [1024, 1024], [1024, 1024], 'pack'],
  'asphalt-old': ['asphalt_02', [1024, 1024], [512, 512]],
  concrete: ['concrete_floor_worn_001', [1024, 1024], [512, 512], [512, 512]],
  plaster: ['painted_plaster_wall', [1024, 1024], [512, 512]],
  shutter: ['painted_metal_shutter', [512, 512], [512, 512]],
  // The port (js/world/port/surfaces.js).
  container: ['container_side', [1024, 1024], [512, 512], 'pack'],
  corrugated: ['worn_corrugated_iron', [640, 640], [512, 512], 'pack'],
  'painted-steel': ['rusty_painted_metal', [1024, 1024], [512, 512], 'pack'],
  brick: ['factory_brick', [640, 640], [512, 512], 'pack'],
};
/** Cabin materials: [original, size, relief]. The colour becomes grey with this mean, so each car can tint it; normal (made
    stronger by `relief`: these scans are nearly flat) and roughness are packed. */
const CABIN = { leather: ['leather_white', [512, 512], 4], suede: ['scuba_suede', [512, 512], 2], cloth: ['jersey_melange', [512, 512], 2], carpet: ['dirty_carpet', [512, 512], 1] };
const CABIN_MEAN = 200;

const image = async (name) => { const i = new Image(); i.src = FROM + name; await i.decode(); return i; };
const canvas = (w, h = w) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d', { willReadFrequently: true })]; };
const shrink = (img, [w, h]) => { const [c, g] = canvas(w, h); g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, w, h); return c; };

/** Normal map with the roughness in its blue channel (a shader gets z back from x and y). */
function pack(normal, rough) {
  const g = normal.getContext('2d'), n = g.getImageData(0, 0, normal.width, normal.height), r = rough.getContext('2d').getImageData(0, 0, normal.width, normal.height).data;
  for (let i = 0; i < r.length; i += 4) n.data[i + 2] = r[i];
  g.putImageData(n, 0, 0);
  return normal;
}

/** Colour picture to grey, brightened to a mean of `mean` (0..255). */
function grey(c, mean) {
  const g = c.getContext('2d'), p = g.getImageData(0, 0, c.width, c.height), d = p.data;
  let sum = 0;
  for (let i = 0; i < d.length; i += 4) sum += d[i] = 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2];
  const k = mean / (sum / (d.length / 4));
  for (let i = 0; i < d.length; i += 4) d[i] = d[i + 1] = d[i + 2] = Math.min(255, mean + (d[i] * k - mean) * 0.8);
  g.putImageData(p, 0, 0);
  return c;
}

/** Normal map tilted `k` times as much, with its mean straight up. */
function stronger(c, k) {
  const g = c.getContext('2d'), p = g.getImageData(0, 0, c.width, c.height), d = p.data, mean = [0, 0];
  for (let i = 0; i < d.length; i += 4) { mean[0] += d[i]; mean[1] += d[i + 1]; }
  for (let i = 0; i < d.length; i += 4) for (const j of [0, 1]) d[i + j] = Math.min(255, Math.max(0, 128 + (d[i + j] - mean[j] / (d.length / 4)) * k));
  g.putImageData(p, 0, 0);
  return c;
}

/** Eight bamboo canes side by side, 64 px each, cut from a photo of a wall of canes. Every cane shows three joints, all at the same
    height (1/6, 3/6, 5/6), so the geometry can count joints (js/world/trees.js). [left, right, joints from the top] in the 1024 px original. */
const CANES = [[293, 332, [143, 480, 828]], [421, 461, [164, 507, 845]], [463, 503, [14, 352, 690]], [591, 631, [250, 598, 939]], [720, 760, [148, 478, 825]], [806, 844, [75, 416, 767]], [378, 419, [182, 527, 868]], [933, 972, [73, 413, 746]]];
/** Per cane: hue turn in degrees, saturation, brightness, white bloom under the joints 0..1, grey lichen 0..1. */
const CANE_LOOK = [[26, 0.95, 0.72, 0.85, 0], [20, 0.9, 0.82, 0.7, 0.1], [32, 0.85, 0.62, 0.95, 0.05], [14, 0.85, 0.88, 0.45, 0.2], [24, 0.8, 0.7, 0.6, 0.45], [2, 0.85, 0.95, 0.25, 0.25], [12, 0.55, 0.78, 0.35, 0.9], [-14, 0.62, 1.05, 0.1, 0.35]];
async function canes() {
  const W = 64, H = 1024, img = await image('Bamboo001A_2K-JPG_Color.jpg'), z = img.width / 1024, [c, g] = canvas(W * 8, H), rnd = seeded(77), cell = H / 3; g.imageSmoothingQuality = 'high';
  CANES.forEach(([a, b, joints], i) => {
    const [hue, sat, bright, bloom, lichen] = CANE_LOOK[i], [one, o] = canvas(W, H); o.imageSmoothingQuality = 'high'; o.filter = `hue-rotate(${hue}deg) saturate(${sat}) brightness(${bright})`;
    const x = (a + 4) * z, w = (b - a - 8) * z, [tall, t] = canvas(img.width, img.height * 2); t.drawImage(img, 0, 0); t.drawImage(img, 0, img.height); // the photo repeats downwards
    for (let k = 0; k < 3; k++) { const from = joints[k], to = k < 2 ? joints[k + 1] : joints[0] + 1024, y = (k + 0.5) * cell; for (const up of [0, -H]) o.drawImage(tall, x, from * z, w, (to - from) * z, 0, y + up, W, cell + 0.5); }
    o.filter = 'none';
    // Fine streaks along the cane, lichen in soft spots.
    for (let k = 0; k < 90; k++) { const l = 60 + rnd() * 260, y = rnd() * H; o.fillStyle = rnd() < 0.5 ? 'rgba(20,30,8,0.10)' : 'rgba(235,240,190,0.09)'; o.fillRect(rnd() * W, y, 0.6 + rnd() * 1.6, l); }
    for (let k = 0; k < 130 * lichen; k++) { const px = rnd() * W, py = rnd() * H, r = 2 + rnd() * 9, f = o.createRadialGradient(px, py, 0, px, py, r); f.addColorStop(0, `rgba(188,194,172,${0.2 + rnd() * 0.3})`); f.addColorStop(1, 'rgba(188,194,172,0)'); o.fillStyle = f; o.save(); o.translate(px, py); o.scale(1, 2.2); o.translate(-px, -py); o.fillRect(px - r, py - r, r * 2, r * 2); o.restore(); }
    for (let k = 0; k < 3; k++) {
      const y = (k + 0.5) * cell, f = o.createLinearGradient(0, y, 0, y + 74); f.addColorStop(0, `rgba(222,230,210,${0.75 * bloom})`); f.addColorStop(0.3, `rgba(214,224,200,${0.42 * bloom})`); f.addColorStop(1, 'rgba(210,220,196,0)'); o.fillStyle = f; o.fillRect(0, y, W, 74); // wax
      const d = o.createLinearGradient(0, y - 26, 0, y); d.addColorStop(0, 'rgba(24,30,8,0)'); d.addColorStop(1, 'rgba(24,30,8,0.34)'); o.fillStyle = d; o.fillRect(0, y - 26, W, 26);
      o.fillStyle = 'rgba(232,236,196,0.5)'; o.fillRect(0, y - 9, W, 4); o.fillStyle = 'rgba(38,30,16,0.85)'; o.fillRect(0, y - 4, W, 5); o.fillStyle = 'rgba(236,238,214,0.55)'; o.fillRect(0, y + 1, W, 3); // ridge, scar, rim
    }
    g.drawImage(one, i * W, 0);
  });
  return c;
}

/** Leaves of bamboo, shaped from the photo of a blade of grass: a short stalk, widest near it, a long tip, a pale rib. */
function spears(blades) {
  return blades.map((b, i) => {
    const W = 30, H = 170, [c, g] = canvas(W, H), side = i % 2 ? 1 : -1, w = 10 + (i % 3) * 1.6;
    g.beginPath(); g.moveTo(15, H); g.lineTo(15 - 1.4, H - 9); g.bezierCurveTo(15 - w * 1.25, H - 42, 15 - w * 0.95, H * 0.42, 15 + side * 2, 0); g.bezierCurveTo(15 + w * 0.95, H * 0.42, 15 + w * 1.25, H - 42, 15 + 1.4, H - 9); g.closePath(); g.clip();
    g.fillStyle = '#5c7a24'; g.fillRect(0, 0, W, H); g.globalAlpha = 0.75; g.drawImage(b, b.width * 0.2, b.height * 0.25, b.width * 0.6, b.height * 0.5, 0, 0, W, H); g.globalAlpha = 1;
    g.fillStyle = 'rgba(8,22,2,0.26)'; g.fillRect(side > 0 ? 15 : 0, 0, 15, H);
    g.strokeStyle = 'rgba(222,232,150,0.6)'; g.lineWidth = 1.3; g.beginPath(); g.moveTo(15, H); g.quadraticCurveTo(15, H * 0.5, 15 + side * 2, 0); g.stroke();
    return c;
  });
}

/** Cut single leaves out of a leaf photo: boxes [x, y, w, h] in the 1024 px original, stem at the bottom. */
async function cutLeaves(id, boxes) {
  const colour = await image(`${id}_1K-JPG_Color.jpg`), alpha = await image(`${id}_1K-JPG_Opacity.jpg`);
  return boxes.map(([x, y, w, h]) => {
    const [c, g] = canvas(w, h), [, m] = canvas(w, h);
    g.drawImage(colour, x, y, w, h, 0, 0, w, h); m.drawImage(alpha, x, y, w, h, 0, 0, w, h);
    const a = g.getImageData(0, 0, w, h), b = m.getImageData(0, 0, w, h).data;
    for (let i = 0; i < a.data.length; i += 4) a.data[i + 3] = b[i] < 60 ? 0 : b[i];
    g.putImageData(a, 0, 0);
    return c;
  });
}
/** The same leaf in several tones: [hue degrees, saturation, brightness]. Filters are slow, so once per tone. */
const tones = (leaves, list) => list.map(([h, s, b]) => leaves.map((l) => { const [c, g] = canvas(l.width, l.height); g.filter = `hue-rotate(${h}deg) saturate(${s}) brightness(${b})`; g.drawImage(l, 0, 0); return c; }));

/** Twig: a curved main stem from the bottom centre with side stems. Returns places to hang leaves on: [x, y, angle, depth 0..1]. */
function twig(g, rnd, { stems = 7, reach = 210, colour = '#4a382b', width = 7, up = 375 } = {}) {
  const spots = [], point = (t) => [C / 2 + Math.sin(t * 2.4) * 26, C - 14 - t * up];
  g.lineCap = 'round'; g.strokeStyle = colour;
  for (let i = 0; i < 24; i++) { const [x, y] = point(i / 24), [u, v] = point((i + 1) / 24); g.lineWidth = width * (1 - i / 28); g.beginPath(); g.moveTo(x, y); g.lineTo(u, v); g.stroke(); }
  for (let k = 0; k < stems; k++) {
    const t = 0.14 + 0.8 * k / stems, s = k % 2 ? 1 : -1, [x, y] = point(t), len = reach * (1 - 0.55 * t) * (0.8 + rnd() * 0.35), a = -Math.PI / 2 + s * (1.05 - 0.35 * t);
    for (let j = 1; j <= 7; j++) {
      const q = j / 7, bend = a - s * 0.25 * q, px = x + Math.cos(bend) * len * q, py = y + Math.sin(bend) * len * q;
      const o = (j - 1) / 7, bo = a - s * 0.25 * o;
      g.lineWidth = width * 0.5 * (1 - 0.8 * q); g.beginPath(); g.moveTo(x + Math.cos(bo) * len * o, y + Math.sin(bo) * len * o); g.lineTo(px, py); g.stroke();
      spots.push([px, py, bend, q]);
    }
  }
  for (let i = 4; i <= 24; i += 2) { const [x, y] = point(i / 24); spots.push([x, y, -Math.PI / 2 + (rnd() - 0.5), i / 24]); }
  return spots;
}
/** Hang a leaf picture with its stem at x, y, pointing along angle. */
function hang(g, leaf, x, y, angle, size, flat = 1) { // flat < 1: seen from the side
  g.save(); g.translate(x, y); g.rotate(angle + Math.PI / 2); g.scale(flat, 1);
  g.drawImage(leaf, -size * leaf.width / leaf.height / 2, -size, size * leaf.width / leaf.height, size);
  g.restore();
}
/** Three layers, dark at the back to light at the front, each leaf with a soft shadow on the ones below. */
function leafy(g, rnd, spots, layers, sizes, perSpot, spread = 1.5, wide = 1) {
  layers.forEach((set, k) => {
    g.shadowColor = 'rgba(8,16,4,0.55)'; g.shadowBlur = 5; g.shadowOffsetY = 2;
    for (const [x, y, a] of spots) for (let i = 0; i < perSpot; i++) {
      if (rnd() < 0.18) continue;
      hang(g, set[Math.floor(rnd() * set.length)], x + (rnd() - 0.5) * 14, y + (rnd() - 0.5) * 14, a + (rnd() - 0.5) * spread * 2, sizes[0] + rnd() * (sizes[1] - sizes[0]), (0.55 + rnd() * 0.45) * wide);
    }
  });
  g.shadowColor = 'transparent';
}

function mapleLeaf(hue, light) {
  const [c, g] = canvas(96);
  g.translate(48, 60);
  const lobes = [-2.05, -1.32, -0.64, 0, 0.64, 1.32, 2.05], len = [20, 32, 41, 46, 41, 32, 20];
  lobes.forEach((a, i) => {
    g.save(); g.rotate(a);
    const f = g.createLinearGradient(0, 0, 0, -len[i]);
    f.addColorStop(0, `hsl(${hue},70%,${light - 5}%)`); f.addColorStop(1, `hsl(${hue + 6},76%,${light + 7}%)`);
    g.fillStyle = f; g.beginPath(); g.moveTo(-3, 3); g.quadraticCurveTo(-8, -len[i] * 0.55, 0, -len[i]); g.quadraticCurveTo(8, -len[i] * 0.55, 3, 3); g.fill();
    g.strokeStyle = `hsla(${hue + 8},60%,${light + 16}%,0.6)`; g.lineWidth = 0.8; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -len[i] * 0.9); g.stroke();
    g.restore();
  });
  g.strokeStyle = `hsl(${hue},45%,${light - 8}%)`; g.lineWidth = 1.5; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, 34); g.stroke();
  return c;
}

/** One cherry flower seen at a slant: five notched petals, darker heart, stamens. tone 0 (back) .. 1 (front). */
function blossom(g, rnd, x, y, r, tone) {
  g.save(); g.translate(x, y); g.rotate(rnd() * TAU); g.scale(1, 0.55 + rnd() * 0.45);
  for (let k = 0; k < 5; k++) {
    g.rotate(TAU / 5);
    const f = g.createRadialGradient(0, 0, r * 0.1, 0, 0, r * 1.05), l = 74 + tone * 19 + rnd() * 3;
    f.addColorStop(0, `hsl(338,${62 - tone * 8}%,${l - 17}%)`); f.addColorStop(0.45, `hsl(342,${62 - tone * 6}%,${l - 2}%)`); f.addColorStop(1, `hsl(346,64%,${Math.min(97, l + 3)}%)`);
    g.fillStyle = f;
    g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(-r * 0.62, -r * 0.35, -r * 0.5, -r * 1.02, -r * 0.1, -r); g.lineTo(0, -r * 0.86); g.lineTo(r * 0.1, -r); g.bezierCurveTo(r * 0.5, -r * 1.02, r * 0.62, -r * 0.35, 0, 0); g.fill();
    g.strokeStyle = `hsla(336,50%,${l - 24}%,0.3)`; g.lineWidth = 0.7; g.stroke();
  }
  for (let k = 0; k < 7; k++) { const a = rnd() * TAU, d = r * (0.2 + rnd() * 0.22); g.strokeStyle = 'rgba(190,70,105,0.7)'; g.lineWidth = 0.7; g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a) * d, Math.sin(a) * d); g.stroke(); g.fillStyle = '#e8c46a'; g.fillRect(Math.cos(a) * d - 0.8, Math.sin(a) * d - 0.8, 1.6, 1.6); }
  g.restore();
}

const CELLS = [
  // broadleaf
  (g, rnd, { leaf }) => { const s = twig(g, rnd, { stems: 11, reach: 235 }); leafy(g, rnd, s, tones(leaf, [[18, 0.72, 0.36], [14, 0.78, 0.52], [8, 0.8, 0.7]]), [27, 46], 2); },
  // maple
  (g, rnd) => {
    const s = twig(g, rnd, { stems: 8, colour: '#3f2b26', width: 5 });
    leafy(g, rnd, s, [[0, 1, 2].map((i) => mapleLeaf(4 + i * 4, 17)), [0, 1, 2].map((i) => mapleLeaf(5 + i * 6, 26)), [0, 1, 2, 3].map((i) => mapleLeaf(7 + i * 6, 36))], [50, 74], 1, 1.2);
  },
  // cedar: sprays that hang and curl up at the tips, each a rope of short needles
  (g, rnd) => {
    const s = twig(g, rnd, { stems: 11, reach: 225, colour: '#4a3526', width: 6 });
    for (const [layer, light] of [[0, 9], [1, 15], [2, 22]]) for (const [x, y, a] of s) for (let i = 0; i < 2; i++) {
      if (rnd() < 0.15) continue;
      let px = x + (rnd() - 0.5) * 12, py = y + (rnd() - 0.5) * 12, d = a + (rnd() - 0.5) * 1.5;
      const n = 13 + Math.floor(rnd() * 8), curl = (rnd() - 0.5) * 0.09, hue = 80 + rnd() * 22;
      for (let j = 0; j < n; j++) {
        px += Math.cos(d) * 3.4; py += Math.sin(d) * 3.4; d += curl;
        for (const side of [-1, 1, 0]) {
          const l = (9 - 5 * j / n) * (0.8 + rnd() * 0.4), q = d + side * 0.62;
          g.strokeStyle = `hsl(${hue},${24 + layer * 4}%,${light + rnd() * 6 + (side < 0 ? 4 : 0) + 7 * j / n}%)`; g.lineWidth = 2.1;
          g.beginPath(); g.moveTo(px, py); g.lineTo(px + Math.cos(q) * l, py + Math.sin(q) * l); g.stroke();
        }
      }
    }
  },
  // cherry: clusters along the twig, a few young bronze leaves
  (g, rnd, { leaf }) => {
    const s = twig(g, rnd, { stems: 12, reach: 240, colour: '#3b2a2a', width: 5 }), young = tones(leaf, [[-45, 0.8, 0.6]])[0];
    for (const [x, y, a] of s) if (rnd() < 0.22) hang(g, young[Math.floor(rnd() * 6)], x, y, a + (rnd() - 0.5) * 2, 28 + rnd() * 12, 0.6);
    for (const [tone, count, spread] of [[0, 2, 19], [0.5, 2, 17], [1, 2, 14]]) {
      g.shadowColor = 'rgba(120,40,70,0.32)'; g.shadowBlur = 4; g.shadowOffsetY = 1.5;
      for (const [x, y] of s) for (let i = 0; i < count; i++) { const b = rnd() * TAU, d = Math.sqrt(rnd()) * spread; blossom(g, rnd, x + Math.cos(b) * d, y + Math.sin(b) * d, 7.5 + rnd() * 4.5, tone); }
    }
    g.shadowColor = 'transparent';
  },
  // bamboo: a thin arching branch, at every joint a side twig that ends in fans of pointed leaves. They hang to the right of the
  // picture: the trees turn that side to the ground (js/world/trees.js).
  (g, rnd, { blade }) => {
    const leaf = spears(blade), layers = tones(leaf, [[14, 0.8, 0.5], [6, 0.9, 0.78], [-4, 0.95, 1.08]]), dry = tones(leaf, [[-28, 0.75, 1.15]])[0], fans = [], N = 11;
    const main = (t) => [C / 2 - 34 * Math.sin(t * 2.5) + 14 * t * t, C - 8 - t * 385]; g.lineCap = 'round';
    for (let i = 0; i < 30; i++) { const [x, y] = main(i / 30), [u, v] = main((i + 1) / 30); g.strokeStyle = '#7d8a3e'; g.lineWidth = 5.5 * (1 - i / 34); g.beginPath(); g.moveTo(x, y); g.lineTo(u, v); g.stroke(); }
    for (let k = 0; k < N; k++) {
      const t = 0.12 + 0.86 * k / (N - 1), [x, y] = main(t), s = k % 2 ? 1 : -1, reach = (s > 0 ? 165 : 175) * (1 - 0.6 * t) * (0.8 + rnd() * 0.4) + 14, a = -Math.PI / 2 + s * (1.15 - 0.45 * t);
      let px = x, py = y, d = a; for (let j = 1; j <= 10; j++) { const u = px + Math.cos(d) * reach / 10, v = py + Math.sin(d) * reach / 10; g.strokeStyle = '#74823a'; g.lineWidth = 2.6 * (1 - j / 13); g.beginPath(); g.moveTo(px, py); g.lineTo(u, v); g.stroke(); px = u; py = v; d += (0 - d) * (s > 0 ? 0.03 : 0.015); if (j === 5 || j === 8 || j === 10) fans.push([px, py, d]); }
    }
    { const [x, y] = main(1); fans.push([x, y, -1.1], [x - 6, y + 14, -0.7]); }
    layers.forEach((set, layer) => {
      g.shadowColor = 'rgba(8,18,2,0.6)'; g.shadowBlur = 5; g.shadowOffsetX = 2.5; g.shadowOffsetY = 1;
      for (const [x, y, a] of fans) { const n = layer === 1 ? 4 : 3; for (let i = 0; i < n; i++) { const own = a + (0.12 - a) * (x < C / 2 - 20 ? rnd() * 0.3 : 0.25 + rnd() * 0.4), q = own + (i - (n - 1) / 2) * 0.42 + (rnd() - 0.5) * 0.36, from = rnd() < 0.05 ? dry : set; hang(g, from[Math.floor(rnd() * from.length)], x + (rnd() - 0.5) * 12, y + (rnd() - 0.5) * 12, q, 62 + rnd() * 48, 0.62 + rnd() * 0.45); } }
    });
    g.shadowColor = 'transparent';
  },
  // fern: five fronds from the bottom centre
  (g, rnd) => {
    for (const [layer, light] of [[0, 16], [1, 27]]) for (let k = 0; k < 6; k++) {
      let x = C / 2 + (rnd() - 0.5) * 24, y = C - 8, a = -Math.PI / 2 + (k - 2.5) * 0.36 + (rnd() - 0.5) * 0.2;
      const n = 34, bend = (k - 2.5) * 0.021, len = (11.5 - Math.abs(k - 2.5) * 1.7) * (0.95 + rnd() * 0.15);
      for (let j = 0; j < n; j++) {
        const u = x + Math.cos(a) * len, v = y + Math.sin(a) * len, l = (62 - Math.abs(k - 2.5) * 9) * Math.sin(Math.PI * Math.min(1, (j + 5) / (n + 4))) + 4;
        g.strokeStyle = `hsl(74,30%,${light}%)`; g.lineWidth = 3 * (1 - j / n) + 0.6; g.beginPath(); g.moveTo(x, y); g.lineTo(u, v); g.stroke();
        for (const s of [-1, 1]) {
          const q = a + s * 1.12, mx = u + Math.cos(q) * l * 0.5, my = v + Math.sin(q) * l * 0.5;
          g.fillStyle = `hsl(${84 + rnd() * 18},${40 + layer * 6}%,${light + rnd() * 9 + 6 * j / n}%)`;
          g.save(); g.translate(mx, my); g.rotate(q); g.beginPath(); g.ellipse(0, 0, l / 2, 3.9, 0, 0, TAU); g.fill(); g.restore();
        }
        x = u; y = v; a += bend;
      }
    }
  },
  // grass tuft
  (g, rnd, { blade }) => {
    for (const set of tones(blade, [[-4, 0.6, 0.6], [-14, 0.75, 0.95], [-24, 0.75, 1.25]])) for (let i = 0; i < 30; i++) {
      const x = C / 2 + (rnd() - 0.5) * 250, lean = (x - C / 2) / 400 + (rnd() - 0.5) * 0.45;
      hang(g, set[Math.floor(rnd() * set.length)], x, C - 2, -Math.PI / 2 + lean, 190 + rnd() * 260 * (1 - Math.abs(x - C / 2) / 260), 0.55 + rnd() * 0.3);
    }
  },
  // bush: round mass of small leaves
  (g, rnd, { leaf }) => {
    const spots = [];
    for (let i = 0; i < 150; i++) { const a = rnd() * TAU, d = Math.sqrt(rnd()); spots.push([C / 2 + Math.cos(a) * d * 215, C * 0.56 + Math.sin(a) * d * 190, a, d]); }
    g.fillStyle = '#1c2a12'; g.beginPath(); g.ellipse(C / 2, C * 0.6, 165, 170, 0, 0, TAU); g.fill();
    leafy(g, rnd, spots, tones(leaf, [[16, 0.65, 0.34], [12, 0.72, 0.5], [8, 0.76, 0.66]]), [26, 44], 2, 3);
  },
];

/** The foliage atlas as [colour, coverage] canvases. */
export async function foliage() {
  const leaf = await cutLeaves('LeafSet009', [[20, 36, 300, 430], [358, 30, 302, 458], [698, 50, 284, 436], [18, 570, 308, 382], [378, 544, 262, 410], [704, 552, 296, 416]]);
  const blade = await cutLeaves('Foliage001', [[34, 90, 66, 844], [146, 54, 46, 878], [204, 70, 100, 862], [340, 92, 50, 834], [544, 112, 52, 824], [640, 140, 82, 796], [742, 108, 64, 826]]);
  const [colour, g] = canvas(C * 4, C * 2), [cover, m] = canvas(C * 4, C * 2);
  CELLS.forEach((draw, i) => {
    const [c, q] = canvas(C);
    q.save(); q.beginPath(); q.rect(10, 10, C - 20, C - 8); q.clip(); // empty rim, so cells do not bleed into each other
    draw(q, seeded(100 + i * 17), { leaf, blade });
    q.restore();
    const x = (i % 4) * C, y = Math.floor(i / 4) * C;
    // Bleed: the picture blurred wider and wider lies under itself, on its own mean colour.
    const [, one] = canvas(1); one.drawImage(c, 0, 0, 1, 1);
    const p = one.getImageData(0, 0, 1, 1).data, k = p[3] || 1;
    g.save(); g.beginPath(); g.rect(x, y, C, C); g.clip();
    g.fillStyle = `rgb(${p[0]},${p[1]},${p[2]})`; g.fillRect(x, y, C, C);
    for (const blur of [32, 12, 4, 1.5]) for (let n = 0; n < 4; n++) { g.filter = `blur(${blur}px)`; g.drawImage(c, x, y); }
    g.filter = 'none'; g.drawImage(c, x, y); g.restore();
    const a = q.getImageData(0, 0, C, C);
    for (let j = 0; j < a.data.length; j += 4) { a.data[j] = a.data[j + 1] = a.data[j + 2] = a.data[j + 3]; a.data[j + 3] = 255; }
    m.putImageData(a, x, y);
  });
  return [colour, cover];
}

window.TEXTURES = {
  canes, foliage,
  /** Every shipped file as a WebP data URL. */
  async bake() {
    const out = {};
    for (const [file, [id, size, normal, rough]] of Object.entries(SURFACES)) {
      out[`${file}.webp`] = shrink(await image(`${id}_Diffuse.jpg`), size).toDataURL('image/webp', 0.8);
      if (normal) {
        const n = shrink(await image(`${id}_nor_gl.jpg`), normal);
        if (rough === 'pack') pack(n, shrink(await image(`${id}_Rough.jpg`), normal));
        out[`${file}-n.webp`] = n.toDataURL('image/webp', 0.86);
      }
      if (Array.isArray(rough)) out[`${file}-r.webp`] = shrink(await image(`${id}_Rough.jpg`), rough).toDataURL('image/webp', 0.8);
    }
    for (const [file, [id, size, relief]] of Object.entries(CABIN)) {
      out[`${file}.webp`] = grey(shrink(await image(`${id}_Diffuse.jpg`), size), CABIN_MEAN).toDataURL('image/webp', 0.8);
      out[`${file}-n.webp`] = pack(stronger(shrink(await image(`${id}_nor_gl.jpg`), size), relief), shrink(await image(`${id}_Rough.jpg`), size)).toDataURL('image/webp', 0.86);
    }
    out['bamboo.webp'] = (await canes()).toDataURL('image/webp', 0.86);
    const [colour, cover] = await foliage();
    out['foliage.webp'] = colour.toDataURL('image/webp', 0.84);
    out['foliage-a.webp'] = cover.toDataURL('image/webp', 0.7);
    return out;
  },
};
foliage().then(([colour, cover]) => {
  const [c, g] = canvas(C * 4, C * 2), a = cover.getContext('2d').getImageData(0, 0, c.width, c.height).data;
  g.drawImage(colour, 0, 0);
  const p = g.getImageData(0, 0, c.width, c.height);
  for (let i = 0; i < p.data.length; i += 4) p.data[i + 3] = a[i];
  g.putImageData(p, 0, 0);
  document.body.append(c);
  document.title = 'ready';
});
