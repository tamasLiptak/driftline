// Tree shapes of the pass. A tree is grown as a skeleton (trunk, limbs, branches) with twigs on it; a twig is one leaf
// card from the foliage atlas (photos.js), anchored on its branch. Every shape comes in four details, the coarser ones
// keep fewer, larger cards. Local axes: y up, -z toward the road: there nothing hangs lower than ROAD_CLEAR.
// Pure geometry, no WebGL: tests run it in Node.
import * as THREE from 'three';
import { seeded } from './noise.js';
import { CONIFERS, foliageCell } from './photos.js';

export const SPECIES = ['cedar', 'broadleaf', 'maple', 'cherry', 'bamboo', 'fir', 'pine'];
/** Shapes per species; `overhang` ones lean over the road; `free` ones have branches down to the ground all around and must stand clear of it (coast.js). */
export const SHAPES = {
  cedar: [{}, {}, {}],
  broadleaf: [{}, {}, { overhang: true }],
  maple: [{}, {}, { overhang: true }],
  cherry: [{}, {}, { overhang: true }, { overhang: true }],
  bamboo: [{}, {}, {}],
  fir: [{ tall: 1, wide: 1, free: true }, { tall: 1.18, wide: 0.78, free: true }, { tall: 0.82, wide: 1.05, free: true }],
  pine: [{ free: true }, { free: true }],
};
/** Finest first; most triangles a shape may have. */
export const DETAILS = ['near', 'mid', 'far', 'dot'];
export const TRIANGLES = { near: 2600, mid: 900, far: 160, dot: 44 };
/** Lowest height over the road, m at scale 1 (the smallest tree has scale 0.85: 4.5 m). */
const ROAD_CLEAR = 5.35;

const TAU = Math.PI * 2, GOLD = 2.399963;
const len = (a) => Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
const unit = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const lerp = (a, b, t) => a + (b - a) * t;
const step01 = (t) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };

/**
 * One branch: a bent line that thins out. `lift` bends it up (+) or down (-) along its way, `bow` sideways.
 * @returns {{ pts: number[][], r: number[], level: number }}
 */
function branch(from, dir, length, r0, r1, level, n, { lift = 0, bow = 0, free = false, rnd } = {}) {
  const pts = [from], r = [r0], side = unit(cross(dir, [0, 1, 0.01]));
  let d = unit(dir), p = from;
  for (let i = 1; i <= n; i++) {
    d = unit(add(add(d, [0, 1, 0], lift / n), side, bow / n + (rnd() - 0.5) * 0.16));
    p = add(p, d, length / n);
    // Toward the road a limb climbs first, then reaches out.
    if (p[2] < -0.3 && !free) p = [p[0], Math.max(p[1], ROAD_CLEAR * step01((-p[2] - 0.3) / 0.8) + 0.12), p[2]];
    pts.push(p);
    r.push(lerp(r0, r1, i / n));
  }
  return { pts, r, level };
}
/** Point and direction at t (0..1) of a branch. */
function along(b, t) {
  const f = Math.min(b.pts.length - 1.001, t * (b.pts.length - 1)), i = Math.floor(f), a = b.pts[i], c = b.pts[i + 1];
  return { p: add(a, add(c, a, -1), f - i), d: unit(add(c, a, -1)), r: lerp(b.r[i], b.r[i + 1], f - i) };
}

/** Twigs along a branch: they fan out to both sides and at the tip run on with it. */
function dress(twigs, b, count, size, rnd, { from = 0.25, spread = 0.9, droop = 0 } = {}) {
  for (let i = 0; i < count; i++) {
    const t = i === count - 1 ? 1 : lerp(from, 1, (i + rnd() * 0.8) / count), { p, d } = along(b, Math.min(0.999, t));
    const side = unit(cross(d, [0.01, 1, 0])), up = cross(side, d), a = i === count - 1 ? 0 : (i % 2 ? 1 : -1) * (0.5 + rnd() * 0.5) * spread;
    let q = add(add(d, side, Math.tan(Math.min(1.25, Math.abs(a))) * Math.sign(a)), up, (rnd() - 0.45) * 0.9);
    q = unit(q); q = unit([q[0], q[1] - droop, q[2]]);
    twigs.push({ p, d: q, size: size * (0.8 + rnd() * 0.4), roll: rnd() * TAU });
  }
}

