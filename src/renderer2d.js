/** 2D drive. "Gerade" is seen from the pavement, "Echte Strecke" from above like a play carpet (topdown2d.js). */
import { breakActive, currentTrip, getBus, getRoute, state } from './state.js';
import { blinkers, breakProgress, crossingPhase, getWaiting } from './sim.js';
import { cyclists, trafficVehicles } from './traffic.js';
import { CROSSING_GAP_M } from './track.js';
import { DRIVER, personById, WALKER_GROUPS } from './people.js';
import { busSpec, FRONT_M } from './busSpec.js';
import { drawBus, drawHeadlights } from './bus2d.js';
import { drawCyclist, drawVehicle } from './traffic2d.js';
import { drawDuck, drawPerson } from './people2d.js';
import { getSprite, HOUSE_KINDS, spriteWidth } from './scenery2d.js';
import { circle, fillRR, fitCanvas, FONT, glow, makeCanvas, vGrad } from './draw2d.js';
import { clamp, damp, hash32, lerp } from './rng.js';
import { TopDown } from './topdown2d.js';

/** Heights above the lower edge of the scene in metres (the nearer, the lower). */
const Y = { front: 0, bike: 1.2, kerb: 1.95, road: 2.1, bus: 2.55, centre: 3.95, far: 4.5, farKerb: 5.5, farWalk: 6.0, grass: 6.6, house: 7.0 };
const TREES = ['tree1', 'tree2', 'tree3'];

