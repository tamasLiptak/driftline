// Tire marks: one joined ribbon per wheel in a shared ring buffer, faded in the shader. A mark only takes light away
// from the road under it, so it is lit like the road at noon, at dusk and in the headlights, without lights of its own.
import * as THREE from 'three';
import { asphaltTextures } from '../world/textures.js';
import { PHOTOS } from '../world/photos.js';
import { smooth } from '../world/noise.js';

/** Quads in the ring. */
export const CAP = 7000;
const LIFE = 75, WAKE = 5;          // s until a mark, until a trail in the water film is gone
const STEP = 0.22, LONG_STEP = 0.4; // m between joints, slow and from FAST m/s on
const FAST = 16;
const SWELL = 0.7;                  // m in which the ink follows the tire
const LIFT = 0.014;
const OLD = 500;                    // the oldest quads of a full ring thin out before they are overwritten

/** What a wheel leaves behind. */
export const KIND = Object.freeze({ rubber: 0, soil: 1, water: 2 });
/** @param {string} surface of track.surfaceAt */
export const kindOf = (surface) => (surface === 'asphalt' || surface === 'curb' || surface === 'damp' ? KIND.rubber
  : surface === 'wet' || surface === 'puddle' ? KIND.water : KIND.soil);

/**
 * Strength 0..1 of the mark under a wheel.
 * @param {string} surface
 * @param {number} slip 0..1 of the wheel (CarState)
 * @param {number} load share of a quarter of the car's weight, 0 in the air
 * @param {number} speed of the car, m/s
 */
export function inkOf(surface, slip, load, speed) {
  if (load <= 0 || speed <= 0.8) return 0;
  const kind = kindOf(surface);
  if (kind === KIND.water) return 0.75 * smooth(3, 12, speed);
  if (kind === KIND.soil) return 0.4 + 0.35 * smooth(0.1, 0.9, slip);
  const s = smooth(0.04, 0.8, slip);
  return Math.pow(s, 1.25) * Math.min(1, 0.3 + 0.6 * load) * (surface === 'damp' ? 0.4 : 1);
}

