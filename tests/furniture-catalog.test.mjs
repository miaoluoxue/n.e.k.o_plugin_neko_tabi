// Furniture catalog: ids, manifest entries, model files, real bounds and triangle budget.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const list = JSON.parse(readFileSync(path.join(root, 'data/home/furniture.json'), 'utf8'));
const manifest = JSON.parse(readFileSync(path.join(root, 'assets/manifest.json'), 'utf8'));
const items = JSON.parse(readFileSync(path.join(root, 'data/economy/items.json'), 'utf8'));

function readGlb(file) {
  const buf = readFileSync(path.join(root, 'assets', file));
  assert.equal(buf.readUInt32LE(0), 0x46546c67, `${file} is a GLB`);
  const len = buf.readUInt32LE(12);
  const json = JSON.parse(buf.subarray(20, 20 + len).toString('utf8'));
  let min = [Infinity, Infinity, Infinity];
  let max = [-Infinity, -Infinity, -Infinity];
  let tris = 0;
  for (const mesh of json.meshes) {
    for (const prim of mesh.primitives) {
      const acc = json.accessors[prim.attributes.POSITION];
      min = min.map((v, i) => Math.min(v, acc.min[i]));
      max = max.map((v, i) => Math.max(v, acc.max[i]));
      tris += json.accessors[prim.indices].count / 3;
    }
  }
  return { min, max, tris, materials: json.materials.map((m) => m.name) };
}

test('catalog ids are unique and every entry has the fields the home system needs', () => {
  const ids = new Set();
  for (const e of list) {
    assert.ok(!ids.has(e.id), `duplicate id ${e.id}`);
    ids.add(e.id);
    assert.ok(e.model && e.category, `${e.id} model/category`);
    assert.equal(e.name, undefined, `${e.id} keeps its name in data/economy/items.json only`);
    assert.equal(e.size.length, 3, `${e.id} size`);
    assert.ok(['floor', 'rug'].includes(e.place), `${e.id} place`);
    for (const slot of e.use?.slots || []) {
      assert.equal(slot.at.length, 3, `${e.id} slot at`);
      assert.equal(slot.approach.length, 2, `${e.id} slot approach`);
      assert.ok(['stand', 'sit', 'lie', 'curl'].includes(slot.pose), `${e.id} slot pose`);
    }
  }
});

test('every catalog model is registered and its file matches the catalog size', () => {
  for (const e of list) {
    const entry = manifest[e.model];
    assert.ok(entry, `manifest entry ${e.model}`);
    assert.equal(entry.type, 'model');
    assert.ok(entry.license, `${e.model} license`);
    const glb = readGlb(entry.file);
    const size = glb.max.map((v, i) => v - glb.min[i]);
    e.size.forEach((v, i) => assert.ok(Math.abs(v - size[i]) < 0.03, `${e.id} size[${i}] ${v} vs model ${size[i].toFixed(3)}`));
    assert.ok(Math.abs(glb.min[1]) < 0.001, `${e.id} sits on y=0`);
    assert.ok(Math.abs(glb.min[0] + glb.max[0]) < 0.08 && Math.abs(glb.min[2] + glb.max[2]) < 0.08, `${e.id} centred on its footprint`);
    assert.equal(entry.tris, glb.tris, `${e.model} tris in manifest`);
    assert.deepEqual(e.materials, glb.materials, `${e.id} materials match the model (used by colour styles)`);
    assert.ok(glb.tris <= 8000, `${e.id} within the 8k per-piece budget`);
  }
});

test('furniture and goods share one item catalog', () => {
  const goods = new Map(items.map((i) => [i.id, i]));
  for (const e of list) {
    const item = goods.get(e.id);
    assert.ok(item, `${e.id} has an entry in data/economy/items.json`);
    assert.equal(item.kind, 'furniture', `${e.id} kind`);
    assert.ok(item.name && item.desc && item.price > 0 && item.sell >= 0, `${e.id} name/desc/price/sell`);
  }
  const specs = new Set(list.map((e) => e.id));
  for (const item of items.filter((i) => i.kind === 'furniture')) {
    assert.ok(specs.has(item.id), `${item.id} has a placement spec in data/home/furniture.json`);
  }
});

test('every colour style recolours real model materials with valid colours', () => {
  const styles = JSON.parse(readFileSync(path.join(root, 'data/home/variants.json'), 'utf8')).variants;
  const all = new Set(list.flatMap((e) => e.materials));
  assert.equal(styles[0].id, 'default');
  for (const v of styles) {
    for (const [mat, hex] of Object.entries(v.swaps)) {
      assert.ok(all.has(mat), `${v.id}: ${mat} exists on some piece`);
      assert.match(hex, /^#[0-9a-f]{6}$/i, `${v.id}: ${hex}`);
    }
  }
});
