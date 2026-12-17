// Yard farm: growth rules, planter fit on slopes, plant/water/harvest through the Property, and save round trip.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { cleanFarm, cleanPlanters, settlePlot, stageOf, pickSeed, plotFit, emptyPlot } from '../src/farm/grow.js';
import { farmSystem as farm } from '../src/farm/farm.js';
import { homesteadSystem as homestead } from '../src/homestead/homestead.js';
import { normalizeProperty } from '../src/homestead/property.js';
import { defaultSave, migrate } from '../src/core/save.js';
import { createEvents } from '../src/core/events.js';
import { worldSystem } from '../src/world/world.js';
import { farmTerrain } from '../src/farm/terrain.js';

const read = (name) => JSON.parse(fs.readFileSync(new URL(`../${name}`, import.meta.url), 'utf8'));
const yard = read('data/home/yard.json');
const crops = read('data/home/crops.json');
const items = read('data/economy/items.json');
const interior = read('data/home/interior.json');
const H = 3600;
const spring = () => 'spring';

function game({ height = () => 10, season = 'spring', weather = 'sunny' } = {}) {
  const inv = {};
  const logs = [];
  const G = {
    mode: 'avatar',
    events: createEvents(),
    time: { now: 100 * H, season, weather, seasonAt: () => ({ id: season }) },
    world: { heightAt: height },
    interior: { baseY: () => 10, toWorld: (x, z, o) => { o.x = 300 + x; o.z = 292 + z; return o; } },
    city: { item: (id) => items.find((i) => i.id === id) },
    economy: {
      count: (id) => inv[id] || 0,
      take: (id, n = 1) => { if ((inv[id] || 0) < n) return 0; inv[id] -= n; return n; },
      addItem: (id, n = 1) => { inv[id] = (inv[id] || 0) + n; return inv[id]; },
    },
    log: (s) => logs.push(s),
    t: (k, p) => `${k}${p ? JSON.stringify(p) : ''}`,
    saveNow() {},
    inv,
    logs,
  };
  homestead.data = interior;
  homestead.load({ packed: false, site: { x: 300, z: 292 } }, interior);
  G.homestead = homestead;
  farm.G = G;
  farm.setData(yard, crops);
  farm._told = new Set();
  farm.layout(G);
  return G;
}

test('yard plots stay inside the fence ring and clear of the cabin and each other', () => {
  const { w, d } = yard.box;
  const fp = interior.footprint;
  for (const p of yard.plots) {
    for (const [dx, dz] of [[-w / 2, -d / 2], [w / 2, -d / 2], [-w / 2, d / 2], [w / 2, d / 2]]) {
      assert.ok(Math.hypot(p.x + dx, p.z + dz) < 12, 'inside the fence ring and the cleared grass');
    }
    assert.ok(p.x + w / 2 < fp[0] - 1, 'a walkway between the cabin wall and the planters');
  }
  for (let i = 0; i < yard.plots.length; i++) {
    for (let j = i + 1; j < yard.plots.length; j++) {
      const a = yard.plots[i];
      const b = yard.plots[j];
      assert.ok(Math.abs(a.x - b.x) >= w + 0.5 || Math.abs(a.z - b.z) >= d + 0.5, `gap between ${i} and ${j}`);
    }
  }
});

test('crops reference seed and produce items in the catalog', () => {
  for (const c of crops) {
    assert.equal(items.find((i) => i.id === c.seed)?.kind, 'seed', c.seed);
    assert.ok(['food', 'gift'].includes(items.find((i) => i.id === c.produce)?.kind), c.produce);
    assert.ok(c.hours > 0 && c.yield[0] >= 1 && c.yield[1] >= c.yield[0]);
  }
});

test('growth only counts wet, in-season, unpacked hours and caps at ripe', () => {
  const crop = { id: 'x', hours: 10, seasons: ['spring'] };
  const p = { ...emptyPlot(0), crop: 'x', at: 0, wetUntil: 4 * H };
  settlePlot(p, crop, 6 * H, spring);
  assert.equal(p.growth, 4, 'dry hours do not count');
  assert.equal(stageOf(p, crop), 2);
  p.wetUntil = 100 * H;
  settlePlot(p, crop, 8 * H, () => 'winter');
  assert.equal(p.growth, 4, 'out of season does not count');
  settlePlot(p, crop, 9 * H, spring, true);
  assert.equal(p.growth, 4, 'packed does not count');
  assert.equal(p.at, 9 * H);
  settlePlot(p, crop, 40 * H, spring);
  assert.equal(p.growth, 10);
  assert.equal(stageOf(p, crop), 4);
});

