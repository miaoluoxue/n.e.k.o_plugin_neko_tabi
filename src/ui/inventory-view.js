// Renders the compact inventory grid, filters and selected item actions against real stock.
import { uiIcon } from './icons.js';
import { itemThumbnail } from './item-thumbnail.js';

const ICONS = { food: 'bowl', gift: 'gift', seed: 'plant', material: 'package', furniture: 'home', wallpaper: 'wallpaper' };

export function filterBagRows(rows, filter) {
  if (filter === 'furniture') return rows.filter((r) => r.kind === 'furniture' || r.kind === 'wallpaper');
  if (filter === 'items') return rows.filter((r) => r.kind !== 'furniture' && r.kind !== 'wallpaper');
  return rows;
}

function thumbnail(G, row) {
  const img = uiIcon(ICONS[row.kind] || 'package', 'item-thumb item-category');
  const model = row.kind === 'furniture' && G.furniture?.entry?.(row.id)?.model;
  if (model) itemThumbnail(model).then((url) => {
    if (url && img.isConnected) { img.src = url; img.classList.remove('item-category'); }
  });
  return img;
}

export function renderInventory(ui, G, rows) {
  const list = ui.el.bagList, tabs = document.getElementById('bag-filters'), detail = document.getElementById('bag-detail');
  if (!list || !tabs || !detail) return;
  const focused = document.activeElement;
  const focusItem = list.contains(focused) ? focused.dataset.item : null;
  const focusAction = detail.contains(focused) && focused.classList.contains('primary');
  list.textContent = ''; tabs.textContent = ''; detail.textContent = '';
  ui.bagFilter ||= rows.some((r) => r.kind === 'furniture' || r.kind === 'wallpaper') ? 'furniture' : 'all';
  const visible = filterBagRows(rows, ui.bagFilter);
  const picked = visible.find((r) => r.id === ui.bagSelected) || visible[0];
  ui.bagSelected = picked?.id || null;
  for (const key of ['all', 'furniture', 'items']) {
    const tab = document.createElement('button');
    tab.type = 'button'; tab.setAttribute('role', 'tab');
    tab.textContent = G.t(`ui.bag.${key}`);
    tab.setAttribute('aria-selected', String(key === ui.bagFilter));
    tab.addEventListener('click', () => {
      ui.bagFilter = key; ui.renderBag();
      document.querySelector(`#bag-filters [data-filter="${key}"]`)?.focus();
    });
    tab.dataset.filter = key;
    tab.addEventListener('keydown', (e) => {
      const keys = ['all', 'furniture', 'items'], index = keys.indexOf(key);
      const next = e.key === 'ArrowRight' ? (index + 1) % 3 : e.key === 'ArrowLeft' ? (index + 2) % 3 : -1;
      if (next < 0) return;
      e.preventDefault(); ui.bagFilter = keys[next]; ui.renderBag();
      document.querySelector(`#bag-filters [data-filter="${keys[next]}"]`)?.focus();
    });
    tabs.append(tab);
  }
  const buttons = new Map();
  function select(row) {
    ui.bagSelected = row.id;
    for (const [id, button] of buttons) button.setAttribute('aria-pressed', String(id === row.id));
    detail.textContent = '';
    const copy = document.createElement('div'), name = document.createElement('b'), desc = document.createElement('p');
    name.textContent = row.name;
    desc.textContent = row.desc || row.effect || G.t('ui.bag.stored');
    copy.append(name, desc);
    if (row.effect && row.desc) {
      const effect = document.createElement('p'); effect.className = 'bag-effect'; effect.textContent = row.effect; copy.append(effect);
    }
    if (row.kind === 'material' && row.sell > 0) {
      const price = document.createElement('p'); price.className = 'bag-sell'; price.textContent = G.t('bag.sellHint', { price: row.sell }); copy.append(price);
    }
    const actions = document.createElement('div'); actions.className = 'bag-detail-actions';
    const usable = ['furniture', 'wallpaper', 'food', 'gift'].includes(row.kind);
    if (usable) {
      const action = document.createElement('button');
      action.type = 'button'; action.className = 'primary';
      action.append(uiIcon('paw'), document.createTextNode(G.t(row.kind === 'furniture' ? 'bag.place' : row.kind === 'wallpaper' ? 'bag.paper' : row.kind === 'food' ? 'shop.feed' : 'shop.gift', { n: row.count })));
      action.addEventListener('click', async () => {
        action.disabled = true;
        try {
          const place = row.kind === 'furniture' || row.kind === 'wallpaper';
          detail.querySelector('.bag-status')?.remove();
          const result = await G.commands?.run(place ? 'furniture.build' : 'economy.use', place ? { open: true, id: row.id } : { id: row.id });
          if (result?.ok && place) { ui.closeBag(); return; }
          if (!result?.ok) {
            const message = G.t(place ? 'ui.bag.placeFailed' : 'bag.useFailed');
            const status = document.createElement('p'); status.className = 'bag-status'; status.setAttribute('role', 'status'); status.textContent = message;
            detail.append(status); G.log?.(message); return;
          }
          ui.renderBag(); ui.updateCoins();
        } finally { action.disabled = false; }
      });
      actions.append(action);
    }
    const close = document.createElement('button'); close.type = 'button'; close.className = 'bag-detail-close'; close.textContent = G.t('shop.close'); close.addEventListener('click', () => ui.closeBag());
    actions.append(close);
    const summary = document.createElement('div'); summary.className = 'bag-selection'; summary.append(thumbnail(G, row), copy);
    detail.append(summary, actions);
  }
  if (!visible.length) {
    const empty = document.createElement('li'); empty.className = 'bag-empty'; empty.textContent = G.t(rows.length ? 'ui.bag.emptyFilter' : 'bag.empty'); list.append(empty);
    if (focusItem || focusAction) ui.el.bagClose?.focus?.();
    return;
  }
  for (const row of visible) {
    const li = document.createElement('li'), button = document.createElement('button'), label = document.createElement('span'), count = document.createElement('small');
    li.className = 'bag-cell'; button.type = 'button'; button.dataset.item = row.id; button.title = row.name;
    button.setAttribute('aria-label', `${row.name} ${G.t('shop.owned', { n: row.count })}`);
    label.textContent = row.name; count.textContent = G.t('ui.bag.count', { n: row.count });
    button.append(thumbnail(G, row), label, count);
    button.addEventListener('click', () => select(row));
    button.addEventListener('keydown', (e) => {
      const index = visible.indexOf(row), step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowDown' ? 3 : e.key === 'ArrowUp' ? -3 : 0;
      if (!step) return;
      e.preventDefault();
      const next = visible[Math.max(0, Math.min(visible.length - 1, index + step))];
      buttons.get(next.id)?.focus(); select(next);
    });
    buttons.set(row.id, button); li.append(button); list.append(li);
  }
  select(picked);
  if (focusAction) (detail.querySelector('.primary') || buttons.get(picked.id))?.focus();
  else if (focusItem) (buttons.get(focusItem) || buttons.get(picked.id))?.focus();
}
