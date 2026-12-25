# DRIFTLINE

Load a skill only when it clearly helps the task, and load it directly by name. `router` is only for the case that no name fits.

## Project skills

`.claude/skills/` holds 18 skills plus the router from
[awesome-gamedev-agent-skills](https://github.com/gamedev-skills/awesome-gamedev-agent-skills)
(Apache-2.0, commit `70affc7`, see `LICENSE-gamedev-skills` and `NOTICE-gamedev-skills`).
Only the parts that fit this game were copied:

- three.js and browser: `threejs-scene-setup`, `threejs-materials-lighting`, `threejs-gltf-loading`, `web-game-playtest`
- Disciplines: `game-visuals`, `create-game-assets`, `game-feel`, `camera-systems`, `input-systems`,
  `physics-tuning`, `level-design`, `game-ui-ux`, `audio-design`, `shader-programming`,
  `procedural-gen`, `save-systems`, `performance-optimization`
- Parked in `.claude/skills-parked/`, not loaded; move a folder back to `.claude/skills/` when it is needed:
  `itch-publish`, `steam-publish` and Godot 4 (planned port after the web version): `godot-csharp`, `godot-nodes-scenes`,
  `godot-signals-groups`, `godot-3d-essentials`, `godot-physics`, `godot-ui-control`,
  `godot-animation`, `godot-shaders`, `godot-resources`, `godot-audio`, `godot-multiplayer`, `godot-export`
- Docs: `game-docs`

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

## How much effort a task gets

- Small task (one bug, one part, a text, a number): work alone, no subagents. Run only the tests of the files touched;
  the full suite runs once before a push.
- Large task (several separable parts, a new car, a new system): two to three subagents at most, each with its own files,
  and one review at the end.
- The user can set the effort in the request ("quick", "thorough"); that wins.

## Who tests what

- The user plays and judges look, driving feel, sound and online play, on http://localhost:5174 before a push. After a change, ask two
  to four concrete questions: car, view, what to do, what to look for ("Kaido, cockpit, full left: does the hand touch the dash?").
- Claude runs the cheap text checks: the matching tests after a change, all tests and `node dev/play.mjs` before a push. No play tests
  and no screenshots of its own for small changes.
- Claude also checks memory and hangs itself (garage, car changes, race starts, rooms), with numbers and not pictures, when a change
  touches loading, freeing or shaders: `node dev/play.mjs --script=dev/soak-garage.mjs` and `--script=dev/soak-room.mjs`. The game must never hang: that comes before looks.
- Exceptions: new or rebuilt shapes need a few small pictures while building; for a large rebuild, offer a thorough check.
- Read only the parts of a file that the change needs.

## Project rules the skills do not know

- Plain ES modules, no build step. three.js r170 is vendored in `vendor/` through the import map in
  `index.html`. Keep r170 unless a migration is asked for; skill examples use newer releases and CDNs.
- `js/physics/*` holds the approved driving feel. Do not change it. If drift does not beat grip,
  change the track layout first.
- Shapes are generated in code; surfaces may use CC0 photo textures listed in `textures/CREDITS.md` (made with
  `dev/textures.html`, each with a drawn stand-in, `js/world/photos.js`). No ready-made models. No real brands, logos,
  car model names or track names.
- Interfaces between modules are in `CONTRACT.md`. Keep it up to date.
- Tests: `node dev/check.mjs [word ...]` prints only failures and a count: with words the matching test files, without all of
  them (before a push). `npm test` prints everything. Does the game start: `node dev/play.mjs [carId] [--tiers=high]`.
  Own browser checks: `node dev/play.mjs --script=<file.mjs>` or `dev/chrome.mjs`, always muted, one browser at a time; do not
  write another browser driver. Dev server: `npm start` on port 5174
  (Claude preview config "driftline" in the parent folder's `.claude/launch.json`).
- Browser debugging goes through `window.DRIFTLINE` (`start`, `hold`, `await autopilot()`, `sim`,
  `camera`, `info`). See `README.md`.
- Performance budget at 1920x1080 on an RTX 4060: Low and Medium median and p95 at most 7 ms per frame, High median at most 9 ms,
  Ultra median at most 12 ms. Every effect takes its numbers per tier from `js/world/quality.js`.
- The game has three tracks: Kurogane Pass, Hagane Harbor (a port, `place: 'harbour'`) and Akagane Expressway (traffic, `place: 'expressway'`, being built in stages). Redline Circuit and Proving Ground are archived (`ARCHIVED_TRACKS` in
  `js/track/trackDefs.js`): not loaded, not deleted. Tests and dev pages use `ALL_TRACKS`.
- The light is settled (sun shadow, headlights, air, tone curve ACES, moods in `js/world/moods.js`). Car work adapts to it.
- Every push to `main` updates GitHub Pages: https://tamasliptak.github.io/driftline/
