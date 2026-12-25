// The great bridge over the bay: two white towers, a fan of cables from each to the edges of the deck, a truss under the road,
// piers at both ends, lights, and a cargo ship that passes below.
import * as THREE from 'three';
import { Steel } from '../port/build.js';
import { builtMaterial, FACE } from './surfaces.js';
import { OTHER_SIDE } from './oncoming.js';
import { FAR_DEPTH } from './sea.js';
import { SEA } from './shore.js';

/** Along the road: ends of the bridge, its towers; the tops of the towers in m above the sea; m between two cables on the deck. */
export const BRIDGE = { from: 1405, to: 2566, towers: [1800, 2310], top: 148, every: 18, cables: 12 };
const WHITE = [0.5, 0.51, 0.5], GREY = [0.27, 0.28, 0.285], STONE = [0.25, 0.25, 0.24], RED = [0.42, 0.05, 0.03];
const { steel: BAR, ribs: RIBS, glow: GLOW, plates: PLATES, stone: ROCK, plain: PLAIN } = FACE;
/** m to the left of the centre line: the two edges of the bridge, and their middle. */
const LEFT = 11.6, RIGHT = -OTHER_SIDE - 11.6, MID = (LEFT + RIGHT) / 2, HALF = (LEFT - RIGHT) / 2;

/**
 * @param {THREE.Group} group
 * @param {object} track contract Track
 * @param {object} mood
 * @param {{ value: number }} time seconds
 * @param {{ map: object, noise: THREE.Texture }} [look] lampMap() of the street lamps, the world's noise
 * @returns {{ root, glows: object[], update(focus), dispose() }}
 */
/** x of the cargo ship's course, which runs along z under the middle of the bridge. */
export const courseX = (track) => track.pointAt((BRIDGE.towers[0] + BRIDGE.towers[1]) / 2, {}).x - 30;

