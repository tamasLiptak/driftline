// The way of the sun and the moon over the expressway. Pure functions, no three.js: the mountains (range.js) need them as well as the day (day.js).
const wrap = (x, n) => ((x % n) + n) % n, RAD = Math.PI / 180;
const RISE = 5.7, SET = 18.3, NOON_AT = 201, TURN = 15.13;  // hours; direction at noon and way in an hour in degrees (atan2(z, x)): it sets behind the mountain
const HIGH = { sun: 40, moon: 34 };
/** Height over the horizon in degrees. */
export function sunHeight(hour, high = HIGH.sun) {
  const h = wrap(hour, 24);
  if (h >= RISE && h <= SET) return high * Math.sin(Math.PI * (h - RISE) / (SET - RISE));
  return -high * Math.sin(Math.PI * wrap(h - SET, 24) / (24 - SET + RISE));
}
/** Unit vector to the sun; the full moon stands opposite, twelve hours behind. */
export function sunAt(hour, out, high = HIGH.sun) {
  const up = sunHeight(hour, high) * RAD, a = (NOON_AT + (wrap(hour, 24) - 12) * TURN) * RAD, c = Math.cos(up);
  return out.set(Math.cos(a) * c, Math.sin(up), Math.sin(a) * c);
}
export const moonAt = (hour, out) => sunAt(hour + 12, out, HIGH.moon);
