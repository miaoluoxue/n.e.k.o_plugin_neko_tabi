// Draws placed furniture inside the cabin, the placement ghost, and turns the mouse into a floor point.
import * as THREE from 'three';

const GHOST_OK = new THREE.MeshBasicMaterial({ color: 0x7ee0a8, transparent: true, opacity: 0.45, depthWrite: false });
const GHOST_BAD = new THREE.MeshBasicMaterial({ color: 0xf08a8a, transparent: true, opacity: 0.45, depthWrite: false });
const HOVER = new THREE.MeshBasicMaterial({ color: 0xfff2b0, transparent: true, opacity: 0.35, depthWrite: false });

export function createFurnitureView(world3d) {
  const group = new THREE.Group();
  group.name = 'home:furniture';
  world3d.homeGroup.add(group);
  const models = new Map();      // model key -> THREE.Object3D | null (failed) | Promise
  const instances = new Map();   // uid -> Object3D
  let builtKey = '';
  let ghost = null;
  let ghostModel = '';
  let hoverBox = null;
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2(0, 0);
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const hitV = new THREE.Vector3();
  const hitOut = { x: 0, z: 0 };
  let pointerIn = false;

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
      gltf.scene.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      models.set(key, gltf.scene);
      builtKey = '';
      return gltf.scene;
    }).catch(() => { models.set(key, null); return null; });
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
    for (const obj of instances.values()) group.remove(obj);
    instances.clear();
    for (const f of list) {
      const spec = fur?.entry?.(f.id);
      if (!spec) continue;
      const src = ready(spec.model);
      if (!src) { load(spec.model); continue; }
      const obj = src.clone(true);
      obj.position.set(f.x, floorY[f.floorId] ?? 0, f.z);
      obj.rotation.y = f.yaw || 0;
      obj.userData.uid = f.uid;
      obj.userData.floorId = f.floorId;
      obj.userData.outdoor = !!f.outdoor;
      group.add(obj);
      instances.set(f.uid, obj);
    }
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
      const key = `${h.property.updatedAt}|${G.furniture?.catalog?.length || 0}|${h.data ? 1 : 0}`;
      if (key !== builtKey) {
        builtKey = key;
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
        }
      } else if (ghost) {
        ghost.visible = false;
      }
      showHover(G, build?.active && !build.held ? build.hover : null);
    },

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
