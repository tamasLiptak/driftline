// The opening bonnet of the garage and what lies under it: a lid cut out of the car's own skin, its pressed inner frame, hinges
// and gas struts, and a bay with the engine of that car (js/car/engines/<car>.js). Everything is laid out from the Body and the
// painted bonnet line at run time, so it follows a new shape. Built when the garage asks for it, gone when the lid is shut:
// no race and no other player's car ever holds any of it.
import * as THREE from 'three';
import { Body } from './shell.js';
import { gapField, gapLines } from './paint.js';
import { createCarPaint } from './carPaint.js';
import { PAINTS, cleanBuild } from './build.js';
import { Mold, at, bent, bolts, createBayMaterial, rounded } from './engines/parts.js';
import { brawler } from './engines/brawler.js';
import { kaido } from './engines/kaido.js';
import { raijin } from './engines/raijin.js';
import { valkor } from './engines/valkor.js';

/**
 * Engines by car id. An engine: { accent: colour of its silicone hoses, build(mold, frame, { turbo, intake }), wideCore?, slam? };
 * `frame` is what bayFrame() returns. wideCore: true takes out the sides of the car's dark core as well, which stand outside the
 * well and would show above a low shelf, and closes the wheel house behind them. slam: how far the panel behind the nose lies under
 * the skin, m. A car without an engine keeps its bonnet shut.
 */
export const ENGINES = { raijinGt: raijin, kaido86: kaido, brawlerV8: brawler, valkor };

export const OPEN_ANGLE = 58 * Math.PI / 180;
export const OPEN_TIME = 0.9, CLOSE_TIME = 0.6; // s

/** Way of the lid 0..1 after s seconds of opening: quick off the catch, slowing on the struts, with a small settle at the end. */
export function openingAt(s) {
  const t = Math.min(1, Math.max(0, s / OPEN_TIME));
  if (t >= 1) return 1;
  const u = Math.min(1, t / 0.74), rise = u * u * (3 - 2 * u), rest = Math.max(0, (t - 0.74) / 0.26);
  return rise + 0.016 * Math.sin(rest * Math.PI * 2) * (1 - rest);
}
/** Way of the lid after s seconds of closing from fully open: it falls faster and faster and is caught. */
export function closingAt(s) {
  const t = Math.min(1, Math.max(0, s / CLOSE_TIME));
  return 1 - t * t * (2.2 - 1.2 * t);
}

// --- Where things are -----------------------------------------------------------------------------------------------------

/** Front edge of the black panel under the windscreen at x (js/car/bodyParts.js cowl()): the bonnet ends there. */
export function cowlEdge(d, x) {
  const { front, a } = d.cabin.base, half = a[0] - 0.02;
  return front + (a[1] - front) * (x / a[0]) ** 2 + 0.1 * (1 - 0.35 * Math.min(1, Math.abs(x) / half) ** 4);
}

/**
 * The bay of a car, all in body space.
 * loop: outline of the lid as [x, z], full round from the middle of the nose over the left side; sd(x, z): metres inside it
 * (negative outside); side(z), nose(x): the line at that place; top(x, z): height of the skin; roof(x, z): highest a part
 * may reach; fire: z of the firewall, wall(x, y): with its bulge under the windscreen; front: z of the radiator's front; inner: half width
 * of the well between the wheel houses; pan: height of its floor; shelf(z): height of the inner wing; tower: top of the left strut
 * tower; pivot: axis of the hinges.
 */
