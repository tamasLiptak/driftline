// Motion blur, and the pull of the nitro in the same pass. What a point did on the screen since the last picture comes from
// its depth and the camera's old matrices, so everything that streams past blurs along its own way: the verge at speed, the
// whole forest in a slide. Cars are boxes that move by themselves: the own car, and the cockpit in it, stay sharp.
// Two steps: a half-size picture of motion and distance, then the samples along the motion. A sample that lies in front of the
// point and hardly moves itself (the car before the forest) does not count, so nothing sharp smears into the blur.
import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { CopyShader } from 'three/addons/shaders/CopyShader.js';

/** s the "film" is exposed: length of a streak = speed on the screen times this. */
export const EXPOSURE = 0.011;
/** Boost stretches the streaks by up to this share. */
const BOOST_STRETCH = 0.5;
/** Longest streak, share of the screen width. */
const REACH = 0.025;
/** Cars that move by themselves in the picture: the own one and the nearest others. */
export const MOVERS = 4;
const MAX_TAPS = 16;
const CUT_MOVE = 5, CUT_SPEED = 110, CUT_COS = Math.cos(25 * Math.PI / 180);

/**
 * Share of the motion between two pictures that becomes a streak, the same length on every screen.
 * @param {number} dt s between the pictures; 0 (paused) or a long gap: none
 * @param {number} [boost] 0..1
 */
export function blurScale(dt, boost = 0) {
  if (!(dt > 0) || dt > 0.1) return 0;
  return EXPOSURE * (1 + BOOST_STRETCH * Math.min(1, Math.max(0, boost || 0))) / dt;
}

/** Whether the camera jumped (respawn, other view, track start) instead of moving. Both are world matrices. */
export function isCut(was, now, dt) {
  const a = was.elements, b = now.elements;
  if (Math.hypot(b[12] - a[12], b[13] - a[13], b[14] - a[14]) > Math.max(CUT_MOVE, CUT_SPEED * dt)) return true;
  return a[8] * b[8] + a[9] * b[9] + a[10] * b[10] < CUT_COS;
}

const _inv = new THREE.Matrix4();
/**
 * Matrix from a point of this picture to where the same point was in the last one, both in clip space.
 * @param {THREE.Matrix4} out
 * @param {THREE.Matrix4} viewProjWas
 * @param {THREE.Matrix4} viewProjNow
 * @param {THREE.Matrix4} [was] world matrix of the car the point belongs to, then and now
 * @param {THREE.Matrix4} [now]
 */
export function reprojection(out, viewProjWas, viewProjNow, was, now) {
  out.copy(viewProjWas);
  if (was && now) out.multiply(was).multiply(_inv.copy(now).invert());
  return out.multiply(_inv.copy(viewProjNow).invert());
}

/**
 * Box around a car in the space of its CarState (origin at the centre of mass), a little larger than the body and just above
 * the road, so the road under it still blurs.
 * @param {{ length: number, width: number, height: number, wheelbase: number, axleFront: number, restHeight: number }} spec
 * @returns {{ center: THREE.Vector3, half: THREE.Vector3 }}
 */
export function carBox(spec) {
  const low = -spec.restHeight + 0.05, high = spec.height - spec.restHeight + 0.2;
  return {
    center: new THREE.Vector3(0, (low + high) / 2, spec.axleFront - spec.wheelbase / 2),
    half: new THREE.Vector3(spec.width / 2 + 0.15, (high - low) / 2, spec.length / 2 + 0.3),
  };
}

const _q = new THREE.Quaternion();
/** World matrix of a CarState (its quaternion is a plain object). */
export function carMatrix(out, car) {
  return out.makeRotationFromQuaternion(_q.set(car.quat.x, car.quat.y, car.quat.z, car.quat.w)).setPosition(car.pos.x, car.pos.y, car.pos.z);
}

const apart = (a, b) => Math.hypot(a.matrix.elements[12] - b.matrix.elements[12], a.matrix.elements[13] - b.matrix.elements[13], a.matrix.elements[14] - b.matrix.elements[14]);
/** Sort movers in place: the first (the own car) stays, the others follow by their distance to it. Allocates nothing. */
export function nearestFirst(movers) {
  for (let i = 2; i < movers.length; i++) {
    const m = movers[i], d = apart(m, movers[0]);
    let k = i;
    for (; k > 1 && apart(movers[k - 1], movers[0]) > d; k--) movers[k] = movers[k - 1];
    movers[k] = m;
  }
  return movers;
}

