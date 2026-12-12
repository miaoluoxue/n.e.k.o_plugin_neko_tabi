// Repairs exported rear apertures and coplanar surfaces on the loaded cabin copy.
import * as THREE from 'three';
import { refineCabinPorch } from './cabin-porch.js';
import { rebuildCabinPartitions } from './cabin-interior.js';

function bakeMeshTransform(mesh) {
  mesh.updateMatrix();
  mesh.geometry = mesh.geometry.clone().applyMatrix4(mesh.matrix);
  mesh.position.set(0, 0, 0);
  mesh.quaternion.identity();
  mesh.scale.set(1, 1, 1);
  mesh.updateMatrixWorld(true);
}

function rearPaneUpright(mesh) {
  mesh.geometry.computeBoundingBox();
  const box = mesh.geometry.boundingBox;
  const size = box.getSize(new THREE.Vector3());
  if (size.y >= size.z) return;
  const center = box.getCenter(new THREE.Vector3());
  const geometry = mesh.geometry.clone();
  geometry.translate(-center.x, -center.y, -center.z);
  geometry.rotateX(Math.PI / 2);
  geometry.translate(center.x, center.y, center.z);
  geometry.computeBoundingBox();
  mesh.geometry = geometry;
}

function singleGlassFace(mesh) {
  mesh.geometry.computeBoundingBox();
  const box = mesh.geometry.boundingBox;
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const worldCenter = center.clone().applyMatrix4(mesh.matrixWorld);
  const alongX = size.x < size.z;
  const sign = alongX ? Math.sign(worldCenter.x) : Math.sign(worldCenter.z);
  const geometry = new THREE.PlaneGeometry(alongX ? size.z : size.x, size.y);
  if (alongX) {
    geometry.rotateY(sign * Math.PI / 2);
    center.x += sign * size.x / 2;
  } else {
    if (sign < 0) geometry.rotateY(Math.PI);
    center.z += sign * size.z / 2;
  }
  geometry.translate(center.x, center.y, center.z);
  mesh.geometry = geometry;
}

function repairRearWall(src, oldWalls, windows) {
  if (!oldWalls.length || windows.length !== 4) return;
  const material = oldWalls[0].material;
  for (const wall of oldWalls) wall.removeFromParent();
  for (const [floor, bottom, top] of [['1F', 0, 2.7], ['2F', 2.8, 5.5]]) {
    const openings = windows.filter((p) => floor === '1F' ? p.y < 2.7 : p.y >= 2.7).sort((a, b) => a.x - b.x);
    let left = -5;
    let index = 0;
    const piece = (x0, x1, y0, y1) => {
      if (x1 - x0 < 0.001 || y1 - y0 < 0.001) return;
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, 0.22), material);
      mesh.name = `SM_Wall_Back_${floor}_Repair_${index++}`;
      mesh.position.set((x0 + x1) / 2, (y0 + y1) / 2, -4);
      src.add(mesh);
    };
    for (const p of openings) {
      piece(left, p.x - 0.55, bottom, top);
      piece(p.x - 0.55, p.x + 0.55, bottom, p.y - 0.7);
      piece(p.x - 0.55, p.x + 0.55, p.y + 0.7, top);
      left = p.x + 0.55;
    }
    piece(left, 5, bottom, top);
  }
}

function openStairwell(src, layout, envelope) {
  const hole = layout?.stairwell;
  if (!hole) return;
  const floors = [];
  src.traverse((o) => { if (o.isMesh && o.name === 'SM_Floor_2F') floors.push(o); });
  const center = envelope.getCenter(new THREE.Vector3());
  for (const floor of floors) {
    const b = new THREE.Box3().setFromObject(floor);
    const [x0, z0, x1, z1] = hole.rect;
    const hx0 = x0 + center.x, hx1 = x1 + center.x, hz0 = z0 + center.z, hz1 = z1 + center.z;
    floor.removeFromParent();
    for (const [a, c, d, e] of [[b.min.x, b.min.z, hx0, b.max.z], [hx1, b.min.z, b.max.x, b.max.z], [hx0, b.min.z, hx1, hz0], [hx0, hz1, hx1, b.max.z]]) {
      if (d <= a || e <= c) continue;
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(d - a, b.max.y - b.min.y, e - c), floor.material);
      mesh.name = 'SM_Floor_2F';
      mesh.position.set((a + d) / 2, (b.min.y + b.max.y) / 2, (c + e) / 2);
      src.add(mesh);
    }
  }
}

export function repairCabinSource(src, layout = null) {
  if (src.userData.cabinRepaired) {
    const saved = src.userData.cabinEnvelope;
    return new THREE.Box3(new THREE.Vector3().fromArray(saved.min), new THREE.Vector3().fromArray(saved.max));
  }
  src.updateMatrixWorld(true);
  const envelope = new THREE.Box3();
  const partBox = new THREE.Box3();
  src.traverse((o) => {
    if (!o.isMesh || !o.geometry || /ground/i.test(o.name)) return;
    o.geometry.computeBoundingBox();
    envelope.union(partBox.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld));
  });
  src.userData.cabinEnvelope = { min: envelope.min.toArray(), max: envelope.max.toArray() };
  src.userData.cabinRepaired = true;
  const oldWalls = [], windows = [], remove = [];
  src.traverse((o) => {
    if (!o.isMesh || !o.geometry) return;
    if (/^SM_(BackWin\d+_(Glass|Back)|Win_.*_Glass|GlassPanel_.*|SliderPanel_.*)$/.test(o.name)) bakeMeshTransform(o);
    if (/^SM_BackWin\d+_(Glass|Back)$/.test(o.name)) rearPaneUpright(o);
    if (/^SM_BackWin\d+_Glass$/.test(o.name)) {
      o.geometry.computeBoundingBox();
      windows.push(o.geometry.boundingBox.getCenter(new THREE.Vector3()).applyMatrix4(o.matrixWorld));
    }
    if (/^SM_Wall_Back_/.test(o.name)) oldWalls.push(o);
    if (o.name === 'SM_BackDoor') o.position.z -= 0.035;
    if (o.name === 'SM_Balcony_Fascia_F') o.position.z += 0.03;
    if (o.name === 'SM_Balcony_Fascia_L') o.position.x -= 0.03;
    if (o.name === 'SM_Balcony_Fascia_R') o.position.x += 0.03;
    if (/^SM_SliderInterior(Shade)?$/.test(o.name)) remove.push(o);
    if (/^SM_(Win_.*_Glass|BackWin\d+_Glass|GlassPanel_.*|SliderPanel_.*)$/.test(o.name)) singleGlassFace(o);
  });
  for (const mesh of remove) mesh.removeFromParent();
  repairRearWall(src, oldWalls, windows);
  refineCabinPorch(src);
  rebuildCabinPartitions(src, layout, envelope);
  openStairwell(src, layout, envelope);
  src.updateMatrixWorld(true);
  return envelope;
}
