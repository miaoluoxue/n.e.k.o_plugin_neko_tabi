// Ground breaks use nearby gathering slots without collecting anything.
const wet = new Set(['rain', 'drizzle', 'storm', 'snow', 'blizzard']);

export function outingTarget(G, companion, owner, seconds) {
  const t = seconds % 32;
  const slot = t < 5 ? 0 : t < 13 ? 1 : t < 20 ? 2 : t < 29 ? 3 : 0;
  if (!slot) return null;
  const rest = !wet.has(G.time?.weather) && (slot === 3 || (slot === 1 && G.catgirl?.needs?.energy < 35));
  if (slot === 3 && !rest) return null;
  const yaw = G.player.yaw || 0;
  const target = companion._outingTarget ??= {};
  target.lookX = owner.x;
  target.lookZ = owner.z;
  target.kind = rest ? 'rest' : slot === 2 ? 'greet' : 'look';
  if (target.kind === 'look') {
    const spot = G.gather?.nearbyFlower?.(owner);
    if (!spot) return null;
    const dx = spot.x - owner.x, dz = spot.z - owner.z;
    const scale = 1 - 0.75 / Math.hypot(dx, dz);
    target.x = owner.x + dx * scale;
    target.z = owner.z + dz * scale;
    target.lookX = spot.x;
    target.lookZ = spot.z;
  } else {
    const angle = yaw + (rest ? 1.4 : 0.35);
    target.x = owner.x + 1.65 * Math.sin(angle);
    target.z = owner.z + 1.65 * Math.cos(angle);
  }
  return target;
}
