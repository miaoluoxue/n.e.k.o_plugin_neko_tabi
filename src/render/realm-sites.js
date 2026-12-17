// Local landmark meshes, anchored to the same heights as character movement.
import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { realmGates } from '../world/realms.js';

export const sites = {
  white_spine: [0, -13, 10], red_gorge: [0, -18, 16], shell_beach: [-10, 10, 9],
  mist_fir: [0, -14, 9], gold_plain: [0, -20, 9], reed_bank: [65, -10, 19],
};

export function reserveSites(list) {
  for (const gate of realmGates) {
    const a = sites[gate.id];
    if (a) list.push({ x: gate.x + a[0], z: gate.z + a[1], r: a[2] });
  }
}

export function addRealmSites(G, scene) {
  const material = new T.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.83 });
  const groups = [];
  let rotor;
  for (const gate of realmGates) {
    const spec = sites[gate.id];
    if (!spec) continue;
    const group = new T.Group();
    const X = gate.x + spec[0], Z = gate.z + spec[1];
    const ground = (x,z) => G.world.heightAt(X+x,Z+z);
    const y = ground(0,0);
    group.name = `site:${gate.id}`;
    group.position.set(X,0,Z);
    const parts = [];
    function part(geo, color, x, h, z, rx=0, ry=0, rz=0) {
      const g = geo.index ? geo.toNonIndexed() : geo;
      const rgb = new Float32Array(g.attributes.position.count*3), c = new T.Color(color);
      for (let i=0;i<rgb.length;i+=3) c.toArray(rgb,i);
      g.setAttribute('color', new T.BufferAttribute(rgb,3));
      g.rotateZ(rz).rotateX(rx).rotateY(ry).translate(x,h,z);
      parts.push(g);
    }
    function batch() {
      const mesh = new T.Mesh(mergeGeometries(parts),material);
      mesh.receiveShadow = mesh.castShadow = true;
      for (const p of parts) p.dispose();
      parts.length = 0;
      group.add(mesh);
      return mesh;
    }
    function block(x,z,r,height) {
      const floor=ground(x,z);
      G.collision?.addCollider?.({ x:X+x,z:Z+z,r,y0:floor-1,y1:floor+height,tag:group.name });
    }
    function deck(x,z,hw,hd,top,thick) {
      G.collision?.addPlatform?.({box:true,x:X+x,z:Z+z,hw,hd,top,thick,rot:0,tag:group.name});
    }
    const box=(w,h,d)=>new T.BoxGeometry(w,h,d);
    const cyl=(a,b,h,n=10)=>new T.CylinderGeometry(a,b,h,n);
    const stone=(w,h,d)=>new T.DodecahedronGeometry(1).scale(w,h,d);
    const wood=0x754635, linen=0xffebbd, red=0xb54637;
    if (gate.id==='white_spine') {
      for (const [x,z,h,lean] of [[-6,1,5,.38],[-4,-1,10,.18],[-2,0,6,-.1],[3,-2,13,-.23],[6,1,7,-.38],[4,2,4,.13]]) {
        const base=ground(x,z)-.6, r=.52+h*.078, a=-Math.sin(lean), b=Math.cos(lean);
        part(cyl(r*.83,r,h*.78,6),0x52b3d7,x+a*h*.39,base+b*h*.39,z,0,0,lean);
        part(cyl(0,r*.84,h*.28,6),0xb8f3ff,x+a*h*.92,base+b*h*.92,z,0,0,lean);
        part(stone(r*1.7,1.1,r*1.5),0xd4e9f9,x,base+.6,z);
        block(x,z,r,h);
      }
    } else if (gate.id==='red_gorge') {
      const tones=[0xa4462d,0xcd6d41,0x84351f,0xe29356];
      for(const side of [-1,1]) {
        const x=side*8;
        for(let i=0;i<6;i++) part(stone(5-i*.31,2.7,4-i*.18),tones[i%4],x+side*Math.sin(i)*.55,y-1+i*2.3,0,0,i*.33);
        block(x,0,3.4,13);
      }
      for(let i=-4;i<=4;i++) {
        const x=i*1.65, top=y+15.4-.063*x*x;
        part(stone(2.9,2.2,3),tones[(i+5)%4],x,top-2,0,0,0,-.11*x);
        deck(x,0,.85,2.2,top,4);
      }
    } else if (gate.id==='shell_beach') {
      for(const [x,z,h,lean] of [[-4,-3,7,-.16],[0,1,6,.19],[5,-1,8,.14]]) {
        const base=ground(x,z);
        part(cyl(.14,.38,h+1),0x996039,x+lean*h*.5,base+h*.5-.4,z,0,0,-lean);
        for(let j=0;j<11;j++) {
          const a=j*2.4, r=2.8+j%3*.48;
          const leaf=new T.BufferGeometry();
          const pts=[0,0,0,r*.48,.73,-.51,r*.48,.92,0,r*.48,.73,.51,r,-.65,0];
          leaf.setAttribute('position',new T.Float32BufferAttribute(pts,3));
          leaf.setIndex([0,2,1,0,3,2,1,2,4,2,3,4,1,2,0,2,3,0,4,2,1,4,3,2]);
          leaf.computeVertexNormals();leaf.setAttribute('uv',new T.Float32BufferAttribute(new Float32Array(10),2));
          part(leaf,[0x449560,0x86b749,0x297653][j%3],x+lean*h,base+h-.12,z,0,a,(j%3)*.16);
        }
        block(x,z,.32,h);
      }
    } else if (gate.id==='mist_fir') {
      part(cyl(.55,2,21,12),wood,0,y+9.8,0);
      for(let i=0;i<8;i++) {
        const a=i*Math.PI/4;
        part(stone(3.6,1.65,.72),wood,Math.cos(a)*2,y+.1,-Math.sin(a)*2,0,a,-.28);
        part(cyl(0,7-i*.73,6.8,13),[0x154b48,0x236259,0x39775a][i%3],0,y+9+i*2.1,0,0,a);
        part(stone(.58,.17,.46),0xd49c53,Math.cos(a)*1.8,y+1+i*.29,-Math.sin(a)*1.8);
      }
      block(0,0,1.8,21);
    } else if (gate.id==='gold_plain') {
      part(cyl(2.05,3.15,11,14),0xf1d397,0,y+4.9,0);
      part(cyl(0,2.88,3.9,14),red,0,y+12.2,0);
      part(box(1.4,2.55,.38),wood,0,y+1,3);
      for(let i=0;i<8;i++)part(box(.65,1.3,.24),0x28434c,Math.sin(i*Math.PI/4)*2.61,y+5,Math.cos(i*Math.PI/4)*2.61,0,i*Math.PI/4);
      block(0,0,2.9,11);batch();
      for(let i=0;i<4;i++) {
        const a=i*Math.PI/2;
        part(box(.19,6.4,.19),wood,-3.2*Math.sin(a),3.2*Math.cos(a),0,0,0,a);
        part(box(1.4,4.7,.1),linen,-4*Math.sin(a)+.68*Math.cos(a),4*Math.cos(a)+.68*Math.sin(a),0,0,0,a);
        part(box(1.42,.45,.14),red,-5.85*Math.sin(a)+.68*Math.cos(a),5.85*Math.cos(a)+.68*Math.sin(a),0,0,0,a);
      }
      part(stone(.55,.55,.5),wood,0,0,.15);
      part(cyl(.22,.22,2),wood,0,0,-.85,Math.PI/2);
      rotor=batch();rotor.position.set(0,y+9.2,3.35);
    } else if (gate.id==='reed_bank') {
      const top=ground(-15,0)+.15;
      for(let i=0;i<60;i++) {
        const x=-15+i*.5;
        part(box(.48,.18,2.8),[0xac7551,0xb7825a,0x945f44][i%3],x,top-.09,0);
        if(i%6===0)for(const side of [-1,1]) {
          const z=side*1.32,base=ground(x,z)-.6;
          part(cyl(.108,.15,top+.85-base),wood,x,(top+.85+base)/2,z);
          if(i<54)part(box(3,.11,.12),wood,x+1.5,top+.78,z);
          block(x,z,.12,top+.85-ground(x,z));
        }
      }
      deck(-.25,0,15,1.4,top,.18);
    }
    if(parts.length)batch();
    groups.push(group);scene.add(group);
  }
  return {groups,update(camera,t) {
    for(const group of groups)group.visible=group.position.distanceToSquared(camera.position)<900**2;
    if(rotor?.parent.visible)rotor.rotation.z=t*.36;
  }};
}
