/** Sky, sun, moon, clouds, horizon and all the lights that belong to the time of day. */
import * as THREE from 'three';
import { cloudCanvas, glowCanvas, horizonCanvas, toTexture } from './textures3d.js';
import { makeRng } from './rng.js';
import { onReady } from './assets.js';
import { isWinter, LOOK_3D } from './visualStyle.js';

const MOODS = {
  day: { top: '#2f86dd', mid: '#8ecdf5', low: '#dff1f8', fog: '#d3e8f0', hemi: 2.05, hemiSky: '#e6f2ff', hemiGround: '#b3bd97', sun: 2.5, sunColor: '#fff0d2', glow: 1, stars: 0, cloud: '#ffffff', cloudA: 0.95, env: 0.75, horizon: '#ffffff', expo: 1 },
  rain: { top: '#7c8fa0', mid: '#adbbc5', low: '#d0d9dd', fog: '#c3ced4', hemi: 2.3, hemiSky: '#dfe8ee', hemiGround: '#8f9a86', sun: 0.8, sunColor: '#eaf2f8', glow: 0, stars: 0, cloud: '#8d9ba7', cloudA: 0.95, env: 0.6, horizon: '#b9c4c9', expo: 0.97 },
  night: { top: '#0a1433', mid: '#1c2c5c', low: '#3a4778', fog: '#26335e', hemi: 1.15, hemiSky: '#a3b2e4', hemiGround: '#525a72', sun: 0.8, sunColor: '#bccbff', glow: 0.35, stars: 1, cloud: '#46548a', cloudA: 0.5, env: 0.22, horizon: '#36446f', expo: 1.06 }
};
MOODS.nightRain = { ...MOODS.night, top: '#111a30', mid: '#1d2947', low: '#2c3857', fog: '#222d4b', stars: 0, sun: 0.45, cloud: '#2b3553', cloudA: 0.9 };

