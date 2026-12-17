// Shapes of the two prototype cars, in metres. y = 0 ground, z = 0 midway between the axles, +z forward.
// Curves are [position, value] pairs. side/front/rear say how far the skin sits inside the plan outline at a height.

/** Smooth bump: 1 inside `a`, 0 outside `b`. */
const bump = (v, a, b) => { const t = Math.min(1, Math.max(0, (b - v) / (b - a))); return t * t * (3 - 2 * t); };

export const DESIGNS = {
  /** Small boxy hatch coupe: flat bonnet, upright glass, black lower body. */
  kaido86: {
    size: { length: 4.2, width: 1.66, height: 1.3, wheelbase: 2.4, trackWidth: 1.42, wheelRadius: 0.295 },
    halfWidth: 0.83, axle: 1.2, wheelY: 0.295, arch: 0.352, sill: 0.19, tireWidth: 0.195,
    outline: [[0, 2.06], [0.4, 2.05], [0.62, 2.015], [0.745, 1.92], [0.795, 1.72], [0.815, 1.35], [0.828, 0.6], [0.83, -0.2], [0.828, -1.2], [0.812, -1.75], [0.78, -1.97], [0.685, -2.085], [0.42, -2.13], [0, -2.14]],
    topY: [[-2.14, 0.855], [-1.95, 0.885], [-1.5, 0.9], [-0.5, 0.892], [0.6, 0.885], [0.75, 0.878], [1.4, 0.815], [1.85, 0.755], [2.06, 0.72]],
    crown: 0.022, shoulder: [0.045, 0.03, 0.03],
    relief: (x, z) => 0.012 * bump(x, 0.33, 0.39) * bump(Math.abs(z - 1.4), 0.45, 0.62),
    side: [[0.18, 0.055], [0.26, 0.022], [0.4, 0.006], [0.6, 0], [0.655, 0], [0.685, 0.012], [0.78, 0.02], [0.9, 0.042]],
    front: [[0.18, 0.11], [0.22, 0.03], [0.27, 0.002], [0.46, 0], [0.49, 0.012], [0.515, 0.06], [0.55, 0.066], [0.69, 0.078], [0.75, 0.095]],
    rear: [[0.18, 0.13], [0.24, 0.03], [0.3, 0.002], [0.5, 0], [0.53, 0.012], [0.555, 0.05], [0.6, 0.055], [0.8, 0.07], [0.9, 0.09]],
    flare: [0.016, 0.02], flareWidth: 0.07,
    cabin: {
      base: { front: 0.77, a: [0.7, 0.56], c: [0.715, -1.45], rear: -1.83, bow: 0.02 },
      top: { front: 0.14, a: [0.535, 0.04], c: [0.525, -0.8], rear: -0.9, bow: 0.02 },
      round: 0.075, fillet: 0.055, bulge: 0.012,
      roof: [[-0.95, 1.235], [-0.5, 1.292], [-0.1, 1.296], [0.15, 1.262]], roofCrown: 0.018,
      cut: { front: 0.915, a: 0.035, b: [0.6, 0.64], bMaterial: 'trim', c: 0.905, rear: 0.13 },
    },
  },

  /** Wide muscle coupe built as a pro-drift widebody: long bonnet, short deck, low glasshouse set far back. */
  brawlerV8: {
    size: { length: 4.8, width: 1.92, height: 1.36, wheelbase: 2.72, trackWidth: 1.6, wheelRadius: 0.34 },
    halfWidth: 0.96, axle: 1.36, wheelY: 0.34, arch: 0.42, sill: 0.2, tireWidth: 0.27,
    outline: [[0, 2.34], [0.42, 2.33], [0.7, 2.285], [0.85, 2.17], [0.91, 1.88], [0.932, 1.36], [0.912, 0.5], [0.908, 0], [0.932, -0.8], [0.955, -1.36], [0.938, -1.9], [0.9, -2.2], [0.8, -2.375], [0.46, -2.445], [0, -2.46]],
    topY: [[-2.46, 0.965], [-2.3, 1.0], [-1.7, 1.01], [-1.0, 0.975], [0, 0.95], [0.5, 0.95], [0.75, 0.945], [1.5, 0.905], [2.1, 0.84], [2.34, 0.785]],
    crown: 0.035, shoulder: [0.075, 0.05, 0.03],
    relief: (x, z) => 0.04 * bump(x, 0.2, 0.36) * bump(Math.abs(z - 1.35), 0.5, 1.0) - 0.012 * bump(Math.abs(x - 0.44), 0.02, 0.1) * bump(Math.abs(z - 1.35), 0.5, 1.0),
    side: [[0.18, 0.075], [0.28, 0.03], [0.4, 0.018], [0.55, 0.024], [0.68, 0.006], [0.74, 0], [0.8, 0.004], [0.9, 0.03], [1.02, 0.075]],
    front: [[0.18, 0.12], [0.22, 0.03], [0.28, 0.004], [0.46, 0], [0.5, 0.02], [0.53, 0.06], [0.58, 0.07], [0.7, 0.058], [0.735, 0.014], [0.76, 0.004], [0.8, 0.02]],
    rear: [[0.18, 0.16], [0.26, 0.04], [0.36, 0.004], [0.54, 0], [0.58, 0.014], [0.61, 0.05], [0.66, 0.056], [0.86, 0.05], [0.89, 0.016], [0.92, 0], [1.0, 0.01]],
    // Bolted-on wide fenders: the arches reach over wheels set out by the stance spacers.
    flare: [0.06, 0.07], flareWidth: 0.14,
    cabin: {
      base: { front: 0.6, a: [0.77, 0.33], c: [0.765, -1.82], rear: -2.12, bow: 0.03 },
      top: { front: -0.2, a: [0.585, -0.31], c: [0.56, -1.2], rear: -1.32, bow: 0.02 },
      round: 0.1, fillet: 0.06, bulge: 0.02,
      roof: [[-1.4, 1.272], [-0.95, 1.343], [-0.55, 1.356], [-0.18, 1.316]], roofCrown: 0.022,
      cut: { front: 0.915, a: 0.035, b: [0.55, 0.58], bMaterial: 'trim', c: 0.76, rear: 0.13 },
    },
  },
};
