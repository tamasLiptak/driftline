// Assembles the body of one car from analytic surfaces, patches and small solid parts.
import * as THREE from 'three';
import { Body, Bucket, buildCabin } from './shell.js';
import { buildGlasshouse } from './glasshouse.js';
import { doorUniforms, openGlass } from './doorWindows.js';
import { DESIGNS } from './designs.js';
import { gapField, paintTexture, repaintTexture, ART } from './paint.js';
import { createCarPaint, createCarbon } from './carPaint.js';
import { cabinSurface } from './interiorTextures.js';
import { cabinLight } from './cabinMaterial.js';
import { buildBrawler } from './bodyBrawler.js';
import { buildKaido } from './bodyKaido.js';
import { buildRaijin } from './bodyRaijin.js';
import { buildValkor } from './bodyValkor.js';
import { rollCage, sportCabin } from './seats.js';
import { bodyOf, finishOf } from './build.js';

/** Height of the skin at the very end of the tail. */
const tailTop = (d) => (d.topY ? d.topY : d.deck.at(-1).top)[d.topY ? d.topY.length - 1 : 0][1];

/** Boxes that close the car from below and behind the wheels. */
function underbody(b, d) {
  const inner = d.size.trackWidth / 2 - d.tireWidth / 2 - 0.05;
  const zF = d.outline[0][1], zR = d.outline[d.outline.length - 1][1], lo = d.sill - 0.02;
  const box = (w, y0, y1, z0, z1) => b.add(new THREE.BoxGeometry(w * 2, y1 - y0, z1 - z0).translate(0, (y0 + y1) / 2, (z0 + z1) / 2));
  const core = tailTop(d) - 0.12;
  // `tailSill`: height of the underside behind the rear wheels, for a tail whose lower edge is all in view.
  // `tuck`: how much narrower the ends are, [front, rear], for a body with strongly rounded corners. `hollow`: depth of a hollow in the tail.
  // `bow`: [height, distance from the tip of the nose] of the core under a bonnet that falls away early.
  const wide = d.halfWidth - 0.1, gap = d.arch + 0.02, tuck = d.tuck ?? [0, 0];
  if (d.floor) { // an open cabin: the core is low between the bulkhead and the rear shelf
    box(inner, lo, d.bow ? d.bow[0] : core, d.axle - d.arch - 0.12, zF - (d.bow ? d.bow[1] : 0.16));
    box(inner, lo, d.floor, d.tailSill ? -d.axle - gap : zR + 0.16, d.axle - d.arch - 0.12);
    box(inner, d.floor, core, zR + 0.16 + (d.hollow ?? 0), -d.axle + d.arch - 0.24);
  } else box(inner, lo, core, zR + 0.16, zF - 0.16);
  box(wide - 0.08 - tuck[0], lo, 0.45, d.axle + gap, zF - 0.2);
  box(wide, lo, Math.min(0.45, (d.floor ?? 1) - 0.01), -d.axle + gap, d.axle - gap);
  box(wide - 0.06 - tuck[1], d.tailSill ?? lo, 0.45, zR + 0.2 + (d.hollow ?? 0), -d.axle - gap);
}

/**
 * Seats, carpet and rear bench (seats.js) and, on the Kaido, a cage; visible through the glass.
 * Dash, doors, console and steering wheel are the cockpit (cockpit.js); this returns the measurements it is built
 * from, all in body space.
 */
function interior(out, body, cabin, d, id) {
  const belt = body.topAt(0, -0.3), seatZ = d.cabin.top.a[1] - 0.42, head = d.size.height;
  const floor = d.floor ?? tailTop(d) - 0.12; // top of the dark core under the cabin
  sportCabin(out, body, d, { seatZ, floor, ...CABIN[id].seats });
  if (id === 'kaido86') rollCage(out, { cabin, belt, floor, z: seatZ - 0.22, hoop: { y: floor + 0.5, z: seatZ - 0.22 }, tail: seatZ - 0.9 });
  return seatMeasures(body, cabin, d, belt, seatZ, head, floor);
}

