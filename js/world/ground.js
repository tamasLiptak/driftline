// Ground, rock and masonry of a pass: what lies on the ground (coverAt), the photo materials, and the shapes that follow
// the road without a joint (rock faces, retaining walls, gutters).
import * as THREE from 'three';
import { matteMaterial } from './matte.js';
import { photo, flatStandIn, flatNormal } from './photos.js';
import { strip, roadWet } from './road.js';
import { sectionMix } from './passSections.js';
import { seeded, noise2, fbm2, smooth, clamp01 } from './noise.js';

const STAND_IN = { grass: '#5c6034', litter: '#6b5a38', mossRock: '#66694b', rock: '#3a332c', stoneWall: '#6c6d68' };
const picture = (key) => photo(key, { standIn: flatStandIn(STAND_IN[key]) });
const relief = (key) => photo(key, { normal: true, standIn: flatNormal });

// ---- what lies on the ground

/** Per section: leaf litter, petals, bamboo litter, damp moss. */
const COVER = {
  cedar: [1, 0, 0, 1], blossom: [0.55, 0.3, 0, 0.4], bamboo: [0.85, 0, 1, 0.6], cherry: [0.45, 1, 0, 0.3], village: [0.18, 0.22, 0, 0.12],
};
const at = { dist: 0, lateral: 0, index: 0, offRoad: false };

/**
 * Cover of the ground at a place, each 0..1: [leaf litter, petals, bamboo litter, damp moss]. All 0 on a circuit.
 * @param {object} track contract Track
 * @param {number[]} [out]
 */
export function coverAt(track, x, z, out = [0, 0, 0, 0]) {
  out[0] = out[1] = out[2] = out[3] = 0;
  if (track.def?.kind !== 'pass') return out;
  track.project(x, z, undefined, at);
  const edge = Math.abs(at.lateral) - track.points[at.index].width / 2, mix = sectionMix(at.dist);
  for (const id in mix) if (mix[id] > 0) for (let k = 0; k < 4; k++) out[k] += mix[id] * COVER[id][k];
  const patch = noise2(x * 0.06, z * 0.06, 0, 61), drift = noise2(x * 0.16, z * 0.16, 0, 67);
  out[0] = clamp01(out[0] * (0.7 + 0.6 * patch) * (0.7 + 0.3 * smooth(0.5, 5, edge)));
  out[1] *= (0.7 + 0.3 * drift) * (1 - 0.7 * smooth(12, 40, edge)); // most of it under the trees along the road
  out[3] *= 0.4 + 0.6 * patch;
  return out;
}

// ---- materials

const HEAD = /* glsl */`
  varying vec3 vWPos;
  varying vec3 vWNrm;
  uniform sampler2D uNoise;
  uniform float uWet;
  vec3 stoneN;
  float skyShare;
  // Shares of the three world planes; a face that looks along one axis reads one picture only.
  vec3 planes(vec3 n) {
    vec3 a = n * n; a *= a;
    a = max(a / (a.x + a.y + a.z) - 0.12, 0.0);
    return a / (a.x + a.y + a.z);
  }
  // Colour of a picture laid over the world from the sides; k = repeats per metre. Explicit gradients: it runs in branches.
  vec3 wrap(sampler2D t, vec3 p, vec3 w, float k, vec3 dx, vec3 dy) {
    vec3 c = vec3(0.0);
    if (w.x > 0.0) c += w.x * textureGrad(t, p.zy * k, dx.zy * k, dy.zy * k).rgb;
    if (w.y > 0.0) c += w.y * textureGrad(t, p.xz * k, dx.xz * k, dy.xz * k).rgb;
    if (w.z > 0.0) c += w.z * textureGrad(t, p.xy * k, dx.xy * k, dy.xy * k).rgb;
    return c;
  }
  // The same for a normal map: how far it bends the world normal.
  vec3 wrapBump(sampler2D t, vec3 p, vec3 w, float k, vec3 dx, vec3 dy) {
    vec3 g = vec3(0.0);
    if (w.x > 0.0) g.zy += w.x * (textureGrad(t, p.zy * k, dx.zy * k, dy.zy * k).xy * 2.0 - 1.0);
    if (w.y > 0.0) g.xz += w.y * (textureGrad(t, p.xz * k, dx.xz * k, dy.xz * k).xy * vec2(2.0, -2.0) + vec2(-1.0, 1.0));
    if (w.z > 0.0) g.xy += w.z * (textureGrad(t, p.xy * k, dx.xy * k, dy.xy * k).xy * 2.0 - 1.0);
    return g;
  }
  float light(vec3 c) { return dot(c, vec3(0.3, 0.6, 0.1)); }`;

