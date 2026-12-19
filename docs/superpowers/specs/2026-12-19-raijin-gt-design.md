# Raijin GT: the third car

Approved on 2026-12-19. An invented late-nineties straight-six coupe. It borrows the mood of that era, not the name,
badge or exact shape of a real car, because the game is public.

## Goals

- A car between the light Kaido 86 and the heavy Brawler V8: more stable than the Kaido, more agile than the V8.
- Its own look, sound and cockpit, and every garage part fits.
- Kaido and Brawler drive exactly as before. Only new entries were added to `js/physics/specs.js`.

Not included: credits, unlocking or prices. The car is free.

## Look

Square notchback coupe (4.55 x 1.78 m) with blistered arches. Four round tail lamps in a dark band, a street wing on two
painted pillars, a bonnet scoop, slim wrap-around headlamps, an intercooler in the lower mouth and one round exhaust.
The default paint is Night Blue, a new colour at the end of `PAINTS`, so saved builds keep their colours. The livery is
ice white and cyan with the invented stickers "Storm Division" and "Inline Six".

## Handling

| | Kaido 86 | Raijin GT | Brawler V8 |
|---|---|---|---|
| Mass | 980 kg | 1380 kg | 1680 kg |
| Power | 125 kW | 180 kW | 338 kW |
| Drift support (`driftEase`) | 0.9 | 0.85 | 0.6 |

The yaw gyration (1.3) is lower than the size suggests. With about 1.45 the scripted driver hit the walls of Kurogane
Pass in nearly every drift run, and the result flipped with tiny changes. The final values were picked by the margin
between drift and grip laps over all four garage builds, not by a single lap.

## Sound and cockpit

The engine profile `six` fires every 120 degrees with little spread between cylinders, so the energy sits on the firing
order: it sings where the cross-plane V8 rumbles. The cockpit is grey with blue accents and blue stitching.

## Approaches considered

1. **A new analytic body like the other two cars (chosen).** Same quality, small, no files to load.
2. The Kaido with new lamps. Quick, but it would look like the same car.
3. A downloaded 3D model. More detail, but licences, brand shapes and file size speak against it.

## Proof

`dev/balance.mjs` for every track and build, the test suite, pictures from the game and a frame-time measurement.
