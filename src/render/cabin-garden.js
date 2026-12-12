// Builds a portable, terrain-fitted cabin garden from registered models and shared instances.
import * as THREE from 'three';
import { createFencePostGeometry } from './cabin-accents.js';

const TAU = Math.PI * 2;
const PETALS = [0xf5efdf, 0xb3a8cf, 0xd8b2bd, 0xddd6ec];

export function gardenFenceSegments(layout) {
  const f = layout.fence;
  const segments = [];
  for (let arc = 0; arc < 4; arc++) {
    const gateA = Math.asin(f.gate / (2 * (arc % 2 ? f.rx : f.rz)));
    const gateB = Math.asin(f.gate / (2 * (arc % 2 ? f.rz : f.rx)));
    const start = arc * Math.PI / 2 + gateA;
    const end = (arc + 1) * Math.PI / 2 - gateB;
    const count = Math.ceil((end - start) * Math.max(f.rx, f.rz) / f.panelLength);
    for (let i = 0; i < count; i++) {
      const a = start + (end - start) * i / count;
      const b = start + (end - start) * (i + 1) / count;
      const x0 = Math.cos(a) * f.rx, z0 = f.cz + Math.sin(a) * f.rz;
      const x1 = Math.cos(b) * f.rx, z1 = f.cz + Math.sin(b) * f.rz;
      const length = Math.hypot(x1 - x0, z1 - z0);
      segments.push({ x0, z0, x1, z1, x: (x0 + x1) / 2, z: (z0 + z1) / 2, length, yaw: Math.atan2(z0 - z1, x1 - x0) });
    }
  }
  return segments;
}

function distanceToBranch(x, z, points) {
  let distance = Infinity;
  for (let i = 1; i < points.length; i++) {
    const [ax, az] = points[i - 1], [bx, bz] = points[i];
    const dx = bx - ax, dz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    distance = Math.min(distance, Math.hypot(x - ax - dx * t, z - az - dz * t));
  }
  return distance;
}

