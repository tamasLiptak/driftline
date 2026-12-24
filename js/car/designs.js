// Shapes of the cars, in metres. y = 0 ground, z = 0 midway between the axles, +z forward.
// Curves are [position, value] pairs. side/front/rear say how far the skin sits inside the plan outline at a height.

/** Smooth bump: 1 inside `a`, 0 outside `b`. */
const bump = (v, a, b) => { const t = Math.min(1, Math.max(0, (b - v) / (b - a))); return t * t * (3 - 2 * t); };

/** Line around a wheel opening at radius r, for a crease of the flank: [[z, y], ...] over the upper part of the wheel. */
const archLine = (z, y, r) => Array.from({ length: 13 }, (_, k) => { const a = Math.PI * (0.18 + 0.64 * k / 12); return [z - r * Math.cos(a), y + r * Math.sin(a)]; });

const RAIJIN_FENDER = [[0.18, 0.05], [0.26, 0.02], [0.45, 0.008], [0.62, 0], [0.76, 0], [0.81, 0.006], [0.9, 0.032], [0.98, 0.062]];
const RAIJIN_DOOR = [[0.18, 0.045], [0.26, 0.026], [0.36, 0.024], [0.5, 0.027], [0.64, 0.017], [0.77, 0.004], [0.82, 0.009], [0.9, 0.032], [0.98, 0.062]];

// Flank of the Kaido: between the wheels, and where the bumpers run round to them (what 'front bumper' and 'rear bumper' add comes on top).
const KAIDO_UPPER = [[0.6, 0], [0.7, 0.005], [0.8, 0.013], [0.92, 0.024]];
const KAIDO_DOOR = [[0.18, 0.04], [0.26, 0.022], [0.38, 0.01], [0.5, 0.002], ...KAIDO_UPPER];
const KAIDO_FRONT = [[0.18, 0.022], [0.22, 0.006], [0.28, -0.002], [0.36, -0.005], [0.48, -0.003], [0.54, 0], ...KAIDO_UPPER];
const KAIDO_REAR = [[0.18, 0.03], [0.22, 0.01], [0.28, -0.002], [0.36, -0.005], [0.48, -0.003], [0.54, 0], ...KAIDO_UPPER];

/** Half width of the plateau on the bonnet of the Brawler at z. */
const plateau = (z) => 0.36 + 0.1 * (z - 0.6) / 1.6;

// Flank of the Brawler from the sill up: at the wheels full and upright, at the door hollow below the character line; both roll under to the sill.
const BRAWLER_FRONT = [[0.18, 0.05], [0.26, 0.02], [0.36, 0.009], [0.5, 0.003], [0.68, 0], [0.76, 0.002], [0.82, 0.011], [0.9, 0.034]];
const BRAWLER_DOOR = [[0.18, 0.062], [0.25, 0.036], [0.32, 0.024], [0.44, 0.026], [0.56, 0.027], [0.68, 0.016], [0.78, 0.004], [0.83, 0.008], [0.9, 0.028], [1.02, 0.08]];
const BRAWLER_REAR = [[0.18, 0.05], [0.26, 0.02], [0.36, 0.007], [0.5, 0], [0.72, 0], [0.82, 0.004], [0.9, 0.016], [0.96, 0.036], [1.04, 0.075]];

