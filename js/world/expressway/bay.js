// Life in the bay under the great bridge: sailing boats, fishing boats and motor boats with their wakes, a red gate in the water,
// hot-air balloons in fair weather, gulls that keep pace beside the bridge. Shapes are drawn once each, instances move.
import * as THREE from 'three';
import { Steel } from '../port/build.js';
import { builtMaterial, FACE, OVER } from './surfaces.js';
import { FAR_DEPTH } from './sea.js';
import { SEA } from './shore.js';
import { seasAt } from './sea.js';
import { BRIDGE, courseX } from './bridge.js';
import { TURBINES } from './landmarks.js';
import { seeded } from '../noise.js';

const { plain: PLAIN, glow: GLOW, stone: ROCK } = FACE, CLOTH = 6;
/** The gate: m along the road and to its left, height of its columns before it is scaled. Tall and far out: from the seat the barrier hides the water nearer than 300 m. */
export const GATE = { d: 1900, l: 430, high: 27, scale: 1.75 };
/** Kinds of boats: half length m as drawn, scale, speed m/s, how many at the full share. */
export const BOATS = [{ kind: 'sail', half: 6.5, scale: 2.1, speed: 4.5, count: 13 }, { kind: 'fisher', half: 8.5, scale: 1.7, speed: 5, count: 7 }, { kind: 'motor', half: 5.5, scale: 1.8, speed: 17, count: 6 }];
const SEEN = 1500;               // m from the bridge's middle within which the bay moves

/**
 * Where the boats go: ellipses over open water, clear of the shore, the feet of the bridge and the gate. Pure.
 * @param {(x, z) => number} inland shore.js
 */
export function boatPlan(track, inland) {
  const rnd = seeded(77), at = {}, out = [], feet = [...BRIDGE.towers, 1412, 1500, 1590, 2468, 2556].map((d) => { const p = track.pointAt(d, {}); return { x: p.x - p.nx * 10, z: p.z - p.nz * 10, r: 46 }; }), g = track.pointAt(GATE.d, {});
  feet.push({ x: g.x + g.nx * GATE.l, z: g.z + g.nz * GATE.l, r: 60 });
  for (const [x, z] of TURBINES) feet.push({ x, z, r: 45 });
  const course = courseX(track);
  for (const b of BOATS) for (let n = 0, tries = 0; n < b.count && tries < 1500; tries++) {
    const p = track.pointAt(1380 + rnd() * 1150, at), l = rnd() < 0.86 ? 250 + rnd() ** 1.3 * 520 : -(70 + rnd() * 260), o = { kind: b.kind, half: b.half, scale: b.scale, x: p.x + p.nx * l, z: p.z + p.nz * l, a: 40 + rnd() * 120, b: 22 + rnd() * 60, turn: rnd() * 6.283, phase: rnd() * 6.283, way: rnd() < 0.5 ? 1 : -1, speed: b.speed * (0.8 + 0.4 * rnd()), tone: rnd() };
    let ok = true; for (let k = 0; k < 40 && ok; k++) { const q = boatAt(o, k / 40 * 6.283 / rate(o), {}); ok = inland(q.x, q.z) < -24 && feet.every((f) => Math.hypot(f.x - q.x, f.z - q.z) > f.r) && Math.abs(q.x - course) > 42; }
    if (ok) { out.push(o); n++; }
  }
  return out;
}
/** Turns per second (rad) round the ellipse. */
const rate = (o) => o.speed / Math.sqrt((o.a * o.a + o.b * o.b) / 2);
/** Place and heading of a boat after t seconds. */
export function boatAt(o, t, out) {
  const w = o.phase + o.way * rate(o) * t, c = Math.cos(o.turn), s = Math.sin(o.turn), x = Math.cos(w) * o.a, z = Math.sin(w) * o.b, vx = -Math.sin(w) * o.a * o.way, vz = Math.cos(w) * o.b * o.way;
  out.x = o.x + x * c - z * s; out.z = o.z + x * s + z * c; out.yaw = Math.atan2(vx * c - vz * s, vx * s + vz * c);
  return out;
}

