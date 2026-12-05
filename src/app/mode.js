// Observation and avatar mode switching.
export function createModes(G) {
  let current = G.mode;
  return {
    get current() { return current; },
    set(next, silent = false) {
      if (next !== 'observation' && next !== 'avatar') return;
      if (next === current) return;
      current = next;
      G.setMode(next);
      G.companion?.setMode?.(G, next);
      if (next === 'avatar') G.catgirl?.cancelGuide?.(G);
      if (!silent) G.log(G.t('log.mode', { mode: G.t(`mode.${next}`) }));
    },
  };
}
