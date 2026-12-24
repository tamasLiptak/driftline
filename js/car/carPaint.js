// Car paint: gloss (metal flakes under a clear coat), matte and pearl, with the panel gaps, a carbon bonnet and dirt, all in
// one shader. Everything is a uniform, so no change of the look ever compiles a program, and other cars share it.
// Also the bare carbon of wings and lips, and the dirt for other materials (rims, tires, glass).
import * as THREE from 'three';
import { GAP_RANGE } from './paint.js';

/** How much metal a colour has, 0 (solid) to 1: light greys and deep blues sparkle, plain white, red and yellow do not. */
export function flakeOf(hex) {
  const c = new THREE.Color(hex).getHSL({ h: 0, s: 0, l: 0 }, THREE.SRGBColorSpace);
  if (c.l > 0.82) return 0;                                             // white
  if (c.s > 0.6 && (c.h < 0.2 || c.h > 0.94) && c.l > 0.2) return 0;    // red, orange, yellow
  return 1;
}

/** Second tone of the pearl finish as a factor on the colour: a step round the colour wheel, cool on white and on black. */
function pearlOf(hex, out) {
  const c = new THREE.Color(hex), { h, s, l } = c.getHSL({ h: 0, s: 0, l: 0 }, THREE.SRGBColorSpace), to = new THREE.Color();
  if (s < 0.25) to.setHSL(0.66, l > 0.6 ? 0.5 : 0.45, l > 0.6 ? l - 0.07 : l + 0.13, THREE.SRGBColorSpace);
  else to.setHSL((h + (h > 0.5 && h < 0.72 ? 0.13 : -0.1) + 1) % 1, Math.min(1, s * 1.05), Math.min(0.7, l + 0.07), THREE.SRGBColorSpace);
  const k = (a, b) => Math.min(3.5, Math.max(0.45, (a + 0.004) / (b + 0.004)));
  return out.set(k(to.r, c.r), k(to.g, c.g), k(to.b, c.b));
}

const f1 = (v) => v.toFixed(4);

/** Place on the body in metres, handed to the pixels. */
const withPlace = (vertexShader) => vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vBodyAt;')
  .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBodyAt = position;');

const HASH = /* glsl */`
#ifndef PAINT_HASH
#define PAINT_HASH
vec3 paintHash(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx);
}
#endif`;

