// Companion follow, Q form and commands; the only writer of the catgirl's actual position.
import { anchorOf } from '../world/locations.js';
import { getActor, trackActors } from '../core/actors.js';
import { buildRoutes, findRoute } from '../interior/path.js';

const EASE = 4;
const MAX_SPEED = 8;
const SNAP_DIST = 80;
// Cabin-local box inside which she follows indoor routes (house, porch and a margin around it).
const nearCabin = (p) => p.x > -9 && p.x < 9 && p.z > -10 && p.z < 9;

export const companionSystem = {
  name: 'companion',
  mode: 'observation',
  form: 'normal',
  pos: { x: 300, y: 0, z: 298 },
  pose: 'stand',
  yaw: 0,
  using: null,
  command: 'follow',
  _target: { x: 300, z: 298, floor: null, slot: null },
  _slotPt: {},
  _route: [],
  _routeKey: '',
  _routeAt: { floor: null, gx: 0, gz: 0 },
  _routes: null,
  _routesData: null,
  _routesFurniture: null,
  _way: { x: 0, z: 0 },
  _wl: { x: 0, z: 0 },
  _tl: { x: 0, z: 0 },
  _using: { uid: null, slot: 0 },
  _stair: { x: 0, y: 0, z: 0, yaw: 0 },
  _local: { x: 0, z: 0 },

  init(G) {
    this.mode = G.mode;
    G.companion = this;
    const saved = G.state?.companion;
    if (saved?.command === 'stay' || saved?.command === 'follow') this.command = saved.command;
    if (Number.isFinite(saved?.x) && Number.isFinite(saved?.z)) {
      this.placeAt(G, saved.x, saved.z, saved.y);
    } else {
      const t = this.resolve(G);
      this.placeAt(G, t.x, t.z);
    }
  },

  setMode(G, mode) {
    this.mode = mode;
    this.form = 'normal';
    if (mode === 'avatar') G.log(G.t('log.enterWorld'));
  },

  // Turns the catgirl's intent into a world target (reused object).
  resolve(G) {
    const it = G.catgirl?.intent?.();
    const t = this._target;
    t.slot = null;
    if (!it) { t.x = 300; t.z = 298; t.floor = null; return t; }
    if (it.kind === 'trip') { t.x = it.x; t.z = it.z; t.floor = null; return t; }
    if (it.spot) { t.x = it.spot.x; t.z = it.spot.z; t.floor = null; return t; }
    // An activity that reserved a piece of furniture walks to its slot instead of the room anchor.
    const claim = it.use;
    const pt = claim ? G.furniture?.slotPoint?.(G, claim.uid, claim.slot, this._slotPt) : null;
    if (pt) {
      t.x = pt.x;
      t.z = pt.z;
      t.floor = pt.floorId;
      t.slot = pt;
      return t;
    }
    return anchorOf(it.location, G.catgirl?.homeSite, t);
  },

  // Sits/lies her exactly on a slot once she is close; otherwise she stands.
  settle(pt, claim, dist) {
    if (pt && dist < 0.6) {
      this.pos.x = pt.x;
      this.pos.z = pt.z;
      this.pos.y = pt.y;
      this.yaw = pt.yaw;
      this.pose = pt.pose;
      this._using.uid = claim.uid;
      this._using.slot = claim.slot;
      this.using = this._using;
      return true;
    }
    this.pose = 'stand';
    this.using = null;
    return false;
  },

  groundAt(G, x, z, y = this.pos.y) {
    const refY = Number.isFinite(y) ? y : 0;
    if (G.collision?.groundAt) return G.collision.groundAt(x, z, refY + 0.75);
    const loc = G.interior?.locate?.(x, refY, z);
    if (loc?.space === 'home' && loc.floor) {
      const baseY = G.interior.baseY?.() ?? G.world?.heightAt?.(G.homestead?.site?.x ?? x, G.homestead?.site?.z ?? z) ?? 0;
      const floors = G.homestead?.data?.floors;
      if (Array.isArray(floors)) {
        for (let i = 0; i < floors.length; i++) {
          if (floors[i]?.id === loc.floor) return baseY + floors[i].y;
        }
      }
      return baseY + (loc.floor === '2F' ? 3.27 : 0.57);
    }
    return G.world?.heightAt?.(x, z) ?? 0;
  },

  // Next point to walk toward: straight at the target outside, around partitions and through doors near the cabin.
  steer(G, t) {
    const I = G.interior;
    const data = G.homestead?.data;
    if (!I?.toLocal || !data || G.homestead.packed) return t;
    const placed = G.homestead.property?.furniture || null;
    if (data !== this._routesData || placed !== this._routesFurniture) {
      this._routesData = data;
      this._routesFurniture = placed;
      this._routes = buildRoutes(data, placed, (id) => G.furniture?.entry?.(id));
      this._routeKey = '';
    }
    const me = I.toLocal(this.pos.x, this.pos.z, this._wl);
    const goal = I.toLocal(t.x, t.z, this._tl);
    if (!nearCabin(me) && !nearCabin(goal)) { this._routeKey = ''; return t; }
    const cat = getActor(G, 'catgirl');
    const floor = t.floor || (cat.space === 'home' ? cat.floor : null) || '1F';
    const route = this._routes?.[floor];
    if (!route) return t;
    // Re-plan when the floor or the goal (to 10 cm) changes; compared as numbers, no per-frame strings.
    const gx = Math.round(goal.x * 10);
    const gz = Math.round(goal.z * 10);
    const r = this._routeAt;
    if (!this._routeKey || r.floor !== floor || r.gx !== gx || r.gz !== gz || !this._route.length) {
      this._routeKey = 'set';
      r.floor = floor;
      r.gx = gx;
      r.gz = gz;
      findRoute(route, me.x, me.z, goal.x, goal.z, this._route);
    }
    // Drop waypoints already reached (the last one is the goal itself).
    while (this._route.length > 1 && Math.hypot(this._route[0].x - me.x, this._route[0].z - me.z) < 0.15) this._route.shift();
    const w = this._route[0];
    I.toWorld(w.x, w.z, this._way);
    return this._way;
  },

  // Indoors she keeps to the target floor (walking past the stairs must not lift her a storey).
  walkHeight(G, t) {
    if (t.floor && G.interior?.locate) {
      const loc = G.interior.locate(this.pos.x, this.pos.y, this.pos.z);
      if (loc.space === 'home' && loc.floor === t.floor) {
        const f = G.homestead?.data?.floors?.find?.((x) => x.id === t.floor);
        if (f) return (G.interior.baseY?.() ?? 0) + f.y;
      }
    }
    return this.groundAt(G, this.pos.x, this.pos.z, this.pos.y);
  },

  // Moves her instantly and puts her on the ground; y is kept when given (e.g. a saved upper floor).
  placeAt(G, x, z, y) {
    this._routeKey = '';
    this.pos.x = x;
    this.pos.z = z;
    this.pos.y = Number.isFinite(y) ? y : this.groundAt(G, x, z, this.pos.y);
  },

  // Sent on an errand by the owner (radial “家里”): she leaves their side until it is done.
  onErrand(G) {
    if (G.catgirl?.asked && G.catgirl.activity?.farm && !G.homestead?.packed) return true;
    const c = G.furniture?.claims?.catgirl;
    return !!(c && c.reason === 'activity' && G.catgirl?.asked);
  },

  update(G, dt) {
    if (this.mode === 'avatar' && !this.onErrand(G)) {
      const out = !(G.world?.isHome?.(G.player?.pos.x ?? 0, G.player?.pos.z ?? 0));
      this.form = out ? 'qpet' : 'normal';
      const share = G.furniture?.claims?.catgirl;
      const sharePt = share?.reason === 'share' ? G.furniture.slotPoint(G, share.uid, share.slot, this._slotPt) : null;
      if (sharePt && this.command === 'follow') {
        // She joins the bed or sofa the owner is using.
        const cat = getActor(G, 'catgirl');
        if (cat.space !== 'home' || cat.floor !== sharePt.floorId) this.placeAt(G, sharePt.ax, sharePt.az, sharePt.floorY);
        const dx = sharePt.x - this.pos.x;
        const dz = sharePt.z - this.pos.z;
        const d = Math.hypot(dx, dz);
        // Walks over at a steady pace whatever the frame rate, then settles on the slot.
        const step = Math.min(d, Math.max(3 * dt, d * (1 - Math.exp(-6 * dt))));
        if (d > 1e-6) { this.pos.x += (dx / d) * step; this.pos.z += (dz / d) * step; }
        this.pos.y = sharePt.floorY;
        this.settle(sharePt, share, Math.hypot(sharePt.x - this.pos.x, sharePt.z - this.pos.z));
        trackActors(G);
        return;
      }
      this.pose = 'stand';
      this.using = null;
      if (this.command === 'follow' && G.player) {
        const owner = getActor(G, 'owner');
        const cat = getActor(G, 'catgirl');
        if (owner?.space === 'home' && owner.floor && cat && ((cat.space === 'home' && cat.floor !== owner.floor) || (owner.floor === '2F' && cat.space !== 'home'))) {
          const pt = G.interior?.stairPoint?.(owner.floor, this._stair);
          if (pt) this.placeAt(G, pt.x, pt.z, pt.y);
        }
        let tx = G.player.pos.x + (this.form === 'qpet' ? 1.4 : 1.8);
        let tz = G.player.pos.z + 1.2;
        if (owner?.space === 'home' && G.interior?.toLocal && G.interior?.toWorld && G.homestead?.data?.footprint) {
          const fp = G.homestead.data.footprint;
          const bal = G.homestead.data.balcony?.rect;
          const loc = G.interior.toLocal(tx, tz, this._local);
          const maxZ = owner.floor === '2F' && bal ? bal[3] - 0.45 : fp[3] - 0.45;
          loc.x = Math.max(fp[0] + 0.45, Math.min(fp[2] - 0.45, loc.x));
          loc.z = Math.max(fp[1] + 0.45, Math.min(maxZ, loc.z));
          G.interior.toWorld(loc.x, loc.z, loc);
          tx = loc.x;
          tz = loc.z;
        }
        const k = 1 - Math.exp(-6 * dt);
        this.pos.x += (tx - this.pos.x) * k;
        this.pos.z += (tz - this.pos.z) * k;
        const ground = this.groundAt(G, this.pos.x, this.pos.z, this.pos.y);
        this.pos.y = G.player.flying ? G.player.pos.y + 0.85 : ground + (this.form === 'qpet' ? 0.05 : 0);
      }
    } else {
      this.form = 'normal';
      const t = this.resolve(G);
      const cat = getActor(G, 'catgirl');
      const upstairs = cat?.space === 'home' && cat.floor === '2F';
      const needStairs = !G.homestead?.packed && cat && (
        (t.floor && ((cat.space === 'home' && cat.floor !== t.floor)
          || (t.floor === '2F' && cat.space !== 'home' && Math.hypot(t.x - this.pos.x, t.z - this.pos.z) < 7)))
        // Leaving 2F for anywhere that is not 2F goes down the stairs first instead of over the balcony.
        || (upstairs && t.floor !== '2F'));
      if (needStairs) {
        const pt = G.interior?.stairPoint?.(t.floor || '1F', this._stair);
        if (pt) {
          this.placeAt(G, pt.x, pt.z, pt.y);
          trackActors(G);
          return;
        }
      }
      const goalDist = Math.hypot(t.x - this.pos.x, t.z - this.pos.z);
      const aim = goalDist > SNAP_DIST ? t : this.steer(G, t);
      const dx = aim.x - this.pos.x;
      const dz = aim.z - this.pos.z;
      const dist = aim === t ? goalDist : Math.max(Math.hypot(dx, dz), goalDist > 1e-4 ? 1e-3 : 0);
      if (goalDist > SNAP_DIST) {
        const pt = t.floor ? G.interior?.stairPoint?.(t.floor, this._stair) : null;
        const floorY = pt ? this.groundAt(G, t.x, t.z, pt.y) : undefined;
        this.placeAt(G, t.x, t.z, floorY);
      } else if (dist > 1e-4) {
        // Walk there: ease in near the target, never faster than MAX_SPEED (guiding moves at 7 m/s).
        // Waypoints are walked through at full pace; only the final approach eases in.
        const waypoint = aim !== t && Math.hypot(aim.x - t.x, aim.z - t.z) > 1e-3;
        const ease = waypoint ? Math.min(dist, Math.max(2.5 * dt, dist * (1 - Math.exp(-EASE * dt)))) : dist * (1 - Math.exp(-EASE * dt));
        const step = Math.min(ease, MAX_SPEED * dt);
        this.pos.x += (dx / dist) * step;
        this.pos.z += (dz / dist) * step;
        this.pos.y = this.walkHeight(G, t);
      } else {
        this.pos.y = this.walkHeight(G, t);
      }
      if (t.slot) this.settle(t.slot, G.catgirl?.intent?.().use, Math.hypot(t.x - this.pos.x, t.z - this.pos.z));
      else { this.pose = 'stand'; this.using = null; }
    }
    trackActors(G);
  },

  commandFollow() { this.command = 'follow'; },
  commandStay() { this.command = 'stay'; },

  snapshot() {
    return { form: this.form, command: this.command, x: this.pos.x, y: this.pos.y, z: this.pos.z };
  },
};
