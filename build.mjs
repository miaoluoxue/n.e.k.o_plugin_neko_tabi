// Static build: copy the runnable module tree into dist.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(root, 'dist');

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
for (const item of ['index.html', 'ui-preview.html', 'ref-world.html', 'styles.css', 'systems.manifest.json']) {
  fs.copyFileSync(path.join(root, item), path.join(out, item));
}
for (const item of ['src', 'data', 'locales', 'assets', 'vendor']) {
  fs.cpSync(path.join(root, item), path.join(out, item), {
    recursive: true,
    filter: source => source !== path.join(root, 'data', 'world', 'terrain.bin'),
  });
}
console.log('built -> dist/');
