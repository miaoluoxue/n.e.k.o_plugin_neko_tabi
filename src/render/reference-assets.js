// Minimal asset bridge for the reference world: sculpted world meshes and shrine surface textures.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const BASE = 'assets/majo/';
const SCULPT_TYPES = {
  stone_lantern: ['sculpt_stone_lantern'],
  komainu: ['sculpt_komainu_a', 'sculpt_komainu_un'],
  kitsune: ['sculpt_kitsune_key', 'sculpt_kitsune_jewel'],
  great_lantern: ['sculpt_great_lantern', 'sculpt_great_lantern_mid', 'sculpt_great_lantern_far', 'sculpt_great_lantern_hang'],
  rockfam: ['sculpt_rock_field', 'sculpt_rock_split', 'sculpt_rock_ledge', 'sculpt_rock_shelf', 'sculpt_rock_crag', 'sculpt_rock_cobble'],
  drywall: ['sculpt_wall_drystone'],
  mill: ['sculpt_mill_lake', 'sculpt_mill_lake_sails'],
  landmarks: ['sculpt_lm_shrine', 'sculpt_lm_upright', 'sculpt_lm_lintel', 'sculpt_lm_standing_a', 'sculpt_lm_standing_b',
    'sculpt_lm_dolmen', 'sculpt_lm_cairn', 'sculpt_lm_well_a', 'sculpt_lm_well_b', 'sculpt_lm_bench', 'sculpt_lm_hive_skep', 'sculpt_lm_hive_box'],
  ground: ['sculpt_ground_tor_a', 'sculpt_ground_tor_b', 'sculpt_ground_quarry', 'sculpt_ground_spoil',
    'sculpt_ground_quarry_face_a', 'sculpt_ground_quarry_face_b', 'sculpt_ground_quarry_half'],
  pot: ['sculpt_pot_clay'],
  barrel: ['sculpt_barrel_large'],
  bucket: ['sculpt_bucket_wood'],
  pumpkin: ['sculpt_pumpkin_a', 'sculpt_pumpkin_b'],
  jar: ['sculpt_jar_a'],
  cart: ['sculpt_cart'],
  hen: ['sculpt_ani_chicken'],
};

export async function createReferenceAssets() {
  let manifest = {};
  try {
    const res = await fetch(BASE + 'manifest.json');
    if (res.ok) manifest = await res.json();
  } catch (err) {
    console.warn('[assets:majo] manifest unavailable', err?.message || err);
  }
  const gltfs = new Map();
  const textures = new Map();
  const loader = new GLTFLoader();
  const texLoader = new THREE.TextureLoader();

  const loadModel = async (id) => {
    const entry = manifest[id];
    if (!entry || entry.type !== 'model' || gltfs.has(id)) return gltfs.get(id) || null;
    try {
      const gltf = await loader.loadAsync(BASE + entry.file);
      gltf.scene.traverse((o) => {
        if (!o.isMesh) return;
        o.castShadow = true;
        o.receiveShadow = true;
      });
      gltfs.set(id, gltf);
      return gltf;
    } catch (err) {
      console.warn('[assets:majo] model failed', id, err?.message || err);
      return null;
    }
  };

  const loadTexture = async (id) => {
    const entry = manifest[id];
    if (!entry || entry.type !== 'texture' || textures.has(id)) return textures.get(id) || null;
    try {
      const tex = await texLoader.loadAsync(BASE + entry.file);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.anisotropy = 4;
      textures.set(id, tex);
      return tex;
    } catch (err) {
      console.warn('[assets:majo] texture failed', id, err?.message || err);
      return null;
    }
  };

  const ids = Object.keys(manifest);
  await Promise.all(ids.map((id) => (manifest[id].type === 'texture' ? loadTexture(id) : loadModel(id))));

  const typeOf = new Map();
  for (const [type, list] of Object.entries(SCULPT_TYPES)) for (const id of list) typeOf.set(id, type);

  const api = {
    manifest,
    base: BASE,
    info: (id) => manifest[id] || null,
    has: (id) => id in manifest,
    ids: (prefix = '') => Object.keys(manifest).filter((id) => id.startsWith(prefix)),
    ready: (id) => gltfs.has(id),
    load: (id) => loadModel(id) || Promise.resolve(null),
    want: (id) => !!gltfs.has(id),
    clips: () => [],
    raw: (id) => gltfs.get(id) || null,
    model: (id) => (gltfs.has(id) ? gltfs.get(id).scene.clone(true) : null),
    texture: (id) => textures.get(id) || null,
    progress: () => ({ got: gltfs.size + textures.size, total: ids.length, files: ids.length, done: gltfs.size + textures.size }),
    stream() {},
    fetchUrl: async (url) => {
      const r = await fetch(url);
      return r.ok ? r.arrayBuffer() : null;
    },
  };

  const sculpt = {
    enabled: true,
    types: new Set(Object.keys(SCULPT_TYPES)),
    typeOf: (id) => typeOf.get(id) || null,
    on: (type) => !!type && sculpt.types.has(type),
  };

  return { assets: api, sculpt };
}
