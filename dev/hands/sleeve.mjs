// Developer tool: the driver's jacket sleeve. Writes models/sleeve.bin (mesh and bones) and textures/sleeve-n.webp, sleeve-m.webp
// (fine wrinkles, seam and knit; which part is knitted, where the thread runs). Usage: node dev/hands/sleeve.mjs [--mesh]
// (--mesh: without the pictures; for them see webp.mjs)
//
// The sleeve is a tube around a bent centre line. Large folds move the vertices, small ones are only in the picture. Rest pose:
// forearm along +Y with the elbow at the origin, the inner side of the elbow and the thumb at +X, the back of the hand at +Z,
// the elbow bent by BEND. It is the left arm; js/car/arm.js mirrors it.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { encodeSkin } from '../../js/car/skinFile.js';
import { writeWebps } from './webp.mjs';

const UPPER = 0.29, FORE = 0.27;      // m, as in js/car/hands.js
const BEND = 1.4;                     // rad, elbow in the rest pose: about what the arm has on the wheel
const FILLET = 0.055;                 // m, radius of the centre line in the elbow
const CUFF = 0.046;                   // m, length of the knitted cuff
const MOUTH = FORE + 0.001;           // m from the elbow: where the cuff ends, at the wrist joint, where the glove is slim
const HANG = 0.013;                   // m, how far the cloth falls over the beginning of the cuff
const RIBS = 84;                      // of the knit, around
const TOP = MOUTH - CUFF;             // where cloth and knit meet
const START = -UPPER - 0.01;          // the open end in the shoulder
const RING = 40;                      // vertices around
const MAP = [512, 1024];              // px, pictures: around, along

const TAU = Math.PI * 2;
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;
const bump = (x, w) => Math.exp(-((x / w) ** 2));

const hash = (x, y, z) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
/** Smooth noise -1..1 on a lattice: a in turns around the arm, `wrap` cells per turn, so it closes; y in cells along the arm. */
function noise(a, y, wrap, seed) {
  const x = (a - Math.floor(a)) * wrap, i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j;
  const su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v), at = (p, q) => hash((p + wrap) % wrap, q, seed);
  return 2 * mix(mix(at(i, j), at(i + 1, j), su), mix(at(i, j + 1), at(i + 1, j + 1), su), sv) - 1;
}
/** A row of cloth folds over t (one per unit): broad rounded backs with narrow valleys between them, 0..1. */
const folds = (t) => 1 - (1 - Math.abs(Math.sin(Math.PI * t))) ** 1.7;

// --- the arm: y runs from the shoulder (-UPPER) over the elbow (0) to the mouth of the cuff ------------------------------

/** Centre line at arm length y: point, direction, and the direction of the inner side. */
function centre(y) {
  const cut = FILLET * Math.tan(BEND / 2);
  if (y >= cut) return { p: [0, y], d: [0, 1], n: [1, 0] };
  const a = Math.min(BEND, BEND * (cut - y) / (2 * cut)), d = [-Math.sin(a), Math.cos(a)], n = [d[1], -d[0]];
  return { p: y <= -cut ? [d[0] * y, d[1] * y] : [FILLET - n[0] * FILLET, cut - n[1] * FILLET], d, n };
}

/** Half widths of the smooth sleeve at y: toward the inner side, and toward the back of the hand. */
function widths(y) {
  let w = y < 0 ? mix(0.047, 0.058, smooth(0, -0.26, y)) : mix(0.047, 0.038, smooth(0.02, 0.2, y));
  w += 0.004 * bump(y, 0.05) + 0.0035 * bump(y - (TOP - 0.022), 0.02); // room for the elbow; cloth bags out over the cuff
  w = mix(w, 0.0294 + 0.0007 * smooth(TOP + 0.01, MOUTH, y), smooth(TOP - 0.016, TOP + 0.002, y)); // and is gathered into it
  return [w, w * mix(1, 0.84, smooth(0.08, 0.25, y))];         // the wrist is flatter than wide
}

/**
 * Large folds at y and a (turns around the arm, 0 = inner side, 0.25 = back of the hand): [height, push along the arm], m.
 * deep: 0 rest pose, 1 elbow bent all the way.
 */
