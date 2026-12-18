// Carryable cabin: the single owner of the home Property (site, floors, furniture, stock).
import { normalizeProperty, completeProperty, cloneProperty, roomOf, propertyLayout, migratePropertyLayout } from './property.js';

export const homesteadSystem = {
  name: 'homestead',
  data: null,
  property: completeProperty(normalizeProperty(null, null), null),

  // Read-only views kept for the many existing readers; write through pack/unpack/mutate only.
  get packed() { return this.property.packed; },
  get site() { return this.property.site; },
  get shellId() { return this.property.shellId; },

  async init(G) {
    this.G = G;
    G.homestead = this;
    try {
      const res = await fetch('data/home/interior.json');
      if (res.ok) this.data = await res.json();
    } catch (err) {
      G.reportError?.('homestead:data', err);
    }
    this.load(G.state?.homestead);
    G.commands?.register('homestead.pack', () => {
      this.pack(G);
      return { ok: true };
    }, { owner: 'homestead' });
    G.commands?.register('homestead.unpack', (payload = {}) => {
      const x = Number.isFinite(payload.x) ? payload.x : (G.mode === 'avatar' ? G.player?.pos?.x : undefined);
      const z = Number.isFinite(payload.z) ? payload.z : (G.mode === 'avatar' ? G.player?.pos?.z : undefined);
      return this.unpack(G, x, z);
    }, { owner: 'homestead' });
  },

  // Replaces the Property from a saved (v3 or v4) homestead section.
  load(raw, data = this.data, options = {}) {
    const current = data?.current || data;
    let property = completeProperty(normalizeProperty(raw, current), current);
    if (options.upgradeLayout) {
      if (this.G?.world3d?.ready) return { ok: false, reason: 'reload' };
      const result = migratePropertyLayout(property, current, options.specOf);
      if (!result.ok) return result;
      property = result.property;
    }
    this.data = propertyLayout(current, property);
    this.property = completeProperty(property, this.data);
    const home = this.G?.world?.data?.home;
    if (home && !this.packed && !this.canPlace(this.G, this.site.x, this.site.z)) {
      this.property.site = { x: home.x, z: home.z, yaw: this.site.yaw };
      this.syncHomeSite(this.G);
    }
    return this.property;
  },

  // The only write path: fn edits a draft; returning false discards it.
  mutate(G, fn, reason = 'change', { deferSave = false } = {}) {
    const draft = cloneProperty(this.property);
    if (fn(draft) === false) return false;
    draft.updatedAt = (this.property.updatedAt || 0) + 1;
    this.property = completeProperty(draft, this.data);
    this.lastReason = reason;
    if (!deferSave) G?.saveNow?.();
    return true;
  },

  // Unplaced furniture the owner has; changes go through mutate like everything else.
  stockCount(id) {
    return this.property.stock?.[id] || 0;
  },

  addStock(G, id, n = 1, options) {
    const k = Math.max(0, Math.floor(Number(n) || 0));
    if (!id || !k) return false;
    return this.mutate(G, (p) => { p.stock[id] = (p.stock[id] || 0) + k; }, 'stock', options);
  },

  takeStock(G, id, n = 1, options) {
    const k = Math.max(0, Math.floor(Number(n) || 0));
    if (!id || !k || this.stockCount(id) < k) return false;
    return this.mutate(G, (p) => { p.stock[id] -= k; }, 'stock', options);
  },

  roomAt(floorId, x, z) {
    return roomOf(this.data, floorId, x, z);
  },

  pack(G) {
    this.mutate(G, (p) => { p.packed = true; }, 'pack');
    G.log(G.t('log.pack'));
    G.events.emit('home:packed');
  },

  unpack(G, x = this.site.x, z = this.site.z) {
    if (!this.canPlace(G, x, z)) {
      G.log(G.t('log.unpackBlocked'));
      return { ok: false, reason: 'blocked' };
    }
    // The yard planters must all sit level enough here; a slope that would leave any unusable blocks the cabin.
    if (G.farm?.steepAt?.(G, x, z, this.site.yaw || 0) > 0) {
      G.log(G.t('log.unpackSteepYard'));
      return { ok: false, reason: 'steep' };
    }
    const moved = x !== this.site.x || z !== this.site.z;
    this.mutate(G, (p) => {
      p.site = { x, z, yaw: p.site.yaw || 0 };
      p.packed = false;
    }, 'unpack');
    this.syncHomeSite(G);
    G.log(G.t('log.unpackAt', { name: G.world?.regionAt?.(x, z)?.name || G.t('hud.wilds') }));
    if (moved) G.events.emit('home:moved', { x, z });
    G.events.emit('home:unpacked', { x, z });
    return { ok: true, site: this.site };
  },

  syncHomeSite(G) {
    const { x, z } = this.site;
    if (G.world) G.world.homeSite = { x, z };
    G.teleport?.moveHomeGate?.(G, x, z);
    G.catgirl?.moveHome?.(G, this.site);
  },

  canPlace(G, x, z) {
    const world = G.world;
    if (!world?.heightAt) return true;
    if (!world.inBounds?.(x, z)) return false;
    if (world.isWater?.(x, z)) return false;
    const base = world.heightAt(x, z);
    for (const [dx, dz] of [[8, 0], [-8, 0], [0, 8], [0, -8]]) {
      if (!world.inBounds(x + dx, z + dz) || world.isWater?.(x + dx, z + dz)) return false;
      if (Math.abs(world.heightAt(x + dx, z + dz) - base) > 3) return false;
    }
    return true;
  },

  isHomeArea(G, x, z) {
    return Math.hypot(x - this.site.x, z - this.site.z) < 14;
  },

  snapshot() {
    return cloneProperty(this.property);
  },
};
