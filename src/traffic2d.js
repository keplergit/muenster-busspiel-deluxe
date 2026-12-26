/** Other vehicles from the side, in centimetres. Centre at x = 0, driving towards +x, road at y = 0. */
import { VEHICLE_LENGTH } from './traffic.js';
import { drawWheel } from './bus2d.js';
import { drawHead } from './people2d.js';
import { PEOPLE } from './people.js';
import { circle, fillRR, FONT, glow, poly, shade, snowCap, vGrad } from './draw2d.js';

const BLUE = '60,150,255';
const ORANGE = '255,150,30';

function label(ctx, mirrored, text, x, y, size, color, align = 'center') {
  ctx.save();
  ctx.translate(x, y);
  if (mirrored) ctx.scale(-1, 1);
  ctx.fillStyle = color;
  ctx.font = `900 ${size}px ${FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 0, 0);
  ctx.restore();
}

function pane(ctx, pts) {
  poly(ctx, pts, '#23323f');
  ctx.save();
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.clip();
  ctx.fillStyle = 'rgba(160,210,240,.45)';
  ctx.fillRect(-1000, -400, 2000, 400);
  ctx.fillStyle = 'rgba(255,255,255,.28)';
  const [x0] = pts[0];
  poly(ctx, [[x0 + 30, -400], [x0 + 60, -400], [x0 + 10, 0], [x0 - 20, 0]], 'rgba(255,255,255,.28)');
  ctx.restore();
}

function beacon(ctx, x, y, on, rgb) {
  fillRR(ctx, x - 14, y - 15, 28, 16, 6, on ? `rgb(${rgb})` : shade('#3c5878', -0.1));
  if (on) glow(ctx, x, y - 8, 85, rgb, 0.95);
}

const body = (ctx, pts, color) => {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(...pts[0]);
  for (const p of pts.slice(1)) (p.length === 4 ? ctx.quadraticCurveTo(...p) : ctx.lineTo(...p));
  ctx.closePath();
  ctx.fill();
};

const DRAW = {
  car(ctx, v) {
    const c = v.color;
    body(ctx, [[-218, -40], [-220, -88, -196, -92], [-150, -96], [-104, -146, -60, -148], [40, -148], [86, -146, 122, -98], [196, -88], [220, -84, 219, -40]], vGrad(ctx, -148, -30, shade(c, 0.22), c, shade(c, -0.28)));
    pane(ctx, [[-134, -98], [-92, -138], [-8, -138], [-8, -98]]);
    pane(ctx, [[2, -98], [2, -138], [44, -138], [102, -98]]);
    drawHead(ctx, PEOPLE[v.id % PEOPLE.length], 34, -112, 14, 'side');
    ctx.fillStyle = 'rgba(0,0,0,.18)';
    ctx.fillRect(-3, -98, 3, 58);
    ctx.fillRect(-206, -52, 412, 8);
    fillRR(ctx, 196, -84, 22, 14, 5, '#fffbe0');
    fillRR(ctx, -220, -86, 18, 14, 5, '#e0291c');
    return { wheels: [-132, 132], r: 33 };
  },
  truck(ctx, v, m) {
    fillRR(ctx, -408, -365, 590, 300, 10, vGrad(ctx, -365, -65, '#ffffff', '#dde5ec'));
    ctx.fillStyle = '#e2452f';
    ctx.fillRect(-408, -140, 590, 26);
    for (const [i, c] of ['#e2452f', '#ffb01f', '#42c06a', '#8b46d1'].entries()) circle(ctx, -300 + i * 110, -240, 34, c);
    label(ctx, m, 'OBST & GEMÜSE', -112, -170, 34, '#17324d');
    body(ctx, [[196, -60], [196, -300, 226, -304], [330, -304], [372, -300, 388, -190], [404, -170], [406, -60]], vGrad(ctx, -304, -60, shade(v.color, 0.2), shade(v.color, -0.18)));
    pane(ctx, [[262, -190], [262, -282], [330, -282], [362, -190]]);
    drawHead(ctx, PEOPLE[1], 300, -214, 18, 'side');
    ctx.fillStyle = '#2b333b';
    ctx.fillRect(-408, -70, 815, 22);
    fillRR(ctx, 388, -100, 18, 20, 5, '#fffbe0');
    return { wheels: [-310, -200, 290], r: 48 };
  },
  bus(ctx, v, m) {
    fillRR(ctx, -600, -302, 1200, 272, 26, vGrad(ctx, -302, -30, '#0f78d3', '#0a5396'));
    fillRR(ctx, -590, -256, 1186, 130, 14, '#14202b');
    for (let x = -570; x < 480; x += 148) pane(ctx, [[x, -136], [x, -246], [x + 136, -246], [x + 136, -136]]);
    pane(ctx, [[500, -110], [500, -246], [570, -246], [592, -110]]);
    [0, 2, 3, 6].forEach((i) => drawHead(ctx, PEOPLE[(i + v.id) % PEOPLE.length], -500 + i * 148, -170, 18, 'side'));
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(-600, -92, 1200, 18);
    ctx.fillStyle = '#35b34a';
    ctx.fillRect(-600, -72, 1200, 12);
    fillRR(ctx, 300, -298, 190, 38, 6, '#05080c');
    label(ctx, m, `${v.lineNum} Münster`, 395, -278, 28, '#ffb52e');
    fillRR(ctx, 580, -96, 20, 16, 5, '#fffbe0');
    return { wheels: [-260, 325], r: 50 };
  },
  garbage(ctx, v, m) {
    body(ctx, [[-420, -70], [-420, -180], [-350, -330], [150, -330], [150, -70]], vGrad(ctx, -330, -70, '#ffa24a', '#ef7d17'));
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(-340, -240, 470, 60);
    label(ctx, m, 'AWM MÜNSTER', -105, -209, 44, '#ef7d17');
    ctx.strokeStyle = 'rgba(120,50,0,.35)';
    ctx.lineWidth = 6;
    for (let x = -280; x < 140; x += 70) {
      ctx.beginPath();
      ctx.moveTo(x, -170);
      ctx.lineTo(x, -80);
      ctx.stroke();
    }
    fillRR(ctx, -432, -150, 50, 84, 8, '#4d565e');
    body(ctx, [[166, -60], [166, -290, 196, -294], [330, -294], [382, -290, 398, -190], [416, -168], [418, -60]], vGrad(ctx, -294, -60, '#ffb060', '#e06f10'));
    pane(ctx, [[256, -180], [256, -272], [330, -272], [372, -180]]);
    drawHead(ctx, PEOPLE[2], 300, -204, 18, 'side');
    ctx.fillStyle = '#2b333b';
    ctx.fillRect(-420, -72, 838, 24);
    fillRR(ctx, 398, -100, 20, 20, 5, '#fffbe0');
    return { wheels: [-270, -160, 290], r: 48, beacons: [[230, -294, 0], [-300, -330, 1]], rgb: ORANGE };
  },
  /** Snowplough: blade in front, grit behind. */
  plough(ctx, v, m) {
    body(ctx, [[-420, -86], [-440, -250], [96, -250], [70, -86]], vGrad(ctx, -250, -86, '#ffb13c', '#e88410'));
    ctx.fillStyle = '#c9b48f'; // grit
    ctx.beginPath();
    ctx.ellipse(-172, -250, 236, 46, 0, Math.PI, 0);
    ctx.fill();
    ctx.fillStyle = 'rgba(120,60,0,.28)';
    for (let x = -390; x < 80; x += 92) ctx.fillRect(x, -244, 9, 156);
    label(ctx, m, 'WINTERDIENST', -172, -168, 52, '#ffffff');
    body(ctx, [[130, -60], [130, -292, 160, -296], [300, -296], [346, -292, 360, -190], [376, -168], [378, -60]], vGrad(ctx, -296, -60, '#ffbd58', '#ea860f'));
    pane(ctx, [[196, -184], [196, -274], [300, -274], [336, -184]]);
    drawHead(ctx, PEOPLE[7], 250, -206, 18, 'side');
    ctx.fillStyle = '#2b333b';
    ctx.fillRect(-420, -84, 800, 26);
    // Red and white stripes on the blade, which pushes a wave of snow
    fillRR(ctx, 372, -78, 40, 20, 4, '#39424c');
    body(ctx, [[408, -8], [398, -70, 424, -128], [446, -128], [424, -66, 440, -8]], '#e2452f');
    poly(ctx, [[405, -46], [404, -70], [428, -62], [429, -38]], '#ffffff');
    poly(ctx, [[411, -96], [420, -118], [441, -114], [434, -90]], '#ffffff');
    for (const [x, y, r] of [[448, -22, 26], [468, -14, 20], [456, -48, 17], [482, -34, 9], [474, -62, 7]]) {
      circle(ctx, x, y, r, '#c3d3e8');
      circle(ctx, x - 2, y - 2, r * 0.86, '#fbfdff');
    }
    fillRR(ctx, 358, -112, 20, 20, 5, '#fffbe0');
    return { wheels: [-300, -196, 262], r: 48, beacons: [[182, -296, 0], [270, -296, 1]], rgb: ORANGE };
  },
  fire(ctx, v, m) {
    fillRR(ctx, -418, -310, 836, 254, 20, vGrad(ctx, -310, -56, '#f0382b', '#b8160f'));
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(-418, -118, 836, 26);
    ctx.fillStyle = '#ffe14d';
    ctx.fillRect(-418, -90, 836, 10);
    for (const x of [-386, -236, -86]) {
      fillRR(ctx, x, -284, 138, 146, 6, '#c9d2da');
      ctx.strokeStyle = '#98a5b1';
      ctx.lineWidth = 3;
      for (let y = -270; y < -142; y += 14) {
        ctx.beginPath();
        ctx.moveTo(x + 4, y);
        ctx.lineTo(x + 134, y);
        ctx.stroke();
      }
    }
    pane(ctx, [[84, -186], [84, -282], [190, -282], [190, -186]]);
    pane(ctx, [[232, -186], [232, -282], [372, -282], [398, -186]]);
    drawHead(ctx, PEOPLE[7], 136, -212, 18, 'side');
    drawHead(ctx, PEOPLE[6], 316, -212, 18, 'side');
    label(ctx, m, '112', 306, -152, 48, '#ffffff');
    label(ctx, m, 'FEUERWEHR', 136, -156, 22, '#ffffff');
    // Ladder
    ctx.strokeStyle = '#dfe6ec';
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(-400, -340);
    ctx.lineTo(170, -340);
    ctx.moveTo(-400, -320);
    ctx.lineTo(170, -320);
    for (let x = -380; x < 170; x += 44) {
      ctx.moveTo(x, -340);
      ctx.lineTo(x, -320);
    }
    ctx.stroke();
    fillRR(ctx, 398, -98, 20, 20, 5, '#fffbe0');
    return { wheels: [-240, 270], r: 50, beacons: [[250, -310, 0], [350, -310, 1], [-396, -310, 1]], rgb: BLUE };
  },
  ambulance(ctx, v, m) {
    fillRR(ctx, -330, -290, 420, 236, 14, vGrad(ctx, -290, -54, '#ffffff', '#dfe6ec'));
    body(ctx, [[70, -54], [70, -268], [150, -268], [196, -262, 246, -166], [310, -146, 326, -130], [332, -54]], vGrad(ctx, -268, -54, '#ffffff', '#e4eaef'));
    ctx.fillStyle = '#ff3b2a';
    ctx.fillRect(-330, -138, 656, 36);
    ctx.fillStyle = '#ffe14d';
    ctx.fillRect(-330, -100, 660, 10);
    pane(ctx, [[112, -156], [112, -244], [160, -244], [216, -156]]);
    drawHead(ctx, PEOPLE[6], 152, -180, 17, 'side');
    label(ctx, m, 'RETTUNGSDIENST', -124, -120, 30, '#ffffff');
    label(ctx, m, '112', -30, -190, 56, '#e0291c');
    ctx.fillStyle = '#e0291c';
    ctx.fillRect(-258, -250, 24, 84);
    ctx.fillRect(-288, -220, 84, 24);
    fillRR(ctx, 306, -122, 22, 18, 5, '#fffbe0');
    return { wheels: [-206, 208], r: 42, beacons: [[96, -290, 0], [-310, -290, 1]], rgb: BLUE };
  },
  police(ctx, v, m) {
    body(ctx, [[-258, -44], [-260, -196, -232, -200], [112, -200], [150, -198, 186, -132], [246, -116, 256, -100], [260, -44]], vGrad(ctx, -200, -44, '#f5f8fa', '#c3ccd4'));
    ctx.fillStyle = '#1463b8';
    ctx.fillRect(-259, -112, 512, 46);
    ctx.fillStyle = '#e3ff4d';
    ctx.fillRect(-259, -118, 490, 7);
    pane(ctx, [[-236, -124], [-236, -186], [-116, -186], [-116, -124]]);
    pane(ctx, [[-106, -124], [-106, -186], [8, -186], [8, -124]]);
    pane(ctx, [[18, -124], [18, -186], [108, -186], [146, -124]]);
    drawHead(ctx, PEOPLE[3], 76, -142, 16, 'side');
    label(ctx, m, 'POLIZEI', -56, -88, 42, '#ffffff');
    fillRR(ctx, 236, -98, 22, 18, 5, '#fffbe0');
    fillRR(ctx, -262, -150, 14, 46, 5, '#e0291c');
    return { wheels: [-162, 160], r: 36, beacons: [[-34, -200, 0], [28, -200, 1]], rgb: BLUE };
  }
};

/** Where snow stays on a vehicle: [from, to, height] in cm */
const SNOW_ON = {
  car: [[-66, 44, -148], [-196, -152, -94]], truck: [[-404, 178, -365], [222, 334, -304]], bus: [[-582, 582, -302]], garbage: [[-346, 146, -330], [192, 334, -294]],
  plough: [[160, 306, -296]], fire: [[190, 408, -309]], ambulance: [[-322, 84, -290]], police: [[-232, 112, -201]]
};

export function drawVehicle(ctx, v, { mirrored = false, time = 0, night = false, snow = false } = {}) {
  const half = (VEHICLE_LENGTH[v.type] * 100) / 2;
  ctx.fillStyle = 'rgba(15,25,40,.3)';
  ctx.beginPath();
  ctx.ellipse(0, 2, half * 1.02, 13, 0, 0, 7);
  ctx.fill();
  const r = DRAW[v.type](ctx, v, mirrored);
  if (snow) for (const [x0, x1, y] of SNOW_ON[v.type]) snowCap(ctx, x0, x1, y, 11);
  for (const x of r.wheels) {
    circle(ctx, x, -r.r, r.r * 1.18, 'rgba(10,15,22,.8)');
    drawWheel(ctx, x, -r.r, r.r, (v.odo * 100) / r.r, '#6d7985');
  }
  const flash = Math.floor(time * 5.5) % 2;
  for (const [x, y, k] of r.beacons || []) beacon(ctx, x, y, flash === k, r.rgb);
  if (night) {
    const g = ctx.createLinearGradient(half, 0, half + 520, 0);
    g.addColorStop(0, 'rgba(255,246,200,.5)');
    g.addColorStop(1, 'rgba(255,246,200,0)');
    poly(ctx, [[half - 4, -96], [half + 520, -150], [half + 520, 30], [half - 4, -72]], g);
  }
}

/** A cyclist ("Leeze" is Münster's word for a bike). Rear wheel at x = -52, front wheel at x = 52. */
export function drawCyclist(ctx, c, time = 0) {
  const a = c.phase * 2.2;
  ctx.fillStyle = 'rgba(15,25,40,.25)';
  ctx.beginPath();
  ctx.ellipse(0, 1, 88, 8, 0, 0, 7);
  ctx.fill();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const x of [-52, 52]) {
    ctx.strokeStyle = '#1b2027';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(x, -34, 32, 0, 7);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(120,135,150,.8)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const q = a * 1.6 + (i * Math.PI) / 6;
      ctx.moveTo(x + Math.cos(q) * 30, -34 + Math.sin(q) * 30);
      ctx.lineTo(x - Math.cos(q) * 30, -34 - Math.sin(q) * 30);
    }
    ctx.stroke();
  }
  const hip = [-20, -98];
  const crank = [-4, -36];
  const leg = (off, col) => {
    const p = [crank[0] + Math.cos(a + off) * 16, crank[1] + Math.sin(a + off) * 16];
    const knee = [(hip[0] + p[0]) / 2 + 22, (hip[1] + p[1]) / 2 - 6];
    ctx.strokeStyle = col;
    ctx.lineWidth = 13;
    ctx.beginPath();
    ctx.moveTo(...hip);
    ctx.lineTo(...knee);
    ctx.lineTo(...p);
    ctx.stroke();
    fillRR(ctx, p[0] - 7, p[1], 22, 8, 4, '#2a2320');
  };
  leg(Math.PI, '#24384f');
  ctx.strokeStyle = '#1f8a45';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(-52, -34);
  ctx.lineTo(...crank);
  ctx.lineTo(38, -86);
  ctx.lineTo(-22, -84);
  ctx.lineTo(...crank);
  ctx.moveTo(-22, -84);
  ctx.lineTo(-52, -34);
  ctx.moveTo(52, -34);
  ctx.lineTo(36, -100);
  ctx.lineTo(26, -108);
  ctx.stroke();
  fillRR(ctx, -38, -96, 30, 8, 4, '#2b2118');
  leg(0, '#33506e');
  ctx.strokeStyle = c.color;
  ctx.lineWidth = 27;
  ctx.beginPath();
  ctx.moveTo(-18, -108);
  ctx.lineTo(-4, -142);
  ctx.stroke();
  ctx.lineWidth = 10;
  ctx.strokeStyle = shade(c.color, -0.15);
  ctx.beginPath();
  ctx.moveTo(0, -142);
  ctx.lineTo(14, -118);
  ctx.lineTo(28, -108);
  ctx.stroke();
  drawHead(ctx, PEOPLE[(c.id * 3) % PEOPLE.length], 6, -172, 16, 'side', time);
  ctx.fillStyle = c.helmet;
  ctx.beginPath();
  ctx.arc(5, -176, 18, Math.PI * 0.98, Math.PI * 2.02);
  ctx.fill();
}
