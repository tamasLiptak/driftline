// The garage hall: a tuner workshop at night around the turntable. The room is built in code (furniture: hallProps.js)
// and lit once, on the graphics card, when the garage opens for the first time: every light in it is an area light, a small
// shader follows rays from each point of floor, walls and furniture to the lamps and once around the room, and the result
// is kept (a light map for the shell, one texel per vertex for the furniture). So a frame costs a handful of draw calls.
// The floor mirrors the scene through a second, smaller draw from below (mirror()), blurred by the roughness of the
// concrete and by the distance of what it shows. The paint mirrors the hall too: a cube of the room, looked up where the
// reflected ray meets the walls, so a light tube slides along the body as it would in the real room.
import * as THREE from 'three';
import { photo, flatStandIn, flatNormal } from '../world/photos.js';
import { seeded } from '../world/noise.js';
import { buildProps, propAtlas } from './hallProps.js';

export const TABLE_RADIUS = 3.3;
const TUBE_Y = 3.5, RIG_Y = 3.72;

/**
 * Where everything stands, pure data. The car turns around x = z = 0; the player looks from +x +z into the corner at -x -z.
 * size: inside of the hall [width, height, depth], center: its middle [x, z]. Items: footprint w x d around (x, z), height h;
 * `y` is the lower edge of things that hang (missing: they stand on the floor).
 */
export function hallPlan() {
  return {
    size: [19.8, 4.8, 19.6], center: [0, 1],
    door: { x0: -3.9, x1: -0.1, h: 3.3, gap: 0.34 },          // roller door in the back wall, not quite shut
    neon: { x: -8.75, y: 2.98, size: 0.5 },
    items: [
      { kind: 'softbox', x: -1.5, z: 0, w: 0.8, d: 5.2, h: 0.16, y: RIG_Y }, { kind: 'softbox', x: 1.5, z: 0, w: 0.8, d: 5.2, h: 0.16, y: RIG_Y },
      { kind: 'tube', x: -7.4, z: -6.2, w: 2.4, d: 0.32, h: 0.16, y: TUBE_Y }, { kind: 'tube', x: -2.4, z: -6.2, w: 2.4, d: 0.32, h: 0.16, y: TUBE_Y }, { kind: 'tube', x: 2.4, z: -6.2, w: 2.4, d: 0.32, h: 0.16, y: TUBE_Y },
      { kind: 'tube', x: -5.1, z: -2.2, w: 0.32, d: 2.4, h: 0.16, y: TUBE_Y }, { kind: 'tube', x: 6.2, z: 2, w: 0.32, d: 2.4, h: 0.16, y: TUBE_Y }, { kind: 'tube', x: -2.4, z: 6.4, w: 2.4, d: 0.32, h: 0.16, y: TUBE_Y },
      { kind: 'panel', x: -1.5, z: 10.74, w: 9, d: 0.1, h: 1, y: 2.05 }, { kind: 'panel', x: 9.84, z: 2.5, w: 0.1, d: 9, h: 1, y: 2.05 },
      { kind: 'shelf', x: -9.55, z: -6.9, w: 0.62, d: 2.2, h: 2.3 }, { kind: 'bench', x: -7.7, z: -8.38, w: 2.3, d: 0.75, h: 0.92 }, { kind: 'chest', x: -5.7, z: -8.44, w: 1.3, d: 0.62, h: 1.5 },
      { kind: 'tires', x: -4.6, z: -7.95, w: 0.72, d: 0.72, h: 1.08 }, { kind: 'tireRack', x: 1.45, z: -8.3, w: 2.3, d: 0.72, h: 2.15 }, { kind: 'compressor', x: 3.5, z: -8.35, w: 1.4, d: 0.72, h: 1.15 },
      { kind: 'engine', x: -7.55, z: -6.05, w: 0.95, d: 0.95, h: 1.1 }, { kind: 'trolley', x: -5.75, z: -5.7, w: 0.75, d: 0.48, h: 0.95 },
      { kind: 'liftPost', x: -9.35, z: -2.6, w: 0.5, d: 0.7, h: 3.35 }, { kind: 'liftPost', x: -6.2, z: -2.6, w: 0.5, d: 0.7, h: 3.35 }, { kind: 'coveredCar', x: -7.8, z: -2.6, w: 1.9, d: 4.5, h: 1.35 },
      { kind: 'wheels', x: -9.6, z: -5.08, w: 0.5, d: 1.4, h: 0.66 }, { kind: 'drums', x: 4.7, z: -8.35, w: 0.66, d: 0.66, h: 0.9 },
      { kind: 'cabinets', x: 9.55, z: 4.2, w: 0.6, d: 3.6, h: 2 }, { kind: 'counter', x: -3.6, z: 10.35, w: 3, d: 0.75, h: 0.95 },
    ],
  };
}

/** Colour times brightness of what shines. */
const GLOWS = { softbox: [7, 6.9, 6.6], tube: [13, 15, 16], panel: [9, 9, 9.4], neon: [10, 1.1, 4.4], line: [2.6, 6.2, 9], night: [0.12, 0.36, 1.1] };
/** Light the tubes give compared with how bright they look: a real tube is far brighter than a picture can show. */
const TUBE_POWER = 2.2;
/** Coloured lamps count this much more in the reflections of the paint: they draw the coloured edges of the car. */
const ACCENT = 3;

// --- Light, worked out once ---------------------------------------------------------------------------

/** Light map: px of the whole map and of each side of the room [x, y, w, h]. The sides the player never sees are coarse. */
const MAP = 768;
const SIDES = { floor: [0, 0, 512, 512], ceiling: [512, 0, 256, 256], front: [512, 256, 256, 64], right: [512, 320, 256, 64], back: [0, 512, 512, 128], left: [0, 640, 512, 128] };
const RAYS = 64;           // around each point, for the light that comes back from the room
const LIGHT_W = 256;       // px: width of the texture with one texel per furniture vertex
/** Strips each picture of the light is drawn in. Whole, one was a job of 0.3 s on a good graphics card; Windows resets the driver when a job takes 2 s. */
const STRIPS = { room: 32, props: 24 };
const IN_FLIGHT = 2;       // strips handed to the graphics card at a time: enough to keep it busy, few enough to let the page through

