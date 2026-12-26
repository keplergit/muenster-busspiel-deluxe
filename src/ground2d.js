/**
 * Road, cycle paths, pavement and grass of the side view. 24 m are painted once per look and then only copied,
 * so there can be as many stones, cracks and flowers as we like.
 */
import { pattern } from './assets.js';
import { circle, makeCanvas, vGrad } from './draw2d.js';
import { makeRng } from './rng.js';
import { isWinter, LOOK_2D } from './visualStyle.js';

export const TILE_M = 24;
let tile = null;

/** Y = heights of the bands in metres; everything above `Y.house + 0.6` or below -0.6 is not part of the tile. */
export function groundTile({ style, rain, pxm, deep, Y, ready }) {
  const key = [style, rain, pxm, deep.toFixed(3), ready].join('_');
  if (tile?.key === key) return tile;
  const top = Y.house + 0.6;
  const vm = pxm * deep; // pixels per metre into the depth
  const canvas = makeCanvas(TILE_M * pxm, (top + 0.6) * vm);
  const g = canvas.getContext('2d');
  const W = canvas.width;
  const look = LOOK_2D[style];
  const real = style === 'realistic';
  const winter = isWinter(style);
  const rnd = makeRng(real ? 41 : 17);
  const y = (m) => (top - m) * vm;
  const box = (from, to) => [0, y(to), W, y(from) - y(to) + 0.5];
  const fill = (from, to, colour) => {
    g.fillStyle = Array.isArray(colour) ? vGrad(g, y(to), y(from), ...colour) : colour;
    g.fillRect(...box(from, to));
  };
  /** Drawn twice at the seam, so that the tile repeats without a gap. */
  const wrapped = (x, r, fn) => {
    fn(x);
    if (x < r) fn(x + W);
    if (x > W - r) fn(x - W);
  };
  const specks = (from, to, count, size, colours) => {
    for (let i = 0; i < count; i++) {
      g.fillStyle = colours[(rnd() * colours.length) | 0];
      const s = size * pxm * (0.5 + rnd());
      g.fillRect(rnd() * W, y(from + rnd() * (to - from)), s * 1.5, s * deep * 0.6);
    }
  };
  const blots = (from, to, count, colours) => { // watercolour: big soft spots
    g.save();
    g.beginPath();
    g.rect(...box(from, to));
    g.clip();
    for (let i = 0; i < count; i++) {
      const cx = rnd() * W;
      const cy = y(from + rnd() * (to - from));
      const r = pxm * (0.6 + rnd() * 1.5);
      const colour = colours[i % colours.length];
      wrapped(cx, r, (x) => {
        g.fillStyle = colour;
        g.beginPath();
        g.ellipse(x, cy, r, r * 0.32, 0, 0, 7);
        g.fill();
      });
    }
    g.restore();
  };

  // ------------------------------------------------ meadow in front of the houses, far side of the road
  fill(Y.farWalk, top, rain ? look.lawnRain : look.lawn);
  fill(Y.farKerb + 0.42, Y.farWalk + 0.1, look.far);
  fill(Y.farKerb, Y.farKerb + 0.45, look.bike);
  fill(Y.farKerb - 0.12, Y.farKerb, look.curb[0]);
  fill(Y.road, Y.farKerb - 0.12, rain ? look.roadRain : look.road);
  fill(Y.road - 0.15, Y.road, look.curb);
  fill(Y.bike, Y.kerb, look.bike);
  fill(-0.6, Y.bike, look.walk);

  if (real) {
    const grass = pattern(g, 'tex-grass-n', 5, pxm);
    if (grass) {
      g.save();
      g.globalCompositeOperation = 'multiply';
      g.beginPath();
      g.rect(...box(Y.farWalk + 0.1, top));
      g.clip();
      g.scale(pxm, vm * 0.45);
      g.fillStyle = grass;
      g.fillRect(0, 0, TILE_M, 30);
      g.restore();
    }
    // Asphalt: grains, darker wheel tracks, repaired spots and a crack
    for (const m of [2.62, 3.35, 4.42, 5.05]) {
      g.fillStyle = vGrad(g, y(m + 0.2), y(m - 0.2), 'rgba(15,17,20,0)', 'rgba(15,17,20,.2)', 'rgba(15,17,20,0)');
      g.fillRect(0, y(m + 0.2), W, 0.4 * vm);
    }
    specks(Y.road, Y.farKerb - 0.15, 5200, 0.022, ['rgba(255,255,255,.10)', 'rgba(255,255,255,.05)', 'rgba(0,0,0,.16)', 'rgba(0,0,0,.09)']);
    for (const [x, m, w, h] of [[3.2, 2.55, 2.6, 0.5], [15, 4.35, 1.7, 0.6]]) {
      g.fillStyle = 'rgba(18,20,23,.3)';
      g.fillRect(x * pxm, y(m + h), w * pxm, h * vm);
      g.strokeStyle = 'rgba(10,10,12,.55)';
      g.lineWidth = Math.max(1, pxm * 0.03);
      g.strokeRect(x * pxm, y(m + h), w * pxm, h * vm);
    }
    g.strokeStyle = 'rgba(12,13,15,.4)';
    g.lineWidth = Math.max(0.8, pxm * 0.018);
    g.beginPath();
    for (let i = 0; i <= 12; i++) g[i ? 'lineTo' : 'moveTo']((8 + i * 0.35) * pxm, y(3 + Math.sin(i * 2.1) * 0.09 + i * 0.05));
    g.stroke();
    // Manhole cover
    g.fillStyle = 'rgba(25,27,30,.75)';
    g.beginPath();
    g.ellipse(20.5 * pxm, y(3.05), 0.38 * pxm, 0.15 * vm, 0, 0, 7);
    g.fill();
    g.strokeStyle = 'rgba(150,152,155,.35)';
    g.stroke();
    specks(Y.farKerb + 0.02, Y.farKerb + 0.42, 500, 0.02, ['rgba(255,220,200,.12)', 'rgba(0,0,0,.14)']);
  } else if (winter) {
    snowFloor({ g, W, y, Y, pxm, vm, rnd, blots, top });
  } else {
    blots(Y.farWalk + 0.2, top, 40, ['rgba(255,240,150,.12)', 'rgba(60,130,60,.10)']);
    blots(Y.road + 0.1, Y.farKerb - 0.2, 46, ['rgba(255,240,220,.07)', 'rgba(60,50,80,.06)']);
    // Tufts and flowers in the meadow
    for (let i = 0; i < 90; i++) {
      const x = rnd() * W;
      const m = Y.farWalk + 0.25 + rnd() * 1.1;
      g.strokeStyle = i % 2 ? 'rgba(70,120,50,.75)' : 'rgba(120,165,70,.9)';
      g.lineWidth = Math.max(1, pxm * 0.03);
      g.beginPath();
      for (const d of [-0.08, 0, 0.08]) {
        g.moveTo(x, y(m));
        g.lineTo(x + d * pxm, y(m) - pxm * (0.13 + rnd() * 0.08));
      }
      g.stroke();
      if (i % 3 === 0) circle(g, x + pxm * 0.05, y(m) - pxm * 0.2, Math.max(1.2, pxm * 0.05), ['#ff7f94', '#fff7e0', '#ffcf45', '#b38ae0'][(i / 3) % 4]);
    }
  }

  // ------------------------------------------------ markings and stones
  g.fillStyle = look.line;
  g.globalAlpha = real ? 0.86 : 0.95;
  const lineH = Math.max(2, 0.1 * pxm);
  for (let m = 1.5; m < TILE_M; m += 6) g.fillRect(m * pxm, y(Y.centre + 0.05), 3 * pxm, lineH);
  g.globalAlpha = 1;

  const slab = 1; // 1 m, two rows
  const rows = [[-0.6, 0.55], [0.55, Y.bike]];
  rows.forEach(([a, b], row) => {
    for (let m = 0; m < TILE_M; m += slab) {
      const x = (m + row * 0.5) * pxm;
      const tone = rnd();
      g.fillStyle = tone > 0.5 ? `rgba(255,255,255,${(tone - 0.5) * (real ? 0.16 : 0.3)})` : `rgba(${real ? '20,20,30' : '150,90,40'},${(0.5 - tone) * 0.2})`;
      wrapped(x, slab * pxm, (q) => g.fillRect(q, y(b), slab * pxm, y(a) - y(b)));
    }
  });
  g.strokeStyle = look.walkJoint;
  g.lineWidth = Math.max(1, pxm * (real ? 0.022 : 0.034));
  g.beginPath();
  rows.forEach(([a, b], row) => {
    for (let m = 0; m < TILE_M; m += slab) {
      g.moveTo((m + row * 0.5) * pxm, y(b));
      g.lineTo((m + row * 0.5) * pxm, y(a));
    }
  });
  g.moveTo(0, y(0.55));
  g.lineTo(W, y(0.55));
  g.stroke();
  if (winter) footprints({ g, y, Y, pxm, vm, rnd });
  // Red bricks of the cycle path, two rows; kerb stones of 1 m
  g.strokeStyle = real ? 'rgba(50,12,6,.3)' : 'rgba(120,40,24,.32)';
  g.beginPath();
  const mid = (Y.kerb + Y.bike) / 2;
  for (let m = 0; m < TILE_M; m += 0.4) {
    g.moveTo(m * pxm, y(Y.kerb));
    g.lineTo(m * pxm, y(mid));
    g.moveTo((m + 0.2) * pxm, y(mid));
    g.lineTo((m + 0.2) * pxm, y(Y.bike));
  }
  g.moveTo(0, y(mid));
  g.lineTo(W, y(mid));
  g.stroke();
  g.strokeStyle = 'rgba(60,55,50,.45)';
  g.beginPath();
  for (let m = 0; m < TILE_M; m += 1) {
    g.moveTo(m * pxm, y(Y.road));
    g.lineTo(m * pxm, y(Y.road - 0.15));
  }
  g.stroke();
  if (real) {
    specks(-0.6, Y.bike, 2600, 0.016, ['rgba(255,255,255,.14)', 'rgba(0,0,0,.1)']);
    // The kerb throws a small shadow on the road
    g.fillStyle = 'rgba(0,0,0,.28)';
    g.fillRect(0, y(Y.farKerb - 0.12), W, 0.07 * vm);
  } else {
    // Pen lines along every edge, a little shaky
    g.strokeStyle = look.ink;
    g.lineWidth = Math.max(1, pxm * 0.032);
    for (const m of [Y.farWalk + 0.1, Y.farKerb, Y.farKerb - 0.12, Y.road, Y.road - 0.15, Y.bike]) {
      g.beginPath();
      for (let i = 0; i <= 96; i++) g[i ? 'lineTo' : 'moveTo']((i / 96) * W, y(m) + Math.sin((i / 96) * Math.PI * 22 + m * 5) * pxm * 0.012);
      g.stroke();
    }
  }
  if (rain && !winter) {
    // Puddles mirror the sky
    for (let i = 0; i < 7; i++) {
      const x = ((i + rnd() * 0.6) / 7) * W;
      const m = i % 3 === 2 ? 0.2 + rnd() * 0.6 : 2.5 + rnd() * 2.6;
      const r = pxm * (0.7 + rnd() * 0.7);
      wrapped(x, r, (q) => {
        g.fillStyle = real ? 'rgba(176,192,204,.5)' : 'rgba(205,228,238,.62)';
        g.beginPath();
        g.ellipse(q, y(m), r, 0.13 * vm, 0, 0, 7);
        g.fill();
        g.fillStyle = 'rgba(255,255,255,.4)';
        g.beginPath();
        g.ellipse(q - r * 0.25, y(m) - 0.03 * vm, r * 0.4, 0.03 * vm, 0, 0, 7);
        g.fill();
      });
    }
  }
  tile = { key, canvas, top, bottom: look.walk };
  return tile;
}

