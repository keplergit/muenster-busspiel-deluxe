/** People, ducks and cyclists in 3D. Everybody looks towards -z, feet at y = 0, about 1.7 m tall at size 1. */
import * as THREE from 'three';
import { Kit, mix, selfLit } from './geo3d.js';

export const personMat = new THREE.MeshLambertMaterial({ vertexColors: true });
/** People inside the bus are lit by the ceiling lamps in the evening. */
export const passengerMat = selfLit();
export const setCabinLight = (on) => {
  passengerMat.emissive.set(on ? '#ffe2ac' : '#000000');
  passengerMat.emissiveIntensity = on ? 0.62 : 0;
};

const cache = new Map();
const cached = (key, make) => {
  if (!cache.has(key)) cache.set(key, make());
  return cache.get(key);
};
const bake = (fn) => {
  const k = new Kit();
  fn(k);
  return k.geometry('m');
};

/** Head centre at the origin, radius around 0.2. */
function head(k, p) {
  const { hair, skin, style } = p;
  k.cyl('m', 0, -0.27, 0, 0.065, 0.065, 0.14, mix(skin, '#000000', 0.12), 8, false);
  k.ball('m', 0, 0, 0, 0.2, skin, { seg: 14 });
  for (const s of [-1, 1]) {
    k.ball('m', s * 0.072, 0.015, -0.183, 0.024, '#23303c', { seg: 6, sy: 1.35 });
    k.ball('m', s * 0.2, -0.01, 0.01, 0.036, skin, { seg: 6 });
    k.ball('m', s * 0.115, -0.066, -0.152, 0.032, mix(skin, '#f0645a', 0.42), { seg: 6 });
  }
  k.ball('m', 0, -0.025, -0.2, 0.024, mix(skin, '#c96a4a', 0.2), { seg: 6 });
  // Smile
  for (let i = -3; i <= 3; i++) k.ball('m', i * 0.017, -0.095 + i * i * 0.0028, -0.176 + Math.abs(i) * 0.002, 0.0125, '#a8443a', { seg: 5 });
  // Hair: a slightly bigger ball, pushed up and back
  if (style !== 'hat') k.ball('m', 0, 0.045, 0.035, 0.205, hair, { seg: 12, sy: 0.96 });
  else k.ball('m', 0, 0.0, 0.03, 0.203, hair, { seg: 12, sy: 0.8 });
  if (style === 'zopf') for (const s of [-1, 1]) k.ball('m', s * 0.235, -0.03, 0.05, 0.08, hair, { seg: 8 });
  if (style === 'long') k.ball('m', 0, -0.1, 0.095, 0.17, hair, { seg: 10, sy: 1.5, sz: 0.62 });
  if (style === 'bun') k.ball('m', 0, 0.23, 0.09, 0.09, hair, { seg: 8 });
  if (style === 'curly') for (let i = 0; i < 12; i++) k.ball('m', Math.sin(i * 0.55 - 3) * 0.19, 0.06 + Math.cos(i * 1.7) * 0.09, 0.06 + Math.cos(i * 0.55 - 3) * -0.13, 0.085, hair, { seg: 6 });
  if (style === 'cap' || style === 'drivercap') {
    const c = style === 'cap' ? '#e2452f' : '#0a3f73';
    k.ball('m', 0, 0.075, 0.012, 0.212, c, { seg: 12, sy: 0.74 });
    k.box('m', 0, 0.075, -0.225, 0.27, 0.022, 0.17, mix(c, '#000000', 0.35), { bottom: true });
    if (style === 'drivercap') k.ball('m', 0, 0.145, -0.185, 0.033, '#ffd200', { seg: 6 });
  }
  if (style === 'beanie') {
    k.ball('m', 0, 0.07, 0.012, 0.214, '#2456a6', { seg: 12, sy: 0.86 });
    k.cyl('m', 0, 0.045, 0.012, 0.216, 0.216, 0.06, '#ffd200', 14, false);
    k.ball('m', 0, 0.27, 0.012, 0.055, '#ffd200', { seg: 7 });
  }
  if (style === 'hat') {
    k.cyl('m', 0, 0.085, 0, 0.3, 0.29, 0.028, '#57412c', 16);
    k.cyl('m', 0, 0.1, 0, 0.19, 0.16, 0.15, '#6b5138', 14);
  }
}

