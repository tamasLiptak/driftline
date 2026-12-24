// Assembles the body of one car from analytic surfaces, patches and small solid parts.
import * as THREE from 'three';
import { Body, Bucket, buildCabin, roundBox } from './shell.js';
import { buildGlasshouse } from './glasshouse.js';
import { DESIGNS } from './designs.js';
import { gapField, paintTexture, repaintTexture, ART, ATLAS_DECALS } from './paint.js';
import { createCarPaint, createCarbon } from './carPaint.js';
import { cabinSurface, metricUv } from './interiorTextures.js';
import { cabinLight } from './cabinMaterial.js';
import { boxLamp, ribbed, roundLamp } from './lamps.js';
import { exhaust, doorHandles, decal, banner, proRemap, proSticker, proTopSticker, proBanner, proFender, recess, frame, cowl, scoop, fuelCap, hatchWiper, louvres, doorMirrors, proWing, duckTail, frontLip, splitter, pipes } from './bodyParts.js';
import { buildRaijin } from './bodyRaijin.js';
import { sportCabin } from './seats.js';
import { bodyOf, finishOf } from './build.js';

/** Boxes that close the car from below and behind the wheels. */
function underbody(b, d) {
  const inner = d.size.trackWidth / 2 - d.tireWidth / 2 - 0.05;
  const zF = d.outline[0][1], zR = d.outline[d.outline.length - 1][1], lo = d.sill - 0.02;
  const box = (w, y0, y1, z0, z1) => b.add(new THREE.BoxGeometry(w * 2, y1 - y0, z1 - z0).translate(0, (y0 + y1) / 2, (z0 + z1) / 2));
  const core = d.topY[d.topY.length - 1][1] - 0.12;
  if (d.floor) { // an open cabin: the core is low between the bulkhead and the rear shelf
    box(inner, lo, core, d.axle - d.arch - 0.12, zF - 0.16);
    box(inner, lo, d.floor, zR + 0.16, d.axle - d.arch - 0.12);
    box(inner, d.floor, core, zR + 0.16, -d.axle + d.arch - 0.24);
  } else box(inner, lo, core, zR + 0.16, zF - 0.16);
  const wide = d.halfWidth - 0.1, gap = d.arch + 0.02;
  box(wide - 0.08, lo, 0.45, d.axle + gap, zF - 0.2);
  box(wide, lo, Math.min(0.45, (d.floor ?? 1) - 0.01), -d.axle + gap, d.axle - gap);
  box(wide - 0.06, lo, 0.45, zR + 0.2, -d.axle - gap);
}

/**
 * Seats, carpet and rear bench (seats.js) and, on the Kaido, a cage; visible through the glass.
 * Dash, doors, console and steering wheel are the cockpit (cockpit.js); this returns the measurements it is built
 * from, all in body space.
 */
function interior(out, body, cabin, d, id) {
  const { cage } = out, belt = body.topAt(0, -0.3), seatZ = d.cabin.top.a[1] - 0.42, head = d.size.height;
  const floor = d.floor ?? d.topY[d.topY.length - 1][1] - 0.12; // top of the dark core under the cabin
  sportCabin(out, body, d, { seatZ, floor, ...CABIN[id].seats });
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
  // The same box from outside: a little smaller and ending behind the feet of the front pillars, or it would bite into them.
  const open = { x: at(cabin.sideColumn, belt)[0] - 0.035, y0: floor - 0.05, y1: belt + 0.03, z0: seatZ - 0.75, z1: dashRear + 0.25 };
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
    // The body's top skin runs under the cabin at sill height. From the seat it is cut away inside this box,
    // which opens the foot well down to the dark core (the floor).
    cutaway: { x: at(cabin.sideColumn, belt)[0] - 0.01, y0: floor - 0.05, y1: belt + 0.06, z0: seatZ - 0.75, z1: dashRear + 0.25 },
    open,
  };
}

