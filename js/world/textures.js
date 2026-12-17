// Procedural ground textures, all drawn in code.
import * as THREE from 'three';
import { fbm2, noise2, seeded, clamp01 } from './noise.js';

function finish(tex, srgb, aniso = 4) {
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = aniso;
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// Pixels by generator and size. Drawing them is a good part of a world build (about a quarter second per
// track load); they never change, so later loads reuse them. Only canvases and pixel arrays are kept (a few MB):
// every call still returns new THREE textures, which the world disposes as before.
const sources = new Map();
function source(key, draw) {
  let s = sources.get(key);
  if (s === undefined) { s = draw(); sources.set(key, s); }
  return s;
}

/** Tangent-space normal map pixels (RGBA) from a tiling height field. */
function normalsFrom(height, size, strength) {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const l = height[y * size + ((x + size - 1) % size)], r = height[y * size + ((x + 1) % size)];
      const d = height[((y + size - 1) % size) * size + x], u = height[((y + 1) % size) * size + x];
      const nx = (l - r) * strength, ny = (d - u) * strength;
      const k = 1 / Math.hypot(nx, ny, 1), i = (y * size + x) * 4;
      data[i] = (nx * k * 0.5 + 0.5) * 255;
      data[i + 1] = (ny * k * 0.5 + 0.5) * 255;
      data[i + 2] = (k * 0.5 + 0.5) * 255;
      data[i + 3] = 255;
    }
  }
  return data;
}

/** Asphalt: colour with stones and fine cracks, plus a matching normal map. */
export function asphaltTextures(size = 512) {
  const { canvas, normals } = source(`asphalt:${size}`, () => drawAsphalt(size));
  return {
    map: finish(new THREE.CanvasTexture(canvas), true, 6),
    normalMap: finish(new THREE.DataTexture(normals, size, size), false, 2),
  };
}

function drawAsphalt(size) {
  const rnd = seeded(11);
  const height = new Float32Array(size * size);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size, v = y / size, i = y * size + x;
      const stones = noise2(u * 128, v * 128, 128, 3);
      const fine = rnd();
      const broad = fbm2(u * 6, v * 6, 4, 6, 9);
      height[i] = stones * 0.7 + fine * 0.3;
      const light = stones > 0.74 ? (stones - 0.74) * 130 : 0;
      const c = 72 + (stones - 0.5) * 20 + (fine - 0.5) * 18 + (broad - 0.5) * 14 + light * 0.6;
      img.data[i * 4] = c + 1.5;
      img.data[i * 4 + 1] = c;
      img.data[i * 4 + 2] = c - 0.5;
      img.data[i * 4 + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return { canvas, normals: normalsFrom(height, size, 1.3) };
}

/** Soft tiling RGBA noise: four independent fbm fields. */
export function noiseTexture(size = 256) {
  return finish(new THREE.DataTexture(source(`noise:${size}`, () => drawNoise(size)), size, size), false, 1);
}

function drawNoise(size) {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size, v = y / size, i = (y * size + x) * 4;
      for (let c = 0; c < 4; c++) {
        const n = fbm2(u * 4, v * 4, 5, 4, 31 + c * 101, 0.55);
        data[i + c] = clamp01((n - 0.5) * 1.7 + 0.5) * 255;
      }
    }
  }
  return data;
}

/** Grass (short, mown, with blades) as a colour map. */
export function grassTexture(size = 512) {
  return finish(new THREE.CanvasTexture(source(`grass:${size}`, () => drawGrass(size))), true);
}

function drawGrass(size) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rnd = seeded(5);
  ctx.fillStyle = '#4b5a2c';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 26000; i++) {
    const x = rnd() * size, y = rnd() * size;
    const l = 3 + rnd() * 9, a = rnd() * Math.PI * 2;
    const g = rnd();
    const hue = 66 + g * 26, light = 17 + rnd() * 22;
    ctx.strokeStyle = `hsla(${hue},${30 + rnd() * 20}%,${light}%,0.55)`;
    ctx.lineWidth = 0.8 + rnd() * 0.9;
    const dx = Math.cos(a) * l, dy = Math.sin(a) * l;
    // Draw wrapped copies near the edge so the texture tiles.
    for (let ox = -1; ox <= 1; ox++) {
      for (let oy = -1; oy <= 1; oy++) {
        const px = x + ox * size, py = y + oy * size;
        if (px < -12 || py < -12 || px > size + 12 || py > size + 12) continue;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px + dx, py + dy);
        ctx.stroke();
      }
    }
  }
  return canvas;
}

/** Loose gravel as a colour map. */
export function gravelTexture(size = 256) {
  return finish(new THREE.CanvasTexture(source(`gravel:${size}`, () => drawGravel(size))), true);
}

