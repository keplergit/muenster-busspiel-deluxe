/**
 * Houses and landmarks. Local frame: origin = middle of the front on the ground,
 * +z points to the street, the building extends towards -z.
 */
import * as THREE from 'three';
import { mix } from './geo3d.js';
import { signUv, WIN, winUv } from './textures3d.js';

const WHITE = '#fbfaf5';

/** Window (cell of the atlas) on a wall that looks towards +z. */
function win(k, cell, x, y, w, h, { z = 0.03, color = '#ffffff', sill = true, flowers = null } = {}) {
  k.quad('win', [x - w / 2, y, z], [x + w / 2, y, z], [x + w / 2, y + h, z], [x - w / 2, y + h, z], color, winUv(cell));
  if (sill) k.box('matte', x, y - 0.1, z + 0.06, w + 0.24, 0.09, 0.2, WHITE, { bottom: true });
  if (flowers) {
    k.box('matte', x, y - 0.06, z + 0.15, w, 0.2, 0.22, '#8a5a34', { bottom: true });
    for (let i = 0; i < 5; i++) k.ball('matte', x - w / 2 + 0.12 + (i * (w - 0.24)) / 4, y + 0.2, z + 0.16, 0.13, i % 3 === 2 ? '#4d9c3f' : flowers, { seg: 5 });
  }
}
const lit = (rnd, a = WIN.window) => (rnd() > 0.34 ? a : a + 1);

/** Run `fn` on the wall facing +x (side = 1) or -x (side = -1); its local x runs along the depth. */
const onSide = (k, side, halfW, depth, fn) => k.at(side * halfW, 0, -depth / 2, (side * Math.PI) / 2, fn);

function gableRoof(k, w, d, y, ridge, color, over = 0.5) {
  // Ridge runs from the street backwards
  const hw = w / 2 + over;
  const drop = y - ((ridge - y) * over) / (w / 2);
  const [z0, z1] = [over, -d - over];
  k.quad('roof', [hw, drop, z0], [hw, drop, z1], [0, ridge, z1], [0, ridge, z0], color, 2);
  k.quad('roof', [-hw, drop, z1], [-hw, drop, z0], [0, ridge, z0], [0, ridge, z1], color, 2);
  const u = '#efe9de';
  k.quad('matte', [hw, drop - 0.16, z1], [hw, drop - 0.16, z0], [0, ridge - 0.16, z0], [0, ridge - 0.16, z1], u);
  k.quad('matte', [-hw, drop - 0.16, z0], [-hw, drop - 0.16, z1], [0, ridge - 0.16, z1], [0, ridge - 0.16, z0], u);
  // Boards along the eaves, so nobody looks between the tiles and the underside
  k.quad('matte', [hw, drop - 0.16, z0], [hw, drop - 0.16, z1], [hw, drop, z1], [hw, drop, z0], WHITE);
  k.quad('matte', [-hw, drop - 0.16, z1], [-hw, drop - 0.16, z0], [-hw, drop, z0], [-hw, drop, z1], WHITE);
  for (const [z, s] of [[z0, 1], [z1, -1]]) {
    for (const q of [1, -1]) {
      const pts = [[q * hw, drop - 0.16, z], [q * hw, drop + 0.02, z], [0, ridge + 0.02, z], [0, ridge - 0.16, z]];
      if (q * s > 0) k.quad('matte', ...pts, WHITE);
      else k.quad('matte', ...pts.reverse(), WHITE);
    }
  }
}

function eavesRoof(k, w, d, y, ridge, color, over = 0.5) {
  // Turned by 90 degrees the roof grows towards -x, so it starts at the right end of the house.
  k.at(w / 2, 0, -d / 2, Math.PI / 2, () => gableRoof(k, d, w, y, ridge, color, over));
}

function chimney(k, x, y, z, h = 1.5) {
  k.box('brick', x, y, z, 0.7, h, 0.7, '#c87a5c', { tile: 2 });
  k.box('matte', x, y + h, z, 0.84, 0.1, 0.84, '#59524a');
}

function gableEnds(k, w, d, y, ridge, color, bucket = 'brick') {
  k.tri(bucket, [-w / 2, y, 0], [w / 2, y, 0], [0, ridge, 0], color, 2);
  k.tri(bucket, [w / 2, y, -d], [-w / 2, y, -d], [0, ridge, -d], color, 2);
}

function doorway(k, x, color, { w = 1.15, h = 2.25, roof = true } = {}) {
  k.box('matte', x, 0, 0.35, w + 0.7, 0.16, 0.9, '#c9c4b8');
  k.quad('win', [x - w / 2, 0.16, 0.04], [x + w / 2, 0.16, 0.04], [x + w / 2, 0.16 + h, 0.04], [x - w / 2, 0.16 + h, 0.04], color, winUv(WIN.door));
  if (roof) k.box('matte', x, h + 0.42, 0.5, w + 0.8, 0.09, 1.05, '#4b5560', { bottom: true });
}

