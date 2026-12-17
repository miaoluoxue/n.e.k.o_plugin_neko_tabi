// Local landmark meshes, anchored to the same heights as character movement.
import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { realmGates } from '../world/realms.js';

const regionalArchitecture = [
  { id:'ice_bowl_lake', x:-4930, z:-3120, r:92, buildings:[['watchTower',-34,-20,1.05,.7],['house',38,22,.92,-1.1]] },
  { id:'starfrost_field', x:2445, z:-4345, r:80, buildings:[['bellTower',0,0,.78,.4],['gazebo',48,26,.72,-.5]] },
  { id:'cloud_court_isle', x:3950, z:-2870, r:165, floating:true },
  { id:'emerald_terrace', x:4640, z:-820, r:96, buildings:[['gazebo',-24,6,.82,.2],['watchTower',40,-24,.78,-.7]] },
  { id:'tidal_inner_bay', x:4800, z:300, r:96, buildings:[['watchTower',0,0,.95,.2],['dock',-20,24,.9,0],['boat',-22,27,.72,1.2]] },
  { id:'longwind_hills', x:-4510, z:1570, r:110, buildings:[['windmill',0,0,.95,.1],['signpost',32,24,.82,-.6]] },
  { id:'fir_sea', x:-3350, z:3840, r:120, buildings:[['sawmill',0,0,.88,.4],['house',52,30,.84,-.8]] },
  { id:'velvet_grassland', x:-515, z:4480, r:118, buildings:[['windmill',0,0,1.05,.8],['gazebo',48,24,.82,-.3],['well',-36,32,.78,.1]] },
  { id:'coral_shallows', x:3350, z:2840, r:94, buildings:[['watchTower',0,0,.8,1.4],['dock',-30,24,.82,.1],['boat',-33,27,.68,1.6]] },
  { id:'atoll_lagoon', x:5070, z:4240, r:110, buildings:[['gazebo',0,0,.84,-.4],['well',-38,26,.76,.2]] },
  { id:'crescent_sandbar', x:500, z:5000, r:108, buildings:[['signpost',0,0,.92,-.4],['gazebo',42,20,.72,.6]] },
  { id:'reed_town', x:770, z:575, r:130, buildings:[['house',-25,-20,.88,.2],['house',28,20,.8,-.7],['marketStand',0,0,.9,0],['windmill',55,-36,.72,.3],['well',-53,28,.7,0]] },
];

function addRegionalArchitecture(G, scene) {
  const roots=[];
  for(const site of regionalArchitecture) {
    const root=new T.Group();
    root.name=`architecture:${site.id}`;
    root.position.set(site.x,0,site.z);
    if(site.floating) {
      const stone=new T.MeshStandardMaterial({color:0x667b78,roughness:.94,flatShading:true});
      const topMat=new T.MeshStandardMaterial({color:0x8e9776,roughness:.9,flatShading:true});
      const islands=[[-62,-34,160,20,12], [0,0,108,31,0], [70,52,132,18,9]];
      for(let i=0;i<islands.length;i++) {
        const [dx,dz,up,r]=islands[i], y=G.world.heightAt(site.x+dx,site.z+dz)+up;
        const rock=new T.Mesh(new T.DodecahedronGeometry(1),stone);
        rock.position.set(dx,y-3,dz);rock.scale.set(r*1.45,r*.72,r);rock.castShadow=rock.receiveShadow=true;root.add(rock);
        const deck=new T.Mesh(new T.CylinderGeometry(r*.92,r*1.06,2,8),topMat);
        deck.position.set(dx,y+1,dz);deck.castShadow=deck.receiveShadow=true;root.add(deck);
        G.collision?.addPlatform?.({box:true,x:site.x+dx,z:site.z+dz,hw:r*.9,hd:r*.85,top:y+2,thick:2,tag:root.name});
      }
      G.world3d?.addClone?.(root,'watchTower',0,G.world.heightAt(site.x,site.z)+110,0,.58,.2,{collide:false});
      G.world3d?.addClone?.(root,'gazebo',-62,G.world.heightAt(site.x-62,site.z-34)+162,-34,.52,-.3,{collide:false});
    } else {
      for(const [key,dx,dz,scale,yaw] of site.buildings) {
        const x=site.x+dx,z=site.z+dz;
        let y=G.world.heightAt(x,z);
        if(key==='dock'||key==='boat') y=G.world.waterAt(x,z)+.2;
        G.world3d?.addClone?.(root,key,dx,y,dz,scale,yaw);
      }
    }
    scene.add(root);roots.push(root);
  }
  return roots;
}

export const sites = {
  white_spine: [0, -13, 10], red_gorge: [0, -18, 16], shell_beach: [-10, 10, 9],
  mist_fir: [0, -14, 9], gold_plain: [0, -20, 9], reed_bank: [65, -10, 19],
};

export function reserveSites(list) {
  for (const gate of realmGates) {
    const a = sites[gate.id];
    if (a) list.push({ x: gate.x + a[0], z: gate.z + a[1], r: a[2] });
  }
  for(const site of regionalArchitecture) list.push({x:site.x,z:site.z,r:site.r});
}

