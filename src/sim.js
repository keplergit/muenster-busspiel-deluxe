/**
 * The driving simulation: pure logic without any DOM, sound or graphics.
 * Everything noteworthy is reported through `emit(type, data)`.
 */
import { hash32, clamp, damp, smoothstep } from './rng.js';
import { currentTrip, getBus, getRoute, state } from './state.js';
import { PEOPLE, WALKER_GROUPS, waitingPeopleFor } from './people.js';
import { ROAD } from './track.js';

const ACCEL = 2.7;
const COAST = 0.8;
const BRAKE = 4.4;
const HARD_BRAKE = 7;
const CURVE_DECEL = 1.75; // comfortable stopping curve of the stop assistant
const CREEP = 2.4;
const DOOR_SECONDS = 0.9;
const ACTOR_SECONDS = 1.9;
const ACTOR_GAP = 0.85;
const MANUAL_TOLERANCE_M = 9;

let emit = () => {};
export const onSimEvent = (fn) => { emit = fn; };

let nextActorId = 1;

/** Speed from which the bus comes to rest smoothly within `d` metres. */
const stoppingCurve = (d) => (d <= 0 ? 0 : Math.max(0.5, Math.sqrt(2 * CURVE_DECEL * d)));

export function getWaiting(idx) {
  if (!state.waiting.has(idx)) {
    const stop = currentTrip().stops[idx];
    state.waiting.set(idx, !stop || stop.isTerminus ? [] : waitingPeopleFor(getRoute().id, stop.name, state.tripNo));
  }
  return state.waiting.get(idx);
}

function placeOnTrip(tripM) {
  const trip = currentTrip();
  state.tripM = clamp(tripM, 0, trip.length);
  const idx = trip.stops.findIndex((st) => st.at >= state.tripM - 0.5);
  state.nextIdx = idx < 0 ? trip.stops.length - 1 : idx;
  state.halted = Math.abs(trip.stops[state.nextIdx].at - state.tripM) <= 0.5;
  state.served = false;
  state.released = !state.halted;
  state.gasNudges = 0;
  state.announcedIdx = state.nextIdx;
  state.stopRequested = false;
  state.service = null;
  state.doorActors = [];
  state.waiting = new Map();
  const cIdx = trip.crossings.findIndex((c) => c.at > state.tripM + 2);
  state.crossing = { idx: cIdx < 0 ? trip.crossings.length : cIdx, phase: 'green', timer: 0, progress: 0, group: state.crossing.group };
  state.lat = state.halted ? ROAD.kerbLane : ROAD.lane;
  state.yawOff = 0;
}

/** Start the chosen line from its first stop. */
export function resetTrip() {
  state.reversed = false;
  state.tripNo++;
  state.speedMs = 0;
  state.accelMs2 = 0;
  state.gas = false;
  state.brake = false;
  state.doorsOpen = false;
  state.doorAnim = 0;
  state.kneel = 0;
  state.turnaround.phase = 'none';
  state.turnaround.timer = 0;
  state.aboard = [PEOPLE[3], PEOPLE[7]];
  placeOnTrip(0);
}

// ---------------------------------------------------------------- controls

export function setGas(on) {
  if (on === state.gas) return;
  state.gas = on;
  if (!on || state.turnaround.phase !== 'none') return;
  if (state.doorsOpen) {
    if (state.service) emit('gasBlocked', 'boarding');
    else closeDoors();
  } else if (state.halted && !state.released) {
    // Nobody is forced to open the doors, but the first presses are a friendly reminder.
    state.gasNudges++;
    if (!state.assist || state.gasNudges >= 3) state.released = true;
    else emit('gasBlocked', 'doors');
  }
}

export function setBrake(on) {
  state.brake = on;
}

export function pressDoors() {
  if (state.turnaround.phase !== 'none') return;
  if (state.doorsOpen ? state.doorAnim < 0.95 : state.doorAnim > 0.05) return; // still moving: hammering on the button changes nothing
  if (state.speedMs > 0.3) {
    emit('doorsBlocked');
  } else if (!state.doorsOpen) {
    openDoors();
  } else if (state.service) {
    emit('doorsWait');
  } else {
    closeDoors();
  }
}

function openDoors() {
  if (state.doorsOpen) return;
  state.speedMs = 0;
  state.doorsOpen = true;
  emit('doorsOpen');
  if (state.halted && !state.served) startService();
}

function closeDoors() {
  if (!state.doorsOpen) return;
  state.doorsOpen = false;
  emit('doorsClose');
}

// ---------------------------------------------------------------- passengers