/** Broad crown on forked limbs. */
function crown(rnd, o) {
  const branches = [], twigs = [], lean = o.overhang ? 0.2 : 0.06;
  const trunk = branch([0, -0.3, 0], [(rnd() - 0.5) * 0.12, 1, -lean], o.fork + 0.3, o.r, o.r * 0.72, 0, 5, { bow: (rnd() - 0.5) * 0.25, rnd });
  branches.push(trunk);
  const top = trunk.pts.at(-1), turn = rnd() * TAU;
  for (let i = 0; i < o.limbs; i++) {
    // Overhanging trees send most limbs toward the road (-z).
    const a = o.overhang ? -Math.PI / 2 + ((i + 0.5) / o.limbs - 0.5) * (i % 4 === 3 ? 5.6 : 3) + (rnd() - 0.5) * 0.3 : turn + (i / o.limbs) * TAU + (rnd() - 0.5) * 0.5;
    const steep = i === o.limbs - 1 && !o.flat ? 2.2 : o.steep * (0.8 + rnd() * 0.45);
    const road = Math.max(0, -Math.sin(a)), l = o.reach * (0.82 + rnd() * 0.36) * (o.overhang ? 0.8 + 0.75 * road : 1);
    const limb = branch(along(trunk, 0.86 + rnd() * 0.13).p, [Math.cos(a), steep + (o.overhang ? 0.35 * road : 0), Math.sin(a)], l, o.r * 0.55, o.r * 0.13, 1, 6, { lift: o.lift, bow: (rnd() - 0.5) * 0.7, rnd });
    branches.push(limb);
    for (let k = 0; k < o.subs; k++) {
      const t = lerp(0.32, 0.96, (k + rnd() * 0.6) / o.subs), at = along(limb, t), s = k % 2 ? 1 : -1;
      const side = unit(cross(at.d, [0.01, 1, 0])), dir = add(add(at.d, side, s * (0.7 + rnd() * 0.5)), [0, 1, 0], (rnd() - 0.3) * (o.flat ? 0.35 : 0.9));
      const sub = branch(at.p, dir, l * 0.44 * (1.15 - 0.45 * t) * (0.8 + rnd() * 0.4), at.r * 0.6, 0.012, 2, 3, { lift: o.lift * 0.6, bow: (rnd() - 0.5) * 0.6, rnd });
      branches.push(sub);
      dress(twigs, sub, o.twigs, o.size, rnd, { droop: o.droop });
    }
    dress(twigs, limb, 4, o.size, rnd, { from: 0.6, droop: o.droop });
  }
  return { branches, twigs, cell: o.cell, flex: o.flex, top };
}

