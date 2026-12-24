// Parts the cabins of the cars share: pictures with their own material, seams, vents, gear boot, pedals, door cards.
// Body space; `B` holds one bucket per material (cockpit.js).
import * as THREE from 'three';
import { roundBox } from './shell.js';
import { loftRings, proSweep } from './solids.js';
import { STITCH } from './interiorTextures.js';

export const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

export function texture(c) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Meshes with their own material, and everything that has to be disposed with them. Pictures get their material in cockpit.js. */
export function ownParts() {
  const own = { geos: [], mats: [], textures: [], pictures: [], group: new THREE.Group() };
  const mesh = (g, m) => { own.geos.push(g); if (m && !own.mats.includes(m)) own.mats.push(m); const o = new THREE.Mesh(g, m); own.group.add(o); return o; };
  /** Plate with a canvas picture `c`: colour in its left half, lit parts in the right one. */
  const picture = (g, c, { glow = 0.9, roughness = 0.42 } = {}) => {
    const pic = texture(c), lit = pic.clone();
    pic.repeat.set(0.5, 1); lit.repeat.set(0.5, 1); lit.offset.set(0.5, 0);
    own.textures.push(pic, lit);
    const o = mesh(g, null);
    own.pictures.push({ mesh: o, pic, lit, look: { glow, rough: roughness } });
    return o;
  };
  return { own, mesh, picture };
}

/**
 * Raised seam along `pts` (Vector3): a low rounded strip with real thread on it.
 * @param {(i: number) => THREE.Vector3} up which way the surface under point i faces
 * @param {object} [o] twin: two panels sewn down on both sides of their joint, else one row of thread; width and lift in m;
 *   closed: runs back into its first point
 */
