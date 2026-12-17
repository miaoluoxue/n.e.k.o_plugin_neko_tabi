// Shared anchors on the integrated Four Realms map: cabin and yard at the central river valley, shop in Reedwater Town.
export const LOCATIONS = {
  home_kitchen: { x: 305, z: 292 },
  home_living: { x: 300, z: 298 },
  home_bed: { x: 295, z: 290 },
  home_bath: { x: 308, z: 286 },
  yard: { x: 300, z: 306 },
  meadow: { x: 210, z: 280 },
  lake: { x: 235, z: 450 },
  shop: { x: 186, z: -110 },
};

// Indoor spots follow the cabin wherever it is unpacked.
export const HOME_OFFSETS = {
  home_kitchen: { x: 2.4, z: -4.75, floor: '1F' },
  home_living: { x: 0.5, z: -1.5, floor: '1F' },
  home_bed: { x: -3.0, z: -3.6, floor: '2F' },
  home_bath: { x: 3.6, z: -4.4, floor: '2F' },
  yard: { x: 0, z: 14, floor: null },
};

export function locationOf(id) {
  return LOCATIONS[id] || LOCATIONS.home_living;
}

// World anchor for an activity location; writes into `out` when given to avoid allocation.
export function anchorOf(location, homeSite, out = { x: 0, z: 0, floor: null }) {
  const offset = HOME_OFFSETS[location];
  if (offset && homeSite && Number.isFinite(homeSite.x) && Number.isFinite(homeSite.z)) {
    out.x = homeSite.x + offset.x;
    out.z = homeSite.z + offset.z;
    out.floor = offset.floor ?? null;
    return out;
  }
  const p = locationOf(location);
  out.x = p.x;
  out.z = p.z;
  out.floor = null;
  return out;
}
