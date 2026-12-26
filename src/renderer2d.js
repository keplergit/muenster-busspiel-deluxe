/** 2D drive. "Gerade" is seen from the pavement, "Echte Strecke" from above like a play carpet (topdown2d.js). */
import { breakActive, currentTrip, getBus, getRoute, state } from './state.js';
import { blinkers, breakProgress, crossingPhase, getWaiting } from './sim.js';
import { cyclists, trafficVehicles } from './traffic.js';
import { CROSSING_GAP_M } from './track.js';
import { dressFor, DRIVER, personById, WALKER_GROUPS } from './people.js';
import { busSpec, FRONT_M } from './busSpec.js';
import { drawBus, drawHeadlights } from './bus2d.js';
import { drawCyclist, drawVehicle } from './traffic2d.js';
import { drawDuck, drawPerson } from './people2d.js';
import { getSprite, HOUSE_KINDS, spriteWidth } from './scenery2d.js';
import { circle, fillRR, fitCanvas, FONT, glow, makeCanvas, snowCap, vGrad } from './draw2d.js';
import { clamp, damp, hash32, lerp, makeRng, smoothstep } from './rng.js';
import { image } from './assets.js';
import { groundTile, TILE_M } from './ground2d.js';
import { paintedSkyline, skylineName } from './storybook2d.js';
import { isPainted, isWinter, LOOK_2D } from './visualStyle.js';
import { TopDown } from './topdown2d.js';

