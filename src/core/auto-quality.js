// Session-only adaptive quality with real-frame windows and conservative recovery.
const LEVELS = ['low', 'med', 'high'];
const PANELS = ['title', 'settings', 'shop', 'bag', 'journal', 'radial', 'map', 'build', 'photo'];
export function canSampleQuality(G, doc = globalThis.document) {
  if (doc?.hidden || doc?.visibilityState === 'hidden' || doc?.hasFocus?.() === false
    || G.world3d?.ready !== true || G.loading || G.loadingOpen) return false;
  for (const name of PANELS) if (G[`${name}Open`]) return false;
  return true;
}

export function createAutoQuality({ warmup = 5000, windowMs = 3000, cooldown = 20000 } = {}) {
  let enabled = false, ceiling = 'high', level = 'high';
  let warm = warmup, cool = 0, elapsed = 0, frames = 0, slow = 0, fast = 0, paused = true;
  const clear = () => { elapsed = frames = slow = fast = 0; };
  return {
    get quality() { return level; },
    configure(settings = {}) {
      const next = LEVELS.includes(settings.quality) ? settings.quality : 'high';
      const on = settings.autoQuality === true;
      if (on !== enabled || next !== ceiling) {
        enabled = on; ceiling = next; level = next;
        warm = warmup; cool = 0; paused = true; clear();
      }
      if (!enabled) level = next;
      return level;
    },
    sample(ms, active = true) {
      if (!enabled || !active || !Number.isFinite(ms) || ms <= 0) {
        paused = true; warm = warmup; clear(); return false;
      }
      if (paused) { paused = false; return false; }
      cool = Math.max(0, cool - ms);
      if (warm > 0) { warm = Math.max(0, warm - ms); return false; }
      elapsed += ms; frames++;
      if (elapsed < windowMs) return false;
      const average = elapsed / frames;
      elapsed = frames = 0;
      if (cool > 0) { slow = fast = 0; return false; }
      slow = average > 26 ? slow + 1 : 0;
      fast = average < 18 ? fast + 1 : 0;
      const index = LEVELS.indexOf(level);
      const next = slow >= 2 && index > 0 ? index - 1
        : fast >= 6 && index < LEVELS.indexOf(ceiling) ? index + 1 : index;
      if (next === index) return false;
      level = LEVELS[next]; cool = cooldown; clear();
      return true;
    },
  };
}

export function effectiveQuality(G) {
  return G.state?.settings?.autoQuality === true && G.autoQuality
    ? G.autoQuality.quality : G.state?.settings?.quality || 'high';
}
