// Lamp light of the port. Hundreds of square metres are lit by dozens of lamps, far more than three.js can shade: their light is
// added up once into two small pictures seen from above (bakeLamps) and read by every surface of the port. The few real lights
// near the car (createNearLights) only light the cars and shine on the wet road.
import * as THREE from 'three';

const CELL = 1.6; // m per texel
/** Brightness of the map, and of the real lights beside it: they shine on paint and water, which show a lamp far brighter than concrete does. */
const GAIN = 1.9, REAL = 0.2, DAY = 1.9; // DAY: how much stronger the lamps of the hall burn by day, when the eye is used to the sun
/** Light of a lamp at a distance: the formula of three.js point lights. */
export const falloff = (d, reach, decay = 1.6) => (d >= reach ? 0 : (1 - (d / reach) ** 4) ** 2 / Math.max(0.01, d ** decay));

/** The part of the port the light map covers. */
export const lampArea = (b) => ({ minX: b.minX - 60, maxX: b.maxX + 60, minZ: b.minZ - 60, maxZ: b.maxZ + 40 });

/**
 * What stands in the way of the light, as a map of heights seen from above.
 * @param {object[]} things { x, z, yaw, w, d, top } boxes
 */
export function blockers(things, area) {
  const nx = Math.ceil((area.maxX - area.minX) / CELL), nz = Math.ceil((area.maxZ - area.minZ) / CELL), top = new Float32Array(nx * nz);
  for (const o of things) {
    const c = Math.cos(o.yaw ?? 0), s = Math.sin(o.yaw ?? 0), nu = Math.ceil(o.w / 0.8), nv = Math.ceil(o.d / 0.8);
    for (let a = 0; a <= nu; a++) for (let b = 0; b <= nv; b++) {
      const u = (a / nu - 0.5) * o.w, v = (b / nv - 0.5) * o.d, i = Math.floor((o.x + u * c + v * s - area.minX) / CELL), j = Math.floor((o.z - u * s + v * c - area.minZ) / CELL);
      if (i >= 0 && j >= 0 && i < nx && j < nz && top[j * nx + i] < o.top) top[j * nx + i] = o.top;
    }
  }
  /** True if nothing stands between a point and a lamp. A point inside of something looks out of it first. */
  const open = (x, y, z, l) => {
    const dx = l.x - x, dz = l.z - z, n = Math.ceil(Math.sqrt(dx * dx + dz * dz) / CELL); let out = false;
    for (let k = 0; k < n; k++) {
      const t = k / n, i = Math.floor((x + dx * t - area.minX) / CELL), j = Math.floor((z + dz * t - area.minZ) / CELL);
      if (i < 0 || j < 0 || i >= nx || j >= nz) continue;
      const hit = top[j * nx + i] > y + (l.y - y) * t;
      if (!hit) out = true; else if (out) return false;
    }
    return true;
  };
  return { top, open, nx, nz, area };
}

/**
 * How much of the sky the ground sees between the stacks and houses: per cell the open share of the sky (0..1) and the mean
 * height of what hides it, m. Ground far from everything: 1.
 */
export function openSky({ top, nx, nz }) {
  const out = new Float32Array(nx * nz * 2), RAYS = 8, STEPS = [1, 2, 3.5, 6, 10, 16, 25];
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    let seen = 0, high = 0; const own = top[j * nx + i];
    for (let r = 0; r < RAYS; r++) {
      const c = Math.cos(r * 0.7854 + 0.3), s = Math.sin(r * 0.7854 + 0.3); let slope = 0, h = 0;
      for (const d of STEPS) { const x = Math.round(i + c * d), z = Math.round(j + s * d); if (x < 0 || z < 0 || x >= nx || z >= nz) break; const t = top[z * nx + x], k = (t - (own > 0 ? own * 0.5 : 0)) / (d * CELL); if (k > slope) { slope = k; h = t; } }
      seen += 1 - slope / Math.sqrt(1 + slope * slope); high += h;
    }
    const k = (j * nx + i) * 2; out[k] = seen / RAYS; out[k + 1] = high / RAYS;
  }
  return out;
}

/**
 * @param {object[]} lamps { x, y, z, color, power, reach, inside? (hangs under the roof: nothing hides it) }
 * @param {{ minX, maxX, minZ, maxZ }} area
 * @param {{ open(x, y, z, lamp): boolean }} [block] blockers(): then color[3] is the share of the light that reaches the ground
 * @returns {{ nx, nz, flux: Float32Array, color: Float32Array }} per texel: the light's direction times its strength and the
 *   strength (flux), and its mean colour, 1.2 m above the ground
 */