test('settling in pieces equals settling at once (saves never need mid-growth writes)', () => {
  const crop = crops[0];
  const a = { ...emptyPlot(0), crop: crop.id, wetUntil: 7.5 * H };
  const b = { ...a };
  for (let t = 0; t <= 20 * H; t += 1234) settlePlot(a, crop, t, spring);
  settlePlot(a, crop, 20 * H, spring);
  settlePlot(b, crop, 20 * H, spring);
  assert.ok(Math.abs(a.growth - b.growth) < 1e-9);
});

test('planter fit: box on the highest corner, unusable when the skirt would be too tall', () => {
  const toWorld = (x, z, o) => { o.x = x; o.z = z; return o; };
  const flat = plotFit(yard.box, { x: 0, z: 0 }, toWorld, () => 5);
  assert.equal(flat.hi, 5);
  assert.equal(flat.ok, true);
  const slope = plotFit(yard.box, { x: 0, z: 0 }, toWorld, (x) => x * 0.2);
  assert.ok(Math.abs(slope.hi - 0.15) < 1e-9 && Math.abs(slope.lo + 0.15) < 1e-9);
  assert.equal(slope.ok, true);
  const steep = plotFit(yard.box, { x: 0, z: 0 }, toWorld, (x) => x * 0.6);
  assert.equal(steep.ok, false);
});

test('seed pick skips seeds that are out of season and says whether any were held', () => {
  const count = (id) => (id === 'seed_pumpkin' ? 2 : 0);
  assert.deepEqual(pickSeed(crops, count, 'spring'), { crop: null, held: true });
  assert.equal(pickSeed(crops, count, 'summer').crop.id, 'pumpkin');
  assert.deepEqual(pickSeed(crops, () => 0, 'summer'), { crop: null, held: false });
});

test('plant, water, grow and harvest go through the Property and the bag', () => {
  const G = game();
  assert.equal(farm.plant(G, 0).reason, 'seed');
  G.inv.seed_turnip = 1;
  assert.equal(farm.plant(G, 0).ok, true);
  assert.equal(G.inv.seed_turnip, 0);
  assert.equal(homestead.property.farm[0].crop, 'turnip');
  assert.equal(farm.needsWater(G, 0), true);
  assert.equal(farm.thirsty(G), true);
  assert.equal(farm.water(G, 0).ok, true);
  assert.equal(farm.needsWater(G, 0), false);
  G.time.now += 13 * H;
  assert.equal(farm.stage(G, 0), 4, 'turnip ripens after 12 wet hours');
  assert.equal(homestead.property.farm[0].growth, 0, 'nothing written while it grows');
  farm.update(G, 1.1);
  assert.equal(G.logs.filter((l) => l.startsWith('farm.ripe')).length, 1);
  farm.update(G, 1.1);
  assert.equal(G.logs.filter((l) => l.startsWith('farm.ripe')).length, 1, 'told once');
  const res = farm.harvest(G, 0);
  assert.equal(res.ok, true);
  assert.ok(G.inv.turnip >= 2 && G.inv.turnip <= 3);
  assert.equal(homestead.property.farm[0].crop, null);
});

test('owner prompts follow the plot state', () => {
  const G = game();
  const item = farm.interactables(G)[0];
  assert.equal(item.where(G).x, 300 + yard.plots[0].x);
  assert.equal(item.label(G).key, 'farm.empty');
  assert.equal(item.canUse(G).reasonKey, 'farm.noSeed');
  G.inv.seed_pumpkin = 1;
  assert.equal(item.canUse(G).reasonKey, 'farm.offSeason');
  G.inv.seed_strawberry = 1;
  assert.equal(item.label(G).key, 'farm.plant');
  item.use(G);
  assert.equal(item.label(G).key, 'farm.water');
  item.use(G);
  assert.equal(item.label(G).key, 'farm.growing');
  assert.equal(item.canUse(G).ok, false);
  G.time.season = 'winter';
  assert.equal(item.label(G).key, 'farm.resting');
});

test('rain waters every planted plot once and logs once', () => {
  const G = game({ weather: 'rain' });
  G.inv.seed_turnip = 2;
  farm.plant(G, 0);
  farm.plant(G, 1);
  farm.update(G, 1.1);
  assert.equal(farm.needsWater(G, 0) || farm.needsWater(G, 1), false);
  farm.update(G, 1.1);
  assert.equal(G.logs.filter((l) => l.startsWith('farm.rain')).length, 1);
});

test('a cabin already standing on steep ground hides the unusable planters (legacy saves)', () => {
  const G = game({ height: (x) => x * 0.8 });
  assert.equal(farm.fits.every((f) => !f.ok), true);
  assert.equal(farm.interactables(G).length, 0);
  farm._key = '';
  farm.onUnpacked(G);
  farm.layout(G);
  assert.ok(G.logs.some((l) => l.startsWith('farm.steep')));
});

