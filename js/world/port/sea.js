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
  uniform float uTime, uSwell, uBig; // uSwell: height of the waves, m; uBig: how much higher they are off the shore
  /** Metres off the edge of the quay. */
  float offShore(vec2 p) { return p.x > 432.0 ? max(p.x - 432.0, p.y - 20.0) : p.x > -150.0 ? p.y - 20.0 : p.x > -238.0 ? dot(p - vec2(-150.0, 20.0), vec2(0.4632, 0.8863)) : p.y - 66.0; }
  float rough(vec2 p) { return 1.0 + uBig * smoothstep(6.0, 75.0, offShore(p)); }
  // Long waves with sharp crests; returns height, and the slope along x and z.
  vec3 swell(vec2 p) {
    vec3 o = vec3(0.0); float tip = 0.3 * min(1.0, uSwell);
    vec4 w[4]; w[0] = vec4(0.36, -0.93, 0.105, 1.0); w[1] = vec4(-0.52, -0.85, 0.19, 0.5); w[2] = vec4(0.9, -0.43, 0.33, 0.27); w[3] = vec4(0.12, -0.99, 0.058, 0.55 * uBig);
    for (int i = 0; i < 4; i++) {
      float k = w[i].z, a = dot(p, w[i].xy) * k - uTime * sqrt(9.8 * k), h = w[i].w * uSwell * 0.5;
      o += vec3((sin(a) - tip * cos(2.0 * a)) * h, w[i].xy * (cos(a) + 2.0 * tip * sin(2.0 * a)) * h * k);
    }
    return o * rough(p);
  }`;

/** @param {object} mood @param {{ detail: { waves: number, spray: number }, time: { value: number }, glows: object[], lights: object[], heightAt?: (x, z) => number }} o heightAt: the ground, for water that runs over the road; lights: at most 14 { x, y, z, color } that shine on the water */
export function createSea(mood, { detail, time, glows, lights, heightAt = () => 0 }) {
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
      g.fillStyle = `rgb(0,0,${tone})`; g.fillRect(x, H - h, w, h); g.fillStyle = `rgb(0,0,${tone + 60})`; g.fillRect(x + (w * 0.64 | 0), H - h, w - (w * 0.64 | 0), h); if (h > 50) g.fillRect(x + (w * 0.2 | 0), H - h - 5, w * 0.4 | 0, 5); // two faces, one in shade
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
    ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uTime: time, uSwell: { value: swell }, uBig: { value: 1.25 * wind }, uHorizon: c(sky.horizon), uAway: c(sky.away), uZenith: c(sky.zenith), uSunDir: { value: mood.sunDir ?? new THREE.Vector3(0, 1, 0) },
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
        // Light through the thin tops of high waves, white caps in wind, their foam drawn out into long lines, froth along the wall.
        float wild = smoothstep(0.5, 1.4, uSwell), crest = vLift / max(uSwell * rough(vAt.xz), 0.05);
        if (wild > 0.0) {
          vec2 W = vec2(-0.16, -0.987), q = vec2(dot(vAt.xz, W), dot(vAt.xz, vec2(-W.y, W.x)));
          float fine = mix(noised(vAt.xz * 5.5 + W * t * 0.8).x, 0.5, smoothstep(40.0, 130.0, dist)), torn = 1.0 - abs(2.0 * n3.x - 1.0), web = max(0.0, 1.0 - 3.2 * abs(n2.x - 0.5)) * 0.6 + 0.4 * torn;
          float cap = smoothstep(0.3, 0.86, crest + (n1.x - 0.5) * 0.7 + (n2.x - 0.5) * 0.45), trail = smoothstep(0.56, 0.8, noised(vec2(q.x * 0.045 + t * 0.1, q.y * 0.42)).x * 0.75 + 0.35 * n1.x) * (0.25 + 0.75 * web);
          float edge = offShore(vAt.xz), froth = smoothstep(16.0, 1.0, edge) * smoothstep(0.25, 0.7, n1.x * 0.5 + n2.x * 0.35 + 0.35 * web);
          vec3 white = (uSky + uSun * 0.2) * 0.36 + shine * 0.22;
          col += vec3(0.02, 0.07, 0.062) * (uSky + uSun * 0.3) * smoothstep(0.1, 1.0, crest) * (1.0 - rim) * 1.6 * wild;
          col = mix(col, white * (0.6 + 0.6 * fine), wild * clamp(cap * (0.45 + 0.75 * web) + 0.42 * trail + froth * (0.4 + 0.5 * fine), 0.0, 0.94));
        }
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

  // ---- a storm: water thrown up along the wall, foam blown off the crests, and now and then a sea that comes over onto the road
  let storm = null;
  if (wind > 0.6) { storm = createBreakers(mood, { detail, time, rnd, uniforms, heightAt, light: new THREE.Color().copy(mood.skyLight ?? fog).multiplyScalar(0.3).add(night ? new THREE.Color(0.115, 0.115, 0.11) : new THREE.Color(0.1, 0.1, 0.1)) }); trash.push(storm); group.add(storm.group); }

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
    group, lampAt, hulls, beam, /** Seas that came over the wall in the last update: { x, y, z }. */ slams: storm?.slams ?? [],
    update(focus) { if (beam) beam.rotation.y = -time.value * 0.55; storm?.update(focus); },
    dispose() { group.removeFromParent(); for (const t of trash) t.dispose(); },
  };
}
const cellOf = (c) => c * 0.75;

/** Where a sea comes over the wall: a point of the quay's edge. Each waits for a car to come near. */
export const OVER = [[-392, 66], [-336, 66], [-280, 66], [-194, 43], [-126, 20], [250, 20], [306, 20]];
const REACH = 78, REST = 17; // m from the car at which it breaks; s until the same place breaks again
/** Shared by curtain and drops: noise, and how foam looks. */
const NOISE = /* glsl */`
  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }`;

function createBreakers(mood, { detail, time, rnd, uniforms: sea, heightAt, light }) {
  const group = new THREE.Group(), trash = [], keep = (x) => { trash.push(x); return x; }, spots = [], slams = [], go = OVER.map(() => -99), n = OVER.length;
  const along = (x, z) => { let best = null; for (let i = 0; i < QUAY.length - 1; i++) { const [ax, az] = QUAY[i], [bx, bz] = QUAY[i + 1], l = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / l, dz = (bz - az) / l, k = Math.min(l, Math.max(0, (x - ax) * dx + (z - az) * dz)), off = Math.hypot(ax + dx * k - x, az + dz * k - z); if (!best || off < best.off) best = { off, dx, dz }; } return best; };
  // A spot: place, direction of the wall, start, period, height, how far inland it is thrown, its own clock or -1.
  for (let i = 0; i < QUAY.length - 1; i++) {
    const [ax, az] = QUAY[i], [bx, bz] = QUAY[i + 1], l = Math.hypot(bx - ax, bz - az);
    for (let d = 10; d < l; d += 19) { const x = ax + ((bx - ax) * d) / l, z = az + ((bz - az) * d) / l; if (x > -440 && z > -200 && !(x > -104 && x < 220 && z < 30)) spots.push({ x, z, dx: (bx - ax) / l, dz: (bz - az) / l, phase: rnd(), period: 7 + rnd() * 6, high: 3.2 + rnd() * 5.2, far: 4 + rnd() * 5, clock: -1, wide: 15 + rnd() * 9 }); }
  }
  OVER.forEach(([x, z], i) => { const { dx, dz } = along(x, z); spots.push({ x, z, dx, dz, phase: 0, period: 1, high: 9.4, far: 20 + (i % 3) * 2, clock: i, wide: 23 }); });
  const shared = { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uTime: time, uGo: { value: go }, uLight: { value: light } };
  const CLOCK = `uniform float uTime, uGo[${n}]; float since(vec4 play) { return play.w >= 0.0 ? uTime - uGo[int(play.w + 0.5)] : fract(uTime / play.y + play.x) * play.y; }`;
  const inst = (base, list) => { const g = keep(new THREE.InstancedBufferGeometry()); g.index = base.index; g.setAttribute('position', base.attributes.position); keep(base); const A = [], B = [], C = []; for (const s of list) { A.push(s.x, s.z, s.dx, s.dz); B.push(s.phase, s.period, s.high, s.clock); C.push(s.far, s.wide, s.phase * 31 + s.x * 0.37); } g.setAttribute('aAt', new THREE.InstancedBufferAttribute(new Float32Array(A), 4)); g.setAttribute('aPlay', new THREE.InstancedBufferAttribute(new Float32Array(B), 4)); g.setAttribute('aForm', new THREE.InstancedBufferAttribute(new Float32Array(C), 3)); g.instanceCount = list.length; return g; };
  const put = (geometry, name, o, order = 5) => { const mesh = new THREE.Mesh(geometry, keep(new THREE.ShaderMaterial({ name, fog: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, ...o, uniforms: { ...shared, ...o.uniforms } }))); mesh.frustumCulled = false; mesh.renderOrder = order; mesh.name = name; group.add(mesh); return mesh; };

  // ---- the curtain: a sheet that shoots up, leans inland, tears into threads and falls
  put(inst(new THREE.PlaneGeometry(1, 1, 30, 12), spots), 'breakers', {
    vertexShader: /* glsl */`
      #include <common>
      #include <fog_pars_vertex>
      ${CLOCK} ${NOISE} attribute vec4 aAt, aPlay; attribute vec3 aForm; varying vec2 vC; varying vec3 vAge; varying float vTop;
      void main() {
        float u = position.x + 0.5, v = position.y + 0.5, t = since(aPlay), s = aForm.z, side = 1.0 - pow(abs(2.0 * u - 1.0), 2.6);
        float late = 0.5 * vn(vec2(u * 2.6 + s, s)) + 0.35 * abs(u - 0.5), tau = t - late - (1.0 - v) * 0.62, g = 8.6;
        float H = aPlay.z * side * (0.45 + 0.4 * vn(vec2(u * 4.3 + s, 1.7)) + 0.35 * vn(vec2(u * 13.0 + s, 4.1))), up = sqrt(2.0 * g * max(H, 0.01)), life = 2.0 * up / g;
        float k = clamp(tau / life, 0.0, 1.25), a = max(0.0, tau), y = up * a - 0.5 * g * a * a, inland = aForm.x * (0.35 * k + 0.65 * k * k) * (0.75 + 0.5 * vn(vec2(u * 6.0 + s, 8.0)));
        float land = y < 0.15 && k > 0.5 ? 1.0 : 0.0; y = max(y, k > 0.5 ? 0.12 : -2.0);
        vec3 at = vec3(aAt.x, ${(SEA_LEVEL + 2.7).toFixed(2)}, aAt.y) + vec3(aAt.z, 0.0, aAt.w) * ((u - 0.5) * aForm.y * (1.0 + 0.25 * k)) + vec3(aAt.w, 0.0, -aAt.z) * (inland - 0.4) + vec3(0.0, y - 0.4, 0.0);
        vec4 mvPosition = viewMatrix * vec4(at, 1.0); gl_Position = projectionMatrix * mvPosition;
        vC = vec2(u * aForm.y, a * 5.0) + s; vAge = vec3(k, tau > 0.0 ? 1.0 : 0.0, side * (1.0 - land)); vTop = 1.0 - v;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */`
      #include <common>
      #include <fog_pars_fragment>
      ${NOISE} uniform vec3 uLight; varying vec2 vC; varying vec3 vAge; varying float vTop;
      void main() {
        if (vAge.y < 0.02) discard;
        // Fine threads and beads; the upper rim dissolves, the drops and the mist go on from there.
        float fray = vn(vC * vec2(15.0, 5.0)) * 0.55 + vn(vC * vec2(31.0, 11.0)) * 0.45, thread = vn(vec2(vC.x * 2.4, vC.y * 0.35)), blot = vn(vC * vec2(0.8, 0.45) + 3.0), drop = vn(vC * vec2(6.5, 2.2)), body = thread * 0.3 + blot * 0.24 + drop * 0.2 + fray * 0.26;
        float need = mix(0.3, 0.66, smoothstep(0.0, 0.85, vAge.x)) + 0.2 * (1.0 - smoothstep(0.0, 0.45, vTop)), a = smoothstep(need, need + 0.3, body) * vAge.y * smoothstep(0.0, 0.55, vAge.z) * (1.0 - smoothstep(0.8, 1.15, vAge.x));
        if (a < 0.01) discard;
        gl_FragColor = vec4(uLight * (0.55 + 0.95 * body) * mix(vec3(0.82, 1.0, 1.0), vec3(1.0), smoothstep(0.0, 0.4, vAge.x)), a * 0.72);
        #include <fog_fragment>
      }`,
  });

  // ---- drops and mist around it, drawn out along the way they fly
  {
    const quad = new THREE.PlaneGeometry(2, 2), g = keep(new THREE.InstancedBufferGeometry()), A = [], B = [], C = [], D = []; keep(quad); g.index = quad.index; g.setAttribute('position', quad.attributes.position);
    for (const s of spots) for (let i = 0; i < detail.spray * (s.clock < 0 ? 0.7 : 3); i++) {
      const u = rnd() + rnd() - 1, edge = 1 - Math.abs(u) ** 2.4, mist = rnd() < 0.32;
      A.push(s.x, s.z, s.dx, s.dz); B.push(s.phase, s.period, s.high * edge * (0.45 + 0.75 * rnd()) + 0.3, s.clock); C.push(s.far * (0.35 + 1 * rnd()), u * s.wide * 0.56, rnd() * 0.75 + Math.abs(u) * 0.2); D.push(mist ? 1.1 + rnd() * 2.1 : 0.022 + rnd() ** 3 * 0.075, mist ? 1 : 0, rnd() * 40);
    }
    g.setAttribute('aAt', new THREE.InstancedBufferAttribute(new Float32Array(A), 4)); g.setAttribute('aPlay', new THREE.InstancedBufferAttribute(new Float32Array(B), 4)); g.setAttribute('aForm', new THREE.InstancedBufferAttribute(new Float32Array(C), 3)); g.setAttribute('aDrop', new THREE.InstancedBufferAttribute(new Float32Array(D), 3)); g.instanceCount = A.length / 4;
    put(g, 'spray', {
      vertexShader: /* glsl */`
        #include <common>
        #include <fog_pars_vertex>
        ${CLOCK} attribute vec4 aAt, aPlay; attribute vec3 aForm, aDrop; varying vec2 vC; varying vec3 vK;
        void main() {
          float g = 8.6, up = sqrt(2.0 * g * aPlay.z), life = 2.0 * up / g * (1.0 + 0.5 * aDrop.y), t = since(aPlay) - aForm.z, s = clamp(t / life, 0.0, 1.0), pull = g * (1.0 - 0.45 * aDrop.y);
          vec3 in_ = vec3(aAt.w, 0.0, -aAt.z), way = in_ * aForm.x * (0.4 + 1.2 * s) / life + vec3(0.0, up - pull * t, 0.0);
          vec3 at = vec3(aAt.x, ${(SEA_LEVEL + 2.5).toFixed(2)}, aAt.y) + vec3(aAt.z, 0.0, aAt.w) * aForm.y * (1.0 + 0.2 * s) + in_ * aForm.x * (0.4 * s + 0.6 * s * s) + vec3(0.0, up * t - 0.5 * pull * t * t, 0.0);
          vec4 mvPosition = viewMatrix * vec4(at, 1.0); vec2 w = (viewMatrix * vec4(way, 0.0)).xy; float l = length(w); w = l > 0.01 ? w / l : vec2(0.0, 1.0);
          float size = aDrop.x * mix(1.0, 0.5 + 1.6 * s, aDrop.y), draw = mix(1.0 + min(6.0, 0.5 * l), 1.0 + min(0.9, 0.09 * l), aDrop.y); mvPosition.xy += (vec2(w.y, -w.x) * position.x + w * position.y * draw) * size;
          float seen = t > 0.0 && t < life && at.y > 0.0 ? smoothstep(0.0, 0.06, s) * (1.0 - smoothstep(0.7, 1.0, s)) * smoothstep(mix(0.8, 5.0, aDrop.y), mix(4.0, 22.0, aDrop.y), -mvPosition.z) : 0.0; // thin near the eye: the road stays in sight
          vC = position.xy; vK = vec3(seen, aDrop.y, aDrop.z); gl_Position = seen > 0.0 ? projectionMatrix * mvPosition : vec4(2.0, 2.0, 2.0, 1.0);
          #include <fog_vertex>
        }`,
      fragmentShader: /* glsl */`
        #include <common>
        #include <fog_pars_fragment>
        ${NOISE} uniform vec3 uLight; varying vec2 vC; varying vec3 vK;
        void main() {
          float r = dot(vC, vC); if (r > 1.0) discard; float torn = vK.y > 0.5 ? vn(vC * vec2(3.4, 1.5) + vK.z) * 0.45 + vn(vC * vec2(10.0, 3.0) + vK.z) * 0.35 + vn(vC * vec2(24.0, 9.0) + vK.z) * 0.2 : 0.6; // water that falls: drawn into streaks
          float a = (1.0 - r) * vK.x * (vK.y > 0.5 ? 0.24 * smoothstep(0.3, 0.85, torn + 0.3 * (1.0 - r)) : 0.75); gl_FragColor = vec4(uLight * (0.8 + 0.5 * torn), a);
          #include <fog_fragment>
        }`,
    });
  }

  // ---- what lands runs across the ground and the road and drains away
  {
    const pos = [], uv = [], idx = [], NU = 16, NV = 26, LONG = 33;
    OVER.forEach(([x, z], i) => { const { dx, dz } = along(x, z), k = pos.length / 3; for (let b = 0; b <= NV; b++) for (let a = 0; a <= NU; a++) { const u = (a / NU - 0.5) * 27, v = 0.5 + b / NV * LONG, px = x + dx * u + dz * v, pz = z + dz * u - dx * v; pos.push(px, heightAt(px, pz) + 0.035, pz); uv.push(u, v, i); } for (let b = 0; b < NV; b++) for (let a = 0; a < NU; a++) { const p = k + b * (NU + 1) + a, q = p + NU + 1; idx.push(p, p + 1, q, p + 1, q + 1, q); } });
    const g = keep(new THREE.BufferGeometry()); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aRun', new THREE.Float32BufferAttribute(uv, 3)); g.setIndex(idx);
    put(g, 'wash', {
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      vertexShader: `#include <common>
        #include <fog_pars_vertex>
        uniform float uTime, uGo[${n}]; attribute vec3 aRun; varying vec3 vR; void main() { vR = vec3(aRun.xy, uTime - uGo[int(aRun.z + 0.5)]); vec4 mvPosition = viewMatrix * vec4(position, 1.0); gl_Position = vR.z > 9.0 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * mvPosition;
        #include <fog_vertex>
        }`,
      fragmentShader: /* glsl */`
        #include <common>
        #include <fog_pars_fragment>
        ${NOISE} uniform vec3 uLight; varying vec3 vR;
        void main() {
          float t = vR.z - 1.7, u = vR.x, v = vR.y; if (t < 0.0) discard;
          float wide = 1.0 - smoothstep(0.55, 1.0, abs(u) / 13.5 + 0.35 * (vn(vR.xy * 0.35) - 0.5)), front = 7.0 + 25.0 * (1.0 - exp(-1.5 * t)) - 5.0 * vn(vec2(u * 0.4, 3.0)), here = smoothstep(front, front - 2.5, v) * wide;
          vec2 q = vR.xy + vec2(0.0, -2.2 * (1.0 - exp(-1.2 * t))); float a1 = vn(q * 1.1), a2 = vn(q * 3.1 + 5.0), web = max(0.0, 1.0 - 4.2 * abs(a1 * 0.6 + a2 * 0.4 - 0.5)), lip = smoothstep(front - 3.5, front - 0.4, v) * exp(-t * 0.7);
          float foam = clamp(web * (0.35 + 0.65 * a2) + lip * 0.8 + 0.7 * exp(-t * 1.6) * a2, 0.0, 1.0), a = here * (0.2 + 0.72 * foam) * smoothstep(0.0, 0.25, t) * (1.0 - smoothstep(2.2, 7.0, t + 1.6 * a1));
          if (a < 0.01) discard; gl_FragColor = vec4(uLight * mix(0.2, 0.95, foam), a);
          #include <fog_fragment>
        }`,
    }, 1);
  }

  // ---- foam the wind tears off the crests
  {
    const quad = new THREE.PlaneGeometry(2, 2), g = keep(new THREE.InstancedBufferGeometry()), A = []; keep(quad); g.index = quad.index; g.setAttribute('position', quad.attributes.position);
    for (let i = 0; i < detail.spray * 9; i++) { let x = 0, z = 0; do { x = -520 + rnd() * 900; z = 26 + rnd() ** 1.5 * 200; } while (!isSea(x, z - 6)); A.push(x, z, rnd(), rnd()); }
    g.setAttribute('aAt', new THREE.InstancedBufferAttribute(new Float32Array(A), 4)); g.instanceCount = A.length / 4;
    put(g, 'spindrift', {
      uniforms: { uSwell: sea.uSwell, uBig: sea.uBig },
      vertexShader: /* glsl */`
        #include <common>
        #include <fog_pars_vertex>
        ${WAVES} attribute vec4 aAt; varying vec2 vC; varying vec2 vK;
        void main() {
          float t = fract(uTime * 0.55 + aAt.z), cycle = floor(uTime * 0.55 + aAt.z); vec2 p = aAt.xy + 9.0 * vec2(fract(aAt.w * 7.0 + cycle * 0.37) - 0.5, fract(aAt.w * 13.0 + cycle * 0.61) - 0.5);
          float lift = swell(p).x, crest = lift / max(0.05, uSwell * rough(p)); vec3 at = vec3(p.x - 1.2 * t, ${SEA_LEVEL.toFixed(1)} + lift + 0.3 + 1.5 * t, p.y - 7.5 * t);
          vec4 mvPosition = viewMatrix * vec4(at, 1.0); mvPosition.xy += position.xy * vec2(1.9, 0.75) * (0.5 + 1.5 * t);
          vK = vec2(smoothstep(0.35, 0.95, crest) * smoothstep(0.0, 0.15, t) * (1.0 - t) * step(3.0, offShore(p)), aAt.w * 30.0); vC = position.xy; gl_Position = vK.x > 0.01 ? projectionMatrix * mvPosition : vec4(2.0, 2.0, 2.0, 1.0);
          #include <fog_vertex>
        }`,
      fragmentShader: `#include <common>
        #include <fog_pars_fragment>
        ${NOISE} uniform vec3 uLight; varying vec2 vC, vK; void main() { float r = dot(vC, vC); if (r > 1.0) discard; float n = vn(vC * vec2(2.2, 3.5) + vK.y) * 0.6 + vn(vC * vec2(6.0, 9.0) + vK.y) * 0.4; gl_FragColor = vec4(uLight * 0.95, (1.0 - r) * vK.x * 0.5 * smoothstep(0.3, 0.75, n));
        #include <fog_fragment>
        }`,
    });
  }
  return {
    group, slams,
    update(focus) {
      slams.length = 0; if (!focus) return; const t = time.value;
      OVER.forEach(([x, z], i) => { if (go[i] > t) go[i] = -99; if (t - go[i] > REST && Math.hypot(x - focus.x, z - focus.z) < REACH) { go[i] = t + 0.001; slams.push({ x, y: 2, z }); } });
    },
    dispose() { group.removeFromParent(); for (const x of trash) x.dispose(); },
  };
}
