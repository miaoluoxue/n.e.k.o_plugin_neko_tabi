// Static collision registry for placed models: boxes, cylinders and walkable platforms.
const CELL = 8;
const key = (ix, iz) => (ix + 4096) * 8192 + (iz + 4096);

function insideBox(c, x, z) {
  const dx = x - c.x;
  const dz = z - c.z;
  const cs = Math.cos(c.rot || 0);
  const sn = Math.sin(c.rot || 0);
  const lx = dx * cs - dz * sn;
  const lz = dx * sn + dz * cs;
  return Math.abs(lx) <= c.hw && Math.abs(lz) <= c.hd;
}

function boxExtent(c) {
  const cs = Math.abs(Math.cos(c.rot || 0));
  const sn = Math.abs(Math.sin(c.rot || 0));
  return [c.hw * cs + c.hd * sn, c.hw * sn + c.hd * cs];
}

function insert(grid, item, x0, x1, z0, z1) {
  const ix0 = Math.floor(x0 / CELL);
  const ix1 = Math.floor(x1 / CELL);
  const iz0 = Math.floor(z0 / CELL);
  const iz1 = Math.floor(z1 / CELL);
  for (let ix = ix0; ix <= ix1; ix++) {
    for (let iz = iz0; iz <= iz1; iz++) {
      const k = key(ix, iz);
      let list = grid.get(k);
      if (!list) grid.set(k, (list = []));
      list.push(item);
    }
  }
}

function makeGroup(id) {
  const group = {
    id,
    x: 0,
    y: 0,
    z: 0,
    rot: 0,
    items: [],
    handles: [],
    setItems(items) {
      group.items = Array.isArray(items) ? items : [];
      group.rebuild();
      return group;
    },
    setTransform(x, y, z, rot = 0) {
      group.x = x;
      group.y = y;
      group.z = z;
      group.rot = rot;
      group.rebuild();
      return group;
    },
    clear() {
      for (const h of group.handles) h.dead = true;
      group.handles = [];
      group.items = [];
      return group;
    },
    rebuild() {
      for (const h of group.handles) h.dead = true;
      group.handles = [];
      for (const item of group.items) group.handles.push(collisionSystem._addLocal(item, group));
    },
  };
  return group;
}

