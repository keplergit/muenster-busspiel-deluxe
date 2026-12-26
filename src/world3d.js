/**
 * The town in 3D. The whole line is only planned in advance (which house stands where);
 * the geometry itself is built in short pieces around the bus and thrown away again behind it.
 */
import * as THREE from 'three';
import { disposeGroup, Kit, rgb } from './geo3d.js';
import { HOUSES, LANDMARKS } from './buildings3d.js';
import { glowCanvas, signCanvas, signUv, stopNameCanvas, SURFACES, toTexture } from './textures3d.js';
import { onReady } from './assets.js';
import { fading, leaves, meadow, patch, snow, snowOn } from './materials3d.js';
import { gapAround, mound, ridge, shelterSnow, star, winterGarden } from './winter3d.js';
import { isWinter, LOOK_3D } from './visualStyle.js';
import { getCrossings, ROAD, sampleTrack } from './track.js';
import { clamp, hash32, makeRng } from './rng.js';

const PIECE_M = 56;
const VIEW_M = 232;
const FACADE = 16.2; // metres from the centre line to the house fronts
const CURB = 0.14;
const SIDE = /[LR]$/; // left or right of the road: these parts vanish when the camera stands on their side

const TREES = [['#2f7a35', '#7cc257'], ['#3f8a30', '#a3d35d'], ['#2c7449', '#79c07c'], ['#4a8a2c', '#c0d95a']];

const FADE_S = 0.25;

/** Round tree with a slightly bumpy crown. */
export function tree(k, bucket, x, z, rnd, size = 1, seg = 10) {
  const h = (3.0 + rnd() * 1.1) * size;
  const [lo, hi] = TREES[(rnd() * TREES.length) | 0];
  k.cyl(bucket, x, 0, z, 0.2 * size, 0.12 * size, h, '#7a5a3e', 6, false);
  const n = seg > 6 ? 6 : 3;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 6.28 + rnd();
    const d = i ? 0.95 * size : 0;
    k.ball(bucket, x + Math.sin(a) * d, h + (i ? 0.35 + rnd() * 0.7 : 1.35) * size, z + Math.cos(a) * d, (i ? 1.25 + rnd() * 0.35 : 1.6) * size, lo, { top: hi, seg, rough: 0.035, seed: i + x });
  }
}

/** Is the whole road further away than `min` (up to 32 m)? Only looks at the samples in the neighbouring squares. */
export function roadDistance(samples) {
  const CELL = 32;
  const grid = new Map();
  const key = (i, j) => i * 100003 + j;
  for (const q of samples) {
    const k = key(Math.floor(q.x / CELL), Math.floor(q.z / CELL));
    if (grid.has(k)) grid.get(k).push(q);
    else grid.set(k, [q]);
  }
  return (x, z, min) => {
    const [i, j] = [Math.floor(x / CELL), Math.floor(z / CELL)];
    for (let a = i - 1; a <= i + 1; a++) {
      for (let b = j - 1; b <= j + 1; b++) {
        for (const q of grid.get(key(a, b)) || []) if ((q.x - x) ** 2 + (q.z - z) ** 2 <= min * min) return false;
      }
    }
    return true;
  };
}

