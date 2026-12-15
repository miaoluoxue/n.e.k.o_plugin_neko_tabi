// Animate the eye targets after the mixer has sampled the body and mouth.
const keys = ['blinkLeft', 'blinkRight', 'lookLeft', 'lookRight', 'lookUp', 'lookDown'];

export function createEyes(mesh) {
  const dict = mesh?.morphTargetDictionary;
  const weights = mesh?.morphTargetInfluences;
  if (!weights || !keys.every(key => Number.isInteger(dict?.[key]))) return null;
  let blink = 1 + Math.random() * 2;
  let glance = 0.65, x = 0, y = 0, tx = 0, ty = 0, closed = 0;
  function set(left, right, horizontal, vertical) {
    weights[dict.blinkLeft] = left;
    weights[dict.blinkRight] = right;
    const open = 1 - Math.max(left, right);
    weights[dict.lookLeft] = Math.max(0, horizontal) * open;
    weights[dict.lookRight] = Math.max(0, -horizontal) * open;
    weights[dict.lookUp] = Math.max(0, vertical) * open;
    weights[dict.lookDown] = Math.max(0, -vertical) * open;
  }
  return {
    set,
    update(dt, sleeping) {
      closed = Math.max(0, Math.min(1, closed + (sleeping ? 5 : -6) * dt));
      blink -= dt;
      if (blink < -0.22) blink = 2.1 + Math.random() * 3.1;
      const lid = Math.max(closed, Math.min(1, -blink / 0.075, (blink + 0.22) / 0.115));
      glance -= dt;
      if (glance <= 0) {
        const center = tx !== 0 || ty !== 0;
        tx = center ? 0 : Math.random() * 1.6 - 0.8;
        ty = center ? 0 : Math.random() - 0.5;
        glance = center ? 1 + Math.random() * 2 : 0.45 + Math.random() * 0.65;
      }
      const ease = 1 - Math.exp(-18 * dt);
      x += (tx - x) * ease;
      y += (ty - y) * ease;
      set(lid, lid, x, y);
    },
  };
}
