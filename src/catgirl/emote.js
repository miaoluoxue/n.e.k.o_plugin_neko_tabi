// Which little bubble floats over the catgirl right now: a pure read of her state, so it is easy to test.
export const EMOTES = ['zzz', 'heart', 'steam', 'exclaim', 'note', 'idea'];
const RESTING = new Set(['sleep', 'nap']);
const HAPPY_USE = new Set(['watch', 'bath']);

// Returns one of EMOTES or null. `petAt` is the game time of the last pat (heart for a few seconds).
export function emoteFor(G) {
  const cat = G?.catgirl;
  const comp = G?.companion;
  if (!cat || !comp) return null;
  const now = G.time?.now ?? 0;
  const claim = G.furniture?.claims?.catgirl || null;
  const using = !!comp.using;
  const lying = comp.pose === 'lie' || comp.pose === 'curl';
  if (lying && (RESTING.has(cat.activity?.id) || RESTING.has(claim?.type))) return 'zzz';
  if (Number.isFinite(cat._petAt) && now - cat._petAt >= 0 && now - cat._petAt < 4) return 'heart';
  if (claim?.reason === 'share' && using) return 'heart';
  if (comp.outing === 'look') return 'note';
  if (cat.activity?.id === 'cook' && using) return 'steam';
  // Out in the yard with the owner or after butterflies: a little tune.
  if (G.farm?.helping?.(G) && cat.activity?.id !== 'sleep') return 'note';
  if (G.yardLife?.chasing?.(G)) return 'note';
  if (cat.asked && !using) return 'exclaim';
  if (using && HAPPY_USE.has(claim?.type)) return 'note';
  if (cat.idea) return 'idea';
  return null;
}
