// Batched café props; rendering only reads the live shift.
import * as THREE from 'three';

export function createService(part, batch, cafe, counterY, tableY) {
  const cream = 0xfff4e5, berry = 0xbd3659, crust = 0xc77536, plum = 0x39283e;
  const box = (w, h, d, color, x, y, z) => part(new THREE.BoxGeometry(w, h, d), color, x, y, z);
  const ball = (r, color, x, y, z) => part(new THREE.SphereGeometry(r, 12, 8), color, x, y, z);
  const disc = (r, base, h, color, y) => part(new THREE.CylinderGeometry(r, base, h, 16), color, 0, y, 0);
  const finish = name => {
    const mesh = batch();
    mesh.name = `cafe:${name}`;
    mesh.visible = false;
    return mesh;
  };
  const plate = () => {
    disc(0.32, 0.28, 0.04, 0xe6ad57, 0);
    disc(0.29, 0.26, 0.015, cream, 0.025);
  };
  plate();
  disc(0.12, 0.17, 0.18, 0xffe0a5, 0.12);
  disc(0.125, 0.125, 0.02, berry, 0.21);
  ball(0.065, 0xfa5362, 0, 0.26, 0);
  const pudding = finish('berry_pudding');
  plate();
  for (const y of [0.07, 0.145]) {
    box(0.36, 0.075, 0.31, crust, 0, y, 0);
    box(0.32, 0.078, 0.27, 0xffd899, 0, y, 0);
  }
  box(0.12, 0.035, 0.1, 0xfff4a4, -0.025, 0.2, 0);
  const toast = finish('milk_toast');
  plate();
  disc(0.235, 0.18, 0.1, crust, 0.085);
  disc(0.205, 0.19, 0.035, berry, 0.14);
  for (let i = 0; i < 8; i++) {
    const angle = i * Math.PI / 4;
    ball(0.055, i % 2 ? 0xe63b54 : 0x59416e, 0.14 * Math.cos(angle), 0.18, 0.14 * Math.sin(angle));
  }
  ball(0.08, cream, 0, 0.18, 0);
  const tart = finish('berry_tart');
  disc(0.24, 0.12, 0.18, 0x5da5a1, 0.09);
  disc(0.21, 0.2, 0.01, cream, 0.18);
  const bowl = finish('bowl');
  bowl.position.set(cafe.x, counterY + 0.96, cafe.z + 0.2);
  part(new THREE.CylinderGeometry(0.022, 0.017, 0.42, 8).rotateZ(-0.45), crust, 0.09, 0.18, 0);
  const spoon = finish('spoon');
  box(0.56, 0.09, 0.48, plum, 0, 0.43, 0);
  box(0.54, 0.56, 0.07, plum, 0, 0.72, -0.22);
  for (const side of [-1, 1]) {
    box(0.065, 0.56, 0.37, plum, side * 0.21, 0.12, 0);
    box(0.15, 0.15, 0.39, 0x465068, side * 0.12, 0.54, 0.22);
    box(0.14, 0.45, 0.14, 0x465068, side * 0.12, 0.3, 0.34);
    box(0.12, 0.12, 0.38, 0x50877b, side * 0.24, 0.93, 0.17);
    ball(0.07, 0xffd7b1, side * 0.24, 0.92, 0.39);
  }
  disc(0.18, 0.25, 0.48, 0x50877b, 0.81);
  ball(0.24, 0xffd7b1, 0, 1.23, 0);
  for (const side of [-1, 1]) ball(0.024, plum, side * 0.085, 1.22, 0.222);
  disc(0.32, 0.31, 0.04, 0xe6ad57, 1.38);
  disc(0.15, 0.23, 0.14, 0xffd17a, 1.46);
  disc(0.226, 0.23, 0.035, berry, 1.415);
  const guest = finish('guest');
  guest.position.set(cafe.table.x, tableY, cafe.z - 1);
  return { dishes: { berry_pudding: pudding, milk_toast: toast, berry_tart: tart }, tray: null, bowl, spoon, guest, tableY };
}

export function updateService(view, G, cat, elapsed) {
  const shift = G.catgirl?.cafeShift;
  const phase = shift?.phase;
  const cooking = phase === 'cook';
  const serving = phase === 'serve';
  const displaying = serving || phase === 'carry';
  const tray = displaying ? view.dishes[shift.dish] : null;
  if (view.tray && view.tray !== tray) view.tray.visible = false;
  view.tray = tray;
  view.bowl.visible = view.spoon.visible = cooking;
  view.guest.visible = displaying && !shift.order;
  if (cooking) {
    const p = view.bowl.position;
    view.spoon.position.set(p.x + 0.1 * Math.cos(elapsed * 5), p.y + 0.15, p.z + 0.1 * Math.sin(elapsed * 5));
    view.spoon.rotation.y = -elapsed * 5;
  }
  if (!tray) return;
  tray.visible = true;
  const cafe = G.city.cafe;
  if (serving) tray.position.set(cafe.table.x, view.tableY + 0.9, cafe.z);
  else tray.position.set(cat.x + 0.36, cat.y + 0.84, cat.z + 0.15);
  if (view.guest.visible) view.guest.rotation.x = serving ? 0.05 + 0.03 * Math.sin(elapsed * 3) : 0;
}
