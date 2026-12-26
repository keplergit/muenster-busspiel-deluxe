/**
 * The player's bus: a real hollow body with windows, doors, seats and passengers.
 * Local axes: forward = -z, right = +x. A point `d` metres behind the front bumper lies at z = d - FRONT_M.
 */
import * as THREE from 'three';
import { BODY, busSpec, FRONT_M, signRows } from './busSpec.js';
import { liveryById, paintBusLabel, paintBusSide } from './liveries.js';
import { DRIVER, dressFor } from './people.js';
import { passengerMat, seatedGeometry } from './people3d.js';
import { disposeGroup, Kit, mix, rgb, roundedSlab, selfLit } from './geo3d.js';
import { ledCanvas, toTexture } from './textures3d.js';
import { circle, fillRR, FONT, makeCanvas, vGrad } from './draw2d.js';
import { wheelGeometry, wheelTexture } from './wheels3d.js';
import { tyreById } from './wheels.js';
import { clamp } from './rng.js';
import { patch as extend, snowOn } from './materials3d.js';
import { isPainted, isWinter, LOOK_2D, LOOK_3D } from './visualStyle.js';

const HW = BODY.half;
const Y0 = BODY.skirt;
const YS = 2.72; // the side wall ends here, above it the roof curves inwards
const Y1 = BODY.roof;
const H = Y1 - Y0;
const PX = 1.7; // texture pixels per centimetre
const END_F = 0.3;
const END_R = 0.25;
const zOf = (d) => d - FRONT_M;
/** Room for a wheel: nothing of the body may stand between `inner` and the outside within `half` metres of the axle. */
export const ARCH = { inner: 0.76, half: 0.62, top: 1.05 };
/** Seats above a wheel stand on the wheel box, as in a real low-floor bus. */
const seatLift = (spec, d) => (spec.axles.some((a) => Math.abs(a - d) < ARCH.half + 0.3) ? 0.23 : 0);

// ------------------------------------------------------------------ surfaces

const halfWidth = (y) => (y <= YS ? HW : 0.95 + (HW - 0.95) * Math.sqrt(Math.max(0, 1 - ((y - YS) / (Y1 - YS)) ** 2)));
const frontPoint = (depth) => (u, y) => {
  let b = depth;
  if (y > 1.25) b = depth * (1 - 0.34 * ((Math.min(y, 2.6) - 1.25) / 1.35) ** 1.3);
  if (y > 2.6) b *= Math.sqrt(Math.max(0, 1 - ((y - 2.6) / (Y1 - 2.6)) ** 2));
  return [u * halfWidth(y), y, -(FRONT_M - END_F) - b * (1 - Math.abs(u) ** 3.4)];
};

/** Curved patch with smooth normals. `flip` = mirrored to the rear end. */
function patch(k, name, fn, us, ys, color, { uv = (u, y) => [(u + 1) / 2, (y - Y0) / H], out = 0, skip = null, place = (p) => p, flip = false } = {}) {
  const b = k._b(name);
  const c = rgb(color);
  const e = 0.004;
  const idx = us.map((u) => ys.map((y) => {
    const p = fn(u, y);
    const [a1, a2] = [fn(Math.max(-1, u - e), y), fn(Math.min(1, u + e), y)];
    const [b1, b2] = [fn(u, Math.max(Y0, y - e)), fn(u, Math.min(Y1 - 0.001, y + e))];
    const s = [a2[0] - a1[0], a2[1] - a1[1], a2[2] - a1[2]];
    const t = [b2[0] - b1[0], b2[1] - b1[1], b2[2] - b1[2]];
    const n = new THREE.Vector3(...t).cross(new THREE.Vector3(...s)).normalize();
    const q = place([p[0] + n.x * out, p[1] + n.y * out, p[2] + n.z * out]);
    return k.vert(b, ...q, n.x, n.y, flip ? -n.z : n.z, c, ...uv(u, y));
  }));
  for (let i = 0; i + 1 < us.length; i++) {
    for (let j = 0; j + 1 < ys.length; j++) {
      if (skip?.((us[i] + us[i + 1]) / 2, (ys[j] + ys[j + 1]) / 2)) continue;
      const [p, q, r, s] = [idx[i][j], idx[i + 1][j], idx[i + 1][j + 1], idx[i][j + 1]];
      if (flip) b.i.push(p, q, r, p, r, s);
      else b.i.push(p, r, q, p, s, r);
    }
  }
}

/** Side wall with real holes for windows, doors and wheels. side: +1 right, -1 left; inner = seen from inside. */
function sideWall(k, name, spec, side, d0, d1, x, inner, color) {
  const shape = new THREE.Shape();
  shape.moveTo(d0, Y0);
  for (const a of spec.axles) {
    if (a < d0 || a > d1) continue;
    shape.lineTo(a - 0.6, Y0);
    shape.absarc(a, 0.43, 0.6, Math.PI, 0, true);
    shape.lineTo(a + 0.6, Y0);
  }
  shape.lineTo(d1, Y0);
  shape.lineTo(d1, YS);
  shape.lineTo(d0, YS);
  shape.closePath();
  const hole = (a, b, y0, y1, r) => {
    const h = new THREE.Path();
    h.moveTo(a + r, y0);
    h.lineTo(b - r, y0);
    h.quadraticCurveTo(b, y0, b, y0 + r);
    h.lineTo(b, y1 - r);
    h.quadraticCurveTo(b, y1, b - r, y1);
    h.lineTo(a + r, y1);
    h.quadraticCurveTo(a, y1, a, y1 - r);
    h.lineTo(a, y0 + r);
    h.quadraticCurveTo(a, y0, a + r, y0);
    shape.holes.push(h);
  };
  for (const [a, b] of side > 0 ? spec.panesRight : spec.panesLeft) if (a > d0 && b < d1) hole(a, b, BODY.winBottom, BODY.winTop, 0.07);
  if (side > 0) for (const d of spec.doors) if (d > d0 && d < d1) hole(d - spec.doorW / 2, d + spec.doorW / 2, Y0 + 0.03, 2.6, 0.02);
  const g = new THREE.ShapeGeometry(shape, 6);
  const { position } = g.attributes;
  const b = k._b(name);
  const first = b.count;
  const c = rgb(color);
  const nx = inner ? -side : side;
  for (let i = 0; i < position.count; i++) {
    const d = position.getX(i);
    const y = position.getY(i);
    k.vert(b, x, y, zOf(d), nx, 0, 0, c, side > 0 ? 1 - d / spec.len : d / spec.len, (y - Y0) / H);
  }
  // ShapeGeometry looks towards the left side of the bus once it is turned into place
  const ix = g.index.array;
  for (let i = 0; i < ix.length; i += 3) {
    if (nx < 0) b.i.push(first + ix[i], first + ix[i + 1], first + ix[i + 2]);
    else b.i.push(first + ix[i], first + ix[i + 2], first + ix[i + 1]);
  }
  g.dispose();
}

