// Everything painted on the port: logos of its companies, shop signs and faded wall paintings of the old town, the names of the
// parts of the lap. Each has its own lettering, drawn here onto one sheet with clear ground. All names are made up.
// Where a picture lies on the sheet is worked out without a canvas (tests); it is painted when a world first needs it.
import * as THREE from 'three';

const SERIF = 'Georgia, "Times New Roman", serif', HEAVY = '"Arial Black", "Barlow Condensed", sans-serif', COND = '"Barlow Condensed", "Arial Narrow", sans-serif', SLAB = 'Rockwell, "Roboto Slab", Georgia, serif', TAU = Math.PI * 2;

// Ask for the fonts early: a canvas does not wait for them.
for (const f of ['500 9px "Barlow Condensed"', '600 9px "Barlow Condensed"', 'italic 900 9px "Barlow Condensed"', '500 9px "Barlow"']) globalThis.document?.fonts?.load?.(f);

/** Text stretched into a box: x, y its middle; look: css font without size. Returns the width it took. */
function fit(g, text, x, y, w, h, look, { wide = 1.4, align = 0, line = 0, shade = null } = {}) {
  const [style, family] = look; g.save(); g.font = `${style} 100px ${family}`; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  const m = g.measureText(text), l = m.actualBoundingBoxLeft ?? 0, tw = l + (m.actualBoundingBoxRight ?? m.width), up = m.actualBoundingBoxAscent ?? 72, th = up + (m.actualBoundingBoxDescent ?? 0), sy = h / th, sx = Math.min(w / tw, sy * wide), full = tw * sx;
  g.translate(x - full * (0.5 + align / 2), y - h / 2); g.scale(sx, sy);
  if (shade) { const [dx, dy, c] = shade, f = g.fillStyle; g.fillStyle = c; for (let k = 6; k > 0; k--) g.fillText(text, l + dx * k / 6 / sx, up + dy * k / 6 / sy); g.fillStyle = f; }
  if (line) { g.lineWidth = line / sy; g.lineJoin = 'round'; g.strokeText(text, l, up); }
  g.fillText(text, l, up); g.restore(); return full;
}
/** Letters with the bridges of a cut-out stencil. */
function stencil(g, text, x, y, w, h, look) {
  const n = text.length, step = w / n;
  for (let i = 0; i < n; i++) { const c = text[i], u = x - w / 2 + (i + 0.5) * step; if (c === ' ') continue; const got = fit(g, c, u, y, step * 0.86, h, look, { wide: c === 'I' ? 0.8 : 1.5 }); if ('ABDOPQR0689CGNE'.includes(c)) g.clearRect(u - got * 0.02 - h * 0.022, y - h * 0.6, h * 0.055, h * 1.2); }
}
/** Letters bent from one line, for the names of modern companies. */
const BENT = {
  S: [[[1, 0], [0, 0], [0, 0.5], [1, 0.5], [1, 1], [0, 1]]], O: [[[0.5, 0], [1, 0], [1, 1], [0, 1], [0, 0], [0.5, 0]]], R: [[[0, 1], [0, 0], [1, 0], [1, 0.56], [0.3, 0.56]], [[0.55, 0.56], [1, 1]]], A: [[[0, 1], [0.5, 0], [1, 1]]], N: [[[0, 1], [0, 0], [1, 1], [1, 0]]], E: [[[1, 0], [0, 0], [0, 1], [1, 1]], [[0.02, 0.5], [0.75, 0.5]]],
  G: [[[1, 0], [0, 0], [0, 1], [1, 1], [1, 0.52], [0.55, 0.52]]], H: [[[0, 0], [0, 1]], [[1, 0], [1, 1]], [[0, 0.5], [1, 0.5]]], D: [[[0, 0], [0, 1]], [[0, 0], [1, 0], [1, 1], [0, 1]]],
  V: [[[0, 0], [0.5, 1], [1, 0]]], T: [[[0, 0], [1, 0]], [[0.5, 0], [0.5, 1]]], M: [[[0, 1], [0, 0], [0.5, 0.62], [1, 0], [1, 1]]], I: [[[0.5, 0], [0.5, 1]]], U: [[[0, 0], [0, 1], [1, 1], [1, 0]]], K: [[[0, 0], [0, 1]], [[1, 0], [0.12, 0.52], [1, 1]]],
};
function bent(g, text, x, y, w, h, thick, round) {
  const gap = 0.42, wide = [...text].map((c) => (c === 'I' ? 0.12 : 1)), sum = wide.reduce((a, b) => a + b + gap, -gap), u = w / sum; let at = x;
  g.save(); g.lineWidth = thick; g.lineCap = round ? 'round' : 'butt'; g.lineJoin = round ? 'round' : 'miter'; g.miterLimit = 3;
  [...text].forEach((c, i) => { for (const l of BENT[c]) { g.beginPath(); const p = l.map(([a, b]) => [at + (c === 'I' ? 0 : a) * u * wide[i], y + b * h]); g.moveTo(...p[0]); for (let k = 1; k < p.length - 1; k++) g.arcTo(...p[k], ...p[k + 1], round); g.lineTo(...p.at(-1)); g.stroke(); } at += (wide[i] + gap) * u; }); g.restore();
}
const poly = (g, p, fill = true) => { g.beginPath(); p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); if (fill) g.fill(); };
const disc = (g, x, y, r) => { g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); };
const ring = (g, x, y, r, w, a = 0, b = TAU) => { g.lineWidth = w; g.beginPath(); g.arc(x, y, r, a, b); g.stroke(); };
const star = (g, x, y, r, n, inner, turn = -Math.PI / 2) => poly(g, Array.from({ length: n * 2 }, (_, i) => { const a = turn + i * Math.PI / n, q = i % 2 ? inner : r; return [x + Math.cos(a) * q, y + Math.sin(a) * q]; }));

