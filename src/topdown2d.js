/** "Echte Strecke" in 2D: the map from above, like driving a toy bus over a play carpet. 1 unit = 1 metre. */
import { currentTrip, getBus, getRoute, state } from './state.js';
import { blinkers, crossingPhase, getWaiting } from './sim.js';
import { cyclists, trafficVehicles, VEHICLE_LENGTH } from './traffic.js';
import { getCrossings, ROAD, sampleTrack, tripToS } from './track.js';
import { busSpec, FRONT_M } from './busSpec.js';
import { liveryById } from './liveries.js';
import { personById, WALKER_GROUPS } from './people.js';
import { circle, fillRR, FONT, glow, makeCanvas, poly, shade } from './draw2d.js';
import { image, pattern } from './assets.js';
import { getSprite, painting, spriteWidth } from './scenery2d.js';
import { isPainted, isWinter, LOOK_2D } from './visualStyle.js';
import { clamp, damp, hash32, lerp, makeRng } from './rng.js';

const LANDMARK_LABEL = {
  church: 'Kirche', hbf: 'Hauptbahnhof', idenbrock: 'Einkaufen', school: 'Schule', charger: 'Bus-Depot', bakery: 'Bäcker', station: 'Bahnhof', park: 'Spielplatz'
};
const PAINTED = { church: 'church', hbf: 'hbf', idenbrock: 'idenbrock', school: 'school', bakery: 'bakery', park: 'park' };
const treeCache = new Map();
let style = 'storybook';
const real = () => style === 'realistic';
const winter = () => isWinter(style);

/** One round tree crown from above, painted once. */
function treeSprite(kind, scale) {
  const key = `${style}_${kind}_${scale.toFixed(1)}`;
  if (!treeCache.has(key)) {
    const c = makeCanvas(7 * scale, 7 * scale);
    const g = c.getContext('2d');
    g.scale(scale, scale);
    g.translate(3.5, 3.5);
    const rnd = makeRng(kind * 97 + 5);
    const greens = winter() ? [['#93a9bb', '#cfdce8', '#fbfdff'], ['#89a2b6', '#c5d5e4', '#f7faff'], ['#9aaebd', '#d6e1eb', '#ffffff']][kind % 3] : [['#2f7a35', '#4c9e42', '#76bd55'], ['#3c7d2c', '#62a63c', '#96cc58'], ['#2a6f45', '#3f9058', '#69b477']][kind % 3];
    glow(g, 0.45, 0.55, 3.1, '15,30,20', real() ? 0.85 : 0.62);
    if (real()) {
      // Many small leaves, lit from the upper left
      for (let i = 0; i < 260; i++) {
        const a = rnd() * 6.3;
        const d = Math.sqrt(rnd()) * 2.5 * (0.88 + 0.12 * Math.sin(a * 5 + kind));
        const [x, y] = [Math.cos(a) * d, Math.sin(a) * d];
        const light = (i / 260) * 1.3 - (x + y) * 0.22 + rnd() * 0.4;
        circle(g, x, y, 0.2 + rnd() * 0.24, shade(greens[light > 1.1 ? 1 : 0], light > 1.1 ? -0.04 : light > 0.5 ? -0.12 : -0.38));
      }
      treeCache.set(key, c);
      return c;
    }
    circle(g, 0, 0, 2.86, LOOK_2D[style].ink);
    circle(g, 0, 0, 2.74, greens[0]);
    greens.forEach((col, layer) => {
      for (let i = 0; i < 15; i++) {
        const a = rnd() * 6.3;
        const d = Math.sqrt(rnd()) * (1.9 - layer * 0.45);
        circle(g, Math.cos(a) * d - layer * 0.25, Math.sin(a) * d - layer * 0.28, 0.95 - layer * 0.22, col);
      }
    });
    treeCache.set(key, c);
  }
  return treeCache.get(key);
}

/**
 * Trees and houses beside the road, calculated once per line. Every place is compared with the whole road, which
 * takes a while: so the work starts where the bus is and continues for a few milliseconds per picture.
 */
function decorate(track, from) {
  const d = (track.decor2d ??= { trees: [], houses: [], work: null });
  if (d.done) return d;
  const first = !d.work;
  d.work ??= place(track, d, from);
  const until = performance.now() + (first ? 14 : 3);
  while (performance.now() < until) {
    if (d.work.next().done) {
      d.done = true;
      break;
    }
  }
  return d;
}