const HEAD_Y = 1.51;
function torso(k, p) {
  k.ball('m', 0, 1.06, 0, 0.225, p.top, { seg: 12, sy: 1.32, sz: 0.76 });
  k.ball('m', 0, 0.82, 0, 0.19, p.legs, { seg: 10, sy: 0.62, sz: 0.78 });
  if (p.item === 'backpack') {
    k.ball('m', 0, 1.08, 0.2, 0.17, '#e2452f', { seg: 8, sy: 1.2, sz: 0.66 });
    for (const s of [-1, 1]) k.box('m', s * 0.12, 0.98, -0.14, 0.045, 0.32, 0.05, '#b8301d');
  }
}

const parts = (p) => cached(`p_${p.id}`, () => ({
  body: bake((k) => {
    torso(k, p);
    k.at(0, HEAD_Y, 0, 0, () => head(k, p));
  }),
  leg: bake((k) => {
    k.cyl('m', 0, -0.74, 0, 0.07, 0.088, 0.76, p.legs, 8);
    k.ball('m', 0, -0.75, -0.045, 0.085, '#2a2320', { seg: 8, sy: 0.6, sz: 1.6 });
  }),
  arm: bake((k) => {
    k.cyl('m', 0, -0.44, 0, 0.05, 0.065, 0.46, p.top, 7);
    k.ball('m', 0, -0.47, 0, 0.06, p.skin, { seg: 7 });
  }),
  held: bake((k) => {
    // In the right hand, origin = hand
    if (p.item === 'bag') {
      k.box('m', 0, -0.36, 0, 0.09, 0.25, 0.3, '#b9743a', { bottom: true });
      for (const z of [-0.08, 0.08]) k.bar('m', [0, -0.12, z], [0, 0.02, z * 0.4], 0.02, '#7a4a21');
    } else if (p.item === 'cane') {
      k.bar('m', [0, -0.62, -0.05], [0, 0.04, 0], 0.03, '#7a4a21');
    } else if (p.item === 'teddy') {
      k.ball('m', 0, -0.13, 0, 0.1, '#c58a4e', { seg: 8, sy: 1.15 });
      k.ball('m', 0, 0.02, -0.01, 0.085, '#c58a4e', { seg: 8 });
      for (const s of [-1, 1]) k.ball('m', s * 0.065, 0.085, 0, 0.034, '#a56d38', { seg: 6 });
    } else if (p.item === 'balloon') {
      k.bar('m', [0, 0, 0], [0.05, 1.05, 0], 0.008, '#59626c');
      k.ball('m', 0.05, 1.3, 0, 0.22, '#e8273c', { seg: 12, sy: 1.2, top: '#ff8290' });
    } else k.ball('m', 0, 0, 0, 0.001, p.skin, { seg: 4 });
  })
}));

export class Person3D {
  constructor(spec, material = personMat) {
    this.spec = spec;
    const g = parts(spec);
    const mesh = (geo, x, y) => {
      const m = new THREE.Mesh(geo, material);
      m.position.set(x, y, 0);
      m.castShadow = true;
      return m;
    };
    this.root = new THREE.Group();
    this.inner = new THREE.Group();
    this.inner.scale.setScalar(spec.size);
    this.root.add(this.inner);
    this.body = mesh(g.body, 0, 0);
    this.legs = [mesh(g.leg, -0.095, 0.79), mesh(g.leg, 0.095, 0.79)];
    this.arms = [mesh(g.arm, -0.235, 1.27), mesh(g.arm, 0.235, 1.27)];
    this.held = mesh(g.held, 0, -0.47);
    this.arms[0].add(this.held);
    this.arms[0].rotation.z = -0.13;
    this.arms[1].rotation.z = 0.13;
    this.inner.add(this.body, ...this.legs, ...this.arms);
  }

