// Track layouts as plain data.

/**
 * @typedef {{ minX: number, maxX: number, minZ: number, maxZ: number }} Rect
 * @typedef {object} TrackDef
 * @property {string} id
 * @property {string} name
 * @property {number} width road width on straights, m
 * @property {{x:number, z:number, y?:number}} start circuit: start/finish line, on the straight before
 *   corner 0; pass: the first point of the road
 * @property {number} checkpoints number of gates incl. the finish line, evenly spaced
 * @property {Array<{ name: string, x: number, z: number, r: number, w?: number,
 *   y: number|[number, number], lead?: number, wet?: boolean }>} corners
 *   vertices of the layout, rounded with radius `r`. `y` is the road height at the start and
 *   end of the arc, the first one reached `lead` meters early. `w` is the road width in the arc,
 *   `wet` makes the whole corner wet.
 * @property {'circuit'|'pass'} kind a pass is open: start and finish lie in different places
 * @property {number} laps circuit 3, pass 1
 * @property {'day'|'afternoon'|'dusk'} mood light, sky and fog of the world
 * @property {string} blurb one line for the menu card
 * @property {{x:number, z:number, y?:number}} [finish] pass only: the end of the road, the finish line
 * @property {number} [startDist] pass only: the start line, m from the first point of the road
 * @property {number} [runoff] road edge to wall where there is no gravel, m
 * @property {Rect|null} [pad] flat asphalt practice area
 * @property {Rect|null} [entrance] asphalt between road and pad
 * @property {Rect|null} [runout] pass only: flat asphalt after the finish
 * @property {number} [padHeight] height of the flat areas
 */

/** Grand-prix style circuit on a sunny afternoon: wide corners to learn on, curbs, gravel, grandstands. */
const REDLINE = {
  id: 'redline-circuit',
  name: 'Redline Circuit',
  kind: 'circuit',
  laps: 3,
  mood: 'afternoon',
  blurb: 'Sunny race circuit with wide corners, curbs and gravel traps.',
  width: 15,
  start: { x: 0, z: 0 },
  checkpoints: 10,
  corners: [
    { name: 'Turn 1', x: 560, z: 0, r: 32, w: 16, y: 0 },
    { name: 'Long right', x: 610, z: -220, r: 90, w: 16, y: [1, 4] },
    { name: 'Lake bend', x: 420, z: -340, r: 40, w: 15, y: 6 },
    { name: 'Chapel left', x: 270, z: -230, r: 45, w: 15, y: 7 },
    { name: 'Hairpin', x: 140, z: -360, r: 22, w: 17, y: 5, lead: 10 },
    { name: 'Back esses', x: -60, z: -300, r: 50, w: 15, y: 3 },
    { name: 'Old bridge', x: -190, z: -240, r: 38, w: 15, y: 2 },
    { name: 'Last corner', x: -200, z: 0, r: 50, w: 16, y: 0 },
  ],
  pad: null,
  entrance: null,
};

