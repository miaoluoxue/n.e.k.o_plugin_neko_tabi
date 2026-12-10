// Builds clean inner reveals and frames without changing the exterior shell or its collisions.
import * as THREE from 'three';

export function interiorFrames(src) {
  const openings = [], slider = new THREE.Box3();
  src.updateMatrixWorld(true);
  src.traverse((o) => {
    if (!o.isMesh) return;
    if (/^SM_SliderPanel_/.test(o.name)) slider.union(new THREE.Box3().setFromObject(o));
    else if (/^SM_(Win_.*_Glass|BackWin\d+_Glass)$/.test(o.name)) openings.push(new THREE.Box3().setFromObject(o));
  });
  if (!slider.isEmpty()) openings.push(slider);
  const result = [], material = new THREE.MeshStandardMaterial({ name: 'M_Interior_Trim', color: 0xeee7dc, roughness: 0.88 });
  for (const box of openings) {
    const size = box.getSize(new THREE.Vector3()), center = box.getCenter(new THREE.Vector3());
    const side = size.x < size.z, width = side ? size.z : size.x, height = size.y;
    const axis = side ? 'x' : 'z', sign = Math.sign(center[axis]);
    const inner = center.clone();
    inner[axis] = sign * ((side ? 5 : 4) - 0.145);
    const floor = center.y < 2.75 ? '1F' : '2F';
    const key = `${floor}.${side ? sign < 0 ? 'left' : 'right' : sign < 0 ? 'back' : 'front'}`;
    const add = (x, y, z, w, h, d) => {
      const geometry = new THREE.BoxGeometry(w, h, d);
      geometry.translate(x, y, z);
      if (side) geometry.rotateY(Math.PI / 2);
      geometry.translate(inner.x, inner.y, inner.z);
      result.push({ geometry, material, key });
    };
    for (const edge of [-1, 1]) {
      add(edge * (width / 2 + 0.025), 0, 0, 0.07, height + 0.14, 0.065);
      add(0, edge * (height / 2 + 0.025), 0, width, 0.07, 0.065);
      add(edge * (width / 2 + 0.012), 0, sign * 0.14, 0.025, height, 0.24);
      add(0, edge * (height / 2 + 0.012), sign * 0.14, width, 0.025, 0.24);
    }
    add(0, 0, sign * 0.08, 0.035, height, 0.04);
    if (box !== slider) add(0, 0, sign * 0.08, width, 0.035, 0.04);
  }
  return result;
}
