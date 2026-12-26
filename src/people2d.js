/** People in 2D, in centimetres, standing on y = 0. */
import { circle, fillRR, rr, shade } from './draw2d.js';

function limb(ctx, x0, y0, x1, y1, w, color) {
  ctx.strokeStyle = color;
  ctx.lineWidth = w;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.stroke();
}

/**
 * view: 'front' | 'back' | 'side' (side walks towards +x)
 * phase: walking phase in radians, or null when standing
 */
export function drawPerson(ctx, p, { view = 'front', phase = null, wave = false, time = 0, shadow = true, jump = 0 } = {}) {
  const swing = phase === null ? 0 : Math.sin(phase);
  const bob = phase === null ? Math.sin(time * 2 + p.size * 40) * 0.8 : Math.abs(Math.cos(phase)) * 4;
  const headR = 17.5 * p.size ** -0.6;
  const side = view === 'side';

  ctx.save();
  ctx.scale(p.size, p.size);
  if (shadow) {
    ctx.fillStyle = 'rgba(20,30,45,.24)';
    ctx.beginPath();
    ctx.ellipse(0, 0, 30, 7, 0, 0, 7);
    ctx.fill();
  }
  ctx.translate(0, -bob - jump);

  // Legs
  const shoe = '#2a2320';
  for (const s of [-1, 1]) {
    const back = s < 0;
    const fx = side ? swing * s * 24 : s * 9;
    const lift = phase === null ? 0 : Math.max(0, side ? Math.cos(phase) * s : swing * s) * 11;
    limb(ctx, side ? 0 : s * 7, -78, fx, -7 - lift, 14, back && side ? shade(p.legs, -0.25) : p.legs);
    fillRR(ctx, fx - (side ? 7 : 8), -9 - lift + bob, side ? 23 : 16, 9, 4.5, shoe);
  }

  // Things carried behind the body
  if (p.item === 'backpack' && view !== 'front') fillRR(ctx, side ? -27 : -15, -132, side ? 17 : 30, 42, 8, '#e2452f');
  const armY = -128;
  const armLen = 46;
  const armTo = (s) => (side ? [swing * -s * 26, armY + armLen - Math.abs(swing) * 4] : [s * 25, armY + armLen - (phase === null ? 0 : swing * s * 6)]);
  if (side) limb(ctx, 0, armY, ...armTo(-1), 11, shade(p.top, -0.25));

  // Body
  ctx.fillStyle = p.top;
  rr(ctx, side ? -15 : -20, -140, side ? 30 : 40, 66, 15);
  ctx.fill();
  if (view === 'front') {
    ctx.strokeStyle = shade(p.top, -0.3);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -136);
    ctx.lineTo(0, -76);
    ctx.stroke();
    if (p.item === 'backpack') {
      limb(ctx, -12, -137, -13, -106, 5, '#e2452f');
      limb(ctx, 12, -137, 13, -106, 5, '#e2452f');
    }
  } else if (view === 'back' && p.item === 'backpack') fillRR(ctx, -14, -132, 28, 42, 8, '#e2452f');

  if (p.scarf) {
    limb(ctx, side ? 5 : -8, -130, side ? 9 : -12, -104, 8, shade(p.scarf, -0.14));
    fillRR(ctx, side ? -13 : -17, -143, side ? 27 : 34, 13, 6, p.scarf);
  }

  // Arms
  const hands = [];
  for (const s of side ? [1] : [-1, 1]) {
    let [hx, hy] = armTo(s);
    if (wave && s === 1) {
      hx = 34 + Math.sin(time * 9) * 9;
      hy = -172;
    }
    limb(ctx, side ? 0 : s * 17, armY, hx, hy, 11, p.top);
    circle(ctx, hx, hy, 6.5, p.skin);
    hands.push([hx, hy]);
  }
  const [hx, hy] = hands[0];
  if (p.item === 'bag') {
    ctx.strokeStyle = '#7a4a21';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(hx, hy + 9, 8, Math.PI, 0);
    ctx.stroke();
    fillRR(ctx, hx - 13, hy + 8, 26, 21, 5, '#b9743a');
  } else if (p.item === 'cane') {
    limb(ctx, hx, hy, hx + (side ? 6 : -3), -2, 4, '#7a4a21');
  } else if (p.item === 'teddy') {
    circle(ctx, hx, hy + 12, 9, '#c58a4e');
    circle(ctx, hx, hy - 1, 7.5, '#c58a4e');
    circle(ctx, hx - 6, hy - 7, 3, '#a56d38');
    circle(ctx, hx + 6, hy - 7, 3, '#a56d38');
  } else if (p.item === 'balloon') {
    const bx = hx - 6 + Math.sin(time * 1.6) * 7;
    const by = -248;
    ctx.strokeStyle = 'rgba(40,50,70,.65)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(hx, hy);
    ctx.quadraticCurveTo(hx - 12, -190, bx, by + 27);
    ctx.stroke();
    ctx.fillStyle = '#ff4d5e';
    ctx.beginPath();
    ctx.ellipse(bx, by, 21, 26, 0, 0, 7);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.55)';
    ctx.beginPath();
    ctx.ellipse(bx - 8, by - 10, 4.5, 8, 0.5, 0, 7);
    ctx.fill();
  }

  drawHead(ctx, p, 0, -140 - headR * 0.82, headR, view, time);
  ctx.restore();
}

