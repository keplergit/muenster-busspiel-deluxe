import { ROUTES } from './routes.js';
import { breakActive, currentTrip, destination, getBus, getRoute, nextStop, state } from './state.js';
import {
  advanceBreak, blinkers, breakProgress, getHint, onSimEvent, pressDoors, resetTrip, setBrake, setGas, startTurnaround, step
} from './sim.js';
import { activeSiren, closest, resetTraffic, trafficVehicles, updateTraffic } from './traffic.js';
import { audio } from './audio.js';
import { CORE, LINES, PRAISE, routeAheadIds } from './voiceLines.js';
import { isWinter, nextStyle, styleOf, STYLES, weatherAfter } from './visualStyle.js';
import { prefetchStyle, styleReady } from './assets.js';
import { LIVERIES, liveryById, paintBusSide } from './liveries.js';
import { addStar, isUnlocked, progress, save } from './progress.js';
import { fillIcons, ICONS } from './icons.js';
import { confetti, flyStar, resizeFx, setIris, stepFx } from './fx.js';
import { clamp } from './rng.js';
import { drawBusPicture } from './bus2d.js';
import { drawWheelPicture, RIMS, rimById, TYRES, tyreById } from './wheels.js';
import { DepotView } from './depotView.js';
import { Renderer2D } from './renderer2d.js';
import { renderMinimap } from './minimap.js';

const $ = (id) => document.getElementById(id);
const all = (sel, root = document) => [...root.querySelectorAll(sel)];

/**
 * Buttons for small hands. Browsers only report a "click" while a single finger is on the screen,
 * so with one hand on GAS (or a thumb on the edge) nothing else would react. That is why every finger counts here.
 * instant: react when the finger goes down, not when it leaves.
 */
function onTap(el, action, instant = false) {
  let touched = -1e9;
  const run = (e) => {
    touched = e.timeStamp;
    if (e.cancelable) e.preventDefault(); // no additional click, which might hit another button by now
    action();
  };
  el.addEventListener('touchstart', (e) => {
    el.classList.add('down');
    if (instant && e.targetTouches.length === 1) run(e);
  }, { passive: false });
  el.addEventListener('touchend', (e) => {
    if (e.targetTouches.length) return;
    el.classList.remove('down');
    if (instant) return;
    const { clientX: x, clientY: y } = e.changedTouches[0];
    const r = el.getBoundingClientRect();
    if (x > r.left - 30 && x < r.right + 30 && y > r.top - 30 && y < r.bottom + 30) run(e);
  });
  el.addEventListener('touchcancel', () => el.classList.remove('down'));
  el.addEventListener('click', (e) => { // mouse, keyboard, screen reader
    if (e.timeStamp - touched > 700) action();
  });
}
const pick = (list) => list[(Math.random() * list.length) | 0];

fillIcons();

// ================================================================ saved choices

state.busType = progress.busType;
state.routeIdx = Math.max(0, ROUTES.findIndex((r) => r.id === progress.lineId));
state.livery = isUnlocked(liveryById(progress.livery)) ? progress.livery : 'ms';
state.tyre = tyreById(progress.tyre).id;
state.rim = rimById(progress.rim).id;
state.trackMode = progress.trackMode;
state.assist = progress.assist;
state.visualStyle = styleOf(progress.visualStyle);
state.night = Boolean(getRoute().isNightRoute);
audio.soundOn = progress.sound;
audio.voiceOn = progress.voice;
applyTempo();

function applyTempo() {
  state.maxSpeedMs = (progress.slow ? 30 : 50) / 3.6;
}

let view = progress.view; // '2d' | '3d', used by the big start button
let tripIsNew = true; // line or track was changed: begin at the first stop

// ================================================================ views

const depotView = new DepotView($('depotCanvas'));
const renderer2d = new Renderer2D($('canvas2d'));
let renderer3d = null;
let loading3d = null;

/** three.js is big, so it is only loaded once somebody wants to see 3D. */
function load3d() {
  loading3d ??= import('./renderer3d.js')
    .then(({ Renderer3D }) => {
      renderer3d = new Renderer3D($('container3d'));
      return renderer3d;
    })
    .catch((err) => {
      console.error('3D view not available:', err);
      loading3d = null;
      return null;
    });
  return loading3d;
}

const iris = { from: 0, to: 0, t: 1, dur: 0.35 };
const irisTo = (to) => new Promise((done) => Object.assign(iris, { from: iris.to, to, t: 0, done }));
const after = (ms) => new Promise((done) => { setTimeout(done, ms); });
let switching = false;

/** Waits for the 3D view. If that takes a while, a friendly picture shows that something is happening. */
async function load3dOrGiveUp() {
  const loaded = load3d();
  if (renderer3d) return true;
  const slow = Symbol('slow');
  if (await Promise.race([loaded, after(700).then(() => slow)]) === slow) {
    $('wait').classList.remove('hidden');
    drawBusPicture($('waitCanvas'), busLook());
    audio.say(LINES.loading3d());
    await Promise.race([loaded, after(12000)]);
    $('wait').classList.add('hidden');
  }
  return Boolean(renderer3d);
}

async function setMode(mode) {
  if (switching || mode === state.mode) return;
  switching = true;
  try {
    await switchTo(mode);
  } catch (err) {
    console.error('Switching the view failed:', err);
  } finally {
    // Whatever happened: never leave the child in front of a dark screen or dead buttons.
    $('wait').classList.add('hidden');
    switching = false;
    irisTo(0);
  }
}

