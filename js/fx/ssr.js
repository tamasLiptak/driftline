// Screen-space reflections for a wet road (High tier only). The asphalt and the puddles write how much they
// mirror into the alpha of the scene picture (js/world/road.js wetMarks); this pass marches the reflected
// view ray through the scene depth for those pixels only and mixes in what it hits. Where the ray finds
// nothing (sky, off screen), the material's own sky reflection stays. The road counts as flat: its normal
// is world up with a little rain ripple, which suits the small slopes of the tracks.
import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { CopyShader } from 'three/addons/shaders/CopyShader.js';

/** Most march steps (a tier may use fewer: SsrPass.steps), refine steps after a hit, first step (m) and its growth per step. */
export const SSR_STEPS = 44, SSR_REFINE = 4;
const FIRST = 0.35, GROW = 1.16;

const FRAG = /* glsl */`
  uniform sampler2D tColor, tScene;
  uniform highp sampler2D tDepth;
  uniform mat4 uProj, uProjInv, uCamWorld, uView;
  uniform vec3 uUp;
  uniform float uTime, uRipple;
  uniform int uSteps;
  varying vec2 vUv;
  vec3 viewAt(vec2 uv, float d) { vec4 p = uProjInv * vec4(vec3(uv, d) * 2.0 - 1.0, 1.0); return p.xyz / p.w; }
  vec2 toUv(vec3 q) { vec4 c = uProj * vec4(q, 1.0); return c.xy / c.w * 0.5 + 0.5; }
  void main() {
    vec4 base = texture2D(tColor, vUv);
    float mask = clamp(texture2D(tScene, vUv).a - 1.0, 0.0, 1.0);
    if (mask < 0.02) { gl_FragColor = vec4(base.rgb, 1.0); return; }
    float d = texture2D(tDepth, vUv).x;
    vec3 P = viewAt(vUv, d);
    vec3 V = normalize(P);
    // Rain ripples: tilt the normal a little with moving waves in world space.
    vec3 W = (uCamWorld * vec4(P, 1.0)).xyz;
    vec2 w = vec2(sin(W.x * 2.3 + uTime * 2.0) + 0.5 * sin(W.z * 3.1 - uTime * 1.7 + W.x * 1.3),
                  sin(W.z * 2.7 + uTime * 2.4) + 0.5 * sin(W.x * 2.9 - uTime * 1.5 + W.z * 0.8));
    vec3 N = normalize(uUp + mat3(uView) * vec3(w.x, 0.0, w.y) * uRipple);
    vec3 R = reflect(V, N);
    vec3 Q = P + N * 0.02;
    float stepLen = ${FIRST.toFixed(2)} + -P.z * 0.012;
    vec2 hitUv = vec2(0.0);
    float found = 0.0, travelled = 0.0;
    for (int i = 0; i < ${SSR_STEPS}; i++) {
      if (i >= uSteps) break;
      vec3 prev = Q;
      Q += R * stepLen;
      travelled += stepLen;
      stepLen *= ${GROW.toFixed(2)};
      vec2 uv = toUv(Q);
      if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0 || Q.z > -0.05) break;
      float sd = texture2D(tDepth, uv).x;
      if (sd >= 1.0) continue;                       // sky: left to the material's own reflection
      float behind = viewAt(uv, sd).z - Q.z;         // > 0: the ray went behind the surface there
      if (behind > 0.0 && behind < stepLen * 1.5 + 0.3) {
        vec3 a = prev, b = Q;
        for (int j = 0; j < ${SSR_REFINE}; j++) {
          vec3 m = (a + b) * 0.5;
          vec2 mu = toUv(m);
          if (viewAt(mu, texture2D(tDepth, mu).x).z - m.z > 0.0) b = m; else a = m;
        }
        hitUv = toUv(b);
        found = 1.0 - float(i) / float(uSteps);
        break;
      }
    }
    if (found <= 0.0) { gl_FragColor = vec4(base.rgb, 1.0); return; }
    vec2 e = smoothstep(vec2(0.0), vec2(0.08), hitUv) * smoothstep(vec2(1.0), vec2(0.92), hitUv);
    float fresnel = 0.04 + 0.96 * pow(1.0 - max(dot(-V, N), 0.0), 5.0);
    float k = mask * e.x * e.y * min(1.0, found * 2.5) * clamp(0.15 + fresnel * 1.6, 0.0, 1.0);
    // Water is never a perfect mirror: smear the image a little along the screen's vertical.
    vec2 px = vec2(0.0, 1.5 / float(textureSize(tColor, 0).y));
    vec3 refl = (texture2D(tColor, hitUv).rgb * 2.0 + texture2D(tColor, hitUv + px * 2.0).rgb + texture2D(tColor, hitUv - px * 2.0).rgb
      + texture2D(tColor, hitUv + px * 5.0).rgb * 0.5 + texture2D(tColor, hitUv - px * 5.0).rgb * 0.5) / 5.0;
    gl_FragColor = vec4(mix(base.rgb, refl, k * 0.85), 1.0);
  }
`;

/** Reflection pass reading the scene pass's picture (mask in alpha) and depth. */
export class SsrPass extends Pass {
  /** @param {{target: THREE.WebGLRenderTarget, camera: THREE.Camera}} source the scene pass (js/fx/post.js) */
  constructor(source) {
    super();
    this.source = source;
    this.material = new THREE.ShaderMaterial({
      name: 'post.ssr',
      uniforms: {
        tColor: { value: null }, tScene: { value: null }, tDepth: { value: null },
        uProj: { value: new THREE.Matrix4() }, uProjInv: { value: new THREE.Matrix4() }, uCamWorld: { value: new THREE.Matrix4() }, uView: { value: new THREE.Matrix4() },
        uUp: { value: new THREE.Vector3() }, uTime: { value: 0 }, uRipple: { value: 0.006 }, uSteps: { value: 28 },
      },
      vertexShader: CopyShader.vertexShader, fragmentShader: FRAG,
      blending: THREE.NoBlending, depthTest: false, depthWrite: false,
    });
    this.quad = new FullScreenQuad(this.material);
    this.time = 0;
  }

  /** March steps per ray, up to SSR_STEPS. More steps are also finer ones. */
  set steps(n) { this.material.uniforms.uSteps.value = n; }

  render(renderer, writeBuffer, readBuffer, deltaTime) {
    const cam = this.source.camera, u = this.material.uniforms;
    u.tColor.value = readBuffer.texture;
    u.tScene.value = this.source.target.texture;
    u.tDepth.value = this.source.target.depthTexture;
    u.uProj.value.copy(cam.projectionMatrix);
    u.uProjInv.value.copy(cam.projectionMatrixInverse);
    u.uCamWorld.value.copy(cam.matrixWorld);
    u.uView.value.copy(cam.matrixWorldInverse);
    u.uUp.value.set(0, 1, 0).transformDirection(cam.matrixWorldInverse);
    this.time = (this.time + (deltaTime || 0.016)) % 1000;
    u.uTime.value = this.time;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.quad.render(renderer);
  }

  dispose() {
    this.material.dispose();
    this.quad.dispose();
  }
}
