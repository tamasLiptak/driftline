// Tires, forged rims, brake discs and calipers. Outer face points to +X.
// A wheel is three meshes: the tire, the rim with nuts and disc (both roll), the caliper (it does not). All rims and calipers of a
// set share one material; the glow of a disc and the dust on a rim belong to one wheel and are handed over just before it is drawn.
import * as THREE from 'three';
import { WHEEL_COLORS } from './build.js';

const TAU = Math.PI * 2;

// --- geometry -------------------------------------------------------------------------------------

/** Room for one rim or tire. Shared scratch: a joining player's wheels are built in the middle of a run, so nothing is allocated twice. */
const ROOM = 24000, P = new Float32Array(ROOM * 3), N = new Float32Array(ROOM * 3), UV = new Float32Array(ROOM * 2), C = new Float32Array(ROOM * 3);
const SKIN = new Uint8Array(ROOM * 4), INDEX = new Uint16Array(ROOM * 6);
const tint = new THREE.Color();

/**
 * Writes turned, milled and swept parts into one geometry.
 * A surface is [colour, roughness, metalness, glow, turned]: glow = share of the heat of the disc this part shows, turned = how
 * clearly the marks of the lathe show (1: friction ring, with its holes and slots).
 */
class Mill {
  constructor() { this.v = 0; this.i = 0; this.surface('#808080', 0.5, 1); }

  surface(color, rough, metal, glow = 0, turned = 0) {
    tint.set(color);
    this.r = tint.r; this.g = tint.g; this.b = tint.b;
    this.skin = [rough * 255, metal * 255, glow * 255, turned * 255];
    return this;
  }

  /** @param {number} shade darkens the colour: light that does not reach a deep place */
  vert(x, y, z, nx, ny, nz, shade = 1, u = 0, v = 0) {
    const k = this.v, a = k * 3, b = k * 4;
    P[a] = x; P[a + 1] = y; P[a + 2] = z;
    N[a] = nx; N[a + 1] = ny; N[a + 2] = nz;
    C[a] = this.r * shade; C[a + 1] = this.g * shade; C[a + 2] = this.b * shade;
    UV[k * 2] = u; UV[k * 2 + 1] = v;
    for (let i = 0; i < 4; i++) SKIN[b + i] = this.skin[i];
    return this.v++;
  }

  tri(a, b, c) { INDEX[this.i++] = a; INDEX[this.i++] = b; INDEX[this.i++] = c; }

  /**
   * Turn a profile around the axle. Points are [radius, x, shade = 1, v = 0]. Walk it with x growing for a face that looks outward
   * from the axle and with the radius shrinking for a face that looks to +x. Corners above 40° stay sharp.
   */
  lathe(pts, seg) {
    const n = pts.length, slope = [];
    for (let j = 0; j < n - 1; j++) {
      const dr = pts[j + 1][0] - pts[j][0], dx = pts[j + 1][1] - pts[j][1], l = Math.hypot(dr, dx) || 1;
      slope.push([dx / l, -dr / l]);
    }
    const ring = (p, s) => {
      const first = this.v;
      for (let i = 0; i <= seg; i++) {
        const a = i / seg * TAU, c = Math.cos(a), k = Math.sin(a);
        this.vert(p[1], p[0] * c, p[0] * k, s[1], s[0] * c, s[0] * k, p[2] ?? 1, 1 - i / seg, p[3] ?? 0);
      }
      return first;
    };
    let from = ring(pts[0], slope[0]);
    for (let j = 0; j < n - 1; j++) {
      const s = slope[j], t = slope[j + 1], sharp = !t || s[0] * t[0] + s[1] * t[1] < 0.766;
      let m = s;
      if (!sharp) { const l = Math.hypot(s[0] + t[0], s[1] + t[1]); m = [(s[0] + t[0]) / l, (s[1] + t[1]) / l]; }
      const to = ring(pts[j + 1], m);
      for (let i = 0; i < seg; i++) { this.tri(from + i, from + i + 1, to + i); this.tri(from + i + 1, to + i + 1, to + i); }
      from = sharp && t ? ring(pts[j + 1], t) : to;
    }
    return this;
  }

