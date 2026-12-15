// Character runtime assets and animation transitions.
import { Group, AnimationClip } from 'three';
import { attachCharacter, characterClip } from '../src/render/character-animation.js';
import { createEyes } from '../src/render/character-eyes.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { ownerPose, OWNER_MODEL } from '../src/render/owner-model.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const manifest = JSON.parse(readFileSync(path.join(root, 'assets/manifest.json'), 'utf8'));
const colliders = JSON.parse(readFileSync(path.join(root, 'data/physics/model-colliders.json'), 'utf8'));

function glbJson(file) {
  const buf = readFileSync(path.join(root, 'assets', file));
  assert.equal(buf.readUInt32LE(0), 0x46546c67, `${file} is a GLB`);
  const len = buf.readUInt32LE(12);
  return { size: buf.length, json: JSON.parse(buf.subarray(20, 20 + len).toString('utf8')) };
}

test('owner, statue and arch GLBs stay one draw call and inside the size budget', () => {
  for (const id of ['owner_catboy', 'cat_goddess_statue', 'paw_arch_gate']) {
    const entry = manifest[id];
    assert.ok(entry, `manifest has ${id}`);
    assert.ok(entry.license && entry.author && entry.source, `${id} has license/author/source`);
    assert.ok(entry.generator?.tool && entry.generator?.date, `${id} records its generator`);
    assert.ok(colliders[id], `${id} has a collider rule`);
    const { size, json } = glbJson(entry.file);
    assert.ok(size < 1.2 * 1024 * 1024, `${id} under 1.2 MB`);
    assert.equal(json.materials.length, 1, `${id} uses one material`);
    assert.equal(json.meshes.length, 1, `${id} has one mesh`);
    assert.equal(json.meshes[0].primitives.length, 1, `${id} has one primitive`);
  }
});

test('both V5 characters have animated hands, mouth targets and the registered clips', () => {
  for (const id of ['owner_catboy', 'catgirl']) {
    const { json, size } = glbJson(manifest[id].file);
    assert.ok(size < 1.6 * 1024 * 1024);
    assert.equal(json.skins.length, 1);
    assert.equal(json.meshes.length, 1);
    assert.equal(json.meshes[0].primitives.length, 1);
    assert.equal(json.meshes[0].primitives[0].targets.length, 9);
    const names = json.skins[0].joints.map(i => json.nodes[i].name);
    for (const bone of ['hips', 'head', 'grip_L', 'grip_R', 'index_3_R', 'thigh_L']) assert.ok(names.includes(bone));
    const clips = json.animations.map(clip => clip.name);
    assert.deepEqual(clips, manifest[id].clips);
    assert.equal(new Set(clips).size, 49);
    for (const clip of ['idle', 'run', 'attack', 'broom_fly', 'climb_up', 'swim']) assert.ok(clips.includes(clip));
  }
});

test('owner pose swings legs when walking and folds them when seated', () => {
  const still = ownerPose({ speed: 0, phase: 1 });
  assert.equal(still.key, 'stand');
  assert.equal(still.legL, 0);
  const walk = ownerPose({ speed: 4, phase: Math.PI / 2 });
  assert.ok(walk.legL > 0.3 && walk.legR < -0.3, 'legs swing opposite');
  assert.ok(walk.armL < 0 && walk.armR > 0, 'arms swing against legs');
  const sit = ownerPose({ pose: 'sit', speed: 5, phase: 1 });
  assert.equal(sit.key, 'sit');
  assert.ok(Math.abs(sit.legL + Math.PI / 2) < 1e-9 && Math.abs(sit.kneeL - Math.PI / 2) < 1e-9);
  assert.equal(ownerPose({ flying: true }).key, 'ride');
  assert.equal(ownerPose({ grounded: false }).key, 'air');
  assert.ok(OWNER_MODEL.height > 1.2 && OWNER_MODEL.height < 1.5);
});

test('the cat goddess statue is placed in both world modes', () => {
  const landmarks = JSON.parse(readFileSync(path.join(root, 'data/world/landmarks.json'), 'utf8'));
  const statue = landmarks.find((item) => item.id === 'cat_goddess');
  assert.ok(statue);
  assert.equal(statue.model, 'catStatue');
  assert.equal(statue.both, true);
  for (const lang of ['zh-CN', 'en']) {
    const strings = JSON.parse(readFileSync(path.join(root, `locales/${lang}.json`), 'utf8'));
    assert.ok(strings['data.landmark.cat_goddess.name'], `${lang} names the statue`);
  }
});

test('paw arch keeps its mesh node transform so the gate stands on the ground at ~4.4 m', () => {
  const { json } = glbJson(manifest.paw_arch_gate.file);
  const node = json.nodes.find((n) => n.mesh === 0);
  const acc = json.accessors[json.meshes[0].primitives[0].attributes.POSITION];
  const norm = acc.normalized ? (acc.componentType === 5122 ? 32767 : acc.componentType === 5120 ? 127 : 1) : 1;
  const s = node.scale?.[1] ?? 1;
  const ty = node.translation?.[1] ?? 0;
  const bottom = ty + s * acc.min[1] / norm;
  const top = ty + s * acc.max[1] / norm;
  assert.ok(Math.abs(bottom) < 0.02, `model base at its origin (got ${bottom.toFixed(3)})`);
  assert.ok(top * 5.2 > 4 && top * 5.2 < 5, `scaled gate ~4.4 m tall (got ${(top * 5.2).toFixed(2)})`);
  // The renderer must keep that node transform instead of using the bare geometry.
  const src = readFileSync(path.join(root, 'src/render/three-world.js'), 'utf8');
  const build = src.slice(src.indexOf('  buildArches(G) {'), src.indexOf('  setArch(i, ground) {'));
  assert.match(build, /matrixWorld\.decompose\(body\.position, body\.quaternion, body\.scale\)/);
  assert.match(build, /gateGround\(G, node\)/, 'gates sit on the visible ground');
});

