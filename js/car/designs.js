// Shapes of the cars, in metres. y = 0 ground, z = 0 midway between the axles, +z forward.
// Curves are [position, value] pairs. side/front/rear say how far the skin sits inside the plan outline at a height.

/** Smooth bump: 1 inside `a`, 0 outside `b`. */
const bump = (v, a, b) => { const t = Math.min(1, Math.max(0, (b - v) / (b - a))); return t * t * (3 - 2 * t); };

export const DESIGNS = {
  /** Small boxy hatch coupe: flat bonnet, upright glass, black lower body. */
  kaido86: {
    size: { length: 4.2, width: 1.66, height: 1.3, wheelbase: 2.4, trackWidth: 1.42, wheelRadius: 0.295 },
    halfWidth: 0.83, axle: 1.2, wheelY: 0.295, arch: 0.352, sill: 0.19, tireWidth: 0.195,
    outline: [[0, 2.06], [0.4, 2.05], [0.62, 2.015], [0.745, 1.92], [0.795, 1.72], [0.815, 1.35], [0.828, 0.6], [0.83, -0.2], [0.828, -1.2], [0.812, -1.75], [0.78, -1.97], [0.685, -2.085], [0.42, -2.13], [0, -2.14]],
    topY: [[-2.14, 0.85], [-1.95, 0.885], [-1.5, 0.9], [-0.5, 0.892], [0.6, 0.885], [0.75, 0.878], [1.4, 0.818], [1.85, 0.765], [2.06, 0.737]],
    crown: 0.022, shoulder: [0.04, 0.022, 0.028],
    relief: (x, z) => 0.012 * bump(x, 0.33, 0.39) * bump(Math.abs(z - 1.4), 0.45, 0.62),
    side: [[0.18, 0.055], [0.26, 0.022], [0.4, 0.006], [0.6, 0], [0.655, 0], [0.685, 0.012], [0.78, 0.02], [0.9, 0.042]],
    front: [[0.18, 0.11], [0.22, 0.03], [0.27, 0.002], [0.46, 0], [0.49, 0.012], [0.515, 0.06], [0.55, 0.066], [0.69, 0.078], [0.75, 0.095]],
    rear: [[0.18, 0.13], [0.24, 0.03], [0.3, 0.002], [0.5, 0], [0.53, 0.012], [0.555, 0.05], [0.6, 0.055], [0.8, 0.07], [0.9, 0.09]],
    flare: [0.02, 0.026], flareWidth: 0.08, fineCorners: true,
    floor: 0.43, consoleH: 0.2,
    cuts: [
      // One row for lamps and grille, one for tail lamps and plate: the parts inside are separate.
      { name: 'nose', centre: true, round: 0.02, pts: [[0, 0.566], [0.95, 0.566], [0.93, 0.682], [0, 0.692]] },
      { name: 'slot', centre: true, round: 0.012, pts: [[0, 0.388], [0.4, 0.388], [0.4, 0.43], [0, 0.43]] },
      { name: 'mouth', centre: true, round: 0.02, pts: [[0, 0.232], [0.66, 0.236], [0.62, 0.326], [0, 0.326]] },
      { name: 'marker', round: 0.008, pts: [[0.47, 0.386], [0.75, 0.386], [0.75, 0.432], [0.47, 0.432]] },
      { name: 'band', rear: true, centre: true, round: 0.018, pts: [[0, 0.598], [0.94, 0.598], [0.92, 0.744], [0, 0.744]] },
    ],
    cabin: {
      base: { front: 0.77, a: [0.7, 0.56], c: [0.705, -1.6], rear: -1.91, bow: 0.02 },
      top: { front: 0.14, a: [0.535, 0.04], c: [0.52, -0.84], rear: -0.95, bow: 0.02 },
      round: 0.075, fillet: 0.055, bulge: 0.012,
      roof: [[-1.0, 1.222], [-0.6, 1.283], [-0.2, 1.298], [0.15, 1.262]], roofCrown: 0.018,
      cut: { front: 0.915, a: 0.035, b: [0.5, 0.55], bMaterial: 'paint', c: 0.9, rear: 0.1 },
    },
  },

  /** Wide muscle coupe built as a pro-drift widebody: long bonnet, short deck, low glasshouse set far back. */
  brawlerV8: {
    size: { length: 4.8, width: 1.92, height: 1.36, wheelbase: 2.72, trackWidth: 1.6, wheelRadius: 0.34 },
    halfWidth: 0.96, axle: 1.36, wheelY: 0.34, arch: 0.42, sill: 0.2, tireWidth: 0.27,
    outline: [[0, 2.34], [0.42, 2.33], [0.7, 2.285], [0.85, 2.17], [0.91, 1.88], [0.932, 1.36], [0.912, 0.5], [0.908, 0], [0.932, -0.8], [0.955, -1.36], [0.938, -1.9], [0.9, -2.2], [0.8, -2.375], [0.46, -2.445], [0, -2.46]],
    topY: [[-2.46, 0.972], [-2.3, 1.004], [-1.75, 1.028], [-1.35, 1.018], [-0.8, 0.972], [-0.2, 0.948], [0.5, 0.948], [0.75, 0.943], [1.5, 0.905], [2.1, 0.842], [2.34, 0.785]], // a hip over the rear wheel
    crown: 0.035, shoulder: [0.075, 0.05, 0.03],
    relief: (x, z) => 0.04 * bump(x, 0.2, 0.36) * bump(Math.abs(z - 1.35), 0.5, 1.0),
    side: [[0.18, 0.075], [0.28, 0.03], [0.4, 0.02], [0.55, 0.027], [0.68, 0.012], [0.735, 0], [0.76, 0.002], [0.8, 0.012], [0.9, 0.038], [1.02, 0.08]],
    front: [[0.18, 0.12], [0.22, 0.035], [0.28, 0.016], [0.39, 0.012], [0.42, 0], [0.5, 0], [0.525, 0.012], [0.55, 0.03], [0.68, 0.016], [0.7, 0.004], [0.74, 0], [0.8, 0.02]],
    rear: [[0.18, 0.12], [0.26, 0.03], [0.36, 0.004], [0.5, 0], [0.63, 0.004], [0.68, 0.014], [0.71, 0.034], [0.86, 0.026], [0.885, 0.006], [0.92, 0], [1.0, 0.012]],
    // Bolted-on wide fenders: the arches reach over wheels set out by the stance spacers.
    flare: [0.06, 0.07], flareWidth: 0.14, fineCorners: true,
    floor: 0.47, consoleH: 0.21,
    cuts: [
      { name: 'grille', centre: true, round: 0.035, pts: [[0, 0.548], [0.855, 0.556], [0.84, 0.692], [0, 0.7]] },
      { name: 'chin', centre: true, round: 0.03, pts: [[0, 0.25], [0.6, 0.25], [0.54, 0.376], [0, 0.376]] },
      { name: 'duct', round: 0.018, pts: [[0.7, 0.262], [0.93, 0.272], [0.91, 0.366], [0.67, 0.366]] },
      { name: 'band', rear: true, centre: true, round: 0.03, pts: [[0, 0.708], [0.91, 0.712], [0.895, 0.864], [0, 0.868]] },
      { name: 'plate', rear: true, centre: true, round: 0.02, pts: [[0, 0.484], [0.245, 0.484], [0.225, 0.628], [0, 0.628]] },
      { name: 'valance', rear: true, centre: true, round: 0.025, pts: [[0, 0.214], [0.74, 0.222], [0.64, 0.372], [0, 0.372]] },
    ],
    cabin: {
      base: { front: 0.6, a: [0.77, 0.33], c: [0.765, -1.82], rear: -2.12, bow: 0.03 },
      top: { front: -0.2, a: [0.585, -0.31], c: [0.56, -1.2], rear: -1.32, bow: 0.02 },
      round: 0.1, fillet: 0.06, bulge: 0.02,
      roof: [[-1.4, 1.272], [-0.95, 1.343], [-0.55, 1.356], [-0.18, 1.316]], roofCrown: 0.022,
      cut: { front: 0.915, a: 0.035, b: [0.55, 0.58], bMaterial: 'trim', c: 0.76, rear: 0.13 },
    },
  },

  /** Late-nineties notchback coupe: square shoulders, short overhangs, boxy blistered fenders, upright tail with round lamps. */
  raijinGt: {
    size: { length: 4.55, width: 1.78, height: 1.36, wheelbase: 2.66, trackWidth: 1.51, wheelRadius: 0.32 },
    halfWidth: 0.89, axle: 1.33, wheelY: 0.32, arch: 0.385, sill: 0.195, tireWidth: 0.235,
    outline: [[0, 2.215], [0.42, 2.205], [0.66, 2.165], [0.79, 2.07], [0.848, 1.88], [0.866, 1.45], [0.872, 0.6], [0.874, -0.2], [0.88, -1.2], [0.872, -1.8], [0.845, -2.12], [0.745, -2.275], [0.44, -2.325], [0, -2.335]],
    topY: [[-2.335, 0.955], [-2.15, 0.984], [-1.7, 0.984], [-1.0, 0.958], [0, 0.93], [0.6, 0.926], [0.82, 0.918], [1.5, 0.858], [2.0, 0.782], [2.215, 0.742]],
    crown: 0.022, shoulder: [0.032, 0.024, 0.022],
    // Raised centre of the bonnet with a crisp edge, a crease over each front wheel, and a slight dish in the boot lid.
    relief: (x, z) => 0.016 * bump(x, 0.33, 0.39) * bump(Math.abs(z - 1.46), 0.5, 0.74) + 0.007 * bump(Math.abs(x - 0.655), 0.004, 0.05) * bump(Math.abs(z - 1.4), 0.4, 0.75) - 0.008 * bump(x, 0.5, 0.62) * bump(Math.abs(z + 2.02), 0.1, 0.22),
    // Flank from the sill up: tucked under, a lower crease, a hollow door, the waist crease, then leaning in.
    side: [[0.18, 0.052], [0.25, 0.02], [0.32, 0.013], [0.455, 0.021], [0.475, 0.012], [0.6, 0.007], [0.665, 0], [0.695, 0], [0.72, 0.012], [0.82, 0.02], [0.98, 0.048]],
    front: [[0.18, 0.075], [0.21, 0.03], [0.25, 0.006], [0.5, 0], [0.53, 0.008], [0.548, 0.028], [0.565, 0.034], [0.69, 0.05], [0.75, 0.066]],
    rear: [[0.18, 0.12], [0.24, 0.03], [0.29, 0.004], [0.42, 0], [0.6, 0], [0.635, 0.01], [0.662, 0.038], [0.69, 0.042], [0.88, 0.052], [0.97, 0.066]],
    flare: [0.06, 0.072], flareWidth: 0.12, fineCorners: true,
    // Cabin floor and height of the console above it: this car is open under the glass.
    floor: 0.46, consoleH: 0.235,
    // Openings in the skin, [s, y]: s runs along the outline from the middle of the nose, or of the tail with `rear`.
    cuts: [
      { name: 'head', round: 0.028, pts: [[0.425, 0.588], [0.86, 0.574], [0.985, 0.606], [0.955, 0.699], [0.8, 0.7], [0.45, 0.694]] },
      { name: 'grille', centre: true, round: 0.024, pts: [[0, 0.586], [0.348, 0.588], [0.366, 0.685], [0, 0.69]] },
      { name: 'mouth', centre: true, round: 0.03, pts: [[0, 0.25], [0.33, 0.25], [0.385, 0.458], [0, 0.462]] },
      { name: 'sideIntake', round: 0.02, pts: [[0.445, 0.25], [0.83, 0.262], [0.8, 0.345], [0.47, 0.352]] },
      { name: 'duct', round: 0.016, pts: [[1.035, 0.262], [1.135, 0.262], [1.148, 0.43], [1.098, 0.43]] },
      { name: 'tailOuter', rear: true, c: [0.655, 0.813], r: 0.097 },
      { name: 'tailInner', rear: true, c: [0.462, 0.806], r: 0.077 },
      { name: 'plate', rear: true, centre: true, round: 0.022, pts: [[0, 0.428], [0.235, 0.428], [0.222, 0.59], [0, 0.59]] },
      { name: 'valance', rear: true, centre: true, round: 0.02, pts: [[0, 0.212], [0.36, 0.212], [0.3, 0.328], [0, 0.328]] },
    ],
    cabin: {
      base: { front: 0.74, a: [0.735, 0.49], c: [0.735, -1.52], rear: -1.83, bow: 0.022 },
      top: { front: 0.1, a: [0.56, -0.01], c: [0.548, -0.94], rear: -1.08, bow: 0.018 },
      round: 0.075, fillet: 0.05, bulge: 0.014,
      roof: [[-1.16, 1.302], [-0.8, 1.343], [-0.38, 1.358], [-0.05, 1.344], [0.12, 1.31]], roofCrown: 0.022,
      cut: { front: 0.915, a: 0.035, b: [0.455, 0.49], bMaterial: 'trim', c: 0.765, rear: 0.12 },
    },
  },
};
