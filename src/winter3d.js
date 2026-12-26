/** What only stands beside the road in the snow world. Same frames as the houses: +z points to the street. */
import * as THREE from 'three';
import { rgb } from './geo3d.js';
import { sampleTrack } from './track.js';
import { HOUSES } from './buildings3d.js';
import { clamp, hash32 } from './rng.js';

const SNOW = '#f7faff';
const CURB = 0.14;
const LIGHTS = ['#ff4a3d', '#ffc62e', '#3f9dff', '#4fd06a', '#ff8bd0'];
/** Half of the little lamps grows brighter while the other half dims. */
const spark = (i) => (i % 2 ? 'sparkA' : 'sparkB');

/** Open surface through a grid of points [x, y, z], rows along the length; the normals follow the shape. */
function sheet(k, bucket, rows, color) {
  const b = k._b(bucket);
  const first = b.count;
  const c = rgb(color);
  const w = rows[0].length;
  rows.forEach((row, j) => row.forEach((p, i) => {
    const [l, r] = [row[Math.max(0, i - 1)], row[Math.min(w - 1, i + 1)]];
    const [d, u] = [rows[Math.max(0, j - 1)][i], rows[Math.min(rows.length - 1, j + 1)][i]];
    const [ax, ay, az] = [r[0] - l[0], r[1] - l[1], r[2] - l[2]];
    const [bx, by, bz] = [u[0] - d[0], u[1] - d[1], u[2] - d[2]];
    const n = [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx];
    const s = (n[1] < 0 ? -1 : 1) / (Math.hypot(...n) || 1);
    k.vert(b, ...p, n[0] * s, n[1] * s, n[2] * s, c);
  }));
  for (let j = 0; j + 1 < rows.length; j++) {
    for (let i = 0; i + 1 < w; i++) {
      const q = first + j * w + i;
      // Whichever way the grid runs: the outside is the side the sky is on
      const [p, r, t] = [rows[j][i], rows[j][i + 1], rows[j + 1][i]];
      const up = (r[2] - p[2]) * (t[0] - p[0]) - (r[0] - p[0]) * (t[2] - p[2]) > 0;
      if (up) b.i.push(q, q + 1, q + w + 1, q, q + w + 1, q + w);
      else b.i.push(q, q + w + 1, q + 1, q, q + w, q + w + 1);
    }
  }
}

/** Thick soft layer of snow on something flat; (x, z) = centre. */
export function pillow(k, bucket, x, y, z, w, d, h, seed = 1) {
  const [nx, nz] = [6, Math.max(6, Math.round(d * 3))];
  sheet(k, bucket, Array.from({ length: nz + 1 }, (_, j) => Array.from({ length: nx + 1 }, (_u, i) => {
    const [u, v] = [(i / nx) * 2 - 1, (j / nz) * 2 - 1];
    const bump = 1 + 0.16 * Math.sin(v * d * 1.9 + seed) + 0.08 * Math.sin(u * 3 + seed * 2);
    return [x + (u * w) / 2, y + h * Math.sqrt(Math.max(0, (1 - u ** 4) * (1 - v ** 8))) * bump, z + (v * d) / 2];
  })), SNOW);
}

export function star(k, bucket, x, y, z, r, color = '#ffd866') {
  const at = (i) => [x + Math.sin((i * Math.PI) / 5) * (i % 2 ? r * 0.45 : r), y + Math.cos((i * Math.PI) / 5) * (i % 2 ? r * 0.45 : r)];
  for (let i = 0; i < 10; i++) {
    const [p, q] = [at(i), at(i + 1)];
    k.tri(bucket, [x, y, z + 0.05], [...q, z], [...p, z], color);
    k.tri(bucket, [x, y, z - 0.05], [...p, z], [...q, z], color);
  }
}

