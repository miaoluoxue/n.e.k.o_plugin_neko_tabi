// Butterflies over the cabin's flower beds: one instanced mesh (one draw), two wing instances per butterfly that
// flap about the body line. A few of them circle her while she chases them on the lawn.
import * as THREE from 'three';

const NEAR = 60;                 // metres from the camera to the cabin within which they are drawn
const FOLLOW_EASE = 1.6;         // how quickly a butterfly's centre drifts over to her

export function createButterflyView(world3d) {
  const wing = new THREE.BufferGeometry();
  // One wing: a rounded fore and hind lobe off the body line (x = 0), lying flat in XZ.
  wing.setAttribute('position', new THREE.Float32BufferAttribute([
    0, 0, 0, 0.11, 0, -0.07, 0.13, 0, 0.0,
    0, 0, 0, 0.13, 0, 0.0, 0.07, 0, 0.08,
    0, 0, 0, 0.07, 0, 0.08, 0.0, 0, 0.05,
  ], 3));
  wing.computeVertexNormals();
  const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, fog: true });
  let mesh = null;
  let count = 0;
  let follow = 0;
  const state = [];
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const v = new THREE.Vector3();
  const s = new THREE.Vector3(1, 1, 1);
  const her = new THREE.Vector3();
  const col = new THREE.Color();
  const cam = new THREE.Vector3();

  function build(cfg) {
    count = Math.max(0, Math.min(16, Math.floor(Number(cfg.count) || 0)));
    follow = Math.max(0, Math.min(count, Math.floor(Number(cfg.follow) || 0)));
    const centers = Array.isArray(cfg.centers) ? cfg.centers : [];
    const colors = Array.isArray(cfg.colors) ? cfg.colors : [];
    mesh = new THREE.InstancedMesh(wing, material, Math.max(1, count * 2));
    mesh.name = 'home:butterflies';
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.frustumCulled = false;
    mesh.visible = false;
    for (let i = 0; i < count; i++) {
      const c = centers[i % Math.max(1, centers.length)] || [0, 10];
      const seed = i * 1.737 + 0.4;
      state.push({
        home: new THREE.Vector3(c[0], 0, c[1]),
        at: new THREE.Vector3(c[0], 0, c[1]),
        phase: seed * 2.1, rate: 0.55 + (i % 3) * 0.17, r: 0.9 + (i % 4) * 0.25,
        flap: 13 + (i % 5) * 1.6, lift: 0.55 + (i % 3) * 0.2,
      });
      col.set(colors[i % Math.max(1, colors.length)] || '#fff6d8');
      mesh.setColorAt(i * 2, col);
      mesh.setColorAt(i * 2 + 1, col);
    }
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    world3d.homeGroup.add(mesh);
  }

  return {
    get mesh() { return mesh; },
    update(G, dt, t) {
      const Y = G?.yardLife;
      const cfg = Y?.data?.butterflies;
      if (!cfg) { if (mesh) mesh.visible = false; return; }
      if (!mesh) build(cfg);
      world3d.camera.getWorldPosition(cam);
      const site = G.homestead?.site;
      const far = !site || Math.hypot(cam.x - site.x, cam.z - site.z) > NEAR;
      const indoors = !!world3d.cutaway?.active;
      if (!count || far || indoors || !Y.butterfliesOut(G)) { mesh.visible = false; return; }
      mesh.visible = true;
      const chasing = follow > 0 && Y.chasing(G) && G.companion?.pos;
      if (chasing) {
        her.set(G.companion.pos.x, G.companion.pos.y ?? 0, G.companion.pos.z);
        world3d.homeGroup.worldToLocal(her);
      }
      const ground = (lx, lz) => {
        v.set(lx, 0, lz);
        world3d.homeGroup.localToWorld(v);
        const h = G.world?.heightAt?.(v.x, v.z);
        return Number.isFinite(h) ? h - world3d.homeGroup.position.y : 0;
      };
      const k = 1 - Math.exp(-FOLLOW_EASE * Math.min(dt, 0.25));
      for (let i = 0; i < count; i++) {
        const b = state[i];
        const goal = chasing && i < follow ? her : b.home;
        b.at.x += (goal.x - b.at.x) * k;
        b.at.z += (goal.z - b.at.z) * k;
        const w = t * b.rate + b.phase;
        const r = chasing && i < follow ? 0.75 + i * 0.2 : b.r;
        const x = b.at.x + Math.sin(w) * r + Math.sin(w * 2.3) * 0.25;
        const z = b.at.z + Math.cos(w * 0.8) * r;
        const y = ground(x, z) + b.lift + (chasing && i < follow ? 0.5 : 0) + Math.sin(w * 3.1) * 0.18;
        // Heading follows the path's tangent; wings beat about the body line.
        const yaw = Math.atan2(Math.cos(w) * r + Math.cos(w * 2.3) * 0.575, -Math.sin(w * 0.8) * 0.8 * r);
        const beat = Math.sin(t * b.flap + b.phase) * 0.95 + 0.25;
        for (let side = 0; side < 2; side++) {
          e.set(0, yaw + (side ? Math.PI : 0), beat, 'YXZ');
          q.setFromEuler(e);
          s.set(1, 1, side ? -1 : 1);
          m.compose(v.set(x, y, z), q, s);
          mesh.setMatrixAt(i * 2 + side, m);
        }
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}