  /** A nut or bolt with `n` sides along the axle at (y, z): flanks from x0 to x1, a chamfer and a flat top. */
  bolt(n, r, x0, x1, y, z, turn = 0) {
    const cut = Math.min(r * 0.3, (x1 - x0) * 0.7), seat = x1 - cut;
    for (let i = 0; i < n; i++) {
      const a = turn + i / n * TAU, b = turn + (i + 1) / n * TAU, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b),
        cm = Math.cos((a + b) / 2), sm = Math.sin((a + b) / 2);
      const q = r - cut;
      let k = this.vert(x0, y + r * ca, z + r * sa, 0, cm, sm, 0.5);
      this.vert(x0, y + r * cb, z + r * sb, 0, cm, sm, 0.5); this.vert(seat, y + r * ca, z + r * sa, 0, cm, sm);
      this.vert(seat, y + r * cb, z + r * sb, 0, cm, sm);
      this.tri(k, k + 1, k + 2); this.tri(k + 1, k + 3, k + 2);
      k = this.vert(seat, y + r * ca, z + r * sa, 0.7, cm * 0.7, sm * 0.7);
      this.vert(seat, y + r * cb, z + r * sb, 0.7, cm * 0.7, sm * 0.7); this.vert(x1, y + q * ca, z + q * sa, 0.7, cm * 0.7, sm * 0.7);
      this.vert(x1, y + q * cb, z + q * sb, 0.7, cm * 0.7, sm * 0.7);
      this.tri(k, k + 1, k + 2); this.tri(k + 1, k + 3, k + 2);
      k = this.vert(x1, y + q * ca, z + q * sa, 1, 0, 0);
      this.vert(x1, y + q * cb, z + q * sb, 1, 0, 0); this.vert(x1, y, z, 1, 0, 0);
      this.tri(k, k + 1, k + 2);
    }
    return this;
  }

  /**
   * One flat panel along a spoke between the edges `a` and `b`, lists of [x, y, z, shade]. Smooth along the spoke, sharp to its neighbours.
   * Looks to the side on which going from a to b is a turn to the left along the spoke.
   */
  panel(a, b) {
    const n = a.length, first = this.v;
    for (let i = 0; i < n; i++) {
      const p = a[Math.max(0, i - 1)], q = a[Math.min(n - 1, i + 1)], s = a[i], t = b[i];
      const ux = q[0] - p[0], uy = q[1] - p[1], uz = q[2] - p[2], wx = t[0] - s[0], wy = t[1] - s[1], wz = t[2] - s[2];
      const x = uy * wz - uz * wy, y = uz * wx - ux * wz, z = ux * wy - uy * wx, l = Math.hypot(x, y, z) || 1;
      this.vert(s[0], s[1], s[2], x / l, y / l, z / l, s[3]);
      this.vert(t[0], t[1], t[2], x / l, y / l, z / l, t[3]);
    }
    for (let i = 0; i < n - 1; i++) { const k = first + i * 2; this.tri(k, k + 2, k + 1); this.tri(k + 1, k + 2, k + 3); }
    return this;
  }

  /** Everything written since (v0, i0), `count` - 1 more times around the axle. */
  around(v0, i0, count) {
    const nv = this.v - v0, ni = this.i - i0;
    for (let k = 1; k < count; k++) {
      const a = k / count * TAU, c = Math.cos(a), s = Math.sin(a), shift = nv * k;
      for (let v = v0; v < v0 + nv; v++) {
        const o = v * 3, t = (v + shift) * 3;
        for (const M of [P, N]) { M[t] = M[o]; M[t + 1] = M[o + 1] * c - M[o + 2] * s; M[t + 2] = M[o + 1] * s + M[o + 2] * c; }
        C[t] = C[o]; C[t + 1] = C[o + 1]; C[t + 2] = C[o + 2];
      }
      SKIN.copyWithin((v0 + shift) * 4, v0 * 4, (v0 + nv) * 4);
      UV.fill(0, (v0 + shift) * 2, (v0 + shift + nv) * 2);
      for (let i = 0; i < ni; i++) INDEX[this.i + i] = INDEX[i0 + i] + shift;
      this.i += ni; this.v += nv;
    }
    return this;
  }

  /** @param {boolean} plain without colours and surfaces (the tire) */
  build(plain = false) {
    const g = new THREE.BufferGeometry(), n = this.v;
    g.setAttribute('position', new THREE.BufferAttribute(P.slice(0, n * 3), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(N.slice(0, n * 3), 3));
    if (plain) g.setAttribute('uv', new THREE.BufferAttribute(UV.slice(0, n * 2), 2));
    else {
      g.setAttribute('color', new THREE.BufferAttribute(C.slice(0, n * 3), 3));
      g.setAttribute('aSkin', new THREE.BufferAttribute(SKIN.slice(0, n * 4), 4, true));
    }
    g.setIndex(new THREE.BufferAttribute(INDEX.slice(0, this.i), 1));
    return g;
  }
}

// --- tire -----------------------------------------------------------------------------------------

/** Tire picture from the outer bead (v = 0) over the outer wall and the tread to the inner bead: where the tread begins and ends. */
const TREAD0 = 0.36, TREAD1 = 0.92;
const GROOVES = [-0.42, 0, 0.42], GROOVE = 0.0055; // of half the width; m, half a groove

function tireGeometry(r, w, rim) {
  const h = w / 2, wall = r - rim, crown = r - 0.0014, R = Math.min(0.022, wall * 0.3), at = (x) => TREAD0 + (TREAD1 - TREAD0) * (h - x) / w;
  // One side from the crown to the bead: rounded shoulder, a wall that bulges a little, the rib that guards the rim.
  const side = [];
  for (const a of [0.15, 0.55, 0.95, 1.3]) side.push([crown - R + R * Math.cos(a), h * 0.985 - R + R * Math.sin(a)]);
  side.push([rim + wall * 0.52, h], [rim + wall * 0.26, h * 0.985], [rim + wall * 0.2, h * 0.97], [rim + wall * 0.15, h * 0.995],
    [rim + wall * 0.08, h * 0.985], [rim + wall * 0.03, h * 0.92], [rim - 0.004, h * 0.82]);
  const wallV = (rad) => TREAD0 * Math.min(1, Math.max(0, (rad - rim) / (wall - R)));
  const pts = side.map(([rad, x], i) => [rad, -x, 1, i < 4 ? at(-x) : 1 - (1 - TREAD1) * wallV(rad) / TREAD0]).reverse();
  for (const c of GROOVES) {
    for (const [d, x] of [[0, -GROOVE], [0.006, -GROOVE * 0.8], [0.006, GROOVE * 0.8], [0, GROOVE]]) pts.push([r - 0.0008 * Math.abs(c) - d,
        c * h + x, 1, at(c * h + x)]);
  }
  pts.push(...side.map(([rad, x], i) => [rad, x, 1, i < 4 ? at(x) : wallV(rad)]));
  return new Mill().lathe(pts, 64).build(true);
}

/**
 * Rubber of one tire size: colour and height in one picture (bright = raised). An invented name and the size, small and rubber on rubber,
 * twice around the wall; a semi-slick tread, worn lighter than the wall. u runs clockwise seen from outside, v from the outer bead inward.
 */
