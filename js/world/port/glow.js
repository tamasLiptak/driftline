// Points of light seen from afar: a small bright core and a soft halo, never thinner than a pixel or two, so a lamp a kilometre
// away still shows. Added to the picture; the haze dims them less than it dims things that do not shine.
import * as THREE from 'three';
import '../haze.js';

/**
 * @param {object[]} list { x, y, z, color, size (m of the halo's half width), blink? (0..1 share that flashes), own? (needs no power), street? (loses it lamp by lamp, not with its block) }
 * @param {{ value: number }} time seconds
 * @param {{ amount?: number, haze?: number, power?: { uniform: object, glsl: string } }} [o] amount: brightness; haze: how much of the haze counts; power: which lamps have power (js/world/expressway/power.js)
 */
export function createGlows(list, time, { amount = 1, haze = 0.6, power = null } = {}) {
  const n = list.length, pos = new Float32Array(n * 3), col = new Float32Array(n * 3), opt = new Float32Array(n * 3);
  list.forEach((g, i) => { pos.set([g.x, g.y, g.z], i * 3); col.set(g.color, i * 3); opt.set([g.size, g.own ? -2 : g.street ? -1 : g.blink ?? 0, (i * 0.37) % 1], i * 3); });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geometry.setAttribute('color', new THREE.BufferAttribute(col, 3)); geometry.setAttribute('aGlow', new THREE.BufferAttribute(opt, 3));
  geometry.computeBoundingSphere();
  const view = new THREE.Vector4();
  const material = new THREE.ShaderMaterial({
    name: 'port glow', fog: true, transparent: true, depthWrite: false, vertexColors: true,
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uTime: time, uHigh: { value: 720 }, uAmount: { value: amount }, uHaze: { value: haze }, ...(power && { uOut: power.uniform }) },
    // Alpha stays as it is: it marks wet ground (js/fx/ssr.js).
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    vertexShader: /* glsl */`
      #include <fog_pars_vertex>
      attribute vec3 aGlow;
      uniform float uTime, uHigh;
      varying vec3 vC;
      ${power?.glsl ?? ''}
      void main() {
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        float px = aGlow.x * projectionMatrix[1][1] * uHigh * 0.5 / max(0.1, -mvPosition.z), size = clamp(px * 2.0, 3.0, 90.0);
        float flash = mix(1.0, smoothstep(0.55, 0.62, fract(uTime * 0.55 + aGlow.z)) * (1.0 - smoothstep(0.85, 0.95, fract(uTime * 0.55 + aGlow.z))), max(aGlow.y, 0.0));
        // Close by the lamp itself is seen; the halo steps back.
        vC = color * flash * clamp(px * 2.0 / 3.0, 0.35, 1.0) * smoothstep(3.0, 30.0, -mvPosition.z);
        ${power ? 'if (aGlow.y > -1.5) vC *= aGlow.y < -0.5 ? powerAt(position.xz) : powerOf(position.xz);' : ''}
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
        seen *= clearAlong(vHaze);
        gl_FragColor = vec4(vC * a * uAmount * mix(1.0, seen, uHaze), 1.0);
      }`,
  });
  const points = new THREE.Points(geometry, material);
  points.renderOrder = 6;
  points.onBeforeRender = (renderer) => { material.uniforms.uHigh.value = renderer.getCurrentViewport(view).w; };
  return { points, /** Brightness of all of them. */ amount: material.uniforms.uAmount, dispose() { points.removeFromParent(); geometry.dispose(); material.dispose(); } };
}
