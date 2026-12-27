// The railway through the mountains: a viaduct of stone arches in a wide bend across the valley below the village, a red girder over the
// road, a portal in the hill at each end, and a small red train that crosses while somebody is near. The line itself: passVillage.js.
import * as THREE from 'three';
import { Steel } from '../port/build.js';
import { builtMaterial, FACE } from './surfaces.js';
import { FAR_DEPTH } from './sea.js';
import { railAt } from './passVillage.js';
import { reach } from './shore.js';
import { seeded } from '../noise.js';

const BLOCKS = 6, WINDOWS = 7, { steel: BAR, plates: PLATES, stone: ROCK, plain: PLAIN, glow: GLOW } = FACE;
const STONE = [0.29, 0.265, 0.22], PALE = [0.33, 0.305, 0.255], RED = [0.3, 0.03, 0.02], RUST = [0.24, 0.036, 0.024], CREAM = [0.62, 0.56, 0.42], DARK = [0.035, 0.036, 0.04], GREY = [0.25, 0.255, 0.26], IRON = [0.1, 0.07, 0.055];
/** m: half width of the walls, a bay from pier to pier, thickness of a pier, deck under the rails; the girder over the road: from, to along the line. */
export const VIADUCT = Object.freeze({ half: 2.35, bay: 14.2, pier: 2.7, deck: 1.5, girder: [31, 71], ends: [-5, 778] });
/** Cars of the train: how many, m long, m between them, m/s, s of rest between two trips. */
export const TRAIN = Object.freeze({ count: 3, long: 16.2, gap: 0.9, speed: 11.5, rest: 14, near: 620 });

/** Where the train is: `s` of its middle or null while it rests. Starts a trip when somebody is near; the direction alternates. Pure. */
export function createTimetable(length) {
  const half = (TRAIN.count * (TRAIN.long + TRAIN.gap)) / 2, from = -half - 12, to = length + half + 12; let s = null, dir = -1, rest = 0;
  return { step(dt, near) { if (s === null) { rest -= dt; if (near && rest <= 0) { dir = -dir; s = dir > 0 ? from : to; } } else { s += dir * TRAIN.speed * dt; if (s < from || s > to) { s = null; rest = TRAIN.rest; } } return s; },
    /** The same for everyone in a room: by its clock, whether somebody is near or not. */
    at(age) { const trip = (to - from) / TRAIN.speed, n = Math.floor(age / (trip + TRAIN.rest)), u = age - n * (trip + TRAIN.rest); dir = n % 2 ? -1 : 1; return s = u > trip ? null : dir > 0 ? from + u * TRAIN.speed : to - u * TRAIN.speed; }, get s() { return s; }, get dir() { return dir; } };
}

