// Smoke, spray and dust in a picture of their own, drawn after the scene. The puffs (js/fx/smoke.js) cover the screen many
// times over, so they are drawn at a share of its size into a premultiplied picture without multisampling. They compare
// themselves with the depth of the scene and grow thin where they meet it. The small picture then goes over the big one,
// each pixel taking the neighbours that lie at its own distance: no steps and no halo along the car, rails and trees.
import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { CopyShader } from 'three/addons/shaders/CopyShader.js';

const METRES = /* glsl */`
  uniform highp sampler2D tDepth;
  uniform vec2 uClip;              // near, far
  float metres(ivec2 p) { return uClip.x * uClip.y / (uClip.y - texelFetch(tDepth, p, 0).x * (uClip.y - uClip.x)); }
`;

/** Small picture of the distance: nearest and farthest of four pixels in turn, so both sides of an edge are in it. */
const DEPTH_FRAG = /* glsl */`
  uniform vec2 uSmall;
  ${METRES}
  void main() {
    vec2 full = vec2(textureSize(tDepth, 0)), per = full / uSmall, at = floor(gl_FragCoord.xy);
    ivec2 a = ivec2(at * per), b = min(ivec2((at + 1.0) * per) - 1, ivec2(full) - 1);
    b = max(a, b);
    vec4 d = vec4(metres(a), metres(ivec2(b.x, a.y)), metres(ivec2(a.x, b.y)), metres(b));
    float near = min(min(d.x, d.y), min(d.z, d.w)), far = max(max(d.x, d.y), max(d.z, d.w));
    gl_FragColor = vec4(mod(at.x + at.y, 2.0) < 0.5 ? near : far, 0.0, 0.0, 1.0);
  }
`;

const OVER_FRAG = /* glsl */`
  uniform sampler2D tSmoke;
  uniform highp sampler2D tNear;   // the small picture of the distance
  varying vec2 vUv;
  ${METRES}
  void main() {
    vec4 plain = texture2D(tSmoke, vUv);
    if (plain.a <= 0.001) discard; // none of the four has smoke
    ivec2 size = textureSize(tSmoke, 0), last = size - 1;
    vec2 at = vUv * vec2(size) - 0.5, k = fract(at);
    ivec2 p = ivec2(floor(at));
    float z = metres(ivec2(gl_FragCoord.xy));
    vec4 sum = vec4(0.0), best = plain;
    float total = 0.0, least = 1e9;
    for (int i = 0; i < 4; i++) {
      ivec2 o = ivec2(i & 1, i >> 1), q = clamp(p + o, ivec2(0), last);
      vec4 s = texelFetch(tSmoke, q, 0);
      float off = abs(texelFetch(tNear, q, 0).r - z) / z;
      if (off < least) { least = off; best = s; }
      vec2 w = mix(1.0 - k, k, vec2(o));
      float weight = w.x * w.y * max(0.0, 1.0 - off * 12.0);
      sum += s * weight;
      total += weight;
    }
    // Nothing at this distance next to it (a thin post): the closest one.
    gl_FragColor = total > 0.02 ? sum / total : best;
  }
`;

