// Lake, falling ribbons, foam and a height-derived map independent of camera LOD.
import * as T from 'three';
import { biomeAt, biomeInk } from '../world/biomes.js';
import { lakes, waterLevel } from '../world/realms.js';

import { surfaceWater } from './surface-water.js';

export function createFalls(scene, world) {
  const group = new T.Group();
  group.name = 'twin-falls';
  const source = lakes.twin_falls;
  group.position.set(source.x, 0, source.z + source.hd);
  const surfaces = [];
  for (const [id, lake] of Object.entries(lakes)) {
    const water = surfaceWater(world, lake);
    surfaces.push(water);
    const surface = new T.Mesh(new T.PlaneGeometry(lake.hw * 2, lake.hd * 2).rotateX(-Math.PI / 2), water);
    surface.name = `lake:${id}`;
    surface.position.set(lake.x - group.position.x, lake.level, lake.z - group.position.z);
    group.add(surface);
  }
  const texture = document.createElement('canvas');
  texture.width = texture.height = 256;
  const ctx = texture.getContext('2d');
  for (let i=0;i<240;i++) {
    const a=(i*89)%256, b=(i*73)%256, len=14+i%70;
    for (const y of [b,b-256]) {
      const g=ctx.createLinearGradient(0,y,0,y+len);
      g.addColorStop(0,'#b2edff00');g.addColorStop(0.65,'#efffffeb');g.addColorStop(1,'#defaff00');
      ctx.fillStyle=g;ctx.fillRect(a,y,1+i%6,len);
    }
  }
  const map = new T.CanvasTexture(texture);
  map.wrapT=T.RepeatWrapping;map.repeat.y=3;
  const flow=new T.MeshBasicMaterial({map,transparent:true,depthWrite:false,side:T.DoubleSide});
  const body=new T.MeshBasicMaterial({color:0x85d8e2,side:T.DoubleSide});
  const drop = source.level + 2;
  for (const [center,width] of [[-13,27],[16,22]]) {
    const geo=new T.PlaneGeometry(width,drop,12,36);
    const p=geo.attributes.position;
    for(let i=0;i<p.count;i++) {
      const t=Math.max(0,Math.min(1,(drop/2-p.getY(i))/drop));
      const x=p.getX(i);
      p.setXYZ(i,center+x*(1+0.18*t),source.level-drop*t,17*Math.sqrt(t)+Math.sin(x*1.8)*t);
    }
    geo.computeBoundingSphere();
    const curtain=new T.Mesh(geo,flow);curtain.position.z=0.25;
    group.add(new T.Mesh(geo,body),curtain);
  }
  // Split the two streams with a central rock and uneven submerged talus.
  const rock = new T.InstancedMesh(new T.DodecahedronGeometry(1), new T.MeshStandardMaterial({flatShading:true}), 78);
  const stone = new T.Object3D();
  for (let i=0;i<rock.count;i++) {
    const side = i%2 ? 1 : -1;
    const top = i<2;
    const x = top ? 1.5 : side*(37+(i*31)%113);
    const r = 6+(i*13)%17;
    stone.position.set(x,top ? 102-i*40 : 18+((i*17)%95),top ? 2 : -10+Math.sin(i*17)*9);
    stone.scale.set(top?5:r,top?34:r*1.6,top?8:r*0.9);
    stone.rotation.set(.12*Math.sin(i),i,.18*Math.cos(i));
    stone.updateMatrix();rock.setMatrixAt(i,stone.matrix);
    rock.setColorAt(i,new T.Color().setHSL(.57,.105,.31+.09*Math.sin(i*11)));
  }
  group.add(rock);
  const foam=new T.InstancedMesh(new T.IcosahedronGeometry(1,0),new T.MeshBasicMaterial({color:0xe5ffff,transparent:true,opacity:0.64,depthWrite:false}),96);
  const o=new T.Object3D();
  for(let i=0;i<foam.count;i++) {
    o.position.set((i*23%61)-30,0.4+Math.sin(i)*0.6,17+5*Math.cos(13*i));
    o.scale.set(2+i%4,1+i%3,2+i%4);o.updateMatrix();foam.setMatrixAt(i,o.matrix);
  }
  group.add(foam);scene.add(group);
  return { group, update(t, player, speed) {
    map.offset.y = (t*.66)%1;
    foam.position.y = .5*Math.sin(t*3);
    for (const water of surfaces) water.userData.tick(t, player, speed);
  } };
}

export function realmMap(world) {
  const {width:size,bounds,step}=world.data;
  const canvas=document.createElement('canvas');canvas.width=canvas.height=size;
  const ctx=canvas.getContext('2d'),img=ctx.createImageData(size,size),h=world.heights;
  for(let j=0;j<size;j++) for(let i=0;i<size;i++) {
    const k=j*size+i, y=h[k], z=bounds.z0+j*step, level=waterLevel(bounds.x0+i*step,z);
    const slope=(i?h[k-1]-y:0)+(j?h[k-size]-y:0);
    const rgb=y<level?(y<level-32?0x214d70:0x489fb0):biomeInk[biomeAt(bounds.x0+i*step,z,y)] ?? (y<level+5?0xeed59e:y>210?0x978779:y>80?0x537d58:0x97b769);
    const shade=y<level?1:Math.max(.56,Math.min(1.36,1-slope*.025));
    img.data[k*4]=(rgb>>16)*shade;img.data[k*4+1]=((rgb>>8)&255)*shade;img.data[k*4+2]=(rgb&255)*shade;img.data[k*4+3]=255;
  }
  ctx.putImageData(img,0,0);return {canvas,bounds,size};
}
