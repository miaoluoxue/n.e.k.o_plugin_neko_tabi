// Renders real catalog furniture into cached thumbnails on demand using one shared offscreen renderer.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const cache = new Map();
let manifest, queue = Promise.resolve();
const CACHE_LIMIT = 64;
const COLORS = { M_Wood_Warm: 0xac7e54, M_Wood_Light: 0xcaa47a, M_Trim_White: 0xf4eddf, M_Fabric_Cream: 0xeee4cf, M_Fabric_Blue: 0x91b2c0, M_Door_Blue: 0x91b2c0 };

async function renderModel(model) {
  manifest ??= fetch('assets/manifest.json').then((r) => {
    if (!r.ok) throw Error('thumbnail manifest');
    return r.json();
  }).catch((error) => { manifest = undefined; throw error; });
  const entry = (await manifest)[model];
  if (!entry?.file) return null;
  let object, renderer;
  const geometries = new Set(), materials = new Set(), textures = new Set();
  try {
    ({ scene: object } = await new GLTFLoader().loadAsync(`assets/${entry.file}`));
    object.traverse((o) => {
      if (o.geometry) geometries.add(o.geometry);
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
        if (!m || materials.has(m)) continue;
        materials.add(m);
        if (COLORS[m.name]) m.color?.setHex(COLORS[m.name]);
        if (m.emissive) m.emissiveIntensity = 0.12;
        for (const value of Object.values(m)) if (value?.isTexture) textures.add(value);
      }
      if (o.skeleton?.boneTexture) textures.add(o.skeleton.boneTexture);
    });
    renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
    renderer.setSize(144, 144);
    renderer.setClearColor(0, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xffffff, 0xd3c4ac, 1.6));
    const light = new THREE.DirectionalLight(0xfff3de, 2);
    light.position.set(4, 7, 5);
    scene.add(light, object);
    const box = new THREE.Box3().setFromObject(object), size = box.getSize(new THREE.Vector3()), center = box.getCenter(new THREE.Vector3());
    const radius = Math.max(size.x, size.y, size.z, 0.1) * 0.7;
    const camera = new THREE.OrthographicCamera(-radius, radius, radius, -radius, 0.01, 100);
    camera.position.copy(center).add(new THREE.Vector3(4, 2.8, 4).multiplyScalar(radius));
    camera.lookAt(center);
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
    return renderer.domElement.toDataURL('image/png');
  } finally {
    object?.removeFromParent();
    for (const geometry of geometries) geometry.dispose();
    for (const material of materials) material.dispose();
    const images = new Set();
    for (const texture of textures) {
      const image = texture.source?.data;
      if (image) images.add(image);
      texture.dispose();
    }
    for (const image of images) image.close?.();
    renderer?.renderLists.dispose();
    renderer?.dispose();
    renderer?.forceContextLoss();
  }
}

export function itemThumbnail(model) {
  if (!model) return Promise.resolve(null);
  if (!cache.has(model)) {
    const job = queue.then(async () => {
      for (let attempt = 0; attempt < 2; attempt++) {
        try { return await renderModel(model); }
        catch { if (attempt) return null; }
      }
      return null;
    });
    cache.set(model, job);
    while (cache.size > CACHE_LIMIT) cache.delete(cache.keys().next().value);
    queue = job.then((url) => {
      if (!url && cache.get(model) === job) cache.delete(model);
    });
  }
  return cache.get(model);
}
