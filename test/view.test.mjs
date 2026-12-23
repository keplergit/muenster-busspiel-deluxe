import test from 'node:test';
import assert from 'node:assert/strict';
import { boxPoints, frameShot } from '../src/framing.js';
import { Renderer2D } from '../src/renderer2d.js';
import { RIMS, rimById, TYRES, tyreById, SPIN_DRAG, uprightSpin } from '../src/wheels.js';

/** Where does a point end up in the picture (-1..1)? Written independently of framing.js. */
function project({ p, t, fov }, aspect, point) {
  const sub = (a, b) => a.map((v, i) => v - b[i]);
  const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const unit = (a) => a.map((v) => v / Math.hypot(...a));
  const forward = unit(sub(t, p));
  const right = unit(cross(forward, [0, 1, 0]));
  const up = cross(right, forward);
  const v = sub(point, p);
  const depth = dot(v, forward) * Math.tan((fov * Math.PI) / 360);
  return [dot(v, right) / depth / aspect, dot(v, up) / depth, dot(v, forward)];
}

const SCREENS = { 'phone upright': 0.57, 'small phone upright': 0.7, tablet: 1.8, 'phone sideways': 2.9 };

test('the whole bus is in the free part of the picture on every screen', () => {
  const rect = { left: -0.92, right: 0.94, bottom: -0.8, top: 0.62 };
  for (const [name, aspect] of Object.entries(SCREENS)) {
    for (const len of [12, 18]) {
      const points = boxPoints([-1.4, 1.5], [0, 3.35], [-6.3, len - 6]);
      for (const yaw of [0.1, 1.6, 2.15, 3.1, 3.6]) {
        for (const pitch of [-0.07, -0.3]) {
          const shot = frameShot({ yaw, pitch, fov: 50, points, anchor: [0.5, 0.2] }, rect, aspect);
          const seen = points.map((q) => project(shot, aspect, q));
          for (const [x, y, depth] of seen) {
            const where = `${name}, ${len} m, yaw ${yaw}: ${x.toFixed(2)}/${y.toFixed(2)}`;
            assert.ok(depth > 1, where);
            assert.ok(x > rect.left - 1e-6 && x < rect.right + 1e-6, where);
            assert.ok(y > rect.bottom - 1e-6 && y < rect.top + 1e-6, where);
          }
          // ... and as big as possible: it touches the edge in at least one direction
          const width = Math.max(...seen.map((s) => s[0])) - Math.min(...seen.map((s) => s[0]));
          const height = Math.max(...seen.map((s) => s[1])) - Math.min(...seen.map((s) => s[1]));
          assert.ok(width > 1.6 || height > 1.2, `${name}: too small (${width.toFixed(2)} x ${height.toFixed(2)})`);
        }
      }
    }
  }
});

test('2D: the bus fits across the screen and is not tiny on a phone', () => {
  const layout = (w, h, hud, dashboard, len) => Renderer2D.prototype._layout.call({ top: hud }, w, h - dashboard + 10, 1, len);
  for (const [w, h, hud, dashboard, least] of [[390, 844, 110, 182, 0.8], [360, 640, 110, 160, 0.7], [844, 390, 50, 118, 0.35], [1180, 820, 82, 210, 0.42]]) {
    for (const len of [12, 18]) {
      const { pxm } = layout(w, h, hud, dashboard, len);
      const share = (pxm * len) / w;
      assert.ok(share <= 0.95, `${w}x${h}: the ${len} m bus is wider than the screen`);
      assert.ok(share >= least, `${w}x${h}: the ${len} m bus only takes ${Math.round(share * 100)} %`);
    }
  }
});

test('tyres and rims: every id once, unknown ones fall back to the first', () => {
  for (const list of [TYRES, RIMS]) assert.equal(new Set(list.map((x) => x.id)).size, list.length);
  assert.equal(tyreById('no such tyre'), TYRES[0]);
  assert.equal(rimById(undefined), RIMS[0]);
  for (const t of TYRES) assert.ok(t.size >= 1 && t.size < 1.1, `${t.id} has to fit into the wheel arch`);
});

test('a spun wheel comes to rest upright', () => {
  for (const start of [0, 1, 2.5, -4, 100.3]) {
    let angle = start;
    let spin = uprightSpin(start, 9);
    assert.ok(spin > 6 && spin < 12, `speed ${spin}`);
    for (let i = 0; i < 1200; i++) {
      const slower = Math.exp(-SPIN_DRAG / 60);
      angle += spin * (1 - slower) / SPIN_DRAG;
      spin *= slower;
    }
    const off = Math.abs(Math.sin(angle / 2));
    assert.ok(off < 1e-3, `rests at ${angle}`);
  }
});