export function seamLine(pts, up, { twin = false, width = twin ? 0.013 : 0.005, lift = 0.0011, closed = false } = {}) {
  const P = [], U = [], I = [], n = pts.length, across = 4, row = twin ? STITCH.double : STITCH.single;
  const side = new THREE.Vector3(), tan = new THREE.Vector3(), rise = new THREE.Vector3();
  let whole = 0;
  for (let i = 1; i <= (closed ? n : n - 1); i++) whole += pts[i % n].distanceTo(pts[i - 1]);
  const tile = STITCH.length * STITCH.tile, fit = closed ? Math.max(1, Math.round(whole / tile)) / whole : 1 / tile; // a closed seam has whole stitches
  let run = 0;
  for (let i = 0; i < (closed ? n + 1 : n); i++) {
    const p = pts[i % n], a = pts[closed ? (i - 1 + n) % n : Math.max(0, i - 1)], b = pts[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
    if (i) run += p.distanceTo(pts[i - 1]);
    const u = up(i % n);
    side.crossVectors(tan.subVectors(b, a), u).normalize();
    rise.crossVectors(side, tan).normalize();
    for (let j = 0; j <= across; j++) {
      const q = j / across * 2 - 1, h = lift * (1 - q * q) - 0.0004;
      P.push(p.x + side.x * q * width / 2 + rise.x * h, p.y + side.y * q * width / 2 + rise.y * h, p.z + side.z * q * width / 2 + rise.z * h);
      U.push(run * fit, row[0] + (row[1] - row[0]) * j / across);
    }
  }
  for (let i = 0; i < P.length / 3 / (across + 1) - 1; i++) for (let j = 0; j < across; j++) { const a = i * (across + 1) + j, c = a + across + 1; I.push(a, a + 1, c, a + 1, c + 1, c); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  g.setIndex(I);
  g.computeVertexNormals();
  return g;
}

/** Points at(0..1) of a line, n + 1 of them. */
export const line = (n, at) => Array.from({ length: n + 1 }, (_, i) => new THREE.Vector3(...at(i / n)));

/**
 * Height of the outer skin above (x, z), from the shape of the glasshouse: the roof with its rounded front edge, and the
 * windscreen in front of it.
 * @param {object} cabin seat.cabin of buildModel
 * @param {object} [openings] DESIGNS[id].cabin.openings: there the glass lies a little behind the skin
 */
export function skinAbove(cabin, openings) {
  const p = new THREE.Vector3(), reach = cabin.pillarA[1];
  /** Point of the skin at share t of its height that lies at |x|. */
  const across = (x, t) => { let lo = 0, hi = reach; for (let k = 0; k < 16; k++) { const m = (lo + hi) / 2; if (cabin.point(m, t, p).x < x) lo = m; else hi = m; } return p; };
  return (x, z) => {
    x = Math.abs(x);
    const { y, z: edge } = across(x, 1);
    if (z > edge) {
      let lo = 0, hi = 1;
      for (let k = 0; k < 14; k++) { const m = (lo + hi) / 2; if (across(x, m).z > z) lo = m; else hi = m; }
      return lo < (openings?.screen.hi ?? 0) ? p.y - 0.0075 : p.y;
    }
    if (cabin.edge) { // a roof that runs into the windscreen along its slope: up the arc between them, then the roof itself
      const arc = (g) => { let lo = 0, hi = reach; for (let k = 0; k < 14; k++) { const m = (lo + hi) / 2; if (cabin.edge(m, g, p).x < x) lo = m; else hi = m; } return p; };
      if (z <= arc(1).z) return cabin.roofAt(x, z);
      let lo = 0, hi = 1;
      for (let k = 0; k < 14; k++) { const m = (lo + hi) / 2; if (arc(m).z > z) lo = m; else hi = m; }
      return p.y;
    }
    const roof = cabin.roofAt(x, z), r = cabin.roofAt(x, edge) - y, d = edge - z;
    return d < r ? roof - r + Math.sqrt(r * r - (r - d) ** 2) : roof;
  };
}

/**
 * Sun visor of one side, folded up: middle, size and slope of its plate. It hangs below the roof with room for the lining, and
 * so far back that it stays above the line from the eye to the header.
 */
export function visorPlace({ cabin, header, eye }, openings) {
  const above = skinAbove(cabin, openings), inner = 0.145, w = Math.min(0.31, cabin.point(cabin.pillarA[0], 1, new THREE.Vector3()).x - 0.08 - inner), d = 0.125;
  const x = inner + w / 2, low = (z) => Math.min(...[-0.5, 0, 0.5].map((k) => above(x + w * k, z)));
  const place = (front) => {
    const y0 = low(front) - 0.034, y1 = low(front - d) - 0.046;
    const short = Math.max(0, ...[0.25, 0.5, 0.75].map((k) => y0 + (y1 - y0) * k + 0.034 - low(front - d * k))); // the header bends between the two edges
    return { x, y: (y0 + y1) / 2 - short, z: front - d / 2, w, d, slope: Math.atan2(y1 - y0, d), edge: y0 - short - 0.008 };
  };
  let front = header.z - 0.05, best = place(front);
  for (let k = 0; k < 24 && (best.edge - eye.y) / (front - eye.z) < (header.y - eye.y) / (header.z - eye.z); k++) best = place(front -= 0.006);
  return best;
}

/** Screw head with a cross slot at `p`, turned from facing the driver (-z) by the matrix `turn`. */
export function screw(B, turn, x, y, z, r = 0.0038) {
  const put = (g) => g.translate(x, y, z).applyMatrix4(turn);
  B.metal.add(put(new THREE.SphereGeometry(r, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.4, 1).rotateX(-Math.PI / 2)));
  for (const a of [0.4, 0.4 + Math.PI / 2]) B.dark.add(put(roundBox(r * 1.3, r * 0.26, r * 0.5, r * 0.1, 1).rotateZ(a).translate(0, 0, -r * 0.24)));
}

/**
 * Air vent facing the driver: a hollow frame that stands `deep` out of the panel, a black throat, curved slats (lying, or
 * `upright`) with a second row crosswise behind them, and a slider. `turn`: matrix that places it (then x, y, z count in it).
 */
export function vent(B, x, y, z, w, h, { slats = 4, upright = false, frame = 'dark', deep = 0.016, turn = null } = {}) {
  const put = (bucket, g) => B[bucket].add(turn ? g.translate(x, y, z).applyMatrix4(turn) : g.translate(x, y, z));
  const r = 0.007, ring = (dw, dh, dz, corner) => { // rounded rectangle, 5 points per corner
    const out = [];
    for (const [sx, sy, a0] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]]) for (let k = 0; k < 5; k++) { const a = (a0 + k / 4) * Math.PI / 2; out.push([sx * (w / 2 + dw - corner) + Math.cos(a) * corner, sy * (h / 2 + dh - corner) + Math.sin(a) * corner, dz]); }
    return out;
  };
  const rows = [ring(0.007, 0.007, 0.004, r + 0.004), ring(0.007, 0.007, 0.002 - deep, r + 0.004), ring(0.0055, 0.0055, -deep, r + 0.003), ring(0.0015, 0.0015, -deep, r), ring(0, 0, 0.002 - deep, r), ring(0, 0, 0.004, r)];
  put(frame, loftRings(rows.length, 20, (i, j) => rows[i][j]));
  put('black', roundBox(w, h, 0.002, 0.001, 1).translate(0, 0, 0.0015));
  const long = upright ? h : w, wide = upright ? w : h, d = deep * 0.62, lean = upright ? 0.25 : 0.3;
  for (let k = 0; k < slats; k++) { // a slat: thin, a little curved, its front edge rounded
    const at = ((k + 0.5) / slats - 0.5) * wide;
    const slat = loftRings(2, 8, (i, j) => { const e = [[-1, 0.4], [-0.6, 0.9], [0.4, 0.8], [1, 0.3], [1, -0.3], [0.4, -0.5], [-0.6, -0.6], [-1, -0.4]][j]; return [(i - 0.5) * long, e[1] * 0.0011 + 0.0012 * (1 - e[0] * e[0]), e[0] * d / 2]; });
    slat.rotateX(lean).translate(0, at, -deep * 0.5);
    put(frame === 'dark' ? 'panel' : 'dark', upright ? slat.rotateZ(Math.PI / 2) : slat);
  }
  const back = Math.max(3, Math.round(long / 0.014));
  for (let k = 1; k < back; k++) { const at = (k / back - 0.5) * long; put('dark', upright ? roundBox(wide, 0.0012, 0.003, 0.0005, 1).translate(0, at, -0.0012) : roundBox(0.0012, wide, 0.003, 0.0005, 1).translate(at, 0, -0.0012)); }
  put('metal', roundBox(upright ? 0.012 : 0.009, upright ? 0.009 : 0.012, 0.005, 0.002, 2).translate(0, upright ? 0 : ((Math.floor(slats / 2) + 0.5) / slats - 0.5) * h, -deep * 0.86));
}

