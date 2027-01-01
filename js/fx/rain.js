// Falling rain and its splashes. The streaks are thin quads in two boxes that follow the camera (many close
// drops, fewer far ones); the GPU moves and wraps every drop. A streak is what a camera sees while its shutter
// is open: the path of the drop relative to the camera, so rain slants and stretches toward a fast car.
// Splashes are short rings and crowns on the ground around the camera. Two draw calls, fixed pools per tier.
import * as THREE from 'three';

/** Streaks per graphics tier, at full strength. */
export const RAIN_COUNTS = Object.freeze({ low: 4000, medium: 9000, high: 14000, ultra: 18000 });
/** Splashes per graphics tier, at full strength. */
const SPLASH_COUNTS = Object.freeze({ low: 300, medium: 800, high: 1300, ultra: 1700 });
/** Fall speed (m/s; a little above nature, a screen shows less of it), wind at full strength (m/s), shutter (s). */
const FALL = 21, WIND = 8, SHUTTER = 0.019;
/** Splash life (s) and reach ahead of the camera (m). */
const LIFE = 0.24, REACH = 21;
/** Camera speed above this is a cut, not a drive (m/s). */
const CUT = 140;

/** Headlight beam in the air: how much light a point gets, 0..1. */
const BEAM = /* glsl */`
  uniform vec3 uBeamPos, uBeamDir;
  uniform float uBeam;
  float beamAt(vec3 p) {
    vec3 l = p - uBeamPos;
    float d = length(l);
    return uBeam * smoothstep(0.80, 0.97, dot(l / max(d, 0.01), uBeamDir)) * exp(-d * 0.075) * smoothstep(0.3, 2.0, d);
  }
`;

const VERT = /* glsl */`
  attribute vec4 aDrop;            // xyz: place in the box 0..1, w: seed
  uniform vec3 uCam, uCamVel, uAhead;
  uniform vec2 uWind, uDrift;
  uniform float uFallen, uNear;
  uniform vec4 uRoof, uRoofSize;   // a hall over the road: middle x z, direction of its long side; half length, half width, height
  varying vec2 vUv;
  varying float vFade, vLit;
  ${BEAM}
  #include <fog_pars_vertex>
  void main() {
    float far = step(0.6, aDrop.w), seed = fract(aDrop.w * 37.0);
    float box = mix(15.0, 46.0, far), pace = 0.82 + 0.36 * seed;
    // Most of the box lies in front of the camera, where it is seen.
    vec3 mid = uCam + uAhead * box * 0.34;
    vec3 p = aDrop.xyz * box + vec3(uDrift.x, -uFallen * pace, uDrift.y);
    p = mod(p - mid + box * 0.5, box) + mid - box * 0.5;
    vec3 path = (vec3(uWind.x, -${FALL.toFixed(1)} * pace, uWind.y) - uCamVel) * ${SHUTTER};
    float len = length(path);
    vec3 dir = path / max(len, 0.0001);
    len = min(len, 1.5);
    vec3 toCam = cameraPosition - p;
    float dist = length(toCam);
    vec3 side = normalize(cross(dir, toCam / max(dist, 0.001)) + vec3(1e-5));
    // Never thinner than about a pixel: a far streak gets fainter instead of flickering.
    float width = mix(0.0045, 0.008, seed), pixel = 1.7 * dist / (projectionMatrix[1][1] * 540.0);
    vec3 world = p - dir * position.y * len + side * position.x * max(width, pixel);
    vUv = vec2(position.x + 0.5, position.y);
    vFade = smoothstep(uNear, uNear + 2.2, dist) * (1.0 - smoothstep(box * 0.42, box * 0.62, dist))
      * clamp(1.4 * width / pixel, 0.32, 1.0) * (0.55 + 0.45 * seed);
    vLit = beamAt(p);
    vec4 mvPosition = viewMatrix * vec4(world, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    vec2 under = p.xz - uRoof.xy;
    if (abs(dot(under, uRoof.zw)) < uRoofSize.x && abs(under.y * uRoof.z - under.x * uRoof.w) < uRoofSize.y && p.y < uRoofSize.z) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    #include <fog_vertex>
  }
`;

const FRAG = /* glsl */`
  uniform vec3 uColor;
  uniform float uAlpha;
  varying vec2 vUv;
  varying float vFade, vLit;
  #include <fog_pars_fragment>
  void main() {
    float across = 1.0 - abs(vUv.x * 2.0 - 1.0);
    float along = smoothstep(0.0, 0.12, vUv.y) * (1.0 - smoothstep(0.35, 1.0, vUv.y));
    gl_FragColor = vec4(uColor + vec3(1.0, 0.92, 0.78) * vLit, min(1.0, uAlpha * (1.0 + 1.6 * vLit)) * across * along * vFade);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`;

