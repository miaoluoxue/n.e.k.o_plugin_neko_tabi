// Draws room wallpaper as thin patterned sheets on the inner wall faces: one mesh and one draw per shown floor.
import * as THREE from 'three';
import { wallFaces, wallsFromData } from '../furniture/wallpaper.js';

const PATTERNS = { plain: 0, stripe: 1, dot: 2, check: 3, diamond: 4, wainscot: 5 };
const SIDES = { front: 0, back: 1, left: 2, right: 3, inner: 4 };
const FLOORS = ['1F', '2F'];

const VERT_HEAD = `
attribute vec3 aBase;
attribute vec3 aInk;
attribute vec3 aPat;
attribute vec2 aWall;
varying vec3 vBase;
varying vec3 vInk;
varying vec3 vPat;
varying vec2 vWall;
`;

const FRAG_HEAD = `
uniform vec4 uHide;
varying vec3 vBase;
varying vec3 vInk;
varying vec3 vPat;
varying vec2 vWall;
float aaStep(float e, float x) { float w = max(fwidth(x), 1e-4); return smoothstep(e - w, e + w, x); }
vec3 wallpaperColor() {
  float kind = floor(vPat.x + 0.5);
  float s = max(vPat.y, 0.05);
  vec2 p = vWall / s;
  float m = 0.0;
  vec3 col;
  if (kind > 4.5) {
    float wood = 1.0 - aaStep(0.95, vWall.y);
    float rail = aaStep(0.95, vWall.y) * (1.0 - aaStep(1.03, vWall.y));
    float groove = aaStep(0.9, fract(p.x));
    col = mix(vBase, vInk * (1.0 - 0.25 * groove), wood);
    col = mix(col, vInk * 1.35, rail);
  } else {
    if (kind > 3.5) {
      vec2 q = vec2(p.x + p.y, p.x - p.y);
      float d = min(abs(fract(q.x) - 0.5), abs(fract(q.y) - 0.5));
      m = 1.0 - aaStep(0.07, d);
    } else if (kind > 2.5) {
      m = 0.5 * (aaStep(0.5, fract(p.x)) + aaStep(0.5, fract(p.y)));
    } else if (kind > 1.5) {
      vec2 q = p;
      q.x += 0.5 * mod(floor(q.y), 2.0);
      m = 1.0 - aaStep(0.17, length(fract(q) - 0.5));
    } else if (kind > 0.5) {
      m = aaStep(0.62, fract(p.x));
    }
    col = mix(vBase, vInk, m);
  }
  float skirt = 1.0 - aaStep(0.09, vWall.y);
  return mix(col, vec3(0.86, 0.82, 0.76), skirt);
}
`;

function makeMaterial() {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, metalness: 0 });
  mat.name = 'M_Wallpaper';
  const hide = { value: new THREE.Vector4(0, 0, 0, 0) };
  mat.userData.hide = hide;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uHide = hide;
    shader.vertexShader = VERT_HEAD + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
  vBase = aBase; vInk = aInk; vPat = aPat; vWall = aWall;`);
    shader.fragmentShader = FRAG_HEAD + shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
  float side = floor(vPat.z + 0.5);
  if ((side < 0.5 && uHide.x > 0.5) || (side > 0.5 && side < 1.5 && uHide.y > 0.5)
    || (side > 1.5 && side < 2.5 && uHide.z > 0.5) || (side > 2.5 && side < 3.5 && uHide.w > 0.5)) discard;
  diffuseColor.rgb = wallpaperColor();`);
  };
  return mat;
}