async function switchTo(mode) {
  releaseInputs();
  disarm();
  audio.hush();
  await irisTo(1);
  let no3d = false;
  if (mode === '3d' && !(await load3dOrGiveUp())) {
    mode = '2d';
    no3d = true;
  }
  const fromDepot = state.mode === 'depot';
  state.mode = mode;
  const driving = mode !== 'depot';
  $('depot').classList.toggle('active', !driving);
  $('drive').classList.toggle('active', driving);
  $('canvas2d').classList.toggle('hidden', mode !== '2d');
  $('container3d').classList.toggle('hidden', mode !== '3d');
  $('wheel').classList.toggle('hidden', mode !== '3d');
  $('btnCam').classList.toggle('hidden', mode !== '3d');
  $('btnView').firstElementChild.innerHTML = mode === '3d' ? ICONS.picture : ICONS.cube;
  const newTrip = tripIsNew;
  if (driving) {
    if (!no3d) {
      view = mode;
      save({ view });
    }
    state.washing = false;
    state.charging = false;
    showWorkshop(false);
    if (tripIsNew) {
      tripIsNew = false;
      resetTrip();
      resetTraffic();
    }
    keepAwake();
  } else {
    save({});
  }
  resize();
  syncDepot();
  syncDrive();
  updateBand(true);
  prefetchStyle(state.visualStyle, mode);
  prepareVoices();
  if (driving) (mode === '3d' ? renderer3d : renderer2d).snap?.();
  if (no3d) toast('Auf diesem Gerät gibt es nur die 2D-Fahrt.', { say: LINES.only2d() });
  else if (driving && fromDepot) {
    if (newTrip) toast(`Linie ${getRoute().num} fährt los!`, { say: LINES.depart(getRoute(), destination()) });
    else toast('Weiter geht’s!', { say: LINES.continueRide() });
  } else audio.say(LINES.view(mode), 'ambient');
}

/** The voices for the next stops are fetched while the bus is still on its way. */
const prepareVoices = () => audio.prepare(routeAheadIds(getRoute(), currentTrip(), state.nextIdx));

// ---------------------------------------------------------------- picture book, real life or winter

/** A copy of the old picture fades away over the new one, so the change is soft in every view. */
function crossFade() {
  const source = state.mode === 'depot' ? $('depotCanvas') : state.mode === '2d' ? $('canvas2d') : renderer3d.stillImage();
  const fade = $('styleFade');
  const box = source.getBoundingClientRect();
  // Changed again while the last picture is still fading: keep what can be seen right now
  const running = !fade.classList.contains('hidden') && fade.width === source.width && fade.height === source.height;
  const rest = running ? [Object.assign(document.createElement('canvas'), { width: fade.width, height: fade.height }), Number(getComputedStyle(fade).opacity)] : null;
  rest?.[0].getContext('2d').drawImage(fade, 0, 0);
  fade.width = source.width;
  fade.height = source.height;
  Object.assign(fade.style, { left: `${box.x}px`, top: `${box.y}px`, width: `${box.width}px`, height: `${box.height}px` });
  const g = fade.getContext('2d');
  g.drawImage(source, 0, 0);
  if (rest) {
    [, g.globalAlpha] = rest;
    g.drawImage(rest[0], 0, 0);
  }
  (state.mode === 'depot' ? $('depotCanvas') : $('container3d')).after(fade);
  fade.getAnimations().forEach((a) => a.cancel());
  fade.classList.remove('hidden');
  // Building the new world may take a moment. Only when its first picture stands behind the copy, the copy fades away.
  const turn = (crossFade.turn = {});
  requestAnimationFrame(() => requestAnimationFrame(() => {
    if (turn !== crossFade.turn) return;
    fade.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 450, easing: 'ease-in-out' }).finished
      .then(() => fade.classList.add('hidden'), () => {});
  }));
}

let wantedStyle = state.visualStyle; // may be ahead of the picture while the new world is still being loaded
const PATIENCE_MS = 3000;

async function setVisualStyle(style) {
  if (style === wantedStyle) return;
  wantedStyle = style;
  audio.pop();
  audio.say(LINES.style(style), 'ambient');
  prefetchStyle(style, state.mode);
  // Never half a winter with green trees: the old world stays until the pictures of the new one are there.
  const loading = styleReady(style, state.mode, state.night, PATIENCE_MS);
  syncStyle();
  if (loading) {
    document.body.classList.add('style-loading');
    await loading;
  }
  if (style !== wantedStyle) return; // tapped again in the meantime
  document.body.classList.remove('style-loading');
  if (style === state.visualStyle) return;
  crossFade();
  state.rain = weatherAfter(state.visualStyle, style, state.rain);
  state.visualStyle = style;
  save({ visualStyle: style });
  syncStyle();
  syncDrive();
}

/** The pictures of the other worlds are fetched in quiet moments, so that changing is quick and soft. */
function prefetchOtherStyles() {
  STYLES.filter((s) => s !== wantedStyle).forEach((s, i) => setTimeout(() => prefetchStyle(s, state.mode), 5000 + i * 4000));
}

function syncStyle() {
  document.body.dataset.style = state.visualStyle;
  all('[data-style]', $('styleSwitch')).forEach((b) => {
    b.classList.toggle('selected', b.dataset.style === wantedStyle);
    b.setAttribute('aria-pressed', String(b.dataset.style === wantedStyle));
  });
  // Like the 2D/3D button: the picture shows what you get.
  $('btnStyle').firstElementChild.innerHTML = ICONS[nextStyle(wantedStyle)];
  // Where it is cold enough, the same button makes it snow
  const winter = isWinter(state.visualStyle);
  $('btnRain').firstElementChild.innerHTML = winter ? ICONS.snowflake : ICONS.rain;
  $('btnRain').setAttribute('aria-label', winter ? 'Schneetreiben und Scheibenwischer' : 'Regen und Scheibenwischer');
  if (state.mode === 'depot') syncDepot(); // the little buses on the cards
}

