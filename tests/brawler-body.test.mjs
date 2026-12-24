// The outside of the Brawler (js/car/bodyBrawler.js on the skin of DESIGNS.brawlerV8): shape of the flank, air in the arches, small parts in their
// place, lamps behind the skin, both sides alike, the garage parts, the gaps over the belt fold, the triangle budget.
import './helpers/three.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

// Canvas stand-in that remembers what was filled: { style, pts: corners in pixels }.
const fills = [];
let style = '', path = [];
const draw = {
  beginPath: () => { path = []; }, moveTo: (x, y) => { path.push([x, y]); }, lineTo: (x, y) => { path.push([x, y]); },
  fill: () => { fills.push({ style, pts: path }); }, fillRect: (x, y, w, h) => { fills.push({ style, pts: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]] }); },
};
const ctx = new Proxy(function () {}, {
  get: (t, k) => (k in draw ? draw[k] : k === 'measureText' ? () => ({ width: 10 }) : k === Symbol.toPrimitive ? () => 0 : ctx),
  set: (t, k, v) => { if (k === 'fillStyle') style = v; return true; },
  apply: () => ctx,
});
globalThis.document ??= { createElement: () => ({ width: 0, height: 0, getContext: () => ctx, style: {} }) };

const THREE = await import('three');
const { buildModel } = await import('../js/car/model.js');
const { ATLAS, Body } = await import('../js/car/shell.js');
const { gapLines, paintTexture } = await import('../js/car/paint.js');
const { DESIGNS } = await import('../js/car/designs.js');
const { stanceOf } = await import('../js/car/stance.js');
const { LAMPS } = await import('../js/car/carView.js');
const { CAR_SPECS } = await import('../js/physics/specs.js');
const { BODY_PARTS, defaultBuild } = await import('../js/car/build.js');