function startService() {
  const stop = currentTrip().stops[state.nextIdx];
  const waiting = getWaiting(state.nextIdx);
  let leaving = state.stopRequested ? 1 : 0;
  leaving = Math.max(leaving, state.aboard.length + waiting.length - getBus().seats);
  if (stop.isTerminus) leaving = state.aboard.length;
  leaving = clamp(leaving, 0, state.aboard.length);

  const queue = [];
  for (let i = 0; i < leaving; i++) queue.push('alight');
  for (let i = 0; i < waiting.length; i++) queue.push('board');
  state.service = { queue, timer: DOOR_SECONDS, boarded: 0, alighted: 0, doneFor: 0, finished: false };
  state.stopRequested = false;
}

function stepService(dt) {
  const sv = state.service;
  if (!sv) return;
  if (sv.queue.length) {
    sv.timer -= dt;
    if (sv.timer <= 0) {
      const kind = sv.queue.shift();
      const spec = kind === 'alight' ? state.aboard.shift() : getWaiting(state.nextIdx).shift();
      if (spec) state.doorActors.push({ id: nextActorId++, kind, spec, progress: 0 });
      // Let everybody get off before the first one gets on.
      sv.timer = kind === 'alight' && sv.queue[0] === 'board' ? ACTOR_SECONDS * 0.7 : ACTOR_GAP;
    }
  } else if (!state.doorActors.length) {
    if (!sv.finished) {
      sv.finished = true;
      state.served = true;
      emit('served', { boarded: sv.boarded, alighted: sv.alighted, stop: currentTrip().stops[state.nextIdx] });
    }
    sv.doneFor += dt;
    if (sv.doneFor > 1.1) {
      state.service = null;
      state.released = true;
      if (currentTrip().stops[state.nextIdx].isTerminus) startTurnaround();
      else closeDoors();
    }
  }
}

function stepActors(dt) {
  for (let i = state.doorActors.length - 1; i >= 0; i--) {
    const a = state.doorActors[i];
    a.progress += dt / ACTOR_SECONDS;
    if (a.progress < 1) continue;
    state.doorActors.splice(i, 1);
    if (a.kind === 'board') {
      state.aboard.push(a.spec);
      if (state.service) emit('boarded', ++state.service.boarded);
    } else if (state.service) {
      state.service.alighted++;
    }
  }
}

// ---------------------------------------------------------------- pedestrian light

function stepCrossing(dt) {
  const c = state.crossing;
  const target = currentTrip().crossings[c.idx];
  if (!target) return;
  const d = target.at - state.tripM;
  c.timer += dt;
  const go = (phase) => {
    c.phase = phase;
    c.timer = 0;
  };

  if (c.phase === 'green') {
    if (d < 52) go('yellow');
  } else if (c.phase === 'yellow') {
    if (c.timer > 1) {
      go('red');
      c.progress = 0;
      emit('lightRed', WALKER_GROUPS[c.group % WALKER_GROUPS.length]);
    }
  } else if (c.phase === 'red') {
    // People only start walking once the bus is close, so the child never misses it.
    if (d < 12 && c.timer > 0.6) c.progress += dt / 6.5;
    if (c.progress >= 1) go('redyellow');
  } else if (c.phase === 'redyellow' && c.timer > 0.9) {
    c.group++;
    c.idx++;
    c.progress = 0;
    go('green');
    emit('lightGreen');
  }
}

/** Light shown at a crossing: only the one right ahead ever changes. */
export const crossingPhase = (idx) => (idx === state.crossing.idx ? state.crossing.phase : 'green');

const mustHoldAtLight = () => state.crossing.phase !== 'green';

// ---------------------------------------------------------------- driving

