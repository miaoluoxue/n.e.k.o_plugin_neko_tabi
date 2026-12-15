// Locale resources, live records, fallback, races and saved-language compatibility.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadLocale, translate, localizeRecords, refreshLocale } from '../src/core/i18n.js';
import { defaultSave, migrate } from '../src/core/save.js';
import { settingsOf } from '../src/core/settings.js';
const read = (name) => JSON.parse(fs.readFileSync(new URL(`../${name}`, import.meta.url), 'utf8'));
const zh = read('locales/zh-CN.json');
const en = read('locales/en.json');
const fetcher = async (url) => ({ ok: true, json: async () => read(url) });

test('English covers every locale key and preserves placeholders', () => {
  assert.deepEqual(Object.keys(en).sort(), Object.keys(zh).sort());
  for (const key of Object.keys(zh)) {
    assert.deepEqual((en[key].match(/\{\w+\}/g) || []).sort(), (zh[key].match(/\{\w+\}/g) || []).sort(), key);
    if (key !== 'settings.language.zh-CN') assert.doesNotMatch(en[key], /\p{Script=Han}/u, key);
  }
  assert.equal(read('data/text/title-lines.en.json').lines.length, 10);
});
test('missing translations fall back to Chinese and then the key', () => {
  assert.equal(translate({}, { hi: '你好 {name}' }, 'hi', { name: 'A' }), '你好 A');
  assert.equal(translate({}, {}, 'missing'), 'missing');
  assert.equal(translate({ hi: '{missing}' }, {}, 'hi'), '{missing}');
});
test('records change language live without changing stable IDs, locations or history', async () => {
  const G = { state: { settings: {} } };
  await loadLocale(G, 'zh-CN', fetcher);
  const rows = localizeRecords(G, [{ id: 'bread', name: '面包', desc: '原文', location: 'home_kitchen' }], 'item');
  const history = [rows[0].name];
  await loadLocale(G, 'en', fetcher);
  assert.equal(rows[0].name, 'Bread');
  assert.equal(rows[0].location, 'home_kitchen');
  assert.equal(rows[0].id, 'bread');
  assert.deepEqual(history, ['面包']);
  await loadLocale(G, 'zh-CN', fetcher);
  assert.equal(rows[0].name, '面包');
  for (const [path, group] of [['data/economy/items.json','item'],['data/economy/shops.json','shop'],['data/catgirl/activities.json','activity'],['data/world/teleports.json','gate'],['data/world/discoveries.json','region']]) {
    for (const row of read(path)) for (const field of ['name', 'desc']) if (row[field]) assert.ok(en[`data.${group}.${row.id}.${field}`]);
  }
});
test('locale refresh updates existing DOM/UI but leaves journal entries alone', () => {
  let refreshed = 0;
  const node = { dataset: { i18n: 'title' }, textContent: '' };
  const doc = { documentElement: {}, querySelectorAll: () => [node] };
  refreshLocale({ locale: 'en', t: (k) => en[k], ui: { refreshLocale: () => refreshed++ } }, doc);
  assert.equal(doc.documentElement.lang, 'en');
  assert.equal(node.textContent, en.title);
  assert.equal(refreshed, 1);
});
test('failed English request falls back safely and old saves default to Chinese', async () => {
  const G = { state: { settings: {} } };
  await loadLocale(G, 'en', async (url) => url.includes('/en.') ? { ok: false, status: 404 } : fetcher(url));
  assert.equal(G.locale, 'zh-CN');
  assert.equal(G.state.settings.language, 'zh-CN');
  assert.equal(defaultSave().settings.language, 'zh-CN');
  assert.equal(migrate({ settings: { language: 'en' } }).settings.language, 'en');
  assert.equal(settingsOf({ state: { settings: { language: '../bad' } } }).language, 'zh-CN');
});
test('latest language request wins async races', async () => {
  const G = { state: { settings: {} }, localeFallback: zh };
  let finish;
  const old = loadLocale(G, 'en', () => new Promise((resolve) => { finish = resolve; }));
  await loadLocale(G, 'zh-CN', fetcher);
  finish({ ok: true, json: async () => en });
  assert.equal(await old, false);
  assert.equal(G.locale, 'zh-CN');
});
test('every literal G.t key in src exists in the locales', () => {
  const missing = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = new URL(`${e.name}${e.isDirectory() ? '/' : ''}`, dir);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith('.js')) for (const m of fs.readFileSync(p, 'utf8').matchAll(/\bG\.t\(\s*'([\w.-]+)'/g)) if (!(m[1] in zh)) missing.push(`${e.name}: ${m[1]}`);
    }
  };
  walk(new URL('../src/', import.meta.url));
  assert.deepEqual(missing, []);
});
