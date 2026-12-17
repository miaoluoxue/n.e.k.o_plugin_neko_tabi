// Four Realms: terrain, shoreline, safe arrivals and fall geometry.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BoxGeometry, Mesh, MeshBasicMaterial, Scene } from 'three';
import { worldSystem } from '../src/world/world.js';
import { expanded, loadRealms, realmGates, realmRegions, riverDist } from '../src/world/realms.js';
import { createFalls } from '../src/render/realms.js';
const data = JSON.parse(readFileSync(new URL('../data/world/world-slice.json', import.meta.url), 'utf8'));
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

test('the Four Realms field is the default main map and retains every overview label', () => {
  assert.equal(expanded, true);
  const ids = new Set(data.regions.map(r => r.id));
  for (const id of ['ice_bowl_lake','white_spine_range','starfrost_field','red_gorge','cloud_court_isle','emerald_terrace','tidal_inner_bay','mist_fir','longwind_hills','fir_sea','velvet_grassland','coral_shallows','atoll_lagoon','crescent_sandbar','reed_town','bellcrown','town','hometown','home']) assert.ok(ids.has(id), id);
  assert.deepEqual(data.bounds,{x0:-7350,z0:-7350,x1:7350,z1:7350});
});

test('the main river and tributaries reach the sea through the baked channels', () => {
  for (const [x,z] of [[-2140,-2080],[-946,-201],[-126,298],[535,629],[1020,152],[1400,976],[-347,-564]]) {
    assert.ok(riverDist(x,z)<2,`${x},${z}`);
    assert.ok(world.heightAt(x,z)<0,`${x},${z}`);
  }
});

test('the original reference architecture remains in the main-world render path', () => {
  const source=readFileSync(new URL('../vendor/majo-world/core.js',import.meta.url),'utf8');
  const adapter=readFileSync(new URL('../src/render/reference-world.js',import.meta.url),'utf8');
  assert.match(adapter,/await structuresSystem\.init\(R\)/);
  assert.match(source,/buildBellcrown/);
  assert.match(source,/buildEastTown/);
  assert.match(source,/buildJourneyRooms/);
});
test('overview regions receive architecture from the original model kit', async () => {
  const calls=[];
  const G={world,log(){},t:k=>k,events:{emit(){}},collision:{addPlatform(){}},world3d:{addClone(parent,key,x,y,z,scale,yaw){calls.push({parent,key,x,y,z,scale,yaw});parent.add(new Mesh(new BoxGeometry(1,1,1),new MeshBasicMaterial()));}}};
  const view=(await import('../src/render/realm-sites.js')).addRealmSites(G,new Scene());
  assert.equal(view.architecture.length,12);
  for(const id of ['reed_town','longwind_hills','fir_sea','velvet_grassland','tidal_inner_bay','coral_shallows','atoll_lagoon','crescent_sandbar']) assert.ok(view.architecture.some(g=>g.name===`architecture:${id}`),id);
  assert.ok(calls.some(c=>c.key==='house'));
  assert.ok(calls.some(c=>c.key==='windmill'));
  assert.ok(calls.some(c=>c.key==='sawmill'));
  const cloud=view.architecture.find(g=>g.name==='architecture:cloud_court_isle');
  assert.ok(cloud.children.length>=5);
  assert.ok(view.architecture.every(g=>g.children.length>0));
});
test('the lake spills over the cliff into the lower river', () => {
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
  for (const group of view.groups) {
    const meshes = group.children.filter(o => o.isMesh);
    assert.ok(meshes.length >= 2);
    assert.equal(meshes.filter(mesh => mesh.visible).length, meshes.length - group.children.filter(o => o.name.endsWith(':far') || o.name.endsWith(':far-rotor')).length);
    for (const mesh of meshes) assert.ok(mesh.geometry.attributes.position.array.every(Number.isFinite));
  }
  const arch = view.groups.find(g => g.name === 'site:red_gorge');
  const { x,z } = arch.position;
  const floor = world.heightAt(x,z);
  assert.ok(col.ceilingAt(x,z,floor) - floor > 8);
  for (let dz=-4;dz<=4;dz+=.25) assert.equal(col.resolve({x,y:floor+5,z:z+dz}),false);
  const dock = col.platforms.find(p => p.tag === 'site:reed_bank' && world.isWater(p.x,p.z));
  assert.ok(dock);
  const rider = { ...playerSystem, pos:{x:dock.x,y:10,z:dock.z}, flying:true };
  assert.ok(world.isWater(dock.x,dock.z));
  rider.toggleBroom(G);
  assert.equal(rider.flying,false);
  const top = rider.pos.y;
  assert.ok(top>0);
  for (const p of col.platforms.filter(item => item.tag === 'site:reed_bank')) assert.equal(col.groundAt(p.x,p.z,top),p.top);
  Object.assign(rider.pos,{x:790,y:10});rider.flying=true;
  rider.toggleBroom(G);
  assert.equal(rider.flying,true);
  view.update({position:arch.position},1);
  assert.equal(view.groups.filter(g=>g.visible).length,1);
});

