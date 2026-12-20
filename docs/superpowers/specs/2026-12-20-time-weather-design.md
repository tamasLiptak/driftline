# Time of day and weather

Status: approved 2026-12-20, built on branch time-weather (plan docs/superpowers/plans/2026-12-20-time-weather.md). The user allowed any download that helps ("kannst alles downloaden was dir dabei hilft").

## Intent

Before a run the player picks the time of day and the weather. Rain is not only a look: a damp or wet road
has less grip, and heavy rain leaves puddles at fixed spots where the car slides more. The aim is more
variety and mood on the three existing tracks (solo, ghost runs, online rooms, drift videos) while the
approved driving feel on a dry road stays exactly as it is.

## Decided with the user

- Time of day can be chosen. Several kinds of rain and storm.
- Rain changes grip ("Mit Grip").
- Puddles at fixed spots ("Mit Pfützen").
- Wet road look: a cheap trick (gloss, light streaks) on Low and Medium graphics, real screen-space
  reflections on High.

## Goals

1. Two new rows on the track screen: **Time** and **Weather**, saved per track.
   - Time: Morning, Noon, Afternoon, Dusk, Night. Default: the track's mood today (Redline Circuit
     Afternoon, Kurogane Pass Dusk, Proving Ground Noon), so nothing changes for a player who never
     touches the rows.
   - Weather: Clear, Cloudy, Drizzle, Heavy rain, Storm. Default: Clear.
2. Road state follows the weather, never the time:

   | Weather | Road | Grip (arcade / sim, share of dry asphalt) | Puddles |
   |---|---|---|---|
   | Clear, Cloudy | dry | 1 / 1 (today) | no |
   | Drizzle | damp | about 0.88 / 0.80 | no |
   | Heavy rain | wet | 0.75 / 0.62 (the existing `wet` surface) | yes |
   | Storm | wet | 0.75 / 0.62 | yes, same spots |

   Puddle grip about 0.60 / 0.50 with a little more drag. Final numbers come from the balance runs.
3. Puddles sit at fixed spots per track: found from the track data (low points and flat stretches of the
   centreline), 4 to 8 per track, 3 to 8 m across, the same every run and for every player, so they can be
   learnt.
4. Drift plus boost beats grip driving by more than 0.5 s in every road state, arcade, every track
   (`node dev/balance.mjs`, extended with the road state).
5. Separate records per road state: dry, damp, wet. Today's records count as dry and keep working. The
   ghost comes only from a run on the same road state (and class, as today).
6. Online: the room creator picks time and weather when creating the room. Every player in the room drives
   on the same road state and sees the same time and weather.
7. Night is drivable: headlights light the road far enough to drift, the track edges stay readable.
8. Storm: dark low clouds, wind that slants the rain, lightning that lights the sky every 8 to 20 s,
   thunder 0.5 to 3 s later.

## Non-goals

- No running day-night cycle and no weather change during a run: the world is built once with the chosen
  time and weather, as today.
- Time of day never changes grip.
- No drying line, no grip that changes over time, no aquaplaning beyond the puddle surface.
- No snow, no fog as a weather, no new tracks.
- No change to drift scoring or zone grade thresholds.

## Anti-goals (a failure even if it works)

- Rain that makes drifting impossible, or grip driving faster than drifting.
- Puddles at random spots, or puddles that differ between players in a room.
- A dry run that drives differently from today.
- Low or Medium graphics breaking the frame budget in the worst case (storm at night).
- A night so dark the track cannot be read.

## Constraints

- `js/physics/*` code stays as it is. The grip change goes through what exists: the step already asks
  `track.surfaceAt(x, z)` and looks the answer up in `SURFACES`. New entries `damp` and `puddle` in
  `SURFACES` (`js/physics/specs.js`) are the only physics change; the user approved it with "Mit Grip".
- Everything visual generated in code. Plain ES modules, no build step, three.js r170 vendored.
- Recordings only CC0 or CC-BY, each listed in `audio/CREDITS.md`, each with a synthesized fallback. Downloads
  are allowed for this feature; each one is still named to the user with its source and size.
