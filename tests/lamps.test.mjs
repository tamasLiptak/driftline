// Openings in the body skin (DESIGNS[id].cuts) and the lamps that sit in them. Geometry only, no canvas.
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

const VENDOR = new URL('../vendor/', import.meta.url);
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'three') return { url: new URL('three.module.js', VENDOR).href, shortCircuit: true };
    return next(specifier, context);
  },
});
const THREE = await import('three');
const { Body, Bucket } = await import('../js/car/shell.js');
const { openTop } = await import('../js/car/bodyParts.js');
const { DESIGNS } = await import('../js/car/designs.js');

const CUT_CARS = Object.keys(DESIGNS).filter((id) => DESIGNS[id].cuts?.length);

/** Edges used by one triangle only, as [[x, y, z], [x, y, z]], over all parts of the left half. */
function openEdges(parts) {
  const key = (p, i) => [p.getX(i), p.getY(i), p.getZ(i)].map((v) => v.toFixed(5)).join(' '), seen = new Map();
  for (const g of parts) {
    const p = g.attributes.position, ix = g.index;
    for (let t = 0; t < ix.count; t += 3) {
      const k = [0, 1, 2].map((e) => key(p, ix.getX(t + e)));
      if (new Set(k).size < 3) continue; // no area
      for (let e = 0; e < 3; e++) { const id = [k[e], k[(e + 1) % 3]].sort().join('|'); seen.set(id, (seen.get(id) ?? 0) + 1); }
    }
  }
  return [...seen].filter(([, n]) => n === 1).map(([id]) => id.split('|').map((v) => v.split(' ').map(Number)));
}

test('the Raijin has its lamps, air intakes, number plate and diffuser in real openings', () => {
  assert.ok(CUT_CARS.includes('raijinGt'));
  assert.deepEqual(DESIGNS.raijinGt.cuts.map((c) => c.name), 
    ['head', 'grille', 'mouth', 'sideIntake', 'duct', 'tailOuter', 'tailInner', 'plate', 'valance', 'outlet', 'handle']);
});

/** Connected lines that open edges form, and the most edges that meet in one point: 2 on a clean edge, more where a crack begins. */
function outlines(edges) {
  const up = new Map(), count = new Map(), top = (k) => { while (up.has(k)) k = up.get(k); return k; };
  for (const e of edges) {
    const [a, b] = e.map((p) => p.join());
    for (const k of [a, b]) count.set(k, (count.get(k) ?? 0) + 1);
    if (top(a) !== top(b)) up.set(top(a), top(b));
  }
  return { lines: new Set([...count.keys()].map(top)).size, meet: Math.max(...count.values()) };
}

test('the skin around each opening has no crack: the only new open edges are the opening itself', () => {
  for (const id of CUT_CARS) {
    const body = new Body(DESIGNS[id]), plain = new Body({ ...DESIGNS[id], cuts: [] });
    // The left half is open along the centre line anyway, where the mirrored half continues it.
    const edges = (b) => openEdges(b.skin()).filter((e) => !e.every((p) => Math.abs(p[0]) < 1e-4)), got = edges(body), was = edges(plain);
    // Every opening adds one line of its own; a crack would be one more, or hang on an old one.
    assert.equal(outlines(got).lines - outlines(was).lines, body.cuts.length, `${id}: open lines`);
    assert.equal(outlines(got).meet, 2, `${id}: open edges branch`);
    // An opening across the centre line is an open line from one end of the centre line to the other.
    const rims = body.cuts.reduce((n, loop) => n + loop.length - (loop.centre ? 1 : 0), 0);
    // Each extra column splits one edge of the sill, but not where a wheel opening is cut out of the sill: so the edges down there are
    // counted for themselves.
    const above = (list) => list.filter((e) => !e.every((p) => Math.abs(p[1] - body.d.sill) < 1e-4)).length, extra = body.columns().length - plain.columns().length;
    if (body.shaped) assert.equal(above(got) - above(was), rims, `${id}: open edges above the sill`);
    else assert.equal(got.length - was.length, rims + extra, `${id}: open edges`);
  }
});

