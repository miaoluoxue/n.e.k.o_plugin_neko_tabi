// Merges the exported catgirl cabin shell into an outdoor mesh and a lazy layered cutaway.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createCabinFinish, cabinDetailGeometry, finishCabinGeometry } from './cabin-materials.js';
import { repairCabinSource } from './cabin-repairs.js';
import { createInteriorFinish } from './interior-finish.js';
import { interiorFrames } from './cabin-openings.js';

const KEEP = new Set(['position', 'normal', 'uv', 'color']);
const FLOOR_KEYS = ['floor', 'ring', 'inner', 'front', 'back', 'left', 'right'];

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
  if (/^SM_(PorchFoot_Base|EntryCheek|EntryCap)/.test(name)) return 'box';
  if (name === 'SM_Wall_Front_2F_Sill') return 'platform';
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

export function cabinLayerOf(name, box) {
  if (/ground/i.test(name)) return null;
  if (/^SM_(Roof|Shingle|Ridge|Barge|Fascia_|Gutter|Downspout|EaveBracket|Band_Roof|Chimney|CatEar|Gable)/.test(name) || box.min.y >= 5.2) return 'roof';
  if (/^SM_(Foundation|Floor_1F)$|^SM_FoundBlock_/.test(name)) return 'base';
  const cx = (box.min.x + box.max.x) / 2;
  const cy = (box.min.y + box.max.y) / 2;
  const cz = (box.min.z + box.max.z) / 2;
  const ext = cz > 4.4 || /^SM_(Porch|Entry|Glass(Panel|Post|Rail)|Planter|TileLine|Lantern)/.test(name);
  if (/^SM_Balcony/.test(name) || (ext && cy > 2.75)) return 'balcony';
  if (ext) return 'porch';
  if (name === 'SM_Floor_2F') return '2F.floor';
  const floor = cy < 2.75 ? '1F' : '2F';
  if (box.max.x - box.min.x > 9 && box.max.z - box.min.z > 7) return `${floor}.ring`;
  if (cx <= -4.6) return `${floor}.left`;
  if (cx >= 4.6) return `${floor}.right`;
  if (cz <= -3.6) return `${floor}.back`;
  if (cz >= 3.6) return `${floor}.front`;
  return `${floor}.inner`;
}

function cleanGeometry(o, cutaway = false) {
  let g;
  if (cutaway && /^SM_Part_/.test(o.name)) {
    o.geometry.computeBoundingBox();
    const box = o.geometry.boundingBox, size = box.getSize(new THREE.Vector3()), center = box.getCenter(new THREE.Vector3());
    const height = Math.min(1.05, size.y);
    g = new THREE.BoxGeometry(size.x, height, size.z);
    g.translate(center.x, box.min.y + height / 2, center.z);
  } else g = cabinDetailGeometry(o);
  g.applyMatrix4(o.matrixWorld);
  if (g.index) g = g.toNonIndexed();
  for (const name of Object.keys(g.attributes)) if (!KEEP.has(name)) g.deleteAttribute(name);
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  if (!g.getAttribute('uv')) {
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count * 2), 2));
  }
  return finishCabinGeometry(g, o);
}

function pushToBucket(buckets, mat, g) {
  const key = materialKey(mat);
  let b = buckets.get(key);
  if (!b) buckets.set(key, (b = { material: mat, list: [] }));
  b.list.push(g);
}

function mergeBuckets(buckets, targetGroup, castShadow = true) {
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
      for (const g of list) {
        const mesh = new THREE.Mesh(g, material);
        mesh.castShadow = castShadow && !material.transparent;
        mesh.receiveShadow = !material.transparent;
        targetGroup.add(mesh);
      }
      continue;
    }
    const mesh = new THREE.Mesh(geo, material);
    mesh.castShadow = castShadow && !material.transparent;
    mesh.receiveShadow = !material.transparent;
    targetGroup.add(mesh);
    for (const g of list) if (g !== geo) g.dispose();
  }
}

