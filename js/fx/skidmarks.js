// Skid strips: one joined ribbon per wheel in a shared ring buffer, faded in the shader.
import * as THREE from 'three';

const CAP = 7000;          // quads
const LIFE = 75;           // s until a mark is gone
const STEP = 0.22;         // m between joints
const LIFT = 0.016;

const VERT = /* glsl */`
  attribute vec4 aMark;   // birth time, alpha, across 0..1, along in metres
  attribute float aDirt;  // 0 = rubber, 1 = torn-up soil
  uniform float uTime;
  varying float vA;
  varying float vDirt;
  varying float vQ;
  #include <fog_pars_vertex>
  void main() {
    float t = clamp((uTime - aMark.x) / ${LIFE.toFixed(1)}, 0.0, 1.0);
    vA = aMark.y * (1.0 - t * t);
    vDirt = aDirt;
    vQ = aMark.z;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;
const FRAG = /* glsl */`
  varying float vA;
  varying float vDirt;
  varying float vQ;
  #include <fog_pars_fragment>
  float h(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
  void main() {
    float edge = smoothstep(0.0, 0.16, min(vQ, 1.0 - vQ));
    // Tread streaks along the strip.
    float k = vQ * 9.0, s = mix(h(floor(k)), h(floor(k) + 1.0), smoothstep(0.2, 0.8, fract(k)));
    float a = vA * edge * (0.70 + 0.30 * s);
    if (a < 0.004) discard;
    gl_FragColor = vec4(mix(vec3(0.012, 0.012, 0.013), vec3(0.085, 0.06, 0.035), vDirt), a);
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`;

/** Create the skid mark renderer. Strips are addressed by wheel number. */
export function createSkidmarks(scene, wheels = 4) {
  const pos = new Float32Array(CAP * 12), mark = new Float32Array(CAP * 16), dirt = new Float32Array(CAP * 4);
  const index = new Uint32Array(CAP * 6);
  for (let q = 0; q < CAP; q++) {
    const v = q * 4, i = q * 6;
    index[i] = v; index[i + 1] = v + 2; index[i + 2] = v + 1;
    index[i + 3] = v + 1; index[i + 4] = v + 2; index[i + 5] = v + 3;
  }
  const geo = new THREE.BufferGeometry();
  const attr = (a, n) => new THREE.BufferAttribute(a, n).setUsage(THREE.DynamicDrawUsage);
  const aPos = attr(pos, 3), aMark = attr(mark, 4), aDirt = attr(dirt, 1);
  const dynamic = [aPos, aMark, aDirt];
  geo.setAttribute('position', aPos);
  geo.setAttribute('aMark', aMark);
  geo.setAttribute('aDirt', aDirt);
  geo.setIndex(new THREE.BufferAttribute(index, 1));
  geo.setDrawRange(0, 0);
  const mat = new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uTime: { value: 0 } }]),
    transparent: true, depthWrite: false, fog: true, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  scene.add(mesh);

  let cursor = 0, used = 0, time = 0, lo = Infinity, hi = -1, dirty = false, uploading = false;
  const strips = Array.from({ length: wheels }, () => ({
    on: false, quad: -1, born: 0, x: 0, y: 0, z: 0, lx: 0, ly: 0, lz: 0, rx: 0, ry: 0, rz: 0, a: 0, along: 0,
  }));

  function vert(v, x, y, z, t, a, across, along, soil) {
    pos[v * 3] = x; pos[v * 3 + 1] = y; pos[v * 3 + 2] = z;
    mark[v * 4] = t; mark[v * 4 + 1] = a; mark[v * 4 + 2] = across; mark[v * 4 + 3] = along;
    dirt[v] = soil;
  }
  function touch(q) {
    // Three.js empties the range list on upload. Until then the range only grows, because several
    // updates can happen between two rendered frames and none of their quads may get lost.
    if (uploading && !aPos.updateRanges.length) { lo = Infinity; hi = -1; uploading = false; }
    if (q < lo) lo = q;
    if (q > hi) hi = q;
    dirty = true;
  }
  /** Let the last quad of a strip run out to nothing. */
  function end(s) {
    if (s.on && s.quad >= 0) {
      mark[(s.quad * 4 + 2) * 4 + 1] = 0;
      mark[(s.quad * 4 + 3) * 4 + 1] = 0;
      touch(s.quad);
    }
    s.on = false;
    s.quad = -1;
  }

  return {
    /**
     * Extend wheel `w`'s strip to a contact point, or end it when alpha is 0.
     * (nx, ny, nz) is the ground normal, width in m. Jumps longer than `maxGap` start a new strip.
     */
    mark(w, x, y, z, nx, ny, nz, width, alpha, soil, maxGap) {
      const s = strips[w];
      if (alpha <= 0.01) { end(s); return; }
      x += nx * LIFT; y += ny * LIFT; z += nz * LIFT;
      const dx = x - s.x, dy = y - s.y, dz = z - s.z, d = Math.hypot(dx, dy, dz);
      if (s.on && d > maxGap) end(s);
      if (!s.on) { s.on = true; s.x = x; s.y = y; s.z = z; s.a = 0; s.born = time; return; }
      if (d < STEP) return;
      // Across = normal × direction.
      let ax = ny * dz - nz * dy, ay = nz * dx - nx * dz, az = nx * dy - ny * dx;
      const h = width * 0.5 / (Math.hypot(ax, ay, az) || 1);
      ax *= h; ay *= h; az *= h;
      if (s.quad < 0) { s.lx = s.x + ax; s.ly = s.y + ay; s.lz = s.z + az; s.rx = s.x - ax; s.ry = s.y - ay; s.rz = s.z - az; }
      const q = cursor, v = q * 4;
      cursor = (cursor + 1) % CAP;
      used = Math.min(CAP, used + 1);
      vert(v, s.lx, s.ly, s.lz, s.born, s.a, 0, s.along, soil);
      vert(v + 1, s.rx, s.ry, s.rz, s.born, s.a, 1, s.along, soil);
      s.along += d;
      s.lx = x + ax; s.ly = y + ay; s.lz = z + az; s.rx = x - ax; s.ry = y - ay; s.rz = z - az;
      s.a = alpha; s.born = time;
      vert(v + 2, s.lx, s.ly, s.lz, time, alpha, 0, s.along, soil);
      vert(v + 3, s.rx, s.ry, s.rz, time, alpha, 1, s.along, soil);
      s.x = x; s.y = y; s.z = z; s.quad = q;
      touch(q);
    },

    /** Advance fading and upload what changed. */
    update(dt) {
      time += dt;
      mat.uniforms.uTime.value = time;
      if (!dirty) return;
      for (const a of dynamic) {
        a.clearUpdateRanges();
        a.addUpdateRange(lo * 4 * a.itemSize, (hi - lo + 1) * 4 * a.itemSize);
        a.needsUpdate = true;
      }
      geo.setDrawRange(0, used * 6);
      dirty = false;
      uploading = true;
    },

    clear() {
      cursor = used = 0;
      lo = Infinity; hi = -1;
      dirty = uploading = false;
      geo.setDrawRange(0, 0);
      for (const s of strips) { s.on = false; s.quad = -1; }
    },
    dispose() { mesh.removeFromParent(); geo.dispose(); mat.dispose(); },
  };
}
