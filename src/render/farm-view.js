// Draw the yard in one mesh, reusing crop stages and recolouring wet soil in place.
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

const STALK = 0x6b5a2e;
const CALYX = 0x3f7f35;
const PETAL = 0xfbf6ee;
const POLLEN = 0xf2c84b;

const bare = (g) => { const n = g.index ? g.toNonIndexed() : g; n.deleteAttribute('uv'); n.computeVertexNormals(); return n; };
const unitBox = new THREE.BoxGeometry(1, 1, 1).toNonIndexed();
// Smoother pieces for the crops: a round fruit, a soft leaf blade (long axis +Z, base at the origin) and a stem.
const fruitBall = bare(new THREE.IcosahedronGeometry(1, 1));
const leafBlade = bare(new THREE.SphereGeometry(1, 8, 4).translate(0, 0, 1));
const berryCone = bare(new THREE.ConeGeometry(1, 1, 8).rotateX(Math.PI));
const stem = bare(new THREE.CylinderGeometry(1, 1, 1, 5).translate(0, 0.5, 0));
const PUMPKIN_COLORS = { stalk: STALK, scar: 0xf5b866 };

// The sculpted pumpkin (reference world asset): mid LOD, node transforms baked, one geometry per material.
function pumpkinParts(scene) {
  if (!scene) return null;
  const lod = scene.getObjectByName('pumpkin_a_LOD1') || scene.getObjectByName('pumpkin_a_LOD0') || scene;
  scene.updateMatrixWorld(true);
  const parts = [];
  const box = new THREE.Box3();
  lod.traverse((o) => {
    if (!o.isMesh) return;
    let g = o.geometry.clone().applyMatrix4(o.matrixWorld);
    if (g.index) g = g.toNonIndexed();
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    if (!g.attributes.normal) g.computeVertexNormals();
    g.computeBoundingBox();
    box.union(g.boundingBox);
    parts.push({ geometry: g, role: PUMPKIN_COLORS[o.material?.name] ? o.material.name : 'fruit' });
  });
  if (!parts.length) return null;
  // Normalise to a 1 m wide fruit sitting on y = 0, centred on its footprint.
  const size = Math.max(box.max.x - box.min.x, box.max.z - box.min.z) || 1;
  const m = new THREE.Matrix4().makeScale(1 / size, 1 / size, 1 / size)
    .multiply(new THREE.Matrix4().makeTranslation(-(box.min.x + box.max.x) / 2, -box.min.y, -(box.min.z + box.max.z) / 2));
  for (const p of parts) p.geometry.applyMatrix4(m);
  return parts;
}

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
  const templates = new Map();
  const soils = [];
  const parts = [];
  let sig = '';
  let checkedAt = -Infinity;

  function add(base, x, y, z, sx, sy, sz, color, rx = 0, ry = 0, rz = 0, order = 'XYZ') {
    const g = base.clone();
    e.set(rx, ry, rz, order);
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

  // A blade rising from (x, y, z) towards yaw, `rise` radians above the ground.
  function leaf(x, y, z, len, wid, yaw, rise, color) {
    add(leafBlade, x, y, z, wid, 0.012, len / 2, color, -rise, yaw, 0, 'YXZ');
  }

  // Ripe pumpkin: the sculpted model when it loaded, else a ribbed stack of balls.
  function pumpkin(x, y, z, size, turn, color) {
    if (pumpkinModel) {
      for (const p of pumpkinModel) add(p.geometry, x, y, z, size, size * 0.95, size, p.role === 'fruit' ? color : PUMPKIN_COLORS[p.role], 0, turn, 0);
      return;
    }
    for (let j = 0; j < 6; j++) {
      const a = turn + j * Math.PI / 3;
      add(fruitBall, x + Math.cos(a) * size * 0.18, y + size * 0.32, z + Math.sin(a) * size * 0.18, size * 0.32, size * 0.3, size * 0.32, color);
    }
    add(stem, x, y + size * 0.58, z, 0.012, 0.06, 0.012, STALK);
  }

  const pumpkinModel = pumpkinParts(world3d.models?.cropPumpkin?.scene);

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

  // Six plants per planter; each crop grows from mound to sprout to a full plant with its own shape.
  function crops(crop, stage, resting, x, soil, z) {
    const leafC = resting ? WINTER_LEAF : new THREE.Color(crop.leaf || '#6fbf5a').getHex();
    const dark = new THREE.Color(leafC).multiplyScalar(0.78).getHex();
    const fruit = new THREE.Color(crop.fruit || '#ffffff').getHex();
    const shape = crop.shape;
    for (let i = 0; i < PLANTS.length; i++) {
      const px = x + PLANTS[i][0];
      const pz = z + PLANTS[i][1];
      const turn = i * 1.7;
      if (stage === 0) { add(unitBox, px, soil + 0.02, pz, 0.12, 0.04, 0.12, MOUND, 0, turn, 0); continue; }
      if (stage === 1) {
        for (let j = 0; j < 2; j++) leaf(px, soil, pz, 0.07, 0.025, turn + j * Math.PI, 0.7, leafC);
        continue;
      }
      const k = stage === 2 ? 0.6 : 1;
      if (shape === 'bulb') {
        // Turnip: a tuft of long upright leaves; the white bulb with a purple shoulder shows once ripe.
        for (let j = 0; j < 6; j++) leaf(px, soil + 0.02, pz, 0.3 * k, 0.05 * k, turn + j * 1.05, 1.05 + (j % 2) * 0.2, j % 2 ? dark : leafC);
        if (stage >= 4) {
          add(fruitBall, px, soil + 0.03, pz, 0.085, 0.075, 0.085, fruit);
          add(fruitBall, px, soil + 0.075, pz, 0.07, 0.04, 0.07, 0x9a5ab8);
        }
      } else if (shape === 'berry') {
        // Strawberry: a low rosette of round leaves, white flowers, then red berries hanging at the rim.
        for (let j = 0; j < 7; j++) leaf(px, soil + 0.03, pz, 0.16 * k, 0.1 * k, turn + j * 0.9, 0.3 + (j % 3) * 0.12, j % 2 ? dark : leafC);
        if (stage === 3) {
          for (let j = 0; j < 2; j++) {
            const a = turn + 0.6 + j * 3;
            const fx = px + Math.cos(a) * 0.08, fz = pz + Math.sin(a) * 0.08;
            for (let q2 = 0; q2 < 5; q2++) add(fruitBall, fx + Math.cos(q2 * 1.26) * 0.017, soil + 0.11, fz + Math.sin(q2 * 1.26) * 0.017, 0.016, 0.005, 0.016, PETAL);
            add(fruitBall, fx, soil + 0.113, fz, 0.008, 0.005, 0.008, POLLEN);
          }
        }
        if (stage >= 4) {
          for (let j = 0; j < 4; j++) {
            const a = turn + 0.4 + j * 1.57;
            const bx = px + Math.cos(a) * 0.15, bz = pz + Math.sin(a) * 0.15;
            // Round shoulders, a pointed tip and a flat green calyx on top.
            add(fruitBall, bx, soil + 0.075, bz, 0.04, 0.032, 0.04, fruit);
            add(berryCone, bx, soil + 0.045, bz, 0.038, 0.06, 0.038, fruit);
            add(fruitBall, bx, soil + 0.105, bz, 0.034, 0.008, 0.034, CALYX);
            add(stem, bx, soil + 0.108, bz, 0.004, 0.025, 0.004, CALYX);
          }
        }
      } else if (shape === 'flower') {
        // Catnip: three square stems with paired soft leaves and lavender flower spikes on top.
        for (let j = 0; j < 3; j++) {
          const a = turn + j * 2.1;
          const sx = px + Math.cos(a) * 0.04, sz = pz + Math.sin(a) * 0.04;
          const h = (0.34 + (j % 2) * 0.06) * k;
          add(stem, sx, soil, sz, 0.008, h, 0.008, dark);
          for (let l = 0; l < 3; l++) {
            const ly = soil + h * (0.25 + l * 0.25);
            const s2 = (1 - l * 0.22) * k;
            leaf(sx, ly, sz, 0.09 * s2, 0.055 * s2, a + l * 1.57, 0.35, leafC);
            leaf(sx, ly, sz, 0.09 * s2, 0.055 * s2, a + l * 1.57 + Math.PI, 0.35, leafC);
          }
          if (stage >= 4) add(fruitBall, sx, soil + h + 0.04, sz, 0.022, 0.06, 0.022, fruit);
        }
      } else if (shape === 'gourd') {
        // Pumpkin: wide round leaves on a sprawling vine; ripe plots carry fewer, larger fruit.
        for (let j = 0; j < 4; j++) {
          const a = turn + j * 1.57;
          leaf(px, soil + 0.02, pz, 0.2 * k, 0.15 * k, a, 0.5, j % 2 ? dark : leafC);
          add(stem, px, soil + 0.02, pz, 0.006, 0.12 * k, 0.006, dark, 0.9, a, 0, 'YXZ');
        }
        if (stage >= 3 && i % 3 !== 1) {
          const ripe = stage >= 4;
          pumpkin(px + 0.05, soil, pz, ripe ? 0.3 : 0.16, turn, ripe ? fruit : 0x9cbf5a);
        }
      } else {
        for (let j = 0; j < 5; j++) leaf(px, soil + 0.02, pz, 0.2 * k, 0.06 * k, turn + j * 1.26, 0.8, leafC);
        if (stage >= 4) add(fruitBall, px, soil + 0.25, pz, 0.05, 0.05, 0.05, fruit);
      }
    }
  }

  function addPlants(crop, stage, resting, x, y, z) {
    const key = `${crop.id}:${stage}:${resting}`;
    let template = templates.get(key);
    if (!template) {
      const start = parts.length;
      crops(crop, stage, resting, 0, 0, 0);
      const pieces = parts.splice(start);
      template = mergeGeometries(pieces, false);
      for (const piece of pieces) piece.dispose();
      templates.set(key, template);
    }
    parts.push(template.clone().translate(x, y, z));
  }

  function updateSoil(G, F) {
    const color = mesh.geometry.attributes.color;
    for (const soil of soils) {
      const wet = F.view(G, soil.slot).wetUntil > (G.time?.now ?? 0);
      if (wet === soil.wet) continue;
      soil.wet = wet;
      col.setHex(wet ? SOIL_WET : SOIL_DRY);
      const end = soil.start + unitBox.attributes.position.count;
      for (let j = soil.start; j < end; j++) color.setXYZ(j, col.r, col.g, col.b);
      color.addUpdateRange(soil.start * 3, (end - soil.start) * 3);
      color.needsUpdate = true;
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
      s += `|${p.crop || '-'}${stageOf(p, crop)}${p.mulch ? 'm' : ''}`;
    }
    return s;
  }

  function rebuild(G, F) {
    soils.length = 0;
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
      if (crop) parts.at(-1).userData = { soil: { slot: i, wet } };
      if (crop && p.mulch) mulch(f.lx, soil, f.lz, box);
      if (crop) addPlants(crop, stageOf(p, crop), !inSeason(crop, G.time?.season), f.lx, soil, f.lz);
    }
    const next = F.nextSite?.(G) ?? -1;
    if (next >= 0) stakes(box, F.fits[next], baseY);
    mesh.geometry.dispose();
    mesh.geometry = parts.length ? mergeGeometries(parts, false) : new THREE.BufferGeometry();
    let start = 0;
    for (const g of parts) {
      if (g.userData.soil) soils.push({ ...g.userData.soil, start });
      start += g.attributes.position.count;
      g.dispose();
    }
    parts.length = 0;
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
      if (next === sig) return updateSoil(G, F);
      sig = next;
      rebuild(G, F);
    },
  };
}
