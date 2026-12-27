// The material of the city: one shader draws every front. Behind each opening lies a room the eye can look into, with a back wall
// painted on the sheet (citySigns.js), furniture, curtains; the wall around it has its joints, bricks, stairwells and floors of
// machines. By day curtains and rooms take the light of the sky, at night lamps burn in some of them.
import { power, POWER_GLSL } from './power.js';
import { matteMaterial } from '../matte.js';
import { HAZE_GLSL } from '../haze.js';
import { portSurfaces, SURFACE_GLSL } from '../port/surfaces.js';
import { SKY_AT, skyAtUniforms } from './skyAt.js';
import { FAR_DEPTH } from './sea.js';
import { lampLit } from './streetLamps.js';
import { FRONT } from './cityPlan.js';
import { SHEET, ROOM_AT } from './citySigns.js';

/** What a face is. Fronts 0..9 as in cityPlan.js, side: a wall with few windows; the part behind the point is the seed of the house. */
export const FACE = { side: 10, roof: 11, paint: 12, sign: 13, glow: 14, street: 15, screen: 16, mural: 17, leaf: 18, brick: 19 };

/** The opening in every bay: lower left and upper right corner in m; how far back the pane lies, how much it mirrors, share of lit rooms, m between two bars. */
const OPEN = [
  [0.04, 0.75, 1.46, 3.85, 0.05, 0.3, 0.44, 0], [0.22, 0.95, 2.98, 3.15, 0.34, 0.13, 0.5, 1.38], [0.5, 0.1, 4.1, 2.38, 0.12, 0.12, 0.6, 1.8], [0.62, 0.9, 2.08, 2.65, 0.26, 0.12, 0.46, 0],
  [-1, 0.95, 5.2, 2.85, 0.24, 0.16, 0.52, 1.4], [0.55, 0.8, 2.85, 3.45, 0.42, 0.1, 0.55, 0.46], [0.12, 0.45, 2.88, 2.75, 0.16, 0.12, 0.86, 1.38], [0.7, 0.25, 1.7, 2.65, 0.32, 0.13, 0.5, 0],
  [-1, 1.05, 6, 2.6, 0.4, 0, 1, 0], [-9, -9, -8, -8, 0, 0, 0, 0], [1.3, 1.2, 2.1, 2.3, 0.2, 0.1, 0.42, 0],
];
const BAYS = [...Object.values(FRONT).map((f) => [f.bay, f.floor]), [3.4, 3.4]];
export const SIDE = { bay: 3.4, floor: 3.4 };
const n = (v) => Number(v).toFixed(3), vecs = (rows) => rows.map((r) => `vec${r.length}(${r.map(n).join(', ')})`).join(', ');
const table = (type, name, rows) => `const ${type} ${name}[${rows.length}] = ${type}[${rows.length}](${vecs(rows)});`;
const ACCENTS = [[0.36, 0.1, 0.06], [0.06, 0.14, 0.24], [0.42, 0.29, 0.07], [0.06, 0.06, 0.065], [0.09, 0.2, 0.15], [0.5, 0.48, 0.44], [0.3, 0.16, 0.09], [0.16, 0.24, 0.28]];
const CLOTHS = [[0.8, 0.77, 0.7], [0.78, 0.8, 0.8], [0.62, 0.5, 0.34], [0.36, 0.42, 0.52], [0.82, 0.82, 0.8], [0.6, 0.36, 0.3]];