test('nothing grows while the cabin is packed', () => {
  const G = game();
  G.inv.seed_turnip = 1;
  farm.plant(G, 0);
  farm.water(G, 0);
  G.time.now += 3 * H;
  homestead.mutate(G, (p) => { p.packed = true; });
  farm.onPacked(G);
  const grown = homestead.property.farm[0].growth;
  assert.ok(Math.abs(grown - 3) < 1e-9);
  G.time.now += 5 * H;
  assert.ok(Math.abs(farm.view(G, 0).growth - 3) < 1e-9);
  homestead.mutate(G, (p) => { p.packed = false; });
  farm.onUnpacked(G);
  G.time.now += 1 * H;
  assert.ok(Math.abs(farm.view(G, 0).growth - 4) < 1e-9, 'resumes after unpacking, packed hours skipped');
});

test('the catgirl walks to a dry planter, waters it and moves on', () => {
  const G = game();
  G.mode = 'observation';
  G.inv.seed_turnip = 2;
  farm.plant(G, 0);
  farm.plant(G, 1);
  const pos = { x: 0, z: 0 };
  G.companion = { pos };
  G.catgirl = { activity: { id: 'garden', farm: true }, asked: false };
  const spot = farm.catgirlSpot(G);
  assert.ok(spot);
  const first = farm._target;
  pos.x = spot.x; pos.z = spot.z;
  farm.update(G, 1.3);
  farm.update(G, 1.3);
  assert.equal(farm.needsWater(G, first), false);
  assert.ok(G.logs.some((l) => l.startsWith('farm.catWatered')));
  const next = farm.catgirlSpot(G);
  assert.notEqual(farm._target, first);
  assert.ok(next);
  G.mode = 'avatar';
  assert.equal(farm.catgirlSpot(G), null, 'in avatar mode she only goes when asked');
  G.catgirl.asked = true;
  assert.ok(farm.catgirlSpot(G));
});

test('farm plots survive save normalisation and old saves get an empty farm', () => {
  assert.deepEqual(migrate({ version: 3, homestead: { packed: false, site: { x: 1, z: 2 } } }).homestead.farm, []);
  assert.deepEqual(defaultSave().homestead.farm, []);
  const raw = [{ slot: 2, crop: 'turnip', growth: 3, wetUntil: 9, at: 5, plantedAt: 4 }, { slot: 2, crop: 'x' }, { slot: -1 }, null];
  const p = normalizeProperty({ farm: raw }, null);
  assert.deepEqual(p.farm, [{ slot: 2, crop: 'turnip', growth: 3, wetUntil: 9, at: 5, plantedAt: 4, mulch: false }]);
  assert.deepEqual(cleanFarm(JSON.parse(JSON.stringify(p.farm))), p.farm);
  assert.equal(cleanFarm([{ slot: 1, crop: 'turnip', mulch: 1 }])[0].mulch, true);
});

test('built planters survive save normalisation; old saves have none', () => {
  assert.deepEqual(defaultSave().homestead.planters, []);
  assert.deepEqual(migrate({ version: 3, homestead: { packed: false, site: { x: 1, z: 2 } } }).homestead.planters, []);
  assert.deepEqual(normalizeProperty({ planters: [8, 6, 6, 2, -1, 'x', 7.9] }, null).planters, [6, 7, 8]);
  assert.deepEqual(cleanPlanters(null), []);
});

test('her watering spots are clear of every planter, the cabin wall and the fence', () => {
  const G = game();
  G.mode = 'observation';
  G.companion = { pos: { x: 0, z: 0 } };
  G.catgirl = { activity: { id: 'garden', farm: true } };
  G.inv.seed_turnip = yard.plots.length;
  homestead.mutate(G, (p) => { p.planters = yard.plots.map((_, i) => i).slice(yard.starter); });
  const { w, d } = yard.box;
  for (let i = 0; i < yard.plots.length; i++) farm.plant(G, i);
  for (let i = 0; i < yard.plots.length; i++) {
    farm._target = i;
    const s = farm.catgirlSpot(G);
    const lx = s.x - 300;
    const lz = s.z - 292;
    for (const p of yard.plots) assert.ok(Math.abs(lx - p.x) > w / 2 + 0.25 || Math.abs(lz - p.z) > d / 2 + 0.25, `spot ${i} clear of planters`);
    assert.ok(lx < interior.footprint[0] - 0.5 && Math.hypot(lx, lz) < 12, `spot ${i} in the yard`);
    farm.water(G, i, 'catgirl');
  }
});


