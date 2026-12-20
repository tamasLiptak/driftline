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

/** Sticker art of the Kaido and the Raijin in the unused strip of the plan view (|x| > 0.86), [x, y, w, h] in atlas px. */
export const ATLAS_DECALS = { banner: [0, 964, 704, 56], wing: [720, 964, 320, 56], quarter: [1056, 964, 280, 56] };

/**
 * Which layers the paint map draws for car `id`, livery on or off. Pure, no canvas.
 * Panel gaps, vents and the Kaido's black lower body are body style and always stay; the pinstripe, the stickers
 * and the flank graphics of the Brawler and the Raijin belong to the livery.
 */
export function paintLayers(id, livery = true) {
  const kaido = id === 'kaido86', on = livery !== false;
  return { gaps: true, vents: true, twoTone: kaido, pinstripe: on && kaido, stickers: on, flank: on && !kaido };
}

/** Full-colour paint map for one car. Flank on top (arc length × height), plan view below (z × |x|). */
export function paintTexture(body, id, color, livery = true) {
  return canvasTexture(ATLAS.w, ATLAS.h, (g) => drawPaint(g, body, id, color, livery));
}

/** Redraw a map made by paintTexture() in place (same canvas, same texture): new colour, livery on or off. */
export function repaintTexture(tex, body, id, color, livery = true) {
  drawPaint(tex.image.getContext('2d'), body, id, color, livery);
  tex.needsUpdate = true;
}