/**
 * Round vent of radius r on a panel, placed by the matrix `m` (it looks at -z there): a bright ring on a dark barrel, a black throat,
 * curved slats in front of a row crosswise, and a knob in the middle.
 */
export function roundVent(B, m, r) {
  const put = (bucket, g) => B[bucket].add(g.applyMatrix4(m)), turned = (pts, n) => new THREE.LatheGeometry(pts.map(([a, h]) => new THREE.Vector2(a, h)), n).rotateX(-Math.PI / 2);
  put('dark', turned([[r + 0.0095, -0.022], [r + 0.0095, 0.004], [r + 0.0085, 0.0062], [r + 0.0062, 0.0068]], 44));
  put('metal', turned([[r + 0.0064, 0.0058], [r + 0.0058, 0.0092], [r + 0.0042, 0.0106], [r + 0.0022, 0.0104], [r + 0.0004, 0.0086], [r, 0.006]], 48));
  put('dark', turned([[r + 0.0001, 0.006], [r - 0.0016, -0.008]], 48));
  put('black', turned([[r, -0.0065], [0.0001, -0.0065]], 32));
  const slats = 4, chord = (at) => 2 * Math.sqrt(Math.max(0, (r - 0.0008) ** 2 - at * at));
  for (let k = 0; k < slats; k++) { // thin, a little curved, the front edge rounded
    const at = ((k + 0.5) / slats - 0.5) * 2 * r, long = chord(Math.abs(at) + 0.002);
    put('panel', loftRings(2, 8, (i, j) => { const e = [[-1, 0.4], [-0.6, 0.9], [0.4, 0.8], [1, 0.3], [1, -0.3], [0.4, -0.5], [-0.6, -0.6], [-1, -0.4]][j]; return [(i - 0.5) * long, e[1] * 0.0012 + 0.0012 * (1 - e[0] * e[0]), e[0] * 0.0055]; }).rotateX(0.32).translate(0, at, -0.0012));
  }
  for (let k = 1; k < 6; k++) { const at = (k / 6 - 0.5) * 2 * r; put('dark', roundBox(0.0012, chord(at), 0.003, 0.0005, 1).translate(at, 0, 0.0048)); }
  put('dark', turned([[r * 0.27, -0.002], [r * 0.27, 0.0066], [r * 0.22, 0.0082]], 24));
  put('metal', turned([[r * 0.225, 0.008], [r * 0.2, 0.0088], [0.0001, 0.0084]], 24));
}

/**
 * Marks a part that moves inside its mesh (attribute aMove, js/car/cabinMaterial.js).
 * @param {number | ((y: number) => number)} share how far it follows the gear lever: 1 = shaft and knob, or by its height
 */
