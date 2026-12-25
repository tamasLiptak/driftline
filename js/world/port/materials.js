// Surfaces of the port. Ground: the asphalt material (road.js) turned into concrete slabs. Everything that stands on it shares one
// steel material: the attribute aSkin says what a face is (SKIN). Lamp light comes from the light map (light.js).
import * as THREE from 'three';
import { asphaltMaterial, roadWet } from '../road.js';
import { matteMaterial, skyRadiance } from '../matte.js';
import { photo, flatStandIn, flatNormal } from '../photos.js';
import { PORT_LIGHT_GLSL, lightsWithoutLamps, lightsGlossOnly } from './light.js';
import { COMPANIES, markSheet, markUv, restMarks } from './brands.js';
import { restSurfaces, portSurfaces, SURFACE_GLSL } from './surfaces.js';

/** paint: painted steel. ribs: corrugated sheet, uv.x across the ribs in m. glow: a lamp, its colour is its light. windows: rows of panes, uv in m. text: a cut-out from the lettering sheet. stone: concrete, no rust. brick. house: brick with rows of windows, uv in cells of 2.6 x 3.3. mesh: wire fence. shop: a lit room behind glass, uv in m from its middle, colour: its light. pane: glass of a house window, uv the same, colour.r: a number 0..1 for what is behind it.
 *  mark: a picture of brands.js, cut out; brighter than white it shines. wall: the same as old paint on brick. flame: glass around a small flame, uv -1..1. */
export const SKIN = { paint: 0, ribs: 1, glow: 2, windows: 3, text: 4, box: 5, stone: 6, brick: 7, house: 8, mesh: 9, shop: 10, pane: 11, mark: 12, wall: 13, flame: 14, car: 15, decal: 16 };

/** Plain lettering; everything with a face of its own is in brands.js. */
export const WORDS = ['AOKAGE MARU', '1  2  3  4', 'BERTH 7'], WORD = { ship: 0, cranes: 1, berth: 2 };
const ROWS = WORDS.length;
/** Share of a row's width its text fills, for the size of a sign: [u0, v0, u1, v1]. */
export function wordUv(i, from = 0, to = 1) { return [from, 1 - (i + 0.94) / ROWS, to, 1 - (i + 0.06) / ROWS]; }

let sheet = null;
/** White letters on black, one word per row, shared by every world. */
function lettering() {
  if (sheet) return sheet;
  const c = document.createElement('canvas'), W = 2048, H = ROWS * 128;
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.filter = 'blur(1.6px)'; // soft edges make a smooth outline when the picture is enlarged
  WORDS.forEach((t, i) => {
    g.font = `${i % 3 === 1 ? 'italic ' : ''}800 112px "Barlow Condensed", "Arial Narrow", Arial, sans-serif`;
    const w = g.measureText(t).width, k = Math.min(2.8, (W * 0.94) / Math.max(1, w));
    g.save(); g.translate(W / 2, (i + 0.53) * 128); g.scale(k, 1); g.fillText(t, 0, 0); g.restore();
  });
  sheet = new THREE.CanvasTexture(c);
  sheet.anisotropy = 4;
  return sheet;
}
/** The port is gone: what its worlds share leaves the graphics memory and stays ready to come back. */
export function restShared() { sheet?.dispose(); restMarks(); restSurfaces(); }

/**
 * Colour of a container as an instance colour that also says whose it is: company (COMPANIES), or three more for the rows of the
 * yard's name, or -1 for nobody. It hides in steps of the red channel far too small to see.
 */
export function ownedColor([r, g, b], company = -1) { return new THREE.Color((Math.floor(r * 256) + (company + 1) / 16) / 256, g, b); }
const YARD = markUv('yard'), rows = [0, 1, 2].map((k) => { const [a, b, c, d] = YARD, h = (d - b) / 3; return [a, d - (k + 1) * h, c, d - k * h]; });
const LOGOS = [...COMPANIES.map(markUv), ...rows].map((v) => new THREE.Vector4(...v)), CODES = new THREE.Vector4(...markUv('codes'));

/** Inside the hall over the road: dry floor, little daylight. uHall: middle x, z, direction x, z of its long side; uHallHalf: half length, half width, height of the eave (dock.js ROOF). */
export const HALL_GLSL = /* glsl */`
  uniform vec4 uHall; uniform vec3 uHallHalf;
  float indoors(vec3 p) {
    vec2 d = p.xz - uHall.xy, a = abs(vec2(dot(d, uHall.zw), dot(d, vec2(-uHall.w, uHall.z)))), q = a - uHallHalf.xy;
    return p.y > uHallHalf.z + 3.4 * (1.0 - a.y / (uHallHalf.y + 0.8)) - 0.07 ? 0.0 : (1.0 - smoothstep(-7.0, 2.0, q.x)) * step(q.y, 0.45);
  }`;

const oldAsphalt = (normal) => photo('asphaltOld', { normal, standIn: normal ? flatNormal : flatStandIn('#5c5c5c') });
const surfaces = () => { const s = portSurfaces(); return { uSurf: { value: s.colour }, uSurfN: { value: s.relief } }; };

