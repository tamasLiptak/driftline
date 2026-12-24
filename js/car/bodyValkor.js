// The Valkor's own parts on top of its skin (DESIGNS.valkor): tall twin grilles with bars, slim lamps with brackets of light, carbon splitter,
// skirts, roof and mirrors, vents behind the front wheels, light bars at the tail, a diffuser with four pipes, its own chevron badge.
import * as THREE from 'three';
import { roundBox } from './shell.js';
import { ATLAS_DECALS } from './paint.js';
import { handles, mirrors, plate } from './bodyRaijin.js';
import { proGrid, proSweep } from './solids.js';
import { bracketLamp, clear, lightLine, shell } from './lamps.js';
import { banner, cowl, decal, frontLip, plainUv, pressed, proWing, recess, scoop, screenWipers, skinUv, splitter, withUv } from './bodyParts.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
/** 0 at a, 1 at b, soft at both ends. */
const ease = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Way along s that an opening takes at height y: [from, to]. */
function spanAt(cut, y) {
  const s = [];
  cut.pts.forEach(([s0, y0], i) => { const [s1, y1] = cut.pts[(i + 1) % cut.pts.length]; if (y0 > y !== y1 > y) s.push(s0 + (s1 - s0) * (y - y0) / (y1 - y0)); });
  return [Math.min(...s), Math.max(...s)];
}

/** Place on the flank without its creases, `off` metres out. */
function smooth(body, s, y, off) {
  const F = body.frame(s), o = F.o, k = body.insetAt(F, y, true) - off;
  return [o.x - o.nx * k, y, o.z - o.nz * k];
}

/** Place `inset` metres inside the outline: for parts that bridge the hollows of the skin. */
function from(body, s, y, inset) {
  const o = body.outline.at(s, {});
  return [o.x - o.nx * inset, y, o.z - o.nz * inset];
}

/** Rounded frame that stands proud of the skin around an opening and turns into it. */
const rim = (k, cut, bucket, wide, high) => k.out[bucket].add(k.body.loft(cut, [[1, -0.001, wide], [1, high * 0.7, wide * 0.9], [1, high, wide * 0.55], [1, high * 0.8, wide * 0.1], [1, 0, -0.002], [1, -0.03, -0.004]]), true);

/** Two tall grilles side by side: black frames, a deep black hollow, pairs of slim bars across, a camera panel in the middle. */
function grilles(k, cut) {
  const { body, out } = k;
  recess(k, cut, 0.085, { edge: 0.006, walls: 'dark' });
  rim(k, cut, 'gloss', 0.008, 0.006);
  for (const y of [0.3, 0.36, 0.42, 0.552, 0.612, 0.67]) {
    const [a, b] = spanAt(cut, y);
    // Each bar is a pair of blades that rise to the front, their ends inside the walls.
    for (const h of [-0.0095, 0.0095]) out.trim.add(body.sweep(a - 0.004, b + 0.004, [[-0.013, y + h - 0.0045], [-0.008, y + h - 0.0022], [-0.0075, y + h + 0.0014], [-0.0115, y + h + 0.004], [-0.028, y + h + 0.003], [-0.028, y + h - 0.003]], { div: 0.045 }), true);
  }
  const [a, b] = spanAt(cut, 0.486);
  out.trim.add(body.sweep(a - 0.004, b + 0.004, [[-0.018, 0.46], [-0.012, 0.465], [-0.012, 0.505], [-0.019, 0.511], [-0.03, 0.508], [-0.03, 0.46]], { div: 0.045 }), true);
}

/** The car's badge: a black shield with a rim and a chevron of bright metal, facing `n` at `p`, `r` high and wide. */
function badge(k, p, n, r) {
  const { out } = k, turn = (g) => g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), n)).translate(p.x, p.y, p.z);
  const ring = [[-0.86, 0.78], [0.86, 0.78], [0.9, 0.1], [0, -1], [-0.9, 0.1]].reverse(), disc = (a, z0, z1) => proSweep(2, 5, (i, j) => [ring[j][0] * r * a, ring[j][1] * r * a, i ? z1 : z0]).toNonIndexed();
  const flat = (g) => { g.computeVertexNormals(); return g; };
  out.chrome.add(turn(flat(disc(1, -0.004, 0.0024)))); out.gloss.add(turn(flat(disc(0.88, 0, 0.0032))));
  for (const s of [1, -1]) out.chrome.add(turn(roundBox(r * 0.2, r * 1.12, 0.004, 0.0008, 1).rotateZ(-s * 0.5).translate(s * r * 0.31, -r * 0.02, 0.0036)));
}

