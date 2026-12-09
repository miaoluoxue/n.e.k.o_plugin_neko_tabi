// Temporary 2D placeholder until Three.js is wired in.
import { presentationTime } from '../photo/photo.js';
import { getActor } from '../core/actors.js';
const LOC = {
  home_kitchen: { x: 6, z: -2 },
  home_living: { x: 0, z: 2 },
  home_bed: { x: -5, z: -1 },
  home_bath: { x: 6, z: 4 },
  yard: { x: 0, z: 12 },
  meadow: { x: 70, z: -45 },
  lake: { x: -75, z: 55 },
  shop: { x: 140, z: 15 },
};

const canvas = document.getElementById('view');
let ctx = null;

function context() {
  if (!ctx) ctx = canvas?.getContext('2d');
  return ctx;
}

function colorFor(band) {
  if (band === 'night') return ['#1a2340', '#35476b', '#20304a'];
  if (band === 'evening') return ['#e9a48e', '#f3cfae', '#7c8f6c'];
  if (band === 'morning') return ['#b9dcf0', '#f4e8cf', '#8fae76'];
  return ['#a9d6ee', '#e8f2f4', '#8eb36f'];
}

export function draw(G) {
  const ctx = context();
  if (!ctx) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = window.innerWidth;
  const h = window.innerHeight;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const band = presentationTime(G)?.band || 'afternoon';
  const [top, bottom, ground] = colorFor(band);

  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, top);
  sky.addColorStop(0.62, bottom);
  sky.addColorStop(1, ground);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  const center = G.mode === 'avatar' && G.player
    ? G.player.pos
    : (G.companion ? getActor(G, 'catgirl') : { x: 0, z: 0 });
  const scale = 2.1;
  const cx = w / 2;
  const cy = h / 2;
  const sx = (x) => cx + (x - center.x) * scale;
  const sy = (z) => cy + (z - center.z) * scale;

  ctx.fillStyle = 'rgba(255,255,255,.10)';
  ctx.fillRect(0, cy + 120, w, h);

  const home = G.homestead;
  if (home && !home.packed) {
    const x = sx(home.site.x);
    const y = sy(home.site.z);
    ctx.fillStyle = '#f4ead6';
    ctx.fillRect(x - 34, y - 26, 68, 52);
    ctx.fillStyle = '#b06f5a';
    ctx.beginPath();
    ctx.moveTo(x - 42, y - 26);
    ctx.lineTo(x, y - 58);
    ctx.lineTo(x + 42, y - 26);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#7a5a43';
    ctx.fillRect(x - 7, y + 2, 14, 24);
  } else {
    const x = sx(0);
    const y = sy(0);
    ctx.strokeStyle = 'rgba(80,70,60,.35)';
    ctx.setLineDash([6, 6]);
    ctx.strokeRect(x - 30, y - 22, 60, 44);
    ctx.setLineDash([]);
  }

  for (const node of G.teleport?.nodes || []) {
    const x = sx(node.x);
    const y = sy(node.z);
    ctx.beginPath();
    ctx.arc(x, y, 9, 0, Math.PI * 2);
    ctx.fillStyle = node.unlocked ? 'rgba(120,210,180,.95)' : 'rgba(40,50,60,.25)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.7)';
    ctx.stroke();
  }

  const cp = G.companion ? getActor(G, 'catgirl') : { x: 0, z: 2 };
  const catX = sx(cp.x);
  const catY = sy(cp.z);
  const q = G.mode === 'avatar' && G.companion?.form === 'qpet';
  const r = q ? 8 : 15;
  ctx.fillStyle = q ? '#f3b7c8' : '#f5d6df';
  ctx.beginPath();
  ctx.arc(catX, catY - r, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f5d6df';
  ctx.beginPath();
  ctx.moveTo(catX - r * 0.7, catY - r * 1.5);
  ctx.lineTo(catX - r * 0.2, catY - r * 2.1);
  ctx.lineTo(catX + r * 0.1, catY - r * 1.5);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(catX + r * 0.2, catY - r * 1.5);
  ctx.lineTo(catX + r * 0.7, catY - r * 2.1);
  ctx.lineTo(catX + r * 1.1, catY - r * 1.5);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#463b44';
  ctx.beginPath();
  ctx.arc(catX - r * 0.35, catY - r * 1.05, 1.8, 0, Math.PI * 2);
  ctx.arc(catX + r * 0.35, catY - r * 1.05, 1.8, 0, Math.PI * 2);
  ctx.fill();

  if (G.mode === 'avatar' && G.player) {
    const ox = sx(G.player.pos.x);
    const oy = sy(G.player.pos.z);
    ctx.fillStyle = '#3b4a6b';
    ctx.beginPath();
    ctx.arc(ox, oy - 22, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(ox - 7, oy - 16, 14, 22);
  }

  if (presentationTime(G)?.weather === 'rain') {
    ctx.strokeStyle = 'rgba(210,230,255,.45)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 70; i++) {
      const x = ((i * 97 + presentationTime(G).now * 40) % (w + 40)) - 20;
      const y = ((i * 53 + presentationTime(G).now * 120) % (h + 40)) - 20;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - 3, y + 12);
      ctx.stroke();
    }
  }

  if (band === 'night') {
    ctx.fillStyle = 'rgba(20,26,48,.22)';
    ctx.fillRect(0, 0, w, h);
  }
}
