// Shop and bag rendering, actions and inventory rows.
import { reportHostEvent } from '../plugin/host-events.js';

const KIND_ORDER = { food: 0, gift: 1, seed: 2, material: 3, furniture: 4, wallpaper: 5 };
const KIND_LABEL = { food: 'bag.kind.food', gift: 'bag.kind.gift', material: 'bag.kind.material', furniture: 'bag.kind.furniture', seed: 'bag.kind.seed', wallpaper: 'bag.kind.wallpaper' };
const NEED_LABEL = { hunger: 'need.hunger', energy: 'need.energy', mood: 'need.mood', hygiene: 'need.hygiene', social: 'need.social' };

export function bagRows(G) {
  const inventory = G.economy?.inventory || {};
  const shelf = G.city?.items || [];
  const rows = [];
  for (const [id, count] of Object.entries(inventory)) {
    if (!count) continue;
    const item = G.city?.item?.(id);
    if (!item) continue;
    const effect = Object.entries(item.needs || {})
      .filter(([key]) => NEED_LABEL[key])
      .map(([key, value]) => `${G.t(NEED_LABEL[key])}+${value}`)
      .join(' ');
    rows.push({
      id, name: item.name, count, kind: item.kind || 'misc', effect,
      desc: item.desc || '', sell: G.economy?.sellValue?.(item) ?? 0,
      order: shelf.indexOf(item),
    });
  }
  // Furniture and wallpaper the owner has bought but not used: the home's stock, each kind its own group.
  for (const [id, count] of Object.entries(G.homestead?.property?.stock || {})) {
    if (!count) continue;
    const item = G.city?.item?.(id);
    if (!item || (item.kind !== 'furniture' && item.kind !== 'wallpaper')) continue;
    rows.push({
      id, name: item.name, count, kind: item.kind, effect: '',
      desc: item.desc || '', sell: G.economy?.sellValue?.(item) ?? 0,
      order: shelf.indexOf(item),
    });
  }
  return rows.sort((a, b) => (KIND_ORDER[a.kind] ?? 3) - (KIND_ORDER[b.kind] ?? 3) || a.order - b.order);
}