function snowman(k, rnd) {
  const s = 0.9 + rnd() * 0.25;
  const hat = ['#2b333d', '#7d3b8c', '#1f5f8f'][(rnd() * 3) | 0];
  const scarf = ['#e2452f', '#2f9a55', '#ff8a1e', '#1f6fc4'][(rnd() * 4) | 0];
  k.at(0, 0, 0, new THREE.Matrix4().makeScale(s, s, s), () => {
    k.ball('matte', 0, 0.4, 0, 0.52, SNOW, { seg: 12, sy: 0.92 });
    k.ball('matte', 0, 1.02, 0, 0.38, SNOW, { seg: 12 });
    k.ball('matte', 0, 1.5, 0, 0.27, SNOW, { seg: 12 });
    k.cyl('matte', 0, 1.25, 0, 0.27, 0.24, 0.1, scarf, 12);
    k.box('matte', 0.13, 0.95, 0.35, 0.13, 0.36, 0.05, scarf, { bottom: true });
    for (const q of [-1, 1]) {
      k.ball('matte', q * 0.095, 1.57, 0.235, 0.035, '#1b2027', { seg: 6 });
      k.bar('matte', [q * 0.33, 1.1, 0], [q * 0.86, 1.5, 0.08], 0.04, '#6d4a30');
      k.bar('matte', [q * 0.7, 1.37, 0.05], [q * 0.76, 1.6, 0.1], 0.03, '#6d4a30');
    }
    for (let i = -2; i <= 2; i++) k.ball('matte', i * 0.05, 1.415 + i * i * 0.011, 0.24, 0.02, '#1b2027', { seg: 5 });
    for (const y of [0.88, 1.08]) k.ball('matte', 0, y, 0.37, 0.035, '#1b2027', { seg: 6 });
    k.at(0, 1.5, 0.24, new THREE.Matrix4().makeRotationX(Math.PI / 2 - 0.1), () => k.cyl('matte', 0, 0, 0, 0.045, 0.004, 0.3, '#ff8a1e', 7));
    k.cyl('matte', 0, 1.7, 0, 0.3, 0.3, 0.035, hat, 14);
    k.cyl('matte', 0, 1.73, 0, 0.2, 0.19, 0.3, hat, 14);
    k.cyl('matte', 0, 1.735, 0, 0.206, 0.204, 0.07, scarf, 14, false);
  });
}

function fir(k, rnd) {
  const s = 0.95 + rnd() * 0.3;
  k.at(0, 0, 0, new THREE.Matrix4().makeScale(s, s, s), () => {
    k.cyl('matte', 0, 0, 0, 0.13, 0.11, 0.5, '#6d4a30', 7, false);
    const tiers = [[0.38, 1.22, 1.25, 9], [1.1, 0.98, 1.15, 7], [1.8, 0.72, 1.05, 5], [2.45, 0.46, 0.95, 4]];
    let i = 0;
    for (const [y, r, h, n] of tiers) {
      k.cyl('fir', 0, y, 0, r, 0.04, h, '#2c6b45', 11, false);
      k.cyl('fir', 0, y - 0.1, 0, r * 0.62, r, 0.1, '#24573a', 11, false);
      for (let q = 0; q < n; q++) {
        const a = (q / n) * Math.PI * 2 + y;
        k.ball(spark(i), Math.sin(a) * r * 0.97, y + 0.07, Math.cos(a) * r * 0.97, 0.075, LIGHTS[i++ % LIGHTS.length], { seg: 5 });
      }
    }
    star(k, 'sparkA', 0, 3.52, 0, 0.3);
    k.quad('pool', [-2.6, -0.6, 1.3], [2.6, -0.6, 1.3], [2.6, 4.4, 1.3], [-2.6, 4.4, 1.3], [0.5, 0.36, 0.2]);
  });
  k.quad('pool', [-3.2, 0.06, 3.2], [3.2, 0.06, 3.2], [3.2, 0.06, -3.2], [-3.2, 0.06, -3.2], [0.55, 0.4, 0.22]);
}

function sledge(k, rnd) {
  const wood = '#c48a4a';
  k.at(0, 0, 0, rnd() * 2 - 1, () => {
    for (const x of [-0.24, 0.24]) {
      k.bar('matte', [x, 0.06, 0.62], [x, 0.06, -0.5], 0.05, '#d9412c');
      k.bar('matte', [x, 0.06, -0.48], [x, 0.4, -0.78], 0.05, '#d9412c');
      for (const z of [-0.3, 0.4]) k.bar('matte', [x, 0.06, z], [x, 0.36, z], 0.045, wood);
    }
    for (const x of [-0.22, -0.075, 0.075, 0.22]) k.box('matte', x, 0.36, 0.05, 0.1, 0.035, 1.25, wood, { bottom: true });
    k.bar('matte', [-0.24, 0.4, -0.78], [0.24, 0.4, -0.78], 0.045, wood);
  });
  // Snowballs, ready for the next fight
  for (let i = 0; i < 4; i++) k.ball('matte', 0.9 + (i % 3) * 0.22, i === 3 ? 0.29 : 0.11, 0.1 + (i % 2) * 0.12, 0.12, SNOW, { seg: 7 });
}

