// Shared builders for the engine bays: a mold that collects shapes into one mesh with the surface stored per vertex, the one
// material they all use, and parts every engine needs (bolts, hoses, clamps, belts, filters, coolers, tanks, a battery ...).
// Units are metres in body space (y = 0 ground, +x left, +z forward). Points are [x, y, z].
import * as THREE from 'three';

// --- Surfaces ---------------------------------------------------------------------------------------------------------

/** How the shader treats a vertex (third byte of aSurf). */
const KIND = { plain: 0, cast: 1, wrinkle: 2, body: 3, label: 4, brushed: 5, braid: 6, dimple: 7, fins: 8, accent: 9 };

/** Surfaces: colour (sRGB), roughness, metalness, kind. `body` and `accent` take their colour from the car. */
const SURFACES = {
  cast: ['#a9abac', 0.5, 0.9, 'cast'], castDark: ['#54575b', 0.58, 0.75, 'cast'], iron: ['#3a3836', 0.7, 0.55, 'cast'],
  polished: ['#dfe1e4', 0.09, 1, 'plain'], machined: ['#cfd1d4', 0.24, 1, 'brushed'], steel: ['#b9b8b2', 0.27, 1, 'plain'],
  zinc: ['#c8a85c', 0.32, 1, 'plain'], blackSteel: ['#1b1c1f', 0.36, 0.5, 'plain'], brass: ['#c79a45', 0.25, 1, 'plain'],
  rubber: ['#111213', 0.58, 0, 'plain'], plastic: ['#17181a', 0.48, 0, 'cast'], gloss: ['#0c0d0f', 0.16, 0, 'plain'],
  wrinkle: ['#a80f14', 0.42, 0, 'wrinkle'], wrinkleBlack: ['#17181a', 0.46, 0, 'wrinkle'], tank: ['#d9d8c6', 0.36, 0, 'plain'],
  shield: ['#b5b2ac', 0.34, 1, 'dimple'], hot: ['#8d7c6c', 0.42, 0.95, 'cast'], braid: ['#aeb1b5', 0.32, 0.9, 'braid'],
  fins: ['#8d9196', 0.4, 0.9, 'fins'], label: ['#ffffff', 0.4, 0, 'label'], accent: ['#ffffff', 0.34, 0, 'accent'],
  body: ['#ffffff', 0.2, 0, 'body'], shade: ['#0a0a0b', 0.95, 0, 'plain'], red: ['#b3161a', 0.35, 0, 'plain'], yellow: ['#d9b21c', 0.4, 0, 'plain'],
  satin: ['#c9ccd0', 0.36, 0.92, 'plain'], trim: ['#141517', 0.56, 0, 'plain'],
  blue: ['#1c4fb0', 0.4, 0, 'plain'], filter: ['#a3171b', 0.85, 0, 'cast'],
};
/** 0..1 value of a colour as the vertices store it: the square root of the linear value, so that dark tones keep their steps. */
const bytesOf = (hex) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b].map((v) => Math.round(255 * Math.sqrt(v))); };
const TABLE = Object.fromEntries(Object.entries(SURFACES).map(([name, [hex, rough, metal, kind]]) => [name, { rgb: bytesOf(hex), surf: [Math.round(rough * 255), Math.round(metal * 255), KIND[kind]] }]));

/** Heat colours of steel, cold to hot: straw, brown, violet, blue, grey. */
const HEAT = ['#c9c4ba', '#c2a669', '#8c5a3a', '#6b4a78', '#4a6a9a', '#7d7f86'].map(bytesOf);
export function heatTint(t) {
  const x = Math.min(0.9999, Math.max(0, t)) * (HEAT.length - 1), i = Math.floor(x), k = x - i;
  return HEAT[i].map((v, c) => Math.round(v + (HEAT[i + 1][c] - v) * k));
}

/** Where the pictures of the labels lie in their sheet, [x, y, w, h] in px of 512 x 256. */
const LABELS = { plate: [0, 0, 352, 64], battery: [0, 68, 256, 92], fuse: [260, 68, 128, 92], hot: [392, 68, 120, 60], cap: [356, 0, 64, 64], vin: [0, 164, 200, 80], radiator: [204, 164, 220, 48], brawler: [204, 214, 306, 42] };

function labelSheet() {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, 512, 256);
  const at = (name, back, draw) => { const [x, y, w, h] = LABELS[name]; g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x, y); g.fillStyle = back; g.fillRect(0, 0, w, h); draw(w, h); g.restore(); };
  const text = (s, x, y, size, color, font = 'italic 900') => { g.font = `${font} ${size}px "Arial Black", Arial, sans-serif`; g.fillStyle = color; g.textBaseline = 'middle'; g.fillText(s, x, y); };
  at('plate', '#111214', (w, h) => { text('RAIJIN', 12, h * 0.54, 44, '#f4f5f6'); text('TWIN CAM 24', 196, h * 0.36, 20, '#e3262b', 'italic 800'); text('STRAIGHT SIX', 196, h * 0.7, 17, '#c9ccd0', '700'); });
  at('battery', '#15171a', (w, h) => { g.fillStyle = '#d8232a'; g.fillRect(0, 0, w, 30); text('ARCLINE', 10, 16, 24, '#ffffff'); text('12 V   62 Ah', 10, 52, 20, '#e6e7e8', '700'); text('SEALED  -  NO REFILL', 10, 77, 13, '#aeb2b6', '600'); });
  at('fuse', '#e9e6d8', (w, h) => { g.fillStyle = '#17181a'; for (let i = 0; i < 4; i++) for (let j = 0; j < 6; j++) g.strokeRect(8 + j * 19, 24 + i * 16, 15, 11); text('FUSES / RELAYS', 6, 11, 11, '#17181a', '700'); });
  at('hot', '#f0c419', (w, h) => { text('! HOT', 8, 22, 26, '#17181a'); text('DO NOT OPEN', 8, 46, 13, '#17181a', '700'); });
  at('cap', '#111214', (w, h) => { g.strokeStyle = '#f0c419'; g.lineWidth = 3; g.beginPath(); g.arc(w / 2, h / 2, 26, 0, 7); g.stroke(); text('OIL', 13, h / 2 + 1, 20, '#f0c419', '800'); });
  at('vin', '#c9ccd0', (w, h) => { text('KUROGANE WORKS', 8, 14, 15, '#17181a', '800'); g.fillStyle = '#17181a'; for (let i = 0; i < 4; i++) g.fillRect(8, 28 + i * 12, [150, 120, 170, 96][i], 4); });
  at('radiator', '#d7dade', (w, h) => { text('HEXCOOL', 10, h * 0.54, 36, '#1a1c1f'); });
  at('brawler', '#111214', (w, h) => { text('BRAWLER', 34, h * 0.54, 32, '#f4f5f6'); text('V8', 218, h * 0.54, 32, '#f0641e'); });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

const HEAD = /* glsl */`
varying vec4 vSurf;
varying vec3 vTint, vPlace;
varying vec2 vPart;
uniform vec3 uBody, uAccent;
uniform float uGloss;
uniform sampler2D uLabels;
vec3 bayHash(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
float bayNoise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  vec4 a = vec4(bayHash(i).x, bayHash(i + vec3(1, 0, 0)).x, bayHash(i + vec3(0, 1, 0)).x, bayHash(i + vec3(1, 1, 0)).x);
  vec4 b = vec4(bayHash(i + vec3(0, 0, 1)).x, bayHash(i + vec3(1, 0, 1)).x, bayHash(i + vec3(0, 1, 1)).x, bayHash(i + vec3(1, 1, 1)).x);
  a = mix(a, b, f.z);
  return mix(mix(a.x, a.y, f.x), mix(a.z, a.w, f.x), f.y);
}`;

