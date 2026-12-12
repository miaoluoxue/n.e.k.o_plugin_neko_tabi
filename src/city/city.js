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

  keeperPhase(shop, G) {
    if (this.isOpen(shop, G)) return 'open';
    const hour = G.time.secondsOfDay / 3600;
    const [start, end] = shop.hours;
    if (hour >= start - 0.5 && hour < start) return 'setup';
    if (hour >= end && hour < end + 0.5) return 'closing';
    return 'rest';
  },

  savingsGoal(G) {
    const property = G.homestead?.property;
    for (const id of G.catgirl?.wishes || []) {
      const item = this.item(id);
      if (item?.kind !== 'furniture' || !this.shops.some(s => s.stock.includes(id))) continue;
      if (property?.stock?.[id] > 0 || property?.furniture?.some(f => f.id === id)) continue;
      return item;
    }
    return null;
  },

  shoppingPlan(G, needs) {
    const wallet = G.economy;
    const weather = G.time?.weather;
    if (G.mode !== 'observation' || !wallet?.allowance || wallet.parcel || wallet.shoppingDay >= G.time?.day) return null;
    if (!G.homestead?.site || G.homestead.packed || ['rain', 'storm', 'snow', 'blizzard'].includes(weather)) return null;
    const goal = this.savingsGoal(G);
    if (goal) {
      if (wallet.allowance < goal.price || !G.homestead.addStock) return null;
      const shop = this.shops.find(s => s.stock.includes(goal.id) && this.isOpen(s, G));
      if (!shop) return null;
      this.update(G);
      if (!this.remaining(shop, goal.id)) {
        wallet.noteShortage?.(G, goal.id);
        return null;
      }
      return { shop, id: goal.id, wish: true };
    }
    if (needs.hunger >= 80 && needs.mood >= 80 && needs.energy >= 70) return null;
    const home = G.homestead.site;
    const cost = weather === 'drizzle' || weather === 'fog' ? 0.06 : 0.006;
    let best = null;
    let score = -Infinity;
    for (const shop of this.shops) {
      if (!this.isOpen(shop, G)) continue;
      const distance = Math.hypot(home.x - shop.x, home.z - shop.z);
      for (const id of shop.stock) {
        const item = this.item(id);
        if (item?.kind !== 'food' || !(item.price > 0 && item.price <= wallet.allowance) || !this.remaining(shop, id)) continue;
        const n = item.needs || {};
        const benefit = (n.hunger || 0) * (100 - needs.hunger) + (n.mood || 0) * (100 - needs.mood) * 2
          + (n.energy || 0) * (100 - needs.energy);
        const value = benefit / 100 - distance * cost;
        if (value > score) {
          best = { shop, id };
          score = value;
        }
      }
    }
    return best;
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