// Packs the papered faces of one floor into a geometry; null when no face on that floor is papered.
export function buildWallpaperGeometry(faces, floor, paperOf, specOf) {
  const list = [];
  for (const f of faces) {
    if (f.floor !== floor) continue;
    const spec = specOf(paperOf(f.room));
    if (spec && (f.side !== 'inner' || f.y0 < f.floorY + 1.05)) list.push({ f: f.side === 'inner' ? { ...f, y1: Math.min(f.y1, f.floorY + 1.05) } : f, spec });
  }
  if (!list.length) return null;
  const n = list.length * 6;
  const pos = new Float32Array(n * 3);
  const nor = new Float32Array(n * 3);
  const base = new Float32Array(n * 3);
  const ink = new Float32Array(n * 3);
  const pat = new Float32Array(n * 3);
  const wall = new Float32Array(n * 2);
  const cb = new THREE.Color();
  const ci = new THREE.Color();
  let v = 0;
  for (const { f, spec } of list) {
    cb.set(spec.base);
    ci.set(spec.ink || spec.base);
    const kind = PATTERNS[spec.pattern] ?? 0;
    const side = SIDES[f.side] ?? 4;
    // Corners in an order that winds counter-clockwise seen from the room side.
    const flip = f.axis === 'z' ? f.n < 0 : f.n > 0;
    const ts = flip ? [f.t1, f.t0, f.t0, f.t1, f.t0, f.t1] : [f.t0, f.t1, f.t1, f.t0, f.t1, f.t0];
    const ys = [f.y0, f.y0, f.y1, f.y0, f.y1, f.y1];
    for (let i = 0; i < 6; i++) {
      const t = ts[i];
      const o = v * 3;
      if (f.axis === 'z') { pos[o] = t; pos[o + 1] = ys[i]; pos[o + 2] = f.at; nor[o + 2] = f.n; }
      else { pos[o] = f.at; pos[o + 1] = ys[i]; pos[o + 2] = t; nor[o] = f.n; }
      base[o] = cb.r; base[o + 1] = cb.g; base[o + 2] = cb.b;
      ink[o] = ci.r; ink[o + 1] = ci.g; ink[o + 2] = ci.b;
      pat[o] = kind; pat[o + 1] = Number(spec.scale) || 0.3; pat[o + 2] = side;
      wall[v * 2] = t;
      wall[v * 2 + 1] = ys[i] - f.floorY;
      v++;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('aBase', new THREE.BufferAttribute(base, 3));
  g.setAttribute('aInk', new THREE.BufferAttribute(ink, 3));
  g.setAttribute('aPat', new THREE.BufferAttribute(pat, 3));
  g.setAttribute('aWall', new THREE.BufferAttribute(wall, 2));
  g.computeBoundingSphere();
  return g;
}

export function createWallpaperView(world3d) {
  const group = new THREE.Group();
  group.name = 'home:wallpaper';
  world3d.homeGroup.add(group);
  const mat = makeMaterial();
  const meshes = {};
  for (const fl of FLOORS) {
    const mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat);
    mesh.name = `wallpaper:${fl}`;
    mesh.receiveShadow = true;
    mesh.castShadow = false;
    mesh.visible = false;
    mesh.userData.empty = true;
    group.add(mesh);
    meshes[fl] = mesh;
  }
  let faces = null;
  let facesFrom = null;
  // What the meshes were last built from; compared field by field each frame.
  const built = { rev: -1, room: null, id: null, n: -1 };

  function ensureFaces(G) {
    const data = G.homestead?.data;
    const walls = world3d.cabinShell?.walls;
    const from = walls?.length ? walls : data;
    if (faces && facesFrom === from) return faces;
    facesFrom = from;
    faces = data ? wallFaces(walls?.length ? walls : wallsFromData(data), data) : [];
    built.rev = -1;
    return faces;
  }

  function rebuild(G, previewRoom, previewId) {
    const paper = G.homestead.property.wallpaper || {};
    const paperOf = (room) => (room === previewRoom && previewId ? previewId : paper[room]);
    const specOf = (id) => (id ? G.furniture?.wallpaper?.(id) : null);
    for (const fl of FLOORS) {
      const mesh = meshes[fl];
      const geo = buildWallpaperGeometry(faces, fl, paperOf, specOf);
      mesh.geometry.dispose();
      mesh.geometry = geo || new THREE.BufferGeometry();
      mesh.userData.empty = !geo;
    }
  }

  return {
    group,
    meshes,

    sync(G) {
      const h = G.homestead;
      const cut = G.interior?.cutaway;
      group.visible = !!h && !h.packed && !!cut?.active;
      if (!group.visible) return;
      ensureFaces(G);
      const b = G.furniture?.build;
      const held = b?.active && b.held && G.furniture.isWallpaper?.(b.held.id) ? b.held.id : null;
      const room = held && b.preview.valid ? b.preview.room : null;
      const n = G.furniture?.wallpapers?.length || 0;
      if (built.rev !== h.property.updatedAt || built.room !== room || built.id !== held || built.n !== n) {
        built.rev = h.property.updatedAt;
        built.room = room;
        built.id = held;
        built.n = n;
        rebuild(G, room, held);
      }
      for (const fl of FLOORS) meshes[fl].visible = !meshes[fl].userData.empty && cut.floor === fl;
      const hidden = world3d.cutaway?.hiddenSides;
      mat.userData.hide.value.set(
        hidden?.has('front') ? 1 : 0, hidden?.has('back') ? 1 : 0,
        hidden?.has('left') ? 1 : 0, hidden?.has('right') ? 1 : 0,
      );
    },
  };
}