// Flank of the Valkor: full fenders, between them a door that is hollow below the shoulder and comes out again to the sill.
/** Section of the Valkor's flank: how many millimetres the skin lies inside the outline, from the sill upwards at these heights. */
const LEVELS = [0.18, 0.24, 0.31, 0.36, 0.42, 0.48, 0.54, 0.6, 0.65, 0.7, 0.74, 0.78, 0.82, 0.86, 0.9, 0.94, 0.98, 1.02, 1.05];
const levels = (...mm) => mm.map((v, i) => [LEVELS[i], v / 1000]);
/** Sections all round, from the middle of the nose to the middle of the tail. Inside the wheel openings the numbers only carry on what is above. */
const VALKOR_HULL = [
  { s: 0, rim: 0.768, side: levels(70, 50, 34, 26, 16, 10, 4, 0, 8, 43, 94, 165, 250, 345, 470) },
  { s: 0.2, rim: 0.775, side: levels(65, 50, 40, 32, 18, 6, 4, 10, 23, 46, 72, 138, 246, 330, 450) },
  { s: 0.35, rim: 0.795, side: levels(60, 50, 42, 34, 19, 6, 2, 16, 29, 50, 85, 146, 230, 320, 438) },
  { s: 0.5, rim: 0.802, side: levels(60, 50, 45, 41, 29, 14, 8, 40, 60, 76, 116, 175, 246, 320, 435) },
  { s: 0.6, rim: 0.804, side: levels(56, 30, 36, 34, 24, 8, 7, 41, 65, 85, 108, 168, 246, 338, 440) },
  { s: 0.7, rim: 0.806, side: levels(50, 5, -8, -7, 0, 7, 5, 33, 61, 82, 104, 162, 236, 335, 458) },
  { s: 0.8, rim: 0.808, side: levels(50, 10, 12, 9, 11, 8, -3, 19, 50, 72, 100, 145, 226, 324, 464) },
  { s: 0.9, rim: 0.824, side: levels(50, 18, 22, 17, 8, -4, -14, 4, 37, 58, 83, 132, 214, 312, 461) },
  { s: 1, rim: 0.840, side: levels(30, 5, -4, -8, -12, -13, -8, 4, 25, 51, 74, 118, 197, 298, 460, 463, 465, 468, 470) },
  { s: 1.1, rim: 0.842, side: levels(20, 2, -5, -6, -8, -10, -8, 1, 16, 44, 66, 95, 149, 216, 348, 399, 427, 454, 475) },
  { s: 1.2, rim: 0.862, side: levels(-4, -4, -4, -4, -4, -4, -4, -4, -1, 20, 45, 67, 94, 126, 174, 254, 318, 382, 429) },
  { s: 1.35, rim: 0.886, side: levels(-4, -4, -4, -4, -4, -4, -4, -4, -4, -2, 6, 25, 46, 67, 88, 115, 203, 291, 357) },
  { s: 1.5, rim: 0.896, side: levels(-4, -4, -4, -4, -4, -4, -4, -4, -4, 0, 3, 14, 30, 47, 63, 80, 157, 245, 311) },
  { s: 1.65, rim: 0.901, side: levels(-4, -4, -4, -4, -4, -4, -4, -4, -4, 0, 4, 15, 29, 43, 57, 71, 138, 226, 292) },
  { s: 1.8, rim: 0.905, side: levels(-4, -4, -4, -4, -4, -4, -4, 3, 4, 11, 21, 30, 38, 46, 53, 61, 119, 207, 273) },
  { s: 1.95, rim: 0.906, side: levels(50, 42, 30, 24, 20, 17, 18, 22, 25, 29, 36, 42, 45, 48, 51, 55, 109, 197, 263) },
  { s: 2.1, rim: 0.908, side: levels(56, 57, 49, 46, 50, 50, 45, 38, 33, 30, 36, 42, 44, 47, 50, 52, 102, 190, 256) },
  { s: 2.35, rim: 0.91, side: levels(56, 58, 47, 39, 43, 44, 37, 30, 25, 21, 27, 34, 39, 43, 47, 51, 97, 185, 251) },
  { s: 2.65, rim: 0.913, side: levels(56, 60, 49, 32, 35, 38, 31, 23, 18, 13, 13, 21, 29, 36, 44, 52, 94, 182, 248) },
  { s: 3.05, rim: 0.919, side: levels(56, 67, 55, 31, 33, 35, 30, 22, 16, 12, 11, 18, 26, 34, 43, 51, 82, 170, 236) },
  { s: 3.4, rim: 0.926, side: levels(56, 70, 62, 50, 38, 39, 35, 28, 23, 20, 19, 23, 30, 36, 43, 49, 64, 152, 218) },
  { s: 3.7, rim: 0.934, side: levels(56, 66, 60, 55, 49, 44, 42, 38, 34, 31, 31, 34, 37, 41, 45, 49, 53, 132, 198) },
  { s: 3.9, rim: 0.94, side: levels(50, 42, 32, 27, 22, 20, 19, 20, 21, 23, 26, 31, 35, 40, 45, 50, 55, 122, 188) },
  { s: 4.1, rim: 0.947, side: levels(-4, -4, -4, -4, -4, -4, -4, 2, 3, 4, 9, 18, 26, 34, 42, 50, 58, 113, 179) },
  { s: 4.3, rim: 0.955, side: levels(-4, -4, -4, -4, -4, -4, -4, -4, -4, 0, 3, 10, 20, 31, 41, 51, 61, 101, 167) },
  { s: 4.5, rim: 0.962, side: levels(-4, -4, -4, -4, -4, -4, -4, -4, -4, 0, 4, 13, 24, 34, 45, 56, 67, 93, 159) },
  { s: 4.7, rim: 0.97, side: levels(-4, -4, -4, -4, -4, -4, 0, 1, 6, 14, 22, 32, 41, 50, 60, 69, 79, 88, 154) },
  { rear: true, s: 1.285, rim: 0.975, side: levels(40, 26, 20, 15, 12, 12, 13, 15, 18, 24, 31, 39, 49, 59, 69, 79, 89, 99, 155) },
  { rear: true, s: 1.185, rim: 0.98, side: levels(42, 30, 27, 26, 24, 22, 21, 21, 23, 27, 31, 40, 52, 64, 76, 88, 100, 113, 160) },
  { rear: true, s: 1.085, rim: 0.985, side: levels(46, 34, 27, 25, 24, 22, 20, 19, 20, 22, 25, 33, 45, 61, 76, 94, 114, 146, 191) },
  { rear: true, s: 0.985, rim: 0.99, side: levels(50, 36, 26, 23, 20, 17, 14, 12, 12, 12, 14, 20, 35, 50, 66, 89, 114, 160, 223) },
  { rear: true, s: 0.885, rim: 0.993, side: levels(70, 50, 42, 40, 39, 33, 19, 7, 3, 4, 9, 19, 36, 51, 67, 84, 112, 153, 238) },
  { rear: true, s: 0.785, rim: 0.992, side: levels(90, 60, 45, 38, 35, 31, 31, 38, 40, 38, 37, 43, 57, 68, 79, 93, 112, 137, 238) },
  { rear: true, s: 0.685, rim: 1.001, side: levels(120, 80, 46, 32, 23, 17, 21, 40, 56, 64, 67, 73, 82, 90, 95, 104, 114, 126, 230) },
  { rear: true, s: 0.585, rim: 1.004, side: levels(150, 100, 50, 27, 11, 6, 8, 26, 56, 76, 86, 94, 101, 106, 107, 109, 114, 117, 200) },
  { rear: true, s: 0.485, rim: 1.016, side: levels(160, 110, 50, 24, 6, 1, 8, 25, 59, 88, 100, 107, 113, 117, 115, 111, 108, 107, 165) },
  { rear: true, s: 0.285, rim: 1.034, side: levels(170, 115, 50, 24, 5, 1, 12, 25, 59, 97, 118, 128, 138, 147, 146, 108, 93, 90, 140) },
  { rear: true, s: 0, rim: 1.037, side: levels(170, 115, 50, 24, 4, 5, 10, 20, 53, 90, 117, 128, 139, 149, 148, 98, 80, 78, 125) },
];
/** Heights of bonnet, belt and boot across the car. */
const VALKOR_DECK = [
  { z: 2.3, top: [[0, 0.61], [0.2, 0.6], [0.35, 0.54], [0.5, 0.44], [0.9, 0.15]] },
  { z: 2.2, top: [[0, 0.737], [0.1, 0.747], [0.2, 0.747], [0.3, 0.734], [0.4, 0.665], [0.5, 0.57], [0.6, 0.46], [0.9, 0.2]] },
  { z: 2.1, top: [[0, 0.79], [0.1, 0.8], [0.2, 0.8], [0.3, 0.791], [0.4, 0.762], [0.5, 0.725], [0.6, 0.66], [0.7, 0.565], [0.9, 0.34]] },
  { z: 2, top: [[0, 0.836], [0.1, 0.842], [0.2, 0.837], [0.3, 0.829], [0.4, 0.812], [0.5, 0.791], [0.6, 0.767], [0.7, 0.714], [0.78, 0.63], [0.9, 0.45]] },
  { z: 1.9, top: [[0, 0.875], [0.2, 0.88], [0.4, 0.858], [0.45, 0.848], [0.57, 0.825], [0.69, 0.832], [0.74, 0.828], [0.78, 0.768]] },
  { z: 1.75, top: [[0, 0.917], [0.2, 0.919], [0.4, 0.906], [0.458, 0.897], [0.624, 0.872], [0.79, 0.856], [0.84, 0.85], [0.88, 0.79]] },
  { z: 1.6, top: [[0, 0.947], [0.2, 0.945], [0.4, 0.932], [0.465, 0.924], [0.661, 0.903], [0.857, 0.883], [0.907, 0.877], [0.947, 0.817]] },
  { z: 1.43, top: [[0, 0.968], [0.2, 0.966], [0.4, 0.956], [0.474, 0.948], [0.679, 0.922], [0.884, 0.896], [0.934, 0.889], [0.974, 0.829]] },
  { z: 1.2, top: [[0, 0.988], [0.2, 0.986], [0.4, 0.978], [0.49, 0.972], [0.69, 0.938], [0.889, 0.903], [0.939, 0.895], [0.979, 0.835]] },
  { z: 1, top: [[0, 1.002], [0.2, 0.999], [0.4, 0.994], [0.5, 0.988], [0.538, 0.985], [0.714, 0.946], [0.889, 0.906], [0.939, 0.894], [0.979, 0.834]] },
  { z: 0.8, top: [[0, 1.006], [0.2, 1.004], [0.4, 1.001], [0.5, 0.998], [0.6, 0.994], [0.66, 0.989], [0.774, 0.949], [0.889, 0.908], [0.939, 0.89], [0.979, 0.83]] },
  { z: 0.4, top: [[0, 0.965], [0.2, 0.965], [0.4, 0.965], [0.5, 0.965], [0.6, 0.965], [0.7, 0.968], [0.75, 0.969], [0.819, 0.94], [0.887, 0.912], [0.937, 0.891], [0.977, 0.831]] },
  { z: 0, top: [[0, 0.988], [0.2, 0.988], [0.4, 0.988], [0.5, 0.988], [0.6, 0.988], [0.7, 0.988], [0.75, 0.987], [0.819, 0.952], [0.887, 0.917], [0.937, 0.891], [0.977, 0.831]] },
  { z: -0.45, top: [[0, 1.006], [0.2, 1.006], [0.4, 1.006], [0.5, 1.006], [0.6, 1.006], [0.7, 1.008], [0.75, 1.006], [0.819, 0.966], [0.888, 0.925], [0.938, 0.896], [0.978, 0.836]] },
  { z: -1, top: [[0, 1.016], [0.2, 1.016], [0.4, 1.016], [0.5, 1.016], [0.6, 1.016], [0.7, 1.018], [0.75, 1.015], [0.82, 0.978], [0.89, 0.941], [0.94, 0.914], [0.98, 0.854]] },
  { z: -1.4, top: [[0, 1.045], [0.2, 1.045], [0.4, 1.045], [0.5, 1.045], [0.6, 1.042], [0.7, 1.04], [0.75, 1.027], [0.82, 0.991], [0.891, 0.956], [0.941, 0.931], [0.981, 0.871]] },
  { z: -1.8, top: [[0, 1.112], [0.2, 1.109], [0.4, 1.106], [0.5, 1.099], [0.6, 1.083], [0.628, 1.075], [0.741, 1.023], [0.854, 0.971], [0.904, 0.948], [0.944, 0.888]] },
  { z: -2, top: [[0, 1.101], [0.2, 1.098], [0.4, 1.088], [0.5, 1.08], [0.537, 1.076], [0.666, 1.03], [0.794, 0.981], [0.844, 0.963], [0.884, 0.903]] },
  { z: -2.1, top: [[0, 1.083], [0.2, 1.08], [0.4, 1.072], [0.518, 1.063], [0.635, 1.034], [0.752, 0.987], [0.802, 0.97], [0.842, 0.91]] },
  { z: -2.2, top: [[0, 1.067], [0.2, 1.065], [0.4, 1.056], [0.5, 1.049], [0.6, 1.035], [0.7, 1.008], [0.75, 0.978], [0.8, 0.925], [0.9, 0.78]] },
  { z: -2.3, top: [[0, 1.054], [0.2, 1.052], [0.4, 1.044], [0.5, 1.036], [0.6, 1.021], [0.66, 1.0], [0.71, 0.965], [0.8, 0.84], [0.9, 0.68]] },
  { z: -2.4, top: [[0, 1.044], [0.2, 1.041], [0.35, 1.034], [0.45, 1.022], [0.55, 0.998], [0.61, 0.955], [0.7, 0.82], [0.85, 0.6]] },
  { z: -2.5, top: [[0, 0.99], [0.2, 0.975], [0.35, 0.92], [0.5, 0.8], [0.7, 0.52]] },
];

