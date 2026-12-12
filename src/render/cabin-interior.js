// Rebuilds interior partitions from the same local rectangles used for placement and routes.
import * as THREE from 'three';

export function rebuildCabinPartitions(src, data, envelope) {
  if (!data?.partitions) return;
  const old = [], materials = new Map();
  src.traverse((o) => {
    if (!o.isMesh) return;
    if (/^SM_Part_/.test(o.name)) old.push(o);
    const m = Array.isArray(o.material) ? o.material[0] : o.material;
    if (m) materials.set(m.name, m);
  });
  for (const o of old) o.removeFromParent();
  const center = envelope.getCenter(new THREE.Vector3());
  for (let i = 0; i < data.partitions.length; i++) {
    const p = data.partitions[i], [x0, z0, x1, z1] = p.rect;
    const floor = data.floors.find((f) => f.id === p.floor);
    if (!floor) continue;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, p.height, z1 - z0), materials.get('M_Siding_Cream'));
    mesh.name = `SM_Part_${p.floor}_Room_${i}`;
    mesh.userData.interiorHeader = !!p.bottom;
    mesh.position.set((x0 + x1) / 2 + center.x, floor.y + (p.bottom || 0) + p.height / 2 + envelope.min.y, (z0 + z1) / 2 + center.z);
    src.add(mesh);
  }
  src.updateMatrixWorld(true);
}
