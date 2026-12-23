/**
 * Building kit: collects many simple shapes in a few big meshes ("buckets", one per material).
 * A whole street with houses and trees is drawn with a handful of draw calls that way.
 */
import * as THREE from 'three';

const colors = new Map();
/** '#rrggbb' -> linear [r, g, b] */
export function rgb(c) {
  if (typeof c !== 'string') return c;
  let v = colors.get(c);
  if (!v) {
    const k = new THREE.Color(c);
    v = [k.r, k.g, k.b];
    colors.set(c, v);
  }
  return v;
}
export const mix = (a, b, t) => {
  const [p, q] = [rgb(a), rgb(b)];
  return [0, 1, 2].map((i) => p[i] + (q[i] - p[i]) * t);
};
export const tint = (c, k) => rgb(c).map((v) => v * k);

const frameAt = (x, y, z, ry) => new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, z);

export class Kit {
  constructor() {
    this.buckets = new Map();
    this.side = ''; // appended to every bucket: things that belong together can be hidden together
    this.m = new THREE.Matrix4();
  }

  /** Run `fn` with the origin moved to (x, y, z) and turned by `ry`. */
  at(x, y, z, ry, fn) {
    const before = this.m;
    this.m = before.clone().multiply(ry?.isMatrix4 ? ry.clone().setPosition(x, y, z) : frameAt(x, y, z, ry));
    fn(this);
    this.m = before;
  }

  _b(bucket) {
    const name = bucket + this.side;
    let b = this.buckets.get(name);
    if (!b) this.buckets.set(name, (b = { p: [], n: [], c: [], t: [], i: [], count: 0 }));
    return b;
  }

