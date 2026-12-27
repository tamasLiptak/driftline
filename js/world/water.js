// Moving water of the pass: waterfall, creek and the flooded rice terraces, drawn by one shader, plus the spray at the
// foot of a fall. Steep water is white streaks that scroll down in two layers, flat water mirrors the sky colours.
// The clock only runs through update(dt), so a paused game has still water.
import * as THREE from 'three';
import './haze.js';

const NOISE = /* glsl */`
  float hash(vec2 p) { p = fract(mod(p, 289.0) * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }`;
// Additive and see-through things must not add light of their own to the haze in front of them.
const HAZED = /* glsl */`
  float seen = 1.0 - smoothstep(fogNear, fogFar, vFogDepth);
  seen *= clearAlong(vHaze);`;

/** Collects grids of water: position, uv in metres (across, downstream) and aFlow = (white 0..1, speed m/s, edge 0..1). */
export class WaterSheets {
  constructor() { this.pos = []; this.nrm = []; this.uv = []; this.flow = []; this.idx = []; }
  /** at(u, v) -> { x, y, z, s, t, white, speed }; u runs across (edges fade when `soft`), v downstream. */
  grid(nu, nv, at, soft = true) {
    const o = this.pos.length / 3, P = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const p = at(i / nu, j / nv); P.push(p);
      this.pos.push(p.x, p.y, p.z); this.uv.push(p.s, p.t); this.flow.push(p.white, p.speed, soft ? Math.abs((2 * i) / nu - 1) : 0);
    }
    const a = new THREE.Vector3(), b = new THREE.Vector3(), g = (i, j) => P[Math.min(nv, Math.max(0, j)) * (nu + 1) + Math.min(nu, Math.max(0, i))];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const l = g(i - 1, j), r = g(i + 1, j), u = g(i, j - 1), d = g(i, j + 1);
      a.set(r.x - l.x, r.y - l.y, r.z - l.z); b.set(d.x - u.x, d.y - u.y, d.z - u.z); a.cross(b).normalize();
      if (a.y < 0) a.negate();
      this.nrm.push(a.x, a.y, a.z);
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const p = o + j * (nu + 1) + i, q = p + nu + 1; this.idx.push(p, q, p + 1, p + 1, q, q + 1); }
  }
  geometry() {
    if (!this.idx.length) return null;
    const g = new THREE.BufferGeometry();
    for (const [name, list, n] of [['position', this.pos, 3], ['normal', this.nrm, 3], ['uv', this.uv, 2], ['aFlow', this.flow, 3]]) g.setAttribute(name, new THREE.Float32BufferAttribute(list, n));
    g.setIndex(this.idx); g.computeBoundingSphere();
    return g;
  }
}

/**
 * Ribbon that follows a line of points { x, y, z, w (width), white, speed }, downstream.
 * @param {WaterSheets} sheets
 */
export function ribbon(sheets, line, across = 4) {
  let run = 0;
  const at = line.map((p, i) => {
    const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)], l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    if (i) run += Math.hypot(p.x - line[i - 1].x, p.y - line[i - 1].y, p.z - line[i - 1].z);
    return { ...p, sx: (b.z - a.z) / l, sz: -(b.x - a.x) / l, t: run };
  });
  sheets.grid(across, line.length - 1, (u, v) => {
    const p = at[Math.round(v * (line.length - 1))], s = (u - 0.5) * p.w;
    return { x: p.x + p.sx * s, y: p.y, z: p.z + p.sz * s, s, t: p.t, white: p.white, speed: p.speed };
  });
}

/**
 * Materials and clock shared by all water of one world.
 * @param {object} mood Mood (moods.js): sky colours, sun and sky light
 */