/** Per car: tail lamp glow map, seat cloth, seat accents (belts), cage. */
const CABIN = {
  kaido86: { glow: 'kaidoTailGlow', headGlow: 'lampHeadGlow', cloth: '#48505a', accent: '#a8251d', cage: '#a8251d', seats: { look: 'retro', carpet: 'interior', belts: 'harness' } },
  brawlerV8: { glow: 'brawlerTailGlow', headGlow: 'lampHeadGlow', cloth: '#33353b', accent: '#c9641c', cage: '#3a3e43', seats: { look: 'muscle', carpet: 'interior', belts: 'harness' } },
  raijinGt: { glow: 'raijinTailGlow', headGlow: 'lampHeadGlow', cloth: '#353c4a', accent: '#2a63bd', cage: '#3a3e43', seats: {} },
};

const BUILD = {
  kaido86(k) {
    const { body, d, out } = k, L = body.outline.length, cut = (name) => d.cuts.find((c) => c.name === name);
    const bar = (bucket, s, section) => out[bucket].add(body.sweep(-s, s, section, { div: 0.06 }));
    // Nose: one dark row with a square lamp, an amber corner and a slatted grille between the lamps.
    frame(k, cut('nose'), 0.05);
    const p = k.parts;
    k.picture('head', 'lampHead');
    boxLamp(k, [[0.43, 0.577], [0.742, 0.577], [0.736, 0.675], [0.43, 0.68]]);
    out.trim.add(body.loft({ round: 0.012, pts: [[0.756, 0.577], [0.936, 0.577], [0.918, 0.671], [0.752, 0.675]] }, [[1, -0.04], [1, -0.001]]), true);
    ribbed(k, 'lampAmber', [[0.758, 0.579], [0.934, 0.579], [0.916, 0.669], [0.754, 0.673]], { off: 0.0005, ribs: 14 });
    k.patch('grille', 'grille', [[0, 0.57], [0.42, 0.57], [0.42, 0.69], [0, 0.69]], -0.042, { nu: 16, rep: [5, 1.4] });
    bar('trim', 0.412, [[-0.002, 0.672], [0.002, 0.677], [0.002, 0.686], [-0.03, 0.689], [-0.03, 0.668]]);
    bar('trim', 0.412, [[-0.002, 0.573], [0.002, 0.576], [0.002, 0.594], [-0.004, 0.599], [-0.03, 0.6], [-0.03, 0.571]]);
    for (const y of [0.618, 0.636, 0.654]) bar('trim', 0.412, [[-0.01, y - 0.0035], [-0.008, y], [-0.01, y + 0.0035], [-0.032, y + 0.0015], [-0.032, y - 0.0055]]);
    for (const s of [0.415]) out.trim.add(body.loft({ round: 0.003, pts: [[s - 0.008, 0.572], [s + 0.006, 0.572], [s + 0.006, 0.688], [s - 0.008, 0.688]] }, [[1, -0.045], [1, 0], [0.9, 0.002], [0.02, 0.002]]), true);
    // Bumper: grooved rubber band, a slot with the marker lamps beside it, a low intake over the lip.
    const groove = (y) => [[-0.004, y - 0.002], [0.008, y], [0.011, y + 0.004], [0.011, y + 0.01], [0.008, y + 0.014], [-0.004, y + 0.016]];
    for (const y of [0.442, 0.4615]) out.trim.add(body.sweep(-1.15, 1.15, groove(y), { taper: 0.03 }));
    recess(k, cut('slot'), 0.05, { floor: 'grille', rep: 13 });
    recess(k, cut('mouth'), 0.08, { floor: 'grille', rep: 13 });
    bar('trim', 0.63, [[-0.012, 0.276], [-0.01, 0.282], [-0.012, 0.288], [-0.05, 0.286], [-0.05, 0.278]]);
    out.trim.add(body.loft(cut('marker'), [[1, 0], [1, -0.012]]), true);
    ribbed(k, 'lampAmber', [[0.474, 0.39], [0.746, 0.39], [0.746, 0.428], [0.474, 0.428]], { off: -0.001, ribs: 22 });
    if (p.front === 'splitter') splitter(k.as('carbonFront'), 0.226, 0.8, 0.36);
    else frontLip(k.as('carbonFront'), p.front === 'deep' ? 'deep' : 'street', 0.226, 1.1);
    // Flanks: black bolt-on arches that run into the skirts, a rubber strip along the waist.
    const s0 = body.outline.sAtZ(d.axle - d.arch - 0.02), s1 = body.outline.sAtZ(-d.axle + d.arch + 0.02);
    for (const z of [d.axle, -d.axle]) proFender(k, z, { section: [[0.002, -0.006], [0.002, 0.014], [0.002, 0.014], [0.007, 0.021], [0.02, 0.0225], [0.046, 0.014], [0.056, 0.006], [0.06, -0.006], [0.06, -0.006]], rivets: 0 });
    out.trim.add(body.sweep(s0, s1, [[0.028, 0.146], [0.038, 0.158], [0.036, 0.196], [0.026, 0.232], [0.012, 0.25], [-0.004, 0.256], [-0.06, 0.256], [-0.06, 0.146]], { taper: 0.05 }), true);
    out.trim.add(body.sweep(s0 + 0.04, s1 - 0.04, [[-0.004, 0.546], [0.006, 0.548], [0.0085, 0.556], [0.006, 0.564], [-0.004, 0.566]], { taper: 0.02 }), true);
    // Tail: wide lamps in a dark band, amber outside, the plate between them.
    frame(k, cut('band'), 0.03);
    k.picture('tail', 'kaidoTail');
    const rear = (c) => ({ rear: true, round: 0.01, pts: c }), lamp = (a, b, y0 = 0.609, y1 = 0.733) => [[a, y0], [b, y0], [b - (b > 0.9 ? 0.016 : 0), y1], [a, y1]];
    out.trim.add(body.loft(rear(lamp(0.35, 0.93, 0.606, 0.736)), [[1, -0.035], [1, 0], [0.9, -0.004], [0.5, -0.004], [0.02, -0.004]]), true);
    for (const [bucket, p, q, ribs, rect] of [['tail', 0.356, 0.436, 9, [0.75, 0, 1, 1]], ['reverse', 0.441, 0.508, 9, [0, 0, 1, 1]], ['tail', 0.513, 0.728, 9, [0, 0, 0.75, 1]], ['lampAmber', 0.733, 0.924, 9, [0, 0, 1, 1]]]) ribbed(k, bucket, lamp(p, q), { off: 0.0015, ribs, lying: true, rear: true, amp: 0.0011, rect });
    k.patch('trim', null, [[0, 0.6], [0.345, 0.6], [0.345, 0.742], [0, 0.742]], -0.026, { rear: true });
    for (let i = 0; i < 4; i++) out.trim.add(body.sweep(L - 0.34, L + 0.34, [[-0.027, 0.618 + i * 0.032], [-0.021, 0.62 + i * 0.032], [-0.021, 0.63 + i * 0.032], [-0.027, 0.632 + i * 0.032]], { div: 0.08 }));
    k.plate('86-DRFT', 0.668, -1, 0.33, 0.108, -0.016);
    out.trim.add(body.sweep(L - 0.33, L + 0.33, [[-0.03, 0.727], [0.002, 0.728], [0.004, 0.742], [-0.03, 0.744]], { div: 0.06 }));
    for (const y of [0.452, 0.474]) out.trim.add(body.sweep(L - 1.24, L + 1.24, groove(y), { taper: 0.03 }));
    out.trim.add(body.sweep(L - 0.98, L + 0.98, [[0, 0.262], [0.01, 0.256], [0.014, 0.212], [0.008, 0.19], [-0.08, 0.186], [-0.08, 0.262]], { taper: 0.08 }));
    // Wing: duck tail along the edge of the hatch, none, or a race wing on the hatch.
    const wing = k.as('carbonWing');
    if (p.wing === 'stock') duckTail(wing, 0.735, 0.86);
    else if (p.wing === 'race') proWing(wing, { span: 1.42, zLE: -1.94, yLE: 1.17, x: 0.34, sticker: false });
    if (p.bonnet === 'vented') louvres(k, 0.36, 0.52, 1.45, 1.2);
    else if (p.bonnet === 'scoop') scoop(k, { half: 0.22, z0: 1.5, z1: 1.0, h: 0.05 });
    doorMirrors(k, 0.885, 0.965, 0.42, { w: 0.175, h: 0.112, square: 0.36, shell: 'trim' });
    doorHandles(out.dark, out.trim, body, -0.36, 0.752, 0.13);
    // Stickers: windscreen banner, one on each front wing and rear quarter.
    banner(out.sticker, k.cabin, 0.8, 0.925, 80, ATLAS_DECALS.banner);
    decal(out.sticker, body, 1.2, 0.86, 0.685, 0.742, ATLAS_DECALS.wing);
    decal(out.sticker, body, -0.62, -0.92, 0.69, 0.742, ATLAS_DECALS.quarter);
    for (const x of [0.28, -0.26]) out.trim.add(roundBox(0.5, 0.012, 0.018, 0.005, 2).rotateY(0.1).rotateX(0.5).translate(x, 0.905, 0.73));
    cowl(k);
    hatchWiper(k);
    if (p.exhaust === 'twin') return pipes(k, [0.48], 0.225, -2.19, 0.046);
    if (p.exhaust === 'big') return pipes(k, [0.46], 0.235, -2.19, 0.062, false);
    return [exhaust(out.chrome, out.dark, 0.48, 0.225, -2.19, 0.046)];
  },

  brawlerV8(k) {
    const { body, d, out } = k, L = body.outline.length, cut = (name) => d.cuts.find((c) => c.name === name);
    const bar = (bucket, s, section) => out[bucket].add(body.sweep(-s, s, section, { div: 0.06 }));
    // Nose: one deep black mouth under the bonnet edge, two round lamps a side, a framed mesh between them.
    const p = k.parts;
    frame(k, cut('grille'), 0.085);
    k.picture('head', 'lampHead');
    for (const s of [0.6, 0.765]) roundLamp(k, s, 0.624, 0.0585, { set: 0.026 + (s > 0.7 ? 0.004 : 0), projector: s > 0.7 });
    for (const y of [0.578, 0.6, 0.622, 0.644, 0.666]) out.trim.add(body.sweep(0.47, 0.83, [[-0.062, y - 0.0045], [-0.056, y], [-0.062, y + 0.0045], [-0.084, y + 0.002], [-0.084, y - 0.006]]), true);
    k.patch('grille', 'grille', [[0, 0.56], [0.475, 0.56], [0.475, 0.69], [0, 0.69]], -0.052, { nu: 18, rep: [6, 1.6] });
    const hoop = { centre: true, round: 0.03, pts: [[0, 0.566], [0.485, 0.568], [0.475, 0.682], [0, 0.686]] };
    out.trim.add(body.loft(hoop, [[1, -0.084], [1, -0.026], [0.985, -0.022], [0.962, -0.024], [0.955, -0.05]]), true);
    out.chrome.add(body.loft(hoop, [[0.985, -0.0215], [0.975, -0.0195], [0.965, -0.0235]]), true);
    bar('gloss', 0.46, [[-0.034, 0.619], [-0.03, 0.623], [-0.03, 0.63], [-0.034, 0.634], [-0.052, 0.634], [-0.052, 0.619]]);
    // Bumper in body colour with a black insert, the cooler deep in the chin, a duct for the brakes on each corner.
    bar('trim', 0.94, [[-0.004, 0.447], [0.006, 0.45], [0.009, 0.457], [0.009, 0.469], [0.006, 0.476], [-0.004, 0.479]]);
    recess(k, cut('chin'), 0.1, { floor: 'cooler', rep: [1.4, 4.6, 0.25] });
    bar('gloss', 0.555, [[-0.02, 0.31], [-0.017, 0.316], [-0.02, 0.322], [-0.06, 0.32], [-0.06, 0.312]]);
    recess(k, cut('duct'), 0.07, { floor: 'grille', rep: 13 });
    out.trim.add(body.loft({ round: 0.008, pts: [[0.985, 0.448], [1.115, 0.448], [1.115, 0.482], [0.985, 0.482]] }, [[1, -0.004], [1, 0.004], [0.97, 0.005], [0.95, -0.002]]), true);
    ribbed(k, 'lampAmber', [[0.99, 0.452], [1.11, 0.452], [1.11, 0.478], [0.99, 0.478]], { off: 0.005, ribs: 12 });
    // Pro-drift kit: flat splitter well out in front on two rods, a stepped lip above it, canards on the corners.
    const front = k.as('carbonFront'), wing = k.as('carbonWing');
    if (p.front === 'stock') {
      splitter(front, 0.232, 1.12, 0.42);
      for (const [y, s] of [[0.33, 0.9], [0.415, 0.96]]) front.out.gloss.add(body.sweep(s, 1.13, [[0.05, y], [0.05, y + 0.007], [-0.02, y + 0.03], [-0.02, y]], { taper: 0.08 }), true);
    } else frontLip(front, p.front === 'deep' ? 'deep' : 'street', 0.232, 1.12);
    // Bonnet: an open scoop in the middle, outlets beside it, a quick-release pin on each front corner.
    if (p.bonnet === 'stock') scoop(k, { half: 0.25, z0: 1.6, z1: 0.96, h: 0.062 });
    if (p.bonnet !== 'smooth') louvres(k, 0.44, 0.6, 1.42, 1.14);
    for (const r of [[0.024, 0.004, 'trim'], [0.016, 0.008, 'chrome'], [0.005, 0.02, 'chrome']]) out[r[2]].add(new THREE.CylinderGeometry(r[0] * 0.94, r[0], r[1], 24).translate(0.6, body.topAt(0.6, 2.02) + r[1] / 2 - 0.001, 2.02), true);
    // Flanks: bolted arches, a skirt with a flat blade under it, a race cap on the left quarter.
    for (const z of [d.axle, -d.axle]) proFender(k, z);
    const s0 = body.outline.sAtZ(d.axle - d.arch - 0.03), s1 = body.outline.sAtZ(-d.axle + d.arch + 0.03);
    out.trim.add(body.sweep(s0, s1, [[0.028, 0.168], [0.044, 0.18], [0.046, 0.2], [0.032, 0.232], [0.012, 0.262], [-0.004, 0.27], [-0.06, 0.27], [-0.06, 0.168]], { taper: 0.1 }), true);
    out.trim.add(body.sweep(s0 + 0.02, s1 - 0.02, [[0.085, 0.15], [0.085, 0.158], [-0.06, 0.16], [-0.06, 0.148]], { taper: 0.2 }), true);
    fuelCap(k, -1.83, 0.865);
    // Tail: a black band across the whole car with two long light bars a side and a ribbed panel in the middle.
    frame(k, cut('band'), 0.04);
    k.picture('tail', 'brawlerTail');
    for (const [a, b] of [[0.315, 0.592], [0.606, 0.882]]) {
      const lens = [[a, 0.729], [b, 0.729], [b - (b > 0.8 ? 0.012 : 0), 0.847], [a, 0.847]];
      out.trim.add(body.loft({ rear: true, round: 0.026, pts: [[a - 0.007, 0.722], [b + 0.006, 0.722], [b + (b > 0.8 ? -0.006 : 0.006), 0.854], [a - 0.007, 0.854]] }, [[1, -0.038], [1, -0.006], [0.97, -0.004], [0.9, -0.01], [0.02, -0.01]]), true);
      ribbed(k, 'tail', lens, { off: -0.003, ribs: 7, lying: true, rear: true, amp: 0.0012, edge: 0.006 });
    }
    k.patch('gloss', null, [[0, 0.715], [0.295, 0.715], [0.295, 0.861], [0, 0.861]], -0.03, { rear: true });
    for (let i = 0; i < 5; i++) out.trim.add(body.sweep(L - 0.29, L + 0.29, [[-0.03, 0.727 + i * 0.027], [-0.02, 0.73 + i * 0.027], [-0.02, 0.738 + i * 0.027], [-0.03, 0.741 + i * 0.027]], { div: 0.08 }));
    out.chrome.add(body.sweep(L - 0.86, L + 0.86, [[-0.006, 0.867], [0.004, 0.869], [0.005, 0.873], [0.003, 0.877], [-0.006, 0.878]], { div: 0.06, taper: 0.05 }));
    recess(k, cut('plate'), 0.028);
    out.trim.add(body.loft({ rear: true, round: 0.008, pts: [[0.385, 0.55], [0.585, 0.55], [0.585, 0.59], [0.385, 0.59]] }, [[1, 0], [1, 0.003], [0.95, 0.003], [0.02, 0.003]]), true);
    ribbed(k, 'reverse', [[0.39, 0.554], [0.58, 0.554], [0.58, 0.586], [0.39, 0.586]], { off: 0.004, ribs: 20, rear: true });
    // Valance: an open black tunnel with deep fins, a pipe in each end of it.
    const zR = d.outline[d.outline.length - 1][1];
    recess(k, cut('valance'), 0.14);
    for (const x of [0, 0.15, 0.3]) out.gloss.add(roundBox(0.01, 0.17, 0.34, 0.004, 1).rotateX(0.14).translate(x, 0.225, zR + 0.13), x > 0);
    out.trim.add(body.sweep(L - 0.96, L + 0.96, [[0.02, 0.2], [0.028, 0.19], [0.02, 0.178], [-0.3, 0.15], [-0.3, 0.2]], { taper: 0.12 }));
    if (p.wing === 'stock') proWing(wing);
    else if (p.wing === 'duck') duckTail(wing, 0.8, 0.985);
    // Stickers: plate, race number on doors and bonnet, sponsors, windscreen banner.
    proSticker(k, 'number', 0.2, -0.27, 0.44, 0.8);
    out.plate.add(new THREE.PlaneGeometry(0.36, 0.115).rotateY(Math.PI).translate(0, 0.556, body.wall(L, 0.556, -0.018, new THREE.Vector3()).z));
    proRemap(out.plate, out.plate.size - 4, 'plate', false);
    proSticker(k, 'torqwerk', 0.42, -0.12, 0.83, 0.9);
    proSticker(k, 'sideways', 0.38, -0.3, 0.29, 0.355);
    proSticker(k, 'moonshift', -1.92, -2.25, 0.54, 0.6);
    proTopSticker(k, 'number', 0.42, 2.04, 1.69);
    proTopSticker(k, 'hexgrip', 0.5, 0.93, 0.83);
    proBanner(k);
    doorMirrors(k, 1.0, 1.025, 0.16, { w: 0.185, h: 0.104, square: 0.5 });
    doorHandles(out.dark, out.trim, body, -0.58, 0.82, 0.15);
    cowl(k);
    for (const x of [0.32, -0.28]) out.trim.add(roundBox(0.54, 0.012, 0.018, 0.005, 2).rotateY(0.1).rotateX(0.5).translate(x, 0.975, 0.54));
    if (p.exhaust === 'quad') return pipes(k, [0.44, 0.6], 0.3, -2.47, 0.044);
    if (p.exhaust === 'center') return pipes(k, [0.075], 0.3, -2.47, 0.044);
    return [exhaust(out.chrome, out.dark, 0.52, 0.3, -2.47, 0.052), exhaust(out.chrome, out.dark, -0.52, 0.3, -2.47, 0.052)];
  },

  raijinGt: buildRaijin,
};

