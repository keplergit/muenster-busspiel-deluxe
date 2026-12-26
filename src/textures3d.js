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
      const rows = [text].flat();
      rows.forEach((row, i) => g.fillText(row, x, h / 2 + size * (0.06 + i - (rows.length - 1) / 2), width));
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
export const horizonCanvas = (winter = false) => paint(4096, 256, (g, w, h) => {
  const rnd = makeRng(77);
  const [wall, roof, wood, near] = winter ? ['#a3b7cb', '#eef4fa', '#b9cbdc', '#d9e5f0'] : ['#93b4c9', '#7fa5b8', '#86ab8f', '#6f9f6d'];
  g.fillStyle = wall;
  const base = h * 0.8;
  const spire = (x, bw, bh, top) => {
    g.fillRect(x - bw / 2, base - bh, bw, bh + 60);
    poly(g, [[x - bw / 2 - 2, base - bh], [x, base - bh - top], [x + bw / 2 + 2, base - bh]], roof);
    g.fillStyle = wall;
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
  for (const [n, y, r0, col] of [[190, 0.86, 26, wood], [230, 0.96, 26, near]]) {
    g.fillStyle = col;
    for (let i = 0; i < n; i++) {
      g.beginPath();
      g.arc((i / n) * w, h * y + rnd() * 10, r0 * (0.7 + rnd() * 0.6), 0, 7);
      g.fill();
    }
    g.fillRect(0, h * y, w, h);
  }
});

// ================================================================ surfaces of the picture book: pen and watercolour

const INK = 'rgba(66,46,38,.78)';
/** A line that is not quite straight. */
function pen(g, x0, y0, x1, y1, rnd, width = 3, colour = INK) {
  g.strokeStyle = colour;
  g.lineWidth = width;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(x0, y0);
  const n = 6;
  for (let i = 1; i < n; i++) g.lineTo(x0 + ((x1 - x0) * i) / n + (rnd() - 0.5) * 2.4, y0 + ((y1 - y0) * i) / n + (rnd() - 0.5) * 2.4);
  g.lineTo(x1, y1);
  g.stroke();
}
/** Soft spots of colour that run over all four edges. */
function wash(g, w, h, seed, n, radius, colours) {
  const rnd = makeRng(seed);
  for (let i = 0; i < n; i++) {
    const [x, y] = [rnd() * w, rnd() * h];
    const r = radius * (0.5 + rnd());
    const c = colours[i % colours.length];
    for (const dx of [-w, 0, w]) {
      for (const dy of [-h, 0, h]) {
        if (x + dx < -r || x + dx > w + r || y + dy < -r || y + dy > h + r) continue;
        const f = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r);
        f.addColorStop(0, `rgba(${c})`);
        f.addColorStop(0.8, `rgba(${c})`);
        f.addColorStop(1, `rgba(${c.replace(/[\d.]+$/, '0')})`);
        g.fillStyle = f;
        g.fillRect(x + dx - r, y + dy - r, r * 2, r * 2);
      }
    }
  }
}

/** 2 x 2 m of wall: big calm bricks, only some of them outlined. */
const bookBrick = () => paint(512, 512, (g, w, h) => {
  g.fillStyle = '#f4ead9';
  g.fillRect(0, 0, w, h);
  const rnd = makeRng(14);
  const [rows, cols] = [12, 5];
  const [bh, bw] = [h / rows, w / cols];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const v = 206 + rnd() * 40;
      const x = c * bw + (r % 2 ? bw / 2 : 0);
      const line = rnd() > 0.62;
      for (const q of x + bw > w ? [x, x - w] : [x]) {
        fillRR(g, q + 3, r * bh + 3, bw - 6, bh - 6, 6, `rgb(${v},${v - 5},${v - 12})`);
        if (!line) continue;
        g.strokeStyle = 'rgba(96,52,38,.42)';
        g.lineWidth = 2.4;
        g.stroke();
      }
    }
  }
  wash(g, w, h, 3, 9, 90, ['255,240,210,.16', '120,60,60,.08']);
});