export function addLamps(lamps, area, block = null) {
  const nx = Math.ceil((area.maxX - area.minX) / CELL), nz = Math.ceil((area.maxZ - area.minZ) / CELL);
  const flux = new Float32Array(nx * nz * 4), color = new Float32Array(nx * nz * 4);
  for (const l of lamps) {
    const i0 = Math.max(0, Math.floor((l.x - l.reach - area.minX) / CELL)), i1 = Math.min(nx - 1, Math.ceil((l.x + l.reach - area.minX) / CELL));
    const j0 = Math.max(0, Math.floor((l.z - l.reach - area.minZ) / CELL)), j1 = Math.min(nz - 1, Math.ceil((l.z + l.reach - area.minZ) / CELL));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const dx = l.x - (area.minX + (i + 0.5) * CELL), dz = l.z - (area.minZ + (j + 0.5) * CELL), dy = l.y - 1.2;
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz), down = Math.max(0, dy / d), e = l.power * falloff(d, l.reach) * (0.05 + 0.95 * Math.min(1, down * 1.55) ** 2.5); // shades throw the light down: pools with dark road between
      if (e < 1e-4) continue;
      const k = (j * nx + i) * 4;
      flux[k] += e * dx / d; flux[k + 1] += e * dy / d; flux[k + 2] += e * dz / d; flux[k + 3] += e;
      color[k] += e * l.color[0]; color[k + 1] += e * l.color[1]; color[k + 2] += e * l.color[2];
      if (!block || l.inside || block.open(area.minX + (i + 0.5) * CELL, 0.6, area.minZ + (j + 0.5) * CELL, l)) color[k + 3] += e;
    }
  }
  for (let k = 0; k < flux.length; k += 4) if (flux[k + 3] > 0) for (let c = 0; c < 4; c++) color[k + c] /= flux[k + 3];
  return { nx, nz, flux, color };
}

/** GLSL: portLight(world point, world normal) = irradiance of the lamps; portShine = their gloss toward the eye. */
export const PORT_LIGHT_GLSL = /* glsl */`
  uniform sampler2D uPortFlux, uPortColor;
  uniform vec4 uPortAt; // min x, min z, 1 / width, 1 / depth
  uniform float uPortOn, uPortGain; uniform vec4 uArc[3]; // the welders at work nearest to the car: x, y, z, strength (weld.js)
  /** Stacks throw shadows on the ground and on what stands low; higher up the lamps reach over them. */
  uniform sampler2D uPortSky;
  /** Share of the sky light that reaches a point: little at the foot of the stacks, all of it above them. */
  float portOpen(vec3 p) {
    vec2 uv = (p.xz - uPortAt.xy) * uPortAt.zw, rim = min(uv, 1.0 - uv); if (min(rim.x, rim.y) <= 0.0) return 1.0;
    vec2 s = texture2D(uPortSky, uv).rg; return mix(s.r, 1.0, smoothstep(0.0, 1.0, p.y / max(1.0, s.g * 50.0)));
  }
  float portSeen(vec3 p) { return mix(texture2D(uPortColor, (p.xz - uPortAt.xy) * uPortAt.zw).a, 1.0, smoothstep(1.5, 9.0, p.y)); }
  vec4 portFlux(vec3 p) {
    vec2 uv = (p.xz - uPortAt.xy) * uPortAt.zw, rim = min(uv, 1.0 - uv);
    if (min(rim.x, rim.y) <= 0.0) return vec4(0.0);
    // High above the yard the lamps hang below or beside: less light, and more of it from the side.
    float up = max(0.0, p.y - 13.0);
    return texture2D(uPortFlux, uv) * vec4(1.0, 1.0 - min(1.0, up * 0.07), 1.0, 1.0) * exp(-up * 0.045) * portSeen(p) * uPortGain;
  }
  vec3 portColor(vec3 p) { return texture2D(uPortColor, (p.xz - uPortAt.xy) * uPortAt.zw).rgb; }
  vec3 arcLight(vec3 p, vec3 n) {
    float e = 0.0;
    for (int i = 0; i < 3; i++) if (uArc[i].w > 0.0) { vec3 l = uArc[i].xyz - p; float d2 = dot(l, l); e += uArc[i].w * max(0.0, dot(n, l) / sqrt(d2 + 0.01) + 0.12) / (0.6 + d2) * max(0.0, 1.0 - d2 / 1600.0); }
    return vec3(0.62, 0.8, 1.15) * e * 34.0;
  }
  vec3 portLight(vec4 flux, vec3 p, vec3 n) { return portColor(p) * max(0.0, 0.9 * dot(n, flux.xyz) + 0.1 * flux.w) + arcLight(p, n); }
  vec3 portShine(vec4 flux, vec3 p, vec3 n, vec3 toEye, float sharp) {
    float s = max(0.0, dot(reflect(-toEye, n), flux.xyz / max(flux.w, 1e-4)));
    return portColor(p) * flux.w * pow(s, sharp);
  }
`;

const half = (list) => { const out = new Uint16Array(list.length); for (let i = 0; i < list.length; i++) out[i] = THREE.DataUtils.toHalfFloat(list[i]); return out; };

