// Renders real catalog furniture into cached thumbnails on demand using one shared offscreen renderer.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const cache = new Map();
let manifest, renderer, scene, camera, queue = Promise.resolve();
const COLORS = { M_Wood_Warm: 0xac7e54, M_Wood_Light: 0xcaa47a, M_Trim_White: 0xf4eddf, M_Fabric_Cream: 0xeee4cf, M_Fabric_Blue: 0x91b2c0, M_Door_Blue: 0x91b2c0 };

async function renderModel(model) {
  manifest ??= fetch('assets/manifest.json').then((r) => { if (!r.ok) throw Error('thumbnail manifest'); return r.json(); });
  const entry = (await manifest)[model];
  if (!entry?.file) return null;
  if (!renderer) {
    renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
    renderer.setSize(144, 144);
    renderer.setClearColor(0, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1;
    scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xffffff, 0xd3c4ac, 1.6));
    const light = new THREE.DirectionalLight(0xfff3de, 2);
    light.position.set(4, 7, 5);
    scene.add(light);
    camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 100);
  }
  const { scene: object } = await new GLTFLoader().loadAsync(`assets/${entry.file}`);
  const box = new THREE.Box3().setFromObject(object), size = box.getSize(new THREE.Vector3()), center = box.getCenter(new THREE.Vector3());
  const radius = Math.max(size.x, size.y, size.z, 0.1) * 0.7;
  camera.left = camera.bottom = -radius;
  camera.right = camera.top = radius;
  camera.position.copy(center).add(new THREE.Vector3(4, 2.8, 4).multiplyScalar(radius));
  camera.lookAt(center);
  camera.updateProjectionMatrix();
  const geometries = new Set(), materials = new Set(), textures = new Set();
  object.traverse((o) => {
    if (!o.isMesh) return;
    geometries.add(o.geometry);
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      if (!m || materials.has(m)) continue;
      materials.add(m);
      if (COLORS[m.name]) m.color?.setHex(COLORS[m.name]);
      if (m.emissive) m.emissiveIntensity = 0.12;
      for (const value of Object.values(m)) if (value?.isTexture) textures.add(value);
    }
  });
  scene.add(object);
  try {
    renderer.render(scene, camera);
    return renderer.domElement.toDataURL('image/png');
  } finally {
    object.removeFromParent();
    for (const geometry of geometries) geometry.dispose();
    for (const material of materials) material.dispose();
    for (const texture of textures) texture.dispose();
    renderer.renderLists.dispose();
  }
}

export function itemThumbnail(model) {
  if (!model) return Promise.resolve(null);
  if (!cache.has(model)) {
    const job = queue.then(() => renderModel(model)).catch(() => null);
    cache.set(model, job);
    queue = job.then(() => undefined);
  }
  return cache.get(model);
}
