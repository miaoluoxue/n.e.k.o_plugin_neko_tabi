// Furniture use: slot points, reservations for the owner and the catgirl, and the owner's E prompts.
import { getActor } from '../core/actors.js';
import { localToCabin, onFloor, footprintBox, boxesOverlap } from './layout.js';
import { reportHostEvent } from '../plugin/host-events.js';

const USE_LABEL = {
  sleep: 'furniture.use.sleep',
  sit: 'furniture.use.sit',
  bath: 'furniture.use.bath',
  cook: 'furniture.use.cook',
  eat: 'furniture.use.eat',
  read: 'furniture.use.read',
  study: 'furniture.use.study',
  watch: 'furniture.use.watch',
};
const STAND_LABEL = { key: 'furniture.standUp' };
const OK = { ok: true };
// Pieces the catgirl will come and share when the owner is using them in avatar mode.
const SHARE = new Set(['sleep', 'sit', 'eat', 'cook']);
const ACTORS = ['owner', 'catgirl'];
const TOGETHER_AFTER = 15;      // real seconds side by side before it counts as time spent together
const COOK_AFTER = 4;           // real seconds at the stove for the owner to finish a dish
export function prepareRecipe(recipe, inventory) {
  const ingredients = Object.entries(recipe?.ingredients || {});
  if (!recipe?.output || !ingredients.length || !ingredients.every(([id, n]) => Number.isSafeInteger(n) && n > 0 && (inventory[id] || 0) >= n)) return null;
  const next = { ...inventory };
  for (const [id, n] of ingredients) {
    next[id] -= n;
    if (!next[id]) delete next[id];
  }
  return next;
}

const COOK_EVERY = 3600;        // game seconds between dishes
const COOK_TOGETHER = 6;        // real seconds side by side at the stove for a dish cooked together
const COOK_WAIT = 8;            // real seconds the owner waits for her to come over before cooking alone
const HOME_DISHES = ['duo_meal', 'home_meal'];
const SLEEP_AFTER = 3;          // real seconds lying in bed at night before the night passes
const WAKE_AT = 6.5 * 3600;     // morning, in seconds of day

export function isNight(secondsOfDay) {
  const h = (Number(secondsOfDay) || 0) / 3600;
  return h >= 21 || h < 5;
}

export function secondsUntilMorning(secondsOfDay) {
  const s = ((WAKE_AT - (Number(secondsOfDay) || 0)) % 86400 + 86400) % 86400;
  return s;
}

