// DRIFTLINE post effects: scene -> ambient occlusion -> bloom -> colour grade + vignette -> speed blur
// and nitro distortion (one pass) -> tone mapping. One instance draws every track and the showroom;
// the graphics tier only switches passes on and off, it never builds or compiles anything after the
// first frame.
//
// The scene is drawn into its own 4x MSAA half-float target with a depth texture. GTAO reads that
// depth (normals come from the depth too), so it needs no second scene pass and sees exactly what was
// drawn: alpha-tested leaves, the clipped car body in the cockpit, nothing transparent. The other
// passes work on plain half-float targets, so they pay no multisample resolve. Tone mapping and sRGB
// happen once, in OutputPass, from renderer.toneMapping (the scene pass itself renders linear).
//
// Importing this module must not touch WebGL: tests import it in Node.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { CopyShader } from 'three/addons/shaders/CopyShader.js';
import { SsrPass } from './ssr.js';

/** Graphics tiers, lowest first. */
export const GRAPHICS = ['low', 'medium', 'high'];

const PASSES = {
  low: ['render', 'grade', 'output'],
  medium: ['render', 'bloom', 'grade', 'blur', 'output'],
  high: ['render', 'gtao', 'ssr', 'bloom', 'grade', 'blur', 'output'],
};
const tierOf = (t) => (GRAPHICS.includes(t) ? t : 'medium'); // the default tier (save.js DEFAULT_GRAPHICS)

/**
 * Largest luminance that enters bloom. A lamp's point highlight on clear coat reaches about 500 in one
 * pixel and would bloom into a blob; lamp heads, lenses, tail lights and the day sun disc stay below.
 */
export const BLOOM_MAX = 8;

/** Patch the high-pass shader of an UnrealBloomPass so its input luminance is capped at BLOOM_MAX. Call before the first render. */
export function capBloomInput(bloom) {
  const hp = bloom.materialHighPassFilter;
  const from = 'vec4 texel = texture2D( tDiffuse, vUv );';
  if (!hp.fragmentShader.includes(from)) throw new Error('UnrealBloomPass high-pass shader changed: bloom cap not applied');
  hp.defines = { ...hp.defines, BLOOM_MAX: BLOOM_MAX.toFixed(1) };
  hp.fragmentShader = hp.fragmentShader.replace(from, from + '\n\t\t\ttexel.rgb *= min( 1.0, BLOOM_MAX / max( luminance( texel.rgb ), 1e-4 ) );');
  hp.needsUpdate = true;
  return bloom;
}

/**
 * Passes of a tier, in drawing order.
 * @param {'low'|'medium'|'high'} tier
 * @returns {string[]}
 */
export const passesFor = (tier) => [...PASSES[tierOf(tier)]];

/** Screen-space reflections run on a tier that has them, and only while the road is wet. */
export const ssrOn = (tier, wet) => !!wet && PASSES[tierOf(tier)].includes('ssr');

const clamp01 = (v) => (v > 1 ? 1 : v > 0 ? v : 0); // NaN -> 0
const BLUR_FROM = 0.55;      // speed01 where the speed blur starts
const BLUR_SPEED = 0.65;     // share of the full blur that speed alone reaches
const BLUR_BOOST = 0.35;     // boost adds up to this
const BLUR_COCKPIT = 0.25;   // the cockpit has its own frame; only a hint there

/**
 * Strength of the radial speed blur, 0..1. Nothing below 55 % of top speed; grows to its maximum at
 * top speed; boost adds up to 0.35 (it also fades in above 55 %); the cockpit gets a quarter.
 * @param {number} speed01 speed / top speed
 * @param {number} boost 0..1
 * @param {boolean} cockpit
 * @returns {number}
 */
export function speedBlurAmount(speed01, boost, cockpit) {
  const t = clamp01((speed01 - BLUR_FROM) / (1 - BLUR_FROM));
  if (t <= 0) return 0;
  const eased = t * t * (3 - 2 * t);
  const amount = clamp01(BLUR_SPEED * eased + BLUR_BOOST * clamp01(boost) * clamp01(t / 0.25));
  return cockpit ? amount * BLUR_COCKPIT : amount;
}

