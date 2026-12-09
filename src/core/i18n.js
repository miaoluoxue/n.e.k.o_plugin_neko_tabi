// Locale loading, Chinese fallback and live display-field bindings.
export const LANGUAGES = ['zh-CN', 'en'];
const requests = new WeakMap();
export const languageOf = (value) => LANGUAGES.includes(value) ? value : 'zh-CN';

export function translate(data, fallback, key, params = {}) {
  return String(data[key] ?? fallback[key] ?? key).replace(/\{(\w+)\}/g, (_, name) => String(params[name] ?? `{${name}}`));
}

export function localizeRecords(G, records, group) {
  for (const record of records || []) {
    for (const field of ['name', 'desc']) {
      const source = record[field];
      if (typeof source !== 'string') continue;
      const key = `data.${group}.${record.id}.${field}`;
      Object.defineProperty(record, field, { enumerable: true, configurable: true, get: () => G.localeData?.[key] ?? G.localeFallback?.[key] ?? source });
    }
  }
  return records;
}

export function refreshLocale(G, doc = globalThis.document) {
  if (doc) {
    doc.documentElement.lang = G.locale;
    doc.title = G.t('title');
    for (const el of doc.querySelectorAll('[data-i18n]')) el.textContent = G.t(el.dataset.i18n);
  }
  G.ui?.refreshLocale?.();
  G.events?.emit?.('locale:changed', { language: G.locale });
}

export async function loadLocale(G, lang = G.state?.settings?.language, fetcher = globalThis.fetch) {
  let language = languageOf(lang);
  const token = {};
  requests.set(G, token);
  const read = async (name) => {
    const res = await fetcher(`locales/${name}.json`);
    if (!res.ok) throw new Error(`locale ${name}: ${res.status}`);
    return res.json();
  };
  const fallback = G.localeFallback || await read('zh-CN');
  let data = fallback;
  if (language !== 'zh-CN') {
    try { data = await read(language); }
    catch (err) {
      language = 'zh-CN';
      G.reportError?.('locale:fallback', err);
    }
  }
  if (requests.get(G) !== token) return false;
  G.localeFallback = fallback;
  G.locale = language;
  G.localeData = data;
  G.t = (key, params) => translate(G.localeData, fallback, key, params);
  if (G.state?.settings) G.state.settings.language = language;
  refreshLocale(G);
  return true;
}