export function bayFrame(body, id) {
  const d = body.d, line = gapLines(body, id).find((g) => g.bonnet)?.pts;
  if (!line) return null;
  // The painted line runs on under the panel at the windscreen; the lid ends at its edge.
  const gap = ([z, x]) => z - cowlEdge(d, x) - 0.002, half = [];
  for (let i = 0; i < line.length; i++) {
    if (gap(line[i]) > 0) { half.push([line[i][1], line[i][0]]); continue; }
    const a = line[i - 1], b = line[i], t = gap(a) / (gap(a) - gap(b));
    half.push([a[1] + (b[1] - a[1]) * t, a[0] + (b[0] - a[0]) * t]);
    break;
  }
  const [cx, cz] = half[half.length - 1];
  for (let k = 1; k <= 18; k++) { const x = cx * (1 - k / 18); half.push([x, cowlEdge(d, x) + 0.002]); }
  // Steps under 10 mm in the bends of the line are merged: everything along the loop pays for each point.
  const step = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  for (let k = 1; k < half.length - 1;) if (step(half[k - 1], half[k]) < 0.01 && step(half[k], half[k + 1]) < 0.01) half.splice(k, 1); else k++;
  // No long steps: whatever is built along the loop has to follow the crown of the skin.
  for (let k = half.length - 1; k > 0; k--) {
    const a = half[k - 1], b = half[k], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.085);
    for (let i = n - 1; i > 0; i--) half.splice(k, 0, [a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n]);
  }
  const loop = [...half, ...half.slice(1, -1).reverse().map(([x, z]) => [-x, z])];
  const sd = (x, z) => {
    x = Math.abs(x);
    let best = Infinity, inside = false;
    for (let k = 0; k < half.length; k++) {
      const a = half[k], b = half[(k + 1) % half.length], dx = b[0] - a[0], dz = b[1] - a[1];
      if (a[1] > z !== b[1] > z && x < a[0] + dx * (z - a[1]) / dz) inside = !inside;
      if (k === half.length - 1) break; // the middle line closes the loop but is no edge
      const t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1))), ex = x - a[0] - dx * t, ez = z - a[1] - dz * t;
      best = Math.min(best, ex * ex + ez * ez);
    }
    return Math.sqrt(best) * (inside ? 1 : -1);
  };
  const along = (axis, v, pick) => {
    let best = -Infinity;
    for (let k = 1; k < half.length; k++) {
      const a = half[k - 1], b = half[k];
      if (a[axis] > v === b[axis] > v) continue;
      best = Math.max(best, pick(a, b, (v - a[axis]) / (b[axis] - a[axis])));
    }
    return best;
  };
  const side = (z) => along(1, z, (a, b, t) => a[0] + (b[0] - a[0]) * t), nose = (x) => along(0, Math.max(1e-6, Math.abs(x)), (a, b, t) => a[1] + (b[1] - a[1]) * t);
  const top = (x, z) => body.topAt(x, z), fire = d.axle - d.arch - 0.12 + 0.09, front = nose(0) - 0.165;
  const inner = d.size.trackWidth / 2 - d.tireWidth / 2 - 0.075, pan = d.sill + 0.03;
  const shelf = (z) => {
    const r = d.arch + 0.024, dz = z - d.axle, hump = d.wheelY + Math.sqrt(Math.max(0, r * r - dz * dz)), low = d.wheelY + 0.15, k = Math.max(0, 0.05 - Math.abs(hump - low)) / 0.05;
    return Math.max(hump, low) + k * k * 0.0125;
  };
  const wall = (x, y) => { const z0 = cowlEdge(d, x) + 0.043, z1 = Math.max(z0, fire); return z1 + (fire - z1) * Math.min(1, Math.max(0, (top(x, z0) - 0.064 - y) / 0.076)); };
  const tz = d.axle - 0.06, tx = inner + 0.035;
  return {
    body, d, id, loop, half, sd, side, nose, top, fire, wall, front, inner, pan, shelf, corner: [cx, cz],
    roof: (x, z) => top(x, z) - 0.036, tower: [tx, top(tx, tz) - 0.062, tz],
    pivot: [0, top(cx, cz) - 0.014, cz - 0.035],
  };
}

/** The loop moved inwards by each inset, as rings of [x, y, z] with y = skin + drop. */
function loopRings(F, rows) {
  const L = F.loop, N = L.length, n = L.map((p, i) => { const a = L[(i + N - 1) % N], b = L[(i + 1) % N], x = b[0] - a[0], z = b[1] - a[1], l = Math.hypot(x, z) || 1; return [z / l, -x / l]; });
  const s = F.sd(L[3][0] + n[3][0] * 0.01, L[3][1] + n[3][1] * 0.01) > 0 ? 1 : -1; // which way is in
  return rows.map(([inset, drop]) => L.map((p, i) => {
    let x = p[0] + n[i][0] * inset * s, z = p[1] + n[i][1] * inset * s;
    return [x, F.top(x, z) + drop, z];
  }));
}

// --- The shell of the bay ---------------------------------------------------------------------------------------------------