const GLSL_ROOM = (plan) => {
  const [W, H, D] = plan.size, [cx, cz] = plan.center, f = (v) => v.toFixed(4);
  const at = ([x, y, w, h], u, v) => `(vec2(${f(x)}, ${f(y)}) + 0.5 + vec2(${u}, ${v}) * vec2(${f(w - 1)}, ${f(h - 1)})) / ${f(MAP)}`;
  return /* glsl */`
  const vec3 ROOM_LO = vec3(${f(cx - W / 2)}, 0.0, ${f(cz - D / 2)}), ROOM_HI = vec3(${f(cx + W / 2)}, ${f(H)}, ${f(cz + D / 2)});
  // Place in the light map of a point on a side of the room; n points into the room.
  vec2 roomUv(vec3 p, vec3 n) {
    vec3 t = clamp((p - ROOM_LO) / (ROOM_HI - ROOM_LO), 0.0, 1.0);
    if (n.y > 0.5) return ${at(SIDES.floor, 't.x', 't.z')};
    if (n.y < -0.5) return ${at(SIDES.ceiling, 't.x', 't.z')};
    if (n.z > 0.5) return ${at(SIDES.back, 't.x', 't.y')};
    if (n.z < -0.5) return ${at(SIDES.front, 't.x', 't.y')};
    if (n.x > 0.5) return ${at(SIDES.left, 't.z', 't.y')};
    return ${at(SIDES.right, 't.z', 't.y')};
  }`;
};

/** The six sides as quads: corner, edges u and v, normal; same order of axes as roomUv. */
function roomSides(plan) {
  const [W, H, D] = plan.size, x0 = plan.center[0] - W / 2, z0 = plan.center[1] - D / 2, x1 = x0 + W, z1 = z0 + D;
  return {
    floor: { o: [x0, 0, z0], u: [W, 0, 0], v: [0, 0, D], n: [0, 1, 0] }, ceiling: { o: [x0, H, z0], u: [W, 0, 0], v: [0, 0, D], n: [0, -1, 0] },
    back: { o: [x0, 0, z0], u: [W, 0, 0], v: [0, H, 0], n: [0, 0, 1] }, front: { o: [x0, 0, z1], u: [W, 0, 0], v: [0, H, 0], n: [0, 0, -1] },
    left: { o: [x0, 0, z0], u: [0, 0, D], v: [0, H, 0], n: [1, 0, 0] }, right: { o: [x1, 0, z0], u: [0, 0, D], v: [0, H, 0], n: [-1, 0, 0] },
  };
}

/** Points on every shining surface: [x, y, z, free, r, g, b, 0, nx, ny, nz, 0], colour = brightness x area share. free 1: shines to all sides. */
function lightPoints(plan) {
  const out = [], z0 = plan.center[1] - plan.size[2] / 2;
  const add = (o, u, v, n, light, nu, nv, free = 0) => {
    const area = (Math.hypot(...u) * Math.hypot(...v)) / (nu * nv);
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
      const s = (i + 0.5) / nu - 0.5, t = (j + 0.5) / nv - 0.5;
      out.push(o[0] + u[0] * s + v[0] * t, o[1] + u[1] * s + v[1] * t, o[2] + u[2] * s + v[2] * t, free, light[0] * area, light[1] * area, light[2] * area, 0, ...n, 0);
    }
  };
  for (const i of plan.items) {
    if (i.kind === 'softbox') add([i.x, i.y, i.z], [i.w, 0, 0], [0, 0, i.d], [0, -1, 0], GLOWS.softbox, 2, 14);
    if (i.kind === 'tube') add([i.x, i.y, i.z], i.w > i.d ? [i.w, 0, 0] : [0, 0, i.d], i.w > i.d ? [0, 0, 0.076] : [0.076, 0, 0], [0, -1, 0], GLOWS.tube.map((v) => v * TUBE_POWER * (i.z > 0 ? 0.35 : 1)), 8, 1, 1); // darker on the player's side
    if (i.kind === 'panel') add([i.x, i.y + i.h / 2, i.z], i.w > i.d ? [i.w, 0, 0] : [0, 0, i.d], [0, i.h, 0], i.w > i.d ? [0, 0, -1] : [-1, 0, 0], GLOWS.panel.map((v) => v * 0.35), 8, 1); // the cloth is bright in the middle only
    if (i.kind === 'bench') add([i.x, i.h + 0.5, i.z + 0.05], [0.16, 0, 0], [0, 0, 0.16], [0, -1, 0], [44, 29, 14], 2, 2);
  }
  const { neon, door } = plan, mid = (door.x0 + door.x1) / 2, dw = door.x1 - door.x0;
  add([neon.x + 1.75, neon.y + 0.25, z0 + 0.14], [3.5, 0, 0], [0, 0.45, 0], [0, 0, 1], GLOWS.neon.map((v) => v * 0.15), 20, 3, 1);
  add([mid, door.gap / 2, z0 + 0.02], [dw, 0, 0], [0, door.gap, 0], [0, 0, 1], GLOWS.night.map((v) => v * 3.2), 16, 1);
  for (const x of [door.x0 + 0.02, door.x1 - 0.02]) add([x, door.h / 2, z0 + 0.03], [0.05, 0, 0], [0, door.h, 0], [0, 0, 1], GLOWS.night.map((v) => v * 1.3), 1, 40, 1);
  return new Float32Array(out);
}

function dataTexture(array, texelsPerItem, items) {
  const t = new THREE.DataTexture(array, texelsPerItem, items, THREE.RGBAFormat, THREE.FloatType);
  t.needsUpdate = true;
  return t;
}

/** What the pictures of the hall are stored in: half floats, or bytes where the browser cannot draw into floats. */
export function bakeType(renderer) {
  const float = renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float');
  return float ? { type: THREE.HalfFloatType, scale: 1 } : { type: THREE.UnsignedByteType, scale: 1 / 12 };
}

/**
 * The light of the hall. `lit`: { type, scale } of the targets: brightness is stored times `scale` (8-bit targets need less than 1).
 * @returns {{ room: THREE.WebGLRenderTarget, props: THREE.WebGLRenderTarget, group: THREE.Group, run(renderer): Generator }}
 *   the targets are empty until run() went through, one strip per step; `group` holds the drawing, so its programs can be compiled ahead
 */
