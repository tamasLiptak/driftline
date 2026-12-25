// The pictures of the city, painted once on one sheet: blade signs that hang from the houses, billboards, the strips over the windows
// of small shops, old paintings on bare walls, and the back walls of the rooms one sees through the windows (fronts.js).
// Every name is invented.
import * as THREE from 'three';

/** Edge of the sheet in px; size of a room's picture and where their two rows of eight begin. */
export const SHEET = 2048, ROOM_AT = { w: 256, h: 160, y: 1024 };
const W = SHEET, H = SHEET, FONT = (px, w = 800, s = '') => `${s} ${w} ${px}px "Barlow Condensed", "Arial Narrow", Arial, sans-serif`;
const BLADES = [['KITSUNE', 'UDON', '#d8321f', '#ffe9c4'], ['TSUKIMI', 'BAR', '#1a1c2c', '#ffcf5a'], ['MOMIJI', 'HOTEL', '#f4efe6', '#a3261c'], ['DENKI', 'NINE', '#ffd21f', '#14161a'], ['HOTARU', 'CAFE', '#0f5b4a', '#d9ffe9'], ['AMAGUMO', 'BOOKS', '#2454b8', '#ffffff'],
  ['RAMUNE', 'POP', '#17a7c9', '#ffffff'], ['NEKO', 'KARAOKE', '#c81f73', '#fff1f8'], ['ISHIDATAMI', 'SUSHI', '#101214', '#ff5a3c'], ['KOMOREBI', 'DENTAL', '#ffffff', '#1c8f5a'], ['YOZORA', 'GAMES', '#3a1f8a', '#7dfcff'], ['HANABIRA', 'SPA', '#f7c9d6', '#7a1f45'], ['MIKAZUKI', 'TEA', '#24401f', '#e8f2c4'], ['TETSU', 'GYM', '#e8590c', '#10100f'], ['UMINEKO', 'TRAVEL', '#ffffff', '#1f5fc4'], ['SHIRAYUKI', 'ICE', '#c9ecff', '#1b4c88']];
const BOARDS = [['RAMUNE POP', 'the blue one', '#0c6fa8', '#eafcff'], ['KAGEROU MOTORS', 'built for the night', '#121316', '#ff4d2e'], ['HANAMI AIR', 'above the clouds', '#e9f3fb', '#c42a5a'], ['MIZUIRO PHONE', 'say it now', '#19b3a6', '#ffffff'], ['OBORO WATCH', 'since tomorrow', '#1b1a17', '#e9c56a'], ['KINOKO NOODLES', 'three minutes', '#ffcb2b', '#b3261a']];
const STRIPS = [['SAKE ITTO', '#7a1f16', '#ffe7c0'], ['RAMEN GON', '#f2b90f', '#b3160e'], ['MANGA ROOST', '#ffffff', '#d81e5b'], ['MORI DENTAL', '#e8f6f4', '#0d7f74'], ['PIANO & VOICE', '#1b1b22', '#f3e9d2'], ['CURRY ZO', '#e6601a', '#fff4d6'], ['BILLIARDS 8', '#0e4a35', '#f7f3e3'], ['NAIL LOFT', '#f3c6d3', '#6d1f42'], ['ABE TAX OFFICE', '#dfe5ea', '#1f3f6b'], ['KARATE DOJO', '#0f0f10', '#ffffff'], ['VINYL CAVE', '#3c1a5b', '#ffd23f'], ['EYE CLINIC', '#1f6fc4', '#ffffff'],
  ['YAKITORI DON', '#a3180f', '#ffffff'], ['ENGLISH NOW', '#ffffff', '#1d4fa3'], ['PAWN KOMA', '#ffe23d', '#0f0f0f'], ['FLOWERS RIN', '#dfeccf', '#3b6b22'], ['COFFEE TEN', '#3b2417', '#f0dcc0'], ['DARTS & BAR', '#101820', '#36e0c8'], ['HAIR KUMO', '#c9d9e6', '#22333f'], ['HARADA LAW', '#26323d', '#e8edf0'], ['PHO SAI', '#1c7a4a', '#ffe9a8'], ['MAHJONG PON', '#0b5d3b', '#ffffff'], ['ROOM 505', '#5a0f3a', '#ff8fd0'], ['BOULDER BOX', '#ff7a1a', '#141414']];