// Height in mm and roughness of each surface. Fine grain fades out before it gets smaller than a pixel.
const SURFACE = /* glsl */`
int kind = int(vSurf.z * 255.0 + 0.5);
float roughnessFactor = vSurf.x, metalnessFactor = vSurf.y, relief = 0.0;
float pixelMm = 1000.0 * length(fwidth(vPlace)) * 0.6;
diffuseColor.rgb = vTint * vTint;
if (kind == ${KIND.cast}) {
  float grain = bayNoise(vPlace * 900.0), cloud = bayNoise(vPlace * 60.0);
  relief = 0.22 * grain * (1.0 - smoothstep(0.5, 1.6, pixelMm));
  diffuseColor.rgb *= 0.82 + 0.3 * cloud;
  roughnessFactor += 0.14 * (cloud - 0.5);
} else if (kind == ${KIND.wrinkle}) {
  // Folds that run into each other, as wrinkle paint dries.
  vec3 q = vPlace * 300.0;
  q += 1.6 * vec3(bayNoise(q * 0.5), bayNoise(q * 0.5 + 9.0), bayNoise(q * 0.5 + 21.0));
  float fold = abs(bayNoise(q) - 0.5) * 2.0, near = 1.0 - smoothstep(0.9, 2.8, pixelMm);
  relief = 0.55 * fold * near;
  diffuseColor.rgb *= mix(1.0, 0.7 + 0.5 * fold, near);
} else if (kind == ${KIND.body}) {
  diffuseColor.rgb *= uBody; roughnessFactor = uGloss;
} else if (kind == ${KIND.accent}) {
  diffuseColor.rgb *= uAccent;
} else if (kind == ${KIND.label}) {
  vec3 ink = texture2D(uLabels, vPart).rgb;
  diffuseColor.rgb *= ink;
} else if (kind == ${KIND.brushed}) {
  float lines = bayNoise(vec3(vPlace.x * 30.0, vPlace.y * 1500.0, vPlace.z * 30.0));
  roughnessFactor += 0.12 * (lines - 0.5);
} else if (kind == ${KIND.braid}) {
  vec2 q = vPart * 6.2832;
  float weave = sin(q.x + q.y) * sin(q.x - q.y), near = 1.0 - smoothstep(0.25, 1.2, length(fwidth(q)));
  relief = 0.5 * weave * near;
  diffuseColor.rgb *= mix(0.6, 0.55 + 0.5 * weave, near);
} else if (kind == ${KIND.dimple}) {
  vec2 q = vPart * 6.2832;
  relief = 1.3 * sin(q.x) * sin(q.y) * (1.0 - smoothstep(0.6, 2.0, length(fwidth(q))));
} else if (kind == ${KIND.fins}) {
  float at = vPart.x, wide = fwidth(at), gap = smoothstep(0.24 - wide, 0.24 + wide, abs(fract(at) - 0.5));
  diffuseColor.rgb *= mix(mix(0.08, 1.0, gap), 0.45, smoothstep(0.3, 1.0, wide));
}
roughnessFactor = clamp(roughnessFactor, 0.05, 1.0);`;

const BUMP = /* glsl */`#include <normal_fragment_maps>
{
  vec3 ex = dFdx(-vViewPosition) * 1000.0, ey = dFdy(-vViewPosition) * 1000.0, r1 = cross(ey, normal), r2 = cross(normal, ex);
  float det = dot(ex, r1), hx = dFdx(relief), hy = dFdy(relief);
  normal = normalize(abs(det) * normal - clamp(sign(det), -1.0, 1.0) * (hx * r1 + hy * r2) + normal * 1e-9);
}`;

// The room is only seen through the opening above: `open` is the share of it, kept per vertex. What a mirror would show of
// the walls of the bay is their dim colour.
const SHUT = /* glsl */`#include <lights_fragment_end>
{
  float open = vSurf.w;
  vec3 up = inverseTransformDirection(reflect(-geometryViewDir, geometryNormal), viewMatrix);
  float sky = smoothstep(-0.55, 0.35, up.y + 1.1 * (open - 0.6)) * smoothstep(0.02, 0.6, open);
  vec3 wall = (uBody * 0.12 + 0.02) * open;
  // Light thrown back by the bright floor reaches what looks down: the inside of the lid.
  reflectedLight.indirectDiffuse *= open * (1.0 + 2.5 * max(0.0, -inverseTransformDirection(geometryNormal, viewMatrix).y));
  reflectedLight.indirectSpecular = reflectedLight.indirectSpecular * mix(0.06, 1.0, sky) + material.specularColor * wall * (1.0 - sky);
  reflectedLight.directDiffuse *= smoothstep(0.0, 0.45, open);
  reflectedLight.directSpecular *= smoothstep(0.0, 0.45, open);
}`;

/**
 * The one material of bay, engine and the inside of the lid. Its look comes from the vertices, so everything is one program.
 * @returns {THREE.MeshStandardMaterial} userData: setBody(hex, matte), setAccent(hex), free() disposes it with its picture
 */
