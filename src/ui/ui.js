// HUD, action buttons and journal log.
import { reportHostEvent } from '../plugin/host-events.js';
import { MAP_SPAN, mapCenter, project, inWindow, nearbyRegions, nearbyMarks, arrowPoints } from './minimap.js';
import { renderSettings } from './settings.js';
import { createRadialMenu } from './radial.js';
import { createSpellbar } from './spellbar.js';
import { createWorldMap } from './worldmap.js';
import { getActor } from '../core/actors.js';

const REGION_FILL = {
  water: 'rgba(120, 180, 214, .55)',
  forest: 'rgba(126, 178, 126, .45)',
  meadow: 'rgba(214, 196, 138, .55)',
  town: 'rgba(206, 176, 146, .55)',
  home: 'rgba(232, 202, 170, .6)',
  rock: 'rgba(168, 168, 176, .45)',
  grass: 'rgba(150, 194, 138, .4)',
};

const KIND_ORDER = { food: 0, gift: 1, material: 2, furniture: 3 };
const KIND_LABEL = { food: 'bag.kind.food', gift: 'bag.kind.gift', material: 'bag.kind.material', furniture: 'bag.kind.furniture' };
const NEED_LABEL = { hunger: 'need.hunger', energy: 'need.energy', mood: 'need.mood', hygiene: 'need.hygiene', social: 'need.social' };

function saveSettings(G) {
  G.saveNow?.();
}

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
  // Furniture the owner has bought but not placed: the home's stock, shown as its own group.
  for (const [id, count] of Object.entries(G.homestead?.property?.stock || {})) {
    if (!count) continue;
    const item = G.city?.item?.(id);
    if (!item || item.kind !== 'furniture') continue;
    rows.push({
      id, name: item.name, count, kind: 'furniture', effect: '',
      desc: item.desc || '', sell: G.economy?.sellValue?.(item) ?? 0,
      order: shelf.indexOf(item),
    });
  }
  return rows.sort((a, b) => (KIND_ORDER[a.kind] ?? 3) - (KIND_ORDER[b.kind] ?? 3) || a.order - b.order);
}

