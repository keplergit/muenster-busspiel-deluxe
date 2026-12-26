/** Oncoming vehicles in 3D. Front towards -z, road at y = 0. Shapes are built once per type and colour. */
import * as THREE from 'three';
import { patch, snowOn } from './materials3d.js';
import { LOOK_3D } from './visualStyle.js';
import { Kit, mix, roundedSlab } from './geo3d.js';
import { VEHICLE_LENGTH } from './traffic.js';
import { fillRR, FONT, makeCanvas } from './draw2d.js';
import { toTexture } from './textures3d.js';

const paint = patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.38, metalness: 0.05 }), snowOn('top', 0.8, 0.97));
/** Matt like painted wood in the picture book, polished in the realistic look. */
export function setTrafficStyle(style) {
  const { roughness, metalness, env } = LOOK_3D[style].bus;
  Object.assign(paint, { roughness, metalness, envMapIntensity: env });
}
const glass = new THREE.MeshStandardMaterial({ color: '#26333f', roughness: 0.08, metalness: 0.5 });
const rubber = new THREE.MeshLambertMaterial({ vertexColors: true });
const lampFront = new THREE.MeshBasicMaterial({ color: '#fff7d8' });
const lampRear = new THREE.MeshBasicMaterial({ color: '#d8281c' });
const beaconOn = { blue: new THREE.MeshBasicMaterial({ color: '#7cc0ff' }), orange: new THREE.MeshBasicMaterial({ color: '#ffb13c' }) };
const beaconOff = { blue: new THREE.MeshStandardMaterial({ color: '#1b4f9c', roughness: 0.2 }), orange: new THREE.MeshStandardMaterial({ color: '#a85a10', roughness: 0.2 }) };
let signMat = null;
const SIGNS = {};

/** All lettering in one texture. */
function signs() {
  if (signMat) return signMat;
  const rows = [
    ['fire', 'FEUERWEHR', '#ffffff', null], ['112', '112', '#ffffff', null], ['rescue', 'RETTUNGSDIENST', '#ffffff', '#ff3b2a'],
    ['112r', '112', '#e0291c', null], ['police', 'POLIZEI', '#ffffff', '#1463b8'], ['awm', 'AWM MÜNSTER', '#ef7d17', '#ffffff'],
    ['fruit', 'OBST & GEMÜSE', '#17324d', null], ['bus', 'STADTWERKE MÜNSTER', '#ffffff', null],
    ['winter', 'WINTERDIENST', '#ffffff', null]
  ];
  const H = rows.length * 128;
  const c = makeCanvas(1024, H);
  const g = c.getContext('2d');
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  rows.forEach(([key, text, fg, bg], i) => {
    if (bg) fillRR(g, 0, i * 128 + 4, 1024, 120, 0, bg);
    g.fillStyle = fg;
    g.font = `900 100px ${FONT}`;
    g.fillText(text, 512, i * 128 + 70, 1000);
    SIGNS[key] = [0.002, 1 - ((i + 1) * 128 - 6) / H, 0.998, 1 - (i * 128 + 6) / H];
  });
  signMat = new THREE.MeshLambertMaterial({ map: toTexture(c), alphaTest: 0.4, vertexColors: true });
  return signMat;
}

const M = new THREE.Matrix4();
/** Side profile [(metres forward, height)...] pushed out to the vehicle's width. */
const profile = (k, bucket, pts, width, color, bevel = 0.09, x = 0) => {
  const g = roundedSlab(pts, width, bevel);
  k.geom(bucket, g, color, M.makeRotationY(Math.PI / 2).setPosition(x, 0, 0));
  g.dispose();
};
const both = (fn) => [-1, 1].forEach(fn);
/** Lettering on both sides, readable from either side. */
const sideSign = (k, key, z, y, len, h, x) => both((s) => {
  const [a, b] = s > 0 ? [z + len / 2, z - len / 2] : [z - len / 2, z + len / 2];
  k.quad('sign', [s * x, y, a], [s * x, y, b], [s * x, y + h, b], [s * x, y + h, a], '#ffffff', SIGNS[key]);
});
const sideBox = (k, name, x, y, z, h, len, color) => both((s) => k.box(name, s * x, y, z, 0.03, h, len, color));