// ---- companies: logos for the sides of containers, sheds, cranes. 1000 x 170.
const LOGO = {
  hagane(g, w, h) { g.fillStyle = '#f2ecdd'; disc(g, 88, h / 2, 80); g.fillStyle = '#a3170f'; for (const x of [48, 104]) poly(g, [[x + 8, 32], [x + 34, 32], [x + 24, 138], [x - 2, 138]]); poly(g, [[56, 76], [140, 62], [138, 88], [52, 102]]); g.fillStyle = '#f2ecdd'; fit(g, 'HAGANE', 192, 66, 560, 112, ['italic 900', COND], { align: -1, wide: 1.9 }); g.fillStyle = '#f0b323'; fit(g, 'LINE', 772, 66, 228, 112, ['italic 900', COND], { align: -1, wide: 1.6 }); poly(g, [[182, 138], [968, 138], [960, 158], [174, 158]]); },
  kitebay(g, w, h) { const k = (c, p) => { g.fillStyle = c; poly(g, p); }; k('#8fd0ee', [[100, 4], [100, 72], [36, 72]]); k('#ffffff', [[104, 4], [164, 72], [104, 72]]); k('#4a9fd0', [[36, 78], [100, 78], [100, 150]]); k('#cfe9f6', [[104, 78], [164, 78], [104, 150]]); g.strokeStyle = '#fff'; g.lineWidth = 6; g.beginPath(); g.moveTo(102, 150); g.bezierCurveTo(140, 176, 170, 130, 210, 158); g.stroke(); g.fillStyle = '#ffffff'; fit(g, 'kitebay', 236, 88, 740, 158, ['500', '"Barlow", "Trebuchet MS", sans-serif'], { align: -1, wide: 1.7 }); },
  tessaro(g, w, h) { const c = ['#1b1410', '#f6e2bd', '#5c1f0b', '#1b1410', '#f6e2bd', '#1b1410', '#5c1f0b', '#1b1410', '#f6e2bd']; c.forEach((v, i) => { g.fillStyle = v; g.fillRect(6 + (i % 3) * 54, 6 + Math.floor(i / 3) * 54, 49, 49); }); g.fillStyle = '#1b1410'; fit(g, 'TESSARO', 200, 66, 790, 112, ['900', HEAVY], { align: -1, wide: 1.5 }); fit(g, 'CONTAINER LEASING', 202, 150, 782, 28, ['600', COND], { align: -1, wide: 3 }); },
  ostrell(g, w, h) { g.fillStyle = '#eadfb8'; star(g, 90, h / 2, 82, 4, 17); g.fillStyle = '#c9a94e'; star(g, 90, h / 2, 48, 4, 14, -Math.PI / 4); g.fillStyle = '#123a28'; disc(g, 90, h / 2, 9); g.fillStyle = '#eadfb8'; fit(g, 'Ostrell', 200, 78, 560, 140, ['italic 700', SERIF], { align: -1, wide: 1.7 }); g.fillRect(790, 18, 5, 134); for (const [i, t] of ['MARINE', 'FUELS', '& OIL'].entries()) fit(g, t, 816, 34 + i * 50, 176, 34, ['600', COND], { align: -1, wide: 1.6 }); },
  sorane(g, w, h) { g.fillStyle = '#1673b8'; g.beginPath(); g.moveTo(4, 150); g.bezierCurveTo(60, 20, 120, 10, 190, 18); g.bezierCurveTo(130, 40, 110, 80, 96, 150); g.fill(); g.fillStyle = '#5fc3e8'; g.beginPath(); g.moveTo(108, 150); g.bezierCurveTo(122, 90, 150, 60, 210, 52); g.bezierCurveTo(176, 80, 168, 110, 164, 150); g.fill(); g.strokeStyle = '#143f73'; bent(g, 'SORANE', 252, 34, 720, 104, 25, 26); },
  miruka(g, w, h) { g.strokeStyle = '#f6eee6'; g.lineCap = 'butt'; for (const r of [76, 52, 28]) ring(g, 92, 126, r, 15, Math.PI, TAU); g.fillStyle = '#f39b8d'; g.fillRect(4, 138, 176, 14); g.strokeStyle = '#f6eee6'; bent(g, 'MIRUKA', 226, 30, 640, 110, 33, 0.01); g.fillStyle = '#f39b8d'; disc(g, 940, 122, 30); },
  norvant(g, w, h) { ['#e2641c', '#ee8c2f', '#f7bd59'].forEach((c, i) => { g.fillStyle = c; const x = 6 + i * 52; poly(g, [[x, 12], [x + 38, 12], [x + 82, 85], [x + 38, 158], [x, 158], [x + 44, 85]]); }); g.strokeStyle = '#e9eef3'; bent(g, 'NORVANT', 248, 22, 730, 92, 20, 12); g.fillStyle = '#8fa4b8'; fit(g, 'NORTHERN FREIGHT', 244, 148, 742, 24, ['500', COND], { align: -1, wide: 3.6 }); },
  brunnvik(g, w, h) { g.fillStyle = '#16130f'; g.fillRect(0, 6, w, 158); g.strokeStyle = '#e4b04a'; g.lineWidth = 5; g.strokeRect(10, 16, w - 20, 138); g.fillStyle = '#e4b04a'; poly(g, [[28, 136], [84, 36], [112, 84], [128, 60], [172, 136]]); g.fillStyle = '#16130f'; poly(g, [[84, 36], [100, 63], [88, 74], [80, 62], [70, 72], [67, 66]]); g.fillStyle = '#e4b04a'; fit(g, 'BRUNNVIK', 196, 74, 770, 84, ['700', SLAB], { align: -1, wide: 1.9 }); fit(g, 'COLD CHAIN  SINCE 1931', 198, 136, 766, 20, ['600', COND], { align: -1, wide: 4 }); },
};
/** Order as in the shader: which paint belongs to which company is decided by BOX_COLORS (models.js). */
export const COMPANIES = Object.keys(LOGO);

