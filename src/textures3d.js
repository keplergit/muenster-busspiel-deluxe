/** All surfaces of the 3D world, painted at start-up. Colours are multiplied with the vertex colours. */
import * as THREE from 'three';
import { circle, fillRR, FONT, makeCanvas, poly, vGrad } from './draw2d.js';
import { makeRng } from './rng.js';

export function toTexture(canvas, { repeat = false, aniso = 8 } = {}) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function paint(w, h, fn) {
  const c = makeCanvas(w, h);
  fn(c.getContext('2d'), w, h);
  return c;
}

const speckle = (g, w, h, n, seed, size, colors) => {
  const rnd = makeRng(seed);
  for (let i = 0; i < n; i++) {
    g.fillStyle = colors[(rnd() * colors.length) | 0];
    const s = size * (0.4 + rnd());
    g.fillRect(rnd() * w, rnd() * h, s, s);
  }
};

/** 2 x 2 m of brick work. */
export const brickCanvas = () => paint(512, 512, (g, w, h) => {
  g.fillStyle = '#f2ece2';
  g.fillRect(0, 0, w, h);
  const rnd = makeRng(4);
  const rows = 20;
  const bh = h / rows;
  const bw = w / 7;
  for (let r = 0; r < rows; r++) {
    for (let i = -1; i < 8; i++) {
      const v = 178 + rnd() * 52;
      g.fillStyle = `rgb(${v + 8},${v - 4},${v - 10})`;
      const x = i * bw + (r % 2 ? bw / 2 : 0);
      g.fillRect(x + 2, r * bh + 2, bw - 4, bh - 4);
      if (i === -1) g.fillRect(x + 7 * bw + 2, r * bh + 2, bw - 4, bh - 4); // same brick at both ends = no seam
    }
  }
});

/** 2 x 2 m of roof tiles. */
export const roofCanvas = () => paint(512, 512, (g, w, h) => {
  const rnd = makeRng(9);
  const rows = 8;
  const cols = 10;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const v = 195 + rnd() * 45;
      const x = (c * w) / cols;
      const y = (r * h) / rows;
      const grad = g.createLinearGradient(x, 0, x + w / cols, 0);
      grad.addColorStop(0, `rgb(${v * 0.62},${v * 0.62},${v * 0.62})`);
      grad.addColorStop(0.35, `rgb(${v},${v},${v})`);
      grad.addColorStop(1, `rgb(${v * 0.76},${v * 0.76},${v * 0.76})`);
      g.fillStyle = grad;
      g.fillRect(x, y, w / cols + 1, h / rows + 1);
      g.fillStyle = 'rgba(0,0,0,.34)';
      g.fillRect(x, y + h / rows - 7, w / cols + 1, 7);
    }
  }
});

/** 4 x 4 m of asphalt. */
export const asphaltCanvas = () => paint(512, 512, (g, w, h) => {
  g.fillStyle = '#c9c9c9';
  g.fillRect(0, 0, w, h);
  speckle(g, w, h, 9000, 3, 3.4, ['#bdbdbd', '#d8d8d8', '#b2b2b2', '#e4e4e4']);
});

/** 2 x 2 m of paving. */
export const pavingCanvas = () => paint(512, 512, (g, w, h) => {
  g.fillStyle = '#a9a69e';
  g.fillRect(0, 0, w, h);
  const rnd = makeRng(12);
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      const v = 222 + rnd() * 30;
      fillRR(g, (c * w) / 4 + 3, (r * h) / 4 + 3, w / 4 - 6, h / 4 - 6, 7, `rgb(${v},${v - 1},${v - 5})`);
    }
  }
  speckle(g, w, h, 2200, 6, 3, ['rgba(0,0,0,.06)', 'rgba(255,255,255,.12)']);
});

