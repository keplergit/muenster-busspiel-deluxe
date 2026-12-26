/**
 * Sound effects are real recordings (public/audio/sfx, see sounds.js); only the electric motor, the tyres on the road and
 * the little tones of the buttons are synthesised. The voice consists of recorded clips (public/audio/voice).
 *
 *   engine, rain, siren -> bed --+
 *   effects ---------------> fx -+-> master -> limiter -> speakers (gentle on small ears)
 *   voice clips ------> voiceBus ------------^   ("Geräusche" and "Stimme" are independent of each other)
 */
import { createVoiceQueue } from './voiceQueue.js';
import { LEAD, LOOPS, SIREN_PITCH, SOUNDS, SOUND_NAMES, nearness } from './sounds.js';

const VOICE_URL = './public/audio/voice/';
const SFX_URL = './public/audio/sfx/';
const TOO_LATE_MS = 350; // a sound that was not ready in time stays away: a horn long after the tap would confuse
const MAX_DECODED = 40; // all clips decoded would take about 170 MB
const MAX_DOWNLOADS = 3;
const RETRY_MS = 30000;
const LOUDNESS = 0.11; // every clip is brought to this RMS

/** Where does the voice begin and end? The recordings carry about 0.2 s of silence before and 0.9 s after the words. */
export function trimClip(data, rate) {
  const step = Math.max(1, Math.round(rate / 2000));
  let a = 0;
  let b = data.length - 1;
  while (a < b && Math.abs(data[a]) < 0.01) a += 1;
  while (b > a && Math.abs(data[b]) < 0.01) b -= 1;
  let sum = 0;
  let n = 0;
  for (let i = a; i < b; i += step, n++) sum += data[i] * data[i];
  const from = Math.max(0, a / rate - 0.015);
  const to = Math.min(data.length / rate, b / rate + 0.04);
  const rms = Math.sqrt(sum / Math.max(1, n));
  return { offset: from, duration: Math.max(0.05, to - from), gain: Math.min(1.5, Math.max(0.7, LOUDNESS / (rms || LOUDNESS))) };
}

class BusAudio {
  constructor() {
    this.ctx = null;
    this.engine = null;
    this.samples = new Map(); // name -> promise of the recording, null if it is not available
    this.running = new Map(); // name -> { src, g } of what is playing right now
    this.played = []; // the last sounds, for tests and debugging
    this.soundOn = true;
    this.voiceOn = true;
    this.clips = new Map(); // id -> { state: 'waiting' | 'loading' | 'loaded' | 'failed', bytes, failedAt }
    this.decoded = new Map(); // id -> { buffer, offset, duration, gain }, oldest first
    this.wanted = []; // still to be downloaded
    this.downloads = 0;
    this.playing = null;
    this.spoken = []; // the last clips, for tests and debugging
    this.queue = createVoiceQueue({
      now: () => performance.now(),
      start: (id) => this._startClip(id),
      fadeOut: (ms) => this._fadeClip(ms)
    });
  }

  /** Browsers only allow sound after the first touch, so this is called from every button. */
  ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try {
        // iPhone and iPad: play even if the mute switch is on, like a video would.
        if (navigator.audioSession) navigator.audioSession.type = 'playback';
      } catch {
        // Not supported: the game then follows the mute switch.
      }
      const ctx = new AC();
      this.ctx = ctx;
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -14;
      limiter.ratio.value = 8;
      limiter.connect(ctx.destination);
      this.master = ctx.createGain();
      this.master.gain.value = this.soundOn ? 0.9 : 0;
      this.master.connect(limiter);
      this.voiceBus = ctx.createGain();
      this.voiceBus.gain.value = 1.25;
      this.voiceBus.connect(limiter);
      this.fx = ctx.createGain();
      this.fx.connect(this.master);
      this.bed = ctx.createGain(); // engine + ambience, gets quieter while somebody speaks
      this.bed.connect(this.master);

