// Catgirl needs, mood, ideas and autonomous activity choice.
import { localizeRecords } from '../core/i18n.js';
import { anchorOf } from '../world/locations.js';
import { getActor } from '../core/actors.js';
import { reportHostEvent } from '../plugin/host-events.js';

const NEED_KEYS = ['hunger', 'energy', 'mood', 'hygiene', 'social'];
import { pickCandidate } from './wishes.js';

export const catgirlSystem = {
  name: 'catgirl',
  activities: [],
  needs: { hunger: 70, energy: 80, mood: 70, hygiene: 80, social: 60 },
  mood: { happy: 50, calm: 60, excited: 30, lonely: 20, tired: 20 },
  activity: null,
  activityUntil: 0,
  location: 'home_living',
  ideas: [],
  relationship: { trust: 10, intimacy: 5 },
  recent: [],
  trip: null,
  tripAt: null,
  tripPhase: '',
  tripUntil: 0,
  _acc: 0,
  _decide: 4,
  _stage: undefined,
  _idea: 45,
  idea: null,
  together: null,
  seenFurniture: [],
  wishes: [],
  wishPool: [],
  _wishedAt: -Infinity,

  async init(G) {
    const res = await fetch('data/catgirl/activities.json');
    if (!res.ok) throw new Error(`activities.json: ${res.status}`);
    this.activities = localizeRecords(G, await res.json(), 'activity');
    const wishes = await fetch('data/catgirl/wishes.json');
    if (!wishes.ok) throw new Error(`wishes.json: ${wishes.status}`);
    this.wishPool = await wishes.json();
    this.wishes = [];
    this._wishedAt = -Infinity;
    const saved = G.state?.catgirl;
    if (saved) {
      for (const k of NEED_KEYS) this.needs[k] = this.clamp(saved.needs?.[k] ?? this.needs[k]);
      for (const k of Object.keys(this.mood)) this.mood[k] = this.clamp(saved.mood?.[k] ?? this.mood[k]);
      this.activity = saved.activity || null;
      this.activityUntil = Number(saved.activityUntil) || 0;
      this.location = saved.location || 'home_living';
      this.ideas = Array.isArray(saved.ideas) ? saved.ideas : [];
      for (const k of Object.keys(this.relationship)) {
        this.relationship[k] = this.clamp(saved.relationship?.[k] ?? this.relationship[k]);
      }
      this.recent = Array.isArray(saved.recent) ? saved.recent : [];
      this._wetAt = Number(saved.wetAt) || 0;
      this.seenFurniture = Array.isArray(saved.seenFurniture) ? saved.seenFurniture.slice(0, 64) : [];
      this.wishes = Array.isArray(saved.wishes) ? saved.wishes.filter((x) => typeof x === 'string').slice(0, 8) : [];
      this._wishedAt = Number.isFinite(saved.wishedAt) ? saved.wishedAt : -Infinity;
    }
    if (this.activity?.id) this.activity = this.activities.find((a) => a.id === this.activity.id) || null;
    this.shopping = null;
    this.cafeShift = null;
    if (['shop', 'cafe'].includes(this.activity?.id)) this.stop();
    this._stage = this.relationshipStage();
    const site = G.state?.homestead?.site;
    this.homeSite = Number.isFinite(site?.x) && Number.isFinite(site?.z)
      ? { x: site.x, z: site.z }
      : (this.homeSite || { x: 300, z: 292 });
    this.trip = null;
    this.tripAt = null;
    this.tripPhase = '';
    this.tripUntil = 0;
    this._idea = 45;
    this.idea = null;
    this.together = null;
    G.catgirl = this;
    this._G = G;
    G.commands?.register('catgirl.pet', () => this.pet(G), { owner: 'catgirl' });
    G.commands?.register('catgirl.request', (payload = {}) => this.request(G, payload.activity), { owner: 'catgirl' });
    G.commands?.register('catgirl.guide', () => this.guide(G), { owner: 'catgirl' });
    G.events.on('mode:changed', () => { if (this.shopping) this.stop(); });
    G.events.on('time:jump', ({ seconds }) => this.catchUp(G, seconds));
    G.events.on('economy:use', ({ id, kind }) => { if (kind === 'food' && id) this.completeEvent(G, 'eat', id); });
    G.events.on('farm:together', () => this.completeEvent(G, 'garden'));
    G.events.on('furniture:placed', ({ id } = {}) => this.fulfilWish(G, id) || this.noticeFurniture(G, id));
    G.events.on('home:exited', ({ id } = {}) => { if (id === 'owner') this._ownerLeftAt = G.time?.now ?? 0; });
    G.events.on('home:entered', ({ id } = {}) => { if (id === 'owner') this.welcomeHome(G); });
    if (!this.activity || (G.time?.now ?? 0) >= this.activityUntil) this.choose(G);
  },

  moveHome(G, site) {
    if (!Number.isFinite(site?.x) || !Number.isFinite(site?.z)) return;
    this.homeSite = { x: site.x, z: site.z };
    G.events.emit('catgirl:homeMoved', { x: site.x, z: site.z });
  },

  clamp(v) {
    return Math.max(0, Math.min(100, Number(v) || 0));
  },

  guideSpot(world, area) {
    const step = Math.max(6, (area.r || 40) / 6);
    for (let ring = 0; ring <= 6; ring++) {
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        const x = area.x + Math.cos(a) * step * ring;
        const z = area.z + Math.sin(a) * step * ring;
        if (world.inBounds && !world.inBounds(x, z)) continue;
        if (world.isWater?.(x, z)) continue;
        const h = world.heightAt?.(x, z) ?? 0;
        if (Math.abs((world.heightAt?.(x + 4, z) ?? 0) - h) > 2) continue;
        return { x, z };
      }
    }
    return null;
  },

  guide(G) {
    const world = G.world;
    if (!world?.discoveries?.length) return { ok: false, reply: G.t('reply.guideNone') };
    if (G.mode === 'avatar') return { ok: false, reply: G.t('reply.guideAvatar') };
    const left = world.discoveries.filter((d) => !world.discovered?.has(d.id));
    if (!left.length) return { ok: false, reply: G.t('reply.guideAll') };
    const here = G.companion ? getActor(G, 'catgirl') : this.position();
    let best = null;
    for (const entry of left) {
      const area = (world.data?.regions || []).find((r) => r.id === entry.id);
      const spot = area ? this.guideSpot(world, area) : null;
      if (!spot) continue;
      const d = Math.hypot(spot.x - here.x, spot.z - here.z);
      if (d < 30) continue;
      if (!best || d < best.d) best = { id: entry.id, name: entry.name, x: spot.x, z: spot.z, d };
    }
    if (!best) return { ok: false, reply: G.t('reply.guideNone') };
    if (this.shopping || this.cafeShift) this.stop();
    this.trip = { id: best.id, name: best.name, x: best.x, z: best.z };
    this.tripAt = { x: here.x, z: here.z };
    this.tripPhase = 'out';
    this.activity = null;
    G.log(G.t('log.guideStart', { name: best.name }));
    G.events.emit('catgirl:guide', { id: best.id, name: best.name, x: best.x, z: best.z });
    return { ok: true, reply: G.t('reply.guideOk', { name: best.name }) };
  },

  cancelGuide(G, notify = false) {
    if (!this.trip) return false;
    this.trip = null;
    this.tripAt = null;
    this.tripPhase = '';
    this.tripUntil = 0;
    if (notify) G.log(G.t('log.guideStop'));
    return true;
  },

  stepGuide(G, dt) {
    if (!this.trip || !this.tripAt || G.titleOpen || G.shopOpen) return;
    const g = this.trip;
    const now = G.time?.now ?? 0;
    if (this.tripPhase === 'stay') {
      if (now < this.tripUntil) return;
      this.tripPhase = 'back';
      G.log(G.t('log.guideHome'));
    }
    const home = G.homestead?.site || this.homeSite || { x: 300, z: 292 };
    const target = this.tripPhase === 'back' ? { x: home.x, z: home.z + 14 } : g;
    const dx = target.x - this.tripAt.x;
    const dz = target.z - this.tripAt.z;
    const dist = Math.hypot(dx, dz);
    if (dist > 4) {
      const stepLen = Math.min(dist, 7 * dt);
      this.tripAt = { x: this.tripAt.x + (dx / dist) * stepLen, z: this.tripAt.z + (dz / dist) * stepLen };
      return;
    }
    if (this.tripPhase === 'back') {
      this.cancelGuide(G);
      this.location = 'home_living';
      this.choose(G, true);
      return;
    }
    this.tripPhase = 'stay';
    this.tripUntil = now + 180;
    this.needs.mood = this.clamp(this.needs.mood + 4);
    this.relationship.intimacy = this.clamp(this.relationship.intimacy + 0.5);
    G.log(G.t('log.guideArrive', { name: g.name }));
    G.events.emit('catgirl:guideArrived', { id: g.id, name: g.name, x: g.x, z: g.z });
  },

  stepCafe(G) {
    const shift = this.cafeShift;
    if (!shift || G.titleOpen || G.time.muted || globalThis.document?.hidden) return;
    if (shift.day !== G.time.day || G.time.now >= this.activityUntil || !G.city.cafeOpen(G)) {
      G.log(G.t('cafe.interrupted'));
      this.stop();
      return;
    }
    const cafe = G.city.cafe;
    const cat = getActor(G, 'catgirl');
    const target = shift.phase === 'walk' || shift.phase === 'cook' ? cafe.kitchen : cafe.table;
    if (cat.space !== 'world' || Math.hypot(cat.x - target.x, cat.z - target.z) > 0.8) return;
    const now = G.time.now;
    if (shift.phase === 'walk') {
      const menu = G.city.menu(G).filter(r => G.city.canSupply(G, r));
      if (!menu.length) { this.stop(); return; }
      shift.dish = menu[(shift.day - 1) % menu.length].id;
      shift.phase = 'cook';
      shift.until = now + cafe.cookSeconds;
      G.log(G.t('cafe.cook', { name: G.t(`dessert.${shift.dish}`) }));
    } else if (shift.phase === 'carry') {
      shift.phase = 'serve';
      shift.until = now + cafe.serveSeconds;
      G.log(G.t('cafe.serve', { name: G.t(`dessert.${shift.dish}`) }));
    } else if (now >= shift.until && shift.phase === 'cook') {
      if (G.ui?.shopId === 'cafe') G.ui.closeShop();
      if (!G.city.canSupply(G, G.city.menu(G).find(r => r.id === shift.dish))) { G.log(G.t('cafe.empty')); this.stop(); return; }
      shift.phase = 'carry';
      G.log(G.t('cafe.carry'));
    } else if (now >= shift.until && shift.phase === 'serve') {
      if (!G.economy.settleCafe(G, shift)) G.log(G.t('cafe.interrupted'));
      this.stop();
    }
  },

  stepShopping(G) {
    const plan = this.shopping;
    const wallet = G.economy;
    if (!plan) {
      if (wallet?.parcel) wallet.deliverParcel?.(G);
      return;
    }
    if (G.mode !== 'observation' || G.homestead?.packed || this.activity?.id !== 'shop' || G.time.now >= this.activityUntil) {
      this.stop();
      return;
    }
    if (G.titleOpen || G.time.muted || globalThis.document?.hidden) return;
    const cat = getActor(G, 'catgirl');
    if (wallet?.parcel) {
      const home = anchorOf('home_living', this.homeSite, plan.home);
      if (Math.hypot(cat.x - home.x, cat.z - home.z) <= 2 && (!G.interior?.locate || cat.space === 'home')) {
        this.stop(true, true);
      }
      return;
    }
    const { shop, id } = plan;
    if (!G.city?.isOpen?.(shop, G) || !G.city.remaining(shop, id)) {
      if (plan.wish && G.city?.isOpen?.(shop, G)) wallet.noteShortage(G, id);
      this.stop();
      return;
    }
    if (cat.space !== 'world' || Math.hypot(cat.x - shop.x, cat.z - shop.z) > 5) return;
    if (!wallet?.payAtShop?.(G, shop, id)) return this.stop();
    this.location = 'home_living';
  },

  update(G, dt) {
    this.stepGuide(G, dt);
    this._acc += dt;
    if (this._acc < 1) return;
    const step = this._acc;
    this._acc = 0;
    this.decay(step, this.homeComfort(G));
    this.checkWeather(G);
    this.stepCafe(G);
    this.stepShopping(G);
    const now = G.time?.now ?? 0;
    if (this.activity && now >= this.activityUntil) this.finish(G);
    if (!this.trip && (!this.activity || now >= this.activityUntil)) {
      this._decide -= 1;
      if (this._decide <= 0) { this._decide = 8; this.choose(G); }
    }
    this.checkStage(G);
    this.tickIdea(G, step);
    this.syncUse(G);
  },

  // Reserves (or lets go of) the furniture her current activity uses; companion walks her there.
  syncUse(G) {
    const F = G?.furniture;
    if (!F?.claim) return;
    const cur = F.claims.catgirl;
    if (cur?.reason === 'share') return;
    const want = this.activity?.use && !this.trip && (G.mode !== 'avatar' || this.asked) && !G.homestead?.packed
      ? this.activity.use : null;
    if (!want) {
      if (cur) F.release(G, 'catgirl');
      return;
    }
    if (cur && cur.type === want) return;
    F.claim(G, 'catgirl', want, getActor(G, 'catgirl'));
  },

  catchUp(G, seconds) {
    if (!Number.isFinite(seconds) || seconds <= 0) return;
    if (this.shopping || this.cafeShift) this.stop();
    this.decay(seconds, this.homeComfort(G));
    if (this.activity && (G.time?.now ?? 0) >= this.activityUntil) this.finish(G, true);
    if (!this.trip && !this.activity) this.choose(G, true);
  },

  // 0–1: how much a cosy home slows her mood dropping, only while she is in it.
  homeComfort(G) {
    if (!G?.furniture?.coziness || G.homestead?.packed) return 0;
    if (getActor(G, 'catgirl')?.space !== 'home') return 0;
    return G.furniture.coziness(G) / 100;
  },

  decay(dt, comfort = 0) {
    this.needs.hunger -= 0.0016 * dt;
    this.needs.energy -= 0.0012 * dt;
    this.needs.mood -= 0.0008 * dt * (1 - 0.8 * Math.max(0, Math.min(1, comfort)));
    this.needs.hygiene -= 0.0009 * dt;
    this.needs.social -= 0.0007 * dt;
    for (const k of NEED_KEYS) this.needs[k] = Math.max(0, Math.min(100, this.needs[k]));
  },

  score(activity, G) {
    let s = activity.base || 0;
    const n = activity.needs || {};
    const band = G.time?.band || 'afternoon';
    const tags = activity.tags || [];
    const bandTag = { morning: 'morning', forenoon: 'day', noon: 'day', afternoon: 'day', evening: 'evening', night: 'night' }[band];
    if (n.hunger) s += n.hunger * (1 - this.needs.hunger / 100);
    if (n.energy) s += n.energy > 0 ? n.energy * (1 - this.needs.energy / 100) : 1;
    if (n.mood) s += n.mood * (1 - this.needs.mood / 100);
    if (n.hygiene) s += n.hygiene * (1 - this.needs.hygiene / 100);
    if (n.social) s += n.social * (1 - this.needs.social / 100);
    if (bandTag && tags.includes(bandTag)) s += 8;
    if (tags.includes('night') && band !== 'night') s -= 18;
    if (tags.includes('evening') && band !== 'evening' && band !== 'night') s -= 6;
    if (tags.includes('morning') && band !== 'morning') s -= 20;
    if (tags.includes('day') && band === 'night') s -= 10;
    if (activity.id === 'sleep' && band === 'night') s += 12;
    if (activity.id === 'sleep' && band !== 'night' && this.needs.energy > 35) s -= 25;
    if (this.needs.hunger < 25 && (n.hunger || 0) >= 20) s += 12;
    const season = G.time?.season || 'spring';
    // Dry planters in the yard make watering worth it whatever the season says.
    const farmCall = activity.farm && !G.homestead?.packed && G.farm?.thirsty?.(G);
    if (farmCall) s += 16;
    else if (activity.seasons && !activity.seasons.includes(season)) s -= 14;
    // Lawn pastimes need the cabin's yard to be there.
    if (activity.yard && G.homestead?.packed) s -= 30;
    const weather = G.time?.weather;
    const outdoor = tags.includes('outdoor');
    if (activity.weather) s += activity.weather.includes(weather) ? 12 : -16;
    if (outdoor && ['drizzle', 'rain', 'storm'].includes(weather)) s -= weather === 'storm' ? 18 : 8;
    if (outdoor && ['snow', 'blizzard'].includes(weather)) s -= weather === 'blizzard' ? 22 : 14;
    if (outdoor && weather === 'fog') s -= 5;
    if (outdoor && (weather === 'wind' || weather === 'storm' || weather === 'blizzard')) s -= weather === 'wind' ? 2 : 8;
    if (outdoor && weather === 'overcast' && tags.includes('day')) s -= 2;
    if (outdoor && this._wetAt && (G.time?.now ?? 0) - this._wetAt < 1800) s -= 30;
    if (activity.id === this.recent[this.recent.length - 1]?.id) s -= 4;
    // Activities that need a piece of furniture are unlikely without it (sleeping and eating still happen).
    if (activity.use && G.furniture?.has && !G.homestead?.packed && !G.furniture.has(G, activity.use)) {
      s -= activity.use === 'sleep' || activity.use === 'eat' ? 6 : 30;
    }
    return s + Math.random() * 1.5;
  },

  choose(G, silent = false) {
    if (!this.activities.length) return;
    const plan = !silent && !G.titleOpen && !G.time?.muted && G.city?.shoppingPlan?.(G, this.needs);
    if (!plan && !silent && !G.titleOpen && !G.time?.muted && !globalThis.document?.hidden && G.city?.cafePlan?.(G, this.needs)) {
      const work = this.activities.find(a => a.id === 'cafe');
      if (work && this.start(G, work)) return;
    }
    const lastId = this.recent[this.recent.length - 1]?.id;
    let best = null;
    let bestScore = -Infinity;
    let fallback = null;
    let fallbackScore = -Infinity;
    for (const a of this.activities) {
      if (a.id === 'cafe' || (a.id === 'shop' && !plan)) continue;
      const s = this.score(a, G) + (a.id === 'shop' ? (plan.wish ? 45 : 10) + (100 - this.needs.hunger) * 0.28 : 0);
      if (s > fallbackScore) { fallbackScore = s; fallback = a; }
      if (a.id === lastId && this.activities.length > 1) continue;
      if (s > bestScore) { bestScore = s; best = a; }
    }
    const pick = best || fallback;
    if (pick) this.start(G, pick, silent, plan);
  },

  start(G, activity, silent = false, plan = null) {
    if (this.shopping || this.cafeShift) this.stop();
    if (activity.id === 'cafe') {
      if (silent || !G.city?.cafePlan?.(G, this.needs)) return false;
      this.cafeShift = { day: G.time.day, phase: 'walk', until: 0, visited: false };
      G.log(G.t('cafe.leaving'));
    }
    if (activity.id === 'shop') {
      const order = !silent && (plan || G.city?.shoppingPlan?.(G, this.needs));
      if (!order) return false;
      this.shopping = { ...order, home: {} };
      G.log(G.t('shop.catLeaving', { shop: order.shop.name, name: G.city.item(order.id).name }));
    }
    this.asked = false;
    if (this.together && this.together !== activity.id) this.together = null;
    this.activity = activity;
    this.location = activity.location;
    this.activityUntil = (G.time?.now ?? 0) + activity.duration;
    this.recent.push({ id: activity.id, name: activity.name, at: G.time?.now ?? 0 });
    if (this.recent.length > 8) this.recent.shift();
    this.syncUse(G);
    if (!silent) G.events.emit('catgirl:activity', { id: activity.id, name: activity.name });
    return true;
  },

  checkWeather(G) {
    const weather = G.time?.weather;
    const activity = this.activity;
    if (!activity || !['rain', 'storm', 'snow', 'blizzard'].includes(weather)) return false;
    if (!activity.tags?.includes('outdoor')) return false;
    this._wetAt = G.time?.now ?? 0;
    G.log(G.t('log.catgirlRain', { name: activity.name, weather: G.t(`weather.${weather}`) }));
    this.stop(true);
    this.choose(G, true);
    return true;
  },

  finish(G, silent = false) {
    const a = this.activity;
    if (!a) return;
    if (a.id === 'shop' || a.id === 'cafe') {
      this.stop();
      this.choose(G, silent);
      return;
    }
    for (const [k, v] of Object.entries(a.needs || {})) {
      this.needs[k] = Math.max(0, Math.min(100, (this.needs[k] ?? 0) + v));
    }
    if (!silent) G.log(G.t('log.activityDone', { name: a.name }));
    if (this.together === a.id) {
      this.together = null;
      this.relationship.intimacy = this.clamp(this.relationship.intimacy + 2);
      this.needs.mood = this.clamp(this.needs.mood + 4);
      if (!silent) G.log(G.t('log.together', { name: a.name }));
    }
    if (!silent) this.bringGift(G, a);
    if (!silent) this.cookForOwner(G, a);
    this.activity = null;
    this.asked = false;
    this.choose(G, silent);
  },

  stop(silent = true, arrivedHome = false) {
    const G = this._G;
    const shopping = this.shopping;
    if (this.cafeShift || this.activity?.id === 'cafe') {
      if (G?.ui?.shopId === 'cafe') G.ui.closeShop();
      this.cafeShift = null;
      this.location = 'home_living';
    }
    if (shopping || this.activity?.id === 'shop') {
      this.shopping = null;
      this.location = 'home_living';
    }
    if (!this.activity) return;
    if (!silent) G.log(G.t('log.activityDone', { name: this.activity.name }));
    this.activity = null;
    this.activityUntil = 0;
    this.together = null;
    this.asked = false;
    if (shopping && G?.economy?.parcel) G.economy.deliverParcel?.(G, arrivedHome);
  },

  tickIdea(G, step) {
    const now = G.time?.now ?? 0;
    if (this.idea) {
      if (now - (this.idea.at ?? now) < 240) return;
      this.idea = null;
      this._idea = 600;
    }
    if (G.titleOpen) return;
    if (this.together) { this._idea = 120; return; }
    this._idea = Math.max(0, this._idea - step);
    if (this._idea > 0) return;
    if (G.time?.band === 'night' || this.activity?.id === 'sleep') { this._idea = 60; return; }
    if (this.relationship.intimacy < 5) { this._idea = 120; return; }
    const idea = this.pickWish(G, now) || this.pickIdea(now);
    if (!idea) { this._idea = 120; return; }
    this._idea = 600;
    this.idea = { ...idea, at: now };
    this.ideas.push({ id: idea.activityId, at: now });
    if (this.ideas.length > 8) this.ideas.shift();
    G.log(G.t('log.catgirlReply', { reply: G.t(idea.text, idea.params) }));
    G.events.emit('catgirl:idea', { id: idea.activityId || idea.wish });
  },

  pickIdea(now) {
    const pool = [];
    if (this.needs.hunger < 78) pool.push({ activityId: 'cook', text: 'idea.hunger' });
    if (this.needs.social < 82 || this.needs.mood < 82) pool.push({ activityId: 'walk_meadow', text: 'idea.play' });
    if (this.needs.mood < 74) pool.push({ activityId: 'sit_lake', text: 'idea.lake' });
    if (this.needs.energy < 62) pool.push({ activityId: 'tv', text: 'idea.rest' });
    if (pool.length) return pool[Math.floor(Math.random() * pool.length)];
    const last = this.ideas[this.ideas.length - 1]?.at;
    if (last === undefined || now - last >= 600) return { activityId: 'read', text: 'idea.stay' };
    return null;
  },

  wishName(G, id) {
    return G.city?.item?.(id)?.name || G.t(`wish.name.${id}`);
  },

  pickWish(G, now) {
    if (!G.homestead || G.homestead.packed || !G.furniture?.has || now - this._wishedAt < 86400) return null;
    const w = pickCandidate(G, this);
    if (!w) return null;
    this._wishedAt = now;
    return { wish: w.id, text: `idea.wish.${w.id}`, params: { name: this.wishName(G, w.id) } };
  },

  completeEvent(G, kind, id) {
    const w = this.wishPool.find(w => w.kind === kind && (!id || w.id === id) && this.wishes.includes(w.id));
    return w ? this.fulfilWish(G, w.id, kind) : false;
  },

  fulfilWish(G, id, kind = 'place') {
    if (!this.wishPool.some(w => w.kind === kind && w.id === id)) return false;
    const i = this.wishes.indexOf(id);
    if (i < 0) return false;
    this.wishes.splice(i, 1);
    if (kind === 'place' && !this.seenFurniture.includes(id)) this.seenFurniture.push(id);
    this.needs.mood = this.clamp(this.needs.mood + 8);
    this.relationship.intimacy = this.clamp(this.relationship.intimacy + 3);
    G.economy?.remember?.(G, 'wish', id);
    G.log(G.t(kind === 'place' ? 'log.wishFulfilled' : 'wish.done', { name: this.wishName(G, id) }));
    G.events.emit('catgirl:wishFulfilled', { id });
    G.saveNow?.();
    if (kind === 'place') reportHostEvent('promise_kept', `主人把她想要的${G.city?.item?.(id)?.name || id}摆进了家里`, ['home', 'wish']);
    return true;
  },

  acceptIdea(G) {
    const idea = this.idea;
    if (!idea) return { ok: false };
    if (idea.wish) {
      this.idea = null;
      if (!this.wishes.includes(idea.wish)) this.wishes.push(idea.wish);
      this.relationship.trust = this.clamp(this.relationship.trust + 1);
      G.log(G.t(this.wishPool.some(w => w.id === idea.wish && w.kind !== 'place') ? 'wish.agreed' : 'log.wishPromised', { name: idea.params?.name || idea.wish }));
      G.events.emit('catgirl:ideaAccepted', { id: idea.wish });
      G.saveNow?.();
      return { ok: true, wish: idea.wish };
    }
    const target = this.activities.find((a) => a.id === idea.activityId);
    this.idea = null;
    if (!target) {
      this._idea = 150;
      return { ok: false };
    }
    this.stop(true);
    this.start(G, target);
    this.together = target.id;
    this.relationship.intimacy = this.clamp(this.relationship.intimacy + 1);
    this.needs.social = this.clamp(this.needs.social + 3);
    G.log(G.t('log.ideaYes', { name: target.name }));
    G.events.emit('catgirl:ideaAccepted', { id: target.id });
    return { ok: true };
  },

  declineIdea(G) {
    if (!this.idea) return { ok: false };
    this.idea = null;
    this._idea = 150;
    G.log(G.t('log.ideaNo'));
    G.events.emit('catgirl:ideaDeclined');
    return { ok: true };
  },

  bringGift(G, activity) {
    if (!activity?.tags?.includes('outdoor')) return null;
    // From the meadow she sometimes brings a packet of seeds for the yard instead of a flower.
    const seed = activity.location === 'meadow' && Math.random() < 0.4 ? G.farm?.wildSeed?.(G) : null;
    const giftId = seed || { meadow: 'flower', lake: 'berry' }[activity.location];
    const item = giftId ? G.city?.item?.(giftId) : null;
    if (!item) return null;
    if (Math.random() > 0.3 + this.relationshipStage() * 0.1) return null;
    G.economy?.addItem?.(giftId, 1);
    G.log(G.t(seed ? 'farm.seedGift' : 'log.catgirlGift', { name: item.name }));
    G.events.emit('catgirl:giftBack', { id: giftId, name: item.name });
    return giftId;
  },

  // She cooked a dish for the owner at home; offline catch-up stays silent instead of filling the bag.
  cookForOwner(G, activity) {
    if (activity?.id !== 'cook' || !G.furniture?.has?.(G, 'cook')) return null;
    const now = G.time?.now ?? 0;
    if (Number.isFinite(this._cookedForAt) && now - this._cookedForAt < 6 * 3600) return null;
    this._cookedForAt = now;
    G.economy?.addItem?.('home_meal', 1);
    G.log?.(G.t('catgirl.cookedForYou'));
    G.events?.emit?.('catgirl:cooked', { id: 'home_meal' });
    return 'home_meal';
  },

  request(G, id) {
    if (!this.activities.length) return { ok: false, reply: G.t('reply.notReady') };
    this.cancelGuide(G, true);
    const target = this.activities.find((a) => a.id === id) || this.activities.find((a) => a.tags?.includes(id));
    if (!target) return { ok: false, reply: G.t('reply.noActivity') };
    if (this.activity && this.activity.id !== target.id) {
      const sleeping = this.activity.id === 'sleep' && G.time?.band === 'night';
      if (sleeping && this.needs.energy < 40) {
        return { ok: false, reply: G.t('reply.busy', { name: this.activity.name }) };
      }
      this.stop(true);
    }
    if (this.start(G, target) === false) return { ok: false, reply: G.t('shop.catDecline') };
    // Asked by the owner: she goes and does it even while following them in avatar mode.
    this.asked = true;
    this.syncUse(G);
    this.checkStage(G);
    return { ok: true, reply: G.t('reply.ok', { name: target.name }) };
  },

  pet(G) {
    const now = G.time?.now ?? 0;
    if (this._petAt && now - this._petAt < 6) return { ok: false, reply: G.t('reply.cooldown') };
    this._petAt = now;
    this.needs.mood = this.clamp(this.needs.mood + 3);
    this.needs.social = this.clamp(this.needs.social + 5);
    this.relationship.intimacy = this.clamp(this.relationship.intimacy + 1);
    this.relationship.trust = this.clamp(this.relationship.trust + 0.5);
    this.checkStage(G);
    let replyKey = 'reply.pet';
    if (this.needs.hunger < 25) replyKey = 'reply.petHungry';
    else if (this.needs.energy < 25) replyKey = 'reply.petTired';
    else if (this.needs.mood > 80) replyKey = 'reply.petHappy';
    const reply = G.t(replyKey);
    G.log(G.t('log.catgirlReply', { reply }));
    G.events.emit('catgirl:pet', { reply, intimacy: this.relationship.intimacy });
    return { ok: true, reply };
  },

  consume(G, item) {
    const mode = item?.kind === 'gift' ? 'gift' : item?.kind === 'food' ? 'feed' : '';
    if (!mode) return { ok: false, reason: 'unusable' };
    for (const [key, value] of Object.entries(item.needs || {})) {
      if (key in this.needs) this.needs[key] = this.clamp(this.needs[key] + value);
    }
    if (mode === 'feed') this.needs.social = this.clamp(this.needs.social + 2);
    for (const [key, value] of Object.entries(item.relationship || {})) {
      if (key in this.relationship) this.relationship[key] = this.clamp(this.relationship[key] + value);
    }
    if (mode === 'gift') this.relationship.intimacy = this.clamp(this.relationship.intimacy + 1);
    this.checkStage(G);
    G.log(G.t(mode === 'gift' ? 'log.gift' : 'log.feed', { name: item.name }));
    G.events.emit(mode === 'gift' ? 'catgirl:gift' : 'catgirl:feed', { id: item.id, name: item.name });
    return { ok: true, mode };
  },

  relationshipStage() {
    const v = this.relationship.intimacy;
    if (v >= 75) return 4;
    if (v >= 50) return 3;
    if (v >= 25) return 2;
    if (v >= 10) return 1;
    return 0;
  },

  checkStage(G) {
    const stage = this.relationshipStage();
    if (this._stage === undefined) { this._stage = stage; return stage; }
    if (stage !== this._stage) {
      const previous = this._stage;
      this._stage = stage;
      G.events?.emit?.('catgirl:stage', { stage, previous });
    }
    return stage;
  },

  // The owner comes back after a while: if she is home and awake she greets them.
  welcomeHome(G) {
    const now = G.time?.now ?? 0;
    const left = this._ownerLeftAt;
    this._ownerLeftAt = undefined;
    if (!Number.isFinite(left) || now - left < 600) return false;
    if (this.activity?.id === 'sleep' || getActor(G, 'catgirl')?.space !== 'home') return false;
    this._welcome = ((this._welcome ?? -1) + 1) % 3;
    this.needs.social = this.clamp(this.needs.social + 5);
    this.needs.mood = this.clamp(this.needs.mood + 2);
    G.log(G.t(`catgirl.welcome.${this._welcome + 1}`));
    G.events.emit('catgirl:welcome');
    return true;
  },

  // The first time a kind of furniture shows up at home she reacts to it (once per kind, saved).
  noticeFurniture(G, id) {
    if (!id || this.seenFurniture.includes(id)) return false;
    this.seenFurniture.push(id);
    this.needs.mood = this.clamp(this.needs.mood + 3);
    const name = G.city?.item?.(id)?.name || id;
    const key = `catgirl.newFurniture.${id}`;
    const line = G.t(key, { name });
    G.log(line && line !== key ? line : G.t('catgirl.newFurniture', { name }));
    return true;
  },

  // Where she wants to be; companion turns this into her actual position.
  intent() {
    const it = this._intent || (this._intent = { kind: 'location', location: 'home_living', x: 0, z: 0 });
    if (this.tripAt) {
      it.kind = 'trip';
      it.location = null;
      it.x = this.tripAt.x;
      it.z = this.tripAt.z;
    } else {
      it.kind = 'location';
      it.location = this.location;
    }
    const claim = this._G?.furniture?.claims?.catgirl;
    it.use = !this.tripAt && claim && claim.reason !== 'share' ? claim : null;
    // Watering round: the planter she is heading for (world point), or null.
    // Yard pastimes (sunbathing, chasing butterflies): a spot on the lawn that follows the cabin.
    it.spot = this.tripAt ? null
      : this.activity?.farm ? this._G?.farm?.catgirlSpot?.(this._G) || null
        : this.activity?.yard ? this._G?.yardLife?.catgirlSpot?.(this._G) || null : null;
    if (this.cafeShift && !this.tripAt) {
      const phase = this.cafeShift.phase;
      const cafe = this._G.city.cafe;
      it.spot = phase === 'walk' || phase === 'cook' ? cafe.kitchen : cafe.table;
    }
    if (this.shopping && this.location === 'shop' && !this.tripAt) it.spot = this.shopping.shop;
    return it;
  },

  // deprecated: read getActor(G, 'catgirl'); kept for tests and the intent anchor.
  position() {
    if (this.tripAt) return this.tripAt;
    return anchorOf(this.location, this.homeSite);
  },

  snapshot() {
    return {
      needs: this.needs,
      mood: this.mood,
      activity: this.activity ? { id: this.activity.id, name: this.activity.name } : null,
      activityUntil: this.activityUntil,
      location: this.location,
      ideas: this.ideas,
      relationship: this.relationship,
      recent: this.recent,
      wetAt: this._wetAt || 0,
      seenFurniture: this.seenFurniture,
      wishes: this.wishes,
      wishedAt: Number.isFinite(this._wishedAt) ? this._wishedAt : null,
    };
  },
};
