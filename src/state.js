import { ROUTES, BUS_TYPES } from './routes.js';
import { getTrip } from './track.js';

/** The whole game state. Only sim.js (driving) and main.js (buttons) change it, renderers just read it. */
export const state = {
  // View
  mode: 'depot', // 'depot' | '2d' | '3d'
  cam3d: 'chase', // 'chase' | 'side' | 'cockpit'
  lookRight: false,

  visualStyle: 'storybook', // 'storybook' | 'realistic' | 'snow', see visualStyle.js

  // Choices made in the depot
  trackMode: 'straight', // 'straight' | 'real'
  busType: 'ebus',
  routeIdx: 0,
  livery: 'ms',
  tyre: 'road',
  rim: 'steel',

  // Depot fun
  workshop: false, // choosing tyres and rims
  washing: false,
  charging: false,
  batteryPct: 92,

  // Clock (seconds + a 60-per-second tick, independent of the display's refresh rate)
  time: 0,
  tick: 0,

  // Driving
  tripM: 0, // metres on the current trip
  tripNo: 0,
  reversed: false,
  odoM: 0, // total metres, for turning wheels
  speedMs: 0,
  accelMs2: 0,
  maxSpeedMs: 13.9, // 50 km/h
  gas: false,
  brake: false,
  steerInput: 0, // -1 .. +1
  lat: 4.0, // metres right of the road centre
  yawOff: 0,

  // Stops
  assist: true, // "Haltehilfe": the bus stops exactly at every stop by itself
  nextIdx: 0,
  halted: true, // standing at stop `nextIdx`
  served: false,
  released: false,
  gasNudges: 0,
  service: null,
  waiting: new Map(), // stop index -> people still waiting
  announcedIdx: 0,
  announcedAt: 0,
  stopRequested: false,

  // Pedestrian light ahead
  crossing: { idx: 0, phase: 'green', timer: 0, progress: 0, group: 0 },

  // Bus systems
  doorsOpen: false,
  doorAnim: 0,
  kneel: 0,
  blinker: false,
  light: false,
  night: false,
  rain: false,
  honkFlash: 0,
  wiperAngle: 0,

  // People
  aboard: [],
  doorActors: [], // { id, kind: 'board'|'alight', spec, progress }

  // End of the line: 'none' | 'stopping' | 'out' | 'break' | 'return' | 'turn'
  turnaround: { phase: 'none', timer: 0, breakKind: 'drink', swapped: false }
};

export const getRoute = () => ROUTES[state.routeIdx] || ROUTES[0];
export const getBus = () => BUS_TYPES[state.busType] || BUS_TYPES.ebus;
export const currentTrip = () => getTrip(getRoute(), state.trackMode, state.reversed);
/** The name on the display and in the announcement: where this very trip ends. */
export const destination = () => currentTrip().stops.at(-1).name;
export const nextStop = () => currentTrip().stops[state.nextIdx];
export const breakActive = () => state.turnaround.phase !== 'none';