function drawPaint(g, body, id, color, livery) {
  const d = body.d, L = body.outline.length, layer = paintLayers(id, livery);
  {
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

    const text = (s, x, y, size, fill, sx = 1, font = 'italic 900') => {
      g.save(); g.translate(x, y); g.scale(sx, 1); g.font = `${font} ${size}px "Arial Black", Arial, sans-serif`;
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = fill; g.fillText(s, 0, 0); g.restore();
    };
    const poly = (pts, style) => { g.fillStyle = style; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fill(); };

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
      if (layer.pinstripe) {
        g.fillStyle = '#b3261e';
        g.fillRect(side(d.axle + arch + 0.02), py(0.592), side(-d.axle - arch - 0.02) - side(d.axle + arch + 0.02), 5);
      }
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
      // Stickers (invented names), each on its own backing so they read on any paint colour.
      if (layer.stickers) {
      let [x, y, w, h] = ATLAS_DECALS.banner;
      const band = g.createLinearGradient(0, y, 0, y + h);
      band.addColorStop(0, '#1a2440'); band.addColorStop(1, '#070a14');
      g.fillStyle = band; g.fillRect(x, y, w, h);
      g.fillStyle = '#c8241c'; g.fillRect(x, y + h - 7, w, 4);
      text('SIDEWAYS  SOCIETY', x + w / 2, y + h / 2 - 2, 38, '#f2f2ee', 1.12);
      [x, y, w, h] = ATLAS_DECALS.wing;
      g.fillStyle = '#0e0f11'; round(g, x + 2, y + 6, w - 4, h - 12, 8); g.fill();
      g.fillStyle = '#c8241c'; g.beginPath(); g.moveTo(x + 2, y + 6); g.lineTo(x + 70, y + 6); g.lineTo(x + 50, y + h - 6); g.lineTo(x + 2, y + h - 6); g.fill();
      text('86', x + 32, y + h / 2, 26, '#ffffff');
      text('KAIDO WORKS', x + 186, y + h / 2, 28, '#f2f2ee', 0.95);
      [x, y, w, h] = ATLAS_DECALS.quarter;
      g.fillStyle = '#f2f2ee'; round(g, x + 2, y + 8, w - 4, h - 16, 6); g.fill();
      g.fillStyle = '#0e0f11'; round(g, x + 6, y + 12, w - 12, h - 24, 4); g.fill();
      for (let k = 0; k < 6; k++) for (let j = 0; j < 2; j++) if ((k + j) % 2 === 0) g.fillRect(x + 10 + k * 7, y + 14 + j * 14, 7, 14);
      text('NIGHT  RUN  CLUB', x + 160, y + h / 2, 22, '#f2f2ee', 0.95);
      }
    } else if (id === 'raijinGt') {
      const black = '#0e0f12', ice = '#e9eef4', cyan = '#38b6ee', carbon = '#17191d';
      const at = (pts) => pts.map(([z, y]) => [side(z), py(y)]);
      // Livery: three bands that start thin behind the front wheel, grow as they rise over the rear wheel and are cut
      // by slanted gaps; a dark bonnet centre between thin lines. Shapes only: the atlas is mirrored.
      if (layer.flank) {
        const N = 60, z0 = 0.88, z1 = -2.12, base = (t) => 0.3 + 0.4 * (t * t * (3 - 2 * t)), wide = (t) => 0.25 + 0.75 * t;
        const band = (t0, t1, lo, hi, style) => {
          const lower = [], upper = [];
          for (let i = 0; i <= N; i++) {
            const t = t0 + (t1 - t0) * i / N;
            for (const [list, off] of [[lower, lo], [upper, hi]]) { const y = base(t) + off * wide(t), z = z0 + (z1 - z0) * t - (y - base(t)) * 0.9; list.push([side(z), py(y)]); }
          }
          poly([...lower, ...upper.reverse()], style);
        };
        const cuts = [0, 0.1, 0.21, 0.34, 0.5, 0.7, 1];
        for (let i = 0; i < cuts.length - 1; i++) {
          const t0 = cuts[i] + 0.008, t1 = cuts[i + 1] - 0.008;
          band(t0, t1, -0.1, -0.012, carbon); band(t0 + 0.012, t1 + 0.012, 0.002, 0.05, ice); band(t0 + 0.02, t1 + 0.02, 0.064, 0.084, cyan);
        }
        const top = (x, z0, z1, c, x1) => { g.fillStyle = c; g.fillRect(tx(z0), ty(x), tx(z1) - tx(z0), ty(x1) - ty(x)); };
        top(0, 2.03, 0.86, carbon, 0.3); top(0.312, 2.03, 0.86, ice, 0.322); top(0.331, 2.03, 0.86, cyan, 0.336);
      }
      const G = raijinGaps({ px, py, tx, ty, side, d, arch });
      // Baked shade: along the gaps, under the waist crease, above the sill, around the arches and the openings.
      for (const { pts, r, closed } of G.gaps) soft(g, (c) => corner(c, pts, r, closed), 22, 0.2);
      soft(g, (c) => { c.moveTo(0, py(0.655)); c.lineTo(ATLAS.w, py(0.655)); }, 26, 0.12);
      for (const z of [d.axle, -d.axle]) soft(g, (c) => c.ellipse(side(z), py(d.wheelY), (side(z - arch) - side(z + arch)) / 2, arch * (py(0) - py(1)), 0, Math.PI, Math.PI * 2), 46, 0.3);
      for (const loop of body.cuts) soft(g, (c) => corner(c, loop.map(([a, b]) => [px(a), py(b)]), 0, !loop.centre), 26, 0.26);
      for (const { pts, r, closed, width } of G.gaps) {
        g.lineWidth = 2; g.strokeStyle = 'rgba(255,255,255,0.28)';
        g.save(); g.translate(1.6, 2); g.beginPath(); corner(g, pts, r, closed); g.stroke(); g.restore();
        g.lineWidth = width; g.strokeStyle = 'rgba(4,4,6,0.95)'; g.beginPath(); corner(g, pts, r, closed); g.stroke();
      }
      // Cowl under the windscreen wipers.
      g.fillStyle = black;
      g.fillRect(tx(0.86), ty(0), tx(0.7) - tx(0.86), ty(0.71) - ty(0));
      if (layer.stickers) {
        let [x, y, w, h] = ATLAS_DECALS.banner;
        g.fillStyle = black; g.fillRect(x, y, w, h);
        g.fillStyle = cyan; g.fillRect(x, y + h - 8, w, 5);
        text('R A I J I N', x + w / 2, y + h / 2 - 2, 42, ice, 1.2);
        [x, y, w, h] = ATLAS_DECALS.wing;
        g.fillStyle = ice; round(g, x + 2, y + 6, w - 4, h - 12, 8); g.fill();
        poly([[x + 2, y + 6], [x + 62, y + 6], [x + 44, y + h - 6], [x + 2, y + h - 6]], cyan);
        poly([[x + 36, y + 10], [x + 16, y + 31], [x + 28, y + 31], [x + 20, y + 47], [x + 44, y + 24], [x + 31, y + 24]], black); // lightning
        text('STORM DIVISION', x + 184, y + h / 2, 24, black, 0.95);
        [x, y, w, h] = ATLAS_DECALS.quarter;
        g.fillStyle = black; round(g, x + 2, y + 8, w - 4, h - 16, 6); g.fill();
        g.fillStyle = cyan; g.fillRect(x + 14, y + h - 19, w - 28, 4);
        text('INLINE  SIX', x + w / 2, y + h / 2 - 3, 27, ice, 1.05);
      }
    } else {
      // Pro-drift livery in black and white over the base colour, so it reads on any paint. Race numbers and
      // sponsors are stickers (ART.proSheet): the atlas is shared by both mirrored halves, text would read backwards.
      const black = '#0d0e10', white = '#f3f2ee';
      // Flank: black lower body that kicks up behind the door, a white flash and a thin pinstripe above its edge.
      if (layer.flank) {
        const edge = [[2.6, 0.4], [0.75, 0.37], [-0.5, 0.39], [-0.9, 0.62], [-1.05, 0.68], [-2.6, 0.64]];
        const run = (dy) => edge.map(([z, y]) => [z > 2.3 ? 0 : z < -2.4 ? ATLAS.w : side(z), py(y + dy)]);
        poly([...run(0), [ATLAS.w, ATLAS.split], [0, ATLAS.split]], black);
        poly([...run(0.035), ...run(0.075).reverse()], white);
        line(run(0.1), 4, black);
        // Nose and tail faces: black up to the lamp line.
        g.fillStyle = black;
        g.fillRect(0, py(0.5), px(0.6), ATLAS.split - py(0.5));
        g.fillRect(ATLAS.w - px(0.75), py(0.56), px(0.75), ATLAS.split - py(0.56));
      }
      // Bolt-on fenders: seam around each arch.
      for (const z of [d.axle, -d.axle]) {
        const r = arch + 0.13, pts = [];
        for (let k = 0; k <= 32; k++) { const a = -0.3 + k / 32 * (Math.PI + 0.6); pts.push([side(z + Math.cos(a) * r), py(d.wheelY + Math.sin(a) * r)]); }
        gap(pts, 3);
      }
      // Long doors; bonnet, cowl and deck lid.
      gap([[side(0.60), py(0.9)], [side(0.63), py(0.55)], [side(0.58), py(0.28)], [side(-0.62), py(0.28)], [side(-0.74), py(0.45)], [side(-0.76), py(0.95)]]);
      gap([[px(0.8), py(0.505)], [side(d.axle + arch + 0.13), py(0.52)]], 4);
      gap([[ATLAS.w - px(0.0), py(0.595)], [ATLAS.w - px(0.9), py(0.6)], [side(-d.axle - arch - 0.13), py(0.62)]], 4);
      gap([[tx(2.22), ty(0)], [tx(2.2), ty(0.6)], [tx(2.1), ty(0.74)], [tx(0.80), ty(0.80)], [tx(0.70), ty(0.74)], [tx(0.76), ty(0)]]);
      gap([[tx(-2.15), ty(0)], [tx(-2.12), ty(0.72)], [tx(-2.36), ty(0.74)], [tx(-2.4), ty(0)]]);
      // Plan view: black cowl (a vent, always), black glasshouse and white pinstripes along the bonnet (livery), scoop mouths.
      g.fillStyle = black;
      g.fillRect(tx(0.74), ty(0), tx(0.55) - tx(0.74), ty(0.72) - ty(0));
      if (layer.flank) {
        g.fillRect(tx(0.36), ty(0) - 3, tx(-1.86) - tx(0.36), ty(0.78) - ty(0) + 3);
        g.fillStyle = white;
        g.fillRect(tx(2.15), ty(0.25), tx(0.82) - tx(2.15), ty(0.27) - ty(0.25));
      }
      g.fillStyle = '#060607';
      g.beginPath(); g.roundRect(tx(1.62), ty(0.33), tx(1.38) - tx(1.62), ty(0.46) - ty(0.33), 12); g.fill();
    }
    // Road grime and shade toward the sills.
    const shade = g.createLinearGradient(0, py(0.42), 0, ATLAS.split);
    shade.addColorStop(0, 'rgba(10,10,10,0)');
    shade.addColorStop(1, 'rgba(10,10,10,0.45)');
    g.fillStyle = shade;
    g.fillRect(0, py(0.42), ATLAS.w, ATLAS.split - py(0.42));
  }
}