/** 2 x 2 m of roof: round scales with a pen line. */
const bookRoof = () => paint(512, 512, (g, w, h) => {
  const [rows, cols] = [8, 7];
  const [rh, cw] = [h / rows, w / cols];
  g.fillStyle = '#cfc4b8';
  g.fillRect(0, 0, w, h);
  // From the ridge down, so that every row lies on the next one
  for (let r = rows; r >= -1; r--) {
    for (let c = -1; c <= cols; c++) {
      const v = 206 + ((((c + cols) % cols) * 37 + ((r + rows) % rows) * 53) % 46);
      const x = c * cw + (r % 2 ? cw / 2 : 0);
      const y = r * rh;
      g.beginPath();
      g.moveTo(x, y - 4);
      g.lineTo(x, y + rh * 0.62);
      g.quadraticCurveTo(x + cw / 2, y + rh * 1.5, x + cw, y + rh * 0.62);
      g.lineTo(x + cw, y - 4);
      g.closePath();
      g.fillStyle = `rgb(${v},${v - 7},${v - 14})`;
      g.fill();
      g.strokeStyle = 'rgba(84,42,34,.62)';
      g.lineWidth = 3.2;
      g.stroke();
    }
  }
});

/** 2 x 2 m of paving stones, each with its own shade and a shaky outline. */
const bookPaving = () => paint(512, 512, (g, w, h) => {
  g.fillStyle = '#b8a894';
  g.fillRect(0, 0, w, h);
  const rnd = makeRng(22);
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      const v = 226 + rnd() * 28;
      const j = () => (rnd() - 0.5) * 5;
      fillRR(g, (c * w) / 4 + 5 + j(), (r * h) / 4 + 5 + j(), w / 4 - 10, h / 4 - 10, 13, `rgb(${v},${v - 5},${v - 14})`);
      g.strokeStyle = 'rgba(104,80,62,.5)';
      g.lineWidth = 3;
      g.stroke();
    }
  }
  wash(g, w, h, 6, 8, 80, ['255,255,240,.18', '140,110,90,.09']);
});

/** 4 x 4 m of road: calm grey with watercolour edges. */
const bookAsphalt = () => paint(512, 512, (g, w, h) => {
  g.fillStyle = '#dedad6';
  g.fillRect(0, 0, w, h);
  wash(g, w, h, 8, 26, 90, ['255,250,240,.22', '120,112,130,.12', '170,160,150,.14']);
  speckle(g, w, h, 500, 3, 4, ['rgba(80,70,80,.12)', 'rgba(255,255,255,.18)']);
});

/** 14 x 14 m of meadow: dabs of green, tufts drawn with the pen, flowers. */
const bookGrass = () => paint(1024, 1024, (g, w, h) => {
  g.fillStyle = '#9cc868';
  g.fillRect(0, 0, w, h);
  wash(g, w, h, 31, 60, 130, ['190,220,120,.3', '116,176,84,.26', '222,226,140,.18', '96,160,88,.16']);
  const rnd = makeRng(35);
  for (let i = 0; i < 260; i++) {
    const [x, y] = [12 + rnd() * (w - 24), 24 + rnd() * (h - 30)];
    for (const d of [-7, 0, 7]) pen(g, x, y, x + d, y - 11 - rnd() * 7, rnd, 2, i % 2 ? 'rgba(62,112,52,.62)' : 'rgba(112,160,66,.8)');
  }
  for (let i = 0; i < 70; i++) {
    const [x, y] = [14 + rnd() * (w - 28), 14 + rnd() * (h - 28)];
    const c = ['#ffffff', '#ff8fa3', '#ffd34d', '#b99ae8'][i % 4];
    for (let a = 0; a < 5; a++) circle(g, x + Math.cos(a * 1.257) * 4.4, y + Math.sin(a * 1.257) * 4.4, 3.4, c);
    circle(g, x, y, 2.6, i % 4 === 2 ? '#e58a2a' : '#ffcf45');
  }
});

