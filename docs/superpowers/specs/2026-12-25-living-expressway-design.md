# Akagane Expressway: living day, weather and road events

Decided with the user on 2026-12-25. Builds on `2026-12-25-akagane-expressway-design.md`. Status: all five stages built (events only on the player's carriageway; the storm waves sound like those of the harbour).

## Goal (the user's words, in short)

Time of day and weather change while driving: it may be afternoon, slowly turn to night and start to drizzle, and by early morning a storm
may come. Random roadworks, broken-down cars and other weather events. Everything amazingly good.

## Decisions

| Question | Answer |
|---|---|
| Length of a day | 29 minutes (24 until 2026-12-31, the user wanted 5 more) |
| Weather | random but logical: always through the neighbouring state, storms rather at night until early morning, then it clears up |
| Events | roadworks, broken-down cars, accident with blue lights, fog bank over the bay, storm waves at the bridge, lightning with a blackout |
| Hitting roadworks | cones and beacons fly and cost nothing; only a hard hit on a barrier truck or machine loses the chain |
| Grip | the road gets wet and dries slowly; tunnels stay dry; `js/physics/*` is not touched |
| Start | the menu picks time and weather as today, from there it runs on; a switch holds the time |
| How often | 2 to 3 road events per lap |
| Where | very many possible places all around the ring, picked at random |
| Warning | only signs on the road: light boards above it, flashing arrows. Nothing on the HUD |

Only on the expressway. Kurogane Pass, Hagane Harbor and online rooms keep the fixed time and weather of the menu.

## Day

- One clock in game hours. Shares of the 29 minutes: afternoon 6, dusk 5, night 8.5, morning 6, noon 3.5.
- The five approved looks of `moods.js` (through `seaAir`) stay as fixed points: at its hour each looks as it does today. Between them all
  values are blended (colours in linear light), with extra points for blue hour and dawn where a plain blend would look grey.
- The sun gets one path of its own for this track that sets where it sets today. Sun and moon never jump: one fades out below the horizon before
  the other fades in.
- Lamps, windows, neon, headlights and tunnel light come on one after another, not all at once. Today many parts are only built when it is dark
  (`lit`); they are always built and dimmed by a value.
- The still sun shadow and the mirrored sky are drawn anew in small steps spread over many frames, and blended, so nothing jumps or stutters.
  Measured: the mirrored sky takes about 3 ms at once; the still shadow draws about 490 pieces and must be split.

## Weather

- States clear, cloudy, drizzle, rain, storm; each lasts about 1 to 3 minutes, a change takes 55 to 95 s and comes over the sky as a front (shortened 2026-12-26: the user saw no rain in a whole night). A dry spell in the evening or at night ends in rain after some minutes at the latest. The chances depend on the hour.
- Fewer rains (user, 2026-12-31): after a rain it stays dry for at least 8 to 15 minutes, and after 7 minutes of rain it only eases off. About 1.2 rains a day instead of 1.9, rain in 28 % of the time instead of 53 %, a storm in about every third day. The first rain of a run comes as early as before.
- Order of a change: clouds and wind first, then rain, then the wet road; when it clears up the road dries last, in patches, the wheel tracks first.
- Grip: the physics knows dry, damp, wet and puddle. Where the road is already wet grows in patches (the same pattern the picture shows), so the
  grip changes slowly under four wheels without a new value in the physics.
- Rain, puddles, streaks, lightning, fireworks, rainbow, boats and birds come and go with it. Sound follows.

## Special weather

- Fog bank: early in the morning after a clear or wet night. Lies over bridge and coast, the pylons stand out of it, gone with the sun.
- Storm waves: only in a storm. Big waves break at the piers, spray blows over the road in gusts and wets it.
- Blackout: now and then a strike into the city. A quarter goes dark, only cars and emergency lamps shine, then block after block comes back.

## Road events

- Places: a grid of 10 m around the whole ring. Left out: the fuel stations with their ramps, and places seen too late (under 160 m of free sight).
  Measured with a grid of 25 m: 269 of 419 places have that sight before the stations are taken off, so with 10 m several hundred remain. Each
  with a random side, 1 or 2 closed lanes, length 60 to 250 m and own fittings.
- Drawn anew for every lap, 2 to 3, at least 1.2 km apart, never near one of the last ten places, always built out of sight. At least two lanes stay free.
- Roadworks in several kinds: resurfacing with roller and paver, bridge repair with a lifting platform, line painting, night work under light
  balloons, tunnel cleaning. Cones, beacons, barrier truck with a light arrow, workers behind the barrier who cannot be hit.
- Broken-down car: hazard lights, open bonnet, warning triangle, sometimes a tow truck. Accident: two damaged cars, police and rescue, blue light
  that flickers on walls and wet road.
- Traffic slows down and merges early; it never drives into the closed lanes. The other carriageway may have events too (to look at).
- Contact as with the traffic (`js/game/contact.js`): cones are light loose bodies, barrier trucks and machines are heavy.

## Limits

- `js/physics/*`, both other tracks, records and ghosts unchanged. Frame times as in `CLAUDE.md`; no freeze when anything changes: all shaders are ready before the start.
- Shapes made in code, invented names, no real brands. New sounds (waves, siren, machines) only from CC0 sources and after the user's yes.

## Order of work, the user drives after each stage

1. **Day**: clock, sun path, light, shadow, lamps, menu switch. First a trial that shows shadow and sky can be renewed without a stutter.
2. **Weather**: transitions, wet and drying road, sound.
3. **Road events**: places, roadworks, broken-down car, accident, signs, merging traffic, flying cones.
4. **Special weather**: fog bank, storm waves, blackout.
5. **Finish**: frame times on all tiers, memory over several game days, all tests, one review.
