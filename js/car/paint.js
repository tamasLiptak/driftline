// Paint atlas (colour, stripes, soft shading), the distance map of the panel gaps and the small textures for lamps, grilles and plates.
import * as THREE from 'three';
import { ATLAS, profile } from './shell.js';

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

/** Full-colour paint map for one car. Flank on top (arc length × height), plan view below (z × |x|). The gaps themselves are drawn by the paint shader. */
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
    const line = (pts, width, style) => { g.lineWidth = width; g.strokeStyle = style; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); };
    const arch = d.arch, sF = d.axle - arch, sR = -d.axle + arch;

    const text = (s, x, y, size, fill, sx = 1, font = 'italic 900') => {
      g.save(); g.translate(x, y); g.scale(sx, 1); g.font = `${font} ${size}px "Arial Black", Arial, sans-serif`;
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = fill; g.fillText(s, 0, 0); g.restore();
    };
    const poly = (pts, style) => { g.fillStyle = style; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fill(); };

    /**
     * Soft baked shade: along the gaps, under the waist crease at height `waist`, around the arches and the openings. `k` below 1 is
     * for a skin that has its creases and lips in the surface: there the light does most of it, and a wide shade reads as dirt.
     */
    const bake = (waist, k = 1) => {
      for (const { on, pts } of gapLines(body, id)) soft(g, (c) => trace(c, pts.map(([a, b]) => (on === 'top' ? [tx(a), ty(b)] : [px(a), py(b)]))), 22 * k, 0.16 * k);
      if (waist) soft(g, (c) => { c.moveTo(0, py(waist)); c.lineTo(ATLAS.w, py(waist)); }, 26, 0.12);
      for (const z of [d.axle, -d.axle]) soft(g, (c) => c.ellipse(side(z), py(d.wheelY), (side(z - arch) - side(z + arch)) / 2, arch * (py(0) - py(1)), 0, Math.PI, Math.PI * 2), 46 * k, 0.26 * k);
      for (const loop of body.cuts) soft(g, (c) => trace(c, loop.map(([a, b]) => [px(a), py(b)]), !loop.centre), 26 * k, 0.24 * k);
    };

    /** Black lower part of the rear bumper, up to height y: what the plain car wears instead of a livery. */
    const valance = (y, style) => poly([[side(-d.axle - arch), py(y - 0.05)], [side(-d.axle - arch - 0.12), py(y)],
      [ATLAS.w, py(y)], [ATLAS.w, ATLAS.split], [side(-d.axle - arch), ATLAS.split]], style);

    if (id === 'kaido86') {
      const black = '#101113';
      // Two-tone: everything below the waist line is black, the bumpers keep a stripe in body colour at their top edge.
      g.fillStyle = black;
      g.fillRect(0, py(0.556), ATLAS.w, ATLAS.split - py(0.556));
      const to = side(d.axle + 0.25), from = side(-d.axle - 0.25), shelf = 0.549;
      g.fillStyle = color;
      g.fillRect(0, py(shelf), to, py(0.5) - py(shelf));
      g.fillRect(from, py(shelf), ATLAS.w, py(0.5) - py(shelf));
      // Dark joint over the shelf of both bumpers.
      g.fillStyle = black;
      g.fillRect(0, py(0.566), to, py(shelf) - py(0.566)); g.fillRect(from, py(0.566), ATLAS.w, py(shelf) - py(0.566));
      poly([[px(L - 0.99), py(0.56)], [px(L - 0.95), py(0.603)], [ATLAS.w, py(0.603)], [ATLAS.w, py(0.56)]], black); // under the tail lamps
      // Under the wipers, along the foot of the screen.
      const foot = Array.from({ length: 15 }, (_, k) => k / 14 * 0.58);
      poly([...foot.map((x) => [tx(cowlEdge(d, x) - 0.015), ty(x)]), ...foot.reverse().map((x) => [tx(cowlEdge(d, x) - 0.15), ty(x)])], black);
      // Pinstripe above the waist line.
      if (layer.pinstripe) {
        g.fillStyle = '#b3261e';
        g.fillRect(side(d.axle - arch - 0.07), py(0.586), side(-d.axle + arch + 0.07) - side(d.axle - arch - 0.07), 5);
      }
      bake(null, 0.5);
      // Below the fold of the belt line and along the split.
      const fold = Array.from({ length: 81 }, (_, k) => { const s = L * k / 80; return [px(s), py(body.shoulder(s) - 0.004)]; });
      soft(g, (c) => trace(c, fold), 22, 0.1);
      soft(g, (c) => { c.moveTo(0, py(0.556)); c.lineTo(ATLAS.w, py(0.556)); }, 16, 0.14);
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
    } else if (id === 'valkor') {
      const black = '#0d0e10', graphite = '#1a1c1f', copper = '#c4682c', light = '#d9dcdf';
      // Livery: a graphite wedge that grows from the vent behind the front wheel to the tail, a copper line over it that breaks off twice;
      // two graphite bands with a copper edge along bonnet and boot. Shapes only: the atlas is mirrored.
      if (layer.flank) {
        const N = 60, z0 = 0.86, z1 = -2.2, base = (t) => 0.36 + 0.33 * t * t, wide = (t) => 0.02 + 0.2 * t;
        const band = (t0, t1, lo, hi, style) => {
          const lower = [], upper = [];
          for (let i = 0; i <= N; i++) { const t = t0 + (t1 - t0) * i / N; for (const [list, y] of [[lower, lo(t)], [upper, hi(t)]]) list.push([side(z0 + (z1 - z0) * t - (y - base(t)) * 0.8), py(y)]); }
          poly([...lower, ...upper.reverse()], style);
        };
        band(0, 1, (t) => base(t) - wide(t), base, graphite);
        for (const [a, b] of [[0.02, 0.4], [0.42, 0.52], [0.54, 1]]) band(a, b, (t) => base(t) + 0.012, (t) => base(t) + 0.026, copper);
        const top = (x, x1, c) => { g.fillStyle = c; g.fillRect(0, ty(x), ATLAS.w, ty(x1) - ty(x)); };
        top(0.1, 0.3, graphite); top(0.312, 0.324, copper);
      }
      // Lower edge all round: behind the splitter, the sills and the black corners of the tail.
      g.fillStyle = black;
      g.fillRect(0, py(0.212), side(d.axle + arch), ATLAS.split - py(0.212));
      g.fillRect(side(sF), py(0.25), side(sR) - side(sF), ATLAS.split - py(0.25));
      g.fillRect(side(-d.axle - arch), py(0.285), ATLAS.w - side(-d.axle - arch), ATLAS.split - py(0.285));
      bake(null, 0.5);
      // Under the wipers, along the foot of the screen.
      const foot = Array.from({ length: 15 }, (_, i) => i / 14 * 0.74);
      poly([...foot.map((x) => [tx(cowlEdge(d, x)), ty(x)]), ...foot.reverse().map((x) => [tx(cowlEdge(d, x) - 0.16), ty(x)])], black);
      if (layer.stickers) {
        let [x, y, w, h] = ATLAS_DECALS.banner;
        g.fillStyle = black; g.fillRect(x, y, w, h);
        g.fillStyle = copper; g.fillRect(x, y + h - 8, w, 4);
        text('V A L K O R', x + w / 2, y + h / 2 - 2, 42, light, 1.2);
        [x, y, w, h] = ATLAS_DECALS.wing;
        g.fillStyle = black; round(g, x + 2, y + 6, w - 4, h - 12, 8); g.fill();
        poly([[x + 2, y + 6], [x + 66, y + 6], [x + 48, y + h - 6], [x + 2, y + h - 6]], copper);
        for (const o of [0, 13]) poly([[x + 12, y + 14 + o], [x + 28, y + 27 + o], [x + 44, y + 14 + o], [x + 44, y + 20 + o], [x + 28, y + 33 + o], [x + 12, y + 20 + o]], black); // chevrons
        text('TWIN TURBO SIX', x + 188, y + h / 2, 24, light, 0.95);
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
      } else valance(0.25, black);
      bake(null, 0.5);
      // Cowl under the windscreen wipers, along the foot of the screen.
      const foot = Array.from({ length: 15 }, (_, k) => k / 14 * 0.7);
      poly([...foot.map((x) => [tx(cowlEdge(d, x)), ty(x)]), ...foot.reverse().map((x) => [tx(cowlEdge(d, x) - 0.16), ty(x)])], black);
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
      const black = '#0d0e10', white = '#f3f2ee';
      const at = (pts) => pts.map(([z, y]) => [side(z), py(y)]);
      // Livery in black and white over the base colour, so it reads on any paint. Race numbers and sponsors are stickers (ART.proSheet): the
      // atlas is shared by both mirrored halves, text would read backwards. Two broad bands along bonnet, roof and boot, and one that climbs
      // from the door over the rear wheel with a thin line in front of it.
      if (layer.flank) {
        const slash = (z0, z1, style) => poly(at([[z0, 0.28], [z1, 0.28], [z1 - 0.42, 1.0], [z0 - 0.42, 1.0]]), style);
        slash(-0.6, -0.66, white); slash(-0.7, -1.02, black); slash(-1.06, -1.12, white);
        g.fillStyle = black; g.fillRect(0, ty(0.085), ATLAS.w, ty(0.4) - ty(0.085));
        g.fillStyle = white; for (const x of [0.06, 0.414]) g.fillRect(0, ty(x), ATLAS.w, ty(0.011) - ty(0));
      }
      // Lower edge all round: the piece under the rear bumper up to its step, the strip behind the sills and the one behind the chin spoiler.
      poly([...at([[-1.7, 0.384], [-1.82, 0.384], [-2.0, 0.391], [-2.2, 0.397]]), [px(L - 0.9), py(0.4)], [ATLAS.w, py(0.401)], [ATLAS.w, ATLAS.split], [side(-1.7), ATLAS.split]], black);
      g.fillStyle = black;
      g.fillRect(side(sF), py(0.283), side(sR) - side(sF), ATLAS.split - py(0.283));
      g.fillRect(0, py(0.232), side(d.axle + arch), ATLAS.split - py(0.232));
      // The lips of the wheel openings go black where the end of the sill or of the chin spoiler meets them.
      for (const [z, y] of [[d.axle + arch, 0.262], [sF, 0.296], [sR, 0.296]]) g.fillRect(side(z) - px(0.024), py(y), px(0.048), ATLAS.split - py(y));
      bake(null, 0.5);
      // Under the character line and below the fold of the belt.
      const waist = body.creases.find((c) => c.name === 'waist'), over = Array.from({ length: 61 }, (_, i) => { const z = 0.8 - 2.5 * i / 60; return [side(z), py(waist.at(z) - 0.012)]; });
      soft(g, (c) => trace(c, over), 26, 0.1);
      // Under the wipers, along the foot of the screen.
      const foot = Array.from({ length: 15 }, (_, i) => i / 14 * 0.7);
      poly([...foot.map((x) => [tx(cowlEdge(d, x)), ty(x)]), ...foot.reverse().map((x) => [tx(cowlEdge(d, x) - 0.16), ty(x)])], black);
    }
    // Shade toward the sills. Dirt is a matter of the shader (setDirt).
    const shade = g.createLinearGradient(0, py(0.42), 0, ATLAS.split);
    shade.addColorStop(0, 'rgba(10,10,10,0)');
    shade.addColorStop(1, 'rgba(10,10,10,0.3)');
    g.fillStyle = shade;
    g.fillRect(0, py(0.42), ATLAS.w, ATLAS.split - py(0.42));
  }
}

