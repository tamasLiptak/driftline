// Light under the cars: four strips at the floor of each car (js/car/build.js UNDERGLOWS) that light the road around it. No light source and one
// draw call for all cars, so a car that joins and a colour that changes compile nothing.
//
// A sheet lies on the road around every car, each of its points at the height of the real road there. The light on it is worked out per pixel
// from the four strips where they really are, so it is strongest under the sills, wanders with the lean of the body, and grows wide and faint
// when the car jumps. The stones of the asphalt are read as the road itself reads them (js/world/road.js); water mirrors the strips.
import * as THREE from 'three';
import '../world/haze.js';
import { UNDERGLOWS } from './build.js';
import { PHOTOS } from '../world/photos.js';
import { asphaltTextures } from '../world/textures.js';

/** reach: m the sheet goes beyond the car; high: m of the strips above the road; power: of the light, mirror: of the strips in the water. */
export const UNDERGLOW = Object.freeze({ reach: 1.55, high: 0.15, power: 1.05, mirror: 2.6, far: 160, fade: 50 });
/** m the road may lie above and below the plane the car stands on: a deck above or a valley below is not lit. */
const ABOVE = 0.8, BELOW = 2.5;
const ACROSS = 3, ALONG = 5; // points of a sheet; the heights of all 15 go along with the car

/** Where the strips of a car lie, m: beside the middle, before and behind it, half the length between the wheels. */
export const tubesOf = (spec) => ({
  wide: (spec.width ?? 1.8) / 2 - 0.1, long: (spec.length ?? 4.4) / 2 - 0.45, sill: Math.max(0.4, (spec.wheelbase ?? 2.5) / 2 - (spec.wheelRadius ?? 0.32) - 0.08),
});

/** Colour of a choice as light: a blue is as strong as an amber, for the eye nearly so. */
export function underglowLight(index, out = new THREE.Color()) {
  const c = UNDERGLOWS[index];
  if (!index || !c) return out.setRGB(0, 0, 0);
  out.set(c.hex); out.setRGB(out.r * 0.94 + 0.06, out.g * 0.94 + 0.06, out.b * 0.94 + 0.06); // a lamp is never quite one colour
  return out.multiplyScalar(0.62 / (0.45 * Math.max(out.r, out.g, out.b) + 0.55 * (0.2126 * out.r + 0.7152 * out.g + 0.0722 * out.b) ** 0.5));
}

