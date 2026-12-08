// Interior runtime: cabin spatial lookup, local/world transforms, floor state and stair switching.
import { getActor } from '../core/actors.js';

const UP_LABEL = { key: 'interact.stairsUp' };
const DOWN_LABEL = { key: 'interact.stairsDown' };
const OK_USE = { ok: true };

export const interiorSystem = {
  name: 'interior',
  G: null,
  cutaway: { active: false, floor: null },
  _baseY: null,
  _baseX: null,
  _baseZ: null,
  _overrideFloor: null,
  _boundEvents: null,
  _offMoved: null,
  _loc: { space: 'world', floor: null, room: null },
  _tmpLocal: { x: 0, z: 0 },
  _stairWhere: { space: 'home', floor: '1F', x: 0, y: 0, z: 0, yaw: 0 },
  _stairDest: { x: 0, y: 0, z: 0, yaw: 0 },
  _stairList: null,

  init(G) {
    this.G = G;
    G.interior = this;
    this._baseY = null;
    this._baseX = null;
    this._baseZ = null;
    this._overrideFloor = null;
    this.cutaway.active = false;
    this.cutaway.floor = null;
    if (G?.events?.on && this._boundEvents !== G.events) {
      this._offMoved?.();
      this._boundEvents = G.events;
      this._offMoved = G.events.on('actor:moved', (ev) => {
        if (ev?.id === 'owner') G.events?.emit?.('interact:refresh');
      });
    }
  },

  setBase(y) {
    if (!Number.isFinite(y)) {
      this._baseY = null;
      return;
    }
    const s = this.G?.homestead?.site;
    this._baseY = y;
    this._baseX = s?.x ?? 0;
    this._baseZ = s?.z ?? 0;
  },

  // World height of the cabin foundation bottom (cabin-local y = 0).
  baseY() {
    return this._getBaseY();
  },

  _getBaseY() {
    const s = this.G?.homestead?.site;
    if (Number.isFinite(this._baseY) && this._baseX === (s?.x ?? 0) && this._baseZ === (s?.z ?? 0)) {
      return this._baseY;
    }
    return this.G?.world?.heightAt?.(s?.x ?? 0, s?.z ?? 0) ?? 0;
  },

  toLocal(x, z, out = { x: 0, z: 0 }) {
    const s = this.G?.homestead?.site;
    const dx = x - (s?.x ?? 0);
    const dz = z - (s?.z ?? 0);
    const yaw = s?.yaw || 0;
    if (!yaw) {
      out.x = dx;
      out.z = dz;
      return out;
    }
    const c = Math.cos(yaw);
    const sn = Math.sin(yaw);
    out.x = dx * c - dz * sn;
    out.z = dx * sn + dz * c;
    return out;
  },

  toWorld(lx, lz, out = { x: 0, z: 0 }) {
    const s = this.G?.homestead?.site;
    const sx = s?.x ?? 0;
    const sz = s?.z ?? 0;
    const yaw = s?.yaw || 0;
    if (!yaw) {
      out.x = sx + lx;
      out.z = sz + lz;
      return out;
    }
    const c = Math.cos(yaw);
    const sn = Math.sin(yaw);
    out.x = sx + lx * c + lz * sn;
    out.z = sz - lx * sn + lz * c;
    return out;
  },

  // Returns a shared object to avoid per-frame allocations; callers read synchronously.
  locate(x, y, z) {
    const out = this._loc;
    out.space = 'world';
    out.floor = null;
    out.room = null;
    const h = this.G?.homestead;
    if (!h || h.packed || !Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return out;
    const data = h.data;
    const fp = data?.footprint;
    if (!fp) return out;
    const loc = this.toLocal(x, z, this._tmpLocal);
    const yRel = y - this._getBaseY();
    if (yRel < -0.5 || yRel > 6.2) return out;
    const inBody = loc.x >= fp[0] && loc.x <= fp[2] && loc.z >= fp[1] && loc.z <= fp[3];
    if (inBody) {
      const floor = yRel < (data.splitY ?? 1.92) ? '1F' : '2F';
      out.space = 'home';
      out.floor = floor;
      out.room = h.roomAt?.(floor, loc.x, loc.z)?.id ?? null;
      return out;
    }
    const bal = data.balcony?.rect;
    if (bal && yRel > 2.5 && loc.x >= bal[0] && loc.x <= bal[2] && loc.z >= bal[1] && loc.z <= bal[3]) {
      out.space = 'home';
      out.floor = '2F';
      out.room = h.roomAt?.('2F', loc.x, loc.z)?.id ?? 'balcony';
    }
    return out;
  },

  showFloor(floorId) {
    this._overrideFloor = (floorId === '1F' || floorId === '2F') ? floorId : null;
    if (this.cutaway.active && this._overrideFloor) this.cutaway.floor = this._overrideFloor;
  },

  stairPoint(floorId, out = { x: 0, y: 0, z: 0, yaw: 0 }) {
    const h = this.G?.homestead;
    const s = h?.data?.stairs?.[floorId];
    if (!s || !h || h.packed) return null;
    this.toWorld(s.x, s.z, out);
    out.y = this._getBaseY() + s.y;
    out.yaw = (h.site?.yaw || 0) + (s.yaw || 0);
    return out;
  },

  interactables(G) {
    if (G) this.G = G;
    if (!this._stairList) {
      this._stairList = [{
        id: 'interior:stairs',
        kind: 'stairs',
        radius: 1.2,
        priority: 30,
        modes: ['avatar'],
        where: (g) => {
          const game = g || this.G;
          const owner = getActor(game, 'owner');
          if (owner?.space !== 'home' || !owner.floor || game?.homestead?.packed) return null;
          const pt = this.stairPoint(owner.floor, this._stairWhere);
          if (!pt) return null;
          pt.space = 'home';
          pt.floor = owner.floor;
          return pt;
        },
        label: (g) => (getActor(g || this.G, 'owner')?.floor === '2F' ? DOWN_LABEL : UP_LABEL),
        canUse: () => OK_USE,
        use: (g) => {
          const game = g || this.G;
          const owner = getActor(game, 'owner');
          if (owner?.space !== 'home' || !game?.player?.pos) return false;
          const targetFloor = owner.floor === '2F' ? '1F' : '2F';
          const pt = this.stairPoint(targetFloor, this._stairDest);
          if (!pt) return false;
          game.player.pos.x = pt.x;
          game.player.pos.y = pt.y;
          game.player.pos.z = pt.z;
          game.player.yaw = pt.yaw;
          game.player.vy = 0;
          game.player.grounded = true;
          game.player.flying = false;
          game.events?.emit?.('interact:refresh');
          return true;
        },
      }];
    }
    return this._stairList;
  },
};
