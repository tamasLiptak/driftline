// The Brawler's own parts on top of its skin (DESIGNS.brawlerV8): four lamps deep in a black slot, chin spoiler, bonnet scoop and outlets, black sills,
// blade spoiler, gloss band with light loops, lower rear piece with fins and outlets, mirrors, handles, fuel cap and the stickers of its livery.
import * as THREE from 'three';
import { Bucket, roundBox } from './shell.js';
import { fitGlass } from './mirrors.js';
import { loftRings, proGrid, proSweep } from './solids.js';
import { bezel, bowlLamp, clear, lightLoop, reflector } from './lamps.js';
import { cowl, exhaust, frame, mirrorPlate, onGlass, openTop, plainUv, pressed, proBanner, proRemap, proSticker, proTopSticker, proWing, recess, screenWipers, sideOfGlass, skinUv, splitter, withUv } from './bodyParts.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
/** 0 at a, 1 at b, soft at both ends. */
const ease = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Upward normal of a height function of (x, z) as three numbers. */
const upOf = (h, x, z, e = 0.003) => V(h(x - e, z) - h(x + e, z), 2 * e, h(x, z - e) - h(x, z + e)).normalize().toArray();
/** Place on the flank without its creases, `off` metres out. */
function smooth(body, s, y, off) {
  const F = body.frame(s), o = F.o, k = body.insetAt(F, y, true) - off;
  return [o.x - o.nx * k, y, o.z - o.nz * k];
}

/** Black slot under the brow: two lamps a side, each in its own bowl on a black panel, a fine mesh between them set well back. */
function nose(k, cut) {
  const { out } = k;
  frame(k, cut('slot'), 0.1);
  k.picture('head', 'lampHead');
  bowlLamp(k, 0.606, 0.6235, 0.055, { set: 0.034, reflector: true });
  bowlLamp(k, 0.775, 0.6235, 0.055, { set: 0.032, turn: true });
  k.patch('trim', null, [[0.485, 0.54], [0.93, 0.54], [0.93, 0.71], [0.485, 0.71]], -0.052, { nu: 12, nv: 2 });
  // Black ledges that fall away to the front: the beam starts behind the lamps and would light a level one.
  for (const [lip, back, foot] of [[0.5545, 0.565, 0.548], [0.6985, 0.688, 0.71]]) out.trim.add(k.body.sweep(-0.5, 0.5, [[-0.0105, foot], [-0.0105, lip], [-0.045, back], [-0.045, foot]]));
  const mesh = { centre: true, round: 0.018, pts: [[0, 0.565], [0.5, 0.565], [0.5, 0.686], [0, 0.692]] };
  bezel(k, mesh, 0.034, { wide: 0.01, deep: 0.05 });
  k.patch('grille', 'grille', [[0, 0.56], [0.505, 0.56], [0.505, 0.695], [0, 0.695]], -0.074, { nu: 16, rep: [7, 1.9] });
  // Bumper: a wide intake with a mesh and one blade, a round duct at each end of it.
  recess(k, cut('mouth'), 0.085, { floor: 'grille', rep: 15, walls: 'dark' });
  out.trim.add(k.body.sweep(-0.535, 0.535, [[-0.022, 0.311], [-0.018, 0.316], [-0.022, 0.321], [-0.07, 0.321], [-0.07, 0.313]], { div: 0.06 }));
  recess(k, cut('duct'), 0.07);
  bezel(k, { ...cut('duct'), r: cut('duct').r * 0.8 }, 0.022, { wide: 0.0075, deep: 0.03 });
}

/**
 * Black chin spoiler from one wheel arch round the nose to the other: tucked under the bumper in the middle, towards the corners it steps
 * out and gets deeper. `deep`: the bigger one of the garage.
 */