/** A car, its middle at 0 on the rails, along z. Both ends have a cab: the same car runs first and last. */
function carriage() {
  const s = new Steel(), w = 1.36, l = TRAIN.long / 2, y0 = 0.92, y1 = 3.12, R = [[w, y1], [w - 0.05, y1 + 0.22], [w - 0.3, y1 + 0.46], [w - 0.8, y1 + 0.6], [0, y1 + 0.64]];
  for (const e of [-1, 1]) {
    const x = e * w, side = [[x, y0, e * l * 0.965], [x, y0, -e * l * 0.965], [x, y1, -e * l * 0.965], [x, y1, e * l * 0.965]]; s.quad(...side, RED, WINDOWS, [0, 0, TRAIN.long, 0, TRAIN.long, y1 - y0, 0, y1 - y0]);
    for (let i = 0; i < R.length - 1; i++) { const [a, b] = R[i], [c, d] = R[i + 1]; s.quad([e * a, b, e * l * 0.97], [e * a, b, -e * l * 0.97], [e * c, d, -e * l * 0.97], [e * c, d, e * l * 0.97], i ? [0.3, 0.3, 0.29] : RED, PLAIN); }
    s.box(Math.min(x, x + e * 0.03), y1 + 0.02, -l * 0.95, Math.max(x, x + e * 0.03), y1 + 0.09, l * 0.95, DARK, PLAIN);
    // Bogies: wheels, frame, springs; boxes under the floor.
    for (const z of [-l + 2.9, l - 2.9]) { for (const o of [-1, 1]) s.tube([[e * 0.66, 0.43, z + o], [e * 0.67, 0.43, z + o], [e * 0.79, 0.43, z + o], [e * 0.8, 0.43, z + o]].sort((a, b) => a[0] - b[0]), [0.03, 0.43, 0.43, 0.03], [0.15, 0.13, 0.12], 14, PLAIN); s.beam([e * 0.95, 0.52, z - 1.45], [e * 0.95, 0.52, z + 1.45], 0.13, 0.2, IRON, PLAIN); for (const o of [-1, 0, 1]) s.box(e * 0.95 - 0.09, 0.35, z + o - 0.13, e * 0.95 + 0.09, 0.72, z + o + 0.13, IRON, PLAIN); }
    s.box(Math.min(e * 0.45, e * 1.28), 0.38, -2.6, Math.max(e * 0.45, e * 1.28), 0.88, -0.4, [0.12, 0.12, 0.125], PLAIN); s.box(Math.min(e * 0.45, e * 1.28), 0.42, 0.2, Math.max(e * 0.45, e * 1.28), 0.88, 2.4, GREY, PLAIN);
    // Front: bent a little, two windows, lamps, a cream band, buffers.
    const z = e * l, F = (x0, h, back = 0) => [e * x0, h, z - e * (Math.abs(x0) * 0.2 + back)]; for (const [a, b] of [[-w, 0], [0, w]]) { s.quad(F(a, y0 - 0.12), F(b, y0 - 0.12), F(b, y1 + 0.42, 0.05), F(a, y1 + 0.42, 0.05), RED, PLAIN); const g = 0.12, o = (x0, h) => { const p = F(x0, h); p[2] += e * 0.02; return p; }; s.quad(o(a + g, 2.05), o(b - g, 2.05), o(b - g, 2.98), o(a + g, 2.98), [0.5, 0.42, 0.28], WINDOWS, [-50, 0, -49, 0, -49, 1, -50, 1]); s.quad(o(a + 0.02, 1.62), o(b - 0.02, 1.62), o(b - 0.02, 1.82), o(a + 0.02, 1.82), CREAM, PLAIN); }
    s.quad(F(-w + 0.3, y1 + 0.42, 0.05), F(w - 0.3, y1 + 0.42, 0.05), F(0.4, y1 + 0.64, 0.1), F(-0.4, y1 + 0.64, 0.1), RED, PLAIN);
    for (const f of [-1, 1]) { s.tube([[f * 0.86, 1.32, z - e * 0.2], [f * 0.86, 1.32, z - e * 0.1]].sort((a, b) => a[2] - b[2]), 0.15, GREY, 10, PLAIN); s.box(f * 0.86 - 0.11, 1.21, z - e * 0.1 - 0.012, f * 0.86 + 0.11, 1.43, z - e * 0.1 + 0.012, [7, 5.6, 3.6], GLOW); s.tube([[f * 0.8, 0.98, z - e * 0.2], [f * 0.8, 0.98, z + e * 0.28]].sort((a, b) => a[2] - b[2]), [0.12, 0.12], DARK, 8, PLAIN); }
    s.box(-0.5, y1 + 0.5, Math.min(z - e * 0.6, z - e * 0.3), 0.5, y1 + 0.72, Math.max(z - e * 0.6, z - e * 0.3), CREAM, PLAIN); s.box(-0.42, y1 + 0.54, z - e * 0.29 - 0.01, 0.42, y1 + 0.68, z - e * 0.29 + 0.01, [2.4, 1.9, 1.1], GLOW);
  }
  s.box(-1.3, 0.86, -l * 0.96, 1.3, 0.94, l * 0.96, DARK, PLAIN); for (const z of [-4.4, 0.6]) s.box(-0.8, y1 + 0.6, z - 1.1, 0.8, y1 + 0.86, z + 1.1, GREY, PLAIN);
  // Pantograph.
  { const z = 4.4, h = y1 + 0.7; for (const e of [-1, 1]) { s.box(e * 0.55 - 0.04, h, z - 0.7, e * 0.55 + 0.04, h + 0.12, z + 0.7, IRON, PLAIN); s.beam([e * 0.5, h + 0.1, z - 0.6], [e * 0.3, h + 0.75, z + 0.55], 0.05, 0.05, IRON, PLAIN); s.beam([e * 0.3, h + 0.75, z + 0.55], [e * 0.45, h + 1.42, z - 0.1], 0.04, 0.04, IRON, PLAIN); } s.box(-0.85, h + 1.4, z - 0.22, 0.85, h + 1.46, z + 0.02, GREY, PLAIN); }
  return s.geometry();
}