/** 14 x 14 m of lawn with daisies. */
export const grassCanvas = () => paint(1024, 1024, (g, w, h) => {
  g.fillStyle = '#6cae4c';
  g.fillRect(0, 0, w, h);
  const rnd = makeRng(33);
  const wrap = (x, y, r, fn) => {
    for (const dx of [-w, 0, w]) for (const dy of [-h, 0, h]) if (x + dx > -r && x + dx < w + r && y + dy > -r && y + dy < h + r) fn(x + dx, y + dy);
  };
  for (let i = 0; i < 46; i++) {
    const r = 60 + rnd() * 120;
    const col = rnd() > 0.5 ? '130,196,86' : '78,146,62';
    wrap(rnd() * w, rnd() * h, r, (x, y) => {
      const s = g.createRadialGradient(x, y, 0, x, y, r);
      s.addColorStop(0, `rgba(${col},.42)`);
      s.addColorStop(1, `rgba(${col},0)`);
      g.fillStyle = s;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    });
  }
  for (let i = 0; i < 9000; i++) {
    g.strokeStyle = ['rgba(150,214,100,.34)', 'rgba(58,120,46,.34)', 'rgba(190,230,130,.2)'][i % 3];
    g.lineWidth = 1.6;
    const x = rnd() * w;
    const y = rnd() * h;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + (rnd() - 0.5) * 6, y - 5 - rnd() * 8);
    g.stroke();
  }
  for (let i = 0; i < 90; i++) {
    const x = 10 + rnd() * (w - 20);
    const y = 10 + rnd() * (h - 20);
    if (i % 4) {
      for (let a = 0; a < 6; a++) circle(g, x + Math.cos(a) * 3.6, y + Math.sin(a) * 3.6, 2.4, '#ffffff');
      circle(g, x, y, 2.4, '#ffd23c');
    } else circle(g, x, y, 4, '#ffd93b');
  }
});

/** Window atlas: 4 columns x 2 rows. Returns [picture by day, glow at night]. */
export const WIN = { window: 0, windowDark: 1, wide: 2, wideDark: 3, door: 4, shop: 5, office: 6, church: 7 };
export function windowCanvases() {
  const S = 256;
  const day = makeCanvas(S * 4, S * 2);
  const glow = makeCanvas(S * 4, S * 2);
  const g = day.getContext('2d');
  const l = glow.getContext('2d');
  l.fillStyle = '#000000';
  l.fillRect(0, 0, S * 4, S * 2);

  const cell = (i, fn) => {
    for (const c of [g, l]) {
      c.save();
      c.translate((i % 4) * S, Math.floor(i / 4) * S);
      c.beginPath();
      c.rect(0, 0, S, S);
      c.clip();
    }
    fn();
    g.restore();
    l.restore();
  };
  const glass = (x, y, w, h, lit) => {
    g.fillStyle = vGrad(g, y, y + h, '#5b86a3', '#b5d6e6');
    g.fillRect(x, y, w, h);
    poly(g, [[x + w * 0.1, y + h], [x + w * 0.55, y], [x + w * 0.8, y], [x + w * 0.35, y + h]], 'rgba(255,255,255,.22)');
    if (lit) {
      l.fillStyle = vGrad(l, y, y + h, '#ffcf7a', '#ffb452');
      l.fillRect(x, y, w, h);
    }
  };
  const curtains = (x, y, w, h, lit) => {
    for (const [c, col] of [[g, 'rgba(255,252,244,.86)'], [l, lit ? 'rgba(255,236,190,.9)' : 'rgba(0,0,0,0)']]) {
      poly(c, [[x, y], [x + w * 0.32, y], [x + w * 0.13, y + h], [x, y + h]], col);
      poly(c, [[x + w, y], [x + w * 0.68, y], [x + w * 0.87, y + h], [x + w, y + h]], col);
    }
  };
  const frame = (x, y, w, h, t, bars, cross) => {
    for (const [c, col] of [[g, '#fbfaf5'], [l, '#000000']]) {
      c.fillStyle = col;
      c.fillRect(x, y, w, t);
      c.fillRect(x, y + h - t, w, t);
      c.fillRect(x, y, t, h);
      c.fillRect(x + w - t, y, t, h);
      for (let i = 1; i < bars; i++) c.fillRect(x + (w * i) / bars - t * 0.35, y, t * 0.7, h);
      if (cross) c.fillRect(x, y + h * cross - t * 0.3, w, t * 0.6);
    }
  };
  for (const lit of [true, false]) {
    cell(lit ? WIN.window : WIN.windowDark, () => {
      glass(0, 0, S, S, lit);
      curtains(16, 16, S - 32, S - 32, lit);
      frame(0, 0, S, S, 20, 2, 0.34);
    });
    cell(lit ? WIN.wide : WIN.wideDark, () => {
      glass(0, 0, S, S, lit);
      curtains(12, 12, S - 24, S - 24, lit);
      frame(0, 0, S, S, 13, 3, 0);
    });
  }
  cell(WIN.door, () => {
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, S, S);
    g.strokeStyle = 'rgba(0,0,0,.28)';
    g.lineWidth = 7;
    g.strokeRect(12, 8, S - 24, S - 8);
    g.strokeRect(48, 150, S - 96, 82);
    glass(58, 34, S - 116, 88, true);
    frame(52, 28, S - 104, 100, 8, 2, 0);
    circle(g, S - 40, 142, 9, '#ffd98a');
  });
  cell(WIN.shop, () => {
    glass(0, 0, S, S, true);
    for (const [i, c] of ['#e2452f', '#ffd21f', '#42c06a', '#38a8f0', '#f08ab6'].entries()) fillRR(g, 20 + i * 45, 158 + (i % 2) * 16, 36, 60, 8, c);
    g.fillStyle = '#8a5a34';
    g.fillRect(0, 226, S, 30);
    frame(0, 0, S, S, 12, 2, 0);
  });
  cell(WIN.office, () => {
    glass(0, 0, S, S, true);
    frame(0, 0, S, S, 7, 4, 0.5);
  });
  cell(WIN.church, () => {
    g.fillStyle = '#6d6a63';
    g.fillRect(0, 0, S, S);
    const cols = ['#d4473d', '#e9b53a', '#3b7fc4', '#4a9b62', '#8b5bb5'];
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 4; x++) {
        const col = cols[(x * 3 + y * 2) % 5];
        g.fillStyle = col;
        l.fillStyle = col;
        g.fillRect(18 + x * 56, 10 + y * 30, 50, 25);
        l.fillRect(18 + x * 56, 10 + y * 30, 50, 25);
      }
    }
  });
  return [day, glow];
}
/** uv rectangle of a window cell */
export function winUv(i) {
  const e = 0.004;
  const u = (i % 4) / 4;
  const v = i < 4 ? 0.5 : 0;
  return [u + e, v + e, u + 0.25 - e, v + 0.5 - e];
}

