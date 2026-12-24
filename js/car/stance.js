// Visual stance: how far each body sits below its physics ride height and where the wheels sit.

/** Visual ride height and wheel placement per car id. Pure data, no three.js. */
export const STANCE = {
  kaido86:   { drop: 0.045, spacer: [0.022, 0.027], camber: [0.06, 0.045] },  // m, m per side, rad
  brawlerV8: { drop: 0.04,  spacer: [0.05, 0.06],   camber: [0.07, 0.05] },
  raijinGt:  { drop: 0.03,  spacer: [0.042, 0.054], camber: [0.065, 0.045] },
  valkor:    { drop: 0.03,  spacer: [0.002, 0.004], camber: [0.055, 0.04] },
};

/** Stance of car `id`; unknown ids get the Kaido's. */
export function stanceOf(id) { return STANCE[id] ?? STANCE.kaido86; }