/** Path through pts with corners rounded by r px; `closed` joins the ends. */
function corner(g, pts, r = 0, closed = false) {
  const n = pts.length, mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  if (!r) { pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); if (closed) g.closePath(); return; }
  if (closed) {
    g.moveTo(...mid(pts[n - 1], pts[0]));
    for (let i = 0; i < n; i++) g.arcTo(...pts[i], ...mid(pts[i], pts[(i + 1) % n]), r);
    g.closePath();
    return;
  }
  g.moveTo(...pts[0]);
  for (let i = 1; i < n - 1; i++) g.arcTo(...pts[i], ...mid(pts[i], pts[i + 1]), r);
  g.lineTo(...pts[n - 1]);
}

/** Soft dark band around a path, `width` px in all, at most `alpha` dark in the middle (canvas blur is missing in Safari). */
function soft(g, path, width, alpha, rgb = '0,0,0') {
  const N = 7;
  g.strokeStyle = `rgba(${rgb},${(1 - (1 - alpha) ** (1 / N)).toFixed(4)})`;
  for (let k = 1; k <= N; k++) { g.lineWidth = width * k / N; g.beginPath(); path(g); g.stroke(); }
}

/**
 * Panel gaps of the Raijin in atlas pixels: long doors, wings, bumpers, sills, bonnet, boot lid and fuel flap. Used by the colour map and by the relief map, so shade and edge always lie on each other.
 */
