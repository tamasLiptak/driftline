// Pictures for roadworks and accidents: warning boards, words on the vehicles, stripes, cloth. One sheet. Invented firms and signs.
import * as THREE from 'three';

const W = 1640, H = 1024, FONT = (px, w = 800) => `${w} ${px}px "Barlow Condensed", "Arial Narrow", Arial, sans-serif`, JP = (px) => `800 ${px}px "Yu Gothic", "Meiryo", "Noto Sans JP", sans-serif`;
/** x, y, w, h in px. */
export const AT = {
  work500: [0, 0, 200, 300], work300: [204, 0, 200, 300], accident: [408, 0, 200, 300], limit: [612, 0, 200, 300], flagman: [816, 0, 200, 300],
  closedRight1: [0, 304, 200, 300], closedLeft1: [204, 304, 200, 300], closedRight2: [408, 304, 200, 300], closedLeft2: [612, 304, 200, 300],
  closedRightN: [1024, 0, 200, 300], closedLeftN: [1228, 0, 200, 300], limit40: [1432, 0, 200, 300], // N: a road of three lanes, one closed
  stripes: [816, 304, 200, 144], keep: [816, 452, 200, 70], safety: [816, 526, 200, 74], patrol: [0, 608, 300, 80], rescue: [304, 608, 300, 80], tow: [608, 608, 400, 80], roads: [0, 692, 400, 80], wash: [404, 692, 300, 80], checker: [708, 692, 300, 80],
  windows: [0, 776, 300, 120], grille: [304, 776, 240, 120], plate: [548, 776, 160, 80], dials: [712, 776, 200, 120],
};
export const uvAt = (name) => { const [x, y, w, h] = AT[name], u0 = (x + 2) / W, u1 = (x + w - 2) / W, v0 = 1 - (y + h - 2) / H, v1 = 1 - (y + 2) / H; return [u0, v0, u1, v0, u1, v1, u0, v1]; };

const YELLOW = '#f4b400', INK = '#111214', WHITE = '#f2f2ec', BLUE = '#1b3f9c', RED = '#c4181c';