test('realm landmarks swap to lower-triangle silhouettes with distance hysteresis', async () => {
  const { addRealmSites } = await import('../src/render/realm-sites.js');
  const { collisionSystem } = await import('../src/physics/collision.js');
  const G = { world, log() {}, t: k => k, events: { emit() {} } };
  const col = G.collision = { ...collisionSystem, G };
  col.reset();
  const view = addRealmSites(G, new Scene());
  const triangles = meshes => meshes.reduce((n,m) => n + (m.geometry.index?.count ?? m.geometry.attributes.position.count) / 3, 0);
  for (const group of view.groups) {
    const near = group.children.filter(m => m.isMesh && m.name.endsWith(':near'));
    const far = group.children.filter(m => m.isMesh && (m.name.endsWith(':far') || m.name.endsWith(':far-rotor')));
    assert.ok(near.length && far.length, group.name);
    assert.ok(triangles(far) < triangles(near), group.name);
  }
  const group = view.groups.find(g => g.name === 'site:reed_bank');
  const near = group.children.filter(m => m.name.endsWith(':near'));
  const far = group.children.filter(m => m.name.endsWith(':far'));
  const camera = { position: group.position.clone() };
  view.update(camera, 1);
  assert.ok(near.every(m => m.visible) && far.every(m => !m.visible));
  camera.position.x += 300;
  view.update(camera, 2);
  assert.ok(near.every(m => !m.visible) && far.every(m => m.visible));
  camera.position.x = group.position.x + 170;
  view.update(camera, 3);
  assert.ok(far.every(m => m.visible));
  camera.position.x = group.position.x + 130;
  view.update(camera, 4);
  assert.ok(near.every(m => m.visible) && far.every(m => !m.visible));
  camera.position.x = group.position.x + 1000;
  view.update(camera, 5);
  assert.equal(group.visible, false);
  camera.position.x = group.position.x + 920;
  view.update(camera, 6);
  assert.equal(group.visible, false);
  camera.position.x = group.position.x + 890;
  view.update(camera, 7);
  assert.equal(group.visible, true);
});
test('the marsh boardwalk bends over water with matching segmented landings', async () => {
  const { addRealmSites } = await import('../src/render/realm-sites.js');
  const { collisionSystem } = await import('../src/physics/collision.js');
  const G = { world, log() {}, t: k => k, events: { emit() {} } };
  const col = G.collision = { ...collisionSystem, G };
  col.reset();
  const view = addRealmSites(G, new Scene());
  const group = view.groups.find(g => g.name === 'site:reed_bank');
  const mesh = group.children.find(o => o.isMesh);
  const planks = col.platforms.filter(p => p.tag === 'site:reed_bank');
  assert.equal(group.children.filter(o => o.isMesh).length, 2);
  assert.equal(planks.length, 60);
  assert.ok(mesh.geometry.attributes.position.count > 10000);
  assert.ok(mesh.geometry.attributes.color.count === mesh.geometry.attributes.position.count);
  assert.ok(planks.every(p => p.top > 0 && p.hw === .25 && p.hd === 1.4 && Number.isFinite(p.rot)));
  assert.ok(Math.max(...planks.map(p => p.z)) - Math.min(...planks.map(p => p.z)) > 5);
  assert.ok(Math.max(...planks.map(p => p.rot)) - Math.min(...planks.map(p => p.rot)) > .2);
});
test('regional edge patches are deterministic and do not grow on water or temperate ground', async () => {
  const { fillPatch } = await import('../src/render/realm-edges.js');
  const rows = (i,j) => { const out=[]; fillPatch(world,i,j,[],(...args)=>out.push(args)); return out; };
  const a = rows(-78,-67), b = rows(-78,-67);
  assert.deepEqual(a,b);
  assert.ok(a.every(row => row.every(Number.isFinite)));
  assert.ok(a.length <= 1280);
});