function roof(k, d0, d1, color) {
  const b = k._b('roof');
  const c = rgb(color);
  const pts = [];
  for (let i = 0; i <= 6; i++) {
    const a = (i / 6) * Math.PI / 2;
    pts.push([0.95 + (HW - 0.95) * Math.cos(a), YS + (Y1 - YS) * Math.sin(a), Math.cos(a), Math.sin(a)]);
  }
  for (let i = 6; i >= 0; i--) pts.push([-pts[i][0], pts[i][1], -pts[i][2], pts[i][3]]);
  const first = b.count;
  for (const [x, y, nx, ny] of pts) {
    k.vert(b, x, y, zOf(d0), nx, ny, 0, c);
    k.vert(b, x, y, zOf(d1), nx, ny, 0, c);
  }
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = first + i * 2;
    b.i.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
  }
}

// ------------------------------------------------------------------ textures

/** Paint: matt like in a painted book, or lacquer with a clear coat that mirrors the sky. */
function lacquer(style, options) {
  const { roughness, metalness, clearcoat, env } = LOOK_3D[style].bus;
  const o = { roughness, metalness, envMapIntensity: env, ...options };
  return clearcoat ? new THREE.MeshPhysicalMaterial({ ...o, clearcoat, clearcoatRoughness: 0.07 }) : new THREE.MeshStandardMaterial(o);
}
const pen = (g, width) => Object.assign(g, { strokeStyle: LOOK_2D.storybook.ink, lineWidth: width, lineJoin: 'round', lineCap: 'round' });

function sideTexture(spec, livery, facing, electric, style) {
  const len = spec.len * 100;
  const h = H * 100;
  const c = makeCanvas(len * PX, h * PX);
  const g = c.getContext('2d');
  g.scale(PX, PX);
  paintBusSide(g, livery, len, h, { facing, electric });
  // Dark band around the windows
  const top = (Y1 - BODY.winTop) * 100 - 9;
  const bottom = (Y1 - BODY.winBottom) * 100 + 9;
  fillRR(g, 24, top, len - 48, bottom - top, 12, '#111a23');
  paintBusLabel(g, livery, spec, h, { facing });
  g.strokeStyle = 'rgba(0,15,40,.2)';
  g.lineWidth = 1.5;
  for (let x = 150; x < len; x += 150) {
    g.beginPath();
    g.moveTo(x, bottom + 4);
    g.lineTo(x, h);
    g.stroke();
  }
  const place = (d) => (facing > 0 ? len - d * 100 : d * 100); // metres behind the front -> place in the picture
  if (isPainted(style)) {
    pen(g, 4.5);
    for (const y of [bottom + 5, (Y1 - YS) * 100, h - 3]) {
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(len, y);
      g.stroke();
    }
    for (const a of spec.axles) {
      g.beginPath();
      g.arc(place(a), (Y1 - 0.43) * 100, 66, Math.PI, 0);
      g.stroke();
    }
    pen(g, 3);
    for (const [a, b] of facing > 0 ? spec.panesRight : spec.panesLeft) {
      g.strokeRect(Math.min(place(a), place(b)) - 3, top + 6, (b - a) * 100 + 6, bottom - top - 12);
    }
  } else {
    // Light on the shoulder, dirt above the road, shadow round the wheels
    g.fillStyle = vGrad(g, bottom, h, 'rgba(255,255,255,.16)', 'rgba(255,255,255,0)', 'rgba(20,24,30,.05)', 'rgba(40,36,30,.34)');
    g.fillRect(0, bottom, len, h - bottom);
    for (const a of spec.axles) {
      const y = (Y1 - 0.43) * 100;
      const f = g.createRadialGradient(place(a), y, 58, place(a), y, 92);
      f.addColorStop(0, 'rgba(15,14,12,.5)');
      f.addColorStop(1, 'rgba(15,14,12,0)');
      g.fillStyle = f;
      g.fillRect(place(a) - 92, y - 92, 184, 184);
    }
    // Service flaps with their shadow gaps
    g.lineWidth = 1.3;
    for (let x = 60; x < len - 60; x += 150) {
      const d = facing > 0 ? (len - x) / 100 : x / 100;
      if (spec.axles.some((a) => Math.abs(a - d - 0.2) < 1.1) || spec.doors.some((q) => facing > 0 && Math.abs(q - d) < 1.6)) continue;
      g.strokeStyle = 'rgba(0,10,25,.45)';
      g.strokeRect(x, h - 62, 92, 50);
      g.strokeStyle = 'rgba(255,255,255,.22)';
      g.strokeRect(x + 1.4, h - 60.6, 92, 50);
    }
  }
  return toTexture(c);
}

