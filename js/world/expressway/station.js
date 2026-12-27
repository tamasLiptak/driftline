// The fuel stations of the expressway (js/track/stations.js) on screen: the lane that leaves and joins, the yard, a flat bright
// roof over the pumps, a shop that is open all night, machines, a tall sign, and the road signs before it.
// Every pixel of it knows its place in the yard, so the lamps light it one by one; only the player's car gets real lights.
import * as THREE from 'three';
import { asphaltMaterial, dryingRoad, strip } from '../road.js';
import { matteMaterial } from '../matte.js';
import { lightsWithoutLamps } from '../port/light.js';
import { Steel } from '../port/build.js';
import { REST, STATION, YARD, PARKED, PUMP, bayAt, carAt, laneOf, lineOf, restAt, rimOf, spanOf, stationAt } from '../../track/stations.js';
import { edgeAt } from './junctions.js';
import { reach } from './shore.js';
import { AT, stationSheet, uvOf } from './stationSigns.js';
import { portSurfaces, SURFACE_GLSL } from '../port/surfaces.js';
import { SKIN, airPost, bush, carStop, drain, flag, guard, islandKit, stand } from './stationParts.js';
import { LOOKS, canopy, garage, island, mast, shop } from './stationHouses.js';
import { lampChain, wearMaterial } from './stationYard.js';
import { DECK, hotel, viewDeck } from './stationRest.js';
import { OVER } from './surfaces.js';
import { LAMP_MAP_GLSL, lampLit } from './streetLamps.js';
import { SKY_AT, skyAtUniforms } from './skyAt.js';
import { HAZE_GLSL } from '../haze.js';
import { foliageMaterial } from '../foliage.js';
import { plantGeometry } from '../roadside.js';
import { scatter } from '../instances.js';
import { seeded } from '../noise.js';

/** Skins (stationParts.js). paint; glow: its colour is its light; print: a picture; lit: a picture that shines; floor, slab: concrete; ribs: sheet metal. */
const SHOW = 1100;               // m from which a station is drawn
const DEPTH = 1.5;               // m, thickness of the deck
const STEEL = [0.3, 0.31, 0.32], DARK = [0.035, 0.037, 0.042];

/** Lamps of a station: u, l, y and light in cd. They shine down and around. */
const LAMPS = [
  ...[-31, -22, -13, -4].flatMap((u) => [27.5, 36.5].map((l) => ({ u, l, y: 5.1, c: [27, 26.4, 24.6] }))),
  ...[14, 19.5, 25, 30.5, 36].map((u) => ({ u, l: 45.0, y: 2.6, c: [25, 22, 17] })),
  { u: 41.4, l: 45.0, y: 1.4, c: [4, 5, 5.8] }, { u: -21, l: 45.6, y: 2.9, c: [20, 19, 17] }, { u: -9, l: 45.6, y: 2.9, c: [20, 19, 17] },
  { u: 58, l: 40, y: 8.6, c: [400, 296, 172] }, { u: -52, l: 40, y: 8.6, c: [400, 296, 172] },
];
/** Those a rest area has besides: under the roof before the hotel, in its hall, on its forecourt, along the deck. */
const REST_LAMPS = [
  ...[96.5, 105.5].map((u) => ({ u, l: 38.8, y: 3.5, c: [34, 25, 15] })), ...[80, 88, 114, 122].map((u) => ({ u, l: 41.6, y: 3.3, c: [22, 15, 8.5] })), ...[79, 123].map((u) => ({ u, l: 27, y: 8.6, c: [400, 296, 172] })),
  ...DECK.lamps.map((u) => ({ u, l: DECK.near - 0.45, y: 3.3, c: [70, 51, 30] })),
];
const MOST = LAMPS.length + REST_LAMPS.length, places = (list) => ({ uLamp: { value: Array.from({ length: MOST }, (_, i) => { const o = list[i] ?? { l: 0, y: 0, u: 0, c: [0, 0, 0] }; return new THREE.Vector4(o.l, o.y, o.u, o.c[0]); }) }, uTint: { value: Array.from({ length: MOST }, (_, i) => { const c = (list[i] ?? list[0]).c; return new THREE.Vector2(c[1] / c[0], c[2] / c[0]); }) }, uLamps: { value: list.length }, uLit: { value: list.length > LAMPS.length ? 160 : 110 } });
/** The lamps for the shader: every one shines down and around, nothing above it. */
const YARD_LIGHT = /* glsl */`
  uniform float uYard; // how bright they are, 0 by day
  uniform vec4 uLamp[${MOST}]; uniform vec2 uTint[${MOST}]; uniform int uLamps; uniform float uLit;
  varying vec3 vYard;
  vec3 yardLight(vec3 at) {
    if (uYard <= 0.0) return vec3(0.0);
    vec3 e = cross(dFdx(at), dFdy(at)), sum = vec3(0.0); float len = length(e); vec3 N = len > 1e-12 ? e / len : vec3(0.0, 1.0, 0.0);
    if (abs(at.z) > uLit) return sum;
    for (int i = 0; i < ${MOST}; i++) {
      if (i >= uLamps) break;
      vec3 d = uLamp[i].xyz - at; float d2 = dot(d, d), l = sqrt(d2);
      // 0.12: what the light surfaces around throw back.
      sum += vec3(1.0, uTint[i]) * (uLamp[i].w * max(0.12, dot(d, N) / l) / (d2 + 1.2) * smoothstep(-0.6, 1.6, d.y) * smoothstep(1600.0, 900.0, d2));
    }
    return sum * uYard;
  }`;