const RECIPES = {
  cedar(rnd) {
    const H = 15 + rnd() * 3.5, branches = [], twigs = [];
    const trunk = branch([0, -0.3, 0], [(rnd() - 0.5) * 0.03, 1, (rnd() - 0.5) * 0.03], H, 0.27, 0.03, 0, 9, { rnd: () => 0.5 + (rnd() - 0.5) * 0.12 });
    branches.push(trunk);
    const N = 50, first = 0.3 + rnd() * 0.06;
    for (let i = 0; i < N; i++) {
      const t = lerp(first, 0.985, (i / N) ** 0.92), at = along(trunk, t), k = (1 - t) / (1 - first), a = i * GOLD + rnd() * 0.5;
      const l = (0.35 + 2.3 * k ** 0.75) * (0.75 + rnd() * 0.45);
      const b = branch(at.p, [Math.cos(a), lerp(0.55, -0.22, k), Math.sin(a)], l, 0.012 + 0.03 * k, 0.008, 1, 3, { lift: 0.32 * k, rnd });
      branches.push(b);
      dress(twigs, b, 3 + Math.round(l * 2.6), 0.95 + 0.3 * k, rnd, { from: 0.18, spread: 0.8, droop: 0.28 * k });
    }
    // Dead stubs under the crown.
    for (let i = 0; i < 6; i++) { const a = rnd() * TAU, at = along(trunk, 0.12 + rnd() * (first - 0.12)); if (Math.sin(a) > -0.3) branches.push(branch(at.p, [Math.cos(a), -0.1, Math.sin(a)], 0.4 + rnd() * 0.7, 0.022, 0.006, 1, 2, { rnd })); }
    return { branches, twigs, cell: 'cedar', flex: 0.4 };
  },
  fir(rnd, o) {
    const H = (15 + rnd() * 3) * o.tall, branches = [], twigs = [], trunk = branch([0, -0.3, 0], [(rnd() - 0.5) * 0.02, 1, (rnd() - 0.5) * 0.02], H, 0.25, 0.02, 0, 9, { rnd: () => 0.5 + (rnd() - 0.5) * 0.08 }); branches.push(trunk);
    const N = 62, first = 0.07 + rnd() * 0.05;
    for (let i = 0; i < N; i++) {
      const t = lerp(first, 0.99, (i / N) ** 0.86), at = along(trunk, t), k = (1 - t) / (1 - first), a = i * GOLD + rnd() * 0.5, l = o.wide * (0.28 + 2.75 * k ** 0.82) * (0.72 + rnd() * 0.42);
      // Up at the top, level in the middle, hanging at the bottom, the tips always a little upward.
      const b = branch(at.p, [Math.cos(a), lerp(0.75, -0.42, k ** 0.7), Math.sin(a)], l, 0.01 + 0.026 * k, 0.006, 2, 3, { lift: 0.42 * k, free: true, rnd }); branches.push(b);
      const n = 2 + Math.round(l * 4); for (let j = 0; j < n; j++) { const u = j === n - 1 ? 1 : lerp(0.12, 1, (j + rnd() * 0.7) / n), { p, d } = along(b, Math.min(0.999, u)), side = unit(cross(d, [0.01, 1, 0])), s = j === n - 1 ? 0 : (j % 2 ? 1 : -1) * (0.45 + rnd() * 0.5); const q = unit(add(add(d, side, s), [0, -1, 0], 0.15 + 0.75 * k * rnd()));
        twigs.push({ p, d: q, size: (0.72 + 0.72 * k) * (0.85 + rnd() * 0.4), roll: rnd() * TAU, flat: (rnd() - 0.5) * 2.5 }); }
    }
    twigs.push({ p: add(trunk.pts.at(-1), [0, -0.55, 0]), d: [0, 1, 0], size: 0.95, roll: 0, flat: 0 }, { p: add(trunk.pts.at(-1), [0, -0.6, 0]), d: [0.05, 1, 0], size: 0.9, roll: 1.6, flat: 1.5 });
    return { branches, twigs, cell: 'fir', other: 'firB', flex: 0.3 };
  },
  /** Of the edge of the forest: a crooked trunk, few strong limbs with clouds of needles at their ends. */
  pine(rnd) {
    const H = 9.5 + rnd() * 2.5, a0 = rnd() * TAU, branches = [], twigs = [], trunk = branch([0, -0.3, 0], [Math.cos(a0) * 0.12, 1, Math.sin(a0) * 0.12], H, 0.24, 0.05, 0, 9, { bow: 0.35, lift: 0.4, free: true, rnd }); branches.push(trunk);
    for (let i = 0; i < 17; i++) {
      const t = lerp(0.34, 0.99, (i / 17) ** 0.9), at = along(trunk, t), k = (1 - t) / 0.66, a = i * GOLD + rnd() * 0.8, l = (0.7 + 2.1 * Math.sin(Math.min(1, k * 1.25 + 0.15) * 2.2)) * (0.6 + rnd() * 0.6);
      const b = branch(at.p, [Math.cos(a), 0.15 + 0.5 * (1 - k) - 0.25 * k, Math.sin(a)], l, 0.03 + 0.03 * k, 0.012, 1, 4, { lift: 0.5, bow: (rnd() - 0.5) * 0.8, free: true, rnd }); branches.push(b);
      const n = 12 + Math.round(l * 7); for (let j = 0; j < n; j++) { const u = 1 - 0.75 * rnd() ** 1.6, { p } = along(b, Math.min(0.999, u)), q = rnd() * TAU, w = rnd(); twigs.push({ p: add(p, [Math.cos(q) * 0.3 * w, 0.1 * w, Math.sin(q) * 0.3 * w]), d: unit([Math.cos(q), 0.15 + rnd() * 1.1, Math.sin(q)]), size: 0.6 + 0.35 * rnd(), roll: rnd() * TAU }); }
    }
    return { branches, twigs, cell: 'pine', flex: 0.35 };
  },
  broadleaf: (rnd, o) => crown(rnd, { ...o, cell: 'broadleaf', fork: 3.1 + rnd() * 0.6, r: 0.24, limbs: o.overhang ? 7 : 6, steep: 1.1, reach: 4.1, lift: 0.25, subs: 5, twigs: 9, size: 1.25, droop: 0.1, flex: 0.45 }),
  maple: (rnd, o) => crown(rnd, { ...o, cell: 'maple', fork: 2.5 + rnd() * 0.5, r: 0.17, limbs: 7, steep: 0.75, reach: 3.9, lift: -0.1, subs: 5, twigs: 8, size: 1.12, droop: 0.05, flex: 0.45, flat: true }),
  cherry: (rnd, o) => crown(rnd, { ...o, cell: 'cherry', fork: 2.5 + rnd() * 0.5, r: 0.3, limbs: o.overhang ? 7 : 6, steep: 1.05, reach: 4.9, lift: -0.55, subs: 5, twigs: 9, size: 1.2, droop: 0.2, flex: 0.35 }),
  bamboo(rnd) {
    const branches = [], twigs = [];
    // The sixth is dead: dry, thin on leaves, leaning on the others.
    for (let c = 0; c < 7; c++) {
      const dead = c === 5, a = c * GOLD + rnd(), d = 0.25 + 0.75 * Math.sqrt((c + 0.3) / 7), H = 9.5 + rnd() * 4, b = rnd() * TAU, w = (0.1 + rnd() * 0.16) * (dead ? 1.15 : 1), thick = 0.8 + rnd() * 0.4;
      const x = Math.cos(a) * d, z = Math.sin(a) * d * 0.9, pts = [], r = [], n = 9;
      for (let i = 0; i <= n; i++) { const t = i / n, bend = w * H * t ** 2.6; pts.push([x + Math.cos(b) * bend, -0.2 + H * t * (1 - 0.05 * t * t), z + Math.sin(b) * bend]); r.push(lerp(0.052, 0.012, t) * thick); }
      const culm = { pts, r, level: 0, cane: dead ? 7 : Math.floor(rnd() * 6.99), joint: rnd() * 3 };
      branches.push(culm);
      const N = dead ? 9 : 44;
      for (let i = 0; i < N; i++) {
        // Thin at the bottom of the crown, close at the top.
        const t = lerp(0.3, 1, ((i + rnd() * 0.7) / N) ** 0.72), at = along(culm, Math.min(0.999, t)), q = i * GOLD + rnd();
        twigs.push({ p: at.p, d: unit([Math.cos(q), lerp(0.8, 0.15, rnd()), Math.sin(q)]), size: lerp(1.45, 0.8, t) * (0.75 + rnd() * 0.5), roll: rnd() * TAU });
      }
    }
    return { branches, twigs, cell: 'bamboo', flex: 1 };
  },
};

