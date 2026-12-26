// Light you can see in the air: sun between the trees, the headlight beams in mist and rain, a glow around street lamps and
// lanterns. For every pixel of a smaller picture the way from the camera to the scene is followed: the sun with the still
// shadow of the whole pass (js/world/sunShadow.js), the beam with the picture and the shadow map of the headlights
// (js/car/beam.js), the lamps with a formula. The mist is that of the haze (js/world/haze.js); the glow the haze already put
// between the camera and the scene is taken out again, so in the shade the mist turns cool and only the shafts shine.
// Every pixel starts its steps at another of 16 offsets and the filter takes exactly those 16 together: the grain goes away
// without help from other frames, so nothing crawls or smears while driving.
import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { CopyShader } from 'three/addons/shaders/CopyShader.js';
import { hazeUniforms, HAZE_GLSL } from '../world/haze.js';
import { sunShadowUniforms, SUN_SHADOW_GLSL } from '../world/sunShadow.js';
import { BEAM, beamTexture } from '../car/beam.js';

/** m of air that is looked at. Beyond it the haze alone has to do. */
export const AIR_RANGE = 90;
/** Lamps that glow at the same time. */
export const LAMPS = 8;

/** How strong each light shows in the air, and how much of the haze's own glow the shafts replace. */
const SUN = 1.1, REPLACE = 0.85, BEAMS = 1000, FLASH = 1.6;
/** Share of the sun's colour that is lost in the drops of the mist: shafts are paler than the light on a wall. */
const PALE = 0.3;
/** Share of the sun light that is thrown forward (Henyey-Greenstein g). */
const FORWARD = 0.6;
/** m around the headlamps in which the beam hardly gets brighter any more. */
const BEAM_CORE = 5;
/** light: strength, reach: m, core: m of the bright middle, down: share that shines below the lamp only, far: m from the camera at which it is gone. */
const STREET = { light: 8, reach: 13, core: 0.35, down: 0.8, far: 150, color: new THREE.Color('#ffc27a') };
const LANTERN = { light: 0.8, reach: 4.5, core: 0.22, down: 0, far: 80, color: new THREE.Color(1, 0.56, 0.24) };
/** Light that is thrown about more than once: a soft cloud in front of the headlights, m ahead of them. */
const CLOUD = { light: 2.5, reach: 11, core: 2.2, ahead: 5 };
/** Share of the light in front of the open sky, whose picture already holds the haze. */
const SKY = 0.55;
/** Less light than this in the thickest air is not worth a pass. */
const FAINT_SUN = 0.005, FAINT_BEAM = 0.0005;

const WIDE = Math.tan(BEAM.wide * Math.PI / 180), HIGH = Math.tan(BEAM.high * Math.PI / 180);

/** Distance at which step i of n begins; the last one ends exactly at `far`. Steps are shorter near the camera. */
export const stepEdge = (i, n, far) => far * (i / n) * Math.sqrt(i / n);

/**
 * Part of a ray inside the headlight beam. Same as in the shader.
 * @param {number[]} out [from, to] in m along the ray
 * @param {number[]} eye start of the ray seen from the lamps: m to the right, up, ahead
 * @param {number[]} dir unit direction in the same axes
 * @param {number} far m the ray is long
 * @returns {boolean} whether any of it lies in the beam
 */
export function beamSpan(out, [ex, ey, ez], [dx, dy, dz], far) {
  let from = 0, to = far;
  // Inside means: a + b * t > 0 for the four sides and the end of the beam.
  for (const [a, b] of [[ez * WIDE - ex, dz * WIDE - dx], [ez * WIDE + ex, dz * WIDE + dx], [ez * HIGH - ey, dz * HIGH - dy], [ez * HIGH + ey, dz * HIGH + dy], [BEAM.reach - ez, -dz]]) {
    if (b > 0) from = Math.max(from, -a / b);
    else if (b < 0) to = Math.min(to, -a / b);
    else if (a < 0) to = -1;
  }
  out[0] = from; out[1] = to;
  return to > from;
}

/**
 * Light of a small lamp gathered along a ray: the integral of 1 / (core² + distance²). Same as in the shader.
 * @param {number} from m along the ray
 * @param {number} to
 * @param {number} near m along the ray to its point closest to the lamp
 * @param {number} miss2 square of the distance at that point
 * @param {number} core m
 */
