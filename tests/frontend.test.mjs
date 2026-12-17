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
import { filterBagRows } from '../src/ui/inventory-view.js';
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
import { createCabinGarden } from '../src/render/cabin-garden.js';
import { createCabinAccents, createCozyLantern } from '../src/render/cabin-accents.js';
import { createHomeTerrain } from '../src/render/home-terrain.js';
import { facingWalls, createRadiusCuller, createCutawayView } from '../src/render/cutaway-view.js';
import { interiorSystem as interior } from '../src/interior/interior.js';
import { roomOf, completeProperty, normalizeProperty, migratePropertyLayout, propertyLayout } from '../src/homestead/property.js';
import { furnitureSystem as furniture } from '../src/furniture/furniture.js';
import { playerSystem } from '../src/player/player.js';
import { applyOwnerPose } from '../src/render/owner-pose.js';
const playerSystemSnapshot = (G) => playerSystem.snapshot.call(G.player, G);
import { buildSpace, checkPlacement, snapToWall, snapYaw, collisionItems } from '../src/furniture/layout.js';
import { MagicFX } from '../src/render/magic-fx.js';
import { wallFaces, wallsFromData } from '../src/furniture/wallpaper.js';
import { buildWallpaperGeometry } from '../src/render/wallpaper-view.js';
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
const terrainBuf = fs.readFileSync(fileURLToPath(new URL('../data/world/realms.i16', import.meta.url)));
const terrain = Float32Array.from(new Int16Array(terrainBuf.buffer.slice(terrainBuf.byteOffset, terrainBuf.byteOffset + terrainBuf.byteLength)), (v) => v / 16);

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
const wallpaperData = JSON.parse(fs.readFileSync(fileURLToPath(new URL('../data/home/wallpapers.json', import.meta.url)), 'utf8'));
const localeEn = JSON.parse(fs.readFileSync(fileURLToPath(new URL('../locales/en.json', import.meta.url)), 'utf8'));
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
    assert.ok(['food', 'gift', 'material', 'furniture', 'wallpaper', 'seed'].includes(item.kind), `${item.id}.kind`);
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
  G.mode = 'avatar';
  G.player = { pos: { x: 0, z: 0 } };
  G.city.shops = [{ id: 'general', x: 0, z: 0 }];
  const result = economy.sellItem(G, 'wood', 'general');
  assert.equal(result.ok, true);
  assert.equal(result.price, 2);
  assert.equal(economy.coins, 12);
  assert.equal(economy.count('wood'), 1);
  assert.deepEqual(emitted.map(([name]) => name), ['economy:sell']);
  assert.equal(economy.sellItem(G, 'key').ok, false);
  assert.equal(economy.sellItem(G, 'wood').ok, false);
  assert.equal(economy.sellItem(G, 'wood', 'general').ok, true);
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
  assert.ok(height > 0.3 && height < 6, `lake dock height ${height}`);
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
  assert.equal(teleports.length, 39);
  const regions = new Set(worldSlice.regions.map((region) => region.id));
  for (const node of teleports) assert.ok(regions.has(node.region), node.id);
  assert.equal(teleports.filter((node) => node.unlocked).length, 1);

  teleport.nodes = teleports.map((node) => ({ ...node }));
  const G = fakeGame();
  assert.equal(teleport.unlockByRegion(G, 'highpass'), true);
  assert.equal(teleport.nodes.find((node) => node.id === 'west_way').unlocked, true);
  assert.equal(teleport.unlockByRegion(G, 'highpass'), false);
});

test('a lit gate opens the destination map instead of teleporting onto itself', () => {
  teleport.nodes = teleports.map((node) => ({ ...node }));
  const logs = [];
  const opened = [];
  const G = {
    ...fakeGame(),
    log: (text) => logs.push(text),
    mode: 'avatar',
    player: { pos: { x: 312, y: 0, z: 312 }, flying: false },
    world: { heightAt: () => 3 },
    ui: { openTeleportMap: (id) => { opened.push(id); return true; } },
  };
  const homeHit = teleport.interactables().find((hit) => hit.id === 'teleport:home_gate');
  assert.equal(homeHit.label().key, 'interact.travel');

  // Only home is lit: nowhere to go yet, so nothing opens and the owner hears why.
  assert.equal(homeHit.use(G), false);
  assert.deepEqual(opened, []);
  assert.deepEqual(logs, ['log.teleportNoDest']);

  teleport.unlock(G, 'lake_dock');
  assert.equal(homeHit.use(G), true);
  assert.deepEqual(opened, ['home_gate']);
  assert.equal(G.player.pos.x, 312, 'using the gate alone must not move the owner');
  assert.deepEqual(teleport.destinations('home_gate').map((n) => n.id), ['lake_dock']);

  assert.equal(teleport.travel(G, 'home_gate', 'home_gate'), false);
  assert.equal(teleport.travel(G, 'meadow_stone', 'lake_dock'), false, 'a dark gate is not a departure point');
  assert.equal(teleport.travel(G, 'home_gate', 'glowwood_way'), false, 'a dark gate is not a destination');
  assert.equal(teleport.travel(G, 'home_gate', 'lake_dock'), true);
  const dock = teleport.nodes.find((n) => n.id === 'lake_dock');
  assert.deepEqual([G.player.pos.x, G.player.pos.y, G.player.pos.z, G.player.flying], [dock.x, 3, dock.z, false]);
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

test('interact shows teleport prompt for unlocked node and opens the destination map on E', () => {
  const savedNodes = teleport.nodes;
  const savedShops = city.shops;
  teleport.nodes = teleports.map((n) => ({ ...n, unlocked: n.id === 'town_gate' || n.id === 'home_gate' }));
  city.shops = [];
  try {
    const opened = [];
    const h = interactHarness({ ui: { openTeleportMap: (id) => { opened.push(id); return true; } } });
    h.G.player.pos = { x: 199, y: 0, z: -118 };
    interact.update(h.G);
    assert.equal(interact.prompt, '按 E 在灯镇法阵选择传送目的地');
    h.pressInteract();
    interact.update(h.G);
    assert.deepEqual(opened, ['town_gate']);
    assert.equal(h.G.player.pos.x, 199, 'E alone does not move the owner');
    assert.ok(!h.emitted.some((e) => e.name === 'teleport:use'));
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
    assert.equal(interact.prompt, '按 E 在花甸石选择传送目的地');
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
    assert.equal(interact.prompt, '按 E 在灯镇法阵选择传送目的地');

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
    assert.equal(interact.prompt, '按 E 在近法阵选择传送目的地');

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
    assert.equal(interact.prompt, '按 E 在家门口选择传送目的地');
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
    assert.deepEqual({ ...catgirl.intent() }, { kind: 'location', location: 'meadow', x: catgirl.intent().x, z: catgirl.intent().z, use: null, spot: null });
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

const homeData = JSON.parse(fs.readFileSync(new URL('./fixtures/interior-v1.json', import.meta.url), 'utf8'));
const cozyHomeData = JSON.parse(fs.readFileSync(new URL('../data/home/interior.json', import.meta.url), 'utf8'));

test('owner bathing pose remains centred inside a rotated tub and resets when standing', () => {
  const owner = new THREE.Group(), point = new THREE.Vector3();
  const player = { pos: { x: 0, y: 0.3, z: 0 }, pose: 'lie', yaw: 0 };
  for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
    player.yaw = yaw;
    applyOwnerPose(owner, player, true);
    owner.updateMatrixWorld(true);
    for (const y of [0.2, 1.99]) {
      point.set(0, y, 0).applyMatrix4(owner.matrixWorld);
      assert.ok(Math.hypot(point.x, point.z) < 0.8, 'head and feet inside tub long axis');
      assert.ok(Math.abs(point.y - 0.58) < 1e-6, 'lie flat at the water surface');
      assert.ok(Math.abs(point.x * Math.cos(yaw) - point.z * Math.sin(yaw)) < 1e-6, 'follow the slot facing');
    }
  }
  player.pose = 'stand';
  applyOwnerPose(owner, player, false);
  assert.deepEqual(owner.scale.toArray(), [1, 1, 1]);
  assert.deepEqual(owner.position.toArray(), [0, 0.3, 0]);
  assert.equal(owner.rotation.x, 0);
});

test('catgirl bath presentation stays centred with head above the rim and resets after bathing', async () => {
  const { createCatgirlSprite } = await import('../src/render/catgirl-sprite.js');
  const originalLoad = THREE.TextureLoader.prototype.loadAsync;
  THREE.TextureLoader.prototype.loadAsync = async () => new THREE.Texture();
  try {
    const sprite = await createCatgirlSprite({ scene: new THREE.Scene() });
    const camera = new THREE.PerspectiveCamera();
    camera.position.set(4, 6, 5);
    const input = { x: 2, y: 0.3, z: -3, face: 0, speed: 0, dt: 0.01, camera, pose: 'bath' };
    sprite.update(input);
    sprite.mesh.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(sprite.mesh);
    assert.equal(sprite.mesh.position.x, input.x);
    assert.equal(sprite.mesh.position.z, input.z);
    assert.equal(sprite.mesh.rotation.z, 0);
    assert.ok(box.min.y < 0.88 && box.max.y > 0.88 && box.max.y < 1.4, 'lower body inside tub and head visible');
    input.pose = 'stand';
    sprite.update(input);
    assert.deepEqual(sprite.mesh.scale.toArray(), [1, 1, 1]);
    assert.ok(sprite.mesh.position.y > input.y);
  } finally { THREE.TextureLoader.prototype.loadAsync = originalLoad; }
});

test('layout upgrades are explicit and conserve each id, UID and colour without granting absent furniture', () => {
  const old = completeProperty(normalizeProperty({ packed: false, furniture: null }, homeData), homeData);
  old.furniture[0].variant = 'sage';
  old.furniture.push({ uid: 'f100', id: 'bookshelf', floorId: '1F', x: -4, z: 0, yaw: 0, variant: 'walnut' });
  old.furniture.push({ uid: 'f101', id: 'chair', floorId: '1F', x: -3, z: 0, yaw: 0, variant: 'rose' });
  const source = JSON.stringify(old);
  const preserved = completeProperty(normalizeProperty(old, cozyHomeData), cozyHomeData);
  assert.equal(preserved.layoutVersion, 1);
  assert.deepEqual(preserved.furniture.map(({ roomId, outdoor, ...f }) => f), old.furniture.map(({ roomId, outdoor, ...f }) => f));
  const legacy = propertyLayout(cozyHomeData, preserved);
  assert.deepEqual(legacy.walls, homeData.walls);
  const counts = (p) => {
    const out = { ...p.stock };
    for (const f of p.furniture) out[f.id] = (out[f.id] || 0) + 1;
    return Object.fromEntries(Object.entries(out).filter(([, n]) => n > 0).sort());
  };
  const catalog = JSON.parse(fs.readFileSync(new URL('../data/home/furniture.json', import.meta.url)));
  const result = migratePropertyLayout(old, cozyHomeData, (id) => catalog.find((f) => f.id === id));
  assert.equal(result.ok, true);
  const moved = result.property;
  assert.equal(moved.layoutVersion, 2);
  assert.deepEqual(counts(moved), counts(old), 'per-id placed + stock totals are unchanged');
  for (const oldPiece of old.furniture) {
    const retained = moved.furniture.find((f) => f.uid === oldPiece.uid);
    assert.equal(retained?.id, oldPiece.id);
    assert.equal(retained.variant, oldPiece.variant || 'default');
  }
  assert.equal(moved.furniture.some((f) => f.id === 'shower'), false, 'no free sellable furniture');
  assert.equal(JSON.stringify(old), source, 'upgrade is copy-on-write');
  assert.deepEqual(completeProperty(normalizeProperty(moved, { ...cozyHomeData, version: 99 }), cozyHomeData), moved, 'catalog version changes never rearrange an existing layout');
  for (const layoutVersion of [0, 1, 2]) {
    const empty = completeProperty(normalizeProperty({ furniture: [], stock: {}, layoutVersion }, cozyHomeData), cozyHomeData);
    assert.equal(empty.furniture.length, 0);
    assert.deepEqual(counts(migratePropertyLayout(empty, cozyHomeData, (id) => catalog.find((f) => f.id === id)).property), {});
  }
  const bad = structuredClone(old);
  bad.furniture.push({ uid: 'custom', id: 'bed', floorId: '2F', x: 0.65, z: -3, yaw: 0, variant: 'walnut' });
  const before = JSON.stringify(bad);
  assert.equal(migratePropertyLayout(bad, cozyHomeData, (id) => catalog.find((f) => f.id === id)).ok, false, 'invalid extras require manual placement, not destructive migration');
  assert.equal(JSON.stringify(bad), before);
});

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
  const threshold = shell.colliders.find((c) => c.shape === 'platform' && Math.abs(c.x) < 0.01 && Math.abs(c.z - 1.9925) < 0.01 && Math.abs(c.top - 3.3) < 0.01);
  assert.ok(threshold, 'the low balcony threshold is a walkable platform');
  const previousG = collision.G;
  collision.G = { world: { heightAt: () => 0 } };
  collision.reset();
  try {
    collision.group('balcony-door-test').setItems(shell.colliders);
    for (let z = 1.45; z <= 3.5; z += 0.05) {
      const p = { x: 0, y: 3.27, z };
      collision.resolve(p, 0.35, 1.6);
      assert.ok(Math.abs(p.x) < 1e-6 && Math.abs(p.z - z) < 1e-6, 'the threshold cannot trap the avatar');
      assert.ok(collision.groundAt(0, z, 4.02) >= 3.26, 'balcony passage keeps its supporting floor');
    }
  } finally {
    collision.reset();
    collision.G = previousG;
  }
  const rearGlass = new THREE.Box3().setFromObject(gltf.scene.getObjectByName('SM_BackWin1_Glass'));
  assert.ok(rearGlass.max.y - rearGlass.min.y > 1.3, 'rear glass stands upright in its frame');
  assert.ok(rearGlass.max.z - rearGlass.min.z < 0.001, 'rear glazing has one face instead of overlapping box faces');
  const sideGlass = new THREE.Box3().setFromObject(gltf.scene.getObjectByName('SM_Win_R1_20_Glass'));
  assert.ok(sideGlass.max.z - sideGlass.min.z > 1.1 && sideGlass.max.x - sideGlass.min.x < 0.001, 'side glazing faces the side wall');
});

test('porch supports meet ground and solid steps keep a continuous walking route after relocation', async () => {
  const b = fs.readFileSync(new URL('../assets/models/structures/cabin_shell.glb', import.meta.url));
  const src = (await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), '')).scene;
  const shell = prepareCabinShell(src);
  const feet = [];
  src.updateMatrixWorld(true);
  src.traverse((o) => {
    if (!o.isMesh || !/^SM_(PorchFoot_Base|EntryCheek_|PorchFloor)/.test(o.name)) return;
    const box = new THREE.Box3().setFromObject(o);
    assert.ok(box.min.y + shell.origin.y <= 0.001, `${o.name} reaches ground`);
    if (o.name.startsWith('SM_PorchFoot_Base')) feet.push(o);
  });
  assert.equal(feet.length, 4);
  assert.ok(Math.abs(shell.origin.y - 0.35) < 1e-5 && Math.abs(shell.origin.z + 2.0075) < 1e-5, 'porch edits preserve the cabin frame');
  const savedG = collision.G;
  collision.G = { world: { heightAt: () => 0 } };
  collision.reset();
  const group = collision.group('porch-test').setItems(shell.colliders);
  const walk = (offsetX = 0, offsetY = 0, offsetZ = 0) => {
    for (const x of [-1.4, 0, 1.4]) {
      let y = offsetY;
      for (let z = 7.1; z >= 2.55; z -= 0.025) {
        const p = { x: offsetX + x, y, z: offsetZ + z };
        collision.resolve(p, 0.35, 1.6);
        assert.ok(Math.hypot(p.x - offsetX - x, p.z - offsetZ - z) < 1e-5, `step route at ${x}, ${z} stays clear`);
        const next = collision.groundAt(p.x, p.z, y + 0.2, 0);
        assert.ok(next >= y - 0.025 && next - y <= 0.13, 'solid treads lead up without holes or a tall lip');
        y = next;
      }
      assert.ok(Math.abs(y - offsetY - 0.49) < 0.01, 'the landing keeps its original surface height');
    }
  };
  try {
    walk();
    const side = { x: 2.48, y: 0, z: 3.8 };
    collision.resolve(side, 0.35, 1.6);
    assert.ok(Math.hypot(side.x - 2.48, side.z - 3.8) > 0.1, 'the visible side plinth is solid');
    group.setTransform(100, 20, 200);
    collision.G.world.heightAt = () => 20;
    walk(100, 20, 200);
    group.clear();
    assert.equal(collision.groundAt(100, 206, 21, 0), 20, 'packing removes the stair platforms');
  } finally {
    collision.reset();
    collision.G = savedG;
  }
});

