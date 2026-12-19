# Online rooms over the internet: Cloudflare

Date: 2026-12-19. Builds on `2026-12-18-online-rooms-design.md`; the session itself does not change.

## Intent

Friends play from anywhere, without the host's computer or Wi-Fi. The game stays on GitHub Pages; only the rooms run on
Cloudflare, on the Free plan.

## Design

- `cloudflare/worker.mjs`: a Worker at `/net` and one Durable Object (`Room`) per room, named by the room code.
  - `?create=1` makes a room under a free random code; `?room=CODE` goes to that room. Then the protocol is unchanged.
  - The object wraps `server/rooms.mjs` with `{ code }`. It keeps everything in memory and stores nothing.
- `js/net/server.js`: `ROOM_SERVER` is the Worker's address. GitHub Pages uses it; `npm start` keeps its own rooms.
- Deployment: Workers Builds deploys from the GitHub repository with `wrangler.jsonc`. No local install.

## Limits

- Only pages in `ALLOWED_ORIGINS` may connect. This stops other websites, not a hand-written client.
- 30 new connections per address and minute; 12 sockets per room; the message limits of the room logic.
- A socket closes after 90 s of silence, or after 15 min with nothing but pings (a forgotten tab).
- Free plan, per day: 100,000 requests (20 incoming messages count as one, so about 27 player-hours) and 13,000 GB-s
  (about 28 room-hours). Above that, rooms fail until 00:00 UTC; nothing is charged.
- A new deployment drops the open rooms.