/** Gutter with its rubber seal, inner wings with strut towers, firewall, front frame, floor. wideCore, slam: see ENGINES. */
function bayShell(m, F, { wideCore = false, slam: sunk = 0.05 }) {
  const { side, top, fire, front, inner, pan, shelf } = F;
  m.use('body');
  m.skin(loopRings(F, [[0, 0], [0.0008, -0.002], [0.002, -0.005], [0.003, -0.02], [0.006, -0.027], [0.012, -0.029], [0.032, -0.03], [0.038, -0.032], [0.042, -0.04], [0.043, -0.055]]));
  const seal = loopRings(F, [[0.02, -0.0235]])[0];
  m.use('rubber').tube([...seal, seal[0], seal[1]], 0.0065, { radial: 6 });

  // Inner wing: from the gutter down to a shelf over the wheel house, then into the well.
  const from = fire - 0.012, to = front + 0.01, Z = 30;
  m.both(() => {
    const rows = [[], [], [], [], [], [], [], [], []];
    for (let i = 0; i <= Z; i++) {
      const z = from + (to - from) * i / Z, xs = side(z) - 0.0425, ys = top(xs, z) - 0.05, sy = Math.min(shelf(z), ys - 0.05), wide = xs - inner;
      [[xs, ys], [xs, ys - 0.02], [xs - 0.004, sy + 0.03], [xs - 0.012, sy + 0.009], [xs - 0.03, sy], [inner + Math.min(0.03, wide * 0.4), sy - 0.003], [inner + 0.008, sy - 0.01], [inner, sy - 0.03], [inner, pan]]
        .forEach(([x, y], k) => rows[k].push([x, y, z]));
    }
    m.use('body').skin(rows, { closed: false, turn: true });
    // Two pressed beads and the seam with its spot welds.
    for (const y of [0.06, 0.12]) m.skin([-1, -0.5, 0, 0.5, 1].map((k) => Array.from({ length: 13 }, (_, j) => { const z = fire + 0.14 + j * 0.05, e = Math.sin(Math.PI * j / 12) ** 0.4; return [inner - 0.0002 - 0.005 * e * Math.cos(k * 1.57), shelf(F.d.axle) - 0.05 - y + k * 0.012, z]; })), { closed: false });
  });
  // In place of the core: what one sees of the well from outside, over the wheel.
  if (wideCore) m.both(() => {
    const low = [], high = [];
    for (let i = 0; i <= Z; i++) { const z = from + (to - from) * i / Z; low.push([inner + CORE, pan, z]); high.push([inner + CORE, Math.min(shelf(z), top(side(z) - 0.0425, z) - 0.1) - 0.014, z]); }
    m.use('shade').skin([low, high], { closed: false, turn: true });
  });
  // Strut tower: a turned dome that grows out of the shelf, bearing and nuts on top.
  const [tx, ty, tz] = F.tower;
  // With a wide core taken out it ends in the shelf and goes on below only where it stands in the well: the rest would show over the wheel.
  const foot = Math.min(shelf(tz - 0.12), shelf(tz + 0.12)) - 0.03 - ty, girth = (h) => 0.1 + 0.018 * Math.min(1, (-0.055 - h) / 0.245), turn = Math.acos((inner - tx) / 0.112);
  m.both(() => m.in(at(tx, ty, tz), () => {
    m.use('body');
    if (wideCore) m.skin([pan - ty, -0.3, -0.16, foot].map((h) => Array.from({ length: 17 }, (_, k) => { const a = turn + 2 * (Math.PI - turn) * k / 16; return [Math.cos(a) * girth(h), h, -Math.sin(a) * girth(h)]; })), { closed: false });
    m.lathe([...(wideCore ? [[girth(foot), foot]] : [[0.118, -0.3], [0.112, -0.16]]), [0.1, -0.055], [0.094, -0.022], [0.086, -0.006], [0.074, 0], [0.036, 0], [0.034, -0.004]], 34);
    m.use('rubber').lathe([[0.034, -0.004], [0.026, 0.003], [0.018, 0.004]], 22);
    m.use('steel').lathe([[0.018, 0.001], [0.018, 0.008], [0.009, 0.009], [0.009, 0.02], [0, 0.02]], 16);
    for (let k = 0; k < 14; k++) { const a = k / 14 * 6.283; m.use('body').in(at(Math.cos(a) * 0.0885, -0.0115, Math.sin(a) * 0.0885), () => m.lathe([[0.003, 0], [0.002, 0.0012], [0, 0.0014]], 6)); }
  }));

  // Firewall under the scuttle.
  const X = 26, wide = side(fire + 0.02) - 0.03, wall = [[], [], [], [], []];
  for (let i = 0; i <= X; i++) {
    const x = wide * (1 - 2 * i / X), z0 = cowlEdge(F.d, x) + 0.043, y0 = top(x, z0) - 0.05, z1 = Math.max(z0, fire);
    [[y0, z0], [y0 - 0.004, Math.max(z0 - 0.004, z1 - 0.008)], [y0 - 0.014, z1], [y0 - 0.09, fire], [pan, fire]].forEach(([y, z], k) => wall[k].push([x, y, z]));
  }
  m.use('body').skin(wall, { closed: false });

  // Front frame: a panel behind the nose, bent down in front of the radiator; behind it the closed front.
  const reach = side(front) - 0.035, slam = [[], [], [], [], [], []];
  for (let i = 0; i <= X; i++) {
    const x = reach * (1 - 2 * i / X), z0 = Math.max(F.nose(x) - 0.042, front + 0.02), y0 = top(x, z0) - sunk, y1 = top(x, front) - sunk;
    [[y0, z0], [y0 - 0.001, z0 - 0.006], [y1, front + 0.008], [y1 - 0.002, front + 0.003], [y1 - 0.008, front], [y1 - 0.034, front]].forEach(([y, z], k) => slam[k].push([x, y, z]));
  }
  m.skin(slam, { closed: false, turn: true });
  const yf = top(0, front) - 0.07, V = [[-reach, pan], [reach, pan], [reach, yf], [-reach, yf]].map(([x, y]) => m.use('blackSteel').vert(x, y, front + 0.004, 0, 0, -1));
  m.quad(V[0], V[3], V[2], V[1]);
  const y = (x, z) => top(x, z) - sunk;
  bolts(m, [-0.52, -0.36, 0.36, 0.52].map((x) => [x, y(x, front + 0.03), front + 0.03]), [0, 1, 0.12], 0.007);
  // Catch in the middle, rubber stops at the corners.
  m.in(at(0, y(0, front + 0.05) + 0.001, front + 0.05), () => {
    m.use('blackSteel').plate(rounded([[-0.055, -0.026], [0.055, -0.026], [0.055, 0.026], [-0.055, 0.026]], 0.01), 0.004, { holes: [rounded([[-0.012, -0.02], [0.012, -0.02], [0.012, 0.022], [-0.012, 0.022]], 0.004)] });
    m.use('zinc').in(at(0.022, 0.009, 0), () => m.box(0.007, 0.012, 0.04, 0.002)); m.in(at(-0.022, 0.009, 0), () => m.box(0.007, 0.012, 0.04, 0.002));
    m.use('steel').tube(bent([[0.03, 0.012, 0.012], [-0.005, 0.012, 0.012], [-0.034, 0.014, 0.03]], 0.006), 0.0026, { radial: 7, caps: true });
    bolts(m, [[-0.043, 0.004, 0], [0.043, 0.004, 0]], [0, 1, 0], 0.006);
  });
  m.both(() => m.use('rubber').in(at(0.6, y(0.6, front + 0.022), front + 0.022), () => m.lathe([[0.014, -0.002], [0.014, 0.008], [0.011, 0.02], [0.006, 0.024], [0, 0.024]], 16)));

  // Floor, front axle beam and steering rack, far down in the dark.
  const P = [[-inner, fire], [inner, fire], [inner, front], [-inner, front]].map(([x, z]) => m.use('shade').vert(x, pan + 0.001, z, 0, 1, 0));
  m.quad(P[0], P[3], P[2], P[1]);
  m.use('blackSteel').in(at(0, pan + 0.05, F.d.axle + 0.02), () => m.box(inner * 2, 0.07, 0.12, 0.012));
  m.tube([[-inner, pan + 0.13, F.d.axle + 0.17], [inner, pan + 0.13, F.d.axle + 0.17]], 0.022);

  // Hinge feet of the lid on the scuttle.
  const [, py, pz] = F.pivot;
  m.both(() => m.use('blackSteel').in(at(F.corner[0] - 0.05, py, pz), () => {
    m.in(at(0, -0.02, 0.012), () => m.box(0.006, 0.05, 0.05, 0.002));
    m.use('steel').in(at(-0.008, 0, 0, 0, 0, -Math.PI / 2), () => m.lathe([[0.007, 0], [0.007, 0.016], [0, 0.016]], 12));
  }));
}

