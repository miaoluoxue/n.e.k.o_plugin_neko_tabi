// Indoor walking routes in cabin-local coordinates: a small visibility graph around partitions and through doors.
const PAD = 0.28;      // clearance kept from walls while walking
const FPAD = 0.18;     // clearance kept from furniture
const CORNER = 0.5;    // how far route corners sit off a partition end

// Liang–Barsky clip of a segment against an axis-aligned box: [t0, t1] of the overlap, or null.
function clip(ax, az, bx, bz, r) {
  let t0 = 0;
  let t1 = 1;
  const dx = bx - ax;
  const dz = bz - az;
  const p = [-dx, dx, -dz, dz];
  const q = [ax - r.x0, r.x1 - ax, az - r.z0, r.z1 - az];
  for (let i = 0; i < 4; i++) {
    if (p[i] === 0) { if (q[i] < 0) return null; continue; }
    const t = q[i] / p[i];
    if (p[i] < 0) { if (t > t1) return null; if (t > t0) t0 = t; } else { if (t < t0) return null; if (t < t1) t1 = t; }
  }
  return t0 <= t1 ? [t0, t1] : null;
}

const inside = (r, x, z) => x >= r.x0 - 1e-6 && x <= r.x1 + 1e-6 && z >= r.z0 - 1e-6 && z <= r.z1 + 1e-6;

// Builds walls (padded) and route nodes per floor from data/home/interior.json.
// `furniture` (placed pieces) and `specOf` add each piece's footprint as an obstacle with corner nodes; rugs are walked on.
export function buildRoutes(data, furniture = null, specOf = null) {
  const out = {};
  const fp = data?.footprint;
  for (const f of data?.floors || []) {
    const walls = [...(data.walls || []), ...(data.routeBlocks || [])].filter((w) => w.floor === f.id).map((w) => ({
      x0: w.rect[0] - PAD, z0: w.rect[1] - PAD, x1: w.rect[2] + PAD, z1: w.rect[3] + PAD, kind: w.kind || 'wall',
    }));
    const doors = (data.doors || []).filter((d) => d.floor === f.id).map((d) => ({
      x0: d.rect[0], z0: d.rect[1], x1: d.rect[2], z1: d.rect[3], inside: d.inside, outside: d.outside,
    }));
    const nodes = [];
    for (const d of doors) {
      nodes.push({ x: d.inside[0], z: d.inside[1] });
      nodes.push({ x: d.outside[0], z: d.outside[1], outside: true });
    }
    // Corners around the ends of inner partitions (outer walls need none: rooms are convex boxes).
    for (const w of [...(data.walls || []), ...(data.routeBlocks || [])]) {
      if (w.floor !== f.id || (w.kind && w.kind !== 'wall') || !fp) continue;
      const [x0, z0, x1, z1] = w.rect;
      const outer = x0 <= fp[0] + 0.2 || x1 >= fp[2] - 0.2 || z0 <= fp[1] + 0.2 || z1 >= fp[3] - 0.2;
      if (outer) continue;
      for (const [cx, cz] of [[x0 - CORNER, z0 - CORNER], [x1 + CORNER, z0 - CORNER], [x0 - CORNER, z1 + CORNER], [x1 + CORNER, z1 + CORNER]]) {
        if (cx > fp[0] + 0.4 && cx < fp[2] - 0.4 && cz > fp[1] + 0.4 && cz < fp[3] - 0.4) nodes.push({ x: cx, z: cz });
      }
    }
    for (const f2 of furniture || []) {
      if (f2.floorId !== f.id) continue;
      const spec = specOf?.(f2.id);
      if (!spec || spec.place === 'rug') continue;
      const side = Math.abs(Math.sin(f2.yaw || 0)) > 0.5;
      const hx = (side ? spec.size[2] : spec.size[0]) / 2;
      const hz = (side ? spec.size[0] : spec.size[2]) / 2;
      const box = { x0: f2.x - hx - FPAD, z0: f2.z - hz - FPAD, x1: f2.x + hx + FPAD, z1: f2.z + hz + FPAD, kind: 'furniture' };
      walls.push(box);
      for (const [cx, cz] of [[box.x0 - 0.12, box.z0 - 0.12], [box.x1 + 0.12, box.z0 - 0.12], [box.x0 - 0.12, box.z1 + 0.12], [box.x1 + 0.12, box.z1 + 0.12]]) {
        if (!fp || (cx > fp[0] + 0.4 && cx < fp[2] - 0.4 && cz > fp[1] + 0.4 && cz < fp[3] - 0.4)) nodes.push({ x: cx, z: cz });
      }
    }
    // Ground floor: corners around the outside so a route from the door can reach the back of the cabin.
    if (f.id === (data.floors[0]?.id)) for (const [x, z] of data.outsideCorners || []) nodes.push({ x, z, outside: true });
    // A corner that lands inside another wall or piece is useless (and would let routes slip through it).
    const usable = nodes.filter((n) => !walls.some((w) => inside(w, n.x, n.z)));
    out[f.id] = { walls, doors, nodes: usable };
  }
  return out;
}

