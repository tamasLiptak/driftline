// Two villages on the slope beside the coast road: houses with tiled roofs, light behind their windows, poles with wires, a gate
// of wood on the hill. villagePlan() is pure: coast.js keeps the forest away from the houses with it.
import * as THREE from 'three';
import { Steel } from '../port/build.js';
import { builtMaterial, FACE } from './surfaces.js';
import { seeded, noise2 } from '../noise.js';
import { reach } from './shore.js';

export const VILLAGES = [{ d: 820, l: -128, long: 165, wide: 74, count: 46 }, { d: 9860, l: -122, long: 185, wide: 70, count: 50 }];
/** Skins of the houses beside FACE: 6 paper windows with bars, 7 rows of tiles. */
export const HOUSE_SKINS = `if (skin == 6) { vec2 w = max(fwidth(vM), vec2(1e-3)); float bars = max(1.0 - smoothstep(0.03, 0.03 + w.x, abs(fract(vM.x / 0.95 + 0.5) - 0.5) * 0.95), 1.0 - smoothstep(0.03, 0.03 + w.y, abs(vM.y - 0.62))), paper = 0.75 + 0.25 * texture2D(uNoise, vAt.xy * 0.13 + vAt.z * 0.1).r;
      shine = vColor * uOn * 0.95 * (1.0 - bars * 0.85) * paper; diffuseColor.rgb = mix(vec3(0.035, 0.042, 0.05), vec3(0.09, 0.06, 0.04), bars); }
      else if (skin == 7) { vec2 w = max(fwidth(vM), vec2(1e-3)); float row = fract(vM.y / 0.3), wave = 0.5 + 0.5 * cos(vM.x / 0.27 * 6.2832), fine = 1.0 - smoothstep(0.3, 0.9, max(w.x / 0.27, w.y / 0.3)); diffuseColor.rgb *= mix(1.0, (0.55 + 0.75 * wave) * (0.6 + 0.5 * smoothstep(0.0, 0.3, row)), fine) * (0.75 + 0.5 * cloud.r); }`;
const WINDOW = 6, TILES = 7, SHOW = 1500;
const WALLS = [[0.46, 0.44, 0.4], [0.4, 0.34, 0.26], [0.2, 0.13, 0.085], [0.5, 0.5, 0.48], [0.34, 0.36, 0.36]], ROOFS = [[0.075, 0.085, 0.1], [0.1, 0.105, 0.11], [0.15, 0.075, 0.055], [0.06, 0.09, 0.12]], WOOD = [0.13, 0.085, 0.055], STONE = [0.27, 0.265, 0.25], GREY = [0.3, 0.3, 0.3];

