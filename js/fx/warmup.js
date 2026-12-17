// Shader warm-up and shadow depth materials: no program is compiled while driving.
//
// three.js compiles a program the first time a material is drawn in a new variant: a track load
// (new world), the first nitro flame, smoke, sparks or skid marks (hidden until used), the cockpit
// view (it clips the body paint). warmUp() draws all of them once behind the loading screen.
import * as THREE from 'three';

/**
 * Shadow casters that are instanced or skinned get a depth material per variant. three.js otherwise
 * draws every caster with one shared depth material, and each switch between a plain, an instanced
 * and a skinned caster rebuilds that material's program parameters (a few KB of garbage per switch,
 * several switches per frame). Same depth packing and sides as three.js' own, so shadows look the same.
 * Objects three.js already gives a material of their own (clipped shadows, alpha-tested maps,
 * displacement) and objects with a customDepthMaterial are left alone.
 * @param {THREE.Object3D} root
 */
export function shareShadowDepth(root) {
  root.traverse((o) => {
    if (!o.isMesh || !o.castShadow || o.customDepthMaterial !== undefined) return;
    if (!o.isInstancedMesh && !o.isSkinnedMesh) return;
    const m = o.material;
    if (!m || Array.isArray(m)) return;
    if ((m.clipShadows === true && Array.isArray(m.clippingPlanes) && m.clippingPlanes.length)
      || (m.displacementMap && m.displacementScale !== 0)
      || ((m.alphaMap || m.map) && m.alphaTest > 0)) return;
    const key = [o.isInstancedMesh ? 'i' : '', o.instanceColor ? 'c' : '', o.isSkinnedMesh ? 's' : '',
      o.morphTexture || o.geometry?.morphAttributes?.position ? 'm' : '', m.alphaTest > 0 ? 'a' : '', m.map ? 't' : ''].join('');
    let d = depthMaterials.get(key);
    if (!d) {
      d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
      d.name = `shadow.depth.${key}`;
      depthMaterials.set(key, d);
    }
    o.customDepthMaterial = d;
  });
}
const depthMaterials = new Map();

/**
 * Make every drawable under `roots` visible and unculled for one warm-up frame, without changing the
 * light count (three.js recompiles every lit material when it changes): a hidden group that holds a light
 * stays hidden. Returns a function that puts everything back.
 * @param {THREE.Object3D[]} roots
 * @param {(o: THREE.Object3D) => boolean} [skip] subtrees to leave as they are
 */
export function revealAll(roots, skip = () => false) {
  const undo = [];
  const hasLight = (o) => {
    let found = false;
    o.traverse((c) => { if (c.isLight) found = true; });
    return found;
  };
  const show = (o) => {
    if (!o.visible) { undo.push([o, 'visible', false]); o.visible = true; }
  };
  for (const root of roots) {
    root.traverse((o) => {
      if (!(o.isMesh || o.isPoints || o.isLine || o.isSprite)) return;
      // Ancestors up to the root: all must be visible, none may be skipped or carry a hidden light.
      const chain = [];
      for (let p = o.parent; p && p !== root.parent; p = p.parent) {
        if (skip(p)) return;
        if (!p.visible) {
          if (hasLight(p)) return;
          chain.push(p);
        }
      }
      if (skip(o)) return;
      chain.forEach(show);
      show(o);
      if (o.frustumCulled) { undo.push([o, 'frustumCulled', true]); o.frustumCulled = false; }
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) if (m && !m.visible) { undo.push([m, 'visible', false]); m.visible = true; }
    });
  }
  return () => {
    for (let i = undo.length - 1; i >= 0; i--) { const [o, k, v] = undo[i]; o[k] = v; }
  };
}

/** Light count of a scene as three.js sees it (visible lights only). */
export function lightCount(scene) {
  let n = 0;
  scene.traverseVisible((o) => { if (o.isLight) n++; });
  return n;
}