/** Path through pts; `closed` joins the ends. */
function trace(g, pts, closed = false) {
  pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  if (closed) g.closePath();
}

/** Soft dark band around a path, `width` px in all, at most `alpha` dark in the middle (canvas blur is missing in Safari). */
function soft(g, path, width, alpha, rgb = '0,0,0') {
  const N = 7;
  g.strokeStyle = `rgba(${rgb},${(1 - (1 - alpha) ** (1 / N)).toFixed(4)})`;
  for (let k = 1; k <= N; k++) { g.lineWidth = width * k / N; g.beginPath(); path(g); g.stroke(); }
}

/** Front edge of the black panel between bonnet and windscreen at distance x from the middle: it follows the foot of the screen. */
function cowlEdge(d, x) {
  const { front, a } = d.cabin.base;
  return front + (a[1] - front) * (x / a[0]) ** 2 + 0.1 * (1 - 0.35 * Math.min(1, x / (a[0] - 0.02)) ** 4);
}

/**
 * Panel gaps per car in metres, for the left half: `on: 'flank'` are [s, y] points (s along the outline from the nose),
 * `on: 'top'` [z, x] points in the plan view. `r` rounds the corners, `closed` joins the ends. `bonnet` marks the
 * bonnet's own line, from the middle of the nose back to the cowl: together with the edge of the cowl it is the loop that
 * js/car/carPaint.js can open or turn into carbon. Keep that line on the top of the skin, behind the rounded nose edge.
 */
