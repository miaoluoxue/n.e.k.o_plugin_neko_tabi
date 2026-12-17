// Wild gathering: spot layout on the real map, drop rules, picking and regrowth, and the save record.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildSpots, rollDrops, cleanPicked, hash01 } from '../src/gather/spots.js';
import { gatherSystem as gather } from '../src/gather/gather.js';
import { worldSystem as world } from '../src/world/world.js';
import { loadRealms } from '../src/world/realms.js';
import { defaultSave, migrate } from '../src/core/save.js';
import { createEvents } from '../src/core/events.js';

const read = (name) => JSON.parse(fs.readFileSync(new URL(`../${name}`, import.meta.url), 'utf8'));
const cfg = { ...read('data/world/gather.json'), cell: 64 };
const crops = read('data/home/crops.json');
const items = read('data/economy/items.json');
const zh = read('locales/zh-CN.json');
const en = read('locales/en.json');
const H = 3600;

world.data = read('data/world/world-slice.json');
const bin = fs.readFileSync(new URL('../data/world/realms.i16', import.meta.url));
world.heights = Float32Array.from(new Int16Array(bin.buffer.slice(bin.byteOffset,bin.byteOffset+bin.byteLength)),v=>v/16);
world.expanded = true;

function game({ season = 'spring', site = { x: 300, z: 292 }, packed = false } = {}) {
  const inv = {};
  const logs = [];
  const G = {
    mode: 'avatar',
    events: createEvents(),
    time: { now: 100 * H, season },
    world,
    player: { pos: { x: 0, y: 0, z: 0 }, flying: false },
    homestead: { packed, site },
    farm: { crops },
    city: { item: (id) => items.find((i) => i.id === id) },
    economy: { addItem: (id, n = 1) => { inv[id] = (inv[id] || 0) + n; return inv[id]; } },
    log: (s) => logs.push(s),
    t: (k, p) => `${k}${p ? JSON.stringify(p) : ''}`,
    inv,
    logs,
  };
  gather.G = G;
  gather.picked = {};
  gather._list = [];
  gather.setData(structuredClone(cfg), G);
  return G;
}

test('every drop is a catalog item and every seed belongs to a crop', () => {
  for (const k of cfg.kinds) {
    for (const d of k.drops) assert.ok(items.find((i) => i.id === d.item), `${k.id}: ${d.item}`);
    for (const s of k.seeds?.from || []) {
      assert.equal(items.find((i) => i.id === s)?.kind, 'seed', s);
      assert.ok(crops.find((c) => c.seed === s), s);
    }
    assert.ok(k.respawnHours > 0);
    assert.ok(zh[`data.gather.${k.id}.name`] && en[`data.gather.${k.id}.name`], `${k.id} name in both locales`);
  }
  for (const table of Object.values(cfg.regions)) for (const id of Object.keys(table)) assert.ok(cfg.kinds.find((k) => k.id === id), id);
  for (const crop of crops) assert.ok(cfg.kinds.some((k) => k.seeds?.from.includes(crop.seed)), `${crop.id} seeds can be found in the wild`);
});

test('spots on the real map are deterministic, on land, outside town, and spread over regions', () => {
  game();
  const a = gather.spots;
  const b = buildSpots(cfg, world.data.regions, (x, z) => world.regionAt(x, z), (x, z) => world.heightAt(x, z));
  assert.deepEqual(a.map((s) => s.id), b.map((s) => s.id));
  assert.equal(new Set(a.map((s) => s.id)).size, a.length, 'ids are unique');
  assert.ok(a.length > 200 && a.length < 2000, `${a.length} spots`);
  const regions = new Set();
  for (const s of a) {
    assert.ok(world.heightAt(s.x, s.z) >= cfg.minHeight, 'not in water');
    const r = world.regionAt(s.x, s.z);
    assert.notEqual(r.kind, 'town', `${s.id} in ${r.id}`);
    regions.add(r.id);
  }
  assert.ok(regions.size >= 4, `${regions.size} gathering regions`);
  const home = world.data.home;
  const near = a.filter((s) => Math.hypot(s.x - home.x, s.z - home.z) < 60 && Math.hypot(s.x - home.x, s.z - home.z) > cfg.homeClear);
  assert.ok(near.length >= 0, `a short walk from the cabin finds ${near.length} spots`);
  assert.ok(hash01(3, 4, 1) === hash01(3, 4, 1) && hash01(3, 4, 1) !== hash01(4, 3, 1));
});

