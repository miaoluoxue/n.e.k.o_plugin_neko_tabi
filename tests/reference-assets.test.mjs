import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const N = 2560;

test('reference terrain cache is a 2560² half-float RGBA field', () => {
  const gz = readFileSync(path.join(root, 'assets/_terrain_cache/neko.gz'));
  assert.equal(gz[0], 0x1f);
  assert.equal(gz[1], 0x8b);
  const raw = gunzipSync(gz);
  assert.equal(raw.byteLength, N * N * 8);
});

test('reference bundle exports the world layer systems', () => {
  const core = readFileSync(path.join(root, 'vendor/majo-world/core.js'), 'utf8');
  for (const name of ['skySystem', 'terrainSystem', 'floraSystem', 'landformsSystem', 'lifeSystem', 'structuresSystem', 'world']) {
    assert.match(core, new RegExp(`\\b${name}\\b`));
  }
  assert.match(core, /assets\/_terrain_cache\//);
  assert.match(core, /createWater|trialLakeActive/);
  assert.match(core, /RIVERS|eastbrook|westbrook/);
});

test('reference world sculpts and surface textures are vendored', () => {
  const manifestPath = path.join(root, 'assets/majo/manifest.json');
  assert.ok(existsSync(manifestPath), 'assets/majo/manifest.json');
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  const ids = Object.keys(manifest);
  assert.ok(ids.length >= 40, `entries ${ids.length}`);
  for (const id of ['sculpt_rock_field', 'sculpt_stone_lantern', 'sculpt_great_lantern', 'sculpt_mill_lake', 'surface_shrine_flagstone', 'bld_boat_rowing']) {
    assert.ok(ids.includes(id), id);
  }
  for (const [id, entry] of Object.entries(manifest)) {
    assert.ok(!id.startsWith('char_'), `character asset excluded: ${id}`);
    assert.notEqual(entry.type, 'audio', `audio excluded: ${id}`);
    const file = path.join(root, 'assets/majo', entry.file);
    assert.ok(existsSync(file), `${id} -> ${entry.file}`);
    if (entry.type === 'model') {
      const head = readFileSync(file).subarray(0, 4).toString('utf8');
      assert.equal(head, 'glTF', `${id} is a GLB`);
    }
  }
});

test('reference nature models are vendored for flora sizing', () => {
  const manifest = JSON.parse(readFileSync(path.join(root, 'assets/majo/manifest.json'), 'utf8'));
  const nature = Object.entries(manifest).filter(([, entry]) => String(entry.file || '').startsWith('models/nature/'));
  assert.ok(nature.length >= 80, `nature entries ${nature.length}`);
  for (const id of ['plant_flower_1', 'plant_flower_2', 'plant_flower_4', 'plant_bush_1', 'plant_fern_1', 'tree_broadleaf_1', 'rock_boulder_2']) {
    const entry = manifest[id];
    assert.ok(entry, id);
    assert.ok(Array.isArray(entry.size) && entry.size.every((v) => v > 0), `${id} size`);
    assert.ok(existsSync(path.join(root, 'assets/majo', entry.file)), `${id} -> ${entry.file}`);
  }
  assert.equal(manifest.plant_flower_1.license, 'CC-BY 3.0');
  assert.ok(manifest.plant_flower_1.size[1] < 1, 'flower bbox stays small');
});

test('catgirl cabin shell is vendored and registered', () => {
  const manifest = JSON.parse(readFileSync(path.join(root, 'assets/manifest.json'), 'utf8'));
  const entry = manifest.cabin_shell;
  assert.ok(entry, 'cabin_shell manifest entry');
  const file = path.join(root, 'assets', entry.file);
  assert.ok(existsSync(file), file);
  assert.equal(readFileSync(file).subarray(0, 4).toString('utf8'), 'glTF');
});

test('reference post-processing addons are vendored', () => {
  for (const rel of [
    'vendor/three/addons/postprocessing/EffectComposer.js',
    'vendor/three/addons/postprocessing/UnrealBloomPass.js',
    'vendor/three/addons/postprocessing/GTAOPass.js',
    'vendor/three/addons/postprocessing/SMAAPass.js',
    'vendor/three/addons/postprocessing/FXAAPass.js',
    'vendor/three/addons/shaders/GTAOShader.js',
    'vendor/three/addons/math/SimplexNoise.js',
    'vendor/three/addons/geometries/RoundedBoxGeometry.js',
  ]) {
    assert.ok(existsSync(path.join(root, rel)), rel);
  }
});

test('reference bundle text comes from game locales instead of raw keys', async () => {
  const { referenceStrings } = await import('../src/render/reference-world.js');
  const core = readFileSync(path.join(root, 'vendor/majo-world/core.js'), 'utf8');
  assert.match(core, /export \{[^}]*\bsetStrings\b[^}]*\buseLocale\b/);
  const used = new Set([...core.matchAll(/\bt\("((?:world\.sign|core)\.[\w.]+)"\)/g)].map((m) => m[1]));
  for (const k of ['fontTitle', 'fontBody', 'fontSign', 'fontDisplay']) used.add(`core.meta.${k}`);
  for (const k of ['showers', 'overcast', 'cloudy', 'clear']) used.add(`world.weather.${k}`);
  for (const lang of ['zh-CN', 'en']) {
    const dict = JSON.parse(readFileSync(path.join(root, `locales/${lang}.json`), 'utf8'));
    const missing = [];
    const strings = referenceStrings((key) => { if (!(key in dict)) missing.push(key); return dict[key] ?? key; });
    assert.deepEqual(missing, [], `${lang} has every key the reference layer asks for`);
    for (const key of used) assert.ok(strings[key] && strings[key] !== key, `${lang}: ${key} is supplied`);
    for (const step of ['assets', 'sky', 'terrain', 'flora', 'landforms', 'life', 'structures']) assert.ok(dict[`boot.ref.${step}`], `${lang}: boot.ref.${step}`);
  }
  const adapter = readFileSync(path.join(root, 'src/render/reference-world.js'), 'utf8');
  assert.doesNotMatch(adapter.replace(/\/\/.*$/gm, ''), /tell\('[^']*[一-鿿]/, 'boot status text is localized');
});
