// What stands over and beside the road: gantries with green boards and a line of lights, noise walls with glass, blades against the
// glare between the carriageways, steel joints where the deck rests on its pillars.
import * as THREE from 'three';
import { Steel } from '../port/build.js';
import { scatter } from '../instances.js';
import { OTHER_SIDE } from './oncoming.js';
import { BRIDGE } from './bridge.js';
import { depthIn } from './tubeLight.js';
import { edgeAt } from './junctions.js';
import { buildSummitGate, leftOf, summitGantries } from './summitGate.js';
import { builtMaterial, FACE, OVER } from './surfaces.js';

const PICTURE = 6, LIT = 7;      // skins beside FACE: a board that lamps shine on, light points
const W = 1024, H = 2048, GREEN = '#0b6a46', BROWN = '#6a3a1c', INK = '#eef7f0';
const STEEL = [0.3, 0.315, 0.32], DARK = [0.07, 0.075, 0.08], BLADE = [0.05, 0.17, 0.12];
const FONT = (px, w = 700) => `${w} ${px}px "Barlow Condensed", "Arial Narrow", Arial, sans-serif`;
/** Boards: names of places (invented), what the lanes do, the sign of the road. */
const BOARDS = [['Misaki Harbour', 'Shirahama Bridge', '2 km'], ['Akatsuki City', 'Hoshimi', '4 km'], ['Central Akatsuki', 'Ferry Pier', '1 km'], ['Hill Gate Tunnel', 'Umikaze Coast', '3 km'], ['Umikaze', 'Lighthouse Point', '2 km'], ['Bay Tunnel', 'Akatsuki City', '1 km'],
  ['Kazemine Pass', 'Mountain Road', '1.3 km', 'M2'], ['Kazemine Pass', 'Mountain Road', 'Exit', 'M2'], ['Akatsuki City', 'Hoshimi', 'Ahead'],
  ...['500 m', '100 m', 'Exit'].map((far) => ['Kazemine Summit', 'View Point', far, 'M3', BROWN]), ['Kazemine Pass', 'Akatsuki City', 'Ahead', 'M2', GREEN, 0]];
/** Boards 6 and up lie below the words on the sheet; those of a route have its own sign and an arrow to the left; brown: something to look at. */
const boardAt = (i) => [(i % 2) * 512, i < 6 ? Math.floor(i / 2) * 260 : 1014 + Math.floor((i - 6) / 2) * 258];
/** Name over the gate of the summit road, beside the words. */
const PLATE = [514, 790, 508, 102];
const WORDS = ['KEEP YOUR DISTANCE', 'SMOOTH TRAFFIC', 'TUNNEL  LIGHTS ON', 'STRONG WIND'];
/** Along the road, and which board: [m, board, words, second board over the left lanes instead of the words]. */
export const GANTRIES = [[560, 0, 3], [1330, 0, 0], [2480, 5, 2], [3150, 5, 2, 6], [4440, 8, 1, 7], [4700, 1, 1], [5710, 2, 0], [6120, 2, 1], [6900, 3, 0], [7800, 3, 2], [8900, 4, 1], [9560, 4, 3]];
/** Noise walls: from, to, side (1 left edge, -1 the far edge of the other carriageway). */
export const SCREENS = [[4480, 4780, -1], [4800, 4940, 1], [5520, 5900, -1], [6180, 6330, 1], [6480, 6860, -1], [7010, 7160, 1], [7330, 7800, -1], [2640, 3080, -1]];