const AT = {};
STRIPS.forEach((_, i) => { AT[`strip${i}`] = [(i % 6) * 341, 1350 + Math.floor(i / 6) * 58, 338, 55]; });
for (let i = 0; i < 4; i++) AT[`mural${i}`] = [i * 512, 1590, 506, 450];
for (let i = 0; i < 16; i++) AT[`room${i}`] = [(i % 8) * ROOM_AT.w, ROOM_AT.y + Math.floor(i / 8) * ROOM_AT.h, ROOM_AT.w, ROOM_AT.h];
BLADES.forEach((_, i) => { AT[`blade${i}`] = [i * 128, 0, 124, 560]; });
BOARDS.forEach((_, i) => { AT[`board${i}`] = [(i % 4) * 512, 566 + Math.floor(i / 4) * 230, 506, 224]; });
export const BLADE_COUNT = BLADES.length, BOARD_COUNT = BOARDS.length, STRIP_COUNT = STRIPS.length, MURAL_COUNT = 4;
export function signUv(name) { const [x, y, w, h] = AT[name], u0 = (x + 2) / W, u1 = (x + w - 2) / W, v0 = 1 - (y + h - 2) / H, v1 = 1 - (y + 2) / H; return [u0, v0, u1, v0, u1, v1, u0, v1]; }