test('leveling a relocated yard removes the old slope foundation collision without moving again', async () => {
  const { world3dSystem } = await import('../src/render/three-world.js');
  const savedG = collision.G;
  const G = { world: { heightAt: () => 0 }, homestead: { packed: false }, collision };
  const renderer = {
    homeTerrain: { active: false }, homeCabinItems: [], homePropItems: [],
    homeFoundationItem: { shape: 'box', x: 0, z: 0, hw: 6, hd: 7, y0: -1, y1: 0.08 },
  };
  collision.G = G;
  collision.reset();
  const sync = () => world3dSystem.syncHomeColliders.call(renderer, G, { x: 100, z: 200 }, 0);
  const probe = () => {
    const p = { x: 100, y: 0, z: 207.1 };
    collision.resolve(p, 0.35, 1.6);
    return Math.hypot(p.x - 100, p.z - 207.1);
  };
  try {
    sync();
    assert.ok(probe() > 0.1, 'the slope fallback is present when leveling is unavailable');
    renderer.homeTerrain.active = true;
    sync();
    assert.ok(probe() < 1e-6, 'a level lawn has no invisible eight-centimetre wall');
    const handles = collision.group('home:cabin').handles;
    sync();
    assert.equal(collision.group('home:cabin').handles, handles, 'stable frames do not rebuild collision groups');
    renderer.homeTerrain.active = false;
    sync();
    assert.ok(probe() > 0.1);
    G.homestead.packed = true;
    sync();
    assert.ok(probe() < 1e-6, 'packing clears the fallback too');
  } finally {
    collision.reset();
    collision.G = savedG;
  }
});

test('garden fences keep four walkable gates and farm stands clear, then move and pack with the home', async () => {
  const load = async (path) => {
    const b = fs.readFileSync(new URL(`../${path}`, import.meta.url));
    return (await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), '')).scene;
  };
  const models = {};
  for (const [key, id] of Object.entries({ fence: 'bld_fence_picket', flower: 'plant_flower_2', bush: 'plant_bush_1' })) {
    models[key] = { scene: await load(`assets/${manifest[id].file}`) };
  }
  const homeGroup = new THREE.Group();
  homeGroup.add(prepareCabinShell(await load('assets/models/structures/cabin_shell.glb')).model);
  const yard = JSON.parse(fs.readFileSync(new URL('../data/home/yard.json', import.meta.url)));
  const layout = JSON.parse(fs.readFileSync(new URL('../data/home/garden.json', import.meta.url)));
  const world = { models, homeGroup, homePropItems: [] };
  const G = { world: { heightAt: () => 0, isWater: () => false }, farm: { yard }, state: { settings: { mute: true } } };
  const before = JSON.stringify(G.state);
  const garden = createCabinGarden(world, G, layout);
  garden.sync({ x: 0, z: 0 }, 0);
  const savedG = collision.G;
  collision.G = G;
  collision.reset();
  const group = collision.group('garden-test').setItems(world.homePropItems);
  const clear = (x, z, y = 0) => {
    const p = { x, y, z };
    collision.resolve(p, 0.3, 1.2);
    assert.ok(Math.hypot(p.x - x, p.z - z) < 1e-6, `walkable at ${x}, ${z}`);
  };
  try {
    for (let offset = -1; offset <= 1; offset += 0.25) {
      for (let d = -1; d <= 1; d += 0.25) {
        clear(offset, layout.fence.cz + layout.fence.rz + d);
        clear(offset, layout.fence.cz - layout.fence.rz + d);
        clear(layout.fence.rx + d, layout.fence.cz + offset);
        clear(-layout.fence.rx + d, layout.fence.cz + offset);
      }
    }
    for (let z = layout.path.start; z <= layout.path.end; z += 0.2) clear(0, z);
    for (const plot of yard.plots) {
      clear(plot.x - yard.box.w / 2 - yard.stand, plot.z);
      clear(plot.x + yard.box.w / 2 + yard.stand, plot.z);
    }
    const panel = world.homePropItems.find((item) => item.shape === 'box');
    const hit = { x: panel.x, y: 0, z: panel.z };
    collision.resolve(hit, 0.3, 1.2);
    assert.ok(Math.hypot(hit.x - panel.x, hit.z - panel.z) > 0.1, 'the visible fence blocks walking');
    const children = [...garden.root.children];
    garden.sync({ x: 0, z: 0 }, 0);
    assert.deepEqual(garden.root.children, children, 'stable frames do not rebuild the garden');
    const flowers = garden.root.children.filter((o) => o.name === 'garden:flower');
    garden.setQuality('low');
    assert.ok(flowers.every((o) => o.count < o.userData.fullCount && !o.castShadow));
    garden.setQuality('high');
    assert.ok(flowers.every((o) => o.count === o.userData.fullCount));
    group.clear();
    clear(panel.x, panel.z);
    G.world.heightAt = () => 4;
    homeGroup.position.set(100, 4, 200);
    garden.sync({ x: 100, z: 200 }, 4);
    assert.notEqual(garden.root.children[0], children[0], 'a new site rebuilds terrain fitting');
    group.setTransform(100, 4, 200).setItems(world.homePropItems);
    clear(panel.x, panel.z);
    const moved = { x: 100 + panel.x, y: 4, z: 200 + panel.z };
    collision.resolve(moved, 0.3, 1.2);
    assert.ok(Math.hypot(moved.x - 100 - panel.x, moved.z - 200 - panel.z) > 0.1, 'fence collisions follow the relocated garden');
    assert.equal(JSON.stringify(G.state), before, 'garden rendering does not write the save or audio settings');
  } finally {
    collision.reset();
    collision.G = savedG;
  }
});

test('cabin accents leave doors and balcony routes clear, follow cutaways and share lantern lighting', async () => {
  const models = {};
  for (const [key, id] of Object.entries({ patioPlant: 'furn_plant', patioTable: 'furn_coffee_table', patioDining: 'furn_dining_table', patioChair: 'furn_chair', flower: 'plant_flower_2', flowerPatch: 'plant_flower_4' })) {
    const b = fs.readFileSync(new URL(`../assets/${manifest[id].file}`, import.meta.url));
    models[key] = { scene: (await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), '')).scene };
  }
  const lantern = createCozyLantern();
  models.gardenLantern = { scene: lantern.scene };
  const front1 = new THREE.Group(), front2 = new THREE.Group();
  const world = { models, homeGroup: new THREE.Group(), homePropItems: [], gardenLanternShade: lantern.shade, cabinOutdoor: { visible: true }, cabinShell: { layers: { '1F': { front: front1 }, '2F': { front: front2 } } } };
  const G = { interior: { cutaway: { floor: '1F' } }, state: { settings: { mute: true } } };
  const saved = JSON.stringify(G.state);
  const layout = JSON.parse(fs.readFileSync(new URL('../data/home/garden.json', import.meta.url)));
  const accents = createCabinAccents(world, G, layout.accents);
  assert.equal(world.homePropItems.length, 9, 'five solid furnishings and four window boxes');
  assert.equal(accents.root.children.length, 4, 'one static batch per visibility section');
  const previousG = collision.G;
  collision.G = G;
  collision.reset();
  const group = collision.group('accent-test').setItems(world.homePropItems);
  const clear = (x, y, z) => {
    const p = { x, y, z };
    collision.resolve(p, 0.3, 1.2);
    assert.ok(Math.hypot(p.x - x, p.z - z) < 1e-6, `accent passage at ${x}, ${z}`);
  };
  try {
    for (let z = 1.5; z <= 7; z += 0.1) clear(0, 0.49, z);
    for (let x = -1.5; x <= 1.5; x += 0.25) for (let z = 1.8; z <= 4.6; z += 0.2) clear(x, 3.35, z);
    const table = world.homePropItems[2];
    const hit = { x: table.x, y: 3.35, z: table.z };
    collision.resolve(hit, 0.3, 1.2);
    assert.ok(Math.hypot(hit.x - table.x, hit.z - table.z) > 0.1, 'the visible table is solid');
    group.setTransform(100, 20, 200);
    clear(table.x, 3.35, table.z);
    const moved = { x: table.x + 100, y: 23.35, z: table.z + 200 };
    collision.resolve(moved, 0.3, 1.2);
    assert.ok(Math.hypot(moved.x - table.x - 100, moved.z - table.z - 200) > 0.1, 'furnishings follow the home transform');
    group.clear();
    clear(moved.x, moved.y, moved.z);
    world.cabinOutdoor.visible = false;
    front1.visible = false;
    accents.syncVisibility();
    assert.equal(accents.groups.balcony.visible, false);
    assert.equal(accents.groups.upperWindow.visible, false);
    assert.equal(accents.groups.lowerWindow.visible, false);
    G.interior.cutaway.floor = '2F';
    accents.syncVisibility();
    assert.equal(accents.groups.balcony.visible, true);
    assert.equal(accents.groups.upperWindow.visible, true);
    front2.visible = false;
    accents.syncVisibility();
    assert.equal(accents.groups.upperWindow.visible, false);
    world.cabinOutdoor.visible = true;
    accents.syncVisibility();
    assert.ok(Object.values(accents.groups).every((o) => o.visible));
    accents.setQuality('low');
    assert.ok(Object.values(accents.groups).every((o) => !o.children[0].castShadow));
    accents.setQuality('high');
    assert.ok(Object.values(accents.groups).every((o) => o.children[0].castShadow));
    accents.updateLight(0);
    assert.equal(lantern.shade.emissiveIntensity, 0);
    accents.updateLight(1);
    assert.equal(lantern.shade.emissiveIntensity, 0.8);
    assert.equal(JSON.stringify(G.state), saved, 'rendering preserves the save and mute setting');
  } finally {
    collision.reset();
    collision.G = previousG;
  }
});

test('yard leveling shares a flat surface, preserves platforms and restores terrain when packed or moved', () => {
  const layout = JSON.parse(fs.readFileSync(new URL('../data/home/garden.json', import.meta.url)));
  const world = {
    rawHeightAt(x, z) { return 20 + x * 0.015 + z * 0.02; },
    heightAt(x, z) { const raw = this.rawHeightAt(x, z); return this.groundPatch?.sample(x, z, raw) ?? raw; },
  };
  const state = { homestead: { site: { x: 0, z: 0 } }, settings: { mute: true } };
  const saved = JSON.stringify(state);
  const terrain = createHomeTerrain({ world, state }, layout);
  terrain.sync({ x: 0, z: 0 }, true);
  assert.ok(terrain.active);
  for (let x = -10; x <= 10; x += 2) {
    for (let z = -6; z <= 10; z += 2) {
      if (Math.hypot(x / layout.fence.rx, (z - layout.fence.cz) / layout.fence.rz) < 1) {
        assert.ok(Math.abs(world.heightAt(x, z) - terrain.level) < 1e-8, 'the lawn and farm use the same flat height');
      }
    }
  }
  assert.equal(world.heightAt(100, 100), world.rawHeightAt(100, 100));
  const edge = layout.fence.rx * layout.ground.outer;
  assert.ok(Math.abs(world.heightAt(edge - 0.001, layout.fence.cz) - world.heightAt(edge + 0.001, layout.fence.cz)) < 0.001, 'the raised bank joins the natural ground continuously');
  const ref = { heightAt: world.rawHeightAt, groundAt: () => 25 };
  terrain.connectReference(ref, null);
  assert.equal(ref.heightAt(0, 0), terrain.level);
  assert.equal(ref.groundAt(0, 0, 30, 0.7), 25, 'existing higher platforms are preserved');
  terrain.sync({ x: 0, z: 0 }, false);
  assert.equal(world.heightAt(0, 0), world.rawHeightAt(0, 0), 'packing restores the old lawn height');
  terrain.sync({ x: 100, z: 200 }, true);
  assert.equal(world.heightAt(0, 0), world.rawHeightAt(0, 0), 'moving restores the former site');
  assert.equal(world.heightAt(100, 200), terrain.level);
  assert.equal(JSON.stringify(state), saved, 'leveling is derived without save mutations');
  const unsafe = { rawHeightAt: () => 0, heightAt: () => 0 };
  const water = createHomeTerrain({ world: unsafe }, layout);
  water.sync({ x: 0, z: 0 }, true);
  assert.equal(water.active, false, 'water is not filled in');
  unsafe.rawHeightAt = (x) => 20 + x;
  water.sync({ x: 1, z: 0 }, true);
  assert.equal(water.active, false, 'steep sites are not raised into a high platform');
  const material = new THREE.MeshStandardMaterial();
  let compiled = 0;
  let userCompile = () => { compiled++; };
  let userKey = () => 'original-terrain';
  const compile = function (shader, renderer) { userCompile.call(this, shader, renderer); };
  const key = function () { return userKey.call(this) + ':reference'; };
  Object.defineProperty(material, 'onBeforeCompile', { configurable: true, get: () => compile, set: (fn) => { userCompile = fn; } });
  Object.defineProperty(material, 'customProgramCacheKey', { configurable: true, get: () => key, set: (fn) => { userKey = fn; } });
  terrain.attachMesh(new THREE.Mesh(new THREE.PlaneGeometry(), material));
  const shader = { uniforms: {}, vertexShader: '#include <common>\n#include <beginnormal_vertex>\n#include <begin_vertex>' };
  material.onBeforeCompile(shader, null);
  assert.equal(compiled, 1, 'accessor-backed reference compile hooks remain intact without recursion');
  assert.ok(material.customProgramCacheKey().includes('original-terrain:reference'));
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
    const flower = new THREE.Group();
    flower.name = 'plant_flower_2';
    const petal = new THREE.Mesh(new THREE.SphereGeometry(0.2), new THREE.MeshBasicMaterial());
    petal.castShadow = true;
    flower.add(petal);
    homeGroup.add(flower);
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
    assert.equal(petal.castShadow, false, 'yard flowers stop casting shadows indoors');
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
    assert.equal(petal.castShadow, true, 'and cast them again outside');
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

test('cozy living kitchen and L-shaped bathroom keep every furnished approach reachable', async () => {
  const { buildRoutes, findRoute, clear } = await import('../src/interior/path.js');
  const { localToCabin } = await import('../src/furniture/layout.js');
  const space = buildSpace(cozyHomeData);
  const pieces = cozyHomeData.starterLayout.map((f, i) => ({ ...f, uid: `cozy${i}` }));
  const routes = buildRoutes(cozyHomeData, pieces, specOf);
  for (const f of pieces) {
    const res = checkPlacement(space, f, specOf(f.id), pieces, specOf);
    assert.equal(res.ok, true, `${f.id}: ${res.reason}`);
    for (const slot of specOf(f.id).use?.slots || []) {
      const target = localToCabin(f, ...slot.approach);
      const start = f.floorId === '2F' ? [3.4, -3.1] : [0, 1.2];
      const path = findRoute(routes[f.floorId], ...start, target.x, target.z);
      const ends = [...start, target.x, target.z];
      let previous = start;
      for (const point of path) {
        assert.ok(clear(routes[f.floorId], ...previous, point.x, point.z, ends), `approach to ${f.id} has no wall or furniture crossing`);
        previous = [point.x, point.z];
      }
    }
  }
  assert.equal(roomOf(cozyHomeData, '2F', 3.4, -3.1).id, 'lounge', 'stairs arrive outside the bathroom');
  assert.equal(roomOf(cozyHomeData, '2F', 1.15, -2.8).id, 'bathroom');
  assert.equal(roomOf(cozyHomeData, '2F', 4.15, -5.25).id, 'bathroom');
});

test('interior finishes retain colour variants and late reference hooks, while room lighting follows cutaway and packing', async () => {
  const { createInteriorFinish, createRoomLighting } = await import('../src/render/interior-finish.js');
  const grain = new THREE.Texture();
  const finish = createInteriorFinish(grain);
  const wood = new THREE.MeshStandardMaterial({ name: 'M_Wood_Warm' });
  const plain = finish.material(wood);
  const tinted = finish.material(plain, 'furniture', '#6b4a33');
  assert.equal(tinted.map, grain);
  assert.equal(tinted.color.getHexString(), '6b4a33');
  assert.equal(finish.material(wood), plain, 'default instances share the refined material');
  let hooks = 0;
  finish.connectReference(() => { hooks++; });
  const floor = finish.cutaway('SM_Floor_2F', wood);
  assert.equal(hooks, 3, 'lazy cutaway materials connect after reference initialization');
  assert.equal(finish.cutaway('SM_WinInset_1', new THREE.MeshStandardMaterial({ name: 'M_Interior_Dark' })), null);
  const shader = { vertexShader: '#include <begin_vertex>', fragmentShader: '#include <color_fragment>\n#include <map_fragment>' };
  floor.onBeforeCompile(shader);
  assert.ok(shader.fragmentShader.includes('roomWet') && shader.fragmentShader.includes('float seam'));
  const renderer = { homeGroup: new THREE.Group(), cabinShell: { interiorFinish: finish } };
  const lighting = createRoomLighting(renderer);
  const G = { interior: { cutaway: { active: true, floor: '1F' } }, homestead: { packed: false, data: cozyHomeData }, state: { settings: { mute: true }, time: { secondsOfDay: 79200 } } };
  const before = JSON.stringify(G.state);
  lighting.update(G, { night: 1 });
  const high = lighting.lights[0].intensity;
  assert.ok(high > 0 && lighting.lights.every((l) => !l.castShadow));
  G.interior.cutaway.floor = '2F';
  lighting.update(G, { night: 1 });
  assert.ok(lighting.lights.every((l) => l.position.y > 4));
  lighting.setQuality('low');
  lighting.update(G, { night: 1 });
  assert.ok(lighting.lights[0].intensity < high);
  G.homestead.packed = true;
  lighting.update(G, { night: 1 });
  assert.ok(lighting.lights.every((l) => l.intensity === 0));
  G.homestead.packed = false;
  G.interior.cutaway.active = false;
  lighting.update(G, { day: 1 });
  assert.ok(lighting.lights.every((l) => l.intensity === 0));
  assert.equal(renderer.homeGroup.children.length, 2, 'floor switches reuse one fixed two-light pool');
  assert.equal(JSON.stringify(G.state), before, 'rendering preserves clock and mute');
});

test('remodelled cabin walls keep full collision height while its cutaway uses low partitions', async () => {
  const buf = fs.readFileSync(new URL('../assets/models/structures/cabin_shell.glb', import.meta.url));
  const gltf = await new GLTFLoader().parseAsync(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), '');
  const shell = prepareCabinShell(gltf.scene, null, cozyHomeData);
  const inner = shell.walls.filter((w) => w.side === 'inner');
  assert.equal(inner.filter((w) => w.floor === '1F').length, 0);
  assert.equal(inner.length, cozyHomeData.partitions.length);
  for (const p of cozyHomeData.partitions) {
    const [x0, z0, x1, z1] = p.rect;
    const wall = inner.find((w) => Math.abs(w.x0 - x0) < 1e-5 && Math.abs(w.z0 - z0) < 1e-5 && Math.abs(w.x1 - x1) < 1e-5 && Math.abs(w.z1 - z1) < 1e-5);
    assert.ok(wall, 'render geometry matches the placement boundary');
    assert.ok(Math.abs(wall.y1 - wall.y0 - p.height) < 1e-5);
  }
  const material = shell.layers['2F'].inner.children[0].material;
  const shader = { vertexShader: '#include <begin_vertex>', fragmentShader: '#include <color_fragment>' };
  material.onBeforeCompile(shader);
  assert.match(shader.vertexShader, /transformed.y=min/);
  assert.ok(inner.some((w) => w.y1 - w.y0 > 2.3), 'visual cutaway retains full-height physical walls');
  assert.equal(shell.colliders.length, 138);
});

test('interior openings have solid inner trim on all sides and both floors', async () => {
  const { interiorFrames } = await import('../src/render/cabin-openings.js');
  const buf = fs.readFileSync(new URL('../assets/models/structures/cabin_shell.glb', import.meta.url));
  const { scene } = await new GLTFLoader().parseAsync(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), '');
  const shell = prepareCabinShell(scene, null, cozyHomeData);
  const frames = interiorFrames(scene);
  assert.deepEqual([...new Set(frames.map((f) => f.key))].sort(), ['1F.back', '1F.front', '1F.left', '1F.right', '2F.back', '2F.front', '2F.left', '2F.right']);
  for (const f of frames) {
    f.geometry.computeBoundingBox();
    const box = f.geometry.boundingBox;
    assert.ok(box.max.distanceTo(box.min) > 0.03);
    assert.equal(f.material.transparent, false);
    assert.ok([...f.geometry.attributes.position.array].every(Number.isFinite));
  }
  assert.equal(shell.interiorFinish.cutaway('SM_SliderCurtain_1', new THREE.MeshStandardMaterial()), null);
  assert.equal(shell.interiorFinish.cutaway('SM_Win_F2_L_Shutter_1', new THREE.MeshStandardMaterial()), null);
});

