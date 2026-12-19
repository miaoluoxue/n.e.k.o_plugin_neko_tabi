// Local depth, wind ripples and a small history of expanding contact rings.
import * as T from 'three';

const waves = `
  vec2 p = poolPoint.xz;
  vec2 bedUV = ((p - poolGrid.xy) / poolGrid.z + 0.5) / vec2(textureSize(poolBed, 0));
  float depth = max(0.0, poolPoint.y - texture2D(poolBed, bedUV).r);
  float t = poolTime;
  vec2 warp = sin(p.yx*vec2(.56,.83)+t*.51)+cos(p*vec2(.87,.37)-t*.39);
  vec2 q = p + .78*warp;
  float a = sin(dot(q,vec2(1.21,.77))+t*1.33);
  float b = cos(dot(q,vec2(-.71,1.77))-t*1.15+a*.8);
  float nearWeight = 1.0-smoothstep(45.0,230.0,length(vViewPosition));
  float ripple = 0.0;
  vec2 slope = vec2(a+.45*b,b-.35*a)*(.006+.04*nearWeight);
  slope += sin(q.yx*vec2(5.3,7.5)+a+b+t)*.029*nearWeight;
  if (nearWeight > 0.0) {
    for(int i=0; i<4; i++) {
      vec4 ring = poolRings[i];
      vec2 delta = p - ring.xy;
      float age = t - ring.z;
      float r = length(delta);
      float band = r - (.18 + age*1.35);
      float weight = (1.0-smoothstep(.0,.32,abs(band))) * (1.0-smoothstep(.0,1.5,age))*ring.w;
      slope += delta / max(.01,r) * weight * sin(band*14.0)*.23;
      ripple += weight;
    }
  }
  vec3 viewDir = normalize(vViewPosition);
  vec3 waveNormal = normalize(mat3(viewMatrix)*vec3(slope.x,1.0,slope.y));
  float rim = pow(1.0-clamp(dot(viewDir,waveNormal),0.0,1.0),3.0);
  float edge = (1.0-smoothstep(.05,.52,depth+.09*a+.06*b))*smoothstep(.0,.08,depth);
  vec3 tint = mix(vec3(.09,.57,.53),vec3(.012,.16,.29),1.0-exp(-depth*.22));
  tint = mix(tint,vec3(.48,.78,.91),rim*.72);
  diffuseColor.rgb = mix(tint,vec3(.84,.98,1.),clamp(edge*(.44+.24*b)+ripple*.48,0.,1.));
  diffuseColor.a = clamp(.26+.70*smoothstep(.0,4.5,depth)+.4*rim+.45*edge+.4*ripple,0.,.96);
`;

export function surfaceWater(world, lake) {
  const d = world?.data;
  const step = d?.step || 10;
  const x0 = lake ? Math.floor((lake.x-lake.hw)/step)*step : d?.bounds.x0 ?? 0;
  const z0 = lake ? Math.floor((lake.z-lake.hd)/step)*step : d?.bounds.z0 ?? 0;
  const width = lake ? Math.ceil((lake.x+lake.hw-x0)/step)+1 : d?.width || 1;
  const height = lake ? Math.ceil((lake.z+lake.hd-z0)/step)+1 : d?.height || 1;
  const bed = new Uint16Array(width*height);
  for (let i=0; i<bed.length; i++) {
    const y = lake ? world?.rawHeightAt?.(x0+(i%width)*step,z0+Math.floor(i/width)*step) : world?.heights?.[i];
    bed[i] = T.DataUtils.toHalfFloat(y ?? -8);
  }
  const texture = new T.DataTexture(bed,width,height,T.RedFormat,T.HalfFloatType);
  texture.minFilter = texture.magFilter = T.LinearFilter;
  texture.needsUpdate = true;
  const time = { value: 0 };
  const rings = Array.from({length:4}, () => new T.Vector4(0,0,-10,0));
  const material = new T.MeshPhongMaterial({transparent:true,depthWrite:false,shininess:82,specular:0x94c9d4});
  material.addEventListener('dispose', () => texture.dispose());
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, {poolTime:time, poolBed:{value:texture}, poolGrid:{value:new T.Vector3(x0,z0,step)}, poolRings:{value:rings}});
    shader.vertexShader = 'varying vec3 poolPoint;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\npoolPoint = (modelMatrix * vec4(position,1.)).xyz;');
    shader.fragmentShader = `varying vec3 poolPoint;
      uniform float poolTime;
      uniform vec4 poolRings[4];
      uniform vec3 poolGrid;
      uniform sampler2D poolBed;\n` + shader.fragmentShader
      .replace('#include <color_fragment>', waves)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = waveNormal;');
  };
  let next = 0, last = -10;
  material.userData.tick = (t, player, speed) => {
    time.value = t;
    const p = player?.pos;
    if (!p || !Number.isFinite(speed) || speed < .2 || speed > 35 || t-last < .28) return;
    if (lake && (Math.abs(p.x-lake.x)>lake.hw || Math.abs(p.z-lake.z)>lake.hd)) return;
    const level = lake?.level ?? 0;
    if (p.y > level+(player.flying ? 2.5 : .05) || p.y < level-1 || !(world?.heightAt?.(p.x,p.z)<level)) return;
    rings[next].set(p.x,p.z,t,Math.min(1,.35+speed*.12));
    next = (next+1)%rings.length;
    last = t;
  };
  return material;
}