/**
 * Matte material with the world position, the world normal, noise and wetness at hand. `body` sets `vec3 c` (the colour),
 * `stoneN` (world normal) and `skyShare` (how much sky light reaches the place).
 */
function worldMaterial(params, noise, uniforms, { head = '', vertexHead = '', vertex = '', body, bent = true }, key) {
  return matteMaterial(params, (s) => {
    Object.assign(s.uniforms, { uNoise: { value: noise }, uWet: roadWet }, uniforms);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
        varying vec3 vWPos; varying vec3 vWNrm; ${vertexHead}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vWPos = (modelMatrix * vec4(position, 1.0)).xyz; vWNrm = mat3(modelMatrix) * normal; ${vertex}`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${HEAD}\n${head}`)
      .replace('#include <map_fragment>', `
        vec3 c; stoneN = normalize(vWNrm); skyShare = 1.0;
        ${body}
        diffuseColor.rgb *= c;`)
      .replace('#include <normal_fragment_maps>', bent ? 'normal = normalize((viewMatrix * vec4(stoneN, 0.0)).xyz);' : `#include <normal_fragment_maps>
        stoneN = inverseTransformDirection(normal, viewMatrix);`)
      // Sky light is the same from everywhere (matte.js): let faces that look down or stand upright get less, or relief is lost in the shade.
      .replace('#include <lights_fragment_end>', 'irradiance *= skyShare * (0.7 + 0.36 * stoneN.y);\n#include <lights_fragment_end>');
  }, key);
}

/**
 * Ground of a pass: grass in the open, litter under trees, mossy rock on steep cuts, petals.
 * aGround = (gravel, bare asphalt, distant forest, steep), aCover = coverAt().
 * @param {{ grass: THREE.Texture, gravel: THREE.Texture, noise: THREE.Texture }} tex
 */
