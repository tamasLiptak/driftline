// Parts that give a front its depth: walls with real openings, window reveals and frames, ledges, bays, balconies, fire escapes,
// shop fronts set back under a fascia. A front looks toward +z; x runs to the right, z is the plane of the wall.
import { SKIN } from './materials.js';

const DARK = [0.03, 0.032, 0.036], IRON = [0.035, 0.05, 0.047], STONE = [0.24, 0.23, 0.205];
const shade = (c, k) => c.map((v) => v * k);

/** Wall from x0..x1, y0..y1 around holes [x0, y0, x1, y1]; the photo runs on across its pieces. */
export function wallAround(s, x0, x1, y0, y1, z, holes, color, skin) {
  const ys = [...new Set([y0, y1, ...holes.flatMap((h) => [h[1], h[3]])])].filter((y) => y >= y0 && y <= y1).sort((a, b) => a - b);
  for (let i = 0; i + 1 < ys.length; i++) {
    const a = ys[i], b = ys[i + 1]; let x = x0;
    const piece = (u) => { if (u - x > 0.001) s.quad([x, a, z], [u, a, z], [u, b, z], [x, b, z], color, skin, [x, a, u, a, u, b, x, b]); };
    for (const h of holes.filter((o) => o[1] <= a + 1e-6 && o[3] >= b - 1e-6).sort((p, q) => p[0] - q[0])) { piece(h[0]); x = h[2]; }
    piece(x1);
  }
}
/** The four sides of a hole that goes `deep` into the wall, darker the deeper it is. */
export function reveal(s, [x0, y0, x1, y1], z, deep, color, skin) {
  const b = z - deep, c = shade(color, 0.6);
  s.quad([x0, y0, z], [x0, y0, b], [x0, y1, b], [x0, y1, z], c, skin); s.quad([x1, y0, b], [x1, y0, z], [x1, y1, z], [x1, y1, b], c, skin);
  s.quad([x0, y0, z], [x1, y0, z], [x1, y0, b], [x0, y0, b], shade(color, 0.8), skin); s.quad([x0, y1, b], [x1, y1, b], [x1, y1, z], [x0, y1, z], shade(color, 0.4), skin);
}
/** Plate on a wall, z0 (at the wall) to z1, without its back. */
export function plate(s, x0, y0, x1, y1, z0, z1, c, skin = SKIN.paint) {
  s.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], c, skin); s.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], c, skin); s.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], c, skin);
  s.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], c, skin); s.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], shade(c, 0.45), skin);
}
/** Frame and glass in a hole. id 0..1 decides what is behind it: a room, a curtain, nothing. panes: across, up. */
export function glazing(s, [x0, y0, x1, y1], z, id, frame, [nx, ny] = [2, 2], t = 0.07) {
  const a = (x1 - x0) / 2, b = (y1 - y0) / 2;
  s.quad([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], [id, 0, 0], SKIN.pane, [-a, -b, a, -b, a, b, -a, b]);
  plate(s, x0, y0, x0 + t, y1, z, z + 0.08, frame); plate(s, x1 - t, y0, x1, y1, z, z + 0.08, frame); plate(s, x0 + t, y0, x1 - t, y0 + t, z, z + 0.08, frame); plate(s, x0 + t, y1 - t, x1 - t, y1, z, z + 0.08, frame);
  for (let i = 1; i < nx; i++) { const x = x0 + (x1 - x0) * i / nx; plate(s, x - t * 0.4, y0 + t, x + t * 0.4, y1 - t, z, z + 0.06, frame); }
  for (let i = 1; i < ny; i++) { const y = y0 + (y1 - y0) * (i === 1 && ny === 2 ? 0.62 : i / ny); plate(s, x0 + t, y - t * 0.4, x1 - t, y + t * 0.4, z, z + 0.05, frame); }
}
/** Ledge in steps that grow outward, along x0..x1 with its foot at y. */
export function cornice(s, x0, x1, y, z, c, { out = 0.5, teeth = 0.7 } = {}) {
  plate(s, x0, y, x1, y + 0.22, z, z + out * 0.3, c, SKIN.stone); plate(s, x0 - 0.05, y + 0.42, x1 + 0.05, y + 0.62, z, z + out, c, SKIN.stone); plate(s, x0 - 0.1, y + 0.62, x1 + 0.1, y + 0.74, z, z + out * 1.18, c, SKIN.stone);
  plate(s, x0, y + 0.22, x1, y + 0.42, z, z + out * 0.2, shade(c, 0.6), SKIN.stone);
  if (teeth) for (let x = x0 + teeth / 2; x < x1; x += teeth) plate(s, x - teeth * 0.18, y + 0.2, x + teeth * 0.18, y + 0.42, z + out * 0.2, z + out * 0.78, c, SKIN.stone);
}
const rail = (s, points, y, high, gap = 0.16) => { // railing along a line of [x, z]
  for (let i = 0; i + 1 < points.length; i++) {
    const [a, b] = [points[i], points[i + 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(l / gap)), at = (t, h) => [a[0] + (b[0] - a[0]) * t, y + h, a[1] + (b[1] - a[1]) * t];
    s.beam(at(0, high), at(1, high), 0.07, 0.05, IRON); s.beam(at(0, 0.1), at(1, 0.1), 0.04, 0.04, IRON); s.beam(at(0, 0), at(0, high), 0.06, 0.06, IRON);
    for (let k = 1; k < n; k++) { const p = at(k / n, 0.1), q = at(k / n, high), e = 0.012; s.quad([p[0] - e, p[1], p[2] + e], [p[0] + e, p[1], p[2] - e], [q[0] + e, q[1], q[2] - e], [q[0] - e, q[1], q[2] + e], IRON).quad([p[0] + e, p[1], p[2] - e], [p[0] - e, p[1], p[2] + e], [q[0] - e, q[1], q[2] + e], [q[0] + e, q[1], q[2] - e], IRON); }
  }
  const e = points[points.length - 1]; s.beam([e[0], y, e[1]], [e[0], y + high, e[1]], 0.06, 0.06, IRON);
};
function balcony(s, x, y, z, wide, deep) {
  s.box(x - wide / 2, y - 0.16, z, x + wide / 2, y, z + deep, STONE, SKIN.stone);
  for (const o of [-1, 1]) s.beam([x + o * wide * 0.36, y - 0.7, z + 0.05], [x + o * wide * 0.36, y - 0.14, z + deep * 0.8], 0.12, 0.14, IRON);
  const w = wide / 2 - 0.05, d = z + deep - 0.05; rail(s, [[x - w, z], [x - w, d], [x + w, d], [x + w, z]], y, 1);
}
/** Iron lantern with four panes, its ring at x, y, z; k: size. */
export function lantern(s, x, y, z, k = 1, light = [2.6, 1.35, 0.5]) {
  const at = (u, v, w) => [x + u * k, y + v * k, z + w * k];
  s.tube([at(0, 0, 0), at(0, -0.1, 0)], 0.018 * k, IRON, 4); s.tube([at(0, -0.06, 0), at(0, -0.16, 0), at(0, -0.2, 0), at(0, -0.34, 0), at(0, -0.36, 0)], [0.03, 0.07, 0.1, 0.27, 0.27].map((r) => r * k), IRON, 4);
  const top = [[0.2, 0.2], [0.2, -0.2], [-0.2, -0.2], [-0.2, 0.2]], a = -0.36, b = -0.86, n = 0.66;
  for (let i = 0; i < 4; i++) {
    const [px, pz] = top[i], [qx, qz] = top[(i + 1) % 4];
    s.quad(at(px * n, b, pz * n), at(qx * n, b, qz * n), at(qx, a, qz), at(px, a, pz), light, SKIN.flame, [-1, -1, 1, -1, 1, 1, -1, 1]);
    s.beam(at(px * n, b, pz * n), at(px, a, pz), 0.028 * k, 0.028 * k, IRON); s.beam(at(px * n, b, pz * n), at(qx * n, b, qz * n), 0.034 * k, 0.034 * k, IRON); s.beam(at(px, a, pz), at(qx, a, qz), 0.03 * k, 0.03 * k, IRON);
  }
  s.block(x, y + (b - 0.05) * k, z, 0.29 * k, 0.05 * k, 0.29 * k, IRON); s.tube([at(0, b - 0.04, 0), at(0, b - 0.12, 0)], [0.05 * k, 0.012 * k], IRON, 5);
}
/** Scroll of wrought iron in the plane of the directions u and v, from a point. */
export function scroll(s, [x, y, z], [ux, uy, uz], r, turns = 1.2, flip = 1, thick = 0.022) {
  const p = []; for (let i = 0; i <= 14; i++) { const t = i / 14, a = t * turns * 6.2832, q = r * (1 - 0.8 * t), c = Math.sin(a) * q, d = flip * (r - Math.cos(a) * q); p.push([x + ux * c, y + uy * c + d, z + uz * c]); }
  s.tube(p, thick, IRON, 4);
}
/** Doors one above the other, through which goods were hoisted from the street, their shutters open. */
function hatches(s, x, z, base, floors, wood) {
  for (let f = 0; f < floors; f++) { const y = base + f * STEP + 0.1; for (const o of [-1, 1]) { const u = x + o * 1.02; plate(s, u - 0.36, y, u + 0.36, y + 2.1, z, z + 0.08, wood); for (const e of [0.3, 1.6]) plate(s, u - 0.36, y + e, u + 0.36, y + e + 0.1, z + 0.08, z + 0.11, IRON); } plate(s, x - 0.8, y - 0.14, x + 0.8, y, z, z + 0.24, STONE, SKIN.stone); }
}
const W = 1.24, H = 1.95, SILL = 0.72, STEP = 3.3;
/**
 * Upper floors of a brick front between x0 and x1. style 0: balconies, 1: bays, 2: goods doors in the middle, 3: shutters, -1: only windows. skin: brick, or stone for plaster.
 * @param {number} seed whole number; what is behind the windows
 */
export function upperFloors(s, { x0, x1, base, floors, z, brick, trim, style, seed, skin = SKIN.brick }) {
  const span = x1 - x0 - 0.9, n = Math.max(2, Math.floor(span / 2.55)), pitch = span / n, holes = [], deep = 0.26, frame = [[0.34, 0.33, 0.29], [0.05, 0.08, 0.07], [0.2, 0.06, 0.04], [0.3, 0.3, 0.3]][seed % 4], top = base + floors * STEP;
  const id = (f, k) => { const v = Math.sin(seed * 12.9 + f * 78.2 + k * 37.7) * 43758.5; return v - Math.floor(v); }, bay = (k) => style === 1 && k % 3 === 1;
  for (let f = 0; f < floors; f++) for (let k = 0; k < n; k++) {
    const x = x0 + 0.45 + (k + 0.5) * pitch, y = base + f * STEP + SILL, hatch = style === 2 && k === n >> 1, door = hatch || (style === 0 && k % 2 === (f + seed) % 2), h = [x - W / 2, door ? base + f * STEP + 0.08 : y, x + W / 2, y + H];
    if (bay(k)) { if (f === 0) holes.push([x - 1.05, base + 0.3, x + 1.05, top - 0.5]); continue; }
    holes.push(h); reveal(s, h, z, deep, brick, skin); glazing(s, h, z - deep, id(f, k), frame, [2, door ? 3 : 2]);
    plate(s, x - W / 2 - 0.18, h[3], x + W / 2 + 0.18, h[3] + 0.26, z, z + 0.09, trim, SKIN.stone); if (seed % 2) plate(s, x - 0.13, h[3] - 0.02, x + 0.13, h[3] + 0.34, z, z + 0.16, trim, SKIN.stone);
    if (hatch) continue;
    if (door) balcony(s, x, base + f * STEP + 0.08, z, Math.min(2.3, pitch - 0.15), 0.95); else plate(s, x - W / 2 - 0.14, y - 0.13, x + W / 2 + 0.14, y, z - 0.05, z + 0.19, trim, SKIN.stone);
    if (style === 3) { const c = [[0.05, 0.12, 0.11], [0.16, 0.05, 0.035], [0.07, 0.09, 0.13]][seed % 3]; for (const o of [-1, 1]) { const u = x + o * (W / 2 + 0.33); plate(s, u - 0.29, y, u + 0.29, y + H, z, z + 0.07, c); for (let j = 0; j < 11; j++) plate(s, u - 0.21, y + 0.13 + j * 0.16, u + 0.21, y + 0.21 + j * 0.16, z + 0.07, z + 0.1, shade(c, 1.2)); } }
  }
  wallAround(s, x0, x1, base, top, z, holes, brick, skin);
  // Bays: a front and two slanting sides from the first floor to under the cornice.
  if (style === 1) for (let k = 1; k < n; k += 3) {
    const x = x0 + 0.45 + (k + 0.5) * pitch, c = [[0.09, 0.13, 0.14], [0.2, 0.17, 0.13], [0.13, 0.05, 0.04]][seed % 3], y0 = base + 0.3, y1 = top - 0.5, out = 0.8, hw = 0.62;
    const side = Math.hypot(out, 1.05 - hw), slant = Math.atan2(out, 1.05 - hw);
    for (const [cx, cz, yaw, half] of [[x, z + out, 0, hw], [x + (1.05 + hw) / 2, z + out / 2, slant, side / 2], [x - (1.05 + hw) / 2, z + out / 2, -slant, side / 2]]) s.place(cx, 0, cz, yaw, () => {
      const list = []; for (let f = 0; f < floors; f++) { const y = base + f * STEP + SILL, h = [-half + 0.14, y, half - 0.14, y + H]; list.push(h); reveal(s, h, 0, 0.1, c, SKIN.paint); glazing(s, h, -0.1, id(f, k), frame, [1, 2], 0.05); plate(s, -half + 0.1, y - 0.62, half - 0.1, y - 0.16, 0, 0.04, shade(c, 1.35)); plate(s, -half - 0.03, y - 0.1, half + 0.03, y, 0, 0.09, trim, SKIN.stone); }
      wallAround(s, -half, half, y0, y1, 0, list, c, SKIN.paint);
    });
    for (const [y, flip] of [[y0, 1], [y1, 0]]) { const p = [[x - 1.12, y, z], [x - hw - 0.03, y, z + out + 0.07], [x + hw + 0.03, y, z + out + 0.07], [x + 1.12, y, z]]; s.quad(...(flip ? [p[0], p[3], p[2], p[1]] : p), flip ? shade(c, 0.4) : DARK); }
    s.place(0, 0, 0, 0, () => plate(s, x - hw - 0.1, y1 - 0.02, x + hw + 0.1, y1 + 0.14, z, z + out + 0.14, trim, SKIN.stone)); for (const o of [-0.5, 0.5]) s.beam([x + o, y0 - 0.65, z], [x + o, y0 - 0.02, z + out * 0.85], 0.16, 0.16, trim, SKIN.stone);
  }
  if (style === 2) hatches(s, x0 + 0.45 + ((n >> 1) + 0.5) * pitch, z, base, floors, [[0.05, 0.11, 0.09], [0.16, 0.05, 0.035], [0.08, 0.1, 0.13]][seed % 3]);
  // Ledge at every floor, corner stones or pilasters.
  for (let f = 1; f < floors; f++) if (style !== 2 || f === 1) wallLedge(s, x0, x1, base + f * STEP - 0.02, z, trim, holes);
  for (const [a, o] of [[x0, 1], [x1, -1]]) {
    if (seed % 2) for (let y = base + 0.1, j = 0; y < top - 0.4; y += 0.46, j++) { const l = j % 2 ? 0.34 : 0.56; plate(s, Math.min(a, a + o * l), y, Math.max(a, a + o * l), y + 0.4, z, z + 0.07, trim, SKIN.stone); }
    else plate(s, Math.min(a, a + o * 0.5), base, Math.max(a, a + o * 0.5), top, z, z + 0.14, shade(brick, 0.85), skin);
  }
}
/** Ledge that stops at openings in its way. */
function wallLedge(s, x0, x1, y, z, c, holes) {
  let x = x0; for (const h of holes.filter((o) => o[1] < y + 0.14 && o[3] > y).sort((a, b) => a[0] - b[0])) { if (h[0] - x > 0.05) plate(s, x, y, h[0], y + 0.14, z, z + 0.12, c, SKIN.stone); x = h[2]; }
  if (x1 - x > 0.05) plate(s, x, y, x1, y + 0.14, z, z + 0.12, c, SKIN.stone);
}

/** Ground floor 0.55 .. 3.6 m: shop windows behind piers and under an awning, or doors and roller shutters. */
export function groundFloor(s, { x0, x1, z, brick, trim, shop, seed, named = false, wall = SKIN.brick }) {
  const w = x1 - x0, n = Math.max(2, Math.round(w / 4.2)), holes = [], wood = [[0.05, 0.1, 0.09], [0.16, 0.045, 0.03], [0.05, 0.06, 0.1], [0.13, 0.09, 0.05]][seed % 4], face = shop ? wood : brick, skin = shop ? SKIN.paint : wall;
  for (let k = 0; k < n; k++) {
    const x = x0 + ((k + 0.5) / n) * w, e = w / n / 2 - 0.34, door = k === seed % n, narrow = door ? Math.min(e, 0.95) : e, h = [x - narrow, 0.12, x + narrow, 2.82]; holes.push(h);
    if (door) {
      const d = 0.95; reveal(s, h, z, d, face, skin); s.box(h[0], 0, z - d, h[2], 0.14, z + 0.35, STONE, SKIN.stone);
      const b = z - d, m = [x - 0.55, 0.14, x + 0.55, 2.25]; wallAround(s, h[0], h[2], 0.12, 2.82, b, [m, [x - 0.55, 2.35, x + 0.55, 2.74]], wood, SKIN.paint);
      plate(s, ...m, b - 0.06, b - 0.02, shade(wood, 1.5)); plate(s, x - 0.38, 1.1, x + 0.38, 2.05, b - 0.02, b, shop ? [0.3, 0.11, 0.025] : DARK, shop ? SKIN.glow : SKIN.paint); plate(s, x - 0.38, 0.32, x + 0.38, 0.92, b - 0.02, b + 0.01, shade(wood, 1.1)); plate(s, x + 0.42, 1.05, x + 0.47, 1.3, b, b + 0.07, [0.5, 0.42, 0.2]);
      s.quad([x - 0.55, 2.35, b - 0.02], [x + 0.55, 2.35, b - 0.02], [x + 0.55, 2.74, b - 0.02], [x - 0.55, 2.74, b - 0.02], [0.36, 0.14, 0.035], SKIN.glow);
      s.box(x - 0.13, 2.5, z + 0.02, x + 0.13, 2.76, z + 0.26, DARK); s.quad([x - 0.1, 2.49, z + 0.05], [x + 0.1, 2.49, z + 0.05], [x + 0.1, 2.49, z + 0.23], [x - 0.1, 2.49, z + 0.23], [4, 2.5, 1.2], SKIN.glow);
    } else if (shop) {
      const d = 0.4, b = z - d, l = 0.8 + 0.25 * ((seed * 3 + k) % 3), warm = seed % 3 ? [1.1, 0.6, 0.25] : [0.95, 0.68, 0.3], g = [h[0], 0.74, h[2], 2.72], a = narrow, c = (g[3] - g[1]) / 2;
      reveal(s, h, z, d, face, skin); s.quad([g[0], g[1], b], [g[2], g[1], b], [g[2], g[3], b], [g[0], g[3], b], warm.map((v) => v * l), SKIN.shop, [-a, -c, a, -c, a, c, -a, c]);
      plate(s, h[0], 0.12, h[2], 0.74, b, b + 0.2, wood); for (let u = 0; u < 3; u++) plate(s, h[0] + 0.12 + u * 2 * a / 3, 0.24, h[0] - 0.12 + (u + 1) * 2 * a / 3, 0.62, b + 0.2, b + 0.23, shade(wood, 1.4));
      for (let u = 0; u <= 3; u++) { const q = Math.min(h[2] - 0.05, Math.max(h[0] + 0.05, h[0] + (2 * a * u) / 3)); plate(s, q - 0.05, 0.74, q + 0.05, 2.82, b, b + 0.12, wood); } plate(s, h[0], 2.2, h[2], 2.28, b, b + 0.1, wood); plate(s, h[0], 2.7, h[2], 2.82, b, b + 0.12, wood);
      if (k % 2) { // crates and pots on the pavement
        for (let u = 0; u < 3; u++) { const q = x - 0.9 + u * 0.75; s.box(q - 0.3, 0, z + 0.2, q + 0.3, 0.34 + 0.3 * (u % 2), z + 0.62, [0.22, 0.14, 0.07]); plate(s, q - 0.26, 0.34 + 0.3 * (u % 2), q + 0.26, 0.42 + 0.3 * (u % 2), z + 0.24, z + 0.58, [[0.4, 0.12, 0.02], [0.12, 0.25, 0.04], [0.4, 0.3, 0.05]][(u + seed) % 3]); }
      } else { s.beam([x, 0, z + 0.75], [x, 0.95, z + 0.55], 0.6, 0.03, DARK); s.tube([[x + a - 0.2, 0, z + 0.4], [x + a - 0.2, 0.42, z + 0.4]], [0.17, 0.24], [0.2, 0.08, 0.04], 8); s.tube([[x + a - 0.2, 0.4, z + 0.4], [x + a - 0.2, 0.75, z + 0.4], [x + a - 0.2, 1.15, z + 0.4]], [0.2, 0.34, 0.05], [0.02, 0.06, 0.015], 7); }
    } else {
      const d = 0.3; reveal(s, h, z, d, face, skin); s.quad([h[0], 0.12, z - d], [h[2], 0.12, z - d], [h[2], 2.6, z - d], [h[0], 2.6, z - d], [0.2, 0.21, 0.21], SKIN.ribs); plate(s, h[0], 2.42, h[2], 2.82, z - d, z - 0.04, [0.13, 0.135, 0.13]);
      for (const u of [h[0], h[2] - 0.09]) plate(s, u, 0.12, u + 0.09, 2.42, z - d, z - d + 0.12, DARK); plate(s, h[0] - 0.15, 2.82, h[2] + 0.15, 3.1, z, z + 0.1, trim, SKIN.stone);
    }
  }
  wallAround(s, x0, x1, 0, 3.6, z, holes, face, skin);
  if (shop) { // piers with foot and head, and the fascia that carries the name
    for (let k = 0; k <= n; k++) { const x = Math.min(x1 - 0.24, Math.max(x0 + 0.24, x0 + (k / n) * w)); plate(s, x - 0.22, 0, x + 0.22, 3.1, z, z + 0.13, shade(wood, 1.25)); plate(s, x - 0.27, 0, x + 0.27, 0.5, z, z + 0.19, STONE, SKIN.stone); plate(s, x - 0.27, 2.9, x + 0.27, 3.1, z, z + 0.24, shade(wood, 1.4)); }
    plate(s, x0, 3.1, x1, 3.46, z, z + 0.2, shade(wood, 1.1)); const c = [[0.2, 0.035, 0.03], [0.04, 0.1, 0.1], [0.2, 0.14, 0.05]][seed % 3], a = x0 + 0.35, b = x1 - 0.35, o = 1.3, m = Math.max(4, Math.round((b - a) / 0.6));
    if (!named) for (let j = 0; j < m; j++) { // the awning in stripes, its hem and its cheeks
      const u = a + (b - a) * j / m, v = a + (b - a) * (j + 1) / m, q = j % 2 ? c : [0.4, 0.38, 0.33];
      s.quad([u, 2.55, z + o], [v, 2.55, z + o], [v, 3.12, z + 0.16], [u, 3.12, z + 0.16], q, SKIN.stone); s.quad([v, 2.53, z + o], [u, 2.53, z + o], [u, 3.1, z + 0.16], [v, 3.1, z + 0.16], shade(q, 0.35), SKIN.stone);
      s.quad([u, 2.34, z + o + 0.01], [v, 2.34, z + o + 0.01], [v, 2.55, z + o + 0.01], [u, 2.55, z + o + 0.01], shade(q, 0.9), SKIN.stone); s.quad([v, 2.34, z + o], [u, 2.34, z + o], [u, 2.55, z + o], [v, 2.55, z + o], shade(q, 0.35), SKIN.stone);
    }
    if (!named) for (const u of [a, b]) { s.beam([u, 2.52, z + o], [u, 2.52, z + 0.1], 0.04, 0.04, IRON); s.beam([u, 2.55, z + o], [u, 3.1, z + 0.12], 0.04, 0.04, IRON); }
  } else plate(s, x0, 0, x1, 0.55, z, z + 0.08, STONE, SKIN.stone);
  plate(s, x0 - 0.06, 3.46, x1 + 0.06, 3.7, z, z + 0.26, trim, SKIN.stone);
}
/** Dormer window on a roof that rises from (z, y) toward -z by `rise` per m. */
export function dormer(s, x, y, z, rise, id, c) {
  const w = 0.85, h = 1.5, back = h / rise, g = [x - w + 0.2, y + 0.3, x + w - 0.2, y + h - 0.12];
  wallAround(s, x - w, x + w, y - 0.3, y + h, z, [g], c, SKIN.paint); reveal(s, g, z, 0.12, c, SKIN.paint); glazing(s, g, z - 0.12, id, [0.34, 0.33, 0.29], [2, 1], 0.06);
  for (const [u, f] of [[x + w, 0], [x - w, 1]]) { const p = [u, y + h, z - back], q = [u, y + h, z]; s.quad([u, y, z], f ? q : p, f ? p : q, f ? p : q, c); }
  s.quad([x - w - 0.12, y + h, z + 0.2], [x + w + 0.12, y + h, z + 0.2], [x + w + 0.12, y + h + 0.12, z - back - 0.3], [x - w - 0.12, y + h + 0.12, z - back - 0.3], [0.06, 0.06, 0.065], SKIN.ribs); plate(s, x - w - 0.12, y + h - 0.1, x + w + 0.12, y + h, z, z + 0.2, [0.3, 0.29, 0.26]);
}

/** Gables toward the street in steps, one for every 10 m or so, each with its roof behind it (to z1), a goods door and the beam of its hoist. */
export function gables(s, { x0, x1, y, z, z1, brick, trim, roof, skin, seed }) {
  const w = x1 - x0, n = Math.max(1, Math.round(w / 9.5)), gw = w / n, STEPS = 4, high = Math.min(1.35, gw * 0.14), run = gw / 2 / (STEPS + 0.35), ridge = y + STEPS * high - 0.25;
  for (let g = 0; g < n; g++) {
    const m = x0 + (g + 0.5) * gw, holes = [[m - 0.62, y + 0.35, m + 0.62, y + 2.3]]; if (gw > 7) for (const o of [-1, 1]) holes.push([m + o * gw * 0.27 - 0.42, y + 0.3, m + o * gw * 0.27 + 0.42, y + high - 0.12]);
    for (const [k, h] of holes.entries()) { reveal(s, h, z, 0.26, brick, skin); glazing(s, h, z - 0.26, ((seed * 7 + g * 3 + k * 5) % 10) / 10, [0.3, 0.28, 0.24], [2, k ? 1 : 3], 0.06); plate(s, h[0] - 0.1, h[1] - 0.12, h[2] + 0.1, h[1], z, z + 0.14, trim, SKIN.stone); }
    for (let k = 0; k <= STEPS; k++) {
      const a = Math.max(0.55, gw / 2 - k * run), b = k < STEPS ? Math.max(0.55, gw / 2 - (k + 1) * run) : 0, lo = y + k * high, hi = lo + (k < STEPS ? high : high * 0.8), back = z - 0.45;
      wallAround(s, m - a, m + a, lo, hi, z, holes, brick, skin); s.quad([m + a, lo, back], [m - a, lo, back], [m - a, hi, back], [m + a, hi, back], brick, skin);
      s.quad([m + a, lo, z], [m + a, lo, back], [m + a, hi, back], [m + a, hi, z], brick, skin); s.quad([m - a, lo, back], [m - a, lo, z], [m - a, hi, z], [m - a, hi, back], brick, skin);
      for (const f of b ? [1, -1] : [0]) { const p = f ? [m + f * b, m + f * a].sort((q, r) => q - r) : [m - a, m + a]; s.box(p[0] - 0.06, hi, back - 0.07, p[1] + 0.06, hi + 0.13, z + 0.09, trim, SKIN.stone); }
    }
    for (const f of [1, -1]) { // the roof behind, its ridge away from the street
      const p = [[m + f * gw / 2, y, z - 0.45], [m + f * gw / 2, y, z1], [m, ridge, z1], [m, ridge, z - 0.45]]; s.quad(...(f > 0 ? p : [p[1], p[0], p[3], p[2]]), roof, SKIN.ribs);
    }
    s.quad([m + gw / 2, y, z1], [m - gw / 2, y, z1], [m, ridge, z1], [m, ridge, z1], brick, skin);
    const t = y + STEPS * high - 0.5; s.beam([m, t, z - 0.3], [m, t, z + 1.25], 0.18, 0.24, [0.1, 0.07, 0.045]); s.beam([m, t - 0.75, z], [m, t - 0.1, z + 0.85], 0.1, 0.1, [0.1, 0.07, 0.045]); s.tube([[m - 0.04, t - 0.3, z + 1.08], [m + 0.04, t - 0.3, z + 1.08]], 0.17, IRON, 8); s.beam([m, t - 0.4, z + 1.2], [m, t - 1.7, z + 1.2], 0.02, 0.02, [0.3, 0.25, 0.17]); s.tube([[m, t - 1.7, z + 1.2], [m + 0.09, t - 1.85, z + 1.2], [m, t - 1.97, z + 1.2], [m - 0.09, t - 1.88, z + 1.2]], 0.022, IRON, 4);
    for (const o of [-1, 1]) for (const e of [-0.24, 0.24]) s.beam([m + o * gw * 0.36 - e, y - 0.55, z + 0.05], [m + o * gw * 0.36 + e, y - 0.05, z + 0.05], 0.06, 0.05, IRON); // wall anchors
  }
  for (let g = 1; g < n; g++) s.box(x0 + g * gw - 0.12, y - 0.1, z1, x0 + g * gw + 0.12, y + 0.06, z, IRON); // gutters between them
}
