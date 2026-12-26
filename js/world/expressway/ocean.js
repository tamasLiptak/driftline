// The heavy sea of a storm as a whole spectrum of waves, long seas down to the ripples on their backs. Every frame the graphics card adds them
// up into three tiles of water of different size: how far each point is moved (crests get sharp, troughs flat), its slope, and the foam that is
// left where a crest has broken. sea.js lays the tiles side by side. The long waves are also summed here, for boats and piers (height()).
import * as THREE from 'three';
import { seeded } from '../noise.js';

/** Way of the wind, from the open sea to the land. */
export const WIND = [0.28, 0.96];
/** Tiles: edge in m, waves in it (from, to: length in m), how widely their ways spread (radians), steepness per octave, foam: J below which a crest breaks, s until the foam is gone. */
export const TILES = [
  { size: 389, from: 13, to: 175, n: 44, spread: 0.5, steep: 0.115, breaks: 0.82, stays: 8 },
  { size: 67, from: 2.1, to: 12, n: 40, spread: 0.75, steep: 0.088, breaks: 0.5, stays: 2.6 },
  { size: 11.3, from: 0.28, to: 2, n: 36, spread: 1.0, steep: 0.085, breaks: 0.3, stays: 1 },
];
const PEAK = 125, CHOP = 1.15, G = 9.81; // m, length of the highest waves; how far the points run to the crests

/** Waves of one tile, each fits it a whole number of times: { kx, kz, a, w, at } (at: phase at the start). */
function wavesOf(tile, rnd) {
  const list = [], base = 2 * Math.PI / tile.size, octaves = Math.log2(tile.to / tile.from), used = new Set();
  for (let i = 0; i < tile.n; i++) for (let go = 0; go < 30; go++) {
    const long = tile.to * (tile.from / tile.to) ** ((i + rnd()) / tile.n), turn = (rnd() + rnd() + rnd() - 1.5) * 1.6 * tile.spread, c = Math.cos(turn), s = Math.sin(turn);
    const kx = Math.round((WIND[0] * c - WIND[1] * s) * tile.size / long), kz = Math.round((WIND[1] * c + WIND[0] * s) * tile.size / long), key = `${kx},${kz}`;
    if ((!kx && !kz) || (used.has(key) && go < 29)) continue;
    used.add(key);
    // The same steepness in every octave up to the highest waves, longer ones die away.
    const k = Math.hypot(kx, kz) * base, l = 2 * Math.PI / k;
    list.push({ kx: kx * base, kz: kz * base, a: tile.steep * Math.sqrt(2 * octaves / tile.n) / k * Math.exp(-0.55 * (l / PEAK) ** 2.2) * (0.6 + 0.8 * rnd()), w: Math.sqrt(G * k), at: rnd() * 6.2832 }); break;
  }
  return list;
}
const rnd = seeded(2027), WAVES = TILES.map((t) => wavesOf(t, rnd));

/** Height of the long waves over a place in still water: { y, sx, sz } (slopes), at t s of the clock. The points of the water wander, so it is looked for where it came from. */
export function height(x, z, t, out = {}) {
  let px = x, pz = z;
  for (let go = 0; go < 3; go++) {
    let dx = 0, dz = 0, y = 0, sx = 0, sz = 0;
    for (const w of WAVES[0]) { const f = w.kx * px + w.kz * pz - w.w * t + w.at, s = Math.sin(f) * w.a, k = Math.hypot(w.kx, w.kz); dx -= w.kx / k * s; dz -= w.kz / k * s; y += Math.cos(f) * w.a; sx -= w.kx * s; sz -= w.kz * s; }
    out.y = y; out.sx = sx; out.sz = sz; px = x - CHOP * dx; pz = z - CHOP * dz;
  }
  return out;
}

/** What sea.js needs to read the tiles: moved(p) in m, waves(p, out slope, out foam). uTile*: near, uSlope*: slope and stretch. */
export const OCEAN_GLSL = /* glsl */`
  uniform sampler2D ${TILES.map((_, i) => `uTile${i}, uSlope${i}`).join(', ')};
  /** Seas come in groups. */
  float groups(vec2 p) { return 0.9 + 0.3 * sin(p.x * 0.0061 + 0.05 * uTime) * sin(p.y * 0.0083 - 0.07 * uTime + 1.0); }`;
export const groupsAt = (x, z, t) => 0.9 + 0.3 * Math.sin(x * 0.0061 + 0.05 * t) * Math.sin(z * 0.0083 - 0.07 * t + 1);
export const SHARP = CHOP;

