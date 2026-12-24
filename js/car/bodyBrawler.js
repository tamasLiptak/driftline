// The Brawler's own parts on top of its skin (DESIGNS.brawlerV8): lamps, grille, bumpers, wide arches, lips, wing, mirrors, stickers.
import * as THREE from 'three';
import { roundBox } from './shell.js';
import { ribbed, roundLamp } from './lamps.js';
import { exhaust, doorHandles, proRemap, proSticker, proTopSticker, proBanner, proFender, recess, frame, cowl, scoop, fuelCap, louvres, doorMirrors, proWing, duckTail, frontLip, splitter, pipes } from './bodyParts.js';

/** @param k the kit of buildModel() (js/car/model.js) @returns tips of the exhaust pipes */
export function buildBrawler(k) {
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
}