// --- nitro distortion -----------------------------------------------------------------------------
// The picture "sucks forward": edges are magnified outward. Sampling moves toward the centre by
// DISTORT_MAX * amount * r², r = distance from the centre with the corner at 1. The centre stays still,
// every sample stays inside the frame (the factor is in [1 - DISTORT_MAX, 1]), and with DISTORT_MAX
// below 1/3 the mapping never folds over. It lives in the speed blur shader: no extra pass on Medium/High.
const DISTORT_MAX = 0.2;     // share of the corner radius pulled in at amount 1 (the ignition kick)
const FRINGE = 0.12;         // red and blue use the warp ±12 %, at the edges only
const DISTORT_COCKPIT = 0.25;

/**
 * Low has no blur pass, and gets no distortion. Measured 2026-12-17 on an RTX 4060 at 1920x1080, pixel
 * ratio 1, nitro burning and pops firing, readPixels sync, 2 x 600 frames: the blur pass run as a
 * distortion-only pass (1 tap + 2 fringe taps) raised Low's mean frame time by 0.24 and 0.21 ms
 * (3.77 -> 4.01, 3.48 -> 3.69 ms), above the 0.15 ms allowed. Low must stay the cheapest tier.
 * Set this to true to give Low the same distortion-only pass (the code path exists and is compiled).
 */
export const LOW_DISTORTION = false;

/**
 * Where the shader samples for a screen uv, pure (the shader does the same for green).
 * @param {[number, number]} uv 0..1
 * @param {number} amount 0..1 distortion (after the cockpit scale)
 * @param {number} aspect width / height
 * @returns {[number, number]}
 */
export function distortUv([x, y], amount, aspect = 16 / 9) {
  const a = aspect > 0 && Number.isFinite(aspect) ? aspect : 16 / 9;
  const k = DISTORT_MAX * clamp01(amount);
  if (k === 0) return [x, y];
  const dx = x - 0.5, dy = y - 0.5;
  const r2 = Math.min(1, ((dx * a) ** 2 + dy * dy) / (0.25 * a * a + 0.25));
  const f = 1 - k * r2;
  return [0.5 + dx * f, 0.5 + dy * f];
}

/**
 * Distortion strength that reaches the shader, 0..1: the enveloped nitro amount (js/fx/nitro.js), a quarter
 * in the cockpit, nothing on Low unless LOW_DISTORTION.
 * @param {number} nitro 0..1
 * @param {boolean} cockpit
 * @param {'low'|'medium'|'high'} [tier]
 */
export function distortionAmount(nitro, cockpit, tier = 'medium') {
  if (tierOf(tier) === 'low' && !LOW_DISTORTION) return 0;
  const v = clamp01(nitro);
  return cockpit ? v * DISTORT_COCKPIT : v;
}

// --- tuning ---------------------------------------------------------------------------------------
const SAMPLES = 4;          // MSAA of the scene target
const AO_SCALE = 0.5;       // GTAO and its denoise run at this fraction of the screen
const AO = { radius: 0.9, distanceExponent: 1.6, thickness: 1.2, distanceFallOff: 1, scale: 1, samples: 16 };
const AO_DENOISE = { lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 16 };
const AO_INTENSITY = 0.75;
const AO_FAR = 70;          // m; beyond this GTAO skips the pixel (too small to see, foliage only adds speckle)
const BLUR_TAPS = 12;
const BLUR_REACH = 0.05;    // uv shift toward the centre at full blur, per unit distance

/** Neutral grade, used until setGrade is called. */
const NEUTRAL = Object.freeze({
  exposure: 1, contrast: 1, saturation: 1, lift: [0, 0, 0], gain: [1, 1, 1], vignette: 0,
  bloom: { strength: 0.2, radius: 0.5, threshold: 1.2 },
});