function chin(k, deep = false) {
  const { body, d, out } = k, end = body.outline.sAtZ(d.axle + d.arch + 0.004), N = 73, far = deep ? 0.03 : 0, low = deep ? 0.026 : 0;
  out.trim.add(pressed(N, 10, (i, j) => {
    const s = end * (2 * i / (N - 1) - 1), a = Math.abs(s), e = ease(0.42, 0.66, a), gone = ease(end, end - 0.3, a), o = e * (0.4 + 0.6 * gone);
    // [outward, height]: from the foot under the bumper over the blade to its lower edge and back.
    const [off, y] = [[-0.03, 0.246 + 0.016 * e], [0.002, 0.246 + 0.016 * e], [0.009 + 0.004 * e, 0.238 + 0.012 * e], [0.02 + 0.012 * o, 0.209 + 0.004 * e], [0.045 + (0.026 + far) * o + far * 0.6, 0.193 + 0.002 * e - low * 0.5],
      [0.056 + (0.028 + far) * o + far * 0.6, 0.188 - low * 0.5], [0.0585 + (0.028 + far) * o + far * 0.6, 0.183 - low * 0.5], [0.0575 + (0.028 + far) * o + far * 0.6, 0.176 - 0.012 * e - low], [0.052 + (0.026 + far) * o + far * 0.6, 0.171 - 0.014 * e - low], [-0.1, 0.17 - 0.012 * e - low]][j];
    return smooth(body, s, y, off);
  }, [2, 3, 5, 6, 7]));
  // The deep one has an upright fence at each end.
  if (deep) out.trim.add(pressed(7, 4, (i, j) => {
    const u = i / 6, s = end - 0.03 - 0.3 * u, h = 0.07 * Math.sin(Math.PI * Math.min(1, 0.12 + u * 0.95)) ** 0.8; return smooth(body, s, [0.176, 0.176, 0.196 + h, 0.196 + h][j], (j === 0 || j === 3 ? 0.074 : 0.082) + 0.02 * u);
  }), true);
}

/** Two canards on each corner of the bumper, for the splitter of the garage. */
function canards(k) {
  for (const [y, s] of [[0.33, 0.93], [0.42, 0.98]]) k.out.gloss.add(k.body.sweep(s, 1.27, [[0.05, y], [0.05, y + 0.006], [-0.02, y + 0.03], [-0.02, y]], { taper: 0.1 }), true);
}

/** Black sill between the wheels: the flank rolls under to it, its lower edge stands out a little. */
function sill(k) {
  const { body, d, out } = k, end = d.axle - d.arch - 0.004, N = 25;
  out.trim.add(pressed(N, 8, (i, j) => {
    const z = end * (1 - 2 * i / (N - 1)), e = ease(end - 0.22, end, Math.abs(z));
    const [off, y] = [[-0.04, 0.292], [0.003, 0.292 + 0.004 * e], [0.007, 0.286 + 0.004 * e], [0.017 + 0.006 * e, 0.236], [0.031 + 0.012 * e, 0.197], [0.033 + 0.012 * e, 0.189], [0.026 + 0.012 * e, 0.176], [-0.07, 0.17]][j];
    return smooth(body, body.outline.sAtZ(z), y, off);
  }, [2, 4, 5]), true);
}

