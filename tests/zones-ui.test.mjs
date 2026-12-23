// Drift zone visuals: gate stripes on the road, zone runs on the map, band texts and grade tones.
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { ALL_TRACKS } from '../js/track/trackDefs.js';
import { buildTrack } from '../js/track/buildTrack.js';
import { zoneRuns } from '../js/ui/minimap.js';
import { gradeTone, zoneBand } from '../js/ui/hud.js';

// The browser maps the bare 'three' through the import map; do the same here.
const THREE_URL = new URL('../vendor/three.module.js', import.meta.url).href;
registerHooks({
  resolve(specifier, context, next) {
    return specifier === 'three' ? { url: THREE_URL, shortCircuit: true } : next(specifier, context);
  },
});
const { zoneMarkArrays } = await import('../js/world/zoneMarks.js');

const tracks = Object.fromEntries(['redline-circuit', 'kurogane-pass'].map((id) => [id, buildTrack(ALL_TRACKS.find((d) => d.id === id))]));

/** Stand-in zones on the tightest corners, like dev/view.js. */
function zonesOf(track) {
  return [...track.corners].sort((a, b) => a.radius - b.radius).slice(0, 4)
    .map((c, i) => ({ id: `z${i}`, name: `Zone ${i}`, start: Math.max((track.startDist ?? 0) + 30, c.from - 10), end: Math.min(track.length - 5, c.to + 5) }))
    .filter((z) => z.end > z.start);
}

for (const [id, track] of Object.entries(tracks)) {
  test(`gate stripes lie on the road of ${id}, near the zone ends, facing up`, () => {
    const zones = zonesOf(track);
    assert.ok(zones.length >= 3);
    const { position, normal, triangles } = zoneMarkArrays(track, zones);
    assert.ok(triangles > 0 && triangles < 400 * zones.length, `triangles ${triangles}`);
    assert.equal(position.length, triangles * 9);
    assert.equal(normal.length, position.length);
    for (let i = 0; i < position.length; i += 3) {
      const x = position[i], y = position[i + 1], z = position[i + 2];
      const lift = y - track.heightAt(x, z);
      assert.ok(lift > 0.005 && lift < 0.05, `lift ${lift}`);
      const p = track.project(x, z);
      assert.ok(Math.abs(p.lateral) < track.pointAt(p.dist).width / 2, `lateral ${p.lateral}`);
      const near = zones.some((zn) => Math.abs(p.dist - zn.start) < 3 || Math.abs(p.dist - zn.end) < 3);
      assert.ok(near, `vertex at ${p.dist} m is no gate`);
    }
    for (let i = 0; i < position.length; i += 9) {
      const ax = position[i + 3] - position[i], az = position[i + 5] - position[i + 2];
      const bx = position[i + 6] - position[i], bz = position[i + 8] - position[i + 2];
      assert.ok(az * bx - ax * bz >= -1e-6, 'triangle faces down');
    }
  });
}

test('no zones, no stripes; bad zones are skipped', () => {
  const track = tracks['redline-circuit'];
  assert.equal(zoneMarkArrays(track, []).triangles, 0);
  assert.equal(zoneMarkArrays(track, [{ start: NaN, end: 4 }, null]).triangles, 0);
});

test('zoneRuns maps zone distances to point index runs', () => {
  const points = Array.from({ length: 100 }, (_, i) => ({ dist: i * 2 }));
  assert.deepEqual(zoneRuns({ points, closed: true }, [{ start: 20, end: 60 }]), [[10, 30]]);
  // A run over the start line of a circuit passes the end of the point list.
  assert.deepEqual(zoneRuns({ points, closed: true }, [{ start: 190, end: 10 }]), [[95, 105]]);
  // A pass clamps to its ends.
  assert.deepEqual(zoneRuns({ points, closed: false }, [{ start: 180, end: 500 }]), [[90, 99]]);
  assert.deepEqual(zoneRuns({ points, closed: true }), []);
  assert.deepEqual(zoneRuns({ points, closed: true }, [{ start: 5 }]), []);
});

test('gradeTone gives a CSS tone per grade', () => {
  assert.deepEqual(['S', 'A', 'B', 'C', 'a', null, undefined, 'X', ''].map(gradeTone), ['s', 'a', 'b', 'c', 'a', 'none', 'none', 'none', 'none']);
});

test('zoneBand texts: name on entry, grade with points on exit', () => {
  const zone = { id: 'z1', name: 'Hairpin', start: 10, end: 90, length: 80 };
  assert.deepEqual(zoneBand({ type: 'zone-enter', zone }), { title: 'Hairpin', detail: 'Drift zone', kind: 'zone', prio: 1 });
  const a = zoneBand({ type: 'zone-exit', zone, grade: 'A', points: 2340.4, coverage: 0.8, wall: false });
  assert.equal(a.title, 'A');
  assert.equal(a.detail, 'Hairpin  2,340');
  assert.equal(a.kind, 'grade is-grade-a');
  assert.ok(a.prio > zoneBand({ type: 'zone-enter', zone }).prio);
  const wall = zoneBand({ type: 'zone-exit', zone, grade: 'C', points: 900, coverage: 0.5, wall: true });
  assert.equal(wall.detail, 'Hairpin  900  Wall');
  const none = zoneBand({ type: 'zone-exit', zone, grade: null, points: 0, coverage: 0, wall: false });
  assert.equal(none.title, '–');
  assert.equal(none.detail, 'Hairpin  No drift');
  assert.equal(none.kind, 'grade is-grade-none');
  assert.equal(zoneBand({ type: 'start' }), null);
  assert.equal(zoneBand(null), null);
});