export const uiSystem = {
  name: 'ui',
  acc: 0,
  _relStage: undefined,

  init(G) {
    this.G = G;
    G.ui = this;
    this.el = {
      clock: document.getElementById('clock'),
      weather: document.getElementById('weather'),
      modeLabel: document.getElementById('mode-label'),
      catActivity: document.getElementById('cat-activity'),
      catNeeds: document.getElementById('cat-needs'),
      catRel: document.getElementById('cat-rel'),
      catExplore: document.getElementById('cat-explore'),
      owner: document.getElementById('owner-status'),
      log: document.getElementById('log-list'),
      hint: document.getElementById('hint'),
      prompt: document.getElementById('interact-prompt'),
      place: document.getElementById('hud-place'),
      modeChip: document.getElementById('hud-mode'),
      speedChip: document.getElementById('hud-speed'),
      altChip: document.getElementById('hud-alt'),
      coins: document.getElementById('coins'),
      shop: document.getElementById('shop'),
      shopTitle: document.getElementById('shop-title'),
      shopCoins: document.getElementById('shop-coins'),
      shopList: document.getElementById('shop-list'),
      shopClose: document.getElementById('shop-close'),
      shopTabBuy: document.getElementById('shop-tab-buy'),
      shopTabSell: document.getElementById('shop-tab-sell'),
      bag: document.getElementById('bag'),
      bagCoins: document.getElementById('bag-coins'),
      bagList: document.getElementById('bag-list'),
      bagClose: document.getElementById('bag-close'),
      journal: document.getElementById('journal'),
      journalClose: document.getElementById('journal-close'),
      map: document.getElementById('map'),
      mapCanvas: document.getElementById('map-canvas'),
      obs: document.getElementById('mode-observation'),
      ava: document.getElementById('mode-avatar'),
      idea: document.getElementById('idea'),
      ideaText: document.getElementById('idea-text'),
      pack: document.getElementById('pack'),
      unpack: document.getElementById('unpack'),
      settings: document.getElementById('settings'),
      settingsBody: document.getElementById('settings-body'),
      settingsClose: document.getElementById('settings-close'),
      fps: document.getElementById('fps'),
    };
    for (const el of document.querySelectorAll('[data-i18n]')) {
      el.textContent = G.t(el.dataset.i18n);
    }
    document.title = G.t('title');
    this.radial = createRadialMenu(G);
    this.spellbar = createSpellbar(G);
    this.worldmap = createWorldMap(G);
    this.bind(G);
    G.commands?.register('ui.panel', (payload = {}) => this.runPanel(payload), { owner: 'ui' });
    G.events.on('log', ({ text }) => this.addLog(text));
  },

  bind(G) {
    this.el.obs?.addEventListener('click', () => G.modes?.set('observation'));
    this.el.ava?.addEventListener('click', () => G.modes?.set('avatar'));
    document.getElementById('request-eat')?.addEventListener('click', () => {
      G.host?.dispatch({ type: 'catgirl.request', activity: 'cook' });
    });
    document.getElementById('request-walk')?.addEventListener('click', () => {
      G.host?.dispatch({ type: 'catgirl.request', activity: 'walk_meadow' });
    });
    document.getElementById('pet')?.addEventListener('click', () => {
      G.commands?.run('catgirl.pet');
    });
    document.getElementById('guide')?.addEventListener('click', () => {
      G.host?.dispatch({ type: 'catgirl.guide' });
    });
    document.getElementById('pack')?.addEventListener('click', () => {
      G.host?.dispatch({ type: 'homestead.pack' });
    });
    document.getElementById('unpack')?.addEventListener('click', () => {
      G.host?.dispatch({ type: 'homestead.unpack' });
    });
    document.getElementById('save')?.addEventListener('click', async () => {
      await G.host?.dispatch({ type: 'save' });
      G.log(G.t('log.saved'));
    });
    document.getElementById('idea-yes')?.addEventListener('click', () => G.catgirl?.acceptIdea?.(G));
    document.getElementById('idea-no')?.addEventListener('click', () => G.catgirl?.declineIdea?.(G));
    this.el.shopClose?.addEventListener('click', () => this.closeShop());
    this.el.shopTabBuy?.addEventListener('click', () => {
      this.shopMode = 'buy';
      this.renderShop();
    });
    this.el.shopTabSell?.addEventListener('click', () => {
      this.shopMode = 'sell';
      this.renderShop();
    });
    document.getElementById('bag-open')?.addEventListener('click', () => this.openBag());
    this.el.bagClose?.addEventListener('click', () => this.closeBag());
    this.el.journalClose?.addEventListener('click', () => this.closeJournal());
    this.el.settingsClose?.addEventListener('click', () => this.closeSettings());
    const wake = () => {
      this.idle = 0;
      document.getElementById('hud')?.classList.remove('rest');
    };
    window.addEventListener('pointermove', wake, { passive: true });
    window.addEventListener('keydown', wake);
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Escape' && !e.repeat) {
        if (G.buildOpen) { G.furniture?.closeBuild?.(G); return; }
        if (G.mapOpen) { this.closeWorldMap(); return; }
        if (G.settingsOpen) { this.closeSettings(); return; }
        if (G.shopOpen) { this.closeShop(); return; }
        if (G.bagOpen) { this.closeBag(); return; }
        if (G.journalOpen) { this.closeJournal(); return; }
        if (!G.titleOpen) this.openSettings();
        return;
      }
      if (e.code === 'KeyI' && !G.shopOpen && !G.settingsOpen && !G.buildOpen && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (G.bagOpen) this.closeBag();
        else this.openBag();
      }
      if (e.code === 'KeyM' && !G.buildOpen && !G.settingsOpen && !G.shopOpen && !G.bagOpen && !G.journalOpen && !G.radialOpen && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) this.toggleMap();
    });
  },

  runPanel(payload = {}) {
    const open = payload.open !== false;
    if (payload.panel === 'map') return { ok: true, open: this.toggleMap() };
    if (payload.panel === 'shop') {
      if (!open) { this.closeShop(); return { ok: true }; }
      return { ok: this.openShop(payload.id) };
    }
    const fn = open
      ? { journal: this.openJournal, bag: this.openBag, settings: this.openSettings }[payload.panel]
      : { journal: this.closeJournal, bag: this.closeBag, settings: this.closeSettings }[payload.panel];
    if (!fn) return { ok: false, reason: `unknown panel: ${payload.panel}` };
    const result = fn.call(this);
    return { ok: open ? !!result : true };
  },

  toggleMap() {
    if (this.G.mapOpen) return this.closeWorldMap();
    return this.openWorldMap();
  },

  openWorldMap() {
    const G = this.G;
    if (!this.worldmap || G.titleOpen || G.settingsOpen || G.shopOpen || G.bagOpen || G.journalOpen || G.radialOpen) return false;
    G.input?.clear?.();
    this.el.map && (this.el.map.hidden = true);
    return this.worldmap.open();
  },

  closeWorldMap() {
    this.worldmap?.close();
    const G = this.G;
    G.mapOpen = false;
    if (G.state?.settings) {
      const show = G.state.settings.showMinimap !== false;
      if (this.el.map) this.el.map.hidden = !show;
    }
    return false;
  },

  openSettings() {
    const G = this.G;
    if (G.mapOpen) this.closeWorldMap();
    if (!this.el.settings || !this.el.settingsBody || G.settingsOpen || G.titleOpen) return false;
    if (G.shopOpen) this.closeShop();
    if (G.bagOpen) this.closeBag();
    if (G.journalOpen) this.closeJournal();
    G.settingsOpen = true;
    G.input?.clear?.();
    this.el.settings.hidden = false;
    document.getElementById('hud')?.classList.remove('rest');
    renderSettings(G, this.el.settingsBody, () => saveSettings(G));
    G.events.emit('settings:opened');
    return true;
  },

  closeSettings() {
    const G = this.G;
    G.settingsOpen = false;
    G.input?.clear?.();
    if (this.el.settings) this.el.settings.hidden = true;
    saveSettings(G);
    G.events.emit('settings:closed');
  },

  openJournal() {
    const G = this.G;
    if (G.mapOpen) this.closeWorldMap();
    if (!this.el.journal || G.titleOpen || G.shopOpen) return false;
    if (G.bagOpen) this.closeBag();
    if (G.settingsOpen) this.closeSettings();
    G.journalOpen = true;
    G.input?.clear?.();
    this.el.journal.hidden = false;
    G.events.emit('journal:opened');
    return true;
  },

  closeJournal() {
    this.G.journalOpen = false;
    this.G.input?.clear?.();
    if (this.el.journal) this.el.journal.hidden = true;
    this.G.events.emit('journal:closed');
  },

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
      if (row.kind === 'furniture') {
        const place = document.createElement('button');
        place.className = 'shop-use';
        place.dataset.item = row.id;
        place.textContent = G.t('bag.place');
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

  addLog(text) {
    if (!this.el?.log) return;
    const li = document.createElement('li');
    li.textContent = text;
    this.el.log.prepend(li);
    while (this.el.log.children.length > 12) this.el.log.lastElementChild.remove();
  },

  applySeasonWash(G) {
    const season = G.time?.season || 'spring';
    if (this._washSeason === season) return;
    this._washSeason = season;
    const el = document.getElementById('season-wash');
    if (!el) return;
    const color = { spring: '#ffd5e3', summer: '#fff1b0', autumn: '#ffb36b', winter: '#cfe4ff' }[season] || '#ffd5e3';
    el.style.background = color;
    el.style.opacity = season === 'winter' ? '.14' : '.1';
  },

  update(G, dt) {
    this.worldmap?.update?.(dt);
    const settings = G.state?.settings || {};
    this.applySeasonWash(G);
    this.idle = (this.idle || 0) + dt;
    const hud = document.getElementById('hud');
    if (settings.autoFade && !G.settingsOpen && !G.titleOpen && !G.shopOpen && !G.bagOpen && !G.journalOpen && !G.radialOpen && !G.mapOpen) {
      if (this.idle > 6) hud?.classList.add('rest');
    } else {
      hud?.classList.remove('rest');
    }
    this.fpsAcc = (this.fpsAcc || 0) + dt;
    this.fpsFrames = (this.fpsFrames || 0) + 1;
    if (this.fpsAcc >= 0.5) {
      const fps = Math.round(this.fpsFrames / this.fpsAcc);
      if (this.el?.fps) this.el.fps.textContent = String(fps);
      this.fpsAcc = 0;
      this.fpsFrames = 0;
    }
    this.mapAcc = (this.mapAcc || 0) + dt;
    if (this.mapAcc >= 0.08) {
      this.mapAcc = 0;
      this.renderMap();
    }
    this.acc = Math.max(0, this.acc + dt);
    if (this.acc < 0.15) return;
    this.acc = 0;
    this.spellbar?.update?.();
    if (!this.el?.clock) return;
    this.updateCoins();
    const t = G.time;
    this.el.clock.textContent = `${G.t('hud.date', { season: G.t(`season.${t.season}`), day: t.seasonDay })} · ${G.t(`band.${t.band}`)} ${t.clock()}`;
    this.el.weather.textContent = G.t(`weather.${t.weather}`)
      + (t.nextWeather && t.nextWeather !== t.weather ? ` · ${G.t('weather.next', { name: G.t(`weather.${t.nextWeather}`) })}` : '');
    this.el.modeLabel.textContent = G.t(`mode.${G.mode}`);
    const a = G.catgirl?.activity;
    this.el.catActivity.textContent = a ? a.name : '--';
    const n = G.catgirl?.needs;
    this.el.catNeeds.textContent = n
      ? G.t('hud.needsValue', { hunger: Math.round(n.hunger), energy: Math.round(n.energy), mood: Math.round(n.mood) })
      : '--';
    if (this.el.catRel) {
      const rel = G.catgirl?.relationship?.intimacy ?? 0;
      const stage = G.catgirl?.relationshipStage?.() ?? 0;
      this.el.catRel.textContent = `${G.t(`rel.${stage}`)} · ${Math.round(rel)}`;
      if (this._relStage === undefined) this._relStage = stage;
      else if (stage > this._relStage) {
        this._relStage = stage;
        reportHostEvent('relationship_stage', `和猫娘的关系进入：${G.t(`rel.${stage}`)}`);
      } else if (stage < this._relStage) {
        this._relStage = stage;
      }
    }
    if (this.el.catExplore) {
      const total = G.world?.discoveries?.length ?? 0;
      const found = G.world?.discovered?.size ?? 0;
      this.el.catExplore.textContent = total ? `${found} / ${total}` : '--';
    }
    const p = G.player?.pos;
    this.el.owner.textContent = G.mode === 'avatar' && p
      ? `${p.x.toFixed(0)}, ${p.z.toFixed(0)}${G.player.flying ? ` · ${G.t('hud.flying')}` : ''}`
      : G.t('hud.invisible');
    this.el.obs?.classList.toggle('on', G.mode === 'observation');
    this.el.ava?.classList.toggle('on', G.mode === 'avatar');
    const inHome = G.mode === 'avatar' && !G.player?.flying && G.interior?.cutaway?.active;
    const hintKey = G.buildOpen ? 'hint.build'
      : G.mode === 'avatar' ? (G.player?.flying ? 'hint.fly' : (inHome ? 'hint.home' : 'hint.avatar')) : 'hint.observation';
    if (this.el.hint) this.el.hint.textContent = G.t(hintKey);
    const packed = G.homestead?.packed !== false;
    if (this.el.pack) this.el.pack.hidden = packed;
    if (this.el.unpack) this.el.unpack.hidden = !packed;
    const prompt = (G.buildOpen ? G.furniture?.prompt : G.interact?.prompt) || '';
    if (this.el.prompt) {
      this.el.prompt.textContent = prompt;
      this.el.prompt.classList.toggle('on', !!prompt);
    }
    const idea = G.catgirl?.idea;
    if (this.el.idea) {
      this.el.idea.hidden = !idea;
      if (idea && this.el.ideaText) this.el.ideaText.textContent = G.t(idea.text, idea.params);
    }
    const focus = G.mode === 'avatar' ? G.player?.pos : G.companion?.pos;
    if (focus && this.el.place) {
      // Inside the cabin the chip names the floor and room instead of the region.
      const where = G.interior?.locate?.(focus.x, focus.y ?? 0, focus.z);
      if (where?.space === 'home') {
        this.el.place.textContent = G.t('hud.room', { floor: where.floor || '', room: G.t(`room.${where.room || 'none'}`) });
      } else {
        const region = G.world?.regionAt?.(focus.x, focus.z);
        this.el.place.textContent = region?.name || G.t('hud.wilds');
      }
    }
    if (this.el.modeChip) this.el.modeChip.textContent = G.t(`mode.${G.mode}`);
    if (this.el.speedChip) this.el.speedChip.textContent = G.t('hud.speed', { n: Math.round(G.world3d?.playerSpeed || 0) });
    if (this.el.altChip && focus) {
      const alt = focus.y - (G.world?.heightAt?.(focus.x, focus.z) ?? 0);
      const flying = G.mode === 'avatar' && G.player?.flying;
      const state = flying ? ` · ${G.t(`hud.flight.${G.player.flightState || 'hover'}`)}` : '';
      this.el.altChip.textContent = G.t('hud.altitude', { n: Math.round(alt) }) + state;
    }
  },

  renderMap() {
    const G = this.G;
    const canvas = this.el.mapCanvas;
    if (!canvas || !this.el.map || this.el.map.hidden) return;
    const size = canvas.width;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const center = mapCenter(G);
    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = '#f6efe2';
    ctx.fillRect(0, 0, size, size);
    const k = size / MAP_SPAN;
    const rivers = G.world3d?.ref?.G?.world?.RIVERS || [];
    if (rivers.length) {
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(86, 150, 190, .9)';
      ctx.lineWidth = Math.max(2, size * 0.006);
      for (const river of rivers) {
        const pts = river.pts || [];
        if (pts.length < 2) continue;
        ctx.beginPath();
        for (let i = 0; i < pts.length; i++) {
          const at = project(pts[i][0], pts[i][1], center, size);
          if (i === 0) ctx.moveTo(at.x, at.y);
          else ctx.lineTo(at.x, at.y);
        }
        ctx.stroke();
      }
      ctx.restore();
    }
    for (const region of nearbyRegions(G, center)) {
      const at = project(region.x, region.z, center, size);
      const known = G.world?.discovered?.has?.(region.id) ?? true;
      ctx.beginPath();
      ctx.arc(at.x, at.y, region.r * k, 0, Math.PI * 2);
      ctx.fillStyle = REGION_FILL[region.kind] || REGION_FILL.grass;
      ctx.globalAlpha = known ? 1 : 0.4;
      ctx.fill();
      ctx.strokeStyle = 'rgba(60, 90, 110, .12)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.globalAlpha = 1;
      if (!known) continue;
      ctx.fillStyle = 'rgba(40, 70, 90, .55)';
      ctx.font = '10px system-ui, sans-serif';
      ctx.textAlign = 'center';
      const radius = region.r * k;
      const labelY = radius > 26 ? at.y + 3 : at.y - radius + 12;
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = 'rgba(255, 252, 246, .85)';
      ctx.strokeText(region.name, at.x, labelY);
      ctx.fillStyle = 'rgba(40, 70, 90, .7)';
      ctx.fillText(region.name, at.x, labelY);
    }
    for (const mark of nearbyMarks(G, center)) {
      const at = project(mark.x, mark.z, center, size);
      if (mark.kind === 'home') {
        ctx.fillStyle = '#2f7d4f';
        ctx.beginPath();
        ctx.moveTo(at.x, at.y - 6);
        ctx.lineTo(at.x + 6, at.y + 4);
        ctx.lineTo(at.x - 6, at.y + 4);
        ctx.closePath();
        ctx.fill();
      } else if (mark.kind === 'shop') {
        ctx.fillStyle = mark.on ? '#b4693f' : 'rgba(120, 100, 80, .45)';
        ctx.fillRect(at.x - 3, at.y - 3, 6, 6);
      } else {
        ctx.beginPath();
        ctx.arc(at.x, at.y, 4, 0, Math.PI * 2);
        ctx.strokeStyle = mark.on ? '#1f8f7a' : 'rgba(90, 100, 110, .5)';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }
    const cat = G.companion ? getActor(G, 'catgirl') : null;
    if (cat && inWindow(cat.x, cat.z, center)) {
      const at = project(cat.x, cat.z, center, size);
      ctx.beginPath();
      ctx.arc(at.x, at.y, 3.5, 0, Math.PI * 2);
      ctx.fillStyle = '#d76a9a';
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    if (G.mode === 'avatar' && G.player?.pos) {
      const arrow = arrowPoints(G.player.yaw || 0, size);
      ctx.beginPath();
      ctx.moveTo(arrow.tip.x, arrow.tip.y);
      ctx.lineTo(arrow.left.x, arrow.left.y);
      ctx.lineTo(size / 2, size / 2);
      ctx.lineTo(arrow.right.x, arrow.right.y);
      ctx.closePath();
      ctx.fillStyle = '#2472b8';
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(60, 90, 110, .18)';
    ctx.lineWidth = 1;
    ctx.strokeRect(0.5, 0.5, size - 1, size - 1);
  },
};
