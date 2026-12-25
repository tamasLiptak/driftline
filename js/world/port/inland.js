// Behind the port on land: hills with lights, a city, chimneys, an elevated motorway with traffic; and what rises from the
// refinery: the flame of the flare, steam. Lights carry it at night, in rain only they come through.
import * as THREE from 'three';
import '../haze.js';
import { seeded } from '../noise.js';
import { Steel } from './build.js';
import { createGlows } from './glow.js';
import { FLARE, WAY, DECK } from './plan.js';

/** Towers or hills cut out of a picture: red: warm light, green: cold light, blue: how near it stands. */
export function skylineMaterial(map, { fog, night, clear }) {
  return new THREE.ShaderMaterial({
    name: 'skyline', transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { uCity: { value: map }, uAir: { value: fog }, uDark: { value: fog.clone().multiplyScalar(night ? 0.35 : 0.62) }, uNight: { value: night ? 1 : 0 }, uClear: { value: clear } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */`
      uniform sampler2D uCity; uniform vec3 uAir, uDark; uniform float uNight, uClear; varying vec2 vUv;
      void main() {
        vec4 t = texture2D(uCity, vUv); if (t.a < 0.02) discard;
        vec3 col = mix(uAir, uDark, 0.35 + 0.65 * smoothstep(0.2, 0.5, t.b));
        col += uNight * uClear * (vec3(1.35, 0.72, 0.26) * t.r * t.r + vec3(0.25, 0.55, 0.85) * t.g * t.g);
        gl_FragColor = vec4(col, t.a * uClear * smoothstep(0.0, 0.05, vUv.y) * (uNight > 0.5 ? 1.0 : 0.85));
      }`,
  });
}

const CHIMNEYS = [[-590, -330, 118], [-560, -372, 118], [-640, -290, 96], [175, -745, 134], [330, -800, 104], [-250, -700, 90]];

export function createInland(mood, { detail, time, glows }) {
  const group = new THREE.Group(), trash = [], keep = (x) => { trash.push(x); return x; }, rnd = seeded(431);
  const night = !!mood.lamps, wind = mood.wind ?? 0, fog = new THREE.Color(mood.fog?.color ?? '#808890');
  const clear = Math.min(1, Math.max(night ? 0.62 - 0.3 * wind : 0, ((mood.fog?.far ?? 800) - 330) / 300));

  // ---- hills and the city: pictures on walls that bend around the land side
  const arc = (r, high, a0, a1) => { // angle 0 = east, growing toward the north (-z)
    const g = keep(new THREE.PlaneGeometry(1, high, 48, 1).translate(0, high / 2 - 2, 0)), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const a = a0 + (a1 - a0) * (0.5 - p.getX(i)); p.setX(i, Math.cos(a) * r); p.setZ(i, -170 - Math.sin(a) * r); }
    return g;
  };
  const wall = (W, H, draw, geometry, order, amount) => {
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H; draw(cv.getContext('2d'), W, H);
    const map = keep(new THREE.CanvasTexture(cv)); map.anisotropy = 4;
    const mesh = new THREE.Mesh(geometry, keep(skylineMaterial(map, { fog, night, clear: Math.min(1, clear * amount) }))); mesh.renderOrder = order; mesh.frustumCulled = false; group.add(mesh);
  };
  if (clear > 0.02) {
    wall(2048, 256, (g, W, H) => {
      const top = (x) => 70 + 58 * Math.sin(x * 0.0043 + 1) + 34 * Math.sin(x * 0.0117) + 9 * Math.sin(x * 0.043) + 5 * Math.sin(x * 0.11);
      g.fillStyle = 'rgb(0,0,40)'; for (let x = 0; x < W; x++) g.fillRect(x, H - top(x), 1, H);
      // Houses in rows along the slopes, dense at the foot.
      for (let i = 0; i < 2600; i++) { const x = rnd() * W, t = rnd() ** 2.2, y = H - top(x) * 0.86 * t - 2, p = 60 + rnd() * 130; g.fillStyle = rnd() < 0.8 ? `rgb(${p | 0},${p * 0.6 | 0},40)` : `rgb(${p * 0.6 | 0},${p | 0},40)`; g.fillRect(x, y, 2, 2); }
      for (let k = 0; k < 5; k++) for (let x = 100 + k * 400; x < 400 + k * 400; x += 7) { g.fillStyle = 'rgb(210,130,40)'; g.fillRect(x, H - top(x) * (0.35 + 0.1 * Math.sin(x * 0.02 + k)), 2, 2); } // roads up the hill
    }, arc(900, 160, 0.98, 3.35), -6, 0.85);
    wall(4096, 256, (g, W, H) => {
      const crowd = (x) => Math.exp(-(((x / W - 0.3) / 0.09) ** 2)) + 0.75 * Math.exp(-(((x / W - 0.66) / 0.07) ** 2)), tower = (x, w, h, tone) => {
        g.fillStyle = `rgb(0,0,${tone})`; g.fillRect(x, H - h, w, h); g.fillStyle = `rgb(0,0,${tone + 60})`; g.fillRect(x + (w * 0.64 | 0), H - h, w - (w * 0.64 | 0), h); if (h > 60) g.fillRect(x + (w * 0.2 | 0), H - h - 6, w * 0.4 | 0, 6); if (h > 90 && rnd() < 0.5) g.fillRect(x + w / 2 - 1, H - h - 16, 2, 16);
        const warm = rnd() < 0.68, dense = 0.16 + rnd() * 0.4;
        for (let y = H - h + 3; y < H - 3; y += 4) for (let u = x + 1; u < x + w - 1; u += 3) if (rnd() < dense) { const p = 80 + rnd() * 160; g.fillStyle = rnd() < (warm ? 0.86 : 0.22) ? `rgb(${p | 0},${p * 0.64 | 0},${tone})` : `rgb(${p * 0.66 | 0},${p | 0},${tone})`; g.fillRect(u, y, 2, 2); }
        if (h > 110 && rnd() < 0.6) { g.fillStyle = `rgb(${warm ? 250 : 90},${warm ? 120 : 250},${tone})`; g.fillRect(x, H - h, w, 3); }
      };
      for (let x = 0; x < W; x += 12 + rnd() * 20) tower(x | 0, 9 + rnd() * 18 | 0, 12 + rnd() * 26 + crowd(x) * rnd() * 96 | 0, 66);
      for (let x = 0; x < W; x += 16 + rnd() * 30) tower(x | 0, 12 + rnd() * 22 | 0, 8 + rnd() * 18 + crowd(x) * (30 + rnd() * 165) | 0, 125);
    }, arc(810, 158, 1.05, 3.25), -5, 1);
    // The glow of the city on the clouds.
    const dome = keep(new THREE.ShaderMaterial({
      name: 'city glow', transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uC: { value: new THREE.Color(0.055, 0.034, 0.024).multiplyScalar(night ? 0.55 + 0.45 * clear : 0) } },
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform vec3 uC; varying vec2 vUv; void main() { float a = 1.0 - vUv.y, e = smoothstep(0.0, 0.12, vUv.x) * smoothstep(1.0, 0.88, vUv.x), m = 0.45 + exp(-pow((vUv.x - 0.3) / 0.15, 2.0)) + 0.7 * exp(-pow((vUv.x - 0.66) / 0.12, 2.0)); gl_FragColor = vec4(uC * a * a * a * e * m, 1.0); }',
    }));
    if (night) { const mesh = new THREE.Mesh(arc(912, 400, 0.9, 3.4), dome); mesh.renderOrder = -7; mesh.frustumCulled = false; group.add(mesh); }
  }

  // ---- motorway and chimneys: dark shapes with lights
  const curve = new THREE.CatmullRomCurve3(WAY.map(([x, z]) => new THREE.Vector3(x, DECK, z))), LONG = curve.getLength(), N = 720, path = curve.getSpacedPoints(N);
  const s = new Steel(), stone = [0.2, 0.195, 0.18], grey = [0.2, 0.21, 0.22], step = 6;
  for (let i = 0; i < N; i += step) {
    const a = path[i], b = path[i + step], l = Math.hypot(b.x - a.x, b.z - a.z), nx = -(b.z - a.z) / l, nz = (b.x - a.x) / l, p = (q, o, y) => [q.x + nx * o, y, q.z + nz * o];
    for (const f of [1, -1]) { const q = [p(a, f * 9, DECK - 2), p(b, f * 9, DECK - 2), p(b, f * 9, DECK + 1), p(a, f * 9, DECK + 1)]; s.quad(...(f > 0 ? q : [q[1], q[0], q[3], q[2]]), stone, 6); s.quad(...(f > 0 ? [q[1], q[0], q[3], q[2]] : q), stone, 6); }
    s.quad(p(a, -9, DECK - 2), p(b, -9, DECK - 2), p(b, 9, DECK - 2), p(a, 9, DECK - 2), stone, 6);
    if (i % 12 === 0) { s.box(a.x - 1.2, 0, a.z - 1.2, a.x + 1.2, DECK - 3, a.z + 1.2, stone, 6); s.beam(p(a, -7, DECK - 2.8), p(a, 7, DECK - 2.8), 2, 1.8, stone, 6); s.beam(p(a, 0, DECK), p(a, 0, DECK + 10), 0.25, 0.25, grey); if (night) for (const o of [-2.5, 2.5]) { const q = p(a, o, DECK + 10); glows.push({ x: q[0], y: q[1], z: q[2], color: [1.5, 0.82, 0.3], size: 2.4 }); } }
  }
  for (const [i, [x, z, h]] of CHIMNEYS.entries()) {
    for (let k = 0; k < 6; k++) s.tube([[x, (h * k) / 6, z], [x, (h * (k + 1)) / 6, z]], [5.4 - k * 0.45, 4.95 - k * 0.45], k % 2 ? [0.4, 0.05, 0.03] : [0.5, 0.49, 0.46], 14, 6);
    if (night) for (const y of [h + 1.5, h * 0.62]) for (const o of [-4, 4]) glows.push({ x: x + o, y, z, color: [2.2, 0.08, 0.03], size: 4.2, blink: i % 2 });
  }
  // A power station at the foot of the first ones.
  s.box(-700, 0, -420, -610, 34, -350, [0.16, 0.17, 0.18], 3); s.box(-690, 34, -410, -640, 46, -360, [0.14, 0.15, 0.16], 1);

  // ---- traffic
  const CARS = night ? 130 : 0, cars = [], list = [];
  for (let i = 0; i < CARS; i++) { const f = i % 2 ? 1 : -1; cars.push({ at: rnd() * LONG, v: f * (17 + rnd() * 9), o: f * (3 + 3.2 * (i % 4 > 1 ? 1 : 0)) }); list.push({ x: 0, y: DECK + 1.6, z: 0, color: f > 0 ? [1.7, 1.6, 1.35] : [1.7, 0.08, 0.03], size: 1.7 }); }
  const traffic = CARS ? keep(createGlows(list, time, { haze: 0.45 })) : null;
  if (traffic) { traffic.points.frustumCulled = false; group.add(traffic.points); }

  // ---- steam and the flame
  const noise = /* glsl */`
    float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
    float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }`;
  const steam = [...CHIMNEYS.map(([x, z, h]) => ({ x, y: h, z, size: 34, rise: 5, life: 22, color: [0.3, 0.24, 0.2] })), { x: -262, y: 11, z: -330, size: 11, rise: 3, life: 7, color: [0.3, 0.36, 0.28] }, { x: -304, y: 26, z: -345, size: 15, rise: 3.4, life: 9, color: [0.42, 0.36, 0.26] }, { x: -205, y: 9, z: -470, size: 13, rise: 2.6, life: 8, color: [0.3, 0.36, 0.28] }, { x: -318, y: 40, z: -300, size: 17, rise: 3.4, life: 10, color: [0.46, 0.34, 0.22] }];
  const puffs = detail.puffs ?? 10, quad = new THREE.PlaneGeometry(2, 2), geo = keep(new THREE.InstancedBufferGeometry()), A = [], B = [], C = [];
  geo.index = quad.index; geo.setAttribute('position', quad.attributes.position);
  steam.forEach((p, i) => { for (let k = 0; k < puffs; k++) { A.push(p.x, p.y, p.z, k / puffs + i * 0.13); B.push(p.size, p.rise, p.life, rnd()); C.push(...p.color); } });
  geo.setAttribute('aAt', new THREE.InstancedBufferAttribute(new Float32Array(A), 4)); geo.setAttribute('aHow', new THREE.InstancedBufferAttribute(new Float32Array(B), 4)); geo.setAttribute('aColor', new THREE.InstancedBufferAttribute(new Float32Array(C), 3));
  geo.instanceCount = steam.length * puffs;
  const cloud = new THREE.Mesh(geo, keep(new THREE.ShaderMaterial({
    name: 'steam', transparent: true, depthWrite: false, uniforms: { uTime: time, uWind: { value: 3 + 9 * wind }, uLight: { value: fog.clone().lerp(new THREE.Color(0.7, 0.7, 0.7), night ? 0.05 : 0.5) }, uNight: { value: night ? 0.5 : 0 }, uClear: { value: 0.35 + 0.65 * clear } },
    vertexShader: /* glsl */`
      attribute vec4 aAt, aHow; attribute vec3 aColor; uniform float uTime, uWind; varying vec2 vP; varying float vA, vS; varying vec3 vC;
      void main() {
        float t = fract(uTime / aHow.z + aAt.w), age = t * aHow.z, size = aHow.x * (0.16 + 0.84 * sqrt(t)), a = aHow.w * 6.28 + t * 1.2;
        vec3 at = aAt.xyz + vec3(uWind * age * (0.4 + 0.6 * t), aHow.y * age * (1.0 - 0.35 * t), uWind * 0.3 * age * t);
        vec4 p = viewMatrix * vec4(at, 1.0); p.xy += mat2(cos(a), sin(a), -sin(a), cos(a)) * position.xy * size;
        vP = position.xy; vS = aHow.w * 40.0; vA = smoothstep(0.0, 0.08, t) * (1.0 - t) * (1.0 - t) * smoothstep(4.0, 22.0, -p.z); vC = aColor * (1.0 - 0.75 * t); gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uLight; uniform float uNight, uClear, uTime; varying vec2 vP; varying float vA, vS; varying vec3 vC; ${noise}
      void main() {
        float n = vn(vP * 2.2 + vS) * 0.6 + vn(vP * 5.0 + vS - uTime * 0.1) * 0.4, a = smoothstep(1.0, 0.15, length(vP) + (n - 0.5) * 0.9) * vA * 0.42 * uClear;
        if (a < 0.004) discard; gl_FragColor = vec4(uLight * (0.8 + 0.5 * n) + vC * uNight * (0.35 + 0.65 * n), a);
      }`,
  })));
  cloud.frustumCulled = false; cloud.renderOrder = 5; group.add(cloud);

  const fire = new THREE.Mesh(keep(new THREE.PlaneGeometry(13, 26, 1, 1).translate(0, 11, 0)), keep(new THREE.ShaderMaterial({
    name: 'flare', transparent: true, depthWrite: false, uniforms: { uTime: time, uWind: { value: 0.18 + 0.7 * wind } },
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    vertexShader: /* glsl */`
      varying vec2 vP; uniform float uWind;
      void main() { vP = uv; vec4 p = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0); p.xy += position.xy; p.x += (viewMatrix * vec4(1.0, 0.0, 0.0, 0.0)).x * uWind * uv.y * uv.y * 16.0; gl_Position = projectionMatrix * p; }`,
    fragmentShader: /* glsl */`
      uniform float uTime; varying vec2 vP; ${noise}
      void main() {
        float y = vP.y, n = vn(vec2(vP.x * 5.0, y * 5.0 - uTime * 3.4)) * 0.65 + vn(vec2(vP.x * 11.0, y * 10.0 - uTime * 6.5)) * 0.35;
        float x = (vP.x - 0.5) * 2.0 + (n - 0.5) * 0.9 * y, w = 0.5 * sqrt(y + 0.03) * (1.12 - y) + 0.04, d = 1.0 - smoothstep(0.0, w, abs(x)), k = d * smoothstep(1.02, 0.35, y + (1.0 - n) * 0.55);
        gl_FragColor = vec4(mix(vec3(2.4, 0.42, 0.05), vec3(5.0, 2.6, 0.8), k) * k * 1.5, 1.0);
      }`,
  })));
  fire.position.set(FLARE.x, FLARE.h + 1, FLARE.z); fire.frustumCulled = false; fire.renderOrder = 6; group.add(fire);
  const halo = keep(createGlows([{ x: FLARE.x, y: FLARE.h + 9, z: FLARE.z, color: [1.5, 0.6, 0.16], size: 26 }], time, { haze: 0.35 })); if (night) group.add(halo.points);

  return {
    group, shapes: keep(s.geometry()), fire,
    update(dt) {
      if (night) halo.points.material.uniforms.uAmount.value = 0.8 + 0.14 * Math.sin(time.value * 9.1) + 0.12 * Math.sin(time.value * 23.7);
      if (!traffic) return;
      const p = traffic.points.geometry.attributes.position, a = p.array;
      for (let i = 0; i < CARS; i++) {
        const c = cars[i]; c.at = (c.at + c.v * dt + LONG) % LONG;
        const u = (c.at / LONG) * N, k = Math.min(N - 1, Math.floor(u)), f = u - k, q = path[k], r = path[k + 1], dx = r.x - q.x, dz = r.z - q.z, l = Math.sqrt(dx * dx + dz * dz);
        a[i * 3] = q.x + dx * f - (dz / l) * c.o; a[i * 3 + 2] = q.z + dz * f + (dx / l) * c.o;
      }
      p.needsUpdate = true;
    },
    dispose() { group.removeFromParent(); for (const x of trash) x.dispose(); },
  };
}
