// The picture sheet of the fuel stations. Six houses, each with an invented fuel brand and an invented shop: their signs, pumps and
// prices; shelves, posters and machines they share; the road signs. Painted once with a canvas when a world first needs it.
import * as THREE from 'three';

const W = 2048, H = 2944;
const NAMES = ['Umikaze', 'Hoshimi', 'Akatsuki', 'Yamabiko', 'Kazemine'], HIGH = ['Kumoi', 'Mizukagami']; // the last two on the road over the summit
/** The houses, the first four in the order of their names: brand, shop and its second word, colours of the brand (field, letters, stripe) and of the shop. */
export const HOUSES = [
  { brand: 'SORANE', shop: 'YORU', word: '24', field: '#00a19a', ink: '#ffffff', stripe: '#7fe0d6', plate: '#f4f8f8', back: '#3b1f78', paper: '#fff3dc', hot: '#ff5a4a', sun: '#ffb03a', mark: 'moon', style: 'italic' },
  { brand: 'TENKA', shop: 'HOSHIYA', word: 'ALL NIGHT', field: '#14224f', ink: '#ffd873', stripe: '#c79a3a', plate: '#1a2a5e', back: '#101a3e', paper: '#e9e4d2', hot: '#ffd873', sun: '#c79a3a', mark: 'star', style: '' },
  { brand: 'HIBANA', shop: 'DINER AKA', word: 'SINCE 79', field: '#c8261c', ink: '#fff1d6', stripe: '#ffb43a', plate: '#fff1d6', back: '#c8261c', paper: '#fff1d6', hot: '#ffb43a', sun: '#1f8f8a', mark: 'spark', style: 'italic' },
  { brand: 'MORINO', shop: 'KINO CHAYA', word: 'TEA HOUSE', field: '#2f4a2a', ink: '#f2e7cc', stripe: '#a8642c', plate: '#efe4c8', back: '#26351f', paper: '#f2e7cc', hot: '#c0502c', sun: '#a8642c', mark: 'leaf', style: '' },
  { brand: 'KUMONE', shop: 'MINE GOYA', word: 'LODGE', field: '#26364f', ink: '#f4ead2', stripe: '#c98a3c', plate: '#efe4c8', back: '#3a2416', paper: '#f4ead2', hot: '#e0a04a', sun: '#d98a52', mark: 'peak', style: '' },
  { brand: 'MINAMO', shop: 'KOHAN CHAYA', word: 'BY THE LAKE', field: '#17504f', ink: '#f2ead0', stripe: '#c9a24a', plate: '#e9e2c6', back: '#123c40', paper: '#f2ead0', hot: '#d9b45a', sun: '#8fb0a0', mark: 'drop', style: '' },
];
/** Place of every picture on the sheet: x, y, width, height in px. Those of a house have its number before them. */
export const AT = { hotel: [0, 1240, 252, 80], spa: [512, 1240, 252, 80], 'summit/far': [1024, 1240, 188, 80], fridge: [0, 0, 1024, 176], goods: [1024, 0, 1024, 176], menu: [1724, 1324, 320, 200], tools: [1724, 1528, 320, 86] };
HOUSES.forEach((_, i) => {
  if (i > 3) { // below the rest
    const x = (i - 4) * 512, y = 2048 + (i - 4) * 68; AT[`${i}/fascia`] = [0, y, 2048, 64]; AT[`${i}/edge`] = [0, y + 136, 2048, 64]; AT[`${i}/shop`] = [x, 2324, 252, 252]; AT[`${i}/fuel`] = [x + 256, 2324, 252, 252]; AT[`${i}/prices`] = [x, 2582, 252, 252]; AT[`${i}/pump`] = [x + 256, 2582, 190, 336]; return;
  }
  AT[`${i}/fascia`] = [0, 180 + i * 68, 2048, 64]; AT[`${i}/edge`] = [0, 452 + i * 68, 2048, 64];
  AT[`${i}/shop`] = [i * 512, 726, 252, 252]; AT[`${i}/fuel`] = [i * 512 + 256, 726, 252, 252]; AT[`${i}/prices`] = [i * 512, 984, 252, 252]; AT[`${i}/pump`] = [i * 512 + 256, 984, 190, 336];
});
['posterA', 'posterB', 'posterC', 'posterD', 'posterE', 'posterF'].forEach((n, i) => { AT[n] = [i * 204, 1324, 200, 288]; });
['vendA', 'vendB', 'vendC'].forEach((n, i) => { AT[n] = [1228 + i * 164, 1324, 160, 288]; });
NAMES.forEach((n, i) => { AT[`${n}/far`] = [i * 409, 1618, 400, 169]; AT[`${n}/exit`] = [i * 409, 1834, 400, 169]; });
HIGH.forEach((n, i) => { AT[`${n}/far`] = [1032 + i * 409, 2324, 400, 169]; AT[`${n}/exit`] = [1032 + i * 409, 2500, 400, 169]; });