export function glowAlong(from, to, near, miss2, core) {
  const d = Math.sqrt(miss2 + core * core);
  return (Math.atan((to - near) / d) - Math.atan((from - near) / d)) / d;
}

const step = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/**
 * Choose the lamps that show most from here. The weakest of them fades to nothing before another takes its place.
 * @param {{ list: object[], chosen: Int32Array, score: Float64Array, weight: Float64Array }} set
 * @param {{x,y,z}} eye
 * @param {{x,y,z}} ahead unit view direction
 * @returns {number} how many; their numbers are in set.chosen, their share of light in set.weight
 */
export function pickLamps(set, eye, ahead) {
  const { list, chosen, score, weight } = set;
  let n = 0;
  for (let i = 0; i < list.length; i++) {
    const l = list[i], x = l.x - eye.x, y = l.y - eye.y, z = l.z - eye.z, d = Math.sqrt(x * x + y * y + z * z);
    if (d >= l.kind.far) continue;
    const before = step(-l.kind.reach, l.kind.reach * 0.5, x * ahead.x + y * ahead.y + z * ahead.z);
    const s = before * step(l.kind.far, l.kind.far * 0.6, d) * l.light / (d + 6);
    if (!(s > 0)) continue;
    // One more than can be shown is kept: the score that has to be beaten.
    let at = Math.min(n, LAMPS);
    if (n > LAMPS && s <= score[LAMPS]) continue;
    for (; at > 0 && score[at - 1] < s; at--) { score[at] = score[at - 1]; chosen[at] = chosen[at - 1]; }
    score[at] = s; chosen[at] = i;
    if (n <= LAMPS) n++;
  }
  const bar = n > LAMPS ? score[LAMPS] : 0;
  n = Math.min(n, LAMPS);
  for (let i = 0; i < n; i++) {
    const l = list[chosen[i]], d = Math.sqrt((l.x - eye.x) ** 2 + (l.y - eye.y) ** 2 + (l.z - eye.z) ** 2);
    const shown = step(l.kind.far, l.kind.far * 0.6, d) * step(-l.kind.reach, l.kind.reach * 0.5, (l.x - eye.x) * ahead.x + (l.y - eye.y) * ahead.y + (l.z - eye.z) * ahead.z);
    weight[i] = shown * Math.min(1, 1.5 * (1 - bar / score[i]));
  }
  return n;
}

/** The world vector to the point of a pixel one metre ahead of the camera. */
const RAY_VERT = /* glsl */`
  uniform mat4 uCamera; uniform vec2 uLens;
  varying vec2 vUv; varying vec3 vRay;
  void main() {
    vUv = uv;
    vRay = mat3(uCamera) * vec3(position.xy * uLens, -1.0);
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;
const METRES = /* glsl */`
  uniform highp sampler2D tDepth;
  uniform vec2 uClip; // near, far
  float metres(ivec2 p) { return min(uClip.x * uClip.y / (uClip.y - texelFetch(tDepth, p, 0).x * (uClip.y - uClip.x)), ${AIR_RANGE.toFixed(1)}); }