/** Mountain pass at dusk: one downhill run through a forest, hairpin after hairpin. */
const KUROGANE = {
  id: 'kurogane-pass',
  name: 'Kurogane Pass',
  kind: 'pass',
  laps: 1,
  mood: 'dusk',
  blurb: 'Downhill touge at dusk: forest, guard rails and tight hairpins.',
  width: 10,
  runoff: 3.5,
  start: { x: 0, z: 30, y: 215 },
  startDist: 20,
  finish: { x: 790, z: -430, y: 8 },
  checkpoints: 12,
  corners: [
    // Leg 1, south along the ridge.
    { name: 'Summit bend', x: 40, z: -90, r: 60, w: 11, y: [210.6, 207] },
    { name: 'Cedar left', x: -30, z: -230, r: 50, w: 11, y: [198.4, 195.4] },
    { name: 'Stone lantern', x: 5, z: -330, r: 70, w: 11, y: [189.9, 187.8] },
    { name: 'Hairpin 1', x: 0, z: -430, r: 20, w: 12.5, y: [182.7, 181.7] },
    { name: 'Hairpin 1 exit', x: 40, z: -430, r: 20, w: 12.5, y: [181.2, 180.5] },
    // Leg 2, back north, one terrace lower.
    { name: 'Shrine bend', x: 100, z: -310, r: 55, w: 11, y: [172.6, 169.8] },
    { name: 'Long left', x: 70, z: -170, r: 60, w: 11, y: [161.6, 158.9] },
    { name: 'Moss wall', x: 120, z: -40, r: 70, w: 11, y: [150.6, 148.5] },
    { name: 'Hairpin 2', x: 120, z: 50, r: 20, w: 12.5, y: [144.2, 143.2] },
    { name: 'Hairpin 2 exit', x: 160, z: 50, r: 20, w: 12.5, y: [142.6, 141.9] },
    // Leg 3.
    { name: 'Lantern right', x: 215, z: -70, r: 60, w: 11, y: [134.3, 131.2] },
    { name: 'Gully', x: 185, z: -200, r: 50, w: 11, y: [123.8, 121.3] },
    { name: 'Old cedar', x: 240, z: -320, r: 60, w: 11, y: [113.7, 111.2] },
    { name: 'Hairpin 3', x: 230, z: -430, r: 19, w: 12.5, y: [105.6, 104.6] },
    { name: 'Hairpin 3 exit', x: 270, z: -430, r: 19, w: 12.5, y: [104.1, 103.4] },
    // Leg 4.
    { name: 'Waterfall', x: 320, z: -300, r: 55, w: 11, y: [94.8, 92.6] },
    { name: 'Long right', x: 300, z: -160, r: 70, w: 11, y: [84.3, 81.4] },
    { name: 'Crow corner', x: 350, z: -40, r: 60, w: 11, y: [73.8, 71.9] },
    { name: 'Hairpin 4', x: 350, z: 50, r: 21, w: 12.5, y: [67.5, 66.5] },
    { name: 'Hairpin 4 exit', x: 390, z: 50, r: 21, w: 12.5, y: [66.1, 65.3] },
    // Leg 5, then out of the forest into the valley.
    { name: 'Valley bend', x: 450, z: -70, r: 60, w: 11, y: [57.6, 54.5] },
    { name: 'Bridge left', x: 420, z: -210, r: 55, w: 11, y: [46.5, 43.7] },
    { name: 'Tea house', x: 470, z: -320, r: 60, w: 11, y: [37.5, 34.3] },
    { name: 'Village left', x: 440, z: -430, r: 30, w: 12, y: [29.2, 25.9] },
    { name: 'Rice fields', x: 560, z: -480, r: 55, w: 11, y: [19.7, 16.2] },
    { name: 'Last bend', x: 670, z: -430, r: 60, w: 11, y: [9.7, 8] },
  ],
  pad: null,
  runout: { minX: 790, maxX: 880, minZ: -450, maxZ: -410 },
  padHeight: 8,
};

/** @type {TrackDef[]} */
export const TRACK_DEFS = [
  REDLINE,
  KUROGANE,
  {
    id: 'proving-ground',
    name: 'Proving Ground',
    kind: 'circuit',
    laps: 3,
    mood: 'day',
    blurb: 'Open test track with a wet bend and a practice pad.',
    width: 13,
    start: { x: 70, z: 0 },
    checkpoints: 10,
    corners: [
      // One long left-hand sweeper, uphill, built from two arcs that touch.
      { name: 'Sweeper', x: 461, z: 0, r: 72, w: 15, y: [0, 3] },
      { name: 'Sweeper exit', x: 461, z: -130.3, r: 72, w: 15, y: [3, 5.5] },
      // S-bend: right, short straight, left.
      { name: 'Esses right', x: 270.5, z: -170.8, r: 45, w: 14, y: [8, 10] },
      { name: 'Esses left', x: 270.5, z: -288.2, r: 46, w: 14, y: [11.3, 12.5] },
      // Straight descent into the hairpin.
      { name: 'Hairpin', x: -105.7, z: -288.2, r: 20, w: 15, y: 0, lead: 22 },
      { name: 'Wet bend', x: 152.4, z: -167.9, r: 36, w: 15, y: 1.5, wet: true },
      // Two linked lefts back onto the main straight.
      { name: 'Link', x: -51.9, z: -120.7, r: 60, w: 14, y: 1 },
      { name: 'Last corner', x: -45.6, z: 0, r: 48, w: 14, y: 0 },
    ],
    pad: { minX: 95, maxX: 200, minZ: 24, maxZ: 114 },
    entrance: { minX: 120, maxX: 165, minZ: 5, maxZ: 24 },
    padHeight: 0,
  },
];
