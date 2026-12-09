// Small camera-facing bubble over the catgirl's head, drawn once into a 6-icon atlas (no emoji fonts needed).
import * as THREE from 'three';
import { EMOTES } from '../catgirl/emote.js';

const CELL = 128;

function drawIcon(g, id, x0) {
  const cx = x0 + CELL / 2;
  const cy = CELL / 2;
  // bubble
  g.fillStyle = 'rgba(255, 252, 246, 0.95)';
  g.strokeStyle = 'rgba(80, 70, 90, 0.55)';
  g.lineWidth = 4;
  g.beginPath();
  g.arc(cx, cy - 6, 44, 0, Math.PI * 2);
  g.fill();
  g.stroke();
  g.beginPath();
  g.moveTo(cx - 10, cy + 34);
  g.lineTo(cx, cy + 54);
  g.lineTo(cx + 8, cy + 34);
  g.fill();
  g.lineWidth = 6;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  if (id === 'zzz') {
    g.fillStyle = '#5b7bd5';
    g.font = 'bold 40px sans-serif';
    g.textAlign = 'center';
    g.fillText('Z', cx - 14, cy + 8);
    g.font = 'bold 30px sans-serif';
    g.fillText('z', cx + 6, cy - 6);
    g.font = 'bold 22px sans-serif';
    g.fillText('z', cx + 20, cy - 18);
  } else if (id === 'heart') {
    g.fillStyle = '#ef6f95';
    g.beginPath();
    g.moveTo(cx, cy + 20);
    g.bezierCurveTo(cx - 34, cy - 4, cx - 22, cy - 34, cx, cy - 18);
    g.bezierCurveTo(cx + 22, cy - 34, cx + 34, cy - 4, cx, cy + 20);
    g.fill();
  } else if (id === 'steam') {
    g.strokeStyle = '#9aa3b2';
    for (const dx of [-14, 0, 14]) {
      g.beginPath();
      g.moveTo(cx + dx, cy + 20);
      g.bezierCurveTo(cx + dx - 10, cy + 6, cx + dx + 10, cy - 6, cx + dx, cy - 22);
      g.stroke();
    }
  } else if (id === 'exclaim') {
    g.fillStyle = '#f2994a';
    g.fillRect(cx - 6, cy - 32, 12, 36);
    g.beginPath();
    g.arc(cx, cy + 16, 7, 0, Math.PI * 2);
    g.fill();
  } else if (id === 'note') {
    g.strokeStyle = '#7a5bd5';
    g.fillStyle = '#7a5bd5';
    g.beginPath();
    g.moveTo(cx + 8, cy + 14);
    g.lineTo(cx + 8, cy - 26);
    g.lineTo(cx + 22, cy - 20);
    g.stroke();
    g.beginPath();
    g.ellipse(cx, cy + 16, 10, 8, -0.4, 0, Math.PI * 2);
    g.fill();
  } else if (id === 'idea') {
    g.fillStyle = '#6b6f7a';
    for (const dx of [-16, 0, 16]) {
      g.beginPath();
      g.arc(cx + dx, cy - 6, 5.5, 0, Math.PI * 2);
      g.fill();
    }
  }
}

function atlasTexture() {
  const c = document.createElement('canvas');
  c.width = CELL * EMOTES.length;
  c.height = CELL;
  const g = c.getContext('2d');
  EMOTES.forEach((id, i) => drawIcon(g, id, i * CELL));
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.repeat.set(1 / EMOTES.length, 1);
  return tex;
}

export function createEmoteBubble(scene) {
  const tex = typeof document !== 'undefined' ? atlasTexture() : null;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: true, fog: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(0.65, 0.65, 1);
  sprite.renderOrder = 7;
  sprite.visible = false;
  sprite.userData.noCull = true;
  scene.add(sprite);
  let current = null;
  let t = 0;
  let fade = 0;

  return {
    sprite,
    get current() { return current; },
    // id: one of EMOTES or null; (x, y, z) is the top of her head.
    update(id, x, y, z, dt) {
      t += dt;
      if (id !== current) {
        if (id && tex) tex.offset.set(EMOTES.indexOf(id) / EMOTES.length, 0);
        if (id) fade = 0;
        current = id;
      }
      fade = Math.min(1, fade + dt * 4);
      if (!id) { sprite.visible = false; return; }
      // zzz drifts up slowly, the others bob gently.
      const lift = id === 'zzz' ? (t * 0.25) % 0.25 : Math.sin(t * 3) * 0.04;
      sprite.position.set(x, y + 0.45 + lift, z);
      mat.opacity = fade;
      const s = 0.65 * (0.85 + 0.15 * fade);
      sprite.scale.set(s, s, 1);
      sprite.visible = true;
    },
    hide() { sprite.visible = false; },
  };
}