const GAPS = {
  /** Doors, bumpers, bonnet, hatch and fuel flap. */
  kaido86({ end, f, d, arch, body }) {
    // The bonnet ends just behind the edge over the lamps and runs close beside the fold of the wings.
    const v = new THREE.Vector3(), edge = (s, dz, dx) => { body.round(s, Math.PI / 2, v); return [v.z - dz, Math.max(0, v.x - dx)]; };
    const nose = Array.from({ length: 9 }, (_, k) => edge(k * 0.072, 0.014, 0)), wing = [1.72, 1.55, 1.35, 1.1, 0.9].map((z) => edge(body.outline.sAtZ(z), 0, 0.05));
    // Where the gaps of the flank come over the fold: the line on top goes on from there.
    const over = (s) => { const [z, x] = edge(s, 0, 0); return [[z, x + 0.03], [z, x - 0.03]]; };
    return [
      { on: 'flank', pts: [f(0.692, 0.9), f(0.692, 0.76), f(0.6965, 0.66), f(0.6965, 0.54), f(0.685, 0.36), f(0.655, 0.272),
        f(-0.47, 0.272), f(-0.53, 0.36), f(-0.5375, 0.54), f(-0.5375, 0.9)], r: 0.05 },
      { on: 'top', pts: [...over(f(0.692, 0)[0]), [0.66, 0.705]], r: 0.05 },
      { on: 'top', pts: [...over(f(-0.5375, 0)[0]), [-0.5375, 0.7]] },
      // Bumpers: the joint over the shelf and two grooves.
      ...[0.5535, 0.499, 0.355].map((y) => ({ on: 'flank', pts: [[0, y], f(d.axle + 0.25, y)] })),
      ...[0.5535, 0.499, 0.355].map((y) => ({ on: 'flank', pts: [[end, y], f(-d.axle - 0.25, y)] })),
      { on: 'flank', pts: [[end - 0.99, 0.5535], [end - 0.947, 0.606]] }, // end of the dark strip under the tail lamps
      // Hatch: over the lamps, up beside them and on to the corner of the glass.
      { on: 'flank', pts: [[end, 0.7615], [end - 0.95, 0.7615], [end - 0.95, 0.9]], r: 0.014 },
      { on: 'top', pts: [...over(end - 0.95), [-1.67, 0.722]], r: 0.025 },
      { on: 'flank', pts: [f(-1.475, 0.665), f(-1.475, 0.775), f(-1.605, 0.775), f(-1.605, 0.665)], r: 0.012, closed: true },
      { on: 'top', bonnet: true, pts: [...nose, edge(0.765, 0.022, 0.05), ...wing, [0.77, 0.71], [0.66, 0.655]], r: 0.03 },
    ];
  },
  /** Long doors, bumpers with the corners of the nose and tail, bonnet and boot lid. */
  brawlerV8({ end, f, d, arch, body }) {
    const v = new THREE.Vector3(), edge = (s, dz, dx) => { body.round(s, Math.PI / 2, v); return [v.z - dz, Math.max(0, v.x - dx)]; };
    // Where the gaps of the flank come over the edge of the top: the line on top goes on from there.
    const over = (s) => { const [z, x] = edge(s, 0, 0); return [[z, x + 0.03], [z, x - 0.03]]; };
    const nose = Array.from({ length: 10 }, (_, k) => edge(k * 0.066, 0.016, 0)), front = f(0.49, 0)[0], rear = f(-0.7, 0)[0], corner = 0.965, tail = end - 0.985;
    return [
      { on: 'flank', pts: [[front, 0.95], [front, 0.76], f(0.522, 0.62), f(0.505, 0.44), f(0.46, 0.312),
        f(-0.5, 0.312), f(-0.605, 0.44), f(-0.66, 0.65), [rear, 0.77], [rear, 0.97]], r: 0.09 },
      { on: 'top', pts: [...over(front), [0.44, 0.76]], r: 0.03 },
      { on: 'top', pts: [...over(rear), [-0.7, 0.76]] },
      // Bumper and fender: down from the corner of the bonnet beside the slot, then back to the wheel.
      { on: 'flank', pts: [[corner, 0.86], [corner, 0.6], [1.07, 0.535], f(d.axle + arch, 0.522)], r: 0.09 },
      // Bumper and quarter: down from the end of the boot edge, then forward to the wheel.
      { on: 'flank', pts: [[tail, 0.97], [tail, 0.6], [end - 1.1, 0.492], f(-d.axle - arch, 0.482)], r: 0.09 },
      // Boot lid: under the blade spoiler over the band, up beside it and round to the foot of the rear screen.
      { on: 'flank', pts: [[end, 0.8965], [end - 0.79, 0.8965], [end - 0.79, 0.97]], r: 0.03 },
      { on: 'top', pts: [...over(end - 0.79), [-2.2, 0.742], [-1.9, 0.79], [-1.72, 0.775]], r: 0.05 },
      { on: 'top', pts: [over(tail)[0], [over(tail)[0][0], 0.82], [-2.335, 0.765]], r: 0.01 }, // under the end of the blade spoiler to the corner of the boot lid
      { on: 'top', pts: [...over(corner), [2.09, 0.752]], r: 0.03 },
      { on: 'top', bonnet: true, pts: [...nose, [2.13, 0.742], [1.6, 0.765], [0.8, 0.79], [0.58, 0.785], [0.45, 0.72]], r: 0.05 },
    ];
  },
  /** Long doors, wings, bumpers, sills, bonnet, boot lid and fuel flap. */
  raijinGt({ end, f, d, arch, body }) {
    // The gaps of the bumpers follow the steps that are pressed into the skin there, at the foot of each step.
    const step = (name, s0, s1, off) => { const y = profile(d.creases.find((c) => c.name === name).line), o = {}; return Array.from({ length: 25 }, (_, k) => { const s = s0 + (s1 - s0) * k / 24; return [s, y(body.outline.at(s, o).z) + off]; }); };
    return [
      { on: 'flank', pts: [f(0.62, 0.95), f(0.7, 0.8), f(0.735, 0.66), f(0.72, 0.4), f(0.665, 0.285),
        f(-0.44, 0.285), f(-0.575, 0.42), f(-0.6, 0.66), f(-0.575, 0.97)], r: 0.1 },
      { on: 'flank', pts: step('front bumper', 0, body.outline.sAtZ(1.6), 0.006) },
      { on: 'flank', pts: step('rear bumper', body.outline.sAtZ(-1.5), end, 0.006) },
      { on: 'flank', pts: [[end - 0.5, 0.99], [end - 0.5, 0.925], [end - 0.35, 0.885], [end - 0.345, 0.686]], r: 0.035 },
      { on: 'flank', pts: [f(-1.4, 0.775), f(-1.4, 0.895), f(-1.53, 0.895), f(-1.53, 0.775)], r: 0.025, closed: true },
      { on: 'top', bonnet: true, pts: [[2.1, 0], [2.09, 0.5], [2.01, 0.67], [0.86, 0.775], [0.74, 0.765], [0.66, 0.72]], r: 0.06 },
      { on: 'top', pts: [[-1.875, 0], [-1.865, 0.64], [-1.98, 0.675], [-2.16, 0.6], [-2.25, 0.505], [-2.335, 0.5]], r: 0.05 },
    ];
  },
  /** Long doors, a bonnet that reaches over the lamps, bumpers, boot lid and fuel flap. */
  valkor({ end, f, d, arch, body }) {
    const v = new THREE.Vector3(), edge = (s, dz, dx) => { body.round(s, Math.PI / 2, v); return [v.z - dz, Math.max(0, v.x - dx)]; };
    // Where the gaps of the flank come over the edge of the top: the line on top goes on from there.
    const over = (s) => { const [z, x] = edge(s, 0, 0); return [[z, x + 0.03], [z, x - 0.03]]; };
    const nose = Array.from({ length: 10 }, (_, k) => edge(k * 0.075, 0.018, 0)), lid = end - 0.71;
    return [
      { on: 'flank', pts: [f(0.68, 0.97), f(0.735, 0.87), f(0.75, 0.76), f(0.75, 0.4), f(0.725, 0.262),
        f(-0.42, 0.262), f(-0.53, 0.36), f(-0.625, 0.62), f(-0.625, 0.82), f(-0.6, 1.0)], r: 0.08 },
      // Bumper and fender: from the lamp back to the wheel; bumper and quarter: from the tail lamp forward to the wheel.
      { on: 'flank', pts: [[1.045, 0.72], [1.075, 0.66], f(d.axle + arch, 0.6)], r: 0.04 },
      { on: 'flank', pts: [[end - 1.1, 0.865], [end - 1.12, 0.78], [end - 1.22, 0.69], f(-d.axle - arch + 0.03, 0.64)], r: 0.09 },
      { on: 'flank', pts: [f(-1.52, 0.815), f(-1.52, 0.92), f(-1.645, 0.92), f(-1.645, 0.815)], r: 0.028, closed: true },
      // Boot lid: under the plate, up through the lamps and round to the foot of the rear screen.
      { on: 'flank', pts: [[end, 0.612], [end - 0.56, 0.612], [lid, 0.72], [lid, 1.04]], r: 0.07 },
      { on: 'top', pts: [...over(lid), [-2.2, 0.62], [-2.02, 0.65], [-1.92, 0.685], [-1.8, 0.7]], r: 0.05 },
      { on: 'top', bonnet: true, pts: [...nose, [1.86, 0.65], [1.6, 0.705], [1.2, 0.735], [0.9, 0.73], [0.66, 0.71]], r: 0.06 },
    ];
  },
};

