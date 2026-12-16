// Shared field and water levels for the optional Four Realms world.
export const expanded = new URLSearchParams(globalThis.location?.search || '').get('world') === 'realms';
export const realmGates = [
  { id:'twin_falls', name:'双瀑谷', x:-333, z:-942, kind:'rock', r:290 },
  { id:'white_spine', name:'白脊雪峰', x:-2480, z:-4630, kind:'rock', r:850 },
  { id:'south_reef', name:'南海珊瑚洲', x:3520, z:2510, kind:'meadow', r:420 },
];
export function loadRealms(data, bytes) {
  if (bytes.byteLength !== 1471 * 1471 * 2) throw new Error('realms.i16: invalid terrain size');
  Object.assign(data, {id:'realms', bounds:{x0:-7350,z0:-7350,x1:7350,z1:7350}, width:1471,height:1471,step:10,minHeight:-133,maxHeight:883});
  data.regions.push(...realmGates.map(g => ({ ...g })));
  return Float32Array.from(new Int16Array(bytes), v => v / 16);
}
export function waterLevel(x,z) {
  if (z <= -1010 && z >= -1350 && Math.abs(x+400) <= 175) return 116;
  return 0;
}
