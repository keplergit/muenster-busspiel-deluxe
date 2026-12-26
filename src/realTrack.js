/**
 * "Echte Strecke": every line leads from stop to stop in the true direction, only shorter (see scripts/process_gtfs.py).
 * Lines with two ends are open; the road goes on a little behind the last stop. The ring lines are closed.
 */
import { ROUTE_DATA } from './routeData.js';
import { hash32 } from './rng.js';

const STEP_M = 4.5;
const SUB = 4;

const spline = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);

/** Smooth, evenly sampled road with the position of every stop. `dist` 0 is the first stop. */
export function buildRealTrack(route) {
  const { map, node } = ROUTE_DATA[route.id];
  const closed = Boolean(route.isRing);
  const n = map.length / 2;
  const at = (i) => (closed ? (i + n) % n : Math.max(0, Math.min(n - 1, i)));
  const X = (i) => map[at(i) * 2] / 10;
  const Z = (i) => map[at(i) * 2 + 1] / 10;

  const line = [];
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    for (let k = 0; k < SUB; k++) line.push([spline(X(i - 1), X(i), X(i + 1), X(i + 2), k / SUB), spline(Z(i - 1), Z(i), Z(i + 1), Z(i + 2), k / SUB)]);
  }
  line.push([X(closed ? 0 : n - 1), Z(closed ? 0 : n - 1)]);
  const run = [0];
  for (let i = 1; i < line.length; i++) run.push(run[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
  const whole = run.at(-1);
  const start = run[node[0] * SUB];

  const count = Math.round(whole / STEP_M);
  const samples = [];
  for (let i = 0, c = 0; i < (closed ? count : count + 1); i++) {
    const d = (i / count) * whole;
    while (c < line.length - 2 && run[c + 1] < d) c++;
    const f = (d - run[c]) / (run[c + 1] - run[c] || 1);
    samples.push({ x: line[c][0] + (line[c + 1][0] - line[c][0]) * f, z: line[c][1] + (line[c + 1][1] - line[c][1]) * f, dist: d - start });
  }
  const m = samples.length;
  const near = (i) => samples[closed ? (i + m) % m : Math.max(0, Math.min(m - 1, i))];
  samples.forEach((s, i) => {
    const [a, b] = [near(i - 2), near(i + 2)];
    const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    s.tx = (b.x - a.x) / len;
    s.tz = (b.z - a.z) / len;
    s.rx = -s.tz;
    s.rz = s.tx;
  });

  const stops = route.places.map((names, i) => ({ names, dist: run[node[i] * SUB] - start, x: X(node[i]), z: Z(node[i]), landmark: landmarkOf(names) }));
  const totalLength = closed ? whole : stops.at(-1).dist;
  const inside = samples.filter((s) => s.dist >= 0 && s.dist <= totalLength);
  const range = (key) => [Math.min(...inside.map((s) => s[key])), Math.max(...inside.map((s) => s[key]))];
  const [minX, maxX] = range('x');
  const [minZ, maxZ] = range('z');
  return { routeId: route.id, closed, samples, stops, totalLength, bounds: { minX, maxX, minZ, maxZ } };
}

const LANDMARK_OF = [
  [/^Hauptbahnhof/, 'hbf'],
  [/kirche/i, 'church'],
  [/schul|kolleg/i, 'school'],
  [/bahnhof|haltepunkt/i, 'station'],
  [/Stadtwerke/, 'charger'],
  [/Idenbrockplatz|Markt|Altstadt|Meerwiese|Ludgeriplatz/, 'idenbrock'],
  [/Moorhock|Südbad|stadion|teich|Ufer|wäldchen|Wienburg|bergpark|Haus Angelmodde/, 'park'],
  [/Niemöller|Coerheide/, 'bakery']
];

/** What stands at a stop? If the name does not tell, it is mostly a house, now and then a bakery or a playground. */
export function landmarkOf(names) {
  for (const name of names) {
    const hit = name && LANDMARK_OF.find(([re]) => re.test(name));
    if (hit) return hit[1];
  }
  return ['bakery', 'park'][hash32('landmark', names[0] || names[1]) % 12] || 'residential';
}