test('removed doorway stub leaves no visual partition or invisible collision', () => {
  for (const list of [cozyHomeData.partitions, cozyHomeData.walls, cozyHomeData.routeBlocks]) {
    assert.ok(!list.some((p) => p.floor === '2F' && p.rect[0] <= 0.65 && p.rect[2] >= 0.65 && p.rect[1] <= -0.2 && p.rect[3] >= -0.2));
  }
});

test('room fixture batching preserves model bounds and transparent glass', async () => {
  const { createInteriorFinish } = await import('../src/render/interior-finish.js');
  for (const id of ['kitchen_sink', 'fridge', 'vanity', 'toilet', 'shower']) {
    const buf = fs.readFileSync(new URL(`../assets/models/furniture/interior/${id}.glb`, import.meta.url));
    const { scene } = await new GLTFLoader().parseAsync(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), '');
    const before = new THREE.Box3().setFromObject(scene);
    createInteriorFinish().furniture(scene);
    const after = new THREE.Box3().setFromObject(scene);
    assert.ok(before.min.distanceTo(after.min) < 1e-5 && before.max.distanceTo(after.max) < 1e-5, id);
    assert.ok(scene.children.length <= 6, 'bounded draw calls per fixture');
    if (id === 'shower') {
      const glass = scene.children.find((m) => m.material.transparent).material;
      assert.equal(glass.depthWrite, false);
      assert.ok(glass.opacity < 0.3 && glass.forceSinglePass);
    }
  }
});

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
    G.mode = 'avatar';
    G.player = { pos: { x: 100, z: 100 } };
    G.city = { ...G.city, shops: [{ id: 'general', x: 100, z: 100 }] };
    assert.equal(economy.sellItem(G, 'desk', 'general').ok, true);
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

// --- T06 furniture use: slots, reservations, owner E prompts, catgirl activities ---
function useGame() {
  const ctx = furnitureGame();
  const { G } = ctx;
  const savedCookedAt = economy.cookedAt;
  economy.cookedAt = null;
  furniture.occupied.clear();
  furniture.claims.owner = null;
  furniture.claims.catgirl = null;
  furniture._use.rev = -1;
  G.catgirl = catgirl;
  G.companion = companion;
  G.time = { now: 0, band: 'night', season: 'spring', weather: 'sunny' };
  G.player.using = null;
  G.player.pose = 'stand';
  const saved = {
    activity: catgirl.activity, location: catgirl.location, tripAt: catgirl.tripAt, trip: catgirl.trip,
    homeSite: catgirl.homeSite, G: catgirl._G, mode: companion.mode, cmd: companion.command, pos: { ...companion.pos },
  };
  catgirl._G = G;
  catgirl.homeSite = { x: 300, z: 292 };
  catgirl.trip = null;
  catgirl.tripAt = null;
  const bed = homestead.property.furniture.find((f) => f.id === 'bed');
  const chair = homestead.property.furniture.find((f) => f.id === 'chair');
  return {
    ...ctx, G, bed, chair,
    restore: () => {
      economy.cookedAt = savedCookedAt;
      furniture.occupied.clear();
      furniture.claims.owner = null;
      furniture.claims.catgirl = null;
      catgirl.activity = saved.activity;
      catgirl.location = saved.location;
      catgirl.tripAt = saved.tripAt;
      catgirl.trip = saved.trip;
      catgirl.homeSite = saved.homeSite;
      catgirl._G = saved.G;
      companion.mode = saved.mode;
      companion.command = saved.cmd;
      companion.pose = 'stand';
      companion.using = null;
      Object.assign(companion.pos, saved.pos);
      ctx.restore();
    },
  };
}

test('slot points follow the piece, its floor and its facing', () => {
  const { G, bed, restore } = useGame();
  try {
    const p = furniture.slotPoint(G, bed.uid, 0, {});
    const spec = specOf('bed');
    const s = spec.use.slots[0];
    assert.ok(Math.abs(p.x - (300 + bed.x + s.at[0])) < 1e-6);
    assert.ok(Math.abs(p.z - (292 + bed.z + s.at[2])) < 1e-6);
    assert.ok(Math.abs(p.y - (10 + 3.27 + 0.55)) < 1e-6);
    assert.deepEqual([p.pose, p.floorId, p.type], ['lie', '2F', 'sleep']);
    assert.ok(Math.abs(p.floorY - 13.27) < 1e-6);
  } finally { restore(); }
});

test('reservations hand out free slots and never give one slot to two actors', () => {
  const { G, bed, chair, restore } = useGame();
  try {
    const c = furniture.claim(G, 'catgirl', 'sleep', null);
    assert.equal(c.uid, bed.uid);
    const o = furniture.findUse(G, 'sleep', 'owner', null);
    assert.equal(o.uid, bed.uid);
    assert.notEqual(o.slot, c.slot, 'the owner gets the other side of the bed');
    assert.ok(furniture.use(G, o.uid, o.slot, 'owner', 'owner'));
    assert.equal(furniture.use(G, bed.uid, c.slot, 'owner'), null, 'a taken slot cannot be grabbed');
    assert.equal(furniture.release(G, 'catgirl'), true);
    assert.deepEqual(furniture.freeSlots(bed.uid, 'catgirl'), [c.slot]);

    // A chair has one slot; when the catgirl sits there the owner is told it is full.
    furniture.release(G, 'owner');
    const sit = furniture.use(G, chair.uid, 0, 'catgirl');
    assert.ok(sit);
    const item = furniture.interactables(G).find((i) => i.id === `furniture:${chair.uid}`);
    assert.equal(item.canUse(G).ok, false);
    assert.equal(item.canUse(G).reasonKey, 'furniture.full');
    // Moving or storing the piece frees whoever was on it.
    assert.equal(furniture.pickup(G, chair.uid).ok, true);
    assert.equal(furniture.claims.catgirl, null);
  } finally { restore(); }
});

test('the owner lies down with E, stands up beside the bed and saves that spot', () => {
  const { G, bed, restore } = useGame();
  try {
    const near = furniture.slotPoint(G, bed.uid, 1, {});
    G.player.pos = { x: near.ax, y: near.floorY, z: near.az };
    const items = furniture.interactables(G);
    const offer = items.find((i) => i.id === `furniture:${bed.uid}`);
    assert.ok(offer);
    assert.equal(offer.label(G).key, 'furniture.use.sleep');
    assert.ok(!items.some((i) => i.id.startsWith('furniture:') && homestead.property.furniture.find((f) => `furniture:${f.uid}` === i.id)?.id === 'cat_bed'), 'the cat bed is hers');
    assert.equal(offer.use(G), true);
    assert.equal(G.player.pose, 'lie');
    assert.equal(G.player.using.uid, bed.uid);
    assert.ok(Math.abs(G.player.pos.y - (13.27 + 0.55)) < 1e-6);
    assert.equal(offer.where(G), null, 'no lie-down prompt while lying');
    assert.ok(furniture.interactables(G)[0].where(G), 'stand-up prompt is offered');
    const snap = playerSystemSnapshot(G);
    assert.ok(Math.abs(snap.x - near.ax) < 1e-6 && Math.abs(snap.y - near.floorY) < 1e-6);
    assert.equal(furniture.release(G, 'owner'), true);
    assert.equal(G.player.using, null);
    assert.equal(G.player.pose, 'stand');
    assert.ok(Math.abs(G.player.pos.x - near.ax) < 1e-6 && Math.abs(G.player.pos.y - near.floorY) < 1e-6);
  } finally { restore(); }
});

test('in avatar mode the catgirl shares the bed the owner lies in and gets up with them', () => {
  const { G, bed, restore } = useGame();
  try {
    companion.mode = 'avatar';
    companion.command = 'follow';
    const near = furniture.slotPoint(G, bed.uid, 0, {});
    G.player.pos = { x: near.ax, y: near.floorY, z: near.az };
    assert.equal(furniture.ownerUse(G, bed.uid), true);
    furniture.syncUse(G);
    const share = furniture.claims.catgirl;
    assert.equal(share.uid, bed.uid);
    assert.equal(share.reason, 'share');
    assert.notEqual(share.slot, furniture.claims.owner.slot);
    assert.ok(G.logs.includes('她也钻进了被窝。'));
    for (let i = 0; i < 30; i++) companion.update(G, 0.1);
    assert.equal(companion.pose, 'lie');
    const sp = furniture.slotPoint(G, bed.uid, share.slot, {});
    assert.ok(Math.abs(companion.pos.y - sp.y) < 1e-6);
    furniture.release(G, 'owner');
    furniture.syncUse(G);
    assert.equal(furniture.claims.catgirl, null);
    companion.update(G, 0.1);
    assert.equal(companion.pose, 'stand');
  } finally { restore(); }
});

test('her sleep activity reserves the bed, walks her there and lets go when it ends', () => {
  const { G, bed, restore } = useGame();
  try {
    G.mode = 'observation';
    companion.mode = 'observation';
    const sleep = { id: 'sleep', name: '睡觉', location: 'home_bed', duration: 28800, needs: {}, tags: ['home', 'night'], use: 'sleep' };
    companion.placeAt(G, 300.5, 290.5, 10.57);
    catgirl.start(G, sleep, true);
    assert.equal(furniture.claims.catgirl.uid, bed.uid);
    assert.equal(catgirl.intent().use.uid, bed.uid);
    for (let i = 0; i < 80; i++) companion.update(G, 0.1);
    assert.equal(getActor(G, 'catgirl').floor, '2F');
    assert.equal(companion.pose, 'lie');
    const sp = furniture.slotPoint(G, bed.uid, furniture.claims.catgirl.slot, {});
    assert.ok(Math.hypot(companion.pos.x - sp.x, companion.pos.z - sp.z) < 1e-6);
    catgirl.activity = null;
    catgirl.syncUse(G);
    assert.equal(furniture.claims.catgirl, null);
  } finally { restore(); }
});

test('activities that need missing furniture score lower; packing frees everything', () => {
  const { G, bed, restore } = useGame();
  try {
    const tv = { id: 'tv', name: '看电视', location: 'home_living', duration: 1200, base: 1, needs: { mood: 9 }, tags: ['home', 'evening'], use: 'watch' };
    const noUse = { ...tv, use: undefined };
    const r = Math.random;
    Math.random = () => 0;
    try {
      assert.ok(Math.abs(catgirl.score(noUse, G) - catgirl.score(tv, G) - 30) < 1e-6, 'no tv stand placed yet');
    } finally { Math.random = r; }
    furniture.use(G, bed.uid, 0, 'catgirl');
    homestead.mutate(G, (p) => { p.packed = true; });
    furniture.syncUse(G);
    assert.equal(furniture.claims.catgirl, null);
  } finally { restore(); }
});

test('every catgirl furniture use type has a piece in the catalog', () => {
  const types = new Set(furnitureSpecs.filter((e) => e.use).map((e) => e.use.type));
  const acts = JSON.parse(fs.readFileSync(new URL('../data/catgirl/activities.json', import.meta.url), 'utf8'));
  for (const a of acts) if (a.use) assert.ok(types.has(a.use), `${a.id} uses ${a.use}`);
  assert.ok(acts.some((a) => a.id === 'nap' && a.use === 'nap'));
});