export function addRealmSites(G, scene) {
  const material = new T.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.83 });
  const groups = [], lods = [];
  const nearPoint = new T.Vector3();
  let rotor, farRotor;
  for (const gate of realmGates) {
    const spec = sites[gate.id];
    if (!spec) continue;
    const group = new T.Group();
    const X = gate.x + spec[0], Z = gate.z + spec[1];
    const ground = (x,z) => G.world.heightAt(X+x,Z+z);
    const y = ground(0,0);
    group.name = `site:${gate.id}`;
    group.position.set(X,0,Z);
    const parts = [], farParts = [], farRotorParts = [], nearMeshes = [], farMeshes = [];
    function addPart(target, geo, color, x, h, z, rx=0, ry=0, rz=0) {
      const g = geo.index ? geo.toNonIndexed() : geo;
      const rgb = new Float32Array(g.attributes.position.count*3), c = new T.Color(color);
      for (let i=0;i<rgb.length;i+=3) c.toArray(rgb,i);
      g.setAttribute('color', new T.BufferAttribute(rgb,3));
      g.rotateZ(rz).rotateX(rx).rotateY(ry).translate(x,h,z);
      target.push(g);
    }
    function part(geo, color, x, h, z, rx=0, ry=0, rz=0) { addPart(parts,geo,color,x,h,z,rx,ry,rz); }
    function farPart(geo, color, x, h, z, rx=0, ry=0, rz=0) { addPart(farParts,geo,color,x,h,z,rx,ry,rz); }
    function batch(list=parts, bucket=nearMeshes, name='near') {
      const geometry = mergeGeometries(list);
      const mesh = new T.Mesh(geometry,material);
      mesh.receiveShadow = true;
      mesh.castShadow = name === 'near';
      mesh.name = `${group.name}:${name}`;
      for (const p of list) p.dispose();
      list.length = 0;
      group.add(mesh);
      bucket.push(mesh);
      return mesh;
    }
    function block(x,z,r,height) {
      const floor=ground(x,z);
      G.collision?.addCollider?.({ x:X+x,z:Z+z,r,y0:floor-1,y1:floor+height,tag:group.name });
    }
    function deck(x,z,hw,hd,top,thick,rot=0) {
      G.collision?.addPlatform?.({box:true,x:X+x,z:Z+z,hw,hd,top,thick,rot,tag:group.name});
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
      for(const [x,z,h,lean] of [[-4,-1,9,.12],[3,0,13,-.18],[6,1,7,-.28]]) {
        const base=ground(x,z)-.5, r=.64+h*.055;
        farPart(cyl(0,r,h,4),0x79cde5,x-Math.sin(lean)*h*.24,base+h*.5,z);
        farPart(stone(r*1.4,.7,r*1.3),0xd4e9f9,x,base+.35,z);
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
      for(const side of [-1,1]) farPart(cyl(2.35,2.85,13,5),0xb65534,side*8,y+6.2,0);
      for(const x of [-3.4,0,3.4]) farPart(stone(2.7,2,2.6),0xc66b3f,x,y+15,0);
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
      for(const [x,z,h,lean] of [[-4,-3,7,-.16],[0,1,6,.19],[5,-1,8,.14]]) {
        const base=ground(x,z);
        farPart(cyl(.17,.37,h+1,6),0x996039,x+lean*h*.5,base+h*.5-.4,z,0,0,-lean);
        for(let j=0;j<6;j++) {
          const a=j*Math.PI/3, d=2.3;
          farPart(cyl(0,.38,d*1.8,4),[0x449560,0x86b749,0x297653][j%3],x+lean*h+Math.cos(a)*d*.5,base+h-.1,z-Math.sin(a)*d*.5,0,a,(j%3)*.1);
        }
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
      farPart(cyl(.62,1.55,20,8),wood,0,y+9.4,0);
      for(let i=0;i<4;i++) farPart(cyl(0,6.1-i*.9,5.5,7),[0x154b48,0x236259,0x39775a][i%3],0,y+7+i*3.1,0,0,i*.16);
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
      farPart(cyl(2.25,3.05,11,8),0xf1d397,0,y+4.9,0);
      farPart(cyl(0,2.75,3.8,6),red,0,y+12.1,0);
      farPart(box(1.2,2.5,.28),wood,0,y+1,2.8);
      for(let i=0;i<4;i++) {
        const a=i*Math.PI/2, x=-2.05*Math.sin(a), h=2.05*Math.cos(a);
        addPart(farRotorParts,box(.42,4.1,.12),linen,0,0,0,0,0,a);
        addPart(farRotorParts,box(.52,.4,.15),red,x,h,0,0,0,a);
      }
      farRotor=batch(farRotorParts,farMeshes,'far-rotor');
      farRotor.position.set(0,y+9.2,3.35);
    } else if (gate.id==='reed_bank') {
      const pathZ = x => Math.sin((x+15)/30*Math.PI*1.35)*3.8 + Math.sin((x+15)/30*Math.PI*2.2)*.75;
      const pathYaw = x => -Math.atan2(pathZ(x+.1)-pathZ(x-.1),.2);
      const top=ground(-15,pathZ(-15))+.35;
      const boards=[0xac7551,0xb7825a,0x945f44,0xc08a5f];
      for(let i=0;i<60;i++) {
        const x=-14.75+i*.5, z=pathZ(x), yaw=pathYaw(x);
        part(box(.48,.16,2.8),boards[i%boards.length],x,top-.08,z,0,yaw);
        deck(x,z,.25,1.4,top,.18,yaw);
      }
      for(let i=0;i<=10;i++) {
        const x=-14.5+i*2.9, z=pathZ(x);
        for(const side of [-1,1]) {
          const rz=z+side*1.31, base=ground(x,rz);
          part(cyl(.1,.15,Math.max(.35,top-base-.1),8),wood,x,(top+base)/2,rz);
          if(i<10) {
            const nextX=x+2.9, nextZ=pathZ(nextX)+side*1.31;
            part(box(3,.12,.13),wood,x+1.45,top+.69,(rz+nextZ)/2,0,pathYaw(x+1.45));
          }
          block(x,rz,.13,top+.85-base);
        }
      }
      for(let x=-5;x<=14;x+=2.5) {
        const center=pathZ(x);
        for(const side of [-1,1]) {
          const rz=center+side*(2.7+(Math.floor((x+5)*3)%3)*.3);
          for(let stem=0;stem<4;stem++) {
            const px=x+(stem%2)*.42-.21, pz=rz+Math.floor(stem/2)*.42-.21;
            if(!G.world.isWater(X+px,Z+pz)) continue;
            const h=.8+(stem*7+Math.round(x*10))%5*.13;
            part(cyl(.025,.055,h,6),[0x687a36,0x829044,0x566b32][stem%3],px,h*.5,pz,0,0,(stem-1.5)*.13);
            part(cyl(.055,.035,.19,6),0x84523b,px,h+.06,pz);
            for(const leafSide of [-1,1]) part(cyl(.008,.035,h*.62,5),0x81934a,px+leafSide*.16,h*.34,pz,0,0,leafSide*.32);
          }
        }
      }
      for(let x=-4;x<=14;x+=3.5) for(const side of [-1,1]) {
        const lx=x, lz=pathZ(x)+side*3.5;
        if(!G.world.isWater(X+lx,Z+lz)) continue;
        const leaf=new T.BufferGeometry(), pts=[0,.04,0], indices=[];
        for(let j=0;j<=8;j++) {
          const a=Math.PI*.12+j*Math.PI*1.76/8;
          pts.push(Math.cos(a)*.58,.04,Math.sin(a)*.58);
          if(j>0) indices.push(0,j+1,j);
        }
        leaf.setAttribute('position',new T.Float32BufferAttribute(pts,3));leaf.setIndex(indices);leaf.computeVertexNormals();
        leaf.setAttribute('uv',new T.Float32BufferAttribute(new Float32Array(pts.length/3*2),2));
        part(leaf,side<0?0x6a9b4d:0x83a956,lx,0,lz);
        part(new T.SphereGeometry(.09,6,4),0xe5cb83,lx,.12,lz);
      }
      for(let i=0;i<12;i++) {
        const x=-13.75+i*2.5,z=pathZ(x);
        farPart(box(2.42,.16,2.8),boards[i%boards.length],x,top-.08,z,0,pathYaw(x));
        if(i%2===0)for(const side of [-1,1]) {
          const rz=z+side*1.31,base=ground(x,rz);
          farPart(cyl(.12,.17,Math.max(.35,top-base-.1),6),wood,x,(top+base)/2,rz);
        }
      }
      for(let x=-3;x<=12;x+=5) for(const side of [-1,1]) {
        const rz=pathZ(x)+side*3.1;
        if(G.world.isWater(X+x,Z+rz)) farPart(cyl(.04,.11,1.5,5),0x748440,x,.72,rz);
      }
    }
    if(parts.length)batch();
    if(farParts.length)batch(farParts,farMeshes,'far');
    if(farMeshes.length) for(const mesh of farMeshes) mesh.visible=false;
    groups.push(group);scene.add(group);
    const bounds = new T.Box3().setFromObject(group);
    lods.push({group,bounds,nearMeshes,farMeshes,near:true,active:true});
  }
  const architecture=addRegionalArchitecture(G,scene);
  return {groups,architecture,update(camera,t) {
    for(const root of architecture)root.visible=root.position.distanceToSquared(camera.position)<900**2;
    for(const state of lods) {
      state.bounds.clampPoint(camera.position,nearPoint);
      const d2=nearPoint.distanceToSquared(camera.position);
      const active=state.active?d2<930**2:d2<900**2;
      if(active!==state.active) {
        state.active=active;
        state.group.visible=active;
      }
      if(!active) continue;
      const near=state.near?d2<180**2:d2<150**2;
      if(near!==state.near) {
        state.near=near;
        for(const mesh of state.nearMeshes) mesh.visible=near;
        for(const mesh of state.farMeshes) mesh.visible=!near;
      }
    }
    if(rotor) rotor.rotation.z=t*.36;
    if(farRotor) farRotor.rotation.z=t*.36;
  }};
}
