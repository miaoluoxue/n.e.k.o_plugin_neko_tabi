// Main frame loop: fixed step, update, late update, then render.
import { updateSystems, fixedUpdateSystems, lateUpdateSystems } from './systems.js';

const FIXED_STEP = 1 / 60;
const MAX_STEPS = 5;

export function startLoop(G, render) {
  let last = performance.now();
  let acc = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.max(0, Math.min(0.05, (now - last) / 1000 || 0));
    last = now;
    G.time.dt = dt;
    acc = Math.min(acc + dt, FIXED_STEP * MAX_STEPS);
    while (acc >= FIXED_STEP) {
      fixedUpdateSystems(G, FIXED_STEP);
      acc -= FIXED_STEP;
    }
    updateSystems(G, dt);
    lateUpdateSystems(G, dt);
    try { render?.(G, dt); } catch (err) { G.reportError('render', err); }
  }
  requestAnimationFrame(frame);
}