function resize() {
  resizeFx();
  depotView.resize();
  // The free part of the screen lies between the display at the top and the dashboard.
  const inset = $('cockpit').offsetHeight;
  const hud = Math.round($('hud').getBoundingClientRect().bottom);
  $('drive').style.setProperty('--hud', `${hud}px`);
  renderer2d.resize(inset, hud);
  renderer3d?.resize(inset, hud);
  if (state.workshop) syncWheels();
}
window.addEventListener('resize', resize);

let wakeLock = null;
async function keepAwake() {
  try {
    wakeLock = await navigator.wakeLock?.request('screen');
  } catch {
    wakeLock = null; // not allowed (e.g. battery saver): the tablet may dim, nothing else changes
  }
}

// ================================================================ messages

let toastTimer = 0;
/** Shows a short text for the parents and speaks the matching clips for the child. */
function toast(text, { say = null, cls = 'announce', delayMs = 0, seconds = 3 } = {}) {
  const el = $('toast');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.textContent = text;
    el.classList.add('show');
    toastTimer = setTimeout(() => el.classList.remove('show'), seconds * 1000);
  }, delayMs);
  if (say) audio.say(say, cls, { delayMs });
}

let doorLessons = 0;
let wishLessons = 0;
let lastWaitHint = -99;

const EVENTS = {
  arrived(stop) {
    if (stop.isTerminus) toast(`Endhaltestelle ${stop.name}`, { say: LINES.arrived(stop), seconds: 4 });
    else toast(stop.name, { say: LINES.arrived(stop, doorLessons < 2) });
  },
  announce(stop) {
    audio.gong();
    toast(`Nächster Halt: ${stop.name}`, { say: LINES.next(stop), delayMs: 450 });
  },
  stopRequest() {
    audio.stopBell();
    if (wishLessons++ < 2) audio.say(LINES.wantsOff(), 'announce', { delayMs: 700 });
    syncDrive();
  },
  standstill() {
    audio.brakeHiss();
  },
  doorsOpen() {
    doorLessons++;
    audio.doors(true);
    syncDrive();
  },
  doorsClose() {
    audio.doors(false);
    syncDrive();
  },
  doorsBlocked() {
    audio.nope();
    toast('Erst anhalten, dann Türen auf!', { say: LINES.stopFirst(), cls: 'hint' });
  },
  doorsWait() {
    waitForPeople();
  },
  gasBlocked(reason) {
    if (reason === 'boarding') waitForPeople();
    else {
      audio.nope();
      toast('Die Leute warten! Mach die Türen auf.', { say: LINES.peopleWaiting(), cls: 'hint' });
      hint.since = -9;
    }
  },
  boarded(n) {
    audio.passenger(n);
    syncDrive();
  },
  served({ boarded, stop }) {
    const praise = pick(PRAISE);
    if (stop.isTerminus) toast('Angekommen!', { say: LINES.tripDone(praise) });
    else toast(praise.text, { say: LINES.served(boarded, praise) });
    if (stop.isTerminus) {
      audio.fanfare();
      audio.applause();
      confetti(160);
    }
    giveStar();
    syncDrive();
  },
  departed() {
    prepareVoices();
    syncDrive();
    updateBand();
  },
  missed(stop) {
    toast(`Vorbei! Da war ${stop.name}.`, { say: LINES.missed() });
    prepareVoices();
    updateBand();
  },
  lightRed(group) {
    toast(group.text, { say: LINES.red(group), cls: 'urgent', seconds: 4 });
    if (group.kind === 'ducks') setTimeout(() => audio.quack(), 2600);
  },
  lightGreen() {
    audio.pop();
    toast('Grün! Weiterfahren!', { say: state.gas ? null : LINES.green(), cls: 'urgent' });
  },
  break({ phase, kind, round }) {
    const say = LINES.breakPhase(phase, kind, round);
    if (phase === 'out') toast('Pause für den Busfahrer!', { say });
    if (phase === 'break') {
      if (kind === 'pee') audio.toiletFlush();
      else audio.cocoa();
      audio.say(say);
    }
    if (phase === 'return') toast('Der Busfahrer kommt zurück.', { say });
    if (phase === 'turn') toast(round ? 'Noch eine Runde!' : 'Jetzt wenden wir!', { say });
    if (phase === 'none') toast(round ? 'Weiter geht’s!' : `Zurück nach ${destination()}`, { say });
    syncDrive();
  },
  turned() {
    resetTraffic();
    updateBand(true);
    prepareVoices();
    if (state.mode === '3d') renderer3d.snap();
  }
};
onSimEvent((type, data) => EVENTS[type]?.(data));

function waitForPeople() {
  if (state.time - lastWaitHint < 4) return;
  lastWaitHint = state.time;
  toast('Moment, es steigen noch Leute ein!', { say: LINES.waitBoarding(), cls: 'hint' });
}

// ================================================================ stars and gifts

const STARS_PER_ROW = 5;
let rowFull = false;