function* place(track, { trees, houses }, from) {
  const clear = (x, z, min) => track.samples.every((s) => (s.x - x) ** 2 + (s.z - z) ** 2 > min * min);
  const nearStop = (d) => track.stops.some((st) => Math.abs(st.dist - d) < 15);
  for (const st of track.stops) {
    const p = sampleTrack(track, st.dist);
    st.lm = { x: p.x + p.rx * 22, z: p.z + p.rz * 22, a: Math.atan2(p.tz, p.tx) };
  }
  const tree = (d) => {
    const p = sampleTrack(track, d);
    for (const side of [-1, 1]) {
      const h = hash32(track.routeId, d, side);
      const off = side * (12.4 + (h % 14) / 10);
      const x = p.x + p.rx * off;
      const z = p.z + p.rz * off;
      if (h % 4 !== 0 && !nearStop(d) && clear(x, z, 11.8)) trees.push({ x, z, kind: h % 3, r: 0.85 + (h % 30) / 100 });
      const off2 = side * (32 + (h % 60) / 5);
      const x2 = p.x + p.rx * off2;
      const z2 = p.z + p.rz * off2;
      if (h % 3 === 0 && clear(x2, z2, 28)) trees.push({ x: x2, z: z2, kind: (h >>> 3) % 3, r: 1 + (h % 40) / 100 });
    }
  };
  const house = (d) => {
    const p = sampleTrack(track, d);
    for (const side of [-1, 1]) {
      const x = p.x + p.rx * side * 21;
      const z = p.z + p.rz * side * 21;
      const h = hash32('house', track.routeId, d, side);
      if (h % 8 === 0 || (side > 0 && track.stops.some((st) => Math.abs(st.dist - d) < 17)) || !clear(x, z, 18.5)) continue;
      if (houses.some((o) => (o.x - x) ** 2 + (o.z - z) ** 2 < 170)) continue;
      houses.push({ x, z, a: Math.atan2(p.tz, p.tx), h, side });
    }
  };
  // Outwards from the bus in both directions
  const begin = track.samples[0].dist; // open roads go on behind the last stops
  const length = track.closed ? track.totalLength : track.samples.at(-1).dist - begin;
  const nh = Math.floor((length - 8) / 15) + 1;
  const nt = Math.floor(length / 7) + 1;
  const h0 = Math.round((from - begin - 8) / 15);
  const t0 = Math.round((from - begin) / 7);
  const wrap = (i, n) => ((i % n) + n) % n;
  for (let k = 0; k <= Math.max(nh, nt) / 2 + 1; k++) {
    for (const i of k ? [k, -k] : [0]) {
      if (Math.abs(i) <= nh / 2 && !(i === -nh / 2)) house(begin + 8 + wrap(h0 + i, nh) * 15);
      if (Math.abs(i) <= nt / 2 && !(i === -nt / 2)) tree(begin + wrap(t0 + i, nt) * 7);
    }
    houses.sort((p, q) => p.z - q.z); // the painted fronts overlap towards the bottom of the screen
    yield;
  }
}

export class TopDown {
  constructor() {
    this.cam = null;
    this.fronts = []; // lit windows of the painted houses, drawn on top of the night
  }

  snap() {
    this.cam = null;
  }

  render(ctx, W, H, dpr, inset, top, dt) {
    const trip = currentTrip();
    const { track, reversed } = trip;
    const { night, rain } = state;
    style = state.visualStyle;
    const look = LOOK_2D[style];
    // Tablets look down from high above, small screens come closer so that the bus stays big enough.
    const viewH = H - inset * dpr;
    const free = viewH - top * dpr;
    const small = 1 - clamp((Math.min(W, free) / dpr - 260) / 360, 0, 1);
    const scale = clamp(Math.min(W / lerp(66, 32, small), free / lerp(34, 23, small)), 6.5 * dpr, 24 * dpr);
    const pose = (tripM) => sampleTrack(track, tripToS(track, tripM, reversed), reversed);
    const here = pose(state.tripM);
    const ahead = pose(state.tripM + lerp(12, busSpec(state.busType).len > 12 ? 1 : 4, small)); // the bus itself must stay in the picture
    this.cam ??= { x: ahead.x, z: ahead.z };
    this.cam.x += (ahead.x - this.cam.x) * damp(3.5, dt);
    this.cam.z += (ahead.z - this.cam.z) * damp(3.5, dt);

    const { cam } = this;
    const reach = Math.hypot(W, viewH) / scale / 2 + 12;
    const visible = (x, z, extra = 0) => Math.abs(x - cam.x) < reach + extra && Math.abs(z - cam.z) < reach + extra;

    ctx.save();
    ctx.fillStyle = (rain ? look.lawnRain : look.lawn)[0];
    ctx.fillRect(0, 0, W, H);
    ctx.translate(W / 2, top * dpr + free / 2 + 4 * dpr);
    ctx.scale(scale, scale);
    ctx.translate(-cam.x, -cam.z);

    // Mown stripes give the lawn some life and make movement visible
    const grass = real() && pattern(ctx, 'tex-grass-n', 11, scale);
    if (grass) {
      ctx.globalCompositeOperation = 'multiply';
      ctx.fillStyle = grass;
      ctx.fillRect(cam.x - reach, cam.z - reach, reach * 2, reach * 2);
      ctx.globalCompositeOperation = 'source-over';
    } else {
      ctx.fillStyle = 'rgba(255,255,255,.055)';
      for (let k = Math.floor((cam.x - reach) / 8); k <= (cam.x + reach) / 8; k++) if (k % 2) ctx.fillRect(k * 8, cam.z - reach, 8, reach * 2);
    }
    if (winter()) this._drifts(ctx, cam, reach);
    else if (!real()) this._flowers(ctx, cam, reach);

    this._road(ctx, track, cam, reach);
    const { trees, houses } = decorate(track, tripToS(track, state.tripM, reversed));
    for (const h of houses) if (visible(h.x, h.z)) this._house(ctx, h, scale);

    // Zebra crossings
    getCrossings(track).forEach((s) => {
      const p = sampleTrack(track, s);
      if (!visible(p.x, p.z)) return;
      this._at(ctx, p.x, p.z, Math.atan2(p.tz, p.tx), () => {
        if (winter()) { // swept clean
          ctx.fillStyle = '#7f858f';
          ctx.fillRect(-2.3, -ROAD.half, 4.6, ROAD.half * 2);
        }
        ctx.fillStyle = '#f4f3ec';
        for (let y = -4.8; y <= 4.8; y += 1.2) ctx.fillRect(-1.7, y - 0.3, 3.4, 0.6);
      });
    });

    for (const st of trip.stops) {
      if (st.isTerminus && track.closed) continue; // same place as the first stop
      const phys = track.stops[st.physIdx];
      if (visible(phys.lm.x, phys.lm.z, 18)) this._landmark(ctx, phys, scale);
    }
    for (const st of trip.stops) {
      const p = pose(st.at);
      if (visible(p.x, p.z, 10)) this._stop(ctx, p, st);
    }

    // Cyclists, traffic, bus
    for (const c of cyclists) {
      const p = pose(state.tripM + c.rel);
      const lat = c.dir * 6.55;
      if (visible(p.x, p.z)) this._at(ctx, p.x + p.rx * lat, p.z + p.rz * lat, Math.atan2(p.tz * c.dir, p.tx * c.dir), () => cyclist(ctx, c));
    }
    for (const v of trafficVehicles) {
      const p = pose(state.tripM + v.rel);
      if (visible(p.x, p.z)) this._at(ctx, p.x - p.rx * v.lat, p.z - p.rz * v.lat, Math.atan2(-p.tz, -p.tx), () => vehicle(ctx, v));
    }
    this._crossing(ctx, trip, pose);
    this._bus(ctx, here, pose);
    this._actors(ctx, here);

    for (const [i, t] of trees.entries()) {
      if (!visible(t.x, t.z)) continue;
      if (winter() && i % 7 === 3) { // a snowman, upright like the painted houses
        const { canvas, base } = getSprite('snowman', Math.round(scale * 1.3), { style });
        const [w, h] = [canvas.width / scale, canvas.height / scale];
        ctx.fillStyle = 'rgba(70,96,150,.25)';
        ctx.beginPath();
        ctx.ellipse(t.x + 0.3, t.z + 1.2, 1.1, 0.45, 0, 0, 7);
        ctx.fill();
        ctx.drawImage(canvas, t.x - w / 2, t.z + 1.3 - h + base / scale, w, h);
        continue;
      }
      const img = treeSprite(t.kind, Math.round(scale));
      const size = 7 * t.r;
      ctx.drawImage(img, t.x - size / 2, t.z - size / 2, size, size);
    }

    if (night) {
      this._night(ctx, trip, pose, here, reach, cam);
      for (const f of this.fronts) f();
    }
    this.fronts.length = 0;
    for (const st of trip.stops) {
      const p = pose(st.at);
      if (visible(p.x, p.z, 10)) this._name(ctx, p, st);
    }
    ctx.restore();
  }

