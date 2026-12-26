/** People, ducks and cyclists in 3D. Everybody looks towards -z, feet at y = 0, about 1.72 m tall at size 1. */
import * as THREE from 'three';
import { Kit, mix, rgb, selfLit } from './geo3d.js';

export const personMat = new THREE.MeshLambertMaterial({ vertexColors: true });
/** People inside the bus are lit by the ceiling lamps in the evening. */
export const passengerMat = selfLit();
export const setCabinLight = (on) => {
  passengerMat.emissive.set(on ? '#ffe2ac' : '#000000');
  passengerMat.emissiveIntensity = on ? 0.62 : 0;
};

const cache = new Map();
const cached = (key, make) => {
  if (!cache.has(key)) cache.set(key, make());
  return cache.get(key);
};
const bake = (fn, quality = 1) => {
  const k = new Kit();
  detail = quality;
  fn(k);
  detail = 1;
  return k.geometry('m');
};

// ------------------------------------------------------------------ soft shapes

let detail = 1; // passengers behind glass need fewer corners
const corners = (n, least = 5) => Math.max(least, Math.round(n * detail));

const smooth = (a, b, v) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const dark = (c, t = 0.2) => mix(c, '#000000', t);
const light = (c, t = 0.2) => mix(c, '#ffffff', t);

/** Closed surface through a grid of points: rows from bottom to top, columns counter-clockwise seen from above. */
function skin(k, rows, seg) {
  const b = k._b('m');
  const first = b.count;
  const last = rows.length - 1;
  rows.forEach((row, j) => {
    for (let i = 0; i <= seg; i++) {
      const [x, y, z, c] = row[i % seg];
      const [l, r] = [row[(i + seg - 1) % seg], row[(i + 1) % seg]];
      const [d, u] = [rows[Math.max(0, j - 1)][i % seg], rows[Math.min(last, j + 1)][i % seg]];
      const [ax, ay, az] = [r[0] - l[0], r[1] - l[1], r[2] - l[2]];
      const [bx, by, bz] = [u[0] - d[0], u[1] - d[1], u[2] - d[2]];
      let n = [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx];
      const len = Math.hypot(...n);
      n = len > 1e-9 ? n.map((v) => v / len) : [0, j ? 1 : -1, 0];
      k.vert(b, x, y, z, ...n, c);
    }
  });
  const w = seg + 1;
  for (let j = 0; j < last; j++) {
    for (let i = 0; i < seg; i++) {
      const q = first + j * w + i;
      b.i.push(q, q + 1, q + 1 + w, q, q + 1 + w, q + w);
    }
  }
}

/** Clothes and limbs: rings [y, rx, rz, cz = 0, colour], closed at both ends. `square` > 2 makes the section boxier. */
function loft(k, rings, color, { seg = 14, square = 2.25, x = 0 } = {}) {
  seg = corners(seg, 7);
  const list = rings[0][0] > rings.at(-1)[0] ? [...rings].reverse() : [...rings];
  const [lo, hi] = [list[0], list.at(-1)];
  const cap = (r) => [r[0], 0, 0, r[3] || 0, r[4]];
  const e = 2 / square;
  skin(k, [cap(lo), ...list, cap(hi)].map(([y, rx, rz, cz = 0, c]) => Array.from({ length: seg }, (_, i) => {
    const a = (i / seg) * Math.PI * 2;
    const [s, q] = [Math.sin(a), Math.cos(a)];
    return [x + Math.sign(s) * Math.abs(s) ** e * rx, y, cz + Math.sign(q) * Math.abs(q) ** e * rz, rgb(c || color)];
  })), seg);
}

/** Round rod between two points. */
function rod(k, p, q, r, color, seg = 7, r1 = r) {
  const d = new THREE.Vector3(q[0] - p[0], q[1] - p[1], q[2] - p[2]);
  const len = d.length();
  const rot = new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
  k.at(...p, rot, () => k.cyl('m', 0, 0, 0, r, r1, len, color, corners(seg, 4)));
}
/** Turns the frame, so that "down" points from `p` to `q`; `fn` draws a limb hanging from the origin. */
function hang(k, p, q, fn) {
  const d = new THREE.Vector3(q[0] - p[0], q[1] - p[1], q[2] - p[2]).normalize();
  k.at(...p, new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), d)), fn);
}

// ------------------------------------------------------------------ measures (metres, for somebody 1.72 m tall)

const HIP = 0.9;
const THIGH = 0.42;
const SHIN = 0.48; // knee to sole
const SHOULDER = [0.176, 1.385];
const UPPER = 0.27;
const FORE = 0.235;
const HAND = 0.055; // wrist to the middle of the palm
const HEAD_Y = 1.592;
const isChild = (p) => p.size < 0.8;
/** Children have bigger heads for their height. */
const headScale = (p) => (isChild(p) ? 1.36 : 1.1);
const headY = (p) => HEAD_Y + (headScale(p) - 1) * 0.12;

/** What everybody wears, beyond the colours shared with the 2D view. */
const WEAR = {
  mia: { dress: true, collar: '#ffffff' },
  opa: { vest: '#7a6a4f', glasses: true, moustache: true },
  yusuf: { hood: true, beard: 0.4 },
  lena: { open: '#f4f1ea', slim: true },
  ben: { stripe: '#f8fafc' },
  oma: { skirt: true, glasses: true, slim: true, collar: '#f5ecff' },
  amara: { open: '#ffe8c2', slim: true },
  tom: { hood: true },
  linh: { stripe: '#fb923c' },
  karl: { scarf: '#1f4e8c', beard: 1 },
  driver: { shirt: '#eaf2fb', tie: '#b91c1c' }
};
const wear = (p) => (p.scarf ? { ...WEAR[p.id], scarf: p.scarf } : WEAR[p.id] || {});
/** Shapes are kept per person, and once more for the winter clothes. */
const keyOf = (p) => (p.scarf ? `${p.id}_winter` : p.id);

// ------------------------------------------------------------------ head

/** Point on the skull in the direction (nx, ny, nz); -z is the face. */
function skull(nx, ny, nz, child, grow = 1) {
  const jaw = ny < 0 ? 1 - (child ? 0.2 : 0.3) * (-ny) ** 1.7 : 1 - 0.05 * ny * ny;
  const back = nz > 0 ? 1.06 : ny < -0.2 ? 0.96 : 0.98;
  return [nx * 0.098 * jaw * (child ? 1.06 : 1) * grow, ny * (child ? 0.12 : 0.128) * grow, nz * 0.112 * back * grow - (ny < 0 ? ny * ny * 0.012 : 0)];
}
/** Point of the face at the height y and the distance x from the middle. */
function onFace(x, y, child, out = 0) {
  const ny = y / (child ? 0.12 : 0.128);
  const nx = x / skull(1, ny, 0, child)[0];
  const nz = -Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
  return [x, y, skull(nx, ny, nz, child)[2] - out];
}

function globe(k, seg, rows, at) {
  seg = corners(seg, 10);
  rows = corners(rows, 8);
  skin(k, Array.from({ length: rows + 1 }, (_, j) => {
    const t = Math.PI * (1 - j / rows);
    return Array.from({ length: seg }, (_u, i) => {
      const a = (i / seg) * Math.PI * 2;
      return at(Math.sin(t) * Math.sin(a), Math.cos(t), Math.sin(t) * Math.cos(a));
    });
  }), seg);
}