function raijinGaps({ px, py, tx, ty, side, d, arch }) {
  const end = ATLAS.w, f = (z, y) => [side(z), py(y)];
  return {
    gaps: [
      { pts: [f(0.62, 0.95), f(0.7, 0.8), f(0.735, 0.66), f(0.72, 0.4), f(0.665, 0.285), f(-0.44, 0.285), f(-0.575, 0.42), f(-0.6, 0.66), f(-0.575, 0.97)], r: 46, width: 2.7 },
      { pts: [[px(0.99), py(0.556)], f(d.axle + arch + 0.02, 0.548)], r: 0, width: 2.7 },
      { pts: [[px(0), py(0.549)], [px(1.0), py(0.556)]], r: 0, width: 2.4 },
      { pts: [f(-d.axle - arch - 0.015, 0.585), f(-1.95, 0.66), [end - px(0.3), py(0.676)], [end, py(0.676)]], r: 40, width: 2.7 },
      { pts: [[end - px(0.5), py(0.99)], [end - px(0.5), py(0.915)], [end - px(0.352), py(0.87)], [end - px(0.345), py(0.69)], [end, py(0.686)]], r: 16, width: 2.6 },
      { pts: [f(-1.2, 0.765), f(-1.2, 0.885), f(-1.335, 0.885), f(-1.335, 0.765)], r: 10, closed: true, width: 2 },
      { pts: [[tx(2.15), ty(0)], [tx(2.14), ty(0.5)], [tx(2.06), ty(0.685)], [tx(0.84), ty(0.765)], [tx(0.75), ty(0.74)]], r: 26, width: 2.6 },
      { pts: [[tx(-1.87), ty(0)], [tx(-1.86), ty(0.68)], [tx(-1.98), ty(0.715)], [tx(-2.3), ty(0.63)]], r: 18, width: 2.6 },
    ],
  };
}

/** Height map of the panel gaps for `id` (grey, gaps dark), or null when the car has none. */
export function reliefTexture(body, id) {
  if (id !== 'raijinGt') return null;
  const t = canvasTexture(ATLAS.w, ATLAS.h, (g) => {
    const d = body.d, L = body.outline.length, arch = d.arch;
    const px = (s) => s / L * ATLAS.w, py = (y) => (ATLAS.yMax - y) / (ATLAS.yMax - ATLAS.yMin) * ATLAS.split;
    const tx = (z) => (body.zMax - z) / (body.zMax - body.zMin) * ATLAS.w, ty = (x) => ATLAS.split + 2 + x / ATLAS.xMax * (ATLAS.h - ATLAS.split - 4);
    const side = (z) => px(body.outline.sAtZ(z)), G = raijinGaps({ px, py, tx, ty, side, d, arch });
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, ATLAS.w, ATLAS.h); g.lineJoin = g.lineCap = 'round';
    for (const { pts, r, closed } of G.gaps) soft(g, (c) => corner(c, pts, r, closed), 13, 0.75);
  });
  t.colorSpace = THREE.NoColorSpace;
  return t;
}

const round = (g, x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, r); };

/** Reflector lamp: faceted chrome bowl, projector lens in the middle, lens gloss on top. */
function bowl(g, x, y, r, warm = 1) {
  let k = g.createRadialGradient(x, y, r * 0.05, x, y, r);
  k.addColorStop(0, '#ffffff'); k.addColorStop(0.22, warm ? '#fff3d6' : '#e8f1ff'); k.addColorStop(0.45, '#b9c0c6');
  k.addColorStop(0.75, '#5b6166'); k.addColorStop(0.93, '#d5d9dc'); k.addColorStop(1, '#1b1d20');
  g.fillStyle = k;
  g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
  // Reflector facets: rings and rays.
  g.save(); g.beginPath(); g.arc(x, y, r, 0, 7); g.clip();
  g.strokeStyle = 'rgba(20,24,28,0.35)'; g.lineWidth = 1.5;
  for (const f of [0.5, 0.68, 0.84]) { g.beginPath(); g.arc(x, y, r * f, 0, 7); g.stroke(); }
  for (let a = 0; a < 16; a++) { const c = Math.cos(a / 16 * Math.PI * 2), s = Math.sin(a / 16 * Math.PI * 2); g.beginPath(); g.moveTo(x + c * r * 0.5, y + s * r * 0.5); g.lineTo(x + c * r, y + s * r); g.stroke(); }
  g.restore();
  // Projector: black barrel, chrome ring, glass lens with a bright core.
  const p = r * 0.42;
  g.fillStyle = '#0d0f12'; g.beginPath(); g.arc(x, y, p * 1.18, 0, 7); g.fill();
  g.strokeStyle = '#e4e8eb'; g.lineWidth = Math.max(2, p * 0.12); g.beginPath(); g.arc(x, y, p * 1.05, 0, 7); g.stroke();
  k = g.createRadialGradient(x - p * 0.25, y - p * 0.3, p * 0.05, x, y, p);
  k.addColorStop(0, '#ffffff'); k.addColorStop(0.35, warm ? '#fff6e2' : '#eef5ff'); k.addColorStop(0.8, warm ? '#9aa6b4' : '#8ea4c4'); k.addColorStop(1, '#2a3440');
  g.fillStyle = k; g.beginPath(); g.arc(x, y, p, 0, 7); g.fill();
  // Outer lens gloss.
  g.fillStyle = 'rgba(255,255,255,0.22)';
  g.beginPath(); g.ellipse(x - r * 0.3, y - r * 0.45, r * 0.55, r * 0.16, -0.5, 0, 7); g.fill();
}