function drawStars(newOne = false) {
  const full = rowFull ? STARS_PER_ROW : progress.stars % STARS_PER_ROW;
  $('starTray').innerHTML = Array.from({ length: STARS_PER_ROW }, (_, i) =>
    `<i class="${i < full ? 'full' : ''} ${newOne && i === full - 1 ? 'new' : ''}">${ICONS.star}</i>`).join('');
}

function giveStar() {
  const unlocked = addStar();
  const slot = (progress.stars - 1) % STARS_PER_ROW;
  audio.star();
  flyStar($('starTray').children[slot], () => {
    rowFull = slot === STARS_PER_ROW - 1;
    drawStars(true);
    audio.pop();
    if (!rowFull) return;
    if (unlocked) openGift(unlocked);
    else {
      audio.fanfare();
      confetti(120);
      audio.say(LINES.fiveStars());
    }
    setTimeout(() => {
      rowFull = false;
      drawStars();
    }, 3500);
  });
}

function openGift(livery) {
  const gift = $('gift');
  gift.classList.remove('hidden', 'open');
  releaseInputs();
  audio.say(LINES.gift());
  setTimeout(() => {
    gift.classList.add('open');
    chooseLivery(livery.id);
    $('giftName').textContent = livery.name;
    drawBusPicture($('giftCanvas'), { ...busLook(), livery: livery.id });
    audio.fanfare();
    confetti(180);
    audio.say(LINES.unlock(livery));
  }, 1500);
  setTimeout(() => gift.classList.add('hidden'), 5600);
}
onTap($('gift'), () => {
  if ($('gift').classList.contains('open')) $('gift').classList.add('hidden');
});

// ================================================================ depot

for (const [idx, route] of ROUTES.entries()) {
  const btn = document.createElement('button');
  btn.className = 'line-btn';
  btn.style.background = route.color;
  btn.textContent = route.num;
  btn.setAttribute('aria-label', `Linie ${route.num}: ${route.name}`);
  onTap(btn, () => {
    if (idx !== state.routeIdx) {
      state.routeIdx = idx;
      startAfresh();
    }
    state.night = Boolean(route.isNightRoute);
    save({ lineId: route.id });
    audio.pop();
    audio.say(LINES.route(route), 'ambient');
    syncDepot();
  });
  $('linePicker').append(btn);
}

for (const card of all('.bus-card')) {
  onTap(card, () => {
    state.busType = card.dataset.bus;
    save({ busType: state.busType });
    if (state.aboard.length > getBus().seats) state.aboard.length = getBus().seats;
    audio.pop();
    audio.say(LINES.bus(state.busType), 'ambient');
    depotView.arrive();
    syncDepot();
  });
}

for (const livery of LIVERIES) {
  const btn = document.createElement('button');
  btn.className = 'paint-btn';
  btn.dataset.livery = livery.id;
  btn.setAttribute('aria-label', livery.name);
  btn.innerHTML = `<canvas width="260" height="130"></canvas><div class="gift-mark"><i>${ICONS.gift}</i><span>${livery.stars}<i>${ICONS.star}</i></span></div>`;
  const g = btn.firstElementChild.getContext('2d');
  g.scale(0.95, 0.95);
  g.translate(-150, -125);
  paintBusSide(g, livery, 800, 268, { electric: true });
  onTap(btn, () => {
    if (!isUnlocked(livery)) {
      audio.nope();
      audio.say(LINES.locked(livery), 'ambient');
      return;
    }
    chooseLivery(livery.id);
    audio.pop();
    audio.say(LINES.livery(livery), 'ambient');
  });
  $('paintPicker').append(btn);
}

function chooseLivery(id) {
  state.livery = id;
  save({ livery: id });
  syncDepot();
}

function syncDepot() {
  all('.line-btn').forEach((b, i) => b.classList.toggle('selected', i === state.routeIdx));
  all('.paint-btn').forEach((b) => {
    b.classList.toggle('selected', b.dataset.livery === state.livery);
    b.lastElementChild.classList.toggle('hidden', isUnlocked(liveryById(b.dataset.livery)));
  });
  all('#trackSwitch button').forEach((b) => b.classList.toggle('selected', b.dataset.track === state.trackMode));
  all('#viewSwitch button').forEach((b) => b.classList.toggle('selected', b.dataset.view === view));
  $('depotStars').lastElementChild.textContent = progress.stars;
  $('btnWash').classList.toggle('on', state.washing);
  $('btnCharge').classList.toggle('on', state.charging);
  $('btnCharge').classList.toggle('hidden', !getBus().isElectric || state.workshop);
  for (const card of all('.bus-card')) {
    card.classList.toggle('selected', card.dataset.bus === state.busType);
    if (state.mode === 'depot') drawBusPicture(card.firstElementChild, { ...busLook(), type: card.dataset.bus });
  }
}

const busLook = () => ({ type: state.busType, livery: state.livery, tyre: state.tyre, rim: state.rim, line: getRoute(), dest: destination(), style: state.visualStyle });

// ---------------------------------------------------------------- wheel workshop

/** One round button per tyre or rim, `key` = 'tyre' | 'rim'. */
function wheelButtons(root, list, key) {
  for (const item of list) {
    const btn = document.createElement('button');
    btn.className = 'wheel-btn';
    btn.dataset[key] = item.id;
    btn.setAttribute('aria-label', item.name);
    btn.append(document.createElement('canvas'));
    onTap(btn, () => {
      audio.say(LINES.wheel(key, item), 'ambient');
      if (state[key] === item.id) {
        depotView.spinWheels();
        audio.spin();
        return;
      }
      depotView.changeWheels();
      state[key] = item.id;
      save({ [key]: item.id });
      audio.wrench();
      syncWheels();
    });
    root.append(btn);
  }
}
wheelButtons($('tyrePicker'), TYRES, 'tyre');
wheelButtons($('rimPicker'), RIMS, 'rim');
depotView.onFitted = () => audio.pop();
depotView.onWashed = () => {
  syncDepot();
  audio.star();
  audio.say(LINES.wash(true), 'ambient');
};
depotView.onCharged = () => {
  syncDepot();
  audio.pop();
  audio.say(LINES.charge(true), 'ambient');
};

