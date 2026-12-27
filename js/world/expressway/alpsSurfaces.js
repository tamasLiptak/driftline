// The surfaces of the mountains: photos of cliffs, turf, forest floor and scree (textures/alps-*.webp, CC0, see textures/CREDITS.md) in one
// stack each for colour and relief, and what water left of the slopes (textures/range-*.webp, made by dev/range.mjs). alpineSurface is the
// GLSL that lays them over the land: by slope, height, water, scree and forest, the taller grain wins where two meet.
import * as THREE from 'three';
import { loadImage } from '../photos.js';
import { RELIEF } from './relief.js';

/** Layers from 0: metres one repeat covers, colour of the stand-in. The order is that of dev/surfaces.mjs. */
export const LAYERS = [
  { id: 'cliff', size: 9, tone: [150, 148, 142] }, { id: 'beds', size: 8, tone: [140, 136, 128] }, { id: 'turf', size: 62, tone: [92, 96, 56] }, { id: 'meadow', size: 2.6, tone: [104, 106, 62] },
  { id: 'floor', size: 3, tone: [92, 76, 50] }, { id: 'scree', size: 3.4, tone: [138, 134, 126] }, { id: 'slabs', size: 34, tone: [104, 100, 78] }, { id: 'earth', size: 2.4, tone: [104, 94, 78] },
];
export const ALPS_FILES = [...LAYERS.flatMap((_, k) => [`alps-${k}.webp`, `alps-${k}-n.webp`]), 'range-n.webp', 'range-t.webp'];

let store = null;
/** The stacks and maps, one for the page. They show the stand-ins until alpsReady(). */
export function alpsTextures() {
  if (store) return store;
  const stack = (colour) => { const t = new THREE.DataArrayTexture(Uint8Array.from(LAYERS.flatMap((o) => (colour ? [...o.tone, 255] : [128, 128, 128, 255]))), 1, 1, LAYERS.length); t.format = THREE.RGBAFormat; t.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t; };
  const map = (rgb) => { const t = new THREE.DataTexture(Uint8Array.from([...rgb, 255]), 1, 1); t.colorSpace = THREE.NoColorSpace; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t; };
  return (store = { colour: stack(true), relief: stack(false), range: map([128, 128, 128]), trace: map([0, 0, 0]), ready: { value: 0 }, loading: null });
}
/** Fetches the pictures once. @param {number} size px of a layer: 1024, or 512 on the lower tiers @param {number} maxMs @param {number} sharp anisotropy, that of the first start counts */
export function alpsReady(size = 1024, maxMs = 8000, sharp = 8) {
  const s = alpsTextures(); for (const t of [s.colour, s.relief]) if (t.anisotropy !== sharp) { t.anisotropy = sharp; if (s.loading === null) t.needsUpdate = true; } if (typeof document === 'undefined') return Promise.resolve();
  s.loading ??= (async () => {
    const pixels = (img, w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, w, h); return g.getImageData(0, 0, w, h).data; };
    const fill = async (t, name) => { const all = await Promise.all(LAYERS.map((_, k) => loadImage(name(k)))), data = new Uint8Array(size * size * 4 * LAYERS.length); for (let k = 0; k < all.length; k++) { data.set(pixels(all[k], size, size), k * size * size * 4); await new Promise((r) => setTimeout(r)); } t.dispose(); t.image = { data, width: size, height: size, depth: LAYERS.length }; t.onUpdate = () => { t.image.data = null; t.onUpdate = null; }; t.needsUpdate = true; };
    const lay = async (t, name) => { const img = await loadImage(name), w = img.naturalWidth, h = img.naturalHeight; t.dispose(); t.image = { data: new Uint8Array(pixels(img, w, h).buffer), width: w, height: h }; t.needsUpdate = true; };
    try { await Promise.all([fill(s.colour, (k) => `alps-${k}.webp`), fill(s.relief, (k) => `alps-${k}-n.webp`), lay(s.range, 'range-n.webp'), lay(s.trace, 'range-t.webp')]); s.ready.value = 1; } catch { s.loading = null; } // the stand-ins stay, the next start tries again
  })();
  let timer; return Promise.race([s.loading, new Promise((r) => { timer = setTimeout(r, maxMs); })]).then(() => clearTimeout(timer));
}
export const alpsUniforms = () => { const s = alpsTextures(); return { uAlpC: { value: s.colour }, uAlpN: { value: s.relief }, uRange: { value: s.range }, uTrace: { value: s.trace }, uRangeOn: s.ready }; };

