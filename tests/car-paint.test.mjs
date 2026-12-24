// Car paint (js/car/carPaint.js, js/car/paint.js): the distance map of the panel gaps, one program for every finish, dirt,
// carbon, and what the paint map draws without a livery. No GPU here: shaders are read as text, the map as numbers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './helpers/three.mjs';

/** Canvas stand-in that remembers what was filled: [style, x, y, w, h]. */
function recorder(fills) {
  const state = { fillStyle: '' };
  const ctx = new Proxy(function () {}, {
    get: (t, k) => (k === 'fillRect' ? (...a) => { fills.push([state.fillStyle, ...a]); }
      : k === 'measureText' ? () => ({ width: 10 }) : k === Symbol.toPrimitive ? () => 0 : ctx),
    set: (t, k, v) => { state[k] = v; return true; },
    apply: () => ctx,
  });
  return ctx;
}
let fills = [];
globalThis.document = { createElement: () => ({ width: 0, height: 0, style: {}, getContext: () => recorder(fills) }) };

const THREE = await import('three');
const { ATLAS, Body } = await import('../js/car/shell.js');
const { DESIGNS } = await import('../js/car/designs.js');
const { GAP_RANGE, gapField, gapLines, paintTexture } = await import('../js/car/paint.js');
const { applyDirt, createCarPaint, createCarbon, dirtUniforms, flakeOf } = await import('../js/car/carPaint.js');
const { buildModel } = await import('../js/car/model.js');
const { mirrorSurroundings } = await import('../js/car/carCube.js');
const { CAR_SPECS } = await import('../js/physics/specs.js');
const { FINISHES, defaultBuild } = await import('../js/car/build.js');

const IDS = Object.keys(DESIGNS);
/** Value of the gap map at a UV as the graphics card reads it: { d: signed mm, bonnet: 0..1, near: mm without a sign }. */
function read(tex, [u, v]) {
  const { data, width: w, height: h } = tex.image, x = u * w - 0.5, y = v * h - 0.5, x0 = Math.floor(x), y0 = Math.floor(y), at = [0, 0, 0];
  for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
    const k = (i ? x - x0 : 1 - x + x0) * (j ? y - y0 : 1 - y + y0), p = (Math.min(h - 1, Math.max(0, y0 + j)) * w + Math.min(w - 1, Math.max(0, x0 + i))) * 4;
    for (let c = 0; c < 3; c++) at[c] += data[p + c] * k;
  }
  return { d: (at[0] - 128) * GAP_RANGE / 127, bonnet: at[1] / 255, near: (1 - at[2] / 255) * GAP_RANGE };
}
/** Distance of point p from the segment a-b. */
const nearer = (p, a, b) => { const x = b[0] - a[0], y = b[1] - a[1], t = Math.min(1, Math.max(0, ((p[0] - a[0]) * x + (p[1] - a[1]) * y) / (x * x + y * y || 1))); return Math.hypot(p[0] - a[0] - x * t, p[1] - a[1] - y * t); };
const uvOf = (body, line, [a, b]) => (line.on === 'top' ? body.uvTop(b, a) : body.uvWall(a, b));
/** The shader as three.js would compile it, without a graphics card. */
function shaderOf(m) {
  const s = { uniforms: {}, vertexShader: THREE.ShaderLib.physical.vertexShader, fragmentShader: THREE.ShaderLib.physical.fragmentShader };
  m.onBeforeCompile(s, null);
  return s;
}

