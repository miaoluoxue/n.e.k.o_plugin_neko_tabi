// Water contact, dry platforms and the two local surface levels.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Scene } from 'three';
import { playerSystem } from '../src/player/player.js';
import { world3dSystem } from '../src/render/three-world.js';

function setup(level, depth) {
  const world = { expanded: true, data: { spawn: { x: 0, z: 0 } }, waterAt: () => level,
    heightAt: () => level - depth, isWater: () => depth > -.35 };
  const input = { axis: () => ({ x: 0, y: 1 }), held: () => false, pressed: () => false };
  const G = { mode: 'avatar', world, input, events: { emit() {} }, log() {}, t: k => k };
  const player = { ...playerSystem, pos: { x: 4, y: level + 6, z: 5 }, grounded: false, input };
  for (let i = 0; i < 90; i++) player.update(G, 1 / 60);
  return { player, G };
}

test('deep water arrests falls at local water level and permits broom takeoff', () => {
  for (const level of [0, 116]) {
    const { player, G } = setup(level, 32);
    assert.equal(player.pos.y, level - .72);
    assert.equal(player.vy, 0);
    assert.equal(player.swimming, true);
    assert.equal(player.tryDodge(G), false);
    const saved = player.snapshot(G);
    player.restoreGround(G);
    assert.deepEqual(player.snapshot(G), saved);
    player.toggleBroom(G);
    assert.ok(player.flying && !player.swimming && player.pos.y >= level + .9);
  }
});

test('shore margin stays dry, wading slows movement and a swimmer can climb onto a pier', () => {
  const dry = setup(0, -.1), shallow = setup(0, .34), deep = setup(0, 6);
  assert.ok(dry.player.pos.z > shallow.player.pos.z && shallow.player.pos.z > deep.player.pos.z);
  assert.equal(shallow.player.pos.y, -.34);
  const { player, G } = deep;
  G.collision = { groundAt: (x, z, y, step = .7) => y + step >= .55 ? .55 : -6 };
  player.update(G, .016);
  assert.equal(player.pos.y, .55);
  assert.ok(player.grounded && !player.swimming);
});

test('flat ocean and gameplay agree on the water plane', () => {
  const view = { ...world3dSystem, scene: new Scene() };
  view.buildWater({ world: { data: { bounds: { x0: -7350, x1: 7350, z0: -7350, z1: 7350 } } } });
  assert.equal(view.water.position.y, 0);
});
