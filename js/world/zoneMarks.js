// Drift zone gates (docs/superpowers/specs/2026-12-18-drift-zones-design.md): thin pink stripes painted
// across the road at each zone start and end. The start is a firm bar with a row of chevrons pointing
// into the zone; the end a thinner bar after a row of short dashes, so the two read apart at speed.
// One merged geometry for all gates and one matte material: one draw call, no lights, no shadows cast.
// Every vertex sits on the track's own height field (road height and bank), a little lifted, and the
// material pulls itself forward with polygonOffset like the curbs do, so nothing flickers.
// Add it to the scene before the shader warm-up runs: its program then compiles behind the loading screen.
import * as THREE from 'three';
import { matteMaterial } from './matte.js';

export const ZONE_ACCENT = '#ff3d8b'; // --accent in css/base.css
const LIFT = 0.018;        // m above the height field
const EDGE = 0.35;         // m kept free at each road edge
const COLS = 10;           // subdivisions across the road, so a bar follows the bank
// Start gate (m along the road, relative to zone.start).
const START_BAR = 0.55;
const CHEVRON_AT = 2.6;    // m into the zone, tip of the chevron row
const CHEVRON_HALF = 0.55; // half width of one chevron
const CHEVRON_DEPTH = 1.3; // tip to tail along the road: long, so it survives the flat view from the car
const CHEVRON_STROKE = 0.34; // stroke, measured along the road
const CHEVRON_PITCH = 1.7; // m between chevron centres across the road
// End gate (relative to zone.end).
const END_BAR = 0.3;
const DASH_AT = 1.5;       // m before the end bar, centre of the dash row
const DASH_DEPTH = 0.4;
const DASH_LEN = 0.7;
const DASH_PITCH = 1.3;

/**
 * Positions and normals of all gate stripes, as plain arrays (no GPU objects).
 * @param {object} track needs pointAt(dist, out), heightAt(x, z), normalAt(x, z, out), length, closed
 * @param {Array<{start: number, end: number}>} zones track distances in m
 * @returns {{ position: Float32Array, normal: Float32Array, triangles: number }}
 */
export function zoneMarkArrays(track, zones = []) {
  const pos = [], nor = [];
  const p = {}, nrm = { x: 0, y: 1, z: 0 };
  const wrap = (d) => (track.closed ? ((d % track.length) + track.length) % track.length : Math.min(track.length, Math.max(0, d)));
  /** Road point at distance d and lateral offset l, pushed as one vertex. */
  const vertex = (d, l) => {
    track.pointAt(wrap(d), p);
    const x = p.x + p.nx * l, z = p.z + p.nz * l;
    pos.push(x, track.heightAt(x, z) + LIFT, z);
    track.normalAt(x, z, nrm);
    nor.push(nrm.x, nrm.y, nrm.z);
  };
  // A quad given by four (d, l) corners in order a b c d; wound so its face points up in world space.
  const quad = (d0, l0, d1, l1, d2, l2, d3, l3) => {
    vertex(d0, l0); vertex(d1, l1); vertex(d2, l2);
    vertex(d0, l0); vertex(d2, l2); vertex(d3, l3);
  };
  const halfAt = (d) => track.pointAt(wrap(d), p).width / 2 - EDGE;
  /** Bar across the road from d0 to d1, split into COLS so it follows the bank. */
  const bar = (d0, d1) => {
    const h0 = halfAt(d0), h1 = halfAt(d1);
    for (let j = 0; j < COLS; j++) {
      const a = j / COLS * 2 - 1, b = (j + 1) / COLS * 2 - 1;
      quad(d0, a * h0, d1, a * h1, d1, b * h1, d0, b * h0);
    }
  };
  /** Evenly spaced centres across the road, `pitch` apart, the outer ones `margin` inside the edge. */
  const across = (d, pitch, margin) => {
    const half = halfAt(d) - margin;
    const count = Math.max(1, Math.floor(2 * half / pitch) + 1);
    const span = (count - 1) * pitch;
    return Array.from({ length: count }, (_, i) => -span / 2 + i * pitch);
  };

  for (const zone of zones) {
    if (!Number.isFinite(zone?.start) || !Number.isFinite(zone?.end)) continue;
    // Start: firm bar, then chevrons pointing along the road into the zone.
    const s = zone.start;
    bar(s - START_BAR / 2, s + START_BAR / 2);
    const tip = s + CHEVRON_AT, tail = tip - CHEVRON_DEPTH, t = CHEVRON_STROKE;
    for (const c of across(tip, CHEVRON_PITCH, CHEVRON_HALF)) {
      // Two slanted strokes meeting at the tip: left arm and right arm.
      quad(tail, c - CHEVRON_HALF, tail + t, c - CHEVRON_HALF, tip, c, tip - t, c);
      quad(tail, c + CHEVRON_HALF, tip - t, c, tip, c, tail + t, c + CHEVRON_HALF);
    }
    // End: a row of short dashes, then a thinner bar.
    const e = zone.end;
    for (const c of across(e - DASH_AT, DASH_PITCH, DASH_LEN / 2)) {
      const d0 = e - DASH_AT - DASH_DEPTH / 2, d1 = d0 + DASH_DEPTH;
      quad(d0, c - DASH_LEN / 2, d1, c - DASH_LEN / 2, d1, c + DASH_LEN / 2, d0, c + DASH_LEN / 2);
    }
    bar(e - END_BAR / 2, e + END_BAR / 2);
  }

  // Wind every triangle so its face looks up (the lateral axis may be mirrored on some tracks).
  for (let i = 0; i < pos.length; i += 9) {
    const ax = pos[i + 3] - pos[i], az = pos[i + 5] - pos[i + 2];
    const bx = pos[i + 6] - pos[i], bz = pos[i + 8] - pos[i + 2];
    if (az * bx - ax * bz < 0) { // y of (b - a) x (c - a) is negative: swap the last two vertices
      for (let k = 0; k < 3; k++) {
        [pos[i + 3 + k], pos[i + 6 + k]] = [pos[i + 6 + k], pos[i + 3 + k]];
        [nor[i + 3 + k], nor[i + 6 + k]] = [nor[i + 6 + k], nor[i + 3 + k]];
      }
    }
  }
  return { position: new Float32Array(pos), normal: new Float32Array(nor), triangles: pos.length / 9 };
}

/**
 * Paint the gates of all zones into the scene.
 * @param {THREE.Scene} scene
 * @param {object} track contract Track
 * @param {Array<{id: string, name: string, start: number, end: number, length: number}>} zones
 * @returns {{ mesh: THREE.Mesh|null, dispose(): void }}
 */
export function createZoneMarks(scene, track, zones = []) {
  const { position, normal, triangles } = zoneMarkArrays(track, zones);
  if (!triangles) return { mesh: null, dispose() {} };
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  geometry.computeBoundingSphere();
  // Matte paint like the rest of the ground: Lambert plus the mood's sky light, a faint self light so the
  // pink still reads at dusk. Same program family as every other matte surface.
  const material = matteMaterial({
    color: ZONE_ACCENT, emissive: ZONE_ACCENT, emissiveIntensity: 0.12,
    polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'zoneMarks';
  mesh.receiveShadow = true;  // the car's shadow falls over the paint like over the road
  mesh.castShadow = false;
  mesh.matrixAutoUpdate = false;
  mesh.updateMatrix();
  scene.add(mesh);
  return {
    mesh,
    dispose() {
      scene.remove(mesh);
      geometry.dispose();
      material.dispose();
    },
  };
}
