// Photo textures: files, credits, stand-ins and late or missing pictures (js/world/photos.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import './helpers/three.mjs';
const { PHOTOS, FOLIAGE, foliageCell, createPhotoStore } = await import('../js/world/photos.js');

const dir = new URL('../textures/', import.meta.url);
const { ALPS_FILES } = await import('../js/world/expressway/alpsSurfaces.js');
const files = [...Object.values(PHOTOS).flatMap((p) => [p.url, p.normal]).filter(Boolean)];
const all = [...files, ...ALPS_FILES];
const standIn = () => ({ width: 2, height: 2, drawn: true });

test('photo files: all there, credited, nothing unused, 12 MB at most', () => {
  const credits = readFileSync(new URL('CREDITS.md', dir), 'utf8');
  let bytes = 0;
  for (const f of all) { bytes += statSync(new URL(f, dir)).size; assert.ok(credits.includes(`\`${f}\``), `${f} in CREDITS.md`); }
  assert.ok(bytes <= 12 * 1024 * 1024, `${bytes} bytes`);
  assert.deepEqual(readdirSync(dir).filter((f) => f.endsWith('.webp')).sort(), [...all].sort());
});

test('photo: the stand-in at once, the picture when it arrives, one texture per key', async () => {
  const store = createPhotoStore(async (url) => ({ width: 1024, height: 1024, url }));
  const t = store.photo('rock', { standIn }), n = store.photo('rock', { normal: true, standIn });
  assert.ok(t.image.drawn && n.image.drawn);
  assert.notEqual(t.colorSpace, n.colorSpace);
  const version = t.version;
  const keys = await store.loadPhotos();
  assert.deepEqual([...keys].sort(), Object.keys(PHOTOS).sort());
  assert.equal(t.image.url, PHOTOS.rock.url);
  assert.equal(n.image.url, PHOTOS.rock.normal);
  assert.ok(t.version > version, 'uploaded again');
  assert.equal(store.photo('rock', { standIn }), t);
  assert.equal(store.photo('grass', { standIn: () => assert.fail('not needed any more') }).image.url, PHOTOS.grass.url);
  assert.throws(() => store.photo('nope', { standIn }));
  assert.throws(() => store.photo('grass', { normal: true, standIn }));
});

test('photo: a picture that fails leaves the stand-in and stops nothing', async () => {
  const store = createPhotoStore(async (url) => { if (url.startsWith('rock')) throw new Error('404'); return { url }; });
  const t = store.photo('rock', { standIn }), g = store.photo('grass', { standIn });
  const keys = await store.loadPhotos();
  assert.ok(!keys.has('rock') && keys.has('grass'));
  assert.ok(t.image.drawn);
  assert.equal(g.image.url, PHOTOS.grass.url);
});

test('photosReady: gives up after its time; loads only once', async () => {
  let calls = 0;
  const store = createPhotoStore(() => { calls++; return new Promise(() => {}); });
  const from = Date.now();
  await store.photosReady(50);
  assert.ok(Date.now() - from < 1000);
  const again = Date.now();
  await store.photosReady(2000);
  assert.ok(Date.now() - again > 1500, 'a longer wait is a new chance');
  const third = Date.now();
  await store.photosReady(2000);
  assert.ok(Date.now() - third < 500, 'a request that hangs holds up the start only once');
  assert.equal(calls, files.length);
});

test('foliage atlas: every cell inside the picture and its own', () => {
  const at = FOLIAGE.map((n) => foliageCell(n).join());
  assert.equal(new Set(at).size, FOLIAGE.length);
  for (const n of FOLIAGE) { const [u, v] = foliageCell(n); assert.ok(u >= 0 && u <= 0.75 && (v === 0 || v === 0.5)); }
  assert.deepEqual(foliageCell('cedar'), [0.5, 0.5]);
});

test('the dev server hands out the textures', async () => {
  const port = 20000 + Math.floor(Math.random() * 20000);
  const server = spawn(process.execPath, [fileURLToPath(new URL('../server/index.cjs', import.meta.url)), String(port)], { stdio: 'ignore' });
  try {
    let r = null;
    for (let i = 0; i < 50 && !r; i++) { r = await fetch(`http://127.0.0.1:${port}/textures/${files[0]}`).catch(() => null); if (!r) await new Promise((ok) => setTimeout(ok, 100)); }
    assert.equal(r?.status, 200);
    assert.equal(r.headers.get('content-type'), 'image/webp');
    await r.arrayBuffer();
  } finally { server.kill(); }
});
