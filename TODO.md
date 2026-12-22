# DRIFTLINE: later

Ideas the user wants kept for later. Not started.

## Weather (after 2026-12-20 time and weather)

- [ ] Find sounds for it and use recordings instead of the synthesized ones (rain bed, thunder,
      puddle splash, maybe wind and rain drumming on the roof). Candidates, all CC0 on OpenGameArt:
  - "Rain (loopable)" by Ylmir, `Rain OGG.zip` 2.7 MB: https://opengameart.org/content/rain-loopable
  - "100 CC0 SFX #2" by rubberduck, `sfx_100_v2.zip` 2.4 MB, has thunder: https://opengameart.org/content/100-cc0-sfx-2
  - "40 CC0 water / splash / slime SFX" by rubberduck, `water-splash-slime-sfx.zip` 2.3 MB:
    https://opengameart.org/content/40-cc0-water-splash-slime-sfx
  Hooks are ready in `js/audio/audio.js` (setWeather, thunder, splash); list each file in `audio/CREDITS.md`
  and keep the synthesized sound as the fallback.
