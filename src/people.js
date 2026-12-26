import { hash32 } from './rng.js';

/** Everybody who can ride along. Shared by the 2D and the 3D view. */
export const PEOPLE = [
  { id: 'mia', size: 0.68, skin: '#f5cda7', hair: '#8a4b1f', style: 'zopf', top: '#ec4899', legs: '#4338ca', item: 'balloon' },
  { id: 'opa', size: 0.97, skin: '#f0c6a0', hair: '#e5e7eb', style: 'hat', top: '#4d7c5a', legs: '#57534e', item: 'cane' },
  { id: 'yusuf', size: 1.02, skin: '#c98d5e', hair: '#1c1917', style: 'short', top: '#f59e0b', legs: '#1f2937', item: 'backpack' },
  { id: 'lena', size: 0.98, skin: '#f7d3b0', hair: '#e0a83c', style: 'long', top: '#2563eb', legs: '#334155', item: 'bag' },
  { id: 'ben', size: 0.72, skin: '#f4c9a3', hair: '#3b2414', style: 'cap', top: '#16a34a', legs: '#1d4ed8', item: 'teddy' },
  { id: 'oma', size: 0.92, skin: '#f3cdaa', hair: '#d6d3d1', style: 'bun', top: '#a855f7', legs: '#6b7280', item: 'bag' },
  { id: 'amara', size: 0.99, skin: '#8d5a3a', hair: '#1c1310', style: 'curly', top: '#e11d48', legs: '#1e293b', item: 'backpack' },
  { id: 'tom', size: 1.05, skin: '#efc39c', hair: '#6b3f1d', style: 'short', top: '#0e7490', legs: '#292524', item: 'none' },
  { id: 'linh', size: 0.7, skin: '#eec39a', hair: '#17130f', style: 'long', top: '#facc15', legs: '#be185d', item: 'backpack' },
  { id: 'karl', size: 1.0, skin: '#f2c8a2', hair: '#a8552a', style: 'beanie', top: '#dc2626', legs: '#3f3f46', item: 'none' }
];

/** Bobble hats and scarves: [hat, brim and bobble, scarf] */
const KNIT = [['#e2452f', '#ffffff', '#ffffff'], ['#1f6fc4', '#ffd200', '#ffd200'], ['#2f9a55', '#fff1c9', '#e2452f'], ['#8b46d1', '#ffc3dd', '#ff7fb0'], ['#ff8a1e', '#ffffff', '#1f8f8a'], ['#17908c', '#ffe07a', '#ff8a1e']];
const FLAT = { cap: 'short', hat: 'short', bun: 'short', beanie: 'short' }; // hairstyles that fit under a hat
const dressed = new Map();
/** The same person, wrapped up warm in the snow world. The driver keeps the cap. */
export function dressFor(p, winter) {
  if (!winter) return p;
  if (!dressed.has(p.id)) {
    const [hat, brim, scarf] = KNIT[Math.max(0, PEOPLE.indexOf(p)) % KNIT.length];
    dressed.set(p.id, p.style === 'drivercap' ? { ...p, scarf: '#e2452f' } : { ...p, style: FLAT[p.style] || p.style, knit: [hat, brim], scarf });
  }
  return dressed.get(p.id);
}

export const DRIVER = { id: 'driver', size: 1.02, skin: '#f0c6a0', hair: '#5b3a1e', style: 'drivercap', top: '#005ca9', legs: '#1e293b', item: 'none' };

/** Who crosses the zebra? The duck family is the star of the show. */
export const WALKER_GROUPS = [
  { kind: 'ducks', clip: 'red_ducks', text: 'Rot! Die Entenfamilie watschelt über die Straße.' },
  { kind: 'people', ids: ['oma', 'ben'], clip: 'red_oma', text: 'Rot! Die Oma geht mit ihrem Enkel rüber.' },
  { kind: 'people', ids: ['lena', 'mia', 'linh'], clip: 'red_kids', text: 'Rot! Die Kinder gehen über die Straße.' }
];

export const personById = (id) => PEOPLE.find((p) => p.id === id) || PEOPLE[0];

/** Always the same 1-3 people for the same stop on the same trip. */
export function waitingPeopleFor(routeId, stopName, tripNo) {
  const h = hash32(routeId, stopName, tripNo);
  const count = 1 + (h % 3);
  const list = [];
  for (let i = 0; list.length < count; i++) {
    const p = PEOPLE[(h + i * 7) % PEOPLE.length];
    if (!list.includes(p)) list.push(p);
    else if (i > PEOPLE.length * 2) break;
  }
  return list;
}
