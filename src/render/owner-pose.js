// Position the existing owner placeholder within furniture use slots.
export function applyOwnerPose(owner, player, bathing = false, rig = null) {
  const pose = player.pose || 'stand', lie = pose === 'lie', bath = bathing && lie;
  owner.position.set(player.pos.x, player.pos.y, player.pos.z);
  owner.rotation.set(lie ? -Math.PI / 2 : 0, player.yaw, 0, 'YXZ');
  owner.scale.set(bath ? 0.5 : 1, bath ? 0.68 : 1, bath ? 0.5 : 1);
  if (rig?.animated) {
    owner.rotation.x = 0;
    if (pose === 'sit') owner.position.y -= 0.22;
    if (bath) owner.position.y += 0.1;
    return;
  }
  if (lie) {
    const offset = bath ? 0.75 : rig ? rig.height / 2 : 0.8;
    owner.position.x += Math.sin(player.yaw) * offset;
    owner.position.z += Math.cos(player.yaw) * offset;
    owner.position.y += bath ? 0.28 : (rig?.lieUp ?? 0.08);
  } else if (pose === 'sit') owner.position.y -= rig?.sitDrop ?? 0.42;
}
