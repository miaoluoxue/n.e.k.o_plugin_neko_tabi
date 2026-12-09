// Frontend pure-logic tests: seasons, weather, catgirl decay and economy use.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { timeSystem as time } from '../src/time/time.js';
import { catgirlSystem as catgirl } from '../src/catgirl/catgirl.js';
import { economySystem as economy } from '../src/economy/economy.js';
import { combatSystem as combat, reactionOf } from '../src/combat/combat.js';
import { homesteadSystem as homestead } from '../src/homestead/homestead.js';
import { teleportSystem as teleport } from '../src/teleport/teleport.js';
import { locationOf, anchorOf, HOME_OFFSETS } from '../src/world/locations.js';
import { citySystem as city } from '../src/city/city.js';
import { citySystem as shop } from '../src/city/city.js';
import { interactSystem as interact } from '../src/interact/interact.js';
import { createEvents } from '../src/core/events.js';
import { bagRows } from '../src/ui/ui.js';
import { daylightMood, sunTimes, sunAltitudeAt } from '../src/world/daylight.js';
import { mapCenter, project, inWindow, nearbyRegions, nearbyMarks, arrowPoints } from '../src/ui/minimap.js';
import { boundsOf, worldToMap, mapToWorld, fitScale, viewOffset, clampView, markersOf } from '../src/ui/worldmap.js';
import { defaultSave, migrate, loadSave, hasCorruptSave, captureState, registerSaveProvider, resetSaveProviders } from '../src/core/save.js';
import { createCommands } from '../src/core/commands.js';
import { updateSystems, fixedUpdateSystems, lateUpdateSystems } from '../src/core/systems.js';
import { SETTINGS_DEFAULTS, settingsOf } from '../src/core/settings.js';
import { BroomAirTrail, wakeDrive } from '../src/render/broom-air-trail.js';
import { SOUNDS, LOOPS, MUSIC, pickVariant, stepSoundFor, moodFor, ambienceTargets } from '../src/audio/sounds.js';
import { collisionSystem as collision } from '../src/physics/collision.js';
import { companionSystem as companion } from '../src/companion/companion.js';
import { getActor, sameSpace, distance, trackActors, resetActorTracking } from '../src/core/actors.js';
import { prepareCabinShell, cabinLayerOf } from '../src/render/cabin-shell.js';
import { facingWalls, createRadiusCuller, createCutawayView } from '../src/render/cutaway-view.js';
import { interiorSystem as interior } from '../src/interior/interior.js';
import { roomOf } from '../src/homestead/property.js';
import { furnitureSystem as furniture } from '../src/furniture/furniture.js';
import { buildSpace, checkPlacement, snapToWall, snapYaw, collisionItems } from '../src/furniture/layout.js';
import { MagicFX } from '../src/render/magic-fx.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as THREE from 'three';

const DAY = 86400;
const calendar = JSON.parse(fs.readFileSync(fileURLToPath(new URL('../data/world/seasons.json', import.meta.url)), 'utf8'));
const teleports = JSON.parse(fs.readFileSync(fileURLToPath(new URL('../data/world/teleports.json', import.meta.url)), 'utf8'));
const discoveries = JSON.parse(fs.readFileSync(fileURLToPath(new URL('../data/world/discoveries.json', import.meta.url)), 'utf8'));
const shops = JSON.parse(fs.readFileSync(fileURLToPath(new URL('../data/economy/shops.json', import.meta.url)), 'utf8'));
const itemCatalog = JSON.parse(fs.readFileSync(fileURLToPath(new URL('../data/economy/items.json', import.meta.url)), 'utf8'));
const spellData = JSON.parse(fs.readFileSync(fileURLToPath(new URL('../data/combat/spells.json', import.meta.url)), 'utf8'));
const worldSlice = JSON.parse(fs.readFileSync(fileURLToPath(new URL('../data/world/world-slice.json', import.meta.url)), 'utf8'));
const terrainBuf = fs.readFileSync(fileURLToPath(new URL('../data/world/terrain.bin', import.meta.url)));
const terrain = new Float32Array(terrainBuf.buffer, terrainBuf.byteOffset, terrainBuf.byteLength / 4);

function worldHeightAt(x, z) {
  const { x0, z0 } = worldSlice.bounds;
  const fx = (x - x0) / worldSlice.step;
  const fz = (z - z0) / worldSlice.step;
  const i = Math.max(0, Math.min(worldSlice.width - 2, Math.floor(fx)));
  const j = Math.max(0, Math.min(worldSlice.height - 2, Math.floor(fz)));
  const tx = Math.max(0, Math.min(1, fx - i));
  const tz = Math.max(0, Math.min(1, fz - j));
  const a = terrain[j * worldSlice.width + i];
  const b = terrain[j * worldSlice.width + i + 1];
  const c = terrain[(j + 1) * worldSlice.width + i];
  const e = terrain[(j + 1) * worldSlice.width + i + 1];
  return (a * (1 - tx) + b * tx) * (1 - tz) + (c * (1 - tx) + e * tx) * tz;
}
const manifest = JSON.parse(fs.readFileSync(fileURLToPath(new URL('../assets/manifest.json', import.meta.url)), 'utf8'));
const modelColliders = JSON.parse(fs.readFileSync(fileURLToPath(new URL('../data/physics/model-colliders.json', import.meta.url)), 'utf8'));
const localeZh = JSON.parse(fs.readFileSync(fileURLToPath(new URL('../locales/zh-CN.json', import.meta.url)), 'utf8'));

function fakeGame() {
  return {
    time: {},
    events: { emit: () => {} },
    t: (key) => key,
    log: () => {},
  };
}

test('seasons rotate by seasonDays and wrap to spring', () => {
  const G = fakeGame();
  const step = calendar.seasonDays;
  time.calendar = calendar;
  time.weather = 'sunny';
  time.weatherUntil = DAY;
  for (const [day, season] of [[1, 'spring'], [1 + step, 'summer'], [1 + step * 2, 'autumn'], [1 + step * 3, 'winter'], [1 + step * 4, 'spring']]) {
    time.now = (day - 1) * DAY;
    time.sync(G);
    assert.equal(time.season, season);
    assert.equal(time.seasonDay, 1);
  }
});

test('sun times shift by season and altitude peaks at noon', () => {
  assert.ok(sunTimes('summer').rise < sunTimes('spring').rise);
  assert.ok(sunTimes('summer').set > sunTimes('spring').set);
  assert.ok(sunTimes('winter').rise > sunTimes('autumn').rise);
  assert.ok(sunAltitudeAt(12, 'spring') > 0.95);
  assert.ok(sunAltitudeAt(0, 'spring') < -0.5);
  assert.ok(Math.abs(sunAltitudeAt(sunTimes('winter').rise, 'winter')) < 0.02);
});

test('daylight mood is bright at noon and starry at midnight', () => {
  const noon = daylightMood({ secondsOfDay: 12 * 3600, weather: 'sunny' });
  assert.ok(noon.day > 0.95);
  assert.ok(noon.night < 0.02);
  assert.ok(noon.glow.opacity < 0.02);
  assert.equal(noon.phase, 'day');
  assert.equal(noon.shade.opacity, 0);

  const midnight = daylightMood({ secondsOfDay: 23 * 3600, weather: 'sunny' });
  assert.ok(midnight.night > 0.95);
  assert.ok(midnight.starOpacity > 0.9);
  assert.equal(midnight.phase, 'night');
  assert.ok(midnight.flat.top[0] < noon.flat.top[0]);
});

test('golden hour warms dawn and dusk, and weather cools them down', () => {
  const dawn = daylightMood({ secondsOfDay: 5.8 * 3600, weather: 'sunny' });
  const dusk = daylightMood({ secondsOfDay: 18.2 * 3600, weather: 'sunny' });
  assert.ok(dawn.golden > 0.3 && dusk.golden > 0.3);
  assert.ok(dawn.phase === 'dawn' || dawn.phase === 'twilight');
  assert.ok(dusk.phase === 'dusk' || dusk.phase === 'twilight');
  assert.ok(dawn.glow.opacity > 0.1);
  assert.ok(dawn.referenceWarmth > 0.5 && dusk.referenceWarmth > 0.5);
  assert.notDeepEqual(dawn.glow.rgb, dusk.glow.rgb);

  const storm = daylightMood({ secondsOfDay: 18.2 * 3600, weather: 'storm' });
  assert.equal(storm.glow.opacity, 0);
  assert.ok(storm.referenceWarmth < dusk.referenceWarmth - 0.2);
  assert.ok(storm.shade.opacity > dusk.shade.opacity);
  assert.equal(storm.starOpacity, 0);
});

test('weather shade keeps night dark and snow pale', () => {
  const nightRain = daylightMood({ secondsOfDay: 1 * 3600, weather: 'rain' });
  const nightClear = daylightMood({ secondsOfDay: 1 * 3600, weather: 'sunny' });
  assert.ok(nightRain.shade.opacity > nightClear.shade.opacity);
  assert.equal(nightRain.shade.blend, 'multiply');

  const noonSnow = daylightMood({ secondsOfDay: 12 * 3600, weather: 'snow' });
  assert.equal(noonSnow.shade.blend, 'screen');
  assert.ok(noonSnow.shade.opacity > 0.05);
  assert.ok(noonSnow.gray > 0);
});

test('sunset glow ramps smoothly into night', () => {
  const { set } = sunTimes('spring');
  let prev = daylightMood({ secondsOfDay: 15 * 3600, weather: 'sunny' });
  let peak = { at: 0, glow: -1 };
  for (let s = 15 * 3600 + 300; s <= 21 * 3600; s += 300) {
    const m = daylightMood({ secondsOfDay: s, weather: 'sunny' });
    assert.ok(Math.abs(m.glow.opacity - prev.glow.opacity) < 0.12, `glow jump at ${m.hour}`);
    assert.ok(Math.abs(m.night - prev.night) < 0.3, `night jump at ${m.hour}`);
    if (m.glow.opacity > peak.glow) peak = { at: m.hour, glow: m.glow.opacity };
    prev = m;
  }
  assert.equal(prev.phase, 'night');
  assert.ok(Math.abs(peak.at - set) < 0.9, `glow peak ${peak.at} vs sunset ${set}`);
});

test('weather pools follow seasons instead of a fixed chain', () => {
  const G = fakeGame();
  time.calendar = calendar;
  time.now = 5 * DAY + 12 * 3600;
  time.weather = 'sunny';
  time.weatherUntil = time.now;
  const spring = new Set();
  for (let i = 0; i < 300; i++) spring.add(time.rollWeather());
  assert.ok(spring.has('sunny'));
  assert.ok(spring.has('rain'));
  assert.ok(spring.has('wind'));
  assert.ok(spring.has('fog'));

  time.now = 23 * DAY + 12 * 3600;
  time.weather = 'sunny';
  time.weatherUntil = time.now;
  time.sync(G);
  assert.equal(time.season, 'winter');
  const winter = new Set();
  for (let i = 0; i < 300; i++) winter.add(time.rollWeather());
  assert.ok(winter.has('snow'));
  assert.ok(!winter.has('rain'));
  assert.equal(time.snapshot().season, time.season);
  assert.equal(G.time, time);
});

test('weather data defines intensity and seasonal pools only use known types', () => {
  for (const [id, def] of Object.entries(calendar.weather)) {
    for (const key of ['minHours', 'maxHours', 'cloud', 'rain', 'snow', 'wind', 'fog', 'lightning']) {
      assert.ok(Number.isFinite(Number(def[key])), `${id}.${key}`);
    }
  }
  assert.ok(calendar.weather.storm.lightning > 0);
  assert.ok(calendar.weather.blizzard.snow > 0.8);
  for (const season of calendar.seasons) {
    for (const id of Object.keys(season.weather)) assert.ok(calendar.weather[id], `${season.id} -> ${id}`);
  }
});

test('weather amount clamps and the forecast stays inside the current season', () => {
  const G = fakeGame();
  time.calendar = calendar;
  time.now = 5 * DAY + 3600;
  time.sync(G);
  time.weather = 'storm';
  const storm = time.weatherAmount();
  assert.equal(storm.cloud, 0.98);
  assert.equal(storm.rain, 1);
  assert.equal(storm.lightning, 1);
  time.nextWeather = 'snow';
  const next = time.rollWeather();
  assert.notEqual(next, 'snow', 'spring must not forecast winter snow');
  assert.equal(time.seasonWeight('snow'), 0);
  assert.ok(time.seasonWeight(next) > 0);
});

test('real-time tick advances and weather stays valid', () => {
  const G = fakeGame();
  time.calendar = calendar;
  time.now = 0;
  time.scale = 1;
  time.weather = 'sunny';
  time.weatherUntil = 10 * DAY;
  time.lastReal = Date.now() - 5000;
  time.update(G);
  assert.ok(time.now >= 4 && time.now < 7);
  time.advanceBy(7 * DAY, G);
  assert.ok(time.weatherUntil > time.now);
  assert.equal(time.day, 8);
});

test('catgirl catches up with real seconds and uses full decay step', () => {
  const G = fakeGame();
  catgirl.needs = { hunger: 100, energy: 100, mood: 100, hygiene: 100, social: 100 };
  catgirl.relationship = { trust: 10, intimacy: 5 };
  catgirl.activities = [];
  catgirl.activity = null;
  catgirl.catchUp(G, 3600);
  assert.ok(Math.abs(catgirl.needs.hunger - 94.24) < 1e-9);
  assert.ok(Math.abs(catgirl.needs.energy - 95.68) < 1e-9);
});

test('food and gifts consume inventory and change catgirl state', () => {
  const G = fakeGame();
  G.events.emit = () => {};
  G.catgirl = catgirl;
  G.city = {
    item: (id) => ({
      bread: { id: 'bread', name: '面包', kind: 'food', needs: { hunger: 20 } },
      ribbon: { id: 'ribbon', name: '蓝丝带', kind: 'gift', needs: { mood: 10 }, relationship: { intimacy: 2 } },
    })[id] || null,
  };
  catgirl.needs = { hunger: 40, energy: 50, mood: 50, hygiene: 60, social: 40 };
  catgirl.relationship = { trust: 10, intimacy: 5 };
  economy.coins = 20;
  economy.inventory = { bread: 1, ribbon: 1 };
  assert.equal(economy.useItem(G, 'bread').mode, 'feed');
  assert.equal(catgirl.needs.hunger, 60);
  assert.equal(economy.useItem(G, 'ribbon').mode, 'gift');
  assert.equal(catgirl.relationship.intimacy, 8);
  assert.equal(economy.useItem(G, 'bread').reason, 'empty');
});

