/** Shared helpers for the 2D drawings. */
export function rr(ctx, x, y, w, h, r) {
  const q = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + q, y);
  ctx.arcTo(x + w, y, x + w, y + h, q);
  ctx.arcTo(x + w, y + h, x, y + h, q);
  ctx.arcTo(x, y + h, x, y, q);
  ctx.arcTo(x, y, x + w, y, q);
  ctx.closePath();
}

export function fillRR(ctx, x, y, w, h, r, color) {
  ctx.fillStyle = color;
  rr(ctx, x, y, w, h, r);
  ctx.fill();
}

export function circle(ctx, x, y, r, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

export function poly(ctx, pts, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
  ctx.fill();
}

export function vGrad(ctx, y0, y1, ...stops) {
  const g = ctx.createLinearGradient(0, y0, 0, y1);
  stops.forEach((c, i) => g.addColorStop(i / (stops.length - 1), c));
  return g;
}

export function glow(ctx, x, y, r, rgb, alpha = 0.8) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, `rgba(${rgb},${alpha})`);
  g.addColorStop(0.4, `rgba(${rgb},${alpha * 0.35})`);
  g.addColorStop(1, `rgba(${rgb},0)`);
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
}

/** Lighten (amount > 0) or darken (amount < 0) a #rrggbb colour. */
export function shade(hex, amount) {
  const n = parseInt(hex.slice(1), 16);
  const to = amount > 0 ? 255 : 0;
  const k = Math.abs(amount);
  const ch = (v) => Math.round(v + (to - v) * k);
  return `rgb(${ch((n >> 16) & 255)},${ch((n >> 8) & 255)},${ch(n & 255)})`;
}

/** Snow lying on an edge from x0 to x1 at height y, `t` thick: bumpy on top, blue shadow below. */
export function snowCap(ctx, x0, x1, y, t) {
  const n = Math.max(2, Math.round((x1 - x0) / (t * 1.7)));
  const at = (i) => x0 + ((x1 - x0) * i) / n;
  const wave = (i, k) => Math.sin(i * k + x0 * 0.13) * 0.5 + 0.5;
  for (const [colour, low] of [['#b4c7e2', 0.5], ['#fafcff', 0.24]]) {
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.moveTo(x0, y + t * 0.1);
    for (let i = 1; i <= n; i++) {
      const deep = y + t * (low + wave(i, 2.3) * 0.35);
      ctx.bezierCurveTo(at(i - 0.75), deep, at(i - 0.25), deep, at(i), y + t * low * (i < n ? 0.5 : 0.2));
    }
    for (let i = n; i > 0; i--) {
      const high = y - t * (0.72 + wave(i, 1.7) * 0.38);
      ctx.bezierCurveTo(at(i - (i === n ? 0 : 0.25)), high, at(i - (i === 1 ? 1 : 0.75)), high, at(i - 1), i > 1 ? y - t * 0.72 : y);
    }
    ctx.fill();
  }
}

export function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

/** Fits a canvas' pixel buffer to its size on screen. Returns true if it has any size. */
export function fitCanvas(canvas, maxDpr = 2) {
  const r = canvas.getBoundingClientRect();
  if (r.width < 2 || r.height < 2) return false;
  const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
  const w = Math.round(r.width * dpr);
  const h = Math.round(r.height * dpr);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  canvas.dpr = dpr;
  return true;
}

export const FONT = '"Arial Rounded MT Bold", ui-rounded, system-ui, sans-serif';