/** Hair, beard or cap: the skull a little bigger where `cover(nx, ny, nz)` is 1, hidden below the skin where it is 0. */
function shell(k, child, thick, color, cover, { seg = 22, rows = 14, wave = 0, top = null } = {}) {
  const [c0, c1] = [rgb(dark(color, 0.35)), rgb(top || light(color, 0.018))];
  globe(k, seg, rows, (nx, ny, nz) => {
    const a = Math.atan2(nx, nz);
    const strand = wave ? Math.sin(a * 11 + ny * 4) * 0.6 + Math.sin(a * 23 - ny * 7) * 0.4 : 0;
    const on = cover(nx, ny, nz);
    const t = Math.min(1, Math.max(0, 0.55 + ny * 0.45 + strand * 0.28));
    return [...skull(nx, ny, nz, child, 0.94 + on * (0.06 + thick + strand * wave)), [0, 1, 2].map((i) => c0[i] + (c1[i] - c0[i]) * t)];
  });
}

/** Head centre at the origin, neck below. */
function head(k, p, { fine = true } = {}) {
  const { hair, skin: tone, style } = p;
  const child = isChild(p);
  const w = wear(p);
  const old = p.id === 'opa' || p.id === 'oma';
  const s = headScale(p);
  k.at(0, 0, 0, new THREE.Matrix4().makeScale(s, s, s), () => {
    loft(k, [[-0.2, 0.056, 0.056, 0.022], [-0.13, 0.05, 0.052, 0.018], [-0.06, 0.052, 0.056, 0.012]], dark(tone, 0.1), { seg: 12, square: 2 });
    const [base, rosy, shade] = [rgb(tone), mix(tone, '#e2574c', 0.3), rgb(dark(tone, 0.13))];
    globe(k, fine ? 24 : 16, fine ? 18 : 12, (nx, ny, nz) => {
      const q = skull(nx, ny, nz, child);
      const cheek = Math.exp(-(((Math.abs(q[0]) - 0.055) / 0.022) ** 2) - ((q[1] + 0.036) / 0.02) ** 2) * (nz < 0 ? 1 : 0) * (child ? 1 : 0.7);
      const under = smooth(-0.6, -0.95, ny) * 0.8;
      return [...q, [0, 1, 2].map((i) => (base[i] + (rosy[i] - base[i]) * cheek) * (1 - under) + shade[i] * under)];
    });
    const eyeX = 0.037;
    const eyeY = child ? -0.004 : 0.01;
    for (const e of [-1, 1]) {
      // Ears
      k.ball('m', e * 0.099, -0.004, 0.012, 0.024, tone, { seg: 8, sx: 0.42, sy: 1.25 });
      k.ball('m', e * 0.105, -0.004, 0.006, 0.013, mix(tone, '#b04a3a', 0.25), { seg: 6, sx: 0.4, sy: 1.3 });
      // Eyes: white, iris, pupil, a spark of light, lid
      const [x, y, z] = onFace(e * eyeX, eyeY, child, -0.006);
      const big = child ? 1.16 : 1;
      k.ball('m', x, y, z, 0.0185 * big, '#fdfcf8', { seg: 10, sx: 1.1, sy: old ? 0.78 : 0.94, sz: 0.62 });
      k.ball('m', x - e * 0.001, y, z - 0.0072 * big, 0.0112 * big, { mia: '#4c86b8', lena: '#4c86b8', tom: '#5b8f6b', karl: '#5b8f6b' }[p.id] || '#5a3a22', { seg: 9, sz: 0.5 });
      k.ball('m', x - e * 0.001, y, z - 0.0114 * big, 0.0061 * big, '#14100e', { seg: 7, sz: 0.5 });
      k.ball('m', x + 0.003, y + 0.004, z - 0.0132 * big, 0.0027, '#ffffff', { seg: 5 });
      const lid = (dx) => onFace(e * eyeX + dx, eyeY + 0.0145 * big - Math.abs(dx) * 0.22, child, 0.0035);
      for (const [d0, d1] of [[-0.019, 0], [0, 0.019]]) rod(k, lid(d0 * big), lid(d1 * big), 0.0028, p.skin === '#8d5a3a' ? '#1c1310' : mix(tone, '#2a1a12', 0.72), 5);
      const brow = (dx, dy) => onFace(e * (eyeX + dx), eyeY + 0.034 + dy, child, 0.003);
      const bc = old ? '#b9b7b2' : dark(hair, 0.25);
      rod(k, brow(-0.018, 0.002), brow(0.003, 0.0065), 0.004, bc, 5);
      rod(k, brow(0.003, 0.0065), brow(0.022, -0.001), 0.004, bc, 5, 0.002);
      if (w.glasses) {
        const [gx, gy, gz] = onFace(e * eyeX, eyeY, child, 0.014);
        k.geom('m', new THREE.TorusGeometry(0.027, 0.0026, 5, 18), '#3a2f2a', new THREE.Matrix4().makeTranslation(gx, gy, gz));
        rod(k, [e * 0.063, eyeY, gz + 0.004], [e * 0.101, eyeY + 0.004, 0.01], 0.0024, '#3a2f2a', 5);
        if (e > 0) rod(k, [-0.011, eyeY + 0.004, gz], [0.011, eyeY + 0.004, gz], 0.0026, '#3a2f2a', 5);
      }
    }
    // Nose
    const nose = onFace(0, -0.024, child);
    const n = child ? 0.8 : 1;
    k.ball('m', 0, -0.006, onFace(0, -0.006, child)[2] + 0.004, 0.0105 * n, tone, { seg: 8, sy: 2, sz: 0.9 });
    k.ball('m', 0, -0.026, nose[2] - 0.004, 0.0128 * n, mix(tone, '#d9604a', 0.12), { seg: 9, sx: 0.95, sy: 0.85 });
    for (const e of [-1, 1]) k.ball('m', e * 0.0105 * n, -0.0285, nose[2] + 0.001, 0.0066 * n, mix(tone, '#d9604a', 0.12), { seg: 7 });
    // Friendly mouth: dark line with the lower lip below it
    const lip = (x, y0) => onFace(x, y0 + x * x * 11, child, 0.0015);
    const mw = child ? 0.03 : 0.034;
    const my = child ? -0.064 : -0.069;
    for (let i = -3; i < 3; i++) {
      rod(k, lip((i * mw) / 3, my), lip(((i + 1) * mw) / 3, my), 0.0036, mix(tone, '#7a2620', 0.8), 5);
      if (Math.abs(i + 0.5) < 2) rod(k, lip((i * mw) / 3, my - 0.0075), lip(((i + 1) * mw) / 3, my - 0.0075), 0.0052, mix(tone, '#c2473f', 0.5), 5);
    }
    if (w.moustache) for (const e of [-1, 1]) rod(k, onFace(e * 0.002, -0.046, child, 0.004), onFace(e * 0.034, -0.056, child, 0.002), 0.0085, hair, 7, 0.003);
    if (w.beard) {
      const full = w.beard === 1;
      shell(k, child, full ? 0.1 : 0.018, full ? hair : mix(tone, hair, 0.62), (nx, ny, nz) => smooth(-0.16, -0.3, ny - Math.max(0, Math.abs(nx) - 0.6) * 0.9)
        * smooth(0.35, 0.1, nz) * (1 - Math.exp(-((nx / 0.36) ** 2) - ((ny + 0.52) / 0.13) ** 2)), { wave: full ? 0.02 : 0 });
      if (full) for (const e of [-1, 1]) rod(k, onFace(e * 0.002, -0.046, child, 0.004), onFace(e * 0.036, -0.058, child, 0.003), 0.0085, hair, 7, 0.005);
    }

    // Hair line: forehead free, over the ears, down to the neck
    const line = (front, side, backLow) => (nx, ny, nz) => {
      const f = smooth(0.25, -0.55, nz);
      const limit = f * front + (1 - f) * (nz > 0.45 ? backLow : side);
      return smooth(limit - 0.06, limit + 0.1, ny + (nz < 0 ? Math.abs(nx) * -0.1 + Math.sin(nx * 9 + 1) * 0.035 : 0));
    };
    const knit = p.knit;
    const fringe = child ? 0.36 : style === 'long' ? 0.4 : 0.44;
    if (style === 'hat') shell(k, child, 0.05, hair, (nx, ny, nz) => (nz > -0.25 ? smooth(-0.55, -0.4, ny) * smooth(-0.3, -0.05, nz) : 0), { wave: 0.012 });
    else if (style === 'curly') {
      shell(k, child, knit ? 0.12 : 0.2, hair, line(0.52, 0.0, -0.5), { wave: knit ? 0.02 : 0.05 });
      for (let i = 0; i < 46; i++) {
        const y = 1 - (i / 46) * 1.25;
        const a = i * 2.4;
        const r = Math.sqrt(1 - y * y);
        const [nx, nz] = [Math.sin(a) * r, Math.cos(a) * r];
        if ((nz < -0.3 && y < 0.55) || (knit && y > 0.12)) continue;
        const [x, yy, z] = skull(nx, y, nz, child, 1.2);
        k.ball('m', x, yy, z, 0.03, i % 3 ? hair : light(hair, 0.025), { seg: 6 });
      }
    } else shell(k, child, style === 'short' ? 0.1 : 0.11, hair, line(fringe, style === 'short' ? 0.12 : 0.0, style === 'short' ? -0.42 : -0.6), { wave: 0.022 });
    if (style === 'long') {
      loft(k, [[-0.225, 0.062, 0.02, 0.085], [-0.17, 0.088, 0.034, 0.078], [-0.08, 0.1, 0.046, 0.066], [0.01, 0.102, 0.06, 0.05], [0.07, 0.085, 0.06, 0.035]], hair, { seg: 16 });
      for (const e of [-1, 1]) loft(k, [[-0.19, 0.012, 0.02, 0.026], [-0.12, 0.02, 0.032, 0.022], [-0.03, 0.021, 0.036, 0.016], [0.045, 0.012, 0.03, 0.01]], light(hair, 0.012), { seg: 8, x: e * 0.099 });
    }
    if (style === 'zopf') for (const e of [-1, 1]) {
      k.ball('m', e * 0.112, -0.02, 0.05, 0.017, '#ffffff', { seg: 7 });
      for (let i = 0; i < 4; i++) k.ball('m', e * (0.124 + i * 0.004), -0.045 - i * 0.034, 0.052 + (i % 2) * 0.006, 0.026 - i * 0.003, i % 2 ? hair : light(hair, 0.025), { seg: 8, sy: 0.95 });
    }
    if (style === 'bun') {
      k.ball('m', 0, 0.112, 0.082, 0.047, hair, { seg: 12, sy: 0.9, top: light(hair, 0.05) });
      k.ball('m', 0, 0.092, 0.07, 0.034, '#a855f7', { seg: 10, sy: 0.6 });
    }
    if (style === 'cap' || style === 'drivercap') {
      const c = style === 'cap' ? '#d9402b' : '#12395f';
      const peak = (y, col, len, slope) => {
        const rows = [0, 1].map((j) => Array.from({ length: 14 }, (_, i) => {
          const a = Math.PI * (0.5 + (i < 7 ? i / 6 : (13 - i) / 6));
          const out = i < 7 ? 1 : 1 + len;
          return [Math.sin(a) * 0.1 * (out > 1 ? 1.02 : 1), y + (j ? 0.007 : 0) - (out > 1 ? Math.max(0, -Math.cos(a)) * slope : 0), Math.cos(a) * 0.115 * (out > 1 && Math.cos(a) < -0.02 ? out : 1), rgb(col)];
        }));
        const flat = (row, up) => {
          for (let i = 0; i < 6; i++) {
            const q = [row[i], row[i + 1], row[12 - i], row[13 - i]].map((v) => v.slice(0, 3));
            k.quad('m', ...(up ? q : q.reverse()), col);
            k.quad('m', ...(up ? [...q].reverse() : [...q]), col);
          }
        };
        flat(rows[1], true);
        flat(rows[0], false);
      };
      if (style === 'cap') {
        shell(k, child, 0.13, c, (nx, ny) => smooth(0.3, 0.42, ny), { top: light(c, 0.02) });
        k.ball('m', 0, 0.137, 0.002, 0.01, dark(c, 0.2), { seg: 7 });
        peak(0.05, dark(c, 0.18), 0.68, 0.012);
      } else {
        loft(k, [[0.044, 0.108, 0.122], [0.082, 0.11, 0.124]], '#0b2742', { seg: 22, square: 2 });
        loft(k, [[0.082, 0.111, 0.125], [0.112, 0.138, 0.15, -0.006], [0.128, 0.128, 0.14, -0.006], [0.136, 0.05, 0.06, -0.004]], c, { seg: 22, square: 2 });
        peak(0.046, '#0b1a29', 0.5, 0.03);
        k.ball('m', 0, 0.098, -0.137, 0.014, '#ffd200', { seg: 8, sz: 0.5 });
      }
    }
    if (style === 'beanie' || knit) {
      const [hat, brim] = knit || ['#2456a6', '#ffd200'];
      const [b, g] = [knit ? 0.038 : 0.028, child ? 1.06 : 1];
      shell(k, child, 0.15, hat, (nx, ny) => smooth(0.26, 0.36, ny), { wave: 0.018 });
      loft(k, [[0.034, 0.112 * g, 0.126 * g, 0.002], [0.05, 0.118 * g, 0.132 * g, 0.002], [0.068, 0.112 * g, 0.127 * g, 0.002]], brim, { seg: 22, square: 2 });
      k.ball('m', 0, 0.13 + b, 0.004, b, brim, { seg: 9 });
    }
    if (style === 'hat') {
      loft(k, [[0.056, 0.165, 0.18], [0.062, 0.17, 0.186], [0.068, 0.16, 0.176]], '#57412c', { seg: 24, square: 2 });
      loft(k, [[0.066, 0.108, 0.122], [0.13, 0.1, 0.113], [0.158, 0.086, 0.1], [0.164, 0.05, 0.07]], '#6b5138', { seg: 22, square: 2 });
      loft(k, [[0.067, 0.111, 0.125], [0.088, 0.109, 0.123]], '#33251a', { seg: 22, square: 2 });
    }
  });
}