function drawGravel(size) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rnd = seeded(8);
  ctx.fillStyle = '#8b7f6b';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 5200; i++) {
    const x = rnd() * size, y = rnd() * size, r = 1 + rnd() * 2.6, l = 36 + rnd() * 34;
    for (let ox = -1; ox <= 1; ox++) {
      for (let oy = -1; oy <= 1; oy++) {
        const px = x + ox * size, py = y + oy * size;
        if (px < -5 || py < -5 || px > size + 5 || py > size + 5) continue;
        ctx.fillStyle = 'rgba(40,34,26,0.35)';
        ctx.beginPath(); ctx.ellipse(px + 0.8, py + 0.9, r, r * 0.8, 0, 0, 7); ctx.fill();
        ctx.fillStyle = `hsl(36,${10 + (i % 9)}%,${l}%)`;
        ctx.beginPath(); ctx.ellipse(px, py, r, r * 0.78, i, 0, 7); ctx.fill();
      }
    }
  }
  return canvas;
}

/** Cast concrete with stains and form marks. */
export function concreteTexture(size = 256) {
  return finish(new THREE.CanvasTexture(source(`concrete:${size}`, () => drawConcrete(size))), true);
}

function drawConcrete(size) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const rnd = seeded(21);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const n = fbm2(x / size * 5, y / size * 5, 5, 5, 77);
      const c = 150 + (n - 0.5) * 70 + (rnd() - 0.5) * 16;
      const i = (y * size + x) * 4;
      img.data[i] = c; img.data[i + 1] = c - 2; img.data[i + 2] = c - 7; img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

/** Weathered rock: layered bands, cracks and moss in the seams. */
export function rockTexture(size = 256) {
  return finish(new THREE.CanvasTexture(source(`rock:${size}`, () => drawRock(size))), true);
}

function drawRock(size) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size, v = y / size;
      const n = fbm2(u * 6, v * 6, 5, 6, 131);
      const band = fbm2(u * 2, v * 14, 3, 2, 17);
      const crack = Math.abs(noise2(u * 10 + band * 3, v * 10, 10, 5) - 0.5);
      let c = 92 + (n - 0.5) * 90 + (band - 0.5) * 40;
      if (crack < 0.035) c *= 0.45;
      const moss = clamp01((fbm2(u * 4, v * 4, 3, 4, 71) - 0.58) * 5);
      const i = (y * size + x) * 4;
      img.data[i] = c * (1 - moss * 0.45);
      img.data[i + 1] = c * (0.97 - moss * 0.1);
      img.data[i + 2] = c * (0.9 - moss * 0.5);
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

/** Half size in pixels of the bark patch at the texture origin. */
export const BARK = 14;

/** Cluster of leaves on transparent ground, used on many small cards per tree. */
export function leafTexture(conifer = false, size = 256) {
  const tex = new THREE.DataTexture(source(`leaf:${conifer}:${size}`, () => drawLeaves(conifer, size)), size, size);
  finish(tex, true, 4);
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

function drawLeaves(conifer, size) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const rnd = seeded(conifer ? 61 : 41);
  const c = size / 2;
  const n = conifer ? 900 : 420;
  for (let i = 0; i < n; i++) {
    const a = rnd() * Math.PI * 2, d = Math.pow(rnd(), 0.62) * size * 0.44;
    const x = c + Math.cos(a) * d, y = c + Math.sin(a) * d;
    const light = (conifer ? 15 : 21) + rnd() * 17;
    ctx.fillStyle = `hsl(${(conifer ? 96 : 74) + rnd() * 26},${conifer ? 28 : 38}%,${light}%)`;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(conifer ? a + (rnd() - 0.5) : rnd() * 7);
    ctx.beginPath();
    if (conifer) ctx.ellipse(0, 0, 13, 1.7, 0, 0, 7);
    else ctx.ellipse(0, 0, 9 + rnd() * 5, 4 + rnd() * 2.5, 0, 0, 7);
    ctx.fill();
    ctx.restore();
  }
  // Solid bark patch in the corner; the trunk uses it, so a whole tree is one draw call.
  ctx.fillStyle = '#5a4a3a';
  ctx.fillRect(0, 0, BARK * 2, BARK * 2);
  // Bleed colour into transparent texels so mipmaps do not get dark fringes.
  const img = ctx.getImageData(0, 0, size, size);
  for (let i = 0; i < img.data.length; i += 4) {
    if (img.data[i + 3] < 8) { img.data[i] = conifer ? 46 : 78; img.data[i + 1] = conifer ? 62 : 92; img.data[i + 2] = 38; }
  }
  return new Uint8Array(img.data.buffer);
}
