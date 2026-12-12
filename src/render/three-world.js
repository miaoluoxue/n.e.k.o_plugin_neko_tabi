// Three.js world slice: terrain, water, sky, props, avatars and wake particles.
import { presentationTime } from '../photo/photo.js';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js';
import { BroomFX } from './broom-fx.js';
import { BroomAirTrail } from './broom-air-trail.js';
import { prepareCabinShell } from './cabin-shell.js';
import { loadCabinGrain } from './cabin-materials.js';
import { createCabinLighting } from './cabin-lighting.js';
import { createCabinGarden } from './cabin-garden.js';
import { createHomeTerrain } from './home-terrain.js';
import { createCabinAccents, createCozyLantern } from './cabin-accents.js';
import { createRoomLighting } from './interior-finish.js';
import { applyOwnerPose } from './owner-pose.js';
import { createCutawayView } from './cutaway-view.js';
import { createFurnitureView } from './furniture-view.js';
import { createWallpaperView } from './wallpaper-view.js';
import { createFarmView } from './farm-view.js';
import { createGatherView } from './gather-view.js';
import { createEmoteBubble } from './emote-bubble.js';
import { attachOwnerModel } from './owner-model.js';
import { emoteFor } from '../catgirl/emote.js';
import { getActor } from '../core/actors.js';
import { daylightMood } from '../world/daylight.js';
import { MagicFX } from './magic-fx.js';
import { effectiveQuality } from '../core/auto-quality.js';

const MODEL_IDS = {
  owner: 'owner_catboy',
  catStatue: 'cat_goddess_statue',
  pawArch: 'paw_arch_gate',
  house: 'bld_house_fantasy',
  fence: 'bld_fence_picket',
  lantern: 'bld_stone_lantern_white',
  marketStand: 'bld_market_stand',
  marketStalls: 'bld_market_stalls',
  dock: 'bld_dock',
  boat: 'bld_boat_rowing',
  windmill: 'bld_windmill',
  gazebo: 'bld_gazebo',
  bellTower: 'bld_bell_tower',
  well: 'bld_well_roofed',
  signpost: 'bld_signpost',
  guardTower: 'bld_guard_tower',
  watchTower: 'bld_watch_tower_stone',
  sawmill: 'bld_sawmill',
  bench: 'prop_bench',
  barrel: 'prop_barrel_small',
  crate: 'prop_crate_big',
  broom: 'prop_broom',
  cat: 'ani_cat',
  pine: 'tree_pine_1',
  broadleaf: 'tree_broadleaf_1',
  maple: 'tree_maple_1',
  cherry: 'tree_cherry_2',
  willow: 'tree_willow_1',
  giant: 'tree_giant_ancient',
  bush: 'plant_bush_1',
  flower: 'plant_flower_2',
  grass: 'plant_grass_1',
  flowerPatch: 'plant_flower_4',
  fern: 'plant_fern_1',
  patioPlant: 'furn_plant',
  patioTable: 'furn_coffee_table',
  patioDining: 'furn_dining_table',
  patioChair: 'furn_chair',
};

const MODELS = {
  owner: 'assets/models/characters/owner_catboy.glb',
  catStatue: 'assets/models/structures/cat_goddess_statue.glb',
  pawArch: 'assets/models/structures/paw_arch_gate.glb',
  house: 'assets/models/structures/bld_house_fantasy.glb',
  fence: 'assets/models/structures/bld_fence_picket.glb',
  lantern: 'assets/models/structures/bld_stone_lantern_white.glb',
  marketStand: 'assets/models/structures/bld_market_stand.glb',
  marketStalls: 'assets/models/structures/bld_market_stalls.glb',
  dock: 'assets/models/structures/bld_dock.glb',
  boat: 'assets/models/structures/bld_boat_rowing.glb',
  windmill: 'assets/models/structures/bld_windmill.glb',
  gazebo: 'assets/models/structures/bld_gazebo.glb',
  bellTower: 'assets/models/structures/bld_bell_tower.glb',
  well: 'assets/models/structures/bld_well_roofed.glb',
  signpost: 'assets/models/structures/bld_signpost.glb',
  guardTower: 'assets/models/structures/bld_guard_tower.glb',
  watchTower: 'assets/models/structures/bld_watch_tower_stone.glb',
  sawmill: 'assets/models/structures/bld_sawmill.glb',
  bench: 'assets/models/refined/prop_bench.glb',
  barrel: 'assets/models/refined/prop_barrel_small.glb',
  crate: 'assets/models/refined/prop_crate_big.glb',
  broom: 'assets/models/props/prop_broom.glb',
  cat: 'assets/models/refined/ani_cat.glb',
  pine: 'assets/models/nature/trees/tree_pine_1.glb',
  broadleaf: 'assets/models/nature/trees/tree_broadleaf_1.glb',
  maple: 'assets/models/nature/trees/tree_maple_1.glb',
  cherry: 'assets/models/nature/trees/tree_cherry_2.glb',
  willow: 'assets/models/nature/trees/tree_willow_1.glb',
  giant: 'assets/models/nature/trees/tree_giant_ancient.glb',
  bush: 'assets/models/nature/plants/plant_bush_1.glb',
  flower: 'assets/models/nature/plants/plant_flower_2.glb',
  grass: 'assets/models/nature/plants/plant_grass_1.glb',
  flowerPatch: 'assets/majo/models/nature/plants/plant_flower_4.glb',
  fern: 'assets/majo/models/nature/plants/plant_fern_1.glb',
  patioPlant: 'assets/models/furniture/furn_plant.glb',
  patioTable: 'assets/models/furniture/furn_coffee_table.glb',
  patioDining: 'assets/models/furniture/furn_dining_table.glb',
  patioChair: 'assets/models/furniture/furn_chair.glb',
};

const SEASONS = {
  spring: { tint: 0xffffff, hemiSky: 0xcfe4ff, hemiGround: 0x516443 },
  summer: { tint: 0xfffaf0, hemiSky: 0xd8f0ff, hemiGround: 0x587a46 },
  autumn: { tint: 0xffe4c4, hemiSky: 0xffe2c4, hemiGround: 0x6b5a3a },
  winter: { tint: 0xe8f0f8, hemiSky: 0xdfeaff, hemiGround: 0x6a7480 },
};

const WEATHERS = {
  sunny: { fogNear: 120, fogFar: 1800, sun: 1, hemi: 1, exposure: 1.05, stars: 1 },
  cloudy: { fogNear: 100, fogFar: 1400, sun: 0.7, hemi: 1.05, exposure: 0.95, stars: 0.4 },
  overcast: { fogNear: 90, fogFar: 1200, sun: 0.55, hemi: 1.1, exposure: 0.9, stars: 0.15 },
  drizzle: { fogNear: 80, fogFar: 1100, sun: 0.62, hemi: 1, exposure: 0.88, stars: 0 },
  rain: { fogNear: 60, fogFar: 900, sun: 0.4, hemi: 0.9, exposure: 0.82, stars: 0 },
  storm: { fogNear: 45, fogFar: 650, sun: 0.25, hemi: 0.8, exposure: 0.68, stars: 0 },
  wind: { fogNear: 110, fogFar: 1600, sun: 0.95, hemi: 1.02, exposure: 1, stars: 0.8 },
  fog: { fogNear: 24, fogFar: 280, sun: 0.5, hemi: 1.15, exposure: 0.85, stars: 0 },
  snow: { fogNear: 50, fogFar: 800, sun: 0.55, hemi: 1, exposure: 0.9, stars: 0 },
  blizzard: { fogNear: 22, fogFar: 260, sun: 0.35, hemi: 0.8, exposure: 0.78, stars: 0 },
};

// Paw arch: 1 m model scaled to a ~5 m gate, disc sunk so it sits flush with the ground.
const ARCH_SCALE = 5.2;
const ARCH_SINK = 0.08;


let _rainTex = null;
let _dotTex = null;

function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function rainTexture() {
  if (!_rainTex) {
    _rainTex = canvasTexture(16, 64, (ctx, w, h) => {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, 'rgba(255,255,255,0)');
      g.addColorStop(0.35, 'rgba(255,255,255,0.9)');
      g.addColorStop(0.8, 'rgba(255,255,255,0.5)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(w * 0.43, 0, w * 0.14, h);
    });
  }
  return _rainTex;
}

function softDotTexture() {
  if (!_dotTex) {
    _dotTex = canvasTexture(64, 64, (ctx, w, h) => {
      const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.45, 'rgba(255,255,255,0.8)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    });
  }
  return _dotTex;
}

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();

function randFactory(seed = 90210) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function mix(a, b, k) {
  return a + (b - a) * k;
}

function makeCatgirl() {
  const g = new THREE.Group();
  const skin = new THREE.MeshStandardMaterial({ color: 0xffe3d2, roughness: 0.8 });
  const dress = new THREE.MeshStandardMaterial({ color: 0x6d5b8e, roughness: 0.75 });
  const hair = new THREE.MeshStandardMaterial({ color: 0x3b3347, roughness: 0.9 });
  const pink = new THREE.MeshStandardMaterial({ color: 0xf0a6bd, roughness: 0.8 });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.3, 0.58, 4, 10), dress);
  body.position.y = 0.82;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.27, 16, 12), skin);
  head.position.y = 1.48;
  const hairCap = new THREE.Mesh(new THREE.SphereGeometry(0.29, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.62), hair);
  hairCap.position.y = 1.52;
  const earL = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.24, 5), pink);
  earL.position.set(-0.2, 1.72, 0);
  earL.rotation.z = -0.2;
  const earR = earL.clone();
  earR.position.x = 0.2;
  earR.rotation.z = 0.2;
  const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, 0.8, 6), pink);
  tail.position.set(0, 0.78, -0.3);
  tail.rotation.x = 0.8;
  const legL = new THREE.Mesh(new THREE.CapsuleGeometry(0.1, 0.34, 3, 6), skin);
  legL.position.set(-0.15, 0.28, 0);
  const legR = legL.clone();
  legR.position.x = 0.15;
  for (const m of [body, head, hairCap, earL, earR, tail, legL, legR]) {
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
  }
  g.userData.tail = tail;
  g.userData.head = head;
  return g;
}

function makeOwner() {
  const g = new THREE.Group();
  const cloth = new THREE.MeshStandardMaterial({ color: 0x384863, roughness: 0.8 });
  const skin = new THREE.MeshStandardMaterial({ color: 0xf1d0b5, roughness: 0.85 });
  const hair = new THREE.MeshStandardMaterial({ color: 0x2d2a33, roughness: 0.9 });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.33, 0.72, 4, 10), cloth);
  body.position.y = 0.98;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.25, 16, 12), skin);
  head.position.y = 1.66;
  const hairCap = new THREE.Mesh(new THREE.SphereGeometry(0.27, 16, 12), hair);
  hairCap.position.y = 1.72;
  const cloak = new THREE.Mesh(new THREE.ConeGeometry(0.58, 1.15, 10, 1, true), cloth);
  cloak.position.y = 0.78;
  for (const m of [body, head, hairCap, cloak]) {
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
  }
  const broom = new THREE.Group();
  broom.position.set(0.28, 0.58, 0.08);
  broom.rotation.z = -0.18;
  g.add(broom);
  g.userData.broom = broom;
  return g;
}

