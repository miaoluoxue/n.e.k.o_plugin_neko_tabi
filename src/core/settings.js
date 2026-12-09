// Player settings shared by the save file, the settings panel and the renderer.
export const SETTINGS_DEFAULTS = {
  timeScale: 1,
  hudOpacity: 1,
  autoFade: false,
  showMinimap: true,
  showHints: true,
  showLog: true,
  showCatPanel: true,
  showOwnerPanel: true,
  quality: 'high',
  autoQuality: false,
  language: 'zh-CN',
  shadows: true,
  look: 'soft',
  exposure: 1,
  postAO: true,
  postShafts: true,
  pixelRatio: 'auto',
  bloom: true,
  fov: 60,
  showFps: false,
  master: 0.8,
  music: 0.55,
  sfx: 0.85,
  ambience: 0.7,
  mute: false,
};

export function settingsOf(G) {
  const raw = G?.state?.settings;
  const merged = { ...SETTINGS_DEFAULTS, ...(raw && typeof raw === 'object' ? raw : {}) };
  merged.language = ['zh-CN', 'en'].includes(merged.language) ? merged.language : 'zh-CN';
  if (G?.state) G.state.settings = merged;
  return merged;
}
