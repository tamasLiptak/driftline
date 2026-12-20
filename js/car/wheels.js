// Tires, spoked rims, brake discs and calipers. Outer face points to +X.
import * as THREE from 'three';
import { Bucket, roundBox } from './shell.js';
import { WHEEL_COLORS } from './build.js';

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
  const g = latheX(pts, 64);
  // Outer sidewall: v runs with the radius over the lettering band, everything else samples the plain bottom rows.
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const rad = Math.hypot(p.getY(i), p.getZ(i)), side = p.getX(i) > h * 0.8 && rad < r - 0.005;
    uv.setY(i, side ? 0.08 + 0.9 * (rad - rim) / wall : 0.98);
  }
  return g;
}

/** Raised sidewall lettering: invented tire name and the size code, twice around. u runs around, v outward. */
function sidewallTexture(r, w, rim, name) {
  const c = document.createElement('canvas');
  c.width = 2048; c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#17181a'; g.fillRect(0, 0, c.width, c.height);
  const inch = Math.round(rim * 2 / 0.0254), size = `${Math.round(w * 200) * 5}/${Math.round((r - rim) / w * 20) * 5}R${inch}`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  for (const k of [0, 1]) {
    const x0 = k * 1024;
    g.fillStyle = '#cfcfc9'; g.font = 'bold 46px "Arial Black", Arial, sans-serif';
    g.fillText(name, x0 + 380, 62);
    g.fillStyle = '#7d7f81'; g.font = 'bold 28px Arial, sans-serif';
    g.fillText(size, x0 + 760, 64);
    g.fillText('MAX PSI 50', x0 + 925, 64);
  }
  // Mirror: u runs clockwise seen from outside.
  const m = document.createElement('canvas');
  m.width = c.width; m.height = c.height;
  const mg = m.getContext('2d');
  mg.translate(c.width, 0); mg.scale(-1, 1); mg.drawImage(c, 0, 0);
  const t = new THREE.CanvasTexture(m);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/**
 * One spoke as a bevelled extrusion in the wheel plane, from the hub to the rim; `concave` sinks the hub end,
 * `twist` turns the rim end this many radians about the axle (slanted spokes for the mesh design).
 */
function spoke(inner, outer, wIn, wOut, depth, split, concave, twist = 0) {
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
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.005, bevelSegments: 2, steps: 1 }).rotateY(Math.PI / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i), z = p.getZ(i);
    p.setX(i, p.getX(i) - concave * Math.max(0, outer - y) / (outer - inner));
    if (twist) {
      const a = twist * Math.min(1, Math.max(0, (y - inner) / (outer - inner))), c = Math.cos(a), sn = Math.sin(a);
      p.setY(i, y * c - z * sn);
      p.setZ(i, y * sn + z * c);
    }
  }
  g.computeVertexNormals();
  return g;
}

/**
 * Forged spoke, swept from the hub to the rim: wide at both ends, a flat machined face between bevels, dark flanks.
 * Adds the face to `face` and the flanks to `side`; `x` is the plane of the face at the rim, `concave` how far it sinks to the hub.
 */
function forgedSpoke(face, side, turn, { inner, outer, wIn, wMid, wOut, x, depth, concave }) {
  const N = 14, strip = (bucket, A, B) => {
    const P = [], I = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N, y = inner + (outer - inner) * t, e = t < 0.45 ? wIn + (wMid - wIn) * Math.sin(t / 0.45 * Math.PI / 2) : wMid + (wOut - wMid) * ((t - 0.45) / 0.55) ** 2.4;
      const front = x - concave * (1 - t) ** 1.5;
      for (const [k, c, d] of [A, B]) P.push(front - d, y, k * e + c);
    }
    for (let i = 0; i < N; i++) I.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals();
    bucket.add(g.rotateX(turn));
  };
  const v = 0.007; // bevel width
  strip(face, [-1, v, 0], [1, -v, 0]);
  strip(face, [-1, 0, v * 0.8], [-1, v, 0]);
  strip(face, [1, -v, 0], [1, 0, v * 0.8]);
  strip(side, [-1, 0.003, depth], [-1, 0, v * 0.8]);
  strip(side, [1, 0, v * 0.8], [1, -0.003, depth]);
}

