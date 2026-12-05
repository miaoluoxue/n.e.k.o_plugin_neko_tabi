// Broom spray, petal wake and speed lines.
import * as THREE from 'three';

const TYPE = { BLOB: 0, DROP: 1, PUFF: 2, STREAK: 3, PETAL: 4, LEAF: 5 };
const SEASON_PETALS = {
  spring: [[0.95, 0.42, 0.66], [0.98, 0.76, 0.87], [0.97, 0.96, 0.90], [0.90, 0.16, 0.46]],
  summer: [[0.98, 0.90, 0.30], [0.99, 0.72, 0.05], [0.97, 0.42, 0.66], [0.66, 0.50, 0.93]],
  autumn: [[0.99, 0.72, 0.05], [0.98, 0.36, 0.05], [0.90, 0.07, 0.03], [0.52, 0.47, 0.20]],
  winter: [[0.97, 0.96, 0.90], [0.80, 0.88, 0.97], [0.92, 0.92, 0.96]],
};

function rand(a = 1, b) { return b === undefined ? Math.random() * a : a + Math.random() * (b - a); }
function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

const VERT = /* glsl */`
  attribute vec4 iPos;
  attribute vec4 iVel;
  attribute vec4 iCol;
  attribute vec4 iMisc;
  uniform vec3 uCamVel;
  varying vec2 vUv;
  varying vec4 vCol;
  varying vec4 vMisc;
  varying float vViewZ;
  varying float vSize;
  varying float vAge;
  varying float vSeed;
  varying vec3 vWorld;

  void main(){
    vec4 mv = viewMatrix * vec4(iPos.xyz, 1.0);
    vec2 uv = position.xy;
    float size = iPos.w;
    vec3 rel = (viewMatrix * vec4(iVel.xyz - uCamVel, 0.0)).xyz;
    float sl = length(rel.xy);
    vec2 axis = sl > 1e-3 ? rel.xy / sl : vec2(0.0, 1.0);
    vec2 perp = vec2(axis.y, -axis.x);
    vec2 off;
    if (iMisc.x < 0.5 || iMisc.x > 3.5) {
      float a = iMisc.x < 0.5 ? iMisc.z * 6.2831853 : 0.0;
      off = vec2(uv.x * cos(a) - uv.y * sin(a), uv.x * sin(a) + uv.y * cos(a)) * size * 0.5;
    } else {
      float len = sl * iVel.w;
      off = perp * uv.x * size * 0.5 + axis * uv.y * (size * 0.5 + len * 0.5);
    }
    mv.xy += off;
    vUv = uv;
    vCol = iCol;
    vMisc = iMisc;
    vViewZ = -mv.z;
    vSize = size;
    vWorld = iPos.xyz;
    vAge = iMisc.w;
    vSeed = iMisc.z;
    gl_Position = projectionMatrix * mv;
  }
`;

