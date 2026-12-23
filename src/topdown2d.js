/** "Echte Strecke" in 2D: the map from above, like driving a toy bus over a play carpet. 1 unit = 1 metre. */
import { currentTrip, getBus, getRoute, state } from './state.js';
import { blinkers, crossingPhase, getWaiting } from './sim.js';
import { cyclists, trafficVehicles, VEHICLE_LENGTH } from './traffic.js';
import { getCrossings, ROAD, sampleTrack, tripToS } from './track.js';
import { busSpec, FRONT_M } from './busSpec.js';
import { liveryById } from './liveries.js';
import { personById, WALKER_GROUPS } from './people.js';
import { circle, fillRR, FONT, glow, makeCanvas, poly, shade } from './draw2d.js';
import { clamp, damp, hash32, lerp, makeRng } from './rng.js';

const LANDMARK_LABEL = {
  church: 'Kirche', hbf: 'Hauptbahnhof', idenbrock: 'Einkaufen', school: 'Schule', charger: 'Bus-Depot', bakery: 'Bäcker', station: 'Bahnhof', park: 'Spielplatz'
};
const treeCache = new Map();

/** One round tree crown from above, painted once. */
function treeSprite(kind, scale) {
  const key = `${kind}_${scale.toFixed(1)}`;
  if (!treeCache.has(key)) {
    const c = makeCanvas(7 * scale, 7 * scale);
    const g = c.getContext('2d');
    g.scale(scale, scale);
    g.translate(3.5, 3.5);
    const rnd = makeRng(kind * 97 + 5);
    const greens = [['#2f7a35', '#4c9e42', '#76bd55'], ['#3c7d2c', '#62a63c', '#96cc58'], ['#2a6f45', '#3f9058', '#69b477']][kind % 3];
    glow(g, 0.45, 0.55, 3.1, '15,30,20', 0.62);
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

/** Trees and houses beside the road, calculated once per line. */
function decorate(track) {
  if (track.decor2d) return track.decor2d;
  const clear = (x, z, min) => track.samples.every((s) => (s.x - x) ** 2 + (s.z - z) ** 2 > min * min);
  const nearStop = (d) => track.stops.some((st) => Math.abs(st.dist - d) < 15);
  const trees = [];
  const houses = [];
  for (let d = 0; d < track.totalLength; d += 7) {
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
  }
  for (let d = 8; d < track.totalLength; d += 15) {
    const p = sampleTrack(track, d);
    for (const side of [-1, 1]) {
      const x = p.x + p.rx * side * 21;
      const z = p.z + p.rz * side * 21;
      const h = hash32('house', track.routeId, d, side);
      if (h % 8 === 0 || (side > 0 && track.stops.some((st) => Math.abs(st.dist - d) < 17)) || !clear(x, z, 18.5)) continue;
      if (houses.some((o) => (o.x - x) ** 2 + (o.z - z) ** 2 < 170)) continue;
      houses.push({ x, z, a: Math.atan2(p.tz, p.tx), h, side });
    }
  }
  for (const st of track.stops) {
    const p = sampleTrack(track, st.dist);
    st.lm = { x: p.x + p.rx * 22, z: p.z + p.rz * 22, a: Math.atan2(p.tz, p.tx) };
  }
  track.decor2d = { trees, houses };
  return track.decor2d;
}

export class TopDown {
  constructor() {
    this.cam = null;
  }

  snap() {
    this.cam = null;
  }

  render(ctx, W, H, dpr, inset, top, dt) {
    const trip = currentTrip();
    const { track, reversed } = trip;
    const { night, rain } = state;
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
    ctx.fillStyle = rain ? '#5f9a52' : '#72b657';
    ctx.fillRect(0, 0, W, H);
    ctx.translate(W / 2, top * dpr + free / 2 + 4 * dpr);
    ctx.scale(scale, scale);
    ctx.translate(-cam.x, -cam.z);

    // Mown stripes give the lawn some life and make movement visible
    ctx.fillStyle = 'rgba(255,255,255,.055)';
    for (let k = Math.floor((cam.x - reach) / 8); k <= (cam.x + reach) / 8; k++) if (k % 2) ctx.fillRect(k * 8, cam.z - reach, 8, reach * 2);

    this._road(ctx, track, cam, reach);
    const { trees, houses } = decorate(track);
    for (const h of houses) if (visible(h.x, h.z)) this._house(ctx, h);

    // Zebra crossings
    getCrossings(track).forEach((s) => {
      const p = sampleTrack(track, s);
      if (!visible(p.x, p.z)) return;
      this._at(ctx, p.x, p.z, Math.atan2(p.tz, p.tx), () => {
        ctx.fillStyle = '#f4f3ec';
        for (let y = -4.8; y <= 4.8; y += 1.2) ctx.fillRect(-1.7, y - 0.3, 3.4, 0.6);
      });
    });

    for (const st of trip.stops) {
      if (st.isTerminus && track.closed) continue; // same place as the first stop
      const phys = track.stops[st.physIdx];
      if (visible(phys.lm.x, phys.lm.z, 18)) this._landmark(ctx, phys);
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

    for (const t of trees) {
      if (!visible(t.x, t.z)) continue;
      const img = treeSprite(t.kind, Math.round(scale));
      const size = 7 * t.r;
      ctx.drawImage(img, t.x - size / 2, t.z - size / 2, size, size);
    }

    if (night) this._night(ctx, trip, pose, here, reach, cam);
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
    const n = samples.length;
    const near = samples.map((s) => Math.abs(s.x - cam.x) < reach + 8 && Math.abs(s.z - cam.z) < reach + 8);
    const path = new Path2D();
    // Begin outside the picture, otherwise there is a gap where the ring closes
    const first = Math.max(0, near.indexOf(false));
    let drawing = false;
    for (let k = 0; k < n; k++) {
      const i = (first + k) % n;
      const j = (i + 1) % n;
      if (!near[i] && !near[j]) {
        drawing = false;
        continue;
      }
      if (!drawing) path.moveTo(samples[i].x, samples[i].z);
      drawing = true;
      path.lineTo(samples[j].x, samples[j].z);
    }
    if (!near.includes(false)) path.closePath();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'butt';
    const line = (w, color) => {
      ctx.lineWidth = w;
      ctx.strokeStyle = color;
      ctx.stroke(path);
    };
    line(ROAD.walk * 2 + 0.4, 'rgba(40,70,30,.25)');
    line(ROAD.walk * 2, '#dbd8cf');
    line(ROAD.bike * 2, '#c25243');
    line(ROAD.curb * 2, '#efeee8');
    line(ROAD.half * 2, state.rain ? '#4f5a65' : '#5d636a');
    ctx.setLineDash([3, 3]);
    line(0.22, '#f4f3ec');
    ctx.setLineDash([]);
  }

  _house(ctx, h) {
    this._at(ctx, h.x, h.z, h.a, () => {
      const roof = ['#a83d26', '#5c3a32', '#47525e', '#b8663f'][h.h % 4];
      fillRR(ctx, -6.4, -6.2, 12.8, 12.4, 1, '#8cc96c');
      ctx.fillStyle = '#d9d3c4';
      ctx.fillRect(-0.7, h.side > 0 ? -7.4 : 4, 1.4, 3.6);
      ctx.fillStyle = 'rgba(15,30,20,.28)';
      ctx.fillRect(-4.1, -3.2, 9.4, 7.8);
      ctx.fillStyle = shade(roof, 0.12);
      ctx.fillRect(-4.8, -4, 9.6, 4);
      ctx.fillStyle = shade(roof, -0.12);
      ctx.fillRect(-4.8, 0, 9.6, 4);
      ctx.fillStyle = 'rgba(0,0,0,.13)';
      for (let y = -3.4; y < 4; y += 0.8) ctx.fillRect(-4.8, y, 9.6, 0.14);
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

  _landmark(ctx, st) {
    const { x, z, a } = st.lm;
    this._at(ctx, x, z, a, () => {
      const box = (px, pz, w, d, col) => {
        ctx.fillStyle = 'rgba(15,30,20,.28)';
        ctx.fillRect(px - w / 2 + 0.9, pz - d / 2 + 0.9, w, d);
        ctx.fillStyle = shade(col, 0.1);
        ctx.fillRect(px - w / 2, pz - d / 2, w, d / 2);
        ctx.fillStyle = shade(col, -0.1);
        ctx.fillRect(px - w / 2, pz, w, d / 2);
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
        fillRR(ctx, -10, -7, 20, 14, 2, '#8cc96c');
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
    const text = LANDMARK_LABEL[st.landmark];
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
      fillRR(ctx, -6.3, 8.35, 4, 1.4, 0.3, '#6bb04f');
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
    ctx.fillStyle = 'rgba(8,14,46,.55)';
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
  const col = { fire: '#e0291c', ambulance: '#ffffff', police: '#e6ebef', garbage: '#ef7d17', bus: '#0a66b7' }[v.type] || v.color;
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
  if (v.isEmergency || v.type === 'garbage') {
    const f = Math.floor(state.time * 5.5) % 2 ? 0.55 : -0.55;
    glow(ctx, len / 2 - 1.5, f, 2.2, v.isEmergency ? '60,140,255' : '255,150,30', 0.95);
    circle(ctx, len / 2 - 1.5, f, 0.24, v.isEmergency ? '#3c96ff' : '#ff961e');
  }
}