let blank = null;
/** Picture for chrome without one: every car's chrome is one program, so nothing compiles when another car comes into view. */
function white() {
  if (!blank) { blank = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); blank.colorSpace = THREE.SRGBColorSpace; blank.needsUpdate = true; }
  return blank;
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
  const NAMES = ['paint', 'trim', 'gloss', 'carbon', 'dark', 'chrome', 'mirror', 'grille', 'head', 'tail', 'reverse', 'lampAmber', 'cooler', 'lens', 'plate', 'bonnetParts', 'sticker', 'cabinPaint', 'cabinTrim', 'glass', 'interior', 'seatCloth', 'seatAccent', 'cage'];
  const textures = [], extra = [];
  const art = (name, ...args) => { const t = ART[name](...args); textures.push(t); return t; };
  const tex = {}; // pictures, made once: a rebuild with other parts finds them here

  /** All geometry of the car with these parts, in buckets by material. */
  function shape(p) {
  const out = Object.fromEntries(NAMES.map((n) => [n, new Bucket()]));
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
  const tips = BUILD[id](kit);
  return { out, cabin, seat, tips };
  }
  const partsOf = (b) => { const { finish, ...carbon } = finishOf(b); return { ...bodyOf(b), ...carbon }; };
  let current = partsOf(parts);
  const first = shape(current), { cabin, seat } = first;
  let tips = first.tips;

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
    cooler: M(S, { color: '#8d9297', map: tex.cooler ?? null, roughness: 0.45, metalness: 0.5 }),
    plate: M(S, { map: tex.plate ?? tex.sticker ?? null, roughness: 0.5 }),
    sticker: paint,   // livery stickers: Kaido and Raijin on the paint atlas; the cockpit lining must not copy them (it would cover the windscreen banner)
    glass: M(S, { color: '#0a0d0f', roughness: 0.03, metalness: 0, transparent: true, opacity: 0.62, envMapIntensity: 1.4, side: THREE.FrontSide, depthWrite: false }),
    lens: M(S, { color: '#ffffff', roughness: 0.04, metalness: 1, transparent: true, opacity: 0.17, envMapIntensity: 1.3, side: THREE.FrontSide, depthWrite: false }), // clear lamp cover: a thin mirror film, so only its reflections show
    interior: cabinMat('leather', { color: '#2a2c31' }),
    seatCloth: cabinMat(id === 'raijinGt' ? 'suede' : 'cloth', { color: CABIN[id].cloth }),
    seatAccent: cabinMat('paint', { color: CABIN[id].accent, rough: 0.7 }),
    cage: cabinMat('paint', { color: CABIN[id].cage, rough: 0.45 }),
  };

  if (id === 'raijinGt') { mats.plate.emissive.set('#fff2dc'); mats.plate.emissiveMap = tex.plate; mats.plate.emissiveIntensity = 0.06; } // what its two plate lamps give, lost in daylight
  mats.bonnetParts = mats.dark; // louvre wells and washer jets: a mesh of their own, so that they can go with the open bonnet
  // Brawler stickers sit on the sticker sheet, which the plate material carries: same material, own mesh to hide.
  if (id === 'brawlerV8') mats.sticker = mats.plate;
  else mats.sticker = M(S, { map: paintMap, roughness: 0.3 }); // printed film: no flakes
  const group = new THREE.Group(), cabinGroup = new THREE.Group();
  group.add(cabinGroup);
  inside.bind(group, true);
  const IN_CABIN = new Set(['cabinPaint', 'cabinTrim', 'glass', 'interior', 'seatCloth', 'seatAccent', 'cage']);
  const CAST = new Set(['paint', 'cabinPaint', 'cabinTrim', 'gloss', 'carbon', 'dark', 'glass']);
  // One mesh per material, also for a bucket that is empty with these parts (hidden then): a part change only swaps
  // geometry, so meshes, materials and the scene stay as they are and nothing compiles.
  const built = {}, meshes = {};
  const geometryOf = (b) => (b.size ? b.build() : new THREE.BufferGeometry());
  for (const name of NAMES) {
    const b = first.out[name], g = geometryOf(b), mesh = new THREE.Mesh(g, mats[name]);
    built[name] = g;
    meshes[name] = mesh;
    mesh.visible = b.size > 0;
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
    group, cabin: cabinGroup, inner, seat, paint, tail: tailMat, reverse: reverseMat, head: mats.head, design: d, id, sticker, gaps, carbon: meshes.carbon,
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
      if (changed.every((k) => k === 'carbonBonnet')) return true; // drawn by the paint shader, no new shape
      const s = shape(p);
      for (const name of NAMES) {
        const b = s.out[name], g = geometryOf(b), old = built[name];
        meshes[name].geometry = g;
        if (lined[name]) lined[name].geometry = g;
        meshes[name].visible = b.size > 0 && (name !== 'sticker' || look.livery);
        built[name] = g;
        old.dispose();
      }
      tips = s.tips;
      return true;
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
