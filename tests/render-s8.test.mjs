// 渲染热路径的复用、快照和跨帧回归。
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { BroomFX } from '../src/render/broom-fx.js';
import { createAim, sampleAim } from '../src/render/magic-aim.js';
import { MagicFX } from '../src/render/magic-fx.js';
import { weatherView } from '../src/render/world-weather.js';

test('beam sampling reuses vectors without changing a cast snapshot', () => {
  const world = { camera: new THREE.PerspectiveCamera(), surfaceAt: () => 0 };
  world.camera.position.y = 10;
  world.camera.rotation.x = -Math.PI / 4;
  const cast = sampleAim(world, {});
  assert.equal(cast.point.y, 0);
  const out = createAim(), point = out.point;
  world.camera.position.x = 9;
  assert.equal(sampleAim(world, {}, out), out);
  assert.equal(out.point, point);
  assert.equal(point.x, 9);
  assert.equal(cast.point.x, 0);
  world.camera.rotation.x = 0;
  sampleAim(world, {}, out);
  assert.equal(point.z, -46.2);
  assert.ok(Math.abs(out.dir.length() - 1) < 1e-12);
});

test('charge writes into its group but hand snapshots remain independent', () => {
  const fx = Object.create(MagicFX.prototype);
  fx.G = { player: { pos: new THREE.Vector3() } };
  const group = new THREE.Group();
  group.add(new THREE.Sprite());
  fx.charge = { group, ring: new THREE.Group(), ratio: 0.5 };
  const first = fx.hand();
  fx.G.player.pos.x = 7;
  fx.updateCharge();
  assert.equal(first.x, 0);
  assert.equal(group.position.x, 7);
  assert.equal(group.children[0].material.opacity, 0.625);
});

test('broom continues across meadow, water, rock, town and landing', () => {
  const fx = new BroomFX(new THREE.Scene(), { max: 100 });
  const region = { kind: 'meadow' };
  const G = {
    world: { regionAt: () => region, heightAt: () => 0, isWater: () => region.kind === 'water' },
    world3d: { playerSpeed: 24, camera: new THREE.PerspectiveCamera() },
    player: { pos: new THREE.Vector3(0, 1, 0), vel: new THREE.Vector3(24, 0, 0), flying: true },
  };
  const flight = fx.flight, tint = fx._sun(), tuft = fx._tuft;
  for (const kind of ['meadow', 'water', 'rock', 'town']) {
    region.kind = kind;
    for (let i = 0; i < 45; i++) {
      G.player.pos.x += 0.8;
      fx.update(1 / 30, G);
    }
    assert.equal(fx.flight, flight);
    assert.equal(fx._sun(), tint);
    assert.equal(fx._tuft, tuft);
    assert.notEqual(tuft, fx._pick);
    assert.ok(fx.vortex.count > 4);
    for (const pool of [fx.sprites, fx.flakes]) assert.ok(pool.pos.every(Number.isFinite));
  }
  assert.ok(fx.sprites.count > 0);
  G.player.flying = false;
  for (let i = 0; i < 160; i++) fx.update(0.05, G);
  assert.equal(fx.sprites.count, 0);
  assert.equal(fx.flakes.count, 0);
});

test('weather samples once and resets fallback precipitation', (t) => {
  globalThis.document = { getElementById: () => null };
  t.after(() => { delete globalThis.document; });
  const points = () => new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0], 3)));
  const view = { ...weatherView, rain: points(), snow: points(), motes: points(), camera: new THREE.PerspectiveCamera(), elapsed: 0 };
  let calls = 0;
  const amount = { rain: 1, wind: 0, snow: 0 };
  const G = { time: { weather: 'rain', weatherAmount() { calls++; return amount; } } };
  const frame = view.updateWeather(G, 0.02);
  assert.equal(calls, 1);
  assert.equal(frame.amount, amount);
  assert.equal(frame.weatherAmount, amount);
  delete G.time.weatherAmount;
  assert.equal(view.updateWeather(G, 0.02), frame);
  assert.equal(view.rain.visible, true);
  G.time.weather = 'snow';
  view.updateWeather(G, 0.02);
  assert.equal(view.rain.visible, false);
  assert.equal(view.snow.visible, true);
  assert.equal(amount.snow, 0);
});
