// DRIFTLINE garage: what a player can change on a car (its "build"), as plain data. Pure JS, no three.js.
// The look (paint, livery, wheels) lives in js/car/carView.js, the parts' effect on driving in
// js/physics/specs.js buildSpec(), the sound in js/audio/audio.js. All names are generic.

export const CAR_IDS = ['kaido86', 'brawlerV8', 'raijinGt', 'valkor'];

/** Paint colours. Index into this list is what a build stores. */
export const PAINTS = Object.freeze([
  { id: 'pearl', name: 'Pearl White', hex: '#e8e4da' },
  { id: 'track-red', name: 'Track Red', hex: '#c2181b' },
  { id: 'midnight', name: 'Midnight Black', hex: '#15171b' },
  { id: 'gunmetal', name: 'Gunmetal', hex: '#4a4f57' },
  { id: 'silver', name: 'Liquid Silver', hex: '#b9bdc2' },
  { id: 'racing-blue', name: 'Racing Blue', hex: '#1f4fb4' },
  { id: 'deep-teal', name: 'Deep Teal', hex: '#0f6b6a' },
  { id: 'lime', name: 'Toxic Lime', hex: '#8fd12a' },
  { id: 'sunburst', name: 'Sunburst Yellow', hex: '#f2c418' },
  { id: 'blaze', name: 'Blaze Orange', hex: '#ec6a12' },
  { id: 'violet', name: 'Night Violet', hex: '#5a2f8f' },
  { id: 'candy-pink', name: 'Candy Pink', hex: '#e2588f' },
  { id: 'night-blue', name: 'Night Blue', hex: '#0f1f57' },
  { id: 'forest-green', name: 'Forest Green', hex: '#0a5a41' }, // builds store the index: new colours go at the end
]);

/** How the paint is laid on. Uniforms of one shader (js/car/carPaint.js): changing it compiles nothing. */
export const FINISHES = Object.freeze(['gloss', 'matte', 'pearl']);
export const FINISH_NAMES = Object.freeze({ gloss: 'Gloss', matte: 'Matte', pearl: 'Pearl' });

/** Light under the car (js/car/underglow.js): off, or a steady colour. Builds store the index: new colours go at the end. */
export const UNDERGLOWS = Object.freeze([
  { id: 'off', name: 'Off', hex: '#23262b' },
  { id: 'white', name: 'White', hex: '#f4f1ea' },
  { id: 'ice', name: 'Ice Blue', hex: '#7fd0ff' },
  { id: 'blue', name: 'Blue', hex: '#1e50ff' },
  { id: 'teal', name: 'Teal', hex: '#00d8c0' },
  { id: 'green', name: 'Green', hex: '#22e040' },
  { id: 'amber', name: 'Amber', hex: '#ff9a1a' },
  { id: 'red', name: 'Red', hex: '#ff2018' },
  { id: 'violet', name: 'Violet', hex: '#8a35ff' },
]);

/** Parts that can be bare carbon instead of paint or black trim, one by one. */
export const CARBON_KEYS = Object.freeze(['carbonWing', 'carbonFront', 'carbonBonnet']);

/** Each car's own default paint (today's colour). */
export const DEFAULT_PAINT = Object.freeze({ kaido86: 0, brawlerV8: 1, raijinGt: 12, valkor: 13 });

/** Wheel designs. 'stock' is each car's current rim; the others are shared designs. */
export const WHEELS = Object.freeze(['stock', 'six', 'split', 'mesh', 'dish']);
export const WHEEL_NAMES = Object.freeze({ stock: 'Stock', six: 'Six-spoke', split: 'Split five', mesh: 'Mesh', dish: 'Deep dish' });

/** Rim finishes for the non-stock designs. */
export const WHEEL_COLORS = Object.freeze([
  { id: 'bronze', name: 'Bronze', hex: '#9a7a3c' },
  { id: 'silver', name: 'Silver', hex: '#c4c8cc' },
  { id: 'black', name: 'Satin Black', hex: '#24272b' },
]);

/**
 * Body parts: the look only, never the driving. Per slot and car the allowed values, 'stock' first (the car as it was
 * before body parts existed). A value one car does not offer is repaired to 'stock'.
 */
export const BODY_SLOTS = Object.freeze(['wing', 'front', 'bonnet', 'exhaust']);
export const BODY_PARTS = Object.freeze({
  wing: Object.freeze({ kaido86: ['stock', 'clean', 'race'], brawlerV8: ['stock', 'clean', 'race'], raijinGt: ['stock', 'clean', 'race'], valkor: ['stock', 'clean', 'race'] }),
  front: Object.freeze({ kaido86: ['stock', 'deep', 'splitter'], brawlerV8: ['stock', 'deep', 'splitter'], raijinGt: ['stock', 'deep', 'splitter'], valkor: ['stock', 'deep', 'splitter'] }),
  bonnet: Object.freeze({ kaido86: ['stock', 'vented', 'scoop'], brawlerV8: ['stock', 'smooth', 'vented'], raijinGt: ['stock', 'smooth', 'scoop'], valkor: ['stock', 'vented', 'scoop'] }),
  exhaust: Object.freeze({ kaido86: ['stock', 'twin', 'big'], brawlerV8: ['stock', 'quad', 'center'], raijinGt: ['stock', 'twin', 'quad'], valkor: ['stock', 'big', 'center'] }),
});
for (const slot of BODY_SLOTS) for (const list of Object.values(BODY_PARTS[slot])) Object.freeze(list);
/** The values of a slot on a car (the Kaido's for an unknown car). */
export const bodyParts = (slot, carId) => BODY_PARTS[slot]?.[carId] ?? BODY_PARTS[slot]?.kaido86 ?? ['stock'];
/** Display names of the body part values. */
export const BODY_NAMES = Object.freeze({
  wing: { stock: 'Stock', clean: 'None', race: 'Race wing' },
  front: { stock: 'Stock', deep: 'Deep lip', splitter: 'Splitter' },
  bonnet: { stock: 'Stock', vented: 'Vented', scoop: 'Scoop', smooth: 'Smooth' },
  exhaust: { stock: 'Stock', twin: 'Twin', big: 'Big bore', quad: 'Quad', center: 'Centre pair' },
});