  vert(b, x, y, z, nx, ny, nz, c, u = 0, v = 0) {
    const e = this.m.elements;
    b.p.push(e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]);
    b.n.push(e[0] * nx + e[4] * ny + e[8] * nz, e[1] * nx + e[5] * ny + e[9] * nz, e[2] * nx + e[6] * ny + e[10] * nz);
    b.c.push(c[0], c[1], c[2]);
    b.t.push(u, v);
    return b.count++;
  }

  /** Corners counter-clockwise seen from outside. uv = [u0, v0, u1, v1], or metres per texture tile. */
  quad(name, p, q, r, s, color, uv = [0, 0, 1, 1]) {
    const b = this._b(name);
    const ux = q[0] - p[0];
    const uy = q[1] - p[1];
    const uz = q[2] - p[2];
    const vx = s[0] - p[0];
    const vy = s[1] - p[1];
    const vz = s[2] - p[2];
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l;
    ny /= l;
    nz /= l;
    const box = typeof uv === 'number' ? [0, 0, Math.hypot(ux, uy, uz) / uv, Math.hypot(vx, vy, vz) / uv] : uv;
    const c = Array.isArray(color?.[0]) ? color : [rgb(color), rgb(color), rgb(color), rgb(color)];
    const a = this.vert(b, ...p, nx, ny, nz, c[0], box[0], box[1]);
    this.vert(b, ...q, nx, ny, nz, c[1], box[2], box[1]);
    this.vert(b, ...r, nx, ny, nz, c[2], box[2], box[3]);
    this.vert(b, ...s, nx, ny, nz, c[3], box[0], box[3]);
    b.i.push(a, a + 1, a + 2, a, a + 2, a + 3);
  }

  tri(name, p, q, r, color, tile = 0) {
    const b = this._b(name);
    const u = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
    const v = [r[0] - p[0], r[1] - p[1], r[2] - p[2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const l = Math.hypot(...n) || 1;
    const c = rgb(color);
    const k = tile || 1;
    const base = Math.min(p[1], q[1], r[1]);
    const a = this.vert(b, ...p, n[0] / l, n[1] / l, n[2] / l, c, (p[0] + p[2]) / k, (p[1] - base) / k);
    this.vert(b, ...q, n[0] / l, n[1] / l, n[2] / l, c, (q[0] + q[2]) / k, (q[1] - base) / k);
    this.vert(b, ...r, n[0] / l, n[1] / l, n[2] / l, c, (r[0] + r[2]) / k, (r[1] - base) / k);
    b.i.push(a, a + 1, a + 2);
  }

  /** (x, z) = centre, y = lower edge. */
  box(name, x, y, z, w, h, d, color, { tile = 0, top = color, bottom = false } = {}) {
    const x0 = x - w / 2;
    const x1 = x + w / 2;
    const y1 = y + h;
    const z0 = z - d / 2;
    const z1 = z + d / 2;
    const uv = tile || [0, 0, 1, 1];
    this.quad(name, [x0, y, z1], [x1, y, z1], [x1, y1, z1], [x0, y1, z1], color, uv);
    this.quad(name, [x1, y, z0], [x0, y, z0], [x0, y1, z0], [x1, y1, z0], color, uv);
    this.quad(name, [x1, y, z1], [x1, y, z0], [x1, y1, z0], [x1, y1, z1], color, uv);
    this.quad(name, [x0, y, z0], [x0, y, z1], [x0, y1, z1], [x0, y1, z0], color, uv);
    this.quad(name, [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], top, uv);
    if (bottom) this.quad(name, [x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1], color, uv);
  }

  /** Upright cylinder or cone. */
  cyl(name, x, y, z, r0, r1, h, color, seg = 8, cap = true) {
    const b = this._b(name);
    const c = rgb(color);
    const ny = (r0 - r1) / (h || 1);
    const first = b.count;
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      const [s, k] = [Math.sin(a), Math.cos(a)];
      this.vert(b, x + s * r0, y, z + k * r0, s, ny, k, c, i / seg, 0);
      this.vert(b, x + s * r1, y + h, z + k * r1, s, ny, k, c, i / seg, 1);
    }
    for (let i = 0; i < seg; i++) {
      const a = first + i * 2;
      b.i.push(a, a + 2, a + 3, a, a + 3, a + 1);
    }
    if (cap && r1 > 0.001) this.disc(name, x, y + h, z, r1, color, seg);
  }

  disc(name, x, y, z, r, color, seg = 10) {
    const b = this._b(name);
    const c = rgb(color);
    const m = this.vert(b, x, y, z, 0, 1, 0, c, 0.5, 0.5);
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      this.vert(b, x + Math.sin(a) * r, y, z + Math.cos(a) * r, 0, 1, 0, c, 0.5 + Math.sin(a) / 2, 0.5 + Math.cos(a) / 2);
    }
    for (let i = 0; i < seg; i++) b.i.push(m, m + 1 + i, m + 2 + i);
  }

  /** Ball; `top` colours the upper half, `rough` makes it bumpy like a tree crown. */
  ball(name, x, y, z, r, color, { top = color, sy = 1, sx = 1, sz = 1, seg = 8, rough = 0, seed = 1 } = {}) {
    const b = this._b(name);
    const lo = rgb(color);
    const hi = rgb(top);
    const rows = Math.max(4, Math.round(seg * 0.75));
    const first = b.count;
    for (let j = 0; j <= rows; j++) {
      const t = (j / rows) * Math.PI;
      for (let i = 0; i <= seg; i++) {
        const a = ((i % seg) / seg) * Math.PI * 2;
        const nx = Math.sin(t) * Math.sin(a);
        const ny = Math.cos(t);
        const nz = Math.sin(t) * Math.cos(a);
        const bump = rough ? 1 + rough * Math.sin(nx * 5 + seed * 3.1) * Math.cos(ny * 6 + seed) * Math.sin(nz * 5 + seed * 1.7) : 1;
        const k = Math.max(0, Math.min(1, ny * 0.55 + 0.45));
        this.vert(b, x + nx * r * sx * bump, y + ny * r * sy * bump, z + nz * r * sz * bump, nx, ny, nz,
          [lo[0] + (hi[0] - lo[0]) * k, lo[1] + (hi[1] - lo[1]) * k, lo[2] + (hi[2] - lo[2]) * k]);
      }
    }
    const w = seg + 1;
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < seg; i++) {
        const a = first + j * w + i;
        b.i.push(a, a + w, a + w + 1, a, a + w + 1, a + 1);
      }
    }
  }

  /** Straight bar between two points. */
  bar(name, p, q, thick, color) {
    const a = new THREE.Vector3(...p);
    const d = new THREE.Vector3(...q).sub(a);
    const len = d.length();
    const rot = new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
    this.at(p[0], p[1], p[2], rot, () => this.box(name, 0, 0, 0, thick, len, thick, color, { bottom: true }));
  }

  /** Any three.js geometry. */
  geom(name, geometry, color, matrix) {
    const b = this._b(name);
    const before = this.m;
    if (matrix) this.m = before.clone().multiply(matrix);
    const { position, normal, uv } = geometry.attributes;
    const first = b.count;
    const c = rgb(color);
    for (let i = 0; i < position.count; i++) {
      this.vert(b, position.getX(i), position.getY(i), position.getZ(i), normal.getX(i), normal.getY(i), normal.getZ(i), c, uv?.getX(i), uv?.getY(i));
    }
    if (geometry.index) for (const i of geometry.index.array) b.i.push(first + i);
    else for (let i = 0; i < position.count; i++) b.i.push(first + i);
    this.m = before;
  }

  geometry(name) {
    const b = this.buckets.get(name);
    if (!b?.count) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(b.p), 3));
    const n = new THREE.BufferAttribute(new Float32Array(b.n), 3);
    n.array.forEach((v, i, arr) => { if (!Number.isFinite(v)) arr[i] = 0; });
    g.setAttribute('normal', n);
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(b.c), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(b.t), 2));
    g.setIndex(b.count > 65535 ? new THREE.BufferAttribute(new Uint32Array(b.i), 1) : new THREE.BufferAttribute(new Uint16Array(b.i), 1));
    g.computeBoundingSphere();
    return g;
  }

  /** One mesh per bucket. */
  build(materials, { cast = [], receive = [] } = {}) {
    const group = new THREE.Group();
    for (const name of this.buckets.keys()) {
      const g = this.geometry(name);
      if (!g) continue;
      const mesh = new THREE.Mesh(g, materials[name]);
      mesh.name = name;
      mesh.castShadow = cast.includes(name);
      mesh.receiveShadow = receive.includes(name);
      mesh.matrixAutoUpdate = false;
      group.add(mesh);
    }
    group.matrixAutoUpdate = false;
    return group;
  }
}

/** Lambert material whose own light keeps the colours of the object (lamps inside the bus). */
export function selfLit() {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true });
  m.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= vColor.rgb;');
  };
  return m;
}

export function disposeGroup(group) {
  group.traverse((o) => {
    o.geometry?.dispose();
    if (o.userData.ownMaterial) {
      o.material.map?.dispose();
      o.material.dispose();
    }
  });
  group.removeFromParent();
}

/** Flat shape in the (a, b) plane, pushed out by `depth` with rounded edges; used for car bodies. */
export function roundedSlab(points, depth, bevel = 0.08, segments = 3) {
  const shape = new THREE.Shape(points.map(([a, b]) => new THREE.Vector2(a, b)));
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: depth - bevel * 2, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: segments, bevelOffset: -bevel, curveSegments: 6
  });
  g.translate(0, 0, -(depth - bevel * 2) / 2);
  return g;
}
