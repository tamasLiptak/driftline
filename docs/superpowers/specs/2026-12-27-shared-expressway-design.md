# Akagane Expressway in online rooms

Date: 2026-12-27. Builds on `2026-12-18-online-rooms-design.md`, `2026-12-25-akagane-expressway-design.md` and `2026-12-25-living-expressway-design.md`.

## Intent

In a room everyone gets what a player gets alone on the expressway, and everyone sees the same. Playing alone stays as it is.

## Approach

- **Day, weather, fog, sea, the other carriageway:** drawn from the seed of the room and moved by the server's clock. `welcome` carries
  `seed` and `born`; every client works the rest out in fixed steps (`js/world/expressway/day.js`). Nothing is sent while driving.
- **Traffic:** every vehicle belongs to one player, who moves it with the simulation of `js/game/traffic.js`; the others get it in the
  `state` messages that are sent anyway, so the number of messages (the limit of the free Cloudflare plan) stays the same. Who hits a vehicle
  takes it over. Vehicles of a player who leaves or pauses go to the next one near by. Players far apart send none.
- **Road events and strikes of lightning:** built from a seed by the player who comes near first, announced to the others and repeated for late ones.

Turned down: one seed for the traffic (it reacts to the players, small differences grow), one player simulating all (up to eight places
at once, a gap when that player leaves), the server simulating (it would need the whole track).

## Decisions

- A race in a room runs with traffic; the grid is kept free.
- The host can make a room without traffic; the usual is with.
- The player list counts the sum of the banked chains. Chains of a room are no records.
- Cars are changed at the pumps, not during a race.
- Knocked over cones fall for everyone, but may lie in slightly different places.
- An old open page keeps working in a room: it drops the new fields and sees the still world it knows.

## Tolerances

At 100 ms one way: vehicles in their lane 1 m, sliding ones 2 m, the clock 1 s of play, the same weather and events.

## Stages

1. Clock: day, weather, fog, sea, other carriageway. Built 2026-12-27.
2. Traffic, hits, chain, switch of the host. Built 2026-12-27. Measured with simulated players: 95 % of the vehicles within 0.2 m at 100 ms
   there and back and 0.45 m at 200 ms, a hit is seen by the others less than 0.25 s later and ends within 0.3 m; up to 12 vehicles in a state message,
   no more messages than before.
3. Road events, lightning, fireworks, pumps. Built 2026-12-27. Things and cars that are knocked over end within 0.1 m and 0.3 m
   of each other; ships and the train go by the clock too. The car can be changed at a pump, not during a race.
4. Race with traffic, long test, review. Built 2026-12-27. The road is free from 900 m behind to 260 m before the grid until 1.5 s after GO.
   Ten simulated minutes with a full room, three times: players who have settled share 98 to 100 % of the vehicles, no road event is missing,
   the longest vehicle rows take 650 bytes. Who comes in waits up to 1 s for the others before the road is filled, so no two vehicles stand in one place.