export function passGroundMaterial(tex) {
  return worldMaterial({}, tex.noise, {
    uGrass: { value: picture('grass') }, uLitter: { value: picture('litter') }, uMossRock: { value: picture('mossRock') },
  }, {
    vertexHead: 'attribute vec4 aGround; attribute vec4 aCover; varying vec4 vGround; varying vec4 vCover;',
    vertex: 'vGround = aGround; vCover = aCover;',
    head: /* glsl */`
      uniform sampler2D uGrass; uniform sampler2D uLitter; uniform sampler2D uMossRock;
      varying vec4 vGround; varying vec4 vCover;
      vec3 hash(vec2 p) {
        vec3 q = fract(p.xyx * vec3(0.1031, 0.1030, 0.0973));
        q += dot(q, q.yxz + 33.33);
        return fract((q.xxy + q.yzz) * q.zyx);
      }
      // One petal per cell, turned at random; farther away than its size only the mean is left.
      float petals(vec2 p, float cell, float amount, float px) {
        vec2 q = p / cell;
        vec3 h = hash(floor(q));
        vec2 f = fract(q) - 0.5 - (h.xy - 0.5) * 0.36;
        float a = h.z * 40.0, s = sin(a), k = cos(a);
        float d = length(vec2(k * f.x - s * f.y, (s * f.x + k * f.y) * 1.55)), aa = max(px / cell, 0.02);
        float size = 0.17 + 0.17 * h.x;
        float one = step(fract(h.z * 7.13), amount) * (1.0 - smoothstep(size - aa, size + aa, d));
        return mix(one, amount * 0.14, smoothstep(0.35, 0.9, aa));
      }`,
    body: /* glsl */`
      vec2 w = vWPos.xz;
      vec3 dx = dFdx(vWPos), dy = dFdy(vWPos);
      // Read before any branch: inside one a texture has no defined mip level.
      vec4 nA = texture2D(uNoise, w * 0.0065), nB = texture2D(uNoise, w * 0.041), nC = texture2D(uNoise, w * 0.23);
      float crowns = texture2D(uNoise, w * 0.028).g;
      float tone = (0.62 + 0.76 * nB.r) * (0.8 + 0.4 * nC.b);
      float grain = (nC.r - 0.5) * 0.9 + (nB.g - 0.5) * 0.7;
      float litter = smoothstep(0.3, 0.6, vCover.x + grain);
      float steep = smoothstep(0.35, 0.65, vGround.w + (nB.r - 0.5) * 0.9 + (nC.g - 0.5) * 0.5);
      // The far sample is turned, so its repeat never lines up with the near one.
      vec2 t = vec2(w.x * 0.8 + w.y * 0.6, w.y * 0.8 - w.x * 0.6);
      vec2 tx = vec2(dx.x * 0.8 + dx.z * 0.6, dx.z * 0.8 - dx.x * 0.6), ty = vec2(dy.x * 0.8 + dy.z * 0.6, dy.z * 0.8 - dy.x * 0.6);
      c = vec3(0.0);
      if (litter < 1.0) {
        vec3 g = mix(textureGrad(uGrass, w * 0.5, dx.xz * 0.5, dy.xz * 0.5).rgb, textureGrad(uGrass, t * 0.137, tx * 0.137, ty * 0.137).rgb, 0.4);
        g *= mix(vec3(0.5, 0.68, 0.42), vec3(0.8, 0.72, 0.54), smoothstep(0.3, 0.75, nA.r * 0.6 + nC.a * 0.4));
        c = g * (1.0 - litter);
      }
      if (litter > 0.0) {
        vec3 l = mix(textureGrad(uLitter, w * 0.3333, dx.xz * 0.3333, dy.xz * 0.3333).rgb, textureGrad(uLitter, t * 0.0871, tx * 0.0871, ty * 0.0871).rgb, 0.35);
        float b = light(l);
        l = mix(mix(vec3(b), l, 0.62) * vec3(0.72, 0.7, 0.66), vec3(1.05, 0.86, 0.5) * (0.35 * b + b * b * 2.4), 0.75 * vCover.z);
        // Moss in the damp hollows.
        l = mix(l, vec3(0.42, 0.56, 0.13) * (0.25 * b + b * b * 2.0), vCover.w * smoothstep(0.42, 0.66, nB.b * 0.55 + nC.g * 0.45));
        c += l * litter;
        skyShare = 1.0 - 0.25 * litter;
      }
      c *= tone;
      if (steep > 0.0) {
        vec3 p = planes(stoneN);
        vec3 r = wrap(uMossRock, vWPos, p, 0.3333, dx, dy);
        float b = light(r);
        // Bare earth between the stones.
        r = mix(mix(vec3(b), r, 0.7) * 0.95, vec3(0.115, 0.082, 0.052) * (0.5 + 3.0 * b), 0.75 * smoothstep(0.4, 0.62, nC.a * 0.5 + nB.a * 0.5));
        c = mix(c, r * (0.6 + 0.8 * nC.r), steep);
      }
      c = mix(c, vec3(0.062, 0.062, 0.06) * (0.7 + 0.6 * nC.r), vGround.y);
      // Distant forest: dark mottled crowns.
      if (vGround.z > 0.0) {
        float crown = crowns * 0.55 + nC.a * 0.45;
        c = mix(c, mix(vec3(0.018, 0.030, 0.012), vec3(0.095, 0.115, 0.042), smoothstep(0.25, 0.8, crown)), smoothstep(0.35, 0.65, vGround.z + (nB.b - 0.5) * 0.5));
      }
      if (vCover.y > 0.02) {
        // Drifts: full in places, thin in others.
        float amount = vCover.y * smoothstep(0.3, 0.8, vCover.y * 0.35 + nC.r * 0.4 + nC.a * 0.35 + (nB.b - 0.5) * 0.7), px = max(length(dx.xz), length(dy.xz)) * 0.7;
        float k = 1.0 - (1.0 - petals(w, 0.028, amount, px)) * (1.0 - petals(t + 7.7, 0.034, amount, px)) * (1.0 - petals(w.yx + 3.1, 0.041, amount, px));
        c = mix(c, vec3(0.80, 0.52, 0.53) * (0.75 + 0.4 * nC.b), k * (1.0 - 0.6 * steep));
      }
      c *= 1.0 - 0.35 * uWet;`,
  }, 'pass-ground');
}

