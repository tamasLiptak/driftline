// What a rest area on a road of its own has besides pumps and shop (REST in js/track/stations.js): a hotel whose rooms all look over the
// valley, and a deck of timber at the edge with benches and telescopes. Local axes as in station.js: x away from the valley, y up, z along
// the road. The hotel looks along -x. `s` is a Parts of station.js, `glass` another one for the panes.
import { REST } from '../../track/stations.js';
import { SKIN, bush, drain } from './stationParts.js';
import { downlight, lantern, person, tiled } from './stationHouses.js';

const { glow: GLOW, lit: LIT, wood: WOOD, inside: INSIDE, metal: METAL, plaster: PLASTER, floor: FLOOR, slab: SLAB } = SKIN;
const ALONG = [0, 0, 1], BACK = [0, 0, -1], STEEL = [0.3, 0.31, 0.32], DARK = [0.035, 0.037, 0.042], CAP = [0.36, 0.37, 0.38];
const WHITE = [0.55, 0.52, 0.46], TIMBER = [0.24, 0.125, 0.055], LIGHT = [0.36, 0.22, 0.11], STONE = [0.17, 0.165, 0.155], CLOTH = [0.42, 0.37, 0.28], WARM = [3.6, 2.5, 1.3];
/** m: height of the ground floor and of a floor of rooms, floors of rooms, width of a room, depth of a balcony. */
const HOTEL = { ground: 4.3, floor: 3.1, rooms: 4, wide: 4.5, deep: 1.7 };
const roll = (seed) => { let k = seed; return () => (k = (k * 16807) % 2147483647) / 2147483647; };