/** Corners of a picture for a quad from its lower left corner, a little inside so neighbours do not show. */
export function uvOf(name) {
  const [x, y, w, h] = AT[name], e = 1.5, u0 = (x + e) / W, u1 = (x + w - e) / W, v0 = 1 - (y + h - e) / H, v1 = 1 - (y + e) / H;
  return [u0, v0, u1, v0, u1, v1, u0, v1];
}

const FONT = (px, weight = 800, style = '') => `${style} ${weight} ${px}px "Barlow Condensed", "Arial Narrow", Arial, sans-serif`;

function paint(g) {
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const box = (name, fn) => { const [x, y, w, h] = AT[name]; g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x, y); fn(w, h); g.restore(); };
  const HUES = ['#d8452f', '#e8ab21', '#2f8f4a', '#2b62c4', '#ece8dc', '#7a3fa0', '#d86a90', '#3cb7c9', '#6b4528', '#b9c43a'], tone = () => HUES[Math.floor(rnd() * HUES.length)];
  const disc = (x, y, r, c) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }, rect = (c, x, y, w, h) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
  /** Text that is never wider than `wide`. */
  const text = (t, x, y, px, c, wide, { align = 'center', weight = 800, style = '', stretch = 1 } = {}) => { g.fillStyle = c; g.font = FONT(px, weight, style); g.textAlign = align; g.textBaseline = 'middle'; g.save(); g.translate(x, y); g.scale(Math.min(stretch, wide / g.measureText(t).width), 1); g.fillText(t, 0, 0); g.restore(); };
  /** The marks of the shops. */
  const mark = (kind, x, y, r, c, back) => {
    if (kind === 'moon') { disc(x, y, r, '#ffd766'); disc(x + r * 0.42, y - r * 0.22, r * 0.82, back); return; }
    g.fillStyle = c; g.beginPath();
    if (kind === 'star') for (let k = 0; k < 16; k++) { const q = k % 4 === 0 ? r * 1.25 : k % 2 ? r * 0.3 : r * 0.62, t = k / 16 * Math.PI * 2 - Math.PI / 2; g.lineTo(x + Math.cos(t) * q, y + Math.sin(t) * q); }
    else if (kind === 'spark') { g.moveTo(x + r * 0.25, y - r * 1.2); g.lineTo(x - r * 0.75, y + r * 0.2); g.lineTo(x - r * 0.05, y + r * 0.2); g.lineTo(x - r * 0.3, y + r * 1.2); g.lineTo(x + r * 0.8, y - r * 0.25); g.lineTo(x + r * 0.08, y - r * 0.25); }
    else if (kind === 'peak') { g.moveTo(x - r * 1.3, y + r); g.lineTo(x - r * 0.15, y - r * 1.05); g.lineTo(x + r * 0.4, y - r * 0.15); g.lineTo(x + r * 0.65, y - r * 0.5); g.lineTo(x + r * 1.35, y + r); }
    else if (kind === 'drop') { g.moveTo(x, y - r * 1.25); g.bezierCurveTo(x + r * 0.3, y - r * 0.6, x + r * 0.85, y - r * 0.05, x + r * 0.85, y + r * 0.35); g.arc(x, y + r * 0.35, r * 0.85, 0, Math.PI); g.bezierCurveTo(x - r * 0.85, y - r * 0.05, x - r * 0.3, y - r * 0.6, x, y - r * 1.25); }
    else { g.moveTo(x, y + r * 1.1); g.bezierCurveTo(x - r * 1.3, y + r * 0.2, x - r * 0.7, y - r, x, y - r * 1.25); g.bezierCurveTo(x + r * 0.7, y - r, x + r * 1.3, y + r * 0.2, x, y + r * 1.1); }
    g.fill(); if (kind === 'peak') { g.fillStyle = back; g.beginPath(); g.moveTo(x - r * 0.62, y - r * 0.2); g.lineTo(x - r * 0.3, y + r * 0.1); g.lineTo(x - r * 0.08, y - r * 0.18); g.lineTo(x + r * 0.16, y + r * 0.12); g.lineTo(x + r * 0.32, y - r * 0.12); g.lineTo(x + r * 0.2, y + r * 0.02); g.lineTo(x - r * 0.08, y - r * 0.34); g.lineTo(x - r * 0.3, y - r * 0.06); g.fill(); } if (kind === 'drop') { g.strokeStyle = back; g.lineWidth = r * 0.14; for (const k of [0.25, 0.6]) { g.beginPath(); g.moveTo(x - r * 0.6, y + r * k); g.quadraticCurveTo(x - r * 0.3, y + r * (k - 0.2), x, y + r * k); g.quadraticCurveTo(x + r * 0.3, y + r * (k + 0.2), x + r * 0.6, y + r * k); g.stroke(); } } if (kind === 'leaf') { g.strokeStyle = back; g.lineWidth = r * 0.12; g.beginPath(); g.moveTo(x, y + r); g.lineTo(x, y - r * 0.7); for (const k of [-0.3, 0.1, 0.5]) { g.moveTo(x - r * 0.5, y + (k - 0.3) * r); g.lineTo(x, y + k * r); g.lineTo(x + r * 0.5, y + (k - 0.3) * r); } g.stroke(); }
  };

  // Rows of bottles behind glass doors along the back wall.
  box('fridge', (w, h) => {
    rect('#e4edf2', 0, 0, w, h);
    for (let d = 0; d < 12; d++) {
      const x = d * w / 12, l = g.createLinearGradient(0, 0, 0, h); l.addColorStop(0, '#f8fcff'); l.addColorStop(1, '#b9cbd6'); g.fillStyle = l; g.fillRect(x + 3, 8, w / 12 - 6, h - 12);
      for (let r = 0; r < 5; r++) for (let k = 0, c = tone(); k < 11; k++) { if (k % 3 === 0) c = tone(); const bx = x + 7 + k * 6.6, by = 14 + r * 32; g.fillStyle = c; g.beginPath(); g.roundRect(bx, by + 6, 5.4, 20, 1.6); g.fill(); g.fillRect(bx + 1.6, by, 2.2, 7); rect('rgba(255,255,255,0.85)', bx, by + 12, 5.4, 6); rect('rgba(255,255,255,0.4)', bx + 0.8, by + 7, 1, 18); rect('rgba(0,0,0,0.25)', bx + 4.4, by + 7, 1, 18); }
      for (let r = 0; r < 5; r++) { rect('#8fa3ae', x + 3, 40 + r * 32, w / 12 - 6, 3); rect('#fff7c4', x + 8, 40.5 + r * 32, 9, 2.4); }
      rect('#3f4950', x, 4, 4, h); rect('#cfd8dd', x + w / 12 - 9, 60, 3, 60);
    }
    rect('#ffffff', 0, 0, w, 7);
  });
  box('goods', (w, h) => {
    rect('#a59c8c', 0, 0, w, h);
    for (let r = 0; r < 4; r++) {
      const y = 6 + r * 43; rect('rgba(0,0,0,0.35)', 0, y - 4, w, 9);
      for (let x = 4; x < w;) { const c = tone(), bw = 10 + rnd() * 16, bh = 20 + rnd() * 13, n = 2 + Math.floor(rnd() * 4), kind = rnd(); for (let k = 0; k < n && x < w; k++) { g.fillStyle = c; g.beginPath(); g.roundRect(x, y + 34 - bh, bw - 2, bh, kind < 0.4 ? 4 : 1); g.fill(); rect('rgba(255,255,255,0.7)', x + 2, y + 34 - bh * 0.72, bw - 6, bh * 0.2); disc(x + bw / 2 - 1, y + 34 - bh * 0.26, Math.min(4, bw * 0.24), tone()); rect('rgba(0,0,0,0.28)', x + bw - 4, y + 34 - bh, 2, bh); x += bw; } }
      rect('#e9e5da', 0, y + 34, w, 6); rect('rgba(0,0,0,0.3)', 0, y + 40, w, 2); for (let x = 6; x < w; x += 22) rect(rnd() < 0.2 ? '#ff5a4a' : '#fff9c8', x, y + 34, 14, 5);
    }
  });
  box('menu', (w, h) => { rect('#1b1714', 0, 0, w, h); for (let k = 0; k < 8; k++) { const x = 8 + (k % 4) * 78, y = 8 + Math.floor(k / 4) * 96; rect('#f3e6cc', x, y, 72, 62); disc(x + 36, y + 32, 24, ['#a8431f', '#d99a3a', '#6b3a1c', '#c9b27a'][k % 4]); disc(x + 30, y + 26, 9, '#fff3cf'); disc(x + 44, y + 38, 6, '#3f8a3a'); rect('#f3e6cc', x, y + 68, 46, 6); rect('#ffb43a', x + 50, y + 68, 22, 8); } });
  box('tools', (w, h) => { rect('#59636a', 0, 0, w, h); for (let y = 6; y < h; y += 9) for (let x = 5; x < w; x += 9) disc(x, y, 1.2, '#30383d'); for (let k = 0; k < 13; k++) { const x = 14 + k * 24, t = 26 + rnd() * 34; rect(['#d8d8d4', '#c8261c', '#e8ab21', '#2b62c4'][k % 4], x, 12, 5 + (k % 3) * 2, t); if (k % 2) disc(x + 3, 12, 7, '#d8d8d4'); } });

  HOUSES.forEach((o, i) => {
    box(`${i}/fascia`, (w, h) => {
      rect(o.paper, 0, 0, w, h); rect(o.sun, 0, 34, w, 6); rect(o.hot, 0, 40, w, 9); rect(o.back, 0, 49, w, 15); const l = g.createLinearGradient(0, 0, 0, h); l.addColorStop(0, 'rgba(255,255,255,0.25)'); l.addColorStop(0.5, 'rgba(255,255,255,0)'); l.addColorStop(1, 'rgba(0,0,0,0.18)'); g.fillStyle = l; g.fillRect(0, 0, w, h);
      rect(o.back, w * 0.34, 0, w * 0.32, h); mark(o.mark, w * 0.375, h / 2, 21, o.hot, o.back); text(o.shop, w * 0.4, h / 2 + 4, 58, o.paper, w * 0.15, { align: 'left', stretch: 1.55, style: i === 2 ? 'italic' : '' }); text(o.word, w * 0.645, h / 2 + 4, i ? 34 : 58, o.hot, w * 0.075, { align: 'right', stretch: 1.55 });
    });
    box(`${i}/edge`, (w, h) => { rect(o.plate, 0, 0, w, h); rect(o.field, 0, 40, w, 24); rect(o.stripe, 0, 35, w, 5); for (const x of [0.16, 0.84]) { rect(o.field, w * x - 210, 0, 420, h); text(o.brand, w * x + 22, h / 2 + 3, 56, o.ink, 300, { style: o.style, stretch: 1.5 }); mark(i === 0 ? 'leaf' : o.mark, w * x - 172, h / 2, 19, o.ink, o.field); } });
    box(`${i}/shop`, (w, h) => { rect(o.back, 0, 0, w, h); mark(o.mark, w / 2, 76, 46, o.hot, o.back); const [a, b] = o.shop.split(' '); text(b ?? a, w / 2, b ? 178 : 166, b ? 66 : 82, o.paper, w - 24, { stretch: 1.25 }); if (b) text(a, w / 2, 138, 34, o.sun === '#1f8f8a' ? '#ffb43a' : o.sun, w - 40, { stretch: 1.2 }); rect(o.hot, 0, 210, w, 42); text('OPEN 24 H', w / 2, 233, 38, o.back, w - 30, { weight: 700 }); });
    box(`${i}/fuel`, (w, h) => { const l = g.createRadialGradient(w / 2, 96, 10, w / 2, 96, 190); l.addColorStop(0, o.stripe); l.addColorStop(0.35, o.field); l.addColorStop(1, o.field); g.fillStyle = l; g.fillRect(0, 0, w, h); disc(w / 2, 100, 66, o.ink); mark(i === 0 ? 'leaf' : o.mark, w / 2, 100, 42, o.field, o.ink); text(o.brand, w / 2, 212, 70, o.ink, w - 22, { style: o.style, stretch: 1.1 }); });
    box(`${i}/prices`, (w, h) => { rect('#0b0e10', 0, 0, w, h); rect(o.field, 0, 0, 8, h); [['REGULAR', '162', '#ff4b32'], ['PREMIUM', '173', '#ffc531'], ['DIESEL', '141', '#46e07a']].forEach(([t, p, c], k) => { const y = 44 + k * 82; text(t, 18, y, 32, '#e9eef0', 110, { align: 'left', weight: 700 }); text('888', w - 10, y + 4, 80, '#1b2124', 120, { align: 'right' }); text(p, w - 10, y + 4, 80, c, 120, { align: 'right' }); if (k) rect('#262d31', 12, y - 42, w - 20, 2); }); });
    // Face of a pump: head with the brand, screen, keypad and card slot, three grades.
    box(`${i}/pump`, (w, h) => {
      const l = g.createLinearGradient(0, 0, w, 0); l.addColorStop(0, '#c9cfd0'); l.addColorStop(0.2, '#f3f6f6'); l.addColorStop(1, '#d5dbdc'); g.fillStyle = l; g.fillRect(0, 0, w, h); rect(o.field, 0, 0, w, 50); rect(o.stripe, 0, 50, w, 5); text(o.brand, w / 2, 27, 40, o.ink, w - 20, { style: o.style, stretch: 1.2 });
      rect('#20282c', 12, 66, w - 24, 92); rect('#071013', 17, 71, w - 34, 82); [['TOTAL', '3 240', '#9dffc4'], ['LITRE', '20.00', '#9dffc4'], ['YEN / L', '162', '#ffd873']].forEach(([a, b, c], k) => { text(a, 24, 86 + k * 27, 17, '#7f959c', 60, { align: 'left', weight: 700 }); text(b, w - 24, 86 + k * 27, 28, c, 90, { align: 'right', weight: 700 }); });
      rect('#aeb6b8', 12, 168, 76, 62); for (let k = 0; k < 12; k++) rect('#3a4448', 19 + (k % 3) * 22, 174 + Math.floor(k / 3) * 13.5, 17, 9); rect('#20282c', 100, 168, 78, 26); rect('#46e07a', 106, 178, 40, 3); rect('#ffc531', 100, 202, 78, 28); text('CARD', 139, 217, 20, '#111', 60, { weight: 700 });
      ['#d8362a', '#e8ab21', '#2fa84f'].forEach((c, k) => { g.fillStyle = c; g.beginPath(); g.roundRect(12 + k * 58, 242, 50, 30, 5); g.fill(); text(['92', '98', 'D'][k], 37 + k * 58, 258, 26, '#fff', 44); rect('#14181a', 20 + k * 58, 278, 34, 50); rect('#2b3236', 24 + k * 58, 282, 26, 8); }); rect('rgba(0,0,0,0.18)', 0, h - 6, w, 6);
    });
  });
  [['vendA', '#c4281f', '#f3b9b0'], ['vendB', '#e9ecee', '#2c7be8'], ['vendC', '#1c4c9e', '#a9d0ff']].forEach(([name, c, d]) => box(name, (w, h) => {
    const l = g.createLinearGradient(0, 0, 0, h); l.addColorStop(0, c); l.addColorStop(1, name === 'vendB' ? '#b9c0c4' : '#1a0d14'); g.fillStyle = l; g.fillRect(0, 0, w, h); rect('#0d1114', 8, 12, w - 16, 150); const b = g.createLinearGradient(0, 12, 0, 160); b.addColorStop(0, '#ffffff'); b.addColorStop(1, '#cfe2ee'); g.fillStyle = b; g.fillRect(11, 15, w - 22, 144);
    for (let r = 0; r < 3; r++) for (let k = 0; k < 9; k++) { const x = 16 + k * 14.4, y = 21 + r * 47; g.fillStyle = tone(); g.beginPath(); g.roundRect(x, y, 10, 30, 3); g.fill(); rect('rgba(255,255,255,0.7)', x, y + 10, 10, 8); rect('rgba(255,255,255,0.45)', x + 2, y + 2, 1.6, 26); rect(r === 2 ? '#e83a2c' : '#2c7be8', x, y + 34, 10, 6); }
    text(['DRINKS', 'COFFEE', 'WATER'][['vendA', 'vendB', 'vendC'].indexOf(name)], 14, 181, 26, name === 'vendB' ? d : '#fff', 84, { align: 'left' }); rect('#c3ccd1', w - 48, 170, 34, 50); rect('#0d1114', w - 44, 174, 26, 12); rect('#4dff9a', w - 41, 177, 14, 5); rect('#20262b', w - 34, 194, 5, 14); rect('#15191c', 14, 234, w - 28, 40); rect('rgba(255,255,255,0.16)', 18, 238, w - 36, 8);
  }));
  const poster = (name, top, bottom, t, sub, art) => box(name, (w, h) => { const l = g.createLinearGradient(0, 0, 0, h); l.addColorStop(0, top); l.addColorStop(1, bottom); g.fillStyle = l; g.fillRect(0, 0, w, h); art(w, h); text(t, w / 2, 40, 62, '#fff', w - 24, { stretch: 1.2 }); rect('rgba(0,0,0,0.35)', 0, h - 40, w, 40); text(sub, w / 2, h - 19, 28, '#fff', w - 24, { weight: 700 }); });
  const oval = (x, y, a, b, c) => { g.fillStyle = c; g.beginPath(); g.ellipse(x, y, a, b, 0, 0, 7); g.fill(); };
  poster('posterA', '#5a2a16', '#d99a4a', 'FRESH', 'hot coffee 120', () => { g.fillStyle = '#f7f1e6'; g.beginPath(); g.moveTo(52, 128); g.lineTo(148, 128); g.lineTo(134, 236); g.lineTo(66, 236); g.fill(); rect('#7a3a1c', 60, 156, 80, 40); disc(100, 176, 14, '#f7f1e6'); oval(100, 128, 48, 11, '#3a1c0f'); oval(94, 126, 30, 5, '#8a5a34'); g.strokeStyle = 'rgba(255,255,255,0.55)'; g.lineWidth = 6; for (const x of [80, 100, 120]) { g.beginPath(); g.moveTo(x, 112); g.bezierCurveTo(x - 14, 98, x + 14, 88, x, 72); g.stroke(); } });
  poster('posterB', '#1d8fc4', '#bdeaf5', 'SOFT', 'milk ice 150', () => { g.fillStyle = '#d9973f'; g.beginPath(); g.moveTo(70, 176); g.lineTo(130, 176); g.lineTo(100, 246); g.fill(); g.strokeStyle = '#a8662a'; g.lineWidth = 3; for (let k = 0; k < 4; k++) { g.beginPath(); g.moveTo(74 + k * 16, 178); g.lineTo(92 + k * 6, 222); g.stroke(); } for (const [y, r] of [[168, 40], [142, 33], [118, 24], [98, 14]]) { oval(100, y, r, r * 0.52, '#fffaf0'); oval(100 + r * 0.25, y + r * 0.18, r * 0.7, r * 0.24, '#e6dcc8'); } });
  poster('posterC', '#8a1a12', '#f0a030', 'RAMEN', 'rich and hot 390', () => { oval(100, 150, 78, 26, '#fff6e0'); oval(100, 150, 68, 20, '#c9682a'); g.strokeStyle = '#ffe3a0'; g.lineWidth = 4; for (let k = 0; k < 7; k++) { g.beginPath(); g.ellipse(80 + k * 6, 152, 30 - k * 2, 9, 0.2 * k, 0, 3.4); g.stroke(); } oval(130, 144, 17, 12, '#fff'); disc(130, 144, 7, '#ff9a1f'); oval(66, 142, 18, 9, '#7a3420'); rect('#1d3a22', 92, 116, 26, 26); g.fillStyle = '#c8261c'; g.beginPath(); g.moveTo(22, 152); g.bezierCurveTo(30, 230, 62, 238, 100, 238); g.bezierCurveTo(138, 238, 170, 230, 178, 152); g.ellipse(100, 150, 78, 26, 0, 0, Math.PI); g.fill(); rect('#ffe3a0', 36, 186, 128, 8); });
  poster('posterD', '#2f6a3a', '#d5e6a8', 'ONIGIRI', 'two for 200', () => { for (const [x, y] of [[74, 170], [128, 190]]) { g.fillStyle = '#fffdf6'; g.beginPath(); g.moveTo(x, y - 62); g.quadraticCurveTo(x + 22, y - 52, x + 50, y + 18); g.quadraticCurveTo(x + 50, y + 38, x + 30, y + 38); g.lineTo(x - 30, y + 38); g.quadraticCurveTo(x - 50, y + 38, x - 50, y + 18); g.quadraticCurveTo(x - 22, y - 52, x, y - 62); g.fill(); rect('#16241a', x - 17, y - 2, 34, 40); } });
  poster('posterE', '#120c2e', '#c02a6a', 'NIGHT', 'drift meet, saturday', () => { disc(142, 104, 26, '#ffe9a8'); g.fillStyle = '#0a0812'; g.fillRect(0, 216, 200, 40); g.fillStyle = '#ffffff'; g.beginPath(); g.moveTo(22, 214); g.lineTo(28, 186); g.lineTo(66, 178); g.lineTo(92, 154); g.lineTo(142, 154); g.lineTo(164, 180); g.lineTo(182, 188); g.lineTo(182, 214); g.fill(); g.fillStyle = '#1a1430'; g.beginPath(); g.moveTo(76, 178); g.lineTo(96, 160); g.lineTo(138, 160); g.lineTo(152, 178); g.fill(); disc(56, 214, 17, '#0a0812'); disc(148, 214, 17, '#0a0812'); disc(56, 214, 8, '#ffb43a'); disc(148, 214, 8, '#ffb43a'); for (let k = 0; k < 7; k++) disc(16 - k * 2, 210 - k * 9, 12 + k * 3, 'rgba(255,255,255,0.16)'); });
  poster('posterF', '#0c4a7a', '#9ae0f0', 'WASH', 'shine in 5 minutes', () => { g.fillStyle = '#f4b321'; g.beginPath(); g.roundRect(34, 158, 132, 50, 16); g.fill(); g.beginPath(); g.roundRect(58, 128, 84, 44, 16); g.fill(); rect('#123a5a', 66, 138, 30, 24); rect('#123a5a', 104, 138, 30, 24); disc(64, 208, 16, '#15181c'); disc(136, 208, 16, '#15181c'); for (let k = 0; k < 22; k++) disc(22 + (k * 47) % 160, 88 + (k * 31) % 130, 5 + (k * 7) % 11, 'rgba(255,255,255,0.6)'); });

  box('hotel', (w, h) => { rect('#171310', 0, 0, w, h); text('KAZEMINE', w / 2, 30, 46, '#ffe7bd', w - 20, { stretch: 1.3 }); rect('#c98a3c', 24, 54, 60, 2); rect('#c98a3c', w - 84, 54, 60, 2); text('HOTEL', w / 2, 63, 24, '#ffcf87', 80, { stretch: 1.2 }); });
  box('spa', (w, h) => { rect('#2b1d12', 0, 0, w, h); g.strokeStyle = '#ffcf87'; g.lineWidth = 4; for (const x of [30, 44, 58]) { g.beginPath(); g.moveTo(x, 18); g.bezierCurveTo(x + 9, 28, x - 9, 34, x, 46); g.stroke(); } g.beginPath(); g.ellipse(44, 56, 28, 9, 0, 0, Math.PI); g.stroke(); text('OPEN AIR BATH', 88, 30, 27, '#ffe7bd', 154, { align: 'left' }); text('6 F   RESTAURANT 1 F', 88, 57, 19, '#ffcf87', 154, { align: 'left' }); });
  box('summit/far', (wide) => { // a brown board: something to look at
    const w = 500, h = 211; g.scale(wide / w, wide / w); rect('#6a3a1c', 0, 0, w, h); g.strokeStyle = '#f6efe4'; g.lineWidth = 6; g.strokeRect(9, 9, w - 18, h - 18); text('Summit', 30, 62, 78, '#f6efe4', 300, { align: 'left', weight: 700 }); text('view point  200 m', 30, 150, 58, '#f6efe4', 440, { align: 'left', weight: 600 });
    g.fillStyle = '#f6efe4'; g.beginPath(); g.moveTo(330, 104); g.lineTo(390, 26); g.lineTo(414, 58); g.lineTo(430, 42); g.lineTo(472, 104); g.fill(); });

  // Road signs: green boards with white rims.
  for (const name of [...NAMES, ...HIGH]) for (const kind of ['far', 'exit']) box(`${name}/${kind}`, (wide) => {
    const w = 500, h = 211; g.scale(wide / w, wide / w); // five names side by side
    const high = HIGH.includes(name); rect(high ? '#5a3218' : '#0a6b45', 0, 0, w, h); // timber brown in the mountains
    g.strokeStyle = '#eef7f0'; g.lineWidth = 6; g.strokeRect(9, 9, w - 18, h - 18); text(name, 30, 62, 78, '#eef7f0', 400, { align: 'left', weight: 700 });
    const at = (i) => 30 + i * 84; for (let i = 0; i < 3; i++) rect('#1757b5', at(i), 112, 72, 72); // pump, cup, P
    rect('#fff', at(0) + 16, 126, 28, 46); rect('#1757b5', at(0) + 21, 131, 18, 14); g.strokeStyle = '#fff'; g.lineWidth = 5; g.beginPath(); g.moveTo(at(0) + 44, 134); g.lineTo(at(0) + 55, 142); g.lineTo(at(0) + 55, 164); g.lineTo(at(0) + 46, 164); g.stroke();
    rect('#fff', at(1) + 16, 134, 30, 30); g.strokeRect(at(1) + 44, 140, 12, 14); rect('#fff', at(1) + 12, 168, 40, 5); text('P', at(2) + 36, 151, 64, '#fff', 60);
    if (name === 'Kazemine') { rect('#1757b5', at(3), 112, 72, 72); rect('#fff', at(3) + 10, 126, 6, 46); rect('#fff', at(3) + 10, 152, 52, 9); rect('#fff', at(3) + 56, 146, 6, 26); rect('#fff', at(3) + 32, 140, 28, 14); disc(at(3) + 24, 145, 6, '#fff'); } // a bed
    if (kind === 'far') text(high ? '250 m' : '400 m', w - 28, name === 'Kazemine' ? 66 : 150, 74, '#eef7f0', name === 'Kazemine' ? 130 : 200, { align: 'right', weight: 700 });
    else { g.fillStyle = '#eef7f0'; g.save(); g.translate(w - 92, 148); g.rotate(name === 'Kazemine' ? 0.75 : -0.75); // the only one on the right
      g.beginPath(); g.moveTo(0, -46); g.lineTo(36, -4); g.lineTo(12, -8); g.lineTo(12, 46); g.lineTo(-12, 46); g.lineTo(-12, -8); g.lineTo(-36, -4); g.fill(); g.restore(); }
  });
}

/** A new sheet; the caller frees it. */
export function stationSheet() {
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  paint(c.getContext('2d'));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
