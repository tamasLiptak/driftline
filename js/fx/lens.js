// The sun in the lens: a soft glare around it, a thin horizontal streak and a few faint ghosts on the other side of the
// picture. Drawn as a handful of additive quads over the finished scene. How much of the sun's disc is free is read from the
// depth picture into one pixel that fades over about 0.15 s, so the glare breathes when trees pass in front of it.
import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { CopyShader } from 'three/addons/shaders/CopyShader.js';

const FADE = 0.15;       // s
const DISC = 0.018;      // radius around the sun that is looked at, share of the picture height
/** kind (0 glare, 1 streak, 2 ghost), place on the line sun -> centre -> beyond (1 = at the sun), half size [x, y] in heights, colour, strength. */
const PARTS = [
  [0, 1, [0.95, 0.95], [1, 0.86, 0.7], 0.05],
  [0, 1, [0.26, 0.26], [1, 0.92, 0.82], 0.1],
  [1, 1, [0.85, 0.012], [1, 0.8, 0.62], 0.07],
  [2, 0.42, [0.035, 0.035], [1, 0.75, 0.45], 0.012],
  [2, -0.28, [0.075, 0.075], [0.55, 1, 0.75], 0.007],
  [2, -0.55, [0.03, 0.03], [0.6, 0.75, 1], 0.014],
  [2, -0.95, [0.14, 0.14], [0.9, 0.6, 1], 0.005],
];

const _d = new THREE.Vector3();
/**
 * Where the sun stands: x, y in -1..1 of the picture, z = cosine to the camera's axis.
 * @param {THREE.Vector3} out
 * @param {THREE.Camera} camera
 * @param {THREE.Vector3} sunDir unit, toward the sun
 */
export function sunOnScreen(out, camera, sunDir) {
  _d.copy(sunDir).transformDirection(camera.matrixWorldInverse);
  const e = camera.projectionMatrix.elements, w = Math.max(1e-4, -_d.z);
  return out.set(e[0] * _d.x / w, e[5] * _d.y / w, -_d.z);
}

/** 1 with the sun in the picture, fading to 0 a little outside of it and behind the camera. */
export function lensStrength(p) {
  if (!(p.z > 0.05)) return 0;
  const over = Math.max(Math.abs(p.x), Math.abs(p.y)) - 1;
  return over <= 0 ? 1 : Math.max(0, 1 - over / 0.35) ** 2;
}

const SEEN_FRAG = /* glsl */`
  uniform highp sampler2D tDepth;
  uniform vec2 uSun; uniform float uAspect, uFade;
  void main() {
    float open = 0.0;
    for (int i = 0; i < 16; i++) {
      float a = float(i) * 2.39996, r = ${DISC.toFixed(3)} * sqrt((float(i) + 0.5) / 16.0);
      vec2 uv = uSun * 0.5 + 0.5 + vec2(cos(a) / uAspect, sin(a)) * r;
      open += texture2D(tDepth, clamp(uv, 0.001, 0.999)).x >= 1.0 ? 1.0 : 0.0;
    }
    gl_FragColor = vec4(vec3(open / 16.0), uFade);
  }
`;
const VERT = /* glsl */`
  attribute vec4 aPlace; // kind, place on the line, half size
  attribute vec4 aTint;  // colour, strength
  uniform sampler2D tSeen;
  uniform vec2 uSun; uniform float uAspect, uPower;
  varying vec2 vP; varying vec3 vC; varying float vKind;
  void main() {
    vP = position.xy; vKind = aPlace.x;
    float seen = texture2D(tSeen, vec2(0.5)).r;
    vC = aTint.rgb * aTint.a * uPower * seen;
    vec2 at = uSun * aPlace.y + position.xy * aPlace.zw * 2.0 / vec2(uAspect, 1.0);
    gl_Position = seen * uPower < 0.002 ? vec4(2.0, 2.0, 2.0, 1.0) : vec4(at, 0.0, 1.0);
  }
`;
const FRAG = /* glsl */`
  uniform vec3 uColor;
  varying vec2 vP; varying vec3 vC; varying float vKind;
  void main() {
    float r = length(vP), a;
    if (vKind < 0.5) { a = max(0.0, 1.0 - r); a *= a * a; }
    else if (vKind < 1.5) { a = max(0.0, 1.0 - abs(vP.x)); a = a * a * a * exp(-vP.y * vP.y * 6.0); }
    else a = smoothstep(1.0, 0.86, r) * (0.45 + 0.55 * r * r); // a ghost is brighter at its rim
    gl_FragColor = vec4(vC * uColor * a, 1.0);
  }
`;