test('item catalog defines descriptions and resale values for every entry', () => {
  const ids = new Set();
  for (const item of itemCatalog) {
    assert.ok(item.id && !ids.has(item.id), `unique id ${item.id}`);
    ids.add(item.id);
    assert.ok(['food', 'gift', 'material', 'furniture'].includes(item.kind), `${item.id}.kind`);
    assert.ok(Number.isFinite(item.price) && item.price >= 0, `${item.id}.price`);
    assert.ok(Number.isFinite(item.sell) && item.sell >= 0, `${item.id}.sell`);
    assert.ok(item.desc && item.desc.length > 0, `${item.id}.desc`);
  }
  assert.ok(ids.has('wood'));
  assert.ok(itemCatalog.find((item) => item.id === 'wood').sell > 0);
});

test('selling removes one item and pays its resale price', () => {
  const emitted = [];
  const G = fakeGame();
  G.events = { emit: (name, payload) => emitted.push([name, payload]) };
  G.log = () => {};
  G.city = {
    item: (id) => ({ wood: { id: 'wood', name: '木料', price: 4, sell: 2, kind: 'material' }, key: { id: 'key', name: '钥匙', price: 0, sell: 0, kind: 'key' } })[id] || null,
  };
  economy.coins = 10;
  economy.inventory = { wood: 2, key: 1 };
  const result = economy.sellItem(G, 'wood', 'general');
  assert.equal(result.ok, true);
  assert.equal(result.price, 2);
  assert.equal(economy.coins, 12);
  assert.equal(economy.count('wood'), 1);
  assert.deepEqual(emitted.map(([name]) => name), ['economy:sell']);
  assert.equal(economy.sellItem(G, 'key').ok, false);
  assert.equal(economy.sellItem(G, 'wood').ok, true);
  assert.equal(economy.sellItem(G, 'wood').ok, false);
});

test('bag groups materials after gifts and exposes resale hints', () => {
  const t = (key, vars) => (vars ? key + JSON.stringify(vars) : key);
  const G = {
    t,
    economy: { inventory: { wood: 2, flower: 1, bread: 3 }, sellValue: (item) => item.sell || 0 },
    city: {
      items: [
        { id: 'bread', name: '面包', kind: 'food', price: 8, sell: 4, desc: '主食', needs: { hunger: 20 } },
        { id: 'flower', name: '小花', kind: 'gift', price: 4, sell: 2, desc: '礼物' },
        { id: 'wood', name: '木料', kind: 'material', price: 4, sell: 2, desc: '材料' },
      ],
      item: (id) => G.city.items.find((item) => item.id === id) || null,
    },
  };
  const rows = bagRows(G);
  assert.deepEqual(rows.map((row) => row.id), ['bread', 'flower', 'wood']);
  assert.equal(rows[2].sell, 2);
  assert.equal(rows[2].desc, '材料');
});

