// What years of use leave on the tarmac of a fuel station, and the chains of lamps along its outer wall.
import { matteMaterial } from '../matte.js';
import { OVER } from './surfaces.js';
import { YARD } from '../../track/stations.js';
import { SKIN } from './stationParts.js';

/** Circles drawn by drifting cars: u, l, radius in m. Clear of the slab under the pumps. */
const RINGS = [[64, 27, 7.5], [70, 31, 9.5], [-60, 33, 6.5], [6, 34, 5.2]];

/** Dark film over the tarmac: mended fields with sealed rims, joints of the paver, oil in the bays, tyre marks. Needs `aYard` (l, height, u). */
export function wearMaterial(noise) {
  return matteMaterial({ color: 0xffffff, ...OVER, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }, (s) => {
    s.uniforms.tNoise = { value: noise };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aYard; varying vec3 vYard;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvYard = aYard;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      uniform sampler2D tNoise; varying vec3 vYard;
      float one(vec2 p) { return fract(sin(dot(p, vec2(12.99, 78.23))) * 4375.85); }
      /** A line of half width w at distance d, never thinner than a pixel but then fainter. */
      float seam(float d, float w) { float px = max(fwidth(d), 1e-4); return (1.0 - smoothstep(w, w + px, abs(d))) * min(1.0, 2.0 * w / px); }`)
      .replace('#include <color_fragment>', `
        vec2 at = vYard.zx; vec4 broad = texture2D(tNoise, at * 0.031), grain = texture2D(tNoise, at * 0.43), wob = texture2D(tNoise, at * 0.11);
        float dark = 0.0, tone = 0.012;
        // Mended fields: one in three cells of 15 x 9 m holds a rectangle with a tarred rim.
        vec2 cell = floor(at / vec2(15.0, 9.0)), in2 = (fract(at / vec2(15.0, 9.0)) - 0.5) * vec2(15.0, 9.0), size = vec2(2.2 + 4.2 * one(cell + 3.1), 1.1 + 2.4 * one(cell + 7.7));
        vec2 rim = abs(in2 - vec2(1.0, 0.6) * (one(cell + 1.3) - 0.5)) - size; float d = max(rim.x, rim.y) + 0.03 * (wob.g - 0.5), px = max(fwidth(d), 1e-3), is = step(one(cell), 0.36);
        dark = max(dark, is * (1.0 - smoothstep(-px, px, d)) * (0.2 + 0.22 * one(cell + 5.0)) * (0.8 + 0.4 * grain.g)); dark = max(dark, is * seam(d, 0.045) * 0.75);
        // Joints between the lanes of the paver, sealed here and there.
        float lane = (fract(at.y / 4.3) - 0.5) * 4.3 + 0.12 * (broad.g - 0.5); dark = max(dark, seam(lane, 0.02) * 0.6 * smoothstep(0.35, 0.6, broad.b));
        dark = max(dark, smoothstep(0.58, 0.78, wob.r * 0.55 + broad.r * 0.5) * 0.3);
        // Oil where cars stand in the bays.
        if (at.x > ${YARD.bays.from.toFixed(1)} && at.x < ${YARD.bays.to.toFixed(1)}) { float bay = (at.x - ${YARD.bays.from.toFixed(1)}) / ${YARD.bays.every.toFixed(2)}, id = floor(bay); vec2 q = vec2((fract(bay) - 0.5) * 2.7, at.y - 41.0 + 1.4 * one(vec2(id, 2.0))); dark = max(dark, (1.0 - smoothstep(0.1, 0.75, length(q * vec2(1.0, 0.8)) + 0.5 * (grain.r - 0.5))) * (0.25 + 0.5 * one(vec2(id, 9.0)))); }
        // Tyre marks: two tracks a wheelbase apart, worn off in places.
        const vec3 RING[${RINGS.length}] = vec3[${RINGS.length}](${RINGS.map((r) => `vec3(${r.map((v) => v.toFixed(2)).join(', ')})`).join(', ')});
        for (int i = 0; i < ${RINGS.length}; i++) { vec2 q = at - RING[i].xy; float r = length(q + 0.8 * (broad.rg - 0.5)) - RING[i].z, turn = atan(q.y, q.x), worn = smoothstep(-0.75, 0.35, sin(turn * 1.5 + float(i) * 2.1)); for (int k = 0; k < 2; k++) dark = max(dark, seam(r - float(k) * 1.55, 0.11) * worn * (0.42 + 0.35 * grain.g)); }
        diffuseColor = vec4(vec3(tone), clamp(dark, 0.0, 0.8) * smoothstep(at.x > 0.0 ? 156.0 : 118.0, at.x > 0.0 ? 134.0 : 96.0, abs(at.x)));`);
  }, 'station-wear');
}

/** Lamps on a wire between posts on the outer wall: bulbs at the sea and under the stars, small lanterns in the city. corner(u, l, y) gives the world. */
export function lampChain(s, house, corner, rim, free = () => true) {
  const color = [[4.2, 3.3, 2.1], [3.6, 3.3, 2.7], [3.4, 1.2, 0.5], [2.8, 1.0, 0.4], [4.0, 2.7, 1.3], [2.8, 1.2, 0.5]][house], round = house > 1 && house !== 4, step = 8, high = 4.7;
  for (const [a, b] of [[-74, -34], [46, 78]]) for (let u = a; u <= b; u += step) {
    const l = rim(u) + 0.12; if (free(u, u)) s.tube([corner(u, l, 0.4), corner(u, l, high + 0.12)], [0.05, 0.035], [0.12, 0.125, 0.13], 7);
    if (u + step > b || !free(u, u + step)) continue;
    const wire = []; for (let k = 0; k <= 10; k++) { const t = k / 10, v = u + step * t; wire.push(corner(v, l + (rim(u + step) + 0.12 - l) * t, high - 0.75 * 4 * t * (1 - t))); }
    s.tube(wire, 0.012, [0.03, 0.03, 0.03], 4);
    for (let k = 1; k < 10; k += round ? 2 : 1) { const [x, y, z] = wire[k], r = round ? 0.14 : 0.055; s.tube([[x, y - r * 2.4, z], [x, y - r * 2, z], [x, y - r * 1.2, z], [x, y - r * 0.4, z], [x, y, z]], [r * 0.3, r * 0.8, r, r * 0.8, r * 0.3], color, round ? 9 : 6, SKIN.glow); }
  }
}