export const withStick = (g, share = 1) => { g.userData.move = typeof share === 'function' ? (x, y) => [share(y), 0, 0] : () => [share, 0, 0]; return g; };
/** The gear lever turns about a point this far below its boot (m). */
export const STICK_DEPTH = 0.07;

/** Boot of a gear lever on the point `g0`, square at the foot: folds that hang, and four seams up the corners. It leans with the lever, all the way at the top. */
export function gearBoot(B, uv, g0, { bucket = 'panel', height = 0.082, width = 0.0355, pleats = 7, share = (t) => smooth(0, 0.92, t) } = {}) {
  const at = (t, a, off = 0) => {
    const sq = 1 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))) ** (0.85 * (1 - t)), sag = 0.0028 * Math.sin(t * Math.PI * pleats + 0.5 * Math.sin(a * 2 + t * 5)) * (1 - t);
    const r = width * sq * (1 - t) ** 0.75 + 0.0125 + sag + off;
    return [g0.x + Math.cos(a) * r, g0.y + height * t, g0.z + Math.sin(a) * r - 0.014 * t];
  };
  const lean = (y) => share((y - g0.y) / height);
  B[bucket].add(withStick(uv(loftRings(22, 28, (i, j) => at(i / 21, j / 28 * Math.PI * 2))), lean));
  for (let k = 0; k < 4; k++) {
    const a = (k + 0.5) * Math.PI / 2, out = new THREE.Vector3(Math.cos(a), 0.6, Math.sin(a));
    B.seam.add(withStick(seamLine(line(20, (t) => at(t * 0.93, a, 0.0006)), () => out, { width: 0.0042, lift: 0.0008 }), lean));
  }
}

/** Face of the left nitro button on the steering wheel at rest (wheel space, as gtWheel): where the thumb of a hand at 9 o'clock comes down. */
export const NITRO_AT = new THREE.Vector3(0.104, 0.054, -0.012);

/**
 * The two nitro buttons: red caps that sink into dark rings, each on a flat arm that grows out of the spoke beside it.
 * @param {object} W buckets of the steering wheel
 * @param {object} o arm: bucket of the arm; foot: [x, y, z], where the left arm starts, inside its spoke; wide, neck: half its width
 *   there and at its narrowest (m); thick; square: 0 = rounded edges, 1 = sharp ones; trim: bucket of a thin ring around the button, or none
 */
export function nitroButtons(W, { arm = 'spoke', foot, wide = 0.02, neck = 0.0085, thick = 0.004, square = 0, trim = null }) {
  const head = 0.0142, back = NITRO_AT.z + 0.0105, end = NITRO_AT.y + head, n = 30, section = [[-1, 0.4], [-0.9, -0.5], [0.9, -0.5], [1, 0.4], [1, 0.5], [-1, 0.5]].map(([x, z]) => [square ? Math.sign(x) : x, z]);
  for (const s of [1, -1]) {
    const x = s * NITRO_AT.x, turned = (pts) => new THREE.LatheGeometry(pts.map(([r, h]) => new THREE.Vector2(r, h)), 32).rotateX(-Math.PI / 2).translate(x, NITRO_AT.y, NITRO_AT.z);
    W[arm].add(proSweep(n, section.length, (i, j) => {
      const t = Math.sin(i / (n - 1) * Math.PI / 2), y = foot[1] + (end - foot[1]) * t, k = Math.min(1, (y - foot[1]) / (NITRO_AT.y - foot[1])), d = Math.min(1, Math.abs(y - NITRO_AT.y) / head);
      const w = Math.max(y > NITRO_AT.y ? 0.0015 : neck + (wide - neck) * (1 - k) ** 2, head * Math.sqrt(1 - d * d));
      return [s * (foot[0] + (NITRO_AT.x - foot[0]) * k + section[j][0] * w), y, foot[2] + (back - foot[2]) * smooth(0, 0.85, k) + section[j][1] * thick];
    }));
    const cap = turned([[0.0074, -0.009], [0.0074, -0.0012], [0.0066, -0.0002], [0.0052, 0], [0.0035, -0.0005], [0.0001, -0.0008]]);
    cap.userData.move = () => (s > 0 ? [0, 1, 0] : [0, 0, 1]);
    W.button.add(cap);
    W.dark.add(turned([[0.0118, -0.014], [0.0122, -0.0045], [0.0112, -0.003], [0.0092, -0.003], [0.0082, -0.0042], [0.0079, -0.012]]));
    if (trim) W[trim].add(turned([[0.0131, -0.01], [0.0133, -0.0066], [0.0126, -0.0058], [0.0119, -0.006]]));
  }
}

