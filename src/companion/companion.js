// Companion follow, Q form and commands; the only writer of the catgirl's actual position.
import { anchorOf } from '../world/locations.js';
import { getActor, trackActors } from '../core/actors.js';

const EASE = 4;
const MAX_SPEED = 8;
const SNAP_DIST = 80;

export const companionSystem = {
  name: 'companion',
  mode: 'observation',
  form: 'normal',
  pos: { x: 300, y: 0, z: 298 },
  pose: 'stand',
  command: 'follow',
  _target: { x: 300, z: 298, floor: null },
  _stair: { x: 0, y: 0, z: 0, yaw: 0 },
  _local: { x: 0, z: 0 },

  init(G) {
    this.mode = G.mode;
    G.companion = this;
    const saved = G.state?.companion;
    if (saved?.command === 'stay' || saved?.command === 'follow') this.command = saved.command;
    if (Number.isFinite(saved?.x) && Number.isFinite(saved?.z)) {
      this.placeAt(G, saved.x, saved.z, saved.y);
    } else {
      const t = this.resolve(G);
      this.placeAt(G, t.x, t.z);
    }
  },

  setMode(G, mode) {
    this.mode = mode;
    this.form = 'normal';
    if (mode === 'avatar') G.log(G.t('log.enterWorld'));
  },

  // Turns the catgirl's intent into a world target (reused object).
  resolve(G) {
    const it = G.catgirl?.intent?.();
    const t = this._target;
    if (!it) { t.x = 300; t.z = 298; t.floor = null; return t; }
    if (it.kind === 'trip') { t.x = it.x; t.z = it.z; t.floor = null; return t; }
    return anchorOf(it.location, G.catgirl?.homeSite, t);
  },

  groundAt(G, x, z, y = this.pos.y) {
    const refY = Number.isFinite(y) ? y : 0;
    if (G.collision?.groundAt) return G.collision.groundAt(x, z, refY + 0.75);
    const loc = G.interior?.locate?.(x, refY, z);
    if (loc?.space === 'home' && loc.floor) {
      const baseY = G.interior.baseY?.() ?? G.world?.heightAt?.(G.homestead?.site?.x ?? x, G.homestead?.site?.z ?? z) ?? 0;
      const floors = G.homestead?.data?.floors;
      if (Array.isArray(floors)) {
        for (let i = 0; i < floors.length; i++) {
          if (floors[i]?.id === loc.floor) return baseY + floors[i].y;
        }
      }
      return baseY + (loc.floor === '2F' ? 3.27 : 0.57);
    }
    return G.world?.heightAt?.(x, z) ?? 0;
  },

  // Moves her instantly and puts her on the ground; y is kept when given (e.g. a saved upper floor).
  placeAt(G, x, z, y) {
    this.pos.x = x;
    this.pos.z = z;
    this.pos.y = Number.isFinite(y) ? y : this.groundAt(G, x, z, this.pos.y);
  },

  update(G, dt) {
    if (this.mode === 'avatar') {
      const out = !(G.world?.isHome?.(G.player?.pos.x ?? 0, G.player?.pos.z ?? 0));
      this.form = out ? 'qpet' : 'normal';
      if (this.command === 'follow' && G.player) {
        const owner = getActor(G, 'owner');
        const cat = getActor(G, 'catgirl');
        if (owner?.space === 'home' && owner.floor && cat && ((cat.space === 'home' && cat.floor !== owner.floor) || (owner.floor === '2F' && cat.space !== 'home'))) {
          const pt = G.interior?.stairPoint?.(owner.floor, this._stair);
          if (pt) this.placeAt(G, pt.x, pt.z, pt.y);
        }
        let tx = G.player.pos.x + (this.form === 'qpet' ? 1.4 : 1.8);
        let tz = G.player.pos.z + 1.2;
        if (owner?.space === 'home' && G.interior?.toLocal && G.interior?.toWorld && G.homestead?.data?.footprint) {
          const fp = G.homestead.data.footprint;
          const bal = G.homestead.data.balcony?.rect;
          const loc = G.interior.toLocal(tx, tz, this._local);
          const maxZ = owner.floor === '2F' && bal ? bal[3] - 0.45 : fp[3] - 0.45;
          loc.x = Math.max(fp[0] + 0.45, Math.min(fp[2] - 0.45, loc.x));
          loc.z = Math.max(fp[1] + 0.45, Math.min(maxZ, loc.z));
          G.interior.toWorld(loc.x, loc.z, loc);
          tx = loc.x;
          tz = loc.z;
        }
        const k = 1 - Math.exp(-6 * dt);
        this.pos.x += (tx - this.pos.x) * k;
        this.pos.z += (tz - this.pos.z) * k;
        const ground = this.groundAt(G, this.pos.x, this.pos.z, this.pos.y);
        this.pos.y = G.player.flying ? G.player.pos.y + 0.85 : ground + (this.form === 'qpet' ? 0.05 : 0);
      }
    } else {
      this.form = 'normal';
      const t = this.resolve(G);
      const cat = getActor(G, 'catgirl');
      const upstairs = cat?.space === 'home' && cat.floor === '2F';
      const needStairs = !G.homestead?.packed && cat && (
        (t.floor && ((cat.space === 'home' && cat.floor !== t.floor)
          || (t.floor === '2F' && cat.space !== 'home' && Math.hypot(t.x - this.pos.x, t.z - this.pos.z) < 7)))
        // Leaving 2F for anywhere that is not 2F goes down the stairs first instead of over the balcony.
        || (upstairs && t.floor !== '2F'));
      if (needStairs) {
        const pt = G.interior?.stairPoint?.(t.floor || '1F', this._stair);
        if (pt) {
          this.placeAt(G, pt.x, pt.z, pt.y);
          trackActors(G);
          return;
        }
      }
      const dx = t.x - this.pos.x;
      const dz = t.z - this.pos.z;
      const dist = Math.hypot(dx, dz);
      if (dist > SNAP_DIST) {
        const pt = t.floor ? G.interior?.stairPoint?.(t.floor, this._stair) : null;
        const floorY = pt ? this.groundAt(G, t.x, t.z, pt.y) : undefined;
        this.placeAt(G, t.x, t.z, floorY);
      } else if (dist > 1e-4) {
        // Walk there: ease in near the target, never faster than MAX_SPEED (guiding moves at 7 m/s).
        const step = Math.min(dist * (1 - Math.exp(-EASE * dt)), MAX_SPEED * dt);
        this.pos.x += (dx / dist) * step;
        this.pos.z += (dz / dist) * step;
        this.pos.y = this.groundAt(G, this.pos.x, this.pos.z, this.pos.y);
      } else {
        this.pos.y = this.groundAt(G, this.pos.x, this.pos.z, this.pos.y);
      }
    }
    trackActors(G);
  },

  commandFollow() { this.command = 'follow'; },
  commandStay() { this.command = 'stay'; },

  snapshot() {
    return { form: this.form, command: this.command, x: this.pos.x, y: this.pos.y, z: this.pos.z };
  },
};