/** Bonnet scoop: a low wide mouth in the plateau. The bonnet dips in front of it, the hood behind it runs out flat; the duct with its mesh is black. */
function hoodScoop(k) {
  const { body, out } = k, wide = 0.215, z0 = 1.62, z1 = 0.96, h = 0.043, dip = 0.0185, near = z0 + 0.125;
  const front = (x) => z0 - 0.035 * (x / wide) ** 2, half = (z) => wide - 0.03 * ease(z0, z1, z);
  const rise = (x, z) => h * (1 - ease(half(z) - 0.045, half(z), Math.abs(x))) * ease(z1, z0 - 0.16, z), hood = (x, z) => body.topAt(x, z) + 0.001 + rise(x, z);
  const top = (g, h2) => { const p = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, ...body.uvTop(p.getX(i), p.getZ(i))); return out[h2].add(g); };
  // Hollow in front of the mouth and in it, as wide as the mouth and back to behind its mesh: the skin is cut out there and a floor that sinks to
  // the mouth takes its place. The hood is added after the cut, which would open it as well.
  const wing = (z) => Math.min(0.213, 0.2 + (near - z) * 0.09), back = front(wide) - 0.05;
  openTop(out.paint, [[-0.01, back], [wing(back), back], [0.213, near - 0.1444], [wing(near - 0.02), near - 0.02], [wing(near) - 0.02, near], [-0.01, near]]);
  const lower = (x, z) => { const w = wing(Math.min(z, near)); return body.topAt(x, z) - dip * ease(near + 0.004, z0 - 0.005, z) * (1 - ease(w - 0.045, w, Math.abs(x))); };
  top(proGrid(28, 10, (u, v) => { const z = near + 0.001 + (back - 0.004 - near) * v, x = (2 * u - 1) * (wing(z) + 0.001); return [x, lower(x, z), z, ...upOf(lower, x, z)]; }), 'paint');
  top(proGrid(40, 18, (u, v) => {
    const x0 = 2 * u - 1, z = front(x0 * wide) + (z1 - front(x0 * wide)) * v, x = x0 * half(z); return [x, hood(x, z), z, ...upOf(hood, x, z)];
  }), 'paint');
  // Rolled lip of the hood, the roof of the duct, its mesh.
  const inside = wide * 0.975, thick = (x) => Math.min(0.009, rise(x, front(x)) * 0.35);
  (k.parts.carbonBonnet ? out.carbon : out.paint).add(plainUv(proGrid(40, 5, (u, v) => {
    const x = wide * (2 * u - 1), a = v * Math.PI / 2, t = thick(x); return [x, hood(x, front(x)) - t * (1 - Math.cos(a)), front(x) + t * 0.6 * Math.sin(a * 2), 0, Math.cos(a), Math.sin(a) + 0.1];
  }), body));
  out.dark.add(proGrid(28, 2, (u, v) => { const x = inside * (2 * u - 1); return [x, hood(x, front(x)) - thick(x) - 0.001, front(x) - 0.12 * v, 0, -1, 0]; }));
  const mesh = proGrid(28, 3, (u, v) => { const x = inside * (2 * u - 1), z = front(x) - 0.042, lo = lower(x, z), hi = hood(x, front(x)) - thick(x); return [x, lo + (hi - lo) * v, z, 0, 0, 1]; }), q = mesh.attributes.uv;
  k.art('grille');
  for (let i = 0; i < q.count; i++) q.setXY(i, q.getX(i) * 6, q.getY(i) * 0.75);
  out.grille.add(mesh);
}

/**
 * Air outlet on each side of the bonnet: a slanted opening with a rounded edge and `n` black vanes that rise to the rear. `c`: corners [x, z], front
 * inner, front outer, rear outer, rear inner. The black below the vanes goes with the open bonnet (`bonnetParts`).
 */
