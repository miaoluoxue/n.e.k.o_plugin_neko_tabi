// Carryable cabin state and site selection.
export const homesteadSystem = {
  name: 'homestead',
  packed: true,
  site: { x: 0, z: 0, yaw: 0 },
  shellId: 'starter',

  init(G) {
    const h = G.state?.homestead || {};
    this.packed = h.packed !== false;
    this.site = { ...this.site, ...(h.site || {}) };
    this.shellId = h.shellId || 'starter';
    G.homestead = this;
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

  pack(G) {
    this.packed = true;
    G.log(G.t('log.pack'));
    G.events.emit('homestead:packed');
  },

  unpack(G, x = this.site.x, z = this.site.z) {
    if (!this.canPlace(G, x, z)) {
      G.log(G.t('log.unpackBlocked'));
      return { ok: false, reason: 'blocked' };
    }
    this.site = { x, z, yaw: this.site.yaw || 0 };
    this.packed = false;
    if (G.world) G.world.homeSite = { x, z };
    G.teleport?.moveHomeGate?.(G, x, z);
    G.catgirl?.moveHome?.(G, this.site);
    G.log(G.t('log.unpackAt', { name: G.world?.regionAt?.(x, z)?.name || G.t('hud.wilds') }));
    G.events.emit('homestead:unpacked', { x, z });
    return { ok: true, site: this.site };
  },

  canPlace(G, x, z) {
    const world = G.world;
    if (!world?.heightAt) return true;
    if (!world.inBounds?.(x, z)) return false;
    if (world.isWater?.(x, z)) return false;
    const base = world.heightAt(x, z);
    for (const [dx, dz] of [[8, 0], [-8, 0], [0, 8], [0, -8]]) {
      if (world.isWater?.(x + dx, z + dz)) return false;
      if (Math.abs(world.heightAt(x + dx, z + dz) - base) > 3) return false;
    }
    return true;
  },

  isHomeArea(G, x, z) {
    return Math.hypot(x - this.site.x, z - this.site.z) < 14;
  },

  snapshot() {
    return { packed: this.packed, site: this.site, shellId: this.shellId };
  },
};
