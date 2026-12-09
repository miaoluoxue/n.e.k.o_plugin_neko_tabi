// Companion follow, Q form and commands; the only writer of the catgirl's actual position.
import { anchorOf } from '../world/locations.js';
import { trackActors } from '../core/actors.js';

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
  _target: { x: 300, z: 298 },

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
    if (!it) { t.x = 300; t.z = 298; return t; }
    if (it.kind === 'trip') { t.x = it.x; t.z = it.z; return t; }
    return anchorOf(it.location, G.catgirl?.homeSite, t);
  },

  // Moves her instantly and puts her on the ground; y is kept when given (e.g. a saved upper floor).
  placeAt(G, x, z, y) {
    this.pos.x = x;
    this.pos.z = z;
    this.pos.y = Number.isFinite(y) ? y : (G.world?.heightAt?.(x, z) ?? 0);
  },

  update(G, dt) {
    if (this.mode === 'avatar') {
      const out = !(G.world?.isHome?.(G.player?.pos.x ?? 0, G.player?.pos.z ?? 0));
      this.form = out ? 'qpet' : 'normal';
      if (this.command === 'follow' && G.player) {
        const tx = G.player.pos.x + (this.form === 'qpet' ? 1.4 : 1.8);
        const tz = G.player.pos.z + 1.2;
        const k = 1 - Math.exp(-6 * dt);
        this.pos.x += (tx - this.pos.x) * k;
        this.pos.z += (tz - this.pos.z) * k;
        const ground = G.world?.heightAt(this.pos.x, this.pos.z) ?? 0;
        this.pos.y = G.player.flying ? G.player.pos.y + 0.85 : ground + (this.form === 'qpet' ? 0.05 : 0);
      }
    } else {
      this.form = 'normal';
      const t = this.resolve(G);
      const dx = t.x - this.pos.x;
      const dz = t.z - this.pos.z;
      const dist = Math.hypot(dx, dz);
      if (dist > SNAP_DIST) {
        this.placeAt(G, t.x, t.z);
      } else if (dist > 1e-4) {
        // Walk there: ease in near the target, never faster than MAX_SPEED (guiding moves at 7 m/s).
        const step = Math.min(dist * (1 - Math.exp(-EASE * dt)), MAX_SPEED * dt);
        this.pos.x += (dx / dist) * step;
        this.pos.z += (dz / dist) * step;
        this.pos.y = G.world?.heightAt?.(this.pos.x, this.pos.z) ?? 0;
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
