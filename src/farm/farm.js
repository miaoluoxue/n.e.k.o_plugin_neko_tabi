// Yard farm: planter plots beside the cabin, planting, watering, harvest, rain and the catgirl's watering round,
// plus building extra planters and mulching from gathered materials.
import { getActor } from '../core/actors.js';
import { emptyPlot, settlePlot, stageOf, pickSeed, plotFit, inSeason, cleanPlanters, RAIN } from './grow.js';
import { farmTerrain } from './terrain.js';
import { reportHostEvent } from '../plugin/host-events.js';

const OK = { ok: true };
const IDLE = { ok: false };
const WATER_TIME = 2.5;          // real seconds she stands at a planter before it counts as watered
const TICK = 0.25;
// Farming together (avatar mode): the owner works a planter, she comes over and does the next one.
const HELP = { time: 2, wait: 12, reach: 10, max: 4, cheer: 3, gapHours: 3 };
const HELP_KINDS = new Set(['plant', 'water', 'harvest']);

export const farmSystem = {
  name: 'farm',
  G: null,
  yard: null,
  crops: [],
  fits: [],
  _key: '',
  _acc: 0,
  _slow: 0,
  _target: -1,
  _waterT: 0,
  _spot: { x: 0, z: 0, floor: null },
  _p: { x: 0, z: 0 },
  _view: { slot: 0, crop: null, growth: 0, wetUntil: 0, at: 0, plantedAt: 0 },
  _seed: { crop: null, held: false },
  _told: new Set(),
  _rainTold: false,
  _steepCheck: false,
  _list: [],
  _listKey: '',
  _terrain: null,
  _heightAt: null,
  _layoutVersion: 0,
  _cost: [],
  _help: null,
  _helpSpot: { x: 0, z: 0, floor: null },
  _togetherAt: -Infinity,
  _togetherLine: -1,

  async init(G) {
    this.G = G;
    G.farm = this;
    this._key = '';
    this._target = -1;
    this._told = new Set();
    try {
      const [yard, crops] = await Promise.all([
        fetch('data/home/yard.json').then((r) => (r.ok ? r.json() : null)),
        fetch('data/home/crops.json').then((r) => (r.ok ? r.json() : [])),
      ]);
      this.setData(yard, crops);
    } catch (err) {
      G.reportError?.('farm:data', err);
    }
    G.events?.on?.('home:packed', () => this.onPacked(G));
    G.events?.on?.('home:unpacked', () => this.onUnpacked(G));
  },

  setData(yard, crops) {
    this.yard = yard && Array.isArray(yard.plots) ? yard : null;
    this.crops = Array.isArray(crops) ? crops : [];
    this.fits = (this.yard?.plots || []).map(() => ({ x: 0, z: 0, lx: 0, lz: 0, hi: 0, lo: 0, ok: false }));
    this._key = '';
    this._listKey = '';
  },

  crop(id) {
    for (let i = 0; i < this.crops.length; i++) if (this.crops[i].id === id) return this.crops[i];
    return null;
  },

  // Plots that come with the cabin; the rest of yard.plots are build sites.
  starter() {
    const n = Number(this.yard?.starter);
    const all = this.yard?.plots?.length || 0;
    return Number.isFinite(n) ? Math.max(0, Math.min(all, Math.floor(n))) : all;
  },

  planters(G = this.G) {
    return cleanPlanters(G?.homestead?.property?.planters, this.starter());
  },

  built(G, slot) {
    if (slot < this.starter()) return slot >= 0;
    const list = G?.homestead?.property?.planters;
    return Array.isArray(list) && list.includes(slot);
  },

  mulchItem() {
    return this.yard?.mulch?.item || 'leaf_mould';
  },

  mulchRate() {
    return Math.max(1, Number(this.yard?.mulch?.rate) || 1.5);
  },

  // [{ item, n }] from yard.build, cached.
  buildCost() {
    const src = this.yard?.build || {};
    const key = JSON.stringify(src);
    if (this._cost.key !== key) {
      this._cost = Object.entries(src).map(([item, n]) => ({ item, n: Math.max(0, Math.floor(Number(n) || 0)) })).filter((c) => c.n > 0);
      this._cost.key = key;
    }
    return this._cost;
  },

  // The first build site that is not built yet and sits level enough here; -1 when none.
  nextSite(G) {
    if (!this.yard || G?.homestead?.packed) return -1;
    for (let i = this.starter(); i < this.fits.length; i++) {
      if (this.fits[i]?.ok && !this.built(G, i)) return i;
    }
    return -1;
  },

  // Materials still missing for one planter: [{ item, n }] (empty when the owner has enough).
  shortFor(G) {
    const out = [];
    for (const c of this.buildCost()) {
      const have = G?.economy?.count?.(c.item) || 0;
      if (have < c.n) out.push({ item: c.item, n: c.n - have });
    }
    return out;
  },

  listText(G, list) {
    const sep = G?.t?.('gather.sep') ?? ', ';
    return list.map((c) => G?.t?.('gather.item', { name: this.itemName(G, c.item), n: c.n }) ?? `${c.item} x${c.n}`).join(sep);
  },

  build(G) {
    const slot = this.nextSite(G);
    if (slot < 0) return { ok: false, reason: 'full' };
    if (this.shortFor(G).length) return { ok: false, reason: 'short' };
    const cost = this.buildCost();
    const taken = [];
    for (const c of cost) {
      if (!G.economy?.take?.(c.item, c.n)) {
        for (const t of taken) G.economy?.addItem?.(t.item, t.n);
        return { ok: false, reason: 'short' };
      }
      taken.push(c);
    }
    const done = G.homestead?.mutate?.(G, (p) => {
      const list = cleanPlanters(p.planters, this.starter());
      if (list.includes(slot)) return false;
      list.push(slot);
      p.planters = list.sort((a, b) => a - b);
    }, 'farm:build');
    if (!done) {
      for (const t of taken) G.economy?.addItem?.(t.item, t.n);
      return { ok: false };
    }
    this._key = '';
    this.layout(G);
    G.log?.(G.t('farm.built', { cost: this.listText(G, cost) }));
    G.events?.emit?.('farm:built', { slot, cost: cost.map((c) => ({ item: c.item, n: c.n })) });
    return { ok: true, slot };
  },

  canMulch(G, slot) {
    if (!this.usable(G, slot)) return false;
    const v = this.view(G, slot);
    const crop = this.crop(v.crop);
    if (!crop || v.mulch || stageOf(v, crop) >= 4 || !inSeason(crop, G?.time?.season)) return false;
    return (G?.economy?.count?.(this.mulchItem()) || 0) > 0;
  },

  mulch(G, slot) {
    if (!this.canMulch(G, slot)) return { ok: false };
    const crop = this.crop(this.view(G, slot).crop);
    const item = this.mulchItem();
    if (!G.economy?.take?.(item, 1)) return { ok: false };
    const done = this.write(G, slot, (p, r) => {
      if (!r.crop || r.mulch) return false;
      r.mulch = true;
    }, 'farm:mulch');
    if (!done) { G.economy?.addItem?.(item, 1); return { ok: false }; }
    G.log?.(G.t('farm.mulched', { name: this.itemName(G, crop?.produce) }));
    G.events?.emit?.('farm:mulched', { slot, crop: crop?.id || null });
    return { ok: true };
  },

  now(G = this.G) {
    return G?.time?.now ?? 0;
  },

  seasonAt(G = this.G) {
    const season = (t) => G?.time?.seasonAt?.(t)?.id ?? G?.time?.season ?? 'spring';
    const span = (G?.time?.calendar?.seasonDays || 7) * 86400;
    season.nextBoundary = (t) => (Math.floor(t / span) + 1) * span;
    return season;
  },

  row(G, slot) {
    const rows = G?.homestead?.property?.farm || [];
    for (let i = 0; i < rows.length; i++) if (rows[i].slot === slot) return rows[i];
    return null;
  },

  // The plot as it is right now (growth settled on a scratch copy, nothing written).
  view(G, slot) {
    const v = this._view;
    const r = this.row(G, slot);
    if (!r) { Object.assign(v, emptyPlot(slot)); return v; }
    Object.assign(v, r);
    settlePlot(v, this.crop(v.crop), this.now(G), this.seasonAt(G), !!G?.homestead?.packed, this.mulchRate());
    return v;
  },

  stage(G, slot) {
    const v = this.view(G, slot);
    return stageOf(v, this.crop(v.crop));
  },

  usable(G, slot) {
    return !!this.fits[slot]?.ok && !G?.homestead?.packed && this.built(G, slot);
  },

  // Every write settles all plots to now first, then applies fn to the draft row of a slot.
  write(G, slot, fn, reason = 'farm') {
    const h = G?.homestead;
    if (!h?.mutate) return false;
    const now = this.now(G);
    const season = this.seasonAt(G);
    return h.mutate(G, (p) => {
      if (!Array.isArray(p.farm)) p.farm = [];
      const rate = this.mulchRate();
      for (const r of p.farm) settlePlot(r, this.crop(r.crop), now, season, false, rate);
      let r = p.farm.find((x) => x.slot === slot);
      if (!r && slot >= 0) { r = emptyPlot(slot); r.at = now; p.farm.push(r); p.farm.sort((a, b) => a.slot - b.slot); }
      return fn(p, r, now);
    }, reason);
  },

  itemName(G, id) {
    return G?.city?.item?.(id)?.name || id;
  },

  plant(G, slot, by = 'owner') {
    if (!this.usable(G, slot)) return { ok: false, reason: 'blocked' };
    if (this.view(G, slot).crop) return { ok: false, reason: 'busy' };
    const pick = pickSeed(this.crops, (id) => G.economy?.count?.(id) || 0, G.time?.season, this._seed);
    const crop = pick.crop;
    if (!crop) return { ok: false, reason: pick.held ? 'season' : 'seed' };
    if (!G.economy?.take?.(crop.seed, 1)) return { ok: false, reason: 'seed' };
    const planted = this.write(G, slot, (p, r, now) => {
      if (r.crop) return false;
      Object.assign(r, emptyPlot(slot), { crop: crop.id, at: now, plantedAt: now });
    }, 'farm:plant');
    if (!planted) { G.economy?.addItem?.(crop.seed, 1); return { ok: false }; }
    G.log?.(G.t(by === 'catgirl' ? 'farm.help.planted' : 'farm.planted', { name: this.itemName(G, crop.produce) }));
    G.events?.emit?.('farm:planted', { slot, crop: crop.id, by });
    return { ok: true, crop: crop.id };
  },

  water(G, slot, by = 'owner') {
    const v = this.view(G, slot);
    if (!v.crop || !this.usable(G, slot)) return { ok: false };
    const wet = (Number(this.yard?.wetHours) || 12) * 3600;
    this.write(G, slot, (p, r, now) => { r.wetUntil = now + wet; }, 'farm:water');
    const name = this.itemName(G, this.crop(v.crop)?.produce);
    if (by === 'owner') G.log?.(G.t('farm.watered', { name }));
    else if (by === 'helper') G.log?.(G.t('farm.help.watered', { name }));
    else if (by === 'catgirl') G.log?.(G.t('farm.catWatered', { name }));
    G.events?.emit?.('farm:watered', { slot, crop: v.crop, by: by === 'helper' ? 'catgirl' : by, help: by === 'helper' });
    return { ok: true };
  },

  harvest(G, slot, by = 'owner') {
    const v = this.view(G, slot);
    const crop = this.crop(v.crop);
    if (!crop || stageOf(v, crop) < 4) return { ok: false };
    const [a, b] = Array.isArray(crop.yield) ? crop.yield : [1, 1];
    const n = Math.max(1, Math.round(a + Math.random() * Math.max(0, b - a)));
    if (!G.economy?.addItem) return { ok: false };
    const harvested = this.write(G, slot, (p, r) => {
      if (r.crop !== crop.id || stageOf(r, crop) < 4) return false;
      G.economy.addItem(crop.produce, n);
      Object.assign(r, emptyPlot(slot), { at: r.at });
    }, 'farm:harvest');
    if (!harvested) return { ok: false };
    G.log?.(G.t(by === 'catgirl' ? 'farm.help.harvested' : 'farm.harvested', { name: this.itemName(G, crop.produce), n }));
    G.events?.emit?.('farm:harvested', { slot, crop: crop.id, item: crop.produce, n, by });
    return { ok: true, item: crop.produce, n };
  },

  needsWater(G, slot) {
    if (!this.usable(G, slot)) return false;
    const v = this.view(G, slot);
    const crop = this.crop(v.crop);
    if (!crop || stageOf(v, crop) >= 4 || v.wetUntil > this.now(G)) return false;
    return inSeason(crop, G?.time?.season);
  },

  thirsty(G = this.G) {
    for (let i = 0; i < this.fits.length; i++) if (this.needsWater(G, i)) return true;
    return false;
  },

  // Packing settles growth up to the moment of packing; nothing grows while packed.
  onPacked(G) {
    if (!G?.homestead?.property?.farm?.length) return;
    this.write(G, -1, (p, r, now) => { for (const x of p.farm) x.at = now; }, 'farm:pack');
  },

  onUnpacked(G) {
    this._steepCheck = true;
    if (!G?.homestead?.property?.farm?.length) return;
    const now = this.now(G);
    G.homestead.mutate(G, (p) => { for (const x of p.farm || []) x.at = now; }, 'farm:unpack');
  },

  // Pending reference terrain must not count as permission to unfold the cabin; unbuilt planter sites never count.
  steepAt(G, x, z, yaw = 0) {
    if (!this.yard) return 0;
    const terrain = farmTerrain(G);
    if (!terrain) return Infinity;
    const c = Math.cos(yaw || 0);
    const sn = Math.sin(yaw || 0);
    const toWorld = (lx, lz, o) => { o.x = x + lx * c + lz * sn; o.z = z - lx * sn + lz * c; return o; };
    const heightAt = (wx, wz) => terrain.heightAt(wx, wz);
    const fit = {};
    let bad = 0;
    const plots = this.yard.plots;
    for (let i = 0; i < plots.length; i++) {
      if (this.built(G, i) && !plotFit(this.yard.box, plots[i], toWorld, heightAt, fit).ok) bad++;
    }
    return bad;
  },

  // Planter positions follow the cabin; recomputed (and the colliders rebuilt) only when the site moves.
  layout(G) {
    const h = G?.homestead;
    if (!this.yard || !h) return;
    const packed = !!h.packed;
    const s = h.site;
    const terrain = farmTerrain(G);
    const base = G.interior?.baseY?.() ?? terrain?.heightAt(s.x, s.z) ?? 0;
    const key = packed ? 'packed' : !terrain ? 'pending' : `${s.x.toFixed(2)},${s.z.toFixed(2)},${s.yaw || 0},${base.toFixed(3)}|${this.planters(G).join(',')}`;
    if (key === this._key && terrain === this._terrain && terrain?.heightAt === this._heightAt) return;
    this._terrain = terrain;
    this._heightAt = terrain?.heightAt;
    this._key = key;
    this._layoutVersion++;
    this._listKey = '';
    if (!terrain) {
      for (const f of this.fits) f.ok = false;
      G.collision?.group?.('home:farm')?.clear?.();
      G.events?.emit?.('interact:refresh');
      return;
    }
    const toWorld = G.interior?.toWorld
      ? (lx, lz, o) => G.interior.toWorld(lx, lz, o)
      : (lx, lz, o) => { o.x = s.x + lx; o.z = s.z + lz; return o; };
    const heightAt = (x, z) => terrain.heightAt(x, z);
    const box = this.yard.box;
    let bad = 0;
    const items = [];
    for (let i = 0; i < this.yard.plots.length; i++) {
      const f = plotFit(box, this.yard.plots[i], toWorld, heightAt, this.fits[i]);
      if (!this.built(G, i)) continue;
      if (!f.ok) { bad++; continue; }
      items.push({ shape: 'box', x: f.lx, z: f.lz, hw: box.w / 2, hd: box.d / 2, y0: f.lo - base - 0.05, y1: f.hi - base + box.h });
    }
    const group = G.collision?.group?.('home:farm');
    if (group) {
      if (packed) group.clear();
      else { group.setTransform(s.x, base, s.z, 0); group.setItems(items); }
    }
    if (!packed && this._steepCheck) {
      this._steepCheck = false;
      if (bad) G.log?.(G.t('farm.steep', { n: bad }));
    }
    G.events?.emit?.('interact:refresh');
  },

  update(G, dt) {
    this._acc += dt;
    if (this._acc < TICK) return;
    const step = this._acc;
    this._acc = 0;
    if (!this.yard || !G.homestead) return;
    this.layout(G);
    if (G.homestead.packed) { this._target = -1; this._help = null; return; }
    this.tickCatgirl(G, step);
    this.tickHelp(G, step);
    this._slow += step;
    if (this._slow < 1) return;
    this._slow = 0;
    this.tickRain(G);
    this.tickRipe(G);
  },

  tickRain(G) {
    if (!RAIN.has(G.time?.weather)) { this._rainTold = false; return; }
    const wet = (Number(this.yard.wetHours) || 12) * 3600;
    const now = this.now(G);
    let dry = false;
    for (const r of G.homestead.property.farm || []) {
      if (r.crop && this.usable(G, r.slot) && r.wetUntil < now + wet - 3600) dry = true;
    }
    if (!dry) return;
    this.write(G, -1, (p) => {
      for (const r of p.farm) if (r.crop && this.usable(G, r.slot)) r.wetUntil = now + wet;
    }, 'farm:rain');
    G.events?.emit?.('farm:watered', { slot: -1, crop: null, by: 'rain' });
    if (!this._rainTold) {
      this._rainTold = true;
      G.log?.(G.t('farm.rain'));
    }
  },

  tickRipe(G) {
    for (const r of G.homestead.property.farm || []) {
      if (!r.crop || !this.usable(G, r.slot)) continue;
      const key = `${r.slot}:${r.plantedAt}`;
      if (this._told.has(key) || this.stage(G, r.slot) < 4) continue;
      this._told.add(key);
      const crop = this.crop(r.crop);
      G.log?.(G.t('farm.ripe', { name: this.itemName(G, crop?.produce) }));
      G.events?.emit?.('farm:ripe', { slot: r.slot, crop: r.crop });
    }
  },

  // Is she out on a farm activity she may act on (on her own, or asked by the owner in avatar mode)?
  catgirlFarming(G) {
    const cat = G?.catgirl;
    if (!cat?.activity?.farm || cat.trip || G.homestead?.packed) return false;
    return G.mode !== 'avatar' || !!cat.asked;
  },

  midX() {
    const p = this.yard?.plots || [];
    let lo = Infinity;
    let hi = -Infinity;
    for (let i = 0; i < p.length; i++) { lo = Math.min(lo, p[i].x); hi = Math.max(hi, p[i].x); }
    return p.length ? (lo + hi) / 2 : 0;
  },

  pickTarget(G) {
    const a = getActor(G, 'catgirl');
    let best = -1;
    let bestD = Infinity;
    for (let i = 0; i < this.fits.length; i++) {
      if (!this.needsWater(G, i)) continue;
      const d = Math.hypot(this.fits[i].x - a.x, this.fits[i].z - a.z);
      if (d < bestD) { bestD = d; best = i; }
    }
    this._target = best;
    this._waterT = 0;
    return best;
  },

  // Where she should stand: in front of the planter she is watering, or beside the beds when all are done.
  catgirlSpot(G = this.G) {
    if (!this.yard || !this.catgirlFarming(G)) return null;
    if (this._target < 0 || !this.needsWater(G, this._target)) this.pickTarget(G);
    const box = this.yard.box;
    let lx;
    let lz;
    if (this._target >= 0) {
      return this.standAt(G, this._target, this._spot);
    } else {
      let any = false;
      for (const r of G.homestead.property.farm || []) if (r.crop && this.usable(G, r.slot)) any = true;
      if (!any) return null;
      // Just in front of the front-most planter in use.
      let front = -Infinity;
      for (let i = 0; i < this.yard.plots.length; i++) if (this.usable(G, i)) front = Math.max(front, this.yard.plots[i].z);
      lx = this.midX();
      lz = front + box.d / 2 + 1.2;
    }
    const w = G.interior?.toWorld ? G.interior.toWorld(lx, lz, this._p) : { x: G.homestead.site.x + lx, z: G.homestead.site.z + lz };
    this._spot.x = w.x;
    this._spot.z = w.z;
    return this._spot;
  },

  // In the aisle between the two columns, beside the planter (open yard, clear of the cabin wall).
  // `front` puts her just in front of the planter instead (cheering on the owner who works the aisle side).
  standAt(G, slot, out, front = false) {
    const box = this.yard.box;
    const plot = this.yard.plots[slot];
    const side = plot.x >= this.midX() ? -1 : 1;
    const lx = front ? plot.x : plot.x + side * (box.w / 2 + (Number(this.yard.stand) || 0.45));
    const lz = front ? plot.z + box.d / 2 + 0.4 : plot.z;
    const w = G.interior?.toWorld ? G.interior.toWorld(lx, lz, this._p) : { x: G.homestead.site.x + lx, z: G.homestead.site.z + lz };
    out.x = w.x;
    out.z = w.z;
    out.floor = null;
    return out;
  },

  helpCfg() {
    return { ...HELP, ...(this.yard?.help && typeof this.yard.help === 'object' ? this.yard.help : {}) };
  },

  // She may come and help: avatar mode, following, in normal form, close by and not busy with something asked.
  canHelp(G) {
    const cat = G?.catgirl;
    const comp = G?.companion;
    if (G?.mode !== 'avatar' || !cat || !comp || G.homestead?.packed) return false;
    if (comp.command !== 'follow' || comp.form === 'qpet' || cat.trip || cat.tripAt || cat.asked) return false;
    if (G.furniture?.claims?.catgirl) return false;
    const a = getActor(G, 'catgirl');
    const o = getActor(G, 'owner');
    if (!a || !o || a.floor === '2F') return false;
    return Math.hypot(a.x - o.x, a.z - o.z) <= this.helpCfg().reach;
  },

  // Another planter that needs the same work (nearest to the one the owner just worked), or -1.
  helpTarget(G, kind, from) {
    const near = this.fits[from] || this.fits[0];
    let best = -1;
    let bestD = Infinity;
    for (let i = 0; i < this.fits.length; i++) {
      if (i === from || !this.usable(G, i) || !this.wants(G, kind, i)) continue;
      const d = near ? Math.hypot(this.fits[i].x - near.x, this.fits[i].z - near.z) : i;
      if (d < bestD) { bestD = d; best = i; }
    }
    return best;
  },

  wants(G, kind, slot) {
    const v = this.view(G, slot);
    const crop = this.crop(v.crop);
    if (kind === 'water') return this.needsWater(G, slot);
    if (kind === 'harvest') return !!crop && stageOf(v, crop) >= 4;
    if (kind === 'plant') return !crop && !!pickSeed(this.crops, (id) => G.economy?.count?.(id) || 0, G.time?.season, this._seed).crop;
    return false;
  },

  // Called after the owner worked a planter: she takes the next one, or stands by and cheers.
  startHelp(G, kind, slot) {
    if (!this.canHelp(G)) return null;
    const cfg = this.helpCfg();
    const target = HELP_KINDS.has(kind) ? this.helpTarget(G, kind, slot) : -1;
    if (this._help && this._help.kind === kind && !this._help.cheer && target >= 0) return this._help;
    this._help = target >= 0
      ? { kind, slot: target, from: slot, t: 0, left: cfg.wait, done: 0, cheer: false }
      : { kind, slot, from: slot, t: 0, left: cfg.wait, done: 0, cheer: true };
    G.events?.emit?.('farm:help', { kind, slot: this._help.slot, cheer: this._help.cheer });
    return this._help;
  },

  helping(G = this.G) {
    return !!this._help && G?.mode === 'avatar';
  },

  // World point she walks to while helping, or null.
  helpSpot(G = this.G) {
    const h = this._help;
    if (!h || !this.yard || G?.mode !== 'avatar' || G.homestead?.packed || !this.fits[h.slot]) return null;
    return this.standAt(G, h.slot, this._helpSpot, h.cheer);
  },

  tickHelp(G, step) {
    const h = this._help;
    if (!h) return;
    if (G.mode !== 'avatar' || G.companion?.command !== 'follow' || G.catgirl?.asked || G.companion?.form === 'qpet') { this._help = null; return; }
    const cfg = this.helpCfg();
    const spot = this.helpSpot(G);
    if (!spot) { this._help = null; return; }
    const a = getActor(G, 'catgirl');
    if (Math.hypot(a.x - spot.x, a.z - spot.z) > 0.7) {
      h.left -= step;
      if (h.left <= 0) this._help = null;
      return;
    }
    h.t += step;
    if (h.cheer) {
      if (h.t < cfg.cheer) return;
      this._help = null;
      this.together(G, h.kind);
      return;
    }
    if (h.t < cfg.time) return;
    let ok = false;
    if (this.wants(G, h.kind, h.slot)) {
      if (h.kind === 'water') ok = this.water(G, h.slot, 'helper').ok;
      else if (h.kind === 'harvest') ok = this.harvest(G, h.slot, 'catgirl').ok;
      else if (h.kind === 'plant') ok = this.plant(G, h.slot, 'catgirl').ok;
    }
    if (ok) {
      h.done++;
      this.together(G, h.kind);
    }
    const next = h.done < cfg.max ? this.helpTarget(G, h.kind, h.slot) : -1;
    if (next < 0) { this._help = null; return; }
    h.slot = next;
    h.t = 0;
    h.left = cfg.wait;
  },

  // Working the yard side by side: a small lift for her and a line in the journal, at most every few game hours.
  together(G, kind) {
    const now = this.now(G);
    const gap = (Number(this.helpCfg().gapHours) || 0) * 3600;
    if (now - this._togetherAt < gap) return false;
    this._togetherAt = now;
    const cat = G.catgirl;
    if (cat?.needs) {
      const clamp = (v) => (cat.clamp ? cat.clamp(v) : Math.max(0, Math.min(100, v)));
      cat.needs.mood = clamp(cat.needs.mood + 4);
      cat.needs.social = clamp(cat.needs.social + 4);
      if (cat.relationship) cat.relationship.intimacy = clamp(cat.relationship.intimacy + 1);
      cat.checkStage?.(G);
    }
    this._togetherLine = (this._togetherLine + 1) % 3;
    const line = G.t(`farm.together.${this._togetherLine + 1}`);
    G.log?.(line);
    reportHostEvent('together', line, ['home', 'farm']);
    G.events?.emit?.('farm:together', { kind });
    return true;
  },

  tickCatgirl(G, step) {
    if (!this.catgirlFarming(G)) { this._target = -1; this._waterT = 0; return; }
    const spot = this.catgirlSpot(G);
    if (!spot || this._target < 0) return;
    const a = getActor(G, 'catgirl');
    if (Math.hypot(a.x - spot.x, a.z - spot.z) > 0.6) { this._waterT = 0; return; }
    this._waterT += step;
    if (this._waterT < WATER_TIME) return;
    const slot = this._target;
    this._target = -1;
    this._waterT = 0;
    this.water(G, slot, 'catgirl');
  },

  // One prompt per usable planter; labels and checks read the plot live.
  interactables(G) {
    if (G) this.G = G;
    const key = `${this._key}|${this.fits.length}`;
    if (key === this._listKey) return this._list;
    this._listKey = key;
    const list = [];
    for (let i = 0; i < this.fits.length; i++) {
      if (!this.fits[i].ok || !this.built(this.G, i)) continue;
      const slot = i;
      const loc = { space: 'world', floor: null, x: 0, z: 0 };
      const label = { key: 'farm.empty', params: { name: '' } };
      const deny = { ok: false, reasonKey: 'farm.noSeed', params: { season: '' } };
      list.push({
        id: `farm:${slot}`,
        kind: 'farm',
        radius: Number(this.yard?.reach) || 1.4,
        priority: 15,
        modes: ['avatar'],
        where: (g) => {
          const game = g || this.G;
          if (!this.usable(game, slot) || game?.player?.using) return null;
          loc.x = this.fits[slot].x;
          loc.z = this.fits[slot].z;
          return loc;
        },
        label: (g) => this.labelFor(g || this.G, slot, label),
        canUse: (g) => this.checkFor(g || this.G, slot, deny),
        use: (g) => this.actOn(g || this.G, slot),
      });
    }
    if (this.nextSite(this.G) >= 0) list.push(this.buildInteractable());
    this._list = list;
    return list;
  },

  // The next build site: shows stakes in the yard and builds a planter from fiber and wood.
  buildInteractable() {
    const loc = { space: 'world', floor: null, x: 0, z: 0 };
    const label = { key: 'farm.build', params: { cost: '' } };
    const deny = { ok: false, reasonKey: 'farm.buildShort', params: { need: '' } };
    return {
      id: 'farm:build',
      kind: 'farm',
      radius: Number(this.yard?.reach) || 1.4,
      priority: 15,
      modes: ['avatar'],
      where: (g) => {
        const game = g || this.G;
        const slot = this.nextSite(game);
        if (slot < 0 || game?.player?.using) return null;
        loc.x = this.fits[slot].x;
        loc.z = this.fits[slot].z;
        return loc;
      },
      label: (g) => {
        label.params.cost = this.listText(g || this.G, this.buildCost());
        return label;
      },
      canUse: (g) => {
        const short = this.shortFor(g || this.G);
        if (!short.length) return OK;
        deny.params.need = this.listText(g || this.G, short);
        return deny;
      },
      use: (g) => this.build(g || this.G).ok,
    };
  },

  labelFor(G, slot, out) {
    const v = this.view(G, slot);
    const crop = this.crop(v.crop);
    if (!crop) {
      const pick = pickSeed(this.crops, (id) => G.economy?.count?.(id) || 0, G.time?.season, this._seed);
      out.key = pick.crop ? 'farm.plant' : 'farm.empty';
      out.params.name = pick.crop ? this.itemName(G, pick.crop.seed) : '';
      return out;
    }
    out.params.name = this.itemName(G, crop.produce);
    if (stageOf(v, crop) >= 4) out.key = 'farm.harvest';
    else if (!inSeason(crop, G.time?.season)) out.key = 'farm.resting';
    else if (v.wetUntil <= this.now(G)) out.key = 'farm.water';
    else if (this.canMulch(G, slot)) out.key = 'farm.mulch';
    else out.key = v.mulch ? 'farm.growingMulch' : 'farm.growing';
    return out;
  },

  checkFor(G, slot, deny) {
    const v = this.view(G, slot);
    const crop = this.crop(v.crop);
    if (crop) {
      if (stageOf(v, crop) >= 4) return OK;
      return this.needsWater(G, slot) || this.canMulch(G, slot) ? OK : IDLE;
    }
    const pick = pickSeed(this.crops, (id) => G.economy?.count?.(id) || 0, G.time?.season, this._seed);
    if (pick.crop) return OK;
    deny.reasonKey = pick.held ? 'farm.offSeason' : 'farm.noSeed';
    deny.params.season = G.t?.(`season.${G.time?.season}`) || '';
    return deny;
  },

  actOn(G, slot) {
    const v = this.view(G, slot);
    const crop = this.crop(v.crop);
    let kind = 'water';
    if (!crop) kind = 'plant';
    else if (stageOf(v, crop) >= 4) kind = 'harvest';
    else if (!this.needsWater(G, slot) && this.canMulch(G, slot)) kind = 'mulch';
    const ok = kind === 'plant' ? this.plant(G, slot).ok
      : kind === 'harvest' ? this.harvest(G, slot).ok
        : kind === 'mulch' ? this.mulch(G, slot).ok
          : this.water(G, slot, 'owner').ok;
    if (ok) this.startHelp(G, kind, slot);
    return ok;
  },

  // A packet of seeds she may bring back from a walk: one that can be sown this season.
  wildSeed(G = this.G) {
    const pool = this.crops.filter((c) => inSeason(c, G?.time?.season));
    return pool.length ? pool[Math.floor(Math.random() * pool.length)].seed : null;
  },
};
