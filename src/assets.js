/**
 * The painted pictures in public/assets. Nothing waits for them: `image(name)` starts loading and answers null
 * until the picture can be drawn, and every caller has a drawn version for that time (or if a picture is missing).
 */
import { WIMMEL } from './wimmelData.js';

const DIR = 'public/assets/';
const file = (name) => `${DIR}${name}.webp`;
const wimmel = Object.keys(WIMMEL).flatMap((n) => [`wimmel-${n}`, ...(WIMMEL[n].lit ? [`wimmel-${n}-lit`] : [])]);
/** The same houses under snow. Their windows are at the same places, so the lit panes of the summer pictures fit. */
const snowy = Object.keys(WIMMEL).map((n) => `snow-${n}`);

export const FILES = Object.fromEntries([
  'storybook-depot', 'storybook-skyline-day', 'storybook-skyline-night', 'storybook-sky3d',
  'tex-brick', 'tex-roof', 'tex-grass', 'tex-brick-n', 'tex-roof-n', 'tex-grass-n', ...wimmel,
  'snow-depot', 'snow-skyline-day', 'snow-skyline-night', 'snow-sky3d', ...snowy
].map((name) => [name, file(name)]));

/** What each view needs, most visible first. */
export const NEEDED = {
  storybook: {
    depot: ['storybook-depot'],
    '2d': ['storybook-skyline-day', 'storybook-skyline-night', ...wimmel],
    '3d': ['storybook-sky3d', 'tex-grass', 'tex-brick-n', 'tex-roof-n']
  },
  realistic: {
    depot: ['tex-brick-n'],
    '2d': ['tex-brick-n', 'tex-roof-n', 'tex-grass-n'],
    '3d': ['tex-grass', 'tex-brick-n', 'tex-roof-n']
  },
  snow: {
    depot: ['snow-depot'],
    '2d': ['snow-skyline-day', 'snow-skyline-night', ...snowy, ...wimmel.filter((n) => n.endsWith('-lit'))],
    '3d': ['snow-sky3d']
  }
};

const entries = new Map(); // name -> { state: 'loading' | 'ready' | 'failed', img, waiting: [] }
const RETRY_MS = 20000;

function load(name) {
  const entry = { state: 'loading', img: null, failedAt: 0, waiting: entries.get(name)?.waiting || [] };
  entries.set(name, entry);
  const img = new Image();
  img.decoding = 'async';
  img.src = new URL(`../${FILES[name]}`, import.meta.url).href;
  entry.settled = img.decode().then(() => {
    entry.img = img;
    entry.state = 'ready';
    entry.waiting.splice(0).forEach((fn) => fn(img));
  }, () => {
    entry.state = 'failed'; // offline: keep the drawn version and try again later
    entry.failedAt = Date.now();
  });
  return entry;
}

/** The picture, or null as long as it is not there. */
export function image(name) {
  if (!FILES[name] || typeof Image === 'undefined') return null;
  let entry = entries.get(name);
  if (!entry || (entry.state === 'failed' && Date.now() - entry.failedAt > RETRY_MS)) entry = load(name);
  return entry.state === 'ready' ? entry.img : null;
}

/** Calls fn(img) as soon as the picture can be used, at once if it already can. */
export function onReady(name, fn) {
  const img = image(name);
  if (img) fn(img);
  else entries.get(name)?.waiting.push(fn);
}

export const prefetch = (names) => names.forEach(image);

/** Resolves once everything that is visible in this view can be drawn (or failed to load), at the latest after `maxMs`. */
export function styleReady(style, mode, night, maxMs) {
  const other = night ? /-day$/ : /-(lit|night)$/;
  const names = (NEEDED[style][mode] || []).filter((n) => !other.test(n));
  if (names.map(image).every(Boolean)) return null;
  return Promise.race([Promise.all(names.map((n) => entries.get(n).settled)), new Promise((done) => { setTimeout(done, maxMs); })]);
}

/** Pictures for the view the child is in, afterwards those for the other views of the same style. */
export function prefetchStyle(style, mode) {
  const need = NEEDED[style];
  prefetch(need[mode] || []);
  const rest = Object.values(need).flat();
  (globalThis.requestIdleCallback || ((fn) => setTimeout(fn, 1500)))(() => prefetch(rest));
}

const tiles = new Map();
/**
 * A repeating texture for a canvas. `size` = length of one tile in the units of the canvas, `scale` = pixels per unit.
 * The tile is brought to its final size once, otherwise fine bricks would flicker.
 */
export function pattern(ctx, name, size, scale = 1, x = 0, y = 0) {
  const img = image(name);
  if (!img) return null;
  const px = Math.max(4, Math.min(img.naturalWidth, Math.round(size * scale)));
  const key = `${name}_${px}`;
  if (!tiles.has(key)) {
    if (tiles.size > 24) tiles.clear();
    let from = img;
    // Halve step by step: every pixel of the picture counts
    for (let w = img.naturalWidth / 2; w > px; w /= 2) from = resized(from, w);
    tiles.set(key, resized(from, px));
  }
  const p = ctx.createPattern(tiles.get(key), 'repeat');
  const k = size / px;
  p.setTransform(new DOMMatrix([k, 0, 0, k, x, y]));
  return p;
}

function resized(from, px) {
  const c = document.createElement('canvas');
  c.width = Math.round(px);
  c.height = Math.round(px);
  const g = c.getContext('2d');
  g.imageSmoothingQuality = 'high';
  g.drawImage(from, 0, 0, c.width, c.height);
  return c;
}
