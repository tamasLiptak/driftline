// DRIFTLINE online rooms: where the room server is. Pure, so it can be tested.
// `npm start` serves the game and its own rooms. The GitHub Pages copy is files only and uses the Cloudflare
// Worker (cloudflare/worker.mjs), one Durable Object per room, so the room has to be in the address.
import { NET_PATH } from './protocol.js';

/** Address of the deployed Worker. '' = none: Online then works only with `npm start`. */
export const ROOM_SERVER = 'wss://driftline-rooms.t-liptak.workers.dev';

/**
 * WebSocket address for a room.
 * @param {{ protocol: string, host: string, hostname: string }} loc the page's location
 * @param {string|null} code the room to join, null to make one
 * @returns {string|null} null when this copy of the game has no room server
 */
export function roomUrl(loc, code, server = ROOM_SERVER) {
  let base = `${loc.protocol === 'https:' ? 'wss' : 'ws'}://${loc.host}`;
  if (loc.hostname.endsWith('.github.io')) {
    if (!server) return null;
    base = server;
  }
  return `${base}${NET_PATH}?${code ? `room=${encodeURIComponent(code)}` : 'create=1'}`;
}
