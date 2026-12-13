// Esc settings panel: display, picture and game options.
import { mountSaveTransfer } from './save-transfer.js';
import { SETTINGS_DEFAULTS, settingsOf } from '../core/settings.js';

const QUALITY = {
  low: { pixelRatio: 0.8, shadowSize: 1024, bloom: false, viewDist: 1100 },
  med: { pixelRatio: 1, shadowSize: 2048, bloom: true, viewDist: 1600 },
  high: { pixelRatio: 1.25, shadowSize: 2048, bloom: true, viewDist: 2400 },
};

export function applySettings(G) {
  const s = settingsOf(G);
  const hud = document.getElementById('hud');
  if (hud) {
    hud.style.setProperty('--hud-opacity', String(s.hudOpacity));
    if (!s.autoFade) hud.classList.remove('rest');
  }
  for (const [selector, key] of [['.cat', 'showCatPanel'], ['.owner', 'showOwnerPanel']]) {
    const node = document.querySelector(selector);
    if (node) node.hidden = !s[key];
  }
  const map = document.getElementById('map');
  if (map) map.hidden = !s.showMinimap;
  const hint = document.getElementById('hint');
  if (hint) hint.style.display = s.showHints ? '' : 'none';
  const fps = document.getElementById('fps');
  if (fps) fps.hidden = !s.showFps;
  if (G.time) G.time.scale = Number(s.timeScale) || 1;
  G.autoQuality?.configure?.(s);
  G.world3d?.applySettings?.(G);
  G.audio?.applySettings?.();
  G.events?.emit?.('settings:applied', s);
}

export function qualityPreset(name) {
  return QUALITY[name] || QUALITY.high;
}

