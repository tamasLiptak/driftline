// Assembles the body of one car from analytic surfaces, patches and small solid parts.
import * as THREE from 'three';
import { Body, Bucket, buildCabin, roundBox } from './shell.js';
import { DESIGNS } from './designs.js';
import { paintTexture, ART } from './paint.js';
import { interiorTextures, metricUv } from './interiorTextures.js';

/** Boxes that close the car from below and behind the wheels. */
function underbody(b, d) {
  const inner = d.size.trackWidth / 2 - d.tireWidth / 2 - 0.05;
  const zF = d.outline[0][1], zR = d.outline[d.outline.length - 1][1], lo = d.sill - 0.02;
  const box = (w, y0, y1, z0, z1) => b.add(new THREE.BoxGeometry(w * 2, y1 - y0, z1 - z0).translate(0, (y0 + y1) / 2, (z0 + z1) / 2));
  box(inner, lo, d.topY[d.topY.length - 1][1] - 0.12, zR + 0.16, zF - 0.16);
  const wide = d.halfWidth - 0.1, gap = d.arch + 0.02;
  box(wide - 0.08, lo, 0.45, d.axle + gap, zF - 0.2);
  box(wide, lo, 0.45, -d.axle + gap, d.axle - gap);
  box(wide - 0.06, lo, 0.45, zR + 0.2, -d.axle - gap);
}

/**
 * Bucket seats (cloth centres, leather bolsters, harness belts) and, on the Kaido, a cage; visible through the glass.
 * Dash, doors, console and steering wheel are the cockpit (cockpit.js); this returns the measurements it is built
 * from, all in body space.
 */
function interior(out, body, cabin, d, id) {
  const b = out.interior, cloth = out.seatCloth, accent = out.seatAccent, cage = out.cage;
  const belt = body.topAt(0, -0.3), seatZ = d.cabin.top.a[1] - 0.42, head = d.size.height;
  const floor = d.topY[d.topY.length - 1][1] - 0.12; // top of the dark core under the cabin
  const uv = (g) => metricUv(g, 9);
  for (const x of [0.34, -0.34]) {
    b.add(uv(roundBox(0.48, 0.12, 0.5, 0.05, 3).rotateX(0.08).translate(x, floor + 0.08, seatZ + 0.2)));       // cushion
    cloth.add(uv(roundBox(0.3, 0.03, 0.42, 0.014, 2).rotateX(0.08).translate(x, floor + 0.14, seatZ + 0.2)));  // cushion insert
    const lo = floor + 0.1, hi = head - 0.27, mid = (lo + hi) / 2, back = seatZ - 0.05 - (hi - lo) * 0.1;
    b.add(uv(roundBox(0.48, hi - lo, 0.13, 0.05, 3).rotateX(-0.2).translate(x, mid, back))); // back
    cloth.add(uv(roundBox(0.3, hi - lo - 0.12, 0.03, 0.014, 2).rotateX(-0.2).translate(x, mid + 0.02, back + 0.065)));  // back insert
    for (const s of [1, -1]) {
      b.add(uv(roundBox(0.075, hi - lo - 0.05, 0.19, 0.035, 3).rotateX(-0.2).translate(x + s * 0.22, mid, seatZ - 0.03 - (hi - lo) * 0.1))); // bolsters
      b.add(uv(roundBox(0.07, 0.1, 0.46, 0.035, 3).rotateX(0.08).translate(x + s * 0.205, floor + 0.15, seatZ + 0.2)));                        // thigh bolsters
      // Harness: two shoulder straps over the back and the seat edge.
      accent.add(roundBox(0.045, hi - lo - 0.1, 0.008, 0.003, 1).rotateX(-0.2).translate(x + s * 0.07, mid + 0.03, back + 0.085));
    }
    accent.add(roundBox(0.3, 0.012, 0.012, 0.004, 1).rotateX(-0.2).translate(x, hi - 0.04, back + 0.06)); // top stripe
    b.add(uv(roundBox(0.25, 0.17, 0.1, 0.045, 3).rotateX(-0.15).translate(x, head - 0.17, seatZ - 0.12)));
  }
  if (id !== 'kaido86') return seatMeasures(cabin, d, belt, seatZ, head, floor);
  const tube = (pts) => cage.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), false, 'catmullrom', 0.15), 24, 0.018, 7), false);
  const zb = seatZ - 0.22, top = cabin.roofAt(0.4, zb) - 0.07, xt = d.cabin.top.c[0] - 0.06, xb = d.cabin.base.c[0] - 0.1;
  tube([[xb, belt, zb], [xt, top, zb], [-xt, top, zb], [-xb, belt, zb]]);
  tube([[xb, belt, zb], [-xt, top, zb]]);
  for (const s of [1, -1]) tube([[xt * s, top, zb], [xb * 0.92 * s, belt + 0.02, zb - 0.72]]);
  return seatMeasures(cabin, d, belt, seatZ, head, floor);
}

