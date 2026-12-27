# DRIFTLINE: later

Ideas for later.

## Open questions to the user

Not answered yet (asked 2026-12-24). Ask again when the user has played; remove each one once it is answered.

1. Online: does the friend's car change visibly at about 50 m or 160 m?
2. Online, very close: are there holes or cracks in the friend's car?
3. Cockpit, full left and full right: does anything still stick in the dash (Brawler first)?

## Wish list of the user (2026-12-27)

Nothing built yet, no order decided.

Other players (online):

- Hear the cars of other players better.
- Hear and see the pops, exhaust flames, nitro and car lights of other players.
- Make the smoke of other players a tiny bit more see-through.
- Maybe: sit in a friend's car.

Cars:

- New cars. The names are only the models to go by: in the game each gets its own name and no logos (rule in `CLAUDE.md`).
  - Nissan R35 GTR
  - Silvia S15
  - Supra MK4
  - Porsche GT3 RS
  - Mazda RX-7
- Underbody lighting.
- Flash the headlights (Lichthupe) and turn signals.
- Cockpit: windows that can be rolled down, which lets in more sound from outside.

Akagane Expressway:

- Fewer rain cycles.
- Day cycle 5 minutes longer in total (24 minutes on 2026-12-27, so 29).
- 4 traffic modes: none, low, medium and high. Today's number of cars is medium.
- Extend the map.

Menus and flow:

- Rework the UI: simpler and more logical choice of car, map, online and customization.
- Intro with the current car when a map starts or a room is joined.
- Outro (finish) for maps with laps.

## Ideas and small points

- Photo mode: pause, free camera, background blur, save the picture (user, 2026-12-23: later).
- Race music (user, 2026-12-26: later). Nothing built yet.
  - Kurogane Pass: dancefloor drum and bass, made by the user, one version with singing and one without. Idea, not decided:
    the instrumental always plays, the singing fades in while drifting. Both files must start together and have the same length.
  - Needed first: the two WAVs in `audio-sources/music/` (`race_vocal.wav`, `race_instrumental.wav`), who made the singing, which bars loop.
  - The user also wants to make rally house songs.
- Car sound (reworked 2026-12-24): `audio/engine-four.wav` is not used any more and can go.
- Small open points of the car work (2026-12-24), none of them stops the game:
  - Seven players joining at the same moment: one hitch of 0.16 to 0.26 s (dev/soak-room.mjs).
  - Kaido: black plastic parts do not get dirty, a faint dashed line on the crest of the duck tail.
  - Brawler: tiny dark tip at the corner of the scoop, tiny curl of the bumper gap at the corner of the bonnet.
  - The driver is faint at night in the chase camera.
  - A near car of another player makes about 3 KB of garbage per frame, most of it in the driver files.