const MOTION = /* glsl */`
  uniform highp sampler2D tDepth;
  uniform mat4 uBack;                 // clip space now -> clip space then, for the world
  uniform mat4 uCarBack[ ${MOVERS} ]; // the same for things that ride with a car
  uniform mat4 uCarBox[ ${MOVERS} ];  // clip space now -> the car's box, -1..1 on every side
  uniform int uCars;
  uniform float uScale, uAspect;
  /** Streak of the point at uv, in uv; z: its depth 0..1. */
  vec3 motionAt(vec2 uv) {
    float d = texture2D(tDepth, uv).x;
    vec4 here = vec4(vec3(uv, d) * 2.0 - 1.0, 1.0), was = uBack * here;
    for (int i = 0; i < ${MOVERS}; i++) {
      if (i >= uCars) break;
      vec4 q = uCarBox[i] * here;
      if (all(lessThan(abs(q.xyz), vec3(abs(q.w))))) { was = uCarBack[i] * here; break; }
    }
    if (was.w <= 0.0) return vec3(0.0, 0.0, d); // was behind the camera
    vec2 v = (here.xy - was.xy / was.w) * 0.5 * uScale;
    float l = length(v * vec2(1.0, 1.0 / uAspect));
    return vec3(v * min(1.0, ${REACH.toFixed(4)} / max(l, 1e-6)), d);
  }
`;
const DISTANCE = /* glsl */`
  uniform vec2 uClip; // near, far
  float metres(float d) { return uClip.x * uClip.y / (uClip.y - d * (uClip.y - uClip.x)); }
`;

const MOTION_FRAG = /* glsl */`
  varying vec2 vUv;
  ${MOTION}
  ${DISTANCE}
  void main() { vec3 m = motionAt(vUv); gl_FragColor = vec4(m.xy, metres(m.z), 1.0); }
`;

const BLUR_FRAG = /* glsl */`
  uniform sampler2D tDiffuse;
  uniform highp sampler2D tMotion;
  uniform float uWarp, uFringe;
  uniform int uTaps;
  uniform vec2 uPixel;
  varying vec2 vUv;
  ${MOTION}
  ${DISTANCE}
  void main() {
    vec2 d = vUv - 0.5;
    // Nitro pull (distortUv in post.js): sample toward the centre, more with the radius, corner r2 = 1.
    vec2 da = d * vec2(uAspect, 1.0);
    float r2 = min(1.0, dot(da, da) / (0.25 * uAspect * uAspect + 0.25)), warp = uWarp * r2;
    vec2 uv = 0.5 + d * (1.0 - warp);
    vec3 sharp = texture2D(tDiffuse, uv).rgb, c = sharp;
    if (uTaps > 0 && uScale > 0.0) {
      vec3 m = motionAt(uv);
      float len = length(m.xy / uPixel);
      if (len > 0.75) {
        float z = metres(m.z), sum = 1.0;
        // Interleaved gradient noise shifts the samples per pixel: no visible copies, only fine grain.
        float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
        for (int i = 0; i < ${MAX_TAPS}; i++) {
          if (i >= uTaps) break;
          vec2 at = uv + m.xy * ((float(i) + jitter) / float(uTaps) - 0.5);
          vec3 s = texture2D(tMotion, at).xyz;
          float front = smoothstep(0.02, 0.12, (z - s.z) / z);
          float w = mix(1.0, clamp(length(s.xy / uPixel) / len, 0.0, 1.0), front);
          c += texture2D(tDiffuse, at).rgb * w;
          sum += w;
        }
        c /= sum;
      }
    }
    if (uWarp > 0.0) {
      // Chromatic fringe at the edges: red pulled in further, blue less; the blurred picture keeps it.
      float f = uFringe * warp * smoothstep(0.25, 1.0, r2);
      c.r += texture2D(tDiffuse, 0.5 + d * (1.0 - warp - f)).r - sharp.r;
      c.b += texture2D(tDiffuse, 0.5 + d * (1.0 - warp + f)).b - sharp.b;
      c = max(c, vec3(0.0));
    }
    gl_FragColor = vec4(c, 1.0);
  }
`;

