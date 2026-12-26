import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { BODY } from '../src/busSpec.js';
import { ROUTES } from '../src/routes.js';
import { PEOPLE } from '../src/people.js';
import { STYLES } from '../src/visualStyle.js';

// Just enough of a browser to paint the textures of the bus into nothing.
const nothing = () => new Proxy(function stub() {}, {
  get: (_, key) => (key === Symbol.toPrimitive ? () => 0 : key === 'width' ? 10 : nothing()),
  set: () => true,
  apply: () => nothing()
});
globalThis.document = { createElement: () => ({ width: 1, height: 1, style: {}, getContext: () => nothing() }) };
globalThis.Path2D ??= class { constructor() { return nothing(); } };
const { ARCH, Bus3D } = await import('../src/bus3d.js');

const stateFor = (busType, visualStyle, more = {}) => ({
  busType, livery: 'ms', tyre: 'road', rim: 'steel', visualStyle, aboard: PEOPLE.slice(0, 14), doorAnim: 0, kneel: 0,
  accelMs2: 0, speedMs: 0, odoM: 0, steerInput: 0, rain: false, wiperAngle: 0, night: false, time: 0,
  gas: false, brake: false, turnaround: { phase: 'none' }, blinkLeft: false, blinkRight: false, ...more
});
function build(type, style) {
  const bus = new Bus3D(null);
  bus.ensure(stateFor(type, style), ROUTES[0], 'Hauptbahnhof');
  return bus;
}
const wheelParts = (bus) => {
  const own = new Set();
  for (const w of bus.wheels) w.steer.traverse((o) => own.add(o));
  return own;
};
/** Every mesh that belongs to the body, with its corner points in the coordinates of the bus. */
function* bodyTriangles(bus) {
  const own = wheelParts(bus);
  bus.root.updateMatrixWorld(true);
  const meshes = [];
  bus.root.traverse((o) => { if (o.isMesh && !own.has(o)) meshes.push(o); });
  for (const mesh of meshes) {
    const pos = mesh.geometry.attributes.position;
    const ix = mesh.geometry.index;
    const n = ix ? ix.count : pos.count;
    for (let i = 0; i < n; i += 3) {
      yield [mesh, [0, 1, 2].map((q) => new THREE.Vector3().fromBufferAttribute(pos, ix ? ix.getX(i + q) : i + q).applyMatrix4(mesh.matrixWorld))];
    }
  }
}

for (const type of ['ebus', 'gelenk', 'solo']) {
  for (const style of STYLES) {
    test(`${type}, ${style}: nothing of the body stands in front of a rim, also when kneeling`, () => {
      const bus = build(type, style);
      const rims = bus.wheels.map(({ steer }) => {
        bus.root.updateMatrixWorld(true);
        return steer.getWorldPosition(new THREE.Vector3());
      });
      assert.equal(rims.length, type === 'gelenk' ? 6 : 4);
      const reach = BODY.wheelR * 0.62; // the coloured part of the wheel
      for (const kneel of [0, 1]) {
        for (const t of [bus.tilt, bus.rearTilt]) {
          if (!t) continue;
          t.rotation.z = -kneel * 0.05;
          t.position.y = -kneel * 0.055;
        }
        const hits = new Set();
        const ray = new THREE.Raycaster();
        const own = wheelParts(bus);
        bus.root.updateMatrixWorld(true);
        const meshes = [];
        bus.root.traverse((o) => { if (o.isMesh && !own.has(o) && o.visible) meshes.push(o); });
        for (const m of meshes) for (const mat of [m.material].flat()) mat.side = THREE.DoubleSide;
        for (const c of rims) {
          const side = Math.sign(c.x);
          for (let i = 0; i < 24; i++) {
            const a = (i / 24) * Math.PI * 2;
            for (const r of [0, reach * 0.5, reach]) {
              // From one metre beside the bus straight at the rim
              const from = new THREE.Vector3(side * 2.3, c.y + Math.sin(a) * r, c.z + Math.cos(a) * r);
              ray.set(from, new THREE.Vector3(-side, 0, 0));
              ray.far = 2.3 - Math.abs(c.x) - 0.02;
              for (const h of ray.intersectObjects(meshes, false)) hits.add(`${h.object.name || h.object.material.type} x=${h.point.x.toFixed(2)} y=${h.point.y.toFixed(2)} z=${(h.point.z - c.z).toFixed(2)}`);
            }
          }
        }
        assert.deepEqual([...hits].slice(0, 5), [], `kneel ${kneel}`);
      }
    });
  }
}

test('floor and seats leave the wheel arches free', () => {
  for (const type of ['ebus', 'gelenk']) {
    const bus = build(type, 'realistic');
    const zs = bus.wheels.map(({ steer }) => steer.getWorldPosition(new THREE.Vector3()));
    for (const [mesh, tri] of bodyTriangles(bus)) {
      if (mesh.material !== bus.mats.inside) continue;
      // x > 1.2 is the inner side of the wall itself; the test above looks at its opening.
      const mid = tri[0].clone().add(tri[1]).add(tri[2]).divideScalar(3);
      for (const c of zs) {
        const inArch = Math.abs(mid.z - c.z) < ARCH.half - 0.05 && Math.sign(mid.x) === Math.sign(c.x)
          && Math.abs(mid.x) > ARCH.inner + 0.03 && Math.abs(mid.x) < 1.2 && mid.y < ARCH.top - 0.03 && mid.y > 0.1;
        assert.ok(!inArch, `${type}: something at x ${mid.x.toFixed(2)}, y ${mid.y.toFixed(2)}`);
      }
    }
  }
});

test('nothing of the wheel arches sticks out below the bus', () => {
  for (const type of ['ebus', 'gelenk', 'solo']) {
    const bus = build(type, 'storybook');
    const zs = bus.wheels.map(({ steer }) => steer.getWorldPosition(new THREE.Vector3()).z);
    const low = new Set();
    for (const [mesh, tri] of bodyTriangles(bus)) {
      for (const p of tri) {
        if (Math.abs(p.x) > 0.96 && p.y < BODY.skirt - 0.02 && zs.some((z) => Math.abs(p.z - z) < 0.75)) low.add(`${mesh.material.type} ${p.x.toFixed(2)}/${p.y.toFixed(2)}/${p.z.toFixed(2)}`);
      }
    }
    assert.deepEqual([...low].slice(0, 5), [], type);
  }
});

test('nobody leans out through the side wall', () => {
  for (const type of ['ebus', 'gelenk']) {
    const bus = build(type, 'storybook');
    bus._seatPeople(PEOPLE.concat(PEOPLE).slice(0, 40));
    bus.root.updateMatrixWorld(true);
    let people = 0;
    bus.root.traverse((o) => {
      if (!o.isMesh || Math.abs(o.position.x) < 0.8 || Math.abs(o.position.x) > 1.1 || o.position.y < 0.9) return;
      people++;
      const box = new THREE.Box3().setFromObject(o, true);
      assert.ok(box.max.x < 1.26 && box.min.x > -1.26, `reaches from ${box.min.x.toFixed(2)} to ${box.max.x.toFixed(2)}`);
    });
    assert.ok(people > 5, `${people} passengers looked at`);
  }
});

test('the old bus files are no longer asked for', () => {
  for (const f of ['bus3d.js', 'renderer3d.js', 'main.js']) {
    assert.doesNotMatch(fs.readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8'), /\.glb|customModel|_loadCustom|GLTFLoader/, f);
  }
  assert.equal(fs.existsSync(new URL('../public/models', import.meta.url)), false);
});