const GradeShader = {
  name: 'DriftlineGrade',
  uniforms: {
    tDiffuse: { value: null },
    exposure: { value: 1 },
    contrast: { value: 1 },
    saturation: { value: 1 },
    lift: { value: new THREE.Vector3() },
    gain: { value: new THREE.Vector3(1, 1, 1) },
    vignette: { value: 0 },
    aspect: { value: 16 / 9 },
  },
  vertexShader: CopyShader.vertexShader,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse;
    uniform float exposure, contrast, saturation, vignette, aspect;
    uniform vec3 lift, gain;
    varying vec2 vUv;
    const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);
    void main() {
      vec4 texel = texture2D(tDiffuse, vUv);
      vec3 c = max(texel.rgb, vec3(0.0)) * exposure * gain;
      // Lift tints the shadows only, so highlights keep their white balance.
      c += lift * (1.0 - smoothstep(0.0, 0.4, dot(c, LUMA)));
      // Contrast around middle grey, in log space: shadows deepen, highlights open, grey stays.
      c = 0.18 * pow(max(c, vec3(1e-6)) / 0.18, vec3(contrast));
      float l = dot(c, LUMA);
      c = max(mix(vec3(l), c, saturation), vec3(0.0));
      // Vignette: round, reaches the corners, leaves the middle and the edge centres almost alone.
      vec2 p = (vUv - 0.5) * vec2(aspect, 1.0) / length(vec2(aspect, 1.0)) * 2.0;
      c *= 1.0 - vignette * smoothstep(0.4, 1.1, length(p));
      gl_FragColor = vec4(c, texel.a);
    }`,
};

const SpeedBlurShader = {
  name: 'DriftlineSpeedBlur',
  defines: { TAPS: BLUR_TAPS },
  uniforms: {
    tDiffuse: { value: null },
    amount: { value: 0 },
    distort: { value: 0 },   // DISTORT_MAX * distortionAmount
    center: { value: new THREE.Vector2(0.5, 0.5) },
    aspect: { value: 16 / 9 },
  },
  vertexShader: CopyShader.vertexShader,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse;
    uniform float amount, distort, aspect;
    uniform vec2 center;
    varying vec2 vUv;
    void main() {
      vec2 d = vUv - center;
      // Nitro pull (distortUv in JS): sample toward the centre, more with the radius, corner r2 = 1.
      vec2 da = d * vec2(aspect, 1.0);
      float r2 = min(1.0, dot(da, da) / (0.25 * aspect * aspect + 0.25));
      float warp = distort * r2;
      vec2 uv = center + d * (1.0 - warp);
      vec3 c;
      if (amount > 0.002) {
        // Sharp in the middle where the road is, streaks toward the edges.
        float mask = smoothstep(0.22, 0.85, length(da) / aspect * 1.6);
        vec2 stepUv = d * (${BLUR_REACH.toFixed(4)} * amount * mask / float(TAPS));
        // Interleaved gradient noise shifts the taps per pixel: no visible copies, only fine grain.
        float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
        vec3 sum = vec3(0.0);
        for (int i = 0; i < TAPS; i++) sum += texture2D(tDiffuse, uv - stepUv * (float(i) + jitter)).rgb;
        c = sum / float(TAPS);
      } else {
        c = texture2D(tDiffuse, uv).rgb;
      }
      if (distort > 0.0) {
        vec3 base = amount > 0.002 ? texture2D(tDiffuse, uv).rgb : c;
        // Chromatic fringe at the edges: red pulled in further, blue less; the blurred picture keeps it.
        float f = ${FRINGE.toFixed(3)} * warp * smoothstep(0.25, 1.0, r2);
        c.r += texture2D(tDiffuse, center + d * (1.0 - warp - f)).r - base.r;
        c.b += texture2D(tDiffuse, center + d * (1.0 - warp + f)).b - base.b;
        c = max(c, vec3(0.0));
      }
      gl_FragColor = vec4(c, 1.0);
    }`,
};

