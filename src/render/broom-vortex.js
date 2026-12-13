// 扫帚尾涡环形缓冲、演化与空间采样。
import * as THREE from 'three';

const FIELDS = ['ox', 'oy', 'oz', 'tx', 'ty', 'tz', 'lx', 'lz', 'ux', 'uy', 'uz', 'yl', 'zl', 'yr', 'zr', 'hl', 'hr', 'dl', 'dr', 'gk', 'kb', 'k', 'ki', 'r0', 'rc2', 'age', 'ax0', 'ax', 'irx', 'asym', 's'];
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

export class VortexWake {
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
    for (const key of FIELDS) {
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