test('walking past the stairs to the stove keeps her on the ground floor', () => {
  const { G, restore } = useGame();
  try {
    G.mode = 'observation';
    companion.mode = 'observation';
    // Collision reports the stair treads under her feet, like the real cabin does.
    G.collision.groundAt = (x, z, y) => {
      const l = interior.toLocal(x, z, {});
      if (l.x > 2.78 && l.x < 4.03 && l.z > -2.46 && l.z < 1.14) return 10.35 + (1.14 - l.z) / 3.6 * 2.47;
      return y > 12.5 ? 13.27 : 10.57;
    };
    const s1 = interior.stairPoint('1F', {});
    companion.placeAt(G, s1.x, s1.z, s1.y);
    const cook = { id: 'cook', name: '做饭', location: 'home_kitchen', duration: 1500, needs: {}, tags: ['home'], use: 'cook' };
    catgirl.start(G, cook, true);
    const claim = furniture.claims.catgirl;
    assert.equal(claim.type, 'cook');
    for (let i = 0; i < 200; i++) companion.update(G, 0.05);
    const sp = furniture.slotPoint(G, claim.uid, claim.slot, {});
    assert.ok(Math.hypot(companion.pos.x - sp.x, companion.pos.z - sp.z) < 1e-6, 'arrives at the stove');
    assert.equal(getActor(G, 'catgirl').floor, '1F');
    assert.equal(companion.pose, 'stand');
    assert.equal(companion.using.uid, claim.uid);
  } finally { restore(); }
});

// --- T07 indoor environment: lamps, muffled ambience, sleeping through the night ---
test('lamps glow at dusk and night only, on the floor being shown', async () => {
  const { createFurnitureView, lampLevel } = await import('../src/render/furniture-view.js');
  assert.equal(lampLevel({ night: 0, dusk: 0 }), 0);
  assert.equal(lampLevel({ night: 1, dusk: 0 }), 1);
  assert.ok(lampLevel({ night: 0, dusk: 1 }) > 0.5);
  const { G, restore } = useGame();
  try {
    const homeGroup = new THREE.Group();
    const world3d = { homeGroup, daylightMood: { night: 1, dusk: 0 } };
    const view = createFurnitureView(world3d);
    G.interior.cutaway.active = true;
    G.interior.cutaway.floor = '1F';
    view.syncLamps(G);
    const lamp = homestead.property.furniture.find((f) => f.id === 'floor_lamp');
    const L = specOf('floor_lamp').light;
    assert.ok(view.lamps[0].light.intensity > 0);
    assert.ok(Math.abs(view.lamps[0].light.position.x - lamp.x) < 1e-6);
    assert.ok(Math.abs(view.lamps[0].light.position.y - (0.57 + L.at[1])) < 1e-6);
    assert.equal(view.lamps[1].light.intensity, 0, 'only one lamp is placed on 1F');
    G.interior.cutaway.floor = '2F';
    view.syncLamps(G);
    assert.equal(view.lamps[0].light.intensity, 0, 'no lamp on 2F yet');
    G.interior.cutaway.floor = '1F';
    world3d.daylightMood = { night: 0, dusk: 0 };
    view.syncLamps(G);
    assert.equal(view.lamps[0].light.intensity, 0, 'off in daylight');
    const lights = [];
    homeGroup.traverse((o) => { if (o.isLight) lights.push(o); });
    assert.equal(lights.length, 2, 'a fixed pool of two lights');
  } finally {
    G.interior.cutaway.active = false;
    G.interior.cutaway.floor = null;
    restore();
  }
});

test('indoors the outdoor ambience is muffled but the rain on the roof stays', () => {
  const out = ambienceTargets({ band: 'afternoon', weather: 'rain' });
  const inn = ambienceTargets({ band: 'afternoon', weather: 'rain', indoor: 1 });
  assert.ok(inn.amb_rain > 0.4 && inn.amb_rain < out.amb_rain);
  const day = ambienceTargets({ band: 'afternoon', weather: 'sunny', indoor: 1 });
  assert.ok(day.amb_meadow > 0 && day.amb_meadow < 0.35);
});

test('lying in bed at night for a moment sleeps through to the morning, closer when together', async () => {
  const { isNight, secondsUntilMorning } = await import('../src/furniture/use.js');
  assert.equal(isNight(23 * 3600), true);
  assert.equal(isNight(3 * 3600), true);
  assert.equal(isNight(12 * 3600), false);
  assert.equal(secondsUntilMorning(23 * 3600), 7.5 * 3600);
  assert.equal(secondsUntilMorning(2 * 3600), 4.5 * 3600);
  const { G, bed, restore } = useGame();
  const savedRel = { ...catgirl.relationship };
  const savedNeeds = { ...catgirl.needs };
  try {
    companion.mode = 'avatar';
    companion.command = 'follow';
    let jumped = 0;
    G.events.on('time:jump', ({ seconds }) => { jumped = seconds; });
    G.time = { secondsOfDay: 23 * 3600, advance(g, s) { this.secondsOfDay = (this.secondsOfDay + s) % 86400; } };
    const near = furniture.slotPoint(G, bed.uid, 0, {});
    G.player.pos = { x: near.ax, y: near.floorY, z: near.az };
    furniture.ownerUse(G, bed.uid);
    furniture.syncUse(G, 1);
    assert.equal(furniture.claims.catgirl.reason, 'share');
    const intimacy = catgirl.relationship.intimacy;
    furniture.syncUse(G, 1);
    assert.equal(jumped, 0, 'not yet');
    furniture.syncUse(G, 1.2);
    assert.equal(jumped, 7.5 * 3600);
    assert.equal(G.time.secondsOfDay, 6.5 * 3600);
    assert.equal(catgirl.relationship.intimacy, Math.min(100, intimacy + 2));
    assert.ok(G.logs.some((l) => l.includes('一起睡到了天亮')));
    furniture.syncUse(G, 5);
    assert.equal(G.time.secondsOfDay, 6.5 * 3600, 'morning is not night: no second jump');
  } finally {
    Object.assign(catgirl.relationship, savedRel);
    Object.assign(catgirl.needs, savedNeeds);
    restore();
  }
});

test('placement changes can be undone one by one and the room reset to the starter layout', () => {
  const { G, restore } = useGame();
  try {
    furniture._history.length = 0;
    const start = JSON.stringify(homestead.property.furniture.map((f) => [f.id, f.x, f.z]));
    const sofas = homestead.stockCount('sofa');
    furniture.openBuild(G, 'sofa');
    furniture.previewAt(G, '1F', 0.5, -1.4);
    assert.equal(furniture.commit(G).ok, true);
    assert.equal(homestead.stockCount('sofa'), sofas - 1);
    const stove = homestead.property.furniture.find((f) => f.id === 'stove');
    furniture.previewAt(G, '1F', stove.x, stove.z);
    furniture.commit(G);
    furniture.store(G);
    assert.equal(homestead.property.furniture.some((f) => f.id === 'stove'), false);
    assert.equal(furniture.undo(G).ok, true, 'stove comes back');
    assert.ok(homestead.property.furniture.some((f) => f.id === 'stove'));
    assert.equal(furniture.undo(G).ok, true, 'sofa goes back to stock');
    assert.equal(homestead.stockCount('sofa'), sofas);
    assert.equal(JSON.stringify(homestead.property.furniture.map((f) => [f.id, f.x, f.z])), start);
    assert.equal(furniture.undo(G).ok, false);

    // Move the bed away, add a sofa, then reset: starter set back in place, the sofa in stock.
    const bed = homestead.property.furniture.find((f) => f.id === 'bed');
    assert.equal(furniture.move(G, bed.uid, { floorId: '2F', x: 2, z: -1, yaw: 0 }).ok, true);
    furniture.place(G, 'sofa', { floorId: '1F', x: 0.5, z: -1.4, yaw: 0 });
    assert.equal(furniture.resetLayout(G).ok, true);
    assert.equal(JSON.stringify(homestead.property.furniture.map((f) => [f.id, f.x, f.z])), start);
    assert.equal(homestead.stockCount('sofa'), sofas);
    assert.equal(furniture.undo(G).ok, true, 'a reset can be undone too');
    assert.ok(homestead.property.furniture.some((f) => f.id === 'sofa'));
  } finally {
    furniture.closeBuild(G);
    furniture._history.length = 0;
    restore();
  }
});

test('side by side at the table for a while counts once as time together', () => {
  const { G, restore } = useGame();
  const savedRel = { ...catgirl.relationship };
  try {
    companion.mode = 'avatar';
    companion.command = 'follow';
    const table = homestead.property.furniture.find((f) => f.id === 'dining_table');
    const near = furniture.slotPoint(G, table.uid, 0, {});
    G.player.pos = { x: near.ax, y: near.floorY, z: near.az };
    assert.equal(furniture.ownerUse(G, table.uid), true);
    furniture.syncUse(G, 0.1);
    assert.equal(furniture.claims.catgirl?.reason, 'share');
    for (let i = 0; i < 40; i++) companion.update(G, 0.1);
    assert.ok(companion.using);
    const before = catgirl.relationship.intimacy;
    furniture.syncUse(G, 10);
    assert.equal(catgirl.relationship.intimacy, before);
    furniture.syncUse(G, 6);
    assert.equal(catgirl.relationship.intimacy, Math.min(100, before + 1));
    furniture.syncUse(G, 30);
    assert.equal(catgirl.relationship.intimacy, Math.min(100, before + 1), 'once per sitting');
    assert.ok(G.logs.includes('和她一起吃了顿饭。'));
  } finally {
    Object.assign(catgirl.relationship, savedRel);
    restore();
  }
});

// --- indoor routes ---
test('indoor routes go round partitions and through the doors', async () => {
  const { buildRoutes, findRoute, clear } = await import('../src/interior/path.js');
  const R = buildRoutes(homeData);
  const r = (f, a, b) => findRoute(R[f], a[0], a[1], b[0], b[1]).map((p) => [+p.x.toFixed(2), +p.z.toFixed(2)]);
  assert.equal(clear(R['1F'], 0, 6, 0, 1.2), true, 'straight in through the front door');
  assert.equal(clear(R['1F'], 3, 6, 3, 0), false, 'not through the wall beside it');
  assert.deepEqual(r('1F', [0, 6], [2.4, -4.96]), [[0, 1.2], [2.4, -4.96]]);
  const dining = r('1F', [0.5, -1.5], [-2.8, -2.4]);
  assert.ok(dining.length > 1 && dining.some(([x, z]) => z > -0.41), 'goes round the north end of the living partition');
  const bed = r('2F', [3.4, -3.1], [-3, -3.6]);
  assert.ok(bed.some(([x, z]) => z < -4.01), 'goes round the bedroom partition');
  const out = r('1F', [0, 0], [0, -14]);
  assert.deepEqual(out[0], [0, 2.9], 'leaves by the front door');
  for (let i = 1; i < out.length; i++) assert.ok(clear(R['1F'], out[i - 1][0], out[i - 1][1], out[i][0], out[i][1]));
});

test('she walks in by the front door instead of through the wall', () => {
  const { G, restore } = useGame();
  try {
    G.mode = 'observation';
    companion.mode = 'observation';
    companion.placeAt(G, 300 + 3, 292 + 6, 10);
    const cook = { id: 'cook', name: '做饭', location: 'home_kitchen', duration: 1500, needs: {}, tags: ['home'], use: 'cook' };
    catgirl.start(G, cook, true);
    let crossed = null;
    let prev = interior.toLocal(companion.pos.x, companion.pos.z, {});
    for (let i = 0; i < 400; i++) {
      companion.update(G, 0.05);
      const l = interior.toLocal(companion.pos.x, companion.pos.z, {});
      if (prev.z > 1.99 && l.z <= 1.99) crossed = (prev.x + l.x) / 2;
      prev = l;
    }
    assert.ok(crossed !== null, 'she came inside');
    assert.ok(Math.abs(crossed) < 0.57, `through the door opening (x=${crossed})`);
    const sp = furniture.slotPoint(G, furniture.claims.catgirl.uid, furniture.claims.catgirl.slot, {});
    assert.ok(Math.hypot(companion.pos.x - sp.x, companion.pos.z - sp.z) < 1e-6);
  } finally { restore(); }
});

test('the owner cooks a dish at the stove, at most once an hour', () => {
  const { G, restore } = useGame();
  const saved = { inventory: { ...economy.inventory }, G: economy.G };
  try {
    economy.G = G;
    economy.inventory = {};
    furniture._cookedAt = undefined;
    companion.command = 'stay';
    G.time = { now: 1000, secondsOfDay: 12 * 3600 };
    const stove = homestead.property.furniture.find((f) => f.id === 'stove');
    const near = furniture.slotPoint(G, stove.uid, 0, {});
    G.player.pos = { x: near.ax, y: near.floorY, z: near.az };
    assert.equal(furniture.ownerUse(G, stove.uid), true);
    furniture.syncUse(G, 2);
    assert.equal(economy.inventory.home_meal, undefined);
    furniture.syncUse(G, 2.5);
    assert.equal(economy.inventory.home_meal, 1);
    assert.equal(G.player.using, null, 'steps back from the stove');
    assert.equal(G.city.item('home_meal').kind, 'food');
    furniture.ownerUse(G, stove.uid);
    furniture.syncUse(G, 5);
    assert.equal(economy.inventory.home_meal, 1, 'not again within the hour');
    G.time.now += 3600;
    furniture.ownerUse(G, stove.uid);
    furniture.syncUse(G, 5);
    assert.equal(economy.inventory.home_meal, 2);
  } finally {
    economy.inventory = saved.inventory;
    economy.G = saved.G;
    furniture._cookedAt = undefined;
    restore();
  }
});

test('cooking together at the stove: she comes to help, the dish is better and it counts as time together', () => {
  const { G, restore } = useGame();
  const saved = {
    inventory: { ...economy.inventory }, G: economy.G,
    mood: catgirl.needs.mood, intimacy: catgirl.relationship.intimacy,
  };
  try {
    economy.G = G;
    economy.inventory = {};
    furniture._cookedAt = undefined;
    companion.mode = 'avatar';
    companion.command = 'follow';
    catgirl.needs.mood = 50;
    catgirl.relationship.intimacy = 20;
    G.time = { now: 1000, secondsOfDay: 18 * 3600 };
    const events = [];
    const emit = G.events.emit;
    G.events.emit = (name, e) => { if (name === 'furniture:together') events.push(e); return emit?.(name, e); };
    const stove = homestead.property.furniture.find((f) => f.id === 'stove');
    const near = furniture.slotPoint(G, stove.uid, 0, {});
    G.player.pos = { x: near.ax, y: near.floorY, z: near.az };
    assert.equal(furniture.ownerUse(G, stove.uid), true);
    assert.equal(G.player.using.slot, 0, 'the owner takes the main slot');
    furniture.syncUse(G, 0.1);
    assert.equal(furniture.claims.catgirl?.uid, stove.uid);
    assert.equal(furniture.claims.catgirl.slot, 1, 'she takes the helper slot beside the stove');
    assert.ok(G.logs.includes('她系上围裙，凑到你旁边帮忙。'));
    furniture.syncUse(G, 4);
    assert.equal(economy.inventory.home_meal, undefined, 'waits for her instead of cooking alone');
    for (let i = 0; i < 40; i++) companion.update(G, 0.1);
    assert.equal(companion.using?.uid, stove.uid);
    const helper = furniture.slotPoint(G, stove.uid, 1, {});
    assert.ok(Math.hypot(companion.pos.x - helper.x, companion.pos.z - helper.z) < 1e-3);
    furniture.syncUse(G, 3);
    assert.equal(economy.inventory.duo_meal, undefined, 'not done before 6 s together');
    furniture.syncUse(G, 3.5);
    assert.equal(economy.inventory.duo_meal, 1);
    assert.equal(economy.inventory.home_meal, undefined);
    assert.equal(G.city.item('duo_meal').kind, 'food');
    assert.equal(catgirl.needs.mood, 54);
    assert.equal(catgirl.relationship.intimacy, 21);
    assert.ok(G.logs.some((l) => l.includes('一起做的家常菜')));
    assert.equal(G.player.using, null, 'steps back from the stove');
    assert.deepEqual(events.map((e) => e.type), ['cook']);
    furniture.syncUse(G, 0.1);
    assert.equal(furniture.claims.catgirl, null, 'she leaves the stove with the owner');
    // Within the hour: no second dish and no second reward.
    furniture.ownerUse(G, stove.uid);
    furniture.syncUse(G, 0.1);
    for (let i = 0; i < 40; i++) companion.update(G, 0.1);
    furniture.syncUse(G, 7);
    assert.equal(economy.inventory.duo_meal, 1);
    assert.equal(catgirl.relationship.intimacy, 21);
    // The served dish at the table is the one cooked together.
    assert.equal(furniture.dish(G).id, 'duo_meal');
  } finally {
    economy.inventory = saved.inventory;
    economy.G = saved.G;
    catgirl.needs.mood = saved.mood;
    catgirl.relationship.intimacy = saved.intimacy;
    furniture._cookedAt = undefined;
    restore();
  }
});

