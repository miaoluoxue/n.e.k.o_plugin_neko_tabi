// WebAudio engine: one-shot effects, ambience beds and crossfading music.
import { settingsOf } from '../core/settings.js';
import {
  SOUNDS, LOOPS, MUSIC, pickVariant, stepSoundFor, stepDistanceFor,
  moodFor, ambienceTargets,
} from './sounds.js';
import { getActor } from '../core/actors.js';

const VOICE_LIMIT = 24;
const CACHE_LIMIT = 64;
const PLAY_LATE_MS = 450;

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

function dummyLoop() {
  const d = { setVolume: () => d, stop: () => d, playing: false, dead: true };
  return d;
}

export const audioSystem = {
  name: 'audio',
  ctx: null,
  supported: true,
  files: new Map(),
  audioInfo: new Map(),
  cache: new Map(),
  voices: [],
  loops: new Set(),
  beds: new Map(),
  decks: [],
  last: new Map(),
  lastPick: new Map(),
  errors: [],
  levels: { master: 0, music: 0, sfx: 0, ambience: 0 },
  muted: false,
  acc: 0,
  stepAcc: 0,
  flightTime: 0,
  speed: 0,
  boosting: false,
  lastPos: null,
  currentMood: null,
  pendingMood: null,
  pendingSince: 0,
  manualMood: null,
  titleMood: null,

  async init(G) {
    this.G = G;
    this.resetRuntime();
    G.audio = this;
    this.applySettings();
    this.bindEvents(G);
    this.bindGestures(G);
    await this.loadManifest(G);
    const p = G.player?.pos;
    if (p) this.lastPos = { x: p.x, y: p.y, z: p.z };
    this.broomLoop = this.loop('broom', { volume: 0, bus: 'sfx', smooth: 1.2, fade: 1.2 });
  },

  resetRuntime() {
    this.ctx = null;
    this.nodes = null;
    this.files = new Map();
    this.audioInfo = new Map();
    this.cache = new Map();
    this.voices = [];
    this.loops = new Set();
    this.beds = new Map();
    this.decks = [];
    this.last = new Map();
    this.lastPick = new Map();
    this.errors = [];
    this.acc = 0;
    this.stepAcc = 0;
    this.flightTime = 0;
    this.speed = 0;
    this.boosting = false;
    this.currentMood = null;
    this.pendingMood = null;
    this.pendingSince = 0;
    this.manualMood = null;
    this.broomLoop = null;
  },

  async loadManifest(G) {
    try {
      const res = await fetch('assets/manifest.json');
      if (!res.ok) throw new Error(`manifest: ${res.status}`);
      const all = await res.json();
      for (const [id, entry] of Object.entries(all)) {
        if (entry?.type === 'audio' && entry.file) {
          this.files.set(id, entry.file);
          this.audioInfo.set(id, entry);
        }
      }
    } catch (err) {
      G.reportError('audio:manifest', err);
    }
  },

  fileOf(id) {
    if (this.files.has(id)) return this.files.get(id);
    if (id.startsWith('amb_')) return `audio/ambience/${id}.ogg`;
    if (id.startsWith('bgm_')) return `audio/music/${id}.ogg`;
    return `audio/sfx/${id}.ogg`;
  },

  hasFile(id) {
    return this.files.size ? this.files.has(id) : true;
  },

  bindGestures(G) {
    const unlock = () => this.unlock();
    window.addEventListener('pointerdown', unlock, { capture: true });
    window.addEventListener('keydown', unlock, { capture: true });
    window.addEventListener('touchstart', unlock, { capture: true, passive: true });
    document.addEventListener('pointerdown', (e) => {
      const el = e.target?.closest?.('button, a, select, input, [role="button"]');
      if (!el) return;
      if (el.matches?.('input[type="range"]')) this.play('ui_move', { volume: 0.7 });
      else if (el.matches?.('.shop-close, #settings-close, #journal-close, .settings-reset')) this.play('ui_close');
      else this.play('ui_select');
    }, true);
  },

  bindEvents(G) {
    const on = (name, fn) => G.events.on(name, (payload) => {
      try { fn(payload || {}); } catch (err) { G.reportError(`audio:${name}`, err); }
    });
    on('economy:buy', () => { this.play('buy'); this.play('coin'); });
    on('catgirl:pet', () => { this.play('chime', { volume: 0.55 }); this.play('cloth', { volume: 0.3 }); });
    on('catgirl:feed', () => this.play('pickup'));
    on('gather:picked', () => this.play('pickup'));
    on('catgirl:gift', () => this.play('pickup_gem'));
    on('catgirl:stage', () => this.play('levelup'));
    on('catgirl:idea', () => this.play('chime', { volume: 0.35 }));
    on('catgirl:guide', () => this.play('chime', { volume: 0.35 }));
    on('world:discovered', () => { this.play('bell'); this.play('coin'); });
    on('teleport:use', () => this.play('teleport'));
    on('teleport:unlock', () => { this.play('lock_open'); this.play('chime', { volume: 0.4 }); });
    on('home:packed', () => this.play('cloth', { volume: 0.7 }));
    on('home:unpacked', () => { this.play('door_open'); this.play('step_wood'); });
    on('furniture:placed', () => this.play('step_wood', { volume: 0.6 }));
    on('furniture:moved', () => this.play('step_wood', { volume: 0.5 }));
    on('furniture:removed', () => this.play('cloth', { volume: 0.6 }));
    on('furniture:cooked', () => this.play('ui_move', { volume: 0.5 }));
    on('shop:opened', () => this.play('book_open'));
    on('shop:closed', () => this.play('book_close'));
    on('journal:opened', () => this.play('book_open'));
    on('journal:closed', () => this.play('book_close'));
    on('bag:opened', () => this.play('ui_open'));
    on('bag:closed', () => this.play('ui_close'));
    on('mode:changed', () => this.play('ui_toggle'));
    on('player:broom', ({ on: active }) => this.play(active ? 'broom_boost' : 'broom_turn'));
    on('player:dodge', () => this.play('broom_turn', { volume: 0.6 }));
    on('season:changed', () => this.play('chime', { volume: 0.45 }));
    on('weather:changed', ({ weather }) => {
      if (weather === 'storm' || weather === 'blizzard') this.play('broom_tailwind', { volume: 0.16, pitch: -0.35 });
    });
  },

  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) { this.supported = false; return; }
    try {
      this.ctx = new Ctx({ latencyHint: 'interactive' });
      this.buildGraph();
      this.applySettings();
      if (this.G?.titleOpen && !this.muted) {
        this.currentMood = 'title';
        this.setMusic(MUSIC.title, 1.5);
      } else {
        this.kick();
      }
      setTimeout(() => this.preload(), 1200);
    } catch (err) {
      this.supported = false;
      try { this.ctx?.close(); } catch { /* already closed */ }
      this.ctx = null;
      this.nodes = null;
      this.G?.reportError?.('audio:unlock', err);
    }
  },

  buildGraph() {
    const ctx = this.ctx;
    const make = (value = 1) => { const g = ctx.createGain(); g.gain.value = value; return g; };
    const master = make(0);
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 10;
    comp.ratio.value = 3;
    comp.attack.value = 0.006;
    comp.release.value = 0.25;
    master.connect(comp);
    comp.connect(ctx.destination);
    const music = make(0);
    const sfx = make(0);
    const ui = make(0);
    const amb = make(0);
    music.connect(master);
    sfx.connect(master);
    ui.connect(master);
    amb.connect(master);
    this.nodes = { master, comp, music, sfx, ui, amb };
  },

  applySettings() {
    const s = settingsOf(this.G);
    this.muted = !!s.mute;
    this.levels = {
      master: this.muted ? 0 : clamp(Number(s.master) || 0, 0, 1),
      music: clamp(Number(s.music) || 0, 0, 1),
      sfx: clamp(Number(s.sfx) || 0, 0, 1),
      ambience: clamp(Number(s.ambience) || 0, 0, 1),
    };
    if (!this.ctx || !this.nodes) return;
    const t = this.ctx.currentTime;
    const set = (node, value) => {
      try { node.gain.setTargetAtTime(value, t, 0.05); } catch { node.gain.value = value; }
    };
    set(this.nodes.master, this.levels.master);
    set(this.nodes.music, this.levels.music);
    set(this.nodes.sfx, this.levels.sfx);
    set(this.nodes.ui, this.levels.sfx);
    set(this.nodes.amb, this.levels.ambience);
    if (!this.muted) this.kick();
  },

  audioLevel(bus) {
    const l = this.levels;
    if (bus === 'music') return l.master * l.music;
    if (bus === 'ui') return l.master * l.sfx;
    if (bus === 'amb') return l.master * l.ambience;
    return l.master * l.sfx;
  },

  preload() {
    for (const id of ['sfx_ui_move', 'sfx_ui_confirm', 'sfx_coin_1', 'sfx_step_grass_1']) this.ensure(id);
  },

  kick() {
    this.acc = 1;
  },

  ensure(id) {
    if (!this.ctx || !id) return Promise.resolve(null);
    const old = this.cache.get(id);
    if (old) {
      old.used = performance.now();
      return old.p;
    }
    const entry = { state: 'loading', buf: null, p: null, used: performance.now(), inUse: 0 };
    this.cache.set(id, entry);
    entry.p = (async () => {
      try {
        const res = await fetch(`assets/${this.fileOf(id)}`);
        if (!res.ok) throw new Error(`audio ${id}: ${res.status}`);
        const data = await res.arrayBuffer();
        const buf = await this.ctx.decodeAudioData(data);
        entry.buf = buf;
        entry.state = 'ok';
        this.evict();
        return buf;
      } catch (err) {
        entry.state = 'error';
        this.errors.push({ id, message: String(err?.message || err) });
        console.warn('[audio] cannot load', id, err?.message || err);
        return null;
      }
    })();
    return entry.p;
  },

  evict() {
    if (this.cache.size <= CACHE_LIMIT) return;
    const idle = [];
    for (const [id, entry] of this.cache) {
      if (!entry.inUse && entry.state !== 'loading') idle.push([id, entry]);
    }
    idle.sort((a, b) => a[1].used - b[1].used);
    for (const [id, entry] of idle) {
      if (this.cache.size <= CACHE_LIMIT) break;
      if (entry.inUse) continue;
      this.cache.delete(id);
    }
  },

  releaseUnused() {
    const evictKind = (prefix, keep) => {
      const list = [];
      for (const [id, entry] of this.cache) {
        if (id.startsWith(prefix) && !entry.inUse && entry.state === 'ok') list.push([id, entry]);
      }
      if (list.length <= keep) return;
      list.sort((a, b) => a[1].used - b[1].used);
      for (let i = 0; i < list.length - keep; i++) this.cache.delete(list[i][0]);
    };
    evictKind('bgm_', 2);
    evictKind('amb_', 4);
  },

  bus(bus) {
    const n = this.nodes;
    if (!n) return null;
    if (bus === 'ui') return n.ui;
    if (bus === 'amb') return n.amb;
    if (bus === 'music') return n.music;
    return n.sfx;
  },

  spatial(pos, range = 60) {
    const cam = this.G?.camera || this.G?.world3d?.camera;
    if (!pos || !Number.isFinite(pos.x) || !cam) return [1, 0];
    const dx = pos.x - cam.position.x;
    const dy = (pos.y ?? cam.position.y) - cam.position.y;
    const dz = pos.z - cam.position.z;
    const d = Math.hypot(dx, dy, dz);
    if (d >= range) return [0, 0];
    const k = d <= 4 ? 1 : 1 - (d - 4) / (range - 4);
    let pan = 0;
    const e = cam.matrixWorld?.elements;
    if (e && d > 0.5) pan = clamp((dx * e[0] + dy * e[1] + dz * e[2]) / d, -1, 1) * 0.8 * clamp(d / 6, 0, 1);
    return [k * k * (0.35 + 0.65 * k), pan];
  },

  play(name, opts = {}) {
    if (!this.ctx || !this.nodes) return null;
    const def = SOUNDS[name] || (this.hasFile(name) ? { ids: [name], vol: 0.6, cd: 0.04 } : null);
    if (!def?.ids?.length) return null;
    const now = performance.now() / 1000;
    const last = this.last.get(name);
    const cd = def.cd ?? 0.04;
    if (last !== undefined && now - last < cd) return null;
    const picked = pickVariant(def.ids, this.lastPick.get(name) ?? -1);
    if (!picked.id) return null;
    const [atten, pan] = this.spatial(opts.pos, def.range ?? 60);
    const vol = (def.vol ?? 0.6) * (opts.volume ?? 1) * atten * this.audioLevel(def.bus ?? 'sfx');
    if (vol <= 0.003) return null;
    this.last.set(name, now);
    this.lastPick.set(name, picked.index);
    const rate = (opts.rate ?? 1) * (1 + (Math.random() * 2 - 1) * (def.pitch ?? 0.03));
    const voice = { name, src: null, g: null, pan: null, dead: false, t0: performance.now(), cache: null };
    this.voices.push(voice);
    while (this.voices.length > VOICE_LIMIT) this.stopVoice(this.voices[0], 0.03);
    this.ensure(picked.id).then((buf) => {
      if (!buf || voice.dead) return;
      if (performance.now() - voice.t0 > PLAY_LATE_MS) { this.stopVoice(voice, 0); return; }
      this.startVoice(voice, buf, vol, rate, pan, def.bus ?? 'sfx', picked.id);
    });
    return voice;
  },

  startVoice(voice, buf, vol, rate, pan, bus, id) {
    if (!this.ctx || voice.dead) return;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    const gain = ctx.createGain();
    gain.gain.value = vol;
    src.connect(gain);
    let out = gain;
    if (pan && ctx.createStereoPanner) {
      const panner = ctx.createStereoPanner();
      panner.pan.value = pan;
      gain.connect(panner);
      out = panner;
      voice.pan = panner;
    }
    const dest = this.bus(bus);
    if (!dest) { this.stopVoice(voice, 0); return; }
    out.connect(dest);
    const entry = this.cache.get(id);
    if (entry) { entry.inUse += 1; entry.used = performance.now(); voice.cache = entry; }
    voice.src = src;
    voice.g = gain;
    src.onended = () => this.dropVoice(voice);
    try { src.start(ctx.currentTime + 0.005); } catch { this.dropVoice(voice); }
  },

  dropVoice(voice) {
    if (voice.dead) return;
    voice.dead = true;
    const i = this.voices.indexOf(voice);
    if (i >= 0) this.voices.splice(i, 1);
    if (voice.cache) {
      voice.cache.inUse = Math.max(0, voice.cache.inUse - 1);
      voice.cache = null;
    }
    try { voice.src?.disconnect(); voice.g?.disconnect(); voice.pan?.disconnect(); } catch { /* already gone */ }
  },

  stopVoice(voice, fade = 0.03) {
    if (!voice || voice.dead) return;
    if (voice.src && voice.g && this.ctx) {
      const t = this.ctx.currentTime;
      try {
        voice.g.gain.cancelScheduledValues(t);
        voice.g.gain.setValueAtTime(voice.g.gain.value, t);
        voice.g.gain.linearRampToValueAtTime(0, t + fade);
        voice.src.stop(t + fade + 0.02);
      } catch { /* not started */ }
    }
    this.dropVoice(voice);
  },

  loop(name, opts = {}) {
    const def = LOOPS[name] || (this.hasFile(name) ? { ids: [name], vol: 1 } : null);
    if (!def) return dummyLoop();
    const handle = {
      id: def.ids[0],
      name,
      def,
      target: 0,
      cur: 0,
      smooth: opts.smooth ?? 1.5,
      bus: opts.bus ?? def.bus ?? 'amb',
      fade: opts.fade ?? 2,
      src: null,
      g: null,
      panner: null,
      cache: null,
      waiting: false,
      stopping: false,
      dead: false,
      idle: 0,
      setVolume(v) {
        handle.target = Math.max(0, Number(v) || 0);
        if (handle.target > 0.001) handle.stopping = false;
        return handle;
      },
      stop(fade = handle.fade) {
        handle.stopping = true;
        handle.fade = Math.max(0.05, fade);
        handle.target = 0;
        return handle;
      },
      get playing() { return !!handle.src; },
    };
    handle.target = Math.max(0, opts.volume ?? 0);
    this.loops.add(handle);
    this.attachLoop(handle);
    return handle;
  },

  attachLoop(handle) {
    if (!this.ctx || handle.src || handle.waiting || handle.dead) return;
    handle.waiting = true;
    this.ensure(handle.id).then((buf) => {
      handle.waiting = false;
      if (!buf || handle.dead || handle.src || this.loops.has(handle) === false) return;
      const ctx = this.ctx;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      src.connect(gain);
      let out = gain;
      if (ctx.createStereoPanner) {
        const panner = ctx.createStereoPanner();
        panner.pan.value = 0;
        gain.connect(panner);
        out = panner;
        handle.panner = panner;
      }
      const dest = this.bus(handle.bus);
      if (!dest) { handle.dead = true; this.loops.delete(handle); return; }
      out.connect(dest);
      try { src.start(ctx.currentTime + 0.02); } catch { handle.dead = true; this.loops.delete(handle); return; }
      handle.src = src;
      handle.g = gain;
      const entry = this.cache.get(handle.id);
      if (entry) { entry.inUse += 1; handle.cache = entry; }
    });
  },

  killLoop(handle) {
    if (handle.dead) return;
    handle.dead = true;
    try { handle.src?.stop(); handle.src?.disconnect(); handle.g?.disconnect(); handle.panner?.disconnect(); } catch { /* already gone */ }
    if (handle.cache) {
      handle.cache.inUse = Math.max(0, handle.cache.inUse - 1);
      handle.cache = null;
    }
    handle.src = null;
    this.loops.delete(handle);
    this.releaseUnused();
  },

  updateLoops(dt) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    for (const handle of Array.from(this.loops)) {
      if (handle.dead) continue;
      const goal = handle.stopping ? 0 : handle.target * (handle.def.vol ?? 1);
      handle.cur += (goal - handle.cur) * (1 - Math.exp(-handle.smooth * dt));
      if (handle.g && Math.abs(handle.cur - (handle.sent ?? -1)) > 0.002) {
        handle.sent = handle.cur;
        try { handle.g.gain.setTargetAtTime(handle.cur, t, 0.04); } catch { handle.g.gain.value = handle.cur; }
      }
      if (!handle.src && !handle.waiting && !handle.stopping && handle.target > 0.01) this.attachLoop(handle);
      if (handle.stopping && handle.cur < 0.002) this.killLoop(handle);
    }
  },

  music(mood, opts = {}) {
    this.manualMood = mood;
    this.setMusic(MUSIC[mood] || mood, opts.fade ?? 2);
  },

  setMusic(id, fade = 2.5) {
    if (!this.ctx || !this.nodes || !id || this.muted) return;
    let live = null;
    for (const deck of this.decks) {
      if (deck.id === id && !deck.dead) {
        live = deck;
        deck.target = 1;
        deck.fade = Math.max(0.1, fade);
        deck.stopping = false;
      } else {
        deck.target = 0;
        deck.fade = Math.max(0.1, fade);
      }
    }
    if (!live) {
      live = { id, level: 0, target: 1, fade: Math.max(0.1, fade), src: null, g: null, cache: null, waiting: false, dead: false, sent: -1 };
      this.decks.push(live);
      this.attachDeck(live);
    }
  },

  attachDeck(deck) {
    if (!this.ctx || !this.nodes || deck.src || deck.waiting || deck.dead) return;
    deck.waiting = true;
    this.ensure(deck.id).then((buf) => {
      deck.waiting = false;
      if (!buf || deck.dead || deck.src) return;
      const info = this.manifestEntry(deck.id);
      const loopStart = Math.max(0, Number(info?.loopStart) || 0);
      const ctx = this.ctx;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      if (loopStart > 0 && loopStart < buf.duration - 1) {
        src.loopStart = loopStart;
        src.loopEnd = buf.duration;
      }
      const gain = ctx.createGain();
      gain.gain.value = 0;
      src.connect(gain);
      gain.connect(this.nodes.music);
      try { src.start(ctx.currentTime + 0.05, loopStart < buf.duration ? loopStart : 0); } catch { deck.dead = true; return; }
      deck.src = src;
      deck.g = gain;
      const cache = this.cache.get(deck.id);
      if (cache) { cache.inUse += 1; deck.cache = cache; }
    });
  },

  updateMusic(dt) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    for (const deck of Array.from(this.decks)) {
      if (deck.dead) continue;
      const step = dt / deck.fade;
      if (deck.level < deck.target) deck.level = Math.min(deck.target, deck.level + step);
      else if (deck.level > deck.target) deck.level = Math.max(deck.target, deck.level - step);
      if (deck.g && Math.abs(deck.level - deck.sent) > 0.002) {
        deck.sent = deck.level;
        try { deck.g.gain.setTargetAtTime(deck.level, t, 0.08); } catch { deck.g.gain.value = deck.level; }
      }
      if (deck.target > 0 && !deck.src && !deck.waiting) this.attachDeck(deck);
      if (deck.target <= 0 && deck.level <= 0.001) {
        deck.dead = true;
        try { deck.src?.stop(); deck.src?.disconnect(); deck.g?.disconnect(); } catch { /* already gone */ }
        if (deck.cache) { deck.cache.inUse = Math.max(0, deck.cache.inUse - 1); deck.cache = null; }
        const i = this.decks.indexOf(deck);
        if (i >= 0) this.decks.splice(i, 1);
        this.releaseUnused();
      }
    }
  },

  manifestEntry(id) {
    return this.audioInfo.get(id) || null;
  },

  nearHome(G, pos) {
    const h = G.homestead;
    if (!h || h.packed) return 0;
    const d = Math.hypot(pos.x - h.site.x, pos.z - h.site.z);
    return 1 - smooth(16, 48, d);
  },

  nearTown(G, pos) {
    let best = 0;
    for (const shop of G.city?.shops || []) {
      if (!Number.isFinite(shop.x) || !Number.isFinite(shop.z)) continue;
      const d = Math.hypot(pos.x - shop.x, pos.z - shop.z);
      best = Math.max(best, 1 - smooth(28, 68, d));
    }
    return best;
  },

  wetness(G, pos) {
    const w = G.world;
    if (!w?.isWater) return 0;
    let hits = 0;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      if (w.isWater(pos.x + Math.cos(a) * 14, pos.z + Math.sin(a) * 14)) hits += 1.4;
      if (w.isWater(pos.x + Math.cos(a) * 32, pos.z + Math.sin(a) * 32)) hits += 0.6;
    }
    if (w.isWater(pos.x, pos.z)) hits += 2;
    return clamp(hits / 12, 0, 1);
  },

  updateMotion(G, dt) {
    const p = G.player?.pos;
    if (!p) return;
    let dist = 0;
    if (this.lastPos) dist = Math.hypot(p.x - this.lastPos.x, p.y - this.lastPos.y, p.z - this.lastPos.z);
    this.lastPos = { x: p.x, y: p.y, z: p.z };
    if (dist > 40) dist = 0;
    this.speed = dt > 0 ? dist / dt : 0;
    const flying = !!G.player.flying;
    if (flying && this.speed > 7) this.flightTime += dt;
    else this.flightTime = Math.max(0, this.flightTime - dt * 2);
    const broom = this.broomLoop;
    if (broom) {
      const level = flying && this.speed > 2.5 ? clamp(this.speed / 26, 0.1, 0.9) : 0;
      broom.setVolume(level);
    }
    if (flying && G.player.flightState === 'boost' && this.speed > 20) {
      if (!this.boosting) this.play('broom_tailwind');
      this.boosting = true;
    } else {
      this.boosting = false;
    }
    const paused = G.titleOpen || G.shopOpen || G.bagOpen || G.settingsOpen || G.journalOpen || G.radialOpen;
    if (paused || G.mode !== 'avatar' || flying || !G.player.grounded) {
      this.stepAcc = 0;
      return;
    }
    this.stepAcc += dist;
    if (this.stepAcc < stepDistanceFor(this.speed)) return;
    this.stepAcc = 0;
    if (this.speed < 0.5) return;
    const kind = G.world?.surfaceAt?.(p.x, p.z) || 'grass';
    const nearCabin = this.nearHome(G, p) > 0.6;
    const sound = nearCabin ? 'step_wood' : stepSoundFor(kind, G.world?.isWater?.(p.x, p.z));
    this.play(sound, { volume: this.speed > 6 ? 0.9 : 0.75, pos: p });
  },

  // 1 inside the cabin (the balcony counts as outside), eased so stepping through the door is not abrupt.
  indoorLevel(G) {
    const a = getActor(G, G.mode === 'avatar' ? 'owner' : 'catgirl');
    const target = a?.space === 'home' && a.room !== 'balcony' ? 1 : 0;
    this._indoor = (this._indoor ?? target) + (target - (this._indoor ?? target)) * 0.08;
    return this._indoor;
  },

  updateDirector(G, dt) {
    const p = G.player?.pos;
    if (!p) return;
    const home = this.nearHome(G, p);
    const town = this.nearTown(G, p);
    const band = G.time?.band || 'afternoon';
    const mood = this.manualMood || moodFor({
      titleOpen: !!G.titleOpen,
      band,
      nearHome: home,
      nearTown: town,
      flying: !!G.player?.flying,
      speed: this.speed,
      flightTime: this.flightTime,
    });
    if (mood !== this.currentMood) {
      if (mood !== this.pendingMood) {
        this.pendingMood = mood;
        this.pendingSince = performance.now();
      }
      const urgent = mood === 'title' || this.currentMood === null;
      const hold = urgent ? 0 : mood === 'flight' ? 1.5 : 2.5;
      if (performance.now() - this.pendingSince >= hold * 1000) {
        this.currentMood = mood;
        this.pendingMood = null;
        this.setMusic(MUSIC[mood], mood === 'title' ? 2.5 : 3);
      }
    } else {
      this.pendingMood = null;
    }
    const wet = this.wetness(G, p);
    const region = G.world?.regionAt?.(p.x, p.z);
    const altitude = p.y - (G.world?.heightAt?.(p.x, p.z) ?? 0);
    const mountain = Math.max(region?.kind === 'rock' ? 1 : 0, smooth(55, 120, altitude));
    const targets = ambienceTargets({
      band,
      weather: G.time?.weather || 'sunny',
      wet,
      town,
      mountain,
      flying: !!G.player?.flying,
      speed: this.speed,
      title: !!G.titleOpen,
      indoor: this.indoorLevel(G),
    });
    const seen = new Set();
    for (const [id, level] of Object.entries(targets)) {
      seen.add(id);
      let bed = this.beds.get(id);
      if (bed?.dead) {
        this.beds.delete(id);
        bed = null;
      }
      if (level > 0.02) {
        if (!bed) {
          bed = this.loop(id, { volume: 0, bus: 'amb', smooth: 0.8, fade: 3 });
          this.beds.set(id, bed);
        }
        bed.stopping = false;
        bed.setVolume(level);
        bed.idle = 0;
      } else if (bed) {
        bed.setVolume(0);
        bed.idle += dt;
        if (bed.idle > 10) {
          bed.stop(3);
          this.beds.delete(id);
        }
      }
    }
    for (const [id, bed] of Array.from(this.beds)) {
      if (seen.has(id)) continue;
      bed.setVolume(0);
      bed.idle += dt;
      if (bed.idle > 10) {
        bed.stop(3);
        this.beds.delete(id);
      }
    }
  },

  update(G, dt) {
    if (!this.ctx) {
      const p = G.player?.pos;
      if (p) this.lastPos = { x: p.x, y: p.y, z: p.z };
      return;
    }
    this.updateMotion(G, dt);
    this.updateLoops(dt);
    this.updateMusic(dt);
    if (this.muted) return;
    this.acc += dt;
    if (this.acc >= 0.25) {
      const step = this.acc;
      this.acc = 0;
      this.updateDirector(G, step);
    }
  },

  debugSnapshot() {
    return {
      supported: this.supported,
      unlocked: !!this.ctx,
      state: this.ctx?.state || 'none',
      mood: this.currentMood,
      beds: Array.from(this.beds.keys()),
      voices: this.voices.length,
      errors: this.errors.slice(-4),
    };
  },
};
