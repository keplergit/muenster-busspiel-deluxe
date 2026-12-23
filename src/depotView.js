/** The bus garage: here the chosen bus is washed, charged, admired and gets new wheels. */
import { getBus, getRoute, state } from './state.js';
import { busSpec } from './busSpec.js';
import { drawBus, WHEEL_R } from './bus2d.js';
import { drawBusWheel, SPIN_DRAG, uprightSpin } from './wheels.js';
import { circle, fillRR, fitCanvas, FONT, glow, poly, vGrad } from './draw2d.js';
import { clamp, damp, hash32, lerp, smoothstep } from './rng.js';

const LIFT = 36; // cm the bus is jacked up in the wheel workshop
const SWAP_S = 1.35;

export class DepotView {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.panto = 0;
    this.slide = 1; // 1 = bus still outside on the left, 0 = parked
    this.brush = 0;
    this.shine = 0;
    this.shop = 0; // 0 = whole bus, 1 = close to the front wheel
    this.swap = null; // { t, from } while wheels are being changed
    this.angle = 0;
    this.spin = 0;
    this.view = null;
    this.onFitted = () => {};
  }

  resize() {
    fitCanvas(this.canvas);
  }

  /** A newly chosen bus drives into the hall. */
  arrive() {
    this.slide = 1;
  }

  /** Call before the choice changes: the wheel on the bus right now rolls away. */
  changeWheels() {
    const from = this.swap && this.swap.t < 0.5 ? this.swap.from : { tyre: state.tyre, rim: state.rim };
    this.swap = { t: this.swap ? Math.min(this.swap.t, 0.24) : 0, from };
  }

  /** Is there a wheel at this place of the page? */
  wheelAt(clientX, clientY) {
    if (!this.view) return false;
    const r = this.canvas.getBoundingClientRect();
    const { frontX, y, k, dpr } = this.view;
    const x = (clientX - r.x) * dpr;
    const wy = (clientY - r.y) * dpr;
    const reach = Math.max(WHEEL_R * 1.25 * k, 26 * dpr);
    return busSpec(state.busType).axles.some((a) => Math.hypot(x - (frontX - a * 100 * k), wy - (y - (WHEEL_R + LIFT * this.shop) * k)) < reach);
  }

  /** Jacked up wheels can be spun. They always come to rest upright, so that a face does not lie on its side. */
  spinWheels() {
    this.spin = uprightSpin(this.angle, Math.min(26, this.spin + 13));
  }

  render(dt) {
    const { ctx, canvas } = this;
    const W = canvas.width;
    const H = canvas.height;
    if (W < 4 || H < 4) return;
    const t = state.time;
    const spec = busSpec(state.busType);
    const len = spec.len * 100;
    this.slide += (0 - this.slide) * damp(3.2, dt);
    this.panto += ((state.charging ? 1 : 0) - this.panto) * damp(3, dt);
    this.shop += ((state.workshop ? 1 : 0) - this.shop) * damp(4.2, dt);
    if (Math.abs(this.shop - (state.workshop ? 1 : 0)) < 0.002) this.shop = state.workshop ? 1 : 0;
    const slower = Math.exp(-SPIN_DRAG * dt);
    this.angle += this.spin * (1 - slower) / SPIN_DRAG;
    this.spin *= slower;

    // From the whole bus to the front wheel: the scale changes evenly, the point in the middle moves along.
    const z = this.shop;
    const whole = Math.min((W * 0.88) / (len + 60), (H * 0.8) / 520);
    const close = Math.min(H * 0.5, W * 0.4) / 100;
    const k = whole * (close / whole) ** z;
    const floor = H * (H / whole > 760 ? 0.8 : 0.84);
    const y = lerp(floor + (H - floor) * 0.36, H * 0.9, z);
    const middle = lerp(-len / 2, -spec.axles[0] * 100, z);
    const frontX = W / 2 - middle * k - this.slide * (W * 0.5 + len * k);
    this.view = { frontX, y, k, dpr: canvas.dpr || 1 };

    ctx.fillStyle = '#98a5b1';
    ctx.fillRect(0, 0, W, H);
    ctx.save();
    const zoom = lerp(1, 1.7, z);
    ctx.translate(W / 2, lerp(floor, H * 0.72, z));
    ctx.scale(zoom, zoom);
    ctx.translate(-W / 2, -floor);
    this._hall(ctx, W, H, floor, whole);
    ctx.restore();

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
    const lift = LIFT * smoothstep(0.25, 1, z);
    if (lift > 0.5) place((g) => { for (const a of spec.axles) for (const s of [-1, 1]) jack(g, -a * 100 + s * 84, 28 + lift); });
    place((g) => drawBus(g, {
      type: state.busType, livery: state.livery, line: getRoute(), facing: 1, time: t, panto: this.panto * 0.95,
      honk: state.honkFlash, light: state.honkFlash > 0, bounce: state.washing ? Math.sin(t * 20) * 0.8 : 0, lift, noWheels: true
    }));
    if (z > 0.3 && W / k > 400) place((g) => this._tools(g, -spec.axles[0] * 100, smoothstep(0.3, 1, z)));
    const rolling = this.angle + (-this.slide * (W * 0.5 + len * k)) / k / WHEEL_R;
    place((g) => this._wheels(g, spec, lift, rolling, dt));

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
          sparkle(g, -((h % 100) / 100) * len, -60 - ((h >>> 8) % 230), Math.max(0, Math.sin(t * 4 + i * 2)) * 34 * clamp(this.shine * 2, 0, 1));
        }
      });
    }

    if (state.charging) {
      state.batteryPct = Math.min(100, state.batteryPct + dt * 11);
      this._battery(ctx, W, H, k, t);
    }
  }

  /** Windows, steel columns and, if the hall is high enough, the roof with its lamps. */
  _hall(ctx, W, H, floor, k) {
    ctx.fillStyle = vGrad(ctx, 0, floor, '#e9eef2', '#d5dee6');
    ctx.fillRect(0, -H, W, H + floor);
    // On an upright phone the hall is high: windows down to the bus, above them the roof, clear of the buttons
    const high = floor / k > 760;
    const wy = high ? Math.max(H * 0.1, 78 * (this.canvas.dpr || 1) + 120 * k) : H * 0.1;
    const wh = high ? floor - wy - 250 * k : floor * 0.56;
    const bay = Math.max(170, W / Math.max(1, Math.round(W / (560 * k))));
    for (let x = 0; x < W + bay; x += bay) {
      // Big windows with sky and trees
      const wx = x + bay * 0.12;
      const ww = bay * 0.76;
      ctx.fillStyle = vGrad(ctx, wy, wy + wh, '#8fcdf6', '#dff2fb');
      ctx.fillRect(wx, wy, ww, wh);
      ctx.save();
      ctx.beginPath();
      ctx.rect(wx, wy, ww, wh);
      ctx.clip();
      const h = hash32('bay', Math.round(x / bay));
      for (let i = 0; i < 4; i++) circle(ctx, wx + ((h >>> (i * 4)) % 100) / 100 * ww, wy + wh, wh * (0.2 + (i % 3) * 0.07), i % 2 ? '#6fb35a' : '#5da34a');
      poly(ctx, [[wx + ww * 0.2, wy], [wx + ww * 0.42, wy], [wx + ww * 0.16, wy + wh], [wx - ww * 0.06, wy + wh]], 'rgba(255,255,255,.3)');
      ctx.restore();
      ctx.fillStyle = '#7c8c9a';
      ctx.fillRect(wx + ww / 2 - 2, wy, 4, wh);
      ctx.fillRect(wx, wy + wh / 2 - 2, ww, 4);
      ctx.strokeStyle = '#7c8c9a';
      ctx.lineWidth = 5;
      ctx.strokeRect(wx, wy, ww, wh);
    }
    if (high) this._roof(ctx, W, wy, bay, k);
    for (let x = 0; x < W + bay; x += bay) {
      ctx.fillStyle = vGrad(ctx, 0, floor, '#0d72c4', '#0a5a9e');
      ctx.fillRect(x - bay * 0.035, high ? wy - 46 * k : 0, bay * 0.07, floor);
    }
    ctx.fillStyle = '#0a5a9e';
    if (!high) ctx.fillRect(0, 0, W, H * 0.045);

    // Floor with reflection and lane marking
    ctx.fillStyle = vGrad(ctx, floor, H, '#a7b2bc', '#8b98a4');
    ctx.fillRect(-W, floor, W * 3, H - floor + H * 0.3);
    ctx.fillStyle = '#ffd200';
    ctx.fillRect(0, floor + (H - floor) * 0.72, W, Math.max(4, (H - floor) * 0.09));
  }

  /** Steel girder, warm lamps and the sign: fills the hall when the screen is upright. */
  _roof(ctx, W, wy, bay, k) {
    const bottom = wy - 40 * k;
    ctx.fillStyle = vGrad(ctx, 0, bottom, '#b9cad8', '#dbe5ec');
    ctx.fillRect(0, 0, W, bottom);
    const top = bottom - 62 * k;
    ctx.strokeStyle = '#0d66b0';
    ctx.lineWidth = 9 * k;
    ctx.beginPath();
    for (let x = 0, i = 0; x < W + bay; x += bay / 4, i++) ctx.lineTo(x, i % 2 ? bottom : top);
    ctx.stroke();
    ctx.fillStyle = '#0a5a9e';
    ctx.fillRect(0, top - 9 * k, W, 18 * k);
    ctx.fillRect(0, bottom - 9 * k, W, 18 * k);
    for (let x = bay / 2; x < W; x += bay) {
      const y = bottom + 62 * k;
      ctx.fillStyle = '#4d5f70';
      ctx.fillRect(x - 2 * k, bottom, 4 * k, 62 * k);
      glow(ctx, x, y + 26 * k, 150 * k, '255,240,190', 0.75);
      poly(ctx, [[x - 16 * k, y - 8 * k], [x + 16 * k, y - 8 * k], [x + 52 * k, y + 20 * k], [x - 52 * k, y + 20 * k]], '#0a5a9e');
      fillRR(ctx, x - 40 * k, y + 18 * k, 80 * k, 9 * k, 4 * k, '#fff6cf');
    }
  }

  // ---------------------------------------------------------------- wheel workshop

  _wheels(g, spec, lift, angle, dt) {
    const { swap } = this;
    const at = (a, dx, up, turn, w, alpha = 1) => {
      g.save();
      g.globalAlpha = alpha;
      drawBusWheel(g, -a * 100 + dx, -up, WHEEL_R, turn, w.tyre, w.rim);
      g.restore();
    };
    const now = { tyre: state.tyre, rim: state.rim };
    if (!swap) {
      for (const a of spec.axles) at(a, 0, lift, angle, now);
      return;
    }
    const before = swap.t;
    swap.t += dt / SWAP_S;
    const { t } = swap;
    for (const a of spec.axles) {
      if (t < 0.24) at(a, 0, lift, angle, swap.from);
      else if (t < 0.5) {
        const p = (t - 0.24) / 0.26;
        const dx = -330 * p * p;
        at(a, dx, lift * Math.max(0, 1 - p * 3), angle + dx / WHEEL_R, swap.from, clamp((1 - p) * 4, 0, 1));
      } else if (t < 0.76) {
        const p = (t - 0.5) / 0.26;
        const dx = 330 * (1 - p) ** 2;
        at(a, dx, lift * smoothstep(0.7, 1, p), angle + dx / WHEEL_R, now, clamp(p * 4, 0, 1));
      } else at(a, 0, lift, angle, now);
    }
    // Impact wrench seen from behind
    if (t < 0.24 || t > 0.76) {
      const s = Math.sin(t * 190) * 2.2;
      const x = -spec.axles[0] * 100 + s;
      const y = -lift - WHEEL_R + Math.cos(t * 230) * 1.6;
      g.strokeStyle = '#d9402f';
      g.lineWidth = 6;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(x + 13, y + 48);
      g.bezierCurveTo(x + 30, y + 110, x + 90, y + 40, x + 150, y + 150);
      g.stroke();
      g.save();
      g.translate(x, y);
      g.rotate(-0.25);
      fillRR(g, -8, 4, 17, 48, 6, '#2b333b');
      circle(g, 0, 0, 20, '#c96a0c');
      circle(g, 0, 0, 17.5, '#ff9a1f');
      circle(g, 0, 0, 9, '#2b333b');
      circle(g, -5, -7, 4, 'rgba(255,255,255,.6)');
      g.restore();
    }
    if (before < 0.76 && t >= 0.76) this.spin = 0;
    if (t < 1) return;
    this.swap = null;
    this.spin = uprightSpin(this.angle, 9);
    this.shine = 0.5;
    this.onFitted();
  }

  /** Red tool trolley and a pile of tyres beside the wheel. */
  _tools(g, x, alpha) {
    g.save();
    g.globalAlpha = alpha;
    g.translate(x - 178, 14);
    g.fillStyle = 'rgba(15,25,40,.25)';
    g.fillRect(-46, -4, 96, 9);
    for (const s of [-30, 30]) circle(g, s, -7, 8, '#22282e');
    fillRR(g, -44, -96, 88, 86, 7, '#d9402f');
    for (let i = 0; i < 3; i++) {
      fillRR(g, -37, -88 + i * 25, 74, 20, 4, '#b52f20');
      fillRR(g, -16, -82 + i * 25, 32, 5, 2.5, '#f3f6f8');
    }
    fillRR(g, -48, -103, 96, 9, 4, '#4d5f70');
    fillRR(g, -34, -126, 18, 24, 4, '#35b34a');
    poly(g, [[-28, -126], [-22, -126], [-8, -140], [-12, -142]], '#35b34a');
    fillRR(g, 2, -111, 36, 7, 3.5, '#c9d2da');
    circle(g, 38, -107.5, 7, '#c9d2da');
    circle(g, 39, -107.5, 3, '#4d5f70');
    g.translate(338, 0);
    g.fillStyle = 'rgba(15,25,40,.25)';
    g.fillRect(-56, -4, 112, 9);
    for (let i = 0; i < 4; i++) {
      const y = -29 - i * 27;
      fillRR(g, -50 + (i % 2) * 3, y, 100, 27, 11, '#1b1e22');
      for (let j = 0; j < 8; j++) fillRR(g, -43 + (i % 2) * 3 + j * 12, y + 4, 5, 19, 2, '#363c43');
    }
    g.restore();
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
    // Below the buttons, which on a phone reach the middle of the screen
    const y = Math.max(H * 0.075, W < 560 * (this.canvas.dpr || 1) ? 74 * (this.canvas.dpr || 1) : 0);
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

/** Scissor jack from the floor to the underside of the bus. */
function jack(g, x, h) {
  g.lineCap = 'round';
  g.lineWidth = 8;
  g.strokeStyle = '#d9a400';
  g.beginPath();
  g.moveTo(x - 22, -5);
  g.lineTo(x + 22, -h + 5);
  g.moveTo(x + 22, -5);
  g.lineTo(x - 22, -h + 5);
  g.stroke();
  circle(g, x, -h / 2, 6, '#8a6a00');
  fillRR(g, x - 32, -7, 64, 9, 4, '#ffd200');
  fillRR(g, x - 28, -h - 2, 56, 9, 4, '#ffd200');
}

function sparkle(g, x, y, s) {
  poly(g, [[x, y - s], [x + s * 0.2, y - s * 0.2], [x + s, y], [x + s * 0.2, y + s * 0.2], [x, y + s], [x - s * 0.2, y + s * 0.2], [x - s, y], [x - s * 0.2, y - s * 0.2]], '#ffffff');
}