export const useMethods = {
  // `${uid}#${slot}` -> actorId; never saved, rebuilt from activities after a reload.
  occupied: new Map(),
  claims: { owner: null, catgirl: null },
  _useList: [],
  _use: { packed: null, rev: -1, n: -1 },
  _standItem: null,
  _served: null,
  _tmpLocal: { x: 0, z: 0 },
  _tmpWorld: { x: 0, z: 0 },

  slotKey(uid, slot) {
    return `${uid}#${slot}`;
  },

  // World pose of one use slot: where to stand/sit/lie, facing, and the floor it is on.
  slotPoint(G, uid, slot, out = {}) {
    const item = this.byUid(G, uid);
    const spec = item && this.entry(item.id);
    const s = spec?.use?.slots?.[slot];
    if (!s || !G?.interior?.toWorld) return null;
    const floorY = this.space(G)?.floorY?.[item.floorId] ?? 0;
    const base = G.interior.baseY?.() ?? 0;
    const at = localToCabin(item, s.at[0], s.at[2], this._tmpLocal);
    const w = G.interior.toWorld(at.x, at.z, this._tmpWorld);
    out.x = w.x;
    out.z = w.z;
    out.y = base + floorY + (s.at[1] || 0);
    out.floorY = base + floorY;
    out.yaw = (item.yaw || 0) + (s.yaw || 0) + (G.homestead?.site?.yaw || 0);
    out.pose = s.pose || 'stand';
    out.floorId = item.floorId;
    out.type = spec.use.type;
    const ap = localToCabin(item, s.approach?.[0] ?? s.at[0], s.approach?.[1] ?? s.at[2] + 0.6, this._tmpLocal);
    const aw = G.interior.toWorld(ap.x, ap.z, this._tmpWorld);
    out.ax = aw.x;
    out.az = aw.z;
    return out;
  },

  // Check the helper's whole approach corridor, excluding the furniture being used.
  safeSlot(G, uid, slot) {
    const item = this.byUid(G, uid);
    const spec = item && this.entry(item.id);
    const seat = spec?.use?.slots?.[slot];
    if (!seat?.helper) return true;
    const property = G.homestead?.property;
    if (this._safeProperty !== property) { this._safeProperty = property; this._safeSlots = new Map(); }
    const key = this.slotKey(uid, slot);
    if (this._safeSlots.has(key)) return this._safeSlots.get(key);
    const safe = this.checkHelperSlot(G, item, seat);
    this._safeSlots.set(key, safe);
    return safe;
  },

  checkHelperSlot(G, item, seat) {
    const uid = item.uid;
    const space = this.space(G);
    if (!space) return false;
    const at = localToCabin(item, seat.at[0], seat.at[2], {});
    const ap = localToCabin(item, seat.approach?.[0] ?? seat.at[0], seat.approach?.[1] ?? seat.at[2] + 0.6, {});
    const pad = 0.3;
    const box = { x0: Math.min(at.x, ap.x) - pad, x1: Math.max(at.x, ap.x) + pad, z0: Math.min(at.z, ap.z) - pad, z1: Math.max(at.z, ap.z) + pad };
    for (const x of [box.x0, box.x1]) for (const z of [box.z0, box.z1]) {
      if (!onFloor(space, item.floorId, x, z)) return false;
    }
    if ([...(space.walls[item.floorId] || []), ...(space.keepout[item.floorId] || [])].some((b) => boxesOverlap(box, b))) return false;
    for (const other of this.placed(G)) {
      const def = this.entry(other.id);
      if (other.uid !== uid && other.floorId === item.floorId && def && def.place !== 'rug' && boxesOverlap(box, footprintBox(other, def))) return false;
    }
    return true;
  },

  canUseSpec(spec, actorId) {
    return !!spec?.use && !(spec.use.catgirlOnly && actorId !== 'catgirl');
  },

  freeSlots(uid, actorId) {
    const item = this.byUid(this.G, uid);
    const n = this.entry(item?.id)?.use?.slots?.length || 0;
    const out = [];
    for (let i = 0; i < n; i++) {
      const who = this.occupied.get(this.slotKey(uid, i));
      if (!who || who === actorId) out.push(i);
    }
    return out;
  },

  // Nearest free slot of a piece of the given use type; `prefer` names a piece to try first.
  findUse(G, type, actorId, near = null, prefer = null) {
    let best = null;
    let bestD = Infinity;
    const pt = {};
    for (const item of this.placed(G)) {
      const spec = this.entry(item.id);
      if (!this.canUseSpec(spec, actorId) || spec.use.type !== type) continue;
      for (const i of this.freeSlots(item.uid, actorId)) {
        if (!this.safeSlot(G, item.uid, i) || !this.slotPoint(G, item.uid, i, pt)) continue;
        let d = near ? Math.hypot(pt.x - near.x, pt.z - near.z) : 0;
        // Helper slots (beside the stove) are only taken when the main one is busy.
        if (spec.use.slots[i].helper) d += 100;
        if (prefer && item.uid === prefer) d -= 1000;
        if (d < bestD) { bestD = d; best = { uid: item.uid, slot: i }; }
      }
    }
    return best;
  },

  has(G, type) {
    return this.placed(G).some((f) => this.entry(f.id)?.use?.type === type);
  },

  // Reserves one slot for an actor (dropping any earlier one). `use` in docs/17.
  use(G, uid, slot, actorId, reason = 'activity') {
    const key = this.slotKey(uid, slot);
    const who = this.occupied.get(key);
    if (who && who !== actorId) return null;
    const item = this.byUid(G, uid);
    const spec = item && this.entry(item.id);
    if (!this.canUseSpec(spec, actorId) || !spec.use.slots?.[slot] || !this.safeSlot(G, uid, slot)) return null;
    const prev = this.claims[actorId];
    if (prev && (prev.uid !== uid || prev.slot !== slot)) this.release(G, actorId);
    this.occupied.set(key, actorId);
    const claim = { uid, slot, type: spec.use.type, id: item.id, reason };
    this.claims[actorId] = claim;
    G?.events?.emit?.('furniture:used', { uid, slot, actor: actorId, type: claim.type });
    return claim;
  },

  claim(G, actorId, type, near = null, prefer = null, reason = 'activity') {
    const cur = this.claims[actorId];
    if (cur && cur.type === type && cur.reason === reason) return cur;
    const hit = this.findUse(G, type, actorId, near, prefer);
    return hit ? this.use(G, hit.uid, hit.slot, actorId, reason) : null;
  },

  release(G, actorId) {
    const c = this.claims[actorId];
    if (!c) return false;
    const key = this.slotKey(c.uid, c.slot);
    if (this.occupied.get(key) === actorId) this.occupied.delete(key);
    this.claims[actorId] = null;
    if (actorId === 'owner' && G?.player) {
      this._served = null;
      const p = G.player;
      if (p.using) {
        const pt = this.slotPoint(G, c.uid, c.slot, {});
        if (pt) { p.pos.x = pt.ax; p.pos.z = pt.az; p.pos.y = pt.floorY; }
        p.using = null;
        p.pose = 'stand';
        p.vy = 0;
        p.grounded = true;
      }
    }
    G?.events?.emit?.('furniture:released', { uid: c.uid, slot: c.slot, actor: actorId });
    return true;
  },

  // Drops every reservation on a piece (it was moved or put away).
  releasePiece(G, uid) {
    for (const actorId of ACTORS) {
      if (this.claims[actorId]?.uid === uid) this.release(G, actorId);
    }
  },

  releaseAll(G) {
    this.release(G, 'owner');
    this.release(G, 'catgirl');
  },

  // Owner sits/lies down on a slot of the piece; returns false when every slot is taken.
  ownerUse(G, uid) {
    const owner = getActor(G, 'owner');
    const hit = this.findUse(G, this.entry(this.byUid(G, uid)?.id)?.use?.type, 'owner', owner, uid);
    if (!hit || hit.uid !== uid) return false;
    const claim = this.use(G, hit.uid, hit.slot, 'owner', 'owner');
    const pt = claim && this.slotPoint(G, hit.uid, hit.slot, {});
    if (!pt) return false;
    const p = G.player;
    p.pos.x = pt.x;
    p.pos.y = pt.y;
    p.pos.z = pt.z;
    p.yaw = pt.yaw;
    p.vy = 0;
    p.grounded = true;
    p.using = { uid: hit.uid, slot: hit.slot };
    p.pose = pt.pose;
    // A dish stays in the bag until she actually shares the meal at the table.
    this._served = null;
    if (pt.type === 'eat') {
      const dish = this.dish(G);
      if (dish) {
        this._served = dish.id;
        G.log?.(G.t('furniture.mealServed', { name: dish.name }));
      }
    }
    G.events?.emit?.('interact:refresh');
    return true;
  },

  // Ready dish in the bag that can be served at the table; home cooking first.
  dish(G) {
    const inv = G?.economy?.inventory || {};
    const ids = Object.keys(inv).filter((id) => inv[id] > 0 && !HOME_DISHES.includes(id));
    ids.unshift(...HOME_DISHES.filter((id) => inv[id] > 0));
    for (const id of ids) {
      const item = G?.city?.item?.(id);
      if (item?.kind === 'food') return item;
    }
    return null;
  },

  // Eating together consumes the served dish and feeds her from it.
  serveMeal(G, claim) {
    const id = this._served;
    this._served = null;
    const item = id && G?.city?.item?.(id);
    if (!item || !G.economy?.take?.(id, 1)) return false;
    const cat = G.catgirl;
    const clamp = (v) => Math.max(0, Math.min(100, Number(v) || 0));
    for (const [k, v] of Object.entries(item.needs || {})) {
      if (k in (cat?.needs || {})) cat.needs[k] = clamp(cat.needs[k] + v);
    }
    for (const [k, v] of Object.entries(item.relationship || {})) {
      if (k in (cat?.relationship || {})) cat.relationship[k] = clamp(cat.relationship[k] + v);
    }
    G.log?.(G.t('furniture.mealTogether', { name: item.name }));
    G.events?.emit?.('furniture:meal', { id, uid: claim.uid });
    return true;
  },

  // True when the usable pieces may have changed since the prompts were built (no per-frame strings).
  useStale(G) {
    const h = G?.homestead;
    const u = this._use;
    return u.packed !== !!h?.packed || u.rev !== (h?.property?.updatedAt ?? 0) || u.n !== this.catalog.length;
  },

  markUse(G) {
    const h = G?.homestead;
    this._use.packed = !!h?.packed;
    this._use.rev = h?.property?.updatedAt ?? 0;
    this._use.n = this.catalog.length;
  },

  // Owner prompts: one per usable piece, plus “stand up” while using something.
  interactables(G) {
    if (G) this.G = G;
    if (!this.useStale(this.G) && this._useList.length) return this._useList;
    this.markUse(this.G);
    const list = [];
    if (!this._standItem) {
      const loc = { space: 'home', floor: null, x: 0, z: 0 };
      this._standItem = {
        id: 'furniture:stand',
        kind: 'furniture',
        radius: 3,
        priority: 40,
        modes: ['avatar'],
        where: (g) => {
          const game = g || this.G;
          if (!game?.player?.using) return null;
          const a = getActor(game, 'owner');
          loc.space = a.space;
          loc.floor = a.floor;
          loc.x = a.x;
          loc.z = a.z;
          return loc;
        },
        label: () => STAND_LABEL,
        canUse: () => OK,
        use: (g) => this.release(g || this.G, 'owner'),
      };
    }
    list.push(this._standItem);
    const h = this.G?.homestead;
    if (h && !h.packed) {
      for (const item of this.placed(this.G)) {
        const spec = this.entry(item.id);
        if (!this.canUseSpec(spec, 'owner') || !USE_LABEL[spec.use.type]) continue;
        const uid = item.uid;
        const loc = { space: 'home', floor: item.floorId, x: 0, z: 0 };
        const label = { key: USE_LABEL[spec.use.type] };
        const full = { ok: false, reasonKey: 'furniture.full', params: { name: this.nameOf(this.G, item.id) } };
        list.push({
          id: `furniture:${uid}`,
          kind: 'furniture',
          radius: Math.max(spec.size[0], spec.size[2]) / 2 + 0.9,
          priority: 20,
          modes: ['avatar'],
          where: (g) => {
            const game = g || this.G;
            const f = this.byUid(game, uid);
            if (!f || game?.player?.using) return null;
            const w = game.interior?.toWorld?.(f.x, f.z, loc);
            return w ? loc : null;
          },
          label: () => label,
          canUse: () => (this.freeSlots(uid, 'owner').length ? OK : full),
          use: (g) => this.ownerUse(g || this.G, uid),
        });
      }
    }
    this._useList = list;
    return list;
  },

  // Called every frame by furniture.update: keeps prompts, reservations and the shared bed in step.
  syncUse(G, dt = 0) {
    // First time the owner walks in: one hint about furnishing and using things.
    if (G.mode === 'avatar' && G.world?.flags && !G.world.flags.tipHomeInside && G.interior?.cutaway?.active) {
      G.world.flags.tipHomeInside = true;
      G.log?.(G.t('tip.homeInside'));
    }
    if (this.useStale(G)) G.events?.emit?.('interact:refresh');
    const h = G.homestead;
    if (!h || h.packed) { this.releaseAll(G); return; }
    // A reservation on a piece that no longer exists is dropped.
    for (const actorId of ACTORS) {
      const c = this.claims[actorId];
      if (c && (!this.byUid(G, c.uid) || !this.safeSlot(G, c.uid, c.slot))) this.release(G, actorId);
    }
    const p = G.player;
    if (p?.using && (G.mode !== 'avatar' || !this.claims.owner)) this.release(G, 'owner');
    // In avatar mode the catgirl follows; she shares the bed or sofa the owner is using.
    const cat = this.claims.catgirl;
    const own = this.claims.owner;
    if (G.mode === 'avatar' && G.companion?.command !== 'stay') {
      if (own && SHARE.has(own.type)) {
        if (!cat || cat.uid !== own.uid) {
          const slot = this.freeSlots(own.uid, 'catgirl').find((i) => i !== own.slot && this.safeSlot(G, own.uid, i));
          if (slot !== undefined) {
            this.use(G, own.uid, slot, 'catgirl', 'share');
            if (own.type === 'sleep') G.log?.(G.t('furniture.shareBed'));
            if (own.type === 'cook') G.log?.(G.t('furniture.shareStove'));
          }
        }
      } else if (cat?.reason === 'share') {
        this.release(G, 'catgirl');
      }
    }
    // Sitting or eating side by side for a while brings them closer, once per sitting.
    const both = this.claims.owner && this.claims.owner.type !== 'cook' && this.claims.catgirl?.reason === 'share' && this.claims.catgirl.uid === this.claims.owner.uid;
    if (both && G.companion?.using) {
      this._togetherT = (this._togetherT || 0) + (Number(dt) || 0);
      if (this._togetherT >= TOGETHER_AFTER && !this._togetherDone) {
        this._togetherDone = true;
        const cat = G.catgirl;
        if (cat?.needs) cat.needs.mood = Math.min(100, (cat.needs.mood || 0) + 4);
        if (cat?.relationship) cat.relationship.intimacy = Math.min(100, (cat.relationship.intimacy || 0) + 1);
        const kind = this.togetherKind(G, this.claims.owner);
        G.log?.(G.t(`furniture.together.${kind}`));
        // Shared moments become memories for the N.E.K.O host (no-op outside the host page).
        reportHostEvent(kind === 'eat' ? 'shared_meal' : 'together', G.t(`furniture.together.${kind}`), ['home', kind]);
        G.events?.emit?.('furniture:together', { uid: this.claims.owner.uid, type: this.claims.owner.type });
        if (own.type === 'eat' && this._served) this.serveMeal(G, own);
      }
    } else {
      this._togetherT = 0;
      this._togetherDone = false;
    }
    if (this.claims.owner?.type === 'read' && p?.using) {
      this._readT = (this._readT || 0) + (Number(dt) || 0);
      if (this._readT >= 3) this.readBook(G);
    } else {
      this._readT = 0;
    }
    // The owner standing at the stove cooks a dish, together with her when she is at the stove too.
    const cook = this.claims.owner?.type === 'cook' && p?.using ? this.claims.owner : null;
    if (cook) {
      const mate = this.claims.catgirl?.uid === cook.uid;
      this._cookT = (this._cookT || 0) + (Number(dt) || 0);
      if (mate && G.companion?.using?.uid === cook.uid) {
        this._cookTogT = (this._cookTogT || 0) + (Number(dt) || 0);
        if (this._cookTogT >= COOK_TOGETHER) this.cookTogether(G, cook);
      } else if ((!mate || this._cookT >= COOK_WAIT) && this._cookT >= COOK_AFTER) {
        this.cookDish(G);
      }
    } else {
      this._cookT = 0;
      this._cookTogT = 0;
    }
    // Lying in bed at night for a moment sleeps through to the morning.
    if (this.claims.owner?.type === 'sleep' && p?.using && isNight(G.time?.secondsOfDay)) {
      this._sleepT = (this._sleepT || 0) + (Number(dt) || 0);
      if (this._sleepT >= SLEEP_AFTER) this.sleepThrough(G);
    } else {
      this._sleepT = 0;
    }
  },

  // A shared sofa with a TV in front of it is watching TV together, not just sitting.
  togetherKind(G, claim) {
    if (claim.type !== 'sit') return claim.type;
    const seat = this.byUid(G, claim.uid);
    if (!seat || this.entry(seat.id)?.id !== 'sofa') return 'sit';
    const tv = this.placed(G).find((f) => f.id === 'tv_stand' && f.floorId === seat.floorId
      && Math.hypot(f.x - seat.x, f.z - seat.z) < 4.5
      // in front of the sofa: the sofa faces +z rotated by its yaw
      && ((f.x - seat.x) * Math.sin(seat.yaw || 0) + (f.z - seat.z) * Math.cos(seat.yaw || 0)) > 0.5);
    return tv ? 'watch' : 'sit';
  },

  // The owner browsing the bookshelf finds a line to read, then steps back.
  readBook(G) {
    this._readT = 0;
    const n = 6;
    this._book = ((this._book ?? Math.floor(Math.random() * n)) + 1) % n;
    G.log?.(G.t(`book.${this._book + 1}`));
    this.release(G, 'owner');
  },

  // Validate first, then publish inventory, cooldown and shared rewards before one save.
  finishCooking(G, together = false) {
    const economy = G.economy;
    const now = G.time?.now ?? 0;
    if (!economy?.inventory || !Number.isFinite(now)) return null;
    if (Number.isFinite(economy.cookedAt) && now - economy.cookedAt < COOK_EVERY) return null;
    let id = together ? 'duo_meal' : 'home_meal';
    let prepared = null;
    if (together) for (const recipe of this.recipes || []) {
      if (recipe.station === 'cafe') continue;
      prepared = prepareRecipe(recipe, economy.inventory);
      if (prepared) { id = recipe.output; break; }
    }
    if (!G.city?.item?.(id)) return null;
    const inventory = prepared || { ...economy.inventory };
    inventory[id] = (inventory[id] || 0) + 1;
    economy.inventory = inventory;
    economy.cookedAt = now;
    if (together) {
      const cat = G.catgirl;
      if (cat?.needs) cat.needs.mood = Math.min(100, (cat.needs.mood || 0) + 4);
      if (cat?.relationship) cat.relationship.intimacy = Math.min(100, (cat.relationship.intimacy || 0) + 1);
    }
    G.saveNow?.();
    return { id, harvest: !!prepared };
  },

  cookDish(G) {
    this._cookT = 0;
    const result = this.finishCooking(G);
    if (result) {
      G.log?.(G.t('furniture.cooked'));
      G.events?.emit?.('furniture:cooked', { id: result.id });
    } else G.log?.(G.t('furniture.cookedRecently'));
    this.release(G, 'owner');
    return !!result;
  },

  // Shared cooking uses a harvest recipe when available, with the basic dish as fallback.
  cookTogether(G, claim) {
    this._cookT = 0;
    this._cookTogT = 0;
    const result = this.finishCooking(G, true);
    if (result) {
      if (result.harvest) G.log?.(G.t('furniture.harvestCooked', { name: G.city?.item?.(result.id)?.name || result.id }));
      this._cookLine = ((this._cookLine ?? Math.floor(Math.random() * 3)) + 1) % 3;
      G.log?.(G.t(`furniture.cookTogether.${this._cookLine + 1}`));
      reportHostEvent('together', G.t('furniture.together.cook'), ['home', 'cook']);
      G.events?.emit?.('furniture:cooked', { id: result.id, together: true });
      G.events?.emit?.('furniture:together', { uid: claim.uid, type: 'cook' });
    } else G.log?.(G.t('furniture.cookedRecently'));
    this.release(G, 'owner');
    return !!result;
  },

  sleepThrough(G) {
    this._sleepT = 0;
    const seconds = secondsUntilMorning(G.time?.secondsOfDay);
    if (!seconds || !G.time?.advance) return false;
    const together = this.claims.catgirl?.uid === this.claims.owner?.uid;
    G.time.advance(G, seconds);
    G.events?.emit?.('time:jump', { seconds });
    const cat = G.catgirl;
    if (together && cat?.needs) {
      cat.needs.energy = Math.min(100, (cat.needs.energy || 0) + 70);
      cat.needs.mood = Math.min(100, (cat.needs.mood || 0) + 6);
      if (cat.relationship) cat.relationship.intimacy = Math.min(100, (cat.relationship.intimacy || 0) + 2);
    }
    G.log?.(G.t(together ? 'furniture.sleptTogether' : 'furniture.sleptThrough'));
    if (together) reportHostEvent('together', G.t('furniture.sleptTogether'), ['home', 'sleep']);
    return true;
  },
};
