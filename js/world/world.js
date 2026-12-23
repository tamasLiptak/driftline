// Static world for any contract Track: sky, light, ground, road, barriers, scenery.
// The time of day and weather pick light, sky and fog (moods.js conditionsMood; default: the track's own
// mood, clear); `track.def.kind` picks the scenery.
import { createSky } from './sky.js';
import { createRoad, roadWet } from './road.js';
import { createPuddles } from './puddles.js';
import { createStreaks } from './streaks.js';
import { hasPuddles } from './conditions.js';
import { createTerrain } from './terrain.js';
import { createWalls } from './walls.js';
import { createScenery } from './scenery.js';
import { createRoadside } from './roadside.js';
import { createVista } from './vista.js';
import { createPlaces } from './places.js';
import { createLife } from './life.js';
import { sceneryQuality } from './quality.js';
import { conditionsMood } from './moods.js';
import { cleanConditions, moodOfTime } from './conditions.js';
import { skyLight, skyRadiance } from './matte.js';
import { setWind, stepWind } from './foliage.js';
import { asphaltTextures, grassTexture, gravelTexture, noiseTexture } from './textures.js';

/**
 * Build the world. Set `scene.userData.renderer` first so reflections can be generated.
 * @param {THREE.Scene} scene
 * @param {object} track contract Track
 * @param {{quality?: 'low'|'medium'|'high', time?: string, weather?: string}} [opts] the graphics tier (mapped
 *   through sceneryQuality), the time of day and the weather (js/world/conditions.js; repaired, default the track's look)
 * @returns {{update(dt: number, focus: {x,y,z}): void, dispose(): void, headlights: boolean, mood: string,
 *   look: object, conditions: {time: string, weather: string}, flash(power?: number): void}}
 */
export function createWorld(scene, track, { quality: tier = 'medium', time, weather } = {}) {
  // The tier only changes the density of a pass; circuits keep their scenery on every tier.
  const pass = track.def?.kind === 'pass';
  const quality = sceneryQuality(pass ? 'pass' : 'circuit', tier);
  const conditions = cleanConditions({ time, weather }, { mood: track.mood ?? track.def?.mood });
  const moodName = moodOfTime(conditions.time);
  const mood = conditionsMood(conditions.time, conditions.weather);
  // Shared by every matte material and the dry asphalt; set before anything compiles.
  skyLight.value.copy(mood.skyLight);
  skyRadiance.value.copy(mood.skyRadiance);
  const tex = { asphalt: asphaltTextures(), grass: grassTexture(), gravel: gravelTexture(), noise: noiseTexture() };
  const sky = createSky(scene, quality, tex.noise, mood);
  const terrain = createTerrain(scene, track, tex), walls = createWalls(scene, track);
  const scenery = createScenery(scene, track, terrain, quality, mood);
  const road = createRoad(scene, track, tex, terrain.material, terrain.fillAttr);
  setWind(mood.wind);
  roadWet.value = mood.wet ?? 0;
  road.setWet(mood.wet ?? 0);
  const parts = [sky, terrain, road, walls, scenery];
  // Wet weather: puddle patches where the physics has them, and light streaks fed each frame (streaks.update).
  const puddles = hasPuddles(conditions.weather) && track.puddles?.length ? createPuddles(scene, track) : null;
  const streaks = mood.wet > 0 ? createStreaks(scene) : null;
  if (puddles) parts.push(puddles);
  if (streaks) parts.push(streaks);
  // Places first: they say where the forest and the roadside leave room.
  const places = pass ? createPlaces(scene, track, terrain, quality, mood) : null;
  const roadside = pass ? createRoadside(scene, track, terrain, quality, mood, places.taken) : null;
  const vista = pass ? createVista(scene, track, terrain, quality, mood) : null;
  const life = pass ? createLife(scene, track, quality, conditions) : null;
  for (const p of [places, roadside, vista, life]) if (p) parts.push(p);
  return {
    /** True at dusk, at night and in heavy rain: cars drive with their headlights on. */
    headlights: mood.headlights,
    /** Mood table key of the time ('day' at noon). */
    mood: moodName,
    /** The full look: the time's mood with the weather layer (moods.js Mood: wet, rain, wind, lightning). */
    look: mood,
    conditions,
    /** Lightning flash of the sky (storm). */
    flash: (power) => sky.flash(power),
    /** Light streaks on a wet road, or null when dry: update(camera, lamps, wet). */
    streaks,
    /** Real street lamp lights (for their streaks). */
    streetLights: scenery.streetLights ?? [],
    /** Move sky, shadows and lamp lights along. Safe with dt = 0. */
    update(dt, focus) { stepWind(dt); sky.update(dt, focus); walls.update(focus); scenery.update(focus); places?.update(dt, focus); roadside?.update(focus); vista?.update(dt, focus); life?.update(dt, focus); },
    dispose() {
      for (const p of parts) p.dispose();
      roadWet.value = 0;
      for (const t of [tex.asphalt.map, tex.asphalt.normalMap, tex.grass, tex.gravel, tex.noise]) t.dispose();
    },
  };
}