export const world3dSystem = {
  name: 'world3d',
  ready: false,
  get prompt() { return this.G?.interact?.prompt ?? null; },
  elapsed: 0,

  async init(G) {
    this.G = G;
    G.world3d = this;
    try {
      await this.setup(G);
      this.applySettings(G);
      this.ready = true;
    } catch (err) {
      G.reportError('world3d', err);
      G.log?.(G.t('log.renderFailed'));
      const status = document.getElementById('boot-status');
      if (status) status.textContent = G.t('log.renderFailed');
    }
  },

  async setup(G) {
    this.homeTerrain = null;
    this.canvas = document.getElementById('view');
    if (!this.canvas) throw new Error('missing canvas');
    const worldMode = new URLSearchParams(location.search).get('world');
    this.refMode = worldMode !== 'flat' && worldMode !== 'light';
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: !this.refMode, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.refMode ? 1.5 : 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xa9d6ee);
    this.scene.fog = new THREE.Fog(0xcfe2e8, 120, 1800);
    this.camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, this.refMode ? 0.3 : 0.1, this.refMode ? 4000 : 6000);
    this.camera.position.set(300, 50, 340);
    this.scene.add(this.camera);
    this.magic = new MagicFX(G, this.scene);
    this.magic.setAim((game) => this.aimInfo(game));

    this.hemi = null;
    this.sun = null;
    if (!this.refMode) this.buildLights();

    if (!this.refMode) {
      this.buildTerrain(G);
      this.buildWater(G);
      this.buildStars();
      this.buildSkyDome();
    }
    this.buildAvatars();
    this.broomFx = new BroomFX(this.scene);
    this.airTrail = new BroomAirTrail();
    this.broomHolder = new THREE.Object3D();
    this.broomHolder.visible = false;
    this.scene.add(this.broomHolder);
    this.bursts = [];
    this.homeLamps = [];
    this.homeGlows = [];
    this.fireflies = null;
    this.fireflySeeds = null;
    this.lakeLamp = null;
    this.lakeGlow = null;
    this.lakeDetail = null;
    this.scenicDetail = null;
    this.scenicLamps = [];
    this.scenicGlows = [];
    this.shakeT = 0;
    this.shakeAmp = 0;
    this.shakeDur = 0.3;
    this.buildRain();
    this.buildSnow();
    this.buildWindMotes();
    this.weatherView = null;
    this.weatherPrev = null;
    this.weatherMix = 1;
    this.bindInput();
    this.yaw = 0.7;
    this.pitch = 0.38;
    this.dist = 15;
    this.camTarget = new THREE.Vector3(300, 36, 300);
    this.lastPlayer = { x: G.player?.pos.x || 300, y: G.player?.pos.y || 0, z: G.player?.pos.z || 314 };
    this.lastCat = { x: G.companion?.pos.x || 300, z: G.companion?.pos.z || 298 };
    this.homeGroup = new THREE.Group();
    this.scene.add(this.homeGroup);
    this.townGroup = new THREE.Group();
    this.scene.add(this.townGroup);
    this.nodeGroup = new THREE.Group();
    this.scene.add(this.nodeGroup);

    await this.loadModels(G);
    await this.loadCabinHome(G);
    await this.loadCatgirlSprite(G);
    this.homeTerrain = createHomeTerrain(G, this.gardenLayout);
    this.homeTerrain?.sync(G.homestead?.site || G.world.data.home, !G.homestead?.packed);
    this.homeTerrain?.attachMesh(this.terrain);
    this.placeHome(G);
    this.placeMarket(G);
    if (!this.refMode) {
      this.placeTown(G);
      this.placeLandmarks(G);
    }
    if (!this.refMode) this.placeVegetation(G);
    this.placeNodes(G);
    this.buildScenicDetails(G);
    if (this.refMode) {
      try {
        await this.setupReferenceWorld(G);
        this.placeLandmarks(G);
      } catch (err) {
        G.reportError('world3d:reference', err);
        G.log?.(G.t('log.worldFallback'));
        this.refMode = false;
        this.ref = null;
        this.buildLights();
        this.buildTerrain(G);
        this.buildWater(G);
        this.buildStars();
        this.buildSkyDome();
        this.placeVegetation(G);
        this.placeLandmarks(G);
        this.updateSky(G);
      }
    } else {
      this.updateSky(G);
    }
    G.log?.(G.t(this.refMode ? 'log.mapReference' : 'log.mapFlat'));
  },

  buildLights() {
    this.hemi = new THREE.HemisphereLight(0xcfe4ff, 0x516443, 1.15);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xfff3d6, 2.1);
    this.sun.position.set(380, 460, 360);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.camera.near = 1;
    this.sun.shadow.camera.far = 700;
    this.sun.shadow.camera.left = -120;
    this.sun.shadow.camera.right = 120;
    this.sun.shadow.camera.top = 120;
    this.sun.shadow.camera.bottom = -120;
    this.sun.shadow.bias = -0.0004;
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);
  },

  applySettings(G) {
    if (!this.renderer || !this.camera) return;
    const s = G.state?.settings || {};
    const quality = effectiveQuality(G);
    const preset = quality === 'low'
      ? { pixelRatio: 1, shadowSize: 1024, bloom: false, viewDist: 1100 }
      : quality === 'med'
        ? { pixelRatio: 1.25, shadowSize: 2048, bloom: true, viewDist: 1600 }
        : { pixelRatio: 1.5, shadowSize: 2048, bloom: true, viewDist: 2400 };
    this.broomFx?.setQuality(quality);
    this.cabinLighting?.setQuality?.(quality);
    this.roomLighting?.setQuality?.(quality);
    this.cabinGarden?.setQuality?.(quality);
    this.cabinAccents?.setQuality?.(quality);
    this.userExposure = Math.min(1.2, Math.max(0.8, Number(s.exposure) || 1));
    const explicit = s.pixelRatio && s.pixelRatio !== 'auto' ? Number(s.pixelRatio) : 0;
    const manualRatio = explicit > 0
      ? Math.min(2, Math.max(0.5, explicit))
      : Math.min(Math.max(window.devicePixelRatio || 1, 1), preset.pixelRatio);
    const ratio = s.autoQuality === true ? Math.min(manualRatio, preset.pixelRatio) : manualRatio;
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    const shadows = s.shadows !== false;
    this.renderer.shadowMap.enabled = shadows;
    if (this.sun) {
      this.sun.castShadow = shadows;
      this.sun.shadow.mapSize.set(preset.shadowSize, preset.shadowSize);
      if (this.sun.shadow.map) {
        this.sun.shadow.map.dispose();
        this.sun.shadow.map = null;
      }
    }
    this.camera.fov = Math.min(90, Math.max(30, Number(s.fov) || 55));
    this.camera.updateProjectionMatrix();
    if (this.ref?.G?.quality) {
      Object.assign(this.ref.G.quality, {
        name: quality,
        pixelRatio: ratio,
        shadowSize: preset.shadowSize,
        bloom: s.bloom !== false && preset.bloom,
        viewDist: preset.viewDist,
      });
    }
    if (this.ref?.G?.settings) {
      const ref = this.ref.G;
      const post = {
        postAO: s.postAO !== false,
        postShafts: s.postShafts !== false,
        postBloom: s.bloom !== false && preset.bloom,
      };
      Object.assign(ref.settings, { look: s.look === 'vivid' ? 'vivid' : 'soft', ...post });
      ref.events?.emit?.('settings:changed', post);
    }
    if (this.ref) {
      this.ref.G?.post?.set?.('bloom', s.bloom !== false && preset.bloom);
      this.ref.resize(window.innerWidth, window.innerHeight);
    }
  },

  async setupReferenceWorld(G) {
    const { initReferenceWorld } = await import('./reference-world.js');
    this.ref = await initReferenceWorld({
      renderer: this.renderer,
      scene: this.scene,
      camera: this.camera,
      focus: this.camTarget,
      reserved: this.referenceReserved(G),
    });
    const refG = this.ref.G;
    this.cabinLighting?.connectReference?.(refG.sky?.hookMaterial);
    this.cabinShell?.interiorFinish?.connectReference?.(refG.sky?.hookMaterial);
    this.cabinGarden?.connectReference?.(refG.sky?.hookMaterial);
    this.cabinAccents?.connectReference?.(refG.sky?.hookMaterial);
    this.homeTerrain?.connectReference(refG.world, refG.terrain?.mesh);
    refG.audio = {
      sfx: (name, opts = {}) => {
        const id = { hit_wood: 'hit_wood', wood_break: 'wood_break', rock_fall: 'wood_break' }[name];
        if (id) G.audio?.play?.(id, { volume: opts.vol ?? 0.6, rate: opts.pitch ?? 1 });
      },
    };
    refG.fx = {
      burst: (name, pos, opts) => this.spawnBurst(name, pos, opts),
      shake: (amount, dur) => this.addShake(Math.min(0.28, amount), dur || 0.3),
    };
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.ref.update(0.016, {
      focus: this.camTarget,
      secondsOfDay: presentationTime(G)?.secondsOfDay,
      weather: presentationTime(G)?.weather,
      weatherAmount: presentationTime(G)?.weatherAmount?.(),
      season: presentationTime(G)?.season,
    });
    const wreck = G.state?.world3d?.wreck;
    if (Array.isArray(wreck) && wreck.length) {
      try { refG.flora?.wreck?.apply(wreck, 4); } catch (err) { G.reportError('world3d:wreck', err); }
    }
    this.ref.render();
    console.info('[world3d] reference world layer ready');
  },

  // Slope shading from the live height field, drawn under the map so peaks gain relief.
  mapRelief(b) {
    const heightAt = this.refMode
      ? this.ref?.G?.world?.heightAt
      : this.G?.world?.heightAt?.bind(this.G.world);
    if (typeof heightAt !== 'function') return null;
    const res = this.refMode ? 256 : 384;
    const canvas = document.createElement('canvas');
    canvas.width = res;
    canvas.height = res;
    const ctx = canvas.getContext('2d');
    const img = ctx.createImageData(res, res);
    const px = img.data;
    const dx = (b.x1 - b.x0) / res;
    const dz = (b.z1 - b.z0) / res;
    // Sun high in the north-west, matching the baked terrain light.
    const lx = -0.55, ly = 0.66, lz = -0.51;
    for (let j = 0; j < res; j++) {
      const z = b.z0 + (j + 0.5) * dz;
      for (let i = 0; i < res; i++) {
        const x = b.x0 + (i + 0.5) * dx;
        const gx = (heightAt(x + dx, z) - heightAt(x - dx, z)) / (2 * dx);
        const gz = (heightAt(x, z + dz) - heightAt(x, z - dz)) / (2 * dz);
        const shade = (-gx * lx + ly - gz * lz) / Math.hypot(gx, 1, gz);
        const v = Math.max(24, Math.min(232, Math.round(128 + (shade - 0.66) * 150)));
        const k = (j * res + i) * 4;
        px[k] = px[k + 1] = px[k + 2] = v;
        px[k + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    return canvas;
  },

  captureWorldMap(size = 1536) {
    if (this.mapBase) return this.mapBase;
    if (!this.renderer || !this.scene) return null;
    const b = this.G?.world?.data?.bounds || { x0: -2450, z0: -2450, x1: 2450, z1: 2450 };
    const cx = (b.x0 + b.x1) / 2;
    const cz = (b.z0 + b.z1) / 2;
    const half = Math.max(b.x1 - b.x0, b.z1 - b.z0) * 0.5;
    const cam = new THREE.OrthographicCamera(-half, half, half, -half, 1, 8000);
    cam.position.set(cx, 3600, cz);
    cam.up.set(0, 0, -1);
    cam.lookAt(cx, 0, cz);
    cam.updateMatrixWorld();
    const rt = new THREE.WebGLRenderTarget(size, size, { depthBuffer: true, stencilBuffer: false });
    const renderer = this.renderer;
    const prevTarget = renderer.getRenderTarget();
    const prevShadow = renderer.shadowMap.enabled;
    const prevFog = this.scene.fog;
    const prevBackground = this.scene.background;
    const hidden = [];
    const hide = (obj) => { if (obj?.visible) { obj.visible = false; hidden.push(obj); } };
    hide(this.skyDome);
    hide(this.stars);
    hide(this.rain);
    hide(this.snow);
    hide(this.motes);
    hide(this.fireflies);
    hide(this.qpet);
    hide(this.owner);
    hide(this.catgirl);
    hide(this.catgirlSprite?.mesh);
    hide(this.magic?.group);
    hide(this.ref?.G?.sky?.mesh);
    this.scene.fog = null;
    this.scene.background = new THREE.Color(0x9fc3cf);
    renderer.shadowMap.enabled = false;
    let canvas = null;
    try {
      renderer.setRenderTarget(rt);
      renderer.clear();
      renderer.render(this.scene, cam);
      const buf = new Uint8Array(size * size * 4);
      renderer.readRenderTargetPixels(rt, 0, 0, size, size, buf);
      canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      const img = ctx.createImageData(size, size);
      const row = size * 4;
      for (let y = 0; y < size; y++) {
        img.data.set(buf.subarray((size - 1 - y) * row, (size - y) * row), y * row);
      }
      let sum = 0;
      let samples = 0;
      for (let i = 0; i < img.data.length; i += 64) {
        sum += img.data[i] * 0.2126 + img.data[i + 1] * 0.7152 + img.data[i + 2] * 0.0722;
        samples++;
      }
      const mean = sum / Math.max(1, samples);
      const boost = Math.min(3.2, Math.max(1, 118 / Math.max(8, mean)));
      ctx.putImageData(img, 0, 0);
      const lit = document.createElement('canvas');
      lit.width = size;
      lit.height = size;
      const lctx = lit.getContext('2d');
      lctx.filter = `brightness(${boost.toFixed(2)}) saturate(1.12)`;
      lctx.drawImage(canvas, 0, 0);
      // A top-down render flattens tall ground; relief shading makes peaks read as mountains.
      try {
        const relief = this.mapRelief(b);
        if (relief) {
          lctx.save();
          lctx.globalCompositeOperation = 'soft-light';
          lctx.globalAlpha = 0.8;
          lctx.imageSmoothingEnabled = true;
          lctx.drawImage(relief, 0, 0, size, size);
          lctx.restore();
        }
      } catch (err) {
        this.G?.reportError?.('world3d:mapRelief', err);
      }
      // Snow caps bake in as pure white at this altitude; pull them toward stone so they read as high ground.
      const graded = lctx.getImageData(0, 0, size, size);
      const px = graded.data;
      for (let i = 0; i < px.length; i += 4) {
        const luma = px[i] * 0.2126 + px[i + 1] * 0.7152 + px[i + 2] * 0.0722;
        if (luma > 168) {
          const t = Math.min(1, (luma - 168) / 50) * 0.95;
          px[i] = Math.round(px[i] + (156 - px[i]) * t);
          px[i + 1] = Math.round(px[i + 1] + (158 - px[i + 1]) * t);
          px[i + 2] = Math.round(px[i + 2] + (154 - px[i + 2]) * t);
        }
      }
      lctx.putImageData(graded, 0, 0);
      canvas = lit;
    } catch (err) {
      this.G?.reportError?.('world3d:map', err);
      canvas = null;
    } finally {
      renderer.setRenderTarget(prevTarget);
      renderer.shadowMap.enabled = prevShadow;
      this.scene.fog = prevFog;
      this.scene.background = prevBackground;
      for (const obj of hidden) obj.visible = true;
      rt.dispose();
    }
    if (!canvas) return null;
    this.mapBase = { canvas, bounds: b, size };
    return this.mapBase;
  },

  referenceReserved(G) {
    const sites = [];
    const home = G.homestead?.site || G.world?.data?.home;
    if (home) sites.push({ x: home.x, z: home.z, r: 26 });
    const town = (G.world?.data?.regions || []).find((r) => r.kind === 'town');
    if (town) sites.push({ x: town.x, z: town.z, r: 82 });
    for (const shop of G.city?.shops || []) sites.push({ x: shop.x, z: shop.z, r: 16 });
    for (const id of ['yard', 'meadow', 'lake', 'shop']) {
      const spot = G.world?.locationOf?.(id);
      if (spot) sites.push({ x: spot.x, z: spot.z, r: 14 });
    }
    for (const node of G.teleport?.nodes || []) sites.push({ x: node.x, z: node.z, r: 9 });
    for (const item of G.world?.landmarks || []) sites.push({ x: item.x, z: item.z, r: 12 });
    return sites;
  },

  buildTerrain(G) {
    const d = G.world?.data;
    const heights = G.world?.heights;
    if (!d || !heights) throw new Error('terrain data missing');
    const w = d.width;
    const h = d.height;
    const pos = new Float32Array(w * h * 3);
    const col = new Float32Array(w * h * 3);
    const c = new THREE.Color();
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < w; i++) {
        const x = d.bounds.x0 + i * d.step;
        const z = d.bounds.z0 + j * d.step;
        const y = heights[j * w + i];
        const o = (j * w + i) * 3;
        pos[o] = x; pos[o + 1] = y; pos[o + 2] = z;
        const hx = (heights[j * w + Math.min(w - 1, i + 1)] - heights[j * w + Math.max(0, i - 1)]) / (2 * d.step);
        const hz = (heights[Math.min(h - 1, j + 1) * w + i] - heights[Math.max(0, j - 1) * w + i]) / (2 * d.step);
        const slope = Math.hypot(hx, hz);
        const region = G.world.regionAt(x, z);
        if (y < 0.8) c.setHex(0xcdbb8b);
        else if (y > 76) c.setHex(0xdde7ef);
        else if (slope > 0.95) c.setHex(0x77746d);
        else if (region.kind === 'forest') c.setHex(0x4e7c50);
        else if (region.kind === 'meadow') c.setHex(0x83b966);
        else if (region.kind === 'town') c.setHex(0x8f9366);
        else if (region.kind === 'rock') c.setHex(0x8a8b85);
        else c.setHex(0x6f9f62);
        c.offsetHSL(0, 0, (Math.sin(x * 0.13) + Math.cos(z * 0.11)) * 0.025);
        col[o] = c.r; col[o + 1] = c.g; col[o + 2] = c.b;
      }
    }
    const idx = new Uint32Array((w - 1) * (h - 1) * 6);
    let k = 0;
    for (let j = 0; j < h - 1; j++) {
      for (let i = 0; i < w - 1; i++) {
        const a = j * w + i;
        const b = a + 1;
        const c2 = a + w;
        const d2 = c2 + 1;
        idx[k++] = a; idx[k++] = c2; idx[k++] = b;
        idx[k++] = b; idx[k++] = c2; idx[k++] = d2;
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.computeVertexNormals();
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    this.terrain = new THREE.Mesh(geo, mat);
    this.terrain.receiveShadow = true;
    this.homeTerrain?.attachMesh(this.terrain);
    this.scene.add(this.terrain);
  },

  buildWater(G) {
    const d = G.world.data;
    const geo = new THREE.PlaneGeometry(d.bounds.x1 - d.bounds.x0, d.bounds.z1 - d.bounds.z0);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshPhongMaterial({
      color: 0x5ea9c7, transparent: true, opacity: 0.78, shininess: 90,
      specular: 0xd7f4ff, depthWrite: false,
    });
    this.water = new THREE.Mesh(geo, mat);
    this.water.position.set((d.bounds.x0 + d.bounds.x1) / 2, 0.08, (d.bounds.z0 + d.bounds.z1) / 2);
    this.water.receiveShadow = true;
    this.scene.add(this.water);
  },

  buildStars() {
    const n = 500;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const e = 0.2 + Math.random() * 1.2;
      const r = 900;
      pos[i * 3] = Math.cos(a) * Math.cos(e) * r;
      pos[i * 3 + 1] = Math.sin(e) * r;
      pos[i * 3 + 2] = Math.sin(a) * Math.cos(e) * r;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.stars = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xffffff, size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0.9, depthWrite: false, fog: false }));
    this.stars.visible = false;
    this.scene.add(this.stars);
  },

  buildSkyDome() {
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        top: { value: new THREE.Color(0x9fd0ec) },
        bottom: { value: new THREE.Color(0xe8f2f4) },
      },
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `
        uniform vec3 top;
        uniform vec3 bottom;
        varying vec3 vDir;
        void main() {
          float k = pow(clamp(vDir.y + 0.08, 0.0, 1.0), 0.55);
          gl_FragColor = vec4(mix(bottom, top, k), 1.0);
          #include <colorspace_fragment>
        }`,
      side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false,
    });
    this.skyDome = new THREE.Mesh(new THREE.SphereGeometry(2600, 32, 18), mat);
    this.skyDome.frustumCulled = false;
    this.skyDome.renderOrder = -20;
    this.scene.add(this.skyDome);
  },

  buildAvatars() {
    this.owner = makeOwner();
    this.catgirl = makeCatgirl();
    this.scene.add(this.owner, this.catgirl);
    this.qpet = null;
    this.qpetMixer = null;
  },

  buildRain() {
    const n = 900;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 32;
      pos[i * 3 + 1] = (Math.random() - 0.5) * 34;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 32;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.rain = new THREE.Points(geo, new THREE.PointsMaterial({
      color: 0xcfe6ff, size: 0.5, map: rainTexture(), alphaTest: 0.02,
      transparent: true, opacity: 0.7,
      depthWrite: false, depthTest: false, sizeAttenuation: true,
    }));
    this.rain.renderOrder = 20;
    this.rain.visible = false;
    this.scene.add(this.rain);
  },

  buildSnow() {
    const n = 900;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 34;
      pos[i * 3 + 1] = (Math.random() - 0.5) * 34;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 34;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.snow = new THREE.Points(geo, new THREE.PointsMaterial({
      color: 0xffffff, size: 0.4, map: softDotTexture(), alphaTest: 0.02,
      transparent: true, opacity: 0.95,
      depthWrite: false, depthTest: false, sizeAttenuation: true,
    }));
    this.snow.renderOrder = 20;
    this.snow.visible = false;
    this.scene.add(this.snow);
  },

  buildWindMotes() {
    const n = 260;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 36;
      pos[i * 3 + 1] = (Math.random() - 0.5) * 24;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 36;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.motes = new THREE.Points(geo, new THREE.PointsMaterial({
      color: 0xffe1b0, size: 0.22, map: softDotTexture(), alphaTest: 0.02,
      transparent: true, opacity: 0.7,
      depthWrite: false, depthTest: false,
    }));
    this.motes.renderOrder = 19;
    this.motes.visible = false;
    this.scene.add(this.motes);
  },

  async loadModels(G) {
    this.loader = new GLTFLoader();
    this.manifest = {};
    try {
      const res = await fetch('assets/manifest.json');
      if (res.ok) this.manifest = await res.json();
    } catch { /* optional */ }
    this.models = {};
    const entries = Object.entries(MODELS);
    const results = await Promise.allSettled(entries.map(async ([key, url]) => {
      const gltf = await this.loader.loadAsync(url);
      return { key, gltf };
    }));
    for (const r of results) {
      if (r.status !== 'fulfilled') continue;
      const { key, gltf } = r.value;
      const meta = this.manifest[MODEL_IDS[key]] || {};
      gltf.scene.traverse((o) => {
        if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = true; }
      });
      this.models[key] = { scene: gltf.scene, animations: gltf.animations, scale: meta.scale || 1 };
    }
    if (this.models.cat) {
      this.qpet = cloneSkeleton(this.models.cat.scene);
      this.qpet.scale.setScalar(2.1);
      this.qpet.visible = false;
      this.qpet.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      this.scene.add(this.qpet);
      this.qpetMixer = new THREE.AnimationMixer(this.qpet);
      const idle = this.models.cat.animations.find((a) => /Idle/i.test(a.name));
      if (idle) this.qpetMixer.clipAction(idle).play();
    }
    if (this.models.owner) this.ownerRig = attachOwnerModel(this.owner, this.models.owner.scene);
    if (this.models.broom) {
      const broom = this.models.broom.scene.clone(true);
      broom.scale.setScalar(this.models.broom.scale || 1);
      broom.rotation.x = Math.PI / 2;
      this.owner.userData.broom.add(broom);
    }
  },

  async loadCatgirlSprite(G) {
    try {
      const { createCatgirlSprite } = await import('./catgirl-sprite.js');
      this.catgirlSprite = await createCatgirlSprite({
        scene: this.scene,
        maxAnisotropy: this.renderer.capabilities.getMaxAnisotropy(),
      });
    } catch (err) {
      G.reportError('world3d:catgirl-sprite', err);
    }
  },

  addClone(parent, key, x, y, z, scale = 1, rot = 0, opts = {}) {
    const src = this.models[key];
    if (!src) return null;
    const obj = src.scene.clone(true);
    obj.scale.setScalar(scale);
    obj.position.set(x, y, z);
    obj.rotation.y = rot;
    parent.add(obj);
    if (opts.collide !== false) {
      parent.updateMatrixWorld(true);
      const world = new THREE.Vector3(x, y, z);
      parent.localToWorld(world);
      const yaw = (parent.rotation?.y || 0) + rot;
      this.G?.collision?.addModel(MODEL_IDS[key], world.x, world.y, world.z, scale, yaw);
    }
    return obj;
  },

  syncHomeColliders(G, site, y) {
    if (!G.collision) return;
    const packed = !!G.homestead?.packed;
    const flat = !!this.homeTerrain?.active;
    const key = `${site.x.toFixed(2)},${site.z.toFixed(2)},${y.toFixed(2)},${packed ? 1 : 0},${flat ? 1 : 0}`;
    if (key === this.homeColliderKey) return;
    this.homeColliderKey = key;
    for (const [id, items] of [['home:cabin', this.homeCabinItems], ['home:props', this.homePropItems]]) {
      const group = G.collision.group(id);
      if (packed) group.clear();
      else {
        group.setTransform(site.x, y, site.z, 0);
        group.setItems(id === 'home:cabin' && !flat && this.homeFoundationItem ? [...(items || []), this.homeFoundationItem] : items || []);
      }
    }
  },

  async loadCabinHome(G) {
    this.cabinShell = null;
    this.gardenLayout = null;
    try {
      const response = await fetch('data/home/garden.json');
      if (response.ok) this.gardenLayout = await response.json();
    } catch (err) { G.reportError?.('world3d:garden-data', err); }
    try {
      const gltf = await this.loader.loadAsync('assets/models/structures/cabin_shell.glb');
      let grain = null;
      try { grain = await loadCabinGrain(); } catch (err) { G.reportError?.('world3d:cabin-grain', err); }
      this.cabinShell = prepareCabinShell(gltf.scene, grain, G.homestead?.data);
    } catch (err) {
      G.reportError?.('world3d:cabin', err);
    }
    const lantern = createCozyLantern();
    this.models.gardenLantern = { scene: lantern.scene, scale: 1 };
    this.gardenLanternShade = lantern.shade;
  },

  homeGround(G, site, hw, hd) {
    let hi = -Infinity;
    let lo = Infinity;
    for (const [dx, dz] of [[0, 0], [-hw, -hd], [hw, -hd], [-hw, hd], [hw, hd], [0, hd], [0, -hd], [hw, 0], [-hw, 0]]) {
      const h = G.world.heightAt(site.x + dx, site.z + dz);
      hi = Math.max(hi, h);
      lo = Math.min(lo, h);
    }
    return { hi, lo };
  },

  addHomeFoundation(gap, hw, hd) {
    this.homeFoundation = null;
    if (gap < 0.12) return;
    const h = gap + 0.4;
    const mat = new THREE.MeshStandardMaterial({ color: 0x9a8f7d, roughness: 0.95, metalness: 0 });
    const base = new THREE.Mesh(new THREE.BoxGeometry(hw * 2 + 0.5, h, hd * 2 + 0.5), mat);
    base.position.y = -h / 2 + 0.08;
    base.castShadow = true;
    base.receiveShadow = true;
    this.homeGroup.add(base);
    this.homeFoundation = base;
  },

  clearGroundAt(G, x, z, r, key) {
    const flora = this.ref?.G?.flora;
    if (!flora) return;
    this.clearedSites ||= new Map();
    if (key && this.clearedSites.has(key)) return;
    flora.grass?.clear?.(x, z, r, 1e9);
    flora.removeInRadius?.(x, z, r, { regrow: 1e9 });
    if (key) this.clearedSites.set(key, { x, z, r });
  },

  clearMarketGround(G) {
    if (!this.ref || this.marketCleared) return;
    this.marketCleared = true;
    for (const shop of G.city?.shops || []) this.clearGroundAt(G, shop.x, shop.z, 5, `shop:${shop.id}`);
  },

  clearHomeGround(G) {
    const s = G.homestead?.site;
    if (!s || !this.ref) return;
    if (G.homestead.packed) {
      const prev = this.homeClear;
      if (prev) {
        this.ref.G?.flora?.grass?.restore?.(prev.x, prev.z, prev.r, 1.5);
        this.ref.G?.flora?.regrowIn?.(prev.x, prev.z, prev.r, 1.5);
        this.homeClear = null;
        this.homeClearKey = null;
      }
      return;
    }
    const key = `${s.x.toFixed(1)},${s.z.toFixed(1)}`;
    if (key === this.homeClearKey) return;
    const flora = this.ref.G?.flora;
    const prev = this.homeClear;
    if (prev) {
      flora?.grass?.restore?.(prev.x, prev.z, prev.r, 1.5);
      flora?.regrowIn?.(prev.x, prev.z, prev.r, 1.5);
    }
    const cabin = this.cabinShell?.size;
    const r = Math.max((cabin ? Math.max(cabin.x, cabin.z) / 2 : 5.5) + 5.3, this.cabinGarden?.radius || 0);
    this.clearGroundAt(G, s.x, s.z, r, null);
    this.homeClear = { x: s.x, z: s.z, r };
    this.homeClearKey = key;
  },

  homeProp(key, x, y, z, scale, rot, collide = true) {
    const obj = this.addClone(this.homeGroup, key, x, y, z, scale, rot, { collide: false });
    const items = collide && key === 'gardenLantern'
      ? [{ shape: 'cylinder', x, z, r: 0.27 * scale, y0: y, y1: y + 3.13 * scale }]
      : collide ? this.G?.collision?.itemsFor?.(MODEL_IDS[key], x, y, z, scale, rot) || [] : [];
    this.homePropItems.push(...items);
    if (obj && key !== 'house') obj.userData.homeTerrain = { key, x, z, items };
    return obj;
  },

  placeHome(G) {
    const h = G.world.data.home;
    const site = G.homestead?.site || h;
    const y = G.world.heightAt(site.x, site.z);
    const size = this.cabinShell?.size || { x: 7.2, z: 5.6 };
    const hw = Math.min(7.5, size.x / 2);
    const hd = Math.min(7.0, size.z / 2);
    const ground = this.homeGround(G, site, hw, hd);
    this.homeBaseOffset = ground.hi - y;
    this.homeGroup.position.set(site.x, ground.hi, site.z);
    this.addHomeFoundation(ground.hi - ground.lo, hw, hd);
    this.homeCabinItems = [];
    this.homePropItems = [];
    if (this.cabinShell) {
      const cabin = this.cabinShell.model.clone(true);
      cabin.rotation.y = 0;
      this.homeGroup.add(cabin);
      this.cabinOutdoor = cabin;
      this.homeCabinItems = [...(this.cabinShell.colliders || [])];
    } else {
      const houseScale = (this.models.house?.scale || 1.9) * 1.05;
      this.cabinOutdoor = this.homeProp('house', 0, 0, 0, houseScale, Math.PI);
    }
    const gap = ground.hi - ground.lo;
    this.homeFoundationItem = null;
    if (gap > 0.12) {
      this.homeFoundationItem = {
        shape: 'box', x: 0, z: 0,
        hw: hw + 0.3, hd: hd + 0.3,
        y0: -(gap + 0.4), y1: 0.08,
      };
    }
    const front = hd + 0.8;
    const lanterns = this.gardenLayout?.lanterns || [{ x: -(hw - 1.2), z: front, scale: 0.75 }];
    this.homeProp('bench', hw - 1.2, G.world.heightAt(site.x + hw - 1.2, site.z + front) - ground.hi, front, 0.6, 0.5);
    for (let i = 0; i < lanterns.length; i++) {
      const lamp = lanterns[i];
      const obj = this.homeProp('gardenLantern', lamp.x, G.world.heightAt(site.x + lamp.x, site.z + lamp.z) - ground.hi, lamp.z, lamp.scale, 0);
      if (obj?.userData.homeTerrain) {
        obj.userData.homeTerrain.lampIndex = i;
        obj.userData.homeTerrain.lampHeight = lamp.scale * 2.34;
      }
    }
    this.homeProp('barrel', hw + 1.8, G.world.heightAt(site.x + hw + 1.8, site.z - 2) - ground.hi, -2, 0.7, 0.3);
    this.homeProp('crate', hw + 1.2, G.world.heightAt(site.x + hw + 1.2, site.z - 4) - ground.hi, -4, 1, 0.8);
    this.homeProp('barrel', hw + 2.3, G.world.heightAt(site.x + hw + 2.3, site.z - 4) - ground.hi, -4, 0.6, 1.2);
    this.cabinAccents = createCabinAccents(this, G, this.gardenLayout?.accents);
    this.cabinGarden = createCabinGarden(this, G, this.gardenLayout);
    this.cabinGarden?.sync(site, ground.hi);
    this.buildHomeDetail(G, site, ground, hw, hd, front);
    this.cabinLighting = createCabinLighting(this);

    this.syncHomeColliders(G, site, ground.hi);
    G.interior?.setBase?.(ground.hi);
    this.cutaway = createCutawayView(this);
    if (!this.furnitureView) this.furnitureView = createFurnitureView(this);
    this.roomLighting = createRoomLighting(this);
    if (!this.wallpaperView) this.wallpaperView = createWallpaperView(this);
    if (!this.farmView) this.farmView = createFarmView(this);
    this.homeGroup.visible = !G.homestead?.packed;
  },

  addWarmLamp(parent, x, y, z, lamps, glows) {
    const light = new THREE.PointLight(0xffc98a, 0, 13, 2);
    light.position.set(x, y, z);
    light.castShadow = false;
    parent.add(light);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: softDotTexture(), color: 0xffd59a, transparent: true, opacity: 0,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    glow.position.copy(light.position);
    glow.scale.set(2.1, 2.1, 1);
    parent.add(glow);
    lamps.push(light);
    glows.push(glow);
    return light;
  },

  buildHomeDetail(G, site, ground, hw, hd, front) {
    this.homeLamps = [];
    this.homeGlows = [];

    const lanterns = this.gardenLayout?.lanterns || [{ x: -(hw - 1.2), z: front, scale: 0.75 }];
    for (const lamp of lanterns.slice(0, 2)) {
      const y = G.world.heightAt(site.x + lamp.x, site.z + lamp.z) - ground.hi + lamp.scale * 2.34;
      const light = this.addWarmLamp(this.homeGroup, lamp.x, y, lamp.z, this.homeLamps, this.homeGlows);
      light.distance = 8;
    }
    if (!this.cabinShell) this.addWarmLamp(this.homeGroup, 0, 2.5, front - 1.2, this.homeLamps, this.homeGlows);
    for (const glow of this.homeGlows) glow.scale.set(0.8, 0.8, 1);

    const count = 56;
    const pos = new Float32Array(count * 3);
    this.fireflySeeds = [];
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 3 + Math.random() * 13;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      const y = G.world.heightAt(site.x + x, site.z + z) - ground.hi + 0.6 + Math.random() * 2.4;
      pos[i * 3] = x;
      pos[i * 3 + 1] = y;
      pos[i * 3 + 2] = z;
      this.fireflySeeds.push({ x, y, z, a: Math.random() * Math.PI * 2, speed: 0.2 + Math.random() * 0.5 });
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.fireflies = new THREE.Points(geo, new THREE.PointsMaterial({
      map: softDotTexture(), color: 0xffe3a0, size: 0.18, transparent: true, opacity: 0,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    this.fireflies.frustumCulled = false;
    this.homeGroup.add(this.fireflies);
  },

  buildScenicDetails(G) {
    const node = (G.teleport?.nodes || []).find((n) => n.id === 'lake_dock') || { x: 290, z: 405 };
    const group = new THREE.Group();
    this.scene.add(group);
    this.lakeDetail = group;

    const reeds = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.026, 0.045, 1.7, 4),
      new THREE.MeshLambertMaterial({ color: 0x7f9452 }),
      34,
    );
    const dummy = new THREE.Object3D();
    let placed = 0;
    for (let i = 0; i < 70 && placed < 34; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 7 + Math.random() * 9;
      const x = node.x + Math.cos(a) * r;
      const z = node.z + Math.sin(a) * r;
      if (G.world.isWater?.(x, z)) continue;
      const h = G.world.heightAt(x, z);
      if (!Number.isFinite(h) || h < 0.15) continue;
      const s = 0.75 + Math.random() * 0.6;
      dummy.position.set(x, h + 0.85 * s, z);
      dummy.rotation.set((Math.random() - 0.5) * 0.16, Math.random() * Math.PI, (Math.random() - 0.5) * 0.16);
      dummy.scale.set(1, s, 1);
      dummy.updateMatrix();
      reeds.setMatrixAt(placed++, dummy.matrix);
    }
    reeds.count = placed;
    reeds.instanceMatrix.needsUpdate = true;
    reeds.castShadow = false;
    group.add(reeds);

    this.lakeLamps = [];
    this.lakeGlows = [];
    const lampY = G.world.heightAt(node.x, node.z) + 3.1;
    this.addWarmLamp(group, node.x, lampY, node.z, this.lakeLamps, this.lakeGlows);

    this.scenicDetail = new THREE.Group();
    this.scene.add(this.scenicDetail);
    const meadow = { x: 170, z: 285 };
    const benchY = G.world.heightAt(meadow.x, meadow.z);
    this.addClone(this.scenicDetail, 'bench', meadow.x, benchY, meadow.z, 0.7, -0.7);
    this.addClone(this.scenicDetail, 'bench', meadow.x - 3.2, G.world.heightAt(meadow.x - 3.2, meadow.z + 1.4), meadow.z + 1.4, 0.7, -0.5);
    const mFlower = (this.models.flower?.scale || 1) * 0.9;
    for (let i = 0; i < 7; i++) {
      const x = meadow.x - 5 + (i % 4) * 2.6 + (i > 3 ? 1.1 : 0);
      const z = meadow.z + 2.2 + Math.floor(i / 4) * 1.4;
      this.addClone(this.scenicDetail, 'flower', x, G.world.heightAt(x, z), z, mFlower, i * 0.9, { collide: false });
    }
    this.addClone(this.scenicDetail, 'lantern', meadow.x + 3.6, G.world.heightAt(meadow.x + 3.6, meadow.z - 0.8), meadow.z - 0.8, 0.7, 0);
    this.scenicLamps = [];
    this.scenicGlows = [];
    this.addWarmLamp(this.scenicDetail, meadow.x + 3.6, G.world.heightAt(meadow.x + 3.6, meadow.z - 0.8) + 1.5, meadow.z - 0.8, this.scenicLamps, this.scenicGlows);
  },

  updateAmbientDetails(G) {
    const mood = this.daylightMood;
    if (!mood) return;
    const level = Math.min(1, Math.max(mood.night, mood.dusk * 0.55));
    this.cabinAccents?.updateLight?.(level);
    const amount = presentationTime(G)?.weatherAmount?.() || {};
    this.cabinLighting?.update?.(G, mood, amount.cloud || 0);
    this.roomLighting?.update?.(G, mood, amount.cloud || 0);
    const wet = 1 - (Number(amount.rain) || 0) * 0.75;
    const quality = effectiveQuality(G);
    const low = quality === 'low' || quality === 'mobile';
    for (let i = 0; i < (this.homeLamps?.length || 0); i++) this.homeLamps[i].intensity = low && i > 1 ? 0 : 12 * level * (low ? 0.7 : 1);
    for (const glow of this.homeGlows || []) glow.material.opacity = 0.24 * level;
    for (const lamp of this.lakeLamps || []) lamp.intensity = 24 * level;
    for (const glow of this.lakeGlows || []) glow.material.opacity = 0.7 * level;
    for (const lamp of this.scenicLamps || []) lamp.intensity = 26 * level;
    for (const glow of this.scenicGlows || []) glow.material.opacity = 0.72 * level;
    if (this.fireflies) {
      const live = level * wet;
      this.fireflies.visible = live > 0.06;
      this.fireflies.material.opacity = 0.95 * live;
      if (this.fireflies.visible) {
        const pos = this.fireflies.geometry.attributes.position.array;
        for (let i = 0; i < this.fireflySeeds.length; i++) {
          const s = this.fireflySeeds[i];
          const t = this.elapsed * s.speed + s.a;
          pos[i * 3] = s.x + Math.sin(t) * 0.8;
          pos[i * 3 + 1] = s.y + Math.sin(t * 1.7) * 0.35;
          pos[i * 3 + 2] = s.z + Math.cos(t * 0.8) * 0.7;
        }
        this.fireflies.geometry.attributes.position.needsUpdate = true;
      }
    }
  },

  placeMarket(G) {
    const shops = (G.city?.shops || []).filter((s) => Number.isFinite(s.x) && Number.isFinite(s.z));
    if (!shops.length) return;
    this.market = new THREE.Group();
    this.scene.add(this.market);
    for (const shop of shops) this.createMarketStall(shop);
  },

  createMarketStall(shop) {
    const y = this.G.world.heightAt(shop.x, shop.z);
    const group = new THREE.Group();
    group.position.set(shop.x, y, shop.z);
    if (this.models.marketStand) {
      this.addClone(group, 'marketStand', 0, 0, 0, this.models.marketStand.scale || 1, 0);
      this.market.add(group);
      return;
    }
    const wood = new THREE.MeshLambertMaterial({ color: 0x9b6b45 });
    const dark = new THREE.MeshLambertMaterial({ color: 0x6f4b31 });
    const cloth = new THREE.MeshLambertMaterial({ color: shop.id === 'general' ? 0x8fc6ec : 0xf0a8c4 });
    const clothAlt = new THREE.MeshLambertMaterial({ color: 0xfff3e2 });

    const counter = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.9, 1.0), wood);
    counter.position.y = 0.45;
    group.add(counter);
    const top = new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.12, 1.2), dark);
    top.position.y = 0.96;
    group.add(top);

    for (const [x, z] of [[-1.25, -0.45], [1.25, -0.45], [-1.25, 0.45], [1.25, 0.45]]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.2, 0.12), dark);
      post.position.set(x, 1.1, z);
      group.add(post);
    }
    for (let i = 0; i < 4; i++) {
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.08, 1.4), i % 2 ? clothAlt : cloth);
      stripe.position.set(-1.08 + i * 0.72, 2.24, 0);
      group.add(stripe);
    }
    for (const [x, z] of [[-0.9, 0.1], [0.9, 0.1], [0.9, -0.2]]) {
      const crate = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.34, 0.42), wood);
      crate.position.set(x, 1.18, z);
      group.add(crate);
    }
    const sign = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.5, 0.06), cloth);
    sign.position.set(0, 2.72, 0.1);
    group.add(sign);
    group.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    this.G?.collision?.addCollider?.({ box: true, x: shop.x, z: shop.z, hw: 1.5, hd: 0.7, rot: 0, y0: y, y1: y + 2.4, tag: 'shop:stall' });
    this.market.add(group);
  },

  placeTown(G) {
    const t = G.world.data.regions.find((r) => r.kind === 'town') || { x: 205, z: -125 };
    const y = G.world.heightAt(t.x, t.z);
    this.townGroup.position.set(t.x, y, t.z);
    const houses = [
      [-14, 4, 1.3, 0.4], [8, -10, 1.1, 2.1], [14, 8, 1.2, -0.8],
      [-4, -18, 1.0, 1.2], [-22, -8, 1.0, 2.7],
    ];
    for (const [dx, dz, s, rot] of houses) {
      this.addClone(this.townGroup, 'house', dx, G.world.heightAt(t.x + dx, t.z + dz) - y, dz, (this.models.house?.scale || 1.9) * s, rot);
    }
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      this.addClone(this.townGroup, 'lantern', Math.cos(a) * 9, G.world.heightAt(t.x + Math.cos(a) * 9, t.z + Math.sin(a) * 9) - y, Math.sin(a) * 9, 0.75, 0);
    }
  },

  placeLandmarks(G) {
    // Reference world already builds its own countryside landmarks; there only entries marked `both` are added.
    if (this.landmarksGroup) {
      this.scene.remove(this.landmarksGroup);
      this.landmarksGroup = null;
    }
    const items = (G.world?.landmarks || []).filter((item) => (this.refMode ? item.both === true : true));
    if (!items.length) return;
    this.landmarksGroup = new THREE.Group();
    this.scene.add(this.landmarksGroup);
    for (const item of items) {
      const src = this.models[item.model];
      if (!src) continue;
      const y = Number.isFinite(item.y) ? item.y : G.world.heightAt(item.x, item.z);
      const scale = (src.scale || 1) * (Number(item.scale) || 1);
      const obj = this.addClone(this.landmarksGroup, item.model, item.x, y, item.z, scale, Number(item.rot) || 0);
      if (obj) obj.userData.landmark = item.id;
    }
  },

  placeVegetation(G) {
    const d = G.world.data;
    const rand = randFactory(77123);
    const treeKinds = ['pine', 'broadleaf', 'maple', 'cherry'];
    const homes = G.world.data.home;
    const town = d.regions.find((r) => r.kind === 'town');
    const nodes = G.teleport?.nodes || [];
    const landmarks = G.world?.landmarks || [];
    const scatter = {};
    const isFree = (x, z, r = 0) => {
      if (G.world.isWater(x, z)) return false;
      if (Math.hypot(x - homes.x, z - homes.z) < 28 + r) return false;
      if (town && Math.hypot(x - town.x, z - town.z) < 34 + r) return false;
      if (landmarks.some((item) => Math.hypot(x - item.x, z - item.z) < 9 + r)) return false;
      return !nodes.some((n) => Math.hypot(x - n.x, z - n.z) < 8 + r);
    };
    const put = (key, x, z, scale, rot) => {
      if (!this.models[key]) return;
      const y = G.world.heightAt(x, z);
      (scatter[key] ??= []).push({ x, z, y, scale, rot });
      G.collision?.addModel?.(MODEL_IDS[key], x, y, z, scale, rot);
    };
    const pick = (bias = 0.5) => {
      if (rand() < bias) {
        return { x: -500 + rand() * 1400, z: -300 + rand() * 950 };
      }
      return {
        x: d.bounds.x0 + rand() * (d.bounds.x1 - d.bounds.x0),
        z: d.bounds.z0 + rand() * (d.bounds.z1 - d.bounds.z0),
      };
    };

    for (let i = 0; i < 900; i++) {
      const { x, z } = pick(0.45);
      if (!isFree(x, z, 2)) continue;
      const region = G.world.regionAt(x, z);
      const key = region.kind === 'forest' ? treeKinds[(rand() * treeKinds.length) | 0] : (rand() < 0.35 ? 'cherry' : 'broadleaf');
      put(key, x, z, 0.8 + rand() * 0.55, rand() * Math.PI * 2);
    }
    const fx = d.regions.find((r) => r.kind === 'forest') || { x: 410, z: 205 };
    put('giant', fx.x, fx.z, 0.9, 0.4);
    put('willow', 168, 366, 1.1, 0.8);
    put('willow', 142, 374, 0.95, 1.6);
    for (let i = 0; i < 260; i++) {
      const { x, z } = pick(0.9);
      if (!isFree(x, z, 1)) continue;
      const region = G.world.regionAt(x, z);
      if (region.kind !== 'meadow' && region.kind !== 'home') continue;
      put('flower', x, z, 0.8 + rand() * 0.7, rand() * 6);
    }
    for (let i = 0; i < 1200; i++) {
      const { x, z } = pick(0.5);
      if (!isFree(x, z, 0.5)) continue;
      put(rand() < 0.6 ? 'grass' : 'bush', x, z, 0.8 + rand() * 0.6, rand() * 6);
    }
    this.buildVegetationInstances(scatter);
  },

  buildVegetationInstances(scatter) {
    const up = new THREE.Vector3(0, 1, 0);
    const p = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    const m = new THREE.Matrix4();
    for (const [key, items] of Object.entries(scatter)) {
      const model = this.models[key];
      if (!items.length || !model) continue;
      model.scene.updateMatrixWorld(true);
      model.scene.traverse((mesh) => {
        if (!mesh.isMesh) return;
        const inst = new THREE.InstancedMesh(mesh.geometry, mesh.material, items.length);
        for (let i = 0; i < items.length; i++) {
          const item = items[i];
          p.set(item.x, item.y, item.z);
          q.setFromAxisAngle(up, item.rot);
          s.setScalar(item.scale * (model.scale || 1));
          m.compose(p, q, s);
          m.multiply(mesh.matrixWorld);
          inst.setMatrixAt(i, m);
        }
        inst.instanceMatrix.needsUpdate = true;
        inst.computeBoundingSphere();
        inst.castShadow = key !== 'flower' && key !== 'grass' && key !== 'bush';
        inst.receiveShadow = true;
        inst.name = `veg:${key}`;
        this.scene.add(inst);
      });
    }
  },

  placeNodes(G) {
    const rings = [];
    const arches = this.buildArches(G);
    for (const node of G.teleport?.nodes || []) {
      const y = G.world.heightAt(node.x, node.z);
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(2.2, 0.12, 8, 32),
        new THREE.MeshBasicMaterial({ color: node.unlocked ? 0x8ef0c9 : 0x5c6c74, transparent: true, opacity: 0.9 })
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.set(node.x, y + 0.18, node.z);
      const beam = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.5, 5.5, 8, 1, true),
        new THREE.MeshBasicMaterial({ color: node.unlocked ? 0x8ef0c9 : 0x5c6c74, transparent: true, opacity: 0.18, depthWrite: false, side: THREE.DoubleSide })
      );
      beam.position.set(node.x, y + 2.8, node.z);
      // Inside a paw arch the ring shrinks onto the glowing pad between the pillars.
      if (arches) ring.scale.setScalar(0.34);
      this.nodeGroup.add(ring, beam);
      rings.push({ ring, beam, node });
    }
    this.rings = rings;
  },

  // Share buffers but cull distant gates independently, including in shadow passes.
  buildArches(G) {
    const nodes = G.teleport?.nodes || [];
    const mesh = this.models.pawArch?.scene.getObjectByProperty('isMesh', true);
    if (!mesh || !nodes.length) return null;
    this.arches = { nodes, entries: [] };
    const home = G.world.data?.home || { x: 0, z: 0 };
    nodes.forEach((node, i) => {
      const arch = new THREE.Mesh(mesh.geometry, mesh.material);
      arch.name = `teleport-arch:${node.id}`;
      arch.scale.setScalar(ARCH_SCALE);
      arch.receiveShadow = true;
      arch.rotation.y = Number.isFinite(node.rot) ? node.rot : Math.atan2(home.x - node.x, home.z - node.z);
      this.scene.add(arch);
      const group = G.collision?.group?.(arch.name);
      group?.setItems(G.collision.itemsFor(MODEL_IDS.pawArch, 0, 0, 0, ARCH_SCALE));
      this.arches.entries.push({ arch, group });
      this.setArch(i, G.world.heightAt(node.x, node.z));
    });
    return this.arches;
  },

  setArch(i, ground) {
    const { x, z } = this.arches.nodes[i];
    const { arch, group } = this.arches.entries[i];
    const y = ground - ARCH_SINK * ARCH_SCALE;
    if (arch.position.x === x && arch.position.y === y && arch.position.z === z && arch.userData.placed) return;
    arch.position.set(x, y, z);
    arch.userData.placed = true;
    group?.setTransform(x, ground, z, arch.rotation.y);
  },

  bindInput() {
    let dragging = false;
    let lx = 0;
    let ly = 0;
    this.canvas.addEventListener('pointerdown', (e) => {
      if (this.G?.radialOpen) return;
      dragging = true;
      lx = e.clientX;
      ly = e.clientY;
      this.canvas.setPointerCapture?.(e.pointerId);
    });
    this.canvas.addEventListener('pointermove', (e) => {
      if (!dragging || this.G?.radialOpen) return;
      this.yaw -= (e.clientX - lx) * 0.005;
      this.pitch = Math.max(-0.15, Math.min(1.15, this.pitch + (e.clientY - ly) * 0.004));
      lx = e.clientX;
      ly = e.clientY;
    });
    const up = () => { dragging = false; };
    this.canvas.addEventListener('pointerup', up);
    this.canvas.addEventListener('pointercancel', up);
    this.canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.dist = Math.max(4, Math.min(42, this.dist + Math.sign(e.deltaY) * 1.6));
    }, { passive: false });
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('resize', () => {
      this.renderer.setSize(window.innerWidth, window.innerHeight, false);
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.ref?.resize(window.innerWidth, window.innerHeight);
    });
  },

  update(G, dt) {
    if (!this.ready) return;
    if (G.titleOpen) { this.updateSky(G); return; }
    this.elapsed += dt;
    if (!G.shopOpen && !G.bagOpen && !G.settingsOpen && !G.journalOpen && !G.radialOpen && !G.photo?.drives?.() && !G.buildOpen && G.input?.pressed?.('switchMode')) G.modes?.set(G.mode === 'observation' ? 'avatar' : 'observation');
    if (G.mode === 'avatar') G.player.moveYaw = this.yaw;

    this.updateCamera(G, dt);
    this.updateAvatars(G, dt);
    this.updateNodes(G, dt);
    this.updateHome(G);
    if (!this.gatherView) this.gatherView = createGatherView(this);
    this.gatherView.sync(G);
    if (!G.photo?.drives?.()) this.updateWake(G, dt);
    this.broomFx?.update(dt, G);
    this.updateWeather(G, dt);
    this.updateAmbientDetails(G);
    if (this.ref) {
      const focus = G.mode === 'avatar' ? G.player?.pos : G.companion?.pos;
      this.ref.update(dt, {
        focus: focus || this.camTarget,
        secondsOfDay: presentationTime(G)?.secondsOfDay,
        weather: presentationTime(G)?.weather,
        weatherAmount: presentationTime(G)?.weatherAmount?.(),
        season: presentationTime(G)?.season,
        daylight: this.daylightMood,
        exposure: this.userExposure ?? 1,
        hidden: G.mode === 'avatar' && !!G.player?.flying,
      });
    } else {
      this.updateSky(G);
    }
    if (!G.photo?.drives?.()) this.magic?.update(dt);
    this.updateBursts(dt);
    this.qpetMixer?.update(dt);
  },

  render(G) {
    if (!this.ready) return;
    const culling = !!this.cutaway?.active;
    const scenePass = this.ref?.G?.post?.pipe?.scenePass;
    const ao = scenePass?.ao;
    if (culling && scenePass) scenePass.ao = false;
    try {
      if (culling) this.cutaway.beginRender(G);
      if (this.ref) this.ref.render();
      else this.renderer.render(this.scene, this.camera);
    } finally {
      if (culling && scenePass) scenePass.ao = ao;
      if (culling) this.cutaway.endRender();
    }
  },

  updateCamera(G, dt) {
    if (!G.input?.blocked) {
      this.yaw -= (G.input?.lookX || 0) * 2.4 * dt;
      this.pitch = Math.max(-0.15, Math.min(1.15, this.pitch + (G.input?.lookY || 0) * 1.8 * dt));
    }
    // Photo mode's free, orbit and route cameras take over; the cutaway still learns whether to cut the cabin open.
    if (G.photo?.drives?.()) this.cutaway?.syncCamera(G, dt);
    if (G.photo?.applyCamera?.(G, this.camera, this)) return;
    const target = G.mode === 'avatar' ? G.player?.pos : G.companion?.pos;
    if (!target) return;
    const ty = (target.y ?? G.world?.heightAt(target.x, target.z) ?? 0) + (G.mode === 'avatar' ? 1.35 : 1.0);
    _v.set(target.x, ty, target.z);
    const k = 1 - Math.exp(-8 * dt);
    this.camTarget.lerp(_v, k);
    const cam = this.cutaway?.syncCamera(G, dt);
    const pitch = cam ? cam.pitch : this.pitch;
    const dist = cam ? cam.dist : this.dist;
    const cp = Math.cos(pitch);
    this.camera.position.set(
      this.camTarget.x + Math.sin(this.yaw) * cp * dist,
      this.camTarget.y + Math.sin(pitch) * dist + 1.2,
      this.camTarget.z + Math.cos(this.yaw) * cp * dist
    );
    const floor = Math.max(
      (G.world?.heightAt(this.camera.position.x, this.camera.position.z) ?? 0) + 1.1,
      cam?.minY ?? -Infinity,
    );
    if (this.camera.position.y < floor) this.camera.position.y = floor;
    if (this.shakeT > 0) {
      this.shakeT = Math.max(0, this.shakeT - dt);
      const k = this.shakeAmp * (this.shakeT / Math.max(this.shakeDur, 0.001));
      this.camera.position.x += Math.sin(this.elapsed * 63) * k;
      this.camera.position.y += Math.sin(this.elapsed * 91) * k * 0.7;
    }
    this.camera.lookAt(this.camTarget);
    if (this.sun) {
      this.sun.position.set(this.camTarget.x + 160, this.camTarget.y + 260, this.camTarget.z + 120);
      this.sun.target.position.copy(this.camTarget);
      this.sun.target.updateMatrixWorld();
    }
  },

  updateAvatars(G, dt) {
    const p = G.player?.pos;
    if (p) {
      const rig = this.ownerRig;
      const pose = G.player.pose || 'stand';
      applyOwnerPose(this.owner, G.player, G.furniture?.claims?.owner?.type === 'bath', rig);
      if (rig) {
        const last = this.ownerLast || (this.ownerLast = { x: p.x, z: p.z });
        const moved = Math.hypot(p.x - last.x, p.z - last.z) / Math.max(dt, 0.001);
        last.x = p.x;
        last.z = p.z;
        rig.update(dt, { pose, flying: !!G.player.flying, grounded: G.player.grounded !== false, speed: G.player.using ? 0 : Math.min(moved, 20), t: this.elapsed });
      }
      this.owner.visible = G.mode === 'avatar' && this.onShownFloor(G, 'owner');
      const flying = !!G.player.flying;
      this.owner.userData.broom.visible = flying;
      if (flying) this.owner.position.y += Math.sin(this.elapsed * 3) * 0.08;
    }
    const c = G.companion?.pos;
    if (c) {
      const q = G.companion?.form === 'qpet';
      const qReady = !!this.qpet;
      const cdx = c.x - this.lastCat.x;
      const cdz = c.z - this.lastCat.z;
      this.lastCat.x = c.x;
      this.lastCat.z = c.z;
      const catSpeed = Math.hypot(cdx, cdz) / Math.max(dt, 0.001);
      const face = catSpeed > 0.2
        ? Math.atan2(cdx, cdz)
        : (G.mode === 'avatar' && p ? Math.atan2(p.x - c.x, p.z - c.z) : this.catgirlFace || 0);
      this.catgirlFace = face;
      const cgY = c.y ?? G.world.heightAt(c.x, c.z);
      // In the dollhouse view someone on the other floor is hidden with that floor.
      const shown = this.onShownFloor(G, 'catgirl');
      const showSprite = !!this.catgirlSprite && !q && shown;
      if (this.catgirlSprite) {
        if (showSprite) {
          this.catgirlSprite.update({
            x: c.x, y: cgY, z: c.z, face,
            speed: catSpeed, dt, camera: this.camera,
            pose: G.furniture?.claims?.catgirl?.type === 'bath' && G.companion?.pose === 'lie' ? 'bath' : G.companion?.pose || 'stand',
          });
        } else {
          this.catgirlSprite.hide();
        }
      }
      this.catgirl.visible = shown && !showSprite && (!q || !qReady);
      // Bubble over her head (zzz, heart, steam...): reads well even without sit/lie sprites.
      this.emote ??= createEmoteBubble(this.scene);
      if (shown && G.photo?.bubbles !== false) {
        const pose = G.companion?.pose || 'stand';
        const head = pose === 'lie' ? 0.5 : pose === 'curl' ? 0.45 : pose === 'sit' ? 0.95 : (q ? 0.7 : 1.32);
        this.emote.update(emoteFor(G), c.x, cgY + head, c.z, dt);
      } else {
        this.emote.hide();
      }
      this.catgirl.scale.setScalar(q && !qReady ? 0.62 : 1);
      this.catgirl.position.set(c.x, cgY + 0.02, c.z);
      this.catgirl.rotation.y = face;
      this.catgirl.userData.tail.rotation.z = Math.sin(this.elapsed * 2.2) * 0.18;
      this.catgirl.position.y += Math.sin(this.elapsed * 2.4) * 0.025;
      if (this.qpet) {
        this.qpet.visible = q && shown;
        this.qpet.position.set(c.x, cgY + 0.02, c.z);
        this.qpet.rotation.y = face;
      }
    }
  },

  updateNodes(G, dt) {
    // Teleport rings are a game marker, not scenery: out of the shot in photo mode.
    if (this.nodeGroup) this.nodeGroup.visible = !G.photoOpen;
    for (const { arch } of this.arches?.entries || []) {
      const d2 = arch.position.distanceToSquared(this.camera.position);
      arch.visible = d2 < 420 ** 2;
      arch.castShadow = d2 < 65 ** 2;
    }
    for (const r of this.rings || []) {
      r.ring.rotation.z += dt * (r.node.unlocked ? 1.2 : 0.35);
      r.beam.material.opacity = r.node.unlocked ? 0.16 + Math.sin(this.elapsed * 2) * 0.05 : 0.1;
      const unlocked = !!r.node.unlocked;
      r.ring.material.color.setHex(unlocked ? 0x8ef0c9 : 0x5c6c74);
      r.beam.material.color.setHex(unlocked ? 0x8ef0c9 : 0x5c6c74);
    }
  },

  updateHome(G) {
    if (!G.homestead) return;
    this.homeTerrain?.sync(G.homestead.site, !G.homestead.packed);
    if (this.homeFoundation) this.homeFoundation.visible = !this.homeTerrain?.active;
    this.homeGroup.visible = !G.homestead.packed;
    this.clearHomeGround(G);
    this.clearMarketGround(G);
    if (!G.homestead.packed) {
      const s = G.homestead.site;
      const y = this.homeTerrain?.active ? this.homeTerrain.level : G.world.heightAt(s.x, s.z) + (this.homeBaseOffset || 0);
      this.homeGroup.position.set(s.x, y, s.z);
      this.cabinGarden?.sync(s, y);
      this.syncHomeColliders(G, s, y);
      G.interior?.setBase?.(y);
      const gate = this.rings?.find((r) => r.node?.id === 'home_gate');
      if (gate) {
        const gy = G.world.heightAt(gate.node.x, gate.node.z);
        gate.ring.position.set(gate.node.x, gy + 0.18, gate.node.z);
        gate.beam.position.set(gate.node.x, gy + 2.8, gate.node.z);
        const ai = this.arches?.nodes.indexOf(gate.node) ?? -1;
        if (ai >= 0) this.setArch(ai, gy);
      }
    } else {
      this.syncHomeColliders(G, G.homestead.site || { x: 0, z: 0 }, 0);
    }
    this.cutaway?.syncHome(G);
    this.cabinAccents?.syncVisibility?.();
    this.furnitureView?.sync(G);
    this.wallpaperView?.sync(G);
    this.farmView?.sync(G);
  },

  // False only while the cutaway shows one floor and this actor is indoors on the other one.
  onShownFloor(G, id) {
    const cut = G.interior?.cutaway;
    if (!cut?.active) return true;
    const a = getActor(G, id);
    return a.space !== 'home' || !a.floor || a.floor === cut.floor;
  },

  pointerOnPlane(y) {
    return this.furnitureView?.pointerOnPlane(y) ?? null;
  },

  updateWake(G, dt) {
    const p = G.player?.pos;
    if (!p) return;
    const step = Math.max(dt, 0.001);
    const dx = p.x - this.lastPlayer.x;
    const dy = p.y - this.lastPlayer.y;
    const dz = p.z - this.lastPlayer.z;
    this.lastPlayer.x = p.x;
    this.lastPlayer.y = p.y;
    this.lastPlayer.z = p.z;
    const speed = Math.hypot(dx, dz) / step;
    this.playerSpeed = speed;

    const flying = !!G.player.flying;
    const yaw = G.player.yaw || 0;
    const vel = G.player.vel || (G.player.vel = { x: 0, y: 0, z: 0 });
    vel.x = dx / step;
    vel.y = dy / step;
    vel.z = dz / step;

    const broom = G.player.broom || (G.player.broom = {
      holder: this.broomHolder, airTrail: null, yawRate: 0, bank: 0,
    });
    broom.holder = this.broomHolder;
    const lastYaw = this.lastYaw ?? yaw;
    let dyaw = yaw - lastYaw;
    while (dyaw > Math.PI) dyaw -= Math.PI * 2;
    while (dyaw < -Math.PI) dyaw += Math.PI * 2;
    this.lastYaw = yaw;
    broom.yawRate = dyaw / step;
    const bankTarget = Math.max(-0.85, Math.min(0.85, -broom.yawRate * 0.22));
    broom.bank += (bankTarget - broom.bank) * (1 - Math.exp(-6 * step));

    G.player.onBroom = flying;
    G.player.speed = speed;
    this.broomHolder.position.set(p.x, p.y + 0.22, p.z);
    this.broomHolder.rotation.set(0, yaw + Math.PI, 0);
    this.broomHolder.visible = flying;
    this.broomHolder.updateMatrixWorld(true);

    const ground = G.world.heightAt(p.x, p.z);
    const water = G.world.isWater?.(p.x, p.z) ?? ground < 0.35;
    const surfaceY = water ? 0 : ground;
    broom.airTrail = this.airTrail;
    if (flying) {
      const t = this.ref?.G?.time?.t ?? this.elapsed;
      this.airTrail.record(p, vel, broom, surfaceY, water, t, G.world);
    } else {
      this.airTrail.clear();
    }

    const refPlayer = this.ref?.G?.player;
    if (refPlayer) {
      refPlayer.onBroom = flying;
      refPlayer.speed = speed;
      refPlayer.vel = vel;
      refPlayer.broom = broom;
      refPlayer.state = flying ? 'broom' : 'ground';
    }
  },

  updateSky(G) {
    if (this.refMode) return;
    const mood = this.daylightMood || daylightMood({
      secondsOfDay: presentationTime(G)?.secondsOfDay,
      season: presentationTime(G)?.season,
      weather: presentationTime(G)?.weather,
    });
    const season = SEASONS[presentationTime(G)?.season] || SEASONS.spring;
    const target = WEATHERS[presentationTime(G)?.weather] || WEATHERS.sunny;
    const from = WEATHERS[this.weatherPrev] || target;
    const k = this.weatherMix ?? 1;
    const weather = {
      fogNear: mix(from.fogNear, target.fogNear, k),
      fogFar: mix(from.fogFar, target.fogFar, k),
      sun: mix(from.sun, target.sun, k),
      hemi: mix(from.hemi, target.hemi, k),
      exposure: mix(from.exposure, target.exposure, k),
      stars: mix(from.stars, target.stars, k),
    };
    const gray = (rgb, amount) => rgb.map((value) => mix(value, 112, amount));
    const top = gray(mood.flat.top, mood.gray * 0.5);
    const bottom = gray(mood.flat.bottom, mood.gray * 0.45);
    const fog = gray(mood.flat.fog, mood.gray * 0.45);
    const sun = gray(mood.flat.sun, mood.gray * 0.3);
    this.scene.background.setRGB(top[0] / 255, top[1] / 255, top[2] / 255);
    if (this.skyDome) {
      this.skyDome.position.copy(this.camera.position);
      const uniforms = this.skyDome.material.uniforms;
      uniforms.top.value.setRGB(top[0] / 255, top[1] / 255, top[2] / 255);
      uniforms.bottom.value.setRGB(bottom[0] / 255, bottom[1] / 255, bottom[2] / 255);
    }
    this.scene.fog.color.setRGB(fog[0] / 255, fog[1] / 255, fog[2] / 255);
    this.scene.fog.near = weather.fogNear;
    this.scene.fog.far = weather.fogFar;
    this.hemi.color.setHex(season.hemiSky);
    this.hemi.groundColor.setHex(season.hemiGround);
    this.hemi.intensity = mood.flat.hemi * weather.hemi;
    this.sun.color.setRGB(sun[0] / 255, sun[1] / 255, sun[2] / 255);
    this.sun.intensity = mix(0.3, 2.1, mood.day) * weather.sun;
    this.renderer.toneMappingExposure = weather.exposure * (0.92 + 0.08 * mood.day) * (this.userExposure ?? 1);
    if (this.terrain?.material) this.terrain.material.color.setHex(season.tint);
    this.stars.visible = mood.night > 0.18 && weather.stars > 0.02;
    if (this.stars.visible) {
      this.stars.material.opacity = Math.min(weather.stars, mood.starOpacity);
      this.stars.rotation.y += 0.0002;
    }
    const hour = (presentationTime(G)?.secondsOfDay ?? 0) / 3600;
    const dayT = Math.max(0, Math.min(1, (hour - mood.rise) / Math.max(0.1, mood.set - mood.rise)));
    const elevation = Math.max(0, Math.sin(Math.PI * dayT));
    this.sun.position.set(
      this.camTarget.x + Math.cos(Math.PI * dayT) * 220,
      this.camTarget.y + 20 + elevation * 340,
      this.camTarget.z + 140,
    );
    this.sun.target.position.copy(this.camTarget);
    this.sun.target.updateMatrixWorld();
  },

  updateWeather(G, dt) {
    const weather = presentationTime(G)?.weather || 'sunny';
    const amount = presentationTime(G)?.weatherAmount?.() || {
      cloud: 0, rain: weather === 'rain' ? 1 : 0, snow: weather === 'snow' ? 1 : 0,
      wind: weather === 'wind' ? 1 : 0, fog: weather === 'fog' ? 1 : 0, lightning: 0,
    };
    const raining = amount.rain > 0.02;
    const snowing = amount.snow > 0.02;
    const windy = amount.wind > 0.4;
    if (this.weatherView !== weather) {
      this.weatherPrev = this.weatherView;
      this.weatherView = weather;
      this.weatherMix = this.weatherPrev ? 0 : 1;
    }
    this.weatherMix = Math.min(1, (this.weatherMix ?? 1) + dt / 4);

    const rainCount = Math.max(1, Math.round(this.rain.geometry.attributes.position.count * amount.rain));
    this.rain.visible = raining;
    if (this.rain.material) {
      this.rain.material.opacity = 0.42 + amount.rain * 0.5;
      this.rain.material.size = 0.55 + amount.rain * 0.4;
    }
    this.rain.geometry.setDrawRange(0, rainCount);

    const snowCount = Math.max(1, Math.round(this.snow.geometry.attributes.position.count * amount.snow));
    this.snow.visible = snowing;
    if (this.snow.material) {
      this.snow.material.opacity = 0.62 + amount.snow * 0.36;
      this.snow.material.size = 0.12 + amount.snow * 0.1;
    }
    this.snow.geometry.setDrawRange(0, snowCount);

    this.motes.visible = windy;
    if (this.motes.material) this.motes.material.opacity = 0.28 + amount.wind * 0.55;

    if (raining) {
      this.rain.position.copy(this.camera.position);
      const pos = this.rain.geometry.attributes.position.array;
      const speed = 12 + amount.rain * 16;
      const drift = amount.rain * 2.2;
      for (let i = 0; i < pos.length; i += 3) {
        pos[i + 1] -= dt * speed;
        pos[i] += dt * drift;
        if (pos[i + 1] < -17) {
          pos[i + 1] = 17;
          pos[i] = (Math.random() - 0.5) * 32;
          pos[i + 2] = (Math.random() - 0.5) * 32;
        }
        if (pos[i] > 16) pos[i] = -16;
      }
      this.rain.geometry.attributes.position.needsUpdate = true;
    }

    if (snowing) {
      this.snow.position.copy(this.camera.position);
      const pos = this.snow.geometry.attributes.position.array;
      const speed = 1.5 + amount.snow * 2.5;
      for (let i = 0; i < pos.length; i += 3) {
        pos[i] += Math.sin(this.elapsed * 0.8 + i) * dt * (0.35 + amount.wind * 0.8);
        pos[i + 1] -= dt * speed;
        if (pos[i + 1] < -17) {
          pos[i + 1] = 17;
          pos[i] = (Math.random() - 0.5) * 34;
          pos[i + 2] = (Math.random() - 0.5) * 34;
        }
      }
      this.snow.geometry.attributes.position.needsUpdate = true;
    }

    if (windy) {
      this.motes.position.copy(this.camera.position);
      const pos = this.motes.geometry.attributes.position.array;
      const speed = 2 + amount.wind * 6;
      for (let i = 0; i < pos.length; i += 3) {
        pos[i] += dt * speed;
        pos[i + 1] += Math.sin(this.elapsed * 1.5 + i) * dt * (0.4 + amount.wind * 0.8);
        pos[i + 2] += dt * speed * 0.35;
        if (pos[i] > 18) pos[i] = -18;
        if (pos[i + 1] > 12) pos[i + 1] = -12;
        if (pos[i + 2] > 18) pos[i + 2] = -18;
      }
      this.motes.geometry.attributes.position.needsUpdate = true;
    }

    this.lightningAcc = (this.lightningAcc || 0) + dt;
    if (amount.lightning > 0 && this.lightningAcc > 2.6 + Math.random() * 3.8) {
      this.lightningAcc = 0;
      this.flashT = 0.18;
      G.audio?.play?.('broom_tailwind', { volume: 0.18, pitch: -0.35 });
    }
    this.flashT = Math.max(0, (this.flashT || 0) - dt);
    const mood = daylightMood({
      secondsOfDay: presentationTime(G)?.secondsOfDay,
      season: presentationTime(G)?.season,
      weather,
    });
    this.daylightMood = mood;
    const tintEl = document.getElementById('weather-tint');
    if (tintEl) {
      tintEl.style.backgroundColor = `rgb(${mood.shade.rgb[0]}, ${mood.shade.rgb[1]}, ${mood.shade.rgb[2]})`;
      tintEl.style.mixBlendMode = mood.shade.blend;
      tintEl.style.opacity = String(mood.shade.opacity);
    }
    const glowEl = document.getElementById('sky-glow');
    if (glowEl) {
      const glow = mood.glow.rgb;
      glowEl.style.background = `radial-gradient(ellipse at 50% 60%, rgba(${glow[0]}, ${glow[1]}, ${glow[2]}, 0.95), rgba(${glow[0]}, ${glow[1]}, ${glow[2]}, 0.42) 42%, rgba(${glow[0]}, ${glow[1]}, ${glow[2]}, 0) 68%)`;
      glowEl.style.opacity = String(mood.glow.opacity);
    }
    const flash = document.getElementById('weather-flash');
    if (flash) flash.style.opacity = String(this.flashT > 0 ? 0.42 * (this.flashT / 0.18) : 0);
  },

  aimInfo(G) {
    const dir = new THREE.Vector3();
    this.camera.getWorldDirection(dir);
    const start = this.camera.position.clone().addScaledVector(dir, 1.2);
    const point = start.clone().addScaledVector(dir, 45);
    for (let d = 1.2; d <= 60; d += 1) {
      const p = start.clone().addScaledVector(dir, d);
      const h = this.surfaceAt(G, p.x, p.z);
      if (Number.isFinite(h) && p.y <= h + 0.2) { point.set(p.x, h, p.z); break; }
    }
    const pos = G.player?.pos || { x: start.x, y: start.y, z: start.z };
    const yaw = G.player?.yaw || 0;
    const origin = new THREE.Vector3(
      pos.x + Math.sin(yaw) * 0.5,
      pos.y + (G.player?.flying ? 1.45 : 1.28),
      pos.z + Math.cos(yaw) * 0.5,
    );
    const shot = point.clone().sub(origin);
    if (shot.lengthSq() < 0.01) shot.copy(dir);
    return { origin, point, dir: shot.normalize(), cameraDir: dir.clone() };
  },

  surfaceAt(G, x, z) {
    const h = G.world?.heightAt?.(x, z);
    if (!Number.isFinite(h)) return 0;
    return G.world?.isWater?.(x, z) ? 0 : h;
  },

  castSpell(G, id, form = 'small', onImpact) {
    const spell = G.combat?.spells?.[id];
    if (!spell) return false;
    const aim = this.aimInfo(G);
    return this.magic.cast(spell, form, aim, onImpact);
  },

  setCharge(G, ratio, color, release = false) {
    if (release) this.magic?.clearCharge?.(G, true);
    else this.magic?.setCharge?.(G, ratio, color);
  },

  snapshot() {
    return { wreck: this.ref?.G?.flora?.wreck?.records?.() || [] };
  },

  spawnBurst(name, pos, opts = {}) {
    if (!this.ready || !pos) return;
    const colors = {
      wood_break: 0xb07a45, leaves: 0x7aa95e, dust: 0xc9c2b2,
      splash: 0xbfe6ff, embers: 0xffa24a, spark: 0xffe9b0,
    };
    const scale = Math.max(0.2, Number(opts.scale) || 1);
    const count = Math.max(4, Math.min(36, Math.round((Number(opts.count) || 1) * (name === 'wood_break' ? 12 : 8) * scale)));
    const geo = new THREE.BufferGeometry();
    const p = new Float32Array(count * 3);
    const vel = [];
    for (let i = 0; i < count; i++) {
      p[i * 3] = pos.x + (Math.random() - 0.5) * 0.4;
      p[i * 3 + 1] = pos.y + (Math.random() - 0.5) * 0.4;
      p[i * 3 + 2] = pos.z + (Math.random() - 0.5) * 0.4;
      vel.push({
        x: (Math.random() - 0.5) * 4 * scale,
        y: 1.5 + Math.random() * 3.5 * scale,
        z: (Math.random() - 0.5) * 4 * scale,
      });
    }
    geo.setAttribute('position', new THREE.BufferAttribute(p, 3));
    const points = new THREE.Points(geo, new THREE.PointsMaterial({
      color: colors[name] ?? 0xd9d0bd, size: name === 'wood_break' ? 0.16 : 0.12,
      map: softDotTexture(), alphaTest: 0.02, transparent: true, opacity: 0.9,
      depthWrite: false,
    }));
    points.renderOrder = 21;
    this.scene.add(points);
    this.bursts.push({ points, vel, life: 0.7, max: 0.7 });
  },

  updateBursts(dt) {
    if (!this.bursts?.length) return;
    for (let i = this.bursts.length - 1; i >= 0; i--) {
      const b = this.bursts[i];
      b.life -= dt;
      if (b.life <= 0) {
        this.scene.remove(b.points);
        b.points.geometry.dispose();
        b.points.material.dispose();
        this.bursts.splice(i, 1);
        continue;
      }
      const pos = b.points.geometry.attributes.position.array;
      for (let k = 0; k < b.vel.length; k++) {
        const v = b.vel[k];
        pos[k * 3] += v.x * dt;
        pos[k * 3 + 1] += v.y * dt;
        pos[k * 3 + 2] += v.z * dt;
        v.y -= 9.8 * dt;
      }
      b.points.geometry.attributes.position.needsUpdate = true;
      b.points.material.opacity = (b.life / b.max) * 0.9;
    }
  },

  addShake(amount = 0.12, dur = 0.3) {
    this.shakeAmp = Math.max(this.shakeAmp || 0, amount);
    this.shakeT = Math.max(this.shakeT || 0, dur);
    this.shakeDur = Math.max(this.shakeDur || 0, dur);
  },
};
