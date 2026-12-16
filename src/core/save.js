// Versioned save data and localStorage persistence.
import { SETTINGS_DEFAULTS } from './settings.js';
import { normalizeProperty } from '../homestead/property.js';
import { cleanPicked } from '../gather/spots.js';

import { expanded } from '../world/realms.js';
const SAVE_KEY = expanded ? 'nekotabi.realms.v1' : 'nekotabi.save.v3';
const PREVIOUS = `${SAVE_KEY}.previous`;
const LEGACY_KEYS = expanded ? [PREVIOUS] : [PREVIOUS, 'nekotabi.save.v2'];
const BACKUP_PREFIX = expanded ? 'nekotabi.realms.corrupt.' : 'nekotabi.save.corrupt.';
const VERSION = 4;
const providers = new Map();
let corruptOnLoad = false;

function section(base, raw) {
  const value = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  return { ...base, ...value };
}

export function registerSaveProvider(name, provider) {
  if (!name || !provider) return () => {};
  providers.set(name, provider);
  return () => {
    if (providers.get(name) === provider) providers.delete(name);
  };
}

export function resetSaveProviders() {
  providers.clear();
}

export function saveProviderNames() {
  return [...providers.keys()];
}

export function defaultSave() {
  return {
    version: VERSION,
    mode: 'observation',
    lastSeen: Date.now(),
    time: { day: 1, secondsOfDay: 8 * 3600, weather: 'sunny', weatherUntil: 0 },
    owner: { x: 300, z: 314, yaw: 0, flying: false },
    catgirl: null,
    companion: { form: 'normal', command: 'follow', x: null, y: null, z: null },
    teleport: { unlocked: ['home_gate'] },
    homestead: {
      id: 'cabin', kind: 'cabin', packed: false, site: { x: 300, z: 292, yaw: 0 }, shellId: 'starter',
      floors: [], furniture: null, stock: null, wallpaper: {}, functional: [], farm: [], planters: [], updatedAt: 0, layoutVersion: 0,
    },
    economy: { coins: 30, inventory: {}, cookedAt: null, allowance: 0, weekly: false, nextPayDay: null, shareSales: false, incomeSeq: 0, shoppingDay: null, cafeDay: null, parcel: null, history: [] },
    city: { sold: {}, day: 0 },
    world: { discovered: [], flags: {} },
    gather: { picked: {} },
    combat: { selected: 'fire', mana: 100 },
    world3d: { wreck: [] },
    settings: { ...SETTINGS_DEFAULTS },
  };
}

export function migrate(raw) {
  const base = defaultSave();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base;
  const out = { ...base, ...raw };
  out.version = VERSION;
  out.time = section(base.time, raw.time);
  out.owner = section(base.owner, raw.owner);
  out.companion = section(base.companion, raw.companion);
  if (out.companion.command !== 'stay') out.companion.command = 'follow';
  for (const k of ['x', 'y', 'z']) if (!Number.isFinite(out.companion[k])) out.companion[k] = null;
  out.teleport = section(base.teleport, raw.teleport);
  out.teleport.unlocked = Array.isArray(raw.teleport?.unlocked)
    ? raw.teleport.unlocked.filter((id) => typeof id === 'string')
    : [...base.teleport.unlocked];
  // v3 { packed, site, shellId } and v4 Property both normalise to a v4 Property; furniture stays null until seeded.
  out.homestead = normalizeProperty({
    ...base.homestead,
    ...section({}, raw.homestead),
    site: section(base.homestead.site, raw.homestead?.site),
  }, null);
  out.economy = section(base.economy, raw.economy);
  out.economy.inventory = section({}, raw.economy?.inventory);
  const e = out.economy;
  e.history = Array.isArray(e.history) ? e.history.slice(-12).filter(r => r && Number.isSafeInteger(r.day) && r.day > 0
    && typeof r.id === 'string' && ['paid', 'soldOut', 'stock', 'bag', 'wage', 'tip', 'refund', 'wish', 'weekly', 'sale'].includes(r.kind) && Number.isSafeInteger(r.price) && r.price >= 0) : [];
  if (!Number.isSafeInteger(e.allowance) || e.allowance < 0) e.allowance = 0;
  e.weekly = e.weekly === true;
  e.shareSales = e.shareSales === true;
  if (!e.weekly || !Number.isSafeInteger(e.nextPayDay) || e.nextPayDay < 1) e.nextPayDay = null;
  if (!Number.isSafeInteger(e.incomeSeq) || e.incomeSeq < 0) e.incomeSeq = 0;
  if (!Number.isSafeInteger(e.cafeDay) || e.cafeDay < 1) e.cafeDay = null;
  if (!Number.isSafeInteger(e.shoppingDay) || e.shoppingDay < 1) e.shoppingDay = null;
  if (!e.shoppingDay || typeof e.parcel !== 'string') e.parcel = null;
  const coins = Number(out.economy.coins);
  out.economy.coins = Number.isFinite(coins) ? coins : base.economy.coins;
  out.city = section(base.city, raw.city);
  out.city.sold = section({}, raw.city?.sold);
  out.city.day = Number(out.city.day) || 0;
  out.world = section(base.world, raw.world);
  out.world.discovered = Array.isArray(raw.world?.discovered)
    ? raw.world.discovered.filter((id) => typeof id === 'string')
    : [];
  out.world.flags = section(base.world.flags, raw.world?.flags);
  out.gather = { picked: cleanPicked(raw.gather?.picked) };
  out.combat = section(base.combat, raw.combat);
  out.combat.selected = typeof raw.combat?.selected === 'string' ? raw.combat.selected : base.combat.selected;
  const mana = Number(out.combat.mana);
  out.combat.mana = Number.isFinite(mana) ? Math.max(0, mana) : base.combat.mana;
  out.world3d = section(base.world3d, raw.world3d);
  out.world3d.wreck = Array.isArray(raw.world3d?.wreck)
    ? raw.world3d.wreck.filter((value) => typeof value === 'number' && Number.isFinite(value))
    : [];
  out.settings = section(base.settings, raw.settings);
  out.catgirl = raw.catgirl && typeof raw.catgirl === 'object' ? { ...raw.catgirl } : null;
  for (const [name, provider] of providers) {
    if (typeof provider.migrate !== 'function') continue;
    try {
      const value = provider.migrate(out[name], out);
      if (value !== undefined) out[name] = value;
    } catch { /* a provider must not block the save */ }
  }
  return out;
}

