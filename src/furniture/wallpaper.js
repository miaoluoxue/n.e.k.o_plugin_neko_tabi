// Wallpaper: indoor wall faces split by room, the wallpaper catalog, and apply/peel through homestead.mutate.
const INSET = 0.012;
const PROBE = 0.05;
const MIN_SPAN = 0.05;
const EDGE = 0.3;

const indoorRooms = (data, floor) => (data?.rooms || []).filter((r) => r.floor === floor && !r.outdoor);
const floorTop = (data, floor) => (data?.floors || []).find((f) => f.id === floor)?.y ?? 0;

// Wall boxes from interior.json when the cabin model is missing: no window holes, full storey height.
export function wallsFromData(data) {
  const fp = data?.footprint || [-5, -6, 5, 2];
  const out = [];
  for (const w of data?.walls || []) {
    if (w.kind !== 'wall') continue;
    const fl = (data.floors || []).find((f) => f.id === w.floor);
    if (!fl) continue;
    const [x0, z0, x1, z1] = w.rect;
    let side = 'inner';
    if (x1 - x0 > z1 - z0) {
      if (z0 <= fp[1] + EDGE) side = 'back';
      else if (z1 >= fp[3] - EDGE) side = 'front';
    } else if (x0 <= fp[0] + EDGE) side = 'left';
    else if (x1 >= fp[2] - EDGE) side = 'right';
    out.push({ floor: w.floor, side, x0, x1, y0: fl.y, y1: fl.y + fl.height, z0, z1 });
  }
  return out;
}

// The room-facing sides of one wall box: outer walls only their inner side, partitions both sides.
function sidesOf(w) {
  const alongX = w.x1 - w.x0 >= w.z1 - w.z0;
  if (w.side === 'back') return [{ axis: 'z', at: w.z1, n: 1 }];
  if (w.side === 'front') return [{ axis: 'z', at: w.z0, n: -1 }];
  if (w.side === 'left') return [{ axis: 'x', at: w.x1, n: 1 }];
  if (w.side === 'right') return [{ axis: 'x', at: w.x0, n: -1 }];
  return alongX
    ? [{ axis: 'z', at: w.z0, n: -1 }, { axis: 'z', at: w.z1, n: 1 }]
    : [{ axis: 'x', at: w.x0, n: -1 }, { axis: 'x', at: w.x1, n: 1 }];
}

// Flat wall faces ready to paper: { floor, side, room, axis, at, n, t0, t1, y0, y1, floorY }, cabin-local metres.
// axis 'z' means the face lies in the plane z = at (t runs along x); n is the normal sign towards the room.
export function wallFaces(walls, data) {
  const out = [];
  for (const w of walls || []) {
    const top = floorTop(data, w.floor);
    const y0 = Math.max(w.y0, top);
    const y1 = w.y1;
    if (y1 - y0 < MIN_SPAN) continue;
    for (const s of sidesOf(w)) {
      const probe = s.at + s.n * PROBE;
      const [t0, t1] = s.axis === 'z' ? [w.x0, w.x1] : [w.z0, w.z1];
      for (const room of indoorRooms(data, w.floor)) {
        const [rx0, rz0, rx1, rz1] = room.rect;
        const [n0, n1, a0, a1] = s.axis === 'z' ? [rz0, rz1, rx0, rx1] : [rx0, rx1, rz0, rz1];
        if (probe < n0 || probe > n1) continue;
        const lo = Math.max(t0, a0);
        const hi = Math.min(t1, a1);
        if (hi - lo < MIN_SPAN) continue;
        out.push({ floor: w.floor, side: w.side, room: room.id, axis: s.axis, at: s.at + s.n * INSET, n: s.n, t0: lo, t1: hi, y0, y1, floorY: top });
      }
    }
  }
  return out;
}

export const wallpaperMethods = {
  wallpapers: [],
  _wpById: new Map(),

  setWallpapers(list) {
    this.wallpapers = Array.isArray(list) ? list.filter((w) => w && typeof w.id === 'string' && w.base) : [];
    this._wpById = new Map(this.wallpapers.map((w) => [w.id, w]));
  },

  wallpaper(id) {
    return this._wpById.get(id) || null;
  },

  isWallpaper(id) {
    return this._wpById.has(id);
  },

  wallpaperOf(G, room) {
    return G?.homestead?.property?.wallpaper?.[room] || null;
  },

  // Indoor room id for a cabin-local point, or null on the balcony / in the stairwell gap.
  paperRoom(G, floorId, x, z) {
    const r = G?.homestead?.roomAt?.(floorId, x, z);
    return r?.id && !r.outdoor ? r.id : null;
  },

  // Uses one roll from stock; the roll it covers goes back to stock.
  applyWallpaper(G, room, id) {
    const h = G?.homestead;
    if (!h || h.packed || !this.isWallpaper(id)) return { ok: false, reason: 'missing' };
    if (!(h.data?.rooms || []).some((r) => r.id === room && !r.outdoor)) return { ok: false, reason: 'outside' };
    const old = this.wallpaperOf(G, room);
    if (old === id) return { ok: false, reason: 'same' };
    if (h.stockCount(id) < 1) return { ok: false, reason: 'stock' };
    h.mutate(G, (p) => {
      if ((p.stock[id] || 0) < 1) return false;
      p.stock[id] -= 1;
      if (old) p.stock[old] = (p.stock[old] || 0) + 1;
      p.wallpaper[room] = id;
      return true;
    }, 'wallpaper:apply');
    G.events?.emit?.('wallpaper:changed', { room, id, old });
    return { ok: true, room, id, old };
  },

  peelWallpaper(G, room) {
    const h = G?.homestead;
    const old = this.wallpaperOf(G, room);
    if (!h || h.packed || !old) return { ok: false, reason: 'none' };
    h.mutate(G, (p) => {
      delete p.wallpaper[room];
      p.stock[old] = (p.stock[old] || 0) + 1;
    }, 'wallpaper:peel');
    G.events?.emit?.('wallpaper:changed', { room, id: null, old });
    return { ok: true, room, id: old };
  },

  // Next wallpaper the owner still has a roll of, for C while holding one.
  nextWallpaper(G, current) {
    const owned = this.wallpapers.filter((w) => w.id === current || G?.homestead?.stockCount?.(w.id) > 0);
    if (owned.length < 2) return current;
    const i = owned.findIndex((w) => w.id === current);
    return owned[(i + 1) % owned.length].id;
  },

  wallpaperCozy(G) {
    let total = 0;
    for (const id of Object.values(G?.homestead?.property?.wallpaper || {})) total += Number(this.wallpaper(id)?.cozy) || 0;
    return total;
  },
};
