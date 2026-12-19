// Check cache keys across successive builds without touching the working dist.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

test('build fingerprints modules together and changes only edited media URLs', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'neko-build-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.copyFileSync(new URL('../build.mjs', import.meta.url), path.join(root, 'build.mjs'));
  function write(file, text) {
    const target = path.join(root, file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, text);
  }
  write('index.html', '<head><script type="module" src="./src/app/main.js"></script></head>');
  write('src/app/main.js', `import './other.js'; const model = 'assets/majo/boat.glb';`);
  write('src/app/other.js', 'export const value = 1;');
  write('styles.css', `body { background: url('./assets/bg.png'); }`);
  write('assets/bg.png', 'image');
  write('assets/majo/boat.glb', 'boat');
  write('assets/manifest.json', JSON.stringify({ boat: { file: 'majo/boat.glb' } }));
  write('assets/majo/manifest.json', JSON.stringify({ boat: { file: 'boat.glb' } }));
  for (const file of ['ref-world.html', 'ui-preview.html', 'systems.manifest.json',
    'locales/en.json', 'data/world/terrain.bin', 'vendor/lib.js']) write(file, '[]');

  function build() {
    execFileSync(process.execPath, ['build.mjs'], { cwd: root });
    const out = path.join(root, 'dist');
    const read = (name) => fs.readFileSync(path.join(out, name), 'utf8');
    const app = read('index.html').match(/<base href="\.\/(app-[a-f0-9]{16})\/">/)?.[1];
    assert.ok(app);
    const main = read(`${app}/src/app/main.js`);
    const model = path.join(app, main.match(/'([^']+\.glb)'/)[1]);
    const image = path.join(app, read(`${app}/styles.css`).match(/'([^']+\.png)'/)[1]);
    for (const dir of ['assets', 'assets/majo']) {
      const entry = JSON.parse(read(`${app}/${dir}/manifest.json`)).boat;
      assert.equal(path.join(app, dir, entry.file), model);
    }
    assert.match(model, /boat\.[a-f0-9]{16}\.glb$/);
    assert.equal(read(model), fs.readFileSync(path.join(root, 'assets/majo/boat.glb'), 'utf8'));
    assert.equal(read(image), 'image');
    assert.ok(!fs.existsSync(path.join(out, app, 'data/world/terrain.bin')));
    return { app, model, image };
  }
  const first = build();
  assert.deepEqual(build(), first);
  write('src/app/other.js', 'export const value = 2;');
  const next = build();
  assert.notEqual(first.app, next.app);
  assert.equal(first.model, next.model);
  write('assets/majo/boat.glb', 'ship');
  const last = build();
  assert.notEqual(last.app, next.app);
  assert.notEqual(last.model, next.model);
  assert.equal(last.image, first.image);
});
