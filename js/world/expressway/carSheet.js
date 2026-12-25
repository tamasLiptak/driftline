// The picture the traffic wears: side, front, rear and top of every vehicle, drawn in metres on one sheet, and a second sheet that
// says what each spot is (red: paint, takes the colour of the car; green: tail lamp; blue: headlamp; both: glass). No real makes, names or signs.
import * as THREE from 'three';

const WIDE = 2048, HIGH = 2048;
export const BLACK = '#101113', GLASS = '#1d2226';

/** Outlines in m, looking toward +x, on the ground at y = 0. shell: [half length, half width]; belt: top of the lower body along x; house: feet and top of
 *  the cabin along x, height, half widths; axles; r: wheel. */
export const CARS = {
  saloon: { L: 2.28, W: 0.885, H: 1.45, sill: 0.2, r: 0.325, axles: [1.36, -1.35], belt: [[-2.28, 0.98], [-1.5, 1.0], [0.2, 0.93], [1.05, 0.9], [1.8, 0.8], [2.28, 0.68]], house: [-1.72, 1.12, -0.98, 0.18, 1.44, 0.8, 0.6], corner: [0.42, 0.3], bow: 0.12, nose: 0.13, tail: 0.07 },
  hatch: { L: 1.98, W: 0.855, H: 1.5, sill: 0.21, r: 0.305, axles: [1.24, -1.22], belt: [[-1.98, 1.0], [-1.2, 0.99], [0.3, 0.93], [1.0, 0.9], [1.6, 0.8], [1.98, 0.66]], house: [-1.86, 1.12, -1.52, 0.1, 1.485, 0.785, 0.62], corner: [0.4, 0.3], bow: 0.1, nose: 0.13, tail: 0.05 },
  kei: { L: 1.86, W: 0.8, H: 1.72, sill: 0.2, r: 0.29, axles: [1.3, -1.3], belt: [[-1.86, 0.98], [0.98, 0.97], [1.36, 0.95], [1.86, 0.84]], house: [-1.83, 1.42, -1.72, 0.78, 1.7, 0.785, 0.72], corner: [0.24, 0.22], bow: 0.06, nose: 0.07, tail: 0.02 },
  tall: { L: 2.32, W: 0.94, H: 1.75, sill: 0.27, r: 0.365, axles: [1.38, -1.36], belt: [[-2.32, 1.13], [-1.4, 1.13], [0.3, 1.09], [1.05, 1.07], [1.85, 1.0], [2.32, 0.86]], house: [-2.2, 1.2, -1.78, 0.3, 1.72, 0.86, 0.68], corner: [0.42, 0.3], bow: 0.1, nose: 0.11, tail: 0.05 },
  van: { L: 2.55, W: 0.95, H: 2.3, sill: 0.24, r: 0.34, axles: [1.62, -1.45], belt: [[-2.55, 1.15], [1.4, 1.13], [1.95, 1.08], [2.55, 0.9]], house: [-2.52, 2.2, -2.46, 1.3, 2.28, 0.93, 0.86], corner: [0.26, 0.24], bow: 0.08, nose: 0.08, tail: 0.015 },
  bus: { L: 5.6, W: 1.24, H: 3.15, sill: 0.32, r: 0.5, axles: [3.05, -3.1], belt: [[-5.6, 1.3], [5.6, 1.3]], house: [-5.58, 5.56, -5.5, 5.36, 3.1, 1.235, 1.17], corner: [0.3, 0.26], bow: 0.07, nose: 0.015, tail: 0.015 },
  cab: { L: 1.15, W: 1.23, H: 3.05, sill: 0.45, r: 0.5, axles: [0.05], belt: [[-1.15, 1.75], [1.15, 1.72]], house: [-1.14, 1.12, -1.1, 0.84, 3.0, 1.22, 1.12], corner: [0.26, 0.24], bow: 0.1, nose: 0.03, tail: 0.0 },
};
export const beltAt = (c, x) => { const b = c.belt; for (let i = 1; i < b.length; i++) if (x <= b[i][0]) { const [a, p] = b[i - 1], [e, q] = b[i], t = Math.max(0, (x - a) / (e - a)), s = t * t * (3 - 2 * t); return p + (q - p) * (0.6 * t + 0.4 * s); } return b.at(-1)[1]; };

