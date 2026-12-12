// Yard pastimes on the lawn beside the cabin: she sunbathes or chases butterflies (cabin-local spots that move with
// the cabin), and the butterflies themselves for the render side to draw.
import { getActor } from '../core/actors.js';

const NEAR = 0.6;                // metres from a spot that count as being there

export const yardLifeSystem = {
  name: 'yardLife',
  G: null,
  data: null,
  _spot: { x: 0, z: 0, floor: null },
  _p: { x: 0, z: 0 },
  _leg: 0,
  _hop: 0,

  async init(G) {
    this.G = G;
    G.yardLife = this;
    try {
      const res = await fetch('data/home/yard-life.json');
      this.setData(res.ok ? await res.json() : null);
    } catch (err) {
      G.reportError?.('yardLife:data', err);
    }
  },

  setData(data) {
    this.data = data && typeof data === 'object' ? data : null;
    this._leg = 0;
    this._hop = 0;
  },

  route() {
    const r = this.data?.butterfly?.route;
    return Array.isArray(r) ? r.filter((p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1])) : [];
  },

  // 'sunbathe' | 'butterfly' while she is out on a yard pastime she may act on, else null.
  kind(G = this.G) {
    const cat = G?.catgirl;
    const kind = cat?.activity?.yard;
    if (!kind || !this.data || cat.trip || cat.tripAt || G.homestead?.packed) return null;
    if (G.mode === 'avatar' && !cat.asked) return null;
    return kind === 'sunbathe' || kind === 'butterfly' ? kind : null;
  },

  toWorld(G, lx, lz, out) {
    const w = G.interior?.toWorld ? G.interior.toWorld(lx, lz, this._p) : { x: (G.homestead?.site?.x ?? 0) + lx, z: (G.homestead?.site?.z ?? 0) + lz };
    out.x = w.x;
    out.z = w.z;
    out.floor = null;
    return out;
  },

  // Where she should stand (or lie) right now, world coordinates; null when not on a yard pastime.
  catgirlSpot(G = this.G) {
    const kind = this.kind(G);
    if (kind === 'sunbathe') {
      const s = this.data.sunbathe;
      if (!s || !Number.isFinite(s.x) || !Number.isFinite(s.z)) return null;
      return this.toWorld(G, s.x, s.z, this._spot);
    }
    if (kind === 'butterfly') {
      const r = this.route();
      if (!r.length) return null;
      const p = r[this._leg % r.length];
      return this.toWorld(G, p[0], p[1], this._spot);
    }
    return null;
  },

  near(G, pos) {
    const spot = this.catgirlSpot(G);
    const a = pos || getActor(G, 'catgirl');
    return !!spot && !!a && Math.hypot(a.x - spot.x, a.z - spot.z) < NEAR;
  },

  // Lying on the grass once she reached her sunbathing spot.
  pose(G, pos) {
    return this.kind(G) === 'sunbathe' && this.near(G, pos) ? 'lie' : null;
  },

  // Out on the lawn after the butterflies (for the bubble and the butterflies that circle her).
  chasing(G = this.G) {
    if (this.kind(G) !== 'butterfly') return false;
    const r = this.route();
    if (!r.length) return false;
    const a = getActor(G, 'catgirl');
    let best = Infinity;
    for (const p of r) {
      const w = this.toWorld(G, p[0], p[1], this._spot);
      best = Math.min(best, Math.hypot(a.x - w.x, a.z - w.z));
    }
    this.catgirlSpot(G);
    return best < 3;
  },

  // Butterflies are out in the daytime, in mild weather, outside winter, while the cabin is unpacked.
  butterfliesOut(G = this.G) {
    const b = this.data?.butterflies;
    if (!b || G?.homestead?.packed) return false;
    const t = G?.time;
    const sec = t?.secondsOfDay ?? ((t?.now ?? 43200) % 86400);
    if (sec < (b.dayFrom ?? 23400) || sec > (b.dayTo ?? 66600)) return false;
    if (Array.isArray(b.seasons) && t?.season && !b.seasons.includes(t.season)) return false;
    if (Array.isArray(b.weather) && t?.weather && !b.weather.includes(t.weather)) return false;
    return true;
  },

  update(G, dt) {
    if (this.kind(G) !== 'butterfly') { this._leg = 0; this._hop = 0; return; }
    if (!this.near(G)) return;
    this._hop += dt;
    if (this._hop < (Number(this.data.butterfly?.pause) || 1.6)) return;
    this._hop = 0;
    const n = this.route().length || 1;
    // Mostly the next point on the loop, sometimes a skip: it reads as darting after one butterfly then another.
    this._leg = (this._leg + (Math.random() < 0.3 ? 2 : 1)) % n;
  },
};