/** 14 x 14 m of fresh snow: blue hollows, a few blades of grass, tracks of birds and hares. */
const snowGround = () => paint(1024, 1024, (g, w, h) => {
  g.fillStyle = '#eef4fc';
  g.fillRect(0, 0, w, h);
  wash(g, w, h, 41, 46, 130, ['255,255,255,.5', '206,221,241,.36', '255,252,244,.4', '196,212,236,.22']);
  const rnd = makeRng(43);
  for (let i = 0; i < 34; i++) {
    const [x, y] = [14 + rnd() * (w - 28), 26 + rnd() * (h - 34)];
    for (const d of [-6, 0, 7]) pen(g, x, y, x + d, y - 9 - rnd() * 8, rnd, 2, 'rgba(140,130,96,.5)');
  }
  for (let t = 0; t < 5; t++) {
    let [x, y] = [120 + rnd() * (w - 240), 120 + rnd() * (h - 240)];
    let a = rnd() * 6.28;
    for (let i = 0; i < 9; i++) {
      const [c, s] = [Math.cos(a), Math.sin(a)];
      // Hare: two long paws side by side, two small ones behind each other
      for (const [u, v, r] of t % 2 ? [[8, -6, 5], [8, 6, 5], [-6, 0, 3.4], [-15, 1, 3.4]] : [[0, 0, 2.6], [6, -4, 2.2], [7, 0, 2.2], [6, 4, 2.2]]) circle(g, x + u * c - v * s, y + u * s + v * c, r, 'rgba(132,156,196,.6)');
      a += (rnd() - 0.5) * 0.5;
      x += c * (t % 2 ? 46 : 26);
      y += s * (t % 2 ? 46 : 26);
      if (x < 24 || y < 24 || x > w - 24 || y > h - 24) break;
    }
  }
});

/** The window atlas once more with pen lines: the frames look drawn. */
function bookWindows() {
  const [day, glow] = windowCanvases();
  const g = day.getContext('2d');
  const rnd = makeRng(2);
  for (let i = 0; i < 8; i++) {
    const [x, y] = [(i % 4) * 256, Math.floor(i / 4) * 256];
    for (const [a, b, c, d] of [[5, 5, 251, 5], [251, 5, 251, 251], [251, 251, 5, 251], [5, 251, 5, 5]]) pen(g, x + a, y + b, x + c, y + d, rnd, 8);
    if (i < 2) for (const [a, b, c, d] of [[22, 22, 234, 22], [234, 22, 234, 234], [234, 234, 22, 234], [22, 234, 22, 22]]) pen(g, x + a, y + b, x + c, y + d, rnd, 3.4);
  }
  g.globalCompositeOperation = 'multiply';
  g.fillStyle = '#fff3dc';
  g.fillRect(0, 0, day.width, day.height);
  g.globalCompositeOperation = 'source-over';
  return [day, glow];
}

/**
 * All canvases of one look. `picture` = painting from public/assets that replaces the canvas as soon as it is there;
 * `repeat` = how many of our tiles one tile of the painting covers (brick 1.7 m, roof scales 6 m, meadow 4.67 m).
 */
export const SURFACES = {
  storybook: {
    brick: { canvas: bookBrick }, roof: { canvas: bookRoof }, paving: { canvas: bookPaving }, road: { canvas: bookAsphalt },
    grass: { canvas: bookGrass, repeat: 50 }, win: { canvas: bookWindows }
  },
  realistic: {
    brick: { canvas: brickCanvas, picture: 'tex-brick-n', pictureRepeat: 1.18 },
    roof: { canvas: roofCanvas, picture: 'tex-roof-n', pictureRepeat: 0.33 },
    paving: { canvas: pavingCanvas }, road: { canvas: asphaltCanvas },
    grass: { canvas: grassCanvas, repeat: 50, picture: 'tex-grass', pictureRepeat: 150 }, win: { canvas: windowCanvases }
  }
};
SURFACES.snow = { ...SURFACES.storybook, grass: { canvas: snowGround, repeat: 50 } };
