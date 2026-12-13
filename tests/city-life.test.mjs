// City life: real shop data, companion movement and isolated save round trips.
import { homesteadSystem } from '../src/homestead/homestead.js';
import { furnitureSystem } from '../src/furniture/furniture.js';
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

test('saving skips snacks, retries after restock and delivers furniture exactly once', async () => {
  const G = await game();
  const { city, economy, catgirl } = G;
  const shop = city.shops[0];
  const id = 'cat_bed';
  const price = city.item(id).price;
  const stock = {};
  G.homestead.property = { stock, furniture: [] };
  G.homestead.addStock = (_, key, n) => { stock[key] = (stock[key] || 0) + n; return true; };
  catgirl.wishes = [id];
  economy.allowance = price - 1;
  const plan = () => city.shoppingPlan(G, catgirl.needs);
  assert.equal(plan(), null);
  economy.allowance++;
  city.take(shop, id);
  assert.equal(plan(), null);
  assert.equal(plan(), null);
  assert.equal(economy.history.length, 1);
  G.time.day++;
  assert.equal(plan().id, id);
  Object.assign(G.companion.pos, {x: shop.x, z: shop.z});
  const coins = economy.coins;
  assert.ok(economy.payAtShop(G, shop, id));
  assert.equal(economy.coins, coins);
  assert.equal(economy.allowance, 0);
  const restored = await game(G.saves.at(-1));
  restored.homestead = G.homestead;
  assert.ok(restored.economy.deliverParcel(restored));
  assert.equal(restored.economy.deliverParcel(restored), false);
  assert.equal(stock[id], 1);
  assert.deepEqual(restored.economy.history.map(r => r.kind), ['soldOut', 'paid', 'stock']);
  assert.equal(city.savingsGoal(G), null);
});

test('keeper setup and closing do not extend trading hours', async () => {
  const G = await game();
  for (const shop of G.city.shops) {
    const [start, end] = shop.hours;
    for (const [hour, phase] of [[start - 0.5, 'setup'], [start, 'open'], [end, 'closing'], [end + 0.5, 'rest']]) {
      G.time.secondsOfDay = hour * 3600;
      assert.equal(G.city.keeperPhase(shop, G), phase);
      assert.equal(G.city.isOpen(shop, G), phase === 'open');
    }
  }
});

test('corrupt primary restores previous shopping state and reset removes the backup', async () => {
  const { loadSave, writeSave, clearSave, hasSave } = await import('../src/core/save.js');
  const old = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const db = new Map();
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: k => db.get(k), setItem: (k, v) => db.set(k, v), removeItem: k => db.delete(k),
  } });
  try {
    const state = defaultSave();
    state.economy.allowance = 31;
    assert.ok(writeSave(state));
    state.economy.allowance = 11;
    assert.ok(writeSave(state));
    assert.equal(loadSave().economy.allowance, 11);
    db.set('nekotabi.save.v3', '{');
    assert.equal(loadSave().economy.allowance, 31);
    clearSave();
    assert.equal(hasSave(), false);
  } finally {
    if (old) Object.defineProperty(globalThis, 'localStorage', old);
    else delete globalThis.localStorage;
  }
});

async function cabinGame(state) {
  const G = await game(state);
  G.homestead = Object.create(homesteadSystem);
  G.homestead.load(G.state.homestead, read('data/home/interior.json'));
  G.furniture = Object.create(furnitureSystem);
  G.furniture.recipes = read('data/home/recipes.json');
  G.furniture.setCatalog(read('data/home/furniture.json'));
  return G;
}