/** Real lights for the car: four places under the roof, four in front of the shop. */
const REAL = [[[-29, 28], [-9, 28], [-29, 36], [-9, 36]], [[14, 44], [25, 44], [36, 44], [58, 40]]];
/** In a rest area the car takes the four nearest of these: u, l, height, strength. */
const REST_REAL = [...REAL[0].map(([u, l]) => [u, l, 4.9, 46]), ...REAL[1].map(([u, l]) => [u, l, 3, 20]), [96.5, 38.8, 3.4, 40], [105.5, 38.8, 3.4, 40], [82, 40, 3.2, 24], [120, 40, 3.2, 24], ...DECK.lamps.map((u) => [u, 1.6, 3.6, 26])];

class Parts extends Steel {
  /** A post of timber has its grain upright. */
  box(x0, y0, z0, x1, y1, z1, color, skin, o) { const h = Math.abs(y1 - y0); return super.box(x0, y0, z0, x1, y1, z1, color, skin === SKIN.wood && h > Math.abs(x1 - x0) * 1.5 && h > Math.abs(z1 - z0) * 1.5 ? SKIN.post : skin, o); }
  /** @param {number} house which of the four houses its signs belong to */
  constructor(house = 0) { super(); this.house = house; }
  at(name) { return uvOf(`${this.house}/${name}` in AT ? `${this.house}/${name}` : name); }
  /** A picture of the sheet: middle, direction of reading, size. */
  print(name, x, y, z, right, w, h, skin = SKIN.lit, tint = [1, 1, 1]) {
    const a = w / 2, b = h / 2, p = (i, j) => [x + right[0] * i * a, y + j * b, z + right[2] * i * a];
    return this.quad(p(-1, -1), p(1, -1), p(1, 1), p(-1, 1), tint, skin, this.at(name));
  }
}
// Local axes: x to the left of the road, y up, z along the road. Someone who looks left reads along z.
const ALONG = [0, 0, 1], IN = [-1, 0, 0];

function vending(s) {
  ['vendA', 'vendB', 'vendC'].forEach((name, i) => { const z = -1.75 + i * 1.18; s.box(-0.42, 0, z, 0.42, 1.86, z + 1.08, [[0.42, 0.03, 0.03], [0.5, 0.51, 0.52], [0.03, 0.08, 0.3]][i]); s.print(name, -0.426, 0.93, z + 0.54, ALONG, 1.04, 1.82, SKIN.lit, [1.15, 1.15, 1.15]); });
}

function lampPost(s) { s.tube([[0, -0.3, 0], [0, 8.8, 0]], [0.1, 0.06], STEEL, 7); for (const f of [-1, 1]) { s.beam([0, 8.7, 0], [0, 8.8, f * 1.3], 0.07, 0.07, STEEL); s.box(-0.16, 8.72, f * 1.3 - 0.4, 0.16, 8.82, f * 1.3 + 0.4, STEEL); s.quad([-0.13, 8.71, f * 1.3 - 0.36], [0.13, 8.71, f * 1.3 - 0.36], [0.13, 8.71, f * 1.3 + 0.36], [-0.13, 8.71, f * 1.3 + 0.36], [5.2, 4.5, 3.4], SKIN.glow); } }
function board(s, name) { for (const x of [-1.5, 1.5]) s.box(x - 0.09, -2, 0.03, x + 0.09, 6.2, 0.2, STEEL); s.box(-2.5, 4.1, -0.04, 2.5, 6.25, 0.03, STEEL); s.print(name, 0, 5.17, -0.05, IN, 4.9, 2.08, SKIN.lit, [0.42, 0.42, 0.42]); }

/**
 * @param {THREE.Group} group
 * @param {object} track contract Track with `stations`
 * @param {object} tex the world's textures
 * @param {object} mood
 * @param {object} lamps day.js
 * @param {number} ground height of the ground under a deck in the city
 * @param {object|null} map lampMap() of the street lamps: they light the lanes that leave and join too
 */