/** @returns {{ houses: { x, z, y, yaw, w, deep, floors, seed }[], poles: object[][], gates: object[], seen(x, z): boolean, clear(x, z): boolean }} */
export function villagePlan(track, land) {
  const rnd = seeded(515), houses = [], poles = [], gates = [], at = {}, frames = VILLAGES.map((v) => { const p = track.pointAt(v.d, {}); return { ...v, p, x: p.x + p.nx * v.l, z: p.z + p.nz * v.l }; });
  const slope = (x, z) => [(land.heightAt(x + 4, z) - land.heightAt(x - 4, z)) / 8, (land.heightAt(x, z + 4) - land.heightAt(x, z - 4)) / 8];
  frames.forEach((v, site) => {
    const { p } = v, spot = (u, l) => [p.x + p.tx * u + p.nx * l, p.z + p.tz * u + p.nz * l], start = houses.length;
    for (let k = 0; k < 2600 && houses.length - start < v.count; k++) {
      const u = (rnd() * 2 - 1) * v.long, l = v.l + (rnd() * 2 - 1) * v.wide; if ((u / v.long) ** 2 + ((l - v.l) / v.wide) ** 2 > 1) continue;
      const [x, z] = spot(u, l), [gx, gz] = slope(x, z), steep = Math.hypot(gx, gz); if (steep > 0.62 || land.inland(x, z) < 26 || track.project(x, z, undefined, at).lateral > -43 || at.dist >= 100000) continue;
      const w = 8.5 + rnd() * 4, deep = 7 + rnd() * 2.4; if (houses.some((h) => Math.hypot(h.x - x, h.z - z) < (h.w + w) / 2 + 3.2)) continue;
      const yaw = (steep > 0.1 ? Math.atan2(-gx, -gz) : Math.atan2(p.nx, p.nz)) + (noise2(x * 0.02, z * 0.02, 0, 9) - 0.5) * 0.6, c = Math.cos(yaw), s = Math.sin(yaw); let low = Infinity, high = -Infinity;
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const y = land.heightAt(x + (a * w * c + b * deep * s) / 2, z + (-a * w * s + b * deep * c) / 2); low = Math.min(low, y); high = Math.max(high, y); }
      houses.push({ x, z, y: high * 0.7 + low * 0.3 + 0.3, low: low - 0.6, yaw, w, deep, floors: rnd() < 0.72 ? 2 : 1, seed: rnd(), site });
    }
    for (const l of [v.l + v.wide * 0.55, v.l - v.wide * 0.3]) { const line = []; for (let u = -v.long * 0.9; u <= v.long * 0.9; u += 31) { const [x, z] = spot(u, l + Math.sin(u * 0.03) * 7); if (houses.some((h) => Math.hypot(h.x - x, h.z - z) < h.w * 0.72)) continue; line.push({ x, z, y: land.heightAt(x, z) }); } poles.push(line); }
    for (let u = 20; u < v.long; u += 12) { const [x, z] = spot(u, v.l - v.wide * 0.86); if (houses.every((h) => Math.hypot(h.x - x, h.z - z) > 13)) { const [gx, gz] = slope(x, z); gates.push({ x, z, y: land.heightAt(x, z), yaw: Math.atan2(-gx, -gz) }); break; } }
  });
  return { houses, poles, gates,
    /** Between a village and the road: few trees, so that it is seen. */
    seen(x, z) { for (const v of frames) { const u = (x - v.p.x) * v.p.tx + (z - v.p.z) * v.p.tz, l = (x - v.p.x) * v.p.nx + (z - v.p.z) * v.p.nz; if (Math.abs(u) < v.long + 60 && l < 0 && l > v.l - v.wide * 0.5) return true; } return false; },
    /** No trees and no canopy here. */
    clear(x, z, room = 9) { for (const v of frames) if (Math.hypot(x - v.x, z - v.z) < v.long + 40) for (const h of houses) { const dx = h.x - x, dz = h.z - z, r = h.w * 0.6 + room; if (dx * dx + dz * dz < r * r) return true; } return false; } };
}