test('she cooks at the main slot on her own, and the owner joins her from the side', () => {
  const { G, restore } = useGame();
  try {
    const stove = homestead.property.furniture.find((f) => f.id === 'stove');
    const mine = furniture.findUse(G, 'cook', 'catgirl', furniture.slotPoint(G, stove.uid, 1, {}));
    assert.equal(mine.slot, 0, 'main slot preferred even when the helper slot is nearer');
    furniture.use(G, stove.uid, 0, 'catgirl', 'activity');
    const near = furniture.slotPoint(G, stove.uid, 0, {});
    G.player.pos = { x: near.ax, y: near.floorY, z: near.az };
    assert.equal(furniture.ownerUse(G, stove.uid), true);
    assert.equal(G.player.using.slot, 1);
  } finally { restore(); }
});

test('a cooked dish served at the table is eaten together and feeds her', () => {
  const { G, restore } = useGame();
  const saved = {
    inventory: { ...economy.inventory }, G: economy.G,
    hunger: catgirl.needs.hunger, intimacy: catgirl.relationship.intimacy,
  };
  try {
    economy.G = G;
    economy.inventory = { home_meal: 1 };
    companion.mode = 'avatar';
    companion.command = 'follow';
    const table = homestead.property.furniture.find((f) => f.id === 'dining_table');
    const near = furniture.slotPoint(G, table.uid, 0, {});
    G.player.pos = { x: near.ax, y: near.floorY, z: near.az };
    assert.equal(furniture.ownerUse(G, table.uid), true);
    assert.ok(G.logs.includes('把家常菜端上了餐桌。'));
    assert.equal(economy.inventory.home_meal, 1, 'still in the bag until she joins');
    furniture.syncUse(G, 0.1);
    for (let i = 0; i < 40; i++) companion.update(G, 0.1);
    assert.ok(companion.using);
    furniture.syncUse(G, 10);
    assert.equal(economy.inventory.home_meal, 1, 'not eaten before 15 s');
    furniture.syncUse(G, 6);
    assert.equal(economy.inventory.home_meal, undefined);
    assert.equal(catgirl.needs.hunger, Math.min(100, saved.hunger + 40));
    assert.ok(G.logs.includes('和她一起把家常菜吃完了，她满足地眯起了眼睛。'));
    furniture.syncUse(G, 30);
    assert.equal(economy.inventory.home_meal, undefined, 'one dish per sitting');
    // Standing up before she joins leaves the dish in the bag.
    economy.inventory = { home_meal: 1 };
    furniture.release(G, 'owner');
    G.player.pos = { x: near.ax, y: near.floorY, z: near.az };
    furniture.ownerUse(G, table.uid);
    furniture.release(G, 'owner');
    assert.equal(economy.inventory.home_meal, 1);
  } finally {
    economy.inventory = saved.inventory;
    economy.G = saved.G;
    catgirl.needs.hunger = saved.hunger;
    catgirl.relationship.intimacy = saved.intimacy;
    restore();
  }
});

test("when she cooks at home she leaves a dish in the owner's bag", () => {
  const { G, restore } = useGame();
  const saved = { inventory: { ...economy.inventory }, G: economy.G, at: catgirl._cookedForAt };
  try {
    economy.G = G;
    economy.inventory = {};
    catgirl._cookedForAt = undefined;
    G.time = { now: 5000, band: 'evening', season: 'spring', weather: 'sunny' };
    assert.equal(catgirl.cookForOwner(G, { id: 'cook' }), 'home_meal');
    assert.equal(economy.inventory.home_meal, 1);
    assert.ok(G.logs.includes('她把刚做好的家常菜放进了你的行囊。'));
    G.time.now += 3600;
    assert.equal(catgirl.cookForOwner(G, { id: 'cook' }), null, 'not again within six game hours');
    G.time.now += 6 * 3600;
    assert.equal(catgirl.cookForOwner(G, { id: 'cook' }), 'home_meal');
    assert.equal(economy.inventory.home_meal, 2);
    assert.equal(catgirl.cookForOwner(G, { id: 'read' }), null);
  } finally {
    economy.inventory = saved.inventory;
    economy.G = saved.G;
    catgirl._cookedForAt = saved.at;
    restore();
  }
});

test('she reacts once to each new kind of furniture and remembers it in the save', () => {
  const { G, restore } = useGame();
  const saved = { seen: catgirl.seenFurniture.slice(), mood: catgirl.needs.mood };
  try {
    catgirl.seenFurniture = [];
    catgirl.needs.mood = 50;
    assert.equal(catgirl.noticeFurniture(G, 'sofa'), true);
    assert.ok(G.logs.at(-1).includes('沙发'));
    assert.equal(catgirl.needs.mood, 53);
    assert.equal(catgirl.noticeFurniture(G, 'sofa'), false);
    assert.equal(catgirl.noticeFurniture(G, 'desk'), true);
    assert.equal(G.logs.at(-1), '她好奇地围着新的书桌转了一圈。');
    assert.deepEqual(catgirl.snapshot().seenFurniture, ['sofa', 'desk']);
  } finally {
    catgirl.seenFurniture = saved.seen;
    catgirl.needs.mood = saved.mood;
    restore();
  }
});

test('asked from the radial in avatar mode she goes to the furniture, then comes back to follow', () => {
  const { G, restore } = useGame();
  const saved = { activities: catgirl.activities, asked: catgirl.asked };
  try {
    G.mode = 'avatar';
    companion.mode = 'avatar';
    companion.command = 'follow';
    G.world.isHome = () => true;
    const bath = { id: 'bath', name: '洗澡', location: 'home_bath', duration: 1200, needs: { hygiene: 45 }, tags: ['home'], use: 'bath' };
    const read = { id: 'read', name: '看书', location: 'home_living', duration: 1200, needs: { mood: 8 }, tags: ['home'] };
    catgirl.activities = [bath, read];
    G.player.pos = { x: 300.5, y: 10.57, z: 290.5 };
    companion.placeAt(G, 301, 291, 10.57);
    catgirl.activity = null;
    const res = catgirl.request(G, 'bath');
    assert.equal(res.ok, true);
    assert.equal(furniture.claims.catgirl?.type, 'bath');
    assert.equal(companion.onErrand(G), true);
    for (let i = 0; i < 300; i++) { furniture.syncUse(G, 0.05); companion.update(G, 0.05); }
    const sp = furniture.slotPoint(G, furniture.claims.catgirl.uid, furniture.claims.catgirl.slot, {});
    assert.ok(Math.hypot(companion.pos.x - sp.x, companion.pos.z - sp.z) < 1e-6, 'she is in the bathtub');
    assert.equal(companion.pose, 'lie');
    // Done: the next activity is her own choice, so she lets go and follows again.
    catgirl.finish(G, true);
    assert.equal(catgirl.asked, false);
    assert.equal(furniture.claims.catgirl, null);
    assert.equal(companion.onErrand(G), false);
  } finally {
    catgirl.activities = saved.activities;
    catgirl.asked = saved.asked;
    restore();
  }
});

test('she wishes for furniture she lacks, and a wished piece placed at home makes her very happy', () => {
  const { G, restore } = useGame();
  const saved = { pool: catgirl.wishPool, wishes: catgirl.wishes.slice(), at: catgirl._wishedAt, seen: catgirl.seenFurniture.slice(), rel: { ...catgirl.relationship }, mood: catgirl.needs.mood, idea: catgirl.idea };
  const r = Math.random;
  try {
    Math.random = () => 0;
    catgirl.wishPool = JSON.parse(fs.readFileSync(new URL('../data/catgirl/wishes.json', import.meta.url), 'utf8'));
    catgirl.wishes = [];
    catgirl._wishedAt = -Infinity;
    homestead.mutate(G, (p) => { p.stock = {}; });
    const wish = catgirl.pickWish(G, 1000);
    assert.equal(wish.wish, 'cat_bed', 'no cat bed placed or in stock yet');
    assert.equal(G.t(wish.text, wish.params).includes('猫窝'), true);
    assert.equal(catgirl.pickWish(G, 2000), null, 'one wish a day');
    catgirl.idea = { ...wish, at: 1000 };
    assert.equal(catgirl.acceptIdea(G).wish, 'cat_bed');
    assert.deepEqual(catgirl.wishes, ['cat_bed']);
    const intimacy = catgirl.relationship.intimacy;
    catgirl.needs.mood = 50;
    assert.equal(catgirl.fulfilWish(G, 'cat_bed'), true);
    assert.equal(catgirl.relationship.intimacy, Math.min(100, intimacy + 3));
    assert.equal(catgirl.needs.mood, 58);
    assert.deepEqual(catgirl.wishes, []);
    assert.ok(G.logs.at(-1).includes('猫窝'));
    assert.equal(catgirl.fulfilWish(G, 'cat_bed'), false);
    assert.deepEqual(catgirl.snapshot().wishes, []);
  } finally {
    Math.random = r;
    catgirl.wishPool = saved.pool;
    catgirl.wishes = saved.wishes;
    catgirl._wishedAt = saved.at;
    catgirl.seenFurniture = saved.seen;
    Object.assign(catgirl.relationship, saved.rel);
    catgirl.needs.mood = saved.mood;
    catgirl.idea = saved.idea;
    restore();
  }
});

test('Tab in the placement mode furnishes the other floor and Esc brings the view back', () => {
  const { G, restore } = useGame();
  try {
    let pressed = new Set();
    G.input = { pressed: (a) => (pressed.has(a) ? (pressed.delete(a), true) : false), clear: () => pressed.clear() };
    G.world3d = { pointerOnPlane: (y) => ({ x: 300 + 2, z: 292 - 1, y }) };
    G.player.pos = { x: 300.5, y: 10.57, z: 290.5 };
    assert.equal(furniture.openBuild(G, 'sofa').ok, true);
    furniture.update(G, 0.05);
    assert.equal(furniture.build.preview.floorId, '1F');
    pressed.add('switchMode');
    furniture.update(G, 0.05);
    assert.equal(furniture.build.floor, '2F');
    assert.equal(interior._overrideFloor, '2F');
    assert.equal(furniture.build.preview.floorId, '2F');
    pressed.add('attack');
    furniture.update(G, 0.05);
    const placed = homestead.property.furniture.find((f) => f.id === 'sofa');
    assert.equal(placed?.floorId, '2F', 'placed upstairs while standing downstairs');
    furniture.closeBuild(G);
    assert.equal(interior._overrideFloor, null);
  } finally {
    furniture.closeBuild(G);
    restore();
  }
});

test('coziness grows with each kind of furniture and slows her mood drop at home', () => {
  const { G, restore } = useGame();
  const saved = { mood: catgirl.needs.mood };
  try {
    const base = furniture.coziness(G);
    assert.equal(base, Math.round((3 + 1 + 2 + 2 + 1 * 1.5 + 3 + 3) * 2.5), 'starter set');
    furniture.place(G, 'plant', { floorId: '1F', x: -4.4, z: 1.4, yaw: 0 });
    assert.equal(furniture.coziness(G), Math.round((3 + 1 + 2 + 2 + 1.5 + 3 + 3 + 4) * 2.5));
    G.mode = 'observation';
    companion.placeAt(G, 300.5, 290.5, 10.57);
    const comfort = catgirl.homeComfort(G);
    assert.ok(comfort > 0.4 && comfort < 0.6);
    catgirl.needs.mood = 80;
    catgirl.decay(1000, comfort);
    const indoors = 80 - catgirl.needs.mood;
    catgirl.needs.mood = 80;
    catgirl.decay(1000, 0);
    const outdoors = 80 - catgirl.needs.mood;
    assert.ok(indoors < outdoors * 0.7, `${indoors} vs ${outdoors}`);
    companion.placeAt(G, 200, 200, 10);
    assert.equal(catgirl.homeComfort(G), 0, 'only while she is home');
  } finally {
    catgirl.needs.mood = saved.mood;
    restore();
  }
});

test('a shared sofa facing a TV counts as watching together; the bookshelf gives the owner something to read', () => {
  const { G, restore } = useGame();
  try {
    assert.equal(furniture.place(G, 'sofa', { floorId: '1F', x: 0.5, z: -3.4, yaw: 0 }).ok, true);
    const sofa = homestead.property.furniture.find((f) => f.id === 'sofa');
    const claim = { uid: sofa.uid, type: 'sit' };
    assert.equal(furniture.togetherKind(G, claim), 'sit', 'no TV yet');
    assert.equal(furniture.place(G, 'tv_stand', { floorId: '1F', x: 0.5, z: -0.8, yaw: Math.PI }).ok, true);
    assert.equal(furniture.togetherKind(G, claim), 'watch');
    assert.equal(G.t('furniture.together.watch').includes('电视'), true);

    assert.equal(furniture.place(G, 'bookshelf', { floorId: '2F', x: 1.5, z: -5.7, yaw: 0 }).ok, true);
    const shelf = homestead.property.furniture.find((f) => f.id === 'bookshelf');
    const near = furniture.slotPoint(G, shelf.uid, 0, {});
    G.player.pos = { x: near.ax, y: near.floorY, z: near.az };
    assert.equal(furniture.ownerUse(G, shelf.uid), true);
    furniture.syncUse(G, 3.1);
    assert.ok(G.logs.at(-1).startsWith('翻开') || G.logs.at(-1).includes('一本'));
    assert.equal(G.player.using, null);
  } finally { restore(); }
});

test('colour styles apply to pieces that have the recoloured materials, cycle with C and survive a save', () => {
  const { G, restore } = useGame();
  try {
    const styles = JSON.parse(fs.readFileSync(new URL('../data/home/variants.json', import.meta.url), 'utf8')).variants;
    furniture.setVariants(styles);
    assert.deepEqual(furniture.variantsFor('bathtub').map((v) => v.id), ['default'], 'nothing to recolour on the tub');
    assert.equal(furniture.variantsFor('sofa').length, styles.length);
    assert.equal(furniture.nextVariant('sofa', 'default'), 'sakura');
    assert.equal(furniture.nextVariant('bathtub', 'default'), 'default');

    furniture._history.length = 0;
    furniture.openBuild(G, 'sofa');
    furniture.cycleVariant(G);
    furniture.cycleVariant(G);
    assert.equal(furniture.build.held.variant, 'sage');
    furniture.previewAt(G, '1F', 0.5, -1.4);
    assert.equal(furniture.commit(G).ok, true);
    const sofa = homestead.property.furniture.find((f) => f.id === 'sofa');
    assert.equal(sofa.variant, 'sage');

    furniture.previewAt(G, '1F', sofa.x, sofa.z);
    assert.equal(furniture.build.hover, sofa.uid);
    assert.equal(furniture.cycleVariant(G).variant, 'honey');
    assert.equal(homestead.property.furniture.find((f) => f.uid === sofa.uid).variant, 'honey');
    furniture.undo(G);
    assert.equal(homestead.property.furniture.find((f) => f.uid === sofa.uid).variant, 'sage');

    const saved = JSON.parse(JSON.stringify(homestead.snapshot()));
    const again = homestead.load(saved, homeData);
    assert.equal(again.furniture.find((f) => f.uid === sofa.uid).variant, 'sage');
    assert.equal(again.furniture.find((f) => f.id === 'bed').variant, 'default');
  } finally {
    furniture.closeBuild(G);
    furniture._history.length = 0;
    restore();
  }
});

test('one-time tips: first furniture bought and first time inside', () => {
  const { G, restore } = useGame();
  const saved = { coins: economy.coins, G: economy.G };
  try {
    G.world.flags = {};
    economy.G = G;
    economy.coins = 999;
    economy.buyItem(G, 'plant');
    economy.buyItem(G, 'plant');
    assert.equal(G.logs.filter((l) => l.includes('不占行囊')).length, 1);
    assert.equal(G.world.flags.tipFurnitureBought, true);
    G.interior.cutaway.active = true;
    furniture.syncUse(G, 0.1);
    furniture.syncUse(G, 0.1);
    assert.equal(G.logs.filter((l) => l.startsWith('进屋了')).length, 1);
  } finally {
    G.interior.cutaway.active = false;
    economy.coins = saved.coins;
    economy.G = saved.G;
    restore();
  }
});

