// Surfaces of the expressway with photographed concrete, steel and sheet metal (js/world/port/surfaces.js), lit by the lamp map.
import { power, POWER_GLSL } from './power.js';
import * as THREE from 'three';
import { matteMaterial } from '../matte.js';
import { roadWet } from '../road.js';
import { portSurfaces, SURFACE_GLSL } from '../port/surfaces.js';
import { lampLit } from './streetLamps.js';

const photos = () => { const s = portSurfaces(); return { uSurf: { value: s.colour }, uSurfN: { value: s.relief }, uWet: roadWet }; };
const WORLD = /* glsl */`
  { vec4 sAt = vec4(position, 1.0);
  #ifdef USE_INSTANCING
    sAt = instanceMatrix * sAt;
  #endif
  vAt = (modelMatrix * sAt).xyz; }`;
const TILT = /* glsl */`#include <normal_fragment_maps>
  vec3 sN = bump(inverseTransformDirection(normal, viewMatrix), vAt, sM, sTilt); normal = normalize((viewMatrix * vec4(sN, 0.0)).xyz);`;

/** `deck`: the bare concrete of the deck and its pillars instead. Barriers beside the road: poured concrete with streaks of water, rubber, dust at the foot and a reflector on every third block. */
export function barrierMaterial(map, noise, deck = false) {
  const m = matteMaterial(deck ? { side: THREE.DoubleSide } : {}, (s) => {
    Object.assign(s.uniforms, photos(), { uNoise: { value: noise } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt; varying vec3 vBlock; varying float vOwn;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${WORLD}\n#ifdef USE_INSTANCING\n vBlock = position * vec3(1.0, length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz)); vOwn = fract(sin(dot(floor(instanceMatrix[3].xz), vec2(12.99, 78.23))) * 437.58);\n#else\n vBlock = position; vOwn = 0.5;\n#endif`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vAt; varying vec3 vBlock; varying float vOwn; uniform float uWet; uniform sampler2D uNoise;\n${SURFACE_GLSL}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 bA = abs(facing(vAt)); vec2 sM = bA.y > 0.75 ? vAt.xz : vec2(vAt.x + vAt.z, vBlock.y);
        vec4 slab = surf(4, sM), grit = surf(4, sM.yx * 3.7 + 0.3), cloud = texture2D(uNoise, sM * vec2(0.09, 0.27) + vOwn), streak = texture2D(uNoise, sM * vec2(0.61, 0.03) + vOwn * 3.0);
        float fine = slab.g * mix(1.0, grit.g, 0.55), high = ${deck ? '0.6' : 'vBlock.y'};
        diffuseColor.rgb *= vec3(0.33, 0.325, 0.31) * pow(max(fine, 0.0), 1.5) * (0.78 + 0.4 * cloud.r);
        ${deck ? 'if (facing(vAt).y * (cameraPosition.y - vAt.y) > 0.0 && bA.y > 0.75 && cameraPosition.y > vAt.y) { float dirt = texture2D(uNoise, vAt.xz * 0.013).r * 0.55 + texture2D(uNoise, vAt.zx * 0.21).g * 0.45; diffuseColor.rgb *= mix(vec3(0.74, 0.73, 0.7), vec3(0.36, 0.35, 0.31), smoothstep(0.32, 0.66, dirt)); }' : ''} // trodden and rained on for years
        diffuseColor.rgb *= 1.0 - 0.42 * smoothstep(0.52, 0.8, streak.g) * (1.0 - bA.y) * smoothstep(0.1, 0.9, high);      // water ran down
        float rub = smoothstep(0.2, 0.0, abs(high - 0.46 - 0.14 * (cloud.b - 0.5))) * smoothstep(0.55, 0.72, cloud.a) * ${deck ? '0.0' : '1.0'};      // tyres leaned on it
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.022), rub * 0.6);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.045, 0.04, 0.033), 0.75 * smoothstep(0.32, 0.0, high - 0.1 * cloud.r)); // dust at the foot
        diffuseColor.rgb *= 1.0 - 0.35 * uWet;
        ${deck === 'portal' ? `{ // poured between boards: joints, tie holes, long streaks under the edge, moss where it stays wet
          vec2 way = normalize(vec2(-facing(vAt).z, facing(vAt).x) + 1e-5), at = vec2(dot(vAt.xz, way), vAt.y), g = at / vec2(2.7, 1.5), w = fwidth(g) + 1e-4, e = abs(fract(g) - 0.5); vec2 hole = (fract(g * 2.0 + 0.5) - 0.5) * vec2(1.35, 0.75);
          float joint = max(smoothstep(0.5 - 0.012 - w.x, 0.5 - 0.004, e.x) / (1.0 + 30.0 * w.x), smoothstep(0.5 - 0.02 - w.y, 0.5 - 0.006, e.y) / (1.0 + 20.0 * w.y)), long1 = texture2D(uNoise, vec2(at.x * 0.09, at.y * 0.008)).r * 0.6 + texture2D(uNoise, vec2(at.x * 0.41, at.y * 0.016)).g * 0.4;
          diffuseColor.rgb *= 0.66 * (1.0 - 0.5 * joint) * (1.0 - 0.45 * smoothstep(0.055, 0.03, length(hole)) * step(w.x, 0.05)) * (0.9 + 0.2 * fract(sin(dot(floor(g), vec2(12.7, 78.2))) * 437.5)) * mix(1.0, 0.66, smoothstep(0.46, 0.72, long1));
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.62, 0.8, 0.42), smoothstep(0.5, 0.78, texture2D(uNoise, at * 0.037).b) * 0.35); }` : ''}
        vec2 sTilt = surfRelief(4, sM) * 0.8;`)
      .replace('#include <normal_fragment_maps>', TILT);
  }, `expressway-barrier${deck === 'portal' ? '-portal' : deck ? '-deck' : ''}`);
  return lampLit(m, map);
}

/** What a face is: painted steel; ribbed sheet; a lamp, its colour is its light; plates: steel in riveted plates; stone: concrete. */
export const FACE = { steel: 0, ribs: 1, glow: 2, plates: 3, stone: 4, plain: 5 };

/** Blending for see-through things: the alpha of the picture stays as it is, it marks wet ground (js/fx/ssr.js). */
export const OVER = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor };
/**
 * One material for what is built beside and over the road. Geometry of port/build.js Steel: uv in m, colour, aSkin = FACE.
 * @param {object} o
 * @param {object|null} o.map lampMap() @param {THREE.Texture} o.noise tex.noise
 * @param {{ value: number }} o.on 1 while the lamps burn
 * @param {string} [o.key] @param {string} [o.head] @param {string} [o.light] GLSL that adds to `irradiance` (world: vAt, sWorldN)
 * @param {string} [o.more] GLSL after the colour: skins of its own (skin, vM, diffuseColor, shine) @param {object} [o.uniforms] @param {number} [o.far] depth held at the horizon (sea.js FAR_DEPTH)
 */
export function builtMaterial({ map, noise, on, key = '', head = '', light = '', more = '', uniforms = {}, far = 0, side = THREE.FrontSide }) {
  const m = matteMaterial({ vertexColors: true, side }, (s) => {
    Object.assign(s.uniforms, photos(), { uNoise: { value: noise }, uAllOn: on, uOut: power }, uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aSkin; varying float vSkin; varying vec3 vAt; varying vec2 vM;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvSkin = aSkin; vM = uv;\n${WORLD}`);
    if (far) s.vertexShader = s.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>\ngl_Position.z = min(gl_Position.z, gl_Position.w * ${far});`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform sampler2D uNoise; uniform float uAllOn, uWet; float uOn; varying float vSkin; varying vec3 vAt; varying vec2 vM;\n${POWER_GLSL}\n${SURFACE_GLSL}\n${head}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        uOn = uAllOn * powerAt(vAt.xz);
        int skin = int(vSkin + 0.5); vec3 shine = vec3(0.0); vec2 sM = vM, sTilt = vec2(0.0);
        vec3 bA = abs(facing(vAt)); vec2 wide = bA.y > 0.7 ? vAt.xz : vec2(bA.z > bA.x ? vAt.x : vAt.z, vAt.y);
        // Read before any branch: inside one a texture has no defined mip level.
        vec4 cloud = texture2D(uNoise, wide * 0.045), streak = texture2D(uNoise, wide * vec2(0.42, 0.021) + 0.31);
        vec4 old = surf(2, wide * 0.8), sheet = surf(1, vM), slab = surf(4, wide), grit = surf(4, wide.yx * 3.7 + 0.3);
        vec2 oldT = surfRelief(2, wide * 0.8), sheetT = surfRelief(1, vM), slabT = surfRelief(4, wide);
        if (skin == 2) { shine = diffuseColor.rgb * uOn; diffuseColor.rgb = min(diffuseColor.rgb, vec3(0.45)) * (vM.y < -900.0 ? 0.08 : 1.0); } // uv.y -999: a window, dark by day
        else if (skin == 4) {
          float fine = slab.g * mix(1.0, grit.g, 0.5); diffuseColor.rgb *= pow(max(fine, 0.0), 1.5) * (0.75 + 0.5 * cloud.r) * (1.0 - 0.4 * smoothstep(0.5, 0.8, streak.g) * (1.0 - bA.y)); sM = wide; sTilt = slabT * 0.8;
          diffuseColor.rgb *= 1.0 - 0.3 * uWet;
        } else if (skin == 1) { float tone = dot(sheet.rgb, vec3(0.3333)); diffuseColor.rgb *= mix(0.5, 1.12, smoothstep(0.35, 1.3, tone)) * (0.85 + 0.3 * cloud.r); sTilt = sheetT * 0.9; }
        else if (skin == 0 || skin == 3) {
          float tone = dot(old.rgb, vec3(0.3333)), bare = smoothstep(0.5, 0.25, tone) * smoothstep(0.5, 0.75, cloud.b);
          diffuseColor.rgb *= mix(1.0, 0.6 + 0.4 * tone, 0.7) * (0.86 + 0.28 * cloud.r) * (1.0 - 0.3 * smoothstep(0.55, 0.85, streak.g) * (1.0 - bA.y));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.11, 0.05, 0.022), bare * 0.55); sM = wide; sTilt = oldT * 0.35;
          if (skin == 3) {
            // Welded plates of 3 x 4 m with rows of bolts beside every joint, all gone before they are thinner than a pixel.
            vec2 size = vec2(3.0, 4.0), cell = abs(fract(vM / size) - 0.5) * size, edge = size * 0.5 - cell, px = max(fwidth(vM), vec2(1e-4));
            vec2 seam = (1.0 - smoothstep(vec2(0.012), vec2(0.012) + px, edge)) * min(vec2(1.0), 0.03 / px);
            float plate = fract(sin(dot(floor(vM / size + 0.5), vec2(12.99, 78.23))) * 4375.8); diffuseColor.rgb *= (0.93 + 0.14 * plate) * (1.0 - 0.55 * max(seam.x, seam.y));
            vec2 b = vec2(abs(edge.y - 0.16), abs(fract(vM.x / 0.24) - 0.5) * 0.24), c = vec2(abs(edge.x - 0.16), abs(fract(vM.y / 0.24) - 0.5) * 0.24);
            float bolt = max(1.0 - smoothstep(0.03, 0.045, length(b)), 1.0 - smoothstep(0.03, 0.045, length(c))) * (1.0 - smoothstep(0.02, 0.05, max(px.x, px.y)));
            diffuseColor.rgb *= 1.0 + 0.16 * bolt;
          }
        }
        ${more}`)
      .replace('#include <normal_fragment_maps>', `if (skin != 2 && skin < 5) {\n${TILT.replace('#include <normal_fragment_maps>', '')}\n}`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += shine;');
    if (light) s.fragmentShader = s.fragmentShader.replace('irradiance += uSkyLight;', `{ vec3 sWorldN = inverseTransformDirection(normal, viewMatrix);\n${light}\n}\nirradiance += uSkyLight;`);
  }, `expressway-built${key}`);
  return lampLit(m, map);
}
