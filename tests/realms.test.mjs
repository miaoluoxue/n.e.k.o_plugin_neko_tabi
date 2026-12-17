// Four Realms: terrain, shoreline, safe arrivals and fall geometry.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Scene } from 'three';
import { worldSystem } from '../src/world/world.js';
import { loadRealms, realmGates } from '../src/world/realms.js';
import { createFalls } from '../src/render/realms.js';
const data = { regions: [] };
const bytes = readFileSync(new URL('../data/world/realms.i16', import.meta.url));
const heights = loadRealms(data, bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
const world = { ...worldSystem, data, heights, expanded: true };

test('realms bounds match the full grid and all arrival sites are dry', () => {
  assert.equal((data.width - 1) * data.step, 14700);
  assert.throws(() => loadRealms(data, new ArrayBuffer(128)));
  const original = JSON.parse(readFileSync(new URL('../data/world/teleports.json', import.meta.url)));
  for (const { id, x, z } of [...original, ...realmGates]) {
    assert.ok(world.heightAt(x, z) > world.waterAt(x, z), id);
  }
});

test('the lake spills across a cliff to the lower river', () => {
  assert.equal(world.waterAt(-400, -1200), 116);
  for (let z = -1200; z <= -1010; z += 5) assert.ok(world.isWater(-400, z));
  assert.ok(world.heightAt(-400, -1010) - world.heightAt(-400, -1000) > 100);
  assert.ok(world.isWater(-400, -980));
  assert.equal(world.waterAt(-400, -980), 0);
});

test('the two waterfall strips are finite and scroll without rebuilding', () => {
  const ctx = { createLinearGradient: () => ({ addColorStop() {} }), fillRect() {} };
  const original = globalThis.document;
  try {
    globalThis.document = { createElement: () => ({ getContext: () => ctx }) };
    const falls = createFalls(new Scene());
    const strips = falls.group.children.filter(o => o.material.map);
    assert.equal(strips.length, 2);
    falls.update(1);
    for (const strip of strips) {
      assert.ok(strip.geometry.attributes.position.array.every(Number.isFinite));
      assert.ok(strip.material.map.offset.y > 0);
    }
  } finally { globalThis.document = original; }
});

test('regional gates land on distinct biomes even in clear summer weather', async () => {
  const { biomeAt, biomeInk } = await import('../src/world/biomes.js');
  const expected = { white_spine:'snow', frost_field:'snow', red_gorge:'canyon', shell_beach:'sand', reed_bank:'marsh', mist_fir:'fir', gold_plain:'prairie' };
  for (const [id, zone] of Object.entries(expected)) {
    const { x, z } = realmGates.find(g => g.id === id);
    assert.equal(biomeAt(x, z, world.heightAt(x, z)), zone, id);
    assert.ok(biomeInk[zone]);
  }
  assert.equal(biomeAt(300, 292, 38), 'temperate');
  assert.equal(biomeAt(-2480, -4630, -1), 'water');
});
