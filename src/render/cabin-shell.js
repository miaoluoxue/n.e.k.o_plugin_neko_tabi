// Merges the exported catgirl cabin shell so 600+ parts become a handful of draws.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const KEEP = new Set(['position', 'normal', 'uv', 'color']);

function materialKey(m) {
  return [m.name, m.color?.getHexString(), m.map?.uuid, m.emissive?.getHexString()].join('|');
}

export function prepareCabinShell(src) {
  src.updateMatrixWorld(true);
  const buckets = new Map();
  src.traverse((o) => {
    if (!o.isMesh || /ground/i.test(o.name)) return;
    let g = o.geometry.clone();
    g.applyMatrix4(o.matrixWorld);
    if (g.index) g = g.toNonIndexed();
    for (const name of Object.keys(g.attributes)) if (!KEEP.has(name)) g.deleteAttribute(name);
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    if (!g.getAttribute('uv')) {
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count * 2), 2));
    }
    const mat = Array.isArray(o.material) ? o.material[0] : o.material;
    if (!mat) return;
    const key = materialKey(mat);
    let b = buckets.get(key);
    if (!b) buckets.set(key, (b = { material: mat, list: [] }));
    b.list.push(g);
  });

  const inner = new THREE.Group();
  for (const { material, list } of buckets.values()) {
    if (material.map) material.map.colorSpace = THREE.SRGBColorSpace;
    if (list.some((g) => g.getAttribute('color'))) {
      for (const g of list) {
        if (g.getAttribute('color')) continue;
        const n = g.getAttribute('position').count;
        g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3));
      }
      material.vertexColors = true;
    }
    const geo = list.length === 1 ? list[0] : mergeGeometries(list, false);
    if (!geo) {
      for (const g of list) inner.add(new THREE.Mesh(g, material));
      continue;
    }
    const mesh = new THREE.Mesh(geo, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    inner.add(mesh);
    for (const g of list) if (g !== geo) g.dispose();
  }

  const box = new THREE.Box3().setFromObject(inner);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  inner.position.set(-center.x, -box.min.y, -center.z);
  const root = new THREE.Group();
  root.name = 'cabin-shell';
  root.add(inner);
  return { model: root, size, doorDist: size.z / 2 + 0.9, parts: buckets.size };
}
