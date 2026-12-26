/**
 * Real recordings (public/audio/sfx/<name>.mp3, made by scripts/process_sounds.py) and how loud the game plays them.
 * Sound words are never spoken: an engine is an engine, a duck is a duck.
 */
export const SOUNDS = {
  // One after the other as they are needed
  horn: 0.6,
  brake: 0.3,
  doors_open: 0.65,
  doors_close: 0.65,
  bell: 0.6,
  gong: 0.65,
  tick_on: 0.45,
  tick_off: 0.45,
  sparkle: 0.7,
  applause: 0.5,
  quack: 0.55,
  flush: 0.5,
  cocoa: 0.6,
  wash: 0.7,
  wrench: 0.6,
  spin: 0.6
};

/** Endless sounds: seconds until they repeat. The files carry LEAD more at both ends, so the seam cannot be heard. */
export const LOOPS = { siren: 1.48, diesel: 4, garbage: 4, rain: 9 };
export const LEAD = 0.15;

/** All of them, the most urgent ones first. */
export const SOUND_NAMES = [...new Set(['horn', 'tick_on', 'tick_off', 'doors_open', 'doors_close', 'gong', 'diesel', ...Object.keys(SOUNDS), ...Object.keys(LOOPS)])];

/** Emergency vehicles have the same horn, but every one sounds a little different. */
export const SIREN_PITCH = { fire: 0.94, ambulance: 1, police: 1.06 };

/** Loudness of something `rel` metres ahead (or behind, negative) which can be heard over `range` metres. */
export const nearness = (rel, range) => Math.max(0, 1 - Math.abs(rel) / range) ** 2;