const ID = 'brawlerV8', d = DESIGNS[ID], body = new Body(d), L = body.outline.length, V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const make = (parts = {}) => buildModel(CAR_SPECS[ID], '#c2181b', true, { ...defaultBuild(ID), ...parts });
const stock = make();
const geometries = (m) => { const list = []; m.group.traverse((o) => { if (o.isMesh && o.geometry.attributes.position) list.push(o.geometry); }); return list; };
const points = (g) => { const p = g.attributes.position; return Array.from({ length: p.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(p, i)); };
const lamps = (m, material) => { let g; m.group.traverse((o) => { if (o.isMesh && o.material === material) g = o.geometry; }); return points(g); };

/** The solids of a mesh that hang together: { box, center, points, triangles: the corners of each }. */
function pieces(mesh) {
  const all = points(mesh.geometry), index = mesh.geometry.index.array, up = all.map((_, i) => i), seen = new Map(), out = new Map();
  const top = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  all.forEach((v, i) => { const k = v.toArray().map((c) => Math.round(c * 2e4)).join(); if (seen.has(k)) up[top(i)] = top(seen.get(k)); else seen.set(k, i); });
  for (let i = 0; i < index.length; i += 3) { up[top(index[i + 1])] = top(index[i]); up[top(index[i + 2])] = top(index[i]); }
  const of = (i) => { const t = top(i); if (!out.has(t)) out.set(t, { points: [], triangles: [] }); return out.get(t); };
  all.forEach((v, i) => of(i).points.push(v));
  for (let i = 0; i < index.length; i += 3) of(index[i]).triangles.push([all[index[i]], all[index[i + 1]], all[index[i + 2]]]);
  return [...out.values()].map((p) => { const box = new THREE.Box3().setFromPoints(p.points); return { ...p, box, center: box.getCenter(new THREE.Vector3()) }; });
}
/** Metres between a piece and the nearest triangle of the others, or 1 when nothing is near. */
function apart(piece, others) {
  const near = piece.box.clone().expandByScalar(0.03), triangle = new THREE.Triangle(), box = new THREE.Box3(), p = new THREE.Vector3();
  let best = 1;
  for (const o of others) {
    if (o === piece || !o.box.intersectsBox(near)) continue;
    for (const corners of o.triangles) if (box.setFromPoints(corners).intersectsBox(near) && triangle.set(...corners).getArea() > 1e-10) { for (const v of piece.points) best = Math.min(best, triangle.closestPointToPoint(v, p).distanceTo(v)); }
  }
  return best;
}
/** Outside mesh of a car by what it looks like: the materials have no names. */
const outside = (m) => [...m.group.children, ...m.cabin.children.filter((o) => o.material === m.paint || o.material?.transparent)].filter((o) => o.isMesh && o.geometry.index);
const LOOK = { trim: ['131416', 0.62], gloss: ['0c0d0f', 0.12], chrome: ['c9cdd1', 0.18], lens: ['ffffff', 0.04], amber: ['e07a16', 0.3], grille: ['ffffff', 0.7], plate: ['ffffff', 0.5] };
const meshOf = (m, name) => outside(m).find((o) => (name === 'sticker' ? o === m.sticker : name === 'paint' ? o.material === m.paint : LOOK[name] ? o.material !== m.paint && o.material.color.getHexString() === LOOK[name][0] && o.material.roughness === LOOK[name][1] : o.name === name || o.material === m[name]));
const cache = new Map();
/** Pieces of one mesh, or of the whole outside without a name. */
function solids(m, name) {
  if (!cache.has(m)) cache.set(m, new Map(outside(m).map((o) => [o, pieces(o).filter((p) => p.triangles.length)])));
  return name ? cache.get(m).get(meshOf(m, name)) : [...cache.get(m).values()].flat();
}
const nearest = (list, want) => list.reduce((a, b) => (b.center.distanceTo(want) < a.center.distanceTo(want) ? b : a));
/** Every [name, mesh, middle, single?] is there and touches the car; those that are not marked as single on both sides. */
function inPlace(m, parts) {
  const all = solids(m);
  for (const [name, mesh, [x, y, z], single] of parts) for (const side of single ? [1] : [1, -1]) {
    const want = V(x * side, y, z), piece = nearest(solids(m, mesh), want), off = piece.center.distanceTo(want), gap = apart(piece, all);
    assert.ok(off < 0.015, `${name}: ${(off * 1000).toFixed(0)} mm from its place`);
    assert.ok(gap < 0.005, `${name}: ${(gap * 1000).toFixed(1)} mm of air`);
  }
}

test('the flank: hollow door, a line that climbs into a hip, full wheel arches, tucked in below', () => {
  const x = (z, y) => body.flank(z, y, 0, V()).x, waist = d.creases.find((c) => c.name === 'waist'), line = (z) => body.creases.find((c) => c.name === 'waist').at(z);
  assert.ok(waist && line(-1.3) - line(0) > 0.08, 'the line climbs to the rear wheel');
  assert.ok(x(-0.1, line(-0.1)) - x(-0.1, 0.52) > 0.02, 'door hollow below the line');
  for (const z of [d.axle, -d.axle]) assert.ok(x(z, 0.76) - x(0, 0.76) > 0.05, `the body is wider over the wheel at ${z}`);
  assert.ok(x(0, 0.6) - x(0, 0.2) > 0.02, 'rolls under to the sill');
  assert.ok(body.topAt(0.8, -1.36) - body.topAt(0.8, 0) > 0.05, 'the shoulder is higher over the rear wheel');
});

test('bonnet: the plateau stands over its sides, the foot of the windscreen lies on the plain crown', () => {
  for (const z of [1.7, 1.3, 1.0]) assert.ok(body.topAt(0.2, z) - body.topAt(0.62, z) > 0.035, `z ${z}`);
  const plain = new Body({ ...d, relief: undefined, creases: d.creases.filter((c) => c.name !== 'plateau') });
  for (const x of [0, 0.3, 0.6]) assert.ok(Math.abs(body.topAt(x, 0.6) - plain.topAt(x, 0.6)) < 0.004, `x ${x}`);
});

test('the tire fills the arch with 15 to 65 mm of air from hub height up', () => {
  const tire = CAR_SPECS[ID].wheelRadius, hub = tire + stanceOf(ID).drop;
  for (let a = 10; a <= 170; a += 10) {
    const t = a * Math.PI / 180, air = Math.hypot(d.arch * Math.cos(t), d.wheelY + d.arch * Math.sin(t) - hub) - tire;
    assert.ok(air >= 0.015 && air <= 0.065, `${a} degrees: ${(air * 1000).toFixed(1)} mm`);
  }
});

test('every small part is in its place and touches the car', () => inPlace(stock, [
  ['inner lamp bowl', 'trim', [0.597, 0.623, 2.246]], ['outer lamp bowl', 'trim', [0.737, 0.623, 2.206]], ['mesh frame', 'trim', [0, 0.629, 2.266], 1], ['blade in the intake', 'trim', [0, 0.316, 2.277], 1], ['duct ring', 'trim', [0.714, 0.314, 2.237]],
  ['chin spoiler', 'trim', [0, 0.209, 2.039], 1], ['sill', 'trim', [0.879, 0.233, 0]], ['blade on the boot', 'trim', [0, 0.978, -2.302], 1],
  ['scoop', 'paint', [0, 0.966, 1.293], 1], ['bonnet outlet', 'bonnetParts', [0.61, 0.893, 1.22]], ['washer jet', 'bonnetParts', [0.26, 0.967, 0.82]],
  ['side marker front', 'amber', [0.905, 0.475, 1.988]], ['side marker rear', 'tail', [0.93, 0.537, -2.071]], ['reflector', 'tail', [0.605, 0.435, -2.434]],
  ['light loop inside', 'tail', [0.457, 0.789, -2.397]], ['light loop outside', 'tail', [0.716, 0.789, -2.354]], ['reversing lamp', 'reverse', [0.263, 0.789, -2.408]],
  ['plate lamp', 'trim', [0.1, 0.627, -2.439]], ['fin inside', 'trim', [0.055, 0.247, -2.232]], ['fin middle', 'trim', [0.165, 0.247, -2.232]], ['fin outside', 'trim', [0.275, 0.247, -2.23]], ['exhaust', 'chrome', [0.578, 0.301, -2.316]],
  ['mirror shell', 'paint', [0.962, 1.05, 0.192]], ['mirror arm', 'trim', [0.811, 1.017, 0.135]], ['mirror plate', 'trim', [0.729, 1.025, 0.091]], ['mirror glass', 'mirrorGlass', [0.967, 1.05, 0.141]],
  ['door handle', 'paint', [0.921, 0.73, -0.447]], ['fuel cap, ring', 'chrome', [0.933, 0.852, -1.829], 1], ['fuel cap, lid', 'chrome', [0.945, 0.854, -1.83], 1], ['fuel cap, hinge', 'chrome', [0.939, 0.849, -1.877], 1],
  ['aerial', 'paint', [0, 1.338, -1.11], 1], ['wiper blade left', 'trim', [0.36, 0.973, 0.423], 1], ['wiper arm left', 'trim', [0.464, 0.967, 0.46], 1], ['wiper blade right', 'trim', [-0.174, 0.978, 0.466], 1], ['wiper arm right', 'trim', [-0.08, 0.976, 0.549], 1],
]));

/** What a ray from outside meets first: [name of the mesh, place], or [] for nothing. */
const caster = new THREE.Raycaster();
function meets(m, from, way, names) {
  const known = new Map(names.map((n) => [meshOf(m, n), n]));
  caster.set(V(...from), V(...way));
  const hit = caster.intersectObjects(outside(m).filter((o) => o.visible), false)[0];
  return hit ? [known.get(hit.object) ?? (hit.object.name || hit.object.material.color.getHexString()), hit.point] : [];
}
const FRONT = [4, [0, 0, -1]], REAR = [-4, [0, 0, 1]];
/** Every [what, view, x, y, mesh, z?] shows that mesh (within 4 mm of depth z), on both sides of the car. */
function shows(m, list) {
  for (const [what, [z0, way], x, y, mesh, z] of list) for (const side of x ? [1, -1] : [1]) {
    const [name, p] = meets(m, [x * side, y, z0], way, [mesh]);
    assert.ok(name === mesh && (z === undefined || Math.abs(p.z - z) < 0.004), `${what} at ${x * side} ${y}: ${name} ${p?.z.toFixed(3)} instead of ${mesh} ${z ?? ''}`);
  }
}

test('from the front and from behind every surface shows where it belongs', () => {
  shows(stock, [
    ['scoop mesh', FRONT, 0.1, 0.935, 'grille', 1.57], ['slot mesh', FRONT, 0.2, 0.63, 'grille', 2.254], ['slot mesh', FRONT, 0.45, 0.6, 'grille', 2.24], ['intake mesh', FRONT, 0.35, 0.3, 'grille'],
    ['panel over the lamps', FRONT, 0.69, 0.68, 'trim', 2.243], ['panel under the lamps', FRONT, 0.69, 0.57, 'trim', 2.232],
    ['band', REAR, 0.1, 0.8, 'gloss', -2.408], ['cover of the inner light loop', REAR, 0.457, 0.79, 'lens', -2.41], ['cover of the outer light loop', REAR, 0.716, 0.79, 'lens', -2.378],
    ['frame of the band, above', REAR, 0, 0.868, 'trim', -2.432], ['frame of the band, below', REAR, 0, 0.713, 'trim', -2.442],
    ['plate', REAR, 0, 0.56, 'plate', -2.432], ['end of the plate', REAR, 0.17, 0.56, 'plate', -2.432], ['beside the plate', REAR, 0.19, 0.56, 'underbody'],
    ['middle recess', REAR, 0, 0.29, 'underbody', -2.287], ['middle recess', REAR, 0.11, 0.29, 'underbody', -2.287],
    ['inside of the exhaust', REAR, 0.578, 0.301, 'underbody', -2.321], ['rim of the exhaust', REAR, 0.461, 0.301, 'chrome', -2.396], ['rim of the exhaust', REAR, 0.695, 0.301, 'chrome', -2.396],
    ['rim of the exhaust', REAR, 0.578, 0.334, 'chrome', -2.396], ['rim of the exhaust', REAR, 0.578, 0.268, 'chrome', -2.396], ['beside the exhaust', REAR, 0.715, 0.301, 'paint'], ['over the exhaust', REAR, 0.578, 0.345, 'paint'],
  ]);
});

test('from below: a tray closes the tail, nothing but the fins hangs under its edge', () => {
  for (const [x, z] of [[0, -2.2], [0.4, -2.2], [-0.4, -2.2], [0.7, -2.1], [-0.7, -2.1]]) {
    const [name, p] = meets(stock, [x, 0, z], [0, 1, 0], ['trim']);
    assert.ok(name === 'trim' && Math.abs(p.y - 0.204) < 0.002, `${x} ${z}: ${name} at ${p.y}`);
  }
  for (const x of [0.4, 0.6, 0.72, 0.79]) for (const y of [0.183, 0.195]) { const [, p] = meets(stock, [x, y, -4], [0, 0, 1], []); assert.ok(!p || p.z > -1.8, `${x} ${y}: something at ${p?.z}`); }
});

test('the race numbers lie in the middle of the door and of the bonnet', () => {
  for (const side of [1, -1]) for (const [z, y, mesh] of [[0.22, 0.42, 'sticker'], [0.22, 0.715, 'sticker'], [-0.18, 0.42, 'sticker'], [-0.18, 0.715, 'sticker'], [0.26, 0.6, 'paint'], [-0.22, 0.6, 'paint']]) {
    assert.equal(meets(stock, [3 * side, y, z], [-side, 0, 0], [mesh])[0], mesh, `side ${side} ${z} ${y}`);
  }
  for (const [x, z, mesh] of [[0.17, 2.08, 'sticker'], [-0.17, 2.08, 'sticker'], [0.17, 1.82, 'sticker'], [-0.17, 1.82, 'sticker'], [0.2, 1.95, 'paint'], [-0.2, 1.95, 'paint']]) assert.equal(meets(stock, [x, 3, z], [0, -1, 0], [mesh])[0], mesh, `bonnet ${x} ${z}`);
});

test('the bonnet has no hole: from above paint over the whole scoop, never the underbody', () => {
  for (const bonnet of BODY_PARTS.bonnet[ID]) {
    const m = bonnet === 'stock' ? stock : make({ bonnet });
    // Highest triangle over every point of a net 4 mm wide; the number on the bonnet is left out, as without a livery.
    const step = 0.004, x0 = -0.7013, z0 = 0.8013, N = 351, high = new Float32Array(N * N).fill(-1), what = Array(N * N);
    for (const o of outside(m)) {
      if (!o.visible || o === m.sticker) continue;
      const p = o.geometry.attributes.position.array, ix = o.geometry.index.array;
      for (let t = 0; t < ix.length; t += 3) {
        const [a, b, c] = [ix[t] * 3, ix[t + 1] * 3, ix[t + 2] * 3], [ax, az, bx, bz, cx, cz] = [p[a], p[a + 2], p[b], p[b + 2], p[c], p[c + 2]], area = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
        if (!(area > 1e-12) && !(o.material.side === THREE.DoubleSide && area < -1e-12)) continue; // seen from below
        const i1 = Math.min(N - 1, Math.floor((Math.max(ax, bx, cx) - x0) / step)), j1 = Math.min(N - 1, Math.floor((Math.max(az, bz, cz) - z0) / step));
        for (let i = Math.max(0, Math.ceil((Math.min(ax, bx, cx) - x0) / step)); i <= i1; i++) for (let j = Math.max(0, Math.ceil((Math.min(az, bz, cz) - z0) / step)); j <= j1; j++) {
          const x = x0 + i * step, z = z0 + j * step, u = ((z - az) * (cx - ax) - (x - ax) * (cz - az)) / area, v = ((bz - az) * (x - ax) - (bx - ax) * (z - az)) / area;
          if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue;
          const y = p[a + 1] + (p[b + 1] - p[a + 1]) * u + (p[c + 1] - p[a + 1]) * v;
          if (y > high[i * N + j]) { high[i * N + j] = y; what[i * N + j] = o; }
        }
      }
    }
    const paint = meshOf(m, 'paint');
    what.forEach((o, k) => {
      const x = x0 + Math.floor(k / N) * step, z = z0 + (k % N) * step;
      assert.notEqual(o.name, 'underbody', `${bonnet}: hole at ${x.toFixed(3)} ${z.toFixed(3)}`);
      if (bonnet === 'stock' && Math.abs(x) < 0.23 && z > 0.94 && z < 1.76) assert.ok(o === paint, `black at ${x.toFixed(3)} ${z.toFixed(3)}`);
    });
  }
  // In front of the mouth the bonnet dips, and in the mouth nothing stands before the mesh.
  assert.ok(body.topAt(0, 1.65) - meets(stock, [0, 3, 1.65], [0, -1, 0], [])[1].y > 0.012, 'the floor sinks to the mouth');
  for (let x = -0.196; x <= 0.196; x += 0.004) {
    const z = 1.62 - 0.035 * (x / 0.215) ** 2 - 0.042;
    assert.equal(meets(stock, [x, body.topAt(x, z) - 0.0012, z + 0.04], [0, 0, -1], ['grille'])[0], 'grille', `mouth at ${x.toFixed(3)}`);
  }
});

test('the paint map: black tail, sill and chin edges in black, lips of the wheel openings too', () => {
  fills.length = 0;
  paintTexture(body, ID, '#c2181b', false);
  /** Colour of a place on the flank: the last full fill over it (shades are see-through). */
  const colour = (s, y) => {
    const X = s / L * ATLAS.w, Y = (ATLAS.yMax - y) / (ATLAS.yMax - ATLAS.yMin) * ATLAS.split;
    return fills.findLast((f) => /^#/.test(f.style) && f.pts.reduce((c, [x1, y1], i) => { const [x0, y0] = f.pts.at(i - 1); return y0 > Y !== y1 > Y && X < x0 + (x1 - x0) * (Y - y0) / (y1 - y0) ? !c : c; }, false))?.style;
  };
  const at = (z) => body.outline.sAtZ(z), black = '#0d0e10', red = '#c2181b', rF = d.axle + d.arch + 0.004, rR = d.axle - d.arch - 0.004;
  for (const [s, y, want] of [[L - 0.01, 0.38, black], [L - 0.01, 0.42, red], [L - 0.6, 0.3, black], [at(-2), 0.37, black], [at(-2), 0.41, red], [at(-1.8), 0.3, black], [at(0), 0.27, black], [at(0), 0.3, red], [0.1, 0.22, black], [0.1, 0.25, red],
    [at(rF), 0.256, black], [at(rF), 0.27, red], [at(rR), 0.29, black], [at(rR), 0.302, red], [at(-rR), 0.29, black], [at(-rR), 0.302, red]]) assert.equal(colour(s, y), want, `s ${s.toFixed(2)} y ${y}`);
});

test('the gaps stand where doors, bumpers and lids end', () => {
  const lines = gapLines(body, ID);
  /** Places where the gaps of one side cross height (or distance) v. */
  const cross = (on, v, k) => lines.filter((g) => g.on === on).flatMap(({ pts }) => pts.flatMap((b, i) => { const a = pts[i - 1]; return a && a[1 - k] > v !== b[1 - k] > v ? [a[k] + (b[k] - a[k]) * (v - a[1 - k]) / (b[1 - k] - a[1 - k])] : []; })).sort((a, b) => a - b);
  const same = (got, want, what) => assert.ok(got.length === want.length && got.every((v, i) => Math.abs(v - want[i]) < 0.012), `${what}: ${got.map((v) => v.toFixed(3))}`);
  same(cross('flank', 0.7, 0), [0.965, body.outline.sAtZ(0.505), body.outline.sAtZ(-0.68), L - 0.985], 'at 0.7 m');
  same(cross('flank', 0.4, 0), [body.outline.sAtZ(0.49), body.outline.sAtZ(-0.57)], 'at 0.4 m');
  same(cross('flank', 0.92, 0), [body.outline.sAtZ(0.49), body.outline.sAtZ(-0.7), L - 0.985, L - 0.79], 'at 0.92 m');
  same(cross('top', 0.4, 0), [2.288], 'on top');
});

test('the parts of the garage are in their place too', () => {
  const deep = make({ front: 'deep', bonnet: 'vented', exhaust: 'quad', wing: 'race' }), flat = make({ front: 'splitter', bonnet: 'smooth', exhaust: 'center', wing: 'clean' });
  inPlace(deep, [
    ['deep chin spoiler', 'trim', [0, 0.196, 2.042], 1], ['fence at its end', 'trim', [0.977, 0.22, 1.951]], ['bonnet outlet', 'bonnetParts', [0.597, 0.889, 1.29]], ['front vane', 'trim', [0.597, 0.887, 1.419]], ['rear vane', 'trim', [0.597, 0.903, 1.139]],
    ['exhaust inside', 'chrome', [0.518, 0.301, -2.307]], ['exhaust outside', 'chrome', [0.642, 0.301, -2.295]], ['wing', 'gloss', [0, 1.325, -2.357], 1], ['wing post', 'trim', [0.4, 1.217, -2.272]], ['end plate', 'gloss', [0.846, 1.31, -2.37]],
  ]);
  inPlace(flat, [
    ['splitter', 'trim', [0, 0.156, 2.139], 1], ['lip over it', 'trim', [0, 0.199, 2.13], 1], ['rod', 'chrome', [0.444, 0.305, 2.355]], ['lower canard', 'gloss', [0.899, 0.345, 1.987]], ['upper canard', 'gloss', [0.911, 0.435, 1.965]],
    ['exhaust', 'chrome', [0.066, 0.301, -2.327]], ['fin inside', 'trim', [0.215, 0.247, -2.231]], ['fin outside', 'trim', [0.305, 0.247, -2.229]],
  ]);
  // What the other choice brings must be gone: scoop, blade, chin spoiler, outlets.
  const gone = (m, name, at) => assert.ok(nearest(solids(m, name), V(...at)).center.distanceTo(V(...at)) > 0.03, `${name} at ${at} is still there`);
  for (const m of [deep, flat]) { gone(m, 'paint', [0, 0.966, 1.293]); gone(m, 'trim', [0, 0.978, -2.302]); gone(m, 'chrome', [0.578, 0.301, -2.316]); }
  assert.ok(!meshOf(flat, 'bonnetParts') || solids(flat, 'bonnetParts').every((p) => p.center.z < 0.9), 'no outlets in the smooth bonnet');
});

test('the scoop stays low: the driver looks over it', () => {
  const scoop = nearest(solids(stock, 'paint'), V(0, 0.966, 1.293)), high = Math.max(...scoop.points.map((v) => v.y - body.topAt(v.x, v.z)));
  assert.ok(high > 0.03 && high < 0.05, `${high}`);
  assert.ok(scoop.box.max.y < stock.seat.eye.y - 0.08, `${scoop.box.max.y} against the eye at ${stock.seat.eye.y}`);
});

test('chin spoiler: tucked in at the middle, further out and lower at the corners; every front keeps 12 cm to the road', () => {
  const low = (m, x0, x1) => solids(m, 'trim').flatMap((p) => p.points).filter((v) => v.z > 1.7 && Math.abs(v.x) >= x0 && Math.abs(v.x) < x1).reduce((a, v) => (v.y < a.y ? v : a));
  assert.ok(low(stock, 0, 0.3).y - low(stock, 0.75, 1.1).y > 0.01);
  assert.ok(low(stock, 0, 1.2).y - low(make({ front: 'deep' }), 0, 1.2).y > 0.02, 'the deep one is deeper');
  for (const front of BODY_PARTS.front[ID]) assert.ok(low(make({ front }), 0, 1.2).y > 0.12, front);
});

test('the blade on the boot stands up in the middle and sinks into the corners', () => {
  const blade = nearest(solids(stock, 'trim'), V(0, 0.978, -2.302)), edge = (x) => body.topAt(Math.min(Math.abs(x), 0.8), -2.3);
  const high = (from, to) => Math.max(...blade.points.filter((v) => Math.abs(v.x) >= from && Math.abs(v.x) < to).map((v) => v.y - edge(v.x)));
  assert.ok(high(0, 0.2) > 0.01 && high(0.5, 0.75) > high(0, 0.2), `${high(0, 0.2)} ${high(0.5, 0.75)}`);
  for (const v of blade.points) if (Math.abs(v.x) > 0.853) assert.ok(v.y - 0.96 < 0.02, `end at ${v.toArray()}`);
  const ends = blade.points.filter((v) => Math.abs(v.x) > 0.8), far = Math.max(...ends.map((v) => v.z));
  for (const v of ends) if (v.z > far - 0.012) assert.ok(v.y < body.topAt(v.x, v.z), `the end stands ${((v.y - body.topAt(v.x, v.z)) * 1000).toFixed(1)} mm over the skin`);
});

test('no strip of body colour in the cabin: the skin is cut away up to its highest place, inside the glasshouse', () => {
  const { cutaway, open, cabin } = stock.seat, p = V();
  for (const box of [cutaway, open]) for (let z = box.z0; z < 0; z += 0.05) for (const x of [0, 0.3, 0.6]) assert.ok(body.topAt(x, z) < box.y1, `skin at ${x} ${z.toFixed(2)} is higher than ${box.y1}`);
  for (let i = cabin.sideColumn; cabin.point(i, 0, p).z > cutaway.z0; i += 4) assert.ok(p.x - cutaway.x < 0.012, `${p.x - cutaway.x} m of skin inside the sill at ${p.z}`);
  for (let i = Math.ceil(cabin.pillarA[1]) + 6; i < cabin.sideColumn; i += 4) for (let t = 0; t < 0.4; t += 0.01) if (cabin.point(i, t, p).y < open.y1) assert.ok(p.x > open.x, `the box cuts the glasshouse at ${p.toArray()}`);
});

test('head and tail lamps lie deep behind the front edge of the skin', () => {
  const p = V(), n = V(), band = d.cuts.find((c) => c.name === 'band'), slot = d.cuts.find((c) => c.name === 'slot');
  for (const [name, material, cut, deep] of [['head', stock.head, slot, 0.03], ['tail', stock.tail, band, 0.01]]) {
    const [y0, y1] = [Math.min(...cut.pts.map((q) => q[1])), Math.max(...cut.pts.map((q) => q[1]))], from = cut.rear ? L - 1 : 0;
    let most = -1, count = 0;
    for (const v of lamps(stock, material)) {
      if (v.x < 0.2 || v.y < y0 || v.y > y1 || (cut === slot && v.z < 0)) continue; // the other side, plate lamps, reflectors
      let best = 1, out = 0;
      for (let s = from; s <= from + 1; s += 0.004) {
        body.wall(s, v.y, 0, p);
        const far = Math.hypot(v.x - p.x, v.z - p.z);
        if (far < best) { best = far; body.wallNormal(s, v.y, n); out = (v.x - p.x) * n.x + (v.z - p.z) * n.z; }
      }
      most = Math.max(most, out); count++;
    }
    assert.ok(count > 100, `${name}: ${count} points`);
    assert.ok(most < -deep, `${name}: ${(most * 1000).toFixed(1)} mm`);
  }
});

test('light loops: both a side stand upright and side by side, as high as each other', () => {
  const edge = (p, up, x) => { const y = up ? p.box.max.y - 0.03 : p.box.min.y + 0.03; return Math[x](...p.points.filter((v) => Math.abs(v.y - y) < 0.012).map((v) => v.x)); };
  const tubes = solids(stock, 'tail').filter((p) => p.box.max.y - p.box.min.y > 0.1), [a, b] = [0.457, 0.716].map((x) => nearest(tubes, V(x, 0.789, -2.38)));
  for (const p of [a, b]) for (const x of ['min', 'max']) assert.ok(Math.abs(edge(p, true, x) - edge(p, false, x)) < 0.02, `${x} edge from ${edge(p, false, x)} to ${edge(p, true, x)}`);
  assert.ok(b.box.min.x - a.box.max.x > 0.01 && b.box.min.x - a.box.max.x < 0.03);
  assert.ok(Math.abs(a.box.max.y - b.box.max.y) < 0.004 && Math.abs(a.box.min.y - b.box.min.y) < 0.004);
});

test('the beam starts at the lamps', () => {
  const [x, y, z] = LAMPS[ID], box = new THREE.Box3().setFromPoints(lamps(stock, stock.head).filter((v) => v.x > 0.3 && v.z > 0)), c = box.getCenter(V());
  assert.ok(Math.abs(x - c.x) < 0.03 && Math.abs(y - c.y) < 0.02 && z - box.max.z > 0 && z - box.max.z < 0.1, `${LAMPS[ID]} for lamps around ${c.toArray()}, front ${box.max.z}`);
});

test('both sides carry the same lamps; the left mirror glass comes first, each with the whole picture', () => {
  for (const material of [stock.head, stock.tail, stock.reverse]) {
    const key = (v, side) => [v.x * side, v.y, v.z].map((c) => (Math.round(c * 1e4) || 0)).join(), list = lamps(stock, material);
    const left = new Set(list.map((v) => key(v, 1))), missing = list.filter((v) => !left.has(key(v, -1)));
    assert.equal(missing.length, 0);
  }
  const g = meshOf(stock, 'mirrorGlass').geometry, glass = points(g), uv = g.attributes.uv, half = glass.length / 2;
  assert.ok(glass.every((v, i) => v.x > 0 === i < half), 'js/car/mirrors.js gives the first glass the picture of the left side');
  for (const from of [0, half]) {
    const own = glass.slice(from, from + half).map((v, i) => ({ v, u: uv.getX(from + i), w: uv.getY(from + i) })).sort((a, b) => b.v.x - a.v.x);
    assert.ok(own[0].u < 0.01 && own[half - 1].u > 0.99, 'from left to right as the driver sees it');
    own.sort((a, b) => a.v.y - b.v.y);
    assert.ok(own[0].w < 0.01 && own[half - 1].w > 0.99, 'upright');
  }
});

test('exhaust tips: in the openings of the lower piece, open to the rear, as many as the garage says', () => {
  const inside = (cut, v) => { const s = cut.pts.map((q) => q[0]), y = cut.pts.map((q) => q[1]); return Math.abs(v.x) < Math.max(...s) && Math.abs(v.x) >= Math.min(...s) && v.y > Math.min(...y) && v.y < Math.max(...y); };
  for (const [exhaust, n, name] of [['stock', 2, 'outlet'], ['quad', 4, 'outlet'], ['center', 2, 'valance']]) {
    const { tips } = make({ exhaust }), cut = d.cuts.find((c) => c.name === name);
    assert.equal(tips.length, n, exhaust);
    assert.equal(tips.filter((t) => t.x > 0).length, n / 2, `${exhaust}: both sides`);
    for (const t of tips) assert.ok(inside(cut, t) && t.z < -2.3 && t.z > -2.47, `${exhaust}: ${t.toArray()}`);
  }
});

test('a carbon bonnet takes the lip of its scoop along', () => {
  for (const [bonnet, lip] of [['stock', true], ['smooth', false]]) {
    const m = make({ bonnet });
    assert.equal(m.carbon.visible, false, bonnet);
    m.setParts({ ...defaultBuild(ID), bonnet, carbonBonnet: true });
    assert.equal(m.carbon.visible, lip, bonnet);
  }
});

test('every garage part builds with finite numbers inside the triangle budget', () => {
  const count = (m) => outside(m).reduce((n, o) => n + o.geometry.index.count / 3, 0), most = count(stock);
  const looks = [{}, { carbonWing: true, carbonFront: true, carbonBonnet: true }];
  for (const slot of ['wing', 'front', 'bonnet', 'exhaust']) for (const part of BODY_PARTS[slot][ID].slice(1)) looks.push({ [slot]: part });
  for (const look of looks) {
    const m = make(look), name = JSON.stringify(look);
    for (const g of geometries(m)) for (const at of ['position', 'normal', 'uv']) {
      if (g.attributes[at]) assert.ok(g.attributes[at].array.every(Number.isFinite), `${name}: ${at}`);
    }
    assert.ok(count(m) < most + 3000, `${name}: ${count(m)} triangles, stock ${most}`);
  }
  assert.ok(most < 135000, `${most} triangles outside`);
});

test('the gaps of the flank go on over the belt fold where they reach it', () => {
  const lines = gapLines(body, ID), p = V(), flat = (x, z) => V(x, 0, z);
  let count = 0;
  for (const { pts } of lines.filter((g) => g.on === 'flank')) for (let i = 1; i < pts.length; i++) {
    const [a, b] = [pts[i - 1], pts[i]], y = body.shoulder(a[0]), t = (y - a[1]) / (b[1] - a[1]);
    if (!(t >= 0 && t <= 1)) continue;
    body.round(a[0] + (b[0] - a[0]) * t, Math.PI / 2, p);
    let near = 1;
    for (const { pts: q } of lines.filter((g) => g.on === 'top' && !g.bonnet)) for (let j = 1; j < q.length; j++) {
      near = Math.min(near, new THREE.Line3(flat(q[j - 1][1], q[j - 1][0]), flat(q[j][1], q[j][0])).closestPointToPoint(flat(p.x, p.z), true, V()).distanceTo(flat(p.x, p.z)));
    }
    assert.ok(near < 0.001, `s ${a[0].toFixed(2)}: ${(near * 1000).toFixed(1)} mm beside it`);
    count++;
  }
  assert.equal(count, 5, 'door front, door rear, two bumpers, boot');
});