export function createStations(group, track, tex, mood, lamps, ground, map = null) {
  const trash = [], keep = (x) => { trash.push(x); return x; }, sets = [], at = {}, parked = [], fields = []; let leaves = null;
  if (!track.stations?.length) return { parked, update() {}, light() { return false; }, dispose() {} };
  const sheet = keep(stationSheet()), on = lamps.station, surf = portSurfaces();
  const glowIn = (s, varying, lampsOf) => {
    s.uniforms.uYard = lamps.yard; Object.assign(s.uniforms, lampsOf);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute vec3 aYard; varying vec3 vYard;${varying}`).replace('#include <begin_vertex>', '#include <begin_vertex>\nvYard = aYard;');
  };
  const body = (lampsOf, extra = {}) => keep(matteMaterial({ vertexColors: true, ...extra }, (s) => {
    s.uniforms.tSheet = { value: sheet }; s.uniforms.tNoise = { value: tex.noise }; s.uniforms.uOn = on; s.uniforms.uSurf = { value: surf.colour }; s.uniforms.uSurfN = { value: surf.relief };
    glowIn(s, 'attribute float aSkin; varying float vSkin; varying vec2 vPic; varying vec2 vFloor; varying vec3 vWorld, vSmooth;', lampsOf);
    const sky = skyAtUniforms(mood); delete sky.uSkyLight; for (const k of Object.keys(sky)) if (!(k in s.uniforms)) s.uniforms[k] = sky[k];
    s.vertexShader = s.vertexShader.replace('vYard = aYard;', 'vYard = aYard; vSkin = aSkin; vPic = uv; vFloor = position.xz; vWorld = position; vSmooth = normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D tSheet, tNoise; uniform float uOn; varying float vSkin; varying vec2 vPic, vFloor; varying vec3 vWorld, vSmooth;\n' + SURFACE_GLSL + YARD_LIGHT)
      .replace('#include <fog_pars_fragment>', `#include <fog_pars_fragment>\n${SKY_AT.replace(HAZE_GLSL, '').replace(' uSkyLight,', '')}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 shine = vec3(0.0);
        // The sheet is read for every face, so its mip level is known at the edge of a picture too.
        vec3 pic = texture2D(tSheet, vPic).rgb, yN = abs(facing(vYard)); vec2 yM = yN.y > 0.7 ? vYard.xz : vec2(yN.x > yN.z ? vYard.z : vYard.x, vYard.y);
        vec4 poured = surf(4, yM), fine = surf(4, yM.yx * 3.3 + 0.4), metal = surf(2, yM), rib = surf(1, vPic); float dirt = texture2D(tNoise, yM * vec2(0.37, 0.05)).g, leaves = texture2D(tNoise, yM * 1.9).r * texture2D(tNoise, yM * 5.3 + 0.3).g;
        // What the sky throws back from paint, metal and glass; toward the ground it is dark.
        vec3 wV = normalize(vWorld - cameraPosition), wN = normalize(vSmooth); if (dot(wN, wV) > 0.0) wN = -wN; vec3 back = reflect(wV, wN); float edge = pow(1.0 - max(-dot(wV, wN), 0.0), 5.0), gloss = 0.0;
        vec3 mirrored = mix(uFog * 0.12, skyAt(normalize(vec3(back.x, abs(back.y) + 0.02, back.z))), smoothstep(-0.12, 0.06, back.y));
        float speck = texture2D(tNoise, yM * 3.1).g; vec2 plank = vec2(vPic.y / 0.14, vPic.x); if (vSkin > 13.5) plank = vec2(vPic.x / 0.6 + 0.5, vPic.y); else if (vSkin > 7.5) plank = abs(dFdx(vPic.x)) + abs(dFdy(vPic.x)) > 0.0 ? plank : vec2(0.0);
        vec4 grainN = texture2D(tNoise, vec2(plank.y * 0.11, floor(plank.x) * 0.37 + fract(plank.x) * 0.09)), grainF = texture2D(tNoise, vec2(plank.y * 0.4, plank.x * 0.9));
        if (vSkin > 13.5) diffuseColor.rgb *= 0.62 + 0.55 * grainN.g + 0.35 * (grainF.r - 0.5); // a post
        else if (vSkin > 12.5) diffuseColor.rgb *= (0.84 + 0.2 * fine.g * poured.g) * (1.0 - 0.3 * smoothstep(0.5, 0.85, dirt) * (1.0 - yN.y)) * (0.72 + 0.28 * smoothstep(0.0, 0.7, vYard.y)); // plaster
        else if (vSkin > 11.5) { float m = 0.05 + 0.95 * edge; diffuseColor = vec4(vec3(0.0), m + 0.035); shine = mirrored * m / (m + 0.035); } // a pane
        else if (vSkin > 10.5) { gloss = 0.34; diffuseColor.rgb *= 0.62 + 0.2 * speck; }
        else if (vSkin > 9.5) { // inside, under its own lamps: light from above, dark corners at the floor
          vec3 n = normalize(vSmooth); shine = vColor * uOn * (n.y > 0.5 ? 1.25 : n.y < -0.5 ? 0.8 : 0.72 + 0.3 * abs(n.x)) * (0.62 + 0.38 * smoothstep(0.0, 0.9, vYard.y)) * 1.35; diffuseColor.rgb *= 0.3; }
        else if (vSkin > 8.5) { // roof tiles: rows of 0.28 m that overlap, every tile a little different
          vec2 q = vec2(vPic.x / 0.25, vPic.y / 0.28); float one = fract(sin(dot(floor(q), vec2(12.99, 78.23))) * 4375.85), lap = fract(q.y), far = smoothstep(0.3, 0.8, max(fwidth(q.x), fwidth(q.y))); diffuseColor.rgb *= mix((0.75 + 0.5 * one) * (0.55 + 0.55 * smoothstep(0.0, 0.3, lap)), 0.95, far) * (0.8 + 0.4 * dirt); gloss = 0.1; }
        else if (vSkin > 7.5) { // boards with their grain
          float gap = smoothstep(0.5, 0.42, abs(fract(plank.x) - 0.5)), far = smoothstep(0.3, 0.9, fwidth(plank.x)), one = fract(sin(floor(plank.x) * 78.23) * 4375.85); diffuseColor.rgb *= mix(0.45 + 0.55 * gap, 0.94, far) * (0.82 + 0.3 * one) * (0.62 + 0.5 * grainN.g + 0.3 * (grainF.r - 0.5)); }
        else if (vSkin > 6.5) diffuseColor.rgb *= 0.35 + 3.1 * leaves * leaves * 2.0;
        else if (vSkin > 5.5) diffuseColor.rgb *= mix(0.6, 1.08, smoothstep(0.35, 1.3, dot(rib.rgb, vec3(0.333)))) * (0.88 + 0.24 * dirt);
        else        if (vSkin > 4.5) {
          // Concrete cast in fields of 4 m (uv: m along and across the yard), with sawn joints, worn by tyres, oil where cars stand.
          vec2 field = vPic / 4.0, near = abs(fract(field) - 0.5), w = fwidth(field) + 1e-4;
          float joint = max(smoothstep(0.5 - 0.0045 - w.x, 0.5 - 0.002, near.x) * min(1.0, 0.011 / w.x), smoothstep(0.5 - 0.0045 - w.y, 0.5 - 0.002, near.y) * min(1.0, 0.011 / w.y));
          float tone = fract(sin(dot(floor(field), vec2(12.99, 78.23))) * 4375.85), grain = texture2D(tNoise, vPic * 0.53).g, broad = texture2D(tNoise, vPic * 0.047).r;
          float oil = smoothstep(0.56, 0.74, texture2D(tNoise, vPic * 0.13 + 0.37).b * 0.6 + broad * 0.45);
          diffuseColor.rgb *= (0.84 + 0.13 * tone) * (0.86 + 0.28 * grain) * (0.82 + 0.3 * broad) * (1.0 - 0.38 * oil) * (1.0 - 0.6 * joint) * pow(poured.g * mix(1.0, fine.g, 0.6), 1.3);
        }
        else if (vSkin > 3.5) diffuseColor.rgb *= (0.7 + 0.5 * texture2D(tNoise, vFloor * 0.071).r) * (0.8 + 0.3 * texture2D(tNoise, vFloor * 0.31).g) * pow(poured.g * mix(1.0, fine.g, 0.5), 1.2);
        else if (vSkin > 2.5) { shine = pic * vColor * uOn; diffuseColor.rgb = pic * 0.5; gloss = 0.03; }
        else if (vSkin > 1.5) { diffuseColor.rgb = pic * vColor; gloss = 0.02; }
        else if (vSkin > 0.5) { shine = vColor * uOn; diffuseColor.rgb = min(vColor, vec3(0.6)) * 0.6; }
        else { gloss = 0.045; diffuseColor.rgb *= (0.93 + 0.1 * speck) * (1.0 - 0.2 * smoothstep(0.6, 0.9, dirt) * (1.0 - yN.y)) * (0.8 + 0.2 * smoothstep(0.0, 0.45, vYard.y)); } // lacquer
        if (gloss > 0.0) { float m = gloss + (0.75 - gloss) * edge; shine += mirrored * m; diffuseColor.rgb *= 1.0 - m; }`)
      .replace('#include <lights_fragment_begin>', lightsWithoutLamps())
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += shine;')
      .replace('irradiance += uSkyLight;', 'irradiance += uSkyLight + yardLight(vYard);');
  }, (extra.polygonOffset ? 'station-lines' : extra.transparent ? 'station-panes' : 'station')));
  const dress = (list) => { const l = places(list); return { solid: body(l), panes: body(l, { ...OVER }), lines: lampLit(body(l, { polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5 }), map), tar: tarmac(l) }; };
  const wear = keep(wearMaterial(tex.noise));
  const tarmac = (lampsOf) => {
  const tar = keep(dryingRoad(asphaltMaterial(tex.asphalt, tex.noise, track.length))), plain = tar.onBeforeCompile;
  tar.onBeforeCompile = (s, r) => {
    plain(s, r); glowIn(s, '', lampsOf);
    if (map) { Object.assign(s.uniforms, map.uniforms); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vLampAt;').replace('#include <project_vertex>', '#include <project_vertex>\nvLampAt = (modelMatrix * vec4(transformed, 1.0)).xyz;'); }
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + (map ? `varying vec3 vLampAt;\n${LAMP_MAP_GLSL}` : '') + YARD_LIGHT).replace('iblIrradiance += uSkyLight;', `iblIrradiance += uSkyLight + yardLight(vYard)${map ? ' + lampsAt(vLampAt, vec3(0.0, 1.0, 0.0))' : ''};`).replace('#include <lights_fragment_begin>', lightsWithoutLamps());
  };
  tar.customProgramCacheKey = () => 'driftline-asphalt-station';
  tar.polygonOffset = true; tar.polygonOffsetFactor = -3; tar.polygonOffsetUnits = -3; tar.envMap = null; return tar;
  };
  const common = dress(LAMPS), more = track.stations.some((o) => o.rest?.terrace) ? dress([...LAMPS, ...REST_LAMPS]) : common;

  track.stations.forEach((station, index) => {
    const house = station.house ?? index, { rest } = station, area = !!rest?.terrace, { solid, panes, lines, tar } = area ? more : common; // whose signs and buildings it has
    const set = { station, group: new THREE.Group(), x: 0, z: 0 }, place = (u, l) => stationAt(track, station, u, l, {});
    const mid = place(0, 30), level = track.heightAt(mid.x, mid.z);
    set.x = mid.x; set.z = mid.z; set.group.name = `station ${station.name}`; group.add(set.group);
    /** Where in the yard every corner of a shape in world coordinates lies: l, height, u. */
    const bake = (g) => {
      const P = g.attributes.position, out = new Float32Array(P.count * 3), c = place(0, 30), on = {};
      for (let i = 0; i < P.count; i++) {
        const x = P.getX(i), z = P.getZ(i); let u = (x - c.x) * c.tx + (z - c.z) * c.tz, l = 0;
        for (let k = 0; k < 4; k++) { const p = stationAt(track, station, u, 0, on); l = (x - p.x) * p.nx + (z - p.z) * p.nz; const e = stationAt(track, station, u, l, on), more = (x - e.x) * e.tx + (z - e.z) * e.tz; u += more; if (Math.abs(more) < 1e-3) break; }
        out[i * 3] = l; out[i * 3 + 1] = P.getY(i) - level; out[i * 3 + 2] = u;
      }
      g.setAttribute('aYard', new THREE.BufferAttribute(out, 3));
      return g;
    };
    
    const show = (g, m, order, cast) => { const mesh = new THREE.Mesh(keep(bake(g)), m); mesh.receiveShadow = true; mesh.castShadow = cast; mesh.renderOrder = order; set.group.add(mesh); return mesh; };

    // ---- tarmac, in rows across from the road to the outer wall
    const [first, last] = spanOf(station), half = track.def.width / 2, us = []; for (let u = first; u <= last; u += 2.5) us.push(u);
    // A rest area lies on both sides of its road (one without a terrace on the left only), which has its own tarmac.
    const road = track.routeOf(station.at)?.half, inner = rest ? STATION.lane + road : half;
    const COLS = 19, c0 = stationAt(track, station, 0, 0, {});
    const lay0 = (from, to) => strip(us.length, COLS, false, (i, j, o) => {
      const a = from(us[i]), l = a + (to(us[i]) - a) * j / (COLS - 1), p = place(us[i], l);
      o.x = p.x; o.z = p.z; o.y = track.heightAt(p.x, p.z) + 0.022; o.e[0] = p.x - c0.x; o.e[1] = p.z - c0.z; o.e[2] = 3000; o.e[3] = -1;
    }, 'aRoad');
    for (const deck of [lay0(() => inner - 0.05, (u) => Math.max(inner + 0.9, rimOf(u, 1, station) + 0.3)), ...(area ? [lay0((u) => rimOf(u, -1, station) - 0.3, () => STATION.lane - road + 0.05)] : [])]) {
      deck.computeVertexNormals(); show(deck, tar, -1, false);
      const film = new THREE.Mesh(deck, wear); film.receiveShadow = true; film.renderOrder = -0.5; set.group.add(film);
    }

    // ---- everything that stands there
    const s = new Parts(house), glass = new Parts(house), put = (u, l, fn, lift = 0) => { const p = place(u, l); s.place(p.x, track.heightAt(p.x, p.z) + lift, p.z, p.yaw, fn); };
    put(YARD.canopy.u, YARD.canopy.l, (t) => canopy(t, house));
    YARD.islands.forEach((o, i) => put(o.u, o.l, (t) => { island(t, house, i); islandKit(t, -1.45); guard(t, -3.15, -1); guard(t, 3.2, 1); }));
    put(YARD.shop.u, YARD.shop.l, (t) => { const p = place(YARD.shop.u, YARD.shop.l); glass.place(p.x, track.heightAt(p.x, p.z), p.z, p.yaw, (g) => shop(t, g, house)); });
    put(YARD.garage.u, YARD.garage.l, (t) => garage(t, house)); put(YARD.vending.u, YARD.vending.l, vending); put(YARD.mast.u, YARD.mast.l, (t) => mast(t, house));
    for (const [u, l] of [[58, 40], [-52, 40]]) put(u, l, lampPost);
    for (let i = 0; bayAt(i) < YARD.bays.to; i++) put(bayAt(i), YARD.bays.far - 0.35, (t) => carStop(t, 0, 0));
    for (let u = -62; u <= 70; u += 6.5) if (Math.abs(u - 41) > 5 && !rest) { const l = rimOf(u, -1) - 0.75; if (l > half + 5) put(u, l, (t) => flag(t, 0, 0, ['posterA', 'posterB', 'posterC', 'posterD', 'posterE', 'posterF'][Math.abs(Math.round(u / 6.5)) % 6], u)); }
    put(46.5, 44, (t) => airPost(t, 0, 0)); for (const l of [23.4, 40.6]) put(-18, l, (t) => drain(t, 0, -17.5, 17.5)); put(28, 45.4, (t) => drain(t, 0, -16, 16));
    lampChain(s, house, (u, l, y) => { const p = place(u, l); return [p.x, track.heightAt(p.x, p.z) + y, p.z]; }, (u) => rimOf(u, 1, station));
    if (area) {
      const h = REST.hotel, p = place(h.u, h.l), y = track.heightAt(p.x, p.z); put(h.u, h.l, (t) => glass.place(p.x, y, p.z, p.yaw, (g) => hotel(t, g)));
      viewDeck((u, l, fn) => { const q = place(u, l), e = place(u, rimOf(u, -1, station) + 0.6), up = track.heightAt(e.x, e.z); s.place(q.x, up, q.z, q.yaw, fn); });
      for (const u of [79, 123]) { put(u, 27, lampPost); put(u, 27, (t) => { t.box(-1.1, 0, -2.2, 1.1, 0.22, 2.2, [0.4, 0.4, 0.38], SKIN.floor); for (const z of [-1.3, 1.3]) bush(t, 0, z, [0.7, 0.8, 0.8], u + z); }); }
      for (const b of [REST.view, REST.yard]) for (let u = b.from + b.every / 2; u < b.to; u += b.every) put(u, b.far + (b === REST.view ? 0.35 : -0.35), (t) => carStop(t, 0, 0));
      put(77, 39.5, (t) => stand(t, 0, 0, 'posterC')); put(125, 39.5, (t) => stand(t, 0, 0, 'posterF'));
    }
    let tip = -STATION.long; if (!rest) while (rimOf(tip, -1) < half + track.def.runoff + 1.6) tip += 0.5;
    // Edge of the deck; in the city it stands on pillars.
    for (let i = 0; i < us.length - 1; i++) {
      const e = (u, y) => { const p = place(u, Math.max(inner + 1.4, rimOf(u, 1, station) + 0.3)); return [p.x, track.heightAt(p.x, p.z) + y, p.z]; };
      s.quad(e(us[i + 1], 0.02), e(us[i], 0.02), e(us[i], -DEPTH), e(us[i + 1], -DEPTH), [0.24, 0.24, 0.23]);
      if (area) { const w = (u, y) => { const l = rimOf(u, -1, station) - 0.45, p = place(u, l), q = place(u, l + 0.7); return [p.x, track.heightAt(q.x, q.z) + y, p.z]; }; s.quad(w(us[i], 0.02), w(us[i + 1], 0.02), w(us[i + 1], -4.2), w(us[i], -4.2), [0.3, 0.3, 0.285], SKIN.floor); }
    }
    if (station.ground === 'city') for (const u of [-70, -35, 0, 35, 70]) for (const l of [24, 46]) if (l < rimOf(u, 1) - 3) { const p = place(u, l), y = track.heightAt(p.x, p.z) - 0.4; s.place(p.x, 0, p.z, p.yaw, (t) => { t.box(-1.2, ground, -1.2, 1.2, y, 1.2, [0.22, 0.22, 0.215]); t.box(-9, y - 2, -1, 9, y, 1, [0.22, 0.22, 0.215]); }); }
    show(s.geometry(), solid, -2, true); show(glass.geometry(), panes, 2, false);

    // ---- flat things: slab under the roof, planted island, lines, arrows
    const f = new Parts(house), corner = (u, l, y) => { const p = place(u, l); return [p.x, track.heightAt(p.x, p.z) + y, p.z]; };
    const lay = (u0, u1, l0, l1, color, y = 0.03, skin = SKIN.floor, step = 3) => {
      const n = Math.max(1, Math.ceil((u1 - u0) / step)), m = Math.max(1, Math.ceil(Math.abs((typeof l1 === 'function' ? 4 : l1) - (typeof l0 === 'function' ? 0 : l0)) / step)), L = (l, u) => (typeof l === 'function' ? l(u) : l);
      for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
        const a = u0 + (u1 - u0) * i / n, b = u0 + (u1 - u0) * (i + 1) / n, at2 = (u, k) => corner(u, L(l0, u) + (L(l1, u) - L(l0, u)) * k / m, y);
        f.quad(at2(a, j + 1), at2(a, j), at2(b, j), at2(b, j + 1), color, skin, skin === SKIN.slab ? [[a, L(l0, a) + (L(l1, a) - L(l0, a)) * (j + 1) / m], [a, L(l0, a) + (L(l1, a) - L(l0, a)) * j / m], [b, L(l0, b) + (L(l1, b) - L(l0, b)) * j / m], [b, L(l0, b) + (L(l1, b) - L(l0, b)) * (j + 1) / m]].flat() : undefined);
      }
    };
    lay(-36, 0, 24, 40, [0.31, 0.31, 0.3], 0.03, SKIN.slab); lay(11, 45, YARD.bays.far + 0.5, 46, [0.34, 0.33, 0.315], 0.03, SKIN.slab);
    lay(11, 45, YARD.bays.far + 0.5, YARD.bays.far + 0.8, [0.62, 0.42, 0.02], 0.034);
    const LINE = [0.56, 0.56, 0.53];
    if (!rest) for (const k of [-1, 1]) { const end = k > 0 ? STATION.long - 4 : STATION.split; for (const [a, b] of [[-end, -46], [58, end]]) lay(a, b, (u) => lineOf(u, k) - 0.09, (u) => lineOf(u, k) + 0.09, LINE, 0.034, SKIN.floor, 4); }
    // Coloured lanes to the pumps, a crossing to the shop, hatched corners nobody may stand on.
    const tint = LOOKS[house].field.map((v) => v * 0.75 + 0.02); for (const l of [26.2, 32, 37.8]) lay(-36, 0, l - 0.42, l + 0.42, tint, 0.032);
    for (let u = 1.2; u < 10; u += 1.1) lay(u, u + 0.55, 43.3, 45.9, LINE, 0.034);
    // Where a car stops at a pump: the four corners of a box.
    for (const o of YARD.islands) for (const e of [-1, 1]) for (const a of [-1, 1]) for (const b of [-1, 1]) { const l = o.l + e * PUMP.side + b * 1.12, u = o.u + a * 2.75; lay(Math.min(u, u - a * 0.8), Math.max(u, u - a * 0.8), l - 0.05, l + 0.05, LINE, 0.038); lay(u - 0.05, u + 0.05, Math.min(l, l - b * 0.45), Math.max(l, l - b * 0.45), LINE, 0.038); }
    const hatch = (u0, u1, l0, l1) => { for (const [a, b, c, d] of [[u0, u1, l0, l0 + 0.1], [u0, u1, l1 - 0.1, l1], [u0, u0 + 0.1, l0, l1], [u1 - 0.1, u1, l0, l1]]) lay(a, b, c, d, LINE, 0.034); const w = l1 - l0; for (let u = u0; u + w <= u1 + 0.01; u += 0.95) f.quad(corner(u, l0 + 0.1, 0.034), corner(u + 0.2, l0 + 0.1, 0.034), corner(u + w, l1 - 0.1, 0.034), corner(u + w - 0.2, l1 - 0.1, 0.034), LINE, SKIN.floor); };
    hatch(-52, -42, 23.2, 26); hatch(-36, -26, 40.8, 42.6); hatch(45.4, 54, 38.4, 41.2);
    const { from, to, every, near, far } = YARD.bays;
    for (let u = from; u <= to; u += every) lay(u - 0.06, u + 0.06, near, far, LINE, 0.034);
    lay(from, to, far - 0.12, far, LINE, 0.034);
    for (const l of [30.6, 33.4]) for (let u = -34; u < 0; u += 3) lay(u, u + 1.6, l - 0.06, l + 0.06, [0.6, 0.42, 0.03], 0.036);
    if (area) {
      for (const b of [REST.view, REST.yard]) { const [a, c] = [Math.min(b.near, b.far), Math.max(b.near, b.far)]; for (let u = b.from; u <= b.to + 0.01; u += b.every) lay(u - 0.05, u + 0.05, a, c, LINE, 0.034); }
      lay(REST.yard.from, REST.yard.to, REST.yard.far - 0.12, REST.yard.far, LINE, 0.034); lay(REST.view.from, REST.view.to, REST.view.far, REST.view.far + 0.12, LINE, 0.034);
      lay(75, 127, 34.8, 42.4, [0.33, 0.32, 0.3], 0.03, SKIN.slab); for (let l = 35; l < 42; l += 1.1) lay(99, 103, l, l + 0.55, LINE, 0.036); for (let l = 13; l < 24.5; l += 1.1) lay(63.5, 67.5, l, l + 0.55, LINE, 0.036); // on foot to the doors, and from the deck
    } else if (!rest) for (const u of [-110, -86, 74, 100]) { // drawn as shapes, so the tarmac shows around them
      const l = laneOf(u), q = (a, b) => corner(u + a, l + b, 0.036); f.quad(q(0, 0.11), q(0, -0.11), q(2.6, -0.11), q(2.6, 0.11), LINE, SKIN.floor); f.quad(q(2.4, 0.45), q(2.4, -0.45), q(4, -0.01), q(4, 0.01), LINE, SKIN.floor);
    }
    show(f.geometry(), lines, 0, false);

    // ---- green between road and yard
    const sprigs = [], blades = [], rnd = seeded(station.at + 5), up = new THREE.Vector3(0, 1, 0), way = new THREE.Vector3(), turn = new THREE.Quaternion(), roll = new THREE.Quaternion();
    const grow = (list, [x, y, z], k, lean, [r, g, b]) => { turn.setFromUnitVectors(up, way.set(...lean).normalize()).multiply(roll.setFromAxisAngle(up, rnd() * 6.283)); const v = 0.75 + rnd() * 0.5; list.push({ m: new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), turn, new THREE.Vector3(k, k, k)), color: new THREE.Color(r * v, g * v, b * v) }); };
    const green = new Parts(house), wall = half + track.def.runoff + 0.3;
    if (!rest) for (let u = tip + 4; u < -tip - 4; u += 3) {
      const a = Math.min(u + 3, -tip - 4), r = (v) => Math.max(wall, rimOf(v, -1) - 0.35), c = (v, l, y) => corner(v, l, y);
      green.quad(c(u, r(u), 0.12), c(u, wall, 0.12), c(a, wall, 0.12), c(a, r(a), 0.12), [0.045, 0.062, 0.022], SKIN.floor);
      const w = r(u + 1.5) - wall;
      if (w > 2.2) green.place(...((p) => [p[0], p[1], p[2]])(c(u + 1.5, wall + w / 2, 0)), place(u, 0).yaw, (t) => { const a = Math.min(1.1, w / 2 - 0.45), k = Math.round(u / 3); bush(t, 0, -0.75, [a, 1.02 + 0.12 * Math.sin(k * 2.3), 0.92], k * 1.7); bush(t, 0.05, 0.75, [a, 0.98 + 0.14 * Math.sin(k * 3.1 + 1), 0.92], k * 1.7 + 0.9); });
      if (w > 2.2) { // the clipped hedge is all leaves; long grass at its foot
        const p = place(u + 1.5, wall + w / 2), a = Math.min(1.1, w / 2 - 0.45), s = Math.sin(p.yaw), k = Math.cos(p.yaw), y = track.heightAt(p.x, p.z);
        for (let n = 0; n < 46; n++) {
          const t = rnd() * 2 - 1, e = rnd() * 3.1416, x = Math.sign(Math.cos(e)) * Math.abs(Math.cos(e)) ** 0.7, h = Math.sin(e) ** 0.6, l = x * a * 0.93, z = t * 1.6;
          grow(sprigs, [p.x + k * l + s * z, y + 0.12 + h * (0.8 + 0.08 * Math.sin(p.x * 1.7 + z)), p.z - s * l + k * z], 0.26 + rnd() * 0.14, [k * x * 0.9, 0.25 + h, -s * x * 0.9], [0.62, 0.86, 0.42]);
        }
        for (let n = 0; n < 16; n++) { const f = rnd() < 0.5 ? -1 : 1, l = f * (a + 0.05 + rnd() * Math.max(0.1, w / 2 - a - 0.15)), z = (rnd() * 2 - 1) * 1.6; grow(blades, [p.x + k * l + s * z, y + 0.1, p.z - s * l + k * z], 0.3 + rnd() * 0.3, [0, 1, 0], [0.8, 1.05, 0.45]); }
      }
    }
    if (sprigs.length) { leaves ??= { m: keep(foliageMaterial({ leaf: [0.92, 1.0, 0.8], through: 0.6 })), hedge: keep(plantGeometry('bush', { w: 1.5, h: 1.0, cards: 4, lean: 0.6, out: 0.35, seed: 71 })), grass: keep(plantGeometry('grass', { w: 1.2, h: 0.8, cards: 4, lean: 0.4, out: 0.35, seed: 72 })) }; fields.push(scatter(set.group, [{ geometry: leaves.hedge, material: leaves.m }], sprigs, { cell: 60, cast: false, hideAt: 110 }), scatter(set.group, [{ geometry: leaves.grass, material: leaves.m }], blades, { cell: 60, cast: false, hideAt: 70 })); }
    if (!rest) show(green.geometry(), solid, -2, false);

    // ---- signs along the road
    const b = new Parts(), post = (u, name) => { const p = place(u, edgeAt(track, (station.at + u + track.length) % track.length) + 3.2); b.place(p.x, track.pointAt(station.at + u, at).y, p.z, p.yaw, (t) => { board(t, name); t.box(-2.9, -1.2, -0.3, 2, -0.6, 0.5, STEEL); }); };
    if (rest) { // on the side of the road it leaves; and before the road up to the summit, on its left
      const stood = (d, l, name) => { const p = track.pointAt(d, at); b.place(p.x + p.nx * l, p.y, p.z + p.nz * l, Math.atan2(p.tx, p.tz), (t) => { board(t, name); t.box(-2.9, -1.2, -0.3, 2, -0.6, 0.5, STEEL); }); };
      const o = track.routeOf(station.at), { at: from, taper } = o.def.from, edge = o.parent.half + o.parent.runoff + 3.2; stood(from - taper - (area ? 400 : 260), o.side * edge, `${station.name}/far`); stood(from - taper + 6, o.side * (edge + 2.5), `${station.name}/exit`);
      if (area) for (const q of track.routes) if (q.place) stood(q.def.from.at - q.def.from.taper - 200, edge, 'summit/far');
    } else { post(-STATION.long - 400, `${station.name}/far`); post(-STATION.long + 20, `${station.name}/exit`); }
    const boards = new THREE.Mesh(keep(bake(b.geometry())), solid); boards.castShadow = false; boards.renderOrder = -2; set.group.add(boards);

    for (const [bay, kind, paint, nose] of PARKED) {
      const p = place(bayAt(bay), carAt(kind)), yaw = p.yaw + (nose ? Math.PI / 2 : -Math.PI / 2);
      parked.push({ kind, paint, x: p.x, y: track.heightAt(p.x, p.z), z: p.z, yaw, dark: true, s: track.routeOf(station.at) ? station.at + bayAt(bay) : (station.at + bayAt(bay)) % track.length, rel: 0 });
    }
    if (area) for (const c of REST.parked) { const { u, l } = restAt(c), p = place(u, l); parked.push({ kind: c[1], paint: c[2], x: p.x, y: track.heightAt(p.x, p.z), z: p.z, yaw: p.yaw + (c[3] ? Math.PI / 2 : -Math.PI / 2), dark: true, s: station.at + u, rel: 0 }); }
    sets.push(set);
  });

  const lampAt = {};
  return {
    /** Cars in the parking bays, for the traffic's view (cars.js). */
    parked,
    update(focus) { for (const o of fields) o.update(focus); const far = reach(SHOW, focus.y) ** 2; for (const o of sets) { const dx = o.x - focus.x, dz = o.z - focus.z; o.group.visible = dx * dx + dz * dz < far; } },
    /** Puts the car's four real lights (tubeLight.js) at the lamps of the station it is in. @returns {boolean} whether it is in one */
    light(list, dist, lateral) {
      if (!(lamps.yard.value > 0)) return false;
      const station = track.stationNear(dist, lateral);
      if (station?.rest?.terrace) { // the four nearest lamps; each has faded out before another one takes its place
        const l = lateral + station.shift, by = REST_REAL.map((o) => [Math.hypot(o[0] - station.u, o[1] - l), o]).sort((a, b) => a[0] - b[0]), next = by[4][0];
        for (let i = 0; i < 4; i++) { const [d, [a, b, y, k]] = by[i], p = stationAt(track, station, a, b, lampAt); list[i].position.set(p.x, track.heightAt(p.x, p.z) + y, p.z); list[i].color.setRGB(1, 0.97, 0.9); list[i].intensity = k * Math.min(1, lamps.yard.value / 0.7) * Math.min(1, (next - d) / 5) * Math.max(0, Math.min(1, (34 - d) / 10)); }
        return true;
      }
      if (!station || Math.abs(station.u) > 95) return false;
      const u = station.u, k = Math.max(0, Math.min(1, (u - 2) / 8)), spots = REAL[k < 0.5 ? 0 : 1], power = Math.abs(k * 2 - 1) * Math.min(1, (95 - Math.abs(u)) / 25) * Math.min(1, lamps.yard.value / 0.7);
      for (let i = 0; i < 4; i++) { const [a, l] = spots[i], p = stationAt(track, station, a, l, lampAt); list[i].position.set(p.x, track.heightAt(p.x, p.z) + (k < 0.5 ? 4.9 : 3), p.z); list[i].color.setRGB(1, 0.99, 0.95); list[i].intensity = power * (k < 0.5 ? 46 : 20); }
      return true;
    },
    dispose() { for (const o of fields) o.dispose(); for (const o of sets) o.group.removeFromParent(); for (const t of trash) t.dispose(); },
  };
}
