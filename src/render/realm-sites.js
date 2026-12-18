// Local landmark meshes, anchored to the same heights as character movement.
import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { shellBridge, trails } from '../world/realm-routes.js';

const regionalArchitecture = [
  { id:'white_spine', x:-2505, z:-4615, r:12, buildings:[
    ['house',0,0,.79,2.11],['lantern',3.8,.6,.78,.54],['signpost',2,-5,.85,1.7],
  ] },
  { id:'white_spine_range', x:-1345, z:-4810, r:13, buildings:[
    ['watchTower',0,0,.82,.12],['bench',-4,3,1.18,.35],['lantern',3.9,4,.85,.1],
  ] },
  { id:'frost_field', x:2905, z:-3725, r:19, buildings:[
    ['house',0,0,.97,3.08],['house',-10,-7,.78,2.32],['well',7,-5,.85,-.3],
    ['lantern',-3.6,-4,.9,0],['signpost',5,-11,.84,2.6],
  ] },
  { id:'red_gorge', x:-4530, z:-915, r:15, buildings:[
    ['watchTower',0,0,.94,-.85],['gazebo',8,3,.84,-1.1],['signpost',-6,1,.9,-.55],
  ] },
  { id:'mist_fir', x:-2877, z:3365, r:24, buildings:[
    ['sawmill',12,5,.96,-2.85],['house',-13,-5,.94,2.9],['well',-6,3,.8,.7],
    ['bench',4,5,1.2,-2.7],['signpost',-6,-12,.9,2.6],
  ] },
  { id:'gold_plain', x:-85, z:3395, r:19, buildings:[
    ['house',0,0,1.03,-1.65],['well',-7,5,.84,-.45],['marketStand',-9,-6,.88,-1.12],
    ['fence',1.5,6,1,0],['fence',-1.5,6,1,0],['fence',-4.5,6,1,0],
    ['fence',3.8,4.5,1,Math.PI/2],['fence',3.8,1.5,1,Math.PI/2],['signpost',-13,3,.9,-1.4],
  ] },
  { id:'reed_bank', x:665, z:145, r:18, buildings:[
    ['house',0,0,.9,.57],['house',-9,7,.78,1.12],['marketStand',7,-3,.83,-.12],
    ['bench',-2,8,1.2,.33],['lantern',5,4,.84,.5],
  ] },
  { id:'shell_beach', x:3455, z:2945, r:17, buildings:[
    ['house',0,0,.83,-2.01],['marketStand',-4,7,.92,-1.5],['gazebo',6,-6,.95,-1.65],
    ['bench',3,-7,1.15,-1.9],['signpost',-8,0,.82,-1.2],
  ] },
  { id:'south_reef', x:3470, z:2480, r:19, buildings:[
    ['house',0,0,.96,1.03],['house',-8,8,.8,1.68],['watchTower',6,-9,.76,.7],
    ['well',-1,8,.8,.35],['lantern',5,1,.83,1.1],
  ] },
  { id:'twin_falls', x:-368, z:-872, r:12, buildings:[
    ['gazebo',0,0,1.08,2.68],['bench',4,-2,1.22,2.85],['lantern',-3,-2,.81,.3],
  ] },
  { id:'ice_bowl_lake', x:-4930, z:-3120, r:92, buildings:[['watchTower',-60,73,1.05,.7],['house',53,16,.92,-1.1]] },
  { id:'starfrost_field', x:2445, z:-4345, r:80, buildings:[['bellTower',6,6,.78,.4],['gazebo',41,20,.72,-.5]] },
  { id:'cloud_court_isle', x:3950, z:-2870, r:165, floating:true },
  { id:'emerald_terrace', x:4640, z:-820, r:96, buildings:[['gazebo',-18,-2,.82,.2],['watchTower',23,-22,.78,-.7]] },
  { id:'tidal_inner_bay', x:4800, z:300, r:30, buildings:[['watchTower',-20,-2,.95,.2],['dock',-69.55,45.55,.9,Math.PI/4],['boat',-72.1,48.1,.72,Math.PI/4]] },
  { id:'longwind_hills', x:-4510, z:1570, r:110, buildings:[['windmill',-13,9,.95,.1],['signpost',32,24,.82,-.6]] },
  { id:'fir_sea', x:-3350, z:3840, r:120, buildings:[['sawmill',-21,-11,.88,.4],['house',47,13,.84,-.8]] },
  { id:'velvet_grassland', x:-515, z:4480, r:118, buildings:[['windmill',4,23,1.05,.8],['gazebo',43,5,.82,-.3],['well',-36,32,.78,.1]] },
  { id:'coral_shallows', x:3350, z:2840, r:12, buildings:[['watchTower',0,0,.8,1.4],['dock',-59.45,47.45,.82,Math.PI/4],['boat',-62.1,50.1,.68,Math.PI/4]] },
  { id:'atoll_lagoon', x:5070, z:4240, r:110, buildings:[['gazebo',0,0,.84,-.4],['well',-38,26,.76,.2]] },
  { id:'crescent_sandbar', x:500, z:5000, r:108, buildings:[['signpost',0,0,.92,-.4],['gazebo',42,20,.72,.6]] },
  { id:'reed_town', x:770, z:575, r:130, buildings:[['house',-25,-20,.88,.2],['house',28,15,.8,-.7],['marketStand',3,17,.9,0],['windmill',37,-36,.72,.3],['well',-53,28,.7,0]] },
];