function outlet(k, c, n) {
  const { body, out } = k, ring = [], N = 24, deep = -0.0175, round = 0.014;
  for (let i = 0; i < 4; i++) {
    const p = c[i], to = (q) => { const l = Math.hypot(q[0] - p[0], q[1] - p[1]); return [p[0] + (q[0] - p[0]) * round / l, p[1] + (q[1] - p[1]) * round / l]; }, a = to(c[(i + 3) % 4]), b = to(c[(i + 1) % 4]);
    for (let e = 0; e < N / 4; e++) { const t = e / (N / 4 - 1), u = 1 - t; ring.push([a[0] * u * u + 2 * p[0] * u * t + b[0] * t * t, a[1] * u * u + 2 * p[1] * u * t + b[1] * t * t]); }
  }
  openTop(out.paint, ring);
  const mid = [0, 1].map((a) => c.reduce((s, p) => s + p[a], 0) / 4), at = (u, v, a) => (c[0][a] * (1 - u) + c[1][a] * u) * (1 - v) + (c[3][a] * (1 - u) + c[2][a] * u) * v;
  // The edge of the skin turns down, what comes below is black. Rows: [metres inwards, height, how far the normal looks up].
  const wall = (bucket, rows) => {
    const b = new Bucket();
    for (const [inset, h, look] of rows) for (let i = 0; i <= N; i++) {
      const [x, z] = ring[i % N], l = Math.hypot(x - mid[0], z - mid[1]), nx = (mid[0] - x) / l, nz = (mid[1] - z) / l, X = x + nx * inset, Z = z + nz * inset, s = Math.sqrt(1 - look * look);
      b.vert(X, body.topAt(X, Z) + h, Z, nx * s, look, nz * s, ...body.uvTop(x, z));
    }
    const up = c.reduce((s, [x, z], i) => { const [p, q] = c[(i + 1) % 4]; return s + x * q - p * z; }, 0) < 0;
    for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < N; i++) { const a = j * (N + 1) + i; if (up) b.quad(a, a + 1, a + N + 2, a + N + 1); else b.quad(a, a + N + 1, a + N + 2, a + 1); }
    out[bucket].add(b.build(), true);
  };
  wall('paint', [[0, 0, 1], [0.001, -0.0005, 0.75], [0.002, -0.002, 0.2], [0.0022, -0.006, 0]]);
  wall('bonnetParts', [[0.0022, -0.006, 0], [0.0024, deep, 0]]);
  const side = (u) => 0.015 + 0.97 * u; // vanes: clear of the turned edge
  const sheet = (bucket, v0, v1, h, across) => out[bucket].add(proGrid(6, 6, (u, v) => {
    const w = v0 + (v1 - v0) * v, x = at(across(u), w, 0), z = at(across(u), w, 1), long = c[3][1] - c[0][1], slope = (h(v + 0.01) - h(v - 0.01)) / 0.02 / ((v1 - v0) * long), [nx, ny, nz] = upOf((p, q) => body.topAt(p, q), x, z);
    return [x, body.topAt(x, z) + h(v), z, ...V(nx, ny, nz - ny * slope).normalize().toArray()];
  }), true);
  sheet('bonnetParts', 0, 1, () => deep, (u) => u);
  for (let i = 0; i < n; i++) {
    const v0 = (i + 0.42) / n, v1 = (i + 1) / n - (i === n - 1 ? 0.2 : 0) / n, h = (v) => -0.0145 + 0.0132 * Math.max(0, v) ** 1.3;
    sheet('trim', v0, v1, h, side);
    // Rolled rear edge of the vane, seen from the driver's seat and the chase camera.
    out.trim.add(proGrid(6, 3, (u, v) => { const x = at(side(u), v1, 0), z = at(side(u), v1, 1), a = v * Math.PI / 2; return [x, body.topAt(x, z) - 0.0013 - 0.003 * v, z - 0.0008 * Math.sin(a), 0, Math.cos(a), -Math.sin(a)]; }), true);
  }
}

/**
 * Low black blade along the edge of the boot: a hollow face that rises to a thin edge, a little lower in the middle; its ends wrap round the corners
 * and sink into the skin there.
 */
function blade(k) {
  const { body, out } = k, L = body.outline.length, N = 65, end = 1.06, o = {}, p = V();
  // [outward from the edge of the boot, up]: foot on the deck, hollow face, edge, rear face, underside, root in the skin.
  const wing = [[-0.118, -0.004], [-0.112, 0.0025], [-0.085, 0.0065], [-0.055, 0.0135], [-0.024, 0.0245], [0.004, 0.0375], [0.0205, 0.0475], [0.0245, 0.0488], [0.0268, 0.0465], [0.0272, 0.0385], [0.0245, 0.0325], [0.0135, 0.0185], [0.0085, 0.002], [0.004, -0.022], [-0.06, -0.024]];
  out.trim.add(pressed(N, wing.length, (i, j) => {
    const u = 2 * i / (N - 1) - 1, t = Math.abs(u) ** 0.9, s = L - end * t, here = ease(1, 0.8, t), high = (0.8 + 0.2 * ease(0.2, 0.62, t)) * here, wide = 0.08 + 0.92 * ease(1, 0.6, t), sunk = 0.007 * ease(0.92, 1, t), [off, up] = wing[j];
    body.round(s, Math.PI / 2, p); body.outline.at(s, o);
    const out2 = off * (off < 0 ? wide : here), x = p.x + o.nx * out2, z = p.z + o.nz * out2;
    const y = off < 0 && up > -0.02 ? body.topAt(x, z) : p.y;
    return [x * (Math.sign(u) || 1), y + (up > 0 ? up * high : up) - sunk, z];
  }, wing.map((_, j) => j).slice(1, -2)));
}

