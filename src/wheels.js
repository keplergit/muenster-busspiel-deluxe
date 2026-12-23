/**
 * Tyres and rims from the wheel workshop. Everything is painted once in "percent of the wheel radius"
 * (centre 0/0, tread at 100) and used for the 2D bus, the buttons and the texture of the 3D wheels.
 */
import { circle, fillRR, makeCanvas, poly } from './draw2d.js';

const TAU = Math.PI * 2;
const RIM = 66; // the tyre begins here
/** Painted area in percent of the radius, a little more than the wheel because of the monster tyre's lugs. */
export const PAINTED = 112;

function ring(g, from, to, color) {
  g.fillStyle = color;
  g.beginPath();
  g.arc(0, 0, to, 0, TAU);
  g.arc(0, 0, from, 0, TAU, true);
  g.fill();
}

/** Calls `fn` n times, each time turned a little further. "Up" is the direction of the spoke. */
function around(g, n, fn, offset = 0) {
  for (let i = 0; i < n; i++) {
    g.save();
    g.rotate(((i + offset) * TAU) / n);
    fn(i);
    g.restore();
  }
}

function arcText(g, text, r, color, size, middle = 0) {
  g.fillStyle = color;
  g.font = `900 ${size}px "Arial Rounded MT Bold", ui-rounded, system-ui, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const step = (size * 0.86) / r;
  [...text].forEach((ch, i) => {
    g.save();
    g.rotate(middle + (i - (text.length - 1) / 2) * step);
    g.fillText(ch, 0, -r);
    g.restore();
  });
}

function radial(g, r0, r1, ...stops) {
  const c = g.createRadialGradient(0, 0, r0, 0, 0, r1);
  stops.forEach((s, i) => c.addColorStop(i / (stops.length - 1), s));
  return c;
}

// ================================================================ tyres

function rubber(g, dark = '#17191d', light = '#3b4148') {
  circle(g, 0, 0, 100, dark);
  ring(g, RIM - 2, 98, radial(g, RIM, 98, dark, light, '#2a2e34', dark));
}

const notches = (g, n, depth, w, color = '#0b0c0e') => around(g, n, () => {
  g.fillStyle = color;
  g.fillRect(-w / 2, -101, w, depth);
});

function flake(g, x, y, r) {
  g.save();
  g.translate(x, y);
  g.strokeStyle = '#e9f7ff';
  g.lineWidth = r * 0.22;
  g.lineCap = 'round';
  g.beginPath();
  for (let i = 0; i < 6; i++) {
    const [s, c] = [Math.sin((i * TAU) / 6), Math.cos((i * TAU) / 6)];
    g.moveTo(0, 0);
    g.lineTo(s * r, c * r);
    for (const q of [-0.5, 0.5]) {
      g.moveTo(s * r * 0.55, c * r * 0.55);
      g.lineTo(Math.sin((i * TAU) / 6 + q) * r * 0.95, Math.cos((i * TAU) / 6 + q) * r * 0.95);
    }
  }
  g.stroke();
  g.restore();
}

const RAINBOW = ['#e8372c', '#ff8a1e', '#ffd21f', '#3fb950', '#2f8fe8', '#8b46d1'];

/** size = radius compared with the normal tyre, tread = pattern of the running surface in 3D. */
export const TYRES = [
  {
    id: 'road', name: 'Straßenreifen', size: 1, tread: 'lines',
    paint(g) {
      rubber(g);
      notches(g, 48, 5, 2);
      ring(g, 90.5, 91.5, '#0f1113');
      arcText(g, 'MÜNSTER', 81, '#7c868f', 9);
      arcText(g, 'BUSREIFEN', 81, '#7c868f', 9, Math.PI);
    }
  },
  {
    id: 'white', name: 'Weißwandreifen', size: 1, tread: 'lines',
    paint(g) {
      rubber(g);
      notches(g, 48, 5, 2);
      ring(g, 70, 87, '#f6f2e7');
      ring(g, 85.5, 87, '#d6d0c1');
      ring(g, 70, 71.5, '#d6d0c1');
    }
  },
  {
    id: 'winter', name: 'Winterreifen', size: 1.02, tread: 'blocks',
    paint(g) {
      rubber(g, '#1b2430', '#46566a');
      notches(g, 30, 10, 5.5);
      around(g, 30, () => circle(g, 0, -98, 1.7, '#dfe8ef'), 0.5);
      ring(g, 68, 70, '#8fd3f5');
      around(g, 6, () => flake(g, 0, -80, 7.5));
    }
  },
  {
    id: 'monster', name: 'Monsterreifen', size: 1.06, tread: 'lugs',
    paint(g) {
      around(g, 16, () => poly(g, [[-12, -92], [-9, -106], [9, -106], [12, -92]], '#23272c'));
      rubber(g, '#1a1c20', '#464c53');
      around(g, 16, () => fillRR(g, -5, -99, 10, 15, 3, '#0e1012'), 0.5);
      around(g, 16, () => fillRR(g, -6.5, -100, 13, 13, 3, '#3a4047'));
      arcText(g, 'MONSTER', 77, '#ff9a1f', 13);
      arcText(g, 'MONSTER', 77, '#ff9a1f', 13, Math.PI);
    }
  },
  {
    id: 'race', name: 'Rennreifen', size: 1, tread: 'slick',
    paint(g) {
      rubber(g, '#141518', '#33373d');
      ring(g, 87, 92, '#e8372c');
      arcText(g, 'TURBO', 77, '#ffd21f', 14);
      arcText(g, 'TURBO', 77, '#ffd21f', 14, Math.PI);
    }
  },
  {
    id: 'rainbow', name: 'Regenbogenreifen', size: 1, tread: 'lines',
    paint(g) {
      rubber(g);
      notches(g, 48, 5, 2);
      around(g, 12, (i) => {
        g.fillStyle = RAINBOW[i % 6];
        g.beginPath();
        g.arc(0, 0, 90, -Math.PI / 2 - TAU / 24 - 0.005, -Math.PI / 2 + TAU / 24 + 0.005);
        g.arc(0, 0, 70, -Math.PI / 2 + TAU / 24 + 0.005, -Math.PI / 2 - TAU / 24 - 0.005, true);
        g.fill();
      });
    }
  }
];

// ================================================================ rims

/** Dark hollow with the brake disc behind open spokes. */
function hollow(g, lip = ['#f3f6f8', '#8d99a4']) {
  circle(g, 0, 0, RIM, lip[1]);
  ring(g, 60, RIM - 1, lip[0]);
  circle(g, 0, 0, 60, '#12161a');
  ring(g, 18, 45, '#5d6770');
  ring(g, 24, 25.5, '#454e56');
  around(g, 14, () => circle(g, 0, -36, 2.2, '#2a3138'));
}

function bolts(g, n, r, size, color = '#59646f', shine = '#e6ecf1') {
  around(g, n, () => {
    circle(g, 0, -r, size, color);
    circle(g, -size * 0.25, -r - size * 0.25, size * 0.45, shine);
  });
}

function cap(g, r, color, text, ink = '#ffffff') {
  circle(g, 0, 0, r + 2, 'rgba(10,20,30,.35)');
  circle(g, 0, 0, r, color);
  if (!text) return;
  g.fillStyle = ink;
  g.font = `900 ${r * 0.95}px "Arial Rounded MT Bold", ui-rounded, system-ui, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 0, r * 0.06);
}