/** Front garden between house and pavement (street side edge at z = 6.2). */
function garden(k, w, rnd, doorX) {
  const fence = rnd() > 0.5;
  k.quad('paving', [doorX - 0.75, 0.045, 0.6], [doorX - 0.75, 0.045, 6.4], [doorX + 0.75, 0.045, 6.4], [doorX + 0.75, 0.045, 0.6], '#d9d3c4', 2);
  k.quad('paving', [doorX - 0.75, 0.045, 6.4], [doorX + 0.75, 0.045, 6.4], [doorX + 0.75, 0.045, 0.6], [doorX - 0.75, 0.045, 0.6], '#d9d3c4', 2);
  for (const s of [-1, 1]) {
    const edge = doorX + s * 0.95;
    const end = (s * (w + 1.4)) / 2;
    const len = Math.abs(end - edge);
    if (len < 1) continue;
    const mid = (edge + end) / 2;
    if (fence) {
      for (const y of [0.28, 0.62]) k.box('matte', mid, y, 5.7, len, 0.07, 0.05, '#ffffff', { bottom: true });
      for (let x = Math.min(edge, end) + 0.1; x < Math.max(edge, end); x += 0.3) k.box('matte', x, 0.02, 5.74, 0.11, 0.86, 0.04, '#ffffff');
    } else {
      const balls = Math.max(2, Math.round(len / 0.72));
      for (let i = 0; i < balls; i++) k.ball('matte', Math.min(edge, end) + ((i + 0.5) * len) / balls, 0.42, 5.6, 0.52, '#3f8f3c', { seg: 9, top: '#86c95e', sy: 0.98 });
    }
  }
  const cols = ['#ef4e6e', '#ffcf33', '#ffffff', '#a55bd6', '#ff8a3d'];
  for (let i = 0; i < 9; i++) {
    const x = (rnd() - 0.5) * w;
    if (Math.abs(x - doorX) < 1.2) continue;
    const z = 0.8 + rnd() * 0.7;
    k.ball('matte', x, 0.16, z, 0.24, '#4d9c3f', { seg: 5 });
    k.ball('matte', x, 0.4, z, 0.14, cols[(rnd() * 5) | 0], { seg: 5 });
  }
  if (rnd() > 0.55) bush(k, (rnd() > 0.5 ? 1 : -1) * (w / 2 - 0.6), 3.2, rnd);
}

function bush(k, x, z, rnd) {
  const c = rnd() > 0.5 ? ['#c8407a', '#f08ab6'] : ['#3f8f42', '#8fcb5c'];
  for (let i = 0; i < 3; i++) k.ball('matte', x + (rnd() - 0.5) * 0.9, 0.5 + rnd() * 0.25, z + (rnd() - 0.5) * 0.8, 0.55, c[0], { seg: 7, top: c[1], rough: 0.12, seed: i });
}

const BRICK = ['#e08a68', '#c2705a', '#eda780', '#b8604c'];
const ROOF = ['#e0664a', '#8d99a6', '#b0644e', '#c98a63'];
const DOOR = ['#3f8f6a', '#3a7fb8', '#c2453a', '#7d5bb0'];

