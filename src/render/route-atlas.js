// Sparse half-metre ground masks for footpaths, creek banks and downstream ripples.
import * as T from 'three';
import { trails, creeks } from '../world/realm-routes.js';

const TILE=64, CELLS=128, STRIDE=CELLS+2, ORIGIN=128, REACH=4;
let atlas;

export function routeAtlas() {
  if(atlas) return atlas;
  const tiles=new Map();
  for(const [channel,lines] of [trails,creeks].entries()) {
    for(const line of Object.values(lines)) {
      let distance=0;
      for(let k=1;k<line.length;k++) {
        const [x,z]=line[k-1], [bx,bz]=line[k];
        const dx=bx-x,dz=bz-z,length=Math.hypot(dx,dz);
        const segment={x,z,dx,dz,length,distance,channel};
        const margin=REACH+.5;
        const i0=Math.floor((Math.min(x,bx)-margin)/TILE),i1=Math.floor((Math.max(x,bx)+margin)/TILE);
        const j0=Math.floor((Math.min(z,bz)-margin)/TILE),j1=Math.floor((Math.max(z,bz)+margin)/TILE);
        for(let i=i0;i<=i1;i++) for(let j=j0;j<=j1;j++) {
          const key=(j+ORIGIN)*256+i+ORIGIN;
          if(!tiles.has(key)) tiles.set(key,{i,j,segments:[]});
          tiles.get(key).segments.push(segment);
        }
        distance+=length;
      }
    }
  }
  // The first 256 rows contain the page lookup; each page has a one-pixel gutter.
  const columns=Math.ceil(Math.sqrt(tiles.size)),width=columns*STRIDE;
  const height=256+Math.ceil(tiles.size/columns)*STRIDE;
  const pixels=new Uint8Array(width*height*4);
  let index=0;
  for(const {i,j,segments} of tiles.values()) {
    const col=index%columns,row=Math.floor(index/columns);
    const lookup=((j+ORIGIN)*width+i+ORIGIN)*4;
    pixels[lookup]=col+1;pixels[lookup+1]=row+1;
    const left=col*STRIDE+1,top=256+row*STRIDE+1;
    for(const {x,z,dx,dz,length,distance,channel} of segments) {
      const startX=(x-i*TILE)*2,startZ=(z-j*TILE)*2;
      const x0=Math.max(-1,Math.floor(startX+Math.min(0,dx*2)-REACH*2));
      const x1=Math.min(CELLS,Math.ceil(startX+Math.max(0,dx*2)+REACH*2));
      const z0=Math.max(-1,Math.floor(startZ+Math.min(0,dz*2)-REACH*2));
      const z1=Math.min(CELLS,Math.ceil(startZ+Math.max(0,dz*2)+REACH*2));
      for(let v=z0;v<=z1;v++) for(let u=x0;u<=x1;u++) {
        const a=(u+.5-startX)*.5,b=(v+.5-startZ)*.5;
        const t=Math.max(0,Math.min(1,(a*dx+b*dz)/(length*length)));
        const d=Math.hypot(a-t*dx,b-t*dz);
        const value=Math.round(255*(1-d/REACH));
        const o=((top+v)*width+left+u)*4;
        if(value<=pixels[o+channel]) continue;
        pixels[o+channel]=value;
        if(channel===1) {
          const phase=(distance+t*length)*Math.PI*.5;
          pixels[o+2]=Math.round(127.5*(1+Math.cos(phase)));
          pixels[o+3]=Math.round(127.5*(1+Math.sin(phase)));
        }
      }
    }
    index++;
  }
  atlas=new T.DataTexture(pixels,width,height);
  atlas.name='realm-route-atlas';
  atlas.minFilter=atlas.magFilter=T.LinearFilter;
  atlas.generateMipmaps=false;
  atlas.needsUpdate=true;
  return atlas;
}

