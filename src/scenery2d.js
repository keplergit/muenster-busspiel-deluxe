/**
 * Houses, trees and landmarks for the side view. Everything is painted once into a sprite
 * (and, for the evening, a second one with only the lit windows) and only copied afterwards.
 * Picture book: the painted houses from public/assets, everything else gets an ink outline and paper.
 * Realistic: brick and roof textures, shadows under the eaves, reflections in the windows.
 * Winter: the snowy paintings; whatever is drawn gets white roofs and crowns and a layer of snow on every top edge.
 * Units: centimetres, ground at y = 0, centred on x = 0.
 */
import { circle, fillRR, FONT, makeCanvas, poly, rr, shade, vGrad } from './draw2d.js';
import { makeRng } from './rng.js';
import { image, pattern } from './assets.js';
import { isPainted, isWinter, LOOK_2D } from './visualStyle.js';
import { WIMMEL } from './wimmelData.js';

let real = false; // style and size of the sprite that is being painted right now
let winter = false;
let ppcm = 1;

/** Multiplies a neutral texture onto the current clip. */
function texture(g, name, x, y, w, h, size, alpha = 1) {
  const p = real && pattern(g, name, size, ppcm);
  if (!p) return false;
  g.save();
  g.globalCompositeOperation = 'multiply';
  g.globalAlpha = alpha;
  g.fillStyle = p;
  g.fillRect(x, y, w, h);
  g.restore();
  return true;
}

/** Shadow of the roof on the wall and dirt near the ground: gives flat walls some depth. */
function wallLight(g, x, y, w, h) {
  if (!real) return;
  g.fillStyle = vGrad(g, y, y + 70, 'rgba(10,12,25,.42)', 'rgba(10,12,25,0)');
  g.fillRect(x, y, w, 70);
  g.fillStyle = vGrad(g, y + h - 110, y + h, 'rgba(25,20,15,0)', 'rgba(25,20,15,.3)');
  g.fillRect(x, y + h - 110, w, 110);
  const side = g.createLinearGradient(x, 0, x + w, 0);
  side.addColorStop(0, 'rgba(255,240,215,.14)');
  side.addColorStop(0.55, 'rgba(255,240,215,0)');
  side.addColorStop(1, 'rgba(10,12,30,.2)');
  g.fillStyle = side;
  g.fillRect(x, y, w, h);
}

function bricks(g, x, y, w, h, color) {
  g.fillStyle = vGrad(g, y, y + h, shade(color, 0.08), color, shade(color, -0.1));
  g.fillRect(x, y, w, h);
  if (texture(g, 'tex-brick-n', x, y, w, h, 176)) return;
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  const rnd = makeRng(Math.round(x * 3 + y * 7 + w));
  for (let i = 0; i < (w * h) / 900; i++) {
    const row = Math.floor((rnd() * h) / 10);
    const bx = x + Math.floor((rnd() * w) / 26) * 26 + (row % 2) * 13;
    g.fillStyle = rnd() > 0.5 ? 'rgba(255,220,190,.13)' : 'rgba(60,10,0,.14)';
    g.fillRect(bx, y + row * 10, 24, 8.5);
  }
  g.strokeStyle = 'rgba(255,235,215,.13)';
  g.lineWidth = 1.2;
  g.beginPath();
  for (let q = y; q < y + h; q += 10) {
    g.moveTo(x, q);
    g.lineTo(x + w, q);
  }
  g.stroke();
  g.restore();
}

function win(g, l, x, y, w, h, { frame = '#ffffff', sill = true, flowers = 0, lit = true, bars = 1 } = {}) {
  if (sill) g.fillStyle = 'rgba(0,0,0,.18)', g.fillRect(x - 3, y + 4, w + 10, h + 4);
  g.fillStyle = frame;
  g.fillRect(x - 6, y - 6, w + 12, h + 12);
  if (real) {
    // Dark glass that mirrors the sky at a slant
    g.fillStyle = vGrad(g, y, y + h, '#8fb4cc', '#33475a', '#1d2a36');
    g.fillRect(x, y, w, h);
    poly(g, [[x + w * 0.45, y], [x + w * 0.95, y], [x + w * 0.5, y + h], [x, y + h]], 'rgba(200,226,242,.16)');
    g.fillStyle = 'rgba(0,0,0,.4)';
    g.fillRect(x, y, w, 7);
    g.fillRect(x, y, 5, h);
  } else {
    g.fillStyle = vGrad(g, y, y + h, '#5d8097', '#a9cbdc');
    g.fillRect(x, y, w, h);
  }
  const curtain = `rgba(255,255,255,${real ? 0.3 : 0.6})`;
  poly(g, [[x, y], [x + w * 0.3, y], [x + w * 0.14, y + h], [x, y + h]], curtain);
  poly(g, [[x + w, y], [x + w * 0.7, y], [x + w * 0.86, y + h], [x + w, y + h]], curtain);
  g.fillStyle = frame;
  for (let i = 1; i <= bars; i++) g.fillRect(x + (w * i) / (bars + 1) - 2.5, y, 5, h);
  g.fillRect(x, y + h * 0.36, w, 4.5);
  if (sill) g.fillRect(x - 10, y + h + 5, w + 20, 7);
  if (flowers) {
    fillRR(g, x - 6, y + h - 2, w + 12, 16, 4, '#8a5a34');
    const cols = [['#ef4e6e', '#ff8fa5'], ['#ffcf33', '#ff9a1f'], ['#a55bd6', '#e8a6ff']][flowers % 3];
    for (let i = 0; i < w / 9; i++) circle(g, x + i * 9 + 3, y + h - 5 - (i % 3) * 4, 6, i % 4 === 3 ? '#4d9c3f' : cols[i % 2]);
  }
  if (lit && l) {
    l.fillStyle = '#ffd98a';
    l.fillRect(x, y, w, h);
    l.fillStyle = 'rgba(120,70,20,.55)';
    for (let i = 1; i <= bars; i++) l.fillRect(x + (w * i) / (bars + 1) - 2.5, y, 5, h);
    l.fillRect(x, y + h * 0.36, w, 4.5);
  }
}