function stepDriving(dt) {
  const trip = currentTrip();
  const stop = trip.stops[state.nextIdx];
  const toStop = stop.at - state.tripM;
  const v0 = state.speedMs;
  let v = v0;

  const canMove = !state.doorsOpen && state.doorAnim < 0.03 && !(state.halted && !state.released);
  let limit = canMove ? state.maxSpeedMs : 0;
  let creep = 0;

  // Leave a stop: from now on the next one counts.
  if (state.halted && canMove && state.gas && !stop.isTerminus) {
    const served = state.served;
    state.halted = false;
    state.nextIdx++;
    state.served = false;
    state.released = false;
    state.gasNudges = 0;
    emit('departed', { served });
    return;
  }

  const autoStop = state.assist || stop.isTerminus;
  if (autoStop && !state.halted) {
    const curve = stoppingCurve(toStop);
    limit = Math.min(limit, curve);
    if (toStop < 30 && v > 0.4) creep = Math.min(curve, CREEP);
  }
  if (mustHoldAtLight()) {
    const target = trip.crossings[state.crossing.idx];
    const d = target.at - state.tripM;
    const curve = stoppingCurve(d);
    limit = Math.min(limit, curve);
    if (d < 20 && v > 0.4) creep = Math.min(curve, CREEP);
    if (d <= 0.05) limit = 0;
  }

  if (state.brake) v = Math.max(Math.min(creep, v), v - BRAKE * dt);
  else if (state.gas && canMove) v += ACCEL * (1 - 0.55 * (v / state.maxSpeedMs)) * dt;
  else v = Math.max(Math.min(creep, v), v - COAST * dt);

  if (v > limit) v = Math.max(limit, v - HARD_BRAKE * dt);
  if (v < v0 && v < 0.03) v = 0; // only when slowing down, otherwise 120 Hz displays never get going

  state.speedMs = v;
  state.accelMs2 += ((v - v0) / dt - state.accelMs2) * damp(6, dt);
  state.tripM = Math.min(trip.length, state.tripM + v * dt);
  state.odoM += v * dt;
  if (v0 > 1 && v === 0) emit('standstill');

  // Arrived?
  if (!state.halted) {
    const d = stop.at - state.tripM;
    const there = autoStop ? d <= 0.12 : v === 0 && Math.abs(d) <= MANUAL_TOLERANCE_M;
    if (there) {
      if (autoStop) state.tripM = stop.at;
      state.speedMs = 0;
      state.halted = true;
      state.served = false;
      state.released = false;
      state.gasNudges = 0;
      emit('arrived', stop);
    } else if (d < -MANUAL_TOLERANCE_M - 3) {
      state.nextIdx++;
      state.stopRequested = false;
      emit('missed', stop);
    }
  }

  // Announce the next stop half way, then somebody presses the stop button.
  // A pedestrian light before the stop comes first, otherwise "Rot!" and "Nächster Halt" would fight each other.
  if (!state.halted && state.speedMs > 1) {
    const from = state.nextIdx > 0 ? trip.stops[state.nextIdx - 1].at : 0;
    const target = trip.stops[state.nextIdx];
    const progress = (state.tripM - from) / Math.max(1, target.at - from);
    const light = trip.crossings[state.crossing.idx];
    const lightFirst = Boolean(light && light.at < target.at);
    const calm = !lightFirst && (state.crossing.idx === 0 || state.crossing.timer > 1.6);
    if (((progress > 0.42 && calm) || (progress > 0.8 && !lightFirst)) && state.announcedIdx < state.nextIdx) {
      state.announcedIdx = state.nextIdx;
      state.announcedAt = state.time;
      emit('announce', target);
    }
    if (progress > 0.6 && state.announcedIdx === state.nextIdx && state.time - state.announcedAt > 1.5 && !state.stopRequested && !target.isTerminus && state.aboard.length > 1
      && hash32(state.tripNo, state.nextIdx) % 4 !== 0) {
      state.stopRequested = true;
      emit('stopRequest');
    }
  }

  if (getBus().isElectric && v > 0.5) state.batteryPct = Math.max(15, state.batteryPct - dt * 0.12);
}

/** Own lane, pulling in to the kerb at stops; the steering wheel only moves the bus within its lane. */
function stepLateral(dt) {
  const { stops } = currentTrip();
  let kerb = 0;
  for (const i of [state.nextIdx - 1, state.nextIdx]) {
    const st = stops[i];
    if (!st) continue;
    const d = st.at - state.tripM;
    kerb = Math.max(kerb, d >= 0 ? 1 - smoothstep(5, 28, d) : 1 - smoothstep(3, 22, -d));
  }
  const want = clamp(ROAD.lane + kerb * (ROAD.kerbLane - ROAD.lane) + state.steerInput * 1.1, 1.7, ROAD.kerbLane);
  const maxStep = Math.min(2.2, state.speedMs * 0.32) * dt;
  const step = clamp((want - state.lat) * damp(3.2, dt), -maxStep, maxStep);
  state.lat += step;
  const yaw = state.speedMs > 0.3 ? clamp(-step / dt / Math.max(4, state.speedMs), -0.16, 0.16) : 0;
  state.yawOff += (yaw - state.yawOff) * damp(5, dt);
}

// ---------------------------------------------------------------- end of the line

const PHASE_SECONDS = { out: 2.4, break: 3.4, return: 2.4, turn: 2.6 };

export function startTurnaround() {
  const ta = state.turnaround;
  if (ta.phase !== 'none') return;
  state.gas = false;
  state.brake = false;
  state.service = null;
  ta.breakKind = ta.breakKind === 'pee' ? 'drink' : 'pee';
  ta.swapped = false;
  // A ring line has no end: after the break it goes round once more.
  ta.round = Boolean(getRoute().isRing) && currentTrip().length - state.tripM < 1;
  setPhase(state.speedMs > 0.05 ? 'stopping' : 'out');
}