/** Where the driver sits, in body space: eye, wheel, dash and door measurements the cockpit is built from. */
function seatMeasures(cabin, d, belt, seatZ, head, floor) {
  // Point on the inside of the cabin at column i (0 = windscreen centre) and height y.
  const N = cabin.columns, v = new THREE.Vector3();
  const at = (i, y) => {
    let lo = 0, hi = 1;
    for (let k = 0; k < 24; k++) { const m = (lo + hi) / 2; if (cabin.point(i, m, v).y < y) lo = m; else hi = m; }
    cabin.point(i, lo, v);
    return [v.x, v.z];
  };
  // The driver's head sits close behind the windscreen header, halfway between header and dash height, so the
  // screen fills about half of the view, as in a real car seen from the seat.
  const header = cabin.point(0, 0.925, new THREE.Vector3());
  const dashTop = belt + 0.03;
  const eye = new THREE.Vector3(0.34, (header.y + dashTop) / 2, header.z - 0.42);
  const dashRear = eye.z + 0.55;
  const outline = [];
  for (let i = 0; i <= N; i += 3) {
    const [x, z] = at(i, dashTop);
    if (z < dashRear) { outline.push([x, dashRear]); break; }
    outline.push([x, z]);
  }
  return {
    eye, header, dashTop, dashRear, outline, floor, belt, seatZ, head,
    wheel: new THREE.Vector3(0.34, dashTop - 0.1, eye.z + 0.48),
    side: at(cabin.sideColumn, belt)[0],          // inner half width at the window sill
    cabin,                                        // the glasshouse: point(column, height), roofAt(x, z), pillarA
    rear: d.cabin.base.c[1],
    // The body's top skin runs under the cabin at sill height. From the seat it is cut away inside this box,
    // which opens the foot well down to the dark core (the floor).
    cutaway: { x: at(cabin.sideColumn, belt)[0] - 0.01, y0: floor - 0.05, y1: belt + 0.06, z0: seatZ - 0.75, z1: dashRear + 0.25 },
  };
}

/** Exhaust pipe opening to the rear; returns the tip position. */
function exhaust(chrome, dark, x, y, z, r) {
  chrome.add(new THREE.LatheGeometry([[r * 0.82, -0.16], [r * 0.82, 0.004], [r, 0.006], [r * 1.02, 0], [r, -0.01], [r * 0.98, -0.2]].reverse().map(([a, b]) => new THREE.Vector2(a, b)), 20)
    .rotateX(-Math.PI / 2).translate(x, y, z));
  dark.add(new THREE.CircleGeometry(r * 0.84, 16).rotateY(Math.PI).translate(x, y, z + 0.06));
  return new THREE.Vector3(x, y, z);
}

function mirrors(paint, glass, dark, body, x, y, z, w, h) {
  for (const s of [1, -1]) {
    paint.add(plainUv(roundBox(w, h, 0.1, 0.04, 4), body).rotateY(-0.12 * s).translate(x * s, y, z));
    glass.add(new THREE.PlaneGeometry(w * 0.82, h * 0.74).rotateY(Math.PI - 0.12 * s).translate(x * s, y, z - 0.053));
    dark.add(roundBox(0.1, 0.03, 0.05, 0.012, 2).rotateZ(0.35 * s).translate((x - w / 2 - 0.02) * s, y - h * 0.36, z + 0.005));
  }
}