export const HOUSES = {
  gable: {
    w: 8.8, d: 10.5,
    build(k, rnd) {
      const c = BRICK[(rnd() * 4) | 0];
      const [w, d] = [8.8, 10.5];
      k.box('brick', 0, 0, -d / 2, w, 5.3, d, c, { tile: 2 });
      gableEnds(k, w, d, 5.3, 9, c);
      gableRoof(k, w, d, 5.3, 9, ROOF[(rnd() * 3) | 0]);
      chimney(k, 2.2, 6.6, -4, 2.3);
      win(k, lit(rnd), 0, 6.1, 1.2, 1.35);
      for (const x of [-2.7, 0, 2.7]) win(k, lit(rnd), x, 3.3, 1.35, 1.5, { flowers: x ? '#ef4e6e' : null });
      for (const x of [-2.7, 2.7]) win(k, lit(rnd, WIN.wide), x, 0.85, 1.75, 1.5, { flowers: '#ffcf33' });
      doorway(k, 0, DOOR[(rnd() * 4) | 0]);
      for (const s of [-1, 1]) onSide(k, s, w / 2, d, () => { for (const x of [-3, 0.6]) for (const y of [0.9, 3.3]) win(k, lit(rnd), x, y, 1.25, 1.4); });
      garden(k, w, rnd, 0);
    }
  },
  eaves: {
    w: 11.6, d: 9,
    build(k, rnd) {
      const c = BRICK[(rnd() * 4) | 0];
      const [w, d] = [11.6, 9];
      k.box('brick', 0, 0, -d / 2, w, 4.9, d, c, { tile: 2 });
      for (const s of [-1, 1]) onSide(k, s, w / 2, d, () => {
        k.tri('brick', [-d / 2, 4.9, 0], [d / 2, 4.9, 0], [0, 8.3, 0], c, 2);
        for (const x of [-2.2, 1.8]) for (const y of [0.9, 3.1]) win(k, lit(rnd), x, y, 1.2, 1.35);
        win(k, lit(rnd), 0, 5.5, 1.1, 1.2);
      });
      const rc = ROOF[(rnd() * 3) | 0];
      eavesRoof(k, w, d, 4.9, 8.3, rc);
      chimney(k, -3.4, 7, -5, 2);
      for (const x of [-2.9, 2.9]) {
        // Dormers
        k.box('matte', x, 5.05, -1.35, 1.9, 1.62, 2.3, '#f6f1e6');
        win(k, lit(rnd), x, 5.45, 1.25, 1.1, { z: -0.17, sill: false });
        k.at(x, 0, -0.2, 0, () => gableRoof(k, 1.9, 2.4, 6.67, 7.4, rc, 0.22));
        k.tri('matte', [x - 0.95, 6.67, -0.2], [x + 0.95, 6.67, -0.2], [x, 7.4, -0.2], '#f6f1e6');
      }
      for (const x of [-4.3, -1.7, 1.7, 4.3]) win(k, lit(rnd), x, 3.05, 1.3, 1.4, { flowers: rnd() > 0.5 ? '#ff8a3d' : null });
      for (const x of [-4.1, -1.6, 4.1]) win(k, lit(rnd, WIN.wide), x, 0.8, 1.7, 1.45);
      doorway(k, 1.4, DOOR[(rnd() * 4) | 0]);
      garden(k, w, rnd, 1.4);
    }
  },
  plaster: {
    w: 9.6, d: 9,
    build(k, rnd) {
      const [wall, shutter] = [['#fff1d6', '#4b8f66'], ['#e4eef5', '#3d6da3'], ['#fbdccb', '#8a5a40'], ['#e3efcf', '#7a4a21']][(rnd() * 4) | 0];
      const [w, d, h, r] = [9.6, 9, 5.7, 8.5];
      k.box('matte', 0, 0, -d / 2, w, h, d, wall);
      k.box('matte', 0, 0, -d / 2, w + 0.08, 0.45, d + 0.08, mix(wall, '#6b5a48', 0.45));
      const rc = ROOF[(rnd() * 2.9) | 0];
      const [x, z0, z1, e] = [w / 2 + 0.55, 0.55, -d - 0.55, h - 0.1];
      const rx = 1.7;
      const zm = -d / 2;
      k.quad('roof', [-x, e, z0], [x, e, z0], [rx, r, zm], [-rx, r, zm], rc, 2);
      k.quad('roof', [x, e, z1], [-x, e, z1], [-rx, r, zm], [rx, r, zm], rc, 2);
      k.tri('roof', [x, e, z0], [x, e, z1], [rx, r, zm], rc, 2);
      k.tri('roof', [-x, e, z1], [-x, e, z0], [-rx, r, zm], rc, 2);
      k.box('matte', 0, e - 0.16, zm, w + 1.1, 0.16, d + 1.1, WHITE, { bottom: true });
      chimney(k, 2.4, 6.9, -5.4, 1.9);
      const withShutters = (q, y, ww, hh, cell, opt) => {
        win(k, cell, q, y, ww, hh, opt);
        for (const s of [-1, 1]) k.box('matte', q + s * (ww / 2 + 0.31), y, 0.05, 0.5, hh, 0.07, shutter, { bottom: true });
      };
      for (const q of [-3, 0, 3]) withShutters(q, 3.35, 1.15, 1.45, lit(rnd), { flowers: '#ef4e6e' });
      for (const q of [-3, 3]) withShutters(q, 0.95, 1.25, 1.45, lit(rnd), { flowers: '#ffcf33' });
      doorway(k, 0, DOOR[(rnd() * 4) | 0]);
      for (const s of [-1, 1]) onSide(k, s, w / 2, d, () => { for (const q of [-2.2, 2.2]) for (const y of [0.95, 3.35]) win(k, lit(rnd), q, y, 1.2, 1.4); });
      garden(k, w, rnd, 0);
    }
  },
  flats: {
    w: 15.4, d: 10,
    build(k, rnd) {
      const [w, d, h] = [15.4, 10, 11.8];
      const wall = ['#f2ebdd', '#e9e2ea', '#e6ecef'][(rnd() * 3) | 0];
      k.box('matte', 0, 0, -d / 2, w, h, d, wall);
      k.box('matte', 0, h, -d / 2, w + 0.3, 0.35, d + 0.3, '#6b7782');
      k.box('matte', 0, 0, -0.35, 2.5, h + 0.1, 0.9, '#edb04c');
      const rail = ['#5fb0e0', '#ee7a5c', '#7fc466', '#edb04c'];
      for (let f = 0; f < 4; f++) {
        const y = 0.75 + f * 2.8;
        if (f) win(k, lit(rnd, WIN.wide), 0, y + 0.3, 1.5, 1.3, { z: 0.13 });
        for (const s of [-1, 1]) {
          win(k, lit(rnd, WIN.wide), s * 3.4, y + 0.1, 2.5, 1.7, { sill: false });
          win(k, lit(rnd), s * 6.3, y + 0.3, 1.4, 1.5);
          if (f) {
            k.box('matte', s * 3.4, y - 0.32, 0.75, 3.1, 0.14, 1.5, '#d5cfc2', { bottom: true });
            k.box('matte', s * 3.4, y - 0.18, 1.46, 3.1, 0.88, 0.07, rail[f]);
            for (const q of [-1, 1]) k.box('matte', s * 3.4 + q * 1.52, y - 0.18, 0.75, 0.06, 0.88, 1.46, rail[f]);
            for (let i = 0; i < 6; i++) k.ball('matte', s * 3.4 - 1.25 + i * 0.5, y + 0.76, 1.5, 0.15, i % 2 ? '#ef4e6e' : '#5aa845', { seg: 5 });
          }
        }
      }
      for (const s of [-1, 1]) onSide(k, s, w / 2, d, () => { for (let f = 0; f < 4; f++) for (const q of [-2.4, 2]) win(k, lit(rnd), q, 1 + f * 2.8, 1.4, 1.4); });
      doorway(k, 0, '#5f7c93', { w: 1.5 });
      garden(k, w, rnd, 0);
    }
  },
  market: {
    w: 15.6, d: 10,
    build(k, rnd) {
      // Prinzipalmarkt: stepped gables above arcades
      for (const [i, x] of [-5.2, 0, 5.2].entries()) {
        const c = ['#ecd7ab', '#dcb995', '#f0e3c4', '#d7c7a4'][(i + ((rnd() * 4) | 0)) % 4];
        const h = [8.4, 9.2, 8.0][i];
        k.box('matte', x, 3.2, -5, 5.14, h - 3.2, 10, c, { bottom: true });
        k.box('matte', x, 0, -6.4, 5.14, 3.2, 7.2, mix(c, '#5b4a36', 0.35));
        for (const s of [-1, 1]) k.box('matte', x + s * 2.25, 0, -0.4, 0.64, 3.2, 0.8, c);
        for (const s of [-1, 1]) k.ball('matte', x + s * 1.5, 3.05, -0.4, 0.5, c, { seg: 8, sz: 0.8 });
        win(k, WIN.shop, x, 0.35, 3.4, 2.3, { z: -2.76, sill: false });
        for (let s = 0; s < 5; s++) {
          const w = 5.14 - s * 0.98;
          k.box('matte', x, h + s * 0.82, -0.3, w, 0.82, 0.6, c);
          k.box('matte', x, h + (s + 1) * 0.82, -0.3, w + 0.12, 0.1, 0.72, '#b89a6c');
        }
        k.at(x, 0, -0.4, 0, () => gableRoof(k, 5.0, 9.4, h, h + 3.6, ROOF[i % 3], 0.05));
        k.tri('matte', [x + 2.57, h, -9.8], [x - 2.57, h, -9.8], [x, h + 3.55, -9.8], c);
        for (const s of [-1, 0, 1]) for (const y of [3.9, 6.2]) win(k, lit(rnd), x + s * 1.5, y, 1.05, 1.5);
        win(k, lit(rnd), x, h + 0.7, 1.1, 1.3);
      }
      k.quad('paving', [-7.8, 0.05, 0.2], [-7.8, 0.05, 6.4], [7.8, 0.05, 6.4], [7.8, 0.05, 0.2], '#d6cbb8', 2);
      k.quad('paving', [-7.8, 0.05, 6.4], [7.8, 0.05, 6.4], [7.8, 0.05, 0.2], [-7.8, 0.05, 0.2], '#d6cbb8', 2);
    }
  }
};

