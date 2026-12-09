// Audio names, music moods and pure director helpers.

const seq = (prefix, count, from = 1) => Array.from({ length: count }, (_, i) => `${prefix}_${i + from}`);

export const SOUNDS = {
  ui_move: { ids: ['sfx_ui_move', 'sfx_ui_move_2'], vol: 0.42, cd: 0.03, bus: 'ui' },
  ui_select: { ids: ['sfx_ui_confirm'], vol: 0.55, cd: 0.04, bus: 'ui' },
  ui_cancel: { ids: ['sfx_ui_cancel'], vol: 0.52, cd: 0.04, bus: 'ui' },
  ui_open: { ids: ['sfx_ui_open'], vol: 0.55, cd: 0.05, bus: 'ui' },
  ui_close: { ids: ['sfx_ui_close'], vol: 0.55, cd: 0.05, bus: 'ui' },
  ui_error: { ids: ['sfx_ui_error'], vol: 0.5, cd: 0.1, bus: 'ui' },
  ui_toggle: { ids: ['sfx_ui_toggle'], vol: 0.5, cd: 0.04, bus: 'ui' },
  ui_save: { ids: ['sfx_ui_save'], vol: 0.55, cd: 0.4, bus: 'ui' },
  ui_scroll: { ids: ['sfx_ui_scroll'], vol: 0.35, cd: 0.08, bus: 'ui' },
  buy: { ids: ['sfx_ui_buy'], vol: 0.7, cd: 0.1, bus: 'ui' },
  coin: { ids: seq('sfx_coin', 3), vol: 0.5, pitch: 0.05, cd: 0.05, bus: 'ui' },
  pickup: { ids: ['sfx_pickup_1', 'sfx_pickup_2'], vol: 0.52, pitch: 0.05, cd: 0.04 },
  pickup_gem: { ids: ['sfx_pickup_gem'], vol: 0.55, cd: 0.05 },
  door_open: { ids: ['sfx_door_open'], vol: 0.62, cd: 0.15 },
  door_close: { ids: ['sfx_door_close'], vol: 0.58, cd: 0.15 },
  door_creak: { ids: ['sfx_door_creak'], vol: 0.5, cd: 0.2 },
  lock_open: { ids: ['sfx_lock_open'], vol: 0.58, cd: 0.2 },
  switch: { ids: ['sfx_switch_1', 'sfx_switch_2'], vol: 0.48, cd: 0.08 },
  step_grass: { ids: seq('sfx_step_grass', 4), vol: 0.44, pitch: 0.07, cd: 0.06 },
  step_stone: { ids: seq('sfx_step_stone', 4), vol: 0.46, pitch: 0.06, cd: 0.06 },
  step_wood: { ids: seq('sfx_step_wood', 4), vol: 0.46, pitch: 0.06, cd: 0.06 },
  step_water: { ids: seq('sfx_splash', 3), vol: 0.42, pitch: 0.07, cd: 0.08 },
  broom_boost: { ids: ['sfx_whoosh_1', 'sfx_whoosh_3'], vol: 0.6, pitch: 0.05, cd: 0.25 },
  broom_turn: { ids: ['sfx_whoosh_2'], vol: 0.45, pitch: 0.06, cd: 0.2 },
  broom_tailwind: { ids: ['sfx_broom_tailwind'], vol: 0.62, pitch: 0, cd: 0.3 },
  teleport: { ids: ['sfx_teleport_1', 'sfx_teleport_2'], vol: 0.58, pitch: 0.04, cd: 0.2 },
  bell: { ids: seq('sfx_bell_small', 3), vol: 0.45, pitch: 0.03, cd: 0.1 },
  chime: { ids: ['sfx_wind_chime_1', 'sfx_wind_chime_2'], vol: 0.45, pitch: 0.04, cd: 0.3 },
  hit_wood: { ids: ['sfx_hit_wood'], vol: 0.55, pitch: 0.08, cd: 0.04 },
  wood_break: { ids: ['sfx_wood_break_1', 'sfx_wood_break_2'], vol: 0.7, pitch: 0.06, cd: 0.05 },
  hit_sun: { ids: ['sfx_hit_sun'], vol: 0.35, cd: 0.08 },
  splash: { ids: seq('sfx_splash', 3), vol: 0.55, pitch: 0.07, cd: 0.06 },
  cloth: { ids: ['sfx_cloth_rustle'], vol: 0.4, pitch: 0.08, cd: 0.1 },
  book_open: { ids: ['sfx_book_open'], vol: 0.5, cd: 0.1 },
  book_close: { ids: ['sfx_book_close'], vol: 0.5, cd: 0.1 },
  cast_fire: { ids: ['sfx_cast_fire', 'sfx_cast_fire_2'], vol: 0.68, pitch: 0.04, cd: 0.08 },
  cast_water: { ids: ['sfx_cast_water'], vol: 0.62, pitch: 0.03, cd: 0.1 },
  cast_ice: { ids: ['sfx_cast_ice'], vol: 0.6, cd: 0.12 },
  cast_wind: { ids: ['sfx_cast_wind'], vol: 0.58, cd: 0.1 },
  cast_thunder: { ids: ['sfx_cast_thunder'], vol: 0.68, cd: 0.15 },
  cast_earth: { ids: ['sfx_cast_earth'], vol: 0.66, cd: 0.15 },
  cast_sun: { ids: ['sfx_cast_sun'], vol: 0.6, cd: 0.2 },
  cast_moon: { ids: ['sfx_cast_moon'], vol: 0.58, cd: 0.15 },
  hit_fire: { ids: ['sfx_hit_fire'], vol: 0.6, pitch: 0.05, cd: 0.06 },
  hit_water: { ids: ['sfx_hit_water'], vol: 0.55, pitch: 0.05, cd: 0.05 },
  hit_ice: { ids: ['sfx_hit_ice'], vol: 0.55, pitch: 0.05, cd: 0.05 },
  hit_thunder: { ids: ['sfx_hit_thunder'], vol: 0.65, pitch: 0.04, cd: 0.08 },
  charge: { ids: ['sfx_charge'], vol: 0.5, cd: 0.6 },
  zap: { ids: ['sfx_zap_1'], vol: 0.55, pitch: 0.04, cd: 0.08 },
  ice_shatter: { ids: ['sfx_ice_shatter_1'], vol: 0.58, pitch: 0.05, cd: 0.06 },
  steam: { ids: ['sfx_steam_sizzle'], vol: 0.5, pitch: 0.05, cd: 0.1 },
  explosion_small: { ids: ['sfx_explosion_small'], vol: 0.6, cd: 0.08 },
  explosion_large: { ids: ['sfx_explosion_large'], vol: 0.72, cd: 0.12 },
  whoosh: { ids: ['sfx_whoosh_2'], vol: 0.5, pitch: 0.06, cd: 0.1 },
  levelup: { ids: ['sfx_levelup_chime'], vol: 0.55, cd: 0.8, bus: 'ui' },
};

