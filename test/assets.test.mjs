import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { FILES, NEEDED, image, onReady, pattern, prefetchStyle } from '../src/assets.js';
import { STYLES } from '../src/visualStyle.js';
import { WIMMEL } from '../src/wimmelData.js';

const root = new URL('../', import.meta.url);

/** Width and height of a WebP file, read from its header. */
function webpSize(buf) {
  assert.equal(buf.toString('latin1', 0, 4) + buf.toString('latin1', 8, 12), 'RIFFWEBP');
  const kind = buf.toString('latin1', 12, 16);
  if (kind === 'VP8X') return [buf.readUIntLE(24, 3) + 1, buf.readUIntLE(27, 3) + 1];
  if (kind === 'VP8 ') return [buf.readUInt16LE(26) & 0x3fff, buf.readUInt16LE(28) & 0x3fff];
  const bits = buf.readUInt32LE(21);
  return [(bits & 0x3fff) + 1, ((bits >> 14) & 0x3fff) + 1];
}

test('every picture the game asks for exists, and none lies around unused', () => {
  for (const file of Object.values(FILES)) assert.ok(fs.statSync(new URL(file, root)).size > 1000, file);
  const listed = Object.values(FILES).map((f) => f.split('/').pop()).sort();
  assert.deepEqual(fs.readdirSync(new URL('public/assets/', root)).sort(), listed);
});

test('every view of every style only needs known pictures', () => {
  assert.deepEqual(Object.keys(NEEDED), STYLES);
  for (const style of STYLES) {
    for (const mode of ['depot', '2d', '3d']) {
      assert.ok(NEEDED[style][mode].length, `${style} ${mode}`);
      for (const name of NEEDED[style][mode]) assert.ok(FILES[name], `${style} ${mode} ${name}`);
    }
  }
});

test('painted houses: size, ground line and night picture fit to the files', () => {
  for (const [name, { w, h, ground, lit }] of Object.entries(WIMMEL)) {
    assert.deepEqual(webpSize(fs.readFileSync(new URL(FILES[`wimmel-${name}`], root))), [w, h], name);
    assert.ok(ground > 0.7 && ground < 1, `${name} stands on the ground`);
    assert.equal(Boolean(FILES[`wimmel-${name}-lit`]), lit);
    if (lit) {
      const [lw, lh] = webpSize(fs.readFileSync(new URL(FILES[`wimmel-${name}-lit`], root)));
      assert.ok(Math.abs(lw / lh - w / h) < 0.01, `${name} at night has the same shape`);
    }
  }
});

test('every painting of the snow world has the size of its summer picture', () => {
  const size = (name) => webpSize(fs.readFileSync(new URL(FILES[name], root)));
  const snow = Object.keys(FILES).filter((name) => name.startsWith('snow-'));
  assert.ok(snow.length >= 12);
  for (const name of Object.keys(WIMMEL)) assert.deepEqual(size(`snow-${name}`), size(`wimmel-${name}`), name);
});

test('all pictures together stay small enough for mobile data', () => {
  const bytes = Object.values(FILES).reduce((n, f) => n + fs.statSync(new URL(f, root)).size, 0);
  assert.ok(bytes < 3.5e6, `${bytes} bytes`);
});

test('a missing picture gives null and nothing breaks', async () => {
  assert.equal(image('no-such-picture'), null);
  assert.equal(image('tex-brick'), null, 'outside of a browser');
  let made = 0;
  globalThis.Image = class {
    constructor() { made++; }
    decode() { return Promise.reject(new Error('offline')); }
  };
  try {
    assert.equal(image('tex-brick'), null);
    onReady('tex-brick', () => assert.fail('is not ready'));
    await new Promise((resolve) => { setTimeout(resolve, 5); });
    for (let i = 0; i < 50; i++) assert.equal(image('tex-brick'), null);
    assert.equal(made, 1, 'does not ask the network again in every frame');
    assert.equal(pattern({}, 'tex-brick', 64), null);
    for (const style of STYLES) prefetchStyle(style, '2d');
  } finally {
    delete globalThis.Image;
  }
});

test('a picture arrives once and is handed to everybody who waits', async () => {
  globalThis.Image = class { decode() { return Promise.resolve(); } };
  try {
    const got = [];
    onReady('tex-roof', (img) => got.push(img));
    onReady('tex-roof', (img) => got.push(img));
    await new Promise((resolve) => { setTimeout(resolve, 5); });
    assert.equal(got.length, 2);
    assert.equal(got[0], image('tex-roof'));
  } finally {
    delete globalThis.Image;
  }
});
