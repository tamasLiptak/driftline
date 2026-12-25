// Welding: the arc, its light on everything around, sparks that fall, bounce and die on the floor, and the smoke above.
import * as THREE from 'three';
import '../haze.js';
import { createGlows } from './glow.js';

/** Whether welder k works at a time of the port. */
export const weldOn = (k, t) => Math.sin(t * 0.9 + k * 2.4) + 0.6 * Math.sin(t * 2.3 + k) > -0.1;
/** How bright the arc of welder k burns at t while it is on: it flickers. */
const flicker = (k, t) => 0.55 + 0.45 * Math.sin(t * 71 + k * 9) * Math.sin(t * 113);
const NEAR = 170, TRAIL = 4; // m: farther welders throw no light; points of one spark

/**
 * @param {Array<{ x, y, z, floor?: number }>} places of the arcs; floor: height at which sparks bounce
 * @param {{ value: number }} time
 * @param {{ sparks: number, arcs: THREE.Vector4[] }} o sparks per welder; arcs: the uniform uArc of light.js, x y z and strength
 */
export function createWelding(places, time, { sparks: N, arcs }) {
  const flash = createGlows(places.flatMap((p) => [{ ...p, color: [2.6, 3.4, 5], size: 1.7 }, { ...p, color: [0.5, 0.75, 1.3], size: 7 }]), time), pos = [], seed = [], opt = [];
  places.forEach((p, k) => { for (let i = 0; i < N; i++) for (let j = 0; j < TRAIL; j++) { pos.push(p.x, p.y, p.z); seed.push((i * 0.618) % 1, (i * 0.383 + 0.2) % 1, (i * 0.271 + 0.6) % 1, k); opt.push(p.y - (p.floor ?? 0), j / TRAIL); } });
  const geometry = new THREE.BufferGeometry(); geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geometry.setAttribute('aSeed', new THREE.Float32BufferAttribute(seed, 4)); geometry.setAttribute('aFall', new THREE.Float32BufferAttribute(opt, 2)); geometry.computeBoundingSphere(); geometry.boundingSphere.radius += 8;
  const on = places.map(() => 0), added = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor };
  const material = new THREE.ShaderMaterial({
    name: 'welding sparks', ...added, uniforms: { uTime: time, uOn: { value: on } },
    vertexShader: /* glsl */`
      attribute vec4 aSeed; attribute vec2 aFall; uniform float uTime, uOn[${places.length}]; varying vec4 vK;
      void main() {
        float life = 1.1 + 1.1 * aSeed.y, t = max(0.0, fract(uTime / life + aSeed.x) * life - 0.03 * aFall.y), a = aSeed.z * 6.2832, k = floor(uTime / life + aSeed.x);
        a += k * 2.4; float out_ = 0.5 + 2.6 * fract(aSeed.y * 7.3 + k * 0.37), v = 0.4 + 2.0 * fract(aSeed.x * 5.1 + k * 0.61), h = aFall.x, g = 9.8;
        float t1 = (v + sqrt(v * v + 2.0 * g * h)) / g, hit = g * t1 - v, y = v * t - 0.5 * g * t * t, along = out_ * t;
        if (t > t1) { // two bounces, each lower
          float b = t - t1, v2 = hit * 0.34, l2 = 2.0 * v2 / g; along = out_ * (t1 + 0.55 * b);
          if (b > l2) { b -= l2; v2 *= 0.34; l2 = 2.0 * v2 / g; }
          y = -h + (b < l2 ? v2 * b - 0.5 * g * b * b : 0.0) + 0.02;
        }
        vec4 p = viewMatrix * vec4(position + vec3(cos(a) * along, y, sin(a) * along), 1.0);
        float old = t / life, k2 = uOn[int(aSeed.w)] * (1.0 - old) * (1.0 - 0.75 * aFall.y) * clamp(70.0 / -p.z, 0.0, 1.0);
        vK = vec4(mix(vec3(5.0, 3.4, 1.7), vec3(3.2, 0.8, 0.12), smoothstep(0.05, 0.7, old)) * k2, 1.0);
        gl_Position = projectionMatrix * p; gl_PointSize = clamp((60.0 - 25.0 * aFall.y) / max(1.0, -p.z), 1.2, 3.2);
      }`,
    fragmentShader: 'varying vec4 vK; void main() { if (vK.r < 0.02) discard; gl_FragColor = vK; }',
  });
  const group = new THREE.Group(), sparks = new THREE.Points(geometry, material), color = flash.points.geometry.attributes.color, base = color.array.slice(), order = places.map((_, k) => k), far = places.map(() => 0);
  const smoke = createSmoke(places.map((p, k) => ({ x: p.x, y: p.y + 0.15, z: p.z, size: 1.5, rise: 0.75, life: 4.2 + (k % 3) * 0.5, color: [0.2, 0.22, 0.25] })), time, { puffs: 5 });
  sparks.renderOrder = 6; group.add(flash.points, sparks, smoke.mesh);
  return {
    group,
    update(focus) {
      const t = time.value;
      for (let k = 0; k < places.length; k++) {
        on[k] = weldOn(k, t) ? 1 : 0; far[k] = Math.hypot(places[k].x - focus.x, places[k].z - focus.z);
        const f = on[k] * flicker(k, t); for (let i = k * 6; i < k * 6 + 6; i++) color.array[i] = base[i] * f;
      }
      color.needsUpdate = true;
      order.sort((a, b) => far[a] - far[b]); // the nearest light what is around them
      arcs.forEach((v, i) => { const k = order[i]; if (k === undefined || far[k] > NEAR) v.w = 0; else { const { x, y, z, yaw = 0 } = places[k]; v.set(x - Math.sin(yaw) * 0.5, y + 0.1, z - Math.cos(yaw) * 0.5, on[k] * flicker(k, t)); } }); // a little off the plates, or they would get none of it
    },
    dispose() { group.removeFromParent(); flash.dispose(); smoke.dispose(); geometry.dispose(); material.dispose(); for (const v of arcs) v.w = 0; },
  };
}

