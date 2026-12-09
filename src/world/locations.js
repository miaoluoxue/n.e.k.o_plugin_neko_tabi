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

// Indoor spots follow the cabin wherever it is unpacked.
export const HOME_OFFSETS = {
  home_kitchen: { x: 5, z: 0 },
  home_living: { x: 0, z: 6 },
  home_bed: { x: -5, z: -2 },
  home_bath: { x: 8, z: -6 },
  yard: { x: 0, z: 14 },
};

export function locationOf(id) {
  return LOCATIONS[id] || LOCATIONS.home_living;
}

// World anchor for an activity location; writes into `out` when given to avoid allocation.
export function anchorOf(location, homeSite, out = { x: 0, z: 0 }) {
  const offset = HOME_OFFSETS[location];
  if (offset && homeSite && Number.isFinite(homeSite.x) && Number.isFinite(homeSite.z)) {
    out.x = homeSite.x + offset.x;
    out.z = homeSite.z + offset.z;
    return out;
  }
  const p = locationOf(location);
  out.x = p.x;
  out.z = p.z;
  return out;
}
