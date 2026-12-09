// Camera routes for photo mode: cabin-local keyframes, Catmull-Rom curves and constant-speed playback.
const SAMPLES = 24;

// Keyframes are cabin-local: x/z in metres from the site (front of the cabin is +z), y above the cabin floor; l* is the look-at point.
export const PRESET_ROUTES = [
  { id: 'orbitLow', loop: true, keys: ring(13, 2.2, 1.8, 12) },
  { id: 'orbitHigh', loop: true, keys: ring(24, 11, 1, 12) },
  { id: 'approach', loop: false, keys: [
    { x: 2, y: 7, z: 36, lx: 0, ly: 2.5, lz: 0 },
    { x: 1, y: 4, z: 20, lx: 0, ly: 2, lz: 0 },
    { x: 3, y: 2.2, z: 10, lx: 0, ly: 1.6, lz: 2 },
  ] },
  { id: 'crane', loop: false, keys: [
    { x: 6, y: 1.4, z: 10, lx: 0, ly: 2, lz: 0 },
    { x: 10, y: 8, z: 16, lx: 0, ly: 1.5, lz: 0 },
    { x: 14, y: 22, z: 22, lx: 0, ly: 0, lz: 0 },
  ] },
  { id: 'pass', loop: false, keys: [
    { x: -16, y: 2.4, z: 13, lx: -4, ly: 2, lz: 0 },
    { x: 0, y: 2.4, z: 15, lx: 0, ly: 2, lz: 0 },
    { x: 16, y: 2.4, z: 13, lx: 4, ly: 2, lz: 0 },
  ] },
];

function ring(radius, height, lookY, count) {
  const keys = [];
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    keys.push({ x: Math.sin(a) * radius, y: height, z: Math.cos(a) * radius, lx: 0, ly: lookY, lz: 0 });
  }
  return keys;
}

function cr(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}

const FIELDS = ['x', 'y', 'z', 'lx', 'ly', 'lz'];

// Point on segment i at t in [0,1]; open routes repeat their end keys so the curve starts and stops on them.
export function pointAt(route, i, t, out = {}) {
  const k = route.keys;
  const n = k.length;
  const at = (j) => (route.loop ? k[((j % n) + n) % n] : k[Math.max(0, Math.min(n - 1, j))]);
  const a = at(i - 1); const b = at(i); const c = at(i + 1); const d = at(i + 2);
  for (const f of FIELDS) out[f] = cr(a[f], b[f], c[f], d[f], t);
  return out;
}

// Arc-length table so the camera moves at an even pace whatever the spacing of the keys.
export function buildRoute(def) {
  const keys = (def?.keys || []).filter((k) => FIELDS.every((f) => Number.isFinite(k?.[f])));
  const route = { id: def?.id || 'custom', loop: !!def?.loop && keys.length > 2, keys, segs: [], length: 0 };
  if (keys.length < 2) return route;
  const count = route.loop ? keys.length : keys.length - 1;
  const p = {};
  for (let i = 0; i < count; i++) {
    let px = keys[i].x; let py = keys[i].y; let pz = keys[i].z;
    let lx = keys[i].lx; let ly = keys[i].ly; let lz = keys[i].lz;
    let pos = 0; let look = 0;
    for (let s = 1; s <= SAMPLES; s++) {
      pointAt(route, i, s / SAMPLES, p);
      pos += Math.hypot(p.x - px, p.y - py, p.z - pz);
      look += Math.hypot(p.lx - lx, p.ly - ly, p.lz - lz);
      px = p.x; py = p.y; pz = p.z; lx = p.lx; ly = p.ly; lz = p.lz;
    }
    // A key that only turns the view still gets time on screen.
    const len = Math.max(pos, look * 0.3, 0.5);
    route.segs.push({ start: route.length, len });
    route.length += len;
  }
  return route;
}

// Sample by distance travelled; open routes ease in and out and stop on the last key.
export function sampleRoute(route, distance, out = {}) {
  if (!route.segs.length) return null;
  let s;
  if (route.loop) {
    s = ((distance % route.length) + route.length) % route.length;
  } else {
    const u = Math.max(0, Math.min(1, distance / route.length));
    s = u * u * (3 - 2 * u) * route.length;
  }
  let i = 0;
  while (i < route.segs.length - 1 && s > route.segs[i].start + route.segs[i].len) i++;
  const seg = route.segs[i];
  return pointAt(route, i, Math.max(0, Math.min(1, (s - seg.start) / seg.len)), out);
}

export function routeDone(route, distance) {
  return !route.loop && distance >= route.length;
}

// Cabin-local <-> world, turning with the site's yaw.
export function toWorld(k, site, baseY, out = {}) {
  const yaw = site?.yaw || 0;
  const c = Math.cos(yaw); const s = Math.sin(yaw);
  out.x = site.x + k.x * c + k.z * s;
  out.z = site.z - k.x * s + k.z * c;
  out.y = baseY + k.y;
  out.lx = site.x + k.lx * c + k.lz * s;
  out.lz = site.z - k.lx * s + k.lz * c;
  out.ly = baseY + k.ly;
  return out;
}

export function toLocal(w, site, baseY) {
  const yaw = site?.yaw || 0;
  const c = Math.cos(yaw); const s = Math.sin(yaw);
  const dx = w.x - site.x; const dz = w.z - site.z;
  const ldx = w.lx - site.x; const ldz = w.lz - site.z;
  const r = (v) => Math.round(v * 100) / 100;
  return {
    x: r(dx * c - dz * s), y: r(w.y - baseY), z: r(dx * s + dz * c),
    lx: r(ldx * c - ldz * s), ly: r(w.ly - baseY), lz: r(ldx * s + ldz * c),
  };
}