const FRONT_GLSL = /* glsl */`
  ${table('vec2', 'BAY', BAYS)}
  ${table('vec4', 'HOLE', OPEN.map((o) => o.slice(0, 4)))}
  ${table('vec4', 'MORE', OPEN.map((o) => o.slice(4)))}
  ${table('vec3', 'ACCENT', ACCENTS)}
  ${table('vec3', 'CLOTH', CLOTHS)}
  float h1(vec2 p) { return fract(sin(dot(p, vec2(41.31, 289.17))) * 43758.5453); }
  /** Soft rectangle from a to b in m, its head an arch of this height; w: size of a pixel. */
  float pane(vec2 f, vec2 a, vec2 b, vec2 w, float arch) { if (arch > 0.0) { float k = (2.0 * f.x - a.x - b.x) / (b.x - a.x); b.y -= arch * (1.0 - sqrt(max(0.0, 1.0 - k * k))); } vec2 s = smoothstep(a - w, a + w, f) * (1.0 - smoothstep(b - w, b + w, f)); return s.x * s.y; }
  /** wall: its colour; glass: share of pane; behind: colour of what lies behind it by day; inside: light from there; mirror: 0 for a hole without glass. */
  struct Front { vec3 wall; float glass; vec3 behind; vec3 inside; float mirror; };
  /** One spot of a front: kind, m along and up, seed of the house, direction of sight along, up and into the house, colour of its wall. */
  Front front(int kind, vec2 p, float seed, vec3 v, vec3 tint, float night) {
    vec2 bay = BAY[kind], a = HOLE[kind].xy, b = HOLE[kind].zw; vec4 more = MORE[kind];
    vec2 w = max(fwidth(p) * 0.7, vec2(1e-3)), cell = floor(p / bay), f = p - cell * bay; float far = smoothstep(0.22, 0.6, max(w.x / bay.x, w.y / bay.y)), near = 1.0 - far, col = mod(cell.x, 40.0);
    vec3 accent = ACCENT[int(fract(seed * 61.7) * 7.99)];
    // One bay of some houses is the stairwell, and every thirteenth floor of a tall one is for machines.
    bool core = (kind == 1 || kind == 3 || kind == 4 || kind == 7) && fract(seed * 91.3) < 0.62 && col == 1.0 + floor(fract(seed * 37.7) * 4.0), plant = (kind == 0 || kind == 1 || kind == 4) && mod(cell.y, 13.0) == 11.0;
    if (core) { a = vec2(bay.x * 0.5 - 0.42, 1.25); b = vec2(bay.x * 0.5 + 0.42, 2.55); more = vec4(0.2, 0.1, 0.9, 0.0); }
    bool none = plant || kind == 9 || (kind == 10 && h1(vec2(col, floor(seed * 50.0))) > 0.34);
    float arch = kind == 5 ? 0.95 : 0.0; vec2 span = clamp((min(b, bay) - max(a, vec2(0.0))) / bay, 0.0, 1.0); float share = span.x * span.y * (kind == 5 ? 0.9 : 1.0), open = pane(f, a, b, w, arch);
    // The panes lie back in the wall: the eye sees past the edge of the opening onto its side, sill or head.
    vec2 face = f; f += v.xy / max(v.z, 0.12) * more.x * near;
    float seen = pane(f, a, b, w, arch), glass = mix(open * seen, share, far), reveal = open * (1.0 - seen) * near, under = f.y > b.y - arch ? 0.34 : f.y < a.y ? 0.95 : 0.55;
    if (more.w > 0.0) { float bar = abs(fract((f.x - max(a.x, 0.0)) / more.w + 0.5) - 0.5) * more.w; glass *= 1.0 - near * (1.0 - smoothstep(0.03, 0.03 + w.x, bar)) * 0.92; }
    if (kind == 3 || kind == 5) { float every = kind == 5 ? 0.52 : 9.0, bar = kind == 5 ? abs(fract((f.y - a.y) / every + 0.5) - 0.5) * every : abs(f.y - 2.1); glass *= 1.0 - near * (1.0 - smoothstep(0.025, 0.025 + w.y, bar)) * 0.92; }
    if (none) { glass = 0.0; reveal = 0.0; }
    Front o; o.glass = glass; o.mirror = more.y; o.inside = vec3(0.0); o.behind = vec3(0.02);

    vec2 room = kind == 0 ? vec2(floor(cell.x / 3.0), cell.y) : cell;
    float r = h1(room + seed * 57.0), floorLit = h1(vec2(cell.y, seed * 91.0)), quarter = h1(vec2(floor(cell.x / 4.0), cell.y) + seed * 13.0), want = more.z; bool work = kind < 2 || kind == 4;
    if (work && !core) want *= floorLit < 0.24 ? 2.0 : quarter < 0.4 ? 0.95 : 0.28;
    want *= uWindows; // in the evening they light up one after another
    float on = mix(step(r, want), min(want, 1.0), far * far) * (core ? max(night, 0.16 * uAllOn) : night), tone = fract(r * 71.3); // the lamps of the stairs have batteries
    vec3 lamp = work || core ? mix(vec3(1.0, 0.8, 0.55), vec3(0.8, 0.92, 1.0), step(0.62, tone)) : mix(vec3(1.0, 0.66, 0.34), vec3(1.0, 0.86, 0.66), tone);
    if (kind == 2 && tone > 0.93) lamp = vec3(0.5, 0.7, 1.0); if (kind == 6) lamp = tone < 0.18 ? vec3(1.0, 0.35, 0.55) : tone < 0.3 ? vec3(0.45, 0.75, 1.0) : mix(vec3(1.0, 0.7, 0.4), vec3(1.0, 0.93, 0.82), tone);
    // The room: the ray goes on to the wall, ceiling or floor it meets first.
    vec3 tones = vec3(0.6, 0.57, 0.52), cloth = CLOTH[int(fract(r * 33.1) * (work ? 1.99 : 5.99))]; float hung = 0.3;
    if (far < 0.95) {
      vec3 size = vec3(kind == 0 ? bay.x * 3.0 : bay.x, bay.y, kind == 8 ? 13.0 : 5.0), at = vec3(clamp(kind == 0 ? p.x + f.x - face.x - floor(cell.x / 3.0) * size.x : f.x, 0.01, size.x - 0.01), clamp(f.y, 0.01, size.y - 0.01), 0.0), q = vec3(abs(v.x) < 1e-3 ? 1e-3 : v.x, abs(v.y) < 1e-3 ? 1e-3 : v.y, max(v.z, 0.05));
      vec3 t = (vec3(q.x > 0.0 ? size.x : 0.0, q.y > 0.0 ? size.y : 0.0, size.z) - at) / q; float hits = min(t.x, min(t.y, t.z)); vec3 hit = at + q * hits, paper = mix(vec3(0.62, 0.59, 0.53), CLOTH[int(fract(r * 91.7) * 5.99)], 0.45), seenRoom;
      float pick = fract(r * 17.3); int pic = kind == 2 ? 4 + int(pick * 5.99) : work ? int(pick * 3.99) : kind == 6 ? 10 + int(pick * 3.99) : kind == 7 ? 14 + int(pick * 1.99) : int(pick * 13.99);
      if (kind == 8) seenRoom = t.y <= hits ? (q.y > 0.0 ? vec3(0.3) + 2.6 * step(abs(mod(hit.z, 4.0) - 2.0), 0.12) * step(abs(hit.x - size.x * 0.5), 1.1) : vec3(0.16)) : vec3(0.2) * (1.0 - 0.05 * hit.z);
      else if (t.y <= hits) seenRoom = q.y > 0.0 ? vec3(0.62 + 1.6 * smoothstep(0.6, 0.4, abs(mod(hit.z, 2.4) - 1.2)) * step(abs(hit.x - size.x * 0.5), size.x * (work ? 0.32 : 0.09))) : mix(vec3(0.3, 0.2, 0.12), vec3(0.26), work ? 1.0 : 0.0);
      else if (t.z <= hits) { vec2 c = vec2(float(pic % 8), float(pic / 8)); vec2 uv = (vec2(0.0, ${n(ROOM_AT.y)}) + c * vec2(${n(ROOM_AT.w)}, ${n(ROOM_AT.h)}) + 3.0 + vec2(hit.x / size.x, 1.0 - hit.y / size.y) * vec2(${n(ROOM_AT.w - 6)}, ${n(ROOM_AT.h - 6)})) / ${n(SHEET)}; seenRoom = textureLod(tSigns, vec2(uv.x, 1.0 - uv.y), clamp(log2(max(w.x * ${n(ROOM_AT.w)} / size.x, w.y * ${n(ROOM_AT.h)} / size.y) * 1.4), 0.0, 4.0)).rgb; }
      else seenRoom = paper * (0.82 - 0.05 * hit.z);
      // What stands nearer: desks with screens, backs of sofas, plants, cars on a parking deck.
      float stand = kind == 8 ? 1.0 : 1.5; vec3 m = at + q * (stand / q.z);
      if (hit.z > stand && !core) { float k = kind == 8 ? 0.4 : 1.6, c = floor(m.x * k), u = fract(m.x * k), hh = h1(vec2(c, r * 77.0));
        float top = kind == 8 ? (hh < 0.72 && u > 0.1 && u < 0.92 ? 0.85 + 0.6 * smoothstep(0.2, 0.34, u) * smoothstep(0.84, 0.7, u) : 0.0) : work ? 0.74 + 0.42 * step(0.4, hh) * step(0.18, u) * step(u, 0.82) : hh < 0.55 ? 0.0 : 0.4 + 0.6 * hh * smoothstep(0.0, 0.2, u) * smoothstep(1.0, 0.8, u);
        if (m.y < top) seenRoom = kind == 8 ? mix(vec3(0.1), CLOTH[int(hh * 5.99)], 0.4) * (m.y < 0.85 ? 0.7 : 0.18) : mix(vec3(0.14, 0.11, 0.09), paper * 0.5, hh) * (0.6 + 0.4 * u); }
      // Curtains and blinds, drawn to different lengths.
      float pull = fract(r * 19.7), half1 = (b.x - a.x) * 0.5; hung = kind == 8 || core ? 0.0 : kind == 6 ? step(0.86, pull) : kind == 2 || kind == 7 ? 1.0 - step(abs(f.x - 0.5 * (a.x + b.x)), half1 * (1.0 - 0.85 * pull * pull)) : 1.0 - step(f.y, b.y - (b.y - a.y) * (pull < 0.5 ? pull * 1.5 : 0.0));
      float fold = work || kind == 3 || kind == 5 ? 0.88 + 0.12 * step(0.5, fract(f.y / 0.09)) : 0.84 + 0.16 * sin(f.x * 46.0); cloth *= mix(fold, 1.0, smoothstep(0.02, 0.06, max(w.x, w.y)));
      tones = mix(seenRoom, tones, far);
    }
    if (kind == 8) { o.behind = tones * 0.12; o.inside = tones * vec3(0.9, 1.0, 0.95) * 0.5 * night; }
    else { o.behind = mix(tones * 0.13, cloth * 0.55, hung); o.inside = lamp * mix(tones, cloth * 0.5, hung) * on * (0.6 + 1.1 * fract(r * 7.9)); }

    // Wall: joints between the parts, a sill that keeps its place dry, shade below the lintel.
    vec3 wall = core ? mix(tint, accent, 0.8) : tint; float line = near; f = face;
    if (kind == 0) wall *= f.y < 0.72 ? 1.0 : 0.7;
    else if (kind == 1) wall *= 1.0 - 0.45 * line * (1.0 - smoothstep(0.02, 0.02 + w.y, abs(f.y - 0.06))) - 0.3 * line * smoothstep(0.35, 0.0, bay.y - 0.35 - f.y) * step(f.y, bay.y - 0.35);
    else if (kind == 2) { float slab = smoothstep(0.16 + w.y, 0.16, min(f.y, bay.y - f.y)), side = smoothstep(0.2 + w.x, 0.2, min(f.x, bay.x - f.x)); wall = mix(wall * mix(0.62, 1.08, max(max(slab, side), far * 0.6)), accent, step(0.72, fract(seed * 23.9)) * (1.0 - max(slab, side)) * 0.7); }
    else if (kind == 3) { vec2 u = abs(fract(p / vec2(0.24, 0.075)) - 0.5); float fine = 1.0 - smoothstep(0.02, 0.09, max(w.x / 0.24, w.y / 0.075)); wall *= (1.0 - 0.3 * fine * step(0.43, max(u.x, u.y)) - 0.25 * line * smoothstep(0.25, 0.0, abs(f.y - bay.y + 0.62)) * step(a.x, f.x) * step(f.x, b.x)) * (0.9 + 0.2 * mix(0.5, h1(floor(p / vec2(0.24, 0.075))), fine)); }
    else if (kind == 4) { wall = mix(wall, accent, core ? 1.0 : fract(seed * 17.9) < 0.4 ? smoothstep(b.y, b.y + 0.05, f.y) + smoothstep(a.y, a.y - 0.05, f.y) : 0.0); float seam = abs(fract(p.x / 1.4 + 0.5) - 0.5) * 1.4; wall *= 1.0 - 0.4 * line * (1.0 - smoothstep(0.012, 0.012 + w.x, seam)); }
    else if (kind == 5) { float ring = pane(f, a - vec2(0.24, 0.0), b + vec2(0.24, 0.28), w, 1.0) * line; wall = mix(wall, wall * 0.62, ring); if (f.y < 0.34) wall = mix(vec3(0.36, 0.33, 0.28), wall, far); }
    else if (kind == 6) wall *= f.y > b.y ? 0.8 : 1.0;
    else if (kind == 7) { float s = step(abs(f.x - 1.2), 0.62); wall = mix(wall, accent, s * (fract(seed * 29.3) < 0.55 ? 0.75 : 0.0)); wall *= 1.0 - 0.3 * line * (1.0 - smoothstep(0.02, 0.02 + w.y, abs(f.y - 0.05))); }
    else if (kind == 8) wall *= 1.0 - 0.35 * line * (1.0 - smoothstep(0.02, 0.02 + w.y, abs(f.y - 0.3)));
    else if (kind == 9) {
      // Netting over a scaffold: folds, seams, laces, the floors and tubes behind it.
      float fold = sin(p.x * 3.5 + 1.7 * sin(p.y * 0.7 + seed * 9.0)) * 0.5 + 0.5, slab = smoothstep(0.5, 0.42, abs(f.y - 0.3)), tubes = 1.0 - smoothstep(0.03, 0.05 + w.x, abs(fract(p.x / 1.8) - 0.5) * 1.8), seam = 1.0 - smoothstep(0.02, 0.03 + w.x, abs(fract(p.x / 5.4) - 0.5) * 5.4), band = 1.0 - smoothstep(0.02, 0.03 + w.y, abs(fract(p.y / 5.4) - 0.5) * 5.4);
      wall *= (0.72 + 0.45 * fold) * (1.0 - 0.3 * slab - 0.25 * tubes * line) * (1.0 + 0.5 * max(seam, band) * line); o.inside = vec3(0.0); 
    }
    else { float seam = min(abs(f.y), bay.y - f.y); wall *= 1.0 - 0.3 * line * (1.0 - smoothstep(0.02, 0.02 + w.y, seam)); }
    if (plant) { float slat = abs(fract(p.y / 0.2) - 0.5) * 2.0; wall = mix(wall, vec3(0.1, 0.105, 0.11) * mix(0.35 + 0.9 * slat, 0.8, far), step(0.4, f.y) * step(f.y, bay.y - 0.4) * step(0.1, f.x) * step(f.x, bay.x - 0.1)); }
    o.wall = wall * mix(1.0, under, reveal); return o;
  }`;