const sign = (k, key, x, y, z, w, h) => k.quad('sign', [x - w / 2, y, z], [x + w / 2, y, z], [x + w / 2, y + h, z], [x - w / 2, y + h, z], '#ffffff', signUv[key]);
const plaza = (k, w, z0, z1, color = '#ddd6c8') => k.quad('paving', [-w / 2, 0.05, z1], [w / 2, 0.05, z1], [w / 2, 0.05, z0], [-w / 2, 0.05, z0], color, 2);

function train(k, x, z) {
  k.box('matte', x, 0.02, z, 27, 0.1, 2.9, '#9a8d7c');
  for (let q = -13; q <= 13; q += 0.9) k.box('matte', x + q, 0.1, z, 0.26, 0.07, 2.4, '#6b5138');
  for (const s of [-0.72, 0.72]) k.box('matte', x, 0.16, z + s, 27, 0.1, 0.08, '#aab4bd');
  k.box('matte', x, 0.62, z, 21, 2.75, 2.5, '#df2f22', { bottom: true });
  k.box('matte', x, 3.37, z, 20.4, 0.24, 2.1, '#c3ccd4');
  k.box('matte', x, 1.02, z, 21.03, 0.2, 2.54, '#ffffff', { bottom: true });
  for (let q = -8.6; q <= 8.7; q += 1.9) k.quad('win', [x + q - 0.75, 1.72, z + 1.27], [x + q + 0.75, 1.72, z + 1.27], [x + q + 0.75, 2.75, z + 1.27], [x + q - 0.75, 2.75, z + 1.27], '#ffffff', winUv(WIN.office));
  for (const q of [-7.5, -5.5, 5.5, 7.5]) k.box('matte', x + q, 0.22, z, 1.1, 0.7, 2.2, '#2b333b');
}

