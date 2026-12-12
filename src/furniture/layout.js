// Pure furniture geometry in cabin-local coordinates: footprints, overlap, placement checks and wall snapping.
const EPS = 0.012;
const WALL_SNAP = 0.45;
const GRID = 0.05;
export const QUARTER = Math.PI / 2;

const rect = (r) => ({ x0: r[0], z0: r[1], x1: r[2], z1: r[3] });
const inRect = (r, x, z) => x >= r.x0 - 1e-6 && x <= r.x1 + 1e-6 && z >= r.z0 - 1e-6 && z <= r.z1 + 1e-6;
const boxPoly = (b) => [[b.x0, b.z0], [b.x1, b.z0], [b.x1, b.z1], [b.x0, b.z1]];

// Yaw kept to quarter turns so footprints stay axis aligned and collision boxes stay exact.
export function snapYaw(yaw) {
  const q = Math.round((Number(yaw) || 0) / QUARTER);
  const n = ((q % 4) + 4) % 4;
  return n === 3 ? -QUARTER : n * QUARTER;
}

export function snapGrid(v, step = GRID) {
  return Math.round(v / step) * step;
}

// Builds the lookup tables once from data/home/interior.json.
export function buildSpace(data) {
  const floors = (data?.floors || []).map((f) => f.id);
  const body = data?.footprint ? rect(data.footprint) : null;
  const balcony = data?.balcony ? { floor: data.balcony.floor, ...rect(data.balcony.rect) } : null;
  const walls = {};
  const keepout = {};
  for (const id of floors) { walls[id] = []; keepout[id] = []; }
  for (const w of data?.walls || []) walls[w.floor]?.push({ ...rect(w.rect), kind: w.kind || 'wall' });
  for (const k of data?.keepout || []) keepout[k.floor]?.push({ ...rect(k.rect), why: k.why || 'keepout' });
  const floorY = {};
  for (const f of data?.floors || []) floorY[f.id] = f.y;
  return { floors, body, balcony, walls, keepout, floorY };
}

export function onFloor(space, floorId, x, z) {
  if (!space.floors.includes(floorId)) return false;
  if (space.body && inRect(space.body, x, z)) return true;
  return !!(space.balcony && space.balcony.floor === floorId && inRect(space.balcony, x, z));
}

// Half sizes along cabin x/z for a quarter-turn yaw.
export function halfSize(spec, yaw = 0) {
  const w = spec.size[0] / 2;
  const d = spec.size[2] / 2;
  const sideways = Math.abs(Math.sin(yaw)) > 0.5;
  return sideways ? { hx: d, hz: w } : { hx: w, hz: d };
}

export function footprintBox(item, spec, pad = 0) {
  const h = halfSize(spec, item.yaw || 0);
  return { x0: item.x - h.hx - pad, x1: item.x + h.hx + pad, z0: item.z - h.hz - pad, z1: item.z + h.hz + pad };
}

export function boxesOverlap(a, b, eps = EPS) {
  return a.x1 - eps > b.x0 && b.x1 - eps > a.x0 && a.z1 - eps > b.z0 && b.z1 - eps > a.z0;
}

// Local point of a placed item (slot or approach) in cabin-local coordinates.
export function localToCabin(item, lx, lz, out = { x: 0, z: 0 }) {
  const c = Math.cos(item.yaw || 0);
  const s = Math.sin(item.yaw || 0);
  out.x = item.x + lx * c + lz * s;
  out.z = item.z - lx * s + lz * c;
  return out;
}

// One placement check; returns { ok, reason, other? }. `placed` is the current furniture list.
export function checkPlacement(space, item, spec, placed, specOf) {
  if (!spec || !space.floors.includes(item.floorId)) return { ok: false, reason: 'outside' };
  const box = footprintBox(item, spec);
  for (const [x, z] of boxPoly(box)) {
    if (!onFloor(space, item.floorId, x, z)) return { ok: false, reason: 'outside' };
  }
  for (const w of space.walls[item.floorId] || []) {
    if (boxesOverlap(box, w)) return { ok: false, reason: 'wall' };
  }
  {
    for (const k of space.keepout[item.floorId] || []) {
      if (spec.place === 'rug' && k.why === 'door') continue;
      if (boxesOverlap(box, k)) return { ok: false, reason: k.why === 'stairs' ? 'stairs' : 'door' };
    }
  }
  for (const other of placed || []) {
    if (other === item || (item.uid && other.uid === item.uid) || other.floorId !== item.floorId) continue;
    const os = specOf(other.id);
    if (!os) continue;
    // Rugs lie flat: anything may stand on a rug, but two rugs do not stack.
    if ((os.place === 'rug') !== (spec.place === 'rug')) continue;
    if (boxesOverlap(box, footprintBox(other, os))) return { ok: false, reason: 'overlap', other };
  }
  return { ok: true };
}

// Pushes a wall-backed item flush against the closest wall face it is near, facing into the room.
export function snapToWall(space, item, spec, out = { ...item }) {
  Object.assign(out, item);
  if (!spec?.wall) return out;
  const depth = spec.size[2] / 2;
  let best = null;
  for (const w of space.walls[item.floorId] || []) {
    if (w.kind !== 'wall') continue;
    const faces = [
      { d: item.z - w.z1, along: item.x, a: w.x0, b: w.x1, axis: 'z', pos: w.z1, yaw: 0 },
      { d: w.z0 - item.z, along: item.x, a: w.x0, b: w.x1, axis: 'z', pos: w.z0, yaw: Math.PI },
      { d: item.x - w.x1, along: item.z, a: w.z0, b: w.z1, axis: 'x', pos: w.x1, yaw: QUARTER },
      { d: w.x0 - item.x, along: item.z, a: w.z0, b: w.z1, axis: 'x', pos: w.x0, yaw: -QUARTER },
    ];
    for (const f of faces) {
      if (f.d < -0.05 || f.d > WALL_SNAP + depth) continue;
      if (f.along < f.a || f.along > f.b) continue;
      if (!best || f.d < best.d) best = f;
    }
  }
  if (!best) return out;
  out.yaw = best.yaw;
  const off = depth + 0.005;
  if (best.axis === 'z') out.z = best.yaw === 0 ? best.pos + off : best.pos - off;
  else out.x = best.yaw > 0 ? best.pos + off : best.pos - off;
  return out;
}

// Collision boxes (cabin-local) for the `home:furniture` group; rugs do not block.
export function collisionItems(furniture, specOf, floorY) {
  const out = [];
  for (const f of furniture || []) {
    const spec = specOf(f.id);
    if (!spec || spec.place === 'rug') continue;
    const h = halfSize(spec, f.yaw || 0);
    const y0 = floorY[f.floorId] ?? 0;
    out.push({ shape: 'box', x: f.x, z: f.z, hw: Math.max(0.05, h.hx - 0.02), hd: Math.max(0.05, h.hz - 0.02), y0, y1: y0 + spec.size[1] });
  }
  return out;
}