/** Tail: a gloss black band in a frame, two light loops a side in it, the plate in a hollow of the bumper, slim reflectors. */
function tail(k, cut) {
  const { body, out } = k, L = body.outline.length, across = (bucket, s, section) => out[bucket].add(body.sweep(L - s, L + s, section, { div: 0.07 }));
  frame(k, cut('band'), 0.042);
  // Frame: stands 2 mm out of the skin and leads 3 cm down to the panel.
  out.trim.add(body.loft(cut('band'), [[1, -0.004, 0.0015], [1, 0.0018, 0.0012], [1, 0.0026, -0.001], [1, 0.0012, -0.006], [1, -0.03, -0.0085]]), true);
  k.patch('gloss', null, [[0, 0.71], [0.915, 0.714], [0.898, 0.866], [0, 0.872]], -0.027, { rear: true, nu: 20, nv: 2 });
  k.picture('tail', 'brawlerTail');
  const y0 = 0.733, y1 = 0.846;
  lightLoop(k, [[0.33, y0], [0.594, y0], [0.594, y1], [0.33, y1]]);
  lightLoop(k, [[0.616, y0], [0.874, y0], [0.862, y1], [0.616, y1]], { turn: true });
  clear(k, { rear: true, round: 0.03, pts: [[0.312, 0.722], [0.888, 0.722], [0.874, 0.857], [0.312, 0.857]] }, 0.0085);
  // Between the loops: three grooves across the panel, a slim reversing lamp at each end of them.
  for (const y of [0.762, 0.789, 0.816]) across('trim', 0.225, [[-0.029, y - 0.0025], [-0.024, y - 0.0015], [-0.024, y + 0.0015], [-0.029, y + 0.0025]]);
  reflector(k, 'reverse', [0.252, 0.276, 0.75, 0.829], { rear: true, off: -0.026 });
  // Plate under two small lamps.
  const hole = cut('plate'), z = body.wall(L, 0.565, -0.03, V()).z;
  recess(k, hole, 0.034);
  out.plate.add(new THREE.PlaneGeometry(0.35, 0.112).rotateY(Math.PI).translate(0, 0.56, z - 0.003));
  proRemap(out.plate, out.plate.size - 4, 'plate', false);
  out.trim.add(roundBox(0.358, 0.12, 0.012, 0.003, 1).translate(0, 0.56, z + 0.0035));
  out.trim.add(roundBox(0.056, 0.011, 0.024, 0.004, 2).translate(0.1, 0.6275, z - 0.01), true);
  const lens = roundBox(0.04, 0.006, 0.015, 0.0025, 2).rotateX(0.35).translate(0.1, 0.6205, z - 0.012), uv = lens.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.75, 1 - 128 / 288); // middle of the lit lens in the lamp picture
  out.head.add(lens, true);
  reflector(k, 'tail', [0.5, 0.71, 0.424, 0.446], { rear: true });
}

/** Exhaust finisher in a wide rounded rectangle: a steel tube with a rolled edge, dark inside; returns its opening. (x, y, z): middle of the opening. */
function finisher(k, x, y, z, w, h) {
  const { out } = k, r = h * 0.42, C = 7, line = [];
  for (const [sx, sy, a0] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]]) for (let e = 0; e < C; e++) { const a = (a0 + e / (C - 1)) * Math.PI / 2; line.push([sx * (w / 2 - r), sy * (h / 2 - r), Math.cos(a), Math.sin(a)]); }
  // [radius of the corners, metres into the car]
  const rows = [[r - 0.002, 0.16], [r, 0.15], [r, 0.012], [r - 0.0008, 0.005], [r - 0.003, 0.0008], [r - 0.006, 0], [r - 0.009, 0.0015], [r - 0.0105, 0.006], [r - 0.011, 0.02], [r - 0.012, 0.12]];
  const g = loftRings(rows.length, line.length, (i, j) => { const [cx, cy, nx, ny] = line[j], [q, deep] = rows[i]; return [x + cx + nx * q, y + cy + ny * q, z + deep]; });
  out.chrome.add(g);
  out.dark.add(new THREE.PlaneGeometry(w - 0.02, h - 0.02).rotateY(Math.PI).translate(x, y, z + 0.075));
  return V(x, y, z);
}