// ---- Dirt ----
// uDirt: rubber dust, brown soil, wet film. uDirtCar: axle, arch radius, z of the tail, 1 = laid by the shape of the car
// (body space), 0 = evenly (wheels). Three layers; noise makes each of them patchy and grainy.
const DIRT = /* glsl */`
uniform vec3 uDirt;
uniform vec4 uDirtCar;
float dirtNoise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  vec4 a = vec4(paintHash(i).x, paintHash(i + vec3(1, 0, 0)).x, paintHash(i + vec3(0, 1, 0)).x, paintHash(i + vec3(1, 1, 0)).x);
  vec4 b = vec4(paintHash(i + vec3(0, 0, 1)).x, paintHash(i + vec3(1, 0, 1)).x, paintHash(i + vec3(0, 1, 1)).x, paintHash(i + vec3(1, 1, 1)).x);
  a = mix(a, b, f.z);
  return mix(mix(a.x, a.y, f.x), mix(a.z, a.w, f.x), f.y);
}
/** What a wheel at z throws on the body behind it, highest close to the wheel. */
float dirtSpray(vec3 p, float z) {
  float back = z - uDirtCar.y * 0.8 - p.z;
  return smoothstep(-0.12, 0.1, back) * exp(-max(back, 0.0) * 1.7) * (1.0 - smoothstep(0.3, 0.95 - 0.25 * max(back, 0.0), p.y));
}
/** Lays the dirt over a surface and its clear coat. Returns how much of it is hidden under dry dirt. */
float dirtOn(vec3 p, inout vec3 color, inout float rough, inout float metal, inout float coat, inout float coatRough) {
  float low = 1.0 - smoothstep(0.16, 0.62, p.y), rear = dirtSpray(p, -uDirtCar.x), front = dirtSpray(p, uDirtCar.x);
  float tail = 1.0 - smoothstep(uDirtCar.z, -uDirtCar.x - uDirtCar.y * 0.5, p.z);
  float ends = smoothstep(uDirtCar.x + uDirtCar.y, -uDirtCar.z, abs(p.z));
  vec3 place = vec3(
    max(max(rear, 0.4 * front), tail * (0.95 - 0.75 * smoothstep(0.35, 1.05, p.y))) + 0.12,
    low * (0.85 + 0.35 * ends) + 0.75 * (rear + front) + 0.06,
    (1.0 - smoothstep(0.3, 0.9, p.y)) * 1.1 + 0.3 * tail + 0.12);
  place = mix(vec3(0.85), place, uDirtCar.w);
  // Large patches, fine grain, and streaks drawn out along the car by the wind.
  float patches = dirtNoise(p * vec3(5.0, 7.0, 4.0) + 7.0), grain = dirtNoise(p * 95.0), streaks = dirtNoise(p * vec3(26.0, 60.0, 3.2) + 3.0);
  float eat = 0.5 * patches + 0.3 * grain + 0.2 * streaks;
  vec3 full = uDirt * clamp(place, 0.0, 1.2) * 1.15;
  // A film that gets denser and denser and never quite closes.
  float dust = min((1.0 - exp(-1.5 * full.x)) * (0.45 + 1.1 * eat), 0.88);
  float soil = min((1.0 - exp(-1.9 * full.y)) * (0.1 + 1.8 * eat), 0.95);
  float wetEat = 0.35 * patches + 0.65 * streaks, wet = smoothstep(wetEat * 0.7, wetEat * 0.7 + 0.5, full.z);
  color = mix(color, vec3(0.034, 0.032, 0.031) * (0.8 + 0.4 * grain), dust);
  color = mix(color, vec3(0.185, 0.118, 0.064) * (0.7 + 0.6 * patches), soil);
  float dry = 1.0 - (1.0 - dust) * (1.0 - soil);
  rough = mix(rough, 0.92, dry); metal *= 1.0 - dry;
  // The film darkens what lies under it and shines by itself, also over dust.
  color *= 1.0 - 0.55 * wet;
  rough = mix(rough, min(rough, 0.35), wet);
  coat = mix(coat * (1.0 - 0.94 * dry), 0.9, wet);
  coatRough = mix(coatRough, 0.16 + 0.12 * streaks, wet);
  return dry * (1.0 - wet);
}`;

/** Uniforms of the dirt. `design` (js/car/designs.js): laid by the shape of that car; without one evenly, for wheels. */
export function dirtUniforms(design = null) {
  const tail = design ? design.outline[design.outline.length - 1][1] : -2;
  return { uDirt: { value: new THREE.Vector3() }, uDirtCar: { value: new THREE.Vector4(design?.axle ?? 1.2, design?.arch ?? 0.35, tail, design ? 1 : 0) } };
}

/**
 * Let another material get dirty like the paint. Must run before its first compile. For parts in body space pass the paint's own
 * `userData.dirt`; for wheels `{ ...dirtUniforms(), uDirt: paint.userData.dirt.uDirt }`. Then the paint's setDirt drives them all.
 * @param {THREE.MeshStandardMaterial} m a transparent one (glass) loses its transparency under dry dirt
 * @param {ReturnType<typeof dirtUniforms>} uniforms
 */
