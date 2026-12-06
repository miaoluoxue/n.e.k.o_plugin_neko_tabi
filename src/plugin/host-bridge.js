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
      const type = action?.type;
      const run = (name, payload = {}) => G.commands?.run(name, payload) ?? { ok: false, reason: 'no command bus' };
      switch (type) {
        case 'mode.set':
          return run('mode.set', { mode: action.mode });
        case 'catgirl.request': {
          const res = await run('catgirl.request', { activity: action.activity });
          G.log(G.t('log.request', { reply: res.reply || G.t('reply.notReady') }));
          if (res.ok) reportHostEvent('together', `主人邀请猫娘：${action.activity}`);
          return res;
        }
        case 'catgirl.guide': {
          const res = await run('catgirl.guide');
          G.log(G.t('log.request', { reply: res.reply || G.t('reply.guideNone') }));
          if (res.ok) reportHostEvent('catgirl_guide', `猫娘带路：${res.reply}`);
          return res;
        }
        case 'homestead.pack': {
          const res = await run('homestead.pack');
          if (res.ok) reportHostEvent('homestead_pack', '主人打包了小屋');
          return res;
        }
        case 'homestead.unpack': {
          const res = await run('homestead.unpack');
          if (res.ok) {
            const flags = G.world?.flags || (G.world ? (G.world.flags = {}) : {});
            if (flags.first_home) reportHostEvent('homestead_unpack', '主人重新展开了小屋');
            else {
              flags.first_home = true;
              reportHostEvent('first_home', '主人和猫娘第一次把小屋展开在新的地方');
            }
          }
          return res;
        }
        case 'teleport.unlock': {
          const res = await run('teleport.unlock', { id: action.id });
          const node = G.teleport?.nodes?.find((n) => n.id === action.id);
          if (res.ok) reportHostEvent('teleport_unlock', `点亮了传送法阵：${node?.name || action.id}`);
          return res;
        }
        case 'teleport.use': {
          const res = await run('teleport.use', { id: action.id });
          const node = G.teleport?.nodes?.find((n) => n.id === action.id);
          if (res.ok) reportHostEvent('teleport_use', `传送到：${node?.name || action.id}`);
          return res;
        }
        case 'save':
          return run('save');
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
