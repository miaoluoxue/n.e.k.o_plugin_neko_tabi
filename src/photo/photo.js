// Photo mode for recording: hides every UI layer, can pin time of day and weather, and drives a free, orbiting or route camera.
import { PRESET_ROUTES, buildRoute, sampleRoute, routeDone, toWorld, toLocal } from './route.js';

export const TIME_PRESETS = [null, 6 * 3600, 12 * 3600, 17.5 * 3600, 19 * 3600, 22 * 3600];
export const WEATHER_PRESETS = [null, 'sunny', 'cloudy', 'drizzle', 'rain', 'snow', 'fog'];
export const CAMERA_MODES = ['follow', 'free', 'orbit', 'route'];
export const ROUTE_KEY = 'nekotabi.photo.route';
const ROUTE_SPEED = [1.2, 2.5, 5];
const MAX_KEYS = 24;
const DAY = 86400;
const FREE_SPEED = [2, 6, 18];
const ORBIT_SPEED = [0.04, 0.08, 0.16];

export const photoSystem = {
  name: 'photo',
  active: false,
  mode: 'follow',
  timeIndex: 0,
  weatherIndex: 0,
  speedIndex: 1,
  help: true,
  bubbles: true,
  cam: { x: 0, y: 0, z: 0 },
  orbit: { angle: 0, radius: 16, height: 7 },
  cutaway: false,
  routeIndex: 0,
  customKeys: [],
  route: null,
  routeDist: 0,
  routePaused: false,
  _pose: {},
  _world: {},
  _view: null,
  _helpT: 0,

  init(G) {
    this.G = G;
    G.photo = this;
    G.commands?.register('photo.toggle', () => ({ ok: true, active: this.toggle(G) }), { owner: 'photo' });
    G.commands?.register('photo.set', (p = {}) => this.set(G, p), { owner: 'photo' });
    this.customKeys = loadCustomKeys();
    if (typeof window !== 'undefined') window.addEventListener('keydown', (e) => this.onKey(G, e), true);
  },

  // Keys only while photo mode is open (F2 always toggles); they are swallowed so nothing else reacts.
  onKey(G, e) {
    if (e.repeat) return;
    if (e.code === 'F2') {
      if (G.titleOpen) return;
      e.preventDefault();
      e.stopPropagation();
      this.toggle(G);
      return;
    }
    if (!this.active) return;
    const act = {
      Escape: () => this.close(G),
      KeyV: () => this.cycleMode(G),
      KeyN: () => this.cycleTime(G),
      KeyG: () => this.cycleWeather(G),
      KeyH: () => { this.help = !this.help; this._helpT = 0; },
      KeyJ: () => { this.bubbles = !this.bubbles; },
      BracketLeft: () => { this.speedIndex = Math.max(0, this.speedIndex - 1); },
      BracketRight: () => { this.speedIndex = Math.min(2, this.speedIndex + 1); },
      ...(this.drives() ? { KeyX: () => { this.cutaway = !this.cutaway; } } : null),
      ...(this.mode === 'route' ? {
        KeyB: () => this.cycleRoute(G),
        KeyR: () => this.restartRoute(),
        Space: () => { this.routePaused = !this.routePaused; },
      } : null),
      ...(this.mode === 'free' ? {
        KeyK: () => this.addKey(G),
        Backspace: () => (e.shiftKey ? this.clearKeys() : this.removeKey()),
      } : null),
    }[e.code];
    if (!act) return;
    e.preventDefault();
    e.stopPropagation();
    act();
    this.render(G);
  },

  // True while the photo camera (free or orbit) has control, so the owner and her controls stand still.
  drives() {
    return this.active && this.mode !== 'follow';
  },

  // The photo cameras film the cabin whole from outside unless X asks for the dollhouse cut.
  exterior() {
    return this.drives() && !this.cutaway;
  },

  toggle(G) {
    return this.active ? !this.close(G) : this.open(G);
  },

  open(G) {
    if (this.active || G.titleOpen) return this.active;
    if (G.buildOpen) G.furniture?.closeBuild?.(G);
    for (const [flag, method] of [['settings', 'closeSettings'], ['shop', 'closeShop'], ['bag', 'closeBag'], ['journal', 'closeJournal'], ['map', 'closeWorldMap']]) {
      if (G[`${flag}Open`]) G.ui?.[method]?.();
    }
    if (G.radialOpen) G.ui?.radial?.close?.();
    G.combat?.cancelCharge?.(G);
    G.autoQuality?.sample?.(0, false);
    this.active = true;
    G.photoOpen = true;
    this.mode = 'follow';
    this.timeIndex = 0;
    this.weatherIndex = 0;
    this.help = true;
    this.bubbles = true;
    this.cutaway = false;
    this._helpT = 0;
    this.seedCamera(G);
    G.input?.clear?.();
    if (typeof document !== 'undefined') document.body.classList.add('photo-mode');
    this.render(G);
    G.events?.emit?.('photo:opened');
    return true;
  },

  close(G) {
    if (!this.active) return false;
    const paused = this.drives();
    this.active = false;
    G.photoOpen = false;
    if (paused) G.time?.rebased?.();
    this._view = null;
    G.input?.clear?.();
    if (typeof document !== 'undefined') document.body.classList.remove('photo-mode');
    G.events?.emit?.('photo:closed');
    return true;
  },

  set(G, p) {
    if (!this.active) this.open(G);
    if (p.mode && CAMERA_MODES.includes(p.mode)) this.setMode(G, p.mode);
    if (Number.isInteger(p.time)) this.setTime(G, p.time);
    if (Number.isInteger(p.weather)) this.setWeather(G, p.weather);
    this.render(G);
    return { ok: true, mode: this.mode, time: this.timeIndex, weather: this.weatherIndex };
  },

  seedCamera(G) {
    const w = G.world3d;
    const c = w?.camera?.position;
    if (c) { this.cam.x = c.x; this.cam.y = c.y; this.cam.z = c.z; }
    const s = G.homestead?.site || G.player?.pos || { x: 0, z: 0 };
    const cx = c ? c.x : s.x;
    const cz = c ? c.z : s.z;
    this.orbit.angle = Math.atan2(cx - s.x, cz - s.z);
    this.orbit.radius = Math.max(8, Math.min(40, Math.hypot(cx - s.x, cz - s.z) || 16));
  },

  setMode(G, mode) {
    const paused = this.drives();
    this.mode = mode;
    if (paused && !this.drives()) G.time?.rebased?.();
    if (mode !== 'follow') this.seedCamera(G);
    if (mode === 'route') this.selectRoute(G, this.routeIndex);
    G.input?.clear?.();
  },

  // Presets first, then the keys recorded in the free camera once there are at least two.
  routeList() {
    return this.customKeys.length >= 2 ? [...PRESET_ROUTES, { id: 'custom', loop: false, keys: this.customKeys }] : PRESET_ROUTES;
  },

  selectRoute(G, index) {
    const list = this.routeList();
    this.routeIndex = ((index % list.length) + list.length) % list.length;
    this.route = buildRoute(list[this.routeIndex]);
    this.restartRoute();
  },

  cycleRoute(G) {
    this.selectRoute(G, this.routeIndex + 1);
  },

  restartRoute() {
    this.routeDist = 0;
    this.routePaused = false;
  },

  frame(G, world3d) {
    const site = G.homestead?.site || G.player?.pos || { x: 0, z: 0 };
    const baseY = world3d?.homeGroup?.position?.y ?? (G.world?.heightAt?.(site.x, site.z) ?? 0);
    return { site, baseY };
  },

  // Free camera pose (position plus a point 10 m along the view) stored in cabin-local metres.
  addKey(G) {
    if (this.customKeys.length >= MAX_KEYS) return;
    const w = G.world3d;
    const yaw = w?.yaw || 0;
    const pitch = w?.pitch || 0;
    const pose = {
      x: this.cam.x, y: this.cam.y, z: this.cam.z,
      lx: this.cam.x - Math.sin(yaw) * Math.cos(pitch) * 10,
      ly: this.cam.y - Math.sin(pitch) * 10,
      lz: this.cam.z - Math.cos(yaw) * Math.cos(pitch) * 10,
    };
    const { site, baseY } = this.frame(G, w);
    this.customKeys.push(toLocal(pose, site, baseY));
    this.keysChanged();
  },

  removeKey() {
    if (!this.customKeys.length) return;
    this.customKeys.pop();
    this.keysChanged();
  },

  clearKeys() {
    this.customKeys = [];
    this.keysChanged();
  },

  keysChanged() {
    saveCustomKeys(this.customKeys);
    this.help = true;
    this._helpT = 0;
  },

  cycleMode(G) {
    this.setMode(G, CAMERA_MODES[(CAMERA_MODES.indexOf(this.mode) + 1) % CAMERA_MODES.length]);
  },

  setTime(G, index) {
    this.timeIndex = ((index % TIME_PRESETS.length) + TIME_PRESETS.length) % TIME_PRESETS.length;
  },

  cycleTime(G) {
    this.setTime(G, this.timeIndex + 1);
  },

  setWeather(G, index) {
    this.weatherIndex = ((index % WEATHER_PRESETS.length) + WEATHER_PRESETS.length) % WEATHER_PRESETS.length;
  },

  cycleWeather(G) {
    this.setWeather(G, this.weatherIndex + 1);
  },

  // Free camera: WASD along the view, Space/C up and down, Shift faster; mouse drag keeps turning the view.
  update(G, dt) {
    if (!this.active) return;
    this._helpT += dt;
    if (this.help && this._helpT > 6) { this.help = false; this.render(G); }
    const w = G.world3d;
    if (this.mode === 'free' && w && G.input) {
      const i = G.input;
      const f = (i.held?.('forward') ? 1 : 0) - (i.held?.('back') ? 1 : 0);
      const r = (i.held?.('right') ? 1 : 0) - (i.held?.('left') ? 1 : 0);
      const u = (i.held?.('jump') ? 1 : 0) - (i.held?.('descend') ? 1 : 0);
      const speed = FREE_SPEED[this.speedIndex] * (i.held?.('sprint') ? 3 : 1) * dt;
      const yaw = w.yaw || 0;
      const pitch = w.pitch || 0;
      // The game camera looks from yaw/pitch toward its target; the view direction is the reverse of that offset.
      const fx = -Math.sin(yaw) * Math.cos(pitch);
      const fz = -Math.cos(yaw) * Math.cos(pitch);
      const fy = -Math.sin(pitch);
      this.cam.x += (fx * f + Math.cos(yaw) * r) * speed;
      this.cam.z += (fz * f - Math.sin(yaw) * r) * speed;
      this.cam.y += (fy * f + u) * speed;
      const ground = (G.world?.heightAt?.(this.cam.x, this.cam.z) ?? 0) + 0.4;
      if (this.cam.y < ground) this.cam.y = ground;
    } else if (this.mode === 'orbit') {
      this.orbit.angle += ORBIT_SPEED[this.speedIndex] * dt;
    } else if (this.mode === 'route' && this.route && !this.routePaused && !routeDone(this.route, this.routeDist)) {
      this.routeDist += ROUTE_SPEED[this.speedIndex] * dt;
    }
  },

  // Called by three-world instead of its own camera when photo mode drives the camera; returns false to leave it alone.
  applyCamera(G, camera, world3d) {
    if (!this.active || this.mode === 'follow') return false;
    if (this.mode === 'free') {
      camera.position.set(this.cam.x, this.cam.y, this.cam.z);
      const yaw = world3d.yaw || 0;
      const pitch = world3d.pitch || 0;
      camera.lookAt(
        this.cam.x - Math.sin(yaw) * Math.cos(pitch),
        this.cam.y - Math.sin(pitch),
        this.cam.z - Math.cos(yaw) * Math.cos(pitch),
      );
      return true;
    }
    if (this.mode === 'route') {
      const { site, baseY } = this.frame(G, world3d);
      const k = this.route && sampleRoute(this.route, this.routeDist, this._pose);
      if (!k) return false;
      const p = toWorld(k, site, baseY, this._world);
      const ground = (G.world?.heightAt?.(p.x, p.z) ?? -Infinity) + 0.4;
      camera.position.set(p.x, Math.max(p.y, ground), p.z);
      camera.lookAt(p.lx, p.ly, p.lz);
      world3d.camTarget?.set?.(p.lx, p.ly, p.lz);
      return true;
    }
    const s = G.homestead?.site || G.player?.pos || { x: 0, z: 0 };
    const base = world3d.homeGroup?.position?.y ?? (G.world?.heightAt?.(s.x, s.z) ?? 0);
    const a = this.orbit.angle;
    camera.position.set(s.x + Math.sin(a) * this.orbit.radius, base + this.orbit.height, s.z + Math.cos(a) * this.orbit.radius);
    camera.lookAt(s.x, base + 1.6, s.z);
    return true;
  },

  // Small corner card listing the keys; it fades out by itself and H brings it back.
  render(G) {
    if (typeof document === 'undefined') return;
    let el = document.getElementById('photo-help');
    if (!el) {
      el = document.createElement('div');
      el.id = 'photo-help';
      document.body.append(el);
    }
    el.hidden = !this.active || !this.help;
    if (el.hidden) return;
    const t = TIME_PRESETS[this.timeIndex];
    const timeName = t === null ? G.t('photo.live') : `${String(Math.floor(t / 3600)).padStart(2, '0')}:${String(Math.round((t % 3600) / 60)).padStart(2, '0')}`;
    const wid = WEATHER_PRESETS[this.weatherIndex];
    el.textContent = G.t('photo.help', {
      mode: G.t(`photo.mode.${this.mode}`),
      time: timeName,
      weather: wid === null ? G.t('photo.live') : G.t(`weather.${wid}`),
      speed: this.speedIndex + 1,
      route: G.t(`photo.route.${this.routeList()[this.routeIndex]?.id || 'orbitLow'}`),
      paused: this.mode === 'route' && this.routePaused ? G.t('photo.paused') : '',
      keys: this.customKeys.length,
      cut: G.t(this.cutaway ? 'photo.cut.on' : 'photo.cut.off'),
    });
  },
};

