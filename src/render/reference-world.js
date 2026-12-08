// Adapter: reference majo world layer on the game's renderer, scene and camera.
import * as THREE from 'three';
import {
  G as R, world as refWorld, skySystem, terrainSystem, floraSystem, landformsSystem, lifeSystem, structuresSystem,
} from '../../vendor/majo-world/core.js';
import { createReferenceAssets } from './reference-assets.js';

const refQuality = {
  name: 'high', pixelRatio: 1.5, shadowSize: 2048, bloom: true,
  density: 1, particles: 1, viewDist: 2400,
};

export async function initReferenceWorld({ renderer, scene, camera, focus, reserved = [] }) {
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
  R.world = refWorld;
  R.player = { pos: new THREE.Vector3().copy(focus || camera.position), hidden: false };

  const baseReserved = refWorld.isReserved.bind(refWorld);
  refWorld.isReserved = (x, z, pad = 0) => {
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

  tell('读取参考世界素材…');
  const { assets, sculpt } = await createReferenceAssets();
  R.assets = assets;
  R.sculpt = sculpt;

  tell('加载参考世界天空…');
  await skySystem.init(R);
  tell('读取 2560² 地形采样…');
  await terrainSystem.init(R);
  tell('散布整张地图的植被…');
  await floraSystem.init(R);
  tell('搭建原版岩石与地标…');
  try { await landformsSystem.init(R); } catch (err) { R.reportError('ref:landforms', err); }
  tell('唤醒田野与林间的生灵…');
  try { await lifeSystem.init(R); } catch (err) { R.reportError('ref:life', err); }
  tell('搭建城镇、村落与建筑…');
  await structuresSystem.init(R);
  for (const system of [skySystem, terrainSystem, floraSystem, landformsSystem, lifeSystem, structuresSystem]) system.start?.();

  const weather = { rain: 0, cover: 0.2 };
  const journey = R.journeyWeather;
  const journeyUpdate = journey.update.bind(journey);
  journey.update = (dt) => {
    journeyUpdate(dt);
    if (journey.state) {
      journey.state.rain = weather.rain;
      journey.state.cover = weather.cover;
    }
  };

  return {
    G: R,
    scene,
    camera,
    renderer,

    update(dt, { focus: at, secondsOfDay, weather: kind, weatherAmount = null, season, hidden }) {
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
      weather.rain = amount.rain ?? fallback.rain;
      weather.cover = amount.cloud ?? fallback.cloud;
      weather.snow = amount.snow ?? 0;
      weather.wind = amount.wind ?? 0;
      weather.fog = amount.fog ?? 0;
      weather.kind = kind;
      weather.season = season || 'spring';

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
