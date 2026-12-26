/** 3D drive: puts sky, town, bus, people and traffic together and moves the camera. */
import * as THREE from 'three';
import { breakActive, currentTrip, getRoute, state } from './state.js';
import { blinkers, breakProgress, crossingPhase, getWaiting } from './sim.js';
import { cyclists, trafficVehicles, VEHICLE_LENGTH } from './traffic.js';
import { CROSSING_GAP_M, sampleTrack, tripToS } from './track.js';
import { DRIVER, dressFor, PEOPLE, personById, WALKER_GROUPS } from './people.js';
import { FRONT_M } from './busSpec.js';
import { Kit } from './geo3d.js';
import { Sky3D } from './sky3d.js';
import { World3D } from './world3d.js';
import { Bus3D } from './bus3d.js';
import { Cyclist3D, makeDuck, Person3D, setCabinLight } from './people3d.js';
import { setTrafficStyle, Vehicle3D } from './traffic3d.js';
import { isWinter, STYLES } from './visualStyle.js';
import { signUv } from './textures3d.js';
import { boxPoints, frameShot } from './framing.js';
import { clamp, damp, lerp } from './rng.js';

const PAVEMENT_Y = 0.14;
const TO_ROAD = Math.PI / 2; // heading: from the pavement on the right towards the road
const DUCK_SIZES = [1.25, 0.62, 0.56, 0.62, 0.54];