/** Snow on road, cycle paths and meadow. The wheels keep their tracks free, so everybody sees where the road is. */
function snowFloor({ g, W, y, Y, pxm, vm, rnd, blots, top }) {
  blots(Y.farWalk + 0.2, top, 40, ['rgba(150,178,216,.16)', 'rgba(255,255,255,.5)', 'rgba(255,236,206,.14)']);
  // Bands of trodden snow between the tracks, with wavy edges that meet at the seam
  const band = (m, half, colour, seed) => {
    const wave = (t, k) => (Math.sin(t * Math.PI * 2 * 5 + seed) * 0.5 + Math.sin(t * Math.PI * 2 * 13 + seed * 3 + k) * 0.35 + Math.sin(t * Math.PI * 2 * 29 + k * 2) * 0.2) * 0.075;
    g.fillStyle = colour;
    g.beginPath();
    const n = 160;
    for (let i = 0; i <= n; i++) g[i ? 'lineTo' : 'moveTo']((i / n) * W, y(m + half + wave(i / n, 1)));
    for (let i = n; i >= 0; i--) g.lineTo((i / n) * W, y(m - half + wave(i / n, 4)));
    g.fill();
  };
  for (const [m, half] of [[Y.road + 0.1, 0.17], [3.0, 0.16], [3.95, 0.34], [4.76, 0.14], [Y.farKerb - 0.2, 0.13]]) {
    band(m, half + 0.045, 'rgba(176,194,220,.75)', m * 7);
    band(m + 0.02, half, 'rgba(247,250,254,.92)', m * 7);
  }
  // The cycle paths are half swept
  blots(Y.bike + 0.02, Y.kerb, 30, ['rgba(250,252,255,.8)', 'rgba(226,236,248,.7)']);
  blots(Y.farKerb + 0.04, Y.farKerb + 0.4, 16, ['rgba(250,252,255,.75)', 'rgba(226,236,248,.6)']);
  band(Y.kerb - 0.02, 0.1, '#fafcff', 3);
  // Last tufts of grass look out of the snow, and there it glitters
  for (let i = 0; i < 26; i++) {
    const x = pxm * 0.3 + rnd() * (W - pxm * 0.6);
    const at = y(Y.farWalk + 0.25 + rnd() * 1.1);
    g.strokeStyle = 'rgba(134,140,104,.75)';
    g.lineWidth = Math.max(1, pxm * 0.028);
    g.beginPath();
    for (const d of [-0.07, 0, 0.07]) {
      g.moveTo(x, at);
      g.lineTo(x + d * pxm, at - pxm * (0.1 + rnd() * 0.07));
    }
    g.stroke();
  }
  for (let i = 0; i < 60; i++) circle(g, rnd() * W, y(Y.farWalk + 0.15 + rnd() * 1.3), Math.max(0.8, pxm * 0.02), '#ffffff');
}

