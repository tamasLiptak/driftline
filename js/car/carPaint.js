// Car paint with metal flakes under a clear coat. Solid colours (white, red, black) get the same material without flakes.
import * as THREE from 'three';

/** How much metal a colour has, 0 (solid) to 1: light greys and deep blues sparkle, plain white, red and yellow do not. */
export function flakeOf(hex) {
  const c = new THREE.Color(hex).getHSL({ h: 0, s: 0, l: 0 }, THREE.SRGBColorSpace);
  if (c.l > 0.82) return 0;                                             // white
  if (c.s > 0.6 && (c.h < 0.2 || c.h > 0.94) && c.l > 0.2) return 0;    // red, orange, yellow
  return 1;
}

/**
 * @param {object} o { map, relief: height map of the panel gaps or null }
 * @returns {THREE.MeshPhysicalMaterial} with userData.setColor(hex): metal and flakes fitting that colour, and
 *   userData.open(box): leave out the skin under the glass, box { x, y0, y1, z0, z1 } in body space (null: closed)
 */
export function createCarPaint({ map, relief = null }) {
  const flake = { value: 1 }, lo = { value: new THREE.Vector3(9, 9, 9) }, hi = { value: new THREE.Vector3() };
  const m = new THREE.MeshPhysicalMaterial({ map, bumpMap: relief, bumpScale: 0.7, metalness: 0.5, roughness: 0.4, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.15 });
  m.onBeforeCompile = (s) => {
    s.uniforms.uFlake = flake; s.uniforms.uOpenLo = lo; s.uniforms.uOpenHi = hi;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vFlakeAt;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFlakeAt = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vFlakeAt;
uniform float uFlake;
uniform vec3 uOpenLo, uOpenHi;
vec3 flakeHash(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx) * 2.0 - 1.0;
}`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
vec3 openAt = vec3(abs(vFlakeAt.x), vFlakeAt.yz);
if (all(greaterThan(openAt, uOpenLo)) && all(lessThan(openAt, uOpenHi))) discard;`)
      // Flakes tilt the metal layer only, in cells of 1.4 mm, and fade out before they get smaller than a pixel.
      .replace('#include <clearcoat_normal_fragment_begin>', `#include <clearcoat_normal_fragment_begin>
#ifdef USE_CLEARCOAT
  vec3 flakeAt = vFlakeAt * 700.0;
  float flakeNear = 1.0 - smoothstep(0.35, 1.3, length(fwidth(flakeAt)));
  normal = normalize(normal + flakeHash(floor(flakeAt) + 500.0) * 0.34 * flakeNear * uFlake);
#endif`);
  };
  m.customProgramCacheKey = () => 'car-paint-flake';
  m.userData.setColor = (hex) => {
    const f = flake.value = flakeOf(hex);
    const l = new THREE.Color(hex).getHSL({ h: 0, s: 0, l: 0 }, THREE.SRGBColorSpace).l;
    m.color.setScalar(1 + 0.75 * f * Math.max(0, 1 - 2 * l)); // metal loses its diffuse share: lift dark colours back
    m.metalness = 0.12 + 0.33 * f;
    m.roughness = 0.46 - 0.1 * f;
  };
  m.userData.open = (box) => {
    if (box) { lo.value.set(-1, box.y0, box.z0); hi.value.set(box.x, box.y1, box.z1); } else lo.value.setScalar(9);
  };
  return m;
}
