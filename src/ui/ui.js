// UI initialization, event binding and method coordination.
import { createRadialMenu } from './radial.js';
import { createSpellbar } from './spellbar.js';
import { createWorldMap } from './worldmap.js';
import { commerceMethods } from './commerce.js';
import { panelMethods } from './panels.js';
import { hudMethods } from './hud.js';
import { minimapMethods } from './minimap-renderer.js';
import { createPickupToast } from './pickup-toast.js';
import { renderSettings } from './settings.js';

export { bagRows } from './commerce.js';

export const uiSystem = Object.assign({
  name: 'ui',
  acc: 0,
  _relStage: undefined,

  init(G) {
    this.G = G;
    G.ui = this;
    this.el = {
      clock: document.getElementById('clock'),
      hud: document.getElementById('hud'),
      weather: document.getElementById('weather'),
      weatherIcon: document.getElementById('weather-icon'),
      modeLabel: document.getElementById('mode-label'),
      wishProgress: document.getElementById('wish-progress'),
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
    this.needViews = ['hunger', 'energy', 'mood'].map((key) => ({ key, fill: document.getElementById(`need-${key}`), value: document.getElementById(`need-${key}-value`) }));
    for (const el of document.querySelectorAll('[data-i18n]')) {
      el.textContent = G.t(el.dataset.i18n);
    }
    document.title = G.t('title');
    this.radial = createRadialMenu(G);
    this.spellbar = createSpellbar(G);
    this.worldmap = createWorldMap(G);
    this.pickupToast?.dispose?.();
    this.pickupToast = createPickupToast(G);
    this.bind(G);
    this.refreshLocale = () => {
      if (G.settingsOpen) renderSettings(G, this.el.settingsBody, () => G.saveNow?.());
      this.renderBag();
      if (G.shopOpen) this.renderShop();
      this.spellbar?.refreshLocale?.();
      this.pickupToast?.refreshLocale?.();
      this.worldmap?.refreshLocale?.();
      this.radial?.refreshLocale?.();
    };
    G.commands?.register('ui.panel', (payload = {}) => this.runPanel(payload), { owner: 'ui' });
    G.events.on('log', ({ text }) => this.addLog(text));
  },

  bind(G) {
    for (const button of document.querySelectorAll('[data-ui-panel]')) {
      button.addEventListener('click', () => this.runPanel({ panel: button.dataset.uiPanel }));
    }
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
    for (const key of ['weekly', 'shareSales']) {
      document.getElementById(key)?.addEventListener('change', e => {
        G.economy.setIncomeOption(G, key, e.target.checked);
        this.refreshShoppingNotes();
      });
    }
    this.el.journalClose?.addEventListener('click', () => this.closeJournal());
    this.el.settingsClose?.addEventListener('click', () => this.closeSettings());
    const wake = () => {
      this.idle = 0;
      document.getElementById('hud')?.classList.remove('rest');
    };
    window.addEventListener('pointermove', wake, { passive: true });
    window.addEventListener('keydown', wake);
    window.addEventListener('keydown', (e) => {
      if (G.photoOpen || G.photo?.active) return;
      if (e.code === 'Tab' && (G.bagOpen || G.shopOpen || G.settingsOpen || G.journalOpen)) {
        const dialog = document.querySelector('#bag:not([hidden]) [role="dialog"], #shop:not([hidden]) [role="dialog"], #settings:not([hidden]) [role="dialog"], #journal:not([hidden]) [role="dialog"]');
        const controls = dialog ? [...dialog.querySelectorAll('button:not(:disabled),select,input,[tabindex="0"]')].filter((node) => !node.disabled && node.tabIndex >= 0 && !node.closest('[hidden], [inert], [aria-hidden="true"]') && node.getClientRects().length) : [];
        if (controls.length) {
          const index = controls.indexOf(document.activeElement);
          const next = index < 0 ? (e.shiftKey ? controls.length - 1 : 0) : (index + (e.shiftKey ? -1 : 1) + controls.length) % controls.length;
          e.preventDefault(); controls[next].focus();
        }
        return;
      }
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
}, commerceMethods, panelMethods, hudMethods, minimapMethods);