test('gap map: 0 on every gap line, growing evenly to both sides, for every car', () => {
  for (const id of IDS) {
    const body = new Body(DESIGNS[id]), tex = gapField(body, id), lines = gapLines(body, id);
    assert.ok(lines.length >= 6, id);
    for (const line of lines) {
      // The middle of the longest piece: far from corners and from the ends.
      let best = 0, k = 0;
      for (let i = 1; i < line.pts.length; i++) { const l = Math.hypot(line.pts[i][0] - line.pts[i - 1][0], line.pts[i][1] - line.pts[i - 1][1]); if (l > best) { best = l; k = i; } }
      const [a, b] = [line.pts[k - 1], line.pts[k]], m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], n = [-(b[1] - a[1]) / best, (b[0] - a[0]) / best];
      const at = (mm) => read(tex, uvOf(body, line, [m[0] + n[0] * mm / 1000, m[1] + n[1] * mm / 1000]));
      assert.ok(Math.abs(at(0).d) < 0.5, `${id}: ${at(0).d} mm on the line`);
      const crossed = lines.some((o) => o !== line && o.on === line.on && o.pts.some(([x, y], i) => i && nearer(m, o.pts[i - 1], [x, y]) < 0.03));
      if (crossed) continue;
      for (const side of [1, -1]) {
        assert.ok(Math.abs(Math.abs(at(6 * side).d) - 6) < 0.8, `${id}: 6 mm beside the line reads ${at(6 * side).d}`);
        assert.ok(Math.abs(Math.abs(at(12 * side).d) - 12) < 0.8, `${id}: 12 mm beside the line reads ${at(12 * side).d}`);
      }
      assert.ok(at(6).d * at(-6).d < 0, 'the two sides have opposite signs, so the middle stays sharp between two texels');
    }
  }
});

test('gap map: the bonnet is 1 inside its loop and 0 outside', () => {
  const inside = { kaido86: [[1.4, 0], [1.4, 0.5], [1.8, 0.4]], brawlerV8: [[1.4, 0], [1.4, 0.6], [2.1, 0.4]], raijinGt: [[1.4, 0], [1.4, 0.6], [2.0, 0.4]], valkor: [[1.4, 0], [1.4, 0.65], [1.8, 0.4]] };
  for (const id of IDS) {
    const body = new Body(DESIGNS[id]), tex = gapField(body, id), d = DESIGNS[id];
    for (const [z, x] of inside[id]) assert.equal(read(tex, body.uvTop(x, z)).bonnet, 1, `${id} z ${z} x ${x}`);
    for (const [z, x] of [[1.4, d.halfWidth - 0.03], [0, 0], [-0.5, 0.3], [-2, 0.4], [d.cabin.base.front - 0.1, 0]]) assert.equal(read(tex, body.uvTop(x, z)).bonnet, 0, `${id} z ${z} x ${x}`);
    for (const [s, y] of [[0.3, 0.6], [2, 0.5], [body.outline.length - 0.2, 0.7]]) assert.equal(read(tex, body.uvWall(s, y)).bonnet, 0, `${id} flank`);
  }
});

