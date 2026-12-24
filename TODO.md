# DRIFTLINE: later

Ideas for later.

## Open questions to the user

Not answered yet (asked 2026-12-24). Ask again when the user has played; remove each one once it is answered.

1. Online: does the friend's car change visibly at about 50 m or 160 m?
2. Online, very close: are there holes or cracks in the friend's car?
3. Cockpit, full left and full right: does anything still stick in the dash (Brawler first), and does the short dip of
   the glove bother the user (Kaido, Raijin)?

## Ideas and small points

- Kurogane Pass: sounds for the waterfall, the creek and the birds (recordings need the user's yes to download).
- Photo mode: pause, free camera, background blur, save the picture (user, 2026-12-23: later).
- Car sound (reworked 2026-12-24): the turbo whine is still synthesized, no free recording was found. `audio/engine-four.wav` is
  not used any more and can go.
- Next car: a wide modern sports coupe in deep metallic green. Tall twin grille, slim angular lamps with bright daytime
  lines, long bonnet, carbon splitter, skirts and mirrors, black multi-spoke wheels (user, 2026-12-23). The reference picture
  is kept locally in `dev/photos/reference/next-coupe/` (ignored by git). Own name, own badge and own grille shape.
- Small open points of the car work (2026-12-24), none of them stops the game:
  - Seven players joining at the same moment: one hitch of 0.16 to 0.26 s (dev/soak-room.mjs).
  - Kaido and Raijin: when the hands change their grip, a glove dips about 25 mm into the dash for a moment.
  - Raijin: a strip of body colour shows between the dash and the foot of the windscreen, seen from outside.
  - Kaido: black plastic parts do not get dirty, a faint dashed line on the crest of the duck tail.
  - Brawler: tiny dark tip at the corner of the scoop, tiny curl of the bumper gap at the corner of the bonnet.
  - Dark triangles at the sleeve cuff while the hand brake is pulled; the driver is faint at night in the chase camera.
  - A near car of another player makes about 3 KB of garbage per frame, most of it in the driver files.
