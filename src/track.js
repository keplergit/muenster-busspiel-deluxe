/**
 * One common track interface for "Gerade" and "Echte Strecke".
 * `s` is the position along the track, `tripM` the metres driven on the current trip.
 */
import { ROUTES } from './routes.js';
import { buildRealTrack, landmarkOf } from './realTrack.js';

export const STOP_DISTANCE_M = 140;
export const ROAD = { half: 5.4, curb: 5.7, bike: 7.4, walk: 9.8, lane: 2.75, kerbLane: 4.0 };
/** Metres between bus centre and zebra centre when waiting at a red light. */
export const CROSSING_GAP_M = 10.5;

const STEP_M = 4.5;
const trackCache = new Map();
const tripCache = new Map();

function buildStraightTrack(route) {
  const places = route.isRing ? [...route.places, route.places[0]] : route.places; // a ring ends where it began
  const totalLength = (places.length - 1) * STOP_DISTANCE_M;
  const n = Math.round(totalLength / STEP_M);
  const samples = Array.from({ length: n + 1 }, (_, i) => ({
    x: 0, z: -(i / n) * totalLength, dist: (i / n) * totalLength, tx: 0, tz: -1, rx: 1, rz: 0
  }));
  const stops = places.map((names, i) => ({
    names, dist: i * STOP_DISTANCE_M, x: 0, z: -i * STOP_DISTANCE_M, landmark: landmarkOf(names)
  }));
  return { routeId: route.id, closed: false, straight: true, samples, stops, totalLength, bounds: { minX: 0, maxX: 0, minZ: -totalLength, maxZ: 0 } };
}

export function getTrack(route, trackMode) {
  const key = `${route.id}_${trackMode}`;
  if (!trackCache.has(key)) trackCache.set(key, trackMode === 'real' ? buildRealTrack(route) : buildStraightTrack(route));
  return trackCache.get(key);
}

/** Position, forward tangent, right normal, yaw and curvature at `s`. Open tracks continue straight on beyond their ends. */
export function sampleTrack(track, s, reversed = false) {
  const { samples, totalLength: L, closed } = track;
  const n = samples.length;
  const d = closed ? ((s % L) + L) % L : s;

  let lo = 0;
  let hi = n - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (samples[mid].dist <= d) lo = mid;
    else hi = mid - 1;
  }
  if (!closed && lo === n - 1) lo = n - 2;

  const a = samples[lo];
  const b = samples[(lo + 1) % n];
  const segLen = lo === n - 1 ? L - a.dist : b.dist - a.dist;
  const f = (d - a.dist) / (segLen || 1); // may leave 0..1 on open tracks = straight extrapolation

  const x = a.x + (b.x - a.x) * f;
  const z = a.z + (b.z - a.z) * f;
  const g = Math.max(0, Math.min(1, f));
  let tx = a.tx + (b.tx - a.tx) * g;
  let tz = a.tz + (b.tz - a.tz) * g;
  const len = Math.hypot(tx, tz) || 1;
  tx /= len;
  tz /= len;

  const c = samples[closed ? (lo + 4) % n : Math.min(n - 1, lo + 4)];
  let curve = a.tx * c.tz - a.tz * c.tx;
  if (reversed) {
    tx = -tx;
    tz = -tz;
    curve = -curve;
  }
  return { x, z, tx, tz, rx: -tz, rz: tx, yaw: Math.atan2(-tx, -tz), curve, s: d };
}

/** Position on the track after `tripM` metres of the current trip. */
export const tripToS = (track, tripM, reversed) => (reversed ? track.totalLength - tripM : tripM);

/** Pedestrian crossings: roughly every third gap, more of them in very long gaps. */
function buildCrossings(track) {
  const marks = track.stops.map((st) => st.dist);
  if (track.closed) marks.push(track.totalLength);
  const out = [];
  for (let i = 0; i + 1 < marks.length; i++) {
    const gap = marks[i + 1] - marks[i];
    if (gap > 300) {
      const n = Math.floor(gap / 220);
      for (let k = 1; k <= n; k++) out.push(marks[i] + (gap * k) / (n + 1));
    } else if (i % 3 === 1 && gap >= 95) {
      out.push(marks[i] + gap / 2);
    }
  }
  return out;
}

export function getCrossings(track) {
  if (!track.crossings) track.crossings = buildCrossings(track);
  return track.crossings;
}

/**
 * The timetable of one trip: all stops and crossings in driving order. Some stops are only served in one direction.
 * `dest` = what the display of the bus says.
 * `at` = trip metres at which the bus centre stands correctly.
 */
export function getTrip(route, trackMode, reversed) {
  const key = `${route.id}_${trackMode}_${reversed}`;
  if (tripCache.has(key)) return tripCache.get(key);
  const track = getTrack(route, trackMode);
  const L = track.totalLength;

  let stops = track.stops.map((st, i) => ({ name: st.names[reversed ? 1 : 0], s: st.dist, landmark: st.landmark, physIdx: i }));
  if (track.closed) stops.push({ ...stops[0], s: L });
  stops = stops.filter((st) => st.name).map((st) => ({ ...st, at: reversed ? L - st.s : st.s })).sort((a, b) => a.at - b.at);
  stops.forEach((st, i) => {
    st.idx = i;
    st.isTerminus = i === stops.length - 1;
  });

  const crossings = getCrossings(track)
    .map((s, i) => ({ s, physIdx: i, at: (reversed ? L - s : s) - CROSSING_GAP_M }))
    .sort((a, b) => a.at - b.at);
  crossings.forEach((c, i) => { c.idx = i; });

  const trip = { route, track, reversed, length: L, stops, crossings, dest: route.dest[reversed ? 1 : 0] };
  tripCache.set(key, trip);
  return trip;
}

export const routeById = (id) => ROUTES.find((r) => r.id === id) || ROUTES[0];
