// 光束借用输出，单次施法默认持有独立快照。
import { Vector3 } from 'three';

export function createAim() {
  return { origin: new Vector3(), point: new Vector3(), dir: new Vector3(), cameraDir: new Vector3() };
}

export function sampleAim(world, G, out = createAim()) {
  const { origin, point, dir, cameraDir } = out;
  world.camera.getWorldDirection(cameraDir);
  const start = origin.copy(world.camera.position).addScaledVector(cameraDir, 1.2);
  point.copy(start).addScaledVector(cameraDir, 45);
  for (let d = 1.2; d <= 60; d++) {
    dir.copy(start).addScaledVector(cameraDir, d);
    const h = world.surfaceAt(G, dir.x, dir.z);
    if (Number.isFinite(h) && dir.y <= h + 0.2) {
      point.set(dir.x, h, dir.z);
      break;
    }
  }
  const pos = G.player?.pos || start;
  const yaw = G.player?.yaw || 0;
  origin.set(pos.x + Math.sin(yaw) * 0.5, pos.y + (G.player?.flying ? 1.45 : 1.28), pos.z + Math.cos(yaw) * 0.5);
  dir.subVectors(point, origin);
  if (dir.lengthSq() < 0.01) dir.copy(cameraDir);
  dir.normalize();
  return out;
}
