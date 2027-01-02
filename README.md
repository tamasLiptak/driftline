# DRIFTLINE

A 3D drift racing game for the browser. Race the clock: drifting charges a boost that you can
fire in the same drift. A wall hit or a spin loses the points of the drift, not the boost. All shapes are
generated in code and there is no build step. The only asset files are CC0 photo textures in `textures/`, recorded sounds in `audio/`, the UI fonts in
`fonts/` and the driver's gloves and sleeves in `models/`, which our own scripts in `dev/hands/` compute.

**Status:** phase 3. Four cars (the light four-cylinder Kaido 86, the wide Brawler V8, the boxy straight-six coupe Raijin GT and the wide twin-turbo coupe Valkor), each with its own cabin and an engine under the bonnet, one long mountain pass (two older circuits are archived), a cockpit view with hand-over-hand steering, and a full
menu: title screen, track choice, car turntable, garage, pause and result. In the garage (G or pad Y on the car
screen) each car gets its own saved build: 13 paints in gloss, matte or pearl, livery on/off, five wheel designs in three finishes, carbon parts,
body parts (wing, front lip or splitter, bonnet, exhaust; three per car, look only) and light
performance parts (turbo, cold-air intake, coilovers, grip or drift tires); the bonnet opens on the engine page and shows them. While
driving, the brakes glow, dust and rain settle on the paint, and on High and Ultra the mirrors show what is behind. Best times are saved per track, mode and
class: stock builds and tuned builds keep separate records. The record run comes back as a see-through ghost car
that drives along; the message band shows the gap to it at every checkpoint (Settings: Ghost on/off).
Every track has 3-6 drift zones (pink gates on the road, pink on the map): each pass gets a grade S, A, B or C
from the drift points and how much of the zone was driven sideways; a wall hit caps it at C. The result screen
lists every zone and keeps the best grade per zone.