/** Every button shows what the bus would look like: this tyre with the present rim and the other way round. */
function syncWheels() {
  for (const b of all('.wheel-btn')) {
    const { tyre = state.tyre, rim = state.rim } = b.dataset;
    b.classList.toggle('selected', tyre === state.tyre && rim === state.rim);
    drawWheelPicture(b.firstElementChild, tyre, rim);
  }
}

function showWorkshop(on) {
  if (state.workshop === on) return;
  state.workshop = on;
  state.washing = false;
  state.charging = false;
  $('depotSheet').classList.toggle('hidden', on);
  $('wheelSheet').classList.toggle('hidden', !on);
  for (const id of ['btnWash', 'btnCharge', 'btnWheels']) $(id).classList.toggle('hidden', on);
  depotView.resize();
  syncDepot();
  if (on) {
    syncWheels();
    audio.load([...TYRES.map((t) => LINES.wheel('tyre', t)[0]), ...RIMS.map((r) => LINES.wheel('rim', r)[0])]);
  }
}
function openWorkshop() {
  audio.pop();
  audio.say(LINES.workshop(true), 'ambient');
  showWorkshop(true);
}
onTap($('btnWheels'), openWorkshop);
onTap($('btnWheelsDone'), () => {
  audio.star();
  audio.say(LINES.workshop(false), 'ambient');
  showWorkshop(false);
});
$('depotCanvas').addEventListener('pointerdown', (e) => {
  if (state.workshop) {
    depotView.spinWheels();
    audio.spin();
  } else if (depotView.wheelAt(e.clientX, e.clientY)) openWorkshop();
});

/** Another line or track: the trip begins at the first stop. */
function startAfresh() {
  tripIsNew = true;
  resetTrip();
  prepareVoices();
}

function chooseTrack(mode) {
  if (mode === state.trackMode) return;
  state.trackMode = mode;
  save({ trackMode: mode });
  startAfresh();
  if (state.mode !== 'depot') {
    tripIsNew = false;
    resetTraffic();
    updateBand(true);
    if (state.mode === '3d') renderer3d.snap();
  }
  syncDepot();
  syncDrive();
}

all('#trackSwitch button').forEach((b) => onTap(b, () => {
  chooseTrack(b.dataset.track);
  audio.pop();
  audio.say(LINES.track(b.dataset.track), 'ambient');
}));
all('#viewSwitch button').forEach((b) => onTap(b, () => {
  view = b.dataset.view;
  save({ view });
  audio.pop();
  audio.say(LINES.view(view), 'ambient');
  if (view === '3d') load3d();
  syncDepot();
}));
onTap($('btnGo'), () => {
  audio.star();
  setMode(view);
});
onTap($('btnWash'), () => {
  state.washing = !state.washing;
  state.charging = false;
  if (state.washing) {
    audio.wash();
    audio.say(LINES.wash(false), 'ambient');
  } else {
    audio.stop('wash');
    audio.click();
  }
  syncDepot();
});
onTap($('btnCharge'), () => {
  state.charging = !state.charging;
  state.washing = false;
  audio.stop('wash');
  if (state.charging) {
    if (state.batteryPct > 95) state.batteryPct = 40;
    audio.zap();
    audio.say(LINES.charge(false), 'ambient');
  } else audio.click();
  syncDepot();
});
onTap($('btnDepotHorn'), honk, true);
all('[data-style]', $('styleSwitch')).forEach((b) => onTap(b, () => setVisualStyle(b.dataset.style)));
onTap($('btnStyle'), () => setVisualStyle(nextStyle(wantedStyle)));

// ================================================================ driving controls

/** Small fingers slide around: whatever goes down on an element stays with it. */
function capture(el, e) {
  try {
    el.setPointerCapture(e.pointerId);
  } catch {
    // The finger is already gone again.
  }
}

const fingers = new Map(); // pedal -> fingers on it. It is released when the last one leaves.
function bindHold(el, set) {
  const down = new Set();
  fingers.set(el, down);
  const up = (e) => {
    down.delete(e.pointerId);
    if (down.size) return;
    set(false);
    el.classList.remove('pressed');
  };
  el.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    audio.ensure();
    capture(el, e);
    down.add(e.pointerId);
    el.classList.add('pressed');
    set(true);
  });
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
  el.addEventListener('lostpointercapture', up);
}
bindHold($('btnGas'), setGas);
bindHold($('btnBrake'), setBrake);

const keys = { left: false, right: false };
let drag = null;
$('wheel').addEventListener('pointerdown', (e) => {
  e.preventDefault();
  capture($('wheel'), e);
  drag = { id: e.pointerId, x: e.clientX, now: 0 };
});
$('wheel').addEventListener('pointermove', (e) => {
  if (drag?.id === e.pointerId) drag.now = clamp((e.clientX - drag.x) / 55, -1, 1);
});
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  $('wheel').addEventListener(type, (e) => { if (drag?.id === e.pointerId) drag = null; });
}

