# Online rooms: contact, smoke and sound of the other cars

Date: 2026-12-19. Asked for by the user: collision between two players, and smoke and sounds of the other players.
Extends `2026-12-18-online-rooms-design.md`. `js/physics/*`, the server and the messages do not change.

## Where the other cars are: `js/net/bodies.js`

Until now a remote car was drawn 100 ms in the past. At 30 m/s that is 3 m: both players would see the other one behind
and never agree on a hit. Now every remote car is predicted to the present: newest snapshot moved on by its velocity and
acceleration (at most `PREDICT_MAX`), with a tracker that hides the corrections. The sender helps: it sends its position as it
will be when the message reaches the server (half the round trip, at most 100 ms). The view, name tag, tandem rule, smoke,
sound and contact all use this one pose.

## Contact: `js/game/contact.js`

- Runs after each fixed step, in rooms only. Two flat boxes (car length x width); a hit when they overlap and the cars are
  at about the same height.
- Each client moves only its own car, by its share of the impulse (mass, spin, a little friction and bounce). The other car
  gets its share as a short predicted push, so the same hit is not counted twice before its answer arrives.
- A car is solid only after it has been clear of the own car once. So nobody is thrown at the start, where all cars stand in
  one place, or after a respawn. A car without fresh data (400 ms) is not solid either.
- A touch does not end a drift. Sparks, sound and camera shake follow the strength of the hit.

Approaches not taken: the server decides (needs the physics on the server, adds a round trip to every touch); the hit player
reports the hit (two messages, easy to abuse).

## Smoke: `js/fx/fx.js`

The same emitters for every car, into the same particle pool, so no new draw call or shader. Others emit less, nothing beyond
110 m, and nothing when the pool runs full: the own smoke comes first. No skid marks of others.

## Sound: `js/audio/others.js`

Engine voice and tire squeal for the three nearest cars within 90 m: louder when close, panned left and right, duller with
distance, with a Doppler shift. Quieter and duller in the cockpit. A `contact` one-shot for hits.

## Limits

Two players never see exactly the same moment. With a slow connection a light touch may be felt by one side only.
