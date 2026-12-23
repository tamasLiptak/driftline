// Far view of a pass: forested mountain ridges in true size and distance (2 to 10 km), a sea of mist in the valley
// between them, a few farmhouses down there and, when it is dark, their lights.
// The camera's far plane is 1500 m: ridges and mist stand at their real place, so they shift against each other as
// the road winds down, and only their depth is pulled in front of that plane.
// Cheap on purpose: ridges, mist, houses, windows and lights are one draw call each.
import * as THREE from 'three';
import { seeded, fbm2, noise2, smooth, clamp01 } from './noise.js';
import { matteMaterial } from './matte.js';
import { merge, extrudeProfile } from './instances.js';
import { noiseTexture } from './textures.js';
import { HAZE_GLSL, hazeUniforms } from './haze.js';

const FARTHEST = 'gl_Position.z = min(gl_Position.z, gl_Position.w * 0.999995);'; // behind all land, before the far plane
const FOREST_TILE = 130;   // m one picture of the forest covers
const FRINGE = 0.15;       // share of that picture above the crest line: the tree tops against the sky
const MIST_WAVE = 24;      // m the top of the mist rises and falls
const GROUND_MAP = 160;    // ground heights under the mist, texels per side

/**
 * Ridges from far to near (that is the order they are drawn in). dist: m from the middle of the track, high: tallest
 * crest over the valley floor, deep: width of the slope, spur: m between spurs, open: how far the crest drops where
 * the valley opens, cols and rows of the mesh.
 */
const RIDGES = [
  { dist: 10500, high: 1500, deep: 3800, spur: 1050, open: 0.25, cols: 900, rows: 14, peak: true },
  { dist: 6600, high: 1500, deep: 2400, spur: 820, open: 0.45, cols: 900, rows: 13 },
  { dist: 4300, high: 1080, deep: 1600, spur: 560, open: 0.5, cols: 900, rows: 13 },
  { dist: 2800, high: 700, deep: 1050, spur: 370, open: 0.55, cols: 900, rows: 13 },
  { dist: 1850, high: 400, deep: 600, spur: 240, open: 0.6, cols: 900, rows: 12 },
];
const RIDGES_OF = { low: [0, 2, 4], medium: [0, 1, 2, 3, 4], high: [0, 1, 2, 3, 4], ultra: [0, 1, 2, 3, 4] };

/** How clear the air is for the far view: 1 on any clear day or night, 0 where the fog closes in (heavy rain, storm). */
const clearness = (mood) => smooth(400, 600, mood.fog?.far ?? 1000);
/** Mist in the valley 0..1: a full sea in the morning and at dusk, single banks at noon. */
const mistiness = (mood) => 0.26 + 0.74 * smooth(0.0008, 0.0022, mood.haze?.mist ?? 0);

// ---- shared shader parts

/** Colour of the far air in a direction: the haze of the land at the horizon, the low sky above it. */
const AIR_GLSL = /* glsl */`
  ${HAZE_GLSL}
  uniform vec3 uFog, uHorizon, uAway, uSunDir, uSunLight;
  vec3 airColor(vec3 dir) {
    float toward = dot(normalize(dir.xz + 1e-5), normalize(uSunDir.xz + 1e-5)) * 0.5 + 0.5;
    vec3 sky = mix(uAway, uHorizon, smoothstep(0.1, 0.95, toward));
    return mix(hazeColor(uFog, dir), sky, 0.9 * smoothstep(-0.02, 0.1, dir.y));
  }`;

const RIDGE_VERT = /* glsl */`
  attribute vec4 aRidge; // along the crest (forest pictures), over the crest line 0..1, open slope 0..1, snow line 0..1
  varying vec4 vRidge; varying vec3 vAt; varying vec3 vNormal2;
  void main() {
    vRidge = aRidge; vAt = position; vNormal2 = normal;
    gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
    ${FARTHEST}
  }`;