test('harvest saves the reward and empty plot together and cannot be repeated', () => {
  const G = game();
  G.inv.seed_turnip = 1;
  farm.plant(G, 0); farm.water(G, 0);
  G.time.now += 13 * H;
  const snapshots = [];
  G.saveNow = () => snapshots.push(JSON.parse(JSON.stringify({ home: homestead.snapshot(), inv: G.inv })));
  assert.equal(farm.harvest(G, 0).ok, true);
  assert.equal(snapshots.length, 1);
  assert.equal(snapshots[0].home.farm[0].crop, null);
  assert.ok(snapshots[0].inv.turnip >= 2);
  assert.equal(farm.harvest(G, 0).ok, false);
  assert.equal(snapshots.length, 1);
});

test('growth splits non-hour season and wet boundaries identically across saves', () => {
  const boundary = 7 * 86400 + 1800;
  const season = (t) => t < boundary ? 'spring' : 'summer';
  season.nextBoundary = (t) => t < boundary ? boundary : Infinity;
  const crop = { hours: 24, seasons: ['spring'] };
  const a = { ...emptyPlot(0), crop: 'x', at: boundary - 2700, wetUntil: boundary + 900 };
  const b = { ...a };
  settlePlot(a, crop, boundary + 3600, season);
  for (let t = b.at + 157; t < boundary + 3600; t += 157) settlePlot(b, crop, t, season);
  settlePlot(b, crop, boundary + 3600, season);
  assert.equal(a.growth, 0.75);
  assert.ok(Math.abs(b.growth - a.growth) < 1e-9);
});

test('rejected harvest mutation grants nothing', () => {
  const G = game();
  G.inv.seed_turnip = 1; farm.plant(G, 0); farm.water(G, 0); G.time.now += 13 * H;
  const mutate = homestead.mutate;
  homestead.mutate = () => false;
  try { assert.equal(farm.harvest(G, 0).ok, false); assert.equal(G.inv.turnip, undefined); }
  finally { homestead.mutate = mutate; }
  assert.equal(farm.stage(G, 0), 4);
});

test('the cabin will not unpack where the yard is too steep for the planters', () => {
  const G = game();
  homestead.mutate(G, (p) => { p.packed = true; });
  G.farm = farm;
  G.world.inBounds = () => true;
  G.world.isWater = () => false;
  // Flat at the cabin, but the left yard drops away steeply.
  G.world.heightAt = (x) => (x < 294 ? (294 - x) * 0.8 : 0);
  assert.ok(farm.steepAt(G, 300, 292) > 0);
  const res = homestead.unpack(G, 300, 292);
  assert.equal(res.reason, 'steep');
  assert.equal(homestead.packed, true);
  assert.ok(G.logs.some((l) => l.startsWith('log.unpackSteepYard')));
  G.world.heightAt = () => 0;
  assert.equal(farm.steepAt(G, 300, 292), 0);
  homestead.data = interior;
  G.teleport = null;
  const ok = homestead.unpack(G, 300, 292);
  assert.equal(ok.ok, true);
});

function followSite(G) {
  G.interior.toWorld = (lx, lz, out) => {
    const s = G.homestead.site;
    const c = Math.cos(s.yaw || 0), sn = Math.sin(s.yaw || 0);
    out.x = s.x + lx * c + lz * sn;
    out.z = s.z - lx * sn + lz * c;
    return out;
  };
}

test('actual reference terrain fixes both reproduced baked-height placement errors', async () => {
  const { world: reference } = await import('../vendor/majo-world/core.js');
  const bytes = fs.readFileSync(new URL('../data/world/terrain.bin', import.meta.url));
  const baked = { ...worldSystem, data: read('data/world/world-slice.json'), heights: new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)) };
  const G = game();
  G.world = baked;
  followSite(G);
  for (const [x, z, oldBad, actualBad] of [[250, 288, 0, 1], [200, 342, 2, 0]]) {
    G.world3d = { refMode: false, ready: true };
    assert.equal(farm.steepAt(G, x, z), oldBad, 'reproduces the previous baked result');
    G.world3d = { refMode: true, ready: true, ref: { G: { world: reference } } };
    assert.equal(farm.steepAt(G, x, z), actualBad, 'uses the actual current map terrain');
    homestead.property.site = { x, z, yaw: 0 };
    farm.layout(G);
    assert.equal(farm.fits.filter((f) => !f.ok).length, actualBad, 'layout agrees with placement');
    for (let i = 0; i < yard.plots.length; i++) {
      const actual = plotFit(yard.box, yard.plots[i], G.interior.toWorld, (wx, wz) => reference.heightAt(wx, wz));
      assert.equal(farm.fits[i].hi, actual.hi);
      assert.equal(farm.fits[i].lo, actual.lo);
    }
  }
});

