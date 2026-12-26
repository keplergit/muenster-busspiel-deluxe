/** Static build: copies exactly what the game needs at runtime. `node build.mjs [folder]`, default dist/. */
import fs from 'node:fs';
import path from 'node:path';

const dist = path.resolve(process.argv[2] || 'dist');
if (fs.existsSync(dist)) {
  // Never empty a folder that is not one of our own builds.
  const ours = path.basename(dist) === 'dist' || !fs.readdirSync(dist).length;
  if (!ours) throw new Error(`${dist} is not empty`);
  fs.rmSync(dist, { recursive: true, force: true });
}
fs.mkdirSync(dist, { recursive: true });

// The voice catalogue is only needed for recording and for the tests.
const NOT_NEEDED = [path.normalize('public/audio/voice/manifest.json')];
fs.copyFileSync('index.html', path.join(dist, 'index.html'));
for (const dir of ['src', 'public']) {
  fs.cpSync(dir, path.join(dist, dir), { recursive: true, filter: (from) => !NOT_NEEDED.includes(path.normalize(from)) });
}

// three.js travels with the game, so it does not depend on a CDN.
for (const file of ['build/three.module.min.js', 'LICENSE']) {
  const to = path.join(dist, 'vendor/three', file);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(path.join('node_modules/three', file), to);
}

console.log(`Static build ready in ${path.relative('.', dist) || dist}`);
