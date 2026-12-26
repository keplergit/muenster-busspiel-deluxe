/** The player's bus from the side, in centimetres. Front bumper at x = 0, driving towards +x, road at y = 0. */
import { BUS_TYPES } from './routes.js';
import { BODY, busSpec, signRows } from './busSpec.js';
import { liveryById, paintBusLabel, paintBusSide } from './liveries.js';
import { drawHead } from './people2d.js';
import { DRIVER } from './people.js';
import { drawBusWheel } from './wheels.js';
import { LOOK_2D } from './visualStyle.js';
import { circle, fillRR, FONT, glow, makeCanvas, rr, shade, snowCap, vGrad } from './draw2d.js';

const TOP = -BODY.roof * 100;
const SKIRT = -BODY.skirt * 100;
const WIN_T = -BODY.winTop * 100;
const WIN_B = -BODY.winBottom * 100;
const H = SKIRT - TOP;
export const WHEEL_R = 50;

function bodyPath(ctx, len) {
  ctx.beginPath();
  ctx.moveTo(-len + 10, SKIRT);
  ctx.quadraticCurveTo(-len, SKIRT, -len, SKIRT - 14);
  ctx.lineTo(-len + 3, TOP + 26);
  ctx.quadraticCurveTo(-len + 5, TOP, -len + 32, TOP);
  ctx.lineTo(-46, TOP);
  ctx.quadraticCurveTo(-20, TOP, -14, TOP + 34);
  ctx.quadraticCurveTo(0, -165, 0, -110);
  ctx.lineTo(0, SKIRT - 12);
  ctx.quadraticCurveTo(0, SKIRT, -14, SKIRT);
  ctx.closePath();
}

const shells = new Map();

