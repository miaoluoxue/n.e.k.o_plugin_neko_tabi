// Validate local game files and keep manual snapshots separate from autosaves.
import { captureState, defaultSave, migrate, writeSave } from './save.js';

export const MAX_BYTES = 2 * 1024 * 1024;
const VERSION = defaultSave().version;
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const count = value => Number.isSafeInteger(value) && value >= 0;
import { expanded } from '../world/realms.js';
const key = slot => expanded ? `nekotabi.realms.transfer.${slot}` : `nekotabi.save.transfer.${slot}`;

export class TransferError extends Error {}

function checkTree(value, depth = 0) {
  if (depth > 48 || (typeof value === 'number' && !Number.isFinite(value))) throw new TransferError('invalid');
  if (!value || typeof value !== 'object') return;
  for (const name of Object.keys(value)) {
    if (['__proto__', 'prototype', 'constructor'].includes(name)) throw new TransferError('invalid');
    checkTree(value[name], depth + 1);
  }
}

export function parseGame(text) {
  if (new Blob([text]).size > MAX_BYTES) throw new TransferError('large');
  let raw;
  try { raw = JSON.parse(text); } catch { throw new TransferError('json'); }
  if (!record(raw) || !Number.isInteger(raw.version)) throw new TransferError('invalid');
  if (raw.version < 2 || raw.version > VERSION) throw new TransferError('version');
  checkTree(raw);
  const { time, economy, owner } = raw;
  if (!record(time) || !count(time.day) || !time.day || !Number.isFinite(time.secondsOfDay)
    || time.secondsOfDay < 0 || time.secondsOfDay >= 86400 || !record(economy) || !count(economy.coins)
    || ('inventory' in economy && (!record(economy.inventory) || !Object.values(economy.inventory).every(count)))
    || ('lastSeen' in raw && !count(raw.lastSeen)) || ('mode' in raw && !['avatar', 'observation'].includes(raw.mode))
    || (owner && !['x', 'z', 'yaw'].every(k => !(k in Object(owner)) || Number.isFinite(owner[k])))
    || (raw.catgirl != null && !record(raw.catgirl))) throw new TransferError('invalid');
  for (const [name, base] of Object.entries(defaultSave())) {
    if (record(base) && name in raw && !record(raw[name])) throw new TransferError('invalid');
  }
  try { return migrate(raw); } catch { throw new TransferError('invalid'); }
}

export function currentGame(G) {
  const text = JSON.stringify(captureState(G));
  parseGame(text);
  return text;
}

export function readSlot(slot) {
  return localStorage.getItem(key(slot));
}

export function storeSlot(slot, text) {
  if (text === null) localStorage.removeItem(key(slot));
  else localStorage.setItem(key(slot), text);
}

export function replaceGame(G, text, approve) {
  const next = parseGame(text);
  if (G.resetting || !approve(next)) return false;
  const prior = readSlot('backup');
  storeSlot('backup', currentGame(G));
  if (!writeSave(next)) {
    storeSlot('backup', prior);
    throw new TransferError('storage');
  }
  // The boot loop also saves on visibilitychange and beforeunload.
  G.resetting = true;
  return true;
}