function loadCustomKeys() {
  try {
    const raw = JSON.parse(globalThis.localStorage?.getItem(ROUTE_KEY) || '[]');
    return Array.isArray(raw) ? raw.filter((k) => k && typeof k === 'object').slice(0, MAX_KEYS) : [];
  } catch {
    return [];
  }
}

function saveCustomKeys(keys) {
  try { globalThis.localStorage?.setItem(ROUTE_KEY, JSON.stringify(keys)); } catch { /* storage full or blocked: keys stay for this session */ }
}

// Render-only clock view; simulation and save providers keep the authoritative clock.
export function presentationTime(G) {
  const photo = G.photo;
  const time = G.time;
  if (!time || !photo?.active || (!photo.timeIndex && !photo.weatherIndex)) return time;
  if (!photo._view || Object.getPrototypeOf(photo._view) !== time) photo._view = Object.create(time);
  const view = photo._view;
  const sec = TIME_PRESETS[photo.timeIndex] ?? time.secondsOfDay;
  view.secondsOfDay = sec;
  view.now = Math.floor(time.now / DAY) * DAY + sec;
  view.band = sec < 21600 ? 'night' : sec < 32400 ? 'morning' : sec < 43200 ? 'forenoon' : sec < 50400 ? 'noon' : sec < 64800 ? 'afternoon' : sec < 75600 ? 'evening' : 'night';
  view.weather = WEATHER_PRESETS[photo.weatherIndex] ?? time.weather;
  return view;
}
