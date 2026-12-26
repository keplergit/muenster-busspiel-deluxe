import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { FILES } from '../src/assets.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const build = (folder) => execFileSync(process.execPath, ['build.mjs', folder], { cwd: root, stdio: 'pipe' });

test('the build contains everything the game needs and nothing else', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'busspiel-build-'));
  try {
    build(tmp);
    assert.deepEqual(fs.readdirSync(tmp).sort(), ['index.html', 'public', 'src', 'vendor']);
    const all = fs.readdirSync(tmp, { recursive: true }).map((f) => f.replaceAll('\\', '/'));
    for (const f of all) assert.doesNotMatch(f, /\.(glb|py|blend|md|mjs)$|models|index\.json|voice\/manifest\.json|(^|\/)(art|blender|scripts|test)(\/|$)/, f);

    const has = (f, from) => assert.ok(fs.existsSync(path.join(tmp, f)), `${f}, used by ${from}`);
    const html = fs.readFileSync(path.join(tmp, 'index.html'), 'utf8');
    const links = [...html.matchAll(/(?:src|href)="([^"#:]+)"|"three":\s*"([^"]+)"/g)].map((m) => m[1] || m[2]);
    assert.ok(links.length >= 4);
    for (const l of links) has(l.replace(/^\.?\//, ''), 'index.html');
    for (const f of Object.values(FILES)) has(f, 'assets.js');
    for (const icon of JSON.parse(fs.readFileSync(path.join(tmp, 'public/manifest.json'), 'utf8')).icons) {
      has(path.posix.join('public', icon.src).replace('public/public', 'public').replace('public//public', 'public'), 'manifest.json');
    }
    for (const f of all.filter((x) => /^src\/.*\.js$/.test(x))) {
      for (const [, to] of fs.readFileSync(path.join(tmp, f), 'utf8').matchAll(/(?:from|import\()\s*'(\.[^']+)'/g)) has(path.posix.join('src', to), f);
    }
    const clips = Object.keys(JSON.parse(fs.readFileSync(path.join(root, 'public/audio/voice/manifest.json'), 'utf8')).clips);
    for (const id of clips) has(`public/audio/voice/${id}.mp3`, 'voice');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('the build never empties a folder that belongs to somebody else', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'busspiel-other-'));
  try {
    fs.writeFileSync(path.join(tmp, 'photo.txt'), 'important');
    assert.throws(() => build(tmp));
    assert.equal(fs.readFileSync(path.join(tmp, 'photo.txt'), 'utf8'), 'important');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('all files may be shown on every screen direction', () => {
  assert.equal(JSON.parse(fs.readFileSync(path.join(root, 'public/manifest.json'), 'utf8')).orientation, 'any');
});
