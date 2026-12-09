// City shops, items and interaction anchors.
import { localizeRecords } from '../core/i18n.js';
export const citySystem = {
  name: 'city',
  shops: [],
  items: [],

  async init(G) {
    const [shops, items] = await Promise.all([
      fetch('data/economy/shops.json').then((r) => (r.ok ? r.json() : [])).catch(() => []),
      fetch('data/economy/items.json').then((r) => (r.ok ? r.json() : [])).catch(() => []),
    ]);
    this.shops = localizeRecords(G, shops, 'shop');
    this.items = localizeRecords(G, items, 'item');
    const saved = G.state?.city || {};
    const today = G.time?.day ?? 0;
    this.day = Number(saved.day) || today;
    this.sold = today > this.day ? {} : (saved.sold && typeof saved.sold === 'object' ? saved.sold : {});
    this.day = today;
    G.city = this;
  },

  update(G) {
    const day = G.time?.day;
    if (!day || day === this.day) return;
    this.day = day;
    this.sold = {};
    G.events.emit('city:restock', { day });
  },

  limit(shop, itemId) {
    const value = Number(shop?.limits?.[itemId]);
    return Number.isFinite(value) && value >= 0 ? value : Infinity;
  },

  remaining(shop, itemId) {
    const sold = this.sold[shop?.id]?.[itemId] || 0;
    return Math.max(0, this.limit(shop, itemId) - sold);
  },

  take(shop, itemId) {
    if (!shop?.id) return false;
    if (this.remaining(shop, itemId) <= 0) return false;
    this.sold[shop.id] = this.sold[shop.id] || {};
    this.sold[shop.id][itemId] = (this.sold[shop.id][itemId] || 0) + 1;
    return true;
  },

  item(id) {
    return this.items.find((i) => i.id === id) || null;
  },

  isOpen(shop, G) {
    if (!shop?.hours) return true;
    const hour = (G.time?.secondsOfDay ?? 0) / 3600;
    return hour >= shop.hours[0] && hour < shop.hours[1];
  },

  interactables() {
    const ok = { ok: true };
    const list = [];
    for (const shop of this.shops) {
      if (!Number.isFinite(shop?.x) || !Number.isFinite(shop?.z)) continue;
      const loc = { space: 'world', floor: null, x: shop.x, z: shop.z };
      const params = { name: shop.name };
      const openLabel = { key: 'interact.shop', params };
      const closedLabel = { key: 'interact.shopClosed', params };
      const deny = {
        ok: false,
        reasonKey: 'log.shopClosed',
        params: { name: shop.name, open: shop.hours?.[0] ?? 0 },
      };
      list.push({
        id: `shop:${shop.id}`,
        kind: 'shop',
        radius: 5,
        priority: 10,
        modes: ['avatar'],
        where: () => {
          loc.x = shop.x;
          loc.z = shop.z;
          return loc;
        },
        label: (g) => {
          params.name = shop.name;
          return this.isOpen(shop, g) ? openLabel : closedLabel;
        },
        canUse: (g) => {
          if (this.isOpen(shop, g)) return ok;
          deny.params.name = shop.name;
          deny.params.open = shop.hours?.[0] ?? 0;
          return deny;
        },
        use: (g) => g.ui?.openShop?.(shop.id),
      });
    }
    return list;
  },

  snapshot() {
    return { shops: this.shops.map((s) => s.id), sold: this.sold, day: this.day };
  },
};