function sheet() {
  const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, W, H); g.textBaseline = 'middle';
  BOARDS.forEach(([a, b, far, road = 'A7', ground = GREEN, turn = road === 'A7' ? 0 : -Math.PI / 4], i) => {
    g.save(); g.translate(...boardAt(i)); g.beginPath(); g.rect(0, 0, 510, 256); g.clip(); g.fillStyle = ground; g.fillRect(0, 0, 512, 260); g.strokeStyle = INK; g.lineWidth = 6; g.beginPath(); g.roundRect(9, 9, 492, 238, 14); g.stroke(); g.fillStyle = INK;
    g.font = FONT(70); g.textAlign = 'left'; for (const [t, y] of [[a, 66], [b, 138]]) { g.save(); g.translate(28, y); g.scale(Math.min(1, 440 / g.measureText(t).width), 1); g.fillText(t, 0, 0); g.restore(); }
    g.font = FONT(58); g.fillText(far, 120, 208); g.save(); g.translate(62, 206); g.rotate(turn); g.translate(-62, -206); g.beginPath(); g.moveTo(52, 232); g.lineTo(52, 200); g.lineTo(38, 200); g.lineTo(62, 176); g.lineTo(86, 200); g.lineTo(72, 200); g.lineTo(72, 232); g.fill(); g.restore();
    g.fillStyle = '#f2f4f2'; g.beginPath(); g.roundRect(400, 182, 84, 50, 10); g.fill(); g.fillStyle = ground; g.font = FONT(44, 800); g.textAlign = 'center'; g.fillText(road, 442, 208); g.restore();
  });
  WORDS.forEach((t, i) => { g.save(); g.translate(0, 790 + i * 56); g.fillStyle = '#ff9d1c'; g.font = FONT(48, 800); g.textAlign = 'center'; g.fillText(t, 256, 28); g.restore(); });
  g.save(); g.translate(PLATE[0], PLATE[1]); g.fillStyle = '#2a170c'; g.fillRect(0, 0, PLATE[2], PLATE[3]); g.strokeStyle = '#c98a3c'; g.lineWidth = 3; g.strokeRect(6, 6, PLATE[2] - 12, PLATE[3] - 12); g.fillStyle = '#ffe2b0'; g.textAlign = 'center'; g.font = FONT(60, 800); g.fillText('KAZEMINE SUMMIT', PLATE[2] / 2, 42); g.font = FONT(27); g.fillText('VIEW POINT  444 m', PLATE[2] / 2, 82); g.restore();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
const rect = (x, y, w, h) => { const u0 = (x + 1) / W, u1 = (x + w - 1) / W, v0 = 1 - (y + h - 1) / H, v1 = 1 - (y + 1) / H; return [u0, v0, u1, v0, u1, v1, u0, v1]; };

/** Local: x to the left of the road, z along it; a driver sees the side at -z and reads toward -x. */
function gantry(s, board, words, edge, second, R = -OTHER_SIDE / 2) {
  const L = edge + 1.7, y = 6.3, tall = 1.5;
  for (const x of [L, R]) { s.tube([[x, -1.5, 0], [x, y + tall + 0.1, 0]], [0.24, 0.2], STEEL, 14, FACE.steel); s.box(x - 0.42, -1.5, -0.42, x + 0.42, 0.1, 0.42, [0.3, 0.3, 0.29], FACE.stone); }
  // Two frames with diagonals carry it across.
  for (const z of [-0.45, 0.45]) { for (const h of [y, y + tall]) s.tube([[R, h, z], [L, h, z]], 0.075, STEEL, 8, FACE.steel); for (let i = 0; i < 12; i++) { const a = R + (L - R) * i / 12, b = R + (L - R) * (i + 1) / 12; s.tube([[a, i % 2 ? y + tall : y, z], [b, i % 2 ? y : y + tall, z]], 0.04, STEEL, 6, FACE.steel); } }
  for (let i = 0; i <= 12; i++) { const x = R + (L - R) * i / 12; for (const h of [y, y + tall]) s.box(x - 0.035, h - 0.035, -0.45, x + 0.035, h + 0.035, 0.45, STEEL, FACE.steel); }
  const face = (x, h, wide, high, uv, skin, c = [1, 1, 1]) => s.quad([x + wide / 2, h - high / 2, -0.75], [x - wide / 2, h - high / 2, -0.75], [x - wide / 2, h + high / 2, -0.75], [x + wide / 2, h + high / 2, -0.75], c, skin, uv);
  // The big board over the right lanes, words of light over the left ones; lamps on arms shine on the board from below.
  const wide = 6.6, high = 3.3, by = y + 0.9; for (const [bx, board1] of second === undefined ? [[R + 5.2, board]] : [[R + 5.2, board], [L - 4.9, second]]) { s.box(bx - wide / 2 - 0.05, by - high / 2 - 0.05, -0.74, bx + wide / 2 + 0.05, by + high / 2 + 0.05, -0.62, DARK, FACE.steel); face(bx, by, wide, high, rect(...boardAt(board1), 510, 256), PICTURE);
  for (const e of [-1, 0, 1]) { const x = bx + e * 2.2; s.beam([x, by - high / 2, -0.7], [x, by - high / 2 - 0.2, -1.6], 0.05, 0.05, STEEL, FACE.steel); s.box(x - 0.35, by - high / 2 - 0.26, -1.7, x + 0.35, by - high / 2 - 0.16, -1.52, DARK, FACE.steel); }
  for (let x = bx - wide / 2 + 0.7; x < bx + wide / 2; x += 1.3) s.box(x - 0.04, by - high / 2, -0.62, x + 0.04, by + high / 2, -0.5, STEEL, FACE.steel); }
  if (second !== undefined) return;
  const lx = L - 4.6; s.box(lx - 3.2, y + 0.1, -0.74, lx + 3.2, y + 1.4, -0.3, DARK, FACE.steel); face(lx, y + 0.75, 6.1, 0.92, rect(0, 790 + words * 56, 512, 54), LIT, [2.1, 2.1, 2.1]);
  // Camera and its box.
  s.box(-0.9, y - 0.42, -0.75, -0.7, y - 0.22, -0.3, [0.5, 0.5, 0.5], FACE.plain); s.box(-0.84, y - 0.22, -0.55, -0.76, y, -0.45, STEEL, FACE.steel);
}

