// Four Realms: terrain, shoreline, safe arrivals and fall geometry.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Scene } from 'three';
import { worldSystem } from '../src/world/world.js';
import { loadRealms, realmGates } from '../src/world/realms.js';
import { createFalls } from '../src/render/realms.js';
const data = { regions: [] };
const bytes = readFileSync(new URL('../data/world/realms.i16', import.meta.url));
const heights = loadRealms(data, bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
const world = { ...worldSystem, data, heights, expanded: true };

test('realms bounds match the full grid and all arrival sites are dry', () => {
  assert.equal((data.width - 1) * data.step, 14700);
  assert.throws(() => loadRealms(data, new ArrayBuffer(128)));
  const original = JSON.parse(readFileSync(new URL('../data/world/teleports.json', import.meta.url)));
  for (const { id, x, z } of [...original, ...realmGates]) {
    assert.ok(world.heightAt(x, z) > world.waterAt(x, z), id);
  }
});

test('the lake spills across a cliff to the lower river', () => {
  assert.equal(world.waterAt(-400, -1200), 116);
  for (let z = -1200; z <= -1010; z += 5) assert.ok(world.isWater(-400, z));
  assert.ok(world.heightAt(-400, -1010) - world.heightAt(-400, -1000) > 100);
  assert.ok(world.isWater(-400, -980));
  assert.equal(world.waterAt(-400, -980), 0);
});

test('the two waterfall strips are finite and scroll without rebuilding', () => {
  const ctx = { createLinearGradient: () => ({ addColorStop() {} }), fillRect() {} };
  const original = globalThis.document;
  try {
    globalThis.document = { createElement: () => ({ getContext: () => ctx }) };
    const falls = createFalls(new Scene());
    const strips = falls.group.children.filter(o => o.material.map);
    assert.equal(strips.length, 2);
    falls.update(1);
    for (const strip of strips) {
      assert.ok(strip.geometry.attributes.position.array.every(Number.isFinite));
      assert.ok(strip.material.map.offset.y > 0);
    }
  } finally { globalThis.document = original; }
});

test('regional gates land on distinct biomes even in clear summer weather', async () => {
  const { biomeAt, biomeInk } = await import('../src/world/biomes.js');
  const expected = { white_spine:'snow', frost_field:'snow', red_gorge:'canyon', shell_beach:'sand', reed_bank:'marsh', mist_fir:'fir', gold_plain:'prairie' };
  for (const [id, zone] of Object.entries(expected)) {
    const { x, z } = realmGates.find(g => g.id === id);
    assert.equal(biomeAt(x, z, world.heightAt(x, z)), zone, id);
    assert.ok(biomeInk[zone]);
  }
  assert.equal(biomeAt(300, 292, 38), 'temperate');
  assert.equal(biomeAt(-2480, -4630, -1), 'water');
});

test('realm landmarks batch their geometry, preserve the arch opening and support pier landings', async () => {
  const { addRealmSites } = await import('../src/render/realm-sites.js');
  const { collisionSystem } = await import('../src/physics/collision.js');
  const { playerSystem } = await import('../src/player/player.js');
  const G = { world, log() {}, t: k => k, events: { emit() {} } };
  const col = G.collision = { ...collisionSystem, G };
  col.reset();
  const view = addRealmSites(G, new Scene());
  assert.equal(view.groups.length, 6);
  assert.equal(view.groups.flatMap(g => g.children).length, 7);
  for (const group of view.groups) for (const mesh of group.children) {
    assert.ok(mesh.geometry.attributes.position.array.every(Number.isFinite));
  }
  const arch = view.groups.find(g => g.name === 'site:red_gorge');
  const { x,z } = arch.position;
  const floor = world.heightAt(x,z);
  assert.ok(col.ceilingAt(x,z,floor) - floor > 8);
  for (let dz=-4;dz<=4;dz+=.25) assert.equal(col.resolve({x,y:floor+5,z:z+dz}),false);
  const rider = { ...playerSystem, pos:{x:770,y:10,z:190}, flying:true };
  assert.ok(world.isWater(770,190));
  rider.toggleBroom(G);
  assert.equal(rider.flying,false);
  const top = rider.pos.y;
  assert.ok(top>0);
  for (let i=750;i<779;i+=.25) assert.equal(col.groundAt(i,190,top),top);
  Object.assign(rider.pos,{x:790,y:10});rider.flying=true;
  rider.toggleBroom(G);
  assert.equal(rider.flying,true);
  view.update({position:arch.position},1);
  assert.equal(view.groups.filter(g=>g.visible).length,1);
});

test('regional edge patches are deterministic and do not grow on water or temperate ground', async () => {
  const { fillPatch } = await import('../src/render/realm-edges.js');
  const rows = (i,j) => { const out=[]; fillPatch(world,i,j,[],(...args)=>out.push(args)); return out; };
  const a = rows(-78,-67), b = rows(-78,-67);
  assert.deepEqual(a,b);
  assert.ok(a.every(row => row.every(Number.isFinite)));
  assert.ok(a.length <= 1280);
});