export const INTAKES = Object.freeze(['stock', 'cold-air']);
export const SUSPENSIONS = Object.freeze(['stock', 'coilover']);
export const TIRES = Object.freeze(['street', 'grip', 'drift']);

/** Display names of the part values. */
export const PART_NAMES = Object.freeze({
  turbo: { false: 'Off', true: 'On' },
  intake: { stock: 'Stock', 'cold-air': 'Cold air' },
  suspension: { stock: 'Stock', coilover: 'Coilover' },
  tires: { street: 'Street', grip: 'Grip', drift: 'Drift' },
});

/**
 * @typedef {{ paint: number, finish: 'gloss'|'matte'|'pearl', livery: boolean, wheel: string, wheelColor: number,
 *   wing: string, front: string, bonnet: string, exhaust: string,
 *   carbonWing: boolean, carbonFront: boolean, carbonBonnet: boolean, underglow: number, turbo: boolean,
 *   intake: 'stock'|'cold-air', suspension: 'stock'|'coilover', tires: 'street'|'grip'|'drift' }} Build
 */

/** Factory look and performance of a car: clean paint without stickers, stock parts. @returns {Build} */
export function defaultBuild(carId) {
  return {
    paint: DEFAULT_PAINT[carId] ?? 0, finish: 'gloss', livery: false, wheel: 'stock', wheelColor: 0,
    wing: 'stock', front: 'stock', bonnet: 'stock', exhaust: 'stock',
    carbonWing: false, carbonFront: false, carbonBonnet: false, underglow: 0,
    turbo: false, intake: 'stock', suspension: 'stock', tires: 'street',
  };
}

const index = (v, n) => Number.isInteger(v) && v >= 0 && v < n;

/** Per field: is this value acceptable on this car? */
const VALID = {
  paint: (v) => index(v, PAINTS.length),
  finish: (v) => FINISHES.includes(v),
  livery: (v) => typeof v === 'boolean',
  wheel: (v) => WHEELS.includes(v),
  wheelColor: (v) => index(v, WHEEL_COLORS.length),
  wing: (v, id) => bodyParts('wing', id).includes(v),
  front: (v, id) => bodyParts('front', id).includes(v),
  bonnet: (v, id) => bodyParts('bonnet', id).includes(v),
  exhaust: (v, id) => bodyParts('exhaust', id).includes(v),
  carbonWing: (v) => typeof v === 'boolean',
  carbonFront: (v) => typeof v === 'boolean',
  carbonBonnet: (v) => typeof v === 'boolean',
  underglow: (v) => index(v, UNDERGLOWS.length),
  turbo: (v) => typeof v === 'boolean',
  intake: (v) => INTAKES.includes(v),
  suspension: (v) => SUSPENSIONS.includes(v),
  tires: (v) => TIRES.includes(v),
};

/** Keys of a build, in garage order. */
export const BUILD_KEYS = Object.freeze(Object.keys(VALID));
/** Keys that change how the car drives (and which record class it races in). */
export const PERFORMANCE_KEYS = Object.freeze(['turbo', 'intake', 'suspension', 'tires']);

/** Keys that are light and not shape or paint: the model of a car is the same whatever they say. */
export const LIGHT_KEYS = Object.freeze(['underglow']);

/** Repair anything invalid, field by field, to the car's default. Never throws. @returns {Build} */
export function cleanBuild(carId, raw) {
  const out = defaultBuild(carId);
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const key of BUILD_KEYS) {
    let v;
    try { v = raw[key]; } catch { continue; }
    if (VALID[key](v, carId)) out[key] = v;
  }
  return out;
}

/** True when no part changes the driving (look does not count). */
export function isStock(build) {
  const b = build ?? {};
  return !b.turbo && (b.intake ?? 'stock') === 'stock' && (b.suspension ?? 'stock') === 'stock' && (b.tires ?? 'street') === 'street';
}

/** Best times are kept per class. */
export const recordClass = (build) => (isStock(build) ? 'stock' : 'tuned');

/** The body parts of a build, stock for anything missing. @returns {{ wing, front, bonnet, exhaust }} */
export function bodyOf(build) {
  return Object.fromEntries(BODY_SLOTS.map((k) => [k, typeof build?.[k] === 'string' ? build[k] : 'stock']));
}

/** Finish and carbon parts of a build, gloss without carbon for anything missing. @returns {{ finish, carbonWing, carbonFront, carbonBonnet }} */
export function finishOf(build) {
  return { finish: FINISHES.includes(build?.finish) ? build.finish : 'gloss', ...Object.fromEntries(CARBON_KEYS.map((k) => [k, build?.[k] === true])) };
}

/** Engine parts for js/audio/audio.js setParts() / startEngine(). */
export function audioParts(build) {
  return { turbo: !!build?.turbo, intake: build?.intake === 'cold-air' ? 'cold-air' : 'stock' };
}

/** Same build, field by field. */
export function sameBuild(a, b) {
  return !!a && !!b && BUILD_KEYS.every((k) => a[k] === b[k]);
}