// --- Light in the bay ---------------------------------------------------------------------------------------------------------

const CELL = 0.026;
const WAYS = [[0, 0, 1.3], [1, 0, 0.8], [-1, 0, 0.8], [0, 1, 0.9], [0, -1, 0.35], [1, 1, 0.55], [-1, 1, 0.55], [1, -1, 0.25], [-1, -1, 0.25]];

/**
 * How much of the hall each vertex sees through the opening, written into the last byte of aSurf. The parts fill a grid of
 * cells, and light is walked down through it in nine directions. The raised lid behind the bay takes most of the light from there.
 */
function* skyLight(F, molds) {
  const x0 = -0.86, y0 = F.pan - 0.05, z0 = F.fire - 0.16, X = Math.ceil(1.72 / CELL), Z = Math.ceil((F.nose(0) - z0 + 0.03) / CELL), y1 = F.top(0, F.fire) + 0.08, Y = Math.ceil((y1 - y0) / CELL);
  const n = X * Y * Z, full = new Float32Array(n), cell = (i, j, k) => (j * Z + k) * X + i;
  const put = (x, y, z, w) => { const i = Math.floor((x - x0) / CELL), j = Math.floor((y - y0) / CELL), k = Math.floor((z - z0) / CELL); if (i >= 0 && j >= 0 && k >= 0 && i < X && j < Y && k < Z) full[cell(i, j, k)] += w; };
  for (const m of molds) {
    const p = m.pos, I = m.index;
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3, ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
      const area = 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx), s = Math.min(24, Math.ceil(Math.max(Math.hypot(ux, uy, uz), Math.hypot(vx, vy, vz)) / CELL)), w = area / (CELL * CELL) / (s * s) * 0.8;
      for (let i = 0; i < s; i++) for (let j = 0; j < s; j++) { let u = (i + 0.5) / s, v = (j + 0.5) / s; if (u + v > 1) { u = 1 - u; v = 1 - v; } put(p[a] + ux * u + vx * v, p[a + 1] + uy * u + vy * v, p[a + 2] + uz * u + vz * v, w); }
    }
    yield;
  }
  // Light from above falls in through the opening only.
  const open = new Uint8Array(X * Z), seen = [0, 1, 2].map(() => new Float32Array(n)), low = new Float32Array(n);
  for (let k = 0; k < Z; k++) for (let i = 0; i < X; i++) open[k * X + i] = F.sd(x0 + (i + 0.5) * CELL, z0 + (k + 0.5) * CELL) > 0.01 ? 1 : 0;
  const skin = new Int16Array(X * Z);
  for (let k = 0; k < Z; k++) for (let i = 0; i < X; i++) skin[k * X + i] = Math.floor((F.top(x0 + (i + 0.5) * CELL, z0 + (k + 0.5) * CELL) - y0) / CELL);
  // seen: light on faces that look up, along x and along z (either way: a bay is lit from all sides alike but for the lid).
  let norm = [0, 0, 0];
  for (const [dx, dz, w] of WAYS) {
    const l = Math.hypot(dx, 1, dz), g = [w / l, w * Math.abs(dx) / l, w * Math.abs(dz) / l], light = new Float32Array(n);
    norm = norm.map((v, c) => v + g[c]);
    for (let j = Y - 1; j >= 0; j--) for (let k = 0; k < Z; k++) for (let i = 0; i < X; i++) {
      const at = cell(i, j, k), a = i + dx, b = k + dz, over = j >= skin[k * X + i];
      let v = 1;
      if (!over) {
        if (a < 0 || b < 0 || a >= X || b >= Z) v = 0;
        else if (j + 1 >= skin[b * X + a]) v = open[b * X + a];
        else { const q = cell(a, j + 1, b); v = light[q] * Math.max(0, 1 - full[q]); }
      }
      light[at] = v;
      seen[0][at] += v * g[0]; seen[1][at] += v * g[1]; seen[2][at] += v * g[2]; low[at] += v * 0.111;
    }
    yield;
  }
  const read = (f, x, y, z) => {
    const u = Math.min(X - 1.001, Math.max(0, (x - x0) / CELL - 0.5)), v = Math.min(Y - 1.001, Math.max(0, (y - y0) / CELL - 0.5)), w = Math.min(Z - 1.001, Math.max(0, (z - z0) / CELL - 0.5));
    const i = u | 0, j = v | 0, k = w | 0, a = u - i, b = v - j, c = w - k, o = cell(i, j, k), Q = Z * X;
    const e = (q) => (f[q] * (1 - a) + f[q + 1] * a) * (1 - c) + (f[q + X] * (1 - a) + f[q + X + 1] * a) * c;
    return e(o) * (1 - b) + e(o + Q) * b;
  };
  for (const m of molds) {
    for (let i = 0; i < m.count; i++) {
      const k = i * 3, nx = m.nrm[k], ny = m.nrm[k + 1], nz = m.nrm[k + 2], x = m.pos[k] + nx * CELL * 1.25, y = m.pos[k + 1] + (ny + 0.25) * CELL * 1.1, z = m.pos[k + 2] + nz * CELL * 1.25;
      const across = nx * nx * read(seen[1], x, y, z) / norm[1] + nz * nz * read(seen[2], x, y, z) / norm[2], up = ny * ny * (ny > 0 ? read(seen[0], x, y, z) / norm[0] : 0.35 * read(low, x, y, z));
      m.surf[i * 4 + 3] = Math.round(255 * Math.min(1, 0.08 + 0.96 * (across + up) ** 0.85));
      if ((i & 8191) === 8191) yield;
    }
  }
}

