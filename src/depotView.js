/** The bus garage: here the chosen bus is washed, charged and admired. */
import { getBus, getRoute, state } from './state.js';
import { busSpec } from './busSpec.js';
import { drawBus } from './bus2d.js';
import { circle, fillRR, fitCanvas, FONT, glow, poly, vGrad } from './draw2d.js';
import { clamp, damp, hash32 } from './rng.js';

export class DepotView {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.panto = 0;
    this.slide = 1; // 1 = bus still outside on the left, 0 = parked
    this.brush = 0;
    this.shine = 0;
  }

  resize() {
    fitCanvas(this.canvas);
  }

  /** A newly chosen bus drives into the hall. */
  arrive() {
    this.slide = 1;
  }

  render(dt) {
    const { ctx, canvas } = this;
    const W = canvas.width;
    const H = canvas.height;
    if (W < 4 || H < 4) return;
    const t = state.time;
    const spec = busSpec(state.busType);
    const len = spec.len * 100;
    const k = Math.min((W * 0.86) / (len + 160), (H * 0.8) / 520);
    const floor = H * 0.84;
    this.slide += (0 - this.slide) * damp(3.2, dt);
    this.panto += ((state.charging ? 1 : 0) - this.panto) * damp(3, dt);

    // Hall
    ctx.fillStyle = vGrad(ctx, 0, floor, '#e9eef2', '#d5dee6');
    ctx.fillRect(0, 0, W, floor);
    const bay = Math.max(170, W / Math.round(W / (560 * k)));
    for (let x = 0; x < W + bay; x += bay) {
      // Big windows with sky and trees
      const wx = x + bay * 0.12;
      const ww = bay * 0.76;
      const wy = H * 0.1;
      const wh = floor * 0.56;
      ctx.fillStyle = vGrad(ctx, wy, wy + wh, '#8fcdf6', '#dff2fb');
      ctx.fillRect(wx, wy, ww, wh);
      ctx.save();
      ctx.beginPath();
      ctx.rect(wx, wy, ww, wh);
      ctx.clip();
      const h = hash32('bay', Math.round(x / bay));
      for (let i = 0; i < 4; i++) circle(ctx, wx + ((h >>> (i * 4)) % 100) / 100 * ww, wy + wh, wh * (0.2 + (i % 3) * 0.07), i % 2 ? '#6fb35a' : '#5da34a');
      ctx.fillStyle = 'rgba(255,255,255,.3)';
      poly(ctx, [[wx + ww * 0.2, wy], [wx + ww * 0.42, wy], [wx + ww * 0.16, wy + wh], [wx - ww * 0.06, wy + wh]], 'rgba(255,255,255,.3)');
      ctx.restore();
      ctx.fillStyle = '#7c8c9a';
      ctx.fillRect(wx + ww / 2 - 2, wy, 4, wh);
      ctx.fillRect(wx, wy + wh / 2 - 2, ww, 4);
      ctx.strokeStyle = '#7c8c9a';
      ctx.lineWidth = 5;
      ctx.strokeRect(wx, wy, ww, wh);
      ctx.fillStyle = vGrad(ctx, 0, floor, '#0d72c4', '#0a5a9e');
      ctx.fillRect(x - bay * 0.035, 0, bay * 0.07, floor);
    }
    ctx.fillStyle = '#0a5a9e';
    ctx.fillRect(0, 0, W, H * 0.045);

    // Floor with reflection and lane marking
    ctx.fillStyle = vGrad(ctx, floor, H, '#a7b2bc', '#8b98a4');
    ctx.fillRect(0, floor, W, H - floor);
    ctx.fillStyle = '#ffd200';
    ctx.fillRect(0, floor + (H - floor) * 0.72, W, Math.max(4, (H - floor) * 0.09));
    const y = floor + (H - floor) * 0.36;
    const busCentre = W / 2 - this.slide * (W * 0.5 + len * k);
    const frontX = busCentre + (len * k) / 2;

    const place = (fn) => {
      ctx.save();
      ctx.translate(frontX, y);
      ctx.scale(k, k);
      fn(ctx);
      ctx.restore();
    };

    if (this.panto > 0.02 && getBus().isElectric) {
      place((g) => {
        fillRR(g, -420, -520, 60, 540, 12, '#4d5f70');
        fillRR(g, -420, -520, 330, 44, 14, '#4d5f70');
        fillRR(g, -330, -478, 170, 26, 8, '#42c06a');
      });
    }
    place((g) => drawBus(g, {
      type: state.busType, livery: state.livery, line: getRoute(), facing: 1, time: t, panto: this.panto * 0.95,
      honk: state.honkFlash, wheel: (-this.slide * (W * 0.5 + len * k)) / k / 50, light: state.honkFlash > 0,
      bounce: state.washing ? Math.sin(t * 20) * 0.8 : 0
    }));

    if (state.washing) {
      this.shine = 1;
      this.brush += dt * 0.55;
      const p = Math.abs(((this.brush % 2) + 2) % 2 - 1);
      place((g) => this._wash(g, len, p, t));
    } else if (this.shine > 0) {
      // Freshly washed: sparkles
      this.shine -= dt / 3.5;
      place((g) => {
        for (let i = 0; i < 7; i++) {
          const h = hash32('spark', i);
          const s = Math.max(0, Math.sin(t * 4 + i * 2)) * 34 * clamp(this.shine * 2, 0, 1);
          const sx = -((h % 100) / 100) * len;
          const sy = -60 - ((h >>> 8) % 230);
          poly(g, [[sx, sy - s], [sx + s * 0.2, sy - s * 0.2], [sx + s, sy], [sx + s * 0.2, sy + s * 0.2], [sx, sy + s], [sx - s * 0.2, sy + s * 0.2], [sx - s, sy], [sx - s * 0.2, sy - s * 0.2]], '#ffffff');
        }
      });
    }

    if (state.charging) {
      state.batteryPct = Math.min(100, state.batteryPct + dt * 11);
      this._battery(ctx, W, H, k, t);
    }
  }

  _wash(g, len, p, t) {
    const x = -len * p;
    fillRR(g, -len - 90, -455, len + 180, 34, 14, '#4d5f70');
    // Turning brush
    for (let i = 0; i < 26; i++) {
      const yy = -400 + i * 16;
      const w = 62 + Math.sin(t * 22 + i * 1.7) * 14;
      g.strokeStyle = ['#38a8f0', '#e2452f', '#38a8f0', '#ffd200'][i % 4];
      g.lineWidth = 13;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(x - w, yy);
      g.lineTo(x + w, yy + 8);
      g.stroke();
    }
    fillRR(g, x - 11, -430, 22, 440, 8, '#4d5f70');
    // Foam
    for (let i = 0; i < 95; i++) {
      const h = hash32('foam', i);
      const fx = -((h % 1000) / 1000) * len;
      if (Math.abs(fx - x) > len * 0.42) continue;
      const fy = -20 - ((h >>> 10) % 300) + Math.sin(t * 2 + i) * 9 + ((t * 34 + i * 7) % 60) * 0.5;
      const r = 13 + (h % 19);
      circle(g, fx, fy, r, 'rgba(255,255,255,.86)');
      circle(g, fx - r * 0.3, fy - r * 0.3, r * 0.3, '#ffffff');
    }
    for (let i = 0; i < 9; i++) {
      const by = -420 - ((t * 60 + i * 40) % 200);
      g.strokeStyle = 'rgba(80,170,230,.7)';
      g.lineWidth = 3;
      g.beginPath();
      g.arc(x + Math.sin(t + i * 2) * 180, by, 10 + (i % 4) * 5, 0, 7);
      g.stroke();
    }
  }

  _battery(ctx, W, H, k, t) {
    const w = Math.min(W * 0.34, 330 * (this.canvas.dpr || 1));
    const h = w * 0.27;
    const x = W / 2 - w / 2;
    const y = H * 0.075;
    fillRR(ctx, x - 6, y - 6, w + 12, h + 12, h * 0.3, '#17324d');
    fillRR(ctx, x + w + 6, y + h * 0.28, h * 0.17, h * 0.44, 5, '#17324d');
    const cells = 5;
    for (let i = 0; i < cells; i++) {
      const full = state.batteryPct >= ((i + 1) * 100) / cells - 2;
      const now = !full && state.batteryPct > (i * 100) / cells;
      const on = full || (now && Math.sin(t * 9) > -0.2);
      fillRR(ctx, x + 6 + (i * (w - 6)) / cells, y + 6, (w - 6) / cells - 8, h - 12, h * 0.16, on ? '#42c06a' : '#35506b');
    }
    if (state.batteryPct >= 100) glow(ctx, x + w / 2, y + h / 2, w * 0.5, '255,235,120', 0.35 + Math.sin(t * 5) * 0.15);
    ctx.fillStyle = '#ffffff';
    ctx.font = `900 ${h * 0.58}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(Math.round(state.batteryPct)), x + w / 2, y + h * 0.53);
  }
}
