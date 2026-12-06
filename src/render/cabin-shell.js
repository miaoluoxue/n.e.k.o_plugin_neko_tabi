// Merges the exported catgirl cabin shell so 600+ parts become a handful of draws.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const KEEP = new Set(['position', 'normal', 'uv', 'color']);

function materialKey(m) {
  return [m.name, m.color?.getHexString(), m.map?.uuid, m.emissive?.getHexString()].join('|');
}

function colliderKind(name) {
  if (/^SM_Ground$/.test(name)) return null;
  if (/^SM_Floor_(1F|2F)$/.test(name)) return 'platform';
  if (/^SM_Balcony_(Floor|TileFloor)$/.test(name)) return 'platform';
  if (/^SM_PorchFloor$/.test(name)) return 'platform';
  if (/^SM_Stair_\d+$/.test(name)) return 'platform';
  if (/^SM_EntryStep_\d+$/.test(name)) return 'platform';
  if (/^SM_Wall_/.test(name)) return 'box';
  if (/^SM_Part_/.test(name)) return 'box';
  if (/^SM_Win_.*_Glass$/.test(name)) return 'box';
  if (/^SM_BackWin.*_Glass$/.test(name)) return 'box';
  if (/^SM_GableWindow_Glass$/.test(name)) return 'box';
  if (/^SM_GlassRail_(Top|Bottom[FLR]|S[01])$/.test(name)) return 'box';
  if (/^SM_PorchColumn_/.test(name)) return 'cylinder';
  if (/^SM_Chimney$/.test(name) || /^SM_RoofPanel_/.test(name) || /^SM_Band_Roof$/.test(name)) return 'box';
  if (/^SM_Foundation$/.test(name)) return 'box';
  return null;
}

export function prepareCabinShell(src) {
  src.updateMatrixWorld(true);
  const found = [];
  let doorZRaw = null;
  const buckets = new Map();
  src.traverse((o) => {
    if (!o.isMesh || /ground/i.test(o.name)) return;
    const kind = colliderKind(o.name);
    if (kind || o.name === 'SM_Door') {
      o.geometry.computeBoundingBox();
      const box = o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld);
      if (kind) found.push({ name: o.name, kind, box });
      if (o.name === 'SM_Door') doorZRaw = (box.min.z + box.max.z) / 2;
    }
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
  const origin = { x: -center.x, y: -box.min.y, z: -center.z };
  inner.position.set(origin.x, origin.y, origin.z);
  const colliders = [];
  for (const part of found) {
    const b = part.box;
    const x = (b.min.x + b.max.x) / 2 + origin.x;
    const z = (b.min.z + b.max.z) / 2 + origin.z;
    const y0 = b.min.y + origin.y;
    const y1 = b.max.y + origin.y;
    if (part.kind === 'platform') {
      colliders.push({
        shape: 'platform', x, z,
        hw: Math.max(0.05, (b.max.x - b.min.x) / 2),
        hd: Math.max(0.05, (b.max.z - b.min.z) / 2),
        top: y1,
        thick: Math.max(0.12, y1 - y0),
      });
    } else if (part.kind === 'cylinder') {
      colliders.push({
        shape: 'cylinder', x, z,
        r: Math.max(0.06, Math.min(b.max.x - b.min.x, b.max.z - b.min.z) / 2),
        y0, y1,
      });
    } else {
      colliders.push({
        shape: 'box', x, z,
        hw: Math.max(0.02, (b.max.x - b.min.x) / 2),
        hd: Math.max(0.02, (b.max.z - b.min.z) / 2),
        y0, y1,
      });
    }
  }
  const root = new THREE.Group();
  root.name = 'cabin-shell';
  root.add(inner);
  return { model: root, size, origin, colliders, doorDist: doorZRaw === null ? size.z / 2 + 0.9 : doorZRaw + origin.z, parts: buckets.size };
}
