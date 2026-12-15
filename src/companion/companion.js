// Companion follow, Q form and commands; the only writer of the catgirl's actual position.
import { outingTarget } from './outing.js';
import { anchorOf } from '../world/locations.js';
import { getActor, trackActors } from '../core/actors.js';
import { buildRoutes, findRoute } from '../interior/path.js';

const IDLE_SECONDS = 15;
const EASE = 4;
const MAX_SPEED = 8;
const SNAP_DIST = 80;
// Local avoidance: headings tried in turn (radians off the straight line), probe distance and body size.
const DETOURS = [0, 0.45, -0.45, 0.9, -0.9, 1.35, -1.35, 1.8, -1.8];
const PROBE = 0.9;
const BODY = 0.3;
const STUCK_AFTER = 2.5;   // seconds without getting closer before she hops to the owner's side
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
  _probe: { x: 0, y: 0, z: 0 },
  _dir: { x: 0, z: 0 },
  _pauseTime: 0,
  _anchorX: NaN, _anchorY: NaN, _anchorZ: NaN,
  _airborne: false,
  _side: 1,
  _stuckT: 0,
  _bestDist: Infinity,
  _stair: { x: 0, y: 0, z: 0, yaw: 0 },
  _local: { x: 0, z: 0 },

  init(G) {
    this._anchorX = NaN;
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
    this._anchorX = NaN;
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
    if (!w) return this.pos;
    I.toWorld(w.x, w.z, this._way);
    return this._way;
  },

  // True when a body standing at (x, z) would be pushed out of a tree, house, fence or wall.
  blocked(G, x, z, y) {
    const c = G.collision;
    if (!c?.resolve) return false;
    const p = this._probe;
    p.x = x;
    p.y = y;
    p.z = z;
    c.resolve(p, BODY, 1.2);
    return Math.abs(p.x - x) + Math.abs(p.z - z) > 0.02;
  },

  // Heading toward (ux, uz) bent left or right just enough to keep clear of what is ahead; keeps the side it chose.
  avoidDir(G, ux, uz) {
    const out = this._dir;
    for (let i = 0; i < DETOURS.length; i++) {
      const a = DETOURS[i] * this._side;
      const c = Math.cos(a);
      const s = Math.sin(a);
      const dx = ux * c - uz * s;
      const dz = ux * s + uz * c;
      if (!this.blocked(G, this.pos.x + dx * PROBE, this.pos.z + dz * PROBE, this.pos.y)) {
        if (i > 0 && DETOURS[i] < 0) this._side = -this._side;
        out.x = dx;
        out.z = dz;
        return out;
      }
    }
    out.x = ux;
    out.z = uz;
    return out;
  },

  // Walks `step` metres toward (tx, tz) around obstacles; if she makes no progress for a while she hops beside the owner.
  stepAround(G, tx, tz, step, dt, onStuck = 'owner') {
    const dx = tx - this.pos.x;
    const dz = tz - this.pos.z;
    const d = Math.hypot(dx, dz);
    if (d < 1e-4) return;
    const dir = this.avoidDir(G, dx / d, dz / d);
    this.pos.x += dir.x * step;
    this.pos.z += dir.z * step;
    G.collision?.resolve?.(this.pos, BODY, 1.2);
    // Progress check: getting at least 0.3 m closer every few seconds, or she is stuck.
    // A goal that moved further away (the owner walked on) restarts the check.
    if (d > this._bestDist + 0.5) this._bestDist = d;
    if (d < this._bestDist - 0.3 || d < 2.5) {
      this._bestDist = d;
      this._stuckT = 0;
    } else {
      this._stuckT += dt;
      if (this._stuckT > STUCK_AFTER) {
        this._stuckT = 0;
        this._bestDist = Infinity;
        if (onStuck === 'owner') this.hopBehindOwner(G);
        else this.hopAhead(G, tx, tz);
      }
    }
  },

  // On her own (observation mode): skip a little way past whatever holds her up, or to the goal itself.
  hopAhead(G, tx, tz) {
    const dx = tx - this.pos.x;
    const dz = tz - this.pos.z;
    const d = Math.hypot(dx, dz) || 1;
    for (let k = 2.5; k < d; k += 1.5) {
      const x = this.pos.x + (dx / d) * k;
      const z = this.pos.z + (dz / d) * k;
      const y = this.groundAt(G, x, z, this.pos.y);
      if (!this.blocked(G, x, z, y)) { this.placeAt(G, x, z, y); return; }
    }
    this.placeAt(G, tx, tz);
  },

  hopBehindOwner(G) {
    const p = G.player?.pos;
    if (!p) return;
    const yaw = G.player.yaw || 0;
    for (const back of [1.4, 0.8, 0]) {
      const x = p.x - Math.sin(yaw) * back;
      const z = p.z - Math.cos(yaw) * back;
      if (back === 0 || !this.blocked(G, x, z, p.y)) {
        this.placeAt(G, x, z, p.y);
        G.events?.emit?.('companion:hopped');
        return;
      }
    }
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
    if (G.catgirl?.cafeShift) return true;
    if (G.catgirl?.asked && (G.catgirl.activity?.farm || G.catgirl.activity?.yard) && !G.homestead?.packed) return true;
    const c = G.furniture?.claims?.catgirl;
    return !!(c && c.reason === 'activity' && G.catgirl?.asked);
  },

  followPause(G, dt, outside) {
    const p = G.player?.pos;
    const air = !!G.player?.flying;
    if (!p || !outside || this.command !== 'follow' || (!air && G.player.grounded === false)) {
      this._anchorX = NaN;
      return 0;
    }
    if (!Number.isFinite(this._anchorX) || air !== this._airborne ||
      Math.hypot(p.x - this._anchorX, p.z - this._anchorZ, (p.y ?? 0) - this._anchorY) > 0.08) {
      this._anchorX = p.x;
      this._anchorY = p.y ?? 0;
      this._anchorZ = p.z;
      this._airborne = air;
      this._pauseTime = 0;
    } else if (!G.titleOpen && !G.photoOpen && !G.time?.muted) this._pauseTime += dt;
    return Math.max(0, this._pauseTime - (air ? 1 : IDLE_SECONDS));
  },

  update(G, dt) {
    this.outing = null;
    if (this.mode === 'avatar' && !this.onErrand(G)) {
      const out = !(G.world?.isHome?.(G.player?.pos.x ?? 0, G.player?.pos.z ?? 0));
      const pause = this.followPause(G, dt, out);
      this.form = out && (!pause || G.player.flying) ? 'qpet' : 'normal';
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
      // Farming together: she walks over to the planter she is helping with.
      const help = this.command === 'follow' && this.form === 'normal' ? G.farm?.helpSpot?.(G) : null;
      if (help) {
        const d = Math.hypot(help.x - this.pos.x, help.z - this.pos.z);
        const step = Math.min(d, Math.max(2.5 * dt, d * (1 - Math.exp(-EASE * dt))), MAX_SPEED * dt);
        if (G.collision?.resolve) this.stepAround(G, help.x, help.z, step, dt, 'ahead');
        else if (d > 1e-4) { this.pos.x += ((help.x - this.pos.x) / d) * step; this.pos.z += ((help.z - this.pos.z) / d) * step; }
        this.pos.y = this.groundAt(G, this.pos.x, this.pos.z, this.pos.y);
        trackActors(G);
        return;
      }
      if (this.command === 'follow' && G.player) {
        const owner = getActor(G, 'owner');
        const cat = getActor(G, 'catgirl');
        if (owner?.space === 'home' && owner.floor && cat && ((cat.space === 'home' && cat.floor !== owner.floor) || (owner.floor === '2F' && cat.space !== 'home'))) {
          const pt = G.interior?.stairPoint?.(owner.floor, this._stair);
          if (pt) this.placeAt(G, pt.x, pt.z, pt.y);
        }
        let tx = G.player.pos.x + (this.form === 'qpet' ? 1.4 : 1.8);
        let tz = G.player.pos.z + 1.2;
        let target = null;
        if (pause) {
          const air = G.player.flying;
          const angle = 0.7 + (air ? pause * 0.55 : 1.35 * Math.sin(pause * 0.38));
          const radius = air ? 1.85 : 2.2 + 0.3 * Math.sin(pause * 0.64);
          if (!air) target = outingTarget(G, this, owner, pause);
          const x = target ? target.x : owner.x + radius * Math.cos(angle);
          const z = target ? target.z : owner.z + radius * Math.sin(angle);
          if (air || (!G.world?.isWater?.(x, z) && Math.abs(this.groundAt(G, x, z, owner.y) - owner.y) < 0.9)) {
            tx = x;
            tz = z;
          } else {
            target = null;
            tx = this.pos.x;
            tz = this.pos.z;
          }
        }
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
        const distance = Math.hypot(tx - this.pos.x, tz - this.pos.z);
        const k = Math.min(1 - Math.exp(-6 * dt), pause && !G.player.flying ? 1.65 * dt / Math.max(distance, 0.001) : 1);
        if (G.player.flying || !G.collision?.resolve) {
          this.pos.x += (tx - this.pos.x) * k;
          this.pos.z += (tz - this.pos.z) * k;
        } else {
          // Same easing as before, but steered round trees, houses, fences and walls.
          this.stepAround(G, tx, tz, Math.hypot(tx - this.pos.x, tz - this.pos.z) * k, dt);
        }
        if (target && distance < 0.035) {
          this.outing = target.kind;
          this.yaw = Math.atan2(target.lookX - this.pos.x, target.lookZ - this.pos.z);
          if (this.outing === 'rest') this.pose = 'sit';
        }
        const ground = this.groundAt(G, this.pos.x, this.pos.z, this.pos.y);
        this.pos.y = G.player.flying ? G.player.pos.y + 0.85 + 0.14 * Math.sin(pause * 1.7) : ground + (this.form === 'qpet' ? 0.05 : 0);
      }
    } else {
      this._anchorX = NaN;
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
        if (aim === t && G.collision?.resolve && !t.slot) {
          // Away from the cabin there is no route graph: steer round obstacles on the way.
          this.stepAround(G, aim.x, aim.z, step, dt, 'ahead');
        } else {
          this.pos.x += (dx / dist) * step;
          this.pos.z += (dz / dist) * step;
        }
        this.pos.y = this.walkHeight(G, t);
      } else {
        this.pos.y = this.walkHeight(G, t);
      }
      if (t.slot) this.settle(t.slot, G.catgirl?.intent?.().use, Math.hypot(t.x - this.pos.x, t.z - this.pos.z));
      else {
        // Yard pastimes may lay her on the grass (sunbathing) once she is there.
        this.pose = G.yardLife?.pose?.(G, this.pos) || 'stand';
        this.using = null;
      }
    }
    trackActors(G);
  },

  commandFollow() { this.command = 'follow'; },
  commandStay() { this.command = 'stay'; },

  snapshot() {
    return { form: this.form, command: this.command, x: this.pos.x, y: this.pos.y, z: this.pos.z };
  },
};
