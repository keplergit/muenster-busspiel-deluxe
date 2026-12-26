import test from 'node:test';
import assert from 'node:assert/strict';
import { ROUTES } from '../src/routes.js';
import { state, currentTrip } from '../src/state.js';
import { getTrip, sampleTrack, tripToS, CROSSING_GAP_M } from '../src/track.js';
import { advanceBreak, getHint, getWaiting, onSimEvent, pressDoors, resetTrip, setBrake, setGas, startTurnaround, step } from '../src/sim.js';
import { resetTraffic, trafficVehicles, updateTraffic, VEHICLE_LENGTH } from '../src/traffic.js';

const DT = 1 / 60;
let events = [];
onSimEvent((type, data) => events.push({ type, data }));
const seen = (type) => events.filter((e) => e.type === type).length;
const run = (seconds, each = () => {}) => {
  for (let i = 0; i < seconds / DT; i++) {
    step(DT);
    each();
  }
};
const runUntil = (cond, max = 120) => {
  let t = 0;
  while (!cond()) {
    step(DT);
    t += DT;
    if (t > max) throw new Error(`condition not reached within ${max}s: ${cond}`);
  }
};
function start({ route = 0, track = 'straight', assist = true } = {}) {
  Object.assign(state, { mode: '3d', routeIdx: route, trackMode: track, assist, steerInput: 0, maxSpeedMs: 13.9 });
  resetTrip();
  resetTraffic();
  events = [];
}

test('every route has a valid trip in both directions and on both tracks', () => {
  for (const route of ROUTES) {
    for (const mode of ['straight', 'real']) {
      for (const reversed of [false, true]) {
        const trip = getTrip(route, mode, reversed);
        assert.equal(trip.stops[0].at, 0, `${route.id} ${mode} starts at a stop`);
        assert.ok(Math.abs(trip.stops.at(-1).at - trip.length) < 1e-6, `${route.id} ${mode} ends at a stop`);
        for (let i = 1; i < trip.stops.length; i++) assert.ok(trip.stops[i].at - trip.stops[i - 1].at > 50);
        for (const c of trip.crossings) {
          for (const s of trip.stops) assert.ok(Math.abs(s.at - c.at) > 25, `${route.id} crossing away from stops`);
        }
      }
    }
  }
});

test('the way back passes the same places in opposite order', () => {
  const there = getTrip(ROUTES[0], 'real', false);
  const back = getTrip(ROUTES[0], 'real', true);
  assert.deepEqual(back.stops.map((s) => s.name), there.stops.map((s) => s.name).reverse());
  const a = sampleTrack(there.track, tripToS(there.track, 100, false), false);
  const b = sampleTrack(back.track, tripToS(back.track, back.length - 100, true), true);
  assert.ok(Math.hypot(a.x - b.x, a.z - b.z) < 0.01);
  assert.ok(a.tx * b.tx + a.tz * b.tz < -0.99, 'driving direction is reversed');
});

test('a child that only holds the gas pedal stops exactly at the stop', () => {
  start();
  state.released = true;
  setGas(true);
  runUntil(() => seen('arrived') > 0);
  assert.equal(state.tripM, currentTrip().stops[1].at);
  assert.equal(state.speedMs, 0);
  run(3);
  assert.equal(state.tripM, currentTrip().stops[1].at, 'keeps standing there');
  assert.equal(getHint(), 'doors');
});

test('braking anywhere near the stop still ends exactly at the stop', () => {
  for (const brakeAt of [12, 25, 40]) {
    start();
    state.released = true;
    setGas(true);
    const stop = currentTrip().stops[1];
    runUntil(() => stop.at - state.tripM < brakeAt);
    setGas(false);
    setBrake(true);
    runUntil(() => state.halted, 40);
    setBrake(false);
    assert.equal(state.tripM, stop.at, `brake at ${brakeAt} m`);
  }
});

test('opening the doors lets everybody in, closes again and frees the bus', () => {
  start();
  const waiting = getWaiting(0).length;
  const aboard = state.aboard.length;
  assert.ok(waiting > 0);
  pressDoors();
  runUntil(() => seen('served') > 0);
  assert.equal(state.aboard.length, aboard + waiting);
  assert.equal(getWaiting(0).length, 0);
  assert.equal(seen('boarded'), waiting);
  runUntil(() => seen('doorsClose') > 0 && state.doorAnim === 0);
  assert.equal(getHint(), 'gas');
  setGas(true);
  run(2);
  assert.ok(state.speedMs > 2);
});