export const LOOPS = {
  broom: { ids: ['sfx_broom_whoosh_loop'], vol: 0.5, bus: 'sfx' },
  rain: { ids: ['amb_rain'], vol: 0.7, bus: 'amb' },
  wind: { ids: ['amb_wind_high'], vol: 0.55, bus: 'amb' },
};

export const MUSIC = {
  title: 'bgm_title',
  home: 'bgm_home',
  sun: 'bgm_sun',
  dusk: 'bgm_dusk',
  night: 'bgm_night',
  town: 'bgm_town',
  flight: 'bgm_flight',
};

export function pickVariant(ids, last = -1) {
  if (!ids?.length) return { id: null, index: -1 };
  if (ids.length === 1) return { id: ids[0], index: 0 };
  let index = Math.floor(Math.random() * ids.length);
  if (index === last) index = (index + 1) % ids.length;
  return { id: ids[index], index };
}

export function stepSoundFor(kind = 'grass', wet = false) {
  if (wet || kind === 'water') return 'step_water';
  if (kind === 'town' || kind === 'home' || kind === 'rock') return 'step_stone';
  return 'step_grass';
}

export function stepDistanceFor(speed = 0) {
  return speed > 6 ? 2.3 : 1.8;
}

export function moodFor({ titleOpen = false, band = 'afternoon', nearHome = 0, nearTown = 0, flying = false, speed = 0, flightTime = 0 } = {}) {
  if (titleOpen) return 'title';
  if (flying && speed > 7 && flightTime > 2) return 'flight';
  if (nearTown > 0.5) return 'town';
  if (nearHome > 0.5 && band !== 'night') return 'home';
  if (band === 'night') return 'night';
  if (band === 'evening') return 'dusk';
  return 'sun';
}

export function ambienceTargets({ band = 'afternoon', weather = 'sunny', wet = 0, town = 0, mountain = 0, flying = false, speed = 0, title = false, indoor = 0 } = {}) {
  const night = band === 'night' ? 1 : band === 'evening' ? 0.28 : 0;
  const evening = band === 'evening' ? 0.72 : 0;
  const day = Math.max(0, 1 - night - evening);
  const open = Math.max(0, 1 - town);
  const dry = Math.max(0, 1 - wet);
  const quiet = title ? 0.45 : 1;
  const rain = { drizzle: 0.42, rain: 0.85, storm: 1 }[weather] || 0;
  const wind = { drizzle: 0.16, rain: 0.3, storm: 1, wind: 0.7, snow: 0.28, blizzard: 0.95 }[weather] || 0;
  const muffle = 1 - Math.max(rain * 0.4, weather === 'blizzard' ? 0.25 : 0);
  const out = {
    amb_meadow: day * open * dry * quiet * muffle,
    amb_forest_dusk: evening * open * dry * quiet * muffle,
    amb_night: night * open * dry * quiet * muffle,
    amb_town: town * 0.9 * quiet,
    amb_lake: wet * open * 0.9 * quiet,
    amb_mountain: mountain * open * 0.8 * quiet,
    amb_rain: rain * open * quiet,
    amb_wind_high: Math.min(1, wind + (flying ? 0.18 + Math.min(speed / 26, 1) * 0.32 : 0)),
  };
  // Inside the cabin the outdoor beds are muffled; rain on the roof stays clearly audible.
  if (indoor > 0) {
    const outside = 1 - 0.7 * indoor;
    for (const key of ['amb_meadow', 'amb_forest_dusk', 'amb_night', 'amb_town', 'amb_lake', 'amb_mountain']) out[key] *= outside;
    out.amb_rain *= 1 - 0.4 * indoor;
    out.amb_wind_high *= 1 - 0.75 * indoor;
  }
  for (const key of Object.keys(out)) if (out[key] < 0.01) out[key] = 0;
  return out;
}
