import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { HOUSES, LANDMARKS } from '../src/buildings3d.js';
import { Kit } from '../src/geo3d.js';
import { Cyclist3D, pedalAt } from '../src/people3d.js';
import { PEOPLE } from '../src/people.js';

const random = (seed) => () => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
};

const { park, ...landmarks } = LANDMARKS; // the park has trees, but no house
for (const [name, def] of Object.entries({ ...HOUSES, ...landmarks })) {
  test(`${name}: closed on all sides, nobody can look inside`, () => {
    const k = new Kit();
    def.build(k, random(7), { tree: () => {} });
    const both = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    const meshes = [...k.buckets.keys()].map((bucket) => new THREE.Mesh(k.geometry(bucket), both));
    const box = new THREE.Box3();
    for (const m of meshes) box.union(new THREE.Box3().setFromObject(m));
    const rnd = random(11);
    const ray = new THREE.Raycaster();
    const seen = [];
    let hits = 0;
    for (let i = 0; i < 1500; i++) {
      // From somewhere around the house, at eye level up to a tall bird, to somewhere inside of it
      const a = rnd() * Math.PI * 2;
      const from = new THREE.Vector3(Math.sin(a) * 60, 1 + rnd() ** 2 * 45, Math.cos(a) * 60 - def.d / 2);
      const to = new THREE.Vector3((rnd() - 0.5) * def.w, rnd() * box.max.y, -rnd() * def.d);
      ray.set(from, to.sub(from).normalize());
      const hit = ray.intersectObjects(meshes, false)[0];
      if (!hit) continue;
      hits++;
      if (hit.face.normal.dot(ray.ray.direction) > 1e-4) seen.push(`${hit.point.x.toFixed(1)}/${hit.point.y.toFixed(1)}/${hit.point.z.toFixed(1)}`);
    }
    assert.ok(hits > 300, `${hits} hits`);
    // Two looks may slip through a hairline crack between two parts; a real hole catches dozens of them.
    assert.ok(seen.length <= 2, `${seen.length} of ${hits} looks end at the inside of a wall or roof: ${seen.slice(0, 5).join('  ')}`);
  });
}

test('cyclists pedal forwards, with both feet on the pedals', () => {
  const bike = new Cyclist3D({ id: 1, color: '#f97316', helmet: '#facc15' }, PEOPLE[3]);
  const centre = bike.crank.position;
  const forwards = (o) => { // where does the top of it go? -z is forwards
    bike.update(4);
    const top = new THREE.Vector3(0, 1, 0).applyQuaternion(o.quaternion.clone().invert());
    bike.update(4.05);
    return -top.applyQuaternion(o.quaternion).z;
  };
  for (const o of [...bike.wheels, bike.crank]) assert.ok(forwards(o) > 0.001);

  for (const side of [-1, 1]) {
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const [y0, z0] = pedalAt(a, side);
      const [y1, z1] = pedalAt(a + 0.01, side);
      // Turning forwards: a pedal in front goes down, one at the top goes to the front
      if (z0 - centre.z < -0.05) assert.ok(y1 < y0);
      if (z0 - centre.z > 0.05) assert.ok(y1 > y0);
      if (y0 - centre.y > 0.05) assert.ok(z1 < z0);
    }
  }
  const shin = bike.legs[0].upper.position.y; // hip height, to be sure the legs hang from it
  assert.ok(shin > 0.8);
  for (let phase = 0; phase < 9; phase += 0.4) {
    bike.update(phase);
    bike.root.updateMatrixWorld(true);
    bike.legs.forEach(({ upper, lower }, i) => {
      const side = i ? 1 : -1;
      const pedal = new THREE.Vector3(side * 0.09, ...pedalAt(-bike.crank.rotation.x, side));
      const foot = new THREE.Box3().setFromObject(lower, true);
      assert.ok(foot.distanceToPoint(pedal) < 0.05, `phase ${phase.toFixed(1)}: foot ${foot.distanceToPoint(pedal).toFixed(2)} m away`);
      // The knee bends like a knee: it is in front of the line from the hip to the foot
      assert.ok(lower.rotation.x < 0 && lower.getWorldPosition(new THREE.Vector3()).z < upper.position.z);
    });
  }
});
