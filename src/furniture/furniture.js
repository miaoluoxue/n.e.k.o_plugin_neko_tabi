// Furniture: placement specs, place/move/pickup through homestead.mutate, collision and the placement mode.
import { getActor } from '../core/actors.js';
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
  _spaceData: null,
  _colliderKey: '',
  // Placement mode state; nothing here is saved.
  build: {
    active: false,
    held: null,          // { id, uid|null, yaw }
    hover: null,         // uid under the cursor when nothing is held
    preview: { floorId: null, x: 0, z: 0, yaw: 0, ok: false, reason: null, valid: false },
  },
  prompt: '',
  _cand: { uid: null, id: '', floorId: '1F', x: 0, z: 0, yaw: 0 },
  _snap: { uid: null, id: '', floorId: '1F', x: 0, z: 0, yaw: 0 },
  _local: { x: 0, z: 0 },

  async init(G) {
    this.G = G;
    G.furniture = this;
    try {
      const res = await fetch('data/home/furniture.json');
      if (res.ok) this.setCatalog(await res.json());
    } catch (err) {
      G.reportError?.('furniture:catalog', err);
    }
    G.commands?.register('furniture.place', (p = {}) => this.place(G, p.id, p), { owner: 'furniture' });
    G.commands?.register('furniture.move', (p = {}) => this.move(G, p.uid, p), { owner: 'furniture' });
    G.commands?.register('furniture.pickup', (p = {}) => this.pickup(G, p.uid), { owner: 'furniture' });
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
      p.furniture.push({ uid: null, id, floorId: item.floorId, roomId: null, x: item.x, z: item.z, yaw: item.yaw, outdoor: false });
      return true;
    }, 'furniture:place');
    uid = h.property.furniture[h.property.furniture.length - 1]?.uid || null;
    G.events?.emit?.('furniture:placed', { uid, id });
    return { ok: true, uid };
  },

  move(G, uid, at) {
    const h = G?.homestead;
    const cur = this.placed(G).find((f) => f.uid === uid);
    if (!h || h.packed || !cur) return { ok: false, reason: 'missing' };
    const item = this._at(cur.id, at, uid);
    const check = this.canPlace(G, item);
    if (!check.ok) return check;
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
    const cur = this.placed(G).find((f) => f.uid === uid);
    if (!h || h.packed || !cur) return { ok: false, reason: 'missing' };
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
    b.preview.valid = false;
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
    if (!held) {
      b.hover = this.itemAt(G, floorId, lx, lz)?.uid || null;
      return pv;
    }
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
      const f = this.placed(G).find((x) => x.uid === b.hover);
      if (!f) return { ok: false, reason: 'none' };
      b.held = { id: f.id, uid: f.uid, yaw: f.yaw || 0 };
      b.hover = null;
      return { ok: true, picked: f.uid };
    }
    if (!pv.valid || !pv.ok) {
      G.audio?.play?.('ui_move', { volume: 0.3 });
      return { ok: false, reason: pv.reason || 'outside' };
    }
    const held = b.held;
    const at = { floorId: pv.floorId, x: pv.x, z: pv.z, yaw: pv.yaw };
    const res = held.uid ? this.move(G, held.uid, at) : this.place(G, held.id, at);
    if (res.ok) {
      G.log?.(G.t('build.placed', { name: this.nameOf(G, held.id) }));
      b.held = null;
    }
    return res;
  },

  // X: put the held or hovered piece back into stock (a new piece simply goes back to the bag).
  store(G) {
    const b = this.build;
    const uid = b.held ? b.held.uid : b.hover;
    const id = b.held?.id;
    b.held = null;
    if (!uid) return { ok: !!id, reason: id ? 'cancel' : 'none' };
    const res = this.pickup(G, uid);
    if (res.ok) G.log?.(G.t('build.stored', { name: this.nameOf(G, res.id) }));
    b.hover = null;
    return res;
  },

  updatePrompt(G) {
    const b = this.build;
    if (!b.active) { this.prompt = ''; return; }
    if (!b.held) {
      this.prompt = b.hover
        ? G.t('build.hover', { name: this.nameOf(G, this.placed(G).find((f) => f.uid === b.hover)?.id) })
        : G.t('build.idle');
      return;
    }
    const name = this.nameOf(G, b.held.id);
    const pv = b.preview;
    const state = !pv.valid ? G.t('build.aim') : pv.ok ? G.t('build.ok') : G.t(REASON_KEY[pv.reason] || 'build.reason.outside');
    this.prompt = G.t('build.holding', { name, state });
  },

  update(G) {
    this.syncColliders(G);
    const input = G.input;
    const b = this.build;
    if (!b.active) {
      if (input?.pressed?.('build') && this.ownerHome(G) && !G.shopOpen && !G.bagOpen && !G.settingsOpen
        && !G.journalOpen && !G.radialOpen && !G.mapOpen && !G.titleOpen) this.openBuild(G);
      return;
    }
    const owner = this.ownerHome(G);
    if (!owner || G.shopOpen || G.settingsOpen || G.titleOpen) { this.closeBuild(G); return; }
    if (input?.pressed?.('build')) { this.closeBuild(G); return; }
    const floorId = owner.floor || '1F';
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
    const key = `${h.packed ? 1 : 0}|${h.property.updatedAt}|${s.x}|${s.z}|${base.toFixed(3)}|${this.catalog.length}`;
    if (key === this._colliderKey) return;
    this._colliderKey = key;
    const group = col.group('home:furniture');
    if (h.packed) { group.clear(); return; }
    const space = this.space(G);
    group.setTransform(s.x, base, s.z, 0);
    group.setItems(collisionItems(this.placed(G), (id) => this.entry(id), space?.floorY || {}));
  },
};