/** A house with a tiled roof, `h` as in villagePlan(); its material needs HOUSE_SKINS. */
export function home(s, h) {
  const w = h.w / 2, d = h.deep / 2, H = h.floors * 2.8, wall = WALLS[Math.floor(h.seed * 41) % WALLS.length], roof = ROOFS[Math.floor(h.seed * 67) % ROOFS.length], rnd = seeded(Math.floor(h.seed * 1e6)), over = 0.75;
  s.box(-w - 0.7, h.low - h.y, -d - 0.7, w + 0.7, 0, d + 1.6, STONE, FACE.stone); s.box(-w, 0, -d, w, H, d, wall, FACE.stone, { open: true });
  const lid = (a, b, y, up, ridge) => { // hipped roof with its eaves
    const A = [-a, y, b], B = [a, y, b], C = [a, y, -b], D = [-a, y, -b], R = [ridge, y + up, 0], L = [-ridge, y + up, 0], q = (p1, p2, p3, p4, wide, run) => s.quad(p1, p2, p3, p4, roof, TILES, [-wide / 2, 0, wide / 2, 0, (p3 === p4 ? 0 : ridge), run, (p3 === p4 ? 0 : -ridge), run]);
    const run = Math.hypot(up, b), side = Math.hypot(up, a - ridge); q(A, B, R, L, a * 2, run); q(C, D, L, R, a * 2, run); q(B, C, R, R, b * 2, side); q(D, A, L, L, b * 2, side); s.quad(D, C, B, A, WOOD, FACE.plain);
    s.beam([-ridge, y + up + 0.08, 0], [ridge, y + up + 0.08, 0], 0.34, 0.3, roof.map((v) => v * 1.3), FACE.plain); s.box(-a, y - 0.12, b - 0.06, a, y + 0.03, b + 0.06, WOOD, FACE.plain); s.box(-a, y - 0.12, -b - 0.06, a, y + 0.03, -b + 0.06, WOOD, FACE.plain);
  };
  lid(w + over, d + over, H, 1.9 + h.seed, Math.max(0.6, w - d * 0.75));
  if (h.floors > 1) { s.quad([-w - 0.5, 2.62, d + 1.3], [w + 0.5, 2.62, d + 1.3], [w + 0.5, 3.15, d], [-w - 0.5, 3.15, d], roof, TILES); s.box(-w - 0.5, 2.52, d + 1.2, w + 0.5, 2.62, d + 1.3, WOOD, FACE.plain); for (const x of [-w - 0.3, 0, w + 0.3]) s.box(x - 0.07, 0, d + 1.13, x + 0.07, 2.55, d + 1.27, WOOD, FACE.plain); }
  const pane = (x, y, z, r, wide, high) => { const on = rnd() < 0.62 ? 0.5 + rnd() * 0.9 : 0, p = (i, j) => [x + r[0] * i * wide / 2, y + j * high / 2, z + r[2] * i * wide / 2]; s.quad(p(-1, -1), p(1, -1), p(1, 1), p(-1, 1), [on, on * (0.66 + 0.2 * h.seed), on * 0.4], WINDOW, [0, 0, wide, 0, wide, high, 0, high]); };
  for (let k = 0; k < h.floors; k++) { const y = k * 2.8 + 1.35; for (let x = -w + 1.5; x < w - 0.9; x += 2.7) { pane(x, y + (k ? 0.15 : -0.05), d + 0.03, [1, 0, 0], 1.9, k ? 1.3 : 1.95); if (rnd() < 0.5) pane(x, y + 0.2, -d - 0.03, [-1, 0, 0], 1.2, 1); } for (const e of [-1, 1]) for (const z of [-d * 0.4, d * 0.45]) if (rnd() < 0.7) pane(e * (w + 0.03), y + 0.15, z, [0, 0, -e], 1.4, 1.1); s.box(-w - 0.03, k * 2.8 - 0.09, d - 0.02, w + 0.03, k * 2.8 + 0.09, d + 0.05, WOOD, FACE.plain); }
  for (const e of [-1, 1]) s.box(e * w - 0.08, 0, d - 0.06, e * w + 0.08, H, d + 0.06, WOOD, FACE.plain);
  if (h.floors > 1 && rnd() < 0.5) { s.box(-w + 0.4, 3.2, d + 1.05, 0.4, 4.05, d + 1.11, WOOD, FACE.plain); } s.box(w + 0.05, 0.1, -d * 0.2, w + 0.42, 0.8, -d * 0.2 + 0.85, GREY, FACE.plain);
  if (rnd() < 0.4) s.box(-1.1, H + 1.05, d * 0.35, 1.1, H + 1.35, d * 0.6, [0.03, 0.05, 0.09], FACE.plain);
  yardOf(s, h, w, d, H, roof, rnd);
}

