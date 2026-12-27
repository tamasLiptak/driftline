// What stands beside the road over the mountains: a gallery that keeps snow and rocks off the road, open to the valley between its
// columns; walls where the road is cut into the slope (a lattice of concrete with grass in it, bare rock held by cables); huts high up
// on the slopes whose windows shine in the night. Where the walls are: cuts.js. The land behind them: shore.js.
import * as THREE from 'three';
import { Steel } from '../port/build.js';
import { noise2, smooth } from '../noise.js';
import { SKIN } from './stationParts.js';
import { BERM, WALL, highAt, topOut } from './cuts.js';
import { hut } from './highlandShapes.js';
import { POLES, poleRuns } from './passNature.js';
import { reach } from './shore.js';

const { floor: STONE, metal: METAL, glow: GLOW, paint: PAINT } = SKIN;
/** The gallery: m to its left the back wall, to its right the columns; its clear height, thickness of the roof, m between two columns. */
const BACK = 7.55, FRONT = -7.75, CLEAR = 5.75, SLAB = 0.75, BAY = 5, LAMPS = 20;
const GREY = [0.33, 0.325, 0.31], PALE = [0.4, 0.39, 0.37], INNER = [0.085, 0.083, 0.079], RUST = [0.16, 0.13, 0.11], WARM = [1, 0.66, 0.36];
/** Huts on the slopes: x, z, turn. All on ground that is nearly level. */
const HUTS = [[-980, 3460, 2.9], [900, 2580, 0.4], [2420, 3300, 3.6], [-60, 3620, 3.1], [1780, 3300, 3.3], [380, 3500, 3.0], [-580, 3060, 2.6], [-1540, 2860, 2.2]];

const galleryOf = (track) => { for (const o of track.routes ?? []) { const c = o.def.cuts?.find((v) => v.roof); if (c) return { road: o, from: c.roof[0], to: c.roof[1], c }; } return null; };

/** 0..1: how far a place lies under the roof of the gallery. @returns {(dist: number) => number} */
export function galleryCover(track) {
  const g = galleryOf(track); if (!g) return () => 0; const a = g.road.base + g.from, b = g.road.base + g.to;
  return (dist) => (dist > a && dist < b ? Math.min(1, Math.min(dist - a, b - dist) / 9) : 0);
}
/** The roof as a box for js/fx/rain.js, or null. */
export function galleryRoof(track) {
  const g = galleryOf(track); if (!g) return null; const p = track.pointAt(g.road.base + g.from, {}), q = track.pointAt(g.road.base + g.to, {}), long = Math.hypot(q.x - p.x, q.z - p.z);
  return { x: (p.x + q.x) / 2, z: (p.z + q.z) / 2, dx: (q.x - p.x) / long, dz: (q.z - p.z) / long, long, wide: BACK - FRONT, high: Math.max(p.y, q.y) + CLEAR };
}
/** Its lamps for the map of lamps (streetLamps.js). */
export function galleryLamps(track) {
  const g = galleryOf(track), out = []; if (!g) return out;
  for (let u = g.from + LAMPS / 2; u < g.to; u += LAMPS) { const p = track.pointAt(g.road.base + u, {}); out.push({ x: p.x + p.nx * 5.6, y: p.y + CLEAR - 0.55, z: p.z + p.nz * 5.6, ground: p.y, color: WARM, power: 120, reach: 19 }); }
  return out;
}