/** Black lower piece of the tail: fins in the middle, a wide opening on each side; returns the exhaust tips. */
function lower(k, cut) {
  const { body, d, out } = k, L = body.outline.length, kind = k.parts.exhaust;
  recess(k, cut('valance'), 0.12, { walls: 'dark' });
  recess(k, cut('outlet'), 0.085);
  for (const name of ['valance', 'outlet']) out.trim.add(body.loft(cut(name), [[1, -0.004, 0.0085], [1, 0.0028, 0.0075], [1, 0.0042, 0.005], [1, 0.0036, 0.001], [1, 0.001, -0.0015], [1, -0.03, -0.003]]), true);
  // Fins: slim plates that come out of the opening and hang below the edge.
  for (const x of kind === 'center' ? [0.215, 0.305] : [0.055, 0.165, 0.275]) {
    const face = body.wall(L - x, 0.24, 0, V()).z;
    out.trim.add(pressed(6, 4, (i, j) => {
      const u = i / 5, z = face + 0.3 - 0.312 * u, hi = 0.315, lo = d.sill + 0.004 + 0.012 * u - 0.026 * Math.sin(Math.PI * u); return [x + [0.0035, -0.0035, -0.0035, 0.0035][j], j < 2 ? hi : lo, z + (j < 2 ? 0.05 * u : 0)];
    }), true);
  }
  // A tray just inside the lower edge of the skin closes the piece from below.
  const s0 = body.outline.sAtZ(-d.axle - d.arch - 0.24), q = V();
  out.trim.add(proGrid(2, 14, (u, v) => { body.wall(s0 + (L - s0) * v, d.sill + 0.004, -0.004, q); return [q.x * (1 - 2 * u), q.y, q.z, 0, -1, 0]; }));
  const face = (x) => body.wall(L - x, 0.3, 0, V()).z, ring = (x, r) => exhaust(out.chrome, out.dark, x, 0.301, face(Math.abs(x)) - 0.012, r);
  if (kind === 'quad') return [0.518, 0.642].flatMap((x) => [ring(x, 0.0405), ring(-x, 0.0405)]);
  if (kind === 'center') return [ring(0.066, 0.046), ring(-0.066, 0.046)];
  return [1, -1].map((side) => finisher(k, 0.578 * side, 0.301, face(0.578) - 0.01, 0.245, 0.074));
}

/** Fuel cap on the left quarter: a polished ring let into the skin, in it a knurled cap with a hinge and a black middle. */
function fuelCap(k, z, y, r) {
  const { body, out } = k, s = body.outline.sAtZ(z), p = body.wall(s, y, 0, V()), n = body.wallNormal(s, y, V()), turn = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), n);
  const put = (g) => g.applyQuaternion(turn).translate(p.x, p.y, p.z), lathe = (pts, seg = 44) => put(new THREE.LatheGeometry(pts.map(([a, b]) => new THREE.Vector2(a * r, b)), seg));
  out.chrome.add(lathe([[1.0, -0.016], [1.0, 0.002], [0.985, 0.0042], [0.955, 0.0052], [0.9, 0.0045], [0.865, 0.002], [0.85, -0.006]]));
  out.dark.add(lathe([[0.87, 0.0015], [0.0001, 0.0015]], 28));
  const teeth = 28, rows = [[0.74, 0], [0.74, 0.0105], [0.725, 0.0125]];
  out.chrome.add(put(loftRings(rows.length, teeth * 2, (i, j) => { const a = j / teeth * Math.PI, q = rows[i][0] * r - (j % 2 ? 0.0009 : 0); return [Math.cos(a) * q, rows[i][1], Math.sin(a) * q]; })));
  out.chrome.add(lathe([[0.715, 0.0121], [0.68, 0.014], [0.6, 0.015], [0.5, 0.0155], [0.47, 0.0142], [0.44, 0.0135]]));
  out.trim.add(lathe([[0.455, 0.0136], [0.3, 0.0146], [0.0001, 0.015]], 32));
  out.chrome.add(put(roundBox(0.02, 0.009, 0.017, 0.003, 2).translate(0, 0.0045, -r * 0.84)));
}

