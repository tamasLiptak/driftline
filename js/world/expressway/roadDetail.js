// The small things of the road: numbers, words and arrows in paint, repaired patches, rubber, drains; on the barriers rails,
// reflectors, distance plates, boxes for help calls, arrow boards in the bends, cameras on poles.
import * as THREE from 'three';
import { Steel } from '../port/build.js';
import { scatter } from '../instances.js';
import { seeded } from '../noise.js';
import { LANE } from '../../track/trackDefs.js';
import { depthIn } from './tubeLight.js';
import { builtMaterial, FACE, OVER } from './surfaces.js';
import { SCREENS, GANTRIES } from './roadside.js';
import { BRIDGE } from './bridge.js';
import { STATION } from '../../track/stations.js';

const PAINT = 6, PATCH = 7, RUBBER = 8, DRAIN = 9, PLATE = 10;
const STEEL = [0.32, 0.335, 0.34], DARK = [0.05, 0.053, 0.058];
const SIZE = 1024, FONT = (px, w = 800) => `${w} ${px}px "Barlow Condensed", "Arial Narrow", Arial, sans-serif`;
/** Pictures on the sheet: x, y, w, h. */
const AT = { limit: [0, 0, 250, 250], slow: [256, 0, 380, 250], arrow: [640, 0, 120, 250], left: [764, 0, 120, 250], a7: [888, 0, 130, 250], chevron: [0, 512, 250, 250], sos: [256, 512, 250, 250], round: [512, 512, 250, 250], digits: [0, 780, 1000, 100] };
const uvOf = ([x, y, w, h]) => { const u0 = (x + 2) / SIZE, u1 = (x + w - 2) / SIZE, v0 = 1 - (y + h - 2) / SIZE, v1 = 1 - (y + 2) / SIZE; return [u0, v0, u1, v0, u1, v1, u0, v1]; };
const digit = (c) => { const [x, y, , h] = AT.digits, i = '0123456789'.indexOf(c); return uvOf([x + i * 100, y, 100, h]); };

function sheet() {
  const c = document.createElement('canvas'); c.width = c.height = SIZE; const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, SIZE, SIZE); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff';
  const inBox = (n, fn) => { const [x, y, w, h] = AT[n]; g.save(); g.translate(x, y); g.beginPath(); g.rect(0, 0, w, h); g.clip(); fn(w, h); g.restore(); }, word = (t, px) => (w, h) => { g.font = FONT(px); g.save(); g.translate(w / 2, h / 2 + 8); g.scale(Math.min(1.4, (w - 14) / g.measureText(t).width), (h - 10) / px * 1.32); g.fillText(t, 0, 0); g.restore(); };
  inBox('limit', word('80', 200)); inBox('slow', word('SLOW', 180)); inBox('a7', word('A7', 160));
  inBox('arrow', (w, h) => { g.fillRect(w / 2 - 9, 95, 18, h); g.beginPath(); g.moveTo(w / 2, 4); g.lineTo(w / 2 + 34, 110); g.lineTo(w / 2 - 34, 110); g.fill(); });
  inBox('left', (w, h) => { g.fillRect(70, 110, 18, h); g.fillRect(40, 110, 48, 20); g.beginPath(); g.moveTo(4, 120); g.lineTo(48, 50); g.lineTo(48, 190); g.fill(); });
  inBox('chevron', (w, h) => { g.fillStyle = '#f2b705'; g.fillRect(0, 0, w, h); g.fillStyle = '#0b0b0b'; g.beginPath(); g.moveTo(150, 14); g.lineTo(40, h / 2); g.lineTo(150, h - 14); g.lineTo(212, h - 14); g.lineTo(102, h / 2); g.lineTo(212, 14); g.fill(); });
  inBox('sos', (w, h) => { g.fillStyle = '#0b7a4b'; g.fillRect(0, 0, w, h); g.strokeStyle = '#fff'; g.lineWidth = 8; g.strokeRect(12, 12, w - 24, h - 24); g.fillStyle = '#fff'; g.font = FONT(120); g.fillText('SOS', w / 2, 92); g.font = FONT(54); g.fillText('HELP CALL', w / 2, 188); });
  inBox('round', (w, h) => { g.fillStyle = '#c4161c'; g.beginPath(); g.arc(w / 2, h / 2, 122, 0, 7); g.fill(); g.fillStyle = '#f4f4f0'; g.beginPath(); g.arc(w / 2, h / 2, 94, 0, 7); g.fill(); g.fillStyle = '#16307e'; g.font = FONT(140); g.fillText('80', w / 2, h / 2 + 8); });
  inBox('digits', (w, h) => { g.fillStyle = '#0b6a46'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.font = FONT(100); for (let i = 0; i < 10; i++) g.fillText(String(i), i * 100 + 50, h / 2 + 6); });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

