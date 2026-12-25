// Photo surfaces of the port in two array textures, so that one material can show all of them with two texture units.
//   colour: rgb = colour divided by its mean and halved (0.5 = the mean, linear), a = roughness;  relief: normal map, x and y
// Rows run from the top of the picture down: read them at (u, -v).
import * as THREE from 'three';
import { PHOTOS, picture, loadPhotos } from '../photos.js';

/** Layers and the metres one repeat covers. */
export const LAYER = { container: 0, corrugated: 1, steel: 2, brick: 3, concrete: 4 };
const KEYS = ['container', 'corrugated', 'paintedSteel', 'brick', 'concrete'], SIZE = 1024, FINE = 512;
export const LAYER_SIZE = KEYS.map((k) => PHOTOS[k].size[0]);

let shared = null;
const linear = Float32Array.from({ length: 256 }, (_, i) => { const v = i / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });

/** Shared by every world; stand-ins (even grey, flat) until the photos are there. */
export function portSurfaces() {
  if (shared) return shared;
  const make = (size, fill) => {
    const t = new THREE.DataArrayTexture(new Uint8Array(size * size * 4 * KEYS.length).fill(fill), size, size, KEYS.length);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
    return t;
  };
  shared = { colour: make(1, 128), relief: make(1, 128) };
  const read = (img, size) => { const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, size, size); return g.getImageData(0, 0, size, size).data; };
  const fill = () => {
    const colour = new Uint8Array(SIZE * SIZE * 4 * KEYS.length).fill(128), relief = new Uint8Array(FINE * FINE * 4 * KEYS.length).fill(128);
    KEYS.forEach((key, l) => {
      const img = picture(key), nrm = picture(`${key}:n`);
      if (!img || !nrm) return;
      const p = read(img, SIZE), n = read(nrm, SIZE), m = read(nrm, FINE), at = l * SIZE * SIZE * 4, packed = key !== 'concrete';
      let mean = 0; for (let i = 0; i < p.length; i += 4) mean += linear[p[i]] + linear[p[i + 1]] + linear[p[i + 2]];
      const k = 127.5 / (mean / (SIZE * SIZE * 3));
      for (let i = 0; i < p.length; i += 4) { colour[at + i] = linear[p[i]] * k; colour[at + i + 1] = linear[p[i + 1]] * k; colour[at + i + 2] = linear[p[i + 2]] * k; colour[at + i + 3] = packed ? n[i + 2] : 200; }
      relief.set(m, l * FINE * FINE * 4);
    });
    for (const [t, data, size] of [[shared.colour, colour, SIZE], [shared.relief, relief, FINE]]) { t.dispose(); t.image = { data, width: size, height: size, depth: KEYS.length }; t.needsUpdate = true; }
  };
  if (KEYS.every((k) => picture(k) && picture(`${k}:n`))) fill(); else loadPhotos().then(fill);
  return shared;
}
/** Without a port their graphics memory is free; the next one uploads them again. */
export function restSurfaces() { shared?.colour.dispose(); shared?.relief.dispose(); }

/** GLSL: photo(layer, metres) and bump(): a normal turned by the relief of a photo, both in world space. */
export const SURFACE_GLSL = /* glsl */`
  precision highp sampler2DArray;
  uniform sampler2DArray uSurf, uSurfN;
  const float SURF_SIZE[5] = float[5](${LAYER_SIZE.map((v) => v.toFixed(2)).join(', ')});
  vec3 surfUv(int l, vec2 m) { return vec3(m.x / SURF_SIZE[l], -m.y / SURF_SIZE[l], float(l)); }
  /** rgb: colour with a mean of 1, a: roughness */
  vec4 surf(int l, vec2 m) { vec4 t = texture(uSurf, surfUv(l, m)); return vec4(t.rgb * 2.0, t.a); }
  vec2 surfRelief(int l, vec2 m) { return texture(uSurfN, surfUv(l, m)).rg * 2.0 - 1.0; }
  /** Which way the triangle at P looks. At its rim the slopes can be zero: then up, never not-a-number. */
  vec3 facing(vec3 P) { vec3 c = cross(dFdx(P), dFdy(P)); float l = length(c); return l > 1e-12 ? c / l : vec3(0.0, 1.0, 0.0); }
  vec3 bump(vec3 N, vec3 P, vec2 m, vec2 n) {
    vec3 a = dFdx(P), b = dFdy(P); vec2 u = dFdx(m), v = dFdy(m);
    vec3 p = cross(b, N), q = cross(N, a), T = p * u.x + q * v.x, B = p * u.y + q * v.y;
    float k = inversesqrt(max(max(dot(T, T), dot(B, B)), 1e-12));
    return normalize(N + (T * n.x + B * n.y) * k);
  }`;