function tirePicture(r, w, rim, name) {
  const c = document.createElement('canvas'), W = c.width = 2048, H = c.height = 512, g = c.getContext('2d'), y = (v) => (1 - v) * H;
  const wallPx = TREAD0 * H, top = y(TREAD0), line = (at, thick, color) => { g.fillStyle = color; g.fillRect(0, y(TREAD0 * at) - thick / 2, W, thick); };
  g.fillStyle = '#26272a'; g.fillRect(0, 0, W, H);
  // Wall: fine ribs near the shoulder, moulding lines, the guard of the rim.
  g.fillStyle = '#2f3134';
  for (let x = 0; x < W; x += 8) g.fillRect(x, top + wallPx * 0.05, 3, wallPx * 0.13);
  for (const [at, thick, color] of [[0.8, 2, '#3b3d40'], [0.76, 1.5, '#1a1b1d'], [0.34, 2, '#36383b'], [0.3, 2, '#18191b'], [0.12, 5,
      '#303235']]) line(at, thick, color);
  const inch = Math.round(rim * 2 / 0.0254), size = `${Math.round(w * 200) * 5}/${Math.round((r - rim) / w * 20) * 5} R${inch}`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  for (const x0 of [0, W / 2]) {
    g.fillStyle = '#85878a'; g.font = 'italic 900 27px "Arial Black", Arial, sans-serif';
    g.fillText(name, x0 + 400, y(TREAD0 * 0.55));
    g.fillStyle = '#55575a'; g.font = 'bold 17px Arial, sans-serif';
    g.fillText(size, x0 + 720, y(TREAD0 * 0.55));
    g.font = 'bold 9px Arial, sans-serif';
    g.fillText('TUBELESS  STEEL RADIAL  TREAD 200', x0 + 930, y(TREAD0 * 0.55));
  }
  // Tread: one pitch of the pattern, repeated around the tire.
  const p = document.createElement('canvas'), pw = p.width = 128, ph = p.height = Math.round((TREAD1 - TREAD0) * H), q = p.getContext('2d'),
    across = (t) => (1 - t) / 2 * ph;
  q.fillStyle = '#434447'; q.fillRect(0, 0, pw, ph);
  for (let i = 0; i < 260; i++) { // worn rubber: streaks around the tire
    const s = (i * 7919 % 997) / 997, k = (i * 104729 % 991) / 991;
    q.fillStyle = i % 2 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.07)'; q.fillRect(k * pw - 20, s * ph, 40, 1.5);
  }
  q.strokeStyle = '#121314'; q.lineCap = 'round';
  const cut = (x0, t0, bend, x1, t1, thick) => { q.lineWidth = thick; for (const o of [-pw, 0, pw]) { q.beginPath();
      q.moveTo(x0 + o, ph - across(t0)); q.quadraticCurveTo(bend + o, ph - across((t0 + t1) / 2), x1 + o, ph - across(t1)); q.stroke(); } };
  for (const x of [0, 64]) {
    cut(x + 10, 1.05, x + 14, x + 26, 0.62, 5); cut(x + 38, 1.05, x + 40, x + 46, 0.8, 2.5);     // outer shoulder: big blocks
    cut(x + 4, 0.34, x + 26, x + 34, 0.1, 4);                                                   // centre ribs
    cut(x + 30, -0.08, x + 38, x + 60, -0.34, 4);
    cut(x + 14, -0.48, x + 24, x + 28, -1.05, 5); cut(x + 44, -0.5, x + 52, x + 56, -1.05, 3);   // inner shoulder
  }
  for (const k of GROOVES) { q.fillStyle = '#0d0e0f'; const o = GROOVE / (w / 2) * ph / 2; q.fillRect(0, ph - across(k) - o, pw, o * 2); }
  g.fillStyle = g.createPattern(p, 'repeat-x');
  g.save(); g.translate(0, y(TREAD1)); g.fillRect(0, 0, W, ph); g.restore();
  const fade = g.createLinearGradient(0, top - 26, 0, top); // the shoulder scrubs less than the middle
  fade.addColorStop(0, 'rgba(38,39,42,0)'); fade.addColorStop(1, 'rgba(38,39,42,1)');
  g.fillStyle = fade; g.fillRect(0, top - 26, W, 27);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.anisotropy = 8;
  return t;
}

/** One picture per tire size for the whole page: every car of a kind wears it, so a joining player draws none. Never freed. */
const pictures = new Map();
function tireTexture(r, w, rim, name) {
  const key = `${r}|${w}|${rim}|${name}`;
  let t = pictures.get(key);
  if (!t) pictures.set(key, t = tirePicture(r, w, rim, name));
  return t;
}

// --- rims -----------------------------------------------------------------------------------------

// rim: rim radius / tire radius. lipW: visible width of the stepped outer lip. concave: hub sinks this far behind the lip.
// Spokes: half width wIn at the hub, wMid at the waist, wOut at the rim; pocket: depth of the milled channel in the face.
// color, side, edge, lip: face, flanks, machined edges and lip of the rim. brake: BRAKES.
const STYLE = {
  kaido86: { rim: 0.72, spokes: 8, wIn: 0.022, wMid: 0.0165, wOut: 0.03, dish: 0.052, lipW: 0.027, concave: 0.014, pocket: 0.004, nuts: 4,
      brake: 'kaido86', color: '#bb9548', side: '#55421f', edge: '#ecd29a', lip: '#e6e8ea', rough: 0.34, tire: 'DRIFTLINE GRIP' },
  brawlerV8: { rim: 0.78, spokes: 10, wIn: 0.018, wMid: 0.0125, wOut: 0.027, dish: 0.04, lipW: 0.014, concave: 0.036, pocket: 0, nuts: 5,
      brake: 'brawlerV8', color: '#8d7350', side: '#382c1e', edge: '#dcc49c', lip: '#b79b72', rough: 0.36, tire: 'DRIFTLINE GRIP R' },
  raijinGt: { rim: 0.77, spokes: 6, wIn: 0.034, wMid: 0.027, wOut: 0.05, dish: 0.03, lipW: 0.014, concave: 0.032, pocket: 0.005, nuts: 5,
      brake: 'raijinGt', color: '#b9bec3', side: '#43484d', edge: '#eef1f3', lip: '#dfe3e6', rough: 0.3, tire: 'DRIFTLINE GRIP S' },
  // Ten forked spokes in satin black: each is a pair, and each half splits again (`fork`: m from the axle) to meet its neighbour at the rim.
  valkor: { rim: 0.8, spokes: 10, wIn: 0.0088, wMid: 0.0072, wOut: 0.011, dish: 0.034, lipW: 0.01, concave: 0.03, pocket: 0, nuts: 5, split: 0.082, fork: 0.13,
      brake: 'valkor', color: '#2f3236', side: '#101113', edge: '#5b6066', lip: '#3a3d42', rough: 0.36, metal: 0.6, tire: 'DRIFTLINE GRIP R' },
};

/** Machined edge, flank and roughness that belong to a finish of WHEEL_COLORS. face: lighter than the finish, or satin black swallows its shape. */
const FINISH = {
  bronze: { side: '#48381a', edge: '#e6ca92', rough: 0.34, metal: 0.8 },
  silver: { side: '#5d6266', edge: '#f1f3f4', rough: 0.26, metal: 0.8 },
  black: { face: '#34383d', side: '#0d0e10', edge: '#a9aeb3', rough: 0.34, metal: 0.6 },
};

/**
 * Brakes. disc: radius / rim radius; face: 0 plain, 1 drilled, 2 slotted; hat: its colour (null = cast in one piece with the disc);
 * caliper: half its angle around the disc, half its width, pistons on the outer side, colour, roughness, metalness.
 */