/** Lower lip of the bumper in body colour: it stands out under the grilles and the intakes and runs into the cheeks beside them. */
function lip(k) {
  const { body, out } = k, N = 65, end = 0.78;
  const g = pressed(N, 7, (i, j) => {
    const s = end * (1 - 2 * i / (N - 1)), a = Math.abs(s), e = ease(0.7, end, a), up = 0.012 * ease(0.35, 0.68, a) * (1 - e);
    const [inset, y] = [[0.09, 0.262], [0.014, 0.259], [0.006, 0.254], [0.003, 0.24], [0.006, 0.206], [0.02, 0.199], [0.08, 0.196]][j];
    return from(body, s, y + up, inset + 0.03 * e);
  }, [2, 3, 5]);
  out.paint.add(skinUv(g, body, () => [0.5, 0.3]));
}

/** Carbon splitter: a blade under the lip from one wheel to the other, deeper towards the corners, where it turns up into a small fin. */
function chin(k) {
  const { body, d, out } = k, end = body.outline.sAtZ(d.axle + d.arch + 0.006), N = 73;
  const blade = (i, j) => {
    const s = end * (2 * i / (N - 1) - 1), a = Math.abs(s), e = ease(0.5, 0.86, a), o = 0.012 * e + 0.004 * ease(end, end - 0.2, a);
    const [inset, y] = [[0.06, 0.203], [0.012, 0.202], [0.004, 0.198 + 0.002 * e], [-0.004 - o, 0.18 + 0.004 * e], [-0.013 - o, 0.172 + 0.006 * e], [-0.015 - o, 0.166 + 0.006 * e], [-0.011 - o, 0.154 + 0.006 * e], [0.13, 0.15]][j];
    return from(body, s, y, inset);
  };
  out.carbon.add(pressed(N, 8, blade, [2, 3, 5]));
  // Fin at each corner: stands on the end of the blade and leans against the bumper.
  out.carbon.add(pressed(9, 4, (i, j) => { const u = i / 8, s = 0.965 + (end - 0.008 - 0.965) * u, h = 0.012 + 0.088 * ease(0, 1, u); return from(body, s, [0.165, 0.165, 0.176 + h, 0.176 + h][j], [0.02, -0.018 - 0.006 * u, -0.004 - 0.006 * u, 0.012][j]); }), true);
}

/** Sill between the wheels: a black step under the door and a carbon blade that stands out and rises at its rear end. */
function skirt(k) {
  const { body, d, out } = k, end = d.axle - d.arch - 0.006, N = 33, at = (z) => body.outline.sAtZ(z);
  out.gloss.add(pressed(N, 6, (i, j) => { const z = end * (1 - 2 * i / (N - 1)), [off, y] = [[-0.04, 0.252], [0.003, 0.252], [0.008, 0.245], [0.012, 0.2], [0.006, 0.172], [-0.06, 0.166]][j]; return smooth(body, at(z), y, off); }, [2, 3]), true);
  out.carbon.add(pressed(N, 7, (i, j) => {
    const u = i / (N - 1), z = end * (1 - 2 * u), wide = ease(0, 0.12, u) * (1 - 0.35 * ease(0.93, 1, u)), up = 0.022 * ease(0.62, 1, u);
    const [off, y] = [[0, 0.196], [0.02 + 0.01 * wide, 0.192], [0.026 + 0.03 * wide, 0.18 + up], [0.03 + 0.031 * wide, 0.174 + up], [0.028 + 0.029 * wide, 0.165 + up], [0.012, 0.156], [-0.05, 0.156]][j];
    return smooth(body, at(z), y, off);
  }, [1, 3]), true);
}

/** Air outlet behind the front wheel: a slanted black hollow in a slim frame with two blades across. */
function vent(k, cut) {
  const { body, out } = k;
  recess(k, cut, 0.045, { edge: 0.006, walls: 'gloss' });
  rim(k, cut, 'gloss', 0.009, 0.006);
  for (const y of [0.7]) { const [a, b] = spanAt(cut, y); out.trim.add(body.sweep(a - 0.002, b + 0.002, [[-0.006, y - 0.006], [-0.001, y], [-0.003, y + 0.014], [-0.03, y + 0.017], [-0.03, y - 0.004]], { div: 0.02 }), true); }
}