test('the opening under the glass: every bound reaches the shader, the cut corner too', () => {
  const paint = createCarPaint({ design: DESIGNS.kaido86 }), s = shaderOf(paint), [, rule] = s.fragmentShader.match(/if \((all\(greaterThan\(openAt.*)\) discard;/);
  // The rule of the shader as plain numbers, so that the test knows what it does and not only how it is written.
  const keys = ['x', 'y', 'z'], fn = { all: (l) => l.every(Boolean), greaterThan: (a, b) => keys.map((k) => a[k] > b[k]), lessThan: (a, b) => keys.map((k) => a[k] < b[k]) };
  const cut = (x, y, z) => new Function('all', 'greaterThan', 'lessThan', 'openAt', 'uOpenLo', 'uOpenHi', 'uOpenSlant', `return ${rule};`)(
    fn.all, fn.greaterThan, fn.lessThan, { x, y, z }, s.uniforms.uOpenLo.value, s.uniforms.uOpenHi.value, s.uniforms.uOpenSlant.value);
  assert.ok(!cut(0, 1, 0), 'closed until somebody opens it');
  paint.userData.open({ x: 0.7, y0: 0.5, y1: 1.2, z0: -1, z1: 1, slant: [0.5, 1] });
  assert.ok(cut(0, 1, 0) && cut(0.6, 1, 0.7) && cut(0.69, 1, -0.9));
  assert.ok(!cut(0.6, 1, 0.9), 'the foot of the front pillar stays');
  for (const p of [[0.71, 1, 0], [0, 0.4, 0], [0, 1.3, 0], [0, 1, -1.1], [0, 1, 1.1]]) assert.ok(!cut(...p), p.join());
});

test('gap map: made once per car, for any number of models, and not freed with one of them', () => {
  const a = buildModel(CAR_SPECS.raijinGt, '#0f1f57'), t = gapField(new Body(DESIGNS.raijinGt), 'raijinGt');
  let gone = 0;
  t.addEventListener('dispose', () => { gone++; });
  assert.equal(a.gaps, t);
  a.dispose();
  assert.equal(gone, 0);
  assert.equal(gapField(new Body(DESIGNS.raijinGt), 'raijinGt'), t);
  assert.notEqual(gapField(new Body(DESIGNS.kaido86), 'kaido86'), t);
  assert.ok(t.image.width * t.image.height * 4 <= 1024 * 512 * 4, 'smaller than the relief map it replaces');
});

test('paint: every finish, dirt, bonnet state and colour is the same program with the same samplers', () => {
  const tex = new THREE.Texture(), one = createCarPaint({ map: tex, gaps: tex }), two = createCarPaint({ map: tex });
  const key = (m) => [m.customProgramCacheKey(), m.clearcoat > 0, m.sheen > 0, m.iridescence > 0, m.transmission > 0, !!m.bumpMap, !!m.normalMap, m.transparent, m.side].join();
  const first = key(one), code = shaderOf(one).fragmentShader;
  for (const f of [...FINISHES, 'junk']) for (const hex of ['#e8e4da', '#c2181b', '#0f1f57', '#15171b']) {
    one.userData.setColor(hex); one.userData.setFinish(f); one.userData.setDirt(0.5, 0.2, 1); one.userData.setBonnet(f === 'matte'); one.userData.setCarbonBonnet(f === 'pearl');
    assert.equal(key(one), first, `${f} ${hex}`);
    assert.equal(shaderOf(one).fragmentShader, code);
  }
  assert.equal(key(two), first, 'a car without gaps too');
  assert.equal(shaderOf(two).fragmentShader, code);
  const pictures = (s) => (s.match(/uniform sampler2D/g) ?? []).length;
  assert.equal(pictures(code), pictures(THREE.ShaderLib.physical.fragmentShader) + 1, 'one own picture: the gaps, where the relief map was');
  assert.ok(!one.bumpMap);
});

test('paint: the finishes differ, solid white and red never sparkle, matte has almost no clear coat', () => {
  const m = createCarPaint({ map: new THREE.Texture() }), u = () => shaderOf(m).uniforms;
  for (const hex of ['#e8e4da', '#c2181b']) { assert.equal(flakeOf(hex), 0); for (const f of FINISHES) { m.userData.setColor(hex); m.userData.setFinish(f); assert.equal(u().uFlake.value, 0, `${hex} ${f}`); } }
  m.userData.setColor('#0f1f57');
  m.userData.setFinish('gloss');
  assert.equal(u().uFlake.value, 1);
  assert.equal(m.clearcoat, 1);
  assert.deepEqual(u().uPearl.value.toArray(), [1, 1, 1], 'gloss does not shift');
  const gloss = m.roughness;
  m.userData.setFinish('matte');
  assert.equal(u().uFlake.value, 0);
  assert.ok(m.clearcoat > 0 && m.clearcoat < 0.1);
  assert.ok(m.roughness > gloss);
  m.userData.setFinish('pearl');
  assert.equal(m.clearcoat, 1);
  assert.ok(u().uPearl.value.toArray().some((v) => Math.abs(v - 1) > 0.1));
  m.userData.setFinish('gloss');
  assert.equal(m.roughness, gloss, 'back again');
});

test('dirt: 0 is exactly the clean paint, values are held to 0..1, wheels and glass can share it', () => {
  const m = createCarPaint({ map: new THREE.Texture() }), s = shaderOf(m), clean = s.uniforms.uDirt.value.toArray();
  assert.deepEqual(clean, [0, 0, 0]);
  m.userData.setDirt(0.3, 2, -1);
  assert.deepEqual(s.uniforms.uDirt.value.toArray(), [0.3, 1, 0]);
  m.userData.setDirt(0, 0, 0);
  assert.deepEqual(s.uniforms.uDirt.value.toArray(), clean);
  assert.match(s.fragmentShader, /if \(uDirt\.x \+ uDirt\.y \+ uDirt\.z > 0\.0\)/, 'nothing of it runs on a clean car');
  const rim = new THREE.MeshStandardMaterial(), key = rim.customProgramCacheKey(), own = dirtUniforms();
  own.uDirt = m.userData.dirt.uDirt; // one setDirt for the whole car
  applyDirt(rim, own);
  assert.notEqual(rim.customProgramCacheKey(), key);
  m.userData.setDirt(1, 0, 0);
  assert.equal(shaderOf(rim).uniforms.uDirt.value.x, 1);
  assert.equal(shaderOf(rim).uniforms.uDirtCar.value.w, 0, 'evenly: a wheel has no front and rear');
});

test('every replaced shader chunk exists in three.js, and the mirror of the surroundings still fits in', () => {
  const m = createCarPaint({ map: new THREE.Texture() });
  mirrorSurroundings(m);
  const s = shaderOf(m), c = shaderOf(createCarbon());
  for (const word of ['uCube', 'vBodyAt', 'bodyCoat', 'gapDark', 'carbonWeave', 'dirtOn']) assert.ok(s.fragmentShader.includes(word), word);
  assert.ok(s.vertexShader.includes('vBodyAt = position'));
  for (const word of ['carbonWeave', 'vBodyAt', 'bodyCoat']) assert.ok(c.fragmentShader.includes(word), `carbon ${word}`);
  assert.equal(createCarbon().type, 'MeshPhysicalMaterial');
});

test('the Kaido without livery keeps its black lower body; no car draws hard gap lines into the map', () => {
  const body = new Body(DESIGNS.kaido86), low = (ATLAS.yMax - 0.556) / (ATLAS.yMax - ATLAS.yMin) * ATLAS.split;
  for (const livery of [true, false]) {
    fills = [];
    paintTexture(body, 'kaido86', '#e8e4da', livery);
    assert.ok(fills.some(([style, x, y, w, h]) => style === '#101113' && x === 0 && w === ATLAS.w && Math.abs(y - low) < 1 && y + h >= ATLAS.split - 1), `livery ${livery}`);
    assert.equal(fills.some(([style]) => style === '#b3261e'), livery, 'the red pinstripe belongs to the livery');
  }
});

test('carbon parts: their own mesh only when chosen, same meshes and materials, stock look otherwise', () => {
  for (const id of IDS) {
    const m = buildModel(CAR_SPECS[id], '#0f1f57', false, defaultBuild(id));
    const shown = () => { let n = 0; m.group.traverse((o) => { if (o.isMesh && o.visible) n++; }); return n; };
    const mats = () => { const s = new Set(); m.group.traverse((o) => { if (o.isMesh) s.add(o.material); }); return s; };
    const n0 = shown(), m0 = mats(), u = m.paint.userData;
    const own = id === 'valkor', bare = own ? m.carbon.geometry.attributes.position.count : 0; // roof, splitter, skirts and mirrors of the Valkor are always carbon
    assert.equal(m.carbon.visible, own, `${id}: no draw call without carbon`);
    assert.equal(m.setParts({ ...defaultBuild(id), carbonWing: true }), true);
    assert.equal(m.carbon.visible, true, id);
    const wing = m.carbon.geometry.attributes.position.count;
    assert.ok(own ? wing >= bare : wing > 0, id);
    assert.equal(shown() <= n0 + 1, true);
    assert.equal(m.setParts({ ...defaultBuild(id), carbonWing: true }), false, 'same again');
    assert.equal(m.setParts({ ...defaultBuild(id), carbonWing: true, carbonFront: true }), true);
    assert.ok(own || m.carbon.geometry.attributes.position.count > wing, `${id}: the front too`);
    assert.deepEqual(mats(), m0);
    assert.equal(m.setParts({ ...defaultBuild(id), carbonBonnet: true }), true);
    assert.equal(m.carbon.visible, own || id === 'brawlerV8', 'the bonnet is part of the skin, but the lip of a scoop is not');
    assert.equal(shaderOf(m.paint).uniforms.uBonnet.value.y, 1);
    m.setParts(defaultBuild(id));
    assert.equal(shaderOf(m.paint).uniforms.uBonnet.value.y, 0);
    assert.equal(m.setPaint('#0f1f57', false, 'pearl'), true);
    assert.equal(m.setPaint('#0f1f57', false, 'pearl'), false);
    assert.equal(u.finish, 'pearl');
    m.dispose();
  }
});
