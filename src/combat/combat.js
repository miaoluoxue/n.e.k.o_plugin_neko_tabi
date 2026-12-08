// Player attacks: data-driven casts, cooldowns and environment hit rewards.
const DEFAULT_ATTACKS = {
  talisman: {
    name: '灵符', element: 'sun', power: 0.35, speed: 24, life: 1.1,
    radius: 0.4, cooldown: 0.32, color: '#9fe8ff', heavy: false,
  },
};

export const combatSystem = {
  name: 'combat',
  attacks: DEFAULT_ATTACKS,
  cooldown: 0,

  async init(G) {
    try {
      const res = await fetch('data/combat/attacks.json');
      if (res.ok) this.attacks = { ...DEFAULT_ATTACKS, ...(await res.json()) };
    } catch { /* keep defaults */ }
    this.cooldown = 0;
    G.combat = this;
    G.commands?.register('combat.cast', (payload = {}) => this.cast(G, payload.id), { owner: 'combat' });
  },

  update(G, dt) {
    this.cooldown = Math.max(0, this.cooldown - dt);
  },

  cast(G, id = 'talisman') {
    if (this.cooldown > 0) return false;
    const attack = this.attacks[id];
    if (!attack) return false;
    if (G.mode !== 'avatar') return false;
    if (!G.world3d?.castAttack?.(G, attack)) return false;
    this.cooldown = Math.max(0.05, Number(attack.cooldown) || 0.3);
    return true;
  },

  onFelled(G, reactor, projectile) {
    if (!reactor || reactor._rewarded) return;
    reactor._rewarded = true;
    const height = Math.max(1, Number(reactor.height) || 0);
    const wood = Math.max(1, Math.min(5, Math.round(height / 4) + (Math.random() < 0.4 ? 1 : 0)));
    G.economy?.addItem?.('wood', wood);
    G.log?.(G.t('log.woodGained', { n: wood }));
    G.events?.emit?.('flora:felled', {
      x: reactor.pos?.x ?? 0, z: reactor.pos?.z ?? 0, wood,
      element: projectile?.element || 'sun',
    });
  },
};