const BRAKES = {
  kaido86: { disc: 0.76, face: 0, hat: null, span: 0.3, half: 0.027, pistons: 1, color: '#a5a196', rough: 0.5, metal: 0.6 },
  brawlerV8: { disc: 0.88, face: 2, hat: '#2b2e31', span: 0.54, half: 0.036, pistons: 3, color: '#b3140f', rough: 0.28, metal: 0 },
  raijinGt: { disc: 0.87, face: 1, hat: '#24272b', span: 0.5, half: 0.034, pistons: 3, color: '#c8922a', rough: 0.3, metal: 0.65 },
  valkor: { disc: 0.9, face: 1, hat: '#24272b', span: 0.56, half: 0.037, pistons: 3, color: '#c01510', rough: 0.26, metal: 0 },
};

/**
 * Garage rim designs, shared by all cars at each car's own rim size (STYLE[id].rim). Same parameters as STYLE, plus twist (rad,
 * slanted spokes), cross (a second spoke set slanted the other way), split (m: every spoke is a pair, this far apart at the rim),
 * bolts (two-piece lip) and lip (lip colour; null = the edge of the finish, one-piece look). The spoke face takes the WHEEL_COLORS finish.
 */
export const WHEEL_PRESETS = Object.freeze({
  six: Object.freeze({ spokes: 6, wIn: 0.032, wMid: 0.023, wOut: 0.042, dish: 0.03, lipW: 0.014, concave: 0.034, pocket: 0, nuts: 5, split: 0,
      twist: 0, cross: false, bolts: 0, lip: null }),
  split: Object.freeze({ spokes: 5, wIn: 0.0155, wMid: 0.0105, wOut: 0.021, dish: 0.038, lipW: 0.02, concave: 0.026, pocket: 0, nuts: 5,
      split: 0.052, twist: 0, cross: false, bolts: 0, lip: '#e6e8ea' }),
  mesh: Object.freeze({ spokes: 12, wIn: 0.0085, wMid: 0.0066, wOut: 0.0105, dish: 0.04, lipW: 0.034, concave: 0.01, pocket: 0, nuts: 5, split: 0,
      twist: Math.PI / 4, cross: true, bolts: 24, lip: '#e6e8ea' }),
  dish: Object.freeze({ spokes: 5, wIn: 0.031, wMid: 0.024, wOut: 0.042, dish: 0.062, lipW: 0.05, concave: 0.002, pocket: 0.005, nuts: 5, split: 0,
      twist: 0, cross: false, bolts: 30, lip: '#e6e8ea' }),
});

/** The rim parameters and colours a look stands for: 'stock' (or an unknown id) is the car's own rim and colour. */
export function wheelStyle(id, { wheel = 'stock', wheelColor = 0 } = {}) {
  const st = STYLE[id] ?? STYLE.kaido86, p = WHEEL_PRESETS[wheel];
  if (!p) return { key: 'stock', metal: 0.8, split: 0, twist: 0, cross: false, bolts: 0, ...st };
  const finish = WHEEL_COLORS[wheelColor] ?? WHEEL_COLORS[0], f = FINISH[finish.id];
  return { key: `${wheel}:${finish.id}`, ...p, ...f, rim: st.rim, tire: st.tire, brake: st.brake, color: finish.hex, lip: p.lip ?? f.edge };
}

/**
 * One spoke from the hub to the rim: a face (with a milled channel), machined edges and dark flanks. `lean`: rad it swings on its way out.
 * `branch`: [t0, z0, y1, z1], a side arm instead: it leaves the spoke at its share t0, z0 beside the middle line, and ends at (y1, z1).
 */
function spoke(mill, st, { face, inner, outer, apart = 0, lean = 0, steps, branch = null }) {
  const lines = [], V = 0.0042; // width of the machined edge
  const edge = (i) => (lines[i] ??= []);
  let py = 0, pz = 0;
  const oy = outer * Math.cos(lean) - inner, oz = outer * Math.sin(lean); // a leaning spoke is straight, it only starts and ends at other hours
  const middle = (t) => {
    if (branch) { py = inner + (branch[2] - inner) * t; pz = branch[1] + (branch[3] - branch[1]) * t; return; }
    py = inner + oy * t; pz = oz * t + apart * (0.16 + 0.84 * t ** 0.8);
  };
  for (let i = 0; i <= steps; i++) {
    let t = i / steps;
    middle(Math.max(0, t - 0.01)); const y0 = py, z0 = pz;
    middle(Math.min(1, t + 0.01)); const l = Math.hypot(py - y0, pz - z0), sy = -(pz - z0) / l, sz = (py - y0) / l; // across the spoke
    middle(t);
    if (branch) t = branch[0] + (1 - branch[0]) * t; // as deep and wide as the spoke beside it
    const waist = 0.45, half = t < waist ? st.wIn + (st.wMid - st.wIn) * Math.sin(t / waist * Math.PI / 2) : st.wMid + (st.wOut - st.wMid) * ((t - waist) / (1 - waist)) ** 2.6;
    const front = face - st.concave * (1 - t) ** 1.55, deep = 0.024 + 0.008 * (1 - t), flat = Math.max(0.0015, half - V);
    const ch = st.pocket * Math.sin(Math.PI * Math.min(1, Math.max(0, (t - 0.2) / 0.74))) ** 0.5, land = Math.max(0.004, half * 0.24);
    const put = (k, c, d, shade) => edge(k).push([front - d, py + sy * c, pz + sz * c, shade]);
    const dim = 0.72 + 0.28 * t;
    for (const s of [-1, 1]) {
      const o = s < 0 ? 0 : 5;
      put(o, s * half * 0.82, deep, 0.25); put(o + 1, s * half, V * 0.85, dim); put(o + 2, s * flat, 0, 1);
      if (st.pocket) { const c = Math.max(0.0008, flat - land); put(o + 3, s * c, 0, 1); put(o + 4, s * Math.max(0.0004, c - 0.003), ch,
          1 - 0.35 * ch / st.pocket); }
    }
  }
  mill.surface(st.side, st.rough + 0.16, st.metal, 0.02).panel(lines[1], lines[0]).panel(lines[5], lines[6]);
  mill.surface(st.edge, 0.21, 1).panel(lines[2], lines[1]).panel(lines[6], lines[7]);
  mill.surface(st.face ?? st.color, st.rough, st.metal);
  if (!st.pocket) return mill.panel(lines[7], lines[2]);
  mill.panel(lines[3], lines[2]).panel(lines[7], lines[8]);
  mill.surface(st.side, st.rough + 0.1, st.metal).panel(lines[4], lines[3]).panel(lines[8], lines[9]);
  return mill.surface(st.face ?? st.color, st.rough + 0.08, st.metal).panel(lines[9], lines[4]);
}

