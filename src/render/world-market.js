// marketView methods for the shared world renderer.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const marketView = {
  placeMarket(G) {
    const shops = (G.city?.shops || []).filter((s) => Number.isFinite(s.x) && Number.isFinite(s.z));
    if (!shops.length) return;
    this.keepers = [];
    this.market = new THREE.Group();
    this.scene.add(this.market);
    for (const shop of shops) this.createMarketStall(shop);
    if (G.city.cafe) this.placeCafe(G);
  },

  placeCafe(G) {
    const { x, z, table } = G.city.cafe;
    const y = G.world.heightAt(x, z);
    const deskY = G.world.heightAt(table.x, z);
    const plum = 0x39283e, cream = 0xfff4e5, red = 0xbd4665, gold = 0xe6ad57;
    const parts = [];
    const part = (geo, color, dx, dy, dz) => {
      const tint = new THREE.Color(color);
      const rgb = new Float32Array(geo.attributes.position.count * 3);
      for (let i = 0; i < rgb.length; i += 3) tint.toArray(rgb, i);
      geo.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
      parts.push(geo.translate(dx, dy, dz));
    };
    const batch = () => {
      const mesh = new THREE.Mesh(mergeGeometries(parts), new THREE.MeshLambertMaterial({ vertexColors: true }));
      for (const geo of parts) geo.dispose();
      parts.length = 0;
      mesh.receiveShadow = true;
      this.market.add(mesh);
      return mesh;
    };
    part(new THREE.BoxGeometry(3, 1.2, 0.85), red, 0, 0.26, 0);
    part(new THREE.BoxGeometry(3.2, 0.1, 1), cream, 0, 0.91, 0);
    for (const side of [-1, 1]) {
      part(new THREE.BoxGeometry(0.1, 2.6, 0.1), plum, side * 1.42, 1.2, -0.33);
      part(new THREE.SphereGeometry(0.14, 10, 6), gold, side * 1.42, 2.04, 0.43);
    }
    for (let i = -4; i <= 4; i++) {
      const color = i % 2 ? cream : red;
      part(new THREE.BoxGeometry(0.4, 0.12, 1.85).rotateX(0.19), color, i * 0.4, 2.54, 0);
      part(new THREE.CylinderGeometry(0.2, 0.2, 0.08, 12).rotateX(Math.PI / 2), color, i * 0.4, 2.36, 0.89);
    }
    part(new THREE.CylinderGeometry(0.09, 0.2, 1, 12), plum, table.x - x, deskY - y + 0.27, 0);
    part(new THREE.CylinderGeometry(0.65, 0.65, 0.1, 20), cream, table.x - x, deskY - y + 0.82, 0);
    this.cafeStand = batch();
    this.cafeStand.position.set(x, y, z);
    this.cafeStand.name = 'cafe:berry-bell';
    G.collision?.addCollider?.({ box: true, x, z, hw: 1.5, hd: 0.45, rot: 0, y0: y, y1: y + 2.5, tag: 'cafe:counter' });
    G.collision?.addCollider?.({ box: true, x: table.x, z, hw: 0.6, hd: 0.6, rot: 0, y0: deskY, y1: deskY + 0.88, tag: 'cafe:table' });
    part(new THREE.CylinderGeometry(0.31, 0.28, 0.04, 16), gold, 0, 0, 0);
    part(new THREE.CylinderGeometry(0.12, 0.17, 0.18, 12), cream, 0, 0.11, 0);
    part(new THREE.SphereGeometry(0.075, 10, 6), red, 0, 0.22, 0);
    this.cafeTray = batch();
    this.cafeTray.visible = false;
    this.cafeTray.userData.tableY = deskY + 0.9;
  },

  updateCafe(G, cat) {
    if (!this.cafeTray) return;
    const phase = G.catgirl?.cafeShift?.phase;
    const tray = this.cafeTray;
    const cafe = G.city.cafe;
    tray.visible = phase === 'carry' || phase === 'serve';
    if (phase === 'serve') tray.position.set(cafe.table.x, tray.userData.tableY, cafe.z);
    else if (phase === 'carry') tray.position.set(cat.x + 0.36, cat.y + 0.84, cat.z + 0.15);
  },

  createMarketStall(shop) {
    const y = this.G.world.heightAt(shop.x, shop.z);
    const group = new THREE.Group();
    group.position.set(shop.x, y, shop.z);
    if (shop.keeper) {
      const figure = new THREE.Group();
      const robe = shop.keeper === 'sumi' ? 0x477795 : 0x886142;
      const part = (geometry, color, x, y, z) => {
        const mesh = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ color }));
        mesh.position.set(x, y, z);
        figure.add(mesh);
      };
      part(new THREE.CylinderGeometry(0.18, 0.34, 1, 10), robe, 0, 0.51, 0);
      part(new THREE.SphereGeometry(0.26, 12, 8), 0xffd7b1, 0, 1.2, 0);
      part(new THREE.SphereGeometry(0.28, 12, 6, 0, Math.PI * 2, 0, 1.42), 0x48322f, 0, 1.23, 0);
      for (const x of [-0.09, 0.09]) part(new THREE.SphereGeometry(0.026, 6, 5), 0x332830, x, 1.2, 0.245);
      part(new THREE.CylinderGeometry(0.24, 0.32, 0.12, 12), robe, 0, 1.46, 0);
      figure.position.z = -0.83;
      figure.name = `keeper:${shop.keeper}`;
      figure.visible = this.G.city.isOpen(shop, this.G);
      this.keepers.push({ shop, figure });
      group.add(figure);
    }
    if (this.models.marketStand) {
      this.addClone(group, 'marketStand', 0, 0, 0, this.models.marketStand.scale || 1, 0);
      this.market.add(group);
      return;
    }
    const wood = new THREE.MeshLambertMaterial({ color: 0x9b6b45 });
    const dark = new THREE.MeshLambertMaterial({ color: 0x6f4b31 });
    const cloth = new THREE.MeshLambertMaterial({ color: shop.id === 'general' ? 0x8fc6ec : 0xf0a8c4 });
    const clothAlt = new THREE.MeshLambertMaterial({ color: 0xfff3e2 });

    const counter = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.9, 1.0), wood);
    counter.position.y = 0.45;
    group.add(counter);
    const top = new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.12, 1.2), dark);
    top.position.y = 0.96;
    group.add(top);

    for (const [x, z] of [[-1.25, -0.45], [1.25, -0.45], [-1.25, 0.45], [1.25, 0.45]]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.2, 0.12), dark);
      post.position.set(x, 1.1, z);
      group.add(post);
    }
    for (let i = 0; i < 4; i++) {
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.08, 1.4), i % 2 ? clothAlt : cloth);
      stripe.position.set(-1.08 + i * 0.72, 2.24, 0);
      group.add(stripe);
    }
    for (const [x, z] of [[-0.9, 0.1], [0.9, 0.1], [0.9, -0.2]]) {
      const crate = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.34, 0.42), wood);
      crate.position.set(x, 1.18, z);
      group.add(crate);
    }
    const sign = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.5, 0.06), cloth);
    sign.position.set(0, 2.72, 0.1);
    group.add(sign);
    group.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    this.G?.collision?.addCollider?.({ box: true, x: shop.x, z: shop.z, hw: 1.5, hd: 0.7, rot: 0, y0: y, y1: y + 2.4, tag: 'shop:stall' });
    this.market.add(group);
  },
};