export function createBake(plan, geometry, blocks, lit) {
  const boxes = new Float32Array(blocks.length * 8), points = lightPoints(plan);
  blocks.forEach((b, i) => boxes.set([b[0], b[1], b[2], 0, b[3], b[4], b[5], 0], i * 8));
  const target = (w, h, filter) => new THREE.WebGLRenderTarget(w, h, { type: lit.type, depthBuffer: false, minFilter: filter, magFilter: filter });
  const verts = geometry.attributes.position.count, first = target(MAP, MAP, THREE.LinearFilter), room = target(MAP, MAP, THREE.LinearFilter), props = target(LIGHT_W, Math.ceil(verts / LIGHT_W), THREE.NearestFilter);
  const uniforms = {
    tBoxes: { value: dataTexture(boxes, 2, blocks.length) }, tPoints: { value: dataTexture(points, 3, points.length / 12) }, tRoom: { value: null },
    uBoxes: { value: blocks.length }, uPoints: { value: points.length / 12 }, uRays: { value: 0 }, uScale: { value: lit.scale }, uSize: { value: new THREE.Vector2(LIGHT_W, props.height) },
  };
  const material = (vertexShader) => new THREE.ShaderMaterial({
    uniforms, vertexShader, depthTest: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.NoBlending,
    fragmentShader: /* glsl */`
      uniform highp sampler2D tBoxes, tPoints;
      uniform sampler2D tRoom;
      uniform int uBoxes, uPoints, uRays;
      uniform float uScale;
      varying vec3 vAt, vN;
      ${GLSL_ROOM(plan)}
      /** Way along the ray to the nearest block, or \`far\`. */
      float hitBlocks(vec3 p, vec3 inv, float far, bool any) {
        for (int i = 0; i < uBoxes; i++) {
          vec3 a = (texelFetch(tBoxes, ivec2(0, i), 0).xyz - p) * inv, b = (texelFetch(tBoxes, ivec2(1, i), 0).xyz - p) * inv;
          vec3 lo = min(a, b), hi = max(a, b);
          float t0 = max(max(lo.x, lo.y), max(lo.z, 0.0)), t1 = min(hi.x, min(hi.y, hi.z));
          if (t0 < t1 && t0 < far) { far = t0; if (any) return far; }
        }
        return far;
      }
      vec3 safe(vec3 d) { return 1.0 / (d + vec3(equal(d, vec3(0.0))) * 1e-6); }
      void main() {
        vec3 n = normalize(vN), p = vAt + n * 0.012, e = vec3(0.0);
        for (int i = 0; i < uPoints; i++) {
          vec4 q = texelFetch(tPoints, ivec2(0, i), 0);
          vec3 way = q.xyz - p;
          float d2 = max(dot(way, way), 0.0025), d = sqrt(d2);
          vec3 l = way / d;
          float c = max(dot(n, l), 0.0) * (q.w > 0.5 ? 1.0 : max(-dot(texelFetch(tPoints, ivec2(2, i), 0).xyz, l), 0.0));
          if (c <= 0.0 || hitBlocks(p, safe(l), d - 0.03, true) < d - 0.03) continue;
          e += texelFetch(tPoints, ivec2(1, i), 0).rgb * c / d2;
        }
        // What the room sends back: rays spread by the cosine, a block in the way counts as a dark thing.
        vec3 side = normalize(abs(n.y) > 0.9 ? cross(n, vec3(1.0, 0.0, 0.0)) : cross(n, vec3(0.0, 1.0, 0.0))), up = cross(side, n), back = vec3(0.0);
        for (int i = 0; i < uRays; i++) {
          float r2 = (float(i) + 0.5) / float(uRays), a = float(i) * 2.39996323, r = sqrt(r2);
          vec3 d = side * cos(a) * r + up * sin(a) * r + n * sqrt(1.0 - r2), inv = safe(d);
          vec3 wall = max((ROOM_LO - p) * inv, (ROOM_HI - p) * inv);
          float far = min(wall.x, min(wall.y, wall.z));
          if (hitBlocks(p, inv, far, false) < far) { back += vec3(0.02, 0.021, 0.024); continue; }
          vec3 h = p + d * far, m = far == wall.x ? vec3(-sign(d.x), 0.0, 0.0) : far == wall.y ? vec3(0.0, -sign(d.y), 0.0) : vec3(0.0, 0.0, -sign(d.z));
          float albedo = m.y > 0.5 ? 0.17 : m.y < -0.5 ? 0.06 : h.y < 1.2 ? 0.05 : 0.38;
          back += texture2D(tRoom, roomUv(h, m)).rgb / uScale * albedo;
        }
        if (uRays > 0) e += back / float(uRays);
        gl_FragColor = vec4(e * uScale, 1.0);
      }`,
  });
  // The sides of the room, laid out in the map.
  const sides = roomSides(plan), pos = [], nrm = [], put = [], idx = [];
  for (const [name, s] of Object.entries(sides)) {
    const [x, y, w, h] = SIDES[name], base = pos.length / 3;
    // Texel centres reach the very edge of a side (roomUv), so the quad is half a texel larger all around.
    for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const u = a + (a - 0.5) / (w - 1), v = b + (b - 0.5) / (h - 1);
      for (let k = 0; k < 3; k++) { pos.push(s.o[k] + s.u[k] * u + s.v[k] * v); nrm.push(s.n[k]); }
      put.push(((x + a * w) / MAP) * 2 - 1, ((y + b * h) / MAP) * 2 - 1);
    }
    idx.push(base, base + 1, base + 2, base + 2, base + 1, base + 3);
  }
  const quads = new THREE.BufferGeometry(), dots = new THREE.BufferGeometry();
  quads.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); quads.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3)); quads.setAttribute('aPut', new THREE.Float32BufferAttribute(put, 2)); quads.setIndex(idx);
  dots.setAttribute('position', geometry.attributes.position); dots.setAttribute('normal', geometry.attributes.normal); // one dot per vertex, no index
  const roomMat = material('attribute vec2 aPut; varying vec3 vAt, vN; void main() { vAt = position; vN = normal; gl_Position = vec4(aPut, 0.0, 1.0); }');
  const dotMat = material('uniform vec2 uSize; varying vec3 vAt, vN; void main() { vAt = position; vN = normal; vec2 px = vec2(gl_VertexID % int(uSize.x), gl_VertexID / int(uSize.x)) + 0.5; gl_Position = vec4(px / uSize * 2.0 - 1.0, 0.0, 1.0); gl_PointSize = 1.0; }');
  const drawing = new THREE.Group(), camera = new THREE.Camera(), quadMesh = new THREE.Mesh(quads, roomMat), dotMesh = new THREE.Points(dots, dotMat);
  quadMesh.frustumCulled = dotMesh.frustumCulled = false;
  drawing.add(quadMesh, dotMesh);
  return {
    room, props, group: drawing,
    *run(renderer) {
      // The scissor belongs to the target, so the renderer's own state stays as it is; clearing is limited to the strip as well.
      function* draw(mesh, to, from, rays, strips) {
        uniforms.tRoom.value = from?.texture ?? null; uniforms.uRays.value = rays;
        to.scissorTest = true;
        for (let i = 0, y = 0; i < strips; i++) {
          const end = Math.round(((i + 1) * to.height) / strips), before = renderer.getRenderTarget();
          to.scissor.set(0, y, to.width, end - y);
          renderer.setRenderTarget(to); renderer.render(mesh, camera); renderer.setRenderTarget(before);
          y = end;
          yield;
        }
        to.scissorTest = false;
      }
      try {
        yield* draw(quadMesh, first, null, 0, STRIPS.room);
        yield* draw(quadMesh, room, first, RAYS, STRIPS.room);
        yield* draw(dotMesh, props, room, RAYS, STRIPS.props);
      } finally {
        for (const x of [first, quads, dots, roomMat, dotMat, uniforms.tBoxes.value, uniforms.tPoints.value]) x.dispose();
      }
    },
  };
}