/** Ventilated disc: two plates with vanes between them, a hat on its bobbins in front. */
function discParts(mill, b, R, x) {
  const inner = R * 0.62, plate = 0.0085, gap = 0.009, back = x - plate * 2 - gap;
  mill.surface('#c3c6c9', 0.32, 0.85, 1, 1).lathe([[R - 0.001, x], [inner, x, 0.8]], 64);
  mill.surface('#6d6f72', 0.5, 1, 0.8).lathe([[R, x - plate], [R, x - 0.001], [R - 0.001, x]], 56).lathe([[R, back], [R, back + plate]], 40);
  mill.surface('#141516', 0.8, 0.4, 0.7).lathe([[R - 0.012, back + plate], [R - 0.012, x - plate]], 32);
  mill.surface('#4c4e51', 0.6, 0.9, 0.8);
  const v0 = mill.v, i0 = mill.i, y = R - 0.002;
  mill.vert(back + plate, y, -0.0025, 0, 1, 0); mill.vert(back + plate, y, 0.0025, 0, 1, 0); mill.vert(x - plate, y, -0.0025, 0, 1, 0);
  mill.vert(x - plate, y, 0.0025, 0, 1, 0);
  mill.tri(v0, v0 + 1, v0 + 2); mill.tri(v0 + 1, v0 + 3, v0 + 2);
  mill.around(v0, i0, 42);
  if (!b.hat) { mill.surface('#6f6c67', 0.62, 0.85, 0.12).lathe([[inner, x, 0.7], [inner * 0.94, x + 0.004], [inner * 0.9, x + 0.02], [0.03,
      x + 0.022]], 32); return; }
  mill.surface('#15171a', 0.5, 0.6, 0.3).lathe([[inner, x - 0.003, 0.5], [inner * 0.93, x - 0.002]], 40);
  mill.surface(b.hat, 0.42, 0.7, 0.07).lathe([[inner * 0.95, x - 0.002], [inner * 0.95, x + 0.002], [inner * 0.84, x + 0.004], [inner * 0.79,
    x + 0.02], [0.03, x + 0.022]], 40);
  mill.surface('#c4c7ca', 0.25, 1, 0.12);
  const v1 = mill.v, i1 = mill.i;
  mill.bolt(8, 0.0062, x - 0.002, x + 0.0045, inner * 0.95, 0);
  mill.around(v1, i1, 10);
}

/** Fixed caliper behind the axle, a little above its height: a rounded block over the disc with a cap for every piston. */
function caliperGeometry(b, R, rim, x) {
  const mill = new Mill(), r1 = Math.min(rim * 0.93, R + 0.016), r0 = R * 0.64, mid = (r0 + r1) / 2, tall = (r1 - r0) / 2, cx = x - 0.013;
  const M = 24, K = 18, UP = 0.35, step = b.span * 2 / (b.pistons + 0.45);
  // Section around the disc (s) and way along it (t); the ends round off.
  const at = (s, t, out) => {
    const a = (t * 2 - 1) * b.span, e = Math.abs(t * 2 - 1), end = (1 - e ** 5) ** 0.3, c = Math.cos(s), k = Math.sin(s);
    const box = 1 / (Math.abs(c) ** 5 + Math.abs(k) ** 5) ** 0.2, rad = c * box * end, side = k * box * (0.45 + 0.55 * end);
    // The block is thinner at its outer edge, where the rim is close.
    const slim = side > 0 ? 1 - 0.3 * Math.max(0, rad - 0.35) : 1, w = mid + rad * tall, ang = a + UP;
    out[0] = cx + side * b.half * slim;
    out[1] = w * Math.sin(ang); out[2] = -w * Math.cos(ang);
  };
  mill.surface(b.color, b.rough, b.metal, 0.02);
  const p = [0, 0, 0], u0 = [0, 0, 0], u1 = [0, 0, 0], w0 = [0, 0, 0], w1 = [0, 0, 0], H = 0.004;
  for (let j = 0; j <= K; j++) {
    const t = j / K;
    for (let i = 0; i <= M; i++) {
      const s = i / M * TAU;
      at(s, t, p); at(s - H * 4, t, u0); at(s + H * 4, t, u1); at(s, Math.max(0, t - H), w0); at(s, Math.min(1, t + H), w1);
      const ux = u1[0] - u0[0], uy = u1[1] - u0[1], uz = u1[2] - u0[2], wx = w1[0] - w0[0], wy = w1[1] - w0[1], wz = w1[2] - w0[2];
      const nx = wy * uz - wz * uy, ny = wz * ux - wx * uz, nz = wx * uy - wy * ux, l = Math.hypot(nx, ny, nz), shade = 0.55 + 0.45 * Math.max(0, Math.sin(s));
      if (j === 0 || j === K) { const a = UP + (j ? 1 : -1) * b.span, d = j ? 1 : -1; mill.vert(p[0], p[1], p[2], 0, Math.cos(a) * d, Math.sin(a) * d, shade); } // the closed ends
      else mill.vert(p[0], p[1], p[2], nx / l, ny / l, nz / l, shade);
    }
  }
  for (let j = 0; j < K; j++) for (let i = 0; i < M; i++) {
    const k = j * (M + 1) + i, o = k + M + 1;
    mill.tri(k, o, k + 1); mill.tri(k + 1, o, o + 1);
  }
  // A cap over every piston in a turned seat, the middle one smaller; the bolts of both halves at the ends.
  const front = cx + b.half - 0.0006, low = mid - tall * 0.16;
  for (let i = 0; i < b.pistons; i++) {
    const a = UP + (i - (b.pistons - 1) / 2) * step, size = Math.min(step * mid * 0.4, tall * 0.56) * (i % 2 ? 0.86 : 1), y = low * Math.sin(a),
      z = -low * Math.cos(a);
    mill.surface('#0c0c0d', 0.6, 0.3).bolt(20, size, front - 0.001, front + 0.001, y, z);
    mill.surface(b.color, b.rough * 0.8, b.metal).bolt(20, size * 0.88, front, front + 0.0042, y, z);
  }
  mill.surface('#8d9194', 0.3, 1);
  for (const s of [-1, 1]) for (const d of b.pistons > 1 ? [-0.35, 0.45] : [0.05]) {
    const a = UP + s * b.span * 0.86, w = mid + tall * d;
    mill.bolt(6, 0.0062, cx, cx + b.half + 0.003, w * Math.sin(a), -w * Math.cos(a));
  }
  return mill.build();
}