/** Clutch, brake and throttle: metal plates with rubber ribs on their arms, and a foot rest. */
export function pedals(B, floor, z) {
  for (const [x, w, h] of [[0.43, 0.06, 0.07], [0.33, 0.065, 0.07], [0.235, 0.05, 0.13]]) {
    const put = (g) => g.rotateX(-0.5).translate(x, floor + 0.13, z + 0.34);
    B.metal.add(put(roundBox(w, h, 0.007, 0.0033, 2)));
    for (let k = 0, n = Math.round(h / 0.0125); k < n; k++) B.dark.add(put(roundBox(w - 0.014, 0.0048, 0.005, 0.0018, 1).translate(0, ((k + 0.5) / n - 0.5) * (h - 0.008), -0.0042)));
    B.dark.add(roundBox(0.014, 0.2, 0.014, 0.004, 1).rotateX(0.5).translate(x, floor + 0.2, z + 0.38));
  }
  const rest = (g) => g.rotateX(-0.75).translate(0.56, floor + 0.075, z + 0.3);
  B.panel.add(rest(roundBox(0.09, 0.19, 0.012, 0.005, 2)));
  for (let k = 0; k < 6; k++) B.dark.add(rest(roundBox(0.07, 0.008, 0.005, 0.0018, 1).translate(0, (k - 2.5) * 0.026, -0.0075)));
}

/** Side walls of the foot wells, from the door to the bulkhead. */
export function footWalls(B, uv, { top, floor, side, z }) {
  for (const s of [1, -1]) B.panel.add(uv(roundBox(0.03, top - floor, 0.5, 0.008, 2).translate(s * (side - 0.03), (top + floor) / 2, z)));
}

/**
 * Moulded door skin of side `s` (+1 left). `card(h, z)` says how far it stands into the cabin at height h (0..1 of the
 * door). Returns `x(h, z, off)`, the inner face, and `skin(h0, h1, zBack, zFront, off, nu, nv)`, a piece of that face.
 */
export function doorSkin({ seat, surface, s, card }) {
  const { side, floor, belt } = seat, H = belt - floor;
  const x = (h, z, off = 0) => s * (side - 0.012 - card(h, z) - off), inward = (n) => n.x * s < 0;
  const skin = (h0, h1, a, b, off, nu = 40, nv = 30) => surface(nu, nv, (u, v, o) => { const z = a + (b - a) * u, h = h0 + (h1 - h0) * v; o.set(x(h, z, off), floor + H * h + 0.014 * smooth(0.97, 1, h), z); }, inward);
  return { x, skin, H };
}

/** Round door speaker at (x, y, z) on side `s`: a ring, and a domed grille with rows of holes. */
export function speaker(B, s, x, y, z, r = 0.068) {
  const put = (g) => g.rotateZ(s * Math.PI / 2).translate(x, y, z);
  B.panel.add(put(new THREE.LatheGeometry([[r * 0.9, 0.002], [r * 0.94, 0.007], [r * 1.02, 0.0075], [r * 1.08, 0.004], [r * 1.1, -0.004]].reverse().map(([a, b]) => new THREE.Vector2(a, b)), 40)));
  B.dark.add(put(new THREE.LatheGeometry([[0.0001, 0.0065], [r * 0.5, 0.0055], [r * 0.92, 0.0025]].reverse().map(([a, b]) => new THREE.Vector2(a, b)), 40)));
  for (let k = 1; k < 6; k++) {
    const q = r * 0.165 * k, n = k * 6;
    for (let i = 0; i < n; i++) { const a = (i + (k % 2) / 2) / n * Math.PI * 2; B.black.add(put(new THREE.CircleGeometry(r * 0.05, 6).rotateX(-Math.PI / 2).translate(Math.cos(a) * q, 0.0072 - 0.0046 * (k / 5.5) ** 2, Math.sin(a) * q))); }
  }
}

/** Share of the way a needle goes in dt seconds if it goes `share` in a frame of 1/60 s. */
export const ease = (share, dt) => 1 - (1 - share) ** (dt * 60);