/** Front or rear face; x runs from the bus' left to its right as seen from outside mirrored by the uv. */
function faceTexture(livery, line, rear, style) {
  const c = makeCanvas(512, 546);
  const g = c.getContext('2d');
  const y = (m) => (1 - (m - Y0) / H) * 546;
  g.fillStyle = vGrad(g, 0, 546, livery.body, livery.body);
  g.fillRect(0, 0, 512, 546);
  g.fillStyle = '#111a23';
  if (!rear) {
    g.fillRect(0, y(2.98), 512, y(1.16) - y(2.98));
    fillRR(g, 60, y(0.62), 392, y(0.42) - y(0.62), 10, '#18222c');
    circle(g, 256, y(0.96), 24, '#e9eef2');
    g.fillStyle = livery.body;
    g.font = `900 21px ${FONT}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('MS', 256, y(0.96) + 1);
    fillRR(g, 40, y(1.0), 116, y(0.72) - y(1.0), 18, '#18222c');
    fillRR(g, 356, y(1.0), 116, y(0.72) - y(1.0), 18, '#18222c');
  } else {
    fillRR(g, 60, y(2.86), 392, y(1.5) - y(2.86), 16, '#111a23');
    g.fillStyle = 'rgba(0,0,0,.35)';
    for (let i = 0; i < 7; i++) g.fillRect(110, y(1.15) + i * 15, 292, 6);
  }
  fillRR(g, 190, y(0.58), 132, 30, 4, '#f7f5ee');
  g.fillStyle = '#17324d';
  g.font = `900 21px ${FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(`MS·SW ${line.num}`, 256, y(0.58) + 16, 124);
  if (isPainted(style)) {
    pen(g, 6);
    for (const q of rear ? [1.42, 0.38] : [1.14, 0.38]) {
      g.beginPath();
      g.moveTo(0, y(q));
      g.lineTo(512, y(q));
      g.stroke();
    }
    for (const x of [3, 509]) {
      g.beginPath();
      g.moveTo(x, y(rear ? 2.9 : 1.14));
      g.lineTo(x, y(0.3));
      g.stroke();
    }
  } else {
    g.fillStyle = vGrad(g, y(1.2), 546, 'rgba(255,255,255,.12)', 'rgba(255,255,255,0)', 'rgba(35,32,28,.36)');
    g.fillRect(0, y(1.2), 512, 546 - y(1.2));
    g.strokeStyle = 'rgba(0,8,20,.4)'; // gaps of bonnet and bumper
    g.lineWidth = 2;
    g.strokeRect(-4, y(0.66), 520, y(0.3) - y(0.66));
    if (rear) g.strokeRect(84, y(1.36), 344, y(0.72) - y(1.36));
  }
  return toTexture(c);
}

// ------------------------------------------------------------------ the bus

const GLASS = () => new THREE.MeshStandardMaterial({ color: '#8fb6cb', transparent: true, opacity: 0.24, roughness: 0.03, metalness: 0.15, envMapIntensity: 1.7, depthWrite: false, side: THREE.DoubleSide });
const LAMP_OFF = { head: '#dfe9f0', tail: '#8a1b12', amber: '#8a5210' };
const LAMP_ON = { head: '#fffdf0', tail: '#ff4030', amber: '#ffae2a' };

export class Bus3D {
  constructor(glowMap) {
    this.root = new THREE.Group();
    this.glowMap = glowMap;
    this.key = '';
  }

  /** (Re)builds the bus when type, paint, wheels or line were changed. */
  ensure(state, line, dest) {
    const key = [state.busType, state.livery, line.id, state.tyre, state.rim, state.visualStyle].join('_');
    if (key !== this.key) {
      this.key = key;
      this.fit = { tyre: state.tyre, rim: state.rim };
      this._build(state.busType, liveryById(state.livery), line, state.visualStyle);
    }
    if (dest !== this.dest) {
      this.dest = dest;
      this._displays(line, dest);
    }
  }

  _build(type, livery, line, style) {
    disposeGroup(this.root);
    for (const m of Object.values(this.mats || {})) {
      m.map?.dispose();
      m.dispose();
    }
    const parent = this.parent;
    this.root = new THREE.Group();
    parent?.add(this.root);
    const spec = busSpec(type);
    const electric = type === 'ebus';
    Object.assign(this, { spec, type, dest: '', passengerKey: null, wasNight: null });

    this.winter = isWinter(style);
    this.mats = {
      right: lacquer(style, { map: sideTexture(spec, livery, 1, electric, style) }),
      left: lacquer(style, { map: sideTexture(spec, livery, -1, electric, style) }),
      front: lacquer(style, { map: faceTexture(livery, line, false, style), side: THREE.DoubleSide }),
      rear: lacquer(style, { map: faceTexture(livery, line, true, style) }),
      roof: extend(lacquer(style, { vertexColors: true }), snowOn('top', 0.72, 0.95)),
      trim: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: isPainted(style) ? 0.9 : 0.5 }),
      inside: selfLit(),
      cab: selfLit(),
      glass: GLASS(),
      head: new THREE.MeshBasicMaterial({ color: LAMP_OFF.head }),
      tail: new THREE.MeshBasicMaterial({ color: LAMP_OFF.tail }),
      amberL: new THREE.MeshBasicMaterial({ color: LAMP_OFF.amber }),
      amberR: new THREE.MeshBasicMaterial({ color: LAMP_OFF.amber }),
      led: new THREE.MeshBasicMaterial({ color: '#ffffff' }),
      ledSide: new THREE.MeshBasicMaterial({ color: '#ffffff' }),
      ledRear: new THREE.MeshBasicMaterial({ color: '#ffffff' }),
      strip: new THREE.MeshBasicMaterial({ color: '#ffffff' }),
    };

    this.tilt = new THREE.Group();
    this.root.add(this.tilt);
    const jointed = Boolean(spec.joint);
    this.shell = this._section(spec, livery, 0, jointed ? spec.joint[0] : spec.len, true, !jointed, electric);
    this.tilt.add(this.shell);
    this.rear = null;
    if (jointed) {
      this.pivotZ = zOf((spec.joint[0] + spec.joint[1]) / 2);
      this.rear = new THREE.Group();
      this.rear.position.z = this.pivotZ;
      this.rearTilt = new THREE.Group();
      this.rearTilt.position.z = -this.pivotZ;
      this.rear.add(this.rearTilt);
      this.root.add(this.rear);
      this.rearTilt.add(this._section(spec, livery, spec.joint[1], spec.len, false, true, electric));
      this._bellows(spec);
    }
    this._wheels(spec);
    this._doors(spec);
    this._driverSeatStuff();
    this.passengers = new THREE.Group();
    this.passengersRear = new THREE.Group();
    this.tilt.add(this.passengers);
    this.rearTilt?.add(this.passengersRear);

    this.halos = [];
    for (const x of [-0.98, 0.98]) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowMap, color: '#fff1c4', blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.8 }));
      s.position.set(x, 0.86, -FRONT_M - 0.02);
      s.scale.setScalar(1.5);
      this.halos.push(s);
      this.tilt.add(s);
    }
    const { glass, inside, cab } = this.mats;
    this.root.traverse((o) => { if (o.isMesh && ![glass, inside, cab].includes(o.material)) o.castShadow = true; });
  }

  _section(spec, livery, from, to, isFront, isRear, electric) {
    const k = new Kit();
    const d0 = isFront ? from + END_F : from;
    const d1 = isRear ? to - END_R : to;
    const inner = '#dbe3ea';
    for (const side of [1, -1]) {
      sideWall(k, side > 0 ? 'right' : 'left', spec, side, d0, d1, side * HW, false, '#ffffff');
      sideWall(k, 'inside', spec, side, d0, d1, side * (HW - 0.06), true, inner);
      for (const [a, b] of side > 0 ? spec.panesRight : spec.panesLeft) {
        if (a < d0 || b > d1) continue;
        const [z0, z1] = side > 0 ? [zOf(b), zOf(a)] : [zOf(a), zOf(b)];
        const x = side * (HW - 0.012);
        k.quad('glass', [x, BODY.winBottom, z0], [x, BODY.winBottom, z1], [x, BODY.winTop, z1], [x, BODY.winTop, z0], '#ffffff');
      }
    }
    roof(k, d0, d1, livery.roof);
    // Rain gutter, rubber lips round the wheels, marker lamps
    for (const s of [-1, 1]) {
      k.box('trim', s * (HW + 0.004), YS - 0.012, (zOf(d0) + zOf(d1)) / 2, 0.022, 0.03, d1 - d0, mix(livery.body, '#101820', 0.5), { bottom: true });
      for (const a of spec.axles) {
        if (a < d0 || a > d1) continue;
        const lip = new THREE.TorusGeometry(0.612, 0.024, 6, 22, Math.PI).rotateY(Math.PI / 2);
        k.geom('trim', lip, '#14181c', new THREE.Matrix4().makeTranslation(s * (HW + 0.004), 0.43, zOf(a)));
        lip.dispose();
      }
      for (let d = d0 + 0.9; d < d1 - 0.3; d += 2.2) {
        const taken = spec.axles.some((a) => Math.abs(a - d) < 0.72) || (s > 0 && spec.doors.some((q) => Math.abs(q - d) < spec.doorW / 2 + 0.15));
        if (!taken) k.box('trim', s * (HW + 0.006), 0.62, zOf(d), 0.02, 0.045, 0.1, '#ff9d2e', { bottom: true });
      }
    }

    // Inside: floor, ceiling with light strips, seats, yellow poles
    const mid = (zOf(d0) + zOf(d1)) / 2;
    const len = d1 - d0;
    // The floor is narrow between the wheels, so that nothing of the body covers a rim.
    const floor = (a, b, w) => { if (b - a > 0.01) k.box('inside', 0, 0.3, (zOf(a) + zOf(b)) / 2, w, 0.07, b - a, '#5c6873', { bottom: true }); };
    let at = d0;
    for (const a of spec.axles) {
      if (a < d0 || a > d1) continue;
      floor(at, a - ARCH.half, HW * 2 - 0.12);
      floor(a - ARCH.half, a + ARCH.half, ARCH.inner * 2);
      at = a + ARCH.half;
    }
    floor(at, d1, HW * 2 - 0.12);
    k.quad('inside', [-1.2, 2.68, zOf(d0)], [1.2, 2.68, zOf(d0)], [1.2, 2.68, zOf(d1)], [-1.2, 2.68, zOf(d1)], '#eef2f5');
    for (const x of [-0.55, 0.55]) k.quad('strip', [x - 0.07, 2.67, zOf(d0) + 0.9], [x + 0.07, 2.67, zOf(d0) + 0.9], [x + 0.07, 2.67, zOf(d1) - 0.3], [x - 0.07, 2.67, zOf(d1) - 0.3], '#ffffff');
    for (const s of spec.seats) {
      if (s.d < d0 || s.d > d1) continue;
      const z = zOf(s.d);
      const up = seatLift(spec, s.d);
      for (const dx of [-0.2, 0.2]) {
        k.box('inside', s.x + dx, 0.84 + up, z, 0.37, 0.1, 0.42, '#2f6fc0', { bottom: true });
        k.box('inside', s.x + dx, 0.92 + up, z + 0.24, 0.37, 0.6, 0.08, '#3b7fd4', { bottom: true });
      }
      if (!up) k.box('inside', s.x, 0.36, z + 0.03, 0.66, 0.48, 0.34, '#8a97a3');
      k.box('inside', s.x, 1.52 + up, z + 0.24, 0.66, 0.05, 0.05, '#ffd21f', { bottom: true });
    }
    for (const d of spec.doors) {
      if (d < d0 || d > d1) continue;
      for (const s of [-1, 1]) if (d + s * 0.8 > d0 + 0.3) k.cyl('inside', 0.98, 0.36, zOf(d + s * 0.8), 0.024, 0.024, 2.32, '#ffd21f', 7, false);
      // Low step light and door frame
      for (const s of [-1, 1]) k.box('trim', HW - 0.03, Y0, zOf(d + s * (spec.doorW / 2 + 0.03)), 0.07, 2.32, 0.06, '#111a23');
      k.box('trim', HW - 0.03, 2.6, zOf(d), 0.07, 0.06, spec.doorW + 0.12, '#111a23', { bottom: true });
    }
    for (let d = d0 + 2.2; d < d1; d += 2.6) k.cyl('inside', -0.34, 0.36, zOf(d), 0.022, 0.022, 2.32, '#ffd21f', 7, false);

    // Underneath and wheel arches
    k.box('trim', 0, 0.24, mid, 1.9, 0.08, len, '#20262c', { bottom: true });
    for (const a of spec.axles) {
      if (a < d0 || a > d1) continue;
      for (const s of [-1, 1]) {
        // Wheel box as seen by the passengers: inner wall, lid and two ends. Its outer side stays open.
        const [x0, x1] = [ARCH.inner, HW - 0.07];
        k.box('inside', s * (x0 - 0.02), 0.36, zOf(a), 0.04, 0.72, ARCH.half * 2, '#7c8994');
        k.box('inside', (s * (x0 + x1)) / 2, ARCH.top, zOf(a), x1 - x0, 0.03, ARCH.half * 2, '#7c8994', { bottom: true });
        for (const e of [-1, 1]) k.box('inside', (s * (x0 + x1)) / 2, 0.36, zOf(a) + e * (ARCH.half - 0.01), x1 - x0, 0.7, 0.02, '#7c8994');
        // Round lining above the tyre. It ends at the lower edge of the body: a full ring would stick out below the bus.
        const open = Math.asin((0.43 - Y0) / 0.6);
        const tunnel = new THREE.CylinderGeometry(0.6, 0.6, 0.5, 20, 1, true, -open, Math.PI + 2 * open).rotateZ(Math.PI / 2);
        for (let i = 0; i < tunnel.attributes.normal.count * 3; i++) tunnel.attributes.normal.array[i] *= -1;
        const ix = tunnel.index.array;
        for (let i = 0; i < ix.length; i += 3) [ix[i], ix[i + 1]] = [ix[i + 1], ix[i]];
        k.geom('trim', tunnel, '#14181c', new THREE.Matrix4().makeTranslation(s * (HW - 0.25), 0.43, zOf(a)));
        k.box('trim', s * (ARCH.inner + 0.015), Y0, zOf(a), 0.03, 0.74, 1.2, '#14181c');
      }
    }

    if (isFront) this._front(k, livery);
    if (isRear) this._rearEnd(k, spec);
    if (!isFront || !isRear) {
      // Frame where the bellows are fixed
      const d = isFront ? d1 : d0;
      for (const s of [-1, 1]) k.box('trim', s * 1.17, Y0, zOf(d), 0.2, 2.6, 0.08, '#111a23');
      k.box('trim', 0, 2.66, zOf(d), 2.2, 0.32, 0.08, '#111a23', { bottom: true });
    }
    this._roofGear(k, spec, livery, d0, d1, isFront, electric);
    const group = k.build(this.mats, { cast: [], receive: ['roof'] });
    group.children.forEach((m) => { m.renderOrder = m.name === 'glass' ? 3 : 0; });
    return group;
  }

  _front(k, livery) {
    const f = frontPoint(0.3);
    const us = [-1, -0.98, -0.93, -0.8, -0.6, -0.4, -0.2, 0, 0.2, 0.4, 0.6, 0.8, 0.93, 0.98, 1];
    const ys = [0.3, 0.6, 0.9, 1.24, 1.6, 2.0, 2.3, 2.52, 2.62, 2.75, 2.86, 2.94, 2.99, 3.019];
    const isGlass = (u, y) => Math.abs(u) < 0.93 && y > 1.24 && y < 2.52;
    // u runs from left to right seen from outside, i.e. from +x to -x
    const uv = (u, y) => [(1 - u) / 2, (y - Y0) / H];
    patch(k, 'front', f, us, ys, '#ffffff', { uv, skip: isGlass });
    patch(k, 'glass', f, us, ys, '#ffffff', { uv, skip: (u, y) => !isGlass(u, y), out: -0.01 });
    const strip = (a, b, n = 6) => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);
    patch(k, 'led', f, strip(-0.76, 0.76, 10), strip(2.57, 2.84, 3), '#ffffff', { out: 0.012, uv: (u, y) => [(0.76 - u) / 1.52, (y - 2.57) / 0.27] });
    for (const s of [-1, 1]) {
      const [a, b] = s > 0 ? [0.44, 0.86] : [-0.86, -0.44];
      patch(k, 'trim', f, strip(a - 0.05, b + 0.03), strip(0.705, 0.985, 3), '#10171e', { out: 0.006 }); // housing
      patch(k, 'head', f, strip(a, b), strip(0.77, 0.93, 2), '#ffffff', { out: 0.012 });
      patch(k, s > 0 ? 'amberR' : 'amberL', f, strip(...(s > 0 ? [0.89, 0.985] : [-0.985, -0.89]), 4), strip(0.76, 0.96, 2), '#ffffff', { out: 0.016 });
      // Mirrors on long arms
      k.bar('trim', [s * 1.05, 2.8, -5.72], [s * 1.5, 2.72, -6.12], 0.06, '#1b242d');
      k.bar('trim', [s * 1.5, 2.74, -6.12], [s * 1.52, 2.45, -6.14], 0.06, '#1b242d');
      k.box('trim', s * 1.53, 2.02, -6.14, 0.24, 0.46, 0.12, '#1b242d', { bottom: true });
      k.box('roof', s * 1.53, 2.06, -6.075, 0.19, 0.38, 0.012, '#b9d3e2');
    }
    k.box('trim', 0, 0.27, -5.72, 2.4, 0.1, 0.5, mix(livery.body, '#000000', 0.55), { bottom: true });
  }

  _rearEnd(k, spec) {
    const f = frontPoint(0.25);
    const shift = zOf(spec.len) * 1;
    const place = ([x, y, z]) => [x, y, -z - FRONT_M + shift + (END_F - END_R)];
    const us = [-1, -0.98, -0.93, -0.8, -0.5, -0.2, 0.2, 0.5, 0.8, 0.93, 0.98, 1];
    const ys = [0.3, 0.8, 1.24, 1.7, 2.2, 2.6, 2.75, 2.86, 2.94, 2.99, 3.019];
    patch(k, 'rear', f, us, ys, '#ffffff', { place, flip: true });
    const strip = (a, b, n = 4) => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);
    patch(k, 'ledRear', f, strip(-0.3, 0.3), strip(2.5, 2.8, 2), '#ffffff', { place, flip: true, out: 0.012, uv: (u, y) => [(u + 0.3) / 0.6, (y - 2.5) / 0.3] });
    for (const s of [-1, 1]) {
      const [a, b] = s > 0 ? [0.8, 0.96] : [-0.96, -0.8];
      patch(k, 'trim', f, strip(a - 0.02, b + 0.02), strip(0.96, 1.75, 5), '#14191f', { place, flip: true, out: 0.007 });
      patch(k, 'tail', f, strip(a, b), strip(1.0, 1.5, 3), '#ffffff', { place, flip: true, out: 0.014 });
      patch(k, s > 0 ? 'amberR' : 'amberL', f, strip(a, b), strip(1.54, 1.7, 2), '#ffffff', { place, flip: true, out: 0.014 });
    }
  }

  _roofGear(k, spec, livery, d0, d1, isFront, electric) {
    const slab = (a, b, w, h, color) => {
      const g = roundedSlab([[0, 0], [0.12, h], [b - a - 0.12, h], [b - a, 0]], w, 0.06, 2);
      k.geom('roof', g, color, new THREE.Matrix4().makeRotationY(-Math.PI / 2).setPosition(0, Y1 - 0.03, zOf(a)));
      g.dispose();
    };
    const soft = mix(livery.roof, '#7b8894', 0.18);
    /** Air conditioning on a slab: round fans in dark rings, and slats. */
    const fans = (h, ...places) => {
      for (const d of places) {
        const y = Y1 - 0.03 + h;
        k.cyl('trim', 0, y - 0.01, zOf(d), 0.34, 0.34, 0.035, '#2b333b', 18);
        k.disc('trim', 0, y + 0.028, zOf(d), 0.29, '#4b5761', 18);
        for (let i = 0; i < 4; i++) k.at(0, y + 0.032, zOf(d), (i * Math.PI) / 4, () => k.box('trim', 0, 0, 0, 0.56, 0.008, 0.035, '#1b2228'));
        k.cyl('trim', 0, y, zOf(d), 0.07, 0.07, 0.05, '#1b2228', 10);
      }
    };
    const slats = (h, w, a, b) => {
      for (let d = a; d < b; d += 0.11) k.box('trim', 0, Y1 - 0.035 + h, zOf(d), w, 0.014, 0.04, '#67737e');
    };
    if (electric) {
      slab(3.6, 10.9, 1.86, 0.36, soft);
      fans(0.36, 4.5, 5.5);
      slats(0.36, 1.3, 6.3, 7.3);
      for (const d of [6, 7.6, 9.2]) k.box('trim', 0, Y1 + 0.328, zOf(d), 1.72, 0.008, 0.025, '#8b97a2');
      for (const s of [-1, 1]) k.box('trim', s * 0.945, Y1 + 0.02, zOf(7.25), 0.02, 0.07, 7, livery.accent, { bottom: true });
    } else if (isFront) {
      slab(3.3, 5.3, 1.6, 0.3, soft);
      slab(d1 - 3.6, d1 - 1.4, 1.6, 0.3, soft);
      fans(0.3, 3.9, 4.7);
      slats(0.3, 1.1, d1 - 3.2, d1 - 1.8);
    } else {
      slab(d0 + 1.6, d0 + 3.8, 1.6, 0.3, soft);
      fans(0.3, d0 + 2.3, d0 + 3.1);
    }
    if (isFront) k.box('roof', 0, Y1 - 0.005, zOf(2.5), 0.75, 0.05, 0.75, mix(livery.roof, '#ffffff', 0.4)); // roof hatch
  }

  _bellows(spec) {
    const k = new Kit();
    const dark = '#23292f';
    for (const s of [-1, 1]) k.box('m', s * 1.13, 0.42, 0, 0.2, 2.42, 0.085, dark, { bottom: true });
    k.box('m', 0, 2.78, 0, 2.3, 0.16, 0.085, dark, { bottom: true });
    k.box('m', 0, 0.3, 0, 2.3, 0.12, 0.085, dark, { bottom: true });
    this.folds = new THREE.InstancedMesh(k.geometry('m'), new THREE.MeshLambertMaterial({ vertexColors: true }), 13);
    this.folds.frustumCulled = false;
    this.root.add(this.folds);
    const c = new THREE.Color();
    for (let i = 0; i < 13; i++) this.folds.setColorAt(i, c.set(i % 2 ? '#ffffff' : '#6f7a84'));
  }

  _wheels(spec) {
    const { tyre, rim } = this.fit;
    const geo = wheelGeometry(tyre, BODY.wheelR);
    const map = wheelTexture(tyre, rim);
    const mat = new THREE.MeshStandardMaterial({ map, bumpMap: map, bumpScale: 1.4, roughness: 0.42, metalness: 0.12 });
    this.mats.wheel = mat;
    const r = BODY.wheelR * tyreById(tyre).size;
    this.wheels = [];
    for (const [i, a] of spec.axles.entries()) {
      const inRear = this.rear && a > spec.joint[1];
      for (const s of [-1, 1]) {
        const steer = new THREE.Group();
        steer.position.set(s * 1.08, r, zOf(a) - (inRear ? this.pivotZ : 0));
        const w = new THREE.Mesh(geo, mat);
        const turn = new THREE.Group();
        if (s < 0) turn.rotation.y = Math.PI;
        turn.add(w);
        steer.add(turn);
        (inRear ? this.rear : this.root).add(steer);
        this.wheels.push({ steer, w, s, front: i === 0 });
      }
    }
  }

  _doors(spec) {
    const w = spec.doorW / 2;
    const k = new Kit();
    const h = 2.24;
    const t = 0.055;
    k.box('trim', 0, 0, -w / 2 + t / 2, 0.05, h, t, '#141d26');
    k.box('trim', 0, 0, w / 2 - t / 2, 0.05, h, t, '#141d26');
    k.box('trim', 0, 0, 0, 0.05, 0.1, w, '#141d26', { bottom: true });
    k.box('trim', 0, h - t, 0, 0.05, t, w, '#141d26', { bottom: true });
    for (const e of [-1, 1]) k.box('trim', 0.004, 0, e * (w / 2 - 0.008), 0.068, h, 0.02, '#07090b'); // rubber where the leaves meet
    k.quad('glass', [0, 0.1, w / 2], [0, 0.1, -w / 2], [0, h, -w / 2], [0, h, w / 2], '#ffffff');
    this.leaves = [];
    for (const d of spec.doors) {
      const inRear = this.rear && d > spec.joint[1];
      for (const s of [-1, 1]) {
        const leaf = new THREE.Group();
        const trim = new THREE.Mesh(k.geometry('trim'), this.mats.trim);
        const glass = new THREE.Mesh(k.geometry('glass'), this.mats.glass);
        glass.renderOrder = 3;
        const g = new Kit();
        g.cyl('trim', -0.05, 0.75, s * (-w / 2 + 0.12), 0.018, 0.018, 0.75, '#ffd21f', 6);
        leaf.add(trim, glass, new THREE.Mesh(g.geometry('trim'), this.mats.trim));
        (inRear ? this.rearTilt : this.tilt).add(leaf);
        this.leaves.push({ leaf, z: zOf(d) + (s * w) / 2, s, w });
      }
    }
  }

  /** Dashboard, steering wheel, wipers and the driver. */
  _driverSeatStuff() {
    const k = new Kit();
    // Desk with a raised hood in front of the driver
    k.box('m', 0, 0.36, -5.52, 2.2, 0.86, 0.5, '#5a6773');
    k.box('m', 0, 1.2, -5.55, 2.3, 0.05, 0.56, '#485461', { bottom: true });
    const lean = new THREE.Matrix4().makeRotationX(-0.55);
    k.at(-0.62, 1.24, -5.2, lean, () => {
      k.box('m', 0, 0, 0, 0.8, 0.2, 0.08, '#333d47');
      for (const [x, c] of [[-0.24, '#eaf2f8'], [0.24, '#eaf2f8']]) {
        k.at(x, 0.105, 0.042, new THREE.Matrix4().makeRotationX(Math.PI / 2), () => {
          k.disc('m', 0, 0, 0, 0.086, c, 18);
          k.disc('m', 0, 0.002, 0, 0.066, '#1b2733', 18);
        });
      }
      for (const [i, c] of ['#42c06a', '#ffd21f', '#ff5a45', '#38a8f0'].entries()) k.box('m', -0.075 + i * 0.05, 0.13, 0.042, 0.034, 0.034, 0.01, c);
    });
    for (const [i, c] of ['#ff5a45', '#ffd21f', '#42c06a', '#38a8f0', '#f5f7f9'].entries()) k.box('m', -0.08 + i * 0.1, 1.25, -5.42, 0.06, 0.03, 0.06, c);
    k.bar('m', [-0.62, 0.7, -5.05], [-0.62, 1.32, -4.93], 0.07, '#20272e');
    // Seat and cab wall
    k.box('m', -0.62, 0.36, -4.22, 0.5, 0.66, 0.44, '#39444f');
    k.box('m', -0.62, 1.0, -4.22, 0.52, 0.1, 0.5, '#24508a');
    k.box('m', -0.62, 1.08, -3.96, 0.5, 0.72, 0.1, '#2f6fc0');
    k.box('m', -0.66, 0.36, -3.72, 1.02, 1.5, 0.04, '#8a97a3');
    k.box('m', -0.13, 0.36, -4.3, 0.04, 0.95, 1.2, '#8a97a3');
    this.cab = new THREE.Mesh(k.geometry('m'), this.mats.cab);
    this.tilt.add(this.cab);

    const wk = new Kit();
    wk.geom('m', new THREE.TorusGeometry(0.235, 0.021, 8, 30), '#15191d');
    wk.ball('m', 0, 0, 0, 0.062, '#0a66b7', { seg: 10, sz: 0.5 });
    for (const a of [0, 2.2, -2.2]) wk.bar('m', [0, 0, 0], [Math.sin(a) * 0.23, -Math.cos(a) * 0.23, 0], 0.03, '#2b333b');
    this.steering = new THREE.Mesh(wk.geometry('m'), this.mats.cab);
    this.steeringBase = new THREE.Group();
    this.steeringBase.position.set(-0.62, 1.36, -4.9);
    this.steeringBase.rotation.x = -0.72;
    this.steeringBase.add(this.steering);
    this.tilt.add(this.steeringBase);

    this.driver = new THREE.Mesh(seatedGeometry(dressFor(DRIVER, this.winter)), passengerMat);
    this.driver.position.set(-0.62, 1.12, -4.34);
    this.tilt.add(this.driver);

    this.wipers = [-0.62, 0.42].map((x) => {
      const w = new Kit();
      w.bar('m', [0, 0, 0], [0, 0.46, 0], 0.03, '#12171c');
      w.box('m', 0, 0.12, 0.012, 0.03, 0.78, 0.03, '#0a0d10', { bottom: true });
      const m = new THREE.Mesh(w.geometry('m'), this.mats.trim);
      m.position.set(x, 1.27, -6.02 + Math.abs(x) ** 3.4 * 0.3);
      m.rotation.order = 'XZY';
      this.tilt.add(m);
      return m;
    });
  }

  _displays(line, dest) {
    const rows = signRows(dest);
    const two = rows.length > 1;
    const set = (mat, canvas) => {
      mat.map?.dispose();
      mat.map = toTexture(canvas);
      mat.needsUpdate = true;
    };
    set(this.mats.led, ledCanvas(1024, 184, [[line.num, 40, 260, 150], [rows, 330, 660, two ? 84 : 104]]));
    set(this.mats.ledRear, ledCanvas(256, 128, [[line.num, 128, 230, 100, 'center']]));
    set(this.mats.ledSide, ledCanvas(512, 96, [[line.num, 16, 130, 74], [rows, 160, 336, two ? 44 : 52]]));
    if (!this.sideSign) {
      const g = new Kit();
      const x = HW - 0.004;
      const z = zOf(2.51);
      g.quad('m', [x, 2.3, z + 0.6], [x, 2.3, z - 0.6], [x, 2.53, z - 0.6], [x, 2.53, z + 0.6], '#ffffff');
      this.sideSignGeo = g.geometry('m');
    }
    if (this.sideSign?.parent !== this.tilt) {
      this.sideSign = new THREE.Mesh(this.sideSignGeo.clone(), this.mats.ledSide);
      this.tilt.add(this.sideSign);
    }
  }

  _seatPeople(aboard) {
    const key = aboard.map((p) => p.id).join(',');
    if (key === this.passengerKey) return;
    this.passengerKey = key;
    this.passengers.clear();
    this.passengersRear.clear();
    aboard.forEach((p, i) => {
      const seat = this.spec.seats[i];
      if (!seat) return;
      const m = new THREE.Mesh(seatedGeometry(dressFor(p, this.winter)), passengerMat);
      m.position.set(seat.x + (seat.x > 0 ? 0.08 : -0.08), 0.95 + seatLift(this.spec, seat.d), zOf(seat.d) + 0.04);
      (this.rear && seat.d > this.spec.joint[1] ? this.passengersRear : this.passengers).add(m);
    });
  }

  /** pose(rel) = point of the track `rel` metres ahead of the bus centre. */
  place(pose, lat, yawOff) {
    const { axles } = this.spec;
    const f = pose(FRONT_M - axles[0]);
    const r = pose(FRONT_M - axles[1]);
    const [fx, fz] = [f.x + f.rx * lat, f.z + f.rz * lat];
    const [rx, rz] = [r.x + r.rx * lat, r.z + r.rz * lat];
    const yaw = Math.atan2(-(fx - rx), -(fz - rz)) + yawOff;
    const [dx, dz] = [-Math.sin(yaw), -Math.cos(yaw)];
    const back = axles[1] - FRONT_M;
    this.root.position.set(rx + dx * back, 0, rz + dz * back);
    this.root.rotation.y = yaw;
    this.yaw = yaw;
    this.curve = pose(4).curve;
    if (this.rear) {
      const jx = this.root.position.x - dx * this.pivotZ;
      const jz = this.root.position.z - dz * this.pivotZ;
      const a = pose(FRONT_M - axles[2]);
      const yawR = Math.atan2(-(jx - a.x - a.rx * lat), -(jz - a.z - a.rz * lat));
      let bend = yawR - yaw;
      bend = clamp(Math.atan2(Math.sin(bend), Math.cos(bend)), -0.7, 0.7);
      this.rear.rotation.y = bend;
      this._bend(bend);
    }
  }

  _bend(bend) {
    const n = this.folds.count;
    const half = (this.spec.joint[1] - this.spec.joint[0]) / 2;
    const m = new THREE.Matrix4();
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1);
      const d = (t * 2 - 1) * half;
      const a = d < 0 ? 0 : bend;
      m.makeRotationY(bend * t).setPosition(Math.sin(a) * d, 0, this.pivotZ + Math.cos(a) * d);
      this.folds.setMatrixAt(i, m);
    }
    this.folds.instanceMatrix.needsUpdate = true;
  }

  update(state, { blink, cockpit, driverAway, night }) {
    this._seatPeople(state.aboard);
    // Doors: first a little outwards, then along the side
    const o = state.doorAnim;
    for (const { leaf, z, s, w } of this.leaves) {
      const out = Math.min(1, o * 3);
      const slide = clamp((o - 0.12) / 0.88, 0, 1);
      leaf.position.set(HW - 0.015 + out * 0.075, Y0 + 0.05, z + s * slide * (w - 0.03));
    }
    // Suspension
    const pitch = clamp(state.accelMs2 * 0.0042, -0.02, 0.016);
    const bounce = state.speedMs > 0.5 ? Math.sin(state.odoM * 1.9) * 0.006 + Math.sin(state.odoM * 0.83) * 0.006 : 0;
    for (const t of [this.tilt, this.rearTilt]) {
      if (!t) continue;
      t.rotation.x = pitch;
      t.rotation.z = -state.kneel * 0.05;
      t.position.y = bounce - state.kneel * 0.055;
    }
    const steer = clamp(-this.curve * 1.1 - state.steerInput * 0.22, -0.5, 0.5);
    for (const { steer: g, w, s, front } of this.wheels) {
      w.rotation.x = ((s > 0 ? -1 : 1) * state.odoM) / BODY.wheelR;
      if (front) g.rotation.y = steer;
    }
    this.steering.rotation.z = steer * 4.2;
    this.driver.visible = !cockpit && !driverAway;
    this.wipers.forEach((m) => {
      m.rotation.x = -0.09;
      m.rotation.z = 1.6 - (state.rain ? (Math.sin(state.wiperAngle * 1.4) * 0.5 + 0.5) * 1.55 : 0);
    });

    const m = this.mats;
    const lights = state.light || night;
    m.head.color.set(lights || state.honkFlash > 0 ? LAMP_ON.head : LAMP_OFF.head);
    m.tail.color.set(state.brake || state.speedMs === 0 ? LAMP_ON.tail : LAMP_OFF.tail);
    m.amberL.color.set(blink.left ? LAMP_ON.amber : LAMP_OFF.amber);
    m.amberR.color.set(blink.right ? LAMP_ON.amber : LAMP_OFF.amber);
    for (const h of this.halos) h.visible = lights && !cockpit;
    if (this.wasNight !== night) {
      this.wasNight = night;
      for (const [mat, k] of [[m.inside, 0.72], [m.cab, 0.3]]) {
        mat.emissive.set('#ffe2ac');
        mat.emissiveIntensity = night ? k : 0;
      }
      m.strip.color.set(night ? '#fff2cc' : '#ffffff');
      m.glass.opacity = night ? 0.14 : 0.24;
    }
  }
}
