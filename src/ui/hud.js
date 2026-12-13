// HUD status, journal log and periodic UI updates.
import { reportHostEvent } from '../plugin/host-events.js';

export function wishProgress(G) {
  const cat = G.catgirl;
  if (!cat?.wishes?.length || !G.economy) return '';
  const lines = [];
  for (const id of cat.wishes) {
    const wish = cat.wishPool?.find(w => w.id === id);
    if (!wish) continue;
    const name = cat.wishName(G, id);
    if (wish.kind !== 'place') { lines.push(G.t(wish.text || `idea.wish.${id}`, { name })); continue; }
    const item = G.city.item(id);
    if (!item) continue;
    const gap = item.price - G.economy.allowance;
    const key = G.economy.parcel === id ? 'return' : G.homestead?.stockCount?.(id) ? 'place' : gap > 0 ? 'gap' : 'ready';
    lines.push(G.t(`income.${key}`, { name, gap }));
  }
  return lines.join(' · ');
}

export const hudMethods = {
  addLog(text) {
    if (!this.el?.log) return;
    const li = document.createElement('li');
    li.textContent = text;
    this.el.log.prepend(li);
    while (this.el.log.children.length > 12) this.el.log.lastElementChild.remove();
  },

  applySeasonWash(G) {
    const season = G.time?.season || 'spring';
    if (this._washSeason === season) return;
    this._washSeason = season;
    const el = document.getElementById('season-wash');
    if (!el) return;
    const color = { spring: '#ffd5e3', summer: '#fff1b0', autumn: '#ffb36b', winter: '#cfe4ff' }[season] || '#ffd5e3';
    el.style.background = color;
    el.style.opacity = season === 'winter' ? '.14' : '.1';
  },

  showWishHome(id) {
    this.homeItem = id;
    this.bedHomeLeft = 9;
  },

  update(G, dt) {
    if (this.bedHomeLeft > 0) {
      const el = document.getElementById('bed-home');
      const paused = G.photoOpen || G.titleOpen || G.shopOpen || G.bagOpen || G.journalOpen || G.settingsOpen || G.mapOpen;
      if (!paused) this.bedHomeLeft -= dt;
      if (el) {
        el.hidden = paused || this.bedHomeLeft <= 0;
        if (!el.hidden && (el.lang !== G.locale || el.dataset.item !== this.homeItem)) {
          el.textContent = G.t('log.catgirlReply', { reply: G.t('life.wishHome', { name: G.city.item(this.homeItem)?.name }) });
          el.dataset.item = this.homeItem;
          el.lang = G.locale;
        }
      }
    }
    this.pickupToast?.update?.(dt);
    this.worldmap?.update?.(dt);
    const settings = G.state?.settings || {};
    this.applySeasonWash(G);
    this.idle = (this.idle || 0) + dt;
    const hud = document.getElementById('hud');
    if (settings.autoFade && !G.settingsOpen && !G.titleOpen && !G.shopOpen && !G.bagOpen && !G.journalOpen && !G.radialOpen && !G.mapOpen) {
      if (this.idle > 6) hud?.classList.add('rest');
    } else {
      hud?.classList.remove('rest');
    }
    this.fpsAcc = (this.fpsAcc || 0) + dt;
    this.fpsFrames = (this.fpsFrames || 0) + 1;
    if (this.fpsAcc >= 0.5) {
      const fps = Math.round(this.fpsFrames / this.fpsAcc);
      if (this.el?.fps) this.el.fps.textContent = String(fps);
      this.fpsAcc = 0;
      this.fpsFrames = 0;
    }
    this.mapAcc = (this.mapAcc || 0) + dt;
    if (this.mapAcc >= 0.08) {
      this.mapAcc = 0;
      this.renderMap();
    }
    this.acc = Math.max(0, this.acc + dt);
    if (this.acc < 0.15) return;
    this.acc = 0;
    this.spellbar?.update?.();
    if (!this.el?.clock) return;
    this.updateCoins();
    const t = G.time;
    if (this.el.weatherIcon && this._weatherIcon !== t.weather) {
      this._weatherIcon = t.weather;
      const icon = t.weather === 'sunny' ? 'sun' : (t.weather === 'rain' || t.weather === 'drizzle') ? 'cloud-rain' : t.weather === 'storm' ? 'cloud-storm' : t.weather === 'wind' ? 'wind' : (t.weather === 'snow' || t.weather === 'blizzard') ? 'snowflake' : t.weather === 'fog' ? 'mist' : 'cloud';
      this.el.weatherIcon.src = `assets/ui/icons/tabler/${icon}.svg`;
    }
    this.el.clock.textContent = `${G.t('hud.date', { season: G.t(`season.${t.season}`), day: t.seasonDay })} · ${G.t(`band.${t.band}`)} ${t.clock()}`;
    this.el.weather.textContent = G.t(`weather.${t.weather}`)
      + (t.nextWeather && t.nextWeather !== t.weather ? ` · ${G.t('weather.next', { name: G.t(`weather.${t.nextWeather}`) })}` : '');
    this.el.modeLabel.textContent = G.t(`mode.${G.mode}`);
    const a = G.catgirl?.activity;
    const shift = G.catgirl?.cafeShift;
    const progress = this.el.wishProgress;
    if (progress) {
      const line = wishProgress(G);
      progress.hidden = !line;
      if (progress.textContent !== line) progress.textContent = line;
    }
    this.el.catActivity.textContent = shift ? G.t(shift.phase === 'walk' ? 'cafe.leaving' : `cafe.${shift.phase}`, { name: shift.dish ? G.t(`dessert.${shift.dish}`) : '' }) : a ? a.name : '--';
    const n = G.catgirl?.needs;
    if (this.el.hud) {
      const state = G.mode === 'observation' ? 'observation' : G.player?.flying ? 'fly' : 'walk';
      if (this.el.hud.dataset.state !== state) this.el.hud.dataset.state = state;
    }
    for (let i = 0; i < (this.needViews?.length || 0); i++) {
      const view = this.needViews[i], value = Math.round(Math.max(0, Math.min(100, Number(n?.[view.key]) || 0)));
      if (view.fill) {
        view.fill.style.width = `${value}%`;
        view.fill.classList.toggle('low', value < 25);
      }
      if (view.value) view.value.textContent = n ? String(value) : '--';
    }
    this.el.catNeeds.textContent = n
      ? G.t('hud.needsValue', { hunger: Math.round(n.hunger), energy: Math.round(n.energy), mood: Math.round(n.mood) })
      : '--';
    if (this.el.catRel) {
      const rel = G.catgirl?.relationship?.intimacy ?? 0;
      const stage = G.catgirl?.relationshipStage?.() ?? 0;
      this.el.catRel.textContent = `${G.t(`rel.${stage}`)} · ${Math.round(rel)}`;
      if (this._relStage === undefined) this._relStage = stage;
      else if (stage > this._relStage) {
        this._relStage = stage;
        reportHostEvent('relationship_stage', `和猫娘的关系进入：${G.t(`rel.${stage}`)}`);
      } else if (stage < this._relStage) {
        this._relStage = stage;
      }
    }
    if (this.el.catExplore) {
      const total = G.world?.discoveries?.length ?? 0;
      const found = G.world?.discovered?.size ?? 0;
      this.el.catExplore.textContent = total ? `${found} / ${total}` : '--';
    }
    const p = G.player?.pos;
    this.el.owner.textContent = G.mode === 'avatar' && p
      ? `${p.x.toFixed(0)}, ${p.z.toFixed(0)}${G.player.flying ? ` · ${G.t('hud.flying')}` : ''}`
      : G.t('hud.invisible');
    this.el.obs?.classList.toggle('on', G.mode === 'observation');
    this.el.ava?.classList.toggle('on', G.mode === 'avatar');
    const inHome = G.mode === 'avatar' && !G.player?.flying && G.interior?.cutaway?.active;
    const hintKey = G.buildOpen ? 'hint.build'
      : G.mode === 'avatar' ? (G.player?.flying ? 'hint.fly' : (inHome ? 'hint.home' : 'hint.avatar')) : 'hint.observation';
    if (this.el.hint) this.el.hint.textContent = G.t(hintKey);
    const packed = G.homestead?.packed !== false;
    if (this.el.pack) this.el.pack.hidden = packed;
    if (this.el.unpack) this.el.unpack.hidden = !packed;
    const prompt = (G.buildOpen ? G.furniture?.prompt : G.interact?.prompt) || '';
    if (this.el.prompt) {
      this.el.prompt.textContent = prompt;
      this.el.prompt.classList.toggle('on', !!prompt);
    }
    const idea = G.catgirl?.idea;
    if (this.el.idea) {
      this.el.idea.hidden = !idea;
      if (idea && this.el.ideaText) this.el.ideaText.textContent = G.t(idea.text, idea.params);
    }
    const focus = G.mode === 'avatar' ? G.player?.pos : G.companion?.pos;
    if (focus && this.el.place) {
      // Inside the cabin the chip names the floor and room instead of the region.
      const where = G.interior?.locate?.(focus.x, focus.y ?? 0, focus.z);
      if (where?.space === 'home') {
        this.el.place.textContent = G.t('hud.room', { floor: where.floor || '', room: G.t(`room.${where.room || 'none'}`) });
      } else {
        const region = G.world?.regionAt?.(focus.x, focus.z);
        this.el.place.textContent = region?.name || G.t('hud.wilds');
      }
    }
    if (this.el.modeChip) this.el.modeChip.textContent = G.t(G.mode === 'observation' ? 'mode.observation' : G.player?.flying ? 'hud.flying' : 'hud.walk');
    if (this.el.speedChip) this.el.speedChip.textContent = G.t('hud.speed', { n: Math.round(G.world3d?.playerSpeed || 0) });
    if (this.el.altChip && focus) {
      const alt = focus.y - (G.world?.heightAt?.(focus.x, focus.z) ?? 0);
      const flying = G.mode === 'avatar' && G.player?.flying;
      const state = flying ? ` · ${G.t(`hud.flight.${G.player.flightState || 'hover'}`)}` : '';
      this.el.altChip.textContent = G.t('hud.altitude', { n: Math.round(alt) }) + state;
    }
  },
};