function releaseInputs() {
  setGas(false);
  setBrake(false);
  drag = null;
  keys.left = false;
  keys.right = false;
  fingers.forEach((down) => down.clear());
  all('.pedal').forEach((p) => p.classList.remove('pressed'));
}

function honk() {
  state.honkFlash = 34;
  audio.honk();
}

const toggles = { btnBlinker: 'blinker', btnLight: 'light', btnNight: 'night', btnRain: 'rain' };
for (const [id, key] of Object.entries(toggles)) {
  onTap($(id), () => {
    state[key] = !state[key];
    audio.click();
    if (key === 'night') toast(state.night ? 'Gute Nacht, Münster!' : 'Guten Morgen!', { say: LINES.toggle(key, state.night), cls: 'ambient' });
    if (key === 'rain' && isWinter(state.visualStyle)) toast(state.rain ? 'Es schneit! Scheibenwischer an.' : 'Jetzt fallen nur noch ein paar Flocken.', { say: LINES.toggle('snowfall', state.rain), cls: 'ambient' });
    else if (key === 'rain') toast(state.rain ? 'Es regnet! Scheibenwischer an.' : 'Der Regen ist vorbei.', { say: LINES.toggle(key, state.rain), cls: 'ambient' });
    syncDrive();
  }, true);
}
onTap($('btnHorn'), honk, true);
onTap($('btnDoors'), pressDoors, true);
onTap($('btnAnnounce'), () => {
  audio.gong();
  const stop = nextStop();
  toast(`Linie ${getRoute().num} · ${state.halted ? '' : 'Nächster Halt: '}${stop.name}`, {
    say: LINES.announceButton(getRoute(), stop, state.halted), delayMs: 450
  });
});

/** Buttons which end the ride ask once more: the first tap makes them wiggle and stops the bus, the second one counts. */
let armed = null;
function disarm() {
  if (!armed) return;
  clearTimeout(armed.timer);
  armed.btn.classList.remove('sure');
  armed = null;
  setBrake(false);
}
function askTwice(btn, what, action) {
  if (armed?.btn === btn) {
    disarm();
    action();
    return;
  }
  disarm();
  releaseInputs();
  setBrake(true);
  btn.classList.add('sure');
  audio.pop();
  audio.say(LINES.confirm(what), 'ambient');
  armed = { btn, timer: setTimeout(disarm, 3000) };
}
onTap($('btnTurn'), () => {
  if (!breakActive()) askTwice($('btnTurn'), 'turn', startTurnaround);
});
onTap($('btnHome'), () => askTwice($('btnHome'), 'home', () => {
  audio.click();
  setMode('depot');
}));
for (const id of ['canvas2d', 'container3d']) $(id).addEventListener('pointerdown', () => { if (advanceBreak()) audio.click(); });
onTap($('btnView'), () => {
  audio.click();
  setMode(state.mode === '3d' ? '2d' : '3d');
});
const CAMS = ['chase', 'side', 'cockpit'];
onTap($('btnCam'), () => {
  state.cam3d = CAMS[(CAMS.indexOf(state.cam3d) + 1) % CAMS.length];
  state.lookRight = false;
  audio.click();
  toast({ chase: 'Von hinten', side: 'Von der Seite', cockpit: 'Du bist der Busfahrer!' }[state.cam3d], { say: LINES.camera(state.cam3d), cls: 'ambient' });
  syncDrive();
});
onTap($('btnLook'), () => {
  state.lookRight = !state.lookRight;
  audio.click();
  if (state.lookRight) audio.say(LINES.camera('look_right'), 'ambient');
  syncDrive();
});

const KEYMAP = { ArrowUp: 'gas', KeyW: 'gas', Space: 'gas', ArrowDown: 'brake', KeyS: 'brake', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right' };
function onKey(e, down) {
  if (state.mode === 'depot' || e.repeat) return;
  const key = KEYMAP[e.code];
  if (key) e.preventDefault();
  if (key === 'gas') setGas(down);
  else if (key === 'brake') setBrake(down);
  else if (key) keys[key] = down;
  else if (down && e.code === 'KeyH') honk();
  else if (down && e.code === 'KeyT') pressDoors();
}
window.addEventListener('keydown', (e) => onKey(e, true));
window.addEventListener('keyup', (e) => onKey(e, false));
window.addEventListener('blur', releaseInputs);
document.addEventListener('visibilitychange', () => {
  releaseInputs();
  if (document.hidden) audio.pause();
  else {
    audio.resume();
    if (state.mode !== 'depot') keepAwake();
  }
});
// Tablets: no context menu, no pinch zoom, sound from the very first touch.
document.addEventListener('contextmenu', (e) => e.preventDefault());
document.addEventListener('gesturestart', (e) => e.preventDefault());
for (const type of ['pointerdown', 'pointerup', 'touchend']) document.addEventListener(type, () => audio.ensure(), { capture: true });

// ================================================================ parents' corner (hold the gear)

for (const btn of all('.gear')) {
  let timer = 0;
  const stop = () => {
    clearTimeout(timer);
    btn.classList.remove('holding');
  };
  btn.addEventListener('pointerdown', () => {
    btn.classList.add('holding');
    timer = setTimeout(() => {
      stop();
      releaseInputs();
      syncParents();
      $('parents').classList.remove('hidden');
    }, 1100);
  });
  for (const t of ['pointerup', 'pointerleave', 'pointercancel']) btn.addEventListener(t, stop);
}

function syncParents() {
  const on = { ...progress, storybook: state.visualStyle === 'storybook', snow: isWinter(state.visualStyle), real: state.trackMode === 'real', fullscreen: Boolean(document.fullscreenElement) };
  all('.setting').forEach((b) => {
    b.classList.toggle('on', Boolean(on[b.dataset.set]));
    b.setAttribute('aria-pressed', String(Boolean(on[b.dataset.set])));
  });
}
all('.setting').forEach((b) => b.addEventListener('click', async () => {
  const key = b.dataset.set;
  audio.click();
  if (key === 'fullscreen') {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      b.querySelector('small').textContent = 'Geht hier nicht. Tipp: „Zum Home-Bildschirm“ hinzufügen.';
    }
  } else if (key === 'storybook' || key === 'snow') {
    setVisualStyle(wantedStyle !== key ? key : key === 'snow' ? 'storybook' : 'realistic');
  } else if (key === 'real') {
    chooseTrack(state.trackMode === 'real' ? 'straight' : 'real');
  } else {
    save({ [key]: !progress[key] });
    state.assist = progress.assist;
    applyTempo();
    audio.setSound(progress.sound);
    audio.setVoice(progress.voice);
  }
  syncParents();
}));
$('btnCloseParents').addEventListener('click', () => $('parents').classList.add('hidden'));
let resetArmed = 0;
$('btnReset').addEventListener('click', () => {
  if (performance.now() - resetArmed > 4000) {
    resetArmed = performance.now();
    $('btnReset').textContent = 'Wirklich alles löschen? Noch einmal tippen.';
    return;
  }
  resetArmed = 0;
  $('btnReset').textContent = 'Zurückgesetzt';
  save({ stars: 0 });
  chooseLivery('ms');
  drawStars();
});

