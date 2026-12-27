// The strike of lightning into the city: a bright, bent channel from the clouds to a roof, with branches that end in the air. It stands for
// less than half a second and is drawn anew for every strike.
import * as THREE from 'three';
import '../haze.js';

const TOP = 640, STEPS = 30, BRANCHES = 4, TWIG = 9, SEGMENTS = STEPS + BRANCHES * TWIG;
/** Seconds it burns, and how bright: a stroke, a pause, two weaker ones. */
const BURNS = 0.55, glow = (t) => (t < 0 || t > BURNS ? 0 : Math.max(Math.exp(-t * 16), t > 0.13 ? 0.75 * Math.exp(-(t - 0.13) * 15) : 0, t > 0.27 ? 0.5 * Math.exp(-(t - 0.27) * 11) : 0));

export function createBolt(group, { random = Math.random } = {}) {
  const n = SEGMENTS * 4, from = new Float32Array(n * 3), to = new Float32Array(n * 3), form = new Float32Array(n * 3), idx = [];
  for (let i = 0; i < SEGMENTS; i++) { const k = i * 4; idx.push(k, k + 1, k + 2, k + 2, k + 1, k + 3); for (let j = 0; j < 4; j++) { form[(k + j) * 3] = j & 1 ? 1 : -1; form[(k + j) * 3 + 1] = j >> 1; } }
  const geometry = new THREE.BufferGeometry(), a = new THREE.BufferAttribute(from, 3), b = new THREE.BufferAttribute(to, 3), c = new THREE.BufferAttribute(form, 3);
  geometry.setAttribute('position', a); geometry.setAttribute('aTo', b); geometry.setAttribute('aForm', c); geometry.setIndex(idx);
  const view = new THREE.Vector4();
  const material = new THREE.ShaderMaterial({
    name: 'bolt', fog: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uShow: { value: 0 }, uHigh: { value: 720 } },
    vertexShader: /* glsl */`
      #include <fog_pars_vertex>
      attribute vec3 aTo, aForm; uniform float uHigh; varying float vSide, vPower;
      void main() {
        vec4 p = viewMatrix * vec4(position, 1.0), q = viewMatrix * vec4(aTo, 1.0), mvPosition = mix(p, q, aForm.y); vec2 w = p.xy * q.z - q.xy * p.z; w = length(w) > 1e-6 ? normalize(w) : vec2(1.0, 0.0);
        // Never thinner than some pixels: the halo around the channel is what one sees.
        float px = -mvPosition.z * 2.0 / (projectionMatrix[1][1] * uHigh), wide = max(4.5, 5.0 * px) * (0.35 + 0.65 * aForm.z); mvPosition.xy += vec2(-w.y, w.x) * aForm.x * wide; mvPosition.xy += w * (aForm.y * 2.0 - 1.0) * 0.4;
        vSide = aForm.x; vPower = aForm.z; gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */`
      #include <common>
      #include <fog_pars_fragment>
      uniform float uShow; varying float vSide, vPower;
      void main() { float r = abs(vSide), core = smoothstep(0.24, 0.1, r), halo = (1.0 - r) * (1.0 - r); gl_FragColor = vec4((vec3(1.0, 0.98, 1.0) * core * 9.0 + vec3(0.42, 0.45, 1.0) * halo * 1.1) * uShow * vPower * (0.4 + 0.6 * clearAlong(vHaze)), 1.0); }`,
  });
  const mesh = new THREE.Mesh(geometry, material); mesh.name = 'bolt'; mesh.frustumCulled = false; mesh.renderOrder = 7; mesh.visible = false; group.add(mesh);
  mesh.onBeforeRender = (r) => { material.uniforms.uHigh.value = r.getCurrentViewport(view).w; };
  let t = -1;
  const wild = (k) => (random() - 0.5) * k;
  function segment(i, p, q, power) { for (let j = 0; j < 4; j++) { const k = (i * 4 + j) * 3; from[k] = p[0]; from[k + 1] = p[1]; from[k + 2] = p[2]; to[k] = q[0]; to[k + 1] = q[1]; to[k + 2] = q[2]; form[k + 2] = power; } }
  return {
    /** A strike at x, y, z (the top of a roof or a mountain) out of clouds at `top`. */
    strike(x, y, z, top = TOP) {
      const line = [[x, y, z]], lean = [wild(220), wild(220)]; let i = 0;
      for (let k = 1; k <= STEPS; k++) { const u = k / STEPS, p = line[k - 1], pull = 0.25; line.push([p[0] + wild(46) + (x + lean[0] * u - p[0]) * pull, y + (top - y) * u, p[2] + wild(46) + (z + lean[1] * u - p[2]) * pull]); segment(i++, p, line[k], 1); }
      for (let b1 = 0; b1 < BRANCHES; b1++) {
        let p = line[8 + Math.floor(random() * (STEPS - 9))]; const way = [wild(2), wild(2)];
        for (let k = 0; k < TWIG; k++) { const q = [p[0] + way[0] * 17 + wild(20), Math.max(y + 60, p[1] - 9 - 13 * random()), p[2] + way[1] * 17 + wild(20)]; segment(i++, p, q, 0.55 * (1 - k / TWIG)); p = q; }
      }
      a.needsUpdate = b.needsUpdate = c.needsUpdate = true; t = 0;
    },
    /** From cloud to cloud: a to b, [x, y, z]. */
    cross(a1, b1) {
      const line = [a1]; let i = 0;
      for (let k = 1; k <= STEPS; k++) { const u = k / STEPS, p = line[k - 1], at = (j) => p[j] + wild(j === 1 ? 26 : 44) + (a1[j] + (b1[j] - a1[j]) * u - p[j]) * 0.45; line.push(k === STEPS ? b1 : [at(0), at(1), at(2)]); segment(i++, p, line[k], 0.9); }
      for (let n1 = 0; n1 < BRANCHES; n1++) { let p = line[4 + Math.floor(random() * (STEPS - 8))]; const way = [wild(2), wild(1.6), wild(2)]; for (let k = 0; k < TWIG; k++) { const q = p.map((v, j) => v + way[j] * 15 + wild(18)); segment(i++, p, q, 0.55 * (1 - k / TWIG)); p = q; } }
      a.needsUpdate = b.needsUpdate = c.needsUpdate = true; t = 0;
    },
    update(dt) { if (t < 0) return; material.uniforms.uShow.value = glow(t); mesh.visible = t <= BURNS; if (t > BURNS) t = -1; else t += Math.min(dt, 0.05); },
    dispose() { mesh.removeFromParent(); geometry.dispose(); material.dispose(); },
  };
}
