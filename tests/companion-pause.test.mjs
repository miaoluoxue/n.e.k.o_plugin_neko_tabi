// Outdoor pause transitions use simulation seconds, not calendar time.
import test from 'node:test';
import assert from 'node:assert/strict';
import { companionSystem } from '../src/companion/companion.js';

function setup() {
  const cat = { ...companionSystem, mode: 'avatar', pos: { x: 1.4, y: 0, z: 1.2 } };
  const player = { pos: { x: 0, y: 0, z: 0 }, grounded: true };
  const G = { companion: cat, player, world: { isHome: () => false, heightAt: () => 0 } };
  const tick = seconds => { for (let i = 0; i < seconds * 60; i++) cat.update(G, 1 / 60); };
  return { G, cat, player, tick };
}

test('ground pause restores Yui, wanders close, then resumes pet follow', () => {
  const { G, cat, player, tick } = setup();
  tick(14);
  assert.equal(cat.form, 'qpet');
  tick(2);
  assert.equal(cat.form, 'normal');
  const start = { ...cat.pos };
  tick(3);
  assert.ok(Math.hypot(cat.pos.x - start.x, cat.pos.z - start.z) > 0.3);
  assert.ok(Math.hypot(cat.pos.x, cat.pos.z) < 3);
  player.pos.x += 0.2;
  tick(1);
  assert.equal(cat.form, 'qpet');
  G.world.isHome = () => true;
  tick(1);
  assert.equal(cat.form, 'normal');
});

test('hover stays pet, explicit stay holds, landing restarts the timer', () => {
  const { cat, player, tick } = setup();
  player.flying = true;
  player.grounded = false;
  player.pos.y = 15;
  tick(20);
  const start = { ...cat.pos };
  tick(2);
  assert.equal(cat.form, 'qpet');
  assert.ok(cat.pos.y > 15 && Math.hypot(cat.pos.x - start.x, cat.pos.z - start.z) > 1);
  cat.commandStay();
  const hold = { ...cat.pos };
  tick(17);
  assert.deepEqual(cat.pos, hold);
  cat.commandFollow();
  player.flying = false;
  player.grounded = true;
  player.pos.y = 0;
  tick(2);
  assert.equal(cat.form, 'qpet');
  tick(15);
  assert.equal(cat.form, 'normal');
});

test('outdoor breaks inspect real flowers, greet once in front and sit without furniture', async () => {
  const { gatherSystem } = await import('../src/gather/gather.js');
  const { characterClip } = await import('../src/render/character-animation.js');
  const { G, cat, tick, player } = setup();
  G.time = { weather: 'sunny', now: 100 };
  G.gather = { ...gatherSystem, G, _near: [{ id: 'f', kind: 'flowers', x: 0, z: 2.8 }], picked: {} };
  tick(24);
  assert.equal(cat.outing, 'look');
  assert.equal(characterClip(cat, 0), 'idle_look');
  assert.deepEqual(G.gather.picked, {});
  G.gather._near.length = 0;
  tick(1);
  assert.equal(cat.outing, null);
  tick(7);
  assert.equal(cat.outing, 'greet');
  assert.ok(cat.pos.z > 1);
  tick(8);
  assert.equal(cat.outing, 'rest');
  assert.equal(characterClip(cat, 0, 'read'), 'sit_idle');
  assert.equal(cat.using, null);
  player.pos.z += 1;
  tick(1);
  assert.equal(cat.outing, null);
  assert.equal(cat.form, 'qpet');
  assert.equal(cat.pose, 'stand');
});

test('tired Yui rests earlier but not in rain or over water', () => {
  const { G, cat, tick } = setup();
  G.catgirl = { needs: { energy: 10 } };
  G.time = { weather: 'sunny' };
  tick(25);
  assert.equal(cat.outing, 'rest');
  G.time.weather = 'rain';
  tick(1);
  assert.equal(cat.pose, 'stand');
  G.world.isWater = () => true;
  tick(6);
  assert.equal(cat.outing, null);
  cat.commandStay();
  tick(10);
  assert.equal(cat.outing, null);
});
