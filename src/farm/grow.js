// Pure yard-farm rules: plot records, growth settling, stages and planter fit on the terrain.
const HOUR = 3600;
const MAX_SETTLE = 14 * 86400;
export const RAIN = new Set(['drizzle', 'rain', 'storm']);

const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);

export function emptyPlot(slot) {
  return { slot, crop: null, growth: 0, wetUntil: 0, at: 0, plantedAt: 0, mulch: false };
}

// Built extra planters: unique slot numbers past the starter set; never throws.
export function cleanPlanters(raw, starter = 6) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const v of raw) {
    const slot = Math.floor(num(v, -1));
    if (slot >= starter && slot <= 63 && !out.includes(slot)) out.push(slot);
  }
  return out.sort((a, b) => a - b);
}

// Never throws: drops broken rows, keeps one row per slot.
export function cleanFarm(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  const seen = new Set();
  for (const r of raw) {
    if (!r || typeof r !== 'object') continue;
    const slot = Math.floor(num(r.slot, -1));
    if (slot < 0 || slot > 63 || seen.has(slot)) continue;
    seen.add(slot);
    out.push({
      slot,
      crop: typeof r.crop === 'string' && r.crop ? r.crop : null,
      growth: Math.max(0, num(r.growth)),
      wetUntil: Math.max(0, num(r.wetUntil)),
      at: Math.max(0, num(r.at)),
      plantedAt: Math.max(0, num(r.plantedAt)),
      mulch: !!r.mulch,
    });
  }
  return out.sort((a, b) => a.slot - b.slot);
}

export function inSeason(crop, seasonId) {
  return !Array.isArray(crop?.seasons) || crop.seasons.includes(seasonId);
}

// Advances growth from plot.at to now: only while wet, in season and not packed. Mulched soil grows `rate`
// times as fast. Mutates and returns plot.
export function settlePlot(plot, crop, now, seasonAt, packed = false, rate = 1.5) {
  if (!plot) return plot;
  if (!crop || packed || !(now > plot.at)) {
    if (now > plot.at || !crop) plot.at = Math.max(plot.at, now);
    return plot;
  }
  let t = Math.max(plot.at, now - MAX_SETTLE);
  const cap = num(crop.hours, 1);
  const k = plot.mulch ? Math.max(1, num(rate, 1)) : 1;
  while (t < now && plot.growth < cap) {
    const hourEnd = (Math.floor(t / HOUR) + 1) * HOUR;
    const seasonEnd = seasonAt?.nextBoundary?.(t) ?? Infinity;
    const wetEnd = plot.wetUntil > t ? plot.wetUntil : Infinity;
    const step = Math.min(hourEnd, seasonEnd, wetEnd, now) - t;
    if (!(step > 0)) break;
    if (t < plot.wetUntil && inSeason(crop, seasonAt ? seasonAt(t) : null)) {
      plot.growth = Math.min(cap, plot.growth + (k * Math.min(step, plot.wetUntil - t)) / HOUR);
    }
    t += step;
  }
  plot.at = now;
  return plot;
}

// 0 seeded, 1 sprout, 2 young, 3 grown, 4 ripe.
export function stageOf(plot, crop) {
  if (!plot?.crop || !crop) return -1;
  const k = plot.growth / Math.max(0.01, num(crop.hours, 1));
  if (k >= 1) return 4;
  if (k >= 0.66) return 3;
  if (k >= 0.33) return 2;
  if (k > 0.04) return 1;
  return 0;
}

// Picks the first crop the owner has seeds for and that may be sown now; writes { crop, held } into out.
export function pickSeed(crops, count, seasonId, out = { crop: null, held: false }) {
  out.crop = null;
  out.held = false;
  for (const c of crops || []) {
    if (!(count(c.seed) > 0)) continue;
    out.held = true;
    if (inSeason(c, seasonId)) { out.crop = c; break; }
  }
  return out;
}

// Where a planter goes: four corners sampled, box on the highest one, a skirt down to the lowest.
export function plotFit(box, plot, toWorld, heightAt, out = {}) {
  const hw = box.w / 2;
  const hd = box.d / 2;
  let hi = -Infinity;
  let lo = Infinity;
  const p = { x: 0, z: 0 };
  for (const [dx, dz] of [[-hw, -hd], [hw, -hd], [-hw, hd], [hw, hd]]) {
    toWorld(plot.x + dx, plot.z + dz, p);
    const h = heightAt(p.x, p.z);
    if (h > hi) hi = h;
    if (h < lo) lo = h;
  }
  toWorld(plot.x, plot.z, p);
  out.x = p.x;
  out.z = p.z;
  out.lx = plot.x;
  out.lz = plot.z;
  out.hi = hi;
  out.lo = lo;
  out.ok = Number.isFinite(hi) && hi - lo <= box.skirtMax;
  return out;
}