// ================================================================ display

function syncDrive() {
  $('btnDoors').classList.toggle('open', state.doorsOpen);
  for (const [id, key] of Object.entries(toggles)) $(id).classList.toggle('on', state[key]);
  $('btnView').classList.toggle('hidden', false);
  $('btnLook').classList.toggle('hidden', !(state.mode === '3d' && state.cam3d === 'cockpit'));
  $('btnLook').classList.toggle('on', state.lookRight);
  $('stopLamp').classList.toggle('lit', state.stopRequested);
  $('paxNum').textContent = state.aboard.length;
  $('batteryChip').classList.toggle('hidden', !getBus().isElectric);
  $('minimap').classList.toggle('hidden', state.trackMode !== 'real');
  $('btnTurn').classList.toggle('off', breakActive());
}

const beads = new Map();
const busBead = document.createElement('div');
busBead.className = 'bead-bus';
$('beads').append(busBead);
const beadX = (idx) => 13 + (idx - (state.nextIdx - 1)) * 21;

function updateBand(rebuild = false) {
  const { stops } = currentTrip();
  if (rebuild) {
    beads.forEach((el) => el.remove());
    beads.clear();
    $('lineNum').textContent = getRoute().num;
    $('lineNum').style.background = getRoute().color;
  }
  for (let i = state.nextIdx - 2; i <= state.nextIdx + 4; i++) {
    if (!stops[i] || beads.has(i)) continue;
    const el = document.createElement('div');
    el.className = `bead${stops[i].isTerminus ? ' end' : ''}`;
    el.textContent = 'H';
    el.style.transition = 'left .6s ease';
    $('beads').append(el);
    beads.set(i, el);
  }
  beads.forEach((el, i) => {
    if (i < state.nextIdx - 2 || i > state.nextIdx + 4) {
      el.remove();
      beads.delete(i);
      return;
    }
    el.style.left = `${beadX(i)}%`;
    el.classList.toggle('done', i < state.nextIdx || (i === state.nextIdx && state.halted && state.served));
  });
  const name = nextStop().name;
  if ($('nextName').textContent !== name) $('nextName').textContent = name;
}

function moveBusBead() {
  const { stops } = currentTrip();
  const from = state.nextIdx > 0 ? stops[state.nextIdx - 1].at : stops[0].at - 60;
  const to = stops[state.nextIdx].at;
  const p = clamp((state.tripM - from) / Math.max(1, to - from), 0, 1);
  busBead.style.left = `${(beadX(state.nextIdx - 1) + p * 21).toFixed(1)}%`;
}

let shownKmh = -1;
let shownBattery = -1;
function updateGauge() {
  const kmh = Math.round(state.speedMs * 3.6);
  if (kmh !== shownKmh) {
    shownKmh = kmh;
    $('speedNum').textContent = kmh;
    const p = clamp(kmh / 60, 0, 1);
    $('needle').style.transform = `rotate(${-136 + p * 272}deg)`;
    $('gaugeArc').setAttribute('stroke-dasharray', `${p * 100} 200`);
  }
  const battery = Math.round(state.batteryPct);
  if (battery !== shownBattery) {
    shownBattery = battery;
    $('batteryNum').textContent = battery;
  }
}

// ---------------------------------------------------------------- "press here" helper

const HINTS = {
  gas: { el: $('btnGas'), hold: true },
  doors: { el: $('btnDoors') },
  brake: { el: $('btnBrake'), hold: true }
};
const hint = { key: null, since: 0, spoken: 0 };

