// Paint atlas (colour, stripes, panel gaps) and the small textures for lamps, grilles and plates.
import * as THREE from 'three';
import { ATLAS } from './shell.js';

function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 16;
  return t;
}

/** Full-colour paint map for one car. Flank on top (arc length × height), plan view below (z × |x|). */
export function paintTexture(body, id, color) {
  const d = body.d, L = body.outline.length;
  return canvasTexture(ATLAS.w, ATLAS.h, (g) => {
    const px = (s) => s / L * ATLAS.w, py = (y) => (ATLAS.yMax - y) / (ATLAS.yMax - ATLAS.yMin) * ATLAS.split;
    const tx = (z) => (body.zMax - z) / (body.zMax - body.zMin) * ATLAS.w, ty = (x) => ATLAS.split + 2 + x / ATLAS.xMax * (ATLAS.h - ATLAS.split - 4);
    const side = (z) => px(body.outline.sAtZ(z));
    g.fillStyle = color;
    g.fillRect(0, 0, ATLAS.w, ATLAS.h);
    g.lineJoin = g.lineCap = 'round';
    /** Panel gap: dark groove with a lit lower edge. */
    const gap = (pts, width = 3.4) => {
      const path = (o) => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x + o, y + o) : g.moveTo(x + o, y + o))); g.stroke(); };
      g.lineWidth = width * 0.6; g.strokeStyle = 'rgba(255,255,255,0.30)'; path(width * 0.62);
      g.lineWidth = width; g.strokeStyle = 'rgba(6,6,8,0.92)'; path(0);
    };
    const line = (pts, width, style) => { g.lineWidth = width; g.strokeStyle = style; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); };
    const arch = d.arch, sF = d.axle - arch, sR = -d.axle + arch;

    if (id === 'kaido86') {
      const black = '#101113';
      // Two-tone: everything below the waist line is black, bumpers keep a body-coloured cap.
      g.fillStyle = black;
      g.fillRect(0, py(0.555), ATLAS.w, ATLAS.split - py(0.555));
      line([[0, py(0.565)], [ATLAS.w, py(0.565)]], 3, 'rgba(0,0,0,0.55)');
      g.fillStyle = color;
      g.fillRect(0, py(0.475), px(0.93), py(0.36) - py(0.475));
      g.fillRect(ATLAS.w - px(0.95), py(0.48), px(0.95), py(0.36) - py(0.48));
      // Pinstripe above the waist line.
      g.fillStyle = '#b3261e';
      g.fillRect(side(d.axle + arch + 0.02), py(0.592), side(-d.axle - arch - 0.02) - side(d.axle + arch + 0.02), 5);
      // Door, wing and bumper gaps.
      gap([[side(0.71), py(0.86)], [side(0.73), py(0.5)], [side(0.70), py(0.24)], [side(-0.42), py(0.24)], [side(-0.52), py(0.4)], [side(-0.54), py(0.88)]]);
      gap([[px(0), py(0.508)], [side(d.axle + arch), py(0.508)]], 4);
      gap([[ATLAS.w, py(0.54)], [side(-d.axle - arch), py(0.54)]], 4);
      gap([[side(-1.28), py(0.72)], [side(-1.28), py(0.79)], [side(-1.39), py(0.79)], [side(-1.39), py(0.72)], [side(-1.28), py(0.72)]], 2.4);
      // Plan view: bonnet, cowl and hatch.
      gap([[tx(1.99), ty(0)], [tx(1.97), ty(0.6)], [tx(1.9), ty(0.665)], [tx(0.86), ty(0.715)], [tx(0.83), ty(0.68)], [tx(0.87), ty(0)]]);
      g.fillStyle = black;
      g.fillRect(tx(0.85), ty(0), tx(0.74) - tx(0.85), ty(0.66) - ty(0));
      gap([[tx(-2.06), ty(0)], [tx(-2.05), ty(0.62)], [tx(-1.98), ty(0.68)], [tx(-1.5), ty(0.74)]]);
      // Bonnet vents.
      for (let k = 0; k < 4; k++) line([[tx(1.2 + k * 0.035), ty(0.44)], [tx(1.2 + k * 0.035), ty(0.58)]], 7, black);
    } else {
      const stripe = '#0d0e10';
      g.fillStyle = stripe;
      // Twin stripes over bonnet, roof and deck, continuing down nose and tail.
      g.fillRect(0, ty(0.07), ATLAS.w, ty(0.27) - ty(0.07));
      g.fillRect(0, ty(0.295), ATLAS.w, ty(0.31) - ty(0.295));
      for (const a of [0, 1]) {
        const at = (s) => (a ? ATLAS.w - px(s) : px(s));
        const bar = (s0, s1) => g.fillRect(Math.min(at(s0), at(s1)), 0, Math.abs(at(s1) - at(s0)), ATLAS.split);
        bar(0.07, 0.27); bar(0.295, 0.31);
      }
      // Dark rocker.
      g.fillRect(0, py(0.265), ATLAS.w, ATLAS.split - py(0.265));
      line([[side(sF), py(0.27)], [side(sR), py(0.27)]], 3, 'rgba(255,255,255,0.25)');
      // Doors are long, the rear quarter carries a scoop.
      gap([[side(0.60), py(0.9)], [side(0.63), py(0.55)], [side(0.58), py(0.28)], [side(-0.62), py(0.28)], [side(-0.74), py(0.45)], [side(-0.76), py(0.95)]]);
      gap([[px(0.8), py(0.505)], [side(d.axle + arch), py(0.52)]], 4);
      gap([[ATLAS.w - px(0.0), py(0.595)], [ATLAS.w - px(0.9), py(0.6)], [side(-d.axle - arch), py(0.62)]], 4);
      gap([[tx(2.22), ty(0)], [tx(2.2), ty(0.6)], [tx(2.1), ty(0.74)], [tx(0.80), ty(0.80)], [tx(0.70), ty(0.74)], [tx(0.76), ty(0)]]);
      g.fillStyle = stripe;
      g.fillRect(tx(0.74), ty(0), tx(0.55) - tx(0.74), ty(0.72) - ty(0));
      gap([[tx(-2.15), ty(0)], [tx(-2.12), ty(0.72)], [tx(-2.36), ty(0.74)], [tx(-2.4), ty(0)]]);
      // Bonnet scoop mouths.
      g.fillStyle = '#060607';
      g.beginPath(); g.roundRect(tx(1.62), ty(0.33), tx(1.38) - tx(1.62), ty(0.46) - ty(0.33), 12); g.fill();
      gap([[side(-1.0), py(0.8)], [side(-1.0), py(0.72)], [side(-0.86), py(0.68)], [side(-0.84), py(0.84)], [side(-1.0), py(0.8)]], 3);
    }
    // Road grime and shade toward the sills.
    const shade = g.createLinearGradient(0, py(0.42), 0, ATLAS.split);
    shade.addColorStop(0, 'rgba(10,10,10,0)');
    shade.addColorStop(1, 'rgba(10,10,10,0.45)');
    g.fillStyle = shade;
    g.fillRect(0, py(0.42), ATLAS.w, ATLAS.split - py(0.42));
  });
}