/** Lamp chamber: dark frame, chrome inner rim, coloured lens with flutes; `glow` draws only the lit lens. */
function chamber(g, x, y, w, h, color, glow) {
  if (!glow) {
    g.fillStyle = '#2a2d31'; round(g, x - 4, y - 4, w + 8, h + 8, 10); g.fill();
    g.fillStyle = '#8e959b'; round(g, x, y, w, h, 8); g.fill();
  }
  const k = g.createRadialGradient(x + w / 2, y + h / 2, 4, x + w / 2, y + h / 2, Math.max(w, h) * 0.62);
  k.addColorStop(0, glow ? '#ff6a48' : color[0]); k.addColorStop(0.55, glow ? '#f01408' : color[1]); k.addColorStop(1, glow ? '#6e0402' : color[2]);
  g.fillStyle = k; round(g, x + 4, y + 4, w - 8, h - 8, 6); g.fill();
  if (glow) return;
  // Inner reflector ring and flutes.
  g.strokeStyle = 'rgba(255,160,140,0.35)'; g.lineWidth = 3;
  g.beginPath(); g.ellipse(x + w / 2, y + h / 2, w * 0.3, h * 0.3, 0, 0, 7); g.stroke();
  g.strokeStyle = 'rgba(0,0,0,0.22)'; g.lineWidth = 2;
  for (let xx = x + 10; xx < x + w - 6; xx += 9) { g.beginPath(); g.moveTo(xx, y + 6); g.lineTo(xx, y + h - 6); g.stroke(); }
  g.fillStyle = 'rgba(255,255,255,0.16)'; round(g, x + 8, y + 8, w - 16, h * 0.18, 4); g.fill();
}

// Tail lamp chambers: [x, width] on the Kaido, [y, height] per Brawler lamp.
const KAIDO_TAIL = [[16, 86], [110, 86], [204, 176]];
const BRAWLER_TAIL = [[30, 92], [130, 96]];

/** Cells of the Brawler sticker sheet, [x, y, w, h] in pixels; model.js maps the sticker UVs onto them. */
const PRO_CELLS = {
  number: [8, 8, 488, 400], plate: [512, 8, 288, 108], hexgrip: [512, 132, 504, 96], torqwerk: [512, 244, 504, 104],
  sideways: [512, 364, 504, 104], arcline: [8, 424, 400, 200], moonshift: [424, 484, 592, 120], banner: [8, 640, 1008, 72],
};

/** Text squeezed to `maxW`, drawn from the left at baseline `y`. */
function proText(g, text, x, y, maxW, font, style) {
  g.font = font; g.fillStyle = style;
  const s = Math.min(1, maxW / g.measureText(text).width);
  g.save(); g.translate(x, y); g.scale(s, 1); g.fillText(text, 0, 0); g.restore();
}

