// Exercise the real event queue with an offline fetch substitute.
import test from 'node:test';
import assert from 'node:assert/strict';
import { reportLifeDiary } from '../src/plugin/life-diary.js';

const row = { day: 1, kind: 'paid', id: 'berry_pudding', price: 14 };

test('local mode skips requests; hosted events carry only approved fields', async (t) => {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push({ url, options });
    return { ok: true, json: async () => ({ csrf_token: 'fixture' }) };
  });
  globalThis.window = {};
  globalThis.location = { protocol: 'http:', pathname: '/' };
  t.after(() => { delete globalThis.window; delete globalThis.location; });
  reportLifeDiary(row);
  location.pathname = '/plugin/neko_tabi/ui/index.html';
  for (const change of [{ day: 0 }, { kind: 'pet' }, { price: -1 }, { key: 'a b' }, { id: '' }]) {
    reportLifeDiary({ ...row, ...change });
  }
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(calls.length, 0);
  const kinds = 'paid soldOut stock bag wage tip refund weekly sale wish shared'.split(' ');
  for (const kind of kinds) reportLifeDiary({ ...row, kind, key: kind, text: 'discard' });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(calls.shift().url, '/security/csrf-token');
  assert.equal(calls.length, kinds.length);
  calls.forEach(({ url, options }, i) => {
    assert.equal(url, '/runs');
    assert.equal(options.headers['X-CSRF-Token'], 'fixture');
    const payload = JSON.parse(options.body);
    assert.equal(payload.plugin_id, 'neko_tabi');
    assert.equal(payload.entry_id, 'neko_tabi_event');
    assert.equal(payload.args.kind, 'life_diary');
    assert.deepEqual(JSON.parse(payload.args.text), { ...row, kind: kinds[i], key: kinds[i] });
  });
});
