// Cheap material for everything that does not shine: Lambert plus constant sky light.
// Standard materials get sky light from the environment map; that lookup is wasted on grass, concrete and leaves.
import * as THREE from 'three';

/** Constant sky light shared by all matte materials and dry asphalt; the world sets it per mood. */
export const skyLight = { value: new THREE.Color(0.95, 1.1, 1.3) };
/** Constant sky reflection of dry asphalt. */
export const skyRadiance = { value: new THREE.Color(0.30, 0.35, 0.41) };

/**
 * @param {object} params MeshLambertMaterial parameters
 * @param {(shader: object) => void} [patch] further shader edits
 * @param {string} [key] unique program key when `patch` is used
 */
export function matteMaterial(params, patch, key = 'matte') {
  const m = new THREE.MeshLambertMaterial(params);
  m.onBeforeCompile = (s) => {
    s.uniforms.uSkyLight = skyLight;
    s.fragmentShader = 'uniform vec3 uSkyLight;\n' + s.fragmentShader.replace('#include <lights_fragment_end>',
      'irradiance += uSkyLight;\n#include <lights_fragment_end>');
    patch?.(s);
  };
  m.customProgramCacheKey = () => `driftline-${key}`;
  return m;
}
