// World slice data, terrain height sampling and surface queries.
import { expanded, loadRealms, riverDist as realmRiverDist, waterLevel } from './realms.js';
import { localizeRecords } from '../core/i18n.js';
import { locationOf as anchorFor } from './locations.js';

export const worldSystem = {
  name: 'world',
  data: null,
  heights: null,
  discoveries: [],
  discovered: new Set(),
  flags: {},
  landmarks: [],
  _acc: 0,

  async init(G) {
    this.groundPatch = null;
    const metaRes = await fetch('data/world/world-slice.json');
    if (!metaRes.ok) throw new Error(`world-slice.json: ${metaRes.status}`);
    this.data = await metaRes.json();
    this.expanded = expanded;
    const binRes = await fetch(expanded ? 'data/world/realms.i16' : 'data/world/terrain.bin');
    if (!binRes.ok) throw new Error(`terrain.bin: ${binRes.status}`);
    const bytes = await binRes.arrayBuffer();
    this.heights = expanded ? loadRealms(this.data, bytes) : new Float32Array(bytes);
    localizeRecords(G, this.data.regions, 'region');
    try {
      const res = await fetch('data/world/discoveries.json');
      this.discoveries = localizeRecords(G, res.ok ? await res.json() : [], 'region');
    } catch {
      this.discoveries = [];
    }
    try {
      const res = await fetch('data/world/landmarks.json');
      this.landmarks = res.ok ? await res.json() : [];
      for (const item of this.landmarks) item.name ||= item.id;
      localizeRecords(G, this.landmarks, 'landmark');
    } catch {
      this.landmarks = [];
    }
    const saved = G.state?.world?.discovered;
    const savedList = Array.isArray(saved) ? saved : [];
    const valid = new Set(this.discoveries.map((d) => d.id));
    this.discovered = new Set(this.discoveries.length ? savedList.filter((id) => valid.has(id)) : savedList);
    this.flags = { ...(G.state?.world?.flags || {}) };
    const site = G.state?.homestead?.site;
    if (Number.isFinite(site?.x) && Number.isFinite(site?.z)) this.homeSite = { x: site.x, z: site.z };
    G.world = this;
  },

  update(G, dt) {
    if (G.titleOpen || !this.discoveries.length) return;
    this._acc += dt;
    if (this._acc < 1) return;
    this._acc = 0;
    const focus = G.mode === 'avatar' ? G.player?.pos : G.companion?.pos;
    if (focus) this.checkDiscovery(G, focus.x, focus.z);
  },

  checkDiscovery(G, x, z) {
    const region = this.regionAt(x, z);
    const area = (this.data?.regions || []).find((r) => r.id === region.id);
    if (!area || Math.hypot(x - area.x, z - area.z) > area.r) return null;
    const entry = this.discoveries.find((d) => d.id === region.id);
    if (!entry || this.discovered.has(entry.id)) return null;
    this.discovered.add(entry.id);
    G.economy?.addCoins?.(entry.reward);
    G.log(G.t('log.discovery', { name: entry.name, reward: entry.reward }));
    G.events.emit('world:discovered', { id: entry.id, name: entry.name, reward: entry.reward });
    G.teleport?.unlockByRegion?.(G, entry.id);
    if (this.discovered.size >= this.discoveries.length) {
      G.log(G.t('log.discoveryAll'));
      G.events.emit('world:discoveredAll', { count: this.discovered.size });
    }
    return entry;
  },

  heightAt(x, z) {
    const raw = this.rawHeightAt(x, z);
    return this.groundPatch?.sample(x, z, raw) ?? raw;
  },

  rawHeightAt(x, z) {
    const d = this.data;
    if (!d || !this.heights) return 0;
    const { x0, z0 } = d.bounds;
    const fx = (x - x0) / d.step;
    const fz = (z - z0) / d.step;
    const i = Math.max(0, Math.min(d.width - 2, Math.floor(fx)));
    const j = Math.max(0, Math.min(d.height - 2, Math.floor(fz)));
    const tx = Math.max(0, Math.min(1, fx - i));
    const tz = Math.max(0, Math.min(1, fz - j));
    const a = this.heights[j * d.width + i];
    const b = this.heights[j * d.width + i + 1];
    const c = this.heights[(j + 1) * d.width + i];
    const e = this.heights[(j + 1) * d.width + i + 1];
    return (a * (1 - tx) + b * tx) * (1 - tz) + (c * (1 - tx) + e * tx) * tz;
  },

  waterAt(x, z) { return this.expanded ? waterLevel(x, z) : 0; },
  riverDist(x,z) { return this.expanded ? realmRiverDist(x,z) : Infinity; },

  isWater(x, z) {
    return this.heightAt(x, z) < this.waterAt(x, z) + 0.35;
  },

  regionAt(x, z) {
    const regions = this.data?.regions || [];
    let best = null;
    let bestD = Infinity;
    for (const r of regions) {
      const d = Math.hypot(x - r.x, z - r.z);
      if (d < r.r && d < bestD) { best = r; bestD = d; }
    }
    if (best) return best;
    for (const r of regions) {
      const d = Math.hypot(x - r.x, z - r.z);
      if (d < bestD) { best = r; bestD = d; }
    }
    return best || { id: 'wilds', kind: 'grass' };
  },

  surfaceAt(x, z) {
    if (this.isWater(x, z)) return 'water';
    return this.regionAt(x, z)?.kind || 'grass';
  },

  isHome(x, z) {
    const h = this.homeSite || this.data?.home;
    return !!h && Math.hypot(x - h.x, z - h.z) < 42;
  },

  locationOf(id) {
    return anchorFor(id);
  },

  inBounds(x, z) {
    const b = this.data?.bounds;
    return !!b && x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1;
  },

  snapshot() {
    return { id: this.data?.id || 'none', discovered: [...this.discovered], flags: { ...this.flags } };
  },
};
