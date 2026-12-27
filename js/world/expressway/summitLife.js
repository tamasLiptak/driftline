// The way up to the summit and the place on top: rocks, dwarf pines, azaleas and tall grass beside the road, poles for the snow, benches,
// a ropeway whose cabins run over the road, a wooden deck with telescopes, a kiosk, people, and paragliders over the slope.
import * as THREE from 'three';
import { Steel } from '../port/build.js';
import { plantGeometry } from '../roadside.js';
import { scatter } from '../instances.js';
import { noise2, seeded } from '../noise.js';
import { placeCars } from '../../track/stations.js';
import { SKIN } from './stationParts.js';
import { person } from './stationHouses.js';
import { ROPE } from './highland.js';
import { bench, cairn, guide, hut } from './highlandShapes.js';
import { shingled } from './mountainHouses.js';

const { glow: GLOW, wood: WOOD, floor: STONE, paint: PAINT, metal: METAL, plaster: PLASTER } = SKIN;
const BEAM = [0.13, 0.08, 0.045], BOARD = [0.25, 0.17, 0.105], GREY = [0.3, 0.295, 0.28], IRON = [0.2, 0.21, 0.22], DARK = [0.035, 0.036, 0.04], RED = [0.5, 0.05, 0.03], WHITE = [0.7, 0.7, 0.68], WARM = [2.6, 1.5, 0.62];
const HEATH = [190, 2190], CABINS = 14, SPEED = 4.5, APART = 2.7, HANG = 3.3;
const COATS = [[0.42, 0.08, 0.05], [0.07, 0.2, 0.36], [0.5, 0.33, 0.06], [0.1, 0.26, 0.15], [0.34, 0.33, 0.31], [0.3, 0.08, 0.22]];
export const who = (s, x, z, yaw, k, arm = 0.5, y = 0.03) => person(s, x, z, yaw, [COATS[k % 6], [[0.09, 0.1, 0.14], [0.17, 0.13, 0.09], [0.05, 0.05, 0.055]][k % 3], [[0.04, 0.025, 0.02], [0.14, 0.08, 0.04], [0.3, 0.29, 0.27]][(k * 5) % 3]], PLASTER, arm, y);

/** The rope: points from below to above with its length so far. */
function ropeLine(heightAt) {
  const [ax, az] = ROPE.from, [bx, bz] = ROPE.to, posts = ROPE.posts.map(([t, high]) => { const x = ax + (bx - ax) * t, z = az + (bz - az) * t, g = heightAt(x, z); return { t, x, z, ground: g, y: g + high }; }), line = [];
  for (let i = 0; i < posts.length - 1; i++) { const a = posts[i], b = posts[i + 1], long = Math.hypot(b.x - a.x, b.z - a.z), n = 10; for (let k = i ? 1 : 0; k <= n; k++) { const t = k / n; line.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, y: a.y + (b.y - a.y) * t - long * 0.045 * t * (1 - t) }); } }
  line.forEach((p, i) => { const o = line[i - 1]; p.s = o ? o.s + Math.hypot(p.x - o.x, p.y - o.y, p.z - o.z) : 0; }); const d = Math.hypot(bx - ax, bz - az); return { posts, line, long: line.at(-1).s, tx: (bx - ax) / d, tz: (bz - az) / d };
}

