// Mock host bridge for local development.
import { captureState, writeSave } from '../core/save.js';
import { reportHostEvent } from './host-events.js';

export function createMockHost(G) {
  const listeners = new Set();
  G.events.on('log', (event) => listeners.forEach((fn) => fn(event)));
  return {
    async init() { return this.getSnapshot(); },

    getSnapshot() {
      return {
        mode: G.mode,
        time: G.time?.snapshot?.(),
        catgirl: G.catgirl?.snapshot?.(),
        player: G.player?.snapshot?.(),
        homestead: G.homestead?.snapshot?.(),
        economy: G.economy?.snapshot?.(),
      };
    },

    async dispatch(action) {
      switch (action?.type) {
        case 'mode.set':
          G.modes?.set(action.mode);
          return { ok: true };
        case 'catgirl.request': {
          const res = G.catgirl?.request(G, action.activity) || { ok: false, reply: G.t('reply.notReady') };
          G.log(G.t('log.request', { reply: res.reply }));
          if (res.ok) reportHostEvent('together', `主人邀请猫娘：${action.activity}`);
          return res;
        }
        case 'catgirl.guide': {
          const res = G.catgirl?.guide?.(G) || { ok: false, reply: G.t('reply.guideNone') };
          G.log(G.t('log.request', { reply: res.reply }));
          if (res.ok) reportHostEvent('catgirl_guide', `猫娘带路：${res.reply}`);
          return res;
        }
        case 'homestead.pack':
          G.homestead?.pack(G);
          reportHostEvent('homestead_pack', '主人打包了小屋');
          return { ok: true };
        case 'homestead.unpack': {
          const p = G.mode === 'avatar' ? G.player?.pos : null;
          const res = p
            ? G.homestead?.unpack?.(G, p.x, p.z)
            : G.homestead?.unpack?.(G);
          if (res?.ok) {
            const flags = G.world?.flags || (G.world ? (G.world.flags = {}) : {});
            if (flags.first_home) reportHostEvent('homestead_unpack', '主人重新展开了小屋');
            else {
              flags.first_home = true;
              reportHostEvent('first_home', '主人和猫娘第一次把小屋展开在新的地方');
            }
          }
          return res || { ok: false };
        }
        case 'teleport.unlock': {
          const ok = G.teleport?.unlock(G, action.id) ?? false;
          const node = G.teleport?.nodes?.find((n) => n.id === action.id);
          if (ok) reportHostEvent('teleport_unlock', `点亮了传送法阵：${node?.name || action.id}`);
          return { ok };
        }
        case 'teleport.use': {
          const ok = G.teleport?.use(G, action.id) ?? false;
          const node = G.teleport?.nodes?.find((n) => n.id === action.id);
          if (ok) reportHostEvent('teleport_use', `传送到：${node?.name || action.id}`);
          return { ok };
        }
        case 'save': {
          const state = captureState(G);
          G.state = state;
          return { ok: writeSave(state) };
        }
        default:
          return { ok: false, error: 'unknown action' };
      }
    },

    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },

    async save() {
      const state = captureState(G);
      G.state = state;
      return writeSave(state);
    },
  };
}