/** Draws the sticker sheet: every sticker has its own background, so it reads on any paint colour. */
function proDraw(g, w, h) {
  const C = PRO_CELLS, HEAVY = '"Arial Black", Impact, sans-serif', NARROW = '"Arial Narrow", Arial, sans-serif';
  g.fillStyle = '#808080'; g.fillRect(0, 0, w, h);
  g.textBaseline = 'alphabetic'; g.textAlign = 'left';
  // Race number board.
  let [x, y, cw, ch] = C.number;
  g.fillStyle = '#f4f3ef'; g.fillRect(x, y, cw, ch);
  g.strokeStyle = '#0d0e10'; g.lineWidth = 14; round(g, x + 16, y + 16, cw - 32, ch - 32, 30); g.stroke();
  g.textAlign = 'center';
  g.font = `italic 900 300px ${HEAVY}`; g.fillStyle = '#c2181b'; g.fillText('27', x + cw / 2 + 12, y + ch - 78);
  g.fillStyle = '#0d0e10'; g.fillText('27', x + cw / 2, y + ch - 88);
  g.textAlign = 'left';
  // Number plate, as ART.plate draws it.
  [x, y, cw, ch] = C.plate;
  g.fillStyle = '#e9e6dc'; g.fillRect(x, y, cw, ch);
  g.strokeStyle = '#23262a'; g.lineWidth = 4.5; round(g, x + 6, y + 6, cw - 12, ch - 12, 7); g.stroke();
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = '#1c2a44'; g.font = `bold 63px ${NARROW}`; g.fillText('V8-DRFT', x + cw / 2, y + ch / 2 + 4);
  g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  // HEXGRIP tyres: black, yellow hexagons.
  [x, y, cw, ch] = C.hexgrip;
  g.fillStyle = '#111214'; g.fillRect(x, y, cw, ch);
  const hex = (cx, cy, r) => { g.beginPath(); for (let k = 0; k < 6; k++) g.lineTo(cx + r * Math.cos(k * Math.PI / 3), cy + r * Math.sin(k * Math.PI / 3)); g.closePath(); };
  g.fillStyle = '#f2c20f'; hex(x + 52, y + ch / 2, 34); g.fill();
  g.fillStyle = '#111214'; hex(x + 52, y + ch / 2, 17); g.fill();
  proText(g, 'HEXGRIP', x + 100, y + 70, 300, `italic 900 64px ${HEAVY}`, '#ffffff');
  proText(g, 'TYRES', x + 410, y + 66, 80, `bold 34px ${NARROW}`, '#f2c20f');
  // TORQWERK: white, red gear.
  [x, y, cw, ch] = C.torqwerk;
  g.fillStyle = '#f4f3ef'; g.fillRect(x, y, cw, ch);
  g.fillStyle = '#c2181b';
  for (let k = 0; k < 10; k++) { g.save(); g.translate(x + 56, y + ch / 2); g.rotate(k * Math.PI / 5); g.fillRect(-7, -42, 14, 16); g.restore(); }
  g.beginPath(); g.arc(x + 56, y + ch / 2, 30, 0, 7); g.fill();
  g.fillStyle = '#f4f3ef'; g.beginPath(); g.arc(x + 56, y + ch / 2, 12, 0, 7); g.fill();
  proText(g, 'TORQWERK', x + 112, y + 76, 376, `900 70px ${HEAVY}`, '#0d0e10');
  // SIDEWAYS FUEL: dark with an orange flame drop and an orange bar.
  [x, y, cw, ch] = C.sideways;
  g.fillStyle = '#16181c'; g.fillRect(x, y, cw, ch);
  const fuel = g.createLinearGradient(0, y, 0, y + ch);
  fuel.addColorStop(0, '#ffb21e'); fuel.addColorStop(1, '#e2461a');
  g.fillStyle = fuel;
  g.beginPath(); g.moveTo(x + 48, y + 12); g.bezierCurveTo(x + 86, y + 50, x + 82, y + 92, x + 48, y + 92); g.bezierCurveTo(x + 14, y + 92, x + 10, y + 50, x + 48, y + 12); g.fill();
  g.fillRect(x + 96, y + ch - 18, cw - 112, 8);
  proText(g, 'SIDEWAYS', x + 96, y + 66, 270, `italic 900 56px ${HEAVY}`, '#ffffff');
  proText(g, 'FUEL', x + 376, y + 66, 116, `italic 900 56px ${HEAVY}`, fuel);
  // ARCLINE brakes: blue, white arc (end plates of the wing).
  [x, y, cw, ch] = C.arcline;
  g.fillStyle = '#1546a8'; g.fillRect(x, y, cw, ch);
  g.strokeStyle = '#ffffff'; g.lineWidth = 12;
  g.beginPath(); g.arc(x + cw / 2, y + ch + 90, 210, Math.PI * 1.22, Math.PI * 1.78); g.stroke();
  g.textAlign = 'center';
  g.font = `italic 900 80px ${HEAVY}`; g.fillStyle = '#ffffff'; g.fillText('ARCLINE', x + cw / 2, y + 140, cw - 40);
  g.font = `bold 34px ${NARROW}`; g.fillStyle = '#9fc2ff'; g.fillText('B R A K E S', x + cw / 2, y + 182);
  g.textAlign = 'left';
  // MOONSHIFT: violet-black, crescent.
  [x, y, cw, ch] = C.moonshift;
  g.fillStyle = '#1b1426'; g.fillRect(x, y, cw, ch);
  g.fillStyle = '#e9e1ff'; g.beginPath(); g.arc(x + 62, y + ch / 2, 40, 0, 7); g.fill();
  g.fillStyle = '#1b1426'; g.beginPath(); g.arc(x + 80, y + ch / 2 - 12, 36, 0, 7); g.fill();
  proText(g, 'MOONSHIFT', x + 118, y + 84, 450, `italic 900 72px ${HEAVY}`, '#e9e1ff');
  // Windscreen banner.
  [x, y, cw, ch] = C.banner;
  g.fillStyle = '#0d0e10'; g.fillRect(x, y, cw, ch);
  g.fillStyle = '#c2181b'; g.fillRect(x, y + ch - 10, cw, 10);
  g.textAlign = 'center'; g.font = `italic 900 52px ${HEAVY}`; g.fillStyle = '#ffffff';
  g.fillText('D R I F T L I N E', x + cw / 2, y + 52);
  g.textAlign = 'left';
}