/** Drilled disc with a hat in front, and a fixed caliper that follows the disc: [geometry, colour] pairs plus the caliper. */
function sportBrake(rim, discX) {
  const R = rim * 0.86, parts = [];
  parts.push([latheX([[R * 0.6, discX - 0.024], [R, discX - 0.024], [R, discX - 0.015]], 48), '#5d6165']);
  parts.push([latheX([[R, discX - 0.009], [R, discX], [R * 0.6, discX], [R * 0.585, discX - 0.004]], 48), '#8a8e92']);
  parts.push([latheX([[R, discX - 0.015], [R - 0.004, discX - 0.012], [R, discX - 0.009]], 48), '#191b1d']);
  parts.push([latheX([[R * 0.6, discX - 0.004], [R * 0.56, discX + 0.004], [R * 0.52, discX + 0.02], [0.03, discX + 0.022]], 36), '#26292d']);
  const holes = new Bucket();
  for (let k = 0; k < 48; k++) { const a = k / 48 * Math.PI * 2, r = R * (0.68 + 0.1 * (k % 3)); holes.add(new THREE.CircleGeometry(0.0038, 8).rotateY(Math.PI / 2).translate(discX + 0.0006, Math.cos(a) * r, Math.sin(a) * r)); }
  parts.push([holes.build(), '#0a0b0c']);
  const s = new THREE.Shape(), r0 = R * 0.62, r1 = Math.min(rim * 0.945, R + 0.016), w = 0.47;
  s.absarc(0, 0, r1, -w, w, false); s.absarc(0, 0, r0, w * 0.92, -w * 0.92, true); s.closePath();
  const body = new Bucket();
  body.add(new THREE.ExtrudeGeometry(s, { depth: 0.058, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.006, bevelSegments: 3, curveSegments: 18 }));
  for (const a of [-0.28, 0, 0.28]) body.add(new THREE.CylinderGeometry(0.017, 0.019, 0.01, 18).rotateX(Math.PI / 2).translate(Math.cos(a) * (r0 + r1) / 2, Math.sin(a) * (r0 + r1) / 2, 0.068));
  // Shape plane x, y with depth z becomes wheel plane with the axle along x; the caliper sits behind the axle.
  return { parts, caliper: body.build().rotateY(Math.PI / 2).rotateX(0.35).translate(discX - 0.044, 0, 0) };
}

// rim: rim radius / tire radius. lipW: visible width of the stepped outer lip. concave: hub sinks this far behind the lip.
const STYLE = {
  kaido86: { rim: 0.72, spokes: 8, wIn: 0.021, wMid: 0.0165, wOut: 0.026, dish: 0.052, lipW: 0.026, concave: 0.016, split: false, forged: true, brake: 'sport', color: '#a3813f', side: '#4d3c1c', lip: '#e6e8ea', rough: 0.3, tire: 'DRIFTLINE GRIP 200' },
  brawlerV8: { rim: 0.78, spokes: 10, wIn: 0.018, wMid: 0.0125, wOut: 0.026, dish: 0.04, lipW: 0.013, concave: 0.034, split: false, forged: true, brake: 'sport', color: '#6f5a3e', side: '#2a2219', lip: '#85704f', rough: 0.34, tire: 'DRIFTLINE GRIP 240' },
  raijinGt: { rim: 0.77, spokes: 6, wIn: 0.033, wMid: 0.027, wOut: 0.05, dish: 0.03, lipW: 0.014, concave: 0.03, split: false, forged: true, brake: 'sport', color: '#8f959b', side: '#33373c', lip: '#c9ced2', rough: 0.3, tire: 'DRIFTLINE GRIP 235' },
};
const CALIPER = { kaido86: '#b5281f', brawlerV8: '#d6a21a', raijinGt: '#1f63c8' };

/**
 * Garage rim designs, shared by all cars at each car's own rim size (STYLE[id].rim). Same parameters as STYLE,
 * plus twist (rad, slanted spokes), cross (a second spoke set slanted the other way), rivets (two-piece lip) and
 * lip (lip colour; null = the finish colour, one-piece look). The spoke face takes the WHEEL_COLORS finish.
 */