/** Sides of the dark core of the car (js/car/model.js underbody()) outside the well, m. */
const CORE = 0.025;

// --- The lid ---------------------------------------------------------------------------------------------------------------

/** Meshes of the car's outside: everything hung directly on the body, but not the clear covers. */
const outside = (model) => model.group.children.filter((o) => o.isMesh && o.geometry.index && o.geometry.attributes.uv && !o.material.transparent);

/**
 * Take the lid out of the car's own meshes: the skin inside the line, cut exactly along it, and whatever lies on it (vents,
 * scoop, washer jets). @returns { cut: [{ mesh, geometry, triangles: [place in the index, a, b, c, ...] }], parts: [{ mesh, geometry }] }
 */
function* takeLid(model, F, wideCore) {
  const cut = [], parts = [], back = F.corner[1] - 0.01, nose = F.nose(0) + 0.01, wide = F.d.halfWidth, floor = F.pan + 0.005;
  let seen = 0;
  for (const mesh of outside(model)) {
    const g = mesh.geometry, P = g.attributes.position.array, Nn = g.attributes.normal.array, U = g.attributes.uv.array, I = g.index.array, skin = mesh.material === model.paint;
    const out = [], pos = [], nrm = [], uv = [], idx = [], ids = new Map(), depth = new Map();
    const sdAt = (v) => { let s = depth.get(v); if (s === undefined) { s = F.sd(P[v * 3], P[v * 3 + 2]) - (skin ? 0.0018 : 0); depth.set(v, s); } return s; };
    const push = (a, b, t) => { // vertex between a and b
      for (const [from, to, n] of [[P, pos, 3], [Nn, nrm, 3], [U, uv, 2]]) for (let c = 0; c < n; c++) to.push(from[a * n + c] + (from[b * n + c] - from[a * n + c]) * t);
      return pos.length / 3 - 1;
    };
    const keep = (v) => { let i = ids.get(v); if (i === undefined) { i = push(v, v, 0); ids.set(v, i); } return i; };
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t], b = I[t + 1], c = I[t + 2], za = P[a * 3 + 2], zb = P[b * 3 + 2], zc = P[c * 3 + 2], hi = Math.max(za, zb, zc), lo = Math.min(za, zb, zc);
      if (hi < back || lo > nose) continue;
      if (++seen % 4096 === 0) yield; // a skin with many faces takes long
      const xs = [P[a * 3], P[b * 3], P[c * 3]], ys = [P[a * 3 + 1], P[b * 3 + 1], P[c * 3 + 1]], x = (xs[0] + xs[1] + xs[2]) / 3, z = (za + zb + zc) / 3, yLo = Math.min(...ys);
      if (Math.abs(x) < wide && Math.min(ys[0] - F.top(xs[0], za), ys[1] - F.top(xs[1], zb), ys[2] - F.top(xs[2], zc)) > -0.02) {
        const s = [sdAt(a), sdAt(b), sdAt(c)], n = (s[0] > 0) + (s[1] > 0) + (s[2] > 0);
        if (n === 3) { out.push(t, a, b, c); idx.push(keep(a), keep(b), keep(c)); }
        else if (n && skin) {
          // Cut along the line: walk round the triangle and keep what is inside.
          const v = [a, b, c], poly = [];
          for (let i = 0; i < 3; i++) {
            const j = (i + 1) % 3, p = v[i], q = v[j];
            if (s[i] > 0) poly.push(keep(p));
            if (s[i] > 0 !== s[j] > 0) {
              let u0 = 0, u1 = 1;
              for (let k = 0; k < 14; k++) { const u = (u0 + u1) / 2, d = F.sd(P[p * 3] + (P[q * 3] - P[p * 3]) * u, P[p * 3 + 2] + (P[q * 3 + 2] - P[p * 3 + 2]) * u) - 0.0018; if (d > 0 === s[i] > 0) u0 = u; else u1 = u; }
              poly.push(push(p, q, (u0 + u1) / 2));
            }
          }
          for (let i = 2; i < poly.length; i++) idx.push(poly[0], poly[i - 1], poly[i]);
        }
        continue;
      }
      // The dark core that closes the car from below stands where the engine goes.
      const side = wideCore && mesh.name === 'underbody' && Math.max(...xs) - Math.min(...xs) < 1e-4; // upright and lengthwise: a side of the core
      if ((side || Math.min(...xs) < F.inner && Math.max(...xs) > -F.inner) && Math.max(...ys) > floor && yLo < F.top(x, z) - 0.02 && hi > F.fire + 0.004 && lo < F.front - 0.004) out.push(t, a, b, c);
    }
    if (out.length) cut.push({ mesh, geometry: g, triangles: out });
    if (idx.length) {
      const h = new THREE.BufferGeometry();
      h.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); h.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3)); h.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      h.setIndex(idx);
      parts.push({ mesh, geometry: h });
    }
    yield;
  }
  return { cut, parts };
}

