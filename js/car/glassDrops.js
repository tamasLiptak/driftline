// Rain on the car's glass, seen from the cockpit: small drops on the windscreen and the side windows, water that
// runs down when parked and streams back when driving, and wipers that clear the windscreen. One mesh lies on
// the glasshouse itself; a procedural shader draws everything, so there is no picture to load. A drop is a lens:
// it shows the scene behind the glass small and upside down, from a little copy of the last frame (js/fx/post.js view).
import * as THREE from 'three';
import { DOOR_GLSL } from './doorWindows.js';

/** Wiper sweep in the plane of the glass: angle from "lying toward the passenger" (rad), at rest and at the end. */
const REST = 0.035, END = 1.72;

/**
 * One wiper cycle for a rain strength: time up and down (sweep) and time until the next start (period), in s.
 * @param {number} intensity 0..1
 */
export function wiperTiming(intensity) {
  const k = Math.min(1, Math.max(0, intensity));
  const sweep = 1.35 - 0.35 * k;
  return { sweep, period: sweep + 6 * Math.pow(1 - k, 1.6) };
}

const VERT = /* glsl */`
  attribute vec3 aGlass;            // metres along the glass (to the left on the windscreen, rearward on a side), metres up, 1 = side
  varying vec3 vGlass;
  varying vec4 vClip;
  varying vec3 vDoorAt;
  void main() {
    vGlass = aGlass;
    vDoorAt = position;
    vClip = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    gl_Position = vClip;
  }
`;