// ---- signs of the old town: a board over the shop window, a painted board on an iron arm
const cup = (g, c) => { g.fillStyle = c; g.beginPath(); g.moveTo(66, 118); g.lineTo(166, 118); g.bezierCurveTo(164, 176, 140, 186, 116, 186); g.bezierCurveTo(92, 186, 68, 176, 66, 118); g.fill(); g.strokeStyle = c; ring(g, 168, 140, 18, 9, -1.4, 1.7); g.fillRect(52, 190, 128, 8); g.lineWidth = 6; g.lineCap = 'round'; for (const x of [96, 118, 140]) { g.beginPath(); g.moveTo(x, 104); g.bezierCurveTo(x - 16, 88, x + 16, 76, x, 58); g.stroke(); } };
const anchor = (g, c) => { g.strokeStyle = g.fillStyle = c; g.lineCap = 'round'; ring(g, 120, 56, 14, 8); g.lineWidth = 13; g.beginPath(); g.moveTo(120, 72); g.lineTo(120, 188); g.stroke(); g.lineWidth = 10; g.beginPath(); g.moveTo(88, 92); g.lineTo(152, 92); g.stroke(); ring(g, 120, 128, 60, 13, 0.35, Math.PI - 0.35); for (const f of [-1, 1]) poly(g, [[120 + f * 72, 122], [120 + f * 40, 142], [120 + f * 70, 164]]); };
const lamp = (g, c, light) => { g.fillStyle = c; poly(g, [[88, 82], [152, 82], [136, 58], [104, 58]]); g.fillRect(84, 82, 72, 8); g.fillRect(90, 172, 60, 12); g.strokeStyle = c; ring(g, 120, 48, 11, 6); g.fillStyle = light; poly(g, [[92, 92], [148, 92], [142, 170], [98, 170]]); g.fillStyle = c; for (const x of [103, 118, 134]) g.fillRect(x, 90, 4, 82); };
const fish = (g, c, eye) => { g.fillStyle = c; g.beginPath(); g.moveTo(40, 122); g.bezierCurveTo(76, 74, 134, 78, 168, 118); g.lineTo(204, 88); g.lineTo(196, 124); g.lineTo(206, 158); g.lineTo(168, 130); g.bezierCurveTo(134, 168, 76, 170, 40, 122); g.fill(); g.fillStyle = eye; disc(g, 70, 114, 6); g.strokeStyle = eye; for (const x of [96, 116, 136]) ring(g, x - 18, 122, 24, 4, -0.8, 0.8); };
const pretzel = (g, c) => { g.strokeStyle = c; g.lineCap = 'round'; g.lineWidth = 17; g.beginPath(); g.moveTo(84, 168); g.bezierCurveTo(130, 140, 190, 122, 178, 82); g.bezierCurveTo(168, 50, 130, 60, 120, 92); g.bezierCurveTo(110, 60, 72, 50, 62, 82); g.bezierCurveTo(50, 122, 110, 140, 156, 168); g.stroke(); };
const heron = (g, c) => { g.strokeStyle = g.fillStyle = c; g.lineCap = 'round'; g.lineWidth = 9; g.beginPath(); g.moveTo(104, 128); g.bezierCurveTo(74, 108, 118, 88, 98, 62); g.stroke(); disc(g, 96, 58, 9); poly(g, [[92, 52], [92, 63], [48, 68]]); g.beginPath(); g.moveTo(94, 124); g.bezierCurveTo(120, 104, 158, 118, 186, 158); g.bezierCurveTo(150, 160, 112, 160, 94, 124); g.fill(); g.lineWidth = 5; for (const x of [126, 138]) { g.beginPath(); g.moveTo(x, 150); g.lineTo(x - 4, 200); g.stroke(); } g.beginPath(); g.moveTo(100, 54); g.lineTo(122, 66); g.stroke(); };
const rose = (g, c, d) => { g.fillStyle = c; star(g, 120, 120, 50, 4, 16, -Math.PI / 4); g.fillStyle = d; star(g, 120, 120, 78, 4, 16); g.fillStyle = c; disc(g, 120, 120, 8); g.strokeStyle = c; ring(g, 120, 120, 62, 4); };
const watch = (g, c, face) => { g.strokeStyle = c; ring(g, 120, 40, 10, 6); g.fillStyle = c; g.fillRect(112, 48, 16, 14); disc(g, 120, 126, 68); g.fillStyle = face; disc(g, 120, 126, 56); g.strokeStyle = c; for (let i = 0; i < 12; i++) { const a = i * TAU / 12; g.lineWidth = i % 3 ? 3 : 7; g.beginPath(); g.moveTo(120 + Math.cos(a) * 44, 126 + Math.sin(a) * 44); g.lineTo(120 + Math.cos(a) * 52, 126 + Math.sin(a) * 52); g.stroke(); } g.lineWidth = 6; g.lineCap = 'round'; g.beginPath(); g.moveTo(120, 90); g.lineTo(120, 126); g.lineTo(144, 140); g.stroke(); };
/** ground, letters, trim; line: name; look: its type; small: what it is; shape of the hanging board; its picture */
const SHOP = [
  { ground: '#14261f', ink: '#d8b566', trim: '#8c6a2c', name: 'The Blind Heron', look: ['700', SERIF], small: 'ALES & SPIRITS', shape: 'shield', draw: (g, s) => heron(g, s.ink) },
  { ground: '#1d2b3a', ink: '#ece3cc', trim: '#a8452c', name: 'OLD TAR & ROPE', look: ['700', SLAB], small: 'SHIP CHANDLER', shape: 'round', draw: (g, s) => anchor(g, s.ink) },
  { ground: '#4a1a15', ink: '#f1dcae', trim: '#c79a45', name: 'GULL & LANTERN', look: ['700', SERIF], small: 'ROOMS AND SUPPER', shape: 'arch', draw: (g, s) => lamp(g, s.ink, '#f3a83c') },
  { ground: '#e2d6b8', ink: '#2c3f4c', trim: '#2c3f4c', name: "BRANNOCK'S SMOKEHOUSE", look: ['600', COND], small: 'FISH, SMOKED DAILY', shape: 'fish', draw: (g, s) => fish(g, s.ink, s.ground) },
  { ground: '#e8dcc6', ink: '#7a3b1f', trim: '#c08a52', name: 'Odile', look: ['italic 700', SERIF], small: 'BREAD AND CAKES', shape: 'round', draw: (g, s) => pretzel(g, '#a5652b') },
  { ground: '#26343a', ink: '#d9cfae', trim: '#73867a', name: 'KESTREL TEA ROOM', look: ['500', COND], small: 'LEAF, LOOSE AND BLACK', shape: 'arch', draw: (g, s) => cup(g, s.ink) },
  { ground: '#241a12', ink: '#e8c787', trim: '#b2402a', name: 'THE DRUNKEN COMPASS', look: ['900', SERIF], small: 'TAVERN', shape: 'round', draw: (g, s) => rose(g, s.ink, s.trim) },
  { ground: '#3a2a3c', ink: '#e6d8b8', trim: '#b89a5a', name: 'Wren & Son', look: ['italic 700', SERIF], small: 'CLOCKS MENDED', shape: 'watch', draw: (g, s) => watch(g, s.trim, '#efe6d0') },
];
/** Brush marks and knocks of a board that has hung in the salt air for years. */
const age = (g, w, h, n, seed) => { let v = seed + 1; const r = () => ((v = (v * 16807) % 2147483647) / 2147483647); for (let i = 0; i < n; i++) { g.fillStyle = r() < 0.5 ? 'rgba(0,0,0,.09)' : 'rgba(255,240,210,.05)'; g.fillRect(r() * w, r() * h, 20 + r() * w * 0.35, 1 + r() * 2.5); } };
function board(g, w, h, s, i) {
  g.fillStyle = s.trim; g.fillRect(0, 0, w, h); g.fillStyle = s.ground; g.fillRect(5, 5, w - 10, h - 10); age(g, w, h, 60, i * 97 + 5); g.strokeStyle = s.ink; g.globalAlpha = 0.65; g.lineWidth = 1.5; g.strokeRect(11, 11, w - 22, h - 22); g.globalAlpha = 1;
  g.fillStyle = s.ink; const dark = i !== 3 && i !== 4 ? '#0a0806' : '#b9a581'; fit(g, s.name, w / 2, h * 0.41, w - 60, h * 0.44, s.look, { wide: 1.5, shade: [2.5, 2.5, dark] });
  g.fillStyle = s.trim === s.ink ? s.ink : s.trim; const t = fit(g, s.small, w / 2, h * 0.79, w - 150, h * 0.13, ['600', COND], { wide: 2.2 }); for (const f of [-1, 1]) g.fillRect(w / 2 + f * (t / 2 + 34) - 22, h * 0.78, 44, 2.5);
}
function hanging(g, w, h, s, i) {
  const c = w / 2; g.beginPath();
  if (s.shape === 'shield') { g.moveTo(16, 14); g.lineTo(224, 14); g.lineTo(224, 130); g.bezierCurveTo(224, 190, 160, 214, c, 234); g.bezierCurveTo(80, 214, 16, 190, 16, 130); } else if (s.shape === 'arch') { g.moveTo(26, 232); g.lineTo(26, 88); g.bezierCurveTo(26, 34, 76, 8, c, 8); g.bezierCurveTo(164, 8, 214, 34, 214, 88); g.lineTo(214, 232); } else if (s.shape === 'fish') { g.ellipse(c, c, 114, 78, 0, 0, TAU); } else if (s.shape === 'watch') { g.arc(c, 126, 76, 0, TAU); g.moveTo(c + 18, 40); g.arc(c, 40, 18, 0, TAU); g.rect(c - 10, 0, 20, 70); } else g.arc(c, c, 112, 0, TAU);
  g.closePath(); if (s.shape === 'watch') { s.draw(g, s); return; }
  g.fillStyle = s.ground; g.fill(); g.save(); g.clip(); age(g, w, h, 40, i * 31 + 3); g.strokeStyle = s.trim; g.lineWidth = 18; g.stroke(); g.restore(); s.draw(g, s);
}
// ---- paintings on brick, 480 x 400: old advertisements
const WALL = [
  (g, w, h) => { g.fillStyle = '#e6dcc4'; g.fillRect(0, 0, w, h); g.fillStyle = '#20384d'; g.fillRect(12, 12, w - 24, h - 24); g.fillStyle = '#e6dcc4'; fit(g, 'BRANNOCK', w / 2, 82, 420, 74, ['700', SLAB]); fit(g, '& SONS', w / 2, 148, 190, 36, ['italic 700', SERIF]); g.fillRect(40, 182, w - 80, 6); for (const [i, t] of ['ROPE', 'SAILS', 'TAR'].entries()) fit(g, t, w / 2, 224 + i * 56, 380, 40, ['600', COND], { wide: 2.2 }); },
  (g, w, h) => { g.fillStyle = '#7c2517'; g.fillRect(0, 0, w, h); g.fillStyle = '#ecd9a6'; g.save(); g.translate(120, 62); g.scale(1, 0.92); cup(g, '#ecd9a6'); g.restore(); fit(g, 'KESTREL', w / 2, 68, 430, 78, ['900', SERIF]); fit(g, 'TEA', w / 2, 300, 260, 84, ['900', SERIF], { wide: 1.8 }); fit(g, 'warms the night watch', w / 2, 370, 400, 32, ['italic 700', SERIF], { wide: 1.6 }); },
  (g, w, h) => { g.fillStyle = '#d9d2b9'; g.fillRect(0, 0, w, h); g.fillStyle = '#2f5a58'; g.beginPath(); g.ellipse(w / 2, 150, 206, 110, 0, 0, TAU); g.fill(); g.fillStyle = '#f0ead6'; fit(g, 'Morven', w / 2, 126, 320, 92, ['italic 700', SERIF]); fit(g, 'SOAP', w / 2, 210, 190, 46, ['700', SLAB], { wide: 2 }); g.fillStyle = '#2f5a58'; fit(g, 'WASHES THE', w / 2, 304, 400, 36, ['600', COND], { wide: 2.2 }); fit(g, 'SALT AWAY', w / 2, 358, 400, 46, ['700', SLAB], { wide: 1.8 }); },
  (g, w, h) => { g.fillStyle = '#191410'; g.fillRect(0, 0, w, h); g.fillStyle = '#e3bd6d'; fit(g, 'HARBOR', w / 2, 74, 400, 78, ['700', SLAB]); fit(g, 'STOUT', w / 2, 182, 420, 104, ['900', SERIF]); g.fillRect(36, 250, w - 72, 5); fit(g, 'dark as the north quay', w / 2, 290, 400, 34, ['italic 700', SERIF], { wide: 1.6 }); star(g, 90, 350, 26, 5, 11); star(g, 390, 350, 26, 5, 11); fit(g, 'EST. 1874', w / 2, 350, 200, 34, ['600', COND], { wide: 1.8 }); },
  (g, w, h) => { g.fillStyle = '#e4dac0'; fit(g, 'GULLWAY', w / 2, 70, 450, 92, ['700', SERIF], { wide: 1.6 }); fit(g, 'HOTEL', w / 2, 184, 450, 92, ['700', SERIF], { wide: 1.9 }); g.fillRect(16, 250, w - 32, 8); fit(g, 'SEA VIEW ROOMS', w / 2, 294, 440, 38, ['600', COND], { wide: 2 }); fit(g, 'HOT WATER', w / 2, 354, 300, 38, ['600', COND], { wide: 2 }); },
];
export const WALLS = WALL.length, SHOPS = SHOP.length;

