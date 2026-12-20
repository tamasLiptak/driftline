# Body parts in the garage

Status: approved 2026-12-20 and built.

## Why

The garage changes paint, livery, wheels and performance parts, but never the shape of a car. Body parts make a car
look like the player's own, also for a friend in an online room.

## Goals

- Four new choices per car: wing, front, bonnet, exhaust. Three variants each; the first is the car as it is today.
- The turntable shows a change at once, and the camera goes to the part.
- Ghosts and remote cars wear the parts.

## Not in this step

- No effect on driving, stats or record class. `js/physics/*` stays as it is.
- No effect on the engine sound.
- No painted or carbon parts with their own colour, no wide-body kits, no bumpers with other openings
  (openings are cut into the skin, see `DESIGNS[id].cuts`).

## Parts

| | Kaido 86 | Brawler V8 | Raijin GT |
|---|---|---|---|
| Wing | Stock (duck tail), Clean, Race wing | Stock (race wing), Clean, Duck tail | Stock (GT wing), Clean, Race wing |
| Front | Stock (small lip), Deep lip, Splitter | Stock (splitter), Street lip, Deep lip | Stock (small lip), Deep lip, Splitter |
| Bonnet | Stock (smooth), Vented, Scoop | Stock (scoop and vents), Smooth, Vented | Stock (vents), Smooth, Scoop |
| Exhaust | Stock (one pipe), Twin, Big bore | Stock (two pipes), Quad, Centre pair | Stock (one big pipe), Twin, Quad |

Exhaust flames come out of the pipes that are fitted. No part may cover lamps, plate or the view from the cockpit.

## Approaches

1. **Rebuild the car and swap the geometry into the existing meshes (chosen).** Building a whole car takes 50 to 66 ms
   (measured 2026-12-20), and it happens only on a part change in the garage. No extra draw calls while driving.
2. Build every variant once and show or hide it. Instant change, but more draw calls and memory for every car on screen.
3. One mesh per part. Cheaper rebuild, but about eight more draw calls per car; the Brawler's cockpit is already close
   to the 7 ms budget.

## How

- `js/car/build.js`: new keys `wing`, `front`, `bonnet`, `exhaust`. Allowed values depend on the car. An old save, an old
  ghost or an invalid value gives `stock`. The keys are not in `PERFORMANCE_KEYS`.
- `js/car/model.js`: the parts move out of `BUILD[id]` into shared functions per slot; `buildModel` takes the parts.
  `model.setParts(parts)` swaps geometry in place, disposes the old one and returns the new exhaust tips.
  A part change compiles no shader.
- `js/car/flames.js`: takes new tips without a new light.
- `carView`, `ghostView`, `remote.js`: apply the parts in `setLook`; the look key of remote cars includes them.
- `js/ui/menu.js`: fourth garage tab "Body" with four rows. `js/menu/showroom.js`: camera views for nose, bonnet and tail;
  the wing and the exhaust share the tail view.
- The online protocol needs no new message: it already sends the cleaned build. The room server uses the same
  `build.js`, so the push updates both.

## Proof

- Tests: cleaning per car, old saves and ghosts, part change leaves meshes and materials in place, tips match the
  pipes, `stock` gives exactly today's geometry, look key, garage tab.
- Photo round for every variant, by day and at dusk; stock cars must show 0.00 % change.
- Frame time in the game: no variant may cost more than its stock car beyond measurement noise; median and p95 at most 7 ms.
- Two browsers in one local room see each other's parts.

## Order

1. Build data and tests. 2. Parts of the three cars. 3. Swap in place, flames, ghost, remote car.
4. Garage tab and camera. 5. Photos, frame time, room test, docs.
