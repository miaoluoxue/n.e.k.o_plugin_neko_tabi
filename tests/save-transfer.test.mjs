// S7 game file validation, snapshot isolation and settings interactions with disposable storage.
import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultSave, loadSave, writeSave } from '../src/core/save.js';
import { MAX_BYTES, currentGame, parseGame, readSlot, replaceGame, storeSlot } from '../src/core/save-transfer.js';
import { renderSettings } from '../src/ui/settings.js';

function fixture(t) {
  const data = new Map();
  const storage = {
    getItem: k => data.get(k) ?? null,
    setItem: (k, v) => data.set(k, v),
    removeItem: k => data.delete(k),
  };
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'localStorage', original);
    else delete globalThis.localStorage;
  });
  const G = { state: defaultSave(), mode: 'avatar', settingsOpen: true, t: key => key };
  G.economy = { snapshot: () => ({ coins: 77, inventory: { tea: 2 } }) };
  return { G, storage, data };
}

test('export captures live providers and migrates old JSON without writing', t => {
  const { G, data } = fixture(t);
  const text = currentGame(G);
  assert.equal(parseGame(text).economy.inventory.tea, 2);
  assert.equal(parseGame(text).mode, 'avatar');
  for (const version of [2, 3]) {
    const save = parseGame(JSON.stringify({ version, time: G.state.time, economy: { coins: 0 } }));
    assert.equal(save.version, defaultSave().version);
    assert.equal(save.settings.language, 'zh-CN');
  }
  assert.equal(data.size, 0);
});

test('invalid files and cancellation never change the main save or backup', t => {
  const { G, data } = fixture(t);
  const file = fields => JSON.stringify({ ...G.state, ...fields });
  const cases = [
    ['{', 'json'], ['null', 'invalid'], ['[]', 'invalid'], [file({ version: 999 }), 'version'],
    [file({ time: { day: 1, secondsOfDay: 86400 } }), 'invalid'], [file({ economy: { coins: -1 } }), 'invalid'],
    [file({ economy: { coins: 0, inventory: { tea: 0.5 } } }), 'invalid'], [file({ owner: [] }), 'invalid'],
    [file({ settings: { constructor: {} } }), 'invalid'], [' '.repeat(MAX_BYTES + 1), 'large'],
  ];
  for (const [text, message] of cases) {
    assert.throws(() => replaceGame(G, text, () => assert.fail()), { message });
  }
  assert.equal(replaceGame(G, file({}), () => false), false);
  assert.equal(data.size, 0);
  assert.ok(!G.resetting);
});

test('manual slot survives autosaves; recovery swaps live progress and guards unload', t => {
  const { G } = fixture(t);
  const second = JSON.stringify(defaultSave());
  storeSlot('second', second);
  writeSave(G.state); writeSave({ ...G.state, mode: 'avatar' });
  assert.equal(replaceGame(G, readSlot('second'), () => true), true);
  assert.equal(G.resetting, true);
  assert.equal(loadSave().economy.coins, 30);
  assert.equal(parseGame(readSlot('backup')).economy.coins, 77);
  const reboot = { state: loadSave(), mode: 'observation' };
  replaceGame(reboot, readSlot('backup'), () => true);
  assert.equal(loadSave().economy.coins, 77);
  assert.equal(parseGame(readSlot('backup')).economy.coins, 30);
  assert.equal(readSlot('second'), second);
});

test('quota failure at either write preserves prior backup and main', t => {
  const { G, storage, data } = fixture(t);
  writeSave(G.state); storeSlot('backup', currentGame(G));
  const initial = new Map(data);
  const set = storage.setItem;
  for (const failure of [1, 2]) {
    let writes = 0;
    storage.setItem = (k, v) => {
      if (++writes === failure) throw new Error('quota');
      set(k, v);
    };
    assert.throws(() => replaceGame(G, currentGame(G), () => true), /quota|storage/);
    assert.deepEqual(data, initial);
    assert.ok(!G.resetting);
  }
});

class Element {
  children = []; dataset = {}; style = {}; events = {}; isConnected = true;
  set textContent(text) { this.text = text; this.children = []; }
  get textContent() { return this.text; }
  append(...items) { this.children.push(...items); }
  setAttribute(name, value) { this[name] = value; }
  addEventListener(name, fn) { this.events[name] = fn; }
  click() { this.events.click?.(); }
  find(fn) { return fn(this) ? this : this.children.map(child => child.find(fn)).find(Boolean); }
}

test('Esc settings Game tab exposes slot actions and file errors; valid import reloads once', async t => {
  const { G } = fixture(t);
  let reloads = 0;
  globalThis.document = { createElement: () => new Element() };
  globalThis.window = { confirm: () => true, location: { reload: () => reloads++ } };
  t.after(() => { delete globalThis.document; delete globalThis.window; });
  const root = new Element();
  renderSettings(G, root);
  root.find(el => el.id === 'settings-tab-game').click();
  const game = root.find(el => el.id === 'settings-section-game');
  assert.equal(game.hidden, false);
  const click = id => game.find(el => el.textContent === `transfer.${id}`).click();
  click('save'); assert.equal(parseGame(readSlot('second')).economy.coins, 77);
  click('delete'); assert.equal(readSlot('second'), null);
  const input = game.find(el => el.type === 'file');
  const status = game.find(el => el.role === 'status');
  input.files = [new Blob(['{'])];
  await input.events.change();
  assert.equal(status.textContent, 'transfer.json');
  assert.equal(input.value, '');
  assert.equal(reloads, 0);
  input.files = [new Blob([JSON.stringify(defaultSave())])];
  await input.events.change();
  assert.equal(reloads, 1);
  assert.equal(loadSave().economy.coins, 30);
  assert.equal(parseGame(readSlot('backup')).economy.coins, 77);
});