// ---- the names of the parts of the lap, each in the hand of its place
const TITLE = {
  quay: [1000, 150, (g, w, h) => { // letters of sheet metal full of bulbs
    g.fillStyle = '#c22a14'; g.strokeStyle = '#f7e8c4'; fit(g, 'HAGANE QUAY', w / 2, h / 2, w - 24, h - 26, ['900', HEAVY], { wide: 1.3, line: 13 });
    g.globalCompositeOperation = 'source-atop'; g.fillStyle = '#fff3cf'; for (let y = 10, j = 0; y < h; y += 15, j++) for (let x = (j % 2) * 7; x < w; x += 15) disc(g, x, y, 3.6); g.globalCompositeOperation = 'source-over'; }],
  yard: [1000, 640, (g) => { // sprayed over three containers
    g.fillStyle = g.shadowColor = '#f4efe2'; g.shadowBlur = 9; stencil(g, 'CONTAINER', 500, 110, 960, 150, ['900', HEAVY]); stencil(g, 'YARD', 330, 325, 620, 165, ['900', HEAVY]); g.fillStyle = g.shadowColor = '#f0a21e'; stencil(g, '02', 820, 325, 290, 165, ['900', HEAVY]);
    poly(g, [[960, 498], [300, 498], [300, 452], [150, 532], [300, 612], [300, 566], [960, 566]]); for (let x = 880; x > 300; x -= 118) g.clearRect(x - 26, 440, 26, 190); g.shadowBlur = 0; for (const [x, y, l] of [[212, 184, 60], [455, 186, 34], [646, 402, 70], [862, 404, 42]]) g.fillRect(x, y, 4, l); }],
  town: [1400, 150, (g, w, h) => { g.fillStyle = '#e8bf62'; g.strokeStyle = '#17120c'; fit(g, 'OLD HARBOR TOWN', w / 2, h / 2, w - 30, h - 34, ['700', SERIF], { wide: 1.7, line: 12 }); }],
  rail: [1000, 200, (g, w, h) => { g.fillStyle = '#e9e6da'; g.fillRect(0, 0, w, h); g.fillStyle = '#132a4a'; g.fillRect(9, 9, w - 18, h - 18); g.strokeStyle = '#e9e6da'; g.lineWidth = 3; g.strokeRect(20, 20, w - 40, h - 40); g.fillStyle = '#f1eee2'; fit(g, 'FREIGHT STATION', w / 2, 82, 900, 82, ['600', COND], { wide: 2.1 }); fit(g, 'HAGANE EAST    PLATFORM 3', w / 2, 152, 760, 26, ['500', COND], { wide: 2.2 }); g.fillStyle = '#d23a22'; for (const f of [-1, 1]) poly(g, [[w / 2 + f * 462, 152], [w / 2 + f * 430, 138], [w / 2 + f * 430, 166]]); }],
  refinery: [1000, 260, (g, w, h) => { g.fillStyle = '#1e6b45'; g.fillRect(0, 214, w, 30); g.fillStyle = '#e9b22d'; g.fillRect(0, 194, w, 12); g.fillStyle = '#1e6b45'; fit(g, 'REFINERY', 180, 62, 800, 100, ['900', HEAVY], { align: -1, wide: 1.4 }); g.fillStyle = '#3a3a36'; fit(g, 'ROW', 180, 152, 330, 54, ['900', HEAVY], { align: -1, wide: 1.8 }); fit(g, 'TANK 5   NO NAKED FLAME', 530, 152, 446, 34, ['600', COND], { align: -1, wide: 1.8 }); g.fillStyle = '#d6531d'; g.beginPath(); g.moveTo(84, 4); g.bezierCurveTo(150, 70, 164, 104, 142, 146); g.bezierCurveTo(130, 176, 40, 180, 26, 140); g.bezierCurveTo(16, 104, 60, 84, 84, 4); g.fill(); g.fillStyle = '#f3c14b'; g.beginPath(); g.moveTo(86, 84); g.bezierCurveTo(120, 120, 118, 166, 84, 166); g.bezierCurveTo(50, 164, 54, 124, 86, 84); g.fill(); }],
  dock: [1000, 150, (g, w, h) => { g.fillStyle = '#dff2f0'; g.strokeStyle = '#0d4a50'; fit(g, 'DRY DOCK HALL', w / 2, h / 2, w - 20, h - 22, ['700', SLAB], { wide: 1.7, line: 14 }); g.globalCompositeOperation = 'source-atop'; g.fillStyle = 'rgba(13,74,80,.55)'; for (let x = 0; x < w; x += 9) g.fillRect(x, 0, 2, h); g.globalCompositeOperation = 'source-over'; }],
  dock3: [760, 220, (g, w, h) => { g.fillStyle = '#ece8da'; stencil(g, 'DOCK', 270, h / 2, 500, 180, ['900', HEAVY]); g.fillStyle = '#f0a21e'; stencil(g, '3', 650, h / 2, 170, 200, ['900', HEAVY]); }],
  sub: [420, 170, (g, w, h) => { g.fillStyle = '#e9e7de'; stencil(g, 'H07', w / 2, h / 2, w - 16, h - 24, ['900', HEAVY]); }],
  safety: [900, 230, (g, w, h) => { g.fillStyle = '#e9b22d'; g.fillRect(0, 0, w, h); g.fillStyle = '#15161a'; g.fillRect(8, 8, w - 16, h - 16); g.fillStyle = '#e9b22d'; for (let x = -30; x < w; x += 44) poly(g, [[x, h - 12], [x + 22, h - 12], [x + 42, h - 40], [x + 20, h - 40]]); g.fillStyle = '#15161a'; g.fillRect(0, 0, 8, h); g.fillRect(w - 8, 0, 8, h); g.fillStyle = '#f4efe2'; fit(g, 'MIND THE ARC', w / 2, 72, 820, 84, ['900', HEAVY], { wide: 1.4 }); g.fillStyle = '#e9b22d'; fit(g, 'EYES AND HEAD COVERED IN DOCK 3', w / 2, 152, 780, 40, ['600', COND], { wide: 1.8 }); }],
  sea: [1000, 230, (g, w, h) => { g.fillStyle = '#efe6cf'; fit(g, 'Open Sea Road', w / 2, 92, 950, 160, ['italic 700', SERIF], { wide: 1.6, shade: [7, 8, '#8d2517'] }); g.strokeStyle = '#efe6cf'; g.lineWidth = 7; g.beginPath(); for (let x = 60; x <= 940; x += 8) g.lineTo(x, 202 + Math.sin(x / 22) * 9); g.stroke(); }],
};
const clock = (g) => { g.fillStyle = '#1a1b1c'; disc(g, 120, 120, 119); g.fillStyle = '#f6f1df'; disc(g, 120, 120, 104); g.strokeStyle = '#1a1b1c'; for (let i = 0; i < 60; i++) { const a = i * TAU / 60, r = i % 5 ? 92 : 78; g.lineWidth = i % 5 ? 3 : 9; g.beginPath(); g.moveTo(120 + Math.cos(a) * r, 120 + Math.sin(a) * r); g.lineTo(120 + Math.cos(a) * 98, 120 + Math.sin(a) * 98); g.stroke(); } const hand = (a, l, w) => { g.lineWidth = w; g.beginPath(); g.moveTo(120 - Math.sin(a) * 16, 120 + Math.cos(a) * 16); g.lineTo(120 + Math.sin(a) * l, 120 - Math.cos(a) * l); g.stroke(); }; hand(0.93, 56, 12); hand(4.92, 86, 8); g.strokeStyle = '#c22a1a'; hand(2.4, 80, 3); g.fillStyle = '#c22a1a'; disc(g, 120, 120, 9); };
/** Two rows of four numbers as every container carries one. */
const codes = (g, w, h) => { g.fillStyle = '#fff'; ['HGLU 402117', 'KTBU 738250', 'TSRU 118864', 'OSTU 960431', 'SRNU 551209', 'MRKU 284776', 'NVTU 307018', 'BRVU 645392'].forEach((t, i) => { const x = (i % 4) * 250 + 8, y = Math.floor(i / 4) * 100; fit(g, t, x, y + 24, 188, 32, ['600', COND], { align: -1 }); g.strokeStyle = '#fff'; g.lineWidth = 3; g.strokeRect(x + 200, y + 7, 28, 34); fit(g, String((i * 5 + 3) % 10), x + 214, y + 24, 16, 24, ['600', COND]); fit(g, '45G1', x, y + 70, 78, 30, ['600', COND], { align: -1 }); fit(g, 'MAX 30480 KG', x + 96, y + 62, 130, 14, ['500', COND], { align: -1 }); fit(g, 'TARE 3890 KG', x + 96, y + 82, 130, 14, ['500', COND], { align: -1 }); }); };