/** Old paintings on bare side walls: a wave under the sun, a fish, a crane before the moon, a cat over the roofs. */
function mural(g, i, w, h) {
  const disc = (x, y, r, c) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
  if (i === 0) {
    g.fillStyle = '#efe0c2'; g.fillRect(0, 0, w, h); disc(w * 0.66, h * 0.34, 96, '#d8412c');
    ['#8fb9c4', '#3f7f9c', '#1d4a70', '#12304f'].forEach((c, k) => { g.fillStyle = c; g.beginPath(); g.moveTo(0, h); for (let x = 0; x <= w; x += 6) g.lineTo(x, h * (0.5 + k * 0.12) + Math.sin(x * 0.02 + k * 1.7) * 34 + Math.abs(Math.sin(x * 0.031 + k)) * -26); g.lineTo(w, h); g.fill(); });
    g.strokeStyle = '#f7f1e2'; g.lineWidth = 7; for (let k = 0; k < 9; k++) { g.beginPath(); g.arc(30 + k * 60, h * 0.72 + (k % 2) * 40, 26, Math.PI, 0); g.stroke(); }
  } else if (i === 1) {
    g.fillStyle = '#174d57'; g.fillRect(0, 0, w, h); g.strokeStyle = '#2d7480'; g.lineWidth = 6; for (let r = 40; r < 420; r += 38) { g.beginPath(); g.arc(w * 0.2, h * 0.9, r, 0, 7); g.stroke(); }
    g.save(); g.translate(w / 2, h / 2); g.rotate(-0.5); g.fillStyle = '#f3efe6'; g.beginPath(); g.ellipse(0, 0, 190, 70, 0, 0, 7); g.fill(); g.beginPath(); g.moveTo(160, 0); g.lineTo(262, -84); g.lineTo(236, 0); g.lineTo(262, 84); g.fill(); g.fillStyle = '#e4572e'; for (const [x, y, a, b] of [[-90, -14, 60, 38], [40, 12, 52, 34], [130, -8, 34, 24]]) { g.beginPath(); g.ellipse(x, y, a, b, 0.3, 0, 7); g.fill(); } disc(-152, -16, 9, '#111'); g.restore();
  } else if (i === 2) {
    const l = g.createLinearGradient(0, 0, 0, h); l.addColorStop(0, '#1d2350'); l.addColorStop(1, '#8a4a78'); g.fillStyle = l; g.fillRect(0, 0, w, h); disc(w * 0.6, h * 0.4, 130, '#f6e7bd');
    g.fillStyle = '#ffffff'; g.beginPath(); g.moveTo(70, 300); g.quadraticCurveTo(190, 210, 330, 250); g.quadraticCurveTo(390, 120, 480, 70); g.quadraticCurveTo(440, 220, 350, 292); g.quadraticCurveTo(230, 340, 70, 300); g.fill(); g.beginPath(); g.moveTo(250, 262); g.quadraticCurveTo(200, 130, 110, 70); g.quadraticCurveTo(300, 110, 330, 262); g.fill(); g.strokeStyle = '#ffffff'; g.lineWidth = 12; g.beginPath(); g.moveTo(80, 300); g.quadraticCurveTo(20, 290, 24, 220); g.stroke(); disc(26, 212, 13, '#d8332a');
  } else {
    g.fillStyle = '#e9a93a'; g.fillRect(0, 0, w, h); g.fillStyle = '#d3572f'; g.fillRect(0, h * 0.62, w, h); g.fillStyle = '#25303a'; for (let k = 0; k < 11; k++) { const t = 40 + (k * 53) % 90; g.fillRect(k * 48, h - t, 44, t); }
    g.fillStyle = '#1b1a1e'; g.beginPath(); g.ellipse(w / 2, h * 0.66, 120, 104, 0, 0, 7); g.fill(); g.beginPath(); g.arc(w / 2, h * 0.36, 84, 0, 7); g.fill(); for (const e of [-1, 1]) { g.beginPath(); g.moveTo(w / 2 + e * 80, h * 0.34); g.lineTo(w / 2 + e * 74, h * 0.09); g.lineTo(w / 2 + e * 18, h * 0.2); g.fill(); disc(w / 2 + e * 34, h * 0.35, 19, '#f7e04a'); g.fillStyle = '#1b1a1e'; g.fillRect(w / 2 + e * 34 - 4, h * 0.35 - 17, 8, 34); }
  }
}
/** The back wall of a room with what stands before it: 0..3 offices, 4..9 homes, 10..13 shops and bars, 14, 15 hotel. */
function room(g, i, w, h) {
  let s = i * 977 + 13; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647, rect = (c, x, y, a, b) => { g.fillStyle = c; g.fillRect(x, y, a, b); };
  const wall = ['#d9d6cc', '#c9d2d6', '#e2ddd0', '#bfc4c2', '#e6d3b3', '#d7c0a2', '#c5cfbf', '#e9dcc9', '#b9a78f', '#d8cfd4', '#5b2a22', '#e8dfca', '#22303b', '#d9b98a', '#cdb594', '#a99a8c'][i];
  rect(wall, 0, 0, w, h); const l = g.createLinearGradient(0, 0, 0, h); l.addColorStop(0, 'rgba(255,255,255,0.32)'); l.addColorStop(1, 'rgba(0,0,0,0.3)'); g.fillStyle = l; g.fillRect(0, 0, w, h);
  const shelf = (x, y, a, rows, b, tones) => { rect('#4a3a2c', x - 3, y - 3, a + 6, rows * b + 6); for (let r = 0; r < rows; r++) for (let q = x; q < x + a - 3;) { const k = 4 + rnd() * 8, t = b * (0.5 + rnd() * 0.42); rect(tones[Math.floor(rnd() * tones.length)], q, y + (r + 1) * b - t - 1, k - 1, t); q += k; } };
  const picture = (x, y, a, b, c) => { rect('#2b2622', x - 3, y - 3, a + 6, b + 6); rect(c, x, y, a, b); rect('rgba(255,255,255,0.35)', x + a * 0.15, y + b * 0.5, a * 0.5, b * 0.3); };
  const lamp = (x, y) => { rect('#5a4a3a', x - 1, y, 3, h - y - 20); g.fillStyle = '#fff3cf'; g.beginPath(); g.moveTo(x - 16, y + 20); g.lineTo(x + 16, y + 20); g.lineTo(x + 9, y - 6); g.lineTo(x - 9, y - 6); g.fill(); const q = g.createRadialGradient(x, y, 4, x, y, 60); q.addColorStop(0, 'rgba(255,236,180,0.6)'); q.addColorStop(1, 'rgba(255,236,180,0)'); g.fillStyle = q; g.fillRect(x - 60, y - 60, 120, 120); };
  const books = ['#a33b2c', '#2f5a7a', '#d9b44a', '#e6e0d0', '#3f6b4a', '#6b4a7a'], goods = ['#e8452f', '#f4b321', '#2f8f4a', '#2b62c4', '#f2efe6', '#e87aa0', '#3cb7c9'];
  if (i < 4) { // offices: cabinets, boards, doors, people at work
    if (i % 2) shelf(14, 52, 92, 4, 24, ['#e6e6e2', '#c94a3a', '#3a5a8a', '#d9d2b8', '#4a4a4a']); else for (let k = 0; k < 4; k++) { rect('#8f979b', 12 + k * 26, 66, 24, 94); rect('#6f777b', 14 + k * 26, 96, 20, 2); }
    rect('#fbfbf6', 124, 36, 84, 50); for (let k = 0; k < 5; k++) rect(['#c0392b', '#2c5fa8', '#444'][k % 3], 130, 44 + k * 8, 20 + rnd() * 50, 2); rect('#6b5a48', 220, 44, 30, 116); rect('#c9a24a', 224, 104, 4, 4);
    for (let k = 0; k < 3; k++) { const x = 120 + k * 34; rect('#2a2d33', x - 9, 112, 20, 48); g.fillStyle = '#c99a7a'; g.beginPath(); g.arc(x, 104, 7, 0, 7); g.fill(); rect('#1d1a1a', x - 7, 95, 14, 6); }
  } else if (i < 10) { // homes
    if (i % 3 === 0) { shelf(16, 40, 70, 5, 22, books); rect('#15181c', 120, 78, 82, 46); rect('#3f6f9c', 123, 81, 76, 40); rect('#5a4030', 104, 128, 116, 32); lamp(232, 60); }
    else if (i % 3 === 1) { rect('#efe9dc', 10, 30, 100, 44); rect('#efe9dc', 10, 100, 130, 60); for (let k = 0; k < 4; k++) { rect('#b8b0a0', 34 + k * 25, 30, 1, 44); rect('#b8b0a0', 42 + k * 32, 100, 1, 60); } rect('#7a7f82', 116, 50, 30, 50); rect('#d9dee0', 158, 40, 40, 120); rect('#a8aeb0', 158, 82, 40, 2); picture(214, 50, 30, 38, '#c96a4a'); }
    else { picture(40, 34, 60, 42, '#4a7a8a'); picture(112, 40, 32, 32, '#d9a24a'); rect('#8a5a44', 20, 104, 140, 56); rect('#a87058', 24, 92, 132, 26); rect('#d9b44a', 34, 98, 26, 22); lamp(188, 56); g.fillStyle = '#2f5a34'; for (let k = 0; k < 9; k++) { g.beginPath(); g.ellipse(232 + Math.cos(k) * 13, 96 + Math.sin(k * 1.7) * 26, 6, 16, k, 0, 7); g.fill(); } rect('#b5623c', 220, 130, 24, 30); }
    rect('rgba(255,255,255,0.35)', 0, 0, w, 5); rect('rgba(60,40,25,0.6)', 0, h - 7, w, 7);
  } else if (i < 14) { // shops and bars
    if (i === 10) { shelf(20, 34, 216, 3, 26, ['#c9862a', '#7a3a1c', '#e0c070', '#3a5a3a', '#d9d2c0']); rect('#2b1610', 0, 122, w, 38); for (let k = 0; k < 5; k++) { rect('#ffd98a', 26 + k * 50, 6, 12, 14); } }
    else if (i === 11) { for (const x of [8, 134]) shelf(x, 26, 112, 5, 25, goods); rect('#ffffff', 0, 0, w, 12); rect('#d8332a', 0, 12, w, 5); }
    else if (i === 12) { for (let k = 0; k < 6; k++) { rect(['#ff3f8a', '#35d0ff', '#ffd23f'][k % 3], 12 + k * 41, 40, 30, 62); rect('#0b0f14', 16 + k * 41, 46, 22, 24); rect('#9bf6ff', 18 + k * 41, 48, 18, 18); } rect('#ff3f8a', 0, 22, w, 4); rect('#35d0ff', 0, 120, w, 3); }
    else { rect('#6b3a1c', 0, 96, w, 64); for (let k = 0; k < 8; k++) rect('#f4ead0', 10 + k * 31, 30, 22, 34); for (let k = 0; k < 4; k++) { g.fillStyle = '#d8332a'; g.beginPath(); g.ellipse(34 + k * 62, 82, 13, 17, 0, 0, 7); g.fill(); } }
    for (let k = 0; k < 4; k++) { const x = 26 + k * 58 + rnd() * 18; rect(['#23262e', '#5a2f2a', '#2f4a5a', '#6a6250'][k], x - 11, 108, 22, 52); g.fillStyle = '#cfa080'; g.beginPath(); g.arc(x, 99, 8, 0, 7); g.fill(); rect('#241a18', x - 8, 90, 16, 7); }
  } else { rect(i === 14 ? '#6a4a34' : '#3f4a55', 24, 72, 150, 48); rect('#f4f1ea', 24, 116, 170, 44); rect('#f9f7f2', 34, 104, 44, 20); rect('#f9f7f2', 92, 104, 44, 20); picture(62, 24, 76, 34, i === 14 ? '#8aa0a8' : '#c98a5a'); lamp(214, 84); }
}