test('the skin leaves the inside of every opening free and faces outwards around it', () => {
  for (const id of CUT_CARS) {
    const body = new Body(DESIGNS[id]), parts = body.skin(), L = body.outline.length;
    for (const loop of body.cuts) {
      const c = [0, 1].map((k) => (Math.min(...loop.map((p) => p[k])) + Math.max(...loop.map((p) => p[k]))) / 2);
      const near = Math.min(...parts.slice(0, 1).map((g) => {
        let best = 1; const uv = g.attributes.uv, ix = g.index;
        for (let t = 0; t < ix.count; t++) { const i = ix.getX(t), [u, v] = body.uvWall(...c); best = Math.min(best, Math.hypot((uv.getX(i) - u) * L, uv.getY(i) - v)); }
        return best;
      }));
      const [, low] = body.uvWall(0, Math.min(...loop.map((p) => p[1]))), [, high] = body.uvWall(0, c[1]);
      const wide = (Math.max(...loop.map((p) => p[0])) - Math.min(...loop.map((p) => p[0]))) / 2; // an upright slit is narrower than high, a slanted one narrower still
      assert.ok(near > Math.min(0.7 * (high - low), loop.centre ? 1 : 0.35 * wide), `${id}: skin at the middle of an opening`);
    }
    for (const g of parts.slice(2)) {
      const p = g.attributes.position, n = g.attributes.normal, ix = g.index, at = (i) => [p.getX(i), p.getY(i), p.getZ(i)];
      for (let t = 0; t < ix.count; t += 3) {
        const [a, b, c] = [0, 1, 2].map((e) => at(ix.getX(t + e))), u = b.map((v, k) => v - a[k]), w = c.map((v, k) => v - a[k]);
        const f = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], i = ix.getX(t);
        assert.ok(f[0] * n.getX(i) + f[1] * n.getY(i) + f[2] * n.getZ(i) > -1e-7, `${id}: inverted triangle in a rim`);
      }
    }
  }
});

test('an opening across the centre line starts and ends on it', () => {
  const across = new Body(DESIGNS.raijinGt).cuts.filter((loop) => loop.centre);
  assert.deepEqual(across.map((loop) => loop.name), ['grille', 'mouth', 'plate', 'valance']);
  const body = new Body(DESIGNS.raijinGt), L = body.outline.length;
  for (const loop of across) for (const [s] of [loop[0], loop[loop.length - 1]]) assert.ok(Math.min(Math.abs(s), Math.abs(s - L)) < 1e-6, `${loop.name} ends at s = ${s}`);
});

test('an opening that reaches into the shoulder is refused with a clear message', () => {
  const d = { ...DESIGNS.raijinGt, cuts: [{ rear: true, c: [0.6, 0.9], r: 0.08 }] };
  assert.throws(() => new Body(d).skin(), /reaches into the shoulder/);
});

// ---- the light of the headlamps (js/car/beam.js)
const { lampColor, beamPattern, beamTexture, createBeam, BEAM } = await import('../js/car/beam.js');
const { castPart } = await import('../js/world/sunShadow.js'); // both patch the same shader chunk

test('lamp colour per car: warm halogen, neutral, clear white, all equally bright; an unknown car gets a lamp too', () => {
  const lum = (c) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b, warm = (c) => c.r / c.b;
  const [kaido, brawler, raijin] = ['kaido86', 'brawlerV8', 'raijinGt'].map(lampColor);
  assert.ok(warm(kaido) > warm(brawler) && warm(brawler) > warm(raijin) && warm(raijin) >= 1);
  for (const c of [kaido, brawler, raijin, lampColor('nothing')]) assert.ok(Math.abs(lum(c) - 1) < 1e-6);
});

test('low beam: brightest just below the horizon, a clear edge above it that rises to the outside, a dim foreground', () => {
  const top = (h) => { let v = 6; while (v > -6 && beamPattern(h, v) < 0.12) v -= 0.05; return v; };
  assert.ok(beamPattern(4, -1.5) > 0.6 && beamPattern(-4, -1.5) > 0.6, 'two hot spots');
  assert.ok(beamPattern(4, 1.5) < 0.1 * beamPattern(4, -1.5), 'dark above the edge');
  assert.ok(top(12) > top(0) + 1, `edge rises to the outside: ${top(0)} to ${top(12)}`);
  assert.ok(beamPattern(4, -12) < 0.3 * beamPattern(4, -1.5), 'foreground dimmer');
  assert.ok(beamPattern(35, -4) > 0.005 && beamPattern(0, 10) > 0.005, 'weak light to the sides and above');
  for (let h = -60; h <= 60; h += 3) for (let v = -40; v <= 40; v += 2) { const b = beamPattern(h, v); assert.ok(b >= 0 && b <= 1, `${h} ${v}: ${b}`); }
});

test('the beam picture is black along its rim, so the light has no hard end', () => {
  const { data, width: w, height: h } = beamTexture().image;
  for (let i = 0; i < w; i++) assert.ok(data[i * 4] === 0 && data[((h - 1) * w + i) * 4] === 0);
  for (let j = 0; j < h; j++) assert.ok(data[j * w * 4] === 0 && data[(j * w + w - 1) * 4] === 0);
  assert.equal(beamTexture(), beamTexture());
});