/** Points of a line with its corners rounded by about r metres; a closed line ends where it starts. */
function rounded(pts, r, closed) {
  if (!r) return closed ? [...pts, pts[0]] : pts;
  const n = pts.length, out = [];
  const toward = (a, b) => {
    const t = Math.min(0.48, r / Math.hypot(b[0] - a[0], b[1] - a[1]));
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  };
  for (let i = 0; i < n; i++) {
    const p = pts[i];
    if (!closed && (i === 0 || i === n - 1)) { out.push(p); continue; }
    const a = toward(p, pts[(i + n - 1) % n]), b = toward(p, pts[(i + 1) % n]);
    for (let k = 0; k <= 8; k++) {
      const t = k / 8, u = 1 - t, at = (c) => u * u * a[c] + 2 * u * t * p[c] + t * t * b[c];
      out.push([at(0), at(1)]);
    }
  }
  if (closed) out.push(out[0]);
  return out;
}

/** Gap lines of car `id` on this body as polylines in metres: { on, pts, bonnet }. Empty for a car without an entry in GAPS. */
export function gapLines(body, id) {
  const d = body.d, end = body.outline.length;
  const lines = GAPS[id]?.({ end, d, body, arch: d.arch, f: (z, y) => [body.outline.sAtZ(z), y] }) ?? [];
  return lines.map((g) => ({ on: g.on, bonnet: !!g.bonnet, pts: rounded(g.pts, g.r, g.closed) }));
}