`;

const AIR_FRAG = /* glsl */`
  #include <packing>
  uniform vec2 uSmall;
  uniform vec3 uEye;                 // the camera (cameraPosition would be that of the full-screen quad)
  uniform float uAir;                // density of the air on top of the mist, 1/m
  uniform int uSteps, uBeamSteps, uLamps;
  uniform vec3 uSunLight;            // black: no sun in the air
  uniform vec3 uFlash;
  uniform vec3 uBeamLight, uBeamEye; // colour; the camera seen from the lamps
  uniform mat3 uBeamAxes;            // world -> right, up, ahead of the lamps
  uniform sampler2D tBeam, tBeamShadow;
  uniform vec3 uBeamShadow;          // near, far, 1 = there is a map
  uniform vec4 uLampAt[${LAMPS + 1}];    // from the camera, reach
  uniform vec4 uLampLight[${LAMPS + 1}]; // light, share that shines down only
  uniform float uLampCore[${LAMPS + 1}];
  varying vec2 vUv; varying vec3 vRay;
  ${METRES}
  ${HAZE_GLSL}
  ${SUN_SHADOW_GLSL}
  float mistAt(vec3 p) { return uHazeMist.x * exp(-max((p.y - uHazeMist.y) * uHazeMist.z, -1.0)) + 0.6 * bankAt(p); }
  float bayer2(vec2 a) { a = floor(a); return fract(a.x * 0.5 + a.y * a.y * 0.75); }
  // The part of a + b * t > 0.
  void cut(float a, float b, inout vec2 t) {
    if (b > 0.0) t.x = max(t.x, -a / b);
    else if (b < 0.0) t.y = min(t.y, -a / b);
    else if (a < 0.0) t.y = -1.0;
  }
  void main() {
    // Nearest and farthest of four pixels in turn, so both sides of an edge are in the small picture.
    vec2 full = vec2(textureSize(tDepth, 0)), per = full / uSmall, cell = floor(gl_FragCoord.xy);
    ivec2 a = ivec2(cell * per), b = max(a, min(ivec2((cell + 1.0) * per) - 1, ivec2(full) - 1));
    vec4 d4 = vec4(metres(a), metres(ivec2(b.x, a.y)), metres(ivec2(a.x, b.y)), metres(b));
    float z = mod(cell.x + cell.y, 2.0) < 0.5 ? min(min(d4.x, d4.y), min(d4.z, d4.w)) : max(max(d4.x, d4.y), max(d4.z, d4.w));

    float len = length(vRay), far = min(z * len, ${AIR_RANGE.toFixed(1)}), shift = bayer2(cell * 0.5) * 0.25 + bayer2(cell) + 0.03125;
    vec3 dir = vRay / len, light = vec3(0.0);

    if (uSunLight.r > 0.0) {
      float s = dot(dir, uHazeSun), thrown = ${((1 - FORWARD ** 2) / (4 * Math.PI)).toFixed(5)} / pow(${(1 + FORWARD ** 2).toFixed(4)} - ${(2 * FORWARD).toFixed(4)} * s, 1.5);
      vec3 lit = uSunLight * thrown, glow = ${(0.8 * REPLACE).toFixed(3)} * hazeColor(vec3(0.0), dir);
      float depth = 0.0, from = 0.0;
      for (int i = 0; i < uSteps; i++) {
        float k = float(i + 1) / float(uSteps), to = far * k * sqrt(k), t = mix(from, to, shift);
        vec3 p = uEye + dir * t;
        float mist = mistAt(p), thick = mist + uAir;
        light += exp(-depth - thick * (t - from)) * (to - from) * (lit * (thick * sunShadowAt(p)) - glow * mist);
        depth += thick * (to - from);
        from = to;
      }
    }

    if (uBeamLight.r > 0.0) {
      vec3 e = uBeamEye, v = uBeamAxes * dir;
      vec2 t = vec2(0.0, far);
      cut(e.z * ${WIDE.toFixed(5)} - e.x, v.z * ${WIDE.toFixed(5)} - v.x, t);
      cut(e.z * ${WIDE.toFixed(5)} + e.x, v.z * ${WIDE.toFixed(5)} + v.x, t);
      cut(e.z * ${HIGH.toFixed(5)} - e.y, v.z * ${HIGH.toFixed(5)} - v.y, t);
      cut(e.z * ${HIGH.toFixed(5)} + e.y, v.z * ${HIGH.toFixed(5)} + v.y, t);
      cut(${BEAM.reach.toFixed(1)} - e.z, -v.z, t);
      if (t.y > t.x) {
        // Steps at equal angles seen from the lamps: the falloff with the distance is exact, however few there are.
        float near = -dot(e, v), miss = sqrt(max(dot(e, e) - near * near, 0.0) + ${(BEAM_CORE ** 2).toFixed(1)});
        float a0 = atan((t.x - near) / miss), a1 = atan((t.y - near) / miss), sum = 0.0;
        for (int i = 0; i < uBeamSteps; i++) {
          float at = near + miss * tan(mix(a0, a1, (float(i) + shift) / float(uBeamSteps)));
          vec3 q = e + v * at;
          vec2 uv = 0.5 + 0.5 * q.xy / (max(q.z, 0.01) * vec2(${WIDE.toFixed(5)}, ${HIGH.toFixed(5)}));
          float free = 1.0;
          if (uBeamShadow.z > 0.5) {
            float deep = uBeamShadow.y * (q.z - uBeamShadow.x) / (q.z * (uBeamShadow.y - uBeamShadow.x));
            free = step(deep - 0.0005, unpackRGBAToDepth(texture2D(tBeamShadow, uv)));
          }
          float thick = mistAt(uEye + dir * at) + uAir;
          sum += texture2D(tBeam, uv).r * free * thick * exp(-thick * at) * (1.0 - smoothstep(${(BEAM.reach * 0.6).toFixed(1)}, ${BEAM.reach.toFixed(1)}, q.z));
        }
        light += uBeamLight * (sum * (a1 - a0) / (miss * float(uBeamSteps)));
      }
    }

    for (int i = 0; i < ${LAMPS + 1}; i++) {
      if (i >= uLamps) break;
      vec4 lamp = uLampAt[i];
      float near = dot(lamp.xyz, dir), t = clamp(near, 0.0, far), miss2 = max(dot(lamp.xyz, lamp.xyz) - near * near, 0.0);
      vec3 gap = lamp.xyz - dir * t;
      float edge = max(1.0 - dot(gap, gap) / (lamp.w * lamp.w), 0.0);
      if (edge <= 0.0) continue;
      float d = 1.0 / sqrt(miss2 + uLampCore[i] * uLampCore[i]);
      vec2 below = vec2(0.0, far);
      cut(lamp.y, -dir.y, below);
      float all = atan((far - near) * d) + atan(near * d);
      float down = below.y > below.x ? atan((below.y - near) * d) - atan((below.x - near) * d) : 0.0;
      light += uLampLight[i].rgb * (mix(all, down, uLampLight[i].w) * d * edge * edge * (mistAt(uEye + lamp.xyz) + uAir));
    }

    light += uFlash * (1.0 - exp(-(mistAt(uEye + 0.5 * far * dir) + uAir) * far));
    gl_FragColor = vec4(light, z);
  }
