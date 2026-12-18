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

test('market counters face customers, carry their own goods and retain independent keeper schedules', async () => {
  const T = await import('three');
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
  const file = readFileSync(new URL('../assets/models/structures/bld_market_stand.glb', import.meta.url));
  const { scene } = await new GLTFLoader().parseAsync(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength), '');
  const manifest = JSON.parse(readFileSync(new URL('../assets/manifest.json', import.meta.url)));
  const shops = JSON.parse(readFileSync(new URL('../data/economy/shops.json', import.meta.url)));
  const scale = manifest.bld_market_stand.scale;
  for (const loaded of [true, false]) {
    const colliders = [];
    const G = {
      world: { heightAt: x => x * 0.01 }, time: { secondsOfDay: 12 * 3600 },
      city: { shops, isOpen: () => true, keeperPhase: () => 'open' },
      collision: { addCollider: box => colliders.push(box) },
    };
    const view = {
      ...marketView, G, scene: new T.Scene(), camera: new T.PerspectiveCamera(),
      models: loaded ? { marketStand: { scene, scale } } : {},
      addClone(parent, key, x, y, z, size, yaw) {
        const model = this.models[key].scene.clone(true);
        model.scale.setScalar(size);
        model.rotation.y = yaw;
        parent.add(model);
        colliders.push({ rot: yaw });
        return model;
      },
    };
    view.placeMarket(G);
    assert.equal(colliders.length, shops.length);
    assert.equal(view.keepers.length, shops.length);
    const [first, second] = view.keepers;
    assert.ok(first.figure.isMesh && second.figure.isMesh, 'one draw per keeper');
    assert.notEqual(first.display.geometry.attributes.position.count, second.display.geometry.attributes.position.count);
    const group = first.figure.parent;
    view.camera.position.copy(group.position).add(new T.Vector3(0, 2, 5));
    view.updateMarket(G);
    assert.ok(first.display.visible && !second.display.visible);
    group.updateMatrixWorld(true);
    const stand = group.children.find(o => o !== first.figure && o !== first.display);
    const box = new T.Box3().setFromObject(stand);
    const size = box.getSize(new T.Vector3());
    assert.ok(size.x > size.z, 'long side of counter faces player');
    const goods = new T.Box3().setFromObject(first.display);
    assert.ok(goods.min.x >= box.min.x && goods.max.x <= box.max.x);
    const ray = new T.Raycaster(new T.Vector3(group.position.x + 0.7, group.position.y + 1.4, group.position.z + 0.15), new T.Vector3(0, -1, 0));
    const counter = ray.intersectObject(stand, true)[0];
    assert.ok(counter, 'counter surface exists below goods');
    assert.ok(Math.abs(goods.min.y - counter.point.y) < 0.012, 'goods sit on the actual counter');
    if (loaded) assert.equal(colliders[0].rot, Math.PI / 2);
    const geometry = first.display.geometry;
    for (const [distance, visible] of [[54,true],[64,false],[54,false],[40,true]]) {
      view.camera.position.copy(group.position).add(new T.Vector3(0, 0, distance));
      view.updateMarket(G);
      assert.equal(first.display.visible, visible);
      assert.equal(first.display.geometry, geometry);
    }
    G.city.keeperPhase = shop => shop === first.shop ? 'rest' : 'open';
    view.updateMarket(G);
    assert.ok(!first.figure.visible && !first.display.visible && second.figure.visible);
    assert.equal(colliders.length, shops.length, 'distance and hours do not recreate colliders');
  }
});
