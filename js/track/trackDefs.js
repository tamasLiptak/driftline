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
 * @property {'harbour'|'expressway'} [place] what stands around a circuit; without it: grass, trees, grandstands
 * @property {number} [lanes] lanes in driving direction, LANE m wide each, the first one on the left: painted lines and traffic
 * @property {{ from: number, to: number, name: string, light: 'sodium'|'white', shape?: 'arch'|'box' }[]} [tunnels] two at most, m along the road (js/world/expressway/tunnel.js)
 * @property {number[][]} [roofed] stretches [from, to] in m under a roof: dry in any weather
 * @property {boolean} [paved] everything between road and wall is paved: no curbs, no gravel, concrete walls
 * @property {number} [runoffOutside] road edge to wall on corner outsides, m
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
  blurb: 'Downhill touge at dusk: forest, guard rails and eight tight hairpins.',
  // A narrow mountain road: 9 m, 12.5 m in the hairpins, 1 m to the rail or the rock.
  width: 9,
  runoff: 1,
  start: { x: 0, z: 140, y: 345 },
  startDist: 20,
  // Nudged so that the last road sample reaches the end exactly (see race.js finish gate).
  finish: { x: 828.3, z: -357.7, y: 12 },
  checkpoints: 20,
  corners: [
    { name: 'Summit bend', x: 0, z: 66.5, r: 110, w: 9, y: [343.8, 341.7] },
    { name: 'Ridge left', x: -35.6, z: -76.2, r: 110, w: 9, y: [332.1, 330] },
    // Unit 1: pre-bend, hairpin, same-way bend, a wiggle. Eight units zig-zag down the slope.
    { name: 'Stone lantern', x: -35.6, z: -190.2, r: 80, w: 9, y: [322.8, 321.1] },
    { name: 'Hairpin 1', x: -57.6, z: -272.5, r: 19, w: 12.5, y: [316.7, 316] },
    { name: 'Hairpin 1 exit', x: -18.6, z: -281.5, r: 23, w: 12.5, y: [316, 315.1] },
    { name: 'Shrine bend', x: 22.8, z: -167.6, r: 90, w: 9, y: [308.4, 305.9] },
    { name: 'Long left', x: 22.8, z: -48.1, r: 70, w: 9, y: [298.7, 296.6] },
    { name: 'Moss wall', x: 66.7, z: 60.6, r: 70, w: 9, y: [289.4, 287.2] },
    { name: 'Bell tower', x: 66.7, z: 144.7, r: 80, w: 9, y: [282.5, 280.8] },
    { name: 'Hairpin 2', x: 44.4, z: 228, r: 20, w: 12.5, y: [276.4, 275.6] },
    { name: 'Hairpin 2 exit', x: 85.3, z: 237.4, r: 24, w: 12.5, y: [275.6, 274.7] },
    { name: 'Lantern right', x: 127.1, z: 122.7, r: 90, w: 9, y: [268, 265.5] },
    { name: 'Gully', x: 127.1, z: -6.8, r: 70, w: 9, y: [257.5, 255.3] },
    { name: 'Old cedar', x: 167.2, z: -106.2, r: 70, w: 9, y: [249, 246.8] },
    { name: 'Dry creek', x: 167.2, z: -190.3, r: 80, w: 9, y: [242.1, 240.4] },
    { name: 'Hairpin 3', x: 144.1, z: -276.5, r: 18, w: 12.5, y: [235.6, 234.9] },
    { name: 'Hairpin 3 exit', x: 181.3, z: -285, r: 22, w: 12.5, y: [234.9, 234.1] },
    { name: 'Waterfall', x: 222.4, z: -171.9, r: 90, w: 9, y: [227.3, 224.8] },
    { name: 'Long right', x: 222.4, z: -62.5, r: 70, w: 9, y: [218.4, 216.3] },
    { name: 'Crow corner', x: 272, z: 60.1, r: 70, w: 9, y: [207.9, 205.8] },
    { name: 'Fern wall', x: 272, z: 144.3, r: 80, w: 9, y: [201, 199.3] },
    { name: 'Hairpin 4', x: 249.4, z: 228.6, r: 21, w: 12.5, y: [194.9, 194.1] },
    { name: 'Hairpin 4 exit', x: 292.1, z: 238.4, r: 25, w: 12.5, y: [194.1, 193.2] },
    { name: 'Kettle bend', x: 335.9, z: 118.2, r: 90, w: 9, y: [186, 183.5] },
    { name: 'Fox left', x: 335.9, z: -6.3, r: 70, w: 9, y: [175.9, 173.8] },
    { name: 'Bamboo', x: 379.8, z: -115, r: 70, w: 9, y: [166.6, 164.5] },
    { name: 'Snow fence', x: 379.8, z: -209.1, r: 80, w: 9, y: [158.9, 157.2] },
    { name: 'Hairpin 5', x: 357.7, z: -291.4, r: 19, w: 12.5, y: [152.9, 152.1] },
    { name: 'Hairpin 5 exit', x: 397.6, z: -300.6, r: 24, w: 12.5, y: [152.1, 151.2] },
    { name: 'Mist bend', x: 439.4, z: -185.9, r: 90, w: 9, y: [144.5, 142] },
    { name: 'Charcoal kiln', x: 439.4, z: -71.4, r: 70, w: 9, y: [135.2, 133] },
    { name: 'Owl rock', x: 485.1, z: 41.9, r: 70, w: 9, y: [125.5, 123.3] },
    { name: 'Stone wall', x: 485.1, z: 126, r: 80, w: 9, y: [118.6, 116.9] },
    { name: 'Hairpin 6', x: 462.8, z: 209.3, r: 20, w: 12.5, y: [112.5, 111.7] },
    { name: 'Hairpin 6 exit', x: 502.8, z: 218.6, r: 23, w: 12.5, y: [111.7, 110.9] },
    { name: 'Spring left', x: 544.3, z: 104.7, r: 90, w: 9, y: [104.1, 101.6] },
    { name: 'Woodcutter', x: 544.3, z: -24.8, r: 70, w: 9, y: [93.6, 91.5] },
    { name: 'Rope bridge', x: 588.2, z: -133.5, r: 70, w: 9, y: [84.3, 82.2] },
    { name: 'Moss steps', x: 588.2, z: -217.6, r: 80, w: 9, y: [77.4, 75.7] },
    { name: 'Hairpin 7', x: 566.4, z: -298.9, r: 18, w: 12.5, y: [71.3, 70.6] },
    { name: 'Hairpin 7 exit', x: 604.4, z: -307.7, r: 23, w: 12.5, y: [70.6, 69.8] },
    { name: 'Terrace bend', x: 644.1, z: -198.5, r: 90, w: 9, y: [63.4, 60.9] },
    { name: 'Tea house', x: 644.1, z: -79, r: 70, w: 9, y: [53.7, 51.6] },
    { name: 'Persimmon', x: 686.2, z: 25, r: 70, w: 9, y: [44.8, 42.7] },
    { name: 'Last cedar', x: 686.2, z: 109.2, r: 80, w: 9, y: [37.9, 36.2] },
    { name: 'Hairpin 8', x: 663.9, z: 192.5, r: 20, w: 12.5, y: [31.8, 31] },
    { name: 'Hairpin 8 exit', x: 705.6, z: 202.1, r: 25, w: 12.5, y: [31, 30.1] },
    { name: 'Village left', x: 747.7, z: 86.5, r: 90, w: 9, y: [23.3, 20.8] },
    { name: 'Shrine steps', x: 747.7, z: -22.9, r: 70, w: 9, y: [19.2, 18.7] },
    { name: 'Rice fields', x: 784.1, z: -113.1, r: 70, w: 9, y: [17.3, 16.8] },
    { name: 'Last bend', x: 784.1, z: -236.1, r: 110, w: 9, y: [14, 12.9] },
  ],
  pad: null,
  runout: { minX: 810, maxX: 878, minZ: -449, maxZ: -351 },
  padHeight: 12,
};