/** Rain is a cloud of lines around the camera, moved by the graphics card alone. */
function makeRain() {
  const N = 1100;
  const seed = new Float32Array(N * 6);
  const end = new Float32Array(N * 2);
  for (let i = 0; i < N; i++) {
    const p = [Math.random(), Math.random(), Math.random()];
    seed.set([...p, ...p], i * 6);
    end[i * 2 + 1] = 1;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(seed, 3));
  g.setAttribute('end', new THREE.BufferAttribute(end, 1));
  const m = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { time: { value: 0 }, eye: { value: new THREE.Vector3() }, wind: { value: new THREE.Vector2() }, alpha: { value: 0.4 } },
    vertexShader: `
      attribute float end; uniform float time; uniform vec3 eye; uniform vec2 wind; varying float a;
      void main(){
        float speed = 15.0 + position.x * 5.0;
        vec3 p;
        p.y = mod(position.y * 14.0 - time * speed, 14.0);
        p.xz = mod(position.xz * 34.0 + wind * p.y * 0.05 - eye.xz, 34.0) - 17.0 + eye.xz;
        p += end * vec3(wind.x * 0.05, 0.62, wind.y * 0.05);
        a = 1.0 - end * 0.85;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: 'varying float a; uniform float alpha; void main(){ gl_FragColor = vec4(0.86, 0.93, 0.98, a * alpha); }'
  });
  const rain = new THREE.LineSegments(g, m);
  rain.frustumCulled = false;
  rain.renderOrder = 6;

  const M = 260;
  const spots = new Float32Array(M * 3).map(() => Math.random());
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.BufferAttribute(spots, 3));
  const sm = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { time: m.uniforms.time, eye: m.uniforms.eye, size: { value: 1 } },
    vertexShader: `
      uniform float time, size; uniform vec3 eye; varying float life;
      void main(){
        float t = time * 1.9 + position.y * 17.0;
        life = fract(t);
        vec2 r = fract(position.xz + floor(t) * vec2(0.37, 0.61));
        vec3 p = vec3(0.0, 0.04, 0.0);
        p.xz = mod(r * 40.0 - eye.xz, 40.0) - 20.0 + eye.xz;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        gl_PointSize = size * (0.3 + life) * 0.34 / gl_Position.w;
      }`,
    fragmentShader: `varying float life;
      void main(){ vec2 q = (gl_PointCoord - 0.5) * vec2(2.0, 4.4); float r = length(q);
        float a = smoothstep(0.62, 0.8, r) * smoothstep(1.0, 0.86, r) * (1.0 - life) * 0.7; if (a < 0.02) discard;
        gl_FragColor = vec4(0.92, 0.97, 1.0, a); }`
  });
  const splashes = new THREE.Points(sg, sm);
  splashes.frustumCulled = false;
  const group = new THREE.Group();
  group.add(rain, splashes);
  return { group, uniforms: m.uniforms, splash: sm.uniforms };
}

/** Snowflakes tumble down around the camera: a few all the time, a whole flurry when it is snowing. */
const FLAKES = { few: 380, many: 3600 };
function makeSnowfall() {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(FLAKES.many * 3).map(() => Math.random()), 3));
  const m = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { time: { value: 0 }, eye: { value: new THREE.Vector3() }, size: { value: 1 }, clear: { value: 1 }, light: { value: 1 } },
    vertexShader: `
      uniform float time, size, clear; uniform vec3 eye; varying float a;
      void main(){
        float own = fract(position.x * 91.7 + position.z * 37.3);
        vec3 p;
        p.y = mod(position.y * 17.0 - time * (1.1 + own * 0.9), 17.0);
        p.xz = position.xz * 44.0 + vec2(sin(time * (0.7 + own) + own * 40.0), cos(time * (0.5 + own) + own * 70.0)) * 0.55;
        p.xz = mod(p.xz - eye.xz, 44.0) - 22.0 + eye.xz;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        float d = gl_Position.w;
        a = smoothstep(clear, clear + 1.2, d) * (1.0 - smoothstep(17.0, 22.0, d));
        gl_PointSize = clamp(size * (0.045 + own * 0.05) / d, 1.5, size * 0.022);
      }`,
    fragmentShader: `uniform float light; varying float a;
      void main(){ float r = length(gl_PointCoord - 0.5); float s = smoothstep(0.5, 0.28, r) * a; if (s < 0.02) discard;
        gl_FragColor = vec4(vec3(0.97, 0.985, 1.0) * light, s * 0.95); }`
  });
  const flakes = new THREE.Points(g, m);
  flakes.frustumCulled = false;
  flakes.renderOrder = 6;
  return { flakes, uniforms: m.uniforms };
}

export class Renderer3D {
  constructor(container) {
    this.container = container;
    this.gl = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.gl.toneMapping = THREE.NeutralToneMapping;
    this.gl.shadowMap.enabled = true;
    this.gl.shadowMap.type = THREE.PCFSoftShadowMap;
    this.gl.domElement.addEventListener('webglcontextlost', (e) => e.preventDefault()); // comes back by itself
    container.append(this.gl.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(50, 1.6, 0.5, 900);
    this.sky = new Sky3D(this.scene, this.gl);
    this.world = new World3D(this.scene, this.gl);
    this.bus = new Bus3D(this.world.glow);
    this.bus.parent = this.scene;

    this.headlight = new THREE.SpotLight('#fff0cc', 0, 46, 0.5, 0.75, 1.1);
    this.scene.add(this.headlight, this.headlight.target);
    this.rain = makeRain();
    this.snowfall = makeSnowfall();
    this.scene.add(this.rain.group, this.snowfall.flakes);

    this.people = new Map(); // key -> { obj, seen }
    this.vehicles = new Map();
    this.bikes = new Map();
    this.leavers = []; // people walking away after getting off
    this.breakProps = this._breakProps();
    this.curve = 0;
    this.view = null;
    this.camYaw = 0;
    this.look = { yaw: 0, pitch: -0.13 };
    this.quality = { ratio: Math.min(window.devicePixelRatio || 1, 1.75), slow: 0, frames: 0, sum: 0, level: 0 };
    this.inset = 0;
    this.top = 0;
    this.aspect = 1.6;
    this.free = { top: 0.8, bottom: -0.95, aspect: 1.8, height: 500 };
    this.mood = '';
  }

  resize(inset, top = this.top) {
    this.inset = inset;
    this.top = top;
    const r = this.container.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return;
    // The cockpit covers the lower part, so nothing is drawn there. Its upper edge is curved: keep a little overlap.
    const h = Math.max(80, Math.round(r.height - inset * 0.84));
    this.gl.setPixelRatio(this.quality.ratio);
    this.gl.setSize(r.width, h);
    this.aspect = r.width / h;
    const height = Math.max(60, r.height - inset - top);
    this.free = { top: 1 - (2 * top) / h, bottom: 1 - (2 * (top + height)) / h, aspect: r.width / height, height };
    this.rain.splash.size.value = h * this.quality.ratio * 1.2;
    this.snowfall.uniforms.size.value = h * this.quality.ratio * 1.2;
  }

  /** Jump instead of gliding: after changing the view, the line or the direction. */
  snap() {
    this.view = null;
    this.leavers.forEach((l) => l.obj.root.removeFromParent());
    this.leavers.length = 0;
    const trip = currentTrip();
    this.world.setTrack(trip.track);
    const p = this._pose(0);
    this.sky.setSun(p.yaw);
    this.world.update(p.x, p.z, 260);
    this.quality.frames = -30; // loading does not count as "slow device"
    this.quality.sum = 0;
  }

  _pose(rel) {
    const { track, reversed } = currentTrip();
    return sampleTrack(track, tripToS(track, state.tripM + rel, reversed), reversed);
  }

  /** Put something `rel` metres ahead of the bus centre and `lat` metres right of the road's middle. */
  _put(root, rel, lat, y, heading) {
    const p = this._pose(rel);
    root.position.set(p.x + p.rx * lat, y, p.z + p.rz * lat);
    root.rotation.y = p.yaw + heading;
  }

  /** The WebGL canvas keeps its picture only until the next task, so it is drawn once more before it is copied. */
  stillImage() {
    this.gl.render(this.scene, this.camera);
    return this.gl.domElement;
  }

  render(dt) {
    const trip = currentTrip();
    const { night, rain } = state;
    const pose = (rel) => this._pose(rel);
    const here = pose(0);
    this.world.setTrack(trip.track);
    this.world.update(here.x, here.z, 3.5);

    const style = state.visualStyle;
    const newStyle = style !== this.style;
    if (newStyle) {
      this.style = style;
      this.world.setStyle(style);
      setTrafficStyle(style);
      this.world.update(here.x, here.z, isWinter(style) ? 90 : 0); // snowmen and lights nearby stand there at once
      for (const b of this.bikes.values()) b.root.removeFromParent(); // they come back in the right clothes
      this.bikes.clear();
    }
    const mood = `${style}_${night}_${rain}`;
    if (mood !== this.mood) {
      this.mood = mood;
      this.sky.setMood(night, rain, style);
      this.world.setMood(night, rain);
      setCabinLight(night);
    }
    const phases = new Map(trip.crossings.map((c) => [c.physIdx, crossingPhase(c.idx)]));
    this.world.setSignals((i) => phases.get(i) || 'green');

    // Bus
    const cockpit = state.cam3d === 'cockpit';
    const away = ['out', 'break', 'return'].includes(state.turnaround.phase);
    this.bus.ensure(state, getRoute(), trip.stops.at(-1).name);
    this.bus.place(pose, state.lat, state.yawOff);
    this.bus.update(state, { blink: blinkers(), cockpit, driverAway: away, night });
    this.curve = -this.bus.curve;

    this._stops(trip);
    this._actors(dt);
    this._walkers(trip);
    this._break();
    this._traffic(night);
    this._sweep();

    const lights = state.light || night;
    const b = this.bus.root;
    const [dx, dz] = [-Math.sin(b.rotation.y), -Math.cos(b.rotation.y)];
    this.headlight.intensity = lights ? (night ? (isWinter(style) ? 140 : 260) : 60) : 0; // snow throws the light back
    this.headlight.position.set(b.position.x + dx * 6.4, 1.5, b.position.z + dz * 6.4);
    this.headlight.target.position.set(b.position.x + dx * 24, -0.5, b.position.z + dz * 24);
    this.headlight.target.updateMatrixWorld();

    this._camera(dt, b, cockpit);
    this.world.tick(dt);
    this.sky.update(dt, b.position, this.camera);
    const winter = isWinter(style);
    this.snowfall.flakes.visible = winter;
    this.rain.group.visible = rain && !winter;
    if (winter) {
      const u = this.snowfall.uniforms;
      this.snowfall.flakes.geometry.setDrawRange(0, rain ? FLAKES.many : FLAKES.few);
      u.time.value = state.time % 1000;
      u.eye.value.copy(this.camera.position);
      u.clear.value = cockpit ? 2.4 : 0.8; // not inside the driver's cab
      u.light.value = night ? 0.72 : 1;
    } else if (rain) {
      this.rain.uniforms.time.value = state.time % 1000;
      this.rain.uniforms.eye.value.copy(this.camera.position);
      this.rain.uniforms.alpha.value = night ? 0.26 : 0.42;
      this.rain.uniforms.wind.value.set(-dx, -dz).multiplyScalar(state.speedMs * (cockpit ? 0.9 : 0.3));
    }
    this._warmUp();
    this.gl.render(this.scene, this.camera);
    this._watchSpeed(dt);
  }

  /** Everything that may turn up later is prepared while loading, so that nothing jerks during the drive. */
  _warmUp() {
    if (this.warm) return;
    this.warm = true;
    const extras = Object.keys(VEHICLE_LENGTH).map((type) => new Vehicle3D({ type, color: '#d9402f' }, this.world.glow));
    for (const v of extras) {
      v.update({ odo: 0 }, 0, true);
      this.scene.add(v.root);
    }
    const fades = this.world.fadeSamples();
    this.scene.add(fades);
    this.scene.traverse((o) => {
      for (const m of [o.material].flat()) for (const map of [m?.map, m?.emissiveMap]) if (map?.image) this.gl.initTexture(map);
    });
    this.gl.compile(this.scene, this.camera);
    this.gl.render(this.scene, this.camera);
    for (const v of extras) v.dispose();
    fades.removeFromParent();
    // The other looks are painted in quiet moments, so that switching later does not jerk
    const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 400));
    STYLES.filter((s) => s !== state.visualStyle).forEach((s, i) => setTimeout(() => idle(() => this.world.prepare(s)), 4000 + i * 2500));
  }

  // ---------------------------------------------------------------- people

  /** In winter everybody wears hat and scarf; whoever stands there when the season changes is replaced on the spot. */
  _person(who, person) {
    const winter = isWinter(state.visualStyle);
    const key = winter ? `${who}_winter` : who;
    const spec = dressFor(person, winter);
    let e = this.people.get(key);
    if (!e) {
      e = { obj: new Person3D(spec) };
      this.people.set(key, e);
      this.scene.add(e.obj.root);
    }
    e.seen = true;
    return e.obj;
  }

  _stops(trip) {
    for (const st of trip.stops) {
      const rel = st.at - state.tripM;
      if (rel < -40 || rel > 130) continue;
      getWaiting(st.idx).forEach((spec, i) => {
        const who = this._person(`w${st.idx}_${spec.id}`, spec);
        this._put(who.root, rel + 1.3 + i * 1.1, 8.35 + (i % 2) * 0.35, PAVEMENT_Y, TO_ROAD - (Math.abs(rel) < 45 ? clamp(rel * 0.02, -0.7, 0.7) : 0));
        const honked = state.honkFlash > 0 && Math.abs(rel) < 45;
        who.pose({ time: state.time + i, wave: (rel < 34 && rel > 2 && i === 0) || honked, jump: honked ? Math.abs(Math.sin(state.time * 12 + i)) * 0.2 : 0 });
      });
    }
  }

  _actors(dt) {
    const { spec } = this.bus;
    const inside = state.lat + 0.35;
    const step = (lat) => (lat > 5.75 ? PAVEMENT_Y : lat > 5.35 ? lerp(0.36, PAVEMENT_Y, (lat - 5.35) / 0.4) : 0.36);
    for (const a of state.doorActors) {
      const who = this._person(`a${a.id}`, a.spec);
      const p = a.progress;
      const phase = p * 21;
      if (a.kind === 'board') {
        const door = FRONT_M - spec.doors[0];
        const along = clamp(p / 0.42, 0, 1);
        const enter = clamp((p - 0.42) / 0.58, 0, 1);
        const lat = lerp(lerp(8.35, 7.7, along), inside, enter);
        this._put(who.root, lerp(1.8, door, along), lat, step(lat), enter > 0 ? TO_ROAD : 0);
      } else {
        const door = FRONT_M - spec.doors[1];
        const lat = lerp(inside, 8.2, p);
        this._put(who.root, door, lat, step(lat), -TO_ROAD);
        if (p > 0.96 && !a.gone) {
          a.gone = true;
          this._leave(`l${a.id}`, a.spec, state.tripM + door, 8.2, -1);
        }
        if (a.gone) who.root.visible = false;
      }
      who.pose({ phase, time: state.time });
    }
    // People who got off (or crossed the road) stroll away along the pavement
    for (let i = this.leavers.length - 1; i >= 0; i--) {
      const l = this.leavers[i];
      l.t += dt;
      l.at += l.dir * 1.15 * dt;
      const rel = l.at - state.tripM;
      if (l.t > 22 || Math.abs(rel) > 70) {
        l.obj.root.removeFromParent();
        this.leavers.splice(i, 1);
        continue;
      }
      this._put(l.obj.root, rel, l.lat, PAVEMENT_Y, l.dir > 0 ? 0 : Math.PI);
      l.obj.pose({ phase: l.t * 7.5, time: state.time, wave: l.t < 1.6 });
    }
  }

  _leave(key, spec, at, lat, dir) {
    const obj = new Person3D(dressFor(spec, isWinter(state.visualStyle)));
    this.scene.add(obj.root);
    this.leavers.push({ obj, at, lat, dir, t: 0 });
  }

  /** Whoever is crossing at the red light. */
  _walkers(trip) {
    const c = state.crossing;
    const target = trip.crossings[c.idx];
    if (!target) return;
    const rel = target.at + CROSSING_GAP_M - state.tripM;
    if (rel > 70 || c.phase === 'green') return;
    const group = WALKER_GROUPS[c.group % WALKER_GROUPS.length];
    const ducks = group.kind === 'ducks';
    const n = ducks ? DUCK_SIZES.length : group.ids.length;
    const lag = ducks ? 0.1 : 0.12;
    const total = 1 + (n - 1) * lag;
    for (let i = 0; i < n; i++) {
      const t = clamp(c.progress * total - i * lag, 0, 1);
      const lat = lerp(8.2, -8.4, t);
      const y = Math.abs(lat) < 5.5 ? 0.01 : PAVEMENT_Y;
      const moving = t > 0 && t < 1;
      const side = rel + (ducks ? (i % 2) * 0.5 - 0.2 : (i - 1) * 0.75);
      if (ducks) {
        const key = `d${i}`;
        let e = this.people.get(key);
        if (!e) {
          e = { obj: { root: makeDuck(DUCK_SIZES[i]) } };
          this.people.set(key, e);
          this.scene.add(e.obj.root);
        }
        e.seen = true;
        this._put(e.obj.root, side, lat, y, TO_ROAD);
        e.obj.root.rotation.z = moving ? Math.sin(state.time * 13 + i) * 0.13 : 0;
      } else {
        const who = this._person(`c${c.idx}_${i}`, personById(group.ids[i]));
        this._put(who.root, side, lat, y, TO_ROAD);
        who.pose({ phase: moving ? state.time * 7 + i : null, time: state.time + i, wave: moving && i === 0 });
      }
    }
  }

  _sweep() {
    for (const [key, e] of this.people) {
      if (!e.seen) {
        e.obj.root.removeFromParent();
        this.people.delete(key);
      }
      e.seen = false;
    }
  }

  // ---------------------------------------------------------------- driver's break

  _breakProps() {
    const wc = new Kit();
    wc.box('matte', 0, 0, 0, 1.35, 2.35, 1.35, '#1b7fd1');
    wc.box('matte', 0, 2.35, 0, 1.5, 0.2, 1.5, '#0d5b9c', { bottom: true });
    wc.box('matte', -0.69, 0.08, 0, 0.04, 2.05, 0.95, '#eaf4fb');
    wc.ball('matte', -0.74, 1.0, 0.34, 0.05, '#ffd200', { seg: 6 });
    wc.quad('sign', [-0.72, 1.42, -0.44], [-0.72, 1.42, 0.44], [-0.72, 1.62, 0.44], [-0.72, 1.62, -0.44], '#ffffff', signUv.wc);
    wc.quad('sign', [-0.76, 2.34, -0.72], [-0.76, 2.34, 0.72], [-0.76, 2.56, 0.72], [-0.76, 2.56, -0.72], '#ffffff', signUv.wc);
    const cafe = new Kit();
    cafe.cyl('matte', 0, 0, 0, 0.3, 0.26, 0.05, '#4b5560', 12);
    cafe.cyl('matte', 0, 0, 0, 0.045, 0.045, 2.6, '#ffffff', 8);
    cafe.cyl('matte', 0, 0.98, 0, 0.55, 0.55, 0.05, '#a8713d', 16);
    cafe.cyl('matte', 0, 2.35, 0, 1.55, 0.06, 0.6, '#e2452f', 10, false);
    cafe.cyl('matte', -0.25, 1.03, 0.2, 0.06, 0.08, 0.13, '#ffd200', 10);
    cafe.box('matte', 0.95, 0, 0.9, 0.08, 1.15, 1.0, '#59402a');
    cafe.quad('sign', [0.9, 0.62, 0.42], [0.9, 0.62, 1.38], [0.9, 0.9, 1.38], [0.9, 0.9, 0.42], '#ffffff', signUv.cocoa);
    const make = (k) => {
      const g = k.build(this.world.mats, { cast: ['matte'], receive: ['matte'] });
      g.matrixAutoUpdate = true;
      g.visible = false;
      this.scene.add(g);
      return g;
    };
    const cup = new Kit();
    cup.cyl('matte', 0, -0.05, 0, 0.034, 0.044, 0.1, '#ffd200', 14);
    cup.cyl('matte', 0, 0.044, 0, 0.038, 0.038, 0.008, '#5a3418', 14);
    return { pee: make(wc), drink: make(cafe), cup: cup.geometry('matte') };
  }

  _break() {
    const { phase, breakKind } = state.turnaround;
    const on = ['out', 'break', 'return'].includes(phase);
    const { pee, drink, cup } = this.breakProps;
    pee.visible = on && breakKind === 'pee';
    drink.visible = on && breakKind === 'drink';
    if (!on) return;
    const [spot, latP] = [9.9, 8.9];
    this._put(breakKind === 'pee' ? pee : drink, spot, latP, PAVEMENT_Y, 0);
    const p = breakProgress();
    const t = phase === 'out' ? p : phase === 'return' ? 1 - p : 1;
    const isPee = breakKind === 'pee';
    if (isPee) pee.rotation.z = phase === 'break' ? Math.sin(state.time * 16) * 0.012 : 0;
    if (isPee && t > 0.97) return; // inside
    const door = FRONT_M - this.bus.spec.doors[0];
    const goal = isPee ? [spot, latP - 0.6] : [spot - 0.9, latP - 0.35];
    const down = clamp(t / 0.3, 0, 1);
    const walk = clamp((t - 0.3) / 0.7, 0, 1);
    const lat = lerp(lerp(state.lat + 0.9, 7.6, down), goal[1], walk);
    const who = this._person('driver', DRIVER);
    const back = phase === 'return';
    const heading = phase === 'break' ? TO_ROAD + 0.5 : walk > 0 && walk < 1 ? (back ? Math.PI : 0) : back ? TO_ROAD : -TO_ROAD;
    this._put(who.root, lerp(door, goal[0], walk), lat, lat > 5.7 ? PAVEMENT_Y : 0.36, heading);
    who.pose({ phase: phase === 'break' ? null : state.time * 10, time: state.time });
    if (phase === 'break') {
      who.sip(Math.max(0, Math.sin(state.time * 2.6)));
      if (!who.cup) {
        who.cup = new THREE.Mesh(cup, this.world.mats.matte);
        who.cup.position.z = -0.05;
        who.hands[1].add(who.cup);
      }
    } else if (who.cup) {
      who.cup.removeFromParent();
      who.cup = null;
    }
  }

  // ---------------------------------------------------------------- traffic

  _traffic(night) {
    const alive = new Set();
    for (const v of trafficVehicles) {
      alive.add(v.id);
      let m = this.vehicles.get(v.id);
      if (!m) {
        m = new Vehicle3D(v, this.world.glow);
        this.vehicles.set(v.id, m);
        this.scene.add(m.root);
      }
      this._put(m.root, v.rel, -v.lat, 0, Math.PI);
      m.update(v, state.time, night);
    }
    for (const [id, m] of this.vehicles) {
      if (alive.has(id)) continue;
      m.dispose();
      this.vehicles.delete(id);
    }
    for (const c of cyclists) {
      let m = this.bikes.get(c.id);
      if (!m) {
        m = new Cyclist3D(c, dressFor(PEOPLE[(c.id * 3) % PEOPLE.length], isWinter(state.visualStyle)));
        this.bikes.set(c.id, m);
        this.scene.add(m.root);
      }
      this._put(m.root, c.rel, c.dir * 6.55, PAVEMENT_Y, c.dir > 0 ? 0 : Math.PI);
      m.update(c.phase);
    }
  }

  // ---------------------------------------------------------------- camera

  /**
   * What the camera should do right now, in the bus' own coordinates (x right, z backwards). Every shot names what has
   * to be visible, framing.js finds the place for it: the same on a tablet and on a phone, upright or sideways.
   */
  _shot() {
    const { spec } = this.bus;
    const long = spec.len > 12;
    const { phase } = state.turnaround;
    const tall = clamp((1.25 - this.free.aspect) / 0.6, 0, 1); // 0 = wide screen, 1 = phone held upright
    const low = clamp((2.6 - this.free.height / 100) / 1.2, 0, 1); // little height: phone held sideways
    const whole = boxPoints([-1.4, 1.5], [0, 3.35], [-FRONT_M - 0.3, spec.len - FRONT_M]);
    const front = boxPoints([-1.4, 1.5], [0, 3.2], [-FRONT_M - 0.1, -3.5]);
    const pavement = 8.35 - state.lat; // where people wait
    const frame = (o, margin = {}, rate = 1.7) => ({ ...frameShot(o, this._rect(margin), this.aspect), rate });

    if (state.cam3d === 'side') {
      return frame({
        // Upright: a little from the front, so that the long bus uses the height as well
        yaw: lerp(1.6, long ? 2.15 : 1.98, tall), pitch: lerp(lerp(-0.09, -0.07, low), long ? -0.3 : -0.24, tall), fov: lerp(46, 58, tall),
        points: [...whole, [pavement + 0.6, 0, -FRONT_M]], anchor: [0.5, lerp(0.42, 0, tall)]
      }, { x: lerp(0.14, 0.02, tall), bottom: lerp(0.06, 0.09, tall), top: lerp(0.12, 0.04, tall) }, 3);
    }
    if (['out', 'break', 'return'].includes(phase)) {
      return frame({
        yaw: lerp(3.42, 3.66, tall), pitch: lerp(-0.14, -0.2, tall), fov: lerp(44, 52, tall),
        points: [...front, ...boxPoints([pavement - 0.6, pavement + 2.1], [0, 2.9], [-10.8, -9.2])], anchor: [0.5, 0.35]
      }, { x: 0.05, bottom: 0.05, top: 0.05 });
    }
    if (state.halted && state.speedMs === 0 && phase === 'none') {
      return frame({
        yaw: lerp(3.1, 3.02, tall), pitch: lerp(-0.12, -0.22, tall), fov: lerp(44, 50, tall),
        points: [...front, ...boxPoints([pavement - 0.4, pavement + 1], [0, 2], [-8.2, -2]), [pavement + 0.7, 3.7, -6.9]], anchor: [lerp(0.4, 0.5, tall), 0.35]
      }, { x: lerp(0.12, 0.03, tall), bottom: 0.04, top: 0.04 });
    }
    const target = currentTrip().crossings[state.crossing.idx];
    const ahead = target ? target.at - state.tripM : 99;
    if (state.crossing.phase !== 'green' && ahead > -2 && ahead < 13) {
      const z = -(clamp(ahead, 0, 4) + CROSSING_GAP_M);
      return frame({
        yaw: lerp(0.24, 0.5, tall), pitch: lerp(-0.5, -0.56, tall), fov: 47,
        points: [...boxPoints([-7.6, pavement + 0.3], [0, 1.5], [z - 1.2, z + 1.2]), [-1.3, 2.6, -FRONT_M], [1.3, 2.6, -FRONT_M]], anchor: [0.5, 0.3]
      }, { x: 0.04, bottom: 0.03, top: lerp(0.14, 0.2, tall) });
    }
    // Behind the bus: the bus in the lower part of the picture, the road ahead above it
    return frame({
      yaw: lerp(0.07, 0.1, tall), pitch: lerp(-0.2, -0.27, tall), fov: lerp(50, 56, tall),
      points: whole, anchor: [0.5, 0]
    }, { x: lerp(0.2, 0.17, tall), bottom: lerp(0.05, 0.08, tall), top: lerp(long ? 0.2 : 0.26, 0.34, tall) }, 2.4);
  }

  /** The free part of the picture between display and dashboard, minus a margin (as a share of its size). */
  _rect({ x = 0, top = 0, bottom = 0 }) {
    const f = this.free;
    const size = f.top - f.bottom;
    return { left: -1 + x * 2, right: 1 - x * 2, bottom: f.bottom + size * bottom, top: f.top - size * top };
  }

  _camera(dt, bus, cockpit) {
    const cam = this.camera;
    const set = (fov, near) => {
      if (cam.fov !== fov || cam.near !== near || cam.aspect !== this.aspect) {
        Object.assign(cam, { fov, near, aspect: this.aspect });
        cam.updateProjectionMatrix();
      }
    };
    const key = cockpit ? 'cockpit' : 'outside';
    const first = !this.view;
    const jump = first || this.view.key !== key || this.view.cam !== state.cam3d;

    if (cockpit) {
      this.world.cutAway(null, true);
      const service = state.service || state.doorActors.length;
      const yaw = state.lookRight ? -1.2 : service ? -0.95 : -0.07 + clamp(-this.bus.curve * 0.5, -0.26, 0.05);
      const pitch = state.lookRight ? -0.12 : service ? -0.24 : -0.16;
      const k = jump ? 1 : damp(3.4, dt);
      this.look.yaw += (yaw - this.look.yaw) * k;
      this.look.pitch += (pitch - this.look.pitch) * k;
      this.view = { key, cam: state.cam3d };
      // An upright phone needs a wider angle to see the road and the steering wheel.
      set(lerp(64, 80, clamp((1.4 - this.aspect) / 0.7, 0, 1)), 0.12);
      this.bus.tilt.updateWorldMatrix(true, false);
      cam.position.set(-0.5, 2.06, -4.32).applyMatrix4(this.bus.tilt.matrixWorld);
      cam.rotation.set(this.look.pitch, bus.rotation.y + this.look.yaw, 0, 'YXZ');
      return;
    }

    const shot = this._shot();
    if (jump) {
      this.view = { key, cam: state.cam3d, p: [...shot.p], t: [...shot.t], fov: shot.fov };
      this.camYaw = bus.rotation.y;
    }
    const v = this.view;
    const k = damp(shot.rate || 3, dt);
    for (let i = 0; i < 3; i++) {
      v.p[i] += (shot.p[i] - v.p[i]) * k;
      v.t[i] += (shot.t[i] - v.t[i]) * k;
    }
    v.fov += (shot.fov - v.fov) * k;
    const turn = bus.rotation.y - this.camYaw;
    this.camYaw += Math.atan2(Math.sin(turn), Math.cos(turn)) * damp(state.cam3d === 'side' ? 8 : 2.8, dt);
    set(v.fov, 0.5);
    const [s, c] = [Math.sin(this.camYaw), Math.cos(this.camYaw)];
    const world = ([x, y, z]) => new THREE.Vector3(bus.position.x + c * x + s * z, y, bus.position.z - s * x + c * z);
    cam.position.copy(world(v.p));
    cam.up.set(0, 1, 0);
    cam.lookAt(world(v.t));
    // The houses in front of the bus dissolve, so a child sees where they go; coming back they simply stand there.
    const aside = state.cam3d === 'side' ? (state.reversed ? 'L' : 'R') : null;
    this.world.cutAway(aside, first || !aside);
    // Nobody rides through the camera
    this.bikes.forEach((b) => { b.root.visible = b.root.position.distanceTo(cam.position) > 4.2; });
  }

  // ---------------------------------------------------------------- keep it smooth on old tablets

  _watchSpeed(dt) {
    const q = this.quality;
    if (++q.frames <= 0) return;
    q.sum += dt;
    if (q.frames < 90) return;
    const avg = q.sum / q.frames;
    q.frames = 0;
    q.sum = 0;
    if (avg < 1 / 40 || q.level >= 4) return;
    q.level++;
    if (q.level === 1) q.ratio = Math.min(q.ratio, 1.25);
    else if (q.level === 2) {
      this.sky.sun.shadow.mapSize.set(1024, 1024);
      this.sky.sun.shadow.map?.dispose();
      this.sky.sun.shadow.map = null;
      this.gl.shadowMap.type = THREE.PCFShadowMap;
      q.ratio = Math.min(q.ratio, 1);
    } else if (q.level === 3) this.sky.sun.castShadow = false;
    else q.ratio = 0.75;
    q.frames = -30;
    this.resize(this.inset);
  }
}