export function createBridge(group, track, mood, time, { map = null, noise = null } = {}) {
  const trash = [], keep = (x) => { trash.push(x); return x; }, root = new THREE.Group(), glows = [], night = !!mood.lamps, at = {};
  root.name = 'bridge'; group.add(root);
  /** Edges of the deck, and everything else, at a place along the road: left lateral, height above the road. */
  const spot = (d, l, y) => { const p = track.pointAt(d, at); return [p.x + p.nx * l, p.y + y, p.z + p.nz * l]; };
  // At night lamps on the deck throw their light up the towers: warm, strongest just above the road, gone before the top.
  const stands = BRIDGE.towers.map((d) => { const p = track.pointAt(d, {}); return { at: new THREE.Vector4(p.x + p.nx * MID, p.y, p.z + p.nz * MID, 0), way: new THREE.Vector2(p.tx, p.tz) }; });
  const steel = keep(builtMaterial({
    map, noise, on: { value: night ? 1 : 0 }, key: '-bridge', far: FAR_DEPTH.land,
    uniforms: { uStand: { value: stands.map((o) => o.at) }, uWay: { value: stands.map((o) => o.way) } },
    head: 'uniform vec4 uStand[2]; uniform vec2 uWay[2];',
    light: `if (uOn > 0.0) for (int i = 0; i < 2; i++) {
      vec3 off = vAt - uStand[i].xyz; float ahead = dot(off.xz, uWay[i]), up = off.y;
      if (abs(ahead) < 330.0 && up > 0.5) {
        // Four lamps in front of and behind the legs, aimed up along them.
        vec3 to = normalize(vec3(uWay[i].x * sign(ahead) * 15.0, -up - 3.0, uWay[i].y * sign(ahead) * 15.0));
        float hit = max(0.0, dot(sWorldN, to)) + 0.55 * abs(dot(sWorldN.xz, uWay[i])) + 0.12;
        irradiance += vec3(1.0, 0.83, 0.6) * 1.9 * hit * exp(-up / 38.0) * smoothstep(0.5, 9.0, up) * exp(-ahead * ahead / 900.0);
      }
    }`,
  }));
  const pieces = [], show = (s, cast = true) => { const g = keep(s.geometry()), m = new THREE.Mesh(g, steel); m.castShadow = cast; m.receiveShadow = true; m.renderOrder = -2; root.add(m); pieces.push(m); return m; };

  // ---- towers: two legs that lean toward each other, tied by beams above and below the road
  for (const d of BRIDGE.towers) {
    const p = track.pointAt(d, {}), y = p.y, x = p.x + p.nx * MID, z = p.z + p.nz * MID, yaw = Math.atan2(p.tx, p.tz), s = new Steel(), top = BRIDGE.top + SEA;
    s.place(x, 0, z, yaw, (t) => {
      const leg = (f, h) => f * (h < y ? HALF + 3.4 + (y - h) * 0.09 : HALF + 3.4 - (h - y) / (top - y) * 11.4), wide = (h) => 3.4 + 3.2 * Math.max(0, 1 - (h - SEA) / 70);
      for (const f of [-1, 1]) {
        // Foot in the water, then the leg in pieces, each a little thinner.
        t.box(f * (HALF + 7) - 9, SEA - 6, -12, f * (HALF + 7) + 9, SEA + 5, 12, STONE, ROCK);
        t.box(f * (HALF + 7) - 7.5, SEA + 5, -10.5, f * (HALF + 7) + 7.5, SEA + 6.6, 10.5, STONE, ROCK);
        const H = [SEA + 6, y - 3, y + 22, y + 52, y + 82, top];
        for (let i = 0; i < H.length - 1; i++) {
          const [a, b] = [H[i], H[i + 1]], xa = leg(f, a), xb = leg(f, b), wa = wide(a) / 2, wb = wide(b) / 2, da = wa * 1.35, db = wb * 1.35;
          const c = (X, Y, w, e) => { const q = w * 0.3; return [[X - w + q, Y, e], [X + w - q, Y, e], [X + w, Y, e - q], [X + w, Y, q - e], [X + w - q, Y, -e], [X - w + q, Y, -e], [X - w, Y, q - e], [X - w, Y, e - q]]; }, lo = c(xa, a, wa, da), hi = c(xb, b, wb, db);
          for (let k = 0; k < 8; k++) t.quad(lo[k], lo[(k + 1) % 8], hi[(k + 1) % 8], hi[k], WHITE, PLATES);
          if (i > 1) t.box(xa - wa - 0.16, a - 0.2, -da - 0.16, xa + wa + 0.16, a + 0.2, da + 0.16, GREY, BAR); // flange between two pieces
          if (i === H.length - 2) { t.box(xb - wb - 0.3, b, -db - 0.3, xb + wb + 0.3, b + 0.5, db + 0.3, GREY, BAR); for (const e of [-1, 1]) t.beam([xb + e * wb, b + 0.5, 0], [xb + e * wb, b + 1.6, 0], 0.08, 0.08, GREY); t.box(xb - wb, b + 1.55, -db, xb + wb, b + 1.63, -db + 0.08, GREY); t.box(xb - wb, b + 1.55, db - 0.08, xb + wb, b + 1.63, db, GREY); t.tube([[xb, b, 0], [xb, b + 5, 0]], 0.07, GREY, 6); }
        }
        // Door and platform at the road, the ladder in its cage up the inner side, lamps of the floodlight.
        { const X = leg(f, y + 2) - f * (wide(y) / 2 + 0.05); t.box(Math.min(X, X - f * 0.12), y + 0.6, -0.55, Math.max(X, X - f * 0.12), y + 2.9, 0.55, [0.12, 0.14, 0.15]); t.box(Math.min(X, X - f * 1.5), y + 0.35, -2, Math.max(X, X - f * 1.5), y + 0.5, 2, GREY);
          for (const e of [-0.28, 0.28]) t.beam([leg(f, y + 3) - f * 1.85, y + 3, 1.3 + e], [leg(f, y + 43) - f * 1.85, y + 43, 1.3 + e], 0.07, 0.07, GREY); for (let h = 3; h < 43; h += 1.1) t.beam([leg(f, y + h) - f * 1.86, y + h, 1.02], [leg(f, y + h) - f * 1.86, y + h, 1.58], 0.05, 0.05, GREY);
          for (const e of [-1, 1]) { const Z = e * 15; t.box(f * (HALF + 1.2) - 0.7, y - 0.6, Z - 0.45, f * (HALF + 1.2) + 0.7, y + 0.3, Z + 0.45, GREY); t.quad([f * (HALF + 1.2) - 0.55, y + 0.31, Z + 0.35], [f * (HALF + 1.2) + 0.55, y + 0.31, Z + 0.35], [f * (HALF + 1.2) + 0.55, y + 0.31, Z - 0.35], [f * (HALF + 1.2) - 0.55, y + 0.31, Z - 0.35], [2.4, 2, 1.45], GLOW); } }
        // Lines of shadow down the leg.
        for (const e of [-1, 1]) t.beam([leg(f, y + 14), y + 14, e * 2.55], [leg(f, top - 4), top - 4, e * 2.4], 0.7, 0.25, GREY, BAR);
      }
      const tie = (h, tall, deep) => { const w = Math.abs(leg(1, h)) - 1.2; t.box(-w, h, -deep / 2, w, h + tall, deep / 2, WHITE, PLATES); for (const e of [-1, 1]) { t.box(-w, h - 0.1, e * deep / 2 - 0.2, w, h + 0.25, e * deep / 2 + 0.2, GREY, BAR); t.box(-w, h + tall - 0.25, e * deep / 2 - 0.2, w, h + tall + 0.1, e * deep / 2 + 0.2, GREY, BAR); for (let q = -w + 3; q < w - 2; q += 4.5) t.box(q - 0.09, h + 0.25, e * deep / 2 - 0.12, q + 0.09, h + tall - 0.25, e * deep / 2 + 0.12, WHITE, BAR); } };
      tie(y - 9, 5, 4.6); tie(y + 44, 4.4, 3.6); tie(top - 26, 3.6, 3.2); tie(top - 5, 3.4, 3.2);
      // Cross bracing between the two upper beams.
      for (const f of [-1, 1]) t.beam([leg(-f, y + 48), y + 48, 0], [leg(f, top - 26), top - 26, 0], 1.5, 1.7, WHITE, PLATES);
    });
    show(s);
    for (const f of [-1, 1]) for (const [h, k] of [[top + 1.2, 1], [y + 60, 0.6]]) { const X = f * (HALF + 3.4 - (h - y) / (top - y) * 11.4), c = Math.cos(yaw), n = Math.sin(yaw); glows.push({ x: x + X * c, y: h, z: z - X * n, color: [3.2 * k, 0.12, 0.06], size: 2.6, blink: 1 }); }
  }

  // ---- cables, from the legs down to both edges of the deck
  {
    const s = new Steel(), top = BRIDGE.top + SEA;
    for (const d of BRIDGE.towers) {
      const p = track.pointAt(d, {}), y = p.y;
      for (const f of [-1, 1]) for (const way of [-1, 1]) for (let i = 1; i <= BRIDGE.cables; i++) {
        const e = d + way * (22 + i * BRIDGE.every), h = y + 50 + (top - y - 56) * (i / BRIDGE.cables), X = MID + f * (HALF + 3.4 - (h - y) / (top - y) * 11.4);
        s.tube([spot(e, f > 0 ? LEFT : RIGHT, 0.9), [p.x + p.nx * X, h, p.z + p.nz * X]], 0.115, [0.4, 0.41, 0.4], 6, PLAIN); s.tube([spot(e, f > 0 ? LEFT : RIGHT, 0.9), ((q, r) => q.map((v, k) => v + (r[k] - v) * 0.045))(spot(e, f > 0 ? LEFT : RIGHT, 0.9), [p.x + p.nx * X, h, p.z + p.nz * X])], [0.21, 0.17], GREY, 8, BAR);
        s.box(...((q) => [q[0] - 0.3, q[1] - 1.5, q[2] - 0.3, q[0] + 0.3, q[1] + 0.18, q[2] + 0.3])(spot(e, f > 0 ? LEFT : RIGHT, 0.9)), GREY);
      }
    }
    show(s, false);
  }

  // ---- the truss under the road, edge beams, and the piers at both ends
  const STEP = 13, PART = 260;
  for (let a = BRIDGE.from; a < BRIDGE.to; a += PART) {
    const s = new Steel(), end = Math.min(BRIDGE.to, a + PART), DEEP = -8.4;
    for (let d = a; d < end - 0.1; d += STEP) {
      const e = Math.min(end, d + STEP), m = (d + e) / 2;
      for (const l of [LEFT - 0.4, RIGHT + 0.4]) {
        s.beam(spot(d, l, -1.3), spot(e, l, -1.3), 0.9, 1.1, WHITE); s.beam(spot(d, l, DEEP), spot(e, l, DEEP), 0.8, 0.9, WHITE);
        s.beam(spot(d, l, DEEP), spot(m, l, -1.3), 0.45, 0.5, WHITE); s.beam(spot(m, l, -1.3), spot(e, l, DEEP), 0.45, 0.5, WHITE);
      }
      s.beam(spot(d, LEFT - 0.4, DEEP), spot(d, RIGHT + 0.4, DEEP), 0.5, 0.6, GREY); s.beam(spot(d, LEFT - 0.4, -1.8), spot(d, RIGHT + 0.4, -1.8), 0.5, 0.9, GREY);
    }
    // Rail on the outside of the barrier, and the walk of the painters below the road.
    for (const l of [LEFT + 0.25, RIGHT - 0.25]) for (let d = a; d < end - 0.1; d += 3.25) {
      const e = Math.min(end, d + 3.25); s.beam(spot(d, l, -0.7), spot(d, l, 1.62), 0.07, 0.09, GREY);
      for (const y of [1.32, 1.62]) s.beam(spot(d, l, y), spot(e, l, y), 0.05, 0.05, WHITE);
    }
    for (let d = a; d < end - 0.1; d += STEP) { const e = Math.min(end, d + STEP); s.beam(spot(d, MID, -7.4), spot(e, MID, -7.4), 1.4, 0.08, GREY); for (const l of [-0.7, 0.7]) s.beam(spot(d, MID + l, -6.4), spot(e, MID + l, -6.4), 0.05, 0.05, WHITE); s.tube([spot(d, LEFT - 2, -2.1), spot(e, LEFT - 2, -2.1)], 0.22, GREY, 7); }
    show(s);
  }
  {
    const s = new Steel();
    for (const d of [1412, 1500, 1590, 2468, 2556]) {
      const p = track.pointAt(d, {}), x = p.x + p.nx * MID, z = p.z + p.nz * MID;
      s.place(x, 0, z, Math.atan2(p.tx, p.tz), (t) => { for (const f of [-1, 1]) t.box(f * 11 - 2.4, SEA - 9, -1.9, f * 11 + 2.4, p.y - 11, 1.9, STONE, ROCK); t.box(-HALF - 0.4, p.y - 12, -2.3, HALF + 0.4, p.y - 8.8, 2.3, STONE, ROCK); t.box(-15.5, SEA - 9, -4.5, 15.5, SEA + 2.4, 4.5, STONE, ROCK); });
    }
    show(s);
  }
  // Small lamps along both edges, and on the cables' feet.
  if (night) for (let d = BRIDGE.from; d <= BRIDGE.to; d += 52) for (const l of [LEFT + 0.3, RIGHT - 0.3]) { const q = spot(d, l, 1.4); glows.push({ x: q[0], y: q[1], z: q[2], color: [0.42, 0.4, 0.34], size: 0.5 }); }

  // ---- a cargo ship on its way out to sea, under the middle of the bridge
  const ship = new THREE.Group(), s = new Steel(), HULL = [0.05, 0.1, 0.17], L = 92, B = 14;
  {
    const out = (u) => (u > 0.72 ? B * Math.sqrt(Math.max(0, 1 - ((u - 0.72) / 0.28) ** 2)) : u < 0.1 ? B * (0.72 + 2.8 * u) : B), N = 26;
    for (const f of [-1, 1]) s.sheet(N, 2, (i, j) => { const u = i / N, k = j / 2; return [f * out(u) * (0.82 + 0.18 * k), SEA - 3 + k * 13.5 + (u > 0.8 && j === 2 ? (u - 0.8) * 14 : 0), -L + 2 * L * u + (j === 2 && u > 0.72 ? 5 * (u - 0.72) / 0.28 : 0)]; }, (i, j) => (j === 0 ? RED : HULL), f < 0);
    s.quad([-B * 0.72, SEA - 3, -L], [B * 0.72, SEA - 3, -L], [B * 0.72, SEA + 10.5, -L], [-B * 0.72, SEA + 10.5, -L].map((v) => v), HULL);
    s.quad([-B, SEA + 9.8, L * 0.9], [-B, SEA + 9.8, -L], [B, SEA + 9.8, -L], [B, SEA + 9.8, L * 0.9], [0.16, 0.07, 0.05]);
    // Containers in blocks, the bridge house behind.
    let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, TONES = [[0.3, 0.07, 0.04], [0.05, 0.13, 0.26], [0.38, 0.37, 0.34], [0.06, 0.2, 0.13], [0.42, 0.2, 0.04], [0.12, 0.13, 0.15]];
    for (let z = -L + 34; z < L - 32; z += 12.9) for (let x = -5; x < 5; x++) for (let k = 0, n = 2 + Math.floor(rnd() * 3); k < n; k++) s.box(x * 2.52 + 0.03, SEA + 10 + k * 2.6, z, x * 2.52 + 2.47, SEA + 12.55 + k * 2.6, z + 12.1, TONES[Math.floor(rnd() * 6)], RIBS, { open: true, top: RIBS });
    s.box(-11, SEA + 9.8, -L + 13, 11, SEA + 30, -L + 26, [0.55, 0.55, 0.53]); s.box(-14, SEA + 30, -L + 15, 14, SEA + 33, -L + 25, [0.55, 0.55, 0.53]);
    for (let y = 0; y < 6; y++) for (let x = -9; x < 10; x += 3) if (rnd() < 0.8) s.quad([x, SEA + 12 + y * 3.1, -L + 26.05], [x + 1.4, SEA + 12 + y * 3.1, -L + 26.05], [x + 1.4, SEA + 13.2 + y * 3.1, -L + 26.05], [x, SEA + 13.2 + y * 3.1, -L + 26.05], night ? [2.2, 1.7, 0.95] : [0.03, 0.04, 0.05], night ? 2 : 0);
    s.box(-3.4, SEA + 30, -L + 4, 3.4, SEA + 40, -L + 11, [0.1, 0.2, 0.32]); s.tube([[0, SEA + 33, -L + 20], [0, SEA + 44, -L + 20]], 0.35, GREY, 6);
  }
  const hull = new THREE.Mesh(keep(s.geometry()), steel); hull.renderOrder = -2; ship.add(hull); root.add(ship);
  // It goes back and forth between the harbour and the open sea; the turn lies far out in the haze.
  const COURSE = { x: courseX(track), z0: 90, z1: -2100, speed: 5.2 };

  return {
    root, glows,
    update() {
      const long = COURSE.z0 - COURSE.z1, t = (time.value * COURSE.speed + long * 0.24) % long;
      ship.position.set(COURSE.x, 0, COURSE.z0 - t); ship.rotation.y = Math.PI;
      ship.visible = t < long - 5;
    },
    dispose() { root.removeFromParent(); for (const t of trash) t.dispose(); },
  };
}
