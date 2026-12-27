// The great bridge of the road over the mountains: two pylons that grow out of the gorge and close above the road, a fan of cables on
// both sides of the deck, piers where the ground falls away, light on the pylons at night.
import * as THREE from 'three';
import { Steel } from '../port/build.js';
import { builtMaterial, FACE } from './surfaces.js';
import { FAR_DEPTH } from './sea.js';
import { reach } from './shore.js';

/** m along the route: pylons with their cables [how many, m of the first one from the pylon, m between two], piers. */
export const GREAT = Object.freeze({ pylons: [{ at: 3297, cables: [7, 13, 9] }, { at: 3424, cables: [6, 13, 8.6] }], piers: [3243, 3361, 3483], top: 67, fork: 33 });
const PALE = [0.5, 0.5, 0.48], GREY = [0.3, 0.31, 0.31], STONE = [0.27, 0.265, 0.25], ROPE = [0.62, 0.63, 0.62], DEPTH = 1.5;
const { steel: BAR, plates: PLATES, stone: ROCK, plain: PLAIN } = FACE;

/**
 * @param {THREE.Group} group @param {object} track contract Track @param {object} land createLand()
 * @param {{ map: object, noise: THREE.Texture, on: { value: number }, cast?: boolean }} look on: its lamps burn, 0..1
 * @returns {{ root, glows: object[], update(focus), dispose() }}
 */
