// Water on a road that gets wet and dries while it is driven (js/world/expressway/weather.js). Two numbers say how much there is: `film`, how deep it
// stands where the road is wet, and `cover`, how much of the road has got it. Between 0 and 1 the cover grows and shrinks in patches; the
// wheel tracks get wet last and dry first. The picture (WATER_GLSL in js/world/road.js) and the grip under each wheel use the same patches.
import { LANE } from './trackDefs.js';

const clamp01 = (x) => Math.min(1, Math.max(0, x));
/** How soft the edge of a patch is, in shares of the cover. */
const EDGE = 0.25;

/** How late a place gets wet, 0..1: patches of some thirty and some eight metres, and the wheel tracks. lat: m from the middle of the road. */
export function thirst(x, z, lat, lanes = 4) {
  const broad = Math.sin(x * 0.21 + 1.7 * Math.sin(z * 0.11)) * Math.sin(z * 0.19 + 1.3 * Math.sin(x * 0.13)), fine = Math.sin(x * 0.71 + z * 0.37) * Math.sin(z * 0.83 - x * 0.29);
  const lane = (lat + lanes * LANE / 2) / LANE, side = (Math.abs(lane - Math.floor(lane) - 0.5) * LANE - 0.78) / 0.34;
  return clamp01(0.42 + 0.55 * broad + 0.22 * fine + 0.2 * Math.exp(-side * side));
}
/** Share of the full film that lies at a place, 0..1. */
export const waterAt = (cover, t) => clamp01((cover * (1 + EDGE) - t) / EDGE);

/** The sea throws spray over this part of the road in a storm and keeps it wet after the rain (js/world/expressway/special.js): middle and half width, m. */
export const SPRAYED = { x: 1890, z: -290, rx: 720, rz: 330 };
/** Film that lies there. */
const SPRAY_FILM = 0.6;
/** How much of the spray reaches a place, 0..1. */
export const sprayAt = (spray, x, z) => { const a = (x - SPRAYED.x) / SPRAYED.rx, b = (z - SPRAYED.z) / SPRAYED.rz; return clamp01(1.6 * spray * (1 - a * a - b * b)); };

/** @param {{ film: number, cover: number, spray?: number }} water @returns {'asphalt'|'damp'|'wet'} surface under a wheel (js/physics/specs.js) */
export function surfaceOf({ film, cover, spray = 0 }, x, z, lat, lanes) {
  if (spray > 0 && film * cover < SPRAY_FILM) { const k = sprayAt(spray, x, z); if (k > 0) { film = Math.max(film, SPRAY_FILM); cover = Math.max(cover, k); } }
  if (!(film > 0.1)) return 'asphalt';
  if (cover >= 1 && (film <= 0.65 || film >= 0.95)) return film < 0.8 ? 'damp' : 'wet';
  const t = thirst(x, z, lat, lanes), here = film * waterAt(cover, t);
  return here < 0.1 ? 'asphalt' : here > 0.65 + 0.25 * t ? 'wet' : 'damp';
}
/** Road state of the whole road: records are kept for each (js/save.js). */
export const roadStateOf = ({ film, cover }) => (film * cover < 0.15 ? 'dry' : film < 0.8 ? 'damp' : 'wet');

const f = (x) => x.toFixed(4);
/** float roadWater(vec2 worldXZ, float lateral, float grain, float cover): share of the film at a place; uniform float uCover: cover of the whole road, uSpray: water.spray. */
export const waterGLSL = (lanes = 4) => /* glsl */`
  uniform float uCover, uSpray;
  float sprayAt(vec2 p) { vec2 q = (p - vec2(${f(SPRAYED.x)}, ${f(SPRAYED.z)})) / vec2(${f(SPRAYED.rx)}, ${f(SPRAYED.rz)}); return clamp(1.6 * uSpray * (1.0 - dot(q, q)), 0.0, 1.0); }
  float roadWater(vec2 p, float lat, float grain, float cover) {
    if (cover >= 1.0) return 1.0;
    float broad = sin(p.x * 0.21 + 1.7 * sin(p.y * 0.11)) * sin(p.y * 0.19 + 1.3 * sin(p.x * 0.13)), fine = sin(p.x * 0.71 + p.y * 0.37) * sin(p.y * 0.83 - p.x * 0.29);
    float side = (abs(fract((lat + ${f(lanes * LANE / 2)}) / ${f(LANE)}) - 0.5) * ${f(LANE)} - 0.78) / 0.34;
    float t = clamp(0.42 + 0.55 * broad + 0.22 * fine + 0.2 * exp(-side * side) + 0.3 * (grain - 0.5), 0.0, 1.0);
    return clamp((cover * ${f(1 + EDGE)} - t) / ${f(EDGE)}, 0.0, 1.0);
  }`;
export { SPRAY_FILM };