export function hotel(s, glass) {
  const { hu, hl } = REST.hotel, { ground: G, floor: F, rooms, wide: W, deep: D } = HOTEL, f = -hl + D, top = G + rooms * F, rnd = roll(11);
  // The body: back, ends, the slabs of the floors and the walls between the rooms.
  s.box(hl - 0.25, -0.4, -hu, hl, top + 0.5, hu, WHITE, PLASTER); for (const e of [-1, 1]) s.box(f, -0.4, e * hu - (e > 0 ? 0.3 : 0), hl, top + 0.5, e * hu + (e > 0 ? 0 : 0.3), WHITE, PLASTER);
  s.box(f, top, -hu, hl, top + 0.25, hu, WHITE, PLASTER);
  const n = Math.round(2 * hu / W), stair = [n / 2 - 1, n / 2]; // the two fields in the middle are the hall of the lifts
  for (let q = 0; q < rooms; q++) {
    const y = G + q * F; s.box(-hl, y - 0.26, -hu, f + 0.02, y, hu, WHITE, PLASTER); s.box(-hl - 0.03, y - 0.3, -hu, -hl, y + 0.04, hu, TIMBER, WOOD);
    for (let i = 0; i < n; i++) {
      const z0 = -hu + i * W, z1 = z0 + W, mid = (z0 + z1) / 2; if (stair.includes(i)) continue;
      s.box(-hl + 0.05, y, z0 - 0.09, f, y + F - 0.26, z0 + 0.09, WHITE, PLASTER);
      // The wall of the room with its window as wide as the room, curtains, a lamp; every third one is dark.
      const a = z0 + 0.55, b = z1 - 0.55, h = 2.35, on = rnd() > 0.36, k = on ? 0.95 + 0.75 * rnd() : 0.03, wall = on ? [0.62 * k, 0.44 * k, 0.25 * k] : [0.012, 0.014, 0.018];
      s.box(f, y, z0, f + 0.2, y + F - 0.26, a, WHITE, PLASTER); s.box(f, y, b, f + 0.2, y + F - 0.26, z1, WHITE, PLASTER); s.box(f, y + h, a, f + 0.2, y + F - 0.26, b, WHITE, PLASTER);
      const x = f + 2.6; s.quad([x, y, a - 0.4], [x, y, b + 0.4], [x, y + h + 0.3, b + 0.4], [x, y + h + 0.3, a - 0.4], wall, INSIDE); s.quad([f + 0.1, y + 0.02, b], [x, y + 0.02, b], [x, y + 0.02, a], [f + 0.1, y + 0.02, a], wall.map((v) => v * 0.45), INSIDE); s.quad([f + 0.1, y + h, a], [x, y + h, a], [x, y + h, b], [f + 0.1, y + h, b], wall.map((v) => v * 1.1), INSIDE);
      for (const [e, o] of [[a, 1], [b, -1]]) s.quad([o > 0 ? f + 0.1 : x, y, e], [o > 0 ? x : f + 0.1, y, e], [o > 0 ? x : f + 0.1, y + h, e], [o > 0 ? f + 0.1 : x, y + h, e], wall.map((v) => v * 0.85), INSIDE);
      if (on) { const z = mid + (rnd() - 0.5) * 1.8; s.tube([[x - 0.35, y + 1.25, z], [x - 0.35, y + 1.6, z]], [0.2, 0.13], WARM, 10, GLOW); s.box(x - 0.55, y, z - 0.25, x - 0.1, y + 0.6, z + 0.25, [0.16, 0.08, 0.035], INSIDE); s.box(x - 0.08, y + 0.75, mid - 1.1, x - 0.03, y + 1.7, mid - 0.1, [0.05, 0.12, 0.13], INSIDE); }
      const drawn = 0.35 + rnd() * (on ? 0.7 : 1.1), folds = (from, to) => { const m = 8; for (let j = 0; j < m; j++) { const p = from + (to - from) * j / m, r = from + (to - from) * (j + 1) / m, d0 = 0.26 + 0.05 * (j % 2), d1 = 0.26 + 0.05 * ((j + 1) % 2); s.quad([f + d0, y + 0.04, p], [f + d1, y + 0.04, r], [f + d1, y + h - 0.05, r], [f + d0, y + h - 0.05, p], CLOTH.map((v) => v * (on ? 0.9 : 0.16)), INSIDE); } }; folds(a, a + drawn); folds(b - drawn, b);
      for (const z of [a, mid, b]) s.box(f + 0.02, y, z - 0.035, f + 0.12, y + h, z + 0.035, DARK, METAL); s.box(f + 0.02, y + h - 0.07, a, f + 0.12, y + h, b, DARK, METAL); s.box(f, y - 0.01, a, f + 0.2, y + 0.07, b, DARK, METAL);
      glass.quad([f + 0.06, y + 0.07, a], [f + 0.06, y + 0.07, b], [f + 0.06, y + h - 0.07, b], [f + 0.06, y + h - 0.07, a], [1, 1, 1], SKIN.glass);
      // The balcony: a pane with a rail of timber, a screen of slats on one side, two chairs here and there.
      glass.quad([-hl + 0.1, y + 0.08, z0 + 0.1], [-hl + 0.1, y + 0.08, z1 - 0.1], [-hl + 0.1, y + 1.0, z1 - 0.1], [-hl + 0.1, y + 1.0, z0 + 0.1], [1, 1, 1], SKIN.glass); s.box(-hl + 0.04, y + 1.0, z0 + 0.09, -hl + 0.16, y + 1.06, z1 - 0.09, LIGHT, WOOD); for (const z of [z0 + 0.12, mid, z1 - 0.12]) s.box(-hl + 0.07, y, z - 0.02, -hl + 0.13, y + 1.0, z + 0.02, DARK, METAL);
      const side = (i + q) % 2 ? z0 + 0.12 : z1 - 1.22; for (let j = 0; j < 9; j++) s.box(-hl + 0.0, y + 0.02, side + j * 0.13, -hl + 0.05, y + F - 0.32, side + j * 0.13 + 0.055, TIMBER, WOOD);
      if (rnd() < 0.55) for (const z of [mid - 0.55, mid + 0.5]) { s.box(-hl + 0.65, y + 0.36, z - 0.27, -hl + 1.15, y + 0.42, z + 0.27, LIGHT, WOOD); s.box(-hl + 1.1, y + 0.42, z - 0.27, -hl + 1.16, y + 0.92, z + 0.27, LIGHT, WOOD); for (const e of [-0.24, 0.2]) { s.box(-hl + 0.66, y, z + e, -hl + 0.7, y + 0.38, z + e + 0.04, DARK); s.box(-hl + 1.1, y, z + e, -hl + 1.14, y + 0.38, z + e + 0.04, DARK); } }
      s.quad([f - 0.5, y + F - 0.275, mid - 0.14], [f - 0.22, y + F - 0.275, mid - 0.14], [f - 0.22, y + F - 0.275, mid + 0.14], [f - 0.5, y + F - 0.275, mid + 0.14], on ? [2.6, 1.8, 0.95] : [0.2, 0.14, 0.08], GLOW);
    }
  }
  for (const e of [-1, 1]) s.box(-hl - 0.03, -0.3, e * (hu - 0.09) - 0.16, f + 0.02, top + 0.3, e * (hu - 0.09) + 0.16, WHITE, PLASTER);

  // The hall in the middle: slats of timber over glass, up to a head with the name; behind them the lit stairs.
  const z0 = -W, z1 = W, head = top + 3.3; s.box(f - 0.3, G, z0, f - 0.1, top + 0.4, z1, [0.5, 0.33, 0.17], INSIDE); for (let q = 0; q <= rooms; q++) s.box(-hl - 0.18, G + q * F - 0.34, z0, f, G + q * F, z1, TIMBER, WOOD);
  for (let q = 0; q < rooms; q++) for (let k = 0; k < 12; k++) { const a = z0 + 0.6 + k * 0.62, y = G + q * F + 0.2 + k * 0.215; s.box(f - 0.65, y, a, f - 0.32, y + 0.08, a + 0.62, [0.5, 0.46, 0.4], INSIDE); }
  for (let z = z0; z <= z1 + 0.01; z += 0.3) s.box(-hl - 0.32, G - 0.3, z - 0.05, -hl - 0.18, top + 0.35, z + 0.05, LIGHT, WOOD); glass.quad([-hl - 0.1, G, z0], [-hl - 0.1, G, z1], [-hl - 0.1, top, z1], [-hl - 0.1, top, z0], [1, 1, 1], SKIN.glass);
  s.box(-hl - 0.4, top + 0.3, z0 - 0.3, hl, head, z1 + 0.3, STONE, PLASTER); s.box(-hl - 0.45, head, z0 - 0.35, hl + 0.05, head + 0.12, z1 + 0.35, CAP, METAL);
  for (const [x, r] of [[-hl - 0.43, ALONG], [hl + 0.03, BACK]]) s.print('hotel', x, top + 1.8, 0, r, 7.9, 2.5, LIT, [1.5, 1.4, 1.2]);

  // The ground floor: hall and restaurant behind high panes, a wall of rough stone at both ends.
  const g = 3.7, back = f + 5.2; for (const e of [-1, 1]) s.box(f, -0.3, e > 0 ? hu - 5.2 : -hu, f + 0.45, G, e > 0 ? hu : -hu + 5.2, STONE, SLAB); s.box(f - 0.05, g, -hu, f + 0.3, G, hu, WHITE, PLASTER);
  const A = -hu + 5.2, B = hu - 5.2, room = [0.6, 0.42, 0.24], tile = [0.34, 0.3, 0.25];
  for (let z = A; z < B - 0.1; z += 2.18) s.quad([f, 0.03, z + 2.18], [back, 0.03, z + 2.18], [back, 0.03, z], [f, 0.03, z], tile.map((v) => v * (0.9 + 0.2 * rnd())), INSIDE);
  s.quad([back, 0, A], [back, 0, B], [back, g, B], [back, g, A], room, INSIDE); s.quad([f, g, A], [back, g, A], [back, g, B], [f, g, B], [0.62, 0.55, 0.44], INSIDE); s.quad([f, 0, A], [back, 0, A], [back, g, A], [f, g, A], room, INSIDE); s.quad([back, 0, B], [f, 0, B], [f, g, B], [back, g, B], room, INSIDE);
  for (let z = A + 0.3; z < B; z += 0.42) s.box(back - 0.09, 0, z, back - 0.02, g, z + 0.12, [0.3, 0.17, 0.08], INSIDE); for (let z = A + 1.4; z < B; z += 2.72) for (const x of [f + 1.4, f + 3.6]) downlight(s, x, g - 0.01, z, [4.4, 3.3, 2.0], 0.36);
  s.box(back - 1.5, 0, -3.4, back - 0.8, 1.08, 3.4, [0.26, 0.14, 0.06], INSIDE); s.box(back - 1.6, 1.08, -3.5, back - 0.75, 1.15, 3.5, [0.5, 0.47, 0.42], INSIDE); s.print('spa', back - 0.12, 2.35, 0, ALONG, 3.8, 1.2, LIT, [0.9, 0.85, 0.75]); for (const z of [-1.5, 1.4]) person(s, back - 0.45, z, -Math.PI / 2, [[0.04, 0.05, 0.09], [0.03, 0.03, 0.04], [0.02, 0.015, 0.01]]);
  for (const z of [-7.2, -10.4]) { s.box(f + 1.0, 0, z - 0.95, f + 1.9, 0.42, z + 0.95, [0.1, 0.16, 0.15], INSIDE); s.box(f + 0.85, 0.3, z - 0.95, f + 1.05, 0.82, z + 0.95, [0.1, 0.16, 0.15], INSIDE); s.box(f + 2.5, 0.3, z - 0.5, f + 3.2, 0.36, z + 0.5, [0.25, 0.14, 0.06], INSIDE); lantern(s, f + 2.8, 2.3, z, 0.3, 0.55, [3, 2.2, 1.2]); }
  for (let z = 6.6; z < B - 1; z += 2.5) { s.box(f + 0.9, 0.7, z - 0.42, f + 1.9, 0.75, z + 0.42, [0.3, 0.17, 0.08], INSIDE); s.box(f + 1.36, 0, z - 0.05, f + 1.44, 0.7, z + 0.05, DARK, INSIDE); lantern(s, f + 1.4, 1.75, z, 0.16, 0.34, [3.2, 2.0, 0.9]); for (const e of [-1, 1]) s.box(f + 1.15, 0, z + e * 0.75 - 0.2, f + 1.65, 0.46, z + e * 0.75 + 0.2, [0.12, 0.07, 0.04], INSIDE); if (rnd() < 0.6) person(s, f + 2.25, z, -Math.PI / 2, [[0.3, 0.06, 0.05], [0.05, 0.06, 0.1], [0.02, 0.015, 0.01]]); }
  for (let z = A; z <= B + 0.01; z += (B - A) / 20) s.box(f - 0.02, 0, z - 0.05, f + 0.14, g, z + 0.05, TIMBER, WOOD); s.box(f - 0.02, 0, A, f + 0.14, 0.14, B, TIMBER, WOOD); glass.quad([f + 0.05, 0.14, A], [f + 0.05, 0.14, B], [f + 0.05, g, B], [f + 0.05, g, A], [1, 1, 1], SKIN.glass);
  for (let z = -hu + 2.2; z < hu; z += 4.95) if (Math.abs(z) > 7) downlight(s, -hl + 0.8, G - 0.31, z, [4.2, 3.0, 1.7], 0.34);
  // A roof of timber over the doors, wide enough for a car; it hangs from the hall and stands on nothing.
  const x0 = -hl - 6.2; s.box(x0, 3.75, -7.4, f, 4.05, 7.4, LIGHT, WOOD); s.box(x0 - 0.12, 3.68, -7.5, f, 3.75, 7.5, TIMBER, WOOD); s.box(x0 - 0.14, 3.7, -7.52, x0 - 0.06, 4.12, 7.52, TIMBER, WOOD); s.box(x0 - 0.16, 3.86, -7.4, x0 - 0.14, 3.92, 7.4, WARM, GLOW); for (let z = -6.9; z < 7.3; z += 0.46) s.box(x0 + 0.05, 3.55, z, f - 0.1, 3.68, z + 0.09, TIMBER, WOOD);
  for (const x of [x0 + 1.3, x0 + 3.6, x0 + 5.9]) for (const z of [-5.06, -1.84, 1.84, 5.06]) downlight(s, x, 3.56, z, [4.6, 3.4, 2.0], 0.5); for (const z of [-7.0, 7.0]) lantern(s, x0 + 0.6, 2.55, z, 0.24, 0.62, [2.9, 1.5, 0.6]);
  s.box(-hl - 0.2, 0.02, -2.3, f - 0.1, 0.05, 2.3, [0.05, 0.05, 0.055], FLOOR);
  for (const z of [-18.6, -13.2, -9.4, 9.4, 13.2, 18.6]) { s.box(-hl - 0.2, 0, z - 1.5, -hl + 0.75, 0.48, z + 1.5, STONE, FLOOR); for (const e of [-0.75, 0.75]) s.place(-hl + 0.28, 0.4, z + e, 0, (t) => bush(t, 0, 0, [0.42, 0.72 + 0.2 * Math.abs(Math.sin(z + e)), 0.7], z * 2 + e)); }

  // The roof: deep eaves with a line of light, plant behind a screen, and a bath under tiles from which one looks out.
  s.box(-hl - 1.1, top + 0.28, -hu - 0.9, hl + 0.7, top + 0.52, hu + 0.9, STONE, PLASTER); s.box(-hl - 1.05, top + 0.22, -hu - 0.85, hl + 0.65, top + 0.28, hu + 0.85, LIGHT, WOOD); for (const e of [-1, 1]) s.box(-hl - 1.12, top + 0.36, e > 0 ? z1 + 0.4 : -hu - 0.9, -hl - 1.1, top + 0.42, e > 0 ? hu + 0.9 : z0 - 0.4, [2.4, 1.65, 0.85], GLOW);
  const y = top + 0.52, c = 16.2, w = 6.4, r0 = -hl + 0.6, r1 = 3.4, eave = y + 2.7, ridge = y + 4.5, mid = (r0 + r1) / 2, grey = [0.1, 0.105, 0.115];
  tiled(s, [r0 - 0.7, eave, c - w], [r0 - 0.7, eave, c + w], [mid, ridge, c + w], [mid, ridge, c - w], grey); tiled(s, [r1 + 0.6, eave, c + w], [r1 + 0.6, eave, c - w], [mid, ridge, c - w], [mid, ridge, c + w], grey); s.quad([r0 - 0.7, eave - 0.08, c + w], [r0 - 0.7, eave - 0.08, c - w], [mid, ridge - 0.08, c - w], [mid, ridge - 0.08, c + w], LIGHT, WOOD); s.quad([r1 + 0.6, eave - 0.08, c - w], [r1 + 0.6, eave - 0.08, c + w], [mid, ridge - 0.08, c + w], [mid, ridge - 0.08, c - w], LIGHT, WOOD);
  for (const e of [-1, 1]) { s.quad(...(e > 0 ? [[r0, eave, c + w - 0.5], [r1, eave, c + w - 0.5], [mid, ridge - 0.2, c + w - 0.5]] : [[r1, eave, c - w + 0.5], [r0, eave, c - w + 0.5], [mid, ridge - 0.2, c - w + 0.5]]), [mid, ridge - 0.2, c + e * (w - 0.5)], WHITE, PLASTER); }
  for (let z = c - w + 0.5; z <= c + w - 0.4; z += (2 * w - 1) / 5) for (const x of [r0, r1]) s.box(x - 0.09, y, z - 0.09, x + 0.09, eave + 0.05, z + 0.09, TIMBER, WOOD); s.box(r1 - 0.12, y, c - w + 0.5, r1, eave, c + w - 0.5, LIGHT, WOOD); s.box(r0 + 0.6, y, c - w + 1.2, r1 - 1.4, y + 0.55, c + w - 1.2, STONE, SLAB); s.box(r0 + 0.8, y + 0.5, c - w + 1.4, r1 - 1.6, y + 0.56, c + w - 1.4, [0.05, 0.16, 0.17], INSIDE); for (const z of [c - 3.4, c, c + 3.4]) lantern(s, mid, eave - 0.6, z, 0.24, 0.5, [2.9, 1.7, 0.75]);
  s.box(r0 - 0.1, y, c - w + 0.4, r0 + 0.02, y + 0.95, c + w - 0.4, LIGHT, WOOD);
  for (let z = -hu + 2; z < -W - 2; z += 0.34) s.box(-1.2, y, z, -1.12, y + 1.9, z + 0.2, CAP, METAL); for (const z of [-22, -17.5, -13]) { s.box(0.2, y, z, 3.4, y + 1.5, z + 2.6, [0.42, 0.43, 0.43], SKIN.ribs); s.tube([[1.8, y + 1.5, z + 1.3], [1.8, y + 1.62, z + 1.3]], 0.85, DARK, 18); }

  // The rear, seen from the road over the pass: windows of the corridors, pipes, the door of the kitchen.
  for (let q = 0; q < rooms; q++) for (let i = 0; i < n; i++) { const z = -hu + (i + 0.5) * W, yy = G + q * F + 0.95; s.box(hl - 0.02, yy - 0.08, z - 0.98, hl + 0.09, yy, z + 0.98, CAP, METAL); const lit = rnd() < 0.7 ? 0.8 : 0.1; s.box(hl - 0.02, yy, z - 0.9, hl + 0.02, yy + 1.25, z + 0.9, [0.5, 0.36, 0.2].map((v) => v * lit), INSIDE); for (const e of [-0.9, 0, 0.9]) s.box(hl + 0.01, yy, z + e - 0.03, hl + 0.06, yy + 1.25, z + e + 0.03, DARK, METAL); s.box(hl - 0.02, yy + 1.25, z - 0.98, hl + 0.12, yy + 1.33, z + 0.98, CAP, METAL); }
  for (let q = 0; q <= rooms; q++) s.box(hl - 0.02, G + q * F - 0.3, -hu, hl + 0.16, G + q * F - 0.08, hu, TIMBER, WOOD); s.box(hl - 0.02, -0.3, -hu - 0.02, hl + 0.06, 3.4, hu + 0.02, STONE, SLAB);
  for (let z = z0; z <= z1 + 0.01; z += 0.3) s.box(hl + 0.1, G - 0.3, z - 0.05, hl + 0.26, top + 0.35, z + 0.05, LIGHT, WOOD);
  for (let q = 0; q < rooms; q++) for (const z of [-20.3, -11.2, 6.7, 15.8, 24.8]) { const y = G + q * F + 0.35; s.box(hl + 0.1, y, z - 0.42, hl + 0.44, y + 0.62, z + 0.42, [0.44, 0.45, 0.44], METAL); s.tube([[hl + 0.44, y + 0.31, z - 0.08], [hl + 0.45, y + 0.31, z - 0.08]], 0.24, DARK, 14); }
  for (const z of [-22.5, -9, 9, 22.5]) s.tube([[hl + 0.12, 0, z], [hl + 0.12, top + 0.3, z]], 0.06, STEEL, 8); s.box(hl - 0.02, 0, -16, hl + 0.05, 2.2, -14.6, [0.2, 0.22, 0.22], METAL); s.box(hl - 0.02, 0, 12, hl + 0.05, 3, 15.4, [0.3, 0.31, 0.31], SKIN.ribs);
  for (const e of [-1, 1]) for (let q = 0; q < rooms; q++) for (let k = 0; k < 14; k++) s.box(f + 2.2 + k * 0.17, G + q * F + 0.1, e * hu - (e > 0 ? 0 : 0.06), f + 2.29 + k * 0.17, G + q * F + 2.6, e * hu + (e > 0 ? 0.06 : 0), TIMBER, WOOD);
}