function setPhase(phase) {
  const ta = state.turnaround;
  ta.phase = phase;
  ta.timer = 0;
  if (phase === 'out') openDoors();
  if (phase === 'turn') closeDoors();
  emit('break', { phase, kind: ta.breakKind, round: ta.round });
}

function stepTurnaround(dt) {
  const ta = state.turnaround;
  ta.timer += dt;
  if (ta.phase === 'stopping') {
    state.speedMs = Math.max(0, state.speedMs - BRAKE * dt);
    state.tripM = Math.min(currentTrip().length, state.tripM + state.speedMs * dt);
    state.odoM += state.speedMs * dt;
    if (state.speedMs === 0) setPhase('out');
    return;
  }
  state.speedMs = 0;
  state.accelMs2 *= 1 - damp(6, dt);
  if (ta.phase === 'turn' && !ta.swapped && ta.timer > PHASE_SECONDS.turn / 2) {
    // The screen is covered right now: put the bus on the other side of the road.
    ta.swapped = true;
    const { length } = currentTrip();
    if (!ta.round) state.reversed = !state.reversed;
    state.tripNo++;
    placeOnTrip(length - state.tripM);
    emit('turned');
  }
  if (ta.timer < PHASE_SECONDS[ta.phase]) return;
  if (ta.phase === 'out') setPhase('break');
  else if (ta.phase === 'break') setPhase('return');
  else if (ta.phase === 'return') setPhase('turn');
  else setPhase('none');
}

/** A tap during the break: on to the next picture. Turning round itself is always shown completely. */
export function advanceBreak() {
  const ta = state.turnaround;
  if (!['out', 'break', 'return'].includes(ta.phase) || ta.timer < 0.5) return false;
  setPhase({ out: 'break', break: 'return', return: 'turn' }[ta.phase]);
  return true;
}

export const breakProgress = () => clamp(state.turnaround.timer / (PHASE_SECONDS[state.turnaround.phase] || 1), 0, 1);

// ---------------------------------------------------------------- main step

export function step(dt) {
  state.time += dt;
  state.tick = state.time * 60;
  state.honkFlash = Math.max(0, state.honkFlash - dt * 60);
  if (state.rain) state.wiperAngle += dt * 3.8;

  const door = state.doorsOpen ? 1 : 0;
  state.doorAnim += clamp(door - state.doorAnim, -dt / DOOR_SECONDS, dt / DOOR_SECONDS);
  state.kneel += ((state.doorsOpen && state.halted ? 1 : 0) - state.kneel) * damp(3, dt);

  if (state.mode === 'depot') return;

  if (state.turnaround.phase !== 'none') {
    stepTurnaround(dt);
  } else {
    stepDriving(dt);
    stepCrossing(dt);
    stepLateral(dt);
    // At the terminus nobody has to wait for ever.
    const stop = currentTrip().stops[state.nextIdx];
    if (stop.isTerminus && state.halted && !state.doorsOpen && !state.served) {
      state.terminusWait = (state.terminusWait || 0) + dt;
      if (state.terminusWait > 6) openDoors();
    } else {
      state.terminusWait = 0;
    }
  }
  stepService(dt);
  stepActors(dt);
}

/** Indicators: the button switches on both sides, otherwise the bus signals like a real driver would. */
export function blinkers() {
  if (state.time % 0.76 > 0.4) return { left: false, right: false };
  if (state.blinker || (state.turnaround.phase !== 'none' && state.turnaround.phase !== 'stopping')) return { left: true, right: true };
  if (state.speedMs < 0.3 && !state.halted) return { left: false, right: false };
  const { stops } = currentTrip();
  const toNext = stops[state.nextIdx].at - state.tripM;
  const sinceLast = state.nextIdx > 0 ? state.tripM - stops[state.nextIdx - 1].at : 99;
  return { left: !state.halted && sinceLast < 14, right: state.halted ? state.doorsOpen : toNext < 38 };
}

/** What should the child press next? 'gas' | 'doors' | 'brake' | 'wait' | null */
export function getHint() {
  if (state.mode === 'depot' || state.turnaround.phase !== 'none') return null;
  if (state.service) return 'wait';
  if (state.doorsOpen) return 'gas';
  if (state.halted && !state.served && !state.released) return 'doors';
  if (state.speedMs < 0.3) {
    const c = currentTrip().crossings[state.crossing.idx];
    if (c && mustHoldAtLight() && c.at - state.tripM < 4) return 'wait';
    return state.gas ? null : 'gas';
  }
  if (!state.assist) {
    const d = currentTrip().stops[state.nextIdx].at - state.tripM;
    if (d < (state.speedMs * state.speedMs) / (2 * BRAKE) + 8 && d > 0) return 'brake';
  }
  return null;
}
