// Single read path for where the owner and the catgirl are: world position plus derived space/floor/room.
const cache = {
  owner: { id: 'owner', space: 'world', floor: null, room: null, x: 0, y: 0, z: 0, yaw: 0, pose: 'stand', using: null },
  catgirl: { id: 'catgirl', space: 'world', floor: null, room: null, x: 0, y: 0, z: 0, yaw: 0, pose: 'stand', using: null, form: 'normal' },
};
const last = { owner: { space: 'world', floor: null }, catgirl: { space: 'world', floor: null } };

function sourceOf(G, id) {
  return id === 'owner' ? G?.player : G?.companion;
}

// Returns a reused snapshot; callers must not keep it across frames or mutate it.
export function getActor(G, id) {
  const a = cache[id];
  if (!a) return null;
  const src = sourceOf(G, id);
  const p = src?.pos;
  a.x = Number.isFinite(p?.x) ? p.x : 0;
  a.y = Number.isFinite(p?.y) ? p.y : 0;
  a.z = Number.isFinite(p?.z) ? p.z : 0;
  a.yaw = Number.isFinite(src?.yaw) ? src.yaw : 0;
  a.pose = src?.pose || (id === 'owner' && src?.flying ? 'fly' : 'stand');
  a.using = src?.using || null;
  if (id === 'catgirl') a.form = src?.form || 'normal';
  const where = G?.interior?.locate?.(a.x, a.y, a.z);
  a.space = where?.space || 'world';
  a.floor = a.space === 'home' ? (where.floor ?? null) : null;
  a.room = a.space === 'home' ? (where.room ?? null) : null;
  return a;
}

export function sameSpace(a, b) {
  return !!a && !!b && a.space === b.space && (a.floor ?? null) === (b.floor ?? null);
}

export function distance(a, b) {
  if (!sameSpace(a, b)) return Infinity;
  return Math.hypot(a.x - b.x, a.z - b.z);
}

const TRACKED = ['owner', 'catgirl'];

// Emits actor:moved (and home:entered / home:exited) when a derived space or floor changes.
export function trackActors(G) {
  for (const id of TRACKED) {
    if (!sourceOf(G, id)?.pos) continue;
    const a = getActor(G, id);
    const prev = last[id];
    if (prev.space === a.space && prev.floor === a.floor) continue;
    const entered = prev.space !== 'home' && a.space === 'home';
    const exited = prev.space === 'home' && a.space !== 'home';
    prev.space = a.space;
    prev.floor = a.floor;
    G.events?.emit?.('actor:moved', { id, space: a.space, floor: a.floor });
    if (entered) G.events?.emit?.('home:entered', { id });
    if (exited) G.events?.emit?.('home:exited', { id });
  }
}

// Test helper: forget the last tracked space so a fresh game starts clean.
export function resetActorTracking() {
  for (const id of Object.keys(last)) { last[id].space = 'world'; last[id].floor = null; }
}