/** @param {object} kit what highlandBuild.js builds with: track, land, base, root, piece, put, spot, face, lamp, geometryOf, mat, rock (material), stone (adds a rock to arrays), leaf, sow, stand, keep, mood, day, share, cast */
export function createSummitLife(kit) {
  const { track, land, base, root, piece, put, spot, lamp, geometryOf, mat, rock, stones, leaf, sow, stand, keep, mood, day, share, cast } = kit, rnd = seeded(1201), fields = [], road = track.routes.find((o) => o.place), top = road.place, Y = new THREE.Vector3(0, 1, 0), m4 = new THREE.Matrix4(), turn = new THREE.Quaternion(), v3 = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);

  // ---- beside the road: rocks and poles in pieces, plants
  for (let u0 = HEATH[0]; u0 < HEATH[1]; u0 += 400) {
    const list = []; for (let k = 0; k < 34; k++) { const u = u0 + rnd() * 400, l = (rnd() < 0.5 ? -1 : 1) * (8.5 + rnd() ** 1.6 * 34), p = spot(u, l), q = track.project(p.x, p.z), r = 0.35 + rnd() ** 3 * 2.6; if (land.beyond(q.dist, q.lateral) > r + 1.2) { list.push([p.x, p.y + r * 0.1, p.z, r]); if (r > 1.2) for (let i = 0; i < 3; i++) { const a = rnd() * 6.283, d = r * (1.2 + rnd() * 0.7), x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d, o = track.project(x, z); if (land.beyond(o.dist, o.lateral) > 1.6) list.push([x, land.heightAt(x, z), z, r * (0.2 + rnd() * 0.25)]); } } }
    const mid = spot(u0 + 200, 0); stones(list, mid.x, mid.z, 520);
    piece((s) => { for (let u = u0; u < Math.min(u0 + 400, HEATH[1] - 20); u += 40) for (const e of [-1, 1]) { const p = spot(u, e * 5.55); s.place(p.x, p.y, p.z, p.yaw, (t) => { for (let k = 0; k < 6; k++) t.tube([[0, k ? k * 0.55 - 0.1 : -0.6, 0], [0, k * 0.55 + 0.45, 0]], 0.045, k % 2 ? WHITE : RED, 7, PAINT); t.tube([[0, 3.2, 0], [0, 3.25, 0]], [0.045, 0.01], RED, 7, PAINT); }); } }, mid.x, mid.z, 480, false);
  }
  piece((s) => { for (const [u, l, k] of [[455, 8.8, 0], [690, 9, 1], [1240, 9.4, 2], [1560, -9, 3], [1760, -8.8, 4]]) { put(s, u, l, (t) => bench(t, 0, 0, Math.PI)); put(s, u + 4, l * 0.94, guide); put(s, u - 5, l * 1.02, (t) => cairn(t, 20 + k, 0.9 + (k % 3) * 0.3)); put(s, u + 1.6, l * 0.95, (t) => { who(t, 0, 0, Math.PI + 0.3, k, 0.8); who(t, 0.75, 0.25, Math.PI - 0.5, k + 3, 0.2); }); } }, spot(1200, 0).x, spot(1200, 0).z, 1100);
  {
    const list = [[], [], [], []], put1 = (range, tries, pick) => sow(range, tries, 30, 0.35, (x, z, u) => { const n = noise2(x * 0.035, z * 0.035, 0, 351), g = 0.8 + rnd() * 0.4; pick(x, z, u, n, g); });
    for (const range of [HEATH, [2480, 2705]]) { const k = share * (range[1] - range[0]) / 2000;
      put1(range, Math.round(7000 * k), (x, z, u, n, g) => { if (n < 0.42 && rnd() > 0.2) return; list[rnd() < 0.5 ? 0 : 1].push({ m: stand(x, z, 0.75 + rnd() * 0.6, 1.1), color: new THREE.Color(1.75 * g, 1.35 * g, 0.7 * g) }); });
      put1(range, Math.round(1500 * k), (x, z, u, n, g) => { if (n > 0.55) return; list[2].push({ m: stand(x, z, 0.7 + rnd() * 0.9, 0.8 + rnd() * 0.3, 0.12), color: new THREE.Color(0.55 * g, 0.72 * g, 0.5 * g) }); });
      put1(range, Math.round(900 * k), (x, z, u, n, g) => { if (noise2(x * 0.03 + 40, z * 0.03, 0, 353) < 0.52) return; list[3].push({ m: stand(x, z, 0.6 + rnd() * 0.5, 0.9, 0.1), color: rnd() < 0.7 ? new THREE.Color(1.9 * g, 0.42 * g, 0.5 * g) : new THREE.Color(1.9 * g, 0.75 * g, 0.2 * g) }); });
    }
    [['grass', { w: 1.1, h: 1.25, cards: 5, lean: 0.4, seed: 41 }, 110], ['grass', { w: 1.3, h: 0.8, cards: 6, out: 0.45, seed: 42 }, 90], ['bush', { w: 2.5, h: 1.15, cards: 6, lean: 0.5, seed: 43 }, 230], ['bush', { w: 1.5, h: 0.95, cards: 5, lean: 0.45, seed: 44 }, 200]].forEach(([cell, o, hideAt], i) => fields.push(scatter(root, [{ geometry: keep(plantGeometry(cell, o)), material: leaf }], list[i], { cell: 52, cast: false, hideAt })));
  }

  // ---- the ropeway
  const rope = ropeLine(land.heightAt), yaw = Math.atan2(rope.tx, rope.tz), low = rope.posts[0], up = rope.posts.at(-1), side = [rope.tz, -rope.tx], mid = rope.posts[4];
  piece((s) => {
    rope.posts.forEach((p, i) => {
      if (i === 0 || i === rope.posts.length - 1) return; const h = p.y - p.ground; s.place(p.x, p.ground, p.z, yaw, (t) => { t.box(-1.1, -2.5, -1.1, 1.1, 0.4, 1.1, GREY, STONE); t.tube([[0, 0.3, 0], [0, h + 0.5, 0]], [0.5, 0.32], IRON, 14, METAL); t.box(-APART - 0.5, h + 0.15, -0.22, APART + 0.5, h + 0.55, 0.22, IRON, METAL); for (const e of [-1, 1]) { t.box(e * APART - 0.12, h - 0.02, -1.3, e * APART + 0.12, h + 0.17, 1.3, DARK, PAINT); for (let k = 0; k < 6; k++) t.tube([[e * APART - 0.1, h + 0.02, -1.1 + k * 0.44], [e * APART + 0.1, h + 0.02, -1.1 + k * 0.44]], 0.17, DARK, 10, PAINT); } for (let y = 1.2; y < h; y += 0.42) t.box(-0.2, y, 0.4, 0.2, y + 0.03, 0.56, IRON, METAL); });
    });
    for (const e of [-1, 1]) for (let i = 0; i < rope.line.length - 1; i++) { const a = rope.line[i], b = rope.line[i + 1], x = side[0] * APART * e, z = side[1] * APART * e; s.tube([[a.x + x, a.y + 0.2, a.z + z], [b.x + x, b.y + 0.2, b.z + z]], 0.035, DARK, 5, PAINT); }
    // Both ends: a shed on stone, open where the cabins come in, the wheel under its roof.
    for (const [p, w] of [[low, yaw], [up, yaw + Math.PI]]) s.place(p.x, p.ground, p.z, w, (t) => {
      const h = p.y - p.ground; t.box(-5.4, -4, -7, 5.4, h - HANG - 2.35, 3.4, GREY, STONE); const f = h - HANG - 2.35; for (const e of [-1, 1]) { for (const z of [-6.6, -1.6, 3]) t.box(e * 5 - 0.18, f, z - 0.18, e * 5 + 0.18, h + 1.7, z + 0.18, BEAM, WOOD); t.box(e * 5 - 0.08, f, -6.6, e * 5 + 0.08, f + 1.2, 3, BOARD, WOOD); t.box(e * 5 - 0.12, h + 1.45, -6.9, e * 5 + 0.12, h + 1.75, 3.3, BEAM, WOOD); }
      t.box(-5, f, -6.75, 5, h + 1.6, -6.55, BOARD, WOOD); for (const x of [-2.6, 0, 2.6]) t.quad([x + 0.8, f + 1.2, -6.76], [x - 0.8, f + 1.2, -6.76], [x - 0.8, f + 2.4, -6.76], [x + 0.8, f + 2.4, -6.76], WARM, GLOW); shingled(t, { e0: -6.3, e1: 6.3, mid: 0, y0: h + 1.35, ridge: h + 4.3, w: 5.6, beam: BEAM });
      t.tube([[0, h + 0.05, -1.4], [0, h + 0.38, -1.4]], APART, RED, 30, PAINT); t.tube([[0, h - 0.2, -1.4], [0, h + 2.4, -1.4]], 0.28, IRON, 12, METAL); t.tube([[0, h + 0.39, -1.4], [0, h + 0.4, -1.4]], [APART, 0.02], RED, 30, PAINT); t.tube([[0, h + 0.04, -1.4], [0, h + 0.05, -1.4]], [0.02, APART], RED, 30, PAINT);
      t.box(-0.6, h + 1.0, 2.8, 0.6, h + 1.35, 3.1, WARM, GLOW); who(t, 4.1, 1.2, -1.8, 4, 0.4, f + 0.02); who(t, -4.2, -3, 1.4, 1, 0.6, f + 0.02);
    });
  }, mid.x, mid.z, 1500);
  const cabinGeo = (() => { const s = new Steel(), c = WHITE; // the grip at the origin, the cabin hangs below
    s.box(-0.1, 0.05, -0.35, 0.1, 0.35, 0.35, DARK, PAINT); s.tube([[0, 0.1, 0], [0, -HANG + 2.0 - 0.1, 0]], 0.06, IRON, 8, METAL); const y0 = -HANG - 1.15, y1 = -HANG + 1.15, w = 0.95, d = 1.15; s.box(-w, y0, -d, w, y0 + 0.85, d, RED, PAINT); s.box(-w - 0.04, y0 + 0.78, -d - 0.04, w + 0.04, y0 + 0.9, d + 0.04, c, PAINT); s.box(-w - 0.05, y1 - 0.25, -d - 0.05, w + 0.05, y1, d + 0.05, RED, PAINT); s.box(-w + 0.2, y1, -d + 0.2, w - 0.2, y1 + 0.12, d - 0.2, DARK, PAINT);
    for (const x of [-1, 1]) for (const z of [-1, 1]) s.box(x * w - 0.05, y0 + 0.85, z * d - 0.05, x * w + 0.05, y1 - 0.2, z * d + 0.05, c, PAINT); for (const x of [-1, 1]) s.box(x * w - 0.03, y0 + 0.85, -0.04, x * w + 0.03, y1 - 0.2, 0.04, c, PAINT); s.box(-0.4, y1 - 0.29, -0.4, 0.4, y1 - 0.25, 0.4, WARM, GLOW); s.box(-w + 0.1, y0 + 0.7, -d + 0.1, w - 0.1, y0 + 0.86, d - 0.1, DARK, PAINT);
    who(s, -0.3, 0.45, 0.6, 2, 0.3, y0 + 0.2); who(s, 0.35, -0.4, 2.4, 5, 0.5, y0 + 0.15); return keep(geometryOf(s)); })();
  const moving = (geometry, n) => { const m = new THREE.InstancedMesh(geometry, mat, n); m.frustumCulled = false; m.castShadow = false; m.receiveShadow = false; m.renderOrder = -2; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); root.add(m); return m; };
  const cabins = moving(cabinGeo, CABINS), half = Math.PI * APART, loop = 2 * (rope.long + half), at = { x: 0, y: 0, z: 0, yaw: 0 }; let run = 0;
  function onRope(s) {
    s = ((s % loop) + loop) % loop; let e = -1, w = 0; if (s > rope.long && s < rope.long + half) w = (s - rope.long) / APART; else if (s >= rope.long + half) { s = s - rope.long - half; e = 1; if (s > rope.long) w = (s - rope.long) / APART; }
    if (w) { const p = e < 0 ? up : low, k = e < 0 ? 1 : -1, c = -Math.cos(w) * APART * k, f = Math.sin(w) * APART * k; at.x = p.x + side[0] * c + rope.tx * f; at.z = p.z + side[1] * c + rope.tz * f; at.y = p.y + 0.2; at.yaw = yaw + (k > 0 ? 0 : Math.PI) - w; return at; }
    const d = e < 0 ? s : rope.long - s, L = rope.line; let i = Math.min(L.length - 2, Math.floor(d / rope.long * (L.length - 1))); while (i > 0 && L[i].s > d) i--; while (i < L.length - 2 && L[i + 1].s < d) i++; const a = L[i], b = L[i + 1], t = (d - a.s) / (b.s - a.s); at.x = a.x + (b.x - a.x) * t + side[0] * APART * e; at.z = a.z + (b.z - a.z) * t + side[1] * APART * e; at.y = a.y + (b.y - a.y) * t + 0.2; at.yaw = yaw + (e < 0 ? 0 : Math.PI); return at;
  }

  // ---- the place on top
  const { x: X, z: Z, r: R } = top, H = track.heightAt(X, Z);
  piece((s) => {
    s.place(X, H, Z - R - 1.2, Math.PI, (t) => { // +z out to the view
      for (let k = 0; k < 37; k++) t.box(-9 + k * 0.49, -0.12, 0, -8.55 + k * 0.49, 0.06, 10.5, BOARD.map((v) => v * (0.75 + ((k * 0.37) % 0.45))), WOOD); for (const x of [-8.6, -3, 3, 8.6]) for (const z of [0.6, 5.2, 10]) { t.tube([[x, -14, z], [x, -0.1, z]], 0.2, BEAM, 9, WOOD); } for (const z of [0.6, 5.2, 10]) t.box(-9, -0.45, z - 0.13, 9.1, -0.12, z + 0.13, BEAM, WOOD); for (const e of [-1, 1]) t.beam([e * 8.6, -9, 5.2], [e * 8.6, -0.5, 10], 0.16, 0.16, BEAM, WOOD);
      const rail = (a, b) => { const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 1.9)); for (let i = 0; i <= n; i++) { const x = a[0] + (b[0] - a[0]) * i / n, z = a[1] + (b[1] - a[1]) * i / n; t.box(x - 0.06, -0.1, z - 0.06, x + 0.06, 1.1, z + 0.06, BEAM, WOOD); } for (const y of [0.35, 0.7, 1.1]) t.beam([a[0], y, a[1]], [b[0], y, b[1]], 0.07, y > 1 ? 0.09 : 0.05, BOARD, WOOD); }; rail([-9, 10.4], [9, 10.4]); rail([-9, 0.3], [-9, 10.4]); rail([9, 0.3], [9, 10.4]);
      for (const x of [-6.4, 0, 6.4]) { t.tube([[x, 0, 9.4], [x, 1.15, 9.4]], [0.14, 0.09], IRON, 10, METAL); t.tube([[x, 1.3, 9.0], [x, 1.42, 9.75]], [0.13, 0.17], [0.08, 0.2, 0.3], 12, PAINT); t.box(x - 0.17, 1.12, 9.2, x + 0.17, 1.42, 9.5, [0.08, 0.2, 0.3], PAINT); }
      t.box(-4.6, 0.02, 1.4, -4.5, 1.7, 1.5, BEAM, WOOD); t.box(-2.4, 0.02, 1.4, -2.3, 1.7, 1.5, BEAM, WOOD); t.box(-4.8, 0.8, 1.3, -2.1, 1.75, 1.36, BOARD, WOOD); for (let k = 0; k < 7; k++) t.quad([-4.6 + k * 0.33, 0.95, 1.38], [-4.27 + k * 0.33, 0.95, 1.38], [-4.27 + k * 0.33, 1.15 + 0.35 * Math.sin((k + 1) * 0.42), 1.38], [-4.6 + k * 0.33, 1.15 + 0.35 * Math.sin(k * 0.42), 1.38], [0.12, 0.26, 0.2], PAINT);
      // A bell in a frame: who rings it, comes back.
      for (const e of [-1, 1]) t.box(4 + e * 0.75 - 0.08, 0, 3.92, 4 + e * 0.75 + 0.08, 2.5, 4.08, BEAM, WOOD); t.box(2.95, 2.4, 3.88, 5.05, 2.6, 4.12, BEAM, WOOD); t.tube([[4, 2.35, 4], [4, 2.2, 4], [4, 1.95, 4], [4, 1.75, 4], [4, 1.68, 4]], [0.04, 0.17, 0.22, 0.27, 0.32], [0.45, 0.29, 0.08], 14, METAL); t.tube([[4, 1.8, 4], [4, 1.1, 4]], 0.018, [0.5, 0.42, 0.25], 5, PAINT);
      bench(t, -6, 5, 0); bench(t, 6.4, 5, 0); bench(t, -1.6, 5.6, 0); who(t, -6.4, 8.6, 0, 0, 0.9, 0.08); who(t, -5.2, 9, 0.3, 3, 0.2, 0.08); who(t, 1.6, 9.3, -0.2, 1, 0.95, 0.08); who(t, 2.3, 9.2, 0.2, 5, 0.3, 0.08); who(t, 3.2, 4.4, 1.6, 2, 0.9, 0.08); who(t, 7.2, 8.4, 0.1, 4, 0.5, 0.08); who(t, -3.4, 2.2, Math.PI, 2, 0.4, 0.08);
      for (const e of [-1, 1]) { t.box(e * 8.8 - 0.1, 0, 0.2, e * 8.8 + 0.1, 2.3, 0.4, BEAM, WOOD); t.box(e * 8.8 - 0.14, 1.9, 0.16, e * 8.8 + 0.14, 2.25, 0.44, WARM, GLOW); }
    });
    // The kiosk behind the parked cars, flags, the pillar that marks the top.
    s.place(X - 4, H, Z + R + 9.5, Math.PI, (t) => { t.box(-5.6, -9, -4.2, 5.6, -0.02, 8, GREY.map((v) => v * 0.9), STONE); hut(t); for (const x of [-4.2, 4.6]) { t.tube([[x, 0, 6.4], [x, 0.72, 6.4]], 0.05, IRON, 7, METAL); t.tube([[x, 0.72, 6.4], [x, 0.77, 6.4]], 0.55, BOARD, 14, WOOD); t.tube([[x, 0.77, 6.4], [x, 2.35, 6.4]], 0.025, BEAM, 6, WOOD); t.tube([[x, 2.1, 6.4], [x, 2.6, 6.4]], [1.35, 0.03], RED, 8, PLASTER); t.tube([[x, 2.6, 6.4], [x, 2.1, 6.4]], [0.03, 1.35], RED, 8, PLASTER); who(t, x + 0.95, 6.5, -1.6, 1, 0.6); who(t, x - 0.9, 6.2, 1.5, 3, 0.7); } who(t, -1.2, 4.4, Math.PI, 0, 0.8); });
    for (const [a, k] of [[28, 0], [34, 1], [146, 2], [152, 3]]) { const c = Math.cos(a / 57.3), n = Math.sin(a / 57.3); s.place(X + c * (R + 2.4), H, Z + n * (R + 2.4), 0.5, (t) => { t.tube([[0, -5, 0], [0, 7.2, 0]], [0.07, 0.045], WHITE, 8, PAINT); const f = COATS[k]; for (let i = 0; i < 6; i++) { const w = (j) => 0.16 * Math.sin(j * 1.3 + k), a0 = [i * 0.36, 7 - i * 0.03, w(i)], b0 = [i * 0.36 + 0.36, 7 - i * 0.03 - 0.03, w(i + 1)]; t.quad([a0[0], a0[1] - 1.1, a0[2]], [b0[0], b0[1] - 1.1, b0[2]], b0, a0, f, PLASTER); t.quad([b0[0], b0[1] - 1.1, b0[2]], [a0[0], a0[1] - 1.1, a0[2]], a0, b0, f, PLASTER); } }); }
    s.place(X + 19.5, H, Z - R + 1.2 - 5.6, 0.2, (t) => { t.box(-1.2, -6, -1.2, 1.2, 0.25, 1.2, GREY, STONE); t.box(-0.32, 0.2, -0.24, 0.32, 3.2, 0.24, BEAM, WOOD); for (let y = 0.8; y < 2.8; y += 0.5) t.box(-0.13, y, 0.24, 0.13, y + 0.32, 0.25, [0.62, 0.58, 0.46], PAINT); cairn(t, 77, 0.8); });
    for (const o of placeCars(track)) if (o.people) s.place(o.x, o.y, o.z, o.yaw, (t) => { who(t, 1.6, 1.4, -1.3, o.people, 0.3); if (o.people > 2) who(t, 1.7, 0.2, -1.9, o.people + 1, 0.7); });
  }, X, Z, 900);
  lamp(X - 8.8, H + 2.1, Z - R - 1.5, 0.7); lamp(X + 8.8, H + 2.1, Z - R - 1.5, 0.7); lamp(X - 3.6, H + 2.4, Z + R + 5.9, 0.9); for (const p of [low, up]) lamp(p.x, p.y + 1.2, p.z, 1.0);

  // ---- paragliders ride the wind that rises along the slope
  const wings = [[[0.62, 0.1, 0.04], [0.75, 0.42, 0.04]], [[0.05, 0.24, 0.5], [0.72, 0.72, 0.7]], [[0.1, 0.4, 0.16], [0.75, 0.62, 0.06]]].map(([a, b], n) => {
    const s = new Steel(), N = 18, at = (i, z, y = 0) => { const t = (i / N * 2 - 1) * 1.05; return [Math.sin(t) * 4.6, Math.cos(t) * 4.6 + 3 + y, z * Math.cos(t * 0.75)]; };
    for (let i = 0; i < N; i++) { const c = i % 6 < 2 ? b : a; s.quad(at(i, 1.1, 0.12), at(i + 1, 1.1, 0.12), at(i + 1, -1.3, 0), at(i, -1.3, 0), c, PLASTER); s.quad(at(i + 1, 1.1, -0.12), at(i, 1.1, -0.12), at(i, -1.3, -0.03), at(i + 1, -1.3, -0.03), c, PLASTER); s.quad(at(i, 1.1, -0.12), at(i + 1, 1.1, -0.12), at(i + 1, 1.1, 0.12), at(i, 1.1, 0.12), DARK, PLASTER); }
    for (let i = 1; i < N; i += 2) for (const z of [0.7, -0.6]) s.tube([at(i, z, -0.05), [Math.sign(i - N / 2) * 0.22, 0.9, 0]], 0.012, [0.4, 0.4, 0.42], 3, PAINT); s.tube([[0, 0.2, -0.25], [0, 0.55, -0.3], [0, 0.95, -0.12]], [0.24, 0.24, 0.13], COATS[n], 9, PLASTER); s.tube([[0, 0.98, -0.1], [0, 1.1, -0.08], [0, 1.24, -0.08]], [0.09, 0.14, 0.04], WHITE, 9, PLASTER); for (const e of [-1, 1]) { s.tube([[e * 0.12, 0.2, -0.2], [e * 0.13, 0.24, 0.35], [e * 0.13, -0.15, 0.62]], [0.1, 0.075, 0.05], DARK, 7, PLASTER); s.tube([[e * 0.2, 0.8, -0.12], [e * 0.34, 1.25, 0.02]], 0.05, COATS[n], 6, PLASTER); } return moving(keep(geometryOf(s)), 2);
  }), flyers = [[360, 2615, 505, 95, 31], [610, 2590, 492, 80, 37], [180, 2590, 480, 70, 28], [470, 2560, 470, 120, 43], [720, 2560, 515, 90, 34], [40, 2640, 520, 100, 40]]; let clock = 0; const tilt = new THREE.Quaternion(), Zaxis = new THREE.Vector3(0, 0, 1);
  const parked = placeCars(track).map(({ kind, paint, x, y, z, yaw }) => ({ kind, paint, x, y, z, yaw, dark: true, s: base + top.u, rel: 0 }));
  return {
    parked,
    update(dt, focus) {
      for (const f of fields) f.update(focus); clock = (clock + dt) % 100000; run = (run + SPEED * dt) % loop; const dx = mid.x - focus.x, dz = mid.z - focus.z; cabins.visible = dx * dx + dz * dz < 1500 ** 2;
      if (cabins.visible) { const a = cabins.instanceMatrix.array; for (let i = 0; i < CABINS; i++) { onRope(run + loop * i / CABINS); m4.compose(v3.set(at.x, at.y, at.z), turn.setFromAxisAngle(Y, at.yaw), one).toArray(a, i * 16); } cabins.instanceMatrix.needsUpdate = true; }
      const ex = X - focus.x, ez = Z - focus.z, fly = ex * ex + ez * ez < 1900 ** 2 && day.hour > 8 && day.hour < 18 && !(mood.rain > 0.05); wings.forEach((w, n) => { w.visible = fly; if (!fly) return; for (let i = 0; i < 2; i++) { const [cx, cz, y, r, T] = flyers[n + i * 3], a = clock / T * 6.283 + n * 2, s = Math.sin(a), c = Math.cos(a); m4.compose(v3.set(cx + c * r * 1.7, y + 9 * Math.sin(a * 0.5 + n) + 4 * Math.sin(a * 1.7), cz + s * r * 0.55), turn.setFromAxisAngle(Y, Math.atan2(-s * 1.7, c * 0.55)).multiply(tilt.setFromAxisAngle(Zaxis, 0.3)), one).toArray(w.instanceMatrix.array, i * 16); } w.instanceMatrix.needsUpdate = true; });
    },
    dispose() { for (const f of fields) f.dispose(); cabins.dispose(); for (const w of wings) w.dispose(); },
  };
}