// ------------------------------------------------------------------ body and clothes

function torso(k, p) {
  const w = wear(p);
  const child = isChild(p);
  const c = w.vest || p.top;
  const [chest, waist, hip] = w.slim ? [0.158, 0.128, 0.156] : child ? [0.158, 0.15, 0.152] : [0.176, 0.154, 0.157];
  const flat = child ? 0.76 : 0.66;
  if (!w.dress) loft(k, [[0.78, 0.09, 0.075], [0.83, 0.143, 0.1], [0.9, 0.15, 0.106], [0.97, 0.138, 0.098]], p.legs, { seg: 16 });
  // Jumper or jacket with a hem, a chest and sloping shoulders
  loft(k, [
    [0.862, hip * 0.97, hip * 0.7, 0, dark(c, 0.16)], [0.872, hip + 0.008, hip * 0.73, 0, dark(c, 0.12)], [0.902, hip + 0.006, hip * 0.72, 0, dark(c, 0.12)], [0.908, hip + 0.01, hip * 0.74],
    [1.0, (hip + waist) / 2 + 0.004, waist * 0.74], [1.08, waist, waist * flat, 0], [1.18, (waist + chest) / 2, chest * flat, -0.003],
    [1.28, chest, chest * (flat + 0.02), -0.006], [1.35, chest * 1.05, chest * (flat - 0.02)], [1.392, chest * 0.98, chest * 0.52, 0.004], [1.422, chest * 0.7, chest * 0.46, 0.01], [1.442, 0.082, 0.07, 0.014], [1.462, 0.064, 0.062, 0.018]
  ], c, { seg: 20, square: 2.35 });
  loft(k, [[1.43, 0.071, 0.068, 0.017], [1.456, 0.07, 0.068, 0.017], [1.474, 0.063, 0.062, 0.019]], w.collar || dark(c, 0.2), { seg: 16, square: 2 });

  const front = (y) => { // z of the chest at height y, close to the middle
    const at = [[0.9, hip * 0.73], [1.0, waist * 0.74], [1.08, waist * flat], [1.18, chest * flat + 0.003], [1.28, chest * (flat + 0.02) + 0.006], [1.36, chest * (flat - 0.02)], [1.41, chest * 0.55 - 0.006], [1.45, 0.052]];
    let i = 0;
    while (i < at.length - 2 && y > at[i + 1][0]) i++;
    const t = Math.min(1, Math.max(0, (y - at[i][0]) / (at[i + 1][0] - at[i][0])));
    return -(at[i][1] + (at[i + 1][1] - at[i][1]) * t);
  };
  const strip = (x0, x1, col, out = 0.003, ys = [0.9, 1.0, 1.08, 1.18, 1.28, 1.36, 1.41, 1.445]) => {
    for (let i = 0; i + 1 < ys.length; i++) {
      const [a, b] = [ys[i], ys[i + 1]];
      const at = (x, y) => [x, y, front(y) - out + Math.abs(x) * 0.12];
      k.quad('m', at(x1, a), at(x0, a), at(x0, b), at(x1, b), col);
    }
  };
  if (w.open) { // jacket worn open over a light shirt
    strip(-0.034, 0.034, w.open);
    for (const e of [-1, 1]) strip(e > 0 ? 0.034 : -0.046, e > 0 ? 0.046 : -0.034, dark(c, 0.22), 0.006);
  } else if (w.shirt) { // uniform: white shirt, tie, lapels
    strip(-0.03, 0.03, w.shirt, 0.003, [1.18, 1.28, 1.36, 1.41, 1.452]);
    strip(-0.011, 0.011, w.tie, 0.007, [1.16, 1.28, 1.36, 1.41, 1.45]);
    strip(-0.004, 0.004, dark(c, 0.35), 0.003, [0.9, 1.0, 1.08, 1.18]);
    for (const y of [0.96, 1.06, 1.15]) k.ball('m', 0.012, y, front(y) - 0.003, 0.007, '#e8c14a', { seg: 6, sz: 0.5 });
    k.box('m', 0.085, 1.27, front(1.27) + 0.008, 0.05, 0.016, 0.01, '#f4f7fa', { bottom: true });
  } else if (w.vest) {
    strip(-0.024, 0.024, p.top, 0.003, [1.18, 1.28, 1.36, 1.41, 1.45]);
    strip(-0.003, 0.003, dark(c, 0.4), 0.003, [0.9, 1.0, 1.08, 1.18]);
    for (const y of [0.95, 1.03, 1.11]) k.ball('m', 0.01, y, front(y) - 0.003, 0.007, '#3b2f22', { seg: 6, sz: 0.5 });
  } else if (!w.stripe && !w.dress) strip(-0.0045, 0.0045, dark(c, 0.36), 0.003); // zip
  if (w.stripe) {
    const r = (y, f) => [y, f * 1.012, f * (flat + 0.012), -0.004];
    loft(k, [r(1.15, (waist + chest * 2) / 3), r(1.2, chest * 0.97)], w.stripe, { seg: 20, square: 2.35 });
  }
  if (w.hood) {
    loft(k, [[1.36, 0.05, 0.02, 0.105], [1.4, 0.096, 0.036, 0.1], [1.45, 0.1, 0.045, 0.078], [1.478, 0.07, 0.03, 0.066]], dark(c, 0.1), { seg: 14 });
    for (const e of [-1, 1]) rod(k, [e * 0.022, 1.435, front(1.435) - 0.003], [e * 0.026, 1.33, front(1.33) - 0.006], 0.0035, '#f4f1ea', 5);
  }
  if (w.scarf) {
    loft(k, [[1.43, 0.092, 0.088, 0.008], [1.455, 0.102, 0.097, 0.008], [1.49, 0.088, 0.085, 0.012]], w.scarf, { seg: 16, square: 2 });
    rod(k, [0.035, 1.45, front(1.45) - 0.022], [0.05, 1.23, front(1.23) - 0.016], 0.024, w.scarf, 6);
    rod(k, [0.05, 1.25, front(1.25) - 0.016], [0.05, 1.222, front(1.23) - 0.016], 0.026, '#ffd200', 6);
  }
  if (p.item === 'backpack') {
    const b = '#d9412c';
    loft(k, [[1.0, 0.1, 0.055, 0.175], [1.02, 0.122, 0.072, 0.178], [1.2, 0.122, 0.078, 0.18], [1.33, 0.108, 0.062, 0.165], [1.37, 0.06, 0.035, 0.15]], b, { seg: 16, square: 3.4 });
    loft(k, [[1.03, 0.08, 0.03, 0.245], [1.05, 0.092, 0.038, 0.245], [1.14, 0.09, 0.036, 0.245], [1.16, 0.075, 0.024, 0.24]], dark(b, 0.2), { seg: 14, square: 3.4 });
    for (const e of [-1, 1]) {
      const path = [[e * 0.088, 1.0, 0.1], [e * 0.112, 1.06, -0.075], [e * 0.1, 1.2, -0.118], [e * 0.09, 1.35, -0.112], [e * 0.082, 1.425, -0.035], [e * 0.08, 1.38, 0.11]];
      for (let i = 0; i + 1 < path.length; i++) rod(k, path[i], path[i + 1], 0.016, dark(b, 0.3), 6);
    }
  }
}