const VERT = /* glsl */`
  attribute vec4 aMark;   // birth time, ink, across 0..1, along in metres
  attribute float aKind;  // KIND
  uniform float uTime, uHead;
  varying vec4 vMark;     // ink, across, along, kind
  varying vec2 vGround;
  #include <fog_pars_vertex>
  void main() {
    float t = clamp((uTime - aMark.x) / (aKind > 1.5 ? ${WAKE.toFixed(1)} : ${LIFE.toFixed(1)}), 0.0, 1.0);
    float age = mod(uHead - 1.0 - float(gl_VertexID / 4), ${CAP.toFixed(1)});
    vMark = vec4(aMark.y * (1.0 - t * t) * (1.0 - smoothstep(${(CAP - OLD).toFixed(1)}, ${CAP.toFixed(1)}, age)), aMark.zw, aKind);
    vGround = position.xz;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;
const FRAG = /* glsl */`
  uniform sampler2D tRoad;
  varying vec4 vMark;
  varying vec2 vGround;
  #include <fog_pars_fragment>
  float h(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
  void main() {
    float across = vMark.y, soil = step(0.5, vMark.w) * step(vMark.w, 1.5), water = step(1.5, vMark.w);
    float edge = smoothstep(0.0, mix(0.2, 0.42, water), min(across, 1.0 - across));
    // Tread streaks along the strip; they wander a little and thin out where they get smaller than a pixel.
    float k = across * 9.0 + 0.25 * sin(vMark.z * 0.9), s = mix(h(floor(k)), h(floor(k) + 1.0), smoothstep(0.2, 0.8, fract(k)));
    s = mix(s, 0.5, smoothstep(0.4, 1.2, fwidth(k)));
    float ink = vMark.x * edge * (0.55 + 0.9 * s * (1.0 - water));
    if (ink < 0.004) discard;
    // Rubber sits on the stone tops first and fills the grain only under a hard slide. Far away the grain has averaged out.
    vec2 uv = vGround * ${(1 / PHOTOS.asphalt.size[0]).toFixed(5)}, px = fwidth(uv) * 1024.0;
    float top = clamp(0.5 + (texture2D(tRoad, uv).g - 0.225) * 6.0, 0.0, 1.0);
    float worn = smoothstep(0.0, 0.55, top + ink * 1.4 - 1.0);
    float cover = mix(mix(worn, ink, smoothstep(1.0, 4.0, max(px.x, px.y))), ink, max(soil, water));
    float a = cover * (0.55 - 0.1 * soil - 0.3 * water);
    // Black, with the air in front of it: over the road this is the road with less light, and no dark band in the fog.
    gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
    #include <fog_fragment>
    gl_FragColor = vec4(gl_FragColor.rgb * a, a);
  }
`;

/** Create the mark renderer. Strips are addressed by wheel number. */
export function createSkidmarks(scene, wheels = 4) {
  const pos = new Float32Array(CAP * 12), mark = new Float32Array(CAP * 16), kinds = new Float32Array(CAP * 4);
  const index = new Uint32Array(CAP * 6);
  for (let q = 0; q < CAP; q++) {
    const v = q * 4, i = q * 6;
    index[i] = v; index[i + 1] = v + 2; index[i + 2] = v + 1;
    index[i + 3] = v + 1; index[i + 4] = v + 2; index[i + 5] = v + 3;
  }
  const geo = new THREE.BufferGeometry();
  const attr = (a, n) => new THREE.BufferAttribute(a, n).setUsage(THREE.DynamicDrawUsage);
  const aPos = attr(pos, 3), aMark = attr(mark, 4), aKind = attr(kinds, 1);
  const dynamic = [aPos, aMark, aKind];
  geo.setAttribute('position', aPos);
  geo.setAttribute('aMark', aMark);
  geo.setAttribute('aKind', aKind);
  geo.setIndex(new THREE.BufferAttribute(index, 1));
  geo.setDrawRange(0, 0);
  const mat = new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uTime: { value: 0 }, uHead: { value: 0 }, tRoad: { value: null } }]),
    transparent: true, premultipliedAlpha: true, depthWrite: false, fog: true, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6,
  });
  mat.uniforms.tRoad.value = asphaltTextures().map; // shared by the page, not freed here
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  scene.add(mesh);

  // Quads are counted without end; their place in the ring is the count modulo CAP. lo..hi are the counts to upload.
  let written = 0, time = 0, lo = Infinity, hi = -1, dirty = false, uploading = false;
  const strips = Array.from({ length: wheels }, () => ({
    on: false, quad: -1, kind: 0, born: 0, x: 0, y: 0, z: 0, lx: 0, ly: 0, lz: 0, rx: 0, ry: 0, rz: 0, a: 0, along: 0, fast: 0,
  }));

  function vert(v, x, y, z, t, a, across, along, kind) {
    pos[v * 3] = x; pos[v * 3 + 1] = y; pos[v * 3 + 2] = z;
    mark[v * 4] = t; mark[v * 4 + 1] = a; mark[v * 4 + 2] = across; mark[v * 4 + 3] = along;
    kinds[v] = kind;
  }
  function touch(q) {
    // Three.js empties the range list on upload. Until then the range only grows, because several
    // updates can happen between two rendered frames and none of their quads may get lost.
    if (uploading && !aPos.updateRanges.length) { lo = Infinity; hi = -1; uploading = false; }
    if (q < lo) lo = q;
    if (q > hi) hi = q;
    dirty = true;
  }
  /** Let the last quad of a strip run out to nothing, unless the ring has used it again. */
  function end(s) {
    if (s.on && s.quad >= 0 && s.quad >= written - CAP) {
      const v = (s.quad % CAP) * 4;
      mark[(v + 2) * 4 + 1] = 0;
      mark[(v + 3) * 4 + 1] = 0;
      touch(s.quad);
    }
    s.on = false;
    s.quad = -1;
  }
  function range(from, count) { for (const a of dynamic) a.addUpdateRange(from * 4 * a.itemSize, count * 4 * a.itemSize); }

  return {
    /** Quads written since the start or the last clear(). */
    get written() { return written; },

    /**
     * Extend wheel `w`'s strip to a contact point. Without ink the strip thins out within a few steps and ends.
     * (nx, ny, nz) is the ground normal, width in m. Jumps longer than `maxGap` and another `kind` of ground start a new strip.
     */
    mark(w, x, y, z, nx, ny, nz, width, ink, kind, maxGap) {
      const s = strips[w];
      if (ink <= 0.01) {
        if (!s.on || s.a < 0.03) { end(s); return; }
        ink = 0;
      }
      x += nx * LIFT; y += ny * LIFT; z += nz * LIFT;
      const dx = x - s.x, dy = y - s.y, dz = z - s.z, d = Math.hypot(dx, dy, dz);
      if (s.on && (d > maxGap || kind !== s.kind)) end(s);
      if (!s.on) {
        if (ink > 0) { s.on = true; s.kind = kind; s.x = x; s.y = y; s.z = z; s.a = 0; s.along = 0; s.born = time; s.fast = 0; }
        return;
      }
      if (d < STEP + (LONG_STEP - STEP) * s.fast) return;
      // Fast wheels run nearly straight over a joint: longer quads keep a long drift in the ring.
      s.fast = Math.min(1, d / Math.max(1e-3, time - s.born) / FAST);
      // Across = normal × direction.
      let ax = ny * dz - nz * dy, ay = nz * dx - nx * dz, az = nx * dy - ny * dx;
      const h = width * 0.5 / (Math.hypot(ax, ay, az) || 1);
      ax *= h; ay *= h; az *= h;
      if (s.quad < 0) { s.lx = s.x + ax; s.ly = s.y + ay; s.lz = s.z + az; s.rx = s.x - ax; s.ry = s.y - ay; s.rz = s.z - az; }
      const v = (written % CAP) * 4;
      vert(v, s.lx, s.ly, s.lz, s.born, s.a, 0, s.along, kind);
      vert(v + 1, s.rx, s.ry, s.rz, s.born, s.a, 1, s.along, kind);
      s.along += d;
      s.lx = x + ax; s.ly = y + ay; s.lz = z + az; s.rx = x - ax; s.ry = y - ay; s.rz = z - az;
      s.a += (ink - s.a) * (1 - Math.exp(-d / SWELL)); s.born = time;
      vert(v + 2, s.lx, s.ly, s.lz, time, s.a, 0, s.along, kind);
      vert(v + 3, s.rx, s.ry, s.rz, time, s.a, 1, s.along, kind);
      s.x = x; s.y = y; s.z = z; s.quad = written;
      touch(written++);
    },

    /** The wheel left the ground: its strip ends here. */
    lift(w) { end(strips[w]); },

    /** Advance fading and upload what changed. */
    update(dt) {
      time += dt;
      mat.uniforms.uTime.value = time;
      if (!dirty) return;
      mat.uniforms.uHead.value = written % CAP;
      for (const a of dynamic) { a.clearUpdateRanges(); a.needsUpdate = true; }
      const from = lo % CAP, count = hi - lo + 1;
      if (count >= CAP) range(0, CAP);
      else if (from + count <= CAP) range(from, count);
      else { range(from, CAP - from); range(0, from + count - CAP); }
      geo.setDrawRange(0, Math.min(CAP, written) * 6);
      dirty = false;
      uploading = true;
    },

    clear() {
      written = 0;
      lo = Infinity; hi = -1;
      dirty = uploading = false;
      geo.setDrawRange(0, 0);
      for (const s of strips) { s.on = false; s.quad = -1; }
    },
    dispose() { mesh.removeFromParent(); geo.dispose(); mat.dispose(); },
  };
}
