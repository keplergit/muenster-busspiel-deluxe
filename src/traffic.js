/**
 * Oncoming traffic, emergency vehicles and cyclists, shared by all views.
 * `rel` = metres ahead of the player's bus (negative = behind it).
 */
import { clamp, damp } from './rng.js';
import { CROSSING_GAP_M } from './track.js';
import { currentTrip, state } from './state.js';
import { isWinter } from './visualStyle.js';

const CAR_COLORS = ['#c81e2b', '#1d4ed8', '#9ca3af', '#15803d', '#eab308', '#f1f5f9', '#1f2937', '#0e7490'];
const NORMAL_POOL = ['car', 'car', 'truck', 'car', 'bus', 'car', 'garbage', 'car'];
const EMERGENCY_CYCLE = ['fire', 'ambulance', 'police'];
export const VEHICLE_LENGTH = { car: 4.4, truck: 8.2, bus: 12, garbage: 8.4, plough: 8.8, fire: 8.4, ambulance: 6.6, police: 5.2 };
const SPAWN_AT = 185;
const REMOVE_AT = -70;

let nextId = 1;
let normalTimer;
let emergencyTimer;
let emergencyIndex = 0;

export const trafficVehicles = [];
export const cyclists = [];

export function resetTraffic() {
  trafficVehicles.length = 0;
  normalTimer = 1;
  emergencyTimer = 26;
  cyclists.length = 0;
  cyclists.push(
    { id: 1, rel: 34, dir: 1, v: 0, color: '#f97316', helmet: '#facc15', phase: 0 },
    { id: 2, rel: 88, dir: -1, v: 0, color: '#8b5cf6', helmet: '#ef4444', phase: 1 },
    { id: 3, rel: -24, dir: 1, v: 0, color: '#0ea5e9', helmet: '#f8fafc', phase: 2 }
  );
}
resetTraffic();

function spawn(type) {
  const id = nextId++;
  const isEmergency = EMERGENCY_CYCLE.includes(type);
  const cruise = isEmergency ? 17 : ['truck', 'garbage', 'plough'].includes(type) ? 9.5 : 11.5;
  trafficVehicles.push({
    id,
    type,
    isEmergency,
    color: type === 'truck' ? (id % 2 ? '#e2e8f0' : '#0369a1') : CAR_COLORS[id % CAR_COLORS.length],
    lineNum: ['9', '15', '16', '17', '33', '8'][id % 6],
    rel: SPAWN_AT,
    cruise,
    v: cruise,
    lat: 2.75, // metres left of the centre line (its own right-hand lane)
    odo: 0,
    announced: false
  });
}

export function updateTraffic(dt, onEmergency) {
  const playerV = state.speedMs;
  normalTimer -= dt;
  emergencyTimer -= dt;
  const last = trafficVehicles[trafficVehicles.length - 1];
  const free = !last || last.rel < SPAWN_AT - 24;
  if (emergencyTimer <= 0 && free) {
    spawn(EMERGENCY_CYCLE[emergencyIndex++ % EMERGENCY_CYCLE.length]);
    emergencyTimer = 58 + Math.random() * 10;
  } else if (normalTimer <= 0 && free && trafficVehicles.length < 6) {
    const type = NORMAL_POOL[nextId % NORMAL_POOL.length];
    // In winter the snowplough comes instead of the dustcart, and the first one very soon
    spawn(isWinter(state.visualStyle) && (type === 'garbage' || type === 'truck') ? 'plough' : type);
    normalTimer = 4 + Math.random() * 5;
  }

  const red = state.crossing.phase === 'red' || state.crossing.phase === 'yellow';
  const target = currentTrip().crossings[state.crossing.idx];
  const zebraRel = red && target ? target.at + CROSSING_GAP_M - state.tripM : null;

  for (const v of trafficVehicles) {
    let limit = v.cruise;
    const half = VEHICLE_LENGTH[v.type] / 2;
    if (zebraRel !== null) {
      const gap = v.rel - half - (zebraRel + 3.4);
      if (gap > -1) limit = Math.min(limit, Math.sqrt(2 * 2.6 * Math.max(0, gap)));
    }
    let wantLat = v.isEmergency ? 1.55 : 2.75;
    for (const o of trafficVehicles) {
      if (o === v) continue;
      const gap = v.rel - o.rel - half - VEHICLE_LENGTH[o.type] / 2; // > 0: `o` drives in front of `v`
      if (!v.isEmergency && !o.isEmergency && gap > -2 && gap < 40) {
        limit = Math.min(limit, Math.max(0, o.v + (gap - 5) * 0.6));
      }
      // Rettungsgasse: pull over while an emergency vehicle comes from behind.
      if (!v.isEmergency && o.isEmergency && o.rel > v.rel - 14 && o.rel < v.rel + 48) {
        wantLat = 4.15;
        limit = Math.min(limit, 5);
      }
    }
    v.v += clamp(limit - v.v, -7 * dt, 2.6 * dt);
    v.v = Math.max(0, v.v);
    v.lat += (wantLat - v.lat) * damp(1.8, dt);
    v.odo += v.v * dt;
    v.rel -= (playerV + v.v) * dt;
    if (v.isEmergency && !v.announced && v.rel < 120) {
      v.announced = true;
      onEmergency?.(v);
    }
  }
  for (let i = trafficVehicles.length - 1; i >= 0; i--) {
    if (trafficVehicles[i].rel < REMOVE_AT) trafficVehicles.splice(i, 1);
  }

  for (const c of cyclists) {
    let want = 4.6;
    const blockedByPeople = c.dir > 0 && (state.service || state.doorActors.length) && c.rel > -15 && c.rel < -3;
    const toZebra = zebraRel === null ? -1 : (zebraRel - c.rel) * c.dir;
    if (blockedByPeople || (toZebra > 2.5 && toZebra < 8)) want = 0;
    c.v += (want - c.v) * damp(3, dt);
    c.phase += c.v * dt * 1.5;
    c.rel += (c.v * c.dir - playerV) * dt;
    if (c.rel < -75) c.rel = 150 + Math.random() * 40;
    else if (c.rel > 200) c.rel = -60;
  }
}

/** The emergency vehicle to hear right now, if any. */
/** The closest vehicle of this type, e.g. to hear it. */
export const closest = (type) => trafficVehicles.filter((v) => v.type === type).sort((a, b) => Math.abs(a.rel) - Math.abs(b.rel))[0] || null;
export const activeSiren = () => trafficVehicles.find((v) => v.isEmergency && v.rel < 130 && v.rel > -60) || null;
