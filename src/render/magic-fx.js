// 灵诀 visual layer: projectiles, trails, sigils, beams and lingering spell zones.
import * as THREE from 'three';

import { createAim } from './magic-aim.js';

const BEAM_STEPS = [0.45, 0.75, 1];
const ZERO = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _q = new THREE.Quaternion();

function dotTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.35, 'rgba(255,255,255,.85)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function runeTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.translate(128, 128);
  g.strokeStyle = 'rgba(255,255,255,.95)';
  g.lineWidth = 3;
  for (const r of [118, 96, 64]) {
    g.beginPath();
    g.arc(0, 0, r, 0, Math.PI * 2);
    g.stroke();
  }
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const r0 = i % 3 === 0 ? 100 : 108;
    g.beginPath();
    g.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
    g.lineTo(Math.cos(a) * 116, Math.sin(a) * 116);
    g.stroke();
  }
  g.lineWidth = 4;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const x = Math.cos(a) * 78, y = Math.sin(a) * 78;
    g.beginPath();
    g.moveTo(x - 10, y - 8);
    g.lineTo(x + 9, y - 12);
    g.lineTo(x + 2, y + 12);
    g.stroke();
  }
  g.beginPath();
  g.moveTo(-34, 30); g.lineTo(0, -44); g.lineTo(34, 30); g.closePath();
  g.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const colorOf = (value) => (value?.isColor ? value : new THREE.Color(value || '#ffffff'));
const matAdd = (color, opacity = 0.9) => new THREE.MeshBasicMaterial({
  color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false,
});

export class MagicFX {
  constructor(G, scene) {
    this.G = G;
    this.scene = scene;
    this.dot = dotTexture();
    this.rune = runeTexture();
    this.aim = null;
    this.beamAim = createAim();
    this.beamStart = new THREE.Vector3();
    this.projectiles = [];
    this.particles = [];
    this.rings = [];
    this.sigils = [];
    this.flashes = [];
    this.beams = [];
    this.zones = [];
    this.anims = [];
    this.timers = [];
    this.sparkAcc = 0;
    this.charge = null;
  }

  setAim(fn) { this.aim = fn; }

  hand(G = this.G, out = new THREE.Vector3()) {
    const p = G.player?.pos || ZERO;
    const yaw = G.player?.yaw || 0;
    return out.set(p.x + Math.sin(yaw) * 0.5, p.y + (G.player?.flying ? 1.4 : 1.24), p.z + Math.cos(yaw) * 0.5);
  }

  after(sec, fn) { this.timers.push({ t: sec, fn }); }

  surfaceY(x, z) {
    const h = this.G.world?.heightAt?.(x, z);
    if (!Number.isFinite(h)) return 0;
    return this.G.world?.isWater?.(x, z) ? 0 : h;
  }

  shake(amount, dur = 0.3) {
    this.G.world3d?.addShake?.(amount, dur);
  }

  sprite(pos, color, size, opacity = 1) {
    const mat = new THREE.SpriteMaterial({
      map: this.dot, color, transparent: true, opacity,
      blending: THREE.AdditiveBlending, depthWrite: false,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.position.copy(pos);
    sprite.scale.setScalar(size);
    this.scene.add(sprite);
    return sprite;
  }

  burst(pos, color, opts = {}) {
    if (!pos) return;
    const c = colorOf(color);
    const scale = Math.max(0.2, Number(opts.scale) || 1);
    const count = Math.max(4, Math.min(48, Math.round((Number(opts.count) || 12) * scale)));
    const geo = new THREE.BufferGeometry();
    const arr = new Float32Array(count * 3);
    const vel = [];
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * 0.25 * scale;
      arr[i * 3] = pos.x + Math.cos(a) * r;
      arr[i * 3 + 1] = pos.y + (Math.random() - 0.3) * 0.3 * scale;
      arr[i * 3 + 2] = pos.z + Math.sin(a) * r;
      const sp = (1.5 + Math.random() * 4.5) * scale;
      vel.push(new THREE.Vector3(Math.cos(a) * sp, (1 + Math.random() * 4) * scale, Math.sin(a) * sp));
    }
    geo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    const mat = new THREE.PointsMaterial({
      map: this.dot, color: c, size: (Number(opts.size) || 0.22) * scale,
      transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false,
    });
    const points = new THREE.Points(geo, mat);
    points.renderOrder = 22;
    this.scene.add(points);
    this.particles.push({ obj: points, vel, life: Number(opts.life) || 0.75, max: Number(opts.life) || 0.75, gravity: opts.gravity ?? 7 });
  }

  ring(pos, color, radius = 3, dur = 0.55, thickness = 0.14) {
    const geo = new THREE.RingGeometry(1 - thickness, 1, 56);
    const mesh = new THREE.Mesh(geo, matAdd(color, 0.85));
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(pos.x, (pos.y || 0) + 0.07, pos.z);
    mesh.scale.setScalar(Math.max(0.1, radius * 0.15));
    mesh.renderOrder = 20;
    this.scene.add(mesh);
    this.rings.push({ mesh, t: 0, dur, radius });
  }

  sigil(pos, color, radius = 5, dur = 1.2) {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({
      map: this.rune, color, transparent: true, opacity: 0.8,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    }));
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(pos.x, (pos.y || 0) + 0.09, pos.z);
    mesh.scale.setScalar(radius * 0.5);
    mesh.renderOrder = 19;
    this.scene.add(mesh);
    this.sigils.push({ mesh, t: 0, dur, radius });
  }