export function createPassBridge(group, track, land, { map, noise, on, cast = false }) {
  const root = new THREE.Group(), trash = [], keep = (x) => { trash.push(x); return x; }, glows = [], at = {}, road = track.routes?.find((o) => o.id === 'mountain'); root.name = 'pass bridge'; group.add(root);
  if (!road) return { root, glows, update() {}, dispose() { root.removeFromParent(); } };
  const edge = road.half + road.def.runoff + 0.85, spot = (u, l, y) => { const p = track.pointAt(road.base + u, at); return [p.x + p.nx * l, p.y + y, p.z + p.nz * l]; };
  const stands = GREAT.pylons.map((o) => { const p = track.pointAt(road.base + o.at, {}); return { at: new THREE.Vector4(p.x, p.y, p.z, 0), way: new THREE.Vector2(p.tx, p.tz) }; });
  const mat = keep(builtMaterial({
    map, noise, on, key: '-passbridge', far: FAR_DEPTH.land,
    uniforms: { uStand: { value: stands.map((o) => o.at) }, uWay: { value: stands.map((o) => o.way) } }, head: 'uniform vec4 uStand[2]; uniform vec2 uWay[2];',
    // Lamps on the deck throw their light up the pylons, others under the deck throw it down into the gorge.
    light: `if (uOn > 0.0) for (int i = 0; i < 2; i++) {
      vec3 off = vAt - uStand[i].xyz; float ahead = dot(off.xz, uWay[i]), up = off.y;
      if (abs(ahead) < 9.0) { float hit = 0.35 + 0.8 * abs(dot(sWorldN.xz, uWay[i])); irradiance += uOn * hit * (up > 0.5 ? vec3(1.0, 0.8, 0.55) * 1.7 * exp(-up / 30.0) * smoothstep(0.5, 7.0, up) : vec3(1.0, 0.72, 0.42) * 0.8 * exp((up + 3.0) / 34.0)); }
    }`,
  }));
  const mid = track.pointAt(road.base + 3360, {}), show = (s, shadow = cast) => { const m = new THREE.Mesh(keep(s.geometry()), mat); m.castShadow = shadow; m.receiveShadow = true; m.renderOrder = -2; root.add(m); };
  /** A shaft with eight sides through rings [x, y, half width, half depth]. */
  const shaft = (t, rings, color, skin) => {
    const c = ([X, Y, w, d]) => { const q = Math.min(w, d) * 0.32; return [[X - w + q, Y, d], [X + w - q, Y, d], [X + w, Y, d - q], [X + w, Y, q - d], [X + w - q, Y, -d], [X - w + q, Y, -d], [X - w, Y, q - d], [X - w, Y, d - q]]; };
    for (let i = 0; i < rings.length - 1; i++) { const a = c(rings[i]), b = c(rings[i + 1]); for (let k = 0; k < 8; k++) t.quad(a[k], a[(k + 1) % 8], b[(k + 1) % 8], b[k], color, skin); }
    const e = c(rings.at(-1)); for (let k = 1; k < 4; k++) t.quad(e[0], e[k], e[k + 1], e[k + 1], color, skin); for (let k = 4; k < 7; k++) t.quad(e[0], e[k], e[k + 1], e[k + 1], color, skin);
  };
  for (const { at: u, cables: [many, first, step] } of GREAT.pylons) {
    const s = new Steel(), p = track.pointAt(road.base + u, {}), y = p.y, side = edge + 2.4, spread = (h) => (h < y ? side + (y - h) * 0.07 : side - (side - 1.1) * Math.min(1, (h - y) / GREAT.fork)), yaw = Math.atan2(p.tx, p.tz);
    s.place(p.x, 0, p.z, yaw, (t) => {
      let low = Infinity; for (const f of [-1, 1]) {
        const far = side + 9, g = Math.min(...[-5, 0, 5].map((k) => land.heightAt(p.x + p.nx * f * far + p.tx * k, p.z + p.nz * f * far + p.tz * k))), x = f * spread(g); low = Math.min(low, g);
        t.box(x - 5, g - 8, -6, x + 5, g + 2.4, 6, STONE, ROCK); t.box(x - 4, g + 2.4, -4.8, x + 4, g + 3.4, 4.8, STONE, ROCK);
        const H = [g + 3.2, g + (y - g) * 0.3, g + (y - g) * 0.62, y - 6, y + 3, y + GREAT.fork * 0.5, y + GREAT.fork + 1.5];
        shaft(t, H.map((h) => { const k = Math.max(0, (y - h) / 110); return [f * spread(h), h, 1.15 + 1.1 * k, 1.8 + 1.7 * k]; }), PALE, PLATES);
        for (const e of [-1, 1]) t.beam([f * spread(g + 8), g + 8, e * 3.15], [f * spread(y - 8), y - 8, e * 1.95], 0.5, 0.2, GREY, BAR); // a line of shadow
        for (const h of H.slice(1, 5)) { const k = Math.max(0, (y - h) / 110), x1 = f * spread(h), w = 1.3 + 1.1 * k, d = 1.95 + 1.7 * k; t.box(x1 - w, h - 0.16, -d, x1 + w, h + 0.16, d, GREY, BAR); }
      }
      // Beams: under the deck, and halfway down.
      const tie = (h, tall, d) => { const w = spread(h) - 0.6; t.box(-w, h, -d, w, h + tall, d, PALE, PLATES); for (const e of [-1, 1]) t.box(-w, h + tall - 0.3, e * d - 0.15, w, h + tall, e * d + 0.15, GREY, BAR); };
      tie(y - DEPTH - 3.4, 3.1, 1.7); tie(low + (y - low) * 0.5, 3.6, 1.5);
      // The mast that carries the cables.
      shaft(t, [[0, y + GREAT.fork - 3, 2.1, 1.85], [0, y + GREAT.fork + 5, 1.45, 1.8], [0, y + GREAT.top, 1.05, 1.5]], PALE, PLATES); t.box(-1.4, y + GREAT.top, -1.8, 1.4, y + GREAT.top + 0.5, 1.8, GREY, BAR); t.tube([[0, y + GREAT.top + 0.5, 0], [0, y + GREAT.top + 4.5, 0]], [0.09, 0.04], GREY, 6, PLAIN);
      for (const e of [-1, 1]) t.box(-0.5, y + GREAT.fork + 6, e * 1.62 - 0.12, 0.5, y + GREAT.top - 1.5, e * 1.62 + 0.12, GREY, BAR);
    });
    show(s);
    const c = new Steel(); for (const f of [-1, 1]) for (const way of [-1, 1]) for (let i = 0; i < many; i++) {
      const h = y + GREAT.fork + 7 + (GREAT.top - GREAT.fork - 9) * ((i + 0.5) / many), a = spot(u + way * (first + i * step), f * edge, 0.35), b = [p.x + p.tx * way * 1.6 + p.nx * f * 0.4, h, p.z + p.tz * way * 1.6 + p.nz * f * 0.4], part = (k) => a.map((v, j) => v + (b[j] - v) * k);
      c.tube([a, b], 0.085, ROPE, 6, PLAIN); c.tube([a, part(0.05)], 0.16, GREY, 7, PLAIN); c.box(a[0] - 0.32, a[1] - 1.3, a[2] - 0.32, a[0] + 0.32, a[1] + 0.12, a[2] + 0.32, GREY, BAR);
    }
    show(c, false);
    glows.push({ x: p.x, y: y + GREAT.top + 4.6, z: p.z, color: [3.2, 0.12, 0.06], size: 2.4, blink: 1 }); for (const f of [-1, 1]) glows.push({ x: p.x + p.nx * f * (side + 0.2), y: y + 1.6, z: p.z + p.nz * f * (side + 0.2), color: [1.2, 0.86, 0.5], size: 1, lamp: true });
  }
  {
    const s = new Steel(); for (const u of GREAT.piers) {
      const p = track.pointAt(road.base + u, {}), g = Math.min(land.heightAt(p.x + p.nx * 4, p.z + p.nz * 4), land.heightAt(p.x - p.nx * 4, p.z - p.nz * 4), land.heightAt(p.x, p.z)), h = p.y - DEPTH; if (h - g < 4) continue; const k = Math.min(1, (h - g) / 120);
      s.place(p.x, 0, p.z, Math.atan2(p.tx, p.tz), (t) => { t.box(-4.6 - k, g - 6, -3 - k, 4.6 + k, g + 1.4, 3 + k, STONE, ROCK); shaft(t, [[0, g + 1, 2.6 + 1.2 * k, 1.1 + 1.1 * k], [0, h - 5, 2.5, 1.1], [0, h, 5.4, 1.25]], PALE, PLATES); });
    }
    show(s);
  }
  for (let u = 3236; u <= 3486; u += 25) for (const f of [-1, 1]) { const q = spot(u, f * edge, 0.95); glows.push({ x: q[0], y: q[1], z: q[2], color: [0.62, 0.5, 0.32], size: 0.5, lamp: true }); }
  return {
    root, glows,
    update(focus) { const dx = mid.x - focus.x, dz = mid.z - focus.z, far = reach(2600, focus.y); root.visible = dx * dx + dz * dz < far * far; },
    dispose() { root.removeFromParent(); for (const t of trash) t.dispose(); },
  };
}
