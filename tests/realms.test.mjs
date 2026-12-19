// Four Realms: terrain, shoreline, safe arrivals and fall geometry.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BoxGeometry, Mesh, MeshBasicMaterial, Scene } from 'three';
import { worldSystem } from '../src/world/world.js';
import { expanded, loadRealms, riverDist } from '../src/world/realms.js';
import { createFalls } from '../src/render/realms.js';
const data = JSON.parse(readFileSync(new URL('../data/world/world-slice.json', import.meta.url), 'utf8'));
const bytes = readFileSync(new URL('../data/world/realms.i16', import.meta.url));
const arrivals = JSON.parse(readFileSync(new URL('../data/world/teleports.json', import.meta.url)));
const regionalSites = data.regions.filter(r => !r.ref);
const heights = loadRealms(data, bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
const world = { ...worldSystem, data, heights, expanded: true };

test('Bellcrown streets, upper terrace and east town match their built elevations', () => {
  for (const [x,z] of [[0,61],[-188,26],[232,-52],[-228,-44],[70,-228],[-35,-240],
    [-170,-110],[110,-120],[180,-60],[22,-52],[0,-36],[0,0]]) {
    assert.equal(world.rawHeightAt(-2160+x,-520+z), 30, `street ${x},${z}`);
  }
  for (let x=-60;x<=60;x+=5) for (let z=-60;z<=60;z+=5) {
    if (Math.hypot(x,z)<=60) assert.equal(world.rawHeightAt(-2160+x,-670+z),46);
  }
  for (let x=2184;x<=2254;x+=2) for (let z=14;z<=92;z+=2) {
    assert.equal(world.rawHeightAt(x,z),19);
  }
});

test('missing terrain identifies the main height file and HTTP status', async t => {
  t.mock.method(globalThis, 'fetch', async url => {
    if (url === 'data/world/world-slice.json') return { ok: true, json: async () => structuredClone(data) };
    assert.equal(url, 'data/world/realms.i16');
    return { ok: false, status: 404 };
  });
  await assert.rejects(({ ...worldSystem }).init({}), /realms\.i16: 404/);
});

test('realms bounds match the full grid and all arrival sites are dry', () => {
  assert.equal((data.width - 1) * data.step, 14700);
  assert.throws(() => loadRealms(data, new ArrayBuffer(128)));
  for (const { id, x, z } of arrivals) {
    assert.ok(world.inBounds(x, z), id);
    assert.equal(world.isWater(x, z), false, id);
  }
});

test('the Four Realms field is the default main map and retains every overview label', () => {
  assert.equal(expanded, true);
  const ids = new Set(data.regions.map(r => r.id));
  for (const id of ['ice_bowl_lake','white_spine_range','starfrost_field','red_gorge','cloud_court_isle','emerald_terrace','tidal_inner_bay','mist_fir','longwind_hills','fir_sea','velvet_grassland','coral_shallows','atoll_lagoon','crescent_sandbar','reed_town','bellcrown','town','hometown','home']) assert.ok(ids.has(id), id);
  assert.deepEqual(data.bounds,{x0:-7350,z0:-7350,x1:7350,z1:7350});
});

test('the default renderer covers the same world bounds as the loaded terrain without URL parameters', async () => {
  const { world: reference } = await import('../vendor/majo-world/core.js');
  const half=reference.WORLD.half;
  assert.equal(half,data.bounds.x1);
  assert.equal(-half,data.bounds.z0);
  for(const gate of regionalSites) {
    assert.ok(Math.abs(gate.x)<half && Math.abs(gate.z)<half,gate.id);
  }
});

test('the renderer uses only the injected river network and preserves the standalone reference', async () => {
  const { G, world: reference } = await import('../vendor/majo-world/core.js');
  const saved = G.realmField;
  try {
    G.realmField = null;
    const oldDistance = reference.riverDist(-870, -1160);
    assert.ok(oldDistance < 1);
    assert.ok(world.riverDist(-870, -1160) > 450);
    G.realmField = world;
    assert.equal(reference.riverDist(-870, -1160), world.riverDist(-870, -1160));
    assert.equal(reference.riverDist(-946, -201), 0);
    G.realmField = null;
    assert.equal(reference.riverDist(-870, -1160), oldDistance);
  } finally {
    G.realmField = saved;
  }
});

test('the main river and tributaries reach the sea through the baked channels', () => {
  for (const [x,z] of [[-2140,-2080],[-946,-201],[-126,298],[535,629],[1020,152],[1400,976],[-347,-564]]) {
    assert.ok(riverDist(x,z)<2,`${x},${z}`);
    assert.ok(world.heightAt(x,z)<0,`${x},${z}`);
  }
});

test('coral island arrival joins the village without an artificial crater or switchbacks', async () => {
  const { trails } = await import('../src/world/realm-routes.js');
  const gate=arrivals.find(g=>g.id==='south_reef');
  for(let i=0;i<16;i++) {
    const angle=i*Math.PI/8;
    let previous=world.heightAt(gate.x,gate.z);
    for(let d=5;d<=55;d+=5) {
      const y=world.heightAt(gate.x+d*Math.cos(angle),gate.z+d*Math.sin(angle));
      assert.ok(Math.abs(y-previous)/5<.4,`steep terrace edge at ${i}:${d}`);
      previous=y;
    }
  }
  const line=trails.south_reef;
  assert.deepEqual(line[0],[gate.x,gate.z]);
  const length=line.slice(1).reduce((sum,[x,z],i)=>sum+Math.hypot(x-line[i][0],z-line[i][1]),0);
  assert.ok(length<1.2*Math.hypot(line.at(-1)[0]-gate.x,line.at(-1)[1]-gate.z));
});

test('coastal reservations protect each pier and tower without clearing the creek bank between sites', async () => {
  const { reserveSites } = await import('../src/render/realm-sites.js');
  const areas=[];
  reserveSites(areas);
  const protectedAt=(x,z)=>areas.some(p=>Math.hypot(p.x-x,p.z-z)<p.r);
  for(const [x,z] of [[3350,2840],[3290.55,2887.45],[3287.9,2890.1],[4780,298],[4730.45,345.55],[4727.9,348.1]]) {
    assert.ok(protectedAt(x,z),`missing reservation at ${x},${z}`);
  }
  assert.equal(protectedAt(3394.1,2907),false);
  assert.equal(protectedAt(3394.1,2899.6),false);
});

test('surveyed creeks descend continuously into existing water without changing swimming depth', async () => {
  const { creeks } = await import('../src/world/realm-routes.js');
  for(const id of ['meadow','lake','reed_bank','south_cape','gold_plain','south_reef','shell_beach']) assert.ok(creeks[id],id);
  for(const [id,line] of Object.entries(creeks)) {
    const [x,z]=line[0];
    assert.ok(world.heightAt(x,z)>world.waterAt(x,z)+5,id);
    assert.equal(world.isWater(x,z),false,id);
    let previous=world.heightAt(x,z);
    for(let i=1;i<line.length;i++) {
      const [ax,az]=line[i-1], [bx,bz]=line[i];
      const distance=Math.hypot(bx-ax,bz-az);
      assert.ok(distance>0 && distance<26,id);
      const count=Math.ceil(distance*2);
      for(let j=1;j<=count;j++) {
        const y=world.heightAt(ax+(bx-ax)*j/count,az+(bz-az)*j/count);
        assert.ok(y<=previous+.0001,`${id} rises at segment ${i}`);
        previous=y;
      }
    }
    assert.ok(previous<=world.waterAt(...line.at(-1)),`${id} stops above water`);
  }
});

test('regional footpaths stay on dry walkable grades between their control points', async () => {
  const { trails } = await import('../src/world/realm-routes.js');
  for(const id of ['white_spine','red_gorge','mist_fir','gold_plain','reed_bank','shell_beach','frost_field','twin_falls','south_reef']) {
    const gate=arrivals.find(g=>g.id===id);
    assert.deepEqual(trails[id][0],[gate.x,gate.z],id);
  }
  for(const [id,line] of Object.entries(trails)) {
    assert.ok(line.length>=2,id);
    for(let i=1;i<line.length;i++) {
      const [ax,az]=line[i-1], [bx,bz]=line[i];
      const length=Math.hypot(bx-ax,bz-az), n=Math.ceil(length);
      assert.ok(length>0,id);
      let previous=world.heightAt(ax,az);
      for(let j=0;j<=n;j++) {
        const x=ax+(bx-ax)*j/n,z=az+(bz-az)*j/n,y=world.heightAt(x,z);
        assert.ok(y>=world.waterAt(x,z)+.65,`${id} crosses water at ${x},${z}`);
        assert.ok(Math.abs(y-previous)*n/length<=.4,`${id} too steep at ${x},${z}`);
        previous=y;
      }
    }
  }
});

test('route masks reserve continuous narrow corridors across positive and negative tile boundaries', async () => {
  const { trails, creeks } = await import('../src/world/realm-routes.js');
  const { routeAtlas, onRoute } = await import('../src/render/route-atlas.js');
  const atlas=routeAtlas();
  assert.equal(routeAtlas(),atlas);
  assert.ok(atlas.image.data.byteLength<16*1024*1024);
  for(const line of [...Object.values(trails),...Object.values(creeks)]) {
    for(let i=1;i<line.length;i++) {
      const [ax,az]=line[i-1], [bx,bz]=line[i];
      const n=Math.ceil(Math.hypot(bx-ax,bz-az)*4);
      for(let j=0;j<=n;j++) {
        const x=ax+(bx-ax)*j/n,z=az+(bz-az)*j/n;
        assert.ok(onRoute(x,z),`missing corridor at ${x},${z}`);
      }
    }
  }
  assert.equal(onRoute(-120,3389.5),true);
  assert.equal(onRoute(-120,3397),false);
  assert.equal(onRoute(300,292),false);
  assert.equal(onRoute(7000,-7000),false);
});

test('saved cabins recover invalid sites without losing contents or moving packed and valid homes', async () => {
  const { homesteadSystem } = await import('../src/homestead/homestead.js');
  const { teleportSystem } = await import('../src/teleport/teleport.js');
  const { catgirlSystem } = await import('../src/catgirl/catgirl.js');
  const interior = JSON.parse(readFileSync(new URL('../data/home/interior.json', import.meta.url)));
  const gates = JSON.parse(readFileSync(new URL('../data/world/teleports.json', import.meta.url)));
  const gate = gates.find(g => g.id === 'home_gate');
  for (const [x, z, packed, recover] of [[235, 450, false, true], [-4775, -3225, false, true], [8000, 0, false, true],
    [205, -125, false, false], [235, 450, true, false]]) {
    const site = { x, z, yaw: 1.25 };
    const raw = { site, packed, stock: { chair: 3 }, furniture: [], updatedAt: 8 };
    const G = {
      world: { ...world, homeSite: { x, z } },
      teleport: { ...teleportSystem, nodes: [{ ...gate, x: x + 12, z: z + 20 }] },
      catgirl: { ...catgirlSystem, homeSite: { x, z } },
      events: { emit() {} }, saveNow() { assert.fail('loading must not overwrite the original save'); },
    };
    const home = G.homestead = Object.create(homesteadSystem);
    home.G = G;
    home.load(raw, interior);
    const expected = recover ? data.home : site;
    assert.deepEqual(home.site, { x: expected.x, z: expected.z, yaw: 1.25 });
    assert.deepEqual(raw.site, { x, z, yaw: 1.25 });
    assert.equal(home.packed, packed);
    assert.deepEqual(home.snapshot().stock, { chair: 3 });
    assert.deepEqual(home.snapshot().furniture, []);
    assert.equal(home.snapshot().updatedAt, 8);
    if (recover) {
      assert.deepEqual(G.world.homeSite, { x: data.home.x, z: data.home.z });
      assert.deepEqual(G.catgirl.homeSite, G.world.homeSite);
      assert.equal(G.teleport.nodes[0].x, gate.x);
      assert.equal(G.teleport.nodes[0].z, gate.z);
    }
  }
});

test('saved owners recover after platforms load without losing a dock, upper floor or flight', async () => {
  const { playerSystem } = await import('../src/player/player.js');
  const { world3dSystem } = await import('../src/render/three-world.js');
  const { collisionSystem } = await import('../src/physics/collision.js');
  const spawn = { x: data.spawn.x, z: data.spawn.z, y: world.heightAt(data.spawn.x, data.spawn.z) };
  for (const [owner, expected] of [
    [{ x: 235, z: 450, y: 12 }, spawn],
    [{ x: 8000, z: 200, y: 12 }, spawn],
    [{ x: null, z: 450 }, spawn],
    [{ x: 250, z: 447, y: .55 }, { x: 250, z: 447, y: .55 }],
    [{ x: 300, z: 292, y: 41.25 }, { x: 300, z: 292, y: 41.25 }],
    [{ x: 205, z: -125, y: -10 }, { x: 205, z: -125, y: 43 }],
    [{ x: -400, z: -1180, y: 135, flying: true }, { x: -400, z: -1180, y: 135 }],
    [{ x: -400, z: -1180, y: 10, flying: true }, { x: -400, z: -1180, y: 116.9 }],
  ]) {
    const G = { world, state: { owner }, input: {}, reportError(id, error) { throw error; } };
    const col = G.collision = { ...collisionSystem, G };
    col.reset();
    const player = { ...playerSystem, pos: {} };
    player.init(G);
    const view = { ...world3dSystem, applySettings() {}, setup() {
      col.addPlatform({ x: 250, z: 447, r: 1, top: .55, thick: .16 });
      col.addPlatform({ x: 300, z: 292, r: 2, top: 41.25, thick: .2 });
    } };
    await view.init(G);
    assert.deepEqual(player.pos, expected, JSON.stringify(owner));
    assert.equal(player.flying, !!owner.flying);
    assert.equal(player.grounded, !owner.flying);
  }
});

test('light terrain keeps every cell across culled tiles and shares seam normals', async () => {
  const { world3dSystem } = await import('../src/render/three-world.js');
  const { Vector3 } = await import('three');
  const width = 267, height = 139, step = 10;
  const grid = { width, height, step, bounds: { x0: -1810, z0: -470 } };
  const heights = Float32Array.from({ length: width * height }, (_, i) => 30 + 12 * Math.sin(i * .03));
  const meadow = { kind: 'meadow' };
  const view = { ...world3dSystem, scene: new Scene() };
  view.buildTerrain({ world: { data: grid, heights, regionAt: () => meadow } });
  const tiles = view.scene.children.filter(o => o.isMesh);
  assert.ok(tiles.length > 1, 'terrain must be independently cullable');
  const first = tiles[0], seen = new Set(), point = new Vector3();
  for (const tile of tiles) {
    const geo = tile.geometry;
    assert.ok(tile.frustumCulled && tile.receiveShadow);
    assert.equal(tile.material, first.material);
    for (const key of ['position', 'normal', 'color']) assert.equal(geo.attributes[key], first.geometry.attributes[key]);
    assert.ok(geo.boundingSphere.radius < (width - 1) * step / 2);
    const { start, count } = geo.drawRange;
    assert.ok(count > 0 && count % 6 === 0 && start + count <= geo.index.count);
    const indices = geo.index.array;
    for (let k = start; k < start + count; k += 6) {
      const a = indices[k];
      assert.ok(a % width < width - 1 && a < width * (height - 1) && !seen.has(a));
      seen.add(a);
      assert.deepEqual(Array.from(indices.subarray(k, k + 6)), [a, a + width, a + 1, a + 1, a + width, a + width + 1]);
      for (const v of [a, a + 1, a + width, a + width + 1]) {
        point.fromBufferAttribute(geo.attributes.position, v);
        assert.ok(geo.boundingSphere.containsPoint(point), 'tile bounds must include its outer row and column');
      }
    }
  }
  assert.equal(seen.size, (width - 1) * (height - 1));
});

test('light terrain follows the fog depth plane and restores tiles before the next render', async () => {
  const { world3dSystem } = await import('../src/render/three-world.js');
  const { Fog, PerspectiveCamera } = await import('three');
  const scene = new Scene(), camera = new PerspectiveCamera(60, 2, .1, 6000);
  scene.fog = new Fog(0xffffff, 20, 600);
  const view = { ...world3dSystem, ready: true, scene, camera, renderer: { render() {} } };
  const grid = { width: 139, height: 267, step: 10, bounds: { x0: -690, z0: -2660 } };
  const meadow = { kind: 'meadow' };
  view.buildTerrain({ world: { data: grid, heights: new Float32Array(grid.width * grid.height), regionAt: () => meadow } });
  camera.position.set(0, 10, 540);
  view.render({});
  const tiles = scene.children.filter(o => o.isMesh);
  const at = (x, z) => tiles.find(o => {
    const { min, max } = o.geometry.boundingBox;
    return min.x <= x && x <= max.x && min.z <= z && z <= max.z;
  });
  assert.equal(at(650, -10).visible, true, 'edge is inside the fog plane despite its radial distance');
  assert.equal(at(650, -2500).visible, false, 'distant tile is fully fogged');
  scene.fog.far = 4000;
  view.render({});
  assert.ok(tiles.every(o => o.visible), 'weather changes work without camera movement');
  scene.fog.far = 600;
  camera.position.z = -3200;
  camera.rotation.y = Math.PI;
  view.render({});
  assert.equal(at(650, -2650).visible, true, 'turning restores the opposite end');
  assert.equal(at(650, -10).visible, false);
});

test('legacy landmarks follow dry ground, walkable shorelines and local water levels', async () => {
  const { world3dSystem } = await import('../src/render/three-world.js');
  const { collisionSystem } = await import('../src/physics/collision.js');
  const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url)));
  const landmarks = read('../data/world/landmarks.json');
  const manifest = read('../assets/manifest.json');
  const specs = read('../data/physics/model-colliders.json');
  const G = { world: { ...world, landmarks } };
  const col = G.collision = { ...collisionSystem, G, manifest, specs };
  col.reset();
  const models = {};
  for (const { model } of landmarks) {
    const entry = model === 'dock' ? manifest.bld_dock : model === 'boat' ? manifest.bld_boat_rowing : null;
    models[model] = { scene: new Scene(), scale: entry?.scale || 1 };
  }
  const view = G.world3d = { ...world3dSystem, G, models, scene: new Scene(), refMode: false, landmarksGroup: null };
  view.buildWater(G);
  const { width, height, widthSegments, heightSegments } = view.water.geometry.parameters;
  assert.equal(width, data.bounds.x1 - data.bounds.x0);
  assert.equal(height, data.bounds.z1 - data.bounds.z0);
  assert.ok(Math.max(width / widthSegments, height / heightSegments) <= 256, 'water cells preserve boat floor depth');
  view.placeLandmarks(G);
  assert.equal(view.landmarksGroup.children.length, landmarks.length);
  for (const item of landmarks) {
    const { id, model, x, z, scale, rot } = item;
    const obj = view.landmarksGroup.children.find(o => o.userData.landmark === id);
    assert.ok(obj, id);
    const y = obj.position.y, water = world.waterAt(x, z);
    assert.ok(world.inBounds(x, z), id);
    if (model === 'dock') {
      const deck = y + specs.bld_dock.top * scale;
      assert.ok(Math.abs(deck - water - .55) < .001, `${id} deck height`);
      assert.ok(Math.abs(col.groundAt(x, z) - deck) < .001, `${id} platform`);
      const dx = Math.cos(rot) * specs.bld_dock.hw * scale;
      const dz = -Math.sin(rot) * specs.bld_dock.hw * scale;
      const shore = world.heightAt(x + dx, z + dz);
      assert.ok(shore >= water + .35 && Math.abs(shore - deck) < .35, `${id} shore`);
      assert.ok(world.heightAt(x - dx, z - dz) < water, `${id} outer edge`);
    } else if (model === 'boat') {
      assert.ok(world.heightAt(x, z) < y && y < water, `${id} draft`);
      const floor = y + .245 * scale;
      assert.ok(floor > Math.max(water, view.water.position.y), `${id} floor clears rendered water`);
    } else {
      assert.equal(world.isWater(x, z), false, `${id} needs dry ground`);
      assert.equal(y, world.heightAt(x, z), id);
    }
  }
  view.refMode = true;
  view.placeLandmarks(G);
  assert.deepEqual(view.landmarksGroup.children.map(o => o.userData.landmark), landmarks.filter(i => i.both).map(i => i.id));
});