test('indoor routes walk round placed furniture but may start or end at a piece', async () => {
  const { buildRoutes, findRoute, clear } = await import('../src/interior/path.js');
  const furn = homeData.starterLayout.map((s, i) => ({ ...s, uid: `f${i}` }));
  const R = buildRoutes(homeData, furn, specOf);
  const route = findRoute(R['1F'], -2.8, -1.2, -2.8, -4.6).map((p) => [p.x, p.z]);
  const table = homeData.starterLayout.find((s) => s.id === 'dining_table');
  const pts = [[-2.8, -1.2], ...route];
  for (let i = 1; i < pts.length; i++) {
    // sample the leg: never inside the table footprint
    for (let t = 0; t <= 1; t += 0.05) {
      const x = pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t;
      const z = pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t;
      assert.ok(!(Math.abs(x - table.x) < 0.6 && Math.abs(z - table.z) < 0.4), `leg ${i} crosses the table at ${x.toFixed(2)},${z.toFixed(2)}`);
    }
  }
  const bedSlot = { x: -3.0 - 0.36, z: -4.81 - 0.2 };
  const toBed = findRoute(R['2F'], 3.4, -3.1, bedSlot.x, bedSlot.z);
  assert.deepEqual([toBed.at(-1).x, toBed.at(-1).z], [bedSlot.x, bedSlot.z], 'the bed slot inside the bed is still reachable');
  assert.equal(clear(R['1F'], -2.8, -1.2, -2.8, -4.6), false);
});

test('coming home after a while she greets the owner; not when asleep or away', () => {
  const { G, restore } = useGame();
  const saved = { social: catgirl.needs.social, act: catgirl.activity };
  try {
    G.time = { now: 1000 };
    companion.placeAt(G, 300.5, 290.5, 10.57);
    catgirl.activity = null;
    catgirl._ownerLeftAt = 1000;
    G.time.now = 1300;
    assert.equal(catgirl.welcomeHome(G), false, 'only five minutes');
    catgirl._ownerLeftAt = 1000;
    G.time.now = 2000;
    const social = catgirl.needs.social;
    assert.equal(catgirl.welcomeHome(G), true);
    assert.equal(catgirl.needs.social, Math.min(100, social + 5));
    catgirl._ownerLeftAt = 1000;
    catgirl.activity = { id: 'sleep' };
    assert.equal(catgirl.welcomeHome(G), false, 'asleep');
    catgirl.activity = null;
    catgirl._ownerLeftAt = 1000;
    companion.placeAt(G, 200, 200, 10);
    assert.equal(catgirl.welcomeHome(G), false, 'she is out');
  } finally {
    catgirl.needs.social = saved.social;
    catgirl.activity = saved.act;
    restore();
  }
});

async function cabinWalls() {
  const buf = fs.readFileSync(new URL('../assets/models/structures/cabin_shell.glb', import.meta.url));
  const gltf = await new GLTFLoader().parseAsync(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), '');
  return prepareCabinShell(gltf.scene).walls;
}

const covers = (faces, room, axis, at, t, y) => faces.some((f) => f.room === room && f.axis === axis
  && Math.abs(f.at - at) < 0.05 && t >= f.t0 && t <= f.t1 && y >= f.y0 && y <= f.y1);

test('wallpaper faces come from the cabin walls, split by room, with window and door gaps', async () => {
  const walls = await cabinWalls();
  assert.ok(walls.length >= 50, `wall boxes ${walls.length}`);
  const faces = wallFaces(walls, homeData);
  const rooms = new Set(faces.map((f) => f.room));
  assert.deepEqual([...rooms].sort(), ['bedroom', 'hall', 'kitchen', 'lounge']);
  assert.ok(faces.every((f) => f.t1 - f.t0 >= 0.05 && f.y1 > f.y0 && f.y0 >= f.floorY - 1e-6));
  // Back wall of the kitchen: papered beside the window, open where the window glass is.
  assert.ok(covers(faces, 'kitchen', 'z', -5.888, 0, 1.9));
  assert.equal(covers(faces, 'kitchen', 'z', -5.888, -3.4, 1.9), false, 'left rear window gap follows its frame');
  assert.equal(covers(faces, 'kitchen', 'z', -5.888, 3.3, 1.9), false, 'right rear window gap follows its frame');
  assert.ok(covers(faces, 'kitchen', 'z', -5.888, -2.8, 1.9), 'the former misplaced opening is closed');
  assert.ok(covers(faces, 'kitchen', 'z', -5.888, -3.4, 0.9), 'sill under the window');
  assert.equal(covers(faces, 'hall', 'z', 1.868, 0, 1.5), false, 'front door gap');
  // Partitions are papered on both sides, each side for the room it faces.
  assert.ok(covers(faces, 'bedroom', 'x', -1.092, -2, 4.2));
  assert.ok(covers(faces, 'lounge', 'x', -0.908, -2, 4.2));
  assert.ok(faces.some((f) => f.room === 'kitchen' && f.side === 'inner' && f.axis === 'z' && f.n === -1));
  assert.ok(faces.some((f) => f.room === 'hall' && f.side === 'inner' && f.axis === 'z' && f.n === 1));
  // Outer walls keep their cutaway side so the sheet hides with the wall facing the camera.
  assert.ok(faces.filter((f) => f.axis === 'x' && f.at < -4).every((f) => f.side === 'left'));
  assert.ok(faces.filter((f) => f.axis === 'z' && f.at > 1.5).every((f) => f.side === 'front'));
});

test('wallpaper faces fall back to interior.json walls when the cabin model is missing', () => {
  const faces = wallFaces(wallsFromData(homeData), homeData);
  assert.deepEqual([...new Set(faces.map((f) => f.room))].sort(), ['bedroom', 'hall', 'kitchen', 'lounge']);
  assert.deepEqual([...new Set(faces.map((f) => f.side))].sort(), ['back', 'front', 'inner', 'left', 'right']);
});

test('wallpaper geometry draws only papered rooms, facing into the room', () => {
  const faces = wallFaces(wallsFromData(homeData), homeData);
  const specOf = (id) => wallpaperData.wallpapers.find((w) => w.id === id) || null;
  assert.equal(buildWallpaperGeometry(faces, '2F', () => null, specOf), null);
  const geo = buildWallpaperGeometry(faces, '2F', (room) => (room === 'bedroom' ? 'wallpaper_night_sky' : null), specOf);
  const n = faces.filter((f) => f.floor === '2F' && f.room === 'bedroom').length;
  const pos = geo.getAttribute('position');
  const nor = geo.getAttribute('normal');
  assert.equal(pos.count, n * 6);
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  for (let i = 0; i < pos.count; i += 3) {
    a.fromBufferAttribute(pos, i);
    b.fromBufferAttribute(pos, i + 1);
    c.fromBufferAttribute(pos, i + 2);
    const cross = b.clone().sub(a).cross(c.clone().sub(a));
    assert.ok(cross.dot(new THREE.Vector3().fromBufferAttribute(nor, i)) > 0, `triangle ${i / 3} winds towards its normal`);
    assert.ok(a.x <= -0.9, 'bedroom sheets stay on the bedroom side');
  }
});

test('wallpaper catalog matches the item catalog, the general store and both locales', () => {
  const ids = wallpaperData.wallpapers.map((w) => w.id);
  const items = itemCatalog.filter((i) => i.kind === 'wallpaper').map((i) => i.id);
  assert.deepEqual([...ids].sort(), [...items].sort());
  const general = shops.find((s) => s.id === 'general');
  for (const id of ids) {
    const w = wallpaperData.wallpapers.find((x) => x.id === id);
    assert.ok(['plain', 'stripe', 'dot', 'check', 'diamond', 'wainscot'].includes(w.pattern), `${id}.pattern`);
    assert.match(w.base, /^#[0-9a-f]{6}$/i);
    assert.ok(general.stock.includes(id) && general.limits[id] > 0, `${id} sold at the general store`);
    assert.ok(localeEn[`data.item.${id}.name`] && localeZh[`data.item.${id}.name`], `${id} names`);
  }
});

test('property keeps wallpaper per indoor room through normalise and save migration', () => {
  const p = homestead.load({ packed: false, site: { x: 0, z: 0 }, wallpaper: { bedroom: 'wallpaper_night_sky', balcony: 'wallpaper_sage_check', attic: 'x', hall: 3 } }, homeData);
  assert.deepEqual(p.wallpaper, { bedroom: 'wallpaper_night_sky' });
  const saved = migrate({ version: 4, homestead: { packed: false, wallpaper: { kitchen: 'wallpaper_cream_stripe' } } });
  assert.deepEqual(saved.homestead.wallpaper, { kitchen: 'wallpaper_cream_stripe' });
  assert.deepEqual(migrate({ version: 3, homestead: { packed: true } }).homestead.wallpaper, {});
});

test('wallpaper is bought into stock, papered per room in placement mode, peeled and undone', () => {
  const { G, emitted, restore } = furnitureGame();
  const saved = { coins: economy.coins, inventory: economy.inventory, G: economy.G };
  try {
    furniture.setWallpapers(wallpaperData.wallpapers);
    economy.G = G;
    economy.coins = 500;
    economy.inventory = {};
    G.world.flags = {};
    assert.equal(economy.buyItem(G, 'wallpaper_sakura_dot').ok, true);
    assert.equal(economy.buyItem(G, 'wallpaper_night_sky').ok, true);
    assert.equal(homestead.stockCount('wallpaper_sakura_dot'), 1);
    assert.equal(economy.inventory.wallpaper_sakura_dot, undefined, 'wallpaper never lands in the bag inventory');
    assert.equal(economy.useItem(G, 'wallpaper_sakura_dot').reason, 'wallpaper');
    assert.ok(G.logs.some((l) => l === localeZh['tip.wallpaperBought']));
    assert.ok(bagRows(G).some((r) => r.kind === 'wallpaper' && r.id === 'wallpaper_sakura_dot' && r.name === '樱花圆点壁纸'));

    const cozy = furniture.coziness(G);
    G.player.pos = { x: 300.5, y: 10.57, z: 290.5 };
    assert.equal(furniture.openBuild(G, 'wallpaper_sakura_dot').ok, true);
    let pv = furniture.previewAt(G, '2F', 0, 3.5);
    assert.equal(pv.ok, false, 'the balcony takes no wallpaper');
    pv = furniture.previewAt(G, '2F', -3, -2);
    assert.deepEqual([pv.ok, pv.room], [true, 'bedroom']);
    furniture.cycleVariant(G);
    assert.equal(furniture.build.held.id, 'wallpaper_night_sky', 'C switches to the next roll in stock');
    furniture.cycleVariant(G);
    assert.equal(furniture.commit(G).ok, true);
    assert.equal(homestead.property.wallpaper.bedroom, 'wallpaper_sakura_dot');
    assert.equal(homestead.stockCount('wallpaper_sakura_dot'), 0);
    assert.equal(furniture.build.held, null, 'the last roll is used up');
    assert.ok(furniture.coziness(G) > cozy);
    assert.ok(emitted.includes('wallpaper:changed'));

    // Papering over a room puts the old roll back; undo brings the first paper back.
    assert.equal(furniture.applyWallpaper(G, 'bedroom', 'wallpaper_sakura_dot').reason, 'same');
    assert.equal(furniture.applyWallpaper(G, 'kitchen', 'wallpaper_sakura_dot').reason, 'stock');
    furniture.build.held = { id: 'wallpaper_night_sky', uid: null, yaw: 0 };
    furniture.previewAt(G, '2F', -3, -2);
    assert.equal(furniture.commit(G).ok, true);
    assert.equal(homestead.property.wallpaper.bedroom, 'wallpaper_night_sky');
    assert.equal(homestead.stockCount('wallpaper_sakura_dot'), 1);
    assert.equal(furniture.undo(G).ok, true);
    assert.equal(homestead.property.wallpaper.bedroom, 'wallpaper_sakura_dot');
    assert.equal(homestead.stockCount('wallpaper_night_sky'), 1);

    // Nothing held, pointer over a papered room: X peels it back into stock.
    furniture.build.held = null;
    furniture.previewAt(G, '2F', -3, -3);
    furniture.build.hover = null;
    furniture.updatePrompt(G);
    assert.match(furniture.prompt, /卧室/);
    assert.equal(furniture.store(G).ok, true);
    assert.equal(homestead.property.wallpaper.bedroom, undefined);
    assert.equal(homestead.stockCount('wallpaper_sakura_dot'), 1);
    furniture.closeBuild(G);
  } finally {
    economy.coins = saved.coins;
    economy.inventory = saved.inventory;
    economy.G = saved.G;
    furniture.closeBuild(G);
    restore();
  }
});

// --- photo mode ---
import { photoSystem as photo, TIME_PRESETS, WEATHER_PRESETS, presentationTime } from '../src/photo/photo.js';

test('photo presets only change presentation, never the authoritative clock or weather', () => {
  const G = fakeGame();
  const savedTime = { now: time.now, weather: time.weather, weatherUntil: time.weatherUntil, nextWeather: time.nextWeather, locked: time.locked, calendar: time.calendar };
  try {
    time.calendar = calendar;
    time.now = 3 * 86400 + 9 * 3600;
    time.weather = 'sunny';
    time.weatherUntil = time.now + 7200;
    time.sync(G);
    G.time = time;
    G.photo = photo;
    G.homestead = { site: { x: 300, z: 292 } };
    assert.equal(photo.open(G), true);
    assert.equal(G.photoOpen, true);
    assert.equal(photo.drives(), false, 'follow camera: the owner can still walk');
    photo.setTime(G, TIME_PRESETS.indexOf(17.5 * 3600));
    assert.equal(presentationTime(G).secondsOfDay, 17.5 * 3600);
    assert.equal(time.secondsOfDay, 9 * 3600);
    const now = time.now;
    time.advance(G, 60);
    assert.equal(time.now, now + 60, 'follow world continues');
    photo.setWeather(G, WEATHER_PRESETS.indexOf('drizzle'));
    assert.equal(presentationTime(G).weather, 'drizzle');
    assert.equal(time.weather, 'sunny');
    photo.cycleMode(G);
    assert.equal(photo.mode, 'free');
    assert.equal(photo.drives(), true);
    assert.equal(photo.close(G), true);
    assert.equal(G.photoOpen, false);
    assert.equal(time.now, 3 * 86400 + 9 * 3600 + 60);
    assert.equal(time.weather, 'sunny');
  } finally {
    Object.assign(time, savedTime);
    photo.active = false;
  }
});

test('photo cameras: orbit circles the cabin, free flies along the view and stays above ground', () => {
  const G = fakeGame();
  G.homestead = { site: { x: 100, z: 50 } };
  G.world = { heightAt: () => 2 };
  const pressed = new Set();
  G.input = { held: (a) => pressed.has(a), clear() {} };
  const camera = new THREE.PerspectiveCamera();
  const world3d = { camera, yaw: 0, pitch: 0, homeGroup: { position: { y: 2 } } };
  G.world3d = world3d;
  try {
    photo.open(G);
    assert.equal(photo.applyCamera(G, camera, world3d), false, 'follow leaves the game camera alone');
    photo.setMode(G, 'orbit');
    photo.orbit.angle = 0;
    photo.orbit.radius = 10;
    photo.applyCamera(G, camera, world3d);
    assert.deepEqual([camera.position.x, camera.position.z], [100, 60]);
    photo.update(G, 1);
    photo.applyCamera(G, camera, world3d);
    assert.ok(camera.position.x > 100, 'moves round');
    photo.setMode(G, 'free');
    photo.cam.x = 0; photo.cam.y = 5; photo.cam.z = 0;
    pressed.add('forward');
    photo.update(G, 1);
    // yaw 0 looks toward -z
    assert.ok(photo.cam.z < -1 && Math.abs(photo.cam.x) < 1e-9);
    pressed.clear();
    pressed.add('descend');
    for (let i = 0; i < 20; i++) photo.update(G, 1);
    assert.ok(photo.cam.y >= 2.4 - 1e-9, 'not below the ground');
  } finally {
    photo.close(G);
  }
});

import { PRESET_ROUTES, buildRoute, sampleRoute, routeDone, toWorld, toLocal } from '../src/photo/route.js';

test('photo routes: open routes start and stop on their keys, loops wrap, cabin frame round-trips', () => {
  const open = buildRoute({ id: 't', keys: [
    { x: 0, y: 2, z: 10, lx: 0, ly: 1, lz: 0 },
    { x: 10, y: 2, z: 10, lx: 0, ly: 1, lz: 0 },
    { x: 10, y: 6, z: 0, lx: 0, ly: 1, lz: 0 },
  ] });
  assert.equal(open.loop, false);
  assert.ok(open.length > 15);
  const a = sampleRoute(open, 0);
  assert.deepEqual([a.x, a.y, a.z], [0, 2, 10]);
  const b = sampleRoute(open, open.length * 2);
  assert.deepEqual([b.x, b.y, b.z], [10, 6, 0]);
  assert.equal(routeDone(open, open.length), true);
  const ring = buildRoute(PRESET_ROUTES.find((r) => r.id === 'orbitLow'));
  assert.equal(ring.loop, true);
  const r0 = sampleRoute(ring, 0);
  const r1 = sampleRoute(ring, ring.length);
  assert.ok(Math.abs(r0.x - r1.x) < 1e-9 && Math.abs(r0.z - r1.z) < 1e-9, 'a loop closes on itself');
  assert.equal(routeDone(ring, ring.length * 5), false);
  assert.equal(sampleRoute(buildRoute({ keys: [{ x: 0, y: 0, z: 0, lx: 0, ly: 0, lz: 1 }] }), 0), null, 'one key is not a route');
  for (const def of PRESET_ROUTES) assert.ok(buildRoute(def).length > 0, def.id);
  const site = { x: 300, z: 290, yaw: 0.7 };
  const local = { x: 3, y: 2, z: -4, lx: 1, ly: 1.5, lz: 2 };
  const back = toLocal(toWorld(local, site, 12), site, 12);
  for (const f of Object.keys(local)) assert.ok(Math.abs(back[f] - local[f]) < 0.011, f);
});

test('photo route camera: K records free-camera shots, the custom route plays them, the cabin stays whole', () => {
  const G = fakeGame();
  G.homestead = { site: { x: 100, z: 50 } };
  G.world = { heightAt: () => 0 };
  G.input = { held: () => false, clear() {} };
  const camera = new THREE.PerspectiveCamera();
  const world3d = { camera, yaw: 0, pitch: 0, homeGroup: { position: { y: 0 } }, camTarget: new THREE.Vector3() };
  G.world3d = world3d;
  const savedKeys = photo.customKeys;
  try {
    photo.customKeys = [];
    photo.open(G);
    assert.equal(photo.exterior(), false, 'follow keeps the normal dollhouse');
    photo.setMode(G, 'free');
    assert.equal(photo.exterior(), true);
    photo.cutaway = true;
    assert.equal(photo.exterior(), false, 'X brings the cut back');
    photo.cutaway = false;
    photo.cam.x = 100; photo.cam.y = 3; photo.cam.z = 70;
    photo.addKey(G);
    photo.cam.x = 120; photo.cam.y = 5; photo.cam.z = 60;
    photo.addKey(G);
    assert.equal(photo.customKeys.length, 2);
    assert.deepEqual([photo.customKeys[0].x, photo.customKeys[0].z, photo.customKeys[0].lz], [0, 20, 10], 'stored in cabin metres');
    photo.setMode(G, 'route');
    const list = photo.routeList();
    assert.equal(list[list.length - 1].id, 'custom');
    photo.selectRoute(G, list.length - 1);
    photo.applyCamera(G, camera, world3d);
    assert.deepEqual([camera.position.x, camera.position.y, camera.position.z], [100, 3, 70]);
    for (let i = 0; i < 200; i++) photo.update(G, 0.1);
    photo.applyCamera(G, camera, world3d);
    assert.ok(Math.abs(camera.position.x - 120) < 1e-6 && Math.abs(camera.position.z - 60) < 1e-6, 'ends on the last shot');
    photo.restartRoute();
    photo.routePaused = true;
    photo.update(G, 5);
    assert.equal(photo.routeDist, 0, 'paused');
    photo.removeKey();
    assert.equal(photo.routeList().some((r) => r.id === 'custom'), false, 'one shot is not a route');
  } finally {
    photo.close(G);
    photo.customKeys = savedKeys;
  }
});

test('while the photo camera drives, the owner, spells and E stand down', () => {
  for (const [file, pattern] of [
    ['../src/player/player.js', /G\.photo\?\.drives\?\.\(\) \|\| G\.buildOpen\) return;/],
    ['../src/combat/combat.js', /!G\.photo\?\.drives\?\.\(\)/],
    ['../src/interact/interact.js', /G\.photo\?\.drives\?\.\(\)/],
    ['../src/render/three-world.js', /G\.photo\?\.applyCamera\?\.\(G, this\.camera, this\)/],
    ['../src/render/cutaway-view.js', /!G\.photo\?\.exterior\?\.\(\)/],
  ]) assert.match(fs.readFileSync(new URL(file, import.meta.url), 'utf8'), pattern, file);
});