/** Container port at night: a flat loop along the quay, between container stacks, through a hall, around a dry dock. */
const HAGANE = {
  id: 'hagane-harbor',
  name: 'Hagane Harbor',
  kind: 'circuit',
  laps: 3,
  mood: 'night',
  blurb: 'Container port at night: wide concrete, flowing bends, two hairpins.',
  place: 'harbour',
  paved: true,
  roofed: [[1836, 1922]],
  width: 12,
  runoff: 3,
  runoffOutside: 5,
  // The quay straight. The sea lies on the +z side.
  start: { x: 0, z: 0 },
  checkpoints: 12,
  corners: [
    { name: 'Quay end', x: 400, z: 0, r: 60, w: 13, y: 0 },
    { name: 'Stack right', x: 340, z: -200, r: 55, y: 0 },
    { name: 'Terminal hairpin', x: 520, z: -330, r: 22, w: 15, y: 0 },
    { name: 'Container sweep', x: 270, z: -470, r: 80, y: 0 },
    { name: 'Rail yard', x: 110, z: -330, r: 45, y: 0 },
    { name: 'Warehouse left', x: -40, z: -470, r: 40, y: 0 },
    { name: 'Tank farm', x: -260, z: -440, r: 70, y: 0 },
    { name: 'Cold store', x: -300, z: -260, r: 38, y: 0 },
    { name: 'Dry dock hairpin', x: -90, z: -170, r: 20, w: 15, y: 0 },
    { name: 'Slipway', x: -420, z: -90, r: 45, y: 0 },
    { name: 'Last corner', x: -400, z: 45, r: 42, w: 13, y: 0 },
    { name: 'Crane right', x: -245, z: 45, r: 60, y: 0 },
    { name: 'Crane left', x: -150, z: 0, r: 60, y: 0 },
  ],
  pad: null,
  entrance: null,
};