  /** phase = walking phase in radians or null when standing */
  pose({ phase = null, wave = false, time = 0, jump = 0 } = {}) {
    const swing = phase === null ? 0 : Math.sin(phase) * 0.62;
    const [l, r] = this.legs;
    l.rotation.x = swing;
    r.rotation.x = -swing;
    this.arms[0].rotation.x = this.spec.item === 'none' || phase === null ? -swing * 0.8 : -swing * 0.25;
    this.arms[1].rotation.x = swing * 0.8;
    this.arms[1].rotation.z = wave ? 2.65 + Math.sin(time * 9) * 0.28 : 0.13;
    this.held.rotation.x = -this.arms[0].rotation.x;
    this.inner.position.y = jump + (phase === null ? 0 : Math.abs(Math.cos(phase)) * 0.045 * this.spec.size);
    this.body.rotation.y = phase === null ? Math.sin(time * 0.9 + this.spec.size * 30) * 0.12 : swing * 0.16;
  }
}

/** One mesh, sitting; origin = middle of the seat cushion. */
export const seatedGeometry = (p) => cached(`s_${p.id}`, () => bake((k) => {
  const s = new THREE.Matrix4().makeScale(p.size, p.size, p.size);
  k.at(0, 0, 0, s, () => {
    k.at(0, -0.72, 0, 0, () => torso(k, p.item === 'backpack' ? { ...p, item: 'none' } : p));
    k.at(0, HEAD_Y - 0.72, 0, 0, () => head(k, p));
    for (const q of [-1, 1]) {
      k.bar('m', [q * 0.1, 0.09, 0], [q * 0.11, 0.09, -0.44], 0.15, p.legs);
      k.bar('m', [q * 0.11, 0.1, -0.42], [q * 0.11, -0.38, -0.46], 0.12, p.legs);
      k.bar('m', [q * 0.24, 0.52, 0], [q * 0.2, 0.2, -0.24], 0.1, p.top);
      k.ball('m', q * 0.18, 0.19, -0.29, 0.06, p.skin, { seg: 6 });
    }
  });
}));

const duckGeometry = (baby) => cached(`duck_${baby}`, () => bake((k) => {
  const c = baby ? '#ffd029' : '#f7f4ec';
  const top = baby ? '#ffe680' : '#ffffff';
  k.ball('m', 0, 0.26, 0.02, 0.2, c, { seg: 12, sz: 1.42, sy: 0.92, top });
  k.ball('m', 0, 0.42, 0.29, 0.09, c, { seg: 7, sy: 1.2 });
  k.cyl('m', 0, 0.33, -0.2, 0.09, 0.07, 0.2, c, 9);
  k.ball('m', 0, 0.58, -0.22, 0.125, c, { seg: 11, top });
  k.ball('m', 0, 0.555, -0.36, 0.062, '#ff8a14', { seg: 7, sy: 0.42, sz: 1.35 });
  for (const s of [-1, 1]) {
    k.ball('m', s * 0.086, 0.61, -0.3, 0.02, '#1c252e', { seg: 5 });
    k.ball('m', s * 0.185, 0.28, 0.05, 0.13, mix(c, '#8a7a50', 0.18), { seg: 8, sx: 0.3, sz: 1.35, sy: 0.75 });
    k.ball('m', s * 0.08, 0.025, -0.05, 0.065, '#ff8a14', { seg: 6, sy: 0.32, sz: 1.5 });
  }
}));

export function makeDuck(size) {
  const m = new THREE.Mesh(duckGeometry(size < 0.7), personMat);
  m.scale.setScalar(size * 1.6);
  m.castShadow = true;
  return m;
}