/**
 * Road (attribute aRoad as in road.js): cast concrete along the quay, the terminal and the dock, worn asphalt in town, at the railway, the
 * refinery and the sea; and the concrete yard (aRoad.z > 2000), wet like the asphalt.
 * cut: map of where the flat yard (aRoad.z > 3500) leaves room for the road and its banked edges (port.js edgeGround).
 * @param {object} tex the world's textures
 * @param {{ uniforms: object }} light bakeLamps
 */
export function groundMaterial(tex, light, length, hall, cut = null) {
  const m = asphaltMaterial(tex.asphalt, tex.noise, length), asphalt = m.onBeforeCompile;
  m.onBeforeCompile = (s, r) => {
    asphalt(s, r);
    Object.assign(s.uniforms, light.uniforms, hall, surfaces());
    if (cut) { s.uniforms.uCut = { value: cut.map }; s.uniforms.uCutAt = { value: cut.at }; }
    s.uniforms.tOld = { value: oldAsphalt(false) };
    s.uniforms.tOldN = { value: oldAsphalt(true) };
    const put = (a, b) => { if (!s.fragmentShader.includes(a)) throw new Error(`port ground: ${a}`); s.fragmentShader = s.fragmentShader.replace(a, b); };
    put('varying vec4 vRoad;', `varying vec4 vRoad;\n${cut ? 'uniform sampler2D uCut; uniform vec4 uCutAt;' : ''}${SURFACE_GLSL}${PORT_LIGHT_GLSL}${HALL_GLSL}`);
    put('vec3 paintColor = vec3(0.80, 0.79, 0.75);', /* glsl */`vec3 paintColor = vec3(0.80, 0.79, 0.75);
        bool yard = vRoad.z > 2000.0;
        ${cut ? 'if (vRoad.z > 3500.0 && texture2D(uCut, (vWPos.xz - uCutAt.xy) * uCutAt.zw).r > 0.5) discard;' : ''}
        {
          float far = smoothstep(3.0, 6.5, mip);
          // Where the road is asphalt; a sealed joint runs across at every change.
          float away = 1e3, tar = 0.0;
          if (!yard) {
            float d = vRoad.y;
            tar = step(962.0, d) * step(d, 1830.0) + step(2200.0, d) * step(d, 2620.0);
            away = min(min(abs(d - 962.0), abs(d - 1830.0)), min(abs(d - 2200.0), abs(d - 2620.0)));
          }
          vec3 old = texture2D(tOld, vWPos.xz / 3.0 + 0.1 * nA.rg).rgb / 0.11;
          if (tar > 0.5) {
            // Asphalt: old stretches full of cracks, and newer, darker patches where pipes were laid.
            vec2 pq = vec2(vRoad.x / 3.1, vRoad.y / 9.0), cell = floor(pq), pf = pq - cell; vec4 own = texture2D(uNoise, (cell + 0.5) * 0.173);
            float lim = 0.5 + 0.4 * own.g, hit = step(0.62, own.r), inPatch = hit * step(0.06, pf.x) * step(pf.x, 0.94) * step(0.06, pf.y) * step(pf.y, lim);
            float seam = hit * max(max(bar(pf.x - 0.06, 0.008), bar(pf.x - 0.94, 0.008)), max(bar(pf.y - 0.06, 0.004), bar(pf.y - lim, 0.004))) * step(0.05, pf.x) * step(pf.x, 0.95) * step(0.05, pf.y) * step(pf.y, lim + 0.01);
            float worn = smoothstep(0.42, 0.6, nA.g + 0.3 * (nB.g - 0.5)) * (1.0 - inPatch);
            diffuseColor.rgb = mix(diffuseColor.rgb, 0.1 * pow(old, vec3(1.25)) * (0.75 + 0.5 * nB.r), worn * (1.0 - 0.6 * far));
            diffuseColor.rgb *= mix(1.0, 0.6 + 0.25 * own.b, inPatch) * (1.0 - 0.6 * min(1.0, seam)) * (0.62 + 0.5 * nA.r);
            grain = mix(grain, old.g, worn * (1.0 - far));
            float oil = smoothstep(0.62, 0.86, nB.a * 0.55 + nC.g * 0.25 + nA.g * 0.28);
            diffuseColor.rgb *= 1.0 - 0.4 * oil; rough -= 0.25 * oil;
          } else {
            // Cast slabs of 5 m, each with its own tone; tar in the joints, some slabs cracked through.
            vec2 slab = vWPos.xz / 5.0, cell = floor(slab); vec4 own = texture2D(uNoise, (cell + 0.5) * 0.137);
            vec4 slabs = surf(4, vWPos.xz), grit = surf(4, vWPos.zx * 4.3 + 0.7);
            float fine = mix(slabs.g * mix(1.0, grit.g, 0.75), 1.0, far * 0.6);
            vec3 tint = mix(vec3(1.0, 0.955, 0.87), vec3(0.92, 0.97, 1.0), own.g);
            diffuseColor.rgb = (yard ? 0.125 : 0.1) * tint * pow(max(fine, 0.0), 2.0) * (0.42 + 0.62 * nA.r + 0.4 * nB.g) * (0.84 + 0.34 * own.r);
            vec2 e = (fract(slab + 0.5) - 0.5) * 5.0 + 0.03 * (nC.rg - 0.5);
            float joint = max(bar(e.x, 0.014 + 0.012 * own.b), bar(e.y, 0.014 + 0.012 * own.a)), crack = smoothstep(0.62, 0.22, old.g) * smoothstep(0.5, 0.72, own.b + 0.4 * (nB.b - 0.5)) * (1.0 - far);
            diffuseColor.rgb *= (1.0 - 0.75 * joint) * (1.0 - 0.7 * crack);
            // Oil, and water marks that never dry out.
            float oil = smoothstep(0.58, 0.84, nB.a * 0.55 + nC.g * 0.25 + nA.g * 0.28);
            diffuseColor.rgb *= 1.0 - 0.55 * oil;
            relief = (surfRelief(4, vWPos.xz) * 0.6 + surfRelief(4, vWPos.zx * 4.3 + 0.7).yx * 0.35) * (1.0 - far);
            rough = 0.9 - 0.35 * oil;
            grain = mix(1.0, fine, 0.5);
          }
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.02), bar(away, 0.09));
          // Dirt gathers where stacks and houses keep the rain and the brooms away.
          diffuseColor.rgb *= 0.6 + 0.4 * smoothstep(0.35, 0.8, portOpen(vec3(vWPos.x, 0.0, vWPos.z)) + 0.3 * (nB.g - 0.5));
          if (yard) {
            // Tyre marks of the tractors along the quay, crane rails, and the painted edge of the quay.
            float quay = step(-140.0, vWPos.x) * step(vWPos.x, 431.0), z = vWPos.z;
            float lane = exp(-pow((abs(abs(z + 23.0) - 2.6) - 1.0) / 0.32, 2.0)) * quay;
            diffuseColor.rgb *= 1.0 - 0.38 * lane * (0.5 + 0.5 * nB.r);
            for (int k = 0; k < 2; k++) {
              float r = z - (k == 0 ? -14.2 : 16.4);
              float bed = bar(r, 0.42) * quay, rail = bar(r, 0.05) * quay;
              diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.05), bed * 0.75);
              diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.32, 0.29, 0.26), rail);
              rough = mix(rough, 0.35, rail);
            }
            float stripes = step(0.5, fract((vWPos.x + z) / 1.6)) * bar(z - 18.6, 0.45) * quay;
            float lines = max(bar(z - 14.6, 0.08), max(bar(z + 12.4, 0.08), max(bar(z + 19.6, 0.06), bar(z + 26.4, 0.06)))) * quay;
            paintColor = vec3(0.78, 0.5, 0.05);
            paint = max(stripes, lines);
          }
        }`);
    put('dust * 0.7)', 'dust * 0.12)');
    put('paint = bar(abs(lat) - (hw - 0.42), 0.075);', 'paint = bar(abs(lat) - (hw - 0.42), 0.09);');
    // Concrete drinks the water: damp and dull, with a shine only toward the lamps, and puddles here and there.
    put('film = clamp(uWet * (0.85 + 0.6 * (nB.r - 0.5)), 0.0, 1.0);', 'float inside = indoors(vWPos); film = (1.0 - inside) * clamp(uWet * (0.8 + 0.9 * (nB.r - 0.5)), 0.0, 1.0);');
    put('mix(1.0, 0.42, film * (1.0 - wetness))', 'mix(1.0, 0.6, film * (1.0 - wetness))');
    put('mix(roughnessFactor, 0.27, wetness)', 'mix(roughnessFactor, mix(0.27, 0.5, film), wetness)');
    put('mix(roughnessFactor, 0.1 + 0.12 * nC.g, film * 0.92)', 'mix(roughnessFactor, 0.44 + 0.2 * nC.g, film * 0.92 * (1.0 - puddle))');
    put('clamp(max(wetness, puddle), 0.0, 1.0) * (1.0 - roughnessFactor)', 'clamp(max(max(clamp(vRoad.w, 0.0, 1.0), film * 0.06), puddle * 0.6), 0.0, 1.0) * (1.0 - roughnessFactor)');
    put('wetness = max(wetness, film * 0.8);', `wetness = max(wetness, film * 0.7);
        // Standing water in the yard. The road itself has its puddles where the car feels them (puddles.js).
        if (yard) puddle = max(puddle, film * smoothstep(0.62, 0.67, nA.b * 0.55 + nB.g * 0.4 + 0.05 * nC.r));`);
    put('#include <lights_fragment_begin>', lightsGlossOnly());
    put('iblIrradiance += uSkyLight;', `float open = portOpen(vWPos); iblIrradiance += uSkyLight * (1.0 - 0.75 * indoors(vWPos)) * open; irradiance *= open;
        irradiance += portLight(portFlux(vWPos), vWPos, inverseTransformDirection(normal, viewMatrix));`);
  };
  m.customProgramCacheKey = () => (cut ? 'driftline-port-yard' : 'driftline-port-ground');
  return m;
}