test('one spot light: its frame covers the picture, the shadow map only works while the lamps are on', () => {
  const b = createBeam('raijinGt'), l = b.light;
  assert.ok(l.isSpotLight && l.map && l.intensity === 0 && !l.castShadow);
  b.setOn(true);
  assert.ok(l.intensity > 0 && !l.castShadow);
  b.setShadow(1024);
  assert.ok(l.castShadow && l.shadow.mapSize.x === 1024 && l.shadow.autoUpdate);
  l.updateMatrixWorld(); l.target.updateMatrixWorld();
  l.shadow.updateMatrices(l);
  assert.equal(l.shadow.camera.far, BEAM.reach);
  const p = new THREE.Vector3(Math.tan(BEAM.wide * Math.PI / 180) * 10, 0, 10).applyMatrix4(l.shadow.matrix);
  assert.ok(Math.min(p.x, 1 - p.x) >= -1e-3 && Math.min(p.x, 1 - p.x) < 0.01, `picture edge at ${p.x}`);
  b.setOn(false);
  assert.ok(l.castShadow && !l.shadow.autoUpdate && l.intensity === 0);
  b.setShadow(0);
  assert.ok(!l.castShadow);
  b.dispose();
});

test('a wall right in front of the lamps stays below glare: the light stops growing close to the lamp', () => {
  const E = (d) => BEAM.candela / (d * d + BEAM.near * BEAM.near);
  assert.ok(E(0.3) < 1.1 * E(2), 'no blow-up closer than 2 m');
  assert.ok(0.3 / Math.PI * E(0.3) < 3, `light from a grey wall at 0.3 m: ${0.3 / Math.PI * E(0.3)}`);
  assert.match(THREE.ShaderChunk.lights_fragment_begin, /beamWay \/ \( beamWay \+/);
  assert.match(THREE.ShaderChunk.lights_fragment_begin, /directSpecular = beamGlint \+/, 'the mirror image on a wet road is limited');
});

test('which moving shadow a mesh is drawn into: headlights only, all but headlights, both', () => {
  const g = new THREE.BoxGeometry(), beam = createBeam('raijinGt').light.shadow.camera, sun = new THREE.OrthographicCamera();
  const lamp = new THREE.SpotLight().shadow.camera; // any other spot light, like the key light of the garage
  assert.ok(beam.isPerspectiveCamera && lamp.isPerspectiveCamera, 'the kind of camera does not tell them apart');
  const drawn = (o, cam) => {
    const m = castPart(new THREE.Mesh(g), o);
    m.onBeforeShadow(null, m, null, cam, g);
    const n = g.drawRange.count;
    m.onAfterShadow(null, m, null, cam, g);
    assert.equal(g.drawRange.count, Infinity, 'whole again after the shadow');
    return n;
  };
  assert.deepEqual([beam, sun, lamp].map((c) => drawn({ sun: false }, c)), [Infinity, 0, 0], 'other cars and trees in the headlights');
  assert.deepEqual([beam, sun, lamp].map((c) => drawn({ beam: false }, c)), [0, Infinity, Infinity], 'the own car: no shadow in its own headlights');
  assert.deepEqual([beam, sun, lamp].map((c) => drawn({ count: 12 }, c)), [12, 12, 12]);
});

test('the tail of the Raijin from top to bottom: lip, panel of the lamps set in, shelf, step, upright face, tuck', () => {
  const body = new Body(DESIGNS.raijinGt), p = new THREE.Vector3();
  /** How far the skin stands to the rear at the height y, mm, beside the middle. */
  const out = (y) => -1000 * body.wall(body.outline.length - 0.3, y, 0, p).z;
  assert.ok(out(0.95) - out(0.91) > 12, 'the boot ends in a lip over the lamps');
  assert.ok(out(0.702) - out(0.76) > 8, 'the lower edge of the boot stands out');
  assert.ok(out(0.65) - out(0.68) > 35, 'the bumper has a shelf under the lamps');
  assert.ok(out(0.596) - out(0.57) > 8, 'a step across the bumper');
  assert.ok(out(0.35) - out(0.21) > 70, 'the lower part tucks in');
});

test('openTop: a hole on both sides, exactly inside its outline, and the rest of the skin stays as it was', () => {
  const b = new Bucket(), g = new THREE.PlaneGeometry(2, 2, 7, 5).rotateX(-Math.PI / 2), ring = [[0.4, 0.1], [0.6, 0.12], [0.62, 0.4], [0.38, 0.42]];
  b.add(g);
  const area = () => { let s = 0; for (let t = 0; t < b.i.length; t += 3) { const [x, z] = [0, 2].map((c) => [0, 1, 2].map((k) => b.p[b.i[t + k] * 3 + c])), a = (z[1] - z[0]) * (x[2] - x[0]) - (x[1] - x[0]) * (z[2] - z[0]); assert.ok(a > -1e-9, 'faces still look up'); s += a / 2; } return s; };
  const hole = Math.abs(ring.reduce((s, [x, z], i) => { const [u, v] = ring[(i + 1) % 4]; return s + x * v - u * z; }, 0) / 2);
  assert.ok(Math.abs(area() - 4) < 1e-6);
  openTop(b, ring);
  assert.ok(Math.abs(area() - (4 - 2 * hole)) < 1e-6);
});
