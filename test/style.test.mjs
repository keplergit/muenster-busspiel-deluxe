import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { LOOK_2D, LOOK_3D, STYLES, nextStyle, styleOf } from '../src/visualStyle.js';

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
  }
});

test('the button leads through all worlds and back to the first one', () => {
  const seen = [STYLES[0]];
  while (seen.length < STYLES.length) seen.push(nextStyle(seen.at(-1)));
  assert.deepEqual([...seen].sort(), [...STYLES].sort());
  assert.equal(nextStyle(seen.at(-1)), STYLES[0]);
});

test('all styles describe exactly the same things', () => {
  for (const look of [LOOK_2D, LOOK_3D]) assert.deepEqual(Object.keys(look), STYLES);
  for (const style of STYLES) {
    assert.deepEqual(Object.keys(LOOK_2D[style]).sort(), Object.keys(LOOK_2D.storybook).sort(), style);
    assert.deepEqual(Object.keys(LOOK_3D[style]).sort(), Object.keys(LOOK_3D.storybook).sort(), style);
    assert.deepEqual(shape(LOOK_2D[style].sky), shape(LOOK_2D.storybook.sky), style);
    // The times of day only name what differs from sky3d.js, so just the names have to be right.
    assert.deepEqual(Object.keys(LOOK_3D[style].moods).sort(), Object.keys(LOOK_3D.storybook.moods).sort(), style);
    assert.deepEqual(shape(LOOK_3D[style].bus), shape(LOOK_3D.storybook.bus), style);
  }
  const sky = fs.readFileSync(new URL('../src/sky3d.js', import.meta.url), 'utf8');
  for (const style of STYLES) {
    for (const mood of Object.values(LOOK_3D[style].moods)) for (const key of Object.keys(mood)) assert.match(sky, new RegExp(`\\bm\\.${key}\\b`), key);
  }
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

test('every style has its picture and its button in the depot', async () => {
  const icons = fs.readFileSync(new URL('../src/icons.js', import.meta.url), 'utf8');
  const page = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  for (const style of STYLES) {
    assert.match(icons, new RegExp(`\\b${style}\\b`));
    assert.ok(page.includes(`data-style="${style}"`), style);
  }
});
