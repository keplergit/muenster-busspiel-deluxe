import test from 'node:test';
import assert from 'node:assert/strict';
import { ROUTES } from '../src/routes.js';
import { ROUTE_DATA } from '../src/routeData.js';
import { getTrack, getTrip, sampleTrack } from '../src/track.js';

const names = (id, back = false, mode = 'straight') => getTrip(ROUTES.find((r) => r.id === id), mode, back).stops.map((s) => s.name);

// Looked up in the timetable of the Stadtwerke Münster (GTFS 1.48, December 2026)
test('line 16 serves the real stops in the real order', () => {
  assert.deepEqual(names('16'), [
    'Kinderhaus Brüningheide', 'Killingstraße', 'Meinertzstraße', 'Feldstiegenkamp', 'Idenbrockplatz', 'Eimermacherweg', 'Martin-Niemöller-Str.',
    'Im Moorhock', 'Ermlandweg', 'Dreizehnerstr.', 'Meßkamp', 'Germania-Campus', 'Dreifaltigkeitskirche', 'Polizeipräsidium / LWL-Klinik',
    'Cheruskerring', 'Nordplatz', 'Hoyastraße', 'Kreuzschanze', 'Tibusstraße', 'Altstadt / Bült', 'Eisenbahnstraße', 'Hauptbahnhof', 'Ludgeriplatz',
    'St.-Antonius-Kirche', 'Geiststraße', 'Kolde-Ring / LVM', 'DZ HYP / IHK', 'Inselbogen / Sparkassenzentrale', 'Buckstraße', 'P+R Weseler Straße',
    'Boeselagerstr.', 'Kerkheideweg / Brillux', 'Mersmannsstiege', 'Umspannwerk', 'Dingbängerweg', 'Mecklenbeck Bahnhof', 'Alte Heroldstraße',
    'Holtkamp', 'Meckmannweg'
  ]);
  assert.deepEqual(names('16', true), names('16').reverse());
});

test('ends and number of stops of every line, there and back', () => {
  const expected = {
    16: [39, 'Kinderhaus Brüningheide', 'Meckmannweg', 39, 'Kinderhaus Brüningheide'],
    9: [55, 'Sprakel Bahnhof', 'Franz-Marc-Weg', 52, 'Nienberger Straße'],
    15: [50, 'Kinderhaus Brüningheide', 'Albachten Bahnhof', 50, 'Kinderhaus Brüningheide'],
    17: [37, 'Kinderhaus Schulzentrum', 'Krögerweg', 38, 'Kinderhaus Schulzentrum'],
    8: [46, 'Coerde', 'Wolbeck Nogatstr.', 46, 'Coerde'],
    6: [43, 'Coerde', 'Hiltrup Bahnhof', 43, 'Coerde'],
    N81: [61, 'Kinderhaus Brüningheide', 'Franz-Marc-Weg', 61, 'Kinderhaus Brüningheide'],
    33: [24, 'Hafenstraße', 'Hafenstraße', 25, 'Hafenstraße'],
    34: [25, 'Hafenstraße', 'Hafenstraße', 24, 'Hafenstraße']
  };
  for (const { id } of ROUTES) {
    const [there, back] = [names(id), names(id, true)];
    assert.deepEqual([there.length, there[0], there.at(-1), back.length, back.at(-1)], expected[id], `line ${id}`);
    assert.equal(back[0], there.at(-1));
    assert.ok(there.includes('Hauptbahnhof') || id === '34');
    assert.deepEqual(names(id, false, 'real'), there);
    assert.deepEqual(names(id, true, 'real'), back);
  }
});

test('where both directions drive through different streets, each one has its own stops', () => {
  const part = (list, from, n) => list.slice(list.indexOf(from), list.indexOf(from) + n);
  assert.deepEqual(part(names('8'), 'Neubrückentor', 4), ['Neubrückentor', 'Lotharingerstraße', 'Standesamt', 'Eisenbahnstraße']);
  assert.deepEqual(part(names('8', true), 'Eisenbahnstraße', 4), ['Eisenbahnstraße', 'Altstadt / Bült', 'THEATER Münster', 'Neubrückentor']);
  assert.deepEqual(part(names('17', true), 'Krögerweg', 3), ['Krögerweg', 'Bonifatiusweg', 'Schmitz-Kühlken']);
  assert.equal(names('N81').filter((n) => n === 'St.-Gottfried-Kirche').length, 2, 'out to the hospital and back again');
  assert.deepEqual(names('33', true), names('34'), 'the other ring line is the way back');
});

test('ring lines turn the right way: 33 against the clock, 34 with it', () => {
  const area = (id) => {
    const { samples } = getTrack(ROUTES.find((r) => r.id === id), 'real');
    return samples.reduce((sum, a, i) => {
      const b = samples[(i + 1) % samples.length];
      return sum + a.x * b.z - b.x * a.z; // z points south, so positive = clockwise on the map
    }, 0);
  };
  assert.ok(area('33') < 0);
  assert.ok(area('34') > 0);
});

test('the map is a road one can drive on: wide bends, no two parts touch, stops lie on it', () => {
  for (const route of ROUTES) {
    const track = getTrack(route, 'real');
    const { samples, closed } = track;
    const n = samples.length;
    const step = samples[1].dist - samples[0].dist;
    for (let i = 0; i < n; i++) {
      const [a, b] = [samples[i], samples[closed ? (i + 4) % n : Math.min(n - 1, i + 4)]];
      const turn = Math.abs(a.tx * b.tz - a.tz * b.tx);
      assert.ok(turn < (4 * step) / 28, `line ${route.id}: bend at ${Math.round(a.dist)} m`);
      for (let j = i + 1; j < n; j++) {
        const apart = closed ? Math.min(j - i, n - j + i) : j - i;
        if (apart * step > 150) assert.ok(Math.hypot(samples[i].x - samples[j].x, samples[i].z - samples[j].z) > 48, `line ${route.id}: parts touch`);
      }
    }
    for (const st of track.stops) {
      const p = sampleTrack(track, st.dist);
      assert.ok(Math.hypot(p.x - st.x, p.z - st.z) < 1.5, `${route.id} ${st.names}`);
    }
    if (!closed) assert.ok(samples[0].dist < -230 && samples.at(-1).dist > track.totalLength + 230, 'the road goes on behind the ends');
  }
});

test('the source of the timetable is named', () => {
  assert.match(ROUTE_DATA.source.name, /Stadtwerke Münster GmbH/);
});
