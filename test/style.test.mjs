import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { LOOK_2D, LOOK_3D, STYLES, otherStyle, styleOf } from '../src/visualStyle.js';

const KEY = 'busspiel-ms-v2';
let copy = 0;
/** progress.js as it starts with this content of the storage. */
async function startWith(saved) {
  const store = new Map(saved === undefined ? [] : [[KEY, saved]]);
  globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  return { store, ...(await import(`../src/progress.js?copy=${++copy}`)) };
}
const shape = (o) => (Array.isArray(o) ? o.length : o && typeof o === 'object'
  ? Object.fromEntries(Object.keys(o).sort().map((k) => [k, shape(o[k])])) : 'value');

test('unknown styles become the storybook', () => {
  for (const wrong of [undefined, null, '', 'comic', 1, {}]) assert.equal(styleOf(wrong), 'storybook');
  for (const style of STYLES) {
    assert.equal(styleOf(style), style);
    assert.notEqual(otherStyle(style), style);
    assert.equal(otherStyle(otherStyle(style)), style);
  }
});

test('both styles describe exactly the same things', () => {
  for (const look of [LOOK_2D, LOOK_3D]) {
    assert.deepEqual(Object.keys(look), STYLES);
    assert.deepEqual(Object.keys(look.storybook).sort(), Object.keys(look.realistic).sort());
  }
  assert.deepEqual(shape(LOOK_2D.storybook.sky), shape(LOOK_2D.realistic.sky));
  // The times of day only name what differs from sky3d.js, so just the names have to be right.
  assert.deepEqual(Object.keys(LOOK_3D.storybook.moods).sort(), Object.keys(LOOK_3D.realistic.moods).sort());
  const sky = fs.readFileSync(new URL('../src/sky3d.js', import.meta.url), 'utf8');
  for (const style of STYLES) {
    for (const mood of Object.values(LOOK_3D[style].moods)) for (const key of Object.keys(mood)) assert.match(sky, new RegExp(`\\bm\\.${key}\\b`), key);
  }
  assert.deepEqual(shape(LOOK_3D.storybook.bus), shape(LOOK_3D.realistic.bus));
});

test('a new game starts as storybook, stars of an older version survive', async () => {
  assert.equal((await startWith()).progress.visualStyle, 'storybook');
  const old = await startWith(JSON.stringify({ stars: 12, busType: 'gelenk', lineId: '9' }));
  assert.equal(old.progress.visualStyle, 'storybook');
  assert.equal(old.progress.stars, 12);
  assert.equal(old.progress.busType, 'gelenk');
  assert.equal((await startWith('{damaged')).progress.visualStyle, 'storybook');
});

test('the chosen style is remembered', async () => {
  const { progress, save, store } = await startWith();
  save({ visualStyle: 'realistic' });
  assert.equal(progress.visualStyle, 'realistic');
  assert.equal((await startWith(store.get(KEY))).progress.visualStyle, 'realistic');
});

test('both buttons for the style have their picture', async () => {
  const icons = fs.readFileSync(new URL('../src/icons.js', import.meta.url), 'utf8');
  for (const style of STYLES) assert.match(icons, new RegExp(`\\b${style}\\b`));
});