export class World3D {
  constructor(scene, gl) {
    this.scene = scene;
    this.gl = gl;
    this.leaves = { value: new THREE.Vector2(0.2, 3) }; // strength, leaves per metre
    const signs = toTexture(signCanvas());
    this.glow = toTexture(glowCanvas(), { aniso: 1 });
    const lam = (o) => new THREE.MeshLambertMaterial({ vertexColors: true, ...o });
    this.mats = {
      brick: patch(lam(), snowOn('top', 0.6, 0.85)),
      roof: patch(lam(), snowOn('top', 0.3, 0.55)),
      matte: patch(lam(), snowOn('top', 0.1, 0.5)),
      fir: patch(lam(), snowOn('top', 0.42, 0.72)),
      tree: patch(lam(), leaves(this.leaves), snowOn('tree')),
      far: patch(lam(), snowOn('tree')),
      paving: patch(lam(), snowOn('path')),
      road: patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, envMapIntensity: 0.4 }), snowOn('road')),
      swept: lam({ polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
      sparkA: new THREE.MeshBasicMaterial({ vertexColors: true }),
      sparkB: new THREE.MeshBasicMaterial({ vertexColors: true }),
      paint: lam({ polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
      win: new THREE.MeshStandardMaterial({ vertexColors: true, emissive: '#000000', roughness: 0.35 }),
      sign: lam({ map: signs, emissiveMap: signs, emissive: '#000000', alphaTest: 0.5 }),
      glass: new THREE.MeshStandardMaterial({ color: '#b5dcec', transparent: true, opacity: 0.3, roughness: 0.05, depthWrite: false, side: THREE.DoubleSide }),
      bulb: new THREE.MeshBasicMaterial({ color: '#f2f5f7' }),
      pool: new THREE.MeshBasicMaterial({ map: this.glow, vertexColors: true, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false })
    };
    this.mats.cut = this.mats.matte;
    this.patches = { value: 0.2 };
    this.mats.grass = patch(new THREE.MeshLambertMaterial(), meadow(this.patches));
    this.sets = {}; // style -> surface -> texture
    this.painted = new Map(); // canvas function -> textures: the winter shares most surfaces with the picture book
    this.fades = {}; // 'L' | 'R' -> { cut, t, from, to } while houses vanish or come back
    this.fadeMats = { L: {}, R: {} };
    this.hidden = null;
    this.ground = new THREE.Mesh(new THREE.PlaneGeometry(700, 700).rotateX(-Math.PI / 2), this.mats.grass);
    this.ground.position.y = -0.03;
    this.ground.receiveShadow = true;
    scene.add(this.ground);

    const lampGeo = new THREE.CircleGeometry(0.15, 18);
    this.signalGeo = lampGeo;
    this.signalMats = {
      red: [new THREE.MeshBasicMaterial({ color: '#4a1a18' }), new THREE.MeshBasicMaterial({ color: '#ff4030' })],
      yellow: [new THREE.MeshBasicMaterial({ color: '#4a3a14' }), new THREE.MeshBasicMaterial({ color: '#ffc62e' })],
      green: [new THREE.MeshBasicMaterial({ color: '#16402a' }), new THREE.MeshBasicMaterial({ color: '#3dea72' })]
    };
    this.pieces = [];
    this.track = null;
    this.job = null;
  }

  // ---------------------------------------------------------------- picture book or realistic

  /** Paints the surfaces of one look and brings them to the graphics card. Paintings replace them once they are loaded. */
  prepare(style) {
    if (this.sets[style]) return this.sets[style];
    const set = (this.sets[style] = {});
    const upload = (key, texture) => {
      this.gl.initTexture(texture); // before it is shown, so nothing flashes or jerks
      set[key] = texture;
      if (this.style === style) this._dress(key);
    };
    for (const [key, { canvas, repeat = 1, picture, pictureRepeat = 1 }] of Object.entries(SURFACES[style])) {
      if (!this.painted.has(canvas)) this.painted.set(canvas, [canvas()].flat().map((c) => toTexture(c, { repeat: key !== 'win' })));
      const [t, glow] = this.painted.get(canvas);
      if (glow) upload('winGlow', glow);
      t.repeat.setScalar(repeat);
      upload(key, t);
      if (!picture) continue;
      onReady(picture, (img) => {
        const p = toTexture(img, { repeat: true });
        p.repeat.setScalar(pictureRepeat);
        upload(key, p);
        t.dispose();
      });
    }
    return set;
  }

  _dress(key) {
    const set = this.sets[this.style];
    const change = (m) => {
      if (!m) return;
      const fresh = !m.map;
      if (key === 'winGlow') m.emissiveMap = set.winGlow;
      else m.map = set[key];
      if (fresh || !m.version) m.needsUpdate = true;
    };
    const kind = key === 'winGlow' ? 'win' : key;
    for (const m of [this.mats[kind], this.fadeMats.L[kind], this.fadeMats.R[kind]]) change(m);
  }

  setStyle(style) {
    if (style === this.style) return;
    this.style = style;
    const set = this.prepare(style);
    for (const key of Object.keys(set)) this._dress(key);
    this.patches.value = LOOK_3D[style].macro;
    this.leaves.value.set(...LOOK_3D[style].leaves);
    this.winter = isWinter(style);
    for (const p of this.pieces) if (p.extras) p.extras.visible = this.winter;
    this.setMood(this.night, this.rainy);
  }

  // ---------------------------------------------------------------- planning

  setTrack(track) {
    if (track === this.track) return;
    for (const p of this.pieces) this._drop(p);
    this.track = track;
    this.job = null;
    this.pieces = this._plan(track);
  }

  _plan(track) {
    const L = track.totalLength;
    const from = track.closed ? 0 : -PIECE_M * 4;
    const to = track.closed ? L : L + PIECE_M * 4;
    const n = Math.round((to - from) / PIECE_M);
    const len = (to - from) / n;
    const pieces = Array.from({ length: n }, (_, i) => {
      const s0 = from + i * len;
      const mid = sampleTrack(track, s0 + len / 2);
      return { s0, s1: s0 + len, x: mid.x, z: mid.z, items: [], group: null, extras: null, signals: [] };
    });
    const pieceAt = (s) => pieces[Math.max(0, Math.min(n - 1, Math.floor((s - from) / len)))];
    const clear = track.straight ? (x, z, min) => Math.abs(x) > min : roadDistance(track.samples);

    // Houses: landmarks first, everything else fills the gaps
    const placed = [];
    const put = (s, side, def, kind, seed) => {
      const p = sampleTrack(track, s);
      const off = FACADE + (def.back || 0);
      const gap = Math.min(12.6, off - 0.4);
      const at = (dx, dz) => [p.x + p.rx * side * (off + dz) + p.tx * dx, p.z + p.rz * side * (off + dz) + p.tz * dx];
      const [cx, cz] = at(0, def.d / 2);
      const r = Math.max(def.w, def.d) / 2;
      if (placed.some((o) => (o.x - cx) ** 2 + (o.z - cz) ** 2 < (o.r + r) ** 2)) return false;
      for (const dx of [-def.w / 2, 0, def.w / 2]) for (const dz of [0, def.d]) if (!clear(...at(dx, dz), gap)) return false;
      placed.push({ x: cx, z: cz, r });
      const [x, z] = at(0, 0);
      pieceAt(s).items.push({ type: 'house', side, def, kind, x, z, ry: Math.atan2(-p.rx * side, -p.rz * side), seed });
      return true;
    };
    for (const st of track.stops) {
      const def = LANDMARKS[st.landmark];
      // The far side of the road, so that nothing hides it
      if (def) for (const [ds, side] of [[0, -1], [10, -1], [-10, -1], [0, 1]]) if (put(st.dist + ds, side, def, st.landmark, hash32(st.names[0] || st.names[1]))) break;
    }
    const kinds = Object.keys(HOUSES);
    for (const side of [-1, 1]) {
      let last = '';
      for (let s = from + 4; s < to - 4;) {
        const h = hash32(track.routeId, side, Math.round(s));
        const city = track.stops.some((st) => st.landmark === 'hbf' && Math.abs(st.dist - s) < 80);
        let kind = city && h % 3 ? 'market' : kinds[h % 4];
        if (kind === last && kind !== 'market') kind = kinds[(h + 1) % 4];
        const def = HOUSES[kind];
        if (h % 11 !== 0 && put(s + def.w / 2, side, def, kind, h)) {
          last = kind;
          s += def.w + 1.6 + (h % 40) / 10;
        } else s += 5;
      }
    }
    // Trees along the pavement, lamps, trees far away
    const nearStop = (s, m) => track.stops.some((st) => Math.abs(st.dist - s) < m || (track.closed && L - Math.abs(st.dist - s) < m));
    const nearZebra = (s, m) => getCrossings(track).some((c) => Math.abs(c - s) < m);
    for (let s = from + 3; s < to; s += 8.5) {
      for (const side of [-1, 1]) {
        const h = hash32('t', track.routeId, side, Math.round(s));
        const p = sampleTrack(track, s);
        const spot = (off) => [p.x + p.rx * side * off, p.z + p.rz * side * off];
        const [x, z] = spot(11.5);
        if (h % 5 && !nearStop(s, 13) && !nearZebra(s, 15) && clear(x, z, 10.9)) pieceAt(s).items.push({ type: 'tree', side, x, z, seed: h });
        for (let i = 0; i < 2; i++) {
          const q = hash32('w', track.routeId, side, Math.round(s), i);
          const [fx, fz] = spot(36 + (q % 340) / 10);
          if (q % 3 && clear(fx, fz, 31)) pieceAt(s).items.push({ type: 'wood', side, x: fx, z: fz, seed: q });
        }
      }
    }
    for (let i = 0, s = from + 9; s < to; s += 28, i++) {
      const side = i % 2 ? 1 : -1;
      if (!nearZebra(s, 3)) pieceAt(s).items.push({ type: 'lamp', side, s: nearStop(s, 9) ? s + 11 : s });
    }
    for (const st of track.stops) {
      // Way there: right side, way back: left side. Not every stop exists on both.
      st.names.forEach((name, i) => name && pieceAt(st.dist).items.push({ type: 'stop', s: st.dist, dir: i ? -1 : 1, name, seed: hash32(name, i ? -1 : 1) }));
    }
    getCrossings(track).forEach((s, physIdx) => pieceAt(s).items.push({ type: 'zebra', s, physIdx }));
    return pieces;
  }

  // ---------------------------------------------------------------- streaming

  /** `budgetMs` limits the work per frame; Infinity builds everything in sight at once. */
  update(x, z, budgetMs) {
    this.ground.position.set(Math.round(x / 14) * 14, -0.03, Math.round(z / 14) * 14);
    const t0 = performance.now();
    do {
      if (!this.job) {
        let best = null;
        let bestD = VIEW_M;
        for (const p of this.pieces) {
          const d = Math.hypot(p.x - x, p.z - z);
          if (p.group && d > VIEW_M + 50) this._drop(p);
          else if ((!p.group || (this.winter && !p.extras)) && d < bestD) {
            best = p;
            bestD = d;
          }
        }
        if (!best) return;
        this.job = { piece: best, steps: best.group ? this._buildWinter(best) : this._build(best) };
      }
      if (this.job.steps.next().done) this.job = null;
    } while (performance.now() - t0 < budgetMs);
  }

  _drop(p) {
    if (!p.group) return;
    disposeGroup(p.group);
    if (p.extras) disposeGroup(p.extras);
    p.group = null;
    p.extras = null;
    p.signals = [];
  }

  *_build(piece) {
    const k = new Kit();
    this._street(k, piece);
    yield;
    const extra = [];
    piece.signals = [];
    for (const it of piece.items) {
      const rnd = makeRng(it.seed || 1);
      k.side = ['house', 'tree', 'wood'].includes(it.type) ? (it.side > 0 ? 'R' : 'L') : '';
      if (it.type === 'house') k.at(it.x, 0, it.z, it.ry, () => it.def.build(k, rnd, { tree }));
      else if (it.type === 'tree') tree(k, 'tree', it.x, it.z, rnd);
      else if (it.type === 'wood') tree(k, 'far', it.x, it.z, rnd, 1.25 + rnd() * 0.7, 6);
      else if (it.type === 'lamp') this._lamp(k, it);
      else if (it.type === 'stop') extra.push(this._stop(k, it, rnd));
      else if (it.type === 'zebra') this._zebra(k, it, piece, extra);
      yield;
    }
    const group = new THREE.Group();
    yield* this._meshes(k, group);
    if (extra.length) group.add(...extra);
    piece.group = group;
    this.scene.add(group);
  }

  /** Snow banks, snowmen and lights of one piece: only built while it is winter. */
  *_buildWinter(piece) {
    const k = new Kit();
    const { track } = this;
    const length = track.closed ? track.totalLength : 0;
    const [stops, zebras] = [gapAround(track.stops.map((st) => st.dist), 17, length), gapAround(getCrossings(track), 3.6, length)];
    for (const side of [-1, 1]) {
      ridge(k, track, piece.s0, piece.s1, side, (s) => Math.min(stops(s), zebras(s)));
      yield;
    }
    const trees = this.pieces.filter((p) => (p.x - piece.x) ** 2 + (p.z - piece.z) ** 2 < (PIECE_M * 1.6) ** 2)
      .flatMap((p) => p.items.filter((it) => it.type === 'tree'));
    const free = (x, z, r) => trees.every((t) => (t.x - x) ** 2 + (t.z - z) ** 2 > r * r);
    for (const it of piece.items) {
      k.side = ['house', 'tree'].includes(it.type) ? (it.side > 0 ? 'R' : 'L') : '';
      if (it.type === 'house') yield* winterGarden(k, it, free);
      else if (it.type === 'tree') mound(k, it.x, it.z, it.seed);
      else if (it.type === 'lamp') {
        this._beside(k, it.s, 1, () => {
          const [x, y] = [it.side * 9.45, 4.5];
          star(k, 'sparkA', x, y, 0.13, 0.52);
          star(k, 'sparkA', x, y, -0.13, 0.52);
          for (const q of [1, -1]) k.quad('pool', [x - q * 1.3, y - 1.3, q * 0.2], [x + q * 1.3, y - 1.3, q * 0.2], [x + q * 1.3, y + 1.3, q * 0.2], [x - q * 1.3, y + 1.3, q * 0.2], [0.6, 0.45, 0.2]);
        });
      } else if (it.type === 'stop') {
        this._beside(k, it.s, it.dir, () => {
          k.at(9.0, CURB, 4.4, 0, () => shelterSnow(k, `cut${it.dir > 0 ? 'R' : 'L'}`, it.seed));
          k.ball('matte', 8.7, CURB + 3.5, -6.9, 0.2, '#f7faff', { seg: 8, sy: 0.5, sz: 0.7 });
        });
      } else if (it.type === 'zebra') this._mark(k, it.s - 2.6, it.s + 2.6, -5.3, 5.3, '#8d9299', 0.011, 'swept');
      else continue;
      yield;
    }
    const group = new THREE.Group();
    yield* this._meshes(k, group);
    group.visible = this.winter;
    piece.extras = group;
    this.scene.add(group);
  }

  /** One mesh per bucket of the kit. */
  *_meshes(k, group) {
    k.side = '';
    const cast = ['brick', 'roof', 'matte', 'fir', 'tree', 'cut'];
    const receive = ['brick', 'roof', 'matte', 'fir', 'paving', 'road', 'paint', 'swept', 'win', 'grass'];
    for (const name of [...k.buckets.keys()]) {
      const geo = k.geometry(name);
      k.buckets.delete(name);
      if (geo) {
        const kind = name.replace(SIDE, '');
        const m = new THREE.Mesh(geo, this.mats[kind]);
        m.name = name;
        m.castShadow = cast.includes(kind);
        m.receiveShadow = receive.includes(kind);
        m.matrixAutoUpdate = false;
        if (kind === 'glass') m.renderOrder = 2;
        this._place(m);
        group.add(m);
      }
      yield;
    }
  }

  // ---------------------------------------------------------------- street

  _street(k, { s0, s1 }) {
    const { track } = this;
    const step = track.straight ? 14 : 2.8;
    const n = Math.max(1, Math.round((s1 - s0) / step));
    const row = Array.from({ length: n + 1 }, (_, i) => {
      const s = s0 + ((s1 - s0) * i) / n;
      return { ...sampleTrack(track, s), at: s };
    });
    const ribbon = (name, a, ya, b, yb, color, tile = 0) => {
      const bucket = k._b(name);
      const c = rgb(color);
      const l = Math.hypot(b - a, yb - ya);
      const [ny, no] = [(b - a) / l, -(yb - ya) / l];
      const first = bucket.count;
      for (const p of row) {
        const [nx, nz] = [p.rx * no, p.rz * no];
        const v = p.at / (tile || 1);
        k.vert(bucket, p.x + p.rx * a, ya, p.z + p.rz * a, nx, ny, nz, c, a / (tile || 1), v);
        k.vert(bucket, p.x + p.rx * b, yb, p.z + p.rz * b, nx, ny, nz, c, (a + l) / (tile || 1), v);
      }
      for (let i = 0; i < n; i++) {
        const q = first + i * 2;
        bucket.i.push(q, q + 1, q + 3, q, q + 3, q + 2);
      }
    };
    ribbon('road', -ROAD.half, 0, ROAD.half, 0, '#7f858c', 4);
    for (const m of [1, -1]) {
      const both = (name, a, ya, b, yb, color, tile) => (m > 0 ? ribbon(name, a, ya, b, yb, color, tile) : ribbon(name, -b, yb, -a, ya, color, tile));
      both('road', 5.02, 0.012, 5.16, 0.012, '#ffffff', 4);
      both('matte', ROAD.half, 0, ROAD.half + 0.03, CURB, '#c3c1ba');
      both('matte', ROAD.half + 0.03, CURB, ROAD.curb, CURB, '#e6e4dd');
      both('paving', ROAD.curb, CURB, ROAD.bike, CURB, '#d2776a', 0.9);
      both('paving', ROAD.bike, CURB, ROAD.walk, CURB, '#ebe7de', 1.3);
      both('matte', ROAD.walk, CURB, ROAD.walk + 0.14, CURB, '#c9c5bb');
      both('grass', ROAD.walk + 0.14, CURB, ROAD.walk + 0.6, -0.04, '#ffffff', 700); // same scale as the big lawn
    }
    // Broken centre line, 3 m on and 3 m off
    for (let s = Math.ceil(s0 / 6) * 6; s < s1; s += 6) this._mark(k, s, s + 3, -0.08, 0.08);
  }

  /** White paint on the road between two positions and two lateral offsets. */
  _mark(k, sa, sb, a, b, color = '#ffffff', y = 0.012, bucket = 'paint') {
    const p = sampleTrack(this.track, sa);
    const q = sampleTrack(this.track, sb);
    k.quad(bucket, [p.x + p.rx * a, y, p.z + p.rz * a], [p.x + p.rx * b, y, p.z + p.rz * b], [q.x + q.rx * b, y, q.z + q.rz * b], [q.x + q.rx * a, y, q.z + q.rz * a], color);
  }

  /** Frame beside the road: x = right in driving direction, -z = forward. */
  _beside(k, s, dir, fn) {
    const p = sampleTrack(this.track, s, dir < 0);
    k.at(p.x, 0, p.z, p.yaw, fn);
  }

  _lamp(k, { s, side }) {
    this._beside(k, s, 1, () => {
      const x = side * 9.45;
      k.cyl('matte', x, CURB, 0, 0.1, 0.06, 6.1, '#56626d', 7, false);
      k.box('matte', x, CURB, 0, 0.26, 0.7, 0.26, '#3f4a54');
      k.bar('matte', [x, 6.15, 0], [x - side * 1.7, 6.45, 0], 0.09, '#56626d');
      k.box('matte', x - side * 2.0, 6.42, 0, 0.95, 0.12, 0.34, '#56626d', { bottom: true });
      k.box('bulb', x - side * 2.0, 6.37, 0, 0.8, 0.05, 0.27, '#ffffff', { bottom: true });
      const c = [1, 0.8, 0.45];
      const [cx, r] = [x - side * 3.4, 9.5];
      k.quad('pool', [cx - r, 0.19, r], [cx + r, 0.19, r], [cx + r, 0.19, -r], [cx - r, 0.19, -r], c);
      const h = 0.95;
      k.quad('pool', [x - side * 2 - h, 6.35 - h, 0], [x - side * 2 + h, 6.35 - h, 0], [x - side * 2 + h, 6.35 + h, 0], [x - side * 2 - h, 6.35 + h, 0], c);
      k.quad('pool', [x - side * 2 + h, 6.35 - h, 0], [x - side * 2 - h, 6.35 - h, 0], [x - side * 2 - h, 6.35 + h, 0], [x - side * 2 + h, 6.35 + h, 0], c);
    });
  }

  /** Bus stop for one driving direction: shelter, H sign, name board, bike stand. */
  _stop(k, { s, dir, name, seed }, rnd) {
    let board;
    const side = dir > 0 ? 'R' : 'L';
    const [solid, glass] = [`cut${side}`, `glass${side}`]; // gone while the camera stands on this pavement
    this._beside(k, s, dir, () => {
      // Shelter behind the front door (4.4 m behind the bus centre)
      k.at(9.0, CURB, 4.4, 0, () => {
        k.box('paving', 0.2, -0.02, 0, 2.2, 0.03, 4.6, '#cfcabd', { tile: 2 });
        for (const z of [-2, 2]) for (const x of [-0.65, 0.65]) k.box(solid, x, 0, z, 0.08, 2.42, 0.08, '#34424f');
        k.box(solid, 0, 2.42, 0, 1.75, 0.1, 4.5, '#34424f', { bottom: true });
        k.box(solid, 0, 2.52, 0, 1.6, 0.07, 4.3, '#6bb04f');
        for (let i = 0; i < 9; i++) k.ball(solid, (rnd() - 0.5) * 1.2, 2.6, (rnd() - 0.5) * 3.8, 0.16, i % 3 ? '#7fc25a' : '#ffd93b', { seg: 5, sy: 0.6 });
        k.quad(glass, [0.66, 0.12, 2], [0.66, 0.12, -2], [0.66, 2.3, -2], [0.66, 2.3, 2], '#ffffff');
        for (const z of [-2, 2]) k.quad(glass, [-0.6, 0.12, z], [0.62, 0.12, z], [0.62, 2.3, z], [-0.6, 2.3, z], '#ffffff');
        k.box('matte', 0.4, 0.44, 0.4, 0.42, 0.07, 2.5, '#b9793f', { bottom: true });
        for (const z of [-0.6, 1.4]) k.box('matte', 0.4, 0, z, 0.3, 0.44, 0.07, '#34424f');
        k.quad('pool', [-3, 0.05, 3.6], [3, 0.05, 3.6], [3, 0.05, -3.6], [-3, 0.05, -3.6], [1, 0.95, 0.75]);
      });
      // H pole beside the front door
      k.at(8.7, CURB, -6.9, 0, () => {
        k.cyl('matte', 0, 0, 0, 0.055, 0.055, 2.75, '#a3aeb8', 8);
        const r = 0.46;
        k.quad('sign', [-r, 2.6, 0.04], [r, 2.6, 0.04], [r, 3.52, 0.04], [-r, 3.52, 0.04], '#ffffff', signUv.h);
        k.quad('sign', [r, 2.6, -0.04], [-r, 2.6, -0.04], [-r, 3.52, -0.04], [r, 3.52, -0.04], '#ffffff', signUv.h);
        k.box('matte', 0, 1.25, 0.06, 0.5, 0.62, 0.05, '#34424f', { bottom: true });
        k.quad('sign', [-0.22, 1.29, 0.09], [0.22, 1.29, 0.09], [0.22, 1.83, 0.09], [-0.22, 1.83, 0.09], '#ffffff', signUv.plan);
      });
      // Yellow line and ribbed stones where people wait
      k.box('matte', 7.62, CURB - 0.002, -1.3, 0.3, 0.014, 11, '#f7f4ea');
      k.quad('paint', [5.0, 0.013, 7.4], [5.3, 0.013, 7.4], [5.3, 0.013, -8], [5.0, 0.013, -8], '#ffd21f');
      // Leezen
      for (let i = 0; i < 3 + (seed % 3); i++) bikeStand(k, 9.25, 9.4 + i * 0.8, ['#1f8a45', '#c8352b', '#2f6fc0', '#e59a1c', '#59626c'][(seed + i) % 5]);
      // Litter bin
      k.cyl('matte', 9.0, CURB, 1.3, 0.2, 0.23, 0.8, '#ff8a1e', 9);
      const tex = toTexture(stopNameCanvas(name));
      const geo = new THREE.PlaneGeometry(4.3, 0.54);
      const mat = new THREE.MeshLambertMaterial({ map: tex, emissiveMap: tex, emissive: '#ffffff', emissiveIntensity: 0.28 });
      const face = (x, y, z, ry) => {
        const m = new THREE.Mesh(geo, mat);
        m.userData.ownMaterial = true;
        m.applyMatrix4(k.m.clone().multiply(new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, z)));
        return m;
      };
      board = new THREE.Group();
      board.name = solid;
      board.visible = this.hidden !== side;
      // Towards the street, and across the roof for the view from behind the bus
      board.add(face(8.12, CURB + 2.86, 4.4, -Math.PI / 2), face(9.0, CURB + 2.86, 6.62, 0), face(9.0, CURB + 2.86, 2.18, Math.PI), face(9.9, CURB + 2.86, 4.4, Math.PI / 2));
      k.box(solid, 9.0, CURB + 2.58, 4.4, 1.7, 0.56, 4.38, '#17508c');
    });
    return board;
  }

  _zebra(k, { s, physIdx }, piece, extra) {
    for (let y = -4.8; y <= 4.85; y += 1.2) this._mark(k, s - 1.7, s + 1.7, y - 0.3, y + 0.3, '#ffffff', 0.014);
    const lamps = { red: [], yellow: [], green: [] };
    for (const dir of [1, -1]) {
      this._beside(k, s, dir, () => {
        this._light(k, lamps, 7.9, 2.35);
        // Ribbed strip that shows blind people where to cross
        k.box('matte', 8.7, CURB - 0.003, 0, 0.62, 0.01, 3.3, '#e9e4d6');
        for (let i = -2; i <= 2; i++) k.box('matte', 8.7 + i * 0.12, CURB, 0, 0.05, 0.018, 3.2, '#cfc8b6');
        // Stop line
        k.quad('paint', [0.25, 0.013, 3.3], [5.0, 0.013, 3.3], [5.0, 0.013, 2.9], [0.25, 0.013, 2.9], '#ffffff');
      });
    }
    const signal = { physIdx, meshes: {} };
    for (const [color, list] of Object.entries(lamps)) {
      const mesh = new THREE.InstancedMesh(this.signalGeo, this.signalMats[color][0], list.length);
      list.forEach((m, i) => mesh.setMatrixAt(i, m));
      mesh.computeBoundingSphere();
      signal.meshes[color] = mesh;
      extra.push(mesh);
    }
    piece.signals.push(signal);
  }

  /** Traffic light on the pavement plus a second head above the lane. */
  _light(k, lamps, x, z) {
    k.cyl('matte', x, CURB, z, 0.085, 0.07, 5.3, '#4b5763', 8);
    k.bar('matte', [x, 5.2, z], [2.9, 5.35, z], 0.1, '#4b5763');
    const heads = [[x, 2.15], [3.1, 4.65]];
    for (const [hx, hy] of heads) {
      k.box('matte', hx, hy, z + 0.12, 0.46, 1.24, 0.24, '#1c252e', { bottom: true });
      k.box('matte', hx, hy - 0.05, z + 0.02, 0.62, 1.34, 0.04, '#f7f5ee', { bottom: true });
      ['green', 'yellow', 'red'].forEach((c, i) => {
        const y = hy + 0.22 + i * 0.4;
        lamps[c].push(k.m.clone().multiply(new THREE.Matrix4().makeTranslation(hx, y, z + 0.25)));
        k.box('matte', hx, y + 0.15, z + 0.31, 0.32, 0.03, 0.14, '#0e141a', { bottom: true });
      });
    }
    const [r, sy] = [0.4, 3.62];
    k.quad('sign', [x - r, sy, z + 0.1], [x + r, sy, z + 0.1], [x + r, sy + r * 2, z + 0.1], [x - r, sy + r * 2, z + 0.1], '#ffffff', signUv.zebra);
  }

  // ---------------------------------------------------------------- moods

  setMood(night, rain) {
    this.night = night;
    this.rainy = rain;
    const m = this.mats;
    for (const w of [m.win, this.fadeMats.L.win, this.fadeMats.R.win]) {
      w?.emissive.set(night ? '#ffffff' : '#000000');
      if (w) w.emissiveIntensity = night ? 1.05 : 0;
    }
    m.sign.emissive.set(night ? '#ffffff' : '#000000');
    m.sign.emissiveIntensity = night ? 0.45 : 0;
    m.bulb.color.set(night ? '#fff0c0' : '#f2f5f7');
    // When it snows nothing gets wet, but the wheel tracks slowly disappear
    const wet = rain && !this.winter;
    snow.value = this.winter ? (rain ? 1.4 : 1) : 0;
    m.road.roughness = wet ? 0.22 : LOOK_3D[this.style || 'storybook'].roadRough;
    m.road.envMapIntensity = wet ? 1.3 : 0.4;
    m.pool.opacity = this.winter ? 0.46 : 0.8; // snow is bright enough by itself
    m.road.color.set(wet ? '#8f989f' : '#ffffff');
    m.paving.color.set(wet ? '#b3b8ba' : '#ffffff');
    for (const p of this.pieces) for (const o of this._parts(p)) if (o.name.startsWith('pool')) o.visible = this._shown(o.name);
  }

  _parts(p) {
    return [...(p.group?.children || []), ...(p.extras?.children || [])];
  }

  _shown(name) {
    return (this.night || !name.startsWith('pool')) && !(this.hidden && name.endsWith(this.hidden));
  }

  /** Visibility and material of one mesh: solid, fading or gone. */
  _place(mesh) {
    const { name } = mesh;
    const fade = SIDE.test(name) ? this.fades[name.slice(-1)] : null;
    if (!fade) {
      mesh.visible = this._shown(name);
      if (mesh.userData.solid) mesh.material = mesh.userData.solid;
      return;
    }
    const side = name.slice(-1);
    const kind = name.replace(SIDE, '');
    if (!this.mats[kind]) { // the name board of a stop: too small to be worth a pattern
      mesh.visible = fade.cut.value < 0.5;
      return;
    }
    mesh.userData.solid ??= mesh.material;
    mesh.material = this.fadeMats[side][kind] ??= fading(mesh.userData.solid, fade.cut);
    mesh.visible = this.night || kind !== 'pool';
  }

  _placeSide(side) {
    for (const p of this.pieces) for (const o of this._parts(p)) if (o.name.endsWith(side) && SIDE.test(o.name)) this._place(o);
  }

  /**
   * The camera beside the road must not look into houses, trees and shelters: they dissolve within a quarter second.
   * side: 'L', 'R' or null
   */
  cutAway(side, atOnce = false) {
    if (side === this.hidden) return;
    const before = this.hidden;
    this.hidden = side;
    for (const [s, to] of [[before, 0], [side, 1]]) {
      if (!s) continue;
      if (atOnce) delete this.fades[s];
      else {
        const cut = (this.cuts ??= { L: { value: 0 }, R: { value: 0 } })[s];
        cut.value = 1 - to;
        this.fades[s] = { cut, to };
      }
      this._placeSide(s);
    }
  }

  /** Moves running fades on. */
  tick(dt) {
    if (this.winter) {
      this.twinkle = ((this.twinkle || 0) + dt * 1.6) % (Math.PI * 2);
      this.mats.sparkA.color.setScalar(0.82 + 0.3 * Math.sin(this.twinkle));
      this.mats.sparkB.color.setScalar(0.82 - 0.3 * Math.sin(this.twinkle));
    }
    for (const [side, f] of Object.entries(this.fades)) {
      f.cut.value = clamp(f.cut.value + (f.to ? dt : -dt) / FADE_S, 0, 1);
      if (f.cut.value === f.to) delete this.fades[side];
      this._placeSide(side);
    }
  }

  /** Compiles the dissolving versions while loading, not in the middle of the ride. */
  fadeSamples() {
    this.cuts ??= { L: { value: 0 }, R: { value: 0 } };
    const geo = new THREE.BoxGeometry(0.01, 0.01, 0.01);
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 3), 3));
    const group = new THREE.Group();
    for (const kind of ['brick', 'roof', 'matte', 'tree', 'far', 'paving', 'win', 'sign', 'glass', 'cut', 'fir', 'sparkA', 'sparkB']) {
      for (const side of ['L', 'R']) {
        this.fadeMats[side][kind] ??= fading(this.mats[kind], this.cuts[side]);
        const m = new THREE.Mesh(geo, this.fadeMats[side][kind]);
        m.receiveShadow = true;
        m.frustumCulled = false;
        group.add(m);
      }
    }
    for (const kind of ['swept', 'fir', 'sparkA']) {
      const m = new THREE.Mesh(geo, this.mats[kind]);
      m.receiveShadow = kind === 'swept';
      m.frustumCulled = false;
      group.add(m);
    }
    return group;
  }

  /** phaseOf(physical index) -> 'green' | 'yellow' | 'red' | 'redyellow' */
  setSignals(phaseOf) {
    for (const p of this.pieces) {
      for (const s of p.signals) {
        const phase = phaseOf(s.physIdx);
        if (s.phase === phase) continue;
        s.phase = phase;
        for (const [c, mesh] of Object.entries(s.meshes)) mesh.material = this.signalMats[c][phase.includes(c) ? 1 : 0];
      }
    }
  }
}

function bikeStand(k, x, z, color) {
  k.at(x, CURB, z, 0.25, () => {
    for (const q of [-0.5, 0.5]) {
      const t = new THREE.TorusGeometry(0.31, 0.026, 5, 14);
      k.geom('matte', t, '#1b2027', new THREE.Matrix4().makeTranslation(q, 0.33, 0));
      t.dispose();
    }
    const bar = (a, b, t, c = color) => k.bar('matte', [...a, 0], [...b, 0], t, c);
    bar([-0.5, 0.33], [-0.02, 0.34], 0.035);
    bar([-0.02, 0.34], [0.36, 0.82], 0.045);
    bar([-0.2, 0.8], [0.36, 0.82], 0.045);
    bar([-0.02, 0.34], [-0.22, 0.88], 0.04);
    bar([0.5, 0.33], [0.35, 0.98], 0.04);
    k.box('matte', 0.35, 0.98, 0, 0.05, 0.04, 0.5, '#c9d2da');
    k.box('matte', -0.24, 0.88, 0, 0.26, 0.06, 0.15, '#2b2118');
  });
}
