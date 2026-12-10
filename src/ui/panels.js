// Panel commands, world map, settings and journal lifecycle.
import { renderSettings } from './settings.js';

function saveSettings(G) {
  G.saveNow?.();
}

export const panelMethods = {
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

  openWorldMap(opts = {}) {
    const G = this.G;
    if (!this.worldmap || G.titleOpen || G.settingsOpen || G.shopOpen || G.bagOpen || G.journalOpen || G.radialOpen) return false;
    G.input?.clear?.();
    this.el.map && (this.el.map.hidden = true);
    return this.worldmap.open(opts);
  },

  // Opened from a lit gate: the map doubles as the destination list.
  openTeleportMap(fromId) {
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
};
