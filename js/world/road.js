// Road ribbon, practice pad, curbs and the grass shoulder that hides the joint to the terrain.
import * as THREE from 'three';
import { skyLight, skyRadiance } from './matte.js';
import { PHOTOS } from './photos.js';
import { LANE } from '../track/trackDefs.js';
import { waterGLSL, SPRAY_FILM } from '../track/water.js';

const SHOULDER = 5;        // m beyond the paved edge
const CURB_LIFT = 0.035;   // curb crown above the ground

/**
 * Wetness of the whole road from the weather, 0..1 (world look's `wet`), shared by every asphalt material.
 * 0 keeps the dry look exactly; the permanent wet bend of a track has its own wetness per vertex.
 */
export const roadWet = { value: 0 };
/** Share of the road that has got the film, 0..1; under 1 it lies in patches (js/track/water.js). Read by dryingRoad() materials. */
export const roadCover = { value: 1 };
/** How wet the spray of the sea keeps its part of the road, 0..1 (js/track/water.js SPRAYED). */
export const roadSpray = { value: 0 };
/** An asphaltMaterial() on a track whose road gets wet and dries while one drives. */
export function dryingRoad(m, lanes = 4) {
  const plain = m.onBeforeCompile, key = m.customProgramCacheKey, film = 'film = clamp(uWet *';
  m.onBeforeCompile = (s, r) => {
    plain(s, r); s.uniforms.uCover = roadCover; s.uniforms.uSpray = roadSpray;
    if (!s.fragmentShader.includes(film)) throw new Error('road.js: the wet film of the road is gone');
    // Asphalt in patches is dark and hardly shines: the shine of a film would hide the patches under the mirrored sky.
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + waterGLSL(lanes)).replace(film, `float sprayed = uSpray > 0.0 && uWet * uCover < ${SPRAY_FILM.toFixed(2)} ? sprayAt(vWPos.xz) : 0.0, coverHere = max(uCover, sprayed), filmHere = sprayed > 0.0 ? max(uWet, ${SPRAY_FILM.toFixed(2)}) : uWet;
        float wetHere = roadWater(vWPos.xz, vRoad.x, nB.r, coverHere);
        float patchy = smoothstep(1.0, 0.7, coverHere);
        diffuseColor.rgb *= 1.0 - 0.5 * patchy * wetHere * smoothstep(0.0, 0.3, filmHere);
        film = clamp(filmHere * (1.0 - 0.8 * patchy) * wetHere *`);
  };
  m.customProgramCacheKey = function () { return key.call(this) + '|drying'; };
  return m;
}
/**
 * 1 while screen-space reflections run (High tier on a wet road): the asphalt then writes how much it
 * mirrors into the alpha of the scene picture (1 + amount), which js/fx/ssr.js reads as its mask.
 */
export const wetMarks = { value: 0 };

export const isPaved = (s) => s === 'asphalt' || s === 'wet' || s === 'curb' || s === 'damp' || s === 'puddle';

/**
 * Contrast of the grain's relief, and the spread of its normals at full size (measured on asphalt-n.webp; every mip
 * level keeps about 0.42 of the square of the one before).
 */
const RELIEF = 2.6, SPREAD = 0.0042;
/** Mean green of the two colour photos, linear: the shader sets the tone of the road, the photos draw on it. */
const MEAN = 0.225, OLD_MEAN = 0.11;
/** Reflectance of dry worn asphalt before patches, rubber and dust. */
const TONE = 0.118;
const f = (v) => v.toFixed(5);