test('reference POIs and character anchors resolve onto the active Four Realms terrain', async () => {
  const { G, world: reference } = await import('../vendor/majo-world/core.js');
  const saved = G.realmField;
  try {
    G.realmField = world;
    for (const id of ['bellcrown', 'hometown', 'village', 'town', 'sunhill']) assert.ok(reference.POI[id], id);
    for (const [id, { x, z }] of Object.entries(reference.POI)) {
      assert.ok(world.inBounds(x, z), id);
      assert.equal(reference.heightAt(x, z), world.rawHeightAt(x, z), id);
      assert.equal(world.isWater(x, z), false, `${id} is submerged`);
    }
    for (const [id, anchor] of Object.entries(reference.ANCHORS)) {
      const point = reference.anchor(id);
      assert.ok(world.inBounds(point.x, point.z), id);
      assert.ok(Number.isFinite(point.y) && point.y >= world.heightAt(point.x, point.z) - .001, id);
      if (anchor.floor !== 'water') assert.ok(point.y > world.waterAt(point.x, point.z) + .35, id);
    }
    const hill = reference.POI.sunhill, painter = reference.ANCHORS.sunhill_painter;
    assert.deepEqual([painter.x, painter.z], [hill.x, hill.z]);
  } finally { G.realmField = saved; }
});

