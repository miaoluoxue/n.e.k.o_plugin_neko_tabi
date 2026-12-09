// Coins, inventory and buy/sell; furniture and wallpaper are held as the home's unplaced stock instead of the bag.
const HOME_KINDS = new Set(['furniture', 'wallpaper']);
export const isHomeGood = (item) => HOME_KINDS.has(item?.kind);
export const economySystem = {
  name: 'economy',
  coins: 30,
  inventory: {},

  init(G) {
    const e = G.state?.economy || {};
    this.coins = e.coins ?? 30;
    this.cookedAt = Number.isFinite(e.cookedAt) ? e.cookedAt : null;
    this.inventory = { ...(e.inventory || {}) };
    G.economy = this;
    this.G = G;
    G.commands?.register('economy.buy', (payload = {}) => this.buyItem(G, payload.id, payload.shopId), { owner: 'economy' });
    G.commands?.register('economy.sell', (payload = {}) => this.sellItem(G, payload.id, payload.shopId), { owner: 'economy' });
    G.commands?.register('economy.use', (payload = {}) => this.useItem(G, payload.id), { owner: 'economy' });
  },

  // Furniture and wallpaper live in homestead.property.stock (one count, one writer).
  isFurniture(G, itemId) {
    return isHomeGood((G || this.G)?.city?.item?.(itemId));
  },

  buy(item, price) {
    if (this.coins < price) return false;
    this.coins -= price;
    this.inventory[item] = (this.inventory[item] || 0) + 1;
    return true;
  },

  addCoins(amount) {
    const value = Math.max(0, Math.round(Number(amount) || 0));
    this.coins += value;
    return this.coins;
  },

  addItem(itemId, n = 1) {
    const count = Math.max(0, Math.round(Number(n) || 0));
    if (!itemId || !count) return 0;
    if (this.isFurniture(null, itemId)) {
      this.G?.homestead?.addStock?.(this.G, itemId, count);
      return this.count(itemId);
    }
    this.inventory[itemId] = (this.inventory[itemId] || 0) + count;
    return this.inventory[itemId];
  },

  useItem(G, itemId) {
    const item = G.city?.item?.(itemId);
    if (!item) return { ok: false, reason: 'missing' };
    if (isHomeGood(item)) return { ok: false, reason: item.kind };
    if (!this.count(itemId)) return { ok: false, reason: 'empty' };
    if (!G.catgirl?.consume) return { ok: false, reason: 'unavailable' };
    const result = G.catgirl.consume(G, item);
    if (!result?.ok) return result;
    this.inventory[itemId] -= 1;
    if (!this.inventory[itemId]) delete this.inventory[itemId];
    G.events.emit('economy:use', { id: itemId, kind: item.kind });
    return { ok: true, mode: result.mode, item };
  },

  buyItem(G, itemId, shopId) {
    const item = G.city?.item?.(itemId);
    if (!item) return { ok: false };
    const shop = shopId ? G.city?.shops?.find((s) => s.id === shopId) : null;
    if (shop && G.city?.remaining?.(shop, itemId) <= 0) {
      G.log(G.t('shop.soldOut', { name: item.name }));
      return { ok: false, reason: 'soldOut' };
    }
    if (this.coins < item.price) {
      G.log(G.t('shop.noMoney'));
      return { ok: false };
    }
    if (isHomeGood(item)) {
      if (!G.homestead?.addStock?.(G, itemId, 1)) return { ok: false, reason: 'unavailable' };
      this.coins -= item.price;
    } else {
      this.coins -= item.price;
      this.inventory[itemId] = (this.inventory[itemId] || 0) + 1;
    }
    if (shop) G.city?.take?.(shop, itemId);
    G.log(G.t('shop.bought', { name: item.name, price: item.price }));
    // First furniture ever bought: say where it went and how to place it.
    if (item.kind === 'furniture' && G.world?.flags && !G.world.flags.tipFurnitureBought) {
      G.world.flags.tipFurnitureBought = true;
      G.log(G.t('tip.furnitureBought'));
    }
    if (item.kind === 'wallpaper' && G.world?.flags && !G.world.flags.tipWallpaperBought) {
      G.world.flags.tipWallpaperBought = true;
      G.log(G.t('tip.wallpaperBought'));
    }
    G.events.emit('economy:buy', { id: itemId });
    return { ok: true };
  },

  count(itemId) {
    if (this.isFurniture(null, itemId)) return this.G?.homestead?.stockCount?.(itemId) || 0;
    return this.inventory[itemId] || 0;
  },

  // Takes items out of the bag without feeding them to anyone (e.g. a meal served at the table).
  take(itemId, n = 1) {
    const count = Math.max(0, Math.round(Number(n) || 0));
    const have = this.inventory[itemId] || 0;
    if (!itemId || !count || have < count) return 0;
    const left = have - count;
    if (left > 0) this.inventory[itemId] = left;
    else delete this.inventory[itemId];
    return count;
  },

  sellValue(item) {
    if (!item) return 0;
    const value = Number(item.sell);
    if (Number.isFinite(value)) return Math.max(0, Math.floor(value));
    return Math.max(1, Math.floor((Number(item.price) || 0) / 2));
  },

  sellItem(G, itemId, shopId) {
    const item = G.city?.item?.(itemId);
    if (!item) return { ok: false, reason: 'missing' };
    if (!this.count(itemId)) return { ok: false, reason: 'empty' };
    if (item.kind === 'key' || item.sell === false) return { ok: false, reason: 'bound' };
    const price = this.sellValue(item);
    if (price <= 0) return { ok: false, reason: 'worthless' };
    if (isHomeGood(item)) {
      if (!G.homestead?.takeStock?.(G, itemId, 1)) return { ok: false, reason: 'empty' };
    } else {
      this.inventory[itemId] -= 1;
      if (!this.inventory[itemId]) delete this.inventory[itemId];
    }
    this.coins += price;
    G.log(G.t('shop.soldItem', { name: item.name, price }));
    G.events.emit('economy:sell', { id: itemId, price, shopId: shopId || null });
    return { ok: true, price };
  },

  sell(item, price) {
    if (!this.inventory[item]) return false;
    this.inventory[item] -= 1;
    if (!this.inventory[item]) delete this.inventory[item];
    this.coins += price;
    return true;
  },

  snapshot() {
    return { coins: this.coins, inventory: this.inventory, cookedAt: this.cookedAt ?? null };
  },
};
