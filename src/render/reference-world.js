// Adapter: reference majo world layer on the game's renderer, scene and camera.
import * as THREE from 'three';
import { lakes } from '../world/realms.js';
import {
  G as R, world as refWorld, skySystem, terrainSystem, floraSystem, landformsSystem, lifeSystem, structuresSystem,
  setStrings, useLocale,
} from '../../vendor/majo-world/core.js';
import { createReferenceAssets } from './reference-assets.js';

const refQuality = {
  name: 'high', pixelRatio: 1.5, shadowSize: 2048, bloom: true,
  density: 1, particles: 1, viewDist: 2400,
};

// Raise the reference cloud deck above the flight ceiling so its top edge never becomes a visible ceiling.
function raiseCloudCeiling() {
  const uniforms = R?.sky?.mesh?.material?.uniforms || R?.sky?.uniforms;
  const uniform = uniforms?.uCloudH;
  if (!uniform || uniform.__ceilingRaised) return;
  let base = Number(uniform.value) || 0;
  Object.defineProperty(uniform, 'value', {
    configurable: true,
    get: () => base + 70,
    set: (value) => { base = Number(value) || 0; },
  });
  uniform.__ceilingRaised = true;
}

// Minimal reactor registry for the reference flora chop/fell callbacks.
function createElementRegistry() {
  let nextId = 1;
  const all = new Set();
  const distance = (r, x, y, z) => {
    const dh = Math.hypot(x - r.pos.x, z - r.pos.z) - r.radius;
    const y0 = r.pos.y;
    const y1 = y0 + r.height;
    const dv = y < y0 ? y0 - y : y > y1 ? y - y1 : 0;
    return Math.hypot(Math.max(0, dh), dv);
  };
  return {
    register(options = {}) {
      const pos = options.pos?.clone ? options.pos.clone() : new THREE.Vector3(
        options.pos?.x || 0, options.pos?.y || 0, options.pos?.z || 0,
      );
      const reactor = {
        id: nextId++, owner: options.owner ?? null, kind: options.kind || 'prop',
        material: options.material || 'wood', team: options.team || 'neutral',
        radius: Math.max(0.1, options.radius ?? 0.5),
        height: Math.max(0.1, options.height ?? (options.radius ?? 0.5) * 2),
        pos, on: options.on || {}, charred: !!options.charred,
        burning: 0, wet: 0, frozen: 0, shocked: 0, lit: 0, muddy: 0, chilled: 0, dead: false,
      };
      all.add(reactor);
      return reactor;
    },
    unregister(reactor) {
      if (!reactor) return;
      reactor.dead = true;
      all.delete(reactor);
    },
    isBurningAt() { return false; },
    isRainingAt() { return false; },
    query(pos, pad = 0.35) {
      const hits = [];
      for (const reactor of all) {
        if (reactor.dead) continue;
        const d = distance(reactor, pos.x, pos.y, pos.z);
        if (d <= pad) hits.push({ reactor, d });
      }
      hits.sort((a, b) => a.d - b.d);
      return hits;
    },
    clear() {
      for (const reactor of all) reactor.dead = true;
      all.clear();
    },
    get size() { return all.size; },
  };
}

const SERIF = '"Songti SC", "STSong", "Noto Serif CJK SC", "SimSun", Georgia, serif';
const SANS = '"PingFang SC", "Microsoft YaHei", system-ui, sans-serif';

// The bundle has no locale files of its own: hand it sign text, weather names and font stacks from the game.
export function referenceStrings(t) {
  return {
    'core.title': t('title.cn'),
    'core.meta.fontTitle': SERIF,
    'core.meta.fontSign': SERIF,
    'core.meta.fontDisplay': SERIF,
    'core.meta.fontBody': SANS,
    'world.sign.inn': t('ref.sign.inn'),
    'world.weather.showers': t('weather.rain'),
    'world.weather.overcast': t('weather.overcast'),
    'world.weather.cloudy': t('weather.cloudy'),
    'world.weather.clear': t('weather.sunny'),
  };
}