export const LANDMARKS = {
  church: {
    w: 17, d: 26, back: 3,
    build(k) {
      const c = '#d98d6c';
      k.box('brick', -2.4, 0, -13, 11, 8, 26, c, { tile: 2 });
      k.at(-2.4, 0, 0, 0, () => {
        gableEnds(k, 11, 26, 8, 14, c);
        gableRoof(k, 11, 26, 8, 14, '#77838f', 0.4);
        k.quad('win', [-1.3, 7.6, 0.05], [1.3, 7.6, 0.05], [1.3, 10.4, 0.05], [-1.3, 10.4, 0.05], '#ffffff', winUv(WIN.church));
        for (const x of [-3.4, 3.4]) win(k, WIN.church, x, 2.4, 1.3, 4);
        doorway(k, 0, '#8a5a34', { w: 2.4, h: 3.2, roof: false });
      });
      k.at(-2.4, 0, 0, 0, () => onSide(k, -1, 5.5, 26, () => { for (let x = -10; x < 11; x += 4) win(k, WIN.church, x, 2.2, 1.4, 4.2); }));
      // Tower with a copper spire
      k.box('brick', 6.2, 0, -3.4, 6.2, 21, 6.2, c, { tile: 2 });
      k.box('matte', 6.2, 21, -3.4, 6.7, 0.5, 6.7, '#e8dcc6', { bottom: true });
      k.at(6.2, 21.5, -3.4, Math.PI / 4, () => k.cyl('matte', 0, 0, 0, 4.6, 0.05, 13, '#5fae9b', 4, false)); // corners above corners
      k.at(6.2, 0, -0.3, 0, () => {
        k.at(0, 18.4, 0.08, new THREE.Matrix4().makeRotationX(Math.PI / 2), () => {
          k.disc('matte', 0, 0, 0, 1.5, '#fbfaf5', 24);
          k.box('matte', 0, 0.01, -0.45, 0.16, 0.05, 0.95, '#17324d');
          k.box('matte', 0.3, 0.01, 0, 0.7, 0.05, 0.16, '#17324d');
        });
        for (const x of [-1.2, 1.2]) win(k, WIN.church, x, 12.2, 0.9, 3);
      });
      for (const [a, b] of [[0, 1.7], [0, 0]]) if (b) {
        k.box('matte', 6.2 + a, 34.2, -3.4, 0.16, 2, 0.16, '#ffd21f');
        k.box('matte', 6.2, 35.2, -3.4, 1.2, 0.16, 0.16, '#ffd21f', { bottom: true });
      }
      plaza(k, 17, 0.2, 9.4);
    }
  },
  hbf: {
    w: 30, d: 12, back: 6,
    build(k) {
      k.box('matte', 0, 0, -6, 30, 10, 12, '#dfe5ea');
      k.box('matte', 0, 10, -6, 31, 0.6, 13.4, '#7c8894', { bottom: true });
      for (let x = -13.5; x <= 13.6; x += 3) k.quad('win', [x - 1.4, 0.4, 0.05], [x + 1.4, 0.4, 0.05], [x + 1.4, 8.1, 0.05], [x - 1.4, 8.1, 0.05], '#ffffff', winUv(WIN.office));
      k.box('matte', 0, 8.35, 0.1, 17, 1.5, 0.3, '#2b3a47', { bottom: true });
      sign(k, 'hbf', 0, 8.45, 0.27, 14.4, 1.32);
      plaza(k, 31, 0.1, 12.4);
      train(k, 0, 4.8);
    }
  },
  station: {
    w: 24, d: 9, back: 6,
    build(k, rnd) {
      k.box('brick', 0, 0, -4.5, 14, 5.4, 9, '#e08a68', { tile: 2 });
      eavesRoof(k, 14, 9, 5.4, 8.6, '#8d99a6');
      for (const s of [-1, 1]) onSide(k, s, 7, 9, () => k.tri('brick', [-4.5, 5.4, 0], [4.5, 5.4, 0], [0, 8.6, 0], '#e08a68', 2));
      for (const x of [-5.2, -2.6, 2.6, 5.2]) win(k, lit(rnd, WIN.wide), x, 0.9, 1.7, 2.3);
      doorway(k, 0, '#3a7fb8', { w: 1.7, h: 2.7 });
      k.box('matte', 0, 4.0, 0.1, 9.2, 0.95, 0.2, '#17508c', { bottom: true });
      sign(k, 'station', 0, 4.03, 0.22, 9, 0.86);
      plaza(k, 26, 0.1, 12.4);
      train(k, 0, 4.8);
    }
  },
  idenbrock: {
    w: 24, d: 12, back: 2,
    build(k, rnd) {
      k.box('matte', 0, 0, -6, 24, 9.6, 12, '#f3e7cf');
      k.box('matte', 0, 9.6, -6, 24.6, 0.4, 12.6, '#8a7a66', { bottom: true });
      k.box('matte', 0, 3.3, 0.05, 24.1, 1.3, 0.3, '#c8352b', { bottom: true });
      sign(k, 'idenbrock', 0, 3.42, 0.22, 11.4, 1.06);
      for (const [i, c] of ['#ee6a55', '#f5a3c4', '#5fae7a', '#efb04a', '#5fb0e0'].entries()) {
        const x = -9.6 + i * 4.8;
        win(k, WIN.shop, x, 0.35, 4, 2.6, { sill: false });
        k.quad('matte', [x - 2.1, 2.55, 1.6], [x + 2.1, 2.55, 1.6], [x + 2.1, 3.25, 0.1], [x - 2.1, 3.25, 0.1], c);
        k.box('matte', x, 2.32, 1.58, 4.2, 0.26, 0.05, WHITE);
        for (const y of [5.3, 7.5]) win(k, lit(rnd, WIN.wide), x, y, 2.3, 1.5, { flowers: y < 6 ? '#ef4e6e' : null });
      }
      plaza(k, 25, 0.1, 8.4);
      // Market stalls
      for (const [x, c] of [[-8, '#e2452f'], [8.2, '#38a8f0']]) {
        k.box('matte', x, 0, 4.6, 2.6, 0.95, 1.3, '#a8713d');
        for (const s of [-1, 1]) for (const q of [-1, 1]) k.box('matte', x + s * 1.35, 0, 4.6 + q * 0.75, 0.07, 2.3, 0.07, '#8a97a3');
        for (let i = 0; i < 6; i++) k.box('matte', x - 1.33 + i * 0.53, 2.28, 4.6, 0.53, 0.14, 1.9, i % 2 ? '#ffffff' : c, { bottom: true });
        for (let i = 0; i < 10; i++) k.ball('matte', x - 1.05 + (i % 5) * 0.52, 1.06, 4.3 + Math.floor(i / 5) * 0.5, 0.16, ['#e2452f', '#ffcf33', '#5aa845', '#ff8a3d', '#8b46d1'][i % 5], { seg: 6 });
      }
    }
  },
  school: {
    w: 26, d: 11, back: 4,
    build(k, rnd) {
      k.box('brick', 0, 0, -5.5, 26, 7.8, 11, '#d98d6c', { tile: 2 });
      k.box('matte', 0, 7.8, -5.5, 26.7, 0.42, 11.7, '#6b7782', { bottom: true });
      for (let x = -11; x <= 11.1; x += 3.66) {
        win(k, lit(rnd, WIN.wide), x, 4.8, 2.7, 1.9);
        if (Math.abs(x) > 1) win(k, lit(rnd, WIN.wide), x, 1.1, 2.7, 1.9);
      }
      doorway(k, 0, '#f2b52c', { w: 2.2, h: 2.6 });
      k.box('matte', 0, 3.55, 0.08, 7.2, 0.96, 0.18, '#ffd21f', { bottom: true });
      sign(k, 'school', 0, 3.6, 0.2, 7, 0.82);
      plaza(k, 26, 0.1, 9.6);
      // Hopscotch and a climbing frame
      for (let i = 0; i < 7; i++) k.box('matte', -6 + (i % 2) * 0.5, 0.05, 1.8 + i * 0.75, 0.68, 0.015, 0.68, ['#e2452f', '#ffb01f', '#42c06a', '#38a8f0', '#8b46d1'][i % 5]);
      for (let i = 0; i < 4; i++) for (const z of [4, 6.2]) k.box('matte', 5 + i * 1.3, 0, z, 0.09, 2.3, 0.09, '#e2452f');
      for (const y of [0.8, 1.55, 2.3]) {
        for (const z of [4, 6.2]) k.box('matte', 6.95, y, z, 4, 0.07, 0.07, '#ffcf33', { bottom: true });
        for (let i = 0; i < 4; i++) k.box('matte', 5 + i * 1.3, y, 5.1, 0.07, 0.07, 2.2, '#38a8f0', { bottom: true });
      }
    }
  },
  charger: {
    w: 24, d: 14, back: 4,
    build(k) {
      k.box('matte', 0, 0, -7, 24, 7, 14, '#e6ecf0');
      k.box('matte', 0, 5.4, 0.05, 24.1, 1.6, 0.3, '#0a66b7', { bottom: true });
      k.box('matte', 0, 7, -7, 24.6, 0.4, 14.6, '#59646f', { bottom: true });
      sign(k, 'charger', 0, 5.6, 0.22, 11, 1.12);
      for (const [i, x] of [-7.6, 0, 7.6].entries()) {
        k.box('matte', x, 0, 0.02, 5.2, 4.7, 0.12, i === 1 ? '#1b2530' : '#9fb0bf');
        if (i !== 1) for (let y = 0.6; y < 4.6; y += 0.65) k.box('matte', x, y, 0.1, 5.1, 0.06, 0.04, '#7f8f9d');
        else {
          // A bus peeks out
          k.box('matte', x, 0.35, -0.1, 2.5, 2.75, 1.6, '#0a66b7', { bottom: true });
          k.box('matte', x, 1.45, 0.72, 2.2, 1.2, 0.04, '#26333f');
          k.box('matte', x, 2.72, 0.72, 1.7, 0.26, 0.05, '#ffb52e');
          for (const s of [-1, 1]) k.ball('matte', x + s * 0.92, 0.9, 0.7, 0.14, '#fffbe0', { seg: 7 });
        }
      }
      plaza(k, 25, 0.1, 10, '#c3c7c9');
      // Charging mast
      k.box('matte', 10.6, 0, 4.4, 0.4, 5.2, 0.4, '#4d5f70');
      k.box('matte', 9.2, 5, 4.4, 3.2, 0.34, 0.4, '#4d5f70', { bottom: true });
      k.box('matte', 8, 4.72, 4.4, 1.2, 0.26, 0.7, '#42c06a', { bottom: true });
    }
  },
  bakery: {
    w: 11, d: 9.5, back: 0,
    build(k, rnd) {
      const [w, d] = [11, 9.5];
      k.box('matte', 0, 0, -d / 2, w, 5.6, d, '#fbe6bd');
      k.at(0, 0, 0, 0, () => gableEnds(k, w, d, 5.6, 9.2, '#fbe6bd', 'matte'));
      gableRoof(k, w, d, 5.6, 9.2, '#e0664a');
      chimney(k, 2.6, 7, -5, 2.2);
      win(k, WIN.shop, -2.6, 0.45, 4.2, 2.2, { sill: false });
      win(k, WIN.shop, 3.7, 0.45, 2.2, 2.2, { sill: false });
      doorway(k, 1.35, '#c98a4e', { roof: false });
      for (let i = 0; i < 14; i++) {
        const x = -5.2 + i * 0.8;
        k.quad('matte', [x - 0.4, 2.72, 1.7], [x + 0.4, 2.72, 1.7], [x + 0.4, 3.3, 0.08], [x - 0.4, 3.3, 0.08], i % 2 ? '#ffffff' : '#e2452f');
        k.box('matte', x, 2.5, 1.68, 0.8, 0.25, 0.04, i % 2 ? '#ffffff' : '#e2452f');
      }
      sign(k, 'bakery', 0, 3.55, 0.08, 7.6, 0.75);
      for (const x of [-3.2, 0, 3.2]) win(k, lit(rnd), x, 4.55, 1.2, 1.25);
      // Giant pretzel
      const knot = new THREE.TorusKnotGeometry(0.62, 0.15, 60, 8, 2, 3);
      k.geom('matte', knot, '#c9782f', new THREE.Matrix4().makeScale(1, 0.9, 0.55).setPosition(0, 7.2, 0.35));
      knot.dispose();
      for (const s of [-1, 1]) onSide(k, s, w / 2, d, () => { for (const x of [-2.4, 2]) for (const y of [1, 3.6]) win(k, lit(rnd), x, y, 1.2, 1.4); });
      plaza(k, 11.4, 0.1, 6.4);
      for (const x of [-3.6, 3.9]) {
        k.cyl('matte', x, 0, 4.2, 0.05, 0.05, 2.5, '#ffffff', 6);
        k.cyl('matte', x, 2.3, 4.2, 1.35, 0.05, 0.5, x < 0 ? '#e2452f' : '#ffcf33', 10, false);
        k.at(x, 2.3, 4.2, new THREE.Matrix4().makeRotationX(Math.PI), () => k.disc('matte', 0, 0, 0, 1.35, x < 0 ? '#c23a26' : '#e0b32c', 10));
        k.cyl('matte', x, 0.68, 4.2, 0.5, 0.5, 0.06, '#a8713d', 12);
      }
    }
  },
  park: {
    w: 26, d: 16, back: -4,
    build(k, rnd, { tree }) {
      // Pond with ducks, slide, swing and sand pit
      const pond = (r, y, c) => k.at(-6, y, -6.5, new THREE.Matrix4().makeScale(1.35, 1, 1), () => k.disc('matte', 0, 0, 0, r, c, 26));
      pond(4.3, 0.03, '#d8cba4');
      pond(3.9, 0.05, '#6cc0e4');
      pond(2.4, 0.06, '#8fd4ee');
      for (const [x, z, s] of [[-7.4, -6, 1], [-6.2, -7.4, 0.6], [-5.5, -7, 0.6], [-4.8, -5.4, 0.9]]) {
        k.ball('matte', x, 0.05 + 0.22 * s, z, 0.32 * s, s > 0.7 ? '#ffffff' : '#ffd029', { seg: 8, sx: 1.4, sy: 0.8 });
        k.ball('matte', x + 0.34 * s, 0.05 + 0.6 * s, z, 0.17 * s, s > 0.7 ? '#ffffff' : '#ffd029', { seg: 7 });
        k.ball('matte', x + 0.52 * s, 0.05 + 0.57 * s, z, 0.09 * s, '#ff8a14', { seg: 5, sy: 0.5 });
      }
      for (let i = 0; i < 12; i++) k.cyl('matte', -6 + Math.sin(i * 0.4 + 2) * 5.4, 0, -6.5 + Math.cos(i * 0.4 + 2) * 4.1, 0.05, 0.02, 1.1 + rnd() * 0.6, '#5a8f3c', 4, false);
      k.box('matte', 5, 0, -3, 5.4, 0.22, 4.2, '#a8713d');
      k.box('matte', 5, 0.03, -3, 5, 0.21, 3.8, '#f0dca0');
      k.cyl('matte', 4, 0.24, -2.6, 0.5, 0.2, 0.5, '#e6cd86', 9);
      k.cyl('matte', 5.8, 0.24, -3.6, 0.22, 0.26, 0.34, '#e2452f', 9);
      // Slide
      k.box('matte', 9.6, 0, -9, 1.3, 2.3, 1.3, '#38a8f0');
      k.cyl('matte', 9.6, 3.7, -9, 1.25, 0.05, 1, '#e2452f', 4, false);
      for (const s of [-1, 1]) for (const q of [-1, 1]) k.box('matte', 9.6 + s * 0.6, 2.3, -9 + q * 0.6, 0.1, 1.5, 0.1, '#ffcf33');
      k.quad('matte', [8.95, 2.3, -8.35], [8.95, 0.35, -4.6], [10.25, 0.35, -4.6], [10.25, 2.3, -8.35], '#ffcf33');
      for (const x of [8.95, 10.25]) k.bar('matte', [x, 2.4, -8.35], [x, 0.45, -4.6], 0.13, '#ff8a3d');
      // Swing
      for (const x of [0.2, 4.2]) for (const z of [-10.2, -8.2]) k.bar('matte', [x, 0, z], [x, 2.9, -9.2], 0.13, '#e2452f');
      k.box('matte', 2.2, 2.85, -9.2, 4.2, 0.13, 0.13, '#e2452f', { bottom: true });
      for (const x of [1.4, 3]) {
        for (const s of [-0.24, 0.24]) k.bar('matte', [x + s, 0.6, -9.1], [x + s, 2.88, -9.2], 0.035, '#8a97a3');
        k.box('matte', x, 0.55, -9.1, 0.62, 0.07, 0.3, '#2b333b', { bottom: true });
      }
      for (const x of [-0.6, 11.4]) {
        k.box('matte', x, 0.42, 1.4, 1.9, 0.08, 0.5, '#a8713d', { bottom: true });
        k.box('matte', x, 0.62, 1.16, 1.9, 0.5, 0.07, '#a8713d', { bottom: true });
        for (const s of [-0.7, 0.7]) k.box('matte', x + s, 0, 1.4, 0.09, 0.42, 0.42, '#4b5560');
      }
      for (const [x, z] of [[-11.5, -3], [-11, -11], [0.6, -14], [12, -13.5], [6, -15]]) tree(k, 'matte', x, z, rnd);
    }
  }
};