/**
 * Rim (lip, barrel, spokes, hub, nuts, disc, backing) and caliper geometry of one rim style `st` (from wheelStyle) for `design`:
 * vertex colours plus `aSkin` (roughness, metalness, glow, turned). Pure three.js, no canvas.
 * @returns {{ rim: THREE.BufferGeometry, caliper: THREE.BufferGeometry }}
 */
export function rimGeometry(design, st) {
  const r = design.wheelY, w = design.tireWidth, rim = r * st.rim, h = w / 2, face = h * 0.8 - st.dish, inRim = rim - st.lipW, hub = face - st.concave;
  const b = BRAKES[st.brake], discX = Math.min(hub - 0.046, face - 0.07), mill = new Mill();

  // Outer flange, then the lip down to the ring that holds the spokes.
  mill.surface(st.lip, 0.2, 1, 0, 0.4).lathe([[rim + 0.003, h * 0.8], [rim + 0.0065, h * 0.83], [rim + 0.0065, h * 0.865], [rim + 0.004, h * 0.885],
    [rim - 0.001, h * 0.885], [rim - 0.004, h * 0.86],
    [rim - 0.0055, h * 0.8], [inRim + 0.006, face + 0.007, 0.85], [inRim + 0.0035, face + 0.0015, 0.75]], 72);
  mill.surface(st.face ?? st.color, st.rough, st.metal).lathe([[inRim + 0.0035, face + 0.0015], [inRim - 0.0075, face + 0.0015]], 72);
  mill.surface(st.edge, 0.21, 1).lathe([[inRim - 0.0075, face + 0.0015], [inRim - 0.01, face - 0.001]], 72);
  mill.surface(st.face ?? st.color, st.rough + 0.12, st.metal, 0.03).lathe([[inRim - 0.01, face - 0.001, 0.45], [inRim - 0.009, face - 0.022, 0.24],
    [rim - 0.013, face - 0.036, 0.17], [rim - 0.013, Math.min(-h * 0.84, discX - 0.03), 0.05]], 48);
  mill.surface('#060607', 0.9, 0).lathe([[rim - 0.012, discX - 0.036], [0.001, discX - 0.036]], 24);

  const v0 = mill.v, i0 = mill.i, ways = st.split ? [[-1, 0], [1, 0]] : st.cross ? [[0, 1], [0, -1]] : [[0, 1]];
  for (const [side, lean] of ways) {
    spoke(mill, st, { face: face - (lean < 0 ? 0.0012 : 0), inner: 0.05, outer: inRim - 0.0065, apart: side * st.split / 2, lean: lean * st.twist,
        steps: st.cross ? 8 : 12 });
    if (st.fork) {
      const outer = inRim - 0.0065, t0 = (st.fork - 0.05) / (outer - 0.05), half = Math.PI / st.spokes;
      spoke(mill, st, { face: face - 0.0008, inner: st.fork, outer, steps: 6, branch: [t0, side * st.split / 2 * (0.16 + 0.84 * t0 ** 0.8), outer * Math.cos(half), side * outer * Math.sin(half)] });
    }
  }
  mill.around(v0, i0, st.spokes);

  // Hub pad with a bore, the cap in it, the nuts on their seats.
  const pad = st.cross ? 0.07 : 0.066, pcd = 0.047;
  mill.surface(st.edge, 0.21, 1).lathe([[pad + 0.0015, hub - 0.002], [pad - 0.0015, hub + 0.0016]], 40);
  mill.surface(st.face ?? st.color, st.rough, st.metal).lathe([[pad + 0.001, hub - 0.03, 0.3], [pad + 0.0015, hub - 0.002]],
    40).lathe([[pad - 0.0015, hub + 0.0016], [0.034, hub + 0.0022], [0.031, hub + 0.007], [0.0285, hub + 0.007]], 40);
  mill.surface('#0b0c0d', 0.4, 0.5).lathe([[0.0285, hub + 0.007], [0.0275, hub + 0.004]], 32);
  mill.surface('#17191b', 0.32, 0.6).lathe([[0.0275, hub + 0.004], [0.0255, hub + 0.009], [0.0205, hub + 0.0105]], 32);
  mill.surface(st.edge, 0.15, 1).lathe([[0.0205, hub + 0.0105], [0.019, hub + 0.0105]], 32);
  mill.surface('#101214', 0.24, 0.7).lathe([[0.019, hub + 0.0105], [0.0185, hub + 0.0095], [0.01, hub + 0.0105], [0.0002, hub + 0.0108]], 32);
  for (let k = 0; k < st.nuts; k++) {
    const a = (k + 0.5) / st.nuts * TAU, y = Math.cos(a) * pcd, z = Math.sin(a) * pcd;
    mill.surface('#0a0b0c', 0.6, 0.4).bolt(14, 0.0132, hub, hub + 0.0026, y, z);
    mill.surface('#b9bdc1', 0.2, 1).bolt(6, 0.0095, hub, hub + 0.017, y, z, a);
  }
  if (st.bolts) {
    const v1 = mill.v, i1 = mill.i;
    mill.surface('#d3d6d9', 0.18, 1).bolt(6, 0.0032, face, face + 0.0052, inRim - 0.002, 0);
    mill.around(v1, i1, st.bolts);
  }
  // Valve in the gap between two spokes.
  const gap = Math.PI / st.spokes, vy = Math.cos(gap) * (inRim - 0.013), vz = Math.sin(gap) * (inRim - 0.013);
  mill.surface('#9da1a5', 0.3, 1).bolt(8, 0.0032, face - 0.03, face - 0.008, vy, vz).surface('#0c0d0e', 0.6, 0).bolt(8, 0.0042, face - 0.012,
    face + 0.001, vy, vz);

  const R = rim * b.disc;
  discParts(mill, b, R, discX);
  return { rim: mill.build(), caliper: caliperGeometry(b, R, rim, discX) };
}

// --- materials ------------------------------------------------------------------------------------

const HEAD = /* glsl */`#include <common>
float wheelHash( vec2 p ) { p = fract( p * vec2( 123.34, 456.21 ) ); p += dot( p, p + 45.32 ); return fract( p.x * p.y ); }
float wheelNoise( vec2 p ) {
  vec2 i = floor( p ), f = fract( p ); f *= f * ( 3.0 - 2.0 * f );
  return mix( mix( wheelHash( i ), wheelHash( i + vec2( 1.0, 0.0 ) ), f.x ), mix( wheelHash( i + vec2( 0.0, 1.0 ) ), wheelHash( i + 1.0 ), f.x ), f.y );
}`;

