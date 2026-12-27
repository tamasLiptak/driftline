// The roads that leave the ring (js/track/routes.js) on screen: tarmac, shoulders, the edge of the deck, the paved nose where such
// a road leaves or joins, pillars under its bridges and a round place on its way.
import * as THREE from 'three';
import { asphaltMaterial, dryingRoad, strip } from '../road.js';
import { scatter } from '../instances.js';
import { lightsWithoutLamps } from '../port/light.js';
import { crossings, flares } from '../../track/routes.js';
import { reach } from './shore.js';
import { LAMP_MAP_GLSL } from './streetLamps.js';

const CHUNK = 150, HIDE = 1500;  // m of road per piece; pieces farther away are not drawn
const DEPTH = 1.5;               // thickness of the deck
const PILLARS = 45;              // m between two pillars
const LIFT = 0.022;              // over the shoulder of the ring where both lie on each other

/** Where lanes open beside a road its edge line is broad and broken, and no dust of a shoulder lies there. open: stretches [from, to, side 1 | -1, line: 0 leaves the line], at most OPEN. */
const OPEN = 12;
export function dashed(m, open) {
  const before = m.onBeforeCompile, name = m.customProgramCacheKey, at = Array.from({ length: OPEN }, (_, i) => new THREE.Vector4(...(open[i] ? [open[i][0], open[i][1], open[i][2] ?? 1, open[i][3] ?? 1] : [-9, -9, 1, 0]))); if (open.length > OPEN) throw new Error('routeRoads.js: too many junctions for the road');
  m.onBeforeCompile = function (s, r) {
    before.call(this, s, r);
    const line = s.fragmentShader.match(/paint = bar\(abs\(lat\) - (?:[\d.]+, 0\.09|\(hw - 0\.42\), 0\.075)\);/)?.[0]; if (!line) throw new Error('routeRoads.js: the edge line of the road is gone');
    s.uniforms.uOpen = { value: at }; s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform vec4 uOpen[${OPEN}];`)
      .replace(/float dust = [^;]*;/, (dust) => `vec2 opened = vec2(0.0); for (int i = 0; i < ${OPEN}; i++) opened = max(opened, step(uOpen[i].x, vRoad.y) * step(vRoad.y, uOpen[i].y) * step(0.0, lat * uOpen[i].z) * vec2(1.0, uOpen[i].w)); ${dust} dust *= 1.0 - opened.x;`)
      .replace(line, line + `\nif (opened.y > 0.5) { float w = abs(abs(lat) - ${line.match(/lat\) - (.+), 0/)[1]}); paint = (1.0 - smoothstep(0.21, 0.21 + fwidth(w), w)) * step(fract(vRoad.y / 8.0), 0.5); }`);
  };
  m.customProgramCacheKey = function () { return name.call(this) + '|dashed'; };
  return m;
}

/** Tarmac of such a road: lit by the lamps of the ring where it is near them. center 1: old, with cracks and patches like that of a pass. */
function routeAsphalt(tex, map, lanes, roof, center = 0) {
  const m = dryingRoad(asphaltMaterial(tex.asphalt, tex.noise, 1e6, -1e6, center, center ? 0 : lanes), lanes), before = m.onBeforeCompile, name = m.customProgramCacheKey;
  m.onBeforeCompile = function (s, r) {
    before.call(this, s, r);
    Object.assign(s.uniforms, map.uniforms); s.uniforms.uRoofed = { value: new THREE.Vector2(...(roof ?? [-9, -9])) };
    const wets = 'film = clamp(filmHere *'; if (!s.fragmentShader.includes(wets)) throw new Error('routeRoads.js: the wet film of the road is gone');
    if (!s.fragmentShader.includes('iblIrradiance += uSkyLight;')) throw new Error('routeRoads.js: the road has no sky light to stand beside');
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vLampAt;').replace('#include <project_vertex>', '#include <project_vertex>\nvLampAt = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vLampAt; uniform vec2 uRoofed;\n${LAMP_MAP_GLSL}`)
      // Under the roof of a gallery: dry, and the sky only comes in between the columns.
      .replace(wets, `film = clamp((1.0 - smoothstep(-3.0, 4.0, min(vRoad.y - uRoofed.x, uRoofed.y - vRoad.y))) * filmHere *`)
      .replace('iblIrradiance += uSkyLight;', 'iblIrradiance += uSkyLight * (1.0 - smoothstep(-2.0, 7.0, min(vRoad.y - uRoofed.x, uRoofed.y - vRoad.y)) * (0.45 + 0.4 * smoothstep(-6.0, 5.0, vRoad.x))) + lampsAt(vLampAt, vec3(0.0, 1.0, 0.0));').replace('#include <lights_fragment_begin>', lightsWithoutLamps());
  };
  m.customProgramCacheKey = function () { return `${name.call(this)}|route`; };
  m.polygonOffset = true; m.polygonOffsetFactor = -3; m.polygonOffsetUnits = -3;
  return m;
}