/** The painted shell with window and door openings, pre-rendered because it only changes with the paint job. */
function shell(o, spec, ppcm) {
  const len = spec.len * 100;
  const key = [o.type, o.livery, o.line.num, o.dest, o.facing, ppcm.toFixed(3), o.style].join('_');
  if (shells.has(key)) return shells.get(key);
  if (shells.size > 14) shells.clear();

  const pad = 12;
  const c = makeCanvas((len + pad * 2) * ppcm, (H + pad * 2) * ppcm);
  const g = c.getContext('2d');
  g.scale(ppcm, ppcm);
  g.translate(len + pad, -TOP + pad);
  const livery = liveryById(o.livery);
  const electric = BUS_TYPES[o.type].isElectric;
  const real = o.style === 'realistic';

  g.save();
  bodyPath(g, len);
  g.clip();
  g.save();
  g.translate(-len, TOP);
  paintBusSide(g, livery, len, H, { facing: 1, electric });
  g.restore();
  // Lettering has to stay readable when the whole bus is mirrored.
  g.save();
  if (o.facing < 0) g.scale(-1, 1);
  g.translate(o.facing < 0 ? 0 : -len, TOP);
  paintBusLabel(g, livery, spec, H, { facing: o.facing });
  g.restore();

  if (real) {
    // Glossy paint: sky in the shoulder, the dark street in the lower half, light on the edge
    g.fillStyle = vGrad(g, WIN_B, SKIRT, 'rgba(255,255,255,.34)', 'rgba(255,255,255,.1)', 'rgba(8,16,30,.16)', 'rgba(255,255,255,.05)', 'rgba(8,14,26,.42)');
    g.fillRect(-len, WIN_B, len, SKIRT - WIN_B);
    g.fillStyle = 'rgba(255,255,255,.5)';
    g.fillRect(-len, WIN_B + 17, len, 2.2);
    const round = g.createLinearGradient(-70, 0, 0, 0); // the front curves away from the light
    round.addColorStop(0, 'rgba(0,10,30,0)');
    round.addColorStop(1, 'rgba(0,10,30,.38)');
    g.fillStyle = round;
    g.fillRect(-70, TOP, 70, H);
  }
  g.fillStyle = livery.roof;
  g.fillRect(-len, TOP, len, 17);
  if (real) {
    g.fillStyle = vGrad(g, TOP, TOP + 17, 'rgba(255,255,255,.55)', 'rgba(20,40,70,.3)');
    g.fillRect(-len, TOP, len, 17);
  }
  g.fillStyle = '#101820';
  g.fillRect(-len + 12, WIN_T - 14, len - 12, WIN_B - WIN_T + 26);
  // Panel joints
  g.strokeStyle = real ? 'rgba(0,10,25,.34)' : 'rgba(0,15,35,.16)';
  g.lineWidth = 1.4;
  for (let x = -len + 150; x < -80; x += 150) {
    g.beginPath();
    g.moveTo(x, WIN_B + 14);
    g.lineTo(x, SKIRT);
    g.stroke();
  }
  g.fillStyle = 'rgba(0,0,0,.35)';
  g.fillRect(-len, SKIRT - 7, len, 7);
  g.restore();

  // Cut the openings
  g.globalCompositeOperation = 'destination-out';
  g.fillStyle = '#000';
  for (const [a, b] of spec.panesRight) {
    rr(g, -b * 100, WIN_T, (b - a) * 100, WIN_B - WIN_T, 9);
    g.fill();
  }
  g.beginPath(); // side of the windscreen
  g.moveTo(-50, WIN_T);
  g.lineTo(-22, WIN_T);
  g.quadraticCurveTo(-7, -185, -5, WIN_B + 8);
  g.lineTo(-50, WIN_B + 8);
  g.closePath();
  g.fill();
  for (const d of spec.doors) {
    rr(g, -(d + spec.doorW / 2) * 100, -272, spec.doorW * 100, 240, 6);
    g.fill();
  }
  for (const a of spec.axles) {
    g.beginPath();
    g.arc(-a * 100, -WHEEL_R, 63, Math.PI, 0);
    g.lineTo(-a * 100 + 63, 0);
    g.lineTo(-a * 100 - 63, 0);
    g.fill();
  }
  g.globalCompositeOperation = 'source-over';

  // Glass
  for (const [a, b] of spec.panesRight) {
    const x = -b * 100;
    const w = (b - a) * 100;
    g.save();
    rr(g, x, WIN_T, w, WIN_B - WIN_T, 9);
    g.clip();
    g.fillStyle = real ? vGrad(g, WIN_T, WIN_B, 'rgba(120,170,205,.5)', 'rgba(70,95,115,.34)') : vGrad(g, WIN_T, WIN_B, 'rgba(150,205,235,.34)', 'rgba(190,225,245,.16)');
    g.fillRect(x, WIN_T, w, 200);
    if (real) {
      // The trees across the street are mirrored in the glass
      g.fillStyle = 'rgba(18,34,30,.26)';
      g.beginPath();
      for (let q = x - 20; q < x + w + 30; q += 34) g.arc(q, WIN_B + 6, 24 + ((q * 7) % 19 + 19) % 19, 0, 7);
      g.fill();
    }
    g.fillStyle = 'rgba(255,255,255,.2)';
    g.beginPath();
    g.moveTo(x + w * 0.5, WIN_T);
    g.lineTo(x + w * 0.78, WIN_T);
    g.lineTo(x + w * 0.42, WIN_B);
    g.lineTo(x + w * 0.14, WIN_B);
    g.fill();
    g.restore();
  }
  // Wheel arches
  for (const a of spec.axles) {
    g.strokeStyle = 'rgba(0,10,25,.55)';
    g.lineWidth = 6;
    g.beginPath();
    g.arc(-a * 100, -WHEEL_R, 63, Math.PI * 1.02, -Math.PI * 0.02);
    g.stroke();
  }
  // Bellows of the articulated bus
  if (spec.joint) {
    const [a, b] = spec.joint;
    const x = -b * 100;
    const w = (b - a) * 100;
    g.fillStyle = '#2b333b';
    g.fillRect(x, TOP + 6, w, H - 12);
    for (let i = 0; i < 9; i++) {
      g.fillStyle = i % 2 ? '#3b454f' : '#1d242b';
      g.fillRect(x + (i * w) / 9, TOP + 2, w / 9, H - 4);
    }
  }
  // Destination display above the first window behind the front door
  const lx = -440;
  fillRR(g, lx, WIN_T - 8, 196, 42, 6, '#05080c');
  g.save();
  g.translate(lx + 98, WIN_T + 14);
  if (o.facing < 0) g.scale(-1, 1);
  g.fillStyle = '#ffb52e';
  g.textBaseline = 'middle';
  g.textAlign = 'left';
  g.font = `900 33px ${FONT}`;
  g.fillText(o.line.num, -90, 1);
  const numW = g.measureText(o.line.num).width;
  const rows = signRows(o.dest);
  g.font = `700 ${rows.length > 1 ? 18 : 21}px ${FONT}`;
  rows.forEach((row, i) => g.fillText(row, -82 + numW, rows.length > 1 ? -8 + i * 18 : 1, 172 - numW));
  g.restore();

  if (!real) {
    // Pen lines round body, windows and doors
    g.strokeStyle = LOOK_2D.storybook.ink;
    g.lineJoin = 'round';
    g.lineWidth = 4.6;
    bodyPath(g, len);
    g.stroke();
    g.lineWidth = 2.2;
    g.beginPath();
    g.moveTo(-len + 6, WIN_B + 13);
    g.lineTo(-4, WIN_B + 13);
    g.stroke();
    for (const [a, b] of spec.panesRight) {
      rr(g, -b * 100, WIN_T, (b - a) * 100, WIN_B - WIN_T, 9);
      g.stroke();
    }
  }

  const out = { canvas: c, pad };
  shells.set(key, out);
  return out;
}