function pentagon(g, x, y, r, turn = 0) {
  g.beginPath();
  for (let i = 0; i < 5; i++) g.lineTo(x + Math.sin(turn + (i * TAU) / 5) * r, y - Math.cos(turn + (i * TAU) / 5) * r);
  g.closePath();
  g.fill();
}

export const RIMS = [
  {
    id: 'steel', name: 'Stahlfelge',
    paint(g) {
      circle(g, 0, 0, RIM, '#8b97a2');
      ring(g, 58, RIM - 1, '#dde4ea');
      circle(g, 0, 0, 58, radial(g, 0, 58, '#d3dbe2', '#b5c0ca', '#8f9ca8'));
      around(g, 8, () => {
        g.fillStyle = '#20272d';
        g.beginPath();
        g.ellipse(0, -47, 8.5, 5.5, 0, 0, TAU);
        g.fill();
      });
      circle(g, 0, 0, 36, '#a4b0bb');
      circle(g, 0, 0, 34, '#c4ced7');
      bolts(g, 10, 27, 3.6);
      cap(g, 16, '#0a66b7', 'MS');
    }
  },
  {
    id: 'star', name: 'Sternfelge',
    paint(g) {
      hollow(g);
      around(g, 5, () => {
        poly(g, [[-15, 0], [-11, -61], [11, -61], [15, 0]], '#8e9aa5');
        poly(g, [[-12, 0], [-8.5, -61], [8.5, -61], [12, 0]], '#eef2f5');
        poly(g, [[-3, -20], [-2, -58], [2, -58], [3, -20]], '#b9c4cd');
      });
      circle(g, 0, 0, 22, '#dfe6eb');
      bolts(g, 5, 16, 3);
      cap(g, 10, '#17324d');
      g.fillStyle = '#ffd200';
      g.beginPath();
      for (let i = 0; i < 10; i++) g.lineTo(Math.sin((i * TAU) / 10) * (i % 2 ? 3.4 : 7.6), -Math.cos((i * TAU) / 10) * (i % 2 ? 3.4 : 7.6));
      g.fill();
    }
  },
  {
    id: 'gold', name: 'Goldfelge',
    paint(g) {
      hollow(g, ['#ffe58a', '#b07d12']);
      around(g, 10, () => {
        poly(g, [[-4, -14], [-3, -40], [-9, -61], [-4, -61], [0, -44], [4, -61], [9, -61], [3, -40], [4, -14]], '#a87410');
        poly(g, [[-2.6, -14], [-1.8, -40], [-7.6, -61], [-5, -61], [0, -41], [5, -61], [7.6, -61], [1.8, -40], [2.6, -14]], '#ffd650');
      });
      circle(g, 0, 0, 20, '#c8901c');
      circle(g, 0, 0, 18, '#ffd650');
      bolts(g, 6, 13, 2.4, '#9a6a0c', '#fff2b8');
      cap(g, 7.5, '#e2452f');
    }
  },
  {
    id: 'turbine', name: 'Turbinenfelge',
    paint(g) {
      hollow(g, ['#5bc0f8', '#1b5f93']);
      circle(g, 0, 0, 60, '#101a24');
      around(g, 11, () => {
        for (const [w, color] of [[3, '#6f7f8d'], [0, '#e7eef3']]) {
          g.fillStyle = color;
          g.beginPath();
          g.moveTo(-3 - w / 2, -14);
          g.quadraticCurveTo(-10 - w / 2, -40, 7 - w / 2, -60);
          g.lineTo(17 + w / 2, -57);
          g.quadraticCurveTo(0 + w, -40, 6 + w / 2, -14);
          g.fill();
        }
      });
      cap(g, 18, '#0d72c4');
      ring(g, 13, 15, '#8fd3f5');
      poly(g, [[2, -11], [-7, 2], [-1, 2], [-2, 11], [7, -2], [1, -2]], '#ffe27a');
    }
  },
  {
    id: 'flower', name: 'Blumenfelge',
    paint(g) {
      circle(g, 0, 0, RIM, '#2f8f3f');
      circle(g, 0, 0, 62, '#58b957');
      around(g, 8, () => {
        g.fillStyle = '#d63f8a';
        g.beginPath();
        g.ellipse(0, -36, 15.5, 25, 0, 0, TAU);
        g.fill();
      });
      around(g, 8, () => {
        g.fillStyle = '#ff7ab8';
        g.beginPath();
        g.ellipse(0, -36, 12.5, 22.5, 0, 0, TAU);
        g.fill();
        g.fillStyle = 'rgba(255,255,255,.45)';
        g.beginPath();
        g.ellipse(-3.5, -44, 3, 9, 0.12, 0, TAU);
        g.fill();
      });
      circle(g, 0, 0, 20, '#e79a12');
      circle(g, 0, 0, 17.5, '#ffd21f');
      around(g, 8, () => circle(g, 0, -11, 1.9, '#d98a10'));
      circle(g, 0, 0, 1.9, '#d98a10');
    }
  },
  {
    id: 'smile', name: 'Lachfelge',
    paint(g) {
      circle(g, 0, 0, RIM, '#c98a08');
      circle(g, 0, 0, 62, radial(g, 0, 62, '#ffe768', '#ffd21f', '#ffb910'));
      g.fillStyle = '#3a2a12';
      for (const s of [-1, 1]) {
        g.beginPath();
        g.ellipse(s * 20, -16, 7, 11, 0, 0, TAU);
        g.fill();
      }
      for (const s of [-1, 1]) circle(g, s * 20 + 2.5, -20.5, 2.8, '#ffffff');
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.arc(0, 4, 35, 0.12, Math.PI - 0.12);
      g.closePath();
      g.fill();
      g.save();
      g.clip();
      circle(g, 0, 42, 17, '#e8574a');
      g.restore();
      for (const s of [-1, 1]) circle(g, s * 42, 4, 7.5, 'rgba(255,110,70,.55)');
    }
  },
  {
    id: 'football', name: 'Fußballfelge',
    paint(g) {
      circle(g, 0, 0, RIM, '#7f8b96');
      circle(g, 0, 0, 62, radial(g, 0, 62, '#ffffff', '#f4f6f7', '#c9d1d8'));
      g.save();
      g.beginPath();
      g.arc(0, 0, 62, 0, TAU);
      g.clip();
      g.strokeStyle = '#39434d';
      g.lineWidth = 2.4;
      around(g, 5, () => {
        g.beginPath();
        g.moveTo(0, -19);
        g.lineTo(0, -38);
        g.stroke();
        g.rotate(TAU / 10);
        g.beginPath();
        g.moveTo(-17, -47);
        g.lineTo(0, -38);
        g.lineTo(17, -47);
        g.moveTo(0, -38);
        g.stroke();
      });
      g.fillStyle = '#1d242b';
      pentagon(g, 0, 0, 20);
      around(g, 5, () => pentagon(g, 0, -56, 19, Math.PI));
      g.restore();
    }
  },
  {
    id: 'donut', name: 'Donutfelge',
    paint(g) {
      circle(g, 0, 0, RIM, '#a9692c');
      circle(g, 0, 0, 63, '#dda15c');
      g.fillStyle = '#ff86bd';
      g.beginPath();
      for (let i = 0; i <= 90; i++) {
        const a = (i * TAU) / 90;
        const r = 54 + Math.sin(a * 9) * 3.4;
        g.lineTo(Math.sin(a) * r, Math.cos(a) * r);
      }
      g.fill();
      ring(g, 44, 47, 'rgba(255,255,255,.28)');
      const colors = ['#ffffff', '#ffd21f', '#38a8f0', '#3fb950', '#8b46d1', '#e8372c'];
      for (let i = 0; i < 34; i++) {
        const a = i * 2.39996;
        const r = 25 + ((i * 37) % 25);
        g.save();
        g.translate(Math.sin(a) * r, Math.cos(a) * r);
        g.rotate(i * 1.7);
        fillRR(g, -4, -1.5, 8, 3, 1.5, colors[i % 6]);
        g.restore();
      }
      circle(g, 0, 0, 18, '#dda15c');
      circle(g, 0, 0, 14.5, '#2b2118');
      bolts(g, 5, 8.5, 2, '#8b97a2');
    }
  }
];