function mergeBuildingColours(parts) {
  const first=parts[0], identity=new T.Matrix4();
  let finish;
  for(const part of parts) {
    const g=part.geometry, m=part.material;
    if(part.matrixAutoUpdate) part.updateMatrix();
    if(part.type!=='Mesh' || part.parent!==first.parent || part.children.length || !part.visible ||
       !part.matrix.equals(identity) || part.castShadow!==first.castShadow || part.receiveShadow!==first.receiveShadow ||
       part.morphTargetInfluences || !g.index || g.groups.length || g.drawRange.start || g.drawRange.count<g.index.count ||
       !g.attributes.normal || Object.keys(g.attributes).length!==2 || m?.type!=='MeshStandardMaterial' ||
       m.transparent || m.opacity!==1 || m.alphaTest || m.vertexColors || Object.values(m).some(v=>v?.isTexture)) return null;
    const {uuid,name,color,userData,...settings}=m.toJSON();
    const signature=JSON.stringify(settings);
    if(finish!==undefined && signature!==finish) return null;
    finish=signature;
  }
  const geometries=parts.map(({geometry,material})=>{
    const g=geometry.clone();
    const colors=new Float32Array(g.attributes.position.count*3);
    for(let i=0;i<colors.length;i+=3) material.color.toArray(colors,i);
    return g.setAttribute('color',new T.BufferAttribute(colors,3));
  });
  const geometry=mergeGeometries(geometries,false);
  for(const g of geometries) g.dispose();
  if(!geometry) return null;
  const material=first.material.clone();
  material.color.set(0xffffff);
  material.vertexColors=true;
  return {geometry,material};
}

export function shorelineHeight(G, model, x, z, scale) {
  if (model === 'boat') return G.world.waterAt(x, z) - .09 * scale;
  if (model === 'dock') {
    const deck = G.collision?.spec?.('bld_dock')?.top ?? 3.303;
    return G.world.waterAt(x, z) + .55 - deck * scale;
  }
}

