// Gathering toast regression: bounded content, localization, visibility and teardown.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createPickupToast } from '../src/ui/pickup-toast.js';
import { createEvents } from '../src/core/events.js';

const dictionaries = Object.fromEntries(['en', 'zh-CN'].map((lang) => [lang, JSON.parse(fs.readFileSync(new URL(`../locales/${lang}.json`, import.meta.url)))]));

test('gather toast combines seeds/materials, uses current language and bounds repeated pickups without timers', () => {
  const old = globalThis.document;
  const children = [];
  globalThis.document = { createElement: () => ({ hidden: false, textContent: '', setAttribute() {}, remove() { children.splice(children.indexOf(this), 1); } }) };
  try {
    let lang = 'en';
    let indoors = false;
    const G = {
      events: createEvents(), player: { pos: { x: 0, y: 0, z: 0 } },
      interior: { locate: () => ({ space: indoors ? 'home' : 'world' }) },
      city: { item: (id) => ({ name: dictionaries[lang][`data.item.${id}.name`] || id }) },
      t: (key, params = {}) => (dictionaries[lang][key] || key).replace(/\{(\w+)\}/g, (_, k) => params[k] ?? ''),
    };
    const toast = createPickupToast(G, { appendChild: (el) => children.push(el) });
    const emit = (items) => G.events.emit('gather:picked', { items });
    emit([{ item: 'fiber', n: 2 }, { item: 'seed_turnip', n: 1 }, { item: 'fiber', n: 3 }]);
    const el = children[0];
    assert.equal(el.hidden, false);
    assert.match(el.textContent, /Obtained/);
    assert.ok(el.textContent.includes(dictionaries.en['data.item.fiber.name']));
    assert.ok(el.textContent.includes(dictionaries.en['data.item.seed_turnip.name']));
    assert.match(el.textContent, /5/);
    assert.equal((el.textContent.match(/5/g) || []).length, 1);
    lang = 'zh-CN';
    toast.refreshLocale();
    assert.match(el.textContent, /^获得/);
    assert.ok(el.textContent.includes(dictionaries['zh-CN']['data.item.fiber.name']));
    assert.ok(el.textContent.includes(dictionaries['zh-CN']['data.item.seed_turnip.name']));
    for (let i = 0; i < 100; i++) emit([{ item: 'stone', n: 1 }]);
    assert.equal(children.length, 1);
    assert.doesNotMatch(el.textContent, /fiber|seed_turnip/);
    toast.update(2.9);
    assert.equal(el.hidden, false);
    toast.update(.2);
    assert.equal(el.hidden, true);
    emit(Array.from({ length: 40 }, (_, i) => ({ item: `item${i}`, n: 1 })));
    assert.match(el.textContent, /item11/);
    assert.doesNotMatch(el.textContent, /item12/);
    indoors = true;
    toast.update(0);
    assert.equal(el.hidden, true);
    emit([{ item: 'stone', n: 1 }]);
    indoors = false;
    toast.update(0);
    assert.equal(el.hidden, true, 'no deferred indoor queue');
    emit([{ item: 'stone', n: 1 }]);
    G.photoOpen = true;
    G.events.emit('photo:opened');
    assert.equal(el.hidden, true);
    G.photoOpen = false;
    toast.dispose();
    emit([{ item: 'stone', n: 1 }]);
    assert.equal(children.length, 0);
    assert.equal(el.textContent, '', 'listener removed');
  } finally { globalThis.document = old; }
});
