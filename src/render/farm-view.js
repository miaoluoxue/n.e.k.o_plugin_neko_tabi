// Draws the yard planters (frame, skirt, soil, mulch, crops) and the stakes of the next build site as one
// vertex-coloured mesh, rebuilt only when a plot changes.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { stageOf, inSeason } from '../farm/grow.js';

const WOOD = 0xb07f52;
const POST = 0x8a5f3c;
const SKIRT = 0x7c6a58;
const SOIL_DRY = 0x7d5638;
const SOIL_WET = 0x3e271a;
const MOUND = 0x5e3f29;
const WINTER_LEAF = 0x9a8f62;
const MULCH = [0x6b4a2a, 0x8a5a2b, 0xa0672e, 0x5a3d22];
const STAKE = 0xc9a172;
const TWINE = 0xe8dcc0;
const CHECK_MS = 300;            // real milliseconds between signature checks
const PLANTS = [[-0.45, -0.25], [0, -0.25], [0.45, -0.25], [-0.45, 0.25], [0, 0.25], [0.45, 0.25]];

const unitBox = new THREE.BoxGeometry(1, 1, 1).toNonIndexed();
const cone = new THREE.ConeGeometry(1, 1, 5).toNonIndexed();
const ball = new THREE.IcosahedronGeometry(1, 0).toNonIndexed();

