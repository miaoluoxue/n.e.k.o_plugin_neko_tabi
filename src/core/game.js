// Global game context shared by all systems.
import { createEvents } from './events.js';

export const G = {
  version: '0.0.0',
  systems: [],
  sys: {},
  events: createEvents(),
  commands: null,
  mode: 'observation',
  titleOpen: false,
  shopOpen: false,
  buildOpen: false,
  bagOpen: false,
  settingsOpen: false,
  journalOpen: false,
  radialOpen: false,
  mapOpen: false,
  locale: 'zh-CN',
  localeData: {},
  t: (key) => key,
  time: { now: 0, dt: 0, day: 1, secondsOfDay: 8 * 3600, scale: 1, band: 'morning', weather: 'sunny' },
  state: null,
  host: null,
  world: null,
  collision: null,
  player: null,
  catgirl: null,
  companion: null,
  teleport: null,
  homestead: null,
  build: null,
  interior: null,
  interact: null,
  city: null,
  economy: null,
  ui: null,
  audio: null,
  input: null,

  setMode(mode) {
    if (mode === this.mode) return;
    const prev = this.mode;
    this.mode = mode;
    this.events.emit('mode:changed', { mode, prev });
  },

  log(text) {
    this.events.emit('log', { text, at: this.time.now });
  },

  reportError(where, err) {
    console.error(`[${where}]`, err);
    this.events.emit('error', { where, message: String(err?.message || err) });
  },
};
