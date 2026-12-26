/** Little town map for the "Echte Strecke". The route itself is painted once per line. */
import { currentTrip, getRoute, state } from './state.js';
import { sampleTrack, tripToS } from './track.js';
import { circle, makeCanvas } from './draw2d.js';
import { isWinter } from './visualStyle.js';

let base = null;
let baseFor = '';

function project(track, size) {
  const b = track.bounds;
  const k = (size - 56) / Math.max(b.maxX - b.minX, b.maxZ - b.minZ, 40);
  return [(x) => size / 2 + (x - (b.minX + b.maxX) / 2) * k, (z) => size / 2 + (z - (b.minZ + b.maxZ) / 2) * k];
}

export function renderMinimap(canvas) {
  const { track, stops } = currentTrip();
  const size = canvas.width;
  const [px, py] = project(track, size);
  const winter = isWinter(state.visualStyle);
  const look = `${track.routeId}_${state.reversed}_${winter}`;
  if (baseFor !== look) {
    baseFor = look;
    base = makeCanvas(size, size);
    const g = base.getContext('2d');
    g.fillStyle = winter ? '#eaf1fa' : '#cfe6c4';
    g.fillRect(0, 0, size, size);
    g.lineJoin = 'round';
    g.beginPath();
    track.samples.filter((s) => s.dist >= 0 && s.dist <= track.totalLength).forEach((s, i) => (i ? g.lineTo(px(s.x), py(s.z)) : g.moveTo(px(s.x), py(s.z))));
    if (track.closed) g.closePath();
    g.strokeStyle = winter ? '#b9c8dc' : '#ffffff';
    g.lineWidth = 19;
    g.stroke();
    g.strokeStyle = getRoute().color;
    g.lineWidth = 10;
    g.stroke();
    const r = track.stops.length > 20 ? 6 : 10;
    for (const st of stops.map((s) => track.stops[s.physIdx])) {
      circle(g, px(st.x), py(st.z), r, '#0f7a3c');
      circle(g, px(st.x), py(st.z), r * 0.72, '#ffd200');
    }
  }
  const ctx = canvas.getContext('2d');
  ctx.drawImage(base, 0, 0);
  const target = track.stops[stops[state.nextIdx].physIdx];
  const pulse = 14 + Math.sin(state.time * 4) * 3;
  circle(ctx, px(target.x), py(target.z), pulse, 'rgba(226,69,47,.35)');
  const p = sampleTrack(track, tripToS(track, state.tripM, state.reversed), state.reversed);
  ctx.save();
  ctx.translate(px(p.x), py(p.z));
  ctx.rotate(Math.atan2(p.tz, p.tx));
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#17324d';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect ? ctx.roundRect(-18, -10, 36, 20, 6) : ctx.rect(-18, -10, 36, 20);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#0a66b7';
  ctx.fillRect(4, -6, 8, 12);
  ctx.restore();
}
