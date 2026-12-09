// Local minimap projection: a window of the world centred on the player.
import { getActor } from '../core/actors.js';
export const MAP_SPAN = 560;

export function mapCenter(G) {
  const p = G.mode === 'avatar' ? G.player?.pos : (G.companion ? getActor(G, 'catgirl') : null);
  if (p && Number.isFinite(p.x) && Number.isFinite(p.z)) return { x: p.x, z: p.z };
  const home = G.world?.data?.home || { x: 300, z: 292 };
  return { x: home.x, z: home.z };
}

export function project(x, z, center, size, span = MAP_SPAN) {
  const k = size / span;
  return { x: (x - center.x) * k + size / 2, y: (z - center.z) * k + size / 2 };
}

export function inWindow(x, z, center, span = MAP_SPAN) {
  return Math.abs(x - center.x) <= span / 2 && Math.abs(z - center.z) <= span / 2;
}

// Player heading in world axes; on the map +z points down, so yaw 0 aims at the bottom.
export function forwardVector(yaw) {
  return { x: Math.sin(yaw || 0), z: Math.cos(yaw || 0) };
}

export function arrowPoints(yaw, size) {
  const f = forwardVector(yaw);
  const cx = size / 2;
  const cy = size / 2;
  const tip = { x: cx + f.x * 7, y: cy + f.z * 7 };
  const base = { x: cx - f.x * 2.5, y: cy - f.z * 2.5 };
  const side = { x: -f.z * 4.5, y: f.x * 4.5 };
  return {
    tip,
    left: { x: base.x + side.x, y: base.y + side.y },
    right: { x: base.x - side.x, y: base.y - side.y },
  };
}

export function nearbyRegions(G, center, span = MAP_SPAN) {
  const reach = span / 2;
  return (G.world?.data?.regions || []).filter((r) => Math.hypot(r.x - center.x, r.z - center.z) < reach + (r.r || 0));
}

export function nearbyMarks(G, center, span = MAP_SPAN) {
  const marks = [];
  for (const node of G.teleport?.nodes || []) {
    if (inWindow(node.x, node.z, center, span)) marks.push({ kind: 'gate', x: node.x, z: node.z, on: !!node.unlocked });
  }
  for (const shop of G.city?.shops || []) {
    if (inWindow(shop.x, shop.z, center, span)) marks.push({ kind: 'shop', x: shop.x, z: shop.z, on: G.city?.isOpen?.(shop, G) ?? true });
  }
  const home = G.homestead?.site || G.world?.homeSite || G.world?.data?.home;
  if (home && inWindow(home.x, home.z, center, span)) marks.push({ kind: 'home', x: home.x, z: home.z, on: true });
  return marks;
}