/** Dress of the little girl, skirt of the grandmother; open at the bottom so the legs can move. */
function skirt(k, p) {
  const w = wear(p);
  const c = w.dress ? p.top : p.legs;
  const low = w.dress ? 0.58 : 0.5;
  const wide = w.dress ? 0.25 : 0.19;
  const seg = 24;
  const ring = (y, r, f, col, inside) => Array.from({ length: seg }, (_, i) => {
    const a = ((inside ? -i : i) / seg) * Math.PI * 2;
    const fold = 1 + Math.sin(a * 8) * f;
    return [Math.sin(a) * r * fold, y, Math.cos(a) * r * fold * 0.86, rgb(col)];
  });
  const mid = low + (0.94 - low) * 0.5;
  skin(k, [ring(low, wide, 0.05, dark(c, 0.2)), ring(low + 0.02, wide, 0.05, c), ring(mid, (wide + 0.17) / 2, 0.025, c), ring(0.94, 0.152, 0, c)], seg);
  skin(k, [ring(low, wide * 0.98, 0.05, dark(c, 0.45), true), ring(0.9, 0.14, 0, dark(c, 0.45), true)], seg);
}

const bareLegs = (p) => wear(p).dress || wear(p).skirt;
function thigh(k, p) {
  const c = bareLegs(p) ? (p.id === 'mia' ? '#4338ca' : mix(p.skin, '#6b5a52', 0.35)) : p.legs;
  const t = bareLegs(p) ? 0.82 : 1;
  loft(k, [[0.05, 0.05 * t, 0.06 * t], [0, 0.075 * t, 0.082 * t], [-0.12, 0.074 * t, 0.08 * t], [-0.3, 0.06 * t, 0.063 * t], [-THIGH, 0.054 * t, 0.057 * t, -0.004], [-THIGH - 0.045, 0.036 * t, 0.038 * t, -0.002]], c, { seg: 12, square: 2 });
}
function shin(k, p) {
  const tights = bareLegs(p);
  const c = tights ? (p.id === 'mia' ? '#4338ca' : mix(p.skin, '#6b5a52', 0.35)) : p.legs;
  const t = tights ? 0.82 : 1;
  const hem = dark(c, 0.16);
  loft(k, [[0.04, 0.036 * t, 0.038 * t, 0], [0, 0.053 * t, 0.055 * t], [-0.12, 0.05 * t, 0.058 * t, 0.006], [-0.28, 0.043 * t, 0.047 * t, 0.004], ...(tights ? [[-0.42, 0.034, 0.037, 0.004]] : [[-0.385, 0.047, 0.055, 0.0], [-0.39, 0.05, 0.058, 0, hem], [-0.41, 0.05, 0.058, 0, hem]])], c, { seg: 12, square: 2 });
  // Shoe: sole, upper, laces
  const shoe = { mia: '#e11d74', ben: '#2563eb', linh: '#8b5cf6', yusuf: '#e5e7eb', karl: '#7a4a21', opa: '#4a3322', oma: '#6d3b4e', lena: '#f1f5f9' }[p.id] || '#2b2624';
  const sole = p.id === 'opa' || p.id === 'oma' || p.id === 'driver' ? '#1d1815' : '#f3f1ea';
  const y0 = -SHIN;
  k.at(0, y0, -0.045, new THREE.Matrix4().makeRotationX(-Math.PI / 2), () => {
    // Drawn lying down: the rings run from the heel to the toes
    loft(k, [[-0.105, 0.028, 0.012, 0.014], [-0.09, 0.04, 0.014, 0.014], [0.04, 0.045, 0.014, 0.014], [0.105, 0.04, 0.013, 0.014], [0.13, 0.022, 0.01, 0.014]], sole, { seg: 12, square: 2.6 });
    loft(k, [[-0.1, 0.03, 0.03, 0.055], [-0.085, 0.037, 0.045, 0.062], [-0.02, 0.041, 0.047, 0.062], [0.04, 0.043, 0.032, 0.046], [0.1, 0.037, 0.022, 0.036], [0.124, 0.02, 0.012, 0.028]], shoe, { seg: 12, square: 2.2 });
  });
  if (sole === '#f3f1ea') for (let i = 0; i < 3; i++) k.box('m', 0, y0 + 0.098 - i * 0.013, -0.06 - i * 0.018, 0.045, 0.006, 0.009, light(shoe, 0.6), { bottom: true });
}
function upperArm(k, p) {
  const c = p.top;
  loft(k, [[0.034, 0.02, 0.026], [0.02, 0.04, 0.046], [-0.02, 0.051, 0.056], [-0.08, 0.05, 0.054], [-0.2, 0.044, 0.046], [-UPPER, 0.041, 0.043], [-UPPER - 0.035, 0.028, 0.03]], c, { seg: 12, square: 2 });
}
/** `side` = 1: right thumb; the thumb points forwards. */
function foreArm(k, p, side = 1) {
  const c = p.top;
  const cuff = wear(p).shirt || dark(c, 0.2);
  loft(k, [[0.03, 0.028, 0.03], [0, 0.041, 0.043], [-0.1, 0.039, 0.041], [-0.19, 0.034, 0.036], [-0.195, 0.037, 0.039, 0, cuff], [-0.222, 0.036, 0.038, 0, cuff]], c, { seg: 12, square: 2 });
  const y = -FORE;
  const s = p.knit ? p.knit[0] : p.skin; // gloves match the hat
  loft(k, [[0.025 + y, 0.021, 0.024], [y - 0.02, 0.022, 0.033], [y - 0.06, 0.021, 0.037], [y - 0.075, 0.018, 0.033]], s, { seg: 10 });
  for (let i = 0; i < 4; i++) { // slightly bent fingers
    const z = -0.026 + i * 0.0172;
    const l = [0.034, 0.042, 0.04, 0.03][i];
    rod(k, [0, y - 0.068, z], [-side * 0.006, y - 0.068 - l * 0.55, z], 0.0088, s, 6);
    rod(k, [-side * 0.006, y - 0.066 - l * 0.55, z], [-side * 0.02, y - 0.068 - l, z], 0.0084, s, 6, 0.006);
  }
  rod(k, [-side * 0.004, y - 0.022, -0.026], [-side * 0.014, y - 0.062, -0.047], 0.0105, s, 6, 0.008);
}