/** Grow the skeleton; twigs that would hang too low over the road are left out. */
function skeleton(species, shape) {
  const rnd = seeded(4000 + SPECIES.indexOf(species) * 97 + shape * 13), t = RECIPES[species](rnd, SHAPES[species][shape]);
  const low = (p, s) => !SHAPES[species][shape].free && p[2] - s < -1.2 && p[1] - s * 0.62 < ROAD_CLEAR;
  t.twigs = t.twigs.filter((w) => !low(w.p, w.size * 0.62) && !low(add(w.p, w.d, w.size), w.size * 0.62));
  // An even mix of the whole crown at the front, so that a coarser detail simply takes the first ones.
  for (let i = t.twigs.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [t.twigs[i], t.twigs[j]] = [t.twigs[j], t.twigs[i]]; }
  t.free = !!SHAPES[species][shape].free;
  t.height = Math.max(...t.twigs.map((w) => w.p[1]));
  t.crownFrom = Math.min(...t.twigs.map((w) => w.p[1]));
  t.centre = t.twigs.reduce((c, w) => add(c, w.p, 1 / t.twigs.length), [0, 0, 0]);
  t.extent = t.twigs.reduce((m, w) => Math.max(m, len(add(w.p, t.centre, -1))), 0);
  return t;
}

