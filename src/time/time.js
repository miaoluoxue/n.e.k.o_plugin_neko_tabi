// 1:1 game clock, seasons, time bands and weather scheduling.
const DAY = 86400;
const MAX_STEP = 7 * 86400;

const FALLBACK = {
  seasonDays: 28,
  weather: {
    sunny: { minHours: 3, maxHours: 7 },
    cloudy: { minHours: 2, maxHours: 5 },
    rain: { minHours: 1, maxHours: 3 },
    wind: { minHours: 2, maxHours: 5 },
    fog: { minHours: 1, maxHours: 3 },
    snow: { minHours: 1, maxHours: 4 },
  },
  seasons: [
    { id: 'spring', name: '春', weather: { sunny: 4, cloudy: 2, rain: 2, wind: 1, fog: 1 } },
  ],
};

function bandAt(sec) {
  const h = sec / 3600;
  if (h < 6) return 'night';
  if (h < 9) return 'morning';
  if (h < 12) return 'forenoon';
  if (h < 14) return 'noon';
  if (h < 18) return 'afternoon';
  if (h < 21) return 'evening';
  return 'night';
}

function normalized(raw) {
  const data = raw && typeof raw === 'object' ? raw : {};
  const seasons = Array.isArray(data.seasons) && data.seasons.length ? data.seasons : FALLBACK.seasons;
  return {
    seasonDays: Math.max(1, Number(data.seasonDays) || FALLBACK.seasonDays),
    weather: data.weather && typeof data.weather === 'object' ? data.weather : FALLBACK.weather,
    seasons,
  };
}

export const timeSystem = {
  name: 'time',
  calendar: FALLBACK,
  now: 0,
  scale: 1,
  lastReal: 0,
  muted: false,
  day: 1,
  season: 'spring',
  seasonDay: 1,

  async init(G) {
    try {
      const res = await fetch('data/world/seasons.json');
      this.calendar = normalized(res.ok ? await res.json() : null);
    } catch {
      this.calendar = normalized(null);
    }
    const t = G.state?.time || {};
    this.now = ((t.day ?? 1) - 1) * DAY + (t.secondsOfDay ?? 8 * 3600);
    const scale = Number(G.state?.settings?.timeScale ?? 1);
    this.scale = Number.isFinite(scale) ? Math.max(0, scale) : 1;
    this.lastReal = Date.now();
    this.weather = this.calendar.weather[t.weather] ? t.weather : 'sunny';
    this.weatherUntil = Number(t.weatherUntil) || 0;
    this.sync(G);
    if (!Number.isFinite(this.weatherUntil) || this.weatherUntil <= this.now) this.rollWeather();
    this._season = this.season;
    this._weather = this.weather;
    G.time = this;
  },

  update(G) {
    const real = Date.now();
    if (G.settingsOpen) {
      this.lastReal = real;
      this.sync(G);
      return;
    }
    if (!Number.isFinite(this.lastReal) || this.lastReal <= 0) {
      this.lastReal = real;
      this.sync(G);
      return;
    }
    const elapsed = Math.max(0, (real - this.lastReal) / 1000);
    this.lastReal = real;
    if (elapsed > 0) {
      this.advanceBy(Math.min(MAX_STEP, elapsed * this.scale), G);
      if (elapsed > 5 && this.scale > 0 && G.catgirl?.catchUp) {
        G.events.emit('time:jump', { seconds: Math.min(MAX_STEP, elapsed * this.scale) });
      }
    } else {
      this.sync(G);
    }
  },

  rebased() {
    this.lastReal = Date.now();
  },

  advance(G, seconds) {
    this.advanceBy(Math.min(MAX_STEP, Math.max(0, Number(seconds) || 0)), G);
  },

  advanceBy(seconds, G) {
    if (seconds <= 0) { this.sync(G); return; }
    this.now += seconds;
    for (let i = 0; i < 2000 && this.now >= this.weatherUntil; i++) this.rollWeather();
    if (this.now >= this.weatherUntil) this.weatherUntil = this.now + 3600;
    this.sync(G);
    this.announce(G);
  },

  announce(G) {
    const season = this.season;
    const weather = this.weather;
    if (!this.muted && G?.log) {
      if (this._season !== undefined && season !== this._season) {
        G.log(G.t('log.season', { name: G.t(`season.${season}`) }));
      }
      if (this._weather !== undefined && weather !== this._weather) {
        G.log(G.t('log.weather', { name: G.t(`weather.${weather}`) }));
      }
    }
    this._season = season;
    this._weather = weather;
  },

  seasonAt(now = this.now) {
    const day = Math.floor(now / DAY) + 1;
    const total = this.calendar.seasonDays * this.calendar.seasons.length;
    const index = Math.floor(((day - 1) % total) / this.calendar.seasonDays);
    return this.calendar.seasons[index] || this.calendar.seasons[0];
  },

  rollWeather() {
    const season = this.seasonAt(this.now);
    const pool = Object.entries(season.weather || {})
      .filter(([, weight]) => Number.isFinite(Number(weight)) && Number(weight) > 0);
    const base = pool.length ? pool : [['sunny', 1]];
    const options = base.length > 1 ? base.filter(([id]) => id !== this.weather) : base;
    const total = options.reduce((sum, [, weight]) => sum + Number(weight), 0);
    let roll = Math.random() * total;
    let next = options[options.length - 1][0];
    for (const [id, weight] of options) {
      roll -= Number(weight);
      if (roll <= 0) { next = id; break; }
    }
    const def = this.calendar.weather[next] || { minHours: 2, maxHours: 5 };
    const min = Math.max(0.5, Number(def.minHours) || 2);
    const max = Math.max(min, Number(def.maxHours) || min);
    this.weather = next;
    this.weatherUntil = this.now + (min + Math.random() * (max - min)) * 3600;
    return next;
  },

  sync(G) {
    const day = Math.floor(this.now / DAY) + 1;
    const secondsOfDay = this.now % DAY;
    const season = this.seasonAt(this.now);
    this.day = day;
    this.secondsOfDay = secondsOfDay;
    this.band = bandAt(secondsOfDay);
    this.season = season.id;
    this.seasonDay = ((day - 1) % this.calendar.seasonDays) + 1;
    G.time = this;
    G.time.dt = G.time.dt ?? 0;
  },

  clock() {
    const s = Math.floor(this.secondsOfDay);
    return `${String(Math.floor(s / 3600)).padStart(2, '0')}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}`;
  },

  snapshot() {
    return {
      day: this.day,
      secondsOfDay: this.secondsOfDay,
      season: this.season,
      seasonDay: this.seasonDay,
      weather: this.weather,
      weatherUntil: this.weatherUntil,
    };
  },
};
