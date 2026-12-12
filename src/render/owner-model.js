// Cat-eared boy owner model: swaps the placeholder body for the skinned GLB and poses its six bones by hand.
import * as THREE from 'three';

const HEIGHT = 1.35;
const SIT_DROP = 0.44;
const LIE_UP = 0.2;
const POSES = {
  stand: { leg: 0, knee: 0, arm: 0, spread: 0 },
  sit: { leg: -Math.PI / 2, knee: Math.PI / 2, arm: -0.3, spread: 0.06 },
  ride: { leg: -1.25, knee: 1.45, arm: -0.75, spread: 0.32 },
  lie: { leg: 0, knee: 0, arm: 0, spread: 0.04 },
  air: { leg: -0.45, knee: 0.7, arm: -0.2, spread: 0.08 },
};

// Pure pose math so tests can check it without WebGL: returns bone angles for one frame.
export function ownerPose({ pose = 'stand', flying = false, grounded = true, speed = 0, phase = 0, t = 0 } = {}) {
  const key = flying ? 'ride' : pose === 'sit' || pose === 'lie' ? pose : !grounded ? 'air' : 'stand';
  const base = POSES[key];
  const walk = key === 'stand' ? Math.min(1, speed / 4) : 0;
  const swing = Math.sin(phase) * (0.35 + 0.3 * Math.min(1, Math.max(0, speed - 4) / 4)) * walk;
  const breathe = Math.sin(t * 1.7) * 0.02;
  return {
    key,
    legL: base.leg + swing,
    legR: base.leg - swing,
    kneeL: base.knee + Math.max(0, -Math.sin(phase)) * 0.6 * walk,
    kneeR: base.knee + Math.max(0, Math.sin(phase)) * 0.6 * walk,
    armL: base.arm - swing * 0.9,
    armR: base.arm + swing * 0.9,
    spread: base.spread,
    head: key === 'lie' ? 0 : breathe - 0.04 * walk,
    bob: key === 'stand' ? Math.abs(Math.sin(phase)) * 0.045 * walk : 0,
  };
}

export const OWNER_MODEL = { height: HEIGHT, sitDrop: SIT_DROP, lieUp: LIE_UP };

// Hides the placeholder meshes in `group`, adds the GLB scene, and returns a small rig with update().
export function attachOwnerModel(group, gltfScene) {
  const bones = {};
  gltfScene.traverse((o) => {
    if (o.isBone) bones[o.name] = o;
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
      o.frustumCulled = false;
    }
  });
  if (!bones.hips || !bones.leg_l || !bones.arm_l) return null;
  for (const child of group.children) if (child.isMesh) child.visible = false;
  group.add(gltfScene);
  const broom = group.userData.broom;
  if (broom) {
    broom.position.set(0, 0.42, 0.05);
    broom.rotation.set(0, 0, 0);
  }
  const rest = new THREE.Vector3().copy(bones.hips.position);
  let phase = 0;
  return {
    height: HEIGHT,
    sitDrop: SIT_DROP,
    lieUp: LIE_UP,
    update(dt, state) {
      phase = (phase + dt * Math.min(12, 2.4 * (state.speed || 0))) % (Math.PI * 2);
      const p = ownerPose({ ...state, phase });
      bones.leg_l.rotation.set(p.legL, 0, p.spread);
      bones.leg_r.rotation.set(p.legR, 0, -p.spread);
      bones.knee_l?.rotation.set(p.kneeL, 0, 0);
      bones.knee_r?.rotation.set(p.kneeR, 0, 0);
      bones.arm_l.rotation.set(p.armL, 0, 0);
      bones.arm_r.rotation.set(p.armR, 0, 0);
      bones.head?.rotation.set(p.head, 0, 0);
      bones.hips.position.set(rest.x, rest.y + p.bob, rest.z);
      return p;
    },
  };
}