export async function initReferenceWorld({ field, renderer, scene, camera, focus, reserved = [], t = (key) => key, locale = 'zh-CN' }) {
  setStrings(locale, referenceStrings(t));
  useLocale(locale);
  R.canvas = renderer.domElement;
  R.renderer = renderer;
  R.scene = scene;
  R.camera = camera;
  R.quality = refQuality;
  R.settings = { look: 'soft', postAO: true, postBloom: true, postShafts: true, cinematic: true };
  R.params = R.params || {};
  for (const [k, v] of new URLSearchParams(location.search)) R.params[k] = v;
  R.time.scale = 1;
  R.mode = 'play';
  R.started = true;
  R.state = { playTime: 0, flags: {}, discovered: {} };
  R.realmField = field;
  R.world = refWorld;
  R.player = { pos: new THREE.Vector3().copy(focus || camera.position), hidden: false };

  const waterBodies = Object.values(lakes);
  const baseReserved = refWorld.isReserved.bind(refWorld);
  refWorld.isReserved = (x, z, pad = 0) => {
    if (field) for (const lake of waterBodies) {
      const spill = lake === lakes.twin_falls ? 19 : 5;
      if (Math.abs(x - lake.x) < lake.hw + 5 && z > lake.z - lake.hd - 10 && z < lake.z + lake.hd + spill) return true;
    }
    if (baseReserved(x, z, pad)) return true;
    for (const site of reserved) {
      if (Math.hypot(x - site.x, z - site.z) < site.r + pad) return true;
    }
    return false;
  };

  const tell = (text) => {
    const el = document.getElementById('boot-status');
    if (el) el.textContent = text;
  };

  tell(t('boot.ref.assets'));
  const { assets, sculpt } = await createReferenceAssets();
  R.assets = assets;
  R.sculpt = sculpt;
  const elements = createElementRegistry();
  R.elements = elements;

  tell(t('boot.ref.sky'));
  await skySystem.init(R);
  raiseCloudCeiling();
  tell(t('boot.ref.terrain'));
  await terrainSystem.init(R);
  tell(t('boot.ref.flora'));
  await floraSystem.init(R);
  tell(t('boot.ref.landforms'));
  try { await landformsSystem.init(R); } catch (err) { R.reportError('ref:landforms', err); }
  tell(t('boot.ref.life'));
  try { await lifeSystem.init(R); } catch (err) { R.reportError('ref:life', err); }
  tell(t('boot.ref.structures'));
  await structuresSystem.init(R);
  for (const system of [skySystem, terrainSystem, floraSystem, landformsSystem, lifeSystem, structuresSystem]) system.start?.();

  const weather = { rain: 0, cover: 0.2, warmth: 0.2, wind: 0, snow: 0, fog: 0, fogMul: 1 };
  const fog = R.scene?.fog;
  let fogBase = fog?.density ?? 0;
  if (fog) {
    // Sky writes density every frame; scale it without losing the base value.
    Object.defineProperty(fog, 'density', {
      configurable: true,
      get: () => fogBase * weather.fogMul,
      set: (value) => { fogBase = Number(value) || 0; },
    });
    // Fog weather should read pale, not just darker.
    const pale = new THREE.Color(0.8, 0.84, 0.86);
    const baseColor = fog.color;
    const copy = baseColor.copy.bind(baseColor);
    baseColor.copy = (value) => {
      copy(value);
      baseColor.lerp(pale, Math.min(0.7, weather.fog * 0.5 + weather.snow * 0.25));
      return baseColor;
    };
  }
  const fogUniform = R.sky?.uniforms?.mvFogDensity;
  if (fogUniform) {
    // Custom world shaders read this uniform instead of scene.fog.
    let uniformBase = Number(fogUniform.value) || 0;
    Object.defineProperty(fogUniform, 'value', {
      configurable: true,
      get: () => uniformBase * weather.fogMul,
      set: (value) => { uniformBase = Number(value) || 0; },
    });
  }
  const journey = R.journeyWeather;
  const journeyUpdate = journey.update.bind(journey);
  journey.update = (dt) => {
    journeyUpdate(dt);
    if (journey.state) {
      journey.state.rain = weather.rain;
      journey.state.cover = weather.cover;
      journey.state.warmth = weather.warmth;
      journey.state.wind = weather.wind;
    }
  };

  return {
    G: R,
    scene,
    camera,
    renderer,
    elements,

    update(dt, { focus: at, secondsOfDay, weather: kind, weatherAmount = null, season, daylight = null, exposure = 1, hidden }) {
      const f = at || camera.position;
      R.player.hidden = !!hidden;
      R.player.pos.copy(f);
      R.env.focus.copy(f);
      R.env.veil = refWorld.veilAt(f.x, f.z);
      R.env.light = refWorld.daylightAt(f.x, f.z);
      R.env.major = R.env.veil > 0.82 ? 'night' : R.env.veil > 0.1 ? 'dusk' : 'sun';
      refWorld.moonDirAt(f.x, f.z, R.env.moonDir);
      R.state.playTime = ((secondsOfDay || 0) / 60 + 885) % 1440;

      const fallback = kind === 'rain' ? { cloud: 0.86, rain: 0.75 }
        : kind === 'storm' ? { cloud: 0.98, rain: 1 }
          : kind === 'drizzle' ? { cloud: 0.7, rain: 0.35 }
            : kind === 'snow' || kind === 'blizzard' ? { cloud: 0.9, rain: 0 }
              : kind === 'fog' ? { cloud: 0.55, rain: 0 }
                : kind === 'overcast' ? { cloud: 0.78, rain: 0 }
                  : kind === 'cloudy' ? { cloud: 0.42, rain: 0 }
                    : { cloud: 0.12, rain: 0 };
      const amount = weatherAmount || fallback;
      const ease = (value, target) => value + (target - value) * Math.min(1, dt / 2.5);
      weather.rain = amount.rain ?? fallback.rain;
      weather.cover = amount.cloud ?? fallback.cloud;
      weather.snow = ease(weather.snow, amount.snow ?? 0);
      weather.wind = ease(weather.wind, amount.wind ?? 0);
      weather.fog = ease(weather.fog, amount.fog ?? 0);
      weather.kind = kind;
      weather.season = season || 'spring';
      weather.warmth = daylight?.referenceWarmth ?? weather.warmth ?? 0.2;
      weather.fogMul = 1 + weather.fog * 14 + weather.snow * 4;
      if (R.sky) R.sky.exposure = (1 - weather.fog * 0.2 - weather.snow * 0.1 - weather.wind * 0.02) * exposure;

      R.time.rdt = dt;
      R.time.dt = dt;
      R.time.real += dt;
      R.time.t += dt;
      R.time.frame++;

      skySystem.update(dt, dt);
      terrainSystem.update(dt);
      floraSystem.update(dt);
      try { landformsSystem.update(dt); } catch (err) { R.reportError('ref:landforms', err); }
      try { lifeSystem.update(dt); } catch (err) { R.reportError('ref:life', err); }
      structuresSystem.update(dt);
      terrainSystem.lateUpdate?.(dt);
      floraSystem.lateUpdate?.(dt);
    },

    render() {
      R.renderFrame();
    },

    resize(w, h) {
      R.events.emit('resize', { w, h });
    },

    stats() {
      return {
        terrain: R.terrain?.stats?.(),
        landforms: R.landforms?.stats?.(),
        life: R.life?.stats?.(),
        structures: R.structures?.stats?.(),
        errors: R.errors.map((e) => `${e.where}: ${e.message}`).slice(-8),
      };
    },
  };
}
