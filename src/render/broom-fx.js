// Broom wake, petals and spray for Nekotabi.
import { presentationTime } from '../photo/photo.js';
import * as THREE from 'three';
import { wakeDrive } from './broom-air-trail.js';

const KIND = { PETAL: 0, LEAF: 1, PEBBLE: 2 };
const SPR = { BLOB: 0, DROP: 1, PUFF: 2, STREAK: 3 };
const SURF = { NONE: 0, WATER: 1, FLOWERS: 2, GRASS: 3, ROCK: 4, SAND: 5 };

const rand = (a = 1, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

const PAL = {
  pinkA: [0.90, 0.16, 0.46], pinkB: [0.97, 0.42, 0.66], pinkC: [0.97, 0.76, 0.87], white: [0.97, 0.96, 0.90],
  lavA: [0.42, 0.26, 0.82], lavB: [0.66, 0.50, 0.93], red: [0.90, 0.07, 0.035], orange: [0.98, 0.36, 0.05],
  gold: [0.99, 0.72, 0.05], lemon: [0.98, 0.90, 0.30], blue: [0.16, 0.36, 0.92],
};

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

const VORTEX_N = 256;
const VORTEX_LIFE = 6.5;
const V_REACH = 10;
const V_LEAD = 3.0;
const V_RC0 = 0.20;
const V_R_TIGHT = 0.32;
const V_R_WIDE = 1.05;
const V_OPEN_D = 6;
const V_SPREAD = 1.3;
const V_ROLL0 = 0.3;
const V_GRIP0 = 1.0;
const V_F0 = 0.985;
const V_INV_F0 = 1 / V_F0;
const V_TAU_AX = 0.62;
const V_R_AX = 2.4;
const V_K_IN = 0.5;
const V_GROUND_SLIP = 0.6;
const V_REBOUND = 0.34;
const V_TURB = 0.26;

class VortexWake {
  constructor() {
    const f = () => new Float32Array(VORTEX_N);
    this.ox = f(); this.oy = f(); this.oz = f();
    this.tx = f(); this.ty = f(); this.tz = f();
    this.lx = f(); this.lz = f();
    this.ux = f(); this.uy = f(); this.uz = f();
    this.yl = f(); this.zl = f(); this.yr = f(); this.zr = f();
    this.hl = f(); this.hr = f(); this.dl = f(); this.dr = f(); this.gk = f();
    this.kb = f(); this.k = f(); this.ki = f(); this.r0 = f(); this.rc2 = f();
    this.age = f(); this.ax0 = f(); this.ax = f(); this.irx = f(); this.asym = f(); this.s = f();
    this.head = 0; this.count = 0; this.arc = 0; this.frame = 0;
    this.strength = 0; this.time = 0;
    this._emit = new THREE.Vector3();
    this._last = new THREE.Vector3();
    this.hasLast = false;
    this.cell = new Int16Array(96 * 96);
    this.cellD = new Float32Array(96 * 96);
    this.gx0 = 0; this.gz0 = 0;
    this._w = [0, 0, 0];
  }

  static strengthAt(speed, boosting = 0) {
    return Math.min(13 * Math.pow(speed / 26, 1.25), 44) * (1 + 0.15 * boosting);
  }

  surfaceAt(x, z) {
    const w = this.world;
    if (!w) return 0;
    if (w.isWater?.(x, z)) return 0;
    return w.heightAt?.(x, z) ?? 0;
  }

  _ground(x, z) { return this.surfaceAt(x, z); }

  _touch(i) {
    const lx = this.lx[i], lz = this.lz[i], ux = this.ux[i], uy = this.uy[i], uz = this.uz[i];
    const ox = this.ox[i], oy = this.oy[i], oz = this.oz[i];
    const up = uy > 0.3 ? uy : 0.3;
    this.gk[i] = uy <= 0.3 ? 0 : uy >= 0.6 ? 1 : (uy - 0.3) / 0.3;
    const hmin = 0.28 + 0.45 * Math.sqrt(this.rc2[i]);
    let y = this.yl[i], z = this.zl[i];
    let h = oy + uy * z - this._ground(ox + lx * y + ux * z, oz + lz * y + uz * z);
    if (h < hmin) { this.zl[i] = z + (hmin - h) / up; h = hmin; }
    this.hl[i] = h; this.dl[i] = h / up;
    y = this.yr[i]; z = this.zr[i];
    h = oy + uy * z - this._ground(ox + lx * y + ux * z, oz + lz * y + uz * z);
    if (h < hmin) { this.zr[i] = z + (hmin - h) / up; h = hmin; }
    this.hr[i] = h; this.dr[i] = h / up;
  }

  _copy(a, b) {
    for (const key of ['ox', 'oy', 'oz', 'tx', 'ty', 'tz', 'lx', 'lz', 'ux', 'uy', 'uz', 'yl', 'zl', 'yr', 'zr', 'hl', 'hr', 'dl', 'dr', 'gk', 'kb', 'k', 'ki', 'r0', 'rc2', 'age', 'ax0', 'ax', 'irx', 'asym', 's']) {
      this[key][b] = this[key][a];
    }
  }

  update(dt, flight, time, windAt) {
    if (!(dt > 0)) return;
    this.frame++;
    this.time = time;
    if (!flight) {
      this.strength *= Math.exp(-dt / 1.5);
      this._evolve(dt, time, windAt);
      if (this.hasLast) this._buildGrid(this._last);
      return;
    }
    const p = flight.pos, f = flight.fwd, V = flight.speed;
    const cy = Math.cos(flight.yaw), sy = Math.sin(flight.yaw);
    const cp = Math.hypot(f.x, f.z) || 1;
    const ex = p.x - f.x * 0.5, ey = p.y - f.y * 0.5, ez = p.z - f.z * 0.5;
    this._last.set(p.x, p.y, p.z);
    this.hasLast = true;
    const ds = Math.min(2.6, Math.max(1.1, V * 0.03));

    if (!this.count) {
      this.head = 0; this.count = 1;
      this._emit.set(ex, ey, ez);
    } else {
      const e = this._emit;
      let dx = ex - e.x, dy = ey - e.y, dz = ez - e.z;
      let d = Math.hypot(dx, dy, dz);
      if (d > 80) { this.count = 1; e.set(ex, ey, ez); d = 0; }
      while (d >= ds) {
        const q = ds / d, h = this.head;
        e.x += dx * q; e.y += dy * q; e.z += dz * q;
        this.ox[h] = e.x; this.oy[h] = e.y; this.oz[h] = e.z;
        this.age[h] = (d - ds) / Math.max(V, 1);
        this.arc += ds; this.s[h] = this.arc;
        this.kb[h] *= 0.86 + 0.28 * Math.random();
        this.asym[h] += (Math.random() - 0.5) * 0.14;
        this.yl[h] += (Math.random() - 0.5) * 0.36; this.zl[h] += (Math.random() - 0.5) * 0.30;
        this.yr[h] += (Math.random() - 0.5) * 0.36; this.zr[h] += (Math.random() - 0.5) * 0.30;
        this.rc2[h] *= 0.8 + 0.6 * Math.random();
        this.head = (h + 1) % VORTEX_N;
        if (this.count < VORTEX_N) this.count++;
        this._copy(h, this.head);
        dx = ex - e.x; dy = ey - e.y; dz = ez - e.z;
        d = Math.hypot(dx, dy, dz);
      }
    }

    {
      const h = this.head;
      this.ox[h] = ex; this.oy[h] = ey; this.oz[h] = ez;
      this.tx[h] = f.x; this.ty[h] = f.y; this.tz[h] = f.z;
      this.lx[h] = cy; this.lz[h] = sy;
      this.ux[h] = -sy * f.y; this.uy[h] = cp; this.uz[h] = cy * f.y;
      const span = 1.1 + 0.004 * V;
      const hy = 0.5 * span * Math.cos(flight.roll), hz = 0.5 * span * Math.sin(flight.roll);
      this.yl[h] = -hy; this.zl[h] = -0.15 + hz;
      this.yr[h] = hy; this.zr[h] = -0.15 - hz;
      const gusty = 1 + 0.15 * Math.sin(time * 1.7 + 0.4) + 0.10 * Math.sin(time * 4.3 + 2.1) + 0.06 * Math.sin(time * 9.7);
      const k = VortexWake.strengthAt(V, flight.boosting) * gusty;
      this.kb[h] = k; this.k[h] = k * V_ROLL0; this.ki[h] = k * (1 + V_GRIP0); this.r0[h] = V_R_TIGHT; this.strength = k;
      const turn = Math.max(-0.22, Math.min(0.22, (flight.turnRate || 0) * 0.16));
      this.asym[h] = 0.13 * Math.sin(time * 1.13 + 1.0) + 0.09 * Math.sin(time * 3.7 + 0.3) - turn;
      this.rc2[h] = V_RC0 * V_RC0;
      this.age[h] = 0;
      this.ax0[h] = this.ax[h] = V * V_F0;
      this.irx[h] = 1 / (V_R_AX * V_R_AX * (1 + k / 26));
      this.s[h] = this.arc + ds;
      this._touch(h);
    }

    this._evolve(dt, time, windAt);
    this._buildGrid(p);
  }

  _evolve(dt, time, windAt) {
    const n = this.count;
    const w = this._w;
    const dFree = Math.exp(-dt / 2.9), dLow = Math.exp(-dt / 1.9);
    for (let r = 0; r < n; r++) {
      const i = (this.head - r + VORTEX_N) % VORTEX_N;
      const age = (this.age[i] += dt);
      const low = Math.min(this.dl[i], this.dr[i]) < 1.6;
      const kb = (this.kb[i] *= low ? dLow : dFree);
      const kf = kb * (age > VORTEX_LIFE - 1.5 ? Math.max(0, (VORTEX_LIFE - age) / 1.5) : 1);
      const v0 = this.ax0[i] * V_INV_F0, D = age * v0;
      const opened = 1 - Math.exp(-D / V_OPEN_D);
      const r0 = (this.r0[i] = V_R_TIGHT + V_R_WIDE * (1 + kb / 45) * opened);
      this.ki[i] = kf * (1 + V_GRIP0 * Math.exp(-D / 5));
      const rp = V_R_AX * Math.sqrt(1 + kb / 26) + (r0 - V_R_TIGHT);
      this.irx[i] = 1 / (rp * rp);
      const k = (this.k[i] = kf * (V_ROLL0 + (1 - V_ROLL0) * (1 - Math.exp(-D / 4))));
      const spread = (V_SPREAD / V_OPEN_D) * v0 * (1 - opened);
      const an = age / V_TAU_AX, held = Math.exp(-an * an);
      this.ax[i] = this.ax0[i] * held;
      const rc2 = (this.rc2[i] += (0.12 + 0.024 * kb) * dt);
      let yl = this.yl[i], zl = this.zl[i], yr = this.yr[i], zr = this.zr[i];
      const dy = yr - yl, dz = zr - zl;
      const m = k / (dy * dy + dz * dz + rc2);
      let vly = m * dz - spread, vlz = -m * dy, vry = m * dz + spread, vrz = vlz;
      const gk = this.gk[i];
      if (gk > 0.01) {
        const kg = k * gk, dl = this.dl[i], dr = this.dr[i];
        vry += V_GROUND_SLIP * kg * 2 * dr / (4 * dr * dr + rc2);
        vly -= V_GROUND_SLIP * kg * 2 * dl / (4 * dl * dl + rc2);
        let ay = dy, az = dz + 2 * dl, q = kg / (ay * ay + az * az + rc2);
        vry += -az * q * V_GROUND_SLIP; vrz += ay * q;
        ay = -dy; az = -dz + 2 * dr; q = -kg / (ay * ay + az * az + rc2);
        vly += -az * q * V_GROUND_SLIP; vlz += ay * q;
        vlz += V_REBOUND * kg / (dl + 0.3) * Math.min(1, Math.max(0, (2.7 - dl) / 1.3));
        vrz += V_REBOUND * kg / (dr + 0.3) * Math.min(1, Math.max(0, (2.7 - dr) / 1.3));
      }
      const s = this.s[i], wob = Math.min(age * 0.8, 1) * (0.35 + 0.05 * kb);
      vly += wob * Math.sin(s * 0.19 + time * 0.8); vlz += wob * 0.6 * Math.sin(s * 0.23 - time * 0.6 + 1.7);
      vry += wob * Math.sin(s * 0.17 - time * 0.7 + 4.1); vrz += wob * 0.6 * Math.sin(s * 0.21 + time * 0.9 + 0.4);
      this.yl[i] = yl + vly * dt; this.zl[i] = zl + vlz * dt;
      this.yr[i] = yr + vry * dt; this.zr[i] = zr + vrz * dt;
      if (((i + this.frame) & 1) === 0) {
        if (windAt) {
          windAt(this.ox[i], this.oy[i], this.oz[i], w);
          const free = (1 - held) * 2 * dt;
          this.ox[i] += w[0] * free; this.oz[i] += w[2] * free;
        }
        this._touch(i);
      }
    }
    while (this.count > 1 && this.age[(this.head - this.count + 1 + VORTEX_N) % VORTEX_N] > VORTEX_LIFE) this.count--;
  }

  _buildGrid(p) {
    const CELL = 7, G = 96;
    const gx0 = (this.gx0 = p.x - G * CELL * 0.5), gz0 = (this.gz0 = p.z - G * CELL * 0.5);
    const cell = this.cell, cellD = this.cellD;
    cell.fill(-1); cellD.fill(1e9);
    const inv = 1 / CELL;
    for (let r = 0; r < this.count; r++) {
      const i = (this.head - r + VORTEX_N) % VORTEX_N;
      if (r > 0 && this.k[i] < 0.05) continue;
      const x = this.ox[i] - gx0, z = this.oz[i] - gz0;
      let cx0 = Math.floor((x - V_REACH) * inv), cx1 = Math.floor((x + V_REACH) * inv);
      let cz0 = Math.floor((z - V_REACH) * inv), cz1 = Math.floor((z + V_REACH) * inv);
      if (cx1 < 0 || cz1 < 0 || cx0 >= G || cz0 >= G) continue;
      if (cx0 < 0) cx0 = 0; if (cz0 < 0) cz0 = 0; if (cx1 >= G) cx1 = G - 1; if (cz1 >= G) cz1 = G - 1;
      for (let cz = cz0; cz <= cz1; cz++) {
        const ez = (cz + 0.5) * CELL - z;
        for (let cx = cx0; cx <= cx1; cx++) {
          const ex = (cx + 0.5) * CELL - x, d2 = ex * ex + ez * ez, j = cz * G + cx;
          if (d2 < cellD[j]) { cellD[j] = d2; cell[j] = r; }
        }
      }
    }
  }

  nearest(x, y, z) {
    const CELL = 7, G = 96;
    const fx = (x - this.gx0) / CELL, fz = (z - this.gz0) / CELL;
    if (!(fx >= 0 && fz >= 0 && fx < G && fz < G)) return -1;
    let r = this.cell[(fz | 0) * G + (fx | 0)];
    if (r < 0) return -1;
    const ox = this.ox, oy = this.oy, oz = this.oz, n = this.count;
    let i = (this.head - r + VORTEX_N) % VORTEX_N;
    let dx = x - ox[i], dy = y - oy[i], dz = z - oz[i];
    let d2 = dx * dx + dy * dy + dz * dz;
    for (let step = 0; step < 10; step++) {
      if (r > 0) {
        const j = (i + 1) % VORTEX_N, ex = x - ox[j], ey = y - oy[j], ez = z - oz[j], e2 = ex * ex + ey * ey + ez * ez;
        if (e2 < d2) { r--; i = j; d2 = e2; continue; }
      }
      if (r < n - 1) {
        const j = (i - 1 + VORTEX_N) % VORTEX_N, ex = x - ox[j], ey = y - oy[j], ez = z - oz[j], e2 = ex * ex + ey * ey + ez * ez;
        if (e2 < d2) { r++; i = j; d2 = e2; continue; }
      }
      break;
    }
    return d2 > V_REACH * V_REACH ? -1 : r;
  }

  sample(x, y, z, out) {
    out[0] = 0; out[1] = 0; out[2] = 0; out[3] = 0;
    if (this.count < 1) return 0;
    const r = this.nearest(x, y, z);
    if (r < 0) return 0;
    const i = (this.head - r + VORTEX_N) % VORTEX_N;
    const dx = x - this.ox[i], dy = y - this.oy[i], dz = z - this.oz[i];
    const tx = this.tx[i], ty = this.ty[i], tz = this.tz[i];
    let fade = 1;
    if (r === 0) {
      const along = dx * tx + dy * ty + dz * tz;
      if (along > 0) { fade = 1 - along / V_LEAD; if (fade <= 0) return 0; }
    }
    const lx = this.lx[i], lz = this.lz[i], ux = this.ux[i], uy = this.uy[i], uz = this.uz[i];
    const py = dx * lx + dz * lz, pz = dx * ux + dy * uy + dz * uz;
    const k = this.k[i] * fade, rc2 = this.rc2[i];
    const as = this.asym[i], kR = k * (1 + as), kL = k * (1 - as);
    const yl = this.yl[i], zl = this.zl[i], yr = this.yr[i], zr = this.zr[i];
    const ey = py - yr, ez = pz - zr;
    let r2 = ey * ey + ez * ez;
    const rr2 = r2;
    let m = kR / (r2 + rc2);
    let vy = -ez * m, vz = ey * m;
    const r0 = this.r0[i], kin = V_K_IN * this.ki[i] * fade * (1 + k * 0.025);
    const rin = 0.6 + 1.1 * r0, INV_RIN2 = 1 / (rin * rin);
    let rr = Math.sqrt(r2), e = rr - r0;
    let ob = (ey / (rr + 1e-3) + 0.25) / 0.7; ob = ob < 0 ? 0 : ob > 1 ? 1 : ob;
    let q = 1 / (1 + e * e * INV_RIN2); q = q * q * kin * (1 + as) * e / (rr + 1e-3) * ob * ob * (3 - 2 * ob);
    vy -= ey * q; vz -= ez * q;
    const fy = py - yl, fz = pz - zl;
    r2 = fy * fy + fz * fz;
    m = -kL / (r2 + rc2);
    vy += -fz * m; vz += fy * m;
    rr = Math.sqrt(r2); e = rr - r0;
    ob = (-fy / (rr + 1e-3) + 0.25) / 0.7; ob = ob < 0 ? 0 : ob > 1 ? 1 : ob;
    q = 1 / (1 + e * e * INV_RIN2); q = q * q * kin * (1 - as) * e / (rr + 1e-3) * ob * ob * (3 - 2 * ob);
    vy -= fy * q; vz -= fz * q;
    const gk = this.gk[i];
    if (gk > 0.01) {
      let gz = pz - (zr - 2 * this.dr[i]);
      m = -kR * gk / (ey * ey + gz * gz + rc2);
      vy += -gz * m; vz += ey * m;
      gz = pz - (zl - 2 * this.dl[i]);
      m = kL * gk / (fy * fy + gz * gz + rc2);
      vy += -gz * m; vz += fy * m;
    }
    let ga = (rr2 < r2 ? rr2 : r2) * this.irx[i];
    ga = 1 / (1 + ga * ga);
    let va = this.ax[i] * ga * fade;
    const shelter = va / (this.ax0[i] || 1);
    const age = this.age[i];
    const amp = k * V_TURB * (0.5 + 0.5 * (age < 1.2 ? age / 1.2 : 1)) * (0.25 + 0.75 * ga);
    if (amp > 0.05) {
      const t = this.time, sa = this.s[i] + dx * tx + dy * ty + dz * tz;
      const a1 = 0.83 * sa + 1.9 * pz + 2.1 * t, a2 = 1.71 * sa - 1.3 * py - 3.3 * t + 1.3, a3 = 0.41 * sa + 2.3 * py + 1.7 * pz + 1.3 * t + 4.0;
      const s1 = Math.sin(a1), c1 = Math.cos(a1), s2 = Math.sin(a2), c2 = Math.cos(a2), s3 = Math.sin(a3), c3 = Math.cos(a3);
      vy += (s1 + c2 + s3) * 0.6 * amp;
      vz += (c1 + s2 - c3) * 0.6 * amp;
      va += (s1 * c2 + 0.7 * s3 * c1) * 0.3 * amp;
    }
    out[0] = lx * vy + ux * vz + tx * va;
    out[1] = uy * vz + ty * va;
    out[2] = lz * vy + uz * vz + tz * va;
    out[3] = shelter;
    return Math.sqrt(vy * vy + vz * vz) + this.ax[i] * ga * fade * 0.12;
  }

  core(r, side, out) {
    const i = (this.head - r + VORTEX_N) % VORTEX_N;
    const y = side < 0 ? this.yl[i] : this.yr[i], z = side < 0 ? this.zl[i] : this.zr[i];
    out.x = this.ox[i] + this.lx[i] * y + this.ux[i] * z;
    out.y = this.oy[i] + this.uy[i] * z;
    out.z = this.oz[i] + this.lz[i] * y + this.uz[i] * z;
    return i;
  }

  groundWind(i, side) {
    const h = side < 0 ? this.hl[i] : this.hr[i];
    return 2 * this.k[i] * this.gk[i] * h / (h * h + this.rc2[i]);
  }
}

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
    for (const a of [this.aPos, this.aQuat, this.aCol, this.aMisc]) { a.needsUpdate = true; }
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
    for (const a of [this.life, this.maxLife, this.size0, this.size1, this.alpha, this.type, this.grav, this.drag, this.stretch, this.add, this.seed, this.windK, this.wakeK]) a[i] = a[j];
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
    for (const a of [this.aPos, this.aVel, this.aCol, this.aMisc]) { a.needsUpdate = true; }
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
    this._tuft = null;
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
    return [s.r * k + a.r * 0.75, s.g * k + a.g * 0.75, s.b * k + a.b * 0.75];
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
    const dim = {
      drizzle: 0.72, rain: 0.5, storm: 0.34, fog: 0.6, cloudy: 0.8,
      overcast: 0.74, snow: 0.65, blizzard: 0.42, wind: 0.9,
    }[weather] ?? 1;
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

    const vx = G.player.vel?.x || 0, vy = G.player.vel?.y || 0, vz = G.player.vel?.z || 0;
    const yaw = G.player.yaw || 0;
    const fwd = speed > 0.8
      ? { x: vx / speed, y: 0, z: vz / speed }
      : { x: Math.sin(yaw), y: 0, z: Math.cos(yaw) };
    const broom = G.player.broom || {};
    const flight = {
      pos: p,
      fwd,
      yaw,
      roll: broom.bank || 0,
      speed,
      boosting: G.player.flightState === 'boost' || !!G.input?.held?.('sprint'),
      turnRate: broom.yawRate || 0,
    };

    this.vortex.update(dt, flying && speed > 0.8 ? flight : null, this.time, (x, y, z, out) => this.windAt(x, y, z, out));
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
    const c = straw ? [0.52, 0.47, 0.20] : [0.20, 0.36, 0.08];
    const v = rand(0.75, 1.25);
    this.flakes.spawn(x, y, z, vx, vy, vz, KIND.LEAF, rand(0.12, 0.24), c[0] * v, c[1] * v, c[2] * v, rand(2.2, 4.5), this.lit, rand(0.16, 0.34));
  }

  _pebble(x, y, z, vx, vy, vz, sand) {
    const v = rand(0.6, 1.15);
    const c = sand ? [0.62, 0.55, 0.42] : Math.random() < 0.55 ? [0.25, 0.245, 0.25] : [0.44, 0.38, 0.29];
    const size = sand ? rand(0.02, 0.05) : 0.05 + 0.24 * Math.pow(Math.random(), 2.6);
    this.flakes.spawn(x, y, z, vx, vy, vz, KIND.PEBBLE, size, c[0] * v, c[1] * v, c[2] * v, rand(2.0, 3.6), this.lit, rand(0.7, 1));
  }

  _puff(x, y, z, vx, vy, vz, sun, sand) {
    const c = sand ? [0.84, 0.76, 0.58] : [0.66, 0.60, 0.52];
    const b = rand(0.75, 1.05) * 0.78;
    this.sprites.spawn(x, y, z, vx, vy, vz, {
      type: SPR.PUFF, r: c[0] * sun[0] * b, g: c[1] * sun[1] * b, b: c[2] * sun[2] * b,
      alpha: rand(0.16, 0.36), size: rand(0.7, 1.5), grow: rand(3.4, 6.8), life: rand(1.6, 3.4),
      drag: 1.6, add: 0, wake: 0.25,
    });
  }

  _wisp(x, y, z, vx, vy, vz, sun, sand) {
    const c = sand ? [0.84, 0.76, 0.58] : [0.66, 0.60, 0.52];
    const b = rand(0.75, 1.05) * 0.8;
    this.sprites.spawn(x, y, z, vx, vy, vz, {
      type: SPR.PUFF, r: c[0] * sun[0] * b, g: c[1] * sun[1] * b, b: c[2] * sun[2] * b,
      alpha: rand(0.08, 0.17), size: rand(0.25, 0.5), grow: rand(0.8, 1.4), life: rand(0.9, 1.9),
      drag: rand(12, 18), grav: 0.6, add: 0, stretch: 0.045,
    });
  }

  _grit(x, y, z, vx, vy, vz, sand) {
    const c = sand ? [0.70, 0.62, 0.46] : Math.random() < 0.5 ? [0.34, 0.33, 0.33] : [0.50, 0.44, 0.34];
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
    const p = flight.pos, f = flight.fwd, v = G.player.vel || { x: 0, y: 0, z: 0 };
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

    const pick = (lat, back, lead = 0) => {
      const a = rand(-1, 1), b = rand(0, 1);
      const lx = a * lat, bx = -b * back + 1.5 + lead;
      return [p.x + rx * lx + (f.x / rl) * bx, p.z + rz * lx + (f.z / rl) * bx, lx];
    };

    if (below === SURF.FLOWERS || below === SURF.GRASS) {
      const pulse = 0.4 + 1.2 * (0.5 + 0.5 * Math.sin(this.time * 6.3 + 3 * Math.sin(this.time * 1.7))) * (0.6 + 0.4 * Math.sin(this.time * 2.9 + 1));
      const wakeK = this.vortex.strength || 13 * speedK * drive;
      const coreH = Math.max(agl - 0.15, 0.3);
      const reach = 1.2 * (0.4 + 0.42 * Math.sqrt(Math.max(wakeK, 0)) + 0.2 * coreH);
      const landScale = this.refAssist ? 0.55 : 1;
      let n = this._count(0, 900 * reach * (k / Math.sqrt(speedK)) * pulse * landScale, dt);
      if ((this._tuftT -= dt) <= 0 || !this._tuft) {
        this._tuftT = rand(0.05, 0.22);
        this._tuft = pick(reach * 0.7, 4.5, 1.2);
        this._tuftV = [rand(-3, 3), rand(1, 5.5), rand(-3, 3)];
      }
      for (let i = 0; i < n; i++) {
        const tuft = Math.random() < 0.35;
        let [x, z, off] = tuft ? this._tuft : pick(reach, 4.5, 1.2);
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
        const [x, z] = pick(2.2, 4);
        const gy = this.surfaceAt(x, z);
        this.sprites.spawn(x, gy + rand(0.3, 1.0), z, v.x * 0.4 + rand(-1, 1), rand(0.5, 2.5), v.z * 0.4 + rand(-1, 1), {
          type: SPR.BLOB, r: 1.0 * sun[0], g: 0.96 * sun[1], b: 0.78 * sun[2], alpha: 0.5, size: rand(0.03, 0.07),
          life: rand(1.5, 3.5), drag: 1.6, grav: 0.4, add: 0.6,
        });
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
        this.sprites.spawn(x, sy + rand(0, 0.2), z, v.x * dr + rx * out, up, v.z * dr + rz * out, {
          type: SPR.DROP, r: 0.86 * sun[0] * b, g: 0.94 * sun[1] * b, b: 1.0 * sun[2] * b,
          alpha: rand(0.35, 0.85), size: rand(0.018, 0.06), life: rand(0.6, 1.6),
          drag: 0.8, grav: 9.8, stretch: 0.020, add: 0.8, wind: 0.5, wake: 1,
        });
      }
      n = this._count(11, 260 * k, dt);
      for (let i = 0; i < n; i++) {
        const side = Math.random() < 0.5 ? -1 : 1;
        const lat = side * rand(0.0, 0.6), back = rand(0, 2);
        const x = p.x + rx * lat - (f.x / rl) * back, z = p.z + rz * lat - (f.z / rl) * back;
        this.sprites.spawn(x, sy + rand(0, 0.2), z, v.x * rand(0.5, 0.75) + rx * side * rand(1.0, 6.5), rand(1.5, 7.0), v.z * rand(0.5, 0.75) + rz * side * rand(1.0, 6.5), {
          type: SPR.BLOB, r: 0.82 * sun[0], g: 0.90 * sun[1], b: 0.96 * sun[2],
          alpha: rand(0.14, 0.30), size: rand(0.25, 0.55), grow: rand(0.8, 1.6), life: rand(0.5, 1.1),
          drag: 0.8, grav: 7.5, stretch: 0.014, add: 0.45, wind: 0.6,
        });
      }
      n = this._count(14, 900 * k, dt);
      for (let i = 0; i < n; i++) {
        const lat = rand(-2.4, 2.4), back = rand(-2.5, 3.0);
        const x = p.x + rx * lat - (f.x / rl) * back, z = p.z + rz * lat - (f.z / rl) * back;
        const b = rand(0.75, 1.2), dr = rand(0.3, 0.6);
        this.sprites.spawn(x, sy + rand(0.05, 0.45), z, v.x * dr + rx * lat * 0.8, rand(0.4, 3.2), v.z * dr + rz * lat * 0.8, {
          type: SPR.BLOB, r: 0.86 * sun[0] * b, g: 0.93 * sun[1] * b, b: 1.0 * sun[2] * b,
          alpha: rand(0.4, 0.85), size: rand(0.05, 0.13), life: rand(1.0, 2.4),
          drag: rand(14, 24), grav: 4.5, stretch: 0.006, add: 0.75,
        });
      }
      n = this._count(24, 110 * k, dt);
      for (let i = 0; i < n; i++) {
        const lat = rand(-2.2, 2.2), back = rand(-2, 3);
        const x = p.x + rx * lat - (f.x / rl) * back, z = p.z + rz * lat - (f.z / rl) * back;
        this.sprites.spawn(x, sy + rand(0.1, 0.6), z, v.x * 0.5, rand(0.3, 2.0), v.z * 0.5, {
          type: SPR.PUFF, r: 0.82 * sun[0], g: 0.90 * sun[1], b: 0.96 * sun[2],
          alpha: rand(0.07, 0.15), size: rand(0.25, 0.5), grow: rand(0.7, 1.3), life: rand(1.0, 2.0),
          drag: rand(12, 18), grav: 1.5, add: 0.3, stretch: 0.04,
        });
      }
      n = this._count(3, 60 * k, dt);
      for (let i = 0; i < n; i++) {
        const lat = rand(-1.6, 1.6), back = rand(0, 3);
        const x = p.x + rx * lat - (f.x / rl) * back, z = p.z + rz * lat - (f.z / rl) * back;
        this.sprites.spawn(x, sy + rand(0.2, 1.0), z, v.x * rand(0.15, 0.4) + rx * lat * 1.2, rand(0.8, 3.0), v.z * rand(0.15, 0.4) + rz * lat * 1.2, {
          type: SPR.PUFF, r: 0.80 * sun[0], g: 0.88 * sun[1], b: 0.94 * sun[2],
          alpha: rand(0.08, 0.17), size: rand(0.8, 1.5), grow: rand(3.0, 5.5), life: rand(1.4, 2.8), drag: 1.4, add: 0.25, wake: 0.3,
        });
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
          this.sprites.spawn(x, sy + rand(0.05, 0.3), z, ox, rand(0.3, 2.2), oz, {
            type: SPR.BLOB, r: 0.86 * sun[0] * b, g: 0.93 * sun[1] * b, b: 1.0 * sun[2] * b,
            alpha: rand(0.2, 0.5), size: rand(0.035, 0.10), life: rand(0.8, 1.8),
            drag: rand(14, 24), grav: 4.5, stretch: 0.006, add: 0.75,
          });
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