const RIM_HEAD = `${HEAD}
varying vec4 vSkin;
varying vec3 vWheelAt, vGroove;
uniform vec2 uWheel; // this wheel: heat of its disc, dust
uniform vec3 uDisc; // radius of the friction ring inside and outside, face: 0 plain, 1 drilled, 2 slotted
/** Holes (x) and their bright rims (y) in the friction ring, at \`rad\` m from the axle. px: size of a pixel, m. */
vec2 discCuts( float rad, float angle, float px ) {
  float t = ( rad - uDisc.x ) / ( uDisc.y - uDisc.x ), d = 1.0, size = 0.0033;
  if ( uDisc.z < 0.5 ) return vec2( 0.0 );
  if ( uDisc.z < 1.5 ) {
    for ( int k = 0; k < 4; k ++ ) { // four holes on a slant, eighteen times around
      float s = angle * 18.0 / 6.2831853 + float( k ) * 0.25;
      d = min( d, length( vec2( ( fract( s ) - 0.5 ) * 6.2831853 / 18.0 * rad, rad - mix( uDisc.x, uDisc.y, 0.17 + 0.22 * float( k ) ) ) ) );
    }
  } else { // ten slots that sweep back
    float s = ( angle + t * 0.34 ) * 10.0 / 6.2831853;
    size = 0.0017;
    d = max( abs( fract( s ) - 0.5 ) * 6.2831853 / 10.0 * rad * 0.8, ( abs( t - 0.5 ) - 0.4 ) * ( uDisc.y - uDisc.x ) );
  }
  float soft = max( px, 0.0004 ), far = min( 1.0, size / px );
  return vec2( 1.0 - smoothstep( size - soft, size + soft, d ), smoothstep( size - soft, size, d ) * ( 1.0 - smoothstep( size + 0.0008,
    size + 0.0008 + soft, d ) ) ) * far;
}
/** Colour of hot iron: dull red, orange, yellow-orange. */
vec3 hotIron( float h ) {
  vec3 c = mix( vec3( 1.0, 0.03, 0.004 ), vec3( 1.0, 0.13, 0.014 ), smoothstep( 0.25, 0.65, h ) );
  return mix( c, vec3( 1.0, 0.24, 0.03 ), smoothstep( 0.6, 1.0, h ) ) * smoothstep( 0.06, 0.35, h ) * h;
}`;

const GLOW = 3.6;       // of the friction ring at full heat in the dark: blooms a little
const SPARK = 2;        // brightest highlight of a lamp on polished metal: a pixel of 200 would bloom into a square and blink while the wheel turns

/** Rim, nuts, disc and caliper: one material, everything else is in the vertices and in `uniforms`. */
function rimMaterial(uniforms) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 1, roughness: 0.3, side: THREE.DoubleSide });
  m.name = 'wheel.rim';
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>',
      '#include <common>\nattribute vec4 aSkin;\nvarying vec4 vSkin;\nvarying vec3 vWheelAt, vGroove;')
      .replace('#include <begin_vertex>',
        '#include <begin_vertex>\nvSkin = aSkin;\nvWheelAt = position;\nvGroove = ( modelViewMatrix * vec4( 0.0, - position.z, position.y, 0.0 ) ).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', RIM_HEAD)
      .replace('#include <color_fragment>', `#include <color_fragment>
  float wheelRad = length( vWheelAt.yz ), wheelPx = length( fwidth( vWheelAt ) ), wheelGlow = vSkin.z, wheelHeat = uWheel.x;
  if ( vSkin.w > 0.7 ) {
    vec2 cuts = discCuts( wheelRad, atan( vWheelAt.z, vWheelAt.y ), wheelPx );
    float across = ( wheelRad - uDisc.x ) / ( uDisc.y - uDisc.x );
    // Rings the pads leave: fine near by, gone where they are thinner than a pixel.
    float rings = wheelNoise( vec2( wheelRad * 1700.0, 3.0 ) ) - 0.5;
    diffuseColor.rgb *= ( 1.0 + 0.45 * rings * ( 1.0 - smoothstep( 0.0003, 0.0011, wheelPx ) ) ) * ( 1.0 - 0.94 * cuts.x ) * ( 1.0 + 0.5 * cuts.y );
    // Hottest in the middle of the ring, uneven around it; the air through the holes keeps their rims darker.
    float band = smoothstep( -0.35, 0.55, across ) * smoothstep( 1.55, 0.7, across );
    wheelHeat *= ( 0.6 + 0.4 * band ) * ( 0.9 + 0.2 * wheelNoise( vWheelAt.yz * 26.0 ) ) * ( 1.0 - 0.12 * cuts.y );
    wheelGlow *= ( 0.85 + 0.5 * rings * ( 1.0 - smoothstep( 0.0003, 0.0011, wheelPx ) ) ) * ( 1.0 - 0.85 * cuts.x );
  }
  // Brake dust and road dirt: brown-grey, thicker in the corners, dull.
  float wheelDirt = uWheel.y * clamp( 0.7 + 0.25 * wheelNoise( vWheelAt.yz * 45.0 ) + 0.2 * wheelNoise( vWheelAt.yz * 130.0 ) - 0.12 * vSkin.w, 0.0,
    1.0 ) * 0.88;
  diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.052, 0.043, 0.034 ), wheelDirt );`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = mix( vSkin.x, 0.92, wheelDirt );')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n  metalnessFactor = vSkin.y * ( 1.0 - wheelDirt );')
      // Turned metal: the grooves run around the axle, so a light stretches into a fan across them.
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  if ( vSkin.w > 0.1 ) {
    vec3 groove = normalize( vGroove ), eye = normalize( vViewPosition );
    vec3 bent = eye - groove * dot( eye, groove );
    normal = normalize( mix( normal, normalize( bent ), 0.55 * vSkin.w * smoothstep( 0.1, 0.5, length( bent ) ) ) );
  }`)
      // By day the eye is closed: the same iron looks fainter the brighter its surroundings are.
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
  reflectedLight.directSpecular = min( reflectedLight.directSpecular, vec3( ${SPARK.toFixed(1)} ) );
  totalEmissiveRadiance += hotIron( wheelHeat ) * wheelGlow * ${GLOW.toFixed(1)} / ( 1.0 + 2.5 * luminance( irradiance + iblIrradiance ) );`);
  };
  m.customProgramCacheKey = () => 'wheel-rim';
  return m;
}