export function createWater(mood) {
  const time = { value: 0 }, sky = mood.sky ?? {}, c = (v, r, g, b) => ({ value: v ? new THREE.Color().copy(v) : new THREE.Color(r, g, b) });
  const sun = new THREE.Color(mood.sunColor ?? '#ffffff').multiplyScalar(mood.sunIntensity ?? 1), hemi = new THREE.Color(mood.hemi?.[0] ?? '#ffffff').multiplyScalar(mood.hemi?.[2] ?? 0.5);
  const light = c(mood.skyLight, 0.9, 1, 1.2).value.add(hemi);
  const uniforms = () => ({
    ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uTime: time, uSky: { value: light }, uSun: { value: sun }, uSunDir: { value: mood.sunDir ?? new THREE.Vector3(0, 1, 0) },
    uHorizon: c(sky.horizon, 0.6, 0.7, 0.9), uAway: c(sky.away, 0.4, 0.55, 0.8), uZenith: c(sky.zenith, 0.05, 0.16, 0.5),
  });
  const water = new THREE.ShaderMaterial({
    name: 'water', uniforms: uniforms(), fog: true, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    vertexShader: /* glsl */`
      #include <fog_pars_vertex>
      attribute vec3 aFlow;
      varying vec3 vFlow, vN, vTo; varying vec2 vM;
      void main() {
        vec4 at = modelMatrix * vec4(position, 1.0); vFlow = aFlow; vM = uv; vN = normal; vTo = cameraPosition - at.xyz;
        vec4 mvPosition = viewMatrix * at;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */`
      #include <common>
      #include <fog_pars_fragment>
      uniform float uTime; uniform vec3 uSky, uSun, uSunDir, uHorizon, uAway, uZenith;
      varying vec3 vFlow, vN, vTo; varying vec2 vM;
      ${NOISE}
      void main() {
        float run = vM.y - uTime * vFlow.y, white = vFlow.x, near = 1.0 / (1.0 + 0.0009 * dot(vTo, vTo));
        // Two layers of streaks: broad veils and fine threads that fall a little faster.
        float veil = vnoise(vec2(vM.x * 2.3, run * 0.42)), thread = vnoise(vec2(vM.x * 8.5 + veil, run * 0.8 - uTime * vFlow.y * 0.25));
        float fine = vnoise(vec2(vM.x * 21.0, run * 1.7 - uTime * vFlow.y * 0.5));
        float foam = smoothstep(0.28, 0.8, veil * 0.45 + thread * 0.38 + fine * 0.25 * near + (white - 0.6) * 0.6) * smoothstep(0.02, 0.3, white);
        // Flat water: small waves tilt the mirror.
        vec2 q = vM * 1.6;
        vec2 wave = vec2(vnoise(q + uTime * vec2(0.23, 0.31)), vnoise(q.yx * 1.13 - uTime * vec2(0.27, 0.19) + 7.7)) - 0.5;
        vec3 N = normalize(vN + vec3(wave.x, 0.0, wave.y) * (0.05 + 0.5 * white) * (0.35 + 0.65 * near));
        vec3 to = normalize(vTo); if (dot(N, to) < 0.0) N = -N;
        vec3 R = reflect(-to, N); R.y = abs(R.y);
        float toward = 0.5 + 0.5 * dot(normalize(R.xz + 1e-4), normalize(uSunDir.xz + 1e-4));
        vec3 sky = mix(mix(uAway, uHorizon, toward), uZenith, smoothstep(0.02, 0.75, R.y));
        float rim = 0.09 + 0.91 * pow(clamp(1.0 - dot(N, to), 0.0, 1.0), 4.0);
        vec3 deep = vec3(0.045, 0.06, 0.045) * uSky;
        vec3 col = mix(deep, sky, rim) + uSun * pow(max(dot(R, uSunDir), 0.0), 700.0) * 2.0 * (1.0 - white);
        col = mix(col, vec3(0.27) * (uSky + uSun * 0.32) * (0.42 + 0.75 * smoothstep(0.25, 0.75, thread * 0.55 + fine * 0.45)), foam);
        float ragged = vFlow.z + (veil - 0.5) * 0.7 * step(0.001, vFlow.z);
        float alpha = mix(mix(0.93, 0.62, smoothstep(0.1, 0.6, white)), 1.0, foam) * (1.0 - smoothstep(0.7, 1.0, ragged));
        gl_FragColor = vec4(col, alpha);
        #include <fog_fragment>
      }`,
  });
  const spray = new THREE.ShaderMaterial({
    name: 'spray', uniforms: uniforms(), fog: true, transparent: true, depthWrite: false,
    vertexShader: /* glsl */`
      #include <fog_pars_vertex>
      uniform float uTime;
      attribute vec4 aSeed; attribute vec3 aPuff; // aSeed: phase, angle, life in s, corner 0..3; aPuff: reach, rise, size
      varying vec2 vC; varying float vA;
      void main() {
        float t = fract(uTime / aSeed.z + aSeed.x), corner = aSeed.w;
        vC = vec2(mod(corner, 2.0) * 2.0 - 1.0, floor(corner * 0.5) * 2.0 - 1.0);
        vec3 at = position + vec3(cos(aSeed.y), 0.0, sin(aSeed.y)) * aPuff.x * t + vec3(0.0, aPuff.y * t * (1.6 - t), 0.0);
        vec4 mvPosition = viewMatrix * vec4(at, 1.0);
        vA = sin(3.1416 * t) * smoothstep(1.5, 6.0, -mvPosition.z); // puffs in the camera would hide the road
        mvPosition.xy += vC * aPuff.z * (0.45 + 0.9 * t);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */`
      #include <common>
      #include <fog_pars_fragment>
      uniform vec3 uSky, uSun;
      varying vec2 vC; varying float vA;
      void main() {
        float a = max(0.0, 1.0 - dot(vC, vC));
        ${HAZED}
        gl_FragColor = vec4(vec3(0.27) * (uSky + uSun * 0.25), a * a * vA * 0.2 * seen);
      }`,
  });
  return {
    water, spray,
    /** The mood has changed in place (js/world/expressway/day.js): sun, sky and light follow. */
    follow(m) { sun.set(m.sunColor).multiplyScalar(m.sunIntensity); light.copy(m.skyLight).add(hemi.set(m.hemi[0]).multiplyScalar(m.hemi[2])); for (const o of [water, spray]) { const u = o.uniforms; u.uSunDir.value = m.sunDir; u.uHorizon.value.copy(m.sky.horizon); u.uAway.value.copy(m.sky.away); u.uZenith.value.copy(m.sky.zenith); } },
    /** Seconds of flow; every water shader reads it. */
    time,
    update(dt) { if (dt > 0) time.value = (time.value + dt) % 600; },
    dispose() { water.dispose(); spray.dispose(); },
  };
}

/** Spray puffs: list of { x, y, z, spread, rise, size } sources, n puffs each. */
export function sprayGeometry(sources, n, rnd) {
  const pos = [], seed = [], puff = [], idx = [];
  for (const s of sources) for (let i = 0; i < n; i++) {
    const o = pos.length / 3, x = s.x + (rnd() - 0.5) * s.spread * s.ax, z = s.z + (rnd() - 0.5) * s.spread * s.az, y = s.y + rnd() * 0.3;
    const phase = rnd(), angle = rnd() * 6.283, life = 1.6 + rnd() * 1.8, reach = 0.5 + rnd() * 1.4, rise = s.rise * (0.4 + rnd() * 0.8), size = s.size * (0.6 + rnd() * 0.8);
    for (let k = 0; k < 4; k++) { pos.push(x, y, z); seed.push(phase, angle, life, k); puff.push(reach, rise, size); }
    idx.push(o, o + 1, o + 2, o + 2, o + 1, o + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aSeed', new THREE.Float32BufferAttribute(seed, 4)); g.setAttribute('aPuff', new THREE.Float32BufferAttribute(puff, 3));
  g.setIndex(idx); g.computeBoundingSphere(); g.boundingSphere.radius += 4;
  return g;
}

/** Soft warm light painted on the ground around a lamp: added to the picture, fading in the haze, alpha untouched (it marks wet asphalt). */
export function poolMaterial() {
  return new THREE.ShaderMaterial({
    name: 'light pool', uniforms: THREE.UniformsUtils.clone(THREE.UniformsLib.fog), fog: true, transparent: true, depthWrite: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
    vertexShader: /* glsl */`
      #include <fog_pars_vertex>
      attribute float aPower;
      varying vec3 vP;
      void main() {
        vP = vec3(uv, aPower);
        vec4 mvPosition = viewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */`
      #include <common>
      #include <fog_pars_fragment>
      varying vec3 vP;
      void main() {
        float a = max(0.0, 1.0 - dot(vP.xy, vP.xy));
        ${HAZED}
        gl_FragColor = vec4(vec3(0.115, 0.058, 0.02) * a * a * vP.z * seen, 1.0);
      }`,
  });
}