test('reference readiness never caches baked permission or picks roof and planter platforms', () => {
  const G = game();
  G.farm = farm;
  G.world.inBounds = () => true;
  G.world.isWater = () => false;
  const terrain = { heightAt: () => 3 };
  G.world3d = { refMode: true, ready: false, ref: { G: { world: terrain } } };
  const collider = { clear() {}, setTransform() {}, setItems() {} };
  G.collision = { group: () => collider, groundAt: () => { throw new Error('must not sample platforms'); } };
  assert.equal(farmTerrain(G), null);
  assert.equal(farm.steepAt(G, 300, 292), Infinity);
  homestead.property.packed = true;
  assert.equal(homestead.unpack(G, 300, 292).ok, false);
  assert.equal(homestead.packed, true);
  homestead.property.packed = false;
  farm.layout(G);
  assert.ok(farm.fits.every((f) => !f.ok));
  assert.equal(homestead.packed, false, 'legacy unpacked homes remain unpacked');
  G.world3d.ready = true;
  farm.layout(G);
  assert.equal(farm.steepAt(G, 300, 292), 0);
  assert.ok(farm.fits.every((f) => f.ok && f.hi === 3));
  const v = farm._layoutVersion;
  terrain.heightAt = () => 4;
  farm.layout(G);
  assert.ok(farm._layoutVersion > v);
  assert.ok(farm.fits.every((f) => f.hi === 4));
  G.world3d.refMode = false;
  farm.layout(G);
  assert.ok(farm.fits.every((f) => f.hi === 10), 'flat fallback changes the sampler and invalidates cached fits');
});

test('farm mesh consumes the same live terrain fits and rebuilds when the sampler changes', async () => {
  const [{ Group }, { createFarmView }] = await Promise.all([import('three'), import('../src/render/farm-view.js')]);
  const G = game();
  G.farm = farm;
  const terrain = { heightAt: () => 3 };
  G.world3d = { refMode: true, ready: true, ref: { G: { world: terrain } }, homeGroup: new Group() };
  G.world3d.homeGroup.position.y = 10;
  const view = createFarmView(G.world3d);
  try {
    view.sync(G, true);
    view.mesh.geometry.computeBoundingBox();
    const bottom = view.mesh.geometry.boundingBox.min.y;
    assert.ok(Math.abs(bottom + 10 - 3) < 1e-5, 'flat planter frame starts at the live terrain');
    terrain.heightAt = () => 6;
    view.sync(G, true);
    view.mesh.geometry.computeBoundingBox();
    assert.ok(Math.abs(view.mesh.geometry.boundingBox.min.y - bottom - 3) < 1e-5, 'same-site sampler changes rebuild geometry');
    G.world3d.ready = false;
    view.sync(G, true);
    assert.equal(view.mesh.visible, false);
    assert.ok(farm.fits.every((f) => !f.ok));
  } finally {
    view.mesh.geometry.dispose();
    view.mesh.material.dispose();
  }
});

test('farm cache includes yaw without changing the existing local rotation formula', () => {
  const G = game({ height: (x, z) => 0.1 * x + 0.01 * z });
  followSite(G);
  farm.layout(G);
  const key = farm._key;
  homestead.property.site.yaw = Math.PI / 2;
  farm.layout(G);
  assert.notEqual(farm._key, key);
  assert.ok(Math.abs(farm.fits[0].x - (300 + yard.plots[0].z)) < 1e-9);
  assert.ok(Math.abs(farm.fits[0].z - (292 - yard.plots[0].x)) < 1e-9);
});