/** Concrete barriers (walls.js) in the lamp light of the port, with a painted band in the colour of their part of the lap (zones: port.js zoneMap). */
export function wallMaterial(map, light, zones) {
  return matteMaterial({ map }, (s) => {
    Object.assign(s.uniforms, light.uniforms, surfaces(), { uWet: roadWet, uZones: { value: zones.map }, uZonesAt: { value: zones.at } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWPos = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vWPos; uniform float uWet; uniform sampler2D uZones; uniform vec4 uZonesAt;\n${SURFACE_GLSL}${PORT_LIGHT_GLSL}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 bN = facing(vWPos), bA = abs(bN);
        vec2 bM = bA.y > 0.7 ? vWPos.xz : vec2(bA.z > bA.x ? vWPos.x : vWPos.z, vWPos.y);
        vec4 slabs = surf(4, bM), grit = surf(4, bM.yx * 3.7 + 0.3); vec3 cloud = texture2D(map, bM * vec2(0.13, 0.31)).rgb, streak = texture2D(map, bM * vec2(0.9, 0.035)).rgb;
        float fine = slabs.g * mix(1.0, grit.g, 0.6);
        diffuseColor.rgb = vec3(0.2, 0.193, 0.178) * pow(max(fine, 0.0), 1.7) * (0.55 + 0.75 * smoothstep(0.1, 0.5, cloud.r));
        // The band, old paint: thin, chipped, grey with dust.
        float worn = fine * 0.6 + 0.9 * cloud.g, band = step(0.5, vWPos.y) * step(vWPos.y, 0.76) * step(fract((vWPos.x + vWPos.z) / 9.0), 0.94) * smoothstep(0.62, 0.86, worn);
        vec3 zone = texture2D(uZones, (vWPos.xz - uZonesAt.xy) * uZonesAt.zw).rgb;
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(dot(zone, vec3(0.3, 0.5, 0.2))), zone, 0.55) * 0.55 * (0.6 + 0.4 * fine), band * 0.85);
        // Water ran down from the top, rubber where cars leaned on it, a tide of dirt at the foot.
        diffuseColor.rgb *= 1.0 - 0.5 * smoothstep(0.32, 0.12, streak.r) * (1.0 - bA.y);
        float rub = smoothstep(0.16, 0.0, abs(vWPos.y - 0.42 - 0.12 * cloud.b)) * smoothstep(0.24, 0.12, cloud.b); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.012), rub * 0.6);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.03, 0.026, 0.02), 0.8 * smoothstep(0.34, 0.0, vWPos.y - 0.12 * cloud.r));
        diffuseColor.rgb *= 1.0 - 0.38 * uWet;`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        vec3 wallN = bump(inverseTransformDirection(normal, viewMatrix), vWPos, bM, surfRelief(4, bM) * 0.9); normal = normalize((viewMatrix * vec4(wallN, 0.0)).xyz);`)
      .replace('#include <lights_fragment_begin>', lightsWithoutLamps())
      .replace('#include <lights_fragment_end>', `irradiance = irradiance * portOpen(vWPos) + portLight(portFlux(vWPos), vWPos, inverseTransformDirection(normal, viewMatrix));\n#include <lights_fragment_end>`);
  }, 'port-wall');
}