  _at(ctx, x, z, angle, fn) {
    ctx.save();
    ctx.translate(x, z);
    ctx.rotate(angle);
    fn();
    ctx.restore();
  }

  _road(ctx, track, cam, reach) {
    const { samples } = track;
    const n = track.closed ? samples.length : samples.length - 1; // pieces between two samples
    const near = samples.map((s) => Math.abs(s.x - cam.x) < reach + 8 && Math.abs(s.z - cam.z) < reach + 8);
    const path = new Path2D();
    // Begin outside the picture, otherwise there is a gap where the ring closes
    const first = track.closed ? Math.max(0, near.indexOf(false)) : 0;
    let drawing = false;
    for (let k = 0; k < n; k++) {
      const i = (first + k) % n;
      const j = (i + 1) % samples.length;
      if (!near[i] && !near[j]) {
        drawing = false;
        continue;
      }
      if (!drawing) path.moveTo(samples[i].x, samples[i].z);
      drawing = true;
      path.lineTo(samples[j].x, samples[j].z);
    }
    if (track.closed && !near.includes(false)) path.closePath();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'butt';
    const line = (w, color) => {
      ctx.lineWidth = w;
      ctx.strokeStyle = color;
      ctx.stroke(path);
    };
    const look = LOOK_2D[style];
    const asphalt = (state.rain ? look.roadRain : look.road)[0];
    const ink = real() ? 0 : 0.2; // pen line along every edge
    line(ROAD.walk * 2 + 0.4, real() ? 'rgba(20,35,15,.4)' : look.ink);
    line(ROAD.walk * 2, look.walk);
    // Joints of the slabs run across the path
    ctx.setLineDash([0.07, 1.2]);
    line(ROAD.walk * 2, look.walkJoint);
    ctx.setLineDash([]);
    if (ink) line(ROAD.bike * 2 + ink, look.ink);
    line(ROAD.bike * 2, look.bike[0]);
    if (ink) line(ROAD.curb * 2 + ink, look.ink);
    line(ROAD.curb * 2, look.curb[0]);
    line(ROAD.half * 2, asphalt);
    if (real()) {
      // Worn wheel tracks, lighter middle of each lane
      line(ROAD.half * 2 - 0.5, 'rgba(0,0,0,.13)');
      line(ROAD.half * 2 - 1.9, asphalt);
      line(ROAD.half * 1.0, 'rgba(0,0,0,.13)');
      line(ROAD.half * 1.0 - 1.4, asphalt);
    }
    if (winter()) {
      // Snow between the tracks of the wheels
      for (const [w, colour] of [[ROAD.half * 2, '#f1f5fa'], [8.7, asphalt], [6.5, '#f1f5fa'], [4.5, asphalt], [2.3, '#e9eff7']]) line(w, colour);
    }
    ctx.setLineDash([3, 3]);
    line(winter() ? 0.3 : 0.22, winter() ? '#8f9db3' : look.line);
    ctx.setLineDash([]);
  }