/** Rock of outcrops and rock faces: dark lichen rock, mossy where it looks up. Laid over the world, so no uv is needed. */
export function rockMaterial(noise) {
  return worldMaterial({ vertexColors: true }, noise, {
    uRock: { value: picture('rock') }, uRockN: { value: relief('rock') }, uMossRock: { value: picture('mossRock') },
  }, {
    head: 'uniform sampler2D uRock; uniform sampler2D uRockN; uniform sampler2D uMossRock;',
    body: /* glsl */`
      vec3 dx = dFdx(vWPos), dy = dFdy(vWPos), face = normalize(cross(dx, dy));
      // The planes follow the true face as well, not only the smooth normal, and seldom the one from above: it would smear on steep rock.
      vec3 p = planes((stoneN + face) * vec3(1.0, 0.72, 1.0));
      vec2 q = vWPos.xz * 0.83 + vWPos.y * vec2(0.55, -0.62);
      vec4 nA = texture2D(uNoise, q * 0.06), nB = texture2D(uNoise, q * 0.37);
      float up = stoneN.y;
      stoneN = normalize(stoneN + 1.2 * wrapBump(uRockN, vWPos, p, 0.41, dx, dy) + 1.1 * wrapBump(uRockN, vWPos + 3.7, p, 0.09, dx, dy));
      float pale = smoothstep(0.35, 0.65, nA.r * 0.6 + nB.r * 0.3 + up * 0.3);
      c = vec3(0.0);
      if (pale < 1.0) {
        vec3 r = wrap(uRock, vWPos, p, 0.41, dx, dy);
        c = (mix(vec3(light(r)), r, 0.42) * vec3(2.4, 2.15, 1.85) + 0.018) * (1.0 - pale);
      }
      vec3 m = wrap(uMossRock, vWPos, p, 0.29, dx, dy);
      float b = light(m);
      c += mix(vec3(b), m, 0.6) * vec3(1.12, 1.02, 0.92) * pale;
      float moss = smoothstep(0.4, 0.88, up + (nB.g - 0.5) * 0.9 + (nA.b - 0.5) * 0.7);
      c = mix(c, vec3(0.40, 0.50, 0.13) * (0.3 * b + 1.8 * b * b), moss);
      c *= (0.7 + 0.6 * nB.b) * (1.0 - 0.35 * uWet);`,
  }, 'pass-rock');
}

/**
 * Retaining wall. uv: along the wall, up the wall. Moss grows at the foot and under the cap, water has left streaks.
 * @param {boolean} masonry the stone photo (uv in repeats) or the drawn concrete atlas (concreteAtlas below)
 */
