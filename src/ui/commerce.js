// Shop and bag rendering, actions and inventory rows.
import { ALLOWANCE_GIFT } from '../economy/economy.js';
import { panelBlocked } from './panels.js';
import { renderInventory } from './inventory-view.js';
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
    if (panelBlocked(this.G)) return false;
    if (!this.el.bag) return false;
    if (this.G.mapOpen) this.closeWorldMap();
    if (this.G.shopOpen) this.closeShop();
    if (this.G.journalOpen) this.closeJournal();
    if (this.G.settingsOpen) this.closeSettings();
    this.G.bagOpen = true;
    document.getElementById('hud')?.setAttribute('data-bag-open', 'true');
    this.G.input?.clear?.();
    this.el.bag.hidden = false;
    this.renderBag();
    this.el.bagClose?.focus?.();
    this.G.events.emit('bag:opened');
    return true;
  },

  closeBag() {
    this.G.bagOpen = false;
    document.getElementById('hud')?.removeAttribute('data-bag-open');
    this.G.input?.clear?.();
    if (this.el.bag) this.el.bag.hidden = true;
    this.G.events.emit('bag:closed');
  },

  renderBag() {
    const G = this.G;
    if (!this.el.bagList) return;
    if (this.el.bagCoins) this.el.bagCoins.textContent = String(Math.round(G.economy?.coins ?? 0));
    renderInventory(this, G, bagRows(G));
  },

  openShop(shopId) {
    const G = this.G;
    if (panelBlocked(G)) return false;
    const shop = shopId === 'cafe' ? G.city.cafe : G.city?.shops?.find((s) => s.id === shopId);
    if (!shop) return false;
    if (G.city?.isOpen && !G.city.isOpen(shop, G)) {
      G.log(G.t('log.shopClosed', { name: shop.name, open: shop.hours?.[0] ?? 0 }));
      return false;
    }
    if (G.mapOpen) this.closeWorldMap();
    if (G.settingsOpen) this.closeSettings();
    if (G.journalOpen) this.closeJournal();
    this.shopId = shopId;
    this.shopMode = 'buy';
    if (G.bagOpen) this.closeBag();
    G.shopOpen = true;
    G.input?.clear?.();
    if (this.el.shop) this.el.shop.hidden = false;
    this.renderShop();
    this.el.shopClose?.focus?.();
    if (shop.keeper) G.log(G.t(`shop.hello.${shop.keeper}`, { keeper: G.t(`keeper.${shop.keeper}`) }));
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

  renderCafe() {
    const { G, el } = this;
    el.shopTitle.textContent = G.t('location.cafe');
    el.shopCoins.textContent = String(G.economy.coins);
    el.shop.querySelector('.shop-kicker').textContent = G.t('cafe.menu');
    const hint = el.shop.querySelector('.shop-hint');
    hint.textContent = G.t('cafe.hint');
    el.shopList.replaceChildren();
    for (const recipe of G.city.menu(G)) {
      const row = document.createElement('li');
      row.className = 'shop-item';
      const info = document.createElement('div');
      const name = document.createElement('b');
      name.textContent = G.t(`dessert.${recipe.id}`);
      const detail = document.createElement('span');
      detail.className = 'bag-desc';
      detail.textContent = Object.entries(recipe.ingredients).map(([id, n]) => `${G.city.item(id)?.name || id} × ${n}`).join(' · ');
      info.append(name, detail);
      const order = document.createElement('button');
      order.type = 'button';
      order.className = 'shop-use';
      const stocked = G.city.canSupply(G, recipe);
      order.disabled = !stocked || G.economy.coins < recipe.price;
      order.textContent = G.t(!stocked ? 'cafe.empty' : order.disabled ? 'cafe.short' : 'cafe.order', { price: recipe.price });
      order.setAttribute('aria-label', `${name.textContent} · ${order.textContent}`);
      order.addEventListener('click', () => {
        if (G.city.orderDessert(G, recipe.id)) this.closeShop();
        else hint.textContent = G.t('cafe.cancelled');
      });
      row.append(info, order);
      el.shopList.append(row);
    }
  },

  renderShop() {
    const G = this.G;
    this.el.shop?.classList?.toggle('cafe-menu', this.shopId === 'cafe');
    if (this.shopId === 'cafe') return this.renderCafe();
    const shop = G.city?.shops?.find((s) => s.id === this.shopId);
    if (!shop) return;
    if (this.el.shopTitle) this.el.shopTitle.textContent = shop.name;
    const staff = this.el.shop?.querySelector?.('.shop-kicker');
    if (staff && shop.keeper) staff.textContent = G.t('shop.staff', {
      shop: G.t('shop.kicker'), keeper: G.t(`keeper.${shop.keeper}`), open: shop.hours[0], close: shop.hours[1],
    });
    const hint = this.el.shop?.querySelector?.('.shop-hint');
    if (hint && shop.keeper) hint.textContent = G.t(`shop.hello.${shop.keeper}`, { keeper: G.t(`keeper.${shop.keeper}`) });
    const purse = this.el.shopCoins?.parentElement;
    if (purse) {
      let give = purse.querySelector('button');
      if (!give) {
        give = document.createElement('button');
        give.type = 'button';
        give.className = 'shop-use';
        give.addEventListener('click', async () => {
          if (!G.shopOpen) return;
          await G.commands?.run('economy.giveAllowance');
          this.updateCoins();
          this.renderShop();
        });
        purse.append(give);
      }
      give.disabled = !(G.economy?.coins >= ALLOWANCE_GIFT);
      give.textContent = G.t('shop.allowance', { amount: ALLOWANCE_GIFT, balance: G.economy?.allowance ?? 0 });
    }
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
        if (result?.reason === 'closed') return this.closeShop();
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
      const share = G.economy.saleShare?.(G.city.item(row.id), row.sell) || 0;
      price.textContent = G.t(share ? 'income.preview' : 'shop.sellPrice', { price: row.sell - share, share });
      info.append(price);
      const actions = document.createElement('div');
      actions.className = 'shop-actions';
      const sell = document.createElement('button');
      sell.className = 'shop-sell';
      sell.textContent = G.t('shop.sell', { price: row.sell });
      sell.disabled = (G.economy?.count?.(row.id) ?? 0) <= 0;
      sell.addEventListener('click', async () => {
        const result = await G.commands?.run('economy.sell', { id: row.id, shopId: this.shopId });
        if (result?.reason === 'closed') return this.closeShop();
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
    const coins = Math.round(this.G.economy?.coins ?? 0);
    if (this.G.bagOpen && this.el.bagCoins) this.el.bagCoins.textContent = String(coins);
    if (this.el.coins) {
      this.el.coins.textContent = this.G.t('hud.coins', { n: Math.round(this.G.economy?.coins ?? 0) });
    }
  },
};