test('spellbook ships eight elements with small and big forms', () => {
  assert.deepEqual(spellData.elements, ['fire', 'water', 'ice', 'wind', 'thunder', 'earth', 'sun', 'moon']);
  const locale = JSON.parse(fs.readFileSync(fileURLToPath(new URL('../locales/zh-CN.json', import.meta.url)), 'utf8'));
  for (const id of spellData.elements) {
    const spell = spellData.spells[id];
    assert.ok(spell, `missing ${id}`);
    assert.equal(spell.element, id);
    assert.match(spell.color, /^#[0-9a-f]{6}$/i);
    assert.ok(spell.glyph);
    assert.ok(spell.small.cost > 0 && spell.small.cooldown > 0 && spell.small.power > 0);
    assert.ok(spell.big.cost > 0 && spell.big.cooldown > 0);
    assert.ok(locale[`spell.${id}.name`] && locale[`spell.${id}.desc`] && locale[`spell.${id}.big`]);
  }
  assert.ok(spellData.spells.ice.small.pierce > 0);
  assert.ok(spellData.spells.sun.big.perSec > 0);
});

test('moon bubble zone keeps its lattice and updates without throwing', () => {
  const fx = Object.create(MagicFX.prototype);
  const shell = { rotation: { x: 0, y: 0 } };
  const lattice = { rotation: { x: 0, y: 0 } };
  const motes = { rotation: { y: 0 } };
  fx.zones = [{
    type: 'bubble', group: { position: { x: 0, y: 2, z: 0 }, traverse() {} },
    shell, lattice, motes, pos: { x: 0, y: 2, z: 0 },
    radius: 4, age: 0, dur: 5, tick: 1, color: '#dbe8ff',
  }];
  assert.doesNotThrow(() => fx.updateZones(0.1));
  assert.ok(lattice.rotation.y < 0);
});

test('element reactions follow wet, frozen and burning states', () => {
  assert.equal(reactionOf('fire', { wet: true }), 'steam');
  assert.equal(reactionOf('fire', { frozen: true }), 'melt');
  assert.equal(reactionOf('fire', { flammable: true }), 'ignite');
  assert.equal(reactionOf('ice', { wet: true }), 'freeze');
  assert.equal(reactionOf('ice', { burning: true }), 'extinguish');
  assert.equal(reactionOf('thunder', { wet: true }), 'conduct');
  assert.equal(reactionOf('earth', { frozen: true }), 'shatter');
  assert.equal(reactionOf('wind', { burning: true }), 'fan');
  assert.equal(reactionOf('water', { burning: true }), 'steam');
  assert.equal(reactionOf('moon', { wet: true }), null);
});

test('casting spends mana, sets cooldown and starts the sun beam', async () => {
  combat.active = new Set();
  combat.cooldowns = {};
  const G = fakeGame();
  G.state = { combat: { selected: 'fire', mana: 60 } };
  G.commands = { register() {} };
  G.audio = { play() {} };
  G.events = { emit() {}, on() {} };
  G.mode = 'avatar';
  let casts = 0;
  G.world3d = { ready: true, addShake() {}, magic: { burst() {} }, castSpell: () => { casts++; return { alive: true, stop() {} }; } };
  await combat.init(G);
  assert.equal(combat.selected, 'fire');
  assert.equal(combat.mana, 60);
  assert.equal(combat.cast(G, 'fire', 'small'), true);
  assert.equal(casts, 1);
  assert.ok(combat.mana < 60);
  assert.ok(combat.cooldownLeft('fire', 'small') > 0);
  assert.equal(combat.cast(G, 'nope'), false);

  combat.mana = 100;
  combat.cooldowns = {};
  assert.equal(combat.cast(G, 'sun', 'big'), true);
  assert.ok(combat.beam?.alive);
  combat.stopBeam();
  assert.equal(combat.beam, null);
  assert.equal(combat.snapshot().selected, 'fire');
});

test('burning advances, burns out and rain blocks ignition', () => {
  const G = fakeGame();
  G.time = { weather: 'sunny' };
  const calls = [];
  const reactor = {
    pos: { x: 0, y: 0, z: 0 }, height: 5, material: 'wood',
    burning: 0, wet: 0, frozen: 0, shocked: 0, chilled: 0, muddy: 0,
    on: { ignite: () => calls.push('ignite'), burnTick: () => {}, burnout: () => calls.push('burnout') },
  };
  combat.active = new Set();
  assert.equal(combat.ignite(G, reactor, 1), true);
  assert.ok(reactor.burning > 0);
  assert.deepEqual(calls, ['ignite']);
  combat.updateStatuses(G, reactor.burning + 0.1);
  assert.equal(reactor.burning, 0);
  assert.equal(reactor.charred, true);
  assert.ok(calls.includes('burnout'));

  const dry = { ...reactor, burning: 0, charred: false, on: {} };
  combat.soak(G, dry, 8);
  assert.ok(dry.wet > 0);
  assert.equal(combat.ignite(G, dry, 1), false);

  G.time.weather = 'rain';
  const rainy = { ...reactor, burning: 0, wet: 0, frozen: 0, charred: false, on: {} };
  assert.equal(combat.ignite(G, rainy, 1), false);
});

test('felling pays wood once and emits the event', () => {
  const added = [];
  const emitted = [];
  const G = fakeGame();
  G.economy = { addItem: (id, n) => { added.push([id, n]); return n; } };
  G.events = { emit: (name, payload) => emitted.push([name, payload]) };
  G.t = (key, vars) => (vars ? key + JSON.stringify(vars) : key);
  const reactor = { pos: { x: 12, z: 34 }, height: 8 };
  combat.onFelled(G, reactor, { element: 'fire' });
  assert.deepEqual(added.map(([id]) => id), ['wood']);
  assert.ok(added[0][1] >= 1);
  assert.equal(emitted[0][0], 'flora:felled');
  assert.equal(emitted[0][1].wood, added[0][1]);
  combat.onFelled(G, reactor, { element: 'fire' });
  assert.equal(added.length, 1);
});

test('catgirl prefers seasonal activities and avoids snow outdoors', () => {
  const G = fakeGame();
  catgirl.needs = { hunger: 70, energy: 70, mood: 70, hygiene: 70, social: 70 };
  catgirl.activity = null;
  const garden = { id: 'garden', tags: ['outdoor'], needs: { mood: 6 }, seasons: ['spring', 'summer'] };
  G.time = { season: 'spring', band: 'noon', weather: 'sunny' };
  const spring = catgirl.score(garden, G);
  G.time = { season: 'winter', band: 'noon', weather: 'sunny' };
  const winter = catgirl.score(garden, G);
  assert.ok(spring > winter);
  G.time = { season: 'spring', band: 'noon', weather: 'snow' };
  assert.ok(catgirl.score(garden, G) < spring);
});

test('catgirl does not pick again the activity she just finished', () => {
  const G = fakeGame();
  G.time = { now: 0, band: 'noon', weather: 'sunny', season: 'spring' };
  catgirl.needs = { hunger: 100, energy: 100, mood: 100, hygiene: 100, social: 100 };
  catgirl.activity = null;
  catgirl.recent = [{ id: 'breakfast', name: '吃早餐', at: 0 }];
  const breakfast = { id: 'breakfast', name: '吃早餐', base: 9, duration: 600, needs: { hunger: 20 } };
  const bath = { id: 'bath', name: '洗澡', base: 3, duration: 600, needs: { hygiene: 10 } };
  catgirl.activities = [breakfast, bath];
  catgirl.choose(G);
  assert.equal(catgirl.activity.id, 'bath');
  catgirl.activity = null;
  catgirl.recent = [{ id: 'breakfast', name: '吃早餐', at: 0 }];
  catgirl.activities = [breakfast];
  catgirl.choose(G);
  assert.equal(catgirl.activity.id, 'breakfast', 'a single candidate is still allowed to repeat');
  catgirl.activities = [];
  catgirl.activity = null;
  catgirl.recent = [];
});

test('breakfast only wins inside the morning band', () => {
  const G = fakeGame();
  const activities = JSON.parse(fs.readFileSync(fileURLToPath(new URL('../data/catgirl/activities.json', import.meta.url)), 'utf8'));
  const breakfast = activities.find((a) => a.id === 'breakfast');
  const snack = activities.find((a) => a.id === 'snack');
  assert.ok(breakfast && snack, 'breakfast and the daytime meal both exist');
  G.time = { season: 'spring', weather: 'sunny', band: 'morning' };
  const morning = catgirl.score(breakfast, G);
  G.time = { season: 'spring', weather: 'sunny', band: 'noon' };
  const noon = catgirl.score(breakfast, G);
  assert.ok(morning - noon > 20, 'leaving the morning band costs more than a full meal of hunger');
  assert.equal(snack.tags.includes('day'), true, 'the daytime meal is available outside the morning');
});

test('rain brings her back inside and favors window activities', () => {
  const G = fakeGame();
  const logs = [];
  G.log = (text) => logs.push(text);
  G.t = (key, vars) => (vars ? `${key}:${Object.values(vars).join('/')}` : key);
  G.time = { now: 0, band: 'afternoon', season: 'spring', weather: 'sunny' };
  catgirl.needs = { hunger: 70, energy: 70, mood: 70, hygiene: 70, social: 70 };
  catgirl.activity = null;
  catgirl._wetAt = 0;

  const walk = { id: 'walk_meadow', name: '去草甸散步', location: 'meadow', duration: 1800, needs: {}, tags: ['outdoor', 'day'] };
  const window = { id: 'rain_window', name: '在窗边看雨', location: 'home_living', duration: 1200, needs: {}, tags: ['home', 'calm'], weather: ['rain', 'fog'] };
  catgirl.activities = [walk, window];

  const dryWindow = catgirl.score(window, G);
  const dryWalk = catgirl.score(walk, G);
  G.time.weather = 'rain';
  const wetWindow = catgirl.score(window, G);
  const wetWalk = catgirl.score(walk, G);
  assert.ok(wetWindow > wetWalk);
  assert.ok(wetWindow > dryWindow);
  assert.ok(wetWalk < dryWalk);

  catgirl.activity = walk;
  catgirl.location = 'meadow';
  assert.equal(catgirl.checkWeather(G), true);
  assert.ok(logs[0].startsWith('log.catgirlRain'));
  assert.equal(catgirl._wetAt, 0);
  assert.notEqual(catgirl.activity?.id, 'walk_meadow');
  assert.ok(catgirl.score(walk, G) < catgirl.score(window, G));

  G.time.weather = 'sunny';
  catgirl.activity = { id: 'garden', name: '浇花', location: 'yard', tags: ['outdoor'], needs: {} };
  assert.equal(catgirl.checkWeather(G), false);
  assert.ok(catgirl.activity);
});

test('unpacking the cabin moves catgirl home spots and the home gate', () => {
  const G = fakeGame();
  const gate = [];
  G.world = { heightAt: () => 0, isWater: () => false, inBounds: () => true, regionAt: () => ({ name: '花甸' }) };
  G.teleport = { moveHomeGate: (g, x, z) => gate.push([x, z]) };
  G.catgirl = catgirl;
  catgirl.location = 'home_living';
  catgirl.homeSite = { x: 300, z: 292 };
  homestead.load({ packed: true, site: { x: 300, z: 292, yaw: 0 } });

  assert.equal(homestead.unpack(G, 140, 300).ok, true);
  assert.deepEqual(homestead.site, { x: 140, z: 300, yaw: 0 });
  assert.deepEqual(catgirl.position(), { x: 140.5, z: 298.5, floor: '1F' });
  assert.deepEqual(gate, [[140, 300]]);

  G.world.isWater = (x) => x < 150;
  assert.equal(homestead.unpack(G, 120, 400).ok, false);
  assert.deepEqual(homestead.site, { x: 140, z: 300, yaw: 0 });
  assert.deepEqual(gate, [[140, 300]]);
});

test('the home gate follows the cabin across a save and reload', async () => {
  const nodes = [
    { id: 'home_gate', name: '家门', x: 312, z: 312 },
    { id: 'town_gate', name: '灯镇', x: 205, z: -110 },
  ];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => ({ ok: true, json: async () => JSON.parse(JSON.stringify(nodes)) });
  try {
    await teleport.init({ state: { homestead: { packed: false, site: { x: 140, z: 300, yaw: 0 } } } });
    const gate = teleport.nodes.find((n) => n.id === 'home_gate');
    assert.deepEqual([gate.x, gate.z], [152, 320]);
    assert.deepEqual(
      [teleport.nodes.find((n) => n.id === 'town_gate').x, teleport.nodes.find((n) => n.id === 'town_gate').z],
      [205, -110],
      'other nodes stay where the data puts them',
    );

    await teleport.init({ state: { homestead: { packed: true, site: { x: 140, z: 300, yaw: 0 } } } });
    assert.deepEqual(
      [teleport.nodes.find((n) => n.id === 'home_gate').x, teleport.nodes.find((n) => n.id === 'home_gate').z],
      [312, 312],
      'a packed cabin leaves the gate at its data position',
    );

    await teleport.init({ state: { homestead: { packed: false, site: { x: 300, z: 292, yaw: 0 } } } });
    assert.deepEqual(
      [teleport.nodes.find((n) => n.id === 'home_gate').x, teleport.nodes.find((n) => n.id === 'home_gate').z],
      [312, 312],
      'the starter site matches the data position',
    );
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('idea cooldown counts game seconds instead of frames', () => {
  const G = fakeGame();
  G.time = { now: 0, band: 'afternoon' };
  catgirl.activities = [{ id: 'read', name: '看书', duration: 600, needs: {} }];
  catgirl.activity = null;
  catgirl.recent = [];
  catgirl.relationship = { trust: 10, intimacy: 20 };
  catgirl.idea = null;
  catgirl.together = null;
  catgirl.ideas = [];
  catgirl._idea = 1;
  catgirl.tickIdea(G, 0.5);
  assert.equal(catgirl.idea, null);
  catgirl.tickIdea(G, 0.6);
  assert.ok(catgirl.idea);
  catgirl.idea = null;
  catgirl.activities = [];
});

test('catgirl leads the way to an undiscovered region and comes back home', () => {
  const G = fakeGame();
  G.time = { now: 0 };
  G.mode = 'observation';
  G.homestead = { site: { x: 300, z: 292 } };
  catgirl.homeSite = { x: 300, z: 292 };
  G.world = {
    discoveries: [{ id: 'meadow', name: '花甸', reward: 8 }],
    discovered: new Set(),
    data: { regions: [{ id: 'meadow', x: 170, z: 285, r: 92 }] },
    inBounds: () => true,
    isWater: () => false,
    heightAt: () => 0,
  };
  catgirl.location = 'home_living';
  catgirl.activity = null;
  catgirl.activities = [];
  catgirl._wetAt = 0;

  G.mode = 'avatar';
  assert.equal(catgirl.guide(G).reply, 'reply.guideAvatar');
  G.mode = 'observation';
  G.world.discovered.add('meadow');
  assert.equal(catgirl.guide(G).reply, 'reply.guideAll');
  G.world.discovered.clear();

  assert.equal(catgirl.guide(G).ok, true);
  assert.equal(catgirl.trip.id, 'meadow');
  for (let i = 0; i < 400 && catgirl.tripPhase === 'out'; i++) catgirl.update(G, 0.1);
  assert.equal(catgirl.tripPhase, 'stay');
  assert.ok(Math.hypot(catgirl.position().x - 170, catgirl.position().z - 285) < 5);

  catgirl.tripUntil = -1;
  for (let i = 0; i < 800 && catgirl.trip; i++) catgirl.update(G, 0.1);
  assert.equal(catgirl.trip, null);
  assert.ok(Math.hypot(catgirl.position().x - 300, catgirl.position().z - 292) < 20);
});

test('shops only trade inside their opening hours', () => {
  const shops = JSON.parse(fs.readFileSync(fileURLToPath(new URL('../data/economy/shops.json', import.meta.url)), 'utf8'));
  const general = shops.find((s) => s.id === 'general');
  const stall = shops.find((s) => s.id === 'traveling');
  const at = (shop, hour) => city.isOpen(shop, { time: { secondsOfDay: hour * 3600 } });
  assert.equal(at(general, 7.9), false);
  assert.equal(at(general, 8), true);
  assert.equal(at(general, 19.9), true);
  assert.equal(at(general, 20), false);
  assert.equal(at(stall, 2), false);
  assert.equal(at(stall, 6), true);
});

test('shop stock is limited per day and comes back on the next day', () => {
  const G = fakeGame();
  G.time = { day: 3 };
  G.city = shop;
  shop.shops = JSON.parse(fs.readFileSync(fileURLToPath(new URL('../data/economy/shops.json', import.meta.url)), 'utf8'));
  shop.sold = {};
  shop.day = G.time.day;
  const general = shop.shops.find((s) => s.id === 'general');
  assert.equal(shop.remaining(general, 'ribbon'), 1);
  assert.equal(shop.take(general, 'ribbon'), true);
  assert.equal(shop.remaining(general, 'ribbon'), 0);
  assert.equal(shop.take(general, 'ribbon'), false);
  assert.equal(shop.remaining(general, 'bread'), 6);
  G.time.day = 4;
  shop.update(G);
  assert.equal(shop.remaining(general, 'ribbon'), 1);
  assert.equal(shop.remaining(general, 'bread'), 6);
});

test('shop stock is saved with the city state', () => {
  shop.shops = [{ id: 'general' }];
  shop.sold = { general: { ribbon: 1 } };
  shop.day = 3;
  const state = captureState({
    state: {},
    mode: 'observation',
    time: { lastReal: 1, snapshot: () => ({}) },
    city: shop,
  });
  assert.deepEqual(state.city.sold.general, { ribbon: 1 });
  assert.equal(state.city.day, 3);
  const migrated = migrate(state);
  assert.deepEqual(migrated.city.sold.general, { ribbon: 1 });
});

test('world3d wreck records survive save migration and stay numeric', () => {
  assert.deepEqual(defaultSave().world3d.wreck, []);
  const migrated = migrate({ world3d: { wreck: [5734, 5559, 2, 1367, 'bad', null] } });
  assert.deepEqual(migrated.world3d.wreck, [5734, 5559, 2, 1367]);
  resetSaveProviders();
  registerSaveProvider('world3d', { snapshot: () => ({ wreck: [1, 2, 3, 4] }) });
  const state = captureState({ state: {}, mode: 'observation', time: { lastReal: 1, snapshot: () => ({}) } });
  assert.deepEqual(state.world3d.wreck, [1, 2, 3, 4]);
  resetSaveProviders();
});

test('bag lists owned items in food-then-gift order with effects', () => {
  const t = (key, vars) => (vars ? key + JSON.stringify(vars) : key);
  const city = {
    items: [
      { id: 'bread', name: '面包', kind: 'food', needs: { hunger: 20 } },
      { id: 'ribbon', name: '蓝丝带', kind: 'gift', needs: { mood: 10 } },
      { id: 'flower', name: '小花', kind: 'gift', needs: { mood: 6 } },
    ],
    item: (id) => city.items.find((i) => i.id === id) || null,
  };
  const rows = bagRows({ t, economy: { inventory: { flower: 2, ribbon: 1, bread: 3, ghost: 2 } }, city });
  assert.deepEqual(rows.map((r) => r.id), ['bread', 'ribbon', 'flower']);
  assert.equal(rows[0].count, 3);
  assert.equal(rows[0].effect, 'need.hunger+20');
  assert.equal(rows[1].effect, 'need.mood+10');
  assert.deepEqual(bagRows({ t, economy: { inventory: {} }, city }), []);
});

test('save keeps spell selection and leaves the mana cap to combat', () => {
  assert.deepEqual(defaultSave().combat, { selected: 'fire', mana: 100 });
  const migrated = migrate({ combat: { selected: 'moon', mana: 240 } });
  assert.equal(migrated.combat.selected, 'moon');
  assert.equal(migrated.combat.mana, 240);
  const bad = migrate({ combat: { selected: 7, mana: 'x' } });
  assert.equal(bad.combat.selected, 'fire');
  assert.equal(bad.combat.mana, 100);
});

test('minimap centres on the player and keeps nearby marks in view', () => {
  const size = 168;
  const center = { x: 300, z: 292 };
  const mid = project(300, 292, center, size);
  assert.equal(Math.round(mid.x), size / 2);
  assert.equal(Math.round(mid.y), size / 2);
  const ahead = project(300, 292 + 100, center, size);
  assert.ok(ahead.y > mid.y, 'larger z must draw lower on the map');
  const side = project(300 + 280, 292, center, size);
  assert.ok(Math.abs(side.x - size) < 1, 'half a span reaches the right edge');
  assert.equal(inWindow(300, 292, center), true);
  assert.equal(inWindow(300, 292 + 400, center), false);
  const G = {
    mode: 'avatar',
    player: { pos: { x: 205, z: -125 } },
    world: { data: { home: { x: 300, z: 292 }, regions: [
      { id: 'town', name: '灯镇', x: 205, z: -125, r: 80, kind: 'town' },
      { id: 'east_shore', name: '东岸', x: 690, z: 60, r: 70, kind: 'grass' },
    ] } },
    teleport: { nodes: [{ id: 'town_gate', x: 205, z: -110, unlocked: true }] },
    city: { shops: [{ id: 'general', x: 196, z: -104 }], isOpen: () => true },
  };
  assert.deepEqual(mapCenter(G), { x: 205, z: -125 });
  assert.deepEqual(nearbyRegions(G, { x: 205, z: -125 }).map((r) => r.id), ['town']);
  assert.deepEqual(nearbyMarks(G, { x: 205, z: -125 }).map((m) => m.kind), ['gate', 'shop']);
  assert.deepEqual(mapCenter({ mode: 'observation', companion: { pos: { x: 10, y: 0, z: 20 } } }), { x: 10, z: 20 });
});

test('the minimap arrow points where the player looks', () => {
  const size = 168;
  const mid = size / 2;
  const down = arrowPoints(0, size);
  assert.ok(down.tip.y > mid + 5, 'yaw 0 looks toward +z, which is down on the map');
  assert.ok(Math.abs(down.tip.x - mid) < 1e-9);
  const right = arrowPoints(Math.PI / 2, size);
  assert.ok(right.tip.x > mid + 5, 'yaw +90° looks toward +x, which is right on the map');
  const up = arrowPoints(Math.PI, size);
  assert.ok(up.tip.y < mid - 5, 'yaw 180° looks toward -z, which is up on the map');
  assert.ok(down.left.x < mid - 3 && down.right.x > mid + 3, 'the arrow keeps a left and a right wing');
});

test('outdoor activities can end with a small gift in the inventory', () => {
  const G = fakeGame();
  G.city = { item: (id) => ({ flower: { id: 'flower', name: '小花' }, berry: { id: 'berry', name: '莓果' } })[id] || null };
  G.economy = { addItem: (id, n) => { G.economy.added = [id, n]; return n; } };
  catgirl.relationship = { trust: 10, intimacy: 5 };
  catgirl.needs = { hunger: 70, energy: 70, mood: 70, hygiene: 70, social: 70 };

  const rnd = Math.random;
  try {
    Math.random = () => 0.99;
    assert.equal(catgirl.bringGift(G, { id: 'walk_meadow', location: 'meadow', tags: ['outdoor', 'day'] }), null);
    Math.random = () => 0;
    assert.equal(catgirl.bringGift(G, { id: 'read', location: 'home_living', tags: ['home'] }), null);
    assert.deepEqual(G.economy.added, undefined);
    assert.equal(catgirl.bringGift(G, { id: 'sit_lake', location: 'lake', tags: ['outdoor'] }), 'berry');
    assert.deepEqual(G.economy.added, ['berry', 1]);
  } finally {
    Math.random = rnd;
  }
});

test('time writes weather and season changes into the journal', () => {
  const G = fakeGame();
  const lines = [];
  G.log = (text) => lines.push(text);
  time.calendar = calendar;
  time.scale = 1;
  time.now = 6 * 3600;
  time.weather = 'sunny';
  time.weatherUntil = time.now + 2 * 3600;
  delete time._weather;
  delete time._season;
  time.sync(G);
  time.announce(G);
  assert.deepEqual(lines, [], 'loading the game must not announce the starting weather');
  time.advanceBy(3 * 3600, G);
  assert.deepEqual(lines, ['log.weather'], 'a weather roll should be written once');
  assert.notEqual(time.weather, 'sunny');
  lines.length = 0;
  time.weather = 'sunny';
  time.weatherUntil = time.now + 10 * DAY;
  time.sync(G);
  time.announce(G);
  lines.length = 0;
  time.now = calendar.seasonDays * DAY - 60;
  time.weatherUntil = time.now + 10 * DAY;
  time.sync(G);
  time.advanceBy(120, G);
  assert.deepEqual(lines, ['log.season'], 'crossing a season boundary should be written once');
  assert.equal(time.season, 'summer');
});

test('offline catch-up updates weather silently', () => {
  const G = fakeGame();
  const lines = [];
  G.log = (text) => lines.push(text);
  time.calendar = calendar;
  time.now = 5 * DAY;
  time.weather = 'sunny';
  time._weather = 'sunny';
  time._season = time.season;
  time.muted = true;
  time.weather = 'rain';
  time.announce(G);
  assert.deepEqual(lines, []);
  assert.equal(time._weather, 'rain');
  time.muted = false;
});

test('settings defaults merge with saved display and picture options', () => {
  const G = { state: { settings: { quality: 'low', autoFade: true } } };
  const settings = settingsOf(G);
  assert.equal(settings.quality, 'low');
  assert.equal(settings.autoFade, true);
  assert.equal(settings.hudOpacity, SETTINGS_DEFAULTS.hudOpacity);
  assert.equal(settings.fov, SETTINGS_DEFAULTS.fov);
  const migrated = migrate({ settings: { quality: 'med', shadows: false } });
  assert.equal(migrated.settings.quality, 'med');
  assert.equal(migrated.settings.shadows, false);
  assert.equal(migrated.settings.timeScale, 1);
});

test('save migration deep-merges nested sections and keeps world flags', () => {
  const save = defaultSave();
  assert.deepEqual(save.world.discovered, []);
  assert.deepEqual(save.world.flags, {});
  const migrated = migrate({
    economy: { coins: 12, inventory: { bread: 2 } },
    world: { discovered: ['town'], flags: { first_home: true } },
    homestead: { site: { x: 42 } },
    teleport: { unlocked: ['town_gate', 7] },
  });
  assert.equal(migrated.economy.coins, 12);
  assert.deepEqual(migrated.world.discovered, ['town']);
  assert.equal(migrated.world.flags.first_home, true);
  assert.equal(migrated.homestead.site.x, 42);
  assert.equal(migrated.homestead.site.z, 292);
  assert.deepEqual(migrated.teleport.unlocked, ['town_gate']);
  assert.equal(migrated.version, 4);
});

test('save providers own their sections without editing the save core', () => {
  resetSaveProviders();
  const off = registerSaveProvider('furniture', { snapshot: () => [{ id: 'bed' }] });
  const state = captureState({
    state: { version: 2, catgirl: null },
    mode: 'avatar',
    time: { lastReal: 123 },
    reportError: () => {},
  });
  assert.equal(state.version, 4);
  assert.equal(state.lastSeen, 123);
  assert.deepEqual(state.furniture, [{ id: 'bed' }]);
  off();
  resetSaveProviders();
});

test('corrupt saves are backed up instead of silently replaced', () => {
  const store = new Map();
  const previous = globalThis.localStorage;
  globalThis.localStorage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => { store.set(key, String(value)); },
    removeItem: (key) => { store.delete(key); },
    key: (index) => [...store.keys()][index] ?? null,
    get length() { return store.size; },
  };
  try {
    store.set('nekotabi.save.v2', '{broken');
    const save = loadSave();
    assert.equal(save.version, 4);
    assert.equal(hasCorruptSave(), true);
    assert.ok([...store.keys()].some((key) => key.startsWith('nekotabi.save.corrupt.')));
  } finally {
    if (previous === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = previous;
  }
});

test('valid v2 saves load into v3 without losing progress', () => {
  const store = new Map();
  const previous = globalThis.localStorage;
  globalThis.localStorage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => { store.set(key, String(value)); },
    removeItem: (key) => { store.delete(key); },
    key: (index) => [...store.keys()][index] ?? null,
    get length() { return store.size; },
  };
  try {
    store.set('nekotabi.save.v2', JSON.stringify({ version: 2, economy: { coins: 77, inventory: { bread: 1 } } }));
    const save = loadSave();
    assert.equal(save.version, 4);
    assert.equal(save.economy.coins, 77);
    assert.equal(save.economy.inventory.bread, 1);
  } finally {
    if (previous === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = previous;
  }
});

test('clock rebasing stops boot time from being counted twice', () => {
  const G = fakeGame();
  time.calendar = calendar;
  time.now = 1000;
  time.scale = 1;
  time.weather = 'sunny';
  time.weatherUntil = 10 * DAY;
  time.lastReal = Date.now() - 20000;
  time.rebased();
  time.update(G);
  assert.ok(time.now - 1000 < 2);
  time.lastReal = Number.NaN;
  time.update(G);
  assert.ok(time.lastReal > 0);
});

test('owner invitations interrupt a different activity', () => {
  const G = fakeGame();
  G.time = { now: 100, band: 'afternoon' };
  catgirl.activities = [
    { id: 'read', name: '读书', duration: 600, needs: {} },
    { id: 'walk', name: '散步', duration: 600, needs: {} },
  ];
  catgirl.needs = { hunger: 70, energy: 70, mood: 70, hygiene: 70, social: 70 };
  catgirl.activity = catgirl.activities[0];
  catgirl.activityUntil = 700;
  const result = catgirl.request(G, 'walk');
  assert.equal(result.ok, true);
  assert.equal(catgirl.activity.id, 'walk');

  catgirl.activity = catgirl.activities[0];
  catgirl.activityUntil = 700;
  catgirl.activity.id = 'sleep';
  catgirl.needs.energy = 10;
  G.time.band = 'night';
  assert.equal(catgirl.request(G, 'walk').ok, false);
  assert.equal(catgirl.activity.id, 'sleep');
});

test('lake dock stands at the water edge instead of a hill', () => {
  const node = teleports.find((entry) => entry.id === 'lake_dock');
  assert.ok(node, 'lake_dock');
  const height = worldHeightAt(node.x, node.z);
  assert.ok(height > 0.3 && height < 5, `lake dock height ${height}`);
  let water = false;
  for (let radius = 4; radius <= 12 && !water; radius += 2) {
    for (let angle = 0; angle < Math.PI * 2; angle += 0.2) {
      if (worldHeightAt(node.x + Math.cos(angle) * radius, node.z + Math.sin(angle) * radius) < 0) {
        water = true;
        break;
      }
    }
  }
  assert.ok(water, 'water within 12 m of the lake dock');
});

test('teleport network matches world regions and opens by discovery', () => {
  assert.equal(teleports.length, 17);
  const regions = new Set(worldSlice.regions.map((region) => region.id));
  for (const node of teleports) assert.ok(regions.has(node.region), node.id);
  assert.equal(teleports.filter((node) => node.unlocked).length, 1);

  teleport.nodes = teleports.map((node) => ({ ...node }));
  const G = fakeGame();
  assert.equal(teleport.unlockByRegion(G, 'highpass'), true);
  assert.equal(teleport.nodes.find((node) => node.id === 'west_way').unlocked, true);
  assert.equal(teleport.unlockByRegion(G, 'highpass'), false);
});

test('regions, teleports, shops and discoveries share one anchor layout', () => {
  const regions = new Map(worldSlice.regions.map((region) => [region.id, region]));
  const inside = (id, x, z) => {
    const region = regions.get(id);
    return !!region && Math.hypot(x - region.x, z - region.z) <= region.r;
  };
  for (const node of teleports) {
    assert.equal(worldSlice.teleports.find((n) => n.id === node.id)?.x, node.x, node.id);
    assert.equal(worldSlice.teleports.find((n) => n.id === node.id)?.z, node.z, node.id);
    assert.ok(inside(node.region, node.x, node.z), `${node.id} sits inside ${node.region}`);
  }
  for (const shop of shops) assert.ok(inside(shop.region, shop.x, shop.z), shop.id);
  const covered = new Set(teleports.map((node) => node.region));
  for (const region of worldSlice.regions) assert.ok(covered.has(region.id), `${region.id} has a gate`);
  for (const entry of discoveries) assert.ok(regions.has(entry.id), entry.id);
  assert.equal(discoveries.length, worldSlice.regions.length);
  assert.equal(new Set(discoveries.map((entry) => entry.id)).size, discoveries.length);
});

test('catgirl and world share the same location anchors', () => {
  assert.deepEqual(locationOf('home_living'), { x: 300, z: 298 });
  assert.deepEqual(locationOf('missing'), locationOf('home_living'));
});

test('save lastSeen follows the clock instead of a hidden-tab heartbeat', () => {
  const stamp = Date.now() - 3600 * 1000;
  const G = {
    state: {},
    mode: 'observation',
    time: { lastReal: stamp, snapshot: () => ({}) },
  };
  assert.equal(captureState(G).lastSeen, stamp);
});

test('broom air trail records meadow wake sections and samples them', () => {
  const trail = new BroomAirTrail();
  const world = { heightAt: () => 0, isReserved: () => false };
  const broom = { yawRate: 0.3, bank: 0.1 };
  for (let i = 0; i < 12; i++) {
    trail.record({ x: 0, y: 1.4, z: i * 2 }, { x: 0, z: 10 }, broom, 0, false, i * 0.2, world);
  }
  assert.ok(trail.count > 4);
  const section = trail.sections[(trail.next + trail.sections.length - 1) % trail.sections.length];
  assert.equal(section.drive > 0, true);
  assert.equal(section.dx, 0);
  assert.equal(section.dz, 1);
  const out = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } };
  trail.sample({ x: 0, y: 1.0, z: 20 }, 2.2, out);
  assert.ok(Math.hypot(out.x, out.y, out.z) > 0);
  trail.record({ x: 0, y: 1.4, z: 21 }, { x: 0, z: 10 }, broom, 0, false, 0.1, world);
  assert.equal(trail.count, 1);
});

test('broom wake drive is zero when the player is standing still', () => {
  assert.equal(wakeDrive(0), 0);
  assert.equal(wakeDrive(1.9), 0);
  assert.ok(wakeDrive(15) > 0.3);
  assert.ok(wakeDrive(26) > 0.99);
});

test('audio manifest covers every sound, loop and music cue', () => {
  const ids = new Set();
  for (const def of Object.values(SOUNDS)) for (const id of def.ids) ids.add(id);
  for (const def of Object.values(LOOPS)) for (const id of def.ids) ids.add(id);
  for (const id of Object.values(MUSIC)) ids.add(id);
  for (const id of ids) {
    const entry = manifest[id];
    assert.ok(entry, `missing manifest entry ${id}`);
    assert.equal(entry.type, 'audio');
    assert.ok(entry.author && entry.license && entry.source, `missing credit ${id}`);
    assert.ok(fs.existsSync(fileURLToPath(new URL(`../assets/${entry.file}`, import.meta.url))), `missing file ${id}`);
  }
});

test('music mood follows title, flight, town, home and night', () => {
  assert.equal(moodFor({ titleOpen: true, band: 'noon' }), 'title');
  assert.equal(moodFor({ flying: true, speed: 15, flightTime: 5, band: 'noon' }), 'flight');
  assert.equal(moodFor({ nearTown: 0.8, band: 'noon' }), 'town');
  assert.equal(moodFor({ nearHome: 0.8, band: 'evening' }), 'home');
  assert.equal(moodFor({ band: 'night' }), 'night');
  assert.equal(moodFor({ band: 'evening' }), 'dusk');
  assert.equal(moodFor({ band: 'afternoon' }), 'sun');
});

test('ambience beds swap to night, rain and wind without stacking dry beds', () => {
  const day = ambienceTargets({ band: 'afternoon', weather: 'sunny' });
  assert.ok(day.amb_meadow > 0.9);
  assert.equal(day.amb_night, 0);
  const night = ambienceTargets({ band: 'night', weather: 'sunny' });
  assert.equal(night.amb_meadow, 0);
  assert.equal(night.amb_night, 1);
  const rain = ambienceTargets({ band: 'afternoon', weather: 'rain' });
  assert.equal(rain.amb_rain, 0.85);
  assert.ok(ambienceTargets({ band: 'afternoon', weather: 'storm' }).amb_rain >= 0.95);
  assert.ok(ambienceTargets({ band: 'afternoon', weather: 'drizzle' }).amb_rain > 0.2);
  assert.equal(ambienceTargets({ band: 'afternoon', weather: 'overcast' }).amb_rain, 0);
  const wind = ambienceTargets({ band: 'noon', weather: 'wind', flying: true, speed: 20 });
  assert.ok(wind.amb_wind_high > 0.5);
  const lake = ambienceTargets({ band: 'noon', wet: 1 });
  assert.ok(lake.amb_lake > 0.8);
  assert.equal(lake.amb_meadow, 0);
});

test('footsteps pick water, stone and grass surfaces', () => {
  assert.equal(stepSoundFor('water'), 'step_water');
  assert.equal(stepSoundFor('grass', true), 'step_water');
  assert.equal(stepSoundFor('town'), 'step_stone');
  assert.equal(stepSoundFor('home'), 'step_stone');
  assert.equal(stepSoundFor('meadow'), 'step_grass');
  const first = pickVariant(['a', 'b', 'c'], -1).index;
  assert.notEqual(pickVariant(['a', 'b', 'c'], first).index, first);
});

test('audio settings default to audible levels and can be muted', () => {
  assert.ok(SETTINGS_DEFAULTS.master > 0.5);
  assert.ok(SETTINGS_DEFAULTS.music > 0);
  assert.ok(SETTINGS_DEFAULTS.sfx > 0);
  assert.ok(SETTINGS_DEFAULTS.ambience > 0);
  assert.equal(SETTINGS_DEFAULTS.mute, false);
  assert.equal(SETTINGS_DEFAULTS.look, 'soft');
  assert.equal(SETTINGS_DEFAULTS.exposure, 1);
  assert.equal(SETTINGS_DEFAULTS.postAO, true);
  assert.equal(SETTINGS_DEFAULTS.postShafts, true);
  const G = { state: { settings: { master: 0.3, mute: true, look: 'vivid', exposure: 1.15 } } };
  const s = settingsOf(G);
  assert.equal(s.master, 0.3);
  assert.equal(s.mute, true);
  assert.equal(s.look, 'vivid');
  assert.equal(s.exposure, 1.15);
  assert.equal(s.sfx, SETTINGS_DEFAULTS.sfx);
});

test('every model has an explicit collision rule', () => {
  const models = Object.entries(manifest).filter(([, entry]) => entry.type === 'model');
  assert.ok(models.length > 0);
  for (const [id] of models) {
    assert.ok(modelColliders[id], `missing collider spec for ${id}`);
    assert.ok(['box', 'cylinder', 'platform', 'posts', 'none', 'compound'].includes(modelColliders[id].shape), `bad shape for ${id}`);
  }
});

test('box colliders push a walker out and rotated boxes keep their footprint', () => {
  collision.G = { world: { heightAt: () => 0 }, reportError: () => {} };
  collision.reset();
  collision.addCollider({ box: true, x: 0, z: 0, hw: 1, hd: 1, rot: 0, y0: 0, y1: 2 });
  const p = { x: 0.2, y: 0, z: 0 };
  assert.equal(collision.resolve(p, 0.35, 1.6), true);
  assert.ok(Math.abs(p.x) >= 1.35 - 1e-6);
  const outside = { x: 4, y: 0, z: 0 };
  assert.equal(collision.resolve(outside, 0.35, 1.6), false);
  assert.equal(outside.x, 4);
  collision.reset();
  collision.addCollider({ box: true, x: 0, z: 0, hw: 1, hd: 1, rot: Math.PI / 4, y0: 0, y1: 2 });
  const r = { x: 0.1, y: 0, z: 0.1 };
  assert.equal(collision.resolve(r, 0.35, 1.6), true);
  assert.ok(Math.hypot(r.x, r.z) > 1.1);
});

test('platforms support floors and stair steps without lifting past the step limit', () => {
  collision.G = { world: { heightAt: () => 0 }, reportError: () => {} };
  collision.reset();
  collision.addPlatform({ box: true, x: 0, z: 0, hw: 2, hd: 2, top: 1.6, thick: 0.2 });
  collision.addPlatform({ box: true, x: 0, z: 0, hw: 0.6, hd: 0.2, top: 1.8, thick: 0.2 });
  assert.equal(collision.groundAt(0, 0, 2.2, 0.7), 1.8);
  assert.equal(collision.groundAt(0, 0, 0.5, 0.7), 0);
  assert.equal(collision.groundAt(3, 0, 2.2, 0.7), 0);
  assert.ok(Math.abs(collision.ceilingAt(0, 0, 0.5) - 1.4) < 1e-9);
});

test('collision groups move with the cabin and can be cleared when packed', () => {
  collision.G = { world: { heightAt: () => 0 }, reportError: () => {} };
  collision.reset();
  const group = collision.group('home:test');
  group.setItems([{ shape: 'box', x: 0, z: 0, hw: 1, hd: 1, y0: 0, y1: 2 }]);
  group.setTransform(10, 0, 5, 0);
  const p = { x: 10.2, y: 0, z: 5 };
  assert.equal(collision.resolve(p, 0.35, 1.6), true);
  group.clear();
  const q = { x: 10.2, y: 0, z: 5 };
  assert.equal(collision.resolve(q, 0.35, 1.6), false);
  assert.equal(q.x, 10.2);
});

test('cabin shell turns named floors, walls, stairs and rails into colliders', () => {
  const root = new THREE.Group();
  const add = (name, w, h, d, x, y, z) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial());
    mesh.name = name;
    mesh.position.set(x, y, z);
    root.add(mesh);
  };
  add('SM_Ground', 40, 0.01, 36, 0, -0.4, 0);
  add('SM_Floor_1F', 10, 0.22, 8, 0, 0.11, 0);
  add('SM_Floor_2F', 10, 0.22, 8, 0, 2.81, 0);
  add('SM_Stair_00', 1.25, 0.16, 0.3, 3.4, 0.08, 3);
  add('SM_Wall_Front_1F_Pier_0.68_2.83', 2.15, 2.7, 0.22, 1.75, 1.35, 4);
  add('SM_Win_F1_R_Glass', 1.15, 1.45, 0.04, 3.4, 1.55, 3.98);
  add('SM_GlassRail_Top', 9.8, 0.06, 0.06, 0, 3.9, 6.9);
  add('SM_PorchColumn_4.12', 0.16, 2.88, 0.16, 4.12, 1.44, 6.07);
  const result = prepareCabinShell(root);
  assert.ok(result.colliders.length >= 6);
  assert.ok(result.colliders.some((c) => c.shape === 'platform' && c.top > 2.5));
  assert.ok(result.colliders.some((c) => c.shape === 'box' && c.y1 > 2));
  assert.ok(result.colliders.some((c) => c.shape === 'cylinder'));
  assert.ok(!result.colliders.some((c) => c.hw === 20 || c.hd === 18));
  assert.ok(Number.isFinite(result.doorDist));
});