/** Folded cheek of the bumper: a sharp ridge from the fold under the lamp down to the outer tip of the intake, flat towards the slit. */
function cheek(k) {
  const { body, out } = k, ridge = [[0.572, 0.548], [0.634, 0.436], [0.697, 0.334], [0.703, 0.285], [0.69, 0.24]], far = [[0.86, 0.545], [0.875, 0.42], [0.88, 0.32], [0.88, 0.28], [0.87, 0.236]];
  const on = (list, t) => { const i = Math.min(list.length - 2, Math.floor(t * (list.length - 1))), f = t * (list.length - 1) - i; return list[i].map((v, a) => v + (list[i + 1][a] - v) * f); }, p = V();
  const across = [[-0.007, -0.002], [-0.0055, 0.0004], [-0.0008, 0.92], [0.0008, 0.985], [0.004, 1], [0.012, 0.94]], at = (u, j) => {
    const a = on(ridge, u), b = on(far, u), h = 0.02 * ease(0, 0.45, u) * (1 - 0.6 * ease(0.8, 1, u));
    if (j < across.length) return [a[0] + across[j][0], a[1], across[j][1] * (j < 2 ? 1 : h)];
    const f = (j - across.length + 1) / 8; return [a[0] + 0.012 + (b[0] - a[0] - 0.012) * f, a[1] + (b[1] - a[1]) * f, 0.94 * h * (1 - f) ** 1.6 + 0.0002];
  };
  const J = across.length + 8, g = proGrid(29, J, (u, v) => { const [s, y, off] = at(u, Math.round(v * (J - 1))); body.wall(s, y, off, p); return [p.x, p.y, p.z, 0.3, 0, 1]; });
  g.computeVertexNormals();
  out.paint.add(skinUv(g, body, (u, v) => at(u, Math.round(v * (J - 1)))), true);
}

/** Tail lamp: a smoked housing with a bar of light that runs level from the plate and kicks up at the corner, a second dim one above it. */
function tail(k, cut) {
  const { body, out } = k, at = { rear: true, round: 0.014, wide: 0.03, high: 0.012, set: 0.02 };
  shell(k, cut, 0.036);
  lightLine(k, 'tail', [[0.36, 0.897], [0.5, 0.868], [0.702, 0.853]], at);
  // The bar runs along the lower edge, climbs before the corner and goes on to the flank.
  lightLine(k, 'tail', [[0.72, 0.852], [0.835, 0.832], [0.955, 0.834], [1.02, 0.876], [1.075, 0.915], [1.122, 0.915]], { ...at, wide: 0.036, round: 0.014 });
  // Reversing lamp and indicator: a row of flat cells under the smoked cover.
  for (const [bucket, a, b] of [['reverse', 0.52, 0.69], ['lampAmber', 0.735, 0.93]]) out[bucket].add(body.sweep(body.outline.length - b, body.outline.length - a, [[-0.022, 0.9], [-0.0165, 0.902], [-0.0165, 0.914], [-0.022, 0.916]], { div: 0.03 }), true);
  // The black joint where the lamp of the boot lid meets the one of the body.
  out.gloss.add(body.sweep(body.outline.length - 0.7145, body.outline.length - 0.7075, [[-0.034, 0.842], [-0.0005, 0.842], [-0.0005, 0.942], [-0.034, 0.942]]), true);
  clear(k, { ...cut }, -0.0008);
}

/** Lip on the edge of the boot in carbon: low in the middle, a little higher at the ends. */
function ducktail(k) {
  const { body, out } = k, N = 41, half = 0.63, edge = (x) => -2.414 + 0.13 * Math.abs(x / half) ** 2.6;
  out.carbon.add(pressed(N, 6, (i, j) => {
    const x = half * (1 - 2 * i / (N - 1)), a = Math.abs(x) / half, z = edge(x), h = (0.024 + 0.008 * ease(0.25, 0.7, a)) * (1 - ease(0.9, 1, a) * 0.8), run = 0.13 * (1 - 0.45 * a ** 6), top = (q) => body.topAt(x, q);
    return [[x, top(z + run) - 0.003, z + run], [x, top(z + run * 0.45) + h * 0.36, z + run * 0.45], [x, top(z) + h, z - 0.026], [x, top(z) + h - 0.007, z - 0.028], [x, top(z) + 0.002, z - 0.004], [x, top(z + run * 0.5) - 0.012, z + run * 0.5]][j];
  }, [1]));
}

