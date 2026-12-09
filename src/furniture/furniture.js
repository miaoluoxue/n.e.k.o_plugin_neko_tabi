// Furniture: placement specs, place/move/pickup through homestead.mutate, collision, placement mode and use.
import { getActor } from '../core/actors.js';
import { useMethods } from './use.js';
import { wallpaperMethods } from './wallpaper.js';
import {
  buildSpace, checkPlacement, snapToWall, snapGrid, snapYaw, footprintBox, collisionItems, QUARTER,
} from './layout.js';

const REASON_KEY = {
  outside: 'build.reason.outside',
  wall: 'build.reason.wall',
  stairs: 'build.reason.stairs',
  door: 'build.reason.door',
  overlap: 'build.reason.overlap',
  stock: 'build.reason.stock',
};

export const furnitureSystem = {
  name: 'furniture',
  catalog: [],
  _byId: new Map(),
  _space: null,
  _uidList: null,
  _uidMap: null,
  _spaceData: null,
  _col: { packed: null, rev: -1, x: NaN, z: NaN, base: NaN, n: -1 },
  // Placement mode state; nothing here is saved.
  build: {
    active: false,
    held: null,          // { id, uid|null, yaw }
    hover: null,         // uid under the cursor when nothing is held
    hoverRoom: null,     // indoor room under the cursor (wallpaper peel / preview)
    floor: null,         // floor being furnished (Tab switches); null = the owner's floor
    preview: { floorId: null, x: 0, z: 0, yaw: 0, ok: false, reason: null, valid: false, room: null },
  },
  prompt: '',
  _cand: { uid: null, id: '', floorId: '1F', x: 0, z: 0, yaw: 0 },
  _snap: { uid: null, id: '', floorId: '1F', x: 0, z: 0, yaw: 0 },
  _local: { x: 0, z: 0 },

  async init(G) {
    this.G = G;
    G.furniture = this;
    try {
      const [res, vres, wres, rres] = await Promise.all([
        fetch('data/home/furniture.json'), fetch('data/home/variants.json'), fetch('data/home/wallpapers.json'), fetch('data/home/recipes.json'),
      ]);
      this.recipes = rres.ok ? await rres.json() : [];
      if (res.ok) this.setCatalog(await res.json());
      if (vres.ok) this.setVariants((await vres.json())?.variants);
      if (wres.ok) this.setWallpapers((await wres.json())?.wallpapers);
    } catch (err) {
      G.reportError?.('furniture:catalog', err);
    }
    G.commands?.register('furniture.place', (p = {}) => this.place(G, p.id, p), { owner: 'furniture' });
    G.commands?.register('furniture.move', (p = {}) => this.move(G, p.uid, p), { owner: 'furniture' });
    G.commands?.register('furniture.pickup', (p = {}) => this.pickup(G, p.uid), { owner: 'furniture' });
    G.commands?.register('furniture.undo', () => this.undo(G), { owner: 'furniture' });
    G.commands?.register('furniture.reset', () => this.resetLayout(G), { owner: 'furniture' });
    G.commands?.register('wallpaper.apply', (p = {}) => this.applyWallpaper(G, p.room, p.id), { owner: 'furniture' });
    G.commands?.register('wallpaper.peel', (p = {}) => this.peelWallpaper(G, p.room), { owner: 'furniture' });
    G.commands?.register('furniture.build', (p = {}) => (p.open === false
      ? { ok: this.closeBuild(G) }
      : this.openBuild(G, p.id || null)), { owner: 'furniture' });
  },

  setCatalog(list) {
    this.catalog = Array.isArray(list) ? list : [];
    this._byId = new Map(this.catalog.map((e) => [e.id, e]));
  },

  entry(id) {
    return this._byId.get(id) || null;
  },

  // Colour styles (data/home/variants.json); a style applies to a piece when it recolours one of its materials.
  variants: [{ id: 'default', swaps: {} }],

  setVariants(list) {
    const ok = Array.isArray(list) ? list.filter((v) => v && typeof v.id === 'string' && v.swaps && typeof v.swaps === 'object') : [];
    this.variants = ok.length ? ok : [{ id: 'default', swaps: {} }];
  },

  variant(id) {
    return this.variants.find((v) => v.id === id) || this.variants[0];
  },

  variantsFor(pieceId) {
    const mats = this.entry(pieceId)?.materials || [];
    return this.variants.filter((v) => v.id === 'default' || Object.keys(v.swaps).some((m) => mats.includes(m)));
  },

  nextVariant(pieceId, current = 'default') {
    const list = this.variantsFor(pieceId);
    if (list.length < 2) return current || 'default';
    const i = list.findIndex((v) => v.id === (current || 'default'));
    return list[(i + 1) % list.length].id;
  },

  setVariant(G, uid, variant) {
    const h = G?.homestead;
    const cur = this.byUid(G, uid);
    if (!h || h.packed || !cur || !this.variantsFor(cur.id).some((v) => v.id === variant)) return { ok: false, reason: 'missing' };
    h.mutate(G, (p) => {
      const f = p.furniture.find((x) => x.uid === uid);
      if (!f) return false;
      f.variant = variant;
      return true;
    }, 'furniture:variant');
    G.events?.emit?.('furniture:moved', { uid, id: cur.id });
    return { ok: true, variant };
  },

  // Display name and price come from the one item catalog (data/economy/items.json).
  nameOf(G, id) {
    return G?.city?.item?.(id)?.name || id;
  },

  space(G) {
    const data = G?.homestead?.data || null;
    if (data !== this._spaceData) {
      this._spaceData = data;
      this._space = data ? buildSpace(data) : null;
    }
    return this._space;
  },

  placed(G) {
    return G?.homestead?.property?.furniture || [];
  },

  // Placed piece by uid through a map rebuilt only when the furniture list object changes.
  byUid(G, uid) {
    const list = this.placed(G);
    if (this._uidList !== list) {
      this._uidList = list;
      this._uidMap = new Map();
      for (const f of list) this._uidMap.set(f.uid, f);
    }
    return this._uidMap.get(uid) || null;
  },

  canPlace(G, item) {
    const space = this.space(G);
    if (!space) return { ok: false, reason: 'outside' };
    return checkPlacement(space, item, this.entry(item.id), this.placed(G), (id) => this.entry(id));
  },

  _at(id, at, uid = null) {
    return {
      uid,
      id,
      floorId: at?.floorId,
      x: snapGrid(Number(at?.x) || 0),
      z: snapGrid(Number(at?.z) || 0),
      yaw: snapYaw(at?.yaw),
    };
  },

  place(G, id, at) {
    const h = G?.homestead;
    if (!h || h.packed || !this.entry(id)) return { ok: false, reason: 'missing' };
    if (h.stockCount(id) < 1) return { ok: false, reason: 'stock' };
    const item = this._at(id, at);
    const check = this.canPlace(G, item);
    if (!check.ok) return check;
    let uid = null;
    h.mutate(G, (p) => {
      if ((p.stock[id] || 0) < 1) return false;
      p.stock[id] -= 1;
      p.furniture.push({ uid: null, id, floorId: item.floorId, roomId: null, x: item.x, z: item.z, yaw: item.yaw, outdoor: false, variant: at?.variant || 'default' });
      return true;
    }, 'furniture:place');
    uid = h.property.furniture[h.property.furniture.length - 1]?.uid || null;
    G.events?.emit?.('furniture:placed', { uid, id });
    return { ok: true, uid };
  },

  move(G, uid, at) {
    const h = G?.homestead;
    const cur = this.byUid(G, uid);
    if (!h || h.packed || !cur) return { ok: false, reason: 'missing' };
    const item = this._at(cur.id, at, uid);
    const check = this.canPlace(G, item);
    if (!check.ok) return check;
    this.releasePiece(G, uid);
    h.mutate(G, (p) => {
      const f = p.furniture.find((x) => x.uid === uid);
      if (!f) return false;
      f.floorId = item.floorId;
      f.x = item.x;
      f.z = item.z;
      f.yaw = item.yaw;
      return true;
    }, 'furniture:move');
    G.events?.emit?.('furniture:moved', { uid, id: cur.id });
    return { ok: true, uid };
  },

  pickup(G, uid) {
    const h = G?.homestead;
    const cur = this.byUid(G, uid);
    if (!h || h.packed || !cur) return { ok: false, reason: 'missing' };
    this.releasePiece(G, uid);
    h.mutate(G, (p) => {
      const i = p.furniture.findIndex((x) => x.uid === uid);
      if (i < 0) return false;
      p.furniture.splice(i, 1);
      p.stock[cur.id] = (p.stock[cur.id] || 0) + 1;
      return true;
    }, 'furniture:pickup');
    G.events?.emit?.('furniture:removed', { uid, id: cur.id });
    return { ok: true, id: cur.id };
  },

  // Placed piece whose footprint contains the cabin-local point.
  itemAt(G, floorId, x, z) {
    const list = this.placed(G);
    let hit = null;
    for (const f of list) {
      if (f.floorId !== floorId) continue;
      const spec = this.entry(f.id);
      if (!spec) continue;
      const b = footprintBox(f, spec);
      if (x < b.x0 || x > b.x1 || z < b.z0 || z > b.z1) continue;
      // Prefer real furniture over the rug it stands on.
      if (!hit || this.entry(hit.id)?.place === 'rug') hit = f;
    }
    return hit;
  },

  // How homely the cabin feels, 0–100: each kind of piece adds its `cozy` value, repeats add half, up to double; papered rooms add theirs.
  coziness(G) {
    const counts = {};
    for (const f of this.placed(G)) counts[f.id] = (counts[f.id] || 0) + 1;
    let total = 0;
    for (const [id, n] of Object.entries(counts)) {
      const v = Number(this.entry(id)?.cozy) || 0;
      total += v * Math.min(2, 1 + 0.5 * (n - 1));
    }
    total += this.wallpaperCozy(G);
    return Math.max(0, Math.min(100, Math.round(total * 2.5)));
  },

  // Logs when a placement change moves the cabin into a new 20-point band of coziness.
  noteCoziness(G) {
    const now = this.coziness(G);
    const band = Math.floor(now / 20);
    if (this._cozyBand !== undefined && band > this._cozyBand) G.log?.(G.t('build.cozier', { n: now }));
    this._cozyBand = band;
    return now;
  },

  // --- undo and reset ---------------------------------------------------------
  // Runtime placement history; stock is reversed by quantity delta, never restored wholesale.
  _history: [],

  remember(G) {
    const p = G?.homestead?.property;
    if (!p) return -1;
    this._history.push({ furniture: JSON.parse(JSON.stringify(p.furniture)), wallpaper: { ...p.wallpaper } });
    if (this._history.length > 30) this._history.shift();
    return this._history.length - 1;
  },

  forget(mark) {
    if (mark >= 0 && mark === this._history.length - 1) this._history.pop();
  },

  canUndo() {
    return this._history.length > 0;
  },

  undo(G) {
    const h = G?.homestead;
    const last = this._history.at(-1);
    if (!h || h.packed || !last) return { ok: false, reason: 'empty' };
    this.releaseAll?.(G);
    const restored = h.mutate(G, (p) => {
      const delta = {};
      const count = (rows, sign) => {
        for (const id of rows) delta[id] = (delta[id] || 0) + sign;
      };
      count(p.furniture.map((f) => f.id), 1);
      count(Object.values(p.wallpaper || {}), 1);
      count(last.furniture.map((f) => f.id), -1);
      count(Object.values(last.wallpaper || {}), -1);
      if (Object.entries(delta).some(([id, n]) => (p.stock[id] || 0) + n < 0)) return false;
      for (const [id, n] of Object.entries(delta)) p.stock[id] = (p.stock[id] || 0) + n;
      p.furniture = last.furniture;
      p.wallpaper = last.wallpaper || {};
    }, 'furniture:undo');
    if (!restored) return { ok: false, reason: 'stock' };
    this._history.pop();
    if (this.build.held) this.build.held = null;
    G.log?.(G.t('build.undone'));
    G.events?.emit?.('furniture:moved', { uid: null, id: null });
    return { ok: true };
  },

  // Puts the starter set back where it began; every other piece goes back into stock.
  resetLayout(G) {
    const h = G?.homestead;
    const starter = h?.data?.starterLayout;
    if (!h || h.packed || !Array.isArray(starter)) return { ok: false, reason: 'missing' };
    this.remember(G);
    this.releaseAll?.(G);
    h.mutate(G, (p) => {
      const owned = { ...p.stock };
      for (const f of p.furniture) owned[f.id] = (owned[f.id] || 0) + 1;
      const next = [];
      for (const s of starter) {
        if (!(owned[s.id] > 0)) continue;
        owned[s.id] -= 1;
        next.push({ uid: null, id: s.id, floorId: s.floorId, roomId: null, x: s.x, z: s.z, yaw: s.yaw || 0, outdoor: false, variant: 'default' });
      }
      p.furniture = next;
      p.stock = owned;
    }, 'furniture:reset');
    this.build.held = null;
    G.log?.(G.t('build.reset'));
    G.events?.emit?.('furniture:moved', { uid: null, id: null });
    return { ok: true };
  },

  // --- placement mode -----------------------------------------------------

  ownerHome(G) {
    const owner = getActor(G, 'owner');
    return G?.mode === 'avatar' && !G?.homestead?.packed && owner?.space === 'home' ? owner : null;
  },

  openBuild(G, id = null) {
    const owner = this.ownerHome(G);
    if (!owner) {
      G.log?.(G.t('build.needHome'));
      return { ok: false, reason: 'notHome' };
    }
    if (id && !(G.homestead?.stockCount(id) > 0)) {
      G.log?.(G.t('build.noStock', { name: this.nameOf(G, id) }));
      return { ok: false, reason: 'stock' };
    }
    const b = this.build;
    b.active = true;
    b.held = id ? { id, uid: null, yaw: 0 } : null;
    b.hover = null;
    b.hoverRoom = null;
    b.floor = null;
    b.preview.valid = false;
    this._cozyBand = Math.floor(this.coziness(G) / 20);
    G.buildOpen = true;
    G.input?.clear?.();
    G.events?.emit?.('build:opened', { id });
    return { ok: true };
  },

  closeBuild(G) {
    const b = this.build;
    if (!b.active) return false;
    b.active = false;
    b.held = null;
    b.hover = null;
    b.hoverRoom = null;
    if (b.floor) G.interior?.showFloor?.(null);
    b.floor = null;
    b.preview.valid = false;
    this.prompt = '';
    G.buildOpen = false;
    G.input?.clear?.();
    G.events?.emit?.('build:closed');
    return true;
  },

  rotateHeld() {
    const h = this.build.held;
    if (h) h.yaw = snapYaw(h.yaw + QUARTER);
  },

  // Turns the pointer hit (world x/z on the current floor plane) into a checked preview.
  previewAt(G, floorId, lx, lz) {
    const b = this.build;
    const pv = b.preview;
    const held = b.held;
    pv.valid = false;
    b.hoverRoom = this.paperRoom(G, floorId, lx, lz);
    if (!held) {
      b.hover = this.itemAt(G, floorId, lx, lz)?.uid || null;
      return pv;
    }
    // A wallpaper roll is aimed at a whole room: any indoor floor point picks that room.
    if (this.isWallpaper(held.id)) {
      pv.floorId = floorId;
      pv.x = lx;
      pv.z = lz;
      pv.yaw = 0;
      pv.room = b.hoverRoom;
      pv.ok = !!pv.room && this.wallpaperOf(G, pv.room) !== held.id;
      pv.reason = !pv.room ? 'outside' : pv.ok ? null : 'same';
      pv.valid = true;
      return pv;
    }
    pv.room = null;
    const spec = this.entry(held.id);
    const space = this.space(G);
    if (!spec || !space) return pv;
    const c = this._cand;
    c.uid = held.uid;
    c.id = held.id;
    c.floorId = floorId;
    c.x = snapGrid(lx);
    c.z = snapGrid(lz);
    c.yaw = held.yaw;
    const s = snapToWall(space, c, spec, this._snap);
    const check = checkPlacement(space, s, spec, this.placed(G), (id) => this.entry(id));
    pv.floorId = floorId;
    pv.x = s.x;
    pv.z = s.z;
    pv.yaw = s.yaw;
    pv.ok = check.ok;
    pv.reason = check.ok ? null : check.reason;
    pv.valid = true;
    return pv;
  },

  // Click: put the held piece down, or pick up the one under the cursor.
  commit(G) {
    const b = this.build;
    const pv = b.preview;
    if (!b.held) {
      if (!b.hover) return { ok: false, reason: 'none' };
      const f = this.byUid(G, b.hover);
      if (!f) return { ok: false, reason: 'none' };
      b.held = { id: f.id, uid: f.uid, yaw: f.yaw || 0, variant: f.variant || 'default' };
      b.hover = null;
      return { ok: true, picked: f.uid };
    }
    if (!pv.valid || !pv.ok) {
      G.audio?.play?.('ui_move', { volume: 0.3 });
      return { ok: false, reason: pv.reason || 'outside' };
    }
    const held = b.held;
    if (this.isWallpaper(held.id)) return this.commitWallpaper(G, held, pv.room);
    const at = { floorId: pv.floorId, x: pv.x, z: pv.z, yaw: pv.yaw, variant: held.variant };
    const mark = this.remember(G);
    const res = held.uid ? this.move(G, held.uid, at) : this.place(G, held.id, at);
    if (res.ok && held.uid && held.variant && held.variant !== (this.byUid(G, held.uid)?.variant || 'default')) {
      this.setVariant(G, held.uid, held.variant);
    }
    if (!res.ok) this.forget(mark);
    if (res.ok) {
      G.log?.(G.t('build.placed', { name: this.nameOf(G, held.id) }));
      b.held = null;
      this.noteCoziness(G);
    }
    return res;
  },

  commitWallpaper(G, held, room) {
    const mark = this.remember(G);
    const res = this.applyWallpaper(G, room, held.id);
    if (!res.ok) { this.forget(mark); return res; }
    G.log?.(G.t('build.wallpaper.applied', { room: G.t(`room.${room}`), name: this.nameOf(G, held.id) }));
    if (!(G.homestead?.stockCount?.(held.id) > 0)) this.build.held = null;
    this.noteCoziness(G);
    return res;
  },

  // C: next colour style for the held piece (applied when placed) or the hovered one (applied now, undoable).
  cycleVariant(G) {
    const b = this.build;
    if (b.held && this.isWallpaper(b.held.id)) {
      b.held.id = this.nextWallpaper(G, b.held.id);
      return { ok: true, id: b.held.id };
    }
    if (b.held) {
      b.held.variant = this.nextVariant(b.held.id, b.held.variant);
      return { ok: true, variant: b.held.variant };
    }
    const f = b.hover && this.byUid(G, b.hover);
    if (!f) return { ok: false, reason: 'none' };
    const next = this.nextVariant(f.id, f.variant);
    if (next === (f.variant || 'default')) return { ok: false, reason: 'single' };
    const mark = this.remember(G);
    const res = this.setVariant(G, f.uid, next);
    if (!res.ok) this.forget(mark);
    return res;
  },

  // X: put the held or hovered piece back into stock (a new piece simply goes back to the bag).
  store(G) {
    const b = this.build;
    const uid = b.held ? b.held.uid : b.hover;
    const id = b.held?.id;
    b.held = null;
    // Nothing held or hovered: X peels the wallpaper off the room under the cursor.
    if (!uid && !id && b.hoverRoom && this.wallpaperOf(G, b.hoverRoom)) {
      const mark = this.remember(G);
      const res = this.peelWallpaper(G, b.hoverRoom);
      if (!res.ok) this.forget(mark);
      else G.log?.(G.t('build.wallpaper.peeled', { room: G.t(`room.${res.room}`), name: this.nameOf(G, res.id) }));
      return res;
    }
    if (!uid) return { ok: !!id, reason: id ? 'cancel' : 'none' };
    const mark = this.remember(G);
    const res = this.pickup(G, uid);
    if (!res.ok) this.forget(mark);
    if (res.ok) G.log?.(G.t('build.stored', { name: this.nameOf(G, res.id) }));
    b.hover = null;
    return res;
  },

  updatePrompt(G) {
    const b = this.build;
    if (!b.active) { this.prompt = ''; return; }
    if (!b.held) {
      const paper = !b.hover && b.hoverRoom ? this.wallpaperOf(G, b.hoverRoom) : null;
      this.prompt = b.hover
        ? G.t('build.hover', { name: this.nameOf(G, this.byUid(G, b.hover)?.id) })
        : paper
          ? G.t('build.wallpaper.hover', { room: G.t(`room.${b.hoverRoom}`), name: this.nameOf(G, paper), n: this.coziness(G) })
          : G.t('build.idle', { n: this.coziness(G) });
      return;
    }
    if (this.isWallpaper(b.held.id)) {
      const pv = b.preview;
      const room = pv.room ? G.t(`room.${pv.room}`) : '';
      const state = !pv.valid || !pv.room ? G.t('build.wallpaper.aim')
        : pv.ok ? G.t('build.wallpaper.ok', { room }) : G.t('build.wallpaper.same', { room });
      this.prompt = G.t('build.holding', { name: this.nameOf(G, b.held.id), state });
      return;
    }
    const style = G.t(`style.${b.held.variant || 'default'}`);
    const name = `${this.nameOf(G, b.held.id)}（${style}）`;
    const pv = b.preview;
    const state = !pv.valid ? G.t('build.aim') : pv.ok ? G.t('build.ok') : G.t(REASON_KEY[pv.reason] || 'build.reason.outside');
    this.prompt = G.t('build.holding', { name, state });
  },

  update(G, dt = 0) {
    this.syncColliders(G);
    this.syncUse(G, dt);
    const input = G.input;
    const b = this.build;
    if (!b.active) {
      if (input?.pressed?.('build') && !G.photoOpen && this.ownerHome(G) && !G.shopOpen && !G.bagOpen && !G.settingsOpen
        && !G.journalOpen && !G.radialOpen && !G.mapOpen && !G.titleOpen) this.openBuild(G);
      return;
    }
    const owner = this.ownerHome(G);
    if (!owner || G.shopOpen || G.settingsOpen || G.titleOpen) { this.closeBuild(G); return; }
    if (input?.pressed?.('build')) { this.closeBuild(G); return; }
    // Tab looks at (and furnishes) the other floor without walking up the stairs.
    if (input?.pressed?.('switchMode')) {
      b.floor = (b.floor || owner.floor || '1F') === '1F' ? '2F' : '1F';
      G.interior?.showFloor?.(b.floor);
      b.hover = null;
    }
    const floorId = b.floor || owner.floor || '1F';
    const space = this.space(G);
    const floorY = space?.floorY?.[floorId] ?? 0;
    const hit = G.world3d?.pointerOnPlane?.((G.interior?.baseY?.() ?? 0) + floorY);
    if (hit && G.interior?.toLocal) {
      const l = G.interior.toLocal(hit.x, hit.z, this._local);
      this.previewAt(G, floorId, l.x, l.z);
    } else {
      b.preview.valid = false;
    }
    if (input?.pressed?.('pet')) this.rotateHeld();
    if (input?.pressed?.('heal')) this.store(G);
    if (input?.pressed?.('undo')) this.undo(G);
    if (input?.pressed?.('descend')) this.cycleVariant(G);
    // Reset asks twice: the first press only explains what a second press within 3 s will do.
    if (input?.pressed?.('reset')) {
      const now = typeof G.realNow === 'function' ? G.realNow() : performance.now() / 1000;
      if (this._resetAsk && now - this._resetAsk < 3) { this._resetAsk = 0; this.resetLayout(G); }
      else { this._resetAsk = now; G.log?.(G.t('build.resetAsk')); }
    }
    if (input?.pressed?.('attack')) this.commit(G);
    this.updatePrompt(G);
  },

  // Keeps the `home:furniture` collision group in step with the Property and the cabin's site.
  syncColliders(G) {
    const col = G?.collision;
    const h = G?.homestead;
    if (!col?.group || !h) return;
    const base = G.interior?.baseY?.() ?? 0;
    const s = h.site;
    // Compared field by field: no per-frame strings.
    const c = this._col;
    if (c.packed === h.packed && c.rev === h.property.updatedAt && c.x === s.x && c.z === s.z
      && Math.abs(c.base - base) < 1e-3 && c.n === this.catalog.length) return;
    c.packed = h.packed;
    c.rev = h.property.updatedAt;
    c.x = s.x;
    c.z = s.z;
    c.base = base;
    c.n = this.catalog.length;
    const group = col.group('home:furniture');
    if (h.packed) { group.clear(); return; }
    const space = this.space(G);
    group.setTransform(s.x, base, s.z, 0);
    group.setItems(collisionItems(this.placed(G), (id) => this.entry(id), space?.floorY || {}));
  },
};

Object.assign(furnitureSystem, useMethods, wallpaperMethods);
