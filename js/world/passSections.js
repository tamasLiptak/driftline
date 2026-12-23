// The five sections of the pass, by distance along the road. The roadside plan, the forest, the ground and the falling
// leaves all ask here, so a section looks like one place. Pure JS (no three.js).

/** @typedef {'cedar'|'blossom'|'bamboo'|'cherry'|'village'} SectionId */
/** @typedef {'cedar'|'broadleaf'|'maple'|'cherry'|'bamboo'} Species */

/** From the summit to the finish, metres along the road. */
export const SECTIONS = [
  { id: 'cedar', from: 0, to: 760 },
  { id: 'blossom', from: 760, to: 1980 },
  { id: 'bamboo', from: 1980, to: 2700 },
  { id: 'cherry', from: 2700, to: 3990 },
  { id: 'village', from: 3990, to: 4890 },
];
const BLEND = 80; // m over which one section turns into the next

/** Gaps in the trees on the valley side, just after hairpins 5 and 6: centre, side (+1 left), length in m. */
export const VIEWS = [
  { dist: 2728, side: 1, length: 64 },
  { dist: 3278, side: -1, length: 64 },
];

/** Shares of the tree species per section. */
const TREES = {
  cedar: { cedar: 0.84, broadleaf: 0.12, maple: 0.04 },
  blossom: { broadleaf: 0.4, cherry: 0.22, cedar: 0.2, maple: 0.18 },
  bamboo: { bamboo: 0.86, broadleaf: 0.08, cedar: 0.06 },
  cherry: { cherry: 0.74, maple: 0.1, broadleaf: 0.09, cedar: 0.07 },
  village: { broadleaf: 0.38, cherry: 0.26, maple: 0.2, cedar: 0.16 },
};

/**
 * How much of each section a place belongs to; the weights sum to 1.
 * @param {number} dist metres along the road
 * @returns {Record<SectionId, number>}
 */
export function sectionMix(dist) {
  const out = { cedar: 0, blossom: 0, bamboo: 0, cherry: 0, village: 0 };
  let left = 1;
  for (let i = SECTIONS.length - 1; i > 0; i--) {
    const t = Math.min(1, Math.max(0, (dist - SECTIONS[i].from) / BLEND + 0.5)), k = t * t * (3 - 2 * t);
    out[SECTIONS[i].id] = left * k;
    left *= 1 - k;
  }
  out.cedar = left;
  return out;
}

/** Tree species at a road distance for a random number r in 0..1. */
export function pickSpecies(dist, r) {
  const mix = sectionMix(dist);
  let last = 'cedar';
  for (const { id } of SECTIONS) {
    if (!(mix[id] > 0)) continue;
    for (const [species, share] of Object.entries(TREES[id])) {
      r -= mix[id] * share;
      last = species;
      if (r < 0) return species;
    }
  }
  return last;
}

/** Is this place in one of the open views? pad widens the gap, m. */
export function inView(dist, side, pad = 0) {
  return VIEWS.some((v) => v.side === side && Math.abs(dist - v.dist) < v.length / 2 + pad);
}
