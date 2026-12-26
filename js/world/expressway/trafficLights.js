// The lamps of the traffic as light: a soft round point for every lamp that looks at the camera, seen far down the road, and the
// pools their light makes on the asphalt. One draw call each.
import * as THREE from 'three';
import '../haze.js';
import { LAMPS_AT } from './carShapes.js';

const POINTS = 900, POOLS = 96, POOL_FAR = 260;
const HEAD = [1, 0.93, 0.8], TAIL = [1, 0.035, 0.02], AMBER = [1, 0.42, 0.04];
/** Added to the picture; alpha stays as it is, it marks wet ground (js/fx/ssr.js). */
const ADD = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor };

/** @param {THREE.Group} group */
export function createTrafficLights(group) {
  const at = new Float32Array(POINTS * 4), col = new Float32Array(POINTS * 3), g = new THREE.BufferGeometry(), dyn = (a, n) => new THREE.BufferAttribute(a, n).setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('position', dyn(new Float32Array(POINTS * 3), 3)); g.setAttribute('aAt', dyn(at, 4)); g.setAttribute('color', dyn(col, 3));
  const view = new THREE.Vector4();
  const glow = new THREE.ShaderMaterial({
    name: 'traffic glow', fog: true, vertexColors: true, ...ADD, uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uHigh: { value: 720 } },
    vertexShader: /* glsl */`
      #include <fog_pars_vertex>
      attribute vec4 aAt; uniform float uHigh; varying vec3 vC;
      void main() {
        vec4 mvPosition = modelViewMatrix * vec4(aAt.xyz, 1.0); gl_Position = projectionMatrix * mvPosition;
        float px = aAt.w * projectionMatrix[1][1] * uHigh * 0.5 / max(0.1, -mvPosition.z);
        // Smaller than its least size on screen: as much light on fewer points, so it does not grow with the distance.
        gl_PointSize = clamp(px * 2.0, 3.2, 72.0); vC = color * clamp(px * 2.0 / 3.2, 0.3, 1.0) * smoothstep(2.0, 14.0, -mvPosition.z);
        gl_Position.z -= 0.0006 * gl_Position.w;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */`
      #include <common>
      #include <fog_pars_fragment>
      varying vec3 vC;
      void main() {
        float r = length(gl_PointCoord * 2.0 - 1.0), rim = max(0.0, 1.0 - r);
        float seen = 1.0 - smoothstep(fogNear, fogFar, vFogDepth); seen *= clearAlong(vHaze);
        gl_FragColor = vec4(vC * (1.5 * exp(-r * r * 22.0) + 0.2 * rim * rim * rim) * smoothstep(1.0, 0.8, r) * mix(1.0, seen, 0.6), 1.0);
      }`,
  });
  const points = new THREE.Points(g, glow); points.frustumCulled = false; points.renderOrder = 6;
  points.onBeforeRender = (r) => { glow.uniforms.uHigh.value = r.getCurrentViewport(view).w; };

  // A sheet from behind the vehicle to in front of it, flat on the road: x across, z along, m.
  const sheet = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), k = new THREE.InstancedBufferAttribute(new Float32Array(POOLS * 4), 4).setUsage(THREE.DynamicDrawUsage);
  sheet.setAttribute('aPool', k);
  const poolMat = new THREE.ShaderMaterial({
    name: 'traffic pool', fog: true, ...ADD, uniforms: THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
    vertexShader: /* glsl */`
      #include <fog_pars_vertex>
      attribute vec4 aPool; varying vec2 vP; varying vec4 vPool;
      void main() {
        vPool = aPool; vP = vec2(position.x * 9.0, mix(-aPool.x - 5.0, aPool.x + 20.0, position.z + 0.5));
        vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(vP.x, 0.03, vP.y, 1.0); gl_Position = projectionMatrix * mvPosition; gl_Position.z -= 0.0012 * gl_Position.w;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */`
      #include <common>
      #include <fog_pars_fragment>
      varying vec2 vP; varying vec4 vPool;
      void main() {
        float front = vP.y - vPool.x, back = -vP.y - vPool.x, wide = 1.1 + 0.2 * max(front, 0.0);
        float a = abs(vP.x) - 0.62, beam = front > 0.0 ? smoothstep(0.4, 4.5, front) * pow(max(0.0, 1.0 - front / 20.0), 1.6) * (exp(-a * a / (wide * wide)) + 0.25 * exp(-vP.x * vP.x / (wide * wide * 4.0))) : 0.0;
        float red = back > 0.0 ? smoothstep(0.0, 0.8, back) * pow(max(0.0, 1.0 - back / 5.0), 2.0) * exp(-vP.x * vP.x / 2.6) : 0.0;
        float edge = smoothstep(4.5, 3.0, abs(vP.x)), seen = 1.0 - smoothstep(fogNear, fogFar, vFogDepth);
        gl_FragColor = vec4((vec3(0.085, 0.078, 0.064) * beam * vPool.y + vec3(0.07, 0.003, 0.002) * red * vPool.z) * edge * seen, 1.0);
      }`,
  });
  const pools = new THREE.InstancedMesh(sheet, poolMat, POOLS); pools.instanceMatrix.setUsage(THREE.DynamicDrawUsage); pools.frustumCulled = false; pools.renderOrder = 3;
  group.add(points, pools);
  let n = 0, m = 0;

  return {
    begin() { n = m = 0; },
    /** One vehicle: e is its matrix (columns right, up, forward, place). */
    put(o, e, eye, d2, on, blink) {
      const [y, half, front, back, yr] = LAMPS_AT[o.kind], dx = eye.x - e[12], dz = eye.z - e[14], d = Math.sqrt(d2) || 1, face = (dx * e[8] + dz * e[10]) / d, sees = Math.min(1, Math.max(0, (Math.abs(face) - 0.12) / 0.4));
      if (sees > 0 && n + 2 <= POINTS) {
        const ahead = face > 0, len = ahead ? front : -back, h = ahead ? y : yr, c = blink > 0 ? AMBER : ahead ? HEAD : TAIL, s = sees * (blink > 0 ? 1.1 : ahead ? on * 1.15 * sees : on * 0.5 + (o.braking ? 0.9 : 0));
        if (s > 0.01) for (const f of [-half, half]) {
          at[n * 4] = e[12] + e[0] * f + e[4] * h + e[8] * len; at[n * 4 + 1] = e[13] + e[1] * f + e[5] * h + e[9] * len; at[n * 4 + 2] = e[14] + e[2] * f + e[6] * h + e[10] * len; at[n * 4 + 3] = ahead ? 0.85 : 0.5;
          col[n * 3] = c[0] * s; col[n * 3 + 1] = c[1] * s; col[n * 3 + 2] = c[2] * s; n++;
        }
      }
      if (on > 0 && d < POOL_FAR && m < POOLS) { const fade = Math.min(1, (POOL_FAR - d) / 80); pools.instanceMatrix.array.set(e, m * 16); k.setXYZW(m, front, fade * on, fade * (on + (o.braking ? 2 : 0)), 0); m++; }
    },
    /** Any other lamp: size in m, colour as light. */
    spark(x, y, z, size, r, g, b) { if (n >= POINTS) return; at[n * 4] = x; at[n * 4 + 1] = y; at[n * 4 + 2] = z; at[n * 4 + 3] = size; col[n * 3] = r; col[n * 3 + 1] = g; col[n * 3 + 2] = b; n++; },
    end() {
      g.setDrawRange(0, n); points.visible = n > 0; pools.count = m; pools.visible = m > 0;
      const send = (a, count) => { a.clearUpdateRanges(); a.addUpdateRange(0, count * a.itemSize); a.needsUpdate = true; };
      if (n) { send(g.attributes.aAt, n); send(g.attributes.color, n); } if (m) { send(k, m); send(pools.instanceMatrix, m); }
    },
    dispose() { g.dispose(); glow.dispose(); sheet.dispose(); poolMat.dispose(); pools.dispose(); },
  };
}