/** Door handle: a lever in body colour across a hollow pressed into the door (cut `handle`). */
function handle(k, cut) {
  const { body, out } = k, s = cut.pts.map((p) => p[0]), y = cut.pts.map((p) => p[1]), mid = (y[0] + y[2]) / 2, n = 18, p = V();
  out.paint.add(skinUv(body.loft(cut, [[1, 0], [0.97, -0.003], [0.9, -0.012], [0.78, -0.018], [0.4, -0.021], [0.02, -0.021]], { flat: true }), body, (a, b) => [a, b]), true);
  out.paint.add(plainUv(withUv(proSweep(n, 12, (i, j) => {
    const u = i / (n - 1), a = j / 12 * Math.PI * 2, e = Math.sqrt(Math.max(0, 1 - Math.abs(2 * u - 1) ** 12));
    return body.wall(s[0] - 0.007 + (s[1] - s[0] + 0.014) * u, mid + 0.009 + Math.sin(a) * 0.0098 * (0.35 + 0.65 * e), 0.0025 + 0.0045 * e + Math.cos(a) * 0.006, p).toArray();
  })), body), true);
}

/**
 * Door mirrors: a rounded shell in body colour, flatter below, with a black rim, on a black arm that comes out of the plate in the corner of the door window.
 * (x, y, z): middle of the glass, which faces the driver.
 */
function mirrors(k, x, y, z) {
  const { body, cabin, out } = k, w = 0.101, h = 0.06, N = 10, M = 28;
  const edge = Array.from({ length: M }, (_, j) => { const a = j / M * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), f = (v, q) => Math.sign(v) * Math.abs(v) ** q; return [f(c, 0.72) * w + 0.004 * s, f(s, s < 0 ? 0.6 : 0.78) * h + 0.007 * c]; });
  const turn = (g) => g.rotateY(-0.16).translate(x, y, z), long = 0.098;
  out.paint.add(turn(plainUv(withUv(proSweep(N, M, (i, j) => { const t = i / (N - 1) * 0.985, r = Math.cos(t * Math.PI / 2) ** 0.52; return [edge[j][0] * r - 0.014 * t, edge[j][1] * r + 0.002 * t, long * Math.sin(t * Math.PI / 2)]; })), body)), true);
  out.trim.add(turn(proSweep(3, M, (i, j) => [edge[j][0] * [0.99, 0.985, 0.955][i], edge[j][1] * [0.985, 0.975, 0.93][i], [0.002, -0.006, -0.0085][i]])), true);
  const pane = new THREE.Shape(edge.map(([a, b]) => new THREE.Vector2(-a * 0.905, b * 0.86)));
  // Both glasses have uv 0..1 from left to right as the driver sees them, for the picture of js/car/mirrors.js.
  const left = turn(new THREE.ShapeGeometry(pane).rotateY(Math.PI).translate(0, 0, -0.0095)), right = left.clone(), q = right.attributes.position, m = right.attributes.normal, ix = right.index.array;
  for (let i = 0; i < q.count; i++) { q.setX(i, -q.getX(i)); m.setX(i, -m.getX(i)); }
  for (let i = 0; i < ix.length; i += 3) [ix[i + 1], ix[i + 2]] = [ix[i + 2], ix[i + 1]];
  out.mirror.add(fitGlass(left)).add(fitGlass(right));
  out.trim.add(mirrorPlate(cabin, [[0.17, 0.988, 0.01], [0.015, 1.06, 0.006], [0.015, 0.988, 0.006]]), true);
  // Arm: black, because paint this close to the sill is cut away in the driver's view; oval, wider and flatter where it stands on the plate.
  const R = 16, foot = Array.from({ length: R }, (_, j) => { const a = j / R * Math.PI * 2; return onGlass(cabin, ...sideOfGlass(cabin, 0.078 + Math.cos(a) * 0.044, 1.011 + Math.sin(a) * 0.0175), 0.004).toArray(); });
  out.trim.add(proSweep(8, R, (i, j) => {
    const t = i / 7, a = j / R * Math.PI * 2, from = [x - w * 0.62, y - h * 0.5 + Math.sin(a) * 0.019, z + 0.05 + Math.cos(a) * 0.036];
    return from.map((v, c) => v + (foot[j][c] - v) * (c === 1 ? t * t * (3 - 2 * t) : t));
  }), true);
}

