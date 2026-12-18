# Online rooms: free drift session (stage 2, mode B)

Date: 2026-12-18. Status: approved by the user in chat ("Ja, B starten").

## Intent

Friends drive at the same time on the same track and see each other. The first online mode is a free drift session:
everyone drives freely, drift zone grades count per player, and drifting close behind another drifting car earns
tandem points. A shared race with a countdown and positions (mode A) comes later.

## Decisions (approved)

- **Rooms:**
  - An "Online" tile on the title screen. There the player picks a nickname and a track, then creates a room, or joins one with a 5-letter code.
  - Creating a room gives a link with that code. Opening the link puts you straight into the room.
  - Up to 8 players.
- **Driving:**
  - Every car sends its state about 20 times a second. Other cars show slightly delayed and smooth (interpolated about 100 ms behind).
  - They show their real paint and wheels, with a name tag above the roof.
  - There are no collisions between players.
- **Scoring:**
  - Zone grades of every player are visible to all.
  - Tandem: driving within 10 m behind a car that is itself drifting, while drifting yourself, earns bonus points.
  - A session scoreboard shows everyone's points.
- **Server:**
  - For now, the local dev server (`npm start`) also relays rooms. Players on the same Wi-Fi join with `http://<host-ip>:5174`.
  - Cloudflare (Workers + Durable Objects) follows later. Hosting is a thin adapter around the same room logic.
- **Safety:**
  - Nicknames are limited to 16 characters. There is no login and nothing is stored.
  - A room disappears when its last player leaves.
  - Opening the dev server to the LAN must not expose anything but the game: dot-folders (`.git`, `.claude`) are refused.

## Design

### Protocol (JSON text over one WebSocket, path `/net`)

The protocol lives in `js/net/protocol.js` (ES module), shared by client and server.

**Client → server:**
- `{ t: 'create', name, car, look, track }`: makes a room. The creator is its host and the host picks the track.
- `{ t: 'join', code, name, car, look }`
- `{ t: 'state', f: number[], d: 0|1, s: number }`, about 20 Hz:
  - `f` is a packed car frame (`packFrame`, numbers rounded to 3 decimals, wheel slots dropped if a compact form is used)
  - `d` = drifting
  - `s` = session score
- `{ t: 'zone', zone: name, grade, points }`, when a zone is left with a grade.
- `{ t: 'car', car, look }`: a car or look change while in the room.
- `{ t: 'ping', c: clientTime }`

**Server → client:**
- `{ t: 'welcome', id, code, track, host, players: [{ id, name, car, look, score }] }`
- `{ t: 'joined', player }`, `{ t: 'left', id }`, `{ t: 'host', id }` (a new host when the old one left)
- `{ t: 'state', id, f, d, s, ts }`, relayed with the server time `ts` (ms)
- `{ t: 'zone', id, zone, grade, points }`, `{ t: 'car', id, car, look }`
- `{ t: 'pong', c, ts }`
- `{ t: 'error', code: 'full' | 'no-room' | 'bad-name' | 'bad-message' }`

**Server rules:**
- Codes are 5 letters from an unambiguous alphabet.
- Names are trimmed, 1–16 characters, control characters stripped.
- The server validates every message: unknown or oversized messages (> 2 KB) are dropped. A client that floods (> 60 msgs/s) is disconnected.
- No state is kept after a room is empty.

### Client

- `js/net/client.js`: connect, send and receive, reconnect once.
  - The clock offset comes from ping/pong.
  - One snapshot buffer per remote player: `frameAt(id, now)` interpolates with `lerpFrame` about 100 ms behind (with short extrapolation and clamping).
- `js/net/remote.js`: one car view per remote player, built by the ghost-view technique but opaque. Real paint, no lights (the light count never changes), no shadows cast, no flames. A DOM name tag is projected above the roof.
- `js/game/tandem.js` (pure): a tandem bonus while own drift is active and a remote car that is drifting lies 2–10 m ahead along the track and near laterally. Bonus = a share of own drift points.

### Game

- **Session mode** in `main.js`:
  - Same run state as a race.
  - A circuit never finishes (laps go on).
  - A pass restarts at the start a moment after the finish.
  - Zone grades go to the room. The session score = zone points + tandem points.
- **UI:**
  - The Online screen: nickname, track, Create, Join with code, the link with a copy button.
  - In the session: a small player list at the right edge (name, score, last grade), and the full scoreboard on Tab or the gamepad's View button. Leave via pause → "Leave room".

## Budget

8 remote cars at ~27 draw calls each. Frame time stays within 7 ms median/p95 on Medium. Measure it, and lower the remote car detail if needed.

## Out of scope (now)

Mode A (a shared race), collisions, Cloudflare deployment, chat, accounts, anti-cheat.