/**
 * @param {THREE.Group} group @param {object} track contract Track @param {object} land createLand()
 * @param {{ tex, map, concrete: THREE.Material, mood }} o
 */
export function createRoutes(group, track, land, { tex, map, concrete, mood }) {
  const root = new THREE.Group(), trash = [], keep = (x) => { trash.push(x); return x; }, pieces = [], roads = [], pillars = [];
  root.name = 'routes'; group.add(root);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3(), s = new THREE.Vector3();
  const add = (g, m, x, z, order) => { g.computeVertexNormals(); const mesh = new THREE.Mesh(keep(g), m); mesh.receiveShadow = true; mesh.renderOrder = order; root.add(mesh); pieces.push({ mesh, x, z }); };
  for (const o of track.routes) {
    const { points: pts, half } = o, wall = half + (o.def.runoff ?? track.def.runoff), out = wall + 0.45, side = o.side, ringHalf = o.parent.half, own = (list) => list.filter(([a]) => track.routeOf(Math.max(0, a)) === o).map(([a, b, ...more]) => [a - o.base, b - o.base, ...more]),
      yards = [...own(crossings(track)), ...track.stations.filter((y) => y.rest && track.routeOf(y.at) === o).flatMap((y) => [[y.at - o.base + y.rest.from + 14, y.at - o.base + y.rest.to, 1], ...(y.rest.terrace ? [[y.at - o.base + y.rest.from + 14, y.at - o.base + y.rest.to - 14, -1]] : [])]),
        [-o.def.from.taper, o.open[0], -side, 0], [o.length - o.open[1], o.length + o.def.to.taper, -side, 0]], tar = keep(dashed(routeAsphalt(tex, map, o.def.lanes, o.def.cuts?.find((c) => c.roof)?.roof), yards)); roads.push(tar);
    tar.envMapIntensity = mood.env;
    const old = o.def.wild ? keep(dashed(routeAsphalt(tex, map, o.def.lanes, null, 1), yards)) : null; if (old) { roads.push(old); old.envMapIntensity = mood.env; }
    const last = pts.length - 1, reachOf = o.place ? Math.round((o.place.r - 1) / o.step) : 0, whole = o.place ? [[0, o.place.at - reachOf], [o.place.at + reachOf, last]] : [[0, last]], wild = (o.def.wild ?? []).map((w) => w.map((u) => Math.round(u / o.step))), inWild = (i) => wild.some(([a, b]) => i >= a && i < b),
      parts = whole.flatMap(([a, b]) => { const cuts = [a, ...wild.flat().filter((i) => i > a && i < b), b]; return cuts.slice(1).map((c, k) => [cuts[k], c]); });
    /** Up to where the tarmac of the road it leaves reaches, m from its own middle toward its outer side; and whether the paved nose still fills the space between both. */
    const rim = (i) => { const l = o.lat[i]; return l < Infinity ? ringHalf - 0.05 - l : -Infinity; }, nose = (i) => o.lat[i] < ringHalf + wall + 1.6;
    for (const [begin, stop] of parts) for (let from = begin; from < stop; from += CHUNK) {
      const rows = Math.min(CHUNK, stop - from) + 1, mid = pts[Math.min(stop, from + CHUNK / 2)];
      const put = (e, i, l, y) => { const p = pts[from + i], w = wall - 0.1, a = Math.max(-w, Math.min(w, l)); e.x = p.x + p.nx * l; e.z = p.z + p.nz * l; e.y = track.heightAt(p.x + p.nx * a, p.z + p.nz * a) + y; };
      add(strip(rows, 9, false, (i, j, e) => { const h = half, a = Math.min(h, nose(from + i) ? rim(from + i) : Math.max(-h, rim(from + i))), l = side > 0 ? a + (h - a) * j / 8 : -h + (h - a) * j / 8; put(e, i, l, LIFT); e.e[0] = l; e.e[1] = (from + i) * o.step; e.e[2] = half; e.e[3] = 0; }, 'aRoad'), inWild(from) ? old : tar, mid.x, mid.z, -1); if (inWild(from)) continue; // its edge: passEdgeBuild.js
      const line = [[half - 0.1, 0.012], [wall - 0.6, 0.025], [out, 0.025], [out, -DEPTH], [-out, -DEPTH], [-out, 0.025], [-wall + 0.6, 0.025], [-half + 0.1, 0.012]];
      add(strip(rows, line.length, false, (i, j, e) => { const [l, y] = line[j], k = from + i; put(e, i, nose(k) && (side > 0 ? j > 3 : j < 4) ? side * rim(k) : l, y); }), concrete, mid.x, mid.z, 0);
    }
    // Its lanes open beside the ring before its first metre and close behind its last one.
    for (const [a, b, edge] of flares(track.def).filter((f) => f[4] === o.def)) {
      const start = b === o.def.from.at, end = start ? o.def.from : o.def.to, rows = Math.round(b - a) + 1, mid = track.pointAt((a + b) / 2), at = {};
      const put = (e, d, l, y) => { const p = track.pointAt(d, at), k = side * Math.min(l, edge(d) - 0.1), m = side * l; e.x = p.x + p.nx * m; e.z = p.z + p.nz * m; e.y = track.heightAt(p.x + p.nx * k, p.z + p.nz * k) + y; }, row = (i) => a + (b - a) * i / (rows - 1);
      add(strip(rows, 9, false, (i, j, e) => { const d = row(i), l = ringHalf - 0.05 + Math.max(0, edge(d) - 1 - ringHalf) * (side > 0 ? j : 8 - j) / 8; put(e, d, l, LIFT); e.e[0] = side * l - end.l; e.e[1] = start ? d - b : o.length + d - a; e.e[2] = half; e.e[3] = 0; }, 'aRoad'), tar, mid.x, mid.z, -1);
      const deck = (w) => [[w - 1.1, 0.012], [w - 0.6, 0.025], [w + 0.45, 0.025], [w + 0.45, -DEPTH], [ringHalf + 1, -DEPTH]];
      add(strip(rows, 5, false, (i, j, e) => { const d = row(i), [l, y] = deck(edge(d))[side > 0 ? j : 4 - j]; put(e, d, l, y); }), concrete, mid.x, mid.z, 0);
    }
    if (o.place) {
      const { x, z, r } = o.place, N = 72, R = r + 1.0, y = track.heightAt(x, z), round = (list, name, fill) => strip(N + 1, list.length, false, (i, j, e) => { const a = i / N * Math.PI * 2, [d, up] = list[j]; e.x = x + Math.cos(a) * d; e.z = z + Math.sin(a) * d; e.y = track.heightAt(x + Math.cos(a) * Math.min(d, r - 0.3), z + Math.sin(a) * Math.min(d, r - 0.3)) + up; fill?.(e, d); }, name);
      add(round([0.01, r * 0.35, r * 0.7, r + 0.1].map((d) => [d, LIFT + 0.004]), 'aRoad', (e) => { e.e[0] = e.x - x; e.e[1] = e.z - z; e.e[2] = 3000; e.e[3] = -1; }), tar, x, z, -1);
      add(round([[r, 0.012], [R, 0.02], [R, -DEPTH - 1]]), concrete, x, z, 0);
    }
    for (const [a, b, own] of o.def.bridges ?? []) if (!own) for (let u = a + PILLARS / 2; u < b; u += PILLARS) {
      const p = track.pointAt(o.base + u), foot = land.heightAt(p.x, p.z) - 3, h = p.y - DEPTH - foot, big = 1 + Math.min(1, Math.max(0, h - 20) / 40) * 0.6;
      if (h < 3.5 || track.routes[0].lat[Math.round(u)] < 24) continue;
      pillars.push({ m: m4.compose(v.set(p.x, foot, p.z), q.setFromAxisAngle(Y, Math.atan2(p.tx, p.tz)), s.set(big, h, big)).clone() });
    }
  }
  const legs = scatter(root, [{ geometry: keep(new THREE.BoxGeometry(4.4, 1, 1.9).translate(0, 0.5, 0)), material: concrete }], pillars, { cell: 300, hideAt: HIDE });
  return {
    root,
    /** The sky in a wet road (day.js changes the look in place). */
    follow(scene) { for (const m of roads) { m.envMap = scene.environment; m.envMapIntensity = mood.env; } },
    update(focus) { const far = reach(HIDE, focus.y) ** 2; legs.update(focus); for (const o of pieces) { const dx = o.x - focus.x, dz = o.z - focus.z; o.mesh.visible = dx * dx + dz * dz < far; } },
    dispose() { root.removeFromParent(); legs.dispose(); for (const t of trash) t.dispose(); },
  };
}