const V = (k) => `${k}.0`;
/**
 * alpineSurface(q, face, share, forest, litter, gravel, wet, own, bent, open): colour of the land at the place q (world, m) with the mesh normal `face`;
 * `share` 0..1 of the carved mountains, `forest` closed forest above, `litter` below single trees, `gravel` at the edge of a road, `own` where the mesh itself shows the rock (rockwork.js). Sets the world normal and how open it lies.
 */
export const ALPINE_GLSL = /* glsl */`
  uniform sampler2DArray uAlpC; uniform sampler2DArray uAlpN; uniform sampler2D uRange; uniform sampler2D uTrace; uniform float uRangeOn;
  struct Lay { vec3 c; vec3 bend; float sum; };
  const mat2 TURN = mat2(0.8, 0.6, -0.6, 0.8);
  // One layer seen from above, near and once more far larger, so that it neither repeats nor turns into one flat tone.
  void layFlat(inout Lay o, float k, float size, float w, float far, vec2 p, vec2 dx, vec2 dy) {
    if (w < 0.004) return; float f = 1.0 / size, g = f * 0.137; vec2 q = TURN * p, qx = TURN * dx, qy = TURN * dy;
    vec3 a = textureGrad(uAlpC, vec3(p * f, k), dx * f, dy * f).rgb, b = textureGrad(uAlpC, vec3(q * g, k), qx * g, qy * g).rgb, n = textureGrad(uAlpN, vec3(p * f, k), dx * f, dy * f).rgb;
    #ifdef ALPS_FINE
    vec3 m = textureGrad(uAlpN, vec3(q * g, k), qx * g, qy * g).rgb;
    #else
    vec3 m = vec3(0.5, 0.5, n.b);
    #endif
    float high = mix(n.b, m.b, 0.35 + 0.4 * far), much = w * (0.12 + high * high * 1.6); vec2 e = (n.xy * 2.0 - 1.0) * vec2(1.0, -1.0) * (1.0 - 0.5 * far), h = (m.xy * 2.0 - 1.0) * vec2(1.0, -1.0) * TURN * (0.35 + 0.65 * far);
    o.c += much * mix(a, b, 0.32 + 0.4 * far); o.bend += much * vec3(e.x + h.x, 0.0, e.y + h.y); o.sum += much;
  }
  void side(inout vec3 c, inout vec3 n, inout float high, float k, float f, float w, vec2 p, vec2 dx, vec2 dy, bool alongX) { c += w * textureGrad(uAlpC, vec3(p * f, k), dx * f, dy * f).rgb; vec3 r = textureGrad(uAlpN, vec3(p * f, k), dx * f, dy * f).rgb; vec2 e = r.xy * 2.0 - 1.0; high += w * r.b; n += w * (alongX ? vec3(e.x, e.y, 0.0) : vec3(0.0, e.y, e.x)); }
  // A layer on a wall, from both sides, as large as the eye is far away: rock shows new clefts at every distance, so the photo is always
  // read at about its own sharpness. Between two sizes, each twice the other, it goes over without a seam.
  void layWall(inout Lay o, float k, float size, float w, float away, vec3 p, vec3 dx, vec3 dy, vec2 s) {
    if (w < 0.004) return; float level = clamp(log2(max(away, 1.0) * 0.36 / size), 0.0, 5.2), step0 = floor(level), t = smoothstep(0.25, 0.75, level - step0), f = 1.0 / (size * exp2(step0)); vec3 c = vec3(0.0), n = c; float h = 0.0;
    for (int i = 0; i < 2; i++) {
      float part = i == 0 ? 1.0 - t : t; if (part > 0.01) { float g = i == 0 ? f : f * 0.5; vec2 by = vec2(0.37, 0.61) * (step0 + float(i));
        if (s.x > 0.01) side(c, n, h, k, g, s.x * part, vec2(p.z, -p.y) + by / g, vec2(dx.z, -dx.y), vec2(dy.z, -dy.y), false);
        if (s.y > 0.01) side(c, n, h, k, g, s.y * part, vec2(p.x, -p.y) + by.yx / g, vec2(dx.x, -dx.y), vec2(dy.x, -dy.y), true); }
    }
    float much = w * (0.12 + h * h * 1.6); o.c += much * c * (0.36 + 1.25 * h); o.bend += much * 2.1 * n; o.sum += much;
  }
  vec3 alpineSurface(vec3 q, vec3 face, float share, float forest, float litter, float gravel, float wet, float own, out vec3 bent, out float open) {
    vec3 ax = dFdx(q), ay = dFdy(q); float away = distance(q, cameraPosition), far = smoothstep(25.0, 320.0, away), y = q.y;
    vec4 huge = textureGrad(uNoise, q.xz * 0.0019, ax.xz * 0.0019, ay.xz * 0.0019), big = textureGrad(uNoise, q.xz * 0.0077, ax.xz * 0.0077, ay.xz * 0.0077), mid = textureGrad(uNoise, q.zx * 0.037, ax.zx * 0.037, ay.zx * 0.037), fine = textureGrad(uNoise, q.xz * 0.19, ax.xz * 0.19, ay.xz * 0.19);
    // The slope as water left it, where the mesh agrees with it.
    vec2 at = (q.xz - vec2(${RELIEF.x}.0, ${RELIEF.z}.0)) / vec2(${RELIEF.wide}.0, ${RELIEF.deep}.0), tx = ax.xz / vec2(${RELIEF.wide}.0, ${RELIEF.deep}.0), ty = ay.xz / vec2(${RELIEF.wide}.0, ${RELIEF.deep}.0);
    vec3 rn = textureGrad(uRange, at, tx, ty).rgb, rt = textureGrad(uTrace, at, tx, ty).rgb; vec2 s = rn.xy * 2.0 - 1.0; vec3 fell = vec3(s.x, sqrt(max(0.02, 1.0 - dot(s, s))), s.y);
    float in01 = uRangeOn * step(0.0, at.x) * step(at.x, 1.0) * step(0.0, at.y) * step(at.y, 1.0), agree = in01 * (1.0 - own) * smoothstep(0.55, 0.82, dot(fell, face)); vec3 N = normalize(mix(face, fell, agree)); open = mix(1.0, clamp(0.24 + 1.5 * rn.b, 0.24, 1.35), agree); rt *= agree;
    float lies = N.y + 0.13 * (mid.r - 0.5) + 0.07 * (fine.g - 0.5) + 0.05 * (big.g - 0.5), ledge = 0.13 * smoothstep(0.5, 0.7, mid.g * 0.6 + big.b * 0.5) * smoothstep(860.0, 620.0, y), bare = 1.0 - smoothstep(0.73 - ledge * 1.4, 0.83 - ledge, lies), half1 = smoothstep(0.95, 0.88, lies) * (1.0 - bare);
    float crown = max(forest, litter), scree = (1.0 - bare) * (1.0 - 0.9 * crown) * smoothstep(0.42, 0.7, rt.g + 0.5 * rt.r + 0.55 * (mid.b - 0.5) + 0.3 * (big.a - 0.5)) * smoothstep(400.0, 540.0, y + 120.0 * (big.b - 0.5));
    float slabs = half1 * (1.0 - scree) * (1.0 - 0.8 * crown) * smoothstep(0.42, 0.62, big.r * 0.6 + mid.g * 0.4 + 0.25 * (0.9 - lies)), lost = 0.0, floor1 = (1.0 - bare) * (1.0 - scree) * (1.0 - slabs) * smoothstep(0.42, 0.95, max(forest, litter * 0.92) + 0.6 * (mid.a - 0.5));
    if (gravel > 0.0) { float tread = smoothstep(0.3, 0.62, gravel + 0.5 * (mid.r - 0.5) + 0.7 * (fine.b - 0.5)); lost = tread * (1.0 - bare); scree *= 1.0 - tread; slabs *= 1.0 - tread; floor1 *= 1.0 - 0.7 * tread; }
    float turf = max(0.0, 1.0 - bare - scree - slabs - floor1), close = 1.0 - smoothstep(30.0, 240.0, away), worn = turf * smoothstep(0.66, 0.78, mid.r * 0.5 + fine.b * 0.3 + big.b * 0.3) * 0.8; worn = max(worn, min(turf, lost)); turf -= worn;
    Lay o; o.c = vec3(0.0); o.bend = vec3(0.0); o.sum = 1e-4;
    // Stone: grey and pale, warm where iron runs through it, dark stripes under the ledges.
    if (bare > 0.004) {
      vec2 sides = pow(abs(N.xz) + 0.001, vec2(9.0)); sides /= sides.x + sides.y; float joints = mix(smoothstep(0.46, 0.62, big.g * 0.55 + huge.r * 0.45), 0.35 + 0.65 * smoothstep(0.42, 0.56, big.g * 0.5 + mid.r * 0.5), 1.0 - smoothstep(50.0, 260.0, away));
      Lay r; r.c = vec3(0.0); r.bend = vec3(0.0); r.sum = 1e-4; layWall(r, 0.0, ${V(LAYERS[0].size)}, 1.0 - joints, away, q, ax, ay, sides); layWall(r, 1.0, ${V(LAYERS[1].size)}, joints, away, q, ax, ay, sides);
      vec3 rock = r.c / r.sum; rock = mix(vec3(dot(rock, vec3(0.3, 0.6, 0.1))), rock, 0.6) * vec3(0.53, 0.535, 0.54); float t = dot(q, vec3(0.17, 0.95, -0.25)) + 9.0 * (big.r - 0.5) + 3.0 * (mid.g - 0.5); vec2 gt = vec2(dot(ax, vec3(0.17, 0.95, -0.25)), dot(ay, vec3(0.17, 0.95, -0.25))); float band = textureGrad(uNoise, vec2(t * 0.011, 0.37), vec2(gt.x * 0.011, 0.0), vec2(gt.y * 0.011, 0.0)).r;
      vec2 down = vec2(q.x * N.z - q.z * N.x, y * 0.05) * 0.045; float stripe = textureGrad(uNoise, vec2(q.x + q.z, y * 0.05) * 0.04, vec2(ax.x + ax.z, ax.y * 0.05) * 0.04, vec2(ay.x + ay.z, ay.y * 0.05) * 0.04).g;
      rock *= mix(0.8, 1.22, smoothstep(0.3, 0.7, band)) * mix(vec3(1.0), vec3(1.07, 0.99, 0.89), smoothstep(0.55, 0.8, huge.b * 0.6 + mid.b * 0.4)) * (1.0 - 0.5 * smoothstep(0.52, 0.78, stripe) * smoothstep(0.3, 0.62, big.a * 0.5 + mid.r * 0.5)) * (1.0 - 0.25 * rt.r);
      rock = mix(rock, rock * vec3(0.72, 0.8, 0.5), smoothstep(520.0, 380.0, y) * smoothstep(0.35, 0.65, mid.a) * 0.4); // lichen and moss lower down
      float w = bare * 1.15; o.c += w * rock; o.bend += w * r.bend / r.sum; o.sum += w;
    }
    vec2 p = q.xz, dx = ax.xz, dy = ay.xz; Lay g; g.c = vec3(0.0); g.bend = vec3(0.0); g.sum = 1e-4;
    layFlat(g, 2.0, ${V(LAYERS[2].size)}, turf * (1.0 - 0.88 * close), far, p, dx, dy); if (close > 0.01) layFlat(g, 3.0, ${LAYERS[3].size}, turf * 0.88 * close, 0.35 * smoothstep(12.0, 90.0, away), p, dx, dy);
    // Turf: lush in the hollows, dry and golden on the ridges and higher up.
    if (g.sum > 0.001) { float dry = smoothstep(0.35, 0.72, big.g * 0.45 + mid.r * 0.35 + 0.35 * smoothstep(380.0, 760.0, y) + 0.35 * (rn.b - 0.5) - 0.3 * rt.r); g.c *= mix(vec3(0.62, 0.86, 0.5), vec3(1.2, 1.0, 0.62), dry) * (0.78 + 0.44 * fine.r); }
    Lay e; e.c = vec3(0.0); e.bend = vec3(0.0); e.sum = 1e-4; layFlat(e, 4.0, ${V(LAYERS[4].size)}, floor1, far, p, dx, dy); e.c *= mix(vec3(0.72, 0.74, 0.66), vec3(0.34, 0.5, 0.22), smoothstep(0.36, 0.6, mid.g * 0.6 + fine.a * 0.4)); // moss and seedlings between the leaves
    layFlat(e, 5.0, ${LAYERS[5].size}, scree * 0.7, far, p, dx, dy); layFlat(e, 6.0, ${V(LAYERS[6].size)}, slabs, far, p, dx, dy); layFlat(e, 7.0, ${LAYERS[7].size}, worn + scree * 0.3, far, p, dx, dy);
    o.c += g.c + e.c; o.bend += g.bend + e.bend; o.sum += g.sum + e.sum; vec3 a = o.c / o.sum, b = o.bend / o.sum;
    a = mix(a, vec3(0.03, 0.036, 0.018) * (0.6 + 0.8 * fine.r), forest * (1.0 - bare) * smoothstep(60.0, 200.0, away) * 0.8); // under closed crowns seen from afar it is dark
    // Snow the summer has left in gullies and hollows, longest on the shady side.
    float lasts = y + 210.0 * rt.r + 420.0 * (0.5 - rn.b) - 130.0 * N.z + 170.0 * (big.a - 0.5) + 90.0 * (mid.a - 0.5) + 40.0 * (fine.a - 0.5), snow = agree * smoothstep(905.0, 935.0, lasts) * smoothstep(0.55, 0.68, lies);
    a = mix(a, vec3(0.72, 0.77, 0.85) * (0.88 + 0.16 * fine.r), snow); b *= 1.0 - 0.75 * snow;
    a *= mix(0.62, 1.12, smoothstep(0.35, 1.05, open)); a *= 1.0 - 0.36 * wet * (1.0 - snow);
    bent = normalize(N + b * (0.85 - 0.25 * far)); return a;
  }`;
