// Property shape for the cabin: normalising saves, room lookup and the starter furniture set.
import { buildSpace, checkPlacement } from '../furniture/layout.js';
import { cleanFarm, cleanPlanters } from '../farm/grow.js';

export const PROPERTY_DEFAULT = {
  id: 'cabin',
  kind: 'cabin',
  packed: true,
  site: { x: 0, z: 0, yaw: 0 },
  shellId: 'starter',
  floors: [],
  furniture: null,
  stock: null,
  wallpaper: {},
  functional: [],
  farm: [],
  planters: [],
  updatedAt: 0,
  layoutVersion: 0,
};

const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
const inRect = (r, x, z) => x >= r[0] && x <= r[2] && z >= r[1] && z <= r[3];

export function roomOf(data, floorId, x, z) {
  for (const room of data?.rooms || []) {
    if (room.floor === floorId && inRect(room.rect, x, z)) return { id: room.id, outdoor: !!room.outdoor };
  }
  return { id: null, outdoor: false };
}

function cleanItem(raw) {
  if (!raw || typeof raw.id !== 'string' || typeof raw.floorId !== 'string') return null;
  if (!Number.isFinite(Number(raw.x)) || !Number.isFinite(Number(raw.z))) return null;
  return {
    uid: typeof raw.uid === 'string' && raw.uid ? raw.uid : null,
    id: raw.id,
    floorId: raw.floorId,
    roomId: typeof raw.roomId === 'string' ? raw.roomId : null,
    x: num(raw.x),
    z: num(raw.z),
    yaw: num(raw.yaw),
    outdoor: !!raw.outdoor,
    variant: typeof raw.variant === 'string' && raw.variant ? raw.variant : 'default',
  };
}

function cleanStock(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const out = {};
  for (const [id, n] of Object.entries(raw)) {
    const k = Math.floor(num(n));
    if (k > 0) out[id] = k;
  }
  return out;
}

// Room id -> wallpaper id; anything that is not a pair of non-empty strings is dropped.
function cleanWallpaper(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [room, id] of Object.entries(raw)) if (room && typeof id === 'string' && id) out[room] = id;
  return out;
}

// Accepts a v3 homestead ({ packed, site, shellId }) or a v4 Property; never throws.
export function normalizeProperty(raw, data) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const site = src.site && typeof src.site === 'object' ? src.site : {};
  const furniture = Array.isArray(src.furniture) ? src.furniture.map(cleanItem).filter(Boolean) : null;
  return {
    ...PROPERTY_DEFAULT,
    packed: src.packed !== false,
    site: { x: num(site.x, PROPERTY_DEFAULT.site.x), z: num(site.z, PROPERTY_DEFAULT.site.z), yaw: num(site.yaw) },
    shellId: typeof src.shellId === 'string' && src.shellId ? src.shellId : 'starter',
    floors: (data?.floors || []).map((f) => ({ id: f.id, y: f.y })),
    furniture,
    stock: cleanStock(src.stock),
    wallpaper: cleanWallpaper(src.wallpaper),
    functional: Array.isArray(src.functional) ? src.functional.slice() : [],
    farm: cleanFarm(src.farm),
    planters: cleanPlanters(src.planters),
    updatedAt: Math.max(0, Math.floor(num(src.updatedAt))),
    layoutVersion: Math.max(0, Math.floor(num(src.layoutVersion))),
  };
}

// Fills missing uids, room ids and outdoor flags; seeds the starter set when furniture was never written.
export function completeProperty(p, data) {
  let n = 0;
  for (const f of p.furniture || []) n = Math.max(n, Number(String(f.uid || '').replace(/\D/g, '')) || 0);
  const nextUid = () => `f${++n}`;
  if (p.furniture === null) {
    p.furniture = (data?.starterLayout || []).map((s) => ({ uid: null, id: s.id, floorId: s.floorId, roomId: null, x: s.x, z: s.z, yaw: s.yaw || 0, outdoor: false, variant: 'default' }));
    if (p.stock === null) p.stock = { ...(data?.starterStock || {}) };
    p.layoutVersion = data?.layoutVersion || data?.version || 1;
  }
  if (!p.layoutVersion) p.layoutVersion = 1;
  p.stock = cleanStock(p.stock) || {};
  p.wallpaper = cleanWallpaper(p.wallpaper);
  // Wallpaper only sticks to indoor rooms the cabin data knows about.
  if (data?.rooms) {
    for (const room of Object.keys(p.wallpaper)) {
      if (!data.rooms.some((r) => r.id === room && !r.outdoor)) delete p.wallpaper[room];
    }
  }
  for (const f of p.furniture) {
    if (!f.uid) f.uid = nextUid();
    const room = roomOf(data, f.floorId, f.x, f.z);
    f.roomId = room.id;
    f.outdoor = room.outdoor;
  }
  return p;
}

export function cloneProperty(p) {
  return JSON.parse(JSON.stringify(p));
}

// Explicit, atomic upgrade: reposition owned instances, never erase identity or mint missing pieces.
export function migratePropertyLayout(raw, data, specOf) {
  if (typeof specOf !== 'function') return { ok: false, reason: 'catalog' };
  const p = completeProperty(normalizeProperty(raw, data), data);
  const remaining = [...p.furniture], next = [];
  let n = 0;
  for (const f of p.furniture) n = Math.max(n, Number(String(f.uid).replace(/\D/g, '')) || 0);
  for (const s of data?.starterLayout || []) {
    const i = remaining.findIndex((f) => f.id === s.id);
    const old = i >= 0 ? remaining.splice(i, 1)[0] : null;
    if (!old && !(p.stock[s.id] > 0)) continue;
    if (!old) p.stock[s.id]--;
    next.push({ ...(old || { uid: `f${++n}`, id: s.id, variant: 'default' }), floorId: s.floorId, x: s.x, z: s.z, yaw: s.yaw || 0 });
  }
  next.push(...remaining);
  const space = buildSpace(data);
  for (const f of next) {
    const result = checkPlacement(space, f, specOf(f.id), next, specOf);
    if (!result.ok) return { ok: false, reason: result.reason, uid: f.uid };
  }
  p.furniture = next;
  p.layoutVersion = data?.layoutVersion || data?.version || 1;
  p.updatedAt++;
  return { ok: true, property: completeProperty(p, data) };
}

// Keep legacy rooms, partitions and starter positions until an explicit successful upgrade.
export function propertyLayout(data, p) {
  if (!data?.legacy || p.layoutVersion >= (data.layoutVersion || 2)) return data;
  return { ...data, ...data.legacy, legacy: data.legacy, current: data };
}