**Online (same Wi-Fi):** start the game with `npm start` on one computer. Online → nickname → track → Create room gives a
5-letter code and a link; friends on the same Wi-Fi open the link (or the address `npm start` prints) and join. Everyone
drifts freely on the track: zone grades and tandem points (drifting close behind a drifting car) add up on a shared
scoreboard (Tab or the pad's View button). The other cars are solid (except while they stand in yours, as at the start), they smoke,
and you hear the nearest three.

**Online race:** the player who created the room presses Esc and picks Start race. Everyone lines up on the grid and starts at the same
moment after 3, 2, 1. The player list shows the race order and the gaps; a table shows times and drift points at the end. The race
ends when all are in, 60 seconds after the winner, or with End race. Then free driving goes on.

**Online (internet):** open the GitHub Pages version, Online → Create room, and send the link to friends anywhere. The rooms run
on Cloudflare (`cloudflare/worker.mjs`, `wrangler.jsonc`); every push to `main` deploys them too and closes the open rooms. The
address is `ROOM_SERVER` in `js/net/server.js`.
**Graphics:** Settings has a Graphics tier Low / Medium / High / Ultra (default Medium) and Motion blur on/off. Medium and up: motion blur of the
world and the wheels, sun glare, dense lit tire smoke, the surroundings mirrored in the paint. High adds contact shadows, real reflections on wet
roads, light in the air (sun shafts, headlight beams, lamp glow) and moving shadows in the headlights; Ultra adds more of everything for strong cards.
One baked sun shadow covers the whole mountain on every tier.

## Tracks

| Track | Kind | Length | Mood |
|---|---|---|---|
| Kurogane Pass | narrow mountain pass, one downhill run, 8 hairpins; cedar, blossom, bamboo, cherry and village sections, shrine, waterfall, tea house | 4.9 km | dusk, headlights on |
| Hagane Harbor | container port, a flat loop of 3 laps with wide concrete and two hairpins | 2.8 km | night, headlights on |
| Akagane Expressway | city expressway with traffic, an endless ring: tunnels, a great bridge over the bay, a dense city, four fuel stations; chain drifts and close passes, a hard crash ends the chain | 10 km | dusk, headlights on |

Two circuits, Redline Circuit and Proving Ground, are archived: `ARCHIVED_TRACKS` in `js/track/trackDefs.js`. The game does not load them; the
tests and the `dev/` pages still do. Move one back into `TRACK_DEFS` to bring it back.

On Akagane Expressway the chosen time and weather are where a run begins, also after a restart: from there the day goes by, 29 minutes from morning to morning (track screen, Clock: Runs on or Stands still; in a room it always runs on). Two to three times a lap something is on the road: roadworks, a broken-down car, an accident, each time at another of several hundred places; boards beside the road tell of it. Cones and boards fly off and cost nothing, the lorries stand like walls; now and then the weather does something special: a bank of fog lies over bay and bridge in the morning, the sea breaks at the piers of the bridge in a storm and throws spray over the road, lightning takes the power from a quarter of the city (`DRIFTLINE.special('fog')`, `'waves'`, `'blackout'` shows it now); none of it in rooms (`DRIFTLINE.works.make(DRIFTLINE.works.spots[40], { kind: 'accident', side: 1 })` builds one). The weather goes on
with it: always to a neighbouring state, fair by day, storms rather at night. The road gets wet and dries in patches (dark = less grip), tunnels stay dry.
The Mood column is each track's default. On the track screen, Time (morning, noon, afternoon, dusk, night) and
Weather (clear, cloudy, drizzle, heavy rain, storm) can be picked per track and are saved. Drizzle makes the road
damp (and can bring a rainbow by day), heavy rain and storm make it wet with puddles: less grip, so records and ghosts are kept per road state.
Storms bring lightning and thunder. On High and Ultra, wet roads get real reflections; Medium and Low fake the shine.
An online room begins with the time and weather its creator picked; on Akagane Expressway the day goes on from there, the same for everyone. So are its traffic, roadworks, accidents and lightning; the creator chooses how much traffic there is (none, low, medium, high), and without traffic there are no road events either.

## Run

```
npm start
```

Open http://localhost:5174. No `npm install` needed, Three.js is included in `vendor/`.

## Controls

| Action | Keyboard | Gamepad |
|---|---|---|
| Throttle | W / ↑ | RT |
| Brake, reverse | S / ↓ | LT |
| Steer | A D / ← → | left stick |
| Handbrake | Space | A |
| Switch car at a pump (Akagane Expressway) | Enter, then A and D | D-pad down, then D-pad and A |
| Boost | Shift / F | X |
| Shift up / down (manual) | E / Q | RB / LB |
| Camera (chase, drift, far, bonnet, cockpit) | V | D-pad up |
| Look around (every camera but bonnet), swings back by itself | move the mouse | right stick |
| Look back (hold) | C | press the right stick |
| Flash the headlights (hold or tap) | H | D-pad down (not at a pump) |
| Turn signal left / right, off by itself after the bend | J / L | LB / RB (automatic gearbox only) |
| Hazard lights | K | LB and RB together (automatic gearbox only) |
| Radio on / off (Kurogane FM 88.6; from the cockpit through the speakers of the car) | R | D-pad left |
| Radio: next song (turns it on too) | N | D-pad right |
| Reset to last checkpoint | Backspace | B |
| Restart | T | Y |
| Pause | Esc / P | Start |
| Menus: move, select, back | arrows, Enter, Esc | D-pad or stick, A, B |

## Layout

| Path | What |
|---|---|
| `js/physics/`, `js/track/`, `js/game/` | Simulation in pure JS, testable in Node |
| `js/car/`, `js/world/`, `js/fx/` | Three.js view |
| `js/input.js`, `js/audio/`, `js/ui/` | Input, sound, HUD and menus |
| `js/menu/` | Car turntable and the title-screen background drive |
| `js/car/build.js` | Garage builds: paints, wheels, parts, repair of saved data |
| `js/save.js` | Saved settings and best times |
| `js/main.js` | Wires everything together |
| `CONTRACT.md` | Interfaces between the modules |
| `docs/superpowers/` | Design and plans |
| `tests/` | `npm test`, or `npm run check` for failures and a count only (`npm run check -- cabin look`: matching files) |
| `dev/` | Preview pages (`view.html` car and cockpit, `track.html?track=<id>` tracks, `ui.html` menus); `node dev/balance.mjs` compares grip laps with drift laps on every track; `node dev/photos.mjs [car] [--label=after --before=now]` takes the same six pictures of a car by day and at dusk and compares two rounds; `npm run play` starts every car on every graphics tier and reports errors and empty pictures (both need the dev server and Chrome) |

## Debugging

```js
DRIFTLINE.start({ trackId: 'kurogane-pass', carId: 'brawlerV8', mode: 'sim' });
DRIFTLINE.hold();                              // stop the live loop
DRIFTLINE.sim(3, { throttle: 1 });             // simulate 3 s at once
DRIFTLINE.sim(60, await DRIFTLINE.autopilot()); // let the autopilot drive
DRIFTLINE.camera('cockpit', 100);
DRIFTLINE.info();
DRIFTLINE.parts({ turbo: true, intake: 'cold-air' }); // hear the engine parts without changing the build
DRIFTLINE.build('kaido86', { turbo: true, tires: 'drift' }); // change a garage build (saved)
DRIFTLINE.ghost();                             // loaded ghost, whether it is drawn, next split
DRIFTLINE.start({ trackId: 'kurogane-pass', time: 'night', weather: 'storm' }); // saved for that track
DRIFTLINE.weather();                           // time, weather, road state, rain on, puddle count
```

## Credits

Fonts: Barlow and Barlow Condensed by The Barlow Project Authors, SIL Open Font License 1.1, see
[`fonts/LICENSE-barlow.txt`](fonts/LICENSE-barlow.txt) and [`fonts/LICENSE-barlow-condensed.txt`](fonts/LICENSE-barlow-condensed.txt).

Sound: Recordings from OpenGameArt and Freesound under CC0, CC-BY 3.0 and CC-BY 4.0 (engine loops at four speeds for every car, tire squeals and chirps, nitro ignition and hisses, handbrake, shifter,
thud, fire roar, rain, thunder, puddle splashes, waterfall, creek, birds, fireworks), see [`audio/CREDITS.md`](audio/CREDITS.md). Every other sound is synthesized in code. The music was composed for DRIFTLINE by its author.
