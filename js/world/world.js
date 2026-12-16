// Static world for any contract Track: sky, light, ground, road, barriers, scenery.
// `track.mood` picks light, sky and fog (moods.js); `track.def.kind` picks the scenery.
import { createSky } from './sky.js';
import { createRoad } from './road.js';
import { createTerrain } from './terrain.js';
import { createWalls } from './walls.js';
import { createScenery } from './scenery.js';
import { createRoadside } from './roadside.js';
import { createVista } from './vista.js';
import { sceneryQuality } from './quality.js';
import { moodOf } from './moods.js';
import { skyLight, skyRadiance } from './matte.js';
import { asphaltTextures, grassTexture, gravelTexture, noiseTexture } from './textures.js';

/**
 * Build the world. Set `scene.userData.renderer` first so reflections can be generated.
 * @param {THREE.Scene} scene
 * @param {object} track contract Track
 * @param {{quality?: 'low'|'medium'|'high'}} [opts] the graphics tier; mapped through sceneryQuality
 * @returns {{update(dt: number, focus: {x,y,z}): void, dispose(): void, headlights: boolean, mood: string}}
 */
export function createWorld(scene, track, { quality: tier = 'medium' } = {}) {
  // The tier only changes the density of a pass; circuits keep their scenery on every tier.
  const pass = track.def?.kind === 'pass';
  const quality = sceneryQuality(pass ? 'pass' : 'circuit', tier);
  const moodName = track.mood ?? track.def?.mood ?? 'day';
  const mood = moodOf(moodName);
  // Shared by every matte material and the dry asphalt; set before anything compiles.
  skyLight.value.copy(mood.skyLight);
  skyRadiance.value.copy(mood.skyRadiance);
  const tex = { asphalt: asphaltTextures(), grass: grassTexture(), gravel: gravelTexture(), noise: noiseTexture() };
  const sky = createSky(scene, quality, tex.noise, moodName);
  const terrain = createTerrain(scene, track, tex), walls = createWalls(scene, track);
  const scenery = createScenery(scene, track, terrain, quality, mood);
  const parts = [
    sky, terrain,
    createRoad(scene, track, tex, terrain.material, terrain.fillAttr),
    walls,
    scenery,
  ];
  const roadside = pass ? createRoadside(scene, track, terrain, quality, mood) : null;
  const vista = pass ? createVista(scene, track, terrain, quality, mood) : null;
  if (roadside) parts.push(roadside);
  if (vista) parts.push(vista);
  return {
    /** True at dusk: cars drive with their headlights on. */
    headlights: mood.headlights,
    mood: moodName,
    /** Move sky, shadows and lamp lights along. Safe with dt = 0. */
    update(dt, focus) { sky.update(dt, focus); walls.update(focus); scenery.update(focus); roadside?.update(focus); vista?.update(dt, focus); },
    dispose() {
      for (const p of parts) p.dispose();
      for (const t of [tex.asphalt.map, tex.asphalt.normalMap, tex.grass, tex.gravel, tex.noise]) t.dispose();
    },
  };
}