  flash(pos, color, size = 2, dur = 0.25) {
    const sprite = this.sprite(pos, color, size * 0.2, 0.9);
    this.flashes.push({ sprite, t: 0, dur, size });
  }

  flashAt(G, color = '#fff0c0') {
    const p = this.hand(G);
    this.flash(p, color, 2.4, 0.22);
    this.burst(p, color, { count: 16, scale: 0.8 });
  }

  // ---- projectiles ------------------------------------------------------------------------------------------------
  projectile(o = {}) {
    const color = colorOf(o.color);
    const size = Number(o.size) || 0.4;
    const group = new THREE.Group();
    let body;
    if (o.shape === 'lance') {
      body = new THREE.Mesh(new THREE.ConeGeometry(size * 0.6, size * 3.6, 6), matAdd(color, 0.95));
      body.rotation.x = Math.PI;
    } else {
      body = new THREE.Mesh(new THREE.SphereGeometry(size, 12, 10), matAdd(color, 0.95));
    }
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: this.dot, color, transparent: true, opacity: 0.85,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    glow.scale.setScalar(size * 7);
    group.add(body, glow);
    group.position.copy(o.origin);
    this.scene.add(group);
    const dir = o.dir.clone().normalize();
    const p = {
      group, body, glow, pos: group.position, vel: dir.clone().multiplyScalar(Number(o.speed) || 28),
      life: Number(o.life) || 2, max: Number(o.life) || 2, radius: Number(o.radius) || 0.5,
      color, size, gravity: Number(o.gravity) || 0, pierce: Math.max(0, Number(o.pierce) || 0),
      hits: new Set(), target: o.target || null, homing: Number(o.homing) || 0,
      trailT: 0, impact: o.impact || (() => {}), shape: o.shape || 'orb', element: o.element || 'sun',
    };
    this.projectiles.push(p);
    return p;
  }

