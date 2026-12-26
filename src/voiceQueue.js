/**
 * Decides who may speak when. Pure logic with a clock from outside, so it can be tested without any sound.
 *
 * urgent   traffic light: nothing is more important
 * announce stops, praise, end of the line: waits for its turn
 * hint     help: only if nobody is speaking
 * ambient  answers to a tap: the latest one wins, but it never disturbs the ride
 *
 * All times in milliseconds.
 */
export const GAP_MS = 120; // between two clips of one sentence, and between two sentences
const FADE = { urgent: 80, announce: 80, ambient: 60 };
const NEARLY_DONE_MS = 350; // shorter than a word: let it finish
const MAX_WAITING = 2;
const TTL_MS = { urgent: 3000, announce: 4000, hint: 800, ambient: 800 };
/** How long a clip may take to load. Late words are worse than none. */
const LOAD_MS = { urgent: 600, announce: 1000, hint: 600, ambient: 600 };

/**
 * now()        current time
 * start(id)    starts a clip and returns its length; null = still loading, 0 = not available
 * fadeOut(ms)  ends the current clip softly
 */
export function createVoiceQueue({ now, start, fadeOut }) {
  let current = null; // { u, i, phase: 'load' | 'clip', until }
  let waiting = [];
  let quietUntil = 0;

  function cut(ms) {
    if (current?.phase === 'clip') {
      fadeOut(ms);
      quietUntil = now() + ms;
    }
    current = null;
  }

  function enqueue(u) {
    waiting = waiting.filter((w) => w.key !== u.key);
    waiting.push(u);
    while (waiting.length > MAX_WAITING) waiting.shift();
  }

  function push({ ids, cls = 'announce', key = ids?.join('+'), delayMs = 0, ttlMs = TTL_MS[cls] }) {
    if (!ids?.length) return false;
    const t = now();
    const u = { ids, cls, key, from: t + delayMs, expires: t + delayMs + ttlMs };
    const busy = current?.u.cls;
    if (current?.u.key === key) return false; // is being said right now

    if (cls === 'urgent') {
      waiting = [];
      if (current?.phase === 'clip' && current.until - t <= NEARLY_DONE_MS) current.u = { ...current.u, ids: current.u.ids.slice(0, current.i + 1) };
      else cut(FADE.urgent);
    } else if (cls === 'announce') {
      if (busy === 'hint' || busy === 'ambient') cut(FADE.announce);
    } else if (cls === 'hint') {
      if (current || waiting.length) return false;
    } else {
      if (waiting.some((w) => w.cls !== 'ambient') || (busy && busy !== 'ambient')) return false;
      waiting = [];
      cut(FADE.ambient);
    }
    enqueue(u);
    tick();
    return true;
  }

  function tick() {
    const t = now();
    waiting = waiting.filter((u) => u.expires > t);
    if (current?.phase === 'clip' && t >= current.until) {
      quietUntil = Math.max(quietUntil, current.until + GAP_MS);
      current = current.i + 1 < current.u.ids.length ? { u: current.u, i: current.i + 1, phase: 'load', until: t + LOAD_MS[current.u.cls] } : null;
    }
    if (!current) {
      const i = waiting.findIndex((u) => u.from <= t);
      if (i < 0) return;
      const [u] = waiting.splice(i, 1);
      current = { u, i: 0, phase: 'load', until: t + LOAD_MS[u.cls] };
    }
    // Ready to speak? Skip whatever is missing or takes too long.
    while (current?.phase === 'load' && t >= quietUntil) {
      const length = start(current.u.ids[current.i]);
      if (length > 0) Object.assign(current, { phase: 'clip', until: t + length });
      else if (length === null && t < current.until) return;
      else if (current.i + 1 < current.u.ids.length) current = { ...current, i: current.i + 1, until: t + LOAD_MS[current.u.cls] };
      else current = null;
    }
  }

  return {
    push,
    tick,
    /** Silence at once: other screen, voice switched off, home button. */
    clear() {
      waiting = [];
      cut(60);
    },
    get speaking() { return current?.phase === 'clip'; },
    get waiting() { return waiting.length; },
    get current() { return current ? current.u.ids[current.i] : null; }
  };
}
