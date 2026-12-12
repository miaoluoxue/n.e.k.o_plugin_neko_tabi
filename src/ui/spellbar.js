// Spell hotbar: eight element slots, mana and charge feedback.
export function createSpellbar(G) {
  const bar = document.getElementById('spellbar');
  const wrap = document.getElementById('spell-slots');
  if (!bar || !wrap) return null;
  const nameEl = document.getElementById('spell-name');
  const manaFill = document.getElementById('spell-mana-fill');
  const manaText = document.getElementById('spell-mana-text');
  const chargeFill = document.getElementById('spell-charge-fill');
  const slots = new Map();
  wrap.innerHTML = '';
  for (const id of G.combat.order) {
    const spell = G.combat.spells[id];
    if (!spell) continue;
    const button = document.createElement('button');
    button.className = 'spell-slot';
    button.type = 'button';
    button.dataset.id = id;
    button.style.setProperty('--spell', spell.color);
    button.innerHTML = `<span class="spell-glyph">${spell.glyph || '✦'}</span><span class="spell-cd"></span><span class="spell-key"></span><span class="spell-bigcd"></span>`;
    button.addEventListener('click', (e) => {
      e.preventDefault();
      G.combat.select(G, id);
      G.audio?.play?.('ui_toggle', { volume: 0.3 });
    });
    wrap.appendChild(button);
    slots.set(id, {
      button,
      cd: button.querySelector('.spell-cd'),
      key: button.querySelector('.spell-key'),
      big: button.querySelector('.spell-bigcd'),
      name: G.t(`spell.${id}.name`),
      desc: G.t(`spell.${id}.desc`),
    });
  }
  wrap.querySelectorAll('.spell-slot').forEach((el, i) => {
    const key = el.querySelector('.spell-key');
    if (key) key.textContent = String(i + 1);
  });

  function update() {
    const visible = G.mode === 'avatar' && !G.titleOpen;
    bar.hidden = !visible;
    if (!visible) return;
    const combat = G.combat;
    for (const [id, slot] of slots) {
      const spell = combat.spells[id];
      const selected = combat.selected === id;
      slot.button.classList.toggle('on', selected);
      slot.button.setAttribute('aria-pressed', String(selected));
      slot.button.classList.toggle('low', combat.mana < (spell.small?.cost || 0));
      const left = combat.cooldownLeft(id, 'small');
      const total = Number(spell.small?.cooldown) || 0.4;
      slot.button.classList.toggle('cooling', left > 0.03);
      slot.cd.style.setProperty('--cd', String(Math.min(1, left / Math.max(0.05, total))));
      slot.cd.textContent = left > 0.03 ? left.toFixed(1) : '';
      slot.button.classList.toggle('big-cooling', combat.cooldownLeft(id, 'big') > 0.03);
      slot.button.title = `${slot.name} · ${slot.desc}\n${G.t('spell.hold', { name: G.t(`spell.${id}.big`) })}`;
    }
    const spell = combat.spells[combat.selected];
    if (nameEl) nameEl.textContent = spell ? G.t(`spell.${combat.selected}.name`) : '';
    const pct = Math.max(0, Math.min(1, combat.mana / Math.max(1, combat.manaMax)));
    if (manaFill) manaFill.style.width = `${(pct * 100).toFixed(1)}%`;
    if (manaText) manaText.textContent = `${Math.round(combat.mana)} / ${combat.manaMax}`;
    if (chargeFill) chargeFill.style.width = `${(combat.holding ? combat.charge : 0) * 100}%`;
    bar.classList.toggle('charging', !!combat.holding);
    bar.classList.toggle('ready', !!combat.chargeReady);
  }

  function refreshLocale() {
    for (const [id, slot] of slots) {
      slot.name = G.t(`spell.${id}.name`);
      slot.desc = G.t(`spell.${id}.desc`);
    }
    update();
  }
  update();
  return { update, slots, refreshLocale };
}