/** mm: how far from a line the gap map knows the distance. */
export const GAP_RANGE = 24;
const LOOP_RANGE = 12;           // mm over which the inside of the bonnet turns from 0 to 1, half on each side of its edge
const GAP_W = ATLAS.w / 2, GAP_H = ATLAS.h / 2; // distances are straight ramps: half the size of the paint map is exact enough
const TOP_ROW = 276;             // first row of the plan view; the rows above the middle line (x < 0) keep blurred levels clean
const fields = new Map();

/**
 * Where the panel gaps are, as distances (same layout as the paint map, half its size), read by js/car/carPaint.js.
 * Red: mm to the nearest line, 128 on the line, 127 steps for GAP_RANGE, below 128 on its other side. With a sign the
 * value runs straight through the line, so its edge stays sharp between two texels. Where the sides of two lines meet, the
 * sign jumps; blue tells that apart: the distance without a sign, 1 on a line and 0 from GAP_RANGE on.
 * Green: 1 inside the bonnet, 0 outside. One texture per car, for every model of it: owners must not dispose it.
 * @returns {THREE.DataTexture}
 */
export function gapField(body, id) {
  const known = fields.get(id);
  if (known?.design === body.d) return known.texture;
  const n = GAP_W * GAP_H, L = body.outline.length, span = body.zMax - body.zMin, far = GAP_RANGE * GAP_RANGE;
  const near = new Float32Array(n).fill(far), sign = new Int8Array(n), out = new Uint8Array(n * 4);
  new Uint32Array(out.buffer).fill(0xff0000ff); // far from every line, outside the bonnet
  // Texel (i, j) in mm: flank [s, y], plan view [z, |x|]. Rows count from the top as on the paint canvas.
  const plan = ATLAS.h - ATLAS.split - 4, grid = {
    flank: { ku: L * 1000 / GAP_W, u0: 0, kv: -(ATLAS.yMax - ATLAS.yMin) * 2000 / ATLAS.split, v0: ATLAS.yMax * 1000, r0: 0, r1: TOP_ROW },
    top: { ku: -span * 1000 / GAP_W, u0: body.zMax * 1000, kv: ATLAS.xMax * 2000 / plan, v0: -(ATLAS.split + 2) / plan * ATLAS.xMax * 1000, r0: TOP_ROW, r1: GAP_H },
  };
  /** Lower the squared distances in `dist` around a polyline, up to `range` mm. */
  const stamp = (on, pts, range, dist, side) => {
    const { ku, u0, kv, v0, r0, r1 } = grid[on], top = on === 'top', most = range * range;
    for (let k = 1; k < pts.length; k++) {
      const ax = pts[k - 1][0] * 1000, ay = pts[k - 1][1] * 1000, bx = pts[k][0] * 1000 - ax, by = pts[k][1] * 1000 - ay, l2 = bx * bx + by * by;
      if (!l2) continue;
      const i0 = (Math.min(ax, ax + bx) - range - u0) / ku, i1 = (Math.max(ax, ax + bx) + range - u0) / ku;
      const j0 = (Math.min(ay, ay + by) - range - v0) / kv, j1 = (Math.max(ay, ay + by) + range - v0) / kv;
      const iA = Math.max(0, Math.floor(Math.min(i0, i1))), iB = Math.min(GAP_W, Math.ceil(Math.max(i0, i1))), jB = Math.min(r1, Math.ceil(Math.max(j0, j1)));
      let jA = Math.max(r0, Math.floor(Math.min(j0, j1)));
      if (top && jA < TOP_ROW + 12) jA = TOP_ROW;  // the mirrored rows see the lines at |x|
      for (let j = jA; j < jB; j++) {
        const y = (j + 0.5) * kv + v0, py = (top && y < 0 ? -y : y) - ay;
        for (let i = iA, at = j * GAP_W + iA; i < iB; i++, at++) {
          const px = (i + 0.5) * ku + u0 - ax, off = bx * py - by * px;
          if (off * off > most * l2) continue;             // a slanted line fills little of its box
          let t = (px * bx + py * by) / l2;
          t = t < 0 ? 0 : t > 1 ? 1 : t;
          const ex = px - bx * t, ey = py - by * t, q = ex * ex + ey * ey;
          if (q < dist[at]) { dist[at] = q; if (side) side[at] = off < 0 ? -1 : 1; }
        }
      }
    }
  };
  const lines = gapLines(body, id), byteOf = (at) => ((GAP_H - 1 - (at / GAP_W | 0)) * GAP_W + at % GAP_W) * 4; // the first row of a texture is the lowest one
  for (const { on, pts } of lines) stamp(on, pts, GAP_RANGE, near, sign);
  for (let at = 0; at < n; at++) {
    if (near[at] >= far) continue;
    const mm = Math.sqrt(near[at]), to = byteOf(at);
    out[to] = Math.round(128 + sign[at] * mm * 127 / GAP_RANGE); out[to + 2] = Math.round(255 * (1 - mm / GAP_RANGE));
  }

  const bonnet = lines.find((g) => g.bonnet);
  if (bonnet) {
    // Closed under the edge of the cowl.
    const loop = [...bonnet.pts], from = loop[loop.length - 1][1], { ku, u0, kv, v0 } = grid.top, most = LOOP_RANGE * LOOP_RANGE;
    for (let k = 1; k <= 12; k++) { const x = from * (1 - k / 12); loop.push([cowlEdge(body.d, x) - 0.1, x]); }
    const edge = near.fill(most);
    stamp('top', loop, LOOP_RANGE, edge, null);
    for (let j = TOP_ROW; j < GAP_H; j++) {
      // Even-odd filling along the row; the middle line closes the loop.
      const x = Math.abs((j + 0.5) * kv + v0) / 1000, cross = [];
      for (let k = 1; k < loop.length; k++) {
        const [z0, x0] = loop[k - 1], [z1, x1] = loop[k];
        if (x0 > x !== x1 > x) cross.push(((z0 + (z1 - z0) * (x - x0) / (x1 - x0)) * 1000 - u0) / ku - 0.5);
      }
      cross.sort((p, q) => p - q);
      let c = 0;
      for (let i = 0; i < GAP_W; i++) {
        while (c < cross.length && cross[c] <= i) c++;
        const at = j * GAP_W + i, inside = c % 2 === 1;
        if (inside || edge[at] < most) out[byteOf(at) + 1] = Math.round(127.5 + (inside ? 127.5 : -127.5) * Math.sqrt(edge[at]) / LOOP_RANGE);
      }
    }
  }
  const texture = new THREE.DataTexture(out, GAP_W, GAP_H);
  texture.minFilter = THREE.LinearMipmapLinearFilter; texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true; texture.anisotropy = 8; texture.needsUpdate = true;
  fields.set(id, { design: body.d, texture });
  return texture;
}

