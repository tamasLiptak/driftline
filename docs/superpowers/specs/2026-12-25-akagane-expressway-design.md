# Akagane Expressway: design (2026-12-25)

The third track, with a mode of its own: drifting through traffic over long distances. Decided with the user on 2026-12-25.
Mood references: the feeling of dense traffic servers, and the quality and depth of the map in Forza Horizon 6. Mood only: no copied
road, no real names, logos, signs or car models.

## Decisions of the user

| Question | Answer |
|---|---|
| Layout | ring, about 10 km |
| Usual time | dusk; the other times stay in the menu |
| Mode | its own: endless, points in a chain, best chain is saved |
| Traffic | random in every run; density changes along the road: dense groups, then free stretches; always one gap |
| Hard crash | the chain is lost; the hit car slides away, stops with hazard lights, goes when the player is far off; the player drives on |
| Close pass | gives points and raises the factor of the chain, twice as much in a drift |
| Oncoming cars | on the other carriageway behind the barrier, out of reach |
| What must impress | dense city, sea and great bridge, mountains far away, tunnels and junctions: all four |

## Layout

`akagane-expressway` in `js/track/trackDefs.js`: closed, four lanes, about 17 m wide, curves for drifts at 110 to 170 km/h.

| Part | Landmark |
|---|---|
| 1 Coast (start) | sea beside the road, skyline across the bay |
| 2 Great bridge | high over the water, ships below, widest view; white arches with running light, carp in the wind, sailing boats, a red gate, balloons, gulls by day, fireworks at dusk and night in fair weather |
| 3 Long tunnel, about 900 m | dark, rows of ceiling lights, one long curve |
| 4 City | elevated road between towers, streets and a train below, junction of several levels |
| 5 Short tunnel, about 400 m | opens onto the sea |

Depth comes from layers: barrier and signs, buildings at the road, streets below, towers behind, bay or hills, skyline, and a great
snow-capped mountain that looks like Mount Fuji does in reality: clear, true in shape and size, not a shape in the haze.

## Fuel stations (added by the user on 2026-12-25)

Four stations with exit and entry, about 2.5 km apart, in the manner of Japanese highway rest areas: a roof over the pumps, a lit 24-hour shop,
a wash with a workshop, vending machines, parked cars. Each is a house of its own with invented brands: Umikaze a white wing by the sea (SORANE, YORU 24), Hoshimi two
round roofs with an observatory (TENKA, HOSHIYA), Akatsuki a diner of the seventies with neon (HIBANA, DINER AKA), Yamabiko a tea house of timber under tiles
(MORINO, KINO CHAYA). The game starts between the pumps of Umikaze. Stop at any pump and press Enter to switch the car (choice only, no tuning).

## City (km 4.4 to 7.9)

Rows of houses 5 m beside both barriers, four deep, side streets below the road, a town behind them. Ten kinds of house (glass, office, flats, tile, band, brick, narrow shops, hotel, car park, building site), drawn
by a shader with rooms behind the panes; signs and billboards with invented names. Gantries, noise walls and blades against glare stand along the whole ring.

## Depth (asked for by the user on 2026-12-25)

Three roads, a ramp and two railways with trains cross 15 to 24 m above the city part, a junction of three levels at km 6.5. A lattice tower stands in
the line of the road, a great wheel at the bay, wind turbines at sea, two villages on the slope of the coast. Windows lie back in their walls.

## Traffic mode

- Own tile in the main menu. No lap time and no ghost here: with random traffic they would not be fair.
- The chain: drift points as today, plus close passes. A long stretch with neither banks it. A hard hit loses it, a light touch does not.
- Cars, vans, trucks and buses keep their lane, about 70 to 110 km/h, and brake behind the player instead of ramming.
- Contact uses the rules of the online contact (`js/game/contact.js`). `js/physics/*` stays as it is; ask first if that is not enough.
- Online, first version: the track without traffic. A hit would have to look the same for everyone.

## Tunnel sound

Own surroundings in `js/audio/audio.js`: strong early reflections off the walls, exhaust and turbo louder and harder, a smooth change at
both ends. Heard inside and outside the car.

## Technique

- Loading: a trial ring of 8.6 km took 13.8 s in `buildTrack` (Kurogane Pass: 2.3 s). The nearest-sample index and the terrain grid must become
  faster first, with the same result to the bit for the existing tracks, so records and ghosts stay valid.
- Built and hidden in pieces along the road; traffic instanced, with simple shapes far away.
- Frame time at 1920x1080 on an RTX 4060: Low and Medium at most 7 ms (median and p95), High 9 ms, Ultra 12 ms (median).

## Order of work

1. Faster loading, plain road, simple traffic with contact. The user judges curves, width, density and hits.
2. The mode: chain, close passes, HUD, menu, save.
3. Tunnels with light and sound.
4. Coast, bridge, the great mountain (like Mount Fuji in reality).
5. City (moved into stage 4 by the user), skyline, junction.
6. Final vehicles, all times and weathers, frame times on all tiers, tests, one review.

The user drives after each stage. Downloads, commits and pushes only with the user's yes.
