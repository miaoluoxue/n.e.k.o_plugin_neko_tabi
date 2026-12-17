// Shared terrain, waterways and place labels for Nekotabi's integrated Four Realms world.
export const expanded = true;
export const realmGates = [
  { id:'twin_falls', name:'双瀑谷', x:-333, z:-942, kind:'rock', r:290 },
  { id:'white_spine', name:'白脊雪峰', x:-2480, z:-4630, kind:'rock', r:850 },
  { id:'south_reef', name:'南海珊瑚洲', x:3520, z:2510, kind:'meadow', r:420 },
  { id:'red_gorge', name:'赤壁峡谷', x:-4570, z:-880, kind:'rock', r:285 },
  { id:'reed_bank', name:'芦花水岸', x:700, z:200, kind:'water', r:285 },
  { id:'mist_fir', name:'雾杉大岭', x:-2880, z:3320, kind:'forest', r:285 },
  { id:'gold_plain', name:'金风草原', x:-150, z:3390, kind:'meadow', r:285 },
  { id:'shell_beach', name:'贝壳沙滩', x:3380, z:2910, kind:'water', r:285 },
  { id:'frost_field', name:'星霜雪原', x:2910, z:-3800, kind:'rock', r:285 },
];

export const realmRegions = [
  { id:'ice_bowl_lake', x:-4775, z:-3225, r:310, kind:'water' },
  { id:'white_spine_range', x:-1340, z:-4770, r:850, kind:'rock' },
  { id:'starfrost_field', x:2445, z:-4345, r:440, kind:'rock' },
  { id:'cloud_court_isle', x:3950, z:-2870, r:420, kind:'rock' },
  { id:'emerald_terrace', x:4640, z:-820, r:400, kind:'grass' },
  { id:'tidal_inner_bay', x:4640, z:630, r:460, kind:'water' },
  { id:'longwind_hills', x:-4550, z:1570, r:640, kind:'rock' },
  { id:'fir_sea', x:-3350, z:3840, r:690, kind:'forest' },
  { id:'velvet_grassland', x:-515, z:4480, r:720, kind:'meadow' },
  { id:'coral_shallows', x:3350, z:2840, r:430, kind:'water' },
  { id:'atoll_lagoon', x:5070, z:4240, r:560, kind:'water' },
  { id:'crescent_sandbar', x:780, z:5315, r:480, kind:'water' },
  { id:'reed_town', x:770, z:575, r:180, kind:'town' },
];

const streamLines = [
  [[-2140,-2080],[-1920,-1360],[-1750,-1130],[-1590,-827],[-1400,-686],[-1130,-520],[-946,-201],[-670,-88],[-490,-174],[-302,-110],[-220,45],[-126,298],[35,550],[201,650],[535,629],[786,460],[1020,152],[1310,52],[1410,-170],[1600,-230],[1910,-510],[2260,-580]],
  [[139,645],[79,904],[-125,1080],[-298,1370],[-350,1690]],
  [[1056,161],[1168,341],[1190,599],[1400,976],[1510,1300]],
  [[-392,-1110],[-213,-881],[-347,-564],[-301,-107]],
];

export function loadRealms(data, bytes) {
  if (bytes.byteLength !== 1471 * 1471 * 2) throw new Error('realms.i16: invalid terrain size');
  Object.assign(data, {id:'nekotabi-four-realms', bounds:{x0:-7350,z0:-7350,x1:7350,z1:7350}, width:1471,height:1471,step:10,minHeight:-133,maxHeight:883});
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
  if (z <= -1010 && z >= -1350 && Math.abs(x+400) <= 175) return 116;
  return 0;
}
