// Cabin-local daylight bounce, porch lights and occupied warm windows share the natural clock.
import * as THREE from 'three';
import { getActor } from '../core/actors.js';

const clamp = (n) => Math.max(0, Math.min(1, Number(n) || 0));
const smooth = (n) => { const t = clamp(n); return t * t * (3 - 2 * t); };

export function cabinLightLevels(mood, cloud = 0, out = {}) {
  const night = clamp(mood?.night);
  const dusk = clamp(mood?.dusk);
  const dawn = clamp(mood?.dawn);
  const day = clamp(mood?.day);
  const dark = Math.max(night, dusk * 0.75, dawn * 0.35) + Math.max(0, clamp(cloud) - 0.7) * 0.35;
  out.porch = smooth((dark - 0.04) / 0.82);
  out.fill = day * (0.85 + 0.15 * clamp(cloud));
  return out;
}

export function createCabinLighting(world3d) {
  const shell = world3d.cabinShell;
  if (!shell) return null;
  const group = new THREE.Group();
  group.name = 'home:cabin-lighting';
  world3d.homeGroup.add(group);
  const materials = new Set();
  shell.model.traverse((o) => { if (o.isMesh && o.material) materials.add(o.material); });
  const windows = [], curtains = [], bulbs = [], glass = [];
  for (const m of materials) {
    if (m.name === 'M_Interior_Dark') windows.push(m);
    else if (m.name === 'M_Curtain') curtains.push(m);
    else if (m.name === 'M_WarmLight') bulbs.push(m);
    else if (m.name === 'M_Glass' || m.name === 'M_GlassDoor') glass.push(m);
    if (m.emissive && /^(M_Interior_Dark|M_Curtain|M_WarmLight)$/.test(m.name)) {
      m.emissive.setHex(0xffc98c);
      m.emissiveIntensity = 0;
    }
  }
  const porch = [];
  for (const anchor of shell.lightAnchors || []) {
    const light = new THREE.SpotLight(0xffd4a1, 0, 5.5, Math.PI / 3, 1, 2);
    light.position.set(anchor.x, anchor.y - 0.07, anchor.z + 0.16);
    light.castShadow = false;
    light.target.position.set(anchor.x * 0.45, 0.4, anchor.z - 0.4);
    group.add(light, light.target);
    porch.push(light);
  }
  const fill = new THREE.PointLight(0xe0eaf2, 0, 8, 2);
  fill.position.set(0, 2.5, shell.doorDist + 3.1);
  fill.castShadow = false;
  group.add(fill);
  const levels = { porch: 0, fill: 0 };
  const glassTint = new THREE.Color(0xc9e1eb);
  let gain = 1;

  return {
    porch,
    fill,
    levels,
    setQuality(quality) { gain = quality === 'low' || quality === 'mobile' ? 0.7 : 1; },
    connectReference(hook) {
      if (typeof hook !== 'function') return;
      for (const m of materials) {
        if (m.transparent) continue;
        m.userData.surface = 'none';
        m.userData.look = { rim: 0.03, wrap: 0.2, shadowTint: 0.3, detail: 0, bump: 0, fine: 0 };
        hook(m);
        m.needsUpdate = true;
      }
    },
    update(G, mood, cloud = 0) {
      cabinLightLevels(mood, cloud, levels);
      const visible = G.homestead?.packed === false;
      const occupied = visible && (getActor(G, 'catgirl')?.space === 'home' || getActor(G, 'owner')?.space === 'home');
      const warmth = occupied ? levels.porch : 0;
      const light = visible ? levels.porch : 0;
      const exterior = !G.interior?.cutaway?.active;
      fill.intensity = visible && exterior ? 8 * levels.fill * gain : 0;
      for (const lamp of porch) lamp.intensity = 7 * light * gain;
      for (const m of windows) m.emissiveIntensity = 0.95 * warmth;
      for (const m of curtains) m.emissiveIntensity = 0.12 * warmth;
      for (const m of bulbs) m.emissiveIntensity = 1.3 * light;
      const tint = 0.12 + 0.88 * clamp(mood?.day);
      for (const m of glass) {
        m.color.setRGB(glassTint.r * tint, glassTint.g * tint, glassTint.b * tint);
        if (m.emissive) m.emissiveIntensity = 0;
      }
    },
  };
}
