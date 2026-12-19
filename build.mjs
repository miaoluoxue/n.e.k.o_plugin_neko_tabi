// Fingerprint large files independently and keep the ES module graph under one versioned base.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(root, 'dist');
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex').slice(0, 16);
const files = ['styles.css', 'systems.manifest.json', 'ui-preview.html', 'ref-world.html'];
for (const dir of ['src', 'data', 'locales', 'assets', 'vendor']) {
  for (const name of fs.readdirSync(path.join(root, dir), { recursive: true })) {
    const file = `${dir}/${name.split(path.sep).join('/')}`;
    if (file !== 'data/world/terrain.bin' && fs.statSync(path.join(root, file)).isFile()) files.push(file);
  }
}

function emit(name, bytes) {
  const target = path.join(out, name);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, bytes);
}

fs.rmSync(out, { recursive: true, force: true });
const media = new Map();
for (const file of files) {
  if (!/\.(glb|png|webp|ogg|i16)$/.test(file)) continue;
  const bytes = fs.readFileSync(path.join(root, file));
  const ext = path.posix.extname(file);
  const url = `media/${file.slice(0, -ext.length)}.${digest(bytes)}${ext}`;
  media.set(file, url);
  emit(url, bytes);
}

function rewrite(file, text) {
  if (file.endsWith('/manifest.json')) {
    const dir = path.posix.dirname(file);
    const entries = JSON.parse(text);
    for (const entry of Object.values(entries)) {
      const url = media.get(path.posix.join(dir, entry.file));
      if (url) entry.file = path.posix.relative(`app/${dir}`, url);
    }
    return JSON.stringify(entries);
  }
  if (file.endsWith('.html')) text = text.replaceAll('href="./index.html"', 'href="../"');
  const base = file.endsWith('.css') ? path.posix.dirname(`app/${file}`) : 'app';
  return text.replace(/(["'`])(?:\.\/)?((?:assets|data)\/[\w./-]+\.(?:glb|png|webp|ogg|i16))\1/g,
    (_, quote, name) => {
      if (!media.has(name)) throw new Error(`${file}: missing ${name}`);
      return quote + path.posix.relative(base, media.get(name)) + quote;
    });
}

const version = createHash('sha256');
for (const file of files.sort()) {
  if (media.has(file)) continue;
  let bytes = fs.readFileSync(path.join(root, file));
  if (/\.(js|css|html)$|\/manifest\.json$/.test(file)) bytes = Buffer.from(rewrite(file, bytes.toString()));
  version.update(file).update('\0').update(digest(bytes));
  emit(`app/${file}`, bytes);
}
const app = `app-${version.digest('hex').slice(0, 16)}`;
fs.renameSync(path.join(out, 'app'), path.join(out, app));
const index = rewrite('index.html', fs.readFileSync(path.join(root, 'index.html'), 'utf8'));
emit('index.html', index.replace('<head>', `<head>\n  <base href="./${app}/">`));
console.log(`built -> dist/${app}/, ${media.size} fingerprinted files`);
