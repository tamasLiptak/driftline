// Material and wind of everything that grows: leaves from the foliage atlas (cut out, light shines through them) and wood
// in one material, so a tree is one draw call. Geometry needs `aTree` = (sway 0..1, shade 0..1, 1 = leaf) and, for wood,
// `aBark` = uv of the bark picture.
import * as THREE from 'three';
import { matteMaterial } from './matte.js';
import { photo, flatStandIn, foliageStandIn } from './photos.js';

/** Shared by all plants: seconds of wind and its strength 0..1. */
export const wind = { time: { value: 0 }, strength: { value: 0.12 } };
/** @param {number} [w] weather wind 0..1 (moods.js); clear weather still has a light breeze */
export function setWind(w = 0) { wind.strength.value = Math.min(1, 0.12 + 0.88 * Math.max(0, w || 0)); }
/** The clock runs faster in strong wind; it wraps so that sin() stays exact on every GPU. */
export function stepWind(dt) { if (dt > 0) wind.time.value = (wind.time.value + dt * (0.8 + 0.9 * wind.strength.value)) % 3600; }

const WIND = /* glsl */`
  #ifdef USE_INSTANCING
    vec3 root = instanceMatrix[3].xyz;
    vec3 at = root + mat3(instanceMatrix) * transformed;
  #else
    vec3 root = transformed;
    vec3 at = transformed;
  #endif
  float gust = sin(uWindTime * 0.9 - root.x * 0.045 - root.z * 0.03) * 0.5 + 0.5;
  gust = gust * gust * 0.8 + 0.2 + 0.18 * sin(uWindTime * 2.7 + root.x * 0.7 + root.z);
  vec3 blow = vec3(0.86, -0.1, 0.5) * aTree.x * gust * (0.1 + 1.5 * uWind);
  blow += aTree.z * (0.008 + 0.05 * uWind) * vec3(
    sin(uWindTime * 5.3 + at.x * 3.1 + at.y * 2.3), sin(uWindTime * 6.1 + at.z * 2.7 + at.x), sin(uWindTime * 4.7 + at.y * 3.3 + at.z * 1.9));
  #ifdef USE_INSTANCING
    blow = (blow * mat3(instanceMatrix)) / max(1e-4, dot(instanceMatrix[1].xyz, instanceMatrix[1].xyz));
  #endif
  transformed += blow;`;

const BARKS = { cedarBark: ['#6b4a38', [1, 0.95, 0.9]], bark: ['#5d5249', [0.58, 0.54, 0.5]], bamboo: ['#6f8a3a', [0.72, 0.7, 0.66]] };

/**
 * @param {object} o
 * @param {string} [o.bark] photo key of the wood, or null: plain `wood` colour
 * @param {[number, number, number]} [o.wood] tint of the wood
 * @param {[number, number, number]} [o.leaf] tint of the leaves
 * @param {'foliage'|'conifers'} [o.atlas] photo key of the leaves
 * @param {number} [o.through] 0..1 light from behind that shines through the leaves
 */
export function foliageMaterial({ bark = null, wood = null, leaf = [1, 1, 1], through = 0.5, atlas = 'foliage' } = {}) {
  const map = photo(atlas, { standIn: foliageStandIn(false) }), alphaMap = photo(`${atlas}Alpha`, { standIn: foliageStandIn(true) });
  const uBark = { value: bark ? photo(bark, { standIn: flatStandIn(BARKS[bark][0]) }) : null };
  const uWood = { value: new THREE.Color().setRGB(...(wood ?? BARKS[bark]?.[1] ?? [0.3, 0.25, 0.2])) }, uLeaf = { value: new THREE.Color().setRGB(...leaf) }, uThrough = { value: through };
  // Leaves are lit by the crown's normal on both sides.
  return matteMaterial({ map, alphaMap, alphaTest: 0.4, alphaToCoverage: true, side: THREE.DoubleSide, shadowSide: THREE.DoubleSide }, (s) => {
    Object.assign(s.uniforms, { uWindTime: wind.time, uWind: wind.strength, uBark, uWood, uLeaf, uThrough });
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec3 aTree; varying vec3 vTree; uniform float uWindTime; uniform float uWind;
        ${bark ? 'attribute vec2 aBark; varying vec2 vBark;' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vTree = aTree; ${bark ? 'vBark = aBark;' : ''}
        ${WIND}`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vTree; uniform vec3 uWood; uniform vec3 uLeaf; uniform float uThrough;
        ${bark ? 'varying vec2 vBark; uniform sampler2D uBark;' : ''}`)
      .replace('#include <map_fragment>', `
        vec3 woodColor = uWood ${bark ? '* texture2D(uBark, vBark).rgb' : ''};
        diffuseColor.rgb *= mix(woodColor, texture2D(map, vMapUv).rgb * uLeaf, vTree.z);`)
      // Far away the mip levels thin the cut-out leaves: raise their coverage with the level.
      .replace('#include <alphamap_fragment>', `
        vec2 px = vAlphaMapUv * vec2(2048.0, 1024.0), dx = dFdx(px), dy = dFdy(px);
        float level = clamp(0.5 * log2(max(dot(dx, dx), dot(dy, dy))), 0.0, 7.0);
        diffuseColor.a *= mix(1.0, texture2D(alphaMap, vAlphaMapUv).g * (1.0 + 0.2 * level), vTree.z);`)
      .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;')
      .replace('#include <lights_lambert_pars_fragment>', THREE.ShaderChunk.lights_lambert_pars_fragment.replace(
        'float dotNL = saturate( dot( geometryNormal, directLight.direction ) );',
        `float facing = dot( geometryNormal, directLight.direction );
         float dotNL = mix( saturate( facing ), saturate( facing * 0.8 + 0.2 ) + uThrough * saturate( 0.25 - facing ), vTree.z ) * ( 0.25 + 0.75 * vTree.y );`))
      .replace('#include <lights_fragment_end>', 'irradiance *= vTree.y;\n#include <lights_fragment_end>');
  }, `plant-${bark ? 'bark' : 'plain'}`);
}
