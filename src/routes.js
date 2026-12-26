/**
 * The lines of the game. Stops, their order and the destination on the display are the real ones of the
 * Stadtwerke Münster (src/routeData.js, made by scripts/process_gtfs.py); here is only what the game adds.
 */
import { ROUTE_DATA } from './routeData.js';

const LINES = [
  { id: '16', name: 'Kinderhaus Brüningheide – Hauptbahnhof – Mecklenbeck', color: '#0077b6' },
  { id: '9', name: 'Sprakel – Kinderhaus – Hauptbahnhof – Hiltrup', color: '#d97706' },
  { id: '15', name: 'Kinderhaus Brüningheide – Hauptbahnhof – Albachten', color: '#16a34a' },
  { id: '17', name: 'Kinderhaus Schulzentrum – Hauptbahnhof – Krögerweg', color: '#7c3aed' },
  { id: '8', name: 'Coerde – Hauptbahnhof – Wolbeck', color: '#ea580c' },
  { id: '6', name: 'Coerde – Hauptbahnhof – Hiltrup', color: '#0d9488' },
  { id: 'N81', name: 'NachtBus Kinderhaus – Hauptbahnhof – Hiltrup', color: '#312e81', isNightRoute: true },
  { id: '33', name: 'Ringlinie ↺ (gegen den Uhrzeigersinn)', color: '#e11d48', isRing: true },
  { id: '34', name: 'Ringlinie ↻ (im Uhrzeigersinn)', color: '#be123c', isRing: true }
];

/** `places`: [stop on the way there, stop on the way back] in the order of the way there; null = the bus passes without a stop. */
export const ROUTES = LINES.map((line) => {
  const { stops, dest } = ROUTE_DATA[line.id];
  return { ...line, num: line.id, shortDest: dest[0], dest, places: stops.map((st) => (Array.isArray(st) ? st : [st, st])) };
});

/** All lengths in metres. The front section (with the front door) is identical for every bus. */
export const BUS_TYPES = {
  ebus: { id: 'ebus', label: 'E-Bus', isElectric: true, isGelenk: false, lengthM: 12, seats: 10 },
  gelenk: { id: 'gelenk', label: 'Gelenkbus', isElectric: false, isGelenk: true, lengthM: 18, seats: 14 },
  solo: { id: 'solo', label: 'Solo-Bus', isElectric: false, isGelenk: false, lengthM: 12, seats: 10 }
};
