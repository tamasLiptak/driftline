// Soft lit particles: tire smoke, wet spray and dust. One instanced draw call, depth sorted.
import * as THREE from 'three';
import { fbm2, smooth, clamp01, seeded } from '../world/noise.js';

export const MAX_PARTICLES = 1500;
const BUCKETS = 1024;       // depth buckets for the back-to-front order
const SORT_RANGE = 140;     // m; everything farther shares the last bucket
/** Share of the opacity kept right in front of the car: thick smoke, thin spray, dust. */
const COVER = [0.05, 0.8, 0.7];
/** Depth in m at which a puff in front of the lens is fully visible. */
const LENS = [3.4, 2.2, 2.4];
const HIDDEN = 65535;       // bucket of puffs that are not drawn
const TILES = 2;            // 2 × 2 puff shapes in the atlas

/** Puff atlas: RG = thickness gradient (fake normal), B = fine structure, A = density. */
function puffTexture(size = 512) {
  const cell = size / TILES, data = new Uint8Array(size * size * 4), dens = new Float32Array(cell * cell);
  const at = (a, b) => dens[Math.min(cell - 1, Math.max(0, b)) * cell + Math.min(cell - 1, Math.max(0, a))];
  for (let ty = 0; ty < TILES; ty++) {
    for (let tx = 0; tx < TILES; tx++) {
      const seed = 100 + ty * 10 + tx;
      for (let y = 0; y < cell; y++) {
        for (let x = 0; x < cell; x++) {
          const u = (x + 0.5) / cell * 2 - 1, v = (y + 0.5) / cell * 2 - 1;
          const warp = fbm2(u * 2.2 + 9, v * 2.2 + 9, 4, 0, seed) - 0.5;
          const r = Math.hypot(u, v) * (1 + warp * 0.9);
          const n = fbm2(u * 2.1 + 5, v * 2.1 + 5, 4, 0, seed + 3, 0.42);
          const edge = 1 - smooth(0.78, 0.98, Math.hypot(u, v));
          dens[y * cell + x] = (1 - smooth(0.05, 0.95, r)) * smooth(0.12, 0.86, n) * 1.3 * edge;
        }
      }
      for (let y = 0; y < cell; y++) {
        for (let x = 0; x < cell; x++) {
          const s = 7;
          const gx = (at(x - s, y) - at(x + s, y)) * 1.5, gy = (at(x, y - s) - at(x, y + s)) * 1.5;
          const u = (x + 0.5) / cell * 2 - 1, v = (y + 0.5) / cell * 2 - 1;
          const i = ((ty * cell + y) * size + tx * cell + x) * 4;
          data[i] = clamp01((gx + u * 0.6) * 0.5 + 0.5) * 255;
          data[i + 1] = clamp01((gy + v * 0.6) * 0.5 + 0.5) * 255;
          data[i + 2] = clamp01(fbm2(u * 3 + 3, v * 3 + 3, 3, 0, seed + 8)) * 255;
          data[i + 3] = clamp01(dens[y * cell + x] * 1.15) * 255;
        }
      }
    }
  }
  const t = new THREE.DataTexture(data, size, size);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

const VERT = /* glsl */`
  attribute vec4 iPos;    // centre, size
  attribute vec4 iLook;   // rotation, alpha, tile, ground height
  attribute vec3 iColor;
  uniform vec3 uSunDir;
  uniform vec3 uSun;
  uniform vec3 uSky;
  varying vec2 vUv;
  varying vec3 vShade;    // display colour on the shadow side
  varying vec3 vLit;      // display colour on the sun side
  varying vec3 vLight;    // sun direction in the rotated quad frame
  varying float vAlpha;
  varying float vHeight;  // m above the ground
  varying float vSize;
  #include <fog_pars_vertex>
  // Puffs overlap dozens of times, so tone mapping runs per corner instead of per pixel.
  #include <tonemapping_pars_fragment>
  #include <colorspace_pars_fragment>
  vec3 display(vec3 c) { return sRGBTransferOETF(vec4(ACESFilmicToneMapping(c), 1.0)).rgb; }
  void main() {
    float c = cos(iLook.x), s = sin(iLook.x);
    vec2 q = position.xy;
    vec2 r = vec2(c * q.x - s * q.y, s * q.x + c * q.y);
    vec4 mvPosition = viewMatrix * vec4(iPos.xyz, 1.0);
    mvPosition.xy += r * iPos.w;
    gl_Position = projectionMatrix * mvPosition;
    // World height of this corner, from the camera's right and up axes.
    vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
    vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    vHeight = iPos.y + (right.y * r.x + up.y * r.y) * iPos.w - iLook.w;
    vSize = iPos.w;
    vec3 l = (viewMatrix * vec4(uSunDir, 0.0)).xyz;
    vLight = vec3(c * l.x + s * l.y, -s * l.x + c * l.y, l.z);
    float tile = iLook.z;
    vUv = (q + 0.5 + vec2(mod(tile, 2.0), floor(tile * 0.5))) * 0.5;
    vec3 sky = uSky * (0.55 + 0.45 * smoothstep(0.0, 2.2, vHeight));
    vShade = display(iColor * 0.9 * sky);
    vLit = display(iColor * 0.9 * (uSun + sky));
    vAlpha = iLook.y;
    #include <fog_vertex>
  }
`;

const FRAG = /* glsl */`
  uniform sampler2D uTex;
  varying vec2 vUv;
  varying vec3 vShade;
  varying vec3 vLit;
  varying vec3 vLight;
  varying float vAlpha;
  varying float vHeight;
  varying float vSize;
  #include <fog_pars_fragment>
  void main() {
    vec4 t = texture2D(uTex, vUv);
    // Soft contact with the ground instead of a hard cut.
    float a = t.a * vAlpha * smoothstep(-0.02, 0.10 + vSize * 0.16, vHeight);
    if (a < 0.004) discard;
    vec3 n = vec3(t.rg * 2.0 - 1.0, 0.0);
    n.z = sqrt(max(0.05, 1.0 - dot(n.xy, n.xy)));
    float wrap = clamp(dot(n, vLight) * 0.65 + 0.38, 0.0, 1.0);
    // The root follows the tone curve between the two end colours.
    gl_FragColor = vec4(mix(vShade, vLit, sqrt(wrap)) * (0.94 + 0.10 * t.b), a);
    #include <fog_fragment>
    gl_FragColor.rgb *= gl_FragColor.a;
  }
`;

/** Octagon around the round puff: a sixth less area to shade than a quad. */
const CORNERS = Array.from({ length: 8 }, (_, i) => {
  const a = (i + 0.5) * Math.PI / 4, r = 0.49 / Math.cos(Math.PI / 8);
  return [Math.cos(a) * r, Math.sin(a) * r, 0];
}).flat();

export const SMOKE = 0, SPRAY = 1, DUST = 2;
/** Per kind: start and end size (m), life range (s), rise speed, drag, growth rate, fade-in (s), fall acceleration. */
const KINDS = [
  { s0: 0.55, s1: 3.9, life0: 2.1, life1: 3.9, rise: 0.55, drag: 1.9, grow: 1.15, fadeIn: 0.10, gravity: 0 },
  { s0: 0.35, s1: 2.0, life0: 0.55, life1: 1.05, rise: 0.2, drag: 2.4, grow: 2.4, fadeIn: 0.05, gravity: 2.6 },
  { s0: 0.5, s1: 3.1, life0: 1.2, life1: 2.6, rise: 0.35, drag: 2.2, grow: 1.4, fadeIn: 0.08, gravity: 0.25 },
];

/** Create the particle system and add it to the scene. */
export function createSmoke(scene) {
  const N = MAX_PARTICLES;
  const f = () => new Float32Array(N);
  const px = f(), py = f(), pz = f(), vx = f(), vy = f(), vz = f();
  const age = f(), life = f(), scale = f(), rot = f(), spin = f(), alpha = f(), ground = f();
  const cr = f(), cg = f(), cb = f();
  const kind = new Uint8Array(N), tile = new Uint8Array(N);
  let count = 0;
  const rnd = seeded(77);

  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(CORNERS, 3));
  geo.setIndex([0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 5, 0, 5, 6, 0, 6, 7]);
  const inst = (n) => new THREE.InstancedBufferAttribute(new Float32Array(N * n), n).setUsage(THREE.DynamicDrawUsage);
  const iPos = inst(4), iLook = inst(4), iColor = inst(3);
  const dynamic = [iPos, iLook, iColor];
  geo.setAttribute('iPos', iPos);
  geo.setAttribute('iLook', iLook);
  geo.setAttribute('iColor', iColor);
  geo.instanceCount = 0;

  const tex = puffTexture();
  const mat = new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      uTex: { value: null },
      uSunDir: { value: new THREE.Vector3(0.4, 0.8, 0.4).normalize() },
      uSun: { value: new THREE.Color(0.9, 0.86, 0.8) },
      uSky: { value: new THREE.Color(0.5, 0.54, 0.6) },
    }]),
    transparent: true, depthWrite: false, fog: true,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  });
  mat.uniforms.uTex.value = tex;
  /** Take light and sky colour from the current world; the world can change after the smoke is built. */
  function retone() {
    const tone = scene.userData.tone;
    if (!tone) return;
    mat.uniforms.uSunDir.value.copy(tone.sunDir);
    mat.uniforms.uSun.value.copy(tone.sun);
    mat.uniforms.uSky.value.copy(tone.sky);
  }
  retone();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 20;
  mesh.visible = false;
  scene.add(mesh);

  const size = f(), shownAlpha = f();
  const bucket = new Uint16Array(N), start = new Uint32Array(BUCKETS + 1), order = new Uint16Array(N);

  function copy(to, from) {
    px[to] = px[from]; py[to] = py[from]; pz[to] = pz[from];
    vx[to] = vx[from]; vy[to] = vy[from]; vz[to] = vz[from];
    age[to] = age[from]; life[to] = life[from]; scale[to] = scale[from];
    rot[to] = rot[from]; spin[to] = spin[from]; alpha[to] = alpha[from]; ground[to] = ground[from];
    cr[to] = cr[from]; cg[to] = cg[from]; cb[to] = cb[from];
    kind[to] = kind[from]; tile[to] = tile[from];
  }

  return {
    get count() { return count; },
    /** 0..1 share of the pool in use; emitters slow down when it fills up instead of popping old puffs. */
    get fill() { return count / N; },

    /** Add one particle. Silently skipped when the pool is full. */
    emit(type, x, y, z, ux, uy, uz, big, opacity, r, g, b, groundY) {
      if (count >= N) return;
      const k = KINDS[type], i = count++;
      px[i] = x; py[i] = y; pz[i] = z;
      vx[i] = ux; vy[i] = uy; vz[i] = uz;
      age[i] = 0;
      life[i] = k.life0 + (k.life1 - k.life0) * rnd();
      scale[i] = big * (0.8 + 0.4 * rnd());
      rot[i] = rnd() * 6.283;
      spin[i] = (rnd() - 0.5) * 0.9;
      alpha[i] = opacity;
      ground[i] = groundY;
      cr[i] = r; cg[i] = g; cb[i] = b;
      kind[i] = type;
      tile[i] = (rnd() * 4) | 0;
    },

    /**
     * Move all particles and write the visible ones back to front for `camera`.
     * `focus` is the car position: puffs that would cover the car are faded and skipped,
     * which keeps the car readable and saves the most expensive pixels.
     */
    update(dt, camera, focus) {
      for (let i = 0; i < count; i++) {
        age[i] += dt;
        if (age[i] >= life[i]) { count--; if (i < count) copy(i, count); i--; continue; }
        const k = KINDS[kind[i]], d = Math.exp(-k.drag * dt);
        vx[i] = 0.35 + (vx[i] - 0.35) * d;       // light wind
        vz[i] = -0.2 + (vz[i] + 0.2) * d;
        vy[i] = k.rise + (vy[i] - k.rise) * d - k.gravity * dt;
        px[i] += vx[i] * dt; py[i] += vy[i] * dt; pz[i] += vz[i] * dt;
        if (py[i] < ground[i] + 0.08) { py[i] = ground[i] + 0.08; if (vy[i] < 0) vy[i] = 0; }
        rot[i] += spin[i] * dt * Math.exp(-age[i]);
      }
      if (!count) { geo.instanceCount = 0; mesh.visible = false; return; }

      // Counting sort by view depth, far to near.
      const e = camera.matrixWorld.elements, cx = e[12], cy = e[13], cz = e[14], fx = -e[8], fy = -e[9], fz = -e[10];
      const carX = focus.x - cx, carY = focus.y - cy, carZ = focus.z - cz;
      const carDepth = Math.max(0.5, carX * fx + carY * fy + carZ * fz);
      let shown = 0;
      start.fill(0);
      for (let i = 0; i < count; i++) {
        const x = px[i] - cx, y = py[i] - cy, z = pz[i] - cz;
        const depth = x * fx + y * fy + z * fz, k = KINDS[kind[i]], t = age[i] / life[i];
        const s = size[i] = scale[i] * (k.s0 + (k.s1 - k.s0) * (1 - Math.exp(-k.grow * age[i])));
        let a = 0;
        if (depth > 0.3) {
          // Long soft tail that reaches 0 with zero slope, and nothing right in front of the lens.
          a = alpha[i] * (1 - t) * (1 - t) * (1 + 1.1 * t) * Math.min(1, age[i] / k.fadeIn) * smooth(0.5, LENS[kind[i]], depth - s * 0.2);
          const front = 1 - smooth(carDepth - 1.2, carDepth + 2.6, depth);
          if (front > 0) {
            // Distance from the line of sight to the car, compared with the car's size at that depth.
            const q = depth / carDepth, off = Math.hypot(x - carX * q, (y - carY * q) * 1.5, z - carZ * q);
            const beside = smooth(1.2 * q + s * 0.12, 3.2 * q + s * 0.45, off);
            const least = COVER[kind[i]];
            a *= 1 - front * (1 - least) * (1 - 0.65 * beside);
          }
        }
        // Nearly transparent puffs cost as much as dense ones: let the tail run out early, without a step.
        a = (a - 0.02) * 1.06;
        shownAlpha[i] = a;
        if (a < 0.004) { bucket[i] = HIDDEN; continue; }
        shown++;
        const b = BUCKETS - 1 - Math.max(0, Math.min(BUCKETS - 1, (depth / SORT_RANGE * BUCKETS) | 0));
        bucket[i] = b;
        start[b + 1]++;
      }
      for (let b = 0; b < BUCKETS; b++) start[b + 1] += start[b];
      for (let i = 0; i < count; i++) if (bucket[i] !== HIDDEN) order[start[bucket[i]]++] = i;
      geo.instanceCount = shown;
      mesh.visible = shown > 0;

      const P = iPos.array, L = iLook.array, C = iColor.array;
      for (let o = 0; o < shown; o++) {
        const i = order[o], a = o * 4, c = o * 3;
        P[a] = px[i]; P[a + 1] = py[i] + size[i] * 0.22; P[a + 2] = pz[i]; P[a + 3] = size[i];
        L[a] = rot[i]; L[a + 1] = shownAlpha[i]; L[a + 2] = tile[i]; L[a + 3] = ground[i];
        C[c] = cr[i]; C[c + 1] = cg[i]; C[c + 2] = cb[i];
      }
      for (const at of dynamic) {
        at.clearUpdateRanges();
        at.addUpdateRange(0, shown * at.itemSize);
        at.needsUpdate = true;
      }
    },

    /** Drop all puffs and pick up the current world's light (call after a track switch). */
    clear() { count = 0; geo.instanceCount = 0; mesh.visible = false; retone(); },
    dispose() { mesh.removeFromParent(); geo.dispose(); mat.dispose(); tex.dispose(); },
  };
}
