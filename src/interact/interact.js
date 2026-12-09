// Unified interactable registry, spatial query, prompt and E-key dispatch.
import { getActor } from '../core/actors.js';

export const interactSystem = {
  name: 'interact',
  items: [],
  _manual: [],
  _provided: [],
  prompt: null,
  target: null,
  _promptKey: null,
  _denyKey: null,
  _denyAt: -Infinity,
  _collectedG: null,
  _boundEvents: null,
  _offRefresh: null,
  _actor: null,

  init(G) {
    G.interact = this;
    this._manual = [];
    this._provided = [];
    this.items = [];
    this.prompt = null;
    this.target = null;
    this._promptKey = null;
    this._denyKey = null;
    this._denyAt = -Infinity;
    this._collectedG = null;
    this._bindRefresh(G);
  },

  _bindRefresh(G) {
    if (!G?.events?.on || this._boundEvents === G.events) return;
    this._offRefresh?.();
    this._boundEvents = G.events;
    this._offRefresh = G.events.on('interact:refresh', () => this.collect(G));
  },

  _syncItems() {
    this.items.length = 0;
    for (let i = 0; i < this._manual.length; i++) this.items.push(this._manual[i]);
    for (let i = 0; i < this._provided.length; i++) this.items.push(this._provided[i]);
  },

  register(item) {
    if (!item) return () => {};
    this._manual.push(item);
    this._syncItems();
    return () => {
      const i = this._manual.indexOf(item);
      if (i >= 0) {
        this._manual.splice(i, 1);
        this._syncItems();
      }
    };
  },

  collect(G) {
    this._provided.length = 0;
    const sources = Array.isArray(G?.systems)
      ? G.systems
      : [G?.teleport, G?.city, G?.homestead, G?.interior, G?.furniture];
    for (let i = 0; i < sources.length; i++) {
      const sys = sources[i];
      if (!sys || typeof sys.interactables !== 'function') continue;
      const list = sys.interactables(G);
      if (!Array.isArray(list)) continue;
      for (let j = 0; j < list.length; j++) {
        if (list[j]) this._provided.push(list[j]);
      }
    }
    this._syncItems();
    this._collectedG = G || null;
    this._promptKey = null;
    this._bindRefresh(G);
  },

  query(G, actor) {
    if (G && this._collectedG !== G) {
      this._denyKey = null;
      this._denyAt = -Infinity;
      this.collect(G);
    }
    if (!actor || !Number.isFinite(actor.x) || !Number.isFinite(actor.z)) return null;
    const mode = G?.mode || 'observation';
    const actorSpace = actor.space ?? 'world';
    const actorFloor = actor.floor ?? null;
    let best = null;
    let bestPriority = -Infinity;
    let bestDist = Infinity;
    for (let i = 0; i < this.items.length; i++) {
      const item = this.items[i];
      if (!item) continue;
      if (Array.isArray(item.modes)) {
        if (!item.modes.includes(mode)) continue;
      } else if (mode !== 'avatar') {
        continue;
      }
      const loc = typeof item.where === 'function' ? item.where(G) : item;
      if (!loc || !Number.isFinite(loc.x) || !Number.isFinite(loc.z)) continue;
      if ((loc.space ?? 'world') !== actorSpace) continue;
      if ((loc.floor ?? null) !== actorFloor) continue;
      const radius = Number(item.radius) || 0;
      const d = Math.hypot(actor.x - loc.x, actor.z - loc.z);
      if (d > radius) continue;
      const pri = Number.isFinite(item.priority) ? item.priority : 0;
      if (pri > bestPriority || (pri === bestPriority && d < bestDist)) {
        best = item;
        bestPriority = pri;
        bestDist = d;
      }
    }
    return best;
  },

  update(G) {
    try {
      this._update(G);
    } catch (err) {
      this.prompt = null;
      this.target = null;
      this._promptKey = null;
      G?.reportError?.('interact', err);
    }
  },

  _update(G) {
    if (G && this._collectedG !== G) {
      this._denyKey = null;
      this._denyAt = -Infinity;
      this.collect(G);
    }
    if (!G || G.mode !== 'avatar' || G.titleOpen || G.shopOpen || G.bagOpen || G.settingsOpen || G.journalOpen || G.radialOpen || G.mapOpen || G.buildOpen || G.photo?.drives?.() || !G.player?.pos) {
      this.prompt = null;
      this.target = null;
      this._promptKey = null;
      return;
    }
    this._actor = getActor(G, 'owner');
    const hit = this.query(G, this._actor);
    this.target = hit;
    if (hit) {
      const desc = typeof hit.label === 'function' ? hit.label(G, this._actor) : hit.label;
      if (desc?.key) {
        const pKey = `${hit.id}:${desc.key}:${desc.params?.name ?? ''}`;
        if (this._promptKey !== pKey) {
          this._promptKey = pKey;
          this.prompt = G.t(desc.key, desc.params);
        }
      } else {
        this._promptKey = null;
        this.prompt = null;
      }
      if (G.input?.pressed?.('interact')) {
        const check = typeof hit.canUse === 'function' ? hit.canUse(G, this._actor) : null;
        if (!check || check.ok !== false) {
          const res = typeof hit.use === 'function' ? hit.use(G, this._actor) : undefined;
          if (res !== false) G.events?.emit?.('interact:used', { id: hit.id, kind: hit.kind });
        } else if (check.reasonKey) {
          const now = typeof G.realNow === 'function' ? G.realNow() : performance.now() / 1000;
          const denyKey = `${hit.id}:${check.reasonKey}`;
          if (!(this._denyKey === denyKey && now >= this._denyAt && now - this._denyAt < 1)) {
            this._denyKey = denyKey;
            this._denyAt = now;
            G.log?.(G.t(check.reasonKey, check.params));
          }
        }
      }
      return;
    }
    this._promptKey = null;
    this.prompt = null;
    if (G.input?.pressed?.('interact')) {
      const home = G.world?.data?.home;
      if (home && Math.hypot(this._actor.x - home.x, this._actor.z - home.z) < 18) {
        G.log?.(G.t('log.homeNear'));
      }
    }
  },
};