/** Cut-outs of the inner frame for the left half, [across 0..1, from the windscreen 0 to the nose 1]. */
const FRAME_HOLES = [
  [[0.05, 0.1], [0.2, 0.1], [0.31, 0.36], [0.4, 0.62], [0.05, 0.66]],
  [[0.34, 0.1], [0.66, 0.12], [0.84, 0.3], [0.86, 0.58], [0.54, 0.62], [0.44, 0.34]],
  [[0.05, 0.75], [0.43, 0.71], [0.47, 0.88], [0.05, 0.89]],
  [[0.58, 0.7], [0.86, 0.67], [0.84, 0.84], [0.61, 0.88]],
];

/** Underside of the lid: turned edge, pressed frame with ribs and cut-outs, the panel behind it, catch, stops, hinge arms. */
function lidInside(m, F) {
  const { top, d } = F, place = (u, v) => {
    const guess = 0.5 * F.corner[0] * u, z0 = cowlEdge(d, guess * 2) + 0.012, z1 = F.nose(Math.min(F.corner[0] * 0.8, guess * 2)) - 0.012, z = z0 + (z1 - z0) * v, w = F.side(Math.min(F.nose(0) - 0.12, Math.max(F.corner[1] + 0.02, z)));
    return [u * (w - 0.014), z];
  };
  m.use('body');
  m.open = 235;
  m.skin(loopRings(F, [[0.0018, 0], [0.0018, -0.002], [0.0026, -0.008], [0.005, -0.012], [0.009, -0.0135], [0.018, -0.0135], [0.021, -0.0115]]), { turn: true });
  // Frame: one sheet with holes, 17 mm under the skin; its edges bend up to the panel.
  const FACE = -0.0165, rim = loopRings(F, [[0.0195, FACE]])[0].map(([x, , z]) => [x, z]), holes = [];
  for (const h of FRAME_HOLES) { const p = rounded(h.map(([u, v]) => place(u, v)), 0.045, 6); holes.push(p, p.map(([x, z]) => [-x, z]).reverse()); }
  const round = (u, v, r) => { const [x, z] = place(u, v); return Array.from({ length: 16 }, (_, j) => { const a = j / 16 * Math.PI * 2; return [x + Math.cos(a) * r, z + Math.sin(a) * r]; }); };
  for (const [u, v, r] of [[0.14, 0.946, 0.013], [0.3, 0.946, 0.013], [0.46, 0.944, 0.013], [0.62, 0.936, 0.013], [0.925, 0.46, 0.012], [0.925, 0.62, 0.012], [0.92, 0.3, 0.012], [0.51, 0.66, 0.012]]) { const p = round(u, v, r); holes.push(p, p.map(([x, z]) => [-x, z]).reverse()); }
  const v2 = (p) => p.map(([x, z]) => new THREE.Vector2(x, z)), area = (p) => THREE.ShapeUtils.area(v2(p)), ccw = (p, yes) => (area(p) > 0 === yes ? p : [...p].reverse());
  const outer = ccw(rim, true), inside = holes.map((p) => ccw(p, false)), n = new THREE.Vector3(), down = (x, z, y) => { F.body.topNormal(x, z, n); return m.vert(x, top(x, z) + y, z, -n.x, -n.y, -n.z); };
  const flat = [outer, ...inside].flat(), ids = flat.map(([x, z]) => down(x, z, FACE)), halves = new Map();
  // The sheet follows the crown of the bonnet: long edges are halved until they do. Neighbours share an edge, so no cracks.
  const half = (a, b) => {
    const key = a < b ? a * 65536 + b : b * 65536 + a;
    let i = halves.get(key);
    if (i === undefined) { i = flat.push([(flat[a][0] + flat[b][0]) / 2, (flat[a][1] + flat[b][1]) / 2]) - 1; ids.push(down(...flat[i], FACE)); halves.set(key, i); }
    return i;
  };
  const sheet = (a, b, c) => {
    const l = [[a, b], [b, c], [c, a]].map(([p, q]) => Math.hypot(flat[p][0] - flat[q][0], flat[p][1] - flat[q][1])), k = l.indexOf(Math.max(...l));
    if (l[k] < 0.1) { m.tri(ids[a], ids[b], ids[c]); return; }
    const [p, q, r] = [[a, b, c], [b, c, a], [c, a, b]][k], h = half(p, q);
    sheet(p, h, r); sheet(h, q, r);
  };
  for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(v2(outer), inside.map(v2))) sheet(a, b, c);
  for (const p of [outer, ...inside]) {
    const N = p.length, off = (k) => p.map((q, i) => { const a = p[(i + N - 1) % N], b = p[(i + 1) % N], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [q[0] + (b[1] - a[1]) / l * k, q[1] - (b[0] - a[0]) / l * k]; });
    m.skin([[0, FACE], [0.0018, FACE + 0.0006], [0.004, FACE + 0.003], [0.0065, FACE + 0.0125]].map(([k, y]) => off(k).map(([x, z]) => [x, top(x, z) + y, z])), { turn: true });
  }
  // The panel seen through the cut-outs: darker, it lies deeper.
  m.open = 120;
  const A = 28, B = 22, id = [];
  for (let i = 0; i <= A; i++) for (let j = 0; j <= B; j++) { const u = 2 * i / A - 1, [x, z] = place(Math.abs(u), 0.02 + 0.96 * j / B); id.push(down(x * Math.sign(u), z, -0.004)); }
  for (let i = 0; i < A; i++) for (let j = 0; j < B; j++) { const a = i * (B + 1) + j; m.quad(id[a], id[a + B + 1], id[a + B + 2], id[a + 1]); }
  m.open = 235;
  // Catch loop and bracket, safety hook, rubber buffers along the front.
  const zc = F.front + 0.05, yc = top(0, zc) + FACE;
  m.in(at(0, yc - 0.001, zc, Math.PI), () => m.use('zinc').plate(rounded([[-0.045, -0.024], [0.045, -0.024], [0.045, 0.024], [-0.045, 0.024]], 0.01), 0.004));
  bolts(m, [[-0.033, yc - 0.005, zc], [0.033, yc - 0.005, zc]], [0, -1, 0], 0.006);
  m.use('steel').tube(bent([[0, yc, zc - 0.017], [0, yc - 0.03, zc - 0.017], [0, yc - 0.03, zc + 0.017], [0, yc, zc + 0.017]], 0.01), 0.0038, { radial: 10 });
  // Goosenecks from the frame back to the hinges.
  const [, py, pz] = F.pivot, xh = F.corner[0] - 0.058;
  m.both(() => {
    const y = (z) => top(xh, z) + FACE - 0.004;
    m.use('blackSteel').tube(bent([[xh, py, pz], [xh, py - 0.012, pz + 0.05], [xh, y(pz + 0.11), pz + 0.11], [xh, y(pz + 0.24), pz + 0.24]], 0.04), 0.006, { radial: 8, flat: [1, 2], caps: true });
    bolts(m, [[xh, y(pz + 0.15) - 0.006, pz + 0.15], [xh, y(pz + 0.21) - 0.006, pz + 0.21]], [0, -1, 0], 0.0065);
  });
}

