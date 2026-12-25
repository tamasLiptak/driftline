// What each graphics tier gets. Pure data, no three.js: the save, the menu, the world and the post effects read it.

/** Graphics tiers, lowest first. */
export const TIERS = Object.freeze(['low', 'medium', 'high', 'ultra']);

const freeze = (o) => { for (const v of Object.values(o)) if (v && typeof v === 'object') freeze(v); return Object.freeze(o); };

/**
 * shadow: moving sun shadow map around the car (px, half its width in m).  farShadow: px of the still sun shadow of the
 * whole pass (js/world/sunShadow.js).  beamShadow: px of the headlight shadow map, 0 = none.
 * carCube: surroundings in the paint (js/car/carCube.js): px per face, faces drawn per refresh, frames between refreshes.
 * mirror: the picture in the mirrors of the cockpit view (js/car/mirrors.js): its width in px, frames between two pictures; null = a still
 * picture of road and sky.
 * air: light in the air (js/fx/air.js): share of the screen size, steps per ray.  smoke: soft smoke in its own pass
 * (js/fx/smokePass.js) at this share of the screen size; null = in the scene draw.  blurTaps: motion blur samples.
 * port: the harbour (js/world/port/): wave cells per 100 m of sea, drops per breaker, m within which containers show their frames,
 *   m within which small things and cars stand there, puffs per plume of steam.
 * lens: glare and ghosts.  ao: contact shadow at this share of the screen size, 0 = none.  ssrSteps: mirror steps on wet ground, 0 = none.
 */
const TABLE = freeze({
  low: { shadow: { size: 1024, range: 34 }, farShadow: 1024, beamShadow: 0, carCube: null, mirror: null, air: null, smoke: null, blurTaps: 0, lens: false, ao: 0, ssrSteps: 0, port: { waves: 14, spray: 34, frames: 25, props: 110, puffs: 5, sparks: 26 } },
  medium: { shadow: { size: 2048, range: 34 }, farShadow: 2048, beamShadow: 0, carCube: { size: 64, faces: 1, every: 3 }, mirror: null, air: null, smoke: { scale: 0.5 }, blurTaps: 6, lens: true, ao: 0, ssrSteps: 0, port: { waves: 20, spray: 60, frames: 45, props: 170, puffs: 8, sparks: 44 } },
  high: { shadow: { size: 4096, range: 46 }, farShadow: 4096, beamShadow: 1024, carCube: { size: 128, faces: 1, every: 1 }, mirror: { width: 768, every: 2 }, air: { scale: 0.5, steps: 20 }, smoke: { scale: 0.5 }, blurTaps: 10, lens: true, ao: 0.5, ssrSteps: 28, port: { waves: 25, spray: 90, frames: 70, props: 230, puffs: 11, sparks: 70 } },
  ultra: { shadow: { size: 4096, range: 46 }, farShadow: 4096, beamShadow: 2048, carCube: { size: 256, faces: 2, every: 1 }, mirror: { width: 1024, every: 2 }, air: { scale: 0.5, steps: 24 }, smoke: { scale: 0.5 }, blurTaps: 16, lens: true, ao: 0.75, ssrSteps: 44, port: { waves: 28, spray: 120, frames: 100, props: 300, puffs: 14, sparks: 90 } },
});

/** The tier itself, or Medium for anything unknown. @returns {'low'|'medium'|'high'|'ultra'} */
export const tierOf = (tier) => (TIERS.includes(tier) ? tier : 'medium');

/** Settings of a tier (frozen). */
export const tierSettings = (tier) => TABLE[tierOf(tier)];

/** What the density of the scenery follows: a pass and a port (def.place) have a lot of it. */
export const sceneryKind = (def) => (def?.kind === 'pass' || def?.place ? 'pass' : 'circuit');

/**
 * Scenery quality per track kind. The tier changes the density of a pass; circuits keep 'medium' on every tier.
 * @param {'pass'|'circuit'} kind
 * @param {string} tier
 * @returns {'low'|'medium'|'high'|'ultra'}
 */
export function sceneryQuality(kind, tier) {
  return kind === 'pass' ? tierOf(tier) : 'medium';
}
