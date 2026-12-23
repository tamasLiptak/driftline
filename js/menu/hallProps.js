// Furniture of the garage hall (hall.js): lift, benches, cabinets, tires, lamps, beams, the neon sign. Everything goes into
// one merged mesh: colour, surface (roughness, metal, own light) and a place in one drawn atlas per vertex, so the whole
// workshop is a single draw call. Large faces are cut into cells, because the light of the room is stored per vertex.
// The kit also notes simple blocks (`blocks`) that throw the baked shadows.
import * as THREE from 'three';
import { seeded } from '../world/noise.js';

const PX = 1024;
/** Cells of the atlas [x, y, w, h] in px, first row at the top. `grunge` covers GRUNGE_M metres and dirties every plain part. */
const CELLS = {
  grunge: [0, 0, 512, 512], pegboard: [512, 0, 512, 256], banner: [512, 256, 512, 192], sign: [512, 448, 256, 64], label: [768, 448, 256, 64],
  posterPass: [0, 512, 192, 272], posterFuel: [192, 512, 192, 272], posterTorq: [384, 512, 192, 272], posterCar: [576, 512, 192, 272],
  clock: [768, 512, 128, 128], cartonA: [896, 512, 128, 128], cartonB: [768, 640, 128, 128], oilcan: [896, 640, 128, 128], hazard: [0, 800, 512, 48], plate: [512, 800, 256, 128], soft: [0, 860, 256, 128], silk: [256, 860, 128, 128],
};
const GRUNGE_M = 1.7;
const FONT = '"Barlow Condensed", "Arial Narrow", Arial, sans-serif';