/** Gas struts of both sides: the cylinder stands at the foot, the rod hangs from the lid. */
function strutShapes(F) {
  const x = F.corner[0] - 0.062, foot = [F.pivot[1] - 0.075, F.pivot[2] + 0.115], head = [-0.034, 0.64]; // [y, z]; the head as seen from the pivot
  const body = new Mold(1024), rod = new Mold(1024);
  body.both(() => body.in(at(x, 0, 0), () => {
    body.use('gloss').lathe([[0.006, 0.006], [0.0095, 0.012], [0.0095, 0.335], [0.0075, 0.342], [0.004, 0.343]], 16);
    body.use('steel').lathe([[0, -0.008], [0.006, -0.005], [0.008, 0], [0.006, 0.006], [0.004, 0.013]], 12);
  }));
  rod.both(() => rod.in(at(x, 0, 0, Math.PI), () => {
    rod.use('polished').lathe([[0.004, 0.008], [0.004, 0.3]], 12);
    rod.use('steel').lathe([[0, -0.008], [0.006, -0.005], [0.008, 0], [0.006, 0.006], [0.004, 0.013]], 12);
  }));
  return { foot, head, body, rod };
}

// --- Putting it together ----------------------------------------------------------------------------------------------------

/**
 * Bonnet, bay and engine of a car in the garage. Hung into model.group at once; until setOpen() gets more than 0 the car looks
 * and draws as before. The building runs in pieces: call step() once per frame until it returns true (setOpen() finishes
 * what is left of the first build).
 * @param {object} model buildModel() of js/car/model.js: group, paint, design, id
 * @param {object} spec CarSpec (its id picks the engine)
 * @param {object} build js/car/build.js
 * @returns {{ group: THREE.Group, available: boolean, ready: boolean, step(ms?: number): boolean, setParts(build): void,
 *   setOpen(t: number): void, open: number, lid: THREE.Group, frame: object, dispose(): void }}
 *   available: false for a car without an engine: its lid never opens
 */