test('first wish from a fresh cabin: save up, pay at the shop, tell the owner only on return', async () => {
  const G = await cabinGame();
  const cat = G.catgirl;
  cat.tickIdea(G, 45);
  assert.equal(cat.idea?.wish, 'cat_bed');
  cat.acceptIdea(G);
  assert.deepEqual(G.saves.at(-1).catgirl.wishes, ['cat_bed']);
  for (let i = 0; i < 3; i++) {
    assert.equal(G.city.shoppingPlan(G, cat.needs), null);
    await G.commands.run('economy.giveAllowance');
  }
  let announcements = 0;
  G.ui = { showWishHome: () => announcements++ };
  cat.choose(G);
  assert.equal(cat.intent().spot.id, 'general');
  arrive(G);
  const paid = G.saves.at(-1);
  assert.equal(paid.economy.parcel, 'cat_bed');
  assert.equal(paid.economy.allowance, 2);
  assert.equal(announcements, 0);
  arrive(G);
  arrive(G);
  assert.equal(announcements, 1);
  assert.equal(G.logs.filter(line => line.includes(G.t('life.wishHome', { name: G.city.item('cat_bed').name }))).length, 1);
  assert.equal(G.homestead.stockCount('cat_bed'), 1);
  assert.deepEqual(cat.wishes, ['cat_bed']);
  const resumed = await cabinGame(paid);
  resumed.ui = G.ui;
  resumed.catgirl.update(resumed, 1);
  resumed.catgirl.update(resumed, 1);
  assert.equal(resumed.homestead.stockCount('cat_bed'), 1);
  assert.equal(announcements, 1);
  assert.ok(!resumed.logs.some(line => line.includes(G.t('life.wishHome', { name: G.city.item('cat_bed').name }))));
});

async function beginShift() {
  const G = await cabinGame();
  G.catgirl.tickIdea(G, 45);
  G.catgirl.acceptIdea(G);
  G.catgirl.choose(G);
  assert.equal(G.catgirl.cafeShift.phase, 'walk');
  arrive(G);
  assert.equal(G.catgirl.cafeShift.phase, 'cook');
  return G;
}

function serve(G) {
  G.time.now += 24;
  G.catgirl.update(G, 1);
  assert.equal(G.catgirl.cafeShift.phase, 'carry');
  for (let i = 0; i < 120; i++) G.companion.update(G, 1 / 60);
  G.catgirl.update(G, 1);
  assert.equal(G.catgirl.cafeShift.phase, 'serve');
  assert.equal(G.economy.settleCafe(G, G.catgirl.cafeShift), false);
  G.time.now += 12;
  G.catgirl.update(G, 1);
}

test('two shifts fund the bed without owner transfers, household food or duplicate tips', async () => {
  const G = await beginShift();
  const visit = G.city.interactables().find(i => i.id === 'cafe:visit');
  G.mode = 'avatar';
  G.companion.setMode(G, G.mode);
  G.events.emit('mode:changed', { mode: G.mode });
  G.player = { pos: { x: 0, z: 0 } };
  assert.equal(visit.use(G), false);
  Object.assign(G.player.pos, visit.where());
  assert.ok(visit.use(G));
  assert.ok(visit.use(G));
  serve(G);
  assert.equal(G.economy.allowance, 16);
  assert.deepEqual(G.economy.inventory, {});
  const next = await cabinGame(G.saves.at(-1));
  assert.equal(next.catgirl.cafeShift, null);
  assert.equal(next.city.cafePlan(next, next.catgirl.needs), false);
  next.time.day++;
  next.catgirl.choose(next);
  for (let i = 0; i < 30 && next.catgirl.cafeShift?.phase === 'walk'; i++) arrive(next);
  assert.equal(next.catgirl.cafeShift?.phase, 'cook');
  serve(next);
  assert.equal(next.economy.allowance, 30);
  next.catgirl.choose(next);
  for (let i = 0; i < 80 && !next.homestead.stockCount('cat_bed'); i++) arrive(next);
  assert.equal(next.economy.coins, 30);
  assert.equal(next.economy.allowance, 2);
  assert.equal(next.homestead.stockCount('cat_bed'), 1);
  assert.deepEqual(next.economy.history.map(r => r.kind), ['wage', 'tip', 'wage', 'paid', 'stock']);
});