/** In the left hand, origin = middle of the hand. */
function held(k, p) {
  const s = 1 / p.size;
  if (p.item === 'bag') {
    const c = p.id === 'oma' ? '#7c3f58' : '#b9743a';
    loft(k, [[-0.4, 0.045, 0.13], [-0.385, 0.056, 0.15], [-0.25, 0.05, 0.142], [-0.17, 0.028, 0.125]], c, { seg: 16, square: 4 });
    k.box('m', 0, -0.235, 0, 0.108, 0.012, 0.27, dark(c, 0.3), { bottom: true });
    k.ball('m', -0.057, -0.23, 0, 0.012, '#e8c14a', { seg: 7 });
    for (const x of [-0.022, 0.022]) for (const [a, b] of [[[-0.18, -0.08], [-0.05, -0.05]], [[-0.05, -0.05], [-0.01, 0]], [[-0.01, 0], [-0.05, 0.05]], [[-0.05, 0.05], [-0.18, 0.08]]]) rod(k, [x, ...a], [x * 0.5, ...b], 0.007, dark(c, 0.3), 5);
  } else if (p.item === 'cane') {
    const h = -(SHOULDER[1] - UPPER - FORE - HAND) + 0.03;
    rod(k, [0, h, -0.03], [0, 0.0, -0.02], 0.0105, '#7a4a21', 8);
    rod(k, [0, 0.005, 0.045], [0, 0.005, -0.06], 0.014, '#5f3817', 8);
    rod(k, [0, h, -0.03], [0, h + 0.03, -0.03], 0.0135, '#1d1815', 8);
  } else if (p.item === 'teddy') {
    const c = '#c58a4e';
    k.at(0, -0.02, -0.02, new THREE.Matrix4().makeScale(s, s, s), () => {
      k.ball('m', 0, -0.13, 0, 0.066, c, { seg: 11, sy: 1.15 });
      k.ball('m', 0, -0.13, -0.022, 0.05, '#e2b987', { seg: 9 });
      k.ball('m', 0, -0.025, 0, 0.055, c, { seg: 11 });
      k.ball('m', 0, -0.038, -0.045, 0.024, '#e2b987', { seg: 8 });
      k.ball('m', 0, -0.03, -0.068, 0.008, '#2a1c12', { seg: 6 });
      for (const e of [-1, 1]) {
        k.ball('m', e * 0.042, 0.02, 0.004, 0.021, '#a56d38', { seg: 8 });
        k.ball('m', e * 0.02, -0.014, -0.049, 0.0065, '#1a120c', { seg: 6 });
        k.ball('m', e * 0.066, -0.1, -0.01, 0.025, c, { seg: 7, sy: 1.6 });
        k.ball('m', e * 0.036, -0.2, -0.026, 0.028, c, { seg: 7, sz: 1.4 });
      }
    });
  } else if (p.item === 'balloon') {
    rod(k, [0, 0, 0], [0.05, 1.1, 0], 0.003, '#59626c', 4);
    k.ball('m', 0.05, 1.36, 0, 0.22, '#e8273c', { seg: 18, sy: 1.18, top: '#ff8290' });
    k.cyl('m', 0.05, 1.075, 0, 0.026, 0.006, 0.035, '#c41c30', 8);
    k.ball('m', -0.02, 1.47, -0.155, 0.032, '#ffd9dd', { seg: 8, sz: 0.4, sy: 1.6 });
  } else k.ball('m', 0, 0, 0, 0.001, p.skin, { seg: 4 });
}

