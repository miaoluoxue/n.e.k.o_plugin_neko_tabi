import * as THREE from 'three';
import { G, world, skySystem, terrainSystem, floraSystem, landformsSystem, lifeSystem, structuresSystem } from '../../vendor/majo-world/core.js';
import { createReferenceAssets } from '../render/reference-assets.js';

const canvas = document.getElementById('ref-view');
const bootEl = document.getElementById('ref-boot');
const statusEl = document.getElementById('ref-status');
const errorEl = document.getElementById('ref-error');
const regionEl = document.getElementById('ref-region');
const clockEl = document.getElementById('ref-clock');
const hintEl = document.getElementById('ref-hint');

const REGION_NAMES = {
  trial: '试炼之地', farewell: '临别坡', hometown: '故乡', forest: '雾林',
  practice: '练习场', highpass: '高地', eastmoor: '东荒', wilds: '旷野',
  sea: '外海', trialLake: '试炼湖', bellcrown: '钟冕城', bellkeep: '钟塔',
};

const status = (text) => { statusEl.textContent = text; };
const fail = (where, err) => {
  console.error(where, err);
  errorEl.style.display = 'block';
  errorEl.textContent += `${where}: ${err?.message || err}\n`;
  status('加载失败');
};

window.addEventListener('error', (e) => fail('window', e.error || e.message));
window.addEventListener('unhandledrejection', (e) => fail('promise', e.reason));

const params = new URLSearchParams(location.search);
for (const [k, v] of params) G.params[k] = v;
window.__refG = G;
window.__refSystems = { skySystem, terrainSystem, floraSystem, landformsSystem, lifeSystem, structuresSystem, world };

const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, Number(params.get('pr')) || 1.25));
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1;
renderer.shadowMap.enabled = true;

const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.3, 6000);
camera.position.set(-540, 90, 250);

G.canvas = canvas;
G.renderer = renderer;
G.scene = new THREE.Scene();
G.camera = camera;
G.scene.add(camera);
G.quality = { name: 'high', pixelRatio: 1.25, shadowSize: 2048, bloom: true, density: 1, particles: 1, viewDist: 2400 };
G.settings = G.settings || {};
G.params = G.params || {};
G.time.scale = 1;
G.mode = 'play';
G.started = true;

const target = new THREE.Vector3();
const start = world.POI?.shrine || { x: -540, z: 40 };
target.set(start.x, world.groundAt(start.x, start.z) + 8, start.z);

G.state = { playTime: 176, flags: {}, discovered: {} };
G.world = world;
G.player = { pos: target.clone(), hidden: true };

const env = { yaw: 0.55, pitch: 0.34, dist: 230, auto: true };
let dragging = false, px = 0, py = 0;

canvas.addEventListener('pointerdown', (e) => {
  dragging = true; px = e.clientX; py = e.clientY;
  canvas.setPointerCapture?.(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  if (!dragging) return;
  const dx = e.clientX - px, dy = e.clientY - py;
  px = e.clientX; py = e.clientY;
  env.yaw -= dx * 0.0045;
  env.pitch = Math.min(1.15, Math.max(-0.08, env.pitch + dy * 0.0032));
});
const endDrag = () => { dragging = false; };
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', endDrag);
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  env.dist = Math.min(900, Math.max(45, env.dist * (1 + Math.sign(e.deltaY) * 0.08)));
}, { passive: false });
canvas.addEventListener('dblclick', () => {
  env.auto = !env.auto;
  hintEl.textContent = env.auto ? '拖动旋转 · 滚轮缩放 · 双击暂停自转' : '拖动旋转 · 滚轮缩放 · 双击恢复自转';
});

const clock = new THREE.Clock();

function updateCamera(dt) {
  if (env.auto && !dragging) env.yaw += dt * 0.028;
  const cp = Math.cos(env.pitch), sp = Math.sin(env.pitch);
  const cx = target.x + Math.sin(env.yaw) * cp * env.dist;
  const cz = target.z + Math.cos(env.yaw) * cp * env.dist;
  let cy = target.y + sp * env.dist;
  cy = Math.max(cy, world.baseHeightAt(cx, cz) + 2.5);
  camera.position.set(cx, cy, cz);
  camera.lookAt(target);
  camera.updateMatrixWorld();
}

