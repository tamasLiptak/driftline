# DRIFTLINE

For any game-development task, load the `router` skill first and follow the skill it points to.

## Project skills

`.claude/skills/` holds 32 skills plus the router from
[awesome-gamedev-agent-skills](https://github.com/gamedev-skills/awesome-gamedev-agent-skills)
(Apache-2.0, commit `70affc7`, see `LICENSE-gamedev-skills` and `NOTICE-gamedev-skills`).
Only the parts that fit this game were copied:

- three.js and browser: `threejs-scene-setup`, `threejs-materials-lighting`, `threejs-gltf-loading`, `web-game-playtest`
- Disciplines: `game-visuals`, `create-game-assets`, `game-feel`, `camera-systems`, `input-systems`,
  `physics-tuning`, `level-design`, `game-ui-ux`, `audio-design`, `shader-programming`,
  `procedural-gen`, `save-systems`, `performance-optimization`
- Godot 4 (planned port after the web version): `godot-csharp`, `godot-nodes-scenes`,
  `godot-signals-groups`, `godot-3d-essentials`, `godot-physics`, `godot-ui-control`,
  `godot-animation`, `godot-shaders`, `godot-resources`, `godot-audio`, `godot-multiplayer`, `godot-export`
- Shipping and docs: `game-docs`, `itch-publish`, `steam-publish`

Left out on purpose: Unity, Unreal, Roblox, other engines, 2D and genre guides, AI opponents
(the game has none), `game-loop`, `prototype-fast`, `game-jam`. Copy more folders from the
repository's `skills/` tree into `.claude/skills/` if a later task needs them.

Project-own skill (not from that repository): `vehicle-physics` explains DRIFTLINE's car physics
(tire, suspension, drivetrain, drift aids, tuning tables, diagnosis, proof by tests and
`dev/balance.mjs`, Godot port notes). Load it for any handling question. Physics changes still
need the user's yes. Keep it in step with `js/physics/*`.

Project-own skill: `car-model`, for anything about how a car looks (body, gaps, lamps, paint, rims, a new car).
Load it before touching `js/car/*` for looks. It needs reference pictures in `dev/photos/reference/<carId>/`
(ignored by git) or in the chat, and uses the fixed photo round `node dev/photos.mjs`.

## Project rules the skills do not know

- Plain ES modules, no build step. three.js r170 is vendored in `vendor/` through the import map in
  `index.html`. Keep r170 unless a migration is asked for; skill examples use newer releases and CDNs.
- `js/physics/*` holds the approved driving feel. Do not change it. If drift does not beat grip,
  change the track layout first.
- Shapes are generated in code; surfaces may use CC0 photo textures listed in `textures/CREDITS.md` (made with
  `dev/textures.html`, each with a drawn stand-in, `js/world/photos.js`). No ready-made models. No real brands, logos,
  car model names or track names.
- Interfaces between modules are in `CONTRACT.md`. Keep it up to date.
- Tests: `npm test` (Node `node --test`). Dev server: `npm start` on port 5174
  (Claude preview config "driftline" in the parent folder's `.claude/launch.json`).
- Browser debugging goes through `window.DRIFTLINE` (`start`, `hold`, `await autopilot()`, `sim`,
  `camera`, `info`). See `README.md`.
- Performance budget at 1920x1080 on an RTX 4060: Low and Medium median and p95 at most 7 ms per frame, High median at most 9 ms,
  Ultra median at most 12 ms. Every effect takes its numbers per tier from `js/world/quality.js`.
- The game has one track, Kurogane Pass. Redline Circuit and Proving Ground are archived (`ARCHIVED_TRACKS` in
  `js/track/trackDefs.js`): not loaded, not deleted. Tests and dev pages use `ALL_TRACKS`.
- The light is settled (sun shadow, headlights, air, tone curve ACES, moods in `js/world/moods.js`). Car work adapts to it.
- Every push to `main` updates GitHub Pages: https://tamasliptak.github.io/driftline/