/** @param {THREE.Group} group @param {object} track @param {object} land createLand() @param {object} o mat, geometryOf (highlandBuild.js), ground (coast.js: the material of the land), cast */
export function createPassSites(group, track, land, { mat, geometryOf, ground, cast = false }) {
  const root = new THREE.Group(), trash = [], pieces = [], glows = [], at = {}, ledges = []; root.name = 'pass sites'; group.add(root);
  const show = (g, m, x, z, far, shadow = cast) => { trash.push(g); const mesh = new THREE.Mesh(g, m); mesh.receiveShadow = true; mesh.castShadow = shadow; mesh.renderOrder = m === ground ? 4 : -2; root.add(mesh); pieces.push({ mesh, x, z, far }); };

  for (const road of track.routes ?? []) for (const c of road.def.cuts ?? []) {
    const { foot, lean } = WALL[c.kind], rail = road.half + (road.def.runoff ?? track.def.runoff) + 0.6, crag = c.kind === 'crag', bare = crag || c.kind === 'rock', step = crag ? 1.2 : 2.5, nu = Math.round((c.to - c.from) / step), mid = { ...track.pointAt(road.base + (c.from + c.to) / 2, {}) };
    /** World place: u along the road, m beyond the rail, m over the road. */
    const place = (u, out, up) => { const p = track.pointAt(road.base + u, at), l = c.side * (rail + out); return [p.x + p.nx * l, p.y + up, p.z + p.nz * l]; };
    const hash = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };
    /** Blocks that broke out of the face, each as deep as chance would have it. */
    const blocks = (u, v) => { const lift = v + 0.35 * u * 0.2 + 1.2 * noise2(u * 0.08, v * 0.08, 0, 508), row = Math.floor(lift / 2.7), x = u / 4.2 + 3.1 * hash(row, 7) + 0.4 * noise2(u * 0.3, v * 0.3, 0, 509), i = Math.floor(x), f = x - i, a = hash(i, row), b = hash(i + 1, row); return a + (b - a) * smooth(0.84, 1, f); };
    const rough = (u, v) => (crag ? Math.max(-0.05, 1.15 * (blocks(u, v) - 0.3) * smooth(0.2, 1.4, v) + 3.4 * (noise2(u * 0.05, v * 0.07, 0, 501) - 0.38) * smooth(0, 3, v) + 1.7 * (noise2(u * 0.15 + v * 0.05, v * 0.13, 0, 503) - 0.42) + 0.6 * (noise2(u * 0.42, v * 0.34, 0, 505) - 0.4) + 0.55 * smooth(0.6, 0.9, (v * 0.23 + noise2(u * 0.04, 1, 0, 506) * 2) % 1)) : c.kind === 'rock' ? 2.6 * (noise2(u * 0.06, v * 0.16, 0, 501) - 0.35) + 1.3 * (noise2(u * 0.21, v * 0.45, 0, 503) - 0.4) : 0);
    // The face, and the strip from its top back to the land.
    const face = c.kind === 'gallery' ? [] : Array.from({ length: crag ? 21 : bare ? 13 : 5 }, (_, j, n = crag ? 20 : bare ? 12 : 4) => j / n), berm = [0.04, 0.25, 0.6, 1], rows = [...face.map((t) => [t, 0]), ...berm.map((t) => [1, t])];
    const pos = [], info = [], cover = [], alp = [], day = [], idx = [], w = rows.length;
    for (let i = 0; i <= nu; i++) { const u = c.from + (c.to - c.from) * i / nu, high = highAt(c, u), shut = smooth(0, 6, high); for (const [t, b] of rows) {
      const up = -0.9 + (high + 0.9) * t, out = b ? topOut(c, high) + b * (BERM + 2) : foot + lean * Math.max(0, up) + rough(u, up) * shut * smooth(0, 0.12, t), P = place(u, out, up);
      if (b) { const lie = land.heightAt(P[0], P[2]); P[1] = b === 1 ? Math.min(lie, P[1] + 0.3) - 0.12 : Math.max(P[1] + (lie - P[1]) * b * b, lie - 0.3) + 0.5 * shut * Math.sin(b * 3.1) * (0.4 + noise2(u * 0.09, b * 5, 0, 507)); if (b < 1) P[1] = Math.max(P[1], lie + 0.05); }
      const stone = bare && !b; pos.push(...P); info.push(crag ? (stone ? 0.75 : 0.25) : 0, 0, 0, stone ? 0.6 : 0); cover.push(0.3, 0, 0, 0.5); alp.push(stone ? 1 : bare ? 0.5 : 0, 0.3 * noise2(u * 0.05, 3, 0, 509), crag ? 1 : 0, 0); day.push(0, 24);
    } }
    for (let i = 0; i < nu; i++) for (let j = 0; j < w - 1; j++) { const a = i * w + j, b = a + 1, d = a + w, e = d + 1; if (c.side > 0) idx.push(a, d, b, b, d, e); else idx.push(a, b, d, b, e, d); }
    const g = new THREE.BufferGeometry(); for (const [name, list, n] of [['position', pos, 3], ['aGround', info, 4], ['aCover', cover, 4], ['aAlp', alp, 4], ['aDay', day, 2]]) g.setAttribute(name, new THREE.Float32BufferAttribute(list, n)); g.setIndex(idx); g.computeVertexNormals(); g.computeBoundingSphere();
    show(g, ground, mid.x, mid.z, 1700);
    // Where plants find hold: [x, y, z, normal, kind]: 0 the rim of the wall, 1 a ledge in it, 2 the strip behind the rim.
    if (crag) { const N = g.attributes.normal, top = face.length - 1; for (let i = 0; i <= nu; i++) if (highAt(c, c.from + (c.to - c.from) * i / nu) > 1.2) for (let j = 2; j < w - 1; j++) { const k = i * w + j; if (j >= top || N.getY(k) > 0.42) ledges.push([pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2], N.getX(k), N.getY(k), N.getZ(k), j === top ? 0 : j < top ? 1 : 2]); } }

    if (crag) continue; const s = new Steel();
    /** A bar along the wall: from one place to another, w wide, d thick, standing out of the face. */
    const along = (u0, u1, up, off, r, color, skin) => { const line = []; for (let u = u0; u < u1 + step; u += step) { const v = Math.min(u, u1); if (highAt(c, v) + 0.2 > up) line.push(place(v, foot + lean * up + rough(v, up) - off, up)); } if (line.length > 1) s.tube(line, r, color, skin === METAL ? 4 : 4, skin); };
    if (c.kind === 'grid') {
      // Beams of concrete in squares, grass between them; a gutter at the foot, a rail on top.
      for (let up = 0; up <= c.high; up += 2.1) along(c.from, c.to, up, 0.05, 0.3, PALE, STONE);
      for (let u = c.from + 6; u < c.to - 4; u += 2.4) { const high = highAt(c, u); if (high < 1.2) continue; s.tube([place(u, foot - 0.05, -0.5), place(u, foot + lean * high - 0.05, high + 0.1)], 0.27, GREY, 4, STONE); }
      along(c.from + 8, c.to - 8, 0.05, 0.75, 0.42, GREY, STONE);
    } else if (c.kind === 'rock') {
      // Cables over the face with plates where they are bolted down; posts with ropes on top catch what still comes.
      for (let up = 1.4; up < c.high; up += 3) along(c.from + 12, c.to - 12, up, 0.12, 0.028, RUST, METAL);
      for (let u = c.from + 14; u < c.to - 12; u += 3.4) { const high = highAt(c, u); if (high < 3) continue; const line = []; for (let k = 0; k <= 8; k++) { const up = high * k / 8; line.push(place(u, foot + lean * up + rough(u, up) - 0.12, up)); } s.tube(line, 0.028, RUST, 4, METAL); for (let up = 1.4; up < high; up += 3) { const a = place(u, foot + lean * up + rough(u, up) - 0.2, up), b = place(u, foot + lean * up + rough(u, up) + 0.2, up); s.tube([a, b], 0.17, PALE, 6, METAL); } }
    } else gallery(s, c, road, place);
    if (c.kind !== 'gallery') { const tops = []; for (let u = c.from + 12; u <= c.to - 12; u += 4.6) { const high = highAt(c, u), P = place(u, topOut(c, high) + 0.9, high); if (high < 2) continue; s.tube([[P[0], P[1] - 0.8, P[2]], [P[0], P[1] + 1.9, P[2]]], 0.07, RUST, 6, METAL); tops.push(P); } for (const h of [0.5, 0.95, 1.4, 1.8]) s.tube(tops.map((P) => [P[0], P[1] + h, P[2]]), 0.016, PALE, 3, METAL); }
    show(geometryOf(s), mat, mid.x, mid.z, 1700);
  }

  /** Back wall, roof with beams, columns toward the valley, a frame at both ends; lamps on the wall. */
  function gallery(s, c, road, place) {
    const [a, b] = c.roof, n = Math.round((b - a) / BAY), yawAt = (u) => { const p = track.pointAt(road.base + u, at); return Math.atan2(p.tx, p.tz); };
    const P = (u, l, y) => { const p = track.pointAt(road.base + u, at); return [p.x + p.nx * l, p.y + y, p.z + p.nz * l]; }, face = (u0, u1, A, B, color, skin = STONE) => s.quad(P(u0, ...A), P(u1, ...A), P(u1, ...B), P(u0, ...B), color, skin);
    const T = CLEAR + SLAB;
    // Before and behind it the wall runs out into the slope.
    for (let u = c.from; u < c.to; u += BAY) { const v = Math.min(c.to, u + BAY), h = highAt(c, u), k = highAt(c, v), out = u < a || v > b, tone = out ? GREY : INNER; s.quad(P(u, BACK, -0.9), P(v, BACK, -0.9), P(v, BACK, k), P(u, BACK, h), tone, STONE); s.quad(P(u, BACK, h), P(v, BACK, k), P(v, BACK + 0.5, k), P(u, BACK + 0.5, h), GREY, STONE); }
    for (let i = 0; i < n; i++) {
      const u = a + (b - a) * i / n, v = a + (b - a) * (i + 1) / n;
      face(v, u, [BACK, CLEAR + 0.25], [FRONT - 0.5, CLEAR], [0.045, 0.044, 0.042]); // seen from below
      face(u, v, [BACK + 0.4, T + 0.25], [FRONT - 0.9, T], GREY); face(v, u, [FRONT - 0.9, T + 0.35], [FRONT - 0.9, CLEAR - 0.45], PALE); face(u, v, [FRONT - 0.45, T + 0.35], [FRONT - 0.45, T], PALE); face(u, v, [FRONT - 0.45, T + 0.35], [FRONT - 0.9, T + 0.35], PALE); face(u, v, [FRONT - 0.35, CLEAR - 0.45], [FRONT - 0.35, CLEAR + 0.05], INNER); face(u, v, [FRONT - 0.9, CLEAR - 0.45], [FRONT - 0.35, CLEAR - 0.45], INNER);
      // Trays with cables and a pipe along the wall, a gutter with grids at its foot, joints and traces of the boards in the concrete.
      for (const [y, r, c1] of [[3.62, 0.03, [0.03, 0.03, 0.03]], [3.7, 0.025, [0.2, 0.05, 0.03]], [3.66, 0.028, [0.05, 0.05, 0.05]]]) s.tube([P(u, BACK - 0.34 - (y - 3.62), y), P(v, BACK - 0.34 - (y - 3.62), y)], r, c1, 5, METAL);
      s.beam(P(u, BACK - 0.36, 3.57), P(v, BACK - 0.36, 3.57), 0.36, 0.03, [0.3, 0.31, 0.31], METAL); s.beam(P(u, BACK - 0.55, 3.62), P(v, BACK - 0.55, 3.62), 0.02, 0.1, [0.3, 0.31, 0.31], METAL); s.tube([P(u, BACK - 0.3, 4.35), P(v, BACK - 0.3, 4.35)], 0.085, [0.34, 0.05, 0.03], 8, METAL);
      s.beam(P(u + 0.1, BACK - 0.55, 0.05), P(v - 0.1, BACK - 0.55, 0.05), 0.42, 0.04, [0.09, 0.09, 0.09], METAL); s.beam(P((u + v) / 2, BACK - 0.02, 1.2), P((u + v) / 2, BACK - 0.02, CLEAR), 0.05, 0.05, [0.035, 0.034, 0.032], STONE); s.beam(P(u, BACK - 0.02, 2.9), P(v, BACK - 0.02, 2.9), 0.05, 0.05, [0.04, 0.039, 0.037], STONE);
      s.beam(P(u, FRONT - 1.0, T + 0.95), P(v, FRONT - 1.0, T + 0.95), 0.05, 0.05, RUST, METAL); s.beam(P(u, FRONT - 1.0, T + 0.3), P(u, FRONT - 1.0, T + 0.98), 0.05, 0.05, RUST, METAL);
      face(u, v, [BACK - 0.02, 0.02], [BACK - 0.02, 1.15], [0.3, 0.3, 0.29]); // a pale band at the foot, for the lights of the cars
    }
    for (let i = 0; i <= n; i++) {
      const u = a + (b - a) * i / n, p = track.pointAt(road.base + u, at), end = i === 0 || i === n, w = end ? 0.55 : 0.32;
      s.place(p.x, p.y, p.z, yawAt(u), (t) => {
        // What hangs on wall and columns: buttresses, drain pipes, reflectors, boxes, plates.
        const W = BACK - 0.03; if (!end) {
          t.box(W - 0.2, -0.4, -0.26, W, CLEAR - 0.5, 0.26, [0.13, 0.127, 0.12], STONE); t.box(W - 0.24, 0, -0.3, W, 1.2, 0.3, [0.3, 0.3, 0.29], STONE);
          t.tube([[W - 0.1, CLEAR - 0.4, 0.46], [W - 0.1, 0.12, 0.46]], 0.075, [0.24, 0.25, 0.25], 8, METAL); for (const y of [0.7, 2.6, 4.5]) t.box(W - 0.2, y, 0.36, W, y + 0.05, 0.56, [0.12, 0.12, 0.12], METAL); t.box(W - 0.22, 0.02, 0.34, W, 0.14, 0.58, [0.05, 0.05, 0.05], METAL);
          for (const [x, e] of [[W - 0.262, 1], [FRONT + 0.115, -1]]) t.box(Math.min(x, x + 0.02 * e), 1.0, -0.07, Math.max(x, x + 0.02 * e), 1.24, 0.07, [0.95, 0.42, 0.03], PAINT);
          t.box(FRONT + 0.1, 0.4, -0.2, FRONT + 0.104, 0.62, 0.2, [0.62, 0.42, 0.03], PAINT); t.tube([[FRONT - 0.32, CLEAR - 0.9, w + 0.09], [FRONT - 0.32, -1.6, w + 0.09]], 0.07, [0.24, 0.25, 0.25], 8, METAL);
          if (i % 8 === 4) { t.box(W - 0.42, 1.25, 0.9, W, 2.15, 1.7, [0.42, 0.035, 0.02], PAINT); t.box(W - 0.44, 1.3, 0.96, W - 0.42, 2.1, 1.28, [0.36, 0.03, 0.02], METAL); t.box(W - 0.45, 1.68, 1.22, W - 0.42, 1.76, 1.26, [0.5, 0.5, 0.5], METAL); t.box(W - 0.4, 1.35, 1.95, W, 2.0, 2.45, [0.03, 0.26, 0.13], PAINT); t.box(W - 0.3, 2.35, 1.9, W - 0.02, 2.8, 2.5, [0.1, 1.1, 0.5], GLOW); }
          if (i % 4 === 2) t.box(W - 0.225, 2.0, -0.16, W - 0.2, 2.42, 0.16, [0.6, 0.6, 0.58], PAINT);
        }
        // Local x runs to the left of the road, z along it.
        t.box(FRONT - 0.5, CLEAR - 0.55, -w, BACK, CLEAR + 0.2, w, end ? PALE : INNER, STONE); t.box(FRONT - 0.75, -2.6, -w, FRONT + 0.1, CLEAR - 0.85, w, end ? PALE : GREY, STONE); t.box(FRONT - 0.85, CLEAR - 0.85, -w - 0.1, FRONT + 0.3, CLEAR - 0.55, w + 0.1, PALE, STONE); t.box(FRONT - 1.05, -4.5, -w - 0.3, FRONT + 0.35, -0.35, w + 0.3, GREY, STONE);
        if (end) { t.box(FRONT - 1, CLEAR - 0.3, -w - 0.12, BACK + 1.2, T + 0.95, w + 0.12, PALE, STONE); t.box(BACK - 0.15, -1, -w - 0.12, BACK + 1.2, CLEAR, w + 0.12, PALE, STONE); for (let k = 0; k < 6; k++) t.box(FRONT + 0.9 + k * 2.4, CLEAR - 0.22, i ? w + 0.12 : -w - 0.16, FRONT + 2.1 + k * 2.4, CLEAR + 0.12, i ? w + 0.16 : -w - 0.12, k % 2 ? [0.04, 0.04, 0.04] : [0.62, 0.42, 0.03], PAINT); }
      });
    }
    for (const o of galleryLamps(track)) { const p = track.project(o.x, o.z), y = yawAt(p.dist - road.base); s.place(o.x, o.y, o.z, y, (t) => { t.box(-0.22, 0, -0.6, 0.22, 0.12, 0.6, [0.1, 0.1, 0.1], METAL); t.box(-0.17, -0.05, -0.54, 0.17, 0.0, 0.54, [3.4, 2.3, 1.2], GLOW); }); glows.push({ x: o.x, y: o.y - 0.15, z: o.z, color: [1.1, 0.72, 0.38], size: 0.9, lamp: true }); }
  }

  // ---- the power line of the valley: poles of concrete with arms and insulators, wires that sag from one to the next
  const way = track.routes?.find((o) => o.id === 'mountain');
  if (way) for (const run of poleRuns()) for (let part = 0; part < run.length - 1; part += 8) {
    const s = new Steel(), list = run.slice(part, part + 9), CERAMIC = [0.5, 0.49, 0.46], out = way.half + way.def.runoff + 0.6 + POLES.out;
    const at1 = (u, off, y) => { const p = track.pointAt(way.base + u, at), l = out + off; return [p.x + p.nx * l, p.y + y, p.z + p.nz * l]; }, WIRES = [[-0.85, 10.35, 0.017], [0, 10.35, 0.017], [0.85, 10.35, 0.017], [-0.3, 8.3, 0.024], [0.28, 7.5, 0.036]];
    list.forEach((u, i) => {
      const [x, y, z] = at1(u, 0, 0), p = track.pointAt(way.base + u, at), yaw = Math.atan2(p.tx, p.tz), foot = land.heightAt(x, z) - y - 0.6;
      if (i || !part) s.place(x, y, z, yaw, (t) => {
        t.tube([[0, foot, 0], [0, 4, 0], [0, 11, 0]], [0.19, 0.16, 0.11], [0.3, 0.3, 0.285], 10, STONE); for (let k = 0; k < 3; k++) t.tube([[0, 0.75 + k * 0.36, 0], [0, 0.93 + k * 0.36, 0]], 0.2, k % 2 ? [0.04, 0.04, 0.04] : [0.62, 0.42, 0.03], 10, PAINT);
        for (const h of [10.05, 9.3]) { t.beam([-1.1, h, 0.14], [1.1, h, 0.14], 0.09, 0.09, [0.3, 0.31, 0.31], METAL); t.beam([-0.7, h, 0.14], [0, h - 0.55, 0.14], 0.04, 0.04, [0.3, 0.31, 0.31], METAL); t.beam([0.7, h, 0.14], [0, h - 0.55, 0.14], 0.04, 0.04, [0.3, 0.31, 0.31], METAL); }
        for (const a of [-0.85, 0, 0.85]) t.tube([[a, 10.09, 0.14], [a, 10.2, 0.14], [a, 10.35, 0.14]], [0.05, 0.075, 0.035], CERAMIC, 7, PAINT);
        for (let h = 2.4; h < 8.6; h += 0.45) t.beam([h % 0.9 < 0.45 ? 0.13 : -0.13, h, 0], [h % 0.9 < 0.45 ? 0.32 : -0.32, h, 0], 0.022, 0.022, [0.2, 0.2, 0.2], METAL);
        if (Math.round(u) % 3 === 0) { t.tube([[0.52, 7.7, 0], [0.52, 8.75, 0]], 0.33, [0.33, 0.34, 0.34], 14, METAL); for (let k = 0; k < 8; k++) { const a = k * 0.785; t.box(0.52 + Math.cos(a) * 0.36 - 0.02, 7.85, Math.sin(a) * 0.36 - 0.02, 0.52 + Math.cos(a) * 0.36 + 0.02, 8.6, Math.sin(a) * 0.36 + 0.02, [0.3, 0.31, 0.31], METAL); } t.box(0.1, 8.1, -0.05, 0.3, 8.2, 0.05, [0.2, 0.2, 0.2], METAL); }
        t.box(-0.21, 1.95, -0.16, -0.18, 2.4, 0.16, [0.55, 0.55, 0.5], PAINT);
      });
      if (i < list.length - 1) for (const [off, h, r] of WIRES) { const v = list[i + 1], a = at1(u, off, h), b = at1(v, off, h), line = []; for (let k = 0; k <= 8; k++) { const t = k / 8; line.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - 0.75 * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t]); } s.tube(line, r, [0.02, 0.02, 0.022], 3, PAINT); }
    });
    const m = track.pointAt(way.base + list[Math.floor(list.length / 2)], {}); show(geometryOf(s), mat, m.x, m.z, 520, false);
  }

  // ---- huts high up: small by day, a light in the dark by night
  const far = new Steel(); let seen = 0;
  for (const [x, z, turn] of land.high ? HUTS : []) {
    let low = Infinity, top = -Infinity; for (const [a, b] of [[-6, -5], [6, -5], [6, 5], [-6, 5], [0, 0]]) { const h = land.heightAt(x + a, z + b); low = Math.min(low, h); top = Math.max(top, h); } const y = (low + top) / 2 + 0.5;
    far.place(x, y, z, turn, (t) => { hut(t); t.box(-5, low - y - 2, -3.8, 5, -0.4, 5.2, GREY, STONE); }); seen++;
    glows.push({ x: x + Math.sin(turn) * 4.2, y: y + 2.4, z: z + Math.cos(turn) * 4.2, color: [1.5, 0.95, 0.46], size: 3.4, lamp: true });
  }
  if (seen) show(geometryOf(far), mat, 500, 3200, 1e5, false);
  return { ledges,
    root, glows,
    update(focus) { for (let i = 0; i < pieces.length; i++) { const o = pieces[i], x = o.x - focus.x, z = o.z - focus.z, r = reach(o.far, focus.y); o.mesh.visible = x * x + z * z < r * r; } },
    dispose() { root.removeFromParent(); for (const t of trash) t.dispose(); },
  };
}