/** The light map as uniforms of the port's materials. on: 0 by day. */
export function bakeLamps(lamps, bounds, night, block = null) {
  const area = lampArea(bounds);
  const { nx, nz, flux, color } = addLamps(lamps, area, block);
  const tex = (data) => {
    const t = new THREE.DataTexture(half(data), nx, nz, THREE.RGBAFormat, THREE.HalfFloatType);
    t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
    return t;
  };
  const a = tex(flux), b = tex(color), n = block ? block.nx * block.nz : 1, sky = new Uint8Array(n * 2).fill(255);
  if (block) { const o = openSky(block); for (let i = 0; i < n; i++) { sky[i * 2] = o[i * 2] * 255; sky[i * 2 + 1] = Math.min(255, o[i * 2 + 1] * 5.1); } }
  const c = new THREE.DataTexture(sky, block?.nx ?? 1, block?.nz ?? 1, THREE.RGFormat); c.unpackAlignment = 1; c.magFilter = c.minFilter = THREE.LinearFilter; c.needsUpdate = true;
  return {
    uniforms: { uPortFlux: { value: a }, uPortColor: { value: b }, uPortSky: { value: c }, uPortAt: { value: new THREE.Vector4(area.minX, area.minZ, 1 / (nx * CELL), 1 / (nz * CELL)) }, uPortOn: { value: night ? 1 : 0 }, uPortGain: { value: night ? GAIN : GAIN * DAY }, uArc: { value: [0, 1, 2].map(() => new THREE.Vector4()) } },
    dispose() { a.dispose(); b.dispose(); c.dispose(); },
  };
}

const POINTS = '#if ( NUM_POINT_LIGHTS > 0 ) && defined( RE_Direct )', SPOTS = '#if ( NUM_SPOT_LIGHTS > 0 ) && defined( RE_Direct )';
/** The light loop of three.js without point lights: their light is in the map already. */
export const lightsWithoutLamps = () => {
  const c = THREE.ShaderChunk.lights_fragment_begin;
  if (!c.includes(POINTS)) throw new Error('three.js changed its light chunk: js/world/port/light.js needs an update');
  return c.replace(POINTS, '#if 0');
};
/** The light loop with only the gloss of point lights, for the wet ground. */
export const lightsGlossOnly = () => {
  const c = THREE.ShaderChunk.lights_fragment_begin;
  if (!c.includes(SPOTS)) throw new Error('three.js changed its light chunk: js/world/port/light.js needs an update');
  return c.replace(SPOTS, `reflectedLight.directDiffuse = vec3(0.0);\nreflectedLight.directSpecular *= mix(0.12, 1.0, max(film, puddle)); // dry concrete hardly shines\n${SPOTS}`);
};

/**
 * Real lights at the lamps nearest to the car; always the same number, so no shader is compiled again.
 * `far`: stand-ins for the next lamps, only for their streaks on the wet road (main.js wetSpots).
 */
export function createNearLights(group, lamps, count, farCount = 18, block = null) {
  const near = [], far = [], n = lamps.length;
  for (let i = 0; i < count; i++) { const l = new THREE.PointLight('#ffffff', 0, 60, 1.6); l.userData.streak = [1, 1, 1]; group.add(l); near.push(l); }
  if (count) for (let i = 0; i < farCount; i++) far.push({ position: new THREE.Vector3(), intensity: 0, userData: { streak: [1, 1, 1, 0] } });
  const order = Array.from({ length: n }, (_, i) => i), dist = new Float64Array(n), shown = new Float32Array(n).fill(1), all = [...near, ...far];
  return {
    near, far,
    /** shine 0..1: how much the lamps streak on the ground at the focus (0 on a dry floor under a roof). */
    update(focus, shine = 1) {
      if (!count) return;
      for (let i = 0; i < n; i++) dist[i] = Math.sqrt((lamps[i].x - focus.x) ** 2 + (lamps[i].z - focus.z) ** 2);
      // Nearly sorted from the last frame: insertion sort, no allocation.
      for (let i = 1; i < n; i++) { const a = order[i]; let j = i - 1; while (j >= 0 && dist[order[j]] > dist[a]) { order[j + 1] = order[j]; j--; } order[j + 1] = a; }
      const edge = dist[order[Math.min(count, n - 1)]], rim = dist[order[Math.min(all.length, n - 1)]];
      for (let i = 0; i < all.length; i++) {
        const l = all[i], s = lamps[order[i]];
        if (!s) { l.intensity = 0; continue; }
        const d = dist[order[i]], last = i < count ? edge : rim;
        l.position.set(s.x, s.y, s.z);
        // A lamp behind a stack has no mirror image on the road.
        const at = 2 / (2 + s.y), seen = !block || block.open(focus.x + (s.x - focus.x) * at, 0.3, focus.z + (s.z - focus.z) * at, s) ? 1 : 0;
        shown[order[i]] += Math.max(-0.08, Math.min(0.08, seen - shown[order[i]]));
        const st = l.userData.streak; st[0] = s.color[0]; st[1] = s.color[1]; st[2] = s.color[2]; st[3] = s.z > 12 ? 0 : shown[order[i]] * shine * 0.2 / (s.power * REAL); // over the water its streak would lie in the air
        // The farthest of them fades out before another lamp takes its place.
        l.intensity = s.power * REAL * Math.min(1, Math.max(0, (last - d) / 12));
        if (i < count) { l.color.setRGB(st[0], st[1], st[2]); l.distance = s.reach; }
      }
    },
  };
}