  /** Soft hollows in the snow, and the tracks of a hare here and there. */
  _drifts(ctx, cam, reach) {
    const step = 9;
    for (let i = Math.floor((cam.x - reach) / step); i <= (cam.x + reach) / step; i++) {
      for (let j = Math.floor((cam.z - reach) / step); j <= (cam.z + reach) / step; j++) {
        const h = (Math.imul(i, 73856093) ^ Math.imul(j, 19349663)) >>> 0;
        const x = (i + ((h >>> 3) % 100) / 100) * step;
        const z = (j + ((h >>> 11) % 100) / 100) * step;
        ctx.fillStyle = h % 2 ? 'rgba(150,178,216,.17)' : 'rgba(255,255,255,.7)';
        ctx.beginPath();
        ctx.ellipse(x, z, 3.6, 1.7, (h % 6) / 2, 0, 7);
        ctx.fill();
        if (h % 5) continue;
        const a = (h % 63) / 10;
        for (let q = 0; q < 6; q++) {
          for (const [dx, dy] of [[0.24, 0.12], [0.24, -0.12], [0, 0.05], [-0.2, -0.05]]) {
            const [u, v] = [q * 0.95 + dx, dy];
            circle(ctx, x + Math.cos(a) * u - Math.sin(a) * v, z + Math.sin(a) * u + Math.cos(a) * v, 0.08, 'rgba(112,138,182,.6)');
          }
        }
      }
    }
  }

  /** Dabs of colour and tufts on the painted lawn: the same place always looks the same. */
  _flowers(ctx, cam, reach) {
    const step = 9;
    for (let i = Math.floor((cam.x - reach) / step); i <= (cam.x + reach) / step; i++) {
      for (let j = Math.floor((cam.z - reach) / step); j <= (cam.z + reach) / step; j++) {
        const h = (Math.imul(i, 73856093) ^ Math.imul(j, 19349663)) >>> 0;
        const x = (i + ((h >>> 3) % 100) / 100) * step;
        const z = (j + ((h >>> 11) % 100) / 100) * step;
        if (h % 3 === 0) {
          ctx.fillStyle = 'rgba(255,246,170,.16)';
          ctx.beginPath();
          ctx.ellipse(x, z, 3.4, 2.1, (h % 6) / 2, 0, 7);
          ctx.fill();
        }
        ctx.strokeStyle = 'rgba(74,122,52,.6)';
        ctx.lineWidth = 0.1;
        ctx.beginPath();
        for (const d of [-0.28, 0, 0.28]) {
          ctx.moveTo(x, z);
          ctx.lineTo(x + d, z - 0.55);
        }
        ctx.stroke();
        if (h % 4 === 1) circle(ctx, x + 0.5, z - 0.2, 0.17, ['#ff7f94', '#fff7e0', '#ffcf45', '#b38ae0'][(h >>> 5) % 4]);
      }
    }
  }

  /** A painted front, upright like in a children's town map. `z` = middle of its place. Returns false without a picture. */
  _front(ctx, kind, x, z, scale, variant, k = 1) {
    if (!isPainted(style)) return false;
    const wide = spriteWidth(kind) * k;
    const { canvas, base } = getSprite(kind, Math.round(scale * k * 2) / 2, { variant, style });
    const w = canvas.width / scale;
    const h = canvas.height / scale;
    ctx.fillStyle = winter() ? 'rgba(70,96,150,.2)' : 'rgba(60,70,40,.2)';
    ctx.beginPath();
    ctx.ellipse(x + 0.6, z + 3.2, wide * 0.52, 2.2, 0, 0, 7);
    ctx.fill();
    const y = z + 3.6 - h + base / scale;
    ctx.drawImage(canvas, x - w / 2, y, w, h);
    if (state.night) this.fronts.push(() => ctx.drawImage(getSprite(kind, Math.round(scale * k * 2) / 2, { variant, style, lights: true }).canvas, x - w / 2, y, w, h));
    return true;
  }