/** Push button facing the driver (-z), its front in z = -d: straight sides, a bevel `b` all round and a flat face, all with hard edges. */
export function keyCap(w, h, d, b = 0.0012) {
  const ring = (k, z) => [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([x, y]) => [x * (w / 2 - k), y * (h / 2 - k), z]);
  const [back, edge, face] = [ring(0, 0), ring(0, b - d), ring(b, -d)], P = [], N = [], I = [], n = new THREE.Vector3(), u = new THREE.Vector3(), v = new THREE.Vector3();
  const quad = (...q) => {
    n.crossVectors(u.fromArray(q[1]).sub(v.fromArray(q[0])), v.fromArray(q[3]).sub(new THREE.Vector3(...q[0]))).normalize();
    const o = P.length / 3;
    for (const p of q) { P.push(...p); N.push(n.x, n.y, n.z); }
    I.push(o, o + 1, o + 2, o, o + 2, o + 3);
  };
  for (const [a, c] of [[back, edge], [edge, face]]) for (let k = 0; k < 4; k++) quad(a[k], c[k], c[(k + 1) % 4], a[(k + 1) % 4]);
  quad(...[...face].reverse());
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(P.length / 3 * 2), 2));
  g.setIndex(I);
  return g;
}

/**
 * The plate g without its underside, every edge longer than `most` m split in the middle until none is left: light and shade of the cabin are baked into the corners, so a
 * plate of a few long triangles would show their outline.
 */
export function fine(g, most) {
  const src = g.index ? g.toNonIndexed() : g, names = ['position', 'normal', 'uv'], size = { position: 3, normal: 3, uv: 2 }, out = { position: [], normal: [], uv: [] };
  const corner = (i) => names.map((n) => Array.from(src.attributes[n].array.slice(i * size[n], (i + 1) * size[n]))), mid = (a, b) => a.map((v, k) => v.map((c, j) => (c + b[k][j]) / 2));
  const long = (a, b) => Math.hypot(a[0][0] - b[0][0], a[0][1] - b[0][1], a[0][2] - b[0][2]);
  const split = (a, b, c) => {
    const [ab, bc, ca] = [long(a, b), long(b, c), long(c, a)], l = Math.max(ab, bc, ca);
    if (l <= most) { for (const p of [a, b, c]) names.forEach((n, k) => out[n].push(...p[k])); return; }
    const [p, q, s] = l === ab ? [a, b, c] : l === bc ? [b, c, a] : [c, a, b], m = mid(p, q);
    split(p, m, s); split(m, q, s);
  };
  for (let i = 0; i < src.attributes.position.count; i += 3) if (src.attributes.normal.getY(i) > -0.9) split(corner(i), corner(i + 1), corner(i + 2));
  const made = new THREE.BufferGeometry();
  for (const n of names) made.setAttribute(n, new THREE.Float32BufferAttribute(out[n], size[n]));
  return made;
}

/** Turned part along +y with `ribs` along its side, `deep` m, on the points of the outline [radius, height] whose radius is over `from`. */
export function ribbed(pts, ribs, deep, from = 0) {
  const g = new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), ribs * 2), p = g.attributes.position, rows = pts.length;
  for (let i = 0; i < p.count; i++) if (pts[i % rows][0] > from && Math.floor(i / rows) % 2) { const k = 1 - deep / pts[i % rows][0]; p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); }
  g.computeVertexNormals();
  return g;
}

/**
 * Black shroud from the front end of the dash to the glass, round into the feet of the pillars. Without it the driver looks over the
 * end of the dash at the painted skin that runs on below the glass.
 * @param {(x: number) => number[]} end [y, z], where the dash ends at x; half: how far to the side it reaches, m
 * @param {number} [t] share of the height of the glass where the shroud ends: behind the dark edge of the windscreen
 * @param {number} [rise] how much higher it ends in the corners, where the body can swell inward at the feet of the pillars; it then
 *   reaches a little past them too
 */
export function screenShroud(B, { cabin }, end, half, t = 0.055, rise = 0) {
  const p = new THREE.Vector3(), n = 60, row = (k) => {
    const i = (cabin.pillarA[1] + (rise ? 2 : 0)) * (k / n * 2 - 1);
    cabin.point(i, t + rise * smooth(0.86, 0.98, Math.abs(k / n * 2 - 1)), p);
    const x = p.x * 0.985, [y, z] = end(Math.min(half, Math.abs(x)));
    return [[Math.sign(x) * Math.min(half, Math.abs(x)), y - 0.004, Math.min(z, p.z) - 0.012], [x, p.y, p.z - 0.008], [x, p.y - 0.05, p.z - 0.004]];
  };
  const rows = Array.from({ length: n + 1 }, (_, k) => row(k));
  B.black.add(loftRings(n + 1, 3, (i, j) => rows[i][j]));
}