const FRAG = /* glsl */`
  varying vec2 vUv;
  varying vec4 vCol;
  varying vec4 vMisc;
  varying float vViewZ;
  varying float vSize;
  varying float vAge;
  varying float vSeed;
  varying vec3 vWorld;

  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uFogColor;
  uniform vec3 uCamPos;
  uniform float uFogDensity;

  float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float vnoise(vec2 p){
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash(i), b = hash(i + vec2(1.0, 0.0));
    float c = hash(i + vec2(0.0, 1.0)), d = hash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  void main(){
    float type = vMisc.x;
    vec2 uv = vUv;
    if (type > 3.5) {
      float a = vSeed * 6.2831853 + vAge * (1.4 + vSeed * 2.2);
      uv = mat2(cos(a), -sin(a), sin(a), cos(a)) * uv * 0.68;
    }
    float r2 = dot(uv, uv);
    float alpha;
    vec3 tint = vCol.rgb;

    if (type < 0.5) {
      alpha = exp(-r2 * 3.2) * (1.0 - smoothstep(0.68, 1.0, r2));
    } else if (type < 1.5) {
      float along = uv.y * 0.5 + 0.5;
      alpha = exp(-uv.x * uv.x * 4.5)
        * smoothstep(0.0, 0.22, along)
        * (0.35 + 0.65 * along)
        * (1.0 - smoothstep(0.62, 1.0, along));
    } else if (type < 2.5) {
      float n = vnoise((uv + 1.0) * 3.4 + vSeed * 9.0);
      float r = sqrt(r2);
      float cloud = smoothstep(1.0, 0.34, r + (n - 0.5) * 0.5);
      float th = atan(uv.y, uv.x);
      float lobes = 0.6 + 0.4 * sin(th * 3.0 + vSeed * 21.0 + vAge * 2.0);
      alpha = cloud * (0.4 + 0.6 * lobes) * smoothstep(0.0, 0.2, r);
    } else if (type < 3.5) {
      alpha = exp(-uv.x * uv.x * 8.0) * max(1.0 - uv.y * uv.y, 0.0);
    } else if (type < 4.5) {
      float y = clamp(uv.y * 0.5 + 0.5, 0.0, 1.0);
      float w = sin(pow(y, 0.7) * 3.1415926) * (0.5 + 0.5 * y);
      float e = abs(uv.x) - w;
      float fw = max(fwidth(e), 0.02);
      alpha = 1.0 - smoothstep(-fw, fw, e);
      tint *= mix(0.76, 1.06, y);
    } else {
      float y = clamp(uv.y * 0.5 + 0.5, 0.0, 1.0);
      float w = sin(y * 3.1415926) * 0.74;
      float e = abs(uv.x) - w;
      float fw = max(fwidth(e), 0.025);
      alpha = 1.0 - smoothstep(-fw, fw, e);
      tint *= mix(0.72, 1.0, y) * (1.0 - 0.22 * smoothstep(0.0, 0.06, abs(uv.x)));
    }

    alpha *= vCol.a;
    alpha *= smoothstep(0.28, 0.7 + vSize * 1.1, vViewZ);
    if (alpha < 0.004) discard;

    vec3 col = tint;
    if (type > 3.5) {
      float ndl = max(dot(normalize(vec3(0.32, 0.78, 0.54)), uSunDir), 0.0);
      col *= 0.62 + 0.55 * ndl;
      col *= uSunColor;
    } else {
      col = mix(col, col * uSunColor, 0.28);
    }

    float dist = length(uCamPos - vWorld);
    float fog = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
    col = mix(col, uFogColor, fog);

    gl_FragColor = vec4(col * alpha, alpha * (1.0 - clamp(vMisc.y, 0.0, 1.0)));

    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export class BroomFX {
  constructor(scene, { max = 2200 } = {}) {
    this.scene = scene;
    this.max = max;
    this.cursor = 0;
    this.time = 0;
    this.density = 1;
    this.acc = { drop: 0, blob: 0, mist: 0, spindrift: 0, petal: 0, leaf: 0, dust: 0, pebble: 0, streak: 0 };

    this.parts = Array.from({ length: max }, () => ({
      on: false, type: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0,
      life: 0, age: 0, max: 1, size: 1, grow: 0,
      drag: 0, grav: 0, buoy: 0, stretch: 0, add: 0, floor: -1e9,
      seed: Math.random(), r: 1, g: 1, b: 1, a: 1,
      sway: 0, swayHz: 0,
    }));

    const plane = new THREE.PlaneGeometry(2, 2);
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = plane.index;
    geo.setAttribute('position', plane.getAttribute('position'));
    this.iPos = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.iVel = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.iCol = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.iMisc = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('iPos', this.iPos);
    geo.setAttribute('iVel', this.iVel);
    geo.setAttribute('iCol', this.iCol);
    geo.setAttribute('iMisc', this.iMisc);
    geo.instanceCount = 0;
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e7);

    this.uniforms = {
      uCamVel: { value: new THREE.Vector3() },
      uCamPos: { value: new THREE.Vector3() },
      uSunDir: { value: new THREE.Vector3(0.4, 0.8, 0.35).normalize() },
      uSunColor: { value: new THREE.Color(0xfff1d6) },
      uFogColor: { value: new THREE.Color(0xcfe2e8) },
      uFogDensity: { value: 0.0008 },
    };

    this.material = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: this.uniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.OneFactor,
      blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
      toneMapped: true,
    });

    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 12;
    this.mesh.visible = false;
    scene.add(this.mesh);

    this.lastCam = new THREE.Vector3();
    this.hasCam = false;
    this._dir = new THREE.Vector3();
  }

  setQuality(level) {
    this.density = level === 'low' ? 0.45 : level === 'med' ? 0.75 : 1;
  }

  spawn(type, x, y, z, vx, vy, vz, opts = {}) {
    const p = this.parts[this.cursor];
    this.cursor = (this.cursor + 1) % this.max;
    const life = opts.life ?? 1;
    p.on = true;
    p.type = type;
    p.x = x; p.y = y; p.z = z;
    p.vx = vx; p.vy = vy; p.vz = vz;
    p.age = 0;
    p.life = life;
    p.max = life;
    p.size = opts.size ?? 0.2;
    p.grow = opts.grow ?? 0;
    p.drag = opts.drag ?? 0.4;
    p.grav = opts.grav ?? 0;
    p.buoy = opts.buoy ?? 0;
    p.stretch = opts.stretch ?? 0;
    p.add = opts.add ?? 0;
    p.floor = opts.floor ?? -1e9;
    p.seed = Math.random();
    p.r = opts.r ?? 1; p.g = opts.g ?? 1; p.b = opts.b ?? 1;
    p.a = opts.a ?? 1;
    p.sway = opts.sway ?? 0;
    p.swayHz = opts.swayHz ?? 1;
  }

  emit(dt, key, rate) {
    if (rate <= 0) return 0;
    this.acc[key] += rate * this.density * dt;
    const n = Math.min(48, Math.floor(this.acc[key]));
    this.acc[key] -= n;
    return n;
  }

  petalColor(season) {
    const list = SEASON_PETALS[season] || SEASON_PETALS.spring;
    return list[(Math.random() * list.length) | 0];
  }

  update(dt, G) {
    if (!this.mesh) return;
    dt = Math.min(Math.max(dt, 0.001), 0.05);
    this.time += dt;

    const cam = G.world3d?.camera;
    if (cam) {
      if (!this.hasCam) {
        this.lastCam.copy(cam.position);
        this.hasCam = true;
      }
      this.uniforms.uCamVel.value.copy(cam.position).sub(this.lastCam).divideScalar(dt);
      this.lastCam.copy(cam.position);
      this.uniforms.uCamPos.value.copy(cam.position);
    }
    this.updateLight(G);
    this.stepParticles(dt);

    const p = G.player?.pos;
    if (p && G.player.flying) this.emitWake(dt, G, p);

    this.flush();
  }

  updateLight(G) {
    const scene = this.scene;
    const fog = scene.fog;
    if (fog) {
      this.uniforms.uFogColor.value.copy(fog.color);
      const far = fog.isFogExp2 ? 1 / Math.max(fog.density, 1e-5) : fog.far || 1800;
      this.uniforms.uFogDensity.value = clamp(1.35 / far, 0.00025, 0.02);
    }

    const sun = G.world3d?.sun;
    if (sun) {
      this._dir.copy(sun.position).sub(sun.target.position).normalize();
      if (this._dir.lengthSq() < 0.1) this._dir.set(0.4, 0.8, 0.35);
      this.uniforms.uSunDir.value.copy(this._dir);
      this.uniforms.uSunColor.value.copy(sun.color);
      return;
    }

    const hours = (G.time?.secondsOfDay ?? 43200) / 3600;
    const dayT = clamp((hours - 6) / 12, 0, 1);
    const elev = Math.sin(Math.PI * dayT);
    this._dir.set(Math.cos(Math.PI * dayT) * 0.8, Math.max(0.08, elev), 0.42).normalize();
    this.uniforms.uSunDir.value.copy(this._dir);
    const warm = clamp(1 - elev * 1.5, 0, 0.45);
    this.uniforms.uSunColor.value.setRGB(1, 0.93 - warm * 0.15, 0.82 - warm * 0.3);
  }

  stepParticles(dt) {
    for (let i = 0; i < this.max; i++) {
      const p = this.parts[i];
      if (!p.on) continue;
      p.life -= dt;
      if (p.life <= 0) { p.on = false; continue; }
      p.age += dt;
      if (p.sway) {
        p.vx += Math.sin(p.age * p.swayHz * 6.283 + p.seed * 6.283) * p.sway * dt;
        p.vz += Math.cos(p.age * p.swayHz * 5.03 + p.seed * 5.71) * p.sway * 0.7 * dt;
      }
      p.vy += (p.buoy - p.grav) * dt;
      const d = Math.exp(-p.drag * dt);
      p.vx *= d; p.vy *= d; p.vz *= d;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.y < p.floor) { p.on = false; continue; }
      p.size += p.grow * dt;
    }
  }

  emitWake(dt, G, p) {
    const speed = G.world3d?.playerSpeed ?? 0;
    if (speed < 1.2) return;
    const ground = G.world?.heightAt?.(p.x, p.z) ?? 0;
    const water = G.world?.isWater?.(p.x, p.z) ?? false;
    const surfaceY = water ? 0 : ground;
    const alt = p.y - surfaceY;
    if (alt > 14) return;

    const yaw = G.player.yaw || 0;
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    const rx = Math.cos(yaw);
    const rz = -Math.sin(yaw);
    const pvx = G.player.vel?.x ?? 0;
    const pvy = G.player.vel?.y ?? 0;
    const pvz = G.player.vel?.z ?? 0;
    const sf = clamp((speed - 2) / 20, 0, 1);
    const behind = () => rand(0.3, 1.7) + speed * 0.035;

    if (water) {
      const dropN = this.emit(dt, 'drop', 80 + 230 * sf);
      for (let i = 0; i < dropN; i++) {
        const lat = rand(-0.45, 0.45);
        const back = behind();
        const x = p.x + rx * lat - fx * back;
        const z = p.z + rz * lat - fz * back;
        this.spawn(TYPE.DROP, x, 0.05 + rand(0, 0.22), z,
          pvx * 0.18 + rx * rand(-1.4, 1.4) + fx * rand(0.2, 1.6),
          rand(1.6, 4.8) * (0.5 + 0.5 * sf) + Math.max(0, pvy * 0.12),
          pvz * 0.18 + rz * rand(-1.4, 1.4) + fz * rand(0.2, 1.6),
          {
            life: rand(0.55, 1.15), size: rand(0.035, 0.09), stretch: rand(0.02, 0.045),
            grav: 7.4, drag: 0.7, floor: 0.02, a: rand(0.35, 0.72),
            r: 0.72, g: 0.92, b: 1, add: 0.08,
          });
      }

      const blobN = this.emit(dt, 'blob', 16 + 54 * sf);
      for (let i = 0; i < blobN; i++) {
        const lat = rand(-0.7, 0.7);
        const back = behind() + rand(0, 0.8);
        this.spawn(TYPE.BLOB, p.x + rx * lat - fx * back, 0.06 + rand(0, 0.16), p.z + rz * lat - fz * back,
          pvx * 0.3 + rand(-0.4, 0.4), rand(0.3, 1.4), pvz * 0.3 + rand(-0.4, 0.4),
          {
            life: rand(0.3, 0.65), size: rand(0.13, 0.4), grow: rand(0.35, 0.9),
            drag: 1.9, grav: 0.2, buoy: 0.25, floor: 0.03, a: rand(0.1, 0.28),
            r: 0.86, g: 0.97, b: 1, add: 0.04,
          });
      }

      const mistN = this.emit(dt, 'mist', 10 + 36 * sf);
      for (let i = 0; i < mistN; i++) {
        const lat = rand(-1.2, 1.2);
        const back = behind() + rand(0, 1.4);
        this.spawn(TYPE.PUFF, p.x + rx * lat - fx * back, 0.12 + rand(0, 0.4), p.z + rz * lat - fz * back,
          pvx * 0.22 + rx * rand(-0.6, 0.6), rand(0.45, 1.1), pvz * 0.22 + rz * rand(-0.6, 0.6),
          {
            life: rand(0.75, 1.5), size: rand(0.32, 0.85), grow: rand(0.35, 0.85),
            drag: 2.4, buoy: 0.3, a: rand(0.02, 0.05), r: 0.82, g: 0.93, b: 1, add: 0.1,
          });
      }

      if (speed > 7) {
        const spinN = this.emit(dt, 'spindrift', (speed - 7) * 20);
        for (let i = 0; i < spinN; i++) {
          const side = Math.random() < 0.5 ? -1 : 1;
          const lat = rand(0.3, 1.2) * side;
          const back = behind();
          this.spawn(TYPE.STREAK, p.x + rx * lat - fx * back, 0.08 + rand(0, 0.35), p.z + rz * lat - fz * back,
            pvx * 0.4 + rx * side * rand(2, 6), rand(0.6, 2.2), pvz * 0.4 + rz * side * rand(2, 6),
            {
              life: rand(0.22, 0.5), size: rand(0.03, 0.07), stretch: rand(0.05, 0.11),
              drag: 1.1, grav: 2.2, floor: 0, a: rand(0.12, 0.3), r: 0.85, g: 0.97, b: 1, add: 0.25,
            });
        }
      }
    } else {
      const kind = G.world?.surfaceAt?.(p.x, p.z) || 'grass';
      const y0 = ground + 0.06;
      const petal = this.petalColor(G.time?.season);

      if (kind === 'meadow' || kind === 'home' || kind === 'forest') {
        const petalN = this.emit(dt, 'petal', kind === 'meadow' ? 36 + 70 * sf : kind === 'home' ? 20 + 42 * sf : 16 + 34 * sf);
        for (let i = 0; i < petalN; i++) {
          const lat = rand(-1.5, 1.5);
          const back = behind() + rand(0, 1.2);
          const c = Math.random() < 0.35 ? this.petalColor(G.time?.season) : petal;
          this.spawn(TYPE.PETAL, p.x + rx * lat - fx * back, y0 + rand(0, 0.5), p.z + rz * lat - fz * back,
            pvx * 0.35 + rand(-1.6, 1.6), rand(1.2, 3.6) * (0.6 + 0.4 * sf), pvz * 0.35 + rand(-1.6, 1.6),
            {
              life: rand(1.6, 3.2), size: rand(0.12, 0.26), drag: 1.5, grav: 0.9, floor: y0 - 0.02,
              sway: rand(1.2, 3.2), swayHz: rand(0.5, 1.4), a: rand(0.7, 0.95),
              r: c[0], g: c[1], b: c[2], add: 0,
            });
        }
        const leafN = this.emit(dt, 'leaf', kind === 'forest' ? 36 + 52 * sf : 8 + 14 * sf);
        for (let i = 0; i < leafN; i++) {
          const lat = rand(-1.6, 1.6);
          const back = behind() + rand(0, 1.4);
          this.spawn(TYPE.LEAF, p.x + rx * lat - fx * back, y0 + rand(0.2, 0.9), p.z + rz * lat - fz * back,
            pvx * 0.3 + rand(-1.2, 1.2), rand(1.0, 3.0), pvz * 0.3 + rand(-1.2, 1.2),
            {
              life: rand(1.8, 3.4), size: rand(0.14, 0.3), drag: 1.2, grav: 1.5, floor: y0 - 0.02,
              sway: rand(0.8, 2.2), swayHz: rand(0.4, 1.0), a: rand(0.7, 0.95),
              r: 0.29, g: 0.5, b: 0.23, add: 0,
            });
        }
      } else if (kind === 'rock') {
        const dustN = this.emit(dt, 'dust', 24 + 44 * sf);
        for (let i = 0; i < dustN; i++) {
          const lat = rand(-1.5, 1.5);
          const back = behind();
          this.spawn(TYPE.PUFF, p.x + rx * lat - fx * back, y0 + rand(0, 0.3), p.z + rz * lat - fz * back,
            pvx * 0.3 + rand(-0.9, 0.9), rand(0.4, 1.6), pvz * 0.3 + rand(-0.9, 0.9),
            {
              life: rand(0.7, 1.6), size: rand(0.4, 1.1), grow: rand(0.9, 1.8),
              drag: 2.2, buoy: 0.3, a: rand(0.08, 0.2), r: 0.57, g: 0.52, b: 0.44, add: 0.05,
            });
        }
        const pebN = this.emit(dt, 'pebble', 4 + 10 * sf);
        for (let i = 0; i < pebN; i++) {
          const lat = rand(-0.9, 0.9);
          const back = behind() * 0.6;
          this.spawn(TYPE.BLOB, p.x + rx * lat - fx * back, y0 + rand(0, 0.2), p.z + rz * lat - fz * back,
            pvx * 0.3 + rand(-2.4, 2.4), rand(1.8, 4.2), pvz * 0.3 + rand(-2.4, 2.4),
            {
              life: rand(0.5, 1.0), size: rand(0.04, 0.1), drag: 0.4, grav: 9,
              floor: y0 - 0.03, a: 0.95, r: 0.48, g: 0.46, b: 0.43, add: 0,
            });
        }
      } else {
        const dustN = this.emit(dt, 'dust', 16 + 30 * sf);
        for (let i = 0; i < dustN; i++) {
          const lat = rand(-1.2, 1.2);
          const back = behind();
          this.spawn(TYPE.PUFF, p.x + rx * lat - fx * back, y0 + rand(0, 0.35), p.z + rz * lat - fz * back,
            pvx * 0.25 + rand(-0.8, 0.8), rand(0.3, 1.2), pvz * 0.25 + rand(-0.8, 0.8),
            {
              life: rand(0.6, 1.3), size: rand(0.3, 0.9), grow: rand(0.7, 1.4),
              drag: 2.0, buoy: 0.2, a: rand(0.05, 0.13), r: 0.62, g: 0.57, b: 0.46, add: 0.04,
            });
        }
      }
    }

    if (speed > 12) {
      const streakN = this.emit(dt, 'streak', Math.min(40, (speed - 12) * 3.2));
      for (let i = 0; i < streakN; i++) {
        this.spawn(TYPE.STREAK,
          p.x + rand(-3.5, 3.5) + fx * rand(-2, 4),
          p.y + rand(-1.4, 1.6),
          p.z + rand(-3.5, 3.5) + fz * rand(-2, 4),
          pvx * 0.15, pvy * 0.15, pvz * 0.15,
          {
            life: rand(0.18, 0.36), size: rand(0.03, 0.06), stretch: rand(0.02, 0.05),
            drag: 0.2, a: rand(0.12, 0.3), r: 1, g: 0.98, b: 0.92, add: 0.35,
          });
      }
    }
  }

  flush() {
    const pos = this.iPos.array;
    const vel = this.iVel.array;
    const col = this.iCol.array;
    const misc = this.iMisc.array;
    let n = 0;
    for (let i = 0; i < this.max; i++) {
      const p = this.parts[i];
      if (!p.on) continue;
      const o = n * 4;
      pos[o] = p.x; pos[o + 1] = p.y; pos[o + 2] = p.z; pos[o + 3] = p.size;
      vel[o] = p.vx; vel[o + 1] = p.vy; vel[o + 2] = p.vz; vel[o + 3] = p.stretch;
      col[o] = p.r; col[o + 1] = p.g; col[o + 2] = p.b; col[o + 3] = p.a;
      misc[o] = p.type; misc[o + 1] = p.add; misc[o + 2] = p.seed; misc[o + 3] = 1 - p.life / p.max;
      n++;
    }
    this.mesh.geometry.instanceCount = n;
    this.mesh.visible = n > 0;
    if (n > 0) {
      this.iPos.needsUpdate = true;
      this.iVel.needsUpdate = true;
      this.iCol.needsUpdate = true;
      this.iMisc.needsUpdate = true;
    }
  }
}