const parts = (p) => cached(`p_${keyOf(p)}`, () => ({
  body: bake((k) => {
    torso(k, p);
    if (bareLegs(p)) skirt(k, p);
  }),
  head: bake((k) => head(k, p)),
  thigh: bake((k) => thigh(k, p)),
  shin: bake((k) => shin(k, p)),
  upper: bake((k) => upperArm(k, p)),
  fore: [-1, 1].map((s) => bake((k) => foreArm(k, p, s))),
  held: bake((k) => held(k, p))
}));

export class Person3D {
  constructor(spec, material = personMat) {
    this.spec = spec;
    const g = parts(spec);
    const mesh = (geo, x, y, z = 0) => {
      const m = new THREE.Mesh(geo, material);
      m.position.set(x, y, z);
      m.castShadow = true;
      return m;
    };
    this.root = new THREE.Group();
    this.inner = new THREE.Group();
    const wide = isChild(spec) ? 1.12 : 1; // children are sturdier than small grown-ups
    this.inner.scale.set(spec.size * wide, spec.size, spec.size * wide);
    this.root.add(this.inner);
    this.body = mesh(g.body, 0, 0);
    this.head = mesh(g.head, 0, headY(spec));
    this.body.add(this.head);
    this.legs = [-1, 1].map((s) => mesh(g.thigh, s * 0.078, HIP));
    this.shins = this.legs.map((l) => {
      const m = mesh(g.shin, 0, -THIGH);
      l.add(m);
      return m;
    });
    this.arms = [-1, 1].map((s) => mesh(g.upper, s * (wear(spec).slim ? 0.16 : SHOULDER[0]), SHOULDER[1]));
    this.fores = this.arms.map((a, i) => {
      const m = mesh(g.fore[i], 0, -UPPER);
      a.add(m);
      return m;
    });
    this.hands = this.fores.map((f) => {
      const h = new THREE.Group();
      h.position.y = -FORE - HAND;
      f.add(h);
      return h;
    });
    this.held = mesh(g.held, 0, 0);
    this.hands[0].add(this.held);
    this.body.add(...this.arms);
    this.inner.add(this.body, ...this.legs);
  }

  /** phase = walking phase in radians or null when standing */
  pose({ phase = null, wave = false, time = 0, jump = 0 } = {}) {
    const walking = phase !== null;
    const calm = time * 0.9 + this.spec.size * 30; // everybody breathes and looks round in their own rhythm
    const item = this.spec.item;
    let lowest = -Infinity;
    this.legs.forEach((leg, i) => {
      const a = walking ? phase + i * Math.PI : 0;
      const swing = walking ? Math.sin(a) * 0.46 + 0.04 : (i ? 0.03 : -0.02);
      const knee = walking ? 0.1 + Math.max(0, Math.cos(a - 0.25)) * 0.95 : 0.02; // bent while the foot travels forwards
      leg.rotation.x = swing;
      this.shins[i].rotation.x = -knee;
      lowest = Math.max(lowest, THIGH * Math.cos(swing) + SHIN * Math.cos(swing - knee));
    });
    const wavy = Math.sin(time * 9);
    this.arms.forEach((arm, i) => {
      const s = i ? 1 : -1;
      const swing = walking ? -Math.sin(phase + i * Math.PI) * (i === 0 && item !== 'none' && item !== 'backpack' ? 0.14 : 0.5) : 0.02;
      const up = wave && i === 1;
      arm.rotation.x = up ? 0.15 : swing + (i === 0 && item === 'cane' ? 0.12 : 0);
      arm.rotation.z = up ? 2.35 : s * (0.1 + (walking ? 0 : Math.sin(calm * 1.3) * 0.012));
      this.fores[i].rotation.x = up ? 0 : 0.18 + (walking ? 0.22 + Math.max(0, swing) * 0.7 : 0);
      this.fores[i].rotation.z = up ? 0.35 + wavy * 0.42 : s * -0.05;
    });
    // Whatever hangs from the hand hangs straight down.
    this.held.rotation.set(-this.arms[0].rotation.x - this.fores[0].rotation.x, 0, -this.arms[0].rotation.z - this.fores[0].rotation.z);
    // The hips are as high as the standing leg allows, so nobody sinks into the pavement.
    this.inner.position.y = jump + (walking ? (lowest - HIP) * this.spec.size : 0);
    this.body.rotation.set(walking ? -0.05 : 0, walking ? Math.sin(phase) * -0.09 : Math.sin(calm) * 0.05, 0);
    this.head.rotation.set(Math.sin(calm * 0.7) * 0.05 + (wave ? 0.06 : 0), walking ? Math.sin(phase) * 0.07 : Math.sin(calm) * 0.3, wave ? -0.08 : Math.sin(calm * 0.5) * 0.04);
  }

  /** Lifts the cup to the mouth; t = 0 (in front of the chest) .. 1 (drinking). */
  sip(t) {
    this.arms[1].rotation.set(0.55 + t * 0.55, 0, 0.06 - t * 0.2);
    this.fores[1].rotation.set(1.35 + t * 0.62, 0, -0.45);
    this.head.rotation.x = t * 0.16;
  }
}

/** Two bones from p to q (lengths a, b) with the joint pushed towards `side`. */
function joint(p, q, a, b, side) {
  const [vp, vq] = [new THREE.Vector3(...p), new THREE.Vector3(...q)];
  const d = vq.clone().sub(vp);
  const l = Math.min(d.length(), (a + b) * 0.999);
  d.normalize();
  const along = (a * a - b * b + l * l) / (2 * l);
  const out = new THREE.Vector3(...side);
  out.addScaledVector(d, -out.dot(d)).normalize();
  return vp.addScaledVector(d, along).addScaledVector(out, Math.sqrt(Math.max(0, a * a - along * along))).toArray();
}
function arm(k, p, s, from, to, side) {
  const elbow = joint(from, to, UPPER, FORE + HAND, side);
  hang(k, from, elbow, () => upperArm(k, p));
  hang(k, elbow, to, () => foreArm(k, p, s));
}

