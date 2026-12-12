// Camera-facing 2D catgirl built from the owner's 16-frame sprite sheet.
import * as THREE from 'three';

const SHEET = 'assets/models/characters/catgirl-sprite.png';
const COLS = 4;
const ROWS = 4;
const ROW = { front: 0, back: 1, left: 2, right: 3 };
const TAU = Math.PI * 2;

export async function createCatgirlSprite({ scene, maxAnisotropy = 4 }) {
  const texture = await new THREE.TextureLoader().loadAsync(SHEET);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = Math.min(8, maxAnisotropy);
  texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.repeat.set(1 / COLS, 1 / ROWS);
  texture.offset.set(0, (ROWS - 1 - ROW.front) / ROWS);

  const height = 1.32;
  const width = height * (256 / 280);
  const material = new THREE.MeshStandardMaterial({
    map: texture,
    alphaTest: 0.22,
    side: THREE.DoubleSide,
    roughness: 0.92,
    metalness: 0,
    emissive: 0xffffff,
    emissiveMap: texture,
    emissiveIntensity: 0.14,
  });
  const geometry = new THREE.PlaneGeometry(width, height);
  geometry.translate(0, height / 2, 0);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.visible = false;
  scene.add(mesh);

  const state = { row: ROW.front, frame: 0, phase: 0, blink: 2.5 + Math.random() * 3 };

  function applyFrame(row, frame) {
    if (state.row === row && state.frame === frame) return;
    state.row = row;
    state.frame = frame;
    texture.offset.set(frame / COLS, (ROWS - 1 - row) / ROWS);
  }

  return {
    mesh,
    update({ x, y, z, face, speed, dt, camera, pose = 'stand' }) {
      const moving = speed > 0.25;
      const bearing = Math.atan2(camera.position.x - x, camera.position.z - z);
      let rel = bearing - face;
      rel = ((rel + Math.PI) % TAU + TAU) % TAU - Math.PI;

      let row;
      if (Math.abs(rel) < Math.PI / 4) row = ROW.front;
      else if (Math.abs(rel) > Math.PI * 3 / 4) row = ROW.back;
      else row = rel > 0 ? ROW.left : ROW.right;

      let frame = 0;
      let bob = 0;
      if (moving && row >= ROW.left) {
        state.phase += dt * Math.min(11, 5.5 + speed * 1.7);
        frame = Math.floor(state.phase) % COLS;
        bob = Math.abs(Math.sin(state.phase * 0.9)) * 0.015;
      } else if (moving) {
        state.phase += dt * 7;
        bob = Math.abs(Math.sin(state.phase)) * 0.025;
      } else {
        state.phase = 0;
        state.blink -= dt;
        const blinking = state.blink < 0.13;
        if (blinking) frame = 2;
        if (state.blink < 0) state.blink = 3.2 + Math.random() * 3.4;
      }

      applyFrame(row, frame);
      const facing = Math.atan2(camera.position.x - x, camera.position.z - z);
      mesh.position.set(x, y + 0.01 + bob, z);
      mesh.rotation.set(0, facing, 0);
      mesh.scale.setScalar(1);
      // The sheet only has standing frames: lying tips the card on its side, sitting sinks it into the seat.
      if (pose === 'bath') {
        mesh.scale.setScalar(0.8);
        mesh.position.y -= 0.12;
      } else if (pose === 'lie' || pose === 'curl') {
        const s = pose === 'curl' ? 0.6 : 1;
        mesh.scale.setScalar(s);
        mesh.rotation.z = Math.PI / 2;
        mesh.position.x += Math.cos(facing) * (height * s) / 2;
        mesh.position.z -= Math.sin(facing) * (height * s) / 2;
        mesh.position.y += 0.12 * s;
      } else if (pose === 'sit') {
        mesh.position.y -= 0.38;
      }
      mesh.visible = true;
    },
    hide() {
      mesh.visible = false;
    },
  };
}