/** Levels of wood, points kept, sides per level, card count and card size factor per detail. */
const LOD = {
  near: { wood: 2, sides: [8, 5, 3], skip: [1, 1, 1], cards: 560, grow: 1 },
  mid: { wood: 1, sides: [5, 3], skip: [2, 3], cards: 262, grow: 1.35 },
  far: { wood: 0, sides: [4], skip: [4], cards: 54, grow: 2.35 },
  dot: { wood: 0, sides: [3], skip: [9], cards: 13, grow: 4 },
};
/** Share of the leaf cards that cast a shadow: plenty for dappled light, and the shadow map is the dearest part of a tree. */
const SHADOW_LEAVES = 0.36;
/** A dark, fully covered spot of the atlas (inside the bush): wood uses it as uv, so shadows see it as solid. */
const SOLID = [0.875, 0.2], SOLID2 = [0.998, 0.004];

function build(t, detail) {
  const L = LOD[detail], pos = [], nrm = [], uv = [], bark = [], tree = [], idx = [];
  const culms = t.cell === 'bamboo', solid = CONIFERS.includes(t.cell) ? SOLID2 : SOLID, H = t.height + 0.5;
  const sway = (y) => Math.min(1, Math.max(0, y / H) ** 1.7) * t.flex;
  const put = (p, n, u, v, bu, bv, shade, leaf) => { pos.push(...p); nrm.push(...n); uv.push(u, v); bark.push(bu, bv); tree.push(sway(p[1]), shade, leaf); };
  for (const [nth, b] of t.branches.entries()) {
    if (b.level > L.wood || (culms && detail === 'dot' && nth > 1)) continue;
    const sides = culms ? (detail === 'near' ? 6 : detail === 'mid' ? 4 : 3) : L.sides[b.level], keep = [];
    for (let i = 0; i < b.pts.length; i++) if (i % (culms && detail === 'far' ? 9 : L.skip[b.level]) === 0 || i === b.pts.length - 1) keep.push(i);
    const base = pos.length / 3;
    let run = 0;
    keep.forEach((i, k) => {
      const p = b.pts[i], d = unit(add(b.pts[Math.min(b.pts.length - 1, i + 1)], b.pts[Math.max(0, i - 1)], -1));
      const s = unit(cross(d, [0.02, 0.01, 1])), q = cross(s, d);
      if (k) run += len(add(p, b.pts[keep[k - 1]], -1));
      // Roots: the trunk widens at the foot.
      const r = b.r[i] * (b.level === 0 && i === 0 && !culms ? 1.5 : 1), round = Math.max(1, Math.round(b.r[0] * TAU / 0.9));
      for (let j = 0; j <= sides; j++) {
        const a = (j / sides) * TAU, n = add([s[0] * Math.cos(a), s[1] * Math.cos(a), s[2] * Math.cos(a)], q, Math.sin(a));
        // A cane shows its strip of the picture twice around, once mirrored, so there is no seam; joints lie 0.27 m apart at the foot and 0.42 m higher up.
        const bu = culms ? (b.cane + 0.1 + 0.8 * (1 - Math.abs(1 - (2 * j) / sides))) / 8 : (j / sides) * round, bv = culms ? (b.joint + (run < 3 ? run / 0.27 - run * run * 0.22 : 9.13 + (run - 3) / 0.42)) / 3 : run * 0.55;
        put(add(p, n, r), n, ...solid, bu, bv, culms ? Math.min(1, 0.45 + Math.max(0, p[1]) * 0.3) * (p[1] > t.crownFrom + 2 ? 0.72 : 1) : b.level ? 0.55 : p[1] > t.crownFrom ? 0.55 : 0.85, 0);
        if (k && j < sides) { const v = base + k * (sides + 1) + j; idx.push(v - sides - 1, v - sides, v, v, v - sides, v + 1); }
      }
    });
  }
  const cell = foliageCell(t.cell), cards = Math.min(L.cards, t.twigs.length), woodCount = idx.length;
  for (let i = 0; i < cards; i++) {
    const w = t.twigs[i];
    let size = w.size * L.grow, p = w.p;
    // Larger cards grow around the middle of the twig they stand for.
    if (L.grow > 1) p = add(p, w.d, -(size - w.size) * 0.5);
    let s = unit(cross(w.d, [Math.sin(w.roll), Math.cos(w.roll) * 0.6, Math.cos(w.roll)]));
    // Bamboo leaves hang: the card stands upright, its right side (js/world/photos.js) down.
    if (w.flat !== undefined) { const side = cross(w.d, [0.01, 1, 0]), h = unit(side), up = cross(h, w.d); s = unit(add([h[0] * Math.cos(w.flat), h[1] * Math.cos(w.flat), h[2] * Math.cos(w.flat)], up, Math.sin(w.flat))); }
    if (culms) { const down = unit(add([0, -1, 0], w.d, w.d[1])), over = cross(w.d, down), a = Math.sin(w.roll) * 0.75; s = unit(add([down[0] * Math.cos(a), down[1] * Math.cos(a), down[2] * Math.cos(a)], over, Math.sin(a))); }
    const tip = add(p, w.d, size), half = size * 0.42;
    const from = add(w.p, t.centre, -1), r = len(from) / t.extent;
    // Light of the crown: round outside, dark toward the middle and the underside.
    const out = unit(add(unit(from), [0, 1, 0], 0.35)), shade = Math.min(1, (culms ? 0.42 : 0.3) + 0.62 * step01(r * 1.15) + 0.16 * (from[1] / t.extent));
    const corners = [add(p, s, -half), add(p, s, half), add(tip, s, half), add(tip, s, -half)];
    const lift = corners.reduce((m, c) => (c[2] < -1.2 && !t.free ? Math.max(m, ROAD_CLEAR - c[1]) : m), 0);
    const base = pos.length / 3, [cu, cv] = t.other && i % 3 === 0 ? foliageCell(t.other) : cell;
    corners.forEach((c, k) => {
      const n = unit(add(out, unit(add(c, t.centre, -1)), 0.6));
      put([c[0], c[1] + lift, c[2]], n, cu + (k === 1 || k === 2 ? 0.92 : 0.08) / 4, cv + (k > 1 ? 0.975 : 0.012) / 2, 0, 0, Math.max(0.2, shade * (k > 1 ? 1 : 0.8) * (0.84 + 0.16 * Math.sin(w.roll * 5))), 1);
    });
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aBark', new THREE.Float32BufferAttribute(bark, 2));
  g.setAttribute('aTree', new THREE.Float32BufferAttribute(tree, 3)); // sway, shade, 1 = leaf
  g.setIndex(idx);
  g.userData.shadowCount = woodCount + Math.round(cards * SHADOW_LEAVES) * 6; // indices that cast a shadow: the wood and the first cards
  g.computeBoundingSphere();
  return g;
}

const grown = new Map(), built = new Map();
/**
 * A tree shape in one detail. Kept for the whole page: a new world uses the same geometry again.
 * @param {string} species
 * @param {number} shape index into SHAPES[species]
 * @param {'near'|'mid'|'far'|'dot'} detail
 * @param {boolean} [fresh] grow it anew (tests)
 */
export function growTree(species, shape, detail, fresh = false) {
  const id = `${species}/${shape}`, key = `${id}/${detail}`;
  let t = fresh ? null : grown.get(id);
  if (!t) { t = skeleton(species, shape); if (!fresh) grown.set(id, t); }
  let g = fresh ? null : built.get(key);
  if (!g) { g = build(t, detail); if (!fresh) built.set(key, g); }
  return { geometry: g, branches: t.branches, twigs: t.twigs, height: t.height, crownFrom: t.crownFrom };
}
