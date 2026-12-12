// Shares soft interior surfaces, room-scale wood and tile detail, and a fixed pool of local bounce lights.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const PALETTE = {
  M_Wood_Warm: [0xc7a67e, 0.83], M_Wood_Light: [0xd7bea0, 0.84],
  M_Trim_White: [0xf0e7d8, 0.78], M_Fabric_Cream: [0xeee4d3, 0.97],
  M_Fabric_Blue: [0x9aafba, 0.97], M_Fabric_Pink: [0xd3b9be, 0.97],
  M_Door_Blue: [0x91a9b5, 0.82], M_Tile_Cream: [0xdedbd0, 0.88],
  M_Brass: [0xad956c, 0.42], M_Metal_Dark: [0x5e6970, 0.5],
};

const HEADER = `
varying vec3 vRoomPoint;
float roomEdge(float width, float d) { return 1.0-smoothstep(width, width+max(fwidth(d),0.001),d); }
bool roomWet(vec3 p) { return p.y>3.1 && p.x>0.65 && ((p.z< -3.8) || (p.x<2.95 && p.z< -1.8)); }
vec3 roomTile(vec3 p, bool wall) {
  vec2 uv=wall ? vec2(p.x+p.z,p.y) : p.xz;
  vec2 edge=min(fract(uv/0.45),1.0-fract(uv/0.45))*0.45;
  float joint=max(roomEdge(0.0018,edge.x),roomEdge(0.0018,edge.y));
  return mix(vec3(0.79,0.81,0.77),vec3(0.60,0.62,0.58),joint*0.28);
}
`;