export function workSheet() {
  const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'); g.fillStyle = '#1c1d1f'; g.fillRect(0, 0, W, H); g.textAlign = 'center'; g.textBaseline = 'middle';
  const on = (name, fn) => { const [x, y, w, h] = AT[name]; g.save(); g.translate(x, y); g.beginPath(); g.rect(0, 0, w, h); g.clip(); fn(w, h); g.restore(); };
  const word = (t, x, y, px, wide, color, font = FONT) => { g.fillStyle = color; g.font = font(px); const k = Math.min(1, wide / g.measureText(t).width); g.save(); g.translate(x, y); g.scale(k, 1); g.fillText(t, 0, 0); g.restore(); };
  const frame = (w, h, fill, edge) => { g.fillStyle = edge; g.fillRect(0, 0, w, h); g.fillStyle = fill; g.beginPath(); g.roundRect(7, 7, w - 14, h - 14, 10); g.fill(); };
  /** Somebody who digs, as on every such sign, drawn by hand here. */
  const digger = (x, y, k, color) => {
    g.save(); g.translate(x, y); g.scale(k, k); g.strokeStyle = g.fillStyle = color; g.lineCap = g.lineJoin = 'round'; g.beginPath(); g.arc(4, -42, 9, 0, 7); g.fill();
    g.lineWidth = 15; g.beginPath(); g.moveTo(-1, -26); g.lineTo(-14, 0); g.stroke(); g.lineWidth = 10; g.beginPath(); g.moveTo(-14, 0); g.lineTo(-2, 16); g.lineTo(-10, 40); g.moveTo(-14, 0); g.lineTo(-24, 18); g.lineTo(-34, 38); g.stroke();
    g.lineWidth = 7; g.beginPath(); g.moveTo(0, -24); g.lineTo(18, -8); g.stroke(); g.lineWidth = 4; g.beginPath(); g.moveTo(4, -22); g.lineTo(38, 26); g.stroke(); g.beginPath(); g.moveTo(22, 40); g.quadraticCurveTo(44, 12, 62, 40); g.fill(); g.restore();
  };
  const diamond = (w, y, r, fill) => { g.save(); g.translate(w / 2, y); g.rotate(Math.PI / 4); g.fillStyle = INK; g.beginPath(); g.roundRect(-r, -r, 2 * r, 2 * r, 10); g.fill(); g.fillStyle = fill; g.beginPath(); g.roundRect(-r + 6, -r + 6, 2 * r - 12, 2 * r - 12, 7); g.fill(); g.restore(); };
  for (const d of [500, 300]) on(`work${d}`, (w, h) => { frame(w, h, WHITE, INK); diamond(w, 92, 56, YELLOW); digger(w / 2 - 6, 94, 0.95, INK); word('工事中', w / 2, 200, 50, 170, INK, JP); word(`${d} m`, w / 2, 258, 60, 170, RED); });
  on('accident', (w, h) => {
    frame(w, h, RED, WHITE); g.fillStyle = WHITE; g.beginPath(); g.moveTo(w / 2, 22); g.lineTo(w - 24, 156); g.lineTo(24, 156); g.closePath(); g.fill(); g.fillStyle = RED; g.fillRect(w / 2 - 8, 66, 16, 50); g.beginPath(); g.arc(w / 2, 134, 9, 0, 7); g.fill();
    word('事故', w / 2, 200, 54, 160, WHITE, JP); word('ACCIDENT', w / 2, 258, 52, 170, WHITE);
  });
  for (const [name, v] of [['limit', '60'], ['limit40', '40']]) on(name, (w, h) => { frame(w, h, WHITE, INK); g.fillStyle = RED; g.beginPath(); g.arc(w / 2, 110, 86, 0, 7); g.fill(); g.fillStyle = WHITE; g.beginPath(); g.arc(w / 2, 110, 64, 0, 7); g.fill(); word(v, w / 2, 116, 100, 104, BLUE); word('徐行', w / 2, 218, 44, 160, INK, JP); word('SLOW', w / 2, 264, 46, 160, INK); });
  // Someone with a helmet and a light staff, painted on a board.
  on('flagman', (w, h) => {
    g.fillStyle = '#2c6db3'; g.fillRect(0, 0, w, h); g.fillStyle = WHITE; g.beginPath(); g.arc(w / 2, 62, 40, Math.PI, 0); g.fill(); g.fillRect(w / 2 - 48, 58, 96, 10); g.fillStyle = '#e3b58c'; g.beginPath(); g.arc(w / 2, 84, 31, 0, Math.PI); g.fill(); g.fillRect(w / 2 - 31, 68, 62, 18);
    g.fillStyle = INK; g.beginPath(); g.arc(w / 2 - 12, 84, 4, 0, 7); g.arc(w / 2 + 12, 84, 4, 0, 7); g.fill(); g.strokeStyle = INK; g.lineWidth = 4; g.beginPath(); g.arc(w / 2, 92, 11, 0.3, 2.8); g.stroke();
    g.fillStyle = '#16264a'; g.beginPath(); g.roundRect(38, 120, 124, 190, 22); g.fill(); g.strokeStyle = '#d9f03c'; g.lineWidth = 13; g.beginPath(); g.moveTo(62, 122); g.lineTo(100, 200); g.lineTo(138, 122); g.moveTo(38, 206); g.lineTo(162, 206); g.stroke();
    g.strokeStyle = '#16264a'; g.lineWidth = 26; g.lineCap = 'round'; g.beginPath(); g.moveTo(150, 142); g.lineTo(178, 104); g.stroke(); g.strokeStyle = '#ff3a22'; g.lineWidth = 12; g.beginPath(); g.moveTo(180, 96); g.lineTo(186, 20); g.stroke();
  });
  for (const [name, dir, n, all = 4] of [['closedRight1', 1, 1], ['closedLeft1', -1, 1], ['closedRight2', 1, 2], ['closedLeft2', -1, 2], ['closedRightN', 1, 1, 3], ['closedLeftN', -1, 1, 3]]) on(name, (w, h) => {
    frame(w, h, YELLOW, INK); const lane = 40, x0 = w / 2 - lane * all / 2; g.strokeStyle = INK; g.fillStyle = INK; g.fillRect(x0 - 5, 30, 6, 170); g.fillRect(x0 + lane * all, 30, 6, 170); g.setLineDash([16, 12]); g.lineWidth = 4;
    for (let i = 1; i < all; i++) { g.beginPath(); g.moveTo(x0 + lane * i, 30); g.lineTo(x0 + lane * i, 200); g.stroke(); } g.setLineDash([]);
    for (let i = 0; i < all; i++) { const x = x0 + lane * (i + 0.5), shut = dir > 0 ? i < n : i > all - 1 - n; g.lineWidth = 9; if (shut) { g.strokeStyle = RED; g.beginPath(); g.moveTo(x, 196); g.lineTo(x, 112); g.stroke(); g.fillStyle = RED; g.fillRect(x - 16, 92, 32, 14); } else { g.strokeStyle = g.fillStyle = INK; g.beginPath(); g.moveTo(x, 196); g.lineTo(x, 68); g.stroke(); g.beginPath(); g.moveTo(x, 38); g.lineTo(x + 15, 72); g.lineTo(x - 15, 72); g.fill(); } }
    word(dir > 0 ? '右へ' : '左へ', w / 2, 228, 40, 150, INK, JP); word(dir > 0 ? 'KEEP RIGHT' : 'KEEP LEFT', w / 2, 268, 38, 176, INK);
  });
  on('stripes', (w, h) => { g.fillStyle = YELLOW; g.fillRect(0, 0, w, h); g.fillStyle = INK; for (let x = -h; x < w + h; x += 50) { g.beginPath(); g.moveTo(x, h); g.lineTo(x + 25, h); g.lineTo(x + 25 + h, 0); g.lineTo(x + h, 0); g.fill(); } });
  on('keep', (w, h) => { g.fillStyle = '#16264a'; g.fillRect(0, 0, w, h); word('作業中', w / 2, h / 2, 48, 180, WHITE, JP); });
  on('safety', (w, h) => { g.fillStyle = WHITE; g.fillRect(0, 0, w, h); g.fillStyle = '#0c7a3e'; g.fillRect(w / 2 - 8, 8, 16, 26); g.fillRect(w / 2 - 13, 13, 26, 16); word('安全第一', w / 2, 53, 32, 180, '#0c7a3e', JP); });
  on('patrol', (w, h) => { g.fillStyle = '#0d0e11'; g.fillRect(0, 0, w, h); word('HIGHWAY PATROL', w / 2, h / 2 + 4, 58, 284, WHITE); });
  on('rescue', (w, h) => { g.fillStyle = RED; g.fillRect(0, 0, w, h); word('RESCUE 救急', w / 2, h / 2 + 4, 54, 284, WHITE); });
  on('tow', (w, h) => { g.fillStyle = WHITE; g.fillRect(0, 0, w, h); g.fillStyle = '#e4571b'; g.fillRect(0, h - 14, w, 14); word('KAMOME ROAD HELP', w / 2, h / 2 - 2, 60, 376, '#16264a'); });
  on('roads', (w, h) => { g.fillStyle = '#e7e6df'; g.fillRect(0, 0, w, h); g.fillStyle = '#1a7f52'; g.fillRect(0, h - 12, w, 12); word('HINODE ROADWORKS', w / 2, h / 2 - 2, 60, 376, '#1a7f52'); });
  on('wash', (w, h) => { g.fillStyle = '#2f86b8'; g.fillRect(0, 0, w, h); word('TUNNEL CARE', w / 2, h / 2 + 4, 60, 280, WHITE); });
  on('checker', (w, h) => { for (let i = 0; i < 15; i++) for (let j = 0; j < 4; j++) { g.fillStyle = (i + j) % 2 ? WHITE : RED; g.fillRect(i * 20, j * 20, 20, 20); } });
  on('windows', (w, h) => { g.fillStyle = '#0a0d10'; g.fillRect(0, 0, w, h); const l = g.createLinearGradient(0, 0, w, h); l.addColorStop(0.1, 'rgba(150,170,185,0)'); l.addColorStop(0.35, 'rgba(150,170,185,.28)'); l.addColorStop(0.42, 'rgba(150,170,185,.05)'); l.addColorStop(0.6, 'rgba(150,170,185,.18)'); l.addColorStop(0.75, 'rgba(150,170,185,0)'); g.fillStyle = l; g.fillRect(0, 0, w, h); });
  on('grille', (w, h) => { g.fillStyle = '#16181a'; g.fillRect(0, 0, w, h); g.fillStyle = '#44484c'; for (let y = 10; y < h - 6; y += 18) g.fillRect(8, y, w - 16, 7); });
  on('plate', (w, h) => { g.fillStyle = '#0c7a3e'; g.fillRect(0, 0, w, h); word('50-27', w / 2, h / 2 + 6, 60, 144, WHITE); });
  on('dials', (w, h) => { g.fillStyle = '#24272a'; g.fillRect(0, 0, w, h); for (let i = 0; i < 4; i++) { g.fillStyle = WHITE; g.beginPath(); g.arc(28 + i * 48, 42, 17, 0, 7); g.fill(); g.strokeStyle = RED; g.lineWidth = 3; g.beginPath(); g.moveTo(28 + i * 48, 42); g.lineTo(36 + i * 48, 30); g.stroke(); g.fillStyle = [RED, '#1a9f52', YELLOW, WHITE][i]; g.fillRect(20 + i * 48, 78, 16, 16); } });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