/** Where the driver sits, in body space: eye, wheel, dash and door measurements the cockpit is built from. */
function seatMeasures(body, cabin, d, belt, seatZ, head, floor) {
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
  const dashRear = eye.z + 0.583; // room between dash and wheel for the spokes and for the fingers around the rim (tests/cabin.test.mjs)
  const outline = [];
  for (let i = 0; i <= N; i += 3) {
    const [x, z] = at(i, dashTop);
    if (z < dashRear) { outline.push([x, dashRear]); break; }
    outline.push([x, z]);
  }
  // The same box from outside: a little smaller and ending behind the feet of the front pillars, or it would bite into them.
  const open = { x: at(cabin.sideColumn, belt)[0] - 0.035, y0: floor - 0.05, y1: belt + 0.03, z0: seatZ - 0.75, z1: eye.z + 0.8 };
  // The body's top skin runs under the cabin at sill height. From the seat it is cut away inside this box,
  // which opens the foot well down to the dark core (the floor).
  const cutaway = { x: at(cabin.sideColumn, belt)[0] - 0.01, y0: floor - 0.05, y1: belt + 0.06, z0: seatZ - 0.75, z1: eye.z + 0.8 };
  // On the Brawler the skin climbs out of both boxes toward the hip and would stand there as a strip of body colour. They get as high as it; the
  // one from the seat reaches the foot of the glasshouse, the one from outside stays inside its sides, which lean in.
  let high = 0;
  for (let z = cutaway.z0 - 0.06; z < 0; z += 0.05) high = Math.max(high, body.topAt(0, z) + 0.006);
  if (high > cutaway.y1) {
    for (let i = cabin.sideColumn; v.z > cutaway.z0; i += 4) cutaway.x = Math.max(cutaway.x, at(i, belt)[0] - 0.002);
    for (let i = Math.ceil(cabin.pillarA[1]) + 6; i < cabin.sideColumn; i += 4) open.x = Math.min(open.x, at(i, high)[0] - 0.004);
    open.y1 = high;
    for (let i = Math.floor(cabin.pillarA[0]); i <= cabin.pillarA[1] + 6; i++) { const [x, z] = at(i, high); if (x < open.x + 0.02) open.z1 = Math.min(open.z1, z - 0.04); }
    cutaway.z0 = open.z0 -= 0.06; // well under the front edge of the shelf
    cutaway.y1 = high + 0.045; // with the painted edge of the quarter window, whose sill climbs; higher up it closes the gap beside the front pillar
  }
  if (d.cabin.openings) for (let i = Math.floor(cabin.pillarA[0]); i <= cabin.pillarA[1] + 6; i++) for (let t = 0; t < 0.2; t += 0.01) { cabin.point(i, t, v); if (v.x < open.x && v.y < open.y1) open.z1 = Math.min(open.z1, v.z - 0.04); }
  // Where pillars still reach into the box, its front corners are cut off along their feet, which run back and outward.
  open.slant = [0, 9];
  const feet = [];
  for (let i = Math.floor(cabin.pillarA[0]); i <= cabin.pillarA[1] + 6; i++) for (let t = 0; t < 0.2; t += 0.01) { cabin.point(i, t, v); if (v.x < open.x + 0.01 && v.y < open.y1 + 0.01 && v.z < open.z1) feet.push([v.x, v.z]); }
  // Of all lines beside the feet the one that leaves the least of the skin standing: it would show as body colour in the corner of the windscreen.
  for (let k = 0.2, least = Infinity; feet.length && k < 4; k += 0.1) {
    const most = Math.min(...feet.map(([x, z]) => x + k * z)) - 0.006; // m, the pillar is a little thicker than its outline
    const size = (open.x + k * open.z1 - most) ** 2 / k;
    if (size < least) { least = size; open.slant = [k, most]; }
  }
  return {
    eye, header, dashTop, dashRear, outline, floor, belt, seatZ, head, consoleH: d.consoleH ?? 0.16,
    wheel: new THREE.Vector3(0.34, dashTop - 0.1, eye.z + 0.48),
    side: at(cabin.sideColumn, belt)[0],          // inner half width at the window sill
    cabin,                                        // the glasshouse: point(column, height), roofAt(x, z), pillarA
    rear: d.cabin.base.c[1],
    cutaway, open,
  };
}

/** Per car: tail lamp glow map, kind and colour of the seat cloth, seat accents (belts), cage. */
const CABIN = {
  kaido86: { glow: 'kaidoTailGlow', headGlow: 'lampHeadGlow', fabric: 'check', cloth: '#ffffff', accent: '#a8251d', cage: '#a8251d', seats: { look: 'retro', carpet: 'interior', belts: 'harness' } },
  brawlerV8: { glow: 'brawlerTailGlow', headGlow: 'lampHeadGlow', fabric: 'suede', cloth: '#3b3d43', accent: '#c9641c', cage: '#3a3e43', seats: { look: 'muscle', carpet: 'interior', belts: 'harness' } },
  raijinGt: { glow: 'raijinTailGlow', headGlow: 'lampHeadGlow', fabric: 'suede', cloth: '#353c4a', accent: '#2a63bd', cage: '#3a3e43', seats: {} },
  valkor: { glow: 'valkorTailGlow', headGlow: 'lampHeadGlow', fabric: 'leather', cloth: '#b4531c', accent: '#1b1c1f', cage: '#3a3e43', seats: { look: 'modern', carpet: 'interior' } },
};