const VERT = /* glsl */`
  #include <fog_pars_vertex>
  attribute float aPick;
  attribute vec4 aAt, aSize, aTube, aColor, aH0, aH1, aH2, aH3;
  varying vec3 vAt, vColor; varying vec2 vP; varying vec4 vSize, vTube, vWay;
  void main() {
    vP = position.xz * 2.0 * (aSize.xy + ${UNDERGLOW.reach.toFixed(2)}); // m beside and before the middle of the car
    vSize = aSize; vTube = aTube; vColor = aColor.rgb; vWay = vec4(aAt.w, -aAt.z, aAt.zw); // to the left, ahead
    mat4 heights = mat4(aH0, aH1, aH2, aH3); int i = int(aPick + 0.5);
    vec2 xz = aAt.xy + vWay.xy * vP.x + vWay.zw * vP.y;
    vAt = vec3(xz.x, heights[i / 4][i % 4], xz.y);
    vec4 mvPosition = viewMatrix * vec4(vAt.x, vAt.y + 0.04, vAt.z, 1.0);
    mvPosition.xyz *= 1.0 - 0.014; // a little toward the eye: no bump of the road and no layer of tar on it (a station) swallows it
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }`;
const FRAG = /* glsl */`
  #include <common>
  #include <fog_pars_fragment>
  uniform sampler2D tRoad, tRoadN; uniform float uWet, uPower, uGrain;
  varying vec3 vAt, vColor; varying vec2 vP; varying vec4 vSize, vTube, vWay;
  // Light of four strips, halfway long each side of a, on the ground d beside them and h below them.
  vec4 strips(vec4 d, vec4 a, vec4 halfway, vec4 h) {
    vec4 s = d * d + h * h, p = a + halfway, q = a - halfway;
    return h / s * (p * inversesqrt(p * p + s) - q * inversesqrt(q * q + s));
  }
  void main() {
    vec2 edge = smoothstep(vec2(0.0), vec2(${(UNDERGLOW.reach * 0.75).toFixed(2)}), vSize.xy + ${UNDERGLOW.reach.toFixed(2)} - abs(vP));
    float w = vSize.x, l = vSize.y, sill = vSize.z;
    vec4 h = max(vTube, vec4(0.03)) + 0.1, side = vec4(vP.x - w, vP.x + w, vP.y - l, vP.y + l); // a strip is soft: as if it hung higher
    vec4 e = strips(side, vP.yyxx, vec4(sill, sill, w * 0.8, w * 0.8), h);
    float sum = dot(e, vec4(1.0));
    // Where it comes from: low light draws out the stones.
    vec4 from = clamp(side / h, -3.0, 3.0) * e;
    vec2 flow = (vWay.xy * (from.x + from.y) + vWay.zw * (from.z + from.w)) / max(sum, 1e-4);
    vec2 uv = vAt.xz * ${(1 / PHOTOS.asphalt.size[0]).toFixed(4)};
    // One plain read each, at a detail between the long and the short side of the pixel: this is half the cost of the light.
    vec2 ax = dFdx(uv), ay = dFdy(uv); float lod = 0.5 * log2(max(abs(ax.x * ay.y - ax.y * ay.x), 1e-12)) + 10.0;
    vec3 pack = textureLod(tRoadN, uv, lod).rgb; vec2 relief = (pack.rg * 2.0 - 1.0) * 1.6 * uGrain;
    float stone = textureLod(tRoad, uv, lod).g * 4.4; // over the mean of the picture
    stone = mix(1.0, stone * stone, uGrain);
    float lit = sum * 0.118 * stone * clamp(1.0 - dot(relief, flow), 0.15, 2.5) * (1.0 - 0.45 * uWet);
    if (uWet > 0.01) {
      vec3 look = normalize(vAt - cameraPosition); float down = max(-look.y, 0.04), flat_ = max(length(look.xz), 1e-3);
      vec2 way = vec2(dot(look.xz, vWay.xy), dot(look.xz, vWay.zw)), ripple = relief * 0.035;
      vec2 at = vP + vec2(dot(ripple, vWay.xy), dot(ripple, vWay.zw)), on = way / flat_;
      vec4 past = max(vTube, vec4(0.02)) / down; // times the look: how far it goes sideways until it is as high as the strip
      // The strips in the water: where the mirrored look goes past each of them, smeared along that look.
      vec4 X = at.x + way.x * past, Z = at.y + way.y * past, beyond = vec4(sill, sill, w * 0.8, w * 0.8);
      vec4 offX = vec4(X.xy - vec2(w, -w), sign(X.zw) * max(abs(X.zw) - beyond.zw, 0.0)), offZ = vec4(sign(Z.xy) * max(abs(Z.xy) - beyond.xy, 0.0), Z.zw - vec2(l, -l));
      vec4 along = offX * on.x + offZ * on.y, beside = offX * on.y - offZ * on.x;
      float wide = 0.075 + 0.05 * (pack.b - 0.5), m = dot(exp(-(beside * beside + along * along / 14.0) / (wide * wide)), vec4(1.0));
      lit += ${UNDERGLOW.mirror.toFixed(2)} * uWet * min(m, 1.5) * (0.04 + 0.96 * pow(1.0 - min(down, 1.0), 5.0)) * (0.75 + 0.25 * stone);
    }
    gl_FragColor = vec4(vColor * lit * uPower * edge.x * edge.y, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #ifdef USE_FOG
      gl_FragColor.rgb *= (1.0 - smoothstep(fogNear, fogFar, vFogDepth)) * clearAlong(vHaze); // added light: it fades to nothing, not to the haze
    #endif
  }`;

/**
 * @param {THREE.Object3D} group
 * @param {{ most?: number, grain?: number }} [o] cars at once; grain: how much of the stones of the asphalt shows (0: a smooth floor)
 */
