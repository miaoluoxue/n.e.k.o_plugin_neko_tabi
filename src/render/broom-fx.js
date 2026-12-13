// Broom wake, petals and spray for Nekotabi.
import { presentationTime } from '../photo/photo.js';
import * as THREE from 'three';
import { VortexWake } from './broom-vortex.js';
import { wakeDrive } from './broom-air-trail.js';

const SUN_DIM = {
  drizzle: 0.72, rain: 0.5, storm: 0.34, fog: 0.6, cloudy: 0.8,
  overcast: 0.74, snow: 0.65, blizzard: 0.42, wind: 0.9,
};
const ZERO = new THREE.Vector3();
const KIND = { PETAL: 0, LEAF: 1, PEBBLE: 2 };
const SPR = { BLOB: 0, DROP: 1, PUFF: 2, STREAK: 3 };
const SURF = { NONE: 0, WATER: 1, FLOWERS: 2, GRASS: 3, ROCK: 4, SAND: 5 };

const rand = (a = 1, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

const PAL = {
  straw: [0.52, 0.47, 0.20],
  leaf: [0.20, 0.36, 0.08],
  sand: [0.62, 0.55, 0.42],
  rock: [0.25, 0.245, 0.25],
  earth: [0.44, 0.38, 0.29],
  sandDust: [0.84, 0.76, 0.58],
  dust: [0.66, 0.60, 0.52],
  sandGrit: [0.70, 0.62, 0.46],
  rockGrit: [0.34, 0.33, 0.33],
  earthGrit: [0.50, 0.44, 0.34],

  pinkA: [0.90, 0.16, 0.46], pinkB: [0.97, 0.42, 0.66], pinkC: [0.97, 0.76, 0.87], white: [0.97, 0.96, 0.90],
  lavA: [0.42, 0.26, 0.82], lavB: [0.66, 0.50, 0.93], red: [0.90, 0.07, 0.035], orange: [0.98, 0.36, 0.05],
  gold: [0.99, 0.72, 0.05], lemon: [0.98, 0.90, 0.30], blue: [0.16, 0.36, 0.92],
};

function pick(out, p, rx, rz, lat, back, lead = 0) {
  const lx = rand(-1, 1) * lat, bx = -rand(0, 1) * back + 1.5 + lead;
  out[0] = p.x + rx * lx + rz * bx;
  out[1] = p.z + rz * lx - rx * bx;
  return out;
}

function petalColor(s, r) {
  if (s < 0.42) return r < 0.42 ? PAL.pinkA : r < 0.76 ? PAL.pinkB : r < 0.90 ? PAL.pinkC : PAL.white;
  if (s < 0.60) return r < 0.62 ? PAL.white : r < 0.80 ? PAL.lemon : r < 0.92 ? PAL.pinkC : PAL.gold;
  if (s < 0.78) return r < 0.48 ? PAL.lavA : r < 0.80 ? PAL.lavB : r < 0.90 ? PAL.blue : PAL.white;
  if (s < 0.90) return r < 0.6 ? PAL.gold : r < 0.85 ? PAL.lemon : r < 0.94 ? PAL.white : PAL.orange;
  return r < 0.66 ? PAL.red : r < 0.84 ? PAL.orange : r < 0.93 ? PAL.pinkA : PAL.white;
}

const FRAG_HEAD = /* glsl */`
  varying vec2 vUv;
  varying vec4 vCol;
  varying vec4 vMisc;
  varying float vViewZ;
  varying float vSize;
  varying vec3 vWorld;
  uniform sampler2D tDepth;
  uniform vec3 uCamPos;
  uniform vec3 uFogColor;
  uniform float uFogDensity;
  float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
  float vnoise(vec2 p){
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash12(i), b = hash12(i + vec2(1.0, 0.0));
    float c = hash12(i + vec2(0.0, 1.0)), d = hash12(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }
  vec3 applyFog(vec3 col, vec3 w){
    float d = length(uCamPos - w);
    return mix(col, uFogColor, 1.0 - exp(-uFogDensity * uFogDensity * d * d));
  }
`;

class Flakes {
  constructor(max = 6500) {
    this.max = max;
    this.count = 0;
    this.pos = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.quat = new Float32Array(max * 4);
    this.spin = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max);
    this.size = new Float32Array(max);
    this.kind = new Uint8Array(max);
    this.state = new Uint8Array(max);
    this.seed = new Float32Array(max);
    this.aspect = new Float32Array(max);
    this.lit = new Float32Array(max);

    const W = 2, L = 4;
    const p = [], idx = [];
    for (let j = 0; j <= L; j++) for (let i = 0; i <= W; i++) p.push((i / W) * 2 - 1, (j / L) * 2 - 1, 0);
    for (let j = 0; j < L; j++) for (let i = 0; i < W; i++) {
      const a = j * (W + 1) + i, b = a + 1, c = a + W + 1, d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(p), 3));
    g.setIndex(idx);
    const mk = (n) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(max * n), n); a.setUsage(THREE.DynamicDrawUsage); return a; };
    this.aPos = mk(4); this.aQuat = mk(4); this.aCol = mk(4); this.aMisc = mk(4);
    g.setAttribute('iPos', this.aPos); g.setAttribute('iQuat', this.aQuat); g.setAttribute('iCol', this.aCol); g.setAttribute('iMisc', this.aMisc);
    g.instanceCount = 0;
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e7);
    this.geo = g;
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uSunDir: { value: new THREE.Vector3(0.4, 0.8, 0.35).normalize() },
        uSunColor: { value: new THREE.Color(0xfff1d6) },
        uAmbSky: { value: new THREE.Color(0x8fb6dd) },
        uAmbGround: { value: new THREE.Color(0x30301e) },
        uCamPos: { value: new THREE.Vector3() },
        uFogColor: { value: new THREE.Color(0xcfe2e8) },
        uFogDensity: { value: 0.0008 },
      },
      vertexShader: /* glsl */`
        precision highp float;
        attribute vec4 iPos, iQuat, iCol, iMisc;
        varying vec2 vUv;
        varying vec3 vN;
        varying vec3 vWorld;
        varying vec4 vCol;
        varying vec4 vMisc;
        varying float vViewZ;
        varying float vSize;
        vec3 rot(vec3 v, vec4 q){ return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
        void main(){
          vec2 uv = position.xy;
          float size = iPos.w, kind = iMisc.x;
          vec3 P, n;
          if (kind > 1.5){
            vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
            vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
            float a = iMisc.z * 6.2831853;
            vec2 r = vec2(uv.x * cos(a) - uv.y * sin(a), uv.x * sin(a) + uv.y * cos(a));
            P = iPos.xyz + (right * r.x + up * r.y * iMisc.y) * size * 0.5;
            n = normalize(cameraPosition - P);
          } else {
            float cup = kind < 0.5 ? 0.42 : 0.16;
            float curl = (iMisc.z - 0.5) * 0.9;
            vec3 lp = vec3(uv.x * 0.5 * iMisc.y, uv.y * 0.5, cup * (uv.x * uv.x) * iMisc.y * 0.5 + curl * uv.y * uv.y * 0.22) * size;
            vec3 ln = normalize(vec3(-2.0 * cup * uv.x, -curl * uv.y * 0.9, 1.0));
            P = iPos.xyz + rot(lp, iQuat);
            n = rot(ln, iQuat);
          }
          vUv = uv; vN = n; vWorld = P; vCol = iCol; vMisc = iMisc;
          vSize = size;
          vViewZ = -(viewMatrix * vec4(P, 1.0)).z;
          vCol.a *= smoothstep(0.30, 1.10, distance(iPos.xyz, cameraPosition));
          gl_Position = projectionMatrix * viewMatrix * vec4(P, 1.0);
        }
      `,
      fragmentShader: /* glsl */`
        precision highp float;
        ${FRAG_HEAD}
        varying vec3 vN;
        uniform vec3 uSunDir, uSunColor, uAmbSky, uAmbGround;
        void main(){
          float kind = vMisc.x;
          vec3 V = normalize(uCamPos - vWorld);
          vec3 N = normalize(vN);
          vec3 alb = vCol.rgb;
          float alpha;
          float thin = 1.0;
          if (kind < 0.5){
            float y = clamp(vUv.y * 0.5 + 0.5, 0.0, 1.0);
            float w = sin(pow(y, 0.72) * 3.14159) * (0.50 + 0.50 * y);
            w *= 1.0 - 0.22 * smoothstep(0.82, 1.0, y) * (0.5 + 0.5 * cos(vUv.x * 11.0));
            float e = abs(vUv.x) - w;
            float fw = max(fwidth(e), 0.02);
            alpha = 1.0 - smoothstep(-fw, fw, e);
            alb *= mix(0.74, 1.08, y);
            alb *= 0.93 + 0.09 * cos(vUv.x * 16.0);
          } else if (kind < 1.5){
            float y = clamp(vUv.y * 0.5 + 0.5, 0.0, 1.0);
            float w = sin(y * 3.14159) * 0.82;
            float e = abs(vUv.x) - w;
            float fw = max(fwidth(e), 0.03);
            alpha = 1.0 - smoothstep(-fw, fw, e);
            alb *= 0.85 + 0.25 * y;
          } else {
            float a = atan(vUv.y, vUv.x);
            float r = length(vUv);
            float edge = 0.80 + 0.14 * sin(a * 3.0 + vMisc.z * 30.0) + 0.06 * sin(a * 7.0 + vMisc.z * 70.0);
            float fw = max(fwidth(r), 0.03);
            alpha = 1.0 - smoothstep(edge - fw, edge + fw, r);
            vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), V));
            vec3 up = cross(V, right);
            float z = sqrt(max(1.0 - r * r / (edge * edge), 0.0));
            N = normalize(right * vUv.x + up * vUv.y + V * z);
            thin = 0.0;
            alb *= 0.8 + 0.4 * hash12(floor(vUv * 5.0) + vMisc.z * 91.0);
          }
          alpha *= vCol.a;
          if (alpha < 0.02) discard;
          if (thin > 0.5 && dot(N, V) < 0.0) N = -N;
          float sun = vMisc.w;
          float ndl = dot(N, uSunDir);
          float dif = thin > 0.5 ? clamp(ndl * 0.5 + 0.5, 0.0, 1.0) : clamp(ndl, 0.0, 1.0);
          float back = thin * pow(clamp(dot(V, -uSunDir) * 0.5 + 0.5, 0.0, 1.0), 3.0) * (kind < 0.5 ? 1.0 : 0.6);
          vec3 col = alb * uSunColor * (dif + back * 0.95) * sun;
          col += alb * mix(uAmbGround, uAmbSky, N.y * 0.5 + 0.5) * (thin > 0.5 ? 1.15 : 0.9);
          col = applyFog(col, vWorld);
          gl_FragColor = vec4(col, alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      side: THREE.DoubleSide,
      transparent: true,
      depthWrite: false,
    });
    this.mesh = new THREE.Mesh(g, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 20;
  }

  spawn(x, y, z, vx, vy, vz, kind, size, r, g, b, life, lit = 1, aspect = 0.6) {
    if (this.count >= this.max) return -1;
    const i = this.count++;
    const i3 = i * 3, i4 = i * 4;
    this.pos[i3] = x; this.pos[i3 + 1] = y; this.pos[i3 + 2] = z;
    this.vel[i3] = vx; this.vel[i3 + 1] = vy; this.vel[i3 + 2] = vz;
    const u1 = Math.random(), u2 = Math.random() * 6.2831853, u3 = Math.random() * 6.2831853;
    const a = Math.sqrt(1 - u1), b2 = Math.sqrt(u1);
    this.quat[i4] = a * Math.sin(u2); this.quat[i4 + 1] = a * Math.cos(u2); this.quat[i4 + 2] = b2 * Math.sin(u3); this.quat[i4 + 3] = b2 * Math.cos(u3);
    const sp = kind === KIND.PEBBLE ? 9 : 7;
    this.spin[i3] = (Math.random() - 0.5) * sp; this.spin[i3 + 1] = (Math.random() - 0.5) * sp; this.spin[i3 + 2] = (Math.random() - 0.5) * sp;
    this.col[i3] = r; this.col[i3 + 1] = g; this.col[i3 + 2] = b;
    this.life[i] = 0; this.maxLife[i] = life; this.size[i] = size; this.kind[i] = kind; this.state[i] = 0;
    this.seed[i] = Math.random(); this.aspect[i] = aspect; this.lit[i] = lit;
    return i;
  }

  _kill(i) {
    const j = --this.count;
    if (i === j) return;
    const i3 = i * 3, j3 = j * 3, i4 = i * 4, j4 = j * 4;
    for (let k = 0; k < 3; k++) { this.pos[i3 + k] = this.pos[j3 + k]; this.vel[i3 + k] = this.vel[j3 + k]; this.spin[i3 + k] = this.spin[j3 + k]; this.col[i3 + k] = this.col[j3 + k]; }
    for (let k = 0; k < 4; k++) this.quat[i4 + k] = this.quat[j4 + k];
    this.life[i] = this.life[j]; this.maxLife[i] = this.maxLife[j]; this.size[i] = this.size[j]; this.kind[i] = this.kind[j];
    this.state[i] = this.state[j]; this.seed[i] = this.seed[j]; this.aspect[i] = this.aspect[j]; this.lit[i] = this.lit[j];
  }

  update(dt, env) {
    const { pos, vel, quat, spin, life, maxLife, kind, state, seed } = this;
    const w = env._w || (env._w = [0, 0, 0]);
    const wk = env._wk || (env._wk = [0, 0, 0, 0]);
    for (let i = 0; i < this.count; i++) {
      life[i] += dt;
      if (life[i] >= maxLife[i]) { this._kill(i); i--; continue; }
      if (state[i]) continue;
      const i3 = i * 3, i4 = i * 4, k = kind[i];
      let x = pos[i3], y = pos[i3 + 1], z = pos[i3 + 2];
      let vx = vel[i3], vy = vel[i3 + 1], vz = vel[i3 + 2];
      env.wind(x, y, z, w);
      const ws = env.wake(x, y, z, wk);
      const open = 1 - wk[3];
      let ax, ay, az, drag, grav;
      if (k === KIND.PEBBLE) {
        ax = w[0] * open + wk[0]; ay = w[1] * open + wk[1]; az = w[2] * open + wk[2];
        drag = 0.35 + Math.min(ws, 14) * 0.06; grav = 9.8;
      } else {
        const sd = seed[i], h1 = (sd * 7.31) % 1, h2 = (sd * 13.7) % 1, h3 = (sd * 29.3) % 1;
        const grip = 0.94 + 0.08 * h3;
        ax = w[0] * open + wk[0] * grip; ay = w[1] * open + wk[1] * grip; az = w[2] * open + wk[2] * grip;
        const s = sd * 50, l = life[i], f1 = 4.4 + 5.2 * h2;
        const tb = (0.45 + Math.min(ws, 14) * 0.10) * (0.45 + 1.35 * h1);
        const lift = k === KIND.PETAL ? Math.min(ws, 14) * 0.55 + 0.9 : Math.min(ws, 14) * 0.2;
        ax += Math.sin(s + l * f1) * tb; az += Math.cos(s * 1.3 + l * f1 * 0.81) * tb; ay += Math.sin(s * 0.7 + l * f1 * 1.38) * tb * 0.6 + lift;
        if (k === KIND.LEAF) { drag = 9 + 9 * h1; grav = 12; } else { drag = 9 + 14 * Math.pow(sd, 1.4); grav = 4.5 + 2.5 * h2; }
      }
      const e = 1 - Math.exp(-drag * dt);
      vx += (ax - vx) * e; vy += (ay - vy) * e; vz += (az - vz) * e;
      vy -= grav * dt;
      x += vx * dt; y += vy * dt; z += vz * dt;
      const rel = Math.min(Math.hypot(vx - w[0], vy - w[1], vz - w[2]) * 0.22 + 0.35, 3.5);
      const ox = spin[i3] * rel * dt * 0.5, oy = spin[i3 + 1] * rel * dt * 0.5, oz = spin[i3 + 2] * rel * dt * 0.5;
      const qx = quat[i4], qy = quat[i4 + 1], qz = quat[i4 + 2], qw = quat[i4 + 3];
      let nxq = qx + ox * qw + oy * qz - oz * qy;
      let nyq = qy - ox * qz + oy * qw + oz * qx;
      let nzq = qz + ox * qy - oy * qx + oz * qw;
      let nwq = qw - ox * qx - oy * qy - oz * qz;
      const nl = 1 / Math.sqrt(nxq * nxq + nyq * nyq + nzq * nzq + nwq * nwq);
      quat[i4] = nxq * nl; quat[i4 + 1] = nyq * nl; quat[i4 + 2] = nzq * nl; quat[i4 + 3] = nwq * nl;
      const gy = env.surface(x, z);
      if (gy - y > 1.2) {
        x -= vx * dt * 1.5; z -= vz * dt * 1.5;
        vx *= -0.35; vz *= -0.35;
      } else if (y < gy + 0.03) {
        if (k === KIND.PEBBLE && vy < -2.5 && gy > 0.3) {
          y = gy + 0.03; vy = -vy * 0.32; vx *= 0.55; vz *= 0.55;
        } else if (gy <= 0.3 && k === KIND.PEBBLE) {
          this._kill(i); i--; continue;
        } else if (ws > 2.5 && k !== KIND.PEBBLE) {
          y = gy + 0.04 + Math.random() * 0.05;
          if (vy < 0) vy = -vy * 0.25 + ws * 0.05;
          const jk = 1.2 + ws * 0.22;
          vx += (Math.random() - 0.5) * jk; vz += (Math.random() - 0.5) * jk;
        } else {
          y = gy + 0.03; state[i] = 1; vx = vy = vz = 0;
          maxLife[i] = Math.min(maxLife[i], life[i] + 2.2);
        }
      }
      pos[i3] = x; pos[i3 + 1] = y; pos[i3 + 2] = z;
      vel[i3] = vx; vel[i3 + 1] = vy; vel[i3 + 2] = vz;
    }
    this._upload();
  }

  _upload() {
    const n = this.count;
    const P = this.aPos.array, Q = this.aQuat.array, C = this.aCol.array, M = this.aMisc.array;
    for (let i = 0; i < n; i++) {
      const i3 = i * 3, i4 = i * 4;
      const l = this.life[i], ml = this.maxLife[i];
      const fadeIn = Math.min(1, l * 9), fadeOut = Math.min(1, (ml - l) * (this.state[i] ? 0.6 : 1.4));
      P[i4] = this.pos[i3]; P[i4 + 1] = this.pos[i3 + 1]; P[i4 + 2] = this.pos[i3 + 2];
      P[i4 + 3] = this.size[i] * (0.4 + 0.6 * fadeIn);
      Q[i4] = this.quat[i4]; Q[i4 + 1] = this.quat[i4 + 1]; Q[i4 + 2] = this.quat[i4 + 2]; Q[i4 + 3] = this.quat[i4 + 3];
      C[i4] = this.col[i3]; C[i4 + 1] = this.col[i3 + 1]; C[i4 + 2] = this.col[i3 + 2]; C[i4 + 3] = fadeOut;
      M[i4] = this.kind[i]; M[i4 + 1] = this.aspect[i]; M[i4 + 2] = this.seed[i]; M[i4 + 3] = this.lit[i];
    }
    this.aPos.needsUpdate = this.aQuat.needsUpdate = this.aCol.needsUpdate = this.aMisc.needsUpdate = true;
    this.geo.instanceCount = n;
    this.mesh.visible = n > 0;
  }
}

class Sprites {
  constructor(max = 4200) {
    this.max = max;
    this.count = 0;
    this.pos = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max);
    this.size0 = new Float32Array(max);
    this.size1 = new Float32Array(max);
    this.alpha = new Float32Array(max);
    this.type = new Uint8Array(max);
    this.grav = new Float32Array(max);
    this.drag = new Float32Array(max);
    this.stretch = new Float32Array(max);
    this.add = new Float32Array(max);
    this.seed = new Float32Array(max);
    this.windK = new Float32Array(max);
    this.wakeK = new Float32Array(max);
    this.scalars = [this.life, this.maxLife, this.size0, this.size1, this.alpha, this.type, this.grav, this.drag, this.stretch, this.add, this.seed, this.windK, this.wakeK];

    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 1, 3, 2]);
    const mk = (n) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(max * n), n); a.setUsage(THREE.DynamicDrawUsage); return a; };
    this.aPos = mk(4); this.aVel = mk(4); this.aCol = mk(4); this.aMisc = mk(4);
    g.setAttribute('iPos', this.aPos); g.setAttribute('iVel', this.aVel); g.setAttribute('iCol', this.aCol); g.setAttribute('iMisc', this.aMisc);
    g.instanceCount = 0;
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e7);
    this.geo = g;
    this.camVel = new THREE.Vector3();
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uCamVel: { value: this.camVel },
        uCamPos: { value: new THREE.Vector3() },
        uFogColor: { value: new THREE.Color(0xcfe2e8) },
        uFogDensity: { value: 0.0008 },
        tDepth: { value: null },
      },
      vertexShader: /* glsl */`
        precision highp float;
        attribute vec4 iPos, iVel, iCol, iMisc;
        uniform vec3 uCamVel;
        varying vec2 vUv;
        varying vec4 vCol;
        varying vec4 vMisc;
        varying float vViewZ;
        varying float vSize;
        varying vec3 vWorld;
        void main(){
          vec4 mv = viewMatrix * vec4(iPos.xyz, 1.0);
          vec2 uv = position.xy;
          float size = iPos.w;
          vec3 rel = (viewMatrix * vec4(iVel.xyz - uCamVel, 0.0)).xyz;
          float sl = length(rel.xy);
          vec2 axis = sl > 1e-3 ? rel.xy / sl : vec2(0.0, 1.0);
          float len = sl * iVel.w;
          vec2 perp = vec2(axis.y, -axis.x);
          vec2 off = perp * uv.x * size * 0.5 + axis * uv.y * (size * 0.5 + len * 0.5);
          if (iVel.w <= 0.0){
            float a = iMisc.z * 6.2831853;
            off = vec2(uv.x * cos(a) - uv.y * sin(a), uv.x * sin(a) + uv.y * cos(a)) * size * 0.5;
          }
          mv.xy += off;
          vUv = uv; vCol = iCol; vMisc = iMisc; vViewZ = -mv.z; vSize = size; vWorld = iPos.xyz;
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */`
        precision highp float;
        ${FRAG_HEAD}
        void main(){
          float type = vMisc.x;
          float r2 = dot(vUv, vUv);
          float a;
          if (type < 0.5) a = exp(-r2 * 3.2) * (1.0 - smoothstep(0.7, 1.0, r2));
          else if (type < 1.5){
            float along = vUv.y * 0.5 + 0.5;
            a = exp(-vUv.x * vUv.x * 4.5) * (1.0 - smoothstep(0.75, 1.0, vUv.x * vUv.x)) * smoothstep(0.0, 0.25, along) * pow(1.0 - smoothstep(0.55, 1.0, along), 1.0) * (0.35 + 0.65 * along);
          } else if (type < 2.5){
            vec2 q = vUv * 0.5 + vMisc.z * 37.0;
            float n = vnoise(q * 0.9) * 0.65 + vnoise(q * 2.6 + 0.3) * 0.35;
            a = (1.0 - smoothstep(0.10, 0.92, r2 * 1.25 + (n - 0.5) * 0.7)) * (0.55 + 0.9 * n) * (1.0 - smoothstep(0.62, 0.98, r2));
          } else a = exp(-vUv.x * vUv.x * 9.0) * pow(max(1.0 - vUv.y * vUv.y, 0.0), 1.5);
          float nearFade = smoothstep(0.35, 1.2 + vSize * 1.5, vViewZ);
          a *= vCol.a * nearFade;
          if (a < 0.003) discard;
          vec3 col = applyFog(vCol.rgb, vWorld);
          gl_FragColor = vec4(col * a, a * (1.0 - vMisc.y));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.OneFactor,
      blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    });
    this.mesh = new THREE.Mesh(g, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 40;
  }

  spawn(x, y, z, vx, vy, vz, o) {
    if (this.count >= this.max) return -1;
    const i = this.count++, i3 = i * 3;
    this.pos[i3] = x; this.pos[i3 + 1] = y; this.pos[i3 + 2] = z;
    this.vel[i3] = vx; this.vel[i3 + 1] = vy; this.vel[i3 + 2] = vz;
    this.col[i3] = o.r; this.col[i3 + 1] = o.g; this.col[i3 + 2] = o.b;
    this.life[i] = 0; this.maxLife[i] = o.life;
    this.size0[i] = o.size; this.size1[i] = o.grow ?? o.size;
    this.alpha[i] = o.alpha; this.type[i] = o.type;
    this.grav[i] = o.grav ?? 0; this.drag[i] = o.drag ?? 0.5;
    this.stretch[i] = o.stretch ?? 0; this.add[i] = o.add ?? 0;
    this.seed[i] = Math.random(); this.windK[i] = o.wind ?? 1;
    this.wakeK[i] = o.wake ?? this.windK[i];
    return i;
  }

  _kill(i) {
    const j = --this.count;
    if (i === j) return;
    const i3 = i * 3, j3 = j * 3;
    for (let k = 0; k < 3; k++) { this.pos[i3 + k] = this.pos[j3 + k]; this.vel[i3 + k] = this.vel[j3 + k]; this.col[i3 + k] = this.col[j3 + k]; }
    for (const a of this.scalars) a[i] = a[j];
  }

  update(dt, env, camPos) {
    const { pos, vel, life, maxLife } = this;
    const w = env._w2 || (env._w2 = [0, 0, 0]);
    const wk = env._wk2 || (env._wk2 = [0, 0, 0, 0]);
    for (let i = 0; i < this.count; i++) {
      life[i] += dt;
      if (life[i] >= maxLife[i]) { this._kill(i); i--; continue; }
      const i3 = i * 3;
      let vx = vel[i3], vy = vel[i3 + 1], vz = vel[i3 + 2];
      const wn = this.windK[i], wkK = this.wakeK[i];
      if (wn > 0 || wkK > 0) {
        let ax = 0, ay = 0, az = 0;
        if (wn > 0) { env.wind(pos[i3], pos[i3 + 1], pos[i3 + 2], w); ax = w[0]; ay = w[1]; az = w[2]; }
        if (wkK > 0 && env.wake(pos[i3], pos[i3 + 1], pos[i3 + 2], wk) > 0) {
          const open = 1 - wk[3] * wkK;
          ax = ax * open + wk[0] * wkK; ay = ay * open + wk[1] * wkK; az = az * open + wk[2] * wkK;
        }
        const e = (1 - Math.exp(-this.drag[i] * dt)) * Math.max(wn, wkK);
        vx += (ax - vx) * e; vy += (ay - vy) * e; vz += (az - vz) * e;
      }
      vy -= this.grav[i] * dt;
      pos[i3] += vx * dt; pos[i3 + 1] += vy * dt; pos[i3 + 2] += vz * dt;
      vel[i3] = vx; vel[i3 + 1] = vy; vel[i3 + 2] = vz;
      if (this.grav[i] > 4 && vy < 0 && pos[i3 + 1] < env.surface(pos[i3], pos[i3 + 2])) { this._kill(i); i--; }
    }
    const n = this.count;
    const P = this.aPos.array, V = this.aVel.array, C = this.aCol.array, M = this.aMisc.array;
    for (let i = 0; i < n; i++) {
      const i3 = i * 3, i4 = i * 4;
      const k = life[i] / maxLife[i];
      const fade = Math.min(1, life[i] / 0.07) * (1 - k);
      P[i4] = pos[i3]; P[i4 + 1] = pos[i3 + 1]; P[i4 + 2] = pos[i3 + 2];
      P[i4 + 3] = this.size0[i] + (this.size1[i] - this.size0[i]) * (1 - (1 - k) * (1 - k));
      V[i4] = vel[i3]; V[i4 + 1] = vel[i3 + 1]; V[i4 + 2] = vel[i3 + 2]; V[i4 + 3] = this.stretch[i];
      C[i4] = this.col[i3]; C[i4 + 1] = this.col[i3 + 1]; C[i4 + 2] = this.col[i3 + 2]; C[i4 + 3] = this.alpha[i] * fade;
      M[i4] = this.type[i]; M[i4 + 1] = this.add[i]; M[i4 + 2] = this.seed[i]; M[i4 + 3] = Math.max(0.05, this.size0[i] * 0.6);
    }
    this.aPos.needsUpdate = this.aVel.needsUpdate = this.aCol.needsUpdate = this.aMisc.needsUpdate = true;
    this.geo.instanceCount = n;
    this.mesh.visible = n > 0;
    this.material.uniforms.uCamPos.value.copy(camPos);
  }
}

export class BroomFX {
  constructor(scene, { max = 9000 } = {}) {
    this.scene = scene;
    this.vortex = new VortexWake();
    this.flakes = new Flakes(max);
    this.sprites = new Sprites(5000);
    this.group = new THREE.Group();
    this.group.add(this.flakes.mesh, this.sprites.mesh);
    scene.add(this.group);

    this.time = 0;
    this.density = 1;
    this.sunVis = 1;
    this.lit = 1;
    // 每个发射器独享参数，避免可选字段串入其他粒子。
    this.sandPuff = {};
    this.sandWisp = {};
    this.pollen = {};
    this.drop = {};
    this.splash = {};
    this.spray = {};
    this.mist = {};
    this.foam = {};
    this.wakeSpray = {};
    this._sunTint = [1, 1, 1];
    this._sunDir = new THREE.Vector3(0.4, 0.8, 0.35).normalize();
    this._sunColor = new THREE.Color(0xfff1d6);
    this._ambSky = new THREE.Color(0x8fb6dd);
    this._ambGround = new THREE.Color(0x30301e);
    this._fogColor = new THREE.Color(0xcfe2e8);
    this._fogDensity = 0.0008;
    this._cam = new THREE.Vector3();
    this._prevCam = new THREE.Vector3();
    this._camVel = new THREE.Vector3();
    this.hasCam = false;
    this.acc = new Float32Array(32);
    this._sp = [0, 0, 0, 0];
    this.flight = { fwd: new THREE.Vector3() };
    this._pick = [0, 0, 0];
    this._tuft = [0, 0, 0];
    this._tuftT = 0;
    this._tuftV = [0, 0, 0];
    this.windStrength = 1;
    this.windDir = new THREE.Vector2(0.82, 0.57);
    this.world = null;
    this.vortex.world = null;

    const self = this;
    this.env = {
      wind: (x, y, z, out) => self.windAt(x, y, z, out),
      wake: (x, y, z, out) => self.vortex.sample(x, y, z, out),
      surface: (x, z) => self.surfaceAt(x, z),
    };
  }

  setQuality(level) {
    this.density = level === 'low' ? 0.42 : level === 'med' ? 0.72 : 1;
  }

  _count(i, rate, dt) {
    if (rate <= 0) return 0;
    this.acc[i] += rate * this.density * dt;
    const n = Math.min(140, this.acc[i] | 0);
    this.acc[i] -= n;
    return n;
  }

  surfaceAt(x, z) {
    const w = this.world;
    if (!w) return 0;
    if (w.isWater?.(x, z)) return 0;
    return w.heightAt?.(x, z) ?? 0;
  }

  classify(x, z) {
    const w = this.world;
    if (!w) return SURF.NONE;
    if (w.isWater?.(x, z)) return SURF.WATER;
    const kind = w.regionAt?.(x, z)?.kind || 'grass';
    if (kind === 'rock') return SURF.ROCK;
    if (kind === 'town') return SURF.SAND;
    if (kind === 'meadow' || kind === 'home') return SURF.FLOWERS;
    return SURF.GRASS;
  }

  windAt(x, y, z, out) {
    const t = this.time;
    const g1 = 0.5 + 0.5 * Math.sin(x * 0.043 + z * 0.031 - t * 0.82);
    const g2 = 0.5 + 0.5 * Math.sin(x * 0.107 - z * 0.071 - t * 1.63 + 1.9);
    const g = g1 * 0.65 + g2 * 0.35;
    const s = clamp((g - 0.28) / 0.52, 0, 1);
    const gust = s * s * (3 - 2 * s);
    const sp = (1.6 + 6.2 * gust) * this.windStrength;
    const ex = Math.sin(z * 0.23 + t * 0.9) + Math.sin(y * 0.61 + t * 1.3 + x * 0.11);
    const ey = Math.sin(x * 0.19 + t * 1.1) * 0.5 + Math.sin(z * 0.27 - t * 0.7) * 0.5;
    const ez = Math.cos(x * 0.21 - t * 0.8) + Math.sin(y * 0.53 + t * 1.7 + z * 0.13);
    out[0] = this.windDir.x * sp + ex * 0.8;
    out[1] = ey * 0.6 + gust * 0.5;
    out[2] = this.windDir.y * sp + ez * 0.8;
    return out;
  }

  _sun() {
    const s = this._sunColor, a = this._ambSky;
    const k = 0.30 * (0.2 + 0.8 * this.sunVis);
    const tint = this._sunTint;
    tint[0] = s.r * k + a.r * 0.75;
    tint[1] = s.g * k + a.g * 0.75;
    tint[2] = s.b * k + a.b * 0.75;
    return tint;
  }

  updateLook(G) {
    const fog = this.scene.fog;
    if (fog) {
      this._fogColor.copy(fog.color);
      const far = fog.isFogExp2 ? 1 / Math.max(fog.density, 1e-5) : fog.far || 1800;
      this._fogDensity = clamp(1.35 / far, 0.00025, 0.02);
    }
    const hours = (presentationTime(G)?.secondsOfDay ?? 43200) / 3600;
    const dayT = clamp((hours - 6) / 12, 0, 1);
    const elev = Math.sin(Math.PI * dayT);
    const weather = presentationTime(G)?.weather;
    const dim = SUN_DIM[weather] ?? 1;
    this.sunVis = clamp(elev, 0, 1) * dim;
    this.lit = 0.25 + 0.75 * this.sunVis;

    const sun = G.world3d?.sun;
    if (sun) {
      this._sunDir.copy(sun.position).sub(sun.target.position).normalize();
      if (this._sunDir.lengthSq() < 0.1) this._sunDir.set(0.4, 0.8, 0.35);
      this._sunColor.copy(sun.color);
      this._ambSky.copy(G.world3d.hemi?.color || this._ambSky);
      this._ambGround.copy(G.world3d.hemi?.groundColor || this._ambGround);
    } else {
      this._sunDir.set(Math.cos(Math.PI * dayT) * 0.8, Math.max(0.08, elev), 0.42).normalize();
      const warm = clamp(1 - elev * 1.5, 0, 0.45);
      this._sunColor.setRGB(1, 0.93 - warm * 0.15, 0.82 - warm * 0.3).multiplyScalar(0.35 + 0.65 * this.sunVis);
      const day = 0.25 + 0.75 * clamp(elev, 0, 1);
      this._ambSky.setRGB(0.46 * day, 0.58 * day, 0.78 * day);
      this._ambGround.setRGB(0.16 * day, 0.17 * day, 0.10 * day);
    }
    const w = presentationTime(G)?.weather;
    this.windStrength = w === 'wind' ? 2.1 : w === 'rain' ? 1.25 : w === 'snow' ? 1.1 : w === 'fog' ? 0.55 : w === 'cloudy' ? 0.9 : 0.7;
    this.vortex.world = this.world;
  }

  update(dt, G) {
    if (!this.group) return;
    dt = Math.min(Math.max(dt, 0.001), 0.05);
    this.time += dt;
    this.world = G.world || null;
    this.vortex.world = this.world;
    this.refAssist = !!G.world3d?.ref;
    this.updateLook(G);

    const cam = G.world3d?.camera;
    if (cam) {
      this._cam.copy(cam.position);
      if (!this.hasCam) { this._prevCam.copy(cam.position); this.hasCam = true; }
      this._camVel.copy(cam.position).sub(this._prevCam).divideScalar(dt);
      if (this._camVel.lengthSq() > 250 * 250) this._camVel.set(0, 0, 0);
      this._prevCam.copy(cam.position);
      this.sprites.camVel.copy(this._camVel);
      this.sprites.material.uniforms.uCamPos.value.copy(cam.position);
    }
    const uniforms = this.flakes.material.uniforms;
    uniforms.uSunDir.value.copy(this._sunDir);
    uniforms.uSunColor.value.copy(this._sunColor);
    uniforms.uAmbSky.value.copy(this._ambSky);
    uniforms.uAmbGround.value.copy(this._ambGround);
    uniforms.uCamPos.value.copy(this._cam);
    uniforms.uFogColor.value.copy(this._fogColor);
    uniforms.uFogDensity.value = this._fogDensity;
    this.sprites.material.uniforms.uFogColor.value.copy(this._fogColor);
    this.sprites.material.uniforms.uFogDensity.value = this._fogDensity;

    const p = G.player?.pos;
    const speed = G.world3d?.playerSpeed || 0;
    const flying = !!G.player?.flying;
    if (!p) return;

    const vel = G.player.vel || ZERO;
    const flight = this.flight;
    flight.pos = p;
    flight.yaw = G.player.yaw || 0;
    if (speed > 0.8) flight.fwd.set(vel.x / speed || 0, 0, vel.z / speed || 0);
    else flight.fwd.set(Math.sin(flight.yaw), 0, Math.cos(flight.yaw));
    flight.roll = G.player.broom?.bank || 0;
    flight.speed = speed;
    flight.boosting = G.player.flightState === 'boost' || !!G.input?.held?.('sprint');
    flight.turnRate = G.player.broom?.yawRate || 0;
    this.vortex.update(dt, flying && speed > 0.8 ? flight : null, this.time, this.env.wind);
    if (flying) this.emit(dt, G, flight);
    this.flakes.update(dt, this.env);
    this.sprites.update(dt, this.env, this._cam);
  }

  _petal(x, y, z, vx, vy, vz, species, life) {
    const sp = Math.random() < 0.18 ? rand(0.55, 0.8) : species;
    const c = petalColor(clamp(sp + rand(-0.08, 0.12), 0, 1), Math.random());
    const v = rand(0.86, 1.1);
    this.flakes.spawn(x, y, z, vx, vy, vz, KIND.PETAL, rand(0.16, 0.3), c[0] * v, c[1] * v, c[2] * v, life, this.lit, rand(0.62, 0.86));
  }

  _leaf(x, y, z, vx, vy, vz, straw) {
    const c = straw ? PAL.straw : PAL.leaf;
    const v = rand(0.75, 1.25);
    this.flakes.spawn(x, y, z, vx, vy, vz, KIND.LEAF, rand(0.12, 0.24), c[0] * v, c[1] * v, c[2] * v, rand(2.2, 4.5), this.lit, rand(0.16, 0.34));
  }

  _pebble(x, y, z, vx, vy, vz, sand) {
    const v = rand(0.6, 1.15);
    const c = sand ? PAL.sand : Math.random() < 0.55 ? PAL.rock : PAL.earth;
    const size = sand ? rand(0.02, 0.05) : 0.05 + 0.24 * Math.pow(Math.random(), 2.6);
    this.flakes.spawn(x, y, z, vx, vy, vz, KIND.PEBBLE, size, c[0] * v, c[1] * v, c[2] * v, rand(2.0, 3.6), this.lit, rand(0.7, 1));
  }

  _puff(x, y, z, vx, vy, vz, sun, sand) {
    const c = sand ? PAL.sandDust : PAL.dust;
    const b = rand(0.75, 1.05) * 0.78;
    const o = this.sandPuff;
    o.type = SPR.PUFF;
    o.r = c[0] * sun[0] * b;
    o.g = c[1] * sun[1] * b;
    o.b = c[2] * sun[2] * b;
    o.alpha = rand(0.16, 0.36);
    o.size = rand(0.7, 1.5);
    o.grow = rand(3.4, 6.8);
    o.life = rand(1.6, 3.4);
    o.drag = 1.6;
    o.add = 0;
    o.wake = 0.25;
    this.sprites.spawn(x, y, z, vx, vy, vz, o);
  }

  _wisp(x, y, z, vx, vy, vz, sun, sand) {
    const c = sand ? PAL.sandDust : PAL.dust;
    const b = rand(0.75, 1.05) * 0.8;
    const o = this.sandWisp;
    o.type = SPR.PUFF;
    o.r = c[0] * sun[0] * b;
    o.g = c[1] * sun[1] * b;
    o.b = c[2] * sun[2] * b;
    o.alpha = rand(0.08, 0.17);
    o.size = rand(0.25, 0.5);
    o.grow = rand(0.8, 1.4);
    o.life = rand(0.9, 1.9);
    o.drag = rand(12, 18);
    o.grav = 0.6;
    o.add = 0;
    o.stretch = 0.045;
    this.sprites.spawn(x, y, z, vx, vy, vz, o);
  }

  _grit(x, y, z, vx, vy, vz, sand) {
    const c = sand ? PAL.sandGrit : Math.random() < 0.5 ? PAL.rockGrit : PAL.earthGrit;
    const v = rand(0.75, 1.2);
    this.flakes.spawn(x, y, z, vx, vy, vz, KIND.LEAF, rand(0.035, 0.085), c[0] * v, c[1] * v, c[2] * v, rand(1.4, 3.0), this.lit, rand(0.6, 1.0));
  }

  _dust(dt, slot, k, p, rx, rz, fx, fz, v, sun, sand) {
    const n = this._count(slot, (sand ? 230 : 200) * k, dt);
    for (let i = 0; i < n; i++) {
      const lat = rand(-2.3, 2.3), back = rand(-2.5, 4);
      const x = p.x + rx * lat - fx * back, z = p.z + rz * lat - fz * back;
      const gy = this.surfaceAt(x, z);
      if (gy < 0.3) continue;
      const dr = rand(0.12, 0.4), q = Math.random();
      if (q < 0.18) this._pebble(x, gy + 0.08, z, v.x * dr * 1.4 + rx * lat * 1.2, rand(1.5, 6), v.z * dr * 1.4 + rz * lat * 1.2, sand);
      else if (q < 0.34) { const dq = rand(0.45, 0.85); this._puff(x, gy + 0.3, z, v.x * dq + rx * lat * 0.6, rand(0.5, 2.4), v.z * dq + rz * lat * 0.6, sun, sand); }
      else if (q < 0.60) this._wisp(x, gy + 0.25, z, v.x * 0.5, rand(0.3, 1.8), v.z * 0.5, sun, sand);
      else this._grit(x, gy + 0.1, z, v.x * dr + rand(-1, 1), rand(0.5, 3), v.z * dr + rand(-1, 1), sand);
    }
  }

  emit(dt, G, flight) {
    const p = flight.pos, f = flight.fwd, v = G.player.vel || ZERO;
    const rl = Math.hypot(f.x, f.z) || 1;
    const rx = -f.z / rl, rz = f.x / rl;
    const speed = flight.speed;
    const drive = wakeDrive(speed);
    if (drive < 0.025) return;
    const speedK = clamp(speed / 24, 0.35, 2.2);
    const sun = this._sun();
    const season = presentationTime(G)?.season || 'spring';
    const speciesBase = season === 'spring' ? 0.33 : season === 'summer' ? 0.56 : season === 'autumn' ? 0.84 : 0.2;

    const surfY = this.surfaceAt(p.x, p.z);
    const agl = Math.max(0, p.y - surfY);
    const below = this.classify(p.x, p.z);
    const near = clamp(1 - (agl - 0.9) / 7.5, 0, 1);
    const k = Math.pow(near, 1.5) * speedK * drive;
    if (k <= 0.01) return;

    if (below === SURF.FLOWERS || below === SURF.GRASS) {
      const pulse = 0.4 + 1.2 * (0.5 + 0.5 * Math.sin(this.time * 6.3 + 3 * Math.sin(this.time * 1.7))) * (0.6 + 0.4 * Math.sin(this.time * 2.9 + 1));
      const wakeK = this.vortex.strength || 13 * speedK * drive;
      const coreH = Math.max(agl - 0.15, 0.3);
      const reach = 1.2 * (0.4 + 0.42 * Math.sqrt(Math.max(wakeK, 0)) + 0.2 * coreH);
      const landScale = this.refAssist ? 0.55 : 1;
      let n = this._count(0, 900 * reach * (k / Math.sqrt(speedK)) * pulse * landScale, dt);
      if ((this._tuftT -= dt) <= 0) {
        this._tuftT = rand(0.05, 0.22);
        pick(this._tuft, p, rx, rz, reach * 0.7, 4.5, 1.2);
        this._tuftV[0] = rand(-3, 3); this._tuftV[1] = rand(1, 5.5); this._tuftV[2] = rand(-3, 3);
      }
      for (let i = 0; i < n; i++) {
        const tuft = Math.random() < 0.35;
        const sample = tuft ? this._tuft : pick(this._pick, p, rx, rz, reach, 4.5, 1.2);
        let x = sample[0], z = sample[1];
        if (tuft) { x += rand(-0.45, 0.45); z += rand(-0.45, 0.45); }
        const s = this.classify(x, z);
        if (s !== SURF.FLOWERS && s !== SURF.GRASS) continue;
        const gy = this.surfaceAt(x, z);
        const drag = rand(0.2, 0.6), flick = Math.random() < 0.12 ? rand(2, 5) : 0;
        const vx2 = v.x * drag + rand(-1.5, 1.5) + (tuft ? this._tuftV[0] : 0) + rx * rand(-1, 1) * flick;
        const vz2 = v.z * drag + rand(-1.5, 1.5) + (tuft ? this._tuftV[2] : 0) + rz * rand(-1, 1) * flick;
        const vy2 = rand(2.2, 5.4) + Math.max(v.y, 0) * 0.5 + (tuft ? this._tuftV[1] * 0.5 : 0) + flick;
        if (s === SURF.FLOWERS && Math.random() < 0.62) {
          this._petal(x, gy + rand(0.8, 2.3), z, vx2, vy2, vz2, speciesBase, rand(3.0, 5.5) / (1 + 0.35 * Math.max(speedK - 1, 0)));
        } else if (Math.random() < 0.3) {
          this._leaf(x, gy + rand(0.2, 0.55), z, vx2, vy2, vz2, Math.random() < 0.3);
        }
      }
      n = this._count(1, 26 * k, dt);
      for (let i = 0; i < n; i++) {
        pick(this._pick, p, rx, rz, 2.2, 4);
        const x = this._pick[0], z = this._pick[1];
        const gy = this.surfaceAt(x, z);
        const o = this.pollen;
        o.type = SPR.BLOB;
        o.r = 1.0 * sun[0];
        o.g = 0.96 * sun[1];
        o.b = 0.78 * sun[2];
        o.alpha = 0.5;
        o.size = rand(0.03, 0.07);
        o.life = rand(1.5, 3.5);
        o.drag = 1.6;
        o.grav = 0.4;
        o.add = 0.6;
        this.sprites.spawn(x, gy + rand(0.3, 1.0), z, v.x * 0.4 + rand(-1, 1), rand(0.5, 2.5), v.z * 0.4 + rand(-1, 1), o);
      }
    } else if (below === SURF.WATER) {
      const sy = surfY;
      let n = this._count(2, 620 * k, dt);
      for (let i = 0; i < n; i++) {
        const side = Math.random() < 0.5 ? -1 : 1;
        const lat = side * rand(0.05, 0.7 + agl * 0.2);
        const back = rand(-0.5, 2.5);
        const x = p.x + rx * lat - (f.x / rl) * back, z = p.z + rz * lat - (f.z / rl) * back;
        const up = rand(2.0, 10.0) * (0.6 + 0.4 * k);
        const out = side * rand(1.5, 9.0);
        const dr = rand(0.45, 0.85), b = rand(0.7, 1.25);
        const o = this.drop;
        o.type = SPR.DROP;
        o.r = 0.86 * sun[0] * b;
        o.g = 0.94 * sun[1] * b;
        o.b = 1.0 * sun[2] * b;
        o.alpha = rand(0.35, 0.85);
        o.size = rand(0.018, 0.06);
        o.life = rand(0.6, 1.6);
        o.drag = 0.8;
        o.grav = 9.8;
        o.stretch = 0.020;
        o.add = 0.8;
        o.wind = 0.5;
        o.wake = 1;
        this.sprites.spawn(x, sy + rand(0, 0.2), z, v.x * dr + rx * out, up, v.z * dr + rz * out, o);
      }
      n = this._count(11, 260 * k, dt);
      for (let i = 0; i < n; i++) {
        const side = Math.random() < 0.5 ? -1 : 1;
        const lat = side * rand(0.0, 0.6), back = rand(0, 2);
        const x = p.x + rx * lat - (f.x / rl) * back, z = p.z + rz * lat - (f.z / rl) * back;
        const o = this.splash;
        o.type = SPR.BLOB;
        o.r = 0.82 * sun[0];
        o.g = 0.90 * sun[1];
        o.b = 0.96 * sun[2];
        o.alpha = rand(0.14, 0.30);
        o.size = rand(0.25, 0.55);
        o.grow = rand(0.8, 1.6);
        o.life = rand(0.5, 1.1);
        o.drag = 0.8;
        o.grav = 7.5;
        o.stretch = 0.014;
        o.add = 0.45;
        o.wind = 0.6;
        this.sprites.spawn(x, sy + rand(0, 0.2), z, v.x * rand(0.5, 0.75) + rx * side * rand(1.0, 6.5), rand(1.5, 7.0), v.z * rand(0.5, 0.75) + rz * side * rand(1.0, 6.5), o);
      }
      n = this._count(14, 900 * k, dt);
      for (let i = 0; i < n; i++) {
        const lat = rand(-2.4, 2.4), back = rand(-2.5, 3.0);
        const x = p.x + rx * lat - (f.x / rl) * back, z = p.z + rz * lat - (f.z / rl) * back;
        const b = rand(0.75, 1.2), dr = rand(0.3, 0.6);
        const o = this.spray;
        o.type = SPR.BLOB;
        o.r = 0.86 * sun[0] * b;
        o.g = 0.93 * sun[1] * b;
        o.b = 1.0 * sun[2] * b;
        o.alpha = rand(0.4, 0.85);
        o.size = rand(0.05, 0.13);
        o.life = rand(1.0, 2.4);
        o.drag = rand(14, 24);
        o.grav = 4.5;
        o.stretch = 0.006;
        o.add = 0.75;
        this.sprites.spawn(x, sy + rand(0.05, 0.45), z, v.x * dr + rx * lat * 0.8, rand(0.4, 3.2), v.z * dr + rz * lat * 0.8, o);
      }
      n = this._count(24, 110 * k, dt);
      for (let i = 0; i < n; i++) {
        const lat = rand(-2.2, 2.2), back = rand(-2, 3);
        const x = p.x + rx * lat - (f.x / rl) * back, z = p.z + rz * lat - (f.z / rl) * back;
        const o = this.mist;
        o.type = SPR.PUFF;
        o.r = 0.82 * sun[0];
        o.g = 0.90 * sun[1];
        o.b = 0.96 * sun[2];
        o.alpha = rand(0.07, 0.15);
        o.size = rand(0.25, 0.5);
        o.grow = rand(0.7, 1.3);
        o.life = rand(1.0, 2.0);
        o.drag = rand(12, 18);
        o.grav = 1.5;
        o.add = 0.3;
        o.stretch = 0.04;
        this.sprites.spawn(x, sy + rand(0.1, 0.6), z, v.x * 0.5, rand(0.3, 2.0), v.z * 0.5, o);
      }
      n = this._count(3, 60 * k, dt);
      for (let i = 0; i < n; i++) {
        const lat = rand(-1.6, 1.6), back = rand(0, 3);
        const x = p.x + rx * lat - (f.x / rl) * back, z = p.z + rz * lat - (f.z / rl) * back;
        const o = this.foam;
        o.type = SPR.PUFF;
        o.r = 0.80 * sun[0];
        o.g = 0.88 * sun[1];
        o.b = 0.94 * sun[2];
        o.alpha = rand(0.08, 0.17);
        o.size = rand(0.8, 1.5);
        o.grow = rand(3.0, 5.5);
        o.life = rand(1.4, 2.8);
        o.drag = 1.4;
        o.add = 0.25;
        o.wake = 0.3;
        this.sprites.spawn(x, sy + rand(0.2, 1.0), z, v.x * rand(0.15, 0.4) + rx * lat * 1.2, rand(0.8, 3.0), v.z * rand(0.15, 0.4) + rz * lat * 1.2, o);
      }
    } else if (below === SURF.ROCK || below === SURF.SAND) {
      this._dust(dt, 4, k, p, rx, rz, f.x / rl, f.z / rl, v, sun, below === SURF.SAND);
    }

    const vw = this.vortex;
    if (vw.count > 4) {
      const span = Math.min(vw.count - 1, 110);
      const m = this._count(13, 2.0 * span * (this.refAssist ? 0.5 : 1), dt);
      const c = this._c || (this._c = new THREE.Vector3());
      for (let j = 0; j < m; j++) {
        const r = 2 + ((Math.random() * (span - 2)) | 0);
        const side = Math.random() < 0.5 ? -1 : 1;
        const i = vw.core(r, side, c);
        const gw = vw.groundWind(i, side);
        if (gw < 4.5 || Math.random() > gw / 16) continue;
        const off = side * rand(-0.7, 1.9), al = rand(-1.2, 1.2);
        const lx = vw.lx[i], lz = vw.lz[i];
        const x = c.x + lx * off + lz * al, z = c.z + lz * off - lx * al;
        const s = this.classify(x, z);
        const ox = lx * side * rand(0, 2), oz = lz * side * rand(0, 2);
        if (s === SURF.FLOWERS || s === SURF.GRASS) {
          const gy = this.surfaceAt(x, z);
          if (s === SURF.FLOWERS && Math.random() < 0.62) this._petal(x, gy + rand(0.8, 2.3), z, ox, rand(0.4, 2.2), oz, speciesBase, rand(3.5, 6.5));
          else if (Math.random() < 0.3) this._leaf(x, gy + rand(0.2, 0.5), z, ox, rand(0.4, 2.0), oz, Math.random() < 0.3);
        } else if (s === SURF.WATER) {
          const sy = this.surfaceAt(x, z), b = rand(0.75, 1.2);
          const o = this.wakeSpray;
          o.type = SPR.BLOB;
          o.r = 0.86 * sun[0] * b;
          o.g = 0.93 * sun[1] * b;
          o.b = 1.0 * sun[2] * b;
          o.alpha = rand(0.2, 0.5);
          o.size = rand(0.035, 0.10);
          o.life = rand(0.8, 1.8);
          o.drag = rand(14, 24);
          o.grav = 4.5;
          o.stretch = 0.006;
          o.add = 0.75;
          this.sprites.spawn(x, sy + rand(0.05, 0.3), z, ox, rand(0.3, 2.2), oz, o);
        } else if (Math.random() < 0.6) {
          const gy = this.surfaceAt(x, z), sand = s === SURF.SAND, q = Math.random();
          if (q < 0.2) this._pebble(x, gy + 0.08, z, ox * 2, rand(1, 4), oz * 2, sand);
          else if (q < 0.4) this._puff(x, gy + 0.3, z, ox, rand(0.3, 1.6), oz, sun, sand);
          else if (q < 0.7) this._wisp(x, gy + 0.25, z, ox, rand(0.3, 1.5), oz, sun, sand);
          else this._grit(x, gy + 0.1, z, ox, rand(0.5, 2.5), oz, sand);
        }
      }
    }

    const cam = G.world3d?.camera;
    if (cam) {
      const n = this._count(12, 34, dt);
      for (let i = 0; i < n; i++) {
        const a = rand(6.2831853), r = rand(4, 46);
        const x = cam.position.x + Math.cos(a) * r + f.x * 22;
        const z = cam.position.z + Math.sin(a) * r + f.z * 22;
        if (this.classify(x, z) !== SURF.FLOWERS) continue;
        const g = this.windAt(x, 1, z, this._sp);
        if (Math.random() > 0.3 + 0.7 * clamp(g[0] * 0.05, 0, 1)) continue;
        const gy = this.surfaceAt(x, z);
        this._petal(x, gy + rand(0.9, 1.6), z, g[0] * 0.5, rand(0.6, 2.4), g[2] * 0.5, speciesBase, rand(5, 9));
      }
    }
  }
}