/** Stretches with a steel rail on the left barrier: from, to. */
const railed = (d) => (d % 900) > 330 && !SCREENS.some(([a, b, s]) => s > 0 && d > a - 4 && d < b + 4);

/** @returns {{ root, update(focus), dispose() }} */
export function createRoadDetail(group, track, { map, noise, lit, share = 1 }) {
  const root = new THREE.Group(), trash = [], keep = (x) => { trash.push(x); return x; }, pieces = [], L = track.length, half = track.def.width / 2, wall = half + track.def.runoff, tunnels = track.def.tunnels ?? [], at = {}, rnd = seeded(3131);
  root.name = 'road detail'; group.add(root);
  const tex = keep(sheet()), o = { map, noise, on: { value: lit ? 1 : 0 }, uniforms: { tMarks: { value: tex } }, head: 'uniform sampler2D tMarks;' };
  const flat = keep(builtMaterial({ ...o, key: '-marks', more: `{
      vec4 worn = texture2D(uNoise, vAt.xz * 0.31), fleck = texture2D(uNoise, vAt.xz * 1.3); float a = 0.0;
      if (skin == 6) { a = smoothstep(0.35, 0.65, texture2D(tMarks, vM).r) * smoothstep(0.24, 0.5, worn.r * 0.7 + fleck.g * 0.45); diffuseColor.rgb = vec3(0.4, 0.4, 0.38) * (0.8 + 0.3 * worn.b); }
      else if (skin == 7) { // a repaired patch: finer and darker, its edge sealed with tar. uv in m from one corner, colour.xy its size
        vec2 size = vColor.xy * 40.0, e = min(vM, size - vM); float rim = min(e.x, e.y) + (worn.g - 0.5) * 0.1, tar = 0.7 - 0.7 * smoothstep(0.012, 0.035, abs(rim - 0.05)); a = smoothstep(-0.01, 0.02, rim) * mix(0.6, 0.85, tar);
        diffuseColor.rgb = mix(vec3(0.05, 0.05, 0.051) * (0.55 + 0.9 * grit.g) * (0.75 + 0.5 * worn.b) * (0.8 + vColor.z), vec3(0.014), tar); }
      else if (skin == 8) { float x = abs(vM.x - 0.5) * 2.0; a = vColor.x * (1.0 - smoothstep(0.55, 1.0, x)) * (0.45 + 0.6 * worn.r) * (0.75 + 0.25 * sin(vM.x * 38.0)) * smoothstep(0.0, 0.2, vM.y) * smoothstep(1.0, 0.7, vM.y); diffuseColor.rgb = vec3(0.007); }
      else if (skin == 9) { vec2 q = vec2(fract(vM.x * 9.0), vM.y); a = 1.0; float bar = step(0.42, q.x) * step(0.07, q.y) * step(q.y, 0.93); diffuseColor.rgb = mix(vec3(0.075, 0.07, 0.066), vec3(0.004), bar); }
      diffuseColor.a = a; }` }));
  Object.assign(flat, OVER, { polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
  const solid = keep(builtMaterial({ ...o, key: '-plates', more: 'if (skin == 10) { vec3 p = texture2D(tMarks, vM).rgb; diffuseColor.rgb = p * 0.7; shine = p * vColor * uOn; }' }));
  const cells = new Map(), cell = (d) => { const k = Math.floor(d / 200); if (!cells.has(k)) cells.set(k, { flat: new Steel(), solid: new Steel() }); return cells.get(k); };
  const open = (d, room = 4) => depthIn(tunnels, d) < -room, over = (d) => ((d % L) + L) % L;
  /** A strip on the road from d0 to d1 and from the lateral r (right) to l (left), side(t) moves it. */
  const lay = (d0, d1, r, l, color, skin, uv, side = () => 0) => {
    const n = Math.max(1, Math.ceil((d1 - d0) / 3)), m = Math.max(1, Math.ceil((l - r) / 2)), s = cell(over(d0)).flat;
    const p = (d, x) => { const q = track.pointAt(over(d), at), a = q.x + q.nx * x, b = q.z + q.nz * x; return [a, track.heightAt(a, b) + 0.008, b]; };
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const t0 = i / n, t1 = (i + 1) / n, f0 = j / m, f1 = (j + 1) / m, a = d0 + (d1 - d0) * t0, b = d0 + (d1 - d0) * t1, x0 = r + (l - r) * f0, x1 = r + (l - r) * f1; // f runs to the left, a reader sees u from left to right
      const U = (f) => uv[2] + (uv[0] - uv[2]) * f, V = (t) => uv[1] + (uv[3] - uv[1]) * t; s.quad(p(a, x1 + side(t0)), p(a, x0 + side(t0)), p(b, x0 + side(t1)), p(b, x1 + side(t1)), color, skin, [U(f1), V(t0), U(f0), V(t0), U(f0), V(t1), U(f1), V(t1)]); }
  };
  const box = (name) => { const u = uvOf(AT[name]); return [u[0], u[1], u[4], u[5]]; }, lanes = track.def.lanes, middle = (i) => ((lanes - 1) / 2 - i) * LANE;

  // ---- on the road
  for (let d = 120; d < L - 40; d += 640) if (open(d, 20)) for (let i = 0; i < lanes; i++) lay(d + i * 0.4, d + i * 0.4 + 7, middle(i) - 0.95, middle(i) + 0.95, [1, 1, 1], PAINT, box('limit'));
  for (const s of track.stations) { const d = over(s.at - STATION.long - 46); for (let k = 0; k < 3; k++) if (open(over(d - k * 45))) lay(over(d - k * 45), over(d - k * 45) + 6, middle(0) - 0.6, middle(0) + 0.6, [1, 1, 1], PAINT, box('left')); }
  for (const [g] of GANTRIES) for (let i = 0; i < lanes; i++) { if (i < lanes - 1) lay(g + 24, g + 30, middle(i) - 0.6, middle(i) + 0.6, [1, 1, 1], PAINT, box('arrow')); else lay(g + 24, g + 30, middle(i) - 0.8, middle(i) + 0.8, [1, 1, 1], PAINT, box('a7')); }
  for (const t of tunnels) for (let i = 0; i < lanes; i++) lay(t.from - 70, t.from - 63, middle(i) - 1.3, middle(i) + 1.3, [1, 1, 1], PAINT, box('slow'));
  for (let d = 30; d < L - 60; d += (16 + rnd() * 62) / share) {
    if (!open(d, 45)) continue; const r = rnd(), x = middle(Math.floor(rnd() * lanes));
    if (r < 0.55) { const wide = r < 0.25 ? LANE - 0.3 : 0.9 + rnd() * 1.3, long = r < 0.25 ? 9 + rnd() * 24 : 1.4 + rnd() * 7, y = x + (r < 0.25 ? 0 : (rnd() - 0.5) * 1.2); lay(d, d + long, y - wide / 2, y + wide / 2, [wide / 40, long / 40, rnd() * 0.5], PATCH, [0, 0, wide, long]); }
    else { const long = 14 + rnd() * 34, bend = (rnd() - 0.5) * 5, k = 0.35 + rnd() * 0.35; for (const e of [-0.78, 0.78]) lay(d, d + long, x + e - 0.13, x + e + 0.13, [k, 0, 0], RUBBER, [0, 0, 1, 1], (t) => bend * t * t); }
  }
  for (let d = 12; d < L - 5; d += 24) if (open(d, 2)) for (const e of [-1, 1]) lay(d, d + 1.1, e * (half + 0.45) - 0.24, e * (half + 0.45) + 0.24, [1, 1, 1], DRAIN, [0, 0, 1, 1]);

  // ---- on the barriers. frame(d, side): x along the reader's right, z toward the driver who comes
  const stand = (d, l, y, turn, fn) => { const p = track.pointAt(over(d), at); cell(over(d)).solid.place(p.x + p.nx * l, p.y + y, p.z + p.nz * l, Math.atan2(p.tx, p.tz) + Math.PI + turn, fn); };
  const face = (t, x, y, z, w, h, uv, glow = 0.12) => t.quad([x - w / 2, y - h / 2, z], [x + w / 2, y - h / 2, z], [x + w / 2, y + h / 2, z], [x - w / 2, y + h / 2, z], [glow, glow, glow], PLATE, uv);
  const rim = wall + 0.18, inYard = (d) => track.stations.some((s) => { const u = d - s.at - L * Math.round((d - s.at) / L); return Math.abs(u) < STATION.long + 4; });
  for (let k = 1; k * 100 < L; k++) { const d = k * 100; if (!open(d) || inYard(d)) continue; const text = String(k).padStart(2, '0'); stand(d, rim, 1, 0.12, (t) => { t.box(-0.03, 0, -0.03, 0.03, 0.5, 0.03, STEEL, FACE.steel); t.box(-0.27, 0.42, -0.03, 0.27 + 0.18 * (text.length - 2), 0.8, 0.01, [0.02, 0.14, 0.09], FACE.plain); [...text].forEach((c, i) => face(t, -0.13 + i * 0.2 + (i === text.length - 1 ? 0.04 : 0), 0.61, 0.014, 0.19, 0.3, digit(c), 0.2)); }); }
  for (let d = 260; d < L; d += 500) if (open(d) && !inYard(d)) stand(d, rim + 0.12, 0, 0, (t) => { t.box(-0.05, 0.9, -0.05, 0.05, 2.9, 0.05, STEEL, FACE.steel); t.box(-0.22, 1.05, -0.18, 0.22, 1.75, 0.18, [0.05, 0.28, 0.17], FACE.plain); t.box(-0.36, 2.2, -0.05, 0.36, 2.92, 0.04, DARK, FACE.plain); face(t, 0, 2.56, 0.045, 0.68, 0.68, uvOf(AT.sos), 0.9); });
  for (let d = 700; d < L; d += 1000) if (open(d) && !inYard(d)) stand(d, rim + 0.1, 0, 0.06, (t) => { t.tube([[0, 0.8, 0], [0, 3.3, 0]], 0.05, STEEL, 8, FACE.steel); t.tube([[0, 2.85, -0.04], [0, 2.85, 0.0]], 0.56, [0.3, 0.3, 0.3], 24, FACE.plain); const u = uvOf(AT.round); t.quad([-0.38, 2.47, 0.012], [0.38, 2.47, 0.012], [0.38, 3.23, 0.012], [-0.38, 3.23, 0.012], [0.22, 0.22, 0.22], PLATE, u.map((v, i) => { const m = i % 2 ? (u[1] + u[5]) / 2 : (u[0] + u[2]) / 2; return m + (v - m) * 0.72; })); });
  for (let d = 420; d < L; d += 780) if (open(d) && !inYard(d)) stand(d, rim + 0.35, 0, 0, (t) => { t.tube([[0, -1, 0], [0, 9.4, 0]], [0.13, 0.08], STEEL, 8, FACE.steel); t.beam([0, 9.2, 0], [1.1, 9.35, 0], 0.07, 0.07, STEEL, FACE.steel); t.box(0.85, 8.95, -0.32, 1.1, 9.18, 0.32, [0.5, 0.5, 0.5], FACE.plain); t.box(-0.2, 1.6, -0.26, 0.2, 2.4, -0.08, [0.42, 0.43, 0.42], FACE.plain); });
  // Bends: boards with arrows on the outer side.
  const a = {}, b = {}; for (let d = 0; d < L; d += 22) { track.pointAt(over(d - 25), a); track.pointAt(over(d + 25), b); const turn = Math.asin(Math.max(-1, Math.min(1, a.tx * b.tz - a.tz * b.tx))), side = turn > 0 ? 1 : -1; /* turn > 0: to the right */
    if (Math.abs(turn) < 0.16 || !open(d) || (side > 0 && (inYard(d) || SCREENS.some(([p, q, s]) => s > 0 && d > p && d < q)))) continue; const u = uvOf(AT.chevron), flip = side > 0 ? [u[2], u[1], u[0], u[1], u[0], u[5], u[2], u[5]] : u; stand(d, side * rim, 0.98, side * 0.3, (t) => { for (const x of [-0.2, 0.2]) t.box(x - 0.025, 0, -0.05, x + 0.025, 0.3, 0, STEEL, FACE.steel); t.box(-0.42, 0.24, -0.03, 0.42, 1.08, 0, DARK, FACE.plain); face(t, 0, 0.66, 0.006, 0.8, 0.8, flip, 0.3); }); }
  for (const { flat: f, solid: s } of cells.values()) for (const [k, m] of [[f, flat], [s, solid]]) if (k.idx.length) { const g = keep(k.geometry()), mesh = new THREE.Mesh(g, m); mesh.receiveShadow = true; mesh.castShadow = false; mesh.renderOrder = m === flat ? 1 : -2; root.add(mesh); pieces.push({ mesh, at: g.boundingSphere ?? (g.computeBoundingSphere(), g.boundingSphere), far: m === flat ? 260 : 420 }); }

  // ---- rails and reflectors, the same piece many times
  const Y = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion(), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), put = (d, l, y) => { const p = track.pointAt(over(d), at); return { m: new THREE.Matrix4().compose(v.set(p.x + p.nx * l, p.y + y, p.z + p.nz * l), q.setFromAxisAngle(Y, Math.atan2(p.tx, p.tz)), one) }; };
  const rail = new Steel(); rail.tube([[0, 0.52, -1.52], [0, 0.52, 1.52]], 0.055, STEEL, 8, FACE.steel); rail.tube([[0, 0.26, -1.52], [0, 0.26, 1.52]], 0.04, STEEL, 6, FACE.steel); rail.box(-0.03, 0, -0.06, 0.03, 0.52, 0.06, STEEL, FACE.steel); rail.box(-0.09, 0, -0.1, 0.09, 0.02, 0.1, STEEL, FACE.steel);
  const eye = new Steel(); eye.box(-0.03, 0, -0.05, 0.03, 0.12, 0.05, DARK, FACE.plain); eye.box(-0.045, 0.03, -0.056, 0.045, 0.1, -0.05, [0.95, 0.45, 0.08], FACE.glow);
  const rails = [], eyes = []; for (let d = 1; d < L; d += 3) if (railed(d) && open(d, 3) && !inYard(d) && !(d > BRIDGE.from - 5 && d < BRIDGE.to + 5)) rails.push(put(d, rim, 1)); for (let d = 6; d < L; d += 12) if (open(d, 1)) { if (!inYard(d)) eyes.push(put(d, wall + 0.02, 0.72)); eyes.push(put(d, -wall - 0.02, 0.72)); }
  const sets = [scatter(root, [{ geometry: keep(rail.geometry()), material: solid, cast: false }], rails, { cell: 180, hideAt: 280 }), scatter(root, [{ geometry: keep(eye.geometry()), material: solid, cast: false }], eyes, { cell: 220, hideAt: 260 })];
  return {
    root,
    update(focus) { for (const s of sets) s.update(focus); for (const o of pieces) { const dx = o.at.center.x - focus.x, dz = o.at.center.z - focus.z, r = o.far + o.at.radius * 0.5; o.mesh.visible = dx * dx + dz * dz < r * r; } },
    dispose() { root.removeFromParent(); for (const s of sets) s.dispose(); for (const t of trash) t.dispose(); },
  };
}