function large(y, a, deep) {
  const warp = noise(a, y * 22, 4, 1), warp2 = noise(a, y * 45, 7, 2);
  // Inner elbow: folds that fan out from the crease, deep inside, gone on the outside, where the cloth is stretched.
  const at = bump(y, 0.062), side = smooth(-0.35, 0.75, Math.cos(a * TAU)), fan = folds(y / (0.021 + 0.016 * (1 - side)) + 0.55 * warp + 0.25 * warp2 + 0.4);
  let h = at * side * (0.0062 + 0.006 * deep) * (fan - 0.55) + 0.0016 * at * (1 - side) * noise(a, y * 60, 9, 3);
  let push = -0.35 * Math.sign(y) * at * side * (0.003 + 0.003 * deep) * fan;
  // Forearm and upper arm: loose cloth in long folds that wind around the arm.
  const run = smooth(0.03, 0.09, Math.abs(y)) * (1 - smooth(TOP - 0.05, TOP - 0.01, y)), soft = 0.5 + 0.5 * noise(a, y * 14 + 7, 3, 4);
  const slow = noise(a, y * 8 + 11, 3, 7);
  h += run * ((0.0018 + 0.007 * soft * soft) * (folds(a * 2 + (y < 0 ? 6 : 13) * y + 0.45 * slow) - 0.6) + 0.0016 * warp);
  // Pulled lines from the point of the elbow along the forearm.
  h += 0.0022 * run * bump(y - 0.09, 0.07) * (folds(a * 5 + 16 * y + 0.4 * slow) - 0.6) * (1 - side);
  // Above the cuff the sleeve is too long and stacks up: folds that run around it, split, join and hang over the next one.
  const d = TOP - y, stack = smooth(0.002, 0.012, d) * (1 - smooth(0.055, 0.1, d));
  const lean = d / mix(0.0165, 0.024, clamp01(d / 0.07)) + 0.42 * Math.sin(a * TAU + 0.8) + 0.62 * noise(a, y * 26 + 3, 5, 5) + 0.16 * warp2;
  const own = 0.55 + 0.45 * noise(a, y * 30, 3, 6);
  h += stack * 0.0068 * (folds(lean) * (0.45 + 0.9 * own) - 0.5);
  push += stack * 0.0042 * folds(lean) * own;
  // The last fold falls over the knit and turns back under itself to where it is sewn on.
  push += HANG * (1 + 0.4 * noise(a, 5.5, 5, 8)) * smooth(TOP - 0.032, TOP - 0.007, y) * (1 - smooth(TOP - 0.0055, TOP + 0.001, y));
  return [h, push];
}

/** Pictured detail at y and a: [height in m, knit 0..1, thread 0..1]. */
function small(y, a) {
  const knit = smooth(TOP - 0.0008, TOP + 0.0008, y);
  let cloth = 0, thread = 0, ribs = 0;
  if (knit < 1) {
    // Creases: thin lines in all directions, more of them near elbow and cuff.
    const warp = noise(a, y * 60, 11, 11), up = TOP - y, busy = 0.35 + 0.65 * bump(up, 0.06) + 0.5 * bump(y, 0.07);
    const l1 = Math.abs(noise(a + y * 0.9, y * 34, 9, 12) + 0.35 * warp), l2 = Math.abs(noise(a - y * 1.3, y * 70, 17, 13) + 0.3 * warp);
    cloth += busy * (0.00032 * noise(a, y * 110, 27, 14) - 0.00055 * (1 - smooth(0, 0.22, l1)) - 0.00026 * (1 - smooth(0, 0.25, l2)));
    // Gathers: the wider cloth is taken up where the knit begins.
    cloth += 0.0009 * Math.exp(-up / 0.011) * smooth(0.0002, 0.0035, up) * (folds(a * 34 + 0.9 * noise(a, y * 50, 13, 15)) - 0.5) - 0.0011 * bump(up, 0.0011);
    // Lapped seam on the underside, sewn twice; it draws the cloth into small waves.
    const s = (a - 0.512) * TAU * (y < 0 ? 0.05 : 0.041);
    cloth += 0.00042 * bump(s, 0.012) * Math.sin(y * TAU / 0.0085 + 2.2 * noise(a, y * 40, 5, 16));
    cloth += 0.0007 * smooth(-0.0006, 0, s) * (1 - smooth(0.0072, 0.0088, s)) - 0.0004 * bump(s, 0.0005);
    for (const row of [0.0018, 0.0062]) {
      const e = Math.hypot((s - row) / 0.00042, Math.max(0, Math.abs(((y / 0.0031) % 1 + 1) % 1 - 0.5) - 0.3) / 0.1);
      cloth -= 0.0003 * bump(s - row, 0.0009);
      if (e < 1) { thread = Math.max(thread, 1 - e * e); cloth += 0.0004 * Math.sqrt(1 - e * e); }
    }
  }
  if (knit > 0) {
    // Round ribs, each a column of small loops.
    const r = a * RIBS + 0.06 * noise(a, y * 60, 46, 17), rib = Math.abs(Math.sin(Math.PI * r)), loop = Math.abs(((r % 1) + 1) % 1 - 0.5);
    ribs = 0.0008 * Math.sqrt(rib) + 0.00005 * Math.sin((y + loop * 0.0014) * TAU / 0.0016) * rib - 0.0005 * bump(y - TOP, 0.0013);
  }
  return [mix(cloth, ribs, knit), knit, thread * (1 - knit)];
}