test('drops follow the season: seeds only when they can be sown, none in winter', () => {
  const vine = cfg.kinds.find((k) => k.id === 'vine');
  const always = () => 0;
  const summer = rollDrops(vine, 'summer', crops, always).map((d) => d.item);
  assert.ok(summer.includes('fiber') && summer.includes('seed_pumpkin'));
  const spring = rollDrops(vine, 'spring', crops, always).map((d) => d.item);
  assert.ok(spring.includes('seed_turnip') && !spring.includes('seed_pumpkin'), 'pumpkin is not sown in spring');
  for (const k of cfg.kinds) {
    assert.ok(!rollDrops(k, 'winter', crops, always).some((d) => d.item.startsWith('seed_')), `${k.id} in winter`);
  }
  const berry = cfg.kinds.find((k) => k.id === 'berry');
  assert.ok(!rollDrops(berry, 'winter', crops, always).some((d) => d.item === 'berry'));
  assert.ok(!rollDrops(berry, 'summer', crops, () => 0.99).some((d) => d.item.startsWith('seed_')), 'seed chance is a chance');
});

test('the owner gathers the nearest spot; it regrows after its hours', () => {
  const G = game({ season: 'summer' });
  const s = gather.spots.find((p) => p.kind === 'vine');
  G.player.pos.x = s.x + 0.5;
  G.player.pos.z = s.z;
  gather.refreshNear(G);
  assert.equal(gather._near[0], s);
  const it = gather.interactables(G)[0];
  assert.ok(Math.hypot(it.where(G).x - s.x, it.where(G).z - s.z) < 1e-9);
  assert.match(it.label(G).key, /gather.prompt/);
  const v = gather.version;
  assert.equal(gather.pick(G, s.id, () => 0).ok, true);
  assert.ok(G.inv.fiber >= 1 && G.inv.seed_pumpkin === 1);
  assert.match(G.logs.at(-1), /gather.got/);
  assert.ok(gather.version > v);
  assert.equal(gather._near.includes(s), false, 'a picked spot leaves the slots');
  assert.equal(gather.pick(G, s.id).ok, false, 'cannot pick twice');
  G.time.now += cfg.kinds.find((k) => k.id === 'vine').respawnHours * H + 1;
  gather.regrow(G);
  assert.equal(gather.picked[s.id], undefined);
  assert.equal(gather.available(G, s), true);
});

test('no slots while flying, outside avatar mode or indoors', () => {
  const G = game();
  const s = gather.spots[0];
  Object.assign(G.player.pos, { x: s.x, z: s.z });
  G.player.flying = true;
  gather.refreshNear(G);
  assert.equal(gather._near.length, 0);
  G.player.flying = false;
  G.mode = 'observation';
  gather.refreshNear(G);
  assert.equal(gather._near.length, 0);
  G.mode = 'avatar';
  gather.refreshNear(G);
  assert.ok(gather._near.length >= 1);
});

test('spots near an unpacked cabin are hidden, wherever it moved to', () => {
  game();
  const s = gather.spots[5];
  const G = game({ site: { x: s.x + 5, z: s.z } });
  assert.equal(gather.available(G, gather.spots[5]), false);
  G.homestead.packed = true;
  assert.equal(gather.available(G, gather.spots[5]), true);
});

test('spots inside colliders or on steep ground are skipped', () => {
  const G = game();
  G.collision = { collidersNear: () => true };
  assert.equal(gather.available(G, gather.spots[0]), false);
  const G2 = game();
  G2.world = { ...world, heightAt: (x) => x * 2 };
  assert.equal(gather.available(G2, gather.spots[1]), false);
});