/** Stretch of the deck at the edge of the valley: first and last metre along the road. */
export const DECK = { from: -34, to: 116, high: -1.75, near: 0.2, far: -5.4, lamps: [-30, -6, 18, 42, 66, 90, 112] };
/**
 * The deck over the slope: boards on beams, a rail of wire one looks through, benches, telescopes, a board that names what one sees.
 * @param {(u: number, l: number, fn: (t: object) => void, lift?: number) => void} put draws in local axes at a place of the yard, on the height of its edge
 */
export function viewDeck(put, glass) {
  const { from, to, high: H, near, far, lamps } = DECK, L = 6, rnd = roll(5);
  for (let u = from; u < to - 0.1; u += L) put(u + L / 2, 0, (s) => {
    s.box(far, H - 0.1, -L / 2 - 0.02, near, H, L / 2 + 0.02, [0.27, 0.165, 0.085], WOOD, { top: WOOD });
    for (let x = far + 0.14; x < near; x += 0.14) s.box(x - 0.006, H, -L / 2, x + 0.006, H + 0.003, L / 2, [0.05, 0.03, 0.018], FLOOR);
    s.box(far + 0.2, H - 0.42, -L / 2, far + 0.38, H - 0.1, L / 2, TIMBER, WOOD); s.box(far + 0.1, H - 0.34, -0.12, near - 0.3, H - 0.1, 0.12, TIMBER, WOOD); s.beam([far + 0.4, H - 0.4, 0], [near - 0.2, H - 3.4, 0], 0.2, 0.24, TIMBER, WOOD); 
    for (const z of [-L / 2, 0]) s.box(far + 0.03, H, z - 0.035, far + 0.1, H + 1.05, z + 0.035, DARK, METAL); s.box(far, H + 1.05, -L / 2, far + 0.14, H + 1.1, L / 2, LIGHT, WOOD); for (const y of [0.18, 0.36, 0.54, 0.72, 0.9]) s.tube([[far + 0.065, H + y, -L / 2], [far + 0.065, H + y, L / 2]], 0.008, STEEL, 4);
  });
  for (const u of [from, to]) put(u, 0, (s) => { for (const x of [far + 0.06, far + 1.8, far + 3.6, near - 0.2]) s.box(x, H, -0.035, x + 0.07, H + 1.05, 0.035, DARK, METAL); s.box(far, H + 1.05, -0.05, near - 0.2, H + 1.1, 0.05, LIGHT, WOOD); for (const y of [0.18, 0.36, 0.54, 0.72, 0.9]) s.tube([[far, H + y, 0], [near - 0.3, H + y, 0]], 0.008, STEEL, 4); });
  for (const u of lamps) put(u, 0, (s) => { s.tube([[near - 0.45, H, 0], [near - 0.45, H + 5.2, 0]], [0.06, 0.04], DARK, 8); s.box(near - 0.62, H + 5.2, -0.17, near - 0.28, H + 5.26, 0.17, DARK, METAL); s.quad([near - 0.58, H + 5.19, -0.13], [near - 0.32, H + 5.19, -0.13], [near - 0.32, H + 5.19, 0.13], [near - 0.58, H + 5.19, 0.13], [4.6, 3.4, 2.0], GLOW); });
  // Telescopes at the rail, benches behind them, people here and there.
  for (let u = from + 9, k = 0; u < to - 4; u += 18, k++) put(u, 0, (s) => {
    s.tube([[far + 0.5, H, 0], [far + 0.5, H + 0.06, 0], [far + 0.5, H + 0.07, 0], [far + 0.5, H + 1.15, 0]], [0.2, 0.2, 0.05, 0.05], [0.05, 0.17, 0.2], 10); s.box(far + 0.3, H + 1.15, -0.14, far + 0.72, H + 1.42, 0.14, [0.05, 0.17, 0.2], METAL); for (const z of [-0.07, 0.07]) { s.tube([[far + 0.02, H + 1.3, z], [far + 0.32, H + 1.3, z]], [0.065, 0.05], CAP, 10); s.tube([[far + 0.7, H + 1.31, z], [far + 0.82, H + 1.31, z]], 0.035, DARK, 8); }
    for (const z of [-6, 6]) { for (const x of [0, 0.15, 0.3]) s.box(far + 2.5 + x, H + 0.42, z - 0.95, far + 2.62 + x, H + 0.47, z + 0.95, LIGHT, WOOD); for (const e of [-0.75, 0.68]) s.box(far + 2.52, H, z + e, far + 2.9, H + 0.42, z + e + 0.07, DARK, METAL); s.beam([far + 3.0, H + 0.62, z - 0.95], [far + 3.0, H + 0.62, z + 0.95], 0.05, 0.12, LIGHT, WOOD); }
    if (k % 3 !== 1) { const c = [[0.36, 0.1, 0.07], [0.09, 0.14, 0.2], [0.42, 0.38, 0.3], [0.08, 0.17, 0.11]][k % 4]; person(s, far + 1.05, rnd() * 0.4 - 0.2, -Math.PI / 2, [c, [0.05, 0.055, 0.08], [0.02, 0.015, 0.012]], PLASTER, 0.9, H); person(s, far + 0.85, 1.5 + rnd(), -Math.PI / 2 + 0.3, [[0.4, 0.38, 0.35], [0.09, 0.08, 0.07], [0.03, 0.02, 0.012]], PLASTER, 0.2, H); }
  });
  for (const u of [5, 61, 100]) put(u, 0, (s) => { // steps down along the wall, and a board
    for (let k = 0; k < 8; k++) s.box(near - 1.15, H, 1.2 + k * 0.32, near - 0.05, H + 0.21 * (k + 1), 1.52 + k * 0.32, LIGHT, WOOD); for (const z of [1.2, 3.76]) s.box(near - 1.2, H, z - 0.03, near - 1.14, z > 2 ? 1.0 : H + 1.1, z + 0.03, DARK, METAL); s.beam([near - 1.17, H + 1.1, 1.2], [near - 1.17, 1.0, 3.76], 0.05, 0.06, LIGHT, WOOD);
    for (const z of [-1.1, 0.5]) s.box(far + 0.55, H, z - 0.03, far + 0.6, H + 1.0, z + 0.03, DARK, METAL); s.quad([far + 0.35, H + 0.92, -1.2], [far + 0.85, H + 1.1, -1.2], [far + 0.85, H + 1.1, 0.6], [far + 0.35, H + 0.92, 0.6], [0.12, 0.2, 0.16], PLASTER);
  });
}