/** A point of the sleeve; `extra`: metres further out. */
function point(y, a, deep, extra = 0) {
  const [h, push] = large(y, a, deep), { p, n } = centre(y + push), [wx, wz] = widths(y), cx = Math.cos(a * TAU), cz = Math.sin(a * TAU);
  const l = Math.hypot(cx / wx, cz / wz), out = (h + extra) / l, x = cx * wx + cx / wx * out; // along the normal of the ellipse
  return [p[0] + n[0] * x, p[1] + n[1] * x, cz * wz + cz / wz * out];
}

// --- mesh ----------------------------------------------------------------------------------------------------------------
/** Arm lengths of the rings: close together at the cuff, wide on the upper arm. */
function rows() {
  const out = [];
  for (let y = START; y < TOP - 0.0125; y += y < -0.09 ? 0.021 : y < TOP - 0.075 ? 0.0085 : 0.0047) out.push(y);
  return [...out, ...[-0.01, -0.0075, -0.0055, -0.0035, -0.0015, 0.0015, 0.01, 0.024].map((d) => TOP + d), MOUTH - 0.0035];
}

const SPLIT = 0.16, END = MOUTH + 0.004;  // the forearm gets most of the picture
const vOf = (y) => (y < 0 ? SPLIT * (1 - y / START) : SPLIT + (1 - SPLIT) * y / END);
const yOf = (v) => (v < SPLIT ? START * (1 - v / SPLIT) : (v - SPLIT) / (1 - SPLIT) * END);
/** m once around the arm. */
const girth = (y) => { const [w, z] = widths(y); return TAU * Math.sqrt((w * w + z * z) / 2); };

const TWIST = [0.09, 0.18, FORE - 0.012]; // m from the elbow: bones that take a third, two thirds and all of the hand's roll
/** Bones: 0 upper, 1 fore, 2..4 along the twisting forearm, 5 cuff (turns with the wrist, and has to as far as the glove reaches into it). At an arm length: [[bone, weight], ...]. */
function weights(y, a) {
  const reach = 0.036 - 0.008 * Math.cos(a * TAU);             // the outside of the elbow bends over a longer way
  if (y < reach) { const t = smooth(-reach, reach, y); return t <= 0 ? [[0, 1]] : [[0, 1 - t], [1, t]]; }
  const stops = [[0.036, 1], [TWIST[0], 2], [TWIST[1], 3], [TOP - 0.03, 4], [FORE - 0.024, 5]];
  for (let i = 1; i < stops.length; i++) if (y < stops[i][0]) { const t = smooth(stops[i - 1][0], stops[i][0], y); return [[stops[i - 1][1], 1 - t], [stops[i][1], t]]; }
  return [[5, 1]];
}

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const unit = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };
function normalAt(y, a) {
  const u = sub(point(y + 0.0012, a, 0), point(y - 0.0012, a, 0)), v = sub(point(y, a + 0.004, 0), point(y, a - 0.004, 0));
  return unit([u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]);
}

function build() {
  const ys = rows(), m = { P: [], N: [], SI: [], SW: [], D: [], rows: [] };
  // The picture begins at the seam: a runs from the underside (0.5) all the way around.
  const ring = (y, make, along = y) => {
    m.rows.push([vOf(along), girth(y), along].map((x) => +x.toFixed(5)));
    for (let i = 0; i <= RING; i++) {
      const a = 0.5 + i / RING, { p, n, d = [0, 0, 0] } = make(a), w = weights(y, a), one = Math.round(w[0][1] * 255);
      m.P.push(...p); m.N.push(...n); m.D.push(...d);
      m.SI.push(w[0][0], w[1]?.[0] ?? 0, 0, 0); m.SW.push(one, 255 - one, 0, 0);
    }
  };
  for (const y of ys) ring(y, (a) => { const p = point(y, a, 0); return { p, n: normalAt(y, a), d: sub(point(y, a, 1), p) }; });
  // The mouth: a thick round edge, then the inner side runs back into the sleeve. [outward, further along, normal outward, normal along]
  const lip = [[0.0002, 0.0012, 0.8, 0.6], [-0.0014, 0.0022, 0, 1], [-0.0028, 0.001, -0.8, 0.6], [-0.0038, -0.02, -1, 0]];
  for (const [r, more, out, on] of lip) {
    ring(MOUTH, (a) => { const p = point(MOUTH, a, 0, r); p[1] += more; return { p, n: unit([Math.cos(a * TAU) * out, on, Math.sin(a * TAU) * out]) }; }, MOUTH + (more > 0 ? more : 0.004));
  }
  return m;
}

