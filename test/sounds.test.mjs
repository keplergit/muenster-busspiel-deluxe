import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { LEAD, LOOPS, nearness, SIREN_PITCH, SOUND_NAMES, SOUNDS } from '../src/sounds.js';

const read = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const SFX = new URL('../public/audio/sfx/', import.meta.url);
const KBPS = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];

/** Length of an MP3 file (MPEG-1 layer III, 44.1 kHz) in seconds, frame by frame. */
function mp3Seconds(name) {
  const b = fs.readFileSync(new URL(`${name}.mp3`, SFX));
  let i = b.toString('latin1', 0, 3) === 'ID3' ? 10 + ((b[6] << 21) | (b[7] << 14) | (b[8] << 7) | b[9]) : 0;
  let frames = 0;
  while (i + 4 < b.length && b[i] === 0xff && (b[i + 1] & 0xfe) === 0xfa) {
    frames++;
    i += Math.floor((144000 * KBPS[b[i + 2] >> 4]) / 44100) + ((b[i + 2] >> 1) & 1);
  }
  return (frames * 1152) / 44100;
}

test('sounds are never spoken: no clip contains a sound word', () => {
  const words = /\b(ta+t[uüi]+\w*|tat[uü]ta\w*|blubb?\w*|brumm\w*|quak\w*|quiets\w*|m+h+|hm+|ups\w*|hui|piep\w*|ding|dong|zisch\w*|wusch|platsch|tr[öo]+t\w*|tu+t|bing|kl[ai]ck\w*|wau|miau|m[uü]+h|schl[uü]rf\w*|hatschi|puh|gluck\w*|plopp?|bumm?|peng|klingeling|ring|rumms|ratter\w*|tut)\b/i;
  const { clips, stops } = JSON.parse(read('public/audio/voice/manifest.json'));
  const names = new Set(Object.values(stops).flatMap((ids) => Object.values(ids))); // "Orléans-Ring" is a street, not a bell
  for (const old of ['Tatütata! Die Polizei kommt!', 'Blubb blubb!', 'Mmmh, lecker!', 'Ups, vorbei!']) assert.match(old, words);
  for (const [id, { text }] of Object.entries(clips)) if (!names.has(id)) assert.doesNotMatch(text, words, id);
  assert.doesNotMatch(read('src/main.js'), /toast\([`'"][^`'"]*(Tatü|Ups|Blubb|Brumm|Quak)/);
});

test('every sound has its recording, and no recording lies around unused', () => {
  assert.deepEqual(fs.readdirSync(SFX).sort(), SOUND_NAMES.map((n) => `${n}.mp3`).sort());
  for (const n of SOUND_NAMES) assert.ok(mp3Seconds(n) > 0.08, n);
  const code = read('src/audio.js');
  const used = [...code.matchAll(/this\.(?:play|loop)\(([^)]*)/g)].flatMap((m) => [...m[1].matchAll(/'(\w+)'/g)].map((x) => x[1]));
  assert.deepEqual([...new Set(used)].sort(), [...SOUND_NAMES].sort());
  for (const [n, v] of Object.entries(SOUNDS)) assert.ok(v > 0 && v <= 1, n);
});

test('endless sounds are long enough to repeat without a gap', () => {
  for (const [n, len] of Object.entries(LOOPS)) {
    const s = mp3Seconds(n);
    assert.ok(s >= len + 2 * LEAD && s < len + 2 * LEAD + 0.12, `${n}: ${s.toFixed(2)} s`);
  }
});

test('the game only asks for sounds which exist', () => {
  const code = read('src/audio.js');
  for (const [, name] of read('src/main.js').matchAll(/\baudio\.(\w+)\(/g)) assert.match(code, new RegExp(`^  ${name}\\(`, 'm'), name);
});

test('the original of every recording is kept', () => {
  const ids = new Set([...read('scripts/process_sounds.py').matchAll(/load\("(\w+)"/g)].map((m) => `${m[1]}.mp3`));
  assert.deepEqual(fs.readdirSync(new URL('../art/sounds/', import.meta.url)).filter((f) => f.endsWith('.mp3')).sort(), [...ids].sort());
});

test('a siren gets louder as it comes closer', () => {
  assert.equal(nearness(130, 130), 0);
  assert.equal(nearness(-500, 130), 0);
  assert.equal(nearness(0, 130), 1);
  assert.ok(nearness(20, 130) > nearness(60, 130));
  assert.deepEqual(Object.keys(SIREN_PITCH).sort(), ['ambulance', 'fire', 'police']);
});
