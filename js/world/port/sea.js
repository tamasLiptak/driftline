// The harbour basin: water with real waves (higher in wind), the lights of the city and the lamps as long streaks on it, the skyline
// with a lit bridge on the far shore, the lighthouse with its turning beam, and breakers over the quay wall in a storm.
import * as THREE from 'three';
import '../haze.js';
import { seeded } from '../noise.js';
import { skylineMaterial } from './inland.js';
import { QUAY, SEA_LEVEL, SHIP, LIGHTHOUSE, isSea } from './plan.js';

/** Far shore: its distance (z), half width, and columns of the picture of its lights. */
const SHORE = { z: 940, half: 1150, cols: 512 };
const MAX_LIGHTS = 14;

const WAVES = /* glsl */`
  uniform float uTime, uSwell; // uSwell: height of the waves, m
  // Three long waves; returns height, and the slope along x and z.
  vec3 swell(vec2 p) {
    vec3 o = vec3(0.0);
    vec4 w[3]; w[0] = vec4(0.36, -0.93, 0.105, 1.0); w[1] = vec4(-0.52, -0.85, 0.19, 0.5); w[2] = vec4(0.9, -0.43, 0.33, 0.27);
    for (int i = 0; i < 3; i++) {
      float k = w[i].z, a = dot(p, w[i].xy) * k - uTime * sqrt(9.8 * k), h = w[i].w * uSwell * 0.5;
      o += vec3(sin(a) * h, w[i].xy * cos(a) * h * k);
    }
    return o;
  }`;

