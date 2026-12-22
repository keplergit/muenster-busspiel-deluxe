/** Confetti, flying star and the cartoon "iris" that hides the bus while it turns round. */
import { clamp } from './rng.js';

const COLORS = ['#ffd200', '#e2452f', '#42c06a', '#38a8f0', '#ff8a1e', '#8b46d1', '#ffffff'];
const canvas = document.getElementById('fx');
const ctx = canvas.getContext('2d');
const iris = document.getElementById('iris');
const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
let bits = [];
let dirty = false;

export function resizeFx() {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
}
resizeFx();

export function confetti(amount = 90, x = canvas.width / 2, y = canvas.height * 0.4) {
  const n = calm.matches ? 12 : amount;
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = 160 + Math.random() * 520;
    bits.push({
      x, y,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v - 260,
      r: Math.random() * 6,
      vr: (Math.random() - 0.5) * 14,
      s: 7 + Math.random() * 9,
      star: Math.random() < 0.25,
      life: 1.6 + Math.random() * 0.9,
      c: COLORS[(Math.random() * COLORS.length) | 0]
    });
  }
}

/** A big star jumps out of the middle and lands in the star tray. */
export function flyStar(targetEl, onDone) {
  const r = targetEl.getBoundingClientRect();
  bits.push({ fly: 0, tx: r.x + r.width / 2, ty: r.y + r.height / 2, x: canvas.width / 2, y: canvas.height * 0.45, onDone });
}

function drawStar(x, y, r, rot) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const q = i % 2 ? r * 0.48 : r;
    ctx.lineTo(Math.cos(a) * q, Math.sin(a) * q);
  }
  ctx.closePath();
  ctx.fill();
  if (r > 20) {
    ctx.lineWidth = r * 0.12;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#17324d';
    ctx.stroke();
  }
  ctx.restore();
}

export function stepFx(dt) {
  if (!bits.length) {
    if (dirty) ctx.clearRect(0, 0, canvas.width, canvas.height);
    dirty = false;
    return;
  }
  dirty = true;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  bits = bits.filter((b) => {
    if (b.fly !== undefined) {
      b.fly += dt / 1.25;
      const grow = clamp(b.fly / 0.35, 0, 1);
      const move = clamp((b.fly - 0.45) / 0.55, 0, 1) ** 2;
      const x = b.x + (b.tx - b.x) * move;
      const y = b.y + (b.ty - b.y) * move;
      const size = Math.min(canvas.width, canvas.height) * 0.15;
      ctx.fillStyle = '#ffd200';
      drawStar(x, y, (size * (1 - 0.82 * move)) * Math.sin(grow * Math.PI * 0.58) * 1.03, move * 6);
      if (b.fly >= 1) b.onDone?.();
      return b.fly < 1;
    }
    b.life -= dt;
    b.vy += 620 * dt;
    b.vx *= 1 - 1.4 * dt;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.r += b.vr * dt;
    ctx.globalAlpha = clamp(b.life * 2, 0, 1);
    ctx.fillStyle = b.c;
    if (b.star) drawStar(b.x, b.y, b.s * 0.9, b.r);
    else {
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(b.r);
      ctx.fillRect(-b.s / 2, (-b.s / 4) * Math.cos(b.r * 2), b.s, (b.s / 2) * Math.abs(Math.cos(b.r * 2)) + 1);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
    return b.life > 0 && b.y < canvas.height + 40;
  });
}

/** `closed`: 0 = everything visible, 1 = completely covered. */
export function setIris(closed) {
  iris.classList.toggle('on', closed > 0);
  if (closed <= 0) return;
  const r = Math.round((1 - closed) * 78);
  iris.style.background = `radial-gradient(circle at 50% 50%, transparent ${r}vmax, #0d1c2b ${r + 0.4}vmax)`;
}
