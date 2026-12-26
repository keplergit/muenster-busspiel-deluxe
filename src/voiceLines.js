/**
 * What is said when: turns facts of the game into the ids of recorded clips (public/audio/voice/<id>.mp3).
 * Pure functions; test/voice-lines.test.mjs makes sure that every id really exists.
 */

const UMLAUTS = { ä: 'ae', ö: 'oe', ü: 'ue', ß: 'ss' };
/** Must give the same result as slugify() in scripts/synthesize_voices.py. */
export const slugify = (text) => String(text).toLowerCase()
  .replace(/[äöüß]/g, (c) => UMLAUTS[c])
  .normalize('NFKD').replace(/[^\x00-\x7f]/g, '')
  .replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '')
  .slice(0, 48);

/** Shown and spoken praise belong together. */
export const PRAISE = [
  { id: 'praise_super', text: 'Super gemacht!' },
  { id: 'praise_toll', text: 'Toll gefahren!' },
  { id: 'praise_klasse', text: 'Klasse!' },
  { id: 'praise_prima', text: 'Prima!' },
  { id: 'praise_spitze', text: 'Das war spitze!' },
  { id: 'praise_fahrer', text: 'Du bist ein toller Busfahrer!' },
  { id: 'praise_wunderbar', text: 'Wunderbar!' }
];

const line = (route) => `line_${slugify(route.id)}`;
const next = (stop) => `${stop.isTerminus ? 'next_term' : 'next'}_${slugify(stop.name)}`;

/** Every entry returns the clips to be spoken one after the other. */
export const LINES = {
  // Driving
  depart: (route, terminus) => [line(route), `to_${slugify(terminus)}`, 'good_ride'],
  continueRide: () => ['continue_ride'],
  arrived: (stop, lesson = false) => (stop.isTerminus
    ? [`arr_term_${slugify(stop.name)}`]
    : [`stop_${slugify(stop.name)}`, ...(lesson ? ['open_doors_prompt'] : [])]),
  next: (stop) => [next(stop)],
  announceButton: (route, stop, halted) => (halted
    ? [line(route), 'haltestelle_word', `stop_${slugify(stop.name)}`]
    : [line(route), next(stop)]),
  served: (boarded, praise) => [...(boarded > 0 ? [`pax_${Math.min(boarded, 5)}`] : []), praise.id],
  tripDone: (praise) => ['geschafft', praise.id],
  red: (group) => [group.clip],
  green: () => ['green_go'],
  missed: () => ['missed_short'],
  wantsOff: () => ['someone_wants_off'],
  siren: (type) => [`siren_${type}`],
  garbage: () => ['garbage_truck'],
  plough: () => ['snow_plough'],
  // End of the line; the picture shows the same: 'out' | 'break' | 'return' | 'turn' | 'none'
  breakPhase: (phase, kind, round = false) => ({
    out: [kind === 'pee' ? 'break_pee' : 'break_cocoa'],
    break: kind === 'pee' ? [] : ['break_yummy'],
    return: ['break_return'],
    turn: [round ? 'break_round' : 'break_turn'],
    none: [round ? 'continue_ride' : 'break_back']
  }[phase] || []),
  // Help
  hint: (key) => [{ gas: 'hint_gas_hold', doors: 'hint_doors', brake: 'hint_brake', go: 'hint_go' }[key]],
  stopFirst: () => ['stop_first'],
  peopleWaiting: () => ['people_waiting'],
  waitBoarding: () => ['wait_boarding'],
  confirm: (what) => [`${what}_confirm`], // 'home' | 'turn'
  // Stars
  fiveStars: () => ['five_stars'],
  gift: () => ['gift_for_you'],
  unlock: (livery) => [`unlock_${livery.id}`],
  locked: (livery) => [`lock_${livery.stars}`],
  // Choices
  hello: () => ['depot_hello', 'hint_go'],
  route: (route) => [`pick_route_${slugify(route.id)}`],
  bus: (type) => [`bus_${type}`],
  livery: (livery) => [`livery_${livery.id}`],
  wheel: (key, item) => [`${key}_${item.id}`], // 'tyre' | 'rim'
  track: (mode) => [`track_${mode}`],
  view: (mode) => [`mode_${mode}`], // '2d' | '3d' | 'depot'
  style: (style) => [`style_${style}`],
  workshop: (open) => [open ? 'workshop_open' : 'workshop_done'],
  wash: (done) => [done ? 'wash_done' : 'wash_start'],
  charge: (done) => [done ? 'charge_full' : 'charge_start'],
  toggle: (key, on) => [`${key}_${on ? 'on' : 'off'}`], // 'night' | 'rain' | 'snowfall'
  camera: (cam) => [`cam_${cam}`], // 'chase' | 'side' | 'cockpit' | 'look_right'
  loading3d: () => ['loading_3d'],
  only2d: () => ['only_2d']
};

/** Needed at any moment, so they are downloaded first. */
export const CORE = [
  'red_ducks', 'red_oma', 'red_kids', 'green_go', 'open_doors_prompt', 'good_ride', 'continue_ride',
  'hint_gas_hold', 'hint_doors', 'pax_1', 'pax_2', 'pax_3', ...PRAISE.map((p) => p.id),
  'people_waiting', 'stop_first', 'wait_boarding', 'missed_short', 'style_storybook', 'style_realistic', 'style_snow'
];

/** Everything the next `count` stops need, nearest first. */
export function routeAheadIds(route, trip, idx, count = 3) {
  const ids = [line(route)];
  for (const stop of trip.stops.slice(idx, idx + count)) ids.push(...LINES.next(stop), ...LINES.arrived(stop));
  return [...new Set(ids)];
}
