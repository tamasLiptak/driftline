// Rain drops on the windscreen, seen from the cockpit. One quad just inside the glass, from the dash top up to
// the header; a procedural shader draws the drops, so there is no texture to upload. Standing still, drops
// land, sit and fade; driving, they run up and away.
import * as THREE from 'three';

const VERT = /* glsl */`
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FRAG = /* glsl */`
  uniform float uTime, uRain, uRun;
  uniform vec2 uSize;               // quad size in metres
  uniform vec3 uTint;
  varying vec2 vUv;
  float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  // One layer of drops on a grid of cells \`cell\` metres wide; returns (coverage, light): a drop is a small lens
  // that shows the bright sky upside down, so its lower half is light and its upper half darker.
  vec2 layer(vec2 m, float cell, float seed) {
    vec2 q = m / cell;
    q.y -= uRun * (1.0 + seed);                 // driving: the whole layer runs up the glass
    vec2 id = floor(q), f = fract(q) - 0.5;
    float h = h21(id + seed * 17.0);
    if (h > uRain * 0.55) return vec2(0.0);
    float life = fract(uTime * (0.12 + 0.2 * h) + h * 7.0);   // lands, sits, dries
    float a = smoothstep(0.0, 0.05, life) * (1.0 - smoothstep(0.55, 1.0, life));
    vec2 c = (vec2(h21(id + 3.1), h21(id + 7.7)) - 0.5) * 0.5;
    float r = 0.1 + 0.16 * h21(id + 1.3);
    vec2 d = f - c;
    d.y *= 1.15;                                  // a little flattened by gravity
    float l = length(d);
    float drop = smoothstep(r, r * 0.8, l) * a;
    float light = smoothstep(r * 0.2, -r * 0.8, d.y) * 0.7;
    float spark = smoothstep(r * 0.28, 0.0, length(d - vec2(-0.35, 0.4) * r));
    return vec2(drop, (light + spark) * drop);
  }
  void main() {
    vec2 m = vUv * uSize;
    vec2 a = layer(m, 0.035, 0.0) + layer(m + 0.37, 0.055, 1.0) * 0.8 + layer(m + 1.1, 0.022, 2.0) * 0.6;
    float cover = clamp(a.x, 0.0, 1.0), glint = clamp(a.y, 0.0, 1.0);
    // Drops darken the view a little and catch light on one edge.
    vec3 col = mix(uTint * 0.45, uTint * 1.5, glint);
    float alpha = cover * 0.42;
    // Fade at the edges of the quad, where the real glass curves away.
    alpha *= smoothstep(0.0, 0.06, vUv.x) * smoothstep(1.0, 0.94, vUv.x) * smoothstep(0.0, 0.05, vUv.y) * smoothstep(1.0, 0.95, vUv.y);
    gl_FragColor = vec4(col, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/**
 * @param {THREE.Object3D} parent the car model group (car space: +x left, +y up, +z forward)
 * @param {{header: THREE.Vector3, dashTop: number, outline: number[][]}} seat cabin measurements from buildModel
 * @returns {{update(dt: number, intensity: number, speed: number): void, setTint(c: THREE.ColorRepresentation): void, dispose(): void, mesh: THREE.Mesh}}
 */
export function createGlassDrops(parent, seat) {
  const half = seat.outline[seat.outline.length - 1][0] - 0.03;
  const zLow = seat.outline[0][1] - 0.03, yLow = seat.dashTop;
  const zTop = seat.header.z - 0.03, yTop = seat.header.y - 0.02;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([
    half, yLow, zLow, -half, yLow, zLow, -half, yTop, zTop, half, yTop, zTop,
  ], 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  const slant = Math.hypot(yTop - yLow, zTop - zLow);
  const uniforms = {
    uTime: { value: 0 }, uRain: { value: 0 }, uRun: { value: 0 },
    uSize: { value: new THREE.Vector2(half * 2, slant) }, uTint: { value: new THREE.Color('#aab4c0') },
  };
  const material = new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG, uniforms,
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.renderOrder = 7;              // after the cockpit's own glass
  mesh.frustumCulled = false;
  mesh.visible = false;
  parent.add(mesh);
  let shown = true;
  return {
    mesh,
    /** intensity 0..1 (rain strength), speed m/s. Safe with dt = 0. */
    update(dt, intensity, speed) {
      uniforms.uRain.value = Math.min(1, Math.max(0, intensity));
      mesh.visible = shown && uniforms.uRain.value > 0;
      if (!mesh.visible || !(dt > 0)) return;
      uniforms.uTime.value = (uniforms.uTime.value + dt) % 1000;
      // Drops start to run at walking pace and stream at speed.
      uniforms.uRun.value = (uniforms.uRun.value + dt * Math.max(0, Math.abs(speed) - 3) * 0.25) % 1000;
    },
    setVisible(on) { shown = on; if (!on) mesh.visible = false; },
    setTint(c) { uniforms.uTint.value.set(c); },
    dispose() {
      parent.remove(mesh);
      geometry.dispose();
      material.dispose();
    },
  };
}