function lights(k, front, rear, x, y, rearY = y) {
  both((s) => {
    k.box('front', s * x, y, -front, 0.3, 0.17, 0.05, '#ffffff', { bottom: true });
    k.box('rear', s * x, rearY, rear, 0.17, 0.28, 0.05, '#ffffff', { bottom: true });
  });
  k.box('paint', 0, 0.42, -front - 0.005, 0.52, 0.13, 0.03, '#f7f5ee');
  k.box('paint', 0, 0.52, rear + 0.005, 0.52, 0.13, 0.03, '#f7f5ee');
}

/** Each builder fills the kit and returns wheels ([z of the axles], radius, half track) and beacons. */
const BUILD = {
  car(k, c) {
    profile(k, 'paint', [[-2.16, 0.3], [-2.2, 0.78], [-1.95, 0.95], [0.95, 0.95], [2.05, 0.8], [2.2, 0.58], [2.16, 0.3]], 1.8, c, 0.14);
    profile(k, 'glass', [[-1.72, 0.9], [-1.25, 1.42], [0.2, 1.44], [1.02, 0.9]], 1.56, '#ffffff', 0.1);
    profile(k, 'paint', [[-1.32, 1.4], [-1.18, 1.5], [0.12, 1.51], [0.24, 1.41]], 1.5, c, 0.05);
    both((s) => {
      k.bar('paint', [s * 0.75, 0.92, -0.98], [s * 0.7, 1.45, -0.2], 0.06, c);
      k.box('paint', s * 0.77, 0.93, 0.35, 0.05, 0.5, 0.09, c);
      k.box('paint', s * 1.0, 0.93, -0.85, 0.2, 0.13, 0.1, c, { bottom: true });
      k.box('paint', s * 0.905, 0.74, 0.15, 0.03, 0.035, 0.2, '#e8edf1');
    });
    lights(k, 2.19, 2.2, 0.62, 0.62);
    return { axles: [-1.34, 1.34], r: 0.34, x: 0.8 };
  },
  truck(k, c) {
    k.box('paint', 0, 1.0, 1.15, 2.46, 2.65, 5.85, '#f4f7f9', { bottom: true });
    sideBox(k, 'paint', 1.235, 1.42, 1.15, 0.3, 5.8, '#e2452f');
    sideSign(k, 'fruit', 1.15, 1.95, 4.6, 0.62, 1.245);
    for (const [i, col] of ['#e2452f', '#ffb01f', '#42c06a', '#8b46d1'].entries()) both((s) => k.ball('paint', s * 1.22, 2.98, -0.6 + i * 1.15, 0.33, col, { seg: 12, sx: 0.12 }));
    profile(k, 'paint', [[2.05, 0.55], [2.05, 2.95], [3.4, 2.95], [3.92, 2.0], [4.06, 1.6], [4.06, 0.55]], 2.36, c, 0.12);
    profile(k, 'glass', [[2.75, 1.75], [2.75, 2.7], [3.42, 2.7], [3.93, 1.75]], 2.4, '#ffffff', 0.05);
    k.box('glass', 0, 1.78, -3.93, 2.0, 0.6, 0.12, '#ffffff');
    k.box('paint', 0, 0.55, 0, 1.6, 0.45, 7.8, '#2b333b');
    lights(k, 4.09, 4.09, 0.9, 0.78, 0.85);
    return { axles: [-2.9, 2.0, 3.1], r: 0.49, x: 1.05 };
  },
  bus(k) {
    const c = '#0c69bd';
    profile(k, 'paint', [[-6, 0.32], [-6, 2.98], [5.6, 2.98], [5.94, 2.6], [6, 1.2], [6, 0.32]], 2.5, c, 0.13);
    profile(k, 'glass', [[-5.6, 1.32], [-5.6, 2.52], [5.3, 2.52], [5.3, 1.32]], 2.53, '#ffffff', 0.03);
    k.box('glass', 0, 1.2, -5.93, 2.2, 1.35, 0.12, '#ffffff');
    k.box('paint', 0, 2.98, 0.8, 2.0, 0.26, 7, '#e9eef2');
    sideBox(k, 'paint', 1.245, 0.96, 0, 0.17, 11.8, '#ffffff');
    sideBox(k, 'paint', 1.247, 0.76, 0, 0.13, 11.8, '#35b34a');
    sideSign(k, 'bus', 1.5, 2.6, 4.6, 0.3, 1.262);
    k.box('front', 0, 2.63, -5.93, 1.5, 0.24, 0.06, '#ffb52e');
    lights(k, 6.0, 6.0, 0.95, 0.78, 1.0);
    return { axles: [-3.25, 2.6], r: 0.49, x: 1.08 };
  },
  garbage(k) {
    const c = '#f0801c';
    profile(k, 'paint', [[-4.1, 0.75], [-4.15, 1.9], [-3.4, 3.3], [1.55, 3.3], [1.55, 0.75]], 2.46, c, 0.12);
    for (let z = -1.3; z < 3; z += 0.75) sideBox(k, 'paint', 1.235, 0.85, z, 0.9, 0.09, mix(c, '#7a3200', 0.4));
    sideSign(k, 'awm', 0.9, 1.95, 4.3, 0.62, 1.25);
    k.box('paint', 0, 0.7, 4.15, 2.2, 0.85, 0.35, '#4d565e', { bottom: true });
    for (const s of [-0.55, 0.55]) {
      k.box('paint', s, 0.75, 4.5, 0.62, 1.05, 0.55, s < 0 ? '#2f4f8a' : '#3b3f45', { bottom: true });
      k.box('paint', s, 1.8, 4.5, 0.68, 0.08, 0.62, s < 0 ? '#e6c51f' : '#22262b', { bottom: true });
    }
    profile(k, 'paint', [[1.75, 0.55], [1.75, 2.85], [3.35, 2.85], [3.95, 1.95], [4.18, 1.6], [4.18, 0.55]], 2.36, c, 0.12);
    profile(k, 'glass', [[2.6, 1.7], [2.6, 2.62], [3.35, 2.62], [3.93, 1.7]], 2.4, '#ffffff', 0.05);
    k.box('glass', 0, 1.7, -4.0, 2.0, 0.6, 0.14, '#ffffff');
    k.box('paint', 0, 0.55, 0, 1.6, 0.4, 7.9, '#2b333b');
    lights(k, 4.2, 4.2, 0.9, 0.78, 1.75);
    return { axles: [-2.9, 1.6, 2.7], r: 0.49, x: 1.05, beacons: [[-0.6, 2.9, -2.6, 0], [0.6, 2.9, -2.6, 1], [0, 3.35, 3.2, 1]], rgb: 'orange' };
  },
  plough(k) {
    const c = '#f58a1c';
    // Hopper full of grit, spreader at the back
    profile(k, 'paint', [[-3.55, 1.15], [-3.95, 2.35], [0.95, 2.35], [0.75, 1.15]], 2.4, c, 0.08);
    for (const z of [-0.3, 0.75, 1.8, 2.85]) sideBox(k, 'paint', 1.2, 1.22, z, 1.05, 0.1, mix(c, '#7a3200', 0.35));
    sideSign(k, 'winter', 1.28, 1.52, 3.7, 0.56, 1.225);
    k.ball('paint', 0, 2.3, 0.6, 1.0, '#b99b74', { seg: 14, sy: 0.4, sz: 1.7 });
    k.box('paint', 0, 0.62, 3.95, 0.7, 0.75, 0.6, '#59626c', { bottom: true });
    k.cyl('paint', 0, 0.5, 4.05, 0.5, 0.5, 0.07, '#c9d2da', 14);
    both((s) => k.box('paint', s * 0.95, 1.0, 3.98, 0.24, 0.24, 0.04, '#ffffff', { bottom: true }));
    // Cab
    profile(k, 'paint', [[1.2, 0.55], [1.2, 2.85], [2.75, 2.85], [3.35, 1.95], [3.6, 1.6], [3.6, 0.55]], 2.32, c, 0.12);
    profile(k, 'glass', [[1.95, 1.7], [1.95, 2.62], [2.75, 2.62], [3.34, 1.7]], 2.36, '#ffffff', 0.05);
    k.box('glass', 0, 1.7, -3.41, 1.95, 0.6, 0.14, '#ffffff');
    k.box('paint', 0, 0.55, 0.2, 1.5, 0.45, 7.2, '#2b333b');
    lights(k, 3.62, 3.98, 0.86, 0.95, 0.9);
    // Blade in red and white, slightly curled, with the snow it pushes away
    k.box('paint', 0, 0.45, -3.85, 0.9, 0.3, 0.8, '#3b444c', { bottom: true });
    const curl = [[0.05, -4.6], [0.34, -4.38], [0.78, -4.36], [1.12, -4.56]];
    for (let i = 0; i < 12; i++) {
      const [x0, x1] = [-1.62 + i * 0.27, -1.35 + i * 0.27];
      const col = i % 2 ? '#ffffff' : '#e2321f';
      for (let j = 0; j < 3; j++) {
        const [[ya, za], [yb, zb]] = [curl[j], curl[j + 1]];
        k.quad('paint', [x1, ya, za], [x0, ya, za], [x0, yb, zb], [x1, yb, zb], col);
        k.quad('paint', [x0, ya, za + 0.04], [x1, ya, za + 0.04], [x1, yb, zb + 0.04], [x0, yb, zb + 0.04], '#59626c');
      }
    }
    for (let i = 0; i < 11; i++) k.ball('paint', -1.55 + i * 0.31, 0.14 + (i % 3) * 0.05, -4.72 - (i % 2) * 0.12, 0.27 + (i % 4) * 0.04, '#f4f8fd', { seg: 8, rough: 0.12, seed: i });
    both((s) => k.bar('paint', [s * 1.58, 1.1, -4.5], [s * 1.58, 1.75, -4.5], 0.035, '#ff8a1e'));
    return { axles: [-2.35, 1.9, 3.0], r: 0.49, x: 1.05, beacons: [[-0.65, 2.88, -2.1, 0], [0.65, 2.88, -2.1, 1], [0, 2.4, 3.5, 1]], rgb: 'orange' };
  },
  fire(k) {
    const c = '#e1281d';
    profile(k, 'paint', [[-4.15, 0.55], [-4.15, 3.05], [3.55, 3.05], [4.02, 2.2], [4.17, 1.5], [4.17, 0.55]], 2.44, c, 0.12);
    profile(k, 'glass', [[0.95, 1.85], [0.95, 2.78], [3.5, 2.78], [3.98, 1.85]], 2.47, '#ffffff', 0.04);
    both((s) => k.box('paint', s * 1.23, 1.8, -2.15, 0.04, 1.05, 0.24, c));
    k.box('glass', 0, 1.85, -4.02, 2.05, 0.75, 0.14, '#ffffff');
    for (const z of [3.2, 1.7, 0.2]) {
      sideBox(k, 'paint', 1.225, 1.45, z, 1.35, 1.36, '#c9d2da');
      for (let y = 1.6; y < 2.75; y += 0.17) sideBox(k, 'paint', 1.24, y, z, 0.03, 1.3, '#8f9ca8');
    }
    sideBox(k, 'paint', 1.228, 1.02, 0, 0.26, 8.1, '#ffffff');
    sideBox(k, 'paint', 1.23, 0.86, 0, 0.12, 8.1, '#ffe14d');
    sideSign(k, 'fire', -2.35, 1.38, 2.7, 0.34, 1.252);
    k.quad('sign', [1.05, 1.42, -4.2], [-1.05, 1.42, -4.2], [-1.05, 1.68, -4.16], [1.05, 1.68, -4.16], '#ffffff', SIGNS.fire);
    // Ladder
    both((s) => k.box('paint', s * 0.34, 3.32, 1.1, 0.09, 0.14, 5.9, '#dfe6ec', { bottom: true }));
    for (let z = -1.7; z < 4; z += 0.45) k.box('paint', 0, 3.36, z, 0.66, 0.06, 0.07, '#dfe6ec', { bottom: true });
    for (const z of [-1.4, 3.4]) k.box('paint', 0, 3.02, z, 1.2, 0.32, 0.16, '#59626c');
    lights(k, 4.19, 4.19, 0.9, 0.72, 1.2);
    return { axles: [-2.7, 2.4], r: 0.51, x: 1.04, beacons: [[-0.85, 3.08, -3.1, 0], [0.85, 3.08, -3.1, 1], [-0.9, 3.08, 3.85, 1], [0.9, 3.08, 3.85, 0]], rgb: 'blue' };
  },
  ambulance(k) {
    const w = '#f6f8fa';
    k.box('paint', 0, 0.55, 1.2, 2.24, 2.35, 4.15, w, { bottom: true });
    profile(k, 'paint', [[0.7, 0.45], [0.7, 2.62], [1.5, 2.62], [2.42, 1.7], [3.1, 1.42], [3.3, 1.1], [3.3, 0.45]], 2.0, w, 0.12);
    profile(k, 'glass', [[1.02, 1.62], [1.02, 2.42], [1.52, 2.42], [2.3, 1.62]], 2.04, '#ffffff', 0.04);
    k.quad('glass', [0.88, 1.68, -2.52], [-0.88, 1.68, -2.52], [-0.8, 2.5, -1.7], [0.8, 2.5, -1.7], '#ffffff');
    sideBox(k, 'paint', 1.125, 1.0, 1.2, 0.36, 4.12, '#ff3b2a');
    sideBox(k, 'paint', 1.005, 1.0, -2.05, 0.36, 2.3, '#ff3b2a');
    sideBox(k, 'paint', 1.128, 0.86, 1.2, 0.12, 4.12, '#e3ff4d');
    sideSign(k, 'rescue', 1.2, 1.02, 3.5, 0.32, 1.145);
    sideSign(k, '112r', 0.35, 1.62, 2.6, 0.62, 1.126);
    both((s) => {
      k.box('paint', s * 1.13, 1.62, 2.5, 0.03, 0.8, 0.24, '#e0291c');
      k.box('paint', s * 1.13, 1.9, 2.5, 0.03, 0.24, 0.8, '#e0291c');
    });
    k.box('paint', 0, 2.62, -1.0, 1.7, 0.2, 0.5, w);
    lights(k, 3.3, 3.29, 0.75, 0.85, 1.0);
    return { axles: [-2.1, 2.05], r: 0.4, x: 0.92, beacons: [[-0.7, 2.82, -1.0, 0], [0.7, 2.82, -1.0, 1], [-0.95, 2.9, 3.0, 1], [0.95, 2.9, 3.0, 0]], rgb: 'blue' };
  },
  police(k) {
    const w = '#dfe5ea';
    profile(k, 'paint', [[-2.56, 0.4], [-2.6, 1.9], [-2.4, 1.98], [1.15, 1.98], [1.92, 1.28], [2.5, 1.1], [2.6, 0.85], [2.58, 0.4]], 1.92, w, 0.13);
    profile(k, 'glass', [[-2.35, 1.25], [-2.35, 1.82], [1.1, 1.82], [1.7, 1.25]], 1.95, '#ffffff', 0.03);
    for (const z of [1.25, 0.05, -0.75]) both((s) => k.box('paint', s * 0.975, 1.22, z, 0.03, 0.64, 0.13, w));
    k.quad('glass', [0.82, 1.34, -1.93], [-0.82, 1.34, -1.93], [-0.76, 1.9, -1.3], [0.76, 1.9, -1.3], '#ffffff');
    sideBox(k, 'paint', 0.968, 0.68, 0, 0.44, 4.85, '#1463b8');
    sideBox(k, 'paint', 0.971, 1.12, 0, 0.08, 4.85, '#e3ff4d');
    sideSign(k, 'police', 0.5, 0.72, 2.5, 0.35, 0.986);
    k.quad('sign', [0.6, 1.03, -2.56], [-0.6, 1.03, -2.56], [-0.6, 1.2, -2.18], [0.6, 1.2, -2.18], '#ffffff', SIGNS.police);
    k.box('paint', 0, 1.97, -0.4, 1.4, 0.08, 0.34, '#22303c');
    lights(k, 2.59, 2.6, 0.72, 0.72, 1.0);
    return { axles: [-1.62, 1.6], r: 0.36, x: 0.84, beacons: [[-0.5, 2.05, -0.4, 0], [0.5, 2.05, -0.4, 1]], rgb: 'blue' };
  }
};