export class Renderer2D {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.layer = makeCanvas(2, 2); // near objects at night are darkened here before they are lit
    this.inset = 0;
    this.top = 0;
    this.focus = 0.56;
    this.sky = null;
    this.drops = Array.from({ length: 150 }, () => ({ x: Math.random(), y: Math.random(), z: Math.random() }));
    this.topdown = new TopDown();
  }

  resize(inset, top = 0) {
    this.inset = inset;
    this.top = top;
    if (!fitCanvas(this.canvas)) return;
    this.layer.width = this.canvas.width;
    this.layer.height = this.canvas.height;
  }

  snap() {
    this.topdown.snap();
  }

  render(dt) {
    if (this.canvas.width < 4) return;
    const dpr = this.canvas.dpr || 1;
    if (state.trackMode === 'real') this.topdown.render(this.ctx, this.canvas.width, this.canvas.height, dpr, this.inset, this.top, dt);
    else this._side(dt, dpr);
    if (state.rain) this._rain(dt, dpr);
  }

  /**
   * Zoom and proportions for the free part of the screen. A phone held upright is narrow and tall: the bus nearly fills
   * the width, and road, pavement and houses grow with the height, so that the sky does not take up half of the screen.
   */
  _layout(W, base, dpr, len) {
    const free = base - this.top * dpr;
    const tall = clamp((free / W - 0.62) / 0.6, 0, 1);
    const low = 1 - clamp((free / dpr - 200) / 250, 0, 1);
    const share = len > 12 ? lerp(0.62, 0.93, tall) : lerp(0.46, 0.82, tall);
    const pxm = Math.round(Math.min((W * share) / len, base / lerp(14.2, 10.6, low)) * 10) / 10;
    const metres = free / pxm;
    return {
      pxm,
      deep: clamp(1 + (metres - 12) * 0.077, 0.8, 1.6), // stretches everything that lies on the ground
      grow: clamp(1 + (metres - 13) * 0.045, 1, 1.42) // size of houses, trees and towers
    };
  }

  _side(dt, dpr) {
    const { ctx } = this;
    const W = this.canvas.width;
    const base = this.canvas.height - this.inset * dpr + 10 * dpr; // lower edge of the scene
    const spec = busSpec(state.busType);
    const { pxm, deep, grow } = this._layout(W, base, dpr, spec.len);
    const dir = state.reversed ? -1 : 1;
    // Bus a bit left of the centre so the child sees what is coming, in the middle while people board.
    // The whole bus stays in the picture, unless something important happens in front of it.
    let want = Math.max(state.halted ? 0.58 : 0.5, (spec.len * pxm) / W + 0.02);
    const ahead = this._ahead();
    if (ahead) want = Math.min(want, 0.98 - ((ahead - FRONT_M) * pxm) / W);
    this.focus += (want - this.focus) * damp(1.4, dt);
    const frontX = dir > 0 ? W * this.focus : W * (1 - this.focus);
    const busX = frontX - dir * FRONT_M * pxm;
    const { night, rain, tripM } = state;
    const s = pxm / 100;

    /** Screen x of something `rel` metres ahead of the bus; `depth` < 1 moves slower (further away). */
    const X = (rel, depth = 1) => busX + dir * rel * pxm * depth;
    const YY = (m) => base - m * deep * pxm;
    const at = (c, x, y, k, fn, mirror = dir) => {
      c.save();
      c.translate(x, y);
      c.scale(s * k * mirror, s * k);
      fn(c);
      c.restore();
    };
    const sprite = (c, kind, x, y, k = 1, lights = false, variant = 0) => {
      const sp = getSprite(kind, pxm * k, variant);
      const img = lights ? sp.lights : sp.day;
      c.drawImage(img, Math.round(x - img.width / 2), Math.round(y - img.height + 0.1 * pxm * k));
    };

    // ---------------------------------------------------------- far away
    const horizon = YY(Y.grass);
    ctx.fillStyle = night
      ? vGrad(ctx, 0, horizon, '#0c1838', '#27396b', '#57608f')
      : rain
        ? vGrad(ctx, 0, horizon, '#8798a8', '#b9c5ce', '#d3dbe0')
        : vGrad(ctx, 0, horizon, '#3d9be6', '#8fcdf6', '#e6f5fb');
    ctx.fillRect(0, 0, W, horizon + 2);
    this._skyThings(ctx, W, horizon, pxm * grow, tripM * dir, dt, this.top * dpr);
    this._skyline(ctx, W, horizon, pxm * grow, tripM * dir);

    // ---------------------------------------------------------- row of houses
    const trip = currentTrip();
    const spanM = W / pxm;
    const houses = this._row(trip, tripM, spanM, grow);
    const hs = 0.86 * grow;
    const trees = [];
    for (let k = Math.floor((tripM - spanM) / 11); k <= (tripM + spanM) / 11; k++) {
      const h = hash32('tree', k);
      const rel = k * 11 + (h % 5) - tripM;
      if (trip.stops.some((st) => Math.abs(st.at - tripM - rel) < 9)) continue;
      trees.push([TREES[h % 3], X(rel, 0.92), (0.72 + (h % 20) / 100) * (1 + (grow - 1) * 0.6)]);
    }
    ctx.fillStyle = vGrad(ctx, YY(Y.house + 0.6), YY(Y.farWalk), '#7cbc5a', '#5da34a');
    ctx.fillRect(0, YY(Y.house + 0.5), W, pxm * 2);
    for (const h of houses) sprite(ctx, h.kind, X(h.rel, 0.86), YY(Y.house), hs, false, h.variant);
    for (const [kind, x, k] of trees) sprite(ctx, kind, x, YY(Y.grass + 0.1), k);
    this._ground(ctx, W, YY, pxm, X, tripM);
    for (let k = Math.floor((tripM - spanM) / 28); k <= (tripM + spanM) / 28; k++) {
      sprite(ctx, 'lamp', X(k * 28 + 9 - tripM), YY(Y.farWalk + 0.35), 0.95);
      const h = hash32('bush', k);
      if (h % 3) sprite(ctx, h % 3 === 1 ? 'bush' : 'bikes', X(k * 28 + 20 - tripM), YY(Y.farWalk + 0.45), 0.9);
    }

    if (night) {
      ctx.fillStyle = 'rgba(8,14,46,.56)';
      ctx.fillRect(0, 0, W, this.canvas.height);
      for (const h of houses) sprite(ctx, h.kind, X(h.rel, 0.86), YY(Y.house), hs, true, h.variant);
      for (let k = Math.floor((tripM - spanM) / 28); k <= (tripM + spanM) / 28; k++) {
        const x = X(k * 28 + 9 - tripM) + 0.8 * pxm;
        sprite(ctx, 'lamp', X(k * 28 + 9 - tripM), YY(Y.farWalk + 0.35), 0.95, true);
        glow(ctx, x, YY(Y.farWalk + 0.35) - 5.85 * pxm, pxm * 1.6, '255,236,170', 0.85);
        ctx.save();
        ctx.translate(x, YY(Y.far));
        ctx.scale(1, 0.24 * deep);
        glow(ctx, 0, 0, pxm * 6.5, '255,226,150', 0.5);
        ctx.restore();
      }
    }

    // ---------------------------------------------------------- near objects
    const c = night ? this.layer.getContext('2d') : ctx;
    if (night) c.clearRect(0, 0, W, this.canvas.height);

    // The far cycle path, then the oncoming lane
    for (const cy of cyclists) if (cy.dir < 0) at(c, X(cy.rel), YY(Y.farKerb + 0.2), 0.92, (g) => drawCyclist(g, cy, state.time), -dir);
    this._crossing(c, X, YY, pxm, s, dir, trip, tripM, 'far');
    for (const v of trafficVehicles) {
      const x = X(v.rel);
      if (x < -9 * pxm || x > W + 9 * pxm) continue;
      const y = Y.far + (v.lat - 2.75) * 0.55;
      at(c, x, YY(y), 0.94, (g) => drawVehicle(g, v, { mirrored: dir > 0, time: state.time, night: false }), -dir);
    }

    // The bus itself
    const bus = getBus();
    const pitch = clamp(-state.accelMs2 * 0.0035, -0.012, 0.014);
    const bounce = state.speedMs > 0.5 ? Math.sin(state.odoM * 1.9) * 0.7 : bus.isElectric ? 0 : Math.sin(state.time * 34) * 0.35;
    const busOpts = {
      type: state.busType, livery: state.livery, tyre: state.tyre, rim: state.rim, line: getRoute(), facing: dir, time: state.time,
      dest: trip.stops.at(-1).name,
      doorAnim: state.doorAnim, kneel: state.kneel, pitch, bounce, aboard: state.aboard,
      light: state.light || night, night, braking: state.brake || state.speedMs === 0,
      blink: blinkers(), rain: state.rain, wiper: state.wiperAngle, honk: state.honkFlash,
      wheel: state.odoM / 0.5, noDriver: ['out', 'break', 'return'].includes(state.turnaround.phase)
    };
    at(c, frontX, YY(Y.bus), 1, (g) => drawBus(g, busOpts));

    // Kerb side: people, stop furniture, near cycle path
    this._crossing(c, X, YY, pxm, s, dir, trip, tripM, 'near');
    for (const cy of cyclists) if (cy.dir > 0) at(c, X(cy.rel), YY(Y.bike + 0.12), 1.04, (g) => drawCyclist(g, cy, state.time));
    for (const st of trip.stops) {
      const rel = st.at - tripM;
      if (Math.abs(rel) < spanM) this._stop(c, st, rel, X, YY, at, dir, pxm);
    }
    this._actors(c, X, YY, at, dir, spec);
    if (breakActive()) this._break(c, X, YY, at, dir);

    if (night) {
      c.save();
      c.globalCompositeOperation = 'source-atop';
      c.fillStyle = 'rgba(8,14,46,.4)';
      c.fillRect(0, 0, W, this.canvas.height);
      c.restore();
      ctx.drawImage(this.layer, 0, 0);
      ctx.globalCompositeOperation = 'lighter';
      for (const v of trafficVehicles) {
        const x = X(v.rel);
        if (x > -9 * pxm && x < W + 9 * pxm) at(ctx, x, YY(Y.far), 0.94, (g) => lamps(g, v), -dir);
      }
      ctx.globalCompositeOperation = 'source-over';
    }
    if (state.light || night) at(ctx, frontX, YY(Y.bus), 1, (g) => drawHeadlights(g, night));
  }

  /** Metres in front of the bus centre that have to be visible right now: a red light or the driver's break. */
  _ahead() {
    if (['out', 'break', 'return'].includes(state.turnaround.phase)) return 11.8;
    const next = currentTrip().crossings[state.crossing.idx];
    if (!next || state.crossing.phase === 'green') return 0;
    const at = next.at - state.tripM;
    return at < 14 ? Math.max(at, 0) + CROSSING_GAP_M + 2.6 : 0;
  }

  /** Houses in a fixed order, with the landmark of every stop at its place. Bigger houses need more room. */
  _row(trip, tripM, spanM, grow) {
    const step = 12.5 * grow;
    const list = [];
    for (const st of trip.stops) {
      const rel = st.at - tripM;
      if (Math.abs(rel) < spanM + 16 * grow) {
        const kind = st.landmark === 'residential' ? HOUSE_KINDS[hash32(st.name) % HOUSE_KINDS.length] : st.landmark;
        list.push({ kind, rel, w: spriteWidth(kind) * grow, variant: hash32(st.name) % 3 });
      }
    }
    const marks = [...list];
    for (let k = Math.floor((tripM - spanM * 1.2) / step) - 1; k <= (tripM + spanM * 1.2) / step + 1; k++) {
      const h = hash32('house', trip.route.id, k);
      // Merchants' houses only stand in the city, i.e. around the central station.
      const city = trip.stops.some((st) => st.landmark === 'hbf' && Math.abs(st.at - k * step) < 75);
      let type = h % 4;
      if (type === hash32('house', trip.route.id, k - 1) % 4) type = (type + 1) % 4; // no twins side by side
      const kind = city && h % 3 ? 'market' : HOUSE_KINDS[type];
      const rel = k * step - tripM;
      const w = spriteWidth(kind) * grow;
      if (h % 9 === 0) continue;
      if (marks.some((m) => Math.abs(m.rel - rel) < (m.w + w) / 2)) continue;
      list.push({ kind, rel, w, variant: (h >>> 4) % 3 });
    }
    return list;
  }

  /** `top` = lower edge of the display: sun, moon and clouds stay visible below it. */
  _skyThings(ctx, W, horizon, pxm, travelled, dt, top) {
    const { night, rain } = state;
    const sky = (p) => (top > horizon * 0.3 ? horizon * p : top + (horizon - top) * p * 0.8);
    if (night) {
      ctx.fillStyle = '#ffffff';
      for (let i = 0; i < 70; i++) {
        const h = hash32('star', i);
        ctx.globalAlpha = 0.35 + 0.55 * Math.abs(Math.sin(state.time * 0.8 + i));
        ctx.fillRect((h % 1000) / 1000 * W, ((h >>> 10) % 1000) / 1000 * horizon * 0.7, 2.2, 2.2);
      }
      ctx.globalAlpha = 1;
      const mx = W * 0.8;
      const my = sky(0.24);
      glow(ctx, mx, my, pxm * 3.2, '255,240,190', 0.5);
      circle(ctx, mx, my, pxm * 0.95, '#fff3c9');
      circle(ctx, mx - pxm * 0.25, my - pxm * 0.2, pxm * 0.2, '#ecdca6');
      circle(ctx, mx + pxm * 0.3, my + pxm * 0.3, pxm * 0.13, '#ecdca6');
    } else if (!rain) {
      glow(ctx, W * 0.8, sky(0.22), pxm * 5, '255,244,190', 0.95);
      circle(ctx, W * 0.8, sky(0.22), pxm * 0.95, '#fff6cf');
    }
    this.cloudDrift = (this.cloudDrift || 0) + dt * 0.35;
    const gap = 13 * pxm;
    const off = (((this.cloudDrift + travelled * 0.05) * pxm) % (gap * 5) + gap * 5) % (gap * 5);
    for (let i = -1; i < W / gap + 6; i++) {
      const k = ((i % 5) + 5) % 5;
      const x = i * gap - off + gap * 0.6;
      if (x < -gap || x > W + gap) continue;
      const y = sky([0.3, 0.14, 0.42, 0.2, 0.36][k]);
      const r = pxm * [1.1, 1.5, 0.85, 1.25, 1][k];
      ctx.fillStyle = night ? 'rgba(120,135,185,.28)' : rain ? 'rgba(110,125,140,.55)' : 'rgba(255,255,255,.92)';
      ctx.beginPath();
      for (const [dx, dy, q] of [[-1.5, 0.1, 0.62], [-0.75, -0.3, 0.86], [0.2, -0.5, 1], [1.05, -0.2, 0.8], [1.75, 0.12, 0.55]]) {
        ctx.moveTo(x + dx * r + q * r, y + dy * r);
        ctx.arc(x + dx * r, y + dy * r, q * r, 0, 7);
      }
      ctx.fill();
    }
  }

  /** Münster's towers on the horizon: Lamberti, the cathedral, Überwasser. */
  _skyline(ctx, W, horizon, pxm, travelled) {
    const { night, rain } = state;
    const far = night ? '#2c3a66' : rain ? '#a9b7c0' : '#a5cbe0';
    const mid = night ? '#22345a' : rain ? '#8fa58f' : '#8cc08a';
    const tile = 46 * pxm;
    const o1 = ((travelled * 0.07 * pxm) % tile + tile) % tile;
    ctx.fillStyle = far;
    for (let x = -o1; x < W + tile; x += tile) {
      const P = (list) => {
        ctx.beginPath();
        list.forEach(([a, b], i) => (i ? ctx.lineTo(x + a * pxm, horizon - b * pxm) : ctx.moveTo(x + a * pxm, horizon - b * pxm)));
        ctx.fill();
      };
      P([[4, 0], [4, 5.6], [4.6, 6], [5.1, 9.6], [5.6, 6], [6.2, 5.6], [6.2, 3], [11, 3], [11, 0]]);
      P([[17, 0], [17, 5.2], [18, 6.4], [19, 5.2], [19, 3], [21, 3], [21, 5.2], [22, 6.4], [23, 5.2], [23, 2.8], [28, 2.8], [28, 0]]);
      P([[35, 0], [35, 6.2], [37.4, 6.2], [37.4, 2.6], [41.5, 2.6], [41.5, 0]]);
    }
    const t2 = 21 * pxm;
    const o2 = ((travelled * 0.22 * pxm) % t2 + t2) % t2;
    ctx.fillStyle = mid;
    for (let x = -o2 - t2; x < W + t2; x += t2) {
      ctx.beginPath();
      for (const [dx, r] of [[1, 2.4], [4.5, 3], [8, 2.2], [11, 2.8], [14.5, 2.5], [18, 3.1]]) {
        ctx.moveTo(x + (dx + r) * pxm, horizon);
        ctx.arc(x + dx * pxm, horizon, r * pxm, Math.PI, 0);
      }
      ctx.fill();
    }
  }

  _ground(ctx, W, YY, pxm, X, tripM) {
    const { rain } = state;
    const band = (from, to, color) => {
      ctx.fillStyle = color;
      ctx.fillRect(0, YY(to), W, YY(from) - YY(to) + 1);
    };
    band(Y.farWalk, Y.grass + 0.05, '#6bb04f');
    band(Y.farKerb + 0.42, Y.farWalk + 0.1, '#cfd0ca');
    band(Y.farKerb, Y.farKerb + 0.45, '#b5483b');
    band(Y.farKerb - 0.12, Y.farKerb, '#e6e6e1');
    ctx.fillStyle = vGrad(ctx, YY(Y.farKerb), YY(Y.road), rain ? '#66727d' : '#6d737a', rain ? '#46525d' : '#565c63');
    ctx.fillRect(0, YY(Y.farKerb - 0.12), W, YY(Y.road) - YY(Y.farKerb - 0.12));
    band(Y.road - 0.15, Y.road, '#edece6');
    ctx.fillStyle = '#a9a8a1';
    ctx.fillRect(0, YY(Y.road - 0.15), W, pxm * 0.05);
    band(Y.bike, Y.kerb, '#c25243');
    band(-3, Y.bike, '#dbd8cf');

    // Everything with a pattern has to move with the road
    const loop = (stepM, fn) => {
      const span = W / pxm;
      for (let k = Math.floor((tripM - span) / stepM); k <= (tripM + span) / stepM; k++) fn(X(k * stepM - tripM), k);
    };
    ctx.fillStyle = '#f4f3ec';
    loop(6, (x) => ctx.fillRect(x - 1.5 * pxm, YY(Y.centre + 0.05), 3 * pxm, Math.max(2, 0.1 * pxm)));
    ctx.fillStyle = 'rgba(30,35,45,.13)';
    loop(17, (x, k) => {
      ctx.beginPath();
      ctx.ellipse(x, YY(2.9 + (hash32(k) % 20) / 10), pxm * (0.5 + (k & 1) * 0.4), pxm * 0.12, 0, 0, 7);
      ctx.fill();
    });
    ctx.strokeStyle = 'rgba(70,65,55,.2)';
    ctx.lineWidth = Math.max(1, pxm * 0.03);
    ctx.beginPath();
    loop(1, (x) => {
      ctx.moveTo(x, YY(Y.bike));
      ctx.lineTo(x, YY(-3));
    });
    ctx.moveTo(0, YY(0.55));
    ctx.lineTo(W, YY(0.55));
    ctx.stroke();
    ctx.strokeStyle = 'rgba(90,20,10,.22)';
    ctx.beginPath();
    loop(0.5, (x) => {
      ctx.moveTo(x, YY(Y.kerb));
      ctx.lineTo(x, YY(Y.bike));
    });
    ctx.stroke();
    if (rain) {
      ctx.fillStyle = 'rgba(215,232,242,.32)';
      loop(9, (x, k) => {
        ctx.beginPath();
        ctx.ellipse(x, YY(2.4 + (hash32('p', k) % 26) / 10), pxm * (0.9 + (k % 3) * 0.3), pxm * 0.15, 0, 0, 7);
        ctx.fill();
      });
    }
  }

  _stop(c, st, rel, X, YY, at, dir, pxm) {
    // Glass shelter behind the front door
    at(c, X(rel - 4.4), YY(0.95), 1, (g) => {
      g.fillStyle = 'rgba(20,30,40,.2)';
      g.fillRect(-215, -4, 440, 10);
      g.fillStyle = 'rgba(190,226,242,.34)';
      g.fillRect(-190, -232, 380, 200);
      g.fillStyle = 'rgba(255,255,255,.35)';
      g.beginPath();
      g.moveTo(-120, -232);
      g.lineTo(-60, -232);
      g.lineTo(-130, -32);
      g.lineTo(-190, -32);
      g.fill();
      g.fillStyle = '#34424f';
      for (const x of [-196, -4, 186]) g.fillRect(x, -240, 10, 240);
      fillRR(g, -165, -66, 210, 11, 5, '#a8713d');
      g.fillRect(-150, -58, 8, 58);
      g.fillRect(20, -58, 8, 58);
      fillRR(g, -222, -262, 444, 26, 8, '#34424f');
      fillRR(g, -210, -274, 420, 15, 7, '#6bb04f');
    });
    // The H sign every child knows
    const x = X(rel + 6.9);
    at(c, x, YY(0.95), 1, (g) => {
      g.fillStyle = 'rgba(20,30,40,.25)';
      g.fillRect(-26, -4, 52, 9);
      g.fillStyle = '#8c98a3';
      g.fillRect(-5, -300, 10, 300);
      g.scale(dir, 1);
      circle(g, 0, -322, 47, '#0f7a3c');
      circle(g, 0, -322, 40, '#ffd200');
      g.fillStyle = '#0f7a3c';
      g.font = `900 62px ${FONT}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('H', 0, -318);
      fillRR(g, -37, -266, 74, 40, 6, getRoute().color);
      g.fillStyle = '#ffffff';
      g.font = `900 32px ${FONT}`;
      g.fillText(getRoute().num, 0, -244);
      fillRR(g, -30, -170, 60, 74, 5, '#f7f5ee');
    });
    // Name plate, always readable
    c.save();
    c.translate(X(rel - 4.4), YY(0.95) - 3.06 * pxm);
    c.font = `800 ${pxm * 0.42}px ${FONT}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    const w = Math.min(pxm * 7, c.measureText(st.name).width + pxm * 0.5);
    fillRR(c, -w / 2, -pxm * 0.34, w, pxm * 0.68, pxm * 0.14, '#17508c');
    c.fillStyle = '#ffffff';
    c.fillText(st.name, 0, pxm * 0.02, w - pxm * 0.3);
    c.restore();

    const people = getWaiting(st.idx);
    people.forEach((p, i) => {
      const near = Math.abs(rel) < 20 && !state.doorsOpen;
      at(c, X(rel + 1.5 + i * 1.05), YY(0.62 + (i % 2) * 0.16), 1.12, (g) => drawPerson(g, p, {
        time: state.time + i, wave: near && i === 0, jump: state.honkFlash > 0 && Math.abs(rel) < 40 ? Math.abs(Math.sin(state.time * 12 + i)) * 16 : 0
      }), 1);
    });
  }

  _actors(c, X, YY, at, dir, spec) {
    for (const a of state.doorActors) {
      const p = a.progress;
      const phase = p * 24;
      const doorRel = FRONT_M - spec.doors[a.kind === 'board' ? 0 : 1];
      if (a.kind === 'board') {
        // Along the pavement to the door, then up into the bus
        const walk = clamp(p / 0.6, 0, 1);
        const enter = clamp((p - 0.6) / 0.4, 0, 1);
        c.save();
        c.globalAlpha = clamp((1 - enter) * 4, 0, 1);
        at(c, X(lerp(1.8, doorRel, walk)), YY(lerp(0.7, Y.bus + 0.32, enter)), lerp(1.12, 1, enter), (g) =>
          drawPerson(g, a.spec, { view: enter > 0 ? 'back' : 'side', phase, time: state.time, shadow: enter < 0.5 }), enter > 0 ? 1 : dir);
        c.restore();
      } else {
        const leave = clamp(p / 0.4, 0, 1);
        const walk = clamp((p - 0.4) / 0.6, 0, 1);
        c.save();
        c.globalAlpha = Math.min(clamp(p * 9, 0, 1), clamp((1 - p) * 6, 0, 1));
        at(c, X(doorRel - walk * 4.6), YY(lerp(Y.bus + 0.32, 0.5, leave)), lerp(1, 1.14, leave), (g) =>
          drawPerson(g, a.spec, { view: walk > 0 ? 'side' : 'front', phase, time: state.time, wave: walk === 0, shadow: leave > 0.5 }), walk > 0 ? -dir : 1);
        c.restore();
      }
    }
  }

  _crossing(c, X, YY, pxm, s, dir, trip, tripM, part) {
    for (const cr of trip.crossings) {
      const rel = cr.at + CROSSING_GAP_M - tripM;
      const x = X(rel);
      if (x < -6 * pxm || x > this.canvas.width + 6 * pxm) continue;
      const phase = crossingPhase(cr.idx);
      if (part === 'far') {
        c.fillStyle = '#f4f3ec';
        for (let y = Y.road + 0.12; y < Y.farKerb - 0.2; y += 0.56) c.fillRect(x - 1.7 * pxm, YY(y + 0.3), 3.4 * pxm, YY(y) - YY(y + 0.3));
        this._signal(c, x + dir * 2.2 * pxm, YY(Y.farWalk), s * 0.86, phase);
        continue;
      }
      if (cr.idx === state.crossing.idx && phase !== 'green') this._walkers(c, x, YY, s, state.crossing.progress);
      this._signal(c, x - dir * 2.3 * pxm, YY(1.05), s, phase);
    }
  }

  _signal(c, x, y, s, phase) {
    c.save();
    c.translate(x, y);
    c.scale(s, s);
    c.fillStyle = '#4b5763';
    c.fillRect(-6, -250, 12, 250);
    fillRR(c, -34, -410, 68, 178, 16, '#1c252e');
    const on = { red: [1, 0, 0], redyellow: [1, 1, 0], yellow: [0, 1, 0], green: [0, 0, 1] }[phase];
    [['#ff3b2a', '255,59,42'], ['#ffc21f', '255,194,31'], ['#3ddb6a', '61,219,106']].forEach(([col, rgb], i) => {
      circle(c, 0, -378 + i * 56, 22, on[i] ? col : '#39434d');
      if (on[i]) glow(c, 0, -378 + i * 56, 80, rgb, 0.7);
    });
    c.restore();
  }

  _walkers(c, x, YY, s, progress) {
    const group = WALKER_GROUPS[state.crossing.group % WALKER_GROUPS.length];
    const list = group.kind === 'ducks'
      ? [1.25, 0.6, 0.55, 0.6, 0.52].map((size, i) => ({ duck: size * 1.35, lag: i * 0.11 }))
      : group.ids.map((id, i) => ({ p: personById(id), lag: i * 0.12 }));
    const total = 1 + list.at(-1).lag;
    // Draw the ones furthest away first
    list.forEach((w, i) => {
      const t = clamp(progress * total - w.lag, 0, 1);
      const y = lerp(0.75, Y.farWalk + 0.1, t);
      const k = lerp(1.12, 0.9, t);
      const moving = t > 0 && t < 1;
      c.save();
      c.translate(x + (i % 2 ? 40 : -30) * s + (w.duck ? (i - 2) * 26 * s : 0), YY(y));
      c.scale(s * k, s * k);
      if (w.duck) drawDuck(c, w.duck, moving ? state.time * 13 + i : 0);
      else drawPerson(c, w.p, { view: moving ? 'back' : 'front', phase: moving ? state.time * 8 + i : null, time: state.time });
      c.restore();
    });
  }

  /** The driver's break: a quick visit to the loo or a cup of cocoa. */
  _break(c, X, YY, at, dir) {
    const { phase, kind } = { phase: state.turnaround.phase, kind: state.turnaround.breakKind };
    if (phase === 'turn' || phase === 'stopping') return;
    const p = breakProgress();
    const pee = kind === 'pee';
    const spot = 9.4;
    at(c, X(spot + 0.9), YY(1.05), 1.05, (g) => {
      if (pee) {
        fillRR(g, -62, -236, 124, 236, 8, '#1b7fd1');
        fillRR(g, -74, -252, 148, 24, 8, '#0d5b9c');
        const open = (phase === 'out' && p > 0.8) || (phase === 'return' && p < 0.2);
        fillRR(g, -40, -200, 80, 198, 5, open ? '#10202e' : '#eaf4fb');
        g.scale(dir, 1);
        g.fillStyle = open ? '#eaf4fb' : '#0d5b9c';
        g.font = `900 38px ${FONT}`;
        g.textAlign = 'center';
        g.fillText('WC', 0, -120);
        circle(g, 28, -88, 4, '#ffd200');
      } else {
        fillRR(g, -46, -84, 92, 10, 5, '#a8713d');
        g.fillStyle = '#7a4a21';
        g.fillRect(-5, -76, 10, 76);
        g.fillStyle = '#e2452f';
        g.beginPath();
        g.moveTo(-120, -250);
        g.quadraticCurveTo(0, -330, 120, -250);
        g.fill();
        g.fillStyle = '#ffffff';
        g.fillRect(-3, -285, 6, 285);
        if (phase !== 'break') cup(g, 14, -84);
      }
    });
    const doorRel = 4.88;
    const t = phase === 'out' ? p : phase === 'return' ? 1 - p : 1;
    const down = clamp(t / 0.25, 0, 1);
    const walk = clamp((t - 0.25) / 0.75, 0, 1);
    const inside = pee && (phase === 'break' || t > 0.95);
    if (!inside) {
      const standing = phase === 'break';
      at(c, X(lerp(doorRel, pee ? spot + 0.9 : spot, walk)), YY(lerp(Y.bus + 0.3, 0.85, down)), 1.1, (g) => {
        drawPerson(g, DRIVER, { view: standing ? 'front' : walk > 0 && walk < 1 ? 'side' : phase === 'out' ? 'front' : 'back', phase: standing ? null : state.time * 11, time: state.time });
        if (standing) {
          const sip = Math.max(0, Math.sin(state.time * 2.6));
          cup(g, 20 - sip * 12, -90 - sip * 48);
        }
      }, phase === 'return' ? -dir : dir);
    }
    if (phase === 'break') this._bubble(c, X(spot + 0.9), YY(1.05) - (pee ? 3.25 : 3.95) * Math.abs(X(1) - X(0)), pee);
  }

  _bubble(c, x, y, pee) {
    const k = this.canvas.dpr * 1.05;
    c.save();
    const inside = clamp(x, 64 * k, this.canvas.width - 64 * k);
    const tip = (x - inside) / k;
    c.translate(inside, y);
    c.scale(k, k);
    fillRR(c, -58, -34, 116, 46, 20, '#ffffff');
    c.beginPath();
    c.moveTo(tip * 0.8 - 8, 10);
    c.lineTo(tip, 24);
    c.lineTo(tip * 0.8 + 10, 10);
    c.fill();
    c.fillStyle = '#17324d';
    c.font = `900 21px ${FONT}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(pee ? 'Pssst!' : 'Lecker!', 0, -10);
    c.restore();
  }

  _rain(dt, dpr) {
    const { ctx } = this;
    const W = this.canvas.width;
    const H = this.canvas.height;
    ctx.strokeStyle = 'rgba(225,240,250,.55)';
    for (const near of [false, true]) {
      ctx.lineWidth = (near ? 2.2 : 1.2) * dpr;
      ctx.beginPath();
      for (const d of this.drops) {
        if (d.z > 0.6 !== near) continue;
        d.y += dt * (1.1 + d.z * 1.1);
        d.x -= dt * 0.12;
        if (d.y > 1) {
          d.y = -Math.random() * 0.1;
          d.x = Math.random() * 1.15;
        }
        const len = (12 + d.z * 22) * dpr;
        ctx.moveTo(d.x * W, d.y * H);
        ctx.lineTo(d.x * W - len * 0.14, d.y * H + len);
      }
      ctx.stroke();
    }
  }
}

function cup(g, x, y) {
  fillRR(g, x - 9, y - 20, 18, 20, 4, '#ffd200');
  g.strokeStyle = '#ffd200';
  g.lineWidth = 4;
  g.beginPath();
  g.arc(x + 10, y - 10, 6, -1.4, 1.4);
  g.stroke();
  g.strokeStyle = 'rgba(255,255,255,.8)';
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(x - 3, y - 26);
  g.quadraticCurveTo(x - 9, y - 36, x - 2, y - 46);
  g.stroke();
}

/** Only the lights of a vehicle, added on top of the night. */
function lamps(g, v) {
  const half = v.type === 'car' ? 215 : v.type === 'police' ? 255 : v.type === 'ambulance' ? 325 : v.type === 'bus' ? 598 : 410;
  const beam = g.createLinearGradient(half, 0, half + 560, 0);
  beam.addColorStop(0, 'rgba(255,240,190,.5)');
  beam.addColorStop(1, 'rgba(255,240,190,0)');
  g.fillStyle = beam;
  g.beginPath();
  g.moveTo(half, -92);
  g.lineTo(half + 560, -160);
  g.lineTo(half + 560, 30);
  g.lineTo(half, -74);
  g.fill();
  glow(g, half, -84, 60, '255,245,210', 0.9);
  glow(g, -half, -90, 46, '255,50,30', 0.8);
  if (v.isEmergency) glow(g, Math.floor(state.time * 5.5) % 2 ? 60 : 240, -300, 190, '60,140,255', 0.8);
}
