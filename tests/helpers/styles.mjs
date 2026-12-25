// Autopilot settings per track for the balance checks: a few per style, so that one unlucky
// slide of the simple driver does not decide the result. Test tool only.
const grip = (laterals, braking = 6) => laterals.map((lateral) => ({ drift: false, boost: false, angle: 0, lateral, braking }));
const drift = (angles, laterals, braking = 6) => angles.flatMap((angle) => laterals.map((lateral) => ({ drift: true, boost: true, angle, lateral, braking })));

export const STYLES = {
  'proving-ground': { grip: grip([10, 11, 12]), drift: [...drift([30], [11, 12]), ...drift([25], [11, 12])] },
  'redline-circuit': { grip: grip([10, 11, 12]), drift: drift([30, 25], [11, 12]) },
  'hagane-harbor': { grip: grip([10, 11, 12]), drift: drift([30, 25], [11, 12]) },
  // Narrow pass (9 m, 1 m runoff): the simple driver leaves little room, so the clean settings are listed.
  'kurogane-pass': {
    grip: [...grip([12], 7), ...grip([11], 8), ...grip([10], 5), ...grip([9], 8)],
    drift: [...drift([25], [11], 5), ...drift([25], [10, 11], 6), ...drift([20], [11], 7)],
  },
};