// ---- shapes; the bow looks along +z, y 0 is the water
/** A hull in sections: half length, half width, height of the edge, colours of side and bottom. */
function hull(s, L, B, H, side, low) {
  const N = 14, wide = (u) => B * Math.min(1, 1.35 * Math.sqrt(Math.max(0, 1 - u ** 3.2))) * (u < 0.15 ? 0.82 + 1.2 * u : 1), p = (i, j, f) => { const u = i / N, k = [0, 0.55, 1][j]; return [f * wide(u) * (0.45 + 0.55 * k), -0.5 + k * (H + 0.5) + (j === 2 ? 0.35 * H * u * u : 0), -L + 2 * L * u + (j - 1) * 0.35 * u]; };
  for (const f of [-1, 1]) for (let i = 0; i < N; i++) for (let j = 0; j < 2; j++) { const q = [p(i, j, f), p(i + 1, j, f), p(i + 1, j + 1, f), p(i, j + 1, f)]; s.quad(...(f < 0 ? q : q.reverse()), j ? side : low, PLAIN); }
  for (let i = 0; i < N; i++) s.quad(p(i, 2, -1), p(i, 2, 1).map((v, k) => (k === 0 ? wide(i / N) : v)), p(i + 1, 2, 1), p(i + 1, 2, -1), [0.34, 0.24, 0.14], PLAIN);
  s.quad([B * 0.4, -0.5, -L], [-B * 0.4, -0.5, -L], [-B * 0.82, H, -L], [B * 0.82, H, -L], side, PLAIN);
}
const SHAPES = {
  sail(s) {
    hull(s, 6.5, 1.75, 1.15, [0.6, 0.6, 0.58], [0.05, 0.1, 0.2]); s.box(-0.85, 1.1, -2.6, 0.85, 1.75, 1.9, [0.58, 0.58, 0.56], PLAIN); s.box(-0.87, 1.32, -2.2, 0.87, 1.55, 1.5, [0.9, 0.6, 0.3], GLOW); s.tube([[0, 1.1, 0.9], [0, 14.2, 0.9]], [0.1, 0.05], [0.4, 0.4, 0.4], 6, PLAIN); s.tube([[0, 2.5, 0.8], [0.7, 2.5, -4.9]], 0.07, [0.4, 0.4, 0.4], 5, PLAIN);
    // Main sail and jib, bellied, seen from both sides.
    const sail = (a, b, top, belly, skin) => { for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) { const p = (u, v) => { const w = 1 - u, x = a[0] + (b[0] - a[0]) * v * w + (top[0] - a[0]) * u, y = a[1] + (b[1] - a[1]) * v * w + (top[1] - a[1]) * u, z = a[2] + (b[2] - a[2]) * v * w + (top[2] - a[2]) * u; return [x + belly * Math.sin(v * Math.PI) * w * (0.4 + u), y, z]; }, q = [p(i / 6, j / 4), p(i / 6, (j + 1) / 4), p((i + 1) / 6, (j + 1) / 4), p((i + 1) / 6, j / 4)], uv = [i, j, i, j, i + 1, j, i + 1, j]; s.quad(...q, [1, 1, 1], skin, uv); s.quad(q[1], q[0], q[3], q[2], [1, 1, 1], skin, uv); } };
    sail([0, 2.6, 0.75], [0.7, 2.6, -4.8], [0, 13.8, 0.8], 0.7, CLOTH); sail([0.1, 1.9, 6.2], [0.6, 2.2, 1.2], [0, 11.8, 1.0], 0.5, CLOTH);
  },
  fisher(s) {
    hull(s, 8.5, 2.5, 1.9, [0.55, 0.56, 0.56], [0.05, 0.16, 0.3]); s.box(-1.6, 1.8, -4.4, 1.6, 4.3, -0.6, [0.58, 0.58, 0.56], PLAIN); s.box(-1.75, 4.3, -4.6, 1.75, 4.5, -0.3, [0.1, 0.25, 0.4], PLAIN); s.box(-1.63, 3.1, -4, 1.63, 3.9, -0.57, [1.3, 1.0, 0.6], GLOW); s.tube([[0, 4.5, -2.6], [0, 8.6, -2.6]], 0.09, [0.3, 0.3, 0.3], 6, PLAIN); s.tube([[0, 2, 5], [0, 5.6, 4.6]], 0.08, [0.3, 0.3, 0.3], 6, PLAIN);
    s.beam([0, 5.4, 4.6], [0, 5.4, -2.6], 0.05, 0.05, [0.3, 0.3, 0.3], PLAIN); for (let z = -1.8; z < 4.4; z += 1.05) s.tube([[0, 4.75, z], [0, 4.9, z], [0, 5.2, z], [0, 5.32, z]], [0.06, 0.2, 0.2, 0.08], [4.6, 4.4, 3.6], 8, GLOW); // lamps that call the squid
    for (const f of [-1, 1]) for (const z of [-5.6, 0.8, 3.2]) s.tube([[f * 2.55, 1.0, z], [f * 2.55, 1.7, z]], 0.28, [0.5, 0.2, 0.03], 8, PLAIN);
  },
  motor(s) {
    hull(s, 5.5, 1.6, 1.15, [0.62, 0.62, 0.6], [0.35, 0.03, 0.02]); s.box(-1.1, 1.1, -3.6, 1.1, 1.75, 0.6, [0.56, 0.56, 0.54], PLAIN); s.quad([-1.1, 1.75, 0.5], [1.1, 1.75, 0.5], [0.95, 2.5, -0.5], [-0.95, 2.5, -0.5], [0.03, 0.05, 0.07], PLAIN); s.box(-1.0, 2.5, -2.2, 1.0, 2.58, -0.4, [0.5, 0.05, 0.03], PLAIN); s.box(-0.9, 1.2, -5.5, 0.9, 1.5, -5.2, [2.2, 0.2, 0.1], GLOW); s.box(-0.5, 1.4, 3.6, 0.5, 1.5, 3.8, [2.6, 2.6, 2.4], GLOW);
  },
};
/** A balloon of gores with its basket; y 0 is the middle of the envelope. */
function balloon(s) {
  const R = 9.2, N = 24, M = 13, r = (k) => { const t = k / M; return t < 0.42 ? R * (0.16 + 0.84 * Math.sin((t / 0.42) * Math.PI / 2) ** 0.85) : R * Math.max(0, Math.cos(((t - 0.42) / 0.58) * Math.PI / 2)) ** 0.62; }, y = (k) => -13.5 + 23.5 * (k / M);
  for (let i = 0; i < N; i++) for (let k = 0; k < M; k++) { const p = (a, b) => { const t = -a / N * 2 * Math.PI, q = Math.max(0.02, r(b)) * (1 + 0.012 * (a % 2 ? 0 : 1)); return [Math.cos(t) * q, y(b), Math.sin(t) * q]; }; s.quad(p(i, k), p(i + 1, k), p(i + 1, k + 1), p(i, k + 1), [1, 1, 1], CLOTH, [i + 0.05, k / M, i + 0.95, k / M, i + 0.95, (k + 1) / M, i + 0.05, (k + 1) / M]); }
  s.box(-0.95, -19.2, -0.8, 0.95, -17.9, 0.8, [0.22, 0.12, 0.05], PLAIN); s.box(-1.0, -17.95, -0.85, 1.0, -17.8, 0.85, [0.1, 0.05, 0.02], PLAIN); for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) s.beam([a * 0.9, -17.9, b * 0.75], [a * 1.35, -13.4, b * 1.35], 0.04, 0.04, [0.1, 0.1, 0.1], PLAIN);
  s.tube([[0, -16, 0], [0, -14.4, 0]], [0.2, 0.05], [5, 2.4, 0.7], 6, GLOW); for (const x of [-0.4, 0.35]) s.tube([[x, -18, 0], [x, -17.1, 0], [x, -16.85, 0], [x, -16.6, 0]], [0.2, 0.2, 0.11, 0.09], [0.3, 0.06, 0.05], 6, PLAIN);
}
function gate(s) {
  const H = GATE.high, RED = [0.5, 0.06, 0.02], DARK = [0.05, 0.05, 0.055], a = 9.5;
  for (const f of [-1, 1]) { s.tube([[f * (a + 0.9), -4, 0], [f * (a + 0.6), H * 0.4, 0], [f * a, H, 0]], [1.45, 1.2, 1.05], RED, 16, PLAIN); s.tube([[f * (a + 0.9), -4, 0], [f * (a + 0.86), 1.7, 0]], 1.62, DARK, 16, PLAIN); for (const z of [-5.2, 5.2]) { s.tube([[f * (a + 0.8), -4, z], [f * (a + 0.7), H * 0.44, z]], 0.62, RED, 12, PLAIN); s.tube([[f * (a + 0.8), -4, z], [f * (a + 0.8), 1.5, z]], 0.75, DARK, 12, PLAIN); s.beam([f * (a + 0.7), H * 0.3, z], [f * (a + 0.7), H * 0.3, 0], 0.5, 0.8, RED, PLAIN); s.box(f * (a + 0.7) - 0.9, H * 0.44, z - 0.9, f * (a + 0.7) + 0.9, H * 0.44 + 0.3, z + 0.9, DARK, PLAIN); } }
  s.box(-a - 3.6, H * 0.74, -0.6, a + 3.6, H * 0.74 + 1.7, 0.6, RED, PLAIN); s.box(-1.5, H * 0.74 + 1.7, -0.25, 1.5, H - 0.4, 0.25, [0.1, 0.08, 0.05], PLAIN); s.box(-1.2, H * 0.74 + 2.1, -0.31, 1.2, H - 0.9, 0.31, [0.55, 0.36, 0.1], PLAIN);
  // Two beams on top that rise toward their ends.
  for (let i = -8; i < 8; i++) { const y = (k) => H + 0.028 * k * k, x = (k) => k * 2.05; s.beam([x(i), y(i) + 0.6, 0], [x(i + 1), y(i + 1) + 0.6, 0], 1.9, 1.5, RED, PLAIN); s.beam([x(i), y(i) + 1.75, 0], [x(i + 1), y(i + 1) + 1.75, 0], 2.8, 0.75, DARK, PLAIN); }
  s.box(-16, -5, -8.5, 16, -0.6, 8.5, [0.16, 0.16, 0.15], ROCK);
  for (const f of [-1, 1]) for (const z of [-7.2, 7.2]) { s.box(f * 14 - 0.5, -1, z - 0.5, f * 14 + 0.5, 1.1, z + 0.5, [0.3, 0.3, 0.29], ROCK); s.box(f * 14 - 0.4, 1.1, z - 0.4, f * 14 + 0.4, 1.9, z + 0.4, [2.6, 1.5, 0.6], GLOW); }
}
function gull(s) {
  const W = [0.6, 0.6, 0.6], T = [0.09, 0.09, 0.1], both = (a, b, c, d, k) => { s.quad(a, b, c, d, k, PLAIN); s.quad(b, a, d, c, k, PLAIN); };
  s.tube([[0, 0, -0.34], [0, 0, -0.1], [0, 0, 0.16], [0, 0.03, 0.34], [0, 0.02, 0.42]], [0.03, 0.1, 0.1, 0.05, 0.01], W, 6, PLAIN); both([-0.1, 0, -0.52], [0.1, 0, -0.52], [0.04, 0, -0.25], [-0.04, 0, -0.25], W);
  // The wings stand up by 0.5; flapping scales their height.
  for (const f of [-1, 1]) { both([0, 0, -0.12], [f * 0.45, 0.36, -0.08], [f * 0.45, 0.36, 0.2], [0, 0, 0.16], W); both([f * 0.45, 0.36, -0.08], [f * 0.8, 0.5, -0.16], [f * 0.8, 0.5, 0.05], [f * 0.45, 0.36, 0.2], [0.4, 0.42, 0.44]); both([f * 0.8, 0.5, -0.16], [f * 1.02, 0.52, -0.24], [f * 1.02, 0.52, -0.22], [f * 0.8, 0.5, 0.05], T); }
}

