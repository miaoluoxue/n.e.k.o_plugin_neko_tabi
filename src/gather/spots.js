// Pure rules for wild gathering: deterministic spot layout, drop rolls and the picked-spot save record.

// Small integer hash -> [0, 1); the same cell always gives the same numbers.
export function hash01(ix, iz, salt = 0) {
  let h = Math.imul(ix | 0, 374761393) ^ Math.imul(iz | 0, 668265263) ^ Math.imul(salt | 0, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

function pickWeighted(weights, r) {
  let total = 0;
  for (const k in weights) total += Math.max(0, Number(weights[k]) || 0);
  if (total <= 0) return null;
  let t = r * total;
  for (const k in weights) {
    t -= Math.max(0, Number(weights[k]) || 0);
    if (t < 0) return k;
  }
  return null;
}

// One jittered candidate per global grid cell whose region has a weight table; water and shallows dropped.
export function buildSpots(cfg, regions, regionAt, heightAt) {
  const out = [];
  const cell = Math.max(4, Number(cfg?.cell) || 14);
  const keep = Math.max(0, Math.min(1, Number(cfg?.keep) || 0));
  const minH = Number(cfg?.minHeight) || 0;
  const kinds = new Set((cfg?.kinds || []).map((k) => k.id));
  const seen = new Set();
  for (const r of regions || []) {
    const table = cfg?.regions?.[r.kind];
    if (!table) continue;
    const ix0 = Math.floor((r.x - r.r) / cell);
    const ix1 = Math.floor((r.x + r.r) / cell);
    const iz0 = Math.floor((r.z - r.r) / cell);
    const iz1 = Math.floor((r.z + r.r) / cell);
    for (let ix = ix0; ix <= ix1; ix++) {
      for (let iz = iz0; iz <= iz1; iz++) {
        const id = `${ix}_${iz}`;
        if (seen.has(id)) continue;
        const cx = (ix + 0.5) * cell;
        const cz = (iz + 0.5) * cell;
        if (Math.hypot(cx - r.x, cz - r.z) > r.r) continue;
        if (regionAt(cx, cz)?.id !== r.id) continue;
        seen.add(id);
        if (hash01(ix, iz, 1) >= keep) continue;
        const x = cx + (hash01(ix, iz, 2) - 0.5) * cell * 0.8;
        const z = cz + (hash01(ix, iz, 3) - 0.5) * cell * 0.8;
        if (regionAt(x, z)?.id !== r.id) continue;
        const y = heightAt(x, z);
        if (!(y >= minH)) continue;
        const kind = pickWeighted(table, hash01(ix, iz, 4));
        if (!kind || !kinds.has(kind)) continue;
        out.push({ id, kind, x, z, y, rot: hash01(ix, iz, 5) * Math.PI * 2, ok: null });
      }
    }
  }
  return out;
}

// Ground around the spot is flat enough (four samples a metre out).
export function flatEnough(x, z, heightAt, slope = 0.9) {
  let lo = Infinity;
  let hi = -Infinity;
  for (const [dx, dz] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const h = heightAt(x + dx, z + dz);
    lo = Math.min(lo, h);
    hi = Math.max(hi, h);
  }
  return hi - lo <= slope;
}

export function inSeason(seasons, season) {
  return !Array.isArray(seasons) || !seasons.length || seasons.includes(season);
}

// What one pick yields this season: fixed drops plus maybe one seed that can be sown now.
export function rollDrops(kind, season, crops, rand = Math.random) {
  const out = [];
  for (const d of kind?.drops || []) {
    if (!d?.item || !inSeason(d.seasons, season)) continue;
    if (Number.isFinite(d.chance) && rand() >= d.chance) continue;
    const [a, b] = Array.isArray(d.n) ? d.n : [1, 1];
    const n = Math.round(a + rand() * Math.max(0, b - a));
    if (n > 0) out.push({ item: d.item, n });
  }
  const s = kind?.seeds;
  if (s && Array.isArray(s.from)) {
    const pool = s.from.filter((seed) => {
      const crop = (crops || []).find((c) => c.seed === seed);
      return !!crop && inSeason(crop.seasons, season);
    });
    if (pool.length && rand() < (Number(s.chance) || 0)) {
      out.push({ item: pool[Math.min(pool.length - 1, Math.floor(rand() * pool.length))], n: 1 });
    }
  }
  return out;
}

// Save record: keep only spots still regrowing.
export function cleanPicked(raw, now = 0) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const id of Object.keys(raw)) {
    const t = Number(raw[id]);
    if (typeof id === 'string' && Number.isFinite(t) && t > now) out[id] = t;
  }
  return out;
}
