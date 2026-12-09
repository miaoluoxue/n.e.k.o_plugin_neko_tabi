import test from 'node:test';
import assert from 'node:assert/strict';
import { createAutoQuality, canSampleQuality, effectiveQuality } from '../src/core/auto-quality.js';

const feed = (q, ms, n) => { for (let i = 0; i < n; i++) q.sample(ms); };

test('automatic quality degrades only after sustained slow windows and preserves preferences', () => {
  const settings = { quality: 'high', autoQuality: true, pixelRatio: '2' };
  const q = createAutoQuality({ warmup: 0, windowMs: 100, cooldown: 500 });
  q.configure(settings);
  feed(q, 40, 7);
  assert.equal(q.quality, 'med');
  assert.deepEqual(settings, { quality: 'high', autoQuality: true, pixelRatio: '2' });
  feed(q, 40, 6);
  assert.equal(q.quality, 'med', 'cooldown prevents a second immediate downgrade');
  feed(q, 40, 24);
  assert.equal(q.quality, 'low');
  feed(q, 10, 150);
  assert.equal(q.quality, 'med', 'recovery needs six fast windows');
  q.configure({ quality: 'low', autoQuality: true });
  feed(q, 10, 200);
  assert.equal(q.quality, 'low', 'never exceeds the selected ceiling');
});

test('pausing resets partial quality samples and manual mode overrides adaptation', () => {
  const q = createAutoQuality({ warmup: 0, windowMs: 100 });
  q.configure({ quality: 'high', autoQuality: true });
  feed(q, 40, 4);
  q.sample(0, false);
  feed(q, 40, 4);
  assert.equal(q.quality, 'high');
  q.configure({ quality: 'high', autoQuality: false });
  feed(q, 100, 1000);
  assert.equal(q.quality, 'high');
  assert.equal(effectiveQuality({ state: { settings: { quality: 'med', autoQuality: false } }, autoQuality: q }), 'med');
});

test('quality samples exclude background, loading and modal UI', () => {
  const G = { world3d: { ready: true } };
  assert.equal(canSampleQuality(G, { hidden: false, hasFocus: () => true }), true);
  for (const name of ['title', 'settings', 'shop', 'bag', 'journal', 'radial', 'map', 'build']) {
    G[`${name}Open`] = true;
    assert.equal(canSampleQuality(G, {}), false);
    G[`${name}Open`] = false;
  }
  assert.equal(canSampleQuality(G, { hidden: true }), false);
  assert.equal(canSampleQuality(G, { hasFocus: () => false }), false);
  G.loading = true;
  assert.equal(canSampleQuality(G, {}), false);
});