test('commands return one result shape and contain handler failures', async () => {
  const G = { ...fakeGame(), reportError: () => {} };
  const commands = createCommands(G);
  let seen = 0;
  commands.register('demo.add', ({ n }) => { seen = n; return n + 1; });
  commands.register('demo.no', () => false);
  commands.register('demo.boom', () => { throw new Error('boom'); });
  assert.deepEqual(await commands.run('demo.add', { n: 2 }), { ok: true, data: 3 });
  assert.equal(seen, 2);
  assert.deepEqual(await commands.run('demo.no'), { ok: false });
  assert.equal((await commands.run('demo.boom')).ok, false);
  assert.equal((await commands.run('missing')).ok, false);
  assert.ok(commands.list().some((entry) => entry.name === 'demo.add'));
});

test('systems receive fixed, update and late phases in order', () => {
  const calls = [];
  const G = {
    systems: [{
      name: 'phase-probe',
      fixedUpdate: () => calls.push('fixed'),
      update: () => calls.push('update'),
      lateUpdate: () => calls.push('late'),
    }],
    reportError: () => {},
  };
  fixedUpdateSystems(G, 1 / 60);
  updateSystems(G, 1 / 60);
  lateUpdateSystems(G, 1 / 60);
  assert.deepEqual(calls, ['fixed', 'update', 'late']);
});