function door(g, x, w, h, color) {
  g.fillStyle = '#f3efe6';
  g.fillRect(x - w / 2 - 8, -h - 8, w + 16, h + 8);
  g.fillStyle = vGrad(g, -h, 0, shade(color, 0.12), shade(color, -0.2));
  g.fillRect(x - w / 2, -h, w, h);
  g.fillStyle = 'rgba(200,230,245,.85)';
  rr(g, x - w * 0.26, -h * 0.86, w * 0.52, h * 0.36, 5);
  g.fill();
  circle(g, x + w * 0.34, -h * 0.43, 4, '#ffd98a');
  g.fillStyle = '#b9b3a8';
  g.fillRect(x - w / 2 - 16, -9, w + 32, 9);
}

function tiles(g, pts, color) {
  if (winter) color = '#e9f0f9';
  poly(g, pts, color);
  g.save();
  g.beginPath();
  pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.clip();
  const ys = pts.map((p) => p[1]);
  const xs = pts.map((p) => p[0]);
  const top = Math.min(...ys);
  const bot = Math.max(...ys);
  const x0 = Math.min(...xs);
  const textured = texture(g, 'tex-roof-n', x0, top, Math.max(...xs) - x0, bot - top, 330);
  for (let y = textured ? bot : top; y < bot; y += 15) {
    g.fillStyle = winter ? 'rgba(120,150,196,.16)' : 'rgba(0,0,0,.16)';
    g.fillRect(Math.min(...xs), y, Math.max(...xs) - Math.min(...xs), 3);
  }
  g.fillStyle = vGrad(g, top, bot, 'rgba(255,255,255,.16)', 'rgba(0,0,0,.12)');
  g.fillRect(Math.min(...xs), top, Math.max(...xs) - Math.min(...xs), bot - top);
  g.restore();
}

