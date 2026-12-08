// Smooth day/night phases and weather-aware colour moods.
export const SUN_TIMES = {
  spring: { rise: 6, set: 18 },
  summer: { rise: 5.2, set: 19.2 },
  autumn: { rise: 6.4, set: 17.6 },
  winter: { rise: 7.1, set: 16.9 },
};

const WEATHER = {
  sunny: { warmth: 1, glow: 1, star: 1, expose: 1, gray: 0 },
  cloudy: { warmth: 0.62, glow: 0.5, star: 0.35, expose: 0.96, gray: 0.12 },
  overcast: { warmth: 0.32, glow: 0.2, star: 0.08, expose: 0.9, gray: 0.3 },
  drizzle: { warmth: 0.34, glow: 0.15, star: 0, expose: 0.88, gray: 0.35 },
  rain: { warmth: 0.24, glow: 0.1, star: 0, expose: 0.82, gray: 0.42 },
  storm: { warmth: 0.1, glow: 0, star: 0, expose: 0.7, gray: 0.6 },
  fog: { warmth: 0.28, glow: 0.12, star: 0, expose: 0.86, gray: 0.25 },
  wind: { warmth: 0.78, glow: 0.75, star: 0.65, expose: 0.98, gray: 0.05 },
  snow: { warmth: 0.42, glow: 0.3, star: 0.05, expose: 0.9, gray: 0.08 },
  blizzard: { warmth: 0.2, glow: 0.08, star: 0, expose: 0.76, gray: 0.3 },
};

const SHADE = {
  sunny: [0, 0, 0, 0, 'multiply'],
  cloudy: [96, 110, 124, 0.05, 'multiply'],
  overcast: [72, 84, 98, 0.12, 'multiply'],
  drizzle: [58, 80, 104, 0.11, 'multiply'],
  rain: [46, 66, 90, 0.17, 'multiply'],
  storm: [18, 26, 40, 0.32, 'multiply'],
  fog: [198, 206, 214, 0.2, 'screen'],
  wind: [120, 130, 120, 0.02, 'multiply'],
  snow: [210, 224, 240, 0.1, 'screen'],
  blizzard: [214, 226, 240, 0.42, 'screen'],
};

const NIGHT = {
  top: [17, 26, 51], bottom: [43, 59, 91], fog: [27, 39, 64], sun: [139, 162, 214], hemi: 0.22,
};
const DAY = {
  top: [159, 208, 236], bottom: [232, 242, 244], fog: [207, 226, 232], sun: [255, 247, 223], hemi: 1.25,
};
const GOLD = {
  top: [124, 143, 189], bottom: [240, 181, 143], fog: [216, 168, 140], sun: [255, 179, 107], hemi: 0.75,
};
const GRAY = [110, 122, 136];

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const mix = (a, b, k) => a + (b - a) * k;
const smooth = (a, b, x) => {
  const t = clamp01((x - a) / (b - a || 1));
  return t * t * (3 - 2 * t);
};
const mixRgb = (a, b, k) => [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)];

export function sunTimes(season = 'spring') {
  return SUN_TIMES[season] || SUN_TIMES.spring;
}

export function sunAltitudeAt(hour, season = 'spring') {
  const { rise, set } = sunTimes(season);
  const h = ((Number(hour) % 24) + 24) % 24;
  if (h >= rise && h <= set) return Math.sin(Math.PI * (h - rise) / (set - rise));
  const distance = h < rise ? rise - h : h - set;
  return -Math.min(1, distance / 2.4);
}

export function daylightMood({ secondsOfDay = 0, season = 'spring', weather = 'sunny' } = {}) {
  const hour = (((Number(secondsOfDay) || 0) / 3600) % 24 + 24) % 24;
  const { rise, set } = sunTimes(season);
  const altitude = sunAltitudeAt(hour, season);
  const day = smooth(-0.04, 0.22, altitude);
  const night = 1 - smooth(-0.16, 0.05, altitude);
  const horizon = 1 - smooth(0.1, 0.42, altitude);
  const golden = smooth(-0.3, -0.02, altitude) * horizon;
  const dawn = golden * (hour < (rise + set) / 2 ? 1 : 0);
  const dusk = golden - dawn;
  const w = WEATHER[weather] || WEATHER.sunny;

  const dawnColor = [255, 176, 118];
  const duskColor = [255, 138, 100];
  const side = dawn + dusk > 0.001 ? dusk / (dawn + dusk) : 0.5;
  const glowRgb = mixRgb(dawnColor, duskColor, side);
  const glow = golden * w.glow;

  const base = SHADE[weather] || SHADE.sunny;
  const dayK = Math.max(day, golden * 0.5);
  let shadeAlpha = base[3] * (0.55 + 0.45 * dayK) + night * 0.18;
  let shadeRgb = [base[0], base[1], base[2]];
  if (night > 0.02) {
    const k = Math.min(0.55, night * 0.5);
    shadeRgb = mixRgb(shadeRgb, [28, 42, 70], k);
  }
  if (weather === 'sunny') shadeAlpha = night * 0.18;
  const phase = night > 0.72 ? 'night' : dawn > 0.28 ? 'dawn' : dusk > 0.28 ? 'dusk'
    : golden > 0.22 ? 'twilight' : day > 0.5 ? 'day' : 'twilight';

  return {
    hour, rise, set, altitude, phase,
    day, night, golden, dawn, dusk,
    referenceWarmth: clamp01(0.12 + golden * 0.62 * w.warmth + day * 0.1),
    starOpacity: night * w.star * (1 - golden * 0.72),
    exposure: w.expose,
    glow: { rgb: glowRgb.map(Math.round), opacity: glow * 0.55 },
    shade: { rgb: shadeRgb.map(Math.round), opacity: clamp01(shadeAlpha), blend: base[4] },
    flat: {
      top: mixRgb(mixRgb(NIGHT.top, DAY.top, day), GOLD.top, golden * 0.6),
      bottom: mixRgb(mixRgb(NIGHT.bottom, DAY.bottom, day), GOLD.bottom, golden * 0.7),
      fog: mixRgb(mixRgb(NIGHT.fog, DAY.fog, day), GOLD.fog, golden * 0.55),
      sun: mixRgb(mixRgb(NIGHT.sun, DAY.sun, day), GOLD.sun, golden * 0.8),
      hemi: mix(mix(NIGHT.hemi, DAY.hemi, day), GOLD.hemi, golden * 0.35),
    },
    gray: w.gray,
    weatherWarmth: w.warmth,
  };
}
