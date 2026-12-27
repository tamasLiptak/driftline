// Roads and railways that cross high above the expressway (waysPlan.js): girders of steel with a deck of concrete on tall piers,
// lamps on and below them, trucks and cars on the roads, trains with lit windows on the rails.
import * as THREE from 'three';
import { Steel } from '../port/build.js';
import { builtMaterial, FACE } from './surfaces.js';
import { FAR_DEPTH } from './sea.js';
import { wayAt } from './waysPlan.js';
import { seeded } from '../noise.js';
import { reach } from './shore.js';

const STONE = [0.33, 0.33, 0.32], STEEL = [0.3, 0.315, 0.32], DARK = [0.06, 0.065, 0.07], GIRDER = [[0.2, 0.27, 0.27], [0.27, 0.29, 0.31], [0.3, 0.25, 0.2]];
const WINDOW = 6;                // skin of the trains beside FACE
const CAR = { long: 19.4, gap: 0.6, wide: 2.9, high: 3.55, count: 6 }, SPEED = 23, PAUSE = 160, SHOW = 900;
const KIND = ['saloon', 'tall', 'truck', 'hatch', 'van', 'bus', 'saloon', 'truck'];

/** One way as pieces of about 160 m. add(steel, x, z) shows a piece. */
function deck(way, k, ground, inside, add, glows) {
  const P = way.points, half = way.wide / 2, rail = way.kind === 'rail', paint = GIRDER[k % GIRDER.length], deep = rail ? 2.3 : 2.1;
  // Outline from the left parapet around below to the right one, [m left, m up, colour, skin] per side of it.
  const top = rail ? 0.55 : 1.0, OUT = [[half - 0.3, 0, STONE, FACE.stone], [half - 0.3, top, STONE, FACE.stone], [half, top, STONE, FACE.stone], [half + 0.05, -0.3, STONE, FACE.stone], [half * 0.62, -0.62, paint, FACE.plates], [half * 0.56, -deep, paint, FACE.plates], [-half * 0.56, -deep, paint, FACE.plates], [-half * 0.62, -0.62, STONE, FACE.stone], [-half - 0.05, -0.3, STONE, FACE.stone], [-half, top, STONE, FACE.stone], [-half + 0.3, top, STONE, FACE.stone], [-half + 0.3, 0, rail ? [0.2, 0.19, 0.18] : [0.055, 0.055, 0.057], FACE.stone]];
  const at = (p, l, y) => [p.x + p.nx * l, p.y + y, p.z + p.nz * l], q = {}, spot = (s, l, y) => at(wayAt(way, s, q), l, y);
  for (let from = 0; from < P.length - 1; from += 26) {
    const s = new Steel(), to = Math.min(P.length - 1, from + 26), mid = P[(from + to) >> 1];
    for (let i = from; i < to; i++) {
      const a = P[i], b = P[i + 1], long = b.s - a.s;
      let run = 0;
      OUT.forEach(([l, y, c, skin], j) => { const [m, h] = OUT[(j + 1) % OUT.length], w = Math.hypot(m - l, h - y); s.quad(at(a, l, y), at(b, l, y), at(b, m, h), at(a, m, h), c, skin, [a.s, run, a.s + long, run, a.s + long, run + w, a.s, run + w]); run += w; });
      if (i % 2) for (const e of [-1, 1]) { const w = [e * half * 0.6, e * half]; s.beam(at(a, w[0], -deep + 0.3), at(a, w[1], -0.35), 0.16, 0.3, paint, FACE.steel); }
      if (rail) for (const l of [-2.9, -1.83, 1.83, 2.9]) s.beam(at(a, l * 0.92, 0.12), at(b, l * 0.92, 0.12), 0.07, 0.15, [0.2, 0.17, 0.15], FACE.steel);
      else { s.beam(at(a, half - 0.15, 1.35), at(b, half - 0.15, 1.35), 0.07, 0.07, STEEL, FACE.steel); s.beam(at(a, 0.15 - half, 1.35), at(b, 0.15 - half, 1.35), 0.07, 0.07, STEEL, FACE.steel); for (const e of [-1, 1]) s.beam(at(a, e * (half - 0.15), 1), at(a, e * (half - 0.15), 1.35), 0.06, 0.06, STEEL, FACE.steel); }
      // Below it, over the expressway: strips of light on the girder and a pipe beside it.
      s.beam(at(a, half * 0.62 + 0.35, -0.85), at(b, half * 0.62 + 0.35, -0.85), 0.16, 0.16, STEEL, FACE.steel);
      if (a.lateral > -34 && a.lateral < 14) for (const e of [-1, 1]) s.beam(at(a, e * half * 0.3, -deep - 0.06), wayAt(way, a.s + 1.6, q) && at(q, e * half * 0.3, -deep - 0.06), 0.2, 0.08, [2.3, 1.95, 1.4], FACE.glow);
    }
    // Lamps, or the frames that carry the wire.
    for (let i = from; i < to; i++) if (i % (rail ? 6 : 7) === 3) {
      const p = P[i];
      if (rail) { for (const e of [-1, 1]) s.beam(at(p, e * (half - 0.15), 0.4), at(p, e * (half - 0.15), 7.2), 0.2, 0.2, STEEL, FACE.steel); for (const y of [6.5, 7.1]) s.beam(at(p, -half, y), at(p, half, y), 0.12, 0.12, STEEL, FACE.steel); for (const l of [-2.2, 2.2]) s.beam(at(p, l, 5.4), at(p, l, 6.5), 0.06, 0.06, DARK, FACE.steel); }
      else { const e = i % 2 ? 1 : -1; s.tube([at(p, e * (half - 0.15), 0.9), at(p, e * (half - 0.15), 8), at(p, e * (half - 1.9), 8.7)], [0.1, 0.07, 0.05], STEEL, 6, FACE.steel); const [x, y, z] = at(p, e * (half - 2.1), 8.66); s.box(x - 0.35, y - 0.05, z - 0.35, x + 0.35, y + 0.05, z + 0.35, [5, 4, 2.7], FACE.glow); glows.push({ x, y: y - 0.1, z, color: [1.4, 1.12, 0.75], size: 1.25, lamp: true }); }
    }
    if (rail) for (const l of [-2.2, 2.2]) for (let i = from; i < to; i++) s.beam(at(P[i], l, 5.35), at(P[i + 1], l, 5.35), 0.035, 0.035, DARK, FACE.steel);
    add(s, mid.x, mid.z);
  }
  // Piers: every 36 m, and one on each side of the expressway.
  const feet = []; let was = false;
  P.forEach((p, i) => { const now = inside(p); if (now !== was && i) { const b = now ? P[i - 1] : p; feet.push(b.s + (now ? -1.5 : 1.5)); } was = now; });
  for (let s = 20; s < way.length; s += 36) if (feet.every((f) => Math.abs(f - s) > 15) && !inside(wayAt(way, s, q)) && !inside(wayAt(way, s - 5, {})) && !inside(wayAt(way, s + 5, {}))) feet.push(s);
  for (const f of feet) {
    const p = wayAt(way, f, {}), s = new Steel(); if (inside(p)) continue;
    s.place(p.x, 0, p.z, Math.atan2(p.tx, p.tz), (t) => {
      const y = p.y - deep; t.box(-1.35, ground, -1.05, 1.35, y - 2.1, 1.05, STONE, FACE.stone);
      const w = half * 0.8; for (const z of [-1.05, 1.05]) { const c = [[-1.35, y - 2.1, z], [1.35, y - 2.1, z], [w, y - 0.9, z], [-w, y - 0.9, z]], u = [[-w, y - 0.9, z], [w, y - 0.9, z], [w, y - 0.12, z], [-w, y - 0.12, z]]; for (const k2 of [c, u]) t.quad(...(z > 0 ? k2 : [k2[1], k2[0], k2[3], k2[2]]), STONE, FACE.stone); }
      for (const e of [-1, 1]) { const c = [[e * 1.35, y - 2.1, -1.05 * e], [e * 1.35, y - 2.1, 1.05 * e], [e * w, y - 0.9, 1.05 * e], [e * w, y - 0.9, -1.05 * e]]; t.quad(c[1], c[0], c[3], c[2], STONE, FACE.stone); t.box(e * w - 0.01, y - 0.9, -1.05, e * w + 0.01, y - 0.12, 1.05, STONE, FACE.stone); }
      t.quad([-w, y - 0.12, 1.05], [w, y - 0.12, 1.05], [w, y - 0.12, -1.05], [-w, y - 0.12, -1.05], STONE, FACE.stone); for (const e of [-1, 1]) t.box(e * half * 0.45 - 0.4, y - 0.12, -0.5, e * half * 0.45 + 0.4, y, 0.5, DARK, FACE.steel); t.tube([[1.5, ground, 0.6], [1.5, y - 1, 0.6]], 0.11, STEEL, 6, FACE.steel);
    });
    add(s, p.x, p.z);
  }
}

