// Coins, inventory and buy/sell; furniture and wallpaper are held as the home's unplaced stock instead of the bag.
import { reportLifeDiary } from '../plugin/life-diary.js';
import { getActor } from '../core/actors.js';

export const ALLOWANCE_GIFT = 10;
const HOME_KINDS = new Set(['furniture', 'wallpaper']);
export const isHomeGood = (item) => HOME_KINDS.has(item?.kind);
export const economySystem = {
  name: 'economy',
  coins: 30,
  inventory: {},

  init(G) {
    const e = G.state?.economy || {};
    this.coins = e.coins ?? 30;
    this.allowance = e.allowance ?? 0;
    this.weekly = e.weekly === true;
    this.nextPayDay = this.weekly ? e.nextPayDay ?? G.time.day + 7 : null;
    this.shareSales = e.shareSales === true;
    this.incomeSeq = e.incomeSeq ?? 0;
    this.shoppingDay = e.shoppingDay ?? null;
    this.parcel = e.parcel ?? null;
    this.cafeDay = e.cafeDay ?? null;
    this.history = (e.history || []).slice(-12);
    this.cookedAt = Number.isFinite(e.cookedAt) ? e.cookedAt : null;
    this.inventory = { ...(e.inventory || {}) };
    G.economy = this;
    this.G = G;
    G.commands?.register('economy.giveAllowance', () => this.giveAllowance(G), { owner: 'economy' });
    G.commands?.register('economy.buy', (payload = {}) => this.buyItem(G, payload.id, payload.shopId), { owner: 'economy' });
    G.commands?.register('economy.sell', (payload = {}) => this.sellItem(G, payload.id, payload.shopId), { owner: 'economy' });
    G.commands?.register('economy.use', (payload = {}) => this.useItem(G, payload.id), { owner: 'economy' });
  },

  setIncomeOption(G, key, enabled) {
    if (!['weekly', 'shareSales'].includes(key) || typeof enabled !== 'boolean' || this[key] === enabled) return;
    this[key] = enabled;
    if (key === 'weekly') this.nextPayDay = enabled ? G.time.day + 7 : null;
    G.saveNow?.();
  },

  update(G) {
    if (!this.weekly || G.titleOpen || G.time.muted || G.time.day < this.nextPayDay || this.coins < ALLOWANCE_GIFT) return;
    if (!this.credit(G, ALLOWANCE_GIFT, 'weekly', 'allowance')) return;
    this.coins -= ALLOWANCE_GIFT;
    this.nextPayDay = G.time.day + 7;
    G.saveNow?.();
    G.log(G.t('life.weekly', { day: G.time.day, price: ALLOWANCE_GIFT }));
    if (G.journalOpen) G.ui?.refreshShoppingNotes?.();
  },

  credit(G, amount, kind, id) {
    if (!Number.isSafeInteger(amount) || amount <= 0 || !Number.isSafeInteger(this.allowance + amount)) return false;
    this.allowance += amount;
    if (kind) this.remember(G, kind, id, amount);
    return true;
  },

  saleShare(item, price) {
    return this.shareSales && item?.shareSale ? Math.floor(price / 2) : 0;
  },

  giveAllowance(G) {
    const amount = ALLOWANCE_GIFT;
    if (!(this.coins >= amount) || !this.credit(G, amount)) return { ok: false };
    this.coins -= amount;
    G.saveNow?.();
    G.log(G.t('shop.given', { amount, balance: this.allowance }));
    return { ok: true };
  },

  remember(G, kind, id, price = 0) {
    this.history ??= [];
    this.history.push({ day: G.time.day, kind, id, price });
    const row = this.history.at(-1);
    if (kind === 'sale') row.key = `sale:${row.day}:${++this.incomeSeq}`;
    reportLifeDiary(row);
    if (this.history.length > 12) this.history.shift();
  },

  settleCafe(G, shift) {
    const day = G.time.day;
    const cafe = G.city?.cafe;
    if (!cafe) return false;
    const tip = shift?.visited ? cafe.tip : 0;
    if (!shift || shift !== G.catgirl?.cafeShift || shift.phase !== 'serve' || shift.day !== day
      || this.cafeDay >= day || !G.city?.cafeOpen?.(G) || !Number.isSafeInteger(this.allowance + cafe.wage + tip)) return false;
    const cat = getActor(G, 'catgirl');
    const table = G.city.cafe.table;
    if (G.catgirl.activity?.id !== 'cafe' || G.time.now < shift.until || cat.space !== 'world'
      || Math.hypot(cat.x - table.x, cat.z - table.z) > 0.8) return false;
    const recipe = G.city.menu(G).find(r => r.id === shift.dish);
    if (!G.city.canSupply(G, recipe)) return false;
    const ordered = shift.order && G.city.atTable(G) && this.coins >= recipe.price;
    for (const [id, n] of Object.entries(recipe.ingredients)) {
      for (let i = 0; i < n; i++) G.city.take(cafe.supplier, id);
    }
    if (ordered) this.coins -= recipe.price;
    this.cafeDay = day;
    const worker = G.catgirl;
    worker.needs.energy = worker.clamp(worker.needs.energy - 8);
    worker.needs.hunger = worker.clamp(worker.needs.hunger - 5);
    this.credit(G, cafe.wage, 'wage', recipe.id);
    if (tip) this.credit(G, tip, 'tip', recipe.id);
    G.saveNow?.();
    if (shift.order) G.log(G.t(ordered ? 'cafe.enjoy' : 'cafe.cancelled', { name: G.t(`dessert.${recipe.id}`), price: recipe.price }));
    G.log(G.t('cafe.paid', { amount: cafe.wage + tip }));
    return true;
  },

  noteShortage(G, id) {
    if (this.history.some(r => r.kind === 'soldOut' && r.id === id && r.day === G.time.day)) return;
    this.remember(G, 'soldOut', id);
    G.saveNow?.();
  },

  payAtShop(G, shop, id) {
    const day = G.time?.day;
    if (G.mode !== 'observation' || !day || this.shoppingDay >= day || this.parcel) return false;
    if (!G.city?.shops?.includes(shop) || !G.city.isOpen(shop, G) || !shop.stock.includes(id)) return false;
    const cat = getActor(G, 'catgirl');
    if (!G.companion?.pos || cat.space !== 'world' || Math.hypot(cat.x - shop.x, cat.z - shop.z) > 5) return false;
    const item = G.city.item(id);
    const goal = G.city.savingsGoal?.(G);
    if (goal ? goal.id !== id || !G.homestead?.addStock : item?.kind !== 'food') return false;
    if (['rain', 'storm', 'snow', 'blizzard'].includes(G.time.weather)) return false;
    if (!Number.isSafeInteger(item.price) || item.price <= 0 || !(this.allowance >= item.price)) return false;
    G.city.update(G);
    if (!G.city.take(shop, id)) return false;
    this.allowance -= item.price;
    this.shoppingDay = day;
    this.parcel = id;
    this.remember(G, 'paid', id, item.price);
    G.saveNow?.();
    G.log(G.t('shop.catPaid', { shop: shop.name, name: item.name, price: item.price }));
    return true;
  },

  deliverParcel(G, home = false) {
    if (!this.parcel || !G.city?.catalogReady) return false;
    const item = G.city.item(this.parcel);
    if (!['food', 'furniture'].includes(item?.kind)) {
      const id = this.parcel;
      const receipt = this.history.findLast(r => r.id === id && r.day === this.shoppingDay && ['paid', 'refund', 'stock', 'bag'].includes(r.kind));
      this.parcel = null;
      if (receipt?.kind === 'paid' && Number.isSafeInteger(this.allowance + receipt.price)) {
        this.credit(G, receipt.price, 'refund', id);
        G.log(G.t('life.refund', { day: G.time.day, price: receipt.price }));
      }
      G.saveNow?.();
      return false;
    }
    const furniture = item?.kind === 'furniture';
    if (furniture) {
      if (!G.homestead?.addStock?.(G, item.id, 1, { deferSave: true })) return false;
    } else if (item?.kind === 'food') this.addItem(item.id);
    else return false;
    this.parcel = null;
    this.remember(G, furniture ? 'stock' : 'bag', item.id);
    G.saveNow?.();
    if (home && furniture) {
      G.log(G.t('log.catgirlReply', { reply: G.t('life.wishHome', { name: item.name }) }));
      G.ui?.showWishHome?.(item.id);
    } else G.log(G.t(furniture ? 'life.furniture' : home ? 'shop.catHome' : 'shop.catStored', { name: item.name }));
    if (G.bagOpen) G.ui?.renderBag?.();
    return true;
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

  closed(G, shop) {
    if (!shop || G.city?.isOpen?.(shop, G) !== false) return false;
    G.log(G.t('log.shopClosed', { name: shop.name, open: shop.hours?.[0] ?? 0 }));
    return true;
  },

  buyItem(G, itemId, shopId) {
    const item = G.city?.item?.(itemId);
    if (!item) return { ok: false };
    const shop = shopId ? G.city?.shops?.find((s) => s.id === shopId) : null;
    if (this.closed(G, shop)) return { ok: false, reason: 'closed' };
    if (shop && G.city?.remaining?.(shop, itemId) <= 0) {
      G.log(G.t('shop.soldOut', { name: item.name }));
      return { ok: false, reason: 'soldOut' };
    }
    if (this.coins < item.price) {
      G.log(G.t('shop.noMoney'));
      return { ok: false };
    }
    if (isHomeGood(item)) {
      if (!G.homestead?.addStock?.(G, itemId, 1, { deferSave: true })) return { ok: false, reason: 'unavailable' };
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
    if (isHomeGood(item)) G.saveNow?.();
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
    const shop = shopId ? G.city?.shops?.find((s) => s.id === shopId) : null;
    if (this.closed(G, shop)) return { ok: false, reason: 'closed' };
    const actor = getActor(G, 'owner');
    if (!shop || G.mode !== 'avatar' || actor.space !== 'world' || G.player?.flying || !(Math.hypot(actor.x - shop.x, actor.z - shop.z) <= 5)) return { ok: false, reason: 'distance' };
    const item = G.city?.item?.(itemId);
    if (!item) return { ok: false, reason: 'missing' };
    if (!this.count(itemId)) return { ok: false, reason: 'empty' };
    if (item.kind === 'key' || item.sell === false) return { ok: false, reason: 'bound' };
    const price = this.sellValue(item);
    const share = this.saleShare(item, price);
    if (!Number.isSafeInteger(this.coins + (price - share)) || (share && !Number.isSafeInteger(this.allowance + share))) return { ok: false, reason: 'overflow' };
    if (price <= 0) return { ok: false, reason: 'worthless' };
    if (isHomeGood(item)) {
      if (!G.homestead?.takeStock?.(G, itemId, 1, { deferSave: true })) return { ok: false, reason: 'empty' };
    } else {
      this.inventory[itemId] -= 1;
      if (!this.inventory[itemId]) delete this.inventory[itemId];
    }
    this.coins += price - share;
    if (share) this.credit(G, share, 'sale', itemId);
    G.saveNow?.();
    G.log(G.t(share ? 'income.sold' : 'shop.soldItem', { name: item.name, price: price - share, share }));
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
    return {
      coins: this.coins, inventory: this.inventory, cookedAt: this.cookedAt ?? null,
      weekly: this.weekly, nextPayDay: this.nextPayDay, shareSales: this.shareSales, incomeSeq: this.incomeSeq,
      history: this.history?.slice() || [], cafeDay: this.cafeDay ?? null,
      allowance: this.allowance ?? 0, shoppingDay: this.shoppingDay ?? null, parcel: this.parcel ?? null,
    };
  },
};