test('build sites stay off the yard until built from fiber and wood, in plot order', () => {
  const G = game();
  const starter = yard.starter;
  assert.ok(starter < yard.plots.length);
  assert.equal(farm.usable(G, starter), false);
  assert.equal(farm.plant(G, starter).reason, 'blocked');
  const build = farm.interactables(G).find((i) => i.id === 'farm:build');
  assert.ok(build);
  assert.equal(build.where(G).x, 300 + yard.plots[starter].x);
  assert.equal(build.label(G).key, 'farm.build');
  assert.equal(build.canUse(G).reasonKey, 'farm.buildShort');
  assert.equal(farm.build(G).reason, 'short');
  G.inv.fiber = yard.build.fiber;
  G.inv.wood = yard.build.wood - 1;
  assert.equal(farm.build(G).reason, 'short');
  assert.equal(G.inv.fiber, yard.build.fiber, 'nothing taken when short');
  G.inv.wood += 1;
  assert.equal(build.canUse(G).ok, true);
  assert.equal(build.use(G), true);
  assert.deepEqual(homestead.property.planters, [starter]);
  assert.equal(G.inv.fiber, 0);
  assert.equal(G.inv.wood, 0);
  assert.equal(farm.usable(G, starter), true);
  assert.equal(farm.nextSite(G), starter + 1);
  assert.ok(G.logs.some((l) => l.startsWith('farm.built')));
  assert.ok(farm.interactables(G).some((i) => i.id === `farm:${starter}`));
  G.inv.seed_turnip = 1;
  assert.equal(farm.plant(G, starter).ok, true);
  for (let i = starter + 1; i < yard.plots.length; i++) {
    G.inv.fiber = yard.build.fiber;
    G.inv.wood = yard.build.wood;
    assert.equal(farm.build(G).slot, i);
  }
  assert.equal(farm.nextSite(G), -1);
  assert.equal(farm.build(G).reason, 'full');
  assert.equal(farm.interactables(G).some((i) => i.id === 'farm:build'), false);
});

test('a rejected build gives the materials back', () => {
  const G = game();
  G.inv.fiber = yard.build.fiber;
  G.inv.wood = yard.build.wood;
  const mutate = homestead.mutate;
  homestead.mutate = () => false;
  try { assert.equal(farm.build(G).ok, false); }
  finally { homestead.mutate = mutate; }
  assert.equal(G.inv.fiber, yard.build.fiber);
  assert.equal(G.inv.wood, yard.build.wood);
});

test('build skips a site that is too steep here', () => {
  const s = yard.plots[yard.starter];
  // Only the first build site sits on a steep bump.
  const G = game({ height: (x, z) => (Math.abs(x - 300 - s.x) < 1 && Math.abs(z - 292 - s.z) < 0.7 ? 10 + (x - 300 - s.x) : 10) });
  assert.equal(farm.fits[yard.starter].ok, false);
  assert.equal(farm.nextSite(G), yard.starter + 1);
});

test('leaf mould: spread on a growing crop, grows it faster, used once per crop', () => {
  const G = game();
  const item = farm.interactables(G)[0];
  G.inv.seed_turnip = 2;
  farm.plant(G, 0);
  G.inv.leaf_mould = 2;
  assert.equal(item.label(G).key, 'farm.water', 'water first');
  item.use(G);
  assert.equal(item.label(G).key, 'farm.mulch');
  assert.equal(item.canUse(G).ok, true);
  item.use(G);
  assert.equal(G.inv.leaf_mould, 1);
  assert.equal(homestead.property.farm[0].mulch, true);
  assert.equal(item.label(G).key, 'farm.growingMulch');
  assert.equal(item.canUse(G).ok, false, 'once per crop');
  assert.equal(farm.mulch(G, 0).ok, false);
  const rate = yard.mulch.rate;
  G.time.now += 4 * H;
  assert.ok(Math.abs(farm.view(G, 0).growth - 4 * rate) < 1e-9);
  G.time.now += Math.ceil(12 / rate) * H - 4 * H;
  assert.equal(farm.stage(G, 0), 4, `turnip ripe after ${Math.ceil(12 / rate)} wet hours`);
  farm.harvest(G, 0);
  farm.plant(G, 0);
  assert.equal(homestead.property.farm[0].mulch, false, 'the next crop starts unmulched');
  G.inv.leaf_mould = 0;
  farm.water(G, 0);
  assert.equal(item.label(G).key, 'farm.growing');
  assert.equal(farm.canMulch(G, 0), false);
});

test('mulched growth settles the same in pieces as at once', () => {
  const crop = crops[3];
  const a = { ...emptyPlot(0), crop: crop.id, wetUntil: 9.5 * H, mulch: true };
  const b = { ...a };
  for (let t = 0; t <= 20 * H; t += 977) settlePlot(a, crop, t, () => 'summer', false, 1.5);
  settlePlot(a, crop, 20 * H, () => 'summer', false, 1.5);
  settlePlot(b, crop, 20 * H, () => 'summer', false, 1.5);
  assert.ok(Math.abs(a.growth - 9.5 * 1.5) < 1e-9);
  assert.ok(Math.abs(a.growth - b.growth) < 1e-9);
});

test('leaf mould comes from the woods and is a catalog material', () => {
  assert.equal(items.find((i) => i.id === yard.mulch.item)?.kind, 'material');
  const gather = read('data/world/gather.json');
  assert.ok(gather.kinds.some((k) => k.drops.some((d) => d.item === yard.mulch.item)));
  for (const id of Object.keys(yard.build)) assert.ok(gather.kinds.some((k) => k.drops.some((d) => d.item === id)), id);
});