export function renderSettings(G, root, onChange) {
  const s = settingsOf(G);
  const active = root.dataset.section || 'display';
  root.textContent = '';
  const tabs = document.createElement('div');
  tabs.className = 'settings-tabs'; tabs.setAttribute('role', 'tablist');
  root.append(tabs);
  const sections = [];
  const choose = (key) => {
    root.dataset.section = key;
    for (const item of sections) {
      const selected = item.key === key;
      item.box.hidden = !selected;
      item.tab.setAttribute('aria-selected', String(selected));
      item.tab.tabIndex = 0;
    }
  };

  const change = (key, value) => {
    s[key] = value;
    G.state.settings = s;
    if (key === 'language') {
      G.localeChange?.(value);
      onChange?.();
      return;
    }
    applySettings(G);
    onChange?.();
  };

  const section = (titleKey) => {
    const box = document.createElement('section');
    box.className = 'settings-sec';
    const head = document.createElement('h3');
    head.textContent = G.t(titleKey);
    box.append(head);
    const key = titleKey.split('.').pop();
    box.id = `settings-section-${key}`; box.setAttribute('role', 'tabpanel');
    const tab = document.createElement('button'); tab.type = 'button';
    tab.id = `settings-tab-${key}`; tab.textContent = G.t(titleKey);
    tab.setAttribute('role', 'tab'); tab.setAttribute('aria-controls', box.id);
    box.setAttribute('aria-labelledby', tab.id);
    tab.addEventListener('click', () => choose(key));
    tab.addEventListener('keydown', (e) => {
      const index = sections.findIndex((item) => item.key === key);
      const next = e.key === 'ArrowRight' ? (index + 1) % sections.length : e.key === 'ArrowLeft' ? (index + sections.length - 1) % sections.length : e.key === 'Home' ? 0 : e.key === 'End' ? sections.length - 1 : -1;
      if (next < 0) return;
      e.preventDefault(); choose(sections[next].key); sections[next].tab.focus();
    });
    sections.push({ key, box, tab }); tabs.append(tab); root.append(box);
    return box;
  };

  const row = (parent, labelKey, control) => {
    const line = document.createElement('label');
    line.className = 'settings-row';
    const text = document.createElement('span');
    text.textContent = G.t(labelKey);
    line.append(text, control);
    parent.append(line);
    return line;
  };

  const checkbox = (key) => {
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.checked = !!s[key];
    input.addEventListener('change', () => change(key, input.checked));
    return input;
  };

  const select = (key, options) => {
    const el = document.createElement('select');
    for (const opt of options) {
      const node = document.createElement('option');
      node.value = String(opt.value);
      node.textContent = G.t(opt.label);
      if (String(s[key]) === String(opt.value)) node.selected = true;
      el.append(node);
    }
    el.addEventListener('change', () => change(key, el.value));
    return el;
  };

  const range = (key, min, max, step, format) => {
    const wrap = document.createElement('span');
    wrap.className = 'settings-range';
    const input = document.createElement('input');
    input.type = 'range';
    input.min = String(min);
    input.max = String(max);
    input.step = String(step);
    input.value = String(s[key]);
    const value = document.createElement('b');
    value.textContent = format(Number(s[key]));
    input.addEventListener('input', () => {
      const v = Number(input.value);
      value.textContent = format(v);
      change(key, v);
    });
    wrap.append(input, value);
    return wrap;
  };

  const display = section('settings.display');
  row(display, 'settings.hudOpacity', range('hudOpacity', 0.4, 1, 0.05, (v) => `${Math.round(v * 100)}%`));
  row(display, 'settings.autoFade', checkbox('autoFade'));
  row(display, 'settings.minimap', checkbox('showMinimap'));
  row(display, 'settings.hints', checkbox('showHints'));
  row(display, 'settings.catPanel', checkbox('showCatPanel'));
  row(display, 'settings.ownerPanel', checkbox('showOwnerPanel'));

  const audio = section('settings.audio');
  row(audio, 'settings.mute', checkbox('mute'));
  row(audio, 'settings.master', range('master', 0, 1, 0.05, (v) => `${Math.round(v * 100)}%`));
  row(audio, 'settings.music', range('music', 0, 1, 0.05, (v) => `${Math.round(v * 100)}%`));
  row(audio, 'settings.sfx', range('sfx', 0, 1, 0.05, (v) => `${Math.round(v * 100)}%`));
  row(audio, 'settings.ambience', range('ambience', 0, 1, 0.05, (v) => `${Math.round(v * 100)}%`));

  const picture = section('settings.picture');
  row(picture, 'settings.quality', select('quality', [
    { value: 'low', label: 'settings.quality.low' },
    { value: 'med', label: 'settings.quality.med' },
    { value: 'high', label: 'settings.quality.high' },
  ]));
  row(picture, 'settings.autoQuality', checkbox('autoQuality'));
  row(picture, 'settings.shadows', checkbox('shadows'));
  row(picture, 'settings.look', select('look', [
    { value: 'soft', label: 'settings.look.soft' },
    { value: 'vivid', label: 'settings.look.vivid' },
  ]));
  row(picture, 'settings.exposure', range('exposure', 0.8, 1.2, 0.05, (v) => `${Math.round(v * 100)}%`));
  row(picture, 'settings.ao', checkbox('postAO'));
  row(picture, 'settings.shafts', checkbox('postShafts'));
  row(picture, 'settings.pixelRatio', select('pixelRatio', [
    { value: 'auto', label: 'settings.pixelRatio.auto' },
    { value: '1', label: 'settings.pixelRatio.1' },
    { value: '1.25', label: 'settings.pixelRatio.1.25' },
    { value: '1.5', label: 'settings.pixelRatio.1.5' },
  ]));
  row(picture, 'settings.bloom', checkbox('bloom'));
  row(picture, 'settings.fov', range('fov', 45, 75, 1, (v) => `${Math.round(v)}°`));

  const game = section('settings.game');
  row(game, 'settings.timeScale', select('timeScale', [
    { value: '0.5', label: 'settings.timeScale.half' },
    { value: '1', label: 'settings.timeScale.one' },
    { value: '2', label: 'settings.timeScale.two' },
    { value: '4', label: 'settings.timeScale.four' },
  ]));
  row(game, 'settings.fps', checkbox('showFps'));
  row(game, 'settings.language', select('language', [
    { value: 'zh-CN', label: 'settings.language.zh-CN' },
    { value: 'en', label: 'settings.language.en' },
  ]));

  mountSaveTransfer(G, game);
  choose(sections.some((item) => item.key === active) ? active : 'display');
  const reset = document.createElement('button');
  reset.className = 'settings-reset';
  reset.textContent = G.t('settings.reset');
  reset.addEventListener('click', () => {
    Object.assign(s, SETTINGS_DEFAULTS);
    G.state.settings = s;
    applySettings(G);
    G.localeChange?.(s.language);
    onChange?.();
    renderSettings(G, root, onChange);
  });
  root.append(reset);
}