function buildCutawayGroups(src, origin, finish) {
  src.updateMatrixWorld(true);
  const cutaway = new THREE.Group();
  cutaway.name = 'cabin-cutaway';
  const byKey = new Map();
  const layers = {};
  const addLayer = (key) => {
    const group = new THREE.Group();
    group.name = `cabin:${key}`;
    group.position.set(origin.x, origin.y, origin.z);
    cutaway.add(group);
    byKey.set(key, { group, buckets: new Map() });
    return group;
  };
  for (const top of ['roof', 'base', 'porch', 'balcony']) layers[top] = addLayer(top);
  for (const fl of ['1F', '2F']) {
    layers[fl] = {};
    for (const part of FLOOR_KEYS) layers[fl][part] = addLayer(`${fl}.${part}`);
  }
  // Seen from 2F the whole ground floor sits under the 2F slab: one merged block, no shadow casting.
  layers['1F'].whole = addLayer('1F.whole');
  layers['1F'].whole.visible = false;
  const whole = byKey.get('1F.whole');
  const tmpBox = new THREE.Box3();
  src.traverse((o) => {
    if (!o.isMesh || !o.geometry) return;
    if (o.userData.interiorHeader) return;
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
    tmpBox.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld);
    const key = cabinLayerOf(o.name, tmpBox);
    if (!key) return;
    const original = Array.isArray(o.material) ? o.material[0] : o.material;
    const mat = finish.cutaway(o.name, original);
    if (!mat) return;
    const entry = byKey.get(key);
    if (!entry) return;
    pushToBucket(entry.buckets, mat, cleanGeometry(o, true));
    if (key.startsWith('1F.')) pushToBucket(whole.buckets, mat, cleanGeometry(o, true));
  });
  for (const frame of interiorFrames(src)) {
    const mat = finish.material(frame.material);
    pushToBucket(byKey.get(frame.key).buckets, mat, frame.geometry);
    if (frame.key.startsWith('1F.')) pushToBucket(whole.buckets, mat, frame.geometry.clone());
  }
  for (const [key, { group, buckets }] of byKey) {
    if (buckets.size) mergeBuckets(buckets, group, key !== '1F.whole' && !key.endsWith('.inner'));
  }
  return { cutaway, layers };
}

export function prepareCabinShell(src, grain = null, layout = null) {
  const envelope = repairCabinSource(src, layout);
  createCabinFinish(src, grain);
  src.updateMatrixWorld(true);
  const found = [];
  const lamps = [];
  let doorZRaw = null;
  const buckets = new Map();
  src.traverse((o) => {
    if (!o.isMesh || /ground/i.test(o.name)) return;
    if (/^SM_PorchLight_/.test(o.name)) {
      o.geometry.computeBoundingBox();
      lamps.push(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld).getCenter(new THREE.Vector3()));
    }
    const kind = colliderKind(o.name);
    if (kind || o.name === 'SM_Door') {
      o.geometry.computeBoundingBox();
      const box = o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld);
      if (kind) found.push({ name: o.name, kind, box });
      if (o.name === 'SM_Door') doorZRaw = (box.min.z + box.max.z) / 2;
    }
    const mat = Array.isArray(o.material) ? o.material[0] : o.material;
    if (!mat) return;
    pushToBucket(buckets, mat, cleanGeometry(o));
  });

  const inner = new THREE.Group();
  mergeBuckets(buckets, inner);

  const box = envelope.isEmpty() ? new THREE.Box3().setFromObject(inner) : envelope;
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const origin = { x: -center.x, y: -box.min.y, z: -center.z };
  const interiorFinish = createInteriorFinish(grain, origin);
  inner.position.set(origin.x, origin.y, origin.z);
  const colliders = [];
  // Wall and partition boxes in the cabin-local frame, tagged with their cutaway layer, for wallpaper faces.
  const walls = [];
  for (const part of found) {
    if (!/^SM_(Wall|Part)_/.test(part.name)) continue;
    const layer = cabinLayerOf(part.name, part.box);
    if (!layer || !layer.includes('.')) continue;
    const [floor, side] = layer.split('.');
    const b = part.box;
    walls.push({
      floor, side,
      x0: b.min.x + origin.x, x1: b.max.x + origin.x,
      y0: b.min.y + origin.y, y1: b.max.y + origin.y,
      z0: b.min.z + origin.z, z1: b.max.z + origin.z,
    });
  }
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
      if (part.name === 'SM_PorchFloor') {
        const hw = (b.max.x - b.min.x) / 2, hd = (b.max.z - b.min.z) / 2;
        for (const side of [-1, 1]) colliders.push({ shape: 'box', x: x + side * (hw - 0.055), z, hw: 0.055, hd, y0, y1: y1 - 0.06 });
        colliders.push({ shape: 'box', x, z: z + hd - 0.055, hw, hd: 0.055, y0, y1: y1 - 0.06 });
      }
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
  let builtCutaway = null;
  const ensureCutaway = () => (builtCutaway ??= buildCutawayGroups(src, origin, interiorFinish));
  return {
    model: root,
    size,
    origin,
    interiorFinish,
    colliders,
    walls,
    lightAnchors: lamps.map((p) => ({ x: p.x + origin.x, y: p.y + origin.y, z: p.z + origin.z })),
    doorDist: doorZRaw === null ? size.z / 2 + 0.9 : doorZRaw + origin.z,
    parts: buckets.size,
    get cutaway() { return ensureCutaway().cutaway; },
    get layers() { return ensureCutaway().layers; },
  };
}