  _house(ctx, h, scale) {
    if (this._front(ctx, h.h % 2 ? 'gable' : 'plaster', h.x, h.z, scale, (h.h >>> 4) % 3)) return;
    this._at(ctx, h.x, h.z, h.a, () => {
      const roof = winter() ? '#eaf1f9' : ['#a83d26', '#5c3a32', '#47525e', '#b8663f'][h.h % 4];
      fillRR(ctx, -6.4, -6.2, 12.8, 12.4, 1, real() ? 'rgba(120,160,80,.35)' : winter() ? '#e4edf7' : '#8cc96c');
      if (real()) {
        ctx.strokeStyle = '#3f5f34'; // hedge round the garden
        ctx.lineWidth = 0.5;
        ctx.strokeRect(-6.4, -6.2, 12.8, 12.4);
      }
      ctx.fillStyle = '#d9d3c4';
      ctx.fillRect(-0.7, h.side > 0 ? -7.4 : 4, 1.4, 3.6);
      ctx.fillStyle = 'rgba(15,30,20,.28)';
      ctx.fillRect(-4.1, -3.2, 9.4, 7.8);
      ctx.fillStyle = shade(roof, 0.12);
      ctx.fillRect(-4.8, -4, 9.6, 4);
      ctx.fillStyle = shade(roof, -0.12);
      ctx.fillRect(-4.8, 0, 9.6, 4);
      const tiles = real() && pattern(ctx, 'tex-roof-n', 3.4, scale);
      if (tiles) {
        ctx.globalCompositeOperation = 'multiply';
        ctx.fillStyle = tiles;
        ctx.fillRect(-4.8, -4, 9.6, 8);
        ctx.globalCompositeOperation = 'source-over';
      } else {
        ctx.fillStyle = 'rgba(0,0,0,.13)';
        for (let y = -3.4; y < 4; y += 0.8) ctx.fillRect(-4.8, y, 9.6, 0.14);
      }
      ctx.fillStyle = shade(roof, -0.35);
      ctx.fillRect(-4.8, -0.14, 9.6, 0.28);
      ctx.fillStyle = '#7a3a28';
      ctx.fillRect(1.8, -2.1, 1.1, 1.1);
      if (h.h % 5 === 0) {
        // Somebody has solar panels
        ctx.fillStyle = '#1c2f52';
        ctx.fillRect(-3.9, 0.7, 4.6, 2.5);
      } else if (h.h % 5 === 1) circle(ctx, 4.6, 5, 0.9, '#5bc0f8');
      for (let i = 0; i < 6; i++) circle(ctx, -5.4 + i * 0.75, h.side > 0 ? -5.3 : 5.3, 0.3, ['#ff5d7c', '#ffd200', '#ffffff'][i % 3]);
    });
  }

  _landmark(ctx, st, scale) {
    const { x, z, a } = st.lm;
    const text = LANDMARK_LABEL[st.landmark];
    const picture = PAINTED[st.landmark];
    if (isPainted(style) && picture && image(painting(picture, style))) {
      this._front(ctx, st.landmark, x, z + 1.5, scale, 0, 0.95);
      if (text) this._label(ctx, x, z + 6.4, text, '#fffaf0', '#17324d', 1.35);
      return;
    }
    if (st.landmark === 'residential' && this._front(ctx, 'gable', x, z, scale, 0)) return;
    this._at(ctx, x, z, a, () => {
      const box = (px, pz, w, d, colour) => {
        const col = winter() ? '#e6eef7' : colour;
        ctx.fillStyle = 'rgba(15,30,20,.28)';
        ctx.fillRect(px - w / 2 + 0.9, pz - d / 2 + 0.9, w, d);
        ctx.fillStyle = shade(col, 0.1);
        ctx.fillRect(px - w / 2, pz - d / 2, w, d / 2);
        ctx.fillStyle = shade(col, -0.1);
        ctx.fillRect(px - w / 2, pz, w, d / 2);
        const tiles = real() && pattern(ctx, 'tex-roof-n', 3.4, scale);
        if (tiles) {
          ctx.globalCompositeOperation = 'multiply';
          ctx.fillStyle = tiles;
          ctx.fillRect(px - w / 2, pz - d / 2, w, d);
          ctx.globalCompositeOperation = 'source-over';
        }
      };
      if (st.landmark === 'church') {
        box(2, 0, 13, 7.5, '#4b5560');
        poly(ctx, [[-10, -3], [-4, -3], [-7, 0]], '#4d9486');
        poly(ctx, [[-10, 3], [-4, 3], [-7, 0]], '#35695f');
        poly(ctx, [[-10, -3], [-10, 3], [-7, 0]], '#3f7f72');
        poly(ctx, [[-4, -3], [-4, 3], [-7, 0]], '#458a7c');
        ctx.fillStyle = '#ffd200';
        ctx.fillRect(-7.9, -0.15, 1.8, 0.3);
        ctx.fillRect(-7.5, -0.7, 0.3, 1.4);
      } else if (st.landmark === 'hbf' || st.landmark === 'station') {
        box(0, 0, st.landmark === 'hbf' ? 22 : 16, 9, '#8fa1b0');
        ctx.fillStyle = '#5c5148';
        ctx.fillRect(-14, 6.2, 28, 3);
        ctx.fillStyle = '#c9d2da';
        ctx.fillRect(-14, 6.8, 28, 0.25);
        ctx.fillRect(-14, 8.3, 28, 0.25);
        fillRR(ctx, -9, 6.2, 17, 3, 0.8, '#e2452f');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(-9, 7.5, 17, 0.45);
      } else if (st.landmark === 'park') {
        fillRR(ctx, -10, -7, 20, 14, 2, winter() ? '#eef4fb' : '#8cc96c');
        ctx.fillStyle = '#6fc3e6';
        ctx.beginPath();
        ctx.ellipse(-4.5, 1, 4, 3, 0.2, 0, 7);
        ctx.fill();
        circle(ctx, -5.3, 0.6, 0.45, '#ffffff');
        circle(ctx, -3.4, 1.8, 0.4, '#ffd84a');
        fillRR(ctx, 1.5, -4.5, 7, 7, 0.8, '#ecd9a0');
        ctx.fillStyle = '#e2452f';
        ctx.fillRect(2.6, -3.4, 1.5, 1.5);
        ctx.fillStyle = '#ffd200';
        ctx.fillRect(4.1, -3, 3.4, 0.7);
      } else if (st.landmark === 'charger') {
        box(0, 0, 18, 10, '#2f6fb0');
        poly(ctx, [[0.6, -3.4], [-2, 0.6], [-0.2, 0.6], [-0.8, 3.6], [2.2, -0.8], [0.4, -0.8]], '#ffd200');
      } else if (st.landmark === 'school') {
        box(-1, 0, 18, 7, '#a8573a');
        fillRR(ctx, -8, 4.4, 15, 4, 0.6, '#cfcabd');
        ['#e2452f', '#ffb01f', '#42c06a', '#38a8f0'].forEach((c, i) => circle(ctx, -4 + i * 2.2, 6.4, 0.7, c));
      } else if (st.landmark === 'idenbrock') {
        box(0, 0, 18, 9, '#c9b48f');
        ['#e2452f', '#f08ab6', '#2f8f57', '#e59a1c'].forEach((c, i) => fillRR(ctx, -8.4 + i * 4.3, -6.2, 3.8, 1.7, 0.3, c));
      } else {
        box(0, 0, 10, 8.4, st.landmark === 'bakery' ? '#c4713a' : '#a83d26');
        if (st.landmark === 'bakery') for (let i = 0; i < 8; i++) fillRR(ctx, -4.8 + i * 1.2, -5.6, 1.2, 1.5, 0.1, i % 2 ? '#ffffff' : '#e2452f');
      }
    });
    if (text) this._label(ctx, x, z, text, '#ffffff', '#17324d', 1.35);
  }