test('every event emitted or listened to is declared in the contract', () => {
  const root = fileURLToPath(new URL('../src/', import.meta.url));
  const contract = JSON.parse(fs.readFileSync(fileURLToPath(new URL('../data/core/events.json', import.meta.url)), 'utf8'));
  const declared = new Set(Object.keys(contract.events));
  const files = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const path = `${dir}/${entry.name}`;
      if (entry.isDirectory()) walk(path);
      else if (entry.name.endsWith('.js')) files.push(path);
    }
  };
  walk(root);
  const regex = /(?:\.on\(|\bon\()\s*['"]([^'"]+)['"]/g;
  const used = new Set();
  for (const file of files) {
    const text = fs.readFileSync(file, 'utf8');
    let match;
    while ((match = regex.exec(text))) used.add(match[1]);
  }
  const missing = [...used].filter((name) => !declared.has(name));
  assert.deepEqual(missing, []);
});

function interactHarness(overrides = {}) {
  const logs = [];
  const emitted = [];
  let pendingPress = false;
  let openedShop = null;
  const events = createEvents();
  const rawEmit = events.emit.bind(events);
  events.emit = (name, payload) => {
    emitted.push({ name, payload });
    return rawEmit(name, payload);
  };
  const G = {
    ...fakeGame(),
    mode: 'avatar',
    titleOpen: false,
    shopOpen: false,
    bagOpen: false,
    settingsOpen: false,
    journalOpen: false,
    radialOpen: false,
    events,
    time: { now: 10, secondsOfDay: 12 * 3600 },
    player: { pos: { x: 0, y: 0, z: 0 }, flying: false },
    world: { heightAt: () => 0, isWater: () => false, inBounds: () => true, data: { home: { x: 300, z: 292 } } },
    input: {
      pressed: (action) => {
        if (action !== 'interact' || !pendingPress) return false;
        pendingPress = false;
        return true;
      },
    },
    ui: { openShop: (id) => { openedShop = id; return true; } },
    realNow() { return this.time.now; },
    t: (key, params = {}) => String(localeZh[key] ?? key).replace(/\{(\w+)\}/g, (_, k) => String(params[k] ?? `{${k}}`)),
    log: (text) => logs.push(text),
    ...overrides,
  };
  G.systems = overrides.systems || [teleport, interact, city];
  interact.init(G);
  return {
    G,
    logs,
    emitted,
    pressInteract: () => { pendingPress = true; },
    openedShop: () => openedShop,
  };
}

test('interact shows teleport prompt for unlocked node and uses it on E', () => {
  const savedNodes = teleport.nodes;
  const savedShops = city.shops;
  teleport.nodes = teleports.map((n) => ({ ...n, unlocked: n.id === 'town_gate' }));
  city.shops = [];
  try {
    const h = interactHarness();
    h.G.player.pos = { x: 199, y: 0, z: -118 };
    interact.update(h.G);
    assert.equal(interact.prompt, '按 E 传送到 灯镇法阵');
    h.pressInteract();
    interact.update(h.G);
    assert.equal(h.G.player.pos.x, 196);
    assert.equal(h.G.player.pos.z, -118);
    assert.ok(h.emitted.some((e) => e.name === 'teleport:use' && e.payload.id === 'town_gate'));
    assert.ok(h.emitted.some((e) => e.name === 'interact:used' && e.payload.id === 'teleport:town_gate'));
  } finally {
    teleport.nodes = savedNodes;
    city.shops = savedShops;
  }
});

test('interact prompts unlock for locked node and unlocks it on E', () => {
  const savedNodes = teleport.nodes;
  const savedShops = city.shops;
  teleport.nodes = teleports.map((n) => ({ ...n }));
  city.shops = [];
  try {
    const h = interactHarness();
    h.G.player.pos = { x: 210, y: 0, z: 283 };
    interact.update(h.G);
    assert.equal(interact.prompt, '按 E 点亮法阵：花甸石');
    h.pressInteract();
    interact.update(h.G);
    assert.equal(teleport.nodes.find((n) => n.id === 'meadow_stone').unlocked, true);
    interact.update(h.G);
    assert.equal(interact.prompt, '按 E 传送到 花甸石');
  } finally {
    teleport.nodes = savedNodes;
    city.shops = savedShops;
  }
});

test('interact handles closed shop cooldown and open shop use', () => {
  const savedNodes = teleport.nodes;
  const savedShops = city.shops;
  teleport.nodes = [];
  city.shops = shops.map((s) => ({ ...s }));
  try {
    const h = interactHarness();
    h.G.player.pos = { x: 186, y: 0, z: -110 };
    h.G.time = { now: 10, secondsOfDay: 21 * 3600 };
    interact.update(h.G);
    assert.equal(interact.prompt, '灯镇杂货店收摊了');
    h.pressInteract();
    interact.update(h.G);
    assert.equal(h.openedShop(), null);
    assert.deepEqual(h.logs, ['灯镇杂货店收摊了，8 点才开门。']);

    h.G.time.now = 10.5;
    h.pressInteract();
    interact.update(h.G);
    assert.equal(h.logs.length, 1);

    h.G.time.now = 11.2;
    h.pressInteract();
    interact.update(h.G);
    assert.equal(h.logs.length, 2);

    h.G.time.secondsOfDay = 12 * 3600;
    interact.update(h.G);
    assert.equal(interact.prompt, '按 E 逛灯镇杂货店');
    h.pressInteract();
    interact.update(h.G);
    assert.equal(h.openedShop(), 'general');
  } finally {
    teleport.nodes = savedNodes;
    city.shops = savedShops;
  }
});

test('interact clears prompt and ignores E in observation mode or when a panel is open', () => {
  const savedNodes = teleport.nodes;
  const savedShops = city.shops;
  teleport.nodes = teleports.map((n) => ({ ...n, unlocked: n.id === 'town_gate' }));
  city.shops = [];
  try {
    const h = interactHarness();
    h.G.player.pos = { x: 196, y: 0, z: -118 };
    interact.update(h.G);
    assert.equal(interact.prompt, '按 E 传送到 灯镇法阵');

    h.G.mode = 'observation';
    h.pressInteract();
    interact.update(h.G);
    assert.equal(interact.prompt, null);
    assert.equal(interact.target, null);
    assert.equal(h.emitted.length, 0);

    h.G.mode = 'avatar';
    for (const flag of ['titleOpen', 'shopOpen', 'bagOpen', 'settingsOpen', 'journalOpen', 'radialOpen']) {
      h.G[flag] = true;
      h.pressInteract();
      interact.update(h.G);
      assert.equal(interact.prompt, null, flag);
      assert.equal(interact.target, null, flag);
      assert.equal(h.emitted.length, 0, flag);
      h.G[flag] = false;
    }
  } finally {
    teleport.nodes = savedNodes;
    city.shops = savedShops;
  }
});

test('interact gives teleport priority over shop when both are within radius', () => {
  const savedNodes = teleport.nodes;
  const savedShops = city.shops;
  teleport.nodes = [{ id: 'near_gate', name: '近法阵', x: 104, z: 100, unlocked: true }];
  city.shops = [{ id: 'near_shop', name: '近商店', x: 102, z: 100, hours: [0, 24] }];
  try {
    const h = interactHarness();
    h.G.player.pos = { x: 100, y: 0, z: 100 };
    interact.update(h.G);
    assert.equal(interact.target?.id, 'teleport:near_gate');
    assert.equal(interact.prompt, '按 E 传送到 近法阵');

    const offA = interact.register({
      id: 'test:far', kind: 'test', radius: 10, priority: 20, modes: ['avatar'],
      where: () => ({ space: 'world', floor: null, x: 103, z: 100 }),
    });
    const offB = interact.register({
      id: 'test:close', kind: 'test', radius: 10, priority: 20, modes: ['avatar'],
      where: () => ({ space: 'world', floor: null, x: 101, z: 100 }),
    });
    try {
      assert.equal(interact.query(h.G, { space: 'world', floor: null, x: 100, z: 100 })?.id, 'test:close');
    } finally {
      offA();
      offB();
    }
  } finally {
    teleport.nodes = savedNodes;
    city.shops = savedShops;
  }
});

test('interact query ignores items from a different space or floor', () => {
  const savedNodes = teleport.nodes;
  const savedShops = city.shops;
  teleport.nodes = teleports.map((n) => ({ ...n, unlocked: n.id === 'town_gate' }));
  city.shops = [];
  let off = () => {};
  try {
    const h = interactHarness();
    off = interact.register({
      id: 'home:bed',
      kind: 'furniture',
      radius: 4,
      priority: 99,
      modes: ['avatar'],
      where: () => ({ space: 'home', floor: '1F', x: 196, z: -118 }),
      label: () => ({ key: 'interact.use', params: { name: '床' } }),
    });
    const worldHit = interact.query(h.G, { space: 'world', floor: null, x: 196, z: -118 });
    assert.equal(worldHit?.id, 'teleport:town_gate');
    const homeHit = interact.query(h.G, { space: 'home', floor: '1F', x: 196, z: -118 });
    assert.equal(homeHit?.id, 'home:bed');
    const otherFloorHit = interact.query(h.G, { space: 'home', floor: '2F', x: 196, z: -118 });
    assert.equal(otherFloorHit, null);
  } finally {
    off();
    teleport.nodes = savedNodes;
    city.shops = savedShops;
  }
});

test('home_gate interactable moves when homestead unpacks elsewhere', () => {
  const savedNodes = teleport.nodes;
  const savedShops = city.shops;
  const savedProperty = homestead.snapshot();
  teleport.nodes = teleports.map((n) => ({ ...n }));
  city.shops = [];
  homestead.load({ packed: true, site: { x: 300, z: 292, yaw: 0 } });
  try {
    const h = interactHarness({ teleport });
    h.G.player.pos = { x: 152, y: 0, z: 320 };
    assert.equal(interact.query(h.G, { space: 'world', floor: null, x: 312, z: 312 })?.id, 'teleport:home_gate');
    assert.equal(homestead.unpack(h.G, 140, 300).ok, true);
    assert.equal(interact.query(h.G, { space: 'world', floor: null, x: 312, z: 312 }), null);
    interact.update(h.G);
    assert.equal(interact.target?.id, 'teleport:home_gate');
    assert.equal(interact.prompt, '按 E 传送到 家门口');
  } finally {
    teleport.nodes = savedNodes;
    city.shops = savedShops;
    homestead.load(savedProperty);
  }
});

test('world map projects world coordinates into the cached base and back', () => {
  const b = { x0: -100, z0: -200, x1: 300, z1: 200 };
  assert.deepEqual(worldToMap(-100, -200, b, 400), { x: 0, y: 0 });
  assert.deepEqual(worldToMap(300, 200, b, 400), { x: 400, y: 400 });
  assert.deepEqual(worldToMap(100, 0, b, 400), { x: 200, y: 200 });
  const p = worldToMap(37, -12, b, 1024);
  const w = mapToWorld(p.x, p.y, b, 1024);
  assert.ok(Math.abs(w.x - 37) < 1e-9 && Math.abs(w.z + 12) < 1e-9);
  assert.deepEqual(boundsOf({}), { x0: -2450, z0: -2450, x1: 2450, z1: 2450 });
  assert.deepEqual(boundsOf({ world: { data: { bounds: b } } }), b);
});

test('world map fits, centers and clamps the cached image', () => {
  assert.equal(fitScale(800, 600, 1536, 1), 600 / 1536);
  assert.deepEqual(viewOffset(800, 600, 1536, 600 / 1536, { x: 0, y: 0 }), { x: 100, y: 0 });
  const v = clampView({ zoom: 1, x: 999, y: -999 }, 800, 600, 1536, 1);
  assert.equal(v.x, 0);
  assert.ok(Math.abs(v.y) === 0);
  const z = clampView({ zoom: 2, x: 999, y: -999 }, 800, 600, 1536, 2);
  assert.equal(z.x, 200);
  assert.equal(z.y, -300);
});