export class Sky3D {
  constructor(scene, renderer) {
    this.scene = scene;
    this.renderer = renderer;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.moodName = '';
    this.sunDir = new THREE.Vector3(0.6, 0.68, -0.42).normalize();
    this.envs = {};

    this.dome = new THREE.Mesh(
      new THREE.SphereGeometry(700, 24, 14),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        depthTest: false,
        fog: false,
        uniforms: {
          top: { value: new THREE.Color() }, mid: { value: new THREE.Color() }, low: { value: new THREE.Color() },
          sunDir: { value: this.sunDir }, glow: { value: 1 }, stars: { value: 0 },
          pano: { value: null }, panoMix: { value: 0 }, panoTint: { value: new THREE.Color('#ffffff') }
        },
        vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `
          varying vec3 d; uniform vec3 top, mid, low, sunDir, panoTint; uniform float glow, stars, panoMix; uniform sampler2D pano;
          float hash(vec3 p){ return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
          void main(){
            vec3 n = normalize(d);
            vec3 c = mix(low, mid, smoothstep(0.0, 0.22, n.y));
            c = mix(c, top, smoothstep(0.16, 0.75, n.y));
            if (panoMix > 0.0) {
              // The painted sky: three times round, its meadow hidden behind the horizon, open towards the top
              float v = clamp(n.y * 1.18 + 0.1, 0.0, 1.0);
              vec3 p = texture2D(pano, vec2(atan(n.x, n.z) * 0.4774648, v)).rgb * panoTint;
              c = mix(c, p, panoMix * (1.0 - smoothstep(0.55, 0.76, n.y)));
            }
            float s = max(dot(n, sunDir), 0.0);
            c += vec3(1.0, 0.92, 0.7) * glow * (pow(s, 900.0) * 3.0 + pow(s, 60.0) * 0.28 + pow(s, 8.0) * 0.1);
            if (stars > 0.0) {
              vec3 g = floor(n * 130.0);
              float h = hash(g);
              float r = length(fract(n * 130.0) - 0.5);
              c += vec3(1.0, 0.97, 0.88) * stars * step(0.9965, h) * smoothstep(0.42, 0.05, r) * smoothstep(0.05, 0.3, n.y);
            }
            gl_FragColor = vec4(c, 1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`
      })
    );
    this.panos = {}; // style -> painted sky, null while it is loading
    this.dome.renderOrder = -10;
    this.dome.frustumCulled = false;
    this.group.add(this.dome);

    this.horizons = {};
    this.horizon = new THREE.Mesh(
      new THREE.CylinderGeometry(560, 560, 74, 40, 1, true),
      new THREE.MeshBasicMaterial({ map: this._horizon(false), transparent: true, side: THREE.BackSide, fog: false, depthWrite: false })
    );
    this.horizon.position.y = 18;
    this.horizon.renderOrder = -9;
    this.group.add(this.horizon);

    this.moon = new THREE.Sprite(new THREE.SpriteMaterial({ map: toTexture(moonCanvas()), fog: false, depthWrite: false, transparent: true }));
    this.moon.scale.setScalar(64);
    this.moon.renderOrder = -8;
    this.group.add(this.moon);

    this.clouds = [];
    const maps = [1, 2, 3].map((s) => toTexture(cloudCanvas(s), { aniso: 1 }));
    const rnd = makeRng(5);
    for (let i = 0; i < 13; i++) {
      const mat = new THREE.SpriteMaterial({ map: maps[i % 3], fog: false, depthWrite: false, transparent: true });
      const s = new THREE.Sprite(mat);
      const size = 120 + rnd() * 130;
      s.scale.set(size * (i % 2 ? 1 : -1), size * 0.5, 1);
      s.userData = { angle: (i / 13) * Math.PI * 2 + rnd() * 0.3, h: 95 + rnd() * 130, v: 0.0022 + rnd() * 0.0024 };
      s.renderOrder = -7;
      this.clouds.push(s);
      this.group.add(s);
    }

    this.hemi = new THREE.HemisphereLight('#ffffff', '#88aa66', 1);
    this.sun = new THREE.DirectionalLight('#ffffff', 3);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.045;
    const cam = this.sun.shadow.camera;
    Object.assign(cam, { left: -34, right: 34, top: 34, bottom: -34, near: 10, far: 170 });
    scene.add(this.hemi, this.sun, this.sun.target);
    scene.fog = new THREE.Fog('#ffffff', 70, 215);
  }

  /** Reflections in windows and paint: a tiny sky is rendered once per mood. */
  _environment(name, m) {
    if (this.envs[name]) return this.envs[name];
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const tiny = new THREE.Scene();
    const sky = new THREE.Mesh(this.dome.geometry, this.dome.material);
    tiny.add(sky);
    const ground = new THREE.Mesh(new THREE.CircleGeometry(690, 24), new THREE.MeshBasicMaterial({ color: new THREE.Color(m.hemiGround).multiplyScalar(0.6) }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -6;
    tiny.add(ground);
    this.envs[name] = pmrem.fromScene(tiny, 0, 0.1, 1000).texture;
    pmrem.dispose();
    ground.geometry.dispose();
    ground.material.dispose();
    return this.envs[name];
  }

  /** The sun stands ahead on the right of the bus, so doors, stops and people are always in the light. */
  setSun(yaw) {
    this.sunDir.set(0.6, 0.68, -0.42).normalize().applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
  }

  _horizon(winter) {
    if (!this.horizons[winter]) {
      const t = (this.horizons[winter] = toTexture(horizonCanvas(winter), { aniso: 1 }));
      t.wrapS = THREE.RepeatWrapping;
    }
    return this.horizons[winter];
  }

  /** Loads the painted sky the first time it is needed. */
  _panorama(wanted) {
    if (this.panos[wanted] !== undefined) return;
    this.panos[wanted] = null;
    onReady(`${wanted}-sky3d`, (img) => {
      const t = toTexture(img, { aniso: 1 });
      t.wrapS = THREE.RepeatWrapping;
      t.generateMipmaps = false; // otherwise a line would show where the angle jumps from 180 to -180 degrees
      t.minFilter = THREE.LinearFilter;
      this.renderer.initTexture(t);
      this.panos[wanted] = t;
      const [night, rain, style] = this.last;
      this.moodName = '';
      this.setMood(night, rain, style);
    });
  }

  setMood(night, rain, style) {
    const time = night ? (rain ? 'nightRain' : 'night') : rain ? 'rain' : 'day';
    this.last = [night, rain, style];
    const look = LOOK_3D[style];
    if (look.panorama && !night) this._panorama(style);
    const painted = look.panorama && !night && Boolean(this.panos[style]);
    const name = `${style}_${time}_${painted}`;
    if (name === this.moodName) return false;
    this.moodName = name;
    const m = { ...MOODS[time], ...look.moods[time] };
    const u = this.dome.material.uniforms;
    u.top.value.set(m.top);
    u.mid.value.set(m.mid);
    u.low.value.set(m.low);
    u.glow.value = night ? 0 : m.glow;
    u.stars.value = m.stars;
    u.panoMix.value = painted ? 1 : 0;
    if (painted) u.pano.value = this.panos[style];
    this.horizon.material.map = this._horizon(isWinter(style));
    u.panoTint.value.set(rain ? '#a9b3b8' : '#ffffff');
    this.scene.fog.color.set(m.fog);
    this.scene.fog.near = rain ? 45 : 75;
    this.scene.fog.far = rain ? 185 : 225;
    this.hemi.color.set(m.hemiSky);
    this.hemi.groundColor.set(m.hemiGround);
    this.hemi.intensity = m.hemi;
    this.sun.color.set(m.sunColor);
    this.sun.intensity = m.sun;
    this.horizon.material.color.set(m.horizon);
    this.moon.visible = night && !rain;
    for (const c of this.clouds) {
      c.visible = !(painted && !rain); // the painting has its own clouds
      c.material.color.set(m.cloud);
      c.material.opacity = m.cloudA || 0.95;
    }
    this.renderer.toneMappingExposure = m.expo;
    this.scene.environment = this._environment(name, m);
    this.scene.environmentIntensity = m.env;
    return true;
  }

  update(dt, focus, camera) {
    this.group.position.set(camera.position.x, 0, camera.position.z);
    this.moon.position.set(-190, 190, -430);
    for (const c of this.clouds) {
      const d = c.userData;
      d.angle += d.v * dt;
      c.position.set(Math.sin(d.angle) * 470, d.h, Math.cos(d.angle) * 470);
    }
    // The shadow map follows the bus in whole texels, otherwise shadow edges would shimmer.
    const texel = 68 / this.sun.shadow.mapSize.x;
    const right = new THREE.Vector3(0, 1, 0).cross(this.sunDir).normalize();
    const up = this.sunDir.clone().cross(right);
    const a = Math.round(focus.dot(right) / texel) * texel;
    const b = Math.round(focus.dot(up) / texel) * texel;
    const t = right.multiplyScalar(a).addScaledVector(up, b).addScaledVector(this.sunDir, focus.dot(this.sunDir));
    this.sun.target.position.copy(t);
    this.sun.position.copy(t).addScaledVector(this.sunDir, 90);
    this.sun.target.updateMatrixWorld();
  }
}

const moonCanvas = () => {
  const c = glowCanvas();
  const g = c.getContext('2d');
  g.fillStyle = '#fff3c9';
  g.beginPath();
  g.arc(64, 64, 22, 0, 7);
  g.fill();
  g.fillStyle = '#e8d9a4';
  for (const [x, y, r] of [[56, 58, 5], [72, 68, 4], [62, 75, 3]]) {
    g.beginPath();
    g.arc(x, y, r, 0, 7);
    g.fill();
  }
  return c;
};
