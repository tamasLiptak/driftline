// The two front side windows, rolled down together. The glass slides along the black post between door glass and quarter window,
// as in its guide; what has gone below the sill is simply not drawn. Three things ask the same question, "is there glass here?":
// the dark glass seen from outside (js/car/model.js), the rain drops (js/car/glassDrops.js) and the clear pane seen from the
// seat, made here. Everything is worked out from the outline of the windows in js/car/designs.js, so every car has it.
import * as THREE from 'three';

/** s from closed to open. */
export const TRAVEL = 3;
const RAMP = 0.18;      // s until the motor runs at full speed
const EDGES = 5;        // upper edges of a door glass at most
/** m the glass lies behind the skin (GLASS of js/car/glasshouse.js). */
const BEHIND = 0.006;

/** Declarations and doorGlass(place in body space): m down to the upper edge of the glass, below 0 where the glass has gone; 1 on any other glass. */
export const DOOR_GLSL = /* glsl */`
  uniform float uDoorDrop;            // m the glass has gone down
  uniform vec2 uDoorSlide;            // its way, upward (z, y)
  uniform vec3 uDoorPost;             // z and y of the foot of the post, z per m of height
  uniform vec3 uDoorEdge[${EDGES}];   // upper edges of the closed glass: outward normal (z, y), distance
  float doorGlass(vec3 at) {
    if (uDoorDrop <= 0.0 || at.z < uDoorPost.x + (at.y - uDoorPost.y) * uDoorPost.z) return 1.0;
    float shut = 1.0, now = 1.0;
    for (int i = 0; i < ${EDGES}; i++) {
      float e = uDoorEdge[i].z - dot(uDoorEdge[i].xy, at.zy);
      shut = min(shut, e);
      e -= uDoorDrop * dot(uDoorEdge[i].xy, uDoorSlide);
      float h = max(0.03 - abs(now - e), 0.0) / 0.03;
      now = min(now, e) - h * h * 0.0075;   // rounded corners
    }
    return shut < -0.015 ? 1.0 : now;   // ahead of the pillar: the windscreen
  }
`;

/** y of the outline at z on its lower (most = false) or upper side. */
function yAt(side, z, most) {
  const hits = [];
  side.forEach(([z0, y0], k) => {
    const [z1, y1] = side[(k + 1) % side.length];
    if ((z0 - z) * (z1 - z) <= 0 && z0 !== z1) hits.push(y0 + (y1 - y0) * (z - z0) / (z1 - z0));
  });
  return most ? Math.max(...hits) : Math.min(...hits);
}

/**
 * Where the door glass is and how it moves.
 * @param {{ openings: { side: number[][] }, post: { z: number[] } }} c design.cabin
 * @returns {{ slide: number[], post: number[], edges: number[][], full: number }} full: m until nothing is left above the sill
 */
export function doorPlan({ openings: { side }, post }) {
  const foot = [post.z[0], yAt(side, post.z[0], false)], head = [post.z[1], yAt(side, post.z[1], true)];
  const l = Math.hypot(head[0] - foot[0], head[1] - foot[1]), slide = [(head[0] - foot[0]) / l, (head[1] - foot[1]) / l];
  const mid = side.reduce((m, p) => [m[0] + p[0] / side.length, m[1] + p[1] / side.length], [0, 0]), edges = [];
  side.forEach((a, k) => {
    const b = side[(k + 1) % side.length], d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    let n = [(b[1] - a[1]) / d, (a[0] - b[0]) / d], c = n[0] * a[0] + n[1] * a[1];
    if (n[0] * mid[0] + n[1] * mid[1] > c) { n = [-n[0], -n[1]]; c = -c; }
    // Only what the glass leaves behind on its way down, and not the edges of the quarter window.
    if (n[0] * slide[0] + n[1] * slide[1] > 0.05 && Math.max(a[0], b[0]) > post.z[0]) edges.push([...n, c]);
  });
  let full = 0;
  const front = Math.max(...side.map((p) => p[0]));
  for (let k = 0; k <= 40; k++) {
    const z = foot[0] + (front - foot[0]) * k / 40, y = yAt(side, z, false);
    full = Math.max(full, Math.min(...edges.map(([nz, ny, c]) => (c - nz * z - ny * y) / (nz * slide[0] + ny * slide[1]))));
  }
  return { slide, post: [foot[0], foot[1], slide[0] / slide[1]], edges, full: full + 0.005 };
}

/** Uniforms of DOOR_GLSL for one car, windows closed. */
export function doorUniforms(c) {
  const p = doorPlan(c);
  return {
    full: p.full,
    uniforms: {
      uDoorDrop: { value: 0 }, uDoorSlide: { value: new THREE.Vector2(...p.slide) }, uDoorPost: { value: new THREE.Vector3(...p.post) },
      uDoorEdge: { value: Array.from({ length: EDGES }, (_, k) => new THREE.Vector3(...(p.edges[k] ?? [0, 0, 1]))) },
    },
  };
}

