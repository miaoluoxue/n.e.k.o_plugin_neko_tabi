// Versioned save data and localStorage persistence.
import { SETTINGS_DEFAULTS } from './settings.js';

const SAVE_KEY = 'nekotabi.save.v2';
const BACKUP_PREFIX = 'nekotabi.save.corrupt.';
const VERSION = 2;
let corruptOnLoad = false;

function section(base, raw) {
  const value = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  return { ...base, ...value };
}

export function defaultSave() {
  return {
    version: VERSION,
    mode: 'observation',
    lastSeen: Date.now(),
    time: { day: 1, secondsOfDay: 8 * 3600, weather: 'sunny', weatherUntil: 0 },
    owner: { x: 300, z: 314, yaw: 0, flying: false },
    catgirl: null,
    teleport: { unlocked: ['home_gate'] },
    homestead: { packed: false, site: { x: 300, z: 292, yaw: 0 }, shellId: 'starter' },
    economy: { coins: 30, inventory: {} },
    city: { sold: {}, day: 0 },
    world: { discovered: [], flags: {} },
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
  out.teleport = section(base.teleport, raw.teleport);
  out.teleport.unlocked = Array.isArray(raw.teleport?.unlocked)
    ? raw.teleport.unlocked.filter((id) => typeof id === 'string')
    : [...base.teleport.unlocked];
  out.homestead = section(base.homestead, raw.homestead);
  out.homestead.site = section(base.homestead.site, raw.homestead?.site);
  out.economy = section(base.economy, raw.economy);
  out.economy.inventory = section({}, raw.economy?.inventory);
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
  out.settings = section(base.settings, raw.settings);
  out.catgirl = raw.catgirl && typeof raw.catgirl === 'object' ? { ...raw.catgirl } : null;
  return out;
}

export function loadSave() {
  let raw = null;
  try {
    raw = localStorage.getItem(SAVE_KEY);
  } catch {
    return defaultSave();
  }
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
  try { return !!localStorage.getItem(SAVE_KEY); } catch { return false; }
}

export function writeSave(state) {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function clearSave() {
  try { localStorage.removeItem(SAVE_KEY); } catch { /* ignore */ }
}

export function captureState(G) {
  return {
    ...G.state,
    version: VERSION,
    mode: G.mode,
    lastSeen: Number(G.time?.lastReal) || Date.now(),
    time: G.time?.snapshot?.() || G.state?.time,
    owner: G.player?.snapshot?.() || G.state?.owner,
    catgirl: G.catgirl?.snapshot?.() || G.state?.catgirl,
    teleport: G.teleport?.snapshot?.() || G.state?.teleport,
    homestead: G.homestead?.snapshot?.() || G.state?.homestead,
    economy: G.economy?.snapshot?.() || G.state?.economy,
    city: G.city?.snapshot?.() || G.state?.city,
    world: G.world?.snapshot?.() || G.state?.world,
  };
}
