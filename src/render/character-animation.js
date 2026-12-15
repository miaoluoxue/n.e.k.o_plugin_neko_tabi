// Blend project character clips without moving the gameplay root.
import * as THREE from 'three';
import { createEyes } from './character-eyes.js';

const flights = { boost: 'broom_boost', up: 'broom_up', down: 'broom_down' };
const seated = { read: 'sit_read', diary: 'sit_write', tv: 'sit_watch', breakfast: 'sit_eat', snack: 'sit_eat', snow_warm: 'sit_warm_hands' };

export function characterClip(actor, speed, activity, combat) {
  if (actor.flying) return flights[actor.flightState] || (speed > 0.2 ? 'broom_fly' : 'broom_hover');
  if (actor.outing === 'look') return 'idle_look';
  if (actor.outing === 'rest') return 'sit_idle';
  if (actor.pose === 'sit') return seated[activity] || 'sit_idle';
  if (actor.pose === 'lie' || actor.pose === 'curl') return 'sleep_idle';
  if (combat?.holding) return combat.charge >= 1 ? 'attack_hold' : 'attack_charge';
  if (actor.grounded === false) return 'jump';
  return speed > 5 ? 'run' : speed > 0.2 ? 'walk' : 'idle';
}

export function petClip(airborne, state, speed, staying) {
  if (staying) return 'stay';
  if (!airborne) return speed > 5 ? 'chase' : speed > 0.2 ? 'follow' : 'idle';
  if (state === 'boost') return 'boost';
  if (state === 'up') return 'rise';
  if (state === 'down') return 'descend';
  return speed > 0.2 ? 'fly' : 'hover';
}

// The mesh origin is at the brush end; the holder is the seat, not the tail.
export function mountBroom(holder, scene, scale) {
  const broom = scene.clone(true);
  broom.scale.setScalar(scale);
  broom.rotation.x = Math.PI / 2;
  const bounds = new THREE.Box3().setFromObject(broom, true);
  if (!bounds.isEmpty()) broom.position.z -= (bounds.min.z + bounds.max.z) * 0.5;
  holder.add(broom);
  return broom;
}

export function attachCharacter(group, model, height, pet = false) {
  if (!model?.animations?.some(clip => clip.name === 'idle')) return null;
  const { scene, animations } = model;
  const mixer = new THREE.AnimationMixer(scene);
  const actions = new Map(animations.map(clip => [clip.name, mixer.clipAction(clip)]));
  for (const child of group.children) if (child.isMesh) child.visible = false;
  let eyes = null;
  scene.traverse(o => {
    if (!o.isMesh) return;
    o.frustumCulled = false;
    eyes ??= createEyes(o);
  });
  scene.rotation.y = -Math.PI / 2;
  scene.scale.setScalar(height);
  group.add(scene);
  const broom = group.userData.broom;
  if (broom) {
    broom.position.set(0, height * 0.367, 0.024);
    broom.rotation.set(0, 0, 0);
  }
  let current = null, remaining = 0, flying = null;
  function play(name, once = false) {
    const next = actions.get(name) || actions.get('idle');
    if (next === current && !once) return;
    if (current && current !== next) current.fadeOut(0.1);
    next.reset();
    const single = once || name === 'jump' || name === 'attack_charge';
    next.setLoop(single ? THREE.LoopOnce : THREE.LoopRepeat, single ? 1 : Infinity);
    next.clampWhenFinished = single;
    if (current && current !== next) next.fadeIn(0.1);
    next.play();
    current = next;
    remaining = once ? next.getClip().duration : 0;
  }
  play('idle');
  return {
    animated: true, height,
    get clip() { return current.getClip().name; },
    trigger(name) { if (pet || !flying) play(name, true); },
    reset() {
      mixer.stopAllAction();
      current = flying = null;
      play('idle');
    },
    updatePet(dt, player, speed, command) {
      const staying = command === 'stay';
      const airborne = staying ? flying : !!player?.flying;
      if (flying !== null && airborne !== flying) play(airborne ? 'takeoff' : 'land', true);
      flying = airborne;
      if (remaining <= 0) play(petClip(airborne, player?.flightState, speed, staying));
      mixer.update(dt);
      eyes?.update(dt, this.clip === 'sleep_idle');
      remaining -= dt;
    },
    update(dt, actor, speed, activity, combat) {
      const airborne = !!actor.flying;
      if (flying !== null && airborne !== flying) play(airborne ? 'broom_mount' : 'broom_dismount', true);
      flying = airborne;
      if (remaining <= 0) play(characterClip(actor, speed, activity, combat));
      if (broom) broom.visible = flying || this.clip === 'broom_dismount';
      mixer.update(dt);
      eyes?.update(dt, this.clip === 'sleep_idle');
      remaining -= dt;
    },
  };
}
