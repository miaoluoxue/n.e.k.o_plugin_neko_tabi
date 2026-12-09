// Boot the Nekotabi skeleton.
import { G } from '../core/game.js';
import { loadLocale } from '../core/i18n.js';
import { createAutoQuality } from '../core/auto-quality.js';
import { loadSystems } from '../core/systems.js';
import { startLoop } from '../core/loop.js';
import { captureState, loadSave, writeSave, consumeCorruptNotice } from '../core/save.js';
import { createCommands } from '../core/commands.js';
import { createInput } from '../core/input.js';
import { createMockHost } from '../plugin/host-bridge.js';
import { createModes } from './mode.js';
import { draw } from '../render/placeholder.js';
import { initTitle } from '../ui/title.js';
import { applyOffline } from '../catgirl/offline.js';
import { reportHostEvent } from '../plugin/host-events.js';
import { applySettings } from '../ui/settings.js';

let saveWarned = false;

function saveGame(game) {
  if (game.resetting) return false;
  const state = captureState(game);
  game.state = state;
  const ok = writeSave(state);
  if (!ok && !saveWarned) {
    saveWarned = true;
    game.log?.(game.t('log.saveFailed'));
  }
  return ok;
}

async function boot() {
  G.state = loadSave();
  G.autoQuality = createAutoQuality();
  G.autoQuality.configure(G.state.settings);
  await loadLocale(G, G.state.settings?.language || 'zh-CN');
  G.localeChange = async (language) => {
    try {
      if (await loadLocale(G, language)) {
        G.autoQuality?.configure?.(G.state.settings);
        G.saveNow?.();
      }
    } catch (err) {
      G.reportError?.('locale', err);
    }
  };
  document.title = G.t('title');
  G.input = createInput();
  G.commands = createCommands(G);
  await loadSystems(G);
  G.saveNow = () => saveGame(G);
  G.commands.register('save', () => ({ ok: saveGame(G) }), { owner: 'app' });
  applySettings(G);
  G.host = createMockHost(G);
  G.modes = createModes(G);
  G.commands.register('mode.set', ({ mode }) => {
    G.modes.set(mode);
    return { ok: true };
  }, { owner: 'app' });
  G.modes.set(G.state.mode || 'observation', true);
  G.log(G.t('log.ready'));
  if (consumeCorruptNotice()) G.log(G.t('log.saveBackedUp'));
  const offline = applyOffline(G);
  if (offline) {
    const names = (offline.activities || []).slice(0, 4)
      .map((item) => (item.count > 1 ? `${item.name}×${item.count}` : item.name))
      .join('、');
    reportHostEvent(
      'offline_return',
      `主人离开了${Math.max(1, Math.round(offline.seconds / 60))}分钟，猫娘这段时间：${names || '安静地待着'}`,
    );
  }
  G.time?.rebased?.();
  G.state.lastSeen = Date.now();
  G.events.on('catgirl:pet', () => reportHostEvent('pet', '主人在游戏里摸了摸猫娘'));
  G.events.on('catgirl:feed', ({ name }) => reportHostEvent('shared_meal', `主人喂猫娘吃了${name}`));
  G.events.on('catgirl:gift', ({ name }) => reportHostEvent('gift', `主人送给猫娘${name}`));
  G.events.on('catgirl:stage', ({ stage }) => {
    reportHostEvent('relationship_stage', `猫娘与主人的关系进入第${stage + 1}阶段`);
  });
  G.events.on('catgirl:ideaAccepted', ({ id }) => {
    reportHostEvent('together', `猫娘邀请主人一起${id}，主人答应了`);
  });
  G.events.on('world:discovered', ({ name, reward }) => {
    reportHostEvent('discovery', `猫娘和主人第一次来到${name}，获得${reward}星屑`);
  });
  G.events.on('world:discoveredAll', () => {
    reportHostEvent('achievement', '猫娘和主人走遍了大世界的所有地点');
  });

  const bootEl = document.getElementById('boot');
  const worldOk = !G.world3d || G.world3d.ready;
  if (bootEl && worldOk) {
    bootEl.classList.add('done');
    setTimeout(() => bootEl.remove(), 500);
  } else if (bootEl) {
    const status = document.getElementById('boot-status');
    if (status) status.textContent = G.t('log.renderFailed');
    bootEl.classList.remove('done');
  }

  startLoop(G, (game) => {
    if (game.world3d?.ready) game.world3d.render(game);
    else draw(game);
  });
  initTitle(G);
  setInterval(() => saveGame(G), 20000);
  window.addEventListener('beforeunload', () => saveGame(G));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') saveGame(G);
  });
  window.NEKOTABI = G;
}

boot().catch((err) => {
  console.error(err);
  const el = document.getElementById('boot-status') || document.getElementById('boot');
  if (!el) return;
  if (location.protocol === 'file:' && el.dataset.fallback) {
    el.textContent = el.dataset.fallback;
    return;
  }
  el.textContent = G.t('boot.failed', { message: err.message });
});