/**
 * Steel, sheet metal, windows, lamps and lettering of everything in the port. Geometry: position, normal, uv, color, aSkin.
 * On an InstancedMesh with instance colours that colour tints the paint; every container picks its lettering by its place.
 */
export function steelMaterial(tex, light, hall, { side = THREE.FrontSide } = {}) {
  return matteMaterial({ color: '#ffffff', vertexColors: true, side }, (s) => {
    Object.assign(s.uniforms, light.uniforms, hall, surfaces(), { uNoise: { value: tex.noise }, uSheet: { value: lettering() }, uMarks: { value: markSheet() }, uLogos: { value: LOGOS }, uCodes: { value: CODES }, uWet: roadWet, uSkyRad: skyRadiance });
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
        attribute float aSkin;
        varying float vSkin, vOwn, vFirm; varying vec2 vM; varying vec3 vWPos, vOwnPos;`)
      .replace('#include <color_vertex>', `#include <color_vertex>
        #ifdef USE_INSTANCING_COLOR
          if (aSkin > 14.5 && min(color.r, min(color.g, color.b)) < 0.99) vColor.rgb = color.rgb; // only the white parts of a car take the paint of its place
        #endif`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vSkin = aSkin; vM = uv; vOwn = 0.0; vFirm = 0.0;
        #ifdef USE_INSTANCING_COLOR
          vFirm = floor(fract(instanceColor.r * 256.0) * 16.0 + 0.5); // ownedColor()
        #endif
        #ifdef USE_INSTANCING
          vOwnPos = (instanceMatrix * vec4(position, 1.0)).xyz; // dirt moves along with a ship
          vWPos = (modelMatrix * vec4(vOwnPos, 1.0)).xyz;
          // Its place at rest, so that a box keeps its lettering: whole metres.
          vOwn = fract(sin(dot(floor(instanceMatrix[3].xyz + 0.5), vec3(12.99, 78.23, 37.72))) * 43758.5);
        #else
          vOwnPos = position;
          vWPos = (modelMatrix * vec4(position, 1.0)).xyz;
        #endif`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D uNoise, uSheet, uMarks; uniform vec4 uLogos[${COMPANIES.length + 3}], uCodes; uniform float uWet; uniform vec3 uSkyRad;
        varying float vSkin, vOwn, vFirm; varying vec2 vM; varying vec3 vWPos, vOwnPos;
        /** Paint of the sheet of pictures at t (0..1) of a part of it. */
        vec4 markAt(vec2 at) { vec4 c = texture2D(uMarks, at); return vec4(pow(c.rgb / max(c.a, 0.02), vec3(2.2)), c.a); }
        ${SURFACE_GLSL}${PORT_LIGHT_GLSL}${HALL_GLSL}
        float gloss = 1.0, pane = 0.0, lacquer = 0.0; vec3 lit = vec3(0.0), relief = vec3(0.0); // relief: tilt along m, strength
        vec2 m = vec2(0.0); vec3 faceN = vec3(0.0, 0.0, 1.0);
        float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        /** A room behind a window: f in m from the middle of the pane, half its half size, h its own number. */
        vec3 room(vec2 f, vec2 size, float deep, float h, vec3 lamp) {
          vec3 N = faceN, e = normalize(vWPos - cameraPosition), T = normalize(cross(vec3(0.0, 1.0, 0.0), N) + 1e-5);
          vec3 v = vec3(dot(e, T), e.y, max(0.02, abs(dot(e, N))));
          vec2 side = (sign(v.xy) * size - f) / (abs(v.xy) + 1e-4) * sign(v.xy); float t = min(min(side.x, side.y), deep / v.z);
          vec3 at = vec3(f, 0.0) + v * t, l = at - vec3((h - 0.5) * size.x, size.y * 0.85, deep * 0.55);
          float bright = 0.75 / (0.45 + dot(l, l)), floorIt = at.y < -size.y + 0.02 ? 0.45 : 1.0;
          float shelf = at.z > deep - 0.03 ? 0.55 + 0.45 * step(0.42, hash(floor(vec2(at.x * 2.2, at.y * 1.7) + h * 91.0))) : 1.0;
          return lamp * (0.04 + 0.85 * bright) * floorIt * shelf;
        }
        /** A pub or shop behind its window: shelves of bottles and tins on the back wall, wood below, lamps over the counter. */
        vec3 parlour(vec2 f, float h, vec3 lamp) {
          vec3 N = faceN, e = normalize(vWPos - cameraPosition), T = normalize(cross(vec3(0.0, 1.0, 0.0), N) + 1e-5), v = vec3(dot(e, T), e.y, max(0.03, abs(dot(e, N))));
          vec2 size = vec2(2.4, 1.15), side = (sign(v.xy) * size - f) / (abs(v.xy) + 1e-4) * sign(v.xy); float t = min(min(side.x, side.y), 3.0 / v.z); vec3 at = vec3(f, 0.0) + v * t;
          vec3 l = at - vec3((h - 0.5) * 2.0, 0.55, 1.9), wood = vec3(0.5, 0.27, 0.12); float glow = 0.5 / (0.3 + dot(l, l));
          vec3 wall = wood * (0.75 + 0.25 * sin(at.x * 22.0 + at.z * 22.0)) * (at.y < -size.y + 0.02 ? 0.5 : 1.0);
          if (at.z > 2.97 && at.y > -0.35) {
            vec2 c = vec2(at.x / 0.15, (at.y + 0.35) / 0.42), i = floor(c), g = fract(c); float k = hash(i + h * 57.0), tall = 0.45 + 0.4 * k, neck = step(tall * 0.62, g.y) * step(0.5, fract(k * 7.0));
            float thing = step(abs(g.x - 0.5), mix(0.36, 0.13, neck)) * step(g.y, tall) * step(0.12, k); vec3 tint = k < 0.4 ? vec3(0.9, 0.42, 0.1) : k < 0.62 ? vec3(0.16, 0.4, 0.14) : k < 0.8 ? vec3(0.75, 0.6, 0.4) : vec3(0.5, 0.12, 0.07);
            wall = mix(wall * 0.55, tint * (0.55 + 0.9 * smoothstep(0.2, 0.0, abs(g.x - 0.4))), thing); wall = mix(wall, wood * 0.9, step(0.93, g.y));
          }
          // The counter and what stands in the window, dark before the light; two lamps on their cords.
          float z1 = 1.3 / v.z; vec2 a = f + v.xy * z1; if (z1 < t && a.y < -0.42 - 0.03 * step(0.5, fract(a.x * 0.7 + h))) wall = wood * 0.3;
          vec2 b = a - vec2((h - 0.5) * 1.2, 0.42); b.x = abs(b.x) - 0.75; float shade = step(abs(b.x), 0.05 + 0.5 * (0.1 - b.y)) * step(abs(b.y - 0.02), 0.08); if (z1 < t) wall = mix(wall, vec3(0.06, 0.12, 0.09), shade);
          return lamp * (wall * (0.16 + 1.5 * glow) + (z1 < t ? vec3(2.4, 1.5, 0.7) * exp(-dot(b + vec2(0.0, 0.1), b + vec2(0.0, 0.1)) * 90.0) : vec3(0.0)));
        }
        /** Whether the curtain of window h is drawn, and the light behind it at f. */
        float drawnAt(float h) { return step(0.55, fract(h * 29.0)); }
        vec3 behind(vec2 f, float h) {
          if (h < 0.55) return vec3(0.0);
          vec3 lamp = mix(vec3(1.0, 0.5, 0.19), vec3(0.5, 0.68, 0.85), step(0.86, h)) * (0.3 + 0.7 * fract(h * 17.0));
          return drawnAt(h) > 0.5 ? lamp * 0.34 * (0.75 + 0.25 * sin(f.x * 46.0 + h * 9.0)) * smoothstep(-1.4, 0.9, f.y) : room(f, vec2(1.25, 1.3), 3.2, h, lamp * 0.8);
        }
        /** Where the look through f, m from the middle of an opening, meets the glass deep behind the wall. */
        vec2 inward(vec2 f, float deep) { vec3 e = normalize(vWPos - cameraPosition), T = normalize(cross(vec3(0.0, 1.0, 0.0), faceN) + 1e-5); return f + vec2(dot(e, T), e.y) / max(0.12, abs(dot(e, faceN))) * deep; }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        int skin = int(vSkin + 0.5);
        if (skin == 2) { float on = max(uPortOn, indoors(vWPos)); lit = diffuseColor.rgb * on; diffuseColor.rgb = min(diffuseColor.rgb, vec3(0.4)) * (1.0 - on); gloss = 0.0; }
        else if (skin == 4) {
          if (texture2D(uSheet, vM).r < 0.45) discard;
          lit = max(diffuseColor.rgb - 1.0, 0.0) * uPortOn; diffuseColor.rgb = min(diffuseColor.rgb, vec3(0.6)); // brighter than white: letters of light
        } else if (skin == 14) {
          float f2 = dot(vM * vec2(1.0, 0.8), vM * vec2(1.0, 0.8)); lit = diffuseColor.rgb * uPortOn * (0.22 + 1.5 * exp(-f2 * 5.0)); diffuseColor.rgb = vec3(0.16, 0.13, 0.08); gloss = 1.6;
        } else if (skin >= 15) { // lacquer and glass of vehicles, pictures on them (16): smooth, only dust and spray at the bottom
          if (skin == 16) { vec4 pic = markAt(vM); if (pic.a < 0.5) discard; diffuseColor.rgb = pic.rgb * diffuseColor.rgb; }
          vec4 nC = texture2D(uNoise, vOwnPos.xz * 0.31 + vOwnPos.yy * vec2(0.17, 0.4)); float low = smoothstep(1.0, 0.1, vOwnPos.y + 0.35 * nC.g);
          lacquer = 1.0 - 0.5 * low; gloss = lacquer * (0.8 + 0.5 * uWet); float road = 0.18 + 0.32 * nC.b; diffuseColor.rgb = mix(diffuseColor.rgb * (0.72 + 0.22 * nC.r), vec3(0.045, 0.04, 0.034), low * road);
        } else {
          faceN = facing(vWPos);
          if (skin == 12) { vec4 pic = markAt(vM); if (pic.a < 0.5) discard; lit = pic.rgb * max(diffuseColor.rgb - 1.0, 0.0) * uPortOn; diffuseColor.rgb = pic.rgb * min(diffuseColor.rgb, vec3(1.0)); }
          vec3 N0 = abs(facing(vOwnPos));
          vec2 q = N0.y > 0.7 ? vOwnPos.xz : vec2(N0.z > N0.x ? vOwnPos.x : vOwnPos.z, vOwnPos.y); m = q;
          vec4 nA = texture2D(uNoise, q * 0.021 + vOwn), nB = texture2D(uNoise, q * vec2(0.33, 0.05) + vOwn * 3.0), nC = texture2D(uNoise, q * 0.47);
          // The photo of this face: its colour around 1, and its relief.
          int face = skin == 1 ? 1 : skin == 5 ? 0 : skin == 6 ? 4 : skin == 7 || skin == 8 || skin == 13 ? 3 : 2;
          if (face != 2 && face != 4 && skin != 13) m = vM;
          vec4 pic = surf(face, m); float tone = dot(pic.rgb, vec3(0.3333)), bare = 0.0;
          relief = vec3(surfRelief(face, m), face == 2 ? 0.45 : face == 0 ? 1.1 : 0.9);
          if (face == 1) { bare = smoothstep(0.85, 0.35, tone) * 0.5; diffuseColor.rgb *= mix(0.55, 1.12, smoothstep(0.35, 1.3, tone)) * mix(vec3(1.0), pic.rgb / max(tone, 0.05), 0.5); }
          else if (face == 0) {
            // Rust from the photo of old painted steel runs down from the top rail and sits in the dents.
            vec4 old = surf(2, vec2(m.x + vOwn * 31.0, m.y * 0.85 + vOwn * 7.0)); float o = dot(old.rgb, vec3(0.3333)), age = fract(vOwn * 53.0);
            bare = smoothstep(0.62, 0.3, o) * smoothstep(0.15, 0.75, age); diffuseColor.rgb *= pow(max(tone, 0.0), 2.2) * mix(1.0, 0.6 + 0.4 * o, 0.8);
            float rail = min(m.y, 2.58 - m.y); diffuseColor.rgb *= 0.5 + 0.5 * smoothstep(0.02, 0.24, rail);
          }
          else if (face == 2) { bare = smoothstep(0.55, 0.28, tone) * smoothstep(0.35, 0.6, nA.b + 0.4 * (nB.g - 0.5)); diffuseColor.rgb *= mix(1.0, 0.45 + 0.55 * tone, 0.85); }
          else if (face == 4) diffuseColor.rgb *= pow(max(pic.g * mix(1.0, surf(4, m * 3.7).g, 0.6), 0.0), 1.7);
          if (skin == 5) {
            // Its owner on the long sides, 12.2 x 2.6 m, and its number at the top right. Paint gone where rust came through.
            int firm = int(vFirm + 0.5) - 1; vec4 ink = vec4(0.0);
            if (firm >= ${COMPANIES.length}) { vec4 r = uLogos[min(firm, ${COMPANIES.length + 2})]; ink = markAt(mix(r.xy, r.zw, clamp(vec2(vM.x / 12.19, vM.y / 2.59), 0.002, 0.998))); }
            else {
              vec2 t = vec2((vM.x - 1.1) / 8.6, (vM.y - 0.55) / 1.46), c = vec2((vM.x - 9.95) / 1.95, (vM.y - 1.55) / 0.78);
              if (firm >= 0 && fract(vOwn * 7.31) < 0.88 && t.x > 0.0 && t.x < 1.0 && t.y > 0.0 && t.y < 1.0) { vec4 r = uLogos[firm]; ink = markAt(mix(r.xy, r.zw, t)); }
              else if (c.x > 0.0 && c.x < 1.0 && c.y > 0.0 && c.y < 1.0) { ink = markAt(mix(uCodes.xy, uCodes.zw, (vec2(firm < 0 ? floor(vOwn * 4.0) : mod(float(firm), 4.0), firm > 3 ? 0.0 : 1.0) + c) / vec2(4.0, 2.0))); if (vColor.g > 0.2) ink.rgb = vec3(0.02); }
            }
            float worn = (1.0 - 0.9 * bare) * (1.0 - 0.75 * smoothstep(0.56, 0.72, nC.r * 0.6 + nB.g * 0.4));
            diffuseColor.rgb = mix(diffuseColor.rgb, ink.rgb * (0.55 + 0.45 * tone), ink.a * worn);
          }
          if (skin == 13) { // old paint on brick: gone in the joints and in patches
            vec4 old = markAt(vM); float left = old.a * (0.62 + 0.75 * smoothstep(0.3, 1.0, tone) - 0.75 * smoothstep(0.5, 0.8, nC.g * 0.55 + nA.r * 0.45));
            if (left < 0.25 + 0.4 * hash(floor(vOwnPos.xz * 60.0) + floor(vOwnPos.y * 60.0) * 1.7)) discard;
            diffuseColor.rgb *= old.rgb * 0.8;
          }
          if (skin == 9) {
            // Wire: a diamond net near by, a fine sieve where the wires get thinner than a pixel.
            vec2 d = vec2(vM.x + vM.y, vM.x - vM.y) / 0.15; float px = max(fwidth(d.x), fwidth(d.y)), a = min(abs(fract(d.x) - 0.5), abs(fract(d.y) - 0.5));
            float sieve = fract(52.9829 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711, 0.00584))));
            if (px < 0.3 ? a > max(0.045, px * 0.5) : sieve > 0.13) discard;
          }
          if (face == 3) diffuseColor.rgb *= mix(vec3(tone), pic.rgb, 0.6) * (0.85 + 0.3 * tone);
          if (skin == 8) {
            vec2 g = vM / vec2(2.6, 3.3), c = floor(g), f = fract(g) * vec2(2.6, 3.3) - vec2(1.3, 1.65); float h = hash(c + floor(vOwnPos.xz / 40.0) + 1.3);
            // The window stands back in the wall: its sides show when it is seen at an angle.
            vec2 a = abs(f), in2 = inward(f, 0.26), b = abs(in2); float hole = step(a.x, 0.66) * step(a.y, 0.95), sill = step(a.x, 0.8) * step(abs(f.y + 1.02), 0.07);
            float seen = step(b.x, 0.66) * step(b.y, 0.95), glass = hole * seen * step(b.x, 0.58) * step(b.y, 0.87) * step(0.035, b.x) * step(0.03, abs(in2.y - 0.25));
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.3, 0.29, 0.26), sill); diffuseColor.rgb *= 1.0 - 0.4 * step(a.x, 0.8) * smoothstep(0.35, 0.0, -1.09 - f.y) * step(f.y, -1.09);
            diffuseColor.rgb = mix(diffuseColor.rgb, mix(diffuseColor.rgb * 0.4, vec3(0.3, 0.29, 0.26), seen), hole); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.02, 0.025, 0.03), glass);
            lit = glass * uPortOn * behind(in2, h);
            pane = glass;
          }
          if (skin == 11) { float h = vColor.r; diffuseColor.rgb = mix(vec3(0.02, 0.025, 0.03), vec3(0.2, 0.185, 0.155) * (0.8 + 0.2 * sin(vM.x * 38.0 + h * 9.0)), drawnAt(h) * step(abs(vM.x), 9.0)); lit = behind(vM, h) * uPortOn; pane = 1.0; }
          if (skin == 10) { float h = fract(floor(vColor.r * 200.0 + 0.5) * 0.377); lit = parlour(vM, h, vColor.rgb) * uPortOn; diffuseColor.rgb = vec3(0.02, 0.024, 0.028); pane = 1.0; }
          if (skin == 3) {
            // Panes of 1.1 x 0.9 m in floors of 2.9 m; some are lit, in warm or cold light.
            vec2 g = vec2(vM.x / 1.9, vM.y / 2.9), c = floor(g), f = fract(g);
            vec2 size = vec2(1.9, 2.9), o = (f - vec2(0.5, 0.55)) * size, i2 = inward(o, 0.4); float hole = step(abs(o.x), 0.62) * step(abs(o.y), 0.75), glass = hole * step(abs(i2.x), 0.6) * step(abs(i2.y), 0.73), h = hash(c + 3.7);
            diffuseColor.rgb *= 1.0 - 0.55 * hole * (1.0 - glass);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.02, 0.025, 0.03), glass);
            lit = glass * step(0.42, h) * uPortOn * mix(vec3(1.5, 0.95, 0.45), vec3(0.85, 1.05, 1.2), step(0.82, h)) * (0.4 + 0.9 * fract(h * 17.0));
          }
          // Weather: faded paint, dirt that ran down, rust that breaks through.
          float run = nB.g * 0.6 + nB.r * 0.4; bool metal = skin < 6 || skin == 12;
          if (metal) bare = max(bare, 0.8 * smoothstep(0.66, 0.80, run * 0.62 + nC.r * 0.22 + nA.g * 0.22)); else bare = 0.0;
          bare *= 1.0 - pane;
          diffuseColor.rgb *= (0.6 + 0.46 * nA.r + 0.2 * nC.g) * (1.0 - 0.42 * smoothstep(0.4, 0.9, run));
          float pale = dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15)); if (metal) diffuseColor.rgb = mix(vec3(pale), diffuseColor.rgb, skin == 5 ? 0.62 : 0.78) * (skin == 5 ? 0.8 : 1.0); // sun and salt took the colour
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.085, 0.036, 0.017) * (0.5 + 1.1 * nC.b) * (0.6 + 0.6 * pic.a), bare);
          // Splashed dirt at the foot of everything.
          float foot = smoothstep(1.1, 0.0, vWPos.y - 0.7 * nC.a) * step(-0.5, vWPos.y); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.022, 0.019, 0.015), 0.62 * foot);
          gloss = (1.0 - 0.9 * bare) * (0.45 + 1.0 * nC.a) * (1.0 - 0.6 * foot) * (metal ? 1.0 : 0.35) * (1.0 + 1.4 * uWet);
          gloss = mix(gloss, 2.2, pane); relief.z *= 1.0 - pane;
          diffuseColor.rgb *= 1.0 - 0.3 * uWet;
        }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        vec3 wN = inverseTransformDirection(normal, viewMatrix);
        vec3 flatN = wN; if (relief.z > 0.0) { wN = bump(wN, vWPos, m, relief.xy * relief.z); normal = normalize((viewMatrix * vec4(wN, 0.0)).xyz); }`)
      .replace('#include <lights_fragment_begin>', lightsWithoutLamps())
      .replace('#include <lights_fragment_end>', `
        vec4 pf = portFlux(vWPos); vec3 toEye = normalize(cameraPosition - vWPos);
        float open = portOpen(vWPos) * (1.0 - 0.75 * indoors(vWPos)); irradiance = irradiance * open + portLight(pf, vWPos, wN) + indoors(vWPos) * portColor(vWPos) * pf.w * (0.1 + 0.16 * max(0.0, -wN.y)); // the pale floor throws light back up
        #include <lights_fragment_end>`)
      .replace('#include <opaque_fragment>', `
        float rim = pow(1.0 - max(0.0, dot(wN, toEye)), 4.0);
        if (pane > 0.5) { vec3 back = reflect(-toEye, wN); outgoingLight += pane * uSkyRad * open * (0.12 + 0.88 * rim) * (0.35 + 0.65 * smoothstep(-0.05, 0.5, back.y)) * 0.8; }
        if (lacquer > 0.0) { vec3 back = reflect(-toEye, wN); outgoingLight += lacquer * (uSkyRad * open * (0.05 + 0.6 * rim) * smoothstep(-0.15, 0.6, back.y) + portShine(pf, vWPos, wN, toEye, 70.0) * (0.05 + 0.2 * rim)); }
        outgoingLight += lit + gloss * (portShine(pf, vWPos, wN, toEye, 14.0) * (0.016 + 0.05 * rim) + uSkyRad * open * (0.05 + 0.4 * rim) * step(-0.2, wN.y));
        #include <opaque_fragment>`);
  }, 'port-steel');
}
