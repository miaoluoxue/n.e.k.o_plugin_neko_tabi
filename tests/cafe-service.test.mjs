// Validate real batched meshes without starting WebGL.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Group } from 'three';
import { marketView } from '../src/render/world-market.js';

function setup() {
  const G = { catgirl: {}, city: { cafe: { x: 1, z: 2, table: { x: 5, z: 3 } } }, world: { heightAt: x => x } };
  const view = { ...marketView, market: new Group(), elapsed: 0 };
  view.placeCafe(G);
  const tick = () => view.updateCafe(G, { x: 3, y: 2, z: 4 });
  return { G, view, props: view.cafeService, tick };
}

test('all menu items have distinct prebuilt trays and move from server to the tabletop', () => {
  const { G, view, props, tick } = setup();
  const menu = JSON.parse(readFileSync(new URL('../data/home/recipes.json', import.meta.url))).filter(r => r.station === 'cafe');
  const count = view.market.children.length;
  for (const { id } of menu) {
    const shift = G.catgirl.cafeShift = { phase: 'carry', dish: id };
    tick();
    assert.equal(props.tray.name, `cafe:${id}`);
    assert.equal(props.tray.position.x, 3.36);
    assert.ok(props.guest.visible);
    shift.phase = 'serve';
    tick();
    assert.deepEqual(props.tray.position.toArray(), [5, 5.9, 2]);
    assert.equal(Object.values(props.dishes).filter(m => m.visible).length, 1);
  }
  assert.equal(view.market.children.length, count);
});

test('stirring, owner table and interruptions only change presentation', () => {
  const { G, view, props, tick } = setup();
  const shift = G.catgirl.cafeShift = { phase: 'cook', dish: 'milk_toast', order: true };
  tick();
  const x = props.spoon.position.x;
  view.elapsed = 1;
  tick();
  assert.notEqual(props.spoon.position.x, x);
  assert.ok(props.bowl.visible);
  shift.phase = 'serve';
  tick();
  assert.ok(props.tray.visible && !props.guest.visible && !props.bowl.visible);
  G.catgirl.cafeShift = null;
  tick();
  assert.deepEqual(view.market.children.filter(m => m.visible), [view.cafeStand]);
  assert.equal(G.economy, undefined);
});