export const commerceMethods = {
  openBag() {
    if (!this.el.bag) return false;
    if (this.G.mapOpen) this.closeWorldMap();
    if (this.G.titleOpen || this.G.shopOpen) return false;
    if (this.G.journalOpen) this.closeJournal();
    this.G.bagOpen = true;
    this.G.input?.clear?.();
    this.el.bag.hidden = false;
    this.renderBag();
    this.G.events.emit('bag:opened');
    return true;
  },

  closeBag() {
    this.G.bagOpen = false;
    this.G.input?.clear?.();
    if (this.el.bag) this.el.bag.hidden = true;
    this.G.events.emit('bag:closed');
  },

  renderBag() {
    const G = this.G;
    if (!this.el.bagList) return;
    if (this.el.bagCoins) this.el.bagCoins.textContent = String(Math.round(G.economy?.coins ?? 0));
    this.el.bagList.textContent = '';
    const rows = bagRows(G);
    if (!rows.length) {
      const li = document.createElement('li');
      li.className = 'bag-empty';
      li.textContent = G.t('bag.empty');
      this.el.bagList.append(li);
      return;
    }
    let lastKind = '';
    for (const row of rows) {
      if (row.kind !== lastKind) {
        lastKind = row.kind;
        const head = document.createElement('li');
        head.className = 'bag-group';
        head.textContent = G.t(KIND_LABEL[row.kind] || 'bag.kind.material');
        this.el.bagList.append(head);
      }
      const li = document.createElement('li');
      li.className = 'shop-item';
      const info = document.createElement('div');
      const name = document.createElement('b');
      name.textContent = row.name;
      const owned = document.createElement('span');
      owned.textContent = G.t('shop.owned', { n: row.count });
      info.append(name, owned);
      if (row.desc) {
        const desc = document.createElement('span');
        desc.className = 'bag-desc';
        desc.textContent = row.desc;
        info.append(desc);
      }
      if (row.effect) {
        const effect = document.createElement('span');
        effect.className = 'bag-effect';
        effect.textContent = row.effect;
        info.append(effect);
      }
      if (row.kind === 'material' && row.sell > 0) {
        const sell = document.createElement('span');
        sell.className = 'bag-sell';
        sell.textContent = G.t('bag.sellHint', { price: row.sell });
        info.append(sell);
      }
      const actions = document.createElement('div');
      actions.className = 'shop-actions';
      if (row.kind === 'food' || row.kind === 'gift') {
        const use = document.createElement('button');
        use.className = 'shop-use';
        use.dataset.item = row.id;
        use.textContent = G.t(row.kind === 'food' ? 'shop.feed' : 'shop.gift', { n: row.count });
        use.addEventListener('click', async () => {
          const result = await G.commands?.run('economy.use', { id: row.id });
          if (!result?.ok) G.log(G.t('bag.useFailed'));
          this.renderBag();
          this.updateCoins();
        });
        actions.append(use);
      }
      if (row.kind === 'furniture' || row.kind === 'wallpaper') {
        const place = document.createElement('button');
        place.className = 'shop-use';
        place.dataset.item = row.id;
        place.textContent = G.t(row.kind === 'wallpaper' ? 'bag.paper' : 'bag.place');
        place.addEventListener('click', async () => {
          const result = await G.commands?.run('furniture.build', { open: true, id: row.id });
          if (result?.ok) this.closeBag();
        });
        actions.append(place);
      }
      li.append(info, actions);
      this.el.bagList.append(li);
    }
  },

  openShop(shopId) {
    const G = this.G;
    if (G.mapOpen) this.closeWorldMap();
    const shop = G.city?.shops?.find((s) => s.id === shopId);
    if (!shop) return false;
    if (G.city?.isOpen && !G.city.isOpen(shop, G)) {
      G.log(G.t('log.shopClosed', { name: shop.name, open: shop.hours?.[0] ?? 0 }));
      return false;
    }
    this.shopId = shopId;
    this.shopMode = 'buy';
    if (G.bagOpen) this.closeBag();
    G.shopOpen = true;
    G.input?.clear?.();
    if (this.el.shop) this.el.shop.hidden = false;
    this.renderShop();
    G.events.emit('shop:opened', { id: shopId });
    return true;
  },

  closeShop() {
    this.shopId = null;
    this.shopMode = 'buy';
    this.G.shopOpen = false;
    this.G.input?.clear?.();
    if (this.el.shop) this.el.shop.hidden = true;
    this.G.events.emit('shop:closed');
  },

  renderShop() {
    const G = this.G;
    const shop = G.city?.shops?.find((s) => s.id === this.shopId);
    if (!shop) return;
    if (this.el.shopTitle) this.el.shopTitle.textContent = shop.name;
    if (this.el.shopCoins) this.el.shopCoins.textContent = String(Math.round(G.economy?.coins ?? 0));
    if (!this.el.shopList) return;
    const sellMode = this.shopMode === 'sell';
    this.el.shopTabBuy?.classList.toggle('on', !sellMode);
    this.el.shopTabSell?.classList.toggle('on', sellMode);
    this.el.shopList.textContent = '';
    if (sellMode) {
      this.renderShopSell(G);
      return;
    }
    let lastKind = '';
    for (const id of shop.stock || []) {
      const item = G.city?.item?.(id);
      if (!item) continue;
      const kind = item.kind || 'material';
      if (kind !== lastKind) {
        lastKind = kind;
        const head = document.createElement('li');
        head.className = 'bag-group';
        head.textContent = G.t(KIND_LABEL[kind] || 'bag.kind.material');
        this.el.shopList.append(head);
      }
      const ownedCount = G.economy?.count?.(id) ?? 0;
      const left = G.city?.remaining?.(shop, id) ?? Infinity;
      const li = document.createElement('li');
      li.className = 'shop-item';
      const info = document.createElement('div');
      const name = document.createElement('b');
      name.textContent = item.name;
      const owned = document.createElement('span');
      owned.textContent = G.t('shop.owned', { n: ownedCount });
      info.append(name, owned);
      if (item.desc) {
        const desc = document.createElement('span');
        desc.className = 'bag-desc';
        desc.textContent = item.desc;
        info.append(desc);
      }
      if (G.catgirl?.wishes?.includes?.(id)) {
        const wish = document.createElement('span');
        wish.className = 'shop-wish';
        wish.textContent = G.t('shop.wished');
        info.append(wish);
      }
      if (Number.isFinite(left)) {
        const rest = document.createElement('span');
        rest.className = 'shop-left';
        rest.textContent = left > 0 ? G.t('shop.left', { n: left }) : G.t('shop.soldOutShort');
        info.append(rest);
      }
      const actions = document.createElement('div');
      actions.className = 'shop-actions';
      const buy = document.createElement('button');
      buy.textContent = G.t('shop.buy', { price: item.price });
      buy.disabled = left <= 0 || (G.economy?.coins ?? 0) < item.price;
      buy.addEventListener('click', async () => {
        const result = await G.commands?.run('economy.buy', { id, shopId: shop.id });
        if (result?.ok) reportHostEvent('purchase', `买到了${item.name}`, ['shop']);
        this.renderShop();
        this.updateCoins();
      });
      actions.append(buy);
      if (ownedCount > 0 && (item.kind === 'food' || item.kind === 'gift')) {
        const use = document.createElement('button');
        use.className = 'shop-use';
        use.textContent = G.t(item.kind === 'food' ? 'shop.feed' : 'shop.gift', { n: ownedCount });
        use.addEventListener('click', async () => {
          await G.commands?.run('economy.use', { id });
          this.renderShop();
          this.updateCoins();
        });
        actions.append(use);
      }
      li.append(info, actions);
      this.el.shopList.append(li);
    }
  },

  renderShopSell(G) {
    const rows = bagRows(G).filter((row) => row.sell > 0);
    if (!rows.length) {
      const li = document.createElement('li');
      li.className = 'bag-empty';
      li.textContent = G.t('shop.sellEmpty');
      this.el.shopList.append(li);
      return;
    }
    for (const row of rows) {
      const li = document.createElement('li');
      li.className = 'shop-item';
      const info = document.createElement('div');
      const name = document.createElement('b');
      name.textContent = row.name;
      const owned = document.createElement('span');
      owned.textContent = G.t('shop.owned', { n: row.count });
      info.append(name, owned);
      if (row.desc) {
        const desc = document.createElement('span');
        desc.className = 'bag-desc';
        desc.textContent = row.desc;
        info.append(desc);
      }
      const price = document.createElement('span');
      price.className = 'shop-sell-price';
      price.textContent = G.t('shop.sellPrice', { price: row.sell });
      info.append(price);
      const actions = document.createElement('div');
      actions.className = 'shop-actions';
      const sell = document.createElement('button');
      sell.className = 'shop-sell';
      sell.textContent = G.t('shop.sell', { price: row.sell });
      sell.disabled = (G.economy?.count?.(row.id) ?? 0) <= 0;
      sell.addEventListener('click', async () => {
        const result = await G.commands?.run('economy.sell', { id: row.id, shopId: this.shopId });
        if (result?.ok) reportHostEvent('sale', `卖出了${row.name}`, ['shop']);
        this.renderShop();
        this.updateCoins();
      });
      actions.append(sell);
      li.append(info, actions);
      this.el.shopList.append(li);
    }
  },

  updateCoins() {
    if (this.el.coins) {
      this.el.coins.textContent = this.G.t('hud.coins', { n: Math.round(this.G.economy?.coins ?? 0) });
    }
  },
};
