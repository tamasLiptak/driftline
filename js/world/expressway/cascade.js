// Falling water beside the roads of the mountains: a body of white water that tears into strands on its way down, veils that hang in the air
// before it, a wet film on the rock behind it, foam where it lands. Lit by the hour of the day like everything else; the clock is that of
// water.js, so a paused game has still water.
import * as THREE from 'three';
import '../haze.js';
import { noise2, smooth } from '../noise.js';
import { craggy } from './rockwork.js';

/**
 * @param {{ time: { value: number }, water: THREE.ShaderMaterial }} flow createWater() of water.js: clock, light and sky are shared with it
 * @returns {THREE.ShaderMaterial} for the geometry of curtain()
 */
export function cascadeMaterial(flow) {
  const own = flow.water.uniforms;
  return new THREE.ShaderMaterial({
    name: 'cascade', fog: true, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uTime: flow.time, uSky: own.uSky, uSun: own.uSun, uSunDir: own.uSunDir, uFull: { value: 1 } },
    vertexShader: /* glsl */`
      #include <fog_pars_vertex>
      attribute vec4 aFall; // m from the middle, m fallen, share of the way 0..1, which sheet: 0 film, 1 body, 2 veil
      varying vec4 vFall; varying vec3 vTo, vN; varying float vWide; attribute float aWide;
      void main() {
        vFall = aFall; vWide = aWide; vec4 at = modelMatrix * vec4(position, 1.0); vTo = cameraPosition - at.xyz; vN = normal;
        vec4 mvPosition = viewMatrix * at; gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */`
      #include <common>
      #include <fog_pars_fragment>
      uniform float uTime, uFull; uniform vec3 uSky, uSun, uSunDir; varying vec4 vFall; varying vec3 vTo, vN; varying float vWide;
      float hash(vec2 p) { p = fract(mod(p, 289.0) * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
      void main() {
        float x = vFall.x, fallen = vFall.y, way = vFall.z, kind = vFall.w, px = max(fwidth(x), fwidth(fallen) * 0.25);
        // Water that has fallen farther is faster: the pattern is drawn out on the way down and never slides.
        float t = sqrt(max(0.0, fallen) * 2.0 / 7.5 + 0.09), born = uTime - t, s = kind * 17.3;
        // Lumps that leave the lip together, strands within them, threads within those; what is finer than a pixel is left at its mean.
        float bend = (vnoise(vec2(x * 0.35 + s, born * 0.9)) - 0.5) * (0.6 + 2.2 * way);
        float lump = vnoise(vec2((x + bend) * 0.55 + s, born * 2.1)), strand = vnoise(vec2((x + bend * 0.7) * 1.9 + s, born * 3.7 + 9.0));
        float thread = mix(vnoise(vec2((x + bend * 0.4) * 5.6 + s, born * 7.0 + 3.0)), 0.5, smoothstep(0.05, 0.16, px)), fine = mix(vnoise(vec2((x + bend * 0.3) * 15.0, born * 13.0)), 0.5, smoothstep(0.018, 0.06, px));
        float body = lump * 0.36 + strand * 0.32 + thread * 0.2 + fine * 0.12;
        float side = abs(x) / max(0.1, vWide), rag = side + (strand - 0.5) * 0.5 + (lump - 0.5) * 0.55;
        float edge = 1.0 - smoothstep(0.55, 1.0, rag), open = 0.0;
        if (kind < 0.5) open = 0.34 * edge * smoothstep(0.35, 0.75, body);                               // film on the rock
        else if (kind < 1.5) open = edge * smoothstep(0.2 + 0.2 * way, 0.5 + 0.12 * way, body + 0.16 * (uFull - 0.5));  // the body
        else open = 0.62 * edge * smoothstep(0.42, 0.74, body) * smoothstep(0.02, 0.25, way);             // veils
        open *= smoothstep(0.0, 0.012, way) * (1.0 - smoothstep(0.965, 1.0, way) * 0.5);
        // White where it is torn to drops, glassy green-grey at the lip and in the gaps.
        vec3 to = normalize(vTo); float lit = max(0.0, dot(normalize(vN * sign(dot(vN, to)) + vec3(0.0, 0.5, 0.0)), uSunDir)), through = pow(max(0.0, dot(-to, uSunDir)), 6.0);
        float white = smoothstep(0.26, 0.66, body + 0.22 * smoothstep(0.0, 0.3, way)), shade = 0.5 + 0.6 * smoothstep(0.3, 0.72, strand * 0.5 + thread * 0.35 + fine * 0.15);
        vec3 light = uSky * 0.3 + uSun * (0.055 + 0.13 * lit + 0.2 * through), col = mix(vec3(0.16, 0.22, 0.22), vec3(0.9, 0.95, 1.0), white) * shade * light;
        gl_FragColor = vec4(col, clamp(open, 0.0, 0.97));
        #include <fog_fragment>
      }`,
  });
}

/**
 * The sheets of a fall. at(b, t, out) -> [x, y, z]: b m across, t 0..1 of the way down, out m in front of the rock.
 * @param {(b: number, t: number, out: number) => number[]} at @param {{ high: number, wide: number, arms?: [number, number, number][] }} o m; arms: [m beside the middle, where it leaves the rock 0..1, its width]
 */
export function curtain(at, { high, wide, arms = [] }) {
  const pos = [], fall = [], half = [], idx = [], sheet = (kind, b0, from, w0, w1, out, nu = 6, nv = 34) => {
    const o = half.length; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const k = j / nv, t = from + (1 - from) * k, w = (w0 + (w1 - w0) * k ** 0.8) / 2, x = (i / nu * 2 - 1) * w, P = at(b0 + x, t, out(k)); pos.push(...P); fall.push(x, (t - from) * high, k, kind); half.push(w); }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = o + j * (nu + 1) + i, b = a + 1, c = a + nu + 1; idx.push(a, c, b, b, c, c + 1); }
  };
  sheet(0, 0, 0, wide * 1.5, wide * 2.3, () => 0.25); sheet(1, 0, 0, wide, wide * 1.35, (k) => 0.7 + 1.5 * Math.sin(Math.min(1, k * 2.2) * 1.57)); sheet(1, 0.12 * wide, 0, wide * 0.6, wide * 0.95, (k) => 1.2 + 2.0 * Math.sin(Math.min(1, k * 2.2) * 1.57)); sheet(2, -0.1 * wide, 0.04, wide * 1.1, wide * 2.1, (k) => 1.8 + 2.6 * Math.sin(Math.min(1, k * 2) * 1.57));
  for (const [b, from, w] of arms) { sheet(0, b, from, w * 1.4, w * 2.4, () => 0.3, 4, 24); sheet(1, b, from, w, w * 1.7, (k) => 0.5 + 0.8 * k, 4, 24); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aFall', new THREE.Float32BufferAttribute(fall, 4)); g.setAttribute('aWide', new THREE.Float32BufferAttribute(half, 1)); g.setIndex(idx); g.computeVertexNormals(); g.computeBoundingSphere(); return g;
}

/**
 * Half a bowl of rock around the pool of a fall, for the material of the land (coast.js): broken walls (rockwork.js), smooth where the water
 * runs, its ends and its rim sunk into the hillside.
 * @param {{ at(a: number, b: number): number[], r: number, lean: number, bottom: number, lip: number, open: number, stretch?: number, water: number }} o
 * at: world place a m from the pool toward the wall and b m across; open: rad to each side; water: m the fall is wide
 * wings: { [-1], [1]: foot of the wall on from that end of the bowl [[a, b], ...], ground(x, z): height of the land there, under(x, z): highest a wall may stand }:
 * (an end without one is under the ground) the wall runs on round the corner and into the hillside, so that no end of it is seen from the side
 */
export function rockBowl({ at, r, lean, bottom, lip, open, stretch = 1.4, water, wings = null }) {
  const on = { [-1]: wings?.[-1] ? wing(-1) : [], 1: wings?.[1] ? wing(1) : [] }, bowl = 120, side = on[-1].length, nu = side + bowl + on[1].length, nv = 84, pos = [], info = [], cover = [], alp = [], day = [], idx = [];
  for (let j = 0; j <= nv; j++) for (let k = 0; k <= nu; k++) {
    const i = Math.min(bowl, Math.max(0, k - side)), past = Math.abs(k - side - i), a = (i / bowl * 2 - 1) * open, v = j / nv, over = Math.max(0, v - 0.86) / 0.14, wall = Math.min(1, v / 0.86), end = smooth(open * 0.62, open, Math.abs(a));
    const b0 = Math.sin(a) * (r + wall * lean) * stretch, off = Math.cos(a) > 0 ? smooth(water * 0.42, water * 0.95, Math.abs(b0)) : 1, top = lip + 0.8 - 1.8 * (1 - off) + off * 3.4 * (noise2(b0 * 0.07, lip, 0, 561) - 0.35) - (lip - bottom) * 0.24 * end, y = bottom + (top - bottom) * wall;
    const P0 = at(Math.cos(a) * (r + wall * lean), b0), rough = (0.16 + 0.84 * off) * craggy(P0[0], y, P0[1]) * smooth(0, 0.05, wall), q = wings ? smooth(1.1, open, Math.abs(a)) : 0, R = r + 1 + wall * lean - rough + over * 15 * (1 - q) + 16 * end, [x, z] = at(Math.cos(a) * R + 15 * over * q, Math.sin(a) * (R * stretch + 2 * over * q)); // q: the ends close toward the rock, not over the valley
    if (past) pos.push(...onWing(on[Math.sign(a)][past - 1], P0, y, wall, over, top)); else pos.push(x, y - over * (1.6 + over * 5) - 7 * end * over, z);
    const wet = 1 - smooth(water * 0.7, water * 1.7, Math.abs(b0)); info.push(0, 0, 0, 0.6); cover.push(0.3, 0, 0, 0.6); alp.push(1, 0.15 + 0.6 * wet, 1, 0); day.push(0, 24);
  }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1; idx.push(a, b, c, b, d, c); }
  const g = new THREE.BufferGeometry(); for (const [name, list, n] of [['position', pos, 3], ['aGround', info, 4], ['aCover', cover, 4], ['aAlp', alp, 4], ['aDay', day, 2]]) g.setAttribute(name, new THREE.Float32BufferAttribute(list, n)); g.setIndex(idx); g.computeVertexNormals(); g.computeBoundingSphere(); return g;

  /** The columns of a wing: foot, direction into the rock, heights. e: which side. */
  function wing(e) {
    const D = [Math.cos(open), Math.sin(open) * stretch * e], R = r + 17, line = [[D[0] * R, D[1] * R], ...wings[e]], T = [[-Math.sin(open) * R, Math.cos(open) * stretch * R * e]], fine = [], ground = (a, b) => wings.ground(...at(a, b));
    for (let i = 1; i < line.length; i++) { const p = line[i - 1], q = line[Math.min(line.length - 1, i + 1)]; T.push([(q[0] - p[0]) / 2, (q[1] - p[1]) / 2]); }
    const l0 = Math.hypot(line[1][0] - line[0][0], line[1][1] - line[0][1]) / Math.hypot(...T[0]); T[0] = T[0].map((v) => v * l0);
    for (let i = 0; i < line.length - 1; i++) for (let n = 0; n < 24; n++) { const t = n / 24, u = t * t, w = u * t, h = (c) => (2 * w - 3 * u + 1) * line[i][c] + (w - 2 * u + t) * T[i][c] + (3 * u - 2 * w) * line[i + 1][c] + (w - u) * T[i + 1][c]; fine.push([h(0), h(1)]); }
    fine.push(line.at(-1)); const len = [0]; for (let i = 1; i < fine.length; i++) len.push(len[i - 1] + Math.hypot(fine[i][0] - fine[i - 1][0], fine[i][1] - fine[i - 1][1]));
    const out = [], many = Math.ceil(len.at(-1) / 2.3); let m = 1;
    for (let c = 1; c <= many; c++) {
      const s = c / many, want = s * len.at(-1); while (m < len.length - 1 && len[m] < want) m++;
      const t = (want - len[m - 1]) / (len[m] - len[m - 1]), p = fine[m - 1].map((v, i) => v + (fine[m][i] - v) * t), q0 = fine[Math.max(0, m - 5)], q1 = fine[Math.min(fine.length - 1, m + 4)], l = Math.hypot(q1[0] - q0[0], q1[1] - q0[1]), k = smooth(0, 33, want);
      // Into the rock: to the right of the way on one side, to the left of it on the other.
      const n = [-(q1[1] - q0[1]) / l * -e, (q1[0] - q0[0]) / l * -e].map((v, i) => D[i] + (v - D[i]) * k), on = (d) => [p[0] + n[0] * d, p[1] + n[1] * d];
      const foot = Math.min(ground(...on(0)), ground(...on(-5))) - 5, back = ground(...on(lean + REACH)), high = Math.max(back, ground(...on(lean + REACH * 0.5)), ground(...on(lean + REACH * 0.75))), sunk = smooth(len.at(-1) - 26, len.at(-1), want), cap = Math.min(...[lean - 3, lean + 6, lean + 14].map((d) => wings.under(...at(...on(d)))));
      out.push({ p, n, k, foot: bottom + (foot - bottom) * k, back, high, base: foot, cap, sunk, rise: smooth(15, 74, want) });
    }
    // The crest runs on without the dips of the ground behind it.
    const crest = out.map((_, i) => Math.max(...out.slice(Math.max(0, i - 5), i + 6).map((c) => c.high)));
    out.forEach((c, i) => { const some = crest.slice(Math.max(0, i - 5), i + 6), y = some.reduce((a, b) => a + b, 0) / some.length + 1; c.top = Math.min(c.cap, y + (c.base - y) * c.sunk); });
    return out;
  }
  /** A corner of a wing; y0, top0: heights of the last column of the bowl, which the first ones still follow. */
  function onWing(c, P0, y0, wall, over, top0) {
    const top = top0 + (c.top - top0) * c.rise, y = c.foot + (top - c.foot) * wall, mid = at(c.p[0] + c.n[0] * wall * lean, c.p[1] + c.n[1] * wall * lean), X = P0[0] + (mid[0] - P0[0]) * c.k, Z = P0[1] + (mid[1] - P0[1]) * c.k;
    const inward = wall * lean - craggy(X, y, Z) * smooth(0, 0.05, wall) * (1 - 0.6 * over * c.k) + over * REACH * c.k, [x, z] = at(c.p[0] + c.n[0] * inward + 15 * over * (1 - c.k), c.p[1] + c.n[1] * inward + Math.sin(open) * 2 * over * (1 - c.k) * Math.sign(c.p[1]));
    const fall = y - over * (1.6 + over * 5) - 7 * over, lie = top + (Math.min(Math.max(c.back - 2.5, top - 9), c.cap - 1) - top) * smooth(0, 1, over); return [x, over ? fall + (lie - fall) * c.k : y, z];
  }
}
/** m behind the top of a wing where it goes under the ground. */
const REACH = 32;

/** Mist that rises where the water lands and drifts off; for sprayGeometry() of water.js. */
export function mistMaterial(flow) {
  const own = flow.water.uniforms;
  return new THREE.ShaderMaterial({
    name: 'mist of a fall', fog: true, transparent: true, depthWrite: false, uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uTime: flow.time, uSky: own.uSky, uSun: own.uSun, uSunDir: own.uSunDir },
    vertexShader: /* glsl */`
      #include <fog_pars_vertex>
      uniform float uTime; attribute vec4 aSeed; attribute vec3 aPuff; varying vec2 vC; varying float vA, vSeed; varying vec3 vTo;
      void main() {
        float life = aSeed.z * 2.6, t = fract(uTime / life + aSeed.x), corner = aSeed.w; vC = vec2(mod(corner, 2.0) * 2.0 - 1.0, floor(corner * 0.5) * 2.0 - 1.0); vSeed = aSeed.x * 37.0 + aSeed.y;
        vec3 at = position + vec3(cos(aSeed.y), 0.0, sin(aSeed.y)) * aPuff.x * 3.0 * t + vec3(0.0, aPuff.y * t * (1.6 - t), 0.0); vTo = cameraPosition - at; vec4 mvPosition = viewMatrix * vec4(at, 1.0);
        vA = sin(3.1416 * t) * smoothstep(3.0, 14.0, -mvPosition.z); float turn = aSeed.y + 0.25 * t; mvPosition.xy += mat2(cos(turn), -sin(turn), sin(turn), cos(turn)) * vC * aPuff.z * (0.5 + 1.0 * t); gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */`
      #include <common>
      #include <fog_pars_fragment>
      uniform vec3 uSky, uSun, uSunDir; varying vec2 vC; varying float vA, vSeed; varying vec3 vTo;
      float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
      void main() {
        float a = max(0.0, 1.0 - dot(vC, vC)), n = vnoise(vC * 1.7 + vSeed) * 0.65 + vnoise(vC * 4.1 - vSeed) * 0.35; a *= a * smoothstep(0.25, 0.75, n + 0.25 * a);
        float seen = 1.0 - smoothstep(fogNear, fogFar, vFogDepth); seen *= clearAlong(vHaze); float through = pow(max(0.0, dot(normalize(-vTo), uSunDir)), 4.0);
        gl_FragColor = vec4(uSky * 0.27 + uSun * (0.09 + 0.16 * through), a * vA * 0.13 * seen);
      }`,
  });
}