test('world map markers merge regions, gates, shops, home and landmarks', () => {
  const G = {
    t: (k) => k,
    world: {
      discovered: new Set(['meadow']),
      data: { regions: [{ id: 'meadow', name: '花甸', x: 10, z: 20, r: 50, kind: 'meadow' }] },
      landmarks: [{ id: 'bell', x: 5, z: 6 }],
    },
    teleport: { nodes: [{ id: 'gate', name: '门口', x: 1, z: 2, unlocked: true }] },
    city: { shops: [{ id: 'store', name: '小店', x: 3, z: 4 }], isOpen: () => false },
    homestead: { site: { x: 7, z: 8 } },
  };
  const marks = markersOf(G);
  const byType = Object.fromEntries(marks.map((m) => [m.type, m]));
  assert.equal(byType.region.on, true);
  assert.equal(byType.gate.on, true);
  assert.equal(byType.shop.on, false);
  assert.equal(byType.home.name, 'map.homeName');
  assert.equal(byType.landmark.name, 'bell');
  assert.equal(marks.filter((m) => m.type === 'home').length, 1);
});


// --- Actor contract (docs/17 C-ACTOR) ---

function actorGame(extra = {}) {
  const emitted = [];
  const G = {
    ...fakeGame(),
    mode: 'observation',
    events: { emit: (name, payload) => emitted.push({ name, payload }) },
    world: { heightAt: () => 0, isHome: () => true },
    player: { pos: { x: 1, y: 2, z: 3 }, yaw: 0.5, flying: false },
    ...extra,
  };
  return { G, emitted };
}

function withCatgirl(fn) {
  const saved = { location: catgirl.location, tripAt: catgirl.tripAt, homeSite: catgirl.homeSite };
  const savedPos = { ...companion.pos };
  const savedMode = companion.mode;
  try { return fn(); } finally {
    Object.assign(catgirl, saved);
    Object.assign(companion.pos, savedPos);
    companion.mode = savedMode;
  }
}

test('getActor reads owner from player and catgirl from companion without allocating', () => {
  withCatgirl(() => {
    const { G } = actorGame();
    G.companion = companion;
    companion.pos.x = 10; companion.pos.y = 0; companion.pos.z = 20;
    const o = getActor(G, 'owner');
    assert.deepEqual([o.x, o.y, o.z, o.space, o.floor], [1, 2, 3, 'world', null]);
    assert.strictEqual(getActor(G, 'owner'), o, 'same cached object each call');
    const c = getActor(G, 'catgirl');
    assert.deepEqual([c.x, c.z], [10, 20]);
  });
});

test('sameSpace and distance treat other spaces and floors as unreachable', () => {
  const a = { space: 'world', floor: null, x: 0, z: 0 };
  const b = { space: 'world', floor: null, x: 3, z: 4 };
  assert.equal(sameSpace(a, b), true);
  assert.equal(distance(a, b), 5);
  assert.equal(distance(a, { ...b, space: 'home', floor: '1F' }), Infinity);
  assert.equal(distance({ ...a, space: 'home', floor: '1F' }, { ...b, space: 'home', floor: '2F' }), Infinity);
});

test('catgirl intent is a location normally and a trip point while guiding', () => {
  withCatgirl(() => {
    catgirl.tripAt = null;
    catgirl.location = 'meadow';
    assert.deepEqual({ ...catgirl.intent() }, { kind: 'location', location: 'meadow', x: catgirl.intent().x, z: catgirl.intent().z });
    catgirl.tripAt = { x: 12, z: 34 };
    const it = catgirl.intent();
    assert.equal(it.kind, 'trip');
    assert.deepEqual([it.x, it.z], [12, 34]);
  });
});

test('anchorOf follows the cabin for home spots and the map for outdoor spots', () => {
  const site = { x: 140, z: 300 };
  for (const [id, off] of Object.entries(HOME_OFFSETS)) {
    assert.deepEqual(anchorOf(id, site), { x: site.x + off.x, z: site.z + off.z, floor: off.floor ?? null });
  }
  assert.deepEqual(anchorOf('meadow', site), { ...locationOf('meadow'), floor: null });
  const out = { x: 0, z: 0 };
  assert.strictEqual(anchorOf('lake', null, out), out, 'writes into the given object');
});

test('observation mode eases the catgirl toward her target and snaps only when far', () => {
  withCatgirl(() => {
    const { G } = actorGame();
    G.catgirl = catgirl;
    G.companion = companion;
    companion.mode = 'observation';
    catgirl.tripAt = null;
    catgirl.location = 'meadow';
    const t = locationOf('meadow');
    companion.placeAt(G, t.x + 10, t.z);
    companion.update(G, 0.1);
    const d1 = Math.hypot(companion.pos.x - t.x, companion.pos.z - t.z);
    assert.ok(d1 < 10 && d1 > 0.5, `eases, not jumps (d=${d1})`);
    companion.placeAt(G, t.x + 200, t.z);
    companion.update(G, 0.016);
    assert.ok(Math.hypot(companion.pos.x - t.x, companion.pos.z - t.z) < 1e-6, 'snaps when farther than 80 m');
  });
});

test('switching from avatar to observation does not teleport the catgirl', () => {
  withCatgirl(() => {
    const { G } = actorGame();
    G.catgirl = catgirl;
    G.companion = companion;
    catgirl.tripAt = null;
    catgirl.location = 'home_living';
    catgirl.homeSite = { x: 300, z: 292 };
    companion.mode = 'avatar';
    G.player.pos = { x: 330, y: 0, z: 300 };
    for (let i = 0; i < 60; i++) companion.update(G, 1 / 60);
    const before = { x: companion.pos.x, z: companion.pos.z };
    companion.setMode(G, 'observation');
    companion.update(G, 1 / 60);
    assert.ok(Math.hypot(companion.pos.x - before.x, companion.pos.z - before.z) < 1, 'first observation frame stays put');
  });
});

test('teleport moves the catgirl through companion.placeAt', () => {
  withCatgirl(() => {
    const { G } = actorGame();
    G.companion = companion;
    const saved = teleport.nodes;
    teleport.nodes = [{ id: 'n1', name: 'N', x: 50, z: 60, unlocked: true }];
    try {
      assert.equal(teleport.use(G, 'n1'), true);
      assert.deepEqual([companion.pos.x, companion.pos.z], [51, 61]);
    } finally { teleport.nodes = saved; }
  });
});

test('trackActors emits actor:moved and home enter/exit only when the derived space changes', () => {
  withCatgirl(() => {
    resetActorTracking();
    let where = { space: 'world' };
    const { G, emitted } = actorGame({ interior: { locate: () => where } });
    G.companion = companion;
    trackActors(G);
    assert.equal(emitted.length, 0, 'still in the world');
    where = { space: 'home', floor: '1F', room: 'hall' };
    trackActors(G);
    trackActors(G);
    const names = emitted.map((e) => `${e.name}:${e.payload.id}`);
    assert.deepEqual(names, ['actor:moved:owner', 'home:entered:owner', 'actor:moved:catgirl', 'home:entered:catgirl']);
    where = { space: 'home', floor: '2F', room: 'bedroom' };
    trackActors(G);
    assert.equal(emitted.filter((e) => e.name === 'actor:moved').length, 4, 'floor change emits again');
    where = { space: 'world' };
    trackActors(G);
    assert.ok(emitted.some((e) => e.name === 'home:exited' && e.payload.id === 'owner'));
    resetActorTracking();
  });
});

test('companion position and command survive a save round trip; old saves get defaults', () => {
  withCatgirl(() => {
    const savedCommand = companion.command;
    companion.command = 'stay';
    companion.pos.x = 111; companion.pos.y = 5; companion.pos.z = 222;
    const state = migrate(JSON.parse(JSON.stringify(captureState({ state: {}, mode: 'avatar', companion, time: { lastReal: 1, snapshot: () => ({}) } }))));
    assert.deepEqual([state.companion.command, state.companion.x, state.companion.y, state.companion.z], ['stay', 111, 5, 222]);
    const old = migrate({ version: 3, owner: { x: 1, z: 2 } });
    assert.deepEqual(old.companion, { form: 'normal', command: 'follow', x: null, y: null, z: null });
    const { G } = actorGame({ state: { companion: { command: 'stay', x: 7, y: 1, z: 8 } } });
    G.catgirl = catgirl;
    companion.init(G);
    assert.deepEqual([companion.command, companion.pos.x, companion.pos.y, companion.pos.z], ['stay', 7, 1, 8]);
    companion.command = savedCommand;
  });
});

test('only the companion system writes the catgirl position', () => {
  const root = fileURLToPath(new URL('../src/', import.meta.url));
  const offenders = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const path = `${dir}/${entry.name}`;
      if (entry.isDirectory()) walk(path);
      else if (entry.name.endsWith('.js') && !path.endsWith('/companion/companion.js')) {
        const text = fs.readFileSync(path, 'utf8');
        if (/companion\??\.pos\.[xyz]\s*=[^=]/.test(text)) offenders.push(path.slice(root.length));
        if (/catgirl\??\.position\??\.?\(/.test(text) && !path.endsWith('/catgirl/catgirl.js')) offenders.push(`${path.slice(root.length)} (catgirl.position)`);
      }
    }
  };
  walk(root);
  assert.deepEqual(offenders, []);
});

// --- T03 home Property + save v4 ---

const homeData = JSON.parse(fs.readFileSync(new URL('../data/home/interior.json', import.meta.url), 'utf8'));

test('v3 homestead migrates to a v4 Property with starter furniture and stock', () => {
  const migrated = migrate({ version: 3, homestead: { packed: false, site: { x: 140, z: 300, yaw: 0 }, shellId: 'starter' } });
  assert.equal(migrated.version, 4);
  assert.equal(migrated.homestead.id, 'cabin');
  assert.deepEqual(migrated.homestead.site, { x: 140, z: 300, yaw: 0 });
  assert.equal(migrated.homestead.packed, false);
  assert.equal(migrated.homestead.furniture, null);
  const p = homestead.load(migrated.homestead, homeData);
  assert.deepEqual(p.floors.map((f) => f.id), ['1F', '2F']);
  const ids = p.furniture.map((f) => f.id).sort();
  assert.deepEqual(ids, ['bathtub', 'bed', 'chair', 'chair', 'dining_table', 'floor_lamp', 'stove', 'wardrobe']);
  assert.equal(new Set(p.furniture.map((f) => f.uid)).size, p.furniture.length);
  for (const f of p.furniture) assert.ok(f.roomId, `${f.id} sits in a room`);
  assert.equal(p.furniture.find((f) => f.id === 'bed').roomId, 'bedroom');
  assert.equal(p.furniture.find((f) => f.id === 'stove').roomId, 'kitchen');
  assert.deepEqual(Object.keys(p.stock).sort(), ['bookshelf', 'cat_bed', 'coffee_table', 'desk', 'nightstand', 'plant', 'rug', 'sofa', 'tv_stand']);
});

test('v4 Property round-trips and an emptied house stays empty', () => {
  const p = homestead.load({ packed: false, site: { x: 1, z: 2, yaw: 0 } }, homeData);
  const saved = JSON.parse(JSON.stringify(homestead.snapshot()));
  const again = homestead.load(migrate({ version: 4, homestead: saved }).homestead, homeData);
  assert.deepEqual(again, p);
  const empty = homestead.load({ ...saved, furniture: [], stock: {} }, homeData);
  assert.deepEqual(empty.furniture, []);
  assert.deepEqual(empty.stock, {});
});

test('starter furniture lies inside the cabin rooms of its floor', () => {
  for (const s of homeData.starterLayout) {
    assert.ok(['1F', '2F'].includes(s.floorId));
    assert.ok(roomOf(homeData, s.floorId, s.x, s.z).id, `${s.id} at ${s.x},${s.z}`);
  }
  assert.equal(roomOf(homeData, '2F', 0, 3).id, 'balcony');
  assert.equal(roomOf(homeData, '2F', 0, 3).outdoor, true);
  assert.equal(roomOf(homeData, '1F', 0, 3).id, null);
});

test('pack and unpack keep the furniture and emit home events', () => {
  const G = fakeGame();
  const events = [];
  G.events.emit = (name, payload) => events.push([name, payload]);
  G.world = { heightAt: () => 0, isWater: () => false, inBounds: () => true, regionAt: () => ({ name: 'x' }) };
  const saved = homestead.snapshot();
  const savedData = homestead.data;
  homestead.data = homeData;
  try {
    homestead.load({ packed: false, site: { x: 300, z: 292, yaw: 0 } }, homeData);
    const before = JSON.stringify(homestead.property.furniture);
    homestead.pack(G);
    assert.equal(homestead.packed, true);
    assert.equal(homestead.unpack(G, 140, 300).ok, true);
    assert.equal(JSON.stringify(homestead.property.furniture), before);
    assert.deepEqual(events.map((e) => e[0]), ['home:packed', 'home:moved', 'home:unpacked']);
    events.length = 0;
    homestead.pack(G);
    homestead.unpack(G, 140, 300);
    assert.deepEqual(events.map((e) => e[0]), ['home:packed', 'home:unpacked']);
  } finally {
    homestead.data = savedData;
    homestead.load(saved);
  }
});

test('mutate is the only Property writer and a false return discards the draft', () => {
  const saved = homestead.snapshot();
  try {
    homestead.load({ packed: false, site: { x: 0, z: 0 } }, homeData);
    const n = homestead.property.furniture.length;
    const rev = homestead.property.updatedAt;
    assert.equal(homestead.mutate(null, (p) => { p.furniture.pop(); return false; }), false);
    assert.equal(homestead.property.furniture.length, n);
    assert.equal(homestead.mutate(null, (p) => { p.stock.sofa -= 1; }), true);
    assert.equal(homestead.property.stock.sofa, undefined);
    assert.equal(homestead.property.updatedAt, rev + 1);
    assert.throws(() => { homestead.site = { x: 1, z: 1 }; });
  } finally {
    homestead.load(saved);
  }
  const files = ['src'].flatMap((d) => fs.readdirSync(new URL(`../${d}/`, import.meta.url), { recursive: true }).filter((f) => f.endsWith('.js') || f.endsWith('.mjs')).map((f) => `${d}/${f}`));
  for (const f of files) {
    if (f === 'src/homestead/homestead.js' || f === 'src/homestead/property.js') continue;
    const src = fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
    assert.doesNotMatch(src, /homestead\.property\s*=[^=]|homestead\.(site|packed|shellId)\s*=[^=]/, f);
  }
});

test('audio follows the renamed home events', () => {
  const src = fs.readFileSync(new URL('../src/audio/audio.js', import.meta.url), 'utf8');
  assert.match(src, /'home:packed'/);
  assert.match(src, /'home:unpacked'/);
  assert.doesNotMatch(src, /homestead:/);
});

// --- T04 in-world dollhouse interior ---

