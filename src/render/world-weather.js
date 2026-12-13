// 天空调色、气象粒子与同帧展示参数。
import { presentationTime } from '../photo/photo.js';
import { daylightMood } from '../world/daylight.js';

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

function mix(a, b, k) {
  return a + (b - a) * k;
}

function setGray(color, rgb, amount) {
  color.setRGB(mix(rgb[0], 112, amount) / 255, mix(rgb[1], 112, amount) / 255, mix(rgb[2], 112, amount) / 255);
}

export const weatherView = {
  updateSky(G, frame) {
    if (this.refMode) return;
    const time = frame || presentationTime(G);
    const mood = this.daylightMood || daylightMood(time);
    const season = SEASONS[time?.season] || SEASONS.spring;
    const target = WEATHERS[time?.weather] || WEATHERS.sunny;
    const from = WEATHERS[this.weatherPrev] || target;
    const k = this.weatherMix ?? 1;
    const weather = this.skyBlend ??= {};
    weather.fogNear = mix(from.fogNear, target.fogNear, k);
    weather.fogFar = mix(from.fogFar, target.fogFar, k);
    weather.sun = mix(from.sun, target.sun, k);
    weather.hemi = mix(from.hemi, target.hemi, k);
    weather.exposure = mix(from.exposure, target.exposure, k);
    weather.stars = mix(from.stars, target.stars, k);
    setGray(this.scene.background, mood.flat.top, mood.gray * 0.5);
    if (this.skyDome) {
      this.skyDome.position.copy(this.camera.position);
      const uniforms = this.skyDome.material.uniforms;
      setGray(uniforms.top.value, mood.flat.top, mood.gray * 0.5);
      setGray(uniforms.bottom.value, mood.flat.bottom, mood.gray * 0.45);
    }
    setGray(this.scene.fog.color, mood.flat.fog, mood.gray * 0.45);
    this.scene.fog.near = weather.fogNear;
    this.scene.fog.far = weather.fogFar;
    this.hemi.color.setHex(season.hemiSky);
    this.hemi.groundColor.setHex(season.hemiGround);
    this.hemi.intensity = mood.flat.hemi * weather.hemi;
    setGray(this.sun.color, mood.flat.sun, mood.gray * 0.3);
    this.sun.intensity = mix(0.3, 2.1, mood.day) * weather.sun;
    this.renderer.toneMappingExposure = weather.exposure * (0.92 + 0.08 * mood.day) * (this.userExposure ?? 1);
    if (this.terrain?.material) this.terrain.material.color.setHex(season.tint);
    this.stars.visible = mood.night > 0.18 && weather.stars > 0.02;
    if (this.stars.visible) {
      this.stars.material.opacity = Math.min(weather.stars, mood.starOpacity);
      this.stars.rotation.y += 0.0002;
    }
    const hour = (time?.secondsOfDay ?? 0) / 3600;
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
    const time = presentationTime(G);
    const frame = this.weatherFrame ??= { fallback: { cloud: 0, lightning: 0 } };
    frame.secondsOfDay = time?.secondsOfDay;
    frame.season = time?.season;
    frame.weather = time?.weather;
    frame.weatherAmount = time?.weatherAmount?.();
    const weather = frame.weather || 'sunny';
    const amount = frame.amount = frame.weatherAmount || frame.fallback;
    if (!frame.weatherAmount) {
      amount.rain = Number(weather === 'rain');
      amount.snow = Number(weather === 'snow');
      amount.wind = Number(weather === 'wind');
      amount.fog = Number(weather === 'fog');
    }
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
    const mood = daylightMood(frame);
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
    return frame;
  },
};