const BUILD = {
  kaido86: buildKaido,
  brawlerV8: buildBrawler,
  raijinGt: buildRaijin,
  valkor: buildValkor,
};

/** Colour (linear) and strength of a lit turn signal. */
const TURN = { color: [1, 0.33, 0.02], glow: 4.2 };
/**
 * What lights up when a car signals: its amber lamps and what lies in the bucket `turn` (lamps that are white or red otherwise), one
 * bucket per side. +x is the left side of a car. The lit copy lies exactly on the lamp and is drawn only while it burns.
 */
function turnSides(lampAmber, turn) {
  const sides = [new Bucket(), new Bucket()];
  for (const b of [lampAmber, turn]) {
    const seen = new Map();
    for (let i = 0; i < b.i.length; i += 3) {
      const to = sides[b.p[b.i[i] * 3] > 0 ? 0 : 1];
      for (let q = i; q < i + 3; q++) {
        const v = b.i[q];
        if (!seen.has(v)) seen.set(v, to.vert(...b.p.slice(v * 3, v * 3 + 3), ...b.n.slice(v * 3, v * 3 + 3), 0, 0));
        to.i.push(seen.get(v));
      }
    }
  }
  return sides;
}
/** Where the glow of the left signals at the very front (`end` 1) or back (-1) sits, [x, y, z]: their middle, just in front of them. */
function lampAt({ p }, end) {
  let tip = -Infinity, n = 0;
  const at = [0, 0, 0];
  for (let i = 2; i < p.length; i += 3) tip = Math.max(tip, p[i] * end);
  for (let i = 0; i < p.length; i += 3) if (p[i] > 0 && p[i + 2] * end > tip - 0.25) { n++; for (let k = 0; k < 3; k++) at[k] += p[i + k]; }
  return [at[0] / n, at[1] / n, (tip + 0.02) * end];
}

let blank = null;
/** Picture for chrome without one: every car's chrome is one program, so nothing compiles when another car comes into view. */
function white() {
  if (!blank) { blank = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); blank.colorSpace = THREE.SRGBColorSpace; blank.needsUpdate = true; }
  return blank;
}

/** Brightness 0..1 of a turn signal mesh (model.turn, or a clone with a material of its own); dark ones are not drawn. */
export function lightTurn(mesh, v) {
  mesh.visible = v > 0.02;
  mesh.material.emissiveIntensity = TURN.glow * v;
}

/**
 * Build the body of `spec` in body space (y = 0 ground, z = 0 midway between the axles).
 * `parts`: a build (js/car/build.js) or only its body parts, finish and carbon parts; stock and gloss when left out.
 * @returns {{ group, cabin, inner, seat: {eye, wheel}, tail, reverse, tips: THREE.Vector3[], design, parts,
 *   carbon: the mesh of the carbon parts, gaps: their distance map,
 *   setPaint(color, livery, finish): boolean, setParts(parts): boolean, dispose() }}
 */