export function createFarmView(world3d) {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true });
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), material);
  mesh.name = 'home:farm';
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.visible = false;
  world3d.homeGroup.add(mesh);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const v = new THREE.Vector3();
  const sc = new THREE.Vector3();
  const col = new THREE.Color();
  let parts = [];
  let sig = '';
  let checkedAt = -Infinity;

  function add(base, x, y, z, sx, sy, sz, color, rx = 0, ry = 0, rz = 0) {
    const g = base.clone();
    e.set(rx, ry, rz);
    q.setFromEuler(e);
    m.compose(v.set(x, y, z), q, sc.set(sx, sy, sz));
    g.applyMatrix4(m);
    col.setHex(color);
    const n = g.attributes.position.count;
    const c = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { c[i * 3] = col.r; c[i * 3 + 1] = col.g; c[i * 3 + 2] = col.b; }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    if (g.attributes.uv) g.deleteAttribute('uv');
    parts.push(g);
  }

  function planter(box, f, baseY) {
    const top = f.hi - baseY;
    const bottom = f.lo - baseY - 0.05;
    const { w, d, h, board: b } = box;
    const x = f.lx;
    const z = f.lz;
    // Skirt: from the lowest corner up to where the box sits, hiding the gap on a slope.
    const sh = top - bottom;
    if (sh > 0.06) {
      const sy = bottom + sh / 2;
      add(unitBox, x, sy, z - d / 2 + b / 2, w, sh, b, SKIRT);
      add(unitBox, x, sy, z + d / 2 - b / 2, w, sh, b, SKIRT);
      add(unitBox, x - w / 2 + b / 2, sy, z, b, sh, d - 2 * b, SKIRT);
      add(unitBox, x + w / 2 - b / 2, sy, z, b, sh, d - 2 * b, SKIRT);
    }
    const fy = top + h / 2;
    add(unitBox, x, fy, z - d / 2 + b / 2, w, h, b, WOOD);
    add(unitBox, x, fy, z + d / 2 - b / 2, w, h, b, WOOD);
    add(unitBox, x - w / 2 + b / 2, fy, z, b, h, d - 2 * b, WOOD);
    add(unitBox, x + w / 2 - b / 2, fy, z, b, h, d - 2 * b, WOOD);
    for (const [cx, cz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      add(unitBox, x + cx * (w / 2 - b / 2), top + (h + 0.06) / 2, z + cz * (d / 2 - b / 2), b * 1.3, h + 0.06, b * 1.3, POST);
    }
    return top + h - 0.06;
  }

  function crops(crop, stage, wet, resting, x, soil, z) {
    const leaf = resting ? WINTER_LEAF : new THREE.Color(crop.leaf || '#6fbf5a').getHex();
    const fruit = new THREE.Color(crop.fruit || '#ffffff').getHex();
    const gourd = crop.shape === 'gourd';
    for (let i = 0; i < PLANTS.length; i++) {
      if (gourd && stage >= 3 && i % 3 === 1) continue;
      const px = x + PLANTS[i][0];
      const pz = z + PLANTS[i][1];
      const turn = i * 1.7;
      if (stage === 0) { add(unitBox, px, soil + 0.02, pz, 0.12, 0.04, 0.12, MOUND, 0, turn, 0); continue; }
      if (stage === 1) { add(cone, px, soil + 0.05, pz, 0.035, 0.1, 0.035, leaf, 0, turn, 0); continue; }
      const k = stage === 2 ? 0.65 : 1;
      add(cone, px - 0.04 * k, soil + 0.1 * k, pz, 0.07 * k, 0.2 * k, 0.05 * k, leaf, 0, turn, 0.45);
      add(cone, px + 0.04 * k, soil + 0.1 * k, pz, 0.07 * k, 0.2 * k, 0.05 * k, leaf, 0, turn, -0.45);
      if (stage >= 3) add(ball, px, soil + 0.2, pz, 0.08, 0.07, 0.08, leaf, 0, turn, 0);
      if (stage < 4) continue;
      if (crop.shape === 'bulb') add(ball, px, soil + 0.04, pz, 0.075, 0.07, 0.075, fruit, 0, turn, 0);
      else if (crop.shape === 'berry') {
        for (let j = 0; j < 3; j++) add(ball, px + Math.cos(turn + j * 2.1) * 0.11, soil + 0.1, pz + Math.sin(turn + j * 2.1) * 0.11, 0.05, 0.055, 0.05, fruit);
      } else if (crop.shape === 'flower') {
        for (let j = 0; j < 3; j++) add(ball, px + Math.cos(turn + j * 2.1) * 0.05, soil + 0.28, pz + Math.sin(turn + j * 2.1) * 0.05, 0.04, 0.04, 0.04, fruit);
      } else if (gourd) add(ball, px, soil + 0.13, pz, 0.17, 0.14, 0.17, fruit, 0, turn, 0);
    }
  }

  // Leaf-mould flecks scattered over the soil (fixed pattern, so rebuilds do not shimmer).
  function mulch(x, soil, z, box) {
    const hw = box.w / 2 - box.board - 0.06;
    const hd = box.d / 2 - box.board - 0.06;
    for (let i = 0; i < 14; i++) {
      const fx = (((i * 37) % 23) / 22 - 0.5) * 2 * hw;
      const fz = (((i * 53) % 19) / 18 - 0.5) * 2 * hd;
      add(unitBox, x + fx, soil + 0.012, z + fz, 0.11, 0.02, 0.07, MULCH[i % MULCH.length], 0, i * 0.9, 0);
    }
  }

  // Four corner stakes and a twine loop where the next planter can be built.
  function stakes(box, f, baseY) {
    const { w, d } = box;
    const y = f.hi - baseY;
    const lo = f.lo - baseY;
    // Stakes reach down to the lowest corner so none floats on a slope.
    const sh = y + 0.36 - lo;
    for (const [cx, cz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      add(unitBox, f.lx + cx * w / 2, lo + sh / 2, f.lz + cz * d / 2, 0.05, sh, 0.05, STAKE);
    }
    add(unitBox, f.lx, y + 0.3, f.lz - d / 2, w, 0.015, 0.015, TWINE);
    add(unitBox, f.lx, y + 0.3, f.lz + d / 2, w, 0.015, 0.015, TWINE);
    add(unitBox, f.lx - w / 2, y + 0.3, f.lz, 0.015, 0.015, d, TWINE);
    add(unitBox, f.lx + w / 2, y + 0.3, f.lz, 0.015, 0.015, d, TWINE);
  }

  function signature(G, F) {
    let s = `${F._key}|${F._layoutVersion}|${G.time?.season}|${F.nextSite?.(G) ?? -1}`;
    for (let i = 0; i < F.fits.length; i++) {
      if (!F.fits[i].ok || !F.usable(G, i)) { s += '|x'; continue; }
      const p = F.view(G, i);
      const crop = F.crop(p.crop);
      s += `|${p.crop || '-'}${stageOf(p, crop)}${p.wetUntil > (G.time?.now ?? 0) ? 'w' : 'd'}${p.mulch ? 'm' : ''}`;
    }
    return s;
  }

  function rebuild(G, F) {
    parts = [];
    const baseY = world3d.homeGroup.position.y;
    const box = F.yard.box;
    for (let i = 0; i < F.fits.length; i++) {
      const f = F.fits[i];
      if (!f.ok || !F.usable(G, i)) continue;
      const soil = planter(box, f, baseY);
      const p = F.view(G, i);
      const crop = F.crop(p.crop);
      const wet = !!crop && p.wetUntil > (G.time?.now ?? 0);
      add(unitBox, f.lx, (soil + f.hi - baseY) / 2, f.lz, box.w - 2 * box.board, Math.max(0.02, soil - (f.hi - baseY)), box.d - 2 * box.board, wet ? SOIL_WET : SOIL_DRY);
      if (crop && p.mulch) mulch(f.lx, soil, f.lz, box);
      if (crop) crops(crop, stageOf(p, crop), wet, !inSeason(crop, G.time?.season), f.lx, soil, f.lz);
    }
    const next = F.nextSite?.(G) ?? -1;
    if (next >= 0) stakes(box, F.fits[next], baseY);
    mesh.geometry.dispose();
    mesh.geometry = parts.length ? mergeGeometries(parts, false) : new THREE.BufferGeometry();
    for (const g of parts) g.dispose();
    parts = [];
    mesh.visible = !!mesh.geometry.attributes.position;
  }

  return {
    mesh,
    sync(G, force = false) {
      const F = G?.farm;
      if (!F?.yard || G.homestead?.packed) { mesh.visible = false; sig = ''; return; }
      const now = globalThis.performance?.now?.() ?? Date.now();
      if (!force && now - checkedAt < CHECK_MS) return;
      checkedAt = now;
      F.layout(G);
      const next = `${signature(G, F)}|${world3d.homeGroup.position.y.toFixed(3)}`;
      if (next === sig) return;
      sig = next;
      rebuild(G, F);
    },
  };
}