function surfaceShader(role, origin) {
  return (shader) => {
    const partition = role.includes('partition') ? `transformed.y=min(transformed.y,${role.endsWith('2') ? 3.27 : 0.57}+1.05-${origin.y});` : '';
    shader.vertexShader = 'varying vec3 vRoomPoint;\n' + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n${partition}\nvRoomPoint=transformed+vec3(${origin.x},${origin.y},${origin.z});`);
    let body = '';
    if (role.startsWith('floor')) body = `
      float row=floor(vRoomPoint.z/0.24);
      vec2 plank=vec2((vRoomPoint.x+mod(row,3.0)*0.56)/1.7,vRoomPoint.z/0.24);
      vec2 edge=min(fract(plank),1.0-fract(plank))*vec2(1.7,0.24);
      float seam=max(roomEdge(0.0012,edge.x),roomEdge(0.0012,edge.y));
      float variation=0.97+0.04*fract(sin(row*53.31)*173.37);
      diffuseColor.rgb*=variation*(1.0-0.19*seam);
      if(roomWet(vRoomPoint)) diffuseColor.rgb=roomTile(vRoomPoint,false);`;
    if (role.startsWith('wall')) body = `
      float floorY=vRoomPoint.y>3.1?3.27:0.57;
      float skirt=1.0-smoothstep(0.10,0.115,vRoomPoint.y-floorY);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(0.85,0.81,0.73),skirt*0.65);
      if(roomWet(vRoomPoint)) diffuseColor.rgb=roomTile(vRoomPoint,true);`;
    shader.fragmentShader = HEADER + shader.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n' + body);
    if (role.startsWith('floor') || role === 'wood') shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', THREE.ShaderChunk.map_fragment.replace('diffuseColor *= sampledDiffuseColor;', 'diffuseColor *= vec4(mix(vec3(1.0),sampledDiffuseColor.rgb,0.12),sampledDiffuseColor.a);'));
  };
}

export function createInteriorFinish(grain = null, origin = { x: 0, y: 0.35, z: -2.0075 }) {
  const cache = new Map(), sources = new WeakMap(), bulbs = new Set(), hooked = new Set();
  let referenceHook = null;
  function connect(m) {
    if (!referenceHook || hooked.has(m) || m.transparent) return;
    m.userData.surface = 'none';
    m.userData.look = { rim: 0.015, wrap: 0.28, shadowTint: 0.22, detail: 0, bump: 0, fine: 0 };
    referenceHook(m);
    hooked.add(m);
    m.needsUpdate = true;
  }
  function material(original, role = 'furniture', tint = null) {
    const previous = sources.get(original);
    const source = previous?.source || original;
    const wood = /^M_Wood_/.test(source.name);
    const kind = role === 'furniture' && wood ? 'wood' : role;
    const key = `${source.uuid}:${kind}:${tint || ''}`;
    if (cache.has(key)) return cache.get(key);
    const m = source.clone(), style = PALETTE[source.name];
    if (style) { m.color.setHex(style[0]); m.roughness = style[1]; }
    if (kind.startsWith('floor')) { m.name = 'M_Interior_Oak'; m.color.setHex(0xd1b58e); m.roughness = 0.88; }
    if (kind.startsWith('wall')) { m.name = 'M_Interior_Paint'; m.color.setHex(0xeee5d6); m.roughness = 0.96; m.map = null; m.bumpMap = null; }
    if (tint) m.color.set(tint);
    if ((kind.startsWith('floor') || kind === 'wood') && grain) { m.map = grain; m.bumpMap = grain; m.bumpScale = 0.003; }
    if (source.name === 'M_WarmLight') { m.emissive.setHex(0xffd19a); bulbs.add(m); }
    if (source.name === 'M_Screen') { m.emissive?.setHex(0x728d9a); m.emissiveIntensity = 0.08; m.roughness = 0.35; }
    if (m.transparent) { m.depthWrite = false; m.forceSinglePass = true; }
    m.onBeforeCompile = surfaceShader(kind, origin);
    m.customProgramCacheKey = () => `room-finish-v1:${kind}`;
    sources.set(m, { source, role: kind });
    cache.set(key, m);
    connect(m);
    return m;
  }
  return {
    material,
    cutaway(name, original) {
      if (/^SM_(Curtain|SliderCurtain|Casing|Munt|Win_)/.test(name) && !/_Glass$/.test(name)) return null;
      if (/^SM_Slider_[BLRT]$/.test(name)) return null;
      if (original?.name === 'M_Interior_Dark') return null;
      if (/^SM_(WinBack_|BackWin\d+_Back)/.test(name)) return null;
      if (/^SM_Floor_[12]F$/.test(name)) return material(original, `floor:${name.includes('2F') ? 2 : 1}`);
      if (/^SM_(Wall_|Part_)/.test(name)) return material(original, `wall:${name.startsWith('SM_Part_') ? 'partition:' : ''}${name.includes('2F') ? 2 : 1}`);
      if (/^SM_Stair_/.test(name)) return material(original, 'wood');
      return original;
    },
    furniture(scene) {
      scene.updateMatrixWorld(true);
      const inverse = scene.matrixWorld.clone().invert(), matrix = new THREE.Matrix4(), buckets = new Map();
      scene.traverse((o) => {
        if (!o.isMesh || !o.material) return;
        const m = material(o.material);
        const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
        matrix.multiplyMatrices(inverse, o.matrixWorld);
        g.applyMatrix4(matrix);
        for (const key of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(key)) g.deleteAttribute(key);
        if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
        if (!buckets.has(m)) buckets.set(m, []);
        buckets.get(m).push(g);
      });
      scene.clear();
      for (const [m, parts] of buckets) {
        const geometry = mergeGeometries(parts, false);
        if (!geometry) continue;
        const mesh = new THREE.Mesh(geometry, m);
        scene.add(mesh);
        for (const part of parts) if (part !== geometry) part.dispose();
      }
    },
    connectReference(hook) { if (typeof hook === 'function') { referenceHook = hook; for (const m of cache.values()) connect(m); } },
    updateEmission(level) { for (const m of bulbs) m.emissiveIntensity = 0.15 + level * 0.7; },
  };
}

export function roomLightLevel(mood, cloud = 0) {
  const night = Math.min(1, Math.max(0, mood?.night || 0));
  const dusk = Math.min(1, Math.max(0, mood?.dusk || 0));
  return Math.min(1, Math.max(night, dusk * 0.8) + Math.max(0, cloud - 0.6) * 0.25);
}

export function createRoomLighting(world3d) {
  const shared = world3d.furnitureView?.lamps;
  const lights = shared ? shared.map((l) => l.light) : [new THREE.PointLight(0xffdfba, 0, 6.8, 2), new THREE.PointLight(0xffdfba, 0, 6.8, 2)];
  const day = new THREE.Color(0xfff0db), night = new THREE.Color(0xffd5a6);
  if (!shared) for (const light of lights) { light.castShadow = false; world3d.homeGroup.add(light); }
  let gain = 1;
  return {
    lights,
    setQuality(quality) { gain = quality === 'low' || quality === 'mobile' ? 0.72 : 1; },
    update(G, mood, cloud = 0) {
      const cut = G.interior?.cutaway;
      const on = cut?.active && G.homestead?.packed === false;
      const dark = roomLightLevel(mood, cloud);
      const upper = cut?.floor === '2F';
      const data = G.homestead?.data;
      const floor = upper ? 3.27 : 0.57;
      const anchors = data?.lighting?.[upper ? '2F' : '1F'];
      for (let i = 0; i < lights.length; i++) {
        const p = anchors?.[i];
        lights[i].position.set(p?.[0] ?? (i ? 2.4 : -2.6), floor + (p?.[1] ?? 1.9), p?.[2] ?? -2.6);
        lights[i].color.copy(day).lerp(night, dark);
        lights[i].intensity = on ? (3 + dark * 6 + cloud * 1.5) * gain : 0;
      }
      world3d.cabinShell?.interiorFinish?.updateEmission(dark);
    },
  };
}