  _label(ctx, x, z, text, bg, fg, size) {
    ctx.font = `800 ${size}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const w = ctx.measureText(text).width + size;
    fillRR(ctx, x - w / 2, z - size * 0.75, w, size * 1.5, size * 0.4, bg);
    ctx.fillStyle = fg;
    ctx.fillText(text, x, z + size * 0.05);
  }

  _stop(ctx, p, st) {
    this._at(ctx, p.x, p.z, Math.atan2(p.tz, p.tx), () => {
      // Bus bay marking and shelter; local x = driving direction, local y = right
      ctx.fillStyle = 'rgba(255,255,255,.75)';
      ctx.fillRect(-7, 5.1, 14, 0.2);
      fillRR(ctx, -6.6, 8.1, 4.6, 1.9, 0.3, '#34424f');
      fillRR(ctx, -6.3, 8.35, 4, 1.4, 0.3, winter() ? '#f7faff' : '#6bb04f');
      getWaiting(st.idx).forEach((who, i) => dot(ctx, 1.4 + i * 1.25, 8.4, who, Math.sin(state.time * 3 + i) * 0.06));
    });
    const hx = p.x + p.rx * 8.7 + p.tx * 6.6;
    const hz = p.z + p.rz * 8.7 + p.tz * 6.6;
    circle(ctx, hx, hz, 1.3, '#0f7a3c');
    circle(ctx, hx, hz, 1.08, '#ffd200');
    ctx.fillStyle = '#0f7a3c';
    ctx.font = `900 1.7px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('H', hx, hz + 0.1);
  }

  _name(ctx, p, st) {
    this._label(ctx, p.x + p.rx * 12.6 - p.tx * 2, p.z + p.rz * 12.6 - p.tz * 2, st.name, '#17508c', '#ffffff', 1.5);
  }

  _crossing(ctx, trip, pose) {
    trip.crossings.forEach((c) => {
      const p = pose(c.at + 10.5);
      const phase = crossingPhase(c.idx);
      this._at(ctx, p.x, p.z, Math.atan2(p.tz, p.tx), () => {
        fillRR(ctx, -3.6, 6, 1.5, 3.7, 0.5, '#1c252e');
        const on = { red: [1, 0, 0], redyellow: [1, 1, 0], yellow: [0, 1, 0], green: [0, 0, 1] }[phase];
        ['#ff3b2a', '#ffc21f', '#3ddb6a'].forEach((col, i) => circle(ctx, -2.85, 6.7 + i * 1.12, 0.46, on[i] ? col : '#39434d'));
        if (c.idx !== state.crossing.idx || phase === 'green') return;
        const g = WALKER_GROUPS[state.crossing.group % WALKER_GROUPS.length];
        const list = g.kind === 'ducks' ? [1, 0.6, 0.6, 0.55, 0.55] : g.ids;
        const total = 1 + (list.length - 1) * 0.12;
        list.forEach((w, i) => {
          const t = clamp(state.crossing.progress * total - i * 0.12, 0, 1);
          const y = 8.2 - t * 16.4;
          if (g.kind === 'ducks') {
            circle(ctx, (i % 2) * 0.5, y, 0.62 * w, i ? '#ffd84a' : '#f7f4ec');
            circle(ctx, (i % 2) * 0.5, y - 0.6 * w, 0.4 * w, i ? '#ffd84a' : '#f7f4ec');
            circle(ctx, (i % 2) * 0.5, y - 1.05 * w, 0.18 * w, '#ff9a1f');
          } else dot(ctx, i * 0.7 - 0.6, y, personById(w), 0);
        });
      });
    });
  }

