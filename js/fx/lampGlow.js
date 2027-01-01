// The lamps of cars as light: a soft round point for every lamp, seen far down the road, and the pools their light makes on the asphalt.
// One draw call each, no light source. Used by the traffic (js/world/expressway/trafficLights.js) and by the players' cars (js/car/carGlow.js);
// both share their programs.
import * as THREE from 'three';
import '../world/haze.js';

/** Added to the picture; alpha stays as it is, it marks wet ground (js/fx/ssr.js). */
/** How far the light on the road is drawn in front of it, so that no bump swallows it. Close by that covers the sills of a car. */
const LIFT = 0.0012, FLAT_LIFT = 0.0001;
const ADD = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor };

/**
 * @param {THREE.Object3D} group
 * @param {{ most?: number, sheets?: number, size?: number }} [o] points and pools at once, largest point in px
 */
export function createLampGlow(group, { most = 900, sheets = 96, size = 72 } = {}) {
  const at = new Float32Array(most * 4), col = new Float32Array(most * 3), g = new THREE.BufferGeometry(), dyn = (a, n) => new THREE.BufferAttribute(a, n).setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('position', dyn(new Float32Array(most * 3), 3)); g.setAttribute('aAt', dyn(at, 4)); g.setAttribute('color', dyn(col, 3));
  const view = new THREE.Vector4();
  const glow = new THREE.ShaderMaterial({
    name: 'traffic glow', fog: true, vertexColors: true, ...ADD, uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uHigh: { value: 720 }, uMost: { value: size } },
    vertexShader: /* glsl */`
      #include <fog_pars_vertex>
      attribute vec4 aAt; uniform float uHigh, uMost; varying vec3 vC;
      void main() {
        vec4 mvPosition = modelViewMatrix * vec4(aAt.xyz, 1.0); gl_Position = projectionMatrix * mvPosition;
        float px = aAt.w * projectionMatrix[1][1] * uHigh * 0.5 / max(0.1, -mvPosition.z);
        // Smaller than its least size on screen: as much light on fewer points, so it does not grow with the distance.
        gl_PointSize = clamp(px * 2.0, 3.2, uMost); vC = color * clamp(px * 2.0 / 3.2, 0.3, 1.0) * smoothstep(2.0, 14.0, -mvPosition.z);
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
  const sheet = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), k = new THREE.InstancedBufferAttribute(new Float32Array(sheets * 4), 4).setUsage(THREE.DynamicDrawUsage);
  sheet.setAttribute('aPool', k);
  const poolMat = new THREE.ShaderMaterial({
    name: 'traffic pool', fog: true, ...ADD, uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uLift: { value: LIFT } },
    vertexShader: /* glsl */`
      #include <fog_pars_vertex>
      attribute vec4 aPool; varying vec2 vP; varying vec4 vPool; uniform float uLift;
      void main() {
        vPool = aPool; vP = vec2(position.x * 9.0, mix(-aPool.x - 5.0, aPool.x + 20.0, position.z + 0.5));
        vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(vP.x, 0.03, vP.y, 1.0); gl_Position = projectionMatrix * mvPosition; gl_Position.z -= uLift * gl_Position.w;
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
  const pools = new THREE.InstancedMesh(sheet, poolMat, sheets); pools.instanceMatrix.setUsage(THREE.DynamicDrawUsage); pools.frustumCulled = false; pools.renderOrder = 3;
  group.add(points, pools);
  let n = 0, m = 0;

  return {
    points, pools,
    /** Room for so many more points? */
    room(count) { return n + count <= most; },
    begin() { n = m = 0; },
    /** Cars seen from close by on a flat place: the light lies right on the road. */
    set flat(on) { poolMat.uniforms.uLift.value = on ? FLAT_LIFT : LIFT; },
    /** A lamp: size in m, colour as light. */
    spark(x, y, z, size, r, g, b) { if (n >= most) return; at[n * 4] = x; at[n * 4 + 1] = y; at[n * 4 + 2] = z; at[n * 4 + 3] = size; col[n * 3] = r; col[n * 3 + 1] = g; col[n * 3 + 2] = b; n++; },
    /** Light on the road. e: matrix of the car, its origin on the ground; front: m from there to the lamps; beam, red: strength of head and tail lamps. */
    pool(e, front, fade, beam, red) { if (m >= sheets) return; pools.instanceMatrix.array.set(e, m * 16); k.setXYZW(m, front, fade * beam, fade * red, 0); m++; },
    end() {
      g.setDrawRange(0, n); points.visible = n > 0; pools.count = m; pools.visible = m > 0;
      const send = (a, count) => { a.clearUpdateRanges(); a.addUpdateRange(0, count * a.itemSize); a.needsUpdate = true; };
      if (n) { send(g.attributes.aAt, n); send(g.attributes.color, n); } if (m) { send(k, m); send(pools.instanceMatrix, m); }
    },
    dispose() { g.dispose(); glow.dispose(); sheet.dispose(); poolMat.dispose(); pools.dispose(); },
  };
}