const FRAG = /* glsl */`
  uniform float uTime, uRain, uDown, uBack, uFast, uFill, uHasScene;
  uniform vec3 uTint, uWipe;        // uWipe: time in the cycle, period, sweep
  uniform vec4 uArmA, uArmB;        // pivot x, y, blade start, blade end (m)
  uniform sampler2D uScene;
  varying vec3 vGlass;
  varying vec4 vClip;
  varying vec3 vDoorAt;
  ${DOOR_GLSL}
  float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }

  // Single drops on a grid: each lands, sits for a while, dries and lands elsewhere. Returns lens normal and cover.
  vec3 beads(vec2 m, float cell, float seed, float dens, vec2 size, float since) {
    vec2 q = m / cell + seed * 13.7, id = floor(q), f = fract(q) - 0.5;
    float h = h21(id + seed * 17.0);
    if (h > dens) return vec3(0.0);
    float h2 = h21(id + 5.3), life = 5.0 + 9.0 * h2, t = uTime / life + h * 31.0, turn = floor(t);
    float age = min(fract(t) * life, since - h21(id + 9.1) * uFill);
    if (age < 0.0) return vec3(0.0);
    vec2 c = (vec2(h21(id + turn * 1.7 + 3.1), h21(id + turn * 2.3 + 7.7)) - 0.5) * 0.6;
    float r = mix(size.x, size.y, h2 * h2) * smoothstep(-0.03, 0.05, age) * (1.0 - smoothstep(0.75, 1.0, fract(t)));
    vec2 d = (f - c) / max(r, 0.001);
    float a = atan(d.y, d.x + 1e-5);
    float l = length(d) * (1.0 + 0.16 * sin(a * 2.0 + h2 * 40.0) + 0.09 * sin(a * 3.0 + h * 90.0));
    if (l > 1.0) return vec3(0.0);
    return vec3(d, 1.0 - smoothstep(0.75, 1.0, l));
  }

  // Water running along +y of m: in some lanes a drop moves by fits and starts and leaves a thin broken trail.
  vec3 runners(vec2 m, float lane, float len, float dens, float seed, float run) {
    float id = floor(m.x / lane), h = h21(vec2(id, seed)), h2 = h21(vec2(id + 0.5, seed + 3.0));
    if (h > dens) return vec3(0.0);
    float s = run * (0.6 + 0.8 * h2) / len + h2 * 9.0;
    s += 0.13 * sin(s * 6.283) + 0.05 * sin(s * 14.0 + h * 9.0);
    float f = fract(m.y / len - s + h * 5.0);
    float path = ((h2 - 0.5) * 0.4 + 0.14 * sin(m.y * 41.0 + h * 40.0) + 0.06 * sin(m.y * 103.0 + h2 * 40.0)) * lane;
    float x = (fract(m.x / lane) - 0.5) * lane - path, y = (f - 0.8) * len, r = 0.0022 + 0.0016 * h2;
    vec2 d = vec2(x, y * (y > 0.0 ? 1.0 : 0.55)) / r;
    float l = length(d);
    if (l < 1.0) return vec3(d, 1.0 - smoothstep(0.75, 1.0, l));
    if (y > 0.0) return vec3(0.0);
    // Trail: thins out behind the drop and breaks into beads.
    float fade = clamp(1.0 + y / (0.78 * len), 0.0, 1.0), w = r * (0.25 + 0.4 * fade);
    float bead = h21(vec2(id, floor(m.y / 0.007)));
    w *= mix(smoothstep(0.45, 0.6, bead), 1.0, smoothstep(0.75, 1.0, fade));
    w = max(w, 1e-5);          // never 0: x / w would put a NaN into the bloom
    float k = abs(x) / w;
    return k > 1.0 ? vec3(0.0) : vec3(x / w, 0.0, (1.0 - smoothstep(0.6, 1.0, k)) * smoothstep(0.0, 0.5, fade) * 0.45);
  }

  // Seconds since a blade last passed this place; large where no blade reaches.
  float sinceWipe(vec2 m, vec4 arm) {
    vec2 v = m - arm.xy;
    float r = length(v), x = (atan(v.y, -v.x) - ${REST.toFixed(3)}) / ${(END - REST).toFixed(3)};
    if (r < arm.z || r > arm.w || x < 0.0 || x > 1.0) return 1e3;
    float up = acos(1.0 - 2.0 * x) / 6.28318 * uWipe.z, back = uWipe.z - up;
    return uWipe.x > back ? uWipe.x - back : uWipe.x > up ? uWipe.x - up : uWipe.x + uWipe.y - back;
  }
  // Rubber blade and the arm that carries it, as a dark shape on the glass.
  float blade(vec2 m, vec4 arm) {
    float a = ${REST.toFixed(3)} + ${(END - REST).toFixed(3)} * (uWipe.x < uWipe.z ? 0.5 - 0.5 * cos(6.28318 * uWipe.x / uWipe.z) : 0.0);
    vec2 v = m - arm.xy, d = vec2(-cos(a), sin(a)), n = vec2(d.y, -d.x);
    float along = dot(v, d), across = dot(v, n), e = max(fwidth(across), 0.0004);
    float rubber = smoothstep(0.0036 + e, 0.0036 - e, abs(across)) * step(arm.z, along) * step(along, arm.w);
    float mid = (arm.z + arm.w) * 0.5, k = clamp(along / mid, 0.0, 1.0);
    float rod = smoothstep(0.0048 - 0.002 * k + e, 0.0048 - 0.002 * k - e, abs(across + 0.016 * (1.0 - k))) * step(0.0, along) * step(along, mid);
    return max(rubber, rod);
  }

  // Keep the larger cover: drops lie side by side, they do not add up.
  vec3 over(vec3 a, vec3 b) { return b.z > a.z ? b : a; }

  void main() {
    vec2 m = vGlass.xy;
    bool side = vGlass.z > 0.5;
    if (side && doorGlass(vDoorAt) < 0.0) discard;  // rolled down
    float since = 1e3, arms = 0.0;
    if (!side) {
      since = min(sinceWipe(m, uArmA), sinceWipe(m, uArmB));
      arms = max(blade(m, uArmA), blade(m, uArmB));
    }
    float wet = 0.35 + 0.65 * uRain;
    vec3 w = beads(m, 0.0135, 0.0, 0.5 * wet, vec2(0.07, 0.17), since);
    w = over(w, beads(m, 0.037, 1.0, 0.42 * wet, vec2(0.05, 0.12), since));
    if (side) {
      // Parked: straight down. Driving: the wind drags the water back and a little down.
      vec3 a = runners(vec2(m.x, -m.y), 0.034, 0.34, 0.5 * wet, 1.0, uDown);
      w = over(w, vec3(a.x, -a.y, a.z * (1.0 - smoothstep(0.25, 0.6, uFast))));
      const vec2 D = vec2(0.971, -0.239);
      vec3 b = runners(vec2(dot(m, vec2(-D.y, D.x)), dot(m, D)), 0.021, 0.42, 0.62 * wet, 2.0, uBack);
      w = over(w, vec3(b.x * vec2(-D.y, D.x) + b.y * D, b.z * smoothstep(0.35, 0.75, uFast)));
    } else {
      float grown = smoothstep(0.15, 0.7, since);
      vec3 a = runners(vec2(m.x, -m.y), 0.05, 0.4, 0.4 * wet, 1.0, uDown);
      w = over(w, vec3(a.x, -a.y, a.z * grown * (1.0 - smoothstep(0.15, 0.45, uFast))));
      vec3 b = runners(m, 0.046, 0.3, 0.4 * wet, 2.0, uBack * 0.6);
      w = over(w, vec3(b.xy, b.z * grown * smoothstep(0.4, 0.8, uFast)));
    }
    float cover = w.z;
    if (cover + arms < 0.004) discard;
    float l2 = min(dot(w.xy, w.xy), 1.0);
    // The lens: scene behind the glass, upside down. Without a copy of the frame, light below and dark above.
    // It looks around the horizon, so it never picks up the dark cabin at the edges of the screen.
    vec2 at = vClip.xy / vClip.w * 0.5 + 0.5;
    at = vec2(mix(at.x, 0.5, side ? 0.0 : 0.3), mix(at.y, 0.6, 0.55)) - w.xy * vec2(0.05, 0.1);
    vec3 col = mix(uTint * (0.75 - 0.45 * w.y), texture2D(uScene, clamp(at, 0.01, 0.99)).rgb * 1.06, uHasScene);
    col *= 1.0 - 0.28 * l2 * l2;                       // darker toward the rim
    col += uTint * 0.5 * smoothstep(0.32, 0.0, length(w.xy - vec2(-0.3, 0.42)));
    col = mix(col, vec3(0.006), arms);
    gl_FragColor = vec4(col, max(cover * 0.86, arms));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/** Sheets on the glasshouse: windscreen, then every side window on both sides, with coordinates in metres. */
function glassGeometry(cabin) {
  const position = [], glass = [], index = [], p = new THREE.Vector3(), q = new THREE.Vector3();
  const sheet = (i0, i1, side) => {
    const cols = Math.max(4, Math.ceil(Math.abs(i1 - i0) / 6)), rows = 8, first = position.length / 3;
    // Rearward distance runs on over the pillars, so all windows of a side share one coordinate.
    for (let c = 0; c <= cols; c++) {
      const i = i0 + (i1 - i0) * c / cols;
      let up = 0;
      for (let r = 0; r <= rows; r++) {
        cabin.point(i, 0.03 + 0.92 * r / rows, p);
        if (r) up += p.distanceTo(q);
        q.copy(p);
        position.push(p.x, p.y, p.z);
        glass.push(side ? z0 - p.z : p.x, up, side ? 1 : 0);
        if (c < cols && r < rows) { const a = first + c * (rows + 1) + r, b = a + rows + 1; index.push(a, b, b + 1, a, b + 1, a + 1); }
      }
    }
  };
  const z0 = cabin.point(cabin.pillarA[1], 0.03, p).z;
  sheet(-cabin.pillarA[0], cabin.pillarA[0], false);
  for (const [a, b] of cabin.windows) for (const s of [1, -1]) sheet(a * s, b * s, true);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('aGlass', new THREE.Float32BufferAttribute(glass, 3));
  g.setIndex(index);
  return g;
}

/**
 * @param {THREE.Object3D} parent the car model group (car space: +x left, +y up, +z forward)
 * @param {{cabin: {point(i: number, t: number, out: THREE.Vector3): THREE.Vector3, pillarA: number[], windows: number[][]}}} seat
 *   cabin measurements from buildModel; `cabin` is the glasshouse of js/car/shell.js buildCabin
 * @param {object} door uniforms of js/car/doorWindows.js: no drops where the side window is rolled down
 * @returns {{update(dt: number, intensity: number, speed: number): void, setVisible(on: boolean): void,
 *   setTint(c: THREE.ColorRepresentation): void, setScene(t: THREE.Texture|null): void, dispose(): void, mesh: THREE.Mesh}}
 */
export function createGlassDrops(parent, { cabin }, door) {
  const geometry = glassGeometry(cabin);
  // Two wipers, the driver's one sweeping up to the left pillar; as long as the glass is high.
  const corner = cabin.point(cabin.pillarA[0], 0.03, new THREE.Vector3()), foot = cabin.point(0, 0.03, new THREE.Vector3());
  const half = Math.abs(corner.x), high = foot.distanceTo(cabin.point(0, 0.95, new THREE.Vector3()));
  const reach = Math.min(high * 0.97, half * 0.98);
  const uniforms = {
    uTime: { value: 0 }, uRain: { value: 0 }, uDown: { value: 0 }, uBack: { value: 0 }, uFast: { value: 0 }, uFill: { value: 3 },
    uWipe: { value: new THREE.Vector3(0, 2, 1) },
    uArmA: { value: new THREE.Vector4(half * 0.76, -0.01, reach * 0.16, reach) },
    uArmB: { value: new THREE.Vector4(-half * 0.12, -0.01, reach * 0.16, reach * 0.94) },
    uTint: { value: new THREE.Color('#aab4c0') }, uScene: { value: null }, uHasScene: { value: 0 }, ...door,
  };
  const material = new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG, uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.renderOrder = 21;             // on the glass, so over the rain behind it
  mesh.frustumCulled = false;
  mesh.visible = false;
  parent.add(mesh);
  let shown = true;
  return {
    mesh,
    /** Called at the start of every wiper sweep with its length in s (the wiper sound), or null. */
    onWipe: null,
    /** intensity 0..1 (rain strength), speed m/s. Safe with dt = 0. */
    update(dt, intensity, speed) {
      const k = Math.min(1, Math.max(0, intensity)), v = Math.abs(speed);
      uniforms.uRain.value = k;
      mesh.visible = shown && k > 0;
      if (!mesh.visible || !(dt > 0)) return;
      uniforms.uTime.value = (uniforms.uTime.value + dt) % 3600;
      const fast = Math.min(1, Math.max(0, (v - 4) / 18));
      uniforms.uFast.value += (fast - uniforms.uFast.value) * (1 - Math.exp(-2.5 * dt));
      uniforms.uDown.value = (uniforms.uDown.value + dt * (0.03 + 0.05 * k)) % 1000;
      uniforms.uBack.value = (uniforms.uBack.value + dt * (0.05 + Math.min(v, 60) * 0.009)) % 1000;
      uniforms.uFill.value = 5.5 - 3.7 * k;
      const { sweep, period } = wiperTiming(k);
      const was = uniforms.uWipe.value.x, now = (was + dt) % period;
      uniforms.uWipe.value.set(now, period, sweep);
      if (was === 0 || now < was) this.onWipe?.(sweep);
    },
    setVisible(on) { shown = on; if (!on) mesh.visible = false; },
    /** Light outside: highlights on the drops, and their colour while there is no picture of the scene. */
    setTint(c) { uniforms.uTint.value.set(c); },
    /** Small copy of the last frame (linear light) that the drops bend, or null. */
    setScene(t) { uniforms.uScene.value = t; uniforms.uHasScene.value = t ? 1 : 0; },
    dispose() {
      parent.remove(mesh);
      geometry.dispose();
      material.dispose();
    },
  };
}
