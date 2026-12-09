// In-world dollhouse cutaway: layer visibility, camera limits, 20m radius culling and horizon veil.
import * as THREE from 'three';
import { getActor } from '../core/actors.js';

const WALL_SIDES = ['front', 'back', 'left', 'right'];
const DEFAULT_CFG = {
  radius: 20,
  rebuild: 0.5,
  veil: { radius: 18, bottom: -2, top: 14 },
  pitchMin: 0.75,
  distMin: 8,
  distMax: 14,
  wallDot: 0.25,
  ghostWalls: false,
};

export function facingWalls(dx, dz, dot = 0.25, out = null) {
  const set = out ? (out.clear(), out) : new Set();
  const len = Math.hypot(dx, dz);
  if (len < 1e-6) return set;
  const ux = dx / len;
  const uz = dz / len;
  if (uz > dot) set.add('front');
  if (-uz > dot) set.add('back');
  if (-ux > dot) set.add('left');
  if (ux > dot) set.add('right');
  return set;
}

function hasNoFogMaterial(mat) {
  if (!mat) return false;
  if (Array.isArray(mat)) {
    for (let i = 0; i < mat.length; i++) {
      if (mat[i]?.fog === false) return true;
    }
    return false;
  }
  return mat.fog === false;
}

export function createRadiusCuller() {
  const candidates = [];
  const hidden = [];
  const sphere = new THREE.Sphere();
  let rootScene = null;

  function visit(node, excluded) {
    if (!node || excluded?.has(node)) return;
    if (!node.isPoints && (node.isMesh || node.isInstancedMesh || node.isLine) && !node.userData?.noCull && !hasNoFogMaterial(node.material)) {
      candidates.push(node);
    }
    const children = node.children;
    if (children) {
      for (let i = 0; i < children.length; i++) visit(children[i], excluded);
    }
  }

  return {
    candidates,
    collect(scene, excluded = null) {
      candidates.length = 0;
      rootScene = scene || null;
      if (rootScene) visit(rootScene, excluded);
    },
    begin(cx, cz, radius = 20) {
      hidden.length = 0;
      for (let i = 0; i < candidates.length; i++) {
        const o = candidates[i];
        if (!o || !o.visible) continue;
        const geo = o.geometry;
        if (geo && !geo.boundingSphere && typeof geo.computeBoundingSphere === 'function') {
          geo.computeBoundingSphere();
        }
        const base = geo?.boundingSphere || o.boundingSphere;
        if (!base) continue;
        sphere.copy(base);
        if (o.matrixWorld) sphere.applyMatrix4(o.matrixWorld);
        if (Math.hypot(sphere.center.x - cx, sphere.center.z - cz) - sphere.radius > radius) {
          o.visible = false;
          hidden.push(o);
        }
      }
    },
    end() {
      for (let i = 0; i < hidden.length; i++) hidden[i].visible = true;
      hidden.length = 0;
    },
  };
}