/** Size of the frame copy for the drops on the glass, and its shader: four taps, bright points capped so drops do not flicker. */
const VIEW_W = 480, VIEW_H = 270;
const ViewShader = {
  name: 'DriftlineView', blending: THREE.NoBlending, depthTest: false, depthWrite: false,
  vertexShader: CopyShader.vertexShader,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse;
    varying vec2 vUv;
    vec3 tap(vec2 o) { return min(texture2D(tDiffuse, vUv + o / vec2(${VIEW_W}.0, ${VIEW_H}.0)).rgb, vec3(4.0)); }
    void main() { gl_FragColor = vec4(0.25 * (tap(vec2(-0.25)) + tap(vec2(0.25)) + tap(vec2(-0.25, 0.25)) + tap(vec2(0.25, -0.25))), 1.0); }`,
};

/** Draws the scene into its own MSAA target; copies it on unless GTAO reads it directly. */
class ScenePass extends Pass {
  constructor() {
    super();
    this.scene = null;
    this.camera = null;
    this.target = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType, samples: SAMPLES, depthTexture: new THREE.DepthTexture(1, 1),
    });
    this.target.texture.name = 'post.scene';
    this.copyMaterial = new THREE.ShaderMaterial({
      name: 'post.copy', uniforms: THREE.UniformsUtils.clone(CopyShader.uniforms),
      vertexShader: CopyShader.vertexShader, fragmentShader: CopyShader.fragmentShader,
      blending: THREE.NoBlending, depthTest: false, depthWrite: false,
    });
    this.copyMaterial.uniforms.tDiffuse.value = this.target.texture;
    this.quad = new FullScreenQuad(this.copyMaterial);
    this.stats = { calls: 0, triangles: 0 };
  }

  setSize(w, h) { this.target.setSize(w, h); }

  render(renderer, writeBuffer) {
    renderer.setRenderTarget(this.target);
    if (!renderer.autoClear) renderer.clear();
    const info = renderer.info.render;
    const calls = renderer.info.autoReset ? 0 : info.calls, tris = renderer.info.autoReset ? 0 : info.triangles;
    renderer.render(this.scene, this.camera);
    this.stats.calls = info.calls - calls;
    this.stats.triangles = info.triangles - tris;
    if (!this.needsSwap) return; // GTAO takes the picture from here
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.quad.render(renderer);
  }

  dispose() {
    this.target.depthTexture?.dispose();
    this.target.dispose();
    this.copyMaterial.dispose();
  }
}

/**
 * Half-resolution G-buffer from the scene depth: view normal (packed to rgb, rebuilt from the depth
 * once per pixel) and the depth itself in alpha, 32-bit float so far depth keeps its precision.
 * GTAO and its denoise then read one texel per sample instead of rebuilding normals from nine.
 */
const PackShader = {
  name: 'DriftlineAOPack',
  uniforms: {
    tDepth: { value: null },
    cameraProjectionMatrixInverse: { value: new THREE.Matrix4() },
  },
  vertexShader: CopyShader.vertexShader,
  fragmentShader: /* glsl */`
    #include <packing>
    uniform highp sampler2D tDepth;
    uniform mat4 cameraProjectionMatrixInverse;
    varying vec2 vUv;
    vec3 viewAt(vec2 uv, float depth) {
      vec4 p = cameraProjectionMatrixInverse * vec4(vec3(uv, depth) * 2.0 - 1.0, 1.0);
      return p.xyz / p.w;
    }
    float fetchDepth(ivec2 p) { return texelFetch(tDepth, p, 0).x; }
    void main() {
      vec2 size = vec2(textureSize(tDepth, 0));
      ivec2 p = ivec2(vUv * size);
      vec2 uv = (vec2(p) + 0.5) / size;
      float c0 = fetchDepth(p);
      if (c0 >= 1.0) { gl_FragColor = vec4(0.5, 0.5, 1.0, 1.0); return; }
      float l2 = fetchDepth(p - ivec2(2, 0)), l1 = fetchDepth(p - ivec2(1, 0));
      float r1 = fetchDepth(p + ivec2(1, 0)), r2 = fetchDepth(p + ivec2(2, 0));
      float b2 = fetchDepth(p - ivec2(0, 2)), b1 = fetchDepth(p - ivec2(0, 1));
      float t1 = fetchDepth(p + ivec2(0, 1)), t2 = fetchDepth(p + ivec2(0, 2));
      // Take the side whose depth continues the slope best, so edges do not bend the normal.
      float dl = abs((2.0 * l1 - l2) - c0), dr = abs((2.0 * r1 - r2) - c0);
      float db = abs((2.0 * b1 - b2) - c0), dt = abs((2.0 * t1 - t2) - c0);
      vec3 ce = viewAt(uv, c0);
      // Far pixels count as sky: GTAO and the denoise skip them.
      if (-ce.z > ${AO_FAR.toFixed(1)}) { gl_FragColor = vec4(0.5, 0.5, 1.0, 1.0); return; }
      vec3 dpdx = dl < dr ? ce - viewAt(uv - vec2(1.0 / size.x, 0.0), l1) : viewAt(uv + vec2(1.0 / size.x, 0.0), r1) - ce;
      vec3 dpdy = db < dt ? ce - viewAt(uv - vec2(0.0, 1.0 / size.y), b1) : viewAt(uv + vec2(0.0, 1.0 / size.y), t1) - ce;
      gl_FragColor = vec4(packNormalToRGB(normalize(cross(dpdx, dpdy))), c0);
    }`,
};

/** GTAO on the depth of the scene pass, at reduced resolution, following its scene and camera. */
class SceneAOPass extends GTAOPass {
  /** @param {boolean} [fullFloat] EXT_color_buffer_float is there; else the G-buffer is half float */
  constructor(source, fullFloat = true) {
    super(new THREE.Scene(), new THREE.PerspectiveCamera(), 1, 1, undefined, AO, AO_DENOISE);
    this.source = source;
    this.packTarget = new THREE.WebGLRenderTarget(1, 1, {
      type: fullFloat ? THREE.FloatType : THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false,
    });
    this.packTarget.texture.name = 'post.aoGBuffer';
    this.packMaterial = new THREE.ShaderMaterial({
      name: PackShader.name, uniforms: THREE.UniformsUtils.clone(PackShader.uniforms),
      vertexShader: PackShader.vertexShader, fragmentShader: PackShader.fragmentShader,
      blending: THREE.NoBlending, depthTest: false, depthWrite: false,
    });
    this.packMaterial.uniforms.tDepth.value = source.target.depthTexture;
    // Same texture for both: normals from rgb, depth from alpha. No G-buffer render of the scene.
    this.setGBuffer(this.packTarget.texture, this.packTarget.texture);
    this.pdMaterial.defines.DEPTH_VALUE_SOURCE = 1; // the denoise names its depth switch differently
    this.blendIntensity = AO_INTENSITY;
    this.input = { texture: source.target.texture };
  }

  setSize(w, h) {
    const aw = Math.max(1, Math.round(w * AO_SCALE)), ah = Math.max(1, Math.round(h * AO_SCALE));
    this.packTarget?.setSize(aw, ah);
    super.setSize(aw, ah);
  }

  render(renderer, writeBuffer, readBuffer, deltaTime, maskActive) {
    this.scene = this.source.scene;
    this.camera = this.source.camera;
    this.packMaterial.uniforms.cameraProjectionMatrixInverse.value.copy(this.camera.projectionMatrixInverse);
    this.renderPass(renderer, this.packMaterial, this.packTarget);
    super.render(renderer, writeBuffer, this.input, deltaTime, maskActive);
  }

  dispose() {
    super.dispose();
    this.gtaoMaterial.dispose();
    this.blendMaterial.dispose();
    this.packMaterial.dispose();
    this.packTarget.dispose();
  }
}

/**
 * @param {THREE.WebGLRenderer} renderer
 * @param {{tier?: 'low'|'medium'|'high'}} [opts]
 */
export function createPost(renderer, { tier = 'medium' } = {}) {
  // Every target is a float target; without these extensions the composer would draw black.
  const ext = renderer.extensions;
  const fullFloat = ext.has('EXT_color_buffer_float');
  if (!fullFloat && !ext.has('EXT_color_buffer_half_float')) throw new Error('no float render targets');
  const size = renderer.getSize(new THREE.Vector2());
  let pixelRatio = renderer.getPixelRatio();
  const target = new THREE.WebGLRenderTarget(
    Math.max(1, Math.round(size.x * pixelRatio)), Math.max(1, Math.round(size.y * pixelRatio)),
    { type: THREE.HalfFloatType, depthBuffer: false },
  );
  target.texture.name = 'post.a';
  const composer = new EffectComposer(renderer, target);
  composer.renderTarget2.texture.name = 'post.b';
  composer.setPixelRatio(pixelRatio);
  composer.setSize(size.x, size.y);

  const scenePass = new ScenePass();
  const gtao = new SceneAOPass(scenePass, fullFloat);
  const bloom = capBloomInput(new UnrealBloomPass(new THREE.Vector2(256, 256), NEUTRAL.bloom.strength, NEUTRAL.bloom.radius, NEUTRAL.bloom.threshold));
  const grade = new ShaderPass(GradeShader);
  const blur = new ShaderPass(SpeedBlurShader);
  const output = new OutputPass();
  const ssr = new SsrPass(scenePass);
  for (const p of [scenePass, gtao, ssr, bloom, grade, blur, output]) composer.addPass(p);
  const byName = { render: scenePass, gtao, ssr, bloom, grade, blur, output };
  let wet = false;          // setWet: the road is wet, reflections are worth their cost
  // Small copy of the last frame in linear light: rain drops on the car's glass show it upside down.
  const view = new THREE.WebGLRenderTarget(VIEW_W, VIEW_H, { type: THREE.HalfFloatType, depthBuffer: false });
  view.texture.name = 'post.view';
  const viewMaterial = new THREE.ShaderMaterial(ViewShader);
  viewMaterial.uniforms = { tDiffuse: { value: scenePass.target.texture } };
  const viewQuad = new FullScreenQuad(viewMaterial);

  let current = tierOf(tier);
  let blurAllowed = true;
  let applied = null;          // grade whose values are in the uniforms
  let chosen = NEUTRAL;        // grade from setGrade
  let warmed = false;

  function applyTier() {
    const on = new Set(PASSES[current]);
    for (const [name, pass] of Object.entries(byName)) pass.enabled = on.has(name);
    ssr.enabled = ssrOn(current, wet);
    blurAllowed = on.has('blur');
    // Without GTAO the scene pass copies its picture into the chain itself.
    scenePass.needsSwap = !gtao.enabled;
  }

  function applyGrade(g) {
    if (g === applied) return;
    applied = g;
    const u = grade.uniforms;
    u.exposure.value = g.exposure ?? 1;
    u.contrast.value = g.contrast ?? 1;
    u.saturation.value = g.saturation ?? 1;
    u.lift.value.fromArray(g.lift ?? [0, 0, 0]);
    u.gain.value.fromArray(g.gain ?? [1, 1, 1]);
    u.vignette.value = g.vignette ?? 0;
    const b = g.bloom ?? NEUTRAL.bloom;
    bloom.strength = b.strength;
    bloom.radius = b.radius;
    bloom.threshold = b.threshold;
    // A soft knee instead of a hard cut: small lights fade in and out of the bloom without popping.
    bloom.highPassUniforms.smoothWidth.value = b.threshold * 0.6;
  }

  function setAspect() {
    const aspect = size.x / Math.max(1, size.y);
    grade.uniforms.aspect.value = aspect;
    blur.uniforms.aspect.value = aspect;
  }

  function copyView() {
    const prev = renderer.getRenderTarget();
    renderer.setRenderTarget(view);
    viewQuad.render(renderer);
    renderer.setRenderTarget(prev);
  }

  applyTier();
  setAspect();

  return {
    get tier() { return current; },

    /** Switch effects at once. Every pass already exists; nothing is built or compiled here. */
    setTier(t) {
      current = tierOf(t);
      applyTier();
    },

    /** The road is wet (world look's wet > 0): turns screen-space reflections on where the tier has them. */
    setWet(on) { wet = !!on; applyTier(); },

    /** Reflections run now: the road must then mark its wet pixels (js/world/road.js wetMarks). */
    get ssr() { return ssr.enabled; },

    /** Texture of the last frame drawn with opts.glass, small and in linear light. */
    get view() { return view.texture; },

    /** Colour grade and bloom of a mood (Mood.grade). */
    setGrade(g) { chosen = g ?? NEUTRAL; },

    /** CSS size of the canvas and the renderer's pixel ratio. */
    setSize(w, h, ratio = renderer.getPixelRatio()) {
      if (!w || !h) return;
      if (w === size.x && h === size.y && ratio === pixelRatio) return;
      size.set(w, h);
      pixelRatio = ratio;
      // One reallocation per change: setPixelRatio alone already resizes every target.
      if (w === composer._width && h === composer._height) composer.setPixelRatio(ratio);
      else { composer._pixelRatio = ratio; composer.setSize(w, h); }
      setAspect();
    },

    /**
     * Draw a frame. scene and camera may change from call to call (race, attract, showroom).
     * opts.grade overrides the grade for this frame (the showroom has its own). opts.glass keeps a small copy
     * of this frame in `view` for the rain drops of the next one.
     */
    render(scene, camera, { speed01 = 0, boost = 0, cockpit = false, grade: frameGrade = null, nitro = 0, glass = false } = {}) {
      scenePass.scene = scene;
      scenePass.camera = camera;
      applyGrade(frameGrade ?? chosen);
      // The blur pass draws the speed blur (blur tiers only) and the nitro distortion (any speed).
      const amount = blurAllowed ? speedBlurAmount(speed01, boost, cockpit) : 0;
      const warp = distortionAmount(nitro, cockpit, current);
      blur.uniforms.amount.value = amount;
      blur.uniforms.distort.value = warp > 0.002 ? DISTORT_MAX * warp : 0;
      const blurOn = amount > 0.002 || warp > 0.002;
      blur.enabled = blurOn;
      if (!warmed) {
        // First frame: every pass once, so a later tier switch or speed blur does not compile mid-race.
        warmed = true;
        for (const pass of Object.values(byName)) pass.enabled = true;
        scenePass.needsSwap = false;
        composer.render(0);
        applyTier();
        blur.enabled = blurOn;
        copyView();
      }
      composer.render(0);
      if (glass) copyView();
    },

    /**
     * Compile the programs of `scene` for the scene pass, in parallel where the driver can
     * (renderer.compileAsync). The scene pass renders into a linear half-float target, so its programs
     * differ from those for the canvas (tone mapping, colour space): compiling without that target would
     * build programs the frame never uses.
     */
    compileScene(scene, camera) {
      const prev = renderer.getRenderTarget();
      renderer.setRenderTarget(scenePass.target);
      try {
        return renderer.compileAsync(scene, camera);
      } finally {
        renderer.setRenderTarget(prev);
      }
    },

    /** Draw calls and triangles of the last scene pass alone (renderer.info counts the last quad only). */
    get sceneInfo() { return { ...scenePass.stats }; },

    /** Sizes in pixels, for debugging: canvas size, chain targets, AO and bloom targets. */
    get sizes() {
      const px = (t) => `${t.width}x${t.height}`;
      return {
        css: `${size.x}x${size.y}`, pixelRatio, scene: px(scenePass.target), chain: px(composer.renderTarget1),
        ao: px(gtao.pdRenderTarget), bloom: px(bloom.renderTargetBright),
      };
    },

    /** The pass objects by name, for tuning from the console. */
    get debug() { return byName; },

    /** Passes switched on for the current tier (for debugging). */
    get passes() { return Object.entries(byName).filter(([, p]) => p.enabled).map(([n]) => n); },

    dispose() {
      for (const pass of Object.values(byName)) pass.dispose();
      view.dispose();
      viewMaterial.dispose();
      viewQuad.dispose();
      composer.dispose();
    },
  };
}
