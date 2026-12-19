// DRIFTLINE garage: what a player can change on a car (its "build"), as plain data. Pure JS, no three.js.
// The look (paint, livery, wheels) lives in js/car/carView.js, the parts' effect on driving in
// js/physics/specs.js buildSpec(), the sound in js/audio/audio.js. All names are generic.

export const CAR_IDS = ['kaido86', 'brawlerV8', 'raijinGt'];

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
  { id: 'night-blue', name: 'Night Blue', hex: '#0f1f57' }, // builds store the index: new colours go at the end
]);

/** Each car's own default paint (today's colour). */
export const DEFAULT_PAINT = Object.freeze({ kaido86: 0, brawlerV8: 1, raijinGt: 12 });

/** Wheel designs. 'stock' is each car's current rim; the others are shared designs. */
export const WHEELS = Object.freeze(['stock', 'six', 'split', 'mesh', 'dish']);
export const WHEEL_NAMES = Object.freeze({ stock: 'Stock', six: 'Six-spoke', split: 'Split five', mesh: 'Mesh', dish: 'Deep dish' });

/** Rim finishes for the non-stock designs. */
export const WHEEL_COLORS = Object.freeze([
  { id: 'bronze', name: 'Bronze', hex: '#9a7a3c' },
  { id: 'silver', name: 'Silver', hex: '#c4c8cc' },
  { id: 'black', name: 'Satin Black', hex: '#24272b' },
]);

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
 * @typedef {{ paint: number, livery: boolean, wheel: string, wheelColor: number, turbo: boolean,
 *   intake: 'stock'|'cold-air', suspension: 'stock'|'coilover', tires: 'street'|'grip'|'drift' }} Build
 */

/** Today's look and performance of a car. @returns {Build} */
export function defaultBuild(carId) {
  return {
    paint: DEFAULT_PAINT[carId] ?? 0, livery: true, wheel: 'stock', wheelColor: 0,
    turbo: false, intake: 'stock', suspension: 'stock', tires: 'street',
  };
}

const index = (v, n) => Number.isInteger(v) && v >= 0 && v < n;

/** Per field: is this value acceptable? */
const VALID = {
  paint: (v) => index(v, PAINTS.length),
  livery: (v) => typeof v === 'boolean',
  wheel: (v) => WHEELS.includes(v),
  wheelColor: (v) => index(v, WHEEL_COLORS.length),
  turbo: (v) => typeof v === 'boolean',
  intake: (v) => INTAKES.includes(v),
  suspension: (v) => SUSPENSIONS.includes(v),
  tires: (v) => TIRES.includes(v),
};

/** Keys of a build, in garage order. */
export const BUILD_KEYS = Object.freeze(Object.keys(VALID));
/** Keys that change how the car drives (and which record class it races in). */
export const PERFORMANCE_KEYS = Object.freeze(['turbo', 'intake', 'suspension', 'tires']);

/** Repair anything invalid, field by field, to the car's default. Never throws. @returns {Build} */
export function cleanBuild(carId, raw) {
  const out = defaultBuild(carId);
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const key of BUILD_KEYS) {
    let v;
    try { v = raw[key]; } catch { continue; }
    if (VALID[key](v)) out[key] = v;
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

/** Engine parts for js/audio/audio.js setParts() / startEngine(). */
export function audioParts(build) {
  return { turbo: !!build?.turbo, intake: build?.intake === 'cold-air' ? 'cold-air' : 'stock' };
}

/** Same build, field by field. */
export function sameBuild(a, b) {
  return !!a && !!b && BUILD_KEYS.every((k) => a[k] === b[k]);
}