export const collisionSystem = {
  name: 'collision',
  G: null,
  manifest: {},
  specs: {},
  colliders: [],
  platforms: [],
  colGrid: new Map(),
  platGrid: new Map(),
  groups: new Map(),
  _visit: 0,

  async init(G) {
    this.G = G;
    G.collision = this;
    this.reset();
    try {
      const [manifestRes, specRes] = await Promise.all([
        fetch('assets/manifest.json'),
        fetch('data/physics/model-colliders.json'),
      ]);
      if (manifestRes.ok) this.manifest = await manifestRes.json();
      if (specRes.ok) this.specs = await specRes.json();
    } catch (err) {
      G.reportError?.('collision:data', err);
    }
  },

  reset() {
    this.colliders = [];
    this.platforms = [];
    this.colGrid = new Map();
    this.platGrid = new Map();
    this.groups = new Map();
    this._visit = 0;
  },

  group(id) {
    let g = this.groups.get(id);
    if (!g) this.groups.set(id, (g = makeGroup(id)));
    return g;
  },

  spec(id) {
    return this.specs[id] || this.specs._default || { shape: 'box' };
  },

  size(id) {
    const meta = this.manifest[id];
    const size = Array.isArray(meta?.size) ? meta.size : [1, 1, 1];
    return size.map((v) => (Number.isFinite(v) && v > 0 ? v : 1));
  },

  itemsFor(id, x = 0, y = 0, z = 0, scale = 1, rot = 0) {
    const spec = this.spec(id);
    const s = Number.isFinite(scale) && scale > 0 ? scale : 1;
    if (spec.shape === 'none') return [];
    const size = this.size(id);
    if (spec.shape === 'cylinder') {
      return [{
        shape: 'cylinder',
        x, z,
        r: (spec.radius ?? Math.min(size[0], size[2]) * 0.22) * s,
        y0: y + (spec.y0 ?? 0) * s,
        y1: y + (spec.height ?? size[1]) * s,
      }];
    }
    if (spec.shape === 'platform') {
      return [{
        shape: 'platform',
        x, z,
        hw: (spec.hw ?? size[0] / 2) * s,
        hd: (spec.hd ?? size[2] / 2) * s,
        top: y + (spec.top ?? size[1]) * s,
        thick: Math.max(0.1, (spec.thick ?? 0.3) * s),
        rot,
      }];
    }
    if (spec.shape === 'posts') {
      const hw = (spec.hw ?? size[0] / 2) * s;
      const hd = (spec.hd ?? size[2] / 2) * s;
      const r = (spec.radius ?? 0.2) * s;
      const y1 = y + (spec.height ?? size[1]) * s;
      const cs = Math.cos(rot);
      const sn = Math.sin(rot);
      return [[-hw, -hd], [hw, -hd], [-hw, hd], [hw, hd]].map(([lx, lz]) => ({
        shape: 'cylinder',
        x: x + lx * cs + lz * sn,
        z: z - lx * sn + lz * cs,
        r,
        y0: y,
        y1,
      }));
    }
    return [{
      shape: 'box',
      x, z,
      hw: (spec.hw ?? size[0] / 2) * s,
      hd: (spec.hd ?? size[2] / 2) * s,
      y0: y + (spec.y0 ?? 0) * s,
      y1: y + (spec.y1 ?? size[1]) * s,
      rot,
    }];
  },

  addModel(id, x, y, z, scale = 1, rot = 0) {
    const out = [];
    for (const item of this.itemsFor(id, x, y, z, scale, rot)) out.push(this._addWorld(item));
    return out;
  },

  _addWorld(item) {
    if (item.shape === 'platform') {
      const p = { box: true, x: item.x, z: item.z, hw: item.hw, hd: item.hd, rot: item.rot || 0, top: item.top, thick: item.thick, tag: item.tag };
      this.addPlatform(p);
      return p;
    }
    const c = item.shape === 'cylinder'
      ? { x: item.x, z: item.z, r: item.r, y0: item.y0, y1: item.y1, tag: item.tag }
      : { box: true, x: item.x, z: item.z, hw: item.hw, hd: item.hd, rot: item.rot || 0, y0: item.y0, y1: item.y1, tag: item.tag };
    this.addCollider(c);
    return c;
  },

  _addLocal(item, group) {
    const cs = Math.cos(group.rot || 0);
    const sn = Math.sin(group.rot || 0);
    const x = group.x + item.x * cs + item.z * sn;
    const z = group.z - item.x * sn + item.z * cs;
    const rot = (group.rot || 0) + (item.rot || 0);
    const y0 = group.y + (item.y0 ?? 0);
    const y1 = group.y + (item.y1 ?? 0);
    if (item.shape === 'platform') {
      const p = { box: true, x, z, hw: item.hw, hd: item.hd, rot, top: group.y + item.top, thick: item.thick, tag: item.tag };
      this.addPlatform(p);
      return p;
    }
    const c = item.shape === 'cylinder'
      ? { x, z, r: item.r, y0, y1, tag: item.tag }
      : { box: true, x, z, hw: item.hw, hd: item.hd, rot, y0, y1, tag: item.tag };
    this.addCollider(c);
    return c;
  },

  addCollider(c) {
    c.y0 = Number.isFinite(c.y0) ? c.y0 : -Infinity;
    c.y1 = Number.isFinite(c.y1) ? c.y1 : Infinity;
    this.colliders.push(c);
    if (c.box) {
      const [ex, ez] = boxExtent(c);
      insert(this.colGrid, c, c.x - ex, c.x + ex, c.z - ez, c.z + ez);
    } else {
      insert(this.colGrid, c, c.x - c.r, c.x + c.r, c.z - c.r, c.z + c.r);
    }
    return c;
  },

  addPlatform(p) {
    p.thick = p.thick ?? 1.2;
    p.rot = p.rot || 0;
    this.platforms.push(p);
    if (p.box) {
      const [ex, ez] = boxExtent(p);
      insert(this.platGrid, p, p.x - ex, p.x + ex, p.z - ez, p.z + ez);
    } else {
      insert(this.platGrid, p, p.x - p.r, p.x + p.r, p.z - p.r, p.z + p.r);
    }
    return p;
  },

  refWorld() {
    const w = this.G?.world3d?.ref?.G?.world;
    return w && w !== this.G?.world ? w : null;
  },

  resolve(pos, radius = 0.35, height = 1.6) {
    let hit = false;
    const ref = this.refWorld();
    if (ref?.resolveCollisions) {
      try { hit = ref.resolveCollisions(pos, radius, height) || hit; } catch (err) { this.G?.reportError?.('collision:ref', err); }
    }
    for (let pass = 0; pass < 2; pass++) {
      const ix0 = Math.floor((pos.x - radius) / CELL);
      const ix1 = Math.floor((pos.x + radius) / CELL);
      const iz0 = Math.floor((pos.z - radius) / CELL);
      const iz1 = Math.floor((pos.z + radius) / CELL);
      let moved = false;
      for (let ix = ix0; ix <= ix1; ix++) {
        for (let iz = iz0; iz <= iz1; iz++) {
          const list = this.colGrid.get(key(ix, iz));
          if (!list) continue;
          for (let i = 0; i < list.length; i++) {
            const c = list[i];
            if (c.dead) continue;
            if (pos.y >= c.y1 || pos.y + height <= c.y0) continue;
            if (c.box) {
              const dx = pos.x - c.x;
              const dz = pos.z - c.z;
              const cs = Math.cos(c.rot || 0);
              const sn = Math.sin(c.rot || 0);
              let lx = dx * cs - dz * sn;
              let lz = dx * sn + dz * cs;
              const qx = Math.max(-c.hw, Math.min(c.hw, lx));
              const qz = Math.max(-c.hd, Math.min(c.hd, lz));
              const ex = lx - qx;
              const ez = lz - qz;
              const d2 = ex * ex + ez * ez;
              if (d2 >= radius * radius) continue;
              if (d2 > 1e-9) {
                const d = Math.sqrt(d2);
                const k = (radius - d) / d;
                lx += ex * k;
                lz += ez * k;
              } else {
                const px = c.hw - Math.abs(lx);
                const pz = c.hd - Math.abs(lz);
                if (px < pz) lx = Math.sign(lx || 1) * (c.hw + radius);
                else lz = Math.sign(lz || 1) * (c.hd + radius);
              }
              pos.x = c.x + lx * cs + lz * sn;
              pos.z = c.z - lx * sn + lz * cs;
              hit = moved = true;
            } else {
              const dx = pos.x - c.x;
              const dz = pos.z - c.z;
              const rr = radius + c.r;
              const d2 = dx * dx + dz * dz;
              if (d2 >= rr * rr) continue;
              const d = Math.sqrt(d2);
              if (d > 1e-5) {
                pos.x = c.x + (dx / d) * rr;
                pos.z = c.z + (dz / d) * rr;
              } else {
                pos.x = c.x + rr;
              }
              hit = moved = true;
            }
          }
        }
      }
      if (!moved) break;
    }
    return hit;
  },

  groundAt(x, z, y = Infinity, step = 0.7) {
    const ref = this.refWorld();
    let g = ref?.groundAt
      ? ref.groundAt(x, z, y, step)
      : (this.G?.world?.heightAt?.(x, z) ?? 0);
    const list = this.platGrid.get(key(Math.floor(x / CELL), Math.floor(z / CELL)));
    if (list) {
      for (let i = 0; i < list.length; i++) {
        const p = list[i];
        if (p.dead || p.top <= g || p.top > y + step) continue;
        if (p.box ? insideBox(p, x, z) : (x - p.x) ** 2 + (z - p.z) ** 2 <= p.r * p.r) g = p.top;
      }
    }
    return g;
  },

  ceilingAt(x, z, y) {
    const ref = this.refWorld();
    let c = ref?.ceilingAt ? ref.ceilingAt(x, z, y) : Infinity;
    const list = this.platGrid.get(key(Math.floor(x / CELL), Math.floor(z / CELL)));
    if (list) {
      for (let i = 0; i < list.length; i++) {
        const p = list[i];
        if (p.dead) continue;
        const under = p.top - p.thick;
        if (under < y || under >= c) continue;
        if (p.box ? insideBox(p, x, z) : (x - p.x) ** 2 + (z - p.z) ** 2 <= p.r * p.r) c = under;
      }
    }
    return c;
  },

  collidersNear(x, z, r, fn) {
    const ref = this.refWorld();
    if (ref?.collidersNear) {
      try { if (ref.collidersNear(x, z, r, fn)) return true; } catch (err) { this.G?.reportError?.('collision:ref', err); }
    }
    this._visit = (this._visit + 1) | 0;
    const ix0 = Math.floor((x - r) / CELL);
    const ix1 = Math.floor((x + r) / CELL);
    const iz0 = Math.floor((z - r) / CELL);
    const iz1 = Math.floor((z + r) / CELL);
    for (let ix = ix0; ix <= ix1; ix++) {
      for (let iz = iz0; iz <= iz1; iz++) {
        const list = this.colGrid.get(key(ix, iz));
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const c = list[i];
          if (c.dead || c._visit === this._visit) continue;
          c._visit = this._visit;
          if (fn(c)) return true;
        }
      }
    }
    return false;
  },

  stats() {
    return { colliders: this.colliders.length, platforms: this.platforms.length, groups: this.groups.size };
  },
};