`;

/** Seven neighbours in a line, weights 1 2 3 4 3 2 1: every one of the four offsets counts the same. The distance is in alpha. */
const BLUR_FRAG = /* glsl */`
  uniform sampler2D tAir;
  uniform ivec2 uLine;
  void main() {
    ivec2 p = ivec2(gl_FragCoord.xy), last = textureSize(tAir, 0) - 1;
    vec4 here = texelFetch(tAir, p, 0);
    vec3 sum = here.rgb * 4.0;
    float total = 4.0;
    for (int i = -3; i <= 3; i++) {
      if (i == 0) continue;
      vec4 s = texelFetch(tAir, clamp(p + uLine * i, ivec2(0), last), 0);
      float w = float(4 - abs(i)) * max(0.0, 1.0 - 5.0 * abs(s.a - here.a) / min(s.a, here.a));
      sum += s.rgb * w;
      total += w;
    }
    gl_FragColor = vec4(sum / total, here.a);
  }
`;

const OVER_FRAG = /* glsl */`
  uniform sampler2D tDiffuse, tAir;
  varying vec2 vUv;
  ${METRES}
  vec4 near[4];   // the four small pixels around this one
  vec4 share;     // their weights by place
  // Light up to the distance z: the neighbours that lie at it; none there (a thin post): the closest one.
  vec3 lightAt(float z) {
    vec4 far = vec4(near[0].a, near[1].a, near[2].a, near[3].a), off = abs(far - z) / min(far, z), w = share * max(1.0 - off * 6.0, 0.0);
    float total = w.x + w.y + w.z + w.w;
    if (total < 0.01) { float least = min(min(off.x, off.y), min(off.z, off.w)); w = vec4(lessThanEqual(off, vec4(least))); total = w.x + w.y + w.z + w.w; }
    return (near[0].rgb * w.x + near[1].rgb * w.y + near[2].rgb * w.z + near[3].rgb * w.w) / total;
  }
  void main() {
    ivec2 last = textureSize(tAir, 0) - 1, here = ivec2(gl_FragCoord.xy), end = textureSize(tDepth, 0) - 1;
    vec2 at = vUv * vec2(last + 1) - 0.5, k = fract(at);
    ivec2 p = ivec2(floor(at));
    for (int i = 0; i < 4; i++) near[i] = texelFetch(tAir, clamp(p + ivec2(i & 1, i >> 1), ivec2(0), last), 0);
    share = vec4((1.0 - k.x) * (1.0 - k.y), k.x * (1.0 - k.y), (1.0 - k.x) * k.y, k.x * k.y) + 0.001;
    float z = metres(here);
    vec3 light = lightAt(z);
    // The depth picture has hard steps where the scene has smooth outlines: soften the light along them.
    vec4 z4 = vec4(metres(max(here - ivec2(1, 0), ivec2(0))), metres(min(here + ivec2(1, 0), end)), metres(max(here - ivec2(0, 1), ivec2(0))), metres(min(here + ivec2(0, 1), end)));
    if (any(greaterThan(abs(z4 - z), vec4(0.1 * z)))) light = 0.4 * light + 0.15 * (lightAt(z4.x) + lightAt(z4.y) + lightAt(z4.z) + lightAt(z4.w));
    // Half a step of the screen as grain, so wide soft light shows no bands.
    light *= 1.0 + 0.06 * (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5);
    if (texelFetch(tDepth, ivec2(gl_FragCoord.xy), 0).x >= 1.0) light *= ${SKY.toFixed(2)};
    vec4 scene = texture2D(tDiffuse, vUv);
    gl_FragColor = vec4(max(scene.rgb + light, 0.0), scene.a);
  }
