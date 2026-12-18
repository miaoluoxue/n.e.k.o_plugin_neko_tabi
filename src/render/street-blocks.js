// Compact opaque architecture after the reference renderer has built its distant meshes.
import { BufferAttribute, BufferGeometry } from 'three';

const surfaces = new Set(['wood', 'stone', 'tile', 'paint', 'metal']);

function eligible(mesh) {
  if (!mesh.isMesh || mesh.isInstancedMesh || mesh.isSkinnedMesh || mesh.userData.dynamic || mesh.children.length) return false;
  const m = mesh.material, g = mesh.geometry;
  if (!m?.userData?.family || !m.vertexColors || m.transparent || m.alphaTest || m.map || !surfaces.has(m.userData.surface)) return false;
  if (!g || g.index || g.groups.length || g.userData.sculptRanges?.length || Object.keys(g.morphAttributes).length) return false;
  const count = g.attributes.position?.count;
  if (!count || count < 54000 || count % 3 || g.drawRange.start || g.drawRange.count < count) return false;
  return Object.values(g.attributes).every(a => !a.isInterleavedBufferAttribute && a.count === count && a.array instanceof Float32Array);
}

function partition(position) {
  const pairs = Math.ceil(position.count / 6);
  const all = Array.from({ length: pairs }, (_, i) => i);
  if (pairs <= 14800) return [all];
  const cx = new Float64Array(pairs), cz = new Float64Array(pairs);
  for (let i = 0; i < pairs; i++) {
    const start = i * 6, end = Math.min(start + 6, position.count);
    for (let j = start; j < end; j++) {
      cx[i] += position.getX(j);
      cz[i] += position.getZ(j);
    }
    cx[i] /= end - start;
    cz[i] /= end - start;
  }
  const result = [];
  function split(ids) {
    if (ids.length > 14800) {
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (const i of ids) {
        minX = Math.min(minX, cx[i]); maxX = Math.max(maxX, cx[i]);
        minZ = Math.min(minZ, cz[i]); maxZ = Math.max(maxZ, cz[i]);
      }
      const alongX = maxX - minX >= maxZ - minZ;
      const axis = alongX ? cx : cz;
      const low = alongX ? minX : minZ, high = alongX ? maxX : maxZ;
      if (high - low > 55) {
        const middle = (high + low) / 2, left = [], right = [];
        for (const i of ids) (axis[i] < middle ? left : right).push(i);
        if (left.length >= 2800 && right.length >= 2800) {
          split(left);
          split(right);
          return;
        }
      }
    }
    result.push(ids);
  }
  split(all);
  return result;
}

function compact(source, pairs) {
  const attributes = Object.entries(source.attributes).map(([name, attr]) => ({
    name, attr, size: attr.itemSize,
    words: new Uint32Array(attr.array.buffer, attr.array.byteOffset, attr.array.length),
  }));
  const limit = source.attributes.position.count;
  const capacity = pairs.length * 6;
  const table = new Uint32Array(2 ** Math.ceil(Math.log2(capacity * 2)));
  const mask = table.length - 1;
  const originals = new Uint32Array(capacity), indices = new Uint32Array(capacity);
  let vertices = 0, corners = 0;
  function same(a, b) {
    for (const { words, size } of attributes) {
      for (let k = 0; k < size; k++) if (words[a * size + k] !== words[b * size + k]) return false;
    }
    return true;
  }
  for (const pair of pairs) {
    const end = Math.min(pair * 6 + 6, limit);
    for (let i = pair * 6; i < end; i++) {
      let hash = 0x811c9dc5;
      for (const { words, size } of attributes) {
        for (let k = 0; k < size; k++) hash = Math.imul(hash ^ words[i * size + k], 0x01000193);
      }
      let slot = (hash ^ (hash >>> 16)) & mask;
      while (table[slot] && !same(i, originals[table[slot] - 1])) slot = (slot + 1) & mask;
      if (!table[slot]) {
        originals[vertices] = i;
        table[slot] = ++vertices;
      }
      indices[corners++] = table[slot] - 1;
    }
  }
  const out = new BufferGeometry();
  out.name = source.name;
  for (const { name, attr, size, words } of attributes) {
    const values = new Float32Array(vertices * size);
    const bits = new Uint32Array(values.buffer);
    for (let i = 0; i < vertices; i++) {
      const offset = originals[i] * size;
      for (let k = 0; k < size; k++) bits[i * size + k] = words[offset + k];
    }
    out.setAttribute(name, new BufferAttribute(values, size, attr.normalized));
  }
  const used = indices.subarray(0, corners);
  out.setIndex(new BufferAttribute(vertices < 65535 ? new Uint16Array(used) : used, 1));
  out.computeBoundingBox();
  out.computeBoundingSphere();
  return out;
}

export async function optimizeStreetBlocks(root, step) {
  const candidates = [];
  const seen = new Set(), shared = new Set();
  root.traverse(o => {
    if (!o.geometry) return;
    if (seen.has(o.geometry)) shared.add(o.geometry);
    seen.add(o.geometry);
    if (eligible(o)) candidates.push(o);
  });
  for (const mesh of candidates) {
    const source = mesh.geometry;
    if (shared.has(source)) continue;
    let parent = mesh.parent;
    while (parent && parent !== root && !parent.userData.dynamic) parent = parent.parent;
    if (parent !== root || root.userData.dynamic) continue;
    await step?.('street:partition');
    const batches = [];
    for (const ids of partition(source.attributes.position)) {
      await step?.('street:compact');
      batches.push(compact(source, ids));
    }
    if (batches.length === 1) {
      const out = batches[0];
      const stride = Object.values(source.attributes).reduce((n, a) => n + a.itemSize * 4, 0);
      if ((source.attributes.position.count - out.attributes.position.count) * stride <= out.index.array.byteLength) {
        out.dispose();
        continue;
      }
    }
    mesh.geometry = batches[0];
    for (let i = 1; i < batches.length; i++) {
      const sibling = mesh.clone(false);
      sibling.name = `${mesh.name}_block_${i}`;
      sibling.geometry = batches[i];
      mesh.parent.add(sibling);
    }
    source.dispose();
  }
}