/** @param {THREE.WebGLRenderer|undefined} renderer @param {{ time: { value: number }, size: number }} o size: pixels of a tile @returns {{ uniforms, step(dt), dispose() }} */
export function createOcean(renderer, { time, size }) {
  const target = () => { const t = new THREE.WebGLRenderTarget(size, size, { count: 2, type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: 4 }); for (const x of t.textures) { x.generateMipmaps = true; x.anisotropy = 4; } return t; };
  const uniforms = {}, corner = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)), camera = new THREE.Camera(), scene = new THREE.Scene(), quad = new THREE.Mesh(corner); quad.frustumCulled = false; scene.add(quad);
  const tiles = TILES.map((tile, i) => {
    const list = WAVES[i], pair = [target(), target()], ways = list.map((w) => new THREE.Vector4(w.kx, w.kz, w.a, 0));
    uniforms[`uTile${i}`] = { value: pair[0].textures[0] }; uniforms[`uSlope${i}`] = { value: pair[0].textures[1] };
    const material = new THREE.RawShaderMaterial({
      name: `ocean ${i}`, glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, uniforms: { uWay: { value: ways }, uLast: { value: null }, uKeep: { value: 0 } },
      vertexShader: 'in vec3 position; out vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position, 1.0); }',
      fragmentShader: /* glsl */`
        precision highp float; precision highp sampler2D;
        layout(location = 0) out vec4 oTile; layout(location = 1) out vec4 oSlope;
        in vec2 vUv; uniform vec4 uWay[${list.length}]; uniform sampler2D uLast; uniform float uKeep;
        void main() {
          vec2 p = vUv * ${tile.size.toFixed(1)}; vec3 move = vec3(0.0), pull = vec3(0.0); vec2 slope = vec2(0.0);
          for (int i = 0; i < ${list.length}; i++) {
            vec4 w = uWay[i]; float f = dot(p, w.xy) + w.w, c = cos(f) * w.z, s = sin(f) * w.z, k = 1.0 / length(w.xy);
            move += vec3(-w.x * k * s, c, -w.y * k * s); slope -= w.xy * s; pull -= vec3(w.x * w.x, w.y * w.y, w.x * w.y) * k * c;
          }
          pull *= ${CHOP.toFixed(2)};
          // Where the points crowd together a crest breaks; its foam stays on the water and thins out.
          float j = (1.0 + pull.x) * (1.0 + pull.y) - pull.z * pull.z, e = ${(1.5 / size).toFixed(5)};
          float last = 0.6 * texture(uLast, vUv).a + 0.1 * (texture(uLast, vUv + vec2(e, 0.0)).a + texture(uLast, vUv - vec2(e, 0.0)).a + texture(uLast, vUv + vec2(0.0, e)).a + texture(uLast, vUv - vec2(0.0, e)).a);
          oTile = vec4(move, min(1.5, max(last * uKeep, 4.6 * (${tile.breaks.toFixed(2)} - j)))); oSlope = vec4(slope, pull.xy);
        }`,
    });
    return { tile, list, pair, ways, material, now: 0 };
  });
  const clear = new THREE.Color();
  function step(dt) {
    if (!renderer) return;
    const before = renderer.getRenderTarget(), auto = renderer.autoClear; renderer.getClearColor(clear); renderer.autoClear = false;
    tiles.forEach((t, i) => {
      t.list.forEach((w, k) => { t.ways[k].w = (w.at - w.w * time.value) % 6.283185307; });
      const from = t.pair[t.now], to = t.pair[t.now = 1 - t.now]; t.material.uniforms.uLast.value = from.textures[0]; t.material.uniforms.uKeep.value = Math.exp(-dt / t.tile.stays);
      quad.material = t.material; renderer.setRenderTarget(to); renderer.render(scene, camera);
      uniforms[`uTile${i}`].value = to.textures[0]; uniforms[`uSlope${i}`].value = to.textures[1];
    });
    renderer.setRenderTarget(before); renderer.autoClear = auto;
  }
  // Both sides once now: programs and pictures are ready before the start.
  if (renderer) { for (const t of tiles) for (const p of t.pair) { const b = renderer.getRenderTarget(); renderer.setRenderTarget(p); renderer.clear(); renderer.setRenderTarget(b); } step(0); step(0); }
  return { uniforms, step, dispose() { corner.dispose(); for (const t of tiles) { t.material.dispose(); for (const p of t.pair) p.dispose(); } } };
}