`;

const _right = new THREE.Vector3(), _up = new THREE.Vector3(), _eye = new THREE.Vector3(), _ahead = new THREE.Vector3(), _color = new THREE.Color();
const UP = new THREE.Vector3(0, 1, 0);

/** Adds the light in the air to the picture of the chain; reads the depth of the scene pass (js/fx/post.js). */
export class AirPass extends Pass {
  /** @param {{ target: THREE.WebGLRenderTarget, scene: THREE.Scene, camera: THREE.PerspectiveCamera }} source */
  constructor(source) {
    super();
    this.source = source;
    this.scale = 0; // share of the screen size; 0: the tier has no light in the air
    this.full = [1, 1];
    const target = (name) => {
      const t = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false });
      t.texture.name = name;
      return t;
    };
    this.a = target('post.air');
    this.b = target('post.airBlur');
    this.white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
    this.white.needsUpdate = true;
    const depth = { tDepth: { value: source.target.depthTexture }, uClip: { value: new THREE.Vector2(0.1, 1500) } };
    const vectors = (V) => Array.from({ length: LAMPS + 1 }, () => new V());
    const material = (name, uniforms, fragmentShader, vertexShader = CopyShader.vertexShader) => new THREE.ShaderMaterial({
      name, uniforms, vertexShader, fragmentShader, blending: THREE.NoBlending, depthTest: false, depthWrite: false,
    });
    this.material = material('post.air', {
      ...depth, ...hazeUniforms, ...sunShadowUniforms,
      uCamera: { value: new THREE.Matrix4() }, uLens: { value: new THREE.Vector2(1, 1) }, uSmall: { value: new THREE.Vector2(1, 1) },
      uEye: { value: new THREE.Vector3() }, uAir: { value: 0 }, uSteps: { value: 0 }, uBeamSteps: { value: 0 }, uLamps: { value: 0 },
      uSunLight: { value: new THREE.Vector3() }, uFlash: { value: new THREE.Vector3() },
      uBeamLight: { value: new THREE.Vector3() }, uBeamEye: { value: new THREE.Vector3() }, uBeamAxes: { value: new THREE.Matrix3() },
      tBeam: { value: beamTexture() }, tBeamShadow: { value: this.white }, uBeamShadow: { value: new THREE.Vector3(0.3, BEAM.reach, 0) },
      uLampAt: { value: vectors(THREE.Vector4) }, uLampLight: { value: vectors(THREE.Vector4) }, uLampCore: { value: new Float32Array(LAMPS + 1).fill(1) },
    }, AIR_FRAG, RAY_VERT);
    this.blurMaterial = material('post.airBlur', { tAir: { value: null }, uLine: { value: new THREE.Vector2(1, 0) } }, BLUR_FRAG);
    this.overMaterial = material('post.airOver', { ...depth, tDiffuse: { value: null }, tAir: { value: this.a.texture } }, OVER_FRAG);
    this.quad = new FullScreenQuad(this.material);
    this.blurQuad = new FullScreenQuad(this.blurMaterial);
    this.overQuad = new FullScreenQuad(this.overMaterial);
    this.lamps = { list: [], chosen: new Int32Array(LAMPS + 1), score: new Float64Array(LAMPS + 1), weight: new Float64Array(LAMPS + 1) };
    this.sunLight = new THREE.Color(0, 0, 0);
    this.lampLevel = 1; // brightness of all lamps
    this.thick = 0;     // density where it is thickest, 1/m
    this.spotLight = null;
  }

  /** Share of the screen size and steps per ray (tierSettings air), null = off. Compiles nothing. */
  configure(air) {
    const u = this.material.uniforms;
    this.scale = air?.scale ?? 0;
    u.uSteps.value = air?.steps ?? 0;
    u.uBeamSteps.value = Math.ceil((air?.steps ?? 0) * 0.6);
    this.setSize(...this.full);
  }

  /**
   * The world on show; call it once when it is built.
   * @param {object} world
   * @param {object} world.look its Mood (js/world/moods.js): sun, haze and air
   * @param {object | null} [world.sunShadow] its still shadow; without it the sun does not show in the air
   * @param {{ x, y, z, street?: boolean, power?: number, color?: number[] }[]} [world.lamps] places of the street lamps and lanterns that are lit
   */
  setWorld(world) {
    this.follow(world);
    this.lamps.list = (world.lamps ?? []).map(({ x, y, z, street = false, power = 1, color = null }) => {
      const kind = street ? STREET : LANTERN;
      return { x, y, z, kind, color: color ? new THREE.Color(...color) : kind.color, light: kind.light * power, full: kind.light * power };
    });
  }

  /** The day goes by (world.day): sun, air and the brightness of the lamps have changed. */
  follow({ look, sunShadow = null, day = null, powerAt = null }) {
    const out = !!day?.special?.out.r;
    if (out || this.wasOut) for (const l of this.lamps.list) l.light = l.full * (out ? powerAt(l.x, l.z) : 1);
    this.wasOut = out;
    this.lampLevel = day ? day.lamps.street.value : 1;
    this.thick = look.air + look.haze.mist + 0.3 * (look.haze.bank?.density ?? 0);
    this.material.uniforms.uAir.value = look.air;
    const sun = this.sunLight.set(look.sunColor);
    sun.lerp(_color.setScalar(0.2126 * sun.r + 0.7152 * sun.g + 0.0722 * sun.b), PALE).multiplyScalar(sunShadow ? look.sunIntensity : 0);
    if (Math.max(sun.r, sun.g, sun.b) * this.thick < FAINT_SUN) sun.setScalar(0);
  }

  /**
   * Take the lights of this picture. Call it before the scene is drawn.
   * @param {THREE.PerspectiveCamera} camera
   * @param {object} [lights]
   * @param {object} [lights.beam] headlights of the shown car (js/car/carView.js beam)
   * @param {THREE.SpotLight} [lights.spotLight] the light of that beam, for its shadow map
   * @param {number} [lights.flash] lightning, 0..1.5
   * @returns {boolean} whether there is anything to draw
   */
  frame(camera, { beam = null, spotLight = null, flash = 0 } = {}) {
    if (!this.scale || !(this.thick > 0)) return false;
    const u = this.material.uniforms, sun = this.sunLight;
    camera.updateMatrixWorld();
    _eye.setFromMatrixPosition(camera.matrixWorld);
    u.uSunLight.value.set(sun.r, sun.g, sun.b).multiplyScalar(SUN);
    const shining = beam?.power > 0 && beam.power * this.thick > FAINT_BEAM;
    u.uBeamLight.value.setScalar(0);
    this.spotLight = shining ? spotLight : null;
    if (shining) {
      // The picture of the beam does not lean with the car: up is up, as for the camera of its shadow.
      _right.crossVectors(beam.direction, UP).normalize();
      _up.crossVectors(_right, beam.direction);
      u.uBeamAxes.value.set(_right.x, _right.y, _right.z, _up.x, _up.y, _up.z, beam.direction.x, beam.direction.y, beam.direction.z);
      u.uBeamEye.value.copy(_eye).sub(beam.position).applyMatrix3(u.uBeamAxes.value);
      u.uBeamLight.value.set(beam.color.r, beam.color.g, beam.color.b).multiplyScalar(BEAMS / (4 * Math.PI) * beam.power);
    }
    const { lamps } = this, n = this.lampLevel > 0 ? pickLamps(lamps, _eye, camera.getWorldDirection(_ahead)) : 0;
    for (let i = 0; i < n; i++) {
      const l = lamps.list[lamps.chosen[i]], c = _color.copy(l.color).multiplyScalar(l.light * lamps.weight[i] * this.lampLevel);
      u.uLampAt.value[i].set(l.x - _eye.x, l.y - _eye.y, l.z - _eye.z, l.kind.reach);
      u.uLampLight.value[i].set(c.r, c.g, c.b, l.kind.down);
      u.uLampCore.value[i] = l.kind.core;
    }
    u.uLamps.value = n;
    if (shining) {
      const { position: at, direction: d, color } = beam, k = CLOUD.light * beam.power;
      u.uLampAt.value[n].set(at.x + d.x * CLOUD.ahead - _eye.x, at.y + d.y * CLOUD.ahead - _eye.y, at.z + d.z * CLOUD.ahead - _eye.z, CLOUD.reach);
      u.uLampLight.value[n].set(color.r * k, color.g * k, color.b * k, 0);
      u.uLampCore.value[n] = CLOUD.core;
      u.uLamps.value = n + 1;
    }
    const bright = flash > 0.01 ? Math.min(1.5, flash) * FLASH : 0;
    u.uFlash.value.set(0.25, 0.28, 0.36).multiplyScalar(bright);
    return sun.r > 0 || shining || n > 0 || bright > 0;
  }

  setSize(w, h) {
    this.full = [w, h];
    const sw = Math.max(1, Math.round(w * this.scale)), sh = Math.max(1, Math.round(h * this.scale));
    this.a.setSize(sw, sh);
    this.b.setSize(sw, sh);
    this.material.uniforms.uSmall.value.set(sw, sh);
  }

  render(renderer, writeBuffer, readBuffer) {
    const { scene, camera } = this.source, u = this.material.uniforms, p = camera.projectionMatrix.elements;
    u.uCamera.value.copy(camera.matrixWorld);
    u.uEye.value.setFromMatrixPosition(camera.matrixWorld);
    u.uLens.value.set(1 / p[0], 1 / p[5]);
    u.uClip.value.set(camera.near, camera.far);
    const shadow = this.spotLight?.castShadow ? this.spotLight.shadow : null;
    u.tBeamShadow.value = shadow?.map?.texture ?? this.white;
    u.uBeamShadow.value.set(shadow?.camera.near ?? 0.3, shadow?.camera.far ?? BEAM.reach, shadow?.map ? 1 : 0);
    // Mist and sun shadow are live only while their scene renders.
    scene.onBeforeRender(renderer, scene, camera, this.a);
    renderer.setRenderTarget(this.a);
    this.quad.render(renderer);
    scene.onAfterRender(renderer, scene, camera);
    const blur = this.blurMaterial.uniforms;
    blur.tAir.value = this.a.texture; blur.uLine.value.set(1, 0);
    renderer.setRenderTarget(this.b);
    this.blurQuad.render(renderer);
    blur.tAir.value = this.b.texture; blur.uLine.value.set(0, 1);
    renderer.setRenderTarget(this.a);
    this.blurQuad.render(renderer);
    this.overMaterial.uniforms.tDiffuse.value = readBuffer.texture;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.overQuad.render(renderer);
  }

  dispose() {
    this.a.dispose(); this.b.dispose(); this.white.dispose();
    this.material.dispose(); this.blurMaterial.dispose(); this.overMaterial.dispose();
    this.quad.dispose(); this.blurQuad.dispose(); this.overQuad.dispose();
  }
}
