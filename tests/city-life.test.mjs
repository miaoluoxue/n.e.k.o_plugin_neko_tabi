// City life: real shop data, companion movement and isolated save round trips.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createEvents } from '../src/core/events.js';
import { createCommands } from '../src/core/commands.js';
import { captureState, defaultSave, migrate } from '../src/core/save.js';
import { loadLocale } from '../src/core/i18n.js';
import { catgirlSystem } from '../src/catgirl/catgirl.js';
import { applyOffline } from '../src/catgirl/offline.js';
import { companionSystem } from '../src/companion/companion.js';
import { economySystem } from '../src/economy/economy.js';
import { citySystem } from '../src/city/city.js';
import { commerceMethods } from '../src/ui/commerce.js';

const read = (path) => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'));
async function game(state = defaultSave()) {
  const logs = [], saves = [];
  const G = {
    state: migrate(state), mode: 'observation', events: createEvents(), logs, saves,
    time: { ...state.time, now: 36000, secondsOfDay: 36000, band: 'forenoon' },
    log: (line) => logs.push(line), saveNow: () => saves.push(JSON.parse(JSON.stringify(captureState(G)))),
  };
  G.commands = createCommands(G);
  const prev = globalThis.fetch;
  globalThis.fetch = async (path) => ({ ok: true, json: () => read(path) });
  try {
    await loadLocale(G, 'en');
    await { ...catgirlSystem, needs: { ...catgirlSystem.needs }, recent: [], ideas: [], relationship: { ...catgirlSystem.relationship } }.init(G);
    ({ ...companionSystem, pos: { ...companionSystem.pos }, _target: {} }).init(G);
    G.homestead = G.state.homestead;
    await { ...citySystem }.init(G);
    ({ ...economySystem }).init(G);
  } finally { globalThis.fetch = prev; }
  return G;
}

async function depart() {
  const G = await game();
  await G.commands.run('economy.giveAllowance');
  await G.commands.run('economy.giveAllowance');
  const cat = G.catgirl;
  Object.assign(cat.needs, { hunger: 34, energy: 90, mood: 80 });
  cat.choose(G);
  assert.equal(cat.activity.id, 'shop');
  assert.equal(cat.intent().spot.id, 'general');
  return G;
}

function arrive(G) {
  G.companion.update(G, 0.05);
  G.catgirl.update(G, 1);
}

test('keepers, schedule boundaries, greetings and live display names', async () => {
  const G = await game();
  const staff = {};
  G.ui = { ...commerceMethods, G, el: { shop: { querySelector: (selector) => selector === '.shop-kicker' ? staff : null } } };
  for (const [i, shop] of G.city.shops.entries()) {
    assert.equal(shop.keeper, ['sumi', 'nagi'][i]);
    const link = G.city.interactables()[i];
    G.time.secondsOfDay = shop.hours[1] * 3600;
    assert.equal(link.canUse(G).ok, false);
    G.time.secondsOfDay = shop.hours[0] * 3600;
    assert.equal(link.canUse(G).ok, true);
    assert.ok(link.use(G));
    assert.ok(G.logs.at(-1).includes(['Sumi', 'Nagi'][i]));
    assert.ok(staff.textContent.includes(['Sumi', 'Nagi'][i]));
    G.localeData = G.localeFallback;
    G.ui.renderShop();
    assert.ok(staff.textContent.includes(['墨音', '凪'][i]));
    G.localeData = read('locales/en.json');
  }
});

test('legacy saves never fund shopping; transfers are explicit, bounded and saved', async () => {
  const G = await game({ economy: { coins: 12 }, time: {} });
  assert.equal(G.economy.allowance, 0);
  assert.equal(G.city.shoppingPlan(G, G.catgirl.needs), null);
  assert.equal((await G.commands.run('economy.giveAllowance')).ok, true);
  assert.equal((await G.commands.run('economy.giveAllowance')).ok, false);
  assert.equal(G.saves.length, 1);
  assert.equal(G.saves[0].economy.coins, 2);
  assert.equal(migrate(G.saves[0]).economy.allowance, 10);
  assert.equal(migrate({ economy: { allowance: -1 } }).economy.allowance, 0);
});

test('planning considers needs, weather, hours, funds, stock and mode', async () => {
  const G = await game();
  const needs = { hunger: 34, mood: 80, energy: 90 };
  const plan = () => G.city.shoppingPlan(G, needs);
  G.economy.allowance = 20;
  assert.equal(plan().id, 'fish');
  G.time.weather = 'fog';
  assert.equal(plan().shop.id, 'traveling');
  G.time.weather = 'rain';
  assert.equal(plan(), null);
  G.time.weather = 'sunny';
  needs.hunger = 95;
  needs.mood = 20;
  assert.equal(plan().id, 'tea');
  G.time.secondsOfDay = 7 * 3600;
  assert.equal(plan().shop.id, 'traveling');
  G.economy.allowance = 5;
  assert.equal(plan().id, 'berry');
  G.city.sold.traveling = { berry: 4 };
  assert.equal(plan(), null);
  G.city.sold = {};
  G.mode = 'avatar';
  assert.equal(plan(), null);
});

