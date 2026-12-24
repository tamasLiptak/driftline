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
};