test('character state selects furniture, flight and casting clips', () => {
  assert.equal(characterClip({ pose: 'sit' }, 4, 'read'), 'sit_read');
  assert.equal(characterClip({ pose: 'lie' }, 0), 'sleep_idle');
  assert.equal(characterClip({ flying: true, flightState: 'boost' }, 5), 'broom_boost');
  assert.equal(characterClip({}, 0, null, { holding: true, charge: 0.5 }), 'attack_charge');
  assert.equal(characterClip({}, 0, null, { holding: true, charge: 1 }), 'attack_hold');
  assert.equal(characterClip({ grounded: false }, 5), 'jump');
});

test('mount and dismount finish before returning to locomotion', () => {
  const group = new Group();
  group.userData.broom = new Group();
  const animations = ['idle', 'broom_mount', 'broom_fly', 'broom_dismount', 'walk', 'attack']
    .map(name => new AnimationClip(name, 1, []));
  const rig = attachCharacter(group, { scene: new Group(), animations }, 1.35);
  rig.update(0, {}, 0);
  rig.trigger('attack');
  assert.equal(rig.clip, 'attack');
  rig.update(1, { flying: true }, 4);
  assert.equal(rig.clip, 'broom_mount');
  rig.update(0.1, { flying: true }, 4);
  assert.equal(rig.clip, 'broom_fly');
  rig.update(1, {}, 3);
  assert.equal(rig.clip, 'broom_dismount');
  assert.equal(group.userData.broom.visible, true);
  rig.update(0.1, {}, 3);
  assert.equal(rig.clip, 'walk');
  assert.equal(group.userData.broom.visible, false);
});

test('Yui pet uses one skinned primitive and dedicated floating clips', () => {
  const entry = manifest.yui_pet;
  const { size, json } = glbJson(entry.file);
  assert.ok(size < 1.2 * 1024 * 1024);
  assert.equal(json.meshes.length, 1);
  assert.equal(json.meshes[0].primitives.length, 1);
  assert.equal(json.skins[0].joints.length, 12);
  assert.deepEqual(json.animations.map(a => a.name), entry.clips);
  assert.ok(json.animations.every(a => !a.name.includes('broom') && a.channels.length > 0));
  assert.equal(colliders.yui_pet.shape, 'none');
});

test('Yui follows without a broom and clears reactions on form change', () => {
  const animations = manifest.yui_pet.clips.map(name => new AnimationClip(name, 0.3, []));
  const rig = attachCharacter(new Group(), { scene: new Group(), animations }, 0.62, true);
  const player = { flying: false, flightState: 'hover' };
  const tick = (speed, expected, command = 'follow') => {
    rig.updatePet(0.4, player, speed, command);
    assert.equal(rig.clip, expected);
  };
  tick(0, 'idle');
  tick(4, 'follow');
  tick(7, 'chase');
  player.flying = true;
  tick(0, 'stay', 'stay');
  tick(0, 'takeoff');
  tick(0, 'hover');
  tick(14, 'fly');
  for (const [state, clip] of [['up', 'rise'], ['down', 'descend'], ['boost', 'boost']]) {
    player.flightState = state;
    tick(14, clip);
  }
  rig.trigger('happy');
  tick(0, 'happy');
  player.flying = false;
  tick(0, 'land');
  tick(0, 'idle');
  rig.trigger('eat');
  assert.equal(rig.clip, 'eat');
  rig.reset();
  assert.equal(rig.clip, 'idle');
});

test('eye targets layer over mouth weights and close during sleep', () => {
  for (const id of ['owner_catboy', 'catgirl', 'yui_pet']) {
    const { json } = glbJson(manifest[id].file);
    const mesh = json.meshes[0];
    const names = mesh.extras.targetNames;
    const weights = [...mesh.weights];
    const dict = Object.fromEntries(names.map((name, i) => [name, i]));
    const eyes = createEyes({ morphTargetDictionary: dict, morphTargetInfluences: weights });
    assert.ok(eyes);
    assert.equal(names.length, mesh.primitives[0].targets.length);
    if (id !== 'yui_pet') weights[dict.jawOpen] = 0.4;
    eyes.set(0, 0, -0.6, 0.3);
    assert.equal(weights[dict.lookRight], 0.6);
    assert.equal(weights[dict.lookUp], 0.3);
    eyes.update(0.3, true);
    assert.equal(weights[dict.blinkLeft], 1);
    assert.equal(weights[dict.blinkRight], 1);
    assert.equal(weights[dict.lookUp], 0);
    eyes.update(0.3, false);
    assert.equal(weights[dict.blinkLeft], 0);
    if (id !== 'yui_pet') assert.equal(weights[dict.jawOpen], 0.4);
  }
  assert.equal(createEyes({}), null);
});

test('mounted broom balances its transformed length on the rider, not the brush origin', async () => {
  const { mountBroom } = await import('../src/render/character-animation.js');
  const { Box3, BoxGeometry, Mesh } = await import('three');
  const model = new Group(), holder = new Group();
  const shaft = new Mesh(new BoxGeometry(0.05, 2.5, 0.05));
  shaft.position.y = 1.25;
  model.add(shaft);
  for (const scale of [manifest.prop_broom.scale, 1]) {
    const broom = mountBroom(holder, model, scale);
    const box = new Box3().setFromObject(broom, true);
    assert.ok(Math.abs(box.min.z + box.max.z) < 1e-6);
    assert.ok(Math.abs(box.max.z - 1.25 * scale) < 1e-6);
    assert.equal(model.position.z, 0);
    assert.equal(model.parent, null);
  }
});