/** Lamp picture for js/car/lamps.js, 512 x 288: two round cells and a strip of metal shades, only faintly lit when `glow`. */
const lampPicture = (base, left, right, glow = false) => canvasTexture(512, 288, (g, w, h) => {
  g.fillStyle = base; g.fillRect(0, 0, w, h);
  lampCell(g, false, left); lampCell(g, true, right);
  const k = g.createLinearGradient(0, 0, w, 0);
  k.addColorStop(0, '#07080a'); k.addColorStop(0.35, '#3c4248'); k.addColorStop(1, '#c3c9ce');
  g.fillStyle = k; g.globalAlpha = glow ? 0.16 : 1; g.fillRect(0, 256, w, 32); g.globalAlpha = 1;
});

/** Half of a lamp picture for js/car/lamps.js: a circle of radius 125 around (128 or 384, 128). */
function lampCell(g, right, draw) {
  g.save(); g.translate(right ? 384 : 128, 128); g.beginPath(); g.arc(0, 0, 128, 0, 7); g.clip();
  draw((r, stops) => {
    const k = g.createRadialGradient(0, 0, 0, 0, 0, r * 125);
    for (const [at, c] of stops) k.addColorStop(at, c);
    g.fillStyle = k; g.beginPath(); g.arc(0, 0, r * 125, 0, 7); g.fill();
  }, (n, r0, r1, width, style) => {
    g.strokeStyle = style; g.lineWidth = width;
    for (let a = 0; a < n; a++) { const c = Math.cos(a / n * Math.PI * 2) * 125, s = Math.sin(a / n * Math.PI * 2) * 125; g.beginPath(); g.moveTo(c * r0, s * r0); g.lineTo(c * r1, s * r1); g.stroke(); }
  });
  g.restore();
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
    // Clear lens flutes over the reflector, a light bar under it.
    g.fillStyle = 'rgba(40,46,52,0.16)';
    for (let x = 30; x < 330; x += 13) g.fillRect(x, 30, 2, h - 60);
    g.fillStyle = '#f4f8ff'; round(g, 40, h - 50, 280, 9, 4); g.fill();
    g.fillStyle = '#5a3008'; round(g, 362, 22, 136, h - 44, 12); g.fill();
    const a = g.createLinearGradient(0, 22, 0, h - 22);
    a.addColorStop(0, '#f5a04a'); a.addColorStop(0.5, '#e07612'); a.addColorStop(1, '#f39a3c');
    g.fillStyle = a; round(g, 368, 28, 124, h - 56, 9); g.fill();
    g.fillStyle = 'rgba(90,30,0,0.35)';
    for (let y = 34; y < h - 30; y += 12) g.fillRect(370, y, 120, 3);
    g.fillStyle = 'rgba(255,255,255,0.18)'; round(g, 374, 32, 112, 22, 6); g.fill();
  }),
  brawlerHead: () => canvasTexture(512, 256, (g, w, h) => {
    g.fillStyle = '#08090a'; g.fillRect(0, 0, w, h);
    for (const x of [140, 372]) {
      g.strokeStyle = '#e9f2ff'; g.lineWidth = 12; g.beginPath(); g.arc(x, h / 2, 100, 0, 7); g.stroke();
      bowl(g, x, h / 2, 82, 0);
    }
  }),
  // Raijin headlamp, u = 0 at the inner end: a small high beam, a big projector, amber at the corner, all under one clear lens.
  /** Raijin lamps: reflector bowl or red outer ring in the left cell, the lens in the right one; *Glow is the lit part only. */
  raijinHead: () => lampPicture('#8d949b',
    (disc, rays) => { disc(1.02, [[0, '#70777e'], [0.35, '#9aa2a9'], [0.75, '#c9cfd4'], [1, '#e6eaed']]); rays(18, 0.2, 1, 3, 'rgba(30,36,42,0.5)'); },
    (disc) => disc(1.02, [[0, '#e8f0f6'], [0.5, '#9fb0bd'], [0.82, '#3d4a55'], [1, '#12171c']])),
  raijinHeadGlow: () => lampPicture('#000',
    (disc, rays) => { disc(1.02, [[0, '#ffffff'], [0.4, '#9a9a9a'], [1, '#4c4c4c']]); rays(18, 0.2, 1, 3, 'rgba(0,0,0,0.45)'); },
    (disc) => disc(1.02, [[0, '#ffffff'], [0.7, '#f0f0f0'], [0.9, '#6a6a6a'], [1, '#1c1c1c']]), true),
  raijinTail: () => lampPicture('#4a0405',
    (disc, rays) => { disc(1.02, [[0, '#2a0203'], [0.5, '#4a0405'], [0.62, '#a30d10'], [0.85, '#b91216'], [1, '#6d0608']]); rays(60, 0.55, 0.97, 1.6, 'rgba(40,0,0,0.35)'); },
    (disc, rays) => { disc(1.02, [[0, '#d8322a'], [0.5, '#b5171a'], [1, '#5c0507']]); rays(24, 0.3, 0.95, 1.6, 'rgba(40,0,0,0.3)'); }),
  raijinTailGlow: () => lampPicture('#000',
    (disc, rays) => { disc(1.02, [[0, '#000000'], [0.52, '#120000'], [0.6, '#b80f06'], [0.8, '#f01a0a'], [1, '#5a0502']]); rays(60, 0.55, 0.97, 1.6, 'rgba(0,0,0,0.3)'); },
    (disc) => disc(1.02, [[0, '#ff7a50'], [0.45, '#f02a12'], [1, '#6a0603']]), true),
  /** Intercooler core behind the lower intake: bright tubes with fine fins between them. */
  cooler: () => canvasTexture(512, 192, (g, w, h) => {
    g.fillStyle = '#26292d'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#5f666d'; for (let x = 0; x < w; x += 6) g.fillRect(x, 0, 2.5, h);
    for (let y = 10; y < h; y += 30) { g.fillStyle = '#c3c9ce'; g.fillRect(0, y, w, 9); g.fillStyle = '#7b8289'; g.fillRect(0, y + 9, w, 4); }
  }),
  /** Woven diamond mesh: wires lit on top, shaded below, black behind. Tiles in both directions. */
  grille: () => canvasTexture(256, 128, (g, w, h) => {
    g.fillStyle = '#030304'; g.fillRect(0, 0, w, h);
    const P = 32;
    for (const [lw, style, dy] of [[5, '#0b0c0d', 2], [3.2, '#3a3e43', 0], [1.2, '#6b7177', -1]]) {
      g.strokeStyle = style; g.lineWidth = lw;
      for (let k = -h; k <= w + h; k += P) {
        g.beginPath(); g.moveTo(k, dy); g.lineTo(k + h, h + dy); g.stroke();
        g.beginPath(); g.moveTo(k, h + dy); g.lineTo(k + h, dy); g.stroke();
      }
    }
  }),
  slats: () => canvasTexture(64, 128, (g, w, h) => {
    g.fillStyle = '#060607'; g.fillRect(0, 0, w, h);
    for (let y = 8; y < h; y += 22) { g.fillStyle = '#34383d'; g.fillRect(0, y, w, 7); g.fillStyle = '#16181a'; g.fillRect(0, y + 7, w, 5); }
  }),
  // Kaido tail, u = 0 at the inner end: two small red chambers, a big red one, amber outside.
  kaidoTail: () => canvasTexture(512, 192, (g, w, h) => {
    g.fillStyle = '#0c0d0e'; g.fillRect(0, 0, w, h);
    const RED = ['#d4221a', '#a80d0d', '#5c0404'];
    for (const [x, ww] of KAIDO_TAIL) chamber(g, x, 20, ww, h - 40, RED);
    chamber(g, 392, 20, 104, h - 40, ['#f39a3c', '#c9640f', '#6a3004']);
  }),
  kaidoTailGlow: () => canvasTexture(512, 192, (g, w, h) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
    for (const [x, ww] of KAIDO_TAIL) chamber(g, x, 20, ww, h - 40, null, true);
  }),
  brawlerTail: () => canvasTexture(512, 256, (g, w, h) => {
    g.fillStyle = '#070809'; g.fillRect(0, 0, w, h);
    // Three upright lamps, each split into an upper and a lower chamber.
    for (let k = 0; k < 3; k++) {
      const x = 60 + k * 145;
      g.fillStyle = '#42474c'; round(g, x - 6, 24, 112, h - 48, 16); g.fill();
      for (const [y, hh] of BRAWLER_TAIL) chamber(g, x, y, 100, hh, ['#d4221a', '#a50b0b', '#560303']);
    }
  }),
  brawlerTailGlow: () => canvasTexture(512, 256, (g, w, h) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
    for (let k = 0; k < 3; k++) for (const [y, hh] of BRAWLER_TAIL) chamber(g, 60 + k * 145, y, 100, hh, null, true);
  }),
  /** Brawler livery sticker sheet (1024²): race number, plate and invented sponsors; `cells` are [x, y, w, h] in pixels. */
  proSheet: Object.assign(() => canvasTexture(1024, 1024, proDraw), { cells: PRO_CELLS }),
  plate: (text) => canvasTexture(256, 96, (g, w, h) => {
    g.fillStyle = '#e9e6dc'; round(g, 0, 0, w, h, 8); g.fill();
    g.strokeStyle = '#23262a'; g.lineWidth = 4; round(g, 5, 5, w - 10, h - 10, 6); g.stroke();
    g.fillStyle = '#1c2a44'; g.font = 'bold 56px "Arial Narrow", Arial, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, w / 2, h / 2 + 4);
  }),
};