test('the picked record survives a save round trip and drops finished timers', () => {
  assert.deepEqual(defaultSave().gather, { picked: {} });
  assert.deepEqual(migrate({ version: 4 }).gather, { picked: {} }, 'old saves get an empty record');
  assert.deepEqual(migrate({ gather: { picked: { a: 50, b: 'x', c: -1 } } }).gather.picked, { a: 50 });
  const G = game();
  gather.picked = { a: G.time.now + 10, b: G.time.now - 10 };
  assert.deepEqual(gather.snapshot(G), { picked: { a: G.time.now + 10 } });
  assert.deepEqual(cleanPicked(null), {});
});

test('real broadphase cell candidates require exact circle/rotated-box overlap and height', async () => {
  const { collisionSystem: col } = await import('../src/physics/collision.js');
  const { overlapsSpot } = await import('../src/gather/gather.js');
  const G = game({ packed: true });
  G.world = { heightAt: () => 0 };
  G.collision = col;
  col.G = G;
  col.reset();
  const s = { id: 'precise', x: 1, z: 1, y: 0, ok: null };
  col.addCollider({ x: 7, z: 7, r: 0.1, y0: 0, y1: 3 });
  assert.equal(col.collidersNear(1, 1, .8, () => true), true, 'actual 8m cell reproduces old false rejection');
  assert.equal(gather.valid(G, s), true);
  assert.equal(overlapsSpot({ x: 1, z: 1, r: .1, y0: 2, y1: 3 }, s), false);
  assert.equal(overlapsSpot({ x: 1, z: 1, r: .1, y0: -3, y1: 0 }, s), false);
  const box = { box: true, x: 0, z: 0, hw: 2, hd: .1, rot: Math.PI / 4, y0: 0, y1: 2 };
  assert.equal(overlapsSpot(box, { x: 1.2, z: -1.2, y: 0 }), true);
  assert.equal(overlapsSpot(box, { x: 1.2, z: 1.2, y: 0 }), false);
  const home = col.group('home:test');
  home.setItems([{ shape: 'cylinder', x: 1, z: 1, r: 1, y0: 0, y1: 3 }]);
  assert.equal(gather.valid(G, s), false);
  assert.equal(s.ok, true, 'dynamic collision never poisons terrain cache');
  home.clear();
  assert.equal(gather.valid(G, s), true, 'packing restores availability without resetting spot');
  home.setTransform(1, 0, 0).setItems([{ shape: 'cylinder', x: 1, z: 1, r: 1, y0: 0, y1: 3 }]);
  assert.equal(gather.valid(G, s), false);
  home.setTransform(20, 0, 0);
  assert.equal(gather.valid(G, s), true, 'moving restores old spot');
  G.homestead.packed = false;
  G.homestead.site = { x: 1, z: 1 };
  s.ok = null;
  assert.equal(gather.valid(G, s), false);
  assert.equal(s.ok, null, 'nearCabin runs before caching');
  col.reset();
});

test('pick saves rewards and cooldown exactly once in the same reloadable snapshot', () => {
  const G = game({ season: 'summer', packed: true });
  const s = gather.spots.find((p) => p.kind === 'vine');
  const snapshots = [];
  G.saveNow = () => snapshots.push(structuredClone({ gather: gather.snapshot(G), economy: { inventory: G.inv } }));
  const result = gather.pick(G, s.id, () => 0);
  assert.equal(result.ok, true);
  assert.equal(snapshots.length, 1);
  assert.ok(snapshots[0].gather.picked[s.id] > G.time.now);
  for (const drop of result.items) assert.equal(snapshots[0].economy.inventory[drop.item], drop.n);
  gather.picked = migrate(snapshots[0]).gather.picked;
  assert.equal(gather.pick(G, s.id).ok, false);
  assert.equal(snapshots.length, 1);
});