// ---- sprayed pictures: fat letters that lean on each other, outlined twice, with drips and stars
function spray(g, w, h, word, [top, low, edge, halo], seed) {
  let v = seed; const r = () => ((v = (v * 16807) % 2147483647) / 2147483647), n = word.length, step = (w - 90) / n;
  g.fillStyle = halo; for (let i = 0; i < 26; i++) { g.globalAlpha = 0.85; disc(g, 60 + r() * (w - 120), h * 0.5 + (r() - 0.5) * h * 0.5, 30 + r() * 46); } g.globalAlpha = 1;
  const letters = (paint) => { [...word].forEach((t, i) => { g.save(); g.translate(45 + step * (i + 0.5), h * (0.5 + 0.045 * Math.sin(i * 2.1 + seed))); g.rotate(0.12 * Math.sin(i * 1.7 + seed * 0.3)); g.transform(1, 0, -0.16, 1, 0, 0); g.font = `900 200px ${HEAVY}`; g.textAlign = 'center'; g.textBaseline = 'middle'; const m = g.measureText(t), a = m.actualBoundingBoxAscent, b = m.actualBoundingBoxDescent; g.scale(step * 1.12 / Math.max(60, m.width), h * 0.66 / (a + b)); g.translate(0, (a - b) / 2); paint(t); g.restore(); }); };
  g.lineJoin = 'round'; letters((t) => { g.strokeStyle = '#0c0b10'; g.lineWidth = 62; g.strokeText(t, 12, 12); }); letters((t) => { g.strokeStyle = edge; g.lineWidth = 38; g.strokeText(t, 0, 0); }); letters((t) => { g.strokeStyle = '#0c0b10'; g.lineWidth = 16; g.strokeText(t, 0, 0); const f = g.createLinearGradient(0, -90, 0, 80); f.addColorStop(0, top); f.addColorStop(1, low); g.fillStyle = f; g.fillText(t, 0, 0); });
  g.fillStyle = low; for (let i = 0; i < 12; i++) { const x = 70 + r() * (w - 140), y = h * 0.72 + r() * 12, l = 20 + r() * 50; g.fillRect(x, y, 5, l); disc(g, x + 2.5, y + l, 4.5); } g.fillStyle = '#ffffff'; for (let i = 0; i < 7; i++) star(g, 50 + r() * (w - 100), 26 + r() * h * 0.4, 9 + r() * 14, 4, 3);
}
const GRAFFITI = [['SIDEWAYS', ['#ffd23f', '#f0442e', '#f7f3ea', '#5b2a86'], 5], ['NO GRIP', ['#7cf0e0', '#1f6fd6', '#f7f3ea', '#c2255c'], 11], ['HARBOR RATS', ['#d8f25a', '#1f9d55', '#f7f3ea', '#2b2f77'], 17]];
/** Glass tubes bent into the name of the meet. */
function neon(g, w, h) { g.lineJoin = 'round'; for (const [c, l] of [['#7a1245', 22], ['#ff3d92', 11], ['#ffd9ea', 4]]) { g.strokeStyle = c; bent(g, 'NIGHT', 40, 30, 420, h - 60, l, 9); } for (const [c, l] of [['#0c4460', 22], ['#2cc4ff', 11], ['#d8f5ff', 4]]) { g.strokeStyle = c; bent(g, 'TIDE', 560, 30, 390, h - 60, l, 26); } }

