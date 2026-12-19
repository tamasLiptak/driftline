// Online race, the parts that need no screen and no socket: who is racing, the order, the gaps and the start count.
// `race` is net.race (js/net/client.js): { go, slots: [id], done: Map(id -> { time, score }) } or null.
// Spec: docs/superpowers/specs/2026-12-19-online-race-design.md.

/** On the grid and not finished yet. */
export const isRacing = (race, id) => !!race && race.slots.includes(id) && !race.done.has(id);

/**
 * Race order: the finished by time, then the others by metres raced. Players who left without a finish are out.
 * @param {{ go, slots, done }} race
 * @param {Map<any, { raced?: number }>} players
 * @returns {Array<{ id, time: number|null, raced: number }>}
 */
export function standings(race, players) {
  const rows = [];
  for (const id of race.slots) {
    const done = race.done.get(id), p = players.get(id);
    if (done || p) rows.push({ id, time: done?.time ?? null, raced: p?.raced ?? 0 });
  }
  return rows.sort((a, b) => (a.time !== null && b.time !== null ? a.time - b.time
    : a.time !== null ? -1 : b.time !== null ? 1 : b.raced - a.raced));
}

/** Gap to the own car for the player list: "▲ 23 m" is ahead, "▼ 12 m" behind. */
export function gapText(raced, own) {
  const d = Math.round(raced - own);
  return `${d >= 0 ? '▲' : '▼'} ${Math.abs(d)} m`;
}

/** Text of the start count for the time to GO in ms (negative: since GO); '' shows nothing. */
export function countText(ms) {
  if (ms > 3000) return 'Get ready';
  if (ms > 0) return String(Math.ceil(ms / 1000));
  return ms > -1000 ? 'GO' : '';
}