/**
 * @param {THREE.Group} group @param {object} land createLand(), with its hamlet
 * @param {{ map: object, noise: THREE.Texture, on: { value: number }, cast?: boolean }} look
 * @returns {{ root, glows: object[], timetable, update(dt, focus), dispose() }}
 */
export function createPassRailway(group, land, { map, noise, on, cast = false }) {
  const root = new THREE.Group(), trash = [], keep = (x) => { trash.push(x); return x; }, glows = [], rail = land.hamlet?.rail, pieces = []; root.name = 'pass railway'; group.add(root);
  if (!rail) return { root, glows, timetable: null, update() {}, dispose() { root.removeFromParent(); } };
  const mat = keep(builtMaterial({ map, noise, on, key: '-railway', far: FAR_DEPTH.land, more: `if (skin == 6) {
      // Squared stones in rows; uv in m along and up. Dark where water runs from the deck, moss at the foot.
      vec2 px = max(fwidth(vM), vec2(1e-3)); float row = floor(vM.y / 0.62), off = fract(sin(row * 12.9898) * 43758.5), q = (vM.x + off * 1.3) / 1.18; vec2 e = vec2(min(fract(q), 1.0 - fract(q)) * 1.18, min(fract(vM.y / 0.62), 1.0 - fract(vM.y / 0.62)) * 0.62);
      float own = fract(sin(dot(vec2(floor(q), row), vec2(12.99, 78.23))) * 4375.8), seen = 1.0 - smoothstep(0.1, 0.45, max(px.x, px.y)), seam = (1.0 - smoothstep(0.012, 0.03 + max(px.x, px.y), min(e.x, e.y))) * seen;
      diffuseColor.rgb *= mix(1.0, 0.72 + 0.52 * own, seen) * (1.0 - 0.5 * seam) * (0.62 + 0.45 * cloud.r) * mix(1.0, 0.7 + 0.5 * grit.g, seen); diffuseColor.rgb *= 1.0 - 0.3 * smoothstep(0.35, 0.95, streak.g); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.06, 0.075, 0.028), 0.55 * smoothstep(0.58, 0.75, cloud.b)); diffuseColor.rgb *= 1.0 - 0.3 * uWet;
    }` }));
  const skin = keep(builtMaterial({ map: null, noise, on, key: '-red-train', more: `if (skin == 7) {
      vec2 m = vM; if (m.x < -10.0) { shine = uOn * vec3(0.5, 0.36, 0.2) * 0.35; diffuseColor.rgb = vec3(0.025, 0.03, 0.035); }
      else {
        // Windows in pairs, a door near each end, a cream band under them, gold lines.
        float w = fwidth(m.x) + 1e-3, c = abs(m.x - 8.1), door = 1.0 - smoothstep(0.55, 0.55 + w, abs(c - 5.9)), pane = smoothstep(0.62, 0.62 - w, abs(fract(c / 1.5 + 0.5) - 0.5) * 1.5 * 1.18) * step(c, 5.1), glass = max(pane * step(1.12, m.y) * step(m.y, 1.96), smoothstep(0.34, 0.34 - w, abs(c - 5.9)) * step(1.0, m.y) * step(m.y, 1.96));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.56, 0.42), step(0.74, m.y) * step(m.y, 0.96)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.5, 0.33, 0.07), step(abs(m.y - 0.7), 0.018) + step(abs(m.y - 2.06), 0.018)); diffuseColor.rgb *= 1.0 - 0.6 * (1.0 - smoothstep(0.0, 0.03 + w, abs(abs(c - 5.9) - 0.55)));
        float crowd = step(texture2D(uNoise, vec2(m.x * 0.13, 0.61)).g * 1.3 + 0.62, m.y); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.02, 0.026, 0.03), glass); shine = glass * vec3(1.0, 0.72, 0.4) * (0.05 + uOn * 1.25) * (0.3 + 0.7 * crowd); diffuseColor.rgb *= 0.9 + 0.2 * cloud.r;
      }
    }` }));
  const { half: W, bay, pier: T, deck: D, girder: [g0, g1], ends: [A, B] } = VIADUCT, p = {}, q = {}, rnd = seeded(761), at = (s, l, y) => { railAt(rail, s, p); return [p.x + p.tz * l, p.y + y, p.z - p.tx * l]; }, ground = (s, l = 0) => { const o = at(s, l, 0); return land.heightAt(o[0], o[2]); };
  const show = (s, far = 3200) => { const g = keep(s.geometry()), mesh = new THREE.Mesh(g, mat); mesh.castShadow = cast; mesh.receiveShadow = true; mesh.renderOrder = -2; root.add(mesh); pieces.push({ mesh, x: g.boundingSphere.center.x, z: g.boundingSphere.center.z, r: g.boundingSphere.radius, far }); };

  // ---- piers and arches, about 200 m to a mesh
  const piers = []; for (let s = g0; s > A; s -= bay) piers.unshift(s); const n = Math.round((B - g1) / bay), step = (B - g1) / n; for (let i = 0; i <= n; i++) piers.push(g1 + i * step);
  let s = new Steel(), done = 0; const top = -0.62, rise = 1.15; // m from the rails down to the walls' top; stone above the crown of an arch
  piers.forEach((u, k) => {
    // A pier: tapered shaft with a plinth and a moulding where the arches begin.
    railAt(rail, u, q); const big = u === g0 || u === g1, t = (big ? T * 1.5 : T) / 2, spring = q.y - D - (bay - T) / 2 - rise + 0.4, low = Math.min(ground(u, 2.5), ground(u, -2.5), ground(u - 2, 0), ground(u + 2, 0)) - 2.5, yaw = Math.atan2(q.tx, q.tz);
    if (low < q.y - 3) s.place(q.x, 0, q.z, yaw, (o) => {
      const up = big ? q.y + top : spring, h = Math.max(0.1, up - low), grow = Math.min(2.4, h * 0.034), ring = (y) => { const f = (up - y) / h, a = W + grow * f * 0.8 + (big ? 0.35 : 0), b = t + grow * f; return [[-a, y, b], [a, y, b], [a, y, -b], [-a, y, -b]]; }, levels = [low, ...Array.from({ length: Math.max(0, Math.floor(h / 15)) }, (_, i) => up - (Math.floor(h / 15) - i) * 15 + 0.01).filter((y) => y > low + 2 && y < up - 1), up];
      for (let i = 0; i < levels.length - 1; i++) { const a = ring(levels[i]), b = ring(levels[i + 1]); for (let j = 0; j < 4; j++) { const e = (j + 1) % 4, w = Math.hypot(a[e][0] - a[j][0], a[e][2] - a[j][2]); o.quad(a[j], a[e], b[e], b[j], STONE, BLOCKS, [-w / 2, levels[i], w / 2, levels[i], w / 2, levels[i + 1], -w / 2, levels[i + 1]]); } if (i) { const c = a[1][0] + 0.18, d = a[0][2] + 0.18; o.box(-c, levels[i] - 0.22, -d, c, levels[i] + 0.22, d, PALE, ROCK); } }
      const c = ring(up); if (!big) o.box(-c[1][0] - 0.22, up - 0.3, -t - 0.25, c[1][0] + 0.22, up + 0.22, t + 0.25, PALE, ROCK); else o.quad(c[0], c[1], c[2], c[3], PALE, ROCK); const f = ring(low + 3.6); o.box(-f[1][0] - 0.4, low, -f[0][2] - 0.4, f[1][0] + 0.4, low + 3.6, f[0][2] + 0.4, PALE, ROCK);
    });
    // The arch to the next pier with the walls above it.
    const next = piers[k + 1]; if (next !== undefined && u !== g0) {
      const a0 = u + (big ? t : T / 2), a1 = next - (next === g0 ? T * 0.75 : T / 2), r = (a1 - a0) / 2, m = (a0 + a1) / 2, N = 12, crown = -D - rise + 0.4, y = (z) => crown - r + Math.sqrt(Math.max(0, r * r - (z - m) ** 2)), xs = Array.from({ length: N + 1 }, (_, i) => m - r * Math.cos(i / N * Math.PI));
      for (let i = 0; i < N; i++) for (const e of [-1, 1]) {
        const P = [at(xs[i], e * W, y(xs[i])), at(xs[i + 1], e * W, y(xs[i + 1])), at(xs[i + 1], e * W, top), at(xs[i], e * W, top)], uv = [xs[i], P[0][1], xs[i + 1], P[1][1], xs[i + 1], P[2][1], xs[i], P[3][1]]; if (e < 0) s.quad(P[0], P[1], P[2], P[3], STONE, BLOCKS, uv); else s.quad(P[1], P[0], P[3], P[2], STONE, BLOCKS, [uv[2], uv[3], uv[0], uv[1], uv[6], uv[7], uv[4], uv[5]]);
        // Voussoirs: a ring of paler stones that stands out a little.
        const o = (z, out) => { const f = (z - m) / r, g = Math.sqrt(Math.max(0, 1 - f * f)); return at(m + (r + out) * f, e * (W + 0.09), crown - r + (r + out) * g); }, V = [o(xs[i], 0), o(xs[i + 1], 0), o(xs[i + 1], 0.72), o(xs[i], 0.72)], c = PALE.map((v) => v * (0.88 + rnd() * 0.24)); if (e > 0) V.reverse(); s.quad(...V, c, ROCK);
      }
      for (let i = 0; i < N; i++) s.quad(at(xs[i], -W, y(xs[i])), at(xs[i], W, y(xs[i])), at(xs[i + 1], W, y(xs[i + 1])), at(xs[i + 1], -W, y(xs[i + 1])), STONE, BLOCKS, [0, i * 1.5, 2 * W, i * 1.5, 2 * W, i * 1.5 + 1.5, 0, i * 1.5 + 1.5]);
      for (const [b0, b1] of [[u, a0], [a1, next]]) for (const e of [-1, 1]) { const P = [at(b0, e * W, crown - r - 0.3), at(b1, e * W, crown - r - 0.3), at(b1, e * W, top), at(b0, e * W, top)]; if (e > 0) P.reverse(); s.quad(...P, STONE, BLOCKS, e > 0 ? [b0, P[0][1], b1, P[1][1], b1, P[2][1], b0, P[3][1]] : [b0, P[0][1], b1, P[1][1], b1, P[2][1], b0, P[3][1]]); }
    }
    if (++done % 14 === 0) { show(s); s = new Steel(); }
  });
  show(s);

  // ---- deck: cornice, parapet, ballast, sleepers, rails, wire
  s = new Steel(); const len = 3.55, wide = W + 0.32, onRoad = (u) => u > g0 && u < g1;
  const strip = (a, b, l0, h0, l1, h1, color, kind) => s.quad(at(b, l0, h0), at(a, l0, h0), at(a, l1, h1), at(b, l1, h1), color, kind);
  for (let u = A; u < B; u += len) {
    const v = Math.min(B, u + len), steel = onRoad(u + len / 2); strip(u, v, 1.9, -0.18, -1.9, -0.18, [0.17, 0.16, 0.148], ROCK); // l: + is left of the line
    if (!steel) for (const e of [-1, 1]) {
      const f = (l0, h0, l1, h1, c) => (e > 0 ? strip(u, v, l0, h0, l1, h1, c, ROCK) : strip(v, u, -l0, h0, -l1, h1, c, ROCK));
      f(wide, top - 0.3, wide, top, PALE); f(W, top - 0.55, wide, top - 0.3, PALE.map((o) => o * 0.8)); f(wide, top, W, top, PALE); f(W, top, W, 0.42, STONE); f(W + 0.06, 0.42, W - 0.42, 0.42, PALE); f(W + 0.06, 0.28, W + 0.06, 0.42, PALE); f(W - 0.42, 0.42, W - 0.42, -0.2, STONE);
    }
    for (const e of [-0.72, 0.72]) { strip(u, v, e + 0.035, 0, e - 0.035, 0, [0.42, 0.41, 0.4], BAR); strip(u, v, e + 0.035, -0.14, e + 0.035, 0, IRON, PLAIN); strip(v, u, e - 0.035, -0.14, e - 0.035, 0, IRON, PLAIN); }
  }
  for (let u = A; u < B; u += 0.72) { railAt(rail, u, q); s.place(q.x, q.y, q.z, Math.atan2(q.tx, q.tz), (o) => o.quad([-1.15, -0.13, 0.12], [1.15, -0.13, 0.12], [1.15, -0.13, -0.12], [-1.15, -0.13, -0.12], [0.085, 0.066, 0.05], PLAIN)); }
  let hold = null; for (let u = A + 8; u < B; u += 30.5) {
    railAt(rail, u, q); const x = -W + 0.05, yaw = Math.atan2(q.tx, q.tz); s.place(q.x, q.y, q.z, yaw, (o) => { o.tube([[x, -0.4, 0], [x, 6.4, 0]], [0.11, 0.075], [0.2, 0.23, 0.2], 7, PLAIN); o.beam([x, 5.9, 0], [0.5, 5.9, 0], 0.06, 0.06, GREY, PLAIN); o.beam([x, 6.35, 0], [-0.4, 5.92, 0], 0.03, 0.03, GREY, PLAIN); o.beam([0, 5.9, 0], [0, 5.12, 0], 0.03, 0.03, DARK, PLAIN); });
    const end = [at(u, 0, 5.1), at(u, 0, 5.9)]; if (hold) { const mid = at(u - 15.25, 0, 5.32); s.beam(hold[0], at(u - 15.25, 0, 5.1), 0.022, 0.022, DARK, PLAIN); s.beam(at(u - 15.25, 0, 5.1), end[0], 0.022, 0.022, DARK, PLAIN); s.beam(hold[1], mid, 0.022, 0.022, DARK, PLAIN); s.beam(mid, end[1], 0.022, 0.022, DARK, PLAIN); } hold = end;
  }
  // The girder over the road, red like the train: two walls of steel with ribs, cross beams, a railing.
  { const M = 10; for (let i = 0; i < M; i++) { const u = g0 + (g1 - g0) * i / M, v = g0 + (g1 - g0) * (i + 1) / M; for (const e of [-1, 1]) { const l = e * 2.25, f = (a, b, c, o, col, kind) => (e > 0 ? strip(u, v, a, b, c, o, col, kind) : strip(v, u, -a, b, -c, o, col, kind)); f(2.25, -2.0, 2.25, 0.55, RUST, PLATES); f(2.05, 0.55, 2.05, -2.0, RUST, PLATES); f(2.5, 0.55, 1.8, 0.55, RUST, BAR); f(2.5, 0.47, 2.5, 0.55, RUST, BAR); f(1.8, -2.0, 2.5, -2.0, RUST, BAR); f(2.5, -2.0, 2.5, -1.92, RUST, BAR); s.beam(at(u, e * 2.36, -1.95), at(u, e * 2.36, 0.48), 0.14, 0.24, RUST.map((o) => o * 0.85), BAR); s.beam(at(u, l, 1.35), at(v, l, 1.35), 0.05, 0.05, RUST, BAR); s.beam(at(u, l, 0.5), at(u, l, 1.35), 0.05, 0.05, RUST, BAR); } s.beam(at(u, -2.1, -1.55), at(u, 2.1, -1.55), 0.24, 0.6, RUST.map((o) => o * 0.7), BAR); strip(u, v, -1.9, -0.3, 1.9, -0.3, RUST.map((o) => o * 0.55), BAR); } }
  // Portals: a wall of stone with wings, a ring of stones, the dark behind.
  for (const [u, out] of [[A, 1], [B, -1]]) { railAt(rail, u, q); s.place(q.x, q.y, q.z, Math.atan2(q.tx * out, q.tz * out), (o) => {
    const R = 2.55, base = -0.4, c = 3.1, H = 8.6, X = 6.2, N = 12, arc = (i) => { const a = Math.PI * i / N; return [Math.cos(a) * R, c + Math.sin(a) * R]; };
    for (let i = 0; i < N; i++) { const [x0, y0] = arc(i), [x1, y1] = arc(i + 1); o.quad([x1, y1, 0.6], [x0, y0, 0.6], [x0, H, 0.6], [x1, H, 0.6], STONE, BLOCKS, [x1, y1, x0, y0, x0, H, x1, H]); const f = 1.24; o.quad([x0, y0, 0.72], [x0 * f, c + (y0 - c) * f, 0.72], [x1 * f, c + (y1 - c) * f, 0.72], [x1, y1, 0.72], PALE, ROCK); o.quad([x1, y1, -9], [x0, y0, -9], [x0, y0, 0.72], [x1, y1, 0.72], [0.05, 0.048, 0.044], PLAIN); }
    for (const e of [-1, 1]) { const a = Math.min(e * R, e * X), b = Math.max(e * R, e * X); o.quad([a, -9, 0.6], [b, -9, 0.6], [b, H, 0.6], [a, H, 0.6], STONE, BLOCKS, [a, -9, b, -9, b, H, a, H]); const w = [[e * R, base - 1, 0.6], [e * R, base - 1, -9], [e * R, c, -9], [e * R, c, 0.6]]; if (e > 0) w.reverse(); o.quad(...w, [0.05, 0.048, 0.044], PLAIN); o.box(Math.min(e * X, e * (X + 0.9)), -9, -5, Math.max(e * X, e * (X + 0.9)), H - 2, 1.1, STONE, ROCK); }
    o.quad([-R, base - 1, -8.9], [R, base - 1, -8.9], [R, c + R, -8.9], [-R, c + R, -8.9], [0.004, 0.004, 0.004], PLAIN); o.box(-X - 0.3, H, -3, X + 0.3, H + 0.55, 0.95, PALE, ROCK); o.box(-0.9, H - 1.5, 0.6, 0.9, H - 0.7, 0.68, PALE, PLAIN);
  }); }
  show(s, 2200);

  // ---- the train
  const cars = new THREE.InstancedMesh(keep(carriage()), skin, TRAIN.count), timetable = createTimetable(rail.length); cars.frustumCulled = false; cars.castShadow = true; cars.renderOrder = -2; cars.visible = false; cars.name = 'red train'; root.add(cars); trash.push(cars);
  const m4 = new THREE.Matrix4(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), a = {}, b = {}, mid = railAt(rail, 420, {});
  return {
    root, glows, timetable,
    update(dt, focus, age = null) {
      const dx = mid.x - focus.x, dz = mid.z - focus.z, d = Math.sqrt(dx * dx + dz * dz), t = age === null ? timetable.step(dt, d < TRAIN.near) : timetable.at(age); for (let i = 0; i < pieces.length; i++) { const o = pieces[i], x = o.x - focus.x, z = o.z - focus.z; o.mesh.visible = Math.hypot(x, z) - o.r < reach(o.far, focus.y); }
      let k = 0; if (t !== null && d < 3000) for (let i = 0; i < TRAIN.count; i++) {
        const u = t + (i - (TRAIN.count - 1) / 2) * (TRAIN.long + TRAIN.gap); if (u < A - 1 || u > B + 1) { if (u < A - 34 || u > B + 34) continue; } railAt(rail, u + 5.2, a); railAt(rail, u - 5.2, b); Z.set(a.x - b.x, a.y - b.y, a.z - b.z).normalize(); X.set(Z.z, 0, -Z.x).normalize(); Y.crossVectors(Z, X); m4.makeBasis(X, Y, Z).setPosition((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2); cars.setMatrixAt(k++, m4);
      }
      cars.count = k; cars.visible = k > 0; if (k) cars.instanceMatrix.needsUpdate = true;
    },
    dispose() { root.removeFromParent(); for (const t of trash) t.dispose(); },
  };
}
