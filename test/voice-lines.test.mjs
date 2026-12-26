import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ROUTES, BUS_TYPES } from '../src/routes.js';
import { getTrip } from '../src/track.js';
import { LIVERIES } from '../src/liveries.js';
import { RIMS, TYRES } from '../src/wheels.js';
import { WALKER_GROUPS } from '../src/people.js';
import { STYLES } from '../src/visualStyle.js';
import { CORE, LINES, PRAISE, routeAheadIds, slugify } from '../src/voiceLines.js';

const DIR = new URL('../public/audio/voice/', import.meta.url);
const manifest = JSON.parse(fs.readFileSync(new URL('manifest.json', DIR), 'utf8'));
const files = new Set(fs.readdirSync(DIR));
const exists = (ids, why) => {
  assert.ok(Array.isArray(ids), why);
  for (const id of ids) {
    assert.ok(manifest.clips[id], `${why}: "${id}" is not in the manifest`);
    assert.ok(files.has(`${id}.mp3`), `${why}: "${id}.mp3" is missing`);
  }
};
const text = (ids) => ids.map((id) => manifest.clips[id].text).join(' ');
const trips = ROUTES.flatMap((route) => ['straight', 'real'].flatMap((mode) => [false, true].map((rev) => ({ route, mode, rev, trip: getTrip(route, mode, rev) }))));

test('every line, stop, direction and track has its clips', () => {
  for (const { route, mode, rev, trip } of trips) {
    const why = `line ${route.id} ${mode} ${rev ? 'back' : 'there'}`;
    exists(LINES.depart(route, trip.dest), why);
    exists(LINES.route(route), why);
    trip.stops.forEach((stop, i) => {
      exists(LINES.arrived(stop, true), why);
      exists(LINES.next(stop), why);
      for (const halted of [true, false]) exists(LINES.announceButton(route, stop, halted), why);
      exists(routeAheadIds(route, trip, i), why);
    });
  }
});

test('the announced destination is the one on the real display', () => {
  const said = (id, rev) => {
    const { route, trip } = trips.find((t) => t.route.id === id && t.rev === rev);
    return text(LINES.depart(route, trip.dest));
  };
  assert.equal(said('17', false), 'Linie 17. nach Krögerweg. Gute Fahrt!');
  assert.equal(said('16', false), 'Linie 16. nach Mecklenbeck Meckmannweg. Gute Fahrt!');
  assert.equal(said('16', true), 'Linie 16. nach Kinderhaus Brüningheide. Gute Fahrt!');
  assert.equal(said('33', false), 'Linie 33. auf der Ringlinie. Gute Fahrt!');
});

test('every fixed sentence has its clip', () => {
  const praise = PRAISE[0];
  for (const p of PRAISE) assert.equal(manifest.clips[p.id].text, p.text, 'shown and spoken praise are the same');
  for (let n = 0; n <= 9; n++) exists(LINES.served(n, praise), `${n} passengers`);
  for (const g of WALKER_GROUPS) {
    exists(LINES.red(g), 'red light');
    assert.equal(manifest.clips[g.clip].text, g.text);
  }
  for (const phase of ['out', 'break', 'return', 'turn', 'none']) for (const kind of ['pee', 'drink']) for (const round of [false, true]) exists(LINES.breakPhase(phase, kind, round), phase);
  assert.deepEqual(LINES.breakPhase('stopping', 'pee'), []);
  for (const l of LIVERIES) {
    exists(LINES.livery(l), l.id);
    if (l.stars) exists([...LINES.unlock(l), ...LINES.locked(l)], l.id);
  }
  for (const t of TYRES) exists(LINES.wheel('tyre', t), t.id);
  for (const r of RIMS) exists(LINES.wheel('rim', r), r.id);
  for (const b of Object.keys(BUS_TYPES)) exists(LINES.bus(b), b);
  for (const s of STYLES) exists(LINES.style(s), s);
  for (const k of ['gas', 'doors', 'brake', 'go']) exists(LINES.hint(k), k);
  for (const c of ['chase', 'side', 'cockpit', 'look_right']) exists(LINES.camera(c), c);
  for (const m of ['2d', '3d', 'depot']) exists(LINES.view(m), m);
  for (const m of ['straight', 'real']) exists(LINES.track(m), m);
  for (const v of ['fire', 'ambulance', 'police']) exists(LINES.siren(v), v);
  for (const on of [true, false]) {
    for (const k of ['night', 'rain', 'snowfall']) exists(LINES.toggle(k, on), k);
    for (const k of ['workshop', 'wash', 'charge']) exists(LINES[k](on), k);
  }
  for (const c of ['home', 'turn']) exists(LINES.confirm(c), c);
  for (const k of ['continueRide', 'tripDone', 'green', 'missed', 'wantsOff', 'garbage', 'plough', 'stopFirst', 'peopleWaiting', 'waitBoarding', 'fiveStars', 'gift', 'hello', 'loading3d', 'only2d']) exists(LINES[k](praise), k);
  exists(CORE, 'core');
});

test('slugs: same result as in Python, no two stops share one, none collides with a fixed clip', () => {
  const seen = new Map();
  for (const [name, ids] of Object.entries(manifest.stops)) {
    assert.equal(`stop_${slugify(name)}`, ids.stop);
    assert.ok(!seen.has(ids.stop), `${name} / ${seen.get(ids.stop)}`);
    seen.set(ids.stop, name);
  }
  assert.ok(!seen.has('stop_first'));
  assert.equal(seen.size, new Set(ROUTES.flatMap((r) => r.places.flat()).filter(Boolean)).size);
});

test('no recording lies around unlisted, and none is empty', () => {
  const listed = new Set(Object.keys(manifest.clips).map((id) => `${id}.mp3`));
  for (const f of files) {
    if (f === 'manifest.json') continue;
    assert.ok(listed.has(f), f);
    assert.ok(fs.statSync(new URL(f, DIR)).size > 2000, f);
  }
});