function createVeilMesh(veilCfg) {
  const r = veilCfg?.radius ?? 18;
  const bottom = veilCfg?.bottom ?? -2;
  const top = veilCfg?.top ?? 14;
  const height = Math.max(2, top - bottom);
  const geo = new THREE.CylinderGeometry(r, r, height, 48, 1, true);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(0xcfe2e8) },
      uOpacity: { value: 0.94 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUv;
      void main() {
        float k = 1.0 - clamp(vUv.y, 0.0, 1.0);
        float alpha = pow(k, 1.6) * uOpacity;
        gl_FragColor = vec4(uColor, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    side: THREE.BackSide,
    transparent: true,
    depthWrite: false,
    fog: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'interior:veil';
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  mesh.visible = false;
  mesh.userData.noCull = true;
  mesh.userData.midY = (bottom + top) / 2;
  return mesh;
}

function setWallSide(group, hidden, ghost) {
  if (!group) return;
  if (!hidden || !ghost) {
    group.visible = !hidden;
    if (!hidden && ghost) restoreGroupMaterials(group);
    return;
  }
  group.visible = true;
  for (let i = 0; i < group.children.length; i++) {
    const m = group.children[i];
    if (!m.isMesh) continue;
    if (!m.userData._origMat) m.userData._origMat = m.material;
    if (!m.userData._ghostMat) {
      const gm = Array.isArray(m.userData._origMat)
        ? m.userData._origMat.map((one) => cloneGhostMaterial(one))
        : cloneGhostMaterial(m.userData._origMat);
      m.userData._ghostMat = gm;
    }
    m.material = m.userData._ghostMat;
  }
}

function cloneGhostMaterial(mat) {
  const g = mat.clone();
  g.transparent = true;
  g.opacity = 0.15;
  g.depthWrite = false;
  return g;
}

function restoreGroupMaterials(group) {
  if (!group) return;
  for (let i = 0; i < group.children.length; i++) {
    const m = group.children[i];
    if (m.userData?._origMat) m.material = m.userData._origMat;
  }
}

export function createCutawayView(world3d) {
  const culler = createRadiusCuller();
  const walls = new Set();
  const excluded = new Set();
  const camOut = { pitch: world3d.pitch, dist: world3d.dist, minY: -Infinity };
  let active = false;
  let floor = null;
  let savedPitch = world3d.pitch;
  let savedDist = world3d.dist;
  let effPitch = world3d.pitch;
  let effDist = world3d.dist;
  let transitioningOut = false;
  let rebuildTimer = 0;
  let cutawayAttached = false;
  let veilMesh = null;

  function config(G) {
    return G?.homestead?.data?.cutaway || DEFAULT_CFG;
  }

  function floorHeight(G, id) {
    const list = G?.homestead?.data?.floors;
    if (Array.isArray(list)) {
      for (let i = 0; i < list.length; i++) {
        if (list[i]?.id === id) return list[i].y;
      }
    }
    return id === '2F' ? 3.27 : 0.57;
  }

  // Indoors the small yard plants and the porch cast shadows nobody can see from inside; each caster is another draw.
  const quiet = [];
  let quietOn = false;
  function setQuietShadows(on) {
    if (on === quietOn) return;
    quietOn = on;
    if (on) {
      quiet.length = 0;
      for (const child of world3d.homeGroup?.children || []) {
        if (!/^plant_(flower|bush)/.test(child.name || '')) continue;
        child.traverse((o) => { if (o.isMesh && o.castShadow) quiet.push(o); });
      }
      const porch = world3d.cabinShell?.layers?.porch;
      porch?.traverse?.((o) => { if (o.isMesh && o.castShadow) quiet.push(o); });
      for (const o of quiet) o.castShadow = false;
    } else {
      for (const o of quiet) o.castShadow = true;
      quiet.length = 0;
    }
  }

  function rebuildCandidates() {
    excluded.clear();
    if (world3d.homeGroup) excluded.add(world3d.homeGroup);
    if (world3d.owner) excluded.add(world3d.owner);
    if (world3d.catgirl) excluded.add(world3d.catgirl);
    if (world3d.qpet) excluded.add(world3d.qpet);
    if (world3d.catgirlSprite?.mesh) excluded.add(world3d.catgirlSprite.mesh);
    if (world3d.camera) excluded.add(world3d.camera);
    if (veilMesh) excluded.add(veilMesh);
    culler.collect(world3d.scene, excluded);
  }

  return {
    get active() { return active; },
    get floor() { return floor; },
    // Outer wall sides hidden because they face the camera (wallpaper on them hides too).
    get hiddenSides() { return walls; },

    syncCamera(G, dt) {
      const cfg = config(G);
      const focusId = G.mode === 'avatar' ? 'owner' : 'catgirl';
      const actor = getActor(G, focusId);
      const nextActive = !G.homestead?.packed && actor?.space === 'home' && !!world3d.cabinShell && !G.photo?.exterior?.();
      const nextFloor = nextActive ? (G.interior?._overrideFloor || actor.floor || '1F') : null;
      const wasActive = active;
      active = nextActive;
      floor = nextFloor;
      if (G.interior?.cutaway) {
        G.interior.cutaway.active = active;
        G.interior.cutaway.floor = floor;
      }

      if (!wasActive && active) {
        savedPitch = world3d.pitch;
        savedDist = world3d.dist;
        effPitch = world3d.pitch;
        effDist = world3d.dist;
        transitioningOut = false;
        rebuildTimer = 0;
      } else if (wasActive && !active) {
        world3d.pitch = savedPitch;
        world3d.dist = savedDist;
        transitioningOut = true;
      }

      const k = 1 - Math.exp(-10 * Math.max(dt || 0, 0.001));
      if (active) {
        const pitchMin = cfg.pitchMin ?? 0.75;
        const distMin = cfg.distMin ?? 8;
        const distMax = cfg.distMax ?? 14;
        world3d.pitch = Math.max(pitchMin, Math.min(1.15, world3d.pitch));
        world3d.dist = Math.max(distMin, Math.min(distMax, world3d.dist));
        effPitch += (world3d.pitch - effPitch) * k;
        effDist += (world3d.dist - effDist) * k;
        rebuildTimer -= dt;
        camOut.minY = (world3d.homeGroup?.position.y ?? 0) + floorHeight(G, floor) + 1.1;
      } else {
        if (transitioningOut) {
          effPitch += (world3d.pitch - effPitch) * k;
          effDist += (world3d.dist - effDist) * k;
          if (Math.abs(world3d.pitch - effPitch) < 1e-3 && Math.abs(world3d.dist - effDist) < 1e-3) {
            transitioningOut = false;
            effPitch = world3d.pitch;
            effDist = world3d.dist;
          }
        } else {
          effPitch = world3d.pitch;
          effDist = world3d.dist;
        }
        camOut.minY = -Infinity;
      }

      camOut.pitch = effPitch;
      camOut.dist = effDist;
      return camOut;
    },

    syncHome(G) {
      const shell = world3d.cabinShell;
      setQuietShadows(active && !!shell);
      if (!active || !shell) {
        if (world3d.cabinOutdoor) world3d.cabinOutdoor.visible = true;
        if (cutawayAttached) shell.cutaway.visible = false;
        if (veilMesh) veilMesh.visible = false;
        return;
      }
      if (!cutawayAttached) {
        world3d.homeGroup.add(shell.cutaway);
        cutawayAttached = true;
      }
      if (world3d.cabinOutdoor) world3d.cabinOutdoor.visible = false;
      shell.cutaway.visible = true;

      const cfg = config(G);
      const layers = shell.layers;
      const hx = world3d.homeGroup.position.x;
      const hz = world3d.homeGroup.position.z;
      facingWalls(world3d.camera.position.x - hx, world3d.camera.position.z - hz, cfg.wallDot ?? 0.25, walls);

      layers.roof.visible = false;
      layers.base.visible = true;
      layers.porch.visible = true;
      layers['1F'].ring.visible = false;
      layers['2F'].ring.visible = false;

      const ghost = !!cfg.ghostWalls;
      const upper = floor === '2F';
      layers.balcony.visible = upper;

      // From 2F the ground floor is one merged block under the slab; from 1F it is split into faces.
      if (layers['1F'].whole) layers['1F'].whole.visible = upper;
      const split = !upper || !layers['1F'].whole;
      layers['1F'].floor.visible = split;
      layers['1F'].inner.visible = split;
      for (let i = 0; i < WALL_SIDES.length; i++) {
        const side = WALL_SIDES[i];
        if (split) setWallSide(layers['1F'][side], !upper && walls.has(side), ghost);
        else layers['1F'][side].visible = false;
      }

      layers['2F'].floor.visible = upper;
      layers['2F'].inner.visible = upper;
      for (let i = 0; i < WALL_SIDES.length; i++) {
        const side = WALL_SIDES[i];
        if (!upper) layers['2F'][side].visible = false;
        else setWallSide(layers['2F'][side], walls.has(side), ghost);
      }

      if (!veilMesh) {
        veilMesh = createVeilMesh(cfg.veil);
        world3d.scene.add(veilMesh);
      }
      veilMesh.position.set(hx, world3d.homeGroup.position.y + (veilMesh.userData.midY ?? 6), hz);
      veilMesh.visible = true;

      if (rebuildTimer <= 0) {
        rebuildCandidates();
        rebuildTimer = cfg.rebuild ?? 0.5;
      }
    },

    beginRender(G) {
      if (!active) return;
      if (veilMesh && world3d.scene?.fog?.color) {
        veilMesh.material.uniforms.uColor.value.copy(world3d.scene.fog.color);
      }
      const cfg = config(G);
      const hx = world3d.homeGroup?.position.x ?? 0;
      const hz = world3d.homeGroup?.position.z ?? 0;
      culler.begin(hx, hz, cfg.radius ?? 20);
    },

    endRender() {
      culler.end();
    },
  };
}
