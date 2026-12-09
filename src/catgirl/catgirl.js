// Catgirl needs, mood, ideas and autonomous activity choice.
import { anchorOf } from '../world/locations.js';
import { getActor } from '../core/actors.js';

const NEED_KEYS = ['hunger', 'energy', 'mood', 'hygiene', 'social'];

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

  async init(G) {
    const res = await fetch('data/catgirl/activities.json');
    if (!res.ok) throw new Error(`activities.json: ${res.status}`);
    this.activities = await res.json();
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
    }
    if (this.activity?.id) this.activity = this.activities.find((a) => a.id === this.activity.id) || null;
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
    G.commands?.register('catgirl.pet', () => this.pet(G), { owner: 'catgirl' });
    G.commands?.register('catgirl.request', (payload = {}) => this.request(G, payload.activity), { owner: 'catgirl' });
    G.commands?.register('catgirl.guide', () => this.guide(G), { owner: 'catgirl' });
    G.events.on('time:jump', ({ seconds }) => this.catchUp(G, seconds));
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

  update(G, dt) {
    this.stepGuide(G, dt);
    this._acc += dt;
    if (this._acc < 1) return;
    const step = this._acc;
    this._acc = 0;
    this.decay(step);
    this.checkWeather(G);
    const now = G.time?.now ?? 0;
    if (this.activity && now >= this.activityUntil) this.finish(G);
    if (!this.trip && (!this.activity || now >= this.activityUntil)) {
      this._decide -= 1;
      if (this._decide <= 0) { this._decide = 8; this.choose(G); }
    }
    this.checkStage(G);
    this.tickIdea(G, step);
  },

  catchUp(G, seconds) {
    if (!Number.isFinite(seconds) || seconds <= 0) return;
    this.decay(seconds);
    if (this.activity && (G.time?.now ?? 0) >= this.activityUntil) this.finish(G, true);
    if (!this.trip && !this.activity) this.choose(G, true);
  },

  decay(dt) {
    this.needs.hunger -= 0.0016 * dt;
    this.needs.energy -= 0.0012 * dt;
    this.needs.mood -= 0.0008 * dt;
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
    if (activity.seasons && !activity.seasons.includes(season)) s -= 14;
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
    return s + Math.random() * 1.5;
  },

  choose(G, silent = false) {
    if (!this.activities.length) return;
    const lastId = this.recent[this.recent.length - 1]?.id;
    let best = null;
    let bestScore = -Infinity;
    let fallback = null;
    let fallbackScore = -Infinity;
    for (const a of this.activities) {
      const s = this.score(a, G);
      if (s > fallbackScore) { fallbackScore = s; fallback = a; }
      if (a.id === lastId && this.activities.length > 1) continue;
      if (s > bestScore) { bestScore = s; best = a; }
    }
    const pick = best || fallback;
    if (pick) this.start(G, pick, silent);
  },

  start(G, activity, silent = false) {
    if (this.together && this.together !== activity.id) this.together = null;
    this.activity = activity;
    this.location = activity.location;
    this.activityUntil = (G.time?.now ?? 0) + activity.duration;
    this.recent.push({ id: activity.id, name: activity.name, at: G.time?.now ?? 0 });
    if (this.recent.length > 8) this.recent.shift();
    if (!silent) G.events.emit('catgirl:activity', { id: activity.id, name: activity.name });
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
    this.activity = null;
    this.choose(G, silent);
  },

  stop(silent = true) {
    if (!this.activity) return;
    if (!silent) G.log(G.t('log.activityDone', { name: this.activity.name }));
    this.activity = null;
    this.activityUntil = 0;
    this.together = null;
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
    const idea = this.pickIdea(now);
    if (!idea) { this._idea = 120; return; }
    this._idea = 600;
    this.idea = { ...idea, at: now };
    this.ideas.push({ id: idea.activityId, at: now });
    if (this.ideas.length > 8) this.ideas.shift();
    G.log(G.t('log.catgirlReply', { reply: G.t(idea.text) }));
    G.events.emit('catgirl:idea', { id: idea.activityId });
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

  acceptIdea(G) {
    const idea = this.idea;
    if (!idea) return { ok: false };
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
    const giftId = { meadow: 'flower', lake: 'berry' }[activity.location];
    const item = giftId ? G.city?.item?.(giftId) : null;
    if (!item) return null;
    if (Math.random() > 0.3 + this.relationshipStage() * 0.1) return null;
    G.economy?.addItem?.(giftId, 1);
    G.log(G.t('log.catgirlGift', { name: item.name }));
    G.events.emit('catgirl:giftBack', { id: giftId, name: item.name });
    return giftId;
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
    this.start(G, target);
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
    };
  },
};