/** A car of the train, middle at 0, along z; front: with a cab at +z. */
function carriage() {
  const s = new Steel(), w = CAR.wide / 2, l = CAR.long / 2, y0 = 0.95, y1 = y0 + 2.75, body = [0.5, 0.51, 0.52];
  for (const e of [-1, 1]) {
    const x = e * w, side = (a, b, c, skin, uv) => { const q = e > 0 ? [[x, a, l], [x, a, -l], [x, b, -l], [x, b, l]] : [[x, a, -l], [x, a, l], [x, b, l], [x, b, -l]]; s.quad(...q, c, skin, uv); };
    side(y0, y1, body, WINDOW, [0, 0, CAR.long, 0, CAR.long, 2.75, 0, 2.75]);
    const r = [[w, y1], [w - 0.12, y1 + 0.3], [w - 0.6, y1 + 0.5], [0, y1 + 0.56]]; for (let i = 0; i < 3; i++) { const [a, b] = r[i], [c, d] = r[i + 1], q = [[e * a, b, e * l], [e * a, b, -e * l], [e * c, d, -e * l], [e * c, d, e * l]]; s.quad(...q, [0.3, 0.31, 0.32], FACE.plain); }
    for (const z of [-l + 2.6, -l + 4.7, l - 4.7, l - 2.6]) s.tube([[e * 0.55, 0.43, z], [e * 0.78, 0.43, z]], 0.43, DARK, 12, FACE.plain);
    s.box(e > 0 ? 0.4 : -1.3, 0.35, -4.5, e > 0 ? 1.3 : -0.4, 0.95, 4.5, [0.1, 0.1, 0.105], FACE.plain);
    s.quad(...(e > 0 ? [[-w, y0, l], [w, y0, l], [w, y1 + 0.3, l], [-w, y1 + 0.3, l]] : [[w, y0, -l], [-w, y0, -l], [-w, y1 + 0.3, -l], [w, y1 + 0.3, -l]]), [0.14, 0.15, 0.16], FACE.plain);
  }
  for (const z of [-4.6, 4.6]) s.box(-0.95, y1 + 0.5, z - 1.7, 0.95, y1 + 0.86, z + 1.7, [0.36, 0.37, 0.38], FACE.ribs);
  for (const e of [-0.95, 0.95]) for (const z of [-l - 0.02, l + 0.02]) s.box(e - 0.16, 1.15, z - 0.02, e + 0.16, 1.33, z + 0.02, z > 0 ? [6, 5.6, 4.6] : [2.6, 0.08, 0.05], FACE.glow);
  return s.geometry();
}

