// Select one eligible wish without prescribing a successor.
export function pickCandidate(G, cat) {
  const pool = cat.wishPool;
  const pending = cat.wishes.map(id => pool.find(w => w.id === id));
  const recent = G.economy?.history?.slice(-6) || [];
  let best = null, score = -Infinity;
  for (const w of pool) {
    const big = w.kind === 'place';
    if (pending.some(p => p && (p.kind === 'place') === big)) continue;
    if (big && (G.furniture.has(G, w.use) || G.homestead.stockCount?.(w.id) > 0)) continue;
    if (w.kind === 'garden' && (!G.farm || G.time.season === 'winter')) continue;
    if (w.kind === 'eat' && !G.city?.item?.(w.id)) continue;
    if (!Number.isFinite(cat._wishedAt) && w.starter) return w;
    let weight = w.season === G.time.season ? 2 : 1;
    if (w.kind === 'eat' && (cat.needs.mood < 50 || cat.needs.hunger < 45)) weight += 2;
    if (recent.some(r => r.kind === 'bag' && r.id === w.id)) weight += 1;
    if (recent.some(r => r.kind === 'wish' && r.id === w.id)) weight *= 0.1;
    const rank = Math.pow(Math.random(), 1 / weight);
    if (rank > score) { score = rank; best = w; }
  }
  return best;
}