export function buildModel(spec, color, livery = false, parts) {
  const id = DESIGNS[spec.id] ? spec.id : 'kaido86';
  const d = DESIGNS[id];
  const body = new Body(d);
  const NAMES = ['paint', 'trim', 'gloss', 'carbon', 'dark', 'chrome', 'mirror', 'grille', 'head', 'tail', 'reverse', 'lampAmber', 'turnLeft', 'turnRight', 'cooler', 'lens', 'plate', 'bonnetParts', 'sticker', 'cabinPaint', 'cabinTrim', 'glass', 'interior', 'seatCloth', 'seatAccent', 'cage'];
  const textures = [], extra = [];
  const art = (name, ...args) => { const t = ART[name](...args); textures.push(t); return t; };
  const tex = {}; // pictures, made once: a rebuild with other parts finds them here

  /** All geometry of the car with these parts, in buckets by material. */
  function shape(p) {
  const out = Object.fromEntries([...NAMES, 'wipers', 'turn'].map((n) => [n, new Bucket()])); // wipers: the front ones, they join the trim below; turn: see turnSides()
  for (const g of body.skin()) out.paint.add(g, true);
  for (const g of body.liners(d.size.trackWidth / 2 - d.tireWidth / 2 - 0.06)) out.dark.add(g, true);
  underbody(out.dark, d);
  const cabin = (d.cabin.openings ? buildGlasshouse : buildCabin)(body, d.cabin);
  out.cabinPaint.add(cabin.paint, true);
  out.cabinTrim.add(cabin.trim, true);
  out.glass.add(cabin.glass, true);
  const seat = interior(out, body, cabin, d, id);

  const kit = {
    body, d, out, cabin, parts: p,
    /** The same kit for a part that can be carbon: its painted, glossy and black surfaces go into the carbon bucket then. */
    as(key) { return p[key] ? { ...kit, out: { ...out, paint: out.carbon, gloss: out.carbon, trim: out.carbon } } : kit; },
    patch(bucket, artName, corners, off, { rear = false, nu, nv, rep } = {}) {
      const g = body.patch(corners, off, { rear, nu, nv });
      if (artName && bucket !== 'grille') tex[bucket] ??= art(artName);
      if (bucket === 'grille') {
        const uv = g.attributes.uv;
        for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * rep[0], uv.getY(i) * rep[1]);
        if (!tex[artName]) { tex[artName] = art(artName); tex[artName].wrapS = tex[artName].wrapT = THREE.RepeatWrapping; }
        out.grille.add(g, true);
        return;
      }
      out[bucket].add(g, true);
    },
    /** Repeating picture for a bucket of the same name (meshes, coolers). */
    art(name) { if (!tex[name]) { tex[name] = art(name); tex[name].wrapS = tex[name].wrapT = THREE.RepeatWrapping; } },
    /** Picture of a material whose parts are solid geometry, not patches. */
    picture(bucket, artName) { tex[bucket] ??= art(artName); },
    /** Flat number plate on the centre line at the front (+1) or rear (−1). */
    plate(text, y, end, w, h, off = 0.014) {
      const p = body.wall(end > 0 ? 0 : body.outline.length, y, off, new THREE.Vector3());
      const g = new THREE.PlaneGeometry(w, h);
      if (end < 0) g.rotateY(Math.PI);
      out.plate.add(g.translate(0, y, p.z));
      tex.plate ??= art('plate', text);
    },
  };
  const tips = BUILD[id](kit), wipersAt = out.trim.i.length;
  [out.turnLeft, out.turnRight] = turnSides(out.lampAmber, out.turn);
  if (out.wipers.size) out.trim.add(out.wipers.build()); // last, so that showWipers() can leave them out
  return { out, cabin, seat, tips, wipersAt };
  }
  const partsOf = (b) => { const { finish, ...carbon } = finishOf(b); return { ...bodyOf(b), ...carbon }; };
  let current = partsOf(parts);
  const first = shape(current), { cabin, seat } = first;
  let tips = first.tips, wipersAt = first.wipersAt, wipersShown = true;

  const paintMap = paintTexture(body, id, color, livery);
  textures.push(paintMap);
  const M = (C, o) => { const m = new C(o); extra.push(m); return m; };
  const S = THREE.MeshStandardMaterial;
  const gaps = gapField(body, id); // shared by all models of this car: not freed here
  const paint = createCarPaint({ map: paintMap, gaps, design: d }), carbon = createCarbon(paint.userData.dirt);
  extra.push(paint, carbon);
  paint.userData.setColor(color); paint.userData.setFinish(finishOf(parts).finish); paint.userData.setCarbonBonnet(current.carbonBonnet);
  const trim = M(S, { color: '#131416', roughness: 0.62 });
  const tailMat = M(S, { map: tex.tail, emissiveMap: art(CABIN[id].glow), emissive: '#ffffff', emissiveIntensity: 0.25, roughness: 0.25 });
  const reverseMat = M(S, { color: '#d9dcde', emissive: '#ffffff', emissiveIntensity: 0, roughness: 0.25 });
  const inside = cabinLight(seat), shade = [seat.floor - 0.1, seat.belt + 0.3]; // cabin surfaces (cabinMaterial.js): lit through the windows only
  const cabinMat = (kind, o) => { const m = cabinSurface(inside, kind, { per: 9, shade, ...o }); extra.push(m); return m; };
  // Same program as the lamps without a picture; the offset keeps it in front of the lamp it lies on.
  const turnMat = () => M(S, { color: '#1c0a02', emissive: new THREE.Color(...TURN.color), emissiveIntensity: 0, roughness: 0.3, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
  const mats = {
    paint, cabinPaint: paint, trim, cabinTrim: trim, carbon,
    gloss: M(S, { color: '#0c0d0f', roughness: 0.12 }),
    dark: M(S, { color: '#050506', roughness: 1, envMapIntensity: 0.15, side: THREE.DoubleSide }),
    chrome: M(S, { color: '#c9cdd1', map: tex.chrome ?? white(), metalness: 1, roughness: 0.18, side: THREE.DoubleSide }),
    mirror: M(S, { color: '#aeb6bd', metalness: 1, roughness: 0.05 }),
    grille: M(S, { map: tex.grille, roughness: 0.7, metalness: 0.2, envMapIntensity: 0.6 }),
    head: M(S, { map: tex.head, emissiveMap: CABIN[id].headGlow ? art(CABIN[id].headGlow) : tex.head, emissive: '#fff4dc', emissiveIntensity: 0.55, metalness: 0.2, roughness: 0.2 }),
    tail: tailMat, reverse: reverseMat,
    lampAmber: M(S, { color: '#e07a16', emissive: '#a34a00', emissiveIntensity: 0.25, roughness: 0.3 }),
    turnLeft: turnMat(), turnRight: turnMat(),
    cooler: M(S, { color: '#8d9297', map: tex.cooler ?? null, roughness: 0.45, metalness: 0.5 }),
    plate: M(S, { map: tex.plate ?? tex.sticker ?? null, roughness: 0.5 }),
    sticker: paint,   // livery stickers: Kaido, Raijin and Valkor on the paint atlas; the cockpit lining must not copy them (it would cover the windscreen banner)
    glass: M(S, { color: '#0a0d0f', roughness: 0.03, metalness: 0, transparent: true, opacity: 0.62, envMapIntensity: 1.4, side: THREE.FrontSide, depthWrite: false }),
    lens: M(S, { color: '#ffffff', roughness: 0.04, metalness: 1, transparent: true, opacity: 0.17, envMapIntensity: 1.3, side: THREE.FrontSide, depthWrite: false }), // clear lamp cover: a thin mirror film, so only its reflections show
    interior: cabinMat('leather', { color: '#2a2c31' }),
    seatCloth: cabinMat(CABIN[id].fabric ?? 'cloth', { color: CABIN[id].cloth }),
    seatAccent: cabinMat('paint', { color: CABIN[id].accent, rough: 0.7 }),
    cage: cabinMat('paint', { color: CABIN[id].cage, rough: 0.45 }),
  };

  if (id === 'raijinGt') { mats.plate.emissive.set('#fff2dc'); mats.plate.emissiveMap = tex.plate; mats.plate.emissiveIntensity = 0.06; } // what its two plate lamps give, lost in daylight
  const door = doorUniforms(d.cabin);
  openGlass(mats.glass, door.uniforms);
  mats.bonnetParts = mats.dark; // louvre wells and washer jets: a mesh of their own, so that they can go with the open bonnet
  // Brawler stickers sit on the sticker sheet, which the plate material carries: same material, own mesh to hide.
  if (id === 'brawlerV8') mats.sticker = mats.plate;
  else mats.sticker = M(S, { map: paintMap, roughness: 0.3 }); // printed film: no flakes
  const group = new THREE.Group(), cabinGroup = new THREE.Group();
  group.add(cabinGroup);
  inside.bind(group, true);
  const IN_CABIN = new Set(['cabinPaint', 'cabinTrim', 'glass', 'interior', 'seatCloth', 'seatAccent', 'cage']);
  const TURNS = new Set(['turnLeft', 'turnRight']);
  const CAST = new Set(['paint', 'cabinPaint', 'cabinTrim', 'gloss', 'carbon', 'dark', 'glass']);
  // One mesh per material, also for a bucket that is empty with these parts (hidden then): a part change only swaps
  // geometry, so meshes, materials and the scene stay as they are and nothing compiles.
  const built = {}, meshes = {};
  const geometryOf = (b) => (b.size ? b.build() : new THREE.BufferGeometry());
  for (const name of NAMES) {
    const b = first.out[name], g = geometryOf(b), mesh = new THREE.Mesh(g, mats[name]);
    built[name] = g;
    meshes[name] = mesh;
    mesh.visible = b.size > 0 && !TURNS.has(name);
    if (TURNS.has(name)) mesh.name = name;
    if (name === 'mirror') mesh.name = 'mirrorGlass';
    if (name === 'bonnetParts') mesh.name = name;
    if (name === 'dark') mesh.name = 'underbody'; // with the wheel arch liners
    if (name === 'interior') mesh.name = 'interior'; // the cabin shell: other cars keep both longer than their small parts (js/net/remote.js)
    mesh.castShadow = CAST.has(name);
    const clear = name === 'glass' || name === 'lens';
    mesh.receiveShadow = !clear;
    mesh.renderOrder = clear ? 5 : -5;
    (IN_CABIN.has(name) ? cabinGroup : group).add(mesh);
  }

  // Seen from the driver's seat the outer skin is culled: its back faces become door cards, pillars and headliner.
  const inner = new THREE.Group();
  inner.visible = false;
  const lining = cabinMat('plastic', { color: '#33363c', side: THREE.BackSide });
  const lined = {};
  for (const name of ['paint', 'cabinPaint', 'cabinTrim']) inner.add(lined[name] = new THREE.Mesh(built[name], lining));
  group.add(inner);

  // Fit small deviations between the design and the physics spec.
  const n = d.size;
  group.scale.set((spec.width ?? n.width) / n.width, (spec.height ?? n.height) / n.height, (spec.wheelbase ?? n.wheelbase) / n.wheelbase);

  // Livery off: the sticker mesh is hidden (compiles nothing) and the paint map is drawn without the livery layer.
  const sticker = meshes.sticker;
  sticker.visible = livery !== false && first.out.sticker.size > 0;
  let look = { color, livery: livery !== false, finish: paint.userData.finish };

  return {
    group, cabin: cabinGroup, inner, seat, door, paint, tail: tailMat, reverse: reverseMat, head: mats.head, design: d, id, sticker, gaps, carbon: meshes.carbon,
    /** Turn signals: { left, right } meshes for lightTurn(), front and rear: middle of the left ones there in body space (the right ones mirrored). */
    turn: { left: meshes.turnLeft, right: meshes.turnRight, front: lampAt(first.out.turnLeft, 1), rear: lampAt(first.out.turnLeft, -1) },
    /** The same for the left tail lamp. */
    tailAt: lampAt(first.out.tail, -1),
    /** Exhaust tip positions in body space; new ones after setParts(). */
    get tips() { return tips; },
    /** The body parts on show. */
    get parts() { return bodyOf(current); },
    /**
     * Show other body parts and carbon: the car is built again and the new geometry goes into the same meshes. Materials,
     * textures, seat and cabin stay. No-op when the parts are the same. @returns {boolean} whether anything changed
     */
    setParts(next) {
      const p = partsOf(next), changed = Object.keys(p).filter((k) => p[k] !== current[k]);
      if (!changed.length) return false;
      current = p;
      paint.userData.setCarbonBonnet(p.carbonBonnet);
      const s = shape(p);
      for (const name of NAMES) {
        const b = s.out[name], g = geometryOf(b), old = built[name];
        meshes[name].geometry = g;
        if (lined[name]) lined[name].geometry = g;
        if (!TURNS.has(name)) meshes[name].visible = b.size > 0 && (name !== 'sticker' || look.livery);
        built[name] = g;
        old.dispose();
      }
      tips = s.tips; wipersAt = s.wipersAt;
      this.showWipers(wipersShown);
      return true;
    },
    /** Draw the front wipers at rest, or leave them out while the rain on the glass draws its own sweeping ones (js/car/glassDrops.js). */
    showWipers(on) {
      wipersShown = on;
      built.trim.setDrawRange(0, on ? Infinity : wipersAt);
    },
    /** Repaint in place: same texture and material, only the canvas is redrawn, and that not for a new finish. No-op when nothing changes. */
    setPaint(c, on = true, finish = look.finish) {
      on = on !== false;
      const drawn = c !== look.color || on !== look.livery;
      if (!drawn && finish === look.finish) return false;
      look = { color: c, livery: on, finish };
      paint.userData.setFinish(finish);
      if (!drawn) return true;
      repaintTexture(paintMap, body, id, c, on);
      paint.userData.setColor(c);
      sticker.visible = on && built.sticker.attributes.position !== undefined;
      return true;
    },
    get look() { return { ...look }; },
    dispose() { for (const x of [...Object.values(built), ...extra, ...textures]) x.dispose(); },
  };
}
