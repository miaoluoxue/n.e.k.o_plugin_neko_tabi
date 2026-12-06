// Teleport nodes, unlock and fast travel.
const HOME_GATE_OFFSET = { dx: 12, dz: 20 };

export const teleportSystem = {
  name: 'teleport',
  nodes: [],

  async init(G) {
    const res = await fetch('data/world/teleports.json');
    if (!res.ok) throw new Error(`teleports.json: ${res.status}`);
    this.nodes = await res.json();
    const unlocked = new Set(G.state?.teleport?.unlocked || []);
    for (const n of this.nodes) n.unlocked = n.unlocked || unlocked.has(n.id);
    this.restoreHomeGate(G);
    G.teleport = this;
    G.commands?.register('teleport.unlock', (payload = {}) => ({ ok: this.unlock(G, payload.id) }), { owner: 'teleport' });
    G.commands?.register('teleport.use', (payload = {}) => ({ ok: this.use(G, payload.id) }), { owner: 'teleport' });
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

  use(G, id) {
    const n = this.nodes.find((x) => x.id === id);
    if (!n || !n.unlocked) return false;
    if (G.player) {
      G.player.pos.x = n.x;
      G.player.pos.z = n.z;
      G.player.pos.y = G.world?.heightAt(n.x, n.z) ?? 0;
      G.player.flying = false;
    }
    if (G.companion) {
      G.companion.pos.x = n.x + 1;
      G.companion.pos.z = n.z + 1;
      G.companion.pos.y = G.world?.heightAt(n.x + 1, n.z + 1) ?? 0;
    }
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
      const useLabel = { key: 'interact.use', params };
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
        use: (g) => (node.unlocked ? this.use(g, node.id) : this.unlock(g, node.id)),
      });
    }
    return list;
  },

  snapshot() {
    return { unlocked: this.nodes.filter((n) => n.unlocked).map((n) => n.id) };
  },
};