export function applyDirt(m, uniforms) {
  const before = m.onBeforeCompile, key = m.customProgramCacheKey === THREE.Material.prototype.customProgramCacheKey ? before.toString() : m.customProgramCacheKey();
  m.onBeforeCompile = function (s, renderer) {
    before.call(this, s, renderer);
    Object.assign(s.uniforms, uniforms);
    if (!s.vertexShader.includes('vBodyAt')) {
      s.vertexShader = withPlace(s.vertexShader);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vBodyAt;');
    }
    s.fragmentShader = s.fragmentShader.replace('void main() {', `${HASH}\n${DIRT}\nvoid main() {`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
float bodyCoat = 1.0, bodyCoatRough = 0.03;
if (uDirt.x + uDirt.y + uDirt.z > 0.0) {
  float dry = dirtOn(vBodyAt, diffuseColor.rgb, roughnessFactor, metalnessFactor, bodyCoat, bodyCoatRough);
  diffuseColor.a = mix(diffuseColor.a, 1.0, dry * 0.8);
}`);
  };
  m.customProgramCacheKey = () => `${key}|dirt`;
}

// ---- Carbon ----
// 2x2 twill, drawn from the place on the part: every tow passes over two and under two, a step further in each row. A tow is
// a bundle of fibres: it shines across its run and is dark along it, so the two directions take turns as the view moves.
const TOW = 3.6; // mm
const CARBON_TONE = 'vec3(0.05, 0.052, 0.056)';
const WEAVE = /* glsl */`
/** at: place in tows; T, B: the two directions of the cloth in view space. Bends the normal n, returns the brightness. */
float carbonWeave(vec2 at, vec3 T, vec3 B, vec3 V, inout vec3 n) {
  vec2 cell = floor(at), f = fract(at) - 0.5, wide = fwidth(at);
  float near = 1.0 - smoothstep(0.22, 0.75, max(wide.x, wide.y)), tx = dot(T, V), bx = dot(B, V);
  // From further away the tows melt into the diagonal ribs of the twill, and those into one even dark tone.
  float ribs = (1.0 - smoothstep(0.2, 0.42, fwidth(at.x + at.y) * 0.25)) * cos((at.x + at.y - 1.0) * 1.5708);
  float far = 0.5 + 0.5 * ribs * clamp(1.0 + 3.0 * (tx * tx - bx * bx), -1.0, 1.0) * 0.7;
  if (near <= 0.0) return far;
  float over = step(mod(cell.x + cell.y, 4.0), 1.5);  // 1: the tow along B lies on top
  float across = mix(f.y, f.x, over), along = mix(mod(at.x + cell.y, 4.0) - 3.0, mod(cell.x + at.y, 4.0) - 1.0, over);
  vec3 run = mix(T, B, over), side = mix(B, T, over);
  n = normalize(n + (side * across * 0.75 + run * along * 0.2) * near);
  float r = dot(run, V), sheen = 1.0 - r * r;
  float gap = smoothstep(0.5, 0.38, abs(across)) * smoothstep(1.02, 0.8, abs(along));
  return mix(far, (0.1 + 1.5 * sheen * sheen * sheen * mix(0.72, 1.0, over)) * mix(0.22, 1.0, gap), near);
}`;

/** Along which way a value grows on the surface, in view space, per mm (after three.js' bump mapping). */
const SLOPE = /* glsl */`
struct Slope { vec3 x, y; };
Slope slopeOf(vec3 N) {
  vec3 dx = dFdx(-vViewPosition) * 1000.0, dy = dFdy(-vViewPosition) * 1000.0, r1 = cross(dy, N), r2 = cross(N, dx);
  float det = dot(dx, r1);
  det = abs(det) < 1e-9 ? 1e9 : 1.0 / det;
  return Slope(r1 * det, r2 * det);
}`;

/** The clear coat as left by carbon and dirt, once the material is set up; without them the values three.js has set. */
const COAT = /* glsl */`#include <lights_physical_fragment>
  material.clearcoat = bodyCoat;
  material.clearcoatRoughness = min(max(bodyCoatRough, 0.0525) + geometryRoughness, 1.0);`;

/**
 * Bare carbon under a clear coat, for wings and lips. The weave lies on the largest face of each spot, so no UVs are needed.
 * @param {ReturnType<typeof dirtUniforms>} [dirt] the paint's userData.dirt, so it gets dirty with the car
 * @returns {THREE.MeshPhysicalMaterial}
 */
export function createCarbon(dirt = dirtUniforms()) {
  const m = new THREE.MeshPhysicalMaterial({ color: '#25272a', metalness: 0.55, roughness: 0.38, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 0.9 });
  m.name = 'carbon';
  applyDirt(m, dirt);
  const before = m.onBeforeCompile;
  m.onBeforeCompile = (s, renderer) => {
    before(s, renderer);
    s.fragmentShader = s.fragmentShader.replace('void main() {', `${SLOPE}\n${WEAVE}\nvoid main() {`)
      // Before the dirt, which lies on top of it.
      .replace('float bodyCoat = 1.0,', `vec3 weaveUp = abs(cross(dFdx(vBodyAt), dFdy(vBodyAt)));
bool weaveSide = weaveUp.x >= weaveUp.y && weaveUp.x >= weaveUp.z, weaveTop = weaveUp.y >= weaveUp.z;
vec2 weaveAt = (weaveSide ? vBodyAt.zy : weaveTop ? vBodyAt.xz : vBodyAt.xy) * ${f1(1000 / TOW)} + 4000.0;
vec3 weaveBend = normalize(vNormal);
Slope weaveSlope = slopeOf(weaveBend);
vec2 weaveX = dFdx(weaveAt), weaveY = dFdy(weaveAt);
diffuseColor.rgb = ${CARBON_TONE} * carbonWeave(weaveAt,
  normalize(weaveX.x * weaveSlope.x + weaveY.x * weaveSlope.y),
  normalize(weaveX.y * weaveSlope.x + weaveY.y * weaveSlope.y), normalize(vViewPosition), weaveBend);
float bodyCoat = 1.0,`)
      .replace('#include <clearcoat_normal_fragment_begin>', '#include <clearcoat_normal_fragment_begin>\nnormal = weaveBend;')
      .replace('#include <lights_physical_fragment>', COAT);
  };
  m.customProgramCacheKey = () => 'car-carbon';
  return m;
}

// ---- Paint ----
const HALF = 1.5;   // mm, half the width of a gap
const ROUND = 4.5;  // mm of rounded edge beside it

const PAINT_HEAD = /* glsl */`
varying vec3 vBodyAt;
uniform sampler2D uGaps;
uniform vec3 uOpenLo, uOpenHi, uPearl;
uniform vec2 uOpenSlant;
uniform float uFlake, uDepth;
uniform vec2 uBonnet;   // open, carbon`;

const PAINT_CUT = /* glsl */`#include <clipping_planes_fragment>
vec3 openAt = vec3(abs(vBodyAt.x), vBodyAt.yz);
if (all(greaterThan(openAt, uOpenLo)) && all(lessThan(openAt, uOpenHi)) && openAt.x + uOpenSlant.x * openAt.z < uOpenSlant.y) discard;
if (uBonnet.x > 0.5 && texture2D(uGaps, vMapUv).g > 0.5) discard;`;

const PAINT_BODY = /* glsl */`#include <clearcoat_normal_fragment_begin>
  vec3 paintView = normalize(vViewPosition);
  Slope bodySlope = slopeOf(nonPerturbedNormal);
  vec4 gapAt = texture2D(uGaps, vMapUv);
  float gapMm = (gapAt.r * 255.0 - 128.0) * ${f1(GAP_RANGE / 127)}, gapX = dFdx(gapMm), gapY = dFdy(gapMm);
  vec3 gapUp = gapX * bodySlope.x + gapY * bodySlope.y;     // away from the line, 1 mm per mm where the map is not stretched
  float gapFit = clamp(length(gapUp), 0.5, 2.0), gapOff = abs(gapMm) / gapFit;
  // mm on the skin in one pixel: along its short and its long side, and across the line. The map alone would tell nonsense where its sign jumps.
  vec3 pixelX = dFdx(vViewPosition), pixelY = dFdy(vViewPosition);
  float gapBlur = 1000.0 * sqrt(min(dot(pixelX, pixelX), dot(pixelY, pixelY)));
  float gapPixel = clamp(length(vec2(gapX, gapY)) / gapFit, 0.05, 1000.0 * sqrt(dot(pixelX, pixelX) + dot(pixelY, pixelY)));
  // Never narrower than a pixel, with an edge soft enough not to break into dots where the line runs between two rows of pixels.
  // What is smaller gets weaker instead, a little slower than it shrinks, so it still reads.
  float gapHalf = max(${f1(HALF)}, 0.55 * gapPixel), gapFade = pow(${f1(HALF)} / gapHalf, 0.62);
  // The sign also jumps where the sides of two lines meet and at the end of the range: there the distance without a sign is not small.
  float gapReal = (1.0 - smoothstep(3.5 + 0.5 * gapBlur, 7.0 + gapBlur, (1.0 - gapAt.b) * ${f1(GAP_RANGE)} - abs(gapMm)))
    * smoothstep(0.02, 0.2, gapAt.b) * (1.0 - smoothstep(18.0, 60.0, gapPixel));
  float gapDark = clamp((gapHalf + 0.65 * gapPixel - gapOff) / (1.3 * gapPixel), 0.0, 1.0) * gapFade * gapReal;
  // The rounded edge is gone before it gets smaller than the pixels: a mirror that small only sparkles.
  float gapBend = (1.0 - smoothstep(${f1(HALF * 0.5)}, ${f1(HALF + ROUND)}, gapOff)) * gapReal * (1.0 - smoothstep(1.2, 4.5, gapPixel));
  vec3 gapTilt = gapUp / max(length(gapUp), 1e-4) * (gapMm < 0.0 ? -1.0 : 1.0) * gapBend * 0.85;
  normal = normalize(normal - gapTilt);
  clearcoatNormal = normalize(clearcoatNormal - gapTilt);

  float carbon = uBonnet.y > 0.5 ? smoothstep(0.42, 0.58, gapAt.g) : 0.0, facing = saturate(dot(clearcoatNormal, paintView));
  // The colour lies in the coat, not on it: light that enters flat travels further through it and comes back deeper.
  diffuseColor.rgb = pow(diffuseColor.rgb, vec3(1.0 + uDepth * (1.0 - facing))) * mix(vec3(1.0), uPearl, smoothstep(0.08, 0.8, 1.0 - facing));
  // Flakes tilt the metal layer only, in cells of 1.4 mm, and fade out before they get smaller than a pixel.
  vec3 flakeAt = vBodyAt * 700.0;
  float flakeNear = (1.0 - smoothstep(0.35, 1.3, length(fwidth(flakeAt)))) * uFlake * (1.0 - carbon);
  if (flakeNear > 0.0) normal = normalize(normal + (paintHash(floor(flakeAt) + 500.0) * 2.0 - 1.0) * 0.34 * flakeNear);
  if (uBonnet.y > 0.5) {   // not by carbon itself: derivatives need all neighbours to come along
    vec3 px = dFdx(vBodyAt) * 1000.0, py = dFdy(vBodyAt) * 1000.0, weaveBend = normal;
    float weave = carbonWeave(vBodyAt.xz * ${f1(1000 / TOW)} + 4000.0,
      normalize(px.x * bodySlope.x + py.x * bodySlope.y), normalize(px.z * bodySlope.x + py.z * bodySlope.y), paintView, weaveBend);
    diffuseColor.rgb = mix(diffuseColor.rgb, ${CARBON_TONE} * weave, carbon);
    normal = normalize(mix(normal, weaveBend, carbon)); roughnessFactor = mix(roughnessFactor, 0.38, carbon); metalnessFactor = mix(metalnessFactor, 0.55, carbon);
  }
  float bodyCoat = mix(clearcoat, 1.0, carbon), bodyCoatRough = mix(clearcoatRoughness, 0.03, carbon);   // carbon is lacquered also beside matte paint
  if (uBonnet.x > 0.5) {   // the cut edge around the open bonnet: half a groove, whose mirror would break into bright dots
    float cut = smoothstep(0.0, 0.25, max(gapAt.g, texture2D(uGaps, vMapUv + dFdx(vMapUv) + dFdy(vMapUv)).g));
    cut = max(cut, smoothstep(0.0, 0.25, texture2D(uGaps, vMapUv - dFdx(vMapUv) - dFdy(vMapUv)).g));
    diffuseColor.rgb *= 1.0 - 0.9 * cut; bodyCoat *= 1.0 - cut; metalnessFactor *= 1.0 - cut; roughnessFactor = mix(roughnessFactor, 0.9, cut);
  }
  if (uDirt.x + uDirt.y + uDirt.z > 0.0) dirtOn(vBodyAt, diffuseColor.rgb, roughnessFactor, metalnessFactor, bodyCoat, bodyCoatRough);`;

/** What of the clear coat, the metal and the colour belongs to a finish; f: flakeOf the colour. */
const LOOK = {
  gloss: (f) => ({ flake: f, metalness: 0.12 + 0.36 * f, roughness: 0.46 - 0.1 * f, clearcoat: 1, clearcoatRoughness: 0.03, depth: 0.15 + 0.2 * f, lift: f }),
  // Satin wrap: a wide soft shine from the film itself, next to nothing from a coat.
  matte: () => ({ flake: 0, metalness: 0.08, roughness: 0.5, clearcoat: 0.05, clearcoatRoughness: 0.5, depth: 0, lift: 0 }),
  pearl: (f) => ({ flake: f, metalness: 0.2 + 0.25 * f, roughness: 0.42 - 0.06 * f, clearcoat: 1, clearcoatRoughness: 0.03, depth: 0.1 + 0.2 * f, lift: f }),
};

let blank = null;
/** Gap map of a car without gaps: far from any line, no bonnet. */
function noGaps() {
  if (!blank) { blank = new THREE.DataTexture(new Uint8Array([255, 0, 0, 255]), 1, 1); blank.needsUpdate = true; }
  return blank;
}

/**
 * @param {object} o { map: the paint map, gaps: gapField() of js/car/paint.js or null, design: js/car/designs.js entry (where dirt lands) }
 * @returns {THREE.MeshPhysicalMaterial} with userData: setColor(hex) and setFinish('gloss'|'matte'|'pearl'); setDirt(dust, soil, wet)
 *   each 0..1; open(box): leave out the skin under the glass, box { x, y0, y1, z0, z1, slant: [k, most] } in body space,
 *   its front corners cut off where |x| + k * z > most (null: closed);
 *   setBonnet(open): leave out the bonnet (garage); setCarbonBonnet(on); dirt: the uniforms for applyDirt() on other parts
 */
export function createCarPaint({ map, gaps = null, design = null }) {
  const dirt = dirtUniforms(design), lo = new THREE.Vector3(9, 9, 9), hi = new THREE.Vector3(), pearl = new THREE.Vector3(1, 1, 1), bonnet = new THREE.Vector2(), slant = new THREE.Vector2(0, 9);
  const u = { uGaps: { value: gaps ?? noGaps() }, uOpenLo: { value: lo }, uOpenHi: { value: hi }, uOpenSlant: { value: slant }, uPearl: { value: pearl }, uBonnet: { value: bonnet },
    uFlake: { value: 0 }, uDepth: { value: 0 }, ...dirt };
  const m = new THREE.MeshPhysicalMaterial({ map, clearcoat: 1, envMapIntensity: 1.15 }), own = m.userData;
  m.name = 'carPaint';
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = withPlace(s.vertexShader);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${PAINT_HEAD}\n${HASH}\n${DIRT}`)
      .replace('void main() {', `${SLOPE}\n${WEAVE}\nvoid main() {`)
      .replace('#include <clipping_planes_fragment>', PAINT_CUT)
      .replace('#include <clearcoat_normal_fragment_begin>', PAINT_BODY)
      .replace('#include <lights_physical_fragment>', COAT)
      .replace('#include <opaque_fragment>', 'outgoingLight *= exp(-3.0 * gapDark);\n#include <opaque_fragment>');
  };
  m.customProgramCacheKey = () => 'car-paint';
  let color = '#ffffff';
  const refresh = () => {
    const look = LOOK[own.finish](flakeOf(color)), l = new THREE.Color(color).getHSL({ h: 0, s: 0, l: 0 }, THREE.SRGBColorSpace).l;
    m.color.setScalar(1 + 0.75 * look.lift * Math.max(0, 1 - 2 * l)); // metal loses its diffuse share: lift dark colours back
    m.metalness = look.metalness; m.roughness = look.roughness; m.clearcoat = look.clearcoat; m.clearcoatRoughness = look.clearcoatRoughness;
    u.uFlake.value = look.flake; u.uDepth.value = look.depth;
    if (own.finish === 'pearl') pearlOf(color, pearl); else pearl.set(1, 1, 1);
  };
  const unit = (v) => Math.min(1, Math.max(0, v || 0));
  Object.assign(own, {
    finish: 'gloss', dirt,
    setColor(hex) { color = hex; refresh(); },
    setFinish(finish) { own.finish = LOOK[finish] ? finish : 'gloss'; refresh(); },
    setDirt(dust, soil, wet) { dirt.uDirt.value.set(unit(dust), unit(soil), unit(wet)); },
    setBonnet(open) { bonnet.x = open ? 1 : 0; },
    setCarbonBonnet(on) { bonnet.y = on ? 1 : 0; },
    open(box) { if (box) { lo.set(-1, box.y0, box.z0); hi.set(box.x, box.y1, box.z1); slant.fromArray(box.slant); } else lo.setScalar(9); },
  });
  refresh();
  return m;
}