test('unbuilt planter sites never block unpacking; built ones do', () => {
  const G = game();
  homestead.mutate(G, (p) => { p.packed = true; });
  G.farm = farm;
  const s = yard.plots[yard.starter];
  // Only the first build site sits on a steep bump.
  G.world.heightAt = (x, z) => (Math.abs(x - 300 - s.x) < 1 && Math.abs(z - 292 - s.z) < 0.7 ? 10 + (x - 300 - s.x) : 10);
  assert.equal(farm.steepAt(G, 300, 292), 0);
  homestead.mutate(G, (p) => { p.planters = [yard.starter]; });
  assert.equal(farm.steepAt(G, 300, 292), 1);
});

// Farming together: the owner works a planter in avatar mode and she comes over to do the next one.
function helper(G, { x = 0, z = 0 } = {}) {
  const pos = { x, y: 10, z };
  G.player = { pos: { x, y: 10, z } };
  G.companion = { pos, command: 'follow', form: 'normal' };
  G.catgirl = {
    activity: { id: 'read' }, asked: false,
    needs: { mood: 50, social: 50 }, relationship: { intimacy: 10 },
    clamp: (v) => Math.max(0, Math.min(100, v)), checkStage() {},
  };
  farm._help = null;
  farm._togetherAt = -Infinity;
  return pos;
}

function walkTo(G, pos, spot, seconds) {
  pos.x = spot.x;
  pos.z = spot.z;
  for (let t = 0; t < seconds; t += 0.3) farm.update(G, 0.3);
}

test('watering together: she waters the next dry planter and it counts as time together once', () => {
  const G = game();
  G.inv.seed_turnip = 3;
  for (const s of [0, 1, 2]) farm.plant(G, s);
  const start = farm.fits[0];
  const pos = helper(G, { x: start.x + 2, z: start.z });
  assert.equal(farm.actOn(G, 0), true, 'owner waters plot 0');
  assert.equal(farm.needsWater(G, 0), false);
  const spot = farm.helpSpot(G);
  assert.ok(spot, 'she heads for a planter');
  const first = farm._help.slot;
  assert.notEqual(first, 0);
  walkTo(G, pos, spot, 2.4);
  assert.equal(farm.needsWater(G, first), false, 'she watered it');
  assert.ok(G.logs.some((l) => l.startsWith('farm.help.watered')));
  assert.equal(G.logs.filter((l) => l.startsWith('farm.together.')).length, 1);
  assert.equal(G.catgirl.relationship.intimacy, 11);
  // She moves straight on to the last dry one; a second shared job within the gap gives no second reward.
  assert.ok(farm._help && farm._help.slot !== first);
  walkTo(G, pos, farm.helpSpot(G), 2.4);
  assert.equal(farm.thirsty(G), false);
  assert.equal(farm._help, null, 'nothing left: she goes back to following');
  assert.equal(G.logs.filter((l) => l.startsWith('farm.together.')).length, 1);
});

test('harvesting together puts her share in the owner bag', () => {
  const G = game();
  G.inv.seed_turnip = 2;
  farm.plant(G, 0);
  farm.plant(G, 2);
  for (const s of [0, 2]) farm.water(G, s);
  G.time.now += 40 * H;
  for (const s of [0, 2]) farm.water(G, s);
  G.time.now += 40 * H;
  assert.equal(farm.stage(G, 0), 4);
  assert.equal(farm.stage(G, 2), 4);
  const pos = helper(G, { x: farm.fits[0].x, z: farm.fits[0].z + 1 });
  farm.actOn(G, 0);
  const got = G.inv.turnip;
  assert.equal(farm._help.slot, 2);
  walkTo(G, pos, farm.helpSpot(G), 2.4);
  assert.ok(G.inv.turnip > got, 'her harvest lands in the bag');
  assert.equal(farm.view(G, 2).crop, null);
  assert.ok(G.logs.some((l) => l.startsWith('farm.help.harvested')));
});

test('with nothing else to do she stands in front of the planter and cheers', () => {
  const G = game();
  G.inv.seed_turnip = 1;
  farm.plant(G, 0);
  const pos = helper(G, { x: farm.fits[0].x, z: farm.fits[0].z + 2 });
  farm.actOn(G, 0);
  assert.equal(farm._help.cheer, true);
  assert.equal(farm._help.slot, 0);
  const spot = farm.helpSpot(G);
  assert.ok(spot.z > farm.fits[0].z, 'in front of the planter, not in the aisle');
  walkTo(G, pos, spot, 3.3);
  assert.equal(farm._help, null);
  assert.equal(G.logs.filter((l) => l.startsWith('farm.together.')).length, 1);
});