function writeMesh() {
  const m = build(), n = m.P.length / 3, big = (list) => list.reduce((x, v) => Math.max(x, Math.abs(v)), 1e-9);
  const packed = (list, scale, size) => ({ array: Int16Array.from(list, (v) => Math.round(v / scale * 32767)), size, normalized: true });
  const normals = (list) => {
    const out = new Int8Array(n * 4);
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) out[i * 4 + k] = Math.round(list[i * 3 + k] * 127);
    return { array: out, size: 4, normalized: true };
  };
  const positionScale = big(m.P), fistScale = big(m.D), s = Math.sin(BEND), c = Math.cos(BEND), at = (y) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, y, 0, 1];
  const data = encodeSkin({
    arrays: {
      position: packed(m.P, positionScale, 3), normal: normals(m.N), aFist: packed(m.D, fistScale, 3),
      skinIndex: { array: Uint8Array.from(m.SI), size: 4 }, skinWeight: { array: Uint8Array.from(m.SW), size: 4, normalized: true },
    },
    // The vertices lie in a grid, RING + 1 per row; rows: [v in the picture, m around, m along]. uv and triangles follow from that.
    // Bones: rest matrices in the space of the mesh. Upper arm: +Y from the shoulder to the elbow, +X its inner side.
    info: {
      positionScale, fistScale, bend: BEND, twist: TWIST, ring: RING, rows: m.rows,
      bones: [{ name: 'upper', matrix: [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, s * UPPER, -c * UPPER, 0, 1] }, { name: 'fore', matrix: at(0) },
        ...TWIST.map((y, i) => ({ name: `twist${i}`, matrix: at(y) })), { name: 'cuff', matrix: at(FORE) }],
    },
  });
  writeFileSync(fileURLToPath(new URL('../../models/sleeve.bin', import.meta.url)), new Uint8Array(data));
  console.log(`sleeve.bin ${data.byteLength} bytes, ${n} vertices, ${(m.rows.length - 1) * RING * 2} triangles`);
}

// --- pictures ------------------------------------------------------------------------------------------------------------
/** Box blur, twice; closed around the arm. */
function blur(src, W, H, r) {
  let from = src;
  for (let pass = 0; pass < 2; pass++) {
    const a = new Float32Array(W * H), b = new Float32Array(W * H);
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { let s = 0; for (let q = -r; q <= r; q++) s += from[j * W + (i + q + W) % W]; a[j * W + i] = s / (2 * r + 1); }
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { let s = 0; for (let q = -r; q <= r; q++) s += a[Math.min(H - 1, Math.max(0, j + q)) * W + i]; b[j * W + i] = s / (2 * r + 1); }
    from = b;
  }
  return from;
}

/** Relief (slope x, slope y, cavity) and mask (knit, nothing, thread) as RGBA, first row at the top. */
function pictures([W, H] = MAP) {
  const [h, knit, thread, big] = Array.from({ length: 4 }, () => new Float32Array(W * H)), ys = Array.from({ length: H }, (_, j) => yOf(1 - (j + 0.5) / H));
  for (let j = 0, k = 0; j < H; j++) for (let i = 0; i < W; i++, k++) { const a = 0.5 + (i + 0.5) / W; [h[k], knit[k], thread[k]] = small(ys[j], a); big[k] = large(ys[j], a, 0)[0]; }
  const relief = new Uint8Array(W * H * 4).fill(255), mask = new Uint8Array(W * H * 4).fill(255), wide = blur(big, W, H, 14), near = blur(h, W, H, 5);
  for (let j = 0, k = 0; j < H; j++) {
    const du = girth(ys[j]) / W, up = Math.max(0, j - 1), down = Math.min(H - 1, j + 1), dv = ys[up] - ys[down];
    for (let i = 0; i < W; i++, k++) {
      const sx = (h[j * W + (i + 1) % W] - h[j * W + (i + W - 1) % W]) / (2 * du), sy = (h[up * W + i] - h[down * W + i]) / dv, l = Math.hypot(sx, sy, 1);
      const shut = 0.6 * Math.max(0, wide[k] - big[k]) / 0.003 + 0.35 * Math.max(0, near[k] - h[k]) / 0.0006;
      relief.set([Math.round(127.5 - 127.5 * sx / l), Math.round(127.5 - 127.5 * sy / l), Math.round(255 * (1 - Math.min(0.85, shut)))], k * 4);
      mask.set([Math.round(255 * knit[k]), 0, Math.round(255 * thread[k])], k * 4);
    }
  }
  return { width: W, height: H, relief, mask };
}

async function writePictures() {
  const { width, height, relief, mask } = pictures(), path = (name) => fileURLToPath(new URL(`../../textures/${name}`, import.meta.url));
  await writeWebps([{ path: path('sleeve-n.webp'), rgba: relief, width, height, quality: 0.8 }, { path: path('sleeve-m.webp'), rgba: mask, width, height, quality: 0.6 }]);
}

writeMesh();
if (!process.argv.includes('--mesh')) await writePictures();