function readLegacy() {
  for (const key of LEGACY_KEYS) {
    try {
      const raw = localStorage.getItem(key);
      if (raw) return raw;
    } catch { /* ignore */ }
  }
  return null;
}

export function loadSave() {
  let raw = null;
  try { raw = localStorage.getItem(SAVE_KEY); } catch { return defaultSave(); }
  if (!raw) raw = readLegacy();
  if (!raw) {
    corruptOnLoad = false;
    return defaultSave();
  }
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('invalid save');
    corruptOnLoad = false;
    return migrate(parsed);
  } catch {
    backupCorrupt(raw);
    corruptOnLoad = true;
    for (const key of LEGACY_KEYS) {
      let legacy;
      try { legacy = localStorage.getItem(key); } catch { continue; }
      if (!legacy || legacy === raw) continue;
      try {
        const parsed = JSON.parse(legacy);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return migrate(parsed);
      } catch { /* both copies are broken */ }
    }
    return defaultSave();
  }
}

export function consumeCorruptNotice() {
  const value = corruptOnLoad;
  corruptOnLoad = false;
  return value;
}

function backupCorrupt(raw) {
  try {
    localStorage.setItem(`${BACKUP_PREFIX}${Date.now()}`, raw);
  } catch { /* storage may be full or blocked */ }
}

export function hasCorruptSave() {
  try {
    for (let i = 0; i < localStorage.length; i += 1) {
      if (String(localStorage.key(i) || '').startsWith(BACKUP_PREFIX)) return true;
    }
  } catch { /* ignore */ }
  return false;
}

export function hasSave() {
  try {
    if (localStorage.getItem(SAVE_KEY)) return true;
    return LEGACY_KEYS.some((key) => !!localStorage.getItem(key));
  } catch { return false; }
}

export function writeSave(state) {
  try {
    const next = JSON.stringify(state);
    let previous;
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      const saved = raw && JSON.parse(raw);
      if (saved?.time && saved?.economy && !Array.isArray(saved)) previous = raw;
    } catch { /* Keep the last readable backup. */ }
    localStorage.setItem(SAVE_KEY, next);
    if (previous && previous !== next) {
      try { localStorage.setItem(PREVIOUS, previous); } catch { /* Main save has priority. */ }
    }
    return true;
  } catch {
    return false;
  }
}

export function clearSave() {
  try {
    localStorage.removeItem(SAVE_KEY);
    for (const key of LEGACY_KEYS) localStorage.removeItem(key);
  } catch { /* ignore */ }
}

export function captureState(G) {
  const out = {
    ...G.state,
    version: VERSION,
    mode: G.mode,
    lastSeen: Number(G.time?.lastReal) || Date.now(),
  };
  for (const [name, provider] of providers) {
    try {
      const value = provider.snapshot?.(G);
      if (value !== undefined) out[name] = value;
    } catch (err) {
      G.reportError?.(`save:${name}`, err);
    }
  }
  const fallback = {
    time: G.time?.snapshot?.() || G.state?.time,
    owner: G.player?.snapshot?.() || G.state?.owner,
    catgirl: G.catgirl?.snapshot?.() || G.state?.catgirl,
    companion: G.companion?.snapshot?.() || G.state?.companion,
    teleport: G.teleport?.snapshot?.() || G.state?.teleport,
    homestead: G.homestead?.snapshot?.() || G.state?.homestead,
    economy: G.economy?.snapshot?.() || G.state?.economy,
    city: G.city?.snapshot?.() || G.state?.city,
    world: G.world?.snapshot?.() || G.state?.world,
  };
  for (const [name, value] of Object.entries(fallback)) {
    if (!providers.has(name) && value !== undefined) out[name] = value;
  }
  return out;
}
