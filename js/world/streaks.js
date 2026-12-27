// Light streaks on a wet road: the long, smeared reflections of head, tail and street lamps that a wet road
// shows on every graphics tier. One InstancedMesh of additive quads lying on the road, each stretched
// from below its lamp toward the camera. No light is added to the scene.
import * as THREE from 'three';

/** Most streaks drawn at once. */
export const STREAK_MAX = 48;

const VERT = /* glsl */`
  attribute vec4 aLamp;    // x, ground y, z, lamp height above the ground
  attribute vec4 aTint;    // rgb, power
  attribute vec2 aFace;    // where the lamp shines (xz), or 0 for a lamp that shines all round
  uniform float uLift;
  #ifdef ONLY_ON
    uniform sampler2D uOnly; uniform vec4 uOnlyAt; // min x, min z, 1 / width, 1 / depth; green: height of the road, -1 .. 2 m
  #endif
  varying vec2 vUv;
  varying vec4 vTint;
  varying vec2 vAt;
  #include <fog_pars_vertex>
  void main() {
    vec2 toCam = cameraPosition.xz - aLamp.xz;
    float dist = max(length(toCam), 0.01);
    vec2 dir = toCam / dist;
    vec2 side = vec2(-dir.y, dir.x);
    float camH = max(cameraPosition.y - aLamp.y, 0.3);
    // The mirror image sits where the road meets the line from the camera to the lamp's reflection.
    float hit = dist * aLamp.w / (aLamp.w + camH);
    float high = min(aLamp.w, 7.5), tall = smoothstep(8.0, 26.0, aLamp.w); // a flood lamp high up: a long narrow streak
    float len = 1.6 + high * 4.5 * (1.0 + 0.5 * tall);              // rough water smears the image along the view
    float wide = (0.22 + high * 0.14) * (1.0 - 0.35 * tall);
    float along = hit + (position.y - 0.35) * len;
    along = clamp(along, 0.0, dist - 0.3);
    vec3 world = vec3(aLamp.x, aLamp.y + uLift, aLamp.z) + vec3(dir.x, 0.0, dir.y) * along + vec3(side.x, 0.0, side.y) * position.x * wide;
    vUv = vec2(position.x, position.y);
    vAt = world.xz;
    #ifdef ONLY_ON
      world.y += texture2D(uOnly, (vAt - uOnlyAt.xy) * uOnlyAt.zw).g * 3.0 - 1.0; // the road leans in its corners
    #endif
    vTint = aTint;
    // A head or tail lamp seen from behind shows no reflection.
    float facing = dot(aFace, aFace) > 0.0 ? smoothstep(-0.05, 0.45, dot(normalize(aFace), dir)) : 1.0;
    vTint.a *= facing;
    vec4 mvPosition = viewMatrix * vec4(world, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;

const FRAG = /* glsl */`
  uniform float uWet;
  varying vec2 vUv;
  varying vec4 vTint;
  varying vec2 vAt;
  #ifdef ONLY_ON
    uniform sampler2D uOnly; uniform vec4 uOnlyAt;
  #endif
  #include <fog_pars_fragment>
  void main() {
    float across = exp(-vUv.x * vUv.x * 9.0);
    float along = exp(-pow((vUv.y - 0.35) * 2.6, 2.0));
    float k = across * along * vTint.a * uWet;
    #ifdef ONLY_ON
      k *= smoothstep(0.0, 0.3, vUv.y) * (1.0 - smoothstep(0.6, 1.0, vUv.y)) * (1.0 - smoothstep(0.75, 1.0, vUv.y)); // no edge at either end
      k *= smoothstep(0.35, 0.75, texture2D(uOnly, (vAt - uOnlyAt.xy) * uOnlyAt.zw).r);
    #endif
    gl_FragColor = vec4(vTint.rgb * k, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #ifdef USE_FOG
      // Additive: fade toward nothing (not toward the fog colour) with distance.
      float fogFactor = smoothstep(fogNear, fogFar, vFogDepth);
      gl_FragColor.rgb *= (1.0 - fogFactor) * (uBank.x + uDeck.x > 0.0 ? 1.0 - bankAlong(cameraPosition, vHaze.xyz) : 1.0);
    #endif
  }
`;

/**
 * @param {THREE.Scene} scene
 * @param {{max?: number, mirror?: boolean, only?: {map: THREE.Texture, at: THREE.Vector4}}} [opts] mirror: a streak also makes the road below it a mirror for the
 *   reflection pass (it adds to alpha, js/fx/ssr.js); false leaves that to the ground.
 *   only: a map seen from above (red = 1 where streaks may lie, green: the ground from -1 to 2 m; at: min x, min z, 1 / width, 1 / depth)
 * @returns {{update(camera: THREE.Camera, lights: Array<{x, y, z, h, r, g, b, power, fx?, fz?}>, wet: number): void,
 *   setVisible(on: boolean): void, dispose(): void, mesh: THREE.InstancedMesh}}
 *   lights: y is the road height under the lamp, h the lamp's height above it; the nearest STREAK_MAX are drawn; (fx, fz) is the way a head or tail lamp faces.
 */
export function createStreaks(scene, { max = STREAK_MAX, mirror = true, only = null } = {}) {
  const geometry = new THREE.InstancedBufferGeometry();
  // One quad; over ground that is not flat a strip that follows it.
  const rows = only ? 14 : 1, at = [], index = [];
  for (let j = 0; j <= rows; j++) for (const x of [-1, 1]) at.push(x, j / rows, 0);
  for (let k = 0; k < rows * 2; k += 2) index.push(k, k + 1, k + 3, k, k + 3, k + 2);
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  geometry.setIndex(index);
  const lamp = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage);
  const tint = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage);
  const face = new THREE.InstancedBufferAttribute(new Float32Array(max * 2), 2).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('aFace', face);
  geometry.setAttribute('aLamp', lamp);
  geometry.setAttribute('aTint', tint);
  const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uWet: { value: 0 }, uLift: { value: 0.03 } }]);
  if (only) { uniforms.uOnly = { value: only.map }; uniforms.uOnlyAt = { value: only.at }; }
  const material = new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG, uniforms, fog: true, defines: only ? { ONLY_ON: 1 } : {},
    transparent: true, depthWrite: false, ...(mirror ? { blending: THREE.AdditiveBlending }
      : { blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor }),
    polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -8,
  });
  const mesh = new THREE.InstancedMesh(geometry, material, max);
  mesh.frustumCulled = false;
  mesh.renderOrder = 15;
  mesh.count = 0;
  mesh.visible = false;
  scene.add(mesh);
  let shown = true;
  const order = [];
  return {
    mesh,
    /** Feed this frame's lamps. wet 0..1 is the road wetness; 0 draws nothing. Never allocates once warm. */
    update(camera, lights, wet) {
      uniforms.uWet.value = wet;
      const cx = camera.position.x, cz = camera.position.z;
      let n = Math.min(lights.length, max);
      order.length = 0;
      for (let i = 0; i < lights.length; i++) order.push(i);
      if (lights.length > max) order.sort((a, b) => ((lights[a].x - cx) ** 2 + (lights[a].z - cz) ** 2) - ((lights[b].x - cx) ** 2 + (lights[b].z - cz) ** 2));
      for (let i = 0; i < n; i++) {
        const l = lights[order[i]];
        lamp.setXYZW(i, l.x, only ? 0 : l.y, l.z, l.h); // the map knows the ground
        tint.setXYZW(i, l.r, l.g, l.b, l.power);
        face.setXY(i, l.fx ?? 0, l.fz ?? 0);
      }
      lamp.needsUpdate = tint.needsUpdate = face.needsUpdate = n > 0;
      mesh.count = n;
      mesh.visible = shown && wet > 0 && n > 0;
    },
    setVisible(on) { shown = on; if (!on) mesh.visible = false; },
    dispose() {
      scene.remove(mesh);
      geometry.dispose();
      material.dispose();
      mesh.dispose();
    },
  };
}