/** Lower tail: a black frame with a carbon diffuser of upright fins, four pipes, black wings out to the wheels. */
function diffuser(k, cut) {
  const { body, d, out } = k, L = body.outline.length, zR = d.outline[d.outline.length - 1][1], end = body.outline.sAtZ(-d.axle - d.arch - 0.006);
  recess(k, cut, 0.12, { edge: 0.004, walls: 'dark' });
  out.gloss.add(body.loft(cut, [[1, -0.003, 0.03], [1, 0.006, 0.028], [1, 0.0085, 0.023], [1, 0.0085, 0.004], [1, 0.005, 0], [1, -0.035, -0.004]]), true);
  // Panel in the middle and slanted ones beside the pipes, between them four fins that reach under the car.
  const lean = (y) => zR + 0.012 + 0.17 * ease(0.47, 0.19, y);
  out.carbon.add(proGrid(12, 9, (u, v) => { const x = 0.205 - 0.41 * u, y = 0.488 - 0.3 * v, e = 0.004, m = (lean(y + e) - lean(y - e)) / (2 * e), l = Math.hypot(1, m); return [x, y, lean(y) + 0.02, 0, m / l, -1 / l]; }));
  for (const x of k.parts.exhaust === 'center' ? [0.255] : [0.065, 0.195]) out.carbon.add(plate(x, 0.008, [[zR + 0.26, 0.18], [zR + 0.12, 0.176], [zR + 0.06, 0.19], [zR + 0.012, 0.3], [zR + 0.002, 0.42], [zR + 0.004, 0.484], [zR + 0.09, 0.484]], 0.014), true);
  const tray = (z) => 0.152 + 0.05 * Math.max(0, (zR + 0.42 - z) / 0.42) ** 2;
  out.trim.add(proGrid(2, 8, (u, v) => { const z = zR + 0.42 - 0.37 * v; return [0.56 - 1.12 * u, tray(z) + 0.02, z, 0, -1, 0]; }));
  // Black corner from the frame round to the wheel, with a small ledge.
  out.gloss.add(pressed(25, 7, (i, j) => {
    const s = L - 0.7 + (end - L + 0.7) * i / 24, t = i / 24, top = 0.385 - 0.04 * ease(0, 0.8, t), [off, y] = [[-0.03, top], [0.004, top - 0.001], [0.009, top - 0.012], [0.012, 0.3], [0.03, 0.268], [0.03, 0.238], [-0.05, 0.19]][j];
    return smooth(body, s, y, off * (j > 0 && j < 6 ? 0.4 + 0.6 * ease(0, 0.2, t) : 1));
  }, [2, 4]), true);
}

/** Exhaust pipe: a round black sleeve with a bright rolled edge; returns its tip. */
function pipe(k, x, y, z, r) {
  const turn = (pts, seg) => new THREE.LatheGeometry(pts.map(([a, b]) => new THREE.Vector2(a, b)), seg).rotateX(-Math.PI / 2).translate(x, y, z);
  k.out.gloss.add(turn([[r * 0.99, -0.22], [r, -0.006]], 28));
  k.out.chrome.add(turn([[r, -0.006], [r * 1.005, -0.002], [r * 0.985, 0.003], [r * 0.93, 0.004], [r * 0.88, 0.001], [r * 0.865, -0.004]], 28));
  k.out.dark.add(turn([[r * 0.865, -0.004], [r * 0.86, -0.12], [0, -0.125]], 24));
  return V(x, y, z);
}