/** A cyclist: rear wheel at z = 0.52, front wheel at z = -0.52. */
export class Cyclist3D {
  constructor(c, person) {
    this.root = new THREE.Group();
    const geo = cached(`bike_${c.id}`, () => bake((k) => {
      const f = '#1f8a45';
      const bar = (a, b, t, col) => k.bar('m', [0, ...a], [0, ...b], t, col);
      bar([0.34, 0.52], [0.36, 0.04], 0.035, f);
      bar([0.36, 0.04], [0.86, -0.38], 0.045, f);
      bar([0.84, -0.38], [0.84, 0.22], 0.045, f);
      bar([0.36, 0.04], [0.9, 0.25], 0.04, f);
      bar([0.84, 0.22], [0.34, 0.52], 0.03, f);
      bar([0.34, -0.52], [1.04, -0.36], 0.04, '#c9d2da');
      k.box('m', 0, 1.02, -0.3, 0.52, 0.035, 0.04, '#c9d2da');
      k.box('m', 0, 0.9, 0.25, 0.16, 0.06, 0.26, '#2b2118');
      k.box('m', 0, 0.72, 0.52, 0.18, 0.025, 0.34, '#59626c');
      k.box('m', 0, 0.66, -0.55, 0.3, 0.24, 0.24, '#a8713d', { bottom: true }); // basket
      // Rider
      const lean = new THREE.Matrix4().makeRotationX(-0.3);
      k.at(0, 0.98, 0.2, lean, () => {
        k.ball('m', 0, 0.32, 0, 0.2, c.color, { seg: 10, sy: 1.5, sz: 0.76 });
        for (const s of [-1, 1]) k.bar('m', [s * 0.2, 0.5, 0], [s * 0.21, 0.2, -0.46], 0.09, c.color);
      });
      k.at(0, 1.83, -0.08, 0, () => {
        head(k, { ...person, style: 'short' });
        k.ball('m', 0, 0.085, 0.01, 0.225, c.helmet, { seg: 12, sy: 0.72 });
      });
    }));
    const wheelGeo = cached('bikewheel', () => bake((k) => {
      k.geom('m', new THREE.TorusGeometry(0.32, 0.024, 6, 20).rotateY(Math.PI / 2), '#1b2027');
      for (let i = 0; i < 4; i++) k.bar('m', [0, Math.cos(i * 0.785) * -0.31, Math.sin(i * 0.785) * -0.31], [0, Math.cos(i * 0.785) * 0.31, Math.sin(i * 0.785) * 0.31], 0.008, '#aab4bd');
    }));
    const legGeo = cached('bikeleg', () => bake((k) => {
      k.box('m', 0, -0.62, 0, 0.13, 0.64, 0.15, '#33506e');
      k.box('m', 0, -0.68, -0.05, 0.1, 0.07, 0.25, '#2a2320', { bottom: true });
    }));
    const add = (g) => {
      const m = new THREE.Mesh(g, personMat);
      m.castShadow = true;
      this.root.add(m);
      return m;
    };
    add(geo);
    this.wheels = [0.52, -0.52].map((z) => {
      const w = add(wheelGeo);
      w.position.set(0, 0.345, z);
      return w;
    });
    this.legs = [-1, 1].map((s) => {
      const l = add(legGeo);
      l.position.set(s * 0.11, 0.98, 0.18);
      return l;
    });
  }

  update(phase) {
    for (const w of this.wheels) w.rotation.x = -phase * 2.6;
    this.legs.forEach((l, i) => {
      const a = phase * 1.6 + i * Math.PI;
      const dz = 0.04 - 0.18 - Math.cos(a) * 0.17;
      const dy = 0.36 - 0.98 + Math.sin(a) * 0.17;
      l.rotation.x = Math.atan2(-dz, -dy);
      l.scale.y = Math.hypot(dz, dy) / 0.66;
    });
  }
}
