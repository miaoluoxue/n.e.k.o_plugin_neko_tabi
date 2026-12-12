// Draws placed furniture inside the cabin, the placement ghost, and turns the mouse into a floor point.
import { presentationTime } from '../photo/photo.js';
import * as THREE from 'three';
import { getActor } from '../core/actors.js';
import { createFurnitureBatches } from './furniture-batches.js';

const getActorFor = (G, id) => getActor(G, id)?.space;
const RESIDENTS = ['owner', 'catgirl'];

const GHOST_OK = new THREE.MeshBasicMaterial({ color: 0x7ee0a8, transparent: true, opacity: 0.45, depthWrite: false });
const GHOST_BAD = new THREE.MeshBasicMaterial({ color: 0xf08a8a, transparent: true, opacity: 0.45, depthWrite: false });
const HOVER = new THREE.MeshBasicMaterial({ color: 0xfff2b0, transparent: true, opacity: 0.35, depthWrite: false });
// A fixed pool: the scene's light count never changes, so switching lamps never recompiles shaders.
const LAMP_POOL = 2;
const LAMP_GAIN = 9;

function glowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.35, 'rgba(255,255,255,0.45)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

// How much the lamps should glow: dusk and night, a little more under heavy cloud.
export function lampLevel(mood, cloud = 0) {
  if (!mood) return 0;
  const dark = Math.max(mood.night || 0, (mood.dusk || 0) * 0.6);
  return Math.min(1, dark + Math.max(0, cloud - 0.7) * 0.6);
}