/** What makes one house differ from the next: gable over the door, timber frame, storehouse, hedge, washing, pots, a lantern. */
function yardOf(s, h, w, d, H, roof, rnd) {
  const GREEN = [0.035, 0.06, 0.02], kind = rnd();
  if (kind < 0.4) { const x = w * (rnd() * 0.8 - 0.4), g = 1.5, y = h.floors > 1 ? 2.75 : H - 0.1, z = d + 1.55; for (const e of [-1, 1]) { const a = [x + e * g, y, z], b = [x + e * g, y, d - 0.2], c = [x, y + 1.05, d - 0.2], q = [x, y + 1.05, z]; s.quad(...(e > 0 ? [a, b, c, q] : [b, a, q, c]), roof, TILES); s.beam([x + e * g, y - 0.05, z], [x, y + 1.0, z], 0.1, 0.16, WOOD, FACE.plain); s.box(x + e * 1.25 - 0.07, 0, z - 0.2, x + e * 1.25 + 0.07, y, z - 0.06, WOOD, FACE.plain); } s.quad([x - g, y, z - 0.04], [x + g, y, z - 0.04], [x, y + 1.0, z - 0.04], [x, y + 1.0, z - 0.04], [0.48, 0.46, 0.42], FACE.stone); s.box(x + 1.5, 1.7, z - 0.1, x + 1.75, 2.1, z + 0.15, [2.6, 1.5, 0.6], FACE.glow); }
  if (rnd() < 0.5) { for (let x = -w; x <= w + 0.01; x += w / 2) s.box(x - 0.06, 0, d, x + 0.06, H, d + 0.05, WOOD, FACE.plain); for (const e of [-1, 1]) for (let z = -d; z <= d; z += d / 1.5) s.box(e * w - 0.05, 0, z - 0.06, e * w + 0.05, H, z + 0.06, WOOD, FACE.plain); }
  if (rnd() < 0.3) { const x = -w - 2.6, z = -d * 0.3; s.box(x - 1.5, h.low - h.y, z - 1.8, x + 1.5, 0.9, z + 1.8, [0.16, 0.165, 0.17], FACE.stone); s.box(x - 1.45, 0.9, z - 1.75, x + 1.45, 3.4, z + 1.75, [0.56, 0.56, 0.54], FACE.stone); for (const e of [-1, 1]) { const a = [x + e * 1.9, 3.3, z + 2.1], b = [x + e * 1.9, 3.3, z - 2.1], c = [x, 4.5, z - 2.1], q = [x, 4.5, z + 2.1]; s.quad(...(e > 0 ? [a, b, c, q] : [b, a, q, c]), roof, TILES); s.quad(...(e > 0 ? [[x - 1.45, 3.35, z + 1.76], [x + 1.45, 3.35, z + 1.76]] : [[x + 1.45, 3.35, z - 1.76], [x - 1.45, 3.35, z - 1.76]]), [x, 4.4, z + e * 1.76], [x, 4.4, z + e * 1.76], [0.56, 0.56, 0.54], FACE.stone); } s.box(x - 0.45, 1.6, z + 1.75, x + 0.45, 2.7, z + 1.8, WOOD, FACE.plain); }
  if (rnd() < 0.6) for (let x = -w; x < w - 0.4; x += 1.1) if (Math.abs(x) > 1) s.box(x, -0.3, d + 1.75, x + 1.04, 0.75 + rnd() * 0.3, d + 2.35, GREEN.map((v) => v * (0.8 + rnd() * 0.5)), FACE.stone);
  if (rnd() < 0.35 && h.floors > 1) { s.beam([-w + 0.5, 4.75, d + 0.95], [0.3, 4.75, d + 0.95], 0.04, 0.04, GREY, FACE.plain); for (let x = -w + 0.7; x < 0.1; x += 0.62) s.box(x, 3.95 + rnd() * 0.25, d + 0.94, x + 0.5, 4.74, d + 0.97, [[0.5, 0.5, 0.48], [0.1, 0.18, 0.36], [0.42, 0.1, 0.07], [0.46, 0.36, 0.14]][Math.floor(rnd() * 4)], FACE.plain); }
}