/** Places on the sheet, px: [x, y, w, h, px per m]. */
const AT = {};
{
  let x = 0, y = 0, tall = 0;
  const put = (name, wm, hm, k) => { const w = Math.ceil(wm * k), h = Math.ceil(hm * k); if (x + w > WIDE) { x = 0; y += tall + 4; tall = 0; } AT[name] = [x, y, w, h, k]; x += w + 4; tall = Math.max(tall, h); };
  for (const [name, k] of [['saloon', 140], ['hatch', 140], ['tall', 130], ['kei', 140], ['van', 110], ['bus', 72], ['cab', 86]]) {
    const c = CARS[name];
    put(`${name}-side`, 2 * c.L, c.H, k); put(`${name}-front`, 2 * c.W, c.H, k); put(`${name}-rear`, 2 * c.W, c.H, k); put(`${name}-top`, 2 * c.L, c.W, Math.min(70, k));
  }
  for (const k of ['A', 'B', 'C']) put(`rim${k}`, 1, 1, 196); for (const k of ['A', 'B', 'C']) put(`turn${k}`, 1, 1, 196);
  put('logo-van', 1.6, 0.62, 110); put('logo-bus', 2.6, 0.3, 84); put('lamps', 0.46, 0.17, 160); put('tank-side', 11.6, 2.3, 66); put('box-side', 12.4, 2.75, 66); put('box-rear', 2.5, 2.75, 92); put('white', 1, 1, 24); put('dark', 1, 1, 24);
  if (y + tall > HIGH) throw new Error(`carSheet.js: the sheet is too small: ${y + tall}`);
}
/** From a rim to its picture in motion, in u. */
export const TURN = (AT.turnA[0] - AT.rimA[0]) / WIDE;
if (['B', 'C'].some((k) => AT[`turn${k}`][0] - AT[`rim${k}`][0] !== AT.turnA[0] - AT.rimA[0]) || AT.turnC[1] !== AT.rimA[1]) throw new Error('carSheet.js: the rims must stand in one row');
/** uv of a spot given in the measures of its picture, 0..1 from the lower left corner. */
export function sheetUv(name, u, v) { const [x, y, w, h] = AT[name]; return [(x + 1 + Math.min(1, Math.max(0, u)) * (w - 2)) / WIDE, 1 - (y + 1 + (1 - Math.min(1, Math.max(0, v))) * (h - 2)) / HIGH]; }