// A straight walk is clear when it hits no padded wall, except where the part inside the wall lies in a doorway.
// `ends` (start and goal of the whole route) may sit inside a piece of furniture: that piece does not block.
export function clear(route, ax, az, bx, bz, ends = null) {
  const dx = bx - ax;
  const dz = bz - az;
  for (const w of route.walls) {
    if (w.kind === 'furniture' && ends && (inside(w, ends[0], ends[1]) || inside(w, ends[2], ends[3]))) continue;
    const hit = clip(ax, az, bx, bz, w);
    if (!hit) continue;
    const x0 = ax + dx * hit[0];
    const z0 = az + dz * hit[0];
    const x1 = ax + dx * hit[1];
    const z1 = az + dz * hit[1];
    if (!route.doors.some((d) => inside(d, x0, z0) && inside(d, x1, z1))) return false;
  }
  return true;
}

// Shortest list of waypoints (excluding the start, including the goal) on one floor.
export function findRoute(route, ax, az, bx, bz, out = []) {
  out.length = 0;
  // A start inside a wall's clearance band (e.g. beside the stair flight) first steps out to the band's nearest edge.
  const w = route?.walls.find((r) => r.kind !== 'furniture' && inside(r, ax, az) && !route.doors.some((d) => inside(d, ax, az)));
  if (w) {
    const e = [[w.x0 - 0.01 - ax, 0], [w.x1 + 0.01 - ax, 0], [0, w.z0 - 0.01 - az], [0, w.z1 + 0.01 - az]].reduce((a, b) => (Math.abs(a[0] + a[1]) <= Math.abs(b[0] + b[1]) ? a : b));
    const sx = ax + e[0];
    const sz = az + e[1];
    if (!route.walls.some((r) => r.kind !== 'furniture' && inside(r, sx, sz))) {
      findRoute(route, sx, sz, bx, bz, out);
      if (out.length) out.unshift({ x: sx, z: sz });
      return out;
    }
  }
  const ends = [ax, az, bx, bz];
  if (!route || clear(route, ax, az, bx, bz, ends)) { out.push({ x: bx, z: bz }); return out; }
  const pts = [{ x: ax, z: az }, ...route.nodes, { x: bx, z: bz }];
  const n = pts.length;
  const goal = n - 1;
  const dist = new Array(n).fill(Infinity);
  const prev = new Array(n).fill(-1);
  const done = new Array(n).fill(false);
  dist[0] = 0;
  for (let k = 0; k < n; k++) {
    let u = -1;
    for (let i = 0; i < n; i++) if (!done[i] && (u < 0 || dist[i] < dist[u])) u = i;
    if (u < 0 || dist[u] === Infinity) break;
    if (u === goal) break;
    done[u] = true;
    for (let v = 0; v < n; v++) {
      if (done[v] || v === u) continue;
      if (!clear(route, pts[u].x, pts[u].z, pts[v].x, pts[v].z, ends)) continue;
      const d = dist[u] + Math.hypot(pts[v].x - pts[u].x, pts[v].z - pts[u].z);
      if (d < dist[v]) { dist[v] = d; prev[v] = u; }
    }
  }
  if (dist[goal] === Infinity) return out;
  const rev = [];
  for (let v = goal; v > 0; v = prev[v]) rev.push(pts[v]);
  for (let i = rev.length - 1; i >= 0; i--) out.push({ x: rev[i].x, z: rev[i].z });
  return out;
}
