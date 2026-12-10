// Short bounded gathering feedback, independent of the main UI panels.
import { getActor } from '../core/actors.js';

export function createPickupToast(G, parent = document.body) {
  const el = document.createElement('div');
  el.className = 'pickup-toast';
  el.setAttribute('role', 'status');
  el.setAttribute('aria-live', 'polite');
  el.hidden = true;
  parent.appendChild(el);
  let remaining = 0;
  let items = [];
  const hidden = () => G.photoOpen || G.titleOpen || G.world3d?.cutaway?.active || G.interior?.cutaway?.active || (getActor(G, 'owner')?.space ?? 'world') !== 'world';
  function clear() {
    remaining = 0;
    items = [];
    el.textContent = '';
    el.hidden = true;
  }
  function render() {
    if (!items.length || hidden()) { clear(); return; }
    const list = items.map(({ item, n }) => G.t('gather.item', { name: G.city?.item?.(item)?.name || item, n })).join(G.t('gather.sep'));
    el.textContent = G.t('gather.toast', { list });
    el.hidden = false;
  }
  const off = G.events?.on?.('gather:picked', (event) => {
    clear();
    if (hidden()) return;
    const merged = new Map();
    for (const row of event?.items || []) {
      if (typeof row.item !== 'string' || !Number.isFinite(row.n) || row.n <= 0) continue;
      if (!merged.has(row.item) && merged.size >= 12) continue;
      merged.set(row.item, Math.min(9999, (merged.get(row.item) || 0) + Math.floor(row.n)));
    }
    items = Array.from(merged, ([item, n]) => ({ item, n }));
    remaining = 3;
    render();
  });
  const offPhoto = G.events?.on?.('photo:opened', clear);
  return {
    update(dt) {
      if (!remaining) return;
      remaining -= Math.max(0, Number(dt) || 0);
      if (remaining <= 0 || hidden()) clear();
    },
    refreshLocale: render,
    dispose() { off?.(); offPhoto?.(); clear(); el.remove(); },
  };
}
