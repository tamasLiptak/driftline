// Tires, spoked rims, brake discs and calipers. Outer face points to +X.
import * as THREE from 'three';
import { Bucket, roundBox } from './shell.js';

/** Lathe around the X axis from [radius, x] pairs with ascending x for outward faces. */
function latheX(pts, seg) {
  return new THREE.LatheGeometry(pts.map(([r, x]) => new THREE.Vector2(r, x)), seg).rotateZ(-Math.PI / 2);
}

function tireGeometry(r, w, rim) {
  const h = w / 2, wall = r - rim;
  const pts = [[rim - 0.004, -h * 0.82], [rim + wall * 0.18, -h * 0.97], [rim + wall * 0.55, -h], [rim + wall * 0.84, -h * 0.96], [r - 0.006, -h * 0.84], [r, -h * 0.74]];
  // Three grooves in the tread.
  for (const x of [-0.4, 0, 0.4]) {
    const a = x * h - 0.006, b = x * h + 0.006;
    pts.push([r + 0.001, a - 0.0005], [r - 0.006, a + 0.001], [r - 0.006, b - 0.001], [r + 0.001, b + 0.0005]);
  }
  pts.push([r, h * 0.74], [r - 0.006, h * 0.84], [rim + wall * 0.84, h * 0.96], [rim + wall * 0.55, h], [rim + wall * 0.18, h * 0.97], [rim - 0.004, h * 0.82]);
  return latheX(pts, 48);
}

/** One spoke as a bevelled extrusion in the wheel plane, from the hub to the rim. */
function spoke(inner, outer, wIn, wOut, depth, split) {
  const s = new THREE.Shape();
  s.moveTo(-wIn, inner);
  s.lineTo(-wOut, outer);
  s.lineTo(wOut, outer);
  s.lineTo(wIn, inner);
  s.closePath();
  if (split) {
    const a = inner + (outer - inner) * 0.3, hole = new THREE.Path();
    hole.moveTo(0, a);
    hole.lineTo(wOut * 0.5, outer - 0.004);
    hole.lineTo(-wOut * 0.5, outer - 0.004);
    hole.closePath();
    s.holes.push(hole);
  }
  // Extrudes along +Z; turn that to +X.
  return new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.005, bevelSegments: 2, steps: 1 }).rotateY(Math.PI / 2);
}

const STYLE = {
  kaido86: { rim: 0.655, spokes: 8, wIn: 0.016, wOut: 0.024, dish: 0.045, split: false, color: '#c9ccd0', lip: '#e6e8ea', rough: 0.28 },
  brawlerV8: { rim: 0.72, spokes: 5, wIn: 0.03, wOut: 0.056, dish: 0.035, split: true, color: '#24272b', lip: '#8d9399', rough: 0.34 },
};

/**
 * Shared wheel geometry and materials for one car.
 * @returns {{ make(side: 1|-1): {root, spin}, dispose() }}
 */
export function createWheels(design, id) {
  const st = STYLE[id] ?? STYLE.kaido86;
  const r = design.wheelY, w = design.tireWidth, rim = r * st.rim, h = w / 2, face = h * 0.8 - st.dish;

  const rubber = new THREE.MeshStandardMaterial({ color: '#17181a', roughness: 0.82, envMapIntensity: 0.7 });
  // Near-black metal reflects next to nothing, so one material also covers the dark barrel.
  const metal = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.92, roughness: st.rough, side: THREE.DoubleSide });
  const red = new THREE.MeshStandardMaterial({ color: id === 'kaido86' ? '#b5281f' : '#d6a21a', roughness: 0.3 });

  const tire = tireGeometry(r, w, rim);
  // Polished barrel from the outer lip inward to the spoke face, dark behind it.
  const lip = latheX([[rim + 0.004, h * 0.86], [rim + 0.006, h * 0.8], [rim - 0.008, h * 0.76], [rim - 0.012, face]].reverse(), 48);
  const barrel = latheX([[rim - 0.014, face], [rim - 0.02, -h * 0.8]].reverse(), 36);

  const face3d = new Bucket();
  for (let k = 0; k < st.spokes; k++) {
    face3d.add(spoke(0.035, rim - 0.008, st.wIn, st.wOut, 0.016, st.split).translate(face - 0.02, 0, 0).rotateX(k / st.spokes * Math.PI * 2));
  }
  face3d.add(latheX([[0.058, face - 0.03], [0.056, face + 0.006], [0.03, face + 0.012], [0.026, face + 0.02], [0.0001, face + 0.022]], 24));
  for (let k = 0; k < 5; k++) {
    const a = (k + 0.5) / 5 * Math.PI * 2;
    face3d.add(new THREE.CylinderGeometry(0.007, 0.007, 0.018, 6).rotateZ(-Math.PI / 2).translate(face + 0.012, Math.cos(a) * 0.043, Math.sin(a) * 0.043));
  }
  const spokes = face3d.build();
  const disc = latheX([[0.05, face - 0.065], [rim * 0.8, face - 0.065], [rim * 0.8, face - 0.045], [0.05, face - 0.045]], 36);
  const backing = latheX([[rim - 0.02, -h * 0.5], [0.001, -h * 0.5]].reverse(), 24);
  const caliper = roundBox(0.06, rim * 0.95, rim * 0.34, 0.018, 3).translate(face - 0.06, 0, -rim * 0.66);
  const parts = new Bucket(), colors = [], c = new THREE.Color();
  for (const [g, tint] of [[lip, st.lip], [barrel, '#0b0b0c'], [spokes, st.color], [disc, '#75797d'], [backing, '#0b0b0c']]) {
    const n = g.attributes.position.count;
    parts.add(g);
    c.set(tint);
    for (let i = 0; i < n; i++) colors.push(c.r, c.g, c.b);
  }
  const rimGeo = parts.build();
  rimGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const geos = [tire, rimGeo, caliper], mats = [rubber, metal, red];

  return {
    /** Wheel for the left (+1) or right (−1) side. Turn `spin` about X to roll it. */
    make(side) {
      const root = new THREE.Group(), flip = new THREE.Group(), spin = new THREE.Group();
      const mesh = (g, m, parent, cast) => { const o = new THREE.Mesh(g, m); o.castShadow = cast; o.receiveShadow = true; o.renderOrder = -5; parent.add(o); };
      mesh(tire, rubber, spin, true);
      mesh(rimGeo, metal, spin, false);
      mesh(caliper, red, flip, false);
      if (side < 0) flip.rotation.y = Math.PI;
      flip.add(spin);
      root.add(flip);
      return { root, spin };
    },
    dispose() { for (const g of geos) g.dispose(); for (const m of mats) m.dispose(); },
  };
}