- Performance: Low and Medium keep the budget, median and p95 at most 7 ms per frame at 1920x1080 on the
  RTX 4060, measured in the worst case (storm at night, Kurogane Pass, chase and cockpit).
- Ghost and remote cars, room server (Cloudflare worker shares `js/net/protocol.js`), save repair of old
  data: all keep working. `CONTRACT.md` updated.

## Approaches considered (for the wet look)

- **A. Gloss with a trick.** Darker, smoother asphalt reflecting the sky through the environment map,
  stretched light streaks under lamps and car lights, near-mirror puddle patches, rain as one draw call
  around the camera, spray from the existing smoke system, lightning as a short sky and ambient flash.
  Cheap; other cars do not really reflect, only lights do.
- **B. Screen-space reflections.** Cars, trees and lamps really reflect in the road and the puddles,
  computed from the finished image. About 1.5 to 3 ms more, artefacts at the screen edges.
- **C. Render the scene twice (planar mirror).** Perfect, but nearly doubles the frame time. Dropped.

**Picked by the user:** A on Low and Medium, B on High. High gets A's streaks as well where B finds no
hit (screen edges).

For time of day there is one sensible way: more mood presets in `js/world/moods.js`, chosen at load.

## How it is built (decided parts)

- **Moods** (`js/world/moods.js`): add `morning` and `night`; `day` stays and is shown as Noon. Weather is a
  second layer applied on top of a mood (cloud cover and colour, darker light, nearer fog, wetter grade),
  so 5 times x 5 weathers need 7 tables, not 25.
- **Road state** (`js/track/buildTrack.js`): `buildTrack` gets the road state. `surfaceAt` returns `damp`
  or `wet` on paved road, `puddle` inside a puddle when wet. The Proving Ground's wet bend stays `wet` in
  every weather. Curbs read as wet when the road is wet.
- **Records and ghosts** (`js/save.js`): the key gains the road state; dry uses today's key.
- **Online** (`js/net/protocol.js`, client, server, worker): `create` and `welcome` carry `time` and
  `weather`; cleaned like the track id; old clients default to today's look.
- **Night**: car headlights already exist as spot lights; street lamps on the pass already exist
  (`mood.lamps`); the circuit and the proving ground get lit edge markers. Sky: stars and a moon.
- **Rain**: streaks in one instanced draw call around the camera, slanted by the storm wind; wet spray
  behind the tires (kind exists in `js/fx/smoke.js`); drops on the windscreen in the cockpit.
- **Wet High tier**: an SSR pass in `js/fx/post.js`, applied only where the road is wet, reusing the depth and
  normals the GTAO pass already needs where it can. The builder may vendor three's r170 `SSRPass.js` and its
  shaders as a base (allowed download, same release as `vendor/`) or write a smaller own pass, whichever
  keeps the High target.
- **Sound**: rain loop scaled by weather, thunder, tire hiss on a wet road, puddle splash.

## Calls made without the user (check these)

- The time and weather lists and their defaults above.
- Drizzle is damp, Heavy rain and Storm are equally wet; Storm adds look and sound only.
- Puddles only in Heavy rain and Storm, same spots in both.
- Records split by road state (3 lists), not by weather (5 lists).
- Room creator picks at creation; no change while the room is open.
- High tier frame target: at most 9 ms median at 1080p in the worst case (the 7 ms budget is for Medium).
- The user answered the design with the download permission, taken as the yes to this design.

## Left to the builder

- Exact puddle spots per track (from the data, then checked by driving), sizes and look.
- Exact damp and puddle grip numbers, within the balance rule.
- Look values of morning, night and the weather layer; photo rounds before and after.
- Rain streak count per graphics tier, lightning timing within the range.
- Where the Time and Weather rows sit on the track screen, and how the track card shows them.
- Proof: unit tests (surface lookup, save keys, protocol cleaning, mood tables), balance runs per road
  state, frame time per tier in the worst case, a two-browser room test, before and after photos.
