// Four Realms surface zones shared by scatter, gathering and the relief map.
import { lakes } from './realms.js';

const prairie = { west: -1800, east: 1750, north: 2320 };
const lakeMask = Object.values(lakes).map(({ x, z, hw, hd, level }) =>
  `step(abs(rp.x - (${x}.0)),${hw}.0)*step(abs(rp.y - (${z}.0)),${hd}.0)*(1.-step(${level}.0,rh))`
).join(' + ');

export function biomeAt(x, z, h) {
  if (h <= 0) return 'water';
  if (h > 418 + 26*Math.sin(x/180) || z < -3620 + Math.min(h,350)*1.45 + 90*Math.sin(x/390)) return 'snow';
  if (x < -3200 && z > -2750 && z < 1100) return 'canyon';
  if (x > 570 && x < 1510 && z > -120 && z < 670 && h < 30) return 'marsh';
  if (h < 14 && (z > 1850 || x > 2800)) return 'sand';
  if (x < -1930 && z > 1780 && z < 5300) return 'fir';
  if (z > prairie.north && x > prairie.west && x < prairie.east) return 'prairie';
  return 'temperate';
}

export const biomeInk = { snow:0xdceaf3, canyon:0xc57a4b, marsh:0x508d81, sand:0xf4d695, fir:0x275c51, prairie:0xc9b76a };

// Use identical soft masks in the surface, grass field and flower passes.
function masks(p, height) {
  return `
  vec2 rp = ${p};
  float rh = ${height};
  float north = -rp.y - 3620.0 + min(rh,350.0)*1.45 + 90.0*sin(rp.x/390.0);
  float ice = max(smoothstep(-140.,100.,north),smoothstep(-36.,32.,rh-418.-26.*sin(rp.x/180.)));
  float redland = (1.-smoothstep(-3480.,-2980.,rp.x))*smoothstep(-2940.,-2460.,rp.y)*(1.-smoothstep(870.,1300.,rp.y));
  float wetland = (1.-smoothstep(.76,1.12,length((rp-vec2(1030.,240.))/vec2(535.,485.))))*(1.-smoothstep(12.,37.,rh));
  float coast = max(smoothstep(1720.,2070.,rp.y),smoothstep(2550.,3040.,rp.x))*(1.-smoothstep(9.,19.,rh));
  float firs = (1.-smoothstep(-2240.,-1780.,rp.x))*smoothstep(1500.,2100.,rp.y)*(1.-smoothstep(5000.,5600.,rp.y));
  float plain = smoothstep(${prairie.north-250}.,${prairie.north+250}.,rp.y)
    *smoothstep(${prairie.west-235}.,${prairie.west+235}.,rp.x)
    *(1.-smoothstep(${prairie.east-235}.,${prairie.east+235}.,rp.x));
  float lakeBed = ${lakeMask};
  `;
}

export const snowMask = masks('trP.xz','trH') + `
  ice = smoothstep(.08,.92,ice + (n2-.5)*.22 + (n3-.5)*.08);
  snowZ = ice;
`;
export const groundTint = `
  float dryLand = smoothstep(-.2,.9,trH);
  float grain4 = clamp(.48*n1+.32*n2+.20*n3,0.,1.);
  float layers4 = trH*.48 + 2.5*n1 + .65*n2 + trP.x*.012;
  float band4 = .5+.27*sin(layers4)+.16*sin(2.7*layers4)+.07*sin(6.*layers4);
  vec3 ochre4 = mix(vec3(.27,.063,.03),vec3(.84,.43,.18),band4);
  trCol=mix(trCol,ochre4*(.76+.45*grain4),redland*dryLand*.97);
  trCol=mix(trCol,mix(vec3(.055,.115,.071),vec3(.15,.28,.115),grain4),firs*dryLand*.77);
  trCol=mix(trCol,mix(vec3(.26,.31,.064),vec3(.73,.54,.14),grain4),plain*dryLand*.80);
  trCol=mix(trCol,mix(vec3(.095,.105,.048),vec3(.17,.36,.22),grain4),wetland*dryLand*.88);
  float ripple4=.026*sin(dot(rp,vec2(3.2,1.7))+n3*7.+n4*5.);
  vec3 sand4=mix(vec3(.39,.255,.135),vec3(.87,.69,.42),smoothstep(.6,3.4,rh))*(.85+.25*grain4+ripple4);
  trCol=mix(trCol,sand4,coast*smoothstep(-2.,.6,rh));
  float shelf4=smoothstep(.40,.83,trN.y+(grain4-.5)*.33);
  vec3 crag4=mix(vec3(.105,.15,.22),vec3(.34,.50,.64),grain4);
  vec3 frost4=mix(vec3(.55,.72,.89),vec3(.96,.975,1.),smoothstep(.1,.8,grain4));
  trCol=mix(trCol,mix(crag4,frost4,shelf4),ice*dryLand);
`;
export const fieldTint = masks('root','h') + `
  amt *= (1.-max(max(ice,coast),lakeBed))*(1.-.99*redland)*(1.-.68*firs);
  col = mix(col,vec3(.12,.245,.145),firs);
  col = mix(col,vec3(.24,.36,.105),wetland);
  col = mix(col,vec3(.62,.42,.095),plain);
  hgt *= 1.+.35*plain+.42*wetland;
`;
export const flowerMask = masks('root','ground.r') + `
  grow *= (1.-max(max(max(ice,coast),max(firs,redland)),max(wetland,lakeBed)));
  grow *= mix(.57,smoothstep(.36,.77,ribbon),plain);
`;
