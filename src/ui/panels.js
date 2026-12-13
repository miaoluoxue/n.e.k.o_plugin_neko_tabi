// Panel commands, world map, settings and journal lifecycle.
import { renderSettings } from './settings.js';

export function panelBlocked(G) {
  return !!(G.titleOpen || G.buildOpen || G.furniture?.build?.active || G.radialOpen || G.ui?.radial?.isOpen === true || G.photoOpen || G.photo?.active);
}

function saveSettings(G) {
  G.saveNow?.();
}

export const panelMethods = {
  runPanel(payload = {}) {
    const open = payload.open !== false;
    if (payload.panel === 'map') {
      const closing = !open || this.G.mapOpen;
      const result = open ? this.toggleMap() : this.closeWorldMap();
      return { ok: closing || !!result, open: !!result };
    }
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

  openWorldMap(opts = {}) {
    const G = this.G;
    if (!this.worldmap || panelBlocked(G)) return false;
    if (G.settingsOpen) this.closeSettings();
    if (G.shopOpen) this.closeShop();
    if (G.bagOpen) this.closeBag();
    if (G.journalOpen) this.closeJournal();
    G.input?.clear?.();
    this.el.map && (this.el.map.hidden = true);
    return this.worldmap.open(opts);
  },

  // Opened from a lit gate: the map doubles as the destination list.
  openTeleportMap(fromId) {
    if (panelBlocked(this.G)) return false;
    if (this.G.mapOpen) this.closeWorldMap();
    return this.openWorldMap({ travelFrom: fromId });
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
    if (panelBlocked(G)) return false;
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
    this.el.settingsClose?.focus?.();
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

  refreshShoppingNotes() {
    const G = this.G;
    const root = this.el.journal?.querySelector?.('#shopping-notes');
    if (!root) return;
    const item = G.city?.savingsGoal?.(G);
    const wallet = G.economy;
    const lines = [G.t(item && wallet.parcel !== item.id ? 'life.goal' : 'life.balance', {
      name: item?.name, amount: wallet.allowance, price: item?.price,
    })];
    for (const key of ['weekly', 'shareSales']) {
      const control = this.el.journal.querySelector(`#${key}`);
      if (control) control.checked = wallet[key];
    }
    if (wallet.weekly) lines.push(G.t('income.due', { day: wallet.nextPayDay }));
    for (const r of [...wallet.history].reverse()) {
      const name = ['wage', 'tip'].includes(r.kind) ? G.t(`dessert.${r.id}`) : G.city.item(r.id)?.name || (r.kind === 'wish' ? G.catgirl.wishName(G, r.id) : null);
      if (name || r.kind === 'refund' || r.kind === 'weekly') lines.push(G.t(`life.${r.kind}`, { ...r, name }));
    }
    root.replaceChildren(...lines.map(text => {
      const p = document.createElement('p');
      p.textContent = text;
      return p;
    }));
  },

  openJournal() {
    const G = this.G;
    if (panelBlocked(G)) return false;
    if (G.mapOpen) this.closeWorldMap();
    if (!this.el.journal) return false;
    if (G.shopOpen) this.closeShop();
    if (G.bagOpen) this.closeBag();
    if (G.settingsOpen) this.closeSettings();
    this.refreshShoppingNotes();
    G.journalOpen = true;
    G.input?.clear?.();
    this.el.journal.hidden = false;
    this.el.journalClose?.focus?.();
    G.events.emit('journal:opened');
    return true;
  },

  closeJournal() {
    this.G.journalOpen = false;
    this.G.input?.clear?.();
    if (this.el.journal) this.el.journal.hidden = true;
    this.G.events.emit('journal:closed');
  },
};