/** Every picture: [name, width, height, painter]. */
const LIST = [
  ...COMPANIES.map((k) => [k, 1000, 170, LOGO[k]]), ['codes', 1000, 200, codes],
  ['port', 1000, 170, (g, w, h) => { g.strokeStyle = g.fillStyle = '#f1ead6'; ring(g, 88, 85, 74, 9); g.save(); g.translate(16, 13); g.scale(0.6, 0.6); anchor(g, '#f1ead6'); g.restore(); fit(g, 'HAGANE PORT', 190, 68, 790, 104, ['700', SLAB], { align: -1, wide: 1.6 }); fit(g, 'HARBOR AUTHORITY', 192, 146, 786, 26, ['600', COND], { align: -1, wide: 3.4 }); }],
  ['grain', 1000, 200, (g, w) => { g.fillStyle = '#7d2417'; fit(g, 'HAGANE', 20, 70, 470, 120, ['700', SLAB], { align: -1, wide: 1.6 }); fit(g, 'GRAIN', 980, 70, 380, 120, ['700', SLAB], { align: 1, wide: 1.6 }); g.fillStyle = '#b98a2b'; for (let k = 0; k < 5; k++) for (const f of [-1, 1]) { g.save(); g.translate(545, 28 + k * 22); g.rotate(f * 0.7); g.beginPath(); g.ellipse(0, -14, 7, 17, 0, 0, TAU); g.fill(); g.restore(); } g.fillRect(542, 20, 6, 128); g.fillStyle = '#7d2417'; fit(g, 'ELEVATOR No. 2', w / 2, 178, 940, 34, ['600', COND], { wide: 3.4 }); }],
  ...SHOP.map((s, i) => [`shop${i}`, 660, 96, (g, w, h) => board(g, w, h, s, i)]), ...SHOP.map((s, i) => [`arm${i}`, 240, 240, (g, w, h) => hanging(g, w, h, s, i)]), ['clock', 240, 240, clock],
  ...WALL.map((f, i) => [`wall${i}`, 480, 400, f]), ...Object.entries(TITLE).map(([k, [w, h, f]]) => [k, w, h, f]),
  ...GRAFFITI.map(([word, look, seed], i) => [`graf${i}`, 1000, 400, (g, w, h) => spray(g, w, h, word, look, seed)]), ['neon', 1000, 190, neon],
];
const WIDE = 2048, GAP = 6, AT = {};
/** Height of the sheet: shelves from the highest pictures to the lowest. */
const HIGH = (() => { let x = GAP, y = GAP, row = 0; for (const [k, w, h] of [...LIST].sort((a, b) => b[2] - a[2])) { if (x + w + GAP > WIDE) { x = GAP; y += row + GAP; row = 0; } AT[k] = [x, y, w, h]; x += w + GAP; row = Math.max(row, h); } return y + row + GAP; })();
/** [u0, v0, u1, v1] of a picture, and its width over its height. */
export function markUv(k) { const [x, y, w, h] = AT[k]; return [x / WIDE, 1 - (y + h) / HIGH, (x + w) / WIDE, 1 - y / HIGH]; }
export function markShape(k) { return AT[k][2] / AT[k][3]; }

let sheet = null;
/** The sheet, shared by every world. Colours are multiplied by alpha and not decoded: the shader does both after filtering. */
export function markSheet() {
  if (sheet) return sheet;
  const c = document.createElement('canvas'); c.width = WIDE; c.height = HIGH; const g = c.getContext('2d');
  for (const [k, , , paint] of LIST) { const [x, y, w, h] = AT[k], p = document.createElement('canvas'); p.width = w; p.height = h; paint(p.getContext('2d'), w, h); g.drawImage(p, x, y); }
  sheet = new THREE.CanvasTexture(c); sheet.premultiplyAlpha = true; sheet.anisotropy = 8; return sheet;
}
export const restMarks = () => sheet?.dispose();