/** Width of a marked lane (TrackDef.lanes), m. */
export const LANE = 3.6;

/** The lane of a small fuel station on the left of the road over the summit, which it leaves and joins at these places. Nobody else drives there. */
const STOP = { l: 5.1, yard: 13.8 };
const stop = (id, name, from, to, heights) => ({
  id, name, width: 7.4, lanes: 1, runoff: 0.9, traffic: 0, from: { at: from, l: STOP.l, taper: 42 }, to: { at: to, l: STOP.l, taper: 46 },
  corners: [{ name: 'In', at: from + 14, l: STOP.l, r: 75 }, { name: 'Yard in', at: from + 58, l: STOP.yard, r: 75 }, { name: 'Yard out', at: to - 58, l: STOP.yard, r: 75 }, { name: 'Out', at: to - 14, l: STOP.l, r: 75 }], heights,
});

/**
 * City expressway at dusk: a ring of four lanes, driven clockwise and on the left like in Japan, so the sea lies on the left and
 * the other carriageway on the right. Coast, great bridge, long tunnel under the bay, city, short tunnel, coast again.
 */
const AKAGANE = {
  id: 'akagane-expressway',
  name: 'Akagane Expressway',
  kind: 'circuit',
  laps: 1,
  mood: 'dusk',
  blurb: 'City expressway: four lanes of traffic, sea, bridge and tunnels.',
  place: 'expressway',
  paved: true,
  lanes: 4,
  tunnels: [
    { from: 3240, to: 4330, name: 'Bay Tunnel', light: 'sodium' },
    { from: 7960, to: 8380, name: 'Hill Gate Tunnel', light: 'white', shape: 'box' },
  ],
  roofed: [[3240, 4330], [7960, 8380], [101470, 101700]],
  dams: [[8440, 1385], [2570, 3226]], // from, to: the road lies on a dam, not on pillars
  bridges: [[1405, 2566]], // from, to: high over the water
  stations: [
    { at: 10240, name: 'Umikaze', ground: 'shore', start: true },
    { at: 2905, name: 'Hoshimi', ground: 'shore' },
    { at: 5290, name: 'Akatsuki', ground: 'city' },
    { at: 7500, name: 'Yamabiko', ground: 'city' },
    { at: 300322, name: 'Kazemine', ground: 'hill', house: 3, rest: { from: -88, to: 146, terrace: 13.6, tilt: 1.5 } }, // the rest area below the pass
    { at: 400139, name: 'Kumoi', ground: 'hill', house: 4, rest: { from: -84, to: 88 } }, { at: 500145, name: 'Mizukagami', ground: 'hill', house: 5, rest: { from: -84, to: 88 } }, // on the road over the summit
  ],
  width: 17,
  runoff: 1,
  runoffOutside: 1.4,
  start: { x: 0, z: 0 },
  // A run starts between the pumps of the station Umikaze (the user, 2026-12-27; for a while: spawn { d: 100190, l: -3.6 }, the foot of the mountain route).
  checkpoints: 20,
  corners: [
    { name: 'Lighthouse left', x: 420, z: 0, r: 230, y: 7 },
    { name: 'Shore right', x: 760, z: -170, r: 200, y: 7 },
    { name: 'Ferry left', x: 1130, z: -120, r: 190, y: [8, 10] },
    { name: 'Bridge ramp', x: 1400, z: -330, r: 190, y: [15, 18.5] },
    { name: 'Bay bridge', x: 2050, z: -330, r: 420, y: [30, 30] },
    { name: 'Anchorage', x: 2500, z: -90, r: 170, y: [20, 15] },
    { name: 'Fishmarket', x: 2560, z: 270, r: 150, y: [10, 9] },
    { name: 'Tunnel mouth', x: 2900, z: 480, r: 170, y: [7, 5] },
    { name: 'Undersea right', x: 2960, z: 960, r: 210, y: [-4, -8] },
    { name: 'Vent shaft', x: 2560, z: 1260, r: 200, y: [-3, 2] },
    { name: 'Daylight', x: 2150, z: 1200, r: 190, y: [9, 12] },
    { name: 'Tower gate', x: 1840, z: 1480, r: 160, y: 14 },
    { name: 'Glass canyon', x: 1500, z: 1400, r: 150, y: 14 },
    { name: 'Station bend', x: 1330, z: 1060, r: 140, y: 15 },
    { name: 'Kiosk left', x: 1000, z: 960, r: 140, y: 14 },
    { name: 'Neon right', x: 800, z: 1240, r: 130, y: 14 },
    { name: 'Junction', x: 420, z: 1240, r: 150, y: [17, 18] },
    { name: 'Canal left', x: 230, z: 930, r: 150, y: [15, 14] },
    { name: 'Theatre', x: -130, z: 900, r: 170, y: 14 },
    { name: 'Hill gate', x: -480, z: 1130, r: 180, y: [18, 20] },
    { name: 'Short tunnel', x: -900, z: 960, r: 190, y: [21, 19] },
    { name: 'Sea window', x: -880, z: 520, r: 170, y: [14, 12] },
    { name: 'Pine left', x: -1130, z: 250, r: 160, y: [10, 9] },
    { name: 'Cape right', x: -960, z: -90, r: 150, y: [8, 7] },
    { name: 'Home shore', x: -520, z: 0, r: 260, y: 7 },
  ],
  // Roads beside the ring (routes.js), one after the other from 100000 m on. traffic: share of the usual, 0: none.
  routes: [
    {
      id: 'mountain', name: 'Kazemine Pass', width: 11, lanes: 3, runoff: 1,
      from: { at: 4460, l: 12.9, taper: 110 }, to: { at: 8680, l: 12.9, taper: 180 },
      bridges: [[0, 900], [3230, 3490, 'own']], view: [3620, 4760],
      wild: [[915, 1425], [1745, 2565], [2800, 3215], [3505, 3800], [4640, 4800], [5080, 5365], [5590, 5690], [6365, 7930]],
      // Walls where the road is cut into the slope (js/world/expressway/cuts.js); the first one carries a roof against snow and rocks.
      cuts: [{ kind: 'gallery', from: 1432, to: 1738, side: 1, high: 6.9, roof: [1470, 1700] }, { kind: 'grid', from: 2575, to: 2790, side: 1, high: 13 }, { kind: 'rock', from: 5375, to: 5580, side: -1, high: 15 }, { kind: 'rock', from: 6262, to: 6352, side: 1, high: 14 }],
      corners: [
        { name: 'Valley exit', run: 140, r: 600 },
        { name: 'Canal left', x: 2158, z: 1232, r: 140 },
        { name: 'Tower bend', x: 2017, z: 1523, r: 180 },
        { name: 'Cedar left', x: 2085, z: 1840, r: 110 },
        { name: 'Cedar hairpin', x: 2470, z: 1880, r: 58 },
        { name: 'Cedar top', x: 2480, z: 2025, r: 58 },
        { name: 'Mill right', x: 2130, z: 2050, r: 150 },
        { name: 'Mill left', x: 1880, z: 1925, r: 160 },
        { name: 'Lake left', x: 1660, z: 1935, r: 110 },
        { name: 'Dam right', x: 1650, z: 2290, r: 110 },
        { name: 'Rock gate', x: 1255, z: 2355, r: 88 },
        { name: 'Rock bend', x: 1300, z: 2150, r: 105 },
        { name: 'Larch left', x: 1120, z: 2040, r: 110 },
        { name: 'Scree', x: 872, z: 2005, r: 78 },
        { name: 'Sky bridge', x: 925, z: 2220, r: 140 },
        { name: 'Pass', x: 810, z: 2335, r: 90 },
        { name: 'Beech left', x: -230, z: 2350, r: 170 },
        { name: 'Beech hairpin', x: -570, z: 2430, r: 58 },
        { name: 'Beech foot', x: -585, z: 2280, r: 58 },
        { name: 'Moss right', x: -240, z: 2190, r: 58 },
        { name: 'Moss hairpin', x: -235, z: 2055, r: 58 },
        { name: 'Shrine left', x: -560, z: 2015, r: 150 },
        { name: 'Shrine right', x: -860, z: 2110, r: 62 },
        { name: 'Maple gate', x: -880, z: 1880, r: 90 },
        { name: 'Maple left', x: -640, z: 1760, r: 85 },
        { name: 'Maple bend', x: -650, z: 1560, r: 95 },
        { name: 'Sea view', x: -985, z: 1450, r: 105 },
        { name: 'Sea bend', x: -932, z: 964, r: 500 },
        { name: 'Shore joint', run: 130, r: 700 },
      ],
      heights: [[180, 8.3], [300, 15], [900, 61], [1260, 92], [1400, 99], [2000, 153], [2700, 214], [3190, 256], [3480, 274], [3820, 296], [4010, 302.5], [4300, 305],
        [4520, 298.5], [5070, 252], [5320, 238], [5550, 219], [5780, 206], [6270, 161], [6540, 139], [7220, 75], [7560, 43], [7660, 34], [7760, 26], [7830, 21.5]],
    },
    {
      id: 'lookout', name: 'Kazemine Summit', width: 7.5, lanes: 2, runoff: 0.9, traffic: 0.07,
      // Up on the northern flank, over the place on the summit, down through the meadows and the forest behind it.
      from: { at: 104930, l: 9.35, taper: 114 }, to: { at: 106155, l: 9.35, taper: 92 }, place: { x: 566, z: 2691, y: 444, r: 30, parked: [[42, 'saloon', 0.36, 1], [58, 'hatch', 0.55, 0], [74, 'tall', 0.12, 3], [98, 'saloon', 0.9, 0], [112, 'van', 0.03, 2], [134, 'hatch', 0.2, 4]] }, view: [1760, 2690], viewSide: 1,
      wild: [[330, 1740], [2560, 5640], [5820, 6440]], cuts: [{ kind: 'crag', from: 3338, to: 3452, side: -1, high: 9 }, { kind: 'crag', from: 3604, to: 3752, side: -1, high: 14 }, { kind: 'crag', from: 3622, to: 3724, side: 1, high: 7.5 }, { kind: 'crag', from: 4398, to: 4520, side: 1, high: 11 }, { kind: 'crag', from: 4650, to: 4766, side: 1, high: 10 }],
      corners: [
        { name: 'Way up', at: 105020, l: 9.35, r: 130 },
        { name: 'Fir hairpin', x: -545, z: 2462, r: 34 },
        { name: 'Fir top', x: -515, z: 2542, r: 34 },
        { name: 'Pine bend', x: 90, z: 2462, r: 110 },
        { name: 'Moor bend', x: 330, z: 2482, r: 110 },
        { name: 'Crag hairpin', x: 640, z: 2490, r: 32 },
        { name: 'Crag top', x: 640, z: 2566, r: 32 },
        { name: 'Larch bend', x: 100, z: 2575, r: 32 },
        { name: 'Summit bend', x: 104, z: 2690, r: 32 },
        { name: 'Meadow gate', x: 765, z: 2692, r: 90 },
        { name: 'High meadow', x: 785, z: 2885, r: 85 },
        { name: 'Flower bend', x: 462, z: 2930, r: 88 },
        { name: 'Rock gate', x: 338, z: 2800, r: 60 },
        { name: 'Gentian bend', x: 214, z: 2938, r: 56 },
        { name: 'The Narrows', x: 100, z: 2790, r: 58 },
        { name: 'Barn bend', x: -10, z: 2838, r: 110 },
        { name: 'Lake shore', x: -200, z: 2806, r: 700 },
        { name: 'Lake bend', x: -395, z: 2838, r: 62 },
        { name: 'Larch corner', x: -492, z: 2722, r: 54 },
        { name: 'Cliff bend', x: -604, z: 2852, r: 56 },
        { name: 'Eagle corner', x: -716, z: 2726, r: 54 },
        { name: 'Forest edge', x: -842, z: 2838, r: 60 },
        { name: 'Cedar hairpin', x: -1000, z: 2760, r: 36 },
        { name: 'Cedar foot', x: -1000, z: 2670, r: 36 },
        { name: 'Moss hairpin', x: -720, z: 2620, r: 34 },
        { name: 'Moss foot', x: -720, z: 2535, r: 34 },
        { name: 'Gorge bend', x: -1000, z: 2480, r: 60 },
        { name: 'Red bridge', x: -1010, z: 2250, r: 70 },
        { name: 'Fern bend', x: -760, z: 2185, r: 120 },
        { name: 'Spring hairpin', x: -462, z: 2168, r: 38 },
        { name: 'Spring foot', x: -462, z: 2075, r: 38 },
        { name: 'Way back', at: 106055, l: 9.35, r: 130 },
      ],
      bridges: [[5669, 5789, 'arch']], heights: [[175, 251], [2150, 435.5], [2521, 444], [3800, 370.5], [4180, 367.5], [4944, 322.1]],
    },
    {
      id: 'rest', name: 'Kazemine Rest Area', width: 7.4, lanes: 1, runoff: 0.9, traffic: 0,
      from: { at: 103890, l: -6.8, taper: 62 }, to: { at: 104606, l: -6.8, taper: 78 }, view: [130, 640],
      corners: [
        { name: 'Way out', at: 103968, l: -6.8, r: 210 },
        { name: 'Terrace in', at: 104092, l: -62, r: 130 },
        { name: 'Terrace out', at: 104398, l: -62, r: 130 },
        { name: 'Way back', at: 104516, l: -6.8, r: 210 },
      ],
      heights: [[95, 301.6], [250, 295.6], [500, 295.6], [625, 298]],
    },
    // Two small fuel stations on the road over the summit: right below the top, and before the lake.
    stop('kumoi', 'Kumoi', 202192, 202475, [[62, 438.7], [225, 440.6]]), stop('mizukagami', 'Mizukagami', 203800, 204083, [[62, 368.9], [225, 368.4]]),
  ],
  pad: null,
  entrance: null,
};

/** Open test track by day: a wet bend and a flat practice pad beside the main straight. */
const PROVING = {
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
};

// Tracks in the game. The archived ones are kept with their tests and records, but neither loaded nor offered.
// To bring one back, move its line from ARCHIVED_TRACKS to TRACK_DEFS.
/** @type {TrackDef[]} The first one is the default. */
export const TRACK_DEFS = [
  KUROGANE,
  HAGANE,
  AKAGANE,
];

/** @type {TrackDef[]} */
export const ARCHIVED_TRACKS = [
  REDLINE,
  PROVING,
];

/** @type {TrackDef[]} For tests and dev tools, and for what a save keeps. */
export const ALL_TRACKS = [...TRACK_DEFS, ...ARCHIVED_TRACKS];