/** Grid strip: `rows` × `cols` vertices written by put(i, j, out). `closed` joins last row to first. */
export function strip(rows, cols, closed, put, extra) {
  const n = rows * cols;
  const pos = new Float32Array(n * 3);
  const out = { x: 0, y: 0, z: 0, e: [0, 0, 0, 0] };
  const ext = extra ? new Float32Array(n * 4) : null;
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < cols; j++) {
      const k = i * cols + j;
      put(i, j, out);
      pos[k * 3] = out.x; pos[k * 3 + 1] = out.y; pos[k * 3 + 2] = out.z;
      if (ext) ext.set(out.e, k * 4);
    }
  }
  const last = closed ? rows : rows - 1;
  const idx = new Uint32Array(last * (cols - 1) * 6);
  let w = 0;
  for (let i = 0; i < last; i++) {
    const a = i * cols, b = ((i + 1) % rows) * cols;
    for (let j = 0; j < cols - 1; j++) {
      idx[w++] = a + j; idx[w++] = b + j; idx[w++] = a + j + 1;
      idx[w++] = a + j + 1; idx[w++] = b + j; idx[w++] = b + j + 1;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  if (extra) g.setAttribute(extra, new THREE.BufferAttribute(ext, 4));
  return g;
}

/** World-space UVs so every ground mesh shares one texture scale. */
export function worldUv(g, scale) {
  const p = g.attributes.position, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) { uv[i * 2] = p.getX(i) * scale; uv[i * 2 + 1] = p.getZ(i) * scale; }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

/** Normals from the track's own height field: smooth and identical on all ground meshes. */
export function fieldNormals(g, track) {
  const p = g.attributes.position, n = new Float32Array(p.count * 3), out = { x: 0, y: 1, z: 0 };
  for (let i = 0; i < p.count; i++) {
    track.normalAt(p.getX(i), p.getZ(i), out);
    n[i * 3] = out.x; n[i * 3 + 1] = out.y; n[i * 3 + 2] = out.z;
  }
  g.setAttribute('normal', new THREE.BufferAttribute(n, 3));
  return g;
}

/**
 * Asphalt material. Attribute aRoad = (lateral, dist, halfWidth, wet); halfWidth > 500 marks the pad,
 * where lateral and dist are the distances to the nearest pad edges instead.
 * Photos are laid in world metres and read in the shader (7 textures with noise, sky and shadow map): the grain at its
 * own size without its blotches, which would repeat every 4 m, and the blotches once more over 17 m.
 * lanes: an expressway with so many lanes (TrackDef.lanes): lines beside and dashes between them, no start line and grid.
 */
export function asphaltMaterial(tex, noise, length, finish = -1e6, center = 0, lanes = 0) {
  const m = new THREE.MeshStandardMaterial({ roughness: 1 });
  m.onBeforeCompile = (s) => {
    s.uniforms.tRoad = { value: tex.map };
    s.uniforms.tRoadN = { value: tex.normalMap };
    s.uniforms.tOld = { value: tex.old };
    s.uniforms.tOldN = { value: tex.oldNormal };
    s.uniforms.uNoise = { value: noise };
    s.uniforms.uLength = { value: length };
    s.uniforms.uFinish = { value: finish };
    s.uniforms.uCenter = { value: center };
    s.uniforms.uSkyLight = skyLight;
    s.uniforms.uSkyRadiance = skyRadiance;
    s.uniforms.uWet = roadWet;
    s.uniforms.uWetMarks = wetMarks;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec4 aRoad;
        varying vec4 vRoad;
        varying vec3 vWPos;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vRoad = aRoad;
        vWPos = (modelMatrix * vec4(position, 1.0)).xyz;`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D uNoise;
        uniform float uLength;
        uniform vec3 uSkyLight, uSkyRadiance;
        uniform float uFinish, uCenter, uWet, uWetMarks;
        uniform sampler2D tRoad, tRoadN, tOld, tOldN;
        varying vec4 vRoad;
        varying vec3 vWPos;
        float puddle = 0.0;
        float wetness = 0.0;
        float film = 0.0;
        float rough = 0.93;      // of the dry surface
        float mip = 0.0;         // mip level the grain is read at
        vec2 relief = vec2(0.0); // slope of the surface along world x and z
        // Painted bar of half width w around 0, antialiased and fading out when thinner than a pixel.
        float bar(float x, float w) {
          float aa = max(fwidth(x), 1e-4);
          return (1.0 - smoothstep(w - aa * 0.7, w + aa * 0.7, abs(x))) * min(1.0, 2.0 * w / aa);
        }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        vec4 nA = texture2D(uNoise, vWPos.xz * 0.011);
        vec4 nB = texture2D(uNoise, vWPos.xz * 0.071);
        vec4 nC = texture2D(uNoise, vWPos.xz * 0.31);
        vec2 uvA = vWPos.xz * ${f(1 / PHOTOS.asphalt.size[0])};
        vec2 ax = dFdx(uvA), ay = dFdy(uvA);
        // The sampler reads up to 8 times along the long side of a pixel's footprint.
        float major = max(dot(ax, ax), dot(ay, ay)), area = abs(ax.x * ay.y - ax.y * ay.x);
        mip = max(0.0, log2(1024.0 * max(sqrt(major) / 8.0, area / max(sqrt(major), 1e-9))));
        // Both wide reads name their mip level, so they cost one plain read each.
        float wide = log2(1024.0 * sqrt(major));
        float grain = texture2D(tRoad, uvA).g / textureLod(tRoad, uvA, max(5.0, wide)).g;
        grain = mix(grain, 1.0, smoothstep(3.0, 6.0, mip));
        vec3 blotch = textureLod(tRoad, vec2(uvA.x * 0.21 + uvA.y * 0.1, uvA.y * 0.21 - uvA.x * 0.1), max(5.0, wide - 2.1)).rgb / ${f(MEAN)};
        vec3 pack = texture2D(tRoadN, uvA).rgb;
        relief = (pack.rg * 2.0 - 1.0) * ${f(RELIEF)};
        rough = pack.b;
        diffuseColor.rgb = ${f(TONE)} * pow(max(blotch, 0.0), vec3(1.6)) * pow(grain, 2.0) * (0.74 + 0.34 * nA.r + 0.18 * nB.g);
        float paint = 0.0;
        vec3 paintColor = vec3(0.80, 0.79, 0.75);
        if (vRoad.z < 500.0) {
          float lat = vRoad.x, hw = vRoad.z;
          float d = vRoad.y > uLength * 0.5 ? vRoad.y - uLength : vRoad.y;
          // Rubbered-in driving line, and on a mountain road the two wheel tracks of each lane: darker and smoother.
          float groove = exp(-pow((abs(lat) - hw * 0.26) / (hw * 0.30), 2.0)) * (0.55 + 0.45 * nB.r);
          float side = (abs(abs(lat) - hw * 0.47) - 0.76) / 0.34;
          float tracks = uCenter * exp(-side * side) * (0.6 + 0.4 * nA.a);
          diffuseColor.rgb *= (1.05 - 0.2 * groove) * (1.0 - 0.2 * tracks);
          rough -= 0.05 * groove + 0.09 * tracks;
          relief *= 1.0 - 0.3 * tracks;
          // Dust and rotted leaves gather toward the edge, in tongues.
          float dust = smoothstep(hw - 1.5, hw + 0.1, abs(lat) + 0.9 * (nB.a - 0.5) + 0.3 * (nC.b - 0.5));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.135, 0.112, 0.082) * (0.55 + 0.9 * nC.r) * grain, dust * 0.7);
          rough = mix(rough, 0.97, dust);
          // Long construction seam.
          diffuseColor.rgb *= 1.0 - 0.45 * bar(lat + 0.12 * (nB.b - 0.5), 0.018);
          paint = bar(abs(lat) - (hw - 0.42), 0.075);
          if (uCenter > 0.5) {
            // Mountain road: repair patches of newer, darker asphalt with a sealed seam around them.
            vec2 pq = vec2(lat / 2.6, d / 7.5);
            vec2 cell = floor(pq), f = pq - cell;
            vec4 h = texture2D(uNoise, (cell + 0.5) * 0.173);
            float lim = 0.62 + 0.3 * h.g;
            float inPatch = step(0.66, h.r) * step(0.08, f.x) * step(f.x, 0.92) * step(0.1, f.y) * step(f.y, lim);
            float seam = step(0.66, h.r) * max(bar(f.x - 0.08, 0.01) + bar(f.x - 0.92, 0.01), bar(f.y - 0.1, 0.008) + bar(f.y - lim, 0.008))
              * step(0.07, f.x) * step(f.x, 0.93) * step(0.09, f.y) * step(f.y, lim + 0.01);
            diffuseColor.rgb *= mix(1.0, 0.62 + 0.2 * h.b, inPatch) * (1.0 - 0.55 * min(1.0, seam));
            // Old stretches: cracked photo asphalt, laid along the road. Read only where it shows.
            float old = smoothstep(0.5, 0.65, nA.g + 0.25 * (nB.g - 0.5)) * (1.0 - inPatch);
            vec2 uvO = vec2(lat + 0.7 * (nB.b - 0.5) + 0.5, d) * ${f(1 / PHOTOS.asphaltOld.size[0])};
            vec2 ox = dFdx(uvO), oy = dFdy(uvO), px = dFdx(vWPos.xz), py = dFdy(vWPos.xz);
            if (old > 0.01) {
              // Neighbouring strips use other cracks. A real joint runs between them, so the seam may show.
              uvO.y += 0.37 * floor(uvO.x);
              vec3 c = textureGrad(tOld, uvO, ox, oy).rgb / ${f(OLD_MEAN)};
              vec2 n = textureGrad(tOldN, uvO, ox, oy).rg * 2.0 - 1.0;
              // Slope along the road's own axes -> world axes, from how lateral and distance change over the screen.
              float det = px.x * py.y - px.y * py.x;
              vec2 across = vec2(ox.x * py.y - oy.x * px.y, oy.x * px.x - ox.x * py.x) / (abs(det) > 1e-12 ? det : 1.0);
              across /= max(length(across), 1e-6);
              float hand = sign(det) * sign(ox.x * oy.y - ox.y * oy.x);
              old = clamp(old * 1.5 + (0.5 - c.g * 0.5) * (1.0 - old), 0.0, 1.0);
              diffuseColor.rgb = mix(diffuseColor.rgb, ${f(TONE)} * 0.86 * pow(c, vec3(1.1)) * (0.8 + 0.4 * nB.r) * (1.0 - 0.2 * tracks), old);
              relief = mix(relief, (across * n.x + vec2(-across.y, across.x) * hand * n.y) * 1.7, old);
              rough = mix(rough, 0.95 - 0.07 * tracks, old);
              grain = mix(grain, c.g, old);
            }
            // Painted lines wear off along the wheel tracks and the centre.
            paintColor = vec3(0.78, 0.77, 0.72);
          }
          // Start line: three rows of checks, and a bar in front of the grid boxes.
          float inside = 1.0 - step(hw - 0.36, abs(lat));
          if (abs(d) < 1.4) {
            float band = bar(d, 0.75) * inside;
            vec2 q = vec2(lat, d + 0.75) / 0.5;
            vec2 fw = max(fwidth(q), vec2(1e-3));
            vec2 tri = (abs(fract((q - 0.5 * fw) * 0.5) - 0.5) - abs(fract((q + 0.5 * fw) * 0.5) - 0.5)) / (0.5 * fw);
            float chk = 0.5 - 0.5 * tri.x * tri.y;
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.03), band * 0.85);
            paint = max(paint * (1.0 - band), band * chk);
          }
          // Finish line of a pass: one band of checks.
          float df = d - uFinish;
          if (abs(df) < 1.4) {
            float band = bar(df, 0.75) * inside;
            vec2 q = vec2(lat, df + 0.75) / 0.5;
            vec2 fw = max(fwidth(q), vec2(1e-3));
            vec2 tri = (abs(fract((q - 0.5 * fw) * 0.5) - 0.5) - abs(fract((q + 0.5 * fw) * 0.5) - 0.5)) / (0.5 * fw);
            float chk = 0.5 - 0.5 * tri.x * tri.y;
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.03), band * 0.85);
            paint = max(paint * (1.0 - band), band * chk);
          }
          // Mountain road: dashed centre line.
          paint = max(paint, uCenter * bar(lat, 0.06) * step(fract(d / 12.0), 0.45) * step(2.0, abs(df)) * step(2.0, abs(d))
            * (0.45 + 0.55 * smoothstep(0.3, 0.7, nB.a)));
          float box = bar(d + 7.0, 0.07) * (1.0 - step(1.35, abs(abs(lat) - hw * 0.42)));
          box = max(box, bar(abs(abs(lat) - hw * 0.42) - 1.35, 0.05) * step(-8.6, d) * step(d, -7.0));
          paint = max(paint, box);
        } else if (vRoad.z < 2000.0) {
          // Practice pad: border line, two circles joined into a figure eight, parking bays.
          vec2 p = vRoad.xy, half2 = vec2(vRoad.z - 1000.0, vRoad.w < -0.5 ? -vRoad.w - 1.0 : 40.0);
          float edge = min(half2.x - abs(p.x), half2.y - abs(p.y));
          paint = bar(edge - 1.0, 0.08);
          vec2 c = half2.x > half2.y ? vec2(abs(p.x) - 17.0, p.y) : vec2(p.x, abs(p.y) - 17.0);
          float r = length(c);
          paint = max(paint, bar(r - 16.0, 0.07) * step(0.35, fract(atan(c.y, c.x) * 16.0 / 6.2832 * 1.0)));
          paint = max(paint, bar(r - 0.5, 0.06));
          diffuseColor.rgb *= 0.95 + 0.1 * nB.r;
        }
        // Paint is chipped where it is old, breaks open with the cracks and lies smooth over the rest.
        paint *= (0.5 + 0.5 * smoothstep(0.2, 0.5, nC.r + 0.3 * nB.b + 0.7 * (grain - 1.0))) * smoothstep(0.2, 0.6, grain);
        diffuseColor.rgb = mix(diffuseColor.rgb, paintColor * (0.8 + 0.2 * grain), paint * 0.9);
        relief *= 1.0 - 0.6 * paint;
        wetness = clamp(vRoad.w, 0.0, 1.0);
        wetness = smoothstep(0.15, 0.75, wetness + (nB.r - 0.5) * 0.7 * (1.0 - abs(wetness * 2.0 - 1.0)));
        puddle = wetness * smoothstep(0.47, 0.60, nB.g * 0.62 + nA.b * 0.38 + 0.05 * (nC.g - 0.5));
        diffuseColor.rgb *= mix(1.0, 0.40, wetness) * mix(1.0, 0.72, puddle);
        // Weather: a water film over the whole road, patchy where the surface is rougher.
        film = clamp(uWet * (0.85 + 0.6 * (nB.r - 0.5)), 0.0, 1.0);
        diffuseColor.rgb *= mix(1.0, 0.42, film * (1.0 - wetness));
        wetness = max(wetness, film * 0.8);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(rough, 0.6, paint * 0.8);
        roughnessFactor = mix(roughnessFactor, 0.27, wetness);
        roughnessFactor = mix(roughnessFactor, 0.045, puddle);
        roughnessFactor = mix(roughnessFactor, 0.1 + 0.12 * nC.g, film * 0.92);
        // Water fills the grain. What the mip levels average out of the relief comes back as roughness, so the road
        // neither sparkles nor turns into a mirror in the distance.
        float fill = 1.0 - max(max(wetness * 0.55, film * 0.75), puddle * 0.97);
        relief *= fill;
        float lost = 2.0 * ${f(SPREAD * RELIEF * RELIEF)} * fill * fill * (1.0 - exp2(-1.25 * mip));
        roughnessFactor = sqrt(sqrt(min(1.0, pow(roughnessFactor, 4.0) + lost)));`)
      // Sky light is the same constant dry and wet, so water only ever darkens the road. Dry asphalt is too rough to
      // mirror anything: the costly lookup is for water alone.
      .replace('#include <lights_fragment_maps>', `
        iblIrradiance += uSkyLight;
        vec3 skyward = uSkyRadiance;
        #ifdef USE_ENVMAP
          if (wetness > 0.01) {
            vec3 sky = getIBLRadiance(geometryViewDir, geometryNormal, material.roughness);
            // The sky map holds a sun too, which no tree hides and which a damp road smears over a whole lane. The sun
            // lamp makes the glint; of the one in the map only a hint stays.
            float peak = max(max(sky.r, sky.g), max(sky.b, 1e-4));
            float most = mix(1.2, 2.0 * max(uSkyRadiance.r, uSkyRadiance.b), smoothstep(0.15, 0.5, material.roughness));
            sky *= min(1.0, (most + 0.15 * (peak - most)) / peak);
            skyward = mix(skyward, sky, smoothstep(0.0, 0.3, wetness));
          }
        #endif
        radiance += skyward;`)
      .replace('#include <normal_fragment_maps>', `
        normal = normalize(normal + (viewMatrix * vec4(relief.x, 0.0, relief.y, 0.0)).xyz);`)
      .replace('#include <dithering_fragment>', `#include <dithering_fragment>
        if (uWetMarks > 0.5) gl_FragColor.a = 1.0 + clamp(max(wetness, puddle), 0.0, 1.0) * (1.0 - roughnessFactor);`);
  };
  if (lanes) {
    const plain = m.onBeforeCompile, reach = f(lanes * LANE / 2);
    m.onBeforeCompile = (s) => {
      plain(s);
      const cut = (from, to, by) => {
        const a = s.fragmentShader.indexOf(from), b = s.fragmentShader.indexOf(to, a);
        if (a < 0 || b < 0) throw new Error('road.js: the lane lines have lost their place in the shader');
        s.fragmentShader = s.fragmentShader.slice(0, a) + by + s.fragmentShader.slice(b);
      };
      cut('float groove = exp(', 'rough -= 0.05 * groove', `float inLane = abs(fract((lat + ${reach}) / ${f(LANE)}) - 0.5) * ${f(LANE)};
          float side = (inLane - 0.78) / 0.3;
          float tracks = exp(-side * side) * (0.6 + 0.4 * nA.a) * step(abs(lat), ${reach});
          float groove = 0.0;
          diffuseColor.rgb *= 1.0 - 0.17 * tracks;
          `);
      cut('paint = bar(abs(lat) - (hw - 0.42), 0.075);', 'if (uCenter > 0.5)', `paint = bar(abs(lat) - ${reach}, 0.09);
          // Dashes of 8 m with gaps of 12 m between the lanes.
          float line = abs(fract(lat / ${f(LANE)} + ${lanes % 2 ? '0.0' : '0.5'}) - 0.5) * ${f(LANE)};
          paint = max(paint, bar(line, 0.075) * step(fract(d / 20.0), 0.4) * step(abs(lat), ${f(lanes * LANE / 2 - LANE / 2)}));
          `);
      cut('// Start line: three rows', '} else if (vRoad.z < 2000.0) {', '');
    };
  }
  m.customProgramCacheKey = () => (lanes ? `driftline-asphalt-${lanes}` : 'driftline-asphalt');
  return m;
}

