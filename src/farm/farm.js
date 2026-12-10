// Yard farm: planter plots beside the cabin, planting, watering, harvest, rain and the catgirl's watering round.
import { getActor } from '../core/actors.js';
import { emptyPlot, settlePlot, stageOf, pickSeed, plotFit, inSeason, RAIN } from './grow.js';
import { farmTerrain } from './terrain.js';

const OK = { ok: true };
const IDLE = { ok: false };
const WATER_TIME = 2.5;          // real seconds she stands at a planter before it counts as watered
const TICK = 0.25;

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
    settlePlot(v, this.crop(v.crop), this.now(G), this.seasonAt(G), !!G?.homestead?.packed);
    return v;
  },

  stage(G, slot) {
    const v = this.view(G, slot);
    return stageOf(v, this.crop(v.crop));
  },

  usable(G, slot) {
    return !!this.fits[slot]?.ok && !G?.homestead?.packed;
  },

  // Every write settles all plots to now first, then applies fn to the draft row of a slot.
  write(G, slot, fn, reason = 'farm') {
    const h = G?.homestead;
    if (!h?.mutate) return false;
    const now = this.now(G);
    const season = this.seasonAt(G);
    return h.mutate(G, (p) => {
      if (!Array.isArray(p.farm)) p.farm = [];
      for (const r of p.farm) settlePlot(r, this.crop(r.crop), now, season, false);
      let r = p.farm.find((x) => x.slot === slot);
      if (!r && slot >= 0) { r = emptyPlot(slot); r.at = now; p.farm.push(r); p.farm.sort((a, b) => a.slot - b.slot); }
      return fn(p, r, now);
    }, reason);
  },

  itemName(G, id) {
    return G?.city?.item?.(id)?.name || id;
  },

  plant(G, slot) {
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
    G.log?.(G.t('farm.planted', { name: this.itemName(G, crop.produce) }));
    G.events?.emit?.('farm:planted', { slot, crop: crop.id });
    return { ok: true, crop: crop.id };
  },

  water(G, slot, by = 'owner') {
    const v = this.view(G, slot);
    if (!v.crop || !this.usable(G, slot)) return { ok: false };
    const wet = (Number(this.yard?.wetHours) || 12) * 3600;
    this.write(G, slot, (p, r, now) => { r.wetUntil = now + wet; }, 'farm:water');
    const name = this.itemName(G, this.crop(v.crop)?.produce);
    if (by === 'owner') G.log?.(G.t('farm.watered', { name }));
    else if (by === 'catgirl') G.log?.(G.t('farm.catWatered', { name }));
    G.events?.emit?.('farm:watered', { slot, crop: v.crop, by });
    return { ok: true };
  },

  harvest(G, slot) {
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
    G.log?.(G.t('farm.harvested', { name: this.itemName(G, crop.produce), n }));
    G.events?.emit?.('farm:harvested', { slot, crop: crop.id, item: crop.produce, n });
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

  // Pending reference terrain must not count as permission to unfold the cabin.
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
    for (const plot of this.yard.plots) if (!plotFit(this.yard.box, plot, toWorld, heightAt, fit).ok) bad++;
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
    const key = packed ? 'packed' : !terrain ? 'pending' : `${s.x.toFixed(2)},${s.z.toFixed(2)},${s.yaw || 0},${base.toFixed(3)}`;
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
    if (G.homestead.packed) { this._target = -1; return; }
    this.tickCatgirl(G, step);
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
      if (r.crop && this.fits[r.slot]?.ok && r.wetUntil < now + wet - 3600) dry = true;
    }
    if (!dry) return;
    this.write(G, -1, (p) => {
      for (const r of p.farm) if (r.crop && this.fits[r.slot]?.ok) r.wetUntil = now + wet;
    }, 'farm:rain');
    G.events?.emit?.('farm:watered', { slot: -1, crop: null, by: 'rain' });
    if (!this._rainTold) {
      this._rainTold = true;
      G.log?.(G.t('farm.rain'));
    }
  },

  tickRipe(G) {
    for (const r of G.homestead.property.farm || []) {
      if (!r.crop || !this.fits[r.slot]?.ok) continue;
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
      // In the aisle between the two columns, beside the planter (open yard, clear of the cabin wall).
      const plot = this.yard.plots[this._target];
      const side = plot.x >= this.midX() ? -1 : 1;
      lx = plot.x + side * (box.w / 2 + (Number(this.yard.stand) || 0.45));
      lz = plot.z;
    } else {
      let any = false;
      for (const r of G.homestead.property.farm || []) if (r.crop && this.fits[r.slot]?.ok) any = true;
      if (!any) return null;
      const last = this.yard.plots[this.yard.plots.length - 1];
      lx = (this.yard.plots[0].x + last.x) / 2;
      lz = last.z + box.d / 2 + 1.2;
    }
    const w = G.interior?.toWorld ? G.interior.toWorld(lx, lz, this._p) : { x: G.homestead.site.x + lx, z: G.homestead.site.z + lz };
    this._spot.x = w.x;
    this._spot.z = w.z;
    return this._spot;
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
      if (!this.fits[i].ok) continue;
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
    this._list = list;
    return list;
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
    else if (v.wetUntil > this.now(G)) out.key = 'farm.growing';
    else out.key = 'farm.water';
    return out;
  },

  checkFor(G, slot, deny) {
    const v = this.view(G, slot);
    const crop = this.crop(v.crop);
    if (crop) {
      if (stageOf(v, crop) >= 4) return OK;
      return this.needsWater(G, slot) ? OK : IDLE;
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
    if (!crop) return this.plant(G, slot).ok;
    if (stageOf(v, crop) >= 4) return this.harvest(G, slot).ok;
    return this.water(G, slot, 'owner').ok;
  },

  // A packet of seeds she may bring back from a walk: one that can be sown this season.
  wildSeed(G = this.G) {
    const pool = this.crops.filter((c) => inSeason(c, G?.time?.season));
    return pool.length ? pool[Math.floor(Math.random() * pool.length)].seed : null;
  },
};