export function createUnderglow(group, { most = 12, grain = 1 } = {}) {
  const sheet = new THREE.PlaneGeometry(1, 1, ACROSS - 1, ALONG - 1).rotateX(-Math.PI / 2), g = new THREE.InstancedBufferGeometry();
  g.index = sheet.index; g.setAttribute('position', sheet.attributes.position);
  g.setAttribute('aPick', new THREE.BufferAttribute(Float32Array.from({ length: ACROSS * ALONG }, (_, i) => i), 1));
  const places = Array.from({ length: ACROSS * ALONG }, (_, i) => [sheet.attributes.position.getX(i) * 2, sheet.attributes.position.getZ(i) * 2]);
  // All numbers of a car in one row: one upload per frame.
  const names = ['aAt', 'aSize', 'aTube', 'aColor', 'aH0', 'aH1', 'aH2', 'aH3'], ROW = names.length * 4, all = new Float32Array(most * ROW), data = {};
  const rows = new THREE.InstancedInterleavedBuffer(all, ROW).setUsage(THREE.DynamicDrawUsage);
  names.forEach((name, i) => g.setAttribute(name, data[name] = new THREE.InterleavedBufferAttribute(rows, 4, i * 4)));
  const TUBE = 8, HEIGHTS = 16;
  g.instanceCount = 1;
  const asphalt = asphaltTextures(); // the ones of the road
  const material = new THREE.ShaderMaterial({
    name: 'underglow', fog: true, transparent: true, depthWrite: false, vertexShader: VERT, fragmentShader: FRAG,
    // Added to the picture; alpha stays as it is, it marks wet ground (js/fx/ssr.js).
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uWet: { value: 0 }, uPower: { value: UNDERGLOW.power }, uGrain: { value: grain },
      tRoad: { value: asphalt.map }, tRoadN: { value: asphalt.normalMap } },
  });
  const mesh = new THREE.Mesh(g, material);
  mesh.name = 'underglow'; mesh.frustumCulled = false; mesh.renderOrder = 5; // over the shadow under the car
  group.add(mesh);
  const color = new THREE.Color(), lights = UNDERGLOWS.map((_, i) => underglowLight(i));
  let n = 0, ground = null, eye = null, share = 1, sky = 0;
  const dim = () => { material.uniforms.uPower.value = UNDERGLOW.power * share / (1 + 2.2 * Math.max(0, sky - 0.1)); };

  return {
    mesh,
    /**
     * Start of a frame.
     * @param {{ x, y, z }|null} at the eye: cars far from it have none @param {((x: number, z: number) => number)|null} heightAt the road; null: the plane y = 0
     */
    begin(at = null, heightAt = null) { n = 0; eye = at; ground = heightAt; },
    /**
     * A car.
     * @param {{ pos, left, up, forward }} car as drawn @param {object} place glowPlace() of js/car/carView.js: under, tubes, rest, low, back
     */
    put(car, place) {
      if (!place.under || n >= most) return;
      const p = car.pos, l = car.left, u = car.up, f = car.forward, { wide, long, sill } = place.tubes, d = eye ? Math.hypot(eye.x - p.x, eye.y - p.y, eye.z - p.z) : 0;
      const fade = Math.min(1, (UNDERGLOW.far - d) / UNDERGLOW.fade) * Math.min(1, (u.y - 0.2) * 2.5); // on its side or roof it lights no road
      if (!(fade > 0.01)) return;
      const flat = Math.hypot(f.x, f.z) || 1, fx = f.x / flat, fz = f.z / flat, x = p.x + f.x * place.back, z = p.z + f.z * place.back;
      // The plane the wheels stand on, for roads above and below.
      const foot = p.y - u.y * place.rest, slopeX = -u.x / u.y, slopeZ = -u.z / u.y, footX = p.x - u.x * place.rest, footZ = p.z - u.z * place.rest;
      const road = (px, pz) => {
        if (!ground) return 0;
        const plane = foot + (px - footX) * slopeX + (pz - footZ) * slopeZ, y = ground(px, pz);
        return y > plane + ABOVE ? plane : y > plane - BELOW ? y : plane - BELOW;
      };
      const w = wide + UNDERGLOW.reach, len = long + UNDERGLOW.reach;
      data.aAt.setXYZW(n, x, z, fx, fz); data.aSize.setXYZW(n, wide, long, sill, 0);
      for (let i = 0; i < places.length; i++) {
        const a = places[i][0] * w, b = places[i][1] * len;
        all[n * ROW + HEIGHTS + i] = road(x + fz * a + fx * b, z - fx * a + fz * b);
      }
      // Each strip above the road under it, with the lean of the body.
      const up = UNDERGLOW.high - place.low;
      for (let i = 0; i < 4; i++) {
        const a = i < 2 ? (i ? -wide : wide) : 0, b = place.back + (i < 2 ? 0 : i === 2 ? long : -long);
        const tx = p.x + l.x * a + u.x * up + f.x * b, ty = p.y + l.y * a + u.y * up + f.y * b, tz = p.z + l.z * a + u.z * up + f.z * b;
        all[n * ROW + TUBE + i] = Math.max(0, ty - road(tx, tz));
      }
      color.copy(lights[place.under] ?? lights[0]).multiplyScalar(fade);
      data.aColor.setXYZW(n, color.r, color.g, color.b, 0);
      n++;
    },
    /** End of a frame: hand it to the graphics card. */
    end() {
      // Never none: a hidden sheet the warm-up shows (js/fx/warmup.js) is really drawn then, or the first light would hold up the picture.
      if (!n) all.fill(0, 0, ROW);
      g.instanceCount = Math.max(1, n); mesh.visible = n > 0;
      rows.clearUpdateRanges(); rows.addUpdateRange(0, Math.max(1, n) * ROW); rows.needsUpdate = true;
    },
    /** Water on the road, 0..1. */
    set wet(v) { material.uniforms.uWet.value = Math.min(1, Math.max(0, v)); },
    /** Share of its light: 1 as on the road. */
    set power(v) { share = v; dim(); },
    /** Brightness of the sky over the car (Mood.skyLight, 0 in a tunnel): an eye that is used to the day hardly sees the strips. */
    get sky() { return sky; },
    set sky(v) { sky = v; dim(); },
    get count() { return n; },
    dispose() { mesh.removeFromParent(); sheet.dispose(); g.dispose(); material.dispose(); },
  };
}