// --- Surfaces ---------------------------------------------------------------------------------------------

/** Paint, oil, tire marks and dust on the floor, seen from above; one picture over the whole hall. alpha: how much it covers. */
function floorMarks(plan) {
  const S = 2048, c = document.createElement('canvas'), [W, , D] = plan.size, x0 = plan.center[0] - W / 2, z0 = plan.center[1] - D / 2, m = S / Math.max(W, D), rnd = seeded(29);
  c.width = c.height = S;
  const g = c.getContext('2d');
  g.setTransform(S / W, 0, 0, S / D, (-x0 * S) / W, (-z0 * S) / D); // from here on metres of the hall
  const line = (pts, w, color) => { g.strokeStyle = color; g.lineWidth = w; g.beginPath(); pts.forEach(([x, z], i) => (i ? g.lineTo(x, z) : g.moveTo(x, z))); g.stroke(); };
  const { door } = plan, white = 'rgba(214,214,206,0.8)', yellow = 'rgba(214,150,24,0.85)';
  line([[door.x0 + 0.1, z0 + 0.7], [door.x0 + 0.1, -4.35]], 0.1, yellow); line([[door.x1 - 0.1, z0 + 0.7], [door.x1 - 0.1, -4.35]], 0.1, yellow);
  line([[-9.1, -5.35], [-5.35, -5.35], [-5.35, 0.3], [-9.1, 0.3]], 0.09, white); line([[3.2, z0 + 1.4], [6.3, z0 + 1.4], [6.3, z0]], 0.09, white); line([[3.2, z0 + 1.4], [0.35, z0 + 1.4]], 0.09, white);
  g.save(); g.beginPath(); g.rect(door.x0, z0 + 0.12, door.x1 - door.x0, 0.42); g.clip(); // threshold
  for (let x = door.x0 - 1; x < door.x1 + 1; x += 0.6) { g.fillStyle = yellow; g.beginPath(); g.moveTo(x, z0 + 0.54); g.lineTo(x + 0.42, z0 + 0.12); g.lineTo(x + 0.72, z0 + 0.12); g.lineTo(x + 0.3, z0 + 0.54); g.fill(); }
  g.restore();
  const blot = (x, z, r, a, n = 34) => { a = n > 2 ? a * 0.3 : a; for (let i = 0; i < n; i++) { const t = rnd() * 6.3, q = rnd() ** 0.6 * r, s = r * (0.08 + rnd() ** 2 * 0.5), px = x + Math.cos(t) * q, pz = z + Math.sin(t) * q, f = g.createRadialGradient(px, pz, 0, px, pz, s); f.addColorStop(0, `rgba(8,8,9,${a})`); f.addColorStop(0.7, `rgba(8,8,9,${a * 0.6})`); f.addColorStop(1, 'rgba(8,8,9,0)'); g.fillStyle = f; g.beginPath(); g.arc(px, pz, s, 0, 7); g.fill(); } };
  for (const [x, z, r, a] of [[-7.6, -4.2, 0.5, 0.35], [-7.4, -6, 0.55, 0.34], [-2.2, -5.4, 0.35, 0.3], [-4.6, -3.4, 0.3, 0.22], [-3.2, -7, 0.4, 0.2], [2.6, -6.4, 0.42, 0.28], [4.3, -4.1, 0.3, 0.24], [5, 3.6, 0.4, 0.2], [-5.6, 3, 0.4, 0.2]]) blot(x, z, r, a);
  for (let i = 0; i < 70; i++) blot(x0 + rnd() * W, z0 + rnd() * D, 0.02 + rnd() * 0.06, 0.5, 2); // drips
  // Tire marks from the door to the table, and some old turns.
  for (let i = 0; i < 7; i++) { const x = -2.9 + (i % 2) * 1.45 + rnd() * 0.3, bend = rnd() * 0.7; g.strokeStyle = `rgba(10,10,11,${0.05 + rnd() * 0.1})`; g.lineWidth = 0.15 + rnd() * 0.05; g.beginPath(); g.moveTo(x, z0 + 0.1); g.bezierCurveTo(x, -6, x + bend * 0.4, -4.6, x + 0.5 + bend, -2.6); g.stroke(); }
  // Dust and wear: large, soft, only just there.
  for (let i = 0; i < 90; i++) { const x = x0 + rnd() * W, z = z0 + rnd() * D, r = 0.4 + rnd() * 1.4, v = rnd() < 0.5 ? 150 : 14, f = g.createRadialGradient(x, z, 0, x, z, r); f.addColorStop(0, `rgba(${v},${v},${v},${0.05 + rnd() * 0.05})`); f.addColorStop(1, `rgba(${v},${v},${v},0)`); g.fillStyle = f; g.fillRect(x - r, z - r, 2 * r, 2 * r); }
  for (let i = 0; i < 260; i++) { const x = x0 + rnd() * W, z = z0 + rnd() * D, a = rnd() * 6.3, l = 0.1 + rnd() * 0.8; line([[x, z], [x + Math.cos(a) * l, z + Math.sin(a) * l]], 1.2 / m, `rgba(200,200,196,${0.08 + rnd() * 0.2})`); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.anisotropy = 8;
  return t;
}

/** Reflections of the room at the place where the ray meets it: stands in for three.js' lookup, which takes the room as endless. */
const roomEnv = (plan) => {
  const [W, , D] = plan.size, [cx, cz] = plan.center, f = (v) => v.toFixed(3);
  const from = 'reflectVec = inverseTransformDirection( reflectVec, viewMatrix );', chunk = THREE.ShaderChunk.envmap_physical_pars_fragment;
  if (!chunk.includes(from)) throw new Error('envmap_physical_pars_fragment changed: hall reflections not applied');
  // The lamps carry the picture, so the box ends at their height, not at the ceiling above them.
  return chunk.replace(from, `${from}
      vec3 hallAt = cameraPosition - vViewPosition * mat3( viewMatrix );
      vec3 hallInv = 1.0 / ( reflectVec + vec3( equal( reflectVec, vec3( 0.0 ) ) ) * 1e-6 );
      vec3 hallWay = max( ( vec3( ${f(cx - W / 2)}, 0.0, ${f(cz - D / 2)} ) - hallAt ) * hallInv, ( vec3( ${f(cx + W / 2)}, ${f(RIG_Y)}, ${f(cz + D / 2)} ) - hallAt ) * hallInv );
      reflectVec = normalize( hallAt + reflectVec * max( min( hallWay.x, min( hallWay.y, hallWay.z ) ), 0.05 ) - vec3( 0.0, ${f(EYE_Y)}, 0.0 ) );`);
};
const EYE_Y = 0.9;        // m: height the cube of the room is taken at
const CUBE = 512;

/** three.js always filters reflections in half floats; here in what the browser can draw into (bakeType). */
class HallPMREM extends THREE.PMREMGenerator {
  _allocateTargets() {
    const target = super._allocateTargets();
    target.texture.type = this._pingPongRenderTarget.texture.type = this.type;
    return target;
  }
}

/** Colour of the shell from its photo: painted band below, ceiling (stored above 10 m) dark. h: height in m. */
const WALL_GLSL = /* glsl */`
  vec3 wallColor(vec3 plaster, float h, float along) {
    if (h > 10.0) return vec3(0.035, 0.038, 0.043) * (0.75 + 0.25 * smoothstep(0.2, 0.3, abs(fract(along * 4.0) - 0.5)));
    float grey = dot(plaster, vec3(0.3333)), worn = smoothstep(0.30, 0.42, grey);
    vec3 band = mix(vec3(0.035, 0.044, 0.054), vec3(0.09, 0.096, 0.1), worn * 0.5), wall = plaster * vec3(0.86, 0.9, 0.96);
    float edge = 1.2 + (grey - 0.35) * 0.03;
    vec3 c = mix(band, wall, smoothstep(edge, edge + 0.006, h));
    c = mix(c, vec3(0.5, 0.05, 0.16), smoothstep(edge + 0.03, edge + 0.034, h) * (1.0 - smoothstep(edge + 0.075, edge + 0.079, h)) * 0.75);
    return c * mix(0.45, 1.0, smoothstep(0.0, 0.5, h + (grey - 0.35))) * mix(1.0, 0.8, smoothstep(3.0, 4.8, h));
  }`;

/**
 * @param {THREE.WebGLRenderer} renderer
 * @returns {{ group: THREE.Group, environment: THREE.Texture, lamps: THREE.Light[], step(): boolean, dispose(): void,
 *   mirror(scene: THREE.Scene, camera: THREE.PerspectiveCamera, o: { scale: number, taps: number }): void,
 *   place(slot: number, car: object|null): void, turn(yaw: number): void, reflectIn(root: THREE.Object3D): void, warm(scene: THREE.Scene): void }}
 *   step(): work out the light bit by bit, once per frame; draw the hall only after it returned true.
 *   group: hall and lamps; environment: the room for reflections (PMREM; an empty stand-in until then). Before each frame: turn() the table, place() the cars
 *   ({ x, z, yaw, width, length }) that shade the floor in slots 0 and 1, then mirror() the scene for the floor.
 *   warm(): start building the programs of a scene with a new car in it, all side by side.
 *   reflectIn(): let the materials of a car mirror this hall, again after its materials changed.
 */
export function createHall(renderer) {
  const plan = hallPlan(), [W, H, D] = plan.size, x0 = plan.center[0] - W / 2, z0 = plan.center[1] - D / 2, group = new THREE.Group(), kept = [];
  const keep = (x) => { kept.push(x); return x; };
  const lit = bakeType(renderer);

  const { geometry, blocks } = buildProps(plan, GLOWS);
  keep(geometry);
  const light = createBake(plan, geometry, blocks, lit);
  keep(light.room); keep(light.props);

  const atlas = keep(new THREE.CanvasTexture(propAtlas()));
  atlas.colorSpace = THREE.SRGBColorSpace; atlas.anisotropy = 4;
  const marks = keep(floorMarks(plan));
  const plaster = photo('plaster', { standIn: flatStandIn('#a89f9b') }), concrete = photo('concrete', { standIn: flatStandIn('#525450') });
  const slats = photo('shutter', { standIn: flatStandIn('#737a7e') }), rough = photo('concreteRough', { standIn: flatStandIn('#858585') });
  const lightMap = light.room.texture;
  lightMap.channel = 1;

  // --- shell: walls with the opening of the door, ceiling, curtain of the door, floor. uv in metres, uv1 in the light map.
  const sides = roomSides(plan);
  const quads = (list, per) => {
    const pos = [], nrm = [], uv = [], uv1 = [], idx = [];
    for (const [name, a0, a1, b0, b1, dz = 0] of list) {
      const s = sides[name], [mx, my, mw, mh] = SIDES[name], lu = Math.hypot(...s.u), lv = Math.hypot(...s.v), base = pos.length / 3;
      for (const [a, b] of [[a0, b0], [a1, b0], [a0, b1], [a1, b1]]) {
        for (let k = 0; k < 3; k++) { pos.push(s.o[k] + s.u[k] * a / lu + s.v[k] * b / lv + s.n[k] * dz); nrm.push(s.n[k]); }
        uv.push(a / per, (name === 'ceiling' ? b + 20 : b) / per); uv1.push((mx + 0.5 + (a / lu) * (mw - 1)) / MAP, (my + 0.5 + (b / lv) * (mh - 1)) / MAP);
      }
      const v = (i) => new THREE.Vector3().fromArray(pos, (base + i) * 3), front = v(1).sub(v(0)).cross(v(2).sub(v(0))).dot(new THREE.Vector3(...s.n)) > 0;
      idx.push(...(front ? [0, 1, 2, 2, 1, 3] : [0, 2, 1, 2, 3, 1]).map((i) => base + i));
    }
    const g = keep(new THREE.BufferGeometry()), set = (n, a, k) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, k));
    set('position', pos, 3); set('normal', nrm, 3); set('uv', uv, 2); set('uv1', uv1, 2); g.setIndex(idx);
    return g;
  };
  const { door } = plan, d0 = door.x0 - x0, d1 = door.x1 - x0;
  const shellGeo = quads([['back', 0, d0, 0, H], ['back', d1, W, 0, H], ['back', d0, d1, door.h, H], ['left', 0, D, 0, H], ['right', 0, D, 0, H], ['front', 0, W, 0, H], ['ceiling', 0, W, 0, D]], 2);
  const doorGeo = quads([['back', d0, d1, door.gap, door.h, -0.03]], 2), floorGeo = quads([['floor', 0, W, 0, D]], 3);

  // Plain versions for the mirror picture and the cube of the room: colour x light, no highlights.
  const accent = { value: 1 };
  const plain = (vertex, body, uniforms) => keep(new THREE.ShaderMaterial({
    uniforms: { ...uniforms, uAccent: accent }, vertexShader: vertex, fragmentShader: `varying vec2 vUv, vUv1; uniform float uAccent; ${body}`,
  }));
  const SHELL_VERTEX = 'attribute vec2 uv1; varying vec2 vUv, vUv1; varying vec3 vAt; void main() { vUv = uv; vUv1 = uv1; vAt = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
  const lum = `texture2D(tLight, vUv1).rgb * ${(1 / (Math.PI * lit.scale)).toFixed(5)}`;
  const uLight = { value: lightMap };

  const patch = (m, key, change) => {
    m.onBeforeCompile = (s) => {
      s.fragmentShader = s.fragmentShader.replace('#include <envmap_physical_pars_fragment>', roomEnv(plan));
      change(s);
    };
    m.customProgramCacheKey = () => `hall-${key}`;
    return m;
  };
  /** Light of a hall surface: what was baked, and the reflected room only as bright as the place itself is. */
  const indirect = (e) => `
    vec3 hallLight = ${e};
    irradiance += hallLight;
    radiance += getIBLRadiance( geometryViewDir, geometryNormal, material.roughness ) * min( 1.0, 0.1 + 0.5 * dot( hallLight, vec3( 0.3333 ) ) );`;
  const LIT = `texture2D( lightMap, vLightMapUv ).rgb * ${(1 / lit.scale).toFixed(4)}`;
  const std = (o) => keep(new THREE.MeshStandardMaterial(o));
  const mesh = (g, m, simple, order = -4) => { const x = new THREE.Mesh(g, m); x.userData.plain = simple; x.userData.full = m; x.receiveShadow = true; x.renderOrder = order; x.matrixAutoUpdate = false; group.add(x); return x; };

  const shellMat = patch(std({ map: plaster, normalMap: photo('plaster', { normal: true, standIn: flatNormal }), lightMap, roughness: 0.85 }), 'shell', (s) => {
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${WALL_GLSL}`)
      .replace('#include <map_fragment>', 'float hallH = vMapUv.y * 2.0;\ndiffuseColor.rgb = wallColor( texture2D( map, vMapUv ).rgb, hallH, vMapUv.x );')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = hallH < 1.2 ? 0.42 : 0.85;')
      .replace('#include <lights_fragment_maps>', indirect(LIT));
  });
  const shell = mesh(shellGeo, shellMat, plain(SHELL_VERTEX, `uniform sampler2D tMap, tLight; ${WALL_GLSL} void main() { gl_FragColor = vec4(wallColor(texture2D(tMap, vUv).rgb, vUv.y * 2.0, vUv.x) * ${lum}, 1.0); }`, { tMap: { value: plaster }, tLight: uLight }));
  const doorMat = patch(std({ map: slats, normalMap: photo('shutter', { normal: true, standIn: flatNormal }), lightMap, roughness: 0.5, metalness: 0.15 }), 'door', (s) => {
    s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_maps>', indirect(LIT));
  });
  mesh(doorGeo, doorMat, plain(SHELL_VERTEX, `uniform sampler2D tMap, tLight; void main() { gl_FragColor = vec4(texture2D(tMap, vUv).rgb * ${lum}, 1.0); }`, { tMap: { value: slats }, tLight: uLight }));

  // --- furniture: light and surface per vertex
  const PROP_VERTEX = `attribute vec3 aSurf; varying vec3 vSurf, vHallLight; uniform sampler2D tProps;`, PROP_LIGHT = `vSurf = aSurf; vHallLight = texelFetch(tProps, ivec2(gl_VertexID % ${LIGHT_W}, gl_VertexID / ${LIGHT_W}), 0).rgb * ${(1 / lit.scale).toFixed(4)};`;
  const uProps = { value: light.props.texture };
  const propMat = patch(std({ map: atlas, vertexColors: true }), 'props', (s) => {
    s.uniforms.tProps = uProps;
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${PROP_VERTEX}`).replace('#include <begin_vertex>', `#include <begin_vertex>\n${PROP_LIGHT}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vSurf, vHallLight;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp( vSurf.x + ( 0.8 - texelFetch( map, ivec2( vMapUv * 1024.0 ), 0 ).g ) * 0.4, 0.1, 1.0 );')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vSurf.y;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * vSurf.z;')
      .replace('#include <lights_fragment_maps>', indirect('vHallLight'));
  });
  mesh(geometry, propMat, plain(`attribute vec3 color; varying vec3 vColor; varying vec2 vUv, vUv1; ${PROP_VERTEX} void main() { vUv = uv; vUv1 = vec2(0.0); vColor = color; ${PROP_LIGHT} gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    'varying vec3 vColor, vSurf, vHallLight; uniform sampler2D tMap; void main() { vec3 c = texture2D(tMap, vUv).rgb * vColor; gl_FragColor = vec4(c * (vHallLight * 0.31831 * (1.0 - 0.5 * vSurf.y) + vSurf.z * mix(1.0, uAccent, step(min(vColor.r, min(vColor.g, vColor.b)), 0.5))), 1.0); }', { tMap: { value: atlas }, tProps: uProps }));

  // --- floor
  const mirrorTarget = keep(new THREE.WebGLRenderTarget(2, 2, { type: lit.type, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, depthTexture: new THREE.DepthTexture(2, 2) }));
  mirrorTarget.texture.name = 'hall.mirror';
  const floorUniforms = {
    tMarks: { value: marks }, tMirror: { value: mirrorTarget.texture }, tMirrorDepth: { value: mirrorTarget.depthTexture }, uMirror: { value: new THREE.Matrix4() }, uMirrorInv: { value: new THREE.Matrix4() },
    uMirrorPx: { value: new THREE.Vector2(1, 1) }, uTaps: { value: 8 }, uTurn: { value: new THREE.Vector2(1, 0) }, uCars: { value: [new THREE.Vector4(), new THREE.Vector4()] }, uSpots: { value: [new THREE.Vector4(), new THREE.Vector4()] },
  };
  const f = (v) => v.toFixed(4);
  const FLOOR_GLSL = /* glsl */`
    varying vec3 vHallAt;
    uniform sampler2D tMarks, tMirror;
    uniform highp sampler2D tMirrorDepth;
    uniform mat4 uMirror, uMirrorInv;
    uniform vec2 uMirrorPx, uTurn;
    uniform int uTaps;
    uniform vec4 uCars[2], uSpots[2]; // x, z, cos, sin of a car; half width, half length, 1 = there
    const float TABLE = ${f(TABLE_RADIUS)};
    float ringOf(float r, float at, float half_, float aa) { return 1.0 - smoothstep(half_ - aa * 0.5, half_ + aa, abs(r - at)); }
    /** Share of the light from above that a car takes away: all of it underneath, fading out beside it. */
    float carShade(vec2 at) {
      float keepLight = 1.0;
      for (int i = 0; i < 2; i++) {
        vec2 d = at - uCars[i].xy, q = abs(vec2(d.x * uCars[i].z - d.y * uCars[i].w, d.x * uCars[i].w + d.y * uCars[i].z)) - uSpots[i].xy + 0.3;
        float s = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - 0.3;
        keepLight *= 1.0 - uSpots[i].z * 0.97 * (0.5 - 0.5 * (s + 0.06) / sqrt((s + 0.06) * (s + 0.06) + 0.13));
      }
      return keepLight;
    }
    /** The mirror picture, blurred the more, the rougher the floor and the farther the thing is from it. */
    vec3 mirrored(vec3 at, vec2 tilt, float rough) {
      vec4 c = uMirror * vec4(at, 1.0);
      vec2 uv = c.xy / c.w + tilt;
      float eye = distance(cameraPosition, at), way = 0.0, cone = rough * rough * uMirrorPx.y * 1.7;
      // How far away the mirrored thing is, as a mean around the spot: at an outline the blur changes smoothly.
      for (int i = 0; i < 5; i++) {
        vec2 q = uv + (i == 4 ? vec2(0.0) : vec2(i < 2 ? -1.0 : 1.0, i % 2 == 0 ? -1.0 : 1.0)) * cone * 0.12 / uMirrorPx;
        vec4 h = uMirrorInv * vec4(q, texture2D(tMirrorDepth, q).x, 1.0);
        way += 0.2 * clamp(distance(h.xyz / h.w, at), 0.02, 12.0);
      }
      float r = cone * way / (way + eye) + 0.35;   // px of the mirror picture
      float turn = 6.2832 * fract(sin(dot(floor(gl_FragCoord.xy), vec2(12.9898, 78.233))) * 43758.5453), lod = log2(max(1.0, 3.6 * r / sqrt(float(uTaps))));
      vec3 sum = vec3(0.0);
      for (int i = 0; i < uTaps; i++) {
        float a = float(i) * 2.39996323 + turn, q = sqrt((float(i) + 0.5) / float(uTaps)) * r;
        // Low light on a rough floor smears toward the eye: longer up and down than sideways.
        sum += min(textureLod(tMirror, uv + vec2(cos(a) * 0.75, sin(a) * 1.9) * q / uMirrorPx, lod).rgb, vec3(8.0));
      }
      return sum / float(uTaps);
    }`;
  const floorMat = patch(std({ map: concrete, normalMap: photo('concrete', { normal: true, standIn: flatNormal }), normalScale: new THREE.Vector2(0.5, 0.5), roughnessMap: rough, lightMap }), 'floor', (s) => {
    Object.assign(s.uniforms, floorUniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vHallAt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvHallAt = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${FLOOR_GLSL}`)
      .replace('#include <map_fragment>', /* glsl */`
        vec2 at = vHallAt.xz, on = vec2(at.x * uTurn.x - at.y * uTurn.y, at.x * uTurn.y + at.y * uTurn.x); // on: turns with the table
        float r = length(at), aa = max(fwidth(r), 1e-4), table = 1.0 - smoothstep(TABLE - aa, TABLE + aa, r);
        vec2 baseUv = mix(vMapUv, on / 3.0 + 0.31, step(r, TABLE));
        vec2 dx = dFdx(vMapUv), dy = dFdy(vMapUv);
        vec3 fine = textureGrad(map, baseUv, dx, dy).rgb, broad = texture2D(map, vMapUv * 0.23 + 0.4).rgb;
        float grain = textureGrad(roughnessMap, baseUv, dx, dy).g;
        diffuseColor.rgb = fine * (0.5 + 6.0 * broad.g) * 1.65;
        vec4 mark = texture2D(tMarks, vLightMapUv * ${f(MAP / 511)} - ${f(0.5 / 511)});
        mark.a *= 1.0 - 0.75 * smoothstep(0.56, 0.7, grain); // paint and dirt come off where the concrete is scratched
        float wet = smoothstep(0.12, 0.5, mark.a) * (1.0 - smoothstep(0.02, 0.2, max(mark.r, max(mark.g, mark.b))));
        diffuseColor.rgb = mix(diffuseColor.rgb, mark.rgb * mix(1.0, 0.75, table), mark.a * (1.0 - table));
        // Turntable: coated steel, a joint and a bright rim, marks every 7.5 degrees.
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.032, 0.035, 0.04) * (0.6 + 5.0 * fine.g), table);
        float turned = atan(on.x, on.y) / 6.2831853 * 48.0, tick = (1.0 - smoothstep(0.02 / r * 7.64 , 0.02 / r * 7.64 + fwidth(turned) , abs(fract(turned + 0.5) - 0.5))) * ringOf(r, TABLE - 0.24, 0.09, aa);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2), clamp(tick * 0.75 + ringOf(r, TABLE - 0.42, 0.008, aa) * 0.6, 0.0, 1.0));
        float rim = ringOf(r, TABLE, 0.045, aa), joint = max(ringOf(r, TABLE - 0.056, 0.008, aa), ringOf(r, TABLE + 0.056, 0.01, aa));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.5, 0.51, 0.53), rim);
        diffuseColor.rgb *= 1.0 - 0.85 * joint;`)
      .replace('#include <roughnessmap_fragment>', /* glsl */`
        float polish = smoothstep(0.3, 0.7, broad.g * 9.0 - 0.25);
        float roughnessFactor = mix(0.5, 0.36, polish) + (grain - 0.52) * 1.5;
        roughnessFactor = mix(roughnessFactor, 0.6, mark.a * (1.0 - step(0.01, wet)) * 0.5);
        roughnessFactor = mix(mix(roughnessFactor, 0.2, wet * 0.8), 0.2 + (grain - 0.52) * 1.2, table);
        roughnessFactor = clamp(mix(roughnessFactor, 0.3, rim), 0.12, 0.85);`)
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = rim * 0.85;')
      .replace('#include <lights_fragment_maps>', /* glsl */`
        irradiance += ${LIT} * carShade(vHallAt.xz) * (1.0 - 0.8 * joint);
        vec3 tilted = inverseTransformDirection(geometryNormal, viewMatrix);
        // Sealed concrete and the coated table shine more than bare stone.
        radiance += mirrored(vHallAt, tilted.xz * 0.06, material.roughness) * (1.0 - 0.8 * joint) * mix(1.5, 2.2, table);`)
      // The lamps show in the mirror picture; the key must not shine a second time.
      .replace('#include <lights_fragment_end>', 'reflectedLight.directSpecular *= 0.0;\n#include <lights_fragment_end>');
  });
  const floor = mesh(floorGeo, floorMat, plain(SHELL_VERTEX, `uniform sampler2D tMap, tLight; varying vec3 vAt; void main() { gl_FragColor = vec4(texture2D(tMap, vUv).rgb * 1.7 * ${lum} * (1.0 - 0.8 * (1.0 - smoothstep(0.9, 2.6, length(vAt.xz)))), 1.0); }`, { tMap: { value: concrete }, tLight: uLight }), -3);

  const solids = group.children.slice();
  const dress = (simple) => { for (const m of solids) m.material = simple ? m.userData.plain : m.userData.full; };

  // --- one real light: the key, with a shadow of the car. All the rest is baked or comes from the cube.
  const key = new THREE.SpotLight('#fff3e4', 75, 16, 0.42, 0.9, 2);
  key.position.set(-0.6, 4.4, 5.6); key.target.position.set(0, 0.3, 0);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024); key.shadow.radius = 5; key.shadow.bias = -0.0006; key.shadow.normalBias = 0.02; key.shadow.camera.near = 1.5; key.shadow.camera.far = 12;
  group.add(key, key.target);

  // Hand every program to the driver before the first one is needed: it builds them side by side, one by one would take seconds.
  // They are built for drawing into a target, as the post effects do. The cube is not there yet; a stand-in of its shape is enough.
  const anyEye = new THREE.PerspectiveCamera(), stage = new THREE.Scene(), blank = new THREE.Texture({ width: 3 * CUBE, height: 4 * CUBE });
  blank.mapping = THREE.CubeUVReflectionMapping;
  const inTarget = (work) => { const to = renderer.getRenderTarget(); renderer.setRenderTarget(mirrorTarget); const back = work(); renderer.setRenderTarget(to); return back; };
  const warm = (what, scene) => { inTarget(() => renderer.compile(what, anyEye, scene)); };
  let environment = blank;
  const mirrors = new Set([shellMat, doorMat, propMat]); // materials that wait for the real one
  for (const m of mirrors) m.envMap = blank;
  stage.add(group);
  let built = false; // the programs of the light; drawing with them earlier would hold up the page
  inTarget(() => renderer.compileAsync(light.group, anyEye)).then(() => { built = true; });
  dress(true); warm(group, stage);
  dress(false); warm(group, stage);
  stage.clear();

  /** All the work on the light, one job for the graphics card per step. */
  function* bake() {
    yield* light.run(renderer);
    // The room as the paint sees it, taken once without a car (a dark pool stands for its shadow).
    const cube = new THREE.WebGLCubeRenderTarget(CUBE, { type: lit.type, generateMipmaps: false }), eye = new THREE.CubeCamera(0.1, 60, cube), home = group.parent;
    eye.position.y = EYE_Y;
    stage.add(eye, group);
    dress(true); accent.value = ACCENT;
    eye.update(renderer, stage);
    dress(false); accent.value = 1;
    stage.clear(); home?.add(group);
    yield;
    const pmrem = new HallPMREM(renderer);
    pmrem.type = lit.type;
    environment = keep(pmrem.fromCubemap(cube.texture)).texture;
    pmrem.dispose(); cube.dispose();
    for (const m of mirrors) m.envMap = environment;
    mirrors.clear();
  }
  const gl = renderer.getContext(), jobs = bake(), under = []; // under: fences of the jobs the graphics card still works on
  let ready = false;

  const eyeBelow = new THREE.PerspectiveCamera(), plane = new THREE.Vector4(), corner = new THREE.Vector4(), look = new THREE.Vector3(), px = new THREE.Vector2(), turned = new THREE.Matrix4();
  const HALF = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);

  return {
    group, lamps: [key],
    get environment() { return environment; },

    step() {
      if (!built) return false;
      while (under.length && (gl.isContextLost() || gl.getSyncParameter(under[0], gl.SYNC_STATUS) === gl.SIGNALED)) gl.deleteSync(under.shift());
      while (!ready && under.length < IN_FLIGHT) {
        ready = !!jobs.next().done;
        const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush(); // each job goes out on its own
        if (fence) under.push(fence);
      }
      return ready;
    },

    warm(scene) { warm(scene, scene); },

    turn(yaw) { floorUniforms.uTurn.value.set(Math.cos(yaw), Math.sin(yaw)); },

    place(slot, car) {
      floorUniforms.uSpots.value[slot].set(car ? car.width / 2 : 0, car ? car.length / 2 : 0, car ? 1 : 0, 0);
      if (car) floorUniforms.uCars.value[slot].set(car.x, car.z, Math.cos(car.yaw), Math.sin(car.yaw));
    },

    /** Draw the scene as the floor mirrors it, at `scale` of the screen size. */
    mirror(scene, camera, { scale, taps }) {
      renderer.getDrawingBufferSize(px);
      const w = Math.max(2, Math.round(px.x * scale)), h = Math.max(2, Math.round(px.y * scale));
      if (mirrorTarget.width !== w || mirrorTarget.height !== h) mirrorTarget.setSize(w, h);
      floorUniforms.uMirrorPx.value.set(w, h);
      floorUniforms.uTaps.value = taps;
      // The camera under the floor: same place and look, turned over at y = 0.
      camera.getWorldDirection(look);
      eyeBelow.position.set(camera.position.x, -camera.position.y, camera.position.z);
      eyeBelow.up.set(0, 1, 0).applyQuaternion(camera.quaternion); eyeBelow.up.y *= -1;
      eyeBelow.lookAt(eyeBelow.position.x + look.x, eyeBelow.position.y - look.y, eyeBelow.position.z + look.z);
      eyeBelow.updateMatrixWorld();
      eyeBelow.projectionMatrix.copy(camera.projectionMatrix);
      // Cut off all below the floor with the near plane (as three.js' Reflector does).
      const p = eyeBelow.projectionMatrix.elements;
      plane.set(0, 1, 0, -0.002).applyMatrix4(turned.copy(eyeBelow.matrixWorld).transpose());
      corner.set((Math.sign(plane.x) + p[8]) / p[0], (Math.sign(plane.y) + p[9]) / p[5], -1, (1 + p[10]) / p[14]);
      plane.multiplyScalar(2 / plane.dot(corner));
      p[2] = plane.x; p[6] = plane.y; p[10] = plane.z + 1; p[14] = plane.w;
      eyeBelow.projectionMatrixInverse.copy(eyeBelow.projectionMatrix).invert();
      floorUniforms.uMirror.value.multiplyMatrices(HALF, eyeBelow.projectionMatrix).multiply(eyeBelow.matrixWorldInverse);
      floorUniforms.uMirrorInv.value.copy(floorUniforms.uMirror.value).invert();
      const to = renderer.getRenderTarget(), shadows = renderer.shadowMap.autoUpdate;
      dress(true); floor.visible = false; renderer.shadowMap.autoUpdate = false;
      renderer.setRenderTarget(mirrorTarget);
      renderer.render(scene, eyeBelow);
      renderer.setRenderTarget(to);
      dress(false); floor.visible = true; renderer.shadowMap.autoUpdate = shadows;
    },

    reflectIn(root) {
      root.traverse((o) => { for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
        if (!m?.isMeshStandardMaterial || m.userData.hall) continue;
        m.userData.hall = true;
        const before = m.onBeforeCompile, own = Object.hasOwn(m, 'customProgramCacheKey') ? m.customProgramCacheKey() : before.toString();
        m.envMap = environment;
        if (!ready) mirrors.add(m);
        m.onBeforeCompile = (s, r) => { before.call(m, s, r); s.fragmentShader = s.fragmentShader.replace('#include <envmap_physical_pars_fragment>', roomEnv(plan)); };
        m.customProgramCacheKey = () => `${own}|hall`;
        m.needsUpdate = true;
      } });
    },

    dispose() {
      group.removeFromParent();
      jobs.return();
      key.dispose();
      for (const x of kept) x.dispose();
    },
  };
}