test('cabinLayerOf classifies every mesh of cabin_shell.glb into expected cutaway layers', async () => {
  const buf = fs.readFileSync(new URL('../assets/models/structures/cabin_shell.glb', import.meta.url));
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  const gltf = await new GLTFLoader().parseAsync(ab, '');
  gltf.scene.updateMatrixWorld(true);
  const counts = {};
  const byName = new Map();
  gltf.scene.traverse((o) => {
    if (!o.isMesh) return;
    o.geometry.computeBoundingBox();
    const box = o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld);
    const layer = cabinLayerOf(o.name, box);
    if (layer === null) counts.skipped = (counts.skipped || 0) + 1;
    else {
      assert.ok(typeof layer === 'string' && layer.length > 0, o.name);
      counts[layer] = (counts[layer] || 0) + 1;
      byName.set(o.name, layer);
    }
  });
  assert.deepEqual(counts, {
    skipped: 1,
    roof: 107,
    base: 16,
    balcony: 91,
    porch: 37,
    '2F.floor': 1,
    '1F.ring': 1,
    '2F.ring': 1,
    '1F.left': 31,
    '1F.right': 31,
    '2F.left': 30,
    '2F.right': 30,
    '1F.back': 25,
    '1F.front': 108,
    '2F.back': 20,
    '2F.front': 111,
    '1F.inner': 14,
    '2F.inner': 1,
  });
  assert.equal(byName.get('SM_Chimney'), 'roof');
  assert.equal(byName.get('SM_Wall_Front_2F_Sill'), '2F.front');
  assert.equal(byName.get('SM_Part_Living'), '1F.inner');
  assert.equal(byName.get('SM_Balcony_Joist_0'), 'balcony');

  const shell = prepareCabinShell(gltf.scene);
  assert.equal(shell.parts, 16);
  assert.equal(shell.cutaway.name, 'cabin-cutaway');
  assert.equal(shell.layers.roof.name, 'cabin:roof');
  assert.equal(shell.layers['1F'].front.name, 'cabin:1F.front');
  assert.equal(shell.layers['2F'].floor.name, 'cabin:2F.floor');
});

function interiorGame(site = { x: 300, z: 292, yaw: 0 }, packed = false) {
  const savedHome = homestead.snapshot();
  const savedData = homestead.data;
  homestead.data = homeData;
  homestead.load({ packed, site }, homeData);
  const events = createEvents();
  const G = {
    ...fakeGame(),
    mode: 'avatar',
    events,
    homestead,
    world: { heightAt: () => 10, isWater: () => false, inBounds: () => true, regionAt: () => ({ name: '家' }) },
    player: { pos: { x: site.x, y: 10.57, z: site.z }, yaw: 0, vy: 0, grounded: true, flying: false },
    t: (key, params = {}) => String(localeZh[key] ?? key).replace(/\{(\w+)\}/g, (_, k) => String(params[k] ?? `{${k}}`)),
  };
  interior.init(G);
  interior.setBase(10);
  return {
    G,
    restore: () => {
      homestead.data = savedData;
      homestead.load(savedHome);
    },
  };
}

test('interior.locate resolves world, porch, 1F, 2F, balcony, packed and relocated sites', () => {
  const ctx = interiorGame({ x: 300, z: 292, yaw: 0 }, false);
  try {
    assert.deepEqual({ ...interior.locate(200, 10, 200) }, { space: 'world', floor: null, room: null });
    assert.deepEqual({ ...interior.locate(300, 10.4, 295) }, { space: 'world', floor: null, room: null });
    assert.deepEqual({ ...interior.locate(300.5, 10.57, 290.5) }, { space: 'home', floor: '1F', room: 'hall' });
    assert.deepEqual({ ...interior.locate(297, 13.27, 288.4) }, { space: 'home', floor: '2F', room: 'bedroom' });
    assert.deepEqual({ ...interior.locate(300, 13.27, 295.5) }, { space: 'home', floor: '2F', room: 'balcony' });

    homestead.load({ packed: true, site: { x: 300, z: 292, yaw: 0 } }, homeData);
    assert.deepEqual({ ...interior.locate(300.5, 10.57, 290.5) }, { space: 'world', floor: null, room: null });

    homestead.load({ packed: false, site: { x: 140, z: 300, yaw: 0 } }, homeData);
    interior.setBase(10);
    assert.deepEqual({ ...interior.locate(140.5, 10.57, 298.5) }, { space: 'home', floor: '1F', room: 'hall' });
    assert.deepEqual({ ...interior.locate(137, 13.27, 296.4) }, { space: 'home', floor: '2F', room: 'bedroom' });
  } finally { ctx.restore(); }
});

test('interior.locate reuses a single object across consecutive calls', () => {
  const ctx = interiorGame();
  try {
    const first = interior.locate(300.5, 10.57, 290.5);
    const second = interior.locate(200, 10, 200);
    assert.strictEqual(first, second);
  } finally { ctx.restore(); }
});

test('interior.toLocal and interior.toWorld are inverses', () => {
  const ctx = interiorGame({ x: 140, z: 300, yaw: 0.73 }, false);
  try {
    const w = interior.toWorld(3.4, -3.1);
    const l = interior.toLocal(w.x, w.z);
    assert.ok(Math.hypot(l.x - 3.4, l.z - (-3.1)) < 1e-9);
    const back = interior.toWorld(l.x, l.z);
    assert.ok(Math.hypot(back.x - w.x, back.z - w.z) < 1e-9);
  } finally { ctx.restore(); }
});

test('stairs interactable switches owner between 1F and 2F on E', () => {
  const ctx = interiorGame({ x: 300, z: 292, yaw: 0 }, false);
  const { G } = ctx;
  let press = false;
  G.input = { pressed: (a) => (a === 'interact' && press ? ((press = false), true) : false) };
  G.systems = [interior, interact];
  try {
    interact.init(G);
    const s1 = interior.stairPoint('1F');
    G.player.pos = { x: s1.x, y: s1.y, z: s1.z };
    interact.update(G);
    assert.equal(interact.target?.id, 'interior:stairs');
    assert.equal(interact.prompt, '按 E 上楼');

    press = true;
    interact.update(G);
    const up = getActor(G, 'owner');
    assert.equal(up.floor, '2F');
    assert.ok(Math.abs(up.y - (10 + 3.27)) < 1e-6);

    interact.update(G);
    assert.equal(interact.target?.id, 'interior:stairs');
    assert.equal(interact.prompt, '按 E 下楼');

    press = true;
    interact.update(G);
    const down = getActor(G, 'owner');
    assert.equal(down.floor, '1F');
    assert.ok(Math.abs(down.y - (10 + 0.57)) < 1e-6);
  } finally { ctx.restore(); }
});

test('facingWalls hides exterior walls facing the camera', () => {
  assert.deepEqual([...facingWalls(0, 10, 0.25)].sort(), ['front']);
  assert.deepEqual([...facingWalls(-10, 0, 0.25)].sort(), ['left']);
  assert.deepEqual([...facingWalls(-10, 10, 0.25)].sort(), ['front', 'left']);
});

test('radius culler hides meshes beyond 20m and restores original visibility after end', () => {
  const scene = new THREE.Scene();
  const sphereGeo = new THREE.SphereGeometry(1, 6, 4);
  const near = new THREE.Mesh(sphereGeo, new THREE.MeshBasicMaterial());
  near.position.set(5, 0, 0);
  const far = new THREE.Mesh(sphereGeo, new THREE.MeshBasicMaterial());
  far.position.set(30, 0, 0);
  const farHidden = new THREE.Mesh(sphereGeo, new THREE.MeshBasicMaterial());
  farHidden.position.set(35, 0, 0);
  farHidden.visible = false;
  const farPoints = new THREE.Points(sphereGeo, new THREE.PointsMaterial());
  farPoints.position.set(40, 0, 0);
  const farSky = new THREE.Mesh(sphereGeo, new THREE.MeshBasicMaterial({ fog: false }));
  farSky.position.set(45, 0, 0);
  scene.add(near, far, farHidden, farPoints, farSky);

  const culler = createRadiusCuller();
  culler.collect(scene);
  scene.updateMatrixWorld(); // the renderer does this every frame; the culler reads last frame's matrices
  culler.begin(0, 0, 20);
  assert.equal(near.visible, true);
  assert.equal(far.visible, false);
  assert.equal(farHidden.visible, false);
  assert.equal(farPoints.visible, true);
  assert.equal(farSky.visible, true);
  culler.end();
  assert.equal(far.visible, true);
  assert.equal(farHidden.visible, false);
});

test('companion uses floor groundAt, follows owner across floors, and home anchors sit inside rooms', () => {
  const ctx = interiorGame({ x: 300, z: 292, yaw: 0 }, false);
  const { G } = ctx;
  const fp = homeData.footprint;
  for (const [id, room] of [['home_kitchen', 'kitchen'], ['home_living', 'hall'], ['home_bed', 'bedroom'], ['home_bath', 'lounge']]) {
    const a = anchorOf(id, homestead.site);
    const loc = interior.locate(a.x, 10 + (a.floor === '2F' ? 3.27 : 0.57), a.z);
    assert.equal(loc.space, 'home', id);
    assert.equal(loc.room, room, id);
    assert.equal(loc.floor, a.floor, id);
    const local = interior.toLocal(a.x, a.z);
    const margin = Math.min(local.x - fp[0], fp[2] - local.x, local.z - fp[1], fp[3] - local.z);
    assert.ok(margin > 0.3, `${id} keeps >0.3m from outer walls (${margin})`);
  }

  withCatgirl(() => {
    try {
      const savedMode = companion.mode;
      const savedCmd = companion.command;
      const savedPos = { ...companion.pos };
      G.catgirl = catgirl;
      G.companion = companion;
      G.collision = { groundAt: (x, z, y) => (y > 12 ? 13.27 : 10.57) };
      G.world.isHome = () => true;

      companion.mode = 'avatar';
      companion.command = 'follow';
      const s1 = interior.stairPoint('1F');
      G.player.pos = { x: s1.x, y: s1.y, z: s1.z };
      companion.placeAt(G, 300.5, 290.5);
      assert.equal(companion.pos.y, 10.57);

      const s2 = interior.stairPoint('2F');
      G.player.pos = { x: s2.x, y: s2.y, z: s2.z };
      companion.update(G, 0.016);
      assert.equal(getActor(G, 'catgirl').floor, '2F');
      assert.equal(companion.pos.y, 13.27);

      companion.mode = 'observation';
      catgirl.tripAt = null;
      catgirl.homeSite = { x: 300, z: 292 };
      catgirl.location = 'home_bed';
      companion.placeAt(G, 300.5, 290.5, 10.57);
      assert.equal(getActor(G, 'catgirl').floor, '1F');
      companion.update(G, 0.1);
      assert.equal(getActor(G, 'catgirl').floor, '2F');
      assert.ok(Math.hypot(companion.pos.x - s2.x, companion.pos.z - s2.z) < 0.05, 'arrives at 2F stairs first');
      for (let i = 0; i < 60; i++) companion.update(G, 0.1);
      const bed = anchorOf('home_bed', homestead.site);
      assert.ok(Math.hypot(companion.pos.x - bed.x, companion.pos.z - bed.z) < 0.25, 'walks to bed on 2F');
      assert.equal(companion.pos.y, 13.27);

      // Heading out to the yard from 2F goes down the stairs, not over the balcony.
      catgirl.location = 'yard';
      companion.update(G, 0.1);
      const down = interior.stairPoint('1F', {});
      assert.equal(getActor(G, 'catgirl').floor, '1F');
      assert.ok(Math.hypot(companion.pos.x - down.x, companion.pos.z - down.z) < 0.05, 'arrives at 1F stairs first');
      assert.ok(Math.abs(companion.pos.y - down.y) < 1e-6);

      companion.mode = savedMode;
      companion.command = savedCmd;
      Object.assign(companion.pos, savedPos);
    } finally { ctx.restore(); }
  });
});

test('createCutawayView coordinates layer hiding, camera clamp, fog veil and 20m culling end-to-end', () => {
  const ctx = interiorGame({ x: 300, z: 292, yaw: 0 }, false);
  const { G } = ctx;
  const savedCompanion = G.companion;
  const savedPos = { ...companion.pos };
  try {
    const src = new THREE.Group();
    const boxGeo = new THREE.BoxGeometry(1, 1, 1);
    const mat = new THREE.MeshBasicMaterial();
    const addPart = (name, x, y, z) => {
      const m = new THREE.Mesh(boxGeo, mat);
      m.name = name;
      m.position.set(x, y, z);
      src.add(m);
    };
    addPart('SM_RoofPanel_0', 0, 5.5, 0);
    addPart('SM_Foundation', 0, 0, 0);
    addPart('SM_Balcony_Floor', 0, 3.0, 5.0);
    addPart('SM_Floor_2F', 0, 3.0, 0);
    addPart('SM_Wall_Front_1F', 0, 1.5, 4.0);
    addPart('SM_Wall_Left_1F', -4.8, 1.5, 0);
    addPart('SM_Wall_Front_2F', 0, 4.2, 4.0);
    addPart('SM_Band_Lower', 0, 1.8, 0);
    // Give SM_Band_Lower wide footprint so it matches *.ring rule.
    src.getObjectByName('SM_Band_Lower').scale.set(10, 0.2, 8);
    const shell = prepareCabinShell(src);

    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0xaabbcc, 10, 100);
    const homeGroup = new THREE.Group();
    homeGroup.position.set(300, 10, 292);
    const cabinOutdoor = shell.model.clone(true);
    homeGroup.add(cabinOutdoor);
    const near = new THREE.Mesh(new THREE.SphereGeometry(1), mat);
    near.position.set(308, 10, 292);
    const far = new THREE.Mesh(new THREE.SphereGeometry(1), mat);
    far.position.set(340, 10, 292);
    scene.add(homeGroup, near, far);

    const camera = new THREE.PerspectiveCamera();
    camera.position.set(300, 16, 304);
    const world3d = { scene, homeGroup, cabinOutdoor, cabinShell: shell, camera, pitch: 0.35, dist: 20 };
    const cutaway = createCutawayView(world3d);

    // 1. Avatar enters 1F with camera at +Z.
    G.mode = 'avatar';
    G.player.pos = { x: 300.5, y: 10.57, z: 290.5 };
    const cam1 = cutaway.syncCamera(G, 0.1);
    assert.equal(cutaway.active, true);
    assert.equal(cutaway.floor, '1F');
    assert.equal(interior.cutaway.active, true);
    assert.ok(world3d.pitch >= 0.75);
    assert.ok(world3d.dist >= 8 && world3d.dist <= 14);
    assert.ok(Math.abs(cam1.minY - (10 + 0.57 + 1.1)) < 1e-6);

    cutaway.syncHome(G);
    assert.equal(cabinOutdoor.visible, false);
    assert.equal(shell.cutaway.visible, true);
    assert.equal(shell.layers.roof.visible, false);
    assert.equal(shell.layers.balcony.visible, false);
    assert.equal(shell.layers['1F'].ring.visible, false);
    assert.equal(shell.layers['2F'].front.visible, false);
    assert.equal(shell.layers['1F'].front.visible, false);
    assert.equal(shell.layers['1F'].left.visible, true);

    const veil = scene.getObjectByName('interior:veil');
    assert.ok(veil && veil.visible);
    scene.updateMatrixWorld();
    cutaway.beginRender(G);
    assert.equal(near.visible, true);
    assert.equal(far.visible, false);
    assert.deepEqual(veil.material.uniforms.uColor.value.toArray(), scene.fog.color.toArray());
    cutaway.endRender();
    assert.equal(far.visible, true);

    // 2. Orbit camera to -X -> left wall hides, front wall restores.
    camera.position.set(288, 16, 292);
    cutaway.syncHome(G);
    assert.equal(shell.layers['1F'].left.visible, false);
    assert.equal(shell.layers['1F'].front.visible, true);

    // 3. Switch to 2F -> balcony, 2F floor and 1F walls visible, 2F facing wall hidden.
    camera.position.set(300, 18, 304);
    G.player.pos = { x: 303.4, y: 13.27, z: 288.9 };
    const cam2 = cutaway.syncCamera(G, 0.1);
    assert.equal(cutaway.floor, '2F');
    assert.ok(Math.abs(cam2.minY - (10 + 3.27 + 1.1)) < 1e-6);
    cutaway.syncHome(G);
    assert.equal(shell.layers.balcony.visible, true);
    assert.equal(shell.layers['2F'].floor.visible, true);
    // The ground floor below is drawn as one merged block that casts no shadow.
    assert.equal(shell.layers['1F'].whole.visible, true);
    assert.equal(shell.layers['1F'].front.visible, false);
    assert.equal(shell.layers['1F'].inner.visible, false);
    assert.ok(shell.layers['1F'].whole.children.length > 0);
    assert.ok(shell.layers['1F'].whole.children.every((m) => !m.castShadow));
    assert.ok(shell.layers['1F'].inner.children.every((m) => !m.castShadow));
    assert.ok(shell.layers['1F'].left.children.some((m) => m.castShadow));
    assert.equal(shell.layers['2F'].front.visible, false);

    // 4. Exit front door -> outdoor cabin and original camera limits restore.
    G.player.pos = { x: 300, y: 10, z: 300 };
    cutaway.syncCamera(G, 0.1);
    assert.equal(cutaway.active, false);
    assert.equal(world3d.pitch, 0.35);
    assert.equal(world3d.dist, 20);
    cutaway.syncHome(G);
    assert.equal(cabinOutdoor.visible, true);
    G.player.pos = { x: 300.5, y: 10.57, z: 290.5 };
    cutaway.syncCamera(G, 0.1);
    cutaway.syncHome(G);
    assert.equal(cutaway.floor, '1F');
    assert.equal(shell.layers['1F'].whole.visible, false);
    assert.equal(shell.layers['1F'].inner.visible, true);
    G.player.pos = { x: 300, y: 10, z: 300 };
    cutaway.syncCamera(G, 0.1);
    cutaway.syncHome(G);
    assert.equal(shell.cutaway.visible, false);
    assert.equal(veil.visible, false);

    // 5. Observation mode activates cutaway when companion is inside.
    G.mode = 'observation';
    G.companion = companion;
    companion.pos = { x: 300.5, y: 10.57, z: 290.5 };
    cutaway.syncCamera(G, 0.1);
    assert.equal(cutaway.active, true);
    assert.equal(cutaway.floor, '1F');
  } finally {
    G.companion = savedCompanion;
    Object.assign(companion.pos, savedPos);
    ctx.restore();
  }
});

