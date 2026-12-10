// Builds native cabin planters, patio accents and warm timber lanterns from shared geometry.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const CREAM = 0xe9dcc5, WOOD = 0xba946a, DARK_WOOD = 0x8b6b4a, SLATE = 0x647b8c;

function colored(geometry, matrix, tint) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
  g.applyMatrix4(matrix);
  for (const key of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(key)) g.deleteAttribute(key);
  const n = g.attributes.position.count;
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  const old = g.attributes.color;
  const values = new Float32Array(n * 3);
  const color = new THREE.Color(tint);
  for (let i = 0; i < n; i++) {
    values[i * 3] = (old?.getX(i) ?? 1) * color.r;
    values[i * 3 + 1] = (old?.getY(i) ?? 1) * color.g;
    values[i * 3 + 2] = (old?.getZ(i) ?? 1) * color.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(values, 3));
  return g;
}

function combine(parts) {
  const geometry = mergeGeometries(parts, false);
  for (const part of parts) if (part !== geometry) part.dispose();
  return geometry;
}

function builder() {
  const parts = [];
  const matrix = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3();
  const add = (g, x, y, z, tint, yaw = 0) => {
    matrix.compose(v.set(x, y, z), q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, yaw), new THREE.Vector3(1, 1, 1));
    parts.push(colored(g, matrix, tint));
    g.dispose();
  };
  return {
    parts,
    box(x, y, z, w, h, d, tint, bevel = false) {
      add(bevel ? new RoundedBoxGeometry(w, h, d, 1, Math.min(0.018, w * 0.12, h * 0.12, d * 0.12)) : new THREE.BoxGeometry(w, h, d), x, y, z, tint);
    },
    add,
    finish() { return combine(parts); },
  };
}

export function createCozyLantern() {
  const b = builder();
  b.box(0, 0.1, 0, 0.46, 0.2, 0.46, 0xbab4a6, true);
  b.box(0, 1.04, 0, 0.17, 1.78, 0.17, WOOD);
  b.box(0, 0.27, 0, 0.25, 0.1, 0.25, DARK_WOOD);
  b.box(0, 1.99, 0, 0.65, 0.12, 0.65, DARK_WOOD, true);
  for (const x of [-0.235, 0.235]) for (const z of [-0.235, 0.235]) b.box(x, 2.34, z, 0.055, 0.63, 0.055, WOOD);
  b.box(0, 2.7, 0, 0.65, 0.1, 0.65, DARK_WOOD, true);
  b.add(new THREE.ConeGeometry(0.51, 0.30, 4), 0, 2.9, 0, SLATE, Math.PI / 4);
  b.add(new THREE.ConeGeometry(0.05, 0.1, 8), 0, 3.08, 0, 0xb49b70);
  const body = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.84 });
  body.name = 'garden:lantern-body';
  const shade = new THREE.MeshStandardMaterial({ color: 0xf5e9cd, roughness: 0.65, emissive: 0xffcb85, emissiveIntensity: 0 });
  shade.name = 'garden:lantern-shade';
  const scene = new THREE.Group();
  scene.name = 'garden:timber-lantern';
  const base = new THREE.Mesh(b.finish(), body);
  const pane = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.56, 0.4), shade);
  pane.position.y = 2.34;
  for (const mesh of [base, pane]) { mesh.castShadow = true; mesh.receiveShadow = true; scene.add(mesh); }
  return { scene, shade };
}

export function createFencePostGeometry() {
  const b = builder();
  b.box(0, 0.42, 0, 0.11, 0.84, 0.11, WOOD);
  b.box(0, 0.86, 0, 0.20, 0.08, 0.20, CREAM, true);
  return b.finish();
}