export function createEngineBay(model, spec, build) {
  const id = model.id ?? spec.id, engine = ENGINES[id], group = new THREE.Group(), lid = new THREE.Group();
  group.name = 'engineBay'; lid.name = 'bonnet';
  group.visible = false;
  let look = cleanBuild(id, build), open = 0, gone = false;
  if (!engine) return { group, lid, available: false, ready: true, frame: null, get open() { return 0; }, step: () => true, setParts() {}, setOpen() {}, dispose() { group.removeFromParent(); } };

  const material = createBayMaterial(), meshes = { shell: null, engine: null, inside: null, body: null, rod: null }, over = [];
  let F = null, skin = null, struts = null, cut = null, shellMold = null, lit = false;
  const add = (to, geometry, mat = material) => { const m = new THREE.Mesh(geometry, mat); m.castShadow = m.receiveShadow = true; to.add(m); return m; };
  const partsOf = (b) => ({ turbo: !!b.turbo, intake: b.intake });

  function paintLook() {
    const hex = PAINTS[look.paint].hex, own = skin.userData;
    own.setColor(hex); own.setFinish(look.finish); own.setCarbonBonnet(look.carbonBonnet);
    material.userData.setBody(hex, look.finish === 'matte'); material.userData.setAccent(engine.accent);
  }
  /** Skin of the car as the bay needs it: whole while the lid is shut, without lid and core while it is up. */
  function carve(on) {
    if (on === lit || !cut) return;
    lit = on;
    model.paint.userData.setBonnet(on);
    for (const { mesh, geometry, triangles } of cut) {
      if (mesh.geometry !== geometry) continue; // the car has other parts by now, this mesh is gone
      const I = geometry.index;
      for (let i = 0; i < triangles.length; i += 4) for (let k = 0; k < 3; k++) I.array[triangles[i] + k] = on ? triangles[i + 1] : triangles[i + 1 + k];
      I.needsUpdate = true;
    }
  }
  function* liftLid() {
    const taken = yield* takeLid(model, F, engine.wideCore);
    for (const m of over.splice(0)) { m.removeFromParent(); m.geometry.dispose(); }
    cut = taken.cut;
    for (const { mesh, geometry } of taken.parts) {
      const m = add(lid, geometry, mesh.material === model.paint ? skin : mesh.material);
      m.position.set(0, -F.pivot[1], -F.pivot[2]);
      over.push(m);
    }
  }
  /** Engine for the parts of `look`, with the light in the bay around it. */
  function* fillBay() {
    const m = new Mold(32768);
    yield* engine.build(m, F, partsOf(look));
    yield* skyLight(F, [shellMold, m]);
    for (const [name, mold] of [['shell', shellMold], ['engine', m]]) {
      const g = mold.build(), old = meshes[name];
      if (old) { old.geometry.dispose(); old.geometry = g; } else meshes[name] = add(group, g);
      yield;
    }
  }
  function* everything() {
    const body = new Body(model.design);
    F = bayFrame(body, id);
    skin = createCarPaint({ map: model.paint.map, gaps: gapField(body, id), design: model.design });
    paintLook();
    yield;
    shellMold = new Mold(16384);
    bayShell(shellMold, F, engine);
    yield;
    yield* fillBay();
    const inside = new Mold(8192);
    lidInside(inside, F);
    meshes.inside = add(lid, inside.build());
    meshes.inside.position.set(0, -F.pivot[1], -F.pivot[2]);
    yield;
    struts = strutShapes(F);
    meshes.body = add(group, struts.body.build()); meshes.rod = add(group, struts.rod.build());
    lid.position.set(0, F.pivot[1], F.pivot[2]);
    group.add(lid);
    yield* liftLid();
  }
  let jobs = everything(), built = false;
  const step = (ms = 8) => {
    if (gone || !jobs) return true;
    const end = performance.now() + ms;
    do { if (jobs.next().done) { jobs = null; built = true; return true; } } while (performance.now() < end);
    return false;
  };
  const finish = () => step(Infinity);
  const run = (work) => { for (const none of work) void none; };

  model.group.add(group);
  return {
    group, lid, available: true,
    get ready() { return built; },
    get open() { return open; },
    get frame() { return F; },
    step,

    /** Show another build: paint, finish and lid at once; another engine is built by the next step() calls and then takes the place of the old one. */
    setParts(next) {
      const before = look;
      look = cleanBuild(id, next);
      if (gone || !F) return;
      if (!built) finish();
      paintLook();
      if (cut.some((c) => c.mesh.geometry !== c.geometry)) {
        // Body parts were swapped: the car's meshes are new and whole. The skin itself is left out by its material all the while.
        lit = false;
        run(liftLid());
        carve(open > 0);
      }
      if (before.turbo !== look.turbo || before.intake !== look.intake) jobs = fillBay();
    },

    /** t: 0 shut (nothing of the bay is drawn) to 1 open; a little more than 1 for the settle. */
    setOpen(t) {
      if (gone) return;
      if (t > 0 && !built) finish();
      open = Math.max(0, t);
      if (!built) return;
      group.visible = open > 0;
      carve(open > 0);
      const a = open * OPEN_ANGLE, c = Math.cos(a), s = Math.sin(a), [hy, hz] = struts.head, y = F.pivot[1] + hy * c + hz * s, z = F.pivot[2] + hz * c - hy * s, [fy, fz] = struts.foot, turn = Math.atan2(z - fz, y - fy);
      lid.rotation.x = -a;
      meshes.body.position.set(0, fy, fz); meshes.rod.position.set(0, y, z);
      meshes.body.rotation.x = meshes.rod.rotation.x = turn;
    },

    /** Shut the lid at once and free everything. */
    dispose() {
      if (gone) return;
      carve(false);
      gone = true; jobs = null; open = 0;
      group.removeFromParent();
      for (const m of [...Object.values(meshes), ...over]) m?.geometry.dispose();
      material.userData.free();
      skin?.dispose();
    },
  };
}