/**
 * @param {THREE.Group} group @param {object[]} ways waysPlan() @param {{ map, noise, lit: boolean, ground: number }} o
 * @returns {{ root, glows: object[], cars: object[], update(dt, focus), dispose() }} cars: for the traffic view, the ones in sight
 */
export function createWays(group, ways, { map, noise, on, ground }) {
  const root = new THREE.Group(), trash = [], keep = (x) => { trash.push(x); return x; }, glows = [], pieces = [];
  root.name = 'ways'; group.add(root);
  const mat = keep(builtMaterial({ map, noise, on, key: '-ways', far: FAR_DEPTH.land,
    // Lamps of the expressway shine up under the decks.
    light: 'irradiance += uOn * vec3(1.0, 0.72, 0.42) * max(0.0, -sWorldN.y) * 0.55;' }));
  const inside = (p) => p.lateral === undefined ? false : p.lateral > -35 && p.lateral < 14.5;
  const add = (s, x, z) => { if (!s.idx.length) return; const g = keep(s.geometry()), mesh = new THREE.Mesh(g, mat); mesh.name = 'way'; mesh.castShadow = mesh.receiveShadow = true; mesh.renderOrder = -2; root.add(mesh); pieces.push({ mesh, x, z }); };
  ways.forEach((w, k) => deck(w, k, ground, inside, add, glows));

  // ---- trains
  const rails = ways.filter((w) => w.kind === 'rail'), tour = CAR.count * (CAR.long + CAR.gap), carGeometry = keep(carriage()), trains = [];
  const skin = keep(builtMaterial({ map: null, noise, on, key: '-train', uniforms: {},
    more: `if (skin == 6) {
      // Along: doors every 4.8 m, windows between them; stripes in copper and dark green; people stand in the light.
      vec2 m = vM; float door = abs(fract((m.x - 0.05) / 4.85) - 0.5) * 4.85, way = 2.42 - door, glass = step(1.0, m.y) * step(m.y, 1.95) * step(0.12, abs(way - 0.95)) * step(0.1, way) * step(0.6, m.x) * step(m.x, 18.8);
      float crowd = step(texture2D(uNoise, vec2(m.x * 0.11, 0.37)).g * 1.5 + 0.55, m.y); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.13, 0.05), step(0.5, m.y) * step(m.y, 0.8)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.03, 0.09, 0.08), step(2.2, m.y) * step(m.y, 2.42));
      diffuseColor.rgb *= 1.0 - 0.5 * (1.0 - smoothstep(0.0, 0.03, abs(way - 0.02))); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.02, 0.025, 0.03), glass); shine = glass * vec3(1.0, 0.93, 0.8) * (0.06 + uOn * 1.15) * (0.25 + 0.75 * crowd);
    }` }));
  const cars = new THREE.InstancedMesh(carGeometry, skin, Math.max(1, rails.length * 2 * CAR.count)); cars.frustumCulled = false; cars.castShadow = true; cars.renderOrder = -2; cars.count = 0; root.add(cars); trash.push(cars);
  rails.forEach((w, i) => { for (const dir of [1, -1]) trains.push({ w, dir, s: (i * 0.37 + (dir > 0 ? 0.1 : 0.6)) * (w.length + tour + PAUSE) }); });

  // ---- vehicles on the roads
  const rnd = seeded(909), all = [], shown = [], at = {}, a = {}, b = {}, m4 = new THREE.Matrix4(), X = new THREE.Vector3(), Yy = new THREE.Vector3(), Z = new THREE.Vector3();
  for (const w of ways) if (w.kind === 'road') { const lanes = w.wide > 8 ? [1, -1] : [1]; for (const dir of lanes) for (let s = rnd() * 30; s < w.length; s += 26 + rnd() * 70) all.push({ w, dir, run: s, kind: KIND[Math.floor(rnd() * KIND.length)], paint: rnd(), s: w.d, x: 0, y: 0, z: 0, yaw: 0, vel: { x: 0, z: 0 } }); }

  return {
    root, glows, cars: shown,
    update(dt, focus) {
      const far = reach(SHOW, focus.y) ** 2; for (const o of pieces) { const dx = o.x - focus.x, dz = o.z - focus.z; o.mesh.visible = dx * dx + dz * dz < far; }
      shown.length = 0;
      for (const o of all) {
        o.run += o.dir * 17 * dt; if (o.run > o.w.length) o.run -= o.w.length; else if (o.run < 0) o.run += o.w.length;
        const p = wayAt(o.w, o.run, at), dx = p.x - focus.x, dz = p.z - focus.z; if (dx * dx + dz * dz > 420 * 420) continue;
        const l = -o.dir * (o.w.wide > 8 ? o.w.wide / 4 - 0.1 : 0); o.x = p.x + p.nx * l; o.z = p.z + p.nz * l; o.y = p.y + 0.02; o.yaw = Math.atan2(p.tx * o.dir, p.tz * o.dir); shown.push(o);
      }
      let n = 0;
      for (const t of trains) {
        const loop = t.w.length + tour + PAUSE; t.s = (t.s + SPEED * dt) % loop;
        const first = t.w.points[t.w.points.length >> 1], dx = first.x - focus.x, dz = first.z - focus.z; if (dx * dx + dz * dz > SHOW * SHOW) continue;
        for (let i = 0; i < CAR.count; i++) {
          const s = t.s - i * (CAR.long + CAR.gap) - CAR.long / 2; if (s < CAR.long / 2 || s > t.w.length - CAR.long / 2) continue;
          const e = t.dir > 0 ? 1 : -1, c = e > 0 ? s : t.w.length - s; wayAt(t.w, c + e * 7, a); wayAt(t.w, c - e * 7, b); const l = -e * 2.2, px = (q) => q.x + q.nx * l, pz = (q) => q.z + q.nz * l;
          Z.set(px(a) - px(b), a.y - b.y, pz(a) - pz(b)).normalize(); X.set(Z.z, 0, -Z.x).normalize(); Yy.crossVectors(Z, X); m4.makeBasis(X, Yy, Z).setPosition((px(a) + px(b)) / 2, (a.y + b.y) / 2 + 0.2, (pz(a) + pz(b)) / 2); cars.setMatrixAt(n++, m4);
        }
      }
      cars.count = n; cars.visible = n > 0; if (n) cars.instanceMatrix.needsUpdate = true;
    },
    dispose() { root.removeFromParent(); for (const t of trash) t.dispose(); },
  };
}