export const WHEEL_PRESETS = Object.freeze({
  six: Object.freeze({ spokes: 6, wIn: 0.034, wOut: 0.022, dish: 0.03, lipW: 0.016, concave: 0.026, split: false, twist: 0, cross: false, rivets: false, lip: null, rough: 0.32 }),
  split: Object.freeze({ spokes: 5, wIn: 0.026, wOut: 0.056, dish: 0.04, lipW: 0.02, concave: 0.016, split: true, twist: 0, cross: false, rivets: true, lip: '#e6e8ea', rough: 0.3 }),
  mesh: Object.freeze({ spokes: 12, wIn: 0.0065, wOut: 0.009, dish: 0.035, lipW: 0.03, concave: 0.008, split: false, twist: 0.8, cross: true, rivets: true, lip: '#e6e8ea', rough: 0.28 }),
  dish: Object.freeze({ spokes: 5, wIn: 0.022, wOut: 0.036, dish: 0.058, lipW: 0.05, concave: 0, split: false, twist: 0, cross: false, rivets: true, lip: '#e6e8ea', rough: 0.26 }),
});

/** The rim parameters and colours a look stands for: 'stock' (or an unknown id) is the car's own rim and colour. */
export function wheelStyle(id, { wheel = 'stock', wheelColor = 0 } = {}) {
  const st = STYLE[id] ?? STYLE.kaido86, p = WHEEL_PRESETS[wheel];
  if (!p) return { key: 'stock', ...st, twist: 0, cross: false, rivets: true };
  const finish = WHEEL_COLORS[wheelColor] ?? WHEEL_COLORS[0];
  return { key: `${wheel}:${finish.id}`, ...p, rim: st.rim, tire: st.tire, brake: st.brake, color: finish.hex, lip: p.lip ?? finish.hex };
}

/**
 * Rim (lip, barrel, spokes, hub, disc, backing; vertex colours) and caliper geometry of one rim style `st`
 * (from wheelStyle) for `design`. Pure three.js, no canvas.
 * @returns {{ rim: THREE.BufferGeometry, caliper: THREE.BufferGeometry }}
 */
export function rimGeometry(design, st) {
  const r = design.wheelY, w = design.tireWidth, rim = r * st.rim, h = w / 2, face = h * 0.8 - st.dish, inRim = rim - st.lipW;
  // Polished stepped lip from the outer edge down to the spoke face, dark barrel behind it.
  const lip = latheX([[rim + 0.004, h * 0.86], [rim + 0.006, h * 0.8], [rim - 0.006, h * 0.77], [inRim + 0.002, face + 0.004], [inRim - 0.004, face]].reverse(), 64);
  const barrel = latheX([[inRim - 0.006, face], [rim - 0.02, -h * 0.8]].reverse(), 36);

  const face3d = new Bucket(), flanks = new Bucket(), hub = face - st.concave;
  for (const tw of st.cross ? [st.twist, -st.twist] : [st.twist ?? 0]) {
    for (let k = 0; k < st.spokes; k++) {
      if (st.forged) forgedSpoke(face3d, flanks, k / st.spokes * Math.PI * 2, { inner: 0.04, outer: inRim - 0.002, wIn: st.wIn, wMid: st.wMid, wOut: st.wOut, x: face - 0.004, depth: 0.026, concave: st.concave });
      else face3d.add(spoke(0.035, inRim - 0.004, st.wIn, st.wOut, 0.016, st.split, st.concave, tw).translate(face - 0.02, 0, 0).rotateX(k / st.spokes * Math.PI * 2));
    }
  }
  face3d.add(latheX([[0.058, hub - 0.03], [0.056, hub + 0.006], [0.03, hub + 0.012], [0.026, hub + 0.02], [0.0001, hub + 0.022]], 24));
  for (let k = 0; k < 5; k++) {
    const a = (k + 0.5) / 5 * Math.PI * 2;
    face3d.add(new THREE.CylinderGeometry(0.007, 0.007, 0.018, 6).rotateZ(-Math.PI / 2).translate(hub + 0.012, Math.cos(a) * 0.043, Math.sin(a) * 0.043));
  }
  // Rivets around the lip step, as on a two-piece rim.
  if (st.rivets !== false) {
    for (let k = 0; k < 24; k++) {
      const a = k / 24 * Math.PI * 2, rr = inRim + 0.006;
      face3d.add(new THREE.SphereGeometry(0.0035, 6, 4).translate(face + 0.006, Math.cos(a) * rr, Math.sin(a) * rr));
    }
  }
  const spokes = face3d.build();
  const discX = hub - 0.05;
  const disc = latheX([[0.05, discX - 0.02], [rim * 0.8, discX - 0.02], [rim * 0.8, discX], [0.05, discX]], 36);
  const backing = latheX([[rim - 0.02, -h * 0.5], [0.001, -h * 0.5]].reverse(), 24);
  const sport = st.brake === 'sport' ? sportBrake(rim, discX) : null;
  const caliper = sport?.caliper ?? roundBox(0.05, rim * 0.95, rim * 0.34, 0.016, 3).translate(discX - 0.008, 0, -rim * 0.66);
  const parts = new Bucket(), colors = [], c = new THREE.Color();
  for (const [g, tint] of [[lip, st.lip], [barrel, '#0b0b0c'], [spokes, st.color], ...(flanks.size ? [[flanks.build(), st.side]] : []), ...(sport?.parts ?? [[disc, '#75797d']]), [backing, '#0b0b0c']]) {
    const n = g.attributes.position.count;
    c.set(tint);
    for (let i = 0; i < n; i++) colors.push(c.r, c.g, c.b);
    parts.add(g);
  }
  const rimGeo = parts.build();
  rimGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return { rim: rimGeo, caliper };
}