const round = (g, x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, r); };

/** Fine grid of reflector prisms over a lamp picture. */
function prisms(g, w, h) {
  g.strokeStyle = 'rgba(30,0,0,0.28)'; g.lineWidth = 1.5;
  for (let x = 4; x < w; x += 8) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
}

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

/**
 * Picture of the light loops (lightLoop() in lamps.js), 512 x 128: the upper half runs across the glowing tube, the lower one is the smoked pane
 * inside with fine ribs, its right end one plain colour for side markers and reflectors.
 */
const loopPicture = (tube, pane, rib, plain) => canvasTexture(512, 128, (g, w, h) => {
  const k = g.createLinearGradient(0, 0, 0, h / 2);
  tube.forEach((c, i) => { k.addColorStop(i / 2 / (tube.length - 1), c); k.addColorStop(1 - i / 2 / (tube.length - 1), c); });
  g.fillStyle = k; g.fillRect(0, 0, w, h / 2);
  g.fillStyle = pane; g.fillRect(0, h / 2, w, h / 2);
  g.fillStyle = rib; for (let y = h / 2 + 7; y < h - 4; y += 9) g.fillRect(0, y, w, 3);
  g.fillStyle = plain; g.fillRect(w * 0.93, h / 2, w * 0.07, h / 2);
});

