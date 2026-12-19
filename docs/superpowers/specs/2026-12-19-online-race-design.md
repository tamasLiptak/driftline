# Online race

Date: 2026-12-19. Approved by the user ("Ja, Rennen bauen"). Builds on `2026-12-18-online-rooms-design.md` and
`2026-12-19-online-contact-design.md`.

## What the players see

- The host (who made the room; if they leave, the next one) presses Esc and picks **Start race**.
- Everyone driving in the room is put on a staggered grid. 3, 2, 1, GO at the same moment for all. Cars cannot move before GO.
- Circuit: the track's laps. Pass: one run. The clock starts at GO.
- While racing: own place ("2/4"), the player list in race order with the gap to the own car in metres.
- After the finish: a table with place, time and drift points of this race. It fills up as the others arrive.
- The race ends when everyone has finished, 60 s after the winner, or when the host picks **End race**. Who has not finished is
  listed without a time, by distance. Then the room is a free session again, and the host can start the next race.
- Grid order: the order in the room for the first race, then the last result reversed.

## Rules

- Who loads, joins or comes back during a race drives freely. Racers and free drivers pass through each other.
- Restart (T) during a race is a reset to the last checkpoint (before the first one: the own grid spot).
- A pause does not stop the race. A grid call closes the pause menu when the window has the focus.

## Messages

- Client: `race { on }` (host only: 1 start, 0 end), `finish { time, score }`; `state` carries `p`, metres raced (0 without a race).
- Server: `grid { go, slots }` (server time of GO, player ids in grid order), `result { id, time, score }`,
  `over { results: [{ id, name, time | null, score }] }` in final order.
- The server owns the start time, the order and the end. A finish time is accepted when it fits the server's clock
  (at most 5 s less, not more); otherwise the server's own time counts. This stops accidents, not a determined cheater.
- Server logic stays without timers: the end is checked with every message (each client pings every 2 s).

## Code

`server/rooms.mjs` (rules), `js/net/protocol.js`, `js/net/client.js` (`race`), `js/game/grid.js` (grid spots),
`js/game/race.js` (`launch()`, `raced`), `js/game/roomRace.js` (phases, place, gaps; pure), `js/ui/raceHud.js` (count, table),
`js/main.js` (session block).