  updateProjectiles(dt) {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;
      if (p.life <= 0) { this.removeProjectile(i); continue; }
      if (p.homing && p.target && !p.target.dead) {
        const tp = p.target.pos;
        _v.set(tp.x, tp.y + (p.target.height || 2) * 0.55, tp.z).sub(p.pos).normalize();
        p.vel.lerp(_v.multiplyScalar(p.vel.length()), Math.min(1, dt * p.homing));
      }
      if (p.gravity) p.vel.y -= p.gravity * dt;
      const dist = p.vel.length() * dt;
      const steps = Math.max(1, Math.min(8, Math.ceil(dist / 0.6)));
      let dead = false;
      for (let s = 0; s < steps && !dead; s++) {
        p.pos.addScaledVector(p.vel, dt / steps);
        const hit = this.queryHit(p);
        if (hit) {
          const point = p.pos.clone();
          this.flash(point, p.color, p.size * 4, 0.16);
          p.impact(point, hit);
          if (hit.reactor) p.hits.add(hit.reactor);
          if (!p.pierce) dead = true;
          else p.pierce -= 1;
        }
        if (!dead) {
          const gy = this.surfaceY(p.pos.x, p.pos.z);
          if (Number.isFinite(gy) && p.pos.y <= gy + 0.18) {
            const point = new THREE.Vector3(p.pos.x, gy, p.pos.z);
            this.flash(point, p.color, p.size * 3.5, 0.16);
            p.impact(point, { ground: true, dir: p.vel.clone().normalize() });
            dead = true;
          }
        }
      }
      p.trailT -= dt;
      if (p.trailT <= 0) {
        p.trailT = 0.024;
        const s = this.sprite(p.pos, p.color, p.size * (p.shape === 'lance' ? 2.2 : 2.8), 0.55);
        this.flashes.push({ sprite: s, t: 0, dur: 0.22, size: p.size * 3, fade: true });
      }
      if (p.shape === 'lance') {
        _q.setFromUnitVectors(UP, _v.copy(p.vel).normalize());
        p.group.quaternion.copy(_q);
      }
      p.glow.material.opacity = 0.6 + 0.25 * Math.sin(p.life * 30);
      if (dead) this.removeProjectile(i);
    }
  }

  queryHit(p) {
    const ref = this.G.world3d?.ref;
    if (!ref?.elements?.query) return null;
    const hits = ref.elements.query(p.pos, p.radius);
    for (const { reactor } of hits) {
      if (!reactor || reactor.dead || p.hits.has(reactor)) continue;
      return { reactor, dir: p.vel.clone().normalize(), point: p.pos.clone() };
    }
    return null;
  }

  removeProjectile(i) {
    const p = this.projectiles[i];
    if (!p) return;
    this.scene.remove(p.group);
    p.group.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) o.material.dispose();
    });
    this.projectiles.splice(i, 1);
  }

  // ---- zones -----------------------------------------------------------------------------------------------------
  zoneRain(pos, color, radius, duration, onImpact) {
    const group = new THREE.Group();
    group.position.set(pos.x, this.surfaceY(pos.x, pos.z), pos.z);
    const cloud = new THREE.Mesh(
      new THREE.SphereGeometry(1, 18, 10),
      new THREE.MeshBasicMaterial({ color: 0x2a3b52, transparent: true, opacity: 0.28, depthWrite: false }),
    );
    cloud.scale.set(radius * 0.8, radius * 0.18, radius * 0.8);
    cloud.position.y = 8.5;
    group.add(cloud);
    const n = 180;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * radius;
      arr[i * 3] = Math.cos(a) * r;
      arr[i * 3 + 1] = Math.random() * 8.5;
      arr[i * 3 + 2] = Math.sin(a) * r;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    const drops = new THREE.Points(geo, new THREE.PointsMaterial({
      map: this.dot, color, size: 0.14, transparent: true, opacity: 0.75,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    group.add(drops);
    this.scene.add(group);
    this.sigil(pos, color, radius, duration);
    const zone = { type: 'rain', group, drops, pos: group.position, radius, age: 0, dur: duration, tick: 0.5, onImpact, color: colorOf(color) };
    this.zones.push(zone);
    this.ring(zone.pos, color, radius, 0.9);
    return zone;
  }

  zoneTornado(pos, color, radius, duration, onImpact) {
    const group = new THREE.Group();
    const ground = this.surfaceY(pos.x, pos.z);
    group.position.set(pos.x, ground, pos.z);
    const n = 220;
    const arr = new Float32Array(n * 3);
    const seeds = [];
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 0.4 + Math.random() * radius * 0.45;
      const y = Math.random() * radius * 1.7;
      arr[i * 3] = Math.cos(a) * r;
      arr[i * 3 + 1] = y;
      arr[i * 3 + 2] = Math.sin(a) * r;
      seeds.push({ a, r, y, spin: 4 + Math.random() * 7, up: 1.4 + Math.random() * 3 });
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    const points = new THREE.Points(geo, new THREE.PointsMaterial({
      map: this.dot, color, size: 0.2, transparent: true, opacity: 0.75,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    group.add(points);
    this.scene.add(group);
    this.ring(group.position, color, radius, 1.1);
    const zone = { type: 'tornado', group, points, seeds, pos: group.position, radius, age: 0, dur: duration, tick: 0.4, onImpact, color: colorOf(color) };
    this.zones.push(zone);
    return zone;
  }

  zoneBubble(pos, color, radius, duration, onImpact) {
    const group = new THREE.Group();
    const ground = this.surfaceY(pos.x, pos.z);
    group.position.set(pos.x, ground + radius * 0.75, pos.z);
    const shell = new THREE.Mesh(
      new THREE.SphereGeometry(radius, 24, 16),
      new THREE.MeshBasicMaterial({
        color, transparent: true, opacity: 0.07, blending: THREE.AdditiveBlending,
        depthWrite: false, side: THREE.DoubleSide,
      }),
    );
    group.add(shell);
    const lattice = new THREE.Mesh(
      new THREE.SphereGeometry(radius * 1.005, 18, 12),
      new THREE.MeshBasicMaterial({
        color, transparent: true, opacity: 0.15, blending: THREE.AdditiveBlending,
        depthWrite: false, side: THREE.DoubleSide, wireframe: true,
      }),
    );
    group.add(lattice);
    this.ring(group.position, color, radius, 0.9);
    const n = 90;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, e = Math.acos(2 * Math.random() - 1), r = radius * 0.8;
      arr[i * 3] = Math.sin(e) * Math.cos(a) * r;
      arr[i * 3 + 1] = Math.cos(e) * r;
      arr[i * 3 + 2] = Math.sin(e) * Math.sin(a) * r;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    const motes = new THREE.Points(geo, new THREE.PointsMaterial({
      map: this.dot, color, size: 0.16, transparent: true, opacity: 0.8,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    group.add(motes);
    this.scene.add(group);
    const zone = { type: 'bubble', group, shell, lattice, motes, pos: group.position, radius, age: 0, dur: duration, tick: 0.7, onImpact, color: colorOf(color) };
    this.zones.push(zone);
    return zone;
  }

  updateZones(dt) {
    for (let i = this.zones.length - 1; i >= 0; i--) {
      const z = this.zones[i];
      z.age += dt;
      if (z.age >= z.dur) {
        this.burst(z.pos, z.color, { count: 24, scale: 1.4 });
        this.flash(z.pos, z.color, z.radius * 1.4, 0.3);
        this.scene.remove(z.group);
        z.group.traverse((o) => { o.geometry?.dispose?.(); o.material?.dispose?.(); });
        this.zones.splice(i, 1);
        continue;
      }
      z.tick -= dt;
      if (z.tick <= 0) {
        z.tick = z.type === 'rain' ? 0.5 : 0.4;
        z.onImpact?.(z.pos, { ground: true, tick: true, zone: z.type });
      }
      if (z.type === 'rain') {
        const arr = z.drops.geometry.attributes.position.array;
        for (let k = 0; k < arr.length; k += 3) {
          arr[k + 1] -= dt * 16;
          if (arr[k + 1] < 0) arr[k + 1] = 8.5;
        }
        z.drops.geometry.attributes.position.needsUpdate = true;
        z.group.rotation.y += dt * 0.15;
      } else if (z.type === 'tornado') {
        const arr = z.points.geometry.attributes.position.array;
        for (let k = 0; k < z.seeds.length; k++) {
          const s = z.seeds[k];
          s.a += s.spin * dt;
          s.y += s.up * dt;
          const r = z.radius * (0.08 + s.y / (z.radius * 1.7) * 0.5);
          arr[k * 3] = Math.cos(s.a) * r;
          arr[k * 3 + 1] = s.y;
          arr[k * 3 + 2] = Math.sin(s.a) * r;
          if (s.y > z.radius * 1.8) { s.y = 0; s.a = Math.random() * Math.PI * 2; }
        }
        z.points.geometry.attributes.position.needsUpdate = true;
        z.group.rotation.y += dt * 1.4;
      } else {
        z.shell.rotation.y += dt * 0.5;
        z.shell.rotation.x += dt * 0.2;
        z.lattice.rotation.y -= dt * 0.3;
        z.motes.rotation.y -= dt * 0.7;
        z.group.position.y += Math.sin(z.age * 1.4) * dt * 0.35;
      }
    }
  }

  // ---- cast forms -------------------------------------------------------------------------------------------------
  cast(spell, form, aim, onImpact) {
    const d = spell[form] || spell.small;
    const color = colorOf(spell.color);
    const el = spell.element;
    const origin = aim.origin;
    const dir = aim.dir;
    if (el === 'fire') {
      const big = form === 'big';
      const p = this.projectile({
        origin, dir, speed: d.speed, life: d.life, size: d.size, color, gravity: d.gravity,
        radius: d.radius * 0.45, impact: (point, hit) => {
          const wet = this.G.world?.isWater?.(point.x, point.z);
          this.burst(point, wet ? '#dfeef2' : (big ? '#ffb23a' : '#ff9a4a'), { count: wet ? 26 : (big ? 46 : 22), scale: big ? 2 : 1.1, gravity: 3 });
          this.ring(point, wet ? '#bfe6ff' : color, big ? 7 : 3, big ? 0.8 : 0.45);
          this.flash(point, wet ? '#dfeef2' : color, big ? 7 : 3, big ? 0.4 : 0.22);
          this.shake(big ? 0.5 : 0.16, big ? 0.45 : 0.25);
          this.G.audio?.play?.(wet ? 'steam' : (big ? 'explosion_large' : 'explosion_small'), { volume: big ? 0.75 : 0.55 });
          onImpact(point, hit);
          if (big) this.fireRing(point, color);
        },
      });
      p.element = 'fire';
      return { alive: true, stop() {} };
    }
    if (el === 'water') {
      if (form === 'big') {
        const point = aim.point.clone();
        point.y = this.surfaceY(point.x, point.z);
        this.sigil(point, color, d.radius, 1.4);
        this.after(0.55, () => {
          this.G.audio?.play?.('splash', { volume: 0.65 });
          this.zoneRain(point, color, d.radius, d.duration, onImpact);
          this.flash(point, color, d.radius * 0.8, 0.4);
          this.shake(0.18, 0.3);
        });
        return { alive: true, stop() {} };
      }
      const p = this.projectile({
        origin, dir, speed: d.speed, life: d.life, size: d.size, color, gravity: d.gravity, radius: d.radius * 0.4,
        impact: (point, hit) => {
          this.burst(point, color, { count: 24, scale: 1.25 });
          this.ring(point, color, d.radius, 0.5);
          this.flash(point, color, 3, 0.22);
          onImpact(point, hit);
        },
      });
      p.element = 'water';
      return { alive: true, stop() {} };
    }
    if (el === 'ice') {
      if (form === 'big') {
        this.groundAoe(aim.point, color, d.radius, 0.5, onImpact, 'ice');
        return { alive: true, stop() {} };
      }
      const p = this.projectile({
        origin, dir, speed: d.speed, life: d.life, size: d.size, color, shape: 'lance', radius: d.radius, pierce: d.pierce,
        impact: (point, hit) => {
          this.burst(point, color, { count: 18, scale: 1, gravity: 5 });
          this.flash(point, color, 2.6, 0.18);
          onImpact(point, hit);
        },
      });
      p.element = 'ice';
      return { alive: true, stop() {} };
    }
    if (el === 'wind') {
      if (form === 'big') {
        const point = aim.point.clone();
        point.y = this.surfaceY(point.x, point.z);
        this.sigil(point, color, d.radius, 1);
        this.after(0.35, () => {
          this.zoneTornado(point, color, d.radius, d.duration, onImpact);
          this.shake(0.2, 0.3);
        });
        return { alive: true, stop() {} };
      }
      this.gust(origin, dir, d.radius, color);
      const point = origin.clone().addScaledVector(dir, Math.min(12, d.range || 14));
      point.y = this.surfaceY(point.x, point.z);
      this.burst(point, color, { count: 26, scale: 1.4, gravity: 1 });
      this.after(0.08, () => onImpact(point, { ground: true, dir, cone: true }));
      return { alive: true, stop() {} };
    }
    if (el === 'thunder') {
      const at = aim.point.clone();
      at.y = this.surfaceY(at.x, at.z);
      const big = form === 'big';
      const strikes = big ? Math.max(3, Number(d.strikes) || 5) : 1;
      this.sigil(at, color, big ? d.radius * 2 : 2.2, big ? 1.1 : 0.5);
      for (let i = 0; i < strikes; i++) {
        const delay = (Number(d.delay) || 0.35) + i * 0.2;
        this.after(delay, () => {
          const off = i === 0 ? { x: 0, z: 0 } : { x: (Math.random() - 0.5) * d.radius * 1.6, z: (Math.random() - 0.5) * d.radius * 1.6 };
          const spot = new THREE.Vector3(at.x + off.x, at.y, at.z + off.z);
          this.lightning(spot, color, 1 + (big ? 0.7 : 0));
          this.ring(spot, color, 2.4, 0.35);
          this.flash(spot, color, 3.4, 0.18);
          onImpact(spot, { ground: true, tick: i > 0 });
        });
      }
      if (big) {
        this.after((Number(d.delay) || 0.5) + strikes * 0.2 + 0.15, () => {
          this.lightning(at, color, 2);
          this.burst(at, color, { count: 40, scale: 2, gravity: 4 });
          this.ring(at, color, d.radius, 0.8);
          this.flash(at, color, 7, 0.35);
          this.shake(0.5, 0.4);
        });
      }
      return { alive: true, stop() {} };
    }
    if (el === 'earth') {
      if (form === 'big') {
        this.meteor(aim.point, color, d.radius, onImpact);
        return { alive: true, stop() {} };
      }
      this.pillar(aim.point, color, d.radius, onImpact);
      return { alive: true, stop() {} };
    }
    if (el === 'sun') {
      if (form === 'big') return this.beam(aim, color, d, onImpact);
      const at = this.G.player?.pos || origin;
      const point = new THREE.Vector3(at.x, (at.y || 0) + 1.1, at.z);
      this.burst(point, color, { count: 34, scale: 2 });
      this.ring(point, color, d.radius, 0.7);
      this.flash(point, color, 6, 0.3);
      this.shake(0.14, 0.3);
      onImpact(point, { ground: true, self: true });
      return { alive: true, stop() {} };
    }
    if (el === 'moon') {
      if (form === 'big') {
        const point = aim.point.clone();
        point.y = this.surfaceY(point.x, point.z);
        this.sigil(point, color, d.radius, 1.2);
        this.after(0.3, () => {
          this.zoneBubble(point, color, d.radius, d.duration, onImpact);
          this.flash(point, color, 5, 0.35);
        });
        return { alive: true, stop() {} };
      }
      const target = this.findTarget(origin, dir, 20);
      const p = this.projectile({
        origin, dir, speed: d.speed, life: d.life, size: d.size, color, radius: d.radius, homing: d.homing, target,
        impact: (point, hit) => {
          this.burst(point, color, { count: 22, scale: 1.2, gravity: -1 });
          this.ring(point, color, 3, 0.5);
          this.flash(point, color, 3, 0.22);
          onImpact(point, hit);
        },
      });
      p.element = 'moon';
      return { alive: true, stop() {} };
    }
    return { alive: false, stop() {} };
  }

  findTarget(origin, dir, range) {
    const ref = this.G.world3d?.ref;
    if (!ref?.elements?.query) return null;
    const probe = origin.clone().addScaledVector(dir, range * 0.45);
    let best = null, bestScore = -1;
    for (const { reactor } of ref.elements.query(probe, range * 0.8)) {
      if (!reactor || reactor.dead) continue;
      _v.copy(reactor.pos).sub(origin);
      const d = _v.length();
      if (d < 1 || d > range) continue;
      const score = _v.normalize().dot(dir) - d / (range * 4);
      if (score > bestScore) { bestScore = score; best = reactor; }
    }
    return best;
  }

  gust(origin, dir, radius, color) {
    const n = 90;
    const arr = new Float32Array(n * 3);
    const seeds = [];
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const spread = Math.random() * radius * 0.5;
      arr[i * 3] = origin.x + Math.cos(a) * spread;
      arr[i * 3 + 1] = origin.y + (Math.random() - 0.5) * 2;
      arr[i * 3 + 2] = origin.z + Math.sin(a) * spread;
      seeds.push({ a, spread, d: Math.random() * 10, speed: 8 + Math.random() * 10 });
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    const points = new THREE.Points(geo, new THREE.PointsMaterial({
      map: this.dot, color, size: 0.24, transparent: true, opacity: 0.7,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    this.G.audio?.play?.('cast_wind', { volume: 0.65 });
    this.scene.add(points);
    this.particles.push({ obj: points, gust: { dir: dir.clone(), seeds, origin: origin.clone() }, vel: [], life: 0.9, max: 0.9, gravity: 0 });
  }

  groundAoe(point, color, radius, delay, onImpact, kind = 'ice') {
    const at = point.clone();
    at.y = this.surfaceY(at.x, at.z);
    this.sigil(at, color, radius, 0.8);
    this.after(delay, () => {
      if (kind === 'ice') this.spikes(at, color, radius);
      this.G.audio?.play?.('ice_shatter', { volume: 0.7 });
      this.burst(at, color, { count: 38, scale: 1.8, gravity: 4 });
      this.ring(at, color, radius, 0.7);
      this.flash(at, color, 5, 0.3);
      this.shake(0.3, 0.35);
      onImpact(at, { ground: true });
    });
  }

  spikes(point, color, radius) {
    const group = new THREE.Group();
    const n = 12;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.2;
      const r = radius * (0.35 + Math.random() * 0.45);
      const h = radius * (0.45 + Math.random() * 0.4);
      const cone = new THREE.Mesh(new THREE.ConeGeometry(radius * 0.1, h, 5), matAdd(color, 0.85));
      cone.position.set(Math.cos(a) * r, h * 0.35 - 0.3, Math.sin(a) * r);
      cone.rotation.z = (Math.random() - 0.5) * 0.25;
      cone.scale.y = 0.01;
      group.add(cone);
    }
    group.position.copy(point);
    this.scene.add(group);
    this.anims.push({
      t: 0, dur: 0.35,
      update: (k) => { for (const c of group.children) c.scale.y = Math.max(0.01, k); },
      done: () => {},
    });
    this.after(3.2, () => {
      this.scene.remove(group);
      group.traverse((o) => { o.geometry?.dispose?.(); o.material?.dispose?.(); });
    });
  }

  pillar(point, color, radius, onImpact) {
    const at = point.clone();
    at.y = this.surfaceY(at.x, at.z);
    const group = new THREE.Group();
    const rocks = [];
    const tops = [];
    for (let i = 0; i < 3; i++) {
      const rock = new THREE.Mesh(
        new THREE.DodecahedronGeometry(radius * (0.28 + Math.random() * 0.18), 0),
        new THREE.MeshStandardMaterial({ color: 0x7a6a58, roughness: 0.95, flatShading: true }),
      );
      rock.position.set((Math.random() - 0.5) * radius * 0.4, -4 + Math.random(), (Math.random() - 0.5) * radius * 0.4);
      rock.scale.y = 1.6 + Math.random();
      group.add(rock);
      rocks.push(rock);
      tops.push(4.1 + Math.random() * 0.5);
    }
    group.position.copy(at);
    this.scene.add(group);
    this.sigil(at, color, radius, 0.6);
    this.anims.push({
      t: 0, dur: 0.28,
      update: (k) => {
        for (let i = 0; i < rocks.length; i++) rocks[i].position.y = -4 + k * tops[i];
      },
      done: () => {
        this.burst(at, color, { count: 26, scale: 1.5, gravity: 6 });
        this.ring(at, color, radius, 0.5);
        this.shake(0.28, 0.3);
        onImpact(at, { ground: true });
      },
    });
    this.after(2.8, () => {
      this.scene.remove(group);
      group.traverse((o) => { o.geometry?.dispose?.(); o.material?.dispose?.(); });
    });
  }

  meteor(point, color, radius, onImpact) {
    const at = point.clone();
    at.y = this.surfaceY(at.x, at.z);
    const start = at.clone().add(new THREE.Vector3(2.5, 38, 1.5));
    const mesh = new THREE.Mesh(
      new THREE.DodecahedronGeometry(radius * 0.28, 0),
      new THREE.MeshStandardMaterial({ color: 0x6f5a45, roughness: 1, flatShading: true, emissive: 0x3a1a08 }),
    );
    mesh.position.copy(start);
    this.scene.add(mesh);
    this.sigil(at, color, radius, 1.1);
    this.anims.push({
      t: 0, dur: 0.72,
      update: (k) => {
        mesh.position.lerpVectors(start, at, k * k);
        if (Math.random() < 0.6) this.burst(mesh.position, '#ffb066', { count: 4, scale: 0.6, gravity: 2 });
      },
      done: () => {
        this.G.audio?.play?.('explosion_large', { volume: 0.8 });
        this.burst(at, color, { count: 60, scale: 2.6, gravity: 7 });
        this.ring(at, color, radius, 0.9);
        this.flash(at, color, 9, 0.4);
        this.shake(0.65, 0.55);
        onImpact(at, { ground: true, heavy: true });
        this.after(0.6, () => {
          this.scene.remove(mesh);
          mesh.geometry.dispose();
          mesh.material.dispose();
        });
      },
    });
  }

  fireRing(point, color) {
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const p = new THREE.Vector3(point.x + Math.cos(a) * 5.4, point.y, point.z + Math.sin(a) * 5.4);
      p.y = this.surfaceY(p.x, p.z);
      this.sigil(p, color, 1.6, 0.7);
      this.after(0.1 + i * 0.02, () => this.flash(p, color, 2.2, 0.5));
    }
  }

  lightning(point, color, scale = 1) {
    const from = point.clone().add(new THREE.Vector3(0, 20 * scale, 0));
    const segments = 9;
    const pts = [];
    for (let i = 0; i <= segments; i++) {
      const k = i / segments;
      const p = from.clone().lerp(point, k);
      if (i > 0 && i < segments) {
        p.x += (Math.random() - 0.5) * 3.4 * scale;
        p.z += (Math.random() - 0.5) * 3.4 * scale;
      }
      pts.push(p);
    }
    const lineMat = new THREE.LineBasicMaterial({
      color, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false,
    });
    const coreMat = new THREE.LineBasicMaterial({
      color: 0xffffff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false,
    });
    const lines = [];
    for (const [mat, off] of [[lineMat, 0], [coreMat, 0.35], [lineMat, -0.5]]) {
      const shifted = pts.map((p) => p.clone().add(new THREE.Vector3(off, 0, off * 0.6)));
      const geo = new THREE.BufferGeometry().setFromPoints(shifted);
      const line = new THREE.Line(geo, mat);
      this.scene.add(line);
      lines.push({ line, geo });
    }
    this.after(0.26, () => {
      for (const { line, geo } of lines) {
        this.scene.remove(line);
        geo.dispose();
      }
      lineMat.dispose();
      coreMat.dispose();
    });
    this.G.audio?.play?.('zap', { volume: 0.55 });
    this.flash(point, color, 4.5 * scale, 0.2);
    this.shake(0.16 * scale, 0.3);
  }

  beam(aim, color, d, onImpact) {
    const group = new THREE.Group();
    const core = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.22, 1, 10, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    const glow = new THREE.Mesh(
      new THREE.CylinderGeometry(0.5, 0.85, 1, 10, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xffc24a, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
    );
    group.add(core, glow);
    this.scene.add(group);
    const handle = {
      alive: true, group, core, glow, acc: 0,
      stop: () => {
        if (!handle.alive) return;
        handle.alive = false;
        this.scene.remove(group);
        core.geometry.dispose(); core.material.dispose();
        glow.geometry.dispose(); glow.material.dispose();
      },
    };
    this.beams.push(handle);
    this.burst(aim.origin, color, { count: 26, scale: 1.3 });
    return handle;
  }

  updateBeams(dt) {
    if (!this.beams.length) return;
    const aim = this.aim?.(this.G, this.beamAim);
    for (let i = this.beams.length - 1; i >= 0; i--) {
      const b = this.beams[i];
      if (!b.alive) { this.beams.splice(i, 1); continue; }
      if (!aim) continue;
      const start = this.hand(this.G, this.beamStart);
      const end = aim.point;
      const dir = _v.copy(end).sub(start);
      const len = Math.max(0.5, dir.length());
      const mid = _w.copy(start).addScaledVector(dir, 0.5);
      b.group.position.copy(mid);
      _q.setFromUnitVectors(UP, dir.normalize());
      b.group.quaternion.copy(_q);
      b.core.scale.set(1, len, 1);
      b.glow.scale.set(1 + Math.sin(this.G.time?.now || 0) * 0.1, len, 1);
      b.acc += dt;
      if (b.acc >= 0.12) {
        b.acc = 0;
        for (const k of BEAM_STEPS) {
          const p = start.clone().lerp(end, k);
          this.G.combat?.impact?.(this.G, 'sun', 'big', p, { tick: true });
        }
        this.burst(end, '#ffd27a', { count: 5, scale: 0.7, gravity: 1 });
      }
      this.sparkAcc += dt;
      if (this.sparkAcc > 0.05) {
        this.sparkAcc = 0;
        const p = _w.copy(start).lerp(end, Math.random() * 0.9);
        p.x += (Math.random() - 0.5) * 0.5;
        p.y += (Math.random() - 0.5) * 0.5;
        p.z += (Math.random() - 0.5) * 0.5;
        const s = this.sprite(p, '#ffe8a8', 0.5, 0.7);
        this.flashes.push({ sprite: s, t: 0, dur: 0.16, size: 0.9, fade: true });
      }
    }
  }

  // ---- charge -----------------------------------------------------------------------------------------------------
  setCharge(G, ratio, color) {
    if (!(ratio > 0)) { this.clearCharge(G, false); return; }
    const c = colorOf(color || '#ffd27a');
    if (!this.charge) {
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.82, 1, 48), matAdd(c, 0.65));
      ring.rotation.x = -Math.PI / 2;
      this.scene.add(ring);
      const group = new THREE.Group();
      for (let i = 0; i < 16; i++) {
        const s = this.sprite(new THREE.Vector3(), c, 0.16, 0.8);
        group.add(s);
      }
      this.scene.add(group);
      this.charge = { ring, group, color: c };
    }
    this.charge.ratio = ratio;
    this.charge.color = c;
    this.charge.ring.material.color.copy(c);
    this.charge.ring.material.opacity = 0.35 + ratio * 0.45;
  }

  updateCharge() {
    const c = this.charge;
    if (!c) return;
    const p = this.G.player?.pos;
    if (!p) return;
    const t = this.G.time?.now || 0;
    c.ring.position.set(p.x, (p.y || 0) + 0.08, p.z);
    c.ring.scale.setScalar(1.6 + c.ratio * 1.8 + Math.sin(t * 6) * 0.08);
    this.hand(this.G, c.group.position);
    for (let i = 0; i < c.group.children.length; i++) {
      const s = c.group.children[i];
      const a = t * 2.4 + (i / c.group.children.length) * Math.PI * 2;
      const r = 0.45 + c.ratio * 0.35;
      s.position.set(Math.cos(a) * r, Math.sin(a * 1.3) * r * 0.5, Math.sin(a) * r);
      s.material.opacity = 0.35 + c.ratio * 0.55;
      s.scale.setScalar(0.1 + c.ratio * 0.1);
    }
  }

  clearCharge(G, explode = true) {
    const c = this.charge;
    if (!c) return;
    this.charge = null;
    if (explode) {
      this.burst(this.hand(G), c.color, { count: 22, scale: 1 });
      this.flash(this.hand(G), c.color, 2.2, 0.2);
    }
    this.scene.remove(c.ring, c.group);
    c.ring.geometry.dispose(); c.ring.material.dispose();
    c.group.traverse((o) => { o.material?.dispose?.(); });
  }

  // ---- frame -----------------------------------------------------------------------------------------------------
  update(dt) {
    this.updateProjectiles(dt);
    this.updateBeams(dt);
    this.updateZones(dt);
    this.updateCharge();
    for (let i = this.timers.length - 1; i >= 0; i--) {
      const t = this.timers[i];
      t.t -= dt;
      if (t.t <= 0) { this.timers.splice(i, 1); try { t.fn(); } catch { /* ignore */ } }
    }
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.t += dt;
      const k = Math.min(1, r.t / r.dur);
      r.mesh.scale.setScalar(Math.max(0.1, r.radius * (0.15 + k * 0.85)));
      r.mesh.material.opacity = (1 - k) * 0.85;
      if (k >= 1) {
        this.scene.remove(r.mesh);
        r.mesh.geometry.dispose(); r.mesh.material.dispose();
        this.rings.splice(i, 1);
      }
    }
    for (let i = this.sigils.length - 1; i >= 0; i--) {
      const s = this.sigils[i];
      s.t += dt;
      const k = Math.min(1, s.t / s.dur);
      s.mesh.rotation.z += dt * 0.5;
      s.mesh.material.opacity = (1 - k) * 0.8;
      s.mesh.scale.setScalar(s.radius * (0.45 + Math.min(0.2, s.t * 0.3)));
      if (k >= 1) {
        this.scene.remove(s.mesh);
        s.mesh.geometry.dispose(); s.mesh.material.dispose();
        this.sigils.splice(i, 1);
      }
    }
    for (let i = this.flashes.length - 1; i >= 0; i--) {
      const f = this.flashes[i];
      f.t += dt;
      const k = Math.min(1, f.t / f.dur);
      f.sprite.material.opacity = (1 - k) * 0.9;
      f.sprite.scale.setScalar(f.size * (f.fade ? 1 + k * 0.5 : 0.4 + k * 0.8));
      if (k >= 1) {
        this.scene.remove(f.sprite);
        f.sprite.material.dispose();
        this.flashes.splice(i, 1);
      }
    }
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const b = this.particles[i];
      b.life -= dt;
      const arr = b.obj.geometry.attributes.position.array;
      if (b.gust) {
        const dir = b.gust.dir;
        for (let k = 0; k < b.gust.seeds.length; k++) {
          const s = b.gust.seeds[k];
          s.d += s.speed * dt;
          const spread = s.spread * (1 + s.d * 0.12);
          arr[k * 3] = b.gust.origin.x + Math.cos(s.a) * spread + dir.x * s.d;
          arr[k * 3 + 1] = b.gust.origin.y + (Math.random() - 0.5) * 0.2;
          arr[k * 3 + 2] = b.gust.origin.z + Math.sin(s.a) * spread + dir.z * s.d;
        }
      } else {
        for (let k = 0; k < b.vel.length; k++) {
          const v = b.vel[k];
          arr[k * 3] += v.x * dt;
          arr[k * 3 + 1] += v.y * dt;
          arr[k * 3 + 2] += v.z * dt;
          v.y -= (b.gravity ?? 7) * dt;
        }
      }
      b.obj.geometry.attributes.position.needsUpdate = true;
      b.obj.material.opacity = Math.max(0, b.life / b.max) * 0.95;
      if (b.life <= 0) {
        this.scene.remove(b.obj);
        b.obj.geometry.dispose();
        b.obj.material.dispose();
        this.particles.splice(i, 1);
      }
    }
    for (let i = this.anims.length - 1; i >= 0; i--) {
      const a = this.anims[i];
      a.t += dt;
      const k = Math.min(1, a.t / a.dur);
      a.update?.(k, a);
      if (k >= 1) {
        this.anims.splice(i, 1);
        try { a.done?.(); } catch { /* ignore */ }
      }
    }
  }

  clear() {
    const drop = (obj) => {
      this.scene.remove(obj);
      obj.traverse?.((o) => { o.geometry?.dispose?.(); o.material?.dispose?.(); });
    };
    for (const p of this.projectiles) drop(p.group);
    this.projectiles.length = 0;
    for (const b of this.beams) b.stop?.();
    this.beams.length = 0;
    for (const z of this.zones) drop(z.group);
    this.zones.length = 0;
    for (const r of this.rings) drop(r.mesh);
    this.rings.length = 0;
    for (const s of this.sigils) drop(s.mesh);
    this.sigils.length = 0;
    for (const f of this.flashes) drop(f.sprite);
    this.flashes.length = 0;
    for (const b of this.particles) drop(b.obj);
    this.particles.length = 0;
    this.timers.length = 0;
    this.anims.length = 0;
    this.clearCharge(this.G, false);
  }
}