// --- emote bubbles ---
import { emoteFor, EMOTES } from '../src/catgirl/emote.js';

test('emote bubble follows what she is doing', () => {
  const G = { time: { now: 100 }, furniture: { claims: { catgirl: null } } };
  const cat = { activity: null, asked: false, idea: null, _petAt: undefined };
  const comp = { pose: 'stand', using: null };
  G.catgirl = cat;
  G.companion = comp;
  assert.equal(emoteFor(G), null);
  cat.idea = { text: 'idea.stay' };
  assert.equal(emoteFor(G), 'idea');
  cat.idea = null;
  cat.asked = true;
  assert.equal(emoteFor(G), 'exclaim', 'just asked, still on the way');
  cat.asked = false;
  cat.activity = { id: 'cook' };
  comp.using = { uid: 'f4', slot: 0 };
  assert.equal(emoteFor(G), 'steam');
  cat.activity = { id: 'sleep' };
  comp.pose = 'lie';
  assert.equal(emoteFor(G), 'zzz');
  comp.pose = 'sit';
  cat.activity = null;
  G.furniture.claims.catgirl = { type: 'sit', reason: 'share' };
  assert.equal(emoteFor(G), 'heart', 'sitting together');
  G.furniture.claims.catgirl = { type: 'watch', reason: 'activity' };
  assert.equal(emoteFor(G), 'note');
  cat._petAt = 98;
  assert.equal(emoteFor(G), 'heart', 'just patted');
  G.time.now = 110;
  assert.equal(emoteFor(G), 'note');
  assert.equal(EMOTES.length, 6);
});

test('emote bubble shows the right icon, rises above her head and hides', async () => {
  const { createEmoteBubble } = await import('../src/render/emote-bubble.js');
  const scene = new THREE.Scene();
  const b = createEmoteBubble(scene);
  b.update('heart', 1, 2, 3, 0.1);
  assert.equal(b.current, 'heart');
  assert.equal(b.sprite.visible, true);
  assert.ok(b.sprite.position.y > 2.2);
  b.update(null, 1, 2, 3, 0.1);
  assert.equal(b.sprite.visible, false);
  b.update('zzz', 0, 0, 0, 0.1);
  b.hide();
  assert.equal(b.sprite.visible, false);
});

// --- outdoor local avoidance ---
function avoidGame(colliders) {
  const G = fakeGame();
  // circles { x, z, r } and boxes { x0, z0, x1, z1 } pushed out like the collision system does
  G.collision = {
    resolve(p, radius) {
      let hit = false;
      for (const c of colliders) {
        if (c.r) {
          const dx = p.x - c.x; const dz = p.z - c.z; const d = Math.hypot(dx, dz); const rr = c.r + radius;
          if (d < rr) { const k = d > 1e-6 ? rr / d : 1; p.x = c.x + (d > 1e-6 ? dx * k : rr); p.z = c.z + (d > 1e-6 ? dz * k : 0); hit = true; }
        } else {
          const qx = Math.max(c.x0, Math.min(c.x1, p.x)); const qz = Math.max(c.z0, Math.min(c.z1, p.z));
          const ex = p.x - qx; const ez = p.z - qz; const d = Math.hypot(ex, ez);
          if (d < radius) {
            if (d > 1e-6) { p.x = qx + ex / d * radius; p.z = qz + ez / d * radius; } else { p.z = c.z1 + radius; }
            hit = true;
          }
        }
      }
      return hit;
    },
    groundAt: () => 0,
  };
  G.world = { heightAt: () => 0, isHome: () => false };
  G.player = { pos: { x: 0, y: 0, z: 0 }, yaw: 0, flying: false };
  G.mode = 'avatar';
  return G;
}

test('following outdoors she walks round a tree instead of through it', () => {
  const G = avoidGame([{ x: 0, z: 5, r: 1.2 }]);
  const saved = { pos: { ...companion.pos }, mode: companion.mode, cmd: companion.command, best: companion._bestDist };
  try {
    companion.mode = 'avatar';
    companion.command = 'follow';
    companion._bestDist = Infinity;
    companion.pos.x = 0; companion.pos.y = 0; companion.pos.z = 10;
    G.player.pos = { x: -1.8, y: 0, z: -1.2 };   // her follow spot is just past the tree
    let minGap = Infinity;
    for (let i = 0; i < 200; i++) {
      companion.update(G, 0.05);
      minGap = Math.min(minGap, Math.hypot(companion.pos.x, companion.pos.z - 5) - 1.2);
    }
    assert.ok(minGap > 0.2, `kept clear of the trunk (gap ${minGap.toFixed(2)})`);
    assert.ok(Math.hypot(companion.pos.x - 0, companion.pos.z - 0) < 0.5, 'reached her spot beside the owner');
  } finally {
    Object.assign(companion.pos, saved.pos);
    companion.mode = saved.mode;
    companion.command = saved.cmd;
    companion._bestDist = saved.best;
  }
});

test('stuck behind a long wall she hops to the owner instead of pressing into it', () => {
  const G = avoidGame([{ x0: -40, z0: 4.8, x1: 40, z1: 5.2 }]);
  const saved = { pos: { ...companion.pos }, mode: companion.mode, cmd: companion.command, best: companion._bestDist };
  let hopped = 0;
  G.events = { emit: (n) => { if (n === 'companion:hopped') hopped += 1; } };
  try {
    companion.mode = 'avatar';
    companion.command = 'follow';
    companion._bestDist = Infinity;
    companion._stuckT = 0;
    companion.pos.x = 0; companion.pos.y = 0; companion.pos.z = 12;
    G.player.pos = { x: 0, y: 0, z: 0 };
    for (let i = 0; i < 200 && !hopped; i++) companion.update(G, 0.05);
    assert.equal(hopped, 1);
    assert.ok(companion.pos.z < 4.8, 'now on the owner\'s side of the wall');
  } finally {
    Object.assign(companion.pos, saved.pos);
    companion.mode = saved.mode;
    companion.command = saved.cmd;
    companion._bestDist = saved.best;
  }
});


test('undo preserves furniture and wallpaper bought after a placement and refuses missing stock', () => {
  const { G, restore } = useGame();
  try {
    furniture._history.length = 0;
    const mark = furniture.remember(G);
    const chair = homestead.property.furniture.find((f) => f.id === 'chair');
    const before = homestead.stockCount('chair');
    furniture.pickup(G, chair.uid);
    homestead.addStock(G, 'chair', 2);
    assert.equal(furniture.undo(G).ok, true);
    assert.equal(homestead.stockCount('chair'), before + 2);
    const paper = 'wallpaper_sakura_dot';
    homestead.addStock(G, paper, 1);
    furniture.setWallpapers(JSON.parse(fs.readFileSync(new URL('../data/home/wallpapers.json', import.meta.url))).wallpapers);
    furniture.remember(G);
    assert.equal(furniture.applyWallpaper(G, 'bedroom', paper).ok, true);
    homestead.addStock(G, paper, 2);
    assert.equal(furniture.undo(G).ok, true);
    assert.equal(homestead.stockCount(paper), 3);
    furniture.remember(G);
    furniture.pickup(G, chair.uid);
    homestead.takeStock(G, 'chair', homestead.stockCount('chair'));
    assert.equal(furniture.undo(G).ok, false);
    assert.equal(furniture.canUndo(), true);
    assert.equal(homestead.stockCount('chair'), 0);
    assert.ok(mark >= 0);
  } finally { furniture._history.length = 0; restore(); }
});

test('cook helper corridor rejects a bookshelf and falls back to a single dish', () => {
  const { G, restore } = useGame();
  const inv = economy.inventory;
  try {
    economy.inventory = {};
    const stove = homestead.property.furniture.find((f) => f.id === 'stove');
    assert.equal(furniture.safeSlot(G, stove.uid, 1), true, 'own stove excluded');
    const spec = furniture.entry(stove.id).use.slots[1];
    const point = { x: stove.x + spec.at[0] * Math.cos(stove.yaw) + spec.at[2] * Math.sin(stove.yaw), z: stove.z - spec.at[0] * Math.sin(stove.yaw) + spec.at[2] * Math.cos(stove.yaw) };
    homestead.mutate(G, (p) => p.furniture.push({ uid: 'block-helper', id: 'bookshelf', floorId: stove.floorId, x: point.x, z: point.z, yaw: 0 }));
    assert.equal(furniture.safeSlot(G, stove.uid, 1), false);
    assert.equal(furniture.use(G, stove.uid, 1, 'catgirl'), null);
    assert.equal(furniture.ownerUse(G, stove.uid), true);
    furniture.syncUse(G, 4.1);
    assert.equal(furniture.claims.catgirl, null);
    assert.equal(economy.inventory.home_meal, 1);
  } finally { economy.inventory = inv; restore(); }
});

test('harvest recipes persist ingredients reward and cooldown together with legacy fallback', () => {
  const { G, restore } = useGame();
  const inv = economy.inventory, recipes = furniture.recipes;
  try {
    furniture.recipes = JSON.parse(fs.readFileSync(new URL('../data/home/recipes.json', import.meta.url)));
    economy.inventory = { turnip: 2, pumpkin: 1 };
    const snapshots = [];
    G.saveNow = () => snapshots.push(JSON.parse(JSON.stringify({ economy: economy.snapshot(), mood: catgirl.needs.mood })));
    assert.equal(furniture.finishCooking(G, true).id, 'turnip_soup');
    assert.equal(snapshots.length, 1);
    assert.equal(snapshots[0].economy.inventory.turnip, undefined);
    assert.equal(snapshots[0].economy.inventory.turnip_soup, 1);
    assert.equal(snapshots[0].economy.cookedAt, G.time.now);
    assert.equal(furniture.finishCooking(G, true), null);
    assert.equal(economy.inventory.pumpkin, 1);
    economy.cookedAt = migrate({ economy: snapshots[0].economy }).economy.cookedAt;
    assert.equal(furniture.finishCooking(G, true), null, 'reload retains cooldown');
    G.time.now += 3600;
    assert.equal(furniture.finishCooking(G, true).id, 'pumpkin_stew');
    G.time.now += 3600;
    assert.equal(furniture.finishCooking(G, true).id, 'duo_meal');
    G.time.now += 3600;
    economy.inventory = { turnip: 2 };
    const item = G.city.item;
    G.city.item = () => null;
    assert.equal(furniture.finishCooking(G, true), null);
    assert.deepEqual(economy.inventory, { turnip: 2 });
    G.city.item = item;
  } finally { furniture.recipes = recipes; economy.inventory = inv; restore(); }
});


test('photo presentation cannot enter autosave and driven cameras pause all simulation phases', () => {
  const G = fakeGame();
  let cleared = 0, closed = 0, quality = 0, rebased = 0;
  G.input = { clear: () => cleared++ };
  G.ui = { closeBag: () => { G.bagOpen = false; closed++; } };
  G.bagOpen = true;
  G.autoQuality = { sample: (ms, active) => { if (!active) quality++; } };
  G.time = { now: 86400 + 1200, secondsOfDay: 1200, weather: 'rain', rebased: () => rebased++, snapshot() { return { now: this.now, weather: this.weather }; } };
  G.photo = photo;
  photo.open(G);
  photo.setTime(G, 2); photo.setWeather(G, 1);
  assert.equal(presentationTime(G).weather, 'sunny');
  assert.deepEqual(captureState(G).time, { now: 87600, weather: 'rain' });
  assert.equal(closed, 1); assert.ok(cleared); assert.equal(quality, 1);
  photo.setMode(G, 'free');
  const ran = [];
  G.systems = ['farm', 'time', 'economy', 'photo', 'world3d'].map((name) => ({ name, update: () => ran.push(name), fixedUpdate: () => ran.push(name), lateUpdate: () => ran.push(name) }));
  updateSystems(G, 1); fixedUpdateSystems(G, 1); lateUpdateSystems(G, 1);
  assert.deepEqual(ran, ['photo', 'world3d', 'photo', 'world3d', 'photo', 'world3d']);
  photo.setMode(G, 'follow');
  assert.equal(rebased, 1);
  photo.close(G);
  assert.ok(cleared >= 3);
  assert.equal(G.time.now, 87600);
});


