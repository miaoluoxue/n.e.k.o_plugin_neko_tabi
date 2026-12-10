// Refines cabin surfaces once at load time with shared materials and local-scale grain.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const SURFACES = {
  M_Siding_Cream: [0xefe0c6, 0.86, 0, 'paint'],
  M_Trim_White: [0xfff2da, 0.74, 0, 'paint'],
  M_Wood_Warm: [0xb98c62, 0.76, 0, 'wood'],
  M_Door_Blue: [0xb88b60, 0.68, 0, 'wood'],
  M_Shutter_Blue: [0x9ab7c7, 0.73, 0, 'paint'],
  M_Roof_Slate: [0x71899e, 0.82, 0],
  M_Roof_Course: [0x62798d, 0.88, 0],
  M_Stone_Base: [0xb9b4a6, 0.94, 0],
  M_Tile_Cream: [0xe6dbc5, 0.84, 0],
  M_Grout: [0xc4b9a5, 0.96, 0],
  M_Curtain: [0xf4ead8, 0.98, 0],
  M_Interior_Dark: [0x52616a, 0.94, 0],
  M_Brass: [0xab9167, 0.48, 0.35],
};

function nameVariation(name) {
  let hash = 2166136261;
  for (let i = 0; i < name.length; i++) hash = Math.imul(hash ^ name.charCodeAt(i), 16777619);
  return 0.97 + ((hash >>> 0) % 101) * 0.0005;
}

function refineMaterial(original, grain) {
  if (original.name === 'M_Glass' || original.name === 'M_GlassDoor') {
    return new THREE.MeshBasicMaterial({
      name: original.name, color: 0xc9e1eb, transparent: true,
      opacity: original.name === 'M_GlassDoor' ? 0.1 : 0.14,
      depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
    });
  }
  const mat = original.clone();
  const surface = SURFACES[mat.name];
  if (surface) {
    mat.color.setHex(surface[0]);
    mat.roughness = surface[1];
    mat.metalness = surface[2];
    if (surface[3] && grain) {
      mat.map = grain;
      mat.bumpMap = grain;
      mat.bumpScale = surface[3] === 'wood' ? 0.014 : 0.005;
      mat.onBeforeCompile = softenGrainColor;
      mat.customProgramCacheKey = () => 'cabin-soft-grain-v1';
    }
  }
  return mat;
}

function softenGrainColor(shader) {
  const map = THREE.ShaderChunk.map_fragment.replace(
    'diffuseColor *= sampledDiffuseColor;',
    'diffuseColor *= vec4(mix(vec3(1.0), sampledDiffuseColor.rgb, 0.14), sampledDiffuseColor.a);',
  );
  shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', map);
}

export function createCabinFinish(src, grain = null) {
  const materials = new Map();
  let windowBacking = null;
  src.traverse((o) => {
    const mat = Array.isArray(o.material) ? o.material[0] : o.material;
    if (!windowBacking && mat?.name === 'M_Interior_Dark') {
      windowBacking = refineMaterial(mat, grain);
      materials.set(mat, windowBacking);
    }
  });
  const vertical = /^(SM_(Door|BackDoor|PorchColumn|GlassPost|Downspout)|.*_Shutter)/;
  src.traverse((o) => {
    if (!o.isMesh || !o.material || /ground/i.test(o.name)) return;
    const original = Array.isArray(o.material) ? o.material[0] : o.material;
    if (!materials.has(original)) materials.set(original, refineMaterial(original, grain));
    o.material = materials.get(original);
    if (o.name === 'SM_GableWindow_Glass' && windowBacking) o.material = windowBacking;
    o.userData.cabinGrain = SURFACES[original.name]?.[3] ? (vertical.test(o.name) ? 'vertical' : 'horizontal') : null;
    o.userData.cabinShade = original.transparent ? 1 : nameVariation(o.name);
  });
}

export function cabinDetailGeometry(object) {
  const original = object.geometry;
  if (!/(Frame|Sill|Shutter|PorchColumn|GlassPost|GlassRail|DoorPanel|EntryCheek)|^SM_(Win|BackWin|GableWindow)/.test(object.name)) return original.clone();
  const count = original.index?.count ?? original.getAttribute('position').count;
  if (count !== 36) return original.clone();
  original.computeBoundingBox();
  const box = original.boundingBox;
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const radius = Math.min(0.018, Math.min(size.x, size.y, size.z) * 0.14);
  if (radius < 0.002) return original.clone();
  const normal = original.getAttribute('normal');
  for (let i = 0; i < normal.count; i++) {
    if (Math.max(Math.abs(normal.getX(i)), Math.abs(normal.getY(i)), Math.abs(normal.getZ(i))) < 0.999) return original.clone();
  }
  const geometry = new RoundedBoxGeometry(size.x, size.y, size.z, 1, radius);
  geometry.translate(center.x, center.y, center.z);
  return geometry;
}

export function finishCabinGeometry(geo, object) {
  const position = geo.getAttribute('position');
  const normal = geo.getAttribute('normal');
  const uv = geo.getAttribute('uv');
  const existing = geo.getAttribute('color');
  const color = new Float32Array(position.count * 3);
  const shade = object.userData.cabinShade ?? 1;
  const grain = object.userData.cabinGrain;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
    const nx = Math.abs(normal.getX(i)), ny = Math.abs(normal.getY(i)), nz = Math.abs(normal.getZ(i));
    if (grain && uv) {
      const across = nx > nz ? z : x;
      if (ny > 0.7) uv.setXY(i, x / 2.4, z / 1.2);
      else if (grain === 'vertical') uv.setXY(i, y / 2.4, across / 1.2);
      else uv.setXY(i, across / 2.4, y / 1.2);
    }
    const underside = normal.getY(i) < -0.5 ? 0.9 : 1;
    const k = shade * underside;
    color[i * 3] = (existing?.getX(i) ?? 1) * k;
    color[i * 3 + 1] = (existing?.getY(i) ?? 1) * k;
    color[i * 3 + 2] = (existing?.getZ(i) ?? 1) * k;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(color, 3));
  return geo;
}

export async function loadCabinGrain(loader = new THREE.TextureLoader()) {
  const texture = await loader.loadAsync('assets/textures/cabin/wood-grain.png');
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  return texture;
}