export function drawHead(ctx, p, x, y, r, view = 'front', time = 0) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(r / 18, r / 18);
  const { hair, skin, style } = p;
  const side = view === 'side';

  // Hair behind the head
  if (style === 'long') fillRR(ctx, side ? -20 : -20, -14, side ? 24 : 40, 42, 13, hair);
  if (style === 'zopf') {
    if (side) circle(ctx, -21, 4, 8, hair);
    else {
      circle(ctx, -22, 5, 8, hair);
      circle(ctx, 22, 5, 8, hair);
    }
  }
  if (style === 'curly') for (let a = 0; a < 9; a++) if (!p.knit || a < 2 || a > 6) circle(ctx, Math.cos(a * 0.4 + Math.PI) * 17, Math.sin(a * 0.4 + Math.PI) * 17 - 1, 9, hair);
  if (style === 'bun') circle(ctx, side ? -12 : 0, -23, 9, hair);

  fillRR(ctx, -6, 10, 12, 14, 4, shade(skin, -0.12));
  circle(ctx, 0, 0, 18, skin);

  if (view !== 'back') {
    const blink = (time * 0.7 + r) % 4 < 0.12;
    ctx.fillStyle = '#23303c';
    for (const ex of side ? [9] : [-6.5, 6.5]) {
      ctx.beginPath();
      ctx.ellipse(ex, 0, 2.3, blink ? 0.6 : 3, 0, 0, 7);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(240,110,100,.35)';
    for (const cx of side ? [6] : [-11, 11]) {
      ctx.beginPath();
      ctx.arc(cx, 6.5, 3.6, 0, 7);
      ctx.fill();
    }
    ctx.strokeStyle = '#8f3b2c';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(side ? 9 : 0, 5, side ? 4 : 6, 0.25, Math.PI - (side ? 0.9 : 0.25));
    ctx.stroke();
  }

  // Hair and hats on top
  ctx.fillStyle = hair;
  ctx.beginPath();
  if (view === 'back') ctx.arc(0, -1, 18.8, 0, 7);
  else if (side) ctx.arc(-1, -2, 18.8, Math.PI * 0.72, Math.PI * 1.88);
  else ctx.arc(0, -3, 18.8, Math.PI * 1.02, Math.PI * 1.98);
  ctx.fill();
  if (style === 'cap' || style === 'drivercap') {
    const c = style === 'cap' ? '#e2452f' : '#0a3f73';
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.arc(0, -6, 19, Math.PI, 0);
    ctx.fill();
    if (view !== 'back') fillRR(ctx, side ? 4 : -17, -9, side ? 25 : 34, 6, 3, shade(c, -0.3));
    if (style === 'drivercap' && view !== 'back') circle(ctx, side ? 12 : 0, -14, 3.4, '#ffd200');
  } else if (p.knit || style === 'beanie') {
    const [hat, brim] = p.knit || ['#2456a6', '#ffd200'];
    ctx.fillStyle = hat;
    ctx.beginPath();
    ctx.arc(0, -5, 20, Math.PI, 0);
    ctx.fill();
    fillRR(ctx, -21, -10, 42, 8, 4, brim);
    circle(ctx, 0, -26, p.knit ? 6.5 : 5, brim);
  } else if (style === 'hat') {
    fillRR(ctx, -14, -26, 28, 16, 6, '#6b5138');
    fillRR(ctx, -24, -13, 48, 6, 3, '#57412c');
  }
  ctx.restore();
}

export function drawDuck(ctx, size, phase) {
  ctx.save();
  ctx.scale(size, size);
  ctx.rotate(Math.sin(phase) * 0.09);
  const baby = size < 0.7;
  const body = baby ? '#ffd84a' : '#f7f4ec';
  ctx.fillStyle = '#ff9a1f';
  for (const s of [-1, 1]) ctx.fillRect(s * 8 - 5 + Math.sin(phase + (s > 0 ? Math.PI : 0)) * 4, -7, 13, 7);
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.ellipse(0, -24, 27, 19, -0.12, 0, 7);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-22, -28);
  ctx.lineTo(-40, -42);
  ctx.lineTo(-16, -40);
  ctx.fill();
  circle(ctx, 20, -50, 13, body);
  fillRR(ctx, 12, -48, 13, 24, 6, body);
  fillRR(ctx, 30, -52, 16, 7, 3.5, '#ff9a1f');
  circle(ctx, 24, -54, 2.4, '#23303c');
  ctx.fillStyle = shade(baby ? '#ffd84a' : '#f7f4ec', -0.12);
  ctx.beginPath();
  ctx.ellipse(-4, -26, 15, 9, 0.15, 0, 7);
  ctx.fill();
  ctx.restore();
}
