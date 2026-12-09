// 灵诀: eight elements, tap/charge casting, mana and elemental reactions.
const ELEMENT_ORDER = ['fire', 'water', 'ice', 'wind', 'thunder', 'earth', 'sun', 'moon'];

const FALLBACK = {
  charge: 0.75,
  mana: { max: 100, regen: 7 },
  elements: ELEMENT_ORDER,
  spells: {
    fire: { element: 'fire', color: '#ff7a2a', glyph: '火', small: { cost: 10, cooldown: 0.45, power: 0.45, speed: 34, life: 1.6, radius: 2.2, gravity: 3, size: 0.38 }, big: { cost: 26, cooldown: 3.2, power: 1.5, speed: 24, life: 2.4, radius: 6.5, gravity: 7, size: 0.95 } },
    water: { element: 'water', color: '#58c6ff', glyph: '水', small: { cost: 9, cooldown: 0.4, power: 0.2, speed: 32, life: 1.6, radius: 3.2, gravity: 2, size: 0.36 }, big: { cost: 28, cooldown: 7, power: 1, radius: 8, duration: 7 } },
    ice: { element: 'ice', color: '#bfefff', glyph: '冰', small: { cost: 12, cooldown: 0.5, power: 0.5, speed: 62, life: 1.2, radius: 1.6, pierce: 3, size: 0.5 }, big: { cost: 30, cooldown: 4, power: 1.8, radius: 8, duration: 4 } },
    wind: { element: 'wind', color: '#b6f5d0', glyph: '风', small: { cost: 8, cooldown: 0.5, power: 0.6, radius: 6.2, range: 14 }, big: { cost: 26, cooldown: 6, power: 1.5, radius: 5, duration: 5 } },
    thunder: { element: 'thunder', color: '#b98cff', glyph: '雷', small: { cost: 14, cooldown: 0.8, power: 0.8, radius: 2.8, delay: 0.35 }, big: { cost: 34, cooldown: 5, power: 2, radius: 4.6, strikes: 5, delay: 0.5, heavy: true } },
    earth: { element: 'earth', color: '#c49a6c', glyph: '土', small: { cost: 13, cooldown: 0.9, power: 0.85, radius: 3.4 }, big: { cost: 36, cooldown: 7, power: 1.8, radius: 8, heavy: true } },
    sun: { element: 'sun', color: '#ffd27a', glyph: '日', small: { cost: 16, cooldown: 2, power: 0.5, radius: 9 }, big: { cost: 6, perSec: 18, cooldown: 2.5, power: 0.3, radius: 2.2, range: 32 } },
    moon: { element: 'moon', color: '#b9a8ff', glyph: '月', small: { cost: 10, cooldown: 0.7, power: 0.4, speed: 26, life: 2.2, radius: 2.4, size: 0.42, homing: 1 }, big: { cost: 30, cooldown: 8, power: 1.2, radius: 6, duration: 5 } },
  },
};

const RAINY = new Set(['drizzle', 'rain', 'storm']);
const FLAMMABLE = new Set(['wood', 'grass', 'straw', 'leaf', 'plant', 'thatch', 'cloth']);
const REACTION_COLOR = {
  steam: '#dfeef2', melt: '#ffb06a', freeze: '#bfefff', shatter: '#d8f6ff',
  conduct: '#b98cff', ignite: '#ff8a3a', fan: '#c8f5d4', mire: '#b79a72',
};
const CAST_SOUND = {
  fire: 'cast_fire', water: 'cast_water', ice: 'cast_ice', wind: 'cast_wind',
  thunder: 'cast_thunder', earth: 'cast_earth', sun: 'cast_sun', moon: 'cast_moon',
};
const HIT_SOUND = {
  fire: 'hit_fire', water: 'hit_water', ice: 'hit_ice', thunder: 'hit_thunder',
  earth: 'hit_wood', sun: 'hit_sun', moon: 'hit_sun', wind: 'whoosh',
};

const clamp01 = (v) => Math.max(0, Math.min(1, v));

/** Pure reaction lookup for one element meeting one reactor's status. */
export function reactionOf(element, state = {}) {
  if (element === 'fire') {
    if (state.frozen) return 'melt';
    if (state.wet) return 'steam';
    if (state.flammable) return 'ignite';
    return null;
  }
  if (element === 'water') return state.burning ? 'steam' : 'soak';
  if (element === 'ice') {
    if (state.burning) return 'extinguish';
    if (state.wet) return 'freeze';
    return 'chill';
  }
  if (element === 'wind') return state.burning ? 'fan' : null;
  if (element === 'thunder') return state.wet ? 'conduct' : null;
  if (element === 'earth') {
    if (state.frozen) return 'shatter';
    if (state.wet) return 'mire';
    return null;
  }
  if (element === 'sun') return state.frozen ? 'thaw' : 'light';
  return null;
}