/** Heights above the lower edge of the scene in metres (the nearer, the lower). */
const Y = { front: 0, bike: 1.2, kerb: 1.95, road: 2.1, bus: 2.55, centre: 3.95, far: 4.5, farKerb: 5.5, farWalk: 6.0, grass: 6.6, house: 7.0 };
const TREES = ['tree1', 'tree2', 'tree3'];
const WINTER_THINGS = ['snowman', 'heap', 'sledge', 'bikes', 'snowman', 'bush', 'heap'];
const winter = () => isWinter(state.visualStyle);
const dressed = (p) => dressFor(p, winter());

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
    this.flakes = Array.from({ length: 240 }, () => ({ x: Math.random(), y: Math.random(), z: Math.random(), a: Math.random() * 6.3 }));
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
    if (winter()) this._snowfall(dt, dpr);
    else if (state.rain) this._rain(dt, dpr);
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
    const style = state.visualStyle;
    const look = LOOK_2D[style];
    const sprite = (c, kind, x, y, k = 1, lights = false, variant = 0) => {
      const { canvas, base: below } = getSprite(kind, pxm * k, { variant, lights, style });
      c.drawImage(canvas, Math.round(x - canvas.width / 2), Math.round(y - canvas.height + below));
    };

    // ---------------------------------------------------------- far away
    const horizon = YY(Y.grass);
    ctx.fillStyle = vGrad(ctx, 0, horizon, ...look.sky[night ? (rain ? 'nightRain' : 'night') : rain ? 'rain' : 'day']);
    ctx.fillRect(0, 0, W, horizon + 2);
    const painted = isPainted(style) && Boolean(image(skylineName(style, night)));
    if (painted) paintedSkyline(ctx, W, horizon, pxm * grow, tripM * dir, state);
    this._skyThings(ctx, W, horizon, pxm * grow, tripM * dir, dt, this.top * dpr, painted);
    if (!painted) this._skyline(ctx, W, horizon, pxm * grow, tripM * dir);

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
      const kind = winter() && (h >>> 4) % 3 === 0 ? 'fir' : TREES[h % 3];
      trees.push([kind, X(rel, 0.92), (0.72 + (h % 20) / 100) * (1 + (grow - 1) * 0.6)]);
    }
    // At night everything on the ground is painted on its own layer and darkened, the sky keeps its colours.
    const c = night ? this.layer.getContext('2d') : ctx;
    const H = this.canvas.height;
    const darken = (alpha) => {
      c.save();
      c.globalCompositeOperation = 'source-atop';
      c.fillStyle = look.night.replace(/[\d.]+\)$/, `${alpha})`);
      c.fillRect(0, 0, W, H);
      c.restore();
      ctx.drawImage(this.layer, 0, 0);
      c.clearRect(0, 0, W, H);
    };
    const dark = Number(look.night.match(/([\d.]+)\)$/)[1]);
    if (night) c.clearRect(0, 0, W, H);
    const edge = 11 * pxm * grow;
    const seen = houses.map((h) => ({ ...h, x: X(h.rel, 0.86) })).filter((h) => h.x > -edge && h.x < W + edge);
    const meadow = YY(Y.house + 0.5);
    c.fillStyle = (rain ? look.lawnRain : look.lawn)[0];
    c.fillRect(0, meadow, W, pxm);
    // The painted houses bring their own paving, so the ground lies behind them.
    this._ground(c, W, YY, pxm, deep, X, tripM, dir);
    for (const h of seen) sprite(c, h.kind, h.x, YY(Y.house), hs, false, h.variant);
    if (night) {
      darken(dark);
      ctx.globalAlpha = 0.94;
      for (const h of seen) sprite(ctx, h.kind, h.x, YY(Y.house), hs, true, h.variant);
      ctx.globalAlpha = 1;
    }
    for (const [kind, x, k] of trees) if (x > -edge && x < W + edge) sprite(c, kind, x, YY(Y.grass + 0.1), k);
    const lamps28 = [];
    for (let k = Math.floor((tripM - spanM) / 28); k <= (tripM + spanM) / 28; k++) {
      const x = X(k * 28 + 9 - tripM);
      if (x > -4 * pxm && x < W + 4 * pxm) lamps28.push(x);
      const h = hash32('bush', k);
      if (winter()) sprite(c, WINTER_THINGS[h % WINTER_THINGS.length], X(k * 28 + 20 - tripM), YY(Y.farWalk + 0.45), 0.95);
      else if (h % 3) sprite(c, h % 3 === 1 ? 'bush' : 'bikes', X(k * 28 + 20 - tripM), YY(Y.farWalk + 0.45), 0.9);
    }
    for (const x of lamps28) sprite(c, 'lamp', x, YY(Y.farWalk + 0.35), 0.95);

    if (night) {
      darken(dark);
      for (const [kind, x, k] of trees) if (kind === 'fir' && x > -edge && x < W + edge) sprite(ctx, kind, x, YY(Y.grass + 0.1), k, true);
      for (const lx of lamps28) {
        const x = lx + 0.8 * pxm;
        sprite(ctx, 'lamp', lx, YY(Y.farWalk + 0.35), 0.95, true);
        glow(ctx, x, YY(Y.farWalk + 0.35) - 5.85 * pxm, pxm * 1.6, look.lamp, 0.85);
        ctx.save();
        ctx.translate(x, YY(Y.far));
        ctx.scale(1, 0.24 * deep);
        glow(ctx, 0, 0, pxm * 6.5, look.lamp, 0.5);
        ctx.restore();
      }
    }

    // ---------------------------------------------------------- near objects
    // The far cycle path, then the oncoming lane. Behind the bus only the heads would show, as if they were riding
    // on its roof: there the cyclists fade out.
    for (const cy of cyclists) {
      if (cy.dir > 0) continue;
      const beside = Math.max(cy.rel - FRONT_M, FRONT_M - spec.len - cy.rel);
      c.globalAlpha = smoothstep(0.6, 2.6, beside);
      if (c.globalAlpha > 0) at(c, X(cy.rel), YY(Y.farKerb + 0.2), 0.92, (g) => drawCyclist(g, cy, state.time), -dir);
    }
    c.globalAlpha = 1;
    this._crossing(c, X, YY, pxm, s, dir, trip, tripM, 'far');
    for (const v of trafficVehicles) {
      const x = X(v.rel);
      if (x < -9 * pxm || x > W + 9 * pxm) continue;
      const y = Y.far + (v.lat - 2.75) * 0.55;
      at(c, x, YY(y), 0.94, (g) => drawVehicle(g, v, { mirrored: dir > 0, time: state.time, night: false, snow: winter() }), -dir);
    }

    // The bus itself
    const bus = getBus();
    const pitch = clamp(-state.accelMs2 * 0.0035, -0.012, 0.014);
    const bounce = state.speedMs > 0.5 ? Math.sin(state.odoM * 1.9) * 0.7 : bus.isElectric ? 0 : Math.sin(state.time * 34) * 0.35;
    const busOpts = {
      type: state.busType, livery: state.livery, tyre: state.tyre, rim: state.rim, line: getRoute(), facing: dir, time: state.time,
      dest: trip.dest,
      doorAnim: state.doorAnim, kneel: state.kneel, pitch, bounce, aboard: state.aboard,
      light: state.light || night, night, braking: state.brake || state.speedMs === 0,
      blink: blinkers(), rain: state.rain, snow: winter(), wiper: state.wiperAngle, honk: state.honkFlash,
      style, wheel: state.odoM / 0.5, noDriver: ['out', 'break', 'return'].includes(state.turnaround.phase)
    };
    at(c, frontX, YY(Y.bus), 1, (g) => drawBus(g, busOpts));
    if (rain && style === 'realistic') this._mirror(c, frontX, dir, spec.len * pxm, YY(Y.bus) + 0.08 * pxm, YY(Y.road) - YY(Y.bus), pxm);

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
      darken(dark * 0.62);
      ctx.globalCompositeOperation = 'lighter';
      for (const v of trafficVehicles) {
        const x = X(v.rel);
        if (x > -9 * pxm && x < W + 9 * pxm) at(ctx, x, YY(Y.far), 0.94, (g) => lamps(g, v), -dir);
      }
      ctx.globalCompositeOperation = 'source-over';
    }
    if (state.light || night) at(ctx, frontX, YY(Y.bus), 1, (g) => drawHeadlights(g, night));
  }

  /** Wet asphalt: the lower part of the bus appears once more, upside down and faint. */
  _mirror(c, frontX, dir, len, y, depth, pxm) {
    const x = Math.max(0, Math.round(dir > 0 ? frontX - len : frontX));
    const w = Math.min(this.canvas.width - x, Math.round(len));
    const h = Math.round(1.25 * pxm);
    if (w < 2 || depth < 2) return;
    c.save();
    c.beginPath();
    c.rect(x, y, w, depth);
    c.clip();
    c.globalAlpha = 0.3;
    c.translate(0, y);
    c.scale(1, -depth / h);
    c.drawImage(c.canvas, x, Math.round(y - h), w, h, x, -h, w, h);
    c.restore();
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
  _skyThings(ctx, W, horizon, pxm, travelled, dt, top, painted) {
    const { night, rain } = state;
    const sky = (p) => (top > horizon * 0.3 ? horizon * p : top + (horizon - top) * p * 0.8);
    const real = state.visualStyle === 'realistic';
    if (night && !rain) {
      ctx.fillStyle = '#ffffff';
      for (let i = 0; i < (painted ? 24 : 70); i++) {
        const h = hash32('star', i);
        ctx.globalAlpha = 0.35 + 0.55 * Math.abs(Math.sin(state.time * 0.8 + i));
        ctx.fillRect((h % 1000) / 1000 * W, ((h >>> 10) % 1000) / 1000 * horizon * (painted ? 0.35 : 0.7), 2.2, 2.2);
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
    if (painted && !rain) return; // the painting has its own clouds
    this.cloudDrift = (this.cloudDrift || 0) + dt * 0.35;
    const gap = 13 * pxm;
    const off = (((this.cloudDrift + travelled * 0.05) * pxm) % (gap * 5) + gap * 5) % (gap * 5);
    for (let i = -1; i < W / gap + 6; i++) {
      const k = ((i % 5) + 5) % 5;
      const x = i * gap - off + gap * 0.6;
      if (x < -gap || x > W + gap) continue;
      const y = sky([0.3, 0.14, 0.42, 0.2, 0.36][k]);
      const r = pxm * [1.1, 1.5, 0.85, 1.25, 1][k];
      if (real) {
        const cloud = softCloud(k, r);
        ctx.globalAlpha = night ? 0.16 : rain ? 0.55 : 0.95;
        ctx.drawImage(cloud, x - cloud.width / 2, y - cloud.height * 0.6);
        ctx.globalAlpha = 1;
        continue;
      }
      ctx.fillStyle = night ? 'rgba(120,135,185,.28)' : rain ? 'rgba(110,125,140,.55)' : 'rgba(255,255,255,.92)';
      ctx.beginPath();
      for (const [dx, dy, q] of [[-1.5, 0.1, 0.62], [-0.75, -0.3, 0.86], [0.2, -0.5, 1], [1.05, -0.2, 0.8], [1.75, 0.12, 0.55]]) {
        ctx.moveTo(x + dx * r + q * r, y + dy * r);
        ctx.arc(x + dx * r, y + dy * r, q * r, 0, 7);
      }
      ctx.fill();
    }
  }

  /** Münster's towers on the horizon: Lamberti, the cathedral, Überwasser. In front of them woods in the haze. */
  _skyline(ctx, W, horizon, pxm, travelled) {
    const { towers, woods } = skylineTiles(state.visualStyle, state.night, state.rain, pxm);
    for (const [img, depth] of [[towers, 0.07], [woods, 0.22]]) {
      const w = img.width;
      const off = Math.round((((travelled * depth * pxm) % w) + w) % w);
      for (let x = -off; x < W; x += w) ctx.drawImage(img, x, Math.round(horizon - img.height + 2));
    }
  }

  _ground(ctx, W, YY, pxm, deep, X, tripM, dir) {
    const { rain, visualStyle: style } = state;
    const { canvas, top, bottom } = groundTile({ style, rain, pxm, deep, Y, ready: Boolean(image('tex-grass-n')) });
    const y = Math.round(YY(top));
    ctx.fillStyle = bottom;
    ctx.fillRect(0, y + canvas.height - 1, W, this.canvas.height - y);
    const span = W / pxm;
    for (let k = Math.floor((tripM - span) / TILE_M); k <= (tripM + span) / TILE_M; k++) {
      const x = Math.round(X(k * TILE_M - tripM)) - (dir > 0 ? 0 : canvas.width);
      if (x < W && x + canvas.width > 0) ctx.drawImage(canvas, x, y, canvas.width + 1, canvas.height);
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
      if (winter()) {
        snowCap(g, -224, 224, -272, 26);
        // Icicles
        g.fillStyle = 'rgba(214,234,250,.92)';
        for (let i = 0; i < 17; i++) {
          const x = -206 + i * 26;
          g.beginPath();
          g.moveTo(x - 4.5, -238);
          g.lineTo(x + 4.5, -238);
          g.lineTo(x, -238 + 12 + ((i * 37) % 19));
          g.fill();
        }
      }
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
      if (winter()) snowCap(g, -30, 30, -366, 13);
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
      at(c, X(rel + 1.5 + i * 1.05), YY(0.62 + (i % 2) * 0.16), 1.12, (g) => drawPerson(g, dressed(p), {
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
          drawPerson(g, dressed(a.spec), { view: enter > 0 ? 'back' : 'side', phase, time: state.time, shadow: enter < 0.5 }), enter > 0 ? 1 : dir);
        c.restore();
      } else {
        const leave = clamp(p / 0.4, 0, 1);
        const walk = clamp((p - 0.4) / 0.6, 0, 1);
        c.save();
        c.globalAlpha = Math.min(clamp(p * 9, 0, 1), clamp((1 - p) * 6, 0, 1));
        at(c, X(doorRel - walk * 4.6), YY(lerp(Y.bus + 0.32, 0.5, leave)), lerp(1, 1.14, leave), (g) =>
          drawPerson(g, dressed(a.spec), { view: walk > 0 ? 'side' : 'front', phase, time: state.time, wave: walk === 0, shadow: leave > 0.5 }), walk > 0 ? -dir : 1);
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
        if (winter()) { // swept clean, so that the stripes can be seen
          c.fillStyle = '#7f858f';
          c.fillRect(x - 2.1 * pxm, YY(Y.farKerb - 0.14), 4.2 * pxm, YY(Y.road) - YY(Y.farKerb - 0.14));
          c.fillStyle = '#ffffff';
        }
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
    if (winter()) snowCap(c, -36, 36, -409, 15);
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
      else drawPerson(c, dressed(w.p), { view: moving ? 'back' : 'front', phase: moving ? state.time * 8 + i : null, time: state.time });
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
        drawPerson(g, dressed(DRIVER), { view: standing ? 'front' : walk > 0 && walk < 1 ? 'side' : phase === 'out' ? 'front' : 'back', phase: standing ? null : state.time * 11, time: state.time });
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

  /** A few flakes are always on their way, with the button it snows in earnest. */
  _snowfall(dt, dpr) {
    const { ctx } = this;
    const W = this.canvas.width;
    const H = this.canvas.height;
    const many = state.rain ? this.flakes.length : 46;
    const drift = state.speedMs * 0.012 * (state.reversed ? -1 : 1);
    for (const outline of state.night ? [false] : [true, false]) { // by day a blue rim keeps them visible in front of the snow
      ctx.fillStyle = outline ? 'rgba(112,142,190,.5)' : state.night ? 'rgba(226,234,255,.9)' : '#ffffff';
      ctx.beginPath();
      for (let i = 0; i < many; i++) {
        const f = this.flakes[i];
        if (outline || state.night) {
          f.a += dt * (0.7 + f.z);
          f.y += dt * (0.05 + f.z * 0.1) * (state.rain ? 1.5 : 1);
          f.x -= dt * (drift * (0.4 + f.z) + Math.sin(f.a) * 0.018);
          if (f.y > 1.03) f.y = -0.03;
          f.x = ((f.x % 1) + 1) % 1;
        }
        const r = (1.3 + f.z * f.z * 3.6) * dpr;
        const [x, y] = [f.x * W, f.y * H];
        ctx.moveTo(x + r, y);
        ctx.arc(x, y, outline ? r + 0.9 * dpr : r, 0, 7);
      }
      ctx.fill();
    }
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

const clouds = new Map();
/** A soft, shaded cloud for the realistic sky. */
function softCloud(kind, r) {
  const key = `${kind}_${Math.round(r)}`;
  if (clouds.has(key)) return clouds.get(key);
  if (clouds.size > 20) clouds.clear();
  const c = makeCanvas(r * 6, r * 3);
  const g = c.getContext('2d');
  const rnd = makeRng(kind * 31 + 7);
  for (const [from, rgb, alpha] of [[0.12, '150,165,185', 0.3], [0, '255,255,255', 0.42]]) {
    for (let i = 0; i < 46; i++) {
      const u = rnd() * 2 - 1;
      const q = r * (0.35 + rnd() * 0.6) * (1 - Math.abs(u) * 0.55);
      const x = r * 3 + u * r * 2.1;
      const y = r * (1.9 + from) - rnd() * r * 1.15 * (1 - u * u);
      const f = g.createRadialGradient(x, y, 0, x, y, q);
      f.addColorStop(0, `rgba(${rgb},${alpha})`);
      f.addColorStop(1, `rgba(${rgb},0)`);
      g.fillStyle = f;
      g.fillRect(x - q, y - q, q * 2, q * 2);
    }
  }
  clouds.set(key, c);
  return c;
}

let skyline = null;
/** Two endless strips: the towers of the city (46 m) and the woods in front of it (42 m), painted once per mood. */
function skylineTiles(style, night, rain, pxm) {
  const key = [style, night, rain, pxm.toFixed(1)].join('_');
  if (skyline?.key === key) return skyline;
  const real = style === 'realistic';
  const white = isWinter(style); // only seen until the painting is there
  const [far, mid, light] = white
    ? (night ? ['#3b4a72', '#51658c', '#7387ab'] : ['#b9cbdb', '#c3d1de', '#f4f8fc'])
    : night
    ? (real ? ['#22304f', '#131d33', '#1b2741'] : ['#3b4a72', '#2c3c5e', '#3a4b70'])
    : rain
      ? (real ? ['#a3aeb6', '#71806f', '#84937f'] : ['#a9b7c0', '#8fa58f', '#a2b69f'])
      : (real ? ['#a9c4d6', '#6f9270', '#8aab83'] : ['#a5cbe0', '#8cc08a', '#a6d09c']);
  const towers = makeCanvas(46 * pxm, 10 * pxm);
  const t = towers.getContext('2d');
  t.fillStyle = far;
  const P = (list) => {
    t.beginPath();
    list.forEach(([a, b], i) => t[i ? 'lineTo' : 'moveTo'](a * pxm, towers.height - b * pxm));
    t.fill();
  };
  P([[4, 0], [4, 5.6], [4.6, 6], [5.1, 9.6], [5.6, 6], [6.2, 5.6], [6.2, 3], [11, 3], [11, 0]]);
  P([[17, 0], [17, 5.2], [18, 6.4], [19, 5.2], [19, 3], [21, 3], [21, 5.2], [22, 6.4], [23, 5.2], [23, 2.8], [28, 2.8], [28, 0]]);
  P([[35, 0], [35, 6.2], [37.4, 6.2], [37.4, 2.6], [41.5, 2.6], [41.5, 0]]);
  if (real) {
    // The haze is thickest at the foot of the towers
    t.globalCompositeOperation = 'destination-out';
    t.fillStyle = vGrad(t, 0, towers.height, 'rgba(0,0,0,.05)', 'rgba(0,0,0,.55)');
    t.fillRect(0, 0, towers.width, towers.height);
  }
  const woods = makeCanvas(42 * pxm, 3.6 * pxm);
  const g = woods.getContext('2d');
  const rnd = makeRng(23);
  const ball = (x, y, r, colour) => {
    for (const q of [x, x - woods.width, x + woods.width]) circle(g, q, y, r, colour);
  };
  for (const [dx, r] of [[1, 2.4], [4.5, 3], [8, 2.2], [11, 2.8], [14.5, 2.5], [18, 3.1], [22, 2.5], [25.5, 2.9], [29, 2.3], [32, 3], [36, 2.6], [39.5, 2.9]]) {
    ball(dx * pxm, woods.height, r * pxm, mid);
    for (let i = 0; i < 150; i++) {
      const a = Math.PI + rnd() * Math.PI;
      const d = Math.sqrt(rnd()) * r * 1.03;
      const sunny = -Math.sin(a) * d / r + rnd() * 0.7 > 1.05;
      ball((dx + Math.cos(a) * d) * pxm, woods.height + Math.sin(a) * d * pxm, (0.09 + rnd() * 0.16) * pxm, sunny ? light : mid);
    }
  }
  // Roofs of the next street between the trees
  const [wall, roof] = white ? (night ? ['#1d2538', '#8293b3'] : ['#b8a79b', '#f2f6fb']) : night ? ['#1d2538', '#161c2c'] : rain ? ['#8b8480', '#6d625e'] : ['#b29a8a', '#94685a'];
  for (const [dx, w, h] of [[2.8, 4.2, 1.5], [12.4, 3.6, 1.7], [20.3, 4.4, 1.4], [30.4, 3.8, 1.6]]) {
    const x0 = dx * pxm;
    const y0 = woods.height;
    g.fillStyle = wall;
    g.fillRect(x0, y0 - h * pxm, w * pxm, h * pxm);
    g.fillStyle = roof;
    g.beginPath();
    g.moveTo(x0 - 0.2 * pxm, y0 - h * pxm);
    g.lineTo(x0 + 0.7 * pxm, y0 - (h + 1.25) * pxm);
    g.lineTo(x0 + (w - 0.7) * pxm, y0 - (h + 1.25) * pxm);
    g.lineTo(x0 + (w + 0.2) * pxm, y0 - h * pxm);
    g.fill();
    for (let i = 0; i < 4; i++) {
      g.fillStyle = night ? (i % 2 ? '#e3b768' : '#0d1322') : '#5f6d78';
      g.fillRect(x0 + (0.4 + (i * (w - 0.5)) / 4) * pxm, y0 - (h - 0.35) * pxm, 0.42 * pxm, 0.6 * pxm);
    }
  }
  if (real && !night) {
    g.globalCompositeOperation = 'source-atop'; // haze
    g.fillStyle = rain ? 'rgba(170,180,186,.42)' : 'rgba(196,216,226,.34)';
    g.fillRect(0, 0, woods.width, woods.height);
  }
  skyline = { key, towers, woods };
  return skyline;
}