export function createCabinAccents(world3d, G, config) {
  if (!config) return null;
  const root = new THREE.Group();
  root.name = 'home:accents';
  root.userData.noGardenBounds = true;
  world3d.homeGroup.add(root);
  const groups = {};
  const material = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.86 });
  material.name = 'home:accent-surfaces';
  const matrix = new THREE.Matrix4(), local = new THREE.Matrix4();
  const q = new THREE.Quaternion(), position = new THREE.Vector3(), scale = new THREE.Vector3();
  const sections = { porch: [], lowerWindow: [], balcony: [], upperWindow: [] };

  function model(parts, key, x, y, z, size = 1, yaw = 0, flowerTint = null) {
    const src = world3d.models[key]?.scene;
    if (!src) return;
    src.updateMatrixWorld(true);
    matrix.compose(position.set(x, y, z), q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, yaw), scale.setScalar(size));
    src.traverse((o) => {
      if (!o.isMesh) return;
      const m = Array.isArray(o.material) ? o.material[0] : o.material;
      const tint = flowerTint && /petal/i.test(m.name) ? flowerTint : m.color;
      local.multiplyMatrices(matrix, o.matrixWorld);
      parts.push(colored(o.geometry, local, tint));
    });
  }

  for (const item of [...config.pots, ...config.patio]) {
    const section = item.floor === 'porch' ? sections.porch : sections.balcony;
    if (item.model === 'flowerPlanter') {
      const b = builder();
      const s = item.scale, { x, y, z } = item;
      const w = 0.74 * s, h = 0.6 * s;
      b.box(x, y + 0.06 * s, z, w, 0.12 * s, w, WOOD);
      for (const side of [-1, 1]) {
        b.box(x, y + h / 2, z + side * (w / 2 - 0.03 * s), w, h, 0.06 * s, CREAM);
        b.box(x + side * (w / 2 - 0.03 * s), y + h / 2, z, 0.06 * s, h, w, CREAM);
        b.box(x, y + h - 0.04 * s, z + side * w / 2, w + 0.05 * s, 0.09 * s, 0.08 * s, WOOD, true);
        b.box(x + side * w / 2, y + h - 0.04 * s, z, 0.08 * s, 0.09 * s, w + 0.05 * s, WOOD, true);
      }
      b.box(x, y + h - 0.06 * s, z, w - 0.1 * s, 0.025 * s, w - 0.1 * s, 0x786b50);
      section.push(b.finish());
      for (let i = 0; i < 13; i++) {
        const a = i * 2.399963, r = Math.sqrt(i / 13) * w * 0.32;
        model(section, i % 3 ? 'flowerPatch' : 'flower', x + Math.cos(a) * r, y + h - 0.03, z + Math.sin(a) * r, (0.58 + (i % 4) * 0.12) * s, a, i % 3 ? 0xb9a3d9 : 0xfff4db);
      }
      world3d.homePropItems.push({ shape: 'box', x, z, hw: w / 2 + 0.025 * s, hd: w / 2 + 0.025 * s, y0: y, y1: y + h });
      continue;
    }
    model(section, item.model, item.x, item.y, item.z, item.scale, item.yaw || 0);
    const src = world3d.models[item.model]?.scene;
    if (src && item.collide !== false) {
      const box = new THREE.Box3().setFromObject(src);
      const size = box.getSize(new THREE.Vector3()).multiplyScalar(item.scale);
      world3d.homePropItems.push({ shape: 'box', x: item.x, z: item.z, hw: size.x / 2, hd: size.z / 2, y0: item.y, y1: item.y + size.y, rot: item.yaw || 0 });
    }
  }
  for (const box of config.windowBoxes) {
    const b = builder();
    const { x, y, z, width: w, height: h, depth: d } = box;
    b.box(x, y + 0.03, z, w, 0.06, d, DARK_WOOD);
    b.box(x, y + h / 2, z + d / 2 - 0.025, w, h, 0.05, WOOD);
    b.box(x, y + h / 2, z - d / 2 + 0.025, w, h, 0.05, WOOD);
    for (const side of [-1, 1]) b.box(x + side * (w / 2 - 0.025), y + h / 2, z, 0.05, h, d, WOOD);
    b.box(x, y + h - 0.035, z, w - 0.09, 0.025, d - 0.06, 0x786b50);
    for (const side of [-1, 1]) b.box(x + side * w * 0.32, y - 0.045, z - 0.035, 0.07, 0.15, 0.13, CREAM);
    const section = box.floor === '1F' ? sections.lowerWindow : sections.upperWindow;
    section.push(b.finish());
    for (let i = 0; i < 9; i++) {
      const px = x - w * 0.39 + (i % 5) * w * 0.19;
      const pz = z + (i < 5 ? 0.045 : -0.045);
      model(section, i % 3 === 0 ? 'flowerPatch' : 'flower', px, y + h - 0.02, pz, 0.35 + (i % 3) * 0.045, i * 1.8, i % 2 ? 0xc6b7dd : 0xfff4db);
    }
    world3d.homePropItems.push({ shape: 'box', x, z, hw: w / 2, hd: d / 2, y0: y - 0.12, y1: y + h });
  }
  for (const [name, parts] of Object.entries(sections)) {
    const group = new THREE.Group();
    group.name = `home:accents:${name}`;
    if (parts.length) {
      const mesh = new THREE.Mesh(combine(parts), material);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);
    }
    root.add(group);
    groups[name] = group;
  }
  const shades = world3d.gardenLanternShade;
  return {
    root,
    groups,
    setQuality(quality) {
      const shadow = quality !== 'low' && quality !== 'mobile';
      for (const group of Object.values(groups)) for (const mesh of group.children) mesh.castShadow = shadow;
    },
    connectReference(hook) {
      if (typeof hook !== 'function') return;
      const materials = new Set([material]);
      world3d.models.gardenLantern?.scene.traverse((o) => { if (o.isMesh) materials.add(o.material); });
      for (const m of materials) {
        m.userData.surface = 'none';
        m.userData.look = { rim: 0.03, wrap: 0.2, shadowTint: 0.25, detail: 0, bump: 0, fine: 0 };
        hook(m);
        m.needsUpdate = true;
      }
    },
    syncVisibility() {
      const whole = world3d.cabinOutdoor?.visible !== false;
      const cut = G.interior?.cutaway;
      groups.balcony.visible = whole || cut?.floor === '2F';
      groups.lowerWindow.visible = whole || world3d.cabinShell?.layers['1F'].front.visible === true;
      groups.upperWindow.visible = groups.balcony.visible && (whole || world3d.cabinShell?.layers['2F'].front.visible === true);
    },
    updateLight(level) { if (shades) shades.emissiveIntensity = Math.max(0, Math.min(1, level)) * 0.8; },
  };
}