function updateEnv(dt) {
  const f = G.player.pos;
  G.env.focus.copy(f);
  G.env.veil = world.veilAt(f.x, f.z);
  G.env.light = world.daylightAt(f.x, f.z);
  G.env.major = G.env.veil > 0.82 ? 'night' : G.env.veil > 0.1 ? 'dusk' : 'sun';
  world.moonDirAt(f.x, f.z, G.env.moonDir);
  const region = world.regionAt(f.x, f.z);
  if (region !== G.env.region) {
    G.env.region = region;
    regionEl.textContent = REGION_NAMES[region] || region;
  }
}

function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(clock.getDelta(), 0.05);
  const T = G.time;
  T.rdt = dt; T.dt = dt; T.real += dt; T.t += dt; T.frame++;
  G.state.playTime += dt;

  updateCamera(dt);
  updateEnv(dt);
  G.player.pos.copy(target);

  try {
    skySystem.update(dt, dt);
    terrainSystem.update(dt);
    floraSystem.update(dt);
    try { landformsSystem.update(dt); } catch (err) { fail('landforms', err); }
    try { lifeSystem.update(dt); } catch (err) { fail('life', err); }
    structuresSystem.update(dt);
    terrainSystem.lateUpdate?.(dt);
    floraSystem.lateUpdate?.(dt);
    G.renderFrame();
  } catch (err) {
    fail('frame', err);
    throw err;
  }

  const weather = G.journeyWeather?.state;
  if (weather) {
    const name = weather.rain > 0.48 ? '阵雨' : weather.cover > 0.62 ? '阴天' : weather.cover > 0.41 ? '多云' : '晴朗';
    clockEl.textContent = `${name} · 日高 ${Math.round(weather.sunElevation || 0)}°`;
  }
  if (T.frame % 30 === 0) {
    const info = renderer.info.render;
    hintEl.dataset.stats = `${info.calls} calls · ${Math.round(info.triangles / 1000)}k tris`;
  }
}

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  G.events.emit('resize', { w, h });
}
window.addEventListener('resize', resize);

async function boot() {
  try {
    status('读取参考世界素材…');
    const { assets, sculpt } = await createReferenceAssets();
    G.assets = assets;
    G.sculpt = sculpt;
    status('准备渲染管线…');
    await new Promise((r) => requestAnimationFrame(r));
    await skySystem.init(G);
    status('读取 2560² 地形采样…');
    await terrainSystem.init(G);
    status('散布整张地图的植被…');
    await floraSystem.init(G);
    status('搭建原版岩石与地标…');
    try { await landformsSystem.init(G); } catch (err) { fail('landforms', err); }
    status('唤醒田野与林间的生灵…');
    try { await lifeSystem.init(G); } catch (err) { fail('life', err); }
    status('搭建城镇、村落与建筑…');
    await structuresSystem.init(G);
    for (const s of [skySystem, terrainSystem, floraSystem, landformsSystem, lifeSystem, structuresSystem]) s.start?.();
    updateCamera(0);
    resize();
    G.events.emit('resize', { w: window.innerWidth, h: window.innerHeight });
    status('编译首帧着色器…');
    await new Promise((r) => requestAnimationFrame(r));
    skySystem.update(0.016, 0.016);
    terrainSystem.update(0.016);
    floraSystem.update(0.016);
    landformsSystem.update(0.016);
    lifeSystem.update(0.016);
    structuresSystem.update(0.016);
    terrainSystem.lateUpdate?.(0.016);
    floraSystem.lateUpdate?.(0.016);
    G.renderFrame();
    await new Promise((r) => requestAnimationFrame(r));
    status('进入世界');
    setTimeout(() => bootEl.classList.add('done'), 320);
    clock.start();
    requestAnimationFrame(frame);
  } catch (err) {
    fail('boot', err);
  }
}

boot();