test('a shift interrupted by weather, closing, time jump or reload never pays', async () => {
  for (const reason of ['weather', 'closing', 'jump', 'reload']) {
    let G = await beginShift();
    if (reason === 'weather') G.time.weather = 'rain';
    if (reason === 'closing') G.time.secondsOfDay = 18 * 3600;
    if (reason === 'jump') G.catgirl.catchUp(G, 300);
    if (reason === 'reload') G = await cabinGame(captureState(G));
    G.catgirl.update(G, 1);
    assert.equal(G.catgirl.cafeShift, null, reason);
    assert.equal(G.economy.allowance, 0);
    assert.equal(G.economy.cafeDay, null);
  }
});

test('invalid parcel waits for a valid catalog and refunds only an outstanding receipt once', async () => {
  const G = await game();
  const e = G.economy;
  e.shoppingDay = G.time.day;
  e.parcel = 'removed';
  e.remember(G, 'paid', e.parcel, 11);
  G.city.catalogReady = false;
  e.deliverParcel(G);
  assert.equal(e.parcel, 'removed');
  G.city.catalogReady = true;
  e.deliverParcel(G);
  assert.equal(e.parcel, null);
  assert.equal(e.allowance, 11);
  const resumed = await game(G.saves.at(-1));
  resumed.economy.parcel = 'removed';
  resumed.economy.deliverParcel(resumed);
  assert.equal(resumed.economy.allowance, 11);
});

test('a snack wish coexists with savings, persists and requires consumption', async () => {
  const G = await cabinGame();
  const c = G.catgirl;
  c.tickIdea(G, 45);
  c.acceptIdea(G);
  G.time.day++;
  G.time.now += 86400;
  c.tickIdea(G, 600);
  const id = c.idea.wish;
  assert.ok(['milk', 'berry'].includes(id));
  c.acceptIdea(G);
  const R = await cabinGame(G.saves.at(-1));
  R.economy.addItem(id);
  assert.deepEqual(R.catgirl.wishes, ['cat_bed', id]);
  assert.ok(R.economy.useItem(R, id).ok);
  assert.deepEqual(R.catgirl.wishes, ['cat_bed']);
  assert.equal(R.saves.at(-1).economy.inventory[id], undefined);
  assert.equal(R.economy.history.at(-1).kind, 'wish');
  assert.ok(R.catgirl.pickWish(R, G.time.now + 86400));
});

test('shared gardening requires a real shared event and other furniture can fund a shift', async () => {
  const G = await cabinGame();
  G.homestead.property.furniture = [];
  G.homestead.property.stock = {};
  G.catgirl.wishes = ['desk', 'garden_together'];
  assert.ok(G.city.cafePlan(G, G.catgirl.needs));
  G.events.emit('farm:planted', { by: 'owner' });
  assert.equal(G.catgirl.wishes.length, 2);
  G.events.emit('farm:together', { kind: 'plant' });
  G.events.emit('farm:together', { kind: 'plant' });
  assert.deepEqual(G.catgirl.wishes, ['desk']);
  assert.equal(G.economy.history.length, 1);
});

test('weekly transfers opt in, wait for funds and never replay missed weeks or reloads', async () => {
  const G = await game();
  const e = G.economy;
  G.time.day = 10;
  e.update(G);
  assert.equal(e.coins, 30);
  e.setIncomeOption(G, 'weekly', true);
  assert.equal(e.nextPayDay, 17);
  G.time.day = 16;
  e.update(G);
  assert.equal(e.allowance, 0);
  G.time.day = 38;
  e.coins = 9;
  e.update(G);
  assert.equal(e.coins, 9);
  e.coins = 30;
  e.update(G);
  const resumed = await game(G.saves.at(-1));
  resumed.economy.update(resumed);
  assert.deepEqual([resumed.economy.coins, resumed.economy.allowance, resumed.economy.nextPayDay], [20, 10, 45]);
  assert.equal(resumed.economy.history.at(-1).kind, 'weekly');
  resumed.economy.setIncomeOption(resumed, 'weekly', false);
  resumed.time.day = 60;
  resumed.economy.update(resumed);
  assert.equal(resumed.economy.coins, 20);
});

