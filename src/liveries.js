/**
 * Paint jobs. `paint` draws one side of the bus in centimetres:
 * x = 0 is the rear, x = len the front, y = 0 the roof edge and y = h the skirt.
 */
import { makeRng } from './rng.js';

const star = (ctx, x, y, r) => {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const q = i % 2 ? r * 0.45 : r;
    ctx.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q);
  }
  ctx.closePath();
  ctx.fill();
};

function swoosh(ctx, len, h, y0, y1, thick, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, y0);
  ctx.bezierCurveTo(len * 0.35, y0 - 46, len * 0.6, y1 + 38, len, y1);
  ctx.lineTo(len, y1 + thick);
  ctx.bezierCurveTo(len * 0.6, y1 + 38 + thick, len * 0.35, y0 - 46 + thick, 0, y0 + thick);
  ctx.closePath();
  ctx.fill();
}

export const LIVERIES = [
  {
    id: 'ms', name: 'Stadtwerke-Bus', stars: 0, body: '#0a66b7', roof: '#f3f6f9', accent: '#35b34a', text: '#ffffff', label: 'STADTWERKE MÜNSTER',
    paint(ctx, len, h, electric) {
      swoosh(ctx, len, h, h - 52, h - 76, 26, '#ffffff');
      swoosh(ctx, len, h, h - 26, h - 50, 17, electric ? '#35b34a' : '#5bc0f8');
    }
  },
  {
    id: 'rainbow', name: 'Regenbogen-Bus', stars: 5, body: '#36a9ee', roof: '#ffffff', accent: '#ffd21f', text: '#ffffff', label: 'REGENBOGEN-BUS',
    paint(ctx, len, h) {
      ['#e8372c', '#ff8a1e', '#ffd21f', '#3fb950', '#2f6fe0', '#8b46d1'].forEach((c, i) => swoosh(ctx, len, h, h - 92 + i * 13, h - 104 + i * 13, 14, c));
      ctx.fillStyle = 'rgba(255,255,255,.92)';
      for (const [x, y] of [[0.14, 18], [0.86, 22]]) {
        ctx.beginPath();
        ctx.arc(len * x, h - y, 15, 0, 7);
        ctx.arc(len * x + 18, h - y - 8, 19, 0, 7);
        ctx.arc(len * x + 38, h - y, 14, 0, 7);
        ctx.fill();
      }
    }
  },
  {
    id: 'ladybug', name: 'Marienkäfer-Bus', stars: 10, body: '#dc2a22', roof: '#2a1b1b', accent: '#1c1414', text: '#ffffff', label: 'MARIENKÄFER',
    paint(ctx, len, h) {
      ctx.fillStyle = '#1c1414';
      const n = Math.round(len / 105);
      for (let i = 0; i < n; i++) {
        ctx.beginPath();
        ctx.arc((i + 0.5) * (len / n), h - (i % 2 ? 34 : 74), i % 3 ? 21 : 27, 0, 7);
        ctx.fill();
      }
      ctx.fillStyle = '#3fb950';
      ctx.fillRect(0, h - 9, len, 9);
    }
  },
  {
    id: 'dino', name: 'Dino-Bus', stars: 15, body: '#55b448', roof: '#2f7d32', accent: '#ffd21f', text: '#ffffff', label: 'DINO-BUS',
    paint(ctx, len, h) {
      const rnd = makeRng(7);
      ctx.fillStyle = '#358c39';
      for (let i = 0; i < len / 42; i++) {
        ctx.beginPath();
        ctx.ellipse(rnd() * len, h - 18 - rnd() * 88, 9 + rnd() * 15, 7 + rnd() * 9, rnd() * 3, 0, 7);
        ctx.fill();
      }
      ctx.fillStyle = '#ffd21f';
      for (let x = 0; x < len; x += 48) {
        ctx.beginPath();
        ctx.moveTo(x, h);
        ctx.lineTo(x + 24, h - 24);
        ctx.lineTo(x + 48, h);
        ctx.fill();
      }
    }
  },
  {
    id: 'bee', name: 'Bienen-Bus', stars: 20, body: '#ffc81f', roof: '#2b2118', accent: '#2b2118', text: '#2b2118', label: 'BIENEN-BUS',
    paint(ctx, len, h) {
      ctx.fillStyle = '#2b2118';
      for (let x = 30; x < len; x += 150) {
        ctx.beginPath();
        ctx.moveTo(x, h);
        ctx.lineTo(x + 26, h - 112);
        ctx.lineTo(x + 84, h - 112);
        ctx.lineTo(x + 58, h);
        ctx.fill();
      }
    }
  },
  {
    id: 'space', name: 'Weltraum-Bus', stars: 25, body: '#33278f', roof: '#d9dcf5', accent: '#ff7ac3', text: '#ffffff', label: 'WELTRAUM-BUS',
    paint(ctx, len, h) {
      const rnd = makeRng(21);
      ctx.fillStyle = '#ffe27a';
      for (let i = 0; i < len / 40; i++) star(ctx, rnd() * len, h - 10 - rnd() * 100, 4 + rnd() * 9);
      const planet = (x, y, r, a, b) => {
        ctx.fillStyle = a;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, 7);
        ctx.fill();
        ctx.strokeStyle = b;
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.ellipse(x, y, r * 1.7, r * 0.45, -0.35, 0, 7);
        ctx.stroke();
      };
      planet(len * 0.2, h - 52, 28, '#ff7ac3', '#ffd6ee');
      planet(len * 0.62, h - 46, 22, '#4fd0e8', '#d5f8ff');
    }
  }
];

export const liveryById = (id) => LIVERIES.find((l) => l.id === id) || LIVERIES[0];

/** Paint a complete bus side. `facing` = 1: front is on the right, -1: front is on the left (text stays readable). */
export function paintBusSide(ctx, livery, len, h, { facing = 1, electric = false } = {}) {
  ctx.save();
  if (facing < 0) {
    ctx.translate(len, 0);
    ctx.scale(-1, 1);
  }
  ctx.fillStyle = livery.body;
  ctx.fillRect(0, 0, len, h);
  livery.paint(ctx, len, h, electric);
  const shade = ctx.createLinearGradient(0, 0, 0, h);
  shade.addColorStop(0, 'rgba(255,255,255,.16)');
  shade.addColorStop(0.55, 'rgba(255,255,255,0)');
  shade.addColorStop(1, 'rgba(0,10,30,.22)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, len, h);
  ctx.restore();
}

/** The lettering sits between the front wheel and the middle door, whatever the bus. */
export function paintBusLabel(ctx, livery, spec, h, { facing = 1 } = {}) {
  const len = spec.len * 100;
  const from = spec.axles[0] * 100 + 72;
  const to = (spec.doors[1] - spec.doorW / 2) * 100 - 8;
  const font = (px) => `800 ${px}px "Arial Rounded MT Bold", ui-rounded, system-ui, sans-serif`;
  ctx.fillStyle = livery.text;
  ctx.font = font(20);
  ctx.font = font(Math.min(20, (20 * (to - from)) / ctx.measureText(livery.label).width));
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.strokeStyle = 'rgba(0,20,50,.35)';
  ctx.lineWidth = 5;
  ctx.lineJoin = 'round';
  const fromFront = (from + to) / 2;
  const x = facing > 0 ? len - fromFront : fromFront;
  ctx.strokeText(livery.label, x, h - 79);
  ctx.fillText(livery.label, x, h - 79);
}
