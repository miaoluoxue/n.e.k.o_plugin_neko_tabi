// Teleport nodes, unlock and fast travel.
import { localizeRecords } from '../core/i18n.js';
import { realmGates } from '../world/realms.js';
import { getActor } from '../core/actors.js';
const HOME_GATE_OFFSET = { dx: 12, dz: 20 };

export const teleportSystem = {
  name: 'teleport',
  nodes: [],

  async init(G) {
    const res = await fetch('data/world/teleports.json');
    if (!res.ok) throw new Error(`teleports.json: ${res.status}`);
    const nodes = await res.json();
    if (G.world?.expanded) nodes.push(...realmGates.map(g => ({ ...g, region:g.id, unlocked:true })));
    this.nodes = localizeRecords(G, nodes, 'gate');
    const unlocked = new Set(G.state?.teleport?.unlocked || []);
    for (const n of this.nodes) n.unlocked = n.unlocked || unlocked.has(n.id);
    this.restoreHomeGate(G);
    G.teleport = this;
    G.commands?.register('teleport.unlock', (payload = {}) => ({ ok: this.unlock(G, payload.id) }), { owner: 'teleport' });
    G.commands?.register('teleport.use', (payload = {}) => ({ ok: this.use(G, payload.id) }), { owner: 'teleport' });
    G.commands?.register('teleport.travel', (payload = {}) => ({ ok: this.travel(G, payload.from, payload.to) }), { owner: 'teleport' });
  },

  moveHomeGate(G, x, z) {
    const node = this.nodes.find((n) => n.id === 'home_gate');
    if (!node) return;
    node.x = x + HOME_GATE_OFFSET.dx;
    node.z = z + HOME_GATE_OFFSET.dz;
  },

  // The gate lives beside the cabin, so a moved cabin has to move it again on load.
  restoreHomeGate(G) {
    const h = G.state?.homestead;
    if (!h || h.packed) return false;
    const site = h.site;
    if (!Number.isFinite(site?.x) || !Number.isFinite(site?.z)) return false;
    if (!this.nodes.some((n) => n.id === 'home_gate')) return false;
    this.moveHomeGate(G, site.x, site.z);
    return true;
  },

  unlock(G, id) {
    const n = this.nodes.find((x) => x.id === id);
    if (!n || n.unlocked) return false;
    n.unlocked = true;
    G.log(G.t('log.unlock', { name: n.name }));
    G.events.emit('teleport:unlock', { id: n.id, name: n.name });
    return true;
  },

  unlockByRegion(G, region) {
    let opened = false;
    for (const node of this.nodes) {
      if (node.region === region && !node.unlocked) opened = this.unlock(G, node.id) || opened;
    }
    return opened;
  },

  // Lit gates other than the one the owner stands at.
  destinations(fromId) {
    return this.nodes.filter((n) => n.unlocked && n.id !== fromId);
  },

  // Player travel requires a usable outdoor source; host use remains unrestricted.
  canTravel(G, fromId) {
    const from = this.nodes.find((n) => n.id === fromId);
    const pos = G?.player?.pos;
    if (!from?.unlocked || G?.mode !== 'avatar' || !Number.isFinite(pos?.x) || !Number.isFinite(pos?.z)) return false;
    if (G.player.flying || G.player.using || G.photoOpen || G.photo?.drives?.() || G.buildOpen) return false;
    if (G.titleOpen || G.settingsOpen || G.shopOpen || G.bagOpen || G.journalOpen || G.radialOpen) return false;
    const owner = getActor(G, 'owner');
    return owner.space === 'world' && Math.hypot(owner.x - from.x, owner.z - from.z) <= 6;
  },

  // Open the destination map without changing the owner's position.
  openPicker(G, fromId) {
    if (!this.canTravel(G, fromId)) return false;
    if (!this.destinations(fromId).length) {
      G.log(G.t('log.teleportNoDest'));
      return false;
    }
    return !!G.ui?.openTeleportMap?.(fromId);
  },

  travel(G, fromId, toId) {
    if (!this.canTravel(G, fromId) || fromId === toId) return false;
    return this.use(G, toId);
  },

  use(G, id) {
    const n = this.nodes.find((x) => x.id === id);
    if (!n || !n.unlocked) return false;
    G.furniture?.releaseAll?.(G);
    if (G.player) {
      G.player.pos.x = n.x;
      G.player.pos.z = n.z;
      G.player.pos.y = G.world?.heightAt(n.x, n.z) ?? 0;
      G.player.flying = false;
    }
    G.companion?.placeAt?.(G, n.x + 1, n.z + 1);
    G.log(G.t('log.teleport', { name: n.name }));
    G.events.emit('teleport:use', { id: n.id, name: n.name });
    return true;
  },

  interactables() {
    const ok = { ok: true };
    const list = [];
    for (const node of this.nodes) {
      const loc = { space: 'world', floor: null, x: node.x, z: node.z };
      const params = { name: node.name };
      const useLabel = { key: 'interact.travel', params };
      const unlockLabel = { key: 'interact.unlock', params };
      list.push({
        id: `teleport:${node.id}`,
        kind: 'teleport',
        radius: 6,
        priority: 11,
        modes: ['avatar'],
        where: () => {
          loc.x = node.x;
          loc.z = node.z;
          return loc;
        },
        label: () => {
          params.name = node.name;
          return node.unlocked ? useLabel : unlockLabel;
        },
        canUse: () => ok,
        use: (g) => (node.unlocked ? this.openPicker(g, node.id) : this.unlock(g, node.id)),
      });
    }
    return list;
  },

  snapshot() {
    return { unlocked: this.nodes.filter((n) => n.unlocked).map((n) => n.id) };
  },
};
