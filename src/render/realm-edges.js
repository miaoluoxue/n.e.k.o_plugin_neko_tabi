// Recycle deterministic patches of small scenery around the camera.
import * as T from 'three';
import { biomeAt } from '../world/biomes.js';

const SIZE = 64, R = 2, SIDE = 2 * R + 1, LIMIT = 1280;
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

export function fillPatch(world, i, j, reserved, emit) {
  const position = stream(i, j);
  let rand;
  const pick = colors => colors[Math.floor(rand() * colors.length)];
  const at = (x,z) => world.heightAt(x,z);
  let count = 0;
  function add(x,y,z,w,h,d,tilt,turn,color) {
    if (count >= LIMIT) return;
    emit(count++, x,y,z,w,h,d,tilt,turn,color);
  }
  for (let k = 0; k < 76; k++) {
    const x = (i + position()) * SIZE, z = (j + position()) * SIZE;
    if (Math.abs(x) > 7345 || Math.abs(z) > 7345) continue;
    const y = at(x,z), above = y - world.waterAt(x,z);
    if (above < 0.1 || reserved.some(p => Math.hypot(p.x-x,p.z-z) < p.r+3)) continue;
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
    } else if (zone === 'marsh' && above<6 && slope<.6) {
      for(let a=0;a<11;a++) {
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
  const mod = a => ((a%SIDE)+SIDE)%SIDE;
  return {root, update(camera) {
    const p=camera.position;
    root.visible = p.y - Math.max(G.world.heightAt(p.x,p.z),G.world.waterAt(p.x,p.z)) < 155;
    if (!root.visible) return;
    const cx=Math.floor(p.x/SIZE), cz=Math.floor(p.z/SIZE);
    const site=G.homestead?.packed ? null : G.homestead?.site;
    const moved=homeX!==site?.x || homeZ!==site?.z;
    if(cx===lastX && cz===lastZ && !moved) return;
    homeX=site?.x;homeZ=site?.z;home.x=homeX??Infinity;home.z=homeZ??Infinity;
    lastX=cx;lastZ=cz;
    for(let i=cx-R;i<=cx+R;i++) for(let j=cz-R;j<=cz+R;j++) {
      const block=blocks[mod(i)*SIDE+mod(j)];
      if (!moved && i===block.i && j===block.j) continue;
      block.i=i;block.j=j;target=block.mesh;
      target.count=fillPatch(G.world,i,j,keep,emit);
      target.visible=target.count>0;
      if(!target.visible) continue;
      target.instanceMatrix.needsUpdate=true;target.instanceColor.needsUpdate=true;
      target.computeBoundingSphere();
    }
  }};
}
