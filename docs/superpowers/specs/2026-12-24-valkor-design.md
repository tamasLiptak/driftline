# Valkor: the fourth car

Approved by the user on 2026-12-24 (name, look, inside, engine, character). The outside was reworked twice after pictures and approved.

## What it is

A wide, modern, two-door sports coupe in deep metallic green. Id `valkor`, plate VLK-006, own badge (a black shield with a chevron).
The user wants the grille and the body close to the reference; name, badge, lettering and all parts are our own.

- Nose: two tall grilles with pairs of slim bars, slim lamps that rise outward with two brackets of light, big pointed intakes, a lip in body
  colour, a carbon splitter.
- Flanks: vent behind the front wheel, carbon skirts and mirrors, black multi-spoke wheels, red calipers. Carbon roof down to the glass.
- Tail: a hollow boot lid under a carbon lip, wide lamps with a red band, upright reflectors, a black diffuser with four pipes.
- Inside: orange leather and black, digital dials, a wide screen in the middle.
- Engine: a straight six with two turbos under a cover, V-shaped struts to the strut towers.
- Sound: loud, hoarse and aggressive, with fat bangs when the throttle closes and a shot at every hard upshift. Own recordings from 2100 rpm
  and for the bangs (`audio/CREDITS.md`). Approved by the user on 2026-12-25.

## Shape

Pictures alone did not give the shape. The sections in `DESIGNS.valkor` (`hull`, `deck`) were measured with a ruler script on a model the user
downloaded. The model stays in `dev/photos/reference/` (ignored by git): no mesh, texture or logo of it is in the game. Between the sections the
surface is our own smooth curve; every part on it is generated in code.

## Character

Much grip, calm, very fast; it needs a firm push to slide and then holds a wide, heavy drift.

| | |
|---|---|
| Mass, power | 1620 kg, 320 kW (435 PS) |
| 0 to 100 km/h, top speed | about 4.9 s, about 245 km/h |
| Balance | drift with nitro beats grip on the checked tracks (`node dev/balance.mjs`) |

The shared physics and the other three cars are unchanged.

## Tuning parts

| Slot | Choices |
|---|---|
| Wing | stock lip, none, race wing |
| Front | stock, deep lip, splitter |
| Bonnet | stock, vented, scoop |
| Exhaust | four pipes, two big ones, four in the middle |

## Edges (after the user's comparison with the other cars)

The measured shape was too soft next to Kaido, Brawler and Raijin. The proportions stayed; flank and top now run straight into one edge along the
belt, and `creases` adds the folds the other cars have (waist, door, fenders, rear bumper, bonnet). Grille, lamps and windows have straight sides
with small radii. Keep the waist at least 60 mm above the fender fold over the rear wheel, or the line frays.
