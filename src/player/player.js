// Owner movement: walk, run, jump, dodge, broom flight and hover.
import { createInput } from '../core/input.js';

const FLOAT_DEPTH = .72;
const WALK = 4;
const RUN = 7;
const FLY = 14;
const BOOST = 26;
const GRAVITY = 24;
const JUMP_V = 8.5;
const MAX_ALT = 140;

export const playerSystem = {
  name: 'player',
  saveAs: 'owner',
  pos: { x: 300, y: 0, z: 314 },
  yaw: 0,
  moveYaw: 0,
  speed: WALK,
  flying: false,
  sprinting: false,
  grounded: true,
  swimming: false,
  vy: 0,
  dodgeT: 0,
  dodgeCd: 0,
  dashX: 0,
  dashZ: 1,
  flightState: 'hover',
  pose: 'stand',
  using: null,

  init(G) {
    const o = G.state?.owner || {};
    const spawn = G.world?.data?.spawn ?? { x: 300, z: 314 };
    const valid = Number.isFinite(o.x) && Number.isFinite(o.z) && G.world?.inBounds?.(o.x, o.z) !== false;
    this.pos.x = valid ? o.x : spawn.x;
    this.pos.z = valid ? o.z : spawn.z;
    this.pos.y = valid && Number.isFinite(o.y) ? o.y : (G.world?.heightAt(this.pos.x, this.pos.z) ?? 0);
    this.yaw = o.yaw ?? 0;
    this.moveYaw = this.yaw;
    this.flying = valid && !!o.flying;
    this.sprinting = false;
    this.swimming = false;
    this.grounded = !this.flying;
    this.vy = 0;
    this.dodgeT = 0;
    this.dodgeCd = 0;
    this.flightState = 'hover';
    this.input = G.input || createInput();
    G.input = this.input;
    G.player = this;
  },

  restoreGround(G) {
    const world = G.world;
    const { x, y, z } = this.pos;
    const ground = G.collision?.groundAt?.(x, z, y, .25) ?? world.heightAt(x, z);
    const water = world.waterAt(x, z);
    this.swimming = false;
    if (this.flying) {
      this.pos.y = Math.max(y, Math.max(ground, water) + .9);
    } else if (ground < water && Math.abs(y - Math.max(ground, water - FLOAT_DEPTH)) < .01) {
      this.pos.y = Math.max(ground, water - FLOAT_DEPTH);
      this.swimming = ground < water - FLOAT_DEPTH;
      this.grounded = !this.swimming;
    } else if (world.isWater(x, z) && ground <= water + .35) {
      const spawn = world.data.spawn;
      this.pos.x = spawn.x;
      this.pos.z = spawn.z;
      this.pos.y = world.heightAt(spawn.x, spawn.z);
    } else {
      this.pos.y = ground;
    }
  },

  update(G, dt) {
    if (G.titleOpen || G.shopOpen || G.bagOpen || G.settingsOpen || G.journalOpen || G.radialOpen || G.mapOpen || G.photo?.drives?.() || G.buildOpen) return;
    const input = this.input;
    if (!input) return;
    if (G.mode !== 'avatar') {
      for (const action of ['jump', 'broom', 'pet', 'dodge', 'attack', 'interact', 'heal']) input.pressed(action);
      this.sprinting = false;
      return;
    }

    // Sitting or lying on furniture: stay put; any move key stands up (E is the “stand up” prompt).
    if (this.using) {
      for (const action of ['jump', 'broom', 'dodge']) input.pressed(action);
      if (input.pressed('pet')) G.catgirl?.pet?.(G);
      const axis = input.axis();
      if (axis.x || axis.y) G.furniture?.release?.(G, 'owner');
      return;
    }

    this.dodgeCd = Math.max(0, this.dodgeCd - dt);
    if (input.pressed('broom')) this.toggleBroom(G);
    if (input.pressed('pet')) G.catgirl?.pet?.(G);
    if (input.pressed('dodge')) this.tryDodge(G);

    const axis = input.axis();
    const moving = !!(axis.x || axis.y);
    const sprint = input.held('sprint');
    this.sprinting = sprint && moving && !this.flying;
    let vx = 0;
    let vz = 0;
    if (this.dodgeT > 0) {
      this.dodgeT = Math.max(0, this.dodgeT - dt);
      vx = this.dashX * 16;
      vz = this.dashZ * 16;
    } else if (moving) {
      const len = Math.hypot(axis.x, axis.y) || 1;
      const forward = axis.y;
      const side = axis.x;
      const sin = Math.sin(this.moveYaw);
      const cos = Math.cos(this.moveYaw);
      const dirX = (side * cos + forward * sin) / len;
      const dirZ = (-side * sin + forward * cos) / len;
      const speed = this.flying ? (sprint ? BOOST : FLY) : (sprint ? RUN : WALK);
      vx = dirX * speed;
      vz = dirZ * speed;
      this.yaw = Math.atan2(dirX, dirZ);
    }

    if (!this.flying && G.world?.waterAt) {
      const immersion = G.world.waterAt(this.pos.x, this.pos.z) - this.pos.y;
      const drag = 1 - .52 * Math.min(1, Math.max(0, immersion / FLOAT_DEPTH));
      vx *= drag;
      vz *= drag;
    }
    this.pos.x += vx * dt;
    this.pos.z += vz * dt;
    const b = G.world?.data?.bounds;
    if (b) {
      this.pos.x = Math.max(b.x0 + 2, Math.min(b.x1 - 2, this.pos.x));
      this.pos.z = Math.max(b.z0 + 2, Math.min(b.z1 - 2, this.pos.z));
    }
    G.collision?.resolve?.(this.pos, 0.35, 1.6);

    const baseGround = G.world?.heightAt(this.pos.x, this.pos.z) ?? 0;
    const level = G.world?.waterAt?.(this.pos.x, this.pos.z) ?? -Infinity;
    const support = this.pos.y + (this.swimming ? FLOAT_DEPTH : .75);
    const ground = this.flying ? baseGround : (G.collision?.groundAt?.(this.pos.x, this.pos.z, support) ?? baseGround);
    if (this.flying) {
      input.pressed('jump');
      this.grounded = false;
      this.vy = 0;
      let state = 'hover';
      if (input.held('jump')) { this.pos.y += 10 * dt; state = 'up'; }
      else if (input.held('descend')) { this.pos.y -= 10 * dt; state = 'down'; }
      if (sprint && moving) state = 'boost';
      this.flightState = state;
      const flightGround = G.collision?.groundAt?.(this.pos.x, this.pos.z, this.pos.y, 0.25) ?? baseGround;
      const floor = G.world?.isWater?.(this.pos.x, this.pos.z) ? Math.max(G.world.waterAt?.(this.pos.x, this.pos.z) ?? 0, flightGround) : flightGround;
      this.pos.y = Math.max(floor + 0.9, Math.min(G.world?.expanded ? 1200 : MAX_ALT, this.pos.y));
      const ceiling = G.collision?.ceilingAt?.(this.pos.x, this.pos.z, this.pos.y + 0.1) ?? Infinity;
      if (ceiling < Infinity && this.pos.y + 1.6 > ceiling) this.pos.y = ceiling - 1.6;
      return;
    }

    const floatY = level - FLOAT_DEPTH;
    if (ground < floatY && this.pos.y <= floatY && this.vy <= 0) {
      input.pressed('jump');
      this.floatAt(floatY);
      return;
    }
    if (this.swimming) {
      input.pressed('jump');
      this.swimming = false;
      this.grounded = true;
    } else if (this.grounded && input.pressed('jump')) {
      this.vy = JUMP_V;
      this.grounded = false;
      this.flightState = 'air';
      G.events.emit('player:jump', { air: false });
    }
    if (!this.grounded) {
      if (input.held('jump') && this.vy < 0) {
        this.vy = Math.max(this.vy, -3.2);
        this.flightState = 'glide';
      } else {
        this.flightState = 'air';
      }
      this.vy -= GRAVITY * dt;
      this.pos.y += this.vy * dt;
      const ceiling = G.collision?.ceilingAt?.(this.pos.x, this.pos.z, this.pos.y + 0.1) ?? Infinity;
      if (ceiling < Infinity && this.pos.y + 1.6 > ceiling) {
        this.pos.y = ceiling - 1.6;
        this.vy = Math.min(0, this.vy);
      }
      if (ground < floatY && this.pos.y <= floatY && this.vy <= 0) {
        this.floatAt(floatY);
      } else if (this.pos.y <= ground) {
        this.pos.y = ground;
        this.vy = 0;
        this.grounded = true;
        this.flightState = 'hover';
      }
    } else {
      if (this.pos.y - ground > 0.65) {
        this.grounded = false;
        this.vy = 0;
        this.flightState = 'air';
      } else {
        this.pos.y = ground;
        this.flightState = 'hover';
      }
    }
  },

  floatAt(y) {
    this.pos.y = y;
    this.vy = 0;
    this.dodgeT = 0;
    this.swimming = true;
    this.grounded = false;
    this.flightState = 'hover';
  },

  toggleBroom(G) {
    let ground = G.world?.heightAt(this.pos.x, this.pos.z) ?? 0;
    if (this.flying && G.world?.expanded) {
      ground = G.collision?.groundAt?.(this.pos.x, this.pos.z, this.pos.y, 0.25) ?? ground;
    }
    if (this.flying && G.world?.expanded && G.world.isWater(this.pos.x, this.pos.z)
      && ground <= G.world.waterAt(this.pos.x, this.pos.z) + 0.35) {
      G.log(G.t('realms.landOnShore'));
      return;
    }
    this.flying = !this.flying;
    this.input?.pressed?.('jump');
    if (this.flying) {
      this.swimming = false;
      const level = G.world?.waterAt?.(this.pos.x, this.pos.z) ?? -Infinity;
      this.pos.y = Math.max(this.pos.y, ground + 1.4, level + .9);
      this.grounded = false;
      this.vy = 0;
      this.flightState = 'hover';
      G.log(G.t('log.broomOn'));
    } else {
      this.pos.y = ground;
      this.grounded = true;
      this.vy = 0;
      this.flightState = 'hover';
      G.log(G.t('log.broomOff'));
    }
    G.events.emit('player:broom', { on: this.flying, x: this.pos.x, z: this.pos.z });
  },

  tryDodge(G) {
    if (this.flying || !this.grounded || this.dodgeCd > 0) return false;
    const axis = this.input.axis();
    let dx = axis.x;
    let dz = axis.y;
    if (dx || dz) {
      const sin = Math.sin(this.moveYaw);
      const cos = Math.cos(this.moveYaw);
      const x = axis.x;
      const y = axis.y;
      dx = x * cos + y * sin;
      dz = -x * sin + y * cos;
    } else {
      dx = Math.sin(this.yaw);
      dz = Math.cos(this.yaw);
    }
    const len = Math.hypot(dx, dz) || 1;
    this.dashX = dx / len;
    this.dashZ = dz / len;
    this.dodgeT = 0.18;
    this.dodgeCd = 0.85;
    this.yaw = Math.atan2(this.dashX, this.dashZ);
    G.events.emit('player:dodge', { x: this.dashX, z: this.dashZ });
    return true;
  },

  setFlying(on) {
    this.flying = !!on;
    this.swimming = false;
    this.grounded = !this.flying;
    this.vy = 0;
  },

  snapshot(G) {
    // Saved while lying in bed: store the spot beside it so a reload does not start inside the frame.
    const pt = this.using && G?.furniture?.slotPoint?.(G, this.using.uid, this.using.slot, {});
    if (pt) return { x: pt.ax, y: pt.floorY, z: pt.az, yaw: this.yaw, flying: false };
    return { x: this.pos.x, y: this.pos.y, z: this.pos.z, yaw: this.yaw, flying: this.flying };
  },
};