test('she does not come over when far away, on another errand, staying, in Q form or in observation mode', () => {
  const G = game();
  G.inv.seed_turnip = 4;
  for (const s of [0, 1, 2, 3]) farm.plant(G, s);
  const cases = [
    (g) => { g.companion.pos.x += 30; },
    (g) => { g.catgirl.asked = true; },
    (g) => { g.companion.command = 'stay'; },
    (g) => { g.companion.form = 'qpet'; },
    (g) => { g.mode = 'observation'; },
  ];
  cases.forEach((tweak, i) => {
    helper(G, { x: farm.fits[0].x, z: farm.fits[0].z + 1 });
    G.mode = 'avatar';
    tweak(G);
    farm.actOn(G, i);
    assert.equal(farm._help, null, `case ${i}`);
  });
});

test('café shifts and shopping exclude farm help even after a switch to avatar mode', () => {
  const G = game();
  helper(G, { x: farm.fits[0].x, z: farm.fits[0].z + 1 });
  assert.equal(farm.canHelp(G), true);
  for (const task of ['cafeShift', 'shopping']) {
    farm.startHelp(G, 'water', 0);
    assert.ok(farm._help);
    G.catgirl[task] = {};
    assert.equal(farm.canHelp(G), false);
    farm.tickHelp(G, 1);
    assert.equal(farm._help, null);
    G.catgirl[task] = null;
  }
});

test('ripe crops are real plants: each shape is visibly taller than a sprout and the yard stays light', async () => {
  const [THREE, { createFarmView }] = await Promise.all([import('three'), import('../src/render/farm-view.js')]);
  const G = game();
  G.farm = farm;
  G.world3d = { refMode: true, ready: true, ref: { G: { world: { heightAt: () => 0 } } }, homeGroup: new THREE.Group() };
  const view = createFarmView(G.world3d);
  const crops = farm.crops.map((c) => c.id);
  const heightOf = (stageK) => {
    const now = farm.now(G);
    homestead.property.farm = crops.map((id, slot) => ({ slot, crop: id, growth: farm.crop(id).hours * stageK, wetUntil: 0, at: now, plantedAt: now, mulch: false }));
    view.sync(G, true);
    const g = view.mesh.geometry;
    g.computeBoundingBox();
    return { top: g.boundingBox.max.y, tris: g.attributes.position.count / 3 };
  };
  try {
    const sprout = heightOf(0.1);
    const ripe = heightOf(1);
    assert.ok(ripe.top - sprout.top > 0.15, `ripe plants stand well above sprouts (${(ripe.top - sprout.top).toFixed(2)} m)`);
    assert.ok(ripe.tris / crops.length < 9000, `a ripe planter stays under 9k triangles (${Math.round(ripe.tris / crops.length)})`);
  } finally {
    homestead.property.farm = [];
    view.mesh.geometry.dispose();
    view.mesh.material.dispose();
  }
});

test('the sculpted pumpkin is normalised to a 1 m fruit on the ground with its material roles', async () => {
  const [THREE, { pumpkinParts }] = await Promise.all([import('three'), import('../src/render/farm-view.js')]);
  const scene = new THREE.Group();
  const lod = new THREE.Group();
  lod.name = 'pumpkin_a_LOD1';
  lod.position.set(3, 2, 1);
  lod.scale.setScalar(0.5);
  scene.add(lod);
  lod.add(new THREE.Mesh(new THREE.SphereGeometry(0.4, 8, 6), Object.assign(new THREE.MeshStandardMaterial(), { name: 'fruit' })));
  const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.2), Object.assign(new THREE.MeshStandardMaterial(), { name: 'stalk' }));
  stalk.position.y = 0.45;
  lod.add(stalk);
  const parts = pumpkinParts(scene);
  assert.deepEqual(parts.map((p) => p.role).sort(), ['fruit', 'stalk']);
  const box = new THREE.Box3();
  for (const p of parts) { p.geometry.computeBoundingBox(); box.union(p.geometry.boundingBox); assert.equal(p.geometry.index, null); assert.ok(!p.geometry.attributes.uv); }
  assert.ok(Math.abs(box.min.y) < 1e-6, 'sits on y = 0');
  assert.ok(Math.abs(box.max.x - box.min.x - 1) < 1e-6, '1 m wide');
  assert.ok(Math.abs(box.max.x + box.min.x) < 1e-6 && Math.abs(box.max.z + box.min.z) < 1e-6, 'centred on its footprint');
  assert.equal(pumpkinParts(null), null);
});
