import fs from 'node:fs';
import path from 'node:path';

const dist = path.resolve('dist');
fs.rmSync(dist, { recursive: true, force: true });
fs.mkdirSync(dist, { recursive: true });

fs.copyFileSync('index.html', path.join(dist, 'index.html'));
fs.cpSync('src', path.join(dist, 'src'), { recursive: true });
fs.cpSync('public', path.join(dist, 'public'), { recursive: true });

// three.js travels with the game, so it does not depend on a CDN.
for (const file of [
  'build/three.module.min.js',
  'examples/jsm/loaders/GLTFLoader.js',
  'examples/jsm/utils/BufferGeometryUtils.js',
  'LICENSE'
]) {
  const to = path.join(dist, 'vendor/three', file);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(path.join('node_modules/three', file), to);
}

const models = path.join(dist, 'public/models');
fs.mkdirSync(models, { recursive: true });
fs.writeFileSync(path.join(models, 'index.json'), JSON.stringify(fs.readdirSync(models).filter((f) => f.endsWith('.glb'))));

console.log('Static build ready in dist/');