/** One mesh, sitting; origin = middle of the seat cushion. The driver holds the steering wheel. */
export const seatedGeometry = (p) => cached(`s_${keyOf(p)}`, () => bake((k) => {
  const s = new THREE.Matrix4().makeScale(p.size, p.size, p.size);
  const driver = p.id === 'driver';
  const base = 0.09 - 0.84; // the hips rest on the cushion
  const lean = new THREE.Matrix4().makeRotationX(driver ? -0.1 : 0.03);
  k.at(0, 0, 0, s, () => {
    k.at(0, base, 0.02, lean, () => {
      torso(k, p.item === 'backpack' ? { ...p, item: 'none' } : p);
      k.at(0, headY(p), 0, 0, () => head(k, p, { fine: driver }));
    });
    for (const q of [-1, 1]) {
      const hip = [q * 0.08, 0.1, 0.0];
      const knee = [q * (driver ? 0.13 : 0.1), 0.12, -THIGH + 0.01];
      hang(k, hip, knee, () => thigh(k, p));
      hang(k, knee, [knee[0], knee[1] - SHIN, knee[2] - (driver ? 0.16 : 0.02)], () => shin(k, p));
      const shoulder = new THREE.Vector3(q * (wear(p).slim ? 0.165 : 0.18), SHOULDER[1], 0).applyMatrix4(lean).add(new THREE.Vector3(0, base, 0.02)).toArray();
      arm(k, p, q, shoulder, driver ? [q * 0.21, 0.27, -0.53] : [q * 0.075, 0.215, -0.24], driver ? [q * 0.6, -1, 0] : [q, -0.3, 0.8]);
    }
    if (bareLegs(p)) { // skirt over the knees
      const c = wear(p).dress ? p.top : p.legs;
      k.at(0, 0.11, 0.09, new THREE.Matrix4().makeRotationX(-Math.PI / 2), () => loft(k, [[0, 0.16, 0.085], [0.2, 0.185, 0.095], [0.46, 0.2, 0.09], [0.52, 0.19, 0.075]], c, { seg: 18, square: 3 }));
    }
  });
}, p.id === 'driver' ? 1 : 0.62));

const duckGeometry = (baby) => cached(`duck_${baby}`, () => bake((k) => {
  const c = baby ? '#ffd029' : '#f7f4ec';
  const top = baby ? '#ffe680' : '#ffffff';
  k.ball('m', 0, 0.26, 0.02, 0.2, c, { seg: 12, sz: 1.42, sy: 0.92, top });
  k.ball('m', 0, 0.42, 0.29, 0.09, c, { seg: 7, sy: 1.2 });
  k.cyl('m', 0, 0.33, -0.2, 0.09, 0.07, 0.2, c, 9);
  k.ball('m', 0, 0.58, -0.22, 0.125, c, { seg: 11, top });
  k.ball('m', 0, 0.555, -0.36, 0.062, '#ff8a14', { seg: 7, sy: 0.42, sz: 1.35 });
  for (const s of [-1, 1]) {
    k.ball('m', s * 0.086, 0.61, -0.3, 0.02, '#1c252e', { seg: 5 });
    k.ball('m', s * 0.185, 0.28, 0.05, 0.13, mix(c, '#8a7a50', 0.18), { seg: 8, sx: 0.3, sz: 1.35, sy: 0.75 });
    k.ball('m', s * 0.08, 0.025, -0.05, 0.065, '#ff8a14', { seg: 6, sy: 0.32, sz: 1.5 });
  }
}));

export function makeDuck(size) {
  const m = new THREE.Mesh(duckGeometry(size < 0.7), personMat);
  m.scale.setScalar(size * 1.6);
  m.castShadow = true;
  return m;
}