export function onRoute(x,z,pad=0) {
  const i=Math.floor(x/TILE),j=Math.floor(z/TILE);
  if(i < -ORIGIN || i>=ORIGIN || j < -ORIGIN || j>=ORIGIN) return false;
  const {data,width}=routeAtlas().image;
  const entry=((j+ORIGIN)*width+i+ORIGIN)*4;
  if(!data[entry]) return false;
  const u=(data[entry]-1)*STRIDE+1+Math.floor((x-i*TILE)*2);
  const v=256+(data[entry+1]-1)*STRIDE+1+Math.floor((z-j*TILE)*2);
  const o=(v*width+u)*4;
  return Math.max(data[o],data[o+1])>Math.max(0,255*(1-(1.9+pad)/REACH));
}

export const routeLookup = `
uniform sampler2D rrAtlas;
vec4 rrSample(vec2 p) {
  vec2 page=p/${TILE}.0;
  ivec2 key=ivec2(floor(page))+ivec2(${ORIGIN});
  if(any(lessThan(key,ivec2(0))) || any(greaterThanEqual(key,ivec2(256)))) return vec4(0.);
  vec2 slot=floor(texelFetch(rrAtlas,key,0).rg*255.+.5);
  if(slot.x<.5) return vec4(0.);
  vec2 pixel=(slot-1.)*${STRIDE}.0+vec2(1.,257.)+fract(page)*${CELLS}.0;
  return textureLod(rrAtlas,pixel/vec2(textureSize(rrAtlas,0)),0.);
}
float rrGrowth(vec2 p) {
  vec2 mask=rrSample(p).rg;
  return 1.-smoothstep(.38,.64,max(mask.r,mask.g));
}
`;

export const routeShader = routeLookup + `
vec3 rrTint(vec3 base,vec2 p,float time) {
  vec4 route=rrSample(p);
  if(max(route.r,route.g)<.12) return base;
  vec2 d=(1.-route.rg)*${REACH}.0;
  float grain=sin(p.x*3.4+sin(p.y*2.7))*.055+sin(dot(p,vec2(.61,.47)))*.12;
  float path=1.-smoothstep(1.01,1.71,d.x+grain);
  float wear=1.-smoothstep(.06,.19,abs(d.x-.64+grain*.21));
  vec3 dirt=mix(vec3(.29,.183,.092),vec3(.56,.405,.231),.52+grain*1.6);
  dirt=mix(dirt,vec3(.51,.55,.54),smoothstep(.45,.8,base.b)*.72);
  base=mix(base,dirt*(1.-.16*wear),path*.86);
  if(route.g<.12) return base;
  float bend=.14*sin(dot(p,vec2(.63,.39)))+.09*sin(p.y*1.08-p.x*.81);
  float edge=d.y+grain*.8+bend;
  float bank=1.-smoothstep(1.18,2.25,edge);
  float water=1.-smoothstep(.81,1.15,edge);
  vec3 gravel=mix(base*.64,vec3(.165,.137,.086),.45);
  base=mix(base,gravel*(1.+grain),bank*.87);
  float eddy=sin(dot(p,vec2(1.42,1.73))+grain*4.)+sin(p.x*2.16-p.y*1.14);
  float phase=time*2.05+eddy*.72+grain*3.;
  float flow=dot(route.ba*2.-1.,vec2(cos(phase),sin(phase)));
  float ripples=sin(p.x*5.4+p.y*3.9+eddy*1.8-time*1.35);
  float shimmer=smoothstep(.55,.97,flow)*smoothstep(.32,.94,ripples);
  float shallows=smoothstep(.18,1.12,edge+eddy*.064);
  vec3 stream=mix(vec3(.031,.187,.196),vec3(.152,.379,.32),shallows);
  stream+=vec3(.34,.47,.45)*shimmer*(.41+.46*shallows)+grain*.095+flow*.014;
  return mix(base,stream,water*.94);
}
`;