/** Rubber: a satin wall, a dull tread, the relief of the same picture. */
function tireMaterial(map, uTireDirt) {
  const m = new THREE.MeshStandardMaterial({ map, bumpMap: map, bumpScale: 5, roughness: 0.85 });
  m.name = 'wheel.tire';
  m.onBeforeCompile = (s) => {
    s.uniforms.uTireDirt = uTireDirt;
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `${HEAD}\nuniform float uTireDirt;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
  float tireWall = 1.0 - smoothstep( ${(TREAD0 - 0.05).toFixed(2)}, ${(TREAD0 + 0.03).toFixed(2)}, vMapUv.y );
  float wheelDirt = uTireDirt * clamp( 0.4 + 0.8 * wheelNoise( vMapUv * vec2( 90.0, 14.0 ) ), 0.0, 1.0 ) * 0.7;
  diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.075, 0.063, 0.05 ), wheelDirt );`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = mix( mix( 0.9, 0.56, tireWall ), 0.95, wheelDirt );');
  };
  m.customProgramCacheKey = () => 'wheel-tire';
  return m;
}

/**
 * Hands the state of one wheel over to the shared material. three.js uploads the uniforms of a material only when it changes from
 * one mesh to the next, so between two wheels in a row the value goes straight into the program, which is still in use then.
 */
const handOver = (metal, uWheel, state) => (renderer, scene, camera, geometry, material) => {
  if (material !== metal) return; // drawn with another material: depth and normals for a post effect, a ghost
  uWheel.value = state;
  const program = renderer.properties.get(metal).currentProgram, gl = renderer.getContext();
  if (program && gl.getParameter(gl.CURRENT_PROGRAM) === program.program) program.getUniforms().setValue(gl, 'uWheel', state);
};

const unit = (v) => (v > 0 ? (v < 1 ? v : 1) : 0); // NaN: 0

/**
 * Shared wheel geometry and materials for one car. `look` picks the rim: { wheel, wheelColor } as in a build;
 * 'stock' (the default) is the car's own rim and colour.
 * @returns {{ make(side: 1|-1): {root, spin, setGlow(v), setDirt(v)}, drop(wheel), setGlow(i, v), setDirt(v), setTireDirt(v), setLook(look): boolean,
 *   readonly look: string, dispose() }}
 */
export function createWheels(design, id, look = {}) {
  const base = STYLE[id] ?? STYLE.kaido86, brake = BRAKES[base.brake];
  const r = design.wheelY, w = design.tireWidth, rim = r * base.rim, R = rim * brake.disc;
  const tireDirt = { value: 0 }, uDisc = { value: new THREE.Vector3(R * 0.62, R, brake.face) };
  const uWheel = { value: new THREE.Vector2() };
  const rubber = tireMaterial(tireTexture(r, w, rim, base.tire), tireDirt), metal = rimMaterial({ uWheel, uDisc });

  // The tire depends on the rim size only, which every design shares: it never changes.
  const tire = tireGeometry(r, w, rim);
  let st = wheelStyle(id, look), parts = rimGeometry(design, st);
  const made = [];

  return {
    /**
     * Wheel for the left (+1) or right (−1) side. Turn `spin` about X to roll it. setGlow(0..1): heat of its disc (js/car/wear.js
     * brakes), setDirt(0..1): dust on its rim. Both only move a number; at 0 nothing is seen of them.
     */
    make(side) {
      const root = new THREE.Group(), flip = new THREE.Group(), spin = new THREE.Group();
      const state = new THREE.Vector2();
      const mesh = (g, m, parent, cast) => { const o = new THREE.Mesh(g, m); o.castShadow = cast; o.receiveShadow = true; o.renderOrder = -5;
          parent.add(o); return o; };
      mesh(tire, rubber, spin, true);
      const wheel = { root, rim: mesh(parts.rim, metal, spin, false), caliper: mesh(parts.caliper, metal, flip, false),
        setGlow(v) { state.x = unit(v); }, setDirt(v) { state.y = unit(v); } };
      wheel.rim.onBeforeRender = wheel.caliper.onBeforeRender = handOver(metal, uWheel, state);
      made.push(wheel);
      if (side < 0) { flip.rotation.y = Math.PI; wheel.caliper.rotation.x = Math.PI - 0.7; } // behind the axle on both sides
      flip.add(spin);
      root.add(flip);
      return { root, spin, setGlow: wheel.setGlow, setDirt: wheel.setDirt };
    },
    /** Give a wheel from make() back: its car is gone. Otherwise the set keeps it, for the next change of the rims, as long as the set lives. */
    drop({ root }) { const i = made.findIndex((w) => w.root === root); if (i >= 0) made.splice(i, 1); },
    /** Heat 0..1 of the disc of the wheel made as number `i` (0 to 3 in the order of car.wheels). */
    setGlow(i, v) { made[i]?.setGlow(v); },
    /** Dust 0..1 on every rim and on the tires of this set. */
    setDirt(v) { this.setTireDirt(v); for (let i = 0; i < made.length; i++) made[i].setDirt(v); },
    /** Dirt 0..1 on the tires alone, which share one material: the rims of a wheel have a dirt of their own (setDirt of make). */
    setTireDirt(v) { tireDirt.value = unit(v); },
    /**
     * Swap the rim design and finish in place: every wheel made so far gets the new geometry, the old one is
     * disposed. Materials stay, so nothing recompiles. Returns false on no change.
     */
    setLook(next = {}) {
      const ns = wheelStyle(id, next);
      if (ns.key === st.key) return false;
      const old = parts;
      st = ns;
      parts = rimGeometry(design, st);
      for (const m of made) { m.rim.geometry = parts.rim; m.caliper.geometry = parts.caliper; }
      old.rim.dispose(); old.caliper.dispose();
      return true;
    },
    /** Key of the rim on now: 'stock' or '<design>:<finish id>'. */
    get look() { return st.key; },
    /** Geometries in use (for checks). */
    get geometries() { return [tire, parts.rim, parts.caliper]; },
    dispose() { for (const g of [tire, parts.rim, parts.caliper]) g.dispose(); rubber.dispose(); metal.dispose(); },
  };
}