test('cutaway suppresses incompatible screen AO for one render and restores it even on failure', async () => {
  const { world3dSystem } = await import('../src/render/three-world.js');
  const scenePass = { ao: true };
  let ended = 0;
  const view = { ready: true, cutaway: { active: true, beginRender() {}, endRender() { ended++; } }, ref: { G: { post: { pipe: { scenePass } } }, render() { assert.equal(scenePass.ao, false); } } };
  world3dSystem.render.call(view, {});
  assert.equal(scenePass.ao, true);
  view.ref.render = () => { assert.equal(scenePass.ao, false); throw Error('render failure'); };
  assert.throws(() => world3dSystem.render.call(view, {}), /render failure/);
  assert.equal(scenePass.ao, true);
  assert.equal(ended, 2);
  view.cutaway.active = false;
  view.ref.render = () => assert.equal(scenePass.ao, true);
  world3dSystem.render.call(view, {});
});


test('inventory filters preserve separate home stock and real item counts through a save round trip', () => {
  const state = defaultSave();
  state.settings.mute = true;
  state.economy.inventory = { bread: 2, flower: 1, missing: 9 };
  state.homestead.stock = { chair: 2, rug: 1, wallpaper_sakura_dot: 1, unknown: 4 };
  const before = JSON.stringify(state);
  const items = [
    { id: 'bread', name: 'Bread', kind: 'food' }, { id: 'flower', name: 'Flower', kind: 'gift' },
    { id: 'chair', name: 'Chair', kind: 'furniture' }, { id: 'rug', name: 'Rug', kind: 'furniture' },
    { id: 'wallpaper_sakura_dot', name: 'Wallpaper', kind: 'wallpaper' },
  ];
  const restored = migrate(JSON.parse(before));
  const G = { economy: restored.economy, homestead: { property: restored.homestead }, city: { items, item: (id) => items.find((r) => r.id === id) }, t: (key) => key };
  const rows = bagRows(G);
  assert.deepEqual(filterBagRows(rows, 'furniture').map((r) => [r.id, r.count]), [['chair', 2], ['rug', 1], ['wallpaper_sakura_dot', 1]]);
  assert.deepEqual(filterBagRows(rows, 'items').map((r) => [r.id, r.count]), [['bread', 2], ['flower', 1]]);
  assert.equal(filterBagRows(rows, 'all').length, 5);
  assert.equal(JSON.stringify(state), before, 'render filtering cannot change the saved stock');
  assert.equal(restored.settings.mute, true);
});


test('balcony patio clears the original shell planters, window boxes and rails using real model bounds', async () => {
  const load = async (file) => {
    const b = fs.readFileSync(new URL(`../assets/${file}`, import.meta.url));
    return (await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), '')).scene;
  };
  const shell = await load(manifest.cabin_shell.file);
  const prepared = prepareCabinShell(shell, null, cozyHomeData);
  const offset = new THREE.Vector3(prepared.origin.x, prepared.origin.y, prepared.origin.z);
  const obstacles = [];
  let floor;
  shell.updateMatrixWorld(true);
  shell.traverse((mesh) => {
    if (!mesh.isMesh) return;
    const box = new THREE.Box3().setFromObject(mesh).translate(offset);
    if (/^SM_(Planter_[LR]|GlassPanel_)/.test(mesh.name)) obstacles.push({ name: mesh.name, box });
    if (mesh.name === 'SM_Balcony_TileFloor') floor = box;
  });
  const layout = JSON.parse(fs.readFileSync(new URL('../data/home/garden.json', import.meta.url)));
  for (const item of layout.accents.windowBoxes.filter((r) => r.floor === '2F')) {
    obstacles.push({ name: 'window flower box', box: new THREE.Box3(new THREE.Vector3(item.x - item.width / 2, item.y, item.z - item.depth / 2), new THREE.Vector3(item.x + item.width / 2, item.y + item.height, item.z + item.depth / 2)) });
  }
  assert.ok(floor);
  const boxes = [];
  for (const item of layout.accents.patio) {
    const scene = await load(manifest[item.model === 'patioChair' ? 'furn_chair' : 'furn_dining_table'].file);
    const group = new THREE.Group(); group.add(scene);
    group.position.set(item.x, item.y, item.z); group.rotation.y = item.yaw || 0; group.scale.setScalar(item.scale);
    group.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(group);
    for (const obstacle of obstacles) assert.equal(box.intersectsBox(obstacle.box), false, `${item.model} intersects ${obstacle.name}`);
    assert.ok(Math.abs(box.min.y - floor.max.y) < 0.02, `${item.model} feet sit on the balcony`);
    assert.ok(box.min.x > floor.min.x + 0.1 && box.max.x < floor.max.x - 0.1 && box.min.z > floor.min.z + 0.1 && box.max.z < floor.max.z - 0.1, `${item.model} stays inside the railing`);
    assert.ok(box.max.x < -1.8, 'central door passage remains clear including owner radius');
    for (const other of boxes) assert.equal(box.intersectsBox(other), false, 'patio pieces do not intersect');
    boxes.push(box);
  }
  assert.equal(boxes.length, 3);
});


test('every remodelled room reaches the supported stair landing with collision-clear segments', async () => {
  const { buildRoutes, findRoute, clear } = await import('../src/interior/path.js');
  const catalog = JSON.parse(fs.readFileSync(new URL('../data/home/furniture.json', import.meta.url)));
  const p = completeProperty(normalizeProperty(null, cozyHomeData), cozyHomeData);
  const routes = buildRoutes(cozyHomeData, p.furniture, (id) => catalog.find((f) => f.id === id));
  for (const [floor, room, x, z] of [['1F', 'hall', 0, 0], ['1F', 'kitchen', 0, -4.3], ['2F', 'bedroom', -1, -1], ['2F', 'bathroom', 2, -2.6], ['2F', 'lounge', 1, 0], ['2F', 'balcony', 0, 3.5]]) {
    assert.equal(roomOf(cozyHomeData, floor, x, z).id, room);
    const goal = cozyHomeData.stairs[floor], route = routes[floor];
    const path = findRoute(route, x, z, goal.x, goal.z);
    assert.ok(path.length > 0, `${room}: not an unreachable fallback`);
    let a = { x, z };
    for (const b of path) {
      assert.ok(clear(route, a.x, a.z, b.x, b.z), `${room}: segment stays outside padded walls/furniture/hole`);
      a = b;
    }
    assert.deepEqual(a, { x: goal.x, z: goal.z });
  }
  const blocked = { walls: [{ x0: -1, z0: -1, x1: 1, z1: 1 }], doors: [], nodes: [] };
  assert.deepEqual(findRoute(blocked, -2, 0, 2, 0), [], 'failure is empty, never a straight line through the wall');
  const beside = findRoute(routes['1F'], 2.6, -1.1, 0, 0);
  assert.ok(beside.length > 1, 'a start in the clearance band beside the stair flight still gets a route');
  assert.ok(beside[0].x < 2.5 && Math.abs(beside[0].z + 1.1) < 1e-9, 'it first steps straight out of the band, away from the flight');
});

test('every room on both floors walks to the stairs interact point through real wall and furniture collision', async () => {
  const { buildRoutes, findRoute } = await import('../src/interior/path.js');
  const buf = fs.readFileSync(new URL('../assets/models/structures/cabin_shell.glb', import.meta.url));
  const { scene } = await new GLTFLoader().parseAsync(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), '');
  const shell = prepareCabinShell(scene, null, cozyHomeData);
  const pieces = cozyHomeData.starterLayout.map((f, i) => ({ ...f, uid: `walk${i}` }));
  const floorY = Object.fromEntries(cozyHomeData.floors.map((f) => [f.id, f.y]));
  const routes = buildRoutes(cozyHomeData, pieces, specOf);
  const savedG = collision.G;
  collision.G = { world: { heightAt: () => 0 } };
  collision.reset();
  collision.group('walk-cabin').setItems(shell.colliders);
  collision.group('walk-furniture').setItems(collisionItems(pieces, specOf, floorY));
  const free = (x, y, z) => { const p = { x, y, z }; collision.resolve(p, 0.3, 1.2); return Math.hypot(p.x - x, p.z - z) < 1e-6; };
  try {
    for (const floor of ['1F', '2F']) {
      const y = floorY[floor] + 0.02;
      const stair = cozyHomeData.stairs[floor];
      const flights = cozyHomeData.keepout.filter((k) => k.floor === floor && k.why === 'stairs');
      const onStairs = (x, z) => flights.some(({ rect: [x0, z0, x1, z1] }) => x >= x0 && x <= x1 && z >= z0 && z <= z1);
      assert.ok(free(stair.x, y, stair.z), `${floor} stairs point is not boxed in`);
      const reached = {};
      for (const room of cozyHomeData.rooms.filter((r) => r.floor === floor && !r.outdoor)) {
        const [x0, z0, x1, z1] = room.rect;
        for (let x = x0 + 0.4; x <= x1 - 0.4; x += 0.45) {
          for (let z = z0 + 0.4; z <= z1 - 0.4; z += 0.45) {
            if (!free(x, y, z) || onStairs(x, z)) continue;
            const pos = { x, y, z };
            for (const wp of [...findRoute(routes[floor], x, z, stair.x, stair.z)]) {
              for (let i = 0; i < 400 && Math.hypot(wp.x - pos.x, wp.z - pos.z) > 0.06; i++) {
                const d = Math.hypot(wp.x - pos.x, wp.z - pos.z);
                pos.x += ((wp.x - pos.x) / d) * 0.05;
                pos.z += ((wp.z - pos.z) / d) * 0.05;
                collision.resolve(pos, 0.3, 1.2);
              }
            }
            const left = Math.hypot(pos.x - stair.x, pos.z - stair.z);
            assert.ok(left < 1.2, `${floor} ${room.id} (${x.toFixed(2)}, ${z.toFixed(2)}) reaches the stairs, ${left.toFixed(2)} m short`);
            reached[room.id] = (reached[room.id] || 0) + 1;
          }
        }
      }
      const rooms = new Set(cozyHomeData.rooms.filter((r) => r.floor === floor && !r.outdoor).map((r) => r.id));
      for (const id of rooms) assert.ok(reached[id] >= 3, `${floor} ${id} has walkable starts (${reached[id] || 0})`);
    }
  } finally {
    collision.reset();
    collision.G = savedG;
  }
});

test('real GLB floor geometry and collision share an open stairwell and solid upper landing', async () => {
  const b = fs.readFileSync(new URL('../assets/models/structures/cabin_shell.glb', import.meta.url));
  const { scene } = await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), '');
  assert.ok(scene.getObjectByName('SM_Floor_2F'), 'loads the shipped GLB rather than a geometry stub');
  const shell = prepareCabinShell(scene, null, cozyHomeData);
  shell.model.updateMatrixWorld(true);
  const ray = new THREE.Raycaster();
  const hitFloor = (x, z) => {
    ray.set(new THREE.Vector3(x, 3.5, z), new THREE.Vector3(0, -1, 0));
    return ray.intersectObject(shell.model, true).some((h) => Math.abs(h.point.y - cozyHomeData.floors[1].y) < 0.025);
  };
  assert.equal(hitFloor(3.4, -1.2), false, 'actual triangles have a hole');
  const point = cozyHomeData.stairs['2F'];
  assert.equal(hitFloor(point.x, point.z), true, '2F E destination has a real supporting floor');
  const supports = (x, z) => shell.colliders.some((c) => c.shape === 'platform' && Math.abs(c.top - point.y) < 0.025 && Math.abs(x - c.x) < c.hw && Math.abs(z - c.z) < c.hd);
  assert.equal(supports(3.4, -1.2), false);
  assert.equal(supports(point.x, point.z), true);
  assert.ok(!shell.walls.some((w) => point.x >= w.x0 - 0.28 && point.x <= w.x1 + 0.28 && point.z >= w.z0 - 0.28 && point.z <= w.z1 + 0.28));
});

test('fixed balcony and porch props reject furniture and share routing keepouts', () => {
  const fixed = cozyHomeData.keepout.filter((k) => k.why === 'fixed');
  assert.ok(fixed.some((k) => k.floor === '1F'));
  assert.ok(fixed.some((k) => k.floor === '2F'));
  const space = buildSpace(cozyHomeData);
  const chair = { size: [0.5, 1, 0.5] };
  assert.equal(checkPlacement(space, { id: 'chair', floorId: '2F', x: -3.2, z: 3.65, yaw: 0 }, chair, [], () => chair).ok, false);
  for (const k of fixed) assert.ok(cozyHomeData.routeBlocks.some((b) => b.floor === k.floor && JSON.stringify(b.rect) === JSON.stringify(k.rect)));
});

test('render restores reference AO and cutaway state when beginRender or render throws', async () => {
  const { world3dSystem } = await import('../src/render/three-world.js');
  for (const where of ['begin', 'render']) {
    let ended = 0;
    const scenePass = { ao: true };
    const w = { ready: true, cutaway: { active: true, beginRender() { if (where === 'begin') throw new Error('begin'); }, endRender() { ended++; } }, ref: { G: { post: { pipe: { scenePass } } }, render() { throw new Error('render'); } } };
    assert.throws(() => world3dSystem.render.call(w, {}), new RegExp(where));
    assert.equal(scenePass.ao, true);
    assert.equal(ended, 1);
  }
});


test('panel entry points refuse build, radial and photo before mutating other panels', async () => {
  const { panelMethods } = await import('../src/ui/panels.js');
  const { commerceMethods } = await import('../src/ui/commerce.js');
  for (const flag of ['buildOpen', 'radialOpen', 'photoOpen']) {
    const ui = { ...panelMethods, ...commerceMethods, G: { [flag]: true, bagOpen: true }, worldmap: { open() { throw Error('blocked'); } } };
    for (const name of ['openSettings', 'openBag', 'openJournal', 'openShop', 'openWorldMap', 'openTeleportMap']) {
      assert.equal(ui[name](), false, `${flag}: ${name}`);
      assert.equal(ui.G.bagOpen, true);
    }
  }
});

for (const id of ['desk', 'wallpaper_sakura_dot']) {
  test(`home trade saves stock, balance and shop quota together: ${id}`, () => {
    const { G, restore } = furnitureGame();
    try {
      G.mode = 'avatar';
      G.player = { pos: { x: 100, z: 100 } };
      const store = { id: 'general', x: 100, z: 100, stock: [id], limits: { [id]: 1 } };
      G.city = { ...city, shops: [store], items: itemCatalog, sold: {} };
      const wallet = G.economy = { ...economy, G, coins: 1000 };
      const item = G.city.item(id);
      const stock = wallet.count(id);
      const saves = [];
      G.saveNow = () => saves.push([wallet.count(id), wallet.coins, G.city.remaining(store, id)]);
      assert.ok(wallet.buyItem(G, id, store.id).ok);
      assert.deepEqual(saves, [[stock + 1, 1000 - item.price, 0]]);
      assert.equal(wallet.buyItem(G, id, store.id).ok, false);
      assert.ok(wallet.sellItem(G, id, store.id).ok);
      assert.equal(saves.length, 2);
      assert.deepEqual(saves[1], [stock, 1000 - item.price + wallet.sellValue(item), 0]);
    } finally { restore(); }
  });
}

test('every page declares a registered favicon so the browser does not 404 on /favicon.ico', () => {
  const manifest = JSON.parse(fs.readFileSync(new URL('../assets/manifest.json', import.meta.url), 'utf8'));
  const files = new Set(Object.values(manifest).map((e) => e?.file).filter(Boolean));
  for (const page of ['index.html', 'ref-world.html', 'ui-preview.html']) {
    const html = fs.readFileSync(new URL(`../${page}`, import.meta.url), 'utf8');
    const href = html.match(/<link rel="icon"[^>]*href="\.\/assets\/([^"]+)"/)?.[1];
    assert.ok(href, `${page} has a <link rel="icon">`);
    assert.ok(fs.existsSync(new URL(`../assets/${href}`, import.meta.url)), `${page} icon file exists`);
    assert.ok(files.has(href), `${page} icon is registered in assets/manifest.json`);
  }
});