      const len = ctx.sampleRate * 2;
      this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.loadSounds();
    }
    // Also 'interrupted' (iOS, after a phone call) has to be woken up again.
    if (this.ctx.state !== 'running' && !document.hidden) this.ctx.resume().catch(() => {});
    return this.ctx;
  }

  setSound(on) {
    this.soundOn = on;
    if (this.ctx) this.master.gain.setTargetAtTime(on ? 0.9 : 0, this.ctx.currentTime, 0.05);
  }

  setVoice(on) {
    this.voiceOn = on;
    if (!on) this.queue.clear();
  }

  /** Home button or locked screen: be completely silent. */
  pause() {
    this.queue.clear();
    this.ctx?.suspend().catch(() => {});
  }

  resume() {
    this.ctx?.resume().catch(() => {});
  }

  // -------------------------------------------------------------- recordings

  /** Downloads all recordings, and unpacks them as soon as sound is allowed. */
  loadSounds() {
    this.sfxBytes ||= new Map();
    for (const name of SOUND_NAMES) {
      if (!this.sfxBytes.has(name)) {
        this.sfxBytes.set(name, fetch(`${SFX_URL}${name}.mp3`)
          .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(r.status))))
          .catch(() => {
            this.sfxBytes.delete(name); // offline for a moment: play() asks again
            this.samples.delete(name);
            return null;
          }));
      }
      if (!this.ctx || this.samples.has(name)) continue;
      const entry = { buffer: null };
      this.samples.set(name, entry);
      entry.ready = this.sfxBytes.get(name)
        .then((bytes) => bytes && new Promise((ok, no) => { this.ctx.decodeAudioData(bytes, ok, no)?.catch(no); }))
        .then((buffer) => { entry.buffer = buffer; })
        .catch(() => {}); // the pictures still explain everything
    }
  }

  /** Plays a recording once. Playing it again restarts it, so hammering on the horn does not pile up. */
  play(name, { delay = 0, vol = 1, rate = 1 } = {}) {
    const ctx = this.ensure();
    if (!ctx) return;
    if (!this.samples.has(name)) this.loadSounds();
    const entry = this.samples.get(name);
    if (!entry.buffer) {
      const asked = performance.now();
      entry.ready.then(() => { if (entry.buffer && performance.now() - asked < TOO_LATE_MS) this.play(name, { delay, vol, rate }); });
      return;
    }
    this.stop(name, 0.03);
    const src = ctx.createBufferSource();
    const g = ctx.createGain();
    src.buffer = entry.buffer;
    src.playbackRate.value = rate;
    g.gain.value = SOUNDS[name] * vol;
    src.connect(g).connect(this.fx);
    src.start(ctx.currentTime + delay);
    const mine = { src, g };
    this.running.set(name, mine);
    src.onended = () => {
      g.disconnect();
      if (this.running.get(name) === mine) this.running.delete(name);
    };
    this.played.push(name);
    if (this.played.length > 200) this.played.shift();
  }

  /** Fades a recording out. */
  stop(name, seconds = 0.3) {
    const r = this.running.get(name);
    if (!r) return;
    const t = this.ctx.currentTime;
    r.g.gain.setTargetAtTime(0, t, seconds / 4);
    r.src.stop(t + seconds);
    this.running.delete(name);
  }

  /** Endless recording: silent until its volume is set, and only running while it can be heard. */
  loop(name, vol, rate = 1, ease = 0.1) {
    const t = this.ctx.currentTime;
    let r = this.running.get(name);
    if (!r) {
      const buffer = this.samples.get(name)?.buffer;
      if (vol < 0.001 || !buffer) return;
      const src = this.ctx.createBufferSource();
      const g = this.ctx.createGain();
      src.buffer = buffer;
      src.loop = true;
      src.loopStart = LEAD;
      src.loopEnd = LEAD + LOOPS[name];
      src.playbackRate.value = rate;
      g.gain.value = 0;
      src.connect(g).connect(this.bed);
      src.start(t, LEAD);
      src.onended = () => g.disconnect();
      r = { src, g };
      this.running.set(name, r);
    }
    if (vol < 0.001) {
      this.stop(name, 0.6);
      return;
    }
    r.g.gain.setTargetAtTime(vol, t, ease);
    r.src.playbackRate.setTargetAtTime(rate, t, ease);
  }

  // -------------------------------------------------------------- building blocks

  tone(freq, dur, { type = 'sine', vol = 0.12, delay = 0, to = freq, attack = 0.008 } = {}) {
    const ctx = this.ensure();
    if (!ctx) return;
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (to !== freq) osc.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(this.fx);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  noise(dur, { type = 'bandpass', from = 1500, to = from, q = 0.8, vol = 0.1, delay = 0, attack = 0.02 } = {}) {
    const ctx = this.ensure();
    if (!ctx) return;
    const t = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(from, t);
    if (to !== from) f.frequency.exponentialRampToValueAtTime(to, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(this.fx);
    src.start(t, Math.random());
    src.stop(t + dur + 0.02);
  }

  loopNoise(type, freq, q) {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.value = 0;
    src.connect(f).connect(g).connect(this.bed);
    src.start();
    return g;
  }

  // -------------------------------------------------------------- engine, road, rain, other vehicles (called every frame)

  /** `siren` and `garbage`: the vehicle that can be heard, or null. */
  update({ speedMs, accel, isElectric, driving, rain, siren, garbage }) {
    this.queue.tick();
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const t = ctx.currentTime;
    if (!this.engine) this._startEngine();
    const e = this.engine;
    const norm = Math.min(1, speedMs / 14);
    const load = Math.max(0, Math.min(1, accel / 2.5));

    // Electric axle: rising whine that sings while accelerating and braking.
    e.a.frequency.setTargetAtTime(150 + norm * 520, t, 0.06);
    e.b.frequency.setTargetAtTime(302 + norm * 1046, t, 0.06);
    e.filter.frequency.setTargetAtTime(700 + norm * 1100, t, 0.08);
    const whine = isElectric && driving && speedMs > 0.1 ? 0.01 + norm * 0.012 + load * 0.026 + (accel < -0.8 ? 0.014 : 0) : 0;
    e.gain.gain.setTargetAtTime(whine, t, 0.1);
    // Diesel: four gears, the revs drop with every gear change.
    const gear = Math.min(3, Math.floor(norm * 4));
    const revs = speedMs < 0.3 ? 0 : 0.2 + (norm * 4 - gear) * 0.45 + gear * 0.08;
    this.loop('diesel', driving && !isElectric ? 0.2 + load * 0.16 + norm * 0.06 : 0, 0.92 + revs * 0.75, 0.12);

    e.roll.gain.setTargetAtTime(driving ? norm * (rain ? 0.05 : 0.03) : 0, t, 0.15);
    this.loop('rain', rain ? 0.26 : 0, 1, 0.4);

    // Louder as they come closer, and lower once they have passed
    const pass = (v) => (v.rel > 0 ? 1.03 : 0.97);
    this.loop('siren', siren ? nearness(siren.rel, 130) * 0.3 : 0, siren ? pass(siren) * SIREN_PITCH[siren.type] : 1);
    this.loop('garbage', garbage ? nearness(garbage.rel, 60) * 0.32 : 0, garbage ? pass(garbage) : 1);

    // Quickly out of the way of the voice, slowly back again
    const speaking = this.queue.speaking;
    this.bed.gain.setTargetAtTime(speaking ? 0.35 : 1, t, speaking ? 0.03 : 0.12);
    this.fx.gain.setTargetAtTime(speaking ? 0.6 : 1, t, speaking ? 0.03 : 0.12);
  }

  _startEngine() {
    const ctx = this.ctx;
    const e = { a: ctx.createOscillator(), b: ctx.createOscillator(), filter: ctx.createBiquadFilter(), gain: ctx.createGain() };
    e.b.type = 'triangle';
    e.filter.type = 'lowpass';
    e.gain.gain.value = 0;
    e.a.connect(e.filter);
    e.b.connect(e.filter);
    e.filter.connect(e.gain).connect(this.bed);
    e.a.start();
    e.b.start();
    e.roll = this.loopNoise('bandpass', 240, 0.7);
    this.engine = e;
  }

  // -------------------------------------------------------------- effects

  click() { this.tone(620, 0.07, { vol: 0.07, to: 480 }); }
  pop() { this.tone(420, 0.12, { vol: 0.12, to: 880 }); }
  nope() { this.tone(260, 0.16, { type: 'triangle', vol: 0.08, to: 220 }); }
  blinkerTick(on) { this.play(on ? 'tick_on' : 'tick_off'); }
  stopBell() { this.play('bell'); }
  gong() { this.play('gong'); }
  brakeHiss() { this.play('brake'); }
  doors(opening) {
    this.stop(opening ? 'doors_close' : 'doors_open', 0.1);
    this.play(opening ? 'doors_open' : 'doors_close');
  }
  honk() { this.play('horn'); }

  /** One note per passenger, going up the scale: counting you can hear. */
  passenger(n) {
    const scale = [523, 587, 659, 698, 784, 880];
    this.tone(scale[(n - 1) % scale.length], 0.35, { type: 'triangle', vol: 0.15 });
  }

  star() {
    [784, 988, 1175, 1568].forEach((f, i) => this.tone(f, 0.4, { type: 'triangle', vol: 0.08, delay: i * 0.07 }));
    this.play('sparkle');
  }

  fanfare() {
    [[523, 0], [523, 0.14], [523, 0.28], [698, 0.42], [880, 0.62], [1046, 0.82]].forEach(([f, d], i) => {
      this.tone(f, i === 5 ? 0.9 : 0.24, { type: 'triangle', vol: 0.13, delay: d });
      this.tone(f / 2, i === 5 ? 0.9 : 0.2, { vol: 0.07, delay: d });
    });
  }

  applause() { this.play('applause', { delay: 0.5 }); }
  quack() { this.play('quack'); }
  toiletFlush() { this.play('flush'); }
  /** Cocoa is poured into the cup. */
  cocoa() { this.play('cocoa'); }
  wash() { this.play('wash'); }
  /** Ratchet: off with the old wheel, on with the new one. */
  wrench() { this.play('wrench'); }
  /** Ratchet of a freely turning wheel, slowing down. */
  spin() { this.play('spin'); }
  zap() {
    this.tone(180, 0.5, { type: 'triangle', vol: 0.09, to: 720 });
    this.tone(1200, 0.18, { vol: 0.05, delay: 0.42 });
  }

  // -------------------------------------------------------------- voice

  /**
   * Speaks recorded clips one after the other, see voiceLines.js for the ids.
   * cls: 'urgent' | 'announce' | 'hint' | 'ambient', see voiceQueue.js for who may interrupt whom.
   */
  say(ids, cls = 'announce', opts = {}) {
    if (!this.voiceOn || !ids?.length) return false;
    this.load(ids, true);
    return this.queue.push({ ids, cls, ...opts });
  }

  /** Forget everything that was still to be said and let the long sounds end, e.g. when the screen changes. */
  hush() {
    this.queue.clear();
    for (const name of ['wash', 'applause', 'flush', 'quack']) this.stop(name);
  }

  /** Downloads clips in the background. `soon`: before everything else that is waiting. */
  load(ids, soon = false) {
    const fresh = [...new Set(ids)].filter((id) => {
      const c = this.clips.get(id);
      return !c || (soon && c.state === 'waiting') || (c.state === 'failed' && performance.now() - c.failedAt > RETRY_MS);
    });
    for (const id of fresh) this.clips.set(id, { state: 'waiting' });
    if (soon) this.wanted = [...fresh, ...this.wanted.filter((id) => !fresh.includes(id))];
    else this.wanted.push(...fresh);
    this._download();
  }

  /** Clips which are needed soon: downloaded and unpacked in advance, so they start without any delay. */
  prepare(ids) {
    this.warm = new Set(ids);
    this.load(ids);
    for (const id of ids) if (this.clips.get(id).state === 'loaded') this._decode(id);
  }

  _download() {
    while (this.downloads < MAX_DOWNLOADS && this.wanted.length) {
      const id = this.wanted.shift();
      const clip = this.clips.get(id);
      if (clip.state !== 'waiting') continue;
      clip.state = 'loading';
      this.downloads++;
      fetch(`${VOICE_URL}${id}.mp3`)
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(r.status))))
        .then((bytes) => {
          Object.assign(clip, { state: 'loaded', bytes });
          if (this.warm?.has(id)) this._decode(id);
        })
        .catch(() => Object.assign(clip, { state: 'failed', failedAt: performance.now() })) // pictures and sounds still explain everything
        .finally(() => {
          this.downloads--;
          this._download();
        });
    }
  }

  _decode(id) {
    const clip = this.clips.get(id);
    if (!this.ctx || clip.decoding || this.decoded.has(id)) return;
    clip.decoding = true;
    new Promise((ok, no) => { this.ctx.decodeAudioData(clip.bytes.slice(0), ok, no)?.catch(no); }) // old Safari only knows callbacks
      .then((buffer) => {
        this.decoded.set(id, { buffer, ...trimClip(buffer.getChannelData(0), buffer.sampleRate) });
        for (const old of this.decoded.keys()) {
          if (this.decoded.size <= MAX_DECODED) break;
          this.decoded.delete(old);
        }
      })
      .catch(() => Object.assign(clip, { state: 'failed', failedAt: performance.now() }))
      .finally(() => { clip.decoding = false; });
  }

  /** Called by the queue. Returns the length in ms, null = not ready yet, 0 = not available. */
  _startClip(id) {
    const { ctx } = this;
    if (!ctx) return 0;
    if (ctx.state !== 'running') return null;
    const clip = this.clips.get(id);
    if (!clip || clip.state === 'failed') return 0;
    const ready = this.decoded.get(id);
    if (!ready) {
      if (clip.state === 'loaded') this._decode(id);
      return null;
    }
    this.decoded.delete(id); // most recently used goes to the end
    this.decoded.set(id, ready);
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    const g = ctx.createGain();
    src.buffer = ready.buffer;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(ready.gain, t + 0.008);
    src.connect(g).connect(this.voiceBus);
    src.start(t, ready.offset, ready.duration);
    src.onended = () => g.disconnect();
    this.playing = { src, g };
    this.spoken.push(id);
    if (this.spoken.length > 200) this.spoken.shift();
    return ready.duration * 1000;
  }

  _fadeClip(ms) {
    if (!this.playing) return;
    const { src, g } = this.playing;
    const t = this.ctx.currentTime;
    g.gain.cancelScheduledValues(t);
    g.gain.setTargetAtTime(0, t, ms / 3000);
    src.stop(t + ms / 1000 + 0.02);
    this.playing = null;
  }
}

export const audio = new BusAudio();