export const combatSystem = {
  name: 'combat',
  spells: FALLBACK.spells,
  order: [...ELEMENT_ORDER],
  selected: 'fire',
  mana: 100,
  manaMax: 100,
  manaRegen: 7,
  chargeTime: 0.75,
  charge: 0,
  holding: false,
  chargingId: null,
  chargeReady: false,
  beam: null,
  cooldowns: {},
  active: new Set(),
  _logAt: {},
  _hotbarDirty: true,

  async init(G) {
    try {
      const res = await fetch('data/combat/spells.json');
      if (res.ok) {
        const data = await res.json();
        const spells = data?.spells || {};
        if (ELEMENT_ORDER.every((id) => spells[id])) {
          this.spells = spells;
          this.order = Array.isArray(data.elements) && data.elements.length === 8 ? data.elements : [...ELEMENT_ORDER];
          this.chargeTime = Number(data.charge) || this.chargeTime;
          this.manaMax = Number(data.mana?.max) || this.manaMax;
          this.manaRegen = Number(data.mana?.regen) || this.manaRegen;
        }
      }
    } catch { /* keep fallback */ }
    const saved = G.state?.combat || {};
    this.selected = this.order.includes(saved.selected) ? saved.selected : 'fire';
    const mana = Number(saved.mana);
    this.mana = Number.isFinite(mana) ? Math.max(0, Math.min(this.manaMax, mana)) : this.manaMax;
    this.cooldowns = {};
    this.active = new Set();
    G.combat = this;
    G.commands?.register('combat.cast', (payload = {}) => this.cast(G, payload.id || this.selected, payload.form || 'small'), { owner: 'combat' });
    G.commands?.register('combat.select', (payload = {}) => this.select(G, payload.id), { owner: 'combat' });
  },

  update(G, dt) {
    for (const key of Object.keys(this.cooldowns)) {
      this.cooldowns[key] = Math.max(0, this.cooldowns[key] - dt);
      if (this.cooldowns[key] === 0) delete this.cooldowns[key];
    }
    if (this.beam) this.updateBeam(G, dt);
    else this.mana = Math.min(this.manaMax, this.mana + this.manaRegen * dt);
    this.updateStatuses(G, dt);
    this.handleInput(G, dt);
  },

  selectedSpell() { return this.spells[this.selected]; },

  cooldownLeft(id, form = 'small') {
    return Math.max(0, this.cooldowns[`${id}:${form}`] || 0);
  },

  select(G, id) {
    if (!this.spells[id] || !this.order.includes(id)) return false;
    if (this.selected === id) return true;
    this.selected = id;
    if (G.state) {
      G.state.combat = Object.assign({}, G.state.combat, { selected: id });
    }
    this.cancelCharge(G);
    this._hotbarDirty = true;
    G.events?.emit?.('spell:select', { id });
    G.audio?.play?.('ui_move', { volume: 0.35 });
    return true;
  },

  canCast(G) {
    return G.mode === 'avatar' && G.player && !G.titleOpen && !G.shopOpen && !G.bagOpen &&
      !G.settingsOpen && !G.journalOpen && !G.radialOpen && !G.buildOpen && !G.photo?.drives?.() && G.world3d?.ready;
  },

  handleInput(G, dt) {
    const input = G.input;
    if (!input) return;
    if (!this.canCast(G)) { this.cancelCharge(G); return; }
    for (let i = 0; i < this.order.length; i++) {
      if (input.take?.(`Digit${i + 1}`)) this.select(G, this.order[i]);
    }
    const down = input.isDown?.('Mouse0');
    const drag = input.dragDistance?.() || 0;
    if (down && !this.holding && !this.beam && drag < 4) this.startCharge(G);
    if (!this.holding) return;

    if (!down) { this.release(G); return; }
    if (drag > 8) { this.cancelCharge(G); return; }
    if (this.chargingId !== this.selected) { this.cancelCharge(G); return; }
    if (this.charge >= 1) {
      if (!this.chargeReady) {
        this.chargeReady = true;
        G.audio?.play?.('bell', { volume: 0.35, pitch: 0.6 });
        G.world3d?.magic?.flashAt?.(G, this.spells[this.chargingId]?.color);
        G.events?.emit?.('spell:charged', { id: this.chargingId });
      }
      if (this.chargingId === 'sun' && !this.beam) this.cast(G, 'sun', 'big');
      return;
    }
    this.charge = clamp01(this.charge + dt / this.chargeTime);
    G.world3d?.setCharge?.(G, this.charge, this.spells[this.chargingId]?.color);
  },

  startCharge(G) {
    this.holding = true;
    this.charge = 0;
    this.chargeReady = false;
    this.chargingId = this.selected;
    G.audio?.play?.('charge', { volume: 0.42 });
    G.world3d?.setCharge?.(G, 0, this.spells[this.chargingId]?.color);
  },

  cancelCharge(G) {
    if (this.holding) {
      this.holding = false;
      this.charge = 0;
      this.chargeReady = false;
      this.chargingId = null;
      G.world3d?.setCharge?.(G, 0, null);
    }
    this.stopBeam();
  },

  release(G) {
    const id = this.chargingId;
    const big = this.charge >= 1;
    this.holding = false;
    this.charge = 0;
    this.chargeReady = false;
    this.chargingId = null;
    G.world3d?.setCharge?.(G, 0, null, true);
    if (this.beam) { this.stopBeam(); return; }
    if (id) this.cast(G, id, big ? 'big' : 'small');
  },

  cast(G, id, form = 'small') {
    const spell = this.spells[id];
    if (!spell) return false;
    if (form === 'big' && !spell.big) form = 'small';
    const data = spell[form] || spell.small;
    if (this.cooldownLeft(id, form) > 0) { if (form === 'big') this.warn(G, 'spell.cooling'); return false; }
    if (this.beam) return false;
    const cost = Number(data.cost) || 0;
    if (this.mana < cost) { this.warn(G, 'spell.noMana'); return false; }
    if (!G.world3d?.castSpell) return false;
    this.mana -= cost;
    this.cooldowns[`${id}:${form}`] = Math.max(0.05, Number(data.cooldown) || 0.4);
    this._hotbarDirty = true;
    const result = G.world3d.castSpell(G, id, form, (point, hit) => this.impact(G, id, form, point, hit));
    if (result === false) {
      this.mana += cost;
      delete this.cooldowns[`${id}:${form}`];
      return false;
    }
    if (id === 'sun' && form === 'big' && result?.alive !== false) this.beam = result;
    G.audio?.play?.(CAST_SOUND[spell.element] || 'whoosh', { volume: 0.7 });
    G.events?.emit?.('spell:cast', { id, element: spell.element, form, pos: G.player?.pos });
    return true;
  },

  stopBeam() {
    if (this.beam) {
      try { this.beam.stop?.(); } catch { /* ignore */ }
      this.beam = null;
    }
  },

  updateBeam(G, dt) {
    if (!this.beam?.alive) { this.beam = null; return; }
    const data = this.spells.sun?.big || {};
    this.mana -= (Number(data.perSec) || 18) * dt;
    if (this.mana <= 0) {
      this.mana = 0;
      this.warn(G, 'spell.noMana');
      this.stopBeam();
    }
  },

  impact(G, id, form, point, hit = {}) {
    const spell = this.spells[id];
    const data = spell?.[form] || spell?.small;
    if (!spell || !data || !point) return null;
    const scale = hit.tick ? 0.35 : 1;
    const result = this.applyElement(G, spell.element, point, Number(data.radius) || 2, (Number(data.power) || 0.5) * scale, {
      dir: hit.dir, heavy: !!data.heavy && !hit.tick,
    });
    if (!hit.tick) {
      G.audio?.play?.(HIT_SOUND[spell.element] || 'hit_sun', { volume: 0.55 });
      G.events?.emit?.('spell:impact', { id, element: spell.element, form, x: point.x, z: point.z, hit: !!hit.reactor });
    }
    return result;
  },

  /** Apply one element to nearby reactors and ground, returning reaction counts. */
  applyElement(G, element, pos, radius = 2, power = 1, info = {}) {
    const ref = G.world3d?.ref;
    const out = { hits: 0, felled: 0, reactions: [] };
    if (!ref?.elements?.query || !pos) return out;
    const point = pos.isVector3 ? pos : { x: pos.x, y: pos.y ?? 0, z: pos.z };
    try {
      ref.G?.events?.emit?.('element:applied', {
        element, pos: point, radius, power, team: 'player',
        source: G.player?.pos ? { pos: G.player.pos } : null,
      });
    } catch { /* reference events are optional */ }
    const hits = ref.elements.query(point, radius);
    const counts = {};
    for (const { reactor } of hits) {
      if (!reactor || reactor.dead) continue;
      if (this.guarded(G, reactor)) continue;
      const reaction = this.react(G, element, reactor, power);
      if (reaction) {
        counts[reaction] = (counts[reaction] || 0) + 1;
        out.reactions.push(reaction);
      }
      const wasFelled = !!reactor.owner?.felled;
      try {
        reactor.on?.hit?.(reactor, element, power, {
          team: 'player',
          source: { pos: G.player?.pos },
          dir: info.dir,
          heavy: !!info.heavy,
          reaction: reaction || undefined,
          mult: this.reactionMult(reaction),
        });
      } catch (err) { G.reportError?.('combat:elementHit', err); }
      if (!wasFelled && reactor.owner?.felled) {
        out.felled += 1;
        this.onFelled(G, reactor, { element });
      }
      out.hits += 1;
    }
    for (const [type, count] of Object.entries(counts)) {
      this.burst(G, point, REACTION_COLOR[type] || '#ffffff', { count: 10 + count * 4, scale: 1.1 });
      G.events?.emit?.('element:reaction', { type, element, count, x: point.x, z: point.z });
      if (type === 'steam') G.audio?.play?.('steam', { volume: 0.5 });
      else if (type === 'shatter' || type === 'freeze') G.audio?.play?.('ice_shatter', { volume: 0.5 });
      else if (type === 'conduct') G.audio?.play?.('zap', { volume: 0.5 });
    }
    return out;
  },

  reactionMult(reaction) {
    if (reaction === 'melt' || reaction === 'shatter') return 3;
    if (reaction === 'steam' || reaction === 'conduct') return 1.6;
    return 1;
  },

  /** Update statuses and return the reaction name. */
  react(G, element, reactor, power = 1) {
    const state = {
      burning: reactor.burning > 0,
      wet: reactor.wet > 0,
      frozen: reactor.frozen > 0,
      flammable: FLAMMABLE.has(reactor.material),
    };
    const reaction = reactionOf(element, state);
    if (reaction === 'ignite') {
      if (this.ignite(G, reactor, power)) return 'ignite';
      return null;
    }
    if (reaction === 'melt') { this.thaw(reactor); this.burst(G, this.top(reactor), '#ffb06a', { count: 16 }); return 'melt'; }
    if (reaction === 'steam') { this.extinguish(reactor); this.soak(G, reactor, 6); this.burst(G, this.top(reactor), '#dfeef2', { count: 14 }); return 'steam'; }
    if (reaction === 'extinguish') { this.extinguish(reactor); this.burst(G, this.top(reactor), '#dfeef2', { count: 12 }); return 'extinguish'; }
    if (reaction === 'freeze') { this.freeze(G, reactor, 6); return 'freeze'; }
    if (reaction === 'chill') { reactor.chilled = Math.max(reactor.chilled || 0, 2); this.touch(reactor); return 'chill'; }
    if (reaction === 'fan') { reactor.burning = Math.min(reactor.burning + 2, (Number(reactor.burnTime) || 10) + 4); this.touch(reactor); return 'fan'; }
    if (reaction === 'conduct') { reactor.shocked = Math.max(reactor.shocked || 0, 1.4); this.touch(reactor); return 'conduct'; }
    if (reaction === 'shatter') {
      this.thaw(reactor);
      try { reactor.on?.shatter?.(reactor, { team: 'player' }); } catch { /* optional */ }
      return 'shatter';
    }
    if (reaction === 'mire') { reactor.muddy = Math.max(reactor.muddy || 0, 4); this.touch(reactor); return 'mire'; }
    if (reaction === 'thaw') { this.thaw(reactor); return 'thaw'; }
    if (reaction === 'soak') { this.soak(G, reactor, 8); return state.burning ? 'steam' : null; }
    return null;
  },

  touch(reactor) {
    if (reactor && !reactor.dead) this.active.add(reactor);
  },

  top(reactor) {
    const p = reactor?.pos || { x: 0, y: 0, z: 0 };
    return { x: p.x, y: p.y + Math.min(6, (reactor?.height || 2) * 0.55), z: p.z };
  },

  ignite(G, reactor, power = 1) {
    if (reactor.burning > 0 || reactor.frozen > 0 || reactor.charred) return false;
    if (reactor.wet > 0) { reactor.wet = 0; reactor.on?.dry?.(reactor); return false; }
    if (!FLAMMABLE.has(reactor.material)) return false;
    if (RAINY.has(G.time?.weather)) return false;
    reactor.burning = Math.max(2, Number(reactor.burnTime) || 10);
    reactor._fxAcc = 0;
    this.touch(reactor);
    try { reactor.on?.ignite?.(reactor, power); } catch { /* optional */ }
    return true;
  },

  soak(G, reactor, seconds = 8) {
    if (reactor.burning > 0) this.extinguish(reactor);
    reactor.wet = Math.max(reactor.wet || 0, seconds);
    this.touch(reactor);
    reactor.on?.wet?.(reactor);
  },

  extinguish(reactor) {
    if (reactor.burning > 0) {
      reactor.burning = 0;
      try { reactor.on?.extinguish?.(reactor); } catch { /* optional */ }
    }
  },

  freeze(G, reactor, seconds = 6) {
    if (reactor.burning > 0) { this.extinguish(reactor); return; }
    reactor.frozen = Math.max(reactor.frozen || 0, seconds);
    this.touch(reactor);
    reactor.on?.freeze?.(reactor);
  },

  thaw(reactor) {
    reactor.frozen = 0;
    reactor.wet = Math.max(reactor.wet || 0, 2);
    this.touch(reactor);
    reactor.on?.thaw?.(reactor);
  },

  updateStatuses(G, dt) {
    if (!this.active.size) return;
    for (const reactor of [...this.active]) {
      if (!reactor || reactor.dead) { this.active.delete(reactor); continue; }
      let any = false;
      if (reactor.burning > 0) {
        reactor.burning -= dt;
        try { reactor.on?.burnTick?.(reactor, dt); } catch { /* optional */ }
        reactor._fxAcc = (reactor._fxAcc || 0) + dt;
        if (reactor._fxAcc > 0.18) {
          reactor._fxAcc = 0;
          this.burst(G, this.top(reactor), '#ff9a4a', { count: 4, scale: 0.7 });
        }
        if (reactor.burning <= 0) {
          reactor.burning = 0;
          reactor.charred = true;
          try { reactor.on?.burnout?.(reactor); } catch { /* optional */ }
          this.burst(G, this.top(reactor), '#7a6a5a', { count: 14, scale: 1 });
        } else any = true;
      }
      if (reactor.wet > 0) {
        reactor.wet -= dt;
        if (reactor.wet <= 0) { reactor.wet = 0; reactor.on?.dry?.(reactor); }
        else any = true;
      }
      if (reactor.frozen > 0) {
        reactor.frozen -= dt;
        if (reactor.frozen <= 0) { reactor.frozen = 0; reactor.wet = Math.max(reactor.wet || 0, 2); reactor.on?.thaw?.(reactor); }
        else any = true;
      }
      if (reactor.shocked > 0) {
        reactor.shocked -= dt;
        if (reactor.shocked <= 0) reactor.shocked = 0;
        else any = true;
      }
      if (reactor.chilled > 0) {
        reactor.chilled -= dt;
        if (reactor.chilled <= 0) reactor.chilled = 0;
        else any = true;
      }
      if (reactor.muddy > 0) {
        reactor.muddy -= dt;
        if (reactor.muddy <= 0) reactor.muddy = 0;
        else any = true;
      }
      if (!any && !(reactor.burning > 0)) this.active.delete(reactor);
    }
  },

  guarded(G, reactor) {
    const guard = G.world3d?.ref?.G?.world?.carveGuard?.(reactor.pos.x, reactor.pos.z) || 0;
    if (guard <= 0) return false;
    const now = G.time?.now || 0;
    if ((this._logAt.guard ?? -99) + 5 < now) {
      this._logAt.guard = now;
      G.log?.(G.t('log.treeGuard'));
    }
    return true;
  },

  burst(G, pos, color, opts = {}) {
    G.world3d?.magic?.burst?.(pos, color, opts);
  },

  warn(G, key) {
    const now = G.time?.now || 0;
    if ((this._logAt[key] ?? -99) + 2 > now) return;
    this._logAt[key] = now;
    G.log?.(G.t(key));
    G.audio?.play?.('ui_error', { volume: 0.4 });
  },

  onFelled(G, reactor, projectile) {
    if (!reactor || reactor._rewarded) return;
    reactor._rewarded = true;
    const height = Math.max(1, Number(reactor.height) || 0);
    const wood = Math.max(1, Math.min(5, Math.round(height / 4) + (Math.random() < 0.4 ? 1 : 0)));
    G.economy?.addItem?.('wood', wood);
    G.log?.(G.t('log.woodGained', { n: wood }));
    G.events?.emit?.('flora:felled', {
      x: reactor.pos?.x ?? 0, z: reactor.pos?.z ?? 0, wood,
      element: projectile?.element || 'sun',
    });
  },

  snapshot() {
    return { selected: this.selected, mana: Math.round(this.mana) };
  },
};
