/** Stars, unlocked paint jobs, wheels and parent settings, remembered on the tablet. */
import { LIVERIES } from './liveries.js';

const KEY = 'busspiel-ms-v2';
const DEFAULTS = {
  stars: 0,
  busType: 'ebus',
  lineId: '16',
  livery: 'ms',
  tyre: 'road',
  rim: 'steel',
  trackMode: 'straight',
  view: '3d',
  visualStyle: 'storybook',
  assist: true,
  sound: true,
  voice: true,
  slow: false
};

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    return { ...DEFAULTS, ...(saved && typeof saved === 'object' ? saved : {}) };
  } catch {
    return { ...DEFAULTS }; // private mode or damaged entry: simply start fresh
  }
}

export const progress = load();

export function save(changes = {}) {
  Object.assign(progress, changes);
  try {
    localStorage.setItem(KEY, JSON.stringify(progress));
  } catch {
    // Storage not available: the game still works, it just forgets the stars.
  }
}

export const isUnlocked = (livery) => progress.stars >= livery.stars;

/** Adds one star and returns the paint job it unlocked, if any. */
export function addStar() {
  save({ stars: progress.stars + 1 });
  return LIVERIES.find((l) => l.stars === progress.stars) || null;
}