/** Boots and birds have walked along the pavement. */
function footprints({ g, y, Y, pxm, vm, rnd }) {
  const mark = (x, m, r) => {
    g.fillStyle = 'rgba(122,146,186,.42)';
    g.beginPath();
    g.ellipse(x * pxm, y(m), r * pxm, r * 0.42 * vm, 0, 0, 7);
    g.fill();
  };
  for (const [m, from, to, step] of [[0.86, 0.4, 23.6, 0.62], [0.2, 3, 17, 0.55]]) {
    for (let x = from, i = 0; x < to; x += step, i++) {
      const line = m + Math.sin(x * 0.52) * 0.09 + (i % 2 ? 0.055 : -0.055);
      mark(x, line, 0.1);
      mark(x - 0.13, line, 0.055);
    }
  }
  g.strokeStyle = 'rgba(110,134,176,.55)';
  g.lineWidth = Math.max(1, pxm * 0.02);
  g.beginPath();
  for (let i = 0; i < 16; i++) {
    const [x, m] = [(18.4 + i * 0.27) * pxm, 0.34 + Math.sin(i * 0.7) * 0.1 + rnd() * 0.03];
    for (const d of [-0.045, 0, 0.045]) {
      g.moveTo(x, y(m));
      g.lineTo(x + 0.09 * pxm, y(m + d));
    }
  }
  g.stroke();
}
