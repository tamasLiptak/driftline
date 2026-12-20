// Puddle patches on a wet road, at the track's fixed puddle spots (js/track/puddles.js), where the physics
// also gives the 'puddle' surface. One InstancedMesh of discs a few millimetres above the road; a
// shader cuts each into an uneven shape and makes it a near mirror of the sky (and, on High, of the scene
// through the reflection pass, js/fx/ssr.js).
import * as THREE from 'three';
import { wetMarks } from './road.js';

/** Height above the road (m) and the share of the disc radius the uneven edge may eat. */
const LIFT = 0.012;

/**
 * @param {THREE.Scene} scene
 * @param {{puddles: Array<{x: number, z: number, r: number}>, heightAt(x: number, z: number): number}} track
 * @returns {{setVisible(on: boolean): void, dispose(): void, mesh: THREE.InstancedMesh}}
 */
export function createPuddles(scene, track) {
  const list = track.puddles ?? [];
  const geometry = new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2);
  const material = new THREE.MeshStandardMaterial({
    color: '#0b0c0e', roughness: 0.03, metalness: 0, envMapIntensity: 1.4,
    polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6,
  });
  material.onBeforeCompile = (s) => {
    s.uniforms.uWetMarks = wetMarks;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vDisc;\nvarying float vSeed;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvDisc = position.xz;\nvSeed = float(gl_InstanceID) * 7.31;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uWetMarks;
        varying vec2 vDisc;
        varying float vSeed;`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        // Uneven outline: the radius wobbles with three waves around the disc.
        float a = atan(vDisc.y, vDisc.x);
        float edge = 0.78 + 0.08 * sin(a * 3.0 + vSeed) + 0.06 * sin(a * 5.0 + vSeed * 1.7) + 0.04 * sin(a * 9.0 + vSeed * 0.6);
        float rr = length(vDisc);
        if (rr > edge) discard;
        float rim = smoothstep(edge - 0.12, edge, rr);`)
      // A thin rim of wet asphalt instead of a hard mirror edge.
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.3, rim);')
      .replace('#include <dithering_fragment>', '#include <dithering_fragment>\nif (uWetMarks > 0.5) gl_FragColor.a = 1.0 + (1.0 - rim * 0.6);');
  };
  material.customProgramCacheKey = () => 'driftline-puddle';
  const mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, list.length));
  mesh.count = list.length;
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3();
  list.forEach((d, i) => {
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), i * 2.39);
    // Puddles are longer along the road's dip than across it.
    mesh.setMatrixAt(i, m.compose(p.set(d.x, track.heightAt(d.x, d.z) + LIFT, d.z), q, s.set(d.r * 1.15, 1, d.r * 0.85)));
  });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  mesh.computeBoundingSphere();
  scene.add(mesh);
  return {
    mesh,
    setVisible(on) { mesh.visible = !!on; },
    dispose() {
      scene.remove(mesh);
      geometry.dispose();
      material.dispose();
      mesh.dispose();
    },
  };
}