/** A cyclist: rear wheel at z = 0.52, front wheel at z = -0.52. They ride towards -z. */
const CRANK = { y: 0.3, z: 0.05, r: 0.155, x: 0.075 };
const SADDLE = [0.94, 0.25];
export class Cyclist3D {
  constructor(c, person) {
    this.root = new THREE.Group();
    const rider = { ...person, id: `rider${c.id}`, size: 1, knit: null, top: c.color, legs: '#2f4a68', style: person.style === 'long' ? 'long' : 'short', item: 'none' };
    const hip = [SADDLE[0] + 0.065, SADDLE[1] - 0.02];
    const lean = new THREE.Matrix4().makeRotationX(-0.34);
    const base = new THREE.Vector3(0, -0.86, 0).applyMatrix4(lean).add(new THREE.Vector3(0, hip[0], hip[1])).toArray();
    const geo = cached(`bike_${c.id}${person.scarf || ''}`, () => bake((k) => {
      const f = ['#1f8a45', '#b3262e', '#22506f'][c.id % 3];
      const steel = '#c9d2da';
      const bar = (a, b, r, col) => rod(k, [0, ...a], [0, ...b], r, col, 9);
      const [y, z] = [CRANK.y, CRANK.z];
      // Frame, fork, handlebar with grips
      for (const s of [-1, 1]) {
        rod(k, [s * 0.045, 0.345, 0.52], [s * 0.03, y, z], 0.011, f);
        rod(k, [s * 0.045, 0.345, 0.52], [s * 0.02, 0.8, 0.23], 0.009, f);
        rod(k, [s * 0.045, 0.345, -0.52], [s * 0.03, 0.72, -0.41], 0.012, steel);
        rod(k, [s * 0.05, 1.07, -0.35], [s * 0.255, 1.06, -0.22], 0.0115, steel);
        rod(k, [s * 0.255, 1.06, -0.22], [s * 0.27, 1.05, -0.11], 0.017, '#22282e');
      }
      bar([y, z], [0.74, -0.39], 0.02, f);
      bar([0.86, -0.37], [0.76, 0.22], 0.018, f);
      bar([y, z], [0.84, 0.235], 0.018, f);
      bar([0.7, -0.4], [0.93, -0.355], 0.022, f);
      bar([0.93, -0.355], [1.07, -0.34], 0.013, steel);
      bar([0.84, 0.235], [SADDLE[0] - 0.02, 0.255], 0.013, steel);
      rod(k, [-0.06, 1.07, -0.35], [0.06, 1.07, -0.35], 0.0115, steel);
      k.at(0, SADDLE[0] - 0.01, SADDLE[1], new THREE.Matrix4().makeRotationX(-Math.PI / 2), () => loft(k, [[-0.11, 0.05, 0.016], [-0.08, 0.08, 0.028], [0.0, 0.06, 0.024], [0.13, 0.02, 0.016], [0.15, 0.01, 0.008]], '#2b2118', { seg: 12 }));
      // Mudguards, chain guard, lamps, bell, carrier and basket
      const guard = (zz, from, to) => {
        for (let i = 0; i < 9; i++) {
          const [a, b] = [0, 1].map((q) => from + ((to - from) * (i + q)) / 9);
          const at = (w, q) => [w, 0.345 + Math.sin(q) * 0.375, zz - Math.cos(q) * 0.375];
          k.quad('m', at(-0.03, b), at(0.03, b), at(0.03, a), at(-0.03, a), dark(f, 0.1));
          k.quad('m', at(-0.03, a), at(0.03, a), at(0.03, b), at(-0.03, b), dark(f, 0.35));
        }
      };
      guard(0.52, 1.0, 3.3);
      guard(-0.52, 0.75, 2.9);
      k.at(0.055, 0.32, 0.27, new THREE.Matrix4().makeRotationZ(Math.PI / 2), () => k.box('m', 0, -0.006, 0.02, 0.09, 0.014, 0.52, '#20262c', { bottom: true }));
      k.cyl('m', 0, 0.8, -0.47, 0.03, 0.036, 0.05, '#2a3138', 10);
      k.ball('m', 0, 0.825, -0.5, 0.03, '#fff6cf', { seg: 9, sz: 0.6 });
      k.ball('m', 0, 0.7, 0.8, 0.022, '#e01e1e', { seg: 8 });
      k.ball('m', -0.13, 1.085, -0.3, 0.02, steel, { seg: 8 });
      k.box('m', 0, 0.735, 0.56, 0.13, 0.016, 0.38, '#3a4249', { bottom: true });
      for (const s of [-1, 1]) rod(k, [s * 0.055, 0.345, 0.53], [s * 0.055, 0.74, 0.64], 0.007, '#3a4249', 6);
      if (c.id % 2) {
        const [w, h, d, bz] = [0.32, 0.2, 0.22, -0.6];
        k.box('m', 0, 0.82, bz, w, h, d, '#a8713d', { top: '#5c3a1c', bottom: true });
        for (const q of [0.84, 0.9, 0.96]) k.box('m', 0, q, bz, w + 0.014, 0.018, d + 0.014, '#c08a50', { bottom: true });
        k.ball('m', -0.05, 1.03, bz, 0.05, '#e2452f', { seg: 8 });
        k.ball('m', 0.05, 1.035, bz + 0.02, 0.055, '#5aa845', { seg: 8 });
      }
      // Rider without the legs
      k.at(...base, lean, () => {
        torso(k, rider);
        const straight = new THREE.Matrix4().makeRotationX(0.3);
        k.at(0, headY(rider), -0.005, straight, () => {
          head(k, rider);
          // Helmet with vents and a strap
          const s = headScale(rider);
          k.at(0, 0, 0, new THREE.Matrix4().makeScale(s, s, s), () => {
            shell(k, false, 0.24, c.helmet, (nx, ny, nz) => smooth(0.26, 0.36, ny - nz * 0.08), { top: light(c.helmet, 0.06) });
            for (const x of [-0.042, 0, 0.042]) for (const [y0, z0, y1, z1] of [[0.112, -0.092, 0.15, -0.045], [0.157, 0.0, 0.142, 0.07]]) rod(k, [x, y0, z0], [x * 0.9, y1, z1], 0.0085, '#1f262d', 6);
            for (const e of [-1, 1]) rod(k, [e * 0.104, 0.04, 0.0], [e * 0.045, -0.118, -0.045], 0.0035, '#1f262d', 5);
          });
        });
      });
      for (const s of [-1, 1]) {
        const shoulder = new THREE.Vector3(s * 0.18, SHOULDER[1], 0).applyMatrix4(lean).add(new THREE.Vector3(...base)).toArray();
        arm(k, rider, s, shoulder, [s * 0.265, 1.085, -0.16], [s, -0.7, 0.2]);
      }
    }));
    const wheelGeo = cached('bikewheel', () => bake((k) => {
      k.geom('m', new THREE.TorusGeometry(0.325, 0.02, 8, 30).rotateY(Math.PI / 2), '#1b2027');
      k.geom('m', new THREE.TorusGeometry(0.302, 0.009, 6, 30).rotateY(Math.PI / 2), '#b9c3cb');
      rod(k, [-0.045, 0, 0], [0.045, 0, 0], 0.02, '#9aa5ae', 8);
      for (let i = 0; i < 12; i++) rod(k, [0, 0, 0], [0, Math.cos(i * 0.5236) * 0.3, Math.sin(i * 0.5236) * 0.3], 0.0028, '#c3ccd3', 3);
      k.box('m', 0, 0.2, 0, 0.012, 0.03, 0.07, '#ffb01f', { bottom: true }); // reflector: shows how fast the wheel turns
    }));
    const crankGeo = cached('bikecrank', () => bake((k) => {
      k.geom('m', new THREE.TorusGeometry(0.075, 0.008, 5, 22).rotateY(Math.PI / 2), '#aab4bd', new THREE.Matrix4().makeTranslation(0.045, 0, 0));
      for (const s of [-1, 1]) {
        rod(k, [s * 0.05, 0, 0], [s * 0.058, 0, -s * CRANK.r], 0.01, '#aab4bd', 6);
        rod(k, [s * 0.05, 0, -s * CRANK.r], [s * 0.125, 0, -s * CRANK.r], 0.012, '#22282e', 6);
      }
      rod(k, [-0.05, 0, 0], [0.05, 0, 0], 0.016, '#aab4bd', 8);
    }));
    const add = (g, to = this.root) => {
      const m = new THREE.Mesh(g, personMat);
      m.castShadow = true;
      to.add(m);
      return m;
    };
    add(geo);
    this.wheels = [0.52, -0.52].map((z) => {
      const w = add(wheelGeo);
      w.position.set(0, 0.345, z);
      return w;
    });
    this.crank = add(crankGeo);
    this.crank.position.set(0, CRANK.y, CRANK.z);
    const legs = cached(`bikelegs_${c.id}`, () => ({ thigh: bake((k) => thigh(k, rider)), shin: bake((k) => shin(k, rider)) }));
    this.hip = hip;
    this.legs = [-1, 1].map((s) => {
      const upper = add(legs.thigh);
      upper.position.set(s * 0.085, hip[0], hip[1]);
      const lower = add(legs.shin, upper);
      lower.position.y = -THIGH;
      return { upper, lower };
    });
  }

  /** `phase` grows by 1.5 per metre. Wheels and pedals turn forwards: at the top they move towards -z. */
  update(phase) {
    const turn = phase / 1.5 / 0.345;
    for (const w of this.wheels) w.rotation.x = -turn;
    const a = turn / 2.6;
    this.crank.rotation.x = -a;
    this.legs.forEach(({ upper, lower }, i) => {
      const [y, z] = pedalAt(a, i ? 1 : -1);
      // Sole on the pedal, knee forwards
      const [dy, dz] = [y + 0.012 - this.hip[0], z + 0.075 - this.hip[1]];
      const l = Math.min(Math.hypot(dy, dz), (THIGH + SHIN) * 0.998);
      const straight = Math.atan2(-dz, -dy);
      const open = Math.acos((THIGH * THIGH + l * l - SHIN * SHIN) / (2 * THIGH * l));
      const knee = Math.PI - Math.acos((THIGH * THIGH + SHIN * SHIN - l * l) / (2 * THIGH * SHIN));
      upper.rotation.x = straight + open;
      lower.rotation.x = -knee;
    });
  }
}

/** Height and z of a pedal after the crank has turned by `a`; side = 1 right, -1 left. */
export function pedalAt(a, side) {
  const z = -side * CRANK.r;
  return [CRANK.y + Math.sin(a) * z, CRANK.z + Math.cos(a) * z];
}
