// Yard pastimes: sunbathing and chasing butterflies on the lawn, their spots, and when butterflies are out.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { yardLifeSystem as Y } from '../src/yard/yard-life.js';
import { emoteFor } from '../src/catgirl/emote.js';

const read = (name) => JSON.parse(fs.readFileSync(new URL(`../${name}`, import.meta.url), 'utf8'));
const data = read('data/home/yard-life.json');
const yard = read('data/home/yard.json');
const garden = read('data/home/garden.json');
const interior = read('data/home/interior.json');
const activities = read('data/catgirl/activities.json');
const zh = read('locales/zh-CN.json');
const en = read('locales/en.json');

function game({ mode = 'observation', yardKind = 'sunbathe', asked = false, packed = false } = {}) {
  const pos = { x: 0, y: 0, z: 0 };
  const G = {
    mode,
    time: { now: 12 * 3600, secondsOfDay: 12 * 3600, season: 'spring', weather: 'sunny' },
    homestead: { packed, site: { x: 300, z: 292 } },
    interior: { toWorld: (x, z, o) => { o.x = 300 + x; o.z = 292 + z; return o; } },
    catgirl: { activity: { id: yardKind, yard: yardKind }, asked },
    companion: { pos, pose: 'stand' },
  };
  G.yardLife = Y;
  Y.G = G;
  Y.setData(data);
  return { G, pos };
}

test('both pastimes are activities with localized names and a radial entry', () => {
  for (const id of ['sunbathe', 'butterfly']) {
    const a = activities.find((x) => x.id === id);
    assert.ok(a, id);
    assert.equal(a.yard, id);
    assert.equal(a.location, 'yard');
    assert.ok(a.tags.includes('outdoor'));
    for (const L of [zh, en]) {
      assert.ok(L[`data.activity.${id}.name`], `name ${id}`);
      assert.ok(L[`radial.ask.${id}`], `radial ${id}`);
    }
  }
  assert.ok(fs.readFileSync(new URL('../src/ui/radial.js', import.meta.url), 'utf8').includes("'sunbathe', 'butterfly'"));
});

test('lawn spots sit inside the fence, off the cabin, the flower beds and the planters', () => {
  const fp = interior.footprint;
  const { w, d } = yard.box;
  const pts = [[data.sunbathe.x, data.sunbathe.z], ...data.butterfly.route];
  for (const [x, z] of pts) {
    const f = garden.fence;
    assert.ok((x / (f.rx - 1)) ** 2 + ((z - f.cz) / (f.rz - 1)) ** 2 < 1, `inside the fence: ${x},${z}`);
    assert.ok(x < fp[0] - 0.6 || x > fp[2] + 0.6 || z < fp[1] - 0.6 || z > fp[3] + 0.6, `off the cabin: ${x},${z}`);
    for (const b of garden.beds) {
      assert.ok(((x - b.x) / (b.rx + 0.3)) ** 2 + ((z - b.z) / (b.rz + 0.3)) ** 2 > 1, `off bed ${b.x},${b.z}: ${x},${z}`);
    }
    for (const p of yard.plots) {
      assert.ok(Math.abs(x - p.x) > w / 2 + 0.5 || Math.abs(z - p.z) > d / 2 + 0.5, `off planter ${p.x},${p.z}`);
    }
    assert.ok(Math.abs(x) > 0.9, `off the front path: ${x},${z}`);
  }
});

test('sunbathing: she goes to her spot and lies down only once there', () => {
  const { G, pos } = game();
  const spot = Y.catgirlSpot(G);
  assert.deepEqual([spot.x, spot.z], [300 + data.sunbathe.x, 292 + data.sunbathe.z]);
  assert.equal(Y.pose(G, pos), null);
  pos.x = spot.x; pos.z = spot.z;
  assert.equal(Y.pose(G, pos), 'lie');
  G.catgirl.activity = { id: 'read' };
  assert.equal(Y.catgirlSpot(G), null);
  assert.equal(Y.pose(G, pos), null);
});

test('in avatar mode she only goes when asked; never while the cabin is packed', () => {
  const { G } = game({ mode: 'avatar' });
  assert.equal(Y.kind(G), null);
  G.catgirl.asked = true;
  assert.equal(Y.kind(G), 'sunbathe');
  G.homestead.packed = true;
  assert.equal(Y.catgirlSpot(G), null);
});

test('chasing butterflies: she darts along the loop, pausing at each point, with a little tune', () => {
  const { G, pos } = game({ yardKind: 'butterfly' });
  const seen = new Set();
  for (let i = 0; i < 40; i++) {
    const s = Y.catgirlSpot(G);
    seen.add(`${s.x},${s.z}`);
    pos.x = s.x; pos.z = s.z;
    Y.update(G, 0.5);
    assert.equal(Y.pose(G, pos), null, 'she stays on her feet');
  }
  assert.ok(seen.size >= 3, 'moves round the loop');
  assert.equal(Y.chasing(G), true);
  assert.equal(emoteFor(G), 'note');
  pos.x += 40;
  assert.equal(Y.chasing(G), false);
});

test('butterflies are out on mild days outside winter only', () => {
  const { G } = game();
  assert.equal(Y.butterfliesOut(G), true);
  G.time.secondsOfDay = 22 * 3600;
  assert.equal(Y.butterfliesOut(G), false, 'night');
  G.time.secondsOfDay = 12 * 3600;
  G.time.weather = 'rain';
  assert.equal(Y.butterfliesOut(G), false, 'rain');
  G.time.weather = 'sunny';
  G.time.season = 'winter';
  assert.equal(Y.butterfliesOut(G), false, 'winter');
  G.time.season = 'summer';
  G.homestead.packed = true;
  assert.equal(Y.butterfliesOut(G), false, 'packed');
});

test('yard life is a registered system', () => {
  const manifest = read('systems.manifest.json');
  const entry = manifest.find((s) => s.name === 'yardLife');
  assert.ok(entry);
  assert.equal(entry.path, 'src/yard/yard-life.js');
  assert.ok(manifest.findIndex((s) => s.name === 'farm') < manifest.indexOf(entry));
});