/** @returns {THREE.CanvasTexture} the caller frees it */
export function citySheet() {
  const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
  const box = (name, fn) => { const [x, y, w, h] = AT[name]; g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x, y); fn(w, h); g.restore(); };
  g.textBaseline = 'middle';
  BLADES.forEach(([a, b, back, ink], i) => box(`blade${i}`, (w, h) => {
    g.fillStyle = back; g.fillRect(0, 0, w, h); g.strokeStyle = ink; g.lineWidth = 4; g.strokeRect(7, 7, w - 14, h - 14); g.fillStyle = ink;
    if (i % 3 === 0) { // letters one below the other
      g.textAlign = 'center'; const n = a.length, step = Math.min(62, (h - 110) / n); g.font = FONT(step * 1.12); [...a].forEach((s, k) => g.fillText(s, w / 2, 40 + step * (k + 0.5)));
    } else { g.save(); g.translate(w / 2 + 2, 30); g.rotate(Math.PI / 2); g.textAlign = 'left'; g.font = FONT(98, 800, i % 3 === 1 ? 'italic' : ''); g.scale(Math.min(1.25, (h - 130) / g.measureText(a).width), 1); g.fillText(a, 0, 0); g.restore(); }
    g.fillStyle = ink; g.fillRect(12, h - 66, w - 24, 50); g.fillStyle = back; g.textAlign = 'center'; g.font = FONT(38, 700); g.save(); g.translate(w / 2, h - 40); g.scale(Math.min(1, (w - 34) / g.measureText(b).width), 1); g.fillText(b, 0, 0); g.restore();
  }));
  BOARDS.forEach(([a, b, back, ink], i) => box(`board${i}`, (w, h) => {
    const l = g.createLinearGradient(0, 0, w, h); l.addColorStop(0, back); l.addColorStop(1, i % 2 ? '#000000' : ink); g.fillStyle = back; g.fillRect(0, 0, w, h); g.globalAlpha = 0.35; g.fillStyle = l; g.fillRect(0, 0, w, h); g.globalAlpha = 1;
    // A picture of plain shapes at the right.
    g.save(); g.translate(w - 96, h / 2); g.fillStyle = ink; g.globalAlpha = 0.9;
    if (i === 0) { g.rotate(0.25); g.beginPath(); g.roundRect(-26, -92, 52, 184, 22); g.fill(); g.fillStyle = back; g.beginPath(); g.arc(0, -40, 15, 0, 7); g.fill(); } else if (i === 1) { for (let k = 0; k < 5; k++) { g.beginPath(); g.moveTo(-150 + k * 34, 80); g.lineTo(-90 + k * 34, -80); g.lineTo(-74 + k * 34, -80); g.lineTo(-134 + k * 34, 80); g.fill(); } }
    else if (i === 2) { g.beginPath(); for (let k = 0; k < 5; k++) { const t = k / 5 * 6.283; g.moveTo(0, 0); g.ellipse(Math.cos(t) * 38, Math.sin(t) * 38, 34, 21, t, 0, 7); } g.fill(); } else if (i === 3) { g.lineWidth = 13; g.strokeStyle = ink; for (const r of [26, 52, 78]) { g.beginPath(); g.arc(-40, 40, r, -1.5, 0); g.stroke(); } } else if (i === 4) { g.lineWidth = 9; g.strokeStyle = ink; g.beginPath(); g.arc(0, 0, 74, 0, 7); g.stroke(); g.fillRect(-4, -54, 8, 58); g.fillRect(0, -4, 42, 8); }
    else { g.beginPath(); g.ellipse(0, -20, 78, 46, 0, Math.PI, 0); g.fill(); g.fillRect(-24, -22, 48, 88); }
    g.restore();
    g.fillStyle = ink; g.textAlign = 'left'; g.font = FONT(84, 800, 'italic'); g.save(); g.translate(28, 88); g.scale(Math.min(1.2, (w - 210) / g.measureText(a).width), 1); g.fillText(a, 0, 0); g.restore(); g.font = FONT(38, 600); g.fillText(b, 30, 158);
  }));
  STRIPS.forEach(([a, back, ink], i) => box(`strip${i}`, (w, h) => {
    g.fillStyle = back; g.fillRect(0, 0, w, h); g.fillStyle = ink; if (i % 4 === 1) { g.fillRect(0, 0, w, 5); g.fillRect(0, h - 5, w, 5); } if (i % 4 === 2) { g.beginPath(); g.arc(28, h / 2, 17, 0, 7); g.fill(); g.fillStyle = back; g.beginPath(); g.arc(28, h / 2, 8, 0, 7); g.fill(); g.fillStyle = ink; }
    const x = i % 4 === 2 ? 56 : 14; g.textAlign = 'left'; g.font = FONT(48, 800, i % 5 === 3 ? 'italic' : ''); g.save(); g.translate(x, h / 2 + 3); g.scale(Math.min(1.35, (w - x - 14) / g.measureText(a).width), 1); g.fillText(a, 0, 0); g.restore();
  }));
  for (let i = 0; i < MURAL_COUNT; i++) box(`mural${i}`, (w, h) => mural(g, i, w, h));
  for (let i = 0; i < 16; i++) box(`room${i}`, (w, h) => room(g, i, w, h));
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
