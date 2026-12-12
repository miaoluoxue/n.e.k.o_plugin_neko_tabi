// marketView methods for the shared world renderer.
import * as THREE from 'three';

export const marketView = {
  placeMarket(G) {
    const shops = (G.city?.shops || []).filter((s) => Number.isFinite(s.x) && Number.isFinite(s.z));
    if (!shops.length) return;
    this.keepers = [];
    this.market = new THREE.Group();
    this.scene.add(this.market);
    for (const shop of shops) this.createMarketStall(shop);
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
