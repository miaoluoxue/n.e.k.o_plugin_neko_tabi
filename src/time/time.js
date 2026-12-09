// 1:1 game clock, seasons, time bands and weather scheduling.
const DAY = 86400;
const MAX_STEP = 7 * 86400;

const FALLBACK = {
  seasonDays: 7,
  weather: {
    sunny: { minHours: 3, maxHours: 7, cloud: 0.08, rain: 0, snow: 0, wind: 0.2, fog: 0.02, lightning: 0 },
    cloudy: { minHours: 2, maxHours: 5, cloud: 0.42, rain: 0, snow: 0, wind: 0.3, fog: 0.06, lightning: 0 },
    overcast: { minHours: 2, maxHours: 5, cloud: 0.78, rain: 0, snow: 0, wind: 0.35, fog: 0.12, lightning: 0 },
    drizzle: { minHours: 1, maxHours: 3, cloud: 0.7, rain: 0.35, snow: 0, wind: 0.3, fog: 0.18, lightning: 0 },
    rain: { minHours: 1, maxHours: 3, cloud: 0.86, rain: 0.75, snow: 0, wind: 0.5, fog: 0.28, lightning: 0 },
    storm: { minHours: 1, maxHours: 2, cloud: 0.98, rain: 1, snow: 0, wind: 0.95, fog: 0.3, lightning: 1 },
    fog: { minHours: 1, maxHours: 3, cloud: 0.55, rain: 0, snow: 0, wind: 0.08, fog: 1, lightning: 0 },
    wind: { minHours: 2, maxHours: 5, cloud: 0.35, rain: 0, snow: 0, wind: 1, fog: 0.08, lightning: 0 },
    snow: { minHours: 1, maxHours: 4, cloud: 0.8, rain: 0, snow: 0.7, wind: 0.35, fog: 0.3, lightning: 0 },
    blizzard: { minHours: 1, maxHours: 2, cloud: 0.96, rain: 0, snow: 1, wind: 1, fog: 0.65, lightning: 0 },
  },
  seasons: [
    { id: 'spring', name: '春', weather: { sunny: 3, cloudy: 2, overcast: 1, drizzle: 2, rain: 2, storm: 1, wind: 2, fog: 1 } },
  ],
};

const WEATHER_DEFAULT = { minHours: 2, maxHours: 5, cloud: 0.4, rain: 0, snow: 0, wind: 0.3, fog: 0.1, lightning: 0 };

function amount(value) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 0;
}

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
  const weather = {};
  const source = data.weather && Object.keys(data.weather).length ? data.weather : FALLBACK.weather;
  for (const [id, def] of Object.entries(source)) {
    weather[id] = { ...WEATHER_DEFAULT, ...(def && typeof def === 'object' ? def : {}) };
  }
  return {
    seasonDays: Math.max(1, Number(data.seasonDays) || FALLBACK.seasonDays),
    weather: Object.keys(weather).length ? weather : FALLBACK.weather,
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
  nextWeather: null,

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
    this.nextWeather = this.calendar.weather[t.nextWeather] ? t.nextWeather : null;
    this.sync(G);
    if (this.nextWeather && this.seasonWeight(this.nextWeather) <= 0) this.nextWeather = null;
    if (!Number.isFinite(this.weatherUntil) || this.weatherUntil <= this.now) this.rollWeather();
    else if (!this.nextWeather) this.nextWeather = this.pickWeather(this.weather);
    this._season = this.season;
    this._weather = this.weather;
    G.time = this;
  },

  update(G) {
    const real = Date.now();
    // Pinned by photo mode: the clock stands still and nothing is caught up afterwards.
    if (this.locked) {
      this.lastReal = real;
      this.sync(G);
      return;
    }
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
    const prevSeason = this._season;
    const prevWeather = this._weather;
    if (!this.muted && G?.log) {
      if (prevSeason !== undefined && season !== prevSeason) {
        G.log(G.t('log.season', { name: G.t(`season.${season}`) }));
      }
      if (prevWeather !== undefined && weather !== prevWeather) {
        G.log(G.t('log.weather', { name: G.t(`weather.${weather}`) }));
      }
    }
    if (prevSeason !== undefined && season !== prevSeason) {
      G?.events?.emit?.('season:changed', { season, previous: prevSeason, day: this.day });
    }
    if (prevWeather !== undefined && weather !== prevWeather) {
      G?.events?.emit?.('weather:changed', {
        weather, previous: prevWeather, season, amount: this.weatherAmount(),
      });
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

  seasonWeight(id, season = this.seasonAt(this.now)) {
    const weight = Number((season.weather || {})[id]);
    return Number.isFinite(weight) && weight > 0 ? weight : 0;
  },

  pickWeather(exclude = '') {
    const season = this.seasonAt(this.now);
    const pool = Object.entries(season.weather || {})
      .filter(([, weight]) => Number.isFinite(Number(weight)) && Number(weight) > 0);
    const base = pool.length ? pool : [['sunny', 1]];
    const options = base.length > 1 ? base.filter(([id]) => id !== exclude) : base;
    const total = options.reduce((sum, [, weight]) => sum + Number(weight), 0);
    let roll = Math.random() * total;
    let next = options[options.length - 1][0];
    for (const [id, weight] of options) {
      roll -= Number(weight);
      if (roll <= 0) { next = id; break; }
    }
    return next;
  },

  weatherDef(id = this.weather) {
    return this.calendar.weather[id] || WEATHER_DEFAULT;
  },

  weatherAmount() {
    const def = this.weatherDef();
    return {
      cloud: amount(def.cloud),
      rain: amount(def.rain),
      snow: amount(def.snow),
      wind: amount(def.wind),
      fog: amount(def.fog),
      lightning: amount(def.lightning),
    };
  },

  setWeather(id, seconds = 7200) {
    if (!this.calendar.weather[id]) return false;
    this.weather = id;
    this.nextWeather = this.pickWeather(id);
    this.weatherUntil = this.now + Math.max(60, Number(seconds) || 7200);
    return true;
  },

  rollWeather() {
    let next = this.nextWeather && this.calendar.weather[this.nextWeather] && this.seasonWeight(this.nextWeather) > 0
      ? this.nextWeather
      : this.pickWeather(this.weather);
    if (next === this.weather) next = this.pickWeather(this.weather);
    this.weather = next;
    this.nextWeather = this.pickWeather(next);
    const def = this.weatherDef(next);
    const min = Math.max(0.5, Number(def.minHours) || 2);
    const max = Math.max(min, Number(def.maxHours) || min);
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
      nextWeather: this.nextWeather,
    };
  },
};