/** Signs that appear again and again, as atlas rows. */
const SIGN_ROWS = [
  ['hbf', 'HAUPTBAHNHOF', '#2b3a47', '#ffffff'], ['station', 'BAHNHOF', '#17508c', '#ffffff'], ['bakery', 'BÄCKEREI', '#f7e2b4', '#8a3d17'],
  ['school', 'SCHULE', '#ffd21f', '#17324d'], ['idenbrock', 'EINKAUFEN', '#c8352b', '#ffffff'], ['charger', 'BUS-DEPOT', '#0a66b7', '#ffffff'],
  ['wc', 'WC', '#1b7fd1', '#ffffff'], ['cocoa', 'KAKAO', '#7a4a21', '#ffe9c4']
];
export const signUv = {};
export function signCanvas() {
  const c = makeCanvas(1024, 1024);
  const g = c.getContext('2d');
  // Left upper corner: the round H and the pedestrian sign
  circle(g, 128, 128, 126, '#0f7a3c');
  circle(g, 128, 128, 108, '#ffd200');
  g.fillStyle = '#0f7a3c';
  g.font = `900 176px ${FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('H', 128, 136);
  signUv.h = [0, 0.75, 0.25, 1];
  fillRR(g, 262, 6, 244, 244, 24, '#ffffff');
  fillRR(g, 272, 16, 224, 224, 18, '#1a5fb4');
  poly(g, [[384, 44], [476, 212], [292, 212]], '#ffffff');
  circle(g, 386, 98, 12, '#1c252e');
  g.strokeStyle = '#1c252e';
  g.lineWidth = 11;
  g.lineCap = 'round';
  for (const [a, b] of [[[386, 118], [382, 156]], [[382, 156], [364, 196]], [[382, 156], [404, 194]], [[386, 124], [366, 146]], [[386, 124], [408, 142]]]) {
    g.beginPath();
    g.moveTo(...a);
    g.lineTo(...b);
    g.stroke();
  }
  signUv.zebra = [0.25, 0.75, 0.5, 1];
  fillRR(g, 520, 8, 240, 240, 16, '#f7f5ee');
  g.fillStyle = '#17324d';
  for (let i = 0; i < 9; i++) g.fillRect(544, 40 + i * 22, i % 3 ? 190 : 120, 9);
  signUv.plan = [0.508, 0.758, 0.742, 0.992];
  SIGN_ROWS.forEach(([key, text, bg, fg], i) => {
    const y = 256 + i * 96;
    fillRR(g, 4, y + 3, 1016, 90, 14, bg);
    g.fillStyle = fg;
    g.font = `900 68px ${FONT}`;
    g.fillText(text, 512, y + 52, 980);
    signUv[key] = [0.004, 1 - (y + 93) / 1024, 0.996, 1 - (y + 3) / 1024];
  });
  return c;
}

/** Blue name board of one stop. */
export const stopNameCanvas = (name) => paint(1024, 128, (g, w, h) => {
  g.fillStyle = '#17508c';
  g.fillRect(0, 0, w, h);
  circle(g, 70, h / 2, 52, '#0f7a3c');
  circle(g, 70, h / 2, 44, '#ffd200');
  g.textBaseline = 'middle';
  g.textAlign = 'center';
  g.fillStyle = '#0f7a3c';
  g.font = `900 70px ${FONT}`;
  g.fillText('H', 70, h / 2 + 4);
  g.fillStyle = '#ffffff';
  g.font = `900 76px ${FONT}`;
  g.fillText(name, 580, h / 2 + 5, 850);
});

/** LED text of the bus. */
export function ledCanvas(w, h, parts) {
  return paint(w, h, (g) => {
    g.fillStyle = '#05080c';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#ffb52e';
    g.textBaseline = 'middle';
    for (const [text, x, width, size, align = 'left'] of parts) {
      g.font = `900 ${size}px ${FONT}`;
      g.textAlign = align;
      g.fillText(text, x, h / 2 + size * 0.06, width);
    }
    g.fillStyle = 'rgba(5,8,12,.28)';
    for (let x = 0; x < w; x += 4) g.fillRect(x, 0, 1, h);
    for (let y = 0; y < h; y += 4) g.fillRect(0, y, w, 1);
  });
}

/** Soft white dot for light pools and halos. */
export const glowCanvas = () => paint(128, 128, (g) => {
  const s = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  s.addColorStop(0, 'rgba(255,255,255,1)');
  s.addColorStop(0.25, 'rgba(255,255,255,.55)');
  s.addColorStop(0.6, 'rgba(255,255,255,.16)');
  s.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = s;
  g.fillRect(0, 0, 128, 128);
});

export const cloudCanvas = (seed) => paint(512, 256, (g, w, h) => {
  const rnd = makeRng(seed);
  for (let layer = 0; layer < 2; layer++) {
    for (let i = 0; i < 26; i++) {
      const t = rnd();
      const x = w * (0.16 + t * 0.68);
      const hump = Math.sin(t * Math.PI);
      const r = 20 + hump * 52 * (0.5 + rnd() * 0.6);
      const y = h * 0.68 - rnd() * hump * 78;
      const s = g.createRadialGradient(x, y, r * 0.15, x, y, r);
      const c = layer ? '255,255,255' : '208,222,236';
      s.addColorStop(0, `rgba(${c},.9)`);
      s.addColorStop(0.62, `rgba(${c},.6)`);
      s.addColorStop(1, `rgba(${c},0)`);
      g.fillStyle = s;
      g.beginPath();
      g.arc(x, y + (layer ? -8 : 10), r, 0, 7);
      g.fill();
    }
  }
});

/** The horizon all around: woods, and the towers of Münster. */
export const horizonCanvas = () => paint(4096, 256, (g, w, h) => {
  const rnd = makeRng(77);
  g.fillStyle = '#93b4c9';
  const base = h * 0.8;
  const spire = (x, bw, bh, top) => {
    g.fillRect(x - bw / 2, base - bh, bw, bh + 60);
    poly(g, [[x - bw / 2 - 2, base - bh], [x, base - bh - top], [x + bw / 2 + 2, base - bh]], '#7fa5b8');
    g.fillStyle = '#93b4c9';
  };
  for (const x0 of [520, 2560]) {
    spire(x0, 24, 84, 74); // Lamberti
    g.fillRect(x0 + 10, base - 48, 70, 90);
    spire(x0 + 190, 26, 70, 24); // Dom
    spire(x0 + 238, 26, 70, 24);
    g.fillRect(x0 + 180, base - 42, 140, 90);
    g.fillRect(x0 + 420, base - 92, 34, 130); // Überwasser
    g.fillRect(x0 + 440, base - 40, 80, 90);
    for (let i = 0; i < 12; i++) g.fillRect(x0 - 200 + i * 80, base - 14 - rnd() * 22, 64, 90);
  }
  for (const [n, y, r0, col] of [[190, 0.86, 26, '#86ab8f'], [230, 0.96, 26, '#6f9f6d']]) {
    g.fillStyle = col;
    for (let i = 0; i < n; i++) {
      g.beginPath();
      g.arc((i / n) * w, h * y + rnd() * 10, r0 * (0.7 + rnd() * 0.6), 0, 7);
      g.fill();
    }
    g.fillRect(0, h * y, w, h);
  }
});