export const DESIGNS = {
  /** Small two-door hatch coupe of the eighties: folded steel, a dark row of lamps under a sharp bonnet edge, bumpers of their own. */
  kaido86: {
    size: { length: 4.2, width: 1.66, height: 1.3, wheelbase: 2.4, trackWidth: 1.42, wheelRadius: 0.295 },
    halfWidth: 0.83, axle: 1.2, wheelY: 0.295, arch: 0.362, sill: 0.19, tireWidth: 0.195,
    outline: [[0, 2.06], [0.4, 2.05], [0.62, 2.018], [0.745, 1.925], [0.795, 1.74], [0.815, 1.35], [0.828, 0.6], [0.83, -0.2], [0.828, -1.2], [0.814, -1.75], [0.78, -1.98], [0.685, -2.09], [0.42, -2.132], [0, -2.14]],
    topY: [[-2.14, 0.848], [-1.95, 0.884], [-1.5, 0.9], [-0.5, 0.892], [0.6, 0.885], [0.75, 0.878], [1.2, 0.838], [1.7, 0.788], [2.06, 0.749]],
    crown: 0.022, shoulder: [0.009, 0.008, 0.012],
    // Outside the bonnet and the glass the top falls away to the belt line: a hard fold from the front lamp to the tail lamp.
    relief: (x) => -3.6 * Math.max(0, x - 0.708) ** 2,
    // Upright flat flank; in front of and behind the wheels the lower half belongs to the bumpers. The change lies under the bolt-on arches.
    stations: [{ z: -1.68, side: KAIDO_REAR }, { z: -1.44, side: KAIDO_DOOR }, { z: 1.44, side: KAIDO_DOOR }, { z: 1.66, side: KAIDO_FRONT }],
    // Bumper, its shelf, the row of lamps leaning back, the edge of the bonnet standing over it.
    front: [[0.18, 0.05], [0.215, 0.012], [0.26, -0.002], [0.33, -0.006], [0.45, -0.006], [0.54, -0.001], [0.553, 0.004], [0.58, 0.016], [0.7, 0.03], [0.715, 0.027], [0.76, 0.03]],
    // Bumper, shelf, the row of lamps, the panel over it that leans out to an edge.
    rear: [[0.18, 0.07], [0.22, 0.022], [0.27, 0.002], [0.33, -0.006], [0.45, -0.006], [0.54, -0.001], [0.553, 0.004], [0.575, 0.024], [0.6, 0.032], [0.745, 0.044], [0.77, 0.045], [0.85, 0.074], [0.9, 0.092]],
    creases: [
      { name: 'split', on: 'flank', line: [[-1.75, 0.556], [1.7, 0.556]], depth: 0.006, sharp: 0.45, width: [0.12, 0.09], fade: 0.1 },
      { name: 'front bumper', on: 'flank', line: [[1.42, 0.545], [2.3, 0.545]], depth: 0.018, sharp: 1, width: [0.3, 0.007], fade: 0.03 },
      { name: 'rear bumper', on: 'flank', line: [[-2.4, 0.545], [-1.42, 0.545]], depth: 0.02, sharp: 1, width: [0.3, 0.007], fade: 0.03 },
      { name: 'tail edge', on: 'flank', line: [[-2.4, 0.768], [-1.97, 0.768]], depth: 0.016, sharp: 1, width: [0.008, 0.09], fade: 0.08 },
      { name: 'bonnet', on: 'top', line: [[0.66, 0.5], [2.03, 0.44]], depth: 0.005, sharp: 1, width: [0.3, 0.1], fade: [0.06, 0.2] },
    ],
    flare: [0.006, 0.008], flareWidth: 0.07,
    floor: 0.43, consoleH: 0.2,
    cuts: [
      // One row for lamps and grille, one for tail lamps and plate: the parts inside are separate.
      { name: 'nose', centre: true, round: 0.012, pts: [[0, 0.57], [0.955, 0.57], [0.93, 0.688], [0, 0.708]] },
      { name: 'slot', centre: true, round: 0.01, pts: [[0, 0.392], [0.4, 0.392], [0.4, 0.44], [0, 0.44]] },
      { name: 'mouth', centre: true, round: 0.016, pts: [[0, 0.242], [0.66, 0.244], [0.63, 0.318], [0, 0.318]] },
      { name: 'marker', round: 0.008, pts: [[0.46, 0.39], [0.76, 0.39], [0.76, 0.442], [0.46, 0.442]] },
      { name: 'band', rear: true, centre: true, round: 0.012, pts: [[0, 0.602], [0.945, 0.602], [0.925, 0.744], [0, 0.744]] },
      { name: 'handle', round: 0.007, pts: [[2.98, 0.735], [3.115, 0.735], [3.115, 0.768], [2.98, 0.768]] },
    ],
    cabin: {
      base: { front: 0.77, a: [0.705, 0.58], c: [0.71, -1.62], rear: -1.91, bow: 0.012 },
      top: { front: 0.13, a: [0.54, 0.03], c: [0.525, -0.86], rear: -0.97, bow: 0.01 },
      round: 0.065, fillet: 0.042, bulge: 0.01,
      roof: [[-1.02, 1.238], [-0.7, 1.277], [-0.3, 1.299], [0.0, 1.291], [0.15, 1.27]], roofCrown: 0.018,
      openings: {
        screen: { gap: 0.03, lo: 0.05, hi: 0.97, round: 0.03 }, rear: { gap: 0.05, lo: 0.06, hi: 0.955, round: 0.045 },
        side: [[0.45, 0.925, 0.03], [-1.33, 0.932, 0.035], [-1.365, 0.965, 0.03], [-0.79, 1.186, 0.05], [-0.4, 1.222, 0.2], [-0.045, 1.207, 0.035]],
      },
      post: { z: [-0.56, -0.52], w: 0.07 }, ditch: 0.47,
    },
  },

  /** Wide muscle coupe: long bonnet with a plateau, short deck, a hip over the rear wheel, a deep black slot across the nose, a gloss band across the tail. */
  brawlerV8: {
    size: { length: 4.8, width: 1.92, height: 1.36, wheelbase: 2.72, trackWidth: 1.6, wheelRadius: 0.34 },
    halfWidth: 0.96, axle: 1.36, wheelY: 0.34, arch: 0.4, sill: 0.2, tireWidth: 0.27, tailSill: 0.206,
    outline: [[0, 2.34], [0.42, 2.33], [0.72, 2.288], [0.862, 2.175], [0.912, 1.9], [0.932, 1.36], [0.914, 0.5], [0.908, 0], [0.93, -0.8], [0.955, -1.36], [0.94, -1.9], [0.905, -2.2], [0.808, -2.375], [0.46, -2.445], [0, -2.46]],
    topY: [[-2.46, 0.972], [-2.3, 1.004], [-1.75, 1.028], [-1.35, 1.018], [-0.8, 0.972], [-0.2, 0.948], [0.5, 0.948], [0.75, 0.943], [1.5, 0.905], [2.1, 0.842], [2.34, 0.785]], // a hip over the rear wheel
    crown: 0.035, shoulder: [0.048, 0.03, 0.022],
    // Plateau on the bonnet: its straight edges run from the foot of the windscreen out to the lamps.
    relief: (x, z) => { const e = plateau(z); return 0.04 * bump(x, e, e + 0.075) * bump(-z, -0.98, -0.62) * bump(z, 1.8, 2.24); },
    stations: [{ z: -1.45, side: BRAWLER_REAR }, { z: -0.1, side: BRAWLER_DOOR }, { z: 1.45, side: BRAWLER_FRONT }],
    // A brow over the slot that leans out, the slot, then a tall smooth bumper that rolls under.
    front: [[0.18, 0.12], [0.21, 0.055], [0.25, 0.024], [0.33, 0.008], [0.4, 0.002], [0.47, 0], [0.525, 0.006], [0.545, 0.016], [0.62, 0.012], [0.69, 0.004], [0.715, -0.003], [0.74, -0.003], [0.77, 0.006]],
    // Lower piece tucked in, an upright bumper, the band of the lamps a little inside, the edge of the boot over it.
    rear: [[0.18, 0.15], [0.23, 0.092], [0.3, 0.048], [0.37, 0.02], [0.42, 0.006], [0.5, 0], [0.66, 0.003], [0.695, 0.008], [0.712, 0.02], [0.87, 0.03], [0.888, 0.022], [0.92, 0.006], [0.96, 0.002], [1.0, 0.006]],
    creases: [
      // From behind the front wheel level through the door, then up in a hip over the rear wheel and into the pillar.
      { name: 'waist', on: 'flank', line: [[-1.95, 0.905], [-1.5, 0.897], [-1.15, 0.868], [-0.8, 0.82], [-0.4, 0.786], [0.3, 0.774], [1.02, 0.766]], depth: 0.013, sharp: 1, width: [0.17, 0.075], fade: [0.24, 0.3] },
      { name: 'front fender', on: 'flank', line: archLine(1.36, 0.34, 0.47), depth: 0.012, sharp: 0.9, width: [0.055, 0.02], fade: 0.14 },
      { name: 'rear fender', on: 'flank', line: archLine(-1.36, 0.34, 0.476), depth: 0.013, sharp: 0.9, width: [0.055, 0.02], fade: 0.14 },
      { name: 'sill', on: 'flank', line: [[-0.86, 0.345], [0.86, 0.33]], depth: 0.009, sharp: 1, width: [0.06, 0.12], fade: 0.24 },
      { name: 'rear step', on: 'flank', line: [[-2.6, 0.402], [-2.2, 0.398], [-1.82, 0.385]], depth: 0.013, sharp: 1, width: [0.007, 0.12], fade: 0.06 },
      { name: 'plateau', on: 'top', line: [[0.66, plateau(0.66)], [2.2, plateau(2.2)]], depth: 0.005, sharp: 1, width: [0.22, 0.06], fade: [0.25, 0.2] },
      { name: 'wing', on: 'top', line: [[0.75, 0.812], [2.0, 0.782]], depth: 0.008, sharp: 0.8, width: [0.14, 0.07], fade: [0.22, 0.25] },
    ],
    archLip: { width: 0.013, turn: 0.026 },
    flare: [0.06, 0.05], flareWidth: 0.1,
    floor: 0.47, consoleH: 0.21,
    cuts: [
      { name: 'slot', centre: true, round: 0.032, pts: [[0, 0.553], [0.47, 0.553], [0.55, 0.547], [0.862, 0.552], [0.9, 0.625], [0.87, 0.694], [0, 0.704]] },
      { name: 'mouth', centre: true, round: 0.03, pts: [[0, 0.262], [0.49, 0.262], [0.575, 0.36], [0, 0.372]] },
      { name: 'duct', c: [0.735, 0.314], r: 0.043 },
      { name: 'band', rear: true, centre: true, round: 0.03, pts: [[0, 0.713], [0.905, 0.717], [0.888, 0.86], [0, 0.867]] },
      { name: 'plate', rear: true, centre: true, round: 0.02, pts: [[0, 0.497], [0.232, 0.497], [0.216, 0.634], [0, 0.634]] },
      { name: 'valance', rear: true, centre: true, round: 0.025, pts: [[0, 0.226], [0.35, 0.226], [0.33, 0.34], [0, 0.34]] },
      { name: 'outlet', rear: true, round: 0.036, pts: [[0.44, 0.252], [0.72, 0.256], [0.72, 0.348], [0.44, 0.348]] },
      { name: 'handle', round: 0.014, pts: [[3.452, 0.695], [3.625, 0.695], [3.625, 0.747], [3.452, 0.747]] },
    ],
    cabin: {
      base: { front: 0.6, a: [0.77, 0.33], c: [0.765, -1.72], rear: -2.0, bow: 0.02 },
      top: { front: -0.2, a: [0.585, -0.31], c: [0.565, -1.13], rear: -1.235, bow: 0.014 },
      round: 0.08, fillet: 0.05, bulge: 0.014,
      roof: [[-1.3, 1.29], [-0.95, 1.34], [-0.55, 1.356], [-0.18, 1.316]], roofCrown: 0.022,
      // A thick rear pillar, the lower edge of the quarter window kicks up to a point.
      openings: {
        screen: { gap: 0.03, lo: 0.05, hi: 0.97, round: 0.03 }, rear: { gap: 0.06, lo: 0.08, hi: 0.95, round: 0.05 },
        side: [[0.2, 0.982, 0.03], [-0.84, 1.0, 0.16], [-1.17, 1.105, 0.04], [-0.98, 1.215, 0.12], [-0.62, 1.262, 0.25], [-0.385, 1.252, 0.035]],
      },
      post: { z: [-0.7, -0.67], w: 0.06 }, ditch: 0.5,
    },
  },

  /** Late-nineties notchback coupe: square shoulders, short overhangs, box flares, high short boot, upright tail with round lamps. */
  raijinGt: {
    size: { length: 4.55, width: 1.78, height: 1.36, wheelbase: 2.66, trackWidth: 1.51, wheelRadius: 0.32 },
    halfWidth: 0.89, axle: 1.33, wheelY: 0.32, arch: 0.367, sill: 0.19, tireWidth: 0.235,
    outline: [[0, 2.215], [0.42, 2.205], [0.66, 2.165], [0.79, 2.07], [0.848, 1.88], [0.866, 1.45], [0.872, 0.6], [0.874, -0.2], [0.88, -1.2], [0.872, -1.8], [0.848, -2.12], [0.755, -2.275], [0.44, -2.325], [0, -2.335]],
    topY: [[-2.335, 1.002], [-2.26, 0.988], [-1.9, 0.98], [-1.5, 0.974], [-1.0, 0.958], [-0.3, 0.938], [0.3, 0.928], [0.6, 0.924], [0.82, 0.913], [1.33, 0.862], [1.8, 0.8], [2.1, 0.75], [2.215, 0.724]],
    crown: 0.022, shoulder: [0.036, 0.02, 0.014],
    // The rear fender runs up into the pillar behind the side windows and lies down again on the way to the tail.
    relief: (x, z) => 0.034 * bump(x, 0.79, 0.875) * bump(-x, -0.77, -0.62) * bump(-z, -1.12, -0.82) * bump(z, -1.4, -2.0) * bump(-z, 1.35, 2.1),
    // Flank at the wheels and at the door, from the sill up: tucked under, a full fender or a hollow door, the waist, then leaning in.
    stations: [{ z: -1.4, side: RAIJIN_FENDER }, { z: 0.0, side: RAIJIN_DOOR }, { z: 1.45, side: RAIJIN_FENDER }],
    front: [[0.18, 0.075], [0.21, 0.03], [0.25, 0.006], [0.5, 0], [0.54, 0.002], [0.565, 0.018], [0.6, 0.026], [0.69, 0.044], [0.75, 0.06]],
    // Tail from below: the tuck with the diffuser, an upright bumper, its shelf, the panel of the lamps 5 cm further in, the lip of the boot.
    rear: [[0.18, 0.125], [0.23, 0.088], [0.29, 0.046], [0.345, 0.012], [0.37, 0.007], [0.52, 0.006], [0.6, 0], [0.655, 0.002], [0.668, 0.022], [0.682, 0.043], [0.7, 0.0455], [0.92, 0.0565], [0.945, 0.05], [0.97, 0.036]],
    creases: [
      { name: 'waist', on: 'flank', line: [[-2.2, 0.812], [-1.2, 0.806], [0, 0.79], [1.33, 0.772], [2.0, 0.727]], depth: 0.007, sharp: 1, width: [0.05, 0.09], fade: [0.2, 0.2] },
      { name: 'door', on: 'flank', line: [[-0.88, 0.47], [0.88, 0.35]], depth: 0.011, sharp: 1, width: [0.07, 0.12], fade: 0.22 },
      { name: 'front fender', on: 'flank', line: archLine(1.33, 0.32, 0.412), depth: 0.011, sharp: 0.9, width: [0.05, 0.02], fade: 0.14 },
      { name: 'rear fender', on: 'flank', line: archLine(-1.33, 0.32, 0.418), depth: 0.012, sharp: 0.9, width: [0.05, 0.02], fade: 0.14 },
      { name: 'front brow', on: 'flank', line: [[1.84, 0.4], [2.2, 0.408]], depth: 0.012, sharp: 1, width: [0.1, 0.03], fade: 0.1 },
      { name: 'front bumper', on: 'flank', line: [[1.75, 0.553], [2.3, 0.556]], depth: 0.01, sharp: 1, width: [0.14, 0.007], fade: 0.05 },
      { name: 'rear tuck', on: 'flank', line: [[-2.4, 0.352], [-2.1, 0.348], [-1.76, 0.335]], depth: 0.011, sharp: 1, width: [0.07, 0.09], fade: 0.12 },
      { name: 'rear step', on: 'flank', line: [[-2.4, 0.592], [-2.1, 0.588], [-1.76, 0.574]], depth: 0.013, sharp: 1, width: [0.008, 0.13], fade: 0.12 },
      { name: 'rear bumper', on: 'flank', line: [[-2.4, 0.662], [-2.1, 0.657], [-1.69, 0.64]], depth: 0.014, sharp: 1, width: [0.13, 0.008], fade: 0.16 },
      { name: 'boot edge', on: 'flank', line: [[-2.4, 0.702], [-2.2, 0.702]], depth: 0.01, sharp: 1, width: [0.008, 0.035], fade: 0.1 },
      { name: 'boot lip', on: 'flank', line: [[-2.4, 0.95], [-2.2, 0.945]], depth: 0.014, sharp: 1, width: [0.024, 0.06], fade: 0.12 },
      { name: 'bonnet', on: 'top', line: [[0.66, 0.47], [2.16, 0.37]], depth: 0.012, sharp: 1, width: [0.26, 0.05], fade: [0.12, 0.35] },
    ],
    archLip: { width: 0.012, turn: 0.022 },
    flare: [0.046, 0.058], flareWidth: 0.11,
    // Cabin floor and height of the console above it: this car is open under the glass.
    floor: 0.46, consoleH: 0.235,
    // Openings in the skin, [s, y]: s runs along the outline from the middle of the nose, or of the tail with `rear`.
    cuts: [
      { name: 'head', round: 0.02, pts: [[0.415, 0.588], [0.88, 0.574], [1.0, 0.6], [0.95, 0.69], [0.8, 0.686], [0.425, 0.668]] },
      { name: 'grille', centre: true, round: 0.02, pts: [[0, 0.59], [0.34, 0.592], [0.355, 0.668], [0, 0.67]] },
      { name: 'mouth', centre: true, round: 0.022, pts: [[0, 0.262], [0.4, 0.262], [0.452, 0.315], [0.44, 0.44], [0.4, 0.478], [0, 0.48]] },
      { name: 'sideIntake', round: 0.018, pts: [[0.555, 0.275], [0.85, 0.28], [0.825, 0.368], [0.575, 0.378]] },
      { name: 'duct', round: 0.016, pts: [[1.035, 0.262], [1.13, 0.262], [1.145, 0.44], [1.09, 0.44]] },
      { name: 'tailOuter', rear: true, c: [0.665, 0.826], r: 0.103 },
      { name: 'tailInner', rear: true, c: [0.455, 0.814], r: 0.083 },
      { name: 'plate', rear: true, centre: true, round: 0.018, pts: [[0, 0.405], [0.215, 0.405], [0.25, 0.44], [0.25, 0.572], [0, 0.572]] },
      { name: 'valance', rear: true, centre: true, round: 0.03, pts: [[0, 0.205], [0.625, 0.205], [0.585, 0.318], [0, 0.326]] },
      { name: 'outlet', rear: true, round: 0.014, pts: [[1.085, 0.37], [1.18, 0.37], [1.2, 0.548], [1.135, 0.548]] },
      { name: 'handle', round: 0.014, pts: [[2.95, 0.732], [3.11, 0.732], [3.11, 0.77], [2.95, 0.77]] },
    ],
    cabin: {
      base: { front: 0.82, a: [0.77, 0.66], c: [0.785, -1.5], rear: -1.83, bow: 0.016 },
      top: { front: 0.1, a: [0.575, -0.01], c: [0.57, -0.96], rear: -1.1, bow: 0.012 },
      round: 0.085, fillet: 0.055, bulge: 0.016,
      roof: [[-1.2, 1.296], [-0.8, 1.34], [-0.38, 1.356], [-0.05, 1.343], [0.12, 1.312]], roofCrown: 0.024,
      openings: {
        screen: { gap: 0.03, lo: 0.045, hi: 0.975, round: 0.045 }, rear: { gap: 0.05, lo: 0.05, hi: 0.965, round: 0.07 },
        side: [[0.545, 0.93, 0.045], [-0.92, 0.955, 0.05], [-1.09, 1.03, 0.035], [-0.9, 1.246, 0.05], [-0.45, 1.272, 0.2], [-0.08, 1.25, 0.055]],
      },
      post: { z: [-0.56, -0.48], w: 0.075 }, ditch: 0.5,
    },
  },

  /** Wide modern coupe: long bonnet with a power dome, two tall grilles, slim lamps, a roof that runs out into a short boot, broad hips. */
  valkor: {
    size: { length: 4.8, width: 1.89, height: 1.41, wheelbase: 2.86, trackWidth: 1.62, wheelRadius: 0.33 },
    halfWidth: 0.945, axle: 1.43, wheelY: 0.33, arch: 0.374, sill: 0.18, tireWidth: 0.275,
    outline: [[0, 2.288], [0.2, 2.279], [0.4, 2.24], [0.565, 2.195], [0.705, 2.13], [0.82, 2.04], [0.893, 1.93], [0.929, 1.81], [0.943, 1.66], [0.946, 1.43], [0.945, 1.2], [0.94, 0.9], [0.935, 0.5], [0.934, 0], [0.935, -0.5], [0.94, -1.0], [0.946, -1.43], [0.942, -1.66], [0.93, -1.86], [0.905, -2.02], [0.868, -2.16], [0.812, -2.3], [0.712, -2.405], [0.56, -2.46], [0.35, -2.49], [0, -2.5]],
    tuck: [0.13, 0.21], tailSill: 0.215, hollow: 0.12, bow: [0.6, 0.32],
    hull: VALKOR_HULL, deck: VALKOR_DECK, shoulder: [0.012, 0, 0],
    creases: [
      // The folds the other cars have too: an edge along the whole belt, one through the flank from the vent to the tail lamp, fenders, bumper.
      { name: 'waist', on: 'flank', line: [[-2.16, 0.806], [-1.8, 0.822], [-1.43, 0.826], [-1.0, 0.802], [-0.4, 0.77], [0.2, 0.748], [0.78, 0.73]], depth: 0.012, sharp: 1, width: [0.09, 0.035], fade: [0.14, 0.1] },
      { name: 'door', on: 'flank', line: [[-0.88, 0.45], [-0.4, 0.408], [0.2, 0.364], [0.8, 0.35]], depth: 0.013, sharp: 1, width: [0.07, 0.09], fade: 0.2 },
      { name: 'front fender', on: 'flank', line: archLine(1.43, 0.33, 0.424), depth: 0.012, sharp: 0.9, width: [0.05, 0.02], fade: 0.14 },
      { name: 'rear fender', on: 'flank', line: archLine(-1.43, 0.33, 0.424), depth: 0.012, sharp: 0.9, width: [0.05, 0.02], fade: 0.14 },
      { name: 'cheek', on: 'flank', line: [[1.9, 0.566], [2.1, 0.572], [2.25, 0.568]], depth: 0.016, sharp: 1, width: [0.09, 0.02], fade: [0.08, 0.08] },
      { name: 'nose edge', on: 'flank', line: [[2.17, 0.742], [2.3, 0.742]], depth: 0.009, sharp: 1, width: [0.025, 0.1], fade: 0.05 },
      { name: 'rear bumper', on: 'flank', line: [[-2.5, 0.628], [-2.2, 0.626], [-1.9, 0.618]], depth: 0.015, sharp: 1, width: [0.12, 0.012], fade: 0.1 },
      { name: 'dome', on: 'top', line: [[0.86, 0.43], [2.12, 0.275]], depth: 0.015, sharp: 1, width: [0.15, 0.03], fade: [0.1, 0.15] },
      { name: 'spine', on: 'top', line: [[0.95, 0.12], [2.14, 0.072]], depth: 0.006, sharp: 1, width: [0.07, 0.04], fade: [0.15, 0.1] },
    ],
    archLip: { width: 0.012, turn: 0.024 },
    flare: [0, 0], flareWidth: 0.14,
    floor: 0.46, consoleH: 0.25,
    cuts: [
      { name: 'head', round: 0.007, pts: [[0.432, 0.662], [0.54, 0.624], [0.73, 0.624], [1.055, 0.716], [1.047, 0.764], [0.86, 0.747], [0.5, 0.702]] },
      { name: 'grille', round: 0.012, pts: [[0.05, 0.264], [0.245, 0.264], [0.332, 0.4], [0.348, 0.605], [0.272, 0.711], [0.088, 0.711], [0.024, 0.63], [0.024, 0.32]] },
      { name: 'intake', round: 0.01, pts: [[0.374, 0.25], [0.65, 0.25], [0.692, 0.288], [0.69, 0.325], [0.632, 0.412], [0.384, 0.414]] },
      { name: 'curtain', round: 0.008, pts: [[0.932, 0.264], [0.962, 0.264], [0.948, 0.4], [0.932, 0.505], [0.906, 0.505], [0.914, 0.4]] },
      { name: 'vent', round: 0.01, pts: [[1.94, 0.61], [1.966, 0.616], [2.0, 0.66], [2.06, 0.742], [2.112, 0.8], [2.05, 0.803], [1.965, 0.755], [1.922, 0.69]] },
      { name: 'tail', rear: true, round: 0.007, pts: [[0.32, 0.902], [0.45, 0.856], [0.8, 0.826], [0.965, 0.82], [1.15, 0.894], [1.13, 0.942], [0.38, 0.928]] },
      { name: 'valance', rear: true, centre: true, round: 0.012, pts: [[0, 0.2], [0.68, 0.2], [0.71, 0.3], [0.61, 0.468], [0.42, 0.496], [0, 0.498]] },
      { name: 'handle', round: 0.02, pts: [[3.23, 0.8], [3.42, 0.8], [3.42, 0.852], [3.23, 0.852]] },
    ],
    cabin: {
      base: { front: 0.85, a: [0.781, 0.64], c: [0.755, -1.62], rear: -1.98, bow: 0.012 },
      top: { front: 0.17, a: [0.605, 0.03], c: [0.585, -1.08], rear: -1.25, bow: 0.012 },
      round: 0.07, fillet: 0.045, roll: true, bulge: 0.008,
      roof: [[-1.4, 1.296], [-1.2, 1.348], [-1.0, 1.385], [-0.74, 1.408], [-0.45, 1.415], [-0.16, 1.404], [0.04, 1.378], [0.2, 1.343]], roofCrown: 0.034,
      openings: {
        screen: { gap: 0.03, lo: 0.045, hi: 0.975, round: 0.03 }, rear: { gap: 0.085, lo: 0.05, hi: 0.972, round: 0.04 },
        // A long arc over the doors that falls to a point; its lower edge kicks up in front of the rear pillar.
        side: [[0.5, 0.975, 0.04], [-0.86, 1.012, 0.08], [-1.36, 1.09, 0.02], [-1.37, 1.115, 0.02], [-0.96, 1.274, 0.06], [-0.45, 1.306, 0.2], [-0.03, 1.274, 0.05]],
      },
      post: { z: [-0.64, -0.56], w: 0.075 }, ditch: 0.49,
    },
  },
};
