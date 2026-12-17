// Wild gathering: grass, flowers, bushes, rocks and deadwood in the big world that give seeds and materials.
import { biomeAt } from '../world/biomes.js';
import { getActor } from '../core/actors.js';
import { localizeRecords } from '../core/i18n.js';
import { buildSpots, flatEnough, rollDrops, cleanPicked } from './spots.js';

const SLOTS = 6;
const TICK = 0.25;
const NEAR = 6;                  // metres around the owner that feed the interact slots

// Broadphase candidates still need exact XZ overlap and ground-level height filtering.
export function overlapsSpot(c, s, r = 0.8) {
  if (c.dead || (c.y1 ?? Infinity) <= s.y + 0.05 || (c.y0 ?? -Infinity) >= s.y + 1.2) return false;
  const dx = s.x - c.x;
  const dz = s.z - c.z;
  if (!c.box) return dx * dx + dz * dz <= (r + c.r) ** 2;
  const cs = Math.cos(c.rot || 0);
  const sn = Math.sin(c.rot || 0);
  const x = Math.max(0, Math.abs(dx * cs - dz * sn) - c.hw);
  const z = Math.max(0, Math.abs(dx * sn + dz * cs) - c.hd);
  return x * x + z * z <= r * r;
}

export const gatherSystem = {
  name: 'gather',
  G: null,
  cfg: null,
  kinds: new Map(),
  spots: [],
  byId: new Map(),
  picked: {},
  version: 0,
  _near: [],
  _list: [],
  _acc: 0,
  _slow: 0,
  _drops: [],

  async init(G) {
    this.G = G;
    G.gather = this;
    this.picked = cleanPicked(G.state?.gather?.picked, G.time?.now ?? 0);
    try {
      const res = await fetch('data/world/gather.json');
      this.setData(res.ok ? await res.json() : null, G);
    } catch (err) {
      G.reportError?.('gather:data', err);
    }
  },

  setData(cfg, G = this.G) {
    this.cfg = cfg && Array.isArray(cfg.kinds) ? cfg : null;
    if (this.cfg && G) localizeRecords(G, this.cfg.kinds, 'gather');
    this.kinds = new Map((this.cfg?.kinds || []).map((k) => [k.id, k]));
    const w = G?.world;
    const source = this.cfg && w?.expanded ? { ...this.cfg, cell: Math.max(64, Number(this.cfg.cell) || 14) } : this.cfg;
    this.spots = source && w?.data
      ? buildSpots(source, w.data.regions, (x, z) => w.regionAt(x, z), (x, z) => w.heightAt(x, z))
      : [];
    this.byId = new Map(this.spots.map((s) => [s.id, s]));
    this._near.length = 0;
    this.version++;
  },

  kind(id) {
    return this.kinds.get(id) || null;
  },

  kindName(id) {
    return this.kind(id)?.name || id;
  },

  now(G = this.G) {
    return G?.time?.now ?? 0;
  },

  regrowing(id, now) {
    const t = this.picked[id];
    return Number.isFinite(t) && t > now;
  },

  // Spots near the cabin are hidden while it is unpacked there; the cabin can move.
  nearCabin(G, s) {
    const h = G?.homestead;
    if (!h || h.packed || !h.site) return false;
    return Math.hypot(s.x - h.site.x, s.z - h.site.z) < (Number(this.cfg?.homeClear) || 24);
  },

  // Only terrain slope is cached; movable collisions and platforms are always live.
  valid(G, s) {
    if (this.nearCabin(G, s)) return false;
    if (G.world?.expanded && s.kind !== 'rocks') {
      const zone = biomeAt(s.x,s.z,s.y);
      if (zone === 'snow' || zone === 'canyon' || zone === 'sand' || G.world.isWater(s.x,s.z)) return false;
    }
    if (G?.world3d && !G.world3d.ready) return false;
    if (s.ok === null) {
      const heightAt = (x, z) => G.world?.heightAt?.(x, z) ?? 0;
      s.ok = flatEnough(s.x, s.z, heightAt, Number(this.cfg?.slope) || 0.9);
    }
    if (!s.ok) return false;
    const col = G.collision;
    if (col?.collidersNear?.(s.x, s.z, 0.8, (c) => overlapsSpot(c, s))) return false;
    if (col?.groundAt && Math.abs(col.groundAt(s.x, s.z, s.y + 0.4) - s.y) >= 0.35) return false;
    return true;
  },

  available(G, s) {
    return !!s && this.valid(G, s) && !this.regrowing(s.id, this.now(G));
  },

  // Spots in a square around a point; cheap enough for the renderer every few metres of travel.
  around(G, x, z, r, out = []) {
    out.length = 0;
    for (let i = 0; i < this.spots.length; i++) {
      const s = this.spots[i];
      if (Math.abs(s.x - x) > r || Math.abs(s.z - z) > r) continue;
      if (Math.hypot(s.x - x, s.z - z) > r) continue;
      if (this.available(G, s)) out.push(s);
    }
    return out;
  },

  pick(G, id, rand = Math.random) {
    const s = this.byId.get(id);
    if (!this.available(G, s)) return { ok: false };
    const k = this.kind(s.kind);
    const crops = G.farm?.crops || [];
    const items = rollDrops(k, G.time?.season, crops, rand);
    this.picked[id] = this.now(G) + (Number(k?.respawnHours) || 12) * 3600;
    this.version++;
    for (const it of items) G.economy?.addItem?.(it.item, it.n);
    G.saveNow?.();
    const sep = G.t?.('gather.sep') ?? ', ';
    const list = items.map((it) => G.t?.('gather.item', { name: G.city?.item?.(it.item)?.name || it.item, n: it.n }) ?? it.item).join(sep);
    G.log?.(list ? G.t('gather.got', { list }) : G.t('gather.nothing', { name: this.kindName(s.kind) }));
    G.events?.emit?.('gather:picked', { id, kind: s.kind, items });
    this.refreshNear(G);
    return { ok: true, items };
  },

  // Nearest available spots around the owner, written into the fixed interact slots.
  nearbyFlower(owner) {
    for (let i = 0; i < this._near.length; i++) {
      const spot = this._near[i];
      if (spot.kind !== 'flowers') continue;
      const d = Math.hypot(spot.x - owner.x, spot.z - owner.z);
      if (d >= 1.8 && d <= 3.6 && !this.regrowing(spot.id, this.now(this.G))) return spot;
    }
    return null;
  },

  refreshNear(G) {
    const near = this._near;
    near.length = 0;
    const a = G.mode === 'avatar' ? getActor(G, 'owner') : null;
    if (!a || (a.space ?? 'world') !== 'world' || G.player?.flying) return;
    for (let i = 0; i < this.spots.length; i++) {
      const s = this.spots[i];
      if (Math.abs(s.x - a.x) > NEAR || Math.abs(s.z - a.z) > NEAR) continue;
      if (!this.available(G, s)) continue;
      s._d = Math.hypot(s.x - a.x, s.z - a.z);
      if (s._d > NEAR) continue;
      near.push(s);
    }
    near.sort((p, q) => p._d - q._d);
    if (near.length > SLOTS) near.length = SLOTS;
  },

  update(G, dt) {
    this._acc += dt;
    if (this._acc < TICK) return;
    this._acc = 0;
    if (!this.spots.length) return;
    this.refreshNear(G);
    this._slow += TICK;
    if (this._slow < 5) return;
    this._slow = 0;
    this.regrow(G);
  },

  // Spots whose timer ran out grow back; the view notices through the version.
  regrow(G) {
    const now = this.now(G);
    let changed = false;
    for (const id in this.picked) {
      if (this.picked[id] > now) continue;
      delete this.picked[id];
      changed = true;
    }
    if (changed) this.version++;
  },

  interactables(G) {
    if (G) this.G = G;
    if (this._list.length) return this._list;
    for (let i = 0; i < SLOTS; i++) {
      const n = i;
      const loc = { space: 'world', floor: null, x: 0, z: 0 };
      const label = { key: 'gather.prompt', params: { name: '' } };
      this._list.push({
        id: `gather:${n}`,
        kind: 'gather',
        radius: Number(this.cfg?.reach) || 1.6,
        priority: 8,
        modes: ['avatar'],
        where: () => {
          const s = this._near[n];
          if (!s) return null;
          loc.x = s.x;
          loc.z = s.z;
          return loc;
        },
        label: (g) => {
          const s = this._near[n];
          label.params.name = s ? this.kindName(s.kind) : '';
          return label;
        },
        use: (g) => {
          const s = this._near[n];
          return s ? this.pick(g || this.G, s.id).ok : false;
        },
      });
    }
    return this._list;
  },

  snapshot(G = this.G) {
    return { picked: cleanPicked(this.picked, this.now(G)) };
  },
};