const sign = (g, text, x, y, w, h, bg, fg, size) => {
  fillRR(g, x - w / 2, y - h / 2, w, h, 8, bg);
  g.fillStyle = fg;
  g.font = `900 ${size}px ${FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, x, y + 2, w - 14);
};

const FROST = ['#8fa6b8', '#c6d6e4', '#f8fbff'];
function tree(g, x, h, seed, greens = ['#2f7a35', '#4c9e42', '#76bd55']) {
  if (winter) greens = FROST;
  const rnd = makeRng(seed);
  poly(g, [[x - 15, 0], [x - 9, -h * 0.55], [x + 9, -h * 0.55], [x + 17, 0]], '#6e5138');
  g.strokeStyle = '#6e5138';
  g.lineWidth = 9;
  for (const s of [-1, 1]) {
    g.beginPath();
    g.moveTo(x, -h * 0.4);
    g.lineTo(x + s * h * 0.14, -h * 0.62);
    g.stroke();
  }
  const R = h * 0.3;
  if (real) {
    // Many small leaves, light from the upper left
    const n = greens.map((c) => [shade(c, -0.3), shade(c, -0.12), shade(c, 0.05)]);
    for (let i = 0; i < 520; i++) {
      const a = rnd() * 6.3;
      const d = Math.sqrt(rnd()) * R;
      const [dx, dy] = [Math.cos(a) * d * 1.12, Math.sin(a) * d];
      const light = i / 520 * 1.5 - (dx + dy) / R * 0.75 + rnd() * 0.5;
      const tone = light > 1.25 ? 2 : light > 0.6 ? 1 : 0;
      circle(g, x + dx, -h * 0.68 + dy, R * (0.17 - tone * 0.035) * (0.7 + rnd() * 0.6), n[tone][(rnd() * 3) | 0]);
    }
    return;
  }
  for (const [layer, col] of greens.entries()) {
    for (let i = 0; i < 16; i++) {
      const a = rnd() * 6.3;
      const d = Math.sqrt(rnd()) * R * (1 - layer * 0.17);
      circle(g, x + Math.cos(a) * d * 1.08 - layer * R * 0.12, -h * 0.68 + Math.sin(a) * d * 0.95 - layer * R * 0.16, R * (0.36 - layer * 0.07), col);
    }
  }
}

function hedge(g, x0, x1, h, color = '#3c8a3b') {
  if (winter) color = '#8fa9b8';
  fillRR(g, x0, -h, x1 - x0, h + 4, 12, color);
  const rnd = makeRng(Math.round(x0 + x1 * 3 + 5000));
  for (let x = x0 + 8; x < x1 - 4; x += 9) circle(g, x, -h + 3 + rnd() * h * 0.6, 7 + rnd() * 5, rnd() > 0.5 ? shade(color, 0.14) : shade(color, -0.1));
}

const HOUSES = {
  // Red brick with the gable to the street: typical Münsterland
  gable(g, l, v) {
    const wall = ['#a5492f', '#8d4436', '#bb7249'][v % 3];
    bricks(g, -330, -520, 660, 520, wall);
    g.save();
    g.beginPath();
    g.moveTo(-330, -518);
    g.lineTo(0, -860);
    g.lineTo(330, -518);
    g.clip();
    bricks(g, -330, -860, 660, 345, wall);
    g.restore();
    g.fillStyle = '#6b3a2b';
    fillRR(g, 130, -850, 60, 150, 4, '#8d3f2a');
    poly(g, [[-372, -490], [0, -900], [372, -490], [338, -480], [0, -846], [-338, -480]], '#5c3a32');
    wallLight(g, -330, -520, 660, 520);
    win(g, l, -45, -680, 90, 110, { flowers: 0 });
    for (const x of [-250, -50, 150]) win(g, l, x, -450, 100, 120, { flowers: x === -50 ? 0 : 1, lit: x !== 150 });
    win(g, l, -260, -210, 120, 130, { flowers: 2, bars: 2 });
    win(g, l, 140, -210, 120, 130, { flowers: 2, bars: 2 });
    door(g, 0, 100, 215, ['#2d6a4a', '#1f5f91', '#7a3a8c'][v % 3]);
    hedge(g, -440, -90, 62);
    hedge(g, 90, 440, 62);
  },
  // Long side to the street, dormers and a dark roof
  eaves(g, l, v) {
    fillRR(g, -300, -800, 70, 160, 4, '#8d3f2a');
    tiles(g, [[-470, -470], [-400, -740], [400, -740], [470, -470]], ['#47525e', '#8f3b28', '#3d4a45'][v % 3]);
    bricks(g, -430, -475, 860, 475, ['#b8663f', '#a5523a', '#c98d5e'][v % 3]);
    wallLight(g, -430, -475, 860, 475);
    for (const x of [-250, 150]) {
      poly(g, [[x - 30, -520], [x - 30, -640], [x + 50, -700], [x + 130, -640], [x + 130, -520]], '#f3efe6');
      poly(g, [[x - 48, -630], [x + 50, -716], [x + 148, -630], [x + 130, -622], [x + 50, -690], [x - 30, -622]], '#333c46');
      win(g, l, x, -620, 100, 88);
    }
    for (const x of [-370, -190, 70, 260]) win(g, l, x, -425, 110, 120, { flowers: 3, lit: x !== 70 });
    for (const x of [-370, 260]) win(g, l, x, -200, 120, 120, { flowers: 1, bars: 2 });
    win(g, l, -190, -200, 120, 120, { bars: 2, lit: false });
    door(g, 90, 110, 215, ['#a33327', '#2d6a4a', '#1f5f91'][v % 3]);
    g.fillStyle = '#ffffff';
    for (let x = -470; x < 480; x += 26) {
      if (x > 10 && x < 170) continue;
      poly(g, [[x, 0], [x, -72], [x + 7, -84], [x + 14, -72], [x + 14, 0]], '#ffffff');
    }
    g.fillRect(-470, -58, 480, 8);
    g.fillRect(172, -58, 300, 8);
  },
  // Bright plastered house
  plaster(g, l, v) {
    const [top, bottom, shutter, doorColor] = [
      ['#fff3da', '#f0dcb4', '#3f7f56', '#1f5f91'], ['#e6f0f6', '#cbdde8', '#33618f', '#a33327'], ['#fbdccb', '#f0c3ac', '#7b5239', '#2d6a4a']
    ][v % 3];
    fillRR(g, 170, -830, 62, 160, 4, '#a5492f');
    tiles(g, [[-400, -540], [-250, -780], [250, -780], [400, -540]], '#a83d26');
    g.fillStyle = vGrad(g, -545, 0, top, bottom);
    g.fillRect(-350, -545, 700, 545);
    wallLight(g, -350, -545, 700, 545);
    g.fillStyle = shade(bottom, -0.16);
    g.fillRect(-350, -34, 700, 34);
    for (const x of [-280, -60, 160]) {
      win(g, l, x, -480, 110, 125, { flowers: 1 });
      g.fillStyle = shutter;
      g.fillRect(x - 40, -486, 32, 137);
      g.fillRect(x + 118, -486, 32, 137);
    }
    win(g, l, -280, -225, 130, 130, { bars: 2, flowers: 2 });
    win(g, l, 160, -225, 130, 130, { bars: 2, lit: false, flowers: 2 });
    door(g, 0, 110, 220, doorColor);
    hedge(g, -400, -100, 50, '#4a9a45');
    circle(g, 330, -40, 46, '#c8407a');
    circle(g, 370, -30, 36, '#d95a90');
  },
  // Flats as in Kinderhaus-Brüningheide
  flats(g, l) {
    g.fillStyle = vGrad(g, -1130, 0, '#eee7da', '#d8cfbe');
    g.fillRect(-470, -1130, 940, 1130);
    wallLight(g, -470, -1130, 940, 1130);
    g.fillStyle = '#5b6771';
    g.fillRect(-484, -1150, 968, 26);
    g.fillStyle = '#e0a13a';
    g.fillRect(-70, -1126, 140, 1126);
    for (let f = 0; f < 4; f++) {
      const y = -1070 + f * 262;
      win(g, l, -40, y + 10, 80, 150, { frame: '#ffffff', sill: false, lit: f !== 1 });
      for (const [i, x] of [-420, 130].entries()) {
        win(g, l, x + 10, y, 120, 160, { lit: (f + i) % 3 !== 0, sill: false });
        win(g, l, x + 170, y, 100, 160, { lit: (f + i) % 2 === 0, sill: false });
        g.fillStyle = 'rgba(0,0,0,.14)';
        g.fillRect(x - 6, y + 176, 306, 20);
        fillRR(g, x - 10, y + 98, 310, 84, 5, ['#4f9fd1', '#e2674a', '#6fb35a', '#e0a13a'][f]);
        for (let k = 0; k < 7; k++) circle(g, x + 20 + k * 42, y + 96, 9, k % 2 ? '#ef4e6e' : '#4d9c3f');
      }
    }
    door(g, 0, 120, 200, '#35506b');
    hedge(g, -480, -90, 60);
    hedge(g, 90, 480, 60);
  },
  // Gabled merchants' houses with arcades, as on the Prinzipalmarkt
  market(g, l) {
    for (const [i, x] of [-300, 0, 300].entries()) {
      const col = ['#d9c39a', '#c9a987', '#e3d3b0'][i];
      const top = [-930, -1010, -900][i];
      g.fillStyle = vGrad(g, top, 0, shade(col, 0.12), col);
      g.fillRect(x - 146, -640, 292, 640);
      // Stepped gable
      for (let s = 0; s < 5; s++) {
        const w = 292 - s * 58;
        const y = -640 + (s + 1) * ((top + 640) / 5);
        g.fillStyle = vGrad(g, top, -600, shade(col, 0.16), col);
        g.fillRect(x - w / 2, y, w, -600 - y);
        g.fillStyle = '#8f7a5a';
        g.fillRect(x - w / 2 - 4, y - 7, w + 8, 9);
      }
      circle(g, x, top + 95, 22, '#8f7a5a');
      circle(g, x, top + 95, 16, '#5d8097');
      for (const y of [-560, -400]) {
        for (const q of [-112, -34, 44]) win(g, l, x + q, y, 68, 110, { sill: false, lit: (q + y + i) % 3 !== 0 });
      }
      g.fillStyle = '#8f7a5a';
      g.fillRect(x - 146, -262, 292, 10);
      for (const q of [-73, 73]) {
        g.fillStyle = '#4b4238';
        g.beginPath();
        g.moveTo(x + q - 58, 0);
        g.lineTo(x + q - 58, -170);
        g.arc(x + q, -170, 58, Math.PI, 0);
        g.lineTo(x + q + 58, 0);
        g.fill();
        l.fillStyle = 'rgba(255,217,138,.75)';
        l.beginPath();
        l.moveTo(x + q - 50, 0);
        l.lineTo(x + q - 50, -165);
        l.arc(x + q, -165, 50, Math.PI, 0);
        l.lineTo(x + q + 50, 0);
        l.fill();
        fillRR(g, x + q - 40, -120, 80, 100, 4, ['#7fb7d4', '#e7b96a'][q > 0 ? 1 : 0]);
      }
    }
  }
};

const LANDMARKS = {
  church(g, l) {
    tiles(g, [[-120, -640], [-60, -900], [560, -900], [620, -640]], '#4b5560');
    bricks(g, -90, -645, 680, 645, '#a5492f');
    wallLight(g, -90, -645, 680, 645);
    for (const x of [60, 220, 380, 510]) {
      for (const c of [g, l]) {
        c.fillStyle = c === g ? vGrad(g, -520, -160, '#4a6fc0', '#c04a6e') : '#ffcf70';
        c.beginPath();
        c.moveTo(x - 32, -160);
        c.lineTo(x - 32, -440);
        c.quadraticCurveTo(x - 30, -500, x, -530);
        c.quadraticCurveTo(x + 30, -500, x + 32, -440);
        c.lineTo(x + 32, -160);
        c.fill();
      }
    }
    bricks(g, -380, -1250, 300, 1250, '#97402a');
    wallLight(g, -380, -1250, 300, 1250);
    poly(g, [[-400, -1245], [-230, -1800], [-60, -1245]], '#3f7f72');
    g.fillStyle = '#d9b13a';
    g.fillRect(-234, -1870, 8, 80);
    g.fillRect(-254, -1848, 48, 8);
    circle(g, -230, -1090, 70, '#f7f3e6');
    circle(g, -230, -1090, 60, '#17324d');
    g.strokeStyle = '#ffd98a';
    g.lineWidth = 9;
    g.beginPath();
    g.moveTo(-230, -1136);
    g.lineTo(-230, -1090);
    g.lineTo(-198, -1074);
    g.stroke();
    for (const y of [-900, -660]) for (const x of [-275, -185]) fillRR(g, x - 22, y, 44, 130, 22, '#2a2320');
    door(g, -230, 150, 270, '#5a3a22');
  },
  hbf(g, l) {
    g.fillStyle = vGrad(g, -760, 0, '#eef3f7', '#c8d3dc');
    g.fillRect(-900, -640, 1800, 640);
    wallLight(g, -900, -640, 1800, 640);
    fillRR(g, -960, -700, 1920, 70, 10, '#2c4a68');
    for (let x = -860; x < 860; x += 124) {
      g.fillStyle = vGrad(g, -600, -230, '#5fa0c6', '#c5e4f2');
      g.fillRect(x, -600, 110, 370);
      g.fillStyle = 'rgba(255,255,255,.35)';
      poly(g, [[x + 20, -600], [x + 50, -600], [x + 20, -230], [x - 0, -230]], 'rgba(255,255,255,.35)');
      l.fillStyle = '#ffe3a0';
      l.fillRect(x, -600, 110, 370);
    }
    g.fillStyle = '#334a5e';
    g.fillRect(-900, -215, 1800, 215);
    for (let x = -700; x < 700; x += 230) {
      fillRR(g, x, -190, 180, 190, 4, '#9fcbe0');
      l.fillStyle = '#ffe3a0';
      l.fillRect(x, -190, 180, 190);
    }
    sign(g, 'DB', -300, -300, 150, 100, '#ffffff', '#e0291c', 82);
    sign(g, 'Münster Hbf', 130, -300, 620, 100, '#17324d', '#ffffff', 82);
  },
  idenbrock(g, l) {
    bricks(g, -760, -560, 1520, 560, '#b8663f');
    wallLight(g, -760, -560, 1520, 560);
    g.fillStyle = '#e8edf1';
    g.fillRect(-780, -590, 1560, 40);
    for (let x = -690; x < 640; x += 190) win(g, l, x, -500, 130, 110, { bars: 2, lit: (x / 10) % 3 !== 0 });
    const shops = [['BÄCKER', '#e2452f'], ['EIS', '#f08ab6'], ['BÜCHER', '#2f8f57'], ['OBST', '#e59a1c']];
    shops.forEach(([name, col], i) => {
      const x = -565 + i * 375;
      fillRR(g, x - 160, -250, 320, 235, 4, '#bfe0ee');
      l.fillStyle = '#ffe3a0';
      l.fillRect(x - 160, -250, 320, 235);
      for (let k = 0; k < 8; k++) poly(g, [[x - 176 + k * 44, -330], [x - 132 + k * 44, -330], [x - 132 + k * 44, -262], [x - 154 + k * 44, -246], [x - 176 + k * 44, -262]], k % 2 ? '#ffffff' : col);
      sign(g, name, x, -358, 250, 50, '#fffaf0', '#17324d', 38);
      for (let k = 0; k < 5; k++) circle(g, x - 120 + k * 58, -44, 24, [col, '#ffd200', '#4d9c3f'][k % 3]);
    });
  },
  school(g, l) {
    bricks(g, -800, -610, 1600, 610, '#a8573a');
    wallLight(g, -800, -610, 1600, 610);
    g.fillStyle = '#47525e';
    g.fillRect(-830, -650, 1660, 48);
    for (let x = -740; x < 700; x += 205) {
      if (Math.abs(x + 80) < 110) continue;
      for (const y of [-540, -290]) win(g, l, x, y, 150, 150, { bars: 2, lit: (x + y) % 3 !== 0 });
    }
    fillRR(g, -150, -380, 300, 380, 6, '#f3efe6');
    door(g, 0, 190, 260, '#e59a1c');
    sign(g, 'SCHULE', 0, -330, 260, 70, '#1463b8', '#ffffff', 58);
    circle(g, 0, -530, 56, '#ffffff');
    circle(g, 0, -530, 48, '#17324d');
    g.fillStyle = '#ffffff';
    g.fillRect(-4, -566, 8, 40);
    g.fillRect(-4, -534, 30, 7);
    // Hopscotch colours on the wall
    ['#e2452f', '#ffb01f', '#42c06a', '#38a8f0'].forEach((c, i) => circle(g, -690 + i * 70, -60, 24, c));
  },
  charger(g) {
    fillRR(g, -640, -560, 1280, 60, 10, '#0a66b7');
    for (const x of [-600, 0, 600]) {
      g.fillStyle = '#5b6771';
      g.fillRect(x - 16, -510, 32, 510);
    }
    fillRR(g, -560, -470, 520, 420, 8, '#dfe6ec');
    for (let y = -450; y < -60; y += 34) {
      g.fillStyle = '#c1ccd5';
      g.fillRect(-552, y, 504, 5);
    }
    sign(g, 'BUS-DEPOT', -300, -530, 380, 50, '#0a66b7', '#ffffff', 40);
    fillRR(g, 210, -260, 150, 260, 14, '#f4f7f9');
    fillRR(g, 228, -238, 114, 70, 8, '#17324d');
    poly(g, [[300, -160], [256, -92], [284, -92], [272, -40], [320, -112], [290, -112]], '#42c06a');
    sign(g, 'STROM', 300, -530, 260, 50, '#42c06a', '#ffffff', 40);
  },
  bakery(g, l) {
    tiles(g, [[-440, -500], [-330, -760], [330, -760], [440, -500]], '#8d3f2a');
    g.fillStyle = vGrad(g, -505, 0, '#fff0cf', '#f0d7a4');
    g.fillRect(-400, -505, 800, 505);
    wallLight(g, -400, -505, 800, 505);
    for (const x of [-300, -60, 180]) win(g, l, x, -450, 120, 110, { flowers: 1 });
    fillRR(g, -350, -240, 420, 200, 6, '#bfe0ee');
    l.fillStyle = '#ffe3a0';
    l.fillRect(-350, -240, 420, 200);
    for (let k = 0; k < 6; k++) {
      g.fillStyle = ['#c98a3f', '#b87430', '#dba55c'][k % 3];
      g.beginPath();
      g.ellipse(-310 + k * 68, -66, 29, 17, 0, 0, 7);
      g.fill();
    }
    door(g, 210, 120, 220, '#8a4b1f');
    for (let k = 0; k < 14; k++) poly(g, [[-370 + k * 53, -330], [-317 + k * 53, -330], [-317 + k * 53, -256], [-343 + k * 53, -238], [-370 + k * 53, -256]], k % 2 ? '#ffffff' : '#e2452f');
    // Big pretzel sign
    g.strokeStyle = '#a5642a';
    g.lineWidth = 22;
    g.beginPath();
    g.arc(-42, -596, 40, 0.7, 5.4);
    g.arc(42, -596, 40, 4, 8.7);
    g.stroke();
  },
  station(g, l) {
    tiles(g, [[-620, -430], [-540, -640], [540, -640], [620, -430]], '#47525e');
    bricks(g, -560, -435, 1120, 435, '#b8663f');
    wallLight(g, -560, -435, 1120, 435);
    for (const x of [-480, -300, 180, 360]) win(g, l, x, -330, 120, 210, { bars: 2 });
    fillRR(g, -130, -520, 260, 520, 4, '#f3efe6');
    door(g, 0, 160, 270, '#35506b');
    circle(g, 0, -420, 62, '#ffffff');
    circle(g, 0, -420, 54, '#17324d');
    g.fillStyle = '#fff';
    g.fillRect(-4, -460, 8, 44);
    g.fillRect(-4, -424, 32, 8);
    sign(g, 'BAHNHOF', 0, -560, 360, 66, '#1463b8', '#ffffff', 54);
  },
  park(g) {
    tree(g, -520, 760, 5);
    tree(g, 560, 840, 9, ['#3c7d2c', '#62a63c', '#96cc58']);
    tree(g, 380, 560, 13);
    // Slide and swing
    g.strokeStyle = '#e2452f';
    g.lineWidth = 16;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(-250, 0);
    g.lineTo(-250, -250);
    g.moveTo(-190, 0);
    g.lineTo(-190, -250);
    for (let y = -40; y > -240; y -= 44) {
      g.moveTo(-250, y);
      g.lineTo(-190, y);
    }
    g.stroke();
    g.strokeStyle = '#ffd200';
    g.lineWidth = 26;
    g.beginPath();
    g.moveTo(-205, -245);
    g.quadraticCurveTo(-90, -190, -40, -70);
    g.quadraticCurveTo(-20, -22, 40, -20);
    g.stroke();
    poly(g, [[-270, -250], [-220, -330], [-170, -250]], '#1b7fd1');
    g.strokeStyle = '#1b7fd1';
    g.lineWidth = 14;
    g.beginPath();
    g.moveTo(90, 0);
    g.lineTo(130, -270);
    g.lineTo(300, -270);
    g.lineTo(340, 0);
    g.stroke();
    g.strokeStyle = '#5b6771';
    g.lineWidth = 5;
    g.beginPath();
    g.moveTo(180, -268);
    g.lineTo(164, -80);
    g.moveTo(240, -268);
    g.lineTo(224, -80);
    g.stroke();
    fillRR(g, 154, -84, 80, 12, 5, '#e2452f');
  }
};

/** [widthM, heightM] of each sprite */
const SIZE = {
  gable: [9.6, 9.4], eaves: [10.2, 8.4], plaster: [9, 8.6], flats: [10.4, 11.8], market: [9.6, 10.6],
  church: [13.6, 19], hbf: [20, 8.6], idenbrock: [16.2, 6.4], school: [17, 6.8], charger: [13.6, 6], bakery: [9.6, 8], station: [13, 7], park: [15.4, 9.2],
  tree1: [6, 8], tree2: [6.6, 8.6], tree3: [5.4, 7], bush: [3.6, 1.6], lamp: [2.6, 7], bikes: [4.4, 1.5],
  snowman: [2.5, 2.7], fir: [4, 6], sledge: [3, 1.7], heap: [4.4, 1.3]
};

const SMALL = {
  tree1: (g) => tree(g, 0, 740, 3),
  tree2: (g) => tree(g, 0, 800, 11, ['#3c7d2c', '#62a63c', '#96cc58']),
  tree3: (g) => tree(g, 0, 640, 17, ['#2a6f45', '#3f9058', '#69b477']),
  bush(g) {
    const [a, b] = winter ? ['#93aabd', '#b5c8d8'] : ['#3c8a3b', '#4a9a45'];
    [[-90, 48, a], [-40, 66, b], [20, 58, a], [80, 46, b]].forEach(([x, r, c]) => circle(g, x, -r * 0.7, r, c));
    // In winter only red berries are left
    if (winter) for (let i = 0; i < 9; i++) circle(g, -112 + i * 27, -20 - ((i * 37) % 40), 5, '#d8342a');
    else for (let i = 0; i < 12; i++) circle(g, -120 + i * 21, -26 - ((i * 37) % 58), 6.5, ['#ff8fa5', '#ffffff', '#ffcf33'][i % 3]);
  },
  lamp(g, l) {
    g.fillStyle = '#3a4650';
    g.fillRect(-7, -640, 14, 640);
    g.fillRect(-12, -80, 24, 80);
    g.fillRect(-7, -650, 100, 11);
    fillRR(g, 52, -648, 62, 15, 6, '#56636e');
    fillRR(l, 56, -636, 54, 9, 4, '#fff1c0');
  },
  snowman(g) {
    const ball = (y, r) => {
      circle(g, 0, y, r, '#cfdcec');
      circle(g, -r * 0.08, y - r * 0.08, r * 0.9, '#fbfdff');
    };
    g.strokeStyle = '#6e4a2c';
    g.lineWidth = 7;
    g.lineCap = 'round';
    for (const s of [-1, 1]) {
      g.beginPath();
      g.moveTo(s * 30, -120);
      g.lineTo(s * 92, -158);
      g.moveTo(s * 74, -147);
      g.lineTo(s * 84, -176);
      g.stroke();
    }
    ball(-48, 54);
    ball(-116, 42);
    ball(-172, 31);
    for (const y of [-130, -112, -94]) circle(g, 0, y, 4.5, '#2a2f38');
    for (const x of [-11, 11]) circle(g, x, -179, 4.2, '#20252d');
    for (let i = -2; i <= 2; i++) circle(g, i * 6, -158 - Math.abs(i) * 1.8, 2.1, '#20252d');
    poly(g, [[-3, -173], [30, -166], [-2, -164]], '#ff8a1e');
    // Scarf and hat
    fillRR(g, -31, -152, 62, 13, 6, '#e2452f');
    fillRR(g, 10, -146, 15, 40, 5, '#c93424');
    fillRR(g, -38, -206, 76, 9, 4, '#27313c');
    fillRR(g, -25, -244, 50, 42, 6, '#27313c');
    fillRR(g, -25, -214, 50, 9, 2, '#e2452f');
  },
  fir(g, l) {
    fillRR(g, -13, -50, 26, 50, 4, '#6e4a2c');
    const rnd = makeRng(8);
    for (const [y, w, h] of [[-36, 165, 210], [-170, 132, 185], [-292, 98, 160], [-400, 62, 135]]) {
      const branches = (dy, k, colour) => {
        g.fillStyle = colour;
        g.beginPath();
        g.moveTo(0, y - h + dy);
        g.quadraticCurveTo(w * 0.4 * k, y - h * 0.45 + dy, w * k, y + dy);
        for (let i = 1; i <= 8; i++) g.quadraticCurveTo(w * k * (1 - (i - 0.5) / 4), y + dy + (i % 2 ? 20 : 12) * k, w * k * (1 - i / 4), y + dy);
        g.quadraticCurveTo(-w * 0.4 * k, y - h * 0.45 + dy, 0, y - h + dy);
        g.fill();
      };
      branches(0, 1, '#2f7350');
      branches(-24, 0.86, '#c3d5e6');
      branches(-32, 0.8, '#f8fbff');
      // Fairy lights hang along the branches; at night they shine
      for (let i = 0; i < 6; i++) {
        const u = (i + 0.5) / 6;
        const [x, yy] = [w * (u * 1.7 - 0.85), y - 14 + Math.sin(u * Math.PI) * 14 + rnd() * 6];
        const colour = ['#ffd23c', '#ff5a4a', '#5ac8ff', '#7be07a'][(i + Math.round(w)) % 4];
        circle(g, x, yy, 8, colour);
        circle(l, x, yy, 26, `${colour}44`);
        circle(l, x, yy, 9, colour);
      }
    }
    const star = (c) => poly(c, Array.from({ length: 10 }, (_, i) => [Math.sin(i * 0.6283) * (i % 2 ? 12 : 28), -546 - Math.cos(i * 0.6283) * (i % 2 ? 12 : 28)]), '#ffd23c');
    circle(l, 0, -546, 48, '#ffd23c44');
    star(g);
    star(l);
  },
  sledge(g) {
    g.strokeStyle = '#a8713d';
    g.lineWidth = 10;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(-100, -8);
    g.lineTo(70, -8);
    g.quadraticCurveTo(112, -8, 104, -52);
    for (const x of [-70, 40]) {
      g.moveTo(x, -10);
      g.lineTo(x + 6, -44);
    }
    g.stroke();
    fillRR(g, -104, -58, 196, 15, 5, '#d8342a');
    g.strokeStyle = '#59626c';
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(104, -52);
    g.quadraticCurveTo(140, -20, 128, -4);
    g.stroke();
    // Three big snowballs to take home
    for (const [x, y, r] of [[-62, -84, 27], [-8, -84, 27], [-34, -124, 25]]) {
      circle(g, x, y, r, '#cfdcec');
      circle(g, x - 3, y - 3, r * 0.88, '#fbfdff');
    }
  },
  heap(g) {
    for (const [x, r] of [[-130, 60], [-60, 84], [20, 98], [100, 70], [150, 46]]) {
      g.fillStyle = '#cbd9ea';
      g.beginPath();
      g.ellipse(x, 0, r, r, 0, Math.PI, 0);
      g.fill();
      g.fillStyle = '#fafcff';
      g.beginPath();
      g.ellipse(x - 5, 0, r * 0.88, r * 0.92, 0, Math.PI, 0);
      g.fill();
    }
  },
  bikes(g) {
    ['#1b7fd1', '#e2452f', '#2f8f57'].forEach((c, i) => {
      const x = -120 + i * 105;
      g.strokeStyle = '#1b2027';
      g.lineWidth = 5;
      for (const q of [-44, 44]) {
        g.beginPath();
        g.arc(x + q, -34, 31, 0, 7);
        g.stroke();
      }
      g.strokeStyle = c;
      g.lineWidth = 6;
      g.beginPath();
      g.moveTo(x - 44, -34);
      g.lineTo(x - 4, -36);
      g.lineTo(x + 30, -84);
      g.lineTo(x - 18, -84);
      g.lineTo(x - 4, -36);
      g.moveTo(x + 44, -34);
      g.lineTo(x + 28, -104);
      g.stroke();
    });
  }
};

export const HOUSE_KINDS = Object.keys(HOUSES);
export const spriteWidth = (kind) => SIZE[kind][0];

// ---------------------------------------------------------------- painted houses of the picture book

/** kind -> painting. Where there is no painting, the drawn house gets an ink outline. */
const PAINTED = {
  gable: 'house-brick', eaves: 'house-plaster', plaster: 'house-plaster', church: 'church', hbf: 'hbf',
  idenbrock: 'idenbrock', school: 'school', bakery: 'bakery', park: 'park'
};
/** The picture of a house: in winter the one with snow on its roof. */
export const painting = (name, style) => `${isWinter(style) ? 'snow' : 'wimmel'}-${name}`;
const WIDER = { gable: 1.12, eaves: 1.02, plaster: 1.08, church: 1.16, bakery: 1.06 }; // paving and hedges stick out
/** Houses in a row must not look like copies: a wash of colour. Signs are only on landmarks, which keep theirs. */
const WASH = ['rgba(255,255,255,0)', 'rgba(255,214,150,.42)', 'rgba(196,214,235,.5)'];

function paintedSprite(kind, name, pxm, variant, lights, style) {
  const pic = image(lights ? `wimmel-${name}-lit` : painting(name, style));
  if (!pic) return null;
  const { w, h, ground } = WIMMEL[name];
  const pw = SIZE[kind][0] * (WIDER[kind] || 1) * pxm;
  const ph = (pw * h) / w;
  const c = makeCanvas(pw, ph);
  const g = c.getContext('2d');
  g.imageSmoothingQuality = 'high';
  const house = kind in HOUSES;
  if (house && variant === 1) {
    g.translate(c.width, 0);
    g.scale(-1, 1);
  }
  g.drawImage(pic, 0, 0, c.width, c.height);
  if (house && variant && !lights) {
    const mask = makeCanvas(c.width, c.height);
    mask.getContext('2d').drawImage(c, 0, 0);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = 'multiply';
    g.fillStyle = WASH[variant];
    g.fillRect(0, 0, c.width, c.height);
    g.globalCompositeOperation = 'destination-in';
    g.drawImage(mask, 0, 0);
  }
  return { canvas: c, base: ph * (1 - ground) };
}

/** Pen outline round the silhouette and a little warm paper on the colours. */
export function inked(canvas, width, { ink, wash = 'rgba(255,232,196,.5)' } = {}) {
  const { width: w, height: h } = canvas;
  const line = makeCanvas(w, h);
  const l = line.getContext('2d');
  for (let i = 0; i < 12; i++) l.drawImage(canvas, Math.cos(i * 0.5236) * width, Math.sin(i * 0.5236) * width);
  l.globalCompositeOperation = 'source-in';
  l.fillStyle = ink;
  l.fillRect(0, 0, w, h);
  const g = canvas.getContext('2d');
  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalCompositeOperation = 'destination-over';
  g.drawImage(line, 0, 0);
  g.globalCompositeOperation = 'source-atop';
  g.globalAlpha = 0.16;
  g.fillStyle = wash;
  g.fillRect(0, 0, w, h);
  g.restore();
  return canvas;
}

const SNOWY = ['snowman', 'fir', 'sledge', 'heap']; // white enough as they are
/** Snow, `t` pixels thick, on everything that faces the sky: the silhouette minus the silhouette moved down. */
function snowOn(canvas, t) {
  const g = canvas.getContext('2d');
  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  for (const [colour, k] of [['#b9cbe3', 1.35], ['#fafcff', 1]]) {
    const layer = makeCanvas(canvas.width, canvas.height);
    const l = layer.getContext('2d');
    l.drawImage(canvas, 0, 0);
    l.globalCompositeOperation = 'destination-out';
    l.drawImage(canvas, 0, Math.max(1, t * k));
    l.globalCompositeOperation = 'source-in';
    l.fillStyle = colour;
    l.fillRect(0, 0, layer.width, layer.height);
    g.drawImage(layer, 0, 0);
  }
  g.restore();
}

// ---------------------------------------------------------------- sprite store

const MAX_BYTES = 72 * 1024 * 1024;
const cache = new Map(); // least recently used first
let bytes = 0;
const nowhere = typeof document === 'undefined' ? null : makeCanvas(1, 1).getContext('2d');

/**
 * pxm = device pixels per metre; the variant only changes the colours of houses.
 * Returns { canvas, base }: `base` = pixels below the ground line.
 */
export function getSprite(kind, pxm, { variant = 0, lights = false, style = 'storybook' } = {}) {
  const name = isPainted(style) ? PAINTED[kind] : null;
  const ready = name ? Boolean(image(painting(name, style))) : style === 'realistic' && Boolean(image('tex-brick-n') && image('tex-roof-n'));
  const key = `${style}_${kind}_${variant}_${pxm.toFixed(1)}_${lights}_${ready}`;
  let sprite = cache.get(key);
  if (sprite) {
    cache.delete(key);
    cache.set(key, sprite);
    return sprite;
  }
  sprite = (ready && name && paintedSprite(kind, name, pxm, variant, lights, style)) || drawnSprite(kind, pxm, variant, lights, style);
  // The night picture may still be on its way: then this one is only good for now.
  if (name && ready && lights && WIMMEL[name].lit && !image(`wimmel-${name}-lit`)) return { canvas: makeCanvas(1, 1), base: 0 };
  sprite.bytes = sprite.canvas.width * sprite.canvas.height * 4;
  bytes += sprite.bytes;
  cache.set(key, sprite);
  for (const [k, old] of cache) {
    if (bytes <= MAX_BYTES || k === key) break;
    cache.delete(k);
    bytes -= old.bytes;
  }
  return sprite;
}

function drawnSprite(kind, pxm, variant, lights, style) {
  const [w, h] = SIZE[kind];
  const canvas = makeCanvas(w * pxm, h * pxm);
  const g = canvas.getContext('2d');
  g.translate(canvas.width / 2, canvas.height - 0.1 * pxm);
  g.scale(pxm / 100, pxm / 100);
  real = style === 'realistic';
  winter = isWinter(style);
  ppcm = pxm / 100;
  const paint = HOUSES[kind] || LANDMARKS[kind] || SMALL[kind];
  if (lights) paint(nowhere, g, variant);
  else {
    paint(g, nowhere, variant);
    if (winter && !SNOWY.includes(kind)) snowOn(canvas, (kind === 'lamp' || kind === 'bikes' ? 0.07 : 0.2) * pxm);
    if (!real) inked(canvas, Math.max(0.8, (LOOK_2D[style].inkWidth * pxm) / 100), LOOK_2D[style]);
  }
  return { canvas, base: 0.1 * pxm };
}