/** Flat paint colour: point all UVs of `g` at one clean atlas spot. */
function plainUv(g, body) {
  const [u, v] = body.uvTop(0.58, 1.5), a = g.attributes.uv;
  for (let i = 0; i < a.count; i++) a.setXY(i, u, v);
  return g;
}

const BUILD = {
  kaido86(k) {
    const { body, d, out } = k;
    // Front: square lamps, slatted grille between them, black chin with an intake.
    k.patch('grille', 'slats', [[0, 0.562], [0.43, 0.562], [0.43, 0.682], [0, 0.682]], 0.004, { rep: [6, 1] });
    k.patch('trim', null, [[0.42, 0.552], [0.845, 0.552], [0.845, 0.692], [0.42, 0.692]], 0.002);
    k.patch('head', 'kaidoHead', [[0.435, 0.56], [0.835, 0.56], [0.835, 0.685], [0.435, 0.685]], 0.008, { nu: 20 });
    k.patch('grille', 'grille', [[0, 0.225], [0.5, 0.225], [0.46, 0.335], [0, 0.335]], 0.004, { rep: [5, 1.1] });
    k.patch('lampAmber', null, [[0.56, 0.4], [0.72, 0.4], [0.72, 0.45], [0.56, 0.45]], 0.004);
    out.trim.add(body.sweep(0, 1.02, [[0.035, 0.172], [0.04, 0.188], [0.0, 0.21], [-0.1, 0.2], [-0.1, 0.172]], { taper: 0.12 }), true);
    out.trim.add(body.sweep(0, 0.98, [[0.012, 0.352], [0.014, 0.372], [-0.02, 0.378], [-0.02, 0.346]], { taper: 0.04 }), true);
    // Side skirts.
    const s0 = body.outline.sAtZ(d.axle - d.arch - 0.03), s1 = body.outline.sAtZ(-d.axle + d.arch + 0.03), L = body.outline.length;
    out.trim.add(body.sweep(s0, s1, [[0.018, 0.165], [0.026, 0.2], [0.0, 0.255], [-0.06, 0.255], [-0.06, 0.165]], { taper: 0.1 }), true);
    // Rear: wide lamps with a plate panel between them.
    k.patch('trim', null, [[0, 0.585], [0.83, 0.585], [0.83, 0.745], [0, 0.745]], 0.002, { rear: true, nu: 20 });
    k.patch('tail', 'kaidoTail', [[0.335, 0.6], [0.815, 0.6], [0.815, 0.73], [0.335, 0.73]], 0.007, { rear: true, nu: 20 });
    k.patch('reverse', null, [[0.235, 0.612], [0.318, 0.612], [0.318, 0.718], [0.235, 0.718]], 0.007, { rear: true });
    k.plate('86-DRFT', 0.665, -1, 0.34, 0.11);
    out.trim.add(body.sweep(L - 0.96, L, [[0.012, 0.355], [0.014, 0.378], [-0.02, 0.384], [-0.02, 0.35]], { taper: 0.04 }), true);
    // Ducktail: rises from the hatch edge.
    out.paint.add(plainUv(body.sweep(L - 0.8, L, [[-0.075, 0.84], [-0.035, 0.925], [-0.05, 0.931], [-0.24, 0.886]], { taper: 0, follow: false }), body), true);
    mirrors(out.paint, out.mirror, out.trim, body, 0.885, 0.955, 0.42, 0.17, 0.115);
    for (const s of [1, -1]) out.trim.add(roundBox(0.018, 0.028, 0.15, 0.008, 2).translate(0.822 * s, 0.74, -0.4));
    // Wipers.
    for (const x of [0.28, -0.26]) out.trim.add(roundBox(0.5, 0.012, 0.018, 0.005, 2).rotateY(0.1).rotateX(0.5).translate(x, 0.905, 0.73));
    return [exhaust(out.chrome, out.dark, 0.48, 0.235, -2.16, 0.042)];
  },

  brawlerV8(k) {
    const { body, d, out } = k;
    // Front: one wide dark mouth under an overhanging nose, twin round lamps inside.
    k.patch('grille', 'grille', [[0, 0.545], [0.86, 0.565], [0.84, 0.712], [0, 0.725]], 0.003, { nu: 24, rep: [7, 1.4] });
    k.patch('head', 'brawlerHead', [[0.49, 0.568], [0.82, 0.575], [0.81, 0.705], [0.49, 0.71]], 0.012, { nu: 16 });
    out.chrome.add(body.sweep(0, 0.88, [[0.014, 0.722], [0.018, 0.733], [0.0, 0.74], [-0.02, 0.73]], { taper: 0.03 }), true);
    k.patch('grille', 'grille', [[0, 0.255], [0.62, 0.255], [0.56, 0.4], [0, 0.4]], 0.004, { nu: 18, rep: [5, 1.3] });
    k.patch('lampAmber', null, [[0.95, 0.46], [1.06, 0.46], [1.06, 0.49], [0.95, 0.49]], 0.004);
    out.trim.add(body.sweep(0, 1.14, [[0.07, 0.168], [0.075, 0.182], [0.0, 0.205], [-0.1, 0.2], [-0.1, 0.168]], { taper: 0.2 }), true);
    const s0 = body.outline.sAtZ(d.axle - d.arch - 0.03), s1 = body.outline.sAtZ(-d.axle + d.arch + 0.03), L = body.outline.length;
    out.trim.add(body.sweep(s0, s1, [[0.03, 0.165], [0.042, 0.195], [0.0, 0.27], [-0.06, 0.27], [-0.06, 0.165]], { taper: 0.12 }), true);
    // Rear: full-width dark panel, three upright lamps per side, diffuser, twin pipes.
    k.patch('trim', null, [[0, 0.655], [0.88, 0.665], [0.88, 0.868], [0, 0.872]], 0.003, { rear: true, nu: 24 });
    k.patch('tail', 'brawlerTail', [[0.36, 0.672], [0.86, 0.676], [0.86, 0.858], [0.36, 0.862]], 0.008, { rear: true, nu: 20 });
    k.patch('reverse', null, [[0.46, 0.585], [0.6, 0.585], [0.6, 0.607], [0.46, 0.607]], 0.008, { rear: true });
    k.plate('V8-DRFT', 0.48, -1, 0.36, 0.115);
    k.patch('trim', null, [[0, 0.205], [0.72, 0.205], [0.62, 0.385], [0, 0.385]], 0.003, { rear: true, nu: 18 });
    for (const x of [0.12, 0.3]) for (const s of [1, -1]) out.trim.add(roundBox(0.012, 0.15, 0.2, 0.004, 2).translate(x * s, 0.255, d.outline[d.outline.length - 1][1] + 0.1));
    // Deck spoiler on two feet.
    const zW = -2.36, yW = 1.085;
    for (const s of [1, -1]) out.trim.add(roundBox(0.04, 0.12, 0.13, 0.012, 2).translate(0.56 * s, yW - 0.055, zW + 0.04));
    out.gloss.add(roundBox(1.56, 0.026, 0.21, 0.012, 3).rotateX(0.14).translate(0, yW, zW + 0.01));
    for (const s of [1, -1]) out.gloss.add(roundBox(0.02, 0.075, 0.23, 0.009, 2).rotateX(0.14).translate(0.78 * s, yW + 0.008, zW + 0.01));
    mirrors(out.paint, out.mirror, out.trim, body, 0.985, 1.03, 0.1, 0.19, 0.12);
    for (const s of [1, -1]) out.trim.add(roundBox(0.02, 0.03, 0.17, 0.009, 2).translate(0.915 * s, 0.8, -0.6));
    for (const x of [0.32, -0.28]) out.trim.add(roundBox(0.54, 0.012, 0.018, 0.005, 2).rotateY(0.1).rotateX(0.5).translate(x, 0.975, 0.54));
    return [exhaust(out.chrome, out.dark, 0.52, 0.3, -2.47, 0.052), exhaust(out.chrome, out.dark, -0.52, 0.3, -2.47, 0.052)];
  },
};