/** Outlet in the bonnet on each side: a black field from the front corners `a` and `b` [x, z] back over `long` metres, with slats in body colour that rise to the rear. */
function slats(k, a, b, long, n = 5) {
  const { body, out } = k, e = 0.006;
  const sheet = (bucket, t0, t1, u0, u1, h) => {
    const at = (u, v) => { const t = t0 + (t1 - t0) * v, x = a[0] + (b[0] - a[0]) * u + 0.02 * t, z = a[1] + (b[1] - a[1]) * u - long * t; return [x, body.topAt(x, z) + h(v), z]; };
    const g = proGrid(10, 6, (u, v) => {
      u = u0 + (u1 - u0) * u;
      const p = at(u, v), du = V(...at(u + e, v)).sub(V(...at(u - e, v))), dv = V(...at(u, v + 0.05)).sub(V(...at(u, v - 0.05))), m = dv.cross(du).normalize();
      return [...p, ...(m.y < 0 ? m.negate() : m).toArray()];
    }), p = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, ...body.uvTop(p.getX(i), p.getZ(i)));
    out[bucket].add(g, true);
  };
  sheet('bonnetParts', 0, 1, 0, 1, () => 0.0016);
  for (let i = 0; i < n; i++) sheet('paint', (i + 0.12) / n, (i + 0.66) / n, 0.035, 0.965, (v) => 0.002 + 0.009 * Math.max(0, v));
}

/** Carbon roof: a sheet on the painted one between the drip mouldings, two shallow troughs along it, and the fin of the aerial. */
function roof(k) {
  const { cabin, d, out } = k, { top, ditch } = d.cabin, half = ditch - 0.004;
  const z0 = (x) => top.front - 0.062 - 0.1 * (x / top.a[0]) ** 2, z1 = (x) => top.rear + 0.066 + 0.16 * (x / top.c[0]) ** 2;
  const y = (x, z) => cabin.roofAt(x, z) + 0.0028 + 0.0045 * ease(0.31, 0.25, Math.abs(x)) * ease(z0(x), z0(x) - 0.14, z) * ease(z1(x), z1(x) + 0.14, z), e = 0.004;
  out.carbon.add(proGrid(45, 22, (u, v) => { const x = half * (1 - 2 * u), z = z0(x) + (z1(x) - z0(x)) * v, l = V(y(x - e, z) - y(x + e, z), 2 * e, y(x, z - e) - y(x, z + e)).normalize(); return [x, y(x, z), z, l.x, l.y, l.z]; }));
  // At both ends it rolls over the edge down to the glass, so that screen, roof and rear window read as one dark sweep.
  const N = cabin.columns, a = V();
  for (const end of [0, 1]) {
    const at = (m) => (end ? N - m : m), sill = end ? 0.981 : 0.984;
    // Every row keeps its |x|, also round the corner of the glasshouse, so that the sheet has a straight edge.
    const on = (g, x) => { let lo = 0, hi = N / 3; for (let q = 0; q < 20; q++) { const m = (lo + hi) / 2; if (g < 0) cabin.point(at(m), sill, a); else cabin.edge(at(m), g, a); if (Math.abs(a.x) < x) lo = m; else hi = m; } return a; };
    out.carbon.add(pressed(25, 8, (i, j) => {
      const x = half * (1 - i / 12) * (end ? -1 : 1), z = end ? z1(x) : z0(x);
      if (j < 7) { on(j ? (j - 1) / 5 : -1, Math.abs(x)); return [x, a.y + 0.0026, a.z + (end ? -0.0012 : 0.0012)]; }
      const Z = z + (end ? 0.012 : -0.012); return [x, cabin.roofAt(x, Z) + 0.0008, Z];
    }, [1, 2, 3, 4, 5, 6]));
  }
  const zA = -0.98, foot = cabin.roofAt(0, zA) + 0.004;
  out.gloss.add(pressed(9, 6, (i, j) => { const u = i / 8, z = zA + 0.085 - 0.165 * u, h = 0.05 * u ** 1.5 * (1 - ease(0.93, 1.1, u)), w = 0.017 * Math.sin(Math.PI * Math.min(0.94, 0.1 + u * 0.72)); const [x, up] = [[-w, -0.012], [-w * 0.9, 0.004], [-w * 0.3, 0.004 + h], [w * 0.3, 0.004 + h], [w * 0.9, 0.004], [w, -0.012]][j]; return [x, foot + up - 0.06 * (u - 0.5) * 0.4, z]; }, [1, 2, 3, 4]));
}

