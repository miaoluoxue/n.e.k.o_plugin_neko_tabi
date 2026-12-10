// Grounds porch supports and refines solid entry steps on the loaded cabin copy.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

function bounds(mesh) {
  mesh.geometry.computeBoundingBox();
  return mesh.geometry.boundingBox.clone().applyMatrix4(mesh.matrixWorld);
}

function boxGeometry(box, radius = 0) {
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const geometry = radius ? new RoundedBoxGeometry(size.x, size.y, size.z, 1, radius) : new THREE.BoxGeometry(size.x, size.y, size.z);
  return geometry.translate(center.x, center.y, center.z);
}

function replaceBox(mesh, box, radius = 0) {
  mesh.geometry = boxGeometry(box, radius).applyMatrix4(mesh.matrixWorld.clone().invert());
}

export function refineCabinPorch(src) {
  const materials = new Map(), columns = [], cheeks = [], steps = [], noses = [];
  let floor = null, fascia = null;
  src.traverse((o) => {
    if (!o.isMesh) return;
    const mat = Array.isArray(o.material) ? o.material[0] : o.material;
    if (mat) materials.set(mat.name, mat);
    if (/^SM_PorchColumn_/.test(o.name)) columns.push(o);
    if (/^SM_EntryCheek_/.test(o.name)) cheeks.push(o);
    if (/^SM_EntryStep_/.test(o.name)) steps.push(o);
    if (/^SM_EntryNose_/.test(o.name)) noses.push(o);
    if (o.name === 'SM_PorchFloor') floor = o;
    if (o.name === 'SM_PorchFascia') fascia = o;
  });
  if (!floor || steps.length !== 4) return;
  const floorBox = bounds(floor), stepBoxes = steps.map(bounds);
  const ground = Math.min(...stepBoxes.map((b) => b.min.y));
  const bottom = ground - 0.03;
  const add = (name, x, y, z, w, h, d, material, radius = 0.012) => {
    const box = new THREE.Box3(new THREE.Vector3(x - w / 2, y - h / 2, z - d / 2), new THREE.Vector3(x + w / 2, y + h / 2, z + d / 2));
    const mesh = new THREE.Mesh(boxGeometry(box, radius), materials.get(material));
    mesh.name = name;
    src.add(mesh);
  };
  floorBox.min.y = bottom;
  replaceBox(floor, floorBox);
  if (fascia) {
    const box = bounds(fascia);
    box.min.y = floorBox.max.y - 0.15;
    box.max.y = floorBox.max.y;
    replaceBox(fascia, box, 0.008);
  }
  const porchX = (floorBox.max.x - floorBox.min.x) / 2;
  const porchZ = (floorBox.min.z + floorBox.max.z) / 2;
  const porchDepth = floorBox.max.z - floorBox.min.z;
  for (const side of [-1, 1]) {
    add(`SM_PorchFootBand_${side}`, side * porchX, ground + 0.045, porchZ, 0.08, 0.09, porchDepth + 0.04, 'M_Stone_Base');
  }
  for (let i = 0; i < columns.length; i++) {
    const box = bounds(columns[i]), center = box.getCenter(new THREE.Vector3());
    add(`SM_PorchFoot_Base_${i}`, center.x, ground + 0.045, center.z, 0.44, 0.15, 0.44, 'M_Stone_Base');
    add(`SM_PorchFoot_Pedestal_${i}`, center.x, ground + 0.205, center.z, 0.32, 0.23, 0.32, 'M_Trim_White');
    add(`SM_PorchFoot_Collar_${i}`, center.x, ground + 0.335, center.z, 0.37, 0.07, 0.37, 'M_Trim_White');
  }
  for (let i = 0; i < cheeks.length; i++) {
    const box = bounds(cheeks[i]);
    box.min.y = bottom;
    replaceBox(cheeks[i], box, 0.012);
    const center = box.getCenter(new THREE.Vector3());
    add(`SM_EntryCheekFoot_${i}`, center.x, ground + 0.025, center.z, 0.44, 0.11, box.max.z - box.min.z + 0.1, 'M_Stone_Base');
    add(`SM_EntryCheekTrim_${i}`, center.x, box.max.y - 0.055, center.z, 0.38, 0.055, box.max.z - box.min.z + 0.03, 'M_Trim_White', 0.008);
  }
  const width = Math.max(...stepBoxes.map((b) => b.max.x - b.min.x));
  for (const step of steps) {
    const index = Number(step.name.split('_').at(-1));
    const box = bounds(step);
    box.min.x = -width / 2;
    box.max.x = width / 2;
    box.min.y = bottom;
    box.max.y = ground + (4 - index) * 0.12;
    if (index === 0) box.min.z = floorBox.max.z - 0.04;
    replaceBox(step, box);
  }
  for (const nose of noses) {
    const index = Number(nose.name.split('_').at(-1));
    const box = bounds(nose);
    box.min.x = -width / 2 - 0.015;
    box.max.x = width / 2 + 0.015;
    box.max.y = ground + (4 - index) * 0.12 + 0.003;
    box.min.y = box.max.y - 0.035;
    replaceBox(nose, box, 0.007);
  }
  src.updateMatrixWorld(true);
}