/** Draws the smoke of the scene on show (scene.userData.smoke) over the picture of the chain. */
export class SmokePass extends Pass {
  /**
   * @param {{ target: THREE.WebGLRenderTarget, scene: THREE.Scene, camera: THREE.PerspectiveCamera }} source the scene pass (js/fx/post.js)
   * @param {{ scale?: number }} [o] share of the screen size
   */
  constructor(source, { scale = 0.5 } = {}) {
    super();
    this.source = source;
    this.scale = scale;
    this.needsSwap = false;       // blends into the picture that is there
    const target = (name, format, filter) => {
      const t = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, format, minFilter: filter, magFilter: filter, depthBuffer: false });
      t.texture.name = name;
      return t;
    };
    this.near = target('post.smokeDepth', THREE.RedFormat, THREE.NearestFilter);
    this.target = target('post.smoke', THREE.RGBAFormat, THREE.LinearFilter);
    const shared = { tDepth: { value: source.target.depthTexture }, uClip: { value: new THREE.Vector2(0.1, 1500) } };
    const material = (name, uniforms, fragmentShader, blend) => new THREE.ShaderMaterial({
      name, uniforms: { ...shared, ...uniforms }, vertexShader: CopyShader.vertexShader, fragmentShader, depthTest: false, depthWrite: false, ...blend,
    });
    this.depthMaterial = material('post.smokeDepth', { uSmall: { value: new THREE.Vector2(1, 1) } }, DEPTH_FRAG, { blending: THREE.NoBlending });
    this.overMaterial = material('post.smokeOver', { tSmoke: { value: this.target.texture }, tNear: { value: this.near.texture } }, OVER_FRAG, {
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, transparent: true,
    });
    this.depthQuad = new FullScreenQuad(this.depthMaterial);
    this.overQuad = new FullScreenQuad(this.overMaterial);
    /** The smoke is drawn from a scene of its own; fog and haze are those of the scene it belongs to. */
    this.stage = new THREE.Scene();
    this.stage.onBeforeRender = (r, s, c, t) => source.scene.onBeforeRender(r, s, c, t);
    this.stage.onAfterRender = (r, s, c) => source.scene.onAfterRender(r, s, c);
    this.clearColor = new THREE.Color();
    this.full = [1, 1];
  }

  /** Change the share of the screen size (tierSettings smoke); compiles nothing. */
  setScale(scale) {
    if (!scale || scale === this.scale) return;
    this.scale = scale;
    this.setSize(...this.full);
  }

  /**
   * Put the smoke of `scene` where it is drawn this frame: here, or with the scene itself. Call before the scene is drawn.
   * @param {THREE.Scene} scene
   * @param {boolean} own the tier has this pass
   * @returns {boolean} whether the pass has anything to draw
   */
  take(scene, own) {
    const mesh = scene.userData.smoke;
    if (!mesh) return false;
    const home = own ? this.stage : scene;
    if (mesh.parent !== home) {
      home.add(mesh);
      mesh.userData.setDepth(own ? this.near.texture : null);
    }
    return own && mesh.visible;
  }

  /** Run `draw` with one empty puff on show, so every program is built. */
  warm(scene, draw) {
    const mesh = scene.userData.smoke, was = mesh?.visible;
    if (mesh) mesh.visible = true;
    draw();
    if (mesh) mesh.visible = was;
  }

  setSize(w, h) {
    this.full = [w, h];
    const sw = Math.max(1, Math.round(w * this.scale)), sh = Math.max(1, Math.round(h * this.scale));
    this.near.setSize(sw, sh);
    this.target.setSize(sw, sh);
    this.depthMaterial.uniforms.uSmall.value.set(sw, sh);
  }

  render(renderer, writeBuffer, readBuffer) {
    const { scene, camera } = this.source, autoClear = renderer.autoClear, alpha = renderer.getClearAlpha();
    this.depthMaterial.uniforms.uClip.value.set(camera.near, camera.far);
    this.stage.fog = scene.fog;
    renderer.getClearColor(this.clearColor);
    renderer.autoClear = false;
    renderer.setRenderTarget(this.near);
    this.depthQuad.render(renderer);
    renderer.setClearColor(0x000000, 0);
    renderer.setRenderTarget(this.target);
    renderer.clear(true, false, false);
    renderer.render(this.stage, camera);
    renderer.setClearColor(this.clearColor, alpha);
    renderer.setRenderTarget(this.renderToScreen ? null : readBuffer);
    this.overQuad.render(renderer);
    renderer.autoClear = autoClear;
  }

  dispose() {
    this.near.dispose(); this.target.dispose();
    this.depthMaterial.dispose(); this.overMaterial.dispose();
    this.depthQuad.dispose(); this.overQuad.dispose();
  }
}