/**
 * Build the body of `spec` in body space (y = 0 ground, z = 0 midway between the axles).
 * @returns {{ group, cabin, inner, seat: {eye, wheel}, tail, reverse, tips: THREE.Vector3[], design, dispose() }}
 */
export function buildModel(spec, color) {
  const id = DESIGNS[spec.id] ? spec.id : 'kaido86';
  const d = DESIGNS[id];
  const body = new Body(d);
  const names = ['paint', 'trim', 'gloss', 'dark', 'chrome', 'mirror', 'grille', 'head', 'tail', 'reverse', 'lampAmber', 'plate', 'cabinPaint', 'cabinTrim', 'glass', 'interior', 'seatCloth', 'seatAccent', 'cage'];
  const out = Object.fromEntries(names.map((n) => [n, new Bucket()]));
  const textures = [], extra = [];
  const art = (name, ...args) => { const t = ART[name](...args); textures.push(t); return t; };
  const tex = {};

  for (const g of body.skin()) out.paint.add(g, true);
  for (const g of body.liners(d.size.trackWidth / 2 - d.tireWidth / 2 - 0.06)) out.dark.add(g, true);
  underbody(out.dark, d);
  const cabin = buildCabin(body, d.cabin);
  out.cabinPaint.add(cabin.paint, true);
  out.cabinTrim.add(cabin.trim, true);
  out.glass.add(cabin.glass, true);
  const seat = interior(out, body, cabin, d, id);

  const kit = {
    body, d, out,
    patch(bucket, artName, corners, off, { rear = false, nu, rep } = {}) {
      const g = body.patch(corners, off, { rear, nu });
      if (artName && bucket !== 'grille') tex[bucket] ??= art(artName);
      if (bucket === 'grille') {
        const uv = g.attributes.uv;
        for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * rep[0], uv.getY(i) * rep[1]);
        if (!tex[artName]) { tex[artName] = art(artName); tex[artName].wrapS = tex[artName].wrapT = THREE.RepeatWrapping; }
        out[artName === 'slats' ? 'slats' : 'grille'] ??= new Bucket();
        out[artName === 'slats' ? 'slats' : 'grille'].add(g, true);
        return;
      }
      out[bucket].add(g, true);
    },
    /** Flat number plate on the centre line at the front (+1) or rear (−1). */
    plate(text, y, end, w, h) {
      const p = body.wall(end > 0 ? 0 : body.outline.length, y, 0.014, new THREE.Vector3());
      const g = new THREE.PlaneGeometry(w, h);
      if (end < 0) g.rotateY(Math.PI);
      out.plate.add(g.translate(0, y, p.z));
      tex.plate = art('plate', text);
    },
  };
  const tips = BUILD[id](kit);

  const paintMap = paintTexture(body, id, color);
  textures.push(paintMap);
  const M = (C, o) => { const m = new C(o); extra.push(m); return m; };
  const P = THREE.MeshPhysicalMaterial, S = THREE.MeshStandardMaterial;
  const paint = M(P, { map: paintMap, metalness: 0.18, roughness: 0.42, clearcoat: 1, clearcoatRoughness: 0.035, envMapIntensity: 1.15 });
  const trim = M(S, { color: '#131416', roughness: 0.62 });
  const tailMat = M(S, { map: tex.tail, emissiveMap: art(id === 'brawlerV8' ? 'brawlerTailGlow' : 'kaidoTailGlow'), emissive: '#ffffff', emissiveIntensity: 0.25, roughness: 0.25 });
  const reverseMat = M(S, { color: '#d9dcde', emissive: '#ffffff', emissiveIntensity: 0, roughness: 0.25 });
  const mats = {
    paint, cabinPaint: paint, trim, cabinTrim: trim,
    gloss: M(S, { color: '#0c0d0f', roughness: 0.12 }),
    dark: M(S, { color: '#050506', roughness: 1, envMapIntensity: 0.15, side: THREE.DoubleSide }),
    chrome: M(S, { color: '#c9cdd1', metalness: 1, roughness: 0.18, side: THREE.DoubleSide }),
    mirror: M(S, { color: '#aeb6bd', metalness: 1, roughness: 0.05 }),
    grille: M(S, { map: tex.grille, roughness: 0.7, metalness: 0.2, envMapIntensity: 0.6 }),
    slats: M(S, { map: tex.slats ?? null, roughness: 0.6, envMapIntensity: 0.7 }),
    head: M(S, { map: tex.head, emissiveMap: tex.head, emissive: '#fff4dc', emissiveIntensity: 0.55, metalness: 0.2, roughness: 0.2 }),
    tail: tailMat, reverse: reverseMat,
    lampAmber: M(S, { color: '#e07a16', emissive: '#a34a00', emissiveIntensity: 0.25, roughness: 0.3 }),
    plate: M(S, { map: tex.plate, roughness: 0.5 }),
    glass: M(S, { color: '#0a0d0f', roughness: 0.03, metalness: 0, transparent: true, opacity: 0.62, envMapIntensity: 1.4, side: THREE.FrontSide, depthWrite: false }),
    interior: M(S, { color: '#1c1d20', map: interiorTextures().leather, roughness: 0.75, envMapIntensity: 0.4, side: THREE.DoubleSide }),
    seatCloth: M(S, { color: id === 'kaido86' ? '#3b3e45' : '#2a2c31', map: interiorTextures().cloth, roughness: 0.95, envMapIntensity: 0.3 }),
    seatAccent: M(S, { color: id === 'kaido86' ? '#9b2420' : '#d06a1c', roughness: 0.7 }),
    cage: M(S, { color: id === 'kaido86' ? '#a8251d' : '#3a3e43', roughness: 0.45, metalness: 0.3 }),
  };

  const group = new THREE.Group(), cabinGroup = new THREE.Group();
  group.add(cabinGroup);
  const IN_CABIN = new Set(['cabinPaint', 'cabinTrim', 'glass', 'interior', 'seatCloth', 'seatAccent', 'cage']);
  const CAST = new Set(['paint', 'cabinPaint', 'cabinTrim', 'gloss', 'dark', 'glass']);
  const geos = [], built = {};
  for (const [name, b] of Object.entries(out)) {
    if (!b.size) continue;
    const g = b.build(), mesh = new THREE.Mesh(g, mats[name]);
    geos.push(g);
    built[name] = g;
    mesh.castShadow = CAST.has(name);
    mesh.receiveShadow = name !== 'glass';
    mesh.renderOrder = name === 'glass' ? 5 : -5;
    (IN_CABIN.has(name) ? cabinGroup : group).add(mesh);
  }

  // Seen from the driver's seat the outer skin is culled: its back faces become door cards, pillars and headliner.
  const inner = new THREE.Group();
  inner.visible = false;
  const lining = M(S, { color: '#34363b', emissive: '#1e1f22', roughness: 0.9, envMapIntensity: 0.6, side: THREE.BackSide });
  for (const name of ['paint', 'cabinPaint', 'cabinTrim']) if (built[name]) inner.add(new THREE.Mesh(built[name], lining));
  group.add(inner);

  // Fit small deviations between the design and the physics spec.
  const n = d.size;
  group.scale.set((spec.width ?? n.width) / n.width, (spec.height ?? n.height) / n.height, (spec.wheelbase ?? n.wheelbase) / n.wheelbase);

  return {
    group, cabin: cabinGroup, inner, seat, paint, tail: tailMat, reverse: reverseMat, head: mats.head, tips, design: d, id,
    dispose() { for (const x of [...geos, ...extra, ...textures]) x.dispose(); },
  };
}
