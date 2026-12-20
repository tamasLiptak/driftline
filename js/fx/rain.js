// Falling rain: thin streaks in a box that follows the camera. One InstancedMesh with a fixed pool per
// graphics tier; the GPU moves and wraps every drop, the CPU only sets a few uniforms per frame.
import * as THREE from 'three';

/** Pool size per graphics tier, at full strength. */
export const RAIN_COUNTS = Object.freeze({ low: 2500, medium: 5000, high: 8000 });
/** Side of the box of rain around the camera (m), fall speed (m/s), wind slant at full wind (m/s). */
const BOX = 40, FALL = 11, WIND = 5;

const VERT = /* glsl */`
  attribute vec4 aDrop;            // xyz: place in the box 0..1, w: seed
  uniform vec3 uCam;
  uniform float uTime, uBox, uFall, uLen, uWidth, uNear;
  uniform vec2 uWind;
  varying vec2 vUv;
  varying float vFade;
  #include <fog_pars_vertex>
  void main() {
    vec3 vel = vec3(uWind.x, -uFall * (0.8 + 0.4 * aDrop.w), uWind.y);
    vec3 p = aDrop.xyz * uBox + vel * uTime;
    p = mod(p - uCam + uBox * 0.5, uBox) + uCam - uBox * 0.5;
    vec3 dir = normalize(vel);
    vec3 toCam = cameraPosition - p;
    float dist = length(toCam);
    vec3 side = normalize(cross(dir, toCam / max(dist, 0.001)));
    // A streak trails up from its head; its width grows a little with distance so far rain stays visible.
    vec3 world = p - dir * position.y * uLen * (0.7 + 0.6 * aDrop.w) + side * position.x * uWidth * (1.0 + dist * 0.09);
    vUv = vec2(position.x + 0.5, position.y);
    vFade = smoothstep(uNear, uNear + 3.5, dist) * (1.0 - smoothstep(uBox * 0.35, uBox * 0.5, dist));
    vec4 mvPosition = viewMatrix * vec4(world, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;

const FRAG = /* glsl */`
  uniform vec3 uColor;
  uniform float uAlpha;
  varying vec2 vUv;
  varying float vFade;
  #include <fog_pars_fragment>
  void main() {
    float across = 1.0 - abs(vUv.x * 2.0 - 1.0);
    float along = smoothstep(0.0, 0.25, vUv.y) * (1.0 - smoothstep(0.6, 1.0, vUv.y));
    gl_FragColor = vec4(uColor, uAlpha * across * along * vFade);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`;

/**
 * @param {THREE.Scene} scene
 * @param {{tier?: 'low'|'medium'|'high', color?: THREE.ColorRepresentation, random?: () => number}} [opts]
 * @returns {{update(dt: number, camera: THREE.Camera, intensity: number, wind: number): void, setVisible(on: boolean): void,
 *   setColor(c: THREE.ColorRepresentation): void, setInside(on: boolean): void, dispose(): void, count: number, mesh: THREE.InstancedMesh}}
 */
export function createRain(scene, { tier = 'medium', color = '#a9b3bf', random = Math.random } = {}) {
  const count = RAIN_COUNTS[tier] ?? RAIN_COUNTS.medium;
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  const drops = new Float32Array(count * 4);
  for (let i = 0; i < drops.length; i++) drops[i] = random();
  geometry.setAttribute('aDrop', new THREE.InstancedBufferAttribute(drops, 4));
  const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
    uCam: { value: new THREE.Vector3() }, uTime: { value: 0 }, uBox: { value: BOX }, uFall: { value: FALL },
    uLen: { value: 1.0 }, uWidth: { value: 0.02 }, uNear: { value: 1.5 }, uWind: { value: new THREE.Vector2() },
    uColor: { value: new THREE.Color(color) }, uAlpha: { value: 0.4 },
  }]);
  const material = new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG, uniforms, fog: true,
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
  });
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  mesh.frustumCulled = false;      // the box always surrounds the camera
  mesh.renderOrder = 20;           // after the sky dome and the opaque world
  mesh.visible = false;
  scene.add(mesh);
  let shown = true;
  // Wind blows from one fixed side, so a storm's slant stays steady.
  const windDir = new THREE.Vector2(0.8, 0.6);

  return {
    count,
    mesh,
    /** intensity 0..1 scales the drawn drops; wind 0..1 slants them. Safe with dt = 0. */
    update(dt, camera, intensity, wind) {
      const k = Math.min(1, Math.max(0, intensity));
      mesh.count = Math.round(count * k);
      mesh.visible = shown && mesh.count > 0;
      if (!mesh.visible) return;
      uniforms.uTime.value = (uniforms.uTime.value + dt) % 1000;
      uniforms.uCam.value.copy(camera.position);
      uniforms.uWind.value.copy(windDir).multiplyScalar(WIND * wind);
      uniforms.uAlpha.value = 0.4 + 0.25 * k;
    },
    setVisible(on) { shown = on; if (!on) mesh.visible = false; },
    /** Inside a car (cockpit view) no rain is drawn closer than the roof and bonnet reach. */
    setInside(on) { uniforms.uNear.value = on ? 3.2 : 1.5; },
    setColor(c) { uniforms.uColor.value.set(c); },
    dispose() {
      scene.remove(mesh);
      geometry.dispose();
      material.dispose();
      mesh.dispose();
    },
  };
}