const round = (g, x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, r); };

/** Reflector lamp: chrome bowl, bright centre, fine ribs. */
function bowl(g, x, y, r, warm = 1) {
  let k = g.createRadialGradient(x, y, r * 0.05, x, y, r);
  k.addColorStop(0, '#ffffff'); k.addColorStop(0.22, warm ? '#fff3d6' : '#e8f1ff'); k.addColorStop(0.45, '#b9c0c6');
  k.addColorStop(0.75, '#5b6166'); k.addColorStop(0.93, '#d5d9dc'); k.addColorStop(1, '#1b1d20');
  g.fillStyle = k;
  g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
}

/** Textures for patches; drawn once per car type. All are used as colour and as emission map. */
export const ART = {
  kaidoHead: () => canvasTexture(512, 256, (g, w, h) => {
    g.fillStyle = '#0b0c0d'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#9aa1a6'; round(g, 14, 18, 330, h - 36, 14); g.fill();
    const k = g.createLinearGradient(0, 0, 0, h);
    k.addColorStop(0, '#f4f6f7'); k.addColorStop(0.5, '#8e969c'); k.addColorStop(1, '#eef1f2');
    g.fillStyle = k; round(g, 26, 30, 306, h - 60, 10); g.fill();
    bowl(g, 180, h / 2, 88);
    g.fillStyle = 'rgba(40,46,52,0.28)';
    for (let x = 30; x < 330; x += 13) g.fillRect(x, 30, 3, h - 60);
    g.fillStyle = '#e8821e'; round(g, 362, 22, 136, h - 44, 12); g.fill();
    g.fillStyle = 'rgba(90,30,0,0.35)';
    for (let y = 30; y < h - 30; y += 14) g.fillRect(364, y, 132, 4);
  }),
  brawlerHead: () => canvasTexture(512, 256, (g, w, h) => {
    g.fillStyle = '#08090a'; g.fillRect(0, 0, w, h);
    for (const x of [140, 372]) {
      g.strokeStyle = '#e9f2ff'; g.lineWidth = 12; g.beginPath(); g.arc(x, h / 2, 100, 0, 7); g.stroke();
      bowl(g, x, h / 2, 82, 0);
    }
  }),
  grille: () => canvasTexture(256, 128, (g, w, h) => {
    g.fillStyle = '#050506'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#2b2e32'; g.lineWidth = 3;
    for (let y = 0; y <= h; y += 16) {
      for (let x = (y / 16) % 2 ? 0 : 11; x < w + 22; x += 22) {
        g.beginPath(); g.moveTo(x - 11, y); g.lineTo(x - 5, y - 8); g.lineTo(x + 5, y - 8); g.lineTo(x + 11, y); g.lineTo(x + 5, y + 8); g.lineTo(x - 5, y + 8); g.closePath(); g.stroke();
      }
    }
  }),
  slats: () => canvasTexture(64, 128, (g, w, h) => {
    g.fillStyle = '#060607'; g.fillRect(0, 0, w, h);
    for (let y = 8; y < h; y += 22) { g.fillStyle = '#34383d'; g.fillRect(0, y, w, 7); g.fillStyle = '#16181a'; g.fillRect(0, y + 7, w, 5); }
  }),
  kaidoTail: () => canvasTexture(512, 192, (g, w, h) => {
    g.fillStyle = '#0c0d0e'; g.fillRect(0, 0, w, h);
    // u = 0 is the inner end. Red, red, amber outside.
    const cell = (x, ww, c, hi) => {
      g.fillStyle = c; round(g, x, 16, ww, h - 32, 8); g.fill();
      g.strokeStyle = hi; g.lineWidth = 2.5;
      for (let y = 26; y < h - 20; y += 12) { g.beginPath(); g.moveTo(x + 8, y); g.lineTo(x + ww - 8, y); g.stroke(); }
    };
    cell(16, 190, '#a80d0d', 'rgba(255,90,80,0.5)');
    cell(212, 170, '#c01010', 'rgba(255,110,90,0.5)');
    cell(388, 108, '#c9640f', 'rgba(255,190,90,0.5)');
  }),
  kaidoTailGlow: () => canvasTexture(512, 192, (g, w, h) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
    for (const [x, ww] of [[16, 190], [212, 170]]) {
      const k = g.createRadialGradient(x + ww / 2, h / 2, 8, x + ww / 2, h / 2, ww * 0.62);
      k.addColorStop(0, '#ff5a3c'); k.addColorStop(0.5, '#f01408'); k.addColorStop(1, '#7c0502');
      g.fillStyle = k; round(g, x, 16, ww, h - 32, 8); g.fill();
    }
  }),
  brawlerTail: () => canvasTexture(512, 256, (g, w, h) => {
    g.fillStyle = '#070809'; g.fillRect(0, 0, w, h);
    for (let k = 0; k < 3; k++) {
      const x = 60 + k * 145;
      g.fillStyle = '#42474c'; round(g, x - 6, 24, 112, h - 48, 16); g.fill();
      g.fillStyle = '#a50b0b'; round(g, x, 30, 100, h - 60, 12); g.fill();
      g.fillStyle = 'rgba(255,120,100,0.28)';
      for (let y = 40; y < h - 40; y += 14) g.fillRect(x + 8, y, 84, 4);
    }
  }),
  brawlerTailGlow: () => canvasTexture(512, 256, (g, w, h) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
    for (let k = 0; k < 3; k++) {
      const x = 60 + k * 145, f = g.createLinearGradient(0, 30, 0, h - 30);
      f.addColorStop(0, '#b00a04'); f.addColorStop(0.5, '#ff4a30'); f.addColorStop(1, '#b00a04');
      g.fillStyle = f; round(g, x, 30, 100, h - 60, 12); g.fill();
    }
  }),
  plate: (text) => canvasTexture(256, 96, (g, w, h) => {
    g.fillStyle = '#e9e6dc'; round(g, 0, 0, w, h, 8); g.fill();
    g.strokeStyle = '#23262a'; g.lineWidth = 4; round(g, 5, 5, w - 10, h - 10, 6); g.stroke();
    g.fillStyle = '#1c2a44'; g.font = 'bold 56px "Arial Narrow", Arial, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, w / 2, h / 2 + 4);
  }),
};