/** Posters, labels, tools on the pegboard and the dirt every part wears. Drawn once per hall. */
export function propAtlas() {
  const c = document.createElement('canvas');
  c.width = c.height = PX;
  const g = c.getContext('2d', { willReadFrequently: true }), rnd = seeded(77); // drawn by the CPU: reading it back from the card takes half a second
  g.fillStyle = '#fff'; g.fillRect(0, 0, PX, PX);
  const cell = (name, draw) => { const [x, y, w, h] = CELLS[name]; g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x, y); draw(w, h); g.restore(); };
  const text = (s, x, y, size, color, { align = 'center', italic = true, weight = 800, max } = {}) => {
    g.font = `${italic ? 'italic ' : ''}${weight} ${size}px ${FONT}`; g.textAlign = align; g.textBaseline = 'middle'; g.fillStyle = color; g.fillText(s, x, y, max);
  };
  const ridge = (w, y, amp, n, seed) => { const r = seeded(seed); g.beginPath(); g.moveTo(0, 999); g.lineTo(0, y); for (let i = 0; i <= n; i++) g.lineTo((i / n) * w, y - amp * (i % 2 ? r() : r() * 0.35)); g.lineTo(w, 999); g.fill(); };

  cell('grunge', (w, h) => {
    g.fillStyle = '#e6e6e6'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 260; i++) { const v = rnd() < 0.7 ? 90 : 255; g.fillStyle = `rgba(${v},${v},${v},${0.03 + rnd() * 0.05})`; g.beginPath(); g.ellipse(rnd() * w, rnd() * h, 8 + rnd() * 60, 6 + rnd() * 30, rnd() * 3, 0, 7); g.fill(); }
    for (let i = 0; i < 150; i++) { g.strokeStyle = `rgba(${rnd() < 0.5 ? '255,255,255' : '40,38,36'},${0.1 + rnd() * 0.25})`; g.lineWidth = 0.5 + rnd(); const x = rnd() * w, y = rnd() * h, a = rnd() * 6.3, l = 5 + rnd() * 50; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); }
    for (let i = 0; i < 500; i++) { g.fillStyle = `rgba(60,48,38,${rnd() * 0.35})`; g.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 2, 1 + rnd() * 2); }
  });
  cell('pegboard', (w, h) => {
    g.fillStyle = '#4a4d50'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#26282a'; for (let y = 6; y < h; y += 12) for (let x = 6; x < w; x += 12) g.fillRect(x, y, 3, 3);
    // Spanners by size, screwdrivers, pliers, a saw and hammers, each with its shadow on the board.
    const tool = (draw) => { g.save(); g.translate(4, 5); g.globalAlpha = 0.45; g.fillStyle = g.strokeStyle = '#000'; draw(true); g.restore(); draw(false); };
    for (let i = 0; i < 12; i++) tool((s) => {
      const x = 24 + i * 19, l = 62 + i * 7; if (!s) g.fillStyle = g.strokeStyle = '#c3c8cc';
      g.lineWidth = 5; g.beginPath(); g.moveTo(x, 26); g.lineTo(x, 26 + l); g.stroke(); g.lineWidth = 4;
      g.beginPath(); g.arc(x, 22, 6, 2.2, 7.2); g.stroke(); g.beginPath(); g.arc(x, 32 + l, 6, 0, 7); g.stroke();
    });
    for (let i = 0; i < 9; i++) tool((s) => {
      const x = 278 + i * 17; if (!s) g.fillStyle = ['#d23b2e', '#e8b21c', '#2f6fd0'][i % 3]; g.fillRect(x - 5, 22, 10, 34); if (!s) g.fillStyle = '#c3c8cc'; g.fillRect(x - 1.5, 56, 3, 34 + (i % 4) * 9);
    });
    for (let i = 0; i < 4; i++) tool((s) => { const x = 40 + i * 52; if (!s) g.strokeStyle = i % 2 ? '#c8372c' : '#2a5fb4'; g.lineWidth = 7; g.beginPath(); g.moveTo(x - 9, 236); g.quadraticCurveTo(x - 10, 206, x, 196); g.quadraticCurveTo(x + 10, 206, x + 9, 236); g.stroke(); if (!s) g.fillStyle = '#aeb4b8'; g.fillRect(x - 5, 178, 10, 18); });
    for (let i = 0; i < 3; i++) tool((s) => { const x = 280 + i * 56; if (!s) g.fillStyle = '#8a5a30'; g.fillRect(x - 4, 150, 8, 84); if (!s) g.fillStyle = '#9ba1a6'; g.fillRect(x - 20, 138, 40, 16); });
    tool((s) => { if (!s) g.strokeStyle = '#d8a01a'; g.lineWidth = 5; g.beginPath(); g.arc(468, 70, 30, 0, 7); g.stroke(); g.beginPath(); g.arc(468, 70, 22, 0, 7); g.stroke(); });
    tool((s) => { if (!s) g.fillStyle = '#b6bcc1'; g.beginPath(); g.moveTo(438, 170); g.lineTo(500, 190); g.lineTo(500, 200); g.lineTo(438, 214); g.fill(); });
  });
  cell('banner', (w, h) => {
    const s = g.createLinearGradient(0, 0, 0, h); s.addColorStop(0, '#0c0e18'); s.addColorStop(1, '#27193a'); g.fillStyle = s; g.fillRect(0, 0, w, h);
    g.fillStyle = '#e4356f'; g.beginPath(); g.arc(w * 0.8, h * 0.44, 54, 0, 7); g.fill();
    g.fillStyle = '#1a1428'; ridge(w, h * 0.8, 70, 13, 5); g.fillStyle = '#07080c'; ridge(w, h * 0.95, 50, 17, 9);
    text('KUROGANE', 26, h * 0.42, 92, '#f2f0ec', { align: 'left' }); text('MOUNTAIN PASS CREW', 30, h * 0.72, 32, '#e4356f', { align: 'left', weight: 700 });
  });
  cell('sign', (w, h) => { g.fillStyle = '#e9b41c'; g.fillRect(0, 0, w, h); g.strokeStyle = '#14130f'; g.lineWidth = 5; g.strokeRect(6, 6, w - 12, h - 12); text('NO DRIFTING INSIDE', w / 2, h / 2 + 2, 33, '#14130f', { italic: false, max: w - 28 }); });
  cell('label', (w, h) => { g.fillStyle = '#15171a'; g.fillRect(0, 0, w, h); text('TORQWERK', w / 2, h / 2 + 3, 46, '#e8e8e6', { max: w - 20 }); g.fillStyle = '#d0342a'; g.fillRect(0, h - 7, w, 7); });
  cell('posterPass', (w, h) => {
    const s = g.createLinearGradient(0, 0, 0, h); s.addColorStop(0, '#12204a'); s.addColorStop(0.6, '#d0507a'); s.addColorStop(1, '#f0a060'); g.fillStyle = s; g.fillRect(0, 0, w, h);
    g.fillStyle = '#fff3d8'; g.beginPath(); g.arc(w * 0.66, h * 0.36, 26, 0, 7); g.fill(); g.fillStyle = '#2a2350'; ridge(w, h * 0.66, 64, 9, 3); g.fillStyle = '#120f22'; ridge(w, h * 0.84, 50, 11, 6);
    g.strokeStyle = '#f4f0e6'; g.lineWidth = 5; g.beginPath(); g.moveTo(w * 0.1, h); g.bezierCurveTo(w * 1.1, h * 0.88, -w * 0.1, h * 0.8, w * 0.62, h * 0.7); g.stroke();
    text('KUROGANE', w / 2, 34, 45, '#fff'); text('NIGHT RUN', w / 2, 68, 25, '#ffd9c0', { weight: 700 });
  });
  cell('posterFuel', (w, h) => { g.fillStyle = '#ee6a14'; g.fillRect(0, 0, w, h); g.fillStyle = '#17110c'; g.beginPath(); g.moveTo(0, h * 0.62); g.lineTo(w, h * 0.42); g.lineTo(w, h); g.lineTo(0, h); g.fill(); g.fillStyle = '#ffd27a'; g.beginPath(); g.moveTo(w * 0.5, 42); g.quadraticCurveTo(w * 0.8, 105, w * 0.5, 132); g.quadraticCurveTo(w * 0.2, 105, w * 0.5, 42); g.fill(); text('SIDEWAYS', w / 2, h * 0.72, 47, '#fff'); text('FUEL', w / 2, h * 0.87, 50, '#ee6a14'); });
  cell('posterTorq', (w, h) => { g.fillStyle = '#e9e6df'; g.fillRect(0, 0, w, h); g.strokeStyle = '#c9281f'; g.lineWidth = 15; g.setLineDash([14, 9]); g.beginPath(); g.arc(w / 2, h * 0.38, 56, 0, 7); g.stroke(); g.setLineDash([]); g.lineWidth = 9; g.beginPath(); g.arc(w / 2, h * 0.38, 40, 0, 7); g.stroke(); text('TORQWERK', w / 2, h * 0.76, 42, '#17181a'); text('TOOLS THAT HOLD', w / 2, h * 0.88, 20, '#c9281f', { weight: 700 }); });
  cell('posterCar', (w, h) => { g.fillStyle = '#0d1319'; g.fillRect(0, 0, w, h); g.strokeStyle = 'rgba(90,190,220,0.28)'; g.lineWidth = 1; for (let i = 0; i < w; i += 16) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, h); g.stroke(); } for (let i = 0; i < h; i += 16) { g.beginPath(); g.moveTo(0, i); g.lineTo(w, i); g.stroke(); }
    g.strokeStyle = '#8fe0f0'; g.lineWidth = 3; g.beginPath(); g.moveTo(14, 138); g.lineTo(20, 116); g.lineTo(66, 106); g.lineTo(92, 82); g.lineTo(136, 82); g.lineTo(164, 106); g.lineTo(178, 112); g.lineTo(178, 138); g.closePath(); g.stroke(); for (const x of [48, 146]) { g.beginPath(); g.arc(x, 138, 16, 0, 7); g.stroke(); g.beginPath(); g.arc(x, 138, 9, 0, 7); g.stroke(); }
    text('PROJECT 86', w / 2, 34, 36, '#dff6fa'); text('SHEET 04 / BODY', w / 2, h - 28, 20, '#8fe0f0', { weight: 600, italic: false }); });
  cell('clock', (w, h) => { g.fillStyle = '#eeece4'; g.fillRect(0, 0, w, h); g.strokeStyle = '#17181a'; g.lineWidth = 3; for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.283; g.beginPath(); g.moveTo(64 + Math.cos(a) * 46, 64 + Math.sin(a) * 46); g.lineTo(64 + Math.cos(a) * 55, 64 + Math.sin(a) * 55); g.stroke(); } g.lineWidth = 6; g.beginPath(); g.moveTo(64, 64); g.lineTo(86, 40); g.stroke(); g.lineWidth = 4; g.beginPath(); g.moveTo(64, 64); g.lineTo(46, 22); g.stroke(); });
  for (const [name, tint, word] of [['cartonA', '#a07c50', 'PARTS'], ['cartonB', '#8c6c46', 'GASKETS']]) cell(name, (w, h) => { g.fillStyle = tint; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(214,190,140,0.75)'; g.fillRect(0, h * 0.42, w, 16); g.fillStyle = 'rgba(40,28,16,0.25)'; g.fillRect(0, 0, w, 4); g.fillRect(0, h - 5, w, 5); text(word, w / 2, h * 0.76, 24, 'rgba(30,22,14,0.85)', { italic: false, max: w - 16 }); });
  cell('oilcan', (w, h) => { g.fillStyle = '#e8e6e0'; g.fillRect(0, 0, w, h); g.fillStyle = '#d0342a'; g.fillRect(0, h * 0.3, w, h * 0.4); for (const x of [32, 96]) text('SIDE', x, h * 0.5, 28, '#fff'); });
  cell('hazard', (w, h) => { g.fillStyle = '#e0a818'; g.fillRect(0, 0, w, h); g.fillStyle = '#15140f'; for (let x = -h; x < w; x += 64) { g.beginPath(); g.moveTo(x, h); g.lineTo(x + h, 0); g.lineTo(x + h + 32, 0); g.lineTo(x + 32, h); g.fill(); } });
  // Cloth in front of a lamp: bright in the middle, weaker toward the edges, so its reflection in the paint has no hard rim.
  for (const [name, across, along] of [['soft', 0.3, 0.95], ['silk', 0.55, 0.08]]) cell(name, (w, h) => {
    const img = g.createImageData(w, h), f = (t, k) => Math.min(1, Math.max(0, (1 - Math.abs(t * 2 - 1)) / k));
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = 255 * f((x + 0.5) / w, across) * f((y + 0.5) / h, along); img.data.set([v, v, v, 255], (y * w + x) * 4); }
    g.putImageData(img, CELLS[name][0], CELLS[name][1]);
  });
  cell('plate', (w, h) => { g.fillStyle = '#101317'; g.fillRect(0, 0, w, h); g.fillStyle = '#5ee08a'; g.font = `700 52px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('8.2 bar', w / 2, h / 2); });
  return c;
}

const lin = (r, g, b) => [r, g, b];
/** Surfaces: linear colour, roughness, metal, own light. */
const S = {
  steel: { c: lin(0.42, 0.43, 0.45), r: 0.42, m: 0.9 }, chrome: { c: lin(0.7, 0.72, 0.74), r: 0.2, m: 1 }, beam: { c: lin(0.085, 0.092, 0.105), r: 0.6, m: 0.3 }, dark: { c: lin(0.022, 0.024, 0.027), r: 0.55, m: 0.2 },
  duct: { c: lin(0.4, 0.42, 0.44), r: 0.5, m: 0.85 }, rubber: { c: lin(0.016, 0.016, 0.018), r: 0.88, m: 0 }, red: { c: lin(0.34, 0.018, 0.014), r: 0.34, m: 0.1 }, blue: { c: lin(0.03, 0.075, 0.18), r: 0.36, m: 0.1 },
  yellow: { c: lin(0.62, 0.34, 0.02), r: 0.45, m: 0 }, graphite: { c: lin(0.05, 0.055, 0.062), r: 0.38, m: 0.3 }, wood: { c: lin(0.2, 0.115, 0.055), r: 0.7, m: 0 }, board: { c: lin(1, 1, 1), r: 0.7, m: 0 }, print: { c: lin(0.8, 0.8, 0.8), r: 0.5, m: 0 },
  cloth: { c: lin(0.2, 0.21, 0.23), r: 0.93, m: 0 }, bronze: { c: lin(0.34, 0.2, 0.07), r: 0.34, m: 0.9 }, silver: { c: lin(0.56, 0.58, 0.6), r: 0.3, m: 0.9 }, white: { c: lin(0.62, 0.63, 0.62), r: 0.4, m: 0 }, green: { c: lin(0.03, 0.16, 0.08), r: 0.45, m: 0.1 },
};
const glow = (r, g, b, power) => ({ c: lin(r, g, b), r: 0.6, m: 0, g: power });

const V = (x, y, z) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0);
const CELL = 0.4; // m: longest edge of a lit cell

/** Collects parts into one geometry. Following parts are placed in the axes set by `frame`. */
class Kit {
  constructor() { this.pos = []; this.nrm = []; this.uv = []; this.col = []; this.surf = []; this.idx = []; this.blocks = []; this.rnd = seeded(4711); this.m = new THREE.Matrix4(); this.n = new THREE.Matrix3(); }
  frame(x = 0, y = 0, z = 0, yaw = 0) { this.m.makeRotationY(yaw).setPosition(x, y, z); return this; }
  /** Vertices as [x, y, z, nx, ny, nz, u, v] with u, v in px of the atlas; indices count from this part. */
  put(verts, idx, mat, local) {
    const m = local ? this.m.clone().multiply(local) : this.m, n = this.n.getNormalMatrix(m), p = V(0, 0, 0), q = V(0, 0, 0), base = this.pos.length / 3;
    for (const [x, y, z, a, b, c, u, v] of verts) {
      p.set(x, y, z).applyMatrix4(m); q.set(a, b, c).applyMatrix3(n).normalize();
      this.pos.push(p.x, p.y, p.z); this.nrm.push(q.x, q.y, q.z); this.uv.push(u / PX, 1 - v / PX); this.col.push(...mat.c); this.surf.push(mat.r, mat.m, mat.g ?? 0);
    }
    for (const i of idx) this.idx.push(base + i);
  }
  /** A patch of the dirt cell for a face of a x b metres, at a random place: (s, t) in 0..1 -> px. */
  dirt(a, b) {
    const w = 508 * Math.min(1, a / GRUNGE_M), h = 508 * Math.min(1, b / GRUNGE_M), x = 2 + this.rnd() * (508 - w), y = 2 + this.rnd() * (508 - h);
    return (s, t) => [x + s * w, y + t * h];
  }
  /** Block that throws a shadow, in the current frame (yaw in quarter turns only). */
  block(w, h, d, x, y, z) {
    const a = V(x - w / 2, y, z - d / 2).applyMatrix4(this.m), b = V(x + w / 2, y + h, z + d / 2).applyMatrix4(this.m);
    this.blocks.push([Math.min(a.x, b.x), Math.min(a.y, b.y), Math.min(a.z, b.z), Math.max(a.x, b.x), Math.max(a.y, b.y), Math.max(a.z, b.z)]);
  }
  /**
   * Box, bottom centre at (x, y, z), with small bevels that catch the light. cells: atlas cell per face, { front, back, top, left, right };
   * block: throws a shadow (default: when it is big enough to matter).
   */
  box(mat, w, h, d, x, y, z, { bevel = 0.008, cells = {}, rx = 0, ry = 0, rz = 0, block = Math.min(w, h, d) > 0.09 || w * h * d > 0.03 } = {}) {
    const b = Math.min(bevel, w * 0.3, h * 0.3, d * 0.3), half = [w / 2, h / 2, d / 2], verts = [], idx = [];
    const local = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')).setPosition(x, y + h / 2, z);
    const FACES = [['right', 0, 2, 1, 1], ['left', 0, 2, 1, -1], ['top', 1, 0, 2, 1], ['bottom', 1, 0, 2, -1], ['front', 2, 0, 1, 1], ['back', 2, 0, 1, -1]];
    for (const [name, ax, au, av, sign] of FACES) {
      const a = 2 * half[au], c = 2 * half[av], nu = Math.max(1, Math.ceil(a / CELL)), nv = Math.max(1, Math.ceil(c / CELL)), base = verts.length;
      const cell = cells[name] && CELLS[cells[name]], uv = cell ? (s, t) => [cell[0] + 1 + s * (cell[2] - 2), cell[1] + 1 + t * (cell[3] - 2)] : this.dirt(a, c);
      // Picture faces must not be mirrored: u runs to the viewer's right on every side.
      const flip = name === 'right' || name === 'back' ? -1 : 1;
      for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
        const s = i / nu, t = j / nv, p = [0, 0, 0], n = [0, 0, 0];
        p[ax] = sign * half[ax]; p[au] = (s * 2 - 1) * (half[au] - b) * flip; p[av] = (1 - t * 2) * (half[av] - b); n[ax] = sign;
        if (name === 'top') p[av] = -p[av];
        verts.push([...p, ...n, ...uv(s, t)]);
      }
      for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const k = base + j * (nu + 1) + i, l = k + nu + 1; idx.push(k, l, k + 1, k + 1, l, l + 1); }
    }
    if (b > 0.002) { // edges: strips between two faces, with the normals of both, so they shade like a round edge
      const px = CELLS.grunge[0] + 40;
      for (const [ax, au, av] of [[0, 1, 2], [1, 2, 0], [2, 0, 1]]) for (const su of [1, -1]) for (const sv of [1, -1]) {
        const base = verts.length, n = Math.max(1, Math.ceil((2 * half[ax]) / CELL));
        for (let i = 0; i <= n; i++) for (const f of [0, 1]) {
          const p = [0, 0, 0], q = [0, 0, 0];
          p[ax] = ((i / n) * 2 - 1) * (half[ax] - b); p[au] = su * (half[au] - (f ? b : 0)); p[av] = sv * (half[av] - (f ? 0 : b)); q[f ? av : au] = f ? sv : su;
          verts.push([...p, ...q, px, px]);
        }
        for (let i = 0; i < n; i++) { const k = base + i * 2; if (su * sv < 0) idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); else idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
      }
    }
    this.put(verts, idx, mat, local);
    if (block && !rx && !rz && !ry) this.block(w, h, d, x, y, z);
  }
  /** Turned part: profile [[radius, along], ...] around the local y axis at (x, y, z), tilted by rx, rz. cell: picture wrapped around it. */
  lathe(mat, profile, x, y, z, { seg = 20, rx = 0, rz = 0, ry = 0, smooth = false, cell = null } = {}) {
    const verts = [], idx = [], local = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')).setPosition(x, y, z), uvAt = cell ? null : this.dirt(1, 1);
    for (let k = 0; k < profile.length - 1; k++) {
      const [r0, y0] = profile[k], [r1, y1] = profile[k + 1], len = Math.hypot(r1 - r0, y1 - y0) || 1, rows = Math.max(1, Math.ceil(len / CELL));
      const nOf = (i) => { const [a, b] = [profile[Math.max(0, i - 1)], profile[Math.min(profile.length - 1, i + 1)]], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l]; };
      const flat = [(y1 - y0) / len, -(r1 - r0) / len], n0 = smooth ? nOf(k) : flat, n1 = smooth ? nOf(k + 1) : flat;
      for (let j = 0; j < rows; j++) {
        const base = verts.length;
        for (let i = 0; i <= seg; i++) for (const e of [j / rows, (j + 1) / rows]) {
          const a = (i / seg) * Math.PI * 2, r = r0 + (r1 - r0) * e, h = y0 + (y1 - y0) * e, nr = n0[0] + (n1[0] - n0[0]) * e, ny = n0[1] + (n1[1] - n0[1]) * e;
          const c = cell && CELLS[cell], [u, v] = c ? [c[0] + 1 + (i / seg) * (c[2] - 2), c[1] + c[3] - 1 - e * (c[3] - 2)] : uvAt(Math.abs(((i / seg) * 2) % 2 - 1), (k + e) / profile.length);
          verts.push([Math.sin(a) * r, h, Math.cos(a) * r, Math.sin(a) * nr, ny, Math.cos(a) * nr, u, v]);
        }
        for (let i = 0; i < seg; i++) { const q = base + i * 2; idx.push(q, q + 2, q + 1, q + 1, q + 2, q + 3); }
      }
    }
    this.put(verts, idx, mat, local);
  }
  /** Solid round bar, base centre at (x, y, z). */
  rod(mat, r, h, x, y, z, o = {}) { const b = Math.min(0.006, r * 0.3); this.lathe(mat, [[0, 0], [r - b, 0], [r, b], [r, h - b], [r - b, h], [0, h]], x, y, z, { seg: 14, ...o }); }
  /** Round pipe through points [x, y, z]; `soft` rounds the corners. */
  pipe(mat, points, r, { seg = 6, soft = 2 } = {}) {
    let pts = points.map((p) => V(...p));
    for (let k = 0; k < soft; k++) { const out = [pts[0]]; for (let i = 0; i < pts.length - 1; i++) { if (i > 0) out.push(pts[i].clone().lerp(pts[i + 1], 0.25)); if (i < pts.length - 2) out.push(pts[i].clone().lerp(pts[i + 1], 0.75)); } out.push(pts.at(-1)); pts = out; }
    const verts = [], idx = [], dir = V(0, 0, 0), side = V(0, 0, 0), up = V(0, 0, 0), last = V(0, 0, 0);
    pts.forEach((p, i) => {
      dir.subVectors(pts[Math.min(pts.length - 1, i + 1)], pts[Math.max(0, i - 1)]).normalize();
      if (i === 0) { side.crossVectors(Math.abs(dir.y) > 0.9 ? V(1, 0, 0) : UP, dir).normalize(); } else side.copy(last).addScaledVector(dir, -last.dot(dir)).normalize();
      last.copy(side); up.crossVectors(dir, side);
      for (let k = 0; k <= seg; k++) { const a = (k / seg) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), n = V(0, 0, 0).addScaledVector(side, c).addScaledVector(up, s); verts.push([p.x + n.x * r, p.y + n.y * r, p.z + n.z * r, n.x, n.y, n.z, 40, 40]); }
      if (i) for (let k = 0; k < seg; k++) { const q = (i - 1) * (seg + 1) + k, w = q + seg + 1; idx.push(q, q + 1, w, q + 1, w + 1, w); }
    });
    this.put(verts, idx, mat);
  }
  /** Bent surface: at(u, v) -> [x, y, z]; the side with u to the right and v up is the front. */
  sheet(mat, nu, nv, at) {
    const g = new THREE.BufferGeometry(), pos = [], idx = [], uvAt = this.dirt(GRUNGE_M, GRUNGE_M);
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) pos.push(...at(i / nu, j / nv));
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, c = a + nu + 1; idx.push(a, a + 1, c, a + 1, c + 1, c); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    const p = g.attributes.position, n = g.attributes.normal, verts = [];
    for (let i = 0; i < p.count; i++) verts.push([p.getX(i), p.getY(i), p.getZ(i), n.getX(i), n.getY(i), n.getZ(i), ...uvAt((i % (nu + 1)) / nu, Math.floor(i / (nu + 1)) / nv)]);
    this.put(verts, idx, mat); g.dispose();
  }
  geometry() {
    const g = new THREE.BufferGeometry(), set = (name, a, n) => g.setAttribute(name, new THREE.Float32BufferAttribute(a, n));
    set('position', this.pos, 3); set('normal', this.nrm, 3); set('uv', this.uv, 2); set('color', this.col, 3); set('aSurf', this.surf, 3);
    g.setIndex(this.idx); g.computeBoundingSphere();
    return g;
  }
}

// --- parts used more than once ---------------------------------------------------------------------

/** A tire lying flat (axis up), bottom at y; with a rim when `rim` is a surface. */
function tire(k, x, y, z, { r = 0.32, w = 0.22, rim = null, rx = 0, rz = 0, ry = 0 } = {}) {
  const i = r * 0.63, o = { seg: 26, rx, rz, ry }, s = 0.012;
  k.lathe(S.rubber, [[i, 0.02], [i + 0.03, 0], [r - 0.05, 0.004], [r - 0.012, 0.03], [r, 0.05], [r, w * 0.33], [r - s, w * 0.34], [r - s, w * 0.38], [r, w * 0.39], [r, w * 0.61], [r - s, w * 0.62], [r - s, w * 0.66], [r, w * 0.67], [r, w - 0.05], [r - 0.012, w - 0.03], [r - 0.05, w - 0.004], [i + 0.03, w], [i, w - 0.02], [i - 0.004, w * 0.5], [i, 0.02]], x, y, z, o);
  if (!rim) return;
  k.lathe(rim, [[i + 0.004, w - 0.03], [i + 0.008, w - 0.012], [i - 0.014, w - 0.006], [i - 0.022, w - 0.04], [i - 0.03, w * 0.45], [0.05, w * 0.4]], x, y, z, o);
  const up = V(0, 1, 0).applyEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), at = V(x, y, z).addScaledVector(up, w * 0.72), rot = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ'));
  for (let q = 0; q < 6; q++) { // spokes
    const a = (q / 6) * Math.PI * 2, d = V(Math.sin(a), 0, Math.cos(a)).applyMatrix4(rot);
    k.pipe(rim, [[at.x, at.y, at.z], [at.x + d.x * (i - 0.02), at.y + d.y * (i - 0.02), at.z + d.z * (i - 0.02)]], 0.018, { seg: 5, soft: 0 });
  }
  k.lathe(rim, [[0.05, 0], [0.045, 0.03], [0, 0.034]], at.x, at.y, at.z, { seg: 12, rx, ry, rz });
}
/** I beam from (x0, z0) along x or z, top at y. */
function beam(k, len, along, x, y, z, { h = 0.26, w = 0.16, block = true } = {}) {
  const b = (bw, bh, by) => (along === 'x' ? k.box(S.beam, len, bh, bw, x, by, z, { bevel: 0, block: false }) : k.box(S.beam, bw, bh, len, x, by, z, { bevel: 0, block: false }));
  b(w, 0.018, y - 0.018); b(w, 0.018, y - h); b(0.012, h - 0.036, y - h + 0.018);
  if (block) k.block(along === 'x' ? len : w, h, along === 'x' ? w : len, x, y - h, z);
}
function column(k, x, z, h) { k.box(S.beam, 0.17, h, 0.016, x, 0, z - 0.077, { bevel: 0, block: false }); k.box(S.beam, 0.17, h, 0.016, x, 0, z + 0.077, { bevel: 0, block: false }); k.box(S.beam, 0.012, h, 0.14, x, 0, z, { bevel: 0, block: false }); k.box(S.beam, 0.3, 0.02, 0.3, x, 0, z, { bevel: 0.004, block: false }); k.block(0.17, h, 0.17, x, 0, z); }

const NEON = { D: [0.62, [[0, 0], [0, 1], [0.4, 1], [0.62, 0.74], [0.62, 0.26], [0.4, 0], [0, 0]]], R: [0.6, [[0, 0], [0, 1], [0.44, 1], [0.6, 0.88], [0.6, 0.6], [0.44, 0.48], [0, 0.48]], [[0.28, 0.48], [0.62, 0]]], I: [0.02, [[0, 0], [0, 1]]], F: [0.52, [[0, 0], [0, 1], [0.54, 1]], [[0, 0.52], [0.42, 0.52]]], T: [0.62, [[0, 1], [0.62, 1]], [[0.31, 1], [0.31, 0]]], L: [0.48, [[0, 1], [0, 0], [0.5, 0]]], N: [0.58, [[0, 0], [0, 1], [0.58, 0], [0.58, 1]]], E: [0.52, [[0.54, 1], [0, 1], [0, 0], [0.54, 0]], [[0, 0.51], [0.42, 0.51]]] };
/** Neon writing on a wall that faces +z, bottom left at (x, y); returns its width. */
function neon(k, word, mat, x, y, z, size) {
  let at = 0;
  for (const letter of word) {
    const [w, ...strokes] = NEON[letter];
    for (const s of strokes) {
      const pts = s.map(([a, b]) => [x + (at + a + b * 0.2) * size, y + b * size, z]);
      k.pipe(mat, pts, 0.013, { seg: 7, soft: 3 });
      for (const p of [pts[0], pts.at(-1)]) k.rod(S.dark, 0.014, 0.08, p[0], p[1], z - 0.09, { rx: Math.PI / 2, seg: 6 });
    }
    at += w + 0.24;
  }
  return at * size;
}

// --- furniture by kind: drawn inside the footprint hallPlan() gives, origin = middle of the item on the floor ---------------
const F = Math.PI / 2;
const BUILD = {
  shelf(k, { w, d, h }) { // along z, open to +x
    for (const x of [-w / 2 + 0.025, w / 2 - 0.025]) for (const z of [-d / 2 + 0.025, 0, d / 2 - 0.025]) k.box(S.blue, 0.04, h, 0.04, x, 0, z, { bevel: 0.003, block: false });
    const boards = [0.14, 0.72, 1.3, 1.88];
    for (const y of boards) { k.box(S.yellow, 0.03, 0.09, d - 0.1, w / 2 - 0.02, y - 0.06, 0, { bevel: 0.003, block: false }); k.box(S.wood, w - 0.05, 0.025, d - 0.06, 0, y + 0.03, 0, { bevel: 0.002, block: false }); k.block(w - 0.05, 0.03, d - 0.06, 0, y, 0); }
    boards.forEach((y, row) => {
      let z = -d / 2 + 0.1;
      while (z < d / 2 - 0.2) {
        const pick = k.rnd(), y0 = y + 0.056;
        if (pick < 0.42) { const s = 0.24 + k.rnd() * 0.18, t = Math.min(0.42, 0.2 + k.rnd() * 0.24); if (z + s > d / 2 - 0.06) break; k.box(S.print, 0.36, t, s, 0.02 + k.rnd() * 0.05, y0, z + s / 2, { bevel: 0.004, cells: { right: pick < 0.2 ? 'cartonA' : 'cartonB' } }); z += s + 0.03 + k.rnd() * 0.05; }
        else if (pick < 0.75) { const s = 0.075 + k.rnd() * 0.05; for (let q = 0; q < 2; q++) k.lathe(k.rnd() < 0.5 ? S.white : S.green, [[s, 0], [s, 0.24], [s * 0.9, 0.255], [s * 0.35, 0.265], [s * 0.35, 0.29], [0, 0.29]], 0.12 - q * 0.22, y0, z + s, { seg: 14, cell: 'oilcan' }); z += s * 2 + 0.03; }
        else { const s = 0.3; if (z + s > d / 2 - 0.05) break; const c = row % 2 ? S.red : S.graphite; k.box(c, 0.34, 0.17, s, 0.03, y0, z + s / 2, { bevel: 0.012 }); k.box(S.dark, 0.02, 0.05, 0.12, 0.205, y0 + 0.09, z + s / 2, { block: false }); z += s + 0.05; }
      }
    });
    tire(k, 0.0, h - 0.41, -d / 4, { r: 0.28 }); tire(k, 0.0, h - 0.2, -d / 4, { r: 0.28 });
  },
  bench(k, { w, d, h }) { // against the back wall, front to +z
    k.box(S.wood, w, 0.06, d, 0, h - 0.06, 0, { bevel: 0.01 });
    for (const x of [-w / 2 + 0.05, w / 2 - 0.05]) for (const z of [-d / 2 + 0.05, d / 2 - 0.06]) k.box(S.graphite, 0.07, h - 0.06, 0.07, x, 0, z, { block: false });
    k.box(S.graphite, w - 0.15, 0.03, d - 0.12, 0, 0.18, 0, { block: false }); k.block(w - 0.15, 0.03, d - 0.12, 0, 0.18, 0);
    k.box(S.graphite, 0.52, 0.42, d - 0.1, w / 2 - 0.36, h - 0.5, -0.02); for (const y of [0.09, 0.22]) k.box(S.steel, 0.3, 0.018, 0.02, w / 2 - 0.36, h - 0.5 + y + 0.05, d / 2 - 0.06, { block: false });
    k.box(S.print, 0.42, 0.26, 0.36, -0.75, 0.21, 0, { cells: { front: 'cartonA' } }); k.box(S.red, 0.34, 0.2, 0.26, -0.22, 0.21, 0.05, { bevel: 0.015 });
    // Vice, tins, a carburettor in pieces, rags.
    k.box(S.blue, 0.13, 0.05, 0.2, -w / 2 + 0.28, h, 0.16); k.box(S.blue, 0.1, 0.13, 0.09, -w / 2 + 0.28, h + 0.05, 0.12); k.box(S.blue, 0.1, 0.13, 0.05, -w / 2 + 0.28, h + 0.05, 0.27, { block: false }); k.rod(S.chrome, 0.012, 0.26, -w / 2 + 0.28, h + 0.09, 0.18, { rx: F, seg: 8 }); k.rod(S.chrome, 0.007, 0.2, -w / 2 + 0.18, h + 0.09, 0.43, { rz: -F, seg: 6 });
    for (const [x, z, r] of [[0.05, -0.2, 0.05], [0.18, -0.22, 0.045], [0.33, -0.18, 0.055]]) k.rod(S.white, r, 0.14, x, h, z, { cell: 'oilcan' });
    k.box(S.steel, 0.2, 0.09, 0.14, 0.42, h, 0.12, { ry: 0.4, block: false }); k.rod(S.steel, 0.04, 0.12, 0.62, h, 0.05); k.rod(S.steel, 0.032, 0.1, 0.7, h, 0.14); k.box(S.cloth, 0.24, 0.03, 0.18, -0.35, h, 0.2, { ry: 0.7, bevel: 0.012, block: false });
    // Lamp on an arm; its warm light is a source in hall.js.
    k.rod(S.dark, 0.07, 0.03, -0.2, h, -0.2); k.pipe(S.dark, [[-0.2, h, -0.2], [-0.25, h + 0.42, -0.24], [-0.02, h + 0.62, 0.02]], 0.011); k.lathe(S.red, [[0.11, 0], [0.105, 0.05], [0.04, 0.12], [0.03, 0.15], [0, 0.155]], 0, h + 0.52, 0.05, { seg: 18, smooth: true, rx: 0.25 }); k.lathe(glow(1, 0.72, 0.4, 7), [[0, 0], [0.1, 0.004]], 0, h + 0.523, 0.05, { seg: 18, rx: 0.25 + Math.PI });
    k.box(S.board, w - 0.1, 1.05, 0.02, 0, 1.2, -d / 2 - 0.01, { cells: { front: 'pegboard' }, block: false });
  },
  chest(k, { w, d, h }) { // roller cabinet with a top box, front to +z
    const base = 0.95;
    for (const x of [-w / 2 + 0.1, w / 2 - 0.1]) for (const z of [-d / 2 + 0.1, d / 2 - 0.1]) k.rod(S.rubber, 0.06, 0.04, x - 0.02, 0.06, z, { rz: -F });
    k.box(S.red, w, base - 0.13, d - 0.03, 0, 0.13, -0.015, { bevel: 0.014 }); k.box(S.dark, w + 0.0, 0.02, d - 0.01, 0, base, 0, { block: false }); k.box(S.red, w - 0.06, h - base - 0.05, d - 0.16, 0, base + 0.02, -0.06, { bevel: 0.014 });
    const drawer = (x, y, dw, dh, z) => { k.box(S.red, dw, dh - 0.012, 0.018, x, y, z, { bevel: 0.005, block: false }); k.box(S.chrome, dw - 0.05, 0.014, 0.016, x, y + dh - 0.036, z + 0.014, { bevel: 0.004, block: false }); };
    let y = 0.17; for (const dh of [0.25, 0.17, 0.13, 0.1, 0.1]) { drawer(-w * 0.17, y, w * 0.6, dh, d / 2 - 0.022); drawer(w * 0.32, y, w * 0.3, dh, d / 2 - 0.022); y += dh; }
    y = base + 0.05; for (const dh of [0.13, 0.09, 0.09, 0.09]) { drawer(0, y, w - 0.14, dh, d / 2 - 0.13); y += dh; }
    k.box(S.print, 0.34, 0.085, 0.004, w * 0.3, y + 0.012, d / 2 - 0.138, { bevel: 0, cells: { front: 'label' }, block: false });
    k.rod(S.steel, 0.045, 0.11, -0.4, h - 0.03, -0.05); k.box(S.yellow, 0.24, 0.1, 0.14, 0.15, h - 0.03, -0.06, { ry: 0.3, bevel: 0.02, block: false });
  },
  tires(k, { h, w }) { const n = Math.round(h / 0.215); for (let i = 0; i < n; i++) tire(k, (k.rnd() - 0.5) * 0.05, i * 0.215, (k.rnd() - 0.5) * 0.05, { r: w / 2 - 0.03, w: 0.213, ry: k.rnd() * 6 }); k.block(w * 0.62, h, w * 0.62, 0, 0, 0); },
  tireRack(k, { w, d, h }) { // two rows of standing tires, front to +z
    for (const x of [-w / 2 + 0.03, 0, w / 2 - 0.03]) for (const z of [-d / 2 + 0.03, d / 2 - 0.06]) k.box(S.beam, 0.05, h, 0.05, x, 0, z, { bevel: 0.003, block: false });
    for (const y of [0.32, 1.32]) {
      for (const z of [-0.15, 0.18]) k.box(S.steel, w, 0.04, 0.04, 0, y, z, { bevel: 0.003, block: false });
      let x = -w / 2 + 0.08; while (x < w / 2 - 0.27) { const r = 0.3 + k.rnd() * 0.025, tw = 0.2 + k.rnd() * 0.04, has = k.rnd() < 0.3; if (Math.abs(x + tw / 2) < 0.16) { x = 0.05; } tire(k, x, y + 0.04 + r * 0.86, 0.015, { r, w: tw, rz: -F, rim: has ? S.bronze : null }); x += tw + 0.014; }
      k.block(w - 0.2, 0.5, 0.4, 0, y + 0.08, 0.01);
    }
    k.box(S.print, 0.9, 0.225, 0.012, -0.35, h + 0.28, -d / 2 - 0.02, { bevel: 0.002, cells: { front: 'sign' }, block: false });
  },
  compressor(k, { w, h }) {
    k.lathe(S.blue, [[0, 0], [0.13, 0.015], [0.21, 0.07], [0.23, 0.13], [0.23, w - 0.23], [0.21, w - 0.17], [0.13, w - 0.115], [0, w - 0.1]], -w / 2 + 0.05, 0.42, 0, { rz: -F, smooth: true, seg: 24 }); k.block(w - 0.3, 0.34, 0.34, 0, 0.25, 0);
    for (const x of [-0.4, 0.4]) k.box(S.dark, 0.05, 0.22, 0.4, x, 0, 0); k.box(S.dark, 0.95, 0.03, 0.34, 0, 0.65, 0);
    k.rod(S.dark, 0.11, 0.3, -0.42, 0.8, 0, { rz: -F }); k.box(S.graphite, 0.26, 0.24, 0.24, 0.28, 0.68, 0, { bevel: 0.02 }); for (const y of [0.92, 0.96, 1.0, 1.04]) k.box(S.steel, 0.3, 0.018, 0.27, 0.28, y, 0, { bevel: 0, block: false });
    k.lathe(S.yellow, [[0.0, 0], [0.24, 0.0], [0.25, 0.03], [0.24, 0.06], [0, 0.06]], 0.0, 0.98, -0.16, { rx: F, seg: 24 }); k.pipe(S.chrome, [[0.4, 1.06, 0.05], [0.56, 1.1, 0.05], [0.56, 0.6, 0.05]], 0.013);
    k.box(S.graphite, 0.22, 0.14, 0.05, 0.02, 0.68, 0.17, { block: false }); k.box(glow(1, 1, 1, 0.9), 0.15, 0.075, 0.004, 0.02, 0.71, 0.197, { bevel: 0, cells: { front: 'plate' }, block: false });
    k.pipe(S.red, [[-0.5, 0.5, 0.2], [-0.7, 0.2, 0.28], [-0.6, 0.02, 0.32], [-0.1, 0.015, 0.3], [0.1, 0.4, 0.27]], 0.014); k.block(0.9, h - 0.8, 0.26, 0, 0.7, 0);
  },
  engine(k, { h }) { // a straight four on a stand
    for (const x of [-0.3, 0.3]) k.box(S.red, 0.06, 0.06, 0.8, x, 0.07, 0, { block: false }); k.box(S.red, 0.66, 0.06, 0.06, 0, 0.07, -0.36, { block: false }); k.box(S.red, 0.09, 0.72, 0.09, 0, 0.1, -0.36); for (const x of [-0.3, 0.3]) for (const z of [-0.36, 0.36]) k.rod(S.rubber, 0.04, 0.035, x - 0.018, 0.04, z, { rz: -F, seg: 10 });
    k.rod(S.steel, 0.12, 0.05, 0, 0.72, -0.31, { rx: F });
    k.box(S.graphite, 0.34, 0.3, 0.56, 0, 0.55, 0.05, { bevel: 0.02 }); k.box(S.dark, 0.28, 0.12, 0.5, 0, 0.44, 0.05, { bevel: 0.03 }); k.box(S.steel, 0.3, 0.12, 0.54, 0, 0.85, 0.05, { bevel: 0.012 }); k.box(S.red, 0.2, 0.075, 0.5, 0, 0.97, 0.05, { bevel: 0.025, block: false });
    for (let i = 0; i < 4; i++) { const z = -0.13 + i * 0.12; k.pipe(S.bronze, [[0.15, 0.9, z], [0.3, 0.86, z], [0.32, 0.64, 0.05 + (z - 0.05) * 0.4]], 0.02); k.pipe(S.silver, [[-0.15, 0.92, z], [-0.27, 0.99, z], [-0.36, 0.92, z]], 0.023); }
    k.rod(S.silver, 0.045, 0.46, -0.37, 0.92, -0.18, { rx: F }); k.rod(S.steel, 0.085, 0.03, 0, 0.62, 0.335, { rx: F }); k.rod(S.steel, 0.05, 0.03, 0.12, 0.8, 0.335, { rx: F }); k.rod(S.steel, 0.045, 0.03, -0.12, 0.78, 0.335, { rx: F });
    k.lathe(S.steel, [[0.03, 0], [0.09, 0.02], [0.1, 0.06], [0.05, 0.1]], 0.36, 0.6, -0.1, { rx: F, seg: 16, smooth: true }); k.pipe(S.dark, [[0.1, h - 0.13, 0.3], [0.1, h - 0.02, 0.1], [-0.05, h - 0.04, -0.2]], 0.01);
  },
  trolley(k, { w, d, h }) {
    for (const x of [-w / 2 + 0.03, w / 2 - 0.03]) for (const z of [-d / 2 + 0.03, d / 2 - 0.03]) { k.box(S.graphite, 0.03, h - 0.15, 0.03, x, 0.09, z, { bevel: 0.003, block: false }); k.rod(S.rubber, 0.04, 0.03, x - 0.015, 0.04, z, { rz: -F, seg: 10 }); }
    for (const y of [0.16, 0.5, h - 0.1]) { k.box(S.graphite, w, 0.02, d, 0, y, 0, { bevel: 0.003, block: false }); k.block(w, 0.02, d, 0, y, 0); for (const z of [-d / 2, d / 2]) k.box(S.graphite, w, 0.07, 0.012, 0, y, z, { bevel: 0.002, block: false }); }
    k.box(S.red, 0.3, 0.12, 0.24, -0.15, 0.52, 0, { bevel: 0.015 }); k.rod(S.steel, 0.06, 0.16, 0.2, 0.52, 0.05); k.box(S.print, 0.3, 0.2, 0.28, 0.1, 0.18, 0, { cells: { front: 'cartonB', right: 'cartonB' } });
    k.pipe(S.chrome, [[-0.25, h - 0.05, 0.1], [0.1, h - 0.05, 0.02]], 0.011, { soft: 0 }); k.pipe(S.chrome, [[-0.2, h - 0.05, -0.1], [0.05, h - 0.05, -0.05]], 0.009, { soft: 0 }); k.rod(S.yellow, 0.035, 0.18, 0.18, h - 0.04, -0.06, { rz: F }); k.box(S.cloth, 0.2, 0.025, 0.16, 0.2, h - 0.08, 0.1, { ry: 0.5, bevel: 0.01, block: false });
  },
  liftPost(k, { x, h }) { // `x` tells which side the arms point to
    const s = x < -8 ? 1 : -1;
    k.box(S.blue, 0.05, h, 0.3, -s * 0.12, 0.02, 0, { bevel: 0.006, block: false }); for (const z of [-0.14, 0.14]) k.box(S.blue, 0.22, h, 0.03, 0, 0.02, z, { bevel: 0.006, block: false }); k.block(0.26, h, 0.32, 0, 0, 0);
    k.box(S.blue, 0.42, 0.025, 0.48, 0, 0, 0, { bevel: 0.004, block: false }); k.box(S.dark, 0.14, 0.62, 0.2, s * 0.05, 0.12, 0, { block: false });
    k.box(S.print, 0.012, 0.055, 0.44, s * 0.115, 1.5, 0, { bevel: 0, block: false }); k.box(S.graphite, 0.12, 0.26, 0.2, -s * 0.02, 1.35, 0.25, { bevel: 0.012, block: false }); k.rod(S.red, 0.022, 0.02, 0, 1.5, 0.35, { rx: F, seg: 10 }); k.rod(S.green, 0.022, 0.02, 0, 1.42, 0.35, { rx: F, seg: 10 });
    for (const z of [1, -1]) { k.pipe(S.yellow, [[s * 0.06, 0.16, z * 0.1], [s * 0.42, 0.16, z * 1.0]], 0.045, { soft: 0 }); k.rod(S.rubber, 0.06, 0.05, s * 0.42, 0.19, z * 1.0, { seg: 14 }); }
    k.pipe(S.dark, [[-s * 0.09, 0.2, 0.16], [-s * 0.09, h - 0.1, 0.16]], 0.012, { soft: 0 });
    if (s > 0) { k.box(S.blue, 3.2, 0.12, 0.2, 1.5, h, 0, { bevel: 0.006 }); k.pipe(S.dark, [[0, h + 0.15, 0.05], [1.5, h + 0.17, 0.05], [3, h + 0.15, 0.05]], 0.014); }
  },
  coveredCar(k, { w, d, h }) { // a customer's car under a dust sheet, nose to -z
    const L = d / 2, P = [[-1, 0.5], [-0.97, 0.66], [-0.86, 0.74], [-0.42, 0.86], [-0.33, 0.9], [-0.08, 1.24], [0.06, 1.31], [0.34, 1.29], [0.44, 1.22], [0.68, 0.98], [0.78, 0.95], [0.95, 0.9], [1, 0.62]].map(([a, b]) => [a, (b * h) / 1.35]);
    const top = (t) => { let i = 1; while (i < P.length - 1 && P[i][0] < t) i++; const [a, b] = [P[i - 1], P[i]], u = Math.min(1, Math.max(0, (t - a[0]) / (b[0] - a[0]))); return a[1] + (b[1] - a[1]) * u * u * (3 - 2 * u); };
    // Rings from the middle of the roof outward: over the body up to its rounded outline, then hanging down in folds.
    const belt = 0.87 * (h / 1.35), LAID = 0.74, soft = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
    k.sheet(S.cloth, 120, 30, (u, v) => {
      const a = u * Math.PI * 2, c = Math.cos(a), n = Math.sin(a), q = Math.min(1, v / LAID), drop = Math.max(0, (v - LAID) / (1 - LAID));
      const ox = Math.sign(c) * Math.abs(c) ** 0.42 * (w / 2 - 0.1), oz = Math.sign(n) * Math.abs(n) ** 0.42 * (L - 0.06), x = ox * q, z = oz * q, y0 = top(z / L), s = Math.abs(x) / (w / 2 - 0.1);
      const laid = (y0 > belt ? belt + (y0 - belt) * (1 - soft(0.56, 0.96, s)) : y0) * (1 - 0.07 * s ** 5) + 0.012 * Math.sin(x * 9 + z * 5) * Math.sin(z * 7);
      const fold = drop * (0.03 * Math.sin(a * 23 + Math.sin(a * 5) * 2) + 0.018 * Math.sin(a * 41)), out = 0.05 * Math.sqrt(drop) + fold, l = Math.hypot(ox, oz);
      return [x + (ox / l) * out, laid + (0.05 + 0.02 * Math.sin(a * 11) - laid) * drop, z + (oz / l) * out];
    });
    k.block(w - 0.5, h * 0.4, d - 0.6, 0, 0.06, 0); k.block(w - 0.9, h * 0.3, d * 0.28, 0, h * 0.5, d * 0.07);
  },
  wheels(k, { d }) { for (let i = 0; i < 4; i++) tire(k, -0.06 + (i % 2) * 0.02, 0.315, -d / 2 + 0.2 + i * 0.36, { r: 0.315, w: 0.21, rz: -F + 0.16, rim: S.silver, ry: 0.12 * (k.rnd() - 0.5) }); k.block(0.24, 0.5, d - 0.3, 0, 0.05, 0); },
  drums(k) { for (const [x, z, m] of [[-0.02, 0, S.green]]) k.lathe(m, [[0, 0.01], [0.28, 0.01], [0.29, 0], [0.29, 0.29], [0.3, 0.3], [0.29, 0.31], [0.29, 0.58], [0.3, 0.59], [0.29, 0.6], [0.29, 0.88], [0.28, 0.865], [0, 0.865]], x, 0, z, { seg: 26 }); k.block(0.42, 0.88, 0.42, 0, 0, 0); k.rod(S.steel, 0.03, 0.03, 0.14, 0.865, 0.08); },
  cabinets(k, { w, d, h }) { const n = Math.round(d / 0.9); for (let i = 0; i < n; i++) { const z = -d / 2 + (i + 0.5) * (d / n); k.box(S.graphite, w, h, d / n - 0.02, 0, 0, z, { bevel: 0.012 }); k.box(S.steel, 0.02, 0.2, 0.03, -w / 2 - 0.008, h * 0.5, z + 0.3, { block: false }); } },
  counter(k, { w, d, h }) { k.box(S.graphite, w, h - 0.05, d - 0.05, 0, 0, 0, { bevel: 0.01 }); k.box(S.wood, w, 0.05, d, 0, h - 0.05, 0); for (let i = 0; i < 3; i++) k.box(S.print, 0.4, 0.3, 0.3, -w / 2 + 0.5 + i * 0.8, h, 0.1, { cells: { back: 'cartonA' } }); },
  softbox(k, { w, d, h, y, glow: g }) {
    k.box(S.dark, w, h - 0.02, d, 0, y + 0.02, 0, { bevel: 0.02, block: false }); k.box(g, w - 0.08, 0.02, d - 0.08, 0, y + 0.006, 0, { bevel: 0, cells: { bottom: 'silk' }, block: false });
    for (const z of [-d / 2 + 0.4, d / 2 - 0.4]) for (const x of [-w / 2 + 0.08, w / 2 - 0.08]) k.rod(S.dark, 0.006, 4.7 - y - h, x, y + h, z, { seg: 5 });
  },
  tube(k, { w, d, y, glow: g }) { // two bare tubes under a white reflector, along the longer side
    const along = w > d, len = Math.max(w, d), box = (m, a, b, c, x, yy, z, o) => (along ? k.box(m, a, b, c, x, yy, z, o) : k.box(m, c, b, a, z, yy, x, o));
    box(S.white, len, 0.05, 0.1, 0, y + 0.09, 0, { block: false }); for (const s of [-1, 1]) box(S.white, len, 0.008, 0.12, 0, y + 0.085, s * 0.1, along ? { rx: s * 0.45, bevel: 0, block: false } : { rz: -s * 0.45, bevel: 0, block: false });
    for (const s of [-0.06, 0.06]) { if (along) k.rod(g, 0.019, len - 0.08, -len / 2 + 0.04, y + 0.03, s, { rz: -F, seg: 8 }); else k.rod(g, 0.019, len - 0.08, s, y + 0.03, -len / 2 + 0.04, { rx: F, seg: 8 }); }
    for (const e of [-len / 2 + 0.3, len / 2 - 0.3]) k.rod(S.steel, 0.009, 4.7 - y, along ? e : 0, y + 0.12, along ? 0 : e, { seg: 4 });
  },
  panel(k, { w, d, h, y, glow: g }) { // light panel on a wall behind the player's view: only the paint shows it
    k.box(S.dark, w, h, d, 0, y, 0, { block: false }); const thinX = w < d, s = 0.012;
    if (thinX) k.box(g, s, h - 0.08, d - 0.08, -w / 2 - s / 2, y + 0.04, 0, { bevel: 0, cells: { left: 'soft' }, block: false }); else k.box(g, w - 0.08, h - 0.08, s, 0, y + 0.04, -d / 2 - s / 2, { bevel: 0, cells: { back: 'soft' }, block: false });
  },
};

/**
 * Everything that stands in, hangs in or sticks to the hall.
 * @param {{size:number[], center:number[], door:object, items:object[]}} plan hallPlan()
 * @param {Record<string, number[]>} glows colour times strength of the lit surfaces: { softbox, tube, panel, neon, line, night }
 * @returns {{ geometry: THREE.BufferGeometry, blocks: number[][] }} blocks: [x0, y0, z0, x1, y1, z1] that throw the baked shadows
 */
export function buildProps(plan, glows) {
  const k = new Kit(), [W, H, D] = plan.size, x0 = -W / 2, x1 = W / 2, z0 = plan.center[1] - D / 2, z1 = plan.center[1] + D / 2;
  const lit = (name) => { const [r, g, b] = glows[name], m = Math.max(r, g, b); return glow(r / m, g / m, b / m, m); };
  for (const item of plan.items) { k.frame(item.x, 0, item.z); BUILD[item.kind](k, { ...item, glow: glows[item.kind] && lit(item.kind) }); }
  k.frame();
  // Steel: main beams along z, purlins across, columns at the walls, a duct along the back.
  for (const x of [-6.6, -2.2, 2.2, 6.6]) beam(k, D, 'z', x, H - 0.16, z0 + D / 2, { h: 0.3, w: 0.18 });
  for (let z = z0 + 0.7; z < z1; z += 1.5) k.box(S.beam, W, 0.15, 0.06, 0, H - 0.15, z, { bevel: 0, block: false });
  const { door } = plan;
  for (const x of [door.x0 - 0.42, door.x1 + 0.2]) column(k, x, z0 + 0.1, H); column(k, x0 + 0.1, z0 + 4.6, H);
  k.pipe(S.duct, [[x0 + 0.5, H - 0.85, z0 + 0.42], [x1 - 0.5, H - 0.85, z0 + 0.42]], 0.2, { seg: 18, soft: 0 });
  for (let x = x0 + 1; x < x1; x += 1.25) k.lathe(S.duct, [[0.2, 0], [0.212, 0.005], [0.212, 0.03], [0.2, 0.035]], x, H - 0.85, z0 + 0.42, { rz: -F, seg: 18 });
  // Roller door: guides, housing, bottom bar with a hazard strip; the curtain itself wears a photo (hall.js).
  const mid = (door.x0 + door.x1) / 2, dw = door.x1 - door.x0;
  for (const x of [door.x0 - 0.05, door.x1 + 0.05]) k.box(S.steel, 0.12, door.h + 0.1, 0.09, x, 0, z0 + 0.045, { block: false });
  k.box(S.graphite, dw + 0.4, 0.42, 0.42, mid, door.h, z0 + 0.21, { bevel: 0.02 }); k.box(S.print, dw - 0.02, 0.09, 0.05, mid, door.gap, z0 + 0.03, { cells: { front: 'hazard' }, block: false });
  // The night behind it: a blue yard under the gap, and light through the joints at the sides.
  k.box(lit('night'), dw + 6, 0.02, 1.4, mid, -0.022, z0 - 0.7, { bevel: 0, block: false }); k.box(lit('night'), dw + 6, 1.2, 0.02, mid, 0, z0 - 1.4, { bevel: 0, block: false });
  for (const x of [door.x0 + 0.012, door.x1 - 0.012]) k.box(lit('night'), 0.014, door.h - door.gap, 0.008, x, door.gap, z0 + 0.034, { bevel: 0, block: false });
  k.pipe(S.steel, [[door.x1 + 0.12, door.h + 0.1, z0 + 0.2], [door.x1 + 0.13, 1.1, z0 + 0.14]], 0.008, { seg: 5, soft: 0 });
  // Neon sign with its underline and cable, posters, clock, banner, extinguisher, switch boxes, cables, hose reel.
  const n = plan.neon, wide = neon(k, 'DRIFTLINE', lit('neon'), n.x, n.y, z0 + 0.1, n.size);
  k.pipe(lit('line'), [[n.x - 0.1, n.y - 0.17, z0 + 0.1], [n.x + wide - 0.05, n.y - 0.17, z0 + 0.1]], 0.01, { seg: 7, soft: 0 });
  k.pipe(S.dark, [[n.x + wide, n.y - 0.17, z0 + 0.06], [n.x + wide + 0.2, n.y - 0.1, z0 + 0.02], [n.x + wide + 0.24, H - 0.9, z0 + 0.02]], 0.008, { seg: 5 });
  const poster = (cell, x, y, tilt = 0, s = 0.6) => k.box(S.print, s, s * 1.417, 0.006, x, y, z0 + 0.006, { bevel: 0, cells: { front: cell }, rz: tilt, block: false });
  poster('posterPass', -6.05, 1.78, 0.012); poster('posterFuel', -5.38, 1.72, -0.02, 0.52); poster('posterTorq', -4.86, 1.9, 0.01, 0.42);
  k.box(S.dark, 0.4, 0.4, 0.05, 2.85, 2.7, z0 + 0.025, { bevel: 0.012, block: false }); k.box(S.print, 0.35, 0.35, 0.006, 2.85, 2.725, z0 + 0.054, { bevel: 0, cells: { front: 'clock' }, block: false });
  const side = (cell, z, y, dz, dy) => k.box(S.print, 0.008, dy, dz, x0 + 0.02, y, z, { bevel: 0, cells: { right: cell }, block: false });
  side('banner', z0 + 2.0, 2.62, 2.5, 0.94); side('posterCar', z0 + 3.9, 1.7, 0.6, 0.85);
  const ex = door.x0 - 0.16; k.lathe(S.red, [[0, 0], [0.07, 0.01], [0.075, 0.03], [0.075, 0.36], [0.05, 0.42], [0.02, 0.44], [0.02, 0.48], [0, 0.48]], ex, 0.95, z0 + 0.1, { seg: 16, smooth: true }); k.pipe(S.dark, [[ex, 1.4, z0 + 0.12], [ex + 0.08, 1.38, z0 + 0.14], [ex + 0.08, 1.05, z0 + 0.15]], 0.01);
  k.box(S.white, 0.36, 0.5, 0.14, door.x1 + 0.6, 1.5 + 0.9, z0 + 0.07, { bevel: 0.012, block: false }); k.box(S.white, 0.09, 0.13, 0.05, door.x1 + 0.4, 1.2, z0 + 0.03, { block: false });
  for (const [x, y] of [[door.x1 + 0.52, 2.9], [door.x1 + 0.66, 2.9]]) k.pipe(S.steel, [[x, y, z0 + 0.03], [x, H - 0.2, z0 + 0.03]], 0.012, { soft: 0, seg: 6 });
  k.pipe(S.dark, [[x0 + 0.3, 4.05, z0 + 0.06], [-7, 3.98, z0 + 0.06], [-5, 4.02, z0 + 0.06], [door.x0 - 0.5, 4.0, z0 + 0.06]], 0.014, { seg: 5 });
  k.lathe(S.graphite, [[0.05, 0], [0.24, 0], [0.24, 0.02], [0.12, 0.02], [0.12, 0.14], [0.24, 0.14], [0.24, 0.16], [0, 0.16]], x0, 1.75, z0 + 5.4, { rz: -F, seg: 24 }); for (let i = 0; i < 4; i++) k.lathe(S.yellow, [[0.13 + i * 0.022, 0.03], [0.15 + i * 0.022, 0.03 + 0.05], [0.13 + i * 0.022, 0.13]], x0, 1.75, z0 + 5.4, { rz: -F, seg: 24 });
  k.pipe(S.yellow, [[x0 + 0.1, 1.55, z0 + 5.2], [x0 + 0.14, 0.7, z0 + 5.15], [x0 + 0.3, 0.02, z0 + 5.3], [x0 + 0.9, 0.015, z0 + 5.0]], 0.012);
  // Skirting along the walls, and a loose cable on the floor.
  k.box(S.dark, door.x0 - 0.12 - x0, 0.1, 0.02, (door.x0 - 0.12 + x0) / 2, 0, z0 + 0.01, { bevel: 0, block: false }); k.box(S.dark, x1 - door.x1 - 0.12, 0.1, 0.02, (x1 + door.x1 + 0.12) / 2, 0, z0 + 0.01, { bevel: 0, block: false }); k.box(S.dark, 0.02, 0.1, D, x0 + 0.01, 0, z0 + D / 2, { bevel: 0, block: false });
  k.pipe(S.dark, [[-6.6, 0.012, -7.9], [-6.2, 0.012, -7.2], [-6.9, 0.012, -6.6], [-6.6, 0.012, -5.9], [-6.1, 0.012, -5.75]], 0.011, { seg: 5, soft: 3 });
  return { geometry: k.geometry(), blocks: k.blocks };
}