/**
 * @param {THREE.Group} group @param {object} track contract Track
 * @param {{ map, noise: THREE.Texture, lit: { value: number }, onDam: (d: number) => boolean }} o
 */
export function createRoadside(group, track, { map, noise, lit, onDam }) {
  const root = new THREE.Group(), trash = [], keep = (x) => { trash.push(x); return x; }, half = track.def.width / 2 + track.def.runoff, tunnels = track.def.tunnels ?? [], at = {}, pieces = [], L = track.length;
  root.name = 'roadside'; group.add(root);
  const tex = keep(sheet()), on = { value: 1 }, options = {
    map, noise, on, key: '-roadside', uniforms: { tBoard: { value: tex }, uLamps: lit }, head: 'uniform sampler2D tBoard; uniform float uLamps;',
    more: 'vec3 board = texture2D(tBoard, vM).rgb; if (skin == 6) { diffuseColor.rgb = board * 0.8; shine = board * uLamps * 0.3; } else if (skin == 7) { shine = board * vColor * 0.55; diffuseColor.rgb = vec3(0.012); }',
  };
  const mat = keep(builtMaterial(options)), flat = keep(builtMaterial(options)); flat.polygonOffset = true; flat.polygonOffsetFactor = -4; flat.polygonOffsetUnits = -4;
  const show = (s, m, x, z, far, order = -2) => { const mesh = new THREE.Mesh(keep(s.geometry()), m); mesh.receiveShadow = true; mesh.castShadow = m === mat; mesh.renderOrder = order; root.add(mesh); pieces.push({ mesh, x, z, far }); };
  const spot = (d, l, y) => { const p = track.pointAt(d, at); return [p.x + p.nx * l, p.y + y, p.z + p.nz * l]; };

  for (const [d, board, words, second] of GANTRIES) { const p = track.pointAt(d, at), s = new Steel(), x = p.x, z = p.z; s.place(x, p.y, z, Math.atan2(p.tx, p.tz), (t) => gantry(t, board, words, edgeAt(track, d), second)); show(s, mat, x, z, 900); }
  // Over the road through the mountains, before the one up to the summit leaves it.
  const build = (fn, x, y, z, yaw, far) => { const s = new Steel(); s.place(x, y, z, yaw, fn); show(s, mat, x, z, far); };
  for (const [d, board, second] of summitGantries(track)) { const p = track.pointAt(d, at), o = track.routeOf(d); build((t) => gantry(t, board, 0, leftOf(track, d), second, -o.half - o.def.runoff - 1.7), p.x, p.y, p.z, Math.atan2(p.tx, p.tz), 900); }
  buildSummitGate(track, build, (s, x, y, wide, high, z) => s.quad([x + wide / 2, y - high / 2, z], [x - wide / 2, y - high / 2, z], [x - wide / 2, y + high / 2, z], [x + wide / 2, y + high / 2, z], [1.6, 1.6, 1.6], LIT, rect(...PLATE)));

  // ---- noise walls: posts of steel, ribbed panels below, clear glass with a rail above
  const glass = keep(new THREE.MeshStandardMaterial({ ...OVER, color: '#5d7f86', opacity: 0.2, roughness: 0.08, side: THREE.DoubleSide }));
  for (const [from, to, side] of SCREENS) for (let a = from; a < to; a += 100) {
    const s = new Steel(), g = new Steel(), end = Math.min(to, a + 100), l = side > 0 ? half + 0.55 : -OTHER_SIDE - half - 0.45, mid = spot((a + end) / 2, l, 0);
    for (let d = a; d < end - 0.1; d += 4) {
      const e = Math.min(end, d + 4), p = (q, y, o = 0) => spot(q, l + o, y); s.beam(p(d, 0), p(d, 3.7), 0.16, 0.18, STEEL, FACE.steel); s.beam(p(d, 3.7), p(d, 4.25, -side * 0.55), 0.14, 0.14, STEEL, FACE.steel);
      const pair = side > 0 ? [e, d] : [d, e]; // seen from the road first, then from outside
      s.quad(p(pair[0], 0.95), p(pair[1], 0.95), p(pair[1], 2.0), p(pair[0], 2.0), [0.33, 0.36, 0.35], FACE.ribs); s.quad(p(pair[1], 0.95, side * 0.08), p(pair[0], 0.95, side * 0.08), p(pair[0], 2.0, side * 0.08), p(pair[1], 2.0, side * 0.08), [0.3, 0.32, 0.31], FACE.ribs);
      for (const y of [2.03, 3.68]) s.beam(p(d, y), p(e, y), 0.07, 0.07, STEEL, FACE.steel); s.beam(p(d, 4.25, -side * 0.55), p(e, 4.25, -side * 0.55), 0.06, 0.06, STEEL, FACE.steel);
      g.quad(p(d, 2.05), p(e, 2.05), p(e, 3.65), p(d, 3.65), [1, 1, 1]); g.quad(p(d, 3.7), p(e, 3.7), p(e, 4.23, -side * 0.55), p(d, 4.23, -side * 0.55), [1, 1, 1]);
    }
    show(s, mat, mid[0], mid[2], 650); show(g, glass, mid[0], mid[2], 260, 2); root.children.at(-1).castShadow = false;
  }

  // ---- joints of the deck: a comb of steel across both carriageways, above every second pair of pillars
  for (let a = 0; a < L; a += 450) {
    const s = new Steel(), mid = spot(Math.min(L - 1, a + 225), 0, 0);
    for (let d = a; d < Math.min(L - 30, a + 450); d += 90) {
      if (onDam(d) || depthIn(tunnels, d) > -5) continue;
      for (const c of [0, -OTHER_SIDE]) { const e = half - 0.55; for (const [u, w, tone] of [[-0.22, 0.1, STEEL], [-0.1, 0.16, [0.012, 0.012, 0.013]], [0.08, 0.1, STEEL]]) for (let k = 0; k < 6; k++) { const l0 = c - e + 2 * e * k / 6, l1 = c - e + 2 * e * (k + 1) / 6, q = (v, l) => { const p = spot(v, l, 0); p[1] = (c === 0 ? track.heightAt(p[0], p[2]) : p[1]) + 0.012; return p; }; s.quad(q(d + u, l1), q(d + u, l0), q(d + u + w, l0), q(d + u + w, l1), tone, FACE.plain); } }
    }
    if (s.idx.length) show(s, flat, mid[0], mid[2], 420, 0);
  }

  // ---- blades between the carriageways: from an angle they close to a wall and hide the lamps that come toward you
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), items = [], blade = new Steel();
  blade.box(-0.13, 0, -0.012, 0.13, 0.62, 0.012, BLADE, FACE.steel); blade.box(-0.05, -0.12, -0.05, 0.05, 0.02, 0.05, STEEL, FACE.steel); const shape = keep(blade.geometry());
  const quiet = (d) => depthIn(tunnels, d) > -3 || (d > BRIDGE.from && d < BRIDGE.to) || GANTRIES.some(([g]) => Math.abs(g - d) < 1.2);
  for (let d = 0; d < L; d += 2.1) { if (quiet(d) || (d % 700) > 560) continue; const p = track.pointAt(d, at); for (const l of [-half - 0.08]) items.push({ m: m.compose(v.set(p.x + p.nx * l, p.y + 1.02, p.z + p.nz * l), q.setFromAxisAngle(Y, Math.atan2(p.tx, p.tz) + 0.35), one).clone() }); }
  const blades = scatter(root, [{ geometry: shape, material: mat, cast: false }], items, { cell: 160, hideAt: 260 });

  return {
    root,
    update(focus) { blades.update(focus); for (const o of pieces) { const dx = o.x - focus.x, dz = o.z - focus.z; o.mesh.visible = dx * dx + dz * dz < o.far * o.far; } },
    dispose() { root.removeFromParent(); blades.dispose(); for (const t of trash) t.dispose(); },
  };
}