function addRegionalArchitecture(G, scene) {
  const roots=[];
  const batches=new Map();
  const foundationGeometry=new T.BoxGeometry(1,1,1);
  const foundationMaterial=new T.MeshStandardMaterial({color:0x81796b,roughness:.96,flatShading:true});
  for(const site of regionalArchitecture) {
    const root=new T.Group();
    root.name=`architecture:${site.id}`;
    root.position.set(site.x,0,site.z);
    const place=(key,x,y,z,factor,yaw,opts)=>{
      const model=G.world3d?.models?.[key];
      const scale=(model?.scale || 1)*factor;
      const clone=G.world3d?.addClone?.(root,key,x,y,z,scale,yaw,opts);
      if(!clone || model?.animations?.length || batches.get(key)===null) return;
      const parts=[];
      clone.traverse(o=>{if(o.isMesh) parts.push(o);});
      if(parts.length<2) return;
      if(!batches.has(key)) batches.set(key,mergeBuildingColours(parts));
      const batch=batches.get(key);
      if(!batch) return;
      const [first,...rest]=parts;
      first.geometry=batch.geometry;
      first.material=batch.material;
      first.parent.remove(...rest);
    };
    if(site.floating) {
      const stone=new T.MeshStandardMaterial({color:0x667b78,roughness:.94,flatShading:true});
      const topMat=new T.MeshStandardMaterial({color:0x8e9776,roughness:.9,flatShading:true});
      const islands=[[-62,-34,160,20,12], [0,0,108,31,0], [70,52,132,18,9]];
      for(let i=0;i<islands.length;i++) {
        const [dx,dz,up,r]=islands[i], y=G.world.heightAt(site.x+dx,site.z+dz)+up;
        const rock=new T.Mesh(new T.DodecahedronGeometry(1),stone);
        rock.position.set(dx,y-r*.64,dz);rock.scale.set(r*1.45,r*.72,r);rock.castShadow=rock.receiveShadow=true;root.add(rock);
        const radius=r*.92, sides=48;
        const deck=new T.Mesh(new T.CylinderGeometry(radius,r*1.06,2,sides),topMat);
        deck.position.set(dx,y+1,dz);deck.castShadow=deck.receiveShadow=true;root.add(deck);
        G.collision?.addPlatform?.({x:site.x+dx,z:site.z+dz,r:radius*Math.cos(Math.PI/sides),top:y+2,thick:2,tag:root.name});
      }
      place('watchTower',0,G.world.heightAt(site.x,site.z)+110,0,1,.2,{collide:false});
      place('gazebo',-62,G.world.heightAt(site.x-62,site.z-34)+162,-34,1,-.3,{collide:false});
    } else {
      const foundations=new Map();
      for(const [key,dx,dz,scale,yaw] of site.buildings) {
        const x=site.x+dx,z=site.z+dz;
        const shore=shorelineHeight(G,key,x,z,scale);
        let y=shore ?? G.world.heightAt(x,z);
        const size=G.world3d?.models?.[key]?.size;
        if(shore===undefined && size) {
          const hw=size[0]*scale/2,hd=size[2]*scale/2;
          const cs=Math.cos(yaw),sn=Math.sin(yaw);
          let low=y;
          for(const u of [-hw,0,hw]) for(const v of [-hd,0,hd]) {
            const h=G.world.heightAt(x+u*cs+v*sn,z-u*sn+v*cs);
            y=Math.max(y,h);low=Math.min(low,h);
          }
          if(y-low>.08) {
            const depth=y-low+.15;
            const base=new T.Mesh(foundationGeometry,foundationMaterial);
            base.name=`foundation:${key}`;
            base.scale.set(hw*2+.12,depth,hd*2+.12);
            base.position.set(dx,y-depth/2,dz);
            base.rotation.y=yaw;
            if(!foundations.has(key)) foundations.set(key,[]);
            foundations.get(key).push(base);
            G.collision?.addPlatform?.({box:true,x,z,hw:hw+.06,hd:hd+.06,rot:yaw,top:y,thick:depth,tag:base.name});
            G.collision?.addCollider?.({box:true,x,z,hw:hw+.06,hd:hd+.06,rot:yaw,y0:y-depth,y1:y,tag:base.name});
          }
        }
        place(key,dx,y,dz,scale,yaw);
      }
      for(const bases of foundations.values()) {
        let mesh=bases[0];
        if(bases.length>1) {
          mesh=new T.InstancedMesh(foundationGeometry,foundationMaterial,bases.length);
          mesh.name=bases[0].name;
          for(let i=0;i<bases.length;i++) {
            bases[i].updateMatrix();
            mesh.setMatrixAt(i,bases[i].matrix);
          }
        }
        mesh.castShadow=mesh.receiveShadow=true;
        root.add(mesh);
      }
    }
    scene.add(root);roots.push(root);
  }
  return roots;
}