/** Reads the depth of the scene pass (js/fx/post.js). */
export class MotionBlurPass extends Pass {
  /** @param {{ target: THREE.WebGLRenderTarget }} source */
  constructor(source) {
    super();
    const mats = () => Array.from({ length: MOVERS }, () => new THREE.Matrix4());
    this.motion = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false });
    this.motion.texture.name = 'post.motion';
    const shared = {
      tDepth: { value: source.target.depthTexture }, uBack: { value: new THREE.Matrix4() }, uCarBack: { value: mats() }, uCarBox: { value: mats() },
      uCars: { value: 0 }, uScale: { value: 0 }, uAspect: { value: 16 / 9 }, uClip: { value: new THREE.Vector2(0.1, 1500) },
    };
    const material = (name, uniforms, fragmentShader) => new THREE.ShaderMaterial({
      name, uniforms: { ...shared, ...uniforms }, vertexShader: CopyShader.vertexShader, fragmentShader, blending: THREE.NoBlending, depthTest: false, depthWrite: false,
    });
    this.motionMaterial = material('post.motion', {}, MOTION_FRAG);
    this.blurMaterial = material('post.motionBlur', {
      tDiffuse: { value: null }, tMotion: { value: this.motion.texture }, uWarp: { value: 0 }, uFringe: { value: 0 },
      uTaps: { value: 0 }, uPixel: { value: new THREE.Vector2(1, 1) },
    }, BLUR_FRAG);
    this.motionQuad = new FullScreenQuad(this.motionMaterial);
    this.blurQuad = new FullScreenQuad(this.blurMaterial);
    this.taps = 0;              // samples of the tier; 0: no blur
    this.camWas = new THREE.Matrix4();
    this.viewProjWas = new THREE.Matrix4();
    this.viewProj = new THREE.Matrix4();
    this.box = new THREE.Matrix4();
    this.known = new Map();     // car -> its world matrix in the last picture
    this.fresh = true;          // no last picture yet
  }

  /**
   * Take the motion since the last call. Call once per picture, also when nothing blurs.
   * @param {THREE.PerspectiveCamera} camera
   * @param {number} dt s since the last picture, 0 = frozen
   * @param {{ key: object, matrix: THREE.Matrix4, center: THREE.Vector3, half: THREE.Vector3 }[]} movers cars, nearest first (nearestFirst);
   *   center and half size of the box in the car's own space
   * @param {number} [boost] 0..1
   * @returns {boolean} whether this picture has blur
   */
  frame(camera, dt, movers, boost = 0) {
    const u = this.blurMaterial.uniforms, { viewProj, viewProjWas, known, box } = this;
    camera.updateMatrixWorld();
    viewProj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const cut = this.fresh || isCut(this.camWas, camera.matrixWorld, dt);
    const on = this.taps > 0 && !cut && blurScale(dt, boost) > 0;
    u.uScale.value = on ? blurScale(dt, boost) : 0;
    u.uTaps.value = this.taps;
    u.uClip.value.set(camera.near, camera.far);
    let n = 0;
    for (const m of movers) {
      const was = known.get(m.key);
      if (on && n < MOVERS) { // the cars behind that only keep their place up to date
        // A car seen for the first time counts as riding along with itself: no streak out of nowhere.
        reprojection(u.uCarBack.value[n], viewProjWas, viewProj, was ?? m.matrix, m.matrix);
        box.makeScale(m.half.x, m.half.y, m.half.z).setPosition(m.center).premultiply(m.matrix).premultiply(viewProj);
        u.uCarBox.value[n].copy(box).invert();
        n++;
      }
      if (was) was.copy(m.matrix); else known.set(m.key, m.matrix.clone());
    }
    u.uCars.value = n;
    if (on) reprojection(u.uBack.value, viewProjWas, viewProj);
    if (known.size > movers.length + 8) for (const key of known.keys()) if (!movers.some((m) => m.key === key)) known.delete(key);
    viewProjWas.copy(viewProj);
    this.camWas.copy(camera.matrixWorld);
    this.fresh = false;
    return on;
  }

  /** Nitro pull 0..0.3 at the corners, and the share its colour fringe adds. */
  setWarp(warp, fringe) {
    this.blurMaterial.uniforms.uWarp.value = warp;
    this.blurMaterial.uniforms.uFringe.value = fringe;
  }

  /** Run `draw` with the blur on, so both programs compile. */
  warm(draw) {
    const u = this.blurMaterial.uniforms, was = u.uScale.value;
    u.uScale.value = was || 1e-6;
    draw();
    u.uScale.value = was;
  }

  setSize(w, h) {
    this.motion.setSize(Math.max(1, w >> 1), Math.max(1, h >> 1));
    this.blurMaterial.uniforms.uPixel.value.set(1 / w, 1 / h);
    this.blurMaterial.uniforms.uAspect.value = w / Math.max(1, h);
  }

  render(renderer, writeBuffer, readBuffer) {
    const u = this.blurMaterial.uniforms;
    if (u.uScale.value > 0) {
      renderer.setRenderTarget(this.motion);
      this.motionQuad.render(renderer);
    }
    u.tDiffuse.value = readBuffer.texture;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.blurQuad.render(renderer);
  }

  dispose() {
    this.motion.dispose();
    this.motionMaterial.dispose(); this.blurMaterial.dispose();
    this.motionQuad.dispose(); this.blurQuad.dispose();
  }
}
