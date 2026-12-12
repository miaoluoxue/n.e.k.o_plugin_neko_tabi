// Exercise floor batches through the real furniture view with small stand-in GLBs.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createFurnitureView } from '../src/render/furniture-view.js';
import { createInteriorFinish } from '../src/render/interior-finish.js';

function model() {
  const scene = new THREE.Group();
  for (const transparent of [false, true]) {
    const m = new THREE.MeshStandardMaterial({ transparent });
    m.name = transparent ? 'glass' : 'wood';
    scene.add(new THREE.Mesh(new THREE.PlaneGeometry(), m));
  }
  return { scene };
}

async function setup() {
  const view = createFurnitureView({
    homeGroup: new THREE.Group(), cabinShell: { interiorFinish: createInteriorFinish() },
    manifest: { a: { file: 'a' }, b: { file: 'b' } }, loader: { loadAsync: async () => model() },
  });
  const furniture = ['a', 'b', 'a', 'b', 'a', 'a', 'a'].map((id, uid) => ({
    id, uid: String(uid), floorId: uid < 2 || uid >= 4 ? '1F' : '2F', outdoor: uid === 4,
    x: uid, z: -2, yaw: Math.PI / 2, variant: uid === 5 ? 'blue' : 'default',
  }));
  furniture[6].id = 'low';
  const build = {}, cutaway = { active: true, floor: '1F' }, property = { updatedAt: 1, furniture };
  const G = { homestead: { property }, interior: { cutaway }, furniture: {
    build, entry: id => ({ model: id === 'low' ? 'a' : id, size: [1, id === 'low' ? 1 : 2, 1] }),
    space: () => ({ floorY: { '1F': 1, '2F': 4 } }), variant: v => v === 'blue' ? { swaps: { wood: '#0000ff' } } : null,
  } };
  const sync = () => view.sync(G);
  sync();
  await new Promise(resolve => setImmediate(resolve));
  sync();
  const batches = () => view.group.children.filter(o => o.name === 'home:furniture:batch');
  return { view, build, cutaway, property, sync, batches };
}

test('same finish across models batches only on matching floors, variants and shadow flags', async () => {
  const { view, cutaway, sync, batches } = await setup();
  const [lower, upper] = batches();
  assert.equal(batches().length, 2);
  assert.ok(lower.visible && lower.castShadow && lower.receiveShadow && !upper.visible);
  assert.equal(lower.geometry.attributes.position.count, 12);
  const [wood, glass] = view.instances.get('0').children;
  assert.ok(!wood.visible && glass.visible && !glass.castShadow);
  const expected = new THREE.Vector3().fromBufferAttribute(wood.geometry.attributes.position, 0).applyMatrix4(wood.parent.matrix);
  assert.ok(expected.distanceTo(new THREE.Vector3().fromBufferAttribute(lower.geometry.attributes.position, 0)) < 1e-6);
  assert.equal(lower.geometry.attributes.uv.getX(0), wood.geometry.attributes.uv.getX(0));
  assert.equal(view.instances.get('5').children[0].material.color.getHex(), 0x0000ff);
  assert.equal(view.instances.get('6').children[0].castShadow, false);
  cutaway.floor = '2F'; sync();
  assert.ok(upper.visible && !lower.visible);
  cutaway.active = false; sync();
  assert.ok(!upper.visible && !lower.visible && view.instances.get('4').visible);
});

test('hover and pickup restore individual siblings, preview and return reuse the batch', async () => {
  const { view, build, property, sync, batches } = await setup();
  const [batch] = batches();
  Object.assign(build, { active: true, hover: '1' }); sync();
  const box = view.group.children.find(o => o.renderOrder === 6);
  assert.ok(box.visible && box.position.x === 1);
  build.held = property.furniture[0];
  build.preview = { floorId: '1F', valid: true, ok: true, x: 3, z: 1, yaw: 0 }; sync();
  assert.ok(!box.visible && !batch.visible && !view.instances.get('0').visible);
  assert.ok(view.instances.get('1').children[0].visible);
  const ghost = view.group.children.find(o => o.renderOrder === 6 && o !== box);
  assert.ok(ghost.visible && ghost.position.x === 3);
  build.held = null; sync();
  assert.ok(batch.visible && !ghost.visible && !view.instances.get('1').children[0].visible);
  assert.equal(batches()[0], batch);
});

test('repeated changes release merged geometry once without disposing shared originals', async () => {
  const { view, property, sync, batches } = await setup();
  let disposed = 0, shared = 0;
  const original = view.instances.get('0').children[0];
  for (const resource of [original.geometry, original.material]) resource.addEventListener('dispose', () => shared++);
  for (let i = 1; i <= 8; i++) {
    for (const b of batches()) b.geometry.addEventListener('dispose', () => disposed++);
    property.updatedAt++; property.furniture[0].x++; sync(); sync();
    assert.equal(disposed, 2 * i);
    assert.equal(batches().length, 2);
  }
  assert.equal(shared, 0);
});
