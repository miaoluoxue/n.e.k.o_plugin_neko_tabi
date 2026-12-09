// Nearby minimap canvas rendering.
import { MAP_SPAN, mapCenter, project, inWindow, nearbyRegions, nearbyMarks, arrowPoints } from './minimap.js';
import { getActor } from '../core/actors.js';

const REGION_FILL = {
  water: 'rgba(120, 180, 214, .55)',
  forest: 'rgba(126, 178, 126, .45)',
  meadow: 'rgba(214, 196, 138, .55)',
  town: 'rgba(206, 176, 146, .55)',
  home: 'rgba(232, 202, 170, .6)',
  rock: 'rgba(168, 168, 176, .45)',
  grass: 'rgba(150, 194, 138, .4)',
};

export const minimapMethods = {
  renderMap() {
    const G = this.G;
    const canvas = this.el.mapCanvas;
    if (!canvas || !this.el.map || this.el.map.hidden) return;
    const size = canvas.width;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const center = mapCenter(G);
    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = '#f6efe2';
    ctx.fillRect(0, 0, size, size);
    const k = size / MAP_SPAN;
    const rivers = G.world3d?.ref?.G?.world?.RIVERS || [];
    if (rivers.length) {
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(86, 150, 190, .9)';
      ctx.lineWidth = Math.max(2, size * 0.006);
      for (const river of rivers) {
        const pts = river.pts || [];
        if (pts.length < 2) continue;
        ctx.beginPath();
        for (let i = 0; i < pts.length; i++) {
          const at = project(pts[i][0], pts[i][1], center, size);
          if (i === 0) ctx.moveTo(at.x, at.y);
          else ctx.lineTo(at.x, at.y);
        }
        ctx.stroke();
      }
      ctx.restore();
    }
    for (const region of nearbyRegions(G, center)) {
      const at = project(region.x, region.z, center, size);
      const known = G.world?.discovered?.has?.(region.id) ?? true;
      ctx.beginPath();
      ctx.arc(at.x, at.y, region.r * k, 0, Math.PI * 2);
      ctx.fillStyle = REGION_FILL[region.kind] || REGION_FILL.grass;
      ctx.globalAlpha = known ? 1 : 0.4;
      ctx.fill();
      ctx.strokeStyle = 'rgba(60, 90, 110, .12)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.globalAlpha = 1;
      if (!known) continue;
      ctx.fillStyle = 'rgba(40, 70, 90, .55)';
      ctx.font = '10px system-ui, sans-serif';
      ctx.textAlign = 'center';
      const radius = region.r * k;
      const labelY = radius > 26 ? at.y + 3 : at.y - radius + 12;
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = 'rgba(255, 252, 246, .85)';
      ctx.strokeText(region.name, at.x, labelY);
      ctx.fillStyle = 'rgba(40, 70, 90, .7)';
      ctx.fillText(region.name, at.x, labelY);
    }
    for (const mark of nearbyMarks(G, center)) {
      const at = project(mark.x, mark.z, center, size);
      if (mark.kind === 'home') {
        ctx.fillStyle = '#2f7d4f';
        ctx.beginPath();
        ctx.moveTo(at.x, at.y - 6);
        ctx.lineTo(at.x + 6, at.y + 4);
        ctx.lineTo(at.x - 6, at.y + 4);
        ctx.closePath();
        ctx.fill();
      } else if (mark.kind === 'shop') {
        ctx.fillStyle = mark.on ? '#b4693f' : 'rgba(120, 100, 80, .45)';
        ctx.fillRect(at.x - 3, at.y - 3, 6, 6);
      } else {
        ctx.beginPath();
        ctx.arc(at.x, at.y, 4, 0, Math.PI * 2);
        ctx.strokeStyle = mark.on ? '#1f8f7a' : 'rgba(90, 100, 110, .5)';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }
    const cat = G.companion ? getActor(G, 'catgirl') : null;
    if (cat && inWindow(cat.x, cat.z, center)) {
      const at = project(cat.x, cat.z, center, size);
      ctx.beginPath();
      ctx.arc(at.x, at.y, 3.5, 0, Math.PI * 2);
      ctx.fillStyle = '#d76a9a';
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    if (G.mode === 'avatar' && G.player?.pos) {
      const arrow = arrowPoints(G.player.yaw || 0, size);
      ctx.beginPath();
      ctx.moveTo(arrow.tip.x, arrow.tip.y);
      ctx.lineTo(arrow.left.x, arrow.left.y);
      ctx.lineTo(size / 2, size / 2);
      ctx.lineTo(arrow.right.x, arrow.right.y);
      ctx.closePath();
      ctx.fillStyle = '#2472b8';
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(60, 90, 110, .18)';
    ctx.lineWidth = 1;
    ctx.strokeRect(0.5, 0.5, size - 1, size - 1);
  },
};
