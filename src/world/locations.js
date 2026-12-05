// Shared anchors on the reference map: cabin and yard at the lake hill, shop at the lantern town.
export const LOCATIONS = {
  home_kitchen: { x: 305, z: 292 },
  home_living: { x: 300, z: 298 },
  home_bed: { x: 295, z: 290 },
  home_bath: { x: 308, z: 286 },
  yard: { x: 300, z: 306 },
  meadow: { x: 210, z: 280 },
  lake: { x: 180, z: 376 },
  shop: { x: 186, z: -110 },
};

export function locationOf(id) {
  return LOCATIONS[id] || LOCATIONS.home_living;
}
