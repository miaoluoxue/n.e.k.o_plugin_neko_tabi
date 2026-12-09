// Draws nearby wild gathering spots as one vertex-coloured mesh, rebuilt when the focus moves or a spot is picked.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const CHECK_MS = 300;            // real milliseconds between rebuild checks
const MOVE = 8;                  // metres the focus may travel before the set of spots is redrawn
const WINTER = new THREE.Color(0xa89a72);

const unitBox = new THREE.BoxGeometry(1, 1, 1).toNonIndexed();
const cone = new THREE.ConeGeometry(1, 1, 5).toNonIndexed();
const ball = new THREE.IcosahedronGeometry(1, 0);
const rock = new THREE.DodecahedronGeometry(1, 0);
const stick = new THREE.CylinderGeometry(1, 1, 1, 5).toNonIndexed();
const glint = new THREE.OctahedronGeometry(1, 0);
const GLINT = new THREE.Color(0xffe6a0);
const TOP = { tuft: 0.55, flowers: 0.5, bush: 0.7, vine: 0.3, rocks: 0.35, sticks: 0.25 };   // height of each shape at size 1

export function createGatherView(world3d) {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true });
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), material);
  mesh.name = 'world:gather';
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  mesh.visible = false;
  world3d.scene.add(mesh);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const v = new THREE.Vector3();
  const sc = new THREE.Vector3();
  const col = new THREE.Color();
  const leaf = new THREE.Color();
  const accent = new THREE.Color();
  const near = [];
  let parts = [];
  let sig = '';
  let cx = Infinity;
  let cz = Infinity;
  let checkedAt = -Infinity;

  function add(base, x, y, z, sx, sy, sz, color, rx = 0, ry = 0, rz = 0) {
    const g = base.clone();
    e.set(rx, ry, rz);
    q.setFromEuler(e);
    m.compose(v.set(x, y, z), q, sc.set(sx, sy, sz));
    g.applyMatrix4(m);
    const n = g.attributes.position.count;
    const c = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { c[i * 3] = color.r; c[i * 3 + 1] = color.g; c[i * 3 + 2] = color.b; }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    if (g.attributes.uv) g.deleteAttribute('uv');
    parts.push(g);
  }

  // Point i of n on a small ring around the spot, turned by the spot's own rotation.
  function ring(s, i, n, r) {
    const a = s.rot + (i / n) * Math.PI * 2;
    return [s.x + Math.cos(a) * r, s.z + Math.sin(a) * r, a];
  }

  function blades(s, k, n, h, r) {
    for (let i = 0; i < n; i++) {
      const [x, z, a] = ring(s, i, n, r * (0.4 + (i % 3) * 0.3));
      add(cone, x, s.y + h * 0.5, z, 0.05 * k, h, 0.05 * k, leaf, Math.cos(a) * 0.25, a, Math.sin(a) * 0.25);
    }
  }

  function spot(s, kind, season) {
    const k = Number(kind.size) || 1;
    const winter = season === 'winter';
    leaf.set(kind.leaf || '#7fb25a');
    accent.set(kind.accent || '#ffffff');
    if (winter && kind.shape !== 'rocks' && kind.shape !== 'sticks') leaf.lerp(WINTER, 0.6);
    switch (kind.shape) {
      case 'flowers':
        blades(s, k, 6, 0.4 * k, 0.28 * k);
        if (!winter) {
          for (let i = 0; i < 5; i++) {
            const [x, z] = ring(s, i + 0.5, 5, 0.22 * k);
            add(ball, x, s.y + 0.4 * k, z, 0.06 * k, 0.05 * k, 0.06 * k, accent);
          }
        }
        break;
      case 'bush':
        add(ball, s.x, s.y + 0.32 * k, s.z, 0.5 * k, 0.38 * k, 0.5 * k, leaf, 0, s.rot, 0);
        add(ball, s.x + 0.25 * k, s.y + 0.22 * k, s.z + 0.15 * k, 0.32 * k, 0.26 * k, 0.32 * k, leaf, 0, s.rot + 1, 0);
        if (!winter) {
          for (let i = 0; i < 6; i++) {
            const [x, z] = ring(s, i, 6, 0.42 * k);
            add(ball, x, s.y + (0.25 + (i % 2) * 0.18) * k, z, 0.06 * k, 0.06 * k, 0.06 * k, accent);
          }
        }
        break;
      case 'vine':
        for (let i = 0; i < 5; i++) {
          const [x, z, a] = ring(s, i, 5, 0.35 * k);
          add(ball, x, s.y + 0.06 * k, z, 0.22 * k, 0.06 * k, 0.16 * k, leaf, 0, a, 0);
        }
        if (!winter) add(ball, s.x, s.y + 0.13 * k, s.z, 0.17 * k, 0.14 * k, 0.17 * k, accent, 0, s.rot, 0);
        break;
      case 'rocks':
        add(rock, s.x, s.y + 0.12 * k, s.z, 0.32 * k, 0.22 * k, 0.28 * k, leaf, 0.3, s.rot, 0.1);
        add(rock, s.x + 0.34 * k, s.y + 0.07 * k, s.z - 0.12 * k, 0.17 * k, 0.13 * k, 0.15 * k, accent, 0.5, s.rot + 2, 0);
        add(rock, s.x - 0.26 * k, s.y + 0.05 * k, s.z + 0.22 * k, 0.12 * k, 0.09 * k, 0.12 * k, leaf, 0.2, s.rot + 4, 0.3);
        break;
      case 'sticks':
        for (let i = 0; i < 3; i++) {
          const a = s.rot + i * 0.9;
          add(stick, s.x + Math.cos(a + 1.6) * 0.12 * i, s.y + 0.05 + i * 0.05, s.z + Math.sin(a + 1.6) * 0.12 * i, 0.045 * k, (0.9 - i * 0.15) * k, 0.045 * k, leaf, Math.PI / 2, a, 0);
        }
        if (!winter) add(ball, s.x + 0.2, s.y + 0.04, s.z + 0.15, 0.14 * k, 0.05 * k, 0.12 * k, accent);
        break;
      default:
        blades(s, k, 9, 0.45 * k, 0.3 * k);
        if (!winter) {
          col.copy(accent);
          for (let i = 0; i < 3; i++) {
            const [x, z] = ring(s, i + 0.3, 3, 0.15 * k);
            add(cone, x, s.y + 0.5 * k, z, 0.03 * k, 0.16 * k, 0.03 * k, col);
          }
        }
    }
  }

  // A small pale-gold diamond above the spot, so it reads among the tall world grass.
  function marker(s, kind) {
    const k = Number(kind.size) || 1;
    const y = s.y + (TOP[kind.shape] ?? 0.55) * k + 0.45;
    add(glint, s.x, y, s.z, 0.15, 0.24, 0.15, GLINT, 0, s.rot, 0);
  }

  function rebuild(G, A, x, z) {
    parts = [];
    const season = G.time?.season;
    A.around(G, x, z, Number(A.cfg?.view) || 60, near);
    for (let i = 0; i < near.length; i++) {
      const kind = A.kind(near[i].kind);
      if (!kind) continue;
      spot(near[i], kind, season);
      marker(near[i], kind);
    }
    mesh.geometry.dispose();
    mesh.geometry = parts.length ? mergeGeometries(parts, false) : new THREE.BufferGeometry();
    for (const g of parts) g.dispose();
    parts = [];
    mesh.visible = !!mesh.geometry.attributes.position;
  }

  return {
    mesh,
    get count() { return near.length; },
    sync(G, force = false) {
      const A = G?.gather;
      const indoor = !!world3d.cutaway?.active;
      const focus = G?.mode === 'avatar' ? G.player?.pos : G?.companion?.pos;
      if (!A?.spots?.length || !focus || G.titleOpen || G.photo?.active || indoor) { mesh.visible = false; if (!indoor) sig = ''; return; }
      const now = globalThis.performance?.now?.() ?? Date.now();
      if (!force && now - checkedAt < CHECK_MS) { mesh.visible = !!mesh.geometry.attributes.position; return; }
      checkedAt = now;
      const moved = Math.hypot(focus.x - cx, focus.z - cz) > MOVE;
      const s = G.homestead?.site;
      const next = `${A.version}|${G.time?.season}|${G.homestead?.packed ? 'p' : ''}${s ? `${s.x.toFixed(1)},${s.z.toFixed(1)}` : ''}`;
      if (!moved && next === sig) { mesh.visible = !!mesh.geometry.attributes.position; return; }
      sig = next;
      cx = focus.x;
      cz = focus.z;
      rebuild(G, A, cx, cz);
    },
  };
}