export function createCabinGarden(world3d, G, layout) {
  if (!layout?.fence || !world3d.models.fence) return null;
  const root = new THREE.Group();
  root.name = 'home:garden';
  world3d.homeGroup.add(root);
  const existing = world3d.homeGroup.children.filter((o) => o !== root && !o.userData.noGardenBounds);
  const baseProps = world3d.homePropItems.slice();
  const materials = new Map();
  const sourceParts = new Map();
  const yard = G.farm?.yard;
  const stand = (yard?.stand || 0.7) + 0.65;
  const fences = gardenFenceSegments(layout).filter((f) => !(yard?.plots || []).some((p) => {
    const half = (yard.box?.w || 1.2) / 2;
    const ax = p.x - half - stand, bx = p.x + half + stand;
    const z0 = p.z - stand, z1 = p.z + stand;
    return Math.max(f.x0, f.x1) > ax && Math.min(f.x0, f.x1) < bx && Math.max(f.z0, f.z1) > z0 && Math.min(f.z0, f.z1) < z1;
  }));
  const stone = new THREE.CylinderGeometry(1, 1.06, 0.1, 7);
  const stoneMaterial = new THREE.MeshStandardMaterial({ color: 0xbeb8a6, roughness: 0.98 });
  const postGeometry = createFencePostGeometry();
  const postMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88 });
  const matrix = new THREE.Matrix4(), quaternion = new THREE.Quaternion(), euler = new THREE.Euler();
  const position = new THREE.Vector3(), scale = new THREE.Vector3(), color = new THREE.Color();
  const homeInverse = new THREE.Matrix4();
  let lastX = NaN, lastZ = NaN, lastY = NaN;
  let quality = 'high';
  let flowerMeshes = [];
  let fernMeshes = [];
  let postMesh = null;
  let stats = {};

  function parts(key) {
    if (sourceParts.has(key)) return sourceParts.get(key);
    const result = [];
    const source = world3d.models[key]?.scene;
    source?.updateMatrixWorld(true);
    source?.traverse((o) => {
      if (!o.isMesh) return;
      const original = Array.isArray(o.material) ? o.material[0] : o.material;
      const id = `${key}:${original.name}`;
      if (!materials.has(id)) {
        const tint = key === 'fence' ? 0xc5a579 : key === 'bush' ? 0x83a565 : /petal/i.test(original.name) ? 0xffffff : /center/i.test(original.name) ? 0xe2cb94 : 0x779366;
        const material = new THREE.MeshStandardMaterial({ color: tint, roughness: 0.9, side: original.side, map: original.map, alphaMap: original.alphaMap, alphaTest: original.alphaTest, vertexColors: original.vertexColors });
        material.name = `garden:${id}`;
        materials.set(id, material);
      }
      result.push({ geometry: o.geometry.clone().applyMatrix4(o.matrixWorld), material: materials.get(id), petal: /petal/i.test(original.name) });
    });
    sourceParts.set(key, result);
    return result;
  }

  function batch(geometry, material, placements, name, tint = false) {
    if (!placements.length) return null;
    const mesh = new THREE.InstancedMesh(geometry.clone(), material, placements.length);
    mesh.name = name;
    for (let i = 0; i < placements.length; i++) {
      const p = placements[i];
      position.set(p.x, p.y, p.z);
      scale.set(p.sx ?? p.s ?? 1, p.sy ?? p.s ?? 1, p.sz ?? p.s ?? 1);
      quaternion.setFromEuler(euler.set(p.pitch || 0, p.yaw || 0, p.roll || 0));
      matrix.compose(position, quaternion, scale);
      mesh.setMatrixAt(i, matrix);
      if (tint) mesh.setColorAt(i, color.setHex(p.color ?? 0xffffff));
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.userData.fullCount = placements.length;
    mesh.castShadow = !name.startsWith('garden:stone');
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    root.add(mesh);
    return mesh;
  }

  function modelBatches(key, placements) {
    const meshes = [];
    for (const part of parts(key)) {
      const mesh = batch(part.geometry, part.material, placements, `garden:${key}`, part.petal);
      if (mesh) meshes.push(mesh);
    }
    return meshes;
  }

  function setQuality(next) {
    quality = next;
    const low = next === 'low' || next === 'mobile';
    for (const mesh of flowerMeshes) {
      mesh.count = Math.ceil(mesh.userData.fullCount * (low ? 0.5 : next === 'med' ? 0.75 : 1));
      mesh.castShadow = !low;
    }
    for (const mesh of fernMeshes) {
      mesh.count = Math.ceil(mesh.userData.fullCount * (low ? 0.5 : 1));
      mesh.castShadow = !low;
    }
    if (postMesh) postMesh.castShadow = !low;
  }

  function rebuild(site, baseY) {
    for (const child of [...root.children]) {
      child.removeFromParent();
      child.geometry.dispose();
      child.dispose();
    }
    const height = (x, z) => G.world.heightAt(site.x + x, site.z + z) - baseY;
    const safe = (x, z) => Number.isFinite(height(x, z)) && !G.world.isWater?.(site.x + x, site.z + z);
    const blocked = [];
    for (const child of existing) {
      const terrain = child.userData.homeTerrain;
      if (!terrain) continue;
      const y = height(terrain.x, terrain.z);
      if (!Number.isFinite(y)) continue;
      const delta = y - child.position.y;
      child.position.y = y;
      for (const item of terrain.items) {
        if (Number.isFinite(item.y0)) item.y0 += delta;
        if (Number.isFinite(item.y1)) item.y1 += delta;
        if (Number.isFinite(item.top)) item.top += delta;
      }
      if (terrain.key === 'lantern' || terrain.key === 'gardenLantern') {
        const index = terrain.lampIndex ?? 0;
        const lampY = y + (terrain.lampHeight ?? 1.55);
        if (world3d.homeLamps?.[index]) world3d.homeLamps[index].position.y = lampY;
        if (world3d.homeGlows?.[index]) world3d.homeGlows[index].position.y = lampY;
      }
    }
    world3d.homeGroup.updateMatrixWorld(true);
    homeInverse.copy(world3d.homeGroup.matrixWorld).invert();
    for (const child of existing) {
      const box = new THREE.Box3().setFromObject(child).applyMatrix4(homeInverse);
      if (!box.isEmpty()) blocked.push(box);
    }
    const yard = G.farm?.yard;
    for (const p of yard?.plots || []) {
      const hw = yard.box.w / 2 + yard.stand + 0.3;
      const hd = yard.box.d / 2 + yard.stand + 0.3;
      blocked.push(new THREE.Box3(new THREE.Vector3(p.x - hw, -100, p.z - hd), new THREE.Vector3(p.x + hw, 100, p.z + hd)));
    }
    const pathClear = (x, z, margin) => (z >= layout.path.start - margin && Math.abs(x) < 0.8 + margin)
      || distanceToBranch(x, z, layout.branch) < 0.6 + margin;
    const free = (x, z, margin = 0) => !blocked.some((b) => x >= b.min.x - margin && x <= b.max.x + margin && z >= b.min.z - margin && z <= b.max.z + margin);
    const fencePlacements = [], stonePlacements = [], bushes = [], flowers = [], flowerPatches = [], ferns = [], beds = [];
    const posts = new Map();
    world3d.homePropItems.length = 0;
    world3d.homePropItems.push(...baseProps);
    const fenceSource = world3d.models.fence.scene;
    const fenceBox = new THREE.Box3().setFromObject(fenceSource);
    const width = fenceBox.max.x - fenceBox.min.x;
    const fenceHeight = (fenceBox.max.y - fenceBox.min.y) * layout.fence.heightScale;
    for (const p of fences) {
      if (!safe(p.x0, p.z0) || !safe(p.x1, p.z1)) continue;
      const y0 = height(p.x0, p.z0), y1 = height(p.x1, p.z1);
      if (Math.abs(y1 - y0) / p.length > 0.35) continue;
      fencePlacements.push({ x: p.x, y: (y0 + y1) / 2, z: p.z, yaw: p.yaw, roll: Math.atan2(y1 - y0, p.length), sx: p.length / width * 1.012, sy: layout.fence.heightScale, sz: 0.7 });
      world3d.homePropItems.push({ shape: 'box', x: p.x, z: p.z, hw: p.length / 2, hd: 0.065, rot: p.yaw, y0: Math.min(y0, y1), y1: Math.max(y0, y1) + fenceHeight });
      for (const [x, z, y] of [[p.x0, p.z0, y0], [p.x1, p.z1, y1]]) {
        const key = `${x.toFixed(3)},${z.toFixed(3)}`;
        if (posts.has(key)) continue;
        posts.set(key, { x, y, z });
        world3d.homePropItems.push({ shape: 'cylinder', x, z, r: 0.10, y0: y, y1: y + 0.9 });
      }
    }
    const addStone = (x, z, index, small = false, yaw = 0) => {
      if (!safe(x, z) || !free(x, z, small ? 0.12 : 0.25)) return;
      const r = small ? 0.16 : 0.52 + (index % 3) * 0.07;
      const hx = height(x + r, z) - height(x - r, z);
      const hz = height(x, z + r) - height(x, z - r);
      if (Math.abs(hx) + Math.abs(hz) > r * 1.2) return;
      stonePlacements.push({ x, y: height(x, z) + (small ? 0.035 : 0.055), z, sx: r, sy: small ? 0.7 : 0.85, sz: r * (small ? 0.75 : 0.48), yaw: small ? index * 1.73 : yaw + Math.sin(index * 1.7) * 0.18, pitch: Math.atan2(hz, r * 2), roll: -Math.atan2(hx, r * 2) });
    };
    for (let z = layout.path.start, i = 0; z <= layout.path.end; z += layout.path.step, i++) addStone(Math.sin(i * 1.7) * 0.16, z, i);
    for (let segment = 1, index = 0; segment < layout.branch.length; segment++) {
      const [ax, az] = layout.branch[segment - 1], [bx, bz] = layout.branch[segment];
      const steps = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.7);
      for (let i = 1; i <= steps; i++, index++) {
        const t = i / steps, x = ax + (bx - ax) * t, z = az + (bz - az) * t;
        if (Math.abs(x) > 1) addStone(x, z, index, false, Math.atan2(bx - ax, bz - az));
      }
    }
    for (const bed of layout.beds) {
      const samples = [[0, 0], [-bed.rx, 0], [bed.rx, 0], [0, -bed.rz], [0, bed.rz]];
      let lo = Infinity, hi = -Infinity;
      const fits = samples.every(([dx, dz]) => {
        const x = bed.x + dx, z = bed.z + dz;
        const y = height(x, z);
        lo = Math.min(lo, y); hi = Math.max(hi, y);
        return safe(x, z) && free(x, z, 0.18) && !pathClear(x, z, 0.2)
          && Math.hypot(x / layout.fence.rx, (z - layout.fence.cz) / layout.fence.rz) < 0.94;
      });
      if (!fits || hi - lo > 0.35) continue;
      beds.push(bed);
      for (let i = 0; i < 5; i++) {
        const a = i * 2.3 + beds.length * 0.6;
        const r = 0.85 + (i % 3) * 0.08;
        addStone(bed.x + Math.cos(a) * bed.rx * r, bed.z + Math.sin(a) * bed.rz * r, i, true);
      }
      for (let i = 0; i < 2; i++) {
        const x = bed.x + (i ? 0.28 : -0.28) * bed.rx;
        const z = bed.z - bed.rz * 0.1;
        bushes.push({ x, y: height(x, z), z, sx: i ? 0.46 : 0.58, sy: i ? 0.28 : 0.34, sz: i ? 0.4 : 0.48, yaw: beds.length * 2.4 + i });
        const fx = bed.x + (i ? -0.45 : 0.45) * bed.rx;
        const fz = bed.z + bed.rz * 0.35;
        ferns.push({ x: fx, y: height(fx, fz) + 0.02, z: fz, s: 0.5 + i * 0.1, yaw: beds.length * 1.3 + i });
      }
    }
    for (let i = 0; i < layout.flowersPerBed; i++) {
      for (let j = 0; j < beds.length; j++) {
        const bed = beds[j];
        const a = i * 2.399963 + j * 0.6;
        const r = Math.sqrt((i + 0.5) / layout.flowersPerBed) * 0.88;
        const x = bed.x + Math.cos(a) * r * bed.rx, z = bed.z + Math.sin(a) * r * bed.rz;
        const patch = (i + j) % 3 === 0 && world3d.models.flowerPatch;
        const target = patch ? flowerPatches : flowers;
        target.push({ x, y: height(x, z) + 0.025, z, s: patch ? 0.5 + (i % 3) * 0.07 : 0.72 + ((i * 7 + j * 3) % 9) * 0.045, yaw: a, color: PETALS[(i + j) % PETALS.length] });
      }
    }
    modelBatches('fence', fencePlacements);
    postMesh = batch(postGeometry, postMaterial, [...posts.values()], 'garden:fence-posts');
    batch(stone, stoneMaterial, stonePlacements, 'garden:stone');
    modelBatches('bush', bushes);
    flowerMeshes = [...modelBatches('flower', flowers), ...modelBatches('flowerPatch', flowerPatches)];
    fernMeshes = modelBatches('fern', ferns);
    setQuality(quality);
    stats = { panels: fencePlacements.length, posts: posts.size, stones: stonePlacements.length, beds: beds.length, bushes: bushes.length, flowers: flowers.length + flowerPatches.length, ferns: ferns.length, batches: root.children.length };
    world3d.homeColliderKey = null;
  }

  return {
    root,
    radius: Math.max(layout.fence.rx, layout.fence.rz + Math.abs(layout.fence.cz)) + 0.7,
    get stats() { return stats; },
    setQuality,
    connectReference(hook) {
      if (typeof hook !== 'function') return;
      for (const material of [...materials.values(), stoneMaterial, postMaterial]) {
        material.userData.surface = 'none';
        material.userData.look = { rim: 0.03, wrap: 0.2, shadowTint: 0.25, detail: 0, bump: 0, fine: 0 };
        hook(material);
        material.needsUpdate = true;
      }
    },
    sync(site, baseY) {
      if (!site || (site.x === lastX && site.z === lastZ && baseY === lastY)) return;
      lastX = site.x; lastZ = site.z; lastY = baseY;
      rebuild(site, baseY);
    },
  };
}