/** Coloured lamps on a wire along the front of a house. */
function lightChain(k, w) {
  const n = Math.round(w / 0.62);
  const at = (i) => [((i / n) - 0.5) * (w - 0.5), 2.98 - 0.16 * Math.sin((((i / n) * 4) % 1) * Math.PI), 0.2];
  for (let i = 0; i < n; i++) k.bar('matte', at(i), at(i + 1), 0.02, '#2b333d');
  for (let i = 0; i <= n; i++) {
    const [x, y, z] = at(i);
    k.ball(spark(i), x, y - 0.06, z, 0.075, LIGHTS[i % LIGHTS.length], { seg: 5 });
  }
}

/** In front of a house: lights, and beside the garden path a snowman, a fir or a sledge. `free(x, z, r)`: is there room? */
export function* winterGarden(k, it, free) {
  if (it.kind === 'market' || !HOUSES[it.kind]) return;
  const { w } = it.def;
  const h = hash32('winter', it.seed);
  const rnd = () => (hash32(h, ++count) % 1000) / 1000;
  let count = 0;
  const place = (x, z, fn) => k.at(it.x, 0, it.z, it.ry, () => k.at(x, 0, z, 0, fn));
  const [s, c] = [Math.sin(it.ry), Math.cos(it.ry)];
  const room = (x, z, r) => free(it.x + c * x + s * z, it.z - s * x + c * z, r);
  if (h % 3 === 0) place(0, 0, () => lightChain(k, w));
  yield;
  const things = [[fir, 2.7], [snowman, 1.5], [sledge, 1.6]];
  for (const [i, side] of [-1, 1].entries()) {
    const pick = (h >>> (4 + i * 4)) % 5;
    const thing = things[pick];
    if (!thing) continue;
    const x = side * (w / 2 - 2.2);
    if (room(x, 3.7, thing[1])) place(x, 3.7, () => thing[0](k, rnd));
    yield;
  }
}

/** The ridge a snowplough leaves between road and cycle path. `open(s)`: 0 = nothing here (stop, zebra), 1 = full height. */
export function ridge(k, track, s0, s1, side, open) {
  const n = Math.round((s1 - s0) / 0.8);
  const base = [[5.2, 0], [5.32, 0.02], [5.5, 0.12], [5.68, CURB], [5.86, CURB]];
  const shape = [0, 0.62, 1, 0.66, 0];
  let rows = [];
  const flush = () => {
    if (rows.length > 1) sheet(k, 'matte', rows, SNOW);
    rows = [];
  };
  for (let i = 0; i <= n; i++) {
    const s = s0 + ((s1 - s0) * i) / n;
    const f = open(s);
    if (f <= 0) {
      flush();
      continue;
    }
    const p = sampleTrack(track, s);
    const h = f * (0.2 + 0.07 * Math.sin(s * 0.9 + side) + 0.05 * Math.sin(s * 2.3) + 0.03 * Math.sin(s * 5.1 + 2));
    const wob = 0.05 * Math.sin(s * 1.7 + side * 2);
    rows.push(base.map(([a, y], q) => {
      const lat = side * (a + (q && q < 4 ? wob : 0));
      return [p.x + p.rx * lat, y - (shape[q] ? 0 : 0.02) + h * shape[q], p.z + p.rz * lat];
    }));
  }
  flush();
}

/** Snow and icicles on a shelter; origin = middle of its floor, -x points to the road. */
export function shelterSnow(k, bucket, seed) {
  pillow(k, bucket, 0, 2.98, 0, 1.86, 4.56, 0.26, seed % 7);
  for (let i = 0; i < 15; i++) {
    const h = 0.1 + ((seed >>> i) % 7) * 0.035;
    k.cyl(bucket, -0.86, 2.42 - h, -2.1 + i * 0.3, 0.003, 0.028, h, '#d6ecfb', 5, false);
  }
}

/** Snow heap round the foot of a tree. */
export const mound = (k, x, z, seed) => k.ball('matte', x, 0, z, 1.05, SNOW, { seg: 10, sy: 0.24, sx: 1 + (seed % 5) * 0.05, rough: 0.12, seed });

/** 0 within `m` metres of one of the places, 1 a bit further away. */
export const gapAround = (places, m, length = 0) => (s) => {
  let f = 1;
  for (const q of places) {
    const d = Math.abs(q - s);
    f = Math.min(f, clamp(((length ? Math.min(d, Math.abs(length - d)) : d) - m) / 2.5, 0, 1));
  }
  return f;
};