/** Adds the glare to the picture in the chain; reads the depth of the scene pass. */
export class LensPass extends Pass {
  /** @param {{ target: THREE.WebGLRenderTarget, camera: THREE.Camera }} source */
  constructor(source) {
    super();
    this.source = source;
    this.needsSwap = false; // draws on top of what is there
    this.sunDir = new THREE.Vector3(0, 1, 0);
    this.power = 0;         // 0: no sun to see (cloud, night)
    this.sun = new THREE.Vector3();
    this.seen = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false });
    this.seen.texture.name = 'post.lensSeen';
    const uSun = { value: new THREE.Vector2() }, uAspect = { value: 16 / 9 };
    this.seenMaterial = new THREE.ShaderMaterial({
      name: 'post.lensSeen', uniforms: { tDepth: { value: source.target.depthTexture }, uSun, uAspect, uFade: { value: 1 } },
      vertexShader: CopyShader.vertexShader, fragmentShader: SEEN_FRAG, transparent: true, depthTest: false, depthWrite: false, // blending = the fade
    });
    this.seenQuad = new FullScreenQuad(this.seenMaterial);
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('aPlace', new THREE.InstancedBufferAttribute(new Float32Array(PARTS.flatMap(([kind, at, half]) => [kind, at, ...half])), 4));
    g.setAttribute('aTint', new THREE.InstancedBufferAttribute(new Float32Array(PARTS.flatMap(([, , , c, s]) => [...c, s])), 4));
    g.instanceCount = PARTS.length;
    this.material = new THREE.ShaderMaterial({
      name: 'post.lens', uniforms: { tSeen: { value: this.seen.texture }, uSun, uAspect, uPower: { value: 0 }, uColor: { value: new THREE.Color(1, 1, 1) } },
      vertexShader: VERT, fragmentShader: FRAG, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false,
    });
    this.quads = new THREE.Mesh(g, this.material);
    this.quads.frustumCulled = false;
    this.view = new THREE.Camera();
  }

  /** @param {THREE.Vector3} dir unit, toward the sun @param {THREE.Color} disc light of its disc; dark = no glare */
  setSun(dir, disc) {
    const top = Math.max(disc.r, disc.g, disc.b);
    this.sunDir.copy(dir);
    this.power = top > 3 ? Math.min(1, top / 12) : 0; // the moon and a sun behind cloud do not flare
    if (this.power) this.material.uniforms.uColor.value.copy(disc).multiplyScalar(1 / top);
  }

  /** Whether there is anything to draw in this picture. inside: the cockpit shows less of it. */
  frame(camera, dt, inside) {
    const p = sunOnScreen(this.sun, camera, this.sunDir), k = this.power * lensStrength(p) * (inside ? 0.5 : 1);
    this.material.uniforms.uSun.value.set(p.x, p.y);
    this.material.uniforms.uPower.value = k * 12;
    this.seenMaterial.uniforms.uFade.value = dt > 0 ? 1 - Math.exp(-dt / FADE) : 1;
    return k > 0.002;
  }

  setSize(w, h) { this.material.uniforms.uAspect.value = w / Math.max(1, h); }

  render(renderer, writeBuffer, readBuffer) {
    const auto = renderer.autoClear;
    renderer.autoClear = false; // both draws add to what is in their target
    renderer.setRenderTarget(this.seen);
    this.seenQuad.render(renderer);
    renderer.setRenderTarget(this.renderToScreen ? null : readBuffer);
    renderer.render(this.quads, this.view);
    renderer.autoClear = auto;
  }

  dispose() {
    this.seen.dispose(); this.seenMaterial.dispose(); this.seenQuad.dispose();
    this.quads.geometry.dispose(); this.material.dispose();
  }
}
