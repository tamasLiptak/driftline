// Points of light seen from afar: a small bright core and a soft halo, never thinner than a pixel or two, so a lamp a kilometre
// away still shows. Added to the picture; the haze dims them less than it dims things that do not shine.
import * as THREE from 'three';
import '../haze.js';

/**
 * @param {object[]} list { x, y, z, color, size (m of the halo's half width), blink? (0..1 share that flashes) }
 * @param {{ value: number }} time seconds
 * @param {{ amount?: number, haze?: number }} [o] amount: brightness; haze: how much of the haze counts
 */
export function createGlows(list, time, { amount = 1, haze = 0.6 } = {}) {
  const n = list.length, pos = new Float32Array(n * 3), col = new Float32Array(n * 3), opt = new Float32Array(n * 3);
  list.forEach((g, i) => { pos.set([g.x, g.y, g.z], i * 3); col.set(g.color, i * 3); opt.set([g.size, g.blink ?? 0, (i * 0.37) % 1], i * 3); });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geometry.setAttribute('color', new THREE.BufferAttribute(col, 3)); geometry.setAttribute('aGlow', new THREE.BufferAttribute(opt, 3));
  geometry.computeBoundingSphere();
  const view = new THREE.Vector4();
  const material = new THREE.ShaderMaterial({
    name: 'port glow', fog: true, transparent: true, depthWrite: false, vertexColors: true,
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uTime: time, uHigh: { value: 720 }, uAmount: { value: amount }, uHaze: { value: haze } },
    // Alpha stays as it is: it marks wet ground (js/fx/ssr.js).
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    vertexShader: /* glsl */`
      #include <fog_pars_vertex>
      attribute vec3 aGlow;
      uniform float uTime, uHigh;
      varying vec3 vC;
      void main() {
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        float px = aGlow.x * projectionMatrix[1][1] * uHigh * 0.5 / max(0.1, -mvPosition.z), size = clamp(px * 2.0, 3.0, 90.0);
        float flash = mix(1.0, smoothstep(0.55, 0.62, fract(uTime * 0.55 + aGlow.z)) * (1.0 - smoothstep(0.85, 0.95, fract(uTime * 0.55 + aGlow.z))), aGlow.y);
        // Close by the lamp itself is seen; the halo steps back.
        vC = color * flash * clamp(px * 2.0 / 3.0, 0.35, 1.0) * smoothstep(3.0, 30.0, -mvPosition.z);
        gl_PointSize = size;
        gl_Position.z -= 0.0004 * gl_Position.w; // in front of its own lamp
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */`
      #include <common>
      #include <fog_pars_fragment>
      uniform float uAmount, uHaze;
      varying vec3 vC;
      void main() {
        float r = length(gl_PointCoord * 2.0 - 1.0); if (r > 1.0) discard;
        float a = 2.6 * exp(-r * r * 26.0) + 0.16 * (1.0 - r) * (1.0 - r);
        float seen = 1.0 - smoothstep(fogNear, fogFar, vFogDepth);
        if (uHazeMist.x > 0.0) seen *= 1.0 - 0.8 * mistAlong(vHaze);
        gl_FragColor = vec4(vC * a * uAmount * mix(1.0, seen, uHaze), 1.0);
      }`,
  });
  const points = new THREE.Points(geometry, material);
  points.renderOrder = 6;
  points.onBeforeRender = (renderer) => { material.uniforms.uHigh.value = renderer.getCurrentViewport(view).w; };
  return { points, dispose() { points.removeFromParent(); geometry.dispose(); material.dispose(); } };
}

/** Whether welder k works at a time of the port. */
export const weldOn = (k, t) => Math.sin(t * 0.9 + k * 2.4) + 0.6 * Math.sin(t * 2.3 + k) > -0.1;

/** Welders at work: a blue-white flash that starts and stops, and sparks raining down from it. */
export function createWelding(places, time) {
  const flash = createGlows(places.flatMap((p) => [{ ...p, color: [2.6, 3.4, 5], size: 2.6 }, { ...p, color: [0.7, 1, 1.7], size: 9 }]), time), N = 46, pos = [], seed = [];
  places.forEach((p, k) => { for (let i = 0; i < N; i++) { pos.push(p.x, p.y, p.z); seed.push(((i * 0.618) % 1), ((i * 0.383 + 0.2) % 1), ((i * 0.271 + 0.6) % 1), k); } });
  const geometry = new THREE.BufferGeometry(); geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geometry.setAttribute('aSeed', new THREE.Float32BufferAttribute(seed, 4)); geometry.computeBoundingSphere(); geometry.boundingSphere.radius += 8;
  const on = [0, 0, 0, 0], material = new THREE.ShaderMaterial({
    name: 'welding sparks', transparent: true, depthWrite: false, uniforms: { uTime: time, uOn: { value: on } },
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    vertexShader: /* glsl */`
      attribute vec4 aSeed; uniform float uTime, uOn[4]; varying float vK;
      void main() {
        float life = 0.7 + 0.7 * aSeed.y, t = fract(uTime / life + aSeed.x) * life, a = aSeed.z * 6.2832;
        vec3 at = position + vec3(cos(a), 0.0, sin(a)) * (0.6 + 2.2 * aSeed.y) * t + vec3(0.0, 1.4 * aSeed.x * t - 4.9 * t * t, 0.0);
        at.y = max(at.y, 0.05);
        vec4 p = viewMatrix * vec4(at, 1.0); vK = uOn[int(aSeed.w)] * (1.0 - t / life) * clamp(60.0 / -p.z, 0.0, 1.0);
        gl_Position = projectionMatrix * p; gl_PointSize = clamp(130.0 / max(1.0, -p.z), 1.6, 5.0);
      }`,
    fragmentShader: 'varying float vK; void main() { if (vK < 0.01) discard; gl_FragColor = vec4(vec3(4.0, 1.9, 0.6) * vK, 1.0); }',
  });
  const group = new THREE.Group(), sparks = new THREE.Points(geometry, material), color = flash.points.geometry.attributes.color, base = color.array.slice();
  sparks.renderOrder = 6; group.add(flash.points, sparks);
  return {
    group,
    update() {
      const t = time.value;
      for (let k = 0; k < places.length; k++) {
        on[k] = weldOn(k, t) ? 1 : 0;
        const f = on[k] * (0.55 + 0.45 * Math.sin(t * 71 + k * 9) * Math.sin(t * 113)); // the arc flickers
        for (let i = k * 6; i < k * 6 + 6; i++) color.array[i] = base[i] * f;
      }
      color.needsUpdate = true;
    },
    dispose() { group.removeFromParent(); flash.dispose(); geometry.dispose(); material.dispose(); },
  };
}