function updateHint(now) {
  const busy = !$('gift').classList.contains('hidden') || !$('parents').classList.contains('hidden');
  const key = busy ? null : getHint();
  if (key !== hint.key) {
    HINTS[hint.key]?.el.classList.remove('hint');
    $('hintHand').classList.remove('show');
    Object.assign(hint, { key, since: now, spoken: 0 });
  }
  const target = HINTS[key];
  if (!target) return;
  const idle = now - hint.since;
  if (idle > 0.9) target.el.classList.add('hint');
  if (idle > 2.6 && !$('hintHand').classList.contains('show')) showHand(target);
  if (idle > 6 && now - hint.spoken > 16) {
    hint.spoken = now;
    audio.say(LINES.hint(key), 'hint');
  }
}

/** The hand points at a button from above. If it would cover another button there, it reaches in from below. */
function showHand({ el, hold = false }) {
  const hand = $('hintHand');
  const r = el.getBoundingClientRect();
  const [w, h] = [hand.offsetWidth, hand.offsetHeight];
  const left = r.x + r.width / 2 - w / 2;
  let top = r.y - h * 0.86;
  const covers = all('.toy, .pedal, .door-btn').some((b) => {
    const o = b.getBoundingClientRect();
    return b !== el && o.width && left < o.right && left + w > o.left && top < o.bottom && top + h * 0.8 > o.top;
  });
  if (covers) top = Math.min(r.y + r.height * 0.46, window.innerHeight - h);
  hand.classList.toggle('below', covers);
  hand.classList.toggle('hold', hold); // press and stay instead of tapping
  hand.style.left = `${left}px`;
  hand.style.top = `${top}px`;
  hand.classList.add('show');
}

// ================================================================ main loop

let last = performance.now();
let frame = 0;
let wasBlink = false;
let wheelAngle = 0;
let garbageSeen = 0;

function loop(nowMs) {
  requestAnimationFrame(loop);
  const dt = clamp((nowMs - last) / 1000, 0, 0.12);
  last = nowMs;
  frame++;
  const paused = !$('parents').classList.contains('hidden');

  if (state.mode === 'depot') {
    step(dt);
    depotView.render(dt);
    audio.update({ speedMs: 0, accel: 0, isElectric: true, driving: false, rain: false, siren: null });
  } else if (!paused) {
    const steer = drag ? drag.now : (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
    state.steerInput += (steer - state.steerInput) * (1 - Math.exp(-9 * dt));
    // Slow tablets: several small steps instead of one big jump.
    for (let rest = dt; rest > 0.0005; rest -= 1 / 30) step(Math.min(rest, 1 / 30));
    updateTraffic(dt, (v) => {
      toast({ fire: 'Die Feuerwehr kommt!', ambulance: 'Ein Rettungswagen kommt!', police: 'Die Polizei kommt!' }[v.type], { say: LINES.siren(v.type) });
    });

    if (state.mode === '3d') renderer3d.render(dt);
    else renderer2d.render(dt);

    audio.update({
      speedMs: state.speedMs, accel: state.accelMs2, isElectric: getBus().isElectric,
      driving: !breakActive(), rain: state.rain && !isWinter(state.visualStyle), siren: activeSiren(), garbage: closest('garbage') || closest('plough')
    });
    const b = blinkers();
    if ((b.left || b.right) !== wasBlink) {
      wasBlink = !wasBlink;
      audio.blinkerTick(wasBlink);
    }
    updateGauge();
    if (frame % 4 === 0) {
      moveBusBead();
      updateBand();
      if (state.trackMode === 'real') renderMinimap($('minimap'));
      if (state.mode === '3d') {
        const want = state.steerInput * 70 + (renderer3d.curve || 0) * 150;
        wheelAngle += (want - wheelAngle) * 0.4;
        $('wheel').firstElementChild.style.transform = `rotate(${wheelAngle.toFixed(1)}deg)`;
      }
    }
    if (frame % 30 === 0 && garbageSeen < 2) {
      const v = trafficVehicles.find((o) => ['garbage', 'plough'].includes(o.type) && !o.greeted && o.rel > 0 && o.rel < 38);
      if (v && audio.say(LINES[v.type](), 'hint')) {
        v.greeted = true;
        garbageSeen++;
      }
    }
    updateHint(state.time);
  } else {
    audio.update({ speedMs: 0, accel: 0, isElectric: true, driving: false, rain: false, siren: null });
  }

  // Iris: used for changing views and while the bus turns round.
  if (iris.t < 1) {
    iris.t = Math.min(1, iris.t + dt / iris.dur);
    if (iris.t === 1) iris.done?.();
  }
  let closed = iris.from + (iris.to - iris.from) * iris.t;
  if (state.turnaround.phase === 'turn' && state.mode !== 'depot') {
    const p = breakProgress();
    closed = Math.max(closed, clamp(p < 0.5 ? p / 0.38 : (1 - p) / 0.38, 0, 1));
  }
  setIris(closed);
  stepFx(dt);
}

drawStars();
resetTrip();
resize();
syncDepot();
syncDrive();
updateBand(true);
syncStyle();
requestAnimationFrame(loop);

// From here on every button works. Somebody may have been faster than the download.
document.body.classList.add('ready');
if (window.earlyGo) setMode(view);

// Get ready in the background while the child is choosing, the most important things first.
const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 300));
idle(() => {
  prefetchStyle(state.visualStyle, 'depot');
  prefetchOtherStyles();
  audio.loadSounds();
  audio.load(CORE);
  prepareVoices();
  if (view === '3d') load3d();
});
// The very first touch also wakes up the sound. Only then can somebody say hello.
document.addEventListener('pointerdown', () => {
  setTimeout(() => { if (state.mode === 'depot' && !switching) audio.say(LINES.hello(), 'hint'); }, 900);
}, { once: true });