test('only real arrival pays; return delivers exactly one item with journal entries', async () => {
  const G = await depart();
  G.catgirl.update(G, 1);
  assert.equal(G.economy.allowance, 20);
  assert.equal(G.saves.length, 2);
  arrive(G);
  const paid = G.saves.at(-1);
  assert.equal(paid.economy.parcel, 'fish');
  assert.equal(paid.economy.allowance, 8);
  assert.equal(paid.economy.coins, 10);
  assert.equal(paid.city.sold.general.fish, 1);
  assert.equal(G.economy.count('fish'), 0);
  assert.equal(G.catgirl.intent().location, 'home_living');
  G.catgirl.update(G, 1);
  assert.equal(G.economy.count('fish'), 0);
  arrive(G);
  assert.equal(G.economy.count('fish'), 1);
  assert.equal(G.saves.at(-1).economy.parcel, null);
  assert.ok(G.logs.some((line) => line.includes('spent 12')));
  assert.ok(G.logs.some((line) => line.includes('brought')));
  assert.equal(G.city.shoppingPlan(G, G.catgirl.needs), null);
  G.time.day++;
  G.city.update(G);
  assert.ok(G.city.shoppingPlan(G, G.catgirl.needs));
});

for (const [name, cancel] of Object.entries({
  closed: (G) => { G.time.secondsOfDay = 21 * 3600; },
  empty: (G) => { G.city.sold.general = { fish: 2 }; },
  funds: (G) => { G.economy.allowance = 1; },
  mode: (G) => { G.mode = 'avatar'; G.events.emit('mode:changed', {}); },
  interrupted: (G) => G.catgirl.request(G, 'read'),
  jump: (G) => G.events.emit('time:jump', { seconds: 300 }),
  storm: (G) => { G.time.weather = 'storm'; },
  packed: (G) => { G.homestead.packed = true; },
  timeout: (G) => { G.time.now = G.catgirl.activityUntil; },
})) {
  test(`no debit before arrival: ${name}`, async () => {
    const G = await depart();
    G.companion.update(G, 0.05);
    cancel(G);
    G.catgirl.update(G, 1);
    assert.equal(G.economy.shoppingDay, null);
    assert.equal(G.economy.coins, 10);
    assert.equal(G.economy.allowance, name === 'funds' ? 1 : 20);
    assert.equal(G.economy.count('fish'), 0);
  });
  test(`paid parcel survives ${name}`, async () => {
    const G = await depart();
    arrive(G);
    cancel(G);
    arrive(G);
    G.catgirl.update(G, 1);
    assert.equal(G.economy.count('fish'), 1);
    assert.equal(G.economy.parcel, null);
    assert.equal(G.economy.coins, 10);
  });
}

test('offline, outbound reload, paid reload and delivered reload never replay a purchase', async () => {
  const G = await depart();
  const outbound = await game(captureState(G));
  assert.equal(outbound.catgirl.shopping, null);
  outbound.state.lastSeen = Date.now() - 7200000;
  outbound.time.advance = (_, step) => { outbound.time.now += step; };
  assert.ok(applyOffline(outbound));
  assert.equal(outbound.economy.allowance, 20);
  assert.equal(outbound.economy.shoppingDay, null);
  arrive(G);
  const resumed = await game(G.saves.at(-1));
  resumed.catgirl.update(resumed, 1);
  assert.equal(resumed.economy.count('fish'), 1);
  const again = await game(resumed.saves.at(-1));
  again.catgirl.update(again, 1);
  assert.equal(again.economy.count('fish'), 1);
  assert.equal(again.economy.allowance, 8);
  assert.equal(again.city.sold.general.fish, 1);
  assert.equal(again.city.shoppingPlan(again, again.catgirl.needs), null);
});

test('an open panel cannot trade past closing time', async () => {
  const G = await game();
  G.economy.addItem('bread');
  G.time.secondsOfDay = 20 * 3600;
  for (const action of ['economy.buy', 'economy.sell']) {
    const result = await G.commands.run(action, { id: 'bread', shopId: 'general' });
    assert.equal(result.reason, 'closed');
  }
  assert.equal(G.economy.count('bread'), 1);
  assert.equal(G.economy.coins, 30);
  assert.deepEqual(G.city.sold, {});
});