const SPLASH_VERT = /* glsl */`
  attribute vec4 aSpot;            // xyz: place on the ground, w: time of the hit
  uniform float uTime;
  varying vec2 vUv;
  varying float vAge, vSeed, vUp, vFade, vLit;
  ${BEAM}
  #include <fog_pars_vertex>
  void main() {
    vAge = clamp((uTime - aSpot.w) / ${LIFE}, 0.0, 1.0);
    vSeed = fract(aSpot.x * 7.13 + aSpot.z * 3.71);
    vUp = position.z;
    vUv = position.xy;
    float size = 0.03 + 0.05 * vSeed * vSeed;
    vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
    vec3 world = aSpot.xyz + (vUp > 0.5
      ? right * position.x * size * 0.8 + vec3(0.0, (position.y * 0.5 + 0.5) * size * 1.7, 0.0)
      : vec3(position.x, 0.0, position.y) * size);
    float dist = distance(cameraPosition, aSpot.xyz);
    vFade = (1.0 - smoothstep(${(REACH * 0.55).toFixed(1)}, ${REACH.toFixed(1)}, dist)) * step(0.0, aSpot.w) * step(vAge, 0.999);
    vLit = beamAt(aSpot.xyz + vec3(0.0, 0.3, 0.0));
    vec4 mvPosition = viewMatrix * vec4(world, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;

const SPLASH_FRAG = /* glsl */`
  uniform vec3 uColor;
  uniform float uAlpha;
  varying vec2 vUv;
  varying float vAge, vSeed, vUp, vFade, vLit;
  #include <fog_pars_fragment>
  void main() {
    float a = 0.0;
    if (vUp > 0.5) {
      // Crown: four droplets thrown up and out, each on its own arc.
      vec2 p = vec2(vUv.x, vUv.y * 0.5 + 0.5);
      for (int i = 0; i < 4; i++) {
        float k = fract(vSeed * 13.0 + float(i) * 0.37);
        vec2 c = vec2((float(i) - 1.5) * 0.6 * vAge * (0.5 + k), (1.2 + 2.2 * k) * vAge * (1.0 - vAge));
        a += smoothstep(0.13, 0.03, length(p - c));
      }
      a *= 1.0 - vAge * 0.6;
    } else {
      float r = length(vUv);
      a = smoothstep(0.14, 0.0, abs(r - vAge * 0.85)) * (1.0 - vAge) * 0.4;
    }
    gl_FragColor = vec4(uColor + vec3(1.0, 0.92, 0.78) * vLit, min(a, 1.0) * vFade * min(1.0, uAlpha * (1.0 + 1.6 * vLit)));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`;

/**
 * @param {THREE.Scene} scene
 * @param {{tier?: 'low'|'medium'|'high', color?: THREE.ColorRepresentation, random?: () => number,
 *   groundAt?: (x: number, z: number) => number}} [opts] groundAt: ground height; without it there are no splashes. roof: it is dry below { x, z, dx, dz (direction of its length), long, wide, high }
 * @returns {{update(dt: number, camera: THREE.Camera, intensity: number, wind: number): void, setVisible(on: boolean): void,
 *   setColor(c: THREE.ColorRepresentation): void, setInside(on: boolean): void,
 *   setBeam(pos: {x,y,z}, dir: {x,y,z}, power: number): void, dispose(): void,
 *   count: number, mesh: THREE.InstancedMesh, splashes: THREE.InstancedMesh|null}}
 */
export function createRain(scene, { tier = 'medium', color = '#a9b3bf', random = Math.random, groundAt = null, roof = null } = {}) {
  const count = RAIN_COUNTS[tier] ?? RAIN_COUNTS.medium;
  // Shared by both materials: colour, strength and the headlight beam.
  const shared = {
    uColor: { value: new THREE.Color(color) }, uAlpha: { value: 0.4 },
    uBeamPos: { value: new THREE.Vector3() }, uBeamDir: { value: new THREE.Vector3(0, 0, 1) }, uBeam: { value: 0 },
  };
  const materialOf = (vertexShader, fragmentShader, own) => new THREE.ShaderMaterial({
    vertexShader, fragmentShader, fog: true, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...shared, ...own },
  });
  const uniforms = {
    uCam: { value: new THREE.Vector3() }, uCamVel: { value: new THREE.Vector3() }, uAhead: { value: new THREE.Vector3() },
    uWind: { value: new THREE.Vector2() }, uDrift: { value: new THREE.Vector2() }, uFallen: { value: 0 }, uNear: { value: 1.2 },
    uRoof: { value: new THREE.Vector4(roof?.x ?? 0, roof?.z ?? 0, roof?.dx ?? 1, roof?.dz ?? 0) }, uRoofSize: { value: new THREE.Vector4(roof?.long / 2 || 0, roof?.wide / 2 || 0, roof?.high ?? 0, 0) },
  };
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  const drops = new Float32Array(count * 4);
  for (let i = 0; i < drops.length; i++) drops[i] = random();
  geometry.setAttribute('aDrop', new THREE.InstancedBufferAttribute(drops, 4));
  const material = materialOf(VERT, FRAG, uniforms);
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  mesh.frustumCulled = false;      // the box always surrounds the camera
  mesh.renderOrder = 20;           // after the sky dome and the opaque world
  mesh.visible = false;
  mesh.name = 'rain';
  scene.add(mesh);

  let splashes = null, spots = null;
  const time = { value: 0 };
  if (groundAt) {
    const n = SPLASH_COUNTS[tier] ?? SPLASH_COUNTS.medium, g = new THREE.InstancedBufferGeometry();
    // Two quads per splash: the ring on the ground (z = 0) and the crown facing the camera (z = 1).
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0, -1, -1, 1, 1, -1, 1, 1, 1, 1, -1, 1, 1], 3));
    g.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
    spots = new THREE.InstancedBufferAttribute(new Float32Array(n * 4).fill(-1), 4);
    spots.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aSpot', spots);
    splashes = new THREE.InstancedMesh(g, materialOf(SPLASH_VERT, SPLASH_FRAG, { uTime: time }), n);
    splashes.frustumCulled = false;
    splashes.renderOrder = 19;
    splashes.visible = false;
    splashes.name = 'rain splashes';
    scene.add(splashes);
  }

  let shown = true, primed = false;
  // Wind blows from one fixed side, so a storm's slant stays steady; gusts only change its strength.
  const windDir = new THREE.Vector2(0.8, 0.6), last = new THREE.Vector3(), vel = new THREE.Vector3(), ahead = uniforms.uAhead.value;

  /** Splashes that are over hit the ground again somewhere in front of the camera. */
  function land(camera, k) {
    const a = spots.array, n = Math.round((a.length / 4) * k), now = time.value, v = uniforms.uCamVel.value;
    splashes.count = n;
    const heading = Math.atan2(ahead.x, ahead.z), x0 = camera.position.x + v.x * LIFE * 0.5, z0 = camera.position.z + v.z * LIFE * 0.5;
    for (let i = 0; i < n; i++) {
      const o = i * 4;
      if (a[o + 3] >= 0 && now - a[o + 3] < LIFE && a[o + 3] <= now) continue;
      const r = 1.5 + (REACH - 3) * Math.pow(random(), 0.75), t = heading + (random() - 0.5) * 2.1;
      const x = x0 + Math.sin(t) * r, z = z0 + Math.cos(t) * r;
      a[o] = x; a[o + 1] = groundAt(x, z) + 0.015; a[o + 2] = z;
      a[o + 3] = now - random() * LIFE * 0.4;   // not all in step
    }
    spots.needsUpdate = true;
  }

  return {
    count,
    mesh,
    splashes,
    /** intensity 0..1 scales the drawn drops; wind 0..1 slants them. Safe with dt = 0. */
    update(dt, camera, intensity, wind) {
      const k = Math.min(1, Math.max(0, intensity));
      mesh.count = Math.round(count * k);
      mesh.visible = shown && mesh.count > 0;
      if (splashes) splashes.visible = mesh.visible;
      if (!mesh.visible) return;
      uniforms.uCam.value.copy(camera.position);
      camera.getWorldDirection(ahead);
      ahead.y = 0;
      if (ahead.lengthSq() > 1e-6) ahead.normalize();
      if (dt > 0) {
        time.value = time.value > 1000 ? LIFE : time.value + dt;
        if (primed) {
          vel.subVectors(camera.position, last).divideScalar(dt);
          if (vel.length() < CUT) uniforms.uCamVel.value.lerp(vel, 1 - Math.exp(-14 * dt));
        }
        last.copy(camera.position);
        primed = true;
        const t = time.value, gust = 1 + 0.35 * wind * (Math.sin(t * 0.9) + 0.6 * Math.sin(t * 2.3 + 1));
        uniforms.uWind.value.copy(windDir).multiplyScalar(WIND * wind * gust);
        uniforms.uDrift.value.addScaledVector(uniforms.uWind.value, dt);
        uniforms.uFallen.value = (uniforms.uFallen.value + dt * FALL) % 20000;
        if (splashes) land(camera, k);
      }
      shared.uAlpha.value = 0.34 + 0.2 * k;
    },
    setVisible(on) { shown = on; if (!on) { mesh.visible = false; if (splashes) splashes.visible = false; } },
    /** Inside a car (cockpit view) no rain is drawn closer than the roof and bonnet reach. */
    setInside(on) { uniforms.uNear.value = on ? 2.6 : 1.2; },
    setColor(c) { shared.uColor.value.set(c); },
    /** Headlights that light the drops: lamp position, unit direction, power 0..1. */
    setBeam(pos, dir, power) {
      shared.uBeamPos.value.set(pos.x, pos.y, pos.z);
      shared.uBeamDir.value.set(dir.x, dir.y, dir.z);
      shared.uBeam.value = power;
    },
    dispose() {
      for (const m of splashes ? [mesh, splashes] : [mesh]) {
        scene.remove(m);
        m.geometry.dispose();
        m.material.dispose();
        m.dispose();
      }
    },
  };
}
