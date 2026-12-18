// Shared terrain, waterways and place labels for Nekotabi's integrated Four Realms world.
import lakes from '../../data/world/lakes.json' with { type: 'json' };

export { lakes };
const waterBodies = Object.values(lakes);
export const expanded = true;
export const realmBounds = { x0: -7350, z0: -7350, x1: 7350, z1: 7350 };

const streamLines = [
  [[-2140,-2080],[-1920,-1360],[-1750,-1130],[-1590,-827],[-1400,-686],[-1130,-520],[-946,-201],[-670,-88],[-490,-174],[-302,-110],[-220,45],[-126,298],[35,550],[201,650],[535,629],[786,460],[1020,152],[1310,52],[1410,-170],[1600,-230],[1910,-510],[2260,-580]],
  [[139,645],[79,904],[-125,1080],[-298,1370],[-350,1690]],
  [[1056,161],[1168,341],[1190,599],[1400,976],[1510,1300]],
  [[-392,-1110],[-213,-881],[-347,-564],[-301,-107]],
];

export function loadRealms(data, bytes) {
  if (bytes.byteLength !== 1471 * 1471 * 2) throw new Error('realms.i16: invalid terrain size');
  Object.assign(data, {id:'nekotabi-four-realms', bounds:{ ...realmBounds }, width:1471,height:1471,step:10,minHeight:-133,maxHeight:883});
  return Float32Array.from(new Int16Array(bytes), v => v / 16);
}

export function riverDist(x,z) {
  let best=Infinity;
  for(const line of streamLines) for(let i=1;i<line.length;i++) {
    const [ax,az]=line[i-1], [bx,bz]=line[i], dx=bx-ax,dz=bz-az;
    const t=Math.max(0,Math.min(1,((x-ax)*dx+(z-az)*dz)/(dx*dx+dz*dz)));
    best=Math.min(best,Math.hypot(x-ax-t*dx,z-az-t*dz));
  }
  return best;
}

export function waterLevel(x,z) {
  for (let i = 0; i < waterBodies.length; i++) {
    const lake = waterBodies[i];
    if (Math.abs(x - lake.x) <= lake.hw && Math.abs(z - lake.z) <= lake.hd) return lake.level;
  }
  return 0;
}
