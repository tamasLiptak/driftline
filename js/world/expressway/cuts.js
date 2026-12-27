// Where a road of the mountains is cut into the slope: a wall beside it, and the land that stands behind the wall (TrackDef routes[].cuts).
// shore.js shapes the land with it, coast.js keeps the forest away, passSites.js builds the walls. Pure functions, no three.js.
import { smooth } from '../noise.js';

/** m: strip behind the top of a wall that passSites.js covers itself, wider than a cell of the ground; how long a wall grows out of the slope. */
export const BERM = 22, GROW = 30;
/** crag: bare rock right at the road, no rail in front of it (passEdge.js). Of a kind: m from the rail to its foot, m it leans back per m of height. */
export const WALL = Object.freeze({ gallery: { foot: 0.6, lean: 0 }, grid: { foot: 1.3, lean: 0.62 }, rock: { foot: 1.5, lean: 0.3 }, crag: { foot: -0.42, lean: 0.24 } });

/** Height of the wall u m from the start of its road. */
export const highAt = (c, u) => c.high * smooth(0, GROW, u - c.from) * smooth(0, GROW, c.to - u);
/** m from the rail to the top of a wall so high. */
export const topOut = (c, high) => WALL[c.kind].foot + WALL[c.kind].lean * high;
/** The cut a place beside a road belongs to, or null. @param {object|null} road track.routeOf() */
export function cutOf(road, u, lateral) {
  for (const c of road?.def.cuts ?? []) if (lateral * c.side > 0 && u > c.from && u < c.to) return c;
  return null;
}
/** The land there. @param {number} h as it was @param {number} y height of the road @param {number} out m beyond the rail */
export function cutLand(c, u, out, h, y) {
  const high = highAt(c, u), k = smooth(0, 1.2, high), lip = topOut(c, high), edge = lip + BERM - 3;
  const back = Math.max(0, out - edge), top = Math.max(h, y - 1 + (high + 1) * (1 - smooth(8, 62, back)) + 0.05 * Math.min(back, 20) * k); if (out >= edge) return top;
  // Below the strip behind the wall the land rises to it, so that no wide triangle of the ground stands out anywhere.
  const low = Math.min(h, y - 0.9 + 0.12 * Math.max(0, out - 2)), t = smooth(lip + 7, edge, out); return h + (low + (top - low) * t - h) * k;
}