/** Aerial: a small fin in body colour at the rear edge of the roof. */
function fin(k, z) {
  const { body, cabin, out } = k, N = 12, M = 14;
  out.paint.add(plainUv(withUv(proSweep(N, M, (i, j) => {
    const u = i / (N - 1), a = j / M * Math.PI * 2, r = Math.cos(u * Math.PI / 2) ** 0.7, at = z - 0.045 * u, c = Math.cos(a);
    return [Math.sin(a) * 0.017 * r * (1 - 0.4 * u), cabin.roofAt(0, z) - 0.004 + 0.046 * Math.sin(u * Math.PI / 2 * 0.97), at + c * (c > 0 ? 0.075 : 0.042) * r];
  })), body));
}

/** Livery: race number on doors and bonnet, sponsors, sun strip. All of them lie on the sticker sheet. */
function stickers(k) {
  proSticker(k, 'number', 0.24, -0.2, 0.4, 0.735);
  proSticker(k, 'torqwerk', 0.42, 0.02, 0.795, 0.852);
  proSticker(k, 'sideways', -0.24, -0.5, 0.36, 0.42);
  proSticker(k, 'moonshift', -1.89, -2.13, 0.605, 0.654);
  proTopSticker(k, 'number', 0.36, 2.1, 1.8);
  proBanner(k);
}

/** Everything on the Brawler besides skin, glasshouse and seats; returns the exhaust tips. `k`: the kit of buildModel() (model.js). */
export function buildBrawler(k) {
  const { body, d, out } = k, p = k.parts, cut = (name) => d.cuts.find((c) => c.name === name), at = (z) => body.outline.sAtZ(z);
  stickers(k); // first: the plate lies on their sheet
  nose(k, cut);
  const front = k.as('carbonFront'), wing = k.as('carbonWing');
  if (p.front === 'splitter') { splitter(front, 0.234, 1.12, 0.45); canards(front); } else chin(front, p.front === 'deep');
  if (p.bonnet === 'stock') { hoodScoop(k); outlet(k, [[0.52, 1.33], [0.7, 1.27], [0.7, 1.11], [0.52, 1.17]], 3); }
  if (p.bonnet === 'vented') outlet(k, [[0.505, 1.5], [0.69, 1.42], [0.69, 1.08], [0.505, 1.16]], 6);
  sill(k);
  tail(k, cut);
  if (p.wing === 'stock') blade(wing);
  else if (p.wing === 'race') proWing(wing);
  reflector(k, 'lampAmber', [at(2.06), at(1.915), 0.462, 0.488]);
  reflector(k, 'tail', [at(-2.0), at(-2.14), 0.524, 0.549]);
  fuelCap(k, -1.83, 0.853, 0.056);
  handle(k, cut('handle'));
  mirrors(k, 0.965, 1.05, 0.15);
  fin(k, -1.12);
  cowl(k);
  screenWipers(k, [{ root: 66, from: 72, to: 14, t0: 0.105, t1: 0.145 }, { root: 2, from: 10, to: -52, t0: 0.105, t1: 0.14 }]);
  out.bonnetParts.add(roundBox(0.022, 0.009, 0.026, 0.004, 2).rotateX(0.07).translate(0.26, body.topAt(0.26, 0.82) + 0.004, 0.82), true); // washer jets
  return lower(k, cut);
}