function curbTexture() {
  const c = document.createElement('canvas');
  c.width = 8; c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#e4dfd4'; g.fillRect(0, 0, 8, 256);
  g.fillStyle = '#b3201d'; g.fillRect(0, 0, 8, 128);
  g.fillStyle = 'rgba(30,25,20,0.35)';
  g.fillRect(0, 0, 8, 3); g.fillRect(0, 127, 8, 3);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

/** Inner and outer offset of the curb beyond each side of every track point, or null. */
function scanCurbs(track) {
  const n = track.points.length;
  const sides = [new Array(n).fill(null), new Array(n).fill(null)];
  track.points.forEach((p, i) => {
    for (let s = 0; s < 2; s++) {
      const dir = s ? -1 : 1, half = p.width / 2;
      let a = null, b = null;
      for (let o = -1.5; o <= 3; o += 0.1) {
        const l = (half + o) * dir;
        if (track.surfaceAt(p.x + p.nx * l, p.z + p.nz * l) === 'curb') { if (a === null) a = o; b = o; }
      }
      if (a !== null && b - a > 0.15) sides[s][i] = [a - 0.05, b + 0.05];
    }
  });
  return sides;
}

/** Build all paved surfaces. Returns the meshes, disposables and helpers the terrain needs. surface: the road's own material (a port, port/materials.js). */
export function createRoad(scene, track, tex, shoulderMaterial, shoulderAttr, surface = null) {
  const pts = track.points, n = pts.length, closed = track.closed;
  const group = new THREE.Group();
  const open = !closed;
  const mat = surface ?? (open
    ? asphaltMaterial(tex.asphalt, tex.noise, 1e6, track.length - track.startDist, 1)
    : asphaltMaterial(tex.asphalt, tex.noise, track.length));
  const trash = [mat];
  const add = (g, m, order, shadow = true) => {
    const mesh = new THREE.Mesh(g, m);
    mesh.receiveShadow = shadow;
    mesh.renderOrder = order;
    group.add(mesh);
    trash.push(g);
    return mesh;
  };

  // Wetness along the track, blurred so the dry line fades over a few metres.
  const wet = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let w = 0, c = 0;
    for (let k = -5; k <= 5; k++) {
      const j = closed ? (i + k + n) % n : Math.min(n - 1, Math.max(0, i + k));
      w += pts[j].surface === 'wet' ? 1 : 0;
      c++;
    }
    wet[i] = w / c;
  }

  // Split the ribbon into chunks for frustum culling.
  const COLS = 13, CHUNK = 120;
  mat.polygonOffset = true;
  mat.polygonOffsetFactor = -2;
  mat.polygonOffsetUnits = -2;
  const segs = closed ? n : n - 1;
  for (let start = 0; start < segs; start += CHUNK) {
    const rows = Math.min(CHUNK, segs - start) + 1;
    const g = strip(rows, COLS, false, (i, j, o) => {
      const p = pts[(start + i) % n];
      const lat = (j / (COLS - 1) * 2 - 1) * (p.width / 2 + 0.04);
      o.x = p.x + p.nx * lat; o.z = p.z + p.nz * lat;
      o.y = track.heightAt(o.x, o.z);
      o.e[0] = lat;
      o.e[1] = open ? p.dist - track.startDist : start + i >= n ? track.length : p.dist;
      o.e[2] = p.width / 2;
      o.e[3] = wet[(start + i) % n];
    }, 'aRoad');
    add(fieldNormals(g, track), mat, -1);
  }

  // Flat paved rectangles: the practice pad with its markings, and the way from the road to the pad.
  const flats = [track.pad, track.entrance].filter(Boolean);
  const flatMat = asphaltMaterial(tex.asphalt, tex.noise, track.length);
  flatMat.polygonOffset = true;
  flatMat.polygonOffsetFactor = -1;
  flatMat.polygonOffsetUnits = -1;
  trash.push(flatMat);
  for (const r of flats) {
    const w = r.maxX - r.minX, d = r.maxZ - r.minZ, marked = r === track.pad;
    const cx = (r.minX + r.maxX) / 2, cz = (r.minZ + r.maxZ) / 2;
    const rows = Math.ceil(d / 2) + 1, cols = Math.ceil(w / 2) + 1;
    const g = strip(rows, cols, false, (i, j, o) => {
      o.x = r.minX + (j / (cols - 1)) * w;
      o.z = r.minZ + (i / (rows - 1)) * d;
      o.y = track.heightAt(o.x, o.z);
      o.e[0] = o.x - cx; o.e[1] = o.z - cz; o.e[2] = marked ? 1000 + w / 2 : 3000; o.e[3] = -1 - d / 2;
    }, 'aRoad');
    add(fieldNormals(g, track), flatMat, -1);
  }

  // Curbs: raised profile with a steep inner and outer flank.
  const curbs = scanCurbs(track);
  const curbTex = curbTexture();
  const curbMat = new THREE.MeshStandardMaterial({ map: curbTex, roughness: 0.62, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  trash.push(curbMat, curbTex);
  const PROFILE = [[0, 0.004], [0.12, 0.6], [0.3, 1], [0.7, 1], [0.9, 0.7], [1, -0.4]];
  for (let s = 0; s < 2; s++) {
    const side = curbs[s], dir = s ? -1 : 1;
    let first = 0;
    if (closed) { while (first < n && side[first]) first++; if (first === n) first = 0; }
    let run = [];
    const flush = () => {
      if (run.length >= 4) {
        const list = run;
        const g = strip(list.length, PROFILE.length, false, (i, j, o) => {
          const p = pts[list[i]];
          const [a, b] = side[list[i]];
          const taper = Math.min(1, Math.min(i, list.length - 1 - i) / 4);
          const [u, h] = PROFILE[dir > 0 ? j : PROFILE.length - 1 - j];
          const l = (p.width / 2 + a + (b - a) * u) * dir;
          o.x = p.x + p.nx * l; o.z = p.z + p.nz * l;
          o.y = track.heightAt(o.x, o.z) + 0.004 + h * CURB_LIFT * taper;
          o.e[0] = u; o.e[1] = list[0] <= list[i] ? list[i] - list[0] : list[i] + n - list[0];
        }, 'aTmp');
        const e = g.attributes.aTmp, uv = new Float32Array(e.count * 2);
        for (let k = 0; k < e.count; k++) { uv[k * 2] = e.getX(k); uv[k * 2 + 1] = e.getY(k) / 3; }
        g.deleteAttribute('aTmp');
        g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
        g.computeVertexNormals();
        add(g, curbMat, -2);
      }
      run = [];
    };
    for (let k = 0; k < n; k++) {
      const i = (first + k) % n;
      if (side[i]) run.push(i); else flush();
    }
    flush();
  }

  // Shoulders: same material as the terrain, following the height field at 1 m resolution.
  const OFF = [0, 0.5, 1.2, 2.2, 3.6, SHOULDER];
  const shoulderY = (x, z, j) => {
    const h = track.heightAt(x, z);
    if (j > 0 && !track.def?.paved && isPaved(track.surfaceAt(x, z))) return h - 0.1; // a pad lies there
    return h + (j === 0 ? -0.03 : j === OFF.length - 1 ? -0.14 : 0.03);
  };
  const putAttr = (g) => { shoulderAttr(g); worldUv(g, 0.25); fieldNormals(g, track); return g; };
  for (let s = 0; s < 2 && !surface; s++) { // a port: the yard goes right up to the road
    const dir = s ? -1 : 1;
    const g = strip(n, OFF.length, closed, (i, j, o) => {
      const p = pts[i], c = curbs[s][i];
      const k = dir > 0 ? j : OFF.length - 1 - j;
      const l = (p.width / 2 + (c ? Math.max(0, c[1] - 0.04) : 0) + OFF[k]) * dir;
      o.x = p.x + p.nx * l; o.z = p.z + p.nz * l;
      o.y = shoulderY(o.x, o.z, k);
    });
    add(putAttr(g), shoulderMaterial, 0);
  }
  for (const pad of flats) {
    // Ring around each flat, same trick. Entries are [x, z, outward angle], direction = (sin, cos).
    const ring = [], H = Math.PI / 2;
    const corner = (x, z, from) => { for (let k = 0; k <= 4; k++) ring.push([x, z, from - (k / 4) * H]); };
    const edge = (x1, z1, x2, z2, angle) => {
      const m = Math.ceil(Math.hypot(x2 - x1, z2 - z1) / 2);
      for (let k = 1; k < m; k++) ring.push([x1 + (x2 - x1) * k / m, z1 + (z2 - z1) * k / m, angle]);
    };
    corner(pad.maxX, pad.minZ, 2 * H);
    edge(pad.maxX, pad.minZ, pad.maxX, pad.maxZ, H);
    corner(pad.maxX, pad.maxZ, H);
    edge(pad.maxX, pad.maxZ, pad.minX, pad.maxZ, 0);
    corner(pad.minX, pad.maxZ, 0);
    edge(pad.minX, pad.maxZ, pad.minX, pad.minZ, -H);
    corner(pad.minX, pad.minZ, -H);
    edge(pad.minX, pad.minZ, pad.maxX, pad.minZ, 2 * H);
    const g = strip(ring.length, OFF.length, true, (i, j, o) => {
      const [x, z, angle] = ring[i];
      o.x = x + Math.sin(angle) * OFF[j]; o.z = z + Math.cos(angle) * OFF[j];
      o.y = shoulderY(o.x, o.z, j);
    });
    add(putAttr(g), shoulderMaterial, 0);
  }

  scene.add(group);
  return {
    group, curbs,
    /** Wet curbs shine: their roughness follows the road wetness 0..1. */
    setWet(w) { curbMat.roughness = 0.62 - 0.4 * Math.min(1, Math.max(0, w)); },
    dispose() { scene.remove(group); for (const t of trash) t.dispose(); },
  };
}
