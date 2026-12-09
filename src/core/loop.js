// Main frame loop: fixed step, update, late update, then render.
import { updateSystems, fixedUpdateSystems, lateUpdateSystems } from './systems.js';
import { canSampleQuality } from './auto-quality.js';

const FIXED_STEP = 1 / 60;
const MAX_STEPS = 5;

export function startLoop(G, render) {
  let last = performance.now();
  let acc = 0;
  const pauseQuality = () => G.autoQuality?.sample?.(0, false);
  globalThis.document?.addEventListener?.('visibilitychange', pauseQuality);
  globalThis.window?.addEventListener?.('blur', pauseQuality);
  function frame(now) {
    requestAnimationFrame(frame);
    const rawDt = Math.max(0, now - last);
    const dt = Math.max(0, Math.min(0.05, rawDt / 1000 || 0));
    last = now;
    G.time.dt = dt;
    if (G.autoQuality?.sample?.(rawDt, canSampleQuality(G))) {
      G.world3d?.applySettings?.(G);
    }
    try { G.input?.poll?.(G, dt); } catch (err) { G.reportError?.('input:poll', err); }
    acc = Math.min(acc + dt, FIXED_STEP * MAX_STEPS);
    while (acc >= FIXED_STEP) {
      fixedUpdateSystems(G, FIXED_STEP);
      acc -= FIXED_STEP;
    }
    updateSystems(G, dt);
    lateUpdateSystems(G, dt);
    try { render?.(G, dt); } catch (err) { G.reportError('render', err); }
    G.input?.endFrame?.();
  }
  requestAnimationFrame(frame);
}