const models = new Map();
function model(type, color) {
  const key = type === 'car' || type === 'truck' ? `${type}_${color}` : type;
  if (models.has(key)) return models.get(key);
  signs();
  const k = new Kit();
  const info = BUILD[type](k, color);
  const wheel = new Kit();
  wheel.at(0, 0, 0, new THREE.Matrix4().makeRotationZ(Math.PI / 2), () => {
    both((s) => {
      const y = s * info.x - 0.13;
      wheel.cyl('m', 0, y, 0, info.r, info.r, 0.26, '#1d2024', 18);
      wheel.cyl('m', 0, y - 0.012, 0, info.r * 0.62, info.r * 0.62, 0.284, '#c3ccd4', 14);
      for (let i = 0; i < 5; i++) wheel.box('m', Math.cos(i * 1.257) * info.r * 0.36, y - 0.02, Math.sin(i * 1.257) * info.r * 0.36, 0.09, 0.3, 0.09, '#4d5964', { bottom: true });
    });
  });
  const m = { info, parts: ['paint', 'glass', 'sign', 'front', 'rear'].map((n) => [n, k.geometry(n)]).filter(([, g]) => g), wheel: wheel.geometry('m') };
  models.set(key, m);
  return m;
}

const beaconGeo = new THREE.CylinderGeometry(0.15, 0.17, 0.2, 10).translate(0, 0.1, 0);
const MATS = { paint, glass, front: lampFront, rear: lampRear };

