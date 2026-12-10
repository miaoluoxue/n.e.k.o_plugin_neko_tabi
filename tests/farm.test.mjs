// Yard farm: growth rules, planter fit on slopes, plant/water/harvest through the Property, and save round trip.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { cleanFarm, settlePlot, stageOf, pickSeed, plotFit, emptyPlot } from '../src/farm/grow.js';
import { farmSystem as farm } from '../src/farm/farm.js';
import { homesteadSystem as homestead } from '../src/homestead/homestead.js';
import { normalizeProperty } from '../src/homestead/property.js';
import { defaultSave, migrate } from '../src/core/save.js';
import { createEvents } from '../src/core/events.js';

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
  assert.deepEqual(p.farm, [{ slot: 2, crop: 'turnip', growth: 3, wetUntil: 9, at: 5, plantedAt: 4 }]);
  assert.deepEqual(cleanFarm(JSON.parse(JSON.stringify(p.farm))), p.farm);
});

test('her watering spots are clear of every planter, the cabin wall and the fence', () => {
  const G = game();
  G.mode = 'observation';
  G.companion = { pos: { x: 0, z: 0 } };
  G.catgirl = { activity: { id: 'garden', farm: true } };
  G.inv.seed_turnip = yard.plots.length;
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
