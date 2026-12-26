/** The bus garage: here the chosen bus is washed, charged, admired and gets new wheels. */
import { destination, getBus, getRoute, state } from './state.js';
import { image, pattern } from './assets.js';
import { busSpec } from './busSpec.js';
import { drawBus, WHEEL_R } from './bus2d.js';
import { drawBusWheel, SPIN_DRAG, uprightSpin } from './wheels.js';
import { circle, fillRR, fitCanvas, FONT, glow, makeCanvas, poly, vGrad } from './draw2d.js';
import { isPainted, isWinter } from './visualStyle.js';
import { clamp, damp, hash32, lerp, smoothstep } from './rng.js';

const LIFT = 36; // cm the bus is jacked up in the wheel workshop
const SWAP_S = 1.35;
const WASH_S = 7; // two passes of the brush
const PAINTING = { floor: 0.617, charger: [0.862, 0.44], lamps: [[0.779, 0.437], [0.847, 0.401], [0.896, 0.516]], wash: [0.17, 0.52] };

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
    this.hall = null; // the realistic hall, painted once per size
    this.washT = 0;
    this.onFitted = () => {};
    this.onWashed = () => {};
    this.onCharged = () => {};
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
    const painting = isPainted(state.visualStyle) ? image(isWinter(state.visualStyle) ? 'snow-depot' : 'storybook-depot') : null;
    let place2 = null;
    if (painting) place2 = this._painting(ctx, painting, W, H, floor);
    else if (state.visualStyle === 'realistic') this._realHall(ctx, W, H, floor, whole);
    else this._hall(ctx, W, H, floor, whole);
    ctx.restore();

    const place = (fn) => {
      ctx.save();
      ctx.translate(frontX, y);
      ctx.scale(k, k);
      fn(ctx);
      ctx.restore();
    };

    if (place2 && z < 0.5) this._stations(ctx, place2, t);
    if (place2 && isWinter(state.visualStyle)) this._fairyLights(ctx, place2, t);
    if (this.panto > 0.02 && getBus().isElectric && place2) {
      this._cable(ctx, place2, frontX - 252 * k, y - (330 + 60 * this.panto) * k, k, t);
    } else if (this.panto > 0.02 && getBus().isElectric) {
      place((g) => {
        fillRR(g, -420, -520, 60, 540, 12, '#4d5f70');
        fillRR(g, -420, -520, 330, 44, 14, '#4d5f70');
        fillRR(g, -330, -478, 170, 26, 8, '#42c06a');
      });
    }
    const lift = LIFT * smoothstep(0.25, 1, z);
    if (lift > 0.5) place((g) => { for (const a of spec.axles) for (const s of [-1, 1]) jack(g, -a * 100 + s * 84, 28 + lift); });
    place((g) => drawBus(g, {
      type: state.busType, livery: state.livery, line: getRoute(), dest: destination(), style: state.visualStyle, facing: 1, time: t, panto: this.panto * 0.95,
      honk: state.honkFlash, light: state.honkFlash > 0, bounce: state.washing ? Math.sin(t * 20) * 0.8 : 0, lift, noWheels: true
    }));
    if (z > 0.3 && W / k > 400) place((g) => this._tools(g, -spec.axles[0] * 100, smoothstep(0.3, 1, z)));
    const rolling = this.angle + (-this.slide * (W * 0.5 + len * k)) / k / WHEEL_R;
    place((g) => this._wheels(g, spec, lift, rolling, dt));
    if (state.visualStyle === 'realistic') this._floorMirror(ctx, frontX - len * k, y, len * k, k, H);

    if (state.washing) {
      this.shine = 1;
      this.brush += dt * 0.57;
      this.washT += dt;
      if (this.washT > WASH_S) {
        state.washing = false;
        this.onWashed();
      }
      const p = Math.abs(((this.brush % 2) + 2) % 2 - 1);
      place((g) => this._wash(g, len, p, t));
    } else if (this.shine > 0) {
      // Freshly washed: sparkles
      this.washT = 0;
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
      if (state.batteryPct >= 100 && (this.fullFor += dt) > 1.6) {
        state.charging = false;
        this.onCharged();
      }
    } else this.fullFor = 0;
  }

  /**
   * The painted hall: its floor line lies exactly on the floor of the game. On an upright screen
   * the part with the charging station is shown. Returns a function: place in the painting -> place on the canvas.
   */
  _painting(ctx, pic, W, H, floor) {
    const [w, h] = [pic.naturalWidth, pic.naturalHeight];
    const k = Math.max(W / w, floor / (PAINTING.floor * h), (H - floor) / ((1 - PAINTING.floor) * h));
    const y = floor - PAINTING.floor * h * k;
    const spare = W - w * k; // <= 0
    const x = clamp(W * 0.72 - PAINTING.charger[0] * w * k, spare, 0) * smoothstep(1.7, 0.9, W / H) + (spare / 2) * (1 - smoothstep(1.7, 0.9, W / H));
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(pic, x, y, w * k, h * k);
    // Warm light on the floor under the bus
    const m = ctx.getTransform();
    return (u, v) => {
      const p = m.transformPoint(new DOMPoint(x + u * w * k, y + v * h * k));
      return [p.x, p.y, w * k * m.a];
    };
  }

  /** Snow world: a chain of lights between the girders. */
  _fairyLights(ctx, at, t) {
    const posts = [[0.04, 0.262], [0.272, 0.262], [0.5, 0.262], [0.732, 0.262], [0.96, 0.262]];
    for (let s = 0; s + 1 < posts.length; s++) {
      const [x0, y0, w] = at(...posts[s]);
      const [x1, y1] = at(...posts[s + 1]);
      const sag = w * 0.036;
      ctx.strokeStyle = 'rgba(46,66,52,.85)';
      ctx.lineWidth = w * 0.0018;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.quadraticCurveTo((x0 + x1) / 2, y0 + sag * 2, x1, y1);
      ctx.stroke();
      for (let i = 0; i < 11; i++) {
        const u = (i + 0.5) / 11;
        const [x, y] = [x0 + (x1 - x0) * u, y0 + sag * 4 * u * (1 - u) + w * 0.004];
        const [colour, rgb] = [['#ffd23c', '255,210,60'], ['#ff6a55', '255,106,85'], ['#6fd0ff', '111,208,255'], ['#86e47c', '134,228,124']][(i + s) % 4];
        glow(ctx, x, y, w * 0.015, rgb, 0.35 + 0.35 * Math.sin(t * 1.7 + i * 2.2 + s));
        circle(ctx, x, y, w * 0.0034, colour);
      }
    }
  }

  /** Life in the painted stations: soap bubbles at the washing brushes, blinking lamps at the charger. */
  _stations(ctx, at, t) {
    const [x, y, w] = at(...PAINTING.wash);
    for (let i = 0; i < (state.washing ? 16 : 6); i++) {
      const p = (t * 0.09 + i * 0.37) % 1;
      ctx.globalAlpha = Math.sin(p * Math.PI) * 0.8;
      ctx.strokeStyle = '#8ec9e8';
      ctx.lineWidth = w * 0.0015;
      const r = w * (0.004 + (i % 4) * 0.0022);
      ctx.beginPath();
      ctx.arc(x + Math.sin(i * 4.1 + t * 0.6) * w * 0.09, y + w * (0.05 - p * 0.24), r, 0, 7);
      ctx.fillStyle = 'rgba(255,255,255,.35)';
      ctx.fill();
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    const on = state.charging ? 0.55 + 0.45 * Math.sin(t * 6) : 0.2;
    for (const lamp of PAINTING.lamps) {
      const [lx, ly] = at(...lamp);
      glow(ctx, lx, ly, w * 0.028, '110,255,130', on);
    }
  }

  /** The cable from the painted station to the roof of the bus; green sparks run along it. */
  _cable(ctx, at, x1, y1, k, t) {
    const [x0, y0] = at(...PAINTING.charger);
    const p = this.panto;
    const [ex, ey] = [lerp(x0, x1, p), lerp(y0, y1, p)];
    const [cx, cy] = [(x0 + ex) / 2, Math.max(y0, ey) + 60 * k * (1.4 - p)];
    const curve = () => {
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.quadraticCurveTo(cx, cy, ex, ey);
      ctx.stroke();
    };
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(40,46,52,.95)';
    ctx.lineWidth = 15 * k;
    curve();
    ctx.strokeStyle = '#6fbf4b';
    ctx.lineWidth = 9 * k;
    curve();
    if (state.charging && p > 0.9) {
      for (let i = 0; i < 5; i++) {
        const u = (t * 0.7 + i / 5) % 1;
        const q = 1 - u;
        glow(ctx, q * q * x0 + 2 * q * u * cx + u * u * ex, q * q * y0 + 2 * q * u * cy + u * u * ey, 34 * k, '220,255,150', 0.95);
      }
    }
    fillRR(ctx, ex - 22 * k, ey - 14 * k, 44 * k, 28 * k, 8 * k, '#4a9a3a');
  }

  /** The realistic hall is painted once per size: panels, tall windows, girders, lamps with light cones, sealed floor. */
  _realHall(ctx, W, H, floor, k) {
    const key = `${W}_${H}_${Math.round(floor)}_${k.toFixed(3)}_${Boolean(image('tex-brick-n'))}`;
    if (this.hall?.key !== key) {
      const canvas = makeCanvas(W, H);
      paintHall(canvas.getContext('2d'), W, H, floor, k, this.canvas.dpr || 1);
      this.hall = { key, canvas };
    }
    ctx.drawImage(this.hall.canvas, 0, 0);
  }

  /** The sealed floor mirrors the bus. */
  _floorMirror(ctx, x, y, w, k, H) {
    const x0 = Math.max(0, Math.round(x));
    const ww = Math.min(this.canvas.width - x0, Math.round(x + w - x0));
    const depth = Math.min(H - y, 150 * k);
    if (ww < 4 || depth < 4) return;
    const h = Math.round(depth);
    const top = Math.round(y - h);
    if (top < 0) return;
    this.mirror ??= makeCanvas(2, 2);
    const m = this.mirror;
    if (m.width !== ww || m.height !== h) {
      m.width = ww;
      m.height = h;
    }
    const g = m.getContext('2d');
    g.globalCompositeOperation = 'copy';
    g.setTransform(1, 0, 0, -1, 0, h);
    g.drawImage(this.canvas, x0, top, ww, h, 0, 0, ww, h);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = 'destination-in';
    g.fillStyle = vGrad(g, 0, h, 'rgba(0,0,0,.34)', 'rgba(0,0,0,0)');
    g.fillRect(0, 0, ww, h);
    ctx.drawImage(m, x0, Math.round(y + 2 * k));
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
      g.strokeStyle = isPainted(state.visualStyle) ? ['#5b9bd0', '#3f7fb8', '#7db4de'][i % 3] : ['#2f8fd6', '#2478ba', '#2f8fd6', '#54aee8'][i % 4];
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
    const dpr = this.canvas.dpr || 1;
    const wide = W > 560 * dpr;
    const w = Math.min(W * (wide ? 0.22 : 0.34), 330 * dpr);
    const h = w * 0.27;
    // Between the buttons on the left and the stars; on a phone the buttons fill the width, so below them
    const x = W * (wide ? 0.675 : 0.56) - w / 2;
    const y = Math.max(H * 0.05, wide ? 0 : 74 * dpr);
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

/** Workshop hall of today: sandwich panels on a brick base, daylight from tall windows, lamps on steel girders. */
function paintHall(g, W, H, floor, k, dpr) {
  g.fillStyle = vGrad(g, 0, floor, '#8d99a3', '#c3cbd1', '#d3d9dd');
  g.fillRect(0, 0, W, floor);
  // Trapezoidal sheet metal
  for (let x = 0; x < W; x += 26 * k) {
    g.fillStyle = 'rgba(30,45,60,.10)';
    g.fillRect(x, 0, 6 * k, floor);
    g.fillStyle = 'rgba(255,255,255,.12)';
    g.fillRect(x + 7 * k, 0, 4 * k, floor);
  }
  const base = 105 * k;
  g.fillStyle = '#a4533d';
  g.fillRect(0, floor - base, W, base);
  const bricks = pattern(g, 'tex-brick-n', 176, k);
  if (bricks) {
    g.save();
    g.globalCompositeOperation = 'multiply';
    g.scale(k, k);
    g.fillStyle = bricks;
    g.fillRect(0, (floor - base) / k, W / k, 105);
    g.restore();
  }
  g.fillStyle = '#7c8791';
  g.fillRect(0, floor - base - 9 * k, W, 9 * k);

  // Roof zone: on a high upright screen there is a lot of it
  const beamY = Math.max(H * 0.07, floor - 700 * k);
  const n = Math.max(1, Math.round(W / (620 * k)));
  const bay = W / n;
  const wt = beamY + 95 * k;
  const wb = floor - base - 34 * k;
  for (let i = 0; i < n; i++) {
    const x = (i + 0.14) * bay;
    const w = bay * 0.72;
    if (wb - wt < 30) break;
    g.fillStyle = '#3a4650';
    g.fillRect(x - 10 * k, wt - 10 * k, w + 20 * k, wb - wt + 20 * k);
    g.fillStyle = vGrad(g, wt, wb, '#7fb6df', '#cfe5f0', '#e9f2f3');
    g.fillRect(x, wt, w, wb - wt);
    g.save();
    g.beginPath();
    g.rect(x, wt, w, wb - wt);
    g.clip();
    for (let j = 0; j < 90; j++) {
      const h = hash32('leaf', i, j);
      const u = (h % 1000) / 1000;
      const r = (16 + (h >>> 12) % 34) * k;
      circle(g, x + u * w, wb - (((h >>> 20) % 100) / 100) * (90 + 60 * Math.sin(u * 6 + i)) * k, r, ['#5f7f52', '#6f9160', '#54744b', '#84a270'][h % 4]);
    }
    g.fillStyle = 'rgba(232,242,246,.34)'; // haze and dusty glass
    g.fillRect(x, wt, w, wb - wt);
    poly(g, [[x + w * 0.1, wt], [x + w * 0.34, wt], [x + w * 0.12, wb], [x - w * 0.12, wb]], 'rgba(255,255,255,.28)');
    poly(g, [[x + w * 0.62, wt], [x + w * 0.7, wt], [x + w * 0.48, wb], [x + w * 0.4, wb]], 'rgba(255,255,255,.2)');
    g.restore();
    g.fillStyle = '#4b5964';
    for (let c = 1; c < 5; c++) g.fillRect(x + (w * c) / 5 - 2.5 * k, wt, 5 * k, wb - wt);
    for (let r = 1; r < 4; r++) g.fillRect(x, wt + ((wb - wt) * r) / 4 - 2.5 * k, w, 5 * k);
  }
  // Columns and lattice girder with light and shadow side
  for (let i = 0; i <= n; i++) {
    const x = i * bay;
    const col = g.createLinearGradient(x - 24 * k, 0, x + 24 * k, 0);
    for (const [q, c] of [[0, '#0b4a80'], [0.25, '#2b86cf'], [0.45, '#1266ab'], [1, '#083a66']]) col.addColorStop(q, c);
    g.fillStyle = col;
    g.fillRect(x - 24 * k, beamY, 48 * k, floor - beamY);
    g.fillStyle = '#e8b90c';
    g.fillRect(x - 25 * k, floor - 96 * k, 50 * k, 96 * k);
    g.fillStyle = '#1d232a';
    for (let q = 0; q < 3; q++) poly(g, [[x - 25 * k, floor - (76 - q * 32) * k], [x + 25 * k, floor - (92 - q * 32) * k], [x + 25 * k, floor - (76 - q * 32) * k], [x - 25 * k, floor - (60 - q * 32) * k]], '#1d232a');
  }
  g.fillStyle = vGrad(g, 0, beamY, '#7f8b95', '#aab4bc');
  g.fillRect(0, 0, W, beamY);
  if (beamY > 260 * k) {
    // On an upright screen one looks up into the roof: bands of daylight between the girders
    const rows = Math.max(1, Math.round(beamY / (330 * k)));
    for (let r = 0; r < rows; r++) {
      const top = (beamY * (r + 0.2)) / rows;
      const h = (beamY * 0.44) / rows;
      const cells = n * 3;
      g.fillStyle = '#4b5964';
      g.fillRect(0, top - 8 * k, W, h + 16 * k);
      for (let i = 0; i < cells; i++) {
        g.fillStyle = vGrad(g, top, top + h, '#8fc2e4', '#e6f1f5');
        g.fillRect((i * W) / cells + 5 * k, top, W / cells - 10 * k, h);
        poly(g, [[(i + 0.2) * W / cells, top], [(i + 0.45) * W / cells, top], [(i + 0.3) * W / cells, top + h], [(i + 0.05) * W / cells, top + h]], 'rgba(255,255,255,.35)');
      }
      const y = top + h + 26 * k;
      g.fillStyle = vGrad(g, y, y + 26 * k, '#3a86c4', '#1266ab', '#0a4576');
      g.fillRect(0, y, W, 26 * k);
      g.fillStyle = 'rgba(15,25,38,.28)';
      g.fillRect(0, y + 26 * k, W, 10 * k);
    }
  }
  g.lineWidth = 11 * k;
  for (const [dx, colour] of [[3 * k, 'rgba(5,25,45,.5)'], [0, '#1266ab']]) {
    g.strokeStyle = colour;
    g.beginPath();
    for (let x = -bay / 8, i = 0; x < W + bay; x += bay / 8, i++) g[i ? 'lineTo' : 'moveTo'](x + dx, (i % 2 ? beamY + 58 * k : beamY - 6 * k) + dx);
    g.stroke();
  }
  for (const y of [beamY - 14 * k, beamY + 52 * k]) {
    g.fillStyle = vGrad(g, y, y + 20 * k, '#3a92d8', '#0f5c9c', '#083a66');
    g.fillRect(0, y, W, 20 * k);
  }
  // Workbench and lockers along the wall
  for (let i = 0; i < n; i++) {
    const x = (i + 0.2) * bay;
    g.fillStyle = vGrad(g, floor - 150 * k, floor, '#5d6b77', '#3a4650');
    g.fillRect(x, floor - 150 * k, 200 * k, 150 * k);
    for (let q = 0; q < 4; q++) {
      g.fillStyle = q % 2 ? '#b8402f' : '#a63626';
      g.fillRect(x + (6 + q * 49) * k, floor - 140 * k, 42 * k, 132 * k);
      g.fillStyle = 'rgba(255,255,255,.22)';
      g.fillRect(x + (6 + q * 49) * k, floor - 140 * k, 5 * k, 132 * k);
      g.fillStyle = '#d9dfe4';
      g.fillRect(x + (38 + q * 49) * k, floor - 82 * k, 4 * k, 18 * k);
    }
  }

  // Sealed floor: mirrors the windows, joints run towards the back
  g.fillStyle = vGrad(g, floor, H, '#7d868e', '#98a1a8', '#aab2b8');
  g.fillRect(0, floor, W, H - floor);
  g.save();
  g.beginPath();
  g.rect(0, floor, W, H - floor);
  g.clip();
  for (let i = 0; i < n; i++) {
    const x = (i + 0.5) * bay;
    glowFlat(g, x, floor + (H - floor) * 0.25, bay * 0.42, (H - floor) * 0.6, '235,246,252', 0.5);
  }
  g.strokeStyle = 'rgba(45,52,60,.4)';
  g.lineWidth = Math.max(1, 1.2 * dpr);
  g.beginPath();
  for (let i = -8; i <= 16; i++) {
    g.moveTo(W / 2 + (i - 4) * bay * 0.32, floor);
    g.lineTo(W / 2 + (i - 4) * bay * 0.52, H);
  }
  g.moveTo(0, floor + (H - floor) * 0.3);
  g.lineTo(W, floor + (H - floor) * 0.3);
  g.stroke();
  g.fillStyle = '#e8b90c';
  g.fillRect(0, floor + (H - floor) * 0.78, W, Math.max(3, (H - floor) * 0.07));
  g.fillStyle = 'rgba(255,255,255,.35)';
  g.fillRect(0, floor + (H - floor) * 0.78, W, 1.5 * dpr);
  g.restore();
  g.fillStyle = vGrad(g, floor - 14 * k, floor + 6 * k, 'rgba(10,15,22,0)', 'rgba(10,15,22,.45)');
  g.fillRect(0, floor - 14 * k, W, 20 * k);

  // Lamps with visible cones of light
  g.globalCompositeOperation = 'screen';
  for (let i = 0; i < n; i++) {
    const x = (i + 0.5) * bay;
    const y = beamY + 92 * k;
    const cone = g.createLinearGradient(0, y, 0, floor + 40 * k);
    cone.addColorStop(0, 'rgba(255,240,205,.5)');
    cone.addColorStop(1, 'rgba(255,240,205,0)');
    g.fillStyle = cone;
    poly(g, [[x - 40 * k, y], [x + 40 * k, y], [x + 250 * k, floor + 40 * k], [x - 250 * k, floor + 40 * k]], cone);
    glow(g, x, y + 4 * k, 120 * k, '255,240,205', 0.8);
  }
  g.globalCompositeOperation = 'source-over';
  for (let i = 0; i < n; i++) {
    const x = (i + 0.5) * bay;
    const y = beamY + 92 * k;
    g.fillStyle = '#2b333b';
    g.fillRect(x - 2 * k, beamY + 70 * k, 4 * k, 14 * k);
    fillRR(g, x - 56 * k, y - 12 * k, 112 * k, 13 * k, 4 * k, '#4a545d');
    fillRR(g, x - 48 * k, y, 96 * k, 6 * k, 3 * k, '#fffbe9');
  }
}

function glowFlat(g, x, y, rx, ry, rgb, alpha) {
  g.save();
  g.translate(x, y);
  g.scale(rx, ry);
  glow(g, 0, 0, 1, rgb, alpha);
  g.restore();
}