  _bus(ctx, here, pose) {
    const spec = busSpec(state.busType);
    const livery = liveryById(state.livery);
    const x = here.x + here.rx * state.lat;
    const z = here.z + here.rz * state.lat;
    const a = Math.atan2(here.tz, here.tx) - state.yawOff;
    const b = blinkers();
    const section = (len, front, rear) => {
      // Local x = 0 at the front end, body extends to -len
      ctx.fillStyle = 'rgba(15,25,40,.3)';
      ctx.fillRect(-len + 0.4, -0.9, len, 2.6);
      fillRR(ctx, -len, -1.28, len, 2.56, front || rear ? 0.45 : 0.15, livery.body);
      fillRR(ctx, -len + 0.25, -1.08, len - (front ? 0.9 : 0.5), 2.16, 0.3, livery.roof);
      if (front) {
        fillRR(ctx, -0.75, -1.12, 0.55, 2.24, 0.2, '#1c2b38');
        circle(ctx, -0.1, -0.95, 0.16, '#fffbe0');
        circle(ctx, -0.1, 0.95, 0.16, '#fffbe0');
        ctx.fillStyle = '#1b242d';
        ctx.fillRect(-0.5, -1.6, 0.25, 0.35);
        ctx.fillRect(-0.5, 1.25, 0.25, 0.35);
      }
      const lamp = (px, py, on, col) => {
        if (on) glow(ctx, px, py, 1.1, col, 0.9);
      };
      if (front) {
        lamp(-0.3, -1.25, b.left, '255,163,26');
        lamp(-0.3, 1.25, b.right, '255,163,26');
      }
      if (rear) {
        const braking = state.brake || state.speedMs === 0;
        circle(ctx, -len + 0.1, -0.95, 0.17, braking ? '#ff3b2a' : '#8f1a12');
        circle(ctx, -len + 0.1, 0.95, 0.17, braking ? '#ff3b2a' : '#8f1a12');
        lamp(-len + 0.2, -1.2, b.left, '255,163,26');
        lamp(-len + 0.2, 1.2, b.right, '255,163,26');
      }
    };
    const frontLen = spec.joint ? spec.joint[0] : spec.len;
    if (spec.joint) {
      const back = pose(state.tripM - 7);
      const jx = x - Math.cos(a) * (spec.joint[0] - FRONT_M + 0.6);
      const jz = z - Math.sin(a) * (spec.joint[0] - FRONT_M + 0.6);
      this._at(ctx, jx, jz, Math.atan2(back.tz, back.tx), () => {
        ctx.save();
        ctx.translate(-0.55, 0);
        section(spec.len - spec.joint[1], false, true);
        ctx.restore();
      });
      circle(ctx, jx, jz, 1.16, '#2b333b');
    }
    this._at(ctx, x, z, a, () => {
      ctx.translate(FRONT_M, 0);
      section(frontLen, true, !spec.joint);
      if (getBus().isElectric) {
        fillRR(ctx, -9.6, -0.8, 5.6, 1.6, 0.3, shade('#f3f6f9', -0.12));
        fillRR(ctx, -9.6, -0.12, 5.6, 0.24, 0.1, livery.accent);
      } else fillRR(ctx, -6, -0.7, 2.6, 1.4, 0.3, shade('#f3f6f9', -0.14));
      ctx.save();
      ctx.translate(-2.4, 0);
      ctx.rotate(Math.PI / 2 * (Math.cos(a) < -0.1 ? 1 : -1) + (Math.cos(a) < -0.1 ? Math.PI / 2 : Math.PI / 2));
      ctx.fillStyle = '#17324d';
      ctx.font = `900 1.5px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(getRoute().num, 0, 0.08);
      ctx.restore();
      // Open doors
      for (const d of spec.doors) {
        if (d > frontLen || state.doorAnim < 0.05) continue;
        ctx.fillStyle = '#ffd200';
        ctx.fillRect(-d - 0.62 * state.doorAnim, 1.22, 1.24 * state.doorAnim, 0.28);
      }
    });
  }

  _actors(ctx, here) {
    const spec = busSpec(state.busType);
    this._at(ctx, here.x, here.z, Math.atan2(here.tz, here.tx), () => {
      for (const act of state.doorActors) {
        const p = act.progress;
        const d = FRONT_M - spec.doors[act.kind === 'board' ? 0 : 1];
        const door = [d, state.lat + 1.1];
        const spot = act.kind === 'board' ? [1.8, 8.4] : [d - 3.5, 9];
        const t = act.kind === 'board' ? 1 - p : p;
        ctx.globalAlpha = clamp(t * 6, 0, 1);
        dot(ctx, door[0] + (spot[0] - door[0]) * t, door[1] + (spot[1] - door[1]) * t, act.spec, Math.sin(p * 30) * 0.1);
        ctx.globalAlpha = 1;
      }
      const ta = state.turnaround;
      if (ta.phase === 'break' || ta.phase === 'out' || ta.phase === 'return') {
        fillRR(ctx, 9, 7.8, 2, 2, 0.3, ta.breakKind === 'pee' ? '#1b7fd1' : '#e2452f');
        ctx.fillStyle = '#ffffff';
        ctx.font = `900 1px ${FONT}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(ta.breakKind === 'pee' ? 'WC' : 'Kakao', 10, 8.9, 1.8);
      }
    });
  }

  _night(ctx, trip, pose, here, reach, cam) {
    ctx.fillStyle = LOOK_2D[style].night;
    ctx.fillRect(cam.x - reach * 1.5, cam.z - reach * 1.5, reach * 3, reach * 3);
    ctx.globalCompositeOperation = 'lighter';
    const from = Math.floor((state.tripM - reach) / 28);
    for (let k = from; k <= (state.tripM + reach) / 28; k++) {
      const p = pose(k * 28 + 9);
      const side = k % 2 ? 1 : -1;
      glow(ctx, p.x + p.rx * side * 5.4, p.z + p.rz * side * 5.4, 9, '255,220,140', 0.42);
    }
    for (const v of trafficVehicles) {
      const p = pose(state.tripM + v.rel);
      const half = VEHICLE_LENGTH[v.type] / 2;
      this._at(ctx, p.x - p.rx * v.lat, p.z - p.rz * v.lat, Math.atan2(-p.tz, -p.tx), () => beam(ctx, half));
    }
    this._at(ctx, here.x + here.rx * state.lat, here.z + here.rz * state.lat, Math.atan2(here.tz, here.tx), () => beam(ctx, FRONT_M));
    ctx.globalCompositeOperation = 'source-over';
  }
}

