import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { DRIVER, dressFor, PEOPLE } from '../src/people.js';
import { trafficVehicles, resetTraffic, updateTraffic } from '../src/traffic.js';
import { state } from '../src/state.js';
import { Kit } from '../src/geo3d.js';
import { HOUSES } from '../src/buildings3d.js';
import { fading, leaves, patch, patchesOf, snow, snowOn } from '../src/materials3d.js';
import { gapAround, pillow, ridge, shelterSnow, winterGarden } from '../src/winter3d.js';

test('in winter everybody wears hat and scarf and stays the same person', () => {
  for (const p of PEOPLE) {
    assert.equal(dressFor(p, false), p);
    const warm = dressFor(p, true);
    assert.equal(warm.id, p.id);
    assert.equal(warm.size, p.size);
    assert.ok(warm.scarf && warm.knit.length === 2, p.id);
    assert.equal(dressFor(p, true), warm, 'always the same object');
    assert.ok(!p.scarf && !p.knit, 'the summer clothes stay as they are');
  }
  const driver = dressFor(DRIVER, true);
  assert.equal(driver.style, 'drivercap');
  assert.ok(driver.scarf && !driver.knit);
});

test('the snowplough only comes in the snow world, the dustcart only outside of it', () => {
  const met = (style) => {
    state.visualStyle = style;
    state.speedMs = 12;
    resetTraffic();
    const types = new Set();
    for (let t = 0; t < 600; t += 0.25) {
      updateTraffic(0.25, () => {});
      for (const v of trafficVehicles) types.add(v.type);
    }
    resetTraffic();
    state.speedMs = 0;
    return types;
  };
  const winter = met('snow');
  assert.ok(winter.has('plough') && !winter.has('garbage'));
  for (const style of ['storybook', 'realistic']) {
    const types = met(style);
    assert.ok(types.has('garbage') && !types.has('plough'), style);
  }
  state.visualStyle = 'storybook';
});

/** Every bucket: sound numbers, and the open surfaces of snow look up. */
function check(k, why) {
  assert.ok(k.buckets.size, why);
  for (const name of k.buckets.keys()) {
    const { position, normal } = k.geometry(name).attributes;
    for (const a of [position, normal]) assert.ok(a.array.every(Number.isFinite), `${why}: ${name}`);
  }
}
const looksUp = (k, name, why) => {
  const g = k.geometry(name);
  const p = g.attributes.position;
  const [a, b, c] = [0, 1, 2].map(() => new THREE.Vector3());
  let up = 0;
  for (let i = 0; i < g.index.count; i += 3) {
    [a, b, c].forEach((v, q) => v.fromBufferAttribute(p, g.index.getX(i + q)));
    const n = b.sub(a).cross(c.sub(a));
    assert.ok(n.y > -1e-9, `${why}: triangle ${i / 3} looks down`);
    if (n.y > 0) up++;
  }
  assert.ok(up > 10, why);
};

test('snow lies on top of things and can be seen from above', () => {
  const lid = new Kit();
  pillow(lid, 'm', 0, 1, 0, 1.8, 4.4, 0.25);
  looksUp(lid, 'm', 'pillow');
  const track = { closed: false, totalLength: 200, samples: Array.from({ length: 21 }, (_, i) => ({ x: 0, z: -i * 10, dist: i * 10, tx: 0, tz: -1, rx: 1, rz: 0 })) };
  for (const side of [-1, 1]) {
    const bank = new Kit();
    ridge(bank, track, 0, 80, side, gapAround([40], 10));
    looksUp(bank, 'matte', `ridge ${side}`);
    const { array } = bank.geometry('matte').attributes.position;
    for (let i = 0; i < array.length; i += 3) assert.ok(Math.abs(array[i + 2] + 40) >= 10, 'nothing lies in the way at the stop');
  }
  const roof = new Kit();
  shelterSnow(roof, 'm', 4000000000);
  check(roof, 'shelter');
});

test('no gap around a place on the other side of the start line of a closed track is forgotten', () => {
  assert.equal(gapAround([2], 10, 1000)(995), 0);
  assert.equal(gapAround([2], 10, 1000)(500), 1);
  assert.equal(gapAround([], 10)(5), 1);
});

test('gardens: every house can be decorated, and nothing grows into a tree', () => {
  let decorated = 0;
  for (const [kind, def] of Object.entries(HOUSES)) {
    for (let seed = 1; seed < 40; seed++) {
      const [k, blocked] = [new Kit(), new Kit()];
      const it = { kind, def, x: 3, z: 5, ry: 0.4, seed };
      for (const _ of winterGarden(k, it, () => true));
      for (const _ of winterGarden(blocked, it, () => false));
      assert.ok(!blocked.buckets.has('fir'), 'no room, no fir');
      if (!k.buckets.size) continue;
      decorated++;
      check(k, `${kind} ${seed}`);
    }
  }
  assert.ok(decorated > 60, `${decorated} of 195`);
});

test('patched materials: own shader name, fading copies keep all patches', () => {
  assert.equal(snow.value, 0, 'no snow before the snow world is chosen');
  const m = patch(new THREE.MeshLambertMaterial({ vertexColors: true }), leaves({ value: new THREE.Vector2() }), snowOn('tree'));
  const copy = fading(m, { value: 0 });
  assert.deepEqual(patchesOf(copy).map((p) => p.name), ['leaves', 'snow-tree', 'cut']);
  assert.notEqual(copy.customProgramCacheKey(), m.customProgramCacheKey());
  assert.notEqual(patch(new THREE.MeshLambertMaterial(), snowOn('top', 0.1, 0.5)).customProgramCacheKey(), patch(new THREE.MeshLambertMaterial(), snowOn('top', 0.3, 0.5)).customProgramCacheKey());
  const lib = THREE.ShaderLib.lambert;
  const shader = { uniforms: {}, vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader };
  copy.onBeforeCompile(shader);
  assert.equal(shader.uniforms.snow, snow);
  for (const word of ['snowN = ', 'leafAt = position']) assert.ok(shader.vertexShader.includes(word), word);
  for (const word of ['< cut) discard', 'float drift(', 'leaves.x']) assert.ok(shader.fragmentShader.includes(word), word);
});
