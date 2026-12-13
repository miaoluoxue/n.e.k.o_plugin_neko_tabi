// Local game file and recovery controls for the Game settings section.
import { currentGame, MAX_BYTES, parseGame, readSlot, replaceGame, storeSlot, TransferError } from '../core/save-transfer.js';

function download(text, slot) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  link.download = `nekotabi-${slot}-${Date.now()}.json`;
  try { link.click(); } finally { setTimeout(() => URL.revokeObjectURL(link.href), 30000); }
}

export function mountSaveTransfer(G, parent) {
  const t = (id, args) => G.t(`transfer.${id}`, args);
  const rows = document.createElement('div');
  const status = document.createElement('p');
  status.setAttribute('role', 'status');
  status.style.fontSize = '13px';
  const file = document.createElement('input');
  file.type = 'file'; file.accept = '.json,application/json'; file.hidden = true;
  parent.append(rows, file, status);

  function fail(error, fallback = 'storage') {
    status.textContent = t(error instanceof TransferError ? error.message : fallback);
  }

  function load(text, source) {
    const done = replaceGame(G, text, save => window.confirm(t('confirm', { source: t(source), day: save.time.day })));
    if (!done) return;
    status.textContent = t('reload');
    try { window.location.reload(); } catch { /* Manual refresh remains available. */ }
  }

  file.addEventListener('change', async () => {
    const selected = file.files?.[0];
    file.value = '';
    if (!selected) return;
    if (selected.size > MAX_BYTES) return fail(new TransferError('large'));
    let text;
    try { text = await selected.text(); } catch (error) { return fail(error, 'read'); }
    if (!rows.isConnected || !G.settingsOpen || parent.hidden) return;
    status.textContent = '';
    try { load(text, 'file'); } catch (error) { fail(error); }
  });

  function row(label) {
    const line = document.createElement('div');
    line.className = 'settings-row'; line.style.flexWrap = 'wrap';
    line.setAttribute('role', 'group'); line.setAttribute('aria-label', label);
    const name = document.createElement('strong'); name.textContent = label;
    const actions = document.createElement('div');
    Object.assign(actions.style, { display: 'flex', flexWrap: 'wrap', gap: '5px' });
    line.append(name, actions); rows.append(line);
    return (id, run) => {
      const button = document.createElement('button');
      button.type = 'button'; button.textContent = t(id);
      button.addEventListener('click', () => {
        if (G.resetting) return;
        status.textContent = '';
        try { run(); } catch (error) { fail(error, id === 'export' ? 'download' : 'storage'); }
      });
      actions.append(button);
    };
  }

  function render() {
    rows.textContent = '';
    const main = row(t('current'));
    main('export', () => download(currentGame(G), 'current'));
    main('import', () => file.click());
    for (const slot of ['second', 'backup']) {
      let text;
      try { text = readSlot(slot); } catch (error) { return fail(error); }
      let summary = t('empty');
      let valid = false;
      if (text !== null) {
        try {
          summary = t('day', { day: parseGame(text).time.day });
          valid = true;
        } catch { summary = t('damaged'); }
      }
      const action = row(`${t(slot)} · ${summary}`);
      const unchanged = () => {
        if (readSlot(slot) === text) return true;
        render(); status.textContent = t('changed'); return false;
      };
      if (slot === 'second') action('save', () => {
        if (!unchanged() || (text !== null && !window.confirm(t('overwrite')))) return;
        storeSlot(slot, currentGame(G)); render(); status.textContent = t('saved');
      });
      if (text === null) continue;
      if (valid) action(slot === 'backup' ? 'restore' : 'load', () => { if (unchanged()) load(text, slot); });
      action('export', () => download(text, slot));
      action('delete', () => {
        if (!unchanged() || !window.confirm(t('remove', { slot: t(slot) }))) return;
        storeSlot(slot, null); render(); status.textContent = t('deleted');
      });
    }
  }
  render();
}