export function wallMaterial(noise, masonry, atlas) {
  const params = masonry
    ? { map: picture('stoneWall'), normalMap: relief('stoneWall'), normalScale: new THREE.Vector2(1.3, 1.3) }
    : { map: atlas, bumpMap: atlas, bumpScale: 2.5 };
  return worldMaterial({ ...params, vertexColors: true }, noise, { uMossRock: { value: picture('mossRock') } }, {
    bent: false,
    head: 'uniform sampler2D uMossRock;',
    body: /* glsl */`
      float along = vMapUv.x * ${masonry ? '1.9' : 'WALL_REPEAT'};
      float up = ${masonry ? 'vMapUv.y * 1.9' : `vMapUv.y > 2.0 * ROW ? WALL_H + (vMapUv.y - 2.0 * ROW) * 10.0 : fract(vMapUv.y / ROW) * WALL_H`} - 0.5;
      vec4 nA = texture2D(uNoise, vec2(along * 0.031, up * 0.05)), nB = texture2D(uNoise, vec2(along, up) * 0.27);
      float streak = texture2D(uNoise, vec2(along * 0.21, up * 0.017)).g;
      vec3 m = texture2D(uMossRock, vec2(along, up) * 0.36).rgb;
      float b = light(m);
      c = texture2D(map, vMapUv).rgb;
      ${masonry ? 'c = mix(vec3(light(c)), c, 0.8) * vec3(1.02, 0.96, 0.86);' : 'c *= vec3(1.16, 1.1, 0.98) * (0.7 + 2.2 * b);'}
      c *= (0.72 + 0.56 * nA.r) * (0.8 + 0.4 * nB.r);
      c *= 1.0 - 0.45 * smoothstep(0.5, 0.75, streak) * smoothstep(0.2, 2.6, up);
      float moss = max(1.0 - smoothstep(0.0, 1.5, up), 0.8 * smoothstep(2.9, 4.0, up)) + (nB.g - 0.5) * 1.3 + (nA.b - 0.5) * 0.9;
      c = mix(c, vec3(0.34, 0.42, 0.13) * (0.3 * b + 1.9 * b * b) + c * 0.12, 0.85 * smoothstep(0.45, 0.95, moss));
      skyShare = 0.75 + 0.25 * smoothstep(-0.2, 0.9, up);
      c *= 1.0 - 0.35 * uWet;`.replace(/WALL_REPEAT/g, WALL.repeat.toFixed(2)).replace(/WALL_H/g, WALL.height.toFixed(2)).replace(/ROW/g, WALL.row.toFixed(3)),
  }, masonry ? 'pass-masonry' : 'pass-concrete');
}

// ---- drawn concrete

/** The atlas of concrete walls: metres per repeat along the wall, metres and share of v of one look; plain concrete above. */
export const WALL = { repeat: 4, height: 4.2, row: 0.45 };
let concretePixels = null, gutterPixels = null;

function draw(w, h, put) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d'), img = g.createImageData(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    put(x, y, img.data, i);
    img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return c;
}
function repeating(canvas) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

/** Grey tones of old concrete: rows from below are laid blocks, sprayed concrete with drains, plain (for the cap). */
export function concreteAtlas() {
  const W = 256, H = 640, rnd = seeded(303), row = H * WALL.row;
  concretePixels ??= draw(W, H, (x, y, px, i) => {
    const u = x / W, up = H - 1 - y, look = Math.min(2, Math.floor(up / row)), h = (up - look * row) / row * WALL.height;
    const n = fbm2(u * 8, up / 32, 4, 8, 61), f = rnd() - 0.5;
    let k = 128 + (n - 0.5) * 44 + f * 12;
    if (look === 0) { // blocks of 1 x 0.525 m in running bond, each with its own tone and worn edges
      const r = Math.floor(h / 0.525), a = u * 4 + (r % 2) * 0.5, col = Math.floor(a) % 4;
      const e = Math.min((a % 1), 1 - (a % 1), (h / 0.525 % 1) * 0.525, (1 - h / 0.525 % 1) * 0.525);
      k += (noise2(col * 3.1 + 0.5, r * 5.7 + 0.5, 0, 5) - 0.5) * 34;
      k *= 0.42 + 0.58 * smooth(0.008, 0.035, e + (n - 0.5) * 0.02);
    } else if (look === 1) { // lumpy, a drain pipe every 2 m with a stain below it
      k += (fbm2(u * 16, up / 16, 3, 16, 23) - 0.5) * 46;
      const a = (u * 2 % 1 - 0.5) * 2, d = Math.hypot(a, h - 1.1), stain = Math.abs(a) < 0.12 && h < 1.1 ? 1 - Math.abs(a) / 0.12 : 0;
      k *= (d < 0.045 ? 0.15 : d < 0.065 ? 1.15 : 1) * (1 - 0.4 * stain);
    }
    px[i] = k * 1.01; px[i + 1] = k; px[i + 2] = k * 0.95;
  });
  return repeating(concretePixels);
}