/**
 * Shared wheel geometry and materials for one car. `look` picks the rim: { wheel, wheelColor } as in a build;
 * 'stock' (the default) is the car's own rim and colour.
 * @returns {{ make(side: 1|-1): {root, spin}, setLook(look): boolean, readonly look: string, dispose() }}
 */
export function createWheels(design, id, look = {}) {
  const base = STYLE[id] ?? STYLE.kaido86;
  const r = design.wheelY, w = design.tireWidth, rim = r * base.rim;

  const wallTex = sidewallTexture(r, w, rim, base.tire);
  const rubber = new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.82, envMapIntensity: 0.7 });
  // Near-black metal reflects next to nothing, so one material also covers the dark barrel.
  const metal = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.92, roughness: base.rough, side: THREE.DoubleSide });
  const red = new THREE.MeshStandardMaterial({ color: CALIPER[id] ?? CALIPER.kaido86, roughness: 0.3 });

  // The tire depends on the rim size only, which every design shares: it never changes.
  const tire = tireGeometry(r, w, rim);
  let st = wheelStyle(id, look), parts = rimGeometry(design, st);
  metal.roughness = st.rough;
  const rimMeshes = [], caliperMeshes = [];

  return {
    /** Wheel for the left (+1) or right (−1) side. Turn `spin` about X to roll it. */
    make(side) {
      const root = new THREE.Group(), flip = new THREE.Group(), spin = new THREE.Group();
      const mesh = (g, m, parent, cast) => { const o = new THREE.Mesh(g, m); o.castShadow = cast; o.receiveShadow = true; o.renderOrder = -5; parent.add(o); return o; };
      mesh(tire, rubber, spin, true);
      rimMeshes.push(mesh(parts.rim, metal, spin, false));
      caliperMeshes.push(mesh(parts.caliper, red, flip, false));
      if (side < 0) flip.rotation.y = Math.PI;
      flip.add(spin);
      root.add(flip);
      return { root, spin };
    },
    /**
     * Swap the rim design and finish in place: every wheel made so far gets the new geometry, the old one is
     * disposed. Materials stay (only their roughness changes), so nothing recompiles. Returns false on no change.
     */
    setLook(next = {}) {
      const ns = wheelStyle(id, next);
      if (ns.key === st.key) return false;
      const old = parts;
      st = ns;
      parts = rimGeometry(design, st);
      for (const m of rimMeshes) m.geometry = parts.rim;
      for (const m of caliperMeshes) m.geometry = parts.caliper;
      metal.roughness = st.rough;
      old.rim.dispose(); old.caliper.dispose();
      return true;
    },
    /** Key of the rim on now: 'stock' or '<design>:<finish id>'. */
    get look() { return st.key; },
    /** Geometries in use (for checks). */
    get geometries() { return [tire, parts.rim, parts.caliper]; },
    dispose() { for (const g of [tire, parts.rim, parts.caliper]) g.dispose(); for (const m of [rubber, metal, red]) m.dispose(); wallTex.dispose(); },
  };
}