export function drawBus(ctx, o) {
  const spec = busSpec(o.type);
  const len = spec.len * 100;
  const electric = BUS_TYPES[o.type].isElectric;
  const livery = liveryById(o.livery);
  const t = o.time || 0;
  const doorAnim = o.doorAnim || 0;
  const aboard = o.aboard || [];
  const blink = o.blink || {};

  // Shadow on the road
  if (o.style === 'realistic') {
    ctx.fillStyle = 'rgba(8,12,20,.4)';
    ctx.fillRect(-len + 30, -14, len - 60, 17);
  }
  ctx.fillStyle = 'rgba(15,25,40,.33)';
  ctx.beginPath();
  ctx.ellipse(-len / 2, 2, len * 0.51, 17, 0, 0, 7);
  ctx.fill();

  ctx.save();
  ctx.translate(0, (o.kneel || 0) * 7 + (o.bounce || 0) - (o.lift || 0));
  if (o.pitch) {
    ctx.translate(-len / 2, 0);
    ctx.rotate(o.pitch);
    ctx.translate(len / 2, 0);
  }

  // Roof equipment
  if (electric) {
    fillRR(ctx, -len + 90, TOP - 32, len - 400, 40, 14, shade(livery.roof === '#ffffff' ? '#f3f6f9' : livery.roof, -0.08));
    fillRR(ctx, -len + 90, TOP - 7, len - 400, 6, 3, livery.accent);
    const up = o.panto || 0;
    ctx.strokeStyle = '#39454f';
    ctx.lineWidth = 6;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(-250, TOP - 6);
    ctx.lineTo(-205, TOP - 16 - up * 34);
    ctx.lineTo(-250, TOP - 24 - up * 72);
    ctx.stroke();
    fillRR(ctx, -290, TOP - 30 - up * 72, 90, 8, 4, '#39454f');
  } else {
    fillRR(ctx, -len + 330, TOP - 24, 210, 32, 12, shade(livery.roof, -0.1));
    fillRR(ctx, -430, TOP - 22, 170, 30, 12, shade(livery.roof, -0.1));
  }

  if (o.snow) {
    if (electric) {
      snowCap(ctx, -len + 92, -312, TOP - 31, 15);
      snowCap(ctx, -290, -16, TOP + 3, 12);
    } else {
      snowCap(ctx, -len + 8, -16, TOP + 4, 15);
      snowCap(ctx, -len + 334, -len + 536, TOP - 22, 12);
      snowCap(ctx, -428, -262, TOP - 20, 12);
    }
  }

  // Inside of the bus
  ctx.save();
  bodyPath(ctx, len);
  ctx.clip();
  const lit = o.night;
  ctx.fillStyle = lit ? vGrad(ctx, TOP, SKIRT, '#fff1c2', '#e8c98a') : vGrad(ctx, TOP, SKIRT, '#7f93a4', '#c2ced8');
  ctx.fillRect(-len, TOP, len, H);
  ctx.fillStyle = lit ? '#22304a' : '#cfe9f8';
  for (const [a, b] of spec.panesLeft) ctx.fillRect(-b * 100 + 6, WIN_T + 12, (b - a) * 100 - 12, WIN_B - WIN_T - 38);
  ctx.fillStyle = '#4c5a67';
  ctx.fillRect(-len, SKIRT - 16, len, 20);
  const seat = (d, dark) => {
    fillRR(ctx, -d * 100 - 24, -152, 13, 62, 6, dark ? '#24508a' : '#2f6fc0');
    fillRR(ctx, -d * 100 - 22, -99, 46, 13, 6, dark ? '#24508a' : '#2f6fc0');
  };
  spec.seats.forEach((s, i) => {
    if (s.x > 0) return;
    seat(s.d - 0.18, true);
    if (aboard[i]) drawSeated(ctx, aboard[i], -(s.d - 0.18) * 100 + 4, t);
  });
  ctx.strokeStyle = '#ffd200';
  ctx.lineWidth = 5;
  for (const d of spec.doors) {
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(-(d + s * 0.82) * 100, TOP + 30);
      ctx.lineTo(-(d + s * 0.82) * 100, SKIRT - 14);
      ctx.stroke();
    }
  }
  spec.seats.forEach((s, i) => {
    if (s.x < 0) return;
    seat(s.d, false);
    if (aboard[i]) drawSeated(ctx, aboard[i], -s.d * 100 + 4, t);
  });
  for (const a of spec.axles) {
    ctx.fillStyle = '#12171c';
    ctx.beginPath();
    ctx.arc(-a * 100, -WHEEL_R, 64, Math.PI, 0);
    ctx.lineTo(-a * 100 + 64, 0);
    ctx.lineTo(-a * 100 - 64, 0);
    ctx.fill();
    // Brake disc and wheel bolts, only visible while a wheel is off
    circle(ctx, -a * 100, -WHEEL_R, 27, '#56616b');
    circle(ctx, -a * 100, -WHEEL_R, 24, '#8d98a2');
    circle(ctx, -a * 100, -WHEEL_R, 14, '#4a545d');
    for (let i = 0; i < 6; i++) circle(ctx, -a * 100 + Math.sin(i * 1.047) * 9, -WHEEL_R + Math.cos(i * 1.047) * 9, 2.2, '#dfe6eb');
  }
  if (!o.noDriver) {
    drawSeated(ctx, DRIVER, -168, t);
    ctx.strokeStyle = '#1c2731';
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-108, -148);
    ctx.lineTo(-128, -118);
    ctx.stroke();
  }
  ctx.restore();

  // Shell
  const m = ctx.getTransform();
  const ppcm = Math.min(3, Math.max(0.1, Math.hypot(m.a, m.b)));
  const s = shell({ ...o, dest: o.dest || o.line.shortDest }, spec, Math.round(ppcm * 50) / 50 || 0.1);
  ctx.drawImage(s.canvas, -len - s.pad, TOP - s.pad, len + s.pad * 2, H + s.pad * 2);

  // Doors: two glass leaves that slide apart
  for (const d of spec.doors) {
    const w = (spec.doorW * 100) / 2;
    const x0 = -(d + spec.doorW / 2) * 100;
    for (const side of [0, 1]) {
      const x = x0 + side * w + (side ? 1 : -1) * doorAnim * (w - 3);
      ctx.fillStyle = '#141d26';
      rr(ctx, x + 1, -271, w - 2, 238, 6);
      ctx.fill();
      ctx.fillStyle = lit ? vGrad(ctx, -265, -40, '#ffe9ad', '#d8b878') : vGrad(ctx, -265, -40, '#a9d4ec', '#7fa9c2');
      rr(ctx, x + 6, -264, w - 12, 222, 5);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.3)';
      ctx.fillRect(x + 12, -258, 8, 205);
      ctx.fillStyle = '#ffd200';
      ctx.fillRect(x + (side ? 9 : w - 14), -190, 5, 75);
    }
  }

  // Lamps, mirror, indicators
  const braking = o.braking;
  fillRR(ctx, -len - 1, -150, 9, 52, 4, braking ? '#ff3b2a' : '#a31d14');
  if (o.style === 'realistic') fillRR(ctx, -34, -104, 34, 26, 8, '#1a222b');
  fillRR(ctx, -26, -98, 26, 15, 6, o.light ? '#fffbe0' : '#dfe9f0');
  for (const [on, x, y] of [[blink.right, -9, -78], [blink.right, -len + 4, -165], [blink.right, -322, -114]]) {
    fillRR(ctx, x - 7, y - 6, 14, 12, 4, on ? '#ffa31a' : '#b56a12');
    if (on) glow(ctx, x, y, 46, '255,163,26', 0.9);
  }
  if (braking) glow(ctx, -len, -124, 60, '255,50,30', 0.75);
  ctx.strokeStyle = '#1b242d';
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-26, TOP + 16);
  ctx.quadraticCurveTo(22, TOP + 6, 27, -252);
  ctx.stroke();
  fillRR(ctx, 18, -256, 19, 52, 7, '#1b242d');

  if (o.rain) {
    const a = -0.15 - (Math.sin(o.wiper || 0) * 0.5 + 0.5) * 0.95;
    ctx.strokeStyle = '#0a0f14';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(-8, WIN_B + 4);
    ctx.lineTo(-8 + Math.sin(a) * 88, WIN_B + 4 - Math.cos(a) * 88);
    ctx.stroke();
  }
  ctx.restore();

  // Wheels stay on the road
  if (!o.noWheels) for (const a of spec.axles) drawBusWheel(ctx, -a * 100, 0, WHEEL_R, o.wheel || 0, o.tyre, o.rim);

  if (o.honk > 0) {
    ctx.strokeStyle = '#ffd200';
    ctx.lineWidth = 9;
    ctx.lineCap = 'round';
    for (let i = 0; i < 3; i++) {
      const r = 45 + i * 34 + ((34 - o.honk) % 12) * 2;
      ctx.beginPath();
      ctx.arc(12, -110, r, -0.6, 0.6);
      ctx.stroke();
    }
  }
}