export function createFurnitureView(world3d) {
  const group = new THREE.Group();
  group.name = 'home:furniture';
  world3d.homeGroup.add(group);
  const models = new Map();      // model key -> THREE.Object3D | null (failed) | Promise
  const instances = new Map();   // uid -> Object3D
  const batches = createFurnitureBatches(group);
  // What the instances were last built from; compared field by field each frame.
  const built = { rev: -1, n: -1, data: null };
  let ghost = null;
  let ghostModel = '';
  let hoverBox = null;
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2(0, 0);
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const hitV = new THREE.Vector3();
  const hitOut = { x: 0, z: 0 };
  let pointerIn = false;
  const lamps = [];
  const tex = typeof document !== 'undefined' ? glowTexture() : null;
  for (let i = 0; i < LAMP_POOL; i++) {
    const light = new THREE.PointLight(0xffd9a0, 0, 6, 2);
    light.castShadow = false;
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: tex, color: 0xffd59a, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    glow.scale.set(0.3, 0.3, 1);
    glow.userData.noCull = true;
    group.add(light, glow);
    lamps.push({ light, glow });
  }
  const lampPick = [];
  let windowMats = null;
  const tmpLocal = { x: 0, z: 0 };

  const canvas = world3d.renderer?.domElement || world3d.canvas;
  canvas?.addEventListener?.('pointermove', (e) => {
    const r = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    pointerIn = true;
  });
  canvas?.addEventListener?.('pointerleave', () => { pointerIn = false; });

  function load(key) {
    if (models.has(key)) return models.get(key);
    const file = world3d.manifest?.[key]?.file;
    if (!file || !world3d.loader) { models.set(key, null); return null; }
    const p = world3d.loader.loadAsync(`assets/${file}`).then((gltf) => {
      world3d.cabinShell?.interiorFinish?.furniture(gltf.scene);
      gltf.scene.traverse((o) => { if (o.isMesh) { o.castShadow = !o.material.transparent; o.receiveShadow = !o.material.transparent; } });
      models.set(key, gltf.scene);
      built.rev = -1;
      return gltf.scene;
    }).catch(() => { models.set(key, null); built.rev = -1; return null; });
    models.set(key, p);
    return p;
  }

  function ready(key) {
    const m = models.get(key);
    return m && !(m instanceof Promise) ? m : null;
  }

  function rebuild(G) {
    const fur = G.furniture;
    const list = G.homestead?.property?.furniture || [];
    const floorY = fur?.space?.(G)?.floorY || {};
    let loading = false;
    for (const obj of instances.values()) group.remove(obj);
    instances.clear();
    for (const f of list) {
      const spec = fur?.entry?.(f.id);
      if (!spec) continue;
      const src = ready(spec.model);
      if (!src) {
        if (load(spec.model) instanceof Promise) loading = true;
        continue;
      }
      const obj = src.clone(true);
      // Only tall pieces cast shadows: low ones barely show one indoors and each caster is another draw.
      const caster = spec.size[1] >= 1.2;
      obj.traverse((o) => { if (o.isMesh) o.castShadow = caster && !o.material.transparent; });
      applyVariant(obj, fur?.variant?.(f.variant || 'default')?.swaps);
      obj.position.set(f.x, floorY[f.floorId] ?? 0, f.z);
      obj.rotation.y = f.yaw || 0;
      obj.userData.uid = f.uid;
      obj.userData.floorId = f.floorId;
      obj.userData.outdoor = !!f.outdoor;
      group.add(obj);
      instances.set(f.uid, obj);
    }
    if (!loading && world3d.cabinShell?.interiorFinish) batches.rebuild(instances);
    else batches.clear();
  }

  // Recoloured copies of shared materials, one per (material, colour), reused by every piece in that style.
  const tinted = new Map();
  function applyVariant(obj, swaps) {
    if (!swaps || !Object.keys(swaps).length) return;
    obj.traverse((o) => {
      if (!o.isMesh || !o.material) return;
      const hex = swaps[o.material.name];
      if (!hex) return;
      const key = `${o.material.uuid}|${hex}`;
      let m = tinted.get(key);
      if (!m) {
        m = world3d.cabinShell?.interiorFinish?.material(o.material, 'furniture', hex) || o.material.clone();
        if (!world3d.cabinShell?.interiorFinish) m.color?.set(hex);
        tinted.set(key, m);
      }
      o.material = m;
    });
  }

  function setGhostModel(key) {
    if (ghostModel === key && ghost) return ghost;
    if (ghost) group.remove(ghost);
    ghost = null;
    ghostModel = key;
    const src = ready(key);
    if (!src) { load(key); return null; }
    ghost = src.clone(true);
    ghost.traverse((o) => { if (o.isMesh) { o.material = GHOST_OK; o.castShadow = false; o.receiveShadow = false; } });
    ghost.renderOrder = 6;
    group.add(ghost);
    return ghost;
  }

  function paintGhost(mat) {
    ghost?.traverse((o) => { if (o.isMesh && o.material !== mat) o.material = mat; });
  }

  function showHover(G, uid) {
    const obj = uid ? instances.get(uid) : null;
    if (!obj) { if (hoverBox) hoverBox.visible = false; return; }
    if (!hoverBox) {
      hoverBox = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), HOVER);
      hoverBox.renderOrder = 6;
      group.add(hoverBox);
    }
    const f = G.homestead.property.furniture.find((x) => x.uid === uid);
    const spec = f && G.furniture.entry(f.id);
    if (!spec) { hoverBox.visible = false; return; }
    hoverBox.scale.set(spec.size[0] + 0.06, spec.size[1] + 0.06, spec.size[2] + 0.06);
    hoverBox.position.set(obj.position.x, obj.position.y + spec.size[1] / 2, obj.position.z);
    hoverBox.rotation.y = obj.rotation.y;
    hoverBox.visible = true;
  }

  return {
    group,

    sync(G) {
      const h = G.homestead;
      group.visible = !!h && !h.packed;
      if (!group.visible) return;
      const n = G.furniture?.catalog?.length || 0;
      if (built.rev !== h.property.updatedAt || built.n !== n || built.data !== h.data) {
        built.rev = h.property.updatedAt;
        built.n = n;
        built.data = h.data;
        rebuild(G);
      }
      // Indoors only the shown floor is drawn; from outside only balcony pieces are visible at all.
      const cut = G.interior?.cutaway;
      const build = G.furniture?.build;
      const heldUid = build?.active ? build.held?.uid : null;
      for (const obj of instances.values()) {
        const onShown = cut?.active ? obj.userData.floorId === cut.floor : obj.userData.outdoor;
        obj.visible = onShown && obj.userData.uid !== heldUid;
      }
      batches.sync(heldUid);
      const pv = build?.preview;
      if (build?.active && build.held && pv?.valid) {
        const spec = G.furniture.entry(build.held.id);
        const g = spec ? setGhostModel(spec.model) : null;
        if (g) {
          const floorY = G.furniture.space(G)?.floorY?.[pv.floorId] ?? 0;
          g.position.set(pv.x, floorY + 0.01, pv.z);
          g.rotation.y = pv.yaw;
          paintGhost(pv.ok ? GHOST_OK : GHOST_BAD);
          g.visible = true;
        } else if (ghost) {
          // A wallpaper roll has no model: hide the last piece's ghost.
          ghost.visible = false;
        }
      } else if (ghost) {
        ghost.visible = false;
      }
      showHover(G, build?.active && !build.held ? build.hover : null);
      this.syncLamps(G);
    },

    // Windows glow warm after dark while someone is home, so the cabin reads as lived-in from outside.
    syncWindows(G, dark) {
      if (world3d.cabinLighting) return;
      if (!windowMats) {
        windowMats = [];
        world3d.cabinShell?.model?.traverse?.((o) => {
          const m = o.material;
          if (o.isMesh && m && /^M_Glass/.test(m.name || '') && !windowMats.includes(m)) windowMats.push(m);
        });
      }
      if (!windowMats.length) return;
      const someone = RESIDENTS.some((id) => getActorFor(G, id) === 'home');
      const glow = G.homestead && !G.homestead.packed && someone ? dark : 0;
      for (const m of windowMats) {
        if (!m.emissive) continue;
        m.emissive.setRGB(1, 0.72, 0.42);
        m.emissiveIntensity = 0.85 * glow;
      }
    },

    // Lights the lamps on the floor being shown, at dusk and at night.
    syncLamps(G) {
      const cut = G.interior?.cutaway;
      const dark = lampLevel(world3d.daylightMood, presentationTime(G)?.weatherAmount?.()?.cloud || 0);
      this.syncWindows(G, dark);
      const level = cut?.active ? dark : 0;
      lampPick.length = 0;
      if (level > 0.01) {
        for (const f of G.homestead.property.furniture) {
          if (f.floorId !== cut.floor) continue;
          const spec = G.furniture.entry(f.id);
          if (spec?.light) lampPick.push(f);
          if (lampPick.length >= LAMP_POOL) break;
        }
      }
      const floorY = G.furniture?.space?.(G)?.floorY || {};
      for (let i = 0; i < lamps.length; i++) {
        const { light, glow } = lamps[i];
        const f = lampPick[i];
        if (!f) { light.intensity = 0; glow.material.opacity = 0; continue; }
        const L = G.furniture.entry(f.id).light;
        const c = Math.cos(f.yaw || 0);
        const s = Math.sin(f.yaw || 0);
        tmpLocal.x = f.x + L.at[0] * c + L.at[2] * s;
        tmpLocal.z = f.z - L.at[0] * s + L.at[2] * c;
        light.position.set(tmpLocal.x, (floorY[f.floorId] ?? 0) + L.at[1], tmpLocal.z);
        glow.position.copy(light.position);
        light.color.set(L.color || '#ffd9a0');
        light.distance = L.range || 6;
        light.intensity = (L.intensity || 1) * LAMP_GAIN * level;
        glow.material.opacity = 0.35 * level;
      }
    },

    lamps,

    // World x/z where the mouse ray meets the horizontal plane at height y, or null.
    pointerOnPlane(y) {
      if (!pointerIn || !world3d.camera) return null;
      ray.setFromCamera(ndc, world3d.camera);
      plane.constant = -y;
      if (!ray.ray.intersectPlane(plane, hitV)) return null;
      hitOut.x = hitV.x;
      hitOut.z = hitV.z;
      return hitOut;
    },

    instances,
  };
}