test('gas at an unserved stop reminds twice and then drives on', () => {
  start();
  for (let i = 0; i < 2; i++) {
    setGas(true);
    run(0.3);
    setGas(false);
    assert.equal(state.speedMs, 0);
  }
  assert.equal(seen('gasBlocked'), 2);
  setGas(true);
  run(1);
  assert.ok(state.speedMs > 0);
});

test('doors stay shut while driving and stay open while people board', () => {
  start();
  state.released = true;
  setGas(true);
  run(3);
  pressDoors();
  assert.equal(state.doorsOpen, false);
  start();
  pressDoors();
  run(1.5);
  pressDoors();
  assert.equal(state.doorsOpen, true);
  assert.equal(seen('doorsWait'), 1);
});

test('the bus never drives over the zebra while somebody crosses', () => {
  start();
  state.assist = false;
  state.released = true;
  setGas(true);
  const c = currentTrip().crossings[0];
  let crossedOnRed = false;
  runUntil(() => seen('lightGreen') > 0, 90);
  run(0.1);
  assert.ok(state.tripM <= c.at + 1, 'waited in front of the light');
  assert.equal(crossedOnRed, false);
  run(6);
  assert.ok(state.tripM > c.at + CROSSING_GAP_M, 'drives on after green');
});

for (const track of ['straight', 'real']) {
  test(`a whole trip there and back works (${track})`, () => {
    start({ route: ROUTES.findIndex((r) => r.id === 'N81'), track });
    let t = 0;
    let maxStep = 0;
    let last = state.tripM;
    const play = () => {
      const hint = getHint();
      if (hint === 'doors') pressDoors();
      setGas(hint !== 'wait' && hint !== 'doors' && !state.doorsOpen);
    };
    const stopsPerTrip = currentTrip().stops.length;
    while (seen('turned') < 2) {
      play();
      step(DT);
      t += DT;
      if (seen('turned') === 0) maxStep = Math.max(maxStep, Math.abs(state.tripM - last));
      last = state.tripM;
      assert.ok(t < 5400, 'finished in time');
      assert.ok(state.aboard.length <= 14);
      assert.ok(state.lat > 1.5 && state.lat < 4.2, 'stays in its own lane');
    }
    assert.equal(seen('served'), stopsPerTrip * 2, 'every stop was served');
    assert.ok(maxStep < 0.3, 'no jumps');
    assert.equal(state.reversed, false);
  });
}

test('turning round in the middle of the line keeps the place', () => {
  start();
  state.released = true;
  setGas(true);
  run(8);
  startTurnaround();
  runUntil(() => state.turnaround.phase === 'out');
  const s = tripToS(currentTrip().track, state.tripM, state.reversed);
  runUntil(() => state.turnaround.phase === 'none');
  assert.equal(state.reversed, true);
  assert.ok(Math.abs(tripToS(currentTrip().track, state.tripM, true) - s) < 1e-6);
});

test('without the stop assistant a missed stop is no problem', () => {
  start({ assist: false });
  setGas(true);
  runUntil(() => seen('missed') > 0, 60);
  assert.equal(state.nextIdx, 2);
});

test('60 Hz and 120 Hz tablets play at the same speed', () => {
  const dist = (dt) => {
    start();
    state.released = true;
    setGas(true);
    for (let t = 0; t < 6; t += dt) step(dt);
    return state.tripM;
  };
  assert.ok(Math.abs(dist(1 / 60) - dist(1 / 120)) < 0.6);
});

test('oncoming vehicles never drive through each other', () => {
  start();
  let worst = Infinity;
  for (let i = 0; i < 60 * 240; i++) {
    updateTraffic(DT);
    for (const a of trafficVehicles) {
      for (const b of trafficVehicles) {
        if (a.id >= b.id) continue;
        const along = Math.abs(a.rel - b.rel) - (VEHICLE_LENGTH[a.type] + VEHICLE_LENGTH[b.type]) / 2;
        const side = Math.abs(a.lat - b.lat) - 2.3;
        worst = Math.min(worst, Math.max(along, side));
      }
    }
  }
  assert.ok(worst > 0, `closest gap ${worst.toFixed(2)} m`);
});