/** Gutter, 2 m along u, across along v: worn lips, a dark channel with silt, a joint every metre. */
export function gutterTexture() {
  const W = 256, H = 64, rnd = seeded(71);
  gutterPixels ??= draw(W, H, (x, y, px, i) => {
    const u = x / W, v = 1 - (y + 0.5) / H, n = fbm2(u * 8, v * 3, 4, 8, 91), f = rnd() - 0.5;
    const wet = smooth(0.28, 0.4, v) * (1 - smooth(0.6, 0.72, v)), joint = Math.min(u * 2 % 1, 1 - u * 2 % 1) < 0.012 ? 0.5 : 1;
    const k = (138 + (n - 0.5) * 70 + f * 16) * (1 - 0.55 * wet) * joint, moss = smooth(0.5, 0.75, fbm2(u * 5, v * 2, 3, 5, 17));
    px[i] = k * (1 - 0.3 * moss); px[i + 1] = k * (0.98 - 0.22 * moss); px[i + 2] = k * (0.92 - 0.42 * moss);
  });
  return repeating(gutterPixels);
}

// ---- shapes that follow the road

/**
 * Items of one kind (roadsidePlan.js) that stand side by side, in order.
 * @param {number} gap neighbours farther apart than this (m along the road) start a new chain
 * @returns {Array<Array<{ x, z, side, variant, dist, lat }>>} dist and lat measured on the centreline
 */
export function chains(track, items, gap) {
  const list = items.map((it) => {
    const p = track.project(it.x, it.z);
    return { ...it, dist: p.dist, lat: p.lateral };
  }).sort((a, b) => a.side - b.side || a.dist - b.dist);
  const out = [];
  for (const it of list) {
    const last = out.at(-1)?.at(-1);
    if (last && last.side === it.side && last.variant === it.variant && it.dist - last.dist <= gap) out.at(-1).push(it); else out.push([it]);
  }
  return out;
}

/**
 * Points about every `step` metres along a chain, `over` metres longer at both ends. A profile that rises while the
 * points go on looks at the road.
 * @returns {{ x, y, z, ox, oz, s, dist }[]} (ox, oz) away from the road, s metres from the start
 */
export function along(track, heightAt, chain, over, step = 1) {
  const from = chain[0].dist - over, to = chain.at(-1).dist + over, n = Math.max(1, Math.round((to - from) / step)), side = chain[0].side, out = [], p = {};
  let k = 0, s = 0;
  for (let i = 0; i <= n; i++) {
    const d = from + (to - from) * i / n;
    while (k < chain.length - 2 && chain[k + 1].dist < d) k++;
    const a = chain[k], b = chain[Math.min(chain.length - 1, k + 1)];
    const lat = a.lat + (b.lat - a.lat) * (b.dist > a.dist ? clamp01((d - a.dist) / (b.dist - a.dist)) : 0);
    track.pointAt(d, p);
    const x = p.x + p.nx * lat, z = p.z + p.nz * lat;
    out.push({ x, y: heightAt(x, z), z, ox: p.nx * side, oz: p.nz * side, s: 0, dist: d });
  }
  if (side < 0) out.reverse();
  for (let i = 1; i < out.length; i++) out[i].s = s += Math.hypot(out[i].x - out[i - 1].x, out[i].z - out[i - 1].z);
  return out;
}

/** Double the inner points of a profile, so its edges stay sharp. */
export const sharp = (profile) => profile.flatMap((p, i) => (i && i < profile.length - 1 ? [p, p] : [p]));

/**
 * A long strip, written by put(i, j, out) with uv in out.e[0..1], cut into pieces for bakeCells. The normals are worked
 * out before the cut, so no joint shows.
 * @returns {{ geometry: THREE.BufferGeometry, m: THREE.Matrix4 }[]}
 */
