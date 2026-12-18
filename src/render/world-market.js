// marketView methods for the shared world renderer.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

import { createService, updateService } from './cafe-service.js';

function marketBatch(parent) {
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
    parent.add(mesh);
    return mesh;
  };
  return { part, batch };
}

function counterGoods(part, shop) {
  const box = (w, h, d, c, x, y, z) => part(new THREE.BoxGeometry(w, h, d), c, x, y, z);
  const wood = 0x906044, edge = 0xc5945e;
  for (const x of [-0.76, 0, 0.76]) {
    box(0.65, 0.045, 0.59, wood, x, 0.0225, 0);
    for (const side of [-1, 1]) {
      box(0.65, 0.085, 0.035, edge, x, 0.078, side * 0.277);
      box(0.035, 0.085, 0.52, edge, x + side * 0.307, 0.078, 0);
    }
  }
  for (let i = 0; i < 3; i++) {
    const x = -0.76 + (i - 1) * 0.19;
    part(new THREE.SphereGeometry(1, 9, 6).scale(0.092, 0.092, 0.235), 0xd88c42, x, 0.137, 0);
    for (const z of [-0.085, 0.04]) part(new THREE.BoxGeometry(0.115, 0.014, 0.025).rotateY(0.32), 0xffdb8e, x, 0.221, z);
  }
  for (let i = 0; i < 12; i++) {
    const x = (i % 4 - 1.5) * 0.14, z = (Math.floor(i / 4) - 1) * 0.16;
    part(new THREE.SphereGeometry(0.074, 7, 5), i % 3 ? 0xbd364e : 0xe25960, x, 0.119, z);
    part(new THREE.ConeGeometry(0.044, 0.048, 5), 0x587c44, x, 0.196, z);
  }
  if (shop.id === 'general') {
    for (const dx of [-0.16, 0, 0.16]) for (const z of [-0.115, 0.115]) {
      const x = 0.76 + dx;
      part(new THREE.CylinderGeometry(0.075, 0.076, 0.21, 9), 0xfff3ce, x, 0.15, z);
      part(new THREE.CylinderGeometry(0.042, 0.075, 0.06, 9), 0xfff3ce, x, 0.285, z);
      part(new THREE.CylinderGeometry(0.046, 0.046, 0.045, 9), 0x537e9b, x, 0.3375, z);
      box(0.08, 0.063, 0.012, 0x8db8be, x, 0.17, z + 0.073);
    }
  } else {
    for (const dx of [-0.16, 0.16]) {
      const x = 0.76 + dx;
      part(new THREE.CylinderGeometry(0.135, 0.095, 0.19, 9), 0xb56d4c, x, 0.14, 0);
      part(new THREE.CylinderGeometry(0.125, 0.125, 0.018, 9), 0x573f31, x, 0.234, 0);
      for (let i = -1; i <= 1; i++) {
        const sx = x + i * 0.073, h = i === 0 ? 0.24 : 0.17;
        part(new THREE.CylinderGeometry(0.009, 0.012, h, 5), 0x528251, sx, 0.24 + h / 2, 0);
        for (let k = 0; k < 5; k++) {
          const a = k * Math.PI * 0.4;
          part(new THREE.SphereGeometry(0.037, 6, 4), dx > 0 ? 0xe58dac : 0xffedc5, sx + Math.cos(a) * 0.04, 0.24 + h + Math.sin(a) * 0.04, 0);
        }
        part(new THREE.SphereGeometry(0.029, 6, 4), 0xe6b03c, sx, 0.24 + h, 0.025);
      }
    }
  }
}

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
    const { part, batch } = marketBatch(this.market);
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
    this.cafeService = createService(part, batch, G.city.cafe, y, deskY);
  },

  updateCafe(G, cat) {
    if (this.cafeService) updateService(this.cafeService, G, cat, this.elapsed);
  },

  updateMarket(G) {
    if (!this.keepers) return;
    const hour = G.time.secondsOfDay / 3600;
    for (const { shop, figure, display } of this.keepers) {
      const phase = G.city.keeperPhase(shop, G);
      figure.visible = phase !== 'rest';
      const offset = phase === 'setup' ? 2 * (hour - shop.hours[0]) : phase === 'closing' ? 2 * (hour - shop.hours[1]) : 0;
      figure.position.set(offset * 2.5, 0, -0.96 - Math.abs(offset) * 0.7);
      figure.rotation.y = offset ? 1.1 : 0;
      const range = display.visible ? 60 : 48;
      display.visible = figure.visible && this.camera.position.distanceToSquared(figure.parent.position) < range * range;
    }
  },

  createMarketStall(shop) {
    const y = this.G.world.heightAt(shop.x, shop.z);
    const group = new THREE.Group();
    group.name = `market:${shop.id}`;
    group.position.set(shop.x, y, shop.z);
    this.market.add(group);
    const { part, batch } = marketBatch(group);
    const model = this.models.marketStand;
    if (model) {
      this.addClone(group, 'marketStand', 0, 0, 0, model.scale || 1, Math.PI / 2);
    } else {
      const wood = 0x9b6b45, dark = 0x6f4b31, cloth = shop.id === 'general' ? 0x8fc6ec : 0xf0a8c4;
      part(new THREE.BoxGeometry(2.6, 0.9, 1), wood, 0, 0.45, 0);
      part(new THREE.BoxGeometry(2.9, 0.12, 1.2), dark, 0, 0.96, 0);
      for (const x of [-1.25, 1.25]) for (const z of [-0.45, 0.45]) {
        const h = 2.35 - Math.tan(0.18) * z;
        part(new THREE.BoxGeometry(0.12, h, 0.12), dark, x, h / 2, z);
      }
      for (let i = 0; i < 6; i++) {
        const color = i % 2 ? 0xfff3e2 : cloth;
        const x = (i - 2.5) * 0.52;
        part(new THREE.BoxGeometry(0.52, 0.09, 1.68).rotateX(0.18), color, x, 2.35, 0);
        part(new THREE.BoxGeometry(0.52, 0.16, 0.04), color, x, 2.13, 0.82);
      }
      const stand = batch();
      stand.castShadow = true;
      this.G.collision?.addCollider?.({ box: true, x: shop.x, z: shop.z, hw: 1.5, hd: 0.7, rot: 0, y0: y, y1: y + 2.4, tag: 'shop:stall' });
    }
    if (!shop.keeper) return;
    const robe = shop.keeper === 'sumi' ? 0x477795 : 0x886142;
    part(new THREE.CylinderGeometry(0.18, 0.34, 1, 10), robe, 0, 0.51, 0);
    part(new THREE.SphereGeometry(0.26, 12, 8), 0xffd7b1, 0, 1.2, 0);
    part(new THREE.SphereGeometry(0.28, 12, 6, 0, Math.PI * 2, 0, 1.42), 0x48322f, 0, 1.23, 0);
    for (const x of [-0.09, 0.09]) part(new THREE.SphereGeometry(0.026, 6, 5), 0x332830, x, 1.2, 0.245);
    part(new THREE.CylinderGeometry(0.24, 0.32, 0.12, 12), robe, 0, 1.46, 0);
    const figure = batch();
    figure.position.z = -0.96;
    figure.name = `keeper:${shop.keeper}`;
    figure.visible = this.G.city.isOpen(shop, this.G);
    counterGoods(part, shop);
    const display = batch();
    display.name = `goods:${shop.id}`;
    display.position.y = model ? 0.26 * (model.scale || 1) : 1.02;
    display.visible = false;
    this.keepers.push({ shop, figure, display });
  },
};