/** @param {object} plan villagePlan() @returns {{ root, glows: object[], update(focus), dispose() }} */
export function createVillages(group, plan, { map, noise, on }) {
  const root = new THREE.Group(), glows = [], pieces = [], trash = []; root.name = 'villages'; group.add(root);
  const mat = builtMaterial({ map, noise, on, key: '-village', light: 'irradiance += uOn * vec3(1.0, 0.62, 0.3) * 0.10;',
    more: HOUSE_SKINS });
  VILLAGES.forEach((_, i) => {
    const s = new Steel(), own = plan.houses.filter((h) => h.site === i), centre = own[own.length >> 1]; if (!centre) return;
    for (const h of own) s.place(h.x, h.y, h.z, h.yaw, (t) => home(t, h));
    for (const line of plan.poles.slice(i * 2, i * 2 + 2)) line.forEach((p, k) => {
      s.tube([[p.x, p.y - 0.5, p.z], [p.x, p.y + 9, p.z]], [0.17, 0.12], [0.22, 0.21, 0.2], 7, FACE.plain); const n = line[k + 1], a = n ? Math.atan2(n.x - p.x, n.z - p.z) : 0, c = Math.cos(a), q = Math.sin(a);
      for (const y of [8.6, 7.9]) s.beam([p.x - c, p.y + y, p.z + q], [p.x + c, p.y + y, p.z - q], 0.09, 0.09, GREY, FACE.plain); if (k % 2) s.tube([[p.x + 0.35, p.y + 6.6, p.z], [p.x + 0.35, p.y + 7.5, p.z]], 0.26, GREY, 9, FACE.plain);
      if (k % 2 === 0) { s.box(p.x - 0.25, p.y + 5.9, p.z - 0.25, p.x + 0.25, p.y + 6.05, p.z + 0.25, [3, 2.5, 1.7], FACE.glow); glows.push({ x: p.x, y: p.y + 5.9, z: p.z, color: [1.0, 0.78, 0.48], size: 0.95, lamp: true }); }
      if (n && Math.hypot(n.x - p.x, n.z - p.z) < 75) for (const [e, y] of [[-0.9, 8.65], [0, 8.65], [0.9, 8.65], [0.5, 7.9]]) { const w = (f) => [p.x + (n.x - p.x) * f + c * e, p.y + (n.y - p.y) * f + y - 3.2 * f * (1 - f), p.z + (n.z - p.z) * f - q * e]; for (let f = 0; f < 4; f++) s.beam(w(f / 4), w((f + 1) / 4), 0.03, 0.03, [0.03, 0.03, 0.03], FACE.plain); }
    });
    const g = plan.gates[i], RED = [0.42, 0.07, 0.03]; if (g) s.place(g.x, g.y, g.z, g.yaw, (t) => { for (const e of [-2.1, 2.1]) t.tube([[e * 1.06, -1, 0], [e, 5, 0]], 0.24, RED, 10, FACE.plain); t.box(-2.9, 3.9, -0.13, 2.9, 4.25, 0.13, RED, FACE.plain); t.box(-3.5, 5, -0.26, 3.5, 5.4, 0.26, RED, FACE.plain); t.box(-3.75, 5.4, -0.34, 3.75, 5.62, 0.34, [0.05, 0.05, 0.055], FACE.plain); });
    const geo = s.geometry(), mesh = new THREE.Mesh(geo, mat); trash.push(geo); mesh.name = 'village'; mesh.receiveShadow = true; mesh.castShadow = false; mesh.renderOrder = -2; root.add(mesh); pieces.push({ mesh, x: centre.x, z: centre.z });
  });
  return { root, glows, update(f) { const far = reach(SHOW, f.y) ** 2; for (const o of pieces) { const dx = o.x - f.x, dz = o.z - f.z; o.mesh.visible = dx * dx + dz * dz < far; } }, dispose() { root.removeFromParent(); for (const t of trash) t.dispose(); mat.dispose(); } };
}