const RIDGE_FRAG = /* glsl */`
  uniform sampler2D uForest, uNoise;
  uniform vec3 uSky;
  uniform float uTime, uLevel, uAirReach, uClear, uMistAmount;
  varying vec4 vRidge; varying vec3 vAt; varying vec3 vNormal2;
  ${AIR_GLSL}
  void main() {
    vec3 way = vAt - cameraPosition;
    float dist = length(way);
    vec3 dir = way / dist;
    // The forest as seen from the valley: trees stand upright on the slope, above each other.
    vec2 uv = vec2(vRidge.x, vAt.y / ${FOREST_TILE.toFixed(1)});
    vec4 tree = texture2D(uForest, uv);
    vec4 big = texture2D(uNoise, vec2(vRidge.x * 0.11, vAt.y / 1900.0)), mid = texture2D(uNoise, vec2(vRidge.x * 0.43, vAt.y / 520.0));
    float alpha = 1.0;
    if (vRidge.y > 0.0) alpha = smoothstep(0.35, 0.65, texture2D(uForest, vec2(vRidge.x, 0.5 + vRidge.y * ${FRINGE.toFixed(2)})).a);

    vec3 side = normalize(vec3(-dir.z, 0.0, dir.x));
    vec3 n = normalize(normalize(vNormal2) + side * (tree.r - 0.5) * 1.7 + vec3(0.0, 0.25, 0.0));
    float sun = max(dot(n, uSunDir), 0.0) * smoothstep(-0.12, 0.2, dot(normalize(vNormal2), uSunDir));
    vec3 leaf = mix(vec3(0.016, 0.031, 0.015), vec3(0.052, 0.07, 0.022), smoothstep(0.3, 0.75, tree.b * 0.55 + mid.r * 0.55 - 0.05));
    leaf = mix(leaf, vec3(0.036, 0.052, 0.03), smoothstep(0.5, 0.8, big.g));
    // Wild cherries stand alone between the other trees.
    leaf = mix(leaf, vec3(0.42, 0.25, 0.28), smoothstep(0.93, 0.95, tree.b) * smoothstep(0.42, 0.62, mid.g));
    float open = vRidge.z;
    float shut = 0.25 + 0.75 * open; // little light reaches the ground between two spurs
    vec3 col = leaf * (0.35 + 0.95 * tree.g) * (uSunLight * sun * (0.45 + 0.55 * open) + uSky * shut) * 1.15;
    // The great peak: bare rock over the trees, then snow that reaches down in its gullies.
    float snowy = vRidge.w + (mid.b - 0.5) * 0.2 + (0.5 - open) * 0.42;
    vec3 rock = mix(vec3(0.13, 0.115, 0.11), vec3(0.75, 0.79, 0.86), smoothstep(0.42, 0.52, snowy));
    vec3 nr = normalize(vNormal2 + side * (mid.r - 0.5) * 0.5);
    col = mix(col, rock * (uSunLight * max(dot(nr, uSunDir), 0.0) * (0.3 + 0.7 * open) + uSky * shut), smoothstep(0.2, 0.36, snowy));

    // Air between: more with distance, and mist that lies in the valleys and climbs the slopes in places.
    float over = vAt.y - uLevel;
    float air = 0.74 * (1.0 - exp(-dist / uAirReach)), drift = texture2D(uNoise, vec2(vRidge.x * 0.07 + uTime * 0.0004, vAt.y / 700.0)).r;
    float lying = exp(-max(over, 0.0) / (30.0 + 150.0 * uMistAmount * drift * (1.0 + dist * 0.00012)));
    float sd = max(dot(dir, uSunDir), 0.0);
    // Against the light the tree tops glow.
    col += uSunLight * (0.05 * pow(sd, 5.0) + 0.012 * sd) * smoothstep(0.0, 0.8, vRidge.y + 0.35 * open * tree.g);
    col = mix(col, airColor(dir) * 0.97, 1.0 - (1.0 - air) * (1.0 - (0.45 + 0.5 * uMistAmount) * lying));
    alpha *= smoothstep(0.0, 1.0, (over + 30.0 * (drift - 0.5)) / (45.0 + 0.012 * dist));
    // Thick air takes the far ridges first.
    alpha *= clamp(uClear * 2.6 - (1.0 - uClear) * dist / 5200.0, 0.0, 1.0);
    gl_FragColor = vec4(col, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

const MIST_VERT = /* glsl */`
  varying vec3 vAt;
  void main() {
    vec4 p = modelMatrix * vec4(position, 1.0);
    vAt = p.xyz;
    gl_Position = projectionMatrix * viewMatrix * p;
    if (gl_Position.w > 0.0) ${FARTHEST}
  }`;
const MIST_FRAG = /* glsl */`
  uniform sampler2D uNoise, uGround;
  uniform vec4 uGroundAt; // corner x, z, 1 / size x, z
  uniform vec3 uLit, uDark, uSunny;
  uniform vec2 uFogReach;
  uniform float uTime, uLevel, uClear, uMistAmount;
  varying vec3 vAt;
  ${AIR_GLSL}
  const mat2 TURN = mat2(0.8, 0.6, -0.6, 0.8);
  /** Top of the mist over its middle level, -1..1; px: size of a pixel there, m. The mip level is given: this is read inside a loop that breaks. */
  float swell(vec2 p, float px) {
    float lod = log2(max(px, 0.01) * 256.0);
    vec2 q = p + uTime * vec2(1.7, 0.6), r = TURN * p - uTime * vec2(0.5, 1.2);
    // Round heaps with creases between them, on a slow wide swell.
    float heap = abs(2.0 * textureLod(uNoise, r / 720.0, max(0.0, lod - log2(720.0))).g - 1.0), puff = abs(2.0 * textureLod(uNoise, q / 390.0, max(0.0, lod - log2(390.0))).b - 1.0);
    return textureLod(uNoise, q / 2100.0, max(0.0, lod - log2(2100.0))).r * 0.9 + heap * 0.95 + puff * 0.4 - 1.0;
  }
  /** Ground under a point, m of air between them. */
  float overGround(vec3 p) { return p.y - texture2D(uGround, (p.xz - uGroundAt.xy) * uGroundAt.zw).r; }
  void main() {
    vec3 way = vAt - cameraPosition;
    float dist = length(way);
    vec3 dir = way / dist;
    // The mesh is the highest level the mist can reach. From there on, gather mist along the view, down to its lowest
    // hollows: soft edges on every heap, slope and hill. Far out and at a flat angle the heaps are too fine for these
    // steps; there only their light is left.
    float px = dist * 0.0012 / sqrt(max(-dir.y, 0.02)); // between the short and the long side of the pixel on the flat mist
    float steep = smoothstep(0.05, 0.16, -dir.y), calm = steep * (1.0 - smoothstep(900.0, 2800.0, dist));
    float closed = uMistAmount * uClear * smoothstep(700.0, 1300.0, dist), dense = mix(mix(0.012, 0.036, uMistAmount), 0.09, closed) * min(1.0, -dir.y * 5.0);
    float go = min(${(2 * MIST_WAVE).toFixed(1)} / max(-dir.y, 0.02), 540.0) / float(MARCH), thick = 0.0, seen = 1e-4, at = 0.0, land = overGround(vAt);
    for (int i = 0; i < MARCH; i++) {
      float t = go * (float(i) + 0.5);
      vec3 p = vAt + dir * t;
      land = overGround(p);
      if (land < 0.0 || thick > 4.0) break;
      float under = ${MIST_WAVE.toFixed(1)} * calm * swell(p.xz, px) - ${MIST_WAVE.toFixed(1)} - dir.y * t;
      float gain = dense * go * clamp(under / 9.0 + 0.5, 0.0, 1.0) * smoothstep(0.0, 34.0, land), share = exp(-thick) * gain;
      at += t * share; seen += share; thick += gain;
    }
    // Under the hollows it is mist down to the ground.
    thick += max(land - 14.0, 0.0) * dense / max(-dir.y, 0.1);
    at = mix(go * float(MARCH), at / seen, min(1.0, seen * 4.0));
    vec3 hit = vAt + dir * at;
    float h = swell(hit.xz, px);
    vec2 slope = vec2(swell(hit.xz + vec2(18.0, 0.0), px), swell(hit.xz + vec2(0.0, 18.0), px)) - h;
    vec3 n = normalize(vec3(-slope.x, 0.75, -slope.y));
    float alpha = 1.0 - exp(-thick);
    // Little mist: single banks with clear air between them.
    float banks = texture2D(uNoise, TURN * hit.xz / 2300.0 + uTime * 0.0005).b * 0.7 + 0.3 * texture2D(uNoise, hit.xz / 700.0).a;
    // A full sea is closed far out: neither the sun's disc nor the moon shines through it from below.
    alpha *= mix(mix(0.75, 0.97, uMistAmount) * smoothstep(-0.16, 0.16, banks - mix(0.72, 0.12, uMistAmount)), 1.0, closed);
    // In thick air no ridge closes the view: the mist ends before its own horizon would show against the clouds.
    alpha *= 1.0 - (1.0 - uClear) * smoothstep(350.0, 1000.0, dist);

    float sd = max(dot(dir, uSunDir), 0.0);
    // Fine wisps keep the near mist from looking like water.
    vec2 wisp = TURN * hit.xz + uTime * vec2(0.9, -0.4);
    float fine = texture2D(uNoise, wisp / 210.0).a * 0.6 + texture2D(uNoise, wisp.yx / 83.0).r * 0.4 - 0.5;
    float lit = clamp(0.45 + 1.4 * (dot(n, uSunDir) - uSunDir.y) + 0.65 * h * (0.35 + 0.65 * steep) + 0.2 * (1.0 - steep) + 0.75 * fine * (1.0 - smoothstep(400.0, 1500.0, dist)), 0.0, 1.0);
    alpha *= 1.0 - smoothstep(0.0, 0.3, -fine) * 0.35 * (1.0 - smoothstep(300.0, 900.0, dist));
    vec3 white = mix(vec3(dot(uLit, vec3(0.3, 0.5, 0.2))), uLit, 0.45 + 0.55 * uMistAmount);
    vec3 col = mix(uDark, white, lit) + uSunny * (0.35 * pow(sd, 6.0) + 0.1 * sd * sd) * (0.4 + 0.6 * lit);
    col = mix(col, airColor(dir), 0.12 + 0.88 * smoothstep(uFogReach.x, uFogReach.y, dist));
    gl_FragColor = vec4(col, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

// ---- pictures and shapes

let forestPixels = null; // drawn once per page, every world makes its own texture from it
/**
 * Forest on a slope seen from the side, tiling. r: which way the crown faces (0 left, 1 right), g: light from above,
 * b: tone per tree, a: tree tops against the sky (the crest line lies at half height).
 */
function forestTexture(size = 512) {
  forestPixels ??= drawForest(size);
  const t = new THREE.DataTexture(forestPixels, size, size);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}
function drawForest(size) {
  const px = new Uint8Array(size * size * 4), rnd = seeded(4711), m = size / FOREST_TILE;
  for (let i = 0; i < px.length; i += 4) { px[i] = 128; px[i + 1] = 30; px[i + 2] = 90; px[i + 3] = i < px.length / 2 ? 255 : 0; }
  /** One tree with its tip at (x, top), in pixels; put(x, y, side, down) for each pixel of it. */
  const tree = (x, top, tall, conifer, put) => {
    const wide = tall * (conifer ? 0.2 : 0.42), turn = rnd() * 9;
    for (let y = 0; y < tall; y++) {
      const d = y / tall;
      const half = wide * (conifer ? (0.06 + d ** 0.85) * (0.86 + 0.2 * Math.sin(d * 34 + turn)) : Math.sqrt(Math.max(0, 1 - (d * 1.5 - 1) ** 2)) * (0.9 + 0.12 * Math.sin(d * 19 + turn)));
      for (let k = Math.ceil(-half); k <= half; k++) put(Math.round(x + k), Math.round(top - y), k / Math.max(half, 1), d);
    }
  };
  const trees = Array.from({ length: 900 }, () => ({ x: rnd() * size, y: rnd() * size, conifer: rnd() < 0.62 })).sort((a, b) => b.y - a.y);
  for (const t of trees) {
    const tone = rnd() * 255;
    // Drawn twice near the seam, so the picture tiles upward too.
    const tall = (t.conifer ? 15 + rnd() * 8 : 9 + rnd() * 5) * m;
    tree(t.x, t.y, tall, t.conifer, (x, y, side, d) => {
      const i = (((y + size) % size) * size + ((x + size) % size)) * 4;
      px[i] = 128 + side * 110;
      px[i + 1] = 235 * (1 - d) ** 0.7 * (0.8 + 0.2 * rnd()) + 20;
      px[i + 2] = t.conifer ? tone * 0.5 : 110 + tone * 0.57;
    });
  }
  // The crest: a row of tree tops, uneven in height.
  const band = FRINGE * size;
  for (let x = 0; x < size; x += (2.2 + rnd() * 3.4) * m) {
    const conifer = rnd() < 0.7, tall = band * (conifer ? 0.5 + rnd() * 0.48 : 0.35 + rnd() * 0.3);
    tree(x, size / 2 + tall, tall, conifer, (tx, y) => { if (y >= size / 2) px[(y * size + ((tx + size) % size)) * 4 + 3] = 255; });
  }
  return px;
}

/** Sharp crests with broad valleys between them, 0..1, repeating after `period` along x. */
function spurs(x, y, period, seed) {
  const fold = (n) => 1.08 - Math.sqrt((2 * n - 1) ** 2 + 0.007);
  return 0.66 * fold(noise2(x, y, period, seed)) + 0.34 * fold(noise2(x * 2 + 0.5, y * 2, period * 2, seed + 7));
}

/** Slopes of all ridges in one geometry, far ones first; inside a ridge the crest comes first, so nearer spurs cover it. */
function ridgeGeometry(list, cx, cz, floor, open) {
  const pos = [], nrm = [], info = [], idx = [];
  list.forEach((r, no) => {
    const { cols, rows } = r, seed = 300 + no * 31, turns = (n) => Math.max(3, Math.round(Math.PI * 2 * r.dist / n));
    const period = turns(r.spur), tiles = turns(FOREST_TILE * (r.dist > 5000 ? 2 : 1));
    const P = new Float32Array(cols * rows * 3), wide = new Float32Array(cols * rows);
    for (let c = 0; c < cols; c++) {
      const a = c / cols * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
      const u = c / cols * period;
      const valley = Math.exp(-((Math.atan2(Math.sin(a - open), Math.cos(a - open)) / 0.75) ** 2));
      // Long massifs with saddles between them, and a crest that wanders nearer and farther.
      const shape = smooth(0.2, 0.8, fbm2(ca * 2.6 + no * 9, sa * 2.6, 2, 0, seed)), tops = spurs(ca * 6.5 + no * 3, sa * 6.5, 0, seed + 22) ** 1.3;
      let crest = r.high * (0.2 + 0.42 * shape + (0.14 + 0.36 * shape) * tops) * (1 - r.open * valley);
      const far = r.dist * (0.94 + 0.2 * fbm2(ca * 3.1, sa * 3.1 + no * 5, 2, 0, seed + 3));
      let cone = 0;
      if (r.peak) {
        // One great peak alone over the end of the valley: steep on top, wide at the foot, not quite even.
        const off = Math.atan2(Math.sin(a - open - 0.03), Math.cos(a - open - 0.03)) * r.dist;
        cone = Math.max(2420 * Math.exp(-Math.max(0, Math.abs(off) - 130) / 2500), 1480 * Math.exp(-Math.abs(off - 2100) / 1500));
        crest = Math.max(crest, cone) + 90 * (tops - 0.5);
      }
      for (let k = 0; k < rows; k++) {
        const s = k / (rows - 1), bend = 0.9 * (noise2(u * 0.7, s * 2.2, 0, seed + 5) - 0.5) * s;
        const sp = spurs(((u + bend) % period + period) % period, s * 1.15 + 2, period, seed + 11);
        const cut = 0.1 + 0.42 * Math.sin(Math.PI * Math.min(1, s * 0.95 + 0.04));
        const y = crest * (1 - s) ** 1.12 + (sp - 0.62) * cut * Math.min(crest, r.high) * (cone > r.high ? 0.8 : 1);
        const d = far - s * r.deep, o = (c * rows + k) * 3;
        P[o] = cx + ca * d; P[o + 1] = floor + Math.max(0, y); P[o + 2] = cz + sa * d;
        wide[c * rows + k] = clamp01((sp - 0.25) / 0.6);
      }
    }
    const base = pos.length / 3, line = rows + 1; // one more row over the crest carries the tree tops
    const at = (c, k, o) => P[(((c + cols) % cols) * rows + Math.min(rows - 1, Math.max(0, k))) * 3 + o];
    for (let c = 0; c <= cols; c++) {
      for (let k = -1; k < rows; k++) {
        const q = Math.max(0, k), x = at(c, q, 0), y = at(c, q, 1), z = at(c, q, 2);
        // Normal from the neighbours along the crest and down the slope.
        const ax = at(c + 1, q, 0) - at(c - 1, q, 0), ay = at(c + 1, q, 1) - at(c - 1, q, 1), az = at(c + 1, q, 2) - at(c - 1, q, 2);
        const bx = at(c, q + 1, 0) - at(c, q - 1, 0), by = at(c, q + 1, 1) - at(c, q - 1, 1), bz = at(c, q + 1, 2) - at(c, q - 1, 2);
        let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
        const l = (Math.hypot(nx, ny, nz) || 1) * (ny < 0 ? -1 : 1);
        nx /= l; ny /= l; nz /= l;
        pos.push(x, y + (k < 0 ? FOREST_TILE * FRINGE : 0), z);
        nrm.push(nx, ny, nz);
        info.push(c / cols * tiles, k < 0 ? 1 : 0, wide[(c % cols) * rows + q], r.peak ? clamp01((y - floor - 900) / 1750) : 0);
      }
    }
    for (let k = 0; k < line - 1; k++) {
      for (let c = 0; c < cols; c++) {
        const v = base + c * line + k;
        idx.push(v, v + line, v + 1, v + 1, v + line, v + line + 1);
      }
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('aRidge', new THREE.Float32BufferAttribute(info, 4));
  g.setIndex(idx);
  return g;
}

/** Flat rings around the car, out to the feet of the farthest ridge. */
function mistGeometry() {
  const rings = [0, 260, 700, 1300, 2600, 5200, 10000], seg = 48, pos = [], idx = [];
  for (const r of rings) for (let i = 0; i <= seg; i++) { const a = i / seg * Math.PI * 2; pos.push(Math.cos(a) * r, 0, Math.sin(a) * r); }
  for (let k = 0; k < rings.length - 1; k++) for (let i = 0; i < seg; i++) { const v = k * (seg + 1) + i; idx.push(v, v + 1, v + seg + 1, v + 1, v + seg + 2, v + seg + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}

/** A small farmhouse: pale walls with gables, dark roof that reaches over them. Colours are in the vertices. */
function houseGeometry() {
  const walls = extrudeProfile([[-2.9, -1.6], [2.9, -1.6], [2.9, 2.5], [0, 4.5], [-2.9, 2.5]]).translate(0, 0, -0.5).scale(1, 1, 8);
  const roof = extrudeProfile([[3.8, 2.2], [0, 4.95], [-3.8, 2.2], [-3.8, 1.95], [0, 4.65], [3.8, 1.95]]).translate(0, 0, -0.5).scale(1, 1, 9.4);
  const n = walls.attributes.position.count, g = merge([walls, roof]), all = g.attributes.position.count, col = new Float32Array(all * 3);
  for (let i = 0; i < all; i++) col.set(i < n ? [0.46, 0.42, 0.35] : [0.05, 0.052, 0.06], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

/**
 * @param {THREE.Scene} scene
 * @param {object} track contract Track (a pass)
 * @param {{ heightAt(x, z): number }} terrain
 * @param {'low'|'medium'|'high'} quality
 * @param {object} mood Mood
 * @returns {{ houses: number, update(dt, focus): void, dispose(): void }}
 */
export function createVista(scene, track, terrain, quality, mood = {}) {
  const group = new THREE.Group();
  group.name = 'vista';
  const trash = [];
  const keep = (x) => { trash.push(x); return x; };
  const add = (o, name, order) => { o.name = name; o.renderOrder = order; group.add(o); return o; };
  const rnd = seeded(2601);
  const b = track.bounds, cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2;
  const pts = track.points, first = pts[0], last = pts[pts.length - 1];
  const low = Math.min(first.y, last.y);
  // Downhill direction of the whole road: the valley opens that way.
  const down = Math.atan2(last.z - first.z, last.x - first.x), open = track.tilt ? Math.atan2(-track.tilt.b, -track.tilt.a) : down;

  const clear = clearness(mood), mist = mistiness(mood), sky = mood.sky ?? {}, far = mood.fog?.far ?? 1000;
  const fog = new THREE.Color(mood.fog?.color ?? '#808890'), noise = keep(noiseTexture());
  const time = { value: 0 }, level = { value: low - 60 };
  const colour = (c, k = 1) => ({ value: (c ? c.clone() : fog.clone()).multiplyScalar(k) });
  const sunLight = new THREE.Color(mood.sunColor ?? '#ffffff').multiplyScalar((mood.sunIntensity ?? 1) / Math.PI);
  const air = {
    ...hazeUniforms, uFog: { value: fog }, uHorizon: colour(sky.horizon), uAway: colour(sky.away),
    uSunDir: { value: mood.sunDir?.clone() ?? new THREE.Vector3(0, 1, 0) }, uSunLight: { value: sunLight },
    uNoise: { value: noise }, uTime: time, uLevel: level, uMistAmount: { value: mist }, uClear: { value: clear },
  };

  // ---- mist: drawn first, so that every ridge rises out of it
  let sea = null;
  if (far > 400) {
    const size = GROUND_MAP, out = 700, w = b.maxX - b.minX + 2 * out, d = b.maxZ - b.minZ + 2 * out, data = new Uint16Array(size * size);
    for (let j = 0; j < size; j++) {
      for (let i = 0; i < size; i++) {
        const x = b.minX - out + (i + 0.5) / size * w, z = b.minZ - out + (j + 0.5) / size * d;
        let h = terrain.heightAt(x, z);
        // Outside the track the land is drawn in rings that get coarse with distance: between two of them it is a
        // straight slope, often higher than the real height of a dip.
        const beyond = Math.max(b.minX - x, x - b.maxX, b.minZ - z, z - b.maxZ);
        if (beyond > 0) {
          const k = 0.12 * beyond / Math.hypot(x - cx, z - cz), dx = (x - cx) * k, dz = (z - cz) * k;
          h = Math.max(h, (terrain.heightAt(x - dx, z - dz) + terrain.heightAt(x + dx, z + dz)) / 2);
          h += (low - 130 - h) * smooth(out - 170, out - 20, beyond); // no land at the rim: the map goes on for ever there
        }
        data[j * size + i] = THREE.DataUtils.toHalfFloat(h);
      }
    }
    const ground = keep(new THREE.DataTexture(data, size, size, THREE.RedFormat, THREE.HalfFloatType));
    ground.magFilter = ground.minFilter = THREE.LinearFilter;
    ground.needsUpdate = true;
    sea = add(new THREE.Mesh(keep(mistGeometry()), keep(new THREE.ShaderMaterial({
      vertexShader: MIST_VERT, fragmentShader: MIST_FRAG, defines: { MARCH: quality === 'low' ? 4 : 8 },
      uniforms: {
        ...air, uGround: { value: ground }, uGroundAt: { value: new THREE.Vector4(b.minX - out, b.minZ - out, 1 / w, 1 / d) },
        uLit: colour(sky.cloudLit, 0.8), uDark: { value: colour(sky.cloudDark).value.lerp(colour(sky.away).value, 0.5) }, uSunny: colour(sky.cloudSun),
        uFogReach: { value: new THREE.Vector2(mood.fog?.near ?? 50, far * (1.1 + 1.7 * clear)) },
      },
      transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide,
    }))), 'mist', -5);
    sea.frustumCulled = false;
  }

  // ---- ridges
  if (clear > 0.02) {
    const list = (RIDGES_OF[quality] ?? RIDGES_OF.medium).map((i) => RIDGES[i]);
    const ridges = add(new THREE.Mesh(keep(ridgeGeometry(list, cx, cz, low - 130, open)), keep(new THREE.ShaderMaterial({
      vertexShader: RIDGE_VERT, fragmentShader: RIDGE_FRAG,
      uniforms: {
        ...air, uForest: { value: keep(forestTexture()) }, uAirReach: { value: far * 3.8 },
        uSky: { value: (mood.skyLight?.clone() ?? new THREE.Color(1, 1, 1)).multiplyScalar(1.5 / Math.PI) },
      },
      transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide,
    }))), 'ridges', -4);
    ridges.userData.ridges = list.length;
    ridges.frustumCulled = false;
  }

  // ---- farmhouses down in the valley, far from every road part
  const items = [];
  {
    const proj = { dist: 0, lateral: 0, index: 0, offRoad: false }, want = quality === 'low' ? 14 : 28;
    for (let tries = 0; tries < 9000 && items.length < want; tries++) {
      // Hamlets: most houses stand near another one.
      const near = items.length && rnd() < 0.75 ? items[Math.floor(rnd() * items.length)] : null;
      const a = near ? rnd() * Math.PI * 2 : open + (rnd() - 0.5) * 2.4, d = near ? 13 + rnd() * 26 : 110 + rnd() * 420;
      const x = (near?.x ?? last.x) + Math.cos(a) * d, z = (near?.z ?? last.z) + Math.sin(a) * d;
      track.project(x, z, undefined, proj);
      if (Math.abs(proj.lateral) < 95 || items.some((h) => Math.hypot(h.x - x, h.z - z) < 12)) continue;
      const y = terrain.heightAt(x, z), gx = terrain.heightAt(x + 5, z) - y, gz = terrain.heightAt(x, z + 5) - y;
      if (y > low + 14 || Math.hypot(gx, gz) > 1.9) continue;
      // The long side along the slope.
      items.push({ x, y, z, yaw: Math.atan2(-gz, gx) + (rnd() - 0.5) * 0.5, s: 0.8 + rnd() * 0.35 });
    }
    if (items.length) {
      const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
      const build = (geo, mat, name) => {
        const mesh = add(new THREE.InstancedMesh(keep(geo), keep(mat), items.length), name, 0);
        items.forEach((h, i) => mesh.setMatrixAt(i, m4.compose(p.set(h.x, h.y, h.z), q.setFromAxisAngle(up, h.yaw), s.setScalar(h.s))));
        mesh.computeBoundingSphere();
        return mesh;
      };
      build(houseGeometry(), matteMaterial({ vertexColors: true }), 'houses');
      if (mood.headlights) {
        const pane = (x, z) => new THREE.PlaneGeometry(1, 0.8).rotateY(Math.sign(x) * Math.PI / 2).translate(x, 1.2, z);
        const lights = build(merge([pane(2.93, -2.2), pane(2.93, 1.4), pane(-2.93, 0.2), pane(-2.93, 2.6)]), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 1.5, 0.6) }), 'windows');
        const dark = new THREE.Color(0.02, 0.02, 0.025), lit = new THREE.Color();
        items.forEach((_, i) => lights.setColorAt(i, rnd() < 0.7 ? lit.setScalar(0.6 + rnd() * 0.5) : dark));
      }
    }
  }

  // ---- lights of more hamlets farther out, glowing through the mist
  if (mood.headlights && clear > 0.02) {
    const pos = [], col = [], n = quality === 'low' ? 70 : (quality === 'high' || quality === 'ultra') ? 240 : 160;
    let hx = 0, hz = 0;
    for (let i = 0; i < n; i++) {
      if (i % 9 === 0) { const d = 260 + rnd() * 850, a = open + (rnd() - 0.5) * 1.9; hx = last.x + Math.cos(a) * d; hz = last.z + Math.sin(a) * d; }
      const r = 6 + 70 * rnd() ** 1.6, a = rnd() * Math.PI * 2, x = hx + Math.cos(a) * r, z = hz + Math.sin(a) * r, k = (0.3 + rnd() ** 2 * 0.7) * clear * (mood.sky?.stars ? 1 : 0.55);
      pos.push(x, terrain.heightAt(x, z) + 4, z);
      // Mostly warm lamps, a few cool ones.
      col.push(...(rnd() < 0.85 ? [1.5 * k, 0.72 * k, 0.22 * k] : [0.7 * k, 0.85 * k, 1.0 * k]));
    }
    const g = keep(new THREE.BufferGeometry());
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    add(new THREE.Points(g, keep(new THREE.PointsMaterial({
      size: 2.2, sizeAttenuation: false, vertexColors: true, fog: false, transparent: true, depthWrite: false,
      // Additive, but alpha stays: the reflection pass reads it as a mirror (js/fx/ssr.js).
      blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    }))), 'valleyLights', -3);
  }

  scene.add(group);
  return {
    houses: items.length,
    update(dt, focus) {
      time.value += dt;
      if (!focus) return;
      // The mist lies well below the car and sinks with it, slower than the road: it never reaches the wheels.
      level.value = low - 60 + 0.7 * Math.max(0, focus.y - low);
      if (sea) sea.position.set(focus.x, level.value + MIST_WAVE, focus.z);
    },
    dispose() {
      scene.remove(group);
      group.traverse((o) => { if (o.isInstancedMesh) o.dispose(); });
      for (const t of trash) t.dispose();
    },
  };
}