const PAINTS = [[0.5, 0.05, 0.03], [0.05, 0.2, 0.46], [0.56, 0.32, 0.03], [0.03, 0.3, 0.28], [0.36, 0.08, 0.34], [0.56, 0.16, 0.05], [0.12, 0.34, 0.1], [0.5, 0.12, 0.24]];

/**
 * @param {object} o map lampMap(), noise, lit: the lamps burn, mood, share 0..1 of the boats, balloons and birds (quality.js)
 * @returns {{ root, glows: object[], update(dt, focus), dispose() }}
 */
export function createBay(group, track, land, { map, noise, lamps, mood, time = { value: 0 }, share = 1 }) {
  const root = new THREE.Group(), trash = [], keep = (x) => { trash.push(x); return x; }, glows = [], clock = { value: 0 }, fair = () => !(mood.rain > 0) && !(mood.wind > 0.21) && mood.fog.far > 500, foamLight = new THREE.Color(), sky0 = new THREE.Color(0.1, 0.115, 0.14);
  root.name = 'bay'; group.add(root);
  const mid = track.pointAt((BRIDGE.from + BRIDGE.to) / 2, {}), g = track.pointAt(GATE.d, {}), gx = g.x + g.nx * GATE.l, gz = g.z + g.nz * GATE.l;
  const steel = keep(builtMaterial({ map, noise, on: lamps.built, key: '-bay', far: FAR_DEPTH.land, uniforms: { uClock: clock, uGate: { value: new THREE.Vector3(gx, SEA, gz) } }, head: 'uniform float uClock; uniform vec3 uGate;',
    // Lamps on the foot of the gate shine up its columns.
    light: 'if (uOn > 0.0) { vec3 off = vAt - uGate; irradiance += uOn * vec3(1.0, 0.72, 0.42) * 2.6 * exp(-dot(off.xz, off.xz) / 2800.0) * (0.35 + 0.65 * exp(-off.y / 28.0)) * (0.55 + 0.45 * abs(sWorldN.z)); }',
    more: `if (skin == 6) { // sails and balloons: gores in two colours, thin cloth that lets light through
        float gore = floor(vM.x), up = vM.y, band = step(0.42, up) * step(up, 0.56), odd = mod(gore + (up > 0.5 ? 1.0 : 0.0) * step(0.55, fract(vColor.r * 7.3)), 2.0);
        vec3 cream = vec3(0.6, 0.55, 0.45), c = up > 1.001 || vColor.r > 0.9 ? vec3(0.62, 0.61, 0.58) : mix(vColor, cream, max(odd * (1.0 - band), 0.0));
        diffuseColor.rgb = c * (0.92 + 0.08 * cos(fract(vM.x) * 6.2832));
        float burn = 0.55 + 0.45 * smoothstep(0.2, 0.9, sin(uClock * 0.7 + vColor.g * 60.0) + 0.35 * sin(uClock * 2.3 + vColor.b * 40.0));
        shine = vColor.r > 0.9 ? c * 0.05 * uOn : c * vec3(1.5, 0.95, 0.55) * uOn * burn * (0.25 + 1.5 * exp(-up * 3.2)); }` }));
  const add = (draw, n, order = 8) => { const s = new Steel(); draw(s); const m = new THREE.InstancedMesh(keep(s.geometry()), steel, Math.max(1, n)); m.count = n; m.frustumCulled = false; m.renderOrder = order; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); root.add(m); trash.push(m); return m; };

  const red = add(gate, 1), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), color = new THREE.Color();
  red.setMatrixAt(0, m4.compose(v.set(gx, SEA + 0.4, gz), q.setFromEuler(e.set(0, Math.atan2(g.nx, g.nz) + 0.35, 0)), new THREE.Vector3().setScalar(GATE.scale)));
  for (const [a, b] of [[-24, -12], [24, 12]]) glows.push({ x: gx + a, y: SEA + 3, z: gz + b, color: [1.2, 0.7, 0.3], size: 2.4, lamp: true });

  // ---- boats and the white water behind them
  const all = boatPlan(track, land.inland), fleets = BOATS.map((b) => { const list = all.filter((o) => o.kind === b.kind); return { ...b, list: list.slice(0, Math.max(2, Math.round(list.length * share))) }; }).map((f) => ({ ...f, mesh: add(SHAPES[f.kind], f.list.length) })), count = fleets.reduce((n, f) => n + f.list.length, 0);
  const foam = keep(new THREE.ShaderMaterial({
    ...OVER, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, uniforms: { uTime: clock, uNoise: { value: noise }, uLight: { value: foamLight } },
    vertexShader: `varying vec2 vP; varying float vBack; varying vec3 vAt; void main() { vP = uv; vec4 w = instanceMatrix * vec4(position, 1.0); vAt = w.xyz; vBack = 1.0; gl_Position = projectionMatrix * viewMatrix * w; gl_Position.z = min(gl_Position.z, gl_Position.w * ${FAR_DEPTH.land}); }`,
    fragmentShader: `uniform float uTime; uniform sampler2D uNoise; uniform vec3 uLight; varying vec2 vP; varying vec3 vAt;
      void main() { // uv.y 0 at the bow, 1 at the end; two arms that open, churned water between them
        float x = abs(vP.x - 0.5) * 2.0, n = texture2D(uNoise, vAt.xz * 0.11).g * 0.6 + texture2D(uNoise, vAt.xz * 0.37 + uTime * 0.01).b * 0.4, arm = 0.1 + 0.86 * vP.y;
        float a = exp(-pow((x - arm) / (0.05 + 0.08 * vP.y), 2.0)) * 0.9 + 0.75 * exp(-pow(x / (0.12 + 0.12 * vP.y), 2.0)) * smoothstep(0.1, 0.2, vP.y);
        a *= smoothstep(0.3, 0.62, n + 0.25 * (1.0 - vP.y)) * pow(1.0 - vP.y, 1.4) * smoothstep(0.0, 0.04, vP.y) * exp(-distance(vAt, cameraPosition) / 1400.0);
        gl_FragColor = vec4(uLight, clamp(a, 0.0, 0.85)); }` }));
  const plane = keep(new THREE.PlaneGeometry(1, 1, 1, 1).rotateX(-Math.PI / 2).translate(0, 0, -0.5)); // from the bow back
  { const u = plane.attributes.uv, p = plane.attributes.position; for (let i = 0; i < u.count; i++) u.setXY(i, p.getX(i) + 0.5, -p.getZ(i)); }
  const wakes = new THREE.InstancedMesh(plane, foam, count); wakes.frustumCulled = false; wakes.renderOrder = 9; root.add(wakes); trash.push(wakes);
  let c = 0; for (const f of fleets) f.list.forEach((o, i) => { f.mesh.setColorAt(i, color.setRGB(...(f.kind === 'sail' ? [1, 1, 1] : [[1, 1, 1], [1, 0.86, 0.7], [0.75, 0.9, 1]][Math.floor(o.tone * 3)]))); c++; });

  // ---- balloons, only in fair weather
  const rise = (x, a, b) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
  let away = fair() ? 0 : 1, birdsOut = 0; // 0 in fair weather, 1 when they have flown off
  const rnd = seeded(31), many = Math.max(3, Math.round(8 * share)), sky = Array.from({ length: many }, (_, i) => { const p = track.pointAt(1500 + ((i * 0.618) % 1) * 1250, {}), l = (i % 3 ? 1 : -1) * (120 + rnd() * 300); return { x: p.x + p.nx * l, z: p.z + p.nz * l, y: 52 + rnd() * 78, w: rnd() * 6.28, r: 24 + rnd() * 40 }; }), balls = many ? add(balloon, many) : null;
  sky.forEach((o, i) => balls.setColorAt(i, color.setRGB(...PAINTS[i % PAINTS.length])));

  // ---- gulls, by daylight: two flocks that fly with the road beside the railing
  const birds = Math.round(26 * share), flock = Array.from({ length: birds }, () => ({ s: rnd() * 1300, l: rnd() < 0.6 ? 14.5 + rnd() * 11 : -(46 + rnd() * 12), y: 1.5 + rnd() * 8, v: 11 + rnd() * 5, p: rnd() * 6.28 })), gulls = birds ? add(gull, birds, -2) : null;

  const at = {}, size = new THREE.Vector3(), sea = {};
  function pose() {
    const t = clock.value, heavy = mood.waves ?? 0; let w = 0;
    foamLight.copy(mood.sunColor).multiplyScalar(mood.sunIntensity * 0.1); foamLight.r += sky0.r * (1 - 0.65 * lamps.dark.value); foamLight.g += sky0.g * (1 - 0.65 * lamps.dark.value); foamLight.b += sky0.b * (1 - 0.65 * lamps.dark.value);
    // The balloons rise and drift off before the rain, and come back when it is fair again; the gulls fly off one after another.
    birdsOut = Math.max(rise(lamps.dark.value, 0.3, 0.4), rise(mood.wind ?? 0, 0.52, 0.7));
    if (balls) balls.visible = away < 1; if (gulls) gulls.visible = birdsOut < 1;
    for (const f of fleets) {
      f.list.forEach((o, i) => {
        const p = boatAt(o, t, at); let bob = Math.sin(t * 0.9 + o.phase * 3) * 0.16, pitch = 0, roll = 0;
        // In a storm they ride over the seas, bow up and bow down.
        if (heavy > 0) { const s = Math.sin(p.yaw), k = Math.cos(p.yaw); seasAt(p.x, p.z, time.value, land.inland(p.x, p.z), sea); bob += sea.y * heavy; pitch = -0.7 * heavy * (sea.sx * s + sea.sz * k); roll = 0.7 * heavy * (sea.sx * k - sea.sz * s); }
        q.setFromEuler(e.set(Math.sin(t * 1.1 + o.phase) * 0.025 - (f.kind === 'motor' ? 0.075 : 0) + pitch, p.yaw, Math.sin(t * 0.8 + o.phase * 2) * 0.05 + (f.kind === 'sail' ? 0.13 : 0) + roll, 'YXZ'));
        f.mesh.setMatrixAt(i, m4.compose(v.set(p.x, SEA + bob, p.z), q, size.setScalar(o.scale)));
        const half = f.half * o.scale, long = f.kind === 'motor' ? 130 : half * 4.4, wide = f.kind === 'motor' ? 30 : half * 1.5; v.set(p.x + Math.sin(p.yaw) * half * 0.9, SEA + 0.12, p.z + Math.cos(p.yaw) * half * 0.9); wakes.setMatrixAt(w++, m4.compose(v, q.setFromEuler(e.set(0, p.yaw, 0, 'YXZ')), size.set(wide, 1, long * (1 - 0.999 * Math.min(1, heavy * 3)))));
      });
      f.mesh.instanceMatrix.needsUpdate = true;
    }
    wakes.instanceMatrix.needsUpdate = true;
    if (balls) { sky.forEach((o, i) => { const a = o.w + t * 0.012; balls.setMatrixAt(i, m4.compose(v.set(o.x + Math.cos(a) * o.r, o.y + Math.sin(t * 0.11 + o.w) * 4 + away * away * 420, o.z + Math.sin(a) * o.r), q.setFromEuler(e.set(0, o.w + t * 0.02, Math.sin(t * 0.3 + o.w) * 0.02)), one)); }); balls.instanceMatrix.needsUpdate = true; }
    if (gulls) { flock.forEach((o, i) => { const p = track.pointAt(BRIDGE.from - 60 + (o.s + o.v * t) % 1300, at), side = o.l + Math.sin(t * 0.35 + o.p) * 2.4, glide = Math.max(0, Math.sin(t * 0.5 + o.p * 2)), flap = 0.35 * glide + (1 - glide) * Math.sin(t * 9 + o.p); v.set(p.x + p.nx * side, p.y + o.y + Math.sin(t * 0.6 + o.p) * 1.2, p.z + p.nz * side); q.setFromEuler(e.set(0, Math.atan2(p.tx, p.tz), Math.sin(t * 0.35 + o.p) * 0.3, 'YXZ')); const big = 1.25 * (1 - rise(birdsOut * 1.4 - 0.4 * ((i * 0.618) % 1), 0.5, 1)); gulls.setMatrixAt(i, m4.compose(v, q, size.set(big, big * flap, big))); }); gulls.instanceMatrix.needsUpdate = true; }
  }
  pose();
  return {
    root, glows,
    /** Nothing moves while the bay is far away. */
    update(dt, focus, age = null) { clock.value = (age ?? clock.value + dt) % 7200; away = Math.min(1, Math.max(0, away + (fair() ? -dt : dt) / 45)); if (Math.hypot(focus.x - mid.x, focus.z - mid.z) < SEEN && root.visible) pose(); },
    dispose() { root.removeFromParent(); for (const o of trash) o.dispose(); },
  };
}