export function ribbon(rows, cols, put, len = 24) {
  const g = strip(rows, cols, false, put, 'aTmp');
  g.computeVertexNormals();
  const { position: P, normal: N, aTmp: E } = g.attributes, out = [], per = (cols - 1) * 6;
  for (let a = 0; a < rows - 1; a += len) {
    const b = Math.min(rows - 1, a + len), o = a * cols, count = (b - a + 1) * cols, mid = ((a + b) >> 1) * cols;
    const geometry = new THREE.BufferGeometry(), uv = new Float32Array(count * 2);
    for (let i = 0; i < count; i++) { uv[i * 2] = E.getX(o + i); uv[i * 2 + 1] = E.getY(o + i); }
    geometry.setAttribute('position', new THREE.BufferAttribute(P.array.slice(o * 3, (o + count) * 3), 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(N.array.slice(o * 3, (o + count) * 3), 3));
    geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geometry.setIndex(new THREE.BufferAttribute(g.index.array.slice(a * per, b * per).map((v) => v - o), 1));
    const x = P.getX(mid), y = P.getY(mid), z = P.getZ(mid);
    geometry.translate(-x, -y, -z);
    out.push({ geometry, m: new THREE.Matrix4().makeTranslation(x, y, z) });
  }
  return out;
}

// ---- rocks

export const ROCK_SHAPES = 8;
const noise3 = (x, y, z, f, seed) => (noise2(x * f + z * f * 0.7, y * f, 0, seed) + noise2(y * f + 9, z * f - x * f * 0.3, 0, seed + 1) + noise2(z * f, x * f + y * f * 0.5, 0, seed + 2)) / 3;

/** An outcrop about 2.6 m wide, foot at y = 0: a worn body with broken faces cut into it. */
export function rockShape(i) {
  const g = new THREE.IcosahedronGeometry(1, 4), src = g.attributes.position, rnd = seeded(400 + i * 13), seed = 11 + i * 7;
  // The faces of the ball do not share corners: weld them, so the normals are smooth.
  const pos = [], idx = [], known = new Map(), v = new THREE.Vector3();
  for (let k = 0; k < src.count; k++) {
    v.fromBufferAttribute(src, k);
    const key = `${Math.round(v.x * 1e3)},${Math.round(v.y * 1e3)},${Math.round(v.z * 1e3)}`;
    if (!known.has(key)) { known.set(key, pos.length / 3); pos.push(v.x, v.y, v.z); }
    idx.push(known.get(key));
  }
  g.dispose();
  const cuts = Array.from({ length: 7 }, () => {
    const a = rnd() * Math.PI * 2, y = rnd() * 1.3 - 0.4;
    return { n: new THREE.Vector3(Math.cos(a), y, Math.sin(a)).normalize(), at: 0.66 + rnd() * 0.24 };
  });
  const wide = 1.35 + rnd() * 0.35, high = 0.95 + rnd() * 0.5, deep = 1 + rnd() * 0.25, slant = (rnd() - 0.5) * 0.5;
  for (let k = 0; k < pos.length; k += 3) {
    v.set(pos[k], pos[k + 1], pos[k + 2]);
    v.multiplyScalar(0.72 + 0.56 * noise3(v.x, v.y, v.z, 1.3, seed));
    for (const c of cuts) { const d = v.dot(c.n) - c.at; if (d > 0) v.addScaledVector(c.n, -d * 0.93); }
    v.multiplyScalar(0.93 + 0.14 * noise3(v.x, v.y, v.z, 3.7, seed + 40) + 0.08 * Math.abs(noise3(v.x, v.y * 2.5, v.z, 5.1, seed + 60) - 0.5));
    v.set((v.x + v.y * slant) * wide, v.y * high, v.z * deep);
    if (v.y < -0.25) v.y = -0.25 + (v.y + 0.25) * 0.3;
    pos[k] = v.x; pos[k + 1] = v.y + 0.25; pos[k + 2] = v.z;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setIndex(idx);
  out.computeVertexNormals();
  return out;
}