/** Soft puffs that rise and thin out: smoke of an arc, steam from a valve. list: { x, y, z, size, rise, life, color, drift? } */
export function createSmoke(list, time, { puffs = 6, wind = 0.12, amount = 1 } = {}) {
  const quad = new THREE.PlaneGeometry(2, 2), geometry = new THREE.InstancedBufferGeometry(), A = [], B = [], C = [];
  geometry.index = quad.index; geometry.setAttribute('position', quad.attributes.position);
  list.forEach((p, i) => { for (let k = 0; k < puffs; k++) { A.push(p.x, p.y, p.z, k / puffs + i * 0.13); B.push(p.size, p.rise, p.life, ((i * 7 + k) * 0.618) % 1); C.push(...p.color); } });
  geometry.setAttribute('aAt', new THREE.InstancedBufferAttribute(new Float32Array(A), 4)); geometry.setAttribute('aHow', new THREE.InstancedBufferAttribute(new Float32Array(B), 4)); geometry.setAttribute('aColor', new THREE.InstancedBufferAttribute(new Float32Array(C), 3)); geometry.instanceCount = list.length * puffs;
  const material = new THREE.ShaderMaterial({
    name: 'smoke', transparent: true, depthWrite: false, uniforms: { uTime: time, uWind: { value: wind }, uAmount: { value: amount } },
    vertexShader: /* glsl */`
      attribute vec4 aAt, aHow; attribute vec3 aColor; uniform float uTime, uWind; varying vec2 vP; varying float vA, vS; varying vec3 vC;
      void main() {
        float t = fract(uTime / aHow.z + aAt.w), age = t * aHow.z, size = aHow.x * (0.14 + 0.86 * sqrt(t)), a = aHow.w * 6.28 + t;
        vec4 p = viewMatrix * vec4(aAt.xyz + vec3(uWind * age + 0.12 * sin(age * 1.7 + aAt.w * 9.0), aHow.y * age * (1.0 - 0.3 * t), 0.1 * sin(age * 1.3 + aAt.w * 5.0)), 1.0);
        p.xy += mat2(cos(a), sin(a), -sin(a), cos(a)) * position.xy * size;
        vP = position.xy; vS = aHow.w * 40.0; vA = smoothstep(0.0, 0.1, t) * (1.0 - t) * (1.0 - t) * smoothstep(0.8, 5.0, -p.z) * smoothstep(190.0, 120.0, -p.z); vC = aColor; gl_Position = vA > 0.002 ? projectionMatrix * p : vec4(2.0, 2.0, 2.0, 1.0);
      }`,
    fragmentShader: /* glsl */`
      varying vec2 vP; varying float vA, vS; varying vec3 vC; uniform float uAmount;
      float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
      void main() {
        float n = vn(vP * 2.2 + vS) * 0.6 + vn(vP * 5.0 + vS) * 0.4, a = smoothstep(1.0, 0.1, length(vP) + (n - 0.5) * 0.9) * vA * 0.42 * uAmount;
        if (a < 0.004) discard; gl_FragColor = vec4(vC * (0.6 + 0.8 * n), a);
      }`,
  });
  const mesh = new THREE.Mesh(geometry, material); mesh.frustumCulled = false; mesh.renderOrder = 5;
  return { mesh, dispose() { mesh.removeFromParent(); geometry.dispose(); quad.dispose(); material.dispose(); } };
}