// --- T05 furniture placement + one item catalog ---
const furnitureSpecs = JSON.parse(fs.readFileSync(new URL('../data/home/furniture.json', import.meta.url), 'utf8'));
const specOf = (id) => furnitureSpecs.find((e) => e.id === id) || null;

function furnitureGame() {
  const ctx = interiorGame({ x: 300, z: 292, yaw: 0 }, false);
  const { G } = ctx;
  const emitted = [];
  const emit = G.events.emit.bind(G.events);
  G.events.emit = (name, payload) => { emitted.push(name); return emit(name, payload); };
  G.logs = [];
  G.log = (text) => G.logs.push(text);
  G.city = { items: itemCatalog, item: (id) => itemCatalog.find((i) => i.id === id) || null, shops: [] };
  G.economy = economy;
  furniture.G = G;
  furniture.setCatalog(furnitureSpecs);
  G.furniture = furniture;
  const groupState = { items: null, transform: null, cleared: 0 };
  G.collision = {
    group: () => ({
      setItems: (items) => { groupState.items = items; },
      setTransform: (...t) => { groupState.transform = t; },
      clear: () => { groupState.cleared += 1; groupState.items = []; },
    }),
  };
  return { ...ctx, G, emitted, groupState };
}

test('starter furniture passes the placement rules it is checked against', () => {
  const space = buildSpace(homeData);
  const placed = homestead.load({ packed: false, site: { x: 0, z: 0 } }, homeData).furniture;
  for (const f of placed) {
    const res = checkPlacement(space, f, specOf(f.id), placed, specOf);
    assert.equal(res.ok, true, `${f.id} at ${f.x},${f.z}: ${res.reason} ${res.other?.id || ''}`);
  }
});

test('placement rules reject outside, walls, stairs, doors and overlap; rugs go under furniture', () => {
  const space = buildSpace(homeData);
  const table = { uid: 't', id: 'coffee_table', floorId: '1F', x: 0, z: -2, yaw: 0 };
  const check = (item, placed = [table]) => checkPlacement(space, item, specOf(item.id), placed, specOf);
  assert.equal(check({ id: 'sofa', floorId: '1F', x: 0, z: 3.5, yaw: 0 }).reason, 'outside');
  assert.equal(check({ id: 'sofa', floorId: '1F', x: -4.0, z: -2, yaw: 0 }).reason, 'wall');
  assert.equal(check({ id: 'sofa', floorId: '1F', x: 3.4, z: -1, yaw: 0 }).reason, 'stairs');
  assert.equal(check({ id: 'sofa', floorId: '1F', x: 0, z: 1.3, yaw: 0 }).reason, 'door');
  assert.equal(check({ id: 'sofa', floorId: '1F', x: 0.2, z: -2, yaw: 0 }).reason, 'overlap');
  assert.equal(check({ id: 'rug', floorId: '1F', x: 0, z: -2, yaw: 0 }).ok, true);
  assert.equal(check({ id: 'rug', floorId: '1F', x: 0.3, z: -2, yaw: 0 }, [{ uid: 'r', id: 'rug', floorId: '1F', x: 0, z: -2, yaw: 0 }]).reason, 'overlap');
  assert.equal(check({ id: 'sofa', floorId: '2F', x: 0.2, z: -2, yaw: 0 }).ok, true, 'other floor does not collide');
  assert.equal(check({ id: 'plant', floorId: '2F', x: 3, z: 3.5, yaw: 0 }).ok, true, 'balcony is placeable');
  assert.equal(check({ id: 'plant', floorId: '1F', x: 3, z: 3.5, yaw: 0 }).reason, 'outside', 'porch is not');
});

test('wall-backed furniture snaps flush to the nearest wall and faces the room', () => {
  const space = buildSpace(homeData);
  const w = snapToWall(space, { id: 'wardrobe', floorId: '2F', x: -4.3, z: -1.8, yaw: 0 }, specOf('wardrobe'));
  assert.equal(w.yaw, Math.PI / 2);
  assert.ok(Math.abs(w.x - (-4.89 + 0.34 + 0.005)) < 1e-6);
  const b = snapToWall(space, { id: 'bookshelf', floorId: '1F', x: 2, z: -5.5, yaw: 0 }, specOf('bookshelf'));
  assert.equal(b.yaw, 0);
  assert.ok(Math.abs(b.z - (-5.9 + 0.175 + 0.005)) < 1e-6);
  const free = snapToWall(space, { id: 'chair', floorId: '1F', x: -4.5, z: -2, yaw: 0 }, specOf('chair'));
  assert.equal(free.x, -4.5, 'pieces without a back are not snapped');
  assert.deepEqual([snapYaw(0.2), snapYaw(Math.PI), snapYaw(-Math.PI / 2), snapYaw(Math.PI * 1.5), snapYaw(7)], [0, Math.PI, -Math.PI / 2, -Math.PI / 2, 0]);
});

test('collision boxes follow quarter turns, skip rugs and sit on their floor', () => {
  const items = collisionItems([
    { id: 'sofa', floorId: '1F', x: 1, z: 2, yaw: 0 },
    { id: 'sofa', floorId: '2F', x: 1, z: 2, yaw: Math.PI / 2 },
    { id: 'rug', floorId: '1F', x: 0, z: 0, yaw: 0 },
  ], specOf, { '1F': 0.57, '2F': 3.27 });
  assert.equal(items.length, 2);
  assert.ok(Math.abs(items[0].hw - (0.95 - 0.02)) < 1e-6 && Math.abs(items[0].hd - (0.425 - 0.02)) < 1e-6);
  assert.ok(Math.abs(items[1].hw - (0.425 - 0.02)) < 1e-6 && Math.abs(items[1].hd - (0.95 - 0.02)) < 1e-6);
  assert.equal(items[1].y0, 3.27);
  assert.ok(Math.abs(items[1].y1 - (3.27 + 0.81)) < 1e-6);
});

test('furniture place, move and pickup go through homestead.mutate and keep stock in step', () => {
  const { G, emitted, restore } = furnitureGame();
  try {
    const before = homestead.property.updatedAt;
    const sofas = homestead.stockCount('sofa');
    const bad = furniture.place(G, 'sofa', { floorId: '1F', x: 3.4, z: -1, yaw: 0 });
    assert.equal(bad.ok, false);
    assert.equal(bad.reason, 'stairs');
    assert.equal(homestead.property.updatedAt, before, 'a rejected placement changes nothing');

    const put = furniture.place(G, 'sofa', { floorId: '1F', x: 0.52, z: -1.03, yaw: 0.1 });
    assert.equal(put.ok, true);
    const sofa = homestead.property.furniture.find((f) => f.uid === put.uid);
    assert.deepEqual([sofa.x, sofa.z, sofa.yaw, sofa.roomId], [0.5, -1.05, 0, 'hall']);
    assert.equal(homestead.stockCount('sofa'), sofas - 1);

    assert.equal(furniture.move(G, put.uid, { floorId: '2F', x: 2, z: -1, yaw: Math.PI / 2 }).ok, true);
    assert.equal(homestead.property.furniture.find((f) => f.uid === put.uid).roomId, 'lounge');

    assert.equal(furniture.pickup(G, put.uid).ok, true);
    assert.equal(homestead.property.furniture.some((f) => f.uid === put.uid), false);
    assert.equal(homestead.stockCount('sofa'), sofas);
    assert.deepEqual(emitted.filter((e) => e.startsWith('furniture:')), ['furniture:placed', 'furniture:moved', 'furniture:removed']);

    homestead.mutate(G, (p) => { p.stock.sofa = 0; });
    assert.equal(furniture.place(G, 'sofa', { floorId: '1F', x: 0.5, z: -1, yaw: 0 }).reason, 'stock');
  } finally { restore(); }
});

test('furniture goods are bought into the home stock, sold from it and never eaten', () => {
  const { G, restore } = furnitureGame();
  const saved = { coins: economy.coins, inventory: { ...economy.inventory }, G: economy.G };
  try {
    economy.G = G;
    economy.coins = 500;
    economy.inventory = {};
    const n = homestead.stockCount('desk');
    assert.equal(economy.buyItem(G, 'desk').ok, true);
    assert.equal(homestead.stockCount('desk'), n + 1);
    assert.equal(economy.inventory.desk, undefined, 'furniture never lands in the bag inventory');
    assert.equal(economy.count('desk'), n + 1);
    assert.equal(economy.coins, 500 - 70);
    assert.equal(economy.useItem(G, 'desk').reason, 'furniture');
    const rows = bagRows(G).filter((r) => r.kind === 'furniture');
    assert.ok(rows.some((r) => r.id === 'desk' && r.count === n + 1 && r.name === '书桌'));
    assert.equal(economy.sellItem(G, 'desk').ok, true);
    assert.equal(homestead.stockCount('desk'), n);
    assert.equal(economy.coins, 500 - 70 + 35);
  } finally {
    economy.coins = saved.coins;
    economy.inventory = saved.inventory;
    economy.G = saved.G;
    restore();
  }
});

test('placement mode opens only indoors, previews, places, picks up and stores', () => {
  const { G, restore, groupState } = furnitureGame();
  try {
    G.player.pos = { x: 200, y: 10, z: 200 };
    assert.equal(furniture.openBuild(G, 'sofa').reason, 'notHome');
    assert.equal(G.buildOpen, undefined);

    G.player.pos = { x: 300.5, y: 10.57, z: 290.5 };
    assert.equal(furniture.openBuild(G, 'sofa').ok, true);
    assert.equal(G.buildOpen, true);
    let pv = furniture.previewAt(G, '1F', 3.4, -1);
    assert.equal(pv.ok, false);
    assert.equal(pv.reason, 'stairs');
    assert.equal(furniture.commit(G).ok, false);
    furniture.rotateHeld();
    assert.equal(furniture.build.held.yaw, Math.PI / 2);
    pv = furniture.previewAt(G, '1F', 0.5, -1.4);
    assert.equal(pv.ok, true);
    const n = homestead.property.furniture.length;
    assert.equal(furniture.commit(G).ok, true);
    assert.equal(homestead.property.furniture.length, n + 1);
    assert.equal(furniture.build.held, null);

    // Hover the new sofa, pick it up, put it back into stock with X.
    furniture.previewAt(G, '1F', 0.5, -1.4);
    const uid = furniture.build.hover;
    assert.ok(uid);
    assert.equal(furniture.commit(G).picked, uid);
    assert.equal(furniture.build.held.uid, uid);
    const stock = homestead.stockCount('sofa');
    assert.equal(furniture.store(G).ok, true);
    assert.equal(homestead.stockCount('sofa'), stock + 1);
    assert.equal(homestead.property.furniture.length, n);

    furniture.syncColliders(G);
    assert.deepEqual(groupState.transform, [300, 10, 292, 0]);
    assert.equal(groupState.items.length, homestead.property.furniture.length);

    assert.equal(furniture.closeBuild(G), true);
    assert.equal(G.buildOpen, false);
  } finally {
    furniture.closeBuild(G);
    restore();
  }
});

test('every system that reads input stands down while the placement mode is open', () => {
  for (const [file, pattern] of [
    ['../src/player/player.js', /G\.buildOpen\) return;/],
    ['../src/combat/combat.js', /!G\.buildOpen/],
    ['../src/interact/interact.js', /G\.buildOpen/],
    ['../src/render/three-world.js', /!G\.buildOpen && G\.input\?\.pressed\?\.\('switchMode'\)/],
  ]) {
    assert.match(fs.readFileSync(new URL(file, import.meta.url), 'utf8'), pattern, file);
  }
});

test('mouse attacks and camera drags start only on the 3D viewport', () => {
  const src = fs.readFileSync(new URL('../src/core/input.js', import.meta.url), 'utf8');
  assert.match(src, /window\.addEventListener\('mousedown',[\s\S]*?e\.target\?\.id !== 'view'[\s\S]*?down = \{ code, moved: 0 \}/);
});
