// Starting grid of an online race: staggered spots on the road, in front of each other by GRID_PITCH.
// A circuit has the whole straight behind the line. A pass has little road behind it, so a long grid reaches past the line
// there; the clock starts at GO, not at the line. Spec: docs/superpowers/specs/2026-12-19-online-race-design.md.

/** m along the road from one spot to the next (on the other side). */
export const GRID_PITCH = 5.5;
/** m from the line to the first spot. */
export const GRID_FRONT = 8;
/** m behind and before the front of the grid that the traffic of a room leaves free until GO; s after it. */
export const GRID_FREE = Object.freeze({ back: 900, ahead: 260, after: 1.5 });
/** m of road kept behind the last car on a pass. */
const ROOM_BEHIND = 5;

/**
 * Spot `i` (0 = front) of a grid of `n` cars.
 * @param {object} track contract Track
 * @returns {{ pos: { x, y, z }, yaw: number }} as track.spawn
 */
export function gridSpot(track, i, n) {
  const pts = track.points, closed = track.closed !== false;
  const front = closed ? track.length - GRID_FRONT : Math.max(track.startDist - GRID_FRONT, ROOM_BEHIND + GRID_PITCH * (n - 1));
  const dist = front - GRID_PITCH * i;
  const p = pts[Math.max(0, Math.min(pts.length - 1, Math.round(dist / track.length * (closed ? pts.length : pts.length - 1))))];
  const side = (i % 2 ? -1 : 1) * p.width * 0.2;
  const x = p.x + p.nx * side, z = p.z + p.nz * side;
  return { pos: { x, y: track.heightAt(x, z), z }, yaw: Math.atan2(p.tx, p.tz) };
}