/** Everything on the Valkor besides skin, glasshouse and seats; returns the exhaust tips. `k`: the kit of buildModel() (model.js). */
export function buildValkor(k) {
  const { body, d, out } = k, L = body.outline.length, p = k.parts, cut = (name) => d.cuts.find((c) => c.name === name);
  // Nose.
  k.picture('head', 'lampHead');
  bracketLamp(k, cut('head'), {
    eyes: [[0.685, 0.678, 0.021], [0.885, 0.708, 0.021]],
    lines: [[[0.578, 0.697], [0.604, 0.65], [0.735, 0.648], [0.778, 0.694]], [[0.806, 0.722], [0.832, 0.672], [0.94, 0.704], [0.985, 0.746]]],
  });
  grilles(k, cut('grille'));
  recess(k, cut('intake'), 0.09, { edge: 0.006, walls: 'dark' });
  // The black field of the intake runs on to the corner of the grille.
  out.gloss.add(body.patch([[0.264, 0.251], [0.378, 0.251], [0.388, 0.409], [0.364, 0.409]], 0.0015, { nu: 6, nv: 6 }), true);
  recess(k, cut('curtain'), 0.05, { walls: 'gloss' });
  cheek(k);
  lip(k);
  const front = k.as('carbonFront'), wing = k.as('carbonWing');
  if (p.front === 'stock') chin(k);
  else if (p.front === 'deep') { chin(k); frontLip(front, 0.196, body.outline.sAtZ(d.axle + d.arch + 0.03)); }
  else splitter(front, 0.214, 0.9, 0.4);
  badge(k, body.wall(0, 0.728, 0.002, V(0, 0, 0)).clone(), body.wallNormal(0, 0.728, V(0, 0, 0)).clone(), 0.024);
  // Flanks.
  vent(k, cut('vent'));
  skirt(k);
  handles(k, cut('handle'));
  mirrors(k, 0.975, 1.045, 0.4, 'carbon');
  // Tail.
  k.picture('tail', 'valkorTail');
  tail(k, cut('tail'));
  // Number plate in the hollow of the boot lid, in a black frame.
  out.gloss.add(roundBox(0.436, 0.124, 0.05, 0.008, 2).translate(0, 0.795, body.wall(L, 0.795, -0.009, V(0, 0, 0)).z));
  k.plate('VLK-006', 0.795, -1, 0.42, 0.108, 0.0175);
  const at = body.wall(L, 0.972, 0.002, V(0, 0, 0)).clone();
  badge(k, at, body.wallNormal(L, 0.972, V(0, 0, 0)).clone(), 0.032);
  diffuser(k, cut('valance'));
  // Upright red reflectors at the corners of the bumper.
  const slit = [[0.878, 0.605], [0.91, 0.4]];
  lightLine(k, 'gloss', slit, { rear: true, round: 0.04, wide: 0.034, high: 0.0045, set: 0 });
  lightLine(k, 'tail', slit.map(([s, y], i) => [s, y + (i ? 0.012 : -0.012)]), { rear: true, round: 0.04, wide: 0.016, high: 0.0085, set: 0, across: () => [0.97, 0.25] });
  if (p.wing === 'stock') ducktail(wing);
  else if (p.wing === 'race') proWing(wing, { span: 1.66, zLE: -2.13, yLE: 1.33, x: 0.42, sticker: false });
  // Bonnet and glass.
  k.art('grille'); // also without the scoop: the material of the mesh is made only once, with the first parts
  if (p.bonnet === 'vented') slats(k, [0.4, 1.6], [0.56, 1.56], 0.27);
  else if (p.bonnet === 'scoop') scoop(k, { half: 0.24, z0: 1.6, z1: 1.02, h: 0.062 });
  cowl(k);
  screenWipers(k, [{ root: 66, from: 72, to: 14, t0: 0.09, t1: 0.125 }, { root: 2, from: 10, to: -52, t0: 0.09, t1: 0.12 }]);
  roof(k);
  banner(out.sticker, k.cabin, 0.84, 0.94, 72, ATLAS_DECALS.banner);
  decal(out.sticker, body, 0.45, -0.15, 0.6, 0.644, ATLAS_DECALS.wing);
  const pipes = { stock: [[0.275, 0.046], [0.392, 0.046]], big: [[0.335, 0.064]], center: [[0.07, 0.05], [0.195, 0.05]] }[p.exhaust];
  return pipes.flatMap(([x, r]) => [1, -1].map((s) => pipe(k, s * x, 0.312, -2.47 + 0.05 * (x / 0.55) ** 2, r)));
}