/** Textures for patches; drawn once per car type. All are used as colour and as emission map. */
export const ART = {
  /** Lamps built in lamps.js: reflector bowl or red outer ring in the left cell, the lens in the right one; *Glow is the lit part only. */
  lampHead: () => lampPicture('#8d949b',
    (disc, rays) => { disc(1.02, [[0, '#70777e'], [0.35, '#9aa2a9'], [0.75, '#c9cfd4'], [1, '#e6eaed']]); rays(18, 0.2, 1, 3, 'rgba(30,36,42,0.5)'); },
    (disc) => disc(1.02, [[0, '#e8f0f6'], [0.5, '#9fb0bd'], [0.82, '#3d4a55'], [1, '#12171c']])),
  lampHeadGlow: () => lampPicture('#000',
    (disc, rays) => { disc(1.02, [[0, '#ffffff'], [0.4, '#9a9a9a'], [1, '#4c4c4c']]); rays(18, 0.2, 1, 3, 'rgba(0,0,0,0.45)'); },
    (disc) => disc(1.02, [[0, '#ffffff'], [0.7, '#f0f0f0'], [0.9, '#6a6a6a'], [1, '#1c1c1c']]), true),
  /** Metal of the Raijin's chrome parts: plain at the left, then the colours of heat towards the edge of an exhaust tip. */
  chromeHeat: () => canvasTexture(256, 4, (g, w, h) => {
    const k = g.createLinearGradient(0, 0, w, 0);
    for (const [at, c] of [[0, '#ffffff'], [0.1, '#ffffff'], [0.3, '#f3dfb4'], [0.45, '#d9a869'], [0.58, '#a4688c'], [0.72, '#5a6ec4'], [0.86, '#6fa3d6'], [1, '#b9c6cf']]) k.addColorStop(at, c);
    g.fillStyle = k; g.fillRect(0, 0, w, h);
  }),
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
  /** Kaido tail: red prisms, u 0 to 0.75 the main lamp, the rest the small inner one; *Glow has a bulb behind each. */
  kaidoTail: () => canvasTexture(512, 128, (g, w, h) => {
    g.fillStyle = '#7d0c0c'; g.fillRect(0, 0, w, h);
    for (const [x, r] of [[192, 170], [448, 80]]) { const k = g.createRadialGradient(x, 60, 4, x, 60, r); k.addColorStop(0, 'rgba(214,44,36,0.95)'); k.addColorStop(1, 'rgba(120,10,12,0)'); g.fillStyle = k; g.fillRect(x < 384 ? 0 : 384, 0, x < 384 ? 384 : 128, h); }
    prisms(g, w, h);
  }),
  kaidoTailGlow: () => canvasTexture(512, 128, (g, w, h) => {
    g.fillStyle = '#260101'; g.fillRect(0, 0, w, h);
    for (const [x, r] of [[192, 190], [448, 80]]) { const k = g.createRadialGradient(x, 60, 4, x, 60, r); k.addColorStop(0, '#ff6a44'); k.addColorStop(0.3, '#ee2210'); k.addColorStop(1, '#4a0202'); g.fillStyle = k; g.fillRect(x < 384 ? 0 : 384, 0, x < 384 ? 384 : 128, h); }
    prisms(g, w, h);
  }),
  /** Brawler tail: glowing tubes around dark panes; *Glow is the lit part. */
  brawlerTail: () => loopPicture(['#4c0708', '#9c1614', '#c9302a'], '#12080a', '#240a0c', '#a81210'),
  brawlerTailGlow: () => loopPicture(['#7a0802', '#f42410', '#ff6a40'], '#0b0101', '#1c0302', '#3a0402'),
  /** Valkor tail: a bright red bar in smoked glass; *Glow is the lit part. */
  valkorTail: () => loopPicture(['#5a0808', '#b51b16', '#e23a30'], '#16090b', '#2a0c0f', '#a81210'),
  valkorTailGlow: () => loopPicture(['#8a0a02', '#ff2a12', '#ff7a50'], '#0b0101', '#1c0302', '#3a0402'),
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