/** Draws on both sheets at once; x to the right, y up, in m. */
class Pen {
  constructor(a, b) { this.a = a; this.b = b; }
  on(name, wm, fn) {
    const [x, y, w, h, k] = AT[name];
    for (const g of [this.a, this.b]) { g.save(); g.beginPath(); g.rect(x - 1, y - 1, w + 2, h + 2); g.clip(); g.translate(x, y + h); g.scale(w / wm, -k); }
    fn(this, wm, h / k);
    for (const g of [this.a, this.b]) g.restore();
  }
  /** kind: paint, plain, tail, head; null leaves the second sheet as it is. */
  path(draw, color, kind = 'plain', line = 0) {
    for (const [g, c] of [[this.a, color], [this.b, kind && { paint: '#f00', glass: '#00f0f0', plain: '#000', tail: '#0f0', head: '#00f' }[kind]]]) {
      if (!c) continue; g.beginPath(); draw(g); if (line) { g.lineWidth = line; g.lineJoin = g.lineCap = 'round'; g.strokeStyle = c; g.stroke(); } else { g.fillStyle = c; g.fill(); }
    }
    return this;
  }
  rect(x0, y0, x1, y1, color, kind, r = 0) { return this.path((g) => g.roundRect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0), r), color, kind); }
  poly(pts, color, kind, r = 0, line = 0) {
    return this.path((g) => {
      if (!r) { pts.forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p))); g.closePath(); return; }
      const n = pts.length, mid = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]; g.moveTo(...mid(pts[n - 1], pts[0])); for (let i = 0; i < n; i++) g.arcTo(...pts[i], ...mid(pts[i], pts[(i + 1) % n]), r); g.closePath();
    }, color, kind, line);
  }
  disc(x, y, r, color, kind, line = 0) { return this.path((g) => g.arc(x, y, r, 0, 7), color, kind, line); }
  /** A gap in the paint: dark, with the light edge beside it. */
  gap(pts, w = 0.011) { this.path((g) => pts.forEach((p, i) => (i ? g.lineTo(p[0] + 0.008, p[1] + 0.004) : g.moveTo(p[0] + 0.008, p[1] + 0.004))), 'rgba(255,255,255,0.9)', null, w * 0.7); return this.path((g) => pts.forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p))), 'rgba(12,12,14,0.82)', null, w); }
  shade(x0, y0, x1, y1, stops) { const g = this.a, l = g.createLinearGradient(x0, y0, x1, y1); for (const [t, c] of stops) l.addColorStop(t, c); g.fillStyle = l; g.fillRect(-20, -1, 40, 8); return this; }
  text(s, x, y, size, color, { weight = 800, wide = 1, flip = 1 } = {}) { const g = this.a; g.save(); g.translate(x, y); g.scale(size / 100 * wide * flip, -size / 100); g.font = `${weight} 100px "Barlow Condensed", "Arial Narrow", Arial, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = color; g.fillText(s, 0, 0); g.restore(); return this; }
}

/** A pane with its rubber, a dim cabin behind it and the sky in it. */
function pane(p, pts, r = 0.05, trim = 0.03) {
  p.poly(pts, BLACK, 'plain', r); p.poly(pts, BLACK, 'plain', r, trim);
  p.poly(pts, GLASS, 'glass', r);
  const ys = pts.map((q) => q[1]), g = p.a, l = g.createLinearGradient(0, Math.min(...ys), 0, Math.max(...ys)); l.addColorStop(0, 'rgba(0,0,0,0.55)'); l.addColorStop(0.55, 'rgba(0,0,0,0.15)'); l.addColorStop(1, 'rgba(120,140,155,0.16)');
  g.save(); g.beginPath(); pts.forEach((q, i) => (i ? g.lineTo(...q) : g.moveTo(...q))); g.closePath(); g.clip(); g.fillStyle = l; g.fillRect(-20, -1, 40, 8); return () => g.restore();
}
const seat = (p, x, y, w = 0.26) => { p.a.fillStyle = 'rgba(4,4,5,0.75)'; p.a.beginPath(); p.a.roundRect(x - w / 2, y - 0.6, w, 0.62, 0.07); p.a.roundRect(x - w * 0.3, y + 0.04, w * 0.6, 0.17, 0.05); p.a.fill(); };
function plate(p, x, y, k, trade = false) {
  const w = 0.33, h = 0.165, ink = trade ? '#e9efe6' : '#1d4a36';
  p.rect(x - w / 2 - 0.012, y - h / 2 - 0.012, x + w / 2 + 0.012, y + h / 2 + 0.012, '#15161a', 'plain', 0.01); p.rect(x - w / 2, y - h / 2, x + w / 2, y + h / 2, trade ? '#1f5a3e' : '#dcdedb', 'plain', 0.012);
  p.text(`${k} 3${k.length}0`, x, y + 0.05, 0.05, ink); p.text(`${17 + k.length * 7}-${20 + k.charCodeAt(0) % 70}`, x + 0.01, y - 0.026, 0.105, ink);
}
function tailLamp(p, x0, y0, x1, y1, r = 0.04) {
  p.rect(x0, y0, x1, y1, '#3a0a0a', 'plain', r); const w = x1 - x0, h = y1 - y0, e = 0.014;
  p.rect(x0 + e, y0 + e + h * 0.3, x1 - e, y1 - e, '#c21414', 'tail', r * 0.7);
  for (let i = 1; i < 6; i++) p.path((g) => { g.moveTo(x0 + w * i / 6, y0 + h * 0.36); g.lineTo(x0 + w * i / 6, y1 - e * 2); }, 'rgba(70,4,4,0.55)', null, 0.006);
  p.rect(x0 + e, y0 + e, x0 + w * 0.48, y0 + h * 0.28, '#b4642a', 'plain', r * 0.4); p.rect(x0 + w * 0.52, y0 + e, x1 - e, y0 + h * 0.28, '#a9adb0', 'plain', r * 0.4);
  p.path((g) => g.roundRect(x0 + e, y0 + e, w - 2 * e, h - 2 * e, r * 0.7), 'rgba(255,190,180,0.25)', null, 0.006);
}
/** Headlamp under one glass: dark bowl, a round lens, a smaller one, the indicator at the outer end. f: side the outer end is on. */
function headLamp(p, pts, lens, f) {
  p.poly(pts, '#33383c', 'plain', 0.05); p.poly(pts, '#5b6166', 'plain', 0.05, 0.012);
  const [x, y, r] = lens;
  p.disc(x, y, r * 1.35, '#8d9499', 'plain'); p.disc(x, y, r, '#eef3f6', 'head'); p.disc(x, y, r * 0.55, '#ffffff', 'head'); p.disc(x, y, r * 1.18, '#23272a', null, 0.008);
  p.disc(x - f * r * 2.6, y - 0.005, r * 0.62, '#c9d0d4', 'head'); p.disc(x + f * r * 2.3, y, r * 0.5, '#c07a2c', 'plain');
}

function side(p, c, name) {
  const { L, r, axles, sill, house: [b0, b1, t0, t1, top] } = c, big = name === 'bus' || name === 'cab', belt = (x) => beltAt(c, x), arch = r + (big ? 0.09 : 0.06);
  p.a.save(); p.a.translate(L, 0); p.b.save(); p.b.translate(L, 0);
  p.rect(-L, 0, L, c.H, '#ffffff', 'paint'); p.shade(0, 0.1, 0, 1.0, [[0, 'rgba(0,0,0,0.42)'], [0.35, 'rgba(0,0,0,0.13)'], [0.6, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,0)']]);
  // The crease and the shadow below it.
  const y1 = big ? 0.95 : belt(0) * 0.8; p.path((g) => { g.moveTo(-L, y1 + 0.03); g.lineTo(L, y1 - 0.05); }, 'rgba(0,0,0,0.12)', null, 0.05); p.path((g) => { g.moveTo(-L, y1 + 0.06); g.lineTo(L, y1 - 0.02); }, 'rgba(255,255,255,0.8)', null, 0.018);
  p.rect(-L, 0, L, sill + 0.075, '#17181a', 'plain');
  for (const x of axles) { p.disc(x, r, arch + 0.02, '#0b0b0c', 'plain'); if (name === 'tall') p.disc(x, r, arch + 0.03, '#1b1c1e', 'plain', 0.07); else p.disc(x, r, arch + 0.03, 'rgba(0,0,0,0.3)', null, 0.022); }
  if (name === 'bus') {
    for (const x0 of [-5.3, -3.62, -1.94, -0.26, 1.42, 3.1]) pane(p, [[x0, 1.5], [x0 + 1.56, 1.5], [x0 + 1.56, 2.68], [x0, 2.68]], 0.06)();
    pane(p, [[4.8, 0.55], [5.38, 0.55], [5.38, 2.68], [4.8, 2.68]], 0.05)(); p.gap([[5.09, 0.5], [5.09, 2.7]], 0.03);
    p.rect(-L, 1.02, L, 1.2, '#1f6f8a', 'plain'); p.rect(-L, 0.94, L, 0.985, '#e4a43a', 'plain'); for (const x of [-4.6, -1.9, -0.6, 0.7, 2]) p.gap([[x, 0.42], [x, 0.9], [x + 1.15, 0.9], [x + 1.15, 0.42]], 0.016);
    for (let x = -5; x < 5; x += 1.6) p.rect(x, 1.3, x + 0.1, 1.34, '#c06a1a', 'plain', 0.01);
  } else if (name === 'cab') {
    pane(p, [[-0.35, 1.72], [0.9, 1.6], [0.72, 2.62], [-0.35, 2.62]], 0.08)(); p.gap([[-0.45, 0.75], [-0.45, 2.7], [0.78, 2.7], [1.0, 1.5], [0.75, 0.98], [0.62, 0.75]], 0.018);
    p.rect(-0.34, 1.35, -0.12, 1.4, '#17181a', 'plain', 0.02); p.rect(-1.0, 0.5, -0.62, 1.1, '#1b1c1f', 'plain', 0.03); for (const y of [0.55, 0.85]) p.rect(0.55, y, 0.98, y + 0.05, '#2c2e31', 'plain'); p.rect(0.86, 1.18, 1.0, 1.24, '#c06a1a', 'plain', 0.02);
    p.path((g) => { g.moveTo(-1.15, 1.02); g.lineTo(1.15, 1.02); }, 'rgba(0,0,0,0.5)', null, 0.02);
  } else {
    // The glass follows the outline of the cabin; a black band holds the panes together.
    const at = (t, x0, x1) => x0 + (x1 - x0) * t, foot = (x) => belt(x) + 0.045, hi = top - 0.105, k = (hi - belt(0)) / (top - belt(0)), back = at(k, b0, t0), front = at(k, b1, t1), van = name === 'van';
    const rear = name === 'saloon' ? b0 + 0.34 : b0 + 0.16, pillar = name === 'saloon' ? -0.36 : name === 'kei' ? -0.2 : name === 'van' ? 0.55 : -0.3, last = { saloon: -1.12, hatch: -1.0, kei: -1.05, tall: -1.22, van: -0.75 }[name];
    if (van) {
      const undo = pane(p, [[pillar + 0.05, foot(0)], [b1 - 0.42, foot(1.6)], [front - 0.1, hi], [pillar + 0.05, hi]], 0.07); seat(p, 0.95, foot(0) + 0.38); undo();
      p.gap([[-2.32, 1.3], [-0.72, 1.3], [-0.72, 2.0], [-2.32, 2.0], [-2.32, 1.3]], 0.012); p.gap([[-2.4, 1.18], [pillar - 0.08, 1.18]], 0.02); p.gap([[-0.62, 0.34], [-0.62, 2.12], [pillar - 0.06, 2.12], [pillar - 0.06, 0.34]], 0.014);
    } else {
      const undo = pane(p, [[rear, foot(rear)], [b1 - 0.34, foot(b1 - 0.34)], [front - 0.06, hi], [back + (name === 'saloon' ? 0.12 : 0.08), hi]], 0.09); for (const x of [0.34, -0.72]) seat(p, x * (name === 'kei' ? 0.8 : 1), foot(0) + 0.24); undo();
      p.path((g) => { g.moveTo(rear + 0.05, foot(rear) - 0.012); g.lineTo(b1 - 0.36, foot(b1 - 0.36) - 0.012); }, name === 'kei' ? '#1b1c1e' : '#9da3a8', 'plain', 0.014);
      p.rect(pillar - 0.05, foot(0), pillar + 0.045, hi, '#0c0d0e', 'plain'); p.rect(last - 0.035, foot(last), last + 0.03, hi, '#0c0d0e', 'plain');
    }
    // Doors, handles, flap, repeater.
    const f = b1 - 0.36, yb = foot(0);
    p.gap([[f + 0.02, yb - 0.02], [f + 0.06, 0.62], [f - 0.02, sill + 0.09], [last + 0.42, sill + 0.09]]); p.gap([[pillar, yb - 0.02], [pillar - 0.01, sill + 0.09]]);
    if (!van) p.gap([[last, yb - 0.02], [last - 0.02, r * 2 + 0.1], [last + 0.12, r * 1.6], [last + 0.42, sill + 0.09]]);
    for (const x of van ? [pillar + 0.2, pillar - 0.28] : [pillar + 0.17, last + 0.2]) { p.rect(x - 0.1, yb - 0.17, x + 0.1, yb - 0.125, 'rgba(0,0,0,0.4)', null, 0.02); p.rect(x - 0.095, yb - 0.158, x + 0.095, yb - 0.118, '#f4f4f4', 'paint', 0.018); }
    p.disc(-L + 0.62, belt(-L + 0.6) - 0.17, 0.075, 'rgba(0,0,0,0.5)', null, 0.009); p.rect(axles[0] - arch - 0.2, belt(1) - 0.2, axles[0] - arch - 0.1, belt(1) - 0.17, '#c06a1a', 'plain', 0.01);
    // Bumper joints and the lamps that reach around the corners.
    const bf = belt(L), br = belt(-L); p.gap([[axles[0] + arch * 0.92, 0.55], [L, 0.56]]); p.gap([[axles[1] - arch * 0.92, 0.52], [-L, 0.53]]);
    if (name === 'kei' || van || name === 'tall') tailLamp(p, -L - 0.05, br - 0.05, -L + 0.12, br + 0.42, 0.03); else tailLamp(p, -L - 0.1, br - 0.25, -L + 0.3, br - 0.07, 0.04);
    p.poly([[L + 0.1, bf - 0.19], [L + 0.1, bf - 0.03], [L - 0.42, bf + 0.075], [L - 0.36, bf - 0.09]], '#33383c', 'plain', 0.04); p.poly([[L + 0.1, bf - 0.15], [L + 0.1, bf - 0.05], [L - 0.24, bf + 0.02], [L - 0.2, bf - 0.09]], '#5c6469', 'plain', 0.02); p.rect(L - 0.37, bf - 0.045, L - 0.3, bf + 0.035, '#c07a2c', 'plain', 0.02);
  }
  p.a.restore(); p.b.restore();
}

function front(p, c, name) {
  const { W, L, H, sill, house: [, , , , top, w0, w1] } = c, bf = beltAt(c, L), cowl = beltAt(c, c.house[1]);
  p.a.save(); p.a.translate(W, 0); p.b.save(); p.b.translate(W, 0);
  p.rect(-W, 0, W, H, '#ffffff', 'paint'); p.shade(0, 0.1, 0, 0.8, [[0, 'rgba(0,0,0,0.4)'], [0.5, 'rgba(0,0,0,0.08)'], [1, 'rgba(0,0,0,0)']]); p.rect(-W, 0, W, sill + 0.03, '#131416', 'plain');
  if (name === 'bus' || name === 'cab') {
    const lo = name === 'bus' ? 1.12 : 1.72, hi = name === 'bus' ? 2.62 : 2.68; pane(p, [[-w0 + 0.07, lo], [w0 - 0.07, lo], [w1 - 0.02, hi], [-w1 + 0.02, hi]], 0.12)();
    if (name === 'bus') { p.rect(-0.95, 2.72, 0.95, 3.02, '#0a0b0c', 'plain', 0.03); p.text('MINAMI 7', 0, 2.87, 0.25, '#ffb13a', { wide: 1.4 }); p.rect(-W, 0.94, W, 1.04, '#1f6f8a', 'plain'); }
    else { p.rect(-0.78, 0.92, 0.78, 1.5, '#17191b', 'plain', 0.05); for (let y = 1.0; y < 1.48; y += 0.09) p.rect(-0.72, y, 0.72, y + 0.035, '#53585c', 'plain'); p.rect(-W, 0.42, W, 0.86, '#e6e7e6', 'paint', 0.06); p.gap([[-W, 0.88], [W, 0.88]], 0.02); }
    for (const f of [-1, 1]) { p.rect(f * 0.62, 0.58, f * 1.08, 0.79, '#2a2e31', 'plain', 0.05); p.disc(f * 0.76, 0.685, 0.075, '#f0f4f6', 'head'); p.disc(f * 0.94, 0.685, 0.06, '#d5dbde', 'head'); p.rect(f * 1.09, 0.6, f * 1.17, 0.78, '#c07a2c', 'plain', 0.02); p.path((g) => { g.moveTo(f * 0.1, lo + 0.03); g.lineTo(f * 0.75, lo + 0.1); }, '#050505', 'plain', 0.022); }
    plate(p, 0, 0.6, 'MIN', true); p.a.restore(); p.b.restore(); return;
  }
  const undo = pane(p, [[-w0 + 0.02, cowl + 0.03], [w0 - 0.02, cowl + 0.03], [w1 - 0.015, top - 0.085], [-w1 + 0.015, top - 0.085]], 0.1); for (const x of [-0.36, 0.36]) seat(p, x, cowl + 0.24, 0.42); undo(); p.rect(-0.06, top - 0.2, 0.06, top - 0.14, '#050505', 'plain', 0.02);
  for (const x of [-0.42, 0.12]) p.path((g) => { g.moveTo(x, cowl + 0.035); g.lineTo(x + 0.5, cowl + 0.09); }, '#050505', 'plain', 0.018);
  // Edge of the bonnet, grille, lower opening, lamps.
  p.gap([[-W + 0.08, bf + 0.0], [-0.5, bf + 0.03], [0.5, bf + 0.03], [W - 0.08, bf + 0.0]], 0.014);
  const g0 = bf - 0.17, wide = name === 'tall' ? 0.5 : 0.42, tall = name === 'kei' ? 0.1 : 0.14;
  p.poly([[-wide, g0 + tall], [wide, g0 + tall], [wide - 0.07, g0 - 0.02], [-wide + 0.07, g0 - 0.02]], '#0c0d0e', 'plain', 0.04); p.poly([[-wide, g0 + tall], [wide, g0 + tall], [wide - 0.07, g0 - 0.02], [-wide + 0.07, g0 - 0.02]], '#8d949a', 'plain', 0.04, 0.016);
  for (let y = g0 + 0.02; y < g0 + tall - 0.01; y += 0.032) p.rect(-wide + 0.08, y, wide - 0.08, y + 0.01, '#3c4043', 'plain'); p.disc(0, g0 + tall * 0.45, 0.045, '#a9afb4', 'plain'); p.disc(0, g0 + tall * 0.45, 0.026, '#4a5056', 'plain');
  p.poly([[-W + 0.3, 0.43], [W - 0.3, 0.43], [W - 0.4, sill + 0.05], [-W + 0.4, sill + 0.05]], '#0d0e0f', 'plain', 0.05); for (let y = sill + 0.08; y < 0.42; y += 0.045) p.rect(-W + 0.38, y, W - 0.38, y + 0.012, '#2b2e31', 'plain');
  for (const f of [-1, 1]) {
    headLamp(p, [[f * (wide + 0.03), bf - 0.15], [f * (W + 0.05), bf - 0.17], [f * (W + 0.05), bf + 0.03], [f * (wide + 0.05), bf - 0.02]], [f * (W - 0.21), bf - 0.075, 0.052], f);
    p.rect(f * (W - 0.24), 0.3, f * (W - 0.09), 0.42, '#0d0e0f', 'plain', 0.03); p.disc(f * (W - 0.165), 0.36, 0.034, '#b9c0c4', 'plain'); p.gap([[f * (W - 0.02), 0.56], [f * (W - 0.12), 0.55]]);
  }
  plate(p, 0, 0.47, { saloon: 'KAI', hatch: 'MOR', tall: 'SEN', kei: 'YU', van: 'HARU' }[name], name === 'van');
  p.a.restore(); p.b.restore();
}

function rear(p, c, name) {
  const { W, L, H, sill, house: [, , , , top, w0, w1] } = c, br = beltAt(c, -L);
  p.a.save(); p.a.translate(W, 0); p.b.save(); p.b.translate(W, 0);
  p.rect(-W, 0, W, H, '#ffffff', 'paint'); p.shade(0, 0.1, 0, 0.8, [[0, 'rgba(0,0,0,0.45)'], [0.5, 'rgba(0,0,0,0.1)'], [1, 'rgba(0,0,0,0)']]); p.rect(-W, 0, W, sill + 0.08, '#131416', 'plain');
  if (name === 'bus') {
    pane(p, [[-0.95, 1.75], [0.95, 1.75], [0.92, 2.65], [-0.92, 2.65]], 0.1)(); p.rect(-0.8, 0.62, 0.8, 1.5, '#26292c', 'plain', 0.03); for (let y = 0.68; y < 1.46; y += 0.07) p.rect(-0.76, y, 0.76, y + 0.025, '#0e0f10', 'plain'); p.rect(-W, 1.54, W, 1.66, '#1f6f8a', 'plain');
    for (const f of [-1, 1]) { p.disc(f * 1.03, 1.3, 0.085, '#c21414', 'tail'); p.disc(f * 1.03, 1.08, 0.085, '#c07a2c', 'plain'); p.disc(f * 1.03, 0.86, 0.085, '#c21414', 'tail'); p.rect(f * 0.9, 2.85, f * 1.08, 2.91, '#c21414', 'tail', 0.02); } plate(p, 0, 0.48, 'MIN', true);
  } else if (name === 'cab') { p.rect(-W, 0, W, H, '#17191b', 'plain'); }
  else {
    const saloon = name === 'saloon', van = name === 'van', lo = saloon ? br + 0.06 : van ? 1.35 : br + 0.08, hi = top - 0.1;
    if (van) { for (const f of [-1, 1]) pane(p, [[f * 0.06, lo], [f * (w0 - 0.14), lo], [f * (w1 - 0.09), hi - 0.12], [f * 0.06, hi - 0.12]], 0.06)(); p.gap([[0, 0.45], [0, top]], 0.018); }
    else { const undo = pane(p, [[-w0 + 0.1, lo], [w0 - 0.1, lo], [w1 - 0.02, hi], [-w1 + 0.02, hi]], 0.1); for (const x of [-0.38, 0.38]) seat(p, x, lo + 0.1, 0.4); undo(); for (let y = lo + 0.06; y < hi - 0.03; y += 0.05) p.path((g) => { g.moveTo(-w1 * 0.95, y); g.lineTo(w1 * 0.95, y); }, 'rgba(120,80,60,0.28)', null, 0.004); if (!saloon) p.path((g) => { g.moveTo(0.02, lo + 0.02); g.lineTo(0.5, lo + 0.1); }, '#050505', 'plain', 0.02); }
    p.rect(-0.16, hi + 0.015, 0.16, hi + 0.045, '#c21414', 'tail', 0.01);
    // Lid, bumper, lamps, plate.
    p.gap([[-W + 0.13, 0.55], [-W + 0.1, br - 0.02], [-W + 0.2, br + 0.03]]); p.gap([[W - 0.13, 0.55], [W - 0.1, br - 0.02], [W - 0.2, br + 0.03]]); p.gap([[-W, 0.53], [W, 0.53]], 0.014);
    for (const f of [-1, 1]) {
      if (saloon || name === 'hatch') tailLamp(p, f > 0 ? W - 0.42 : -W - 0.05, br - 0.25, f > 0 ? W + 0.05 : -W + 0.42, br - 0.07); else tailLamp(p, f > 0 ? W - 0.17 : -W - 0.02, br - 0.08, f > 0 ? W + 0.02 : -W + 0.17, br + (van ? 0.45 : 0.4), 0.03);
      p.rect(f * (W - 0.32), 0.36, f * (W - 0.12), 0.395, '#8c1010', 'plain', 0.01);
    }
    p.rect(-0.24, br - 0.075, 0.24, br - 0.045, '#9fa5aa', 'plain', 0.01); plate(p, 0, van ? 0.75 : br - 0.2 - (saloon ? 0 : 0.03), { saloon: 'KAI', hatch: 'MOR', tall: 'SEN', kei: 'YU', van: 'HARU' }[name], van);
    p.disc(-W + 0.38, sill + 0.05, 0.035, '#55585b', 'plain'); p.disc(-W + 0.38, sill + 0.05, 0.024, '#050505', 'plain');
  }
  p.a.restore(); p.b.restore();
}

/** Half of the body from above; y = 0 is the middle. */
function topView(p, c, name) {
  const { L, W, house: [b0, b1, t0, t1, , w0, w1] } = c; p.a.save(); p.a.translate(L, 0); p.b.save(); p.b.translate(L, 0); p.rect(-L, 0, L, W, '#ffffff', 'paint');
  if (name !== 'bus' && name !== 'cab' && name !== 'van') { p.rect(b1 - 0.2, 0, b1 + 0.03, w0, '#0c0d0e', 'plain'); p.gap([[b1 + 0.03, w0 - 0.02], [L - 0.3, W - 0.14], [L - 0.16, W - 0.35]], 0.014); if (name === 'saloon') p.gap([[b0 - 0.05, w0 - 0.04], [-L, w0 - 0.08]], 0.014); p.path((g) => { g.moveTo(b1 + 0.1, 0.45); g.lineTo(L - 0.35, 0.36); }, 'rgba(0,0,0,0.13)', null, 0.06); }
  if (name === 'tall') p.rect(t0 + 0.2, w1 - 0.1, t1 - 0.1, w1 - 0.06, '#6f757a', 'plain'); if (name === 'bus') { for (const x of [-3.4, 1.6]) p.rect(x, 0, x + 1.9, 0.75, '#c8cbcc', 'plain', 0.05); }
  p.a.restore(); p.b.restore();
}

/** A rim, 1 across: spokes with their shaded flanks, holes, nuts. */
function rim(p, kind) {
  p.a.save(); p.a.translate(0.5, 0.5); p.b.save(); p.b.translate(0.5, 0.5); p.rect(-0.5, -0.5, 0.5, 0.5, '#0b0b0c', 'plain'); p.disc(0, 0, 0.5, '#6d7378', 'plain'); p.disc(0, 0, 0.462, '#0e0f10', 'plain'); p.disc(0, 0, 0.3, '#33312f', 'plain'); p.disc(0, 0, 0.25, '#4b4845', 'plain', 0.01);
  if (kind === 'C') { p.disc(0, 0, 0.462, '#a7abad', 'plain'); p.disc(0, 0, 0.4, '#83888b', 'plain'); for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283; p.disc(Math.cos(a) * 0.3, Math.sin(a) * 0.3, 0.05, '#0c0d0e', 'plain'); } p.disc(0, 0, 0.2, '#9da2a5', 'plain'); }
  else { const n = kind === 'A' ? 5 : 9; for (let i = 0; i < n; i++) { const a = i / n * 6.283 + 0.3, w = kind === 'A' ? 0.2 : 0.085, q = (r, d) => [Math.cos(a + d / r) * r, Math.sin(a + d / r) * r];
    p.poly([q(0.1, -w * 0.35), q(0.47, -w * 0.5), q(0.47, w * 0.5), q(0.1, w * 0.35)], '#5d6368', 'plain'); p.poly([q(0.1, -w * 0.22), q(0.47, -w * 0.33), q(0.47, w * 0.42), q(0.1, w * 0.3)], '#b4babf', 'plain'); if (kind === 'A') p.poly([q(0.26, -0.018), q(0.44, -0.03), q(0.44, 0.03), q(0.26, 0.018)], '#23262a', 'plain'); } }
  p.disc(0, 0, 0.12, '#8f969b', 'plain'); p.disc(0, 0, 0.055, '#c9ced1', 'plain'); for (let i = 0; i < 5; i++) { const a = i / 5 * 6.283; p.disc(Math.cos(a) * 0.085, Math.sin(a) * 0.085, 0.014, '#25282b', 'plain'); }
  p.a.restore(); p.b.restore();
}

/** @returns {{ colour: THREE.CanvasTexture, kinds: THREE.CanvasTexture }} the caller frees them */
export function carSheet() {
  const make = (k) => { const c = document.createElement('canvas'); c.width = WIDE * k; c.height = HIGH * k; const g = c.getContext('2d'); g.scale(k, k); return [c, g]; };
  const [ca, a] = make(1), [cb, b] = make(0.5), p = new Pen(a, b);
  a.fillStyle = '#888'; a.fillRect(0, 0, WIDE, HIGH); b.fillStyle = '#000'; b.fillRect(0, 0, WIDE, HIGH);
  for (const [name, c] of Object.entries(CARS)) {
    p.on(`${name}-side`, 2 * c.L, () => side(p, c, name)); p.on(`${name}-front`, 2 * c.W, () => front(p, c, name)); p.on(`${name}-rear`, 2 * c.W, () => rear(p, c, name)); p.on(`${name}-top`, 2 * c.L, () => topView(p, c, name));
  }
  for (const k of 'ABC') p.on(`rim${k}`, 1, () => rim(p, k));
  // The rim while it turns: many turned copies laid over one another.
  for (const k of 'ABC') p.on(`turn${k}`, 1, () => {
    rim(p, k); const [x, y, w] = AT[`rim${k}`];
    for (let i = 1; i < 24; i++) { a.save(); a.globalAlpha = 1 / (i + 1); a.beginPath(); a.arc(0.5, 0.5, 0.5, 0, 7); a.clip(); a.translate(0.5, 0.5); a.rotate(i / 24 * 6.283 * 3); a.drawImage(ca, x, y, w, w, -0.5, -0.5, 1, 1); a.restore(); }
  });
  p.on('logo-van', 1.6, () => { p.rect(0, 0, 2, 1, '#ffffff', 'paint'); p.text('HARUNO', 0.8, 0.4, 0.34, '#24507c', { wide: 1.35 }); p.text('fresh bread, every morning', 0.8, 0.13, 0.105, '#24507c', { weight: 600 }); });
  p.on('logo-bus', 2.6, () => { p.rect(0, 0, 3, 1, '#ffffff', 'paint'); p.text('MISAKI LINE', 1.3, 0.14, 0.27, '#1f6f8a', { wide: 1.3 }); });
  p.on('lamps', 0.46, () => { p.rect(0, 0, 1, 1, '#17181a', 'plain'); tailLamp(p, 0.01, 0.01, 0.45, 0.16, 0.02); });
  p.on('tank-side', 11.6, (_, w, h) => {
    p.rect(0, 0, w, h, '#c3c8ca', 'plain'); p.shade(0, 0, 0, h, [[0, 'rgba(30,28,26,0.6)'], [0.3, 'rgba(40,38,36,0.12)'], [0.75, 'rgba(255,255,255,0.12)'], [1, 'rgba(0,0,0,0)']]);
    for (let x = 0.9; x < w; x += 1.96) { p.rect(x - 0.05, 0, x + 0.05, h, '#8b9194', 'plain'); p.path((g) => { g.moveTo(x + 0.06, 0); g.lineTo(x + 0.06, h); }, 'rgba(40,42,44,0.6)', null, 0.014); }
    p.rect(0, 0.72, w, 0.86, '#1f6f5c', 'plain'); p.text('SHIOMI ENERGY', w * 0.45, 1.3, 0.56, '#1f6f5c', { wide: 1.4 }); p.rect(w - 1.3, 1.05, w - 0.7, 1.5, '#e0862a', 'plain', 0.02); p.text('33 1203', w - 1.0, 1.28, 0.2, '#1a1a1a');
  });
  p.on('white', 1, () => p.rect(0, 0, 1, 1, '#ffffff', 'paint')); p.on('dark', 1, () => p.rect(0, 0, 1, 1, '#0f1011', 'plain'));
  p.on('box-side', 12.4, (_, w, h) => {
    p.rect(0, 0, w, h, '#d9dbda', 'plain'); for (let x = 0; x < w; x += 0.62) { p.path((g) => { g.moveTo(x, 0.12); g.lineTo(x, h - 0.12); }, 'rgba(60,64,66,0.55)', null, 0.014); p.path((g) => { g.moveTo(x + 0.02, 0.12); g.lineTo(x + 0.02, h - 0.12); }, 'rgba(255,255,255,0.8)', null, 0.012); for (let y = 0.2; y < h; y += 0.16) p.disc(x, y, 0.008, 'rgba(50,52,54,0.6)', null); }
    for (const [y0, y1] of [[0, 0.13], [h - 0.13, h]]) p.rect(0, y0, w, y1, '#8c9193', 'plain'); p.poly([[0, 0.5], [w, 0.95], [w, 1.12], [0, 0.72]], '#c8452c', 'plain'); p.poly([[0, 0.38], [w, 0.8], [w, 0.88], [0, 0.46]], '#223a5e', 'plain');
    p.text('KITAYAMA', w * 0.42, 1.72, 0.95, '#223a5e', { wide: 1.45 }); p.text('EXPRESS CARGO', w * 0.42, 1.2, 0.24, '#c8452c', { wide: 1.5 }); for (let x = 0.4; x < w; x += 1.9) p.rect(x, 0.05, x + 0.12, 0.09, '#c06a1a', 'plain');
    p.shade(0, 0, 0, h, [[0, 'rgba(40,34,28,0.5)'], [0.25, 'rgba(40,34,28,0.08)'], [1, 'rgba(0,0,0,0)']]);
  });
  p.on('box-rear', 2.5, (_, w, h) => {
    p.rect(0, 0, w, h, '#cfd2d1', 'plain'); p.rect(0, 0, w, 0.16, '#8c1010', 'plain'); for (let x = 0; x < w; x += 0.4) p.poly([[x, 0], [x + 0.2, 0], [x + 0.36, 0.16], [x + 0.16, 0.16]], '#d9d7cf', 'plain'); p.gap([[w / 2, 0.18], [w / 2, h - 0.08]], 0.03); p.path((g) => g.rect(0.06, 0.2, w - 0.12, h - 0.28), '#6f7476', 'plain', 0.05);
    for (const x of [0.62, 1.0, 1.5, 1.88]) { p.rect(x - 0.018, 0.22, x + 0.018, h - 0.12, '#8b9092', 'plain'); for (const y of [0.5, 1.1, 1.8, 2.4]) p.rect(x - 0.05, y, x + 0.05, y + 0.07, '#5e6365', 'plain'); } for (const x of [0.3, 1.1]) p.rect(x, 0.95, x + 0.45, 1.0, '#3b3f41', 'plain'); p.text('KITAYAMA', w / 2, 2.1, 0.34, '#223a5e', { wide: 1.3 });
    for (const x of [0.12, 2.38]) p.rect(x - 0.08, h - 0.1, x + 0.08, h - 0.05, '#c21414', 'tail', 0.01); p.shade(0, 0, 0, h, [[0, 'rgba(40,34,28,0.6)'], [0.3, 'rgba(40,34,28,0.1)'], [1, 'rgba(0,0,0,0)']]);
  });
  const tex = (c, srgb) => { const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
  return { colour: tex(ca, true), kinds: tex(cb, false) };
}
