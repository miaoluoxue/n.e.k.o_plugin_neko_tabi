// Batch the flat static meshes produced by interiorFinish, retaining originals for editing.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Separate GLBs have distinct UUIDs even for identical room finishes.
function finishKey(m) {
  if (m.type !== 'MeshStandardMaterial' || m.name === 'M_WarmLight') return m.uuid;
  return [m.name, m.customProgramCacheKey(), ...m.color.toArray(), ...m.emissive.toArray(),
    m.emissiveIntensity, m.roughness, m.metalness, m.side, m.flatShading, m.vertexColors,
    m.alphaTest, m.opacity, m.bumpScale, m.normalMapType, ...m.normalScale.toArray(),
    m.map?.uuid, m.bumpMap?.uuid, m.normalMap?.uuid, m.emissiveMap?.uuid, m.alphaMap?.uuid,
    m.roughnessMap?.uuid, m.metalnessMap?.uuid, m.aoMap?.uuid, m.aoMapIntensity].join('|');
}

export function createFurnitureBatches(group) {
  const batches = [];
  let lastHeld;
  function clear() {
    for (const { mesh, parts } of batches) {
      group.remove(mesh);
      mesh.geometry.dispose();
      for (const part of parts) part.visible = true;
    }
    batches.length = 0;
    lastHeld = undefined;
  }

  function rebuild(instances) {
    clear();
    const buckets = new Map();
    for (const root of instances.values()) {
      root.updateMatrix();
      for (const part of root.children) {
        const m = part.material;
        if (part.type !== 'Mesh' || !part.visible || part.children.length || !m?.isMaterial ||
            m.transparent || part.morphTargetInfluences || part.geometry.index) continue;
        const key = [root.userData.floorId, root.userData.outdoor, part.castShadow, part.receiveShadow, finishKey(m)].join(':');
        if (!buckets.has(key)) buckets.set(key, []);
        buckets.get(key).push(part);
      }
    }
    for (const parts of buckets.values()) {
      if (parts.length < 2) continue;
      const first = parts[0];
      const matrix = new THREE.Matrix4();
      const transformed = parts.map((part) => {
        part.updateMatrix();
        matrix.multiplyMatrices(part.parent.matrix, part.matrix);
        return part.geometry.clone().applyMatrix4(matrix);
      });
      const geometry = mergeGeometries(transformed, false);
      for (const g of transformed) g.dispose();
      if (!geometry) continue;
      const mesh = new THREE.Mesh(geometry, first.material);
      mesh.name = 'home:furniture:batch';
      mesh.castShadow = first.castShadow;
      mesh.receiveShadow = first.receiveShadow;
      group.add(mesh);
      batches.push({ mesh, parts, uids: new Set(parts.map((p) => p.parent.userData.uid)) });
    }
  }

  function sync(heldUid) {
    const held = heldUid ?? null;
    for (let i = 0; i < batches.length; i++) {
      const { mesh, parts, uids } = batches[i];
      // Only the held item's buckets switch back to individual meshes.
      const editing = held !== null && uids.has(held);
      if (lastHeld !== held) {
        for (let j = 0; j < parts.length; j++) parts[j].visible = editing;
      }
      mesh.visible = !editing && parts[0].parent.visible;
    }
    lastHeld = held;
  }
  return { rebuild, sync, clear };
}