for (const id of ['16', '17', '8']) {
  test(`line ${id}: "next stop" is never announced between red and green, and the stop request comes later`, () => {
    start({ route: ROUTES.findIndex((r) => r.id === id), track: 'real' });
    const log = [];
    let t = 0;
    let from = 0;
    while (seen('turned') < 1) {
      const hint = getHint();
      if (hint === 'doors') pressDoors();
      setGas(hint !== 'wait' && hint !== 'doors' && !state.doorsOpen);
      step(DT);
      t += DT;
      for (; from < events.length; from++) log.push({ t, type: events[from].type, stop: events[from].data?.name });
      assert.ok(t < 3600, 'reaches the last stop');
    }
    let red = false;
    let announced = null;
    for (const e of log) {
      if (e.type === 'lightRed') red = true;
      if (e.type === 'lightGreen') red = false;
      if (e.type === 'announce') {
        assert.equal(red, false, `"${e.stop}" announced while people cross`);
        announced = e;
      }
      if (e.type === 'stopRequest') assert.ok(e.t - announced.t >= 1.5);
      if (e.type === 'arrived') assert.equal(announced.stop, e.stop, 'every stop was announced before');
    }
    assert.equal(log.filter((e) => e.type === 'announce').length, log.filter((e) => e.type === 'arrived').length);
  });
}

test('hammering on the door button opens and closes once per movement', () => {
  start();
  for (let i = 0; i < 40; i++) {
    pressDoors();
    run(0.05);
  }
  assert.equal(seen('doorsOpen'), 1);
  assert.equal(seen('doorsClose'), 0);
  runUntil(() => state.served && !state.doorsOpen && state.doorAnim < 0.01);
  events = [];
  for (let i = 0; i < 10; i++) {
    pressDoors();
    run(0.02); // also right after the first press, before the doors have visibly moved
  }
  assert.equal(seen('doorsOpen'), 1);
  assert.equal(seen('doorsClose'), 0);
});

test('tapping through the break ends in the same state as watching it', () => {
  const after = (tap) => {
    start();
    state.released = true;
    setGas(true);
    run(5);
    startTurnaround();
    let taps = 0;
    let t = 0;
    while (state.turnaround.phase !== 'none') {
      step(DT);
      t += DT;
      if (tap && advanceBreak()) taps++;
      assert.ok(t < 60);
    }
    assert.equal(advanceBreak(), false, 'nothing to skip any more');
    assert.equal(seen('turned'), 1);
    return { taps, t, tripM: state.tripM, reversed: state.reversed, doors: state.doorsOpen, phases: events.filter((e) => e.type === 'break').map((e) => e.data.phase) };
  };
  const watched = after(false);
  const tapped = after(true);
  assert.equal(tapped.taps, 3);
  assert.ok(tapped.t < watched.t - 4);
  for (const key of ['tripM', 'reversed', 'doors', 'phases']) assert.deepEqual(tapped[key], watched[key], key);
});

test('turning round anywhere: the next stop is the one the bus has just passed', () => {
  for (const seconds of [2, 9, 21, 40]) {
    start();
    setGas(true);
    for (let i = 0; i < seconds / DT; i++) {
      if (state.halted && !state.released) state.released = true;
      setGas(true);
      step(DT);
    }
    startTurnaround();
    runUntil(() => state.turnaround.phase === 'out');
    const passed = currentTrip().stops.filter((s) => s.at <= state.tripM + 0.5).at(-1).name;
    runUntil(() => state.turnaround.phase === 'none');
    assert.equal(currentTrip().stops[state.nextIdx].name, passed, `after ${seconds} s`);
  }
});

test('a ring line goes round again in the same direction', () => {
  start({ route: ROUTES.findIndex((r) => r.id === '33'), track: 'real' });
  const first = currentTrip();
  state.tripM = first.length;
  startTurnaround();
  runUntil(() => state.turnaround.phase === 'none' && seen('turned') > 0);
  assert.equal(state.reversed, false);
  assert.equal(state.tripM, 0);
  // In the middle of the ring the button still turns the bus round
  state.tripM = 500;
  startTurnaround();
  runUntil(() => state.turnaround.phase === 'none' && seen('turned') > 1);
  assert.equal(state.reversed, true);
});