/** Two soft pools of light in front of a vehicle. */
function beam(ctx, x0) {
  for (const side of [-0.85, 0.85]) {
    ctx.save();
    ctx.translate(x0 + 6.5, side * 1.7);
    ctx.scale(1, 0.36);
    glow(ctx, 0, 0, 7.4, '255,238,190', 0.5);
    ctx.restore();
    glow(ctx, x0, side, 1.1, '255,250,225', 0.95);
  }
}

function dot(ctx, x, y, p, sway) {
  const r = 0.62 * Math.sqrt(p.size);
  circle(ctx, x + 0.14, y + 0.16, r, 'rgba(15,25,40,.28)');
  ctx.fillStyle = p.top;
  ctx.beginPath();
  ctx.ellipse(x, y + sway, r, r * 0.72, 0, 0, 7);
  ctx.fill();
  circle(ctx, x, y + sway, r * 0.56, p.hair);
}

function cyclist(ctx, c) {
  ctx.fillStyle = '#1b2027';
  ctx.fillRect(-0.95, -0.09, 1.9, 0.18);
  ctx.fillRect(0.42, -0.36, 0.12, 0.72);
  ctx.fillStyle = c.color;
  ctx.beginPath();
  ctx.ellipse(-0.1, 0, 0.34, 0.42, 0, 0, 7);
  ctx.fill();
  circle(ctx, 0.12, 0, 0.27, c.helmet);
}

function vehicle(ctx, v) {
  const len = VEHICLE_LENGTH[v.type];
  const small = v.type === 'car' || v.type === 'police';
  const w = small ? 1.85 : 2.5;
  const col = { fire: '#e0291c', ambulance: '#ffffff', police: '#e6ebef', garbage: '#ef7d17', plough: '#f09a1c', bus: '#0a66b7' }[v.type] || v.color;
  fillRR(ctx, -len / 2 + 0.35, -w / 2 + 0.35, len, w, 0.4, 'rgba(15,25,40,.3)');
  fillRR(ctx, -len / 2, -w / 2, len, w, small ? 0.6 : 0.35, col);
  if (small) {
    fillRR(ctx, -len * 0.27, -w * 0.4, len * 0.55, w * 0.8, 0.35, '#22303c');
    fillRR(ctx, -len * 0.16, -w * 0.38, len * 0.28, w * 0.76, 0.25, shade(v.type === 'police' ? '#1463b8' : col, 0.1));
  } else {
    fillRR(ctx, len / 2 - 0.75, -w * 0.42, 0.5, w * 0.84, 0.15, '#22303c');
    if (v.type === 'truck') fillRR(ctx, -len / 2, -w / 2, len * 0.72, w, 0.15, '#eef2f5');
    else fillRR(ctx, -len / 2 + 0.3, -w * 0.4, len - 1.6, w * 0.8, 0.25, v.type === 'bus' ? '#f3f6f9' : shade(col, 0.14));
  }
  if (v.type === 'plough') {
    fillRR(ctx, -len / 2 + 0.3, -1, len * 0.56, 2, 0.2, '#c9b48f');
    ctx.fillStyle = '#e2452f';
    ctx.beginPath(); // the blade stands at an angle, the snow flies to the side
    ctx.moveTo(len / 2, -1.6);
    ctx.lineTo(len / 2 + 0.45, -1.6);
    ctx.lineTo(len / 2 - 0.05, 1.7);
    ctx.lineTo(len / 2 - 0.5, 1.7);
    ctx.fill();
    for (let i = 0; i < 5; i++) circle(ctx, len / 2 + 0.55 - i * 0.12, -1.3 + i * 0.75, 0.42, '#fbfdff');
  }
  if (v.type === 'fire') {
    ctx.strokeStyle = '#dfe6ec';
    ctx.lineWidth = 0.14;
    ctx.beginPath();
    for (const y of [-0.35, 0.35]) {
      ctx.moveTo(-3.6, y);
      ctx.lineTo(2, y);
    }
    for (let x = -3.4; x < 2; x += 0.6) {
      ctx.moveTo(x, -0.35);
      ctx.lineTo(x, 0.35);
    }
    ctx.stroke();
  }
  if (v.type === 'ambulance') {
    ctx.fillStyle = '#e0291c';
    ctx.fillRect(-1.6, -0.2, 1.6, 0.4);
    ctx.fillRect(-1, -0.8, 0.4, 1.6);
  }
  if (v.isEmergency || v.type === 'garbage' || v.type === 'plough') {
    const f = Math.floor(state.time * 5.5) % 2 ? 0.55 : -0.55;
    glow(ctx, len / 2 - 1.5, f, 2.2, v.isEmergency ? '60,140,255' : '255,150,30', 0.95);
    circle(ctx, len / 2 - 1.5, f, 0.24, v.isEmergency ? '#3c96ff' : '#ff961e');
  }
}