test('selling crops splits existing proceeds only once and saves both wallets', async () => {
  const G = await game();
  G.mode = 'avatar';
  G.player = { pos: { ...G.city.shops[0] } };
  const e = G.economy;
  e.setIncomeOption(G, 'shareSales', true);
  e.addItem('strawberry', 2);
  for (let i = 0; i < 2; i++) assert.ok(e.sellItem(G, 'strawberry', 'general').ok);
  assert.equal(e.sellItem(G, 'strawberry', 'general').ok, false);
  const R = await game(G.saves.at(-1));
  assert.equal(R.economy.coins, 36);
  assert.equal(R.economy.allowance, 6);
  assert.equal(R.economy.count('strawberry'), 0);
  assert.notEqual(R.economy.history[0].key, R.economy.history[1].key);
  assert.equal(e.saleShare(G.city.item('wood'), 5), 2);
  assert.equal(e.saleShare(G.city.item('desk'), 35), 0);
});

test('HUD distinguishes saving, funded, returning and storage while keeping a snack wish', async () => {
  const { wishProgress } = await import('../src/ui/hud.js');
  const G = await cabinGame();
  G.catgirl.wishes = ['cat_bed', 'milk'];
  assert.match(wishProgress(G), /28 stars to go.*milk/);
  G.economy.allowance = 30;
  assert.match(wishProgress(G), /saved enough/);
  G.economy.parcel = 'cat_bed';
  assert.match(wishProgress(G), /on the way home/);
  G.economy.deliverParcel(G);
  assert.match(wishProgress(G), /ready to place/);
});

async function visitCafe() {
  const G = await beginShift();
  G.mode = 'avatar';
  G.companion.setMode(G, G.mode);
  G.player = { pos: { ...G.city.cafe.table } };
  assert.ok(G.city.cafeVisit(G));
  return G;
}

test('a dine-in order purchases the exact ingredients and charges only on delivery', async () => {
  const G = await visitCafe();
  assert.ok(G.city.orderDessert(G, 'milk_toast'));
  assert.equal(G.city.orderDessert(G, 'berry_tart'), false);
  assert.equal(G.economy.coins, 30);
  assert.deepEqual(G.city.sold, {});
  serve(G);
  const R = await game(G.saves.at(-1));
  assert.deepEqual(R.city.sold.general, { bread: 1, milk: 1 });
  assert.equal(R.economy.coins, 14);
  assert.equal(R.economy.allowance, 16);
  assert.equal(R.economy.history.at(-1).id, 'milk_toast');
  assert.deepEqual(R.economy.inventory, {});
});

test('leaving the table cancels the charge; reloading a pending order never pays', async () => {
  const G = await visitCafe();
  assert.ok(G.city.orderDessert(G, 'berry_tart'));
  const R = await cabinGame(captureState(G));
  assert.equal(R.catgirl.cafeShift, null);
  assert.equal(R.economy.coins, 30);
  assert.equal(R.economy.allowance, 0);
  G.player.pos.x += 10;
  serve(G);
  assert.equal(G.economy.coins, 30);
  assert.equal(G.economy.allowance, 16);
  assert.deepEqual(G.city.sold.general, { bread: 1, berry: 1 });
});

test('ingredient shortage does not partially debit the supplier, owner or worker', async () => {
  const G = await visitCafe();
  G.economy.coins = 1;
  assert.equal(G.city.orderDessert(G, 'berry_pudding'), false);
  G.economy.coins = 30;
  assert.ok(G.city.orderDessert(G, 'berry_pudding'));
  G.city.sold.general = { milk: 4 };
  G.time.now += 24;
  G.catgirl.update(G, 1);
  assert.deepEqual(G.city.sold.general, { milk: 4 });
  assert.equal(G.economy.coins, 30);
  assert.equal(G.economy.allowance, 0);
  assert.equal(G.city.canSupply(G, G.city.menu(G)[2]), true);
});