export function createBayMaterial() {
  const u = { uBody: { value: new THREE.Color() }, uAccent: { value: new THREE.Color() }, uGloss: { value: 0.16 }, uLabels: { value: labelSheet() } };
  const m = new THREE.MeshStandardMaterial();
  m.name = 'engineBay';
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aSurf;\nattribute vec3 aTint;\nattribute vec2 aPart;\nvarying vec4 vSurf;\nvarying vec3 vTint, vPlace;\nvarying vec2 vPart;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurf = aSurf; vTint = aTint; vPart = aPart; vPlace = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${HEAD}`)
      .replace('#include <roughnessmap_fragment>', SURFACE).replace('#include <metalnessmap_fragment>', '')
      .replace('#include <normal_fragment_maps>', BUMP).replace('#include <lights_fragment_end>', SHUT);
  };
  m.customProgramCacheKey = () => 'engine-bay';
  Object.assign(m.userData, {
    setBody(hex, matte = false) { u.uBody.value.set(hex); u.uGloss.value = matte ? 0.5 : 0.16; },
    setAccent(hex) { u.uAccent.value.set(hex); },
    free() { u.uLabels.value.dispose(); m.dispose(); },
  });
  return m;
}

// --- Small vector helpers -----------------------------------------------------------------------------------------------

export const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const unit = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** Placement: moved to (x, y, z) after turns about x, then y, then z (radians). */
export function at(x, y, z, rx = 0, ry = 0, rz = 0) {
  return new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz, 'ZYX')).setPosition(x, y, z);
}
/** Placement with the local y axis along `dir`, and `side` (made upright to it) as local x. Without a `side`, `dir` has to be a unit vector: a short one along x would lie on the side it gets. */
export function along(p, dir, side = Math.abs(dir[0]) > 0.9 ? [0, 0, 1] : [1, 0, 0]) {
  const y = unit(dir), z = unit(cross(side, y)), x = cross(y, z);
  return new THREE.Matrix4().set(x[0], y[0], z[0], p[0], x[1], y[1], z[1], p[1], x[2], y[2], z[2], p[2], 0, 0, 0, 1);
}

/** Corners of a polyline turned into arcs of radius r, like a pipe out of the bender; `step`: radians per point. */
export function bent(pts, r, step = 0.22) {
  const out = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const p = pts[i], a = unit(sub(pts[i - 1], p)), b = unit(sub(pts[i + 1], p)), half = Math.acos(Math.min(1, Math.max(-1, dot(a, b)))) / 2;
    if (half > 1.55) { out.push(p); continue; }
    const cut = Math.min(r / Math.tan(half), 0.49 * len(sub(pts[i - 1], p)), 0.49 * len(sub(pts[i + 1], p))), R = cut * Math.tan(half);
    const c = add(p, unit(add(a, b)), R / Math.sin(half)), u = unit(sub(add(p, a, cut), c)), w = unit(sub(add(p, b, cut), c)), turn = Math.PI - 2 * half;
    const n = Math.max(2, Math.ceil(turn / step)), s = Math.sin(turn);
    for (let k = 0; k <= n; k++) { const t = k / n; out.push(add(add(c, u, R * Math.sin((1 - t) * turn) / s), w, R * Math.sin(t * turn) / s)); }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

/** A soft line through points (cables, rubber hoses), n steps. */
export function soft(pts, n = 16) {
  const c = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), false, 'centripetal'), v = new THREE.Vector3();
  return Array.from({ length: n + 1 }, (_, k) => c.getPoint(k / n, v).toArray());
}

/** The points of a line that it needs to stay within `off` metres of its way: straight stretches lose theirs. */
function lean(pts, off) {
  const a = pts[0], b = pts[pts.length - 1], d = sub(b, a), l2 = dot(d, d) || 1;
  let far = 0, most = off;
  for (let i = 1; i < pts.length - 1; i++) { const p = sub(pts[i], a), away = len(add(p, d, -Math.min(1, Math.max(0, dot(p, d) / l2)))); if (away > most) { most = away; far = i; } }
  return far ? [...lean(pts.slice(0, far + 1), off), ...lean(pts.slice(far), off).slice(1)] : [a, b];
}

/** Polygon [x, z] with corners rounded by r. */
export function rounded(pts, r, n = 4) {
  const out = [], N = pts.length;
  pts.forEach((p, i) => {
    const toward = (q) => { const l = Math.hypot(q[0] - p[0], q[1] - p[1]), t = Math.min(0.48, r / l); return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]; };
    const a = toward(pts[(i + N - 1) % N]), b = toward(pts[(i + 1) % N]);
    for (let k = 0; k <= n; k++) { const t = k / n, u = 1 - t; out.push([u * u * a[0] + 2 * u * t * p[0] + t * t * b[0], u * u * a[1] + 2 * u * t * p[1] + t * t * b[1]]); }
  });
  return out;
}
/** Rounded rectangle w x d around (x, z). */
export const pad = (w, d, r, x = 0, z = 0) => rounded([[x - w / 2, z - d / 2], [x + w / 2, z - d / 2], [x + w / 2, z + d / 2], [x - w / 2, z + d / 2]], r);

// --- The mold -----------------------------------------------------------------------------------------------------------

/** Collects triangles with their surface. `use()` picks the surface, `in()` the place of what follows. */
export class Mold {
  constructor(room = 4096) {
    this.count = 0;
    this.pos = new Float32Array(room * 3); this.nrm = new Float32Array(room * 3); this.part = new Float32Array(room * 2);
    this.tint = new Uint8Array(room * 3); this.surf = new Uint8Array(room * 4);
    this.index = [];
    this.now = TABLE.plastic; this.rgb = this.now.rgb;
    this.place = null; this.flip = false;
    /** Share of the sky a vertex sees, 0..255; the bay works it out afterwards, the lid sets it here. */
    this.open = 255;
  }

  /** Surface of what follows: a name of SURFACES, optionally another colour. */
  use(name, hex) { this.now = TABLE[name]; this.rgb = hex ? bytesOf(hex) : this.now.rgb; return this; }

  /** Build something in another place; places nest. */
  in(matrix, build) {
    const before = this.place, flip = this.flip;
    this.place = before ? before.clone().multiply(matrix) : matrix;
    this.flip = this.place.determinant() < 0;
    build(this);
    this.place = before; this.flip = flip;
    return this;
  }
  /** The same thing on the left and, mirrored, on the right side of the car. */
  both(build) { build(this); return this.in(new THREE.Matrix4().makeScale(-1, 1, 1), build); }

  grow() {
    const more = (a) => { const b = new a.constructor(a.length * 2); b.set(a); return b; };
    for (const k of ['pos', 'nrm', 'part', 'tint', 'surf']) this[k] = more(this[k]);
  }
  /** Point p of the current place in the space of the mold. */
  world(p) { return this.place ? new THREE.Vector3(...p).applyMatrix4(this.place).toArray() : p; }

  vert(x, y, z, nx, ny, nz, u = 0, v = 0, rgb = this.rgb) {
    const i = this.count++, k = i * 3, s = this.now.surf;
    if (k + 3 > this.pos.length) this.grow();
    if (this.place) {
      const e = this.place.elements;
      const X = e[0] * x + e[4] * y + e[8] * z + e[12], Y = e[1] * x + e[5] * y + e[9] * z + e[13], Z = e[2] * x + e[6] * y + e[10] * z + e[14];
      const NX = e[0] * nx + e[4] * ny + e[8] * nz, NY = e[1] * nx + e[5] * ny + e[9] * nz, NZ = e[2] * nx + e[6] * ny + e[10] * nz;
      x = X; y = Y; z = Z; nx = NX; ny = NY; nz = NZ;
    }
    this.pos[k] = x; this.pos[k + 1] = y; this.pos[k + 2] = z;
    this.nrm[k] = nx; this.nrm[k + 1] = ny; this.nrm[k + 2] = nz;
    this.part[i * 2] = u; this.part[i * 2 + 1] = v;
    this.tint[k] = rgb[0]; this.tint[k + 1] = rgb[1]; this.tint[k + 2] = rgb[2];
    this.surf[i * 4] = s[0]; this.surf[i * 4 + 1] = s[1]; this.surf[i * 4 + 2] = s[2]; this.surf[i * 4 + 3] = this.open;
    return i;
  }
  tri(a, b, c) { if (this.flip) this.index.push(a, c, b); else this.index.push(a, b, c); }
  quad(a, b, c, d) { this.tri(a, b, c); this.tri(a, c, d); }

  /**
   * Skin through rings of points, all of the same number. Normals come from the neighbours. Faces look outward when a ring runs
   * counter-clockwise seen from the end the rings go to; `turn` swaps that. `closed`: the ring joins; `caps`: [start, end].
   */
  skin(rings, { closed = true, turn = false, caps = [false, false], uv = null, tint = null } = {}) {
    const N = rings.length, M = rings[0].length, ids = [];
    for (let i = 0; i < N; i++) {
      const row = [], a = rings[Math.max(0, i - 1)], b = rings[Math.min(N - 1, i + 1)], r = rings[i], rgb = tint ? tint(i / (N - 1)) : this.rgb;
      for (let j = 0; j < M + (closed ? 1 : 0); j++) {
        const q = j % M, l = r[closed ? (q + M - 1) % M : Math.max(0, q - 1)], h = r[closed ? (q + 1) % M : Math.min(M - 1, q + 1)];
        const e = sub(h, l), f = sub(b[q], a[q]), n = unit(turn ? cross(f, e) : cross(e, f)), w = uv ? uv(i, j) : [0, 0];
        row.push(this.vert(r[q][0], r[q][1], r[q][2], n[0], n[1], n[2], w[0], w[1], rgb));
      }
      ids.push(row);
    }
    for (let i = 0; i < N - 1; i++) for (let j = 0; j < ids[0].length - 1; j++) {
      if (turn) this.quad(ids[i][j], ids[i + 1][j], ids[i + 1][j + 1], ids[i][j + 1]); else this.quad(ids[i][j], ids[i][j + 1], ids[i + 1][j + 1], ids[i + 1][j]);
    }
    [0, N - 1].forEach((i, end) => {
      if (!caps[end]) return;
      const r = rings[i], c = r.reduce((s, p) => add(s, p, 1 / M), [0, 0, 0]), o = rings[end ? N - 2 : 1].reduce((s, p) => add(s, p, 1 / M), [0, 0, 0]), n = unit(sub(c, o)), rgb = tint ? tint(end) : this.rgb;
      const mid = this.vert(...c, ...n, 0, 0, rgb), ring = r.map((p) => this.vert(...p, ...n, 0, 0, rgb));
      for (let j = 0; j < M; j++) { if ((end === 1) !== turn) this.tri(mid, ring[j], ring[(j + 1) % M]); else this.tri(mid, ring[(j + 1) % M], ring[j]); }
    });
    return this;
  }

  /** Round pipe along points; r: radius or a function of the way 0..1. `flat`: [wide, high] factors for oval pipes. */
  tube(pts, r, { radial = 12, caps = false, flat = null, tint = null, side = null } = {}) {
    const n = pts.length, R = typeof r === 'function' ? r : () => r, way = [0];
    for (let i = 1; i < n; i++) way.push(way[i - 1] + len(sub(pts[i], pts[i - 1])));
    const total = way[n - 1] || 1;
    let x = side;
    const rings = pts.map((p, i) => {
      const t = unit(sub(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)]));
      if (!x) x = Math.abs(t[1]) > 0.8 ? [1, 0, 0] : [0, 1, 0];
      x = unit(add(x, t, -dot(x, t)));
      const y = cross(t, x), q = R(way[i] / total);
      return Array.from({ length: radial }, (_, j) => { const a = j / radial * Math.PI * 2, c = Math.cos(a) * q * (flat ? flat[1] : 1), s = Math.sin(a) * q * (flat ? flat[0] : 1); return [p[0] + x[0] * c + y[0] * s, p[1] + x[1] * c + y[1] * s, p[2] + x[2] * c + y[2] * s]; });
    });
    const q0 = R(0.5), turns = Math.max(3, Math.round(q0 * Math.PI * 2 / 0.006));
    return this.skin(rings, { caps: caps ? [true, true] : [false, false], uv: (i, j) => [j / radial * turns, way[i] / 0.006], tint });
  }

  /** Turned part about the local y axis from [radius, y] points, bottom up on the outside. Bends over 35 degrees stay sharp. */
  lathe(pts, seg = 20, tint = null) {
    const n = pts.length, dir = [];
    for (let i = 0; i < n - 1; i++) { const a = pts[i + 1][0] - pts[i][0], b = pts[i + 1][1] - pts[i][1], l = Math.hypot(a, b) || 1; dir.push([b / l, -a / l]); }
    const ring = (r, y, m, rgb) => { const first = this.count; for (let j = 0; j <= seg; j++) { const a = j / seg * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); this.vert(c * r, y, s * r, c * m[0], m[1], s * m[0], j / seg * 8, y / 0.006, rgb); } return first; };
    const smooth = (a, b) => a[0] * b[0] + a[1] * b[1] > 0.82, mean = (a, b) => { const x = a[0] + b[0], y = a[1] + b[1], l = Math.hypot(x, y) || 1; return [x / l, y / l]; };
    for (let i = 0; i < n - 1; i++) {
      const lo = i && smooth(dir[i - 1], dir[i]) ? mean(dir[i - 1], dir[i]) : dir[i], hi = i < n - 2 && smooth(dir[i], dir[i + 1]) ? mean(dir[i], dir[i + 1]) : dir[i];
      const a = ring(pts[i][0], pts[i][1], lo, tint ? tint(i / (n - 1)) : this.rgb), b = ring(pts[i + 1][0], pts[i + 1][1], hi, tint ? tint((i + 1) / (n - 1)) : this.rgb);
      for (let j = 0; j < seg; j++) this.quad(a + j, b + j, b + j + 1, a + j + 1);
    }
    return this;
  }

  /** Box around the local origin with rounded-looking edges of width b. */
  box(w, h, d, b = 0.003) {
    b = Math.min(b, w / 2.01, h / 2.01, d / 2.01);
    const H = [w / 2, h / 2, d / 2], id = [];
    for (let c = 0; c < 8; c++) for (let a = 0; a < 3; a++) {
      const s = [c & 1 ? 1 : -1, c & 2 ? 1 : -1, c & 4 ? 1 : -1], p = s.map((v, k) => v * (H[k] - (k === a ? 0 : b))), n = [0, 0, 0];
      n[a] = s[a];
      id.push(this.vert(...p, ...n, p[(a + 1) % 3] / 0.01, p[(a + 2) % 3] / 0.01));
    }
    const v = (c, a) => id[c * 3 + a], out = (c0, c1, c2, a0, a1, a2) => { // turned to look away from the middle
      const P = (c, a) => [0, 1, 2].map((k) => ((c >> k) & 1 ? 1 : -1) * (H[k] - (k === a ? 0 : b))), p = P(c0, a0), q = P(c1, a1), r = P(c2, a2);
      if (dot(cross(sub(q, p), sub(r, p)), add(add(p, q), r)) > 0) this.tri(v(c0, a0), v(c1, a1), v(c2, a2)); else this.tri(v(c0, a0), v(c2, a2), v(c1, a1));
    };
    for (let a = 0; a < 3; a++) {
      const e = 1 << ((a + 1) % 3), f = 1 << ((a + 2) % 3), g = 1 << a, x = (a + 1) % 3;
      for (const s of [0, g]) { out(s, s | e, s | e | f, a, a, a); out(s, s | e | f, s | f, a, a, a); }
      for (const s of [0, g]) for (const t of [0, e]) { const c = s | t; out(c, c | f, c | f, a, a, x); out(c, c | f, c, a, x, x); }
    }
    for (let c = 0; c < 8; c++) out(c, c, c, 0, 1, 2);
    return this;
  }

  /** Plate from an outline [x, z], h thick along local y from 0, upper edge broken by b, with holes. `under`: also the lower face. */
  plate(outline, h, { b = 0.002, holes = [], under = false, uv = null } = {}) {
    const area = (p) => p.reduce((s, q, i) => { const r = p[(i + 1) % p.length]; return s + q[0] * r[1] - r[0] * q[1]; }, 0);
    const turned = (p, ccw) => (area(p) > 0 === ccw ? p : [...p].reverse());
    const loops = [turned(outline, true), ...holes.map((q) => turned(q, false))], tops = [];
    for (const p of loops) {
      const N = p.length, rows = [[], [], []];
      p.forEach((q, i) => {
        const l = p[(i + N - 1) % N], r = p[(i + 1) % N], e = Math.hypot(r[0] - l[0], r[1] - l[1]) || 1, n = [(r[1] - l[1]) / e, -(r[0] - l[0]) / e];
        rows[0].push(this.vert(q[0], 0, q[1], n[0], 0, n[1])); rows[1].push(this.vert(q[0], h - b, q[1], n[0], 0, n[1]));
        const x = q[0] - n[0] * b, z = q[1] - n[1] * b, w = uv ? uv(x, z) : [x / 0.012, z / 0.012];
        rows[2].push(this.vert(x, h, z, 0, 1, 0, w[0], w[1]));
      });
      for (let k = 0; k < 2; k++) for (let i = 0; i < N; i++) { const j = (i + 1) % N; this.quad(rows[k][i], rows[k + 1][i], rows[k + 1][j], rows[k][j]); }
      tops.push(rows[2]);
    }
    const flat = tops.flat(), v2 = (p) => p.map((q) => new THREE.Vector2(q[0], q[1])), faces = THREE.ShapeUtils.triangulateShape(v2(loops[0]), loops.slice(1).map(v2));
    for (const [a, c, d] of faces) this.tri(flat[a], flat[d], flat[c]);
    if (under) { const low = loops.flat().map((q) => this.vert(q[0], 0, q[1], 0, -1, 0)); for (const [a, c, d] of faces) this.tri(low[a], low[c], low[d]); }
    return this;
  }

  /** Soft-edged body standing on an outline [x, z]: rings moved inwards by `inset` at height y, [[inset, y], ...], closed on top. */
  pillow(outline, rows) {
    const N = outline.length, area = outline.reduce((s, q, i) => { const r = outline[(i + 1) % N]; return s + q[0] * r[1] - r[0] * q[1]; }, 0), p = area > 0 ? outline : [...outline].reverse();
    const n = p.map((q, i) => { const a = p[(i + N - 1) % N], b = p[(i + 1) % N], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l]; });
    return this.skin(rows.map(([k, y]) => p.map((q, i) => [q[0] - n[i][0] * k, y, q[1] - n[i][1] * k])), { turn: true, caps: [false, true] });
  }

  /** Flat picture of the label sheet, w x h, lying in the local xz plane, read from +z. */
  sticker(name, w, h) {
    const [x, y, pw, ph] = LABELS[name], u0 = (x + 1) / 512, u1 = (x + pw - 1) / 512, v0 = 1 - (y + ph - 1) / 256, v1 = 1 - (y + 1) / 256;
    this.use('label');
    const p = [[-w / 2, h / 2, u0, v0], [w / 2, h / 2, u1, v0], [w / 2, -h / 2, u1, v1], [-w / 2, -h / 2, u0, v1]].map(([a, b, u, v]) => this.vert(a, 0, b, 0, 1, 0, u, v));
    this.quad(...p);
    return this;
  }

  /** @returns {THREE.BufferGeometry} */
  build() {
    const g = new THREE.BufferGeometry(), n = this.count, set = (name, a, size, norm) => g.setAttribute(name, new THREE.BufferAttribute(a.slice(0, n * size), size, norm));
    set('position', this.pos, 3); set('aTint', this.tint, 3, true); set('aSurf', this.surf, 4, true); set('aPart', this.part, 2);
    const packed = new Int8Array(n * 4);
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) packed[i * 4 + k] = Math.round(this.nrm[i * 3 + k] * 127);
    g.setAttribute('normal', new THREE.BufferAttribute(packed, 4, true));
    g.setIndex(new THREE.BufferAttribute(n > 65535 ? new Uint32Array(this.index) : new Uint16Array(this.index), 1));
    return g;
  }
}

// --- Parts --------------------------------------------------------------------------------------------------------------

/** Hexagon bolt with a washer at p, head along dir; r: half the width of the head. */
export function bolt(m, p, dir = [0, 1, 0], r = 0.006, surface = 'steel') {
  m.use(surface).in(along(p, dir), () => {
    m.lathe([[r * 1.5, 0], [r * 1.5, r * 0.25], [r, r * 0.25]], 10);
    const h = r * 1.15, face = (y, k) => Array.from({ length: 6 }, (_, j) => { const a = j / 6 * Math.PI * 2; return [Math.cos(a) * r * k, y, Math.sin(a) * r * k]; });
    const lo = face(r * 0.25, 1), hi = face(h * 0.85, 1), top = face(h, 0.82), cap = top.map((q) => m.vert(...q, 0, 1, 0)), rim = hi.map((q) => m.vert(...q, 0, 0.8, 0));
    for (let j = 0; j < 6; j++) {
      const k = (j + 1) % 6, a = (j + 0.5) / 6 * Math.PI * 2, n = [Math.cos(a), 0, Math.sin(a)];
      m.quad(m.vert(...lo[j], ...n), m.vert(...hi[j], ...n), m.vert(...hi[k], ...n), m.vert(...lo[k], ...n));
      m.quad(rim[j], cap[j], cap[k], rim[k]);
    }
    for (let j = 1; j < 5; j++) m.tri(cap[0], cap[j + 1], cap[j]);
  });
}
/** Bolts at each of the points. */
export const bolts = (m, pts, dir, r, surface) => { for (const p of pts) bolt(m, p, dir, r, surface); };

/** Socket cap screw: small, round, with a dark hole. */
export function screw(m, p, dir = [0, 1, 0], r = 0.005, surface = 'blackSteel') {
  m.in(along(p, dir), () => {
    m.use(surface).lathe([[r, 0], [r, r * 1.1], [r * 0.85, r * 1.3], [r * 0.5, r * 1.3]], 10);
    m.use('shade').lathe([[r * 0.5, r * 1.3], [r * 0.45, r * 0.7], [0, r * 0.7]], 6);
  });
}

/** Hose clamp: steel band with its screw housing around a hose of radius r at p, along dir. `turn`: where the screw sits. */
export function clamp(m, p, dir, r, turn = 0) {
  m.use('steel').in(along(p, dir).multiply(new THREE.Matrix4().makeRotationY(turn)), () => {
    m.lathe([[r, -0.0065], [r + 0.0016, -0.0065], [r + 0.0016, 0.0065], [r, 0.0065]], 22);
    m.in(at(r + 0.005, 0, 0), () => m.box(0.008, 0.012, 0.018, 0.002));
    m.in(at(r + 0.0055, 0, 0.012, Math.PI / 2), () => m.lathe([[0.0038, 0], [0.0038, 0.007], [0, 0.007]], 6));
  });
}

/** Silicone coupler over the joint of two pipes at p along dir, with a clamp at each end. */
export function coupler(m, p, dir, r, length = 0.07, { surface = 'accent', turn = 0.6 } = {}) {
  const d = unit(dir), h = length / 2, R = r + 0.0045;
  m.use(surface).in(along(p, d), () => m.lathe([[r, -h], [R - 0.001, -h], [R, -h + 0.0015], [R + 0.0008, 0], [R, h - 0.0015], [R - 0.001, h], [r, h]], 24));
  for (const s of [-1, 1]) clamp(m, add(p, d, s * (h - 0.012)), d, R, turn);
}

/** Hose through points: soft bends, a clamp at both ends. clamps: false for none, 1 where only the first end is in sight. off: metres that rings left out of straight stretches may move it, 0 keeps all. */
export function hose(m, pts, r, { surface = 'rubber', n = 22, radial = 14, clamps = true, turn = 0.5, off = 0 } = {}) {
  const line = soft(pts, n);
  m.use(surface).tube(off ? lean(line, off) : line, r, { radial });
  if (!clamps) return;
  const e = line.length - 1, d0 = unit(sub(line[1], line[0])), d1 = unit(sub(line[e], line[e - 1]));
  for (const [p, d] of [[add(line[0], d0, 0.012), d0], [add(line[e], d1, -0.012), d1]].slice(0, clamps === 1 ? 1 : 2)) clamp(m, p, d, r + 0.0004, turn);
}

/** Thin line: cable, vacuum hose or steel pipe. */
export function line(m, pts, r = 0.003, surface = 'rubber', n = 14) { m.use(surface).tube(soft(pts, n), r, { radial: 7 }); }
/** The same line with rings only where it bends: within 0.3 mm of line(). */
export function leanLine(m, pts, r = 0.003, surface = 'rubber', n = 14, radial = 7) { m.use(surface).tube(lean(soft(pts, n), 0.0003), r, { radial }); }

/** Braided line with anodised fittings at both ends. */
export function braided(m, pts, r = 0.007, n = 18) {
  const way = soft(pts, n), e = way.length - 1;
  m.use('braid').tube(way, r, { radial: 10 });
  for (const [p, q] of [[way[0], way[1]], [way[e], way[e - 1]]]) {
    m.in(along(p, sub(q, p)), () => {
      m.use('blue').lathe([[r * 1.25, 0.012], [r * 1.35, 0.013], [r * 1.35, 0.028], [r * 1.05, 0.03]], 12);
      m.use('red').lathe([[r * 1.5, -0.002], [r * 1.5, 0.012], [r * 1.25, 0.012]], 6);
    });
  }
}

/** Loom: a taped bundle with clips and, at the end, branches with plugs. */
export function loom(m, pts, r = 0.008, n = 20) {
  const way = soft(pts, n);
  m.use('plastic').tube(way, (t) => r * (1 + 0.05 * Math.sin(t * 160)), { radial: 8 });
  for (let i = 4; i < way.length - 2; i += 5) m.use('gloss').in(along(way[i], sub(way[i + 1], way[i])), () => m.lathe([[r, -0.004], [r + 0.002, -0.004], [r + 0.002, 0.004], [r, 0.004]], 10));
}
/** Plug of a sensor or coil: two bodies and a short boot, along dir. */
export function plug(m, p, dir, s = 1, surface = 'plastic') {
  m.in(along(p, dir), () => {
    m.use(surface).in(at(0, 0.008 * s, 0), () => m.box(0.017 * s, 0.018 * s, 0.013 * s, 0.002));
    m.use('gloss').in(at(0, 0.021 * s, 0), () => m.box(0.013 * s, 0.01 * s, 0.01 * s, 0.002));
    m.use('rubber').lathe([[0.004 * s, 0.024 * s], [0.0035 * s, 0.036 * s], [0, 0.036 * s]], 8);
  });
}

/** Pulley with a grooved face about the local y axis at p along dir. */
export function pulley(m, p, dir, r, width = 0.022, surface = 'machined') {
  m.use(surface).in(along(p, dir), () => {
    const w = width / 2, rows = [[r * 0.3, -w], [r * 1.05, -w], [r * 1.05, -w + 0.002]];
    for (let k = 0; k <= 3; k++) { const y = -w + 0.003 + (width - 0.006) * k / 3; rows.push([r * 0.97, y]); if (k < 3) rows.push([r, y + (width - 0.006) / 6]); }
    m.lathe([...rows, [r * 1.05, w - 0.002], [r * 1.05, w], [r * 0.86, w], [r * 0.8, w - 0.007], [r * 0.42, w - 0.007], [r * 0.38, w + 0.002], [0, w + 0.002]], 22);
  });
  bolt(m, add(p, unit(dir), width / 2 + 0.002), dir, r * 0.17);
}

/** Flat belt around wheels [x, y, r] in the plane z, all inside the loop, in the order they are met counter-clockwise from the front. */
export function belt(m, wheels, z, width = 0.018) {
  const pts = [], n = wheels.length;
  wheels.forEach(([x, y, r], i) => {
    const tangent = (a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1]; return Math.atan2(dy, dx) - Math.acos(Math.min(1, Math.max(-1, (a[2] - b[2]) / Math.hypot(dx, dy)))); };
    const a = tangent(wheels[(i + n - 1) % n], wheels[i]);
    let b = tangent(wheels[i], wheels[(i + 1) % n]);
    while (b < a) b += Math.PI * 2;
    const k = Math.max(2, Math.ceil((b - a) / 0.25));
    for (let j = 0; j <= k; j++) { const t = a + (b - a) * j / k; pts.push([x + Math.cos(t) * (r + 0.002), y + Math.sin(t) * (r + 0.002)]); }
  });
  const c = pts.reduce((s, p) => [s[0] + p[0] / pts.length, s[1] + p[1] / pts.length], [0, 0]), w = width / 2;
  const rings = pts.map(([x, y]) => { const l = Math.hypot(x - c[0], y - c[1]), o = [(x - c[0]) / l * 0.004, (y - c[1]) / l * 0.004]; return [[x, y, z - w], [x + o[0], y + o[1], z - w], [x + o[0], y + o[1], z + w], [x, y, z + w]]; });
  m.use('rubber').skin([...rings, rings[0]], { turn: true });
}

/** Filler cap with a knurled rim, along dir. */
export function cap(m, p, dir, r, surface = 'plastic', label = null) {
  m.in(along(p, dir), () => {
    m.use(surface).lathe([[r, 0], [r * 1.02, 0.004], [r * 1.02, r * 0.62], [r * 0.94, r * 0.72], [r * 0.7, r * 0.74], [0, r * 0.74]], 24);
    for (let j = 0; j < 16; j++) { const a = j / 16 * Math.PI * 2; m.in(at(Math.cos(a) * r * 1.03, r * 0.34, Math.sin(a) * r * 1.03, 0, -a), () => m.box(r * 0.07, r * 0.5, r * 0.14, 0.001)); }
    if (label) m.in(at(0, r * 0.75 + 0.0006, 0), () => m.sticker(label, r * 1.15, r * 1.15));
  });
}

/** Cone air filter: pleated cotton between a rubber base and a polished cap; opens at p, the cone runs along dir. n: pleats, seg: steps round base and cap. */
export function coneFilter(m, p, dir, r = 0.075, length = 0.15, { n = 44, seg = 32 } = {}) {
  m.in(along(p, dir), () => {
    m.use('rubber').lathe([[r * 0.6, -0.03], [r * 0.66, -0.028], [r * 0.66, 0], [r, 0.002], [r * 1.05, 0.008], [r * 1.05, 0.02], [r * 0.96, 0.026]], seg);
    const ring = (y, k) => Array.from({ length: n * 2 }, (_, j) => { const a = j / (n * 2) * Math.PI * 2, q = k * r * (j % 2 ? 1 : 0.88); return [Math.cos(a) * q, y, -Math.sin(a) * q]; });
    m.use('filter').skin([ring(0.022, 0.97), ring(length * 0.55, 0.84), ring(length - 0.012, 0.7)]);
    m.use('polished').lathe([[r * 0.74, length - 0.018], [r * 0.76, length - 0.014], [r * 0.76, length - 0.003], [r * 0.7, length + 0.003], [r * 0.4, length + 0.007], [r * 0.36, length + 0.012], [0, length + 0.013]], seg);
  });
  clamp(m, add(p, unit(dir), -0.014), dir, r * 0.66, 1);
}

/** Black air box with a clipped lid, standing at the local origin: w x h x d, `out`: side of the outlet (+1 or -1 along x). */
export function airBox(m, w, h, d) {
  const low = pad(w, d, 0.03), lid = pad(w + 0.014, d + 0.014, 0.034);
  m.use('plastic').plate(low, h * 0.6, { b: 0.001 });
  m.in(at(0, h * 0.6, 0), () => m.plate(lid, 0.012, { b: 0.003, under: true }));
  m.in(at(0, h * 0.6 + 0.012, 0), () => m.plate(pad(w - 0.004, d - 0.004, 0.03), h * 0.4 - 0.012, { b: 0.012 }));
  for (let k = 0; k < 7; k++) m.in(at(0, h + 0.0015, (k - 3) * d * 0.115), () => m.box(w * 0.68, 0.006, 0.006, 0.002));
  for (const [x, z] of [[-0.3, 0.5], [0.3, 0.5], [-0.3, -0.5], [0.3, -0.5]]) {
    m.use('steel').in(at(x * w, h * 0.6 + 0.004, z * (d + 0.02)), () => m.box(0.018, 0.045, 0.004, 0.0015));
    m.in(at(x * w, h * 0.6 + 0.027, z * (d + 0.012)), () => m.box(0.02, 0.004, 0.016, 0.0015));
  }
}

/** Battery standing at the local origin with terminals, label, strap and cables' lugs. Local +z is its front. */
export function battery(m, w = 0.2, h = 0.17, d = 0.14) {
  m.use('plastic').in(at(0, h * 0.42, 0), () => m.box(w, h * 0.84, d, 0.006));
  m.in(at(0, h * 0.9, 0), () => m.box(w + 0.006, h * 0.15, d + 0.006, 0.005));
  m.in(at(0, h * 0.42, d / 2 + 0.0012, Math.PI / 2), () => m.sticker('battery', w * 0.86, h * 0.56));
  m.in(at(0, h * 0.977, 0.012), () => m.sticker('battery', w * 0.62, d * 0.5));
  for (const s of [-1, 1]) m.in(at(s * w * 0.37, h * 0.97, -d * 0.28), () => {
    m.use('steel').lathe([[0.011, 0], [0.009, 0.016], [0.007, 0.018], [0, 0.018]], 14);
    m.use('zinc').in(at(0, 0.007, 0.004), () => m.box(0.028, 0.012, 0.034, 0.003));
    if (s > 0) m.use('red').in(at(0, 0.014, 0.004), () => m.box(0.034, 0.02, 0.044, 0.005));
    else bolt(m, [0, 0.012, 0.015], [1, 0, 0], 0.005);
  });
  // Hold-down: a bar across the top with a long stud at each end.
  m.use('polished').in(at(0, h + 0.003, d * 0.16), () => m.box(w + 0.05, 0.007, 0.018, 0.002));
  for (const s of [-1, 1]) { m.use('zinc').in(at(s * (w / 2 + 0.016), 0, d * 0.16), () => m.lathe([[0.003, 0], [0.003, h + 0.018], [0, h + 0.018]], 8)); bolt(m, [s * (w / 2 + 0.016), h + 0.006, d * 0.16], [0, 1, 0], 0.006); }
}

/** Brake booster on the firewall at p (looking along +z): vacuum can, master cylinder, fluid tank and lines. seg: steps round the can, top: builds the cap of the tank. */
export function booster(m, p, r = 0.105, { seg = 36, top = cap } = {}) {
  m.in(along(p, [0, 0, 1]), () => {
    m.use('blackSteel').lathe([[r * 0.8, 0], [r * 0.97, 0.012], [r, 0.035], [r * 1.035, 0.038], [r * 1.035, 0.046], [r, 0.049], [r * 0.95, 0.07], [r * 0.62, 0.086], [r * 0.58, 0.092], [r * 0.3, 0.094], [0, 0.094]], seg);
    for (let j = 0; j < 3; j++) { const a = j / 3 * 6.283 + 0.5; m.in(at(Math.cos(a) * r * 0.78, 0.076, Math.sin(a) * r * 0.78, 0, -a), () => m.box(0.03, 0.006, 0.012, 0.002)); }
  });
  const q = add(p, [0, 0, 0.09]);
  m.use('cast').in(along(q, [0, 0, 1]), () => m.lathe([[0.034, 0], [0.034, 0.01], [0.022, 0.012], [0.022, 0.05], [0.025, 0.052], [0.025, 0.06], [0.021, 0.062], [0.021, 0.115], [0.015, 0.122], [0, 0.122]], 20));
  bolts(m, [add(q, [0.045, 0, 0.004]), add(q, [-0.045, 0, 0.004])], [0, 0, 1], 0.007);
  m.use('cast').in(at(q[0], q[1], q[2] + 0.005, Math.PI / 2), () => m.plate(rounded([[-0.06, -0.012], [0.06, -0.012], [0.06, 0.012], [-0.06, 0.012]], 0.01), 0.008));
  // Tank: milky plastic, half full, black cap.
  m.use('tank').in(at(q[0], q[1] + 0.052, q[2] + 0.066), () => m.box(0.06, 0.048, 0.1, 0.012));
  m.use('tank', '#b98a2e').in(at(q[0], q[1] + 0.036, q[2] + 0.066), () => m.box(0.0606, 0.012, 0.1006, 0.004));
  top(m, add(q, [0, 0.074, 0.082]), [0, 1, 0], 0.022, 'plastic');
  for (const z of [0.04, 0.09]) m.use('rubber').in(at(q[0], q[1] + 0.018, q[2] + z), () => m.lathe([[0.011, 0], [0.011, 0.014]], 12));
  for (const [z, y] of [[0.045, 0.0], [0.095, 0.0]]) line(m, [add(q, [-0.022, y, z]), add(q, [-0.05, y - 0.02, z]), add(q, [-0.06, y - 0.07, z - 0.05]), add(q, [-0.07, y - 0.1, z - 0.1])], 0.0028, 'zinc', 8);
}

/** Radiator, w wide around x = 0, from y0 to y1, front face at z, d deep, with polished tanks, a core and twin fans behind it. */
export function radiator(m, w, y0, y1, z, d = 0.05) {
  const h = y1 - y0, y = (y0 + y1) / 2, zc = z - d / 2;
  m.use('fins');
  for (const s of [1, -1]) { // core, both faces; the fins run upright
    const f = s > 0 ? z - 0.004 : z - d + 0.004, v = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => m.vert(a * (w / 2 - 0.045), y + b * h / 2, f, 0, 0, s, a * w * 90, b));
    if (s > 0) m.quad(...v); else m.quad(v[0], v[3], v[2], v[1]);
  }
  m.use('polished').both(() => m.in(at(w / 2 - 0.022, y, zc), () => m.box(0.048, h, d, 0.012)));
  for (const s of [-1, 1]) m.use('machined').in(at(0, y + s * (h / 2 - 0.006), zc), () => m.box(w - 0.08, 0.014, d * 0.98, 0.003));
  m.in(at(0, y1 + 0.0022, zc), () => m.use('polished').plate(pad(w * 0.92, d * 0.8, 0.01), 0.002));
  // Shroud with two fans.
  const zs = z - d - 0.002, R = Math.min(h, w * 0.46) * 0.46;
  m.in(at(0, y, zs, -Math.PI / 2), () => m.use('plastic').plate(pad(w * 0.9, h * 0.96, 0.02), 0.012, { holes: [-1, 1].map((s) => Array.from({ length: 28 }, (_, j) => { const a = j / 28 * Math.PI * 2; return [s * w * 0.225 + Math.cos(a) * R, Math.sin(a) * R]; })) }));
  for (const s of [-1, 1]) m.in(along([s * w * 0.225, y, zs - 0.01], [0, 0, -1]), () => {
    m.use('gloss').lathe([[R, -0.004], [R + 0.004, 0.016], [R - 0.002, 0.016], [R - 0.004, -0.004]], 28);
    m.lathe([[0.042, 0], [0.042, 0.026], [0.036, 0.032], [0, 0.034]], 20);
    for (let k = 0; k < 7; k++) m.in(new THREE.Matrix4().makeRotationY(k / 7 * Math.PI * 2), () => {
      m.use('plastic').skin([0.036, R * 0.6, R - 0.006].map((q, i) => { const c = 0.022 + 0.008 * i, t = 0.6 - i * 0.12; return [[q, 0.008 - c * Math.sin(t), -c], [q, 0.01, 0.002 * i], [q, 0.008 + c * Math.sin(t), c], [q, 0.006, 0]]; }));
    });
    m.use('plastic'); for (let k = 0; k < 3; k++) m.in(new THREE.Matrix4().makeRotationY(k / 3 * Math.PI * 2 + 0.4), () => m.in(at(R / 2 + 0.01, 0.026, 0), () => m.box(R, 0.007, 0.012, 0.002)));
  });
  return { left: [w / 2 - 0.022, y1 - 0.05, z - d], right: [-w / 2 + 0.022, y1 - 0.05, z - d], cap: [w / 2 - 0.022, y1, zc], low: [w / 2 - 0.022, y0 + 0.05, z - d] };
}

/** Brace between two points on the strut towers: tube, brackets with bolts and round end plates. */
export function strutBrace(m, a, b, { surface = 'polished', r = 0.0135, rise = 0 } = {}) {
  const x = Math.sign(a[0]), inA = add(a, [-0.075 * x, rise, 0]), inB = add(b, [0.075 * x, rise, 0]);
  m.use(surface).tube(bent([add(a, [-0.028 * x, 0.012, 0]), inA, inB, add(b, [0.028 * x, 0.012, 0])], 0.05), r, { radial: 18, flat: [1.35, 1], caps: true });
  for (const p of [a, b]) {
    m.use('machined').in(at(p[0], p[1] - 0.004, p[2]), () => m.plate(Array.from({ length: 30 }, (_, j) => { const t = j / 30 * 6.2832; return [Math.cos(t) * 0.066, Math.sin(t) * 0.066]; }), 0.007, { b: 0.002, holes: [Array.from({ length: 24 }, (_, j) => { const t = j / 24 * 6.2832; return [Math.cos(t) * 0.031, Math.sin(t) * 0.031]; })] }));
    for (let k = 0; k < 3; k++) { const t = k / 3 * 6.2832 + 0.5; bolt(m, [p[0] + Math.cos(t) * 0.049, p[1] + 0.003, p[2] + Math.sin(t) * 0.049], [0, 1, 0], 0.0075); }
  }
}

/** Tank of milky plastic with a coloured cap: washer water or coolant. */
export function bottle(m, w, h, d, { capColor = 'blue', fill = null } = {}) {
  m.use('tank').in(at(0, h / 2, 0), () => m.box(w, h, d, 0.014));
  if (fill) m.use('tank', fill).in(at(0, h * 0.28, 0), () => m.box(w + 0.0006, h * 0.5, d + 0.0006, 0.012));
  m.use('tank').in(at(0, h, 0), () => m.lathe([[0.024, -0.002], [0.021, 0.014], [0.021, 0.02]], 18));
  cap(m, [0, h + 0.014, 0], [0, 1, 0], 0.024, capColor);
  m.use('gloss').both(() => m.in(at(w / 2 + 0.006, h * 0.7, 0), () => m.box(0.014, 0.012, 0.02, 0.002)));
}

/** Fuse box with a clipped lid and its picture; stands at the local origin. */
export function fuseBox(m, w, h, d) {
  m.use('plastic').plate(pad(w, d, 0.012), h * 0.7, { b: 0.001 });
  m.in(at(0, h * 0.7, 0), () => m.plate(pad(w + 0.008, d + 0.008, 0.014), h * 0.3, { b: 0.006 }));
  m.in(at(0, h + 0.0006, 0), () => m.sticker('fuse', w * 0.72, d * 0.6));
  for (const s of [-1, 1]) m.use('gloss').in(at(0, h * 0.72, s * (d / 2 + 0.006)), () => m.box(0.024, 0.024, 0.006, 0.002));
}

/** Big pipe with a silicone coupler at each end, polished. */
export function airPipe(m, pts, r, bend = 0.085) {
  const way = bent(pts, bend, 0.13), e = way.length - 1;
  m.use('polished').tube(way, r, { radial: 24 });
  coupler(m, add(way[0], unit(sub(way[1], way[0])), 0.014), sub(way[1], way[0]), r, 0.062);
  coupler(m, add(way[e], unit(sub(way[e - 1], way[e])), 0.014), sub(way[e], way[e - 1]), r, 0.062);
  return way;
}

/** Blow-off valve standing on a pipe at p, along dir. seg: steps round it, screws: on its lid. */
export function blowOff(m, p, dir, { seg = 24, screws = 6 } = {}) {
  m.in(along(p, dir), () => {
    m.use('polished').lathe([[0.016, 0.02], [0.016, 0.05], [0.026, 0.052], [0.027, 0.055], [0.027, 0.062], [0.024, 0.064]], seg);
    m.use('accent').lathe([[0.024, 0.064], [0.0265, 0.067], [0.0265, 0.09]], seg);
    m.use('machined').lathe([[0.0265, 0.09], [0.029, 0.091], [0.029, 0.096], [0.025, 0.102], [0.012, 0.104], [0.006, 0.105], [0.006, 0.114], [0, 0.114]], seg);
    m.use('polished').in(along([0, 0.058, 0.02], [0, 0.25, 1]), () => m.lathe([[0.015, 0], [0.017, 0.022], [0.021, 0.034], [0.019, 0.034], [0.014, 0.02], [0.013, 0.004]], 20));
    for (let k = 0; k < screws; k++) { const a = k / screws * 6.283; screw(m, [Math.cos(a) * 0.0235, 0.096, Math.sin(a) * 0.0235], [0, 1, 0], 0.003, 'steel'); }
  });
  clamp(m, add(p, unit(dir), 0.052), dir, 0.0275, 2);
}

/** Snail around the z axis at c: the channel grows for one turn and leaves downwards on the outside. @returns end of the channel */
export function snail(m, c, surface, { r0, r1, ring, out, tint, n = 30, radial = 16 }) {
  const way = [], size = [];
  for (let i = 0; i <= n; i++) { const t = i / n, a = Math.PI * (1.86 * (1 - t)), q = ring + (r0 + (r1 - r0) * t) * 0.55; way.push([c[0] + Math.cos(a) * q, c[1] + Math.sin(a) * q, c[2]]); size.push(r0 + (r1 - r0) * t); }
  const last = way[n], end = [last[0], last[1] - out, last[2]];
  for (const k of [0.5, 1]) { way.push(mix(last, end, k)); size.push(r1); }
  const at01 = (t) => { const x = t * (size.length - 1), i = Math.min(size.length - 2, Math.floor(x)); return size[i] + (size[i + 1] - size[i]) * (x - i); };
  m.use(surface).tube(way, at01, { radial, side: [0, 0, 1], tint });
  return end;
}

/**
 * Sheet of a heat shield, upright from a to b ([x, z]) and from height foot up to just under the bonnet, its edge under a rubber
 * trim. `hole`: [way along the wall, height, radius] of the opening for a pipe. n: pieces of the upper edge, more where the bonnet has a step.
 */
export function shieldWall(m, F, a, b, foot, hole = null, n = 2) {
  const d = unit([b[0] - a[0], 0, b[1] - a[1]]), l = Math.hypot(b[0] - a[0], b[1] - a[1]), h = (t) => F.roof(a[0] + d[0] * t, a[1] + d[2] * t) - 0.006 - foot;
  // Plate lying in the wall: local x along it, local -z up.
  const place = new THREE.Matrix4().set(d[0], -d[2], 0, a[0], 0, 0, -1, foot, d[2], d[0], 0, a[1], 0, 0, 0, 1);
  m.use('machined').in(place, () => m.plate([[0, 0], [l, 0], ...Array.from({ length: n + 1 }, (_, k) => { const t = l * (n - k) / n; return [t, -h(t)]; })], 0.003, { b: 0.0008, under: true, holes: hole ? [Array.from({ length: 24 }, (_, j) => { const t = j / 24 * 6.283; return [hole[0] + Math.cos(t) * hole[2], -(hole[1] - foot) + Math.sin(t) * hole[2]]; })] : [] }));
  m.use('rubber').tube(Array.from({ length: n + 1 }, (_, k) => k / n).map((t) => [a[0] + d[0] * l * t, foot + h(l * t), a[1] + d[2] * l * t]), 0.0055, { radial: 8, caps: true });
  for (const t of [0.12, 0.88]) screw(m, [a[0] + d[0] * l * t - d[2] * 0.003, foot + 0.03, a[1] + d[2] * l * t + d[0] * 0.003], [-d[2], 0, d[0]], 0.005, 'steel');
}
