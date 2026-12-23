/** The bus wheels in 3D: one turned body whose outer side carries the painting from wheels.js. */
import * as THREE from 'three';
import { Kit } from './geo3d.js';
import { toTexture } from './textures3d.js';
import { fillRR, makeCanvas } from './draw2d.js';
import { PAINTED, paintWheel, tyreById } from './wheels.js';

const SIZE = 512; // painted side
const STRIP = 128; // running surface below it
const WIDE = 0.3;
const SEG = 36;

/** Outer side from the hub to the shoulder: [radius, how far it sticks out in metres]. The rim lies a little deeper. */
const SIDE = [[0, 0.135], [0.17, 0.13], [0.22, 0.1], [0.52, 0.075], [0.6, 0.085], [0.64, 0.142], [0.7, 0.15], [0.84, 0.158], [0.94, 0.146], [0.99, 0.122]];

const TREADS = {
  lines(g, w, h) {
    g.fillStyle = '#0b0c0e';
    for (const y of [0.2, 0.4, 0.6, 0.8]) g.fillRect(0, h * y - 3, w, 6);
    for (let x = 0; x < w; x += 32) for (const y of [0, 0.86]) g.fillRect(x, h * y, 5, h * 0.14);
  },
  blocks(g, w, h) {
    g.fillStyle = '#0b0c0e';
    g.fillRect(0, 0, w, h);
    for (let row = 0; row < 4; row++) for (let x = 0; x < w; x += 32) fillRR(g, x + (row % 2) * 16 + 2, (row * h) / 4 + 3, 26, h / 4 - 6, 4, '#3a4450');
  },
  lugs(g, w, h) {
    g.fillStyle = '#121417';
    g.fillRect(0, 0, w, h);
  },
  slick() {}
};

export function wheelTexture(tyre, rim) {
  const c = makeCanvas(SIZE, SIZE + STRIP);
  const g = c.getContext('2d');
  g.fillStyle = '#1c1f23';
  g.fillRect(0, 0, SIZE, SIZE + STRIP);
  g.save();
  g.scale(SIZE / (PAINTED * 2), SIZE / (PAINTED * 2));
  g.translate(PAINTED, PAINTED);
  paintWheel(g, tyre, rim);
  g.restore();
  g.save();
  g.translate(0, SIZE + 10);
  g.beginPath();
  g.rect(0, -10, SIZE, STRIP);
  g.clip();
  g.fillStyle = '#24282d';
  g.fillRect(0, -10, SIZE, STRIP);
  TREADS[tyreById(tyre).tread](g, SIZE, STRIP - 20);
  g.restore();
  return toTexture(c, { repeat: true });
}

/** Wheel with its axis along x, the outer side towards +x. r = radius of the normal tyre in metres. */
export function wheelGeometry(tyre, r) {
  const { size, tread } = tyreById(tyre);
  const R = r * size;
  const white = [1, 1, 1];
  const full = SIZE + STRIP;
  const k = new Kit();
  const b = k._b('w');
  const angle = (i) => (i / SEG) * Math.PI * 2;

  const strip = (rings) => {
    // rings: [radius, x, normal along x, normal outwards, uv(i)]
    const first = b.count;
    for (const [q, x, nx, nr, uv] of rings) {
      for (let i = 0; i <= SEG; i++) {
        const [s, c] = [Math.sin(angle(i)), Math.cos(angle(i))];
        k.vert(b, x, c * q * R, s * q * R, nx, nr * c, nr * s, white, ...uv(i, q));
      }
    }
    const n = SEG + 1;
    for (let j = 0; j < rings.length - 1; j++) {
      for (let i = 0; i < SEG; i++) {
        const a = first + j * n + i;
        b.i.push(a, a + n, a + n + 1, a, a + n + 1, a + 1);
      }
    }
  };

  const face = (i, q) => {
    const half = ((q * 100) / PAINTED) * 0.5;
    return [0.5 - Math.sin(angle(i)) * half, 1 - ((0.5 - Math.cos(angle(i)) * half) * SIZE) / full];
  };
  strip(SIDE.map(([q, x], j) => {
    const [a, c] = [SIDE[Math.max(0, j - 1)], SIDE[Math.min(SIDE.length - 1, j + 1)]];
    const [dr, dx] = [(c[0] - a[0]) * R, c[1] - a[1]];
    const l = Math.hypot(dr, dx);
    return [q, x, dr / l, -dx / l, face];
  }));
  const surface = (v) => (i) => [(i / SEG) * 5, (STRIP - 12 - v * (STRIP - 24)) / full];
  strip([[0.99, 0.122, 0.5, 0.86, surface(0)], [1, 0.09, 0.1, 1, surface(0.12)], [1, 0.09 - WIDE + 0.08, -0.1, 1, surface(0.88)], [0.97, 0.12 - WIDE, -0.6, 0.8, surface(1)]]);
  const dark = () => [0.02, 0.985];
  strip([[0.97, 0.12 - WIDE, -1, 0, dark], [0.02, 0.12 - WIDE, -1, 0, dark]]);

  if (tread === 'lugs') {
    for (let i = 0; i < 32; i++) {
      const box = new THREE.BoxGeometry(WIDE * 0.46, 0.05, 0.075);
      const from = b.t.length;
      const m = new THREE.Matrix4().makeRotationX((i / 32) * Math.PI * 2).multiply(new THREE.Matrix4().makeTranslation(i % 2 ? 0.055 : -0.105, R * 0.995, 0));
      k.geom('w', box, '#ffffff', m);
      for (let j = from; j < b.t.length; j += 2) [b.t[j], b.t[j + 1]] = dark();
      box.dispose();
    }
  }
  return k.geometry('w');
}