export const tyreById = (id) => TYRES.find((t) => t.id === id) || TYRES[0];
export const rimById = (id) => RIMS.find((r) => r.id === id) || RIMS[0];

/** Complete wheel around the origin. */
export function paintWheel(g, tyre, rim) {
  tyreById(tyre).paint(g);
  circle(g, 0, 0, RIM + 1.5, '#0c0e10');
  rimById(rim).paint(g);
}

const sprites = new Map();

function sprite(tyre, rim, px) {
  const key = `${tyre}_${rim}_${px}`;
  let c = sprites.get(key);
  if (!c) {
    if (sprites.size > 60) sprites.clear();
    c = makeCanvas(px, px);
    const g = c.getContext('2d');
    g.scale(px / (PAINTED * 2), px / (PAINTED * 2));
    g.translate(PAINTED, PAINTED);
    paintWheel(g, tyre, rim);
    sprites.set(key, c);
  }
  return c;
}

/** One wheel standing on the road: (x, ground) is where the normal tyre touches it, r its radius. */
export function drawBusWheel(ctx, x, ground, r, angle, tyre, rim) {
  const size = r * tyreById(tyre).size;
  const m = ctx.getTransform();
  const px = Math.max(16, Math.ceil((size * (PAINTED / 50) * Math.hypot(m.a, m.b)) / 8) * 8);
  const half = (size * PAINTED) / 100;
  ctx.save();
  ctx.translate(x, ground - size);
  ctx.rotate(angle);
  ctx.drawImage(sprite(tyreById(tyre).id, rimById(rim).id, px), -half, -half, half * 2, half * 2);
  ctx.restore();
  // Light from above does not turn with the wheel
  const g = ctx.createLinearGradient(x - size * 0.5, ground - size * 1.8, x + size * 0.4, ground - size * 0.2);
  g.addColorStop(0, 'rgba(255,255,255,.3)');
  g.addColorStop(0.45, 'rgba(255,255,255,0)');
  g.addColorStop(1, 'rgba(0,8,20,.24)');
  circle(ctx, x, ground - size, size * 0.985, g);
}

/** Picture for a button. */
export function drawWheelPicture(canvas, tyre, rim) {
  const w = canvas.offsetWidth;
  if (w < 4) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = canvas.height = Math.round(w * dpr);
  const g = canvas.getContext('2d');
  const r = canvas.width / 2 / 1.1 / Math.max(1, tyreById(tyre).size);
  drawBusWheel(g, canvas.width / 2, canvas.width / 2 + r * tyreById(tyre).size, r, 0, tyre, rim);
}

/** How quickly a spinning wheel slows down (per second). */
export const SPIN_DRAG = 0.85;

/** The speed closest to `spin` (rad/s) with which a wheel at `angle` runs out upright. */
export function uprightSpin(angle, spin) {
  const turn = Math.PI * 2;
  return (Math.round((angle + spin / SPIN_DRAG) / turn) * turn - angle) * SPIN_DRAG;
}