function drawSeated(ctx, p, x, t) {
  const y = -152 - (p.size > 0.85 ? 26 : 8);
  fillRR(ctx, x - 17, y + 12, 36, 72, 13, p.top);
  drawHead(ctx, p, x + 2, y - 4, 19, 'side', t);
}

/** Plain wheel for all other vehicles. */
export function drawWheel(ctx, x, y, r, angle, hub = '#0a66b7') {
  circle(ctx, x, y, r, '#191c20');
  circle(ctx, x, y, r * 0.84, '#2b3036');
  circle(ctx, x, y, r * 0.62, '#c9d2da');
  circle(ctx, x, y, r * 0.5, '#9fabb6');
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    circle(ctx, Math.cos(a) * r * 0.36, Math.sin(a) * r * 0.36, r * 0.065, '#4d5964');
  }
  ctx.restore();
  circle(ctx, x, y, r * 0.2, hub);
}

/** Light cone in front of the bus, drawn separately so it can sit on top of the night. */
export function drawHeadlights(ctx, strong) {
  const g = ctx.createLinearGradient(0, 0, 900, 0);
  g.addColorStop(0, `rgba(255,246,200,${strong ? 0.62 : 0.3})`);
  g.addColorStop(1, 'rgba(255,246,200,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(-6, -96);
  ctx.lineTo(900, -190);
  ctx.lineTo(900, 60);
  ctx.lineTo(-6, -76);
  ctx.fill();
  glow(ctx, -6, -90, 55, '255,250,220', 0.9);
}

/** Bus portrait for buttons and gifts. */
export function drawBusPicture(canvas, { type, livery, line, tyre, rim, dest, style }) {
  const r = canvas.getBoundingClientRect();
  const w = canvas.offsetWidth || r.width;
  const h = canvas.offsetHeight || r.height;
  if (w < 2 || h < 2) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const g = canvas.getContext('2d');
  const len = busSpec(type).len * 100;
  const k = Math.min(w / (len + 90), h / 375) * dpr;
  g.translate(canvas.width / 2, canvas.height * 0.5 + 172 * k);
  g.scale(k, k);
  g.translate(len / 2, 0);
  drawBus(g, { type, livery, line, tyre, rim, dest, style, facing: 1 });
}
