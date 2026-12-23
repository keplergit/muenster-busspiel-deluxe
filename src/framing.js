/**
 * Where does the camera have to stand? Instead of fixed places, which only suit one screen shape, every shot names
 * the things that must be visible. The distance follows from the free part of the screen: phone upright, phone
 * sideways or tablet.
 */

/** Corners of a box: [x0, x1], [y0, y1], [z0, z1]. */
export function boxPoints([x0, x1], [y0, y1], [z0, z1]) {
  const out = [];
  for (const x of [x0, x1]) for (const y of [y0, y1]) for (const z of [z0, z1]) out.push([x, y, z]);
  return out;
}

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/**
 * yaw/pitch: direction of view (0/0 = along -z), fov: vertical angle in degrees, points: what has to be visible,
 * rect: { left, right, bottom, top } between -1 and 1, the part of the picture that is free,
 * anchor: where the points go if there is space left over (0 = left/bottom, 1 = right/top).
 * Returns the place of the camera, a point it looks at and the distance.
 */
export function frameShot({ yaw, pitch, fov, points, anchor = [0.5, 0.5] }, rect, aspect) {
  const [sy, cy, sp, cp] = [Math.sin(yaw), Math.cos(yaw), Math.sin(pitch), Math.cos(pitch)];
  const right = [cy, 0, -sy];
  const forward = [-sy * cp, sp, -cy * cp];
  const up = [sy * sp, cp, cy * sp];
  const ty = Math.tan((fov * Math.PI) / 360);
  const tx = ty * aspect;

  const axis = (dir, lo, hi) => {
    let a = -Infinity;
    let b = Infinity;
    for (const p of points) {
      const v = dot(p, dir);
      const z = dot(p, forward);
      a = Math.max(a, v - hi * z);
      b = Math.min(b, v - lo * z);
    }
    return { need: (a - b) / (hi - lo), at: (d, k) => (b - lo * d) * (1 - k) + (a - hi * d) * k };
  };
  const h = axis(right, rect.left * tx, rect.right * tx);
  const v = axis(up, rect.bottom * ty, rect.top * ty);
  const nearest = Math.min(...points.map((p) => dot(p, forward)));
  const d = Math.max(h.need, v.need, 1.5 - nearest);
  const x = h.at(d, anchor[0]);
  const y = v.at(d, anchor[1]);
  const place = (z) => [0, 1, 2].map((i) => right[i] * x + up[i] * y + forward[i] * z);
  const middle = points.reduce((s, p) => s + dot(p, forward), 0) / points.length;
  return { p: place(-d), t: place(middle), fov, d };
}
