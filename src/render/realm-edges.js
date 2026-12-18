// Recycle deterministic patches of small scenery around the camera.
import * as T from 'three';
import { biomeAt } from '../world/biomes.js';
import { onRoute } from './route-atlas.js';
import { creeks } from '../world/realm-routes.js';

const SIZE = 64, SIDE = 5, LIMIT = 1280;
const tones = {
  ice: [0x7ac9e4, 0x459ec6, 0xb7ebf8], shale: [0x484d64, 0x60748e],
  ochre: [0xb35633, 0xd67844, 0x924531, 0xe39a63],
  shell: [0xffdec2, 0xffae88, 0xfff1cf], gravel: [0x9b887a, 0x5c6269, 0xb09271],
  moss: [0x526836, 0x80a64c], cap: [0xcb502e, 0xea8739, 0xeebd70],
  reed: [0x627132, 0x7e8737, 0x9eac53], seed: [0xffdf92, 0xfff1ca, 0xfbc568],
};

function stream(i, j) {
  let seed = Math.imul(i, 73856093) ^ Math.imul(j, 19349663) ^ 0x4729b;
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

const creekBanks = new Map();
for(const line of Object.values(creeks)) {
  const random=stream(line[0][0],line[0][1]);
  for(let k=1;k<line.length;k++) {
    const [ax,az]=line[k-1], [bx,bz]=line[k];
    const dx=bx-ax,dz=bz-az,length=Math.hypot(dx,dz);
    for(let d=random()*1.8;d<length;d+=.7+random()*2.2) {
      const side=random()<.5?-1:1,across=side*(1.34+random()*.94);
      const x=ax+(dx*d-dz*across)/length,z=az+(dz*d+dx*across)/length;
      const key=Math.floor(x/SIZE)*256+Math.floor(z/SIZE);
      if(!creekBanks.has(key)) creekBanks.set(key,[]);
      creekBanks.get(key).push({x,z,turn:Math.atan2(-dz,dx),seed:Math.floor(random()*4294967296)});
    }
  }
}

export function fillPatch(world, i, j, reserved, emit, low = false) {
  const limit = low ? LIMIT / 2 : LIMIT;
  const candidates = low ? 38 : 76;
  const position = stream(i, j);
  let rand;
  const pick = colors => colors[Math.floor(rand() * colors.length)];
  const at = (x,z) => world.heightAt(x,z);
  let count = 0;
  function add(x,y,z,w,h,d,tilt,turn,color) {
    if (count >= limit) return;
    emit(count++, x,y,z,w,h,d,tilt,turn,color);
  }
  const bank=creekBanks.get(i*256+j);
  if(bank) for(const {x,z,turn,seed} of bank) {
    if(reserved.some(p=>Math.hypot(p.x-x,p.z-z)<p.r+1)) continue;
    const y=at(x,z);
    if(y<world.waterAt(x,z)+.16) continue;
    rand=stream(seed,j);
    const sand=biomeAt(x,z,y)==='sand';
    const stones=1+Math.floor(rand()*4);
    for(let a=0;a<stones;a++) {
      const offset=(rand()-.5)*1.45;
      const X=x+Math.cos(turn)*offset,Z=z-Math.sin(turn)*offset;
      const Y=at(X,Z),r=.085+rand()**2*.37;
      if(Y<world.waterAt(X,Z)+.12) continue;
      add(X,Y+.025,Z,r*1.35,r*.62,r,.08,turn+rand()*.75,pick(sand?tones.shell:tones.gravel));
    }
    if(rand()<.45) {
      const h=.25+rand()*(sand ? .32 : .57);
      for(let a=-1;a<=1;a++) {
        const height=h*(1-.18*Math.abs(a));
        add(x+a*.08,y+height*.41,z,.044,height*.56,.071,-a*.39,turn,pick(tones.reed));
      }
    }
  }
  for (let k = 0; k < candidates && count < limit; k++) {
    const x = (i + position()) * SIZE, z = (j + position()) * SIZE;
    if (Math.abs(x) > 7345 || Math.abs(z) > 7345) continue;
    const y = at(x,z), above = y - world.waterAt(x,z);
    if (above < 0.1 || onRoute(x,z,1.6) || reserved.some(p => Math.hypot(p.x-x,p.z-z) < p.r+3)) continue;
    const zone = biomeAt(x,z,y);
    if (zone === 'temperate' || zone === 'water') continue;
    rand = stream(i * 83 + k, j);
    const dx = at(x+1,z) - y, dz = at(x,z+1) - y;
    const slope = Math.hypot(dx,dz), turn = Math.atan2(dx,dz);
    const stripe = Math.sin(x*.068 + 2.7*Math.sin(z*.046) + z*.079);
    if (zone === 'snow' && slope < 1.4 && stripe > .24) {
      const r = .21 + rand()*.65;
      add(x,y-.06,z,r*1.5,r*.67,r,.1,turn,pick(tones.shale));
      add(x,y+r*.31,z,r*1.34,r*.41,r*.9,.05,turn,0xf0faff);
      for (let a=-1;a<=1;a++) {
        const h = (.36+rand()*.85)*r;
        add(x+a*r*.54,y+h*.52,z+.24,r*.34,h,r*.44,-a*.32,0,pick(tones.ice));
      }
    } else if (zone === 'canyon' && slope>.12 && slope<1.55 && stripe>-.35) {
      const r=.48+rand()*1.1;
      for(let a=0;a<4;a++) add(x,y+r*(a*.26-.24),z,r*(1.5-.14*a),r*.32,r*(.9-.1*a),.05,turn,pick(tones.ochre));
    } else if (zone === 'sand' && above<6 && slope<.6) {
      for(let a=0;a<10;a++) {
        const X=x+rand()*4-2,Z=z+rand()*3-1.5,Y=at(X,Z),r=.055+rand()**3*.34;
        if(Y<.18) continue;
        add(X,Y+.02,Z,r*1.4,r*.56,r,0,rand()*6,r<.18?pick(tones.shell):pick(tones.gravel));
      }
    } else if (zone === 'marsh' && above<6 && slope<.6 && stripe>.6) {
      for(let a=0;a<8 && count+3<=limit;a++) {
        const X=x+rand()*3-1.5,Z=z+rand()*2-1,Y=at(X,Z),h=.74+rand()*.89;
        if(Y<-.12) continue;
        add(X,Y+h*.45,Z,.035,h*.67,.035,0,0,pick(tones.reed));
        add(X,Y+h*.99,Z,.062,.21,.062,0,0,0x854732);
        add(X+.16,Y+h*.32,Z,.074,h*.52,.058,-.37,0,pick(tones.reed));
      }
    } else if (zone === 'fir' && slope<.48 && stripe>.18) {
      const r=.62+rand()*.85;
      add(x,y+.11,z,r,.22,.26,0,turn,0x66412d);
      add(x,y+.23,z,r*.96,.14,.25,0,turn,pick(tones.moss));
      for(let a=0;a<6;a++) {
        const X=x+rand()*2-1,Z=z+rand()*2-1,Y=at(X,Z),h=.22+rand()*.41;
        add(X,Y+h*.42,Z,h*.15,h*.61,h*.15,0,0,0xffdfad);
        add(X,Y+h,Z,.48*h,.29*h,.48*h,0,0,pick(tones.cap));
      }
    } else if (zone === 'prairie' && slope<.55 && stripe>.5) {
      for(let a=0;a<14;a++) {
        const X=x+rand()*5-2.5,Z=z+rand()*3-1.5,Y=at(X,Z),h=.8+rand()*.75;
        add(X,Y+h*.4,Z,.028,h*.63,.03,-.22,0,0x9f7b34);
        add(X+.158*h,Y+h*.94,Z,.065,h*.21,.084,-.48,0,pick(tones.seed));
      }
    }
  }
  return count;
}

export function createEdges(G, scene, reserved) {
  const geo = new T.IcosahedronGeometry(1,0);
  const mat = new T.MeshLambertMaterial({flatShading:true});
  const root = new T.Group(), temp = new T.Object3D(), color = new T.Color();
  root.name='realm-edges'; scene.add(root);
  const blocks = Array.from({length:SIDE*SIDE},()=>{
    const mesh = new T.InstancedMesh(geo,mat,LIMIT);
    mesh.count=0; mesh.receiveShadow=true; mesh.setColorAt(0,color);
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.instanceColor.setUsage(T.DynamicDrawUsage);
    root.add(mesh);
    return {mesh,i:NaN,j:NaN};
  });
  let target, lastX, lastZ, homeX, homeZ;
  function emit(n,x,y,z,w,h,d,tilt,turn,tint) {
    temp.position.set(x,y,z);temp.scale.set(w,h,d);temp.rotation.set(0,turn,tilt,'YXZ');
    temp.updateMatrix();target.setMatrixAt(n,temp.matrix);target.setColorAt(n,color.setHex(tint));
  }
  const home = {x:0,z:0,r:26};
  const keep = [...reserved,home];
  let side = SIDE;
  const mod = a => ((a%side)+side)%side;
  function setQuality(quality) {
    const next = quality === 'low' || quality === 'mobile' ? 3 : SIDE;
    if (side === next) return;
    side = next;
    lastX = NaN;
    for (const block of blocks) {
      block.i = NaN;
      block.mesh.visible = false;
      block.mesh.count = 0;
    }
  }
  return {root, setQuality, update(camera) {
    const p=camera.position;
    root.visible = p.y - Math.max(G.world.heightAt(p.x,p.z),G.world.waterAt(p.x,p.z)) < 155;
    if (!root.visible) return;
    const cx=Math.floor(p.x/SIZE), cz=Math.floor(p.z/SIZE);
    const site=G.homestead?.packed ? null : G.homestead?.site;
    const moved=homeX!==site?.x || homeZ!==site?.z;
    if(cx===lastX && cz===lastZ && !moved) return;
    homeX=site?.x;homeZ=site?.z;home.x=homeX??Infinity;home.z=homeZ??Infinity;
    lastX=cx;lastZ=cz;
    const radius = (side - 1) / 2;
    for(let i=cx-radius;i<=cx+radius;i++) for(let j=cz-radius;j<=cz+radius;j++) {
      const block=blocks[mod(i)*side+mod(j)];
      if (!moved && i===block.i && j===block.j) continue;
      block.i=i;block.j=j;target=block.mesh;
      target.count=fillPatch(G.world,i,j,keep,emit,side < SIDE);
      target.visible=target.count>0;
      if(!target.visible) continue;
      target.instanceMatrix.needsUpdate=true;target.instanceColor.needsUpdate=true;
      target.computeBoundingSphere();
    }
  }};
}
