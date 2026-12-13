// City shops, items and interaction anchors.
import { prepareRecipe } from '../furniture/use.js';
import { getActor } from '../core/actors.js';
import { localizeRecords } from '../core/i18n.js';
export const citySystem = {
  name: 'city',
  shops: [],
  items: [],

  async init(G) {
    const load = async name => {
      try {
        const res = await fetch(`data/economy/${name}.json`);
        const rows = res.ok && await res.json();
        if (!Array.isArray(rows) || !rows.length || rows.some(r => !r?.id || (name === 'shops' && !Array.isArray(r.stock)))) throw new Error(name);
        return rows;
      } catch (err) {
        G.reportError?.(`city:${name}`, err);
        return [];
      }
    };
    const [shops, items] = await Promise.all([load('shops'), load('items')]);
    this.catalogReady = items.length > 0;
    this.shops = localizeRecords(G, shops, 'shop');
    this.items = localizeRecords(G, items, 'item');
    const saved = G.state?.city || {};
    const today = G.time?.day ?? 0;
    this.day = Number(saved.day) || today;
    this.sold = today > this.day ? {} : (saved.sold && typeof saved.sold === 'object' ? saved.sold : {});
    this.day = today;
    this.cafe = null;
    try {
      const res = await fetch('data/economy/cafe.json');
      const cfg = res.ok && await res.json();
      const supplier = this.shops.find(s => s.id === cfg.supplier);
      if (!supplier || ![cfg.wage, cfg.tip, cfg.cookSeconds, cfg.serveSeconds].every(n => Number.isSafeInteger(n) && n > 0)
        || ![cfg.hours, cfg.offset, cfg.kitchen, cfg.table].every(a => Array.isArray(a) && a.length === 2 && a.every(Number.isFinite))) throw new Error('cafe config');
      const x = supplier.x + cfg.offset[0], z = supplier.z + cfg.offset[1];
      const point = pair => ({ x: x + pair[0], z: z + pair[1] });
      this.cafe = { ...cfg, x, z, supplier, kitchen: point(cfg.kitchen), table: point(cfg.table) };
    } catch (err) { G.reportError?.('city:cafe', err); }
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

  cafeOpen(G) {
    return !!this.cafe && this.isOpen(this.cafe, G) && this.isOpen(this.cafe.supplier, G) && !['rain', 'storm', 'snow', 'blizzard'].includes(G.time.weather);
  },

  cafePlan(G, needs) {
    const wallet = G.economy;
    if (!this.cafe || G.mode !== 'observation' || G.homestead?.packed || !wallet || wallet.parcel
      || wallet.cafeDay >= G.time.day || needs.energy < 30 || needs.hunger < 30 || !this.cafeOpen(G)) return false;
    const goal = this.savingsGoal(G);
    return !!goal && wallet.allowance < goal.price && this.menu(G).some(r => this.canSupply(G, r));
  },

  menu(G) {
    return (G.furniture?.recipes || []).filter(r => r.station === 'cafe' && r.output === r.id && Number.isSafeInteger(r.price) && r.price > 0);
  },

  canSupply(G, recipe) {
    if (!recipe || !this.cafeOpen(G)) return false;
    this.update(G);
    const shop = this.cafe.supplier;
    const stock = {};
    for (const id of Object.keys(recipe.ingredients || {})) {
      if (!shop.stock.includes(id) || !this.item(id)) return false;
      stock[id] = this.remaining(shop, id);
    }
    return !!prepareRecipe(recipe, stock);
  },

  atTable(G) {
    const owner = getActor(G, 'owner');
    return this.cafeOpen(G) && G.mode === 'avatar' && !!G.player?.pos && !G.player.flying && owner.space === 'world'
      && Math.hypot(owner.x - this.cafe.table.x, owner.z - this.cafe.table.z) <= 3;
  },

  orderDessert(G, id) {
    const shift = G.catgirl?.cafeShift;
    if (!shift?.visited || shift.order || shift.phase !== 'cook' || shift.day !== G.time.day || G.time.now >= shift.until || !this.atTable(G)) return false;
    const recipe = this.menu(G).find(r => r.id === id);
    if (!this.canSupply(G, recipe) || !(G.economy.coins >= recipe.price)) return false;
    shift.dish = id;
    shift.order = true;
    G.log(G.t('cafe.ordered', { name: G.t(`dessert.${id}`) }));
    return true;
  },

  cafeVisit(G) {
    const work = G.catgirl?.cafeShift;
    if (!this.atTable(G)) return false;
    if (work?.day === G.time.day && ['cook', 'carry', 'serve'].includes(work.phase)) {
      if (!work.visited) {
        work.visited = true;
        G.log(G.t('cafe.visited', { tip: this.cafe.tip }));
      }
      if (work.phase === 'cook' && !work.order) G.ui?.openShop?.('cafe');
    } else G.log(G.t('cafe.waiting'));
    return true;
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
    if (this.cafe) {
      const table = { ...this.cafe.table, space: 'world', floor: null };
      const visit = { key: 'cafe.visit' }, closed = { key: 'cafe.closed' };
      const deny = { ok: false, reasonKey: 'cafe.closed' };
      list.push({ id: 'cafe:visit', kind: 'cafe', modes: ['avatar'], radius: 3, priority: 10,
        where: () => table, label: g => this.cafeOpen(g) ? visit : closed,
        canUse: g => this.cafeOpen(g) ? ok : deny, use: g => this.cafeVisit(g) });
    }
    return list;
  },

  snapshot() {
    return { shops: this.shops.map((s) => s.id), sold: this.sold, day: this.day };
  },
};