/** @param {object} mood @param {{ detail: { waves: number, spray: number }, time: { value: number }, glows: object[], lights: object[] }} o lights: at most 14 { x, y, z, color } that shine on the water */
export function createSea(mood, { detail, time, glows, lights }) {
  const group = new THREE.Group(), trash = [], keep = (x) => { trash.push(x); return x; };
  const night = !!mood.lamps, sky = mood.sky ?? {}, rnd = seeded(990), wind = mood.wind ?? 0, rain = mood.rain ?? 0;
  const swell = 0.16 + 0.3 * rain + 1.7 * wind, fog = new THREE.Color(mood.fog?.color ?? '#808890');
  const c = (v) => ({ value: new THREE.Color().copy(v ?? fog) });
  // How well the far shore shows; in rain at night only the glow of its lights comes through.
  const clear = Math.min(1, Math.max(night ? 0.3 * (1 - wind) : 0, ((mood.fog?.far ?? 800) - 330) / 300));

  // ---- the far shore: towers with lit windows, drawn as one strip; and its lights by column, for the water
  const strip = new Uint8Array(SHORE.cols * 4);
  {
    const W = 2048, H = 256, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const g = cv.getContext('2d'), sum = new Float32Array(SHORE.cols * 3);
    g.clearRect(0, 0, W, H);
    const tower = (x, w, h, tone, near) => {
      g.fillStyle = `rgb(0,0,${tone})`; g.fillRect(x, H - h, w, h);
      const warm = rnd() < 0.7, dense = 0.18 + rnd() * 0.42;
      for (let y = H - h + 3; y < H - 3; y += 4) for (let k = x + 1; k < x + w - 1; k += 3) if (rnd() < dense * near) {
        const p = 90 + rnd() * 165, col = rnd() < (warm ? 0.86 : 0.25) ? [p, p * 0.66] : [p * 0.7, p];
        g.fillStyle = `rgb(${col[0] | 0},${col[1] | 0},${tone})`; g.fillRect(k, y, 2, 2);
        const i = Math.min(SHORE.cols - 1, Math.floor((k / W) * SHORE.cols)) * 3; sum[i] += col[0]; sum[i + 1] += (col[0] + col[1]) / 2; sum[i + 2] += col[1];
      }
    };
    for (let x = 0; x < W; x += 10 + rnd() * 16) { const m = Math.exp(-(((x / W - 0.62) / 0.2) ** 2)) + 0.6 * Math.exp(-(((x / W - 0.24) / 0.09) ** 2)); tower(x | 0, 8 + rnd() * 16 | 0, 14 + rnd() * 22 + m * rnd() * 70 | 0, 60, 0.8); }
    for (let x = 0; x < W; x += 12 + rnd() * 22) { const m = Math.exp(-(((x / W - 0.6) / 0.14) ** 2)) + 0.5 * Math.exp(-(((x / W - 0.25) / 0.07) ** 2)); tower(x | 0, 10 + rnd() * 18 | 0, 10 + rnd() * 18 + m * (40 + rnd() * 140) | 0, 120, 1); }
    const skyline = keep(new THREE.CanvasTexture(cv)); skyline.anisotropy = 4; skyline.generateMipmaps = true;
    for (let i = 0; i < SHORE.cols; i++) { for (let k = 0; k < 3; k++) strip[i * 4 + k] = Math.min(255, sum[i * 3 + k] / 26); strip[i * 4 + 3] = 255; }
    const wide = keep(new THREE.PlaneGeometry(SHORE.half * 2, 190, 40, 1).translate(0, 95 + SEA_LEVEL, 0)), p = wide.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, SHORE.z - 0.00016 * p.getX(i) ** 2);
    const city = new THREE.Mesh(wide, keep(skylineMaterial(skyline, { fog, night, clear })));
    city.renderOrder = -4; city.name = 'skyline';
    if (clear > 0.02) group.add(city);
  }

  // ---- a suspension bridge across the bay, drawn by its lights
  if (night && clear > 0.02) {
    const at = (t) => [-560 + t * 860, 700 - 90 * Math.cos((t - 0.5) * 2)], k = 0.4 + 0.6 * clear;
    for (let i = 0; i <= 86; i++) {
      const t = i / 86, [x, z] = at(t), span = t < 0.25 ? (t / 0.25) ** 2 : t > 0.75 ? ((1 - t) / 0.25) ** 2 : ((t - 0.5) / 0.25) ** 2;
      glows.push({ x, y: 38, z, color: i % 2 ? [1.8 * k, 1.2 * k, 0.6 * k] : [1.6 * k, 1.6 * k, 1.5 * k], size: 3.2 }, { x, y: 44 + 74 * span, z, color: [0.5 * k, 1.5 * k, 2.2 * k], size: 3.6 });
    }
    for (const t of [0.25, 0.75]) { const [x, z] = at(t); for (let y = 6; y <= 122; y += 5) glows.push({ x: x - 5, y, z, color: [0.6 * k, 1.6 * k, 2.2 * k], size: 3.4 }, { x: x + 5, y, z, color: [0.6 * k, 1.6 * k, 2.2 * k], size: 3.4 }); glows.push({ x, y: 128, z, color: [1.8, 0.06, 0.03], size: 3.4, blink: 1 }); }
    for (const [x, z, red] of [[-300, 150, 1], [-180, 190, 0], [330, 185, 1], [470, 120, 0], [250, 420, 1], [-420, 420, 0]]) glows.push({ x, y: 1.5, z, color: red ? [1.3, 0.06, 0.03] : [0.06, 1.1, 0.4], size: 1.1, blink: 1 });
  }

  // ---- water
  const lines = keep(new THREE.DataTexture(strip, SHORE.cols, 1)); lines.magFilter = lines.minFilter = THREE.LinearFilter; lines.needsUpdate = true;
  const lampAt = Array.from({ length: MAX_LIGHTS }, (_, i) => new THREE.Vector4(lights[i]?.x ?? 0, lights[i]?.y ?? 0, lights[i]?.z ?? 0, 0)), lampCol = Array.from({ length: MAX_LIGHTS }, (_, i) => new THREE.Color(...(lights[i]?.color ?? [0, 0, 0])).multiplyScalar(night ? 1 : 0));
  // The two ships as boxes [x0, x1, z0, z1]: the water mirrors them.
  const hulls = [new THREE.Vector4(SHIP.x0 + 14, SHIP.x1, SHIP.z0, SHIP.z1), new THREE.Vector4(0, 1, -9000, -8999)];
  const uniforms = {
    ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uTime: time, uSwell: { value: swell }, uHorizon: c(sky.horizon), uAway: c(sky.away), uZenith: c(sky.zenith), uSunDir: { value: mood.sunDir ?? new THREE.Vector3(0, 1, 0) },
    uSun: { value: new THREE.Color(mood.sunColor ?? '#fff').multiplyScalar(mood.sunIntensity ?? 1) }, uSky: c(mood.skyLight), uShore: { value: lines }, uShoreOn: { value: night ? clear : 0 }, uRain: { value: rain },
    uHulls: { value: hulls }, uLampAt: { value: lampAt }, uLampCol: { value: lampCol },
  };
  const material = keep(new THREE.ShaderMaterial({
    name: 'port sea', uniforms, fog: true,
    vertexShader: /* glsl */`
      #include <fog_pars_vertex>
      ${WAVES}
      varying vec3 vAt; varying float vLift;
      void main() {
        vec3 at = position; float calm = 1.0 - smoothstep(260.0, 420.0, length(at.xz - vec2(80.0, 120.0)));
        vLift = swell(at.xz).x * calm; at.y += vLift; vAt = at;
        vec4 mvPosition = viewMatrix * vec4(at, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */`
      #include <common>
      #include <fog_pars_fragment>
      ${WAVES}
      uniform vec3 uHorizon, uAway, uZenith, uSunDir, uSun, uSky; uniform sampler2D uShore; uniform float uShoreOn, uRain; uniform vec4 uHulls[2];
      uniform vec4 uLampAt[${MAX_LIGHTS}]; uniform vec3 uLampCol[${MAX_LIGHTS}];
      varying vec3 vAt; varying float vLift;
      float hash(vec2 p) { p = fract(mod(p, 289.0) * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      vec3 noised(vec2 p) { // value and slope
        vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f), du = 6.0 * f * (1.0 - f);
        float a = hash(i), b = hash(i + vec2(1, 0)), c = hash(i + vec2(0, 1)), d = hash(i + vec2(1, 1));
        return vec3(a + (b - a) * u.x + (c - a) * u.y + (a - b - c + d) * u.x * u.y, du * (vec2(b - a, c - a) + (a - b - c + d) * u.yx));
      }
      void main() {
        vec3 to = cameraPosition - vAt; float dist = length(to); to /= dist;
        vec3 big = swell(vAt.xz);
        float t = uTime, near = 1.0 / (1.0 + dist * 0.012);
        vec3 n1 = noised(vAt.xz * 0.34 + vec2(0.3, -0.42) * t), n2 = noised(vAt.xz * 0.93 + vec2(-0.5, -0.36) * t + 9.0), n3 = noised(vAt.xz * 2.7 + vec2(0.8, 0.5) * t);
        float chop = 0.10 + 0.22 * min(1.0, uSwell);
        vec2 slope = big.yz + chop * (n1.yz * 0.55 + n2.yz * 0.6 * (0.35 + 0.65 * near) + n3.yz * 0.45 * near);
        vec3 N = normalize(vec3(-slope.x, 1.0, -slope.y));
        vec3 R = reflect(-to, N); R.y = abs(R.y) + 0.002;
        float toward = 0.5 + 0.5 * dot(normalize(R.xz + 1e-4), normalize(uSunDir.xz + 1e-4));
        vec3 sky = mix(mix(uAway, uHorizon, toward), uZenith, smoothstep(0.02, 0.7, R.y));
        float rim = 0.03 + 0.97 * pow(clamp(1.0 - dot(N, to), 0.0, 1.0), 5.0);
        // The city's lights: where the mirrored ray meets the far shore.
        vec3 shine = vec3(0.0);
        if (R.z > 0.02) {
          float x = vAt.x + R.x / R.z * (${SHORE.z.toFixed(1)} - vAt.z), h = R.y / R.z * (${SHORE.z.toFixed(1)} - vAt.z);
          float u = x / ${(SHORE.half * 2).toFixed(1)} + 0.5;
          if (u > 0.0 && u < 1.0) shine += texture2D(uShore, vec2(u, 0.5)).rgb * vec3(1.15, 0.8, 0.62) * exp(-h / 70.0) * uShoreOn * 1.5;
        }
        for (int i = 0; i < 2; i++) {
          vec4 b = uHulls[i]; vec2 d = R.xz + step(abs(R.xz), vec2(1e-4)) * 1e-4, t0 = (b.xz - vAt.xz) / d, t1 = (b.yw - vAt.xz) / d;
          vec2 lo = min(t0, t1), hi = max(t0, t1); float a = max(lo.x, lo.y), z = min(hi.x, hi.y), y = vAt.y + R.y * a;
          if (a > 0.0 && a < z) {
            float part = 1.0 - smoothstep(17.0, 23.0, y);
            vec3 ship = (y < 12.0 ? vec3(0.02, 0.04, 0.08) : vec3(0.12, 0.09, 0.08)) * (uSky + uSun * 0.15);
            sky = mix(sky, ship, part); shine *= 1.0 - part;
          }
        }
        // Lamps: long broken streaks toward the eye.
        for (int i = 0; i < ${MAX_LIGHTS}; i++) {
          vec3 l = uLampAt[i].xyz - vAt; float d = length(l); l /= d;
          vec2 a = normalize(R.xz), b = normalize(l.xz); float off = a.x * b.y - a.y * b.x, high = R.y / length(R.xz) - l.y / length(l.xz);
          shine += uLampCol[i] * exp(-off * off * 420.0 - high * high * 9.0) * step(0.0, dot(a, b)) * min(1.0, 60.0 / d) * smoothstep(6.0, 60.0, dist) * 1.7;
        }
        vec3 body = vec3(0.010, 0.020, 0.024) * uSky * 1.6 + uSun * vec3(0.004, 0.012, 0.012) * max(0.0, uSunDir.y);
        vec3 col = mix(body, sky, rim) + shine * (0.12 + 0.88 * rim) + uSun * pow(max(dot(normalize(R), uSunDir), 0.0), 420.0) * 1.6;
        // White caps in wind.
        float cap = smoothstep(0.42, 0.95, vLift / max(uSwell, 0.05) + (n1.x - 0.5) * 0.8 + (n2.x - 0.5) * 0.5) * smoothstep(0.5, 1.4, uSwell);
        col = mix(col, (uSky + uSun * 0.2) * 0.34 + shine * 0.2, cap * (0.35 + 0.65 * n3.x));
        gl_FragColor = vec4(col, 1.0);
        #include <fog_fragment>
      }`,
  }));
  {
    // Fine grid near the quay, coarse out to the horizon. Cells on land are left out.
    const pos = [], idx = [], fine = 100 / detail.waves;
    const patch = (x0, x1, z0, z1, cell, skip) => {
      const nx = Math.ceil((x1 - x0) / cell), nz = Math.ceil((z1 - z0) / cell), k = pos.length / 3;
      for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) pos.push(x0 + ((x1 - x0) * i) / nx, SEA_LEVEL, z0 + ((z1 - z0) * j) / nz);
      for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
        const x = x0 + ((x1 - x0) * (i + 0.5)) / nx, z = z0 + ((z1 - z0) * (j + 0.5)) / nz;
        if (skip(x, z)) continue;
        const a = k + j * (nx + 1) + i, b = a + 1, c2 = a + nx + 1; idx.push(a, c2, b, b, c2, c2 + 1);
      }
    };
    const off = (x, z) => ![[0, 0], [cellOf(fine), 0], [-cellOf(fine), 0], [0, cellOf(fine)]].some(([a, b]) => isSea(x + a, z + b));
    patch(-420, 620, 12, 392, fine, off);
    patch(432, 620, -170, 12, fine, off);
    const inside = (x, z) => x > -420 && x < 620 && z > -170 && z < 392;
    patch(-1480, 1680, -170, 1400, 79, (x, z) => inside(x, z) || !isSea(x, z + 40));
    // Frame between the fine and the coarse water, a little lower, so no gap opens.
    const g = keep(new THREE.BufferGeometry());
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, material); mesh.name = 'sea'; mesh.renderOrder = -3; group.add(mesh);
    const under = keep(new THREE.PlaneGeometry(3400, 1700, 1, 1).rotateX(-Math.PI / 2).translate(100, SEA_LEVEL - 1.2 - swell, 680)), bed = new THREE.Mesh(under, material); bed.renderOrder = -3; group.add(bed);
  }

  // ---- breakers in a storm: water thrown up along the wall, blown over the quay
  if (wind > 0.6) {
    const spots = [];
    for (let i = 0; i < QUAY.length - 1; i++) {
      const [ax, az] = QUAY[i], [bx, bz] = QUAY[i + 1], l = Math.hypot(bx - ax, bz - az);
      for (let d = 10; d < l; d += 15) { const x = ax + ((bx - ax) * d) / l, z = az + ((bz - az) * d) / l; if (x > -440 && z > -200 && !(x > -104 && x < 220 && z < 30)) spots.push([x, z, (bx - ax) / l, (bz - az) / l]); }
    }
    const pos = [], a = [], b = [], idx = [], n = detail.spray;
    for (const [x, z, dx, dz] of spots) {
      const phase = rnd(), period = 6 + rnd() * 5, power = 0.6 + rnd() * 0.75;
      for (let i = 0; i < n; i++) {
        const k = pos.length / 3, along = (rnd() + rnd() - 1) * 9, edge = 1 - Math.abs(along) / 10, up = (5 + rnd() * 9) * power * edge, back = 1.5 + rnd() * 8.5, size = 0.4 + rnd() * 1.6, late = rnd() * 0.5 + Math.abs(along) * 0.03;
        for (let q = 0; q < 4; q++) { pos.push(x + dx * along, SEA_LEVEL + 1.8, z + dz * along); a.push(phase, period, late, q); b.push(dz * back, up, -dx * back, size); }
        idx.push(k, k + 1, k + 2, k + 2, k + 1, k + 3);
      }
    }
    const g = keep(new THREE.BufferGeometry());
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aTime', new THREE.Float32BufferAttribute(a, 4)); g.setAttribute('aThrow', new THREE.Float32BufferAttribute(b, 4)); g.setIndex(idx); g.computeBoundingSphere(); g.boundingSphere.radius += 14;
    const light = new THREE.Color().copy(mood.skyLight ?? fog).multiplyScalar(0.3);
    const spray = new THREE.Mesh(g, keep(new THREE.ShaderMaterial({
      name: 'breakers', fog: true, transparent: true, depthWrite: false,
      uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uTime: time, uLight: { value: light.add(night ? new THREE.Color(0.27, 0.25, 0.215) : new THREE.Color(0.1, 0.1, 0.1)) } },
      vertexShader: /* glsl */`
        #include <fog_pars_vertex>
        uniform float uTime; attribute vec4 aTime, aThrow; varying vec2 vC; varying float vA, vSeed, vOld;
        void main() {
          float t = fract(uTime / aTime.y + aTime.x) * aTime.y - aTime.z, corner = aTime.w, g = 8.2, up = sqrt(2.0 * g * aThrow.y), life = 2.0 * up / g * 1.12;
          float s = clamp(t / life, 0.0, 1.0);
          vC = vec2(mod(corner, 2.0) * 2.0 - 1.0, floor(corner * 0.5) * 2.0 - 1.0);
          vec3 at = position + vec3(aThrow.x, 0.0, aThrow.z) * s * s * 1.3 + vec3(0.0, up * t - 0.5 * g * t * t, 0.0);
          vec4 mvPosition = viewMatrix * vec4(at, 1.0);
          vA = t > 0.0 && t < life ? smoothstep(0.0, 0.08, s) * (1.0 - smoothstep(0.55, 1.0, s)) * smoothstep(1.0, 5.0, -mvPosition.z) : 0.0;
          mvPosition.xy += vC * aThrow.w * (0.5 + 1.5 * s) * vec2(0.75, 1.3); vSeed = aTime.x * 37.0 + aThrow.y; vOld = s;
          gl_Position = vA > 0.0 ? projectionMatrix * mvPosition : vec4(2.0, 2.0, 2.0, 1.0);
          #include <fog_vertex>
        }`,
      fragmentShader: /* glsl */`
        #include <common>
        #include <fog_pars_fragment>
        uniform vec3 uLight; varying vec2 vC; varying float vA, vSeed, vOld;
        float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
        void main() {
          float r = dot(vC, vC); if (r > 1.0) discard;
          // Torn water: drops and threads, not a ball of cotton.
          float torn = vn(vC * vec2(5.0, 2.6) + vSeed) * 0.6 + vn(vC * vec2(12.0, 7.0) + vSeed * 1.7) * 0.4;
          float far = smoothstep(0.02, 0.09, fwidth(vC.x)); // from afar only the cloud of it shows
          float a = (1.0 - r) * mix(0.16 * (1.0 - r) + 0.62 * smoothstep(0.28 + 0.2 * vOld + 0.25 * r, 0.95, torn), 0.26 * (1.0 - r), far) * vA;
          gl_FragColor = vec4(uLight * (0.75 + 0.5 * torn), a);
          #include <fog_fragment>
        }`,
    })));
    spray.name = 'breakers'; spray.renderOrder = 5; group.add(spray);
  }

  // ---- lighthouse beam: a long pale cone that turns
  let beam = null;
  if (night) {
    const { x, z, h } = LIGHTHOUSE, len = 420;
    const cone = keep(new THREE.ConeGeometry(16, len, 20, 1, true).translate(0, -len / 2, 0).rotateZ(Math.PI / 2));
    beam = new THREE.Mesh(cone, keep(new THREE.ShaderMaterial({
      name: 'lighthouse', transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uAmount: { value: 0.055 + 0.05 * rain } },
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
      vertexShader: 'varying float vD; varying vec3 vN, vV; void main() { vD = length(position) / 420.0; vec4 p = modelViewMatrix * vec4(position, 1.0); vN = normalMatrix * normal; vV = -p.xyz; gl_Position = projectionMatrix * p; }',
      fragmentShader: 'uniform float uAmount; varying float vD; varying vec3 vN, vV; void main() { float f = abs(dot(normalize(vN), normalize(vV))); gl_FragColor = vec4(vec3(1.0, 0.95, 0.8) * uAmount * f * f * pow(1.0 - min(1.0, vD), 1.6), 1.0); }',
    })));
    beam.position.set(x, h + SEA_LEVEL + 4.4, z); beam.renderOrder = 6; beam.name = 'lighthouse beam'; group.add(beam);
  }
  return {
    group, lampAt, hulls, beam,
    update() { if (beam) beam.rotation.y = -time.value * 0.55; },
    dispose() { group.removeFromParent(); for (const t of trash) t.dispose(); },
  };
}
const cellOf = (c) => c * 0.75;