test('overview regions receive architecture from the original model kit', async () => {
  const calls=[];
  const G={world,log(){},t:k=>k,events:{emit(){}},collision:{addPlatform(){}},world3d:{addClone(parent,key,x,y,z,scale,yaw){calls.push({parent,key,x,y,z,scale,yaw});parent.add(new Mesh(new BoxGeometry(1,1,1),new MeshBasicMaterial()));}}};
  const view=(await import('../src/render/realm-sites.js')).addRealmSites(G,new Scene());
  const expected=regionalSites.map(site=>`architecture:${site.id}`).sort();
  assert.deepEqual(view.architecture.map(root=>root.name).sort(),expected);
  const { trails } = await import('../src/world/realm-routes.js');
  for(const gate of arrivals.filter(g => !g.ref && trails[g.id])) {
    const root=view.architecture.find(g=>g.name===`architecture:${gate.id}`);
    const buildings=calls.filter(c=>c.parent===root);
    assert.ok(buildings.some(c=>['house','watchTower','sawmill','gazebo'].includes(c.key)),gate.id);
    for(const c of buildings) {
      const x=root.position.x+c.x,z=root.position.z+c.z;
      assert.ok(!world.isWater(x,z),`${gate.id}:${c.key} on dry ground`);
      for(const arrival of arrivals) assert.ok(Math.hypot(x-arrival.x,z-arrival.z)>12,`${gate.id}:${c.key} blocks ${arrival.id}`);
    }
  }
  assert.ok(calls.some(c=>c.key==='house'));
  assert.ok(calls.some(c=>c.key==='windmill'));
  assert.ok(calls.some(c=>c.key==='sawmill'));
  const cloud=view.architecture.find(g=>g.name==='architecture:cloud_court_isle');
  assert.ok(cloud.children.length>=5);
  assert.ok(view.architecture.every(g=>g.children.length>0));
});
test('the ice bowl holds a lake inside a dry rim, clear of its gate and buildings', async () => {
  const { addRealmSites } = await import('../src/render/realm-sites.js');
  const { G, world: reference } = await import('../vendor/majo-world/core.js');
  const saved = G.realmField;
  try {
    G.realmField = world;
    assert.equal(world.waterAt(-4970, -3150), 116);
    assert.ok(world.isWater(-4970, -3150));
    assert.ok(reference.isWater(-4970, -3150));
    assert.ok(reference.isWater(-400, -1180));
    assert.equal(world.waterAt(-4970, -3040), 0, 'the next valley is outside the lake');
    for (let x = -5060; x <= -4840; x += 5) {
      for (const z of [-3300, -3050]) assert.ok(world.heightAt(x, z) > 116, `dry rim ${x},${z}`);
    }
    for (let z = -3300; z <= -3050; z += 5) {
      for (const x of [-5060, -4840]) assert.ok(world.heightAt(x, z) > 116, `dry rim ${x},${z}`);
    }
    const gate = arrivals.find(g => g.id === 'ice_bowl_lake');
    assert.equal(world.isWater(gate.x, gate.z), false);
    const buildings = [];
    addRealmSites({ world, world3d: { addClone(parent, key, x, y, z) {
      if (parent.name === 'architecture:ice_bowl_lake') buildings.push([key, parent.position.x + x, parent.position.z + z]);
    } } }, new Scene());
    assert.equal(buildings.length, 2);
    for (const [key, x, z] of buildings) {
      for (const dx of [-4, 0, 4]) for (const dz of [-4, 0, 4]) {
        assert.ok(world.heightAt(x + dx, z + dz) > 116, `${key} above the water`);
      }
    }
  } finally { G.realmField = saved; }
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
    const ice = falls.group.getObjectByName('lake:ice_bowl_lake');
    assert.ok(ice);
    const centre = ice.getWorldPosition(ice.position.clone());
    assert.deepEqual(centre.toArray(), [-4950, 116, -3175]);
    assert.equal(ice.geometry.parameters.width, 220);
    assert.equal(ice.geometry.parameters.height, 250);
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
    const { x, z } = arrivals.find(g => g.id === id);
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
  assert.deepEqual(view.groups.map(g=>g.name).sort(), ['frost_field','gold_plain','mist_fir','red_gorge','reed_bank','shell_beach','tide_arch','white_spine'].map(id=>`site:${id}`));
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

test('sea arch spans shallow water and the glacier has solid, landable ice columns', async () => {
  const { addRealmSites, reserveSites } = await import('../src/render/realm-sites.js');
  const { collisionSystem } = await import('../src/physics/collision.js');
  const G={world};
  const col=G.collision={...collisionSystem,G};
  col.reset();
  const view=addRealmSites(G,new Scene());
  const arch=view.groups.find(g=>g.name==='site:tide_arch');
  const ice=view.groups.find(g=>g.name==='site:frost_field');
  assert.ok(arch && ice);
  const reserved=[];reserveSites(reserved);
  for(const root of [arch,ice]) {
    assert.ok(reserved.some(p=>Math.hypot(p.x-root.position.x,p.z-root.position.z)<.01 && p.r>=15));
  }
  const {x,z}=arch.position;
  assert.ok(world.isWater(x,z));
  const crown=col.platforms.find(p=>p.tag===arch.name && Math.hypot(p.x-x,p.z-z)<.01);
  assert.ok(crown && crown.top>9);
  const ceiling=col.ceilingAt(x,z,0);
  assert.ok(ceiling>5 && ceiling<crown.top);
  assert.equal(col.groundAt(x,z),crown.top);
  const cs=Math.cos(crown.rot),sn=Math.sin(crown.rot);
  for(let v=-6;v<=6;v+=.25) {
    assert.equal(col.resolve({x:x+v*sn,y:1,z:z+v*cs}),false,'water passage stays clear');
  }
  for(const side of [-1,1]) {
    assert.equal(col.resolve({x:x+side*9*cs,y:1,z:z-side*9*sn}),true,'solid arch foot');
  }
  const columns=col.platforms.filter(p=>p.tag===ice.name);
  assert.ok(columns.length>=5);
  for(const p of columns) {
    const ground=world.heightAt(p.x,p.z);
    assert.ok(p.top-ground>3);
    assert.equal(col.groundAt(p.x,p.z),p.top);
    assert.equal(col.resolve({x:p.x,y:ground+.1,z:p.z}),true);
  }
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
  const platforms = col.platforms.length;
  view.setQuality('low');
  view.update(camera, 8);
  assert.equal(group.visible, false);
  camera.position.x = group.position.x + 140;
  view.update(camera, 9);
  assert.ok(group.visible && far.every(m => m.visible));
  view.setQuality('med');
  view.update(camera, 10);
  assert.ok(near.every(m => m.visible));
  assert.equal(col.platforms.length, platforms);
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
test('shell beach bridge connects both banks with a clear deck and solid side rails', async () => {
  const { addRealmSites } = await import('../src/render/realm-sites.js');
  const { collisionSystem } = await import('../src/physics/collision.js');
  const { trails, creeks } = await import('../src/world/realm-routes.js');
  const G={world};
  const col=G.collision={...collisionSystem,G};
  col.reset();
  const view=addRealmSites(G,new Scene());
  const bridge=col.platforms.find(p=>p.tag==='site:shell_beach');
  assert.ok(bridge,'missing walkable deck');
  const {x,z,hw,hd,rot,top}=bridge;
  const cs=Math.cos(rot),sn=Math.sin(rot);
  const at=(u,v)=>({x:x+u*cs+v*sn,z:z-u*sn+v*cs});
  const distanceToLine=line=>Math.min(...line.slice(1).map(([bx,bz],i)=>{
    const [ax,az]=line[i],dx=bx-ax,dz=bz-az;
    const t=Math.max(0,Math.min(1,((x-ax)*dx+(z-az)*dz)/(dx*dx+dz*dz)));
    return Math.hypot(x-ax-t*dx,z-az-t*dz);
  }));
  assert.ok(distanceToLine(trails.shell_beach)<.02);
  assert.ok(distanceToLine(creeks.shell_beach)<.02);
  for(const side of [-1,1]) {
    const bank=at(side*(hw+.1),0);
    const floor=world.heightAt(bank.x,bank.z);
    assert.ok(top>=floor && top-floor<.7,'both approaches are walkable');
    const rail=at(0,side*(hd-.1));
    assert.equal(col.resolve({...rail,y:top}),true,'rail blocks lateral travel');
    for(let u=-hw+.1;u<hw;u+=.25) {
      const p=at(u,side*.35);
      assert.equal(col.groundAt(p.x,p.z,floor),top);
      assert.equal(col.resolve({...p,y:top}),false,'walking lane stays clear');
    }
  }
  const group=view.groups.find(g=>g.name==='site:shell_beach');
  const camera={position:group.position.clone()};
  camera.position.x+=340;
  view.update(camera,1);
  assert.ok(group.children.some(m=>m.visible&&m.name.endsWith(':far')));
  assert.equal(col.groundAt(x,z,top),top);
});

test('regional edge patches are deterministic and do not grow on water or temperate ground', async () => {
  const { fillPatch } = await import('../src/render/realm-edges.js');
  const rows = (i,j) => { const out=[]; fillPatch(world,i,j,[],(...args)=>out.push(args)); return out; };
  const a = rows(-78,-67), b = rows(-78,-67);
  assert.deepEqual(a,b);
  assert.ok(a.every(row => row.every(Number.isFinite)));
  assert.ok(a.length <= 1280);
});


test('marsh patches stay sparse and switch quality at a stationary camera', async () => {
  const { createEdges, fillPatch } = await import('../src/render/realm-edges.js');
  const flat = { heightAt: () => 1, waterAt: () => 0 };
  const camera = { position: { x: 1040, y: 4, z: 220 } };
  const view = createEdges({ world: flat }, new Scene(), []);
  const visible = () => view.root.children.filter(m => m.visible && m.count);
  const counts = () => visible().map(m => m.count);
  view.update(camera);
  const high = counts();
  assert.equal(high.length, 25);
  assert.ok(high.every(n => n > 0 && n < 1280), 'flat marsh should not fill the instance buffer');
  assert.ok(new Set(high).size > 1, 'density varies across the wetland');
  for (const quality of ['low', 'mobile']) {
    view.setQuality(quality);
    view.update(camera);
    assert.equal(visible().length, 9);
    assert.ok(counts().every(n => n <= 640));
    const version = visible()[0].instanceMatrix.version;
    view.update(camera);
    assert.equal(visible()[0].instanceMatrix.version, version);
    view.setQuality('high');
    view.update(camera);
    assert.deepEqual(counts(), high);
  }
  assert.equal(fillPatch({ heightAt: () => -1, waterAt: () => 0 }, 16, 3, [], () => {}), 0);
  assert.equal(fillPatch(flat, 0, 0, [], () => {}), 0);
});

test('creek banks reuse the scenery pool, leave the channel open and respect relocated homes', async () => {
  const { fillPatch } = await import('../src/render/realm-edges.js');
  const { creeks } = await import('../src/world/realm-routes.js');
  const rows=reserved=>{
    const out=[];
    const count=fillPatch(world,3,5,reserved,(...row)=>out.push(row));
    assert.equal(count,out.length);
    assert.ok(count<=1280);
    return out;
  };
  const bank=rows([]);
  assert.ok(bank.length>0,'grassland creek has a visible bank');
  assert.deepEqual(bank,rows([]));
  const line=creeks.meadow;
  for(const [,x,y,z] of bank) {
    const d=Math.min(...line.slice(1).map(([bx,bz],i)=>{
      const [ax,az]=line[i],dx=bx-ax,dz=bz-az;
      const t=Math.max(0,Math.min(1,((x-ax)*dx+(z-az)*dz)/(dx*dx+dz*dz)));
      return Math.hypot(x-ax-t*dx,z-az-t*dz);
    }));
    assert.ok(d>.62 && d<4.3,`bank distance ${d}`);
    assert.ok(y>world.waterAt(x,z) && Number.isFinite(y));
  }
  const home={x:220,z:333,r:15};
  const clear=rows([home]);
  assert.ok(clear.length<bank.length);
  assert.ok(clear.every(([,x,,z])=>Math.hypot(x-home.x,z-home.z)>=home.r));
});

test('dense street batches reuse exact corners and cull separate blocks without changing triangles', async () => {
  const T = await import('three');
  const { optimizeStreetBlocks } = await import('../src/render/street-blocks.js');
  const group = new T.Group();
  const geometry = new T.BufferGeometry();
  const quads = 15001;
  const positions = new Float32Array(quads * 18);
  const colors = new Float32Array(quads * 18).fill(1);
  const normals = new Float32Array(quads * 18);
  const uv = new Float32Array(quads * 12);
  for (let i = 0; i < quads; i++) {
    const x = (i < 8100 ? -80 : 80) + (i % 30) * 0.5;
    const y = Math.floor(i / 30) * 0.1;
    positions.set([x,y,0, x+0.5,y,0, x+0.5,y+0.1,0, x,y,0, x+0.5,y+0.1,0, x,y+0.1,0], i * 18);
    uv.set([0,0, 1,0, 1,1, 0,0, 1,1, 0,1], i * 12);
    for (let j = 0; j < 6; j++) normals[i * 18 + j * 3 + 2] = 1;
  }
  colors[9] = 0.375;
  normals[27] = -0;
  uv[30] = 0.125;
  geometry.setAttribute('position', new T.BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new T.BufferAttribute(normals, 3));
  geometry.setAttribute('color', new T.BufferAttribute(colors, 3));
  geometry.setAttribute('uv', new T.BufferAttribute(uv, 2));
  const material = new T.MeshLambertMaterial({ vertexColors: true });
  material.name = '+vc';
  material.userData = { family: true, surface: 'wood' };
  const mesh = new T.Mesh(geometry, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.layers.set(3);
  mesh.renderOrder = 7;
  mesh.position.set(5, 2, -4);
  group.add(mesh);
  await optimizeStreetBlocks(group);
  assert.equal(group.children.length, 2);
  let vertices = 0, corners = 0, bytes = 0;
  const bounds = [];
  for (const part of group.children) {
    assert.equal(part.material, material);
    assert.equal(part.layers.mask, 8);
    assert.equal(part.renderOrder, 7);
    assert.ok(part.castShadow && part.receiveShadow && part.frustumCulled);
    assert.deepEqual(part.position.toArray(), [5, 2, -4]);
    const g = part.geometry;
    g.computeBoundingBox();
    bounds.push(g.boundingBox.clone());
    assert.ok(g.index.array instanceof Uint16Array);
    assert.equal(g.index.count % 6, 0);
    vertices += g.attributes.position.count;
    bytes += g.index.array.byteLength;
    for (const [name, original] of Object.entries(geometry.attributes)) {
      const attr = g.attributes[name];
      bytes += attr.array.byteLength;
      const expected = new Uint32Array(original.array.buffer);
      const actual = new Uint32Array(attr.array.buffer, attr.array.byteOffset, attr.array.length);
      for (let j = 0; j < g.index.count; j++) {
        const source = (corners + j) * attr.itemSize;
        const dest = g.index.array[j] * attr.itemSize;
        for (let k = 0; k < attr.itemSize; k++) {
          if (expected[source + k] !== actual[dest + k]) assert.fail(`${name} changed at corner ${corners + j}`);
        }
      }
    }
    corners += g.index.count;
  }
  assert.equal(corners, quads * 6);
  assert.equal(vertices, quads * 4 + 3, 'colour, signed-zero normal and UV seams stay separate');
  assert.ok(bytes < positions.byteLength * 3 + uv.byteLength);
  assert.ok(bounds[0].max.x < bounds[1].min.x);
  const camera = new T.OrthographicCamera(-20, 20, 40, -40, 0.1, 100);
  camera.position.set(-68, 20, 20);
  camera.updateMatrixWorld();
  group.updateMatrixWorld(true);
  const frustum = new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  assert.equal(group.children.filter(m => frustum.intersectsObject(m)).length, 1);
});

test('street optimization leaves animated, transparent, sculpted and small geometry untouched', async () => {
  const T = await import('three');
  const { optimizeStreetBlocks } = await import('../src/render/street-blocks.js');
  const group = new T.Group();
  const geometry = new T.BoxGeometry(1, 1, 1, 50, 50, 50).toNonIndexed();
  geometry.setAttribute('color', new T.BufferAttribute(new Float32Array(geometry.attributes.position.count * 3).fill(1), 3));
  const original = [];
  for (const kind of ['dynamic', 'transparent', 'sculpt', 'small', 'instanced', 'alpha', 'partial']) {
    const material = new T.MeshLambertMaterial({ vertexColors: true });
    material.name = '+vc';
    material.userData = { family: true, surface: 'stone' };
    const g = kind === 'small' ? new T.BoxGeometry() : geometry.clone();
    g.clearGroups();
    const mesh = kind === 'instanced' ? new T.InstancedMesh(g, material, 2) : new T.Mesh(g, material);
    if (kind === 'dynamic') mesh.userData.dynamic = true;
    if (kind === 'transparent') material.transparent = true;
    if (kind === 'alpha') material.alphaTest = 0.5;
    if (kind === 'sculpt') g.userData.sculptRanges = [{ start: 0, count: 6, geo: g }];
    if (kind === 'partial') g.setDrawRange(3, 60);
    group.add(mesh);
    original.push([mesh, g]);
  }
  await optimizeStreetBlocks(group);
  assert.equal(group.children.length, original.length);
  for (const [mesh, g] of original) {
    assert.equal(mesh.parent, group);
    assert.equal(mesh.geometry, g);
  }
});

test('cloud islands land on visible decks rather than exposed rock or empty corners', async () => {
  const T = await import('three');
  const { addRealmSites } = await import('../src/render/realm-sites.js');
  const { collisionSystem } = await import('../src/physics/collision.js');
  const G = { world };
  const col = G.collision = { ...collisionSystem, G };
  col.reset();
  const view = addRealmSites(G, new Scene());
  const cloud = view.architecture.find(g => g.name === 'architecture:cloud_court_isle');
  cloud.updateMatrixWorld(true);
  const platforms = col.platforms.filter(p => p.tag === cloud.name);
  assert.equal(platforms.length, 3);
  for (const p of platforms) {
    const ray = new T.Raycaster(new T.Vector3(p.x, p.top + 60, p.z), new T.Vector3(0, -1, 0));
    assert.ok(Math.abs(ray.intersectObject(cloud, true)[0].point.y - p.top) < 0.001);
    assert.ok(p.r > 14 && !p.box);
    for (let i = 0; i < 16; i++) {
      const angle = i * Math.PI / 8 + 0.04;
      const dx = Math.sin(angle) * p.r, dz = Math.cos(angle) * p.r;
      ray.ray.origin.set(p.x + dx * 0.99, p.top + 60, p.z + dz * 0.99);
      assert.ok(Math.abs(ray.intersectObject(cloud, true)[0].point.y - p.top) < 0.001);
      assert.equal(col.groundAt(ray.ray.origin.x, ray.ray.origin.z), p.top);
      assert.ok(col.groundAt(p.x + dx * 1.03, p.z + dz * 1.03) < p.top);
    }
  }
  const camera = { position: cloud.position.clone() };
  const bounds = new T.Box3().setFromObject(cloud);
  bounds.getCenter(camera.position);
  for (const [d, visible] of [[910, true], [940, false], [910, false], [890, true]]) {
    camera.position.x = bounds.max.x + d;
    view.update(camera, 0);
    assert.equal(cloud.visible, visible);
  }
});

test('boardwalk posts reach the rail and the walkway stays clear between both sides', async () => {
  const T = await import('three');
  const { addRealmSites } = await import('../src/render/realm-sites.js');
  const { collisionSystem } = await import('../src/physics/collision.js');
  const G = { world };
  const col = G.collision = { ...collisionSystem, G };
  col.reset();
  const view = addRealmSites(G, new Scene());
  const bridge = view.groups.find(g => g.name === 'site:reed_bank');
  bridge.updateMatrixWorld(true);
  const near = bridge.children.find(m => m.name.endsWith(':near'));
  const boards = col.platforms.filter(p => p.tag === bridge.name);
  const posts = col.colliders.filter(p => p.tag === bridge.name && !p.box);
  const rails = col.colliders.filter(p => p.tag === bridge.name && p.box);
  assert.equal(posts.length, 22);
  for (const p of posts) {
    const ray = new T.Raycaster(new T.Vector3(p.x, boards[0].top + 0.35, p.z - 0.3), new T.Vector3(0,0,1), 0, 0.6);
    assert.ok(ray.intersectObject(near).length, 'visible support between boards and handrail');
  }
  assert.equal(rails.length, 20);
  for (const r of rails) {
    const ray = new T.Raycaster(new T.Vector3(r.x, r.y1 + 0.3, r.z), new T.Vector3(0,-1,0), 0, 0.5);
    assert.ok(Math.abs(ray.intersectObject(near)[0].point.y - r.y1) < 0.001);
    assert.equal(col.resolve({ x:r.x, y:boards[0].top, z:r.z }), true);
  }
  for (const p of boards) assert.equal(col.resolve({ x:p.x, y:p.top, z:p.z }), false);
});

test('windmill keeps its blade reach, pivot and motion through the distance switch', async () => {
  const T = await import('three');
  const { addRealmSites } = await import('../src/render/realm-sites.js');
  const view = addRealmSites({world}, new Scene());
  const mill = view.groups.find(g => g.name === 'site:gold_plain');
  const near = mill.children.find(m => m.name.endsWith(':near') && m.position.z > 0);
  const far = mill.children.find(m => m.name.endsWith(':far-rotor'));
  const span = mesh => {
    mesh.geometry.computeBoundingBox();
    return mesh.geometry.boundingBox.getSize(new T.Vector3());
  };
  const a = span(near), b = span(far);
  assert.ok(a.x > 12 && Math.abs(a.x - b.x) < 0.1 && Math.abs(a.y - b.y) < 0.1);
  assert.deepEqual(near.position.toArray(), far.position.toArray());
  const camera = {position:mill.position.clone()};
  view.update(camera, 3.5);
  assert.ok(near.visible && !far.visible);
  camera.position.x += 310;
  view.update(camera, 4.25);
  assert.ok(!near.visible && far.visible);
  assert.equal(near.rotation.z, far.rotation.z);
});

test('regional houses share a single static draw while preserving source colours, bounds and triangles', async () => {
  const T=await import('three');
  const { GLTFLoader }=await import('three/addons/loaders/GLTFLoader.js');
  const { addRealmSites }=await import('../src/render/realm-sites.js');
  const { world3dSystem }=await import('../src/render/three-world.js');
  const manifest=JSON.parse(readFileSync(new URL('../assets/manifest.json',import.meta.url)));
  const entry=manifest.bld_house_fantasy;
  const bytes=readFileSync(new URL(`../assets/${entry.file}`,import.meta.url));
  const model=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
  const meshes=root=>{
    const out=[];
    root.traverse(o=>{if(o.isMesh)out.push(o);});
    return out;
  };
  const source=meshes(model.scene);
  const triangles=list=>list.reduce((n,m)=>n+(m.geometry.index?.count??m.geometry.attributes.position.count)/3,0);
  const sourceCount=triangles(source);
  const expectedColors=new Set(source.map(m=>m.material.color.getHex()));
  const expectedBounds=new T.Box3().setFromObject(model.scene).getSize(new T.Vector3());
  model.scene.name='house';
  const G={world};
  G.world3d={G,models:{house:{...model,scale:entry.scale,size:entry.size}},addClone:world3dSystem.addClone};
  const view=addRealmSites(G,new Scene());
  const houses=view.architecture.find(g=>g.name==='architecture:south_reef').children.filter(o=>o.name==='house');
  assert.equal(houses.length,2);
  const first=meshes(houses[0]),second=meshes(houses[1]);
  assert.equal(first.length,1,'a static house should need only one opaque draw');
  assert.equal(second.length,1);
  assert.equal(first[0].geometry,second[0].geometry,'clones reuse the same geometry');
  assert.equal(first[0].material,second[0].material);
  assert.equal(triangles(first),sourceCount);
  assert.equal(first[0].material.vertexColors,true);
  assert.equal(first[0].material.roughness,source[0].material.roughness);
  assert.equal(first[0].material.metalness,source[0].material.metalness);
  const attr=first[0].geometry.attributes.color,actualColors=new Set(),color=new T.Color();
  for(let i=0;i<attr.count;i++)actualColors.add(color.fromBufferAttribute(attr,i).getHex());
  assert.deepEqual(actualColors,expectedColors);
  const local=houses[0].clone();
  local.position.set(0,0,0);local.rotation.set(0,0,0);local.scale.setScalar(1);
  const actualBounds=new T.Box3().setFromObject(local).getSize(new T.Vector3());
  assert.ok(actualBounds.distanceTo(expectedBounds)<1e-5);
  assert.equal(meshes(model.scene).length,source.length,'other users keep the original scene');
  assert.ok(source.every(m=>!m.geometry.attributes.color));
});

test('repeated fence foundations share a draw but retain separate slope platforms and colliders', async () => {
  const T=await import('three');
  const { addRealmSites }=await import('../src/render/realm-sites.js');
  const manifest=JSON.parse(readFileSync(new URL('../assets/manifest.json',import.meta.url)));
  const platforms=[], walls=[];
  const G={world,world3d:{models:{fence:manifest.bld_fence_picket}},collision:{
    addPlatform(p){if(p.tag==='foundation:fence') platforms.push(p);},
    addCollider(c){if(c.tag==='foundation:fence') walls.push(c);},
  }};
  const view=addRealmSites(G,new Scene());
  const farm=view.architecture.find(o=>o.name==='architecture:gold_plain');
  const bases=farm.children.filter(o=>o.name==='foundation:fence');
  assert.ok(walls.length>1 && new Set(walls.map(c=>c.rot)).size>1);
  assert.equal(platforms.length,walls.length);
  assert.equal(bases.length,1,'the fence foundations should use one draw');
  assert.equal(bases[0].count,walls.length);
  const matrix=new T.Matrix4();
  for(let i=0;i<walls.length;i++) {
    const c=walls[i], p=platforms[i];
    assert.equal(p.top,c.y1);
    assert.equal(p.x,c.x);
    assert.equal(p.z,c.z);
    bases[0].getMatrixAt(i,matrix);
    for(const side of [-1,1]) {
      const corner=new T.Vector3(.5,side*.5,-.5).applyMatrix4(matrix).add(farm.position);
      assert.ok(Math.abs(corner.x-(c.x+c.hw*Math.cos(c.rot)-c.hd*Math.sin(c.rot)))<1e-4);
      assert.ok(Math.abs(corner.z-(c.z-c.hw*Math.sin(c.rot)-c.hd*Math.cos(c.rot)))<1e-4);
      assert.ok(Math.abs(corner.y-(side===1?c.y1:c.y0))<1e-4);
    }
  }
});

test('regional architecture uses metre-scale models, matching collisions and foundations on slopes', async () => {
  const T = await import('three');
  const { addRealmSites } = await import('../src/render/realm-sites.js');
  const { world3dSystem } = await import('../src/render/three-world.js');
  const { collisionSystem } = await import('../src/physics/collision.js');
  const manifest = JSON.parse(readFileSync(new URL('../assets/manifest.json', import.meta.url)));
  const specs = JSON.parse(readFileSync(new URL('../data/physics/model-colliders.json', import.meta.url)));
  const G = { world };
  const col = G.collision = { ...collisionSystem, G, manifest, specs };
  col.reset();
  const models = {};
  for (const [key,id] of Object.entries({watchTower:'bld_watch_tower_stone',windmill:'bld_windmill',marketStand:'bld_market_stand',house:'bld_house_fantasy'})) {
    const { scale, size } = manifest[id];
    const dims = size.map(n => n / scale);
    const scene = new T.Group();
    scene.name = key;
    scene.add(new T.Mesh(new T.BoxGeometry(...dims).translate(0,dims[1]/2,0),new T.MeshBasicMaterial()));
    models[key] = { scene, scale, size };
  }
  G.world3d = { G, models, addClone: world3dSystem.addClone };
  const scene = new Scene();
  const view = addRealmSites(G, scene);
  scene.updateMatrixWorld(true);
  const island = view.architecture.find(g => g.name === 'architecture:cloud_court_isle');
  const tower = island.getObjectByName('watchTower');
  const towerBounds = new T.Box3().setFromObject(tower);
  assert.ok(towerBounds.max.y - towerBounds.min.y > 5, 'tower is not a sub-metre miniature');
  const hill = view.architecture.find(g => g.name === 'architecture:longwind_hills');
  const mill = hill.getObjectByName('windmill');
  const at = mill.getWorldPosition(new T.Vector3());
  const bounds = new T.Box3().setFromObject(mill);
  assert.ok(Math.abs(bounds.max.y - bounds.min.y - 8.55) < 0.001);
  const wall = col.colliders.find(c => Math.abs(c.x-at.x)<.001 && Math.abs(c.z-at.z)<.001 && Math.abs(c.y0-at.y)<.001);
  assert.ok(wall, 'model collider registered at the building base');
  assert.ok(Math.abs(wall.hw * 2 - 7.46 * .95) < .001);
  assert.ok(Math.abs(wall.hd * 2 - 5.264 * .95) < .001);
  assert.ok(Math.abs(wall.y1 - bounds.max.y) < .001);
  const base = hill.children.find(o => o.name === 'foundation:windmill');
  assert.ok(base);
  const baseBounds = new T.Box3().setFromObject(base);
  assert.ok(Math.abs(baseBounds.max.y - at.y) < .001);
  const cs=Math.cos(wall.rot),sn=Math.sin(wall.rot);
  for (const i of [-1,0,1]) for (const j of [-1,0,1]) {
    const x=at.x+i*wall.hw*cs+j*wall.hd*sn, z=at.z-i*wall.hw*sn+j*wall.hd*cs;
    const ground=world.heightAt(x,z);
    assert.ok(ground <= at.y+.001 && ground >= baseBounds.min.y-.001);
  }
  const stall=G.world3d.addClone(scene,'marketStand',-17,3,21,models.marketStand.scale,Math.PI/2);
  const marketBox=new T.Box3().setFromObject(stall);
  const marketCollider=col.colliders.find(c=>c.x===-17 && c.z===21);
  assert.ok(Math.abs(marketCollider.hd*2-(marketBox.max.x-marketBox.min.x))<.001);
  assert.ok(Math.abs(marketCollider.hw*2-(marketBox.max.z-marketBox.min.z))<.001);
  assert.ok(Math.abs(marketCollider.y1-marketBox.max.y)<.001);
});

test('coastal piers meet dry land at the actual deck height and boats float clear of the seabed', async () => {
  const T = await import('three');
  const { world3dSystem } = await import('../src/render/three-world.js');
  const { addRealmSites } = await import('../src/render/realm-sites.js');
  const { collisionSystem } = await import('../src/physics/collision.js');
  const manifest = JSON.parse(readFileSync(new URL('../assets/manifest.json', import.meta.url)));
  const specs = JSON.parse(readFileSync(new URL('../data/physics/model-colliders.json', import.meta.url)));
  const G = { world };
  const col = G.collision = { ...collisionSystem, G, manifest, specs };
  col.reset();
  const models = {};
  for (const [key,id] of [['dock','bld_dock'],['boat','bld_boat_rowing']]) {
    const { scale, size } = manifest[id];
    const scene = new T.Group();
    scene.name = key;
    models[key] = { scene, scale, size };
  }
  const scene = new Scene();
  G.world3d = { ...world3dSystem, G, models, scene, refMode: false };
  G.world3d.buildWater(G);
  const view = addRealmSites(G, scene);
  scene.updateMatrixWorld(true);
  for (const id of ['tidal_inner_bay', 'coral_shallows']) {
    const root = view.architecture.find(g => g.name === `architecture:${id}`);
    const dock = root.getObjectByName('dock');
    const boat = root.getObjectByName('boat');
    const at = dock.getWorldPosition(new T.Vector3());
    const hull = boat.getWorldPosition(new T.Vector3());
    const factor = dock.scale.x / manifest.bld_dock.scale;
    const level = world.waterAt(at.x,at.z);
    const surface = at.y + 3.303 * factor;
    assert.ok(Math.abs(surface-level-.55)<.001,'normalised GLB deck clears local water');
    assert.ok(Math.abs(col.groundAt(at.x,at.z)-surface)<.001,'landing matches visual deck');
    const platform = col.platforms.find(p=>Math.hypot(p.x-at.x,p.z-at.z)<.001);
    assert.ok(platform && platform.rot===dock.rotation.y);
    const dx = Math.cos(platform.rot)*platform.hw, dz = -Math.sin(platform.rot)*platform.hw;
    const shore = world.heightAt(at.x+dx,at.z+dz);
    assert.ok(shore>=level+.35 && Math.abs(shore-surface)<.35,'landward edge is walkable');
    assert.ok(world.heightAt(at.x-dx,at.z-dz)<level,'outer pilings reach open water');
    const water = world.waterAt(hull.x,hull.z);
    assert.ok(world.heightAt(hull.x,hull.z)<hull.y && hull.y<water,'keel is immersed, not buried');
    const floor = hull.y + .245 * boat.scale.x / manifest.bld_boat_rowing.scale;
    assert.ok(floor > Math.max(water, G.world3d.water.position.y), `${id} floor clears rendered water`);
    assert.ok(Math.hypot(at.x-hull.x,at.z-hull.z)>2.3);
  }
});