/** The dark glass seen from outside goes down as well. Before the first compile and before other patches of the material. */
export function openGlass(m, uniforms) {
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vDoorAt;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvDoorAt = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vDoorAt;\n${DOOR_GLSL}`)
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (doorGlass(vDoorAt) < 0.0) discard;');
  };
}

const VERT = /* glsl */`
  varying vec3 vDoorAt, vN, vV;
  void main() {
    vDoorAt = position;
    vec4 p = modelViewMatrix * vec4(position, 1.0);
    vN = normalMatrix * normal; vV = -p.xyz;
    gl_Position = projectionMatrix * p;
  }
`;
// Clear glass from inside: hardly there, a soft shine where one looks along it, and the ground edge, which catches the light.
const FRAG = /* glsl */`
  uniform vec3 uTint;
  varying vec3 vDoorAt, vN, vV;
  ${DOOR_GLSL}
  void main() {
    float e = doorGlass(vDoorAt);
    if (e < 0.0) discard;
    float f = 0.04 + 0.96 * pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 5.0), a = 0.09 + 0.45 * f;
    vec3 light = mix(uTint, vec3(dot(uTint, vec3(0.3, 0.6, 0.1))), 0.6), col = mix(vec3(0.008, 0.014, 0.012), light * 0.5, 0.45 * f / a);
    // The ground edge: a fine bright line, under it the green of the thickness of the glass.
    float w = fwidth(vDoorAt.y), line = 1.0 - smoothstep(0.0012, 0.0012 + w, e), body = 1.0 - smoothstep(0.0036, 0.0036 + w, e), rim = uDoorDrop > 0.0 ? 1.0 : 0.0;
    col = mix(col, light * vec3(0.1, 0.17, 0.14), body * rim); a = mix(a, 0.7, body * rim);
    gl_FragColor = vec4(mix(col, light * vec3(0.5, 0.6, 0.56), line * rim), mix(a, 0.85, line * rim));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/** Side windows of both sides, as buildGlasshouse() lays them: rings from the outline to the middle. */
function paneGeometry(cabin) {
  const line = cabin.sideLine, L = line.length, rings = [1, 0.9, 0.7, 0.4, 0.01], position = [], normal = [], index = [];
  const is = line.map((q) => q[0]), ci = (Math.min(...is) + Math.max(...is)) / 2, p = new THREE.Vector3(), u = new THREE.Vector3(), v = new THREE.Vector3(), o = new THREE.Vector3(), n = new THREE.Vector3();
  for (const s of [1, -1]) {
    const first = position.length / 3;
    for (const k of rings) for (const [qi, qt] of line) {
      const i = ci + (qi - ci) * k, t = 0.5 + (qt - 0.5) * k;
      cabin.point(i + 1.5, t, u).sub(cabin.point(i - 1.5, t, o)); cabin.point(i, t + 0.012, v).sub(cabin.point(i, t - 0.012, o));
      n.crossVectors(u, v).normalize(); cabin.point(i, t, p).addScaledVector(n, -BEHIND);
      position.push(p.x * s, p.y, p.z); normal.push(n.x * s, n.y, n.z);
    }
    for (let k = 0; k < rings.length - 1; k++) for (let q = 0; q < L; q++) {
      const a = first + k * L + q, b = first + k * L + (q + 1) % L;
      index.push(a, b, b + L, a, b + L, a + L);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  g.setIndex(index);
  return g;
}

/** Where the windows are and where they go, without any picture. */
export function createWindowMotor() {
  let open = 0, dir = 0, last = -1, run = 0;
  return {
    /** 0 closed .. 1 open. */
    get open() { return open; },
    /** 1 going down, -1 going up, 0 standing. */
    get moving() { return dir; },
    /** The switch: runs to the end; pressed on the way it stops, and the next time the window goes back. */
    press() {
      if (dir) { dir = 0; return; }
      dir = last = open >= 1 ? -1 : open <= 0 ? 1 : -last;
      run = 0;
    },
    /** Closed at once, for a new run. */
    close() { open = 0; dir = 0; last = -1; run = 0; },
    update(dt) {
      if (!dir || !(dt > 0)) return;
      run = Math.min(1, run + dt / RAMP);
      open += dir * run * dt / TRAVEL;
      if (open <= 0 || open >= 1) { open = open >= 1 ? 1 : 0; dir = 0; }
    },
  };
}

/**
 * @param {THREE.Object3D} parent the car model group
 * @param {{ cabin: object }} seat cabin of buildGlasshouse()
 * @param {{ full: number, uniforms: object }} door doorUniforms() of the car
 */
export function createDoorWindows(parent, { cabin }, door) {
  const motor = createWindowMotor(), tint = { value: new THREE.Color('#aab4c0') };
  const geometry = paneGeometry(cabin);
  const material = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: { ...door.uniforms, uTint: tint }, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'doorPane';
  mesh.renderOrder = 20; // before the drops on it
  mesh.frustumCulled = false;
  mesh.visible = false;
  parent.add(mesh);
  const show = () => { door.uniforms.uDoorDrop.value = motor.open * door.full; };
  return {
    mesh,
    get open() { return motor.open; },
    get moving() { return motor.moving; },
    press() { motor.press(); },
    close() { motor.close(); show(); },
    update(dt) { if (motor.moving) { motor.update(dt); show(); } },
    /** Light outside: the shine on the glass. */
    setTint(c) { tint.value.set(c); },
    /** From the seat only. */
    setVisible(on) { mesh.visible = on; },
    dispose() { parent.remove(mesh); geometry.dispose(); material.dispose(); },
  };
}