/** @param {{ map, noise: THREE.Texture, sheet: THREE.Texture, on: { value: number }, windows: { value: number }, time: { value: number }, mood: object }} o */
export function cityMaterial({ map, noise, sheet, on, windows, time, mood }) {
  const surf = portSurfaces(), m = matteMaterial({ vertexColors: true }, (s) => {
    const sky = skyAtUniforms(mood); delete sky.uSkyLight;
    for (const k of Object.keys(sky)) if (!(k in s.uniforms)) s.uniforms[k] = sky[k];
    Object.assign(s.uniforms, { uNoise: { value: noise }, tSigns: { value: sheet }, uAllOn: on, uOut: power, uWindows: windows, uTime: time, uSurf: { value: surf.colour }, uSurfN: { value: surf.relief } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aSkin; attribute vec2 aLot; flat varying float vSkin, vPower; varying vec3 vAt; varying vec2 vM; flat varying vec3 vFace;\n' + POWER_GLSL)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSkin = aSkin; vPower = powerOf(aLot); vM = uv; vAt = position; vFace = normal;')
      .replace('#include <project_vertex>', `#include <project_vertex>\ngl_Position.z = min(gl_Position.z, gl_Position.w * ${FAR_DEPTH.land});`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform sampler2D uNoise, tSigns; uniform float uAllOn, uTime, uWindows; float uOn; flat varying float vSkin, vPower; varying vec3 vAt; flat varying vec3 vFace; varying vec2 vM;\n${SURFACE_GLSL}\n${FRONT_GLSL}`)
      // The haze is part of every fog already (haze.js), the light of the sky of every matte material.
      .replace('#include <fog_pars_fragment>', `#include <fog_pars_fragment>\n${SKY_AT.replace(HAZE_GLSL, '').replace(' uSkyLight,', '')}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        uOn = uAllOn * vPower; vec3 shine = vec3(0.0); int skin = int(floor(vSkin)); float seed = fract(vSkin);
        vec3 N = normalize(vFace), to = normalize(vAt - cameraPosition), side = normalize(cross(vec3(0.0, 1.0, 0.0), N) + vec3(1e-5, 0.0, 0.0));
        vec2 wide = abs(N.y) > 0.7 ? vAt.xz : vM; vec4 slab = surf(4, wide), bricks = surf(3, wide * 1.4), sign = texture2D(tSigns, vM); float stain = texture2D(uNoise, vec2(vM.x * 0.13 + seed * 7.0, vM.y * 0.008)).g, cloud = texture2D(uNoise, wide * 0.031 + seed).r, fleck = texture2D(uNoise, wide * 0.9).g, leaf = texture2D(uNoise, vec2(vAt.x + vAt.z, vAt.y) * 1.7).r * fleck;
        if (skin <= ${FACE.side}) {
          Front o = front(skin, vM, seed, vec3(dot(to, side), to.y, -dot(to, N)), diffuseColor.rgb, uOn);
          vec3 grain = skin == ${FRONT.brick.id} ? vec3(1.0) * mix(0.75, dot(bricks.rgb, vec3(0.45, 0.35, 0.2)), 0.9) * mix(vec3(1.0), bricks.rgb / max(dot(bricks.rgb, vec3(0.33)), 0.1), 0.18) : vec3(mix(1.0, pow(slab.g, 1.3), skin == 0 || skin == ${FRONT.site.id} ? 0.2 : 0.75));
          vec3 wall = o.wall * grain * (0.86 + 0.26 * cloud) * (1.0 - (skin == ${FACE.side} ? 0.5 : 0.3) * smoothstep(0.5, 0.8, stain));
          wall *= mix(0.42, 1.0, smoothstep(-8.0, 26.0, vAt.y)) * mix(vec3(1.0), vec3(1.1, 0.98, 0.86), h1(vec2(floor(seed * 97.0), 4.0)) * 0.8); // little of the sky reaches down between the houses
          // Every pane hangs a little out of line: the picture of the sky breaks from one to the next.
          vec2 tilt = vec2(h1(floor(vM / BAY[skin]) + seed), h1(floor(vM / BAY[skin]) + seed + 5.0)) - 0.5; vec3 back = reflect(to, normalize(N + side * tilt.x * 0.035 + vec3(0.0, tilt.y * 0.03, 0.0)));
          float edge = 1.0 - max(dot(-to, N), 0.0), mirror = o.mirror > 0.0 ? o.mirror + (1.0 - o.mirror) * edge * edge * edge * edge * edge : 0.0;
          // The glass mirrors the houses across the street, and only above their roofs the sky.
          float az = atan(back.z, back.x) + dot(vAt.xz, vec2(0.0021, -0.0017)), lift = back.y / max(length(back.xz), 1e-3), block = floor(az * 13.0), roofs = 0.04 + 0.36 * h1(vec2(block, floor(seed * 9.0))), town = 1.0 - smoothstep(roofs, roofs + 0.012, lift);
          vec2 grid = vec2(az * 170.0, lift * 130.0), pane2 = fract(grid); vec3 across = uFog * (0.24 + 0.24 * h1(vec2(block, 3.0))) + uOn * vec3(1.0, 0.74, 0.42) * 0.2 * step(0.8, h1(floor(grid))) * step(pane2.x, 0.6) * step(pane2.y, 0.55);
          vec3 mirrored = mix(skyAt(normalize(vec3(back.x, abs(back.y) + 0.02, back.z))), across, town * 0.92); if (skin == 0) mirrored *= 0.55 + 4.5 * diffuseColor.rgb; // tinted glass
          diffuseColor.rgb = mix(wall, o.behind * (1.0 - mirror), o.glass); shine = o.glass * (o.inside * (1.0 - mirror) + mirror * mirrored * 0.85);
        }
        else if (skin == ${FACE.roof}) diffuseColor.rgb *= pow(slab.g, 1.4) * (0.7 + 0.5 * cloud);
        else if (skin == ${FACE.sign}) { diffuseColor.rgb = sign.rgb * 0.55; shine = sign.rgb * vColor * uOn; }
        else if (skin == ${FACE.mural}) diffuseColor.rgb = sign.rgb * 0.62 * pow(slab.g, 1.2) * (0.78 + 0.4 * cloud) * (1.0 - 0.35 * smoothstep(0.5, 0.85, fleck));
        else if (skin == ${FACE.glow}) { shine = vColor * uOn; diffuseColor.rgb = min(vColor, vec3(0.4)); }
        else if (skin == ${FACE.leaf}) diffuseColor.rgb *= 0.22 + 4.6 * leaf * leaf;
        else if (skin == ${FACE.brick}) diffuseColor.rgb *= mix(0.75, dot(bricks.rgb, vec3(0.45, 0.35, 0.2)), 0.9) * (0.8 + 0.4 * cloud);
        else if (skin == ${FACE.screen}) {
          // A screen of light points: an advertisement, with a glint that runs over it.
          vec2 px = vM * ${n(SHEET)} / 5.0, dots = abs(fract(px) - 0.5); float fine = clamp(max(fwidth(px.x), fwidth(px.y)), 0.0, 1.0), glint = exp(-pow((fract(vM.x * 4.0 + vM.y * 3.0 - uTime * 0.16) - 0.5) * 9.0, 2.0));
          shine = (sign.rgb * (0.9 + 0.12 * sin(uTime * 0.7 + seed * 9.0)) + 0.1 * glint) * mix(1.35 * step(max(dots.x, dots.y), 0.4), 0.86, fine) * (0.25 + 0.95 * uOn) * (vPower < 0.99 ? vPower * step(0.5, fract(uTime * 9.0 + seed)) : 1.0); diffuseColor.rgb = vec3(0.02);
        }
        else if (skin == ${FACE.street}) {
          // A street: uv across and along; two lanes, kerbs, crossings.
          float x = abs(vM.x); vec2 w = fwidth(vM) + 1e-3; float walk = smoothstep(5.2 - w.x, 5.2 + w.x, x), kerb = 1.0 - smoothstep(0.1, 0.1 + w.x, abs(x - 5.2)), dash = step(fract(vM.y / 8.0), 0.5) * (1.0 - smoothstep(0.07, 0.07 + w.x, x)), rim = 1.0 - smoothstep(0.06, 0.06 + w.x, abs(x - 4.6)), zebra = step(fract(vM.x / 0.9), 0.5) * step(x, 4.5) * step(abs(mod(vM.y, 90.0) - 45.0), 1.8);
          diffuseColor.rgb = mix(vec3(0.045), vec3(0.2, 0.195, 0.185), walk) * (0.75 + 0.5 * cloud) * slab.g; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42), max(max(dash, rim * 0.8), max(kerb * 0.5, zebra)) * 0.75);
        }
        else diffuseColor.rgb *= (0.86 + 0.28 * cloud) * (1.0 - 0.22 * smoothstep(0.55, 0.85, stain));`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += shine;')
      // The streets below send their light up the walls.
      .replace('irradiance += uSkyLight;', `irradiance += uSkyLight;\nirradiance += uOn * mix(vec3(1.0, 0.6, 0.3), vec3(0.9, 0.75, 0.65), cloud) * (1.5 * exp(-max(vAt.y + 7.0, 0.0) / 7.0) + 0.1 * exp(-max(vAt.y, 0.0) / 60.0)) * (skin == ${FACE.street} ? 0.6 : 1.0);`);
  }, 'expressway-city');
  return lampLit(m, map);
}