export class Vehicle3D {
  constructor(v, glowMap) {
    const { info, parts, wheel } = model(v.type, v.color);
    this.info = info;
    this.type = v.type;
    this.root = new THREE.Group();
    for (const [name, geo] of parts) {
      const m = new THREE.Mesh(geo, name === 'sign' ? signs() : MATS[name]);
      m.castShadow = name === 'paint';
      this.root.add(m);
    }
    this.wheels = info.axles.map((z) => {
      const w = new THREE.Mesh(wheel, rubber);
      w.position.set(0, info.r, z);
      this.root.add(w);
      return w;
    });
    this.beacons = (info.beacons || []).map(([x, y, z, k]) => {
      const b = new THREE.Mesh(beaconGeo, beaconOff[info.rgb]);
      b.position.set(x, y, z);
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowMap, color: info.rgb === 'blue' ? '#3f9bff' : '#ff9a20', blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
      halo.scale.setScalar(2.6);
      halo.position.y = 0.12;
      b.add(halo);
      this.root.add(b);
      return { b, halo, k };
    });
    // Head lights shine on the road in the evening
    this.pool = new THREE.Mesh(new THREE.PlaneGeometry(5.5, 13).rotateX(-Math.PI / 2), poolMaterial(glowMap));
    this.pool.position.set(0, 0.05, -VEHICLE_LENGTH[v.type] / 2 - 5.6);
    this.root.add(this.pool);
  }

  update(v, time, night) {
    for (const w of this.wheels) w.rotation.x = -v.odo / this.info.r;
    const flash = Math.floor(time * 5.5) % 2;
    for (const { b, halo, k } of this.beacons) {
      b.material = (flash === k ? beaconOn : beaconOff)[this.info.rgb];
      halo.visible = flash === k;
    }
    this.pool.visible = night;
  }

  dispose() {
    this.root.removeFromParent();
    for (const { halo } of this.beacons) halo.material.dispose();
    this.pool.geometry.dispose();
  }
}

let pool = null;
export function poolMaterial(map) {
  pool ??= new THREE.MeshBasicMaterial({ map, color: '#ffe3a0', transparent: true, opacity: 0.42, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  return pool;
}