export const sites = {
  white_spine: [0, -13, 10], red_gorge: [0, -18, 16], shell_beach: [-10, 10, 9],
  mist_fir: [0, -14, 9], gold_plain: [0, -20, 9], reed_bank: [65, -10, 19],
  frost_field: [-50, 35, 18],
};

const formations = Object.entries(sites).map(([id,[dx,dz,r]])=>{
  const [x,z]=trails[id][0];
  return {id,x:x+dx,z:z+dz,r};
});
formations.push({id:'tide_arch',x:3395,z:2970,r:17});

export function reserveSites(list) {
  list.push({x:shellBridge[0],z:shellBridge[1],r:5});
  for(const {x,z,r} of formations) list.push({x,z,r});
  for(const {x,z,r,buildings} of regionalArchitecture) {
    list.push({x,z,r});
    for(const [,dx,dz] of buildings || []) {
      if(Math.hypot(dx,dz)+5>r) list.push({x:x+dx,z:z+dz,r:6});
    }
  }
}

export function addRealmSites(G, scene) {
  const material = new T.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.83 });
  const groups = [], lods = [];
  const nearPoint = new T.Vector3();
  let rotor, farRotor;
  for (const gate of formations) {
    const group = new T.Group();
    const {x:X,z:Z}=gate;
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
    } else if (gate.id==='frost_field') {
      const faces=[0x4c9cad,0x73c1d0,0x6bb5c9,0x94d3dd];
      const columns=[[-11,1,2.7,6.2],[-7.3,-1,3.1,10],[-3,-2.4,3.2,14.5],
        [1.4,-2,3,12.6],[5.4,-.4,2.9,9.2],[9.5,1,2.8,6.8],[12.5,3,2,4.5]];
      for(const [i,[x,z,r,h]] of columns.entries()) {
        const base=ground(x,z),top=base+h,turn=i*.76;
        part(cyl(r*.78,r,h+1,6),faces[i%4],x,base+h*.5-.5,z,0,turn);
        part(cyl(r*.73,r*.82,.56,6),0xe7f6fc,x,top+.2,z,0,turn);
        part(stone(r*.69,.42,r*.66),0xf6fbff,x-.21,top+.42,z+.1,0,turn);
        for(let j=-1;j<=1;j++) {
          const drop=1.4+((i+2)*(j+4)%7)*.31;
          part(cyl(.24,.035,drop,5),0xb7edf4,x+j*r*.35,top-drop*.5,z+r*.73,0,turn);
        }
        part(stone(r*.82,r*.52,r*.61),0x9ac8d7,x+.2,base+.2,z+r*.72,0,turn);
        part(stone(r*.72,r*.27,r*.56),0xe6f4fb,x+.2,base+r*.43,z+r*.73,0,turn);
        farPart(cyl(r*.79,r,h+1,5),faces[i%4],x,base+h*.5-.5,z,0,turn);
        farPart(cyl(r*.73,r*.82,.66,5),0xf1faff,x,top+.22,z,0,turn);
        block(x,z,r*.83,h+.48);
        G.collision?.addPlatform?.({x:X+x,z:Z+z,r:r*.62,top:top+.48,thick:h+.48,tag:group.name});
      }
    } else if (gate.id==='tide_arch') {
      const rot=1.48,cs=Math.cos(rot),sn=Math.sin(rot);
      const outline=[[-13,-4],[-12.4,3],[-11.1,6.3],[-10.4,10.5],[-7.8,12.1],[-3.5,11.2],
        [-1,11.8],[3.8,10.3],[6.9,12.5],[10.1,11],[11.6,6.1],[13.1,3.4],[14,-4],
        [5.9,-4],[5.2,2.1],[4.1,5.2],[1.7,6.9],[-1.4,7.4],[-4.6,5.7],[-5.8,2.4],[-6.3,-4]];
      const shape=new T.Shape(outline.map(([x,h])=>new T.Vector2(x,h)));
      const cliff=new T.ExtrudeGeometry(shape,{depth:5.2,bevelEnabled:true,bevelSegments:1,bevelSize:.36,bevelThickness:.54});
      cliff.translate(0,0,-2.6);
      const points=cliff.attributes.position;
      for(let i=0;i<points.count;i++) {
        const x=points.getX(i),h=points.getY(i);
        points.setZ(i,points.getZ(i)*(1+.12*Math.sin(x*.73+h*.44)+.07*Math.cos(h*1.7)));
      }
      cliff.computeVertexNormals();
      part(cliff,0x887765,0,0,0,0,rot);
      farPart(new T.ExtrudeGeometry(shape,{depth:5.6,bevelEnabled:false}).translate(0,0,-2.8),0xa5866e,0,0,0,0,rot);
      for(const side of [-1,1]) {
        const u=side*9.3,x=u*cs,z=-u*sn;
        G.collision?.addCollider?.({box:true,x:X+x,z:Z+z,hw:3.55,hd:2.95,rot,y0:ground(x,z)-1,y1:11.9,tag:group.name});
        const strata=[0x685c55,0x877564,0xa98a6b,0x92755e,0xb69b78,0xc0a886];
        for(const face of [-1,1]) for(let i=0;i<strata.length;i++) {
          const along=side*(9.15+.48*Math.sin(i*2.5+face));
          const across=face*(2.48+.36*Math.cos(i*3.6+side));
          const tall=1.23+.36*Math.sin(i*1.7+face);
          part(stone(4.12-i*.15,tall,1.36),strata[i],along*cs+across*sn,.48+i*1.94,-along*sn+across*cs,0,rot,.08*side);
        }
        part(stone(3.3,1.37,2.65),0x8b8962,x,11.22,z,0,rot);
        part(stone(2.8,.65,2.23),0x778750,x,12.04,z,0,rot);
        farPart(stone(3.1,1.1,2.65),0x80885b,x,11.52,z,0,rot);
        for(let i=0;i<6;i++) {
          const a=i*2.4,u=side*(10.5+Math.sin(a)*2.4),v=Math.cos(a)*4;
          const px=u*cs+v*sn,pz=-u*sn+v*cs;
          const height=.8+i%3*.4;
          part(stone(1.9,height,1.5),i%2?0x706360:0x99826c,px,.05,pz,0,a);
          block(px,pz,1.35,height-ground(px,pz));
        }
      }
      for(const face of [-1,1]) for(let i=-2;i<=2;i++) {
        const u=i*2.15,v=face*(2.73+.2*Math.sin(i*3.4));
        part(stone(2.34,1.17,1.07),i%2?0xa68c72:0xab927c,u*cs+v*sn,9.48-.21*i,-u*sn+v*cs,0,rot,-.1);
      }
      for(const [u,top,under] of [[-9,12.1,5],[-4.5,11.4,5.7],[0,11.4,7.15],[4.5,10.9,5.1],[9,12.1,5]]) {
        deck(u*cs,-u*sn,2.25,2.25,top,top-under,rot);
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
      const [bx,bz]=shellBridge, [ax,az]=trails.shell_beach[0];
      const cx=bx-X,cz=bz-Z,rot=-Math.atan2(bz-az,bx-ax);
      const cs=Math.cos(rot),sn=Math.sin(rot),top=ground(cx,cz)+.29;
      const planks=[0xa36b46,0xc28c60,0xb87b52,0x98613e];
      for(let i=0;i<24;i++) {
        const u=(i-11.5)*.3;
        part(box(.29,.16,2.6),planks[i%4],cx+u*cs,top-.08,cz-u*sn,0,rot);
      }
      deck(cx,cz,3.6,1.3,top,.16,rot);
      farPart(box(7.2,.2,2.6),0xb17c54,cx,top-.1,cz,0,rot);
      for(const side of [-1,1]) {
        const x=cx+side*1.2*sn,z=cz+side*1.2*cs;
        part(box(7.15,.2,.18),wood,x,top-.24,z,0,rot);
        part(box(7.05,.12,.14),wood,x,top+.79,z,0,rot);
        farPart(box(7.05,.14,.16),wood,x,top+.79,z,0,rot);
        G.collision?.addCollider?.({box:true,x:X+x,z:Z+z,hw:3.54,hd:.1,rot,y0:top,y1:top+.91,tag:group.name});
        for(const u of [-3.4,0,3.4]) {
          const px=x+u*cs,pz=z-u*sn,base=ground(px,pz)-.14,cap=top+.91;
          part(box(.18,cap-base,.18),wood,px,(base+cap)/2,pz,0,rot);
          part(box(.22,.08,.22),0xdbac73,px,cap,pz,0,rot);
          farPart(box(.18,cap-base,.18),wood,px,(base+cap)/2,pz,0,rot);
        }
      }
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
      farPart(box(1.4,2.55,.38),wood,0,y+1,3);
      for(let i=0;i<4;i++) {
        const a=i*Math.PI/2, sn=Math.sin(a), cs=Math.cos(a);
        addPart(farRotorParts,box(.19,6.4,.19),wood,-3.2*sn,3.2*cs,0,0,0,a);
        addPart(farRotorParts,box(1.4,4.3,.12),linen,-3.8*sn+.795*cs,3.8*cs+.795*sn,0,0,0,a);
        addPart(farRotorParts,box(1.4,.45,.12),red,-6.175*sn+.795*cs,6.175*cs+.795*sn,0,0,0,a);
      }
      addPart(farRotorParts,cyl(.28,.28,2.3,6),wood,0,0,-.8,Math.PI/2);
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
      for(const side of [-1,1]) {
        let previousX,previousZ;
        for(let i=0;i<=10;i++) {
          const center=-14.5+i*2.9, facing=pathYaw(center);
          const x=center+side*1.31*Math.sin(facing), z=pathZ(center)+side*1.31*Math.cos(facing);
          const bottom=Math.min(ground(x,z)-.12,top-.25), cap=top+.85;
          part(cyl(.1,.15,cap-bottom,8),wood,x,(bottom+cap)/2,z);
          farPart(cyl(.11,.15,cap-bottom,4),wood,x,(bottom+cap)/2,z);
          G.collision?.addCollider?.({x:X+x,z:Z+z,r:.13,y0:bottom,y1:cap,tag:group.name});
          if(i>0) {
            const dx=x-previousX, dz=z-previousZ, length=Math.hypot(dx,dz), yaw=-Math.atan2(dz,dx);
            const mx=(x+previousX)/2, mz=(z+previousZ)/2;
            part(box(length,.12,.13),wood,mx,top+.69,mz,0,yaw);
            farPart(box(length,.12,.13),wood,mx,top+.69,mz,0,yaw);
            G.collision?.addCollider?.({box:true,x:X+mx,z:Z+mz,hw:length/2,hd:.065,rot:yaw,y0:top+.63,y1:top+.75,tag:group.name});
          }
          previousX=x;previousZ=z;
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
  for(const group of architecture) {
    const bounds=new T.Box3().setFromObject(group);
    if(!bounds.isEmpty()) lods.push({group,bounds,active:true});
  }
  let low = false;
  function setQuality(quality) {
    low = quality === 'low' || quality === 'mobile';
  }
  return {groups,architecture,setQuality,update(camera,t) {
    const range = low ? 520 : 900;
    const detail = low ? 80 : 150;
    for(const state of lods) {
      state.bounds.clampPoint(camera.position,nearPoint);
      const d2=nearPoint.distanceToSquared(camera.position);
      const active=d2<(state.active ? range+30 : range)**2;
      if(active!==state.active) {
        state.active=active;
        state.group.visible=active;
      }
      if(!active || !state.nearMeshes) continue;
      const near=d2<(state.near ? detail+30 : detail)**2;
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
